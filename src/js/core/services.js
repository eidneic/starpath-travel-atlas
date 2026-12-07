    /* ======================== 3.6 原生 Web Audio 合成音效引擎 ======================== */
    const SoundEngine = {
        context: null,
        ensureReady() {
            if (!AppState.soundEnabled) return false;
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return false;
                if (!this.context) this.context = new AudioCtx();
                if (this.context.state === 'suspended') this.context.resume().catch(() => {});
                return this.context.state !== 'closed';
            } catch (_) { return false; }
        },
        tone(frequency, delay = 0, duration = 0.12, volume = 0.055) {
            if (!this.ensureReady()) return;
            try {
                const ctx = this.context;
                const start = ctx.currentTime + Math.max(0, delay);
                const oscillator = ctx.createOscillator();
                const gain = ctx.createGain();
                oscillator.type = 'triangle';
                oscillator.frequency.setValueAtTime(frequency, start);
                gain.gain.setValueAtTime(0.0001, start);
                gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.012);
                gain.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(0.045, duration));
                oscillator.connect(gain); gain.connect(ctx.destination);
                oscillator.start(start); oscillator.stop(start + duration + 0.025);
            } catch (_) {}
        },
        playLightUp() { [[523.25,0,.13],[659.25,.06,.13],[783.99,.12,.13],[1046.5,.18,.24]].forEach(x=>this.tone(...x)); },
        playUnlight() { [[392,0,.15],[293.66,.07,.18]].forEach(x=>this.tone(...x)); },
        playSave() { [[783.99,0,.13],[987.77,.09,.2],[1046.5,.18,.23]].forEach(x=>this.tone(...x)); },
        playSoftClick() { this.tone(880, 0, .055, .035); }
    };

    /* ======================== 3.7 极值足迹与双模式成就勋章计算引擎 ======================== */
    const AchievementEngine = {
        compute() {
            const visitedCities = AppState.getAllCities().filter(c => AppState.visited[c.id]);
            const flights = AppState.flights || [];
            const usedAirports = (() => {
                const ids = new Set();
                for (const f of flights) {
                    if (f.fromAirportId) ids.add(f.fromAirportId);
                    if (f.toAirportId) ids.add(f.toAirportId);
                    if (f.stopoverAirportId) ids.add(f.stopoverAirportId);
                }
                for (const id of AppState.baseAirportIds || []) ids.add(id);
                return [...ids].map(id => AppState.getAirportById(id)).filter(Boolean);
            })();

            // 合并城市与机场模式点亮的中国省份与大洲、国家
            const cityProvs = AppState.getVisitedProvinceSet({ ignoreTripFilter: true });
            const aptProvs = AppState.getAirportVisitedProvinceSet({ ignoreFilters: true });
            const allProvs = new Set([...cityProvs, ...aptProvs]);

            const continents = new Set();
            const countries = new Set();
            for (const c of visitedCities) {
                if (c.continent) continents.add(c.continent);
                const rk = AppState.getRegionStatKey(c.iso, c.country);
                if (rk) countries.add(rk);
            }
            for (const a of usedAirports) {
                const cont = AppState.getAirportContinent(a);
                if (cont) continents.add(cont);
                const rawIso = AIRPORT_COUNTRY_ISO[a.country] || AIRPORT_COUNTRY_ISO[String(a.country || '').toLowerCase()] || '';
                const rk = AppState.getRegionStatKey(rawIso, a.country);
                if (rk) countries.add(rk);
            }

            // 城市探索里程与飞行总里程
            const home = AppState.getCityById(AppState.homeCityId) || AppState.getCityById('cn_shanghai') || AppState.getCityById('cn_beijing');
            let cityKm = 0;
            const seq = AppState.getRouteCitySequence();
            for (let i = 0; i < seq.length - 1; i++) {
                cityKm += GeoUtils.distanceKm(seq[i].lon, seq[i].lat, seq[i + 1].lon, seq[i + 1].lat);
            }
            let flightKm = 0;
            let longestFlight = null;
            for (const f of flights) {
                const a = AppState.getAirportById(f.fromAirportId), b = AppState.getAirportById(f.toAirportId);
                const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                const km = Number(f.mileageKm) > 0
                    ? Number(f.mileageKm)
                    : (a && b ? (via ? GeoUtils.distanceKm(a.lon, a.lat, via.lon, via.lat) + GeoUtils.distanceKm(via.lon, via.lat, b.lon, b.lat) : GeoUtils.distanceKm(a.lon, a.lat, b.lon, b.lat)) : 0);
                flightKm += km;
                if (a && b && (!longestFlight || km > longestFlight.km)) {
                    longestFlight = { label: `${a.iata || a.city} → ${b.iata || b.city}`, km: Math.round(km) };
                }
            }
            const bestKm = Math.max(cityKm, flightKm);

            // 地理极值点（结合当前所处模式优先，同时兜底全部足迹点）
            const points = AppState.dataMode === 'airport' && usedAirports.length
                ? usedAirports.map(a => ({ name: `${a.iata || ''} ${a.city || a.name}`.trim(), sub: a.country || '', lon: a.lon, lat: a.lat }))
                : visitedCities.map(c => ({ name: c.name, sub: c.country || '', lon: c.lon, lat: c.lat }));

            let north = null, south = null, east = null, west = null, farthest = null;
            const baseCoord = AppState.dataMode === 'airport' ? [121.4737, 31.2304] : (home ? [home.lon, home.lat] : [121.4737, 31.2304]);
            for (const p of points) {
                if (!north || p.lat > north.lat) north = p;
                if (!south || p.lat < south.lat) south = p;
                if (!east || p.lon > east.lon) east = p;
                if (!west || p.lon < west.lon) west = p;
                const d = GeoUtils.distanceKm(baseCoord[0], baseCoord[1], p.lon, p.lat);
                if (!farthest || d > farthest.km) farthest = { ...p, km: d };
            }

            // 停留最久与重访最多城市及趣味旅程画像统计
            let longestStay = null, mostVisits = null;
            let notesCount = 0, photoCount = 0, totalStayDays = 0, totalVisitRecords = 0;
            let trainTripCount = 0, roadTripCount = 0, cruiseTripCount = 0, foodieCityCount = 0;
            const usedTransports = new Set();
            const islandRegex = /岛|冲绳|普吉|苏梅|巴厘|马尔代夫|夏威夷|茂宜|关岛|塞班|帕劳|斐济|大溪地|波拉波拉|圣托里尼|米科诺斯|西西里|撒丁|科西嘉|马略卡|伊维萨|冰岛|马达加斯加|毛里求斯|塞舌尔|桑给巴尔|长滩|薄荷|巴拉望|兰卡威|仙本那|三亚|厦门|舟山|平潭/i;
            let islandVisitedCount = 0;
            let hasHK = false, hasMO = false, hasTW = false;
            for (const c of visitedCities) {
                if (islandRegex.test(`${c.name || ''} ${c.country || ''} ${c.kw || ''}`)) islandVisitedCount++;
                const rawIso = String(c.iso || '').padStart(3, '0');
                if (rawIso === '344' || c.id === 'cn_hongkong' || /香港/.test(c.country || '')) hasHK = true;
                if (rawIso === '446' || c.id === 'cn_macau' || /澳门/.test(c.country || '')) hasMO = true;
                if (rawIso === '158' || /台湾/.test(c.country || '')) hasTW = true;
                const visits = AppState.getVisitRecords(c.id);
                totalVisitRecords += visits.length;
                const days = visits.reduce((s, v) => s + (Number(v.days) || 0), 0);
                totalStayDays += days;
                if (days > 0 && (!longestStay || days > longestStay.days)) longestStay = { name: c.name, days };
                if (visits.length > 0 && (!mostVisits || visits.length > mostVisits.count)) mostVisits = { name: c.name, count: visits.length };
                let cityHasFoodTag = false;
                for (const v of visits) {
                    if (String(v.notes || '').trim()) notesCount++;
                    if (Array.isArray(v.photos)) photoCount += v.photos.length;
                    if (v.transport) {
                        usedTransports.add(v.transport);
                        if (v.transport === 'train') trainTripCount++;
                        if (v.transport === 'car') roadTripCount++;
                        if (v.transport === 'ship') cruiseTripCount++;
                    }
                    if (Array.isArray(v.tags)) {
                        if (v.tags.includes('美食之旅')) cityHasFoodTag = true;
                        if (v.tags.includes('自驾公路') && v.transport !== 'car') roadTripCount++;
                    }
                }
                if (cityHasFoodTag) foodieCityCount++;
            }
            for (const a of usedAirports) {
                if (/香港/.test(a.country || '') || a.iata === 'HKG') hasHK = true;
                if (/澳门/.test(a.country || '') || a.iata === 'MFM') hasMO = true;
                if (/台湾/.test(a.country || '')) hasTW = true;
            }
            const hkMoTwCount = (hasHK ? 1 : 0) + (hasMO ? 1 : 0) + (hasTW ? 1 : 0);
            const wishlistCount = Object.keys(AppState.wishlist || {}).length;
            const maxRevisitCount = mostVisits ? mostVisits.count : 0;

            // 半球、极地与机型/联盟/航司统计（修复航司收藏家读取 f.airline 与航班号识别，MU/FM 统一计作一家）
            const allPoints = [
                ...visitedCities.map(c => ({ lat: c.lat, continent: c.continent })),
                ...usedAirports.map(a => ({ lat: a.lat, continent: AppState.getAirportContinent(a) }))
            ];
            const hasNorthHemi = allPoints.some(p => p.lat > 0.5);
            const hasSouthHemi = allPoints.some(p => p.lat < -0.5);
            const hasPolar = allPoints.some(p => p.lat >= 66.5 || p.lat <= -60 || p.continent === '南极洲');
            const inhabitedContinents = ['亚洲', '欧洲', '北美洲', '南美洲', '大洋洲', '非洲'].filter(k => continents.has(k)).length;

            const alliances = new Set(flights.map(f => String(f.alliance || '').trim()).filter(a => ['天合联盟', '星空联盟', '寰宇一家'].includes(a)));
            const airlinesSet = new Set(flights.map(f => {
                const fn = String(f.flightNumber || '').trim();
                const norm = AirlineRecognizer.normalizeAirlineName(f.airline || '', fn);
                if (norm) return norm;
                const rec = AirlineRecognizer.recognize(fn, f.date || '');
                if (rec && rec.status === 'matched' && rec.airline) return rec.airline;
                return '';
            }).filter(Boolean));
            const widebodyRegex = /A330|A340|A350|A380|747|767|777|787/i;
            const hasWidebody = flights.some(f => widebodyRegex.test(String(f.aircraftModel || '')));
            const doubleDeckRegex = /A380|747/i;
            const hasDoubleDeck = flights.some(f => doubleDeckRegex.test(String(f.aircraftModel || '')));
            const comacRegex = /C919|ARJ21|C909/i;
            const hasComac = flights.some(f => comacRegex.test(String(f.aircraftModel || '')));
            const hasStopoverFlight = flights.some(f => !!f.stopoverAirportId);
            const hasTailOrLivery = flights.some(f => String(f.registration || '').trim().length > 0 || String(f.livery || '').trim().length > 0);
            const longestFlightKm = longestFlight ? longestFlight.km : 0;
            const hasCrossDateline = flights.some(f => {
                const a = AppState.getAirportById(f.fromAirportId), b = AppState.getAirportById(f.toAirportId);
                return a && b && Math.abs(a.lon - b.lon) > 180;
            });
            let redEyeCount = 0, earlyBirdCount = 0, windowSeatCount = 0, premiumCabinCount = 0, shortHopCount = 0;
            let hasVintageJet = false, hasFreshJet = false, flightAttachmentCount = 0;
            for (const f of flights) {
                if (f.time && /^\d{2}:/.test(f.time)) {
                    const hh = Number(f.time.slice(0, 2));
                    if (hh >= 22 || hh < 5) redEyeCount++;
                    if (hh >= 5 && hh < 8) earlyBirdCount++;
                }
                const seatUpper = String(f.seatNumber || '').trim().toUpperCase();
                if (f.seatPreference === '靠窗' || (!f.seatPreference && /^\d+[AKFL]$/.test(seatUpper))) windowSeatCount++;
                if (f.cabinClass === '商务舱' || f.cabinClass === '头等舱') premiumCabinCount++;
                const a = AppState.getAirportById(f.fromAirportId), b = AppState.getAirportById(f.toAirportId);
                const fKm = Number(f.mileageKm) > 0 ? Number(f.mileageKm) : (a && b ? GeoUtils.distanceKm(a.lon, a.lat, b.lon, b.lat) : 0);
                if (fKm > 0 && fKm <= 500) shortHopCount++;
                if (f.aircraftAge !== '' && f.aircraftAge !== null && f.aircraftAge !== undefined && Number.isFinite(Number(f.aircraftAge))) {
                    const age = Number(f.aircraftAge);
                    if (age >= 15) hasVintageJet = true;
                    if (age >= 0 && age <= 1.0) hasFreshJet = true;
                }
                if (f.boardingPassPhotoId) flightAttachmentCount++;
                if (f.flightLogPhotoId) flightAttachmentCount++;
                if (f.aircraftPhotoId) flightAttachmentCount++;
            }

            const reunionList = [...AppState.getReunionAircraftMap(flights).values()].filter(item => item.count >= 2);
            const maxPlaneReunion = reunionList.reduce((m, item) => Math.max(m, item.count), 0);

            // 扩展主题集邮、高原/传奇老机场、拍机党与年度活跃统计
            const usedIataSet = new Set(usedAirports.map(a => String(a.iata || '').toUpperCase()).filter(Boolean));
            const plateauIatas = ['DCY','BPX','LPB','LXA','CUZ','LJG','XNN','KMG'];
            const plateauCount = plateauIatas.filter(code => usedIataSet.has(code)).length;
            const farewellIatas = ['XMN','DLC'];
            const farewellCount = farewellIatas.filter(code => usedIataSet.has(code)).length;
            const nicheIatas = ['XMN','DLC','FUK','TSA','ITM','LCY','DCY','BPX','LPB','LXA','CUZ','LJG','XNN','KMG','SXM','GIB','FNC','PBH','MFM','MLE','USM','ZQN','KEF','TOS','USH','SYX'];
            const nicheAptCount = nicheIatas.filter(code => usedIataSet.has(code)).length;
            const hubIatas = ['PVG','SHA','PEK','PKX','CAN','SZX','TFU','CTU','CKG','XIY','HGH','HKG','TPE','SIN','HND','NRT','KIX','ICN','BKK','KUL','DXB','DOH','AUH','IST','LHR','CDG','FRA','AMS','MAD','ZRH','MUC','JFK','LAX','SFO','ORD','ATL','YVR','SYD','AKL'];
            const hubAptCount = hubIatas.filter(code => usedIataSet.has(code)).length;
            const cruisePortCityIds = new Set(['cn_shanghai','cn_tianjin','cn_hongkong','cn_xiamen','cn_sanya','cn_qingdao','cn_dalian','cn_guangzhou','cn_shenzhen','cn_keelung','cn_kaohsiung','jp_yokohama','jp_tokyo','jp_osaka','jp_kobe','jp_nagasaki','jp_fukuoka','jp_okinawa','jp_kagoshima','jp_kitakyushu','jp_sasebo','jp_kumamoto','jp_miyako','jp_ishigaki','jp_shimonoseki','jp_maizuru','jp_kanazawa','jp_hakodate','kr_jeju','kr_busan','kr_incheon','kr_yeosu','kr_sokcho','sg_singapore','my_penang','th_phuket','es_barcelona','it_venice','fr_marseille','gr_athens','gr_santorini','hr_dubrovnik','us_miami','ca_vancouver','au_sydney']);
            let cruisePortCount = 0;
            for (const c of visitedCities) {
                if (cruisePortCityIds.has(c.id) && AppState.getVisitRecords(c.id).some(v => v.transport === 'ship')) cruisePortCount++;
            }
            const wonderCityIds = new Set(['cn_beijing','cn_xian','cn_lhasa','cn_dunhuang','cn_guilin','cn_jiuzhaigou','cn_zhangjiajie','cn_pingyao','cn_lijiang','jp_kyoto','jp_hakone','kh_siemreap','in_agra','mm_bagan','id_yogyakarta','tr_istanbul','tr_cappadocia','gr_athens','gr_santorini','it_rome','it_venice','it_florence','es_barcelona','es_granada','fr_paris','eg_cairo','eg_luxor','jo_petra','pe_cusco','mx_cancun','us_grandcanyon','ar_iguazu','ch_interlaken','au_sydney','is_reykjavik','no_tromso']);
            const wonderSet = new Set(visitedCities.filter(c => wonderCityIds.has(c.id)).map(c => c.id));
            const stampRecords = AppState.themeStampRecords || {};
            const unlockedParkIds = new Set(Object.keys(AppState.themeParkCheckins || {}));
            for (const [sKey, sRec] of Object.entries(stampRecords)) {
                if (!sRec || !Array.isArray(sRec.visits) || !sRec.visits.length) continue;
                if (sKey.startsWith('parks:')) unlockedParkIds.add(sKey.slice(6));
                else if (sKey.startsWith('wonders:')) wonderSet.add(sKey.slice(8));
                else if (sKey.startsWith('cruise:') && cruisePortCityIds.has(sKey.slice(7))) {
                    const cid = sKey.slice(7);
                    if (!visitedCities.some(c => c.id === cid && AppState.getVisitRecords(c.id).some(v => v.transport === 'ship'))) {
                        cruisePortCount++;
                    }
                }
            }
            const wonderCount = wonderSet.size;
            const parkCheckinCount = unlockedParkIds.size;
            let planeSpotPhotoCount = 0;
            for (const f of flights) {
                if (f.flightLogPhotoId) planeSpotPhotoCount++;
                if (f.aircraftPhotoId) planeSpotPhotoCount++;
            }
            // 计算单年最高活跃天数
            const activeDaysByYear = new Map();
            const markYearDay = (ymd) => {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || '')) return;
                const y = ymd.slice(0, 4);
                let set = activeDaysByYear.get(y);
                if (!set) { set = new Set(); activeDaysByYear.set(y, set); }
                set.add(ymd);
            };
            for (const c of visitedCities) {
                for (const v of AppState.getVisitRecords(c.id)) {
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date || '')) continue;
                    const days = Math.min(30, Math.max(1, Math.round(Number(v.days) || 1)));
                    const [yy, mm, dd] = v.date.split('-').map(Number);
                    const cap = c.id === (AppState.homeCityId || 'cn_shanghai') ? 1 : days;
                    for (let k = 0; k < cap; k++) {
                        const dt = new Date(yy, mm - 1, dd + k);
                        markYearDay(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`);
                    }
                }
            }
            for (const f of flights) markYearDay(f.date);
            let maxYearlyActiveDays = 0;
            for (const set of activeDaysByYear.values()) maxYearlyActiveDays = Math.max(maxYearlyActiveDays, set.size);

            const extremes = [
                { label: '最北足迹', val: north ? `${north.name}` : '待解锁', meta: north ? `${Math.abs(north.lat).toFixed(2)}°${north.lat >= 0 ? 'N' : 'S'} · ${north.sub}` : '--' },
                { label: '最南足迹', val: south ? `${south.name}` : '待解锁', meta: south ? `${Math.abs(south.lat).toFixed(2)}°${south.lat >= 0 ? 'N' : 'S'} · ${south.sub}` : '--' },
                { label: AppState.dataMode === 'airport' ? '距上海最远机场' : '距出发地最远', val: farthest && farthest.km > 0 ? `${farthest.name}` : '待解锁', meta: farthest && farthest.km > 0 ? `${farthest.km.toLocaleString()} km` : '--' },
                { label: '最东 / 最西跨度', val: east && west ? `${east.name} ↔ ${west.name}` : '待解锁', meta: east && west ? `${east.lon.toFixed(1)}° ~ ${west.lon.toFixed(1)}°` : '--' },
                { label: '停留最久城市', val: longestStay ? `${longestStay.name}` : '待记录天数', meta: longestStay ? `累计停留 ${longestStay.days} 天` : '可在手账填写天数' },
                { label: longestFlight ? '最长单程航段' : '重访最多城市', val: longestFlight ? longestFlight.label : (mostVisits ? mostVisits.name : '待解锁'), meta: longestFlight ? `${longestFlight.km.toLocaleString()} km` : (mostVisits ? `到访 ${mostVisits.count} 次` : '--') }
            ];

            const badges = [
                { id: 'first_spark', icon: 'fa-star', title: '初启星迹', desc: '点亮第 1 座旅行目的地', unlocked: visitedCities.length >= 1, progress: `${Math.min(1, visitedCities.length)}/1` },
                { id: 'cities_10', icon: 'fa-location-dot', title: '十城漫记', desc: '足迹点亮至少 10 座城市与目的地', unlocked: visitedCities.length >= 10, progress: `${Math.min(10, visitedCities.length)}/10` },
                { id: 'cities_30', icon: 'fa-map-location-dot', title: '三十城巡礼', desc: '足迹累计点亮 30 座城市', unlocked: visitedCities.length >= 30, progress: `${Math.min(30, visitedCities.length)}/30` },
                { id: 'cities_50', icon: 'fa-city', title: '半百城邦', desc: '足迹累计点亮 50 座城市', unlocked: visitedCities.length >= 50, progress: `${Math.min(50, visitedCities.length)}/50` },
                { id: 'cities_100', icon: 'fa-trophy', title: '百城博物志', desc: '足迹点亮突破 100 座城市', unlocked: visitedCities.length >= 100, progress: `${Math.min(100, visitedCities.length)}/100` },
                { id: 'china_10', icon: 'fa-landmark', title: '神州十省', desc: '足迹或航线覆盖 10 个中国省级行政区', unlocked: allProvs.size >= 10, progress: `${Math.min(10, allProvs.size)}/10` },
                { id: 'china_20', icon: 'fa-mountain-sun', title: '山河二十州', desc: '足迹或航线覆盖 20 个中国省级行政区', unlocked: allProvs.size >= 20, progress: `${Math.min(20, allProvs.size)}/20` },
                { id: 'china_34', icon: 'fa-crown', title: '九州遍览', desc: '集齐中国全部 34 个省级行政区', unlocked: allProvs.size >= 34, progress: `${Math.min(34, allProvs.size)}/34` },
                { id: 'countries_5', icon: 'fa-passport', title: '五国护照印', desc: '抵达至少 5 个国家或地区', unlocked: countries.size >= 5, progress: `${Math.min(5, countries.size)}/5` },
                { id: 'countries_10', icon: 'fa-earth-americas', title: '十国行者', desc: '抵达 10 个国家或地区', unlocked: countries.size >= 10, progress: `${Math.min(10, countries.size)}/10` },
                { id: 'countries_25', icon: 'fa-flag', title: '世界公民', desc: '抵达 25 个国家或地区', unlocked: countries.size >= 25, progress: `${Math.min(25, countries.size)}/25` },
                { id: 'continents_3', icon: 'fa-globe', title: '洲际漫游', desc: '足迹跨越至少 3 个大洲', unlocked: continents.size >= 3, progress: `${Math.min(3, continents.size)}/3` },
                { id: 'continents_6', icon: 'fa-earth-asia', title: '六洲通达', desc: '解锁全部 6 个常住大洲', unlocked: inhabitedContinents >= 6, progress: `${inhabitedContinents}/6` },
                { id: 'polar_explorer', icon: 'fa-snowflake', title: '极地远征', desc: '踏足南极洲（第七大洲）或深入北极圈 (≥66.5°N)', unlocked: hasPolar, progress: hasPolar ? '已达成' : '未达成' },
                { id: 'equator_crosser', icon: 'fa-compass', title: '赤道跨越者', desc: '同时拥有南北半球探索足迹', unlocked: hasNorthHemi && hasSouthHemi, progress: `${(hasNorthHemi ? 1 : 0) + (hasSouthHemi ? 1 : 0)}/2` },
                { id: 'earth_circle', icon: 'fa-route', title: '万里绕地', desc: '探索或飞行里程突破赤道周长 (40,075 km)', unlocked: bestKm >= 40075, progress: `${Math.min(100, Math.round(bestKm / 400.75))}%` },
                { id: 'km_100k', icon: 'fa-meteor', title: '十万公里星程', desc: '累计探索或飞行里程突破 100,000 km', unlocked: bestKm >= 100000, progress: `${Math.min(100, Math.round(bestKm / 1000))}%` },
                { id: 'stay_30', icon: 'fa-calendar-days', title: '三十昼夜', desc: '手账累计记录在旅途停留满 30 天', unlocked: totalStayDays >= 30, progress: `${Math.min(30, totalStayDays)}/30 天` },
                { id: 'stay_100', icon: 'fa-suitcase-rolling', title: '百日在途', desc: '手账累计记录在旅途停留满 100 天', unlocked: totalStayDays >= 100, progress: `${Math.min(100, totalStayDays)}/100 天` },
                { id: 'old_friend_city', icon: 'fa-heart', title: '故地重游', desc: '单座城市累计记录到访至少 3 次', unlocked: maxRevisitCount >= 3, progress: `${Math.min(3, maxRevisitCount)}/3 次` },
                { id: 'multi_transport', icon: 'fa-train-subway', title: '水陆空全能旅人', desc: '在手账中记录至少 3 种不同出行方式', unlocked: usedTransports.size >= 3, progress: `${Math.min(3, usedTransports.size)}/3 种` },
                { id: 'polaroid_keeper', icon: 'fa-camera-retro', title: '光影手账家', desc: '上传拍立得瞬间或写下 5 篇旅行记忆', unlocked: photoCount >= 1 || notesCount >= 5, progress: photoCount >= 1 ? `${photoCount} 张相片` : `${Math.min(5, notesCount)}/5 篇` },
                { id: 'wishlist_planner', icon: 'fa-bookmark', title: '远方星图清单', desc: '在愿望清单收藏至少 5 个想去的目的地', unlocked: wishlistCount >= 5, progress: `${Math.min(5, wishlistCount)}/5` },
                { id: 'first_flight', icon: 'fa-plane-departure', title: '冲上云霄', desc: '记录第 1 段民航航班', unlocked: flights.length >= 1, progress: `${Math.min(1, flights.length)}/1` },
                { id: 'frequent_flyer', icon: 'fa-plane-up', title: '空中飞人', desc: '累计记录 20 段航班', unlocked: flights.length >= 20, progress: `${Math.min(20, flights.length)}/20` },
                { id: 'century_wings', icon: 'fa-jet-fighter-up', title: '百段星航', desc: '累计记录 100 段民航航程', unlocked: flights.length >= 100, progress: `${Math.min(100, flights.length)}/100` },
                { id: 'airports_15', icon: 'fa-tower-observation', title: '枢纽穿行者', desc: '足迹点亮至少 15 座机场', unlocked: usedAirports.length >= 15, progress: `${Math.min(15, usedAirports.length)}/15` },
                { id: 'airlines_5', icon: 'fa-ticket', title: '航司收藏家', desc: '搭乘过至少 5 家不同航空公司航班', unlocked: airlinesSet.size >= 5, progress: `${Math.min(5, airlinesSet.size)}/5` },
                { id: 'airlines_12', icon: 'fa-building-flag', title: '万国航司品鉴官', desc: '搭乘过至少 12 家不同航空公司航班', unlocked: airlinesSet.size >= 12, progress: `${Math.min(12, airlinesSet.size)}/12` },
                { id: 'alliance_slam', icon: 'fa-shield-halved', title: '三大联盟满贯', desc: '集齐天合联盟、星空联盟与寰宇一家航班', unlocked: alliances.size >= 3, progress: `${alliances.size}/3` },
                { id: 'widebody_fan', icon: 'fa-plane', title: '宽体客机控', desc: '解锁宽体客机飞行体验 (A330/350/380/747/777/787)', unlocked: hasWidebody, progress: hasWidebody ? '已解锁' : '待体验' },
                { id: 'double_deck_giant', icon: 'fa-chess-queen', title: '空中女皇与巨无霸', desc: '搭乘过波音 747 或空客 A380 双层传奇客机', unlocked: hasDoubleDeck, progress: hasDoubleDeck ? '已解锁' : '待体验' },
                { id: 'domestic_wings', icon: 'fa-feather-pointed', title: '国产翼见证者', desc: '搭乘国产民机 C919 或 ARJ21', unlocked: hasComac, progress: hasComac ? '已解锁' : '待体验' },
                { id: 'long_haul_8k', icon: 'fa-clock-rotate-left', title: '超长洲际航程', desc: '完成单程 ≥ 8,000 km 的跨洋/洲际长途飞行', unlocked: longestFlightKm >= 8000, progress: `${longestFlightKm.toLocaleString()} km` },
                { id: 'short_hop_500', icon: 'fa-bolt', title: '超短途跳岛飞人', desc: '体验单程 ≤ 500 km 的袖珍短途航线', unlocked: shortHopCount >= 1, progress: shortHopCount >= 1 ? `${shortHopCount} 段` : '待体验' },
                { id: 'cross_dateline', icon: 'fa-earth-oceania', title: '飞越国际日期变更线', desc: '拥有跨太平洋或跨越 180° 经线的航段', unlocked: hasCrossDateline, progress: hasCrossDateline ? '已达成' : '未达成' },
                { id: 'stopover_voyager', icon: 'fa-code-branch', title: '中转经停达人', desc: '记录至少 1 段经停或中转航班', unlocked: hasStopoverFlight, progress: hasStopoverFlight ? '已记录' : '未记录' },
                { id: 'tail_spotter', icon: 'fa-magnifying-glass', title: '机号与涂装猎人', desc: '为航班记录机号或彩绘/特殊涂装记忆', unlocked: hasTailOrLivery, progress: hasTailOrLivery ? '已记录' : '未记录' },
                { id: 'plane_reunion', icon: 'fa-repeat', title: '万里重逢老熟机', desc: '在不同航段中 2 次及以上搭乘同一注册号的飞机', unlocked: reunionList.length >= 1, progress: reunionList.length >= 1 ? `${reunionList.length} 架 · 最高 ×${maxPlaneReunion}` : '待重逢' },
                { id: 'red_eye_owl', icon: 'fa-moon', title: '红眼夜航猫头鹰', desc: '搭乘过深夜至凌晨 (22:00–04:59) 起飞的夜航航班', unlocked: redEyeCount >= 1, progress: redEyeCount >= 1 ? `${redEyeCount} 次` : '0/1' },
                { id: 'early_bird_jet', icon: 'fa-mug-saucer', title: '早八赶机特种兵', desc: '搭乘过清晨 (05:00–07:59) 起飞的早班机', unlocked: earlyBirdCount >= 1, progress: earlyBirdCount >= 1 ? `${earlyBirdCount} 次` : '0/1' },
                { id: 'window_seat_5', icon: 'fa-cloud-sun', title: '铁杆靠窗观云党', desc: '累计 5 段航班选择靠窗座位俯瞰山河云海', unlocked: windowSeatCount >= 5, progress: `${Math.min(5, windowSeatCount)}/5` },
                { id: 'premium_cabin', icon: 'fa-champagne-glasses', title: '两舱云端尊享', desc: '解锁商务舱或头等舱飞行体验', unlocked: premiumCabinCount >= 1, progress: premiumCabinCount >= 1 ? `${premiumCabinCount} 次` : '待解锁' },
                { id: 'vintage_jet_15y', icon: 'fa-hourglass-half', title: '老兵不死·经典机龄', desc: '搭乘过机龄 ≥ 15 年的资深功勋客机', unlocked: hasVintageJet, progress: hasVintageJet ? '已见证' : '未记录' },
                { id: 'fresh_jet_1y', icon: 'fa-wand-sparkles', title: '新机首航嗅探者', desc: '搭乘过机龄 ≤ 1 年的崭新出厂客机', unlocked: hasFreshJet, progress: hasFreshJet ? '已达成' : '未记录' },
                { id: 'aviation_archivist', icon: 'fa-clipboard-check', title: '票根与FlightLog藏家', desc: '为航班上传实拍登机牌、Flight Log 或自拍客机照', unlocked: flightAttachmentCount >= 1, progress: flightAttachmentCount >= 1 ? `已藏 ${flightAttachmentCount} 张` : '0/1' },
                { id: 'cruise_voyager', icon: 'fa-ship', title: '海上邮轮远航家', desc: '在手账中记录搭乘邮轮或轮渡出海巡游', unlocked: cruiseTripCount >= 1, progress: cruiseTripCount >= 1 ? `${cruiseTripCount} 次` : '0/1' },
                { id: 'rail_voyager_5', icon: 'fa-train', title: '铁道千里漫游者', desc: '累计记录至少 5 次高铁或火车铁道出行', unlocked: trainTripCount >= 5, progress: `${Math.min(5, trainTripCount)}/5` },
                { id: 'road_trip_3', icon: 'fa-car-side', title: '自由公路自驾客', desc: '累计记录至少 3 次自驾或公路旅行', unlocked: roadTripCount >= 3, progress: `${Math.min(3, roadTripCount)}/3` },
                { id: 'island_collector_5', icon: 'fa-umbrella-beach', title: '海岛控收集癖', desc: '足迹点亮至少 5 座海岛度假目的地', unlocked: islandVisitedCount >= 5, progress: `${Math.min(5, islandVisitedCount)}/5` },
                { id: 'hk_mo_tw_slam', icon: 'fa-bridge-water', title: '港澳台大满贯', desc: '足迹同时点亮中国香港、中国澳门与中国台湾', unlocked: hkMoTwCount >= 3, progress: `${hkMoTwCount}/3` },
                { id: 'gourmet_5', icon: 'fa-utensils', title: '寻味山海美食家', desc: '在至少 5 座城市手账标记「美食之旅」印象', unlocked: foodieCityCount >= 5, progress: `${Math.min(5, foodieCityCount)}/5` },
                { id: 'cruise_ports_3', icon: 'fa-anchor', title: '深蓝邮轮船长', desc: '以邮轮/轮渡方式停靠至少 3 座国际或日韩海港', unlocked: cruisePortCount >= 3, progress: `${Math.min(3, cruisePortCount)}/3 港` },
                { id: 'cruise_ports_8', icon: 'fa-water', title: '蔚蓝远洋航海家', desc: '以邮轮/轮渡方式停靠至少 8 座邮轮名港', unlocked: cruisePortCount >= 8, progress: `${Math.min(8, cruisePortCount)}/8 港` },
                { id: 'plateau_eagle', icon: 'fa-mountain', title: '雪域高原雄鹰', desc: '飞抵至少 1 座海拔 ≥ 2,000m 高原机场（如丽江/拉萨/稻城/昆明等）', unlocked: plateauCount >= 1, progress: plateauCount >= 1 ? `${plateauCount} 座` : '0/1' },
                { id: 'farewell_airport', icon: 'fa-heart-crack', title: '晚安·传奇老机场', desc: '在即将谢幕前打卡厦门高崎 (XMN) 或大连周水子 (DLC)', unlocked: farewellCount >= 1, progress: farewellCount >= 1 ? `${farewellCount}/2 座` : '0/1' },
                { id: 'niche_airport_3', icon: 'fa-binoculars', title: '传奇跑道猎人', desc: '打卡至少 3 座「传奇与特色小众机场」图鉴机场', unlocked: nicheAptCount >= 3, progress: `${Math.min(3, nicheAptCount)}/3 座` },
                { id: 'mega_hub_5', icon: 'fa-tower-broadcast', title: '全球超级枢纽通', desc: '起降覆盖至少 5 座全球超级枢纽机场', unlocked: hubAptCount >= 5, progress: `${Math.min(5, hubAptCount)}/5 座` },
                { id: 'mega_hub_12', icon: 'fa-earth-europe', title: '世界航网执掌者', desc: '起降覆盖至少 12 座全球超级枢纽机场', unlocked: hubAptCount >= 12, progress: `${Math.min(12, hubAptCount)}/12 座` },
                { id: 'airports_30', icon: 'fa-plane-arrival', title: '三十座停机坪印记', desc: '累计飞抵至少 30 座不同民航机场', unlocked: usedAirports.length >= 30, progress: `${Math.min(30, usedAirports.length)}/30` },
                { id: 'park_dreamer_2', icon: 'fa-wand-sparkles', title: '造梦奇境入场券', desc: '在主题乐园集邮册手动打卡至少 2 座顶级主题乐园', unlocked: parkCheckinCount >= 2, progress: `${Math.min(2, parkCheckinCount)}/2 座` },
                { id: 'park_master_5', icon: 'fa-hat-wizard', title: '全球乐园巡梦师', desc: '在主题乐园集邮册手动打卡至少 5 座顶级主题乐园', unlocked: parkCheckinCount >= 5, progress: `${Math.min(5, parkCheckinCount)}/5 座` },
                { id: 'wonder_seeker_3', icon: 'fa-monument', title: '文明奇观寻迹者', desc: '点亮至少 3 处世界遗产与人文奇观坐标', unlocked: wonderCount >= 3, progress: `${Math.min(3, wonderCount)}/3 处` },
                { id: 'wonder_keeper_10', icon: 'fa-scroll', title: '人类遗产守望者', desc: '点亮至少 10 处世界遗产与人文奇观坐标', unlocked: wonderCount >= 10, progress: `${Math.min(10, wonderCount)}/10 处` },
                { id: 'moon_10pct', icon: 'fa-moon', title: '奔月征程十分之一', desc: '探索或飞行里程突破地月距离 10% (38,440 km)', unlocked: bestKm >= 38440, progress: `${Math.min(100, Math.round(bestKm / 384.4))}%` },
                { id: 'moon_reach', icon: 'fa-rocket', title: '星辰大海·登月里程', desc: '探索或飞行里程突破地月平均距离 (384,400 km)', unlocked: bestKm >= 384400, progress: `${Math.min(100, Math.round(bestKm / 3844))}%` },
                { id: 'plane_spotter_3', icon: 'fa-camera', title: '资深航空拍机党', desc: '累计上传至少 3 张自拍客机照或机长签名 Flight Log', unlocked: planeSpotPhotoCount >= 3, progress: `${Math.min(3, planeSpotPhotoCount)}/3 张` },
                { id: 'yearly_active_30', icon: 'fa-fire', title: '全年在途星旅者', desc: '单一年份累计出行或飞行活跃天数达到 30 天', unlocked: maxYearlyActiveDays >= 30, progress: `${Math.min(30, maxYearlyActiveDays)}/30 天` }
            ];

            return { extremes, badges, unlockedBadges: badges.filter(b => b.unlocked) };
        }
    };

    /* ======================== 5.5 实时汇率换算引擎（以人民币 CNY 为统计基准，含本地缓存与离线兜底） ======================== */
    const CurrencyRateService = {
        STORAGE_KEY: 'starpath_fx_rates_v1',
        // [ISO代码, 显示符号, 中文名称, 1单位货币≈人民币CNY兜底参考汇率]
        CURRENCIES: [
            ['CNY', '¥', '人民币 CNY', 1],
            ['USD', '$', '美元 USD', 7.25],
            ['EUR', '€', '欧元 EUR', 7.85],
            ['JPY', 'JP¥', '日元 JPY', 0.048],
            ['HKD', 'HK$', '港元 HKD', 0.93],
            ['GBP', '£', '英镑 GBP', 9.20],
            ['KRW', '₩', '韩元 KRW', 0.0052],
            ['THB', '฿', '泰铢 THB', 0.21],
            ['SGD', 'S$', '新加坡元 SGD', 5.40],
            ['MYR', 'RM', '马币 MYR', 1.63],
            ['TWD', 'NT$', '新台币 TWD', 0.225],
            ['MOP', 'MOP$', '澳门元 MOP', 0.90],
            ['AUD', 'A$', '澳元 AUD', 4.70],
            ['CAD', 'C$', '加元 CAD', 5.18],
            ['CHF', 'CHF', '瑞士法郎 CHF', 8.20],
            ['NZD', 'NZ$', '纽元 NZD', 4.28],
            ['AED', 'AED', '迪拉姆 AED', 1.97],
            ['TRY', '₺', '里拉 TRY', 0.21],
            ['RUB', '₽', '卢布 RUB', 0.072],
            ['VND', '₫', '越南盾 VND', 0.000285],
            ['IDR', 'Rp', '印尼盾 IDR', 0.000455]
        ],
        _liveRatesToCny: null,
        _updatedAt: '',
        _source: 'builtin',
        _fetching: false,

        normalizeCode(raw) {
            const s = String(raw || '').trim();
            if (!s) return 'CNY';
            const upper = s.toUpperCase();
            const alias = {
                '¥': 'CNY', 'RMB': 'CNY', 'CNY': 'CNY',
                '$': 'USD', 'US$': 'USD', 'USD': 'USD',
                '€': 'EUR', 'EUR': 'EUR',
                'JP¥': 'JPY', 'JPY': 'JPY',
                'HK$': 'HKD', 'HKD': 'HKD',
                '£': 'GBP', 'GBP': 'GBP',
                '₩': 'KRW', 'KRW': 'KRW',
                '฿': 'THB', 'THB': 'THB',
                'S$': 'SGD', 'SGD': 'SGD',
                'RM': 'MYR', 'MYR': 'MYR',
                'NT$': 'TWD', 'TWD': 'TWD',
                'MOP$': 'MOP', 'MOP': 'MOP',
                'A$': 'AUD', 'AUD': 'AUD',
                'C$': 'CAD', 'CAD': 'CAD',
                'CHF': 'CHF',
                'NZ$': 'NZD', 'NZD': 'NZD',
                'AED': 'AED',
                '₺': 'TRY', 'TRY': 'TRY',
                '₽': 'RUB', 'RUB': 'RUB',
                '₫': 'VND', 'VND': 'VND',
                'RP': 'IDR', 'IDR': 'IDR'
            };
            if (alias[upper]) return alias[upper];
            const found = this.CURRENCIES.find(c => c[0] === upper || c[1].toUpperCase() === upper);
            return found ? found[0] : 'CNY';
        },

        getMeta(raw) {
            const code = this.normalizeCode(raw);
            return this.CURRENCIES.find(c => c[0] === code) || this.CURRENCIES[0];
        },

        getSymbol(raw) {
            return this.getMeta(raw)[1];
        },

        _ensureLoaded() {
            if (this._liveRatesToCny) return;
            this._liveRatesToCny = {};
            for (const [code, , , defRate] of this.CURRENCIES) this._liveRatesToCny[code] = defRate;
            try {
                const cached = JSON.parse(window.localStorage.getItem(this.STORAGE_KEY) || 'null');
                if (cached && cached.rates && typeof cached.rates === 'object') {
                    for (const [k, v] of Object.entries(cached.rates)) {
                        const num = Number(v);
                        if (Number.isFinite(num) && num > 0) this._liveRatesToCny[k] = num;
                    }
                    this._updatedAt = String(cached.updatedAt || '');
                    this._source = String(cached.source || 'cache');
                }
            } catch (_) {}
        },

        getCnyRate(raw) {
            this._ensureLoaded();
            const code = this.normalizeCode(raw);
            if (code === 'CNY') return 1;
            const rate = this._liveRatesToCny[code];
            if (Number.isFinite(rate) && rate > 0) return rate;
            return this.getMeta(code)[3] || 1;
        },

        toCny(amount, rawCurrency) {
            const val = Number(amount) || 0;
            if (!val) return 0;
            return val * this.getCnyRate(rawCurrency);
        },

        getStatusText() {
            this._ensureLoaded();
            if (this._updatedAt && this._source !== 'builtin') {
                const d = new Date(this._updatedAt);
                const hh = Number.isFinite(d.getTime()) ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : this._updatedAt.slice(0, 16);
                return `实时汇率 (${hh} 更新 · 统一折算人民币 ¥)`;
            }
            return '内置参考汇率 (统一折算人民币 ¥ · 点右侧可联网更新)';
        },

        async refreshRates(silent = true) {
            if (this._fetching) return false;
            this._fetching = true;
            this._ensureLoaded();
            const applyCnyBaseMap = (ratesFromCny, sourceTag) => {
                if (!ratesFromCny || typeof ratesFromCny !== 'object') return false;
                let updated = 0;
                for (const [code] of this.CURRENCIES) {
                    if (code === 'CNY') { this._liveRatesToCny.CNY = 1; continue; }
                    const perCny = Number(ratesFromCny[code] ?? ratesFromCny[code.toLowerCase()]);
                    if (Number.isFinite(perCny) && perCny > 0) {
                        this._liveRatesToCny[code] = 1 / perCny;
                        updated++;
                    }
                }
                if (updated < 5) return false;
                this._updatedAt = new Date().toISOString();
                this._source = sourceTag;
                try {
                    window.localStorage.setItem(this.STORAGE_KEY, JSON.stringify({
                        rates: this._liveRatesToCny,
                        updatedAt: this._updatedAt,
                        source: sourceTag
                    }));
                } catch (_) {}
                return true;
            };
            const endpoints = [
                { url: 'https://open.er-api.com/v6/latest/CNY', pick: d => d?.rates, tag: 'open.er-api' },
                { url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.json', pick: d => d?.cny, tag: 'currency-api' }
            ];
            let ok = false;
            try {
                for (const ep of endpoints) {
                    try {
                        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
                        const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
                        const resp = await fetch(ep.url, ctrl ? { signal: ctrl.signal } : undefined);
                        if (timer) clearTimeout(timer);
                        if (!resp.ok) continue;
                        const json = await resp.json();
                        if (applyCnyBaseMap(ep.pick(json), ep.tag)) { ok = true; break; }
                    } catch (_) {}
                }
            } finally {
                this._fetching = false;
            }
            if (typeof UI !== 'undefined' && UI.isModalVisible && UI.isModalVisible('tripPlannerBudgetModal')) {
                UI.renderTripPlannerModal();
            }
            if (!silent && typeof UI !== 'undefined' && UI.showToast) {
                UI.showToast(ok ? '✅ 已更新最新实时汇率，并重新折算人民币统计' : '⚠️ 当前网络暂不可用，已使用本地缓存/参考汇率', ok ? 'success' : 'warning');
            }
            return ok;
        },

        ensureFreshRates() {
            this._ensureLoaded();
            const ageMs = this._updatedAt ? (Date.now() - new Date(this._updatedAt).getTime()) : Infinity;
            if (!Number.isFinite(ageMs) || ageMs > 6 * 3600 * 1000) {
                this.refreshRates(true);
            }
        }
    };
