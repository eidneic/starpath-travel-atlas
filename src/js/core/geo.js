    const ProvinceHelper = {
        byCode: new Map(CHINA_34_PROVINCES.map(p => [p.code, p])),
        featureSampleVertices: new Map(),

        // 将 GeoJSON 要素标准化为 2 位省级行政区代码（如 '31' 上海、'81' 香港、'71' 台湾）
        getFeatureCode(feature) {
            if (!feature) return '';
            if (feature.__provCode) return feature.__provCode;
            const p = feature.properties || {};
            const ad = String(p.adcode || p.ad_code || p.id || '').trim();
            if (/^\d{2,6}$/.test(ad)) {
                const prefix = ad.slice(0, 2);
                if (this.byCode.has(prefix)) {
                    feature.__provCode = prefix;
                    return prefix;
                }
            }
            const rawName = String(p.name || p.fullname || p.NAME_1 || p.NL_NAME_1 || p.NAME || p.adname || p.name_zh || p.province || '').trim();
            for (const prov of CHINA_34_PROVINCES) {
                if (rawName.includes(prov.name)) {
                    feature.__provCode = prov.code;
                    return prov.code;
                }
            }
            return rawName;
        },

        isChineseTarget(iso, country = '') {
            const padded = String(iso || '').padStart(3, '0');
            if (['156', '158', '344', '446'].includes(padded)) return true;
            const c = String(country || '').trim().toLowerCase();
            return ['中国', '中国香港', '中国澳门', '中国台湾', '香港', '澳门', '台湾', 'china', 'hong kong', 'macau', 'taiwan'].includes(c);
        },

        // 提取多边形抽样边界点，用于近海海岛与填海机场（如 MFM、HKG、平潭、厦门、金门、澎湖）容差兜底
        getSampledVertices(feature) {
            const key = this.getFeatureCode(feature);
            if (this.featureSampleVertices.has(key)) return this.featureSampleVertices.get(key);
            const pts = [];
            const collectRing = (ring) => {
                if (!Array.isArray(ring) || !ring.length) return;
                const step = Math.max(1, Math.floor(ring.length / 60));
                for (let i = 0; i < ring.length; i += step) {
                    if (Array.isArray(ring[i]) && ring[i].length >= 2) pts.push(ring[i]);
                }
            };
            const geom = feature.geometry;
            if (geom?.type === 'Polygon') geom.coordinates.forEach(collectRing);
            else if (geom?.type === 'MultiPolygon') geom.coordinates.forEach(poly => poly.forEach(collectRing));
            this.featureSampleVertices.set(key, pts);
            return pts;
        },

        // 综合解析坐标所属中国省级代码：1. 精确多边形包含 -> 2. 明确港澳台/文本归属 -> 3. 38km 海岸线近邻容差
        resolveProvinceCode(lon, lat, meta = {}) {
            const country = String(meta.country || '').trim();
            const iso = String(meta.iso || '').padStart(3, '0');
            // 港澳台明确归属优先（尤其金门紧邻厦门海岸、澳门填海跑道紧邻珠海，避免近邻距离误归入福建/广东）
            if (iso === '344' || /香港|hong\s*kong/i.test(country) || meta.iata === 'HKG') return '81';
            if (iso === '446' || /澳门|macau|macao/i.test(country) || meta.iata === 'MFM') return '82';
            if (iso === '158' || /台湾|taiwan/i.test(country) || ['TPE','TSA','RMQ','KHH'].includes(meta.iata)) return '71';

            const numLon = Number(lon), numLat = Number(lat);
            const features = MapEngine.chinaProvinceContainsFeatures || MapEngine.chinaProvinceFeatures || [];
            if (typeof d3 !== 'undefined' && Number.isFinite(numLon) && Number.isFinite(numLat) && features.length) {
                for (const f of features) {
                    try {
                        if (d3.geoContains(f, [numLon, numLat])) return this.getFeatureCode(f);
                    } catch (_) {}
                }
            }

            // 文本关键词明确提示（如城市库 kw / 名称 / 服务城市）
            const hint = `${meta.name || ''} ${meta.city || ''} ${meta.kw || ''}`;
            for (const prov of CHINA_34_PROVINCES) {
                if (hint.includes(prov.name)) return prov.code;
            }

            // 近海海岛与填海机场球面最近海岸线容差匹配（<= 38 km）
            if (typeof d3 !== 'undefined' && Number.isFinite(numLon) && Number.isFinite(numLat) && features.length) {
                let bestCode = '';
                let bestKm = 38;
                for (const f of features) {
                    const code = this.getFeatureCode(f);
                    const pts = this.getSampledVertices(f);
                    for (let i = 0; i < pts.length; i++) {
                        const km = d3.geoDistance([numLon, numLat], pts[i]) * 6371;
                        if (km < bestKm) {
                            bestKm = km;
                            bestCode = code;
                        }
                    }
                }
                if (bestCode) return bestCode;
            }

            // 若省界矢量尚未加载完，按省会中心近似兜底
            if (Number.isFinite(numLon) && Number.isFinite(numLat)) {
                let nearest = '', minKm = 260;
                for (const prov of CHINA_34_PROVINCES) {
                    const km = GeoUtils.distanceKm(numLon, numLat, prov.lon, prov.lat);
                    if (km < minKm) { minKm = km; nearest = prov.code; }
                }
                return nearest;
            }
            return '';
        }
    };

    // 离线地理底图 IndexedDB 持久缓存（兼容 http/https 与本地 file:// 双击离线运行）
    const GeoDataCache = {
        DB_NAME: 'starpath_geo_cache_v1',
        STORE_NAME: 'geo_blobs',
        db: null,
        async open() {
            if (this.db) return this.db;
            if (!window.indexedDB) return null;
            try {
                this.db = await new Promise((resolve, reject) => {
                    const req = window.indexedDB.open(this.DB_NAME, 1);
                    req.onupgradeneeded = () => {
                        if (!req.result.objectStoreNames.contains(this.STORE_NAME)) {
                            req.result.createObjectStore(this.STORE_NAME, { keyPath: 'key' });
                        }
                    };
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => reject(req.error);
                });
                return this.db;
            } catch (_) {
                return null;
            }
        },
        async getRecord(key) {
            const db = await this.open();
            if (!db) return null;
            return new Promise((resolve) => {
                try {
                    const tx = db.transaction(this.STORE_NAME, 'readonly');
                    const req = tx.objectStore(this.STORE_NAME).get(key);
                    req.onsuccess = () => resolve(req.result || null);
                    req.onerror = () => resolve(null);
                } catch (_) { resolve(null); }
            });
        },
        async get(key) {
            const rec = await this.getRecord(key);
            return rec ? rec.payload : null;
        },
        async put(key, payload) {
            const db = await this.open();
            if (!db || !payload) return;
            try {
                const tx = db.transaction(this.STORE_NAME, 'readwrite');
                tx.objectStore(this.STORE_NAME).put({ key, payload, updatedAt: Date.now() });
            } catch (_) {}
        },
        async _fetchJsonWithTimeout(url, timeoutMs = 7000) {
            const hasAbort = typeof AbortController !== 'undefined';
            const ctrl = hasAbort ? new AbortController() : null;
            const timer = hasAbort ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
            try {
                const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
                if (res && res.ok) return await res.json();
            } catch (_) {
            } finally {
                if (timer) clearTimeout(timer);
            }
            return null;
        },
        getBundledData(cacheKey) {
            const source = document.querySelector(`script[data-starpath-geodata="${cacheKey}"]`);
            if (!source) return null;
            try {
                return JSON.parse(source.textContent);
            } catch (_) {
                return null;
            }
        },
        async fetchWithCache(cacheKey, urls) {
            // 优先复用已成功缓存的本地地理底图实现秒开，并在超过 24 小时后后台静默带超时刷新；首次无缓存时带超时依次尝试多源 CDN
            const cachedRec = await this.getRecord(cacheKey);
            if (cachedRec && cachedRec.payload) {
                const ageMs = Date.now() - (Number(cachedRec.updatedAt) || 0);
                if (ageMs > 86400000 && navigator.onLine !== false) {
                    (async () => {
                        for (const url of urls) {
                            const fresh = await this._fetchJsonWithTimeout(url, 6000);
                            if (fresh) { this.put(cacheKey, fresh); break; }
                        }
                    })().catch(() => {});
                }
                return cachedRec.payload;
            }
            if (location.protocol === 'file:' || navigator.onLine === false) {
                const bundled = this.getBundledData(cacheKey);
                if (bundled || navigator.onLine === false) return bundled;
            }
            for (const url of urls) {
                const data = await this._fetchJsonWithTimeout(url, 7000);
                if (data) {
                    this.put(cacheKey, data);
                    return data;
                }
            }
            return this.getBundledData(cacheKey);
        }
    };

    /* ======================== 5. 地理计算与时间辅助工具 ======================== */
    const GeoUtils = {
        // 本地时区 YYYY-MM-DD（避免东八区凌晨 00:00~07:59 使用 UTC toISOString 退回昨天）
        getLocalDateStr(d = new Date()) {
            const dt = d instanceof Date ? d : new Date(d);
            const y = dt.getFullYear();
            const m = String(dt.getMonth() + 1).padStart(2, '0');
            const day = String(dt.getDate()).padStart(2, '0');
            return `${y}-${m}-${day}`;
        },

        distanceKm(lon1, lat1, lon2, lat2) {
            if (typeof d3 === 'undefined') return 0;
            const rad = d3.geoDistance([lon1, lat1], [lon2, lat2]);
            return Math.round(rad * 6371);
        },

        formatCoords(lon, lat) {
            const latStr = `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}`;
            const lonStr = `${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;
            return `${latStr}, ${lonStr}`;
        },

        formatLocalTime(tzOffset, showDiff = true) {
            const offset = typeof tzOffset === 'number' && Number.isFinite(tzOffset) ? tzOffset : 8;
            const now = new Date();
            const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
            const local = new Date(utcMs + offset * 3600000);
            const hNum = local.getHours();
            const hh = String(hNum).padStart(2, '0');
            const mm = String(local.getMinutes()).padStart(2, '0');
            const isDay = hNum >= 6 && hNum < 18;
            const icon = isDay ? '☀️' : '🌙';
            const sign = offset >= 0 ? '+' : '';
            if (!showDiff) return `${icon} ${hh}:${mm} (UTC${sign}${offset})`;
            const diff = offset - 8;
            const diffText = Math.abs(diff) < 0.01 ? '同上海' : (diff > 0 ? `+${Number(diff.toFixed(2))}h` : `${Number(diff.toFixed(2))}h`);
            return `${icon} ${hh}:${mm} (${diffText})`;
        },

        COUNTRY_TIMEZONE_MAP: {
            '中国': 8, 'china': 8, '中国香港': 8, 'hong kong': 8, '中国澳门': 8, 'macau': 8, 'macao': 8, '中国台湾': 8, 'taiwan': 8,
            '新加坡': 8, 'singapore': 8, '马来西亚': 8, 'malaysia': 8, '菲律宾': 8, 'philippines': 8, '文莱': 8, 'brunei': 8, '蒙古': 8, 'mongolia': 8,
            '日本': 9, 'japan': 9, '韩国': 9, 'south korea': 9, 'republic of korea': 9, '朝鲜': 9, 'north korea': 9, '帕劳': 9, 'palau': 9,
            '泰国': 7, 'thailand': 7, '越南': 7, 'vietnam': 7, '柬埔寨': 7, 'cambodia': 7, '老挝': 7, 'laos': 7,
            '缅甸': 6.5, 'myanmar': 6.5, '孟加拉国': 6, 'bangladesh': 6, '不丹': 6, 'bhutan': 6, '吉尔吉斯斯坦': 6, 'kyrgyzstan': 6,
            '尼泊尔': 5.75, 'nepal': 5.75, '印度': 5.5, 'india': 5.5, '斯里兰卡': 5.5, 'sri lanka': 5.5,
            '马尔代夫': 5, 'maldives': 5, '巴基斯坦': 5, 'pakistan': 5, '乌兹别克斯坦': 5, 'uzbekistan': 5, '哈萨克斯坦': 5, 'kazakhstan': 5,
            '土库曼斯坦': 5, 'turkmenistan': 5, '塔吉克斯坦': 5, 'tajikistan': 5,
            '阿联酋': 4, 'united arab emirates': 4, 'uae': 4, '阿曼': 4, 'oman': 4, '格鲁吉亚': 4, 'georgia': 4, '亚美尼亚': 4, 'armenia': 4, '阿塞拜疆': 4, 'azerbaijan': 4, '毛里求斯': 4, 'mauritius': 4, '塞舌尔': 4, 'seychelles': 4,
            '伊朗': 3.5, 'iran': 3.5,
            '卡塔尔': 3, 'qatar': 3, '沙特阿拉伯': 3, 'saudi arabia': 3, '科威特': 3, 'kuwait': 3, '巴林': 3, 'bahrain': 3, '约旦': 3, 'jordan': 3, '土耳其': 3, 'turkey': 3, '白俄罗斯': 3, 'belarus': 3,
            '肯尼亚': 3, 'kenya': 3, '坦桑尼亚': 3, 'tanzania': 3, '埃塞俄比亚': 3, 'ethiopia': 3, '马达加斯加': 3, 'madagascar': 3, '乌干达': 3, 'uganda': 3,
            '埃及': 2, 'egypt': 2, '南非': 2, 'south africa': 2, '希腊': 2, 'greece': 2, '芬兰': 2, 'finland': 2, '爱沙尼亚': 2, 'estonia': 2, '拉脱维亚': 2, 'latvia': 2, '立陶宛': 2, 'lithuania': 2,
            '罗马尼亚': 2, 'romania': 2, '保加利亚': 2, 'bulgaria': 2, '乌克兰': 2, 'ukraine': 2, '以色列': 2, 'israel': 2, '塞浦路斯': 2, 'cyprus': 2, '博茨瓦纳': 2, 'botswana': 2, '津巴布韦': 2, 'zimbabwe': 2, '纳米比亚': 2, 'namibia': 2,
            '法国': 1, 'france': 1, '德国': 1, 'germany': 1, '意大利': 1, 'italy': 1, '西班牙': 1, 'spain': 1, '荷兰': 1, 'netherlands': 1, '比利时': 1, 'belgium': 1, '卢森堡': 1, 'luxembourg': 1,
            '瑞士': 1, 'switzerland': 1, '奥地利': 1, 'austria': 1, '挪威': 1, 'norway': 1, '瑞典': 1, 'sweden': 1, '丹麦': 1, 'denmark': 1, '波兰': 1, 'poland': 1, '捷克': 1, 'czechia': 1, 'czech republic': 1,
            '斯洛伐克': 1, 'slovakia': 1, '匈牙利': 1, 'hungary': 1, '克罗地亚': 1, 'croatia': 1, '斯洛文尼亚': 1, 'slovenia': 1, '塞尔维亚': 1, 'serbia': 1, '黑山': 1, 'montenegro': 1, '波黑': 1, 'bosnia and herzegovina': 1,
            '马耳他': 1, 'malta': 1, '摩纳哥': 1, 'monaco': 1, '梵蒂冈': 1, 'vatican': 1, '直布罗陀': 1, 'gibraltar': 1, '突尼斯': 1, 'tunisia': 1, '摩洛哥': 1, 'morocco': 1, '阿尔及利亚': 1, 'algeria': 1,
            '英国': 0, 'united kingdom': 0, 'uk': 0, '爱尔兰': 0, 'ireland': 0, '葡萄牙': 0, 'portugal': 0, '冰岛': 0, 'iceland': 0,
            '阿根廷': -3, 'argentina': -3, '乌拉圭': -3, 'uruguay': -3, '巴拉圭': -3, 'paraguay': -3,
            '智利': -4, 'chile': -4, '玻利维亚': -4, 'bolivia': -4, '圣马丁': -4, 'sint maarten': -4,
            '秘鲁': -5, 'peru': -5, '哥伦比亚': -5, 'colombia': -5, '厄瓜多尔': -5, 'ecuador': -5, '巴拿马': -5, 'panama': -5, '古巴': -5, 'cuba': -5, '巴哈马': -5, 'bahamas': -5, '牙买加': -5, 'jamaica': -5,
            '哥斯达黎加': -6, 'costa rica': -6,
            '新西兰': 12, 'new zealand': 12, '斐济': 12, 'fiji': 12, '关岛': 10, 'guam': 10, '北马里亚纳群岛': 10, 'northern mariana islands': 10, '法属波利尼西亚': -10, 'french polynesia': -10
        },

        // 按所在国家计算城市时区（单一时区国家直接按国家标准时区；多时区国家匹配同国最近内置城市；兜底按经度）
        estimateCityTimezoneByCountry(country, lon = null, lat = null) {
            const c = String(country || '').trim();
            const cLower = c.toLowerCase();
            if (c) {
                if (this.COUNTRY_TIMEZONE_MAP[c] !== undefined) return this.COUNTRY_TIMEZONE_MAP[c];
                if (this.COUNTRY_TIMEZONE_MAP[cLower] !== undefined) return this.COUNTRY_TIMEZONE_MAP[cLower];
                if (typeof CITY_DATABASE !== 'undefined' && Array.isArray(CITY_DATABASE)) {
                    const sameCountry = CITY_DATABASE.filter(city =>
                        String(city.country || '').trim().toLowerCase() === cLower &&
                        typeof city.tz === 'number' && Number.isFinite(city.tz)
                    );
                    if (sameCountry.length > 0) {
                        const uniqTz = [...new Set(sameCountry.map(x => x.tz))];
                        if (uniqTz.length === 1) return uniqTz[0];
                        if (Number.isFinite(Number(lon)) && Number.isFinite(Number(lat))) {
                            let best = sameCountry[0], bestKm = Infinity;
                            for (const city of sameCountry) {
                                const km = this.distanceKm(Number(lon), Number(lat), city.lon, city.lat);
                                if (km < bestKm) { bestKm = km; best = city; }
                            }
                            if (best && typeof best.tz === 'number') return best.tz;
                        }
                        return sameCountry[0].tz;
                    }
                }
            }
            if (Number.isFinite(Number(lon))) {
                return Math.max(-12, Math.min(14, Math.round(Number(lon) / 15)));
            }
            return 8;
        },

        resolveCityTimezone(city) {
            if (!city) return 8;
            if (city.custom || String(city.id || '').startsWith('custom_')) {
                return this.estimateCityTimezoneByCountry(city.country, city.lon, city.lat);
            }
            if (typeof city.tz === 'number' && Number.isFinite(city.tz)) return city.tz;
            return this.estimateCityTimezoneByCountry(city.country, city.lon, city.lat);
        },

        estimateAirportTimezone(airport) {
            if (!airport) return 8;
            if (typeof airport.tz === 'number' && Number.isFinite(airport.tz)) return airport.tz;
            const c = String(airport.country || '').trim();
            if (c) {
                const cLower = c.toLowerCase();
                if (this.COUNTRY_TIMEZONE_MAP[c] !== undefined) return this.COUNTRY_TIMEZONE_MAP[c];
                if (this.COUNTRY_TIMEZONE_MAP[cLower] !== undefined) return this.COUNTRY_TIMEZONE_MAP[cLower];
            }
            let bestCity = null, bestKm = 240;
            for (const city of CITY_DATABASE) {
                const km = this.distanceKm(airport.lon, airport.lat, city.lon, city.lat);
                if (km < bestKm) { bestKm = km; bestCity = city; }
            }
            if (bestCity && typeof bestCity.tz === 'number') return bestCity.tz;
            return this.estimateCityTimezoneByCountry(c, airport.lon, airport.lat);
        },

        // IANA 权威时区映射（优先匹配多时区国家主流枢纽与实行夏令时国家，配合原生 Intl.DateTimeFormat 自动处理夏令时 DST）
        AIRPORT_IANA_TZ: {
            JFK: 'America/New_York', EWR: 'America/New_York', LGA: 'America/New_York', BOS: 'America/New_York', IAD: 'America/New_York', DCA: 'America/New_York', ATL: 'America/New_York', MIA: 'America/New_York', MCO: 'America/New_York', DTW: 'America/New_York', PHL: 'America/New_York', CLT: 'America/New_York',
            ORD: 'America/Chicago', MDW: 'America/Chicago', DFW: 'America/Chicago', IAH: 'America/Chicago', MSP: 'America/Chicago', AUS: 'America/Chicago',
            DEN: 'America/Denver', SLC: 'America/Denver', PHX: 'America/Phoenix',
            LAX: 'America/Los_Angeles', SFO: 'America/Los_Angeles', SEA: 'America/Los_Angeles', LAS: 'America/Los_Angeles', SAN: 'America/Los_Angeles', PDX: 'America/Los_Angeles',
            ANC: 'America/Anchorage', HNL: 'Pacific/Honolulu',
            YYZ: 'America/Toronto', YUL: 'America/Toronto', YOW: 'America/Toronto', YVR: 'America/Vancouver', YYC: 'America/Edmonton',
            SYD: 'Australia/Sydney', MEL: 'Australia/Melbourne', CBR: 'Australia/Sydney', BNE: 'Australia/Brisbane', PER: 'Australia/Perth', ADL: 'Australia/Adelaide',
            SVO: 'Europe/Moscow', DME: 'Europe/Moscow', VKO: 'Europe/Moscow', LED: 'Europe/Moscow', VVO: 'Asia/Vladivostok', IKT: 'Asia/Irkutsk', OVB: 'Asia/Novosibirsk',
            GRU: 'America/Sao_Paulo', GIG: 'America/Sao_Paulo', CGK: 'Asia/Jakarta', DPS: 'Asia/Makassar', MEX: 'America/Mexico_City', CUN: 'America/Cancun'
        },
        COUNTRY_IANA_TZ: {
            '中国': 'Asia/Shanghai', '中国香港': 'Asia/Hong_Kong', '中国澳门': 'Asia/Macau', '中国台湾': 'Asia/Taipei',
            '日本': 'Asia/Tokyo', '韩国': 'Asia/Seoul', '新加坡': 'Asia/Singapore', '马来西亚': 'Asia/Kuala_Lumpur',
            '泰国': 'Asia/Bangkok', '越南': 'Asia/Ho_Chi_Minh', '菲律宾': 'Asia/Manila', '印度': 'Asia/Kolkata',
            '阿联酋': 'Asia/Dubai', '卡塔尔': 'Asia/Qatar', '土耳其': 'Europe/Istanbul', '沙特阿拉伯': 'Asia/Riyadh',
            '英国': 'Europe/London', '爱尔兰': 'Europe/Dublin', '葡萄牙': 'Europe/Lisbon', '冰岛': 'Atlantic/Reykjavik',
            '法国': 'Europe/Paris', '德国': 'Europe/Berlin', '意大利': 'Europe/Rome', '西班牙': 'Europe/Madrid',
            '瑞士': 'Europe/Zurich', '荷兰': 'Europe/Amsterdam', '比利时': 'Europe/Brussels', '奥地利': 'Europe/Vienna',
            '捷克': 'Europe/Prague', '波兰': 'Europe/Warsaw', '瑞典': 'Europe/Stockholm', '挪威': 'Europe/Oslo',
            '丹麦': 'Europe/Copenhagen', '芬兰': 'Europe/Helsinki', '希腊': 'Europe/Athens', '匈牙利': 'Europe/Budapest',
            '新西兰': 'Pacific/Auckland', '埃及': 'Africa/Cairo', '南非': 'Africa/Johannesburg', '阿根廷': 'America/Argentina/Buenos_Aires', '智利': 'America/Santiago'
        },

        resolveAirportIanaTimezone(airport) {
            if (!airport) return '';
            const iata = String(airport.iata || '').trim().toUpperCase();
            if (iata && this.AIRPORT_IANA_TZ[iata]) return this.AIRPORT_IANA_TZ[iata];
            const c = String(airport.country || '').trim();
            if (c && this.COUNTRY_IANA_TZ[c]) return this.COUNTRY_IANA_TZ[c];
            return '';
        },

        // 计算指定 UTC 毫秒在某 IANA 时区的精确偏移分钟数（自动兼容欧美/澳新夏令时 DST）
        getIanaOffsetMinutes(ianaTz, utcMs) {
            if (!ianaTz || typeof Intl === 'undefined' || !Intl.DateTimeFormat) return null;
            try {
                const dt = new Date(utcMs);
                const dtf = new Intl.DateTimeFormat('en-US', {
                    timeZone: ianaTz, year: 'numeric', month: '2-digit', day: '2-digit',
                    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
                });
                const parts = {};
                for (const p of dtf.formatToParts(dt)) {
                    if (p.type !== 'literal') parts[p.type] = Number(p.value);
                }
                const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour === 24 ? 0 : parts.hour, parts.minute, parts.second);
                return Math.round((asUtc - utcMs) / 60000);
            } catch (_) {
                return null;
            }
        },

        formatUtcOffsetLabel(offsetMinutes) {
            const sign = offsetMinutes >= 0 ? '+' : '-';
            const abs = Math.abs(Math.round(offsetMinutes));
            const h = Math.floor(abs / 60);
            const m = abs % 60;
            return m ? `UTC${sign}${h}:${String(m).padStart(2, '0')}` : `UTC${sign}${h}`;
        },

        // 根据出发机场当地时间 + 飞行时长（分钟）计算到达机场当地时间、两地时区（含夏令时）与跨日标记
        calcFlightLocalArrival(fromApt, toApt, dateStr, timeStr, durationMin, greatCircleKm = 0) {
            if (!fromApt || !toApt || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') || !/^\d{2}:\d{2}$/.test(timeStr || '')) return null;
            const dur = Number(durationMin);
            if (!Number.isFinite(dur) || dur <= 0) {
                return { anomaly: '飞行时长需为大于 0 的分钟数' };
            }
            const [y, m, d] = dateStr.split('-').map(Number);
            const [hh, mm] = timeStr.split(':').map(Number);
            const depLocalAsUtc = Date.UTC(y, m - 1, d, hh, mm, 0);

            const fromIana = this.resolveAirportIanaTimezone(fromApt);
            const toIana = this.resolveAirportIanaTimezone(toApt);
            let depOff = fromIana ? this.getIanaOffsetMinutes(fromIana, depLocalAsUtc) : null;
            const depApprox = depOff === null;
            if (depApprox) depOff = Math.round(this.estimateAirportTimezone(fromApt) * 60);
            // 二次逼近真实 UTC 出发时刻，消除夏令时切换日边界误差
            let depUtcMs = depLocalAsUtc - depOff * 60000;
            if (fromIana) {
                const refined = this.getIanaOffsetMinutes(fromIana, depUtcMs);
                if (refined !== null) {
                    depOff = refined;
                    depUtcMs = depLocalAsUtc - depOff * 60000;
                }
            }

            const arrUtcMs = depUtcMs + dur * 60000;
            let arrOff = toIana ? this.getIanaOffsetMinutes(toIana, arrUtcMs) : null;
            const arrApprox = arrOff === null;
            if (arrApprox) arrOff = Math.round(this.estimateAirportTimezone(toApt) * 60);

            const arrLocal = new Date(arrUtcMs + arrOff * 60000);
            const pad = n => String(n).padStart(2, '0');
            const arrDate = `${arrLocal.getUTCFullYear()}-${pad(arrLocal.getUTCMonth() + 1)}-${pad(arrLocal.getUTCDate())}`;
            const arrTime = `${pad(arrLocal.getUTCHours())}:${pad(arrLocal.getUTCMinutes())}`;
            const depDayUtc = Date.UTC(y, m - 1, d);
            const arrDayUtc = Date.UTC(arrLocal.getUTCFullYear(), arrLocal.getUTCMonth(), arrLocal.getUTCDate());
            const dayDiff = Math.round((arrDayUtc - depDayUtc) / 86400000);
            const tzDiffHours = Math.round(((arrOff - depOff) / 60) * 100) / 100;

            let anomaly = '';
            if (dur > 1320) anomaly = '飞行时长超过 22 小时，请核对是否误填（不含经停请单独填写经停时长）';
            else if (greatCircleKm > 300 && dur < Math.round((greatCircleKm / 1200) * 60)) anomaly = '填写时长明显短于该航距常规巡航耗时，请核对单位是否为分钟';

            return {
                depTzLabel: this.formatUtcOffsetLabel(depOff),
                arrTzLabel: this.formatUtcOffsetLabel(arrOff),
                arrDate, arrTime, dayDiff, tzDiffHours,
                isApprox: depApprox || arrApprox,
                anomaly
            };
        },

        // 计算当前 UTC 时刻太阳直射点 [sunLon, sunLat] 与反日点，用于 3D/2D 实时晨昏线与夜半球城市灯火
        getSubsolarPoint(date = new Date()) {
            const msPerDay = 86400000;
            const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 0);
            const nowUtc = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds());
            const dayOfYear = (nowUtc - startOfYear) / msPerDay;
            const gamma = (2 * Math.PI / 365.2422) * (dayOfYear - 1);
            // 均时差（分钟）与太阳赤纬（弧度）
            const eqTimeMin = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
            const declRad = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma);
            const sunLat = declRad * (180 / Math.PI);
            const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
            const trueSolarMinutes = utcMinutes + eqTimeMin;
            let sunLon = -((trueSolarMinutes - 720) / 4);
            sunLon = ((((sunLon + 180) % 360) + 360) % 360) - 180;
            const antiLon = ((((sunLon + 360) % 360) + 360) % 360) - 180;
            const antiLat = -sunLat;
            return { sunLon, sunLat, antiLon, antiLat };
        },

        isNightAt(lon, lat, subsolar = null) {
            if (typeof d3 === 'undefined') return false;
            const s = subsolar || this.getSubsolarPoint();
            return d3.geoDistance([lon, lat], [s.sunLon, s.sunLat]) > (Math.PI / 2);
        },

        formatSavedTime(isoStr) {
            if (!isoStr) return '尚未手动保存';
            try {
                const d = new Date(isoStr);
                const pad = n => String(n).padStart(2, '0');
                return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
            } catch (e) {
                return '已保存';
            }
        },

        extractProvinceLines(geojson) {
            const lines = [];
            if (!geojson) return null;
            const features = geojson.type === 'FeatureCollection' ? geojson.features : [geojson];

            const simplifyRing = (ring) => {
                if (!Array.isArray(ring) || ring.length < 2) return null;
                const out = [ring[0]];
                let prev = ring[0];
                for (let i = 1; i < ring.length - 1; i++) {
                    const pt = ring[i];
                    if (!Array.isArray(pt) || pt.length < 2) continue;
                    const dx = pt[0] - prev[0];
                    const dy = pt[1] - prev[1];
                    if (dx * dx + dy * dy >= 0.0064) {
                        out.push([pt[0], pt[1]]);
                        prev = pt;
                    }
                }
                const last = ring[ring.length - 1];
                if (Array.isArray(last) && last.length >= 2) {
                    out.push([last[0], last[1]]);
                }
                return out.length >= 2 ? out : null;
            };

            const processCoords = (geom) => {
                if (!geom) return;
                if (geom.type === 'Polygon') {
                    for (const ring of geom.coordinates) {
                        const s = simplifyRing(ring);
                        if (s) lines.push(s);
                    }
                } else if (geom.type === 'MultiPolygon') {
                    for (const poly of geom.coordinates) {
                        for (const ring of poly) {
                            const s = simplifyRing(ring);
                            if (s) lines.push(s);
                        }
                    }
                } else if (geom.type === 'LineString') {
                    const s = simplifyRing(geom.coordinates);
                    if (s) lines.push(s);
                } else if (geom.type === 'MultiLineString') {
                    for (const line of geom.coordinates) {
                        const s = simplifyRing(line);
                        if (s) lines.push(s);
                    }
                }
            };

            for (const f of features) {
                if (f && f.geometry) processCoords(f.geometry);
            }
            if (!lines.length) return null;
            return { type: 'MultiLineString', coordinates: lines };
        }
    };
