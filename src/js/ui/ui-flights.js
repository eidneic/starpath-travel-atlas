Object.assign(UI, {
        _airlineManuallyEdited: false,
        _lastAutoAirline: '',
        _allianceManuallyEdited: false,
        _lastAutoAlliance: '',

        findRelatedFlightsForCity(city) {
            if (!city || !Array.isArray(AppState.flights) || !AppState.flights.length) return [];
            const cityNorm = String(city.name || '').trim().toLowerCase();
            const isAptForCity = (apt) => {
                if (!apt) return false;
                const matched = this.matchCityForAirport ? this.matchCityForAirport(apt) : null;
                if (matched && matched.id === city.id) return true;
                if (apt.city && cityNorm && String(apt.city).trim().toLowerCase() === cityNorm) return true;
                if (Number.isFinite(Number(apt.lon)) && Number.isFinite(Number(apt.lat))) {
                    return GeoUtils.distanceKm(city.lon, city.lat, Number(apt.lon), Number(apt.lat)) <= 85;
                }
                return false;
            };
            return AppState.flights.filter(f => {
                const a = AppState.getAirportById(f.fromAirportId);
                const b = AppState.getAirportById(f.toAirportId);
                const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                return isAptForCity(a) || isAptForCity(b) || isAptForCity(via);
            }).sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')) || String(y.time || '').localeCompare(String(x.time || '')));
        },

        renderCityRelatedFlights(city) {
            const sec = document.getElementById('cityRelatedFlightsSection');
            const list = document.getElementById('cityRelatedFlightsList');
            const countEl = document.getElementById('cityRelatedFlightsCount');
            if (!sec || !list) return;
            const related = this.findRelatedFlightsForCity(city);
            if (!related.length) {
                sec.classList.add('hidden');
                return;
            }
            sec.classList.remove('hidden');
            if (countEl) countEl.textContent = `${related.length} 段相关航程`;
            list.innerHTML = related.slice(0, 12).map(f => {
                const from = AppState.getAirportById(f.fromAirportId);
                const to = AppState.getAirportById(f.toAirportId);
                const route = `${from?.iata || from?.city || '?'} → ${to?.iata || to?.city || '?'}`;
                const airline = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber);
                const meta = [f.date || '日期未填', f.flightNumber, airline, f.aircraftModel].filter(Boolean).join(' · ');
                const hasRealBp = Boolean(f.boardingPassPhotoId && PhotoStore.has(f.boardingPassPhotoId));
                const hasLog = Boolean(f.flightLogPhotoId && PhotoStore.has(f.flightLogPhotoId));
                const hasPlane = Boolean(f.aircraftPhotoId && PhotoStore.has(f.aircraftPhotoId));
                return `<div class="glass-subtle rounded-xl px-2.5 py-2 flex items-center justify-between gap-2">
                    <div class="min-w-0 flex-1">
                        <div class="font-semibold text-cyan-100 truncate">${this.escapeHtml(route)}</div>
                        <div class="text-[9px] text-slate-400 truncate mt-0.5">${this.escapeHtml(meta)}</div>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                        <button type="button" data-city-flight-bp="${this.escapeHtml(f.id)}" class="px-1.5 py-1 rounded-lg ${hasRealBp ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/35' : 'bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'} text-[9px] transition"><i class="fa-solid fa-ticket mr-0.5"></i>${hasRealBp ? '实拍牌' : '登机牌'}</button>
                        ${hasLog ? `<button type="button" data-city-flight-log="${this.escapeHtml(f.id)}" title="查看 Flight Log" class="px-1.5 py-1 rounded-lg bg-violet-400/20 text-violet-200 text-[9px] transition"><i class="fa-solid fa-clipboard-list"></i></button>` : ''}
                        ${hasPlane ? `<button type="button" data-city-flight-plane="${this.escapeHtml(f.id)}" title="查看拍机照" class="px-1.5 py-1 rounded-lg bg-sky-400/20 text-sky-200 text-[9px] transition"><i class="fa-solid fa-jet-fighter"></i></button>` : ''}
                    </div>
                </div>`;
            }).join('') + (related.length > 12 ? `<div class="text-center text-[9px] text-slate-400 pt-1">仅展示最近 12 段（共 ${related.length} 段）</div>` : '');
        },

        // ================= 时光机回放一键录制动态轨迹视频 =================
        _tmRecorder: null,
        _tmRecChunks: [],
        _tmRecRaf: null,
        _tmRecCanvas: null,
        _tmRecMime: '',

        toggleRecordTimeMachineVideo() {
            if (this._tmRecorder && this._tmRecorder.state === 'recording') {
                this.finishTimeMachineRecording(true);
                return;
            }
            if (typeof MediaRecorder === 'undefined' || !MapEngine.canvas || typeof MapEngine.canvas.captureStream !== 'function') {
                this.showToast('当前浏览器环境不支持 Canvas 视频录制，请使用最新版 Chrome / Edge', 'warning');
                return;
            }
            // 若尚未处于回放，先开启时光机；若已在回放，从第 1 站重新完整开录
            if (!AppState.timeMachine.active) {
                this.toggleTimeMachine();
                if (!AppState.timeMachine.active) return;
            } else {
                this.seekTimeMachine(0);
            }

            const srcCanvas = MapEngine.canvas;
            const aspect = srcCanvas.width > 0 && srcCanvas.height > 0 ? (srcCanvas.width / srcCanvas.height) : (16 / 9);
            const recH = 720;
            const recW = Math.max(640, Math.round((recH * aspect) / 2) * 2);
            const recCanvas = document.createElement('canvas');
            recCanvas.width = recW;
            recCanvas.height = recH;
            const rctx = recCanvas.getContext('2d');
            this._tmRecCanvas = recCanvas;

            const mimeCandidates = [
                'video/mp4;codecs=avc1',
                'video/webm;codecs=vp9',
                'video/webm;codecs=vp8',
                'video/webm'
            ];
            const mimeType = mimeCandidates.find(m => {
                try { return MediaRecorder.isTypeSupported(m); } catch (_) { return false; }
            }) || '';
            this._tmRecMime = mimeType;

            const renderCompositeFrame = () => {
                if (!this._tmRecorder || this._tmRecorder.state !== 'recording') return;
                rctx.imageSmoothingEnabled = true;
                rctx.imageSmoothingQuality = 'high';
                rctx.drawImage(srcCanvas, 0, 0, recW, recH);

                // 叠加电影级字幕条与进度 HUD，让导出的视频自带完整旅程解说信息
                const title = document.getElementById('tmCityName')?.textContent || '星迹旅程回放';
                const meta = document.getElementById('tmMeta')?.textContent || '';
                const step = document.getElementById('tmStep')?.textContent || '';
                const tm = AppState.timeMachine;
                const ratio = tm.list.length > 0 ? Math.min(1, (tm.index + 1) / tm.list.length) : 0;

                // 左上角星迹水印角标
                rctx.fillStyle = 'rgba(8, 15, 32, 0.72)';
                rctx.beginPath();
                rctx.roundRect ? rctx.roundRect(22, 20, 290, 44, 12) : rctx.rect(22, 20, 290, 44);
                rctx.fill();
                rctx.fillStyle = '#fbbf24';
                rctx.font = 'bold 16px "Noto Sans SC", sans-serif';
                rctx.textBaseline = 'middle';
                rctx.textAlign = 'left';
                rctx.fillText('✦ 星迹 · 环球旅行轨迹回放', 36, 42);

                // 底部磨砂字幕卡
                const barW = Math.min(recW - 44, 680);
                const barX = (recW - barW) / 2;
                const barY = recH - 92;
                rctx.fillStyle = 'rgba(8, 15, 32, 0.82)';
                rctx.strokeStyle = 'rgba(251, 191, 36, 0.38)';
                rctx.lineWidth = 1.4;
                rctx.beginPath();
                rctx.roundRect ? rctx.roundRect(barX, barY, barW, 72, 16) : rctx.rect(barX, barY, barW, 72);
                rctx.fill();
                rctx.stroke();

                rctx.fillStyle = '#f8fafc';
                rctx.font = 'bold 18px "Noto Sans SC", sans-serif';
                rctx.fillText(title.slice(0, 34), barX + 20, barY + 26);
                rctx.fillStyle = '#94a3b8';
                rctx.font = '13px "Noto Sans SC", sans-serif';
                rctx.fillText(meta.slice(0, 48), barX + 20, barY + 49);

                rctx.textAlign = 'right';
                rctx.fillStyle = '#fbbf24';
                rctx.font = 'bold 14px monospace';
                rctx.fillText(step, barX + barW - 20, barY + 26);

                // 进度细条
                rctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
                rctx.fillRect(barX + 20, barY + 62, barW - 40, 4);
                rctx.fillStyle = '#fbbf24';
                rctx.fillRect(barX + 20, barY + 62, (barW - 40) * ratio, 4);

                this._tmRecRaf = requestAnimationFrame(renderCompositeFrame);
            };

            try {
                const stream = recCanvas.captureStream(60);
                const options = mimeType ? { mimeType, videoBitsPerSecond: 6000000 } : { videoBitsPerSecond: 6000000 };
                const recorder = new MediaRecorder(stream, options);
                this._tmRecChunks = [];
                recorder.ondataavailable = (ev) => {
                    if (ev.data && ev.data.size > 0) this._tmRecChunks.push(ev.data);
                };
                recorder.onstop = () => {
                    if (this._tmRecRaf) { cancelAnimationFrame(this._tmRecRaf); this._tmRecRaf = null; }
                    this.syncTimeMachineRecordBtn(false);
                    if (!this._tmRecChunks.length) return;
                    const ext = (this._tmRecMime && this._tmRecMime.includes('mp4')) ? 'mp4' : 'webm';
                    const blob = new Blob(this._tmRecChunks, { type: this._tmRecMime || 'video/webm' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `星迹轨迹动态回放_${GeoUtils.getLocalDateStr()}.${ext}`;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 5000);
                    this._tmRecChunks = [];
                    this.showToast(`🎬 动态轨迹短片 (.${ext}) 已录制完成并开始下载！`, 'success');
                };
                this._tmRecorder = recorder;
                recorder.start(200);
                this.syncTimeMachineRecordBtn(true);
                renderCompositeFrame();
                this.showToast('🔴 已开始录制高清回放视频，回放结束将自动保存下载（也可再次点击提前保存）', 'info');
            } catch (err) {
                console.warn('视频录制启动失败:', err);
                this.showToast('启动视频录制失败，请尝试使用最新版 Chrome / Edge 浏览器', 'warning');
            }
        },

        syncTimeMachineRecordBtn(recording) {
            const dot = document.getElementById('tmRecordDot');
            const txt = document.getElementById('tmRecordText');
            const btn = document.getElementById('btnRecordTimeMachine');
            if (!dot || !txt || !btn) return;
            if (recording) {
                dot.className = 'w-2 h-2 rounded-full bg-rose-500 rec-dot-pulse';
                txt.textContent = '保存视频';
                btn.className = 'px-2.5 py-1 rounded-lg bg-rose-500/30 hover:bg-rose-500/40 border border-rose-400/50 text-rose-100 text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap transition';
            } else {
                dot.className = 'w-1.5 h-1.5 rounded-full bg-rose-400';
                txt.textContent = '录制视频';
                btn.className = 'px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/35 text-amber-100 text-[10px] font-medium flex items-center gap-1 whitespace-nowrap transition';
            }
        },

        finishTimeMachineRecording(manual = false) {
            if (this._tmRecRaf) { cancelAnimationFrame(this._tmRecRaf); this._tmRecRaf = null; }
            if (this._tmRecorder && this._tmRecorder.state === 'recording') {
                try { this._tmRecorder.stop(); } catch (_) {}
            }
            this._tmRecorder = null;
            this.syncTimeMachineRecordBtn(false);
        },

        // 时间回放（支持拍立得相片展示与出行交通方式图标）
        refreshTimeMachineFilters(isAirport) {
            const raw = isAirport ? AppState.getOrderedFlights() : AppState.getOrderedVisitEvents();
            const years = [...new Set(raw.map(item => String(isAirport ? item.date || '' : item.visit?.date || '').slice(0,4)).filter(y => /^\d{4}$/.test(y)))].sort().reverse();
            const yearSelect = document.getElementById('tmYearSelect');
            const oldYear = yearSelect.value || 'all';
            yearSelect.innerHTML = '<option value="all">全部年份</option>' + years.map(y=>`<option value="${y}">${y} 年</option>`).join('');
            yearSelect.value = years.includes(oldYear) ? oldYear : 'all';
            const tripSelect = document.getElementById('tmTripSelect');
            const trips = [...new Set(raw.map(item => String(isAirport ? item.tripLabel || '' : item.visit?.tripLabel || '').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
            const oldTrip = tripSelect.value || 'all';
            tripSelect.innerHTML = '<option value="all">全部行程</option>' + trips.map(t=>`<option value="${this.escapeHtml(t)}">${this.escapeHtml(t)}</option>`).join('');
            tripSelect.value = trips.includes(oldTrip) ? oldTrip : 'all';
        },

        updateTimeMachineProgress() {
            const tm = AppState.timeMachine;
            const slider = document.getElementById('tmProgress');
            if (slider) { slider.max = String(Math.max(0, tm.list.length - 1)); slider.value = String(Math.min(tm.index, Math.max(0, tm.list.length - 1))); }
            const step = document.getElementById('tmStep');
            if (step && tm.list.length) step.textContent = `${Math.min(tm.index + 1, tm.list.length)}/${tm.list.length}`;
        },

        centerReplaySegment(from, to, zoom) {
            if (!from || !to || typeof d3 === 'undefined') return;
            const midpoint = d3.geoInterpolate([from.lon, from.lat], [to.lon, to.lat])(0.5);
            const tm = AppState.timeMachine;
            const previous = tm.lastCameraMidpoint;
            const shouldMove = !previous || GeoUtils.distanceKm(previous[0], previous[1], midpoint[0], midpoint[1]) > 450;
            if (shouldMove) MapEngine.flyTo(midpoint[0], midpoint[1], zoom);
            tm.lastCameraMidpoint = midpoint;
        },

        clearTimeMachineEffect() {
            const tm = AppState.timeMachine;
            if (tm.effectTimerId) { clearTimeout(tm.effectTimerId); tm.effectTimerId = null; }
        },

        handleTimeMachineFilterChange(which) {
            const tm = AppState.timeMachine;
            if (!tm.active) return;
            const isAirport = tm.mode === 'airport';
            const yearSelect = document.getElementById('tmYearSelect');
            const tripSelect = document.getElementById('tmTripSelect');
            const year = yearSelect.value || 'all';
            const trip = tripSelect.value || 'all';
            const raw = isAirport ? AppState.getOrderedFlights() : AppState.getOrderedVisitEvents();
            const items = raw.filter(item => {
                const date = String(isAirport ? item.date || '' : item.visit?.date || '');
                const label = String(isAirport ? item.tripLabel || '' : item.visit?.tripLabel || '');
                return (year === 'all' || date.slice(0,4) === year) && (trip === 'all' || label === trip);
            });
            if (!items.length) {
                if (which === 'year') yearSelect.value = tm.lastValidYear || 'all';
                else tripSelect.value = tm.lastValidTrip || 'all';
                this.showToast('该筛选条件下没有回放记录，已恢复上一个有效筛选', 'warning');
                return;
            }
            tm.lastValidYear = year; tm.lastValidTrip = trip;
            tm.list = items; tm.index = 0; tm.paused = false;
            if (tm.timerId) clearTimeout(tm.timerId); tm.timerId = null;
            this.clearTimeMachineEffect();
            MapEngine.timeMachinePath = null;
            document.getElementById('btnPauseTimeMachine').textContent = '暂停';
            this.updateTimeMachineProgress();
            this.playTimeMachineStep();
        },

        toggleTimeMachine() {
            if (AppState.timeMachine.active) { this.stopTimeMachine(); return; }
            const isAirport = AppState.dataMode === 'airport';
            this.refreshTimeMachineFilters(isAirport);
            const year = document.getElementById('tmYearSelect').value || 'all';
            const trip = document.getElementById('tmTripSelect').value || 'all';
            const raw = isAirport ? AppState.getOrderedFlights() : AppState.getOrderedVisitEvents();
            const items = raw.filter(item => {
                const date = String(isAirport ? item.date || '' : item.visit?.date || '');
                const label = String(isAirport ? item.tripLabel || '' : item.visit?.tripLabel || '');
                return (year === 'all' || date.slice(0,4) === year) && (trip === 'all' || label === trip);
            });
            if (!items.length) {
                this.showToast(isAirport ? '当前年份 / 行程筛选下没有航班记录' : '当前年份 / 行程筛选下没有城市到访记录', 'warning');
                return;
            }
            Object.assign(AppState.timeMachine, { active:true, paused:false, list:items, index:0, mode:isAirport?'airport':'city', speed:Number(document.getElementById('tmSpeedSelect').value)||1, lastCameraMidpoint:null, lastValidYear:year, lastValidTrip:trip });
            MapEngine.timeMachinePath = null;
            document.getElementById('timeMachineBanner').classList.remove('hidden');
            document.getElementById('btnPauseTimeMachine').textContent = '暂停';
            this.updateTimeMachineProgress();
            this.playTimeMachineStep();
        },

        playTimeMachineStep() {
            const tm = AppState.timeMachine;
            if (!tm.active || tm.paused) return;
            if (tm.timerId) clearTimeout(tm.timerId);
            this.clearTimeMachineEffect();
            if (tm.index >= tm.list.length) {
                const mode = tm.mode;
                const wasRecording = Boolean(this._tmRecorder && this._tmRecorder.state === 'recording');
                if (wasRecording) {
                    setTimeout(() => {
                        this.finishTimeMachineRecording(false);
                        this.stopTimeMachine();
                    }, 750);
                } else {
                    this.stopTimeMachine();
                    this.showToast(mode === 'airport' ? '航班时光机回放完成！' : '足迹时光机漫游完成！', 'success');
                }
                return;
            }
            const item = tm.list[tm.index];
            const duration = 1750 / tm.speed;
            const totalMs = 2600 / tm.speed;
            const started = performance.now();
            tm.stepStartedAt = started; tm.stepElapsed = 0; tm.stepTotalMs = totalMs;
            const polaroidWrap = document.getElementById('tmPolaroidWrap');
            const polaroidImg = document.getElementById('tmPolaroidImg');
            const tmIcon = document.getElementById('tmTransportIcon');

            if (tm.mode === 'airport') {
                polaroidWrap.classList.add('hidden');
                if (tmIcon) tmIcon.className = 'fa-solid fa-plane text-cyan-300 text-sm';
                const flight = item;
                const from = AppState.getAirportById(flight.fromAirportId);
                const to = AppState.getAirportById(flight.toAirportId);
                if (!from || !to) { tm.index++; this.playTimeMachineStep(); return; }
                const meta = [];
                if (flight.date) meta.push(flight.date); if (flight.time) meta.push(flight.time);
                if (flight.duration) meta.push(`飞行 ${flight.duration} 分钟`);
                const viaAirport = flight.stopoverAirportId ? AppState.getAirportById(flight.stopoverAirportId) : null;
                if (viaAirport) meta.push(`经停 ${viaAirport.iata || viaAirport.city || viaAirport.name}${flight.stopoverDuration ? ` · 停留 ${flight.stopoverDuration} 分钟` : ''}`);
                if (flight.airline) meta.push(AirlineRecognizer.normalizeAirlineName(flight.airline, flight.flightNumber));
                if (flight.aircraftModel) meta.push(flight.aircraftModel);
                if (flight.alliance) meta.push(flight.alliance); if (flight.tripLabel) meta.push(`行程：${flight.tripLabel}`);
                if (flight.registration) meta.push(`注册号 ${flight.registration}`);
                document.getElementById('tmCityName').textContent = `${flight.flightNumber || '航班'} · ${from.iata || from.name} → ${to.iata || to.name}`;
                document.getElementById('tmMeta').textContent = meta.join(' · ') || '航班行程';
                AppState.selectedAirportId = from.id;
                const routeGeometry = MapEngine.getAirportRouteGeometryMap(AppState.getOrderedFlights()).byFlightId.get(String(flight.id));
                const via = flight.stopoverAirportId ? AppState.getAirportById(flight.stopoverAirportId) : null;
                MapEngine.timeMachinePath = { from, to, points: via ? [from, via, to] : [from, to], coordinates: routeGeometry?.coordinates || null, directionType: routeGeometry?.directionType || 'away', kind:'airport', startTime:started, duration };
                this.centerReplaySegment(from, to, MapEngine.mode === '3d' ? 2.3 : 2.8);
                tm.effectTimerId = setTimeout(() => { tm.effectTimerId = null; if (tm.active && !tm.paused) SoundEngine.playSoftClick(); }, Math.min(1550, duration * .88));
            } else {
                const event = item;
                const city = event.city, visit = event.visit || {};
                const visits = AppState.getVisitRecords(city.id);
                const home = AppState.getCityById(AppState.homeCityId) || city;
                const prevCity = tm.index === 0 ? home : tm.list[tm.index - 1].city;
                const tSpec = TRANSPORT_MODES[visit.transport || ''] || TRANSPORT_MODES[''];
                if (tmIcon) tmIcon.className = `fa-solid ${tSpec.key ? tSpec.fa : 'fa-clock-rotate-left'} text-amber-300 text-sm`;
                const metaParts = [];
                if (tSpec.key) metaParts.push(`${tSpec.emoji} ${tSpec.label}`);
                if (visit.date) metaParts.push(`到访：${visit.date}`);
                if (Number(visit.days) > 0) metaParts.push(`停留 ${visit.days} 天`);
                if (visit.tripLabel) metaParts.push(`行程：${visit.tripLabel}`);
                if (visit.notes) metaParts.push(visit.notes);
                document.getElementById('tmCityName').textContent = `${city.name} · ${city.country} · 第 ${event.visitIndex + 1}/${visits.length} 次`;
                document.getElementById('tmMeta').textContent = metaParts.join(' · ') || '星迹旅程记忆';

                const photo = AppState.getCityLatestPhoto(city.id, event.visitIndex);
                if (photo && photo.dataUrl) {
                    polaroidImg.src = photo.dataUrl;
                    polaroidImg.dataset.caption = photo.caption || `${city.name} · ${visit.date || ''}`;
                    polaroidWrap.classList.remove('hidden');
                } else {
                    polaroidWrap.classList.add('hidden');
                }

                AppState.selectedCityId = city.id; AppState.activeJournalCityId = city.id; AppState.journalVisitIndex = event.visitIndex;
                if (prevCity && (prevCity.id !== city.id || tm.index > 0)) {
                    MapEngine.timeMachinePath = { from:prevCity, to:city, kind:'city', transport: visit.transport || '', startTime:started, duration };
                    this.centerReplaySegment(prevCity, city, MapEngine.mode === '3d' ? 2.0 : 2.5);
                } else {
                    MapEngine.timeMachinePath = null;
                    MapEngine.flyTo(city.lon, city.lat, MapEngine.mode === '3d' ? 2.0 : 2.5);
                }
                tm.effectTimerId = setTimeout(() => { tm.effectTimerId = null; if (tm.active && !tm.paused) { const theme=THEMES[AppState.theme]||THEMES.night; MapEngine.spawnCityCelebration(city.lon,city.lat,theme.cityVisitedGlow); SoundEngine.playSoftClick(); } }, Math.min(1650, duration * .92));
            }
            this.updateTimeMachineProgress();
            tm.timerId = setTimeout(() => { if (!tm.active || tm.paused) return; tm.index++; this.playTimeMachineStep(); }, totalMs);
        },

        togglePauseTimeMachine() {
            const tm = AppState.timeMachine;
            if (!tm.active) return;
            const now = performance.now();
            if (!tm.paused) {
                tm.stepElapsed = Math.min(tm.stepTotalMs, now - tm.stepStartedAt);
                tm.paused = true;
                this.clearTimeMachineEffect();
                if (tm.timerId) clearTimeout(tm.timerId);
                tm.timerId = null;
                if (MapEngine.timeMachinePath) MapEngine.timeMachinePath.pausedAt = now;
                document.getElementById('btnPauseTimeMachine').textContent = '继续';
            } else {
                tm.paused = false;
                if (MapEngine.timeMachinePath && MapEngine.timeMachinePath.pausedAt) {
                    MapEngine.timeMachinePath.startTime += now - MapEngine.timeMachinePath.pausedAt;
                    delete MapEngine.timeMachinePath.pausedAt;
                }
                tm.stepStartedAt = now - tm.stepElapsed;
                const remaining = Math.max(50, tm.stepTotalMs - tm.stepElapsed);
                tm.timerId = setTimeout(() => { if (tm.active && !tm.paused) { tm.index++; this.playTimeMachineStep(); } }, remaining);
                document.getElementById('btnPauseTimeMachine').textContent = '暂停';
            }
        },

        setTimeMachineSpeed(speed) {
            const tm = AppState.timeMachine;
            if (![0.5,1,2].includes(speed)) return;
            const oldSpeed = tm.speed || 1;
            tm.speed = speed;
            if (!tm.active) return;
            const now = performance.now();
            const oldStepTotal = tm.stepTotalMs || (2600 / oldSpeed);
            const oldElapsed = tm.paused ? tm.stepElapsed : Math.max(0, now - tm.stepStartedAt);
            const oldProgress = oldStepTotal > 0 ? Math.max(0, Math.min(1, oldElapsed / oldStepTotal)) : 0;
            if (tm.timerId) clearTimeout(tm.timerId);
            this.clearTimeMachineEffect();
            tm.timerId = null;
            tm.stepTotalMs = 2600 / speed;
            tm.stepElapsed = oldProgress * tm.stepTotalMs;
            tm.stepStartedAt = now - tm.stepElapsed;
            if (MapEngine.timeMachinePath) {
                const oldPathDuration = MapEngine.timeMachinePath.duration || (1750 / oldSpeed);
                const oldPathElapsed = MapEngine.timeMachinePath.pausedAt
                    ? Math.max(0, MapEngine.timeMachinePath.pausedAt - MapEngine.timeMachinePath.startTime)
                    : Math.max(0, now - MapEngine.timeMachinePath.startTime);
                const pathProgress = oldPathDuration > 0 ? Math.max(0, Math.min(1, oldPathElapsed / oldPathDuration)) : 0;
                MapEngine.timeMachinePath.duration = 1750 / speed;
                MapEngine.timeMachinePath.startTime = now - pathProgress * MapEngine.timeMachinePath.duration;
                if (tm.paused) MapEngine.timeMachinePath.pausedAt = now;
                else delete MapEngine.timeMachinePath.pausedAt;
            }
            if (!tm.paused) {
                tm.timerId = setTimeout(() => { if (tm.active && !tm.paused) { tm.index++; this.playTimeMachineStep(); } }, Math.max(50, tm.stepTotalMs - tm.stepElapsed));
            }
        },

        seekTimeMachine(index) {
            const tm = AppState.timeMachine;
            if (!tm.active || !Number.isFinite(index)) return;
            tm.index = Math.max(0, Math.min(tm.list.length - 1, Math.round(index)));
            tm.paused = false;
            if (tm.timerId) clearTimeout(tm.timerId);
            this.clearTimeMachineEffect();
            document.getElementById('btnPauseTimeMachine').textContent = '暂停';
            MapEngine.timeMachinePath = null;
            this.playTimeMachineStep();
        },

        stopTimeMachine() {
            const tm = AppState.timeMachine;
            tm.active = false; tm.paused = false;
            if (tm.timerId) { clearTimeout(tm.timerId); tm.timerId = null; }
            this.clearTimeMachineEffect();
            if (this._tmRecorder && this._tmRecorder.state === 'recording') {
                this.finishTimeMachineRecording(true);
            }
            MapEngine.timeMachinePath = null;
            document.getElementById('timeMachineBanner').classList.add('hidden');
        },

        openAirportRouteManager() {
            this.renderAirportRouteManager();
            document.getElementById('airportRouteModal').classList.remove('hidden');
        },

        closeAirportRouteManager() { this.closeModalById('airportRouteModal'); },

        renderAirportRouteManager() {
            const list = document.getElementById('airportRoutePlanList');
            const hint = document.getElementById('airportRoutePlanHint');
            if (!list) return;
            const flights = AppState.getOrderedFlights();
            if (hint) hint.textContent = `${flights.length} 条航班 · ${Array.isArray(AppState.flightRoutePlan) ? '手动排序' : '按起飞日期自动排序'}`;
            if (!flights.length) { list.innerHTML = '<div class="text-center text-xs text-slate-500 py-8">暂无航班记录</div>'; return; }
            list.innerHTML = flights.map((f,i) => {
                const from=AppState.getAirportById(f.fromAirportId), to=AppState.getAirportById(f.toAirportId), via=f.stopoverAirportId?AppState.getAirportById(f.stopoverAirportId):null;
                const route=`${from?.iata||from?.city||from?.name||'?'}${via?' → '+(via.iata||via.city||via.name)+'（经停）':''} → ${to?.iata||to?.city||to?.name||'?'}`;
                const meta=[f.date,f.time,f.flightNumber,AirlineRecognizer.normalizeAirlineName(f.airline,f.flightNumber)].filter(Boolean).join(' · ');
                return `<div class="glass-subtle rounded-xl p-2.5 flex items-center gap-2"><div class="w-6 text-center text-[10px] text-slate-500">${i+1}</div><div class="min-w-0 flex-1"><div class="text-[11px] text-cyan-100 font-semibold truncate">${this.escapeHtml(route)}</div><div class="text-[9px] text-slate-500 truncate mt-1">${this.escapeHtml(meta||'未填写日期')}</div></div><div class="flex gap-1"><button data-flight-route-action="up" data-index="${i}" class="w-7 h-7 rounded-lg glass-subtle ${i===0?'opacity-30':''}" ${i===0?'disabled':''} title="上移"><i class="fa-solid fa-chevron-up text-[9px]"></i></button><button data-flight-route-action="down" data-index="${i}" class="w-7 h-7 rounded-lg glass-subtle ${i===flights.length-1?'opacity-30':''}" ${i===flights.length-1?'disabled':''} title="下移"><i class="fa-solid fa-chevron-down text-[9px]"></i></button></div></div>`;
            }).join('');
        },

        moveAirportRouteFlight(index, delta) {
            const ids = AppState.getOrderedFlights().map(f=>String(f.id));
            const target = index + delta;
            if (index < 0 || target < 0 || index >= ids.length || target >= ids.length) return;
            [ids[index],ids[target]]=[ids[target],ids[index]];
            AppState.flightRoutePlan = ids; AppState.markDirty();
            this.renderAirportRouteManager(); this.renderAirportSidebar();
            this.showToast('已调整航班回放与显示顺序', 'success');
        },

        restoreAutomaticAirportRoute() {
            AppState.flightRoutePlan = null; AppState.markDirty();
            this.renderAirportRouteManager(); this.renderAirportSidebar();
            this.showToast('已恢复按起飞日期自动排序', 'success');
        },

        openAirportDetailDrawer(airportId) {
            const airport = AppState.getAirportById(airportId);
            if (!airport) return;
            AppState.selectedAirportId = airportId;
            document.getElementById('detailDrawer').classList.add('translate-x-[120%]');
            document.getElementById('airportStatsDrawer').classList.add('translate-x-[120%]');
            document.getElementById('btnRevealRightSidebar').classList.add('hidden');
            const drawer = document.getElementById('airportDetailDrawer');
            drawer.classList.remove('translate-x-[120%]');
            document.getElementById('airportDetailName').textContent = `${airport.iata ? airport.iata + ' · ' : ''}${airport.name}`;
            document.getElementById('airportDetailSub').textContent = `${airport.city || '城市未填写'} · ${airport.country || '国家未填写'}${airport.icao ? ' · ' + airport.icao : ''}${airport.custom ? ' · 自定义机场' : ''}`;
            document.getElementById('airportDetailCoords').textContent = GeoUtils.formatCoords(airport.lon, airport.lat);
            const aptTimeEl = document.getElementById('airportDetailLocalTime');
            if (aptTimeEl) aptTimeEl.textContent = GeoUtils.formatLocalTime(GeoUtils.estimateAirportTimezone(airport));
            document.getElementById('airportCustomActions').classList.toggle('hidden', !airport.custom);
            const related = (AppState.flights || []).filter(f => f.fromAirportId === airportId || f.toAirportId === airportId || f.stopoverAirportId === airportId);
            const takeoffs = related.filter(f => f.fromAirportId === airportId).length;
            const landings = related.filter(f => f.toAirportId === airportId).length;
            const stopovers = related.filter(f => f.stopoverAirportId === airportId).length;
            document.getElementById('airportDetailCounts').textContent = `${takeoffs} 次起飞 · ${landings} 次抵达 · ${stopovers} 次经停`;
            const isBase = (AppState.baseAirportIds || []).includes(airportId);
            const baseBtn = document.getElementById('btnToggleBaseAirport');
            baseBtn.textContent = isBase ? '取消大本营机场' : '设为大本营机场';
            baseBtn.className = isBase ? 'py-2 rounded-xl bg-emerald-400/25 border border-emerald-300/40 text-emerald-100 text-xs' : 'py-2 rounded-xl bg-emerald-400/15 border border-emerald-300/25 text-emerald-200 text-xs';
            // 机场详情 ↔ 所属城市手账双向一键跳转
            const jumpCityBtn = document.getElementById('btnAirportJumpToCity');
            const jumpCityText = document.getElementById('btnAirportJumpToCityText');
            const matchedCity = this.matchCityForAirport ? this.matchCityForAirport(airport) : null;
            if (jumpCityBtn) {
                if (matchedCity) {
                    jumpCityBtn.classList.remove('hidden');
                    jumpCityBtn.dataset.cityId = matchedCity.id;
                    const visitedMark = AppState.visited[matchedCity.id] ? '（已点亮）' : '（未点亮）';
                    if (jumpCityText) jumpCityText.textContent = `查看所属城市手账：${matchedCity.name}${visitedMark}`;
                } else {
                    jumpCityBtn.classList.add('hidden');
                    jumpCityBtn.dataset.cityId = '';
                }
            }
            const list = document.getElementById('airportDetailFlights');
            if (!related.length) list.innerHTML = '<div class="text-slate-500">暂无相关航班记录；可直接从此机场添加航班。</div>';
            else {
                const reunionMap = AppState.getReunionAircraftMap(AppState.flights);
                list.innerHTML = related.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).map(f => {
                    const from = AppState.getAirportById(f.fromAirportId), to = AppState.getAirportById(f.toAirportId);
                    const route = `${from?.iata || from?.city || from?.name || '?'} → ${to?.iata || to?.city || to?.name || '?'}`;
                    const meta = [f.date, f.time, f.flightNumber, AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber), f.aircraftModel, f.registration ? `机号 ${f.registration}` : ''].filter(Boolean).join(' · ');
                    const role = f.stopoverAirportId === airportId ? '经停' : (f.fromAirportId === airportId ? '起飞' : '抵达');
                    const normReg = AppState.normalizeTailReg(f.registration);
                    const rInfo = normReg ? reunionMap.get(normReg) : null;
                    const rBadge = (rInfo && rInfo.count >= 2)
                        ? `<button type="button" data-airport-flight-reunion="${this.escapeHtml(normReg)}" class="ml-1 px-1.5 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/35 text-amber-200 text-[8px] font-semibold">🔁 老熟机×${rInfo.count}</button>`
                        : '';
                    const hasRealBp = Boolean(f.boardingPassPhotoId && PhotoStore.get(f.boardingPassPhotoId));
                    const hasLog = Boolean(f.flightLogPhotoId && PhotoStore.get(f.flightLogPhotoId));
                    const hasPlane = Boolean(f.aircraftPhotoId && PhotoStore.get(f.aircraftPhotoId));
                    return `<div class="glass-subtle rounded-xl p-2.5 flex items-start justify-between gap-2"><div class="min-w-0 flex-1"><div class="text-[10px] text-cyan-100 font-semibold truncate">${this.escapeHtml(route)} <span class="text-emerald-300">· ${role}</span>${rBadge}</div><div class="text-[9px] text-slate-400 mt-1">${this.escapeHtml(meta || '未填写日期')}</div></div><div class="flex items-center gap-1 shrink-0 flex-wrap justify-end max-w-[185px]"><button data-airport-flight-bp="${this.escapeHtml(f.id)}" title="${hasRealBp ? '查看您上传的实拍登机牌（可切换自动生成）' : '查看自动生成电子登机牌'}" class="px-2 py-1 rounded-lg ${hasRealBp ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/35' : 'bg-amber-400/15 hover:bg-amber-400/25 text-amber-200'}"><i class="fa-solid fa-ticket mr-0.5"></i>${hasRealBp ? '实拍牌' : '登机牌'}</button>${hasLog ? `<button data-airport-flight-log="${this.escapeHtml(f.id)}" title="查看上传的 Flight Log" class="px-2 py-1 rounded-lg bg-violet-400/20 hover:bg-violet-400/30 border border-violet-300/30 text-violet-200"><i class="fa-solid fa-clipboard-list mr-0.5"></i>Flight Log</button>` : ''}${hasPlane ? `<button data-airport-flight-plane="${this.escapeHtml(f.id)}" title="查看自拍飞机照片" class="px-2 py-1 rounded-lg bg-sky-400/20 hover:bg-sky-400/30 border border-sky-300/30 text-sky-200"><i class="fa-solid fa-jet-fighter mr-0.5"></i>飞机照</button>` : ''}<button data-airport-flight-edit="${this.escapeHtml(f.id)}" class="px-2 py-1 rounded-lg bg-sky-400/15 text-sky-200">编辑</button></div></div>`;
                }).join('');
            }
        },

        closeAirportDetailDrawer() {
            document.getElementById('airportDetailDrawer').classList.add('translate-x-[120%]');
            AppState.selectedAirportId = null;
            if (AppState.dataMode === 'airport' && window.innerWidth >= 768) { document.getElementById('airportStatsDrawer').classList.remove('translate-x-[120%]'); document.getElementById('btnRevealRightSidebar').classList.add('hidden'); } else document.getElementById('btnRevealRightSidebar').classList.remove('hidden');
        },

        toggleBaseAirport(airportId = AppState.selectedAirportId) {
            const airport = AppState.getAirportById(airportId);
            if (!airport) return;
            const ids = new Set(AppState.baseAirportIds || []);
            if (ids.has(airportId)) ids.delete(airportId); else ids.add(airportId);
            AppState.baseAirportIds = [...ids];
            AppState.markDirty();
            this.openAirportDetailDrawer(airportId);
            this.renderAirportSidebar();
            this.updateStats();
            this.showToast(ids.has(airportId) ? `已将 ${airport.iata || airport.name} 设为大本营机场` : `已取消 ${airport.iata || airport.name} 的大本营标记`, 'success');
        },

        showRouteTooltip(routeHit, x, y) {
            const tip = document.getElementById('hoverTooltip');
            document.getElementById('tooltipPolaroid').classList.add('hidden');
            const pts = routeHit.points || [];
            const origin = pts[0];
            const dest = pts[pts.length - 1];
            const via = pts.length > 2 ? pts[1] : null;
            const routeTitle = via
                ? `${origin?.iata || origin?.city || '?'} → ${via?.iata || via?.city || '?'} → ${dest?.iata || dest?.city || '?'}`
                : `${origin?.iata || origin?.city || '?'} → ${dest?.iata || dest?.city || '?'}`;
            const count = routeHit.flights.length;
            const sorted = routeHit.flights.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
            const latest = sorted[0];
            let km = 0;
            if (origin && dest) {
                km = via
                    ? GeoUtils.distanceKm(origin.lon, origin.lat, via.lon, via.lat) + GeoUtils.distanceKm(via.lon, via.lat, dest.lon, dest.lat)
                    : GeoUtils.distanceKm(origin.lon, origin.lat, dest.lon, dest.lat);
            }
            const airlines = [...new Set(routeHit.flights.map(f => AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber)).filter(Boolean))];
            const subParts = [
                `${origin?.city || origin?.name || ''} → ${dest?.city || dest?.name || ''}`,
                km > 0 ? `约 ${km.toLocaleString()} km` : '',
                latest?.date ? `最近 ${latest.date}${latest.flightNumber ? ' ' + latest.flightNumber : ''}` : '',
                airlines.length ? airlines.slice(0, 2).join(' / ') : ''
            ].filter(Boolean);
            document.getElementById('tooltipName').textContent = routeTitle;
            document.getElementById('tooltipSub').textContent = subParts.join(' · ');
            const dot = document.getElementById('tooltipDot');
            dot.className = `w-2 h-2 rounded-full ${routeHit.directionType === 'toward' ? 'bg-indigo-400' : 'bg-sky-300'} shrink-0`;
            const status = document.getElementById('tooltipStatus');
            status.textContent = `执飞 ${count} 次`;
            status.className = 'text-[10px] px-1.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 shrink-0';
            tip.classList.remove('hidden');
            tip.style.left = `${Math.min(window.innerWidth - 260, x + 14)}px`;
            tip.style.top = `${Math.max(12, y - 58)}px`;
        },

        showAirportTooltip(airport, x, y) {
            const tip = document.getElementById('hoverTooltip');
            document.getElementById('tooltipPolaroid').classList.add('hidden');
            const isBase = (AppState.baseAirportIds || []).includes(airport.id);
            document.getElementById('tooltipName').textContent = `${airport.iata ? airport.iata + ' · ' : ''}${airport.name}`;
            document.getElementById('tooltipSub').textContent = `${airport.city || '城市未填写'} · ${airport.country || '国家未填写'} · ${GeoUtils.formatCoords(airport.lon, airport.lat)}${airport.icao ? ' · ' + airport.icao : ''}`;
            const dot = document.getElementById('tooltipDot');
            dot.className = `w-2 h-2 rounded-full ${isBase ? 'bg-emerald-400' : 'bg-sky-300'} shrink-0`;
            const status = document.getElementById('tooltipStatus');
            status.textContent = isBase ? '大本营机场' : (airport.custom ? '自定义机场' : '机场');
            status.className = `text-[10px] px-1.5 py-0.5 rounded-full ${isBase ? 'bg-emerald-400/20 text-emerald-300' : 'bg-sky-400/15 text-sky-200'} shrink-0`;
            tip.classList.remove('hidden');
            tip.style.left = `${Math.min(window.innerWidth - 250, x + 14)}px`;
            tip.style.top = `${Math.max(12, y - 54)}px`;
        },

        // 城市行程线路编排（支持每段独立切换出行交通方式）
        openRouteManager() {
            if (AppState.arcMode !== 'chrono') {
                AppState.arcMode = 'chrono';
                this.updateToolbarStates();
                this.updateStats();
            }
            const select = document.getElementById('routeStopSelect');
            const home = AppState.getCityById(AppState.homeCityId) || AppState.getAllCities().find(c => AppState.visited[c.id]);
            document.getElementById('routeStartName').textContent = home ? `${home.name} · ${home.country}` : '请先设置出发大本营';
            select.innerHTML = '<option value="">选择一个已点亮的城市作为下一站</option>';
            const options = AppState.getAllCities().filter(city => AppState.visited[city.id] || (home && city.id === home.id));
            for (const city of options) {
                const option = document.createElement('option');
                option.value = city.id;
                option.textContent = `${city.name} · ${city.country}${home && city.id === home.id ? '（出发地，可作为返程终点）' : ''}`;
                select.appendChild(option);
            }
            this.renderRoutePlanEditor();
            document.getElementById('routeModal').classList.remove('hidden');
        },

        closeRouteManager() {
            this.closeModalById('routeModal');
        },

        getEditableRouteStopIds() {
            if (Array.isArray(AppState.routePlan)) return [...AppState.routePlan];
            return AppState.getDateOrderedRouteStops().map(city => city.id);
        },

        renderRoutePlanEditor() {
            const list = document.getElementById('routePlanList');
            const home = AppState.getCityById(AppState.homeCityId) || AppState.getAllCities().find(c => AppState.visited[c.id]);
            const autoEvents = Array.isArray(AppState.routePlan) ? null : AppState.getDateOrderedRouteEvents();
            const stopIds = this.getEditableRouteStopIds();
            const stops = stopIds.map(id => AppState.getCityById(id)).filter(Boolean);
            const stopOccurrences = new Map();
            const modeHint = document.getElementById('routeModeHint');
            modeHint.textContent = Array.isArray(AppState.routePlan) ? '手动线路顺序（已保存到本地存档）' : '按日期自动排序（点击右侧交通方式可直接切换并转为手动编排）';
            list.innerHTML = '';

            if (!home) {
                list.innerHTML = '<div class="text-center text-xs text-slate-500 py-8">请先点亮至少一座城市，并将其设为出发大本营。</div>';
            } else {
                const makeRow = (number, city, isStart, index) => {
                    const row = document.createElement('div');
                    row.className = 'glass-subtle rounded-xl px-3 py-2.5 flex items-center gap-2';
                    const num = document.createElement('span');
                    num.className = `w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${isStart ? 'bg-emerald-400/20 text-emerald-300' : 'bg-sky-400/15 text-sky-200'}`;
                    num.textContent = String(number);
                    const info = document.createElement('div');
                    info.className = 'min-w-0 flex-1';
                    const name = document.createElement('div');
                    name.className = 'text-xs font-semibold truncate';
                    name.textContent = city.name;
                    const sub = document.createElement('div');
                    sub.className = 'text-[10px] text-slate-400 truncate';
                    let transportKey = '';
                    if (isStart) {
                        sub.textContent = `${city.country} · 固定出发点`;
                    } else {
                        const occurrence = (stopOccurrences.get(city.id) || 0) + 1;
                        stopOccurrences.set(city.id, occurrence);
                        const visit = autoEvents ? (autoEvents[index] && autoEvents[index].city.id === city.id ? autoEvents[index].visit : null) : AppState.getVisitRecords(city.id)[occurrence - 1];
                        transportKey = Array.isArray(AppState.routeTransports) && AppState.routeTransports[index] !== undefined
                            ? AppState.routeTransports[index]
                            : (visit?.transport || '');
                        const visitMeta = visit ? `第${occurrence}次到访${visit.date ? ` · ${visit.date}` : ''}${Number(visit.dayOrder) > 0 ? ` · 当天第${visit.dayOrder}站` : ''}${Number(visit.days) > 0 ? ` · ${visit.days}天` : ''}` : `线路第${occurrence}次经过`;
                        sub.textContent = `${city.country} · ${visitMeta}`;
                    }
                    info.append(name, sub);
                    row.append(num, info);
                    if (!isStart) {
                        const controls = document.createElement('div');
                        controls.className = 'flex items-center gap-1 shrink-0';
                        const tSpec = TRANSPORT_MODES[transportKey] || TRANSPORT_MODES[''];
                        const tBtn = document.createElement('button');
                        tBtn.type = 'button';
                        tBtn.dataset.routeAction = 'transport';
                        tBtn.dataset.index = String(index);
                        tBtn.title = `当前：${tSpec.label}（点击切换飞机/高铁/自驾/邮轮/徒步）`;
                        tBtn.className = 'px-2 h-7 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-amber-200 text-[10px] flex items-center gap-1';
                        tBtn.textContent = `${tSpec.emoji} ${tSpec.key ? tSpec.label.split('/')[0] : '星迹'}`;
                        controls.appendChild(tBtn);

                        const addAction = (action, iconClass, title, disabled) => {
                            const btn = document.createElement('button');
                            btn.type = 'button';
                            btn.dataset.routeAction = action;
                            btn.dataset.index = String(index);
                            btn.title = title;
                            btn.disabled = disabled;
                            btn.className = `w-7 h-7 rounded-lg glass-subtle flex items-center justify-center text-[10px] ${disabled ? 'opacity-25 cursor-not-allowed' : 'hover:bg-white/10'}`;
                            btn.innerHTML = `<i class="fa-solid ${iconClass}"></i>`;
                            controls.appendChild(btn);
                        };
                        addAction('up', 'fa-arrow-up', '上移', index === 0);
                        addAction('down', 'fa-arrow-down', '下移', index === stops.length - 1);
                        addAction('remove', 'fa-xmark text-rose-300', '移除此站', false);
                        row.appendChild(controls);
                    }
                    return row;
                };
                list.appendChild(makeRow(1, home, true, -1));
                stops.forEach((city, index) => list.appendChild(makeRow(index + 2, city, false, index)));
                if (!stops.length) {
                    const empty = document.createElement('div');
                    empty.className = 'text-center text-[11px] text-slate-500 py-4';
                    empty.textContent = '目前只有出发地。选择上方城市并添加，即可形成 A → B → C 的连续线路。';
                    list.appendChild(empty);
                }
            }

            const sequence = AppState.getRouteCitySequence();
            let total = 0;
            for (let i = 0; i < sequence.length - 1; i++) {
                total += GeoUtils.distanceKm(sequence[i].lon, sequence[i].lat, sequence[i + 1].lon, sequence[i + 1].lat);
            }
            document.getElementById('routeDistancePreview').textContent = `${total.toLocaleString()} km`;
        },

        ensureExplicitRoutePlan() {
            if (!Array.isArray(AppState.routePlan)) {
                const events = AppState.getDateOrderedRouteEvents();
                AppState.routePlan = events.map(ev => ev.city.id);
                AppState.routeTransports = events.map(ev => ev.visit?.transport || '');
            } else if (!Array.isArray(AppState.routeTransports) || AppState.routeTransports.length !== AppState.routePlan.length) {
                const prev = Array.isArray(AppState.routeTransports) ? AppState.routeTransports : [];
                AppState.routeTransports = AppState.routePlan.map((cid, idx) => prev[idx] !== undefined ? prev[idx] : (AppState.getVisitRecords(cid).at(-1)?.transport || ''));
            }
        },

        cycleRouteStopTransport(index) {
            this.ensureExplicitRoutePlan();
            if (index < 0 || index >= AppState.routePlan.length) return;
            const cur = AppState.routeTransports[index] || '';
            const next = TRANSPORT_ORDER[(TRANSPORT_ORDER.indexOf(cur) + 1) % TRANSPORT_ORDER.length];
            AppState.routeTransports[index] = next;
            const spec = TRANSPORT_MODES[next] || TRANSPORT_MODES[''];
            this.refreshRouteAfterEdit(`已将该段交通方式切换为「${spec.emoji} ${spec.label}」`);
        },

        refreshRouteAfterEdit(message) {
            AppState.arcMode = 'chrono';
            AppState.markDirty();
            this.updateToolbarStates();
            this.updateStats();
            this.renderRoutePlanEditor();
            if (message) this.showToast(message, 'success');
        },

        addRouteStop() {
            const select = document.getElementById('routeStopSelect');
            const transportSel = document.getElementById('routeStopTransportSelect');
            const cityId = select.value;
            const city = AppState.getCityById(cityId);
            if (!city) {
                this.showToast('请先选择一个已点亮的城市', 'warning');
                return;
            }
            this.ensureExplicitRoutePlan();
            AppState.routePlan.push(cityId);
            AppState.routeTransports.push(transportSel.value || '');
            select.value = '';
            this.refreshRouteAfterEdit(`已将「${city.name}」添加为线路下一站`);
        },

        moveRouteStop(index, delta) {
            this.ensureExplicitRoutePlan();
            const target = index + delta;
            if (index < 0 || target < 0 || index >= AppState.routePlan.length || target >= AppState.routePlan.length) return;
            [AppState.routePlan[index], AppState.routePlan[target]] = [AppState.routePlan[target], AppState.routePlan[index]];
            [AppState.routeTransports[index], AppState.routeTransports[target]] = [AppState.routeTransports[target], AppState.routeTransports[index]];
            this.refreshRouteAfterEdit('已调整行程站点顺序');
        },

        removeRouteStop(index) {
            this.ensureExplicitRoutePlan();
            if (index < 0 || index >= AppState.routePlan.length) return;
            const city = AppState.getCityById(AppState.routePlan[index]);
            UndoManager.record(city ? `移除线路站点「${city.name}」` : '移除线路站点');
            AppState.routePlan.splice(index, 1);
            AppState.routeTransports.splice(index, 1);
            this.refreshRouteAfterEdit(city ? `已从线路中移除「${city.name}」` : '已移除线路站点');
            this.showToast(city ? `已从线路中移除「${city.name}」` : '已移除线路站点', 'info', { undo: true });
        },

        generateRouteFromDates() {
            const events = AppState.getDateOrderedRouteEvents();
            AppState.routePlan = events.map(ev => ev.city.id);
            AppState.routeTransports = events.map(ev => ev.visit?.transport || '');
            this.refreshRouteAfterEdit('已按手账到访日期重新生成线路');
        },

        restoreAutomaticRoute() {
            AppState.routePlan = null;
            AppState.routeTransports = null;
            AppState.arcMode = 'chrono';
            AppState.markDirty();
            this.updateToolbarStates();
            this.updateStats();
            this.renderRoutePlanEditor();
            this.showToast('已恢复按到访日期自动排序', 'success');
        },

        clearRoutePlan() {
            UndoManager.record('清空行程后续站点');
            AppState.routePlan = [];
            AppState.routeTransports = [];
            AppState.arcMode = 'chrono';
            AppState.markDirty();
            this.updateToolbarStates();
            this.updateStats();
            this.renderRoutePlanEditor();
            this.showToast('已清空出发地之后的所有线路站点', 'info', { undo: true });
        },

        syncDataModeLayout() {
            const isAirport = AppState.dataMode === 'airport';
            document.getElementById('citySidebarHeader').classList.toggle('hidden', isAirport);
            document.getElementById('cityListContainer').classList.toggle('hidden', isAirport);
            document.getElementById('citySidebarFooter').classList.toggle('hidden', isAirport);
            document.getElementById('airportSidebarPanel').classList.toggle('hidden', !isAirport);
            document.getElementById('airportSidebarPanel').classList.toggle('flex', isAirport);
            document.getElementById('btnOpenRouteManager').classList.toggle('hidden', isAirport);
            document.getElementById('btnRandomCity').classList.toggle('hidden', isAirport);
            document.getElementById('btnAddCityMode').title = isAirport ? '在地图上拾取坐标并添加机场' : '在地图上拾取坐标并添加城市';
            document.getElementById('btnTimeMachine').title = isAirport ? '按起飞日期与时间回放航班' : '按到访日期回放旅行足迹';
            document.getElementById('dataModeLabel').textContent = isAirport ? '机场模式' : '城市模式';
            document.getElementById('dataModeIcon').className = isAirport ? 'fa-solid fa-plane' : 'fa-solid fa-city';
            document.getElementById('dataModeLabel').parentElement.classList.toggle('bg-cyan-400/15', isAirport);
            document.getElementById('btnSidebarAddCity').innerHTML = isAirport ? '<i class="fa-solid fa-plus mr-1"></i>添加机场' : '<i class="fa-solid fa-plus mr-1"></i>手动添加';
            this.updateStats(); this.updateHeaderMeta(); this.updateToolbarStates();
            this.renderCityList(); this.renderAirportSidebar();
            if (isAirport && window.innerWidth >= 768 && !AppState.selectedAirportId) { document.getElementById('airportStatsDrawer').classList.remove('translate-x-[120%]'); document.getElementById('btnRevealRightSidebar').classList.add('hidden'); }
            else if (!isAirport) document.getElementById('airportStatsDrawer').classList.add('translate-x-[120%]');
        },

        toggleDataMode() {
            this.stopTimeMachine();
            AppState.dataMode = AppState.dataMode === 'city' ? 'airport' : 'city';
            this.setAddCityMode(false);
            AppState.selectedAirportId = null;
            document.getElementById('detailDrawer').classList.add('translate-x-[120%]');
            document.getElementById('airportDetailDrawer').classList.add('translate-x-[120%]');
            document.getElementById('airportStatsDrawer').classList.toggle('translate-x-[120%]', AppState.dataMode !== 'airport' || window.innerWidth < 768);
            this.syncDataModeLayout();
            this.showToast(AppState.dataMode === 'airport' ? '已切换至机场航线模式' : '已切换至城市足迹模式', 'info');
        },

        refreshAirportStatsYearOptions() {
            const select = document.getElementById('airportStatsYear');
            if (!select) return;
            const current = AppState.airportStatsYear || 'all';
            const years = [...new Set((AppState.flights || []).map(f => String(f.date || '').slice(0,4)).filter(y => /^\d{4}$/.test(y)))].sort().reverse();
            select.innerHTML = '<option value="all">全部年份</option>' + years.map(y => `<option value="${y}">${y} 年</option>`).join('');
            select.value = years.includes(current) ? current : 'all';
            AppState.airportStatsYear = select.value;
            const tripSelect = document.getElementById('airportTripFilter');
            if (tripSelect) {
                const currentTrip = AppState.tripFilter || 'all';
                tripSelect.innerHTML = '<option value="all">全部行程</option>' + AppState.getTripLabels('airport').map(t=>`<option value="${this.escapeHtml(t)}">${this.escapeHtml(t)}</option>`).join('');
                tripSelect.value = AppState.getTripLabels('airport').includes(currentTrip) ? currentTrip : 'all';
                AppState.tripFilter = tripSelect.value;
            }
        },

        computeFlightKm(f) {
            if (Number(f.mileageKm) > 0) return Number(f.mileageKm);
            const a = AppState.getAirportById(f.fromAirportId);
            const b = AppState.getAirportById(f.toAirportId);
            const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
            if (!a || !b) return 0;
            return via
                ? GeoUtils.distanceKm(a.lon, a.lat, via.lon, via.lat) + GeoUtils.distanceKm(via.lon, via.lat, b.lon, b.lat)
                : GeoUtils.distanceKm(a.lon, a.lat, b.lon, b.lat);
        },

        renderAirportSidebar() {
            const list = document.getElementById('airportFlightList');
            const count = document.getElementById('airportListCount');
            if (!list || !count) return;
            this.refreshAirportStatsYearOptions();
            this.renderAirportStats();
            if (this.renderAirlineLegendCard) this.renderAirlineLegendCard();
            const fullModal = document.getElementById('allFlightsFullscreenModal');
            if (fullModal && !fullModal.classList.contains('hidden') && this.renderAllFlightsFullscreenList) {
                this.renderAllFlightsFullscreenList();
            }
            const used = AppState.getUsedAirports();
            const baseFiltered = AppState.getFilteredFlights();
            const reunionMap = AppState.getReunionAircraftMap(AppState.flights);
            const extraFilter = AppState.airportExtraFilter || 'all';
            const extraSelect = document.getElementById('airportExtraFilter');
            if (extraSelect && extraSelect.value !== extraFilter) extraSelect.value = extraFilter;
            const q = String(AppState.airportSearchQuery || '').trim().toLowerCase();
            let flights = baseFiltered.filter(f => {
                if (extraFilter !== 'all') {
                    const hasBp = Boolean(f.boardingPassPhotoId && PhotoStore.get(f.boardingPassPhotoId));
                    const hasLog = Boolean(f.flightLogPhotoId && PhotoStore.get(f.flightLogPhotoId));
                    const hasPlane = Boolean(f.aircraftPhotoId && PhotoStore.get(f.aircraftPhotoId));
                    if (extraFilter === 'has_bp' && !hasBp) return false;
                    if (extraFilter === 'has_log' && !hasLog) return false;
                    if (extraFilter === 'has_plane' && !hasPlane) return false;
                    if (extraFilter === 'has_any_media' && !(hasBp || hasLog || hasPlane)) return false;
                    if (extraFilter === 'reunion') {
                        const nr = AppState.normalizeTailReg(f.registration);
                        if (!nr || (reunionMap.get(nr)?.count || 0) < 2) return false;
                    }
                }
                if (!q) return true;
                const a = AppState.getAirportById(f.fromAirportId);
                const b = AppState.getAirportById(f.toAirportId);
                const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                const dispAirline = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber);
                const hay = [
                    f.flightNumber, dispAirline, f.airline, f.alliance, f.aircraftModel, f.registration,
                    f.cabinClass, f.seatNumber, f.livery, f.tripLabel, f.notes, f.date,
                    a?.iata, a?.icao, a?.name, a?.city, a?.country,
                    b?.iata, b?.icao, b?.name, b?.city, b?.country,
                    via?.iata, via?.name, via?.city
                ].filter(Boolean).join(' ').toLowerCase();
                return hay.includes(q);
            });

            const sortMode = AppState.airportSortBy || 'date_desc';
            if (sortMode === 'date_asc') {
                flights = flights.slice();
            } else if (sortMode === 'km_desc') {
                flights = flights.slice().sort((x, y) => this.computeFlightKm(y) - this.computeFlightKm(x));
            } else if (sortMode === 'dur_desc') {
                flights = flights.slice().sort((x, y) => (Number(y.duration) || 0) - (Number(x.duration) || 0) || (this.computeFlightKm(y) - this.computeFlightKm(x)));
            } else {
                flights = flights.slice().reverse();
            }

            const suffix = AppState.airportStatsYear === 'all' ? '' : ` · ${AppState.airportStatsYear} 年筛选`;
            count.textContent = `显示 ${flights.length} / ${AppState.flights.length} 段航班 · ${used.length} 座机场${suffix}`;
            list.innerHTML = '';
            if (!flights.length) {
                list.innerHTML = (q || extraFilter !== 'all')
                    ? `<div class="py-10 px-4 text-center text-xs text-slate-400 space-y-2"><i class="fa-solid fa-filter text-xl text-cyan-300/60"></i><div class="font-semibold text-slate-300">${q ? `未找到匹配「${this.escapeHtml(AppState.airportSearchQuery)}」的航班` : '当前筛选条件下暂无匹配航段'}</div><div class="text-[10px]">可切换上方素材/老熟机筛选或清空搜索词查看全部航班。</div></div>`
                    : `<div class="py-12 px-4 text-center text-xs text-slate-400 space-y-2"><i class="fa-solid fa-plane text-2xl text-cyan-300/60"></i><div class="font-semibold text-slate-300">还没有航班记录</div><div class="text-[10px]">点击“添加航班”，输入航班号与起降三字码（如 PVG → HND），即可自动识别航司并在地图生成航线。</div></div>`;
                return;
            }
            const frag = document.createDocumentFragment();
            for (const f of flights) {
                const a = AppState.getAirportById(f.fromAirportId), b = AppState.getAirportById(f.toAirportId);
                const row = document.createElement('div');
                row.className = 'glass-subtle rounded-2xl p-3 border border-slate-500/15';
                const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                const title = `${a ? (a.iata || a.name) : '未知机场'}${via ? ` → ${via.iata || via.name}（经停）` : ''} → ${b ? (b.iata || b.name) : '未知机场'}`;
                const dispAirline = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber);
                const sub = [f.date, f.time, f.flightNumber, dispAirline].filter(Boolean).join(' · ');
                const estKm = this.computeFlightKm(f);
                const normReg = AppState.normalizeTailReg(f.registration);
                const reunionInfo = normReg ? reunionMap.get(normReg) : null;
                const reunionBadgeHtml = (reunionInfo && reunionInfo.count >= 2)
                    ? `<button type="button" data-flight-action="reunion" data-reg="${this.escapeHtml(normReg)}" class="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-400/20 hover:bg-amber-400/35 border border-amber-300/40 text-amber-200 text-[9px] font-semibold align-middle transition" title="重逢老熟机！您已搭乘 ${this.escapeHtml(reunionInfo.reg)} 共 ${reunionInfo.count} 次，点击查看相遇档案">🔁 老熟机 ×${reunionInfo.count}</button>`
                    : '';
                const meta = [f.duration ? `${f.duration} 分钟` : '', estKm > 0 ? `${Math.round(estKm).toLocaleString()} km` : '', f.registration ? `注册号 ${f.registration}` : '', f.aircraftModel || '', f.alliance || '', f.cabinClass || '', f.seatNumber ? `座位 ${f.seatNumber}` : '', f.seatPreference ? `偏好 ${f.seatPreference}` : '', f.livery || '', via && f.stopoverDuration !== '' ? `经停 ${f.stopoverDuration} 分钟` : (via ? `经停 ${via.iata || via.name}` : ''), f.tripLabel ? `行程：${f.tripLabel}` : '', (f.aircraftAge !== '' && f.aircraftAge !== null && f.aircraftAge !== undefined && Number.isFinite(Number(f.aircraftAge))) ? `机龄 ${f.aircraftAge} 年` : ''].filter(Boolean).join(' · ');
                const hasRealBp = Boolean(f.boardingPassPhotoId && PhotoStore.has(f.boardingPassPhotoId));
                const hasLog = Boolean(f.flightLogPhotoId && PhotoStore.has(f.flightLogPhotoId));
                const hasPlane = Boolean(f.aircraftPhotoId && PhotoStore.has(f.aircraftPhotoId));
                const extraMediaBtns = (hasLog || hasPlane)
                    ? `<div class="flex gap-1">${hasLog ? `<button type="button" data-flight-action="viewlog" data-flight-id="${this.escapeHtml(f.id)}" class="px-2 h-6 rounded-lg bg-violet-400/15 hover:bg-violet-400/25 border border-violet-300/30 text-violet-200 text-[9px] transition" title="查看上传的 Flight Log"><i class="fa-solid fa-clipboard-list mr-0.5"></i>Flight Log</button>` : ''}${hasPlane ? `<button type="button" data-flight-action="viewplane" data-flight-id="${this.escapeHtml(f.id)}" class="px-2 h-6 rounded-lg bg-sky-400/15 hover:bg-sky-400/25 border border-sky-300/30 text-sky-200 text-[9px] transition" title="查看自拍的该架飞机照片"><i class="fa-solid fa-jet-fighter mr-0.5"></i>飞机照</button>` : ''}</div>`
                    : '';
                row.innerHTML = `<div class="flex items-start justify-between gap-2"><div class="min-w-0 flex-1"><div class="text-xs font-bold text-cyan-100 truncate">${this.escapeHtml(title)}${reunionBadgeHtml}</div><div class="text-[10px] text-slate-400 mt-1 truncate">${this.escapeHtml(sub || '未填写日期与航班信息')}</div>${meta ? `<div class="text-[10px] text-slate-500 mt-1">${this.escapeHtml(meta)}</div>` : ''}<div class="text-[10px] text-slate-500 mt-1 truncate">${this.escapeHtml((a?.city || '') + (a && b ? ' / ' : '') + (b?.city || ''))}</div></div><div class="flex flex-col items-end gap-1 shrink-0"><div class="flex gap-1"><button data-flight-action="boardingpass" data-flight-id="${this.escapeHtml(f.id)}" class="px-2 h-6 rounded-lg ${hasRealBp ? 'bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-400/35 text-emerald-200' : 'bg-amber-400/15 hover:bg-amber-400/25 text-amber-200'} text-[9px]" title="${hasRealBp ? '查看已上传实拍登机牌（支持切换自动生成）' : '查看自动生成电子登机牌'}"><i class="fa-solid fa-ticket mr-0.5"></i>${hasRealBp ? '登机牌·实拍' : '登机牌'}</button><button data-flight-action="return" data-flight-id="${this.escapeHtml(f.id)}" class="px-2 h-6 rounded-lg bg-cyan-400/15 hover:bg-cyan-400/25 text-cyan-200 text-[9px]" title="一键生成起降互换的返程航班">返程</button><button data-flight-action="nextleg" data-flight-id="${this.escapeHtml(f.id)}" class="px-2 h-6 rounded-lg bg-emerald-400/15 hover:bg-emerald-400/25 text-emerald-200 text-[9px]" title="以本段终点为起点续飞下一段">续飞</button></div>${extraMediaBtns}<div class="flex gap-1"><button data-flight-action="edit" data-flight-id="${this.escapeHtml(f.id)}" class="w-7 h-6 rounded-lg bg-sky-400/15 text-sky-200" title="编辑"><i class="fa-solid fa-pen text-[9px]"></i></button><button data-flight-action="delete" data-flight-id="${this.escapeHtml(f.id)}" class="w-7 h-6 rounded-lg bg-rose-400/10 text-rose-300" title="删除"><i class="fa-solid fa-trash text-[9px]"></i></button></div></div></div>`;
                frag.appendChild(row);
            }
            list.appendChild(frag);
        },

        exportFlightsCsv() {
            const headers = ['date','time','flightNumber','airline','alliance','duration','mileageKm','registration','aircraftModel','aircraftAge','cabinClass','seatNumber','seatPreference','livery','tripLabel','fromIata','fromAirportId','stopoverIata','stopoverAirportId','stopoverDuration','toIata','toAirportId','hasBoardingPassPhoto','hasFlightLogPhoto','hasAircraftPhoto','notes'];
            const rows = [headers.join(',')];
            const cell = value => '"' + String(value ?? '').replace(/"/g,'""') + '"';
            let mediaTotal = 0;
            for (const f of AppState.getOrderedFlights()) {
                const from = AppState.getAirportById(f.fromAirportId), to = AppState.getAirportById(f.toAirportId);
                const via = AppState.getAirportById(f.stopoverAirportId);
                const hasBp = Boolean(f.boardingPassPhotoId && PhotoStore.has(f.boardingPassPhotoId));
                const hasLog = Boolean(f.flightLogPhotoId && PhotoStore.has(f.flightLogPhotoId));
                const hasPlane = Boolean(f.aircraftPhotoId && PhotoStore.has(f.aircraftPhotoId));
                if (hasBp) mediaTotal++;
                if (hasLog) mediaTotal++;
                if (hasPlane) mediaTotal++;
                const values = {
                    ...f,
                    airline: AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber),
                    fromIata: from?.iata || '',
                    stopoverIata: via?.iata || '',
                    toIata: to?.iata || '',
                    hasBoardingPassPhoto: hasBp ? 'yes' : 'no',
                    hasFlightLogPhoto: hasLog ? 'yes' : 'no',
                    hasAircraftPhoto: hasPlane ? 'yes' : 'no'
                };
                rows.push(headers.map(h => cell(values[h])).join(','));
            }
            const blob = new Blob(['\ufeff' + rows.join('\r\n')], {type:'text/csv;charset=utf-8'});
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a'); link.href=url; link.download=`星迹航班日志_${GeoUtils.getLocalDateStr()}.csv`; document.body.appendChild(link); link.click(); document.body.removeChild(link); setTimeout(() => URL.revokeObjectURL(url), 5000);
            this.showToast(`已导出 ${AppState.flights.length} 条航班 CSV${mediaTotal > 0 ? `（含 ${mediaTotal} 份实拍附件状态标记；完整原图请使用 .json 完整存档备份）` : ''}`, 'success');
        },

        parseCsvText(text) {
            const rows = []; let row = [], cell = '', quoted = false;
            const src = String(text || '').replace(/^\uFEFF/, '');
            for (let i=0;i<src.length;i++) {
                const ch=src[i];
                if (quoted) {
                    if (ch === '"' && src[i+1] === '"') { cell += '"'; i++; }
                    else if (ch === '"') quoted=false;
                    else cell += ch;
                } else if (ch === '"') quoted=true;
                else if (ch === ',') { row.push(cell); cell=''; }
                else if (ch === '\n') { row.push(cell.replace(/\r$/,'')); rows.push(row); row=[]; cell=''; }
                else cell += ch;
            }
            if (cell.length || row.length) { row.push(cell.replace(/\r$/,'')); rows.push(row); }
            return rows.filter(r => r.some(v => String(v).trim()));
        },

        // 外部航班日志多格式智能兼容导入（支持航旅纵横、飞常准、Flighty、MyFlightradar24、App in the Air、OpenFlights 等）
        importFlightsCsv(event) {
            const file = event.target.files && event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = e => {
                try {
                    const rows = this.parseCsvText(e.target.result);
                    if (rows.length < 2) throw new Error('CSV 没有数据行');
                    const rawHeaders = rows[0].map(x => String(x || '').trim());
                    const normH = rawHeaders.map(h => h.toLowerCase().replace(/[\s_\-()（）/]/g, ''));

                    const findCol = (aliases) => {
                        for (const al of aliases) {
                            const key = al.toLowerCase().replace(/[\s_\-()（）/]/g, '');
                            const idx = normH.indexOf(key);
                            if (idx >= 0) return idx;
                        }
                        for (const al of aliases) {
                            const key = al.toLowerCase().replace(/[\s_\-()（）/]/g, '');
                            if (key.length >= 3) {
                                const idx = normH.findIndex(h => h.includes(key));
                                if (idx >= 0) return idx;
                            }
                        }
                        return -1;
                    };

                    const cols = {
                        date: findCol(['date', 'flightdate', 'depdate', 'departuredate', '起飞日期', '航班日期', '日期', '出行日期']),
                        time: findCol(['time', 'deptime', 'departuretime', 'scheduleddeparture', '起飞时间', '计划起飞', '实际起飞', '出发时间']),
                        flightNumber: findCol(['flightnumber', 'flightno', 'flight', '航班号', '航班']),
                        airline: findCol(['airline', 'carrier', 'airways', 'operatingairline', '航空公司', '承运航司', '承运人', '航司']),
                        alliance: findCol(['alliance', '航空联盟', '联盟']),
                        duration: findCol(['duration', 'flighttime', 'blocktime', '时长', '飞行时长', '飞行时间', '历时']),
                        mileageKm: findCol(['mileagekm', 'distancekm', 'distance', 'mileage', 'km', '航程', '里程', '距离', '飞行距离']),
                        registration: findCol(['registration', 'reg', 'tailnumber', 'aircraftreg', '注册号', '飞机注册号', '机号']),
                        aircraftModel: findCol(['aircraftmodel', 'aircraft', 'aircrafttype', 'equipment', 'plane', '机型', '执飞机型']),
                        aircraftAge: findCol(['aircraftage', 'age', '机龄']),
                        cabinClass: findCol(['cabinclass', 'class', 'seatclass', 'cabin', '舱位', '舱位等级', '舱等']),
                        seatNumber: findCol(['seatnumber', 'seat', '座位', '座位号']),
                        seatPreference: findCol(['seatpreference', 'seattypetext', '座位偏好']),
                        livery: findCol(['livery', '彩绘', '特殊涂装', '涂装']),
                        tripLabel: findCol(['triplabel', 'trip', '行程', '行程标签']),
                        fromAirportId: findCol(['fromairportid']),
                        fromIata: findCol(['fromiata', 'from', 'origin', 'dep', 'departure', 'departureairport', 'depairport', '起飞机场', '出发机场', '始发机场', '出发地', '出发', '起飞']),
                        stopoverAirportId: findCol(['stopoverairportid']),
                        stopoverIata: findCol(['stopoveriata', 'via', 'stopover', '经停', '经停机场']),
                        stopoverDuration: findCol(['stopoverduration', '经停时长']),
                        toAirportId: findCol(['toairportid']),
                        toIata: findCol(['toiata', 'to', 'destination', 'arr', 'arrival', 'arrivalairport', 'arrairport', '降落机场', '到达机场', '目的机场', '目的地', '到达', '降落']),
                        notes: findCol(['notes', 'note', 'comment', 'remarks', 'memo', '备注', '评价'])
                    };

                    const valAt = (r, idx) => (idx >= 0 && idx < r.length ? String(r[idx] ?? '').trim() : '');
                    const allAirports = AppState.getAllAirports();
                    const resolveAirport = (rawId, rawText) => {
                        if (rawId && allAirports.some(a => a.id === rawId)) return rawId;
                        const txt = String(rawText || rawId || '').trim();
                        if (!txt) return '';
                        const upper = txt.toUpperCase();
                        // 1. 直接匹配 3 字码或 4 字码
                        const direct = allAirports.find(a => a.iata === upper || (a.icao && a.icao === upper));
                        if (direct) return direct.id;
                        // 2. 提取括号或分隔符中的 IATA 代码，如 "Shanghai Pudong (PVG)" / "PVG/ZSPD" / "上海浦东 PVG"
                        const parenMatch = upper.match(/\(([A-Z0-9]{3})\)/) || upper.match(/\b([A-Z]{3})\b/);
                        if (parenMatch) {
                            const found = allAirports.find(a => a.iata === parenMatch[1]);
                            if (found) return found.id;
                        }
                        // 3. 常见中文简称与城市/机场名称模糊匹配
                        if (/虹桥/.test(txt)) return 'apt_sha';
                        if (/浦东/.test(txt)) return 'apt_pvg';
                        if (/大兴/.test(txt)) return 'apt_pkx';
                        if (/首都/.test(txt)) return 'apt_pek';
                        if (/天府/.test(txt)) return 'apt_tfu';
                        if (/双流/.test(txt)) return 'apt_ctu';
                        if (/羽田/.test(txt)) return 'apt_hnd';
                        if (/成田/.test(txt)) return 'apt_nrt';
                        const byName = allAirports.find(a => (a.name && txt.toLowerCase().includes(a.name.toLowerCase())) || (a.city && txt.includes(a.city)));
                        return byName ? byName.id : '';
                    };

                    const normDate = (raw) => {
                        const s = String(raw || '').trim();
                        if (!s) return '';
                        const isoM = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
                        if (isoM) return `${isoM[1]}-${isoM[2].padStart(2, '0')}-${isoM[3].padStart(2, '0')}`;
                        const usM = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
                        if (usM) {
                            const a = Number(usM[1]), b = Number(usM[2]);
                            const mm = a > 12 ? b : a, dd = a > 12 ? a : b;
                            return `${usM[3]}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
                        }
                        return '';
                    };

                    const normDuration = (raw) => {
                        const s = String(raw || '').trim();
                        if (!s) return '';
                        if (/^\d+(\.\d+)?$/.test(s)) {
                            const n = Math.round(Number(s));
                            return n > 0 ? n : '';
                        }
                        const hmColon = s.match(/^(\d{1,2}):(\d{1,2})/);
                        if (hmColon) return Number(hmColon[1]) * 60 + Number(hmColon[2]);
                        const hmText = s.match(/(?:(\d+)\s*(?:h|hr|小时|时))?\s*(?:(\d+)\s*(?:m|min|分钟|分))?/i);
                        if (hmText && (hmText[1] || hmText[2])) return (Number(hmText[1] || 0) * 60) + Number(hmText[2] || 0);
                        return '';
                    };

                    const normCabin = (raw) => {
                        const s = String(raw || '').trim();
                        if (!s) return '';
                        if (/头等|first|\bF\b/i.test(s)) return '头等舱';
                        if (/公务|商务|business|\b[CJ]\b/i.test(s)) return '商务舱';
                        if (/超经|超级经济|明珠经济|premium/i.test(s)) return '超级经济舱';
                        if (/经济|economy|coach|\bY\b/i.test(s)) return '经济舱';
                        return ['经济舱','超级经济舱','商务舱','头等舱'].includes(s) ? s : '';
                    };

                    UndoManager.record('批量导入 CSV 前状态');
                    let added = 0, skipped = 0, autoRecognized = 0;
                    for (const r of rows.slice(1)) {
                        const fromId = resolveAirport(valAt(r, cols.fromAirportId), valAt(r, cols.fromIata));
                        const toId = resolveAirport(valAt(r, cols.toAirportId), valAt(r, cols.toIata));
                        const rawStop = valAt(r, cols.stopoverAirportId) || valAt(r, cols.stopoverIata);
                        const stopoverId = rawStop ? resolveAirport(valAt(r, cols.stopoverAirportId), valAt(r, cols.stopoverIata)) : '';
                        if (!fromId || !toId || fromId === toId || (rawStop && (!stopoverId || [fromId, toId].includes(stopoverId)))) {
                            skipped++; continue;
                        }
                        const date = normDate(valAt(r, cols.date));
                        const timeMatch = valAt(r, cols.time).match(/(\d{1,2}:\d{2})/);
                        const time = timeMatch ? timeMatch[1].padStart(5, '0') : '';
                        const fn = valAt(r, cols.flightNumber).toUpperCase().replace(/\s+/g, '');
                        let airline = valAt(r, cols.airline);
                        let alliance = valAt(r, cols.alliance);
                        const rec = AirlineRecognizer.recognize(fn, date);
                        if (!airline && rec.status === 'matched') {
                            airline = rec.airline;
                            autoRecognized++;
                        }
                        airline = AirlineRecognizer.normalizeAirlineName(airline, fn);
                        if (!alliance && rec.status === 'matched' && rec.alliance) {
                            alliance = rec.alliance;
                        }
                        const duration = normDuration(valAt(r, cols.duration));
                        const rawKm = parseFloat(valAt(r, cols.mileageKm).replace(/,/g, ''));
                        const mileageKm = Number.isFinite(rawKm) && rawKm > 0 ? Math.round(rawKm) : '';
                        const rawAge = parseFloat(valAt(r, cols.aircraftAge));
                        const aircraftAge = Number.isFinite(rawAge) && rawAge >= 0 && rawAge <= 100 ? rawAge : '';
                        const stopDur = normDuration(valAt(r, cols.stopoverDuration));

                        AppState.flights.push({
                            id: 'flight_csv_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
                            date, time, flightNumber: fn, airline, alliance,
                            duration, mileageKm,
                            registration: valAt(r, cols.registration).toUpperCase(),
                            aircraftModel: valAt(r, cols.aircraftModel),
                            aircraftAge,
                            cabinClass: normCabin(valAt(r, cols.cabinClass)),
                            seatNumber: valAt(r, cols.seatNumber).toUpperCase(),
                            seatPreference: valAt(r, cols.seatPreference),
                            livery: valAt(r, cols.livery),
                            tripLabel: valAt(r, cols.tripLabel),
                            fromAirportId: fromId, toAirportId: toId,
                            stopoverAirportId: stopoverId, stopoverDuration: stopDur,
                            notes: valAt(r, cols.notes)
                        });
                        added++;
                    }
                    if (!added) throw new Error('没有匹配到可导入的有效航段，请确认起降机场代码（如 PVG、SHA）或先补充自定义机场');
                    AppState.markDirty(); this.renderAirportSidebar(); this.updateStats(); this.updateHeaderMeta();
                    this.showToast(`智能导入成功：新增 ${added} 段航班${autoRecognized ? `（按历史日期自动补全航司 ${autoRecognized} 段）` : ''}${skipped ? `，跳过 ${skipped} 行` : ''}`, 'success', { undo: true });
                } catch (err) {
                    this.showToast(`CSV 导入失败：${err.message || '格式错误'}`, 'warning');
                } finally {
                    event.target.value = '';
                }
            };
            reader.readAsText(file, 'utf-8');
        },

        // 机场搜索框支持精确命中 IATA/ICAO 或唯一候选时自动选中
        refreshAirportSelects(selectedFrom = '', selectedTo = '', selectedStopover = '', activeSearchRole = '') {
            const options = AppState.getAllAirports().slice().sort((a, b) => String(a.country).localeCompare(String(b.country)) || String(a.city).localeCompare(String(b.city)) || String(a.iata).localeCompare(String(b.iata)));
            const config = [
                ['flightFromAirport', selectedFrom, 'flightFromAirportSearch', 'from', 'flightFromAutoTag'],
                ['flightToAirport', selectedTo, 'flightToAirportSearch', 'to', 'flightToAutoTag'],
                ['flightStopoverAirport', selectedStopover, 'flightStopoverAirportSearch', 'stopover', '']
            ];
            for (const [id, selected, searchId, role, tagId] of config) {
                const select = document.getElementById(id);
                if (!select) continue;
                let current = selected || select.value || '';
                const rawQuery = String(document.getElementById(searchId)?.value || '').trim();
                const query = rawQuery.toLowerCase();
                let filtered = options.filter(a => !query || `${a.iata || ''} ${a.icao || ''} ${a.name || ''} ${a.city || ''} ${a.country || ''}`.toLowerCase().includes(query));

                let autoMatchedLabel = '';
                if (activeSearchRole === role && rawQuery) {
                    const upperQ = rawQuery.toUpperCase();
                    const exactCode = options.find(a => (a.iata && a.iata.toUpperCase() === upperQ) || (a.icao && a.icao.toUpperCase() === upperQ));
                    if (exactCode) {
                        current = exactCode.id;
                        autoMatchedLabel = `✓ 已自动选中 ${exactCode.iata || exactCode.name}`;
                    } else if (filtered.length === 1 && rawQuery.length >= 2) {
                        current = filtered[0].id;
                        autoMatchedLabel = `✓ 已唯一匹配 ${filtered[0].iata || filtered[0].name}`;
                    }
                }
                if (tagId) {
                    const tagEl = document.getElementById(tagId);
                    if (tagEl) tagEl.textContent = autoMatchedLabel;
                }

                const chosen = options.find(a => a.id === current);
                if (chosen && !filtered.some(a => a.id === chosen.id)) filtered = [chosen, ...filtered];
                select.innerHTML = '<option value="">请选择机场（IATA / ICAO / 名称 / 城市）</option>';
                for (const a of filtered) {
                    const label = `${a.iata || '无 IATA'} · ${a.name} · ${a.city || ''} · ${a.country || ''}`;
                    const opt = document.createElement('option'); opt.value = a.id; opt.textContent = label;
                    select.appendChild(opt);
                }
                select.value = current;
            }
            this.updateFlightModalDistanceHint();
        },

        updateFlightModalDistanceHint() {
            const bar = document.getElementById('flightAutoDistanceBar');
            const txt = document.getElementById('flightAutoDistanceText');
            if (!bar || !txt) return;
            const from = AppState.getAirportById(document.getElementById('flightFromAirport')?.value || '');
            const to = AppState.getAirportById(document.getElementById('flightToAirport')?.value || '');
            const hasStop = document.getElementById('flightHasStopover')?.checked;
            const via = hasStop ? AppState.getAirportById(document.getElementById('flightStopoverAirport')?.value || '') : null;
            if (!from || !to || from.id === to.id) {
                bar.classList.add('hidden');
                this._estimatedFlightMetrics = null;
                return;
            }
            const km = via
                ? GeoUtils.distanceKm(from.lon, from.lat, via.lon, via.lat) + GeoUtils.distanceKm(via.lon, via.lat, to.lon, to.lat)
                : GeoUtils.distanceKm(from.lon, from.lat, to.lon, to.lat);
            const estMin = Math.max(35, Math.round((km / 780) * 60 + (via ? 52 : 28)));
            this._estimatedFlightMetrics = { km, estMin };

            const dateStr = document.getElementById('flightDate')?.value || '';
            const timeStr = document.getElementById('flightTime')?.value || '';
            const durVal = document.getElementById('flightDuration')?.value || '';
            const calcDur = durVal !== '' ? Number(durVal) : estMin;
            const arrInfo = (dateStr && timeStr && calcDur > 0)
                ? GeoUtils.calcFlightLocalArrival(from, to, dateStr, timeStr, calcDur, km)
                : null;

            let summary = `📐 大圆航距估算：${km.toLocaleString()} km · 估算空中耗时约 ${estMin} 分钟`;
            if (arrInfo && arrInfo.arrTime) {
                const dayTag = arrInfo.dayDiff > 0 ? ` (+${arrInfo.dayDiff}天)` : (arrInfo.dayDiff < 0 ? ` (${arrInfo.dayDiff}天)` : ' (当日)');
                const tzDiffStr = arrInfo.tzDiffHours === 0 ? '同区' : (arrInfo.tzDiffHours > 0 ? `+${arrInfo.tzDiffHours}h` : `${arrInfo.tzDiffHours}h`);
                summary += ` ｜ 🕒 ${arrInfo.depTzLabel} → 预计到达当地 ${arrInfo.arrTime}${dayTag} (${arrInfo.arrTzLabel}·时差${tzDiffStr}${arrInfo.isApprox ? '·参考时区' : '·含夏令时校验'})`;
            }
            if (arrInfo && arrInfo.anomaly) {
                summary += ` ⚠️ ${arrInfo.anomaly}`;
            }
            txt.textContent = summary;
            bar.classList.remove('hidden');
        },

        fillEstimatedFlightMetrics() {
            if (!this._estimatedFlightMetrics) return;
            const { km, estMin } = this._estimatedFlightMetrics;
            if (km > 0) document.getElementById('flightMileageKm').value = km;
            if (estMin > 0 && !document.getElementById('flightDuration').value.trim()) {
                document.getElementById('flightDuration').value = estMin;
            }
            this.showToast(`已填入参考里程 ${km.toLocaleString()} km`, 'info');
        },

        // 根据航班号与对应日期实时自动匹配历史/现役航司与联盟
        applyFlightAirlineRecognition(dateChanged = false) {
            const fn = document.getElementById('flightNumber').value.trim();
            const dateStr = document.getElementById('flightDate').value;
            const airlineInput = document.getElementById('flightAirline');
            const allianceSelect = document.getElementById('flightAlliance');
            const hintEl = document.getElementById('flightAirlineAutoHint');
            if (!hintEl) return;

            if (!fn) {
                hintEl.classList.add('hidden');
                hintEl.textContent = '';
                return;
            }

            const res = AirlineRecognizer.recognize(fn, dateStr);
            if (res.status === 'idle') {
                hintEl.classList.add('hidden');
                return;
            }

            if (res.status === 'matched') {
                if (!this._airlineManuallyEdited || !airlineInput.value.trim() || airlineInput.value.trim() === this._lastAutoAirline || dateChanged) {
                    if (!this._airlineManuallyEdited || !airlineInput.value.trim() || airlineInput.value.trim() === this._lastAutoAirline) {
                        airlineInput.value = res.airline;
                        this._lastAutoAirline = res.airline;
                        this._airlineManuallyEdited = false;
                    }
                    if (!this._allianceManuallyEdited && (!allianceSelect.value || allianceSelect.value === this._lastAutoAlliance || dateChanged)) {
                        allianceSelect.value = res.alliance || '';
                        this._lastAutoAlliance = res.alliance || '';
                    }
                }
                hintEl.className = 'col-span-2 rounded-xl px-3 py-1.5 text-[10px] leading-relaxed bg-emerald-500/15 border border-emerald-400/30 text-emerald-200';
                hintEl.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles mr-1.5 text-emerald-300"></i>${this.escapeHtml(res.message)}`;
                hintEl.classList.remove('hidden');
            } else if (res.status === 'unknown') {
                if (!this._airlineManuallyEdited && airlineInput.value.trim() === this._lastAutoAirline) {
                    airlineInput.value = '';
                    this._lastAutoAirline = '';
                }
                if (!this._allianceManuallyEdited && allianceSelect.value === this._lastAutoAlliance) {
                    allianceSelect.value = '';
                    this._lastAutoAlliance = '';
                }
                hintEl.className = 'col-span-2 rounded-xl px-3 py-1.5 text-[10px] leading-relaxed bg-amber-500/15 border border-amber-400/35 text-amber-200';
                hintEl.innerHTML = `<i class="fa-solid fa-keyboard mr-1.5 text-amber-300"></i>${this.escapeHtml(res.message)}`;
                hintEl.classList.remove('hidden');
            }
        },

        getAircraftFamily(model) {
            const name = String(model || '').trim();
            const preset = AIRCRAFT_MODEL_DATABASE.find(item => item.name === name);
            if (preset) return preset.family;
            const upper = name.toUpperCase();
            const rules = [
                [/A220/, '空客 A220 系列'], [/A300/, '空客 A300 系列'], [/A310/, '空客 A310 系列'],
                [/A318|A319|A320|A321/, '空客 A320 系列'], [/A330-8|A330-9/, '空客 A330 系列'], [/A330/, '空客 A330 系列'],
                [/A340/, '空客 A340 系列'], [/A350/, '空客 A350 系列'], [/A380/, '空客 A380 系列'],
                [/737\s*MAX/, '波音 737 系列'], [/737/, '波音 737 系列'], [/717/, '波音 717 系列'], [/747/, '波音 747 系列'],
                [/757/, '波音 757 系列'], [/767/, '波音 767 系列'], [/777-8|777-9/, '波音 777 系列'], [/777/, '波音 777 系列'], [/787/, '波音 787 梦想客机系列'],
                [/E19[05]-E2/, '巴航工业 E2 系列'], [/E17[05]|E19[05]/, '巴航工业 E-Jet 系列'], [/CRJ/, '庞巴迪 CRJ 系列'], [/ATR/, 'ATR 系列'], [/Q400|DASH\s*8/, 'Dash 8 系列'], [/ARJ21|C909/, '中国商飞 ARJ21 系列'], [/C919/, '中国商飞 C919 系列']
            ];
            for (const [regex, family] of rules) if (regex.test(upper)) return family;
            return '其他 / 自定义机型';
        },

        refreshAircraftModelOptions(selectedModel = '') {
            const select = document.getElementById('flightAircraftModel');
            if (!select) return;
            const query = String(document.getElementById('flightAircraftSearch')?.value || '').trim().toLowerCase();
            const custom = (AppState.customAircraftModels || []).map(name => ({ name, maker: '自定义机型', family: this.getAircraftFamily(name) }));
            const models = AIRCRAFT_MODEL_DATABASE.concat(custom);
            if (selectedModel && !models.some(item => item.name === selectedModel)) {
                models.push({ name: selectedModel, maker: '本条记录中的自定义机型', family: this.getAircraftFamily(selectedModel) });
            }
            const filtered = models.filter(item => !query || `${item.name} ${item.family} ${item.maker}`.toLowerCase().includes(query));
            select.innerHTML = '<option value="">不记录机型</option>';
            const makerOrder = ['空客 Airbus', '波音 Boeing', '其他制造商', '自定义机型', '本条记录中的自定义机型'];
            for (const maker of makerOrder) {
                const items = filtered.filter(item => item.maker === maker);
                if (!items.length) continue;
                const group = document.createElement('optgroup'); group.label = maker;
                for (const item of items) {
                    const option = document.createElement('option'); option.value = item.name; option.textContent = `${item.name} · ${item.family}`;
                    group.appendChild(option);
                }
                select.appendChild(group);
            }
            if (selectedModel && !Array.from(select.options).some(option => option.value === selectedModel)) {
                const option = document.createElement('option'); option.value = selectedModel; option.textContent = `${selectedModel} · 已记录机型`; select.appendChild(option);
            }
            select.value = selectedModel || '';
            this.renderCustomAircraftManagePills();
        },

        renderCustomAircraftManagePills() {
            const wrap = document.getElementById('customAircraftModelManageList');
            if (!wrap) return;
            const list = AppState.customAircraftModels || [];
            if (!list.length) {
                wrap.classList.add('hidden');
                wrap.innerHTML = '';
                return;
            }
            wrap.classList.remove('hidden');
            wrap.innerHTML = list.map(name => `
                <span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg glass-subtle text-[10px] text-cyan-100">
                    <span>${this.escapeHtml(name)}</span>
                    <button type="button" data-aircraft-manage="rename" data-model="${this.escapeHtml(name)}" title="重命名该自定义机型" class="text-sky-300 hover:text-white px-0.5"><i class="fa-solid fa-pen text-[8px]"></i></button>
                    <button type="button" data-aircraft-manage="delete" data-model="${this.escapeHtml(name)}" title="移除该自定义机型" class="text-rose-300 hover:text-rose-200 px-0.5"><i class="fa-solid fa-xmark text-[9px]"></i></button>
                </span>
            `).join('');
        },

        addCustomAircraftModel() {
            const input = document.getElementById('flightCustomAircraftModel');
            const name = String(input.value || '').trim();
            if (!name) { this.showToast('请先输入自定义机型名称', 'warning'); return; }
            if (AIRCRAFT_MODEL_DATABASE.some(item => item.name.toLowerCase() === name.toLowerCase()) || (AppState.customAircraftModels || []).some(item => item.toLowerCase() === name.toLowerCase())) {
                this.showToast('该机型已在机型库中', 'info');
                return;
            }
            AppState.customAircraftModels.push(name);
            AppState.markDirty();
            document.getElementById('flightAircraftSearch').value = '';
            this.refreshAircraftModelOptions(name);
            input.value = '';
            this.showToast(`已将「${name}」加入自定义机型库`, 'success');
        },

        renameCustomAircraftModel(oldName) {
            const next = window.prompt('修改自定义机型名称（已使用该机型的航班记录将同步更新）：', oldName);
            if (next === null) return;
            const trimmed = next.trim();
            if (!trimmed || trimmed === oldName) return;
            const idx = (AppState.customAircraftModels || []).indexOf(oldName);
            if (idx >= 0) AppState.customAircraftModels[idx] = trimmed;
            for (const f of AppState.flights || []) {
                if (f.aircraftModel === oldName) f.aircraftModel = trimmed;
            }
            AppState.markDirty();
            this.refreshAircraftModelOptions(document.getElementById('flightAircraftModel').value === oldName ? trimmed : document.getElementById('flightAircraftModel').value);
            this.renderAirportSidebar();
            this.showToast(`已将自定义机型更新为「${trimmed}」`, 'success');
        },

        deleteCustomAircraftModel(modelName) {
            UndoManager.record(`移除自定义机型「${modelName}」`);
            AppState.customAircraftModels = (AppState.customAircraftModels || []).filter(m => m !== modelName);
            AppState.markDirty();
            const cur = document.getElementById('flightAircraftModel').value;
            this.refreshAircraftModelOptions(cur === modelName ? '' : cur);
            this.showToast(`已从机型库移除「${modelName}」`, 'info', { undo: true });
        },

        renderAirportStats() {
            const airlineEl = document.getElementById('airportAirlineStats');
            const aircraftEl = document.getElementById('airportAircraftStats');
            const summaryEl = document.getElementById('airportStatsSummary');
            if (!airlineEl || !aircraftEl) return;
            const flights = AppState.getFilteredFlights();
            const overviewEl = document.getElementById('airportOverviewStats');
            const usedAirports = AppState.getUsedAirports();
            const durationMinutes = flights.reduce((sum, f) => sum + (Number(f.duration) > 0 ? Number(f.duration) : 0), 0);
            const overviewCountries = new Set();
            const overviewCities = new Set();
            const overviewContinents = new Set();
            for (const airport of usedAirports) {
                const country = String(airport.country || '').trim();
                const rawIso = AIRPORT_COUNTRY_ISO[country] || AIRPORT_COUNTRY_ISO[country.toLowerCase()] || '';
                const regionKey = AppState.getRegionStatKey(rawIso, country);
                if (regionKey) overviewCountries.add(regionKey);
                const cityName = String(airport.city || '').trim();
                if (cityName) overviewCities.add(`${regionKey || country.toLocaleLowerCase()}|${cityName.toLocaleLowerCase()}`);
                const continent = AppState.getAirportContinent(airport);
                if (continent) overviewContinents.add(continent);
            }
            let overviewKm = 0;
            let actualKmLegs = 0, estKmLegs = 0, actualDurLegs = 0;
            for (const f of flights) {
                const a = AppState.getAirportById(f.fromAirportId), b = AppState.getAirportById(f.toAirportId);
                const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                if (Number(f.duration) > 0) actualDurLegs++;
                if (Number(f.mileageKm) > 0) {
                    overviewKm += Number(f.mileageKm);
                    actualKmLegs++;
                } else if (a && b) {
                    overviewKm += (via ? GeoUtils.distanceKm(a.lon,a.lat,via.lon,via.lat) + GeoUtils.distanceKm(via.lon,via.lat,b.lon,b.lat) : GeoUtils.distanceKm(a.lon,a.lat,b.lon,b.lat));
                    estKmLegs++;
                }
            }
            if (overviewEl) {
                const totalHours = Math.floor(durationMinutes / 60), remainingMinutes = durationMinutes % 60;
                const kmHint = estKmLegs === 0 ? '全部实填里程' : (actualKmLegs === 0 ? '大圆航距估算' : `实填${actualKmLegs}·估算${estKmLegs}`);
                const durHint = actualDurLegs === flights.length && flights.length > 0 ? '实填时长' : `已填 ${actualDurLegs}/${flights.length} 段`;
                const cards = [
                    ['累计飞行次数', `${flights.length} 次`, ''],
                    ['总飞行时长', `${totalHours} h ${remainingMinutes} min`, durHint],
                    ['机场数量', `${usedAirports.length} 座`, ''],
                    ['飞过大洲', `${overviewContinents.size} 个`, ''],
                    ['国家 / 地区', `${overviewCountries.size} 个`, ''],
                    ['服务城市', `${overviewCities.size} 个`, ''],
                    ['累计飞行里程', `${Math.round(overviewKm).toLocaleString()} km`, kmHint]
                ];
                overviewEl.innerHTML = cards.map(([label, value, note]) => `<div class="rounded-lg bg-slate-950/25 p-2"><div class="text-slate-500">${this.escapeHtml(label)}</div><div class="text-cyan-100 font-semibold mt-1">${this.escapeHtml(value)}</div>${note ? `<div class="text-[9px] text-slate-400 mt-0.5">${this.escapeHtml(note)}</div>` : ''}</div>`).join('');
            }
            // 趣味飞行里程、万米高空时长与碳中和估算卡片
            const funBody = document.getElementById('airportFunMetricsBody');
            const funMoonBadge = document.getElementById('airportFunMoonBadge');
            if (funBody) {
                if (!flights.length) {
                    if (funMoonBadge) funMoonBadge.textContent = '地月 0%';
                    funBody.innerHTML = '<div class="col-span-2 text-slate-500">添加航班后自动解锁绕赤道、登月进度与碳足迹换算</div>';
                } else {
                    const equatorLaps = overviewKm / 40075;
                    const moonPct = Math.min(999, (overviewKm / 384400) * 100);
                    const estMinutes = durationMinutes > 0 ? durationMinutes : Math.round((overviewKm / 780) * 60);
                    const skyHours = estMinutes / 60;
                    const moviesCount = Math.max(1, Math.round(estMinutes / 120));
                    const co2Tons = overviewKm * 0.000115;
                    const treesNeeded = Math.max(1, Math.round(co2Tons * 45));
                    if (funMoonBadge) funMoonBadge.textContent = `地月 ${moonPct.toFixed(1)}%`;
                    const funItems = [
                        ['🌍 绕地球赤道', `${equatorLaps.toFixed(2)} 圈`, 'text-sky-200'],
                        ['🌙 抵达月球进度', `${moonPct.toFixed(1)}%`, 'text-amber-200'],
                        ['🎬 万米高空云端', `${skyHours.toFixed(1)} h ≈ ${moviesCount} 部电影`, 'text-violet-200'],
                        ['🌲 估算碳足迹', `${co2Tons.toFixed(2)} t · 约 ${treesNeeded} 棵树`, 'text-emerald-200']
                    ];
                    funBody.innerHTML = funItems.map(([k, v, cls]) => `<div class="rounded-lg bg-slate-950/25 px-2 py-1.5"><div class="text-[9px] text-slate-400">${k}</div><div class="${cls} font-semibold mt-0.5 truncate">${this.escapeHtml(v)}</div></div>`).join('');
                }
            }
            const airlines = new Map();
            const models = new Map();
            const alliances = new Map();
            const routes = new Map();
            const airportTouches = new Map();
            let totalKm = 0, ageTotal = 0, ageCount = 0, domestic = 0, international = 0;
            let oldestAge = null, newestAge = null;
            let longest = null, shortest = null;
            for (const flight of flights) {
                const airline = AirlineRecognizer.normalizeAirlineName(flight.airline, flight.flightNumber);
                if (airline) airlines.set(airline, (airlines.get(airline) || 0) + 1);
                const model = String(flight.aircraftModel || '').trim();
                if (model) {
                    const key = this.aircraftStatsMode === 'detail' ? model : this.getAircraftFamily(model);
                    models.set(key, (models.get(key) || 0) + 1);
                }
                const alliance = String(flight.alliance || '').trim();
                if (alliance) alliances.set(alliance, (alliances.get(alliance) || 0) + 1);
                const a = AppState.getAirportById(flight.fromAirportId), b = AppState.getAirportById(flight.toAirportId);
                const via = flight.stopoverAirportId ? AppState.getAirportById(flight.stopoverAirportId) : null;
                const km = Number(flight.mileageKm) > 0 ? Number(flight.mileageKm) : (a && b ? (via ? GeoUtils.distanceKm(a.lon,a.lat,via.lon,via.lat) + GeoUtils.distanceKm(via.lon,via.lat,b.lon,b.lat) : GeoUtils.distanceKm(a.lon,a.lat,b.lon,b.lat)) : 0);
                totalKm += km;
                if (a && b) {
                    const key = `${a.id} → ${via ? via.id + ' → ' : ''}${b.id}`;
                    const label = `${a.iata || a.city || a.name}${via ? ` → ${via.iata || via.city || via.name}（经停）` : ''} → ${b.iata || b.city || b.name}`;
                    const prev = routes.get(key) || { label, count: 0 };
                    prev.count++; routes.set(key, prev);
                    airportTouches.set(a.id, (airportTouches.get(a.id)||0)+1);
                    airportTouches.set(b.id, (airportTouches.get(b.id)||0)+1);
                    if (via) airportTouches.set(via.id, (airportTouches.get(via.id)||0)+1);
                    const routeCountries = [a, ...(via ? [via] : []), b].map(point => String(point.country || '').trim());
                    if (routeCountries.every(country => country && country === routeCountries[0])) domestic++; else international++;
                    const item = { label, km };
                    if (!longest || km > longest.km) longest = item;
                    if (km > 0 && (!shortest || km < shortest.km)) shortest = item;
                }
                if (flight.aircraftAge !== '' && flight.aircraftAge !== null && Number.isFinite(Number(flight.aircraftAge))) {
                    const age = Number(flight.aircraftAge); ageTotal += age; ageCount++;
                    if (!oldestAge || age > oldestAge.age) oldestAge = { age, flight: flight.flightNumber || flight.aircraftModel || '航班' };
                    if (!newestAge || age < newestAge.age) newestAge = { age, flight: flight.flightNumber || flight.aircraftModel || '航班' };
                }
            }
            const renderRows = (map, emptyText) => {
                const rows = [...map.entries()].sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
                if (!rows.length) return `<div class="text-slate-500">${emptyText}</div>`;
                return rows.map(([name,count], index) => `<div class="flex items-center justify-between gap-2"><span class="min-w-0 truncate text-slate-300">${index+1}. ${this.escapeHtml(name)}</span><span class="shrink-0 font-mono text-cyan-200">${count} 次</span></div>`).join('');
            };
            airlineEl.innerHTML = renderRows(airlines, '暂无航司记录');
            aircraftEl.innerHTML = renderRows(models, '暂无机型记录');
            const allianceEl = document.getElementById('airportAllianceStats');
            if (allianceEl) allianceEl.innerHTML = renderRows(alliances, '暂无联盟记录');
            const reunionStatsEl = document.getElementById('airportReunionStats');
            if (reunionStatsEl) {
                const regEntries = [...AppState.getReunionAircraftMap(flights).values()].sort((a, b) => b.count - a.count || b.totalKm - a.totalKm);
                const reunions = regEntries.filter(r => r.count >= 2);
                if (reunions.length) {
                    reunionStatsEl.innerHTML = reunions.map(r => {
                        const mdl = [...r.models][0] || '';
                        return `<button type="button" data-reunion-reg="${this.escapeHtml(r.normReg)}" class="w-full flex items-center justify-between gap-2 px-1.5 py-1 rounded-lg hover:bg-white/10 text-left transition"><span class="min-w-0 truncate text-amber-200 font-semibold">🔁 ${this.escapeHtml(r.reg)}${mdl ? ` · <span class="text-slate-400 font-normal">${this.escapeHtml(mdl)}</span>` : ''}</span><span class="shrink-0 font-mono text-amber-300">×${r.count} 次</span></button>`;
                    }).join('');
                } else if (regEntries.length) {
                    reunionStatsEl.innerHTML = `<div class="text-slate-400 leading-relaxed">已登记 <span class="text-cyan-200 font-semibold">${regEntries.length}</span> 架独立注册号客机，暂未出现同机号二次重逢（点击右上角「全部机号」可浏览机队名录）。</div>`;
                } else {
                    reunionStatsEl.innerHTML = `<div class="text-slate-500">在航班表单填写注册号（如 B-304D），重逢同一架飞机 ≥2 次将自动点亮彩蛋</div>`;
                }
            }
            const advancedEl = document.getElementById('airportAdvancedStats');
            if (advancedEl) {
                const topRoutes = [...routes.values()].sort((a,b)=>b.count-a.count).slice(0,5);
                const topAirports = [...airportTouches.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([id,n])=>({name:AppState.getAirportById(id)?.iata || AppState.getAirportById(id)?.city || id,count:n}));
                const lines = [];
                lines.push(`总估算 / 记录里程：${Math.round(totalKm).toLocaleString()} km`);
                if (topRoutes.length) lines.push('常飞航线 Top 5：' + topRoutes.map(x=>`${x.label} (${x.count})`).join('；'));
                if (topAirports.length) lines.push('常到访机场 Top 5：' + topAirports.map(x=>`${x.name} (${x.count})`).join('；'));
                if (longest) lines.push(`最长航段：${longest.label} · ${Math.round(longest.km).toLocaleString()} km`);
                if (shortest) lines.push(`最短航段：${shortest.label} · ${Math.round(shortest.km).toLocaleString()} km`);
                if (ageCount) lines.push(`平均机龄：${(ageTotal/ageCount).toFixed(1)} 年`);
                if (oldestAge) lines.push(`最老飞机：${oldestAge.flight} · ${oldestAge.age.toFixed(1)} 年`);
                if (newestAge) lines.push(`最新飞机：${newestAge.flight} · ${newestAge.age.toFixed(1)} 年`);
                lines.push(`国内 / 国际或跨区：${domestic} / ${international}`);
                advancedEl.innerHTML = lines.map(x=>`<div class="text-slate-300 leading-relaxed">${this.escapeHtml(x)}</div>`).join('');
            }
            if (summaryEl) summaryEl.textContent = `${flights.length} 段航班 · ${airlines.size} 家航司 · ${models.size} 类机型`;
            const familyBtn = document.getElementById('btnAircraftStatsFamily');
            const detailBtn = document.getElementById('btnAircraftStatsDetail');
            if (familyBtn && detailBtn) {
                familyBtn.className = this.aircraftStatsMode === 'family' ? 'px-2 py-1 rounded-md bg-cyan-400/20 text-cyan-100 text-[9px]' : 'px-2 py-1 rounded-md bg-white/5 text-slate-400 text-[9px]';
                detailBtn.className = this.aircraftStatsMode === 'detail' ? 'px-2 py-1 rounded-md bg-cyan-400/20 text-cyan-100 text-[9px]' : 'px-2 py-1 rounded-md bg-white/5 text-slate-400 text-[9px]';
            }
        },

        // 打开航班录入弹窗（支持编辑、预设起点、一键返程与续飞下一段）
        openFlightModal(flightId = null, preset = null) {
            AppState.editingFlightId = flightId;
            const f = flightId ? AppState.flights.find(x => x.id === flightId) : null;
            const p = (!f && preset && typeof preset === 'object') ? preset : {};
            const titleText = f
                ? '<i class="fa-solid fa-plane text-cyan-300"></i>编辑航班记录'
                : (p.modeLabel ? `<i class="fa-solid fa-plane-departure text-cyan-300"></i>${this.escapeHtml(p.modeLabel)}` : '<i class="fa-solid fa-plane text-cyan-300"></i>添加航班记录');
            document.getElementById('flightModalTitle').innerHTML = titleText;

            const initAirline = f ? AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber) : (p.airline || '');
            this._airlineManuallyEdited = Boolean(f && initAirline);
            this._lastAutoAirline = initAirline;
            const initAlliance = f?.alliance ?? p.alliance ?? '';
            this._allianceManuallyEdited = Boolean(initAlliance);
            this._lastAutoAlliance = '';

            document.getElementById('flightDate').value = f?.date ?? p.date ?? '';
            document.getElementById('flightTime').value = f?.time ?? '';
            document.getElementById('flightDuration').value = f?.duration ?? p.duration ?? '';
            document.getElementById('flightNumber').value = f?.flightNumber ?? '';
            document.getElementById('flightRegistration').value = f?.registration ?? '';
            document.getElementById('flightAirline').value = initAirline;
            document.getElementById('flightMileageKm').value = (f?.mileageKm === '' || f?.mileageKm === null || f?.mileageKm === undefined) ? '' : f.mileageKm;
            document.getElementById('flightAlliance').value = initAlliance;
            document.getElementById('flightCabinClass').value = f?.cabinClass ?? p.cabinClass ?? '';
            document.getElementById('flightSeatNumber').value = f?.seatNumber ?? '';
            document.getElementById('flightSeatPreference').value = f?.seatPreference ?? p.seatPreference ?? '';
            document.getElementById('flightLivery').value = f?.livery ?? '';
            this.populateTripSelectOptions('flightTripSelect', f?.tripId ?? p.tripId ?? '');
            document.getElementById('flightTripLabel').value = f?.tripLabel ?? p.tripLabel ?? '';
            document.getElementById('flightAircraftAge').value = (f?.aircraftAge === '' || f?.aircraftAge === null || f?.aircraftAge === undefined) ? '' : f.aircraftAge;
            document.getElementById('flightAircraftSearch').value = '';
            document.getElementById('flightCustomAircraftModel').value = '';
            this.refreshAircraftModelOptions(f?.aircraftModel ?? p.aircraftModel ?? '');
            document.getElementById('flightNotes').value = f?.notes ?? '';

            const stopoverId = f?.stopoverAirportId ?? p.stopoverAirportId ?? '';
            const hasStopover = Boolean(stopoverId);
            document.getElementById('flightHasStopover').checked = hasStopover;
            document.getElementById('flightStopoverFields').classList.toggle('hidden', !hasStopover);
            document.getElementById('flightStopoverDuration').value = f?.stopoverDuration ?? '';

            ['flightFromAirportSearch','flightToAirportSearch','flightStopoverAirportSearch'].forEach(id => { const el=document.getElementById(id); if(el) el.value=''; });
            document.getElementById('flightFromAutoTag').textContent = '';
            document.getElementById('flightToAutoTag').textContent = '';
            document.getElementById('flightAirlineAutoHint').classList.add('hidden');

            const syncChk = document.getElementById('flightSyncToCity');
            if (syncChk) syncChk.checked = Boolean(AppState.syncFlightToCity);
            this._editingFlightAttachments = {
                boardingPassPhotoId: String(f?.boardingPassPhotoId || ''),
                flightLogPhotoId: String(f?.flightLogPhotoId || ''),
                aircraftPhotoId: String(f?.aircraftPhotoId || '')
            };
            this.renderFlightModalAttachments();
            const fromId = f?.fromAirportId || p.fromAirportId || (typeof preset === 'string' ? preset : '');
            const toId = f?.toAirportId || p.toAirportId || '';
            this.refreshAirportSelects(fromId, toId, stopoverId);
            if (f?.flightNumber) this.applyFlightAirlineRecognition(false);
            this.syncFlightDetailsDisclosure();
            const modal = document.getElementById('flightModal');
            modal.classList.remove('hidden');
            modal.firstElementChild.scrollTop = 0;
        },

        syncFlightDetailsDisclosure() {
            const details = document.getElementById('flightMoreDetails');
            const optionalFields = details.querySelectorAll('input:not([type="search"]):not([type="file"]), select, textarea');
            details.open = window.matchMedia('(min-width: 640px)').matches
                || Object.values(this._editingFlightAttachments).some(Boolean)
                || Array.from(optionalFields).some(field => field.value.trim() !== '');
        },

        _editingFlightAttachments: { boardingPassPhotoId: '', flightLogPhotoId: '', aircraftPhotoId: '' },
        _pendingAttachmentField: '',

        renderFlightModalAttachments() {
            const grid = document.getElementById('flightModalAttachmentsGrid');
            if (!grid) return;
            const slots = [
                { field: 'boardingPassPhotoId', title: '实拍登机牌', icon: 'fa-ticket text-amber-300', emptyHint: '点击登机牌时优先展示' },
                { field: 'flightLogPhotoId', title: 'Flight Log 日志', icon: 'fa-clipboard-list text-violet-300', emptyHint: '机长签名/飞行记录单' },
                { field: 'aircraftPhotoId', title: '自拍该架飞机照', icon: 'fa-jet-fighter text-sky-300', emptyHint: '停机坪/舷窗拍机留念' }
            ];
            grid.innerHTML = slots.map(slot => {
                const pid = this._editingFlightAttachments?.[slot.field] || '';
                const url = pid ? PhotoStore.get(pid) : '';
                if (url) {
                    return `<div class="rounded-xl p-2 bg-slate-900/75 border border-cyan-400/30 flex flex-col justify-between gap-1.5">
                        <div class="flex items-center justify-between gap-1">
                            <span class="font-semibold text-slate-200 truncate"><i class="fa-solid ${slot.icon} mr-1"></i>${slot.title}</span>
                            <span class="text-[9px] text-emerald-300 shrink-0">已上传</span>
                        </div>
                        <div class="relative rounded-lg overflow-hidden bg-slate-950 h-20 cursor-zoom-in group" data-flight-att-preview="${slot.field}">
                            <img src="${url}" alt="${slot.title}" class="w-full h-full object-cover block group-hover:scale-105 transition-transform">
                        </div>
                        <div class="flex items-center justify-between gap-1">
                            <button type="button" data-flight-att-upload="${slot.field}" class="flex-1 py-1 rounded-lg glass-subtle hover:bg-white/10 text-cyan-200 text-[9px]">更换图片</button>
                            <button type="button" data-flight-att-remove="${slot.field}" class="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[9px]" title="移除"><i class="fa-solid fa-trash-can"></i></button>
                        </div>
                    </div>`;
                }
                return `<div class="rounded-xl p-2 bg-slate-900/45 border border-dashed border-slate-600/60 flex flex-col justify-between gap-2">
                    <div class="font-semibold text-slate-300 truncate"><i class="fa-solid ${slot.icon} mr-1"></i>${slot.title}</div>
                    <div class="text-[9px] text-slate-500 leading-snug py-2 text-center">${slot.emptyHint}</div>
                    <button type="button" data-flight-att-upload="${slot.field}" class="w-full py-1.5 rounded-lg bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-300/25 text-cyan-100 font-medium text-[10px] transition"><i class="fa-solid fa-upload mr-1"></i>上传图片</button>
                </div>`;
            }).join('');
        },

        async handleFlightModalAttachmentFile(event) {
            const file = event.target.files && event.target.files[0];
            event.target.value = '';
            const field = this._pendingAttachmentField;
            if (!file || !field) return;
            try {
                const dataUrl = await PhotoStore.compressFile(file, 2048, 0.92);
                const photoId = `flt_${field.slice(0, 4)}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
                PhotoStore.put(photoId, dataUrl);
                this._editingFlightAttachments[field] = photoId;
                if (field === 'aircraftPhotoId') this._loadCachedImage(dataUrl);
                this.renderFlightModalAttachments();
                this.showToast('📸 航空影像已载入，点击「保存航班」即可生效', 'success');
            } catch (err) {
                this.showToast('读取图片失败，请选择常见 JPG/PNG/WebP 图片', 'warning');
            }
        },

        openFlightAttachmentLightbox(flightId, preferredField = 'flightLogPhotoId') {
            const f = (AppState.flights || []).find(x => String(x.id) === String(flightId));
            if (!f) return;
            const from = AppState.getAirportById(f.fromAirportId);
            const to = AppState.getAirportById(f.toAirportId);
            const routeStr = `${from?.iata || from?.city || '?'} → ${to?.iata || to?.city || '?'}`;
            const baseMeta = [f.date, f.flightNumber, AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber), f.aircraftModel, f.registration ? `机号 ${f.registration}` : ''].filter(Boolean).join(' · ');
            const defs = [
                ['boardingPassPhotoId', '实拍登机牌'],
                ['flightLogPhotoId', 'Flight Log 飞行日志'],
                ['aircraftPhotoId', '自拍客机留念照']
            ];
            const items = [];
            let startIdx = 0;
            for (const [field, label] of defs) {
                const pid = f[field];
                const url = pid ? PhotoStore.get(pid) : '';
                if (!url) continue;
                if (field === preferredField) startIdx = items.length;
                items.push({
                    src: url,
                    caption: `${routeStr} · ${label}`,
                    meta: baseMeta
                });
            }
            if (!items.length) {
                this.showToast('该航班暂未上传此类影像，可在「编辑」中补充上传', 'info');
                return;
            }
            this.openPhotoLightbox(items[startIdx].src, items[startIdx].caption, items[startIdx].meta, { items, index: startIdx });
        },

        openReturnOrNextFlight(sourceFlightId, mode = 'return') {
            const src = AppState.flights.find(x => x.id === sourceFlightId);
            if (!src) return;
            if (mode === 'return') {
                this.openFlightModal(null, {
                    modeLabel: '添加返程航班（起降已互换）',
                    fromAirportId: src.toAirportId,
                    toAirportId: src.fromAirportId,
                    stopoverAirportId: src.stopoverAirportId || '',
                    date: src.date || '',
                    airline: AirlineRecognizer.normalizeAirlineName(src.airline, src.flightNumber),
                    alliance: src.alliance || '',
                    aircraftModel: src.aircraftModel || '',
                    cabinClass: src.cabinClass || '',
                    seatPreference: src.seatPreference || '',
                    tripLabel: src.tripLabel || ''
                });
            } else {
                this.openFlightModal(null, {
                    modeLabel: '续飞下一段（以终点为新起点）',
                    fromAirportId: src.toAirportId,
                    toAirportId: '',
                    date: src.date || '',
                    tripLabel: src.tripLabel || '',
                    cabinClass: src.cabinClass || '',
                    seatPreference: src.seatPreference || ''
                });
            }
        },

        closeFlightModal() {
            this.closeModalById('flightModal');
        },

        saveFlightRecord(nextAction = 'close') {
            const fromAirportId = document.getElementById('flightFromAirport').value;
            const toAirportId = document.getElementById('flightToAirport').value;
            if (!fromAirportId || !toAirportId) { this.showToast('起飞机场和降落机场均为必填项', 'warning'); return; }
            if (fromAirportId === toAirportId) { this.showToast('起飞机场与降落机场不能相同', 'warning'); return; }
            const hasStopover = document.getElementById('flightHasStopover').checked;
            const stopoverAirportId = hasStopover ? document.getElementById('flightStopoverAirport').value : '';
            const stopoverDurationRaw = document.getElementById('flightStopoverDuration').value.trim();
            const stopoverDuration = stopoverDurationRaw ? Number(stopoverDurationRaw) : '';
            if (hasStopover && !stopoverAirportId) { this.showToast('已勾选经停，请选择经停机场', 'warning'); return; }
            if (stopoverAirportId && [fromAirportId, toAirportId].includes(stopoverAirportId)) { this.showToast('经停机场不能与起飞或降落机场相同', 'warning'); return; }
            if (stopoverDurationRaw && (!Number.isFinite(stopoverDuration) || stopoverDuration < 0)) { this.showToast('经停时长请输入不小于 0 的分钟数', 'warning'); return; }
            const durationRaw = document.getElementById('flightDuration').value.trim();
            const duration = durationRaw ? Number(durationRaw) : '';
            if (durationRaw && (!Number.isFinite(duration) || duration <= 0)) { this.showToast('飞行时长请输入大于 0 的分钟数', 'warning'); return; }
            const ageRaw = document.getElementById('flightAircraftAge').value.trim();
            const aircraftAge = ageRaw ? Number(ageRaw) : '';
            if (ageRaw && (!Number.isFinite(aircraftAge) || aircraftAge < 0 || aircraftAge > 100)) { this.showToast('机龄请输入 0 至 100 年之间的数字', 'warning'); return; }
            const mileageRaw = document.getElementById('flightMileageKm').value.trim();
            const mileageKm = mileageRaw ? Number(mileageRaw) : '';
            if (mileageRaw && (!Number.isFinite(mileageKm) || mileageKm <= 0)) { this.showToast('航程里程请输入大于 0 的公里数', 'warning'); return; }
            const customModel = document.getElementById('flightCustomAircraftModel').value.trim();
            const aircraftModel = customModel || document.getElementById('flightAircraftModel').value || '';
            if (customModel && !(AppState.customAircraftModels || []).includes(customModel) && !AIRCRAFT_MODEL_DATABASE.some(m => m.name === customModel)) {
                AppState.customAircraftModels.push(customModel);
            }
            const flightNumber = document.getElementById('flightNumber').value.trim().toUpperCase();
            const rawAirline = document.getElementById('flightAirline').value.trim();
            const airline = AirlineRecognizer.normalizeAirlineName(rawAirline, flightNumber);

            const payload = {
                id: AppState.editingFlightId || ('flight_' + Date.now() + '_' + Math.random().toString(36).slice(2,7)),
                date: document.getElementById('flightDate').value,
                time: document.getElementById('flightTime').value,
                duration,
                flightNumber,
                registration: document.getElementById('flightRegistration').value.trim().toUpperCase(),
                airline,
                alliance: document.getElementById('flightAlliance').value,
                mileageKm,
                cabinClass: document.getElementById('flightCabinClass').value,
                seatNumber: document.getElementById('flightSeatNumber').value.trim().toUpperCase(),
                seatPreference: document.getElementById('flightSeatPreference').value,
                livery: document.getElementById('flightLivery').value.trim(),
                tripId: document.getElementById('flightTripSelect')?.value || '',
                tripLabel: document.getElementById('flightTripLabel').value.trim(),
                aircraftModel, aircraftAge,
                fromAirportId, toAirportId, stopoverAirportId, stopoverDuration: stopoverAirportId ? stopoverDuration : '',
                notes: document.getElementById('flightNotes').value.trim(),
                boardingPassPhotoId: String(this._editingFlightAttachments?.boardingPassPhotoId || ''),
                flightLogPhotoId: String(this._editingFlightAttachments?.flightLogPhotoId || ''),
                aircraftPhotoId: String(this._editingFlightAttachments?.aircraftPhotoId || '')
            };
            this._walletRenderCache?.clear();
            const idx = AppState.flights.findIndex(x => x.id === payload.id);
            if (idx >= 0) AppState.flights[idx] = payload; else AppState.flights.push(payload);
            const syncChk = document.getElementById('flightSyncToCity');
            if (syncChk) {
                AppState.syncFlightToCity = Boolean(syncChk.checked);
                if (syncChk.checked) {
                    this.syncFlightsToCities([payload]);
                }
            }
            AppState.markDirty();
            this.renderCityList();
            this.renderAirportSidebar(); this.updateStats(); this.updateHeaderMeta();
            if (AppState.selectedAirportId) this.openAirportDetailDrawer(AppState.selectedAirportId);

            if (nextAction === 'return') {
                this.showToast('去程已保存，已为您自动带入返程起降机场！', 'success');
                this.openReturnOrNextFlight(payload.id, 'return');
            } else if (nextAction === 'nextleg') {
                this.showToast('本段已保存，已将终点设为下一段起飞机场！', 'success');
                this.openReturnOrNextFlight(payload.id, 'nextleg');
            } else {
                this.closeFlightModal();
                this.showToast(idx >= 0 ? '航班记录已更新' : '航班记录已添加，起降机场与航线已点亮', 'success');
            }
        },

        deleteFlightRecord(flightId) {
            const flight = AppState.flights.find(x => x.id === flightId);
            if (!flight) return;
            const from = AppState.getAirportById(flight.fromAirportId);
            const to = AppState.getAirportById(flight.toAirportId);
            const label = `${flight.flightNumber || '航班'} (${from?.iata || '?'}→${to?.iata || '?'})`;
            this.openConfirm('删除航班记录', `确定删除 ${label} 吗？删除后可在提示条中点击撤销恢复。`, () => {
                UndoManager.record(`删除 ${label}`);
                AppState.flights = AppState.flights.filter(x => x.id !== flightId);
                AppState.markDirty(); this.renderAirportSidebar(); this.updateStats(); this.updateHeaderMeta();
                if (this.isModalVisible('allFlightsFullscreenModal')) this.renderAllFlightsFullscreenList();
                if (AppState.selectedAirportId) this.openAirportDetailDrawer(AppState.selectedAirportId);
                this.showToast(`已删除 ${label}`, 'info', { undo: true });
            });
        },

        // 自定义机场新建、编辑与删除
        openCustomAirportModal(lon = null, lat = null, editAirportId = null) {
            const editing = editAirportId ? AppState.getAirportById(editAirportId) : null;
            AppState.editingAirportId = editing && editing.custom ? editing.id : null;
            document.getElementById('customAirportModalTitle').innerHTML = AppState.editingAirportId
                ? '<i class="fa-solid fa-pen-to-square text-cyan-300 mr-2"></i>编辑自定义机场'
                : '<i class="fa-solid fa-location-dot text-cyan-300 mr-2"></i>添加自定义机场';
            document.getElementById('airportCustomName').value = editing?.name || '';
            document.getElementById('airportCustomIata').value = editing?.iata || '';
            document.getElementById('airportCustomIcao').value = editing?.icao || '';
            document.getElementById('airportCustomCity').value = editing?.city || '';
            document.getElementById('airportCustomCountry').value = editing?.country || '';
            const useLon = lon !== null && lon !== undefined ? Number(lon) : (editing ? Number(editing.lon) : null);
            const useLat = lat !== null && lat !== undefined ? Number(lat) : (editing ? Number(editing.lat) : null);
            document.getElementById('airportCustomLon').value = useLon === null || !Number.isFinite(useLon) ? '' : useLon.toFixed(6);
            document.getElementById('airportCustomLat').value = useLat === null || !Number.isFinite(useLat) ? '' : useLat.toFixed(6);
            this.renderCustomAirportManageList();
            document.getElementById('customAirportModal').classList.remove('hidden');
        },

        renderCustomAirportManageList() {
            const sec = document.getElementById('customAirportManageSection');
            const listEl = document.getElementById('customAirportManageList');
            if (!sec || !listEl) return;
            const list = AppState.customAirports || [];
            if (!list.length) {
                sec.classList.add('hidden');
                listEl.innerHTML = '';
                return;
            }
            sec.classList.remove('hidden');
            listEl.innerHTML = list.map(a => `
                <div class="glass-subtle rounded-xl px-2.5 py-2 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <div class="font-semibold text-cyan-100 truncate">${this.escapeHtml((a.iata ? a.iata + ' · ' : '') + a.name)}</div>
                        <div class="text-[9px] text-slate-400 truncate">${this.escapeHtml([a.city, a.country, GeoUtils.formatCoords(a.lon, a.lat)].filter(Boolean).join(' · '))}</div>
                    </div>
                    <div class="flex gap-1 shrink-0">
                        <button type="button" data-custom-apt-action="edit" data-apt-id="${this.escapeHtml(a.id)}" class="px-2 py-1 rounded-lg bg-sky-400/15 text-sky-200">编辑</button>
                        <button type="button" data-custom-apt-action="delete" data-apt-id="${this.escapeHtml(a.id)}" class="px-2 py-1 rounded-lg bg-rose-500/15 text-rose-300">删除</button>
                    </div>
                </div>
            `).join('');
        },

        closeCustomAirportModal() {
            this.closeModalById('customAirportModal');
        },

        saveCustomAirport() {
            const name = document.getElementById('airportCustomName').value.trim();
            const iata = document.getElementById('airportCustomIata').value.trim().toUpperCase();
            const icao = document.getElementById('airportCustomIcao').value.trim().toUpperCase();
            const city = document.getElementById('airportCustomCity').value.trim();
            const country = document.getElementById('airportCustomCountry').value.trim();
            const lonRaw = document.getElementById('airportCustomLon').value.trim();
            const latRaw = document.getElementById('airportCustomLat').value.trim();
            const lon = Number(lonRaw), lat = Number(latRaw);
            const editId = AppState.editingAirportId;

            if (!name) { this.showToast('请填写机场名称', 'warning'); return; }
            if (!lonRaw || !latRaw || !Number.isFinite(lon) || lon < -180 || lon > 180 || !Number.isFinite(lat) || lat < -90 || lat > 90) { this.showToast('请填写有效经纬度（经度 -180～180，纬度 -90～90）', 'warning'); return; }
            if (iata && !/^[A-Z0-9]{3}$/.test(iata)) { this.showToast('IATA 代码应为 3 位字母或数字', 'warning'); return; }
            if (iata && AppState.getAllAirports().some(a => a.iata === iata && a.id !== editId)) { this.showToast(`IATA 代码 ${iata} 已存在，请选择数据库机场或使用其他代码`, 'warning'); return; }
            if (icao && !/^[A-Z0-9]{4}$/.test(icao)) { this.showToast('ICAO 代码应为 4 位字母或数字', 'warning'); return; }

            if (editId) {
                const idx = AppState.customAirports.findIndex(a => a.id === editId);
                if (idx >= 0) {
                    AppState.customAirports[idx] = { ...AppState.customAirports[idx], iata, icao, name, city, country, lon, lat, custom: true };
                }
                this.closeCustomAirportModal();
                AppState.markDirty();
                this.renderAirportSidebar();
                this.refreshAirportSelects();
                this.updateStats();
                if (AppState.selectedAirportId === editId) this.openAirportDetailDrawer(editId);
                this.showToast(`已更新自定义机场：${iata || name}`, 'success');
            } else {
                const airport = { id: 'customapt_' + Date.now() + '_' + Math.random().toString(36).slice(2,7), iata, icao, name, city, country, lon, lat, custom: true };
                AppState.customAirports.unshift(airport);
                this.closeCustomAirportModal();
                AppState.markDirty();
                this.renderAirportSidebar();
                this.refreshAirportSelects();
                this.showToast(`已添加自定义机场：${iata || name}，可在航班表单中选择`, 'success');
            }
        },

        deleteCustomAirport(airportId) {
            const apt = AppState.getAirportById(airportId);
            if (!apt || !apt.custom) return;
            const refFlights = (AppState.flights || []).filter(f => [f.fromAirportId, f.toAirportId, f.stopoverAirportId].includes(airportId));
            if (refFlights.length > 0) {
                this.openConfirm(
                    '删除自定义机场及关联航班',
                    `自定义机场「${apt.iata || apt.name}」当前被 ${refFlights.length} 段航班引用。确认删除将同时移除这些关联航班（支持一键撤销），是否继续？`,
                    () => {
                        UndoManager.record(`删除自定义机场「${apt.iata || apt.name}」`);
                        AppState.flights = AppState.flights.filter(f => ![f.fromAirportId, f.toAirportId, f.stopoverAirportId].includes(airportId));
                        AppState.customAirports = AppState.customAirports.filter(a => a.id !== airportId);
                        AppState.baseAirportIds = (AppState.baseAirportIds || []).filter(id => id !== airportId);
                        if (AppState.selectedAirportId === airportId) this.closeAirportDetailDrawer();
                        if (AppState.editingAirportId === airportId) AppState.editingAirportId = null;
                        AppState.markDirty();
                        this.renderCustomAirportManageList();
                        this.renderAirportSidebar();
                        this.refreshAirportSelects();
                        this.updateStats();
                        this.updateHeaderMeta();
                        this.showToast(`已删除自定义机场「${apt.iata || apt.name}」`, 'info', { undo: true });
                    }
                );
                return;
            }
            UndoManager.record(`删除自定义机场「${apt.iata || apt.name}」`);
            AppState.customAirports = AppState.customAirports.filter(a => a.id !== airportId);
            AppState.baseAirportIds = (AppState.baseAirportIds || []).filter(id => id !== airportId);
            if (AppState.selectedAirportId === airportId) this.closeAirportDetailDrawer();
            if (AppState.editingAirportId === airportId) AppState.editingAirportId = null;
            AppState.markDirty();
            this.renderCustomAirportManageList();
            this.renderAirportSidebar();
            this.refreshAirportSelects();
            this.updateStats();
            this.showToast(`已删除自定义机场「${apt.iata || apt.name}」`, 'info', { undo: true });
        },

        // ================= 航班记录 ↔ 城市足迹智能联动同步 =================
        matchCityForAirport(airport) {
            if (!airport) return null;
            const allCities = AppState.getAllCities();
            const aptCityRaw = String(airport.city || '').trim();
            const aptTokens = aptCityRaw.split(/[\/·\s()（）]+/).map(s => s.trim()).filter(Boolean);

            // 1. 优先同名或包含城市词根且距离 <= 140 km
            if (aptTokens.length) {
                let bestNamed = null, bestNamedKm = 140;
                for (const c of allCities) {
                    const cleanName = c.name.replace(/\s*\(.*?\)\s*/g, '').trim();
                    if (aptTokens.some(tok => tok === cleanName || tok === c.name || (tok.length >= 2 && c.name.includes(tok)))) {
                        const km = GeoUtils.distanceKm(airport.lon, airport.lat, c.lon, c.lat);
                        if (km < bestNamedKm) { bestNamedKm = km; bestNamed = c; }
                    }
                }
                if (bestNamed) return bestNamed;
            }
            // 2. 球面距离 <= 92 km 的最近城市兜底（覆盖跨城枢纽机场如 NRT->东京、PKX->北京、TFU->成都）
            let nearest = null, minKm = 92;
            for (const c of allCities) {
                const km = GeoUtils.distanceKm(airport.lon, airport.lat, c.lon, c.lat);
                if (km < minKm) { minKm = km; nearest = c; }
            }
            return nearest;
        },

        syncFlightsToCities(flightList) {
            let newlyLitCities = 0;
            let addedVisits = 0;
            const homeId = AppState.homeCityId || 'cn_shanghai';

            for (const f of flightList || []) {
                const fromAptObj = AppState.getAirportById(f.fromAirportId);
                const viaAptObj = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                const legs = [
                    { aptId: f.fromAirportId, role: 'from', prevApt: null },
                    { aptId: f.stopoverAirportId, role: 'via', prevApt: fromAptObj },
                    { aptId: f.toAirportId, role: 'to', prevApt: viaAptObj || fromAptObj }
                ];
                for (const leg of legs) {
                    if (!leg.aptId) continue;
                    const apt = AppState.getAirportById(leg.aptId);
                    const city = this.matchCityForAirport(apt);
                    if (!city) continue;
                    // 航班同步至城市手账时默认不自动勾选入境（防止国际中转过境误计入境，由用户在城市手账中按实际是否过关选择「是」）
                    const autoIsEntry = false;

                    const wasLit = Boolean(AppState.visited[city.id]);
                    if (!wasLit) {
                        AppState.visited[city.id] = { visits: [] };
                        delete AppState.wishlist[city.id];
                        newlyLitCities++;
                    }
                    const rec = AppState.ensureCityVisitRecord(city.id);

                    // 起飞城市为常驻大本营时仅确保点亮，不重复堆叠大量离港手账；经停/降落城市自动补充飞机到访记录
                    if (city.id === homeId && leg.role === 'from') {
                        AppState.syncLegacyVisitSummary(rec);
                        continue;
                    }

                    const dateStr = String(f.date || '').trim();
                    const noteText = f.flightNumber
                        ? `✈️ 搭乘 ${f.flightNumber}${apt?.iata ? ` (${apt.iata})` : ''} ${leg.role === 'via' ? '经停' : (leg.role === 'from' ? '出发' : '抵达')}`
                        : `✈️ 民航航班${apt?.iata ? ` (${apt.iata})` : ''}同步点亮`;

                    // 若该城市只有一条全空占位记录，直接就地填充
                    if (rec.visits.length === 1 && !rec.visits[0].date && !rec.visits[0].notes && !rec.visits[0].transport && !(rec.visits[0].photos && rec.visits[0].photos.length)) {
                        rec.visits[0].date = dateStr;
                        rec.visits[0].transport = 'plane';
                        rec.visits[0].isEntry = autoIsEntry;
                        rec.visits[0].tripLabel = f.tripLabel || '';
                        rec.visits[0].notes = noteText;
                        addedVisits++;
                    } else if (leg.role !== 'from') {
                        const duplicateSameDay = dateStr && rec.visits.some(v => String(v.date || '') === dateStr && (v.transport === 'plane' || String(v.notes || '').includes(f.flightNumber || '✈️')));
                        if (!duplicateSameDay && (dateStr || !wasLit)) {
                            rec.visits.push({
                                date: dateStr,
                                dayOrder: '',
                                tripLabel: f.tripLabel || '',
                                transport: 'plane',
                                isEntry: autoIsEntry,
                                days: '',
                                rating: 0,
                                tags: [],
                                notes: noteText,
                                photos: []
                            });
                            addedVisits++;
                        }
                    }
                    AppState.syncLegacyVisitSummary(rec);
                }
            }
            return { newlyLitCities, addedVisits };
        },

        batchSyncAllFlightsToCities() {
            if (!AppState.flights || !AppState.flights.length) {
                this.showToast('当前还没有航班记录可供同步', 'info');
                return;
            }
            UndoManager.record('将航班记录批量同步至城市足迹');
            const { newlyLitCities, addedVisits } = this.syncFlightsToCities(AppState.flights);
            if (newlyLitCities === 0 && addedVisits === 0) {
                UndoManager.stack.pop();
                this.showToast('所有航班涉及的匹配城市均已在城市足迹中点亮并同步！', 'info');
                return;
            }
            AppState.markDirty();
            this.updateHeaderMeta();
            this.updateStats();
            this.renderCityList();
            this.showToast(`✨ 已同步点亮 ${newlyLitCities} 座新城市、补充 ${addedVisits} 条飞行到访手账！`, 'success', { undo: true });
        },

        // ================= 疑似重复航班体检与一键清理 =================
        openDuplicateFlightsModal() {
            const flights = AppState.flights || [];
            if (flights.length < 2) {
                this.showToast('航班记录不足 2 条，无需重复体检', 'info');
                return;
            }
            const groups = new Map();
            for (const f of flights) {
                const fn = String(f.flightNumber || '').replace(/\s+/g, '').toUpperCase();
                const dt = String(f.date || '').trim();
                if (!dt && !fn) continue;
                const key = `${dt}|${f.fromAirportId}|${f.stopoverAirportId || ''}|${f.toAirportId}|${fn}`;
                if (!groups.has(key)) groups.set(key, []);
                groups.get(key).push(f);
            }
            const dupGroups = [...groups.values()].filter(arr => arr.length >= 2);
            const listEl = document.getElementById('duplicateFlightsList');
            const sumEl = document.getElementById('duplicateFlightsSummary');
            const cleanBtn = document.getElementById('btnCleanSelectedDuplicates');

            if (!dupGroups.length) {
                listEl.innerHTML = `<div class="py-12 text-center space-y-2"><i class="fa-solid fa-circle-check text-3xl text-emerald-400"></i><div class="text-sm font-bold text-emerald-200">体检通过！未发现疑似重复航班记录</div><div class="text-[11px] text-slate-400">共扫描 ${flights.length} 条航班记录，日期、起降机场与航班号组合全部唯一。</div></div>`;
                sumEl.textContent = `扫描 ${flights.length} 条记录 · 0 组重复`;
                cleanBtn.classList.add('hidden');
            } else {
                cleanBtn.classList.remove('hidden');
                const richness = (f) => [f.registration, f.aircraftModel, f.seatNumber, f.cabinClass, f.duration, f.mileageKm, f.notes, f.livery].filter(Boolean).length;
                let redundantTotal = 0;
                listEl.innerHTML = dupGroups.map((arr, gIdx) => {
                    // 按信息完整度降序，默认保留第 1 条最完整的，其余默认勾选待清理
                    const sorted = arr.slice().sort((a, b) => richness(b) - richness(a));
                    const a = AppState.getAirportById(sorted[0].fromAirportId);
                    const b = AppState.getAirportById(sorted[0].toAirportId);
                    const routeStr = `${a?.iata || a?.city || '?'} → ${b?.iata || b?.city || '?'}`;
                    redundantTotal += sorted.length - 1;
                    const itemsHtml = sorted.map((f, idx) => {
                        const keep = idx === 0;
                        const detail = [f.time, f.aircraftModel, f.registration ? `机号 ${f.registration}` : '', f.seatNumber ? `座位 ${f.seatNumber}` : '', f.notes].filter(Boolean).join(' · ') || '基础记录';
                        return `<label class="flex items-center justify-between gap-2 p-2 rounded-xl ${keep ? 'bg-emerald-500/12 border border-emerald-400/30' : 'bg-rose-500/10 border border-rose-400/25'} cursor-pointer">
                            <span class="flex items-center gap-2 min-w-0">
                                <input type="checkbox" data-dup-remove-id="${this.escapeHtml(f.id)}" ${keep ? '' : 'checked'} class="accent-rose-500">
                                <span class="truncate text-slate-200">${this.escapeHtml(detail)}</span>
                            </span>
                            <span class="text-[10px] px-2 py-0.5 rounded-full ${keep ? 'bg-emerald-400/20 text-emerald-200' : 'bg-rose-400/20 text-rose-200'} shrink-0">${keep ? '推荐保留' : '勾选清理'}</span>
                        </label>`;
                    }).join('');
                    return `<div class="glass-subtle rounded-2xl p-3 space-y-2">
                        <div class="font-bold text-violet-200 flex items-center justify-between"><span>第 ${gIdx + 1} 组：${this.escapeHtml(sorted[0].date || '无日期')} · ${this.escapeHtml(sorted[0].flightNumber || '无航班号')} · ${this.escapeHtml(routeStr)}</span><span class="text-[10px] text-amber-300">共 ${sorted.length} 条重复</span></div>
                        <div class="space-y-1.5">${itemsHtml}</div>
                    </div>`;
                }).join('');
                sumEl.textContent = `共发现 ${dupGroups.length} 组疑似重复，默认勾选 ${redundantTotal} 条冗余副本`;
            }
            document.getElementById('duplicateFlightsModal').classList.remove('hidden');
        },

        cleanSelectedDuplicateFlights() {
            const checked = [...document.querySelectorAll('#duplicateFlightsList [data-dup-remove-id]:checked')].map(el => el.dataset.dupRemoveId);
            if (!checked.length) {
                this.showToast('未勾选任何需要清理的航班记录', 'info');
                return;
            }
            const removeSet = new Set(checked);
            UndoManager.record(`清理 ${removeSet.size} 条重复航班记录`);
            AppState.flights = (AppState.flights || []).filter(f => !removeSet.has(String(f.id)));
            if (Array.isArray(AppState.flightRoutePlan)) {
                AppState.flightRoutePlan = AppState.flightRoutePlan.filter(id => !removeSet.has(String(id)));
            }
            AppState.markDirty();
            this.renderAirportSidebar();
            this.updateStats();
            this.updateHeaderMeta();
            document.getElementById('duplicateFlightsModal').classList.add('hidden');
            this.showToast(`🧹 已清理 ${removeSet.size} 条重复航班记录！`, 'success', { undo: true });
        },

        // ================= 地图航线「热力流光 / 航司涂装色」快捷切换与悬浮图例聚焦 =================
        _airlineLegendCollapsed: false,

        bindAirportHeatCenter() {
            const list = document.getElementById('airportHeatCenterCities');
            const cityLabel = city => city.country && city.country !== city.name
                ? `${city.name} · ${city.country}` : city.name;
            const eligibleCities = () => AppState.getAllCities()
                .filter(city => Number.isFinite(city.lon) && Number.isFinite(city.lat));
            const populate = () => {
                list.replaceChildren(...eligibleCities().map(city => {
                    const option = document.createElement('option');
                    option.value = cityLabel(city);
                    option.label = city.en || '';
                    return option;
                }));
            };
            populate();
            for (const input of document.querySelectorAll('[data-airport-heat-center] input')) {
                input.addEventListener('focus', populate);
                input.addEventListener('change', () => {
                    const search = input.value.trim().toLowerCase();
                    const matches = !search ? [] : eligibleCities().filter(city =>
                        [cityLabel(city), city.name, city.en].some(name => String(name ?? '').trim().toLowerCase() === search));
                    if (!search || matches.length === 1) {
                        const id = AppState.getAirportHeatCenterCity(matches[0]?.id ?? '').id;
                        if (id !== AppState.airportHeatCenterCityId) {
                            AppState.airportHeatCenterCityId = id;
                            AppState.markDirty({ debounce: true });
                            MapEngine.wake();
                        }
                    } else {
                        this.showToast('请选择列表中的中心城市，或清空以恢复上海', 'info');
                    }
                    this.updateAirportHeatCenter();
                });
                input.addEventListener('keydown', event => {
                    if (event.key === 'Enter' && !event.isComposing) setTimeout(() => input.blur(), 0);
                });
            }
        },

        updateAirportHeatCenter() {
            const visible = AppState.dataMode === 'airport' &&
                AppState.airportArcsVisible && AppState.airportArcColorMode === 'heat';
            const city = AppState.getAirportHeatCenterCity();
            for (const control of document.querySelectorAll('[data-airport-heat-center]')) {
                control.classList.toggle('hidden', !visible);
                const input = control.querySelector('input');
                if (input.value !== city.name) input.value = city.name;
            }
        },

        toggleAirportRouteColorMode() {
            AppState.airportArcsVisible = true;
            AppState.airportArcColorMode = AppState.airportArcColorMode === 'airline' ? 'heat' : 'airline';
            if (AppState.airportArcColorMode !== 'airline') AppState.focusedAirlineName = '';
            this.updateToolbarStates();
            this.showToast(
                AppState.airportArcColorMode === 'airline'
                    ? '🎨 已开启「航司涂装品牌色」航线渲染（底部图例可单击任意航司聚焦其专属航网）'
                    : '✨ 已切换回「热力频次流光色」航线渲染',
                'info'
            );
        },

        renderAirlineLegendCard() {
            const card = document.getElementById('airlineLegendCard');
            const itemsEl = document.getElementById('airlineLegendItems');
            const clearBtn = document.getElementById('btnClearAirlineFocus');
            const hintEl = document.getElementById('airlineLegendHint');
            if (!card || !itemsEl) return;
            const shouldShow = AppState.dataMode === 'airport' && AppState.airportArcsVisible && AppState.airportArcColorMode === 'airline';
            const flights = shouldShow ? AppState.getFilteredFlights() : [];
            if (!shouldShow || !flights.length) {
                card.classList.add('hidden');
                if (AppState.focusedAirlineName && !shouldShow) AppState.focusedAirlineName = '';
                return;
            }
            const map = new Map();
            for (const f of flights) {
                const name = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber) || '其他航司';
                const prev = map.get(name);
                if (prev) prev.count++;
                else map.set(name, { name, count: 1, sampleFlight: f });
            }
            const sorted = [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
            if (AppState.focusedAirlineName && !map.has(AppState.focusedAirlineName)) {
                AppState.focusedAirlineName = '';
            }
            card.classList.remove('hidden');
            if (clearBtn) clearBtn.classList.toggle('hidden', !AppState.focusedAirlineName);
            if (hintEl) {
                hintEl.textContent = AppState.focusedAirlineName
                    ? `正在聚焦：${AppState.focusedAirlineName}`
                    : `共 ${sorted.length} 家航司 · 单击聚焦航线`;
            }
            itemsEl.classList.toggle('hidden', Boolean(this._airlineLegendCollapsed));
            const icon = document.getElementById('airlineLegendCollapseIcon');
            if (icon) icon.className = this._airlineLegendCollapsed ? 'fa-solid fa-chevron-up' : 'fa-solid fa-chevron-down';
            itemsEl.innerHTML = sorted.map(item => {
                const rgb = MapEngine.getAirlineRouteRgb(item.sampleFlight);
                const rgbCss = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
                const isFocused = AppState.focusedAirlineName === item.name;
                const dimmedCls = (AppState.focusedAirlineName && !isFocused) ? 'opacity-45 hover:opacity-85' : 'opacity-100';
                return `<button type="button" data-legend-airline="${this.escapeHtml(item.name)}" class="flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] border transition ${isFocused ? 'bg-amber-400/20 border-amber-300/70 text-amber-100 font-bold ring-1 ring-amber-300/40' : 'glass-subtle border-slate-500/25 text-slate-200 hover:bg-white/10'} ${dimmedCls}">
                    <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${rgbCss};box-shadow:0 0 6px ${rgbCss};"></span>
                    <span class="max-w-[110px] truncate">${this.escapeHtml(item.name)}</span>
                    <span class="font-mono text-[9px] text-slate-400">×${item.count}</span>
                </button>`;
            }).join('');
        },

        // ================= 航线模式 · 大屏全景倒序航班记录弹窗 =================
        openAllFlightsFullscreenModal() {
            const modal = document.getElementById('allFlightsFullscreenModal');
            if (!modal) return;
            const flights = AppState.flights || [];
            const yrSel = document.getElementById('allFlightsYearFilter');
            const alSel = document.getElementById('allFlightsAirlineFilter');
            if (yrSel) {
                const prev = yrSel.value || 'all';
                const years = [...new Set(flights.map(f => String(f.date || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort().reverse();
                yrSel.innerHTML = '<option value="all">全部年份</option>' + years.map(y => `<option value="${y}">${y} 年</option>`).join('');
                yrSel.value = years.includes(prev) ? prev : 'all';
            }
            if (alSel) {
                const prev = alSel.value || 'all';
                const airlines = [...new Set(flights.map(f => AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
                alSel.innerHTML = '<option value="all">全部航司</option>' + airlines.map(a => `<option value="${this.escapeHtml(a)}">${this.escapeHtml(a)}</option>`).join('');
                alSel.value = airlines.includes(prev) ? prev : 'all';
            }
            const sortSel = document.getElementById('allFlightsSortSelect');
            if (sortSel) sortSel.value = 'date_desc';
            this.renderAllFlightsFullscreenList();
            modal.classList.remove('hidden');
        },

        renderAllFlightsFullscreenList() {
            const body = document.getElementById('allFlightsTableBody');
            const strip = document.getElementById('allFlightsSummaryStrip');
            if (!body) return;
            const allFlights = AppState.flights || [];
            const reunionMap = AppState.getReunionAircraftMap(allFlights);
            const q = String(document.getElementById('allFlightsSearchInput')?.value || '').trim().toLowerCase();
            const yr = document.getElementById('allFlightsYearFilter')?.value || 'all';
            const al = document.getElementById('allFlightsAirlineFilter')?.value || 'all';
            const extra = document.getElementById('allFlightsExtraFilter')?.value || 'all';
            const sortBy = document.getElementById('allFlightsSortSelect')?.value || 'date_desc';

            const getKm = (f) => {
                if (Number(f.mileageKm) > 0) return Number(f.mileageKm);
                const a = AppState.getAirportById(f.fromAirportId), b = AppState.getAirportById(f.toAirportId);
                const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                if (!a || !b) return 0;
                return via
                    ? GeoUtils.distanceKm(a.lon, a.lat, via.lon, via.lat) + GeoUtils.distanceKm(via.lon, via.lat, b.lon, b.lat)
                    : GeoUtils.distanceKm(a.lon, a.lat, b.lon, b.lat);
            };

            let list = allFlights.filter(f => {
                if (yr !== 'all' && String(f.date || '').slice(0, 4) !== yr) return false;
                const normAl = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber);
                if (al !== 'all' && normAl !== al) return false;
                if (extra === 'has_bp' && !(f.boardingPassPhotoId && PhotoStore.get(f.boardingPassPhotoId))) return false;
                if (extra === 'has_log' && !(f.flightLogPhotoId && PhotoStore.get(f.flightLogPhotoId))) return false;
                if (extra === 'has_plane' && !(f.aircraftPhotoId && PhotoStore.get(f.aircraftPhotoId))) return false;
                if (extra === 'reunion') {
                    const r = reunionMap.get(AppState.normalizeTailReg(f.registration));
                    if (!r || r.count < 2) return false;
                }
                if (q) {
                    const a = AppState.getAirportById(f.fromAirportId);
                    const b = AppState.getAirportById(f.toAirportId);
                    const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                    const hay = [
                        f.date, f.time, f.flightNumber, normAl, f.alliance, f.aircraftModel, f.registration,
                        f.cabinClass, f.seatNumber, f.livery, f.tripLabel, f.notes,
                        a?.iata, a?.name, a?.city, a?.country, b?.iata, b?.name, b?.city, b?.country, via?.iata, via?.city
                    ].join(' ').toLowerCase();
                    if (!hay.includes(q)) return false;
                }
                return true;
            });

            list.sort((x, y) => {
                if (sortBy === 'date_asc') {
                    return String(x.date || '9999-99-99').localeCompare(String(y.date || '9999-99-99')) || String(x.time || '').localeCompare(String(y.time || ''));
                }
                if (sortBy === 'km_desc') return getKm(y) - getKm(x);
                if (sortBy === 'dur_desc') return (Number(y.duration) || 0) - (Number(x.duration) || 0);
                // 默认严格时间倒序（最新在前）
                return String(y.date || '').localeCompare(String(x.date || '')) || String(y.time || '').localeCompare(String(x.time || ''));
            });

            const totalKm = Math.round(list.reduce((s, f) => s + getKm(f), 0));
            const totalMins = list.reduce((s, f) => s + (Number(f.duration) > 0 ? Number(f.duration) : 0), 0);
            if (strip) {
                strip.innerHTML = `<span>当前显示 <strong class="text-cyan-200">${list.length}</strong> / ${allFlights.length} 段航班</span><span class="font-mono text-amber-200">合计里程 ${totalKm.toLocaleString()} km · 飞行时长 ${Math.floor(totalMins / 60)}h ${totalMins % 60}m</span>`;
            }

            if (!list.length) {
                body.innerHTML = '<div class="py-12 text-center text-xs text-slate-400">暂无符合筛选条件的航班记录</div>';
                return;
            }

            body.innerHTML = list.map((f, idx) => {
                const a = AppState.getAirportById(f.fromAirportId), b = AppState.getAirportById(f.toAirportId);
                const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                const km = Math.round(getKm(f));
                const normAl = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber) || '未填航司';
                const normReg = AppState.normalizeTailReg(f.registration);
                const rInfo = normReg ? reunionMap.get(normReg) : null;
                const hasRealBp = Boolean(f.boardingPassPhotoId && PhotoStore.has(f.boardingPassPhotoId));
                const hasLog = Boolean(f.flightLogPhotoId && PhotoStore.has(f.flightLogPhotoId));
                const hasPlane = Boolean(f.aircraftPhotoId && PhotoStore.has(f.aircraftPhotoId));
                const durText = Number(f.duration) > 0 ? `${Math.floor(Number(f.duration) / 60)}h${Number(f.duration) % 60}m` : '';
                const tags = [
                    f.aircraftModel || '',
                    f.registration ? `机号 ${f.registration}` : '',
                    f.aircraftAge !== '' && f.aircraftAge !== null && f.aircraftAge !== undefined ? `机龄 ${f.aircraftAge}年` : '',
                    f.cabinClass || '',
                    f.seatNumber ? `座位 ${f.seatNumber}${f.seatPreference ? `(${f.seatPreference})` : ''}` : (f.seatPreference || ''),
                    f.livery ? `涂装:${f.livery}` : '',
                    f.tripLabel ? `#${f.tripLabel}` : ''
                ].filter(Boolean);

                return `<div class="glass-subtle rounded-2xl p-3.5 border border-slate-600/25 hover:border-cyan-400/40 transition grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                    <div class="lg:col-span-3 flex items-center gap-3 min-w-0">
                        <span class="w-7 h-7 rounded-xl bg-slate-950/60 border border-slate-700/60 text-[10px] font-mono text-slate-400 flex items-center justify-center shrink-0">${list.length - idx}</span>
                        <div class="min-w-0">
                            <div class="text-sm font-extrabold text-cyan-100 tracking-wide truncate">
                                ${this.escapeHtml(a?.iata || a?.city || '?')} ${via ? `<span class="text-amber-300 font-normal">→ ${this.escapeHtml(via.iata || via.city)}</span> ` : ''}→ ${this.escapeHtml(b?.iata || b?.city || '?')}
                            </div>
                            <div class="text-[11px] text-slate-400 truncate mt-0.5">${this.escapeHtml(a?.city || a?.name || '')} → ${this.escapeHtml(b?.city || b?.name || '')}</div>
                        </div>
                    </div>
                    <div class="lg:col-span-5 min-w-0 space-y-1">
                        <div class="flex flex-wrap items-center gap-2 text-xs">
                            <span class="font-mono font-semibold text-amber-200">${this.escapeHtml(f.date || '未填日期')}${f.time ? ` ${this.escapeHtml(f.time)}` : ''}</span>
                            ${f.flightNumber ? `<span class="px-2 py-0.5 rounded-md bg-sky-400/15 text-sky-200 font-mono text-[11px] font-bold">${this.escapeHtml(f.flightNumber)}</span>` : ''}
                            <span class="text-slate-200 font-medium">${this.escapeHtml(normAl)}</span>
                            ${f.alliance ? `<span class="text-[10px] text-slate-400">· ${this.escapeHtml(f.alliance)}</span>` : ''}
                            ${(rInfo && rInfo.count >= 2) ? `<button type="button" data-fullflight-action="reunion" data-reg="${this.escapeHtml(normReg)}" class="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[10px] font-semibold">🔁 老熟机×${rInfo.count}</button>` : ''}
                        </div>
                        <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-400">
                            ${km > 0 ? `<span class="text-cyan-300 font-mono">${km.toLocaleString()} km</span>` : ''}
                            ${durText ? `<span class="font-mono">${durText}</span>` : ''}
                            ${tags.map(t => `<span>${this.escapeHtml(t)}</span>`).join('')}
                        </div>
                        ${f.notes ? `<div class="text-[11px] text-slate-300/90 leading-relaxed pt-0.5">📝 ${this.escapeHtml(f.notes)}</div>` : ''}
                    </div>
                    <div class="lg:col-span-4 flex flex-wrap items-center justify-start lg:justify-end gap-1.5 text-[11px]">
                        <button type="button" data-fullflight-action="bp" data-flight-id="${this.escapeHtml(f.id)}" class="px-2.5 py-1.5 rounded-xl ${hasRealBp ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/40' : 'bg-amber-400/15 hover:bg-amber-400/25 text-amber-200'} font-medium transition"><i class="fa-solid fa-ticket mr-1"></i>${hasRealBp ? '实拍牌' : '登机牌'}</button>
                        ${hasLog ? `<button type="button" data-fullflight-action="log" data-flight-id="${this.escapeHtml(f.id)}" class="px-2.5 py-1.5 rounded-xl bg-violet-400/20 hover:bg-violet-400/30 border border-violet-300/35 text-violet-200 transition"><i class="fa-solid fa-clipboard-list mr-1"></i>Flight Log</button>` : ''}
                        ${hasPlane ? `<button type="button" data-fullflight-action="plane" data-flight-id="${this.escapeHtml(f.id)}" class="px-2.5 py-1.5 rounded-xl bg-sky-400/20 hover:bg-sky-400/30 border border-sky-300/35 text-sky-200 transition"><i class="fa-solid fa-jet-fighter mr-1"></i>飞机照</button>` : ''}
                        <button type="button" data-fullflight-action="return" data-flight-id="${this.escapeHtml(f.id)}" class="px-2 py-1.5 rounded-xl glass-subtle hover:bg-white/10 text-cyan-200 transition" title="一键生成返程">返程</button>
                        <button type="button" data-fullflight-action="next" data-flight-id="${this.escapeHtml(f.id)}" class="px-2 py-1.5 rounded-xl glass-subtle hover:bg-white/10 text-emerald-200 transition" title="从降落机场续飞">续飞</button>
                        <button type="button" data-fullflight-action="edit" data-flight-id="${this.escapeHtml(f.id)}" class="px-2.5 py-1.5 rounded-xl bg-sky-400/15 hover:bg-sky-400/25 text-sky-200 transition"><i class="fa-solid fa-pen"></i></button>
                        <button type="button" data-fullflight-action="delete" data-flight-id="${this.escapeHtml(f.id)}" class="px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 transition"><i class="fa-solid fa-trash-can"></i></button>
                    </div>
                </div>`;
            }).join('');
        },
});
