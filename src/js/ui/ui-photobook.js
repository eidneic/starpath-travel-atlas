Object.assign(UI, {
        // ================= 电子旅行纪念册生成器（翻页画册 & 整本长卷导出） =================
        _photobookPresets: [],
        _photobookBookData: null,
        _photobookSpreads: [],
        _photobookSpreadIndex: 0,
        _photobookCustomTitle: '',
        _photobookExporting: false,

        openTravelPhotobookModal(preferredTripId = '') {
            const allPresets = this.buildTripTimelinePresets().filter(p => p.kind !== 'custom');
            // 若用户尚无任何日期/标签行程，兜底提供一个全景纪念册入口
            if (!allPresets.length) {
                allPresets.push({
                    value: 'all_footprints',
                    kind: 'all',
                    tripId: '',
                    tripLabel: '',
                    startDate: '',
                    endDate: '',
                    defaultTitle: '星迹 · 环球旅行珍藏纪念册',
                    optionText: '🌍 全部已点亮足迹与飞行总览册'
                });
            }
            this._photobookPresets = allPresets;
            const sel = document.getElementById('photobookSourceSelect');
            if (sel) {
                sel.innerHTML = allPresets.map(p => `<option value="${this.escapeHtml(p.value)}">${this.escapeHtml(p.optionText)}</option>`).join('');
                const pref = preferredTripId ? allPresets.find(p => p.tripId === preferredTripId) : null;
                sel.value = pref ? pref.value : allPresets[0].value;
            }
            this.handlePhotobookSourceChange();
            document.getElementById('travelPhotobookModal').classList.remove('hidden');
        },

        getActivePhotobookSourceKey() {
            const val = document.getElementById('photobookSourceSelect')?.value || '';
            if (val) return val;
            return this._photobookPresets?.[0]?.value || 'all_footprints';
        },

        getPhotobookCoverRecord(sourceKey = '') {
            const key = sourceKey || this.getActivePhotobookSourceKey();
            AppState.photobookCustomCovers = AppState.photobookCustomCovers && typeof AppState.photobookCustomCovers === 'object' ? AppState.photobookCustomCovers : {};
            if (!AppState.photobookCustomCovers[key]) {
                AppState.photobookCustomCovers[key] = { coverPhotos: [], backPhotos: [] };
            }
            const rec = AppState.photobookCustomCovers[key];
            if (!Array.isArray(rec.coverPhotos)) rec.coverPhotos = [];
            if (!Array.isArray(rec.backPhotos)) rec.backPhotos = [];
            return rec;
        },

        renderPhotobookCoverThumbnails() {
            const rec = this.getPhotobookCoverRecord();
            const renderSlot = (slotKey, listId, countId) => {
                const arr = (rec[slotKey] || []).slice(0, 3);
                const countEl = document.getElementById(countId);
                if (countEl) countEl.textContent = `(${arr.length}/3)`;
                const listEl = document.getElementById(listId);
                if (!listEl) return;
                if (!arr.length) {
                    listEl.innerHTML = '<span class="text-[10px] text-slate-400">未上传</span>';
                    return;
                }
                listEl.innerHTML = arr.map((ph, idx) => {
                    const url = ph?.id ? (PhotoStore.getThumb(ph.id) || PhotoStore.get(ph.id)) : '';
                    if (!url) return '';
                    return `<div class="relative group shrink-0">
                        <img src="${url}" data-starpath-photo="1" alt="封面图" class="w-8 h-8 object-cover rounded-lg border border-white/20 block">
                        <button type="button" data-pb-cover-del="${idx}" title="移除此照片" class="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] flex items-center justify-center opacity-90 hover:opacity-100 shadow"><i class="fa-solid fa-xmark"></i></button>
                    </div>`;
                }).join('');
            };
            renderSlot('coverPhotos', 'pbCoverThumbList', 'pbCoverCountText');
            renderSlot('backPhotos', 'pbBackThumbList', 'pbBackCountText');
        },

        async handlePhotobookCoverUpload(slotKey, event) {
            const files = Array.from(event?.target?.files || []);
            if (event?.target) event.target.value = '';
            if (!files.length) return;
            const rec = this.getPhotobookCoverRecord();
            const cur = rec[slotKey] || [];
            const remain = 3 - cur.length;
            if (remain <= 0) {
                this.showToast(`${slotKey === 'coverPhotos' ? '首页封面' : '尾页封底'}最多上传 3 张照片`, 'warning');
                return;
            }
            const toProcess = files.slice(0, remain);
            if (files.length > remain) {
                this.showToast(`最多可再上传 ${remain} 张（每页上限 3 张）`, 'info');
            }
            UndoManager.record(`上传纪念册${slotKey === 'coverPhotos' ? '首页' : '尾页'}照片`);
            for (const file of toProcess) {
                try {
                    const dataUrl = await PhotoStore.compressFile(file, 2048, 0.92);
                    const id = 'pb_cov_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
                    PhotoStore.put(id, dataUrl);
                    cur.push({ id, caption: '' });
                } catch (_) {}
            }
            rec[slotKey] = cur.slice(0, 3);
            AppState.markDirty();
            this.renderPhotobookCoverThumbnails();
            this._photobookSpreadIndex = slotKey === 'coverPhotos' ? 0 : Math.max(0, (this._photobookSpreads || []).length - 1);
            this.rebuildAndRenderPhotobook(true);
            this.showToast(`已更新纪念册${slotKey === 'coverPhotos' ? '首页封面' : '尾页封底'}照片（${rec[slotKey].length}/3）`, 'success');
        },

        deletePhotobookCoverPhoto(slotKey, index) {
            const rec = this.getPhotobookCoverRecord();
            const arr = rec[slotKey] || [];
            if (index < 0 || index >= arr.length) return;
            UndoManager.record(`移除纪念册${slotKey === 'coverPhotos' ? '首页' : '尾页'}照片`);
            arr.splice(index, 1);
            AppState.pruneOrphanPhotos();
            AppState.markDirty();
            this.renderPhotobookCoverThumbnails();
            this.rebuildAndRenderPhotobook(true);
        },

        handlePhotobookSourceChange() {
            const val = document.getElementById('photobookSourceSelect')?.value || '';
            const preset = (this._photobookPresets || []).find(p => p.value === val) || this._photobookPresets?.[0];
            this._photobookCustomTitle = preset?.defaultTitle || '星迹 · 旅途珍藏纪念册';
            const inp = document.getElementById('photobookCustomTitleInput');
            if (inp) inp.value = this._photobookCustomTitle;
            this.renderPhotobookCoverThumbnails();
            this._photobookSpreadIndex = 0;
            this.rebuildAndRenderPhotobook(false);
        },

        collectPhotobookTripData(preset) {
            const p = preset || this._photobookPresets?.[0] || { kind: 'all', defaultTitle: '星迹 · 旅途纪念册' };
            const filterTripId = p.kind === 'trip_entity' ? p.tripId : '';
            const filterLabel = (p.kind === 'label' || p.kind === 'trip_entity') ? (p.tripLabel || '') : '';
            const startDate = p.startDate || '';
            const endDate = p.endDate || '';
            const homeId = AppState.homeCityId || 'cn_shanghai';
            const tripObj = filterTripId ? (AppState.trips || []).find(t => t.id === filterTripId) : null;

            const inSpan = (dStr) => {
                if (!startDate && !endDate) return true;
                if (!dStr) return Boolean(filterTripId || filterLabel);
                if (startDate && dStr < startDate) return false;
                if (endDate && dStr > endDate) return false;
                return true;
            };

            const entries = [];
            const geoPoints = [];
            const geoArcs = [];
            const flights = [];
            const allPhotos = [];
            const cityNames = new Set();
            const regionKeys = new Set();
            let totalKm = 0;

            const pbPrivHideDate = Boolean(document.getElementById('pbPrivHideDate')?.checked);
            const pbPrivHideFlight = Boolean(document.getElementById('pbPrivHideFlight')?.checked);
            const pbPrivHideNotes = Boolean(document.getElementById('pbPrivHideNotes')?.checked);
            const maskPbDate = (d) => (!d ? '' : (pbPrivHideDate ? d.slice(0, 7) : d));

            for (const f of AppState.getOrderedFlights()) {
                if (p.kind === 'all') {
                    // include all
                } else if (filterTripId) {
                    const mId = f.tripId === filterTripId;
                    const mLb = filterLabel && String(f.tripLabel || '').trim() === filterLabel;
                    const mDt = (startDate || endDate) && f.date && inSpan(f.date);
                    if (!mId && !mLb && !mDt) continue;
                } else if (filterLabel) {
                    if (String(f.tripLabel || '').trim() !== filterLabel) continue;
                } else {
                    if (!f.date || !inSpan(f.date)) continue;
                }
                const from = AppState.getAirportById(f.fromAirportId);
                const to = AppState.getAirportById(f.toAirportId);
                const km = this.computeFlightKm(f);
                totalKm += km;
                if (from) {
                    geoPoints.push({ lon: from.lon, lat: from.lat, label: from.city || from.iata, kind: 'airport' });
                    if (from.city) cityNames.add(from.city);
                    const rk = AppState.getRegionStatKey('', from.country || '');
                    if (rk) regionKeys.add(rk);
                }
                if (to) {
                    geoPoints.push({ lon: to.lon, lat: to.lat, label: to.city || to.iata, kind: 'airport' });
                    if (to.city) cityNames.add(to.city);
                    const rk = AppState.getRegionStatKey('', to.country || '');
                    if (rk) regionKeys.add(rk);
                }
                if (from && to) {
                    geoArcs.push({ from: [from.lon, from.lat], to: [to.lon, to.lat], isFlight: true, label: f.flightNumber || '' });
                }
                const fPhotos = [];
                for (const [k, cap] of [['aircraftPhotoId', '拍机纪念'], ['boardingPassPhotoId', '实拍登机牌'], ['flightLogPhotoId', 'Flight Log']]) {
                    const url = f[k] ? PhotoStore.get(f[k]) : '';
                    if (url) {
                        const ph = { url, caption: `${f.flightNumber || '航班'} · ${cap}`, date: f.date || '' };
                        fPhotos.push(ph);
                        allPhotos.push(ph);
                    }
                }
                const maskedFlight = (pbPrivHideFlight || pbPrivHideDate || pbPrivHideNotes) ? {
                    ...f,
                    flightNumber: pbPrivHideFlight ? 'FLIGHT' : f.flightNumber,
                    registration: pbPrivHideFlight ? '' : f.registration,
                    seatNumber: pbPrivHideFlight ? '' : f.seatNumber,
                    date: maskPbDate(f.date),
                    notes: pbPrivHideNotes ? '' : f.notes
                } : f;
                const fRec = {
                    type: 'flight',
                    sortKey: `${f.date || '9999-99-99'} ${f.time || '12:00'} 1`,
                    date: maskPbDate(f.date),
                    time: pbPrivHideDate ? '' : (f.time || ''),
                    flight: maskedFlight,
                    from,
                    to,
                    airline: AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber) || '民航航段',
                    km: Math.round(km),
                    photos: fPhotos
                };
                flights.push(fRec);
                entries.push(fRec);
            }

            const citySeqCoords = [];
            for (const c of AppState.getAllCities()) {
                if (!AppState.visited[c.id]) continue;
                for (const v of AppState.getVisitRecords(c.id)) {
                    if (p.kind === 'all') {
                        if (c.id === homeId && !v.notes && !(v.photos && v.photos.length)) continue;
                    } else if (filterTripId) {
                        const mId = v.tripId === filterTripId;
                        const mLb = filterLabel && String(v.tripLabel || '').trim() === filterLabel;
                        const mDt = (startDate || endDate) && v.date && inSpan(v.date);
                        if (!mId && !mLb && !mDt) continue;
                    } else if (filterLabel) {
                        if (String(v.tripLabel || '').trim() !== filterLabel) continue;
                    } else {
                        if (!v.date || !inSpan(v.date)) continue;
                        if (c.id === homeId && !v.notes && !(v.photos && v.photos.length)) continue;
                    }
                    cityNames.add(c.name);
                    const rk = AppState.getRegionStatKey(c.iso, c.country);
                    if (rk) regionKeys.add(rk);
                    geoPoints.push({ lon: c.lon, lat: c.lat, label: c.name, kind: 'city', iso: c.iso });
                    citySeqCoords.push({ date: v.date || '9999-99-99', order: Number(v.dayOrder) || 50, lon: c.lon, lat: c.lat, name: c.name });

                    const cPhotos = [];
                    for (const phObj of (v.photos || [])) {
                        const url = phObj?.id ? PhotoStore.get(phObj.id) : '';
                        if (url) {
                            const ph = { url, caption: phObj.caption || `${c.name} · 旅途掠影`, date: v.date || '' };
                            cPhotos.push(ph);
                            allPhotos.push(ph);
                        }
                    }
                    const maskedVisit = (pbPrivHideDate || pbPrivHideNotes) ? {
                        ...v,
                        date: maskPbDate(v.date),
                        notes: pbPrivHideNotes ? '' : v.notes
                    } : v;
                    entries.push({
                        type: 'city',
                        sortKey: `${v.date || '9999-99-99'} 12:00 2 ${String(Number(v.dayOrder) || 50).padStart(3, '0')}`,
                        date: maskPbDate(v.date),
                        city: c,
                        visit: maskedVisit,
                        isEntry: !AppState.isMainlandChinaCity(c) && v.isEntry === true,
                        photos: cPhotos
                    });
                }
            }

            if (tripObj && Array.isArray(tripObj.dailyLogs)) {
                for (const dl of tripObj.dailyLogs) {
                    entries.push({
                        type: 'daily_log',
                        sortKey: `${dl.date || '9999-99-99'} 20:00 3`,
                        date: dl.date || '',
                        title: dl.place || '每日行程志',
                        hotel: dl.hotel || '',
                        summary: dl.summary || '',
                        photos: []
                    });
                }
            }

            entries.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
            citySeqCoords.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
            if (!geoArcs.length && citySeqCoords.length >= 2) {
                for (let i = 0; i < citySeqCoords.length - 1; i++) {
                    const a = citySeqCoords[i], b = citySeqCoords[i + 1];
                    geoArcs.push({ from: [a.lon, a.lat], to: [b.lon, b.lat], isFlight: false, label: '' });
                    if (totalKm === 0) totalKm += GeoUtils.distanceKm(a.lon, a.lat, b.lon, b.lat);
                }
            }

            const validDates = entries.map(e => e.date).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
            const minDate = validDates[0] || startDate || '';
            const maxDate = validDates[validDates.length - 1] || endDate || '';
            let spanDays = entries.length ? 1 : 0;
            if (minDate && maxDate) {
                const diff = Math.round((new Date(maxDate) - new Date(minDate)) / 86400000) + 1;
                if (Number.isFinite(diff) && diff >= 1) spanDays = diff;
            }

            const routeStops = [];
            for (const e of entries) {
                const nm = e.type === 'flight' ? (e.to?.city || e.to?.iata || '') : (e.type === 'city' ? e.city.name : e.title);
                if (e.type === 'flight') {
                    const depNm = e.from?.city || e.from?.iata || '';
                    if (depNm && routeStops[routeStops.length - 1] !== depNm) routeStops.push(depNm);
                }
                if (nm && routeStops[routeStops.length - 1] !== nm) routeStops.push(nm);
            }

            const covRec = this.getPhotobookCoverRecord(p.value || this.getActivePhotobookSourceKey());
            const mapCoverList = (arr) => (arr || []).slice(0, 3).map((ph, idx) => {
                const url = ph?.id ? PhotoStore.get(ph.id) : '';
                return url ? { url, caption: ph.caption || '', date: '' } : null;
            }).filter(Boolean);

            return {
                title: (this._photobookCustomTitle || '').trim() || p.defaultTitle || '星迹 · 旅途纪念册',
                subtitle: tripObj?.destination || routeStops.slice(0, 5).join(' · ') || '环球星迹探索之旅',
                tripNotes: tripObj?.notes || '',
                minDate,
                maxDate,
                spanDays,
                cityCount: cityNames.size,
                regionCount: regionKeys.size,
                flightCount: flights.length,
                totalKm: Math.round(totalKm),
                geoPoints,
                geoArcs,
                flights,
                entries,
                allPhotos,
                coverPhotos: mapCoverList(covRec.coverPhotos),
                backPhotos: mapCoverList(covRec.backPhotos),
                routeStops
            };
        },

        rebuildAndRenderPhotobook(preservePage = false) {
            const val = document.getElementById('photobookSourceSelect')?.value || '';
            const preset = (this._photobookPresets || []).find(p => p.value === val) || this._photobookPresets?.[0];
            const data = this.collectPhotobookTripData(preset);
            this._photobookBookData = data;

            const spreads = [];
            spreads.push({ kind: 'cover', label: '01 · 封面扉页' });
            spreads.push({ kind: 'map_overview', label: '02 · 路线版图与票根' });

            // 将编年条目按每跨页 2 条（左页 1 条 + 右页 1 条）切分为精装图文手账页（城市与机票照片仅出现于对应的行程页）
            const chunkSize = 2;
            if (data.entries.length > 0) {
                for (let i = 0; i < data.entries.length; i += chunkSize) {
                    const pageNo = spreads.length + 1;
                    spreads.push({
                        kind: 'chronicle',
                        label: `${String(pageNo).padStart(2, '0')} · 旅途手账 (${Math.floor(i / chunkSize) + 1})`,
                        items: data.entries.slice(i, i + chunkSize),
                        startIdx: i
                    });
                }
            }
            spreads.push({
                kind: 'gallery_colophon',
                label: `${String(spreads.length + 1).padStart(2, '0')} · 封底尾页`,
                photos: data.backPhotos || []
            });

            this._photobookSpreads = spreads;
            if (!preservePage || this._photobookSpreadIndex >= spreads.length) {
                this._photobookSpreadIndex = 0;
            }
            this.renderPhotobookCurrentSpread();
        },

        stepPhotobookSpread(delta) {
            const total = (this._photobookSpreads || []).length;
            if (!total) return;
            const next = Math.max(0, Math.min(total - 1, this._photobookSpreadIndex + delta));
            if (next === this._photobookSpreadIndex) return;
            this._photobookSpreadIndex = next;
            SoundEngine.playSoftClick();
            this.renderPhotobookCurrentSpread();
        },

        getPhotobookThemeSpec(themeKey) {
            const specs = {
                obsidian: {
                    name: '星夜黑金典藏版',
                    outerBg: '#060c1a',
                    pageBgLeft: '#0b1428',
                    pageBgRight: '#0d1730',
                    cardBg: 'rgba(18, 30, 56, 0.85)',
                    cardBorder: 'rgba(251, 191, 36, 0.25)',
                    spineShadow: 'rgba(0, 0, 0, 0.62)',
                    primaryText: '#f8fafc',
                    secondaryText: '#cbd5e1',
                    mutedText: '#94a3b8',
                    accent: '#fbbf24',
                    accent2: '#38bdf8',
                    mapSea: '#071022',
                    mapLand: '#162644',
                    mapLandVisited: 'rgba(251, 191, 36, 0.28)',
                    mapBorder: 'rgba(148, 163, 184, 0.28)',
                    polaroidBg: '#f8fafc',
                    polaroidText: '#1e293b'
                },
                vintage: {
                    name: '羊皮复古航海手账',
                    outerBg: '#2b1e16',
                    pageBgLeft: '#f5ede0',
                    pageBgRight: '#f1e7d6',
                    cardBg: 'rgba(235, 222, 202, 0.85)',
                    cardBorder: 'rgba(146, 64, 14, 0.28)',
                    spineShadow: 'rgba(62, 39, 20, 0.34)',
                    primaryText: '#2c1810',
                    secondaryText: '#4a3222',
                    mutedText: '#7c5e48',
                    accent: '#b45309',
                    accent2: '#0f766e',
                    mapSea: '#e4d8c3',
                    mapLand: '#d1bfa3',
                    mapLandVisited: 'rgba(180, 83, 9, 0.28)',
                    mapBorder: 'rgba(120, 86, 52, 0.32)',
                    polaroidBg: '#fffdf9',
                    polaroidText: '#3b2314'
                },
                editorial: {
                    name: '极简现代杂志画报',
                    outerBg: '#1e293b',
                    pageBgLeft: '#ffffff',
                    pageBgRight: '#f8fafc',
                    cardBg: 'rgba(241, 245, 249, 0.92)',
                    cardBorder: 'rgba(15, 23, 42, 0.14)',
                    spineShadow: 'rgba(15, 23, 42, 0.22)',
                    primaryText: '#0f172a',
                    secondaryText: '#334155',
                    mutedText: '#64748b',
                    accent: '#2563eb',
                    accent2: '#ea580c',
                    mapSea: '#eff6ff',
                    mapLand: '#cbd5e1',
                    mapLandVisited: 'rgba(37, 99, 235, 0.24)',
                    mapBorder: 'rgba(71, 85, 105, 0.28)',
                    polaroidBg: '#ffffff',
                    polaroidText: '#0f172a'
                }
            };
            return specs[themeKey] || specs.obsidian;
        },

        _wrapPhotobookLines(ctx, text, maxWidth, maxLines = 6) {
            const raw = String(text || '').replace(/\r/g, '');
            if (!raw.trim()) return [];
            const paragraphs = raw.split('\n');
            const out = [];
            for (const para of paragraphs) {
                if (!para.trim()) continue;
                let line = '';
                for (const ch of para) {
                    const test = line + ch;
                    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
                        out.push(line);
                        if (out.length >= maxLines) {
                            out[out.length - 1] = out[out.length - 1].slice(0, -1) + '…';
                            return out;
                        }
                        line = ch;
                    } else {
                        line = test;
                    }
                }
                if (line) {
                    out.push(line);
                    if (out.length >= maxLines) return out;
                }
            }
            return out;
        },

        // 零裁切等比绘制：图片完整放入目标框内（居中），严格保证 dw / dh === naturalWidth / naturalHeight
        _drawContainImage(ctx, img, x, y, w, h, radius = 0) {
            if (!img || !img.naturalWidth || !img.naturalHeight || w <= 0 || h <= 0) return null;
            const ar = img.naturalWidth / img.naturalHeight;
            let dw = w, dh = w / ar;
            if (dh > h) { dh = h; dw = h * ar; }
            const dx = x + (w - dw) / 2;
            const dy = y + (h - dh) / 2;
            ctx.save();
            if (radius > 0) {
                this._drawPosterRoundRect(ctx, dx, dy, dw, dh, Math.min(radius, dw / 2, dh / 2));
                ctx.clip();
            }
            ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, dx, dy, dw, dh);
            ctx.restore();
            return { x: dx, y: dy, w: dw, h: dh };
        },

        /**
         * 原比例自适应拼图布局（Justified Rows）：
         * 保持照片顺序，穷举所有分行方式（n ≤ 8 时 ≤ 128 种），每行等高、行宽撑满版心，
         * 行高 rowH = (areaW - 外框留白 - gap × (k-1)) / Σ ar_i；总高度超出版心则整体等比缩放并居中，
         * 选取照片实际覆盖面积最大的方案。返回每张照片的外框与相片矩形，照片矩形宽高比严格等于原图。
         */
        _layoutPhotoCollage(items, areaX, areaY, areaW, areaH, gap = 14, opts = {}) {
            const n = items.length;
            if (!n || areaW <= 0 || areaH <= 0) return [];
            const pad = opts.pad ?? 8;          // 相纸四周留白
            const capH = opts.capH ?? 22;       // 底部图注高度
            const ars = items.map(it => Math.max(0.2, Math.min(5, it.ar || 1)));
            let best = null;

            const evaluate = (rows) => {
                const r = rows.length;
                const phs = rows.map(row => {
                    const sumAr = row.reduce((s, i) => s + ars[i], 0);
                    const k = row.length;
                    return (areaW - k * pad * 2 - gap * (k - 1)) / sumAr;
                });
                if (phs.some(h => h <= 8)) return null;
                const fixedH = r * (pad * 2 + capH) + gap * (r - 1);
                const sumPh = phs.reduce((s, h) => s + h, 0);
                let s = Math.min(1, (areaH - fixedH) / sumPh);
                if (!(s > 0)) return null;
                // 避免单张照片被放得过大（单行少图时上限为版心高度）
                const totalH = sumPh * s + fixedH;
                let area = 0;
                rows.forEach((row, ri) => {
                    const ph = phs[ri] * s;
                    row.forEach(i => { area += ph * ph * ars[i]; });
                });
                // 轻微惩罚过于悬殊的行高，令拼图更加均衡
                const maxPh = Math.max(...phs), minPh = Math.min(...phs);
                const balance = minPh / maxPh;
                const score = area * (0.85 + 0.15 * balance);
                return { rows, phs, s, totalH, score };
            };

            const maxEnum = Math.min(n, 8);
            if (n <= maxEnum) {
                const combos = 1 << (n - 1);
                for (let mask = 0; mask < combos; mask++) {
                    const rows = [];
                    let cur = [0];
                    for (let i = 1; i < n; i++) {
                        if (mask & (1 << (i - 1))) { rows.push(cur); cur = [i]; }
                        else cur.push(i);
                    }
                    rows.push(cur);
                    if (rows.some(rw => rw.length > 4)) continue;
                    const res = evaluate(rows);
                    if (res && (!best || res.score > best.score)) best = res;
                }
            }
            if (!best) {
                // 兜底：每行 3 张顺序排布
                const rows = [];
                for (let i = 0; i < n; i += 3) rows.push(Array.from({ length: Math.min(3, n - i) }, (_, k) => i + k));
                best = evaluate(rows);
                if (!best) return [];
            }

            const out = [];
            let cy = areaY + Math.max(0, (areaH - best.totalH) / 2);
            best.rows.forEach((row, ri) => {
                const ph = best.phs[ri] * best.s;
                const rowW = row.reduce((s, i) => s + ars[i] * ph + pad * 2, 0) + gap * (row.length - 1);
                let cx = areaX + Math.max(0, (areaW - rowW) / 2);
                row.forEach(i => {
                    const pw = ars[i] * ph;
                    out.push({
                        item: items[i],
                        frame: { x: cx, y: cy, w: pw + pad * 2, h: ph + pad * 2 + capH },
                        photo: { x: cx + pad, y: cy + pad, w: pw, h: ph }
                    });
                    cx += pw + pad * 2 + gap;
                });
                cy += ph + pad * 2 + capH + gap;
            });
            return out;
        },

        // 在指定版心区域绘制原比例零裁切拼图（经典版：拍立得相纸；画报版：极简细边）
        _drawPhotoCollage(ctx, th, photos, imgMap, area, opts = {}) {
            const items = (photos || []).map(p => {
                const img = imgMap.get(p.url);
                return img && img.naturalWidth ? { ...p, img, ar: img.naturalWidth / img.naturalHeight } : null;
            }).filter(Boolean);
            if (!items.length) return false;
            const clean = opts.style === 'clean';
            const pad = clean ? 0 : (items.length > 3 ? 6 : 9);
            const capH = opts.noCaption ? 0 : (items.length > 4 ? 18 : 22);
            const gap = opts.gap ?? (items.length > 3 ? 10 : 14);
            const cells = this._layoutPhotoCollage(items, area.x, area.y, area.w, area.h, gap, { pad, capH });
            for (const c of cells) {
                const f = c.frame, p = c.photo;
                ctx.save();
                this._drawPosterRoundRect(ctx, f.x, f.y, f.w, f.h, clean ? 6 : 8);
                ctx.fillStyle = clean ? th.cardBg : th.polaroidBg;
                ctx.shadowColor = 'rgba(0,0,0,0.28)';
                ctx.shadowBlur = clean ? 6 : 14;
                ctx.shadowOffsetY = clean ? 2 : 5;
                ctx.fill();
                ctx.restore();
                ctx.save();
                this._drawPosterRoundRect(ctx, f.x, f.y, f.w, f.h, clean ? 6 : 8);
                ctx.strokeStyle = th.cardBorder;
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.restore();
                // 相片严格按原宽高比完整绘制（p.w / p.h === 原图比例），无任何裁切
                ctx.save();
                this._drawPosterRoundRect(ctx, p.x, p.y, p.w, p.h, clean ? 6 : 3);
                ctx.clip();
                ctx.drawImage(c.item.img, 0, 0, c.item.img.naturalWidth, c.item.img.naturalHeight, p.x, p.y, p.w, p.h);
                ctx.restore();
                if (capH > 0) {
                    ctx.fillStyle = clean ? th.secondaryText : th.polaroidText;
                    ctx.font = `${capH >= 22 ? 12 : 10}px "Noto Sans SC", sans-serif`;
                    ctx.textAlign = 'center';
                    const capTxt = [c.item.caption, opts.showDate && c.item.date ? c.item.date : ''].filter(Boolean).join(' · ');
                    ctx.fillText(this._fitCanvasText(ctx, capTxt, Math.max(30, f.w - 12)), f.x + f.w / 2, p.y + p.h + capH - 6);
                    ctx.textAlign = 'left';
                }
            }
            return true;
        },

        async renderPhotobookCurrentSpread() {
            const spreads = this._photobookSpreads || [];
            const data = this._photobookBookData;
            if (!spreads.length || !data) return;

            const idx = Math.max(0, Math.min(spreads.length - 1, this._photobookSpreadIndex));
            const spread = spreads[idx];
            const themeKey = document.getElementById('photobookThemeSelect')?.value || 'obsidian';
            const layoutKey = document.getElementById('photobookLayoutSelect')?.value || 'classic';

            // 更新章节胶囊与页码按钮状态
            const pillsEl = document.getElementById('photobookChapterPills');
            if (pillsEl) {
                pillsEl.innerHTML = spreads.map((sp, i) => `
                    <button type="button" data-pb-spread-idx="${i}" class="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${i === idx ? 'bg-amber-400 text-slate-950 shadow' : 'glass-subtle text-slate-300 hover:bg-white/10'}">
                        ${this.escapeHtml(sp.label)}
                    </button>
                `).join('');
            }
            const ind = document.getElementById('photobookPageIndicator');
            if (ind) ind.textContent = `跨页 ${idx + 1} / ${spreads.length}`;
            const prevBtn = document.getElementById('btnPhotobookPrev');
            const nextBtn = document.getElementById('btnPhotobookNext');
            if (prevBtn) prevBtn.disabled = idx === 0;
            if (nextBtn) nextBtn.disabled = idx >= spreads.length - 1;

            const canvas = document.getElementById('photobookCanvas');
            if (!canvas) return;
            const W = 1240, H = 820, scale = 2;
            // 先在离屏画布完成异步排印，再一次性贴到可见画布，避免快速翻页时多次异步绘制相互覆盖
            const token = (this._photobookRenderToken = (this._photobookRenderToken || 0) + 1);
            const off = document.createElement('canvas');
            off.width = W * scale;
            off.height = H * scale;
            const offCtx = off.getContext('2d');
            offCtx.setTransform(scale, 0, 0, scale, 0, 0);
            await this.drawPhotobookSpreadOnCtx(offCtx, W, H, data, spread, idx, spreads.length, themeKey, layoutKey);
            if (token !== this._photobookRenderToken) return;
            canvas.width = W * scale;
            canvas.height = H * scale;
            canvas.getContext('2d').drawImage(off, 0, 0);
        },

        // 收集某一跨页需要预解码的全部照片（首页/尾页仅使用用户自定义上传照片，机票与城市照片仅出现于对应行程页）
        _collectPhotobookSpreadPhotos(data, spread) {
            const list = [];
            if (spread.kind === 'cover') {
                list.push(...(data.coverPhotos || []).slice(0, 3));
            } else if (spread.kind === 'chronicle') {
                for (const it of (spread.items || [])) list.push(...(it.photos || []).slice(0, 5));
            } else if (spread.kind === 'gallery_colophon') {
                list.push(...(data.backPhotos || []).slice(0, 3));
            }
            return list;
        },

        async drawPhotobookSpreadOnCtx(ctx, W, H, data, spread, spreadIdx, totalSpreads, themeKey, layoutKey) {
            const th = this.getPhotobookThemeSpec(themeKey);
            const isClassic = layoutKey !== 'magazine';
            const collageStyle = isClassic ? 'polaroid' : 'clean';
            const midX = W / 2;

            // 预解码当前跨页所需的照片
            const urlsToLoad = new Set(this._collectPhotobookSpreadPhotos(data, spread).map(p => p.url).filter(Boolean));
            const imgMap = new Map();
            await Promise.all([...urlsToLoad].map(async u => {
                const img = await this._loadImageAsync(u);
                if (img) imgMap.set(u, img);
            }));

            // 1. 书壳底垫与左右双联内页纸张
            ctx.fillStyle = th.outerBg;
            ctx.fillRect(0, 0, W, H);

            const m = 18;
            const bookW = W - m * 2, bookH = H - m * 2;
            this._drawPosterRoundRect(ctx, m, m, bookW, bookH, 18);
            ctx.save();
            ctx.clip();

            ctx.fillStyle = th.pageBgLeft;
            ctx.fillRect(m, m, bookW / 2, bookH);
            ctx.fillStyle = th.pageBgRight;
            ctx.fillRect(midX, m, bookW / 2, bookH);

            // 经典精装书脊立体折痕阴影 vs 现代画报中轴细线
            if (isClassic) {
                const spGrad = ctx.createLinearGradient(midX - 28, 0, midX + 28, 0);
                spGrad.addColorStop(0, 'rgba(0,0,0,0)');
                spGrad.addColorStop(0.46, th.spineShadow);
                spGrad.addColorStop(0.5, th.spineShadow);
                spGrad.addColorStop(0.54, 'rgba(255,255,255,0.06)');
                spGrad.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = spGrad;
                ctx.fillRect(midX - 28, m, 56, bookH);

                // 精装内框细金线
                ctx.strokeStyle = th.cardBorder;
                ctx.lineWidth = 1;
                ctx.strokeRect(m + 22, m + 22, bookW / 2 - 42, bookH - 44);
                ctx.strokeRect(midX + 20, m + 22, bookW / 2 - 42, bookH - 44);
            } else {
                ctx.strokeStyle = th.cardBorder;
                ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.moveTo(midX, m + 28); ctx.lineTo(midX, H - m - 28); ctx.stroke();
            }

            // 页眉与页码角标
            const leftPageNum = spreadIdx * 2 + 1;
            const rightPageNum = spreadIdx * 2 + 2;
            ctx.font = '600 11px "Noto Sans SC", sans-serif';
            ctx.fillStyle = th.mutedText;
            ctx.textAlign = 'left';
            ctx.fillText(`STARPATH PHOTOBOOK  ·  ${this._fitCanvasText(ctx, data.title, 320)}`, m + 38, m + 44);
            ctx.textAlign = 'right';
            ctx.fillText(spread.label.toUpperCase(), W - m - 38, m + 44);
            ctx.font = 'bold 11px monospace';
            ctx.textAlign = 'left';
            ctx.fillText(`P.${String(leftPageNum).padStart(2, '0')}`, m + 38, H - m - 28);
            ctx.textAlign = 'right';
            ctx.fillText(`P.${String(rightPageNum).padStart(2, '0')}`, W - m - 38, H - m - 28);
            ctx.textAlign = 'left';

            const padL = m + 42, pageInnerW = bookW / 2 - 80;
            const rightX = midX + 38;

            // 2. 分章节绘制跨页内容
            if (spread.kind === 'cover') {
                // 左页：珍藏版扉页与核心铭牌
                ctx.fillStyle = th.accent;
                ctx.font = 'bold 12px monospace';
                ctx.fillText('LIMITED COLLECTOR EDITION · 旅途典藏纪念册', padL, 128);

                ctx.fillStyle = th.primaryText;
                ctx.font = 'bold 34px "Noto Sans SC", sans-serif';
                const titleLines = this._wrapPhotobookLines(ctx, data.title, pageInnerW, 2);
                titleLines.forEach((ln, idx) => ctx.fillText(ln, padL, 182 + idx * 44));

                const subY = 182 + titleLines.length * 44 + 8;
                ctx.fillStyle = th.accent2;
                ctx.font = '600 15px "Noto Sans SC", sans-serif';
                ctx.fillText(this._fitCanvasText(ctx, `目的地：${data.subtitle}`, pageInnerW), padL, subY);

                const dateSpanTxt = data.minDate ? `${data.minDate.replace(/-/g, '.')}${data.maxDate && data.maxDate !== data.minDate ? ' — ' + data.maxDate.replace(/-/g, '.') : ''}` : '时光典藏卷';
                ctx.fillStyle = th.mutedText;
                ctx.font = '14px monospace';
                ctx.fillText(`DATE  ${dateSpanTxt}`, padL, subY + 28);

                // 4 大核心统计徽章矩阵
                const stats = [
                    ['旅途跨度', `${data.spanDays || 1}`, 'DAYS'],
                    ['涉足城市', `${data.cityCount}`, 'CITIES'],
                    ['记录航段', `${data.flightCount}`, 'FLIGHTS'],
                    ['探索里程', `${data.totalKm.toLocaleString()}`, 'KM']
                ];
                const boxW = (pageInnerW - 16) / 2, boxH = 88;
                stats.forEach(([lbl, val, unit], idx) => {
                    const bx = padL + (idx % 2) * (boxW + 16);
                    const by = 340 + Math.floor(idx / 2) * (boxH + 14);
                    this._drawPosterRoundRect(ctx, bx, by, boxW, boxH, 14);
                    ctx.fillStyle = th.cardBg; ctx.fill();
                    ctx.strokeStyle = th.cardBorder; ctx.stroke();
                    ctx.fillStyle = th.mutedText; ctx.font = '12px "Noto Sans SC", sans-serif';
                    ctx.fillText(lbl, bx + 18, by + 28);
                    ctx.fillStyle = idx % 2 === 0 ? th.accent : th.accent2;
                    ctx.font = 'bold 26px monospace';
                    ctx.fillText(val, bx + 18, by + 64);
                    ctx.fillStyle = th.mutedText; ctx.font = 'bold 10px monospace';
                    ctx.textAlign = 'right';
                    ctx.fillText(unit, bx + boxW - 16, by + 64);
                    ctx.textAlign = 'left';
                });

                // 驿站串联序言
                ctx.fillStyle = th.accent;
                ctx.font = 'bold 12px "Noto Sans SC", sans-serif';
                ctx.fillText('JOURNEY ROUTE · 旅途驿站动线', padL, 584);
                ctx.fillStyle = th.secondaryText;
                ctx.font = '13px "Noto Sans SC", sans-serif';
                const chainTxt = data.routeStops.length ? data.routeStops.join('  →  ') : '尚未录入具体驿站节点';
                const chainLines = this._wrapPhotobookLines(ctx, chainTxt, pageInnerW, 3);
                chainLines.forEach((ln, idx) => ctx.fillText(ln, padL, 610 + idx * 22));

                if (data.tripNotes) {
                    ctx.fillStyle = th.mutedText;
                    ctx.font = 'italic 12px "Noto Sans SC", sans-serif';
                    ctx.fillText(this._fitCanvasText(ctx, `“${data.tripNotes}”`, pageInnerW), padL, 706);
                }

                // 右页：用户自行上传的首页封面照片（1-3 张原比例零裁切拼图）或星盘徽章
                const coverPhotos = (data.coverPhotos || []).slice(0, 3);
                const drewCover = coverPhotos.length > 0 &&
                    this._drawPhotoCollage(ctx, th, coverPhotos, imgMap,
                        { x: rightX, y: 84, w: pageInnerW, h: 632 },
                        { style: collageStyle, noCaption: coverPhotos.every(p => !p.caption) });
                if (!drewCover) {
                    // 无照片时绘制精致罗盘星轨纪念纹章
                    const cx = rightX + pageInnerW / 2, cy = 405;
                    for (const [r, dash] of [[190, [4, 6]], [148, []], [104, [8, 5]]]) {
                        ctx.save();
                        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
                        ctx.setLineDash(dash);
                        ctx.strokeStyle = th.cardBorder; ctx.lineWidth = 1.5; ctx.stroke();
                        ctx.restore();
                    }
                    ctx.fillStyle = th.accent;
                    ctx.font = 'bold 42px serif';
                    ctx.textAlign = 'center';
                    ctx.fillText('✦', cx, cy + 14);
                    ctx.fillStyle = th.primaryText;
                    ctx.font = 'bold 18px "Noto Sans SC", sans-serif';
                    ctx.fillText('STARPATH VOYAGE ARCHIVE', cx, cy + 68);
                    ctx.fillStyle = th.mutedText;
                    ctx.font = '13px "Noto Sans SC", sans-serif';
                    ctx.fillText(`收录 ${data.cityCount} 座城市 · ${data.flightCount} 段航程`, cx, cy + 96);
                    ctx.font = '12px "Noto Sans SC", sans-serif';
                    ctx.fillText('可在上方「首页封面照」自行上传 1–3 张专属封面图', cx, cy + 126);
                    ctx.textAlign = 'left';
                }
            } else if (spread.kind === 'map_overview') {
                // 左页：真实地理矢量路线图
                ctx.fillStyle = th.accent;
                ctx.font = 'bold 12px monospace';
                ctx.fillText('GEOGRAPHIC FOOTPRINT MAP · 旅程专属地图', padL, 102);

                const mapX = padL, mapY = 120, mapW = pageInnerW, mapH = 440;
                this._drawPosterRoundRect(ctx, mapX, mapY, mapW, mapH, 16);
                ctx.save();
                ctx.clip();
                ctx.fillStyle = th.mapSea;
                ctx.fillRect(mapX, mapY, mapW, mapH);

                if (typeof d3 !== 'undefined') {
                    const pts = data.geoPoints.length ? data.geoPoints : [{ lon: 116.4, lat: 39.9, label: '北京' }];
                    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
                    for (const pt of pts) {
                        if (pt.lon < minLon) minLon = pt.lon;
                        if (pt.lon > maxLon) maxLon = pt.lon;
                        if (pt.lat < minLat) minLat = pt.lat;
                        if (pt.lat > maxLat) maxLat = pt.lat;
                    }
                    const padDeg = Math.max(5.5, Math.max(maxLon - minLon, maxLat - minLat) * 0.28);
                    const bboxGeo = {
                        type: 'MultiPoint',
                        coordinates: [
                            [Math.max(-179, minLon - padDeg), Math.max(-75, minLat - padDeg * 0.8)],
                            [Math.min(179, maxLon + padDeg), Math.min(78, maxLat + padDeg * 0.8)]
                        ]
                    };
                    const proj = d3.geoMercator().fitExtent([[mapX + 22, mapY + 22], [mapX + mapW - 22, mapY + mapH - 22]], bboxGeo);
                    const geoPath = d3.geoPath(proj, ctx);

                    const visitedIsos = new Set(pts.map(p => AppState.normalizeIso(p.iso)).filter(Boolean));
                    if (Array.isArray(MapEngine.countries) && MapEngine.countries.length) {
                        for (const feat of MapEngine.countries) {
                            ctx.beginPath();
                            geoPath(feat);
                            ctx.fillStyle = visitedIsos.has(feat.normIso) ? th.mapLandVisited : th.mapLand;
                            ctx.fill();
                            ctx.strokeStyle = th.mapBorder;
                            ctx.lineWidth = 0.8;
                            ctx.stroke();
                        }
                    }

                    // 经纬网细线
                    const grat = d3.geoGraticule().step([10, 10])();
                    ctx.beginPath();
                    geoPath(grat);
                    ctx.strokeStyle = th.mapBorder;
                    ctx.lineWidth = 0.45;
                    ctx.stroke();

                    // 绘制航线弧线与地面路线
                    for (const arc of data.geoArcs) {
                        const p1 = proj(arc.from), p2 = proj(arc.to);
                        if (!p1 || !p2) continue;
                        const mx = (p1[0] + p2[0]) / 2;
                        const my = (p1[1] + p2[1]) / 2 - Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * 0.18;
                        ctx.save();
                        ctx.beginPath();
                        ctx.moveTo(p1[0], p1[1]);
                        ctx.quadraticCurveTo(mx, my, p2[0], p2[1]);
                        ctx.strokeStyle = arc.isFlight ? th.accent2 : th.accent;
                        ctx.lineWidth = 2.3;
                        if (!arc.isFlight) ctx.setLineDash([6, 4]);
                        ctx.stroke();
                        ctx.restore();
                    }

                    // 绘制去重站点坐标与地名标签
                    const drawnLabels = [];
                    const seenStop = new Set();
                    pts.forEach((pt) => {
                        const key = `${pt.label}_${Math.round(pt.lon * 10)}_${Math.round(pt.lat * 10)}`;
                        if (seenStop.has(key)) return;
                        seenStop.add(key);
                        const xy = proj([pt.lon, pt.lat]);
                        if (!xy) return;
                        ctx.beginPath();
                        ctx.arc(xy[0], xy[1], 5.5, 0, Math.PI * 2);
                        ctx.fillStyle = pt.kind === 'airport' ? th.accent2 : th.accent;
                        ctx.fill();
                        ctx.lineWidth = 2;
                        ctx.strokeStyle = th.outerBg;
                        ctx.stroke();

                        const tooClose = drawnLabels.some(([lx, ly]) => Math.hypot(lx - xy[0], ly - xy[1]) < 36);
                        if (!tooClose && pt.label) {
                            drawnLabels.push(xy);
                            ctx.font = 'bold 12px "Noto Sans SC", sans-serif';
                            ctx.fillStyle = th.primaryText;
                            ctx.fillText(pt.label, xy[0] + 8, xy[1] + 4);
                        }
                    });
                }
                ctx.restore();
                this._drawPosterRoundRect(ctx, mapX, mapY, mapW, mapH, 16);
                ctx.strokeStyle = th.cardBorder; ctx.lineWidth = 1.5; ctx.stroke();

                // 地图下方图例与里程注记
                ctx.fillStyle = th.secondaryText;
                ctx.font = '13px "Noto Sans SC", sans-serif';
                ctx.fillText(`● 城市驿站 (${data.cityCount})    ● 民航航段 (${data.flightCount})    累计探索里程 ${data.totalKm.toLocaleString()} km`, mapX, mapY + mapH + 30);
                ctx.fillStyle = th.mutedText;
                ctx.font = '12px "Noto Sans SC", sans-serif';
                const stopSummary = data.routeStops.slice(0, 10).join(' → ');
                const stopLines = this._wrapPhotobookLines(ctx, `完整轨迹：${stopSummary || '自由漫游'}`, mapW, 3);
                stopLines.forEach((ln, idx) => ctx.fillText(ln, mapX, mapY + mapH + 56 + idx * 20));

                // 右页：登机牌珍藏票夹存根 / 行程纲要
                ctx.fillStyle = th.accent2;
                ctx.font = 'bold 12px monospace';
                ctx.fillText('BOARDING PASS STUBS & HIGHLIGHTS · 航段票根档案', rightX, 102);

                if (data.flights.length > 0) {
                    const showFlights = data.flights.slice(0, 5);
                    showFlights.forEach((fn, idx) => {
                        const fy = 120 + idx * 108;
                        const f = fn.flight;
                        this._drawPosterRoundRect(ctx, rightX, fy, pageInnerW, 96, 14);
                        ctx.fillStyle = th.cardBg; ctx.fill();
                        ctx.strokeStyle = th.cardBorder; ctx.stroke();

                        // 左侧航司色带
                        const pal = this.getAirlineBrandPalette(f);
                        this._drawPosterRoundRect(ctx, rightX, fy, 8, 96, 4);
                        ctx.fillStyle = pal.headerBg || th.accent2; ctx.fill();

                        ctx.fillStyle = th.accent;
                        ctx.font = 'bold 12px monospace';
                        ctx.fillText(`${f.date || '--'}  ${f.time || ''}`, rightX + 20, fy + 24);
                        ctx.fillStyle = th.mutedText;
                        ctx.textAlign = 'right';
                        ctx.fillText(`${fn.airline} · ${f.flightNumber || 'FLIGHT'}`, rightX + pageInnerW - 16, fy + 24);
                        ctx.textAlign = 'left';

                        ctx.fillStyle = th.primaryText;
                        ctx.font = 'bold 21px monospace';
                        ctx.fillText(`${fn.from?.iata || 'DEP'}  ✈  ${fn.to?.iata || 'ARR'}`, rightX + 20, fy + 56);

                        ctx.fillStyle = th.secondaryText;
                        ctx.font = '13px "Noto Sans SC", sans-serif';
                        ctx.fillText(`${fn.from?.city || ''} → ${fn.to?.city || ''}`, rightX + 205, fy + 54);

                        ctx.fillStyle = th.mutedText;
                        ctx.font = '11px monospace';
                        const metaParts = [
                            f.aircraftModel ? `机型 ${f.aircraftModel}` : '',
                            f.registration ? `机号 ${f.registration}` : '',
                            f.seat ? `座位 ${f.seat}` : '',
                            `${fn.km} km`
                        ].filter(Boolean).join('   |   ');
                        ctx.fillText(this._fitCanvasText(ctx, metaParts, pageInnerW - 36), rightX + 20, fy + 80);
                    });
                    if (data.flights.length > 5) {
                        ctx.fillStyle = th.mutedText;
                        ctx.font = '12px "Noto Sans SC", sans-serif';
                        ctx.fillText(`… 另有 ${data.flights.length - 5} 段航程收录于后续内页`, rightX, 682);
                    }
                } else {
                    // 无航班时展示陆路/邮轮城市驿站名录
                    const cityEntries = data.entries.filter(e => e.type === 'city').slice(0, 6);
                    if (!cityEntries.length) {
                        ctx.fillStyle = th.mutedText;
                        ctx.font = '14px "Noto Sans SC", sans-serif';
                        ctx.fillText('本次旅程暂未绑定航班票根记录', rightX, 160);
                    } else {
                        cityEntries.forEach((ce, idx) => {
                            const cy = 122 + idx * 92;
                            this._drawPosterRoundRect(ctx, rightX, cy, pageInnerW, 80, 14);
                            ctx.fillStyle = th.cardBg; ctx.fill();
                            ctx.strokeStyle = th.cardBorder; ctx.stroke();
                            ctx.fillStyle = th.accent;
                            ctx.font = 'bold 13px monospace';
                            ctx.fillText(`STOP ${String(idx + 1).padStart(2, '0')} · ${ce.date || '旅途打卡'}`, rightX + 18, cy + 28);
                            ctx.fillStyle = th.primaryText;
                            ctx.font = 'bold 17px "Noto Sans SC", sans-serif';
                            ctx.fillText(`${ce.city.name} · ${ce.city.country}`, rightX + 18, cy + 56);
                        });
                    }
                }
            } else if (spread.kind === 'chronicle') {
                // 左右两页各排布一条按日编年图文记录
                const items = spread.items || [];
                const drawChronicleItem = (item, x0, slotIdx) => {
                    if (!item) {
                        ctx.fillStyle = th.mutedText;
                        ctx.font = 'italic 13px "Noto Sans SC", sans-serif';
                        ctx.fillText('— 旅途留白 · 记录沿途的心动瞬间 —', x0 + 20, 400);
                        return;
                    }
                    const globalNo = (spread.startIdx || 0) + slotIdx + 1;
                    // 日期角标胶囊
                    this._drawPosterRoundRect(ctx, x0, 86, pageInnerW, 38, 10);
                    ctx.fillStyle = th.cardBg; ctx.fill();
                    ctx.strokeStyle = th.cardBorder; ctx.stroke();
                    ctx.fillStyle = th.accent;
                    ctx.font = 'bold 12px monospace';
                    ctx.fillText(`CHAPTER ${String(globalNo).padStart(2, '0')}  ·  ${item.date || 'DATE FLEXIBLE'}`, x0 + 14, 110);

                    if (item.type === 'city') {
                        const v = item.visit || {};
                        ctx.fillStyle = th.primaryText;
                        ctx.font = 'bold 26px "Noto Sans SC", sans-serif';
                        ctx.fillText(this._fitCanvasText(ctx, `${item.city.name} · ${item.city.country}`, pageInnerW), x0, 164);

                        const stars = '★'.repeat(Math.max(1, Math.min(5, Number(v.rating) || 5)));
                        const metaChips = [
                            stars,
                            v.days ? `停留 ${v.days} 天` : '',
                            item.isEntry ? '🛂 入境口岸' : '',
                            ...(Array.isArray(v.tags) ? v.tags.slice(0, 3) : [])
                        ].filter(Boolean).join('   ·   ');
                        ctx.fillStyle = th.accent2;
                        ctx.font = '600 12px "Noto Sans SC", sans-serif';
                        ctx.fillText(this._fitCanvasText(ctx, metaChips, pageInnerW), x0, 190);

                        const noteTxt = v.notes || `漫步于${item.city.name}街头，将沿途的风景与温度收录进星迹纪念册。`;
                        const cityPhotos = (item.photos || []).slice(0, 5);
                        ctx.fillStyle = th.secondaryText;
                        ctx.font = '14px "Noto Sans SC", sans-serif';
                        const lines = this._wrapPhotobookLines(ctx, noteTxt, pageInnerW, cityPhotos.length ? (cityPhotos.length > 2 ? 3 : 4) : 20);
                        lines.forEach((ln, lIdx) => ctx.fillText(ln, x0, 224 + lIdx * 24));

                        // 本站全部照片（最多 5 张）按原比例零裁切拼图排入正文下方
                        if (cityPhotos.length) {
                            const top = 224 + lines.length * 24 + 6;
                            this._drawPhotoCollage(ctx, th, cityPhotos, imgMap,
                                { x: x0, y: top, w: pageInnerW, h: 748 - top },
                                { style: collageStyle });
                        }
                    } else if (item.type === 'flight') {
                        const f = item.flight;
                        ctx.fillStyle = th.primaryText;
                        ctx.font = 'bold 25px "Noto Sans SC", sans-serif';
                        ctx.fillText(this._fitCanvasText(ctx, `✈️ ${item.from?.city || item.from?.iata || '出发'} → ${item.to?.city || item.to?.iata || '抵达'}`, pageInnerW), x0, 164);

                        ctx.fillStyle = th.accent2;
                        ctx.font = 'bold 13px monospace';
                        ctx.fillText(`${item.airline}  ·  ${f.flightNumber || ''}  ·  ${item.km} km`, x0, 192);

                        // 登机牌详情卡片
                        this._drawPosterRoundRect(ctx, x0, 214, pageInnerW, 118, 14);
                        ctx.fillStyle = th.cardBg; ctx.fill();
                        ctx.strokeStyle = th.cardBorder; ctx.stroke();
                        const specs = [
                            ['起飞时刻', f.time || '--:--'],
                            ['执飞机型', f.aircraftModel || '民航客机'],
                            ['飞机机号', f.registration || '--'],
                            ['舱位座位', `${f.cabinClass || '经济舱'} ${f.seat || ''}`.trim()]
                        ];
                        specs.forEach(([k, val], sIdx) => {
                            const sx = x0 + 18 + (sIdx % 2) * (pageInnerW / 2 - 10);
                            const sy = 244 + Math.floor(sIdx / 2) * 48;
                            ctx.fillStyle = th.mutedText; ctx.font = '11px "Noto Sans SC", sans-serif';
                            ctx.fillText(k, sx, sy);
                            ctx.fillStyle = th.primaryText; ctx.font = 'bold 14px monospace';
                            ctx.fillText(this._fitCanvasText(ctx, val, pageInnerW / 2 - 30), sx, sy + 20);
                        });

                        let flightPhotoTop = 352;
                        if (f.notes) {
                            ctx.fillStyle = th.secondaryText;
                            ctx.font = '13px "Noto Sans SC", sans-serif';
                            const fLines = this._wrapPhotobookLines(ctx, f.notes, pageInnerW, 3);
                            fLines.forEach((ln, idx) => ctx.fillText(ln, x0, 360 + idx * 22));
                            flightPhotoTop = 360 + fLines.length * 22;
                        }

                        // 拍机纪念 / 实拍登机牌 / Flight Log 全部按原比例零裁切拼图
                        const fPhotos = (item.photos || []).slice(0, 5);
                        if (fPhotos.length) {
                            this._drawPhotoCollage(ctx, th, fPhotos, imgMap,
                                { x: x0, y: flightPhotoTop, w: pageInnerW, h: 748 - flightPhotoTop },
                                { style: collageStyle });
                        }
                    } else {
                        // 每日行程志
                        ctx.fillStyle = th.primaryText;
                        ctx.font = 'bold 24px "Noto Sans SC", sans-serif';
                        ctx.fillText(this._fitCanvasText(ctx, `📋 ${item.title}`, pageInnerW), x0, 164);
                        if (item.hotel) {
                            ctx.fillStyle = th.accent2;
                            ctx.font = '13px "Noto Sans SC", sans-serif';
                            ctx.fillText(`🏨 住宿记录：${item.hotel}`, x0, 194);
                        }
                        ctx.fillStyle = th.secondaryText;
                        ctx.font = '14px "Noto Sans SC", sans-serif';
                        const dLines = this._wrapPhotobookLines(ctx, item.summary || '今日旅途按计划顺利推进。', pageInnerW, 12);
                        dLines.forEach((ln, idx) => ctx.fillText(ln, x0, 232 + idx * 24));
                    }
                };

                drawChronicleItem(items[0], padL, 0);
                drawChronicleItem(items[1], rightX, 1);
            } else if (spread.kind === 'gallery_colophon') {
                // 左页：用户自行上传的尾页封底照片（1-3 张原比例零裁切拼图，与行程页城市/机票照片严格分离）
                ctx.fillStyle = th.accent;
                ctx.font = 'bold 12px monospace';
                ctx.fillText('CLOSING MEMORIES · 尾页专属影集', padL, 102);

                const backPhotos = (data.backPhotos || []).slice(0, 3);
                const drewBack = backPhotos.length > 0 &&
                    this._drawPhotoCollage(ctx, th, backPhotos, imgMap, { x: padL, y: 118, w: pageInnerW, h: 630 }, { style: collageStyle, noCaption: backPhotos.every(p => !p.caption) });
                if (!drewBack) {
                    this._drawPosterRoundRect(ctx, padL, 130, pageInnerW, 540, 16);
                    ctx.fillStyle = th.cardBg; ctx.fill();
                    ctx.strokeStyle = th.cardBorder; ctx.stroke();
                    ctx.fillStyle = th.secondaryText;
                    ctx.font = '15px "Noto Sans SC", sans-serif';
                    ctx.textAlign = 'center';
                    ctx.fillText('可在上方「尾页封底照」自行上传 1–3 张专属照片', padL + pageInnerW / 2, 385);
                    ctx.fillStyle = th.mutedText;
                    ctx.font = '13px "Noto Sans SC", sans-serif';
                    ctx.fillText('机票与城市到访照片已严格收录在对应的旅途手账内页', padL + pageInnerW / 2, 418);
                    ctx.textAlign = 'left';
                }

                // 右页：封底寄语与珍藏印鉴
                const cx = rightX + pageInnerW / 2;
                this._drawPosterRoundRect(ctx, rightX + 24, 150, pageInnerW - 48, 500, 20);
                ctx.fillStyle = th.cardBg; ctx.fill();
                ctx.strokeStyle = th.cardBorder; ctx.lineWidth = 1.5; ctx.stroke();

                ctx.textAlign = 'center';
                ctx.fillStyle = th.accent;
                ctx.font = 'bold 34px serif';
                ctx.fillText('✦', cx, 232);
                ctx.fillStyle = th.primaryText;
                ctx.font = 'bold 22px "Noto Sans SC", sans-serif';
                ctx.fillText('山海有归期 · 星迹永留存', cx, 282);
                ctx.fillStyle = th.secondaryText;
                ctx.font = '14px "Noto Sans SC", sans-serif';
                ctx.fillText('每一次出发与抵达，都在地球上刻下独一无二的坐标。', cx, 322);
                ctx.fillText(`谨以此册珍藏「${this._fitCanvasText(ctx, data.title, pageInnerW - 140)}」的全部记忆。`, cx, 350);

                ctx.strokeStyle = th.cardBorder;
                ctx.beginPath(); ctx.moveTo(cx - 110, 392); ctx.lineTo(cx + 110, 392); ctx.stroke();

                ctx.fillStyle = th.accent2;
                ctx.font = 'bold 14px monospace';
                ctx.fillText(`${data.spanDays || 1} 天旅程  ·  ${data.cityCount} 座城市  ·  ${data.flightCount} 段航班`, cx, 434);
                ctx.fillText(`总探索航迹 ${data.totalKm.toLocaleString()} KM`, cx, 462);

                // 朱砂/烫金藏书印章框
                this._drawPosterRoundRect(ctx, cx - 96, 506, 192, 54, 10);
                ctx.strokeStyle = th.accent; ctx.lineWidth = 2; ctx.stroke();
                ctx.fillStyle = th.accent;
                ctx.font = 'bold 13px "Noto Sans SC", sans-serif';
                ctx.fillText('星迹 · 环球旅行纪念册', cx, 530);
                ctx.font = '10px monospace';
                ctx.fillText(`ARCHIVED ${GeoUtils.getLocalDateStr()}`, cx, 548);
                ctx.textAlign = 'left';
            }

            ctx.restore();
        },

        async exportPhotobookCurrentPagePng() {
            const canvas = document.getElementById('photobookCanvas');
            if (!canvas || !this._photobookBookData) return;
            await this.renderPhotobookCurrentSpread();
            const pIdx = this._photobookSpreadIndex + 1;
            this._downloadCanvasPng(canvas, `星迹旅行纪念册_${this._photobookBookData.title}_第${pIdx}跨页.png`, `纪念册第 ${pIdx} 跨页超清图`);
        },

        async exportPhotobookAllSpreadsPng() {
            if (this._photobookExporting || !this._photobookBookData) return;
            const spreads = this._photobookSpreads || [];
            if (!spreads.length) return;
            this._photobookExporting = true;
            this.showToast(`正在排印整本纪念册（共 ${spreads.length} 跨页），请稍候...`, 'info');
            try {
                const themeKey = document.getElementById('photobookThemeSelect')?.value || 'obsidian';
                const layoutKey = document.getElementById('photobookLayoutSelect')?.value || 'classic';
                const th = this.getPhotobookThemeSpec(themeKey);
                const pageW = 1240, pageH = 820, gap = 28, pad = 28;
                const totalW = pageW + pad * 2;
                const totalH = pad * 2 + spreads.length * pageH + (spreads.length - 1) * gap;
                const dpr = spreads.length > 8 ? 1.5 : 2;
                const outCanvas = document.createElement('canvas');
                outCanvas.width = Math.round(totalW * dpr);
                outCanvas.height = Math.round(totalH * dpr);
                const ctx = outCanvas.getContext('2d');
                ctx.scale(dpr, dpr);
                ctx.fillStyle = th.outerBg;
                ctx.fillRect(0, 0, totalW, totalH);

                const tempCanvas = document.createElement('canvas');
                tempCanvas.width = pageW * 2;
                tempCanvas.height = pageH * 2;
                const tCtx = tempCanvas.getContext('2d');

                for (let i = 0; i < spreads.length; i++) {
                    tCtx.setTransform(2, 0, 0, 2, 0, 0);
                    tCtx.clearRect(0, 0, pageW, pageH);
                    await this.drawPhotobookSpreadOnCtx(tCtx, pageW, pageH, this._photobookBookData, spreads[i], i, spreads.length, themeKey, layoutKey);
                    const y = pad + i * (pageH + gap);
                    ctx.drawImage(tempCanvas, 0, 0, pageW * 2, pageH * 2, pad, y, pageW, pageH);
                }
                this._downloadCanvasPng(outCanvas, `星迹电子旅行纪念册长卷_${this._photobookBookData.title}_${GeoUtils.getLocalDateStr()}.png`, `整本旅行纪念册长卷（${spreads.length} 跨页）`);
            } finally {
                this._photobookExporting = false;
            }
        },
});
