    /* ======================== 3.1 主流民航机型库 ======================== */
    const AIRCRAFT_MODEL_DATABASE = [
        ...[
            ['空客 A220-100','空客 A220 系列'],['空客 A220-300','空客 A220 系列'],
            ['空客 A300-600','空客 A300 系列'],['空客 A310-300','空客 A310 系列'],
            ['空客 A318-100','空客 A320 系列'],['空客 A319-100','空客 A320 系列'],['空客 A320-200','空客 A320 系列'],['空客 A320-200neo','空客 A320 系列'],['空客 A321-200','空客 A320 系列'],['空客 A321-200neo','空客 A320 系列'],
            ['空客 A330-200','空客 A330 系列'],['空客 A330-300','空客 A330 系列'],['空客 A330-800neo','空客 A330 系列'],['空客 A330-900neo','空客 A330 系列'],
            ['空客 A340-300','空客 A340 系列'],['空客 A340-600','空客 A340 系列'],
            ['空客 A350-900','空客 A350 系列'],['空客 A350-1000','空客 A350 系列'],['空客 A380-800','空客 A380 系列']
        ].map(([name,family]) => ({name,family,maker:'空客 Airbus'})),
        ...[
            ['波音 717-200','波音 717 系列'],
            ['波音 737-300','波音 737 系列'],['波音 737-400','波音 737 系列'],['波音 737-500','波音 737 系列'],['波音 737-700','波音 737 系列'],['波音 737-800','波音 737 系列'],['波音 737-900ER','波音 737 系列'],['波音 737 MAX 7','波音 737 系列'],['波音 737 MAX 8','波音 737 系列'],['波音 737 MAX 9','波音 737 系列'],['波音 737 MAX 10','波音 737 系列'],
            ['波音 747-400','波音 747 系列'],['波音 747-8','波音 747 系列'],['波音 757-200','波音 757 系列'],['波音 757-300','波音 757 系列'],
            ['波音 767-300ER','波音 767 系列'],['波音 767-400ER','波音 767 系列'],
            ['波音 777-200','波音 777 系列'],['波音 777-200ER','波音 777 系列'],['波音 777-200LR','波音 777 系列'],['波音 777-300','波音 777 系列'],['波音 777-300ER','波音 777 系列'],['波音 777-8','波音 777 系列'],['波音 777-9','波音 777 系列'],
            ['波音 787-8','波音 787 梦想客机系列'],['波音 787-9','波音 787 梦想客机系列'],['波音 787-10','波音 787 梦想客机系列']
        ].map(([name,family]) => ({name,family,maker:'波音 Boeing'})),
        ...[
            ['巴航工业 E170','巴航工业 E-Jet 系列'],['巴航工业 E175','巴航工业 E-Jet 系列'],['巴航工业 E190','巴航工业 E-Jet 系列'],['巴航工业 E195','巴航工业 E-Jet 系列'],
            ['巴航工业 E190-E2','巴航工业 E2 系列'],['巴航工业 E195-E2','巴航工业 E2 系列'],
            ['庞巴迪 CRJ700','庞巴迪 CRJ 系列'],['庞巴迪 CRJ900','庞巴迪 CRJ 系列'],['庞巴迪 CRJ1000','庞巴迪 CRJ 系列'],
            ['ATR 42-600','ATR 系列'],['ATR 72-600','ATR 系列'],['德哈维兰 Dash 8 Q400','Dash 8 系列'],
            ['中国商飞 ARJ21','中国商飞 ARJ21 系列'],['中国商飞 C919','中国商飞 C919 系列'],['苏霍伊 Superjet 100','Superjet 系列']
        ].map(([name,family]) => ({name,family,maker:'其他制造商'}))
    ];

    /* ======================== 3.2 历史日期感知航司与联盟识别引擎 ======================== */
    // 规则：
    // 1. MU 与 FM 统一归并为「中国东方航空/上海航空」，不做拆分；
    // 2. 结合起飞日期识别历史更名、停运破产、代码易主及联盟进退变迁（如 2017 年 KA=国泰港龙航空，2019 年起 CZ 退盟，2024.9 SK 转盟等）；
    // 3. 无法识别的代码返回 status='unknown'，由 UI 明确提示手动输入。
    const AirlineRecognizer = {
        ICAO_TO_IATA: {
            CES:'MU', CSH:'FM', CCA:'CA', CSN:'CZ', CHH:'HU', CSZ:'ZH', CXA:'MF', CSC:'3U', CDG:'SC',
            DKH:'HO', CQH:'9C', CPA:'CX', HDA:'KA', CRK:'HX', HKE:'UO', GBA:'HB', AMU:'NX', CAL:'CI',
            EVA:'BR', SJX:'JX', TTW:'IT', ANA:'NH', JAL:'JL', APJ:'MM', JJP:'GK', KAL:'KE', AAR:'OZ',
            JJA:'7C', SIA:'SQ', SLK:'MI', TGW:'TR', MAS:'MH', AXM:'AK', THA:'TG', HVN:'VN', VJC:'VJ',
            GIA:'GA', PAL:'PR', UAE:'EK', ETD:'EY', QTR:'QR', SVA:'SV', THY:'TK', AFR:'AF', KLM:'KL',
            DLH:'LH', SWR:'LX', AUA:'OS', BAW:'BA', VIR:'VS', IBE:'IB', AZA:'AZ', ITY:'AZ', FIN:'AY',
            SAS:'SK', LOT:'LO', AFL:'SU', UAL:'UA', DAL:'DL', AAL:'AA', ASA:'AS', ACA:'AC', QFA:'QF',
            ANZ:'NZ', ETH:'ET', MSR:'MS', RAM:'AT'
        },

        // 静态及带联盟加入时间的主流航司字典：[航司名, 联盟, 联盟生效日(可选), 联盟失效日(可选)]
        STATIC_CARRIERS: {
            CA: ['中国国际航空', '星空联盟', '2007-12-12', ''],
            ZH: ['深圳航空', '星空联盟', '2012-11-29', ''],
            MF: ['厦门航空', '天合联盟', '2012-11-21', ''],
            HU: ['海南航空', '', '', ''],
            HO: ['吉祥航空', '', '', ''],
            '9C': ['春秋航空', '', '', ''],
            '3U': ['四川航空', '', '', ''],
            SC: ['山东航空', '', '', ''],
            GS: ['天津航空', '', '', ''],
            '8L': ['祥鹏航空', '', '', ''],
            PN: ['西部航空', '', '', ''],
            UQ: ['乌鲁木齐航空', '', '', ''],
            FU: ['福州航空', '', '', ''],
            GX: ['北部湾航空', '', '', ''],
            CN: ['大新华航空', '', '', ''],
            NS: ['河北航空', '', '', ''],
            KY: ['昆明航空', '', '', ''],
            TV: ['西藏航空', '', '', ''],
            GJ: ['长龙航空', '', '', ''],
            DZ: ['东海航空', '', '', ''],
            QW: ['青岛航空', '', '', ''],
            RY: ['江西航空', '', '', ''],
            GT: ['桂林航空', '', '', ''],
            AQ: ['九元航空', '', '', ''],
            KN: ['中国联合航空', '', '', ''],
            BK: ['奥凯航空', '', '', ''],
            G5: ['华夏航空', '', '', ''],
            DR: ['苏南瑞丽航空', '', '', ''],
            A6: ['湖南航空', '', '', ''],
            JR: ['幸福航空', '', '', ''],
            OQ: ['重庆航空', '', '', ''],
            CX: ['国泰航空', '寰宇一家', '1999-02-01', ''],
            HX: ['香港航空', '', '', ''],
            UO: ['香港快运航空', '', '', ''],
            NX: ['澳门航空', '', '', ''],
            CI: ['中华航空', '天合联盟', '2011-09-28', ''],
            BR: ['长荣航空', '星空联盟', '2013-06-18', ''],
            JX: ['星宇航空', '', '', ''],
            NH: ['全日空航空', '星空联盟', '1999-10-15', ''],
            JL: ['日本航空', '寰宇一家', '2007-04-01', ''],
            MM: ['乐桃航空', '', '', ''],
            GK: ['捷星日本航空', '', '', ''],
            IJ: ['春秋航空日本', '', '', ''],
            BC: ['天马航空', '', '', ''],
            '7G': ['星悦航空', '', '', ''],
            ZG: ['ZIPAIR', '', '', ''],
            KE: ['大韩航空', '天合联盟', '2000-06-22', ''],
            OZ: ['韩亚航空', '星空联盟', '2003-03-01', ''],
            '7C': ['济州航空', '', '', ''],
            LJ: ['真航空', '', '', ''],
            TW: ['德威航空', '', '', ''],
            BX: ['釜山航空', '', '', ''],
            SQ: ['新加坡航空', '星空联盟', '2000-04-01', ''],
            '3K': ['捷星亚洲航空', '', '', ''],
            MH: ['马来西亚航空', '寰宇一家', '2013-02-01', ''],
            AK: ['亚洲航空', '', '', ''],
            D7: ['全亚洲航空 (AirAsia X)', '', '', ''],
            TG: ['泰国国际航空', '星空联盟', '1997-05-14', ''],
            FD: ['泰国亚洲航空', '', '', ''],
            SL: ['泰国狮航', '', '', ''],
            PG: ['曼谷航空', '', '', ''],
            DD: ['皇雀航空', '', '', ''],
            VN: ['越南航空', '天合联盟', '2010-06-10', ''],
            VJ: ['越捷航空', '', '', ''],
            QH: ['越竹航空', '', '', ''],
            GA: ['嘉鲁达印尼航空', '天合联盟', '2014-03-05', ''],
            JT: ['印尼狮航', '', '', ''],
            QZ: ['印尼亚洲航空', '', '', ''],
            PR: ['菲律宾航空', '', '', ''],
            '5J': ['宿务太平洋航空', '', '', ''],
            BI: ['文莱皇家航空', '', '', ''],
            UL: ['斯里兰卡航空', '寰宇一家', '2014-05-01', ''],
            AI: ['印度航空', '星空联盟', '2014-07-11', ''],
            '6E': ['靛蓝航空 (IndiGo)', '', '', ''],
            EK: ['阿联酋航空', '', '', ''],
            EY: ['阿提哈德航空', '', '', ''],
            QR: ['卡塔尔航空', '寰宇一家', '2013-10-30', ''],
            SV: ['沙特阿拉伯航空', '天合联盟', '2012-05-29', ''],
            TK: ['土耳其航空', '星空联盟', '2008-04-01', ''],
            WY: ['阿曼航空', '寰宇一家', '2025-06-30', ''],
            RJ: ['皇家约旦航空', '寰宇一家', '2007-04-01', ''],
            GF: ['海湾航空', '', '', ''],
            KC: ['阿斯塔纳航空', '', '', ''],
            HY: ['乌兹别克斯坦航空', '', '', ''],
            AF: ['法国航空', '天合联盟', '2000-06-22', ''],
            KL: ['荷兰皇家航空', '天合联盟', '2004-09-13', ''],
            LH: ['德国汉莎航空', '星空联盟', '1997-05-14', ''],
            LX: ['瑞士国际航空', '星空联盟', '2006-04-01', ''],
            OS: ['奥地利航空', '星空联盟', '2000-03-26', ''],
            SN: ['布鲁塞尔航空', '星空联盟', '2009-12-09', ''],
            BA: ['英国航空', '寰宇一家', '1999-02-01', ''],
            VS: ['维珍大西洋航空', '天合联盟', '2023-03-02', ''],
            EI: ['爱尔兰航空', '', '', ''],
            IB: ['西班牙国家航空', '寰宇一家', '1999-09-01', ''],
            UX: ['欧罗巴航空', '天合联盟', '2007-09-04', ''],
            VY: ['伏林航空', '', '', ''],
            TP: ['葡萄牙航空', '星空联盟', '2005-03-14', ''],
            FR: ['瑞安航空', '', '', ''],
            U2: ['易捷航空 (easyJet)', '', '', ''],
            W6: ['威兹航空 (Wizz Air)', '', '', ''],
            AY: ['芬兰航空', '寰宇一家', '1999-09-01', ''],
            DY: ['挪威穿梭航空', '', '', ''],
            FI: ['冰岛航空', '', '', ''],
            LO: ['波兰航空', '星空联盟', '2003-10-26', ''],
            A3: ['爱琴海航空', '星空联盟', '2010-06-30', ''],
            RO: ['罗马尼亚航空', '天合联盟', '2010-06-25', ''],
            JU: ['塞尔维亚航空', '', '', ''],
            UA: ['美国联合航空', '星空联盟', '1997-05-14', ''],
            DL: ['达美航空', '天合联盟', '2000-06-22', ''],
            AA: ['美国航空', '寰宇一家', '1999-02-01', ''],
            AS: ['阿拉斯加航空', '寰宇一家', '2021-03-31', ''],
            B6: ['捷蓝航空', '', '', ''],
            WN: ['美国西南航空', '', '', ''],
            HA: ['夏威夷航空', '', '', ''],
            AC: ['加拿大航空', '星空联盟', '1997-05-14', ''],
            WS: ['西捷航空', '', '', ''],
            AM: ['墨西哥航空', '天合联盟', '2000-06-22', ''],
            CM: ['巴拿马航空', '星空联盟', '2012-06-21', ''],
            AV: ['哥伦比亚航空', '星空联盟', '2012-06-21', ''],
            AR: ['阿根廷航空', '天合联盟', '2012-08-29', ''],
            QF: ['澳洲航空', '寰宇一家', '1999-02-01', ''],
            VA: ['维珍澳洲航空', '', '', ''],
            JQ: ['捷星航空', '', '', ''],
            NZ: ['新西兰航空', '星空联盟', '1999-03-28', ''],
            FJ: ['斐济航空', '寰宇一家', '2025-04-01', ''],
            ET: ['埃塞俄比亚航空', '星空联盟', '2011-12-13', ''],
            MS: ['埃及航空', '星空联盟', '2008-07-11', ''],
            SA: ['南非航空', '星空联盟', '2006-04-10', ''],
            KQ: ['肯尼亚航空', '天合联盟', '2007-09-04', ''],
            AT: ['摩洛哥皇家航空', '寰宇一家', '2020-04-01', ''],
            MK: ['毛里求斯航空', '', '', '']
        },

        extractCode(flightNumber) {
            const raw = String(flightNumber || '').trim().toUpperCase().replace(/\s+/g, '');
            if (!raw) return { code: '', hasDigits: false };
            const icaoMatch = raw.match(/^([A-Z]{3})(\d{1,4}[A-Z]?)$/);
            if (icaoMatch && this.ICAO_TO_IATA[icaoMatch[1]]) {
                return { code: this.ICAO_TO_IATA[icaoMatch[1]], hasDigits: true, rawPrefix: icaoMatch[1] };
            }
            const iataMatch = raw.match(/^([A-Z][A-Z0-9]|[0-9][A-Z])-?(\d{1,4}[A-Z]?)$/);
            if (iataMatch) {
                return { code: iataMatch[1], hasDigits: true, rawPrefix: iataMatch[1] };
            }
            const partialMatch = raw.match(/^([A-Z][A-Z0-9]|[0-9][A-Z])$/);
            if (partialMatch) {
                return { code: partialMatch[1], hasDigits: false, rawPrefix: partialMatch[1] };
            }
            return { code: '', hasDigits: /\d/.test(raw), rawPrefix: raw.slice(0, 2) };
        },

        // 统一规范 MU/FM 航司显示名称（不区分东航与上航）
        normalizeAirlineName(airline, flightNumber = '') {
            const name = String(airline || '').trim();
            const { code } = this.extractCode(flightNumber);
            if (code === 'MU' || code === 'FM') return '中国东方航空/上海航空';
            if (/^(中国东方航空|东方航空|东航|上海航空|上航|中国东方航空\s*[\/·]\s*上海航空|china\s*eastern(\s*airlines)?|shanghai\s*airlines)$/i.test(name)) {
                return '中国东方航空/上海航空';
            }
            return name;
        },

        recognize(flightNumber, dateStr = '') {
            const { code, hasDigits, rawPrefix } = this.extractCode(flightNumber);
            if (!code) {
                if (hasDigits && String(flightNumber || '').trim().length >= 3) {
                    return { status: 'unknown', code: rawPrefix || '', airline: '', alliance: '', message: '未能自动识别该航班号所属航司，请在右侧手动输入航空公司名称' };
                }
                return { status: 'idle', code: '', airline: '', alliance: '', message: '' };
            }

            const d = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || '')) ? String(dateStr) : '';

            // 1. MU / FM 统一处理：中国东方航空/上海航空
            if (code === 'MU' || code === 'FM') {
                let alliance = '天合联盟';
                let note = 'MU/FM 统一识别为「中国东方航空/上海航空」';
                if (d) {
                    if (code === 'FM' && d >= '2007-12-12' && d <= '2010-10-31') {
                        alliance = '星空联盟';
                        note += '（按日期匹配：2007.12-2010.10 期间 FM 属星空联盟）';
                    } else if (d >= '2011-06-21') {
                        alliance = '天合联盟';
                        note += ' · 天合联盟';
                    } else {
                        alliance = '';
                        note += '（按日期匹配：2011-06 入盟前）';
                    }
                } else {
                    note += ' · 天合联盟';
                }
                return { status: 'matched', code, airline: '中国东方航空/上海航空', alliance, message: note };
            }

            // 2. 重点历史变迁、更名、破产停运与代码复用航司（严格参照对应日期）
            switch (code) {
                case 'KA': {
                    if (!d) {
                        return { status: 'matched', code, airline: '国泰港龙航空', alliance: '寰宇一家', message: '已预填历史代码 KA「国泰港龙航空」（建议填写起飞日期，可精确区分 2016 前港龙航空或 2020 停运后变更）' };
                    }
                    if (d <= '2016-11-20') {
                        const al = d >= '2007-11-01' ? '寰宇一家' : '';
                        return { status: 'matched', code, airline: '港龙航空', alliance: al, message: `按日期 ${d} 匹配：2016-11-21 品牌重塑前为「港龙航空」${al ? ' · ' + al : ''}` };
                    }
                    if (d <= '2020-10-21') {
                        return { status: 'matched', code, airline: '国泰港龙航空', alliance: '寰宇一家', message: `按日期 ${d} 匹配：2016.11-2020.10 期间 KA 为「国泰港龙航空」 · 寰宇一家` };
                    }
                    return { status: 'unknown', code, airline: '', alliance: '', message: `国泰港龙航空已于 2020-10-21 停运；${d} 的 KA 代码已易主（如吉尔吉斯 Aero Nomad），请手动输入实际航司` };
                }
                case 'CZ': {
                    if (d && d >= '2007-11-15' && d <= '2018-12-31') {
                        return { status: 'matched', code, airline: '中国南方航空', alliance: '天合联盟', message: `按日期 ${d} 匹配：中国南方航空（2007.11-2018.12 期间属天合联盟）` };
                    }
                    return {
                        status: 'matched', code, airline: '中国南方航空', alliance: '',
                        message: d && d >= '2019-01-01' ? '已识别：中国南方航空（按日期匹配：2019 年起已退出天合联盟）' : '已识别：中国南方航空（若为 2007.11-2018.12 航班，填写日期可自动匹配天合联盟）'
                    };
                }
                case 'SK': {
                    const alliance = d ? (d >= '2024-09-01' ? '天合联盟' : (d >= '1997-05-14' ? '星空联盟' : '')) : '天合联盟';
                    return { status: 'matched', code, airline: '北欧航空 (SAS)', alliance, message: d ? `按日期 ${d} 匹配：北欧航空（2024-09 转投天合联盟，此前为星空联盟）` : '已识别：北欧航空 · 天合联盟' };
                }
                case 'AZ': {
                    if (d && d <= '2021-10-14') {
                        return { status: 'matched', code, airline: '意大利航空 (Alitalia)', alliance: d >= '2001-07-27' ? '天合联盟' : '', message: `按日期 ${d} 匹配：原意大利航空 Alitalia（2021-10 停运）` };
                    }
                    const al = (!d || d <= '2025-04-30') ? '天合联盟' : '';
                    return { status: 'matched', code, airline: 'ITA 意大利航空', alliance: al, message: '已识别：ITA 意大利航空' };
                }
                case 'GE': {
                    if (d && d <= '2016-11-22') return { status: 'matched', code, airline: '复兴航空', alliance: '', message: `按日期 ${d} 匹配：台湾复兴航空（2016-11 停运）` };
                    return { status: 'unknown', code, airline: '', alliance: '', message: d ? `台湾复兴航空已于 2016-11 停运，${d} 的 GE 代码请手动输入实际航司` : 'GE 曾为台湾复兴航空（2016-11 停运），请填写日期自动匹配或手动输入' };
                }
                case 'FE': {
                    if (d && d <= '2019-12-13') return { status: 'matched', code, airline: '远东航空', alliance: '', message: `按日期 ${d} 匹配：台湾远东航空（2019-12 停运）` };
                    return { status: 'unknown', code, airline: '', alliance: '', message: d ? `台湾远东航空已于 2019-12 停运，${d} 的 FE 代码请手动输入实际航司` : 'FE 曾为远东航空（2019-12 停运），请填写日期或手动输入航司' };
                }
                case 'IT': {
                    if (d && d <= '2012-10-20') return { status: 'matched', code, airline: '印度翠鸟航空 (Kingfisher)', alliance: '', message: `按日期 ${d} 匹配：原印度翠鸟航空（2012 停运）` };
                    if (d && d > '2012-10-20' && d < '2014-09-26') return { status: 'unknown', code, airline: '', alliance: '', message: '该日期处于 IT 代码空窗期，请手动输入实际航司' };
                    return { status: 'matched', code, airline: '台湾虎航', alliance: '', message: '已识别：台湾虎航' };
                }
                case 'TR': {
                    if (d && d <= '2017-07-24') return { status: 'matched', code, airline: '欣丰虎航 (Tigerair)', alliance: '', message: `按日期 ${d} 匹配：2017-07 与酷航合并前 TR 为「欣丰虎航」` };
                    return { status: 'matched', code, airline: '酷航 (Scoot)', alliance: '', message: '已识别：酷航 (Scoot)' };
                }
                case 'TZ': {
                    if (d && d >= '2012-06-01' && d <= '2017-07-24') return { status: 'matched', code, airline: '酷航 (Scoot)', alliance: '', message: `按日期 ${d} 匹配：2017-07 改用 TR 代码前 TZ 为「酷航」` };
                    if (d && d <= '2008-04-03') return { status: 'matched', code, airline: '美国 ATA 航空', alliance: '', message: `按日期 ${d} 匹配：原美国 ATA 航空` };
                    return { status: 'unknown', code, airline: '', alliance: '', message: 'TZ 原为酷航旧代码（2017-07 停用），请填写历史日期或手动输入航司' };
                }
                case 'MI': {
                    if (!d || d <= '2021-05-06') return { status: 'matched', code, airline: '胜安航空 (SilkAir)', alliance: '', message: d ? `按日期 ${d} 匹配：胜安航空（2021 并入新加坡航空）` : '已预填历史航司：胜安航空 (SilkAir)' };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '胜安航空已于 2021 年并入新加坡航空，请核对航班号或手动输入航司' };
                }
                case 'WE': {
                    if (!d || d <= '2023-12-31') return { status: 'matched', code, airline: '泰国微笑航空', alliance: '', message: '已识别：泰国微笑航空（2023 底并入泰航）' };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '泰国微笑航空已于 2023 底并入泰航，请核对或手动输入航司' };
                }
                case 'OD': {
                    if (d && d <= '2022-04-27') return { status: 'matched', code, airline: '马印航空 (Malindo Air)', alliance: '', message: `按日期 ${d} 匹配：2022-04 更名前为「马印航空」` };
                    return { status: 'matched', code, airline: '峇迪航空 (Batik Air)', alliance: '', message: '已识别：峇迪航空 (Batik Air Malaysia)' };
                }
                case 'JD': {
                    if (d && d <= '2004-03-31') return { status: 'matched', code, airline: '日本佳速航空 (JAS)', alliance: '', message: `按日期 ${d} 匹配：原日本佳速航空（后并入日航）` };
                    return { status: 'matched', code, airline: '首都航空', alliance: '', message: '已识别：北京首都航空' };
                }
                case 'Y8': {
                    if (d && d <= '2017-07-06') return { status: 'matched', code, airline: '扬子江快运', alliance: '', message: `按日期 ${d} 匹配：2017-07 更名前为「扬子江快运」` };
                    return { status: 'matched', code, airline: '金鹏航空', alliance: '', message: '已识别：金鹏航空' };
                }
                case 'EU': {
                    if (d && d <= '2010-01-22') return { status: 'matched', code, airline: '鹰联航空', alliance: '', message: `按日期 ${d} 匹配：2010-01 更名前为「鹰联航空」` };
                    return { status: 'matched', code, airline: '成都航空', alliance: '', message: '已识别：成都航空' };
                }
                case 'WH': {
                    if (d && d <= '2002-10-28') return { status: 'matched', code, airline: '中国西北航空', alliance: '', message: `按日期 ${d} 匹配：原中国西北航空（后并入东航）` };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '原中国西北航空 2002 年已并入东航，当前 WH 代码请手动输入实际航司' };
                }
                case 'CJ': {
                    if (d && d <= '2002-10-28') return { status: 'matched', code, airline: '中国北方航空', alliance: '', message: `按日期 ${d} 匹配：原中国北方航空（后并入南航）` };
                    if (!d || d >= '2007-03-25') return { status: 'matched', code, airline: '英国城市飞行者航空 (BA CityFlyer)', alliance: '寰宇一家', message: '已识别：英国城市飞行者航空 · 寰宇一家' };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '请手动输入该日期对应的承运航司' };
                }
                case 'SZ': {
                    if (d && d <= '2002-10-28') return { status: 'matched', code, airline: '中国西南航空', alliance: '', message: `按日期 ${d} 匹配：原中国西南航空（后并入国航）` };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '未能确定当前日期的 SZ 承运航司，请手动输入' };
                }
                case 'XO': {
                    if (d && d <= '2003-03-01') return { status: 'matched', code, airline: '中国新疆航空', alliance: '', message: `按日期 ${d} 匹配：原中国新疆航空（后并入南航）` };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '未能确定当前日期的 XO 承运航司，请手动输入' };
                }
                case 'AB': {
                    if (d && d <= '2017-10-27') {
                        const al = d >= '2012-03-20' ? '寰宇一家' : '';
                        return { status: 'matched', code, airline: '柏林航空 (Air Berlin)', alliance: al, message: `按日期 ${d} 匹配：原柏林航空（2017-10 破产停运）` };
                    }
                    return { status: 'unknown', code, airline: '', alliance: '', message: '柏林航空已于 2017-10 破产停运，请核对日期或手动输入实际航司' };
                }
                case '9W': {
                    if (d && d <= '2019-04-17') return { status: 'matched', code, airline: '印度捷特航空 (Jet Airways)', alliance: '', message: `按日期 ${d} 匹配：原印度捷特航空（2019 停运）` };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '印度捷特航空已于 2019-04 停运，请填写历史日期或手动输入航司' };
                }
                case 'O8': {
                    if (d && d >= '2006-10-01' && d <= '2008-04-09') return { status: 'matched', code, airline: '甘泉香港航空', alliance: '', message: `按日期 ${d} 匹配：原甘泉香港航空（2008 停运）` };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '未能确定该日期 O8 代码所属航司，请手动输入' };
                }
                case 'HB': {
                    if (!d || d >= '2022-07-01') return { status: 'matched', code, airline: '大湾区航空', alliance: '', message: '已识别：香港大湾区航空' };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '大湾区航空于 2022 年开航，更早日期的 HB 代码请手动输入实际航司' };
                }
                case 'SU': {
                    const al = (!d || (d >= '2006-04-14' && d <= '2022-04-27')) ? (d && d > '2022-04-27' ? '' : '天合联盟') : '';
                    return { status: 'matched', code, airline: '俄罗斯航空 (Aeroflot)', alliance: d && d > '2022-04-27' ? '' : al, message: d && d > '2022-04-27' ? '已识别：俄罗斯航空（2022-04 后暂停天合联盟资格）' : '已识别：俄罗斯航空' };
                }
                case 'S7': {
                    const al = (d && d >= '2010-11-15' && d <= '2022-04-19') ? '寰宇一家' : '';
                    return { status: 'matched', code, airline: '西伯利亚航空 (S7)', alliance: al, message: '已识别：西伯利亚航空 (S7 Airlines)' };
                }
                case 'UN': {
                    if (d && d <= '2015-10-25') return { status: 'matched', code, airline: '俄罗斯全禄航空 (Transaero)', alliance: '', message: `按日期 ${d} 匹配：原俄罗斯全禄航空（2015-10 停运）` };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '原俄罗斯全禄航空已于 2015-10 停运，请核对日期或手动输入航司' };
                }
                case 'OK': {
                    if (!d || d <= '2024-10-26') {
                        const al = (!d || d >= '2001-03-25') ? '天合联盟' : '';
                        return { status: 'matched', code, airline: '捷克航空', alliance: al, message: '已识别：捷克航空' };
                    }
                    return { status: 'matched', code, airline: '捷克航空 (Smartwings运营)', alliance: '', message: '2024-10 后 OK 独立航班号已停用并退出天合联盟，请核对承运方' };
                }
                case 'WW': {
                    if (d && d <= '2019-03-28') return { status: 'matched', code, airline: '冰岛 WOW air', alliance: '', message: `按日期 ${d} 匹配：原冰岛 WOW air（2019-03 破产停运）` };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '原 WOW air 已于 2019-03 停运，请手动输入实际航司' };
                }
                case 'CO': {
                    if (d && d <= '2012-03-03') {
                        const al = d >= '2009-10-27' ? '星空联盟' : (d >= '2004-09-13' ? '天合联盟' : '');
                        return { status: 'matched', code, airline: '美国大陆航空 (Continental)', alliance: al, message: `按日期 ${d} 匹配：原美国大陆航空（2012 并入美联航）` };
                    }
                    return { status: 'unknown', code, airline: '', alliance: '', message: '原美国大陆航空已于 2012-03 并入美联航，当前 CO 代码请手动输入' };
                }
                case 'NW': {
                    if (d && d <= '2010-01-31') return { status: 'matched', code, airline: '美国西北航空 (Northwest)', alliance: d >= '1997-01-01' ? '天合联盟' : '', message: `按日期 ${d} 匹配：原美国西北航空（2010 并入达美）` };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '原美国西北航空已于 2010 年并入达美，请手动输入实际航司' };
                }
                case 'US': {
                    if (d && d <= '2015-10-17') {
                        const al = d >= '2014-03-31' ? '寰宇一家' : (d >= '2004-05-04' ? '星空联盟' : '');
                        return { status: 'matched', code, airline: '全美航空 (US Airways)', alliance: al, message: `按日期 ${d} 匹配：原全美航空（2015 并入美航）` };
                    }
                    return { status: 'unknown', code, airline: '', alliance: '', message: '原全美航空已于 2015-10 并入美国航空，请核对日期或手动输入' };
                }
                case 'VX': {
                    if (d && d <= '2018-04-24') return { status: 'matched', code, airline: '维珍美国航空 (Virgin America)', alliance: '', message: `按日期 ${d} 匹配：原维珍美国航空（2018 并入阿拉斯加航空）` };
                    return { status: 'unknown', code, airline: '', alliance: '', message: '原维珍美国航空已于 2018-04 并入阿拉斯加航空，请手动输入' };
                }
                case 'LA': {
                    const name = (d && d <= '2016-05-04') ? '智利国家航空 (LAN Airlines)' : '拉塔姆航空 (LATAM)';
                    const al = (!d ? '' : (d >= '2000-06-01' && d <= '2020-04-30' ? '寰宇一家' : ''));
                    return { status: 'matched', code, airline: name, alliance: al, message: `已识别：${name}${al ? ' · ' + al : ''}` };
                }
            }

            // 3. 常规静态航司与入盟时间线判定
            const staticItem = this.STATIC_CARRIERS[code];
            if (staticItem) {
                const [name, defaultAlliance, joinDate, leaveDate] = staticItem;
                let alliance = defaultAlliance;
                if (d && defaultAlliance) {
                    if (joinDate && d < joinDate) alliance = '';
                    if (leaveDate && d > leaveDate) alliance = '';
                }
                return {
                    status: 'matched',
                    code,
                    airline: name,
                    alliance,
                    message: `已自动识别：${name}${alliance ? ' · ' + alliance : (defaultAlliance && d ? '（该日期尚未加入' + defaultAlliance + '）' : '')}`
                };
            }

            if (hasDigits) {
                return { status: 'unknown', code, airline: '', alliance: '', message: `未能自动识别代码「${code}」对应的航司（可能为小众或历史变更航司），请在右侧手动输入` };
            }
            return { status: 'idle', code, airline: '', alliance: '', message: '' };
        }
    };
