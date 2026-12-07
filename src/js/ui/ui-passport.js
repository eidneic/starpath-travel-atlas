Object.assign(UI, {
        // ================= 环球电子护照签证印章册（名片地标纹章级 · 剔除中国大陆 / 保留港澳台 / 日韩精细分章） =================
        _passportContinent: 'all',

        getPassportTransportIcon(transportKey) {
            if (transportKey === 'ship') return '⚓';
            if (transportKey === 'train') return '🚄';
            if (transportKey === 'car' || transportKey === 'bus') return '🚗';
            if (transportKey === 'walk' || transportKey === 'bike') return '🚶';
            return '✈';
        },

        resolvePassportStampSpec({ country, rawIso, continent, portLabel, transport = '', isCruise = false, isJeju = false }) {
            const cn = String(country || '').trim();
            if (!cn) return null;
            const iso = rawIso !== null && rawIso !== undefined && String(rawIso).trim() !== ''
                ? String(rawIso).trim().padStart(3, '0')
                : '';
            if (AppState.isMainlandChinaCountry(cn, iso)) return null;
            const modeIcon = isCruise ? '⚓' : (transport ? this.getPassportTransportIcon(transport) : '');

            if (iso === '344' || /香港|hong\s*kong/i.test(cn)) {
                return { key: 'HKG', country: '中国香港', enTitle: 'HONG KONG SAR', iso: '344', continent: '亚洲', portIcon: modeIcon || '🛂', presetInk: '#9d174d', presetShape: 'oct_harbour', landmark: 'hk' };
            }
            if (iso === '446' || /澳门|macau|macao/i.test(cn)) {
                return { key: 'MAC', country: '中国澳门', enTitle: 'MACAO SAR', iso: '446', continent: '亚洲', portIcon: modeIcon || '🏛', presetInk: '#065f46', presetShape: 'arch_heritage', landmark: 'mo' };
            }
            if (iso === '158' || /台湾|taiwan/i.test(cn)) {
                return { key: 'TWN', country: '中国台湾', enTitle: 'TAIWAN · CHINA', iso: '158', continent: '亚洲', portIcon: modeIcon || '🛂', presetInk: '#0369a1', presetShape: 'scallop_rect', landmark: 'tw' };
            }
            if (iso === '392' || cn === '日本' || /japan/i.test(cn)) {
                if (isCruise) {
                    return { key: 'JP_CRUISE', country: '日本 · 邮轮', enTitle: 'JAPAN · SEAPORT CRUISE', iso: '392', continent: '亚洲', portIcon: '⚓', presetInk: '#0f4c81', presetShape: 'nautical_wave', landmark: 'jp_cruise' };
                }
                return { key: 'JP_AIR', country: '日本', enTitle: 'JAPAN · IMMIGRATION', iso: '392', continent: '亚洲', portIcon: modeIcon || '✈', presetInk: '#be123c', presetShape: 'hanko_sakura', landmark: 'jp_air' };
            }
            if (iso === '410' || cn === '韩国' || /korea/i.test(cn)) {
                if (isJeju) {
                    return { key: 'KR_JEJU', country: '韩国 · 济州岛', enTitle: 'JEJU SPECIAL ISLAND', iso: '410', continent: '亚洲', portIcon: modeIcon || '🌴', presetInk: '#c2410c', presetShape: 'island_oval', landmark: 'kr_jeju' };
                }
                return { key: 'KR_MAIN', country: '韩国', enTitle: 'REPUBLIC OF KOREA', iso: '410', continent: '亚洲', portIcon: modeIcon || '✈', presetInk: '#1e3a8a', presetShape: 'oct_palace', landmark: 'kr_main' };
            }

            const enMap = {
                '702': ['SINGAPORE', 'sg'], '764': ['THAILAND', 'th'], '458': ['MALAYSIA', 'my'],
                '704': ['VIETNAM', 'vn'], '360': ['INDONESIA', 'id'], '608': ['PHILIPPINES', 'island'],
                '462': ['MALDIVES', 'mv'], '356': ['INDIA', 'in'], '784': ['U.A.E.', 'ae'],
                '792': ['TÜRKIYE', 'tr'], '634': ['QATAR', 'ae'], '682': ['SAUDI ARABIA', 'desert'],
                '250': ['FRANCE', 'fr'], '826': ['UNITED KINGDOM', 'gb'], '380': ['ITALIA', 'it'],
                '724': ['ESPAÑA', 'es'], '756': ['SWITZERLAND', 'ch'], '276': ['GERMANY', 'de'],
                '528': ['NETHERLANDS', 'nl'], '300': ['HELLAS · GREECE', 'gr'], '352': ['ICELAND', 'is'],
                '643': ['RUSSIA', 'ru'], '040': ['AUSTRIA', 'ch'], '203': ['CZECHIA', 'eu'],
                '620': ['PORTUGAL', 'eu'], '578': ['NORWAY', 'is'], '752': ['SWEDEN', 'eu'], '246': ['FINLAND', 'is'],
                '840': ['U.S.A. · ADMITTED', 'us'], '124': ['CANADA', 'ca'], '484': ['MÉXICO', 'mx'],
                '076': ['BRASIL', 'br'], '604': ['PERÚ', 'pe'], '032': ['ARGENTINA', 'ch'], '152': ['CHILE', 'ch'],
                '036': ['AUSTRALIA', 'au'], '554': ['NEW ZEALAND', 'nz'], '818': ['EGYPT', 'eg'],
                '504': ['MOROCCO', 'desert'], '710': ['SOUTH AFRICA', 'af'], '404': ['KENYA', 'af'], '010': ['ANTARCTICA', 'aq']
            };
            const matched = enMap[iso] || null;
            return {
                key: iso || cn,
                country: cn,
                enTitle: matched ? matched[0] : (String(portLabel || cn).toUpperCase().slice(0, 16)),
                iso,
                continent: continent || '亚洲',
                portIcon: modeIcon || '✈',
                presetInk: '',
                presetShape: '',
                landmark: matched ? matched[1] : 'globe'
            };
        },

        collectPassportStamps() {
            const byStampKey = new Map();

            const addStampRecord = (spec, dateStr, portLabel, detailRecord) => {
                if (!spec) return;
                let entry = byStampKey.get(spec.key);
                if (!entry) {
                    entry = {
                        ...spec,
                        firstDate: dateStr || '',
                        latestDate: dateStr || '',
                        port: portLabel || spec.country,
                        count: 0,
                        places: new Set(),
                        records: []
                    };
                    byStampKey.set(spec.key, entry);
                }
                entry.count++;
                if (portLabel) entry.places.add(portLabel);
                if (detailRecord) entry.records.push(detailRecord);
                if (dateStr) {
                    if (!entry.firstDate || dateStr < entry.firstDate) {
                        entry.firstDate = dateStr;
                        if (portLabel) entry.port = portLabel;
                        if (spec.portIcon) entry.portIcon = spec.portIcon;
                    }
                    if (!entry.latestDate || dateStr > entry.latestDate) {
                        entry.latestDate = dateStr;
                    }
                }
            };

            // 严格仅统计非中国大陆城市手账中明确选择「是否为入境 = 是」的记录（避免机场中转过境或跨零点红眼航班造成重复累加）
            for (const c of AppState.getAllCities()) {
                if (!AppState.visited[c.id] || AppState.isMainlandChinaCity(c)) continue;
                const visits = AppState.getVisitRecords(c.id);
                const isJejuCity = c.id === 'kr_jeju' || /济州|jeju/i.test(`${c.name || ''} ${c.en || ''}`);
                for (let vIdx = 0; vIdx < visits.length; vIdx++) {
                    const v = visits[vIdx];
                    if (!v || v.isEntry !== true) continue;
                    const isCruise = v.transport === 'ship';
                    const spec = this.resolvePassportStampSpec({
                        country: c.country,
                        rawIso: c.iso,
                        continent: c.continent,
                        portLabel: c.en || c.name,
                        transport: v.transport || '',
                        isCruise,
                        isJeju: isJejuCity
                    });
                    if (!spec) continue;
                    addStampRecord(spec, v.date || '', c.en || c.name, {
                        date: v.date || '',
                        cityId: c.id,
                        cityName: c.name,
                        cityEn: c.en || '',
                        visitIndex: vIdx,
                        transport: v.transport || 'plane',
                        transportIcon: this.getPassportTransportIcon(v.transport || 'plane'),
                        days: v.days || '',
                        tripLabel: v.tripLabel || '',
                        notes: v.notes || ''
                    });
                }
            }

            const list = [...byStampKey.values()];
            for (const st of list) {
                st.records.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
            }
            list.sort((a, b) => {
                if (a.firstDate && b.firstDate) return a.firstDate.localeCompare(b.firstDate);
                if (a.firstDate) return -1;
                if (b.firstDate) return 1;
                return b.count - a.count || a.country.localeCompare(b.country, 'zh-CN');
            });
            return list;
        },

        // 绘制各国/地区专属「国家名片地标」线描纹章（位于印章上半部核心徽章区，中心 (0, -24)，宽约 130，高约 52）
        drawPassportStampLandmark(ctx, type, ink) {
            ctx.save();
            ctx.translate(0, -24);
            ctx.strokeStyle = ink;
            ctx.fillStyle = ink;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            if (type === 'jp_air') {
                // 日本（航空）：旭日圆轮 + 富士山覆雪峰 + 东京塔 + 樱花瓣
                ctx.save();
                ctx.globalAlpha *= 0.22;
                ctx.beginPath(); ctx.arc(-16, -6, 17, 0, Math.PI * 2); ctx.fill();
                ctx.restore();
                // 富士山轮廓
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(-58, 20);
                ctx.quadraticCurveTo(-34, 15, -22, -6);
                ctx.lineTo(-10, -6);
                ctx.quadraticCurveTo(2, 15, 26, 20);
                ctx.stroke();
                // 山顶积雪折线
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(-25, 0); ctx.lineTo(-19, 3); ctx.lineTo(-16, -1); ctx.lineTo(-12, 3); ctx.lineTo(-7, 0);
                ctx.stroke();
                // 东京塔精细桁架轮廓
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.moveTo(36, -24); ctx.lineTo(36, -15);
                ctx.moveTo(36, -15); ctx.quadraticCurveTo(34, 4, 24, 20);
                ctx.moveTo(36, -15); ctx.quadraticCurveTo(38, 4, 48, 20);
                ctx.moveTo(30, 5); ctx.lineTo(42, 5);
                ctx.moveTo(27, 13); ctx.lineTo(45, 13);
                ctx.moveTo(32, -4); ctx.lineTo(40, -4);
                ctx.stroke();
                // 点缀樱花星瓣
                for (const [sx, sy] of [[-46, -10], [14, -14], [54, -6]]) {
                    ctx.beginPath(); ctx.arc(sx, sy, 2.3, 0, Math.PI * 2); ctx.fill();
                }
            } else if (type === 'jp_cruise') {
                // 日本·邮轮：远景富士山 + 豪华邮轮侧影 + 浮世绘海浪波纹
                ctx.save();
                ctx.globalAlpha *= 0.48;
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(8, 12); ctx.quadraticCurveTo(24, 8, 32, -8); ctx.lineTo(40, -8); ctx.quadraticCurveTo(48, 8, 62, 12);
                ctx.stroke();
                ctx.restore();
                // 豪华邮轮多层甲板船体
                ctx.lineWidth = 2.1;
                ctx.beginPath();
                ctx.moveTo(-54, 12); ctx.lineTo(-46, 2); ctx.lineTo(14, 2); ctx.lineTo(24, 12); ctx.closePath();
                ctx.stroke();
                ctx.lineWidth = 1.7;
                ctx.strokeRect(-38, -6, 42, 8);
                ctx.strokeRect(-30, -13, 28, 7);
                // 邮轮烟囱
                ctx.beginPath();
                ctx.moveTo(-14, -13); ctx.lineTo(-16, -21); ctx.lineTo(-8, -21); ctx.lineTo(-6, -13);
                ctx.stroke();
                // 海浪双卷纹
                ctx.lineWidth = 1.8;
                for (const wy of [16, 21]) {
                    ctx.beginPath();
                    for (let x = -56; x <= 52; x += 18) {
                        ctx.moveTo(x, wy);
                        ctx.quadraticCurveTo(x + 4.5, wy - 3.5, x + 9, wy);
                        ctx.quadraticCurveTo(x + 13.5, wy + 3.5, x + 18, wy);
                    }
                    ctx.stroke();
                }
            } else if (type === 'kr_main') {
                // 韩国本土：首尔 N 塔 + 崇礼门/景福宫飞檐重楼
                ctx.lineWidth = 2.0;
                // 宫殿基台与重檐
                ctx.beginPath();
                ctx.moveTo(-54, 20); ctx.lineTo(8, 20);
                ctx.moveTo(-46, 20); ctx.lineTo(-46, 10); ctx.moveTo(0, 20); ctx.lineTo(0, 10);
                ctx.moveTo(-52, 10); ctx.quadraticCurveTo(-23, 5, 6, 10);
                ctx.moveTo(-48, 2); ctx.quadraticCurveTo(-23, -5, 2, 2);
                ctx.stroke();
                // 城门拱券
                ctx.beginPath(); ctx.arc(-23, 20, 6, Math.PI, 0); ctx.stroke();
                // N 首尔塔
                ctx.lineWidth = 2.1;
                ctx.beginPath();
                ctx.moveTo(34, 20); ctx.lineTo(34, -8);
                ctx.moveTo(27, -8); ctx.lineTo(41, -8); ctx.lineTo(39, -14); ctx.lineTo(29, -14); ctx.closePath();
                ctx.moveTo(34, -14); ctx.lineTo(34, -24);
                ctx.moveTo(22, 20); ctx.quadraticCurveTo(34, 12, 46, 20);
                ctx.stroke();
            } else if (type === 'kr_jeju') {
                // 韩国·济州岛：汉拿山火山口 + 济州石头爷爷 Dol Hareubang + 柑橘海浪
                ctx.lineWidth = 1.9;
                // 汉拿山火山轮廓
                ctx.beginPath();
                ctx.moveTo(-56, 19); ctx.quadraticCurveTo(-32, 12, -18, -6);
                ctx.quadraticCurveTo(-11, -3, -4, -6);
                ctx.quadraticCurveTo(10, 12, 26, 19);
                ctx.stroke();
                // 石头爷爷雕像
                ctx.lineWidth = 2.1;
                ctx.beginPath();
                ctx.arc(38, -8, 8, Math.PI, 0);
                ctx.moveTo(27, -8); ctx.lineTo(49, -8);
                ctx.moveTo(30, -8); ctx.lineTo(28, 19); ctx.lineTo(48, 19); ctx.lineTo(46, -8);
                ctx.stroke();
                ctx.beginPath(); ctx.arc(35, -3, 1.6, 0, Math.PI * 2); ctx.arc(41, -3, 1.6, 0, Math.PI * 2); ctx.fill();
                ctx.beginPath(); ctx.moveTo(38, -2); ctx.lineTo(38, 3); ctx.stroke();
            } else if (type === 'hk') {
                // 中国香港：中银大厦几何棱柱 + 维港天际线 + 传统红帆船
                ctx.lineWidth = 1.9;
                // 中银大厦几何斜撑
                ctx.beginPath();
                ctx.moveTo(-44, 19); ctx.lineTo(-44, -18); ctx.lineTo(-30, -6); ctx.lineTo(-30, 19);
                ctx.moveTo(-44, -24); ctx.lineTo(-44, -18);
                ctx.moveTo(-44, 4); ctx.lineTo(-30, -6); ctx.moveTo(-44, 4); ctx.lineTo(-30, 19);
                // IFC 高塔
                ctx.rect(-20, -14, 13, 33);
                ctx.moveTo(-17, -18); ctx.lineTo(-10, -18);
                ctx.stroke();
                // 维港帆船
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.moveTo(8, 15); ctx.lineTo(46, 15); ctx.lineTo(40, 20); ctx.lineTo(14, 20); ctx.closePath();
                ctx.moveTo(26, 15); ctx.lineTo(26, -14);
                ctx.moveTo(26, -13); ctx.quadraticCurveTo(44, -4, 42, 11); ctx.lineTo(26, 11);
                ctx.moveTo(26, -8); ctx.quadraticCurveTo(13, 0, 14, 11); ctx.lineTo(26, 11);
                ctx.stroke();
            } else if (type === 'mo') {
                // 中国澳门：大三巴牌坊巴洛克阶梯立面 + 盛世莲花底座
                ctx.lineWidth = 1.9;
                ctx.beginPath();
                ctx.moveTo(-34, 19); ctx.lineTo(34, 19);
                ctx.strokeRect(-28, 7, 56, 12);
                ctx.strokeRect(-22, -5, 44, 12);
                ctx.strokeRect(-14, -15, 28, 10);
                ctx.beginPath();
                ctx.moveTo(-14, -15); ctx.lineTo(0, -23); ctx.lineTo(14, -15);
                ctx.moveTo(0, -23); ctx.lineTo(0, -27); ctx.moveTo(-3, -25); ctx.lineTo(3, -25);
                ctx.stroke();
                // 三门拱洞
                for (const gx of [-16, 0, 16]) {
                    ctx.beginPath(); ctx.arc(gx, 19, 4, Math.PI, 0); ctx.stroke();
                }
            } else if (type === 'tw') {
                // 中国台湾：台北 101 竹节摩天塔 + 阿里山云海峰峦
                ctx.lineWidth = 2.0;
                ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(0, -17); ctx.stroke();
                for (let seg = 0; seg < 4; seg++) {
                    const topY = -17 + seg * 8;
                    ctx.beginPath();
                    ctx.moveTo(-9, topY); ctx.lineTo(9, topY);
                    ctx.lineTo(7, topY + 8); ctx.lineTo(-7, topY + 8); ctx.closePath();
                    ctx.stroke();
                }
                ctx.strokeRect(-8, 15, 16, 5);
                // 远山云峦
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(-54, 20); ctx.quadraticCurveTo(-36, 4, -18, 20);
                ctx.moveTo(18, 20); ctx.quadraticCurveTo(36, 3, 54, 20);
                ctx.stroke();
            } else if (type === 'fr') {
                // 法国：埃菲尔铁塔 + 凯旋门轮廓
                ctx.lineWidth = 2.1;
                ctx.beginPath();
                ctx.moveTo(0, -25); ctx.lineTo(0, -18);
                ctx.moveTo(0, -18); ctx.quadraticCurveTo(-3, 2, -18, 20);
                ctx.moveTo(0, -18); ctx.quadraticCurveTo(3, 2, 18, 20);
                ctx.moveTo(-8, 4); ctx.lineTo(8, 4);
                ctx.moveTo(-12, 12); ctx.lineTo(12, 12);
                ctx.stroke();
                ctx.beginPath(); ctx.arc(0, 20, 9, Math.PI, 0); ctx.stroke();
            } else if (type === 'gb') {
                // 英国：伊丽莎白塔大本钟 + 伦敦桥轮廓
                ctx.lineWidth = 2.0;
                ctx.strokeRect(-10, -10, 20, 30);
                ctx.beginPath();
                ctx.moveTo(-11, -10); ctx.lineTo(0, -25); ctx.lineTo(11, -10);
                ctx.stroke();
                ctx.beginPath(); ctx.arc(0, -1, 5.2, 0, Math.PI * 2); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(0, -4); ctx.moveTo(0, -1); ctx.lineTo(3, -1); ctx.stroke();
            } else if (type === 'it') {
                // 意大利：罗马斗兽场阶梯拱廊
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.moveTo(-42, 20); ctx.lineTo(-42, -8); ctx.lineTo(18, -8); ctx.lineTo(38, 4); ctx.lineTo(38, 20); ctx.closePath();
                ctx.moveTo(-42, 6); ctx.lineTo(38, 6);
                ctx.stroke();
                for (const ax of [-30, -14, 2, 18]) {
                    ctx.beginPath(); ctx.arc(ax, 20, 4.2, Math.PI, 0); ctx.stroke();
                    if (ax <= 10) { ctx.beginPath(); ctx.arc(ax, 6, 4.2, Math.PI, 0); ctx.stroke(); }
                }
            } else if (type === 'us') {
                // 美国：自由女神冠冕火炬 + 金门大桥塔架
                ctx.lineWidth = 2.0;
                ctx.strokeRect(-42, -12, 8, 32);
                ctx.beginPath();
                ctx.moveTo(-56, 10); ctx.quadraticCurveTo(-38, -8, -14, 12);
                ctx.moveTo(-56, 14); ctx.lineTo(-10, 14);
                // 自由女神抽象剪影
                ctx.moveTo(22, 20); ctx.lineTo(25, -4); ctx.lineTo(33, -4); ctx.lineTo(36, 20);
                ctx.arc(29, -9, 4.5, 0, Math.PI * 2);
                ctx.moveTo(33, -7); ctx.lineTo(40, -19);
                ctx.stroke();
                ctx.beginPath(); ctx.arc(41, -21, 2.8, 0, Math.PI * 2); ctx.fill();
            } else if (type === 'sg') {
                // 新加坡：滨海湾金沙空中花园三塔
                ctx.lineWidth = 2.0;
                for (const tx of [-24, 0, 24]) {
                    ctx.strokeRect(tx - 5, -8, 10, 28);
                }
                ctx.beginPath();
                ctx.moveTo(-34, -8); ctx.quadraticCurveTo(0, -16, 38, -9);
                ctx.lineTo(32, -4); ctx.lineTo(-30, -4); ctx.closePath();
                ctx.stroke();
            } else if (type === 'th') {
                // 泰国：大皇宫尖顶佛塔
                ctx.lineWidth = 2.0;
                for (const [tx, scale] of [[-26, 0.72], [0, 1], [26, 0.72]]) {
                    ctx.save();
                    ctx.translate(tx, 20); ctx.scale(scale, scale);
                    ctx.beginPath();
                    ctx.moveTo(-14, 0); ctx.lineTo(-9, -14); ctx.lineTo(9, -14); ctx.lineTo(14, 0);
                    ctx.moveTo(-8, -14); ctx.quadraticCurveTo(0, -28, 0, -44);
                    ctx.quadraticCurveTo(0, -28, 8, -14);
                    ctx.stroke();
                    ctx.restore();
                }
            } else if (type === 'my') {
                // 马来西亚：吉隆坡双子塔与空中天桥
                ctx.lineWidth = 2.0;
                for (const tx of [-18, 18]) {
                    ctx.strokeRect(tx - 6, -6, 12, 26);
                    ctx.beginPath(); ctx.moveTo(tx - 4, -6); ctx.lineTo(tx, -18); ctx.lineTo(tx + 4, -6); ctx.moveTo(tx, -18); ctx.lineTo(tx, -25); ctx.stroke();
                }
                ctx.beginPath(); ctx.moveTo(-12, 4); ctx.lineTo(12, 4); ctx.moveTo(-6, 9); ctx.lineTo(0, 4); ctx.lineTo(6, 9); ctx.stroke();
            } else if (type === 'au') {
                // 澳大利亚：悉尼歌剧院风帆贝壳 + 海港大桥
                ctx.lineWidth = 2.1;
                ctx.beginPath();
                ctx.moveTo(-48, 19); ctx.quadraticCurveTo(-18, -12, 12, 19);
                ctx.moveTo(-12, 19); ctx.quadraticCurveTo(-8, -8, 10, -12); ctx.lineTo(4, 19);
                ctx.moveTo(4, 19); ctx.quadraticCurveTo(10, -14, 28, -16); ctx.lineTo(20, 19);
                ctx.moveTo(20, 19); ctx.quadraticCurveTo(26, -4, 42, -6); ctx.lineTo(36, 19);
                ctx.moveTo(-52, 19); ctx.lineTo(48, 19);
                ctx.stroke();
            } else if (type === 'eg') {
                // 埃及：吉萨双金字塔 + 大漠落日
                ctx.lineWidth = 2.1;
                ctx.beginPath();
                ctx.moveTo(-46, 20); ctx.lineTo(-14, -16); ctx.lineTo(18, 20); ctx.closePath();
                ctx.moveTo(2, 20); ctx.lineTo(26, -6); ctx.lineTo(48, 20); ctx.closePath();
                ctx.stroke();
                ctx.beginPath(); ctx.arc(36, -15, 6, 0, Math.PI * 2); ctx.stroke();
            } else if (type === 'ae') {
                // 阿联酋/卡塔尔：哈利法塔摩天尖顶 + 帆船酒店
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.moveTo(-12, 20); ctx.lineTo(-8, 4); ctx.lineTo(-5, -8); ctx.lineTo(-2, -18); ctx.lineTo(0, -26);
                ctx.lineTo(2, -18); ctx.lineTo(5, -8); ctx.lineTo(8, 4); ctx.lineTo(12, 20);
                ctx.moveTo(26, 20); ctx.lineTo(26, -12);
                ctx.moveTo(26, -10); ctx.quadraticCurveTo(44, 2, 36, 20);
                ctx.stroke();
            } else if (type === 'ch') {
                // 瑞士/阿尔卑斯：马特洪峰冷峻角峰
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(-48, 20); ctx.lineTo(-18, -2); ctx.lineTo(-2, -22); ctx.lineTo(12, -4); ctx.lineTo(28, -10); ctx.lineTo(50, 20);
                ctx.moveTo(-2, -22); ctx.lineTo(2, 8);
                ctx.stroke();
            } else if (type === 'nl') {
                // 荷兰：风车叶片
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.moveTo(-10, 20); ctx.lineTo(-6, -4); ctx.lineTo(6, -4); ctx.lineTo(10, 20); ctx.closePath();
                ctx.moveTo(-18, -18); ctx.lineTo(18, 8);
                ctx.moveTo(18, -18); ctx.lineTo(-18, 8);
                ctx.stroke();
            } else if (type === 'is') {
                // 冰岛/北欧：雷克雅未克阶梯大教堂 + 极光弧带
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.moveTo(0, -24); ctx.lineTo(0, 20);
                for (let s = 1; s <= 4; s++) {
                    ctx.moveTo(-s * 6, 20); ctx.lineTo(-s * 6, -16 + s * 7);
                    ctx.moveTo(s * 6, 20); ctx.lineTo(s * 6, -16 + s * 7);
                }
                ctx.stroke();
                ctx.lineWidth = 1.4;
                ctx.beginPath(); ctx.moveTo(-48, -12); ctx.quadraticCurveTo(-18, -24, 46, -10); ctx.stroke();
            } else if (type === 'aq') {
                // 南极洲：桌状冰山 + 帝企鹅剪影
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.moveTo(-48, 19); ctx.lineTo(-38, -4); ctx.lineTo(-14, -8); ctx.lineTo(-4, 4); ctx.lineTo(8, 19); ctx.closePath();
                ctx.stroke();
                ctx.beginPath();
                ctx.ellipse(28, 7, 6, 11, 0, 0, Math.PI * 2);
                ctx.arc(28, -6, 4, 0, Math.PI * 2);
                ctx.moveTo(32, -6); ctx.lineTo(36, -5);
                ctx.stroke();
            } else {
                // 经典世界罗盘经纬双翼纹章
                ctx.lineWidth = 1.8;
                ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2); ctx.stroke();
                ctx.beginPath(); ctx.ellipse(0, 0, 8, 17, 0, 0, Math.PI * 2); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(-17, 0); ctx.lineTo(17, 0); ctx.stroke();
                // 左右礼仪双翼
                for (const dir of [-1, 1]) {
                    ctx.beginPath();
                    ctx.moveTo(dir * 20, -4); ctx.lineTo(dir * 48, -10);
                    ctx.moveTo(dir * 21, 2); ctx.lineTo(dir * 42, -1);
                    ctx.moveTo(dir * 20, 8); ctx.lineTo(dir * 34, 7);
                    ctx.stroke();
                }
            }
            ctx.restore();
        },

        openPassportModal() {
            this.pushSubModalReturn('passportModal', 'achievementsModal', true);
            this.renderPassportCanvas();
            document.getElementById('passportModal').classList.remove('hidden');
        },

        renderPassportCanvas() {
            const allStamps = this.collectPassportStamps();
            const cont = this._passportContinent || 'all';
            const stamps = cont === 'all' ? allStamps : allStamps.filter(s => s.continent === cont);
            const continentsSet = new Set(allStamps.map(s => s.continent).filter(Boolean));
            const totalEntries = allStamps.reduce((s, x) => s + (x.count || 0), 0);
            const sumEl = document.getElementById('passportStampSummary');
            if (sumEl) sumEl.textContent = `已解锁 ${allStamps.length} 枚专属签证章 · 累计入境 ${totalEntries} 次 · 跨越 ${continentsSet.size} 大洲`;

            const canvas = document.getElementById('passportCanvas');
            if (!canvas) return;
            this._passportStampHitBoxes = [];
            this._passportRenderedStamps = allStamps;
            const pillsEl = document.getElementById('passportStampIndexPills');
            const hintCntEl = document.getElementById('passportClickHintCount');
            if (hintCntEl) hintCntEl.textContent = stamps.length ? `当前页 ${stamps.length} 枚印章可点选` : '';
            if (pillsEl) {
                pillsEl.innerHTML = stamps.length
                    ? stamps.map(st => `<button type="button" data-stamp-key="${this.escapeHtml(st.key)}" class="px-2.5 py-1 rounded-xl bg-amber-400/15 hover:bg-amber-400/30 border border-amber-300/35 text-amber-100 text-[11px] font-medium flex items-center gap-1 transition active:scale-95"><span>${st.portIcon || '🛂'}</span><span>${this.escapeHtml(st.country)}</span><span class="font-mono text-amber-300 font-bold">×${st.count}</span></button>`).join('')
                    : `<span class="text-[11px] text-slate-400">当前筛选大洲下暂无入境章记录</span>`;
            }
            const cols = 4;
            const rows = Math.max(2, Math.ceil(Math.max(1, stamps.length) / cols));
            const W = 1840;
            const headerH = 154;
            const cellH = 308;
            const footerH = 70;
            const H = headerH + rows * cellH + footerH;
            canvas.width = W;
            canvas.height = H;
            const ctx = canvas.getContext('2d');

            // 仿真高定棉浆防伪签证纸底色
            const paperGrad = ctx.createLinearGradient(0, 0, W, 0);
            paperGrad.addColorStop(0, '#f6efe0');
            paperGrad.addColorStop(0.47, '#fcf9f1');
            paperGrad.addColorStop(0.5, '#dfd2b7'); // 中缝书脊压痕
            paperGrad.addColorStop(0.53, '#fcf9f1');
            paperGrad.addColorStop(1, '#f6efe0');
            ctx.fillStyle = paperGrad;
            ctx.fillRect(0, 0, W, H);

            // 双页同心防伪团花微纹 (Guilloche Rosettes)
            ctx.strokeStyle = 'rgba(161, 130, 88, 0.10)';
            ctx.lineWidth = 1.05;
            for (const cx of [W * 0.25, W * 0.75]) {
                for (let r = 48; r <= 380; r += 26) {
                    ctx.beginPath();
                    ctx.arc(cx, H * 0.54, r, 0, Math.PI * 2);
                    ctx.stroke();
                }
            }
            // 页码水印
            ctx.font = 'bold 72px "Georgia", serif';
            ctx.fillStyle = 'rgba(161, 130, 88, 0.08)';
            ctx.textAlign = 'left';
            ctx.fillText('VISAS · 08', 64, H - 92);
            ctx.textAlign = 'right';
            ctx.fillText('09 · VISAS', W - 64, H - 92);

            // 中缝锁线装订纹
            ctx.strokeStyle = 'rgba(120, 93, 60, 0.34)';
            ctx.lineWidth = 2.2;
            ctx.setLineDash([12, 8]);
            ctx.beginPath();
            ctx.moveTo(W / 2, 20);
            ctx.lineTo(W / 2, H - 20);
            ctx.stroke();
            ctx.setLineDash([]);

            // 护照藏青鎏金页眉
            ctx.fillStyle = '#132043';
            ctx.fillRect(30, 22, W - 60, 104);
            ctx.strokeStyle = '#d97706';
            ctx.lineWidth = 2.5;
            ctx.strokeRect(37, 29, W - 74, 90);

            ctx.fillStyle = '#fde68a';
            ctx.font = 'bold 31px "Noto Sans SC", Georgia, serif';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText('🛂  PASSPORT · 星迹环球旅行国家名片签证册', 66, 61);
            ctx.font = '16px "Noto Sans SC", monospace';
            ctx.fillStyle = '#cbd5e1';
            ctx.fillText(`IMMIGRATION & LANDMARK CACHETS  ·  共 ${allStamps.length} 枚印章 / 累计入境 ${totalEntries} 次 (${cont === 'all' ? '全部大洲' : cont})`, 68, 97);

            ctx.textAlign = 'right';
            ctx.fillStyle = '#fbbf24';
            ctx.font = 'bold 20px monospace';
            ctx.fillText(`STARPATH WORLD ATLAS · ${GeoUtils.getLocalDateStr()}`, W - 66, 74);

            if (!stamps.length) {
                ctx.fillStyle = '#78614a';
                ctx.font = 'bold 25px "Noto Sans SC", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('暂无符合条件的入境签证章', W / 2, headerH + 155);
                ctx.font = '18px "Noto Sans SC", sans-serif';
                ctx.fillStyle = '#927b60';
                ctx.fillText('提示：在非中国大陆（含港澳台/海外）城市手账中将「是否为入境」设为「是」，即可自动加盖对应入境章', W / 2, headerH + 198);
                return;
            }

            const inkPalettes = [
                '#b91c1c', // 经典朱砂印泥红
                '#1e40af', // 海关普鲁士深蓝
                '#065f46', // 边检祖母深绿
                '#6d28d9', // 外交皇家紫罗兰
                '#9a3412'  // 复古琥珀棕褐
            ];

            const colW = (W - 104) / cols;
            stamps.forEach((st, idx) => {
                const col = idx % cols;
                const row = Math.floor(idx / cols);
                const centerOffset = col >= 2 ? 20 : -20;
                const cx = 52 + col * colW + colW / 2 + centerOffset * 0.42;
                const cy = headerH + row * cellH + cellH / 2 + 8;
                this._passportStampHitBoxes.push({ key: st.key, stamp: st, cx, cy, rx: 142, ry: 114 });

                let seed = 0;
                for (let i = 0; i < st.key.length; i++) seed = (seed * 131 + st.key.charCodeAt(i)) >>> 0;
                const ink = st.presetInk || inkPalettes[seed % inkPalettes.length];
                const shapeName = st.presetShape || ['circle_guilloche', 'oct_palace', 'scallop_rect', 'oval_crest', 'hex_shield'][seed % 5];
                const angle = (((seed % 13) - 6) * Math.PI) / 180; // -6° ~ +6° 自然手工盖章微倾角

                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(angle);
                ctx.strokeStyle = ink;
                ctx.fillStyle = ink;
                ctx.globalAlpha = 0.90;

                // 印章高级定制几何防伪外框 + 精密刻度内环
                if (shapeName === 'hanko_sakura') {
                    // 日本航空入境：朱红方印圆角双框 + 四角樱花暗纹
                    const rr = (w, h, rad) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-w, -h, w * 2, h * 2, rad) : ctx.rect(-w, -h, w * 2, h * 2); };
                    ctx.lineWidth = 4.4; rr(128, 108, 22); ctx.stroke();
                    ctx.lineWidth = 1.6; rr(119, 99, 16); ctx.stroke();
                    ctx.save(); ctx.setLineDash([3, 4]); ctx.lineWidth = 1.2; rr(113, 93, 13); ctx.stroke(); ctx.restore();
                } else if (shapeName === 'nautical_wave') {
                    // 日本邮轮入境：深海花瓣波浪圆章（24 齿海浪花边）
                    ctx.lineWidth = 3.8;
                    ctx.beginPath();
                    const lobes = 24, rBase = 122, rAmp = 4.5;
                    for (let i = 0; i <= 180; i++) {
                        const a = (i / 180) * Math.PI * 2;
                        const rr = rBase + Math.sin(a * lobes) * rAmp;
                        const px = Math.cos(a) * rr, py = Math.sin(a) * rr * 0.94;
                        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
                    }
                    ctx.closePath(); ctx.stroke();
                    ctx.lineWidth = 1.8;
                    ctx.beginPath(); ctx.ellipse(0, 0, 111, 104, 0, 0, Math.PI * 2); ctx.stroke();
                } else if (shapeName === 'island_oval') {
                    // 韩国济州岛：海岛花边椭圆特区章
                    ctx.lineWidth = 4.2;
                    ctx.beginPath(); ctx.ellipse(0, 0, 140, 107, 0, 0, Math.PI * 2); ctx.stroke();
                    ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = 2.0;
                    ctx.beginPath(); ctx.ellipse(0, 0, 131, 98, 0, 0, Math.PI * 2); ctx.stroke();
                    ctx.restore();
                    ctx.lineWidth = 1.3;
                    ctx.beginPath(); ctx.ellipse(0, 0, 124, 91, 0, 0, Math.PI * 2); ctx.stroke();
                } else if (shapeName === 'oct_palace' || shapeName === 'oct_harbour') {
                    // 切角八边形皇家/海港边检章
                    const drawOct = (w, h, cut) => {
                        ctx.beginPath();
                        ctx.moveTo(-w + cut, -h); ctx.lineTo(w - cut, -h); ctx.lineTo(w, -h + cut);
                        ctx.lineTo(w, h - cut); ctx.lineTo(w - cut, h); ctx.lineTo(-w + cut, h);
                        ctx.lineTo(-w, h - cut); ctx.lineTo(-w, -h + cut); ctx.closePath();
                    };
                    ctx.lineWidth = 4.4; drawOct(132, 105, 26); ctx.stroke();
                    ctx.lineWidth = 1.7; drawOct(122, 95, 21); ctx.stroke();
                    ctx.save(); ctx.setLineDash([2.5, 4]); ctx.lineWidth = 1.2; drawOct(116, 89, 18); ctx.stroke(); ctx.restore();
                } else if (shapeName === 'arch_heritage') {
                    // 澳门/欧洲古典拱顶世遗章
                    const drawArch = (w, h) => {
                        ctx.beginPath();
                        ctx.moveTo(-w, -h + 32);
                        ctx.quadraticCurveTo(-w, -h, 0, -h - 8);
                        ctx.quadraticCurveTo(w, -h, w, -h + 32);
                        ctx.lineTo(w, h - 14);
                        ctx.quadraticCurveTo(w, h, w - 14, h);
                        ctx.lineTo(-w + 14, h);
                        ctx.quadraticCurveTo(-w, h, -w, h - 14);
                        ctx.closePath();
                    };
                    ctx.lineWidth = 4.3; drawArch(126, 104); ctx.stroke();
                    ctx.lineWidth = 1.6; drawArch(116, 95); ctx.stroke();
                } else if (shapeName === 'scallop_rect') {
                    // 内凹四角票券防伪章（申根/台湾经典风）
                    const drawTicket = (w, h, c) => {
                        ctx.beginPath();
                        ctx.moveTo(-w + c, -h); ctx.lineTo(w - c, -h);
                        ctx.quadraticCurveTo(w - c, -h + c, w, -h + c);
                        ctx.lineTo(w, h - c);
                        ctx.quadraticCurveTo(w - c, h - c, w - c, h);
                        ctx.lineTo(-w + c, h);
                        ctx.quadraticCurveTo(-w + c, h - c, -w, h - c);
                        ctx.lineTo(-w, -h + c);
                        ctx.quadraticCurveTo(-w + c, -h + c, -w + c, -h);
                        ctx.closePath();
                    };
                    ctx.lineWidth = 4.2; drawTicket(134, 104, 15); ctx.stroke();
                    ctx.lineWidth = 1.6; drawTicket(124, 94, 12); ctx.stroke();
                } else if (shapeName === 'circle_guilloche') {
                    // 精密刻度双环圆章
                    ctx.lineWidth = 4.4;
                    ctx.beginPath(); ctx.arc(0, 0, 114, 0, Math.PI * 2); ctx.stroke();
                    ctx.lineWidth = 1.6;
                    ctx.beginPath(); ctx.arc(0, 0, 104, 0, Math.PI * 2); ctx.stroke();
                    ctx.save(); ctx.setLineDash([2, 4.5]); ctx.lineWidth = 3.2;
                    ctx.beginPath(); ctx.arc(0, 0, 109, 0, Math.PI * 2); ctx.stroke();
                    ctx.restore();
                } else if (shapeName === 'oval_crest') {
                    ctx.lineWidth = 4.2;
                    ctx.beginPath(); ctx.ellipse(0, 0, 134, 100, 0, 0, Math.PI * 2); ctx.stroke();
                    ctx.lineWidth = 1.6;
                    ctx.beginPath(); ctx.ellipse(0, 0, 124, 90, 0, 0, Math.PI * 2); ctx.stroke();
                } else {
                    // 六边纹章盾印
                    const drawHex = (w, h) => {
                        ctx.beginPath();
                        ctx.moveTo(-w * 0.74, -h); ctx.lineTo(w * 0.74, -h);
                        ctx.lineTo(w, 0); ctx.lineTo(w * 0.74, h);
                        ctx.lineTo(-w * 0.74, h); ctx.lineTo(-w, 0); ctx.closePath();
                    };
                    ctx.lineWidth = 4.3; drawHex(136, 104); ctx.stroke();
                    ctx.lineWidth = 1.6; drawHex(125, 94); ctx.stroke();
                }

                // 顶部英文海关铭文
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.font = 'bold 11.5px "Courier New", monospace';
                ctx.fillText(`★ ${st.enTitle || 'IMMIGRATION'} ★`, 0, -68);

                // 国家名片地标精细线描插画（中心 y = -24）
                this.drawPassportStampLandmark(ctx, st.landmark || 'globe', ink);

                // 核心国家/地区名称（庄重衬线粗体）
                const titleLen = st.country.length;
                ctx.font = `900 ${titleLen >= 6 ? 22 : (titleLen >= 4 ? 25 : 29)}px "Noto Sans SC", Georgia, serif`;
                ctx.fillText(st.country, 0, 15);

                // 中央防伪双线入境日期铭牌框
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.roundRect ? ctx.roundRect(-90, 32, 180, 25, 5) : ctx.rect(-90, 32, 180, 25);
                ctx.stroke();
                ctx.font = 'bold 15px "Courier New", monospace';
                ctx.fillText(st.firstDate ? `ARR  ${st.firstDate}` : 'ENTRY  PERMITTED', 0, 45);

                // 底部口岸代码与累计入境次数徽标
                const portClean = String(st.port || '').toUpperCase().slice(0, 12);
                ctx.font = 'bold 12.5px "Noto Sans SC", monospace';
                ctx.fillText(`${st.portIcon || '✈'} ${portClean}  ·  入境 ×${st.count}`, 0, 70);

                // 轻微真实印泥斑驳肌理点（营造手盖印泥透气质感，不遮挡文字）
                ctx.save();
                ctx.fillStyle = '#faf5e8';
                ctx.globalAlpha = 0.24;
                let gSeed = (seed ^ 0x9e3779b9) >>> 0;
                for (let g = 0; g < 22; g++) {
                    gSeed = (gSeed * 1664525 + 1013904223) >>> 0;
                    const gx = ((gSeed % 200) - 100);
                    const gy = (((gSeed >>> 8) % 160) - 80);
                    const gr = 0.8 + ((gSeed >>> 16) % 14) / 10;
                    ctx.beginPath(); ctx.arc(gx, gy, gr, 0, Math.PI * 2); ctx.fill();
                }
                ctx.restore();

                ctx.restore();
            });

            // 底部防伪机读码 MRZ 装饰条
            ctx.fillStyle = 'rgba(51, 65, 85, 0.58)';
            ctx.font = 'bold 16.5px "Courier New", monospace';
            ctx.textAlign = 'center';
            const mrz1 = `P<STARPATH<<WORLD<TRAVELER<<LANDMARK<EDITION<<<<<<<<<<<<<<<<`;
            const mrz2 = `ATLAS${String(allStamps.length).padStart(3, '0')}VISAS<<<ENTRIES${String(totalEntries).padStart(4, '0')}<<<FLIGHTS${String(AppState.flights.length).padStart(4, '0')}<<<<08`;
            ctx.fillText(mrz1, W / 2, H - 40);
            ctx.fillText(mrz2, W / 2, H - 18);
        },

        downloadPassportPng() {
            const canvas = document.getElementById('passportCanvas');
            if (!canvas) return;
            const a = document.createElement('a');
            a.href = canvas.toDataURL('image/png');
            a.download = `星迹电子护照签证页_${GeoUtils.getLocalDateStr()}.png`;
            a.click();
            this.showToast('🛂 高清电子护照签证印章页已导出下载！', 'success');
        },

        _passportStampHitBoxes: [],
        _passportRenderedStamps: [],

        hitTestPassportStamp(event) {
            const canvas = document.getElementById('passportCanvas');
            const boxes = this._passportStampHitBoxes || [];
            if (!canvas || !boxes.length) return null;
            const rect = canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return null;
            const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
            const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
            for (const b of boxes) {
                if (Math.abs(x - b.cx) <= b.rx && Math.abs(y - b.cy) <= b.ry) {
                    return b;
                }
            }
            return null;
        },

        handlePassportCanvasHover(event) {
            const canvas = document.getElementById('passportCanvas');
            if (!canvas) return;
            const hit = this.hitTestPassportStamp(event);
            canvas.style.cursor = hit ? 'pointer' : 'default';
        },

        handlePassportCanvasClick(event) {
            const hit = this.hitTestPassportStamp(event);
            if (hit) {
                SoundEngine.playSoftClick();
                this.openPassportStampDetailByKey(hit.key);
            }
        },

        openPassportStampDetailByKey(stampKey) {
            const all = (this._passportRenderedStamps && this._passportRenderedStamps.length)
                ? this._passportRenderedStamps
                : this.collectPassportStamps();
            const st = all.find(x => x.key === stampKey);
            if (!st) return;

            document.getElementById('ppDetailEnBadge').textContent = `★ ${st.enTitle || 'IMMIGRATION ARCHIVE'} ★`;
            document.getElementById('ppDetailTitle').innerHTML = `${st.portIcon || '🛂'} ${this.escapeHtml(st.country)} <span class="text-sm font-mono text-amber-300 ml-1">累计入境 ×${st.count}</span>`;
            const dateRange = st.firstDate === st.latestDate
                ? (st.firstDate ? `首访日期：${st.firstDate}` : '未填写具体日期')
                : `首次入境：${st.firstDate || '--'}  ·  最近入境：${st.latestDate || '--'}`;
            document.getElementById('ppDetailMeta').textContent = `${st.continent || ''} · ${dateRange}`;

            const listEl = document.getElementById('ppDetailRecordsList');
            const modeLabelMap = { plane: '航空口岸入境', ship: '海港邮轮/轮渡入境', train: '铁路/高铁口岸入境', car: '陆路公路自驾通关', walk: '步行通关' };
            listEl.innerHTML = (st.records || []).map((rec, idx) => {
                const modeLabel = modeLabelMap[rec.transport] || '边检口岸通关';
                const stayText = Number(rec.days) > 0 ? ` · 停留 ${rec.days} 天` : '';
                const tripTag = rec.tripLabel ? `<span class="px-1.5 py-0.5 rounded bg-sky-400/15 text-sky-200 text-[10px]">${this.escapeHtml(rec.tripLabel)}</span>` : '';
                return `<div class="glass-subtle rounded-2xl p-3 border border-slate-600/35 space-y-1.5">
                    <div class="flex items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-1.5 text-xs">
                            <span class="px-2 py-0.5 rounded-md bg-amber-400/20 text-amber-300 font-mono font-bold">#${idx + 1}</span>
                            <span class="font-mono font-semibold text-slate-200">${this.escapeHtml(rec.date || '未填写日期')}</span>
                            <span class="font-bold text-cyan-100">${this.escapeHtml(rec.cityName)}${rec.cityEn ? ` (${this.escapeHtml(rec.cityEn)})` : ''}</span>
                            ${tripTag}
                        </div>
                        <button type="button" data-pp-jump-city="${this.escapeHtml(rec.cityId)}" data-pp-visit-idx="${rec.visitIndex}" class="shrink-0 px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 text-[10px] font-medium transition">定位手账</button>
                    </div>
                    <div class="text-[11px] text-emerald-300">${rec.transportIcon || '🛂'} ${modeLabel}${stayText}</div>
                    ${rec.notes ? `<div class="text-[11px] text-slate-300 leading-relaxed bg-slate-950/35 rounded-xl px-2.5 py-1.5">${this.escapeHtml(rec.notes)}</div>` : ''}
                </div>`;
            }).join('');

            document.getElementById('passportStampDetailModal').classList.remove('hidden');
        },
});
