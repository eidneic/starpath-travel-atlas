Object.assign(UI, {
        // ================= 年度旅行与飞行总结报告 (Annual Wrapped) =================
        getAvailableWrappedYears() {
            const years = new Set();
            for (const c of AppState.getAllCities()) {
                if (!AppState.visited[c.id]) continue;
                for (const v of AppState.getVisitRecords(c.id)) {
                    const y = String(v.date || '').slice(0, 4);
                    if (/^\d{4}$/.test(y)) years.add(y);
                }
            }
            for (const f of AppState.flights || []) {
                const y = String(f.date || '').slice(0, 4);
                if (/^\d{4}$/.test(y)) years.add(y);
            }
            return [...years].sort((a, b) => b.localeCompare(a));
        },

        computeWrappedData(year = 'all') {
            const isAll = year === 'all';
            const home = AppState.getCityById(AppState.homeCityId) || AppState.getCityById('cn_shanghai');
            const baseCoord = home ? [home.lon, home.lat] : [121.4737, 31.2304];

            const visitedCities = [];
            const newlyUnlockedCities = [];
            const countries = new Set();
            const continents = new Set();
            const provSet = new Set();
            let stayDays = 0;
            let longestStayCity = null;
            let farthestPoint = null;
            let cityRouteKm = 0;
            const yearVisitEvents = [];
            const yearPhotos = [];

            for (const c of AppState.getAllCities()) {
                if (!AppState.visited[c.id]) continue;
                const visits = AppState.getVisitRecords(c.id);
                const matching = isAll
                    ? (visits.length ? visits : [{ date: '', days: 0, transport: '' }])
                    : visits.filter(v => String(v.date || '').slice(0, 4) === year);
                if (!matching.length) continue;

                visitedCities.push(c);
                countries.add(c.iso ? String(c.iso).trim().padStart(3, '0') : c.country);
                if (c.continent) continents.add(c.continent);
                if (ProvinceHelper.isChineseTarget(c.iso, c.country)) {
                    const pCode = ProvinceHelper.resolveProvinceCode(c.lon, c.lat, c);
                    if (pCode) provSet.add(pCode);
                }

                // 判断该年是否为首次解锁该城市
                if (!isAll) {
                    const earliest = visits.map(v => v.date || '').filter(Boolean).sort()[0] || '';
                    if (earliest.slice(0, 4) === year) newlyUnlockedCities.push(c);
                } else {
                    newlyUnlockedCities.push(c);
                }

                let cDays = 0;
                matching.forEach(v => {
                    cDays += Number(v.days) || 0;
                    yearVisitEvents.push({ city: c, date: v.date || '' });
                    if (Array.isArray(v.photos)) {
                        for (const p of v.photos) {
                            const url = PhotoStore.get(p.id) || p.dataUrl;
                            if (url) yearPhotos.push({ src: url, city: c.name, date: v.date || '', caption: p.caption || c.name });
                        }
                    }
                });
                stayDays += cDays;
                if (cDays > 0 && (!longestStayCity || cDays > longestStayCity.days)) {
                    longestStayCity = { name: c.name, days: cDays };
                }
                const dist = GeoUtils.distanceKm(baseCoord[0], baseCoord[1], c.lon, c.lat);
                if (dist > 0 && (!farthestPoint || dist > farthestPoint.km)) {
                    farthestPoint = { name: c.name, sub: c.country, km: dist };
                }
            }

            yearVisitEvents.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
            if (yearVisitEvents.length >= 1 && home) {
                let prev = home;
                for (const ev of yearVisitEvents) {
                    cityRouteKm += GeoUtils.distanceKm(prev.lon, prev.lat, ev.city.lon, ev.city.lat);
                    prev = ev.city;
                }
            }

            // 航班年度汇总
            const flights = (AppState.flights || []).filter(f => isAll || String(f.date || '').slice(0, 4) === year);
            let flightKm = 0, flightMinutes = 0;
            const airportIds = new Set();
            const airlineCounts = new Map();
            const modelCounts = new Map();
            const routeCounts = new Map();
            let longestFlight = null;

            for (const f of flights) {
                const a = AppState.getAirportById(f.fromAirportId);
                const b = AppState.getAirportById(f.toAirportId);
                const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                const km = Number(f.mileageKm) > 0
                    ? Number(f.mileageKm)
                    : (a && b ? (via ? GeoUtils.distanceKm(a.lon, a.lat, via.lon, via.lat) + GeoUtils.distanceKm(via.lon, via.lat, b.lon, b.lat) : GeoUtils.distanceKm(a.lon, a.lat, b.lon, b.lat)) : 0);
                flightKm += km;
                const dur = Number(f.duration) > 0 ? Number(f.duration) : (km > 0 ? Math.round((km / 780) * 60 + 25) : 0);
                flightMinutes += dur;

                for (const apt of [a, via, b]) {
                    if (!apt) continue;
                    airportIds.add(apt.id);
                    const rawIso = AIRPORT_COUNTRY_ISO[apt.country] || AIRPORT_COUNTRY_ISO[String(apt.country || '').toLowerCase()] || '';
                    if (rawIso) countries.add(String(rawIso).trim().padStart(3, '0'));
                    else if (apt.country) countries.add(apt.country);
                    const cont = AppState.getAirportContinent(apt);
                    if (cont) continents.add(cont);
                    if (ProvinceHelper.isChineseTarget(rawIso, apt.country)) {
                        const pCode = ProvinceHelper.resolveProvinceCode(apt.lon, apt.lat, apt);
                        if (pCode) provSet.add(pCode);
                    }
                    const dHome = GeoUtils.distanceKm(baseCoord[0], baseCoord[1], apt.lon, apt.lat);
                    if (dHome > 0 && (!farthestPoint || dHome > farthestPoint.km)) {
                        farthestPoint = { name: `${apt.iata || ''} ${apt.city || apt.name}`.trim(), sub: apt.country, km: dHome };
                    }
                }
                const al = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber);
                if (al) airlineCounts.set(al, (airlineCounts.get(al) || 0) + 1);
                if (f.aircraftModel) {
                    const fam = this.getAircraftFamily(f.aircraftModel);
                    modelCounts.set(fam, (modelCounts.get(fam) || 0) + 1);
                }
                if (a && b) {
                    const pairIds = [a.iata || a.city, b.iata || b.city].sort().join(' ↔ ');
                    routeCounts.set(pairIds, (routeCounts.get(pairIds) || 0) + 1);
                    const directLabel = `${a.iata || a.city} → ${b.iata || b.city}`;
                    if (!longestFlight || km > longestFlight.km) longestFlight = { label: directLabel, km: Math.round(km) };
                }
            }

            const heroKm = Math.round(Math.max(flightKm, cityRouteKm));
            const earthCircles = (heroKm / 40075).toFixed(2);
            const cloudHours = Math.round((flightMinutes / 60) * 10) / 10;
            const cloudDaysStr = flightMinutes >= 1440
                ? `${Math.floor(flightMinutes / 1440)} 天 ${Math.floor((flightMinutes % 1440) / 60)} 小时`
                : `${Math.floor(flightMinutes / 60)} 小时 ${flightMinutes % 60} 分`;

            // 自动授予年度探索称号
            let persona = '星河初启漫游家';
            if (continents.size >= 4 || heroKm >= 80000) persona = '寰宇洲际领航官';
            else if (flights.length >= 25 || flightKm >= 40075) persona = '万米云端常旅客';
            else if (countries.size >= 6) persona = '跨国山海收藏家';
            else if (provSet.size >= 12 || visitedCities.length >= 15) persona = '神州风物博物家';
            else if (visitedCities.length >= 5 || flights.length >= 5) persona = '追风逐光旅行者';

            const topRoutes = [...routeCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
            const topAirlines = [...airlineCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
            const topModels = [...modelCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);

            return {
                year,
                yearTitle: isAll ? '全时段典藏总览' : `${year} 年度星迹报告`,
                persona,
                visitedCities,
                newlyUnlockedCities,
                countriesCount: countries.size,
                continentsCount: continents.size,
                provCount: provSet.size,
                stayDays,
                longestStayCity,
                farthestPoint,
                flights,
                flightCount: flights.length,
                airportCount: airportIds.size,
                flightKm: Math.round(flightKm),
                cityRouteKm: Math.round(cityRouteKm),
                heroKm,
                earthCircles,
                flightMinutes,
                cloudHours,
                cloudDaysStr,
                longestFlight,
                topRoutes,
                topAirlines,
                topModels,
                yearPhotos
            };
        },

        openWrappedModal() {
            this.pushSubModalReturn('wrappedModal', 'achievementsModal', true);
            const years = this.getAvailableWrappedYears();
            const sel = document.getElementById('wrappedYearSelect');
            const prev = sel.value;
            sel.innerHTML = `<option value="all">全时段典藏总览</option>` + years.map(y => `<option value="${y}">${y} 年度报告</option>`).join('');
            sel.value = (prev && (prev === 'all' || years.includes(prev))) ? prev : (years[0] || 'all');
            this.renderWrappedReport();
            document.getElementById('wrappedModal').classList.remove('hidden');
        },

        renderWrappedReport() {
            const year = document.getElementById('wrappedYearSelect')?.value || 'all';
            const d = this.computeWrappedData(year);
            const container = document.getElementById('wrappedSummaryCards');
            if (!container) return;

            const topRoutesHtml = d.topRoutes.length
                ? d.topRoutes.map(([k, n], i) => `<div class="flex items-center justify-between text-xs py-1 border-b border-slate-700/35 last:border-0"><span class="text-slate-200">${i + 1}. ${this.escapeHtml(k)}</span><span class="font-mono text-cyan-300">${n} 次</span></div>`).join('')
                : '<div class="text-xs text-slate-500">该时段暂无航班航线记录</div>';
            const topAirlinesHtml = d.topAirlines.length
                ? d.topAirlines.map(([k, n], i) => `<div class="flex items-center justify-between text-xs py-1 border-b border-slate-700/35 last:border-0"><span class="text-slate-200 truncate pr-2">${i + 1}. ${this.escapeHtml(k)}</span><span class="font-mono text-amber-300 shrink-0">${n} 次</span></div>`).join('')
                : '<div class="text-xs text-slate-500">该时段暂无航司记录</div>';
            const cityPills = d.visitedCities.slice(0, 18).map(c => `<span class="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/25 text-amber-200 text-[10px]">${this.escapeHtml(c.name)}</span>`).join('');

            container.innerHTML = `
                <div class="rounded-2xl p-4 bg-gradient-to-br from-violet-600/25 via-slate-900/80 to-amber-500/20 border border-amber-300/30">
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 font-semibold">${this.escapeHtml(d.yearTitle)}</span>
                        <span class="text-[11px] text-violet-200">绕赤道 <b>${d.earthCircles}</b> 圈</span>
                    </div>
                    <div class="mt-2.5 text-xl sm:text-2xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-yellow-100 to-sky-200">「${this.escapeHtml(d.persona)}」</div>
                    <p class="text-xs text-slate-300 mt-1.5 leading-relaxed">
                        累计跨越 <b class="text-amber-300">${d.heroKm.toLocaleString()} km</b>，足迹点亮 <b class="text-amber-300">${d.visitedCities.length}</b> 座城市、涉足 <b class="text-sky-300">${d.countriesCount}</b> 个国家/地区与 <b class="text-emerald-300">${d.provCount}</b> 个中国省级行政区${d.flightCount > 0 ? `，并在云端度过了难忘的 <b class="text-cyan-300">${this.escapeHtml(d.cloudDaysStr)}</b>` : ''}。
                    </p>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    <div class="glass-subtle rounded-2xl p-3"><div class="text-[10px] text-slate-400">到访城市 / 新解锁</div><div class="text-base font-bold text-amber-300 mt-1">${d.visitedCities.length} 城 <span class="text-[11px] text-emerald-300 font-normal">(+${d.newlyUnlockedCities.length})</span></div></div>
                    <div class="glass-subtle rounded-2xl p-3"><div class="text-[10px] text-slate-400">涉足国家/地区与大洲</div><div class="text-base font-bold text-sky-300 mt-1">${d.countriesCount} 个 · ${d.continentsCount} 洲</div></div>
                    <div class="glass-subtle rounded-2xl p-3"><div class="text-[10px] text-slate-400">旅途累计停留</div><div class="text-base font-bold text-pink-300 mt-1">${d.stayDays > 0 ? d.stayDays + ' 天' : '未填天数'}</div></div>
                    <div class="glass-subtle rounded-2xl p-3"><div class="text-[10px] text-slate-400">执飞航段 / 机场</div><div class="text-base font-bold text-cyan-300 mt-1">${d.flightCount} 段 · ${d.airportCount} 场</div></div>
                    <div class="glass-subtle rounded-2xl p-3"><div class="text-[10px] text-slate-400">飞行总里程</div><div class="text-base font-bold text-violet-300 mt-1">${d.flightKm.toLocaleString()} km</div></div>
                    <div class="glass-subtle rounded-2xl p-3"><div class="text-[10px] text-slate-400">最远抵达足迹</div><div class="text-sm font-bold text-emerald-300 mt-1 truncate">${this.escapeHtml(d.farthestPoint ? `${d.farthestPoint.name} (${d.farthestPoint.km.toLocaleString()}km)` : '待解锁')}</div></div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div class="glass-subtle rounded-2xl p-3"><div class="text-xs font-bold text-cyan-200 mb-1.5"><i class="fa-solid fa-plane-up mr-1.5"></i>高频航线 TOP 3</div>${topRoutesHtml}</div>
                    <div class="glass-subtle rounded-2xl p-3"><div class="text-xs font-bold text-amber-200 mb-1.5"><i class="fa-solid fa-medal mr-1.5"></i>主力航司 TOP 3</div>${topAirlinesHtml}</div>
                </div>

                ${cityPills ? `<div class="glass-subtle rounded-2xl p-3"><div class="text-xs font-bold text-slate-200 mb-2"><i class="fa-solid fa-sparkles text-amber-300 mr-1.5"></i>高光足迹点亮名录</div><div class="flex flex-wrap gap-1.5">${cityPills}${d.visitedCities.length > 18 ? `<span class="text-[10px] text-slate-400 self-center">+${d.visitedCities.length - 18} 城</span>` : ''}</div></div>` : ''}
            `;

            this.renderWrappedPosterCanvas(d);
        },

        renderWrappedPosterCanvas(d) {
            const canvas = document.getElementById('wrappedPosterCanvas');
            if (!canvas) return;
            const W = 1080, H = 1920;
            canvas.width = W; canvas.height = H;
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';

            // 深空极光流金渐变背景
            const bg = ctx.createLinearGradient(0, 0, W, H);
            bg.addColorStop(0, '#05091a');
            bg.addColorStop(0.45, '#0d1b3a');
            bg.addColorStop(1, '#070d1f');
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, W, H);

            // 柔和星云光晕
            const neb1 = ctx.createRadialGradient(W * 0.8, 260, 20, W * 0.8, 260, 520);
            neb1.addColorStop(0, 'rgba(139, 92, 246, 0.28)');
            neb1.addColorStop(1, 'rgba(139, 92, 246, 0)');
            ctx.fillStyle = neb1; ctx.fillRect(0, 0, W, H);

            const neb2 = ctx.createRadialGradient(W * 0.2, 1380, 20, W * 0.2, 1380, 540);
            neb2.addColorStop(0, 'rgba(245, 158, 11, 0.22)');
            neb2.addColorStop(1, 'rgba(245, 158, 11, 0)');
            ctx.fillStyle = neb2; ctx.fillRect(0, 0, W, H);

            // 繁星点缀
            let sSeed = 202612;
            for (let i = 0; i < 140; i++) {
                sSeed = (sSeed * 1664525 + 1013904223) >>> 0;
                const sx = sSeed % W;
                const sy = ((sSeed >>> 10) % H);
                const sr = 0.7 + ((sSeed >>> 20) % 18) / 10;
                ctx.fillStyle = `rgba(255,255,255,${0.18 + ((sSeed % 50) / 100)})`;
                ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
            }

            // 外层鎏金细边框
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
            ctx.lineWidth = 2;
            ctx.strokeRect(36, 36, W - 72, H - 72);

            // 顶部标题与年度称号
            ctx.textAlign = 'left';
            ctx.fillStyle = '#fbbf24';
            ctx.font = 'bold 24px monospace';
            ctx.fillText(`✦ STARPATH ANNUAL WRAPPED · ${d.year === 'all' ? 'ALL-TIME' : d.year}`, 76, 108);

            ctx.fillStyle = '#f8fafc';
            ctx.font = '900 58px "Noto Sans SC", sans-serif';
            ctx.fillText(d.yearTitle, 76, 182);

            ctx.fillStyle = '#fde68a';
            ctx.font = 'bold 36px "Noto Sans SC", sans-serif';
            ctx.fillText(`年度称号：「${d.persona}」`, 76, 244);

            // 迷你世界轨迹缩略星图窗 (y = 285..725)
            const mapX = 72, mapY = 286, mapW = W - 144, mapH = 430;
            ctx.save();
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(mapX, mapY, mapW, mapH, 28) : ctx.rect(mapX, mapY, mapW, mapH);
            ctx.fillStyle = 'rgba(8, 17, 38, 0.86)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.clip();

            if (typeof d3 !== 'undefined' && MapEngine.countries && MapEngine.countries.length) {
                const miniProj = d3.geoNaturalEarth1()
                    .rotate([-150, 0])
                    .fitExtent([[mapX + 18, mapY + 18], [mapX + mapW - 18, mapY + mapH - 18]], { type: 'Sphere' });
                const miniPath = d3.geoPath(miniProj, ctx);
                ctx.beginPath();
                miniPath({ type: 'Sphere' });
                ctx.fillStyle = '#09152b';
                ctx.fill();
                for (const feat of MapEngine.countries) {
                    ctx.beginPath();
                    miniPath(feat);
                    ctx.fillStyle = '#17294a';
                    ctx.fill();
                    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
                    ctx.lineWidth = 0.6;
                    ctx.stroke();
                }
                // 绘制年度航线弧
                for (const f of d.flights) {
                    const a = AppState.getAirportById(f.fromAirportId), b = AppState.getAirportById(f.toAirportId);
                    if (!a || !b) continue;
                    ctx.beginPath();
                    miniPath({ type: 'LineString', coordinates: [[a.lon, a.lat], [b.lon, b.lat]] });
                    ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
                    ctx.lineWidth = 2.0;
                    ctx.stroke();
                }
                // 绘制年度城市与机场光点
                for (const c of d.visitedCities) {
                    const pt = miniProj([c.lon, c.lat]);
                    if (!pt) continue;
                    ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
                    ctx.beginPath(); ctx.arc(pt[0], pt[1], 8, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#fde047';
                    ctx.beginPath(); ctx.arc(pt[0], pt[1], 3.5, 0, Math.PI * 2); ctx.fill();
                }
            }
            ctx.restore();

            // 核心 6 宫格高光指标 (y = 755..1145)
            const metrics = [
                ['探索总里程', `${d.heroKm.toLocaleString()} km`, `约绕赤道 ${d.earthCircles} 圈`, '#fbbf24'],
                ['点亮城市目的地', `${d.visitedCities.length} 座`, `新解锁 ${d.newlyUnlockedCities.length} 座城市`, '#fde047'],
                ['涉足国家/地区与大洲', `${d.countriesCount} 个 / ${d.continentsCount} 洲`, `中国省级版图 ${d.provCount}/34`, '#38bdf8'],
                ['民航飞行记录', `${d.flightCount} 段`, `起降 ${d.airportCount} 座机场`, '#22d3ee'],
                ['万米高空时光', d.flightCount ? `${d.cloudHours} 小时` : `${d.stayDays} 天`, d.flightCount ? d.cloudDaysStr : '手账累计停留天数', '#c084fc'],
                ['最远抵达足迹', d.farthestPoint ? d.farthestPoint.name.slice(0, 9) : '待出发', d.farthestPoint ? `距大本营 ${d.farthestPoint.km.toLocaleString()} km` : '下一站远方', '#34d399']
            ];
            const cardW = (W - 144 - 24) / 2, cardH = 122;
            metrics.forEach(([title, big, sub, color], i) => {
                const col = i % 2, row = Math.floor(i / 2);
                const x = 72 + col * (cardW + 24);
                const y = 752 + row * (cardH + 18);
                ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.roundRect ? ctx.roundRect(x, y, cardW, cardH, 22) : ctx.rect(x, y, cardW, cardH);
                ctx.fill(); ctx.stroke();

                ctx.textAlign = 'left';
                ctx.fillStyle = '#94a3b8';
                ctx.font = 'bold 20px "Noto Sans SC", sans-serif';
                ctx.fillText(title, x + 26, y + 36);
                ctx.fillStyle = color;
                ctx.font = '900 38px "Inter", "Noto Sans SC", sans-serif';
                ctx.fillText(big, x + 26, y + 80);
                ctx.fillStyle = '#cbd5e1';
                ctx.font = '17px "Noto Sans SC", sans-serif';
                ctx.fillText(sub, x + 26, y + 108);
            });

            // 年度榜单区 (y = 1190..1530)
            const boxY = 1192, boxH = 310;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.26)';
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(72, boxY, W - 144, boxH, 24) : ctx.rect(72, boxY, W - 144, boxH);
            ctx.fill(); ctx.stroke();

            ctx.fillStyle = '#fde68a';
            ctx.font = 'bold 26px "Noto Sans SC", sans-serif';
            ctx.fillText('✦ 年度航旅记忆高光榜', 104, boxY + 48);

            const highlights = [];
            if (d.topRoutes.length) highlights.push(['年度高频航线', d.topRoutes.map(([k, v]) => `${k} (${v}次)`).join('  ·  ')]);
            if (d.topAirlines.length) highlights.push(['年度主力航司', d.topAirlines.map(([k, v]) => `${k} (${v}次)`).join('  ·  ')]);
            if (d.longestFlight) highlights.push(['最长单程航段', `${d.longestFlight.label} · ${d.longestFlight.km.toLocaleString()} km`]);
            if (d.longestStayCity) highlights.push(['停留最久城市', `${d.longestStayCity.name} · 累计停留 ${d.longestStayCity.days} 天`]);
            if (d.visitedCities.length) highlights.push(['点亮代表城市', d.visitedCities.slice(0, 7).map(c => c.name).join(' · ')]);

            highlights.slice(0, 4).forEach(([k, v], idx) => {
                const hy = boxY + 102 + idx * 54;
                ctx.fillStyle = '#94a3b8';
                ctx.font = 'bold 21px "Noto Sans SC", sans-serif';
                ctx.fillText(k, 104, hy);
                ctx.fillStyle = '#f8fafc';
                ctx.font = 'bold 22px "Noto Sans SC", sans-serif';
                ctx.fillText(String(v).slice(0, 34), 280, hy);
            });

            // 底部已解锁勋章铭牌或精选城市印记 (y = 1535..1790)
            const ach = AchievementEngine.compute();
            ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(72, 1530, W - 144, 235, 24) : ctx.rect(72, 1530, W - 144, 235);
            ctx.fill(); ctx.stroke();

            ctx.fillStyle = '#7dd3fc';
            ctx.font = 'bold 24px "Noto Sans SC", sans-serif';
            ctx.fillText(`🏅 累计已解锁成就勋章 (${ach.unlockedBadges.length} / ${ach.badges.length})`, 104, 1578);
            const badgeNames = ach.unlockedBadges.slice(0, 10).map(b => `★ ${b.title}`);
            ctx.fillStyle = '#e2e8f0';
            ctx.font = '21px "Noto Sans SC", sans-serif';
            ctx.fillText(badgeNames.slice(0, 5).join('   ') || '继续探索世界，点亮更多星迹勋章', 104, 1636);
            if (badgeNames.length > 5) {
                ctx.fillText(badgeNames.slice(5, 10).join('   '), 104, 1686);
            }
            ctx.fillStyle = '#94a3b8';
            ctx.font = '18px "Noto Sans SC", sans-serif';
            ctx.fillText(`统计基准：出发大本营 ${(AppState.getCityById(AppState.homeCityId)?.name) || '上海'} · 生成于 ${GeoUtils.getLocalDateStr()}`, 104, 1736);

            // 页脚落款
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fbbf24';
            ctx.font = 'bold 24px "Noto Sans SC", sans-serif';
            ctx.fillText('星迹 · 环球旅行足迹图鉴   |   STARPATH WORLD TRAVEL ATLAS', W / 2, 1838);
        },

        downloadWrappedPoster() {
            const canvas = document.getElementById('wrappedPosterCanvas');
            const year = document.getElementById('wrappedYearSelect')?.value || 'all';
            if (!canvas) return;
            const a = document.createElement('a');
            a.href = canvas.toDataURL('image/png');
            a.download = `星迹年度报告_${year === 'all' ? '全时段总览' : year}_${GeoUtils.getLocalDateStr()}.png`;
            a.click();
            this.showToast('✨ 9:16 高清年度总结长海报已导出下载！', 'success');
        },

        // ================= 飞行数据深度可视化图表看板 =================
        openFlightChartsModal() {
            this.renderFlightChartsModal();
            document.getElementById('flightChartsModal').classList.remove('hidden');
        },

        renderFlightChartsModal() {
            const flights = AppState.getFilteredFlights();
            const sub = document.getElementById('flightChartsSubtitle');
            const yearLabel = AppState.airportStatsYear === 'all' ? '全部年份' : `${AppState.airportStatsYear} 年`;
            if (sub) sub.textContent = `当前统计范围：${yearLabel} · 共 ${flights.length} 段航班记录`;

            let totalKm = 0, totalMin = 0;
            const byYear = new Map();
            const byMonth = new Array(12).fill(0);
            const haulBuckets = [0, 0, 0, 0]; // <1500, 1500-4000, 4000-8000, >=8000
            const cabinMap = new Map([['经济舱', 0], ['超级经济舱', 0], ['商务舱', 0], ['头等舱', 0], ['未标注', 0]]);
            const slotBuckets = [0, 0, 0, 0]; // 早班05-11, 午后11-17, 晚间17-22, 红眼22-05

            for (const f of flights) {
                const km = this.computeFlightKm(f);
                totalKm += km;
                const dur = Number(f.duration) > 0 ? Number(f.duration) : (km > 0 ? Math.round((km / 780) * 60 + 25) : 0);
                totalMin += dur;

                const yr = String(f.date || '').slice(0, 4);
                if (/^\d{4}$/.test(yr)) {
                    const prev = byYear.get(yr) || { count: 0, km: 0 };
                    prev.count++; prev.km += km;
                    byYear.set(yr, prev);
                }
                const mo = Number(String(f.date || '').slice(5, 7));
                if (mo >= 1 && mo <= 12) byMonth[mo - 1]++;

                if (km >= 8000) haulBuckets[3]++;
                else if (km >= 4000) haulBuckets[2]++;
                else if (km >= 1500) haulBuckets[1]++;
                else haulBuckets[0]++;

                const cab = cabinMap.has(f.cabinClass) ? f.cabinClass : '未标注';
                cabinMap.set(cab, (cabinMap.get(cab) || 0) + 1);

                if (f.time && /^\d{2}:/.test(f.time)) {
                    const hh = Number(f.time.slice(0, 2));
                    if (hh >= 5 && hh < 11) slotBuckets[0]++;
                    else if (hh >= 11 && hh < 17) slotBuckets[1]++;
                    else if (hh >= 17 && hh < 22) slotBuckets[2]++;
                    else slotBuckets[3]++;
                }
            }

            // 估算高空昼夜与民航客均碳足迹（ICAO 经济舱/混合舱约 0.095 kg CO2e / 客公里）
            const cloudDays = (totalMin / 1440).toFixed(1);
            const avgKm = flights.length ? Math.round(totalKm / flights.length) : 0;
            const co2Tons = ((totalKm * 0.095) / 1000).toFixed(2);
            const treesEq = Math.max(0, Math.round((totalKm * 0.095) / 21));

            const ecoEl = document.getElementById('flightCloudEcoCards');
            if (ecoEl) {
                ecoEl.innerHTML = [
                    ['云端累计度过', `${Math.floor(totalMin / 60)}h ${totalMin % 60}m`, `折合 ${cloudDays} 个完整昼夜`, 'text-cyan-300'],
                    ['平均单段航距', `${avgKm.toLocaleString()} km`, `总计 ${Math.round(totalKm).toLocaleString()} km`, 'text-amber-300'],
                    ['估算飞行碳排放', `${co2Tons} t CO₂e`, '按民航客公里均值估算', 'text-emerald-300'],
                    ['等效碳汇林木', `约 ${treesEq} 棵树/年`, `绕地球 ${(totalKm / 40075).toFixed(2)} 圈`, 'text-violet-300']
                ].map(([t, v, s, c]) => `<div class="glass-subtle rounded-2xl p-3"><div class="text-[10px] text-slate-400">${t}</div><div class="text-base font-bold ${c} mt-1">${v}</div><div class="text-[10px] text-slate-500 mt-0.5">${s}</div></div>`).join('');
            }

            // 图表 1：历年飞行趋势（全量年份以便对比，若筛选单年则高亮该年）
            const allYearly = new Map();
            for (const f of AppState.flights || []) {
                const yr = String(f.date || '').slice(0, 4);
                if (!/^\d{4}$/.test(yr)) continue;
                const prev = allYearly.get(yr) || { count: 0, km: 0 };
                prev.count++; prev.km += this.computeFlightKm(f);
                allYearly.set(yr, prev);
            }
            const isLightTheme = Boolean((THEMES[AppState.theme] || THEMES.night).isLight);
            const chartGridStroke = isLightTheme ? 'rgba(120,92,60,0.20)' : 'rgba(148,163,184,0.14)';
            const chartAxisText = isLightTheme ? '#6b4c2e' : '#94a3b8';
            const chartPrimaryText = isLightTheme ? '#3b1d06' : '#f8fafc';
            const chartSecondaryText = isLightTheme ? '#5c4024' : '#cbd5e1';
            const chartBarLabelText = isLightTheme ? '#1e3a8a' : '#e0f2fe';
            const chartKmLabelText = isLightTheme ? '#92400e' : '#fde68a';
            const chartKmLineCol = isLightTheme ? '#b45309' : '#fbbf24';
            const chartEmptyBg = isLightTheme ? 'rgba(120,92,60,0.08)' : 'rgba(15, 23, 42, 0.55)';
            const chartBarTrack = isLightTheme ? 'rgba(120,92,60,0.12)' : 'rgba(15,23,42,0.65)';

            const c1 = document.getElementById('chartYearlyFlightsCanvas');
            if (c1) {
                const W = 760, H = 360; c1.width = W; c1.height = H;
                const ctx = c1.getContext('2d');
                ctx.clearRect(0, 0, W, H);
                const years = [...allYearly.keys()].sort();
                if (!years.length) {
                    ctx.fillStyle = chartAxisText; ctx.font = '20px "Noto Sans SC", sans-serif'; ctx.textAlign = 'center';
                    ctx.fillText('录入带日期的航班后自动生成历年趋势图', W / 2, H / 2);
                } else {
                    const padL = 54, padR = 54, padT = 46, padB = 50;
                    const plotW = W - padL - padR, plotH = H - padT - padB;
                    const maxCnt = Math.max(1, ...[...allYearly.values()].map(v => v.count));
                    const maxKm = Math.max(1000, ...[...allYearly.values()].map(v => v.km));
                    ctx.strokeStyle = chartGridStroke;
                    ctx.lineWidth = 1;
                    for (let g = 0; g <= 4; g++) {
                        const gy = padT + (plotH * g) / 4;
                        ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(W - padR, gy); ctx.stroke();
                    }
                    const stepX = plotW / years.length;
                    const barW = Math.min(52, stepX * 0.48);
                    const linePts = [];
                    years.forEach((yr, idx) => {
                        const d = allYearly.get(yr);
                        const cx = padL + stepX * idx + stepX / 2;
                        const bh = (d.count / maxCnt) * (plotH - 28);
                        const by = padT + plotH - bh;
                        const activeYr = AppState.airportStatsYear === 'all' || AppState.airportStatsYear === yr;
                        const grad = ctx.createLinearGradient(0, by, 0, padT + plotH);
                        grad.addColorStop(0, activeYr ? (isLightTheme ? '#0284c7' : '#38bdf8') : 'rgba(56,189,248,0.35)');
                        grad.addColorStop(1, activeYr ? (isLightTheme ? 'rgba(2,132,199,0.28)' : 'rgba(14,165,233,0.2)') : 'rgba(14,165,233,0.08)');
                        ctx.fillStyle = grad;
                        ctx.fillRect(cx - barW / 2, by, barW, bh);

                        ctx.fillStyle = chartBarLabelText; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center';
                        ctx.fillText(`${d.count}段`, cx, bh >= 28 ? by + 18 : by - 6);
                        ctx.fillStyle = chartAxisText; ctx.font = '16px monospace';
                        ctx.fillText(yr, cx, H - 18);

                        const ly = padT + plotH - (d.km / maxKm) * (plotH - 28);
                        linePts.push([cx, ly, Math.round(d.km / 100) / 10, by]);
                    });
                    // 折线：里程 (千公里)
                    ctx.strokeStyle = chartKmLineCol; ctx.lineWidth = 3;
                    ctx.beginPath();
                    linePts.forEach(([x, y], idx) => { if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
                    ctx.stroke();
                    linePts.forEach(([x, y, kkm, by]) => {
                        ctx.fillStyle = chartKmLineCol;
                        ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = chartKmLabelText; ctx.font = 'bold 13px monospace'; ctx.textAlign = 'center';
                        const labelY = Math.max(20, Math.min(y - 12, by - 12));
                        ctx.fillText(`${kkm}k km`, x, labelY);
                    });
                }
            }

            // 图表 2：12 个月热力格 + 柱状分布
            const c2 = document.getElementById('chartMonthlyHeatCanvas');
            if (c2) {
                const W = 760, H = 360; c2.width = W; c2.height = H;
                const ctx = c2.getContext('2d');
                ctx.clearRect(0, 0, W, H);
                const maxM = Math.max(1, ...byMonth);
                const cols = 6, rows = 2;
                const cellW = (W - 64) / cols, cellH = 112;
                for (let m = 0; m < 12; m++) {
                    const col = m % cols, row = Math.floor(m / cols);
                    const x = 32 + col * cellW + 6, y = 42 + row * (cellH + 22);
                    const val = byMonth[m];
                    const ratio = val / maxM;
                    ctx.fillStyle = val === 0
                        ? chartEmptyBg
                        : (isLightTheme ? `rgba(217, 119, 6, ${(0.16 + ratio * 0.45).toFixed(2)})` : `rgba(245, 158, 11, ${(0.18 + ratio * 0.68).toFixed(2)})`);
                    ctx.strokeStyle = val > 0 ? (isLightTheme ? 'rgba(180, 83, 9, 0.55)' : 'rgba(251, 191, 36, 0.5)') : chartGridStroke;
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.roundRect ? ctx.roundRect(x, y, cellW - 12, cellH, 16) : ctx.rect(x, y, cellW - 12, cellH);
                    ctx.fill(); ctx.stroke();

                    ctx.textAlign = 'center';
                    ctx.fillStyle = chartSecondaryText; ctx.font = 'bold 18px "Noto Sans SC", sans-serif';
                    ctx.fillText(`${m + 1} 月`, x + (cellW - 12) / 2, y + 34);
                    ctx.fillStyle = val > 0 ? (isLightTheme ? '#7c2d12' : '#fef08a') : chartAxisText;
                    ctx.font = '900 30px "Inter", monospace';
                    ctx.fillText(`${val}`, x + (cellW - 12) / 2, y + 76);
                    ctx.font = '13px "Noto Sans SC", sans-serif';
                    ctx.fillText('段航班', x + (cellW - 12) / 2, y + 98);
                }
            }

            // 图表 3：航距结构环形图
            const c3 = document.getElementById('chartHaulStructureCanvas');
            if (c3) {
                const W = 760, H = 360; c3.width = W; c3.height = H;
                const ctx = c3.getContext('2d');
                ctx.clearRect(0, 0, W, H);
                const labels = ['短途 (<1,500 km)', '中短途 (1,500-4,000 km)', '中远程 (4,000-8,000 km)', '超长洲际 (≥8,000 km)'];
                const colors = isLightTheme ? ['#0284c7', '#059669', '#d97706', '#7c3aed'] : ['#38bdf8', '#34d399', '#fbbf24', '#c084fc'];
                const sum = haulBuckets.reduce((s, x) => s + x, 0);
                const cx = 195, cy = H / 2, rOut = 122, rIn = 72;
                if (!sum) {
                    ctx.strokeStyle = chartGridStroke; ctx.lineWidth = 28;
                    ctx.beginPath(); ctx.arc(cx, cy, (rOut + rIn) / 2, 0, Math.PI * 2); ctx.stroke();
                } else {
                    let ang = -Math.PI / 2;
                    haulBuckets.forEach((val, idx) => {
                        if (!val) return;
                        const slice = (val / sum) * Math.PI * 2;
                        ctx.beginPath();
                        ctx.arc(cx, cy, rOut, ang, ang + slice);
                        ctx.arc(cx, cy, rIn, ang + slice, ang, true);
                        ctx.closePath();
                        ctx.fillStyle = colors[idx];
                        ctx.fill();
                        ang += slice;
                    });
                }
                ctx.fillStyle = chartPrimaryText; ctx.font = 'bold 28px monospace'; ctx.textAlign = 'center';
                ctx.fillText(`${sum}`, cx, cy - 4);
                ctx.fillStyle = chartAxisText; ctx.font = '15px "Noto Sans SC", sans-serif';
                ctx.fillText('总航段', cx, cy + 24);

                labels.forEach((lb, idx) => {
                    const ly = 78 + idx * 62;
                    const val = haulBuckets[idx];
                    const pct = sum ? Math.round((val / sum) * 100) : 0;
                    ctx.fillStyle = colors[idx];
                    ctx.beginPath(); ctx.arc(370, ly, 8, 0, Math.PI * 2); ctx.fill();
                    ctx.textAlign = 'left';
                    ctx.fillStyle = chartPrimaryText; ctx.font = 'bold 18px "Noto Sans SC", sans-serif';
                    ctx.fillText(lb, 390, ly + 6);
                    ctx.textAlign = 'right';
                    ctx.fillStyle = colors[idx]; ctx.font = 'bold 19px monospace';
                    ctx.fillText(`${val} 段 (${pct}%)`, W - 36, ly + 6);
                });
            }

            // 图表 4：舱位等级 & 起飞时刻画像
            const c4 = document.getElementById('chartCabinTimeCanvas');
            if (c4) {
                const W = 760, H = 360; c4.width = W; c4.height = H;
                const ctx = c4.getContext('2d');
                ctx.clearRect(0, 0, W, H);
                const rows = [
                    ['经济 / 超经', (cabinMap.get('经济舱') || 0) + (cabinMap.get('超级经济舱') || 0), isLightTheme ? '#0284c7' : '#38bdf8'],
                    ['商务 / 头等舱', (cabinMap.get('商务舱') || 0) + (cabinMap.get('头等舱') || 0), isLightTheme ? '#d97706' : '#fbbf24'],
                    ['早班 (05:00-11:00)', slotBuckets[0], isLightTheme ? '#059669' : '#34d399'],
                    ['日间 (11:00-17:00)', slotBuckets[1], isLightTheme ? '#2563eb' : '#60a5fa'],
                    ['晚间 (17:00-22:00)', slotBuckets[2], isLightTheme ? '#db2777' : '#f472b6'],
                    ['红眼夜航 (22:00-05:00)', slotBuckets[3], isLightTheme ? '#7c3aed' : '#a78bfa']
                ];
                const maxV = Math.max(1, ...rows.map(r => r[1]));
                rows.forEach(([name, val, col], i) => {
                    const y = 38 + i * 52;
                    ctx.textAlign = 'left';
                    ctx.fillStyle = chartSecondaryText; ctx.font = 'bold 17px "Noto Sans SC", sans-serif';
                    ctx.fillText(name, 34, y + 18);
                    const bx = 248, bw = W - bx - 96;
                    ctx.fillStyle = chartBarTrack;
                    ctx.fillRect(bx, y + 2, bw, 22);
                    ctx.fillStyle = col;
                    ctx.fillRect(bx, y + 2, Math.max(val > 0 ? 8 : 0, (val / maxV) * bw), 22);
                    ctx.textAlign = 'right';
                    ctx.fillStyle = chartPrimaryText; ctx.font = 'bold 18px monospace';
                    ctx.fillText(`${val} 次`, W - 30, y + 20);
                });
            }
        },

        // ================= 单次旅程 · 游记时间轴卡片与超清竖版长图工坊 =================
        _tripTimelinePresets: [],
        _exportingTripTimeline: false,

        buildTripTimelinePresets() {
            const presets = [];
            const homeId = AppState.homeCityId || 'cn_shanghai';
            const homeCityObj = AppState.getCityById(homeId);
            const homeCityName = String(homeCityObj?.name || '上海').trim();

            // 0. 优先加载「旅行档案管理系统」中的独立旅行实体（唯一 tripId），并构建已归档足迹索引以彻底去重
            const existingTrips = (AppState.trips || []).slice().sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')));
            const existingTripIds = new Set();
            const existingTripTitles = new Set();
            const existingTripWindows = [];

            for (const trip of existingTrips) {
                if (!trip || !trip.id) continue;
                existingTripIds.add(String(trip.id));
                const normTitle = String(trip.title || '').trim().toLowerCase();
                if (normTitle) existingTripTitles.add(normTitle);
                if (/^\d{4}-\d{2}-\d{2}$/.test(trip.startDate || '') && /^\d{4}-\d{2}-\d{2}$/.test(trip.endDate || '')) {
                    existingTripWindows.push({ start: trip.startDate, end: trip.endDate });
                } else if (/^\d{4}-\d{2}-\d{2}$/.test(trip.startDate || '')) {
                    existingTripWindows.push({ start: trip.startDate, end: trip.startDate });
                }
                const span = trip.startDate ? (trip.endDate && trip.endDate !== trip.startDate ? `${trip.startDate} ~ ${trip.endDate.slice(5)}` : trip.startDate) : '日期灵活';
                presets.push({
                    value: `trip:${trip.id}`,
                    kind: 'trip_entity',
                    tripId: trip.id,
                    tripLabel: trip.title || '',
                    startDate: trip.startDate || '',
                    endDate: trip.endDate || '',
                    defaultTitle: trip.title || '星迹旅程档案',
                    optionText: `🧳 旅行档案 · ${trip.title}（${span}${trip.destination ? ' · ' + trip.destination : ''}）`
                });
            }

            // 判定某条城市到访或航班是否已被「完整旅行档案管理系统」中的现有旅行档案覆盖
            const isRecordCoveredByTripArchive = (rec) => {
                if (!rec || !existingTrips.length) return false;
                if (rec.tripId && existingTripIds.has(String(rec.tripId))) return true;
                const lb = String(rec.tripLabel || '').trim().toLowerCase();
                if (lb && existingTripTitles.has(lb)) return true;
                const d = String(rec.date || '').trim();
                if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
                    for (const w of existingTripWindows) {
                        if (d >= w.start && d <= w.end) return true;
                    }
                }
                return false;
            };

            // 1. 收集尚未归入任何旅行档案的显式 tripLabel（已聚合生成旅行档案的同名标签不再重复列出）
            const byLabel = new Map();
            const touchLabel = (label, dateStr, placeName) => {
                const lb = String(label || '').trim();
                if (!lb || existingTripTitles.has(lb.toLowerCase())) return;
                let rec = byLabel.get(lb);
                if (!rec) {
                    rec = { id: `label:${lb}`, kind: 'label', label: lb, minDate: '', maxDate: '', count: 0, places: [] };
                    byLabel.set(lb, rec);
                }
                rec.count++;
                if (placeName && !rec.places.includes(placeName)) rec.places.push(placeName);
                if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) {
                    if (!rec.minDate || dateStr < rec.minDate) rec.minDate = dateStr;
                    if (!rec.maxDate || dateStr > rec.maxDate) rec.maxDate = dateStr;
                }
            };

            for (const c of AppState.getAllCities()) {
                if (!AppState.visited[c.id]) continue;
                for (const v of AppState.getVisitRecords(c.id)) {
                    if (v?.tripLabel && !isRecordCoveredByTripArchive(v)) touchLabel(v.tripLabel, v.date, c.name);
                }
            }
            for (const f of AppState.flights || []) {
                if (f?.tripLabel && !isRecordCoveredByTripArchive(f)) {
                    const toApt = AppState.getAirportById(f.toAirportId);
                    touchLabel(f.tripLabel, f.date, toApt?.city || toApt?.iata || '');
                }
            }
            const labelList = [...byLabel.values()].sort((a, b) => (b.maxDate || '').localeCompare(a.maxDate || '') || b.count - a.count);
            for (const item of labelList) {
                const span = item.minDate ? (item.minDate === item.maxDate ? item.minDate : `${item.minDate} ~ ${item.maxDate.slice(5)}`) : '未填日期';
                presets.push({
                    value: item.id,
                    kind: 'label',
                    tripLabel: item.label,
                    startDate: item.minDate,
                    endDate: item.maxDate,
                    defaultTitle: item.label,
                    optionText: `🏷️ 行程标签 · ${item.label}（${span} · ${item.count} 项）`
                });
            }

            // 2. 仅对尚未归入旅行档案的零散有日期足迹进行智能聚类（已在旅行档案管理系统聚合的足迹不再重复显示「智能识别旅程」）
            const rawDated = [];
            for (const c of AppState.getAllCities()) {
                if (!AppState.visited[c.id]) continue;
                for (const v of AppState.getVisitRecords(c.id)) {
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(v?.date || '')) continue;
                    if (isRecordCoveredByTripArchive(v)) continue;
                    if (c.id === homeId && !v.notes && !(v.photos && v.photos.length)) continue;
                    rawDated.push({ date: v.date, place: c.name, isHome: c.id === homeId });
                }
            }
            for (const f of AppState.flights || []) {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(f?.date || '')) continue;
                if (isRecordCoveredByTripArchive(f)) continue;
                const toApt = AppState.getAirportById(f.toAirportId);
                const toCity = toApt?.city || toApt?.iata || '';
                rawDated.push({ date: f.date, place: toCity, isHome: Boolean(homeCityName && toCity === homeCityName) });
            }
            rawDated.sort((a, b) => a.date.localeCompare(b.date));

            const clusters = [];
            for (const ev of rawDated) {
                const last = clusters[clusters.length - 1];
                if (!last) {
                    clusters.push({ minDate: ev.date, maxDate: ev.date, count: 1, places: (!ev.isHome && ev.place) ? [ev.place] : [] });
                } else {
                    const gapDays = (new Date(ev.date) - new Date(last.maxDate)) / 86400000;
                    if (gapDays <= 7) {
                        if (ev.date > last.maxDate) last.maxDate = ev.date;
                        last.count++;
                        if (!ev.isHome && ev.place && !last.places.includes(ev.place)) last.places.push(ev.place);
                    } else {
                        clusters.push({ minDate: ev.date, maxDate: ev.date, count: 1, places: (!ev.isHome && ev.place) ? [ev.place] : [] });
                    }
                }
            }
            clusters.reverse(); // 最新行程优先
            clusters.forEach((cl, idx) => {
                if (cl.count < 1) return;
                const destTitle = cl.places.slice(0, 3).join(' · ') || '旅途足迹';
                const span = cl.minDate === cl.maxDate ? cl.minDate : `${cl.minDate} ~ ${cl.maxDate.slice(5)}`;
                presets.push({
                    value: `auto:${idx}:${cl.minDate}:${cl.maxDate}`,
                    kind: 'date_range',
                    tripLabel: '',
                    startDate: cl.minDate,
                    endDate: cl.maxDate,
                    defaultTitle: `${cl.minDate.slice(0, 4)} · ${destTitle}星迹游记`,
                    optionText: `✨ 智能识别旅程 · ${span} · ${destTitle}（${cl.count} 节点）`
                });
            });

            presets.push({
                value: 'custom_range',
                kind: 'custom',
                tripLabel: '',
                startDate: '',
                endDate: '',
                defaultTitle: '星迹 · 旅途时光漫游记',
                optionText: '📅 自定义起止日期区间（自由框选任意时段）'
            });

            this._tripTimelinePresets = presets;
            return presets;
        },

        openTripTimelineModal() {
            const presets = this.buildTripTimelinePresets();
            const sel = document.getElementById('tripTimelinePresetSelect');
            if (sel) {
                sel.innerHTML = presets.map(p => `<option value="${this.escapeHtml(p.value)}">${this.escapeHtml(p.optionText)}</option>`).join('');
                // 若当前侧边栏已激活某个行程筛选，优先自动选中对应行程
                const activeTrip = AppState.dataMode === 'airport' ? AppState.tripFilter : AppState.cityTripFilter;
                const matchActive = activeTrip && activeTrip !== 'all' ? presets.find(p => p.kind === 'label' && p.tripLabel === activeTrip) : null;
                sel.value = matchActive ? matchActive.value : (presets[0]?.value || 'custom_range');
            }
            this.handleTripTimelinePresetChange();
            document.getElementById('tripTimelineModal').classList.remove('hidden');
        },

        handleTripTimelinePresetChange() {
            const val = document.getElementById('tripTimelinePresetSelect')?.value || '';
            const preset = (this._tripTimelinePresets || []).find(p => p.value === val) || this._tripTimelinePresets?.[0];
            const startEl = document.getElementById('tripTimelineStartDate');
            const endEl = document.getElementById('tripTimelineEndDate');
            const titleEl = document.getElementById('tripTimelineCustomTitle');
            if (preset) {
                if (startEl) startEl.value = preset.startDate || '';
                if (endEl) endEl.value = preset.endDate || '';
                if (titleEl) titleEl.value = preset.defaultTitle || '';
            }
            this.renderTripTimelinePreview();
        },

        collectTripTimelineData() {
            const val = document.getElementById('tripTimelinePresetSelect')?.value || '';
            const preset = (this._tripTimelinePresets || []).find(p => p.value === val);
            const startDate = document.getElementById('tripTimelineStartDate')?.value || '';
            const endDate = document.getElementById('tripTimelineEndDate')?.value || '';
            const customTitle = String(document.getElementById('tripTimelineCustomTitle')?.value || '').trim();
            const filterByTripId = preset?.kind === 'trip_entity' ? preset.tripId : '';
            const filterByLabel = preset?.kind === 'label' ? preset.tripLabel : (preset?.kind === 'trip_entity' ? preset.tripLabel : '');
            const homeId = AppState.homeCityId || 'cn_shanghai';

            const inDateWindow = (dStr) => {
                if (!startDate && !endDate) return true;
                if (!dStr) return Boolean(filterByLabel || filterByTripId);
                if (startDate && dStr < startDate) return false;
                if (endDate && dStr > endDate) return false;
                return true;
            };

            const nodes = [];
            const citySet = new Set();
            const regionSet = new Set();
            let flightLegs = 0;
            let totalKm = 0;
            let photoTotal = 0;

            // 1. 收集匹配航班节点
            for (const f of AppState.getOrderedFlights()) {
                if (filterByTripId) {
                    const matchId = f.tripId === filterByTripId;
                    const matchLbl = filterByLabel && String(f.tripLabel || '').trim() === filterByLabel;
                    const matchSpan = (startDate || endDate) && f.date && inDateWindow(f.date);
                    if (!matchId && !matchLbl && !matchSpan) continue;
                } else if (filterByLabel) {
                    if (String(f.tripLabel || '').trim() !== filterByLabel) continue;
                    if ((startDate || endDate) && f.date && !inDateWindow(f.date)) continue;
                } else {
                    if (!f.date || !inDateWindow(f.date)) continue;
                }
                const from = AppState.getAirportById(f.fromAirportId);
                const to = AppState.getAirportById(f.toAirportId);
                const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                const km = this.computeFlightKm(f);
                flightLegs++;
                totalKm += km;
                if (from?.city) citySet.add(from.city);
                if (to?.city) citySet.add(to.city);
                const rkA = AppState.getRegionStatKey('', from?.country || '');
                const rkB = AppState.getRegionStatKey('', to?.country || '');
                if (rkA) regionSet.add(rkA);
                if (rkB) regionSet.add(rkB);

                const photos = [];
                for (const [fKey, cap] of [['aircraftPhotoId', '拍机实拍'], ['flightLogPhotoId', 'Flight Log'], ['boardingPassPhotoId', '实拍登机牌']]) {
                    const pid = f[fKey];
                    const url = pid ? PhotoStore.get(pid) : '';
                    if (url) photos.push({ url, caption: `${f.flightNumber || ''} ${cap}`.trim() });
                }
                photoTotal += photos.length;

                nodes.push({
                    type: 'flight',
                    sortKey: `${f.date || '9999-99-99'} ${f.time || '12:00'} 0`,
                    date: f.date || '',
                    time: f.time || '',
                    flight: f,
                    airline: AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber) || '民航航段',
                    palette: this.getAirlineBrandPalette(f),
                    routeTitle: `${from?.city || ''} ${from?.iata || 'DEP'}${via ? ` → ${via.iata || via.city}(经停)` : ''} → ${to?.city || ''} ${to?.iata || 'ARR'}`.replace(/\s+/g, ' ').trim(),
                    stopPlace: to?.city || to?.name || '',
                    km: Math.round(km),
                    photos
                });
            }

            // 2. 收集匹配城市手账节点（结合同日航班起降智能因果排序：抵达当日城市排在落地航班之后，离港当日出发城排在起飞航班之前）
            const flightsByDate = new Map();
            for (const fn of nodes) {
                if (fn.type !== 'flight' || !fn.date) continue;
                if (!flightsByDate.has(fn.date)) flightsByDate.set(fn.date, []);
                flightsByDate.get(fn.date).push(fn);
            }
            const airportMatchesCity = (apt, cityObj) => {
                if (!apt || !cityObj) return false;
                const matched = this.matchCityForAirport(apt);
                if (matched && matched.id === cityObj.id) return true;
                const cName = String(cityObj.name || '').trim();
                const aCity = String(apt.city || '').trim();
                if (cName && aCity && (aCity === cName || aCity.includes(cName) || cName.includes(aCity))) return true;
                return GeoUtils.distanceKm(apt.lon, apt.lat, cityObj.lon, cityObj.lat) <= 95;
            };

            for (const c of AppState.getAllCities()) {
                if (!AppState.visited[c.id]) continue;
                const visits = AppState.getVisitRecords(c.id);
                for (const v of visits) {
                    if (filterByTripId) {
                        const matchId = v.tripId === filterByTripId;
                        const matchLbl = filterByLabel && String(v.tripLabel || '').trim() === filterByLabel;
                        const matchSpan = (startDate || endDate) && v.date && inDateWindow(v.date);
                        if (!matchId && !matchLbl && !matchSpan) continue;
                    } else if (filterByLabel) {
                        if (String(v.tripLabel || '').trim() !== filterByLabel) continue;
                        if ((startDate || endDate) && v.date && !inDateWindow(v.date)) continue;
                    } else {
                        if (!v.date || !inDateWindow(v.date)) continue;
                        if (c.id === homeId && !v.notes && !(v.photos && v.photos.length)) continue;
                    }
                    citySet.add(c.name);
                    const rk = AppState.getRegionStatKey(c.iso, c.country);
                    if (rk) regionSet.add(rk);

                    const photos = [];
                    for (const p of (v.photos || [])) {
                        const url = p?.id ? PhotoStore.get(p.id) : '';
                        if (url) photos.push({ url, caption: p.caption || c.name });
                    }
                    photoTotal += photos.length;

                    const orderStr = String(Number(v.dayOrder) || 50).padStart(3, '0');
                    let timeSlot = '12:00 5';
                    const sameDayFlights = flightsByDate.get(v.date || '') || [];
                    if (sameDayFlights.length) {
                        const arrivalHit = sameDayFlights.find(fn => airportMatchesCity(AppState.getAirportById(fn.flight.toAirportId), c));
                        const departHit = sameDayFlights.find(fn => airportMatchesCity(AppState.getAirportById(fn.flight.fromAirportId), c));
                        if (arrivalHit) {
                            timeSlot = `${arrivalHit.time || '12:00'} 2`; // 落地该城：排在抵达航班之后
                        } else if (departHit) {
                            timeSlot = `${departHit.time || '12:00'} 0`; // 离开该城：排在起飞航班之前
                        }
                    }

                    nodes.push({
                        type: 'city',
                        sortKey: `${v.date || '9999-99-99'} ${timeSlot} ${orderStr}`,
                        date: v.date || '',
                        city: c,
                        visit: v,
                        isEntry: !AppState.isMainlandChinaCity(c) && v.isEntry === true,
                        transportSpec: TRANSPORT_MODES[v.transport || ''] || TRANSPORT_MODES[''],
                        stopPlace: c.name,
                        photos
                    });
                }
            }

            // 同步微调同日航班 sortKey 阶段码（居中为 '1'，确保离开该城 '0' < 起飞航班 '1' < 落地该城 '2'）
            for (const n of nodes) {
                if (n.type === 'flight') {
                    n.sortKey = `${n.date || '9999-99-99'} ${n.time || '12:00'} 1 000`;
                }
            }

            nodes.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

            // 估算跨度天数与路线串
            const validDates = nodes.map(n => n.date).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
            const minD = validDates[0] || startDate || '';
            const maxD = validDates[validDates.length - 1] || endDate || '';
            let spanDays = nodes.length ? 1 : 0;
            if (minD && maxD) {
                const diff = Math.round((new Date(maxD) - new Date(minD)) / 86400000) + 1;
                if (Number.isFinite(diff) && diff >= 1) spanDays = diff;
            }

            const routeChain = [];
            for (const n of nodes) {
                if (n.type === 'flight') {
                    const fApt = AppState.getAirportById(n.flight.fromAirportId);
                    const fromPlace = fApt?.city || fApt?.iata || '';
                    if (fromPlace && routeChain[routeChain.length - 1] !== fromPlace) routeChain.push(fromPlace);
                }
                if (n.stopPlace && routeChain[routeChain.length - 1] !== n.stopPlace) {
                    routeChain.push(n.stopPlace);
                }
            }

            // 若没有航班里程但有多个城市节点，补充城市间球面参考探索里程
            if (totalKm === 0 && nodes.length >= 2) {
                const coords = nodes.filter(n => n.city).map(n => n.city);
                for (let i = 0; i < coords.length - 1; i++) {
                    totalKm += GeoUtils.distanceKm(coords[i].lon, coords[i].lat, coords[i + 1].lon, coords[i + 1].lat);
                }
            }

            const title = customTitle || preset?.defaultTitle || '星迹 · 环球旅途游记时间轴';
            return {
                title,
                minDate: minD,
                maxDate: maxD,
                spanDays,
                cityCount: citySet.size,
                regionCount: regionSet.size,
                flightLegs,
                totalKm: Math.round(totalKm),
                photoTotal,
                routeChain,
                nodes
            };
        },

        renderTripTimelinePreview() {
            const data = this.collectTripTimelineData();
            const sumBar = document.getElementById('tripTimelineSummaryBar');
            const body = document.getElementById('tripTimelinePreviewBody');
            if (sumBar) {
                const dateText = data.minDate ? (data.minDate === data.maxDate ? data.minDate : `${data.minDate} ~ ${data.maxDate.slice(5)}`) : '--';
                const stats = [
                    ['行程跨度', data.spanDays ? `${data.spanDays} 天 (${dateText})` : '--', 'text-emerald-300'],
                    ['途经城市', `${data.cityCount} 城 · ${data.regionCount} 国/地区`, 'text-amber-300'],
                    ['民航航段', `${data.flightLegs} 段`, 'text-cyan-300'],
                    ['旅途总里程', `${data.totalKm.toLocaleString()} km`, 'text-sky-300'],
                    ['影像定格', `${data.photoTotal} 张`, 'text-pink-300']
                ];
                sumBar.innerHTML = stats.map(([k, v, c]) => `<div class="glass-subtle rounded-2xl px-3 py-2 flex flex-col justify-between"><span class="text-[10px] text-slate-400">${k}</span><span class="font-bold text-xs mt-0.5 truncate ${c}">${this.escapeHtml(v)}</span></div>`).join('');
            }
            if (!body) return;

            if (!data.nodes.length) {
                body.innerHTML = `<div class="py-14 text-center space-y-2 text-slate-400">
                    <i class="fa-solid fa-route text-3xl text-emerald-300/60"></i>
                    <div class="text-sm font-semibold text-slate-200">当前所选区间内暂无带日期的旅行手账或航班记录</div>
                    <div class="text-xs">可切换上方「智能识别旅程 / 行程标签」下拉框，或调整起止日期范围。</div>
                </div>`;
                return;
            }

            const chainHtml = data.routeChain.length
                ? `<div class="rounded-2xl bg-slate-950/50 border border-emerald-400/25 px-4 py-3 mb-2">
                    <div class="text-sm sm:text-base font-extrabold text-amber-200">${this.escapeHtml(data.title)}</div>
                    <div class="text-[11px] text-emerald-300 mt-1 leading-relaxed"><i class="fa-solid fa-compass mr-1.5"></i>动线串联：${data.routeChain.map(p => this.escapeHtml(p)).join('  →  ')}</div>
                </div>`
                : '';

            this._tripTimelinePhotos = [];
            const itemsHtml = data.nodes.map((node, idx) => {
                const photosHtml = node.photos.length
                    ? `<div class="flex flex-wrap gap-2 pt-1.5">${node.photos.map(p => {
                        const pIdx = this._tripTimelinePhotos.length;
                        this._tripTimelinePhotos.push({
                            src: p.url,
                            caption: p.caption || '旅程记忆',
                            meta: [node.date, node.type === 'flight' ? node.routeTitle : (node.city?.name || '')].filter(Boolean).join(' · ')
                        });
                        return `<div data-tl-photo-idx="${pIdx}" class="polaroid-frame cursor-zoom-in w-28 sm:w-32 shrink-0" style="padding:4px 4px 12px 4px;"><img src="${p.url}" alt="${this.escapeHtml(p.caption)}" class="w-full h-20 object-cover rounded-[3px] block"><div class="text-[9px] text-slate-700 text-center truncate mt-1 font-medium">${this.escapeHtml(p.caption)}</div></div>`;
                    }).join('')}</div>`
                    : '';

                if (node.type === 'flight') {
                    const f = node.flight;
                    const tech = [f.flightNumber, node.airline, f.aircraftModel, f.registration ? `机号 ${f.registration}` : '', f.seatNumber ? `座位 ${f.seatNumber}` : '', node.km > 0 ? `${node.km.toLocaleString()} km` : ''].filter(Boolean).join(' · ');
                    return `<div class="relative pl-7 pb-3 border-l-2 border-cyan-400/35 last:border-l-transparent">
                        <span class="absolute -left-[11px] top-1 w-5 h-5 rounded-full bg-cyan-500 text-slate-950 text-[10px] flex items-center justify-center font-bold shadow">✈</span>
                        <div class="rounded-2xl bg-slate-950/45 border border-cyan-400/25 p-3.5 space-y-1.5">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div class="text-xs sm:text-sm font-bold text-cyan-100">${this.escapeHtml(node.routeTitle)}</div>
                                <span class="font-mono text-[11px] text-sky-300">${this.escapeHtml([node.date, node.time].filter(Boolean).join(' '))}</span>
                            </div>
                            <div class="text-[11px] text-slate-300">${this.escapeHtml(tech)}</div>
                            ${f.notes ? `<div class="text-[11px] text-slate-400 leading-relaxed">${this.escapeHtml(f.notes)}</div>` : ''}
                            ${photosHtml}
                        </div>
                    </div>`;
                }

                const c = node.city;
                const v = node.visit;
                const stars = Number(v.rating) > 0 ? '★'.repeat(Math.min(5, Number(v.rating))) : '';
                const badges = [
                    node.transportSpec?.key ? `${node.transportSpec.emoji} ${node.transportSpec.label}` : '',
                    node.isEntry ? '🛂 边检入境' : '',
                    Number(v.days) > 0 ? `停留 ${v.days} 天` : '',
                    ...(v.tags || [])
                ].filter(Boolean);

                return `<div class="relative pl-7 pb-3 border-l-2 border-amber-400/35 last:border-l-transparent">
                    <span class="absolute -left-[11px] top-1 w-5 h-5 rounded-full bg-amber-400 text-slate-950 text-[10px] flex items-center justify-center font-bold shadow">${idx + 1}</span>
                    <div class="rounded-2xl bg-slate-950/45 border border-amber-400/25 p-3.5 space-y-1.5">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="flex items-center gap-2">
                                <span class="text-xs sm:text-sm font-bold text-amber-200">${this.escapeHtml(c.name)}</span>
                                <span class="text-[11px] text-slate-400">${this.escapeHtml(c.country)}</span>
                                ${stars ? `<span class="text-amber-400 text-xs tracking-tight">${stars}</span>` : ''}
                            </div>
                            <span class="font-mono text-[11px] text-amber-300">${this.escapeHtml(node.date || '')}</span>
                        </div>
                        ${badges.length ? `<div class="flex flex-wrap gap-1.5">${badges.map(b => `<span class="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-300/25 text-amber-100 text-[10px]">${this.escapeHtml(b)}</span>`).join('')}</div>` : ''}
                        ${v.notes ? `<div class="text-xs text-slate-200 leading-relaxed whitespace-pre-line pt-0.5">${this.escapeHtml(v.notes)}</div>` : ''}
                        ${photosHtml}
                    </div>
                </div>`;
            }).join('');

            body.innerHTML = `${chainHtml}<div class="pl-2 pt-1">${itemsHtml}</div>`;
        },

        // 一键生成 1440px 超清竖版「单次旅程 · 游记时间轴长图」(.png)
        async exportTripTimelineLongImage() {
            if (this._exportingTripTimeline) return;
            const data = this.collectTripTimelineData();
            if (!data.nodes.length) {
                this.showToast('当前行程没有可导出的时间轴节点', 'warning');
                return;
            }
            const btn = document.getElementById('btnExportTripTimelinePng');
            const txtEl = document.getElementById('btnExportTripTimelinePngText');
            const origText = txtEl ? txtEl.textContent : '导出高清游记长图 (.png)';
            this._exportingTripTimeline = true;
            if (btn) btn.disabled = true;
            if (txtEl) txtEl.textContent = '正在排版渲染超清游记长图...';

            try {
                // 预加载全部涉及照片
                const imgMap = new Map();
                const allUrls = new Set();
                data.nodes.forEach(n => n.photos.forEach(p => allUrls.add(p.url)));
                await Promise.all([...allUrls].map(url => new Promise(resolve => {
                    const im = new Image();
                    im.onload = () => { imgMap.set(url, im); resolve(); };
                    im.onerror = () => resolve();
                    im.src = url;
                })));

                const W = 1440;
                const padX = 76;
                const spineX = 128;
                const cardX = 178;
                const cardW = W - cardX - padX; // 1186 px

                const measureCtx = document.createElement('canvas').getContext('2d');
                const wrapLines = (text, font, maxW) => {
                    if (!text) return [];
                    measureCtx.font = font;
                    const paragraphs = String(text).split(/\r?\n/);
                    const out = [];
                    for (const para of paragraphs) {
                        if (!para.trim()) continue;
                        let line = '';
                        for (const ch of para) {
                            const test = line + ch;
                            if (measureCtx.measureText(test).width > maxW && line.length > 0) {
                                out.push(line);
                                line = ch;
                            } else {
                                line = test;
                            }
                        }
                        if (line) out.push(line);
                    }
                    return out;
                };

                const chainText = data.routeChain.length ? `动线轨迹：${data.routeChain.join('  →  ')}` : '';
                const chainLines = wrapLines(chainText, '600 22px "Noto Sans SC", sans-serif', W - padX * 2 - 48);
                const headerH = 340 + Math.max(0, chainLines.length - 1) * 32;

                // 预先计算每个节点的精确高度
                const layouts = data.nodes.map(node => {
                    const noteText = node.type === 'flight' ? (node.flight.notes || '') : (node.visit.notes || '');
                    const noteLines = wrapLines(noteText, '400 23px "Noto Sans SC", sans-serif', cardW - 64);
                    const hasPhotos = node.photos.length > 0;
                    const photoRowH = hasPhotos ? 268 : 0;
                    const baseH = node.type === 'flight' ? 132 : 146;
                    const noteH = noteLines.length ? (noteLines.length * 34 + 14) : 0;
                    const boxH = baseH + noteH + photoRowH;
                    return { node, noteLines, hasPhotos, boxH };
                });

                const gapY = 28;
                const totalCardsH = layouts.reduce((s, l) => s + l.boxH + gapY, 0);
                const footerH = 128;
                let totalH = headerH + 36 + totalCardsH + footerH;
                let uScale = 1;
                if (totalH > 15500) {
                    uScale = 15500 / totalH;
                }

                const canvas = document.createElement('canvas');
                canvas.width = Math.round(W * uScale);
                canvas.height = Math.round(totalH * uScale);
                const ctx = canvas.getContext('2d');
                ctx.scale(uScale, uScale);
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = 'high';

                // 1. 深空星夜鎏金渐变底图
                const bg = ctx.createLinearGradient(0, 0, 0, totalH);
                bg.addColorStop(0, '#050b1a');
                bg.addColorStop(0.5, '#091428');
                bg.addColorStop(1, '#040916');
                ctx.fillStyle = bg;
                ctx.fillRect(0, 0, W, totalH);

                // 顶部柔和星云光晕与繁星点缀
                const glow = ctx.createRadialGradient(W * 0.5, 160, 20, W * 0.5, 160, 680);
                glow.addColorStop(0, 'rgba(16, 185, 129, 0.16)');
                glow.addColorStop(0.55, 'rgba(56, 189, 248, 0.08)');
                glow.addColorStop(1, 'rgba(5, 11, 26, 0)');
                ctx.fillStyle = glow;
                ctx.fillRect(0, 0, W, 620);

                let sSeed = 20261201;
                ctx.fillStyle = 'rgba(248, 250, 252, 0.42)';
                for (let i = 0; i < 140; i++) {
                    sSeed = (sSeed * 1664525 + 1013904223) >>> 0;
                    const sx = sSeed % W;
                    const sy = ((sSeed >>> 9) % totalH);
                    const sr = 0.6 + ((sSeed >>> 18) % 14) / 10;
                    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
                }

                // 2. 游记卷首信息区
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = '#34d399';
                ctx.font = 'bold 20px "Courier New", monospace';
                ctx.fillText('STARPATH TRAVELOGUE  ·  星迹单次旅程纪实时间轴', padX, 62);

                ctx.fillStyle = '#fef3c7';
                ctx.font = '900 46px "Noto Sans SC", sans-serif';
                ctx.fillText(data.title.slice(0, 28), padX, 118);

                const dateSpanLabel = data.minDate ? (data.minDate === data.maxDate ? data.minDate : `${data.minDate}  至  ${data.maxDate}`) : '星迹珍藏旅程';
                ctx.fillStyle = '#94a3b8';
                ctx.font = '500 22px "Noto Sans SC", monospace';
                ctx.fillText(`📅 ${dateSpanLabel}   ·   共 ${data.nodes.length} 个旅途高光时刻`, padX, 168);

                // 4 格核心数据胶囊
                const metrics = [
                    ['历时天数', `${data.spanDays} 天`, '#34d399'],
                    ['打卡城市 / 地区', `${data.cityCount} 城 · ${data.regionCount} 地`, '#fbbf24'],
                    ['飞行航段', `${data.flightLegs} 段`, '#38bdf8'],
                    ['探索总里程', `${data.totalKm.toLocaleString()} km`, '#c084fc']
                ];
                const mGap = 18;
                const mW = (W - padX * 2 - mGap * 3) / 4;
                metrics.forEach(([k, v, col], idx) => {
                    const mx = padX + idx * (mW + mGap);
                    const my = 204;
                    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
                    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.roundRect ? ctx.roundRect(mx, my, mW, 82, 16) : ctx.rect(mx, my, mW, 82);
                    ctx.fill(); ctx.stroke();
                    ctx.fillStyle = '#94a3b8';
                    ctx.font = '500 18px "Noto Sans SC", sans-serif';
                    ctx.fillText(k, mx + 22, my + 27);
                    ctx.fillStyle = col;
                    ctx.font = 'bold 26px "Noto Sans SC", monospace';
                    ctx.fillText(v, mx + 22, my + 58);
                });

                if (chainLines.length) {
                    ctx.fillStyle = '#a7f3d0';
                    ctx.font = '600 22px "Noto Sans SC", sans-serif';
                    chainLines.forEach((ln, li) => {
                        ctx.fillText(ln, padX + 4, 318 + li * 32);
                    });
                }

                // 3. 贯穿式鎏金星轨时间轴主干线
                const spineStartY = headerH + 28;
                const spineEndY = headerH + 28 + totalCardsH - gapY - 30;
                const spineGrad = ctx.createLinearGradient(0, spineStartY, 0, Math.max(spineStartY + 10, spineEndY));
                spineGrad.addColorStop(0, '#34d399');
                spineGrad.addColorStop(0.5, '#38bdf8');
                spineGrad.addColorStop(1, '#fbbf24');
                ctx.strokeStyle = spineGrad;
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(spineX, spineStartY);
                ctx.lineTo(spineX, Math.max(spineStartY, spineEndY));
                ctx.stroke();

                // 4. 逐节点精细绘制航班卡与城市拍立得手账卡
                let curY = headerH + 24;
                layouts.forEach((item, idx) => {
                    const { node, noteLines, hasPhotos, boxH } = item;
                    const isFlight = node.type === 'flight';
                    const accent = isFlight ? (node.palette?.[1] || '#38bdf8') : '#fbbf24';

                    // 时间轴圆章节点
                    ctx.fillStyle = '#071022';
                    ctx.strokeStyle = accent;
                    ctx.lineWidth = 3.5;
                    ctx.beginPath();
                    ctx.arc(spineX, curY + 42, 20, 0, Math.PI * 2);
                    ctx.fill(); ctx.stroke();

                    ctx.fillStyle = isFlight ? '#7dd3fc' : '#fde68a';
                    ctx.font = 'bold 17px "Noto Sans SC", monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText(isFlight ? '✈' : String(idx + 1), spineX, curY + 43);

                    // 卡片主体背景
                    ctx.textAlign = 'left';
                    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
                    ctx.strokeStyle = isFlight ? 'rgba(56, 189, 248, 0.32)' : 'rgba(251, 191, 36, 0.30)';
                    ctx.lineWidth = 1.8;
                    ctx.beginPath();
                    ctx.roundRect ? ctx.roundRect(cardX, curY, cardW, boxH, 22) : ctx.rect(cardX, curY, cardW, boxH);
                    ctx.fill(); ctx.stroke();

                    // 左侧品牌色/主题色竖向饰条
                    ctx.fillStyle = accent;
                    ctx.beginPath();
                    ctx.roundRect ? ctx.roundRect(cardX, curY + 18, 6, boxH - 36, 3) : ctx.rect(cardX, curY + 18, 6, boxH - 36);
                    ctx.fill();

                    if (isFlight) {
                        const f = node.flight;
                        ctx.fillStyle = '#e0f2fe';
                        ctx.font = 'bold 30px "Noto Sans SC", sans-serif';
                        ctx.fillText(`✈️  ${node.routeTitle}`, cardX + 30, curY + 46);

                        ctx.textAlign = 'right';
                        ctx.fillStyle = '#38bdf8';
                        ctx.font = 'bold 22px monospace';
                        ctx.fillText([node.date, node.time].filter(Boolean).join(' '), cardX + cardW - 30, curY + 46);

                        ctx.textAlign = 'left';
                        const fMeta = [f.flightNumber, node.airline, f.aircraftModel, f.registration ? `注册号 ${f.registration}` : '', f.cabinClass || '', f.seatNumber ? `座位 ${f.seatNumber}` : '', node.km > 0 ? `${node.km.toLocaleString()} km` : ''].filter(Boolean).join('  ·  ');
                        ctx.fillStyle = '#94a3b8';
                        ctx.font = '500 21px "Noto Sans SC", sans-serif';
                        ctx.fillText(fMeta.slice(0, 74), cardX + 32, curY + 92);
                    } else {
                        const c = node.city;
                        const v = node.visit;
                        const stars = Number(v.rating) > 0 ? '  ' + '★'.repeat(Math.min(5, Number(v.rating))) : '';
                        ctx.fillStyle = '#fef3c7';
                        ctx.font = 'bold 31px "Noto Sans SC", sans-serif';
                        ctx.fillText(`📍  ${c.name} · ${c.country}${stars}`, cardX + 30, curY + 46);

                        ctx.textAlign = 'right';
                        ctx.fillStyle = '#fbbf24';
                        ctx.font = 'bold 22px monospace';
                        ctx.fillText(node.date || '', cardX + cardW - 30, curY + 46);

                        ctx.textAlign = 'left';
                        const cMeta = [
                            node.transportSpec?.key ? `${node.transportSpec.emoji} ${node.transportSpec.label}` : '',
                            node.isEntry ? '🛂 边检入境打卡' : '',
                            Number(v.days) > 0 ? `停留 ${v.days} 天` : '',
                            ...(v.tags || [])
                        ].filter(Boolean).join('  ·  ');
                        ctx.fillStyle = '#a7f3d0';
                        ctx.font = '500 20px "Noto Sans SC", sans-serif';
                        ctx.fillText((cMeta || c.continent || '').slice(0, 72), cardX + 32, curY + 92);
                    }

                    let contentY = curY + (isFlight ? 128 : 134);
                    if (noteLines.length) {
                        ctx.fillStyle = '#e2e8f0';
                        ctx.font = '400 23px "Noto Sans SC", sans-serif';
                        noteLines.forEach(ln => {
                            ctx.fillText(ln, cardX + 32, contentY + 12);
                            contentY += 34;
                        });
                        contentY += 10;
                    }

                    // 拍立得白框照片横排绘制（最多取前 3 张并排）
                    if (hasPhotos) {
                        const showPhotos = node.photos.slice(0, 3);
                        const pW = 336, pH = 238, pGap = 24;
                        showPhotos.forEach((ph, pIdx) => {
                            const px = cardX + 32 + pIdx * (pW + pGap);
                            const py = contentY + 6;
                            ctx.save();
                            ctx.fillStyle = '#faf8f5';
                            ctx.shadowColor = 'rgba(0,0,0,0.42)';
                            ctx.shadowBlur = 14;
                            ctx.beginPath();
                            ctx.roundRect ? ctx.roundRect(px, py, pW, pH, 10) : ctx.rect(px, py, pW, pH);
                            ctx.fill();
                            ctx.shadowBlur = 0;

                            const im = imgMap.get(ph.url);
                            if (im && im.naturalWidth > 0) {
                                const ix = px + 10, iy = py + 10, iw = pW - 20, ih = pH - 46;
                                const sc = Math.max(iw / im.naturalWidth, ih / im.naturalHeight);
                                const sw = iw / sc, sh = ih / sc;
                                const sx = (im.naturalWidth - sw) / 2, sy = (im.naturalHeight - sh) / 2;
                                ctx.save();
                                ctx.beginPath();
                                ctx.rect(ix, iy, iw, ih);
                                ctx.clip();
                                ctx.drawImage(im, sx, sy, sw, sh, ix, iy, iw, ih);
                                ctx.restore();
                            }
                            ctx.fillStyle = '#334155';
                            ctx.font = '600 16px "Noto Sans SC", sans-serif';
                            ctx.textAlign = 'center';
                            ctx.fillText(String(ph.caption || '').slice(0, 18), px + pW / 2, py + pH - 18);
                            ctx.restore();
                        });
                    }

                    curY += boxH + gapY;
                });

                // 5. 底部星迹纪念铭牌落款
                ctx.textAlign = 'center';
                ctx.fillStyle = '#fbbf24';
                ctx.font = 'bold 21px "Noto Sans SC", sans-serif';
                ctx.fillText(`✦  星迹 · 环球旅行足迹图鉴  |  STARPATH WORLD TRAVELOGUE  ·  生成于 ${GeoUtils.getLocalDateStr()}  ✦`, W / 2, totalH - 52);

                const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
                if (!blob) throw new Error('生成长图失败');
                const dlUrl = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = dlUrl;
                const safeName = data.title.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 24) || '单次旅程游记';
                a.download = `星迹旅程游记时间轴_${safeName}_${GeoUtils.getLocalDateStr()}.png`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(dlUrl), 8000);
                this.showToast(`📜 超清旅程游记时间轴长图 (${canvas.width}×${canvas.height} px) 已生成下载！`, 'success');
            } catch (err) {
                console.error('导出旅程游记时间轴长图异常:', err);
                this.showToast('生成游记长图失败，请重试', 'warning');
            } finally {
                this._exportingTripTimeline = false;
                if (btn) btn.disabled = false;
                if (txtEl) txtEl.textContent = origText;
            }
        },

        // ================= 年度旅行活跃热力年历（GitHub 贡献图风格 53×7 矩阵） =================
        _heatmapDayMap: new Map(),
        _heatmapSelectedDate: '',

        openActivityHeatmapModal() {
            const modal = document.getElementById('activityHeatmapModal');
            const sel = document.getElementById('activityHeatmapYearSelect');
            if (!modal || !sel) return;
            const years = new Set();
            for (const cid of Object.keys(AppState.visited || {})) {
                for (const v of AppState.getVisitRecords(cid)) {
                    const y = String(v.date || '').slice(0, 4);
                    if (/^\d{4}$/.test(y)) years.add(y);
                }
            }
            for (const f of (AppState.flights || [])) {
                const y = String(f.date || '').slice(0, 4);
                if (/^\d{4}$/.test(y)) years.add(y);
            }
            const curYear = String(new Date().getFullYear());
            if (!years.size) years.add(curYear);
            const sortedYears = [...years].sort((a, b) => b.localeCompare(a));
            const prevVal = sel.value;
            sel.innerHTML = sortedYears.map(y => `<option value="${y}">${y} 年</option>`).join('');
            sel.value = sortedYears.includes(prevVal) ? prevVal : sortedYears[0];
            this._heatmapSelectedDate = '';
            this.renderActivityHeatmap();
            modal.classList.remove('hidden');
        },

        renderActivityHeatmap() {
            const sel = document.getElementById('activityHeatmapYearSelect');
            const statsEl = document.getElementById('activityHeatmapStats');
            const wrapEl = document.getElementById('activityHeatmapMatrixWrap');
            const titleEl = document.getElementById('activityHeatmapGridTitle');
            const detailEl = document.getElementById('activityHeatmapDayDetail');
            if (!sel || !wrapEl) return;
            const year = Number(sel.value) || new Date().getFullYear();
            const dayMap = new Map();
            const ensureDay = (dateStr) => {
                let d = dayMap.get(dateStr);
                if (!d) {
                    d = { date: dateStr, cities: [], flights: [], hasCrossBorder: false, hasDomestic: false, hasFlight: false };
                    dayMap.set(dateStr, d);
                }
                return d;
            };
            const addDaysStr = (baseYmd, offset) => {
                const [yy, mm, dd] = baseYmd.split('-').map(Number);
                const dt = new Date(yy, mm - 1, dd + offset);
                return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
            };
            const homeId = AppState.homeCityId || 'cn_shanghai';
            for (const city of AppState.getAllCities()) {
                if (!AppState.visited[city.id]) continue;
                const isCross = !AppState.isMainlandChinaCity(city);
                for (const v of AppState.getVisitRecords(city.id)) {
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date || '')) continue;
                    const stayDays = Math.min(30, Math.max(1, Math.round(Number(v.days) || 1)));
                    for (let offset = 0; offset < stayDays; offset++) {
                        const dStr = addDaysStr(v.date, offset);
                        if (!dStr.startsWith(`${year}-`)) continue;
                        // 大本营城市仅在有显式记录首日计入，避免日常居住覆盖
                        if (city.id === homeId && offset > 0) continue;
                        const entry = ensureDay(dStr);
                        if (!entry.cities.some(x => x.city.id === city.id)) {
                            entry.cities.push({ city, visit: v, isArrival: offset === 0 });
                        }
                        if (isCross) entry.hasCrossBorder = true;
                        else entry.hasDomestic = true;
                    }
                }
            }
            for (const f of (AppState.flights || [])) {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date || '') || !f.date.startsWith(`${year}-`)) continue;
                const entry = ensureDay(f.date);
                entry.flights.push(f);
                entry.hasFlight = true;
                const a = AppState.getAirportById(f.fromAirportId);
                const b = AppState.getAirportById(f.toAirportId);
                const isCrossFlight = (a && a.country && a.country !== '中国') || (b && b.country && b.country !== '中国');
                if (isCrossFlight) entry.hasCrossBorder = true;
            }
            this._heatmapDayMap = dayMap;

            // 汇总全年活跃统计
            const monthCounts = new Array(12).fill(0);
            let activeDays = 0, flightDays = 0, crossDays = 0, maxStreak = 0, curStreak = 0;
            const startDate = new Date(year, 0, 1);
            const endDate = new Date(year, 11, 31);
            for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
                const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                const info = dayMap.get(ymd);
                if (info) {
                    activeDays++;
                    monthCounts[d.getMonth()]++;
                    if (info.hasFlight) flightDays++;
                    if (info.hasCrossBorder) crossDays++;
                    curStreak++;
                    if (curStreak > maxStreak) maxStreak = curStreak;
                } else {
                    curStreak = 0;
                }
            }
            let peakMonthIdx = -1, peakMonthVal = 0;
            monthCounts.forEach((v, idx) => { if (v > peakMonthVal) { peakMonthVal = v; peakMonthIdx = idx; } });
            const peakText = peakMonthIdx >= 0 ? `${peakMonthIdx + 1} 月 (${peakMonthVal}天)` : '暂无记录';
            if (titleEl) titleEl.textContent = `${year} 年 53 周旅行活跃矩阵 · 共 ${activeDays} 天在路上`;
            if (statsEl) {
                const kpis = [
                    ['在路上天数', `${activeDays} 天`, 'text-amber-300'],
                    ['最长连续旅途', `${maxStreak} 天`, 'text-sky-300'],
                    ['万米飞行日', `${flightDays} 天`, 'text-cyan-300'],
                    ['跨境探索日', `${crossDays} 天`, 'text-emerald-300'],
                    ['最活跃月份', peakText, 'text-violet-300']
                ];
                statsEl.innerHTML = kpis.map(([k, v, cls]) => `<div class="glass-subtle rounded-2xl px-3 py-2.5"><div class="text-[10px] text-slate-400">${k}</div><div class="text-sm sm:text-base font-bold ${cls} mt-0.5 truncate">${this.escapeHtml(v)}</div></div>`).join('');
            }

            // 构建 53 列 × 7 行（周一至周日）热力矩阵
            const jan1Dow = (startDate.getDay() + 6) % 7; // 0=周一 .. 6=周日
            const gridStart = new Date(year, 0, 1 - jan1Dow);
            const totalWeeks = 53;
            const monthHeaders = [];
            let lastMonthShown = -1;
            const colsHtml = [];
            let firstActiveDate = '';
            for (let w = 0; w < totalWeeks; w++) {
                const cells = [];
                let colMonthLabel = '';
                for (let r = 0; r < 7; r++) {
                    const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + w * 7 + r);
                    const inYear = dt.getFullYear() === year;
                    const ymd = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
                    if (inYear && dt.getDate() <= 7 && dt.getMonth() !== lastMonthShown && r === 0) {
                        colMonthLabel = `${dt.getMonth() + 1}月`;
                        lastMonthShown = dt.getMonth();
                    } else if (inYear && w === 0 && dt.getDate() === 1 && lastMonthShown !== 0) {
                        colMonthLabel = '1月';
                        lastMonthShown = 0;
                    }
                    if (!inYear) {
                        cells.push(`<div class="w-3 h-3 rounded-[3px] opacity-0 pointer-events-none"></div>`);
                        continue;
                    }
                    const info = dayMap.get(ymd);
                    if (info && !firstActiveDate) firstActiveDate = ymd;
                    let bgStyle = 'background:rgba(100,116,139,0.22);border:1px solid rgba(148,163,184,0.14);';
                    let tip = `${ymd} · 居家`;
                    if (info) {
                        if (info.hasCrossBorder && info.hasFlight) {
                            bgStyle = 'background:linear-gradient(135deg,#fbbf24,#22d3ee);box-shadow:0 0 6px rgba(34,211,238,0.45);';
                        } else if (info.hasFlight) {
                            bgStyle = 'background:#38bdf8;box-shadow:0 0 5px rgba(56,189,248,0.4);';
                        } else if (info.hasCrossBorder) {
                            bgStyle = 'background:#34d399;';
                        } else {
                            bgStyle = 'background:#fbbf24;';
                        }
                        const parts = [];
                        if (info.cities.length) parts.push(info.cities.map(x => x.city.name).join('、'));
                        if (info.flights.length) parts.push(`${info.flights.length} 段航班`);
                        tip = `${ymd} · ${parts.join(' · ')}`;
                    }
                    const selCls = this._heatmapSelectedDate === ymd ? ' heatmap-selected' : '';
                    cells.push(`<button type="button" data-hm-date="${ymd}" title="${this.escapeHtml(tip)}" class="heatmap-cell${selCls}" style="${bgStyle}"></button>`);
                }
                monthHeaders.push(`<div class="w-3 text-[9px] text-slate-400 whitespace-nowrap leading-none">${colMonthLabel}</div>`);
                colsHtml.push(`<div class="flex flex-col gap-[3px]">${cells.join('')}</div>`);
            }
            wrapEl.innerHTML = `
                <div class="flex gap-1.5">
                    <div class="flex flex-col justify-between pt-4 pb-0.5 text-[9px] text-slate-500 w-5 shrink-0 select-none">
                        <span>一</span><span>三</span><span>五</span><span>日</span>
                    </div>
                    <div class="space-y-1.5">
                        <div class="flex gap-[3px] h-3 items-end">${monthHeaders.join('')}</div>
                        <div class="flex gap-[3px]">${colsHtml.join('')}</div>
                    </div>
                </div>`;
            if (this._heatmapSelectedDate && dayMap.has(this._heatmapSelectedDate)) {
                this.renderActivityHeatmapDayDetail(this._heatmapSelectedDate);
            } else if (firstActiveDate) {
                this._heatmapSelectedDate = firstActiveDate;
                wrapEl.querySelector(`[data-hm-date="${firstActiveDate}"]`)?.classList.add('heatmap-selected');
                this.renderActivityHeatmapDayDetail(firstActiveDate);
            } else if (detailEl) {
                detailEl.innerHTML = `<div class="text-slate-400">${year} 年暂无带日期的旅行或飞行记录，在城市手账或航班中补充日期即可点亮热力年历。</div>`;
            }
        },

        renderActivityHeatmapDayDetail(dateStr) {
            const detailEl = document.getElementById('activityHeatmapDayDetail');
            if (!detailEl) return;
            const info = this._heatmapDayMap.get(dateStr);
            if (!info) {
                detailEl.innerHTML = `<div class="flex items-center justify-between gap-2"><span class="font-mono font-bold text-slate-200">${this.escapeHtml(dateStr)}</span><span class="text-slate-400">这一天没有记录出行足迹，静待下一次出发</span></div>`;
                return;
            }
            const cityPills = info.cities.map(({ city, visit, isArrival }) =>
                `<button type="button" data-hm-jump-city="${this.escapeHtml(city.id)}" class="px-2.5 py-1 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/35 text-amber-100 text-[11px] font-medium transition">📍 ${this.escapeHtml(city.name)}${isArrival ? ' · 抵达' : ' · 停留'}${visit.tripLabel ? ` (${this.escapeHtml(visit.tripLabel)})` : ''}</button>`
            ).join('');
            const flightPills = info.flights.map(f => {
                const a = AppState.getAirportById(f.fromAirportId), b = AppState.getAirportById(f.toAirportId);
                const route = `${a?.iata || a?.city || '?'} → ${b?.iata || b?.city || '?'}`;
                return `<button type="button" data-hm-jump-flight="${this.escapeHtml(f.id)}" class="px-2.5 py-1 rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-300/35 text-cyan-100 text-[11px] font-medium transition">✈️ ${this.escapeHtml(route)}${f.flightNumber ? ' · ' + this.escapeHtml(f.flightNumber) : ''}</button>`;
            }).join('');
            detailEl.innerHTML = `
                <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <span class="font-mono font-bold text-amber-200 text-xs"><i class="fa-regular fa-calendar-check mr-1.5"></i>${this.escapeHtml(dateStr)}</span>
                    <span class="text-[10px] text-slate-400">${info.cities.length} 座城市 · ${info.flights.length} 段航班（点击标签直达手账或登机牌）</span>
                </div>
                <div class="flex flex-wrap gap-1.5">${cityPills}${flightPills}</div>`;
        },

        // 1) 导出年度旅行活跃热力年历高清图
        exportActivityHeatmapImage() {
            const year = Number(document.getElementById('activityHeatmapYearSelect')?.value) || new Date().getFullYear();
            const dayMap = this._heatmapDayMap || new Map();
            const W = 1240, H = 640;
            const { canvas, ctx } = this._createHdPosterCanvas(W, H);

            // 统计 KPI
            const monthCounts = new Array(12).fill(0);
            let activeDays = 0, flightDays = 0, crossDays = 0, maxStreak = 0, curStreak = 0;
            const startDate = new Date(year, 0, 1), endDate = new Date(year, 11, 31);
            for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
                const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                const info = dayMap.get(ymd);
                if (info) {
                    activeDays++; monthCounts[d.getMonth()]++;
                    if (info.hasFlight) flightDays++;
                    if (info.hasCrossBorder) crossDays++;
                    curStreak++; if (curStreak > maxStreak) maxStreak = curStreak;
                } else curStreak = 0;
            }
            let peakIdx = -1, peakVal = 0;
            monthCounts.forEach((v, i) => { if (v > peakVal) { peakVal = v; peakIdx = i; } });

            // 标题
            ctx.fillStyle = '#fbbf24';
            ctx.font = 'bold 13px "Noto Sans SC", sans-serif';
            ctx.fillText('STARPATH · ANNUAL TRAVEL HEATMAP', 48, 52);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 30px "Noto Sans SC", sans-serif';
            ctx.fillText(`${year} 年度旅行活跃热力年历`, 48, 92);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '14px "Noto Sans SC", sans-serif';
            ctx.fillText(`全年 365 天「在路上」星迹全景矩阵 · 导出日期 ${GeoUtils.getLocalDateStr()}`, 48, 120);

            // 5 张 KPI 卡
            const kpis = [
                ['在路上天数', `${activeDays} 天`, '#fbbf24'],
                ['最长连续旅途', `${maxStreak} 天`, '#38bdf8'],
                ['万米飞行日', `${flightDays} 天`, '#22d3ee'],
                ['跨境探索日', `${crossDays} 天`, '#34d399'],
                ['最活跃月份', peakIdx >= 0 ? `${peakIdx + 1} 月 (${peakVal}天)` : '暂无', '#c084fc']
            ];
            const cardW = (W - 96 - 16 * 4) / 5;
            kpis.forEach(([k, v, col], i) => {
                const x = 48 + i * (cardW + 16), y = 148;
                this._drawPosterRoundRect(ctx, x, y, cardW, 82, 16);
                ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.fillStyle = '#94a3b8';
                ctx.font = '13px "Noto Sans SC", sans-serif';
                ctx.fillText(k, x + 18, y + 30);
                ctx.fillStyle = col;
                ctx.font = 'bold 24px "Noto Sans SC", sans-serif';
                ctx.fillText(v, x + 18, y + 64);
            });

            // 53×7 热力矩阵外框
            this._drawPosterRoundRect(ctx, 48, 252, W - 96, 300, 20);
            ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
            ctx.stroke();

            ctx.fillStyle = '#fde68a';
            ctx.font = 'bold 15px "Noto Sans SC", sans-serif';
            ctx.fillText(`${year} 年 53 周旅行活跃矩阵`, 74, 286);

            // 图例
            const legends = [['居家', 'rgba(100,116,139,0.28)'], ['国内旅途', '#fbbf24'], ['跨境探索', '#34d399'], ['飞行日', '#38bdf8'], ['跨境+飞行', '#22d3ee']];
            let lx = W - 540;
            legends.forEach(([label, col]) => {
                this._drawPosterRoundRect(ctx, lx, 274, 13, 13, 3);
                ctx.fillStyle = col;
                ctx.fill();
                ctx.fillStyle = '#cbd5e1';
                ctx.font = '12px "Noto Sans SC", sans-serif';
                ctx.fillText(label, lx + 18, 285);
                lx += 94;
            });

            // 绘制 53×7 格子
            const jan1Dow = (startDate.getDay() + 6) % 7;
            const gridStart = new Date(year, 0, 1 - jan1Dow);
            const cellSize = 16, gap = 4.2, ox = 104, oy = 334;
            ['一', '三', '五', '日'].forEach((wd, idx) => {
                ctx.fillStyle = '#64748b';
                ctx.font = '12px "Noto Sans SC", sans-serif';
                ctx.fillText(wd, 74, oy + idx * 2 * (cellSize + gap) + 13);
            });
            let lastM = -1;
            for (let w = 0; w < 53; w++) {
                for (let r = 0; r < 7; r++) {
                    const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + w * 7 + r);
                    if (dt.getFullYear() !== year) continue;
                    const cx = ox + w * (cellSize + gap);
                    const cy = oy + r * (cellSize + gap);
                    if (r === 0 && dt.getDate() <= 7 && dt.getMonth() !== lastM) {
                        lastM = dt.getMonth();
                        ctx.fillStyle = '#94a3b8';
                        ctx.font = '12px "Noto Sans SC", sans-serif';
                        ctx.fillText(`${lastM + 1}月`, cx, oy - 12);
                    } else if (w === 0 && dt.getDate() === 1 && lastM !== 0) {
                        lastM = 0;
                        ctx.fillStyle = '#94a3b8';
                        ctx.font = '12px "Noto Sans SC", sans-serif';
                        ctx.fillText('1月', cx, oy - 12);
                    }
                    const ymd = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
                    const info = dayMap.get(ymd);
                    this._drawPosterRoundRect(ctx, cx, cy, cellSize, cellSize, 4);
                    if (!info) {
                        ctx.fillStyle = 'rgba(100, 116, 139, 0.22)';
                        ctx.fill();
                    } else if (info.hasCrossBorder && info.hasFlight) {
                        const g = ctx.createLinearGradient(cx, cy, cx + cellSize, cy + cellSize);
                        g.addColorStop(0, '#fbbf24'); g.addColorStop(1, '#22d3ee');
                        ctx.fillStyle = g;
                        ctx.fill();
                    } else if (info.hasFlight) {
                        ctx.fillStyle = '#38bdf8'; ctx.fill();
                    } else if (info.hasCrossBorder) {
                        ctx.fillStyle = '#34d399'; ctx.fill();
                    } else {
                        ctx.fillStyle = '#fbbf24'; ctx.fill();
                    }
                }
            }

            // 底部落款
            ctx.fillStyle = '#64748b';
            ctx.font = '12px "Noto Sans SC", sans-serif';
            ctx.fillText('星迹 · 环球旅行足迹图鉴  |  STARPATH WORLD TRAVEL ATLAS', 48, H - 30);
            this._downloadCanvasPng(canvas, `星迹_${year}年度旅行活跃热力年历.png`, `${year} 年度热力年历高清图`);
        },

        // 4) 导出飞行数据可视化分析看板 4 合 1 高清大图
        exportFlightChartsImage() {
            this.renderFlightChartsModal();
            const cIds = [
                ['chartYearlyFlightsCanvas', '历年飞行航段 & 里程双维趋势'],
                ['chartMonthlyHeatCanvas', '12 个月飞行活跃热力分布'],
                ['chartHaulStructureCanvas', '短途 / 中途 / 洲际航距结构'],
                ['chartCabinTimeCanvas', '舱位与时刻分布画像']
            ];
            const W = 1280, H = 860;
            const { canvas, ctx } = this._createHdPosterCanvas(W, H);
            const isLight = document.body.classList.contains('theme-vintage');
            if (isLight) {
                ctx.fillStyle = '#f5ecd9';
                ctx.fillRect(0, 0, W, H);
            }
            ctx.fillStyle = isLight ? '#92400e' : '#38bdf8';
            ctx.font = 'bold 13px "Noto Sans SC", sans-serif';
            ctx.fillText('STARPATH · AVIATION ANALYTICS DASHBOARD', 48, 48);
            ctx.fillStyle = isLight ? '#451a03' : '#f8fafc';
            ctx.font = 'bold 28px "Noto Sans SC", sans-serif';
            ctx.fillText('星迹 · 飞行数据可视化分析看板', 48, 84);
            ctx.fillStyle = isLight ? '#785a3a' : '#94a3b8';
            ctx.font = '13px "Noto Sans SC", sans-serif';
            const sub = document.getElementById('flightChartsSubtitle')?.textContent || '';
            ctx.fillText(`${sub} · 导出日期 ${GeoUtils.getLocalDateStr()}`, 48, 110);

            const boxW = (W - 96 - 24) / 2, boxH = 315;
            cIds.forEach(([cid, title], idx) => {
                const col = idx % 2, row = Math.floor(idx / 2);
                const x = 48 + col * (boxW + 24), y = 136 + row * (boxH + 22);
                this._drawPosterRoundRect(ctx, x, y, boxW, boxH, 18);
                ctx.fillStyle = isLight ? 'rgba(255, 250, 240, 0.92)' : 'rgba(15, 23, 42, 0.78)';
                ctx.fill();
                ctx.strokeStyle = isLight ? 'rgba(120, 92, 60, 0.28)' : 'rgba(148, 163, 184, 0.22)';
                ctx.stroke();
                ctx.fillStyle = isLight ? '#78350f' : '#e2e8f0';
                ctx.font = 'bold 15px "Noto Sans SC", sans-serif';
                ctx.fillText(title, x + 20, y + 30);
                const srcCanvas = document.getElementById(cid);
                if (srcCanvas && srcCanvas.width > 0 && srcCanvas.height > 0) {
                    const drawW = boxW - 32, drawH = boxH - 54;
                    const ratio = Math.min(drawW / srcCanvas.width, drawH / srcCanvas.height);
                    const tw = srcCanvas.width * ratio, th = srcCanvas.height * ratio;
                    ctx.drawImage(srcCanvas, x + (boxW - tw) / 2, y + 42 + (drawH - th) / 2, tw, th);
                }
            });

            ctx.fillStyle = isLight ? '#785a3a' : '#64748b';
            ctx.font = '12px "Noto Sans SC", sans-serif';
            ctx.fillText('星迹 · 环球旅行足迹图鉴  |  STARPATH AVIATION LOGBOOK', 48, H - 24);
            this._downloadCanvasPng(canvas, `星迹_飞行数据可视化看板_${GeoUtils.getLocalDateStr()}.png`, '飞行数据看板高清大图');
        },

        // ================= 完整旅行档案管理系统（唯一 tripId 一等公民实体） =================
        _tripMgrStatusFilter: 'all',
        _selectedTripEntityId: '',
        _editingTripEntityId: '',

        populateTripSelectOptions(selectId, selectedId = '') {
            const sel = document.getElementById(selectId);
            if (!sel) return;
            const trips = (AppState.trips || []).slice().sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')));
            const emptyLabel = selectId === 'flightTripSelect' ? '不关联独立旅行档案' : '不关联旅行实体（仅使用下方文字标签）';
            sel.innerHTML = `<option value="">${emptyLabel}</option>` + trips.map(t => {
                const span = t.startDate ? ` (${t.startDate}${t.endDate && t.endDate !== t.startDate ? '~' + t.endDate.slice(5) : ''})` : '';
                return `<option value="${this.escapeHtml(t.id)}">🧳 ${this.escapeHtml(t.title)}${this.escapeHtml(span)}</option>`;
            }).join('');
            sel.value = trips.some(t => t.id === selectedId) ? selectedId : '';
        },

        openTripManagerModal(selectTripId = '') {
            const modal = document.getElementById('tripManagerModal');
            if (!modal) return;
            if (selectTripId) this._selectedTripEntityId = selectTripId;
            this.renderTripManagerModal();
            modal.classList.remove('hidden');
        },

        openTripTimelineModalForTrip(tripId) {
            this.openTripTimelineModal();
            const sel = document.getElementById('tripTimelinePresetSelect');
            const targetVal = `trip:${tripId}`;
            if (sel && [...sel.options].some(o => o.value === targetVal)) {
                sel.value = targetVal;
                this.handleTripTimelinePresetChange();
            }
        },

        autoDiscoverTripsFromData() {
            AppState.trips = AppState.trips || [];
            const homeId = AppState.homeCityId || 'cn_shanghai';
            let created = 0, boundVisits = 0, boundFlights = 0;

            UndoManager.record('智能聚合生成旅行档案');

            // 1) 按显式 tripLabel 聚合生成实体并自动绑定 tripId
            const labelGroups = new Map();
            const touchLbl = (lbl, date, destName) => {
                const k = String(lbl || '').trim();
                if (!k) return;
                let g = labelGroups.get(k);
                if (!g) { g = { label: k, minDate: '', maxDate: '', dests: [] }; labelGroups.set(k, g); }
                if (/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
                    if (!g.minDate || date < g.minDate) g.minDate = date;
                    if (!g.maxDate || date > g.maxDate) g.maxDate = date;
                }
                if (destName && !g.dests.includes(destName)) g.dests.push(destName);
            };
            for (const c of AppState.getAllCities()) {
                if (!AppState.visited[c.id]) continue;
                for (const v of AppState.getVisitRecords(c.id)) if (v.tripLabel) touchLbl(v.tripLabel, v.date, c.country === '中国' ? c.name : c.country);
            }
            for (const f of AppState.flights || []) {
                const toApt = AppState.getAirportById(f.toAirportId);
                if (f.tripLabel) touchLbl(f.tripLabel, f.date, toApt?.country === '中国' ? toApt?.city : (toApt?.country || toApt?.city || ''));
            }
            for (const g of labelGroups.values()) {
                let trip = AppState.trips.find(t => t.title === g.label);
                if (!trip) {
                    const today = GeoUtils.getLocalDateStr();
                    const status = (g.minDate && g.minDate > today) ? 'planned' : ((g.minDate && g.maxDate && g.minDate <= today && g.maxDate >= today) ? 'ongoing' : 'completed');
                    trip = {
                        id: 'trip_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                        title: g.label,
                        destination: g.dests.slice(0, 3).join(' · '),
                        startDate: g.minDate || '',
                        endDate: g.maxDate || g.minDate || '',
                        status,
                        notes: '',
                        dailyLogs: []
                    };
                    AppState.trips.push(trip);
                    created++;
                }
                for (const c of AppState.getAllCities()) {
                    if (!AppState.visited[c.id]) continue;
                    for (const v of AppState.getVisitRecords(c.id)) {
                        if (String(v.tripLabel || '').trim() === g.label && !v.tripId) { v.tripId = trip.id; boundVisits++; }
                    }
                }
                for (const f of AppState.flights || []) {
                    if (String(f.tripLabel || '').trim() === g.label && !f.tripId) { f.tripId = trip.id; boundFlights++; }
                }
            }

            // 2) 对尚未关联 tripId 的有日期记录，按间隔 <= 6 天智能识别多日出游段
            const orphanEvents = [];
            for (const c of AppState.getAllCities()) {
                if (!AppState.visited[c.id] || c.id === homeId) continue;
                for (const v of AppState.getVisitRecords(c.id)) {
                    if (!v.tripId && /^\d{4}-\d{2}-\d{2}$/.test(v.date || '')) {
                        orphanEvents.push({ kind: 'city', date: v.date, place: c.name, region: c.country === '中国' ? c.name : c.country, ref: v });
                    }
                }
            }
            for (const f of AppState.flights || []) {
                if (!f.tripId && /^\d{4}-\d{2}-\d{2}$/.test(f.date || '')) {
                    const toApt = AppState.getAirportById(f.toAirportId);
                    const homeCity = AppState.getCityById(homeId);
                    const toCityName = toApt?.city || '';
                    const isReturnHome = homeCity && toCityName === homeCity.name;
                    orphanEvents.push({
                        kind: 'flight',
                        date: f.date,
                        place: isReturnHome ? '' : (toCityName || toApt?.iata || ''),
                        region: isReturnHome ? '' : (toApt?.country === '中国' ? toCityName : (toApt?.country || toCityName)),
                        ref: f
                    });
                }
            }
            orphanEvents.sort((a, b) => a.date.localeCompare(b.date));
            const clusters = [];
            for (const ev of orphanEvents) {
                const last = clusters[clusters.length - 1];
                if (!last || (new Date(ev.date) - new Date(last.maxDate)) / 86400000 > 6) {
                    clusters.push({ minDate: ev.date, maxDate: ev.date, places: ev.place ? [ev.place] : [], regions: ev.region ? [ev.region] : [], events: [ev] });
                } else {
                    if (ev.date > last.maxDate) last.maxDate = ev.date;
                    if (ev.place && !last.places.includes(ev.place)) last.places.push(ev.place);
                    if (ev.region && !last.regions.includes(ev.region)) last.regions.push(ev.region);
                    last.events.push(ev);
                }
            }
            for (const cl of clusters) {
                if (!cl.places.length && cl.events.length < 2) continue;
                const yr = cl.minDate.slice(0, 4);
                const mainDest = cl.places.slice(0, 2).join('·') || '星迹远行';
                const title = `${yr} ${mainDest}之旅`;
                let exist = AppState.trips.find(t => t.startDate === cl.minDate && t.endDate === cl.maxDate);
                if (!exist) {
                    const today = GeoUtils.getLocalDateStr();
                    const status = cl.minDate > today ? 'planned' : ((cl.minDate <= today && cl.maxDate >= today) ? 'ongoing' : 'completed');
                    exist = {
                        id: 'trip_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                        title,
                        destination: cl.regions.slice(0, 3).join(' · ') || mainDest,
                        startDate: cl.minDate,
                        endDate: cl.maxDate,
                        status,
                        notes: '',
                        dailyLogs: []
                    };
                    AppState.trips.push(exist);
                    created++;
                }
                for (const ev of cl.events) {
                    ev.ref.tripId = exist.id;
                    if (ev.kind === 'city') boundVisits++; else boundFlights++;
                }
            }

            if (created > 0 || boundVisits > 0 || boundFlights > 0) {
                AppState.markDirty();
                if (!this._selectedTripEntityId && AppState.trips.length) this._selectedTripEntityId = AppState.trips[0].id;
                this.renderTripManagerModal();
                this.showToast(`✨ 已智能整理 ${created} 份独立旅行档案（自动关联 ${boundVisits} 条城市到访 · ${boundFlights} 段航班）`, 'success', { undo: true });
            } else {
                this.showToast('当前所有带日期的城市与航班均已关联旅行档案！', 'info');
            }
        },

        getTripResolvedArchive(trip) {
            if (!trip) return null;
            const homeId = AppState.homeCityId || 'cn_shanghai';
            const inSpan = (d) => Boolean(trip.startDate && trip.endDate && d && d >= trip.startDate && d <= trip.endDate);
            const matchedCities = [];
            const cityNamesSet = new Set();
            let photoCount = 0;
            const allDates = [];
            if (trip.startDate) allDates.push(trip.startDate);
            if (trip.endDate) allDates.push(trip.endDate);

            for (const c of AppState.getAllCities()) {
                if (!AppState.visited[c.id]) continue;
                for (const v of AppState.getVisitRecords(c.id)) {
                    const byId = v.tripId === trip.id;
                    const byLbl = !v.tripId && trip.title && String(v.tripLabel || '').trim() === trip.title;
                    const byDate = !v.tripId && !v.tripLabel && inSpan(v.date);
                    if (!byId && !byLbl && !byDate) continue;
                    if (c.id !== homeId || byId || byLbl) cityNamesSet.add(c.name);
                    if (v.date) allDates.push(v.date);
                    const pCnt = Array.isArray(v.photos) ? v.photos.length : 0;
                    photoCount += pCnt;
                    matchedCities.push({ city: c, visit: v });
                }
            }

            const matchedFlights = [];
            let flightKm = 0;
            for (const f of AppState.getOrderedFlights()) {
                const byId = f.tripId === trip.id;
                const byLbl = !f.tripId && trip.title && String(f.tripLabel || '').trim() === trip.title;
                const byDate = !f.tripId && !f.tripLabel && inSpan(f.date);
                if (!byId && !byLbl && !byDate) continue;
                if (f.date) allDates.push(f.date);
                flightKm += this.computeFlightKm(f);
                if (f.boardingPassPhotoId) photoCount++;
                if (f.flightLogPhotoId) photoCount++;
                if (f.aircraftPhotoId) photoCount++;
                matchedFlights.push(f);
            }

            allDates.sort();
            const effStart = trip.startDate || allDates[0] || '';
            const effEnd = trip.endDate || allDates[allDates.length - 1] || effStart;
            let totalDays = 1;
            if (effStart && effEnd && /^\d{4}-\d{2}-\d{2}$/.test(effStart) && /^\d{4}-\d{2}-\d{2}$/.test(effEnd)) {
                totalDays = Math.max(1, Math.round((new Date(effEnd) - new Date(effStart)) / 86400000) + 1);
            }

            // 组装按时间排序的「行程档案」条目
            const entries = [];
            for (const { city, visit } of matchedCities) {
                const tSpec = TRANSPORT_MODES[visit.transport || ''];
                const summaryParts = [];
                if (tSpec && tSpec.key) summaryParts.push(`${tSpec.emoji} ${tSpec.label}`);
                if (Number(visit.days) > 0) summaryParts.push(`停留 ${visit.days} 天`);
                if (Array.isArray(visit.tags) && visit.tags.length) summaryParts.push(visit.tags.join(' / '));
                if (Array.isArray(visit.photos) && visit.photos.length) summaryParts.push(`📸 ${visit.photos.length} 张相片`);
                if (visit.notes) summaryParts.push(visit.notes);
                entries.push({
                    sortKey: `${visit.date || '9999-99-99'}_1`,
                    date: visit.date || '',
                    kind: 'city',
                    title: city.name,
                    sub: summaryParts.join(' · ') || '抵达与城市漫游记录',
                    cityId: city.id,
                    photos: visit.photos || []
                });
            }
            for (const f of matchedFlights) {
                const a = AppState.getAirportById(f.fromAirportId), b = AppState.getAirportById(f.toAirportId);
                const al = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber);
                entries.push({
                    sortKey: `${f.date || '9999-99-99'}_0_${f.time || '00:00'}`,
                    date: f.date || '',
                    kind: 'flight',
                    title: `✈️ ${a?.city || a?.iata || '?'} → ${b?.city || b?.iata || '?'}`,
                    sub: [f.flightNumber, al, f.aircraftModel, f.seatNumber ? `座位 ${f.seatNumber}` : '', f.notes].filter(Boolean).join(' · ') || '民航航段记录',
                    flightId: f.id
                });
            }
            for (const log of (trip.dailyLogs || [])) {
                entries.push({
                    sortKey: `${log.date || '9999-99-99'}_2_${String(log.startTime || '99:99')}`,
                    date: log.date || '',
                    kind: 'daily_log',
                    logId: log.id,
                    title: log.place || '每日行程笔记',
                    sub: [log.transport ? `🚆 ${log.transport}` : '', log.hotel ? `🏨 ${log.hotel}` : '', log.summary || ''].filter(Boolean).join(' · ')
                });
            }
            entries.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

            return {
                trip,
                effStart,
                effEnd,
                totalDays,
                cityCount: cityNamesSet.size,
                flightCount: matchedFlights.length,
                flightKm: Math.round(flightKm),
                photoCount,
                matchedCities,
                matchedFlights,
                entries
            };
        },

        renderTripManagerModal() {
            const listEl = document.getElementById('tripManagerCardsList');
            const detailEl = document.getElementById('tripManagerDetailPane');
            const sumEl = document.getElementById('tripManagerCountSummary');
            if (!listEl || !detailEl) return;

            document.querySelectorAll('.trip-mgr-status-btn').forEach(btn => {
                const isAct = (btn.dataset.tripMgrStatus || 'all') === (this._tripMgrStatusFilter || 'all');
                btn.className = isAct
                    ? 'trip-mgr-status-btn px-3 py-1.5 rounded-xl bg-emerald-400/25 text-emerald-100 border border-emerald-300/40 font-semibold transition'
                    : 'trip-mgr-status-btn px-3 py-1.5 rounded-xl glass-subtle text-slate-300 hover:bg-white/10 transition';
            });

            const allTrips = (AppState.trips || []).slice().sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')));
            const filtered = this._tripMgrStatusFilter === 'all'
                ? allTrips
                : allTrips.filter(t => (t.status || 'completed') === this._tripMgrStatusFilter);

            if (sumEl) sumEl.textContent = `当前显示 ${filtered.length} / ${allTrips.length} 份旅行档案`;

            if (!filtered.length) {
                listEl.innerHTML = `<div class="rounded-2xl glass-subtle p-6 text-center space-y-3 text-xs text-slate-400">
                    <i class="fa-solid fa-suitcase-rolling text-3xl text-emerald-300/60"></i>
                    <div class="font-bold text-slate-200">${allTrips.length ? '该状态下暂无旅行档案' : '尚未建立独立旅行档案'}</div>
                    <p class="leading-relaxed">可点击右上角「✨ 智能聚合现有足迹」一键从您已记录的城市手账与航班自动生成旅行档案，或点击「+ 新建旅行档案」创建未来行程！</p>
                </div>`;
                detailEl.innerHTML = `<div class="h-full flex flex-col items-center justify-center text-center text-slate-400 py-16 space-y-2 text-xs">
                    <i class="fa-solid fa-map-location-dot text-3xl text-slate-500"></i>
                    <div>选择左侧一份旅行档案，或点击右上角一键智能生成您的专属旅行档案卡</div>
                </div>`;
                return;
            }

            if (!filtered.some(t => t.id === this._selectedTripEntityId)) {
                this._selectedTripEntityId = filtered[0].id;
            }

            const statusMeta = {
                planned: { text: '计划中', cls: 'bg-amber-400/20 text-amber-200 border-amber-300/40' },
                ongoing: { text: '进行中', cls: 'bg-cyan-400/20 text-cyan-200 border-cyan-300/40' },
                completed: { text: '已完成', cls: 'bg-emerald-400/20 text-emerald-200 border-emerald-300/40' }
            };

            const archives = filtered.map(t => this.getTripResolvedArchive(t));
            listEl.innerHTML = archives.map(arc => {
                const t = arc.trip;
                const sm = statusMeta[t.status] || statusMeta.completed;
                const isSel = t.id === this._selectedTripEntityId;
                const dateText = arc.effStart
                    ? `${arc.effStart.replace(/-/g, '.')}${arc.effEnd && arc.effEnd !== arc.effStart ? ' – ' + arc.effEnd.replace(/-/g, '.') : ''}`
                    : '日期待定';
                return `<button type="button" data-trip-card-id="${this.escapeHtml(t.id)}" class="w-full text-left rounded-2xl p-3.5 border transition space-y-2.5 ${isSel ? 'bg-emerald-400/12 border-emerald-300/55 shadow-lg' : 'glass-subtle border-slate-600/25 hover:bg-white/10'}">
                    <div class="flex items-start justify-between gap-2">
                        <div class="min-w-0">
                            <div class="text-sm font-extrabold text-slate-100 truncate">${this.escapeHtml(t.title)}</div>
                            <div class="text-[11px] text-slate-400 truncate mt-0.5">${this.escapeHtml(dateText)}${t.destination ? ` · ${this.escapeHtml(t.destination)}` : ''}</div>
                        </div>
                        <span class="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${sm.cls}">${sm.text}</span>
                    </div>
                    <div class="grid grid-cols-3 gap-2 pt-1 text-center">
                        <div class="rounded-xl bg-slate-950/45 py-1.5">
                            <div class="text-sm font-bold text-amber-300 font-mono">${arc.totalDays}</div>
                            <div class="text-[9px] text-slate-400">旅行天数</div>
                        </div>
                        <div class="rounded-xl bg-slate-950/45 py-1.5">
                            <div class="text-sm font-bold text-sky-300 font-mono">${arc.cityCount}</div>
                            <div class="text-[9px] text-slate-400">访问城市</div>
                        </div>
                        <div class="rounded-xl bg-slate-950/45 py-1.5">
                            <div class="text-sm font-bold text-cyan-300 font-mono">${arc.flightCount}</div>
                            <div class="text-[9px] text-slate-400">记录航段</div>
                        </div>
                    </div>
                </button>`;
            }).join('');

            const activeArc = archives.find(a => a.trip.id === this._selectedTripEntityId) || archives[0];
            const t = activeArc.trip;
            const sm = statusMeta[t.status] || statusMeta.completed;
            const spanFmt = activeArc.effStart
                ? `${activeArc.effStart.replace(/-/g, '.')}${activeArc.effEnd && activeArc.effEnd !== activeArc.effStart ? ' – ' + activeArc.effEnd.replace(/-/g, '.') : ''}`
                : '未设定起止日期';
            const fmtMd = (ymd) => {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || '')) return '待定日期';
                const [, m, d] = ymd.split('-').map(Number);
                return `${m}月${d}日`;
            };

            const entriesHtml = activeArc.entries.length
                ? activeArc.entries.map((en, i) => `
                    <div class="rounded-2xl p-3 bg-slate-950/40 border border-slate-700/45 flex items-start justify-between gap-2.5">
                        <div class="min-w-0 flex-1">
                            <div class="text-xs font-bold text-slate-100 flex flex-wrap items-center gap-1.5">
                                <span class="text-amber-300 font-mono">${i + 1}. ${this.escapeHtml(fmtMd(en.date))}</span>
                                <span>·</span>
                                <span>${this.escapeHtml(en.title)}</span>
                            </div>
                            <div class="text-[11px] text-slate-400 mt-1 leading-relaxed">${this.escapeHtml(en.sub)}</div>
                        </div>
                        <div class="flex items-center gap-1 shrink-0">
                            ${en.cityId ? `<button type="button" data-trip-detail-action="jump-city" data-city-id="${this.escapeHtml(en.cityId)}" class="px-2 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 text-[10px]">手账</button>` : ''}
                            ${en.flightId ? `<button type="button" data-trip-detail-action="open-bp" data-flight-id="${this.escapeHtml(en.flightId)}" class="px-2 py-1 rounded-lg bg-cyan-400/15 hover:bg-cyan-400/25 text-cyan-200 text-[10px]">登机牌</button>` : ''}
                            ${en.logId ? `<button type="button" data-trip-detail-action="del-daily-log" data-trip-id="${this.escapeHtml(t.id)}" data-log-id="${this.escapeHtml(en.logId)}" class="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[10px]"><i class="fa-solid fa-xmark"></i></button>` : ''}
                        </div>
                    </div>`)
                  .join('')
                : `<div class="rounded-2xl bg-slate-950/35 p-5 text-center text-xs text-slate-400">暂无关联节点。可在城市手账/航班编辑中选择本旅行档案，或在下方直接添加每日行程与住宿备注。</div>`;

            detailEl.innerHTML = `
                <div class="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-600/25">
                    <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-2">
                            <h4 class="text-lg font-extrabold text-amber-100">${this.escapeHtml(t.title)}</h4>
                            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${sm.cls}">${sm.text}</span>
                        </div>
                        <div class="text-xs text-slate-400 mt-1 font-mono">${this.escapeHtml(spanFmt)}${t.destination ? ` · ${this.escapeHtml(t.destination)}` : ''}</div>
                        ${t.notes ? `<p class="text-xs text-slate-300 mt-2 leading-relaxed">${this.escapeHtml(t.notes)}</p>` : ''}
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <button type="button" data-trip-detail-action="photobook" data-trip-id="${this.escapeHtml(t.id)}" class="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-400/25 to-rose-400/25 hover:from-amber-400/35 hover:to-rose-400/35 border border-amber-300/40 text-amber-100 font-semibold transition"><i class="fa-solid fa-book-open mr-1"></i>生成旅行纪念册</button>
                        <button type="button" data-trip-detail-action="timeline" data-trip-id="${this.escapeHtml(t.id)}" class="px-2.5 py-1.5 rounded-xl bg-emerald-400/18 hover:bg-emerald-400/28 border border-emerald-300/35 text-emerald-200 font-medium transition"><i class="fa-solid fa-timeline mr-1"></i>时间轴长图</button>
                        <button type="button" data-trip-detail-action="planner" data-trip-id="${this.escapeHtml(t.id)}" class="px-2.5 py-1.5 rounded-xl bg-sky-400/18 hover:bg-sky-400/28 border border-sky-300/35 text-sky-200 font-medium transition"><i class="fa-solid fa-clipboard-check mr-1"></i>计划与预算</button>
                        <button type="button" data-trip-detail-action="edit" data-trip-id="${this.escapeHtml(t.id)}" class="px-2.5 py-1.5 rounded-xl glass-subtle hover:bg-white/10 text-slate-200"><i class="fa-solid fa-pen"></i></button>
                        <button type="button" data-trip-detail-action="delete" data-trip-id="${this.escapeHtml(t.id)}" class="px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300"><i class="fa-solid fa-trash-can"></i></button>
                    </div>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                    <div class="rounded-2xl bg-slate-950/45 p-3 border border-slate-700/40">
                        <div class="text-xl font-extrabold text-amber-300 font-mono">${activeArc.totalDays}</div>
                        <div class="text-[11px] text-slate-400 mt-0.5">旅行天数</div>
                    </div>
                    <div class="rounded-2xl bg-slate-950/45 p-3 border border-slate-700/40">
                        <div class="text-xl font-extrabold text-sky-300 font-mono">${activeArc.cityCount}</div>
                        <div class="text-[11px] text-slate-400 mt-0.5">访问城市</div>
                    </div>
                    <div class="rounded-2xl bg-slate-950/45 p-3 border border-slate-700/40">
                        <div class="text-xl font-extrabold text-cyan-300 font-mono">${activeArc.flightCount}</div>
                        <div class="text-[11px] text-slate-400 mt-0.5">记录航段</div>
                    </div>
                    <div class="rounded-2xl bg-slate-950/45 p-3 border border-slate-700/40">
                        <div class="text-xl font-extrabold text-pink-300 font-mono">${activeArc.photoCount}</div>
                        <div class="text-[11px] text-slate-400 mt-0.5">影像与票根</div>
                    </div>
                </div>

                <div class="space-y-2">
                    <div class="flex items-center justify-between text-xs">
                        <span class="font-bold text-emerald-200"><i class="fa-solid fa-list-check mr-1.5"></i>行程档案（按日期自动归档城市、航班与每日记录）</span>
                        <span class="text-[10px] text-slate-400 font-mono">飞行里程 ${activeArc.flightKm.toLocaleString()} km</span>
                    </div>
                    <div class="space-y-2">${entriesHtml}</div>
                </div>

                <div class="rounded-2xl bg-slate-950/45 p-3.5 border border-slate-700/50 space-y-2.5 text-xs">
                    <div class="font-semibold text-amber-200"><i class="fa-solid fa-plus-circle mr-1"></i>补充每日行程 / 住宿 / 地面交通节点</div>
                    <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <input id="tripDailyLogDate" type="date" value="${this.escapeHtml(activeArc.effStart || GeoUtils.getLocalDateStr())}" class="input-surface px-2.5 py-1.5 rounded-xl bg-slate-900/75 border border-slate-700/60 text-xs">
                        <input id="tripDailyLogPlace" type="text" maxlength="30" placeholder="地点/主题（如：札幌）" class="input-surface px-2.5 py-1.5 rounded-xl bg-slate-900/75 border border-slate-700/60 text-xs">
                        <input id="tripDailyLogHotel" type="text" maxlength="40" placeholder="住宿酒店（可选）" class="input-surface px-2.5 py-1.5 rounded-xl bg-slate-900/75 border border-slate-700/60 text-xs">
                        <input id="tripDailyLogTransport" type="text" maxlength="30" placeholder="交通（如 JR 特急）" class="input-surface px-2.5 py-1.5 rounded-xl bg-slate-900/75 border border-slate-700/60 text-xs">
                    </div>
                    <div class="flex gap-2">
                        <input id="tripDailyLogSummary" type="text" maxlength="100" placeholder="当日行程活动与备注（如：抵达、小樽运河夜拍、成吉思汗烤肉）" class="input-surface flex-1 px-3 py-1.5 rounded-xl bg-slate-900/75 border border-slate-700/60 text-xs">
                        <button type="button" data-trip-detail-action="add-daily-log" data-trip-id="${this.escapeHtml(t.id)}" class="shrink-0 px-3.5 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs transition">添加节点</button>
                    </div>
                    ${(() => {
                        const plans = Array.isArray(AppState.travelPlans) ? AppState.travelPlans : [];
                        const prefPlan = plans.find(p => p.tripId === t.id) || plans.find(p => (p.items || []).length > 0) || plans[0];
                        if (!plans.length) {
                            return `<div class="pt-2 border-t border-slate-700/45 text-[11px] text-slate-400 flex items-center justify-between gap-2">
                                <span><i class="fa-solid fa-file-import mr-1 text-sky-300"></i>从计划导入具体行程：暂无旅行计划书（可在「旅行计划与预算管家」创建）</span>
                            </div>`;
                        }
                        const optsHtml = plans.map(p => `<option value="${this.escapeHtml(p.id)}" ${prefPlan && p.id === prefPlan.id ? 'selected' : ''}>${this.escapeHtml(p.title)}（${(p.items || []).length} 项）</option>`).join('');
                        return `<div class="pt-2 border-t border-slate-700/45 flex flex-wrap items-center gap-2">
                            <span class="text-[11px] text-sky-200 font-medium shrink-0"><i class="fa-solid fa-file-import mr-1 text-sky-300"></i>从计划导入具体行程：</span>
                            <select id="tripImportPlanSelect" class="input-surface flex-1 min-w-[180px] px-2.5 py-1.5 rounded-xl bg-slate-900/75 border border-sky-400/30 text-xs text-slate-100">${optsHtml}</select>
                            <button type="button" data-trip-detail-action="import-from-plan" data-trip-id="${this.escapeHtml(t.id)}" class="shrink-0 px-3 py-1.5 rounded-xl bg-sky-400/20 hover:bg-sky-400/30 border border-sky-300/40 text-sky-100 font-semibold text-xs transition"><i class="fa-solid fa-download mr-1"></i>导入到本档案</button>
                        </div>`;
                    })()}
                </div>
            `;
        },

        openTripEditModal(tripId = '') {
            this._editingTripEntityId = tripId || '';
            const existing = tripId ? (AppState.trips || []).find(t => t.id === tripId) : null;
            document.getElementById('tripEditModalTitle').innerHTML = existing
                ? '<i class="fa-solid fa-pen-to-square text-emerald-300 mr-1.5"></i>编辑旅行档案'
                : '<i class="fa-solid fa-suitcase text-emerald-300 mr-1.5"></i>新建旅行档案';
            document.getElementById('tripFormTitle').value = existing?.title || '';
            document.getElementById('tripFormDest').value = existing?.destination || '';
            document.getElementById('tripFormStatus').value = existing?.status || 'completed';
            document.getElementById('tripFormStart').value = existing?.startDate || '';
            document.getElementById('tripFormEnd').value = existing?.endDate || '';
            document.getElementById('tripFormNotes').value = existing?.notes || '';
            document.getElementById('tripFormAutoBindDates').checked = !existing;
            document.getElementById('tripEditModal').classList.remove('hidden');
        },

        saveTripEntity() {
            const title = document.getElementById('tripFormTitle').value.trim();
            if (!title) {
                this.showToast('请填写旅行档案名称（如：2027 北海道冬季之旅）', 'warning');
                return;
            }
            const dest = document.getElementById('tripFormDest').value.trim();
            const status = document.getElementById('tripFormStatus').value || 'completed';
            const startDate = document.getElementById('tripFormStart').value || '';
            const endDate = document.getElementById('tripFormEnd').value || startDate;
            const notes = document.getElementById('tripFormNotes').value.trim();
            const autoBind = document.getElementById('tripFormAutoBindDates').checked;

            UndoManager.record(this._editingTripEntityId ? `更新旅行档案「${title}」` : `创建旅行档案「${title}」`);
            AppState.trips = AppState.trips || [];
            let target;
            if (this._editingTripEntityId) {
                target = AppState.trips.find(t => t.id === this._editingTripEntityId);
                if (target) {
                    target.title = title;
                    target.destination = dest;
                    target.status = status;
                    target.startDate = startDate;
                    target.endDate = endDate;
                    target.notes = notes;
                }
            } else {
                target = {
                    id: 'trip_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                    title,
                    destination: dest,
                    status,
                    startDate,
                    endDate,
                    notes,
                    dailyLogs: []
                };
                AppState.trips.unshift(target);
            }

            if (target && autoBind && startDate && endDate) {
                for (const c of AppState.getAllCities()) {
                    if (!AppState.visited[c.id]) continue;
                    for (const v of AppState.getVisitRecords(c.id)) {
                        if (v.date && v.date >= startDate && v.date <= endDate && !v.tripId) v.tripId = target.id;
                    }
                }
                for (const f of AppState.flights || []) {
                    if (f.date && f.date >= startDate && f.date <= endDate && !f.tripId) f.tripId = target.id;
                }
            }

            AppState.markDirty();
            this._selectedTripEntityId = target.id;
            this.closeModalById('tripEditModal');
            this.renderTripManagerModal();
            this.showToast(`已保存旅行档案「${title}」`, 'success', { undo: true });
        },

        deleteTripEntity(tripId) {
            const trip = (AppState.trips || []).find(t => t.id === tripId);
            if (!trip) return;
            this.openConfirm('删除旅行档案', `确定删除旅行档案「${trip.title}」吗？（已记录的城市足迹与航班本身不会被删除，仅解除档案关联）`, () => {
                UndoManager.record(`删除旅行档案「${trip.title}」`);
                AppState.trips = (AppState.trips || []).filter(t => t.id !== tripId);
                for (const c of AppState.getAllCities()) {
                    if (!AppState.visited[c.id]) continue;
                    for (const v of AppState.getVisitRecords(c.id)) if (v.tripId === tripId) v.tripId = '';
                }
                for (const f of AppState.flights || []) if (f.tripId === tripId) f.tripId = '';
                AppState.markDirty();
                this._selectedTripEntityId = AppState.trips[0]?.id || '';
                this.renderTripManagerModal();
                this.showToast(`已删除旅行档案「${trip.title}」`, 'info', { undo: true });
            });
        },

        addTripDailyLog(tripId) {
            const trip = (AppState.trips || []).find(t => t.id === tripId);
            if (!trip) return;
            const date = document.getElementById('tripDailyLogDate')?.value || '';
            const place = document.getElementById('tripDailyLogPlace')?.value.trim() || '';
            const hotel = document.getElementById('tripDailyLogHotel')?.value.trim() || '';
            const transport = document.getElementById('tripDailyLogTransport')?.value.trim() || '';
            const summary = document.getElementById('tripDailyLogSummary')?.value.trim() || '';
            if (!place && !summary && !hotel) {
                this.showToast('请至少填写地点或行程摘要', 'warning');
                return;
            }
            UndoManager.record('添加每日行程档案节点');
            trip.dailyLogs = Array.isArray(trip.dailyLogs) ? trip.dailyLogs : [];
            trip.dailyLogs.push({
                id: 'tlog_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                date, place, hotel, transport, summary
            });
            AppState.markDirty();
            this.renderTripManagerModal();
            this.showToast('已添加每日行程档案节点', 'success', { undo: true });
        },

        importPlanItemsToTrip(tripId) {
            const trip = (AppState.trips || []).find(t => t.id === tripId);
            if (!trip) return;
            const selId = document.getElementById('tripImportPlanSelect')?.value || '';
            const plan = (AppState.travelPlans || []).find(p => p.id === selId) || (AppState.travelPlans || [])[0];
            if (!plan) {
                this.showToast('请先在「旅行计划与预算管家」创建一份旅行计划', 'warning');
                return;
            }
            const sortedItems = this.sortPlannerItems(plan.items || []);
            if (!sortedItems.length) {
                this.showToast(`计划「${plan.title}」中暂无具体行程条目可导入`, 'warning');
                return;
            }
            trip.dailyLogs = Array.isArray(trip.dailyLogs) ? trip.dailyLogs : [];
            const existSourceIds = new Set(trip.dailyLogs.map(l => l.sourcePlanItemId).filter(Boolean));
            const existSigs = new Set(trip.dailyLogs.map(l => `${l.date || ''}|${l.place || ''}|${l.hotel || ''}|${l.transport || ''}|${l.summary || ''}`));

            const newLogs = [];
            let skipped = 0;
            for (const it of sortedItems) {
                if (it.id && existSourceIds.has(it.id)) {
                    skipped++;
                    continue;
                }
                const { startTime } = this.getPlannerItemTimes(it);
                const timeRange = this.formatPlannerTimeRange(it);
                const timePart = timeRange !== '--:--' ? timeRange : '';
                const cm = this.getPlannerCategoryMeta(it.cat);
                let place = '';
                let hotel = '';
                let transport = '';
                let summary = '';

                if (it.cat === 'transport') {
                    const routeStr = (it.fromPlace || it.toPlace) ? `${it.fromPlace || '待定'} → ${it.toPlace || '待定'}` : '';
                    place = [timePart, it.city || '', routeStr || it.title].filter(Boolean).join(' · ');
                    transport = [it.title, it.detail].filter(Boolean).join(' · ');
                    summary = it.note || '';
                } else if (it.cat === 'hotel') {
                    place = [timePart, it.city || '', `${cm.emoji} ${it.title}`].filter(Boolean).join(' · ');
                    hotel = [it.title, it.detail].filter(Boolean).join(' · ');
                    summary = it.note || '';
                } else {
                    place = [timePart, it.city || '', `${cm.emoji} ${it.title}`].filter(Boolean).join(' · ');
                    summary = [it.detail, it.note].filter(Boolean).join(' · ');
                }

                const sig = `${it.date || ''}|${place}|${hotel}|${transport}|${summary}`;
                if (existSigs.has(sig)) {
                    skipped++;
                    continue;
                }
                existSigs.add(sig);
                if (it.id) existSourceIds.add(it.id);
                newLogs.push({
                    id: 'tlog_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '_' + newLogs.length,
                    sourcePlanItemId: it.id || '',
                    date: it.date || '',
                    startTime: startTime || '99:99',
                    place,
                    hotel,
                    transport,
                    summary
                });
            }

            if (!newLogs.length) {
                this.showToast(`计划「${plan.title}」中的 ${sortedItems.length} 条行程已全部在本档案中，无需重复导入`, 'info');
                return;
            }

            UndoManager.record(`从计划「${plan.title}」导入 ${newLogs.length} 条具体行程`);
            trip.dailyLogs.push(...newLogs);
            AppState.markDirty();
            this.renderTripManagerModal();
            this.showToast(
                skipped > 0
                    ? `已从「${plan.title}」导入 ${newLogs.length} 条具体行程（已跳过 ${skipped} 条重复项）`
                    : `已从「${plan.title}」导入 ${newLogs.length} 条具体行程`,
                'success',
                { undo: true }
            );
        },

        deleteTripDailyLog(tripId, logId) {
            const trip = (AppState.trips || []).find(t => t.id === tripId);
            if (!trip || !Array.isArray(trip.dailyLogs)) return;
            UndoManager.record('删除每日行程节点');
            trip.dailyLogs = trip.dailyLogs.filter(l => l.id !== logId);
            AppState.markDirty();
            this.renderTripManagerModal();
        },
});
