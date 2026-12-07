Object.assign(UI, {
        // ================= 仿真电子登机牌典藏馆 & 全部登机牌一键票夹陈列馆 =================
        _boardingPassFlightId: null,
        _boardingPassStyle: 'airline',
        _boardingPassTab: 'generated', // 'uploaded' | 'generated'

        setBoardingPassStyle(styleName, persist = true) {
            const valid = ['airline', 'obsidian', 'vintage'].includes(styleName) ? styleName : 'airline';
            this._boardingPassStyle = valid;
            AppState.bpDefaultStyle = valid;
            this._walletRenderCache.clear();
            document.querySelectorAll('.bp-style-btn').forEach(b => {
                const active = b.dataset.bpStyle === valid;
                b.className = active
                    ? 'bp-style-btn px-3 py-1.5 rounded-xl bg-cyan-400/20 text-cyan-100 border border-cyan-300/35 font-semibold'
                    : 'bp-style-btn px-3 py-1.5 rounded-xl glass-subtle text-slate-300 hover:bg-white/10';
            });
            document.querySelectorAll('.wallet-bp-style-btn').forEach(b => {
                const active = b.dataset.walletBpStyle === valid;
                b.className = active
                    ? 'wallet-bp-style-btn px-2 py-1 rounded-lg bg-cyan-400/25 text-cyan-100 border border-cyan-300/40 font-semibold transition'
                    : 'wallet-bp-style-btn px-2 py-1 rounded-lg text-slate-300 hover:bg-white/10 transition';
            });
            if (persist) AppState.markDirty({ debounce: true });
            if (!document.getElementById('boardingPassModal')?.classList.contains('hidden')) {
                this.renderBoardingPassCanvas();
            }
            if (!document.getElementById('boardingPassWalletModal')?.classList.contains('hidden')) {
                this.renderBoardingPassWallet();
            }
        },
        _bpUploadedCoverFit: false,
        _imgElementCache: new Map(),
        _walletRenderCache: new Map(),
        _walletSourceMode: 'mixed', // 'mixed' | 'generated' | 'uploaded'
        _walletLayoutMode: 'grid',  // 'grid' | 'fan' | 'stack'
        _walletFanPage: 0,          // -1 表示全部多扇展开

        _loadCachedImage(dataUrl, onReady = null) {
            if (!dataUrl) return null;
            const existing = this._imgElementCache.get(dataUrl);
            if (existing) {
                if (existing.complete && existing.naturalWidth > 0) return existing;
                if (onReady) existing.addEventListener('load', onReady, { once: true });
                return null;
            }
            const img = new Image();
            if (onReady) img.addEventListener('load', onReady, { once: true });
            img.src = dataUrl;
            this._imgElementCache.set(dataUrl, img);
            if (this._imgElementCache.size > 120) {
                const firstKey = this._imgElementCache.keys().next().value;
                this._imgElementCache.delete(firstKey);
            }
            return (img.complete && img.naturalWidth > 0) ? img : null;
        },

        getAirlineCodeAndName(flight) {
            const fn = String(flight?.flightNumber || '').trim().toUpperCase();
            const codeMatch = fn.match(/^([A-Z0-9]{2})/);
            let code = codeMatch ? codeMatch[1] : '';
            const normName = String(AirlineRecognizer.normalizeAirlineName(flight?.airline || '', fn) || '').trim();
            const rec = fn ? AirlineRecognizer.recognize(fn, flight?.date || '') : null;
            const displayName = normName || (rec && rec.status === 'matched' ? rec.airline : '') || String(flight?.airline || '').trim() || '星迹航空';
            if (!code) {
                if (/东方航空|上海航空/.test(displayName)) code = 'MU';
                else if (/中国国际航空|^国航$/.test(displayName)) code = 'CA';
                else if (/南方航空/.test(displayName)) code = 'CZ';
                else if (/海南航空/.test(displayName)) code = 'HU';
                else if (/厦门航空/.test(displayName)) code = 'MF';
                else if (/深圳航空/.test(displayName)) code = 'ZH';
                else if (/四川航空/.test(displayName)) code = '3U';
                else if (/吉祥航空/.test(displayName)) code = 'HO';
                else if (/春秋航空/.test(displayName)) code = '9C';
                else if (/国泰港龙/.test(displayName)) code = 'KA';
                else if (/国泰航空/.test(displayName)) code = 'CX';
                else if (/全日空|ANA/i.test(displayName)) code = 'NH';
                else if (/日本航空|JAL/i.test(displayName)) code = 'JL';
                else if (/新加坡航空/.test(displayName)) code = 'SQ';
                else if (/大韩航空/.test(displayName)) code = 'KE';
                else if (/韩亚航空/.test(displayName)) code = 'OZ';
                else if (/首都航空/.test(displayName)) code = 'JD';
                else if (/天津航空/.test(displayName)) code = 'GS';
                else if (/山东航空/.test(displayName)) code = 'SC';
                else if (/成都航空/.test(displayName)) code = 'EU';
                else if (/长龙航空/.test(displayName)) code = 'GJ';
                else if (/华夏航空/.test(displayName)) code = 'G5';
                else if (/祥鹏航空/.test(displayName)) code = '8L';
                else if (/中国联合航空|中联航/.test(displayName)) code = 'KN';
                else if (/西藏航空/.test(displayName)) code = 'TV';
                else if (/西部航空/.test(displayName)) code = 'PN';
                else if (/九元航空/.test(displayName)) code = 'AQ';
                else if (/澳门航空/.test(displayName)) code = 'NX';
                else if (/香港航空/.test(displayName)) code = 'HX';
                else if (/香港快运/.test(displayName)) code = 'UO';
                else if (/大湾区航空/.test(displayName)) code = 'HB';
                else if (/长荣航空/.test(displayName)) code = 'BR';
                else if (/中华航空|华航/.test(displayName)) code = 'CI';
                else if (/星宇航空/.test(displayName)) code = 'JX';
                else if (/酷航|Scoot/i.test(displayName)) code = 'TR';
            }
            return { code, displayName };
        },

        getAirlineCalligraphySpec(flight) {
            const { code, displayName } = this.getAirlineCodeAndName(flight);
            const scriptMap = {
                MU: ['中国东方航空 · 上海航空', 'China Eastern Airlines', 'swallow'],
                FM: ['中国东方航空 · 上海航空', 'China Eastern · Shanghai Airlines', 'swallow'],
                CA: ['中国国际航空', 'Air China', 'phoenix'],
                CZ: ['中国南方航空', 'China Southern Airlines', 'kapok'],
                CX: ['国泰航空', 'Cathay Pacific', 'brushwing'],
                KA: ['国泰港龙航空', 'Cathay Dragon', 'brushwing'],
                HU: ['海南航空', 'Hainan Airlines', 'goldenwing'],
                JD: ['首都航空', 'Beijing Capital Airlines', 'goldenwing'],
                HO: ['吉祥航空', 'Juneyao Air', 'ribbon'],
                '9C': ['春秋航空', 'Spring Airlines', 'spring'],
                '3U': ['四川航空', 'Sichuan Airlines', 'crest'],
                MF: ['厦门航空', 'XiamenAir', 'egret'],
                ZH: ['深圳航空', 'Shenzhen Airlines', 'goldenwing'],
                SC: ['山东航空', 'Shandong Airlines', 'ribbon'],
                KN: ['中国联合航空', 'China United Airlines', 'swallow'],
                GS: ['天津航空', 'Tianjin Airlines', 'goldenwing'],
                EU: ['成都航空', 'Chengdu Airlines', 'crest'],
                GJ: ['长龙航空', 'Loong Air', 'crest'],
                G5: ['华夏航空', 'China Express', 'ribbon'],
                '8L': ['祥鹏航空', 'Lucky Air', 'goldenwing'],
                TV: ['西藏航空', 'Tibet Airlines', 'ribbon'],
                PN: ['西部航空', 'West Air', 'ribbon'],
                AQ: ['九元航空', '9 Air', 'stripe'],
                KY: ['昆明航空', 'Kunming Airlines', 'goldenwing'],
                DZ: ['东海航空', 'Donghai Airlines', 'ribbon'],
                QW: ['青岛航空', 'Qingdao Airlines', 'crest'],
                NS: ['河北航空', 'Hebei Airlines', 'egret'],
                BK: ['奥凯航空', 'Okay Airways', 'ribbon'],
                Y8: ['金鹏航空', 'Suparna Airlines', 'goldenwing'],
                NX: ['澳门航空', 'Air Macau', 'crest'],
                HX: ['香港航空', 'Hong Kong Airlines', 'ribbon'],
                UO: ['香港快运航空', 'HK Express', 'stripe'],
                HB: ['大湾区航空', 'Greater Bay Airlines', 'ribbon'],
                BR: ['长荣航空', 'EVA Air', 'compass'],
                CI: ['中华航空', 'China Airlines', 'plum'],
                JX: ['星宇航空', 'STARLUX Airlines', 'compass'],
                IT: ['台湾虎航', 'Tigerair Taiwan', 'stripe'],
                NH: ['全日空航空', 'All Nippon Airways', 'ana'],
                JL: ['日本航空', 'Japan Airlines', 'tsurumaru'],
                MM: ['乐桃航空', 'Peach Aviation', 'ribbon'],
                GK: ['捷星日本航空', 'Jetstar Japan', 'stripe'],
                SQ: ['新加坡航空', 'Singapore Airlines', 'kris'],
                TR: ['酷航', 'Scoot Airways', 'stripe'],
                KE: ['大韩航空', 'Korean Air', 'taegeuk'],
                OZ: ['韩亚航空', 'Asiana Airlines', 'stripe'],
                '7C': ['济州航空', 'Jeju Air', 'stripe'],
                TG: ['泰国国际航空', 'Thai Airways', 'orchid'],
                FD: ['泰国亚洲航空', 'Thai AirAsia', 'stripe'],
                VN: ['越南航空', 'Vietnam Airlines', 'lotus'],
                VJ: ['越捷航空', 'VietJet Air', 'stripe'],
                MH: ['马来西亚航空', 'Malaysia Airlines', 'wau'],
                AK: ['亚洲航空', 'AirAsia', 'stripe'],
                OD: ['峇迪航空', 'Batik Air', 'wau'],
                GA: ['嘉鲁达印尼航空', 'Garuda Indonesia', 'ribbon'],
                PR: ['菲律宾航空', 'Philippine Airlines', 'stripe'],
                AF: ['法国航空', 'Air France', 'tricolour'],
                KL: ['荷兰皇家航空', 'KLM Royal Dutch', 'crown'],
                LH: ['汉莎航空', 'Lufthansa', 'crane'],
                LX: ['瑞士国际航空', 'Swiss International', 'cross'],
                OS: ['奥地利航空', 'Austrian Airlines', 'stripe'],
                AY: ['芬兰航空', 'Finnair', 'crest'],
                SK: ['北欧航空', 'SAS Scandinavian', 'stripe'],
                IB: ['西班牙国家航空', 'Iberia', 'stripe'],
                AZ: ['意大利航空', 'ITA Airways', 'tricolour'],
                SU: ['俄罗斯航空', 'Aeroflot', 'ribbon'],
                BA: ['英国航空', 'British Airways', 'ribbon'],
                VS: ['维珍大西洋航空', 'Virgin Atlantic', 'ribbon'],
                TK: ['土耳其航空', 'Turkish Airlines', 'tsurumaru'],
                QR: ['卡塔尔航空', 'Qatar Airways', 'crest'],
                EK: ['阿联酋航空', 'Emirates', 'emirates'],
                EY: ['阿提哈德航空', 'Etihad Airways', 'facet'],
                SV: ['沙特阿拉伯航空', 'Saudia', 'crest'],
                ET: ['埃塞俄比亚航空', 'Ethiopian Airlines', 'stripe'],
                UA: ['美国联合航空', 'United Airlines', 'globe'],
                DL: ['达美航空', 'Delta Air Lines', 'delta'],
                AA: ['美国航空', 'American Airlines', 'stripe'],
                AS: ['阿拉斯加航空', 'Alaska Airlines', 'crest'],
                AC: ['加拿大航空', 'Air Canada', 'maple'],
                QF: ['澳洲航空', 'Qantas Airways', 'stripe'],
                NZ: ['新西兰航空', 'Air New Zealand', 'koru']
            };
            if (scriptMap[code]) {
                const [defaultCn, enScript, motif] = scriptMap[code];
                return {
                    code,
                    cnTitle: displayName || defaultCn,
                    enScript,
                    motif
                };
            }
            // 若用户自定义了英文或中文航司名，优雅提取双语花体
            const hasAscii = /[A-Za-z]{3,}/.test(displayName);
            return {
                code: code || 'SP',
                cnTitle: displayName,
                enScript: hasAscii ? displayName : 'Starpath Fine Airways',
                motif: 'crest'
            };
        },

        getAirlineBrandPalette(flight) {
            const { code, displayName: name } = this.getAirlineCodeAndName(flight);
            const map = {
                MU: ['#0c2340', '#c8102e', '#38bdf8'], FM: ['#0c2340', '#c8102e', '#38bdf8'], KN: ['#0c2340', '#ef4444', '#fca5a5'],
                CA: ['#8c1515', '#d97706', '#fde68a'], ZH: ['#991b1b', '#f59e0b', '#fef08a'], SC: ['#1e3a8a', '#0284c7', '#bae6fd'],
                CZ: ['#004b8d', '#0ea5e9', '#bae6fd'], MF: ['#0369a1', '#38bdf8', '#e0f2fe'], NS: ['#0369a1', '#0ea5e9', '#bae6fd'],
                CX: ['#005953', '#14b8a6', '#99f6e4'], KA: ['#7f1d1d', '#0d9488', '#99f6e4'],
                HU: ['#991b1b', '#eab308', '#fef08a'], JD: ['#881337', '#e11d48', '#fde68a'], GS: ['#9a3412', '#f59e0b', '#fde68a'],
                '8L': ['#9a3412', '#ea580c', '#fed7aa'], PN: ['#4c1d95', '#8b5cf6', '#ddd6fe'], Y8: ['#991b1b', '#f59e0b', '#fef08a'],
                HO: ['#6b1d4a', '#ec4899', '#fbcfe8'], AQ: ['#0284c7', '#f97316', '#bae6fd'],
                '9C': ['#065f46', '#10b981', '#a7f3d0'], '3U': ['#9f1239', '#f43f5e', '#fecdd3'],
                EU: ['#7c2d12', '#ea580c', '#fed7aa'], GJ: ['#0f766e', '#14b8a6', '#99f6e4'], G5: ['#1e3a8a', '#dc2626', '#bfdbfe'],
                TV: ['#7f1d1d', '#f59e0b', '#fde68a'], KY: ['#7c2d12', '#d97706', '#fde68a'], DZ: ['#0369a1', '#f59e0b', '#bae6fd'],
                QW: ['#1e40af', '#38bdf8', '#dbeafe'], BK: ['#9a3412', '#f97316', '#ffedd5'],
                NX: ['#7f1d1d', '#0d9488', '#ccfbf1'], HX: ['#881337', '#e11d48', '#fecdd3'], UO: ['#4c1d95', '#a855f7', '#e9d5ff'], HB: ['#0c4a6e', '#0ea5e9', '#bae6fd'],
                BR: ['#064e3b', '#10b981', '#a7f3d0'], CI: ['#312e81', '#ec4899', '#fbcfe8'], JX: ['#292524', '#d97706', '#fde68a'], IT: ['#78350f', '#f59e0b', '#fef08a'],
                NH: ['#001e62', '#00a0e9', '#bae6fd'], JL: ['#7f1d1d', '#dc2626', '#fecaca'], MM: ['#701a75', '#e879f9', '#f5d0fe'], GK: ['#7c2d12', '#f97316', '#fed7aa'],
                SQ: ['#172554', '#d97706', '#fde68a'], TR: ['#422006', '#eab308', '#fef08a'],
                KE: ['#075985', '#38bdf8', '#e0f2fe'], OZ: ['#334155', '#ef4444', '#fde047'], '7C': ['#9a3412', '#f97316', '#fed7aa'],
                TG: ['#4c1d95', '#eab308', '#f3e8ff'], VN: ['#164e63', '#eab308', '#cffafe'], VJ: ['#991b1b', '#eab308', '#fef08a'],
                MH: ['#1e3a8a', '#dc2626', '#dbeafe'], AK: ['#991b1b', '#ef4444', '#fee2e2'], FD: ['#991b1b', '#ef4444', '#fee2e2'],
                GA: ['#0e7490', '#06b6d4', '#cffafe'], PR: ['#1e3a8a', '#dc2626', '#dbeafe'],
                AF: ['#1e3a8a', '#ef4444', '#dbeafe'], KL: ['#0284c7', '#38bdf8', '#e0f2fe'],
                LH: ['#0f172a', '#eab308', '#fef08a'], LX: ['#991b1b', '#ef4444', '#fee2e2'], OS: ['#991b1b', '#ef4444', '#fee2e2'],
                AY: ['#1e3a8a', '#38bdf8', '#dbeafe'], SK: ['#1e3a8a', '#2563eb', '#dbeafe'], SU: ['#1e3a8a', '#ef4444', '#dbeafe'],
                BA: ['#1e3a8a', '#dc2626', '#dbeafe'], VS: ['#881337', '#e11d48', '#fecdd3'], TK: ['#7f1d1d', '#dc2626', '#fecaca'],
                QR: ['#4a0428', '#be185d', '#fce7f3'], EK: ['#7f1d1d', '#b45309', '#fef3c7'], EY: ['#451a03', '#d97706', '#fde68a'],
                UA: ['#1e3a8a', '#0284c7', '#dbeafe'], DL: ['#172554', '#dc2626', '#dbeafe'],
                AA: ['#1e293b', '#2563eb', '#dbeafe'], AC: ['#7f1d1d', '#ef4444', '#fee2e2'],
                QF: ['#991b1b', '#ef4444', '#fee2e2'], NZ: ['#090d16', '#14b8a6', '#ccfbf1']
            };
            if (map[code]) return map[code];
            if (name.includes('东方') || name.includes('上海')) return map.MU;
            if (name.includes('国际航空')) return map.CA;
            if (name.includes('南方')) return map.CZ;
            if (name.includes('国泰')) return map.CX;
            if (name.includes('首都')) return map.JD;
            if (name.includes('天津')) return map.GS;
            if (name.includes('海南')) return map.HU;
            if (name.includes('春秋')) return map['9C'];
            if (name.includes('吉祥')) return map.HO;
            return ['#0f294a', '#0284c7', '#7dd3fc'];
        },

        // 查找最匹配的实拍飞机照片（1.本航班自拍飞机照 -> 2.同航司+同机型系列拍机照 -> 3.同航司拍机照）
        findBestAircraftPhotoDataUrl(flight) {
            if (!flight) return '';
            if (flight.aircraftPhotoId) {
                const direct = PhotoStore.get(flight.aircraftPhotoId);
                if (direct) return direct;
            }
            const { code, displayName } = this.getAirlineCodeAndName(flight);
            const targetFamily = flight.aircraftModel ? this.getAircraftFamily(flight.aircraftModel) : '';
            let sameAirlineFallback = '';
            for (const other of AppState.flights || []) {
                if (!other.aircraftPhotoId || other.id === flight.id) continue;
                const url = PhotoStore.get(other.aircraftPhotoId);
                if (!url) continue;
                const otherInfo = this.getAirlineCodeAndName(other);
                const sameCarrier = (code && otherInfo.code === code) || (displayName && otherInfo.displayName === displayName);
                if (!sameCarrier) continue;
                if (targetFamily && other.aircraftModel && this.getAircraftFamily(other.aircraftModel) === targetFamily) {
                    return url; // 同航司 + 同机型完美命中
                }
                if (!sameAirlineFallback) sameAirlineFallback = url;
            }
            return sameAirlineFallback;
        },

        // 绘制高精度「同机型轮廓 + 同航司垂尾涂装」民航客机淡影背景（零跨域风险、100% 支持高清导出）
        drawAirlinerBackgroundWatermark(ctx, flight, cx, cy, scale, palette, isObsidian, isVintage) {
            const [brandDark, brandAccent, brandLight] = palette;
            const { code, motif } = this.getAirlineCalligraphySpec(flight);
            const modelStr = String(flight?.aircraftModel || '').toUpperCase();
            const is747 = /747/.test(modelStr);
            const is380 = /380/.test(modelStr);
            const is350 = /350/.test(modelStr);
            const is787 = /787/.test(modelStr);
            const is777 = /777/.test(modelStr);
            const isC919 = /C919/.test(modelStr);
            const isRearJet = /ARJ21|C909|CRJ|ERJ/.test(modelStr);
            const isQuadEngine = is747 || is380 || /340/.test(modelStr);

            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate((-5.5 * Math.PI) / 180); // 优雅仰角爬升姿态
            ctx.scale(scale, scale);
            ctx.globalAlpha = isObsidian ? 0.145 : (isVintage ? 0.115 : 0.11);

            const bodyFill = isObsidian ? '#cbd5e1' : '#dce6f2';
            const bodyStroke = isObsidian ? '#94a3b8' : brandDark;

            // 1. 远端机翼投影
            ctx.fillStyle = bodyStroke;
            ctx.beginPath();
            ctx.moveTo(-40, -14);
            ctx.lineTo(-148, -68);
            ctx.lineTo(-175, -66);
            ctx.lineTo(-96, -10);
            ctx.closePath();
            ctx.fill();

            // 2. 垂尾 (Vertical Stabilizer) + 航司专属尾翼涂装
            ctx.save();
            ctx.beginPath();
            if (isRearJet) {
                // T 型高平尾支线客机垂尾 (ARJ21 / CRJ)
                ctx.moveTo(-252, -16);
                ctx.lineTo(-332, -134);
                ctx.lineTo(-288, -134);
                ctx.lineTo(-206, -16);
            } else {
                const tailTopY = is380 ? -156 : (is747 ? -146 : -136);
                ctx.moveTo(-266, -16);
                ctx.lineTo(-346, tailTopY);
                ctx.lineTo(-300, tailTopY);
                ctx.lineTo(-198, -16);
            }
            ctx.closePath();
            ctx.fillStyle = brandDark;
            ctx.fill();
            ctx.clip();

            // 航司垂尾标志性几何涂装
            ctx.fillStyle = brandAccent;
            if (motif === 'swallow') {
                // 东航/上航红蓝双燕弧翼
                ctx.beginPath();
                ctx.moveTo(-350, -110); ctx.quadraticCurveTo(-265, -96, -215, -45);
                ctx.quadraticCurveTo(-275, -75, -345, -72); ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.moveTo(-335, -82); ctx.quadraticCurveTo(-270, -75, -225, -38);
                ctx.lineTo(-240, -32); ctx.quadraticCurveTo(-280, -64, -338, -68); ctx.closePath(); ctx.fill();
            } else if (motif === 'tsurumaru' || code === 'JL' || code === 'TK') {
                // 日航鹤丸 / 土航红圆徽
                ctx.fillStyle = '#ffffff';
                ctx.beginPath(); ctx.arc(-282, -82, 34, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = brandAccent;
                ctx.beginPath(); ctx.arc(-282, -82, 27, 0, Math.PI * 2); ctx.fill();
            } else if (motif === 'ana' || motif === 'stripe') {
                // 全日空双蓝斜切条纹
                ctx.beginPath();
                ctx.moveTo(-312, -155); ctx.lineTo(-276, -155); ctx.lineTo(-195, -16); ctx.lineTo(-232, -16); ctx.closePath();
                ctx.fill();
            } else if (motif === 'brushwing') {
                // 国泰翘首振翅白色飞翼一撇
                ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 13; ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(-318, -50); ctx.quadraticCurveTo(-272, -85, -245, -124); ctx.stroke();
            } else if (motif === 'kapok' || motif === 'phoenix' || motif === 'kris') {
                // 南航红木棉 / 国航丹凤 / 新航金鸟流线
                ctx.beginPath(); ctx.arc(-282, -80, 29, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = brandLight;
                ctx.beginPath(); ctx.arc(-276, -84, 15, 0, Math.PI * 2); ctx.fill();
            } else {
                // 经典航司双色斜绶带
                ctx.beginPath();
                ctx.moveTo(-355, -96); ctx.lineTo(-210, -44); ctx.lineTo(-210, -14); ctx.lineTo(-355, -62); ctx.closePath();
                ctx.fill();
            }
            ctx.restore();

            // T 尾支线客机顶部平尾
            if (isRearJet) {
                ctx.fillStyle = bodyStroke;
                ctx.beginPath();
                ctx.moveTo(-336, -134); ctx.lineTo(-276, -134); ctx.lineTo(-296, -124); ctx.lineTo(-352, -126); ctx.closePath();
                ctx.fill();
            }

            // 3. 机身轮廓（按 747 鹅头双层 / A380 全通双层 / A350&787 流线机鼻 / 标准宽窄体精确区分）
            const fuseGrad = ctx.createLinearGradient(0, -58, 0, 38);
            fuseGrad.addColorStop(0, '#ffffff');
            fuseGrad.addColorStop(0.62, bodyFill);
            fuseGrad.addColorStop(1, isObsidian ? '#64748b' : '#94a3b8');
            ctx.fillStyle = fuseGrad;
            ctx.strokeStyle = bodyStroke;
            ctx.lineWidth = 2.6;

            ctx.beginPath();
            if (is747) {
                // 波音 747 标志性前部隆起双层鹅头曲线
                ctx.moveTo(-318, -12);
                ctx.lineTo(-210, -28);
                ctx.lineTo(82, -28);
                ctx.bezierCurveTo(132, -28, 162, -48, 224, -48);
                ctx.bezierCurveTo(286, -48, 336, -24, 356, 2);
                ctx.bezierCurveTo(362, 12, 342, 26, 286, 28);
                ctx.lineTo(-195, 28);
                ctx.quadraticCurveTo(-266, 24, -318, -2);
            } else if (is380) {
                // 空客 A380 饱满全双层额头曲线
                ctx.moveTo(-316, -14);
                ctx.lineTo(-208, -42);
                ctx.lineTo(246, -42);
                ctx.bezierCurveTo(308, -42, 348, -16, 356, 6);
                ctx.bezierCurveTo(360, 20, 336, 30, 284, 30);
                ctx.lineTo(-196, 30);
                ctx.quadraticCurveTo(-265, 24, -316, -4);
            } else {
                // A350 / B787 / B777 / C919 / A320 / B737 现代流线机身
                const halfLen = is777 ? 364 : (isRearJet ? 286 : 338);
                const topY = (is350 || is787 || is777) ? -31 : -26;
                ctx.moveTo(-312, -12);
                ctx.lineTo(-205, topY);
                ctx.lineTo(halfLen - 102, topY);
                ctx.bezierCurveTo(halfLen - 36, topY, halfLen + 4, -8, halfLen + 12, 5);
                ctx.bezierCurveTo(halfLen + 16, 16, halfLen - 16, 27, halfLen - 78, 27);
                ctx.lineTo(-195, 27);
                ctx.quadraticCurveTo(-262, 22, -312, -3);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // 4. 航司机身彩带腰线 (Cheatline) 与航司代码印记
            ctx.strokeStyle = brandAccent;
            ctx.lineWidth = 4.5;
            ctx.beginPath();
            ctx.moveTo(-258, 3);
            ctx.lineTo(282, 3);
            ctx.stroke();
            ctx.strokeStyle = brandDark;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(-248, 9);
            ctx.lineTo(268, 9);
            ctx.stroke();

            // 5. 驾驶舱风挡（A350 专属黑色墨镜弧窗 vs 标准折角风挡）与客舱舷窗列
            ctx.fillStyle = '#0f172a';
            const noseX = is777 ? 314 : (isRearJet ? 238 : (is747 ? 268 : (is380 ? 305 : 290)));
            const cockpitY = is747 ? -36 : (is380 ? -12 : -13);
            if (is350 || isC919) {
                // A350 / C919 墨镜式流线风挡
                ctx.beginPath();
                ctx.roundRect ? ctx.roundRect(noseX - 8, cockpitY - 5, 30, 9, 4.5) : ctx.rect(noseX - 8, cockpitY - 5, 30, 9);
                ctx.fill();
            } else {
                ctx.beginPath();
                ctx.moveTo(noseX - 6, cockpitY - 5); ctx.lineTo(noseX + 18, cockpitY - 2);
                ctx.lineTo(noseX + 22, cockpitY + 4); ctx.lineTo(noseX - 6, cockpitY + 4);
                ctx.closePath(); ctx.fill();
            }

            // 客舱舷窗点阵
            ctx.fillStyle = brandDark;
            for (let wx = -205; wx <= 215; wx += 14) {
                ctx.beginPath(); ctx.roundRect ? ctx.roundRect(wx, -11, 5.2, 7.2, 2) : ctx.rect(wx, -11, 5.2, 7.2); ctx.fill();
                if (is380 && wx <= 200) {
                    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(wx, -28, 5.0, 6.8, 2) : ctx.rect(wx, -28, 5.0, 6.8); ctx.fill();
                } else if (is747 && wx >= 105 && wx <= 215) {
                    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(wx, -36, 4.8, 6.5, 2) : ctx.rect(wx, -36, 4.8, 6.5); ctx.fill();
                }
            }

            // 机身尾部注册号/机型暗印
            ctx.font = 'bold 15px monospace';
            ctx.fillStyle = brandDark;
            ctx.textAlign = 'left';
            ctx.fillText(flight?.registration || flight?.aircraftModel || code || 'STARPATH', -235, -15);

            // 6. 后掠主翼与融合翼梢小翼 (Sharklet / Raked Wingtip) + 平尾
            if (!isRearJet) {
                ctx.fillStyle = bodyStroke;
                ctx.beginPath();
                ctx.moveTo(-298, -4); ctx.lineTo(-348, 12); ctx.lineTo(-322, 15); ctx.lineTo(-276, 3); ctx.closePath();
                ctx.fill();
            }
            const wingGrad = ctx.createLinearGradient(0, 6, -120, 82);
            wingGrad.addColorStop(0, '#f1f5f9');
            wingGrad.addColorStop(1, isObsidian ? '#94a3b8' : '#cbd5e1');
            ctx.fillStyle = wingGrad;
            ctx.strokeStyle = bodyStroke;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(64, 10);
            ctx.lineTo(-142, 78);
            ctx.lineTo(-176, 76);
            ctx.lineTo(-32, 14);
            ctx.closePath();
            ctx.fill(); ctx.stroke();

            // 翼尖小翼涂装点缀
            ctx.fillStyle = brandAccent;
            ctx.beginPath();
            if (is350 || is787) {
                ctx.moveTo(-142, 78); ctx.quadraticCurveTo(-168, 64, -184, 52); ctx.lineTo(-176, 76); ctx.closePath();
            } else {
                ctx.moveTo(-142, 78); ctx.lineTo(-162, 56); ctx.lineTo(-176, 76); ctx.closePath();
            }
            ctx.fill();

            // 7. 涡扇发动机短舱（支持四发 747/380、尾吊双发 ARJ21、787 锯齿尾喷管及常规翼吊双发）
            const drawNacelle = (nx, ny, nw, nh) => {
                ctx.save();
                ctx.translate(nx, ny);
                ctx.fillStyle = brandDark;
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                if (is787) {
                    // 787 标志性锯齿降噪短舱
                    ctx.moveTo(-nw * 0.5, -nh * 0.44);
                    ctx.lineTo(nw * 0.5, -nh * 0.5);
                    ctx.lineTo(nw * 0.5, nh * 0.5);
                    ctx.lineTo(-nw * 0.5, nh * 0.44);
                    ctx.lineTo(-nw * 0.36, 0);
                    ctx.closePath();
                } else {
                    ctx.roundRect ? ctx.roundRect(-nw / 2, -nh / 2, nw, nh, nh * 0.42) : ctx.rect(-nw / 2, -nh / 2, nw, nh);
                }
                ctx.fill(); ctx.stroke();
                // 进气道亮银唇口
                ctx.fillStyle = brandLight;
                ctx.fillRect(nw * 0.34, -nh * 0.46, nw * 0.14, nh * 0.92);
                ctx.restore();
            };
            if (isRearJet) {
                drawNacelle(-196, -12, 48, 17);
            } else if (isQuadEngine) {
                drawNacelle(14, 42, 54, 21);
                drawNacelle(-66, 62, 50, 19);
            } else {
                drawNacelle(6, 44, is777 ? 64 : 56, is777 ? 26 : 22);
            }

            ctx.restore();
        },

        openBoardingPassModal(flightId, preferredTab = null) {
            const f = (AppState.flights || []).find(x => String(x.id) === String(flightId));
            if (!f) return;
            this._boardingPassFlightId = f.id;
            this._boardingPassStyle = AppState.bpDefaultStyle || this._boardingPassStyle || 'airline';
            const bpNameEl = document.getElementById('bpPassengerName');
            if (bpNameEl) bpNameEl.value = AppState.bpPassengerName || 'STARPATH TRAVELER';
            this.setBoardingPassStyle(this._boardingPassStyle, false);
            const hasUploaded = Boolean(f.boardingPassPhotoId && PhotoStore.get(f.boardingPassPhotoId));
            if (preferredTab === 'generated' || preferredTab === 'uploaded') {
                this._boardingPassTab = (preferredTab === 'uploaded' && !hasUploaded) ? 'generated' : preferredTab;
            } else {
                // 用户需求：单个点击登机牌时，如果有自己上传的就展示自己上传的，没有上传的再展示自动生成的
                this._boardingPassTab = hasUploaded ? 'uploaded' : 'generated';
            }
            this.syncBoardingPassModalView();
            this.renderBoardingPassCanvas();
            document.getElementById('boardingPassModal').classList.remove('hidden');
            if (document.fonts && document.fonts.ready) {
                document.fonts.ready.then(() => {
                    if (!document.getElementById('boardingPassModal').classList.contains('hidden')) {
                        this.renderBoardingPassCanvas();
                    }
                }).catch(() => {});
            }
        },

        syncBoardingPassModalView() {
            const f = (AppState.flights || []).find(x => String(x.id) === String(this._boardingPassFlightId));
            if (!f) return;
            const uploadedUrl = f.boardingPassPhotoId ? PhotoStore.get(f.boardingPassPhotoId) : '';
            const hasUploaded = Boolean(uploadedUrl);
            if (!hasUploaded && this._boardingPassTab === 'uploaded') {
                this._boardingPassTab = 'generated';
            }
            const showUploaded = this._boardingPassTab === 'uploaded' && hasUploaded;

            const tabUp = document.getElementById('btnBpTabUploaded');
            const tabGen = document.getElementById('btnBpTabGenerated');
            if (tabUp) {
                tabUp.className = (!hasUploaded ? 'hidden ' : '') + (showUploaded
                    ? 'px-3 py-1.5 rounded-xl bg-emerald-400/25 text-emerald-100 border border-emerald-300/50 font-bold transition'
                    : 'px-3 py-1.5 rounded-xl glass-subtle text-slate-300 hover:bg-white/10 transition');
            }
            if (tabGen) {
                tabGen.className = !showUploaded
                    ? 'px-3 py-1.5 rounded-xl bg-cyan-400/25 text-cyan-100 border border-cyan-300/50 font-bold transition'
                    : 'px-3 py-1.5 rounded-xl glass-subtle text-slate-300 hover:bg-white/10 transition';
            }

            const upText = document.getElementById('btnBpUploadRealText');
            if (upText) upText.textContent = hasUploaded ? '更换实拍登机牌' : '上传实拍登机牌';
            document.getElementById('btnBpRemoveReal')?.classList.toggle('hidden', !hasUploaded);

            const hasLog = Boolean(f.flightLogPhotoId && PhotoStore.get(f.flightLogPhotoId));
            const hasPlane = Boolean(f.aircraftPhotoId && PhotoStore.get(f.aircraftPhotoId));
            document.getElementById('btnBpViewFlightLog')?.classList.toggle('hidden', !hasLog);
            document.getElementById('btnBpViewAircraftPhoto')?.classList.toggle('hidden', !hasPlane);

            document.getElementById('bpGeneratedControls')?.classList.toggle('hidden', showUploaded);
            document.getElementById('bpUploadedStage')?.classList.toggle('hidden', !showUploaded);
            document.getElementById('bpGeneratedStage')?.classList.toggle('hidden', showUploaded);

            if (showUploaded) {
                const img = document.getElementById('bpUploadedImg');
                if (img) {
                    img.src = uploadedUrl;
                    img.className = `w-full h-full ${this._bpUploadedCoverFit ? 'object-cover' : 'object-contain'} block transition-transform duration-200 group-hover:scale-[1.01]`;
                }
                const from = AppState.getAirportById(f.fromAirportId);
                const to = AppState.getAirportById(f.toAirportId);
                const metaEl = document.getElementById('bpUploadedFlightMeta');
                if (metaEl) {
                    metaEl.textContent = [f.date, f.flightNumber, `${from?.iata || '?'} → ${to?.iata || '?'}`, AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber), f.aircraftModel].filter(Boolean).join(' · ');
                }
            }
            const dlText = document.getElementById('btnDownloadBoardingPassText');
            if (dlText) dlText.textContent = showUploaded ? '下载实拍登机牌原图' : '下载高清登机牌 (.png)';
        },

        async handleBpDirectUpload(event) {
            const file = event.target.files && event.target.files[0];
            event.target.value = '';
            const f = (AppState.flights || []).find(x => String(x.id) === String(this._boardingPassFlightId));
            if (!file || !f) return;
            try {
                UndoManager.record('上传实拍登机牌');
                const dataUrl = await PhotoStore.compressFile(file, 2048, 0.92);
                const photoId = `flt_bp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
                PhotoStore.put(photoId, dataUrl);
                f.boardingPassPhotoId = photoId;
                this._boardingPassTab = 'uploaded';
                this._walletRenderCache.clear();
                AppState.markDirty();
                this.syncBoardingPassModalView();
                this.renderAirportSidebar();
                this.updateStats();
                if (AppState.selectedAirportId) this.openAirportDetailDrawer(AppState.selectedAirportId);
                if (!document.getElementById('boardingPassWalletModal').classList.contains('hidden')) {
                    this.renderBoardingPassWallet();
                }
                this.showToast('🎫 实拍登机牌已上传并设为默认优先展示！', 'success', { undo: true });
            } catch (_) {
                this.showToast('图片读取失败，请重试', 'warning');
            }
        },

        removeBpUploadedImage() {
            const f = (AppState.flights || []).find(x => String(x.id) === String(this._boardingPassFlightId));
            if (!f || !f.boardingPassPhotoId) return;
            UndoManager.record('移除实拍登机牌');
            f.boardingPassPhotoId = '';
            this._boardingPassTab = 'generated';
            this._walletRenderCache.clear();
            AppState.markDirty();
            this.syncBoardingPassModalView();
            this.renderBoardingPassCanvas();
            this.renderAirportSidebar();
            this.updateStats();
            if (AppState.selectedAirportId) this.openAirportDetailDrawer(AppState.selectedAirportId);
            if (!document.getElementById('boardingPassWalletModal').classList.contains('hidden')) {
                this.renderBoardingPassWallet();
            }
            this.showToast('已移除实拍登机牌，已自动切换回仿真电子登机牌', 'info', { undo: true });
        },

        // 核心渲染器：标准 IATA 真实尺寸纵横比 (203.2mm × 82.6mm ≈ 2.46:1，内卡 2032×826)
        drawBoardingPassToCanvas(canvas, f, opts = {}) {
            if (!canvas || !f) return;
            const scaleRatio = Number(opts.scale) || 1;
            const frameless = Boolean(opts.frameless); // 票夹卡片模式下去除四周黑边直出圆角票体
            const baseCardW = 2032, baseCardH = 826;
            const padX = frameless ? 0 : 24, padY = frameless ? 0 : 24;
            const W = baseCardW + padX * 2;
            const H = baseCardH + padY * 2;

            canvas.width = Math.round(W * scaleRatio);
            canvas.height = Math.round(H * scaleRatio);
            const ctx = canvas.getContext('2d');
            ctx.save();
            ctx.scale(scaleRatio, scaleRatio);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';

            const from = AppState.getAirportById(f.fromAirportId);
            const to = AppState.getAirportById(f.toAirportId);
            const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
            const callig = this.getAirlineCalligraphySpec(f);
            const passenger = String(opts.passenger || AppState.bpPassengerName || document.getElementById('bpPassengerName')?.value || 'STARPATH TRAVELER').trim().toUpperCase() || 'STARPATH TRAVELER';
            const styleMode = opts.style || AppState.bpDefaultStyle || this._boardingPassStyle || 'airline';
            const palette = this.getAirlineBrandPalette(f);
            const [brandDark, brandAccent, brandLight] = palette;

            const isObsidian = styleMode === 'obsidian';
            const isVintage = styleMode === 'vintage';
            const cardBg = isObsidian ? '#0b1120' : (isVintage ? '#f6efe0' : '#ffffff');
            const stubBg = isObsidian ? '#111a2e' : (isVintage ? '#efe4ce' : '#f8fafc');
            const headerBg1 = isObsidian ? '#141e33' : (isVintage ? '#7c2d12' : brandDark);
            const headerBg2 = isObsidian ? '#292112' : (isVintage ? '#9a3412' : brandAccent);
            const textMain = isObsidian ? '#f8fafc' : (isVintage ? '#291d12' : '#0f172a');
            const textSub = isObsidian ? '#94a3b8' : (isVintage ? '#78614a' : '#64748b');
            const accentText = isObsidian ? '#fbbf24' : (isVintage ? '#9a3412' : brandDark);
            const highlightColor = isObsidian ? '#fbbf24' : (isVintage ? '#b45309' : brandAccent);

            ctx.clearRect(0, 0, W, H);
            if (!frameless) {
                ctx.fillStyle = '#050914';
                ctx.fillRect(0, 0, W, H);
            }

            const cardW = baseCardW, cardH = baseCardH, r = frameless ? 26 : 34;
            const splitX = padX + Math.round(cardW * 0.728);
            // 左右间距加大，让版面更加舒展大气
            const marginX = 86;
            const leftX = padX + marginX;
            const rightX = splitX - marginX;
            const stubLeftX = splitX + 52;
            const stubRightX = padX + cardW - 52;

            const roundRectPath = (x, y, w, h, rad) => {
                ctx.beginPath();
                ctx.moveTo(x + rad, y);
                ctx.lineTo(x + w - rad, y);
                ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
                ctx.lineTo(x + w, y + h - rad);
                ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
                ctx.lineTo(x + rad, y + h);
                ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
                ctx.lineTo(x, y + rad);
                ctx.quadraticCurveTo(x, y, x + rad, y);
                ctx.closePath();
            };

            ctx.save();
            roundRectPath(padX, padY, cardW, cardH, r);
            ctx.clip();

            // 主票面与副券底色
            ctx.fillStyle = cardBg;
            ctx.fillRect(padX, padY, splitX - padX, cardH);
            ctx.fillStyle = stubBg;
            ctx.fillRect(splitX, padY, padX + cardW - splitX, cardH);

            // 淡淡地球经纬线防伪底纹
            ctx.strokeStyle = isObsidian ? 'rgba(251,191,36,0.045)' : 'rgba(15,23,42,0.035)';
            ctx.lineWidth = 1.4;
            for (let rad = 95; rad <= 390; rad += 68) {
                ctx.beginPath();
                ctx.arc(padX + 680, padY + 440, rad, 0, Math.PI * 2);
                ctx.stroke();
            }

            // 淡化飞机背景层（优先匹配同航班/同航司同机型/同航司实拍拍机照，否则绘制同机型+同航司涂装矢量客机）
            const headH = 140;
            const planePhotoUrl = this.findBestAircraftPhotoDataUrl(f);
            const planeImg = planePhotoUrl ? this._loadCachedImage(planePhotoUrl, () => {
                if (opts.onAsyncRedraw) opts.onAsyncRedraw();
                else this.renderBoardingPassCanvas();
            }) : null;

            if (planeImg) {
                ctx.save();
                const boxX = padX + 260, boxY = padY + headH + 10;
                const boxW = splitX - padX - 300, boxH = cardH - headH - 24;
                ctx.beginPath();
                ctx.rect(boxX, boxY, boxW, boxH);
                ctx.clip();
                const iw = planeImg.naturalWidth, ih = planeImg.naturalHeight;
                const fitScale = Math.min(boxW / iw, boxH / ih) * 1.04;
                const dw = iw * fitScale, dh = ih * fitScale;
                const dx = boxX + (boxW - dw) * 0.56, dy = boxY + (boxH - dh) * 0.48;
                ctx.globalAlpha = isObsidian ? 0.14 : 0.115;
                ctx.drawImage(planeImg, dx, dy, dw, dh);
                // 四周柔和羽化融入票纸底色，确保前景文字清晰无干扰
                const vig = ctx.createRadialGradient(dx + dw * 0.5, dy + dh * 0.5, Math.min(dw, dh) * 0.16, dx + dw * 0.5, dy + dh * 0.5, Math.max(dw, dh) * 0.58);
                vig.addColorStop(0, 'rgba(0,0,0,0)');
                vig.addColorStop(1, cardBg);
                ctx.globalAlpha = 1;
                ctx.fillStyle = vig;
                ctx.fillRect(boxX - 4, boxY - 4, boxW + 8, boxH + 8);
                ctx.restore();
            } else {
                this.drawAirlinerBackgroundWatermark(ctx, f, padX + Math.round((splitX - padX) * 0.53), padY + headH + 265, 1.48, palette, isObsidian, isVintage);
            }

            // 顶部航司主题横幅
            const hGrad = ctx.createLinearGradient(padX, padY, padX + cardW, padY + headH);
            hGrad.addColorStop(0, headerBg1);
            hGrad.addColorStop(0.72, headerBg2);
            hGrad.addColorStop(1, headerBg1);
            ctx.fillStyle = hGrad;
            ctx.fillRect(padX, padY, cardW, headH);

            // 顶部金色/亮色细装饰条
            ctx.fillStyle = isObsidian ? '#fbbf24' : brandLight;
            ctx.fillRect(padX, padY + headH - 6, cardW, 6);

            // 左上角花体航司徽标与双语艺术花体字（中式行楷/古典衬线斜体 + 西文手写花体 Great Vibes）
            ctx.save();
            // 飞翼花饰徽章
            const wingX = leftX + 20, wingY = padY + 66;
            ctx.strokeStyle = isObsidian ? '#fbbf24' : '#ffffff';
            ctx.fillStyle = isObsidian ? '#fbbf24' : brandLight;
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(wingX - 20, wingY + 12);
            ctx.quadraticCurveTo(wingX - 4, wingY - 18, wingX + 26, wingY - 22);
            ctx.quadraticCurveTo(wingX + 6, wingY - 2, wingX - 6, wingY + 14);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(wingX - 14, wingY + 18);
            ctx.quadraticCurveTo(wingX + 8, wingY + 4, wingX + 28, wingY - 6);
            ctx.stroke();

            const titleStartX = leftX + 58;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
            ctx.shadowColor = 'rgba(0,0,0,0.28)';
            ctx.shadowBlur = 6;
            ctx.fillStyle = '#ffffff';
            ctx.font = 'italic 900 43px "Ma Shan Zheng", "STXingkai", "KaiTi", "STKaiti", "Noto Serif SC", "Playfair Display", Georgia, serif';
            const cnShown = callig.cnTitle.slice(0, 16);
            ctx.fillText(cnShown, titleStartX, padY + 64);

            // 西文优雅连笔花体副标 + 艺术花体飘带弧线
            ctx.shadowBlur = 0;
            ctx.fillStyle = isObsidian ? '#fde68a' : 'rgba(255,255,255,0.92)';
            ctx.font = 'italic 34px "Great Vibes", "Segoe Script", "Brush Script MT", "Playfair Display", Georgia, cursive';
            ctx.fillText(callig.enScript, titleStartX + 2, padY + 109);

            const enWidth = Math.min(420, ctx.measureText(callig.enScript).width);
            ctx.strokeStyle = isObsidian ? 'rgba(251,191,36,0.55)' : 'rgba(255,255,255,0.45)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(titleStartX, padY + 117);
            ctx.quadraticCurveTo(titleStartX + enWidth * 0.55, padY + 125, titleStartX + enWidth + 28, padY + 113);
            ctx.stroke();
            ctx.restore();

            // 右上角联盟与纪念凭证大字号抬头
            const allianceMap = { '天合联盟': 'SKYTEAM · 天合联盟', '星空联盟': 'STAR ALLIANCE · 星空联盟', '寰宇一家': 'ONEWORLD · 寰宇一家', '其他': 'PREMIER · 航司礼遇' };
            const allianceBadge = allianceMap[f.alliance] || (f.cabinClass ? f.cabinClass.toUpperCase() : 'BOARDING PASS');
            ctx.textBaseline = 'middle';
            ctx.font = 'bold 25px "Noto Sans SC", monospace';
            ctx.fillStyle = isObsidian ? '#fde68a' : '#ffffff';
            ctx.textAlign = 'right';
            ctx.fillText(allianceBadge, rightX, padY + 52);
            ctx.font = 'bold 18px monospace';
            ctx.fillStyle = 'rgba(255,255,255,0.82)';
            ctx.fillText('BOARDING PASS · 登机纪念凭证', rightX, padY + 92);

            // 副券顶部标题（字号同步调大）
            ctx.textAlign = 'left';
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 26px monospace';
            ctx.fillText('PASSENGER COUPON', stubLeftX, padY + 52);
            ctx.font = 'bold 19px "Noto Sans SC", sans-serif';
            ctx.fillStyle = 'rgba(255,255,255,0.86)';
            ctx.fillText(f.cabinClass || '登机副券 · STUB', stubLeftX, padY + 92);

            // 上半部超大起降三字码、城市与机场全称（字号全面加大）
            const fromIata = (from?.iata || 'DEP').toUpperCase();
            const toIata = (to?.iata || 'ARR').toUpperCase();
            const fromCity = `${from?.city || from?.name || '出发地'}${from?.country ? ' · ' + from.country : ''}`;
            const toCity = `${to?.city || to?.name || '目的地'}${to?.country ? ' · ' + to.country : ''}`;
            const km = Number(f.mileageKm) > 0
                ? Math.round(Number(f.mileageKm))
                : (from && to ? (via ? GeoUtils.distanceKm(from.lon, from.lat, via.lon, via.lat) + GeoUtils.distanceKm(via.lon, via.lat, to.lon, to.lat) : GeoUtils.distanceKm(from.lon, from.lat, to.lon, to.lat)) : 0);
            const durText = Number(f.duration) > 0
                ? `${Math.floor(Number(f.duration) / 60)}h ${Number(f.duration) % 60}m`
                : (km > 0 ? `~${Math.max(1, Math.round((km / 780) * 10) / 10)}h` : '--');

            const routeY = padY + 266;
            ctx.textAlign = 'left';
            ctx.fillStyle = accentText;
            ctx.font = '900 112px "Inter", "Segoe UI", monospace';
            ctx.fillText(fromIata, leftX, routeY);

            ctx.font = 'bold 30px "Noto Sans SC", sans-serif';
            ctx.fillStyle = textMain;
            ctx.fillText(fromCity.slice(0, 18), leftX + 2, routeY + 72);
            ctx.font = '600 19px "Noto Sans SC", sans-serif';
            ctx.fillStyle = textSub;
            ctx.fillText((from?.name || '').slice(0, 34), leftX + 2, routeY + 106);

            ctx.textAlign = 'right';
            ctx.fillStyle = accentText;
            ctx.font = '900 112px "Inter", "Segoe UI", monospace';
            ctx.fillText(toIata, rightX, routeY);

            ctx.font = 'bold 30px "Noto Sans SC", sans-serif';
            ctx.fillStyle = textMain;
            ctx.fillText(toCity.slice(0, 18), rightX - 2, routeY + 72);
            ctx.font = '600 19px "Noto Sans SC", sans-serif';
            ctx.fillStyle = textSub;
            ctx.fillText((to?.name || '').slice(0, 34), rightX - 2, routeY + 106);

            // 中间航线拱弧与飞机剪影（字号同步加大）
            const arcLeft = leftX + 295, arcRight = rightX - 295, arcMidX = (arcLeft + arcRight) / 2;
            ctx.strokeStyle = highlightColor;
            ctx.lineWidth = 3.4;
            ctx.setLineDash([9, 7]);
            ctx.beginPath();
            ctx.moveTo(arcLeft, routeY - 12);
            ctx.quadraticCurveTo(arcMidX, routeY - 78, arcRight, routeY - 12);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = highlightColor;
            ctx.font = 'bold 40px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('✈', arcMidX, routeY - 45);

            ctx.font = 'bold 23px "Inter", monospace';
            ctx.fillStyle = textMain;
            ctx.fillText(`${km > 0 ? km.toLocaleString() + ' KM' : 'GREAT CIRCLE'}  ·  ${durText}`, arcMidX, routeY + 16);
            if (via) {
                ctx.font = 'bold 20px "Noto Sans SC", sans-serif';
                ctx.fillStyle = highlightColor;
                ctx.fillText(`VIA 经停：${via.iata || via.city || via.name}${f.stopoverDuration ? ` (${f.stopoverDuration}m)` : ''}`, arcMidX, routeY + 52);
            } else if (f.livery) {
                ctx.font = 'bold 20px "Noto Sans SC", sans-serif';
                ctx.fillStyle = highlightColor;
                ctx.fillText(`✦ ${f.livery}`, arcMidX, routeY + 52);
            }

            // 分隔横线
            const gridTop = padY + 422;
            ctx.strokeStyle = isObsidian ? 'rgba(148,163,184,0.20)' : 'rgba(15,23,42,0.11)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(leftX, gridTop);
            ctx.lineTo(rightX, gridTop);
            ctx.stroke();

            const hidePassenger = Boolean(document.getElementById('bpPrivHidePassenger')?.checked);
            const hideFlight = Boolean(document.getElementById('bpPrivHideFlight')?.checked);
            const hideDate = Boolean(document.getElementById('bpPrivHideDate')?.checked);
            const hideSeatReg = Boolean(document.getElementById('bpPrivHideSeatReg')?.checked);
            const hideNotes = Boolean(document.getElementById('bpPrivHideNotes')?.checked);
            const dispPassenger = hidePassenger ? 'STARPATH GUEST' : passenger;
            const dispFlightNo = hideFlight ? '****' : (f.flightNumber || 'STAR-01');
            const dispDate = hideDate ? (f.date ? f.date.slice(0, 7) : 'ARCHIVE') : (f.date || 'OPEN DATE');
            const dispTime = hideDate ? '--:--' : (f.time || 'BOARDING');
            const dispReg = hideSeatReg ? 'HIDDEN' : ([f.registration || '--', (f.aircraftAge !== '' && f.aircraftAge !== null && f.aircraftAge !== undefined) ? `${f.aircraftAge}Y` : ''].filter(Boolean).join(' · '));
            const dispSeat = hideSeatReg ? 'PRIVATE' : ([f.seatNumber || 'FREE', f.seatPreference || ''].filter(Boolean).join(' · '));

            // 2 行 × 4 列登机信息矩阵（加大字号与列宽呼吸感）
            const cells = [
                ['PASSENGER / 乘机人', dispPassenger],
                ['FLIGHT / 航班号', dispFlightNo],
                ['DATE / 起飞日期', dispDate],
                ['TIME / 起飞时刻', dispTime],
                ['AIRCRAFT / 执飞机型', (f.aircraftModel || '未记录机型').slice(0, 18)],
                ['REG & AGE / 注册号', dispReg],
                ['CLASS / 舱位等级', f.cabinClass || 'ECONOMY / 经济舱'],
                ['SEAT / 座位号', dispSeat]
            ];
            const colW = (rightX - leftX) / 4;
            cells.forEach(([label, val], idx) => {
                const col = idx % 4;
                const row = Math.floor(idx / 4);
                const cx = leftX + col * colW;
                const cy = gridTop + 42 + row * 124;
                const valStr = String(val).slice(0, 20);
                ctx.textAlign = 'left';
                ctx.font = `bold ${row === 0 ? 16 : 15}px "Noto Sans SC", monospace`;
                ctx.fillStyle = textSub;
                ctx.fillText(label, cx, cy, colW - 18);
                const basePx = row === 0 ? (valStr.length > 14 ? 26 : 30) : (valStr.length > 14 ? 24 : 27);
                ctx.font = `bold ${basePx}px "Inter", "Noto Sans SC", monospace`;
                ctx.fillStyle = (idx === 1 || idx === 7) ? highlightColor : textMain;
                ctx.fillText(valStr, cx, cy + 42, colW - 22);
            });

            // 左下角电子客票序列号与行程备注
            const etktSeed = Array.from(String(f.id + (f.flightNumber || '') + (f.date || ''))).reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) >>> 0, 7812026);
            const etktNo = `ETKT ${String(7810000000000 + (etktSeed % 8999999999)).slice(0, 13)}   SEQ ${String((etktSeed % 188) + 1).padStart(3, '0')}`;
            ctx.font = 'bold 16px monospace';
            ctx.fillStyle = textSub;
            ctx.textAlign = 'left';
            ctx.fillText(etktNo, leftX, padY + cardH - 38);
            if (!hideNotes && (f.tripLabel || f.notes)) {
                ctx.textAlign = 'right';
                ctx.font = '600 16px "Noto Sans SC", sans-serif';
                ctx.fillText(`✦ ${(f.tripLabel || f.notes || '').slice(0, 30)}`, rightX, padY + cardH - 38);
            }

            // 右侧副券内容（加大间距与上方字体）
            const sx = stubLeftX;
            ctx.textAlign = 'left';
            ctx.fillStyle = accentText;
            ctx.font = '900 52px "Inter", monospace';
            ctx.fillText(`${fromIata}  ✈  ${toIata}`, sx, padY + 214);

            const stubCol2Offset = Math.round((stubRightX - stubLeftX) * 0.53);
            const stubRows = [
                ['FLIGHT', hideFlight ? '****' : (f.flightNumber || '--'), 'DATE', dispDate],
                ['SEAT', hideSeatReg ? 'PRIV' : (f.seatNumber || 'OPEN'), 'TIME', dispTime],
                ['REG', hideSeatReg ? '----' : (f.registration || '--'), 'DIST', km > 0 ? `${km}KM` : '--']
            ];
            stubRows.forEach(([k1, v1, k2, v2], rIdx) => {
                const ry = padY + 298 + rIdx * 96;
                ctx.font = 'bold 15px monospace';
                ctx.fillStyle = textSub;
                ctx.fillText(k1, sx, ry);
                ctx.fillText(k2, sx + stubCol2Offset, ry);
                ctx.font = 'bold 26px "Inter", "Noto Sans SC", monospace';
                ctx.fillStyle = rIdx === 1 ? highlightColor : textMain;
                ctx.fillText(String(v1).slice(0, 11), sx, ry + 34);
                ctx.fillStyle = textMain;
                ctx.fillText(String(v2).slice(0, 11), sx + stubCol2Offset, ry + 34);
            });

            // 仿真一维条形码（副券底部）
            const barX = sx, barY = padY + cardH - 138, barW = stubRightX - sx, barH = 74;
            ctx.fillStyle = isObsidian ? '#f8fafc' : '#0f172a';
            let cursor = barX;
            let hash = etktSeed || 1234567;
            while (cursor < barX + barW - 4) {
                hash = (hash * 1664525 + 1013904223) >>> 0;
                const bw = 2 + (hash % 4) * 1.65;
                const gap = 1.9 + ((hash >>> 4) % 3) * 1.55;
                if (cursor + bw <= barX + barW) {
                    ctx.fillRect(cursor, barY, bw, barH);
                }
                cursor += bw + gap;
            }
            ctx.font = 'bold 14px monospace';
            ctx.fillStyle = textSub;
            ctx.textAlign = 'center';
            ctx.fillText(`STARPATH · ${fromIata}${toIata} · ${hideFlight ? 'FLIGHT' : (f.flightNumber || 'FLT')} · ${dispDate}`, barX + barW / 2, barY + barH + 22);

            // 撕票虚线
            ctx.strokeStyle = isObsidian ? 'rgba(251,191,36,0.38)' : 'rgba(100,116,139,0.45)';
            ctx.lineWidth = 2.5;
            ctx.setLineDash([11, 8]);
            ctx.beginPath();
            ctx.moveTo(splitX, padY + 24);
            ctx.lineTo(splitX, padY + cardH - 24);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();

            // 上下撕票半圆齿孔缺口
            ctx.fillStyle = frameless ? '#050914' : '#050914';
            ctx.beginPath(); ctx.arc(splitX, padY, 21, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(splitX, padY + cardH, 21, 0, Math.PI * 2); ctx.fill();

            ctx.restore();
        },

        renderBoardingPassCanvas() {
            const f = (AppState.flights || []).find(x => String(x.id) === String(this._boardingPassFlightId));
            const canvas = document.getElementById('boardingPassCanvas');
            if (!f || !canvas) return;
            this.drawBoardingPassToCanvas(canvas, f, { scale: 1, frameless: false });
        },

        getWalletGeneratedTicketDataUrl(flight) {
            const style = AppState.bpDefaultStyle || this._boardingPassStyle || 'airline';
            const passenger = String(AppState.bpPassengerName || document.getElementById('bpPassengerName')?.value || 'STARPATH TRAVELER').trim().toUpperCase();
            const planeUrl = this.findBestAircraftPhotoDataUrl(flight);
            const planeLoaded = planeUrl && this._imgElementCache.get(planeUrl)?.complete ? '1' : '0';
            const key = `${flight.id}|${flight.flightNumber}|${flight.airline}|${flight.date}|${flight.time}|${flight.fromAirportId}|${flight.toAirportId}|${flight.stopoverAirportId}|${flight.aircraftModel}|${flight.registration}|${flight.seatNumber}|${flight.cabinClass}|${style}|${passenger}|${planeLoaded}`;
            const cached = this._walletRenderCache.get(key);
            if (cached) return cached;
            const off = document.createElement('canvas');
            this.drawBoardingPassToCanvas(off, flight, {
                scale: 0.52,
                frameless: true,
                style,
                passenger,
                onAsyncRedraw: () => {
                    this._walletRenderCache.delete(key);
                    if (!document.getElementById('boardingPassWalletModal').classList.contains('hidden')) {
                        this.renderBoardingPassWallet();
                    }
                }
            });
            const url = off.toDataURL('image/webp', 0.92);
            this._walletRenderCache.set(key, url);
            if (this._walletRenderCache.size > 160) {
                const oldest = this._walletRenderCache.keys().next().value;
                this._walletRenderCache.delete(oldest);
            }
            return url;
        },

        downloadBoardingPassPng() {
            const f = (AppState.flights || []).find(x => String(x.id) === String(this._boardingPassFlightId));
            if (!f) return;
            const from = AppState.getAirportById(f.fromAirportId);
            const to = AppState.getAirportById(f.toAirportId);
            const uploadedUrl = f.boardingPassPhotoId ? PhotoStore.get(f.boardingPassPhotoId) : '';
            if (this._boardingPassTab === 'uploaded' && uploadedUrl) {
                const ext = uploadedUrl.startsWith('data:image/png') ? 'png' : (uploadedUrl.startsWith('data:image/webp') ? 'webp' : 'jpg');
                const a = document.createElement('a');
                a.href = uploadedUrl;
                a.download = `星迹实拍登机牌_${f.flightNumber || 'FLIGHT'}_${from?.iata || ''}-${to?.iata || ''}_${f.date || '纪念'}.${ext}`;
                a.click();
                this.showToast('🎫 实拍登机牌原图已导出下载！', 'success');
                return;
            }
            const canvas = document.getElementById('boardingPassCanvas');
            if (!canvas) return;
            const url = canvas.toDataURL('image/png');
            const a = document.createElement('a');
            a.href = url;
            a.download = `星迹登机牌_${f.flightNumber || 'FLIGHT'}_${from?.iata || ''}-${to?.iata || ''}_${f.date || '纪念'}.png`;
            a.click();
            this.showToast('🎫 高清仿真电子登机牌已导出下载！', 'success');
        },

        // ================= 一键展示全部登机牌票夹典藏馆（平铺 / 折扇堆叠展开 / 层叠票夹） =================
        openBoardingPassWalletModal() {
            if (this.isModalVisible('boardingPassModal')) {
                this.pushSubModalReturn('boardingPassWalletModal', 'boardingPassModal', true);
            } else {
                this.pushSubModalReturn('boardingPassWalletModal', 'achievementsModal', true);
            }
            const yearSel = document.getElementById('walletYearFilter');
            if (yearSel) {
                const prev = yearSel.value || 'all';
                const years = [...new Set((AppState.flights || []).map(f => String(f.date || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort((a, b) => b.localeCompare(a));
                yearSel.innerHTML = '<option value="all">全部年份</option>' + years.map(y => `<option value="${y}">${y} 年</option>`).join('');
                yearSel.value = years.includes(prev) ? prev : 'all';
            }
            this._walletFanPage = 0;
            this.syncWalletToolbarButtons();
            this.renderBoardingPassWallet();
            document.getElementById('boardingPassWalletModal').classList.remove('hidden');
            if (document.fonts && document.fonts.ready) {
                document.fonts.ready.then(() => {
                    if (!document.getElementById('boardingPassWalletModal').classList.contains('hidden')) {
                        this._walletRenderCache.clear();
                        this.renderBoardingPassWallet();
                    }
                }).catch(() => {});
            }
        },

        syncWalletToolbarButtons() {
            const curStyle = AppState.bpDefaultStyle || this._boardingPassStyle || 'airline';
            this._boardingPassStyle = curStyle;
            const wName = document.getElementById('walletPassengerNameInput');
            if (wName) wName.value = AppState.bpPassengerName || 'STARPATH TRAVELER';
            const styleBar = document.getElementById('walletGeneratedStyleBar');
            if (styleBar) styleBar.classList.toggle('hidden', this._walletSourceMode === 'uploaded');
            document.querySelectorAll('.wallet-bp-style-btn').forEach(b => {
                const active = b.dataset.walletBpStyle === curStyle;
                b.className = active
                    ? 'wallet-bp-style-btn px-2 py-1 rounded-lg bg-cyan-400/25 text-cyan-100 border border-cyan-300/40 font-semibold transition'
                    : 'wallet-bp-style-btn px-2 py-1 rounded-lg text-slate-300 hover:bg-white/10 transition';
            });
            document.querySelectorAll('.wallet-src-btn').forEach(btn => {
                const active = btn.dataset.walletSource === this._walletSourceMode;
                btn.className = active
                    ? 'wallet-src-btn px-2.5 py-1.5 rounded-xl bg-amber-400/25 text-amber-100 border border-amber-300/45 font-semibold transition'
                    : 'wallet-src-btn px-2.5 py-1.5 rounded-xl glass-subtle text-slate-300 hover:bg-white/10 transition';
            });
            document.querySelectorAll('.wallet-layout-btn').forEach(btn => {
                const active = btn.dataset.walletLayout === this._walletLayoutMode;
                btn.className = active
                    ? 'wallet-layout-btn px-2.5 py-1 rounded-lg bg-cyan-400/25 text-cyan-100 border border-cyan-300/40 font-semibold transition'
                    : 'wallet-layout-btn px-2.5 py-1 rounded-lg text-slate-300 hover:bg-white/10 transition';
            });
        },

        renderBoardingPassWallet() {
            const body = document.getElementById('walletShowcaseBody');
            const sub = document.getElementById('walletModalSubtitle');
            const fanBar = document.getElementById('walletFanDeckBar');
            if (!body) return;

            const yr = document.getElementById('walletYearFilter')?.value || 'all';
            const ordered = AppState.getOrderedFlights().slice().reverse(); // 最新航段优先
            const uploadedTotal = ordered.filter(f => f.boardingPassPhotoId && PhotoStore.get(f.boardingPassPhotoId)).length;

            let list = ordered.filter(f => yr === 'all' || String(f.date || '').slice(0, 4) === yr);
            if (this._walletSourceMode === 'uploaded') {
                list = list.filter(f => f.boardingPassPhotoId && PhotoStore.get(f.boardingPassPhotoId));
            }

            if (sub) {
                const yrText = yr === 'all' ? '全部年份' : `${yr} 年`;
                sub.textContent = `共收录 ${AppState.flights.length} 张登机牌（含 ${uploadedTotal} 张自传实拍） · 当前筛选：${yrText} · 展示 ${list.length} 张`;
            }

            // 仅在「平铺版」且选择了「具体单一年份」（非全部年份）且有票面时，显示一键生成高清长图按钮
            const longBtn = document.getElementById('btnExportWalletYearLongImg');
            const longBtnText = document.getElementById('btnExportWalletYearLongImgText');
            const showLongExport = this._walletLayoutMode === 'grid' && yr !== 'all' && list.length > 0;
            if (longBtn) {
                longBtn.className = (!showLongExport ? 'hidden ' : '') +
                    'px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 hover:brightness-105 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/20 transition active:scale-95';
            }
            if (longBtnText && showLongExport) {
                longBtnText.textContent = `一键生成 ${yr} 高清长图 (${list.length}张)`;
            }

            if (!list.length) {
                fanBar?.classList.add('hidden');
                body.innerHTML = `<div class="py-16 text-center space-y-3 text-slate-400">
                    <i class="fa-solid fa-ticket text-4xl text-amber-300/45"></i>
                    <div class="text-sm font-bold text-slate-200">${AppState.flights.length ? '当前筛选条件下没有登机牌记录' : '还没有任何航班记录可供生成登机牌'}</div>
                    <div class="text-xs text-slate-500">${this._walletSourceMode === 'uploaded' ? '可切换至「优先展示自传」或「全部展示自动生成登机牌」，或在航班详情中上传实拍登机牌' : '切换到「机场模式」添加航班后，即可在此一键展开全部登机牌票夹'}</div>
                </div>`;
                return;
            }

            const resolveTicketVisual = (f) => {
                const realUrl = f.boardingPassPhotoId ? PhotoStore.get(f.boardingPassPhotoId) : '';
                const useReal = (this._walletSourceMode === 'mixed' || this._walletSourceMode === 'uploaded') && Boolean(realUrl);
                const imgUrl = useReal ? realUrl : this.getWalletGeneratedTicketDataUrl(f);
                const from = AppState.getAirportById(f.fromAirportId);
                const to = AppState.getAirportById(f.toAirportId);
                const routeLabel = `${from?.iata || from?.city || 'DEP'} → ${to?.iata || to?.city || 'ARR'}`;
                const airlineName = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber) || f.airline || '';
                const infoText = [f.date || '未填日期', f.flightNumber || '航班', routeLabel, airlineName, f.aircraftModel || '', f.seatNumber ? `座位 ${f.seatNumber}` : ''].filter(Boolean).join(' · ');
                return { useReal, imgUrl, routeLabel, infoText };
            };

            if (this._walletLayoutMode === 'fan') {
                // 折扇堆叠展开版：每把折扇至多 9 片扇叶，弧度优雅不拥挤，支持一键切换扇组或「全部多扇同屏」
                const perFan = 9;
                const totalDecks = Math.ceil(list.length / perFan);
                if (this._walletFanPage >= totalDecks) this._walletFanPage = 0;
                fanBar?.classList.remove('hidden');
                const pager = document.getElementById('walletFanPager');
                if (pager) {
                    if (totalDecks <= 1) {
                        pager.innerHTML = `<span class="text-[11px] text-slate-400">共 ${list.length} 张票根折扇展开</span>`;
                    } else {
                        const btns = [];
                        for (let d = 0; d < totalDecks; d++) {
                            const act = this._walletFanPage === d;
                            btns.push(`<button type="button" data-fan-page="${d}" class="px-2 py-0.5 rounded-lg text-[11px] ${act ? 'bg-amber-400 text-slate-950 font-bold' : 'glass-subtle text-slate-300 hover:bg-white/10'}">第 ${d + 1} 扇</button>`);
                        }
                        btns.push(`<button type="button" data-fan-page="-1" class="px-2.5 py-0.5 rounded-lg text-[11px] ${this._walletFanPage === -1 ? 'bg-amber-400 text-slate-950 font-bold' : 'glass-subtle text-amber-200 hover:bg-white/10'}">全部多扇展开</button>`);
                        pager.innerHTML = btns.join('');
                    }
                }

                const renderSingleFanDeck = (deckItems, deckTitle = '') => {
                    const n = deckItems.length;
                    const maxSpread = Math.min(72, Math.max(16, (n - 1) * 9.2));
                    const cardsHtml = deckItems.map((f, idx) => {
                        const deg = n === 1 ? 0 : (-maxSpread / 2) + (idx / (n - 1)) * maxSpread;
                        const normPos = n === 1 ? 0 : (idx / (n - 1)) * 2 - 1; // -1 .. +1
                        const archLift = Math.round((1 - normPos * normPos) * -28); // 中央扇骨微微拱起
                        const vis = resolveTicketVisual(f);
                        return `<div class="wallet-fan-card" style="--fan-deg:${deg.toFixed(2)}deg; --fan-lift:${archLift}px; z-index:${10 + idx};" data-wallet-flight="${this.escapeHtml(f.id)}" data-wallet-tab="${vis.useReal ? 'uploaded' : 'generated'}" data-fan-info="${this.escapeHtml(vis.infoText)}">
                            <img src="${vis.imgUrl}" alt="${this.escapeHtml(vis.routeLabel)}" class="w-full h-full ${vis.useReal ? 'object-cover bg-slate-950' : 'object-contain'} block select-none pointer-events-none">
                            <span class="absolute top-2 right-2.5 px-2 py-0.5 rounded-full text-[9px] font-semibold ${vis.useReal ? 'bg-emerald-500/85 text-slate-950' : 'bg-black/60 text-amber-200 border border-amber-300/30'} backdrop-blur-sm">${vis.useReal ? '实拍原件' : (f.date || '自动生成')}</span>
                        </div>`;
                    }).join('');
                    return `<div class="space-y-1">
                        ${deckTitle ? `<div class="text-center text-xs font-semibold text-amber-200/90 pt-2">${this.escapeHtml(deckTitle)}</div>` : ''}
                        <div class="wallet-fan-stage">${cardsHtml}</div>
                    </div>`;
                };

                if (this._walletFanPage === -1 && totalDecks > 1) {
                    const sections = [];
                    for (let d = 0; d < totalDecks; d++) {
                        const chunk = list.slice(d * perFan, (d + 1) * perFan);
                        sections.push(renderSingleFanDeck(chunk, `第 ${d + 1} 组折扇（第 ${d * perFan + 1}–${d * perFan + chunk.length} 张）`));
                    }
                    body.innerHTML = `<div class="space-y-4">${sections.join('')}</div>`;
                } else {
                    const start = Math.max(0, this._walletFanPage) * perFan;
                    const chunk = list.slice(start, start + perFan);
                    body.innerHTML = renderSingleFanDeck(chunk);
                }
            } else if (this._walletLayoutMode === 'stack') {
                fanBar?.classList.add('hidden');
                const stackHtml = list.map((f, idx) => {
                    const vis = resolveTicketVisual(f);
                    return `<div class="wallet-stack-item wallet-ticket-card relative mx-auto w-full max-w-3xl" style="z-index:${idx + 1};" data-wallet-flight="${this.escapeHtml(f.id)}" data-wallet-tab="${vis.useReal ? 'uploaded' : 'generated'}">
                        <img src="${vis.imgUrl}" alt="${this.escapeHtml(vis.routeLabel)}" class="w-full h-full ${vis.useReal ? 'object-contain bg-slate-950' : 'object-contain'} block">
                        <span class="absolute bottom-2 right-3 px-2 py-0.5 rounded-full text-[10px] font-semibold ${vis.useReal ? 'bg-emerald-500/85 text-slate-950' : 'bg-black/65 text-cyan-200'}">${vis.useReal ? '📷 实拍登机牌' : '✨ 自动生成'}</span>
                    </div>`;
                }).join('');
                body.innerHTML = `<div class="py-4 px-2 pb-16">${stackHtml}</div>`;
            } else {
                // 平铺画廊版 (Grid)
                fanBar?.classList.add('hidden');
                const gridHtml = list.map(f => {
                    const vis = resolveTicketVisual(f);
                    return `<div class="space-y-1.5 group">
                        <div class="wallet-ticket-card relative w-full group-hover:-translate-y-1" data-wallet-flight="${this.escapeHtml(f.id)}" data-wallet-tab="${vis.useReal ? 'uploaded' : 'generated'}">
                            <img src="${vis.imgUrl}" alt="${this.escapeHtml(vis.routeLabel)}" loading="lazy" class="w-full h-full ${vis.useReal ? 'object-contain bg-slate-950' : 'object-contain'} block">
                            <span class="absolute top-2 right-2.5 px-2 py-0.5 rounded-full text-[9px] font-semibold ${vis.useReal ? 'bg-emerald-500/90 text-slate-950' : 'bg-black/60 text-cyan-200 border border-cyan-400/25'} backdrop-blur-sm">${vis.useReal ? '📷 实拍登机牌' : '✨ 自动生成'}</span>
                        </div>
                        <div class="flex items-center justify-between px-1 text-[11px] text-slate-400">
                            <span class="truncate font-medium text-slate-200">${this.escapeHtml(vis.infoText)}</span>
                        </div>
                    </div>`;
                }).join('');
                body.innerHTML = `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4 p-1">${gridHtml}</div>`;
            }
        },

        _loadImageAsync(dataUrl) {
            return new Promise((resolve) => {
                if (!dataUrl) { resolve(null); return; }
                const cached = this._imgElementCache.get(dataUrl);
                if (cached && cached.complete && cached.naturalWidth > 0) {
                    resolve(cached);
                    return;
                }
                const img = new Image();
                img.onload = () => {
                    this._imgElementCache.set(dataUrl, img);
                    resolve(img);
                };
                img.onerror = () => resolve(null);
                img.src = dataUrl;
            });
        },

        // 平铺版 + 单一年份筛选下：一键合成超清年度登机牌纪念长图 (.png)
        async exportWalletYearLongImage() {
            if (this._exportingWalletLong) return;
            const yr = document.getElementById('walletYearFilter')?.value || 'all';
            if (this._walletLayoutMode !== 'grid' || yr === 'all') {
                this.showToast('请在「平铺版」下选择具体单一年份后再生成年度登机牌长图', 'info');
                return;
            }

            // 按当年飞行时间先后顺序排布（01 -> N），完整串联全年飞行轨迹记忆
            let list = AppState.getOrderedFlights().filter(f => String(f.date || '').slice(0, 4) === yr);
            if (this._walletSourceMode === 'uploaded') {
                list = list.filter(f => f.boardingPassPhotoId && PhotoStore.get(f.boardingPassPhotoId));
            }
            if (!list.length) {
                this.showToast(`${yr} 年暂无符合当前来源筛选的登机牌记录`, 'warning');
                return;
            }

            const btn = document.getElementById('btnExportWalletYearLongImg');
            const txtEl = document.getElementById('btnExportWalletYearLongImgText');
            const origLabel = txtEl ? txtEl.textContent : '一键生成高清长图';
            this._exportingWalletLong = true;
            if (btn) btn.disabled = true;
            if (txtEl) txtEl.textContent = '正在渲染超清长图...';

            try {
                if (document.fonts && document.fonts.ready) {
                    await document.fonts.ready.catch(() => {});
                }

                // 预加载全部涉及的实拍登机牌与拍机背景图，确保合成时 100% 就绪无空白
                const preloadTasks = [];
                for (const f of list) {
                    const realUrl = f.boardingPassPhotoId ? PhotoStore.get(f.boardingPassPhotoId) : '';
                    const useReal = (this._walletSourceMode === 'mixed' || this._walletSourceMode === 'uploaded') && Boolean(realUrl);
                    if (useReal) {
                        preloadTasks.push(this._loadImageAsync(realUrl));
                    } else {
                        const planeUrl = this.findBestAircraftPhotoDataUrl(f);
                        if (planeUrl) preloadTasks.push(this._loadImageAsync(planeUrl));
                    }
                }
                await Promise.all(preloadTasks);

                // 计算年度统计摘要
                let totalKm = 0;
                const airportIds = new Set();
                const airlineSet = new Set();
                for (const f of list) {
                    totalKm += this.computeFlightKm(f);
                    if (f.fromAirportId) airportIds.add(f.fromAirportId);
                    if (f.toAirportId) airportIds.add(f.toAirportId);
                    if (f.stopoverAirportId) airportIds.add(f.stopoverAirportId);
                    const al = this.getAirlineCodeAndName(f).displayName;
                    if (al) airlineSet.add(al);
                }

                // 固定采用「两张并排」双列超清排版（3000px 总宽，单张票面 1388×564 px 清晰锐利，同时内置画布高度上限保护）
                const n = list.length;
                const cols = 2;
                let W = 3000;
                let padSide = 84;
                let colGap = 56;
                let ticketW = Math.floor((W - padSide * 2 - colGap * (cols - 1)) / cols);
                let ticketH = Math.round((ticketW * 826) / 2032);
                let metaBarH = 54;
                let rowGap = 48;
                let headerH = 384;
                let footerH = 140;
                const rows = Math.ceil(n / cols);
                let H = headerH + rows * (metaBarH + ticketH) + Math.max(0, rows - 1) * rowGap + footerH;

                // 安全高度兜底（防止极端高频年份超出浏览器 Canvas 高度上限）
                if (H > 26000) {
                    const shrink = 26000 / H;
                    W = Math.round(W * shrink);
                    padSide = Math.round(padSide * shrink);
                    colGap = Math.round(colGap * shrink);
                    ticketW = Math.floor((W - padSide * 2 - colGap * (cols - 1)) / cols);
                    ticketH = Math.round((ticketW * 826) / 2032);
                    metaBarH = Math.max(32, Math.round(metaBarH * shrink));
                    rowGap = Math.max(24, Math.round(rowGap * shrink));
                    headerH = Math.round(headerH * shrink);
                    footerH = Math.round(footerH * shrink);
                    H = headerH + rows * (metaBarH + ticketH) + Math.max(0, rows - 1) * rowGap + footerH;
                }

                const canvas = document.createElement('canvas');
                canvas.width = W;
                canvas.height = H;
                const ctx = canvas.getContext('2d');
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = 'high';

                // 1. 深空星辉流金背景与防伪细外框
                const bg = ctx.createLinearGradient(0, 0, 0, H);
                bg.addColorStop(0, '#040814');
                bg.addColorStop(0.5, '#0b162d');
                bg.addColorStop(1, '#050a18');
                ctx.fillStyle = bg;
                ctx.fillRect(0, 0, W, H);

                const topGlow = ctx.createRadialGradient(W * 0.5, 160, 40, W * 0.5, 160, W * 0.58);
                topGlow.addColorStop(0, 'rgba(245, 158, 11, 0.16)');
                topGlow.addColorStop(0.55, 'rgba(56, 189, 248, 0.08)');
                topGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ctx.fillStyle = topGlow;
                ctx.fillRect(0, 0, W, Math.min(H, 1080));

                // 柔和繁星微粒
                let starSeed = Number(yr) * 2027 + n * 131;
                const starTotal = Math.min(480, Math.max(140, Math.round(H / 24)));
                for (let i = 0; i < starTotal; i++) {
                    starSeed = (starSeed * 1664525 + 1013904223) >>> 0;
                    const sx = starSeed % W;
                    const sy = (starSeed >>> 9) % H;
                    const sr = 0.8 + ((starSeed >>> 19) % 18) / 10;
                    ctx.fillStyle = `rgba(255,255,255,${0.12 + ((starSeed % 38) / 100)})`;
                    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
                }

                ctx.strokeStyle = 'rgba(251, 191, 36, 0.34)';
                ctx.lineWidth = 2.6;
                ctx.strokeRect(32, 32, W - 64, H - 64);

                // 2. 顶部典藏抬头与年度四维统计铭牌
                const uScale = W / 2160;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'alphabetic';
                ctx.fillStyle = '#fbbf24';
                ctx.font = `bold ${Math.round(22 * uScale)}px monospace`;
                ctx.fillText(`✦ STARPATH AVIATION ARCHIVE  ·  ${yr} BOARDING PASS COLLECTION`, padSide, Math.round(84 * uScale));

                ctx.fillStyle = '#f8fafc';
                ctx.font = `900 ${Math.round(52 * uScale)}px "Noto Sans SC", sans-serif`;
                ctx.fillText(`${yr} 年度登机牌珍藏长卷`, padSide, Math.round(148 * uScale));

                const srcModeLabel = this._walletSourceMode === 'generated'
                    ? '全部自动生成纪念票面 · 两张并排典藏版'
                    : (this._walletSourceMode === 'uploaded' ? '实拍登机牌典藏 · 两张并排版' : '实拍原件与纪念票面典藏 · 两张并排版');
                ctx.textAlign = 'right';
                ctx.fillStyle = '#94a3b8';
                ctx.font = `600 ${Math.round(20 * uScale)}px "Noto Sans SC", sans-serif`;
                ctx.fillText(srcModeLabel, W - padSide, Math.round(144 * uScale));

                // 年度四宫格数据横条
                const statY = Math.round(176 * uScale);
                const statH = Math.round(74 * uScale);
                const statItems = [
                    ['年度收录登机牌', `${n} 张`, '#fbbf24'],
                    ['飞抵起降机场', `${airportIds.size} 座`, '#38bdf8'],
                    ['执飞航空公司', `${airlineSet.size} 家`, '#34d399'],
                    ['年度累计航程', `${Math.round(totalKm).toLocaleString()} km`, '#c084fc']
                ];
                const statGap = Math.round(22 * uScale);
                const statCardW = (W - padSide * 2 - statGap * 3) / 4;
                statItems.forEach(([k, v, col], idx) => {
                    const sx = padSide + idx * (statCardW + statGap);
                    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
                    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
                    ctx.lineWidth = 1.8;
                    ctx.beginPath();
                    ctx.roundRect ? ctx.roundRect(sx, statY, statCardW, statH, 18) : ctx.rect(sx, statY, statCardW, statH);
                    ctx.fill(); ctx.stroke();

                    ctx.textAlign = 'left';
                    ctx.fillStyle = '#94a3b8';
                    ctx.font = `600 ${Math.round(17 * uScale)}px "Noto Sans SC", sans-serif`;
                    ctx.fillText(k, sx + Math.round(22 * uScale), statY + Math.round(29 * uScale));
                    ctx.fillStyle = col;
                    ctx.font = `900 ${Math.round(27 * uScale)}px "Inter", "Noto Sans SC", monospace`;
                    ctx.fillText(v, sx + Math.round(22 * uScale), statY + Math.round(59 * uScale));
                });

                // 3. 逐张超清绘制登机牌（固定两张并排，支持实拍原件高保真内嵌与 2032×826 矢量票面直出）
                const style = AppState.bpDefaultStyle || this._boardingPassStyle || 'airline';
                const passenger = String(AppState.bpPassengerName || document.getElementById('bpPassengerName')?.value || 'STARPATH TRAVELER').trim().toUpperCase();
                const offTicketCanvas = document.createElement('canvas');

                for (let idx = 0; idx < n; idx++) {
                    const f = list[idx];
                    const col = idx % cols;
                    const row = Math.floor(idx / cols);
                    const tx = padSide + col * (ticketW + colGap);
                    const metaY = headerH + row * (metaBarH + ticketH + rowGap);
                    const ty = metaY + metaBarH;

                    const from = AppState.getAirportById(f.fromAirportId);
                    const to = AppState.getAirportById(f.toAirportId);
                    const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                    const routeStr = `${from?.city || ''} ${from?.iata || 'DEP'}${via ? ` → ${via.iata || via.city}(经停)` : ''} → ${to?.city || ''} ${to?.iata || 'ARR'}`.replace(/\s+/g, ' ').trim();
                    const airlineName = this.getAirlineCodeAndName(f).displayName;
                    const realUrl = f.boardingPassPhotoId ? PhotoStore.get(f.boardingPassPhotoId) : '';
                    const useReal = (this._walletSourceMode === 'mixed' || this._walletSourceMode === 'uploaded') && Boolean(realUrl);

                    // 票面顶部序号与航段题注
                    const seqStr = `#${String(idx + 1).padStart(2, '0')}`;
                    const captionLeft = [seqStr, f.date || yr, f.time || '', f.flightNumber || '', routeStr, airlineName, f.aircraftModel || ''].filter(Boolean).join(' · ');
                    ctx.textAlign = 'left';
                    ctx.fillStyle = '#e2e8f0';
                    ctx.font = `bold ${Math.max(15, Math.round(18 * uScale))}px "Inter", "Noto Sans SC", monospace`;
                    ctx.fillText(captionLeft, tx + 6, metaY + Math.round(metaBarH * 0.68), ticketW - Math.round(195 * uScale));

                    ctx.textAlign = 'right';
                    ctx.fillStyle = useReal ? '#34d399' : '#38bdf8';
                    ctx.font = `bold ${Math.max(14, Math.round(15.5 * uScale))}px "Noto Sans SC", sans-serif`;
                    ctx.fillText(useReal ? '● 实拍登机牌原件' : '✦ 纪念电子登机牌', tx + ticketW - 6, metaY + Math.round(metaBarH * 0.68));

                    const radius = Math.max(14, Math.round(22 * (ticketW / 2032)));
                    // 票面立体投影
                    ctx.save();
                    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
                    ctx.shadowBlur = 26;
                    ctx.shadowOffsetY = 10;
                    ctx.fillStyle = '#091224';
                    ctx.beginPath();
                    ctx.roundRect ? ctx.roundRect(tx, ty, ticketW, ticketH, radius) : ctx.rect(tx, ty, ticketW, ticketH);
                    ctx.fill();
                    ctx.restore();

                    if (useReal) {
                        const realImg = this._imgElementCache.get(realUrl);
                        ctx.save();
                        ctx.beginPath();
                        ctx.roundRect ? ctx.roundRect(tx, ty, ticketW, ticketH, radius) : ctx.rect(tx, ty, ticketW, ticketH);
                        ctx.clip();
                        const frameBg = ctx.createRadialGradient(tx + ticketW * 0.5, ty + ticketH * 0.5, 20, tx + ticketW * 0.5, ty + ticketH * 0.5, ticketW * 0.65);
                        frameBg.addColorStop(0, '#13203d');
                        frameBg.addColorStop(1, '#070d1b');
                        ctx.fillStyle = frameBg;
                        ctx.fillRect(tx, ty, ticketW, ticketH);
                        if (realImg && realImg.naturalWidth > 0) {
                            const iw = realImg.naturalWidth, ih = realImg.naturalHeight;
                            const fit = Math.min((ticketW - 20) / iw, (ticketH - 20) / ih);
                            const dw = iw * fit, dh = ih * fit;
                            ctx.drawImage(realImg, tx + (ticketW - dw) / 2, ty + (ticketH - dh) / 2, dw, dh);
                        }
                        ctx.restore();
                        ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
                        ctx.lineWidth = 2;
                        ctx.beginPath();
                        ctx.roundRect ? ctx.roundRect(tx, ty, ticketW, ticketH, radius) : ctx.rect(tx, ty, ticketW, ticketH);
                        ctx.stroke();
                    } else {
                        this.drawBoardingPassToCanvas(offTicketCanvas, f, {
                            scale: ticketW / 2032,
                            frameless: true,
                            style,
                            passenger
                        });
                        ctx.drawImage(offTicketCanvas, tx, ty, ticketW, ticketH);
                        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
                        ctx.lineWidth = 1.4;
                        ctx.beginPath();
                        ctx.roundRect ? ctx.roundRect(tx, ty, ticketW, ticketH, radius) : ctx.rect(tx, ty, ticketW, ticketH);
                        ctx.stroke();
                    }
                }

                // 4. 底部鎏金落款
                ctx.textAlign = 'center';
                ctx.fillStyle = '#fbbf24';
                ctx.font = `bold ${Math.round(22 * uScale)}px "Noto Sans SC", sans-serif`;
                ctx.fillText(`星迹 · 环球旅行足迹图鉴   |   STARPATH WORLD TRAVEL ATLAS   ·   ${yr} 年度票夹珍藏 (${GeoUtils.getLocalDateStr()})`, W / 2, H - Math.round(48 * uScale));

                // 使用 Blob URL 下载，突破大尺寸高清 PNG 长图的 DataURL 长度限制
                const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
                if (!blob) throw new Error('生成长图文件失败');
                const dlUrl = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = dlUrl;
                link.download = `星迹登机牌年度长图_${yr}年_${n}张珍藏_${GeoUtils.getLocalDateStr()}.png`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(() => URL.revokeObjectURL(dlUrl), 8000);
                this.showToast(`✨ ${yr} 年度 ${n} 张登机牌超清纪念长图 (${W}×${H} px) 已生成下载！`, 'success');
            } catch (err) {
                console.error('导出年度登机牌长图异常:', err);
                this.showToast('生成长图失败，请重试', 'warning');
            } finally {
                this._exportingWalletLong = false;
                if (btn) btn.disabled = false;
                if (txtEl) txtEl.textContent = origLabel;
            }
        },
});
