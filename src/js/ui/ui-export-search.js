Object.assign(UI, {
        openExportModal() {
            this.updateSaveIndicators();
            this.updateJsonExportSizeHint();
            const posterCenterSelect = document.getElementById('posterCenterMode');
            if (posterCenterSelect) posterCenterSelect.value = AppState.mapCenterMode || 'pacific';
            document.getElementById('exportModal').classList.remove('hidden');
            this.renderPosterCanvas();
        },

        updateJsonExportSizeHint() {
            const mode = document.getElementById('jsonExportModeSelect')?.value || 'full';
            const hint = document.getElementById('jsonExportSizeHint');
            const btnSpan = document.querySelector('#btnDownloadJsonFile span');
            if (btnSpan) btnSpan.textContent = mode === 'slim' ? '保存轻量存档 (.json)' : '保存完整存档 (.json)';
            if (!hint) return;
            try {
                const slimBytes = JSON.stringify(AppState.buildSnapshot({ includePhotos: false })).length;
                const photoBytes = mode === 'full' ? Math.round(PhotoStore.estimateTotalBytes(AppState.getActivePhotoIds()) * 1.35) : 0;
                const totalBytes = slimBytes + photoBytes;
                hint.textContent = totalBytes >= 1048576
                    ? `预计 ${(totalBytes / 1048576).toFixed(2)} MB`
                    : `预计 ${Math.max(1, Math.round(totalBytes / 1024))} KB`;
            } catch (_) {
                hint.textContent = '';
            }
        },

        // 海报生成：支持太平洋/大西洋中心、标签碰撞防重叠、精选枢纽筛选与已解锁勋章印刻
        renderPosterCanvas() {
            const canvas = document.getElementById('posterPreviewCanvas');
            if (!canvas || typeof d3 === 'undefined') return;
            const ratioValue = document.getElementById('posterRatio')?.value || '16:10';
            const ratioMap = { '16:10':[1600,1000], '16:9':[1600,900], '9:16':[1080,1920], '3:4':[1200,1600] };
            const [W,H] = ratioMap[ratioValue] || ratioMap['16:10'];
            canvas.width = W; canvas.height = H;
            const ctx = canvas.getContext('2d');
            const theme = THEMES[AppState.theme] || THEMES.night;
            const isAirport = AppState.dataMode === 'airport';
            const airportMapColors = isAirport && AppState.theme === 'vintage' ? AIRPORT_MAP_COLORS.vintage : AIRPORT_MAP_COLORS;
            const visitedIsoSet = isAirport ? AppState.getAirportVisitedIsoSet() : AppState.getVisitedIsoSet();
            const provinceCodes = isAirport ? AppState.getAirportVisitedProvinceSet() : AppState.getVisitedProvinceSet();
            const mapVisitedIsoSet = new Set(visitedIsoSet);
            if (provinceCodes.size > 0 || mapVisitedIsoSet.has('344') || mapVisitedIsoSet.has('446')) mapVisitedIsoSet.add('156');
            const visitedCities = AppState.getMapVisitedCities();
            const flights = isAirport ? AppState.getFilteredFlights() : [];
            const airportsById = new Map();
            const airportFreq = new Map();
            if (isAirport) {
                for (const f of flights) {
                    for (const id of [f.fromAirportId, f.stopoverAirportId, f.toAirportId]) {
                        const a = id ? AppState.getAirportById(id) : null;
                        if (a) {
                            airportsById.set(a.id, a);
                            airportFreq.set(a.id, (airportFreq.get(a.id) || 0) + 1);
                        }
                    }
                }
                if (AppState.airportStatsYear === 'all' && AppState.tripFilter === 'all') for (const id of AppState.baseAirportIds || []) {
                    const a = AppState.getAirportById(id); if (a) airportsById.set(a.id,a);
                }
            }

            const bg = ctx.createLinearGradient(0,0,W,H);
            bg.addColorStop(0,theme.bgTop); bg.addColorStop(1,theme.bgBottom);
            ctx.fillStyle=bg; ctx.fillRect(0,0,W,H);
            const margin = Math.round(W * 0.045);
            const headerY = Math.round(H * 0.062);
            ctx.textAlign='left'; ctx.fillStyle=theme.isLight?'#451a03':'#fef3c7';
            ctx.font=`800 ${Math.max(28,Math.round(W*0.026))}px Inter, "Noto Sans SC", sans-serif`;
            ctx.fillText(isAirport ? '星迹 · 环球飞行日志' : '星迹 · 环球旅行足迹图鉴', margin, headerY);
            const subtitleInput = String(document.getElementById('posterSubtitle')?.value || '').trim();
            const fallbackSubtitle = isAirport ? 'STARPATH WORLD FLIGHT LOG' : 'STARPATH WORLD TRAVEL ATLAS';
            ctx.fillStyle=theme.isLight?'#785b3c':'#94a3b8';
            ctx.font=`500 ${Math.max(14,Math.round(W*0.0125))}px Inter, "Noto Sans SC", sans-serif`;
            ctx.fillText(`${subtitleInput || fallbackSubtitle}  ·  ${new Date().toLocaleDateString('zh-CN')}`, margin, headerY + Math.round(H*0.032));

            const showBadges = Boolean(document.getElementById('posterShowBadges')?.checked);
            const { unlockedBadges } = AchievementEngine.compute();
            const mapTop = Math.round(H * 0.155);
            const mapHeight = Math.round(H * (showBadges && unlockedBadges.length ? 0.56 : 0.60));
            const mapWidth = W - margin * 2;
            const drawCurrent = Boolean(document.getElementById('posterCurrentView')?.checked && MapEngine.canvas);
            const centerMode = document.getElementById('posterCenterMode')?.value || AppState.mapCenterMode || 'pacific';
            const centerRotateLon = centerMode === 'atlantic' ? -15 : -150;

            if (drawCurrent) {
                ctx.save();
                const radius = Math.min(28, Math.round(W * 0.018));
                ctx.beginPath();
                if (ctx.roundRect) ctx.roundRect(margin, mapTop, mapWidth, mapHeight, radius);
                else ctx.rect(margin, mapTop, mapWidth, mapHeight);
                ctx.clip();
                ctx.fillStyle = theme.oceanOuter;
                ctx.fillRect(margin, mapTop, mapWidth, mapHeight);
                const srcW = MapEngine.canvas.width, srcH = MapEngine.canvas.height;
                const scale = Math.min(mapWidth / srcW, mapHeight / srcH);
                const drawW = srcW * scale, drawH = srcH * scale;
                const drawX = margin + (mapWidth - drawW) / 2;
                const drawY = mapTop + (mapHeight - drawH) / 2;
                ctx.globalAlpha = 0.96;
                ctx.drawImage(MapEngine.canvas, drawX, drawY, drawW, drawH);
                ctx.restore();
            } else {
                const proj = d3.geoNaturalEarth1()
                    .scale(Math.min(mapWidth / 6.15, mapHeight / 2.3))
                    .translate([W/2, mapTop + mapHeight/2]).rotate([centerRotateLon,0,0]);
                const path = d3.geoPath(proj,ctx);
                ctx.beginPath(); path({type:'Sphere'}); ctx.fillStyle=theme.oceanInner; ctx.fill();
                ctx.strokeStyle=theme.landStroke; ctx.lineWidth=1.3; ctx.stroke();
                ctx.beginPath(); path(d3.geoGraticule10()); ctx.strokeStyle=theme.graticule; ctx.lineWidth=.7; ctx.stroke();
                for (const feat of MapEngine.countries) {
                    const lit=mapVisitedIsoSet.has(feat.normIso);
                    ctx.beginPath(); path(feat); ctx.fillStyle=lit?(isAirport?airportMapColors.countryFill:theme.visitedCountryFill):theme.landFill; ctx.fill();
                    ctx.strokeStyle=lit?(isAirport?airportMapColors.countryStroke:theme.visitedCountryStroke):theme.landStroke; ctx.lineWidth=lit?1.1:.65; ctx.stroke();
                }
                if (MapEngine.chinaProvinceFeatures?.length) {
                    for (const feature of MapEngine.chinaProvinceFeatures) {
                        const code=ProvinceHelper.getFeatureCode(feature);
                        if (!provinceCodes.has(code)) continue;
                        ctx.beginPath(); path(feature); ctx.fillStyle=isAirport?airportMapColors.provinceFill:(theme.visitedProvinceFill || theme.visitedCountryFill); ctx.fill();
                    }
                }
                if (MapEngine.chinaProvincesMesh) {
                    const chinaLit=provinceCodes.size>0||mapVisitedIsoSet.has('156');
                    ctx.beginPath(); path(MapEngine.chinaProvincesMesh); ctx.strokeStyle=chinaLit?(isAirport?airportMapColors.provinceStroke:theme.visitedProvinceStroke):theme.provinceStroke; ctx.lineWidth=.75; ctx.stroke();
                }

                const labelStrategy = document.getElementById('posterLabels')?.value || 'auto';
                const occupiedBoxes = [];
                const fontSize = Math.max(11, Math.round(W * 0.0085));
                const tryDrawPosterLabel = (x, y, text, color, bgCol) => {
                    ctx.font = `700 ${fontSize}px Inter, "Noto Sans SC", sans-serif`;
                    const tw = ctx.measureText(text).width;
                    const padX = 5, boxW = tw + padX * 2, boxH = fontSize + 8;
                    const bx = x + 6, by = y - boxH / 2;
                    for (const ob of occupiedBoxes) {
                        if (bx < ob.x + ob.w + 4 && bx + boxW + 4 > ob.x && by < ob.y + ob.h + 3 && by + boxH + 3 > ob.y) {
                            return false;
                        }
                    }
                    occupiedBoxes.push({ x: bx, y: by, w: boxW, h: boxH });
                    ctx.save();
                    ctx.fillStyle = bgCol;
                    MapEngine.roundRect(ctx, bx, by, boxW, boxH, 5);
                    ctx.fill();
                    ctx.fillStyle = color;
                    ctx.textBaseline = 'middle';
                    ctx.fillText(text, bx + padX, y + 0.5);
                    ctx.restore();
                    return true;
                };

                if (isAirport) {
                    if (AppState.airportArcsVisible) {
                        const allGeometry = MapEngine.getAirportRouteGeometryMap(AppState.getOrderedFlights());
                        const visibleFlightIds = new Set(flights.map(f => String(f.id)));
                        for (const group of allGeometry.groups) {
                            const groupFlights = group.flights.filter(f => visibleFlightIds.has(String(f.id)));
                            const visibleCount = groupFlights.length;
                            if (!visibleCount || !group.coordinates || group.coordinates.length < 2) continue;
                            let dominantFlight = groupFlights[0];
                            if (groupFlights.length > 1 && AppState.airportArcColorMode === 'airline') {
                                const counts = new Map();
                                for (const gf of groupFlights) {
                                    const al = AirlineRecognizer.normalizeAirlineName(gf.airline, gf.flightNumber) || gf.flightNumber || '';
                                    counts.set(al, (counts.get(al) || 0) + 1);
                                }
                                let bestAl = '', bestCnt = -1;
                                for (const [al, cnt] of counts.entries()) {
                                    if (cnt > bestCnt) { bestCnt = cnt; bestAl = al; }
                                }
                                dominantFlight = groupFlights.find(gf => (AirlineRecognizer.normalizeAirlineName(gf.airline, gf.flightNumber) || gf.flightNumber || '') === bestAl) || groupFlights[0];
                            }
                            const style = MapEngine.getAirportRouteVisualStyle(group.directionType, visibleCount, dominantFlight);
                            ctx.beginPath(); path({ type:'LineString', coordinates: group.coordinates });
                            ctx.strokeStyle = style.color;
                            ctx.lineWidth = visibleCount >= 5 ? 2.1 : (visibleCount >= 2 ? 1.65 : 1.3);
                            ctx.lineCap = 'round';
                            ctx.setLineDash(visibleCount >= 5 ? [] : (visibleCount >= 2 ? [6, 3] : [4, 4]));
                            ctx.stroke();
                            ctx.setLineDash([]);
                        }
                    }
                    const pts = [];
                    for (const airport of airportsById.values()) {
                        const pt=proj([airport.lon,airport.lat]); if(!pt)continue;
                        const isBase=(AppState.baseAirportIds||[]).includes(airport.id) || ['PVG','SHA'].includes(airport.iata);
                        const freq = airportFreq.get(airport.id) || 0;
                        const glow=ctx.createRadialGradient(pt[0],pt[1],.8,pt[0],pt[1],11);
                        glow.addColorStop(0,isBase?'rgba(52,211,153,.88)':'rgba(56,189,248,.9)');
                        glow.addColorStop(.45,isBase?'rgba(52,211,153,.32)':'rgba(56,189,248,.36)');
                        glow.addColorStop(1,'rgba(0,0,0,0)');
                        ctx.fillStyle=glow; ctx.beginPath(); ctx.arc(pt[0],pt[1],11,0,Math.PI*2); ctx.fill();
                        ctx.beginPath(); ctx.arc(pt[0],pt[1],isBase?4.2:3.8,0,Math.PI*2); ctx.fillStyle=isBase?'#d1fae5':'#eff6ff'; ctx.fill();
                        ctx.strokeStyle=isBase?'#34d399':'#38bdf8'; ctx.lineWidth=1.4; ctx.stroke();
                        pts.push({ airport, x: pt[0], y: pt[1], priority: (isBase ? 1000 : 0) + freq });
                    }
                    if (labelStrategy !== 'none') {
                        pts.sort((a, b) => b.priority - a.priority);
                        const listToLabel = labelStrategy === 'hubs' ? pts.filter((p, idx) => p.priority >= 3 || idx < 12) : pts;
                        for (const item of listToLabel) {
                            tryDrawPosterLabel(item.x, item.y, item.airport.iata || item.airport.city || item.airport.name, '#dbeafe', 'rgba(3, 17, 31, .82)');
                        }
                    }
                } else {
                    const pairs=MapEngine.getArcPairs();
                    for(const [a,b,transport] of pairs){
                        const modeSpec = TRANSPORT_MODES[transport || ''] || TRANSPORT_MODES[''];
                        ctx.beginPath();path({type:'LineString',coordinates:[[a.lon,a.lat],[b.lon,b.lat]]});
                        ctx.strokeStyle=theme.arcColor;ctx.lineWidth=1.65;
                        ctx.setLineDash(modeSpec.dash || []);ctx.stroke();ctx.setLineDash([]);
                    }
                    const pts = [];
                    for(const city of visitedCities){
                        const pt=proj([city.lon,city.lat]);if(!pt)continue;
                        const isHome = city.id === AppState.homeCityId;
                        const visitsCount = AppState.getVisitRecords(city.id).length;
                        const g=ctx.createRadialGradient(pt[0],pt[1],1,pt[0],pt[1],14);g.addColorStop(0,isHome?theme.cityHome:theme.cityVisitedGlow);g.addColorStop(1,'rgba(0,0,0,0)');
                        ctx.fillStyle=g;ctx.beginPath();ctx.arc(pt[0],pt[1],14,0,Math.PI*2);ctx.fill();
                        ctx.beginPath();ctx.arc(pt[0],pt[1],4,0,Math.PI*2);ctx.fillStyle=theme.cityVisitedCore;ctx.fill();
                        pts.push({ city, x: pt[0], y: pt[1], priority: (isHome ? 1000 : 0) + (city.hub ? 50 : 0) + visitsCount * 5 });
                    }
                    if (labelStrategy !== 'none') {
                        pts.sort((a, b) => b.priority - a.priority);
                        const listToLabel = labelStrategy === 'hubs' ? pts.filter((p, idx) => p.priority >= 50 || idx < 12) : pts;
                        for (const item of listToLabel) {
                            tryDrawPosterLabel(item.x, item.y, item.city.name, theme.labelText, theme.labelBg);
                        }
                    }
                }
            }

            // 已解锁成就印章条
            if (showBadges && unlockedBadges.length > 0) {
                const stampY = mapTop + mapHeight + Math.round(H * 0.028);
                const topStamps = unlockedBadges.slice(0, 7).map(b => `✦ ${b.title}`);
                ctx.save();
                ctx.textAlign = 'center';
                ctx.font = `600 ${Math.max(12, Math.round(W * 0.0105))}px Inter, "Noto Sans SC", sans-serif`;
                ctx.fillStyle = theme.isLight ? '#92400e' : '#fcd34d';
                ctx.fillText(topStamps.join('    ·    '), W / 2, stampY);
                ctx.restore();
            }

            let stats;
            if (isAirport) {
                let km=0; const countries=new Set();
                for (const f of flights) {
                    const a=AppState.getAirportById(f.fromAirportId), b=AppState.getAirportById(f.toAirportId);
                    km += Number(f.mileageKm)>0 ? Number(f.mileageKm) : (a&&b ? (f.stopoverAirportId && AppState.getAirportById(f.stopoverAirportId) ? GeoUtils.distanceKm(a.lon,a.lat,AppState.getAirportById(f.stopoverAirportId).lon,AppState.getAirportById(f.stopoverAirportId).lat) + GeoUtils.distanceKm(AppState.getAirportById(f.stopoverAirportId).lon,AppState.getAirportById(f.stopoverAirportId).lat,b.lon,b.lat) : GeoUtils.distanceKm(a.lon,a.lat,b.lon,b.lat)) : 0);
                }
                for (const apt of airportsById.values()) {
                    const rk = AppState.getRegionStatKey('', apt.country);
                    if (rk) countries.add(rk);
                }
                stats=[
                    {label:'累计航班次数',val:String(flights.length)},
                    {label:'飞过机场',val:String(airportsById.size)},
                    {label:'国家 / 地区',val:String(countries.size)},
                    {label:'累计飞行里程',val:`${Math.round(km).toLocaleString()} km`}
                ];
            } else {
                const countries=new Set(),continents=new Set();
                for(const c of visitedCities){const rk=AppState.getRegionStatKey(c.iso,c.country);if(rk)countries.add(rk);if(c.continent)continents.add(c.continent);}
                const home=AppState.getCityById(AppState.homeCityId)||visitedCities[0];let km=0;
                if(home && AppState.arcMode==='hub') {
                    for(const c of visitedCities) if(c.id!==home.id) km+=GeoUtils.distanceKm(home.lon,home.lat,c.lon,c.lat);
                } else {
                    const seq=AppState.cityTripFilter!=='all'
                        ? [AppState.getCityById(AppState.homeCityId), ...AppState.getFilteredVisitEvents().map(event=>event.city)].filter(Boolean)
                        : AppState.getRouteCitySequence();
                    for(let i=0;i<seq.length-1;i++)km+=GeoUtils.distanceKm(seq[i].lon,seq[i].lat,seq[i+1].lon,seq[i+1].lat);
                }
                const contMax = continents.has('南极洲') ? 7 : 6;
                stats=[
                    {label:'已点亮城市',val:String(visitedCities.length)},
                    {label:'抵达国家 / 地区',val:String(countries.size)},
                    {label:'跨越大洲',val:`${continents.size} / ${contMax}`},
                    {label:'累计探索里程',val:`${Math.round(km).toLocaleString()} km`}
                ];
            }
            const cardH=Math.round(H*.105), barY=H-cardH-Math.round(H*.058);
            ctx.fillStyle=theme.isLight?'rgba(255,250,240,.89)':'rgba(15,23,42,.82)';
            MapEngine.roundRect(ctx,margin,barY,W-margin*2,cardH,Math.round(W*.014));ctx.fill();
            ctx.strokeStyle=theme.labelBorder;ctx.lineWidth=1.3;ctx.stroke();
            const colW=(W-margin*2)/stats.length;
            stats.forEach((st,i)=>{
                const cx=margin+colW*i+colW/2;ctx.textAlign='center';ctx.fillStyle=theme.cityVisitedGlow;
                ctx.font=`700 ${Math.max(22,Math.round(W*.022))}px Inter,"Noto Sans SC",sans-serif`;
                ctx.fillText(st.val,cx,barY+cardH*.48);
                ctx.fillStyle=theme.isLight?'#785b3c':'#94a3b8';ctx.font=`500 ${Math.max(12,Math.round(W*.012))}px "Noto Sans SC",sans-serif`;
                ctx.fillText(st.label,cx,barY+cardH*.78);
            });
            const posterPrivacy = Boolean(document.getElementById('posterPrivacyMode')?.checked);
            const signature = posterPrivacy ? '' : String(document.getElementById('posterSignature')?.value||'').trim();
            if(signature){ctx.textAlign='right';ctx.fillStyle=theme.isLight?'#785b3c':'#94a3b8';ctx.font=`500 ${Math.max(12,Math.round(W*.011))}px "Noto Sans SC",sans-serif`;ctx.fillText(signature,W-margin,H-Math.round(H*.02));}
            ctx.textAlign='left';
        },

        downloadPoster() {
            try {
                const canvas = document.getElementById('posterPreviewCanvas');
                const link = document.createElement('a');
                link.download = `星迹${AppState.dataMode === 'airport' ? '飞行日志' : '旅行足迹'}海报_${GeoUtils.getLocalDateStr()}.png`;
                link.href = canvas.toDataURL('image/png');
                link.click();
                this.showToast('高清旅行纪念海报已开始下载！', 'success');
            } catch (e) {
                this.showToast('海报导出失败，请重试', 'warning');
            }
        },

        // 导出 .json 存档文件（支持「含高清相片完整备份」与「仅纯文本轻量备份」，从 IndexedDB 完整无损读取原图）
        async downloadJsonFile() {
            try {
                AppState.commitSave(true);
                const mode = document.getElementById('jsonExportModeSelect')?.value || 'full';
                const includePhotos = mode !== 'slim';
                const photoMap = includePhotos ? await PhotoStore.exportAllFullMap(AppState.getActivePhotoIds()) : null;
                const dataStr = JSON.stringify(AppState.buildSnapshot({ includePhotos, photoMap }), null, 2);
                const blob = new Blob([dataStr], { type: 'application/json;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `星迹旅行地图${includePhotos ? '完整存档' : '轻量备份'}_${GeoUtils.getLocalDateStr()}.json`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(() => URL.revokeObjectURL(url), 5000);
                AppState.markJsonBackupExported();
                this.showToast(
                    includePhotos
                        ? '完整存档 (.json) 已下载（含城市、航班与全部高清相片），下次可直接读取恢复！'
                        : '轻量备份 (.json) 已下载（含全部城市、手账文字与航班记录，不含照片原图）！',
                    'success'
                );
            } catch (e) {
                this.showToast('导出存档文件失败，请尝试复制 JSON 文本', 'warning');
            }
        },

        // 导入（覆盖或合并）后的统一全量 UI & 缓存同步
        afterDataImported(toastMsg) {
            if (this._walletRenderCache) this._walletRenderCache.clear();
            AppState.focusedAirlineName = '';
            AppState.pruneOrphanPhotos();
            const bpNameEl = document.getElementById('bpPassengerName');
            if (bpNameEl) bpNameEl.value = AppState.bpPassengerName || 'STARPATH TRAVELER';
            const walletNameEl = document.getElementById('walletPassengerNameInput');
            if (walletNameEl) walletNameEl.value = AppState.bpPassengerName || 'STARPATH TRAVELER';
            if (this.setBoardingPassStyle) this.setBoardingPassStyle(AppState.bpDefaultStyle || 'airline', false);
            this.syncDataModeLayout();
            this.applyThemeVisuals();
            this.updateHeaderMeta();
            this.updateStats();
            this.updateToolbarStates();
            this.updateCountryFilterOptions();
            this.renderCityList();
            this.renderAirportSidebar();
            if (AppState.selectedCityId && AppState.getCityById(AppState.selectedCityId)) {
                this.renderDetailDrawer(AppState.getCityById(AppState.selectedCityId));
            }
            if (this.renderAirlineLegendCard) this.renderAirlineLegendCard();
            if (this.updateJsonExportSizeHint) this.updateJsonExportSizeHint();
            this.renderPosterCanvas();
            if (toastMsg) this.showToast(toastMsg, 'success', { undo: true });
        },

        // 统一事务性执行 JSON 存档导入/合并（含版本兼容提示、导入前恢复点、失败自动无损回滚）
        executeValidatedJsonImport(parsed, sourceLabel = '文件') {
            const checked = AppState.validateAndMigrateSnapshot(parsed);
            if (!checked.ok) {
                this.showToast(`存档校验未通过（${checked.error}），当前现有存档未被修改`, 'warning', { duration: 5000 });
                return false;
            }
            const mode = document.getElementById('jsonImportModeSelect')?.value || 'replace';
            const runApply = () => {
                const rollbackSnap = AppState.buildSnapshot({ includePhotos: false });
                try {
                    StorageGuardian.pushSnapshot(`${sourceLabel}导入前自动恢复点`);
                    UndoManager.record(mode === 'merge' ? `${sourceLabel}合并前状态` : `${sourceLabel}导入前状态`);
                    if (mode === 'merge') {
                        const res = AppState.mergeImportedData(checked.data, true);
                        this.afterDataImported(`智能合并完成（v${checked.version}）！新增 ${res.addedCities} 城（+${res.addedVisits} 条到访）、+${res.addedFlights} 段新航班（去重补全 ${res.mergedFlights} 段）`);
                    } else {
                        AppState.applyImportedData(checked.data, true);
                        this.afterDataImported(`已成功恢复存档（v${checked.version}）！点亮 ${Object.keys(AppState.visited).length} 座城市 · ${AppState.flights.length} 段航班`);
                    }
                    return true;
                } catch (applyErr) {
                    console.error('导入执行中途异常，自动回滚至导入前状态:', applyErr);
                    try { AppState.applyImportedData(rollbackSnap, false); } catch (_) {}
                    this.showToast(`导入过程中发生异常（${applyErr?.message || '数据结构错误'}），已自动保留原有存档`, 'warning', { duration: 6000 });
                    return false;
                }
            };

            if (checked.isFutureVersion) {
                this.openConfirm(
                    '检测到更新版本的存档文件',
                    `${checked.warnings.join('；')}。为防丢弃未知新字段，建议先升级程序再导入。是否仍按兼容模式${mode === 'merge' ? '合并' : '覆盖'}导入？（导入前会自动创建本地恢复点）`,
                    runApply
                );
                return true;
            }
            return runApply();
        },

        handleImportFile(event) {
            const file = event.target.files && event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onerror = () => {
                event.target.value = '';
                this.showToast('读取存档文件失败，请确认文件未被占用或损坏，当前数据未受影响', 'warning');
            };
            reader.onabort = () => {
                event.target.value = '';
                this.showToast('已取消文件读取，当前存档保持不变', 'info');
            };
            reader.onload = (e) => {
                try {
                    const parsed = JSON.parse(e.target.result);
                    this.executeValidatedJsonImport(parsed, '文件');
                } catch (err) {
                    this.showToast('JSON 文件内容损坏或格式无效，当前现有存档未被覆盖', 'warning', { duration: 5000 });
                } finally {
                    event.target.value = '';
                }
            };
            try {
                reader.readAsText(file);
            } catch (err) {
                event.target.value = '';
                this.showToast('无法启动文件读取，请重试', 'warning');
            }
        },

        async copyJsonBackup() {
            const photoMap = await PhotoStore.exportAllFullMap(AppState.getActivePhotoIds());
            const text = JSON.stringify(AppState.buildSnapshot({ includePhotos: true, photoMap }), null, 2);
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            try {
                document.execCommand('copy');
                this.showToast('已复制完整 JSON 存档文本到剪贴板', 'success');
            } catch (e) {
                this.showToast('复制失败，请使用「保存完整存档 (.json)」', 'warning');
            } finally {
                document.body.removeChild(ta);
            }
        },

        applyPastedJson() {
            const raw = document.getElementById('importJsonTextarea').value.trim();
            if (!raw) {
                this.showToast('请先粘贴 JSON 备份内容', 'warning');
                return;
            }
            try {
                const parsed = JSON.parse(raw);
                const ok = this.executeValidatedJsonImport(parsed, '粘贴');
                if (ok) document.getElementById('importJsonBox').classList.add('hidden');
            } catch (e) {
                this.showToast('JSON 格式解析失败，请检查粘贴内容是否完整，当前存档未被覆盖', 'warning');
            }
        },

        // ================= 5 大陈列馆一键导出高清 PNG 纪念图引擎 =================
        _createHdPosterCanvas(w, h) {
            const scale = 2;
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(w * scale);
            canvas.height = Math.round(h * scale);
            const ctx = canvas.getContext('2d');
            ctx.scale(scale, scale);
            // 深邃星空渐变背景 + 顶部微光
            const bg = ctx.createLinearGradient(0, 0, w, h);
            bg.addColorStop(0, '#071022');
            bg.addColorStop(0.55, '#0b1730');
            bg.addColorStop(1, '#050b18');
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, w, h);
            const glow = ctx.createRadialGradient(w * 0.16, 40, 10, w * 0.16, 40, w * 0.55);
            glow.addColorStop(0, 'rgba(56, 189, 248, 0.13)');
            glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
            ctx.fillStyle = glow;
            ctx.fillRect(0, 0, w, h);
            return { canvas, ctx };
        },

        _drawPosterRoundRect(ctx, x, y, w, h, r) {
            const rr = Math.min(r, w / 2, h / 2);
            ctx.beginPath();
            ctx.moveTo(x + rr, y);
            ctx.arcTo(x + w, y, x + w, y + h, rr);
            ctx.arcTo(x + w, y + h, x, y + h, rr);
            ctx.arcTo(x, y + h, x, y, rr);
            ctx.arcTo(x, y, x + w, y, rr);
            ctx.closePath();
        },

        _fitCanvasText(ctx, text, maxW) {
            const s = String(text || '');
            if (ctx.measureText(s).width <= maxW) return s;
            let lo = 0, hi = s.length;
            while (lo < hi) {
                const mid = (lo + hi + 1) >> 1;
                if (ctx.measureText(s.slice(0, mid) + '…').width <= maxW) lo = mid;
                else hi = mid - 1;
            }
            return s.slice(0, lo) + '…';
        },

        _downloadCanvasPng(canvas, filename, toastLabel) {
            try {
                const url = canvas.toDataURL('image/png', 1.0);
                const a = document.createElement('a');
                a.href = url;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                a.remove();
                this.showToast(`已导出超清图片：${toastLabel}`, 'success');
            } catch (e) {
                this.showToast('导出高清图片失败，请稍后重试', 'warning');
            }
        },

        // ================= 全局快捷搜索中心 (Ctrl+K · 防抖 + 分组 + 最近搜索 + 中英/拼音首字母双向联动) =================
        _globalSearchScope: 'all',
        _globalSearchActiveIdx: 0,
        _globalSearchMatchedItems: [],
        _globalSearchDebounceTimer: null,
        RECENT_SEARCH_KEY: 'starpath_recent_searches_v1',

        // 常用中文城市拼音首字母速查表（配合城市英文名与机场联动，支持如 sh -> 上海/PVG/SHA、bj -> 北京/PEK/PKX）
        CITY_PINYIN_INITIALS: {
            '北京': 'bj', '上海': 'sh', '广州': 'gz', '深圳': 'sz', '杭州': 'hz', '南京': 'nj', '苏州': 'sz',
            '成都': 'cd', '重庆': 'cq', '西安': 'xa', '武汉': 'wh', '长沙': 'cs', '厦门': 'xm', '青岛': 'qd',
            '大连': 'dl', '沈阳': 'sy', '哈尔滨': 'heb', '长春': 'cc', '天津': 'tj', '济南': 'jn', '郑州': 'zz',
            '合肥': 'hf', '福州': 'fz', '泉州': 'qz', '宁波': 'nb', '无锡': 'wx', '温州': 'wz', '南昌': 'nc',
            '昆明': 'km', '贵阳': 'gy', '南宁': 'nn', '海口': 'hk', '三亚': 'sy', '桂林': 'gl', '丽江': 'lj',
            '大理': 'dl', '拉萨': 'ls', '乌鲁木齐': 'wlmq', '兰州': 'lz', '西宁': 'xn', '银川': 'yc', '呼和浩特': 'hhht',
            '太原': 'ty', '石家庄': 'sjz', '珠海': 'zh', '佛山': 'fs', '东莞': 'dg', '香港': 'xg hk', '澳门': 'am mo',
            '台北': 'tb tp', '高雄': 'gx khh', '台中': 'tz', '东京': 'dj tyo', '大阪': 'db osa', '京都': 'jd kyo',
            '札幌': 'zz spk', '福冈': 'fg fuk', '冲绳': 'cs oka', '首尔': 'se sel', '釜山': 'fs pus', '济州': 'jz cju',
            '新加坡': 'xjp sin', '曼谷': 'mg bkk', '吉隆坡': 'jlp kul', '伦敦': 'ld lon', '巴黎': 'bl par',
            '纽约': 'ny nyc', '洛杉矶': 'lsj lax', '旧金山': 'jjs sfo', '悉尼': 'xn syd', '墨尔本': 'meb mel',
            '迪拜': 'db dxb', '伊斯坦布尔': 'ystbe ist', '法兰克福': 'flkf fra', '阿姆斯特丹': 'ams ams', '苏黎世': 'sls zrh'
        },

        getRecentSearches() {
            try {
                const raw = window.localStorage.getItem(this.RECENT_SEARCH_KEY);
                const list = raw ? JSON.parse(raw) : [];
                return Array.isArray(list) ? list.filter(x => typeof x === 'string' && x.trim()).slice(0, 6) : [];
            } catch (_) { return []; }
        },

        saveRecentSearch(term) {
            const q = String(term || '').trim();
            if (!q || q.length > 40) return;
            try {
                const prev = this.getRecentSearches().filter(x => x.toLowerCase() !== q.toLowerCase());
                prev.unshift(q);
                window.localStorage.setItem(this.RECENT_SEARCH_KEY, JSON.stringify(prev.slice(0, 6)));
            } catch (_) {}
        },

        clearRecentSearches() {
            try { window.localStorage.removeItem(this.RECENT_SEARCH_KEY); } catch (_) {}
        },

        renderGlobalSearchRecentBar() {
            const bar = document.getElementById('globalSearchRecentBar');
            if (!bar) return;
            const qRaw = String(document.getElementById('globalSearchInput')?.value || '').trim();
            const recents = this.getRecentSearches();
            if (qRaw || !recents.length) {
                bar.classList.add('hidden');
                return;
            }
            bar.classList.remove('hidden');
            bar.innerHTML = `<span class="text-slate-400 text-[10px] shrink-0"><i class="fa-solid fa-clock-rotate-left mr-1"></i>最近搜索：</span>`
                + recents.map(r => `<button type="button" data-recent-q="${this.escapeHtml(r)}" class="px-2 py-0.5 rounded-full glass-subtle hover:bg-white/10 text-slate-200 text-[11px] transition">${this.escapeHtml(r)}</button>`).join('')
                + `<button id="btnClearRecentSearches" type="button" class="ml-auto text-[10px] text-slate-400 hover:text-rose-300 transition">清空</button>`;
        },

        _buildCitySearchTokens(city) {
            if (!city) return { en: '', py: '' };
            const en = String(city.en || '').trim();
            const enInitials = en ? en.split(/[\s\-']+/).map(w => w[0] || '').join('').toLowerCase() : '';
            const pyMap = this.CITY_PINYIN_INITIALS[city.name] || '';
            return { en, py: `${pyMap} ${enInitials}`.trim() };
        },

        openGlobalSearchModal() {
            const modal = document.getElementById('globalSearchModal');
            if (!modal) return;
            document.getElementById('headerCollectionsPopover')?.classList.add('hidden');
            modal.classList.remove('hidden');
            this._globalSearchActiveIdx = 0;
            this.renderGlobalSearchRecentBar();
            this.renderGlobalSearchResults();
            const inp = document.getElementById('globalSearchInput');
            if (inp) {
                setTimeout(() => { inp.focus(); inp.select(); }, 30);
            }
        },

        getGlobalModuleCatalog() {
            return [
                { title: '旅行档案管理系统', sub: '唯一 tripId 统管每次旅行、每日行程志与汇总统计', kw: '旅行管理 档案 行程 trip', icon: 'fa-folder-tree text-emerald-300', run: () => this.openTripManagerModal() },
                { title: '旅行计划与预算管家', sub: '分时行程表、多币种实时汇率换算人民币、人均/总花费切换、高德/Google地图跳转与行李清单', kw: '计划 预算 攻略 行李 签证 待办 汇率 地图 budget plan', icon: 'fa-table-list text-sky-300', run: () => this.openTripPlannerModal() },
                { title: '电子旅行纪念册生成器', sub: '融合地图、拍立得、登机牌与游记，可翻页浏览与导出整本长卷', kw: '纪念册 电子书 画册 photobook book', icon: 'fa-book-open-reader text-amber-300', run: () => this.openTravelPhotobookModal() },
                { title: '主题探索集邮册（含自定义专题）', sub: '邮轮海港、枢纽/小众机场、主题乐园、世界遗产与自定义收藏册', kw: '集邮册 港口 邮轮 乐园 世遗 遗产 机场 专题', icon: 'fa-book-bookmark text-rose-300', run: () => this.openThemeCollectionsModal() },
                { title: '电子护照与出入境章馆', sub: '仿真护照签证页与出入境印章记录', kw: '护照 签证 入境章 出境 passport', icon: 'fa-passport text-sky-300', run: () => this.openPassportModal() },
                { title: '全球拍立得光影墙', sub: '按大洲、国家与年份浏览城市旅行拍立得照片', kw: '光影墙 照片 相册 拍立得 gallery photo', icon: 'fa-images text-pink-300', run: () => this.openPhotoGalleryModal() },
                { title: '全部登机牌票夹陈列馆', sub: '折扇、叠放与平铺票夹，支持按年份一键导出高清双列长图', kw: '登机牌 机票 票夹 wallet boarding pass', icon: 'fa-ticket text-cyan-300', run: () => this.openBoardingPassWalletModal() },
                { title: '大屏全景航班列表', sub: '宽幅倒序展示全部航班记录、航空照片按钮与快捷操作', kw: '全部航班 大屏 航班列表 flights', icon: 'fa-list-check text-sky-300', run: () => this.openAllFlightsFullscreenModal() },
                { title: '单次旅程游记时间轴长图', sub: '智能串联单次出行的城市与航段并生成竖版时间轴长图', kw: '游记 时间轴 长图 timeline', icon: 'fa-timeline text-teal-300', run: () => this.openTripTimelineModal() },
                { title: '年度活跃热力年历', sub: '365 天旅行与飞行活跃度日历矩阵', kw: '热力图 年历 日历 heatmap', icon: 'fa-calendar-days text-amber-300', run: () => this.openActivityHeatmapModal() },
                { title: '年度星迹总结报告', sub: '年度涉足国家/地区与大洲、飞行里程及珍藏海报', kw: '年度报告 总结 wrapped 年报', icon: 'fa-wand-magic-sparkles text-violet-300', run: () => this.openWrappedModal() },
                { title: '极值足迹与成就勋章馆', sub: '东西南北最远极值点与环球旅行/飞行勋章墙', kw: '成就 勋章 极值 奖杯 badge', icon: 'fa-trophy text-amber-300', run: () => this.openAchievementsModal() },
                { title: '航空影像典藏馆', sub: '集中陈列实拍登机牌、Flight Log 与自拍飞机照片', kw: '航空影像 flightlog 拍机 飞机照', icon: 'fa-camera-retro text-violet-300', run: () => this.openAviationGalleryModal() },
                { title: '全球民航机型收集图鉴册', sub: '波音、空客、中国商飞等主流与传奇客机解锁进度', kw: '机型图鉴 客机 空客 波音 商飞 aircraft', icon: 'fa-plane-circle-check text-sky-300', run: () => this.openAircraftAtlasModal() },
                { title: '重逢老熟机 · 机号追踪档案', sub: '按飞机注册号统计同机多次重逢航段', kw: '重逢 老熟机 注册号 机号 tail', icon: 'fa-repeat text-orange-300', run: () => this.openReunionAircraftModal() },
                { title: '飞行数据深度可视化图表看板', sub: '历年趋势、月度分布、舱位与时刻统计看板', kw: '飞行统计 图表 看板 碳排放 chart', icon: 'fa-chart-pie text-cyan-300', run: () => this.openFlightChartsModal() },
                { title: '中国 34 省级行政区点亮图鉴', sub: '查看已点亮与未探索的中国省市区县进度', kw: '中国 省份 34省 省级版图', icon: 'fa-map-location-dot text-emerald-300', run: () => this.openProvinceAtlasModal() },
                { title: '导出高清海报 / JSON 备份与历史恢复点', sub: '生成世界足迹海报、导出导入存档、回滚本地历史快照', kw: '导出 海报 备份 存档 恢复 json', icon: 'fa-floppy-disk text-amber-300', run: () => this.openExportModal() },
                { title: '添加新航班记录', sub: '录入民航起降机场、航班号、机型、机号与航空影像', kw: '添加航班 新增航班 录入飞行', icon: 'fa-plane-departure text-cyan-300', run: () => this.openFlightModal() }
            ];
        },

        renderGlobalSearchResults() {
            const listEl = document.getElementById('globalSearchResultsList');
            const countEl = document.getElementById('globalSearchCountText');
            if (!listEl) return;
            this.renderGlobalSearchRecentBar();
            const qRaw = String(document.getElementById('globalSearchInput')?.value || '').trim();
            const q = qRaw.toLowerCase();
            const scope = this._globalSearchScope || 'all';
            const results = [];

            const isShortAscii = /^[a-z]{2,4}$/.test(q);
            const matchText = (...fields) => {
                if (!q) return true;
                return fields.some(f => String(f || '').toLowerCase().includes(q));
            };
            // 拼音首字母精确前缀匹配（避免 2 字母模糊命中无关长词）
            const matchInitials = (initialsStr) => {
                if (!isShortAscii || !initialsStr) return false;
                return String(initialsStr).toLowerCase().split(/\s+/).some(tok => tok && (tok === q || tok.startsWith(q)));
            };

            // 建立城市名 -> 英文/拼音双向映射，支持搜 Shanghai / sh 联动命中上海及 PVG/SHA 机场
            const cityAliasByName = new Map();
            const cityAliasByIata = new Map();
            const allCities = AppState.getAllCities();
            for (const c of allCities) {
                const tok = this._buildCitySearchTokens(c);
                const merged = `${c.name || ''} ${tok.en} ${c.kw || ''} ${tok.py}`.trim();
                if (c.name) cityAliasByName.set(c.name, { en: tok.en, py: tok.py, kw: c.kw || '', merged });
            }
            const getAirportEnriched = (a) => {
                if (!a) return { en: '', py: '', kw: '' };
                const byCity = a.city ? cityAliasByName.get(a.city) : null;
                return byCity || { en: '', py: this.CITY_PINYIN_INITIALS[a.city] || '', kw: '' };
            };

            // 1. 功能模块
            if (scope === 'all' || scope === 'module') {
                for (const m of this.getGlobalModuleCatalog()) {
                    if (matchText(m.title, m.sub, m.kw)) {
                        results.push({ group: '🧭 功能模块', cat: '功能模块', badgeCol: 'bg-violet-400/20 text-violet-200', icon: m.icon, title: m.title, sub: m.sub, run: m.run });
                        if (!q && results.length >= 8 && scope === 'all') break;
                    }
                }
            }

            // 2. 旅行档案与旅行计划
            if (scope === 'all' || scope === 'trip') {
                for (const t of (AppState.trips || [])) {
                    if (matchText(t.title, t.destination, t.startDate, t.endDate, t.notes)) {
                        results.push({
                            group: '🧳 旅行档案与计划',
                            cat: '旅行档案',
                            badgeCol: 'bg-emerald-400/20 text-emerald-200',
                            icon: 'fa-suitcase-rolling text-emerald-300',
                            title: t.title,
                            sub: `${t.startDate || '--'} ~ ${t.endDate || '--'} · ${t.destination || '独立旅行档案'}`,
                            run: () => this.openTripManagerModal(t.id)
                        });
                    }
                }
                for (const p of (AppState.travelPlans || [])) {
                    if (matchText(p.title, p.citiesText, p.startDate, p.endDate)) {
                        results.push({
                            group: '🧳 旅行档案与计划',
                            cat: '旅行计划',
                            badgeCol: 'bg-sky-400/20 text-sky-200',
                            icon: 'fa-table-list text-sky-300',
                            title: p.title,
                            sub: `预算 ${p.currency || '¥'}${(Number(p.totalBudget) || 0).toLocaleString()} · ${p.citiesText || '行程规划书'}`,
                            run: () => { this._activePlanId = p.id; this.openTripPlannerModal(); }
                        });
                    }
                }
            }

            // 3. 城市与国家/地区（支持中文、英文、关键词与拼音首字母，已点亮优先）
            if ((scope === 'all' || scope === 'place') && (q || scope === 'place')) {
                const matchedCities = [];
                for (const c of allCities) {
                    const tok = this._buildCitySearchTokens(c);
                    if (matchText(c.name, c.en, c.country, c.continent, c.kw) || matchInitials(tok.py)) {
                        const isVis = Boolean(AppState.visited[c.id]);
                        const isWish = Boolean(AppState.wishlist[c.id]);
                        const exactScore = (String(c.name || '').toLowerCase() === q || String(c.en || '').toLowerCase() === q) ? 2 : (isVis ? 1 : 0);
                        matchedCities.push({ c, isVis, isWish, score: exactScore });
                    }
                }
                matchedCities.sort((a, b) => b.score - a.score);
                for (const m of matchedCities.slice(0, scope === 'place' ? 40 : 12)) {
                    const { c, isVis, isWish } = m;
                    results.push({
                        group: '🌍 目的地城市',
                        cat: isVis ? '已点亮城市' : (isWish ? '心愿城市' : '目的地城市'),
                        badgeCol: isVis ? 'bg-amber-400/25 text-amber-200' : (isWish ? 'bg-pink-400/20 text-pink-200' : 'bg-slate-700/60 text-slate-300'),
                        icon: 'fa-location-dot ' + (isVis ? 'text-amber-300' : 'text-slate-400'),
                        title: `${c.name}${c.en ? ' · ' + c.en : ''}`,
                        sub: `${c.country} · ${c.continent}`,
                        run: () => {
                            if (AppState.dataMode !== 'city') this.toggleDataMode();
                            this.selectCity(c.id, true);
                        }
                    });
                }
            }

            // 4. 机场、航班号、飞机注册号、机型（机场与航班均关联城市中英文/拼音）
            if ((scope === 'all' || scope === 'aviation') && (q || scope === 'aviation')) {
                // 机场检索前置（如搜 Shanghai 或 PVG 立即定位机场）
                if (q) {
                    const matchedApts = [];
                    for (const a of AppState.getAllAirports()) {
                        const enr = getAirportEnriched(a);
                        const exactCode = (String(a.iata || '').toLowerCase() === q || String(a.icao || '').toLowerCase() === q);
                        if (exactCode || matchText(a.iata, a.icao, a.name, a.city, a.country, enr.en, enr.kw) || matchInitials(enr.py)) {
                            matchedApts.push({ a, score: exactCode ? 3 : (a.city && String(a.city).toLowerCase() === q ? 2 : 1) });
                        }
                    }
                    matchedApts.sort((x, y) => y.score - x.score);
                    for (const { a } of matchedApts.slice(0, 10)) {
                        results.push({
                            group: '✈️ 机场、航班与机队',
                            cat: '全球机场',
                            badgeCol: 'bg-indigo-400/20 text-indigo-200',
                            icon: 'fa-tower-observation text-indigo-300',
                            title: `${a.iata || a.icao || ''} · ${a.name}`,
                            sub: `${a.city || ''} · ${a.country || ''}${a.icao ? ' · ' + a.icao : ''}`,
                            run: () => {
                                if (AppState.dataMode !== 'airport') this.toggleDataMode();
                                MapEngine.flyTo(a.lon, a.lat, MapEngine.mode === '3d' ? 2.3 : 2.8);
                                this.openAirportDetailDrawer(a.id);
                            }
                        });
                    }
                }

                // 飞机注册号聚合检索
                const regMap = new Map();
                for (const f of (AppState.flights || [])) {
                    const reg = String(f.registration || '').trim().toUpperCase();
                    if (!reg) continue;
                    const rec = regMap.get(reg) || { reg, count: 0, model: f.aircraftModel || '', airline: f.airline || '' };
                    rec.count++;
                    regMap.set(reg, rec);
                }
                for (const r of regMap.values()) {
                    if (matchText(r.reg, r.model, r.airline)) {
                        results.push({
                            group: '✈️ 机场、航班与机队',
                            cat: r.count >= 2 ? '重逢机号' : '飞机注册号',
                            badgeCol: 'bg-orange-400/20 text-orange-200',
                            icon: 'fa-plane text-orange-300',
                            title: `机号 ${r.reg}${r.count >= 2 ? `（重逢 ${r.count} 次）` : ''}`,
                            sub: `${r.airline || '民航客机'} · ${r.model || '未知机型'}`,
                            run: () => this.openReunionAircraftModal(r.reg)
                        });
                    }
                }

                // 航班记录检索（同时支持起降城市英文与拼音首字母）
                let fltAdded = 0;
                for (const f of AppState.getOrderedFlights().slice().reverse()) {
                    const from = AppState.getAirportById(f.fromAirportId);
                    const to = AppState.getAirportById(f.toAirportId);
                    const fromEnr = getAirportEnriched(from);
                    const toEnr = getAirportEnriched(to);
                    if (matchText(f.flightNumber, f.airline, f.aircraftModel, f.registration, f.date, f.tripLabel, f.notes, from?.iata, from?.icao, from?.city, from?.name, fromEnr.en, to?.iata, to?.icao, to?.city, to?.name, toEnr.en) || matchInitials(fromEnr.py) || matchInitials(toEnr.py)) {
                        results.push({
                            group: '✈️ 机场、航班与机队',
                            cat: '历史航班',
                            badgeCol: 'bg-cyan-400/20 text-cyan-200',
                            icon: 'fa-ticket text-cyan-300',
                            title: `${f.flightNumber || '航班'} · ${from?.city || from?.iata || '?'} → ${to?.city || to?.iata || '?'}`,
                            sub: `${f.date || '--'} · ${f.airline || ''} · ${f.aircraftModel || ''} ${f.registration ? '· ' + f.registration : ''}`,
                            run: () => this.openBoardingPassModal(f.id)
                        });
                        if (++fltAdded >= 14) break;
                    }
                }

                // 机型图鉴检索
                if (q) {
                    let mdlAdded = 0;
                    for (const m of [...AIRCRAFT_MODEL_DATABASE, ...(AppState.customAircraftModels || [])]) {
                        const mObj = typeof m === 'string' ? { maker: '自定义', family: m, code: m, variants: [m] } : m;
                        if (matchText(mObj.family, mObj.maker, mObj.code, ...(mObj.variants || []))) {
                            results.push({
                                group: '✈️ 机场、航班与机队',
                                cat: '民航机型',
                                badgeCol: 'bg-sky-400/20 text-sky-200',
                                icon: 'fa-plane-circle-check text-sky-300',
                                title: `${mObj.maker || ''} ${mObj.family}`.trim(),
                                sub: `细分型号：${(mObj.variants || []).slice(0, 5).join(' / ') || mObj.family}`,
                                run: () => this.openAircraftAtlasModal()
                            });
                            if (++mdlAdded >= 8) break;
                        }
                    }
                }
            }

            // 5. 拍立得照片与主题集邮印章
            if ((scope === 'all' || scope === 'photo') && (q || scope === 'photo')) {
                const allPhotos = this.collectAllGalleryPhotos ? this.collectAllGalleryPhotos() : [];
                let phAdded = 0;
                for (const p of allPhotos) {
                    const enr = cityAliasByName.get(p.cityName);
                    if (matchText(p.caption, p.cityName, enr?.en, p.country, p.date, p.tripLabel, p.notes) || matchInitials(enr?.py)) {
                        results.push({
                            group: '📸 照片与主题集邮',
                            cat: '旅行照片',
                            badgeCol: 'bg-pink-400/20 text-pink-200',
                            icon: 'fa-camera text-pink-300',
                            title: p.caption || `${p.cityName} · 旅途拍立得`,
                            sub: `${p.cityName} (${p.country}) · ${p.date || '未标日期'}`,
                            run: () => this.openPhotoLightbox(p.src || p.thumbSrc, p.caption || p.cityName, `${p.cityName} · ${p.date || ''}`, { photoId: p.photoId, cityId: p.cityId })
                        });
                        if (++phAdded >= 10) break;
                    }
                }
                if (q) {
                    let stAdded = 0;
                    for (const col of this.evaluateThemeCollections()) {
                        for (const it of (col.resolved || col.items || [])) {
                            if (matchText(it.title, it.subtitle, it.region, col.name)) {
                                results.push({
                                    group: '📸 照片与主题集邮',
                                    cat: '主题集邮章',
                                    badgeCol: 'bg-rose-400/20 text-rose-200',
                                    icon: 'fa-stamp text-rose-300',
                                    title: `${it.unlocked ? '★ ' : ''}${it.title}`,
                                    sub: `${col.name} · ${it.region || ''} · ${it.firstDate ? '首次 ' + it.firstDate : '未点亮'}`,
                                    run: () => {
                                        this._activeThemeColKey = col.key;
                                        this.openThemeCollectionsModal();
                                        this.openThemeStampDetailModal(it.stampKey);
                                    }
                                });
                                if (++stAdded >= 8) break;
                            }
                        }
                        if (stAdded >= 8) break;
                    }
                }
            }

            this._globalSearchMatchedItems = results.slice(0, 60);
            if (countEl) {
                countEl.textContent = q ? `匹配到 ${this._globalSearchMatchedItems.length} 项相关档案与入口` : `快捷推荐 ${this._globalSearchMatchedItems.length} 项核心模块（支持中英文、拼音首字母、IATA/ICAO、航班号与机号）`;
            }

            if (!this._globalSearchMatchedItems.length) {
                listEl.innerHTML = `<div class="py-12 text-center text-slate-400">未找到与「${this.escapeHtml(qRaw)}」匹配的记录，换个关键词试试吧</div>`;
                return;
            }

            // 按大类分组渲染，同时保持全局索引 data-gsearch-idx 供键盘上下键顺畅切换
            let lastGroup = '';
            const htmlParts = [];
            this._globalSearchMatchedItems.forEach((it, idx) => {
                if (it.group && it.group !== lastGroup) {
                    lastGroup = it.group;
                    htmlParts.push(`<div class="px-2 pt-2 pb-1 text-[11px] font-bold text-slate-400 tracking-wide">${this.escapeHtml(it.group)}</div>`);
                }
                htmlParts.push(`
                    <button type="button" data-gsearch-idx="${idx}" class="gsearch-row w-full px-3 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left transition ${idx === this._globalSearchActiveIdx ? 'bg-sky-400/20 border border-sky-300/40' : 'hover:bg-white/8 border border-transparent'}">
                        <div class="flex items-center gap-3 min-w-0">
                            <div class="w-8 h-8 rounded-xl glass-subtle flex items-center justify-center shrink-0">
                                <i class="fa-solid ${it.icon} text-xs"></i>
                            </div>
                            <div class="min-w-0">
                                <div class="font-bold text-slate-100 truncate">${this.escapeHtml(it.title)}</div>
                                <div class="text-[11px] text-slate-400 truncate mt-0.5">${this.escapeHtml(it.sub)}</div>
                            </div>
                        </div>
                        <span class="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${it.badgeCol}">${this.escapeHtml(it.cat)}</span>
                    </button>
                `);
            });
            listEl.innerHTML = htmlParts.join('');
        },

        syncGlobalSearchActiveRow() {
            const rows = document.querySelectorAll('#globalSearchResultsList .gsearch-row');
            rows.forEach((r, idx) => {
                const active = idx === this._globalSearchActiveIdx;
                r.className = `gsearch-row w-full px-3 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left transition ${active ? 'bg-sky-400/20 border border-sky-300/40' : 'hover:bg-white/8 border border-transparent'}`;
                if (active) r.scrollIntoView({ block: 'nearest' });
            });
        },

        executeGlobalSearchItem(idx) {
            const item = (this._globalSearchMatchedItems || [])[idx];
            if (!item || typeof item.run !== 'function') return;
            const qRaw = String(document.getElementById('globalSearchInput')?.value || '').trim();
            if (qRaw) this.saveRecentSearch(qRaw);
            this.clearModalReturnStack(true);
            item.run();
        },

        renderLocalHistorySnapshots() {
            const corruptEl = document.getElementById('corruptedSaveAlert');
            const corruptTxt = document.getElementById('corruptedSaveAlertText');
            const cInfo = StorageGuardian.getCorruptedInfo();
            if (corruptEl) {
                corruptEl.classList.toggle('hidden', !cInfo);
                if (cInfo && corruptTxt) {
                    corruptTxt.textContent = `检测到本地异常存档（${GeoUtils.formatSavedTime(cInfo.isolatedAt)} · ${cInfo.reason}），已隔离保护且未覆盖原记录！`;
                }
            }
            const listEl = document.getElementById('localHistorySnapshotsList');
            if (!listEl) return;
            const list = StorageGuardian.getHistorySnapshots();
            if (!list.length) {
                listEl.innerHTML = '<div class="text-slate-500">每次手动保存或导入前会自动生成恢复点（保留最近 3 份）</div>';
                return;
            }
            listEl.innerHTML = list.map(item => `
                <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-950/45 border border-slate-700/45">
                    <div class="min-w-0 truncate">
                        <span class="text-amber-200 font-medium">${this.escapeHtml(item.label)}</span>
                        <span class="text-slate-400 ml-1.5">${this.escapeHtml(GeoUtils.formatSavedTime(item.savedAt))} · ${item.citiesCount} 城 / ${item.flightsCount} 段航班</span>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" data-restore-snap-id="${this.escapeHtml(item.id)}" class="px-2.5 py-0.5 rounded-lg bg-sky-400/20 hover:bg-sky-400/30 border border-sky-300/35 text-sky-200 text-[11px] font-semibold transition">一键回滚</button>
                        <button type="button" data-delete-snap-id="${this.escapeHtml(item.id)}" title="删除此恢复点并释放孤儿照片" class="px-1.5 py-0.5 rounded-lg glass-subtle hover:bg-rose-500/25 text-slate-400 hover:text-rose-200 text-[11px] transition"><i class="fa-solid fa-trash-can"></i></button>
                    </div>
                </div>
            `).join('');
        },
});
