Object.assign(UI, {
        aircraftStatsMode: 'family',
        provinceAtlasFilter: 'all',

        _lightboxState: { items: [], index: 0, zoom: 1, cityId: null, currentSrc: '', currentCaption: '', reqToken: 0 },

        openPhotoLightbox(src, caption = '', meta = '', opts = {}) {
            const hasList = Array.isArray(opts.items) && opts.items.length > 0;
            if (!src && !opts.photoId && !hasList) return;
            const items = hasList
                ? opts.items
                : [{ photoId: opts.photoId || '', src: src || '', thumbSrc: opts.thumbSrc || src || '', caption: caption || '星迹拍立得手账', meta: meta || '', cityId: opts.cityId || null }];
            const index = Math.max(0, Math.min(items.length - 1, Number(opts.index) || 0));
            this._lightboxState = { items, index, zoom: 1, cityId: items[index].cityId || opts.cityId || null, currentSrc: '', currentCaption: '', reqToken: (this._lightboxState?.reqToken || 0) + 1 };
            this._renderLightboxCurrent();
            document.getElementById('photoLightboxModal').classList.remove('hidden');
        },

        _renderLightboxCurrent() {
            const st = this._lightboxState;
            const item = st.items[st.index];
            if (!item) return;
            st.zoom = 1;
            st.cityId = item.cityId || null;
            st.currentCaption = item.caption || '星迹拍立得手账';
            st.reqToken = (st.reqToken || 0) + 1;
            const myToken = st.reqToken;
            const initialSrc = item.src || item.thumbSrc || (item.photoId ? PhotoStore.getThumb(item.photoId) : '') || PhotoStore.MISSING_PLACEHOLDER;
            st.currentSrc = initialSrc;
            const img = document.getElementById('lightboxImg');
            const capEl = document.getElementById('lightboxCaption');
            const metaEl = document.getElementById('lightboxMeta');
            const prevBtn = document.getElementById('btnLightboxPrev');
            const nextBtn = document.getElementById('btnLightboxNext');
            const flyBtn = document.getElementById('btnLightboxFlyTo');
            img.style.transform = 'scale(1)';
            document.getElementById('lightboxZoomBadge').textContent = '100%';
            img.onload = () => {
                if (this._lightboxState.reqToken !== myToken) return;
                const resTag = img.naturalWidth > 0 ? ` · ${img.naturalWidth}×${img.naturalHeight} px` : '';
                const pageTag = st.items.length > 1 ? ` · 第 ${st.index + 1}/${st.items.length} 张` : '';
                metaEl.textContent = `${item.meta || ''}${resTag}${pageTag}`.replace(/^\s*·\s*/, '');
            };
            img.onerror = () => {
                if (this._lightboxState.reqToken !== myToken) return;
                if (img.src !== PhotoStore.MISSING_PLACEHOLDER) {
                    img.src = PhotoStore.MISSING_PLACEHOLDER;
                    metaEl.textContent = `${item.meta || ''} · 原图加载失败或已丢失`.replace(/^\s*·\s*/, '');
                }
            };
            img.src = initialSrc;
            capEl.textContent = st.currentCaption;
            metaEl.textContent = item.meta || '';
            if (prevBtn) prevBtn.classList.toggle('hidden', st.items.length <= 1);
            if (nextBtn) nextBtn.classList.toggle('hidden', st.items.length <= 1);
            if (flyBtn) flyBtn.classList.toggle('hidden', !st.cityId);

            // 若传入 photoId 且 2K 原图不在内存 LRU 中，异步按需从 IndexedDB 读取并无缝切换为高清原图
            if (item.photoId && !PhotoStore.memory.has(item.photoId)) {
                PhotoStore.getFullAsync(item.photoId).then((fullUrl) => {
                    if (!fullUrl || this._lightboxState.reqToken !== myToken) return;
                    if (fullUrl !== img.src) {
                        st.currentSrc = fullUrl;
                        item.src = fullUrl;
                        img.src = fullUrl;
                    }
                }).catch(() => {});
            }
        },

        adjustLightboxZoom(delta) {
            const st = this._lightboxState;
            const next = Math.max(1, Math.min(3.5, Math.round((st.zoom + delta) * 100) / 100));
            st.zoom = next;
            const img = document.getElementById('lightboxImg');
            if (img) img.style.transform = `scale(${next})`;
            const badge = document.getElementById('lightboxZoomBadge');
            if (badge) badge.textContent = `${Math.round(next * 100)}%`;
        },

        stepLightbox(dir) {
            const st = this._lightboxState;
            if (!st.items || st.items.length <= 1) return;
            st.index = (st.index + dir + st.items.length) % st.items.length;
            this._renderLightboxCurrent();
        },

        collectAllGalleryPhotos() {
            const out = [];
            for (const city of AppState.getAllCities()) {
                if (!AppState.visited[city.id]) continue;
                const visits = AppState.getVisitRecords(city.id);
                visits.forEach((v, vIdx) => {
                    const photos = Array.isArray(v.photos) ? v.photos : [];
                    photos.forEach((p, pIdx) => {
                        const hasPhoto = PhotoStore.has(p.id) || Boolean(p.dataUrl);
                        if (!hasPhoto) return;
                        const thumbUrl = PhotoStore.getThumb(p.id) || p.dataUrl || '';
                        out.push({
                            photoId: p.id,
                            src: PhotoStore.memory.get(p.id) || p.dataUrl || thumbUrl,
                            thumbSrc: thumbUrl,
                            caption: p.caption || `${city.name}${v.tripLabel ? ' · ' + v.tripLabel : ''}`,
                            rawCaption: p.caption || '',
                            date: v.date || '',
                            year: v.date ? String(v.date).slice(0, 4) : '',
                            tags: Array.isArray(v.tags) ? v.tags : [],
                            notes: v.notes || '',
                            cityId: city.id,
                            cityName: city.name,
                            country: city.country || '',
                            continent: city.continent || '亚洲',
                            visitIndex: vIdx,
                            photoIndex: pIdx
                        });
                    });
                });
            }
            out.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || a.cityName.localeCompare(b.cityName, 'zh-CN'));
            return out;
        },

        // 仅展示已去过的大洲与国家/地区，并支持选择大洲后联动筛选该洲已去过的国家
        refreshGalleryLocationFilters(keepContinent = false) {
            const contSel = document.getElementById('galleryContinentFilter');
            const countrySel = document.getElementById('galleryCountryFilter');
            if (!contSel || !countrySel) return;

            const visitedPairs = [];
            for (const c of AppState.getAllCities()) {
                if (!AppState.visited[c.id]) continue;
                const cont = String(c.continent || '亚洲').trim();
                const country = String(c.country || '').trim();
                if (cont && country) visitedPairs.push({ continent: cont, country });
            }
            for (const apt of AppState.getUsedAirports(true, true)) {
                const cont = AppState.getAirportContinent(apt);
                const country = String(apt.country || '').trim();
                if (cont && country) visitedPairs.push({ continent: cont, country });
            }

            const contOrder = ['亚洲', '欧洲', '北美洲', '南美洲', '大洋洲', '非洲', '南极洲'];
            const visitedContinents = contOrder.filter(ct => visitedPairs.some(p => p.continent === ct));
            for (const p of visitedPairs) {
                if (!visitedContinents.includes(p.continent)) visitedContinents.push(p.continent);
            }

            const prevCont = keepContinent ? (contSel.value || 'all') : (contSel.value || 'all');
            contSel.innerHTML = '<option value="all">全部已访大洲</option>' +
                visitedContinents.map(ct => `<option value="${this.escapeHtml(ct)}">${this.escapeHtml(ct)}</option>`).join('');
            contSel.value = visitedContinents.includes(prevCont) ? prevCont : 'all';

            const activeCont = contSel.value || 'all';
            const prevCountry = countrySel.value || 'all';
            const visitedCountries = [...new Set(
                visitedPairs
                    .filter(p => activeCont === 'all' || p.continent === activeCont)
                    .map(p => p.country)
            )].sort((a, b) => a.localeCompare(b, 'zh-CN'));

            countrySel.innerHTML = `<option value="all">${activeCont === 'all' ? '全部已访国家/地区' : `${this.escapeHtml(activeCont)}已访国家/地区`}</option>` +
                visitedCountries.map(cn => `<option value="${this.escapeHtml(cn)}">${this.escapeHtml(cn)}</option>`).join('');
            countrySel.value = visitedCountries.includes(prevCountry) ? prevCountry : 'all';
        },

        openPhotoGalleryModal() {
            this.pushSubModalReturn('photoGalleryModal', 'achievementsModal', true);
            const all = this.collectAllGalleryPhotos();
            this.refreshGalleryLocationFilters(true);
            const yearSel = document.getElementById('galleryYearFilter');
            const curYear = yearSel.value || 'all';
            const years = [...new Set(all.map(x => x.year).filter(y => /^\d{4}$/.test(y)))].sort((a, b) => b.localeCompare(a));
            yearSel.innerHTML = '<option value="all">全部年份</option>' + years.map(y => `<option value="${y}">${y} 年</option>`).join('');
            yearSel.value = years.includes(curYear) ? curYear : 'all';
            this.renderPhotoGallery();
            document.getElementById('photoGalleryModal').classList.remove('hidden');
        },

        _photoGalleryLimit: 36,
        _photoGalleryLightboxItems: [],

        renderPhotoGallery(keepLimit = false) {
            if (!keepLimit) this._photoGalleryLimit = 36;
            const all = this.collectAllGalleryPhotos();
            const q = (document.getElementById('gallerySearchInput')?.value || '').trim().toLowerCase();
            const cont = document.getElementById('galleryContinentFilter')?.value || 'all';
            const country = document.getElementById('galleryCountryFilter')?.value || 'all';
            const yr = document.getElementById('galleryYearFilter')?.value || 'all';
            const filtered = all.filter(item => {
                if (cont !== 'all' && item.continent !== cont) return false;
                if (country !== 'all' && item.country !== country) return false;
                if (yr !== 'all' && item.year !== yr) return false;
                if (q) {
                    const hay = `${item.cityName} ${item.country} ${item.caption} ${item.notes} ${item.tags.join(' ')}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                }
                return true;
            });
            const citiesSet = new Set(all.map(x => x.cityId));
            const countriesSet = new Set(all.map(x => x.country));
            const sub = document.getElementById('photoGallerySubtitle');
            if (sub) {
                sub.textContent = all.length
                    ? `共珍藏 ${all.length} 张高清拍立得 · 遍布 ${citiesSet.size} 座城市 / ${countriesSet.size} 个国家与地区（当前匹配 ${filtered.length} 张）`
                    : '在任意点亮城市的右侧「旅行手账」中添加照片，即可在此汇聚成全球拍立得光影墙';
            }
            const grid = document.getElementById('photoGalleryGrid');
            if (!grid) return;
            if (!filtered.length) {
                this._photoGalleryLightboxItems = [];
                grid.innerHTML = `<div class="col-span-full py-16 text-center text-slate-400 space-y-2"><i class="fa-solid fa-images text-3xl text-amber-300/50"></i><div class="text-sm font-semibold text-slate-200">${all.length ? '没有匹配筛选条件的拍立得相片' : '光影墙尚待开启第一张旅途定格'}</div><div class="text-xs text-slate-500">点击地图上的城市 → 打开右侧手账 → 点击「添加照片」，支持 2K 高清画质保存</div></div>`;
                return;
            }
            const tilts = ['-1.8deg', '1.4deg', '-0.9deg', '1.9deg', '-1.3deg', '0.8deg'];
            const lightboxItems = filtered.map(it => ({
                photoId: it.photoId,
                src: it.src,
                thumbSrc: it.thumbSrc,
                caption: it.caption,
                meta: `${it.cityName} · ${it.country}${it.date ? ' · ' + it.date : ''}`,
                cityId: it.cityId
            }));
            this._photoGalleryLightboxItems = lightboxItems;
            const limit = Math.max(36, this._photoGalleryLimit || 36);
            const visible = filtered.slice(0, limit);
            const remain = filtered.length - visible.length;
            grid.innerHTML = visible.map((it, idx) => {
                const tilt = tilts[idx % tilts.length];
                const tagHtml = it.tags.slice(0, 2).map(t => `<span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 text-[9px]">${this.escapeHtml(t)}</span>`).join('');
                return `
                    <div class="gallery-polaroid flex flex-col justify-between" style="transform: rotate(${tilt});" data-gallery-idx="${idx}">
                        <div>
                            <div class="relative overflow-hidden rounded-[4px] bg-slate-200 aspect-[4/3] cursor-zoom-in" data-gallery-zoom="${idx}">
                                <img src="${it.thumbSrc || it.src || PhotoStore.MISSING_PLACEHOLDER}" data-starpath-photo="1" alt="${this.escapeHtml(it.cityName)}" loading="lazy" class="w-full h-full object-cover block">
                                <span class="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-black/60 text-white text-[9px] font-medium backdrop-blur-sm"><i class="fa-solid fa-location-dot text-amber-300 mr-1"></i>${this.escapeHtml(it.cityName)}</span>
                            </div>
                            <div class="mt-2 text-[11px] font-bold text-slate-800 truncate text-center">${this.escapeHtml(it.rawCaption || it.cityName)}</div>
                        </div>
                        <div class="mt-1.5 pt-1.5 border-t border-slate-200 flex items-center justify-between gap-1">
                            <span class="text-[9px] text-slate-500 truncate">${this.escapeHtml(it.date || it.country)}</span>
                            <div class="flex items-center gap-1">${tagHtml}<button type="button" data-gallery-fly="${this.escapeHtml(it.cityId)}" title="在地球定位该城市" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-white text-[9px] transition"><i class="fa-solid fa-earth-asia"></i></button></div>
                        </div>
                    </div>
                `;
            }).join('') + (remain > 0 ? `<div class="col-span-full flex justify-center pt-3"><button id="btnPhotoGalleryLoadMore" type="button" class="px-5 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/35 text-amber-200 text-xs font-semibold transition">加载更多拍立得（剩余 ${remain} 张）</button></div>` : '');
        },

        // 中国 34 省级行政区点亮图鉴弹窗
        openProvinceAtlasModal() {
            this.renderProvinceAtlasBody();
            document.getElementById('provinceAtlasModal').classList.remove('hidden');
        },

        renderProvinceAtlasBody() {
            const isAirport = AppState.dataMode === 'airport';
            const litSet = isAirport ? AppState.getAirportVisitedProvinceSet() : AppState.getVisitedProvinceSet();
            document.getElementById('provinceAtlasTitle').innerHTML = isAirport
                ? '<i class="fa-solid fa-plane-circle-check text-sky-300"></i>中国 34 省级行政区飞行点亮图鉴'
                : '<i class="fa-solid fa-map-location-dot text-emerald-300"></i>中国 34 省级行政区旅行点亮图鉴';

            // 汇总每省包含的已点亮城市或起降机场
            const detailByProv = new Map();
            if (isAirport) {
                for (const apt of AppState.getUsedAirports()) {
                    const rawIso = AIRPORT_COUNTRY_ISO[apt.country] || AIRPORT_COUNTRY_ISO[String(apt.country || '').toLowerCase()] || '';
                    if (!ProvinceHelper.isChineseTarget(rawIso, apt.country)) continue;
                    const code = ProvinceHelper.resolveProvinceCode(apt.lon, apt.lat, { ...apt, iso: rawIso });
                    if (!code) continue;
                    if (!detailByProv.has(code)) detailByProv.set(code, []);
                    detailByProv.get(code).push({ label: `${apt.iata || apt.name}${apt.city ? '·' + apt.city : ''}`, id: apt.id });
                }
            } else {
                for (const city of AppState.getMapVisitedCities()) {
                    if (!ProvinceHelper.isChineseTarget(city.iso, city.country)) continue;
                    const code = ProvinceHelper.resolveProvinceCode(city.lon, city.lat, city);
                    if (!code) continue;
                    if (!detailByProv.has(code)) detailByProv.set(code, []);
                    detailByProv.get(code).push({ label: city.name, id: city.id });
                }
            }

            const litCount = CHINA_34_PROVINCES.filter(p => litSet.has(p.code)).length;
            const pct = Math.round((litCount / 34) * 100);
            document.getElementById('provinceAtlasSummary').textContent = `已点亮 ${litCount} / 34 个省级行政区`;
            document.getElementById('provinceAtlasPercent').textContent = `${pct}%`;
            document.getElementById('provinceAtlasBar').style.width = `${pct}%`;

            const regions = ['华东', '华北', '华中', '华南', '西南', '西北', '东北', '港澳台'];
            const body = document.getElementById('provinceAtlasBody');
            body.innerHTML = '';

            for (const reg of regions) {
                const items = CHINA_34_PROVINCES.filter(p => {
                    if (p.region !== reg) return false;
                    const isLit = litSet.has(p.code);
                    if (this.provinceAtlasFilter === 'lit' && !isLit) return false;
                    if (this.provinceAtlasFilter === 'unlit' && isLit) return false;
                    return true;
                });
                if (!items.length) continue;
                const regLit = CHINA_34_PROVINCES.filter(p => p.region === reg && litSet.has(p.code)).length;
                const regTotal = CHINA_34_PROVINCES.filter(p => p.region === reg).length;
                const sec = document.createElement('div');
                sec.innerHTML = `<div class="flex items-center justify-between text-[11px] text-slate-400 mb-1.5"><span class="font-semibold text-slate-300">${reg}地区</span><span>${regLit} / ${regTotal}</span></div>`;
                const grid = document.createElement('div');
                grid.className = 'grid grid-cols-2 sm:grid-cols-3 gap-2';
                for (const prov of items) {
                    const isLit = litSet.has(prov.code);
                    const list = detailByProv.get(prov.code) || [];
                    const firstId = list[0]?.id || '';
                    const card = document.createElement('button');
                    card.type = 'button';
                    card.dataset.provCode = prov.code;
                    if (isAirport && firstId) card.dataset.targetAirport = firstId;
                    else if (!isAirport && firstId) card.dataset.targetCity = firstId;
                    card.className = isLit
                        ? (isAirport
                            ? 'text-left rounded-xl p-2.5 bg-sky-400/15 hover:bg-sky-400/25 border border-sky-400/35 transition'
                            : 'text-left rounded-xl p-2.5 bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 transition')
                        : 'text-left rounded-xl p-2.5 glass-subtle opacity-60 hover:opacity-90 transition';
                    card.innerHTML = `
                        <div class="flex items-center justify-between gap-1">
                            <span class="text-xs font-bold ${isLit ? (isAirport ? 'text-sky-200' : 'text-amber-200') : 'text-slate-400'}">${this.escapeHtml(prov.full)}</span>
                            <i class="fa-solid ${isLit ? 'fa-circle-check ' + (isAirport ? 'text-sky-300' : 'text-amber-300') : 'fa-circle-dot text-slate-600'} text-xs"></i>
                        </div>
                        <div class="text-[10px] ${isLit ? 'text-slate-300' : 'text-slate-500'} truncate mt-1">
                            ${list.length ? this.escapeHtml(list.map(x => x.label).join('、')) : '尚未踏足 · 点击定位'}
                        </div>
                    `;
                    grid.appendChild(card);
                }
                sec.appendChild(grid);
                body.appendChild(sec);
            }
            if (!body.children.length) {
                body.innerHTML = '<div class="py-10 text-center text-xs text-slate-400">当前筛选下没有省级行政区记录</div>';
            }
        },

        // 极值榜单与旅行勋章馆弹窗
        openAchievementsModal() {
            const { extremes, badges, unlockedBadges } = AchievementEngine.compute();
            const extGrid = document.getElementById('extremesGrid');
            extGrid.innerHTML = extremes.map(item => `
                <div class="glass-subtle rounded-2xl p-3">
                    <div class="text-[10px] text-slate-400">${this.escapeHtml(item.label)}</div>
                    <div class="text-xs font-bold text-amber-200 truncate mt-1">${this.escapeHtml(item.val)}</div>
                    <div class="text-[10px] text-slate-400 truncate mt-0.5">${this.escapeHtml(item.meta)}</div>
                </div>
            `).join('');

            document.getElementById('badgesUnlockedSummary').textContent = `已解锁 ${unlockedBadges.length} / ${badges.length} 枚勋章`;
            const badgeGrid = document.getElementById('badgesGrid');
            badgeGrid.innerHTML = badges.map(b => `
                <div class="rounded-2xl p-3 flex items-center gap-3 border transition ${
                    b.unlocked
                        ? 'bg-gradient-to-r from-amber-400/15 to-sky-400/10 border-amber-400/40'
                        : 'glass-subtle border-slate-700/40 opacity-60'
                }">
                    <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        b.unlocked ? 'bg-amber-400/25 text-amber-300 border border-amber-300/35' : 'bg-slate-800/70 text-slate-500'
                    }">
                        <i class="fa-solid ${b.icon} text-base"></i>
                    </div>
                    <div class="min-w-0 flex-1">
                        <div class="flex items-center justify-between gap-2">
                            <span class="font-bold text-xs ${b.unlocked ? 'text-amber-100' : 'text-slate-300'}">${this.escapeHtml(b.title)}</span>
                            <span class="text-[10px] px-1.5 py-0.5 rounded-full ${b.unlocked ? 'bg-emerald-400/20 text-emerald-300' : 'bg-slate-700/50 text-slate-400'}">${this.escapeHtml(b.progress)}</span>
                        </div>
                        <div class="text-[10px] text-slate-400 mt-0.5 leading-snug">${this.escapeHtml(b.desc)}</div>
                    </div>
                </div>
            `).join('');

            document.getElementById('achievementsModal').classList.remove('hidden');
        },

        // ================= 航空影像典藏馆（全部 Flight Log 签名馆 & 拍机图鉴墙 & 实拍登机牌） =================
        _avGalleryTab: 'all', // 'all' | 'log' | 'plane' | 'bp'
        _avGalleryCurrentItems: [],

        collectAviationMediaItems() {
            const items = [];
            const ordered = AppState.getOrderedFlights().slice().reverse();
            const reunionMap = AppState.getReunionAircraftMap(AppState.flights);
            for (const f of ordered) {
                const from = AppState.getAirportById(f.fromAirportId);
                const to = AppState.getAirportById(f.toAirportId);
                const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                const routeStr = `${from?.iata || from?.city || 'DEP'}${via ? ` → ${via.iata || via.city}(经停)` : ''} → ${to?.iata || to?.city || 'ARR'}`;
                const cityStr = [from?.city, to?.city].filter(Boolean).join(' → ');
                const airline = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber) || '民航航班';
                const family = f.aircraftModel ? this.getAircraftFamily(f.aircraftModel) : '未标注机型';
                const year = /^\d{4}/.test(String(f.date || '')) ? String(f.date).slice(0, 4) : '';
                const normReg = AppState.normalizeTailReg(f.registration);
                const reunionCount = normReg ? (reunionMap.get(normReg)?.count || 0) : 0;

                const defs = [
                    { kind: 'log', field: 'flightLogPhotoId', badge: 'Flight Log 签单', badgeCls: 'bg-violet-500/85 text-white border-violet-300/50', icon: 'fa-clipboard-list' },
                    { kind: 'plane', field: 'aircraftPhotoId', badge: '自拍客机照', badgeCls: 'bg-sky-500/85 text-white border-sky-300/50', icon: 'fa-jet-fighter' },
                    { kind: 'bp', field: 'boardingPassPhotoId', badge: '实拍登机牌', badgeCls: 'bg-emerald-500/85 text-white border-emerald-300/50', icon: 'fa-ticket' }
                ];
                for (const d of defs) {
                    const pid = f[d.field];
                    if (!pid || !PhotoStore.has(pid)) continue;
                    const thumbUrl = PhotoStore.getThumb(pid) || PhotoStore.get(pid);
                    if (!thumbUrl) continue;
                    items.push({
                        kind: d.kind,
                        photoId: pid,
                        badge: d.badge,
                        badgeCls: d.badgeCls,
                        icon: d.icon,
                        url: thumbUrl,
                        flight: f,
                        flightId: f.id,
                        routeStr,
                        cityStr,
                        airline,
                        family,
                        year,
                        normReg,
                        reunionCount
                    });
                }
            }
            return items;
        },

        openAviationGalleryModal(initialTab = null) {
            if (initialTab && ['all', 'log', 'plane', 'bp'].includes(initialTab)) {
                this._avGalleryTab = initialTab;
            }
            this.refreshAviationGalleryFilters();
            this.renderAviationGallery();
            document.getElementById('aviationGalleryModal').classList.remove('hidden');
        },

        refreshAviationGalleryFilters() {
            const allItems = this.collectAviationMediaItems();
            const tabItems = this._avGalleryTab === 'all' ? allItems : allItems.filter(it => it.kind === this._avGalleryTab);
            document.querySelectorAll('.av-tab-btn').forEach(btn => {
                const active = btn.dataset.avTab === this._avGalleryTab;
                btn.className = active
                    ? 'av-tab-btn px-3 py-1.5 rounded-xl bg-violet-400/25 text-violet-100 border border-violet-300/45 font-semibold transition'
                    : 'av-tab-btn px-3 py-1.5 rounded-xl glass-subtle text-slate-300 hover:bg-white/10 transition';
            });

            const fillSelect = (id, allLabel, values) => {
                const sel = document.getElementById(id);
                if (!sel) return;
                const prev = sel.value || 'all';
                sel.innerHTML = `<option value="all">${allLabel}</option>` + values.map(v => `<option value="${this.escapeHtml(v)}">${this.escapeHtml(v)}</option>`).join('');
                sel.value = values.includes(prev) ? prev : 'all';
            };
            const years = [...new Set(tabItems.map(x => x.year).filter(Boolean))].sort((a, b) => b.localeCompare(a));
            const airlines = [...new Set(tabItems.map(x => x.airline).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
            const families = [...new Set(tabItems.map(x => x.family).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
            fillSelect('avGalleryYearFilter', '全部年份', years);
            fillSelect('avGalleryAirlineFilter', '全部航司', airlines);
            fillSelect('avGalleryModelFilter', '全部机型系列', families);
        },

        renderAviationGallery() {
            const allItems = this.collectAviationMediaItems();
            const yr = document.getElementById('avGalleryYearFilter')?.value || 'all';
            const al = document.getElementById('avGalleryAirlineFilter')?.value || 'all';
            const fam = document.getElementById('avGalleryModelFilter')?.value || 'all';

            const filtered = allItems.filter(it => {
                if (this._avGalleryTab !== 'all' && it.kind !== this._avGalleryTab) return false;
                if (yr !== 'all' && it.year !== yr) return false;
                if (al !== 'all' && it.airline !== al) return false;
                if (fam !== 'all' && it.family !== fam) return false;
                return true;
            });
            this._avGalleryCurrentItems = filtered;

            const logCount = allItems.filter(x => x.kind === 'log').length;
            const planeCount = allItems.filter(x => x.kind === 'plane').length;
            const bpCount = allItems.filter(x => x.kind === 'bp').length;
            const airlineSet = new Set(allItems.map(x => x.airline).filter(Boolean));
            const regSet = new Set(allItems.filter(x => x.kind === 'plane' && x.normReg).map(x => x.normReg));

            const strip = document.getElementById('avGallerySummaryStrip');
            if (strip) {
                const cards = [
                    ['Flight Log 签单', `${logCount} 份`, 'text-violet-300'],
                    ['自拍客机照', `${planeCount} 张`, 'text-sky-300'],
                    ['实拍登机牌', `${bpCount} 张`, 'text-emerald-300'],
                    ['影像覆盖航司', `${airlineSet.size} 家`, 'text-amber-300'],
                    ['拍到独立机号', `${regSet.size} 架`, 'text-cyan-300']
                ];
                strip.innerHTML = cards.map(([k, v, c]) => `<div class="glass-subtle rounded-2xl px-3 py-2 flex items-center justify-between"><span class="text-slate-400 text-[11px]">${k}</span><span class="font-bold font-mono ${c}">${v}</span></div>`).join('');
            }

            const grid = document.getElementById('avGalleryGrid');
            if (!grid) return;
            if (!filtered.length) {
                grid.innerHTML = `<div class="py-16 text-center space-y-2.5 text-slate-400">
                    <i class="fa-solid fa-camera-retro text-3xl text-violet-300/60"></i>
                    <div class="text-sm font-semibold text-slate-200">${allItems.length ? '当前筛选条件下暂无匹配的航空影像' : '还没有上传 Flight Log 或自拍客机照片'}</div>
                    <div class="text-xs max-w-md mx-auto leading-relaxed">在「添加/编辑航班」面板底部的航空影像区，可为任意航班上传机长签名 Flight Log、停机坪/舷窗拍机照与实拍登机牌。</div>
                </div>`;
                return;
            }

            grid.innerHTML = `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">${filtered.map((it, idx) => {
                const f = it.flight;
                const ageStr = (f.aircraftAge !== '' && f.aircraftAge !== null && f.aircraftAge !== undefined && Number.isFinite(Number(f.aircraftAge))) ? `${f.aircraftAge} 年机龄` : '';
                const techMeta = [f.aircraftModel || '', f.registration ? `机号 ${f.registration}` : '', ageStr, f.livery ? `🎨 ${f.livery}` : ''].filter(Boolean).join(' · ');
                const reunionBtn = it.reunionCount >= 2
                    ? `<button type="button" data-av-reunion="${this.escapeHtml(it.normReg)}" class="px-1.5 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/35 border border-amber-300/40 text-amber-200 text-[10px] font-semibold transition">🔁 老熟机×${it.reunionCount}</button>`
                    : '';
                return `<div class="glass-subtle rounded-2xl overflow-hidden border border-slate-500/20 flex flex-col justify-between group hover:border-violet-400/40 transition">
                    <div>
                        <div class="relative aspect-[16/10] bg-slate-950 overflow-hidden cursor-zoom-in" data-av-idx="${idx}" title="点击打开高清可缩放灯箱翻页检视">
                            <img src="${it.url}" data-starpath-photo="1" loading="lazy" alt="${this.escapeHtml(it.badge)}" class="w-full h-full object-cover block transition-transform duration-300 group-hover:scale-105">
                            <span class="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border backdrop-blur-sm ${it.badgeCls}"><i class="fa-solid ${it.icon} mr-1"></i>${it.badge}</span>
                            ${f.date ? `<span class="absolute bottom-2 right-2.5 px-2 py-0.5 rounded-md bg-black/65 text-slate-200 font-mono text-[10px] backdrop-blur-sm">${this.escapeHtml(f.date)}</span>` : ''}
                        </div>
                        <div class="p-3 space-y-1">
                            <div class="flex items-center justify-between gap-2">
                                <div class="text-xs font-bold text-cyan-100 truncate">${this.escapeHtml([f.flightNumber, it.routeStr].filter(Boolean).join(' · '))}</div>
                                <span class="text-[10px] text-amber-200 shrink-0 font-medium">${this.escapeHtml(it.airline)}</span>
                            </div>
                            ${techMeta ? `<div class="text-[11px] text-slate-300 truncate">${this.escapeHtml(techMeta)}</div>` : ''}
                            ${f.notes ? `<div class="text-[10px] text-slate-400 line-clamp-2 leading-relaxed">${this.escapeHtml(f.notes)}</div>` : ''}
                        </div>
                    </div>
                    <div class="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2 border-t border-slate-500/15 text-[10px]">
                        <span class="text-slate-400 truncate">${this.escapeHtml(it.cityStr || f.tripLabel || '')}</span>
                        <div class="flex items-center gap-1.5 shrink-0">
                            ${reunionBtn}
                            <button type="button" data-av-edit-flight="${this.escapeHtml(it.flightId)}" class="px-2 py-0.5 rounded bg-sky-400/15 hover:bg-sky-400/25 text-sky-200 transition">航班详情</button>
                        </div>
                    </div>
                </div>`;
            }).join('')}</div>`;
        },

        openAviationGalleryLightboxAt(index) {
            const list = this._avGalleryCurrentItems || [];
            if (!list.length || !list[index]) return;
            const lightboxItems = list.map(it => {
                const f = it.flight;
                const caption = `${it.badge} · ${[f.flightNumber, it.airline, it.routeStr].filter(Boolean).join(' · ')}`;
                const meta = [f.date, f.aircraftModel, f.registration ? `注册号 ${f.registration}` : '', f.livery ? `涂装 ${f.livery}` : ''].filter(Boolean).join(' · ');
                return { photoId: it.photoId, src: PhotoStore.memory.get(it.photoId) || it.url, thumbSrc: it.url, caption, meta };
            });
            const target = lightboxItems[index];
            this.openPhotoLightbox(target.src, target.caption, target.meta, { items: lightboxItems, index, photoId: target.photoId });
        },

        // ================= 全球民航机型收集图鉴册（Aircraft Collector Atlas） =================
        _aircraftAtlasStatus: 'all', // 'all' | 'unlocked' | 'locked'
        _aircraftAtlasMaker: 'all',  // 'all' | 'Airbus' | 'Boeing' | 'COMAC' | 'Regional'

        getAircraftCollectorCatalog() {
            return [
                { family: '空客 A220 系列', short: 'A220', maker: 'Airbus', makerCn: '空客 Airbus', body: 'narrow', sil: 'narrow', desc: '新一代高涵道比超静谧干支线客机（原庞巴迪 CSeries）' },
                { family: '空客 A300/A310 系列', matchFamilies: ['空客 A300 系列', '空客 A310 系列'], short: 'A300 / A310', maker: 'Airbus', makerCn: '空客 Airbus', body: 'wide', sil: 'wide', desc: '欧洲空中客车开山之作，全球首款双发宽体干线客机' },
                { family: '空客 A320 系列', short: 'A319 / A320 / A321', maker: 'Airbus', makerCn: '空客 Airbus', body: 'narrow', sil: 'narrow', desc: '电传操纵窄体传奇家族，涵盖 ceo 与 neo / XLR 全系主力' },
                { family: '空客 A330 系列', short: 'A330ceo / A330neo', maker: 'Airbus', makerCn: '空客 Airbus', body: 'wide', sil: 'wide', desc: '中远程洲际航线常青树，“优雅翼尖”双发宽体主力' },
                { family: '空客 A340 系列', short: 'A340-300 / -600', maker: 'Airbus', makerCn: '空客 Airbus', body: 'wide', sil: 'quad', desc: '古典修长四发远程洲际宽体客机，经典铅笔机身' },
                { family: '空客 A350 系列', short: 'A350-900 / -1000', maker: 'Airbus', makerCn: '空客 Airbus', body: 'wide', sil: 'wide', desc: '墨镜侠碳纤维旗舰宽体机，配圆弧弯刀翼梢小翼' },
                { family: '空客 A380 系列', short: 'A380-800', maker: 'Airbus', makerCn: '空客 Airbus', body: 'wide', sil: 'jumbo', desc: '全双层四发“空中巨无霸”，人类民航史最大载客量客机' },
                { family: '波音 717 系列', short: 'B717-200', maker: 'Boeing', makerCn: '波音 Boeing', body: 'narrow', sil: 'ttail', desc: '源自麦道 MD-95 的尾吊双发 T 型高平尾经典客机' },
                { family: '波音 737 系列', short: 'B737 Classic / NG / MAX', maker: 'Boeing', makerCn: '波音 Boeing', body: 'narrow', sil: 'narrow', desc: '民航史上交付量最高的经典中短程双发窄体客机家族' },
                { family: '波音 747 系列', short: 'B747-400 / 747-8', maker: 'Boeing', makerCn: '波音 Boeing', body: 'wide', sil: 'jumbo', desc: '传奇鹅头双层四发“空中女皇 Queen of the Skies”' },
                { family: '波音 757 系列', short: 'B757-200 / -300', maker: 'Boeing', makerCn: '波音 Boeing', body: 'narrow', sil: 'narrow', desc: '修长高推重比“空中美男子”，高原与跨洋窄体名机' },
                { family: '波音 767 系列', short: 'B767-300ER / -400ER', maker: 'Boeing', makerCn: '波音 Boeing', body: 'wide', sil: 'wide', desc: '经典 2-3-2 舒适排布跨洋双发中大型宽体客机' },
                { family: '波音 777 系列', short: 'B777-200 / -300ER', maker: 'Boeing', makerCn: '波音 Boeing', body: 'wide', sil: 'wide', desc: '搭载巨型 GE90 引擎与六轮主起落架的洲际干线霸主' },
                { family: '波音 787 梦想客机系列', short: 'B787-8 / -9 / -10', maker: 'Boeing', makerCn: '波音 Boeing', body: 'wide', sil: 'wide', desc: '锯齿引擎整流罩、超大电致变色舷窗与灵动上扬机翼' },
                { family: '中国商飞 ARJ21 系列', short: 'C909 / ARJ21', maker: 'COMAC', makerCn: '中国商飞 COMAC', body: 'regional', sil: 'ttail', desc: '国产尾吊双发喷气支线客机“翔凤”，现亦称商飞 C909' },
                { family: '中国商飞 C919 系列', short: 'C919', maker: 'COMAC', makerCn: '中国商飞 COMAC', body: 'narrow', sil: 'narrow', desc: '中国自主研制新一代中短程双发干线大飞机' },
                { family: '巴航工业 E-Jet 系列', matchFamilies: ['巴航工业 E-Jet 系列', '巴航工业 E2 系列'], short: 'E175 / E190 / E195-E2', maker: 'Regional', makerCn: '支线与经典名机', body: 'regional', sil: 'narrow', desc: '无中间座 2-2 舒适客舱的全球畅销支线喷气客机' },
                { family: '庞巴迪 CRJ 系列', short: 'CRJ700 / CRJ900 / 1000', maker: 'Regional', makerCn: '支线与经典名机', body: 'regional', sil: 'ttail', desc: '修长机身配尾吊引擎的经典支线快速喷气机' },
                { family: 'ATR 系列', short: 'ATR 42 / ATR 72', maker: 'Regional', makerCn: '支线与经典名机', body: 'regional', sil: 'prop', desc: '高单翼双发涡桨支线名机，海岛跳岛航线常客' },
                { family: 'Dash 8 系列', matchFamilies: ['Dash 8 系列', 'Superjet 系列'], short: 'Dash 8 Q400 / SSJ100', maker: 'Regional', makerCn: '支线与经典名机', body: 'regional', sil: 'prop', desc: '高速涡桨与经典特色支线客机系列' }
            ];
        },

        getAircraftSilhouetteSvg(silType, unlocked) {
            const stroke = unlocked ? '#38bdf8' : '#64748b';
            const fill = unlocked ? 'rgba(56, 189, 248, 0.22)' : 'rgba(100, 116, 139, 0.08)';
            const accent = unlocked ? '#fbbf24' : '#475569';
            if (silType === 'jumbo') {
                return `<svg viewBox="0 0 180 56" class="w-28 h-9 shrink-0"><path d="M14 34 L34 10 L46 10 L36 30 L122 26 Q152 26 168 35 Q154 40 124 40 L22 40 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/><path d="M112 26 Q136 19 154 29" fill="none" stroke="${accent}" stroke-width="1.6"/><path d="M68 36 L98 46 L108 46 L90 36 Z" fill="${accent}" opacity="0.75"/><circle cx="78" cy="43" r="2.3" fill="${stroke}"/><circle cx="94" cy="45" r="2.3" fill="${stroke}"/></svg>`;
            }
            if (silType === 'quad') {
                return `<svg viewBox="0 0 180 56" class="w-28 h-9 shrink-0"><path d="M12 34 L30 11 L41 11 L33 30 L132 29 Q156 29 170 35 Q156 40 130 40 L20 40 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/><path d="M66 35 L98 46 L108 46 L88 35 Z" fill="${accent}" opacity="0.75"/><circle cx="76" cy="43" r="2.2" fill="${stroke}"/><circle cx="94" cy="45" r="2.2" fill="${stroke}"/></svg>`;
            }
            if (silType === 'ttail') {
                return `<svg viewBox="0 0 180 56" class="w-28 h-9 shrink-0"><path d="M18 35 L28 11 L42 11 L36 31 L130 30 Q154 30 166 36 Q152 40 128 40 L24 40 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/><line x1="25" y1="11" x2="46" y2="11" stroke="${accent}" stroke-width="2.4" stroke-linecap="round"/><rect x="36" y="26" width="13" height="4.5" rx="2" fill="${accent}"/><path d="M74 36 L98 44 L106 44 L90 36 Z" fill="${stroke}" opacity="0.65"/></svg>`;
            }
            if (silType === 'prop') {
                return `<svg viewBox="0 0 180 56" class="w-28 h-9 shrink-0"><path d="M16 35 L28 13 L39 13 L34 30 L128 30 Q150 30 164 36 Q150 40 126 40 L22 40 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/><line x1="68" y1="28" x2="108" y2="28" stroke="${accent}" stroke-width="2.6" stroke-linecap="round"/><line x1="94" y1="21" x2="94" y2="35" stroke="${accent}" stroke-width="1.8"/></svg>`;
            }
            if (silType === 'wide') {
                return `<svg viewBox="0 0 180 56" class="w-28 h-9 shrink-0"><path d="M14 35 L33 10 L44 10 L36 29 L128 28 Q154 28 169 35 Q154 40 126 40 L22 40 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/><path d="M68 35 L100 46 L111 46 L91 35 Z" fill="${accent}" opacity="0.8"/><ellipse cx="88" cy="43" rx="5.5" ry="2.8" fill="${stroke}"/></svg>`;
            }
            return `<svg viewBox="0 0 180 56" class="w-28 h-9 shrink-0"><path d="M18 35 L34 13 L44 13 L37 30 L128 30 Q150 30 165 35.5 Q150 40 126 40 L24 40 Z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/><path d="M72 35 L98 45 L107 45 L90 35 Z" fill="${accent}" opacity="0.78"/><ellipse cx="88" cy="42.5" rx="4.5" ry="2.4" fill="${stroke}"/></svg>`;
        },

        openAircraftAtlasModal() {
            this.renderAircraftAtlas();
            document.getElementById('aircraftAtlasModal').classList.remove('hidden');
        },

        renderAircraftAtlas() {
            const catalog = this.getAircraftCollectorCatalog();
            const flights = AppState.getOrderedFlights(); // 按时间升序，第一条即为首飞纪念

            const byCatalogIdx = catalog.map(spec => ({
                ...spec,
                flights: [],
                subModels: new Set(),
                airlines: new Map(),
                totalKm: 0,
                firstFlight: null,
                samplePhotoFlightId: ''
            }));

            const customGroups = new Map();
            let wideFlights = 0, narrowFlights = 0;

            for (const f of flights) {
                const rawModel = String(f.aircraftModel || '').trim();
                if (!rawModel) continue;
                const fam = this.getAircraftFamily(rawModel);
                const km = this.computeFlightKm(f);
                const airline = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber);
                if (/A300|A310|A330|A340|A350|A380|747|767|777|787/i.test(rawModel)) wideFlights++;
                else narrowFlights++;

                const target = byCatalogIdx.find(c => c.family === fam || (Array.isArray(c.matchFamilies) && c.matchFamilies.includes(fam)));
                const bucket = target || (() => {
                    if (!customGroups.has(rawModel)) {
                        customGroups.set(rawModel, {
                            family: rawModel,
                            short: '特色自定义机型',
                            maker: 'Regional',
                            makerCn: '特色 / 自定义机型',
                            body: 'narrow',
                            sil: 'narrow',
                            desc: '您在航班记录中收录的专属机型档案',
                            flights: [],
                            subModels: new Set(),
                            airlines: new Map(),
                            totalKm: 0,
                            firstFlight: null,
                            samplePhotoFlightId: ''
                        });
                    }
                    return customGroups.get(rawModel);
                })();

                bucket.flights.push(f);
                bucket.subModels.add(rawModel);
                bucket.totalKm += km;
                if (airline) bucket.airlines.set(airline, (bucket.airlines.get(airline) || 0) + 1);
                if (!bucket.firstFlight) bucket.firstFlight = f;
                if (!bucket.samplePhotoFlightId && f.aircraftPhotoId && PhotoStore.get(f.aircraftPhotoId)) {
                    bucket.samplePhotoFlightId = f.id;
                }
            }

            const allEntries = [...byCatalogIdx, ...customGroups.values()];
            const unlockedTotal = allEntries.filter(x => x.flights.length > 0).length;
            const allSubModels = new Set();
            allEntries.forEach(e => e.subModels.forEach(m => allSubModels.add(m)));
            const pct = allEntries.length ? Math.round((unlockedTotal / allEntries.length) * 100) : 0;

            document.querySelectorAll('.ac-status-btn').forEach(b => {
                const active = b.dataset.acStatus === this._aircraftAtlasStatus;
                b.className = active
                    ? 'ac-status-btn px-3 py-1.5 rounded-xl bg-sky-400/25 text-sky-100 border border-sky-300/40 font-semibold transition'
                    : 'ac-status-btn px-3 py-1.5 rounded-xl glass-subtle text-slate-300 hover:bg-white/10 transition';
            });
            document.querySelectorAll('.ac-maker-btn').forEach(b => {
                const active = b.dataset.acMaker === this._aircraftAtlasMaker;
                b.className = active
                    ? 'ac-maker-btn px-2.5 py-1 rounded-lg bg-amber-400/20 text-amber-200 border border-amber-300/35 font-semibold transition'
                    : 'ac-maker-btn px-2.5 py-1 rounded-lg glass-subtle text-slate-300 hover:bg-white/10 transition';
            });

            const makerSummary = [
                ['空客 Airbus', 'Airbus', 'bg-sky-400'],
                ['波音 Boeing', 'Boeing', 'bg-amber-400'],
                ['中国商飞 COMAC', 'COMAC', 'bg-emerald-400'],
                ['支线与名机', 'Regional', 'bg-violet-400']
            ].map(([label, key, barCls]) => {
                const sub = allEntries.filter(x => x.maker === key);
                const lit = sub.filter(x => x.flights.length > 0).length;
                const wPct = sub.length ? Math.round((lit / sub.length) * 100) : 0;
                return `<div class="rounded-xl bg-slate-950/40 p-2.5 border border-slate-500/15 space-y-1.5">
                    <div class="flex items-center justify-between text-[11px]"><span class="text-slate-300 font-medium">${label}</span><span class="font-mono font-bold text-cyan-200">${lit} / ${sub.length}</span></div>
                    <div class="h-1.5 rounded-full bg-slate-800 overflow-hidden"><div class="h-full ${barCls} rounded-full transition-all duration-500" style="width:${wPct}%"></div></div>
                </div>`;
            }).join('');

            const summaryEl = document.getElementById('aircraftAtlasSummary');
            if (summaryEl) {
                summaryEl.innerHTML = `
                    <div class="flex flex-wrap items-center justify-between gap-3">
                        <div class="flex items-center gap-3">
                            <div class="text-2xl font-black text-sky-300 font-mono">${unlockedTotal}<span class="text-sm font-normal text-slate-400"> / ${allEntries.length} 机族</span></div>
                            <span class="px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-300/35 text-amber-200 text-xs font-bold">图鉴收集率 ${pct}%</span>
                            <span class="text-xs text-slate-300">细分型号 <strong class="text-emerald-300">${allSubModels.size}</strong> 种</span>
                        </div>
                        <div class="text-xs text-slate-400">宽体航段 <strong class="text-amber-200">${wideFlights}</strong> 次 · 窄体/支线 <strong class="text-cyan-200">${narrowFlights}</strong> 次</div>
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">${makerSummary}</div>
                `;
            }

            const visible = allEntries.filter(item => {
                const isLit = item.flights.length > 0;
                if (this._aircraftAtlasStatus === 'unlocked' && !isLit) return false;
                if (this._aircraftAtlasStatus === 'locked' && isLit) return false;
                if (this._aircraftAtlasMaker !== 'all' && item.maker !== this._aircraftAtlasMaker) return false;
                return true;
            });

            const bodyEl = document.getElementById('aircraftAtlasBody');
            if (!bodyEl) return;
            if (!visible.length) {
                bodyEl.innerHTML = `<div class="col-span-full py-12 text-center text-xs text-slate-400">当前筛选分类下暂无机型条目</div>`;
                return;
            }

            bodyEl.innerHTML = visible.map(item => {
                const isLit = item.flights.length > 0;
                const topAirline = [...item.airlines.entries()].sort((a, b) => b[1] - a[1])[0];
                let firstText = '尚未解锁首航记录';
                if (item.firstFlight) {
                    const ff = item.firstFlight;
                    const fa = AppState.getAirportById(ff.fromAirportId), fb = AppState.getAirportById(ff.toAirportId);
                    firstText = `${ff.date || '已记录'} · ${[ff.flightNumber, `${fa?.iata || '?'}→${fb?.iata || '?'}`].filter(Boolean).join(' ')}`;
                }
                const searchKw = [...item.subModels][0]?.replace(/^(空客|波音|中国商飞|巴航工业|庞巴迪)\s*/, '') || item.short.split('/')[0].trim();
                return `<div class="rounded-2xl p-3.5 border transition flex flex-col justify-between gap-2.5 ${isLit ? 'glass-subtle border-sky-400/40 shadow-lg shadow-sky-950/30' : 'bg-slate-950/30 border-slate-700/35 opacity-70'}">
                    <div class="space-y-2">
                        <div class="flex items-start justify-between gap-2">
                            <div class="min-w-0">
                                <div class="flex items-center gap-1.5">
                                    <span class="text-[10px] px-2 py-0.5 rounded-full ${isLit ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/35 font-semibold' : 'bg-slate-800 text-slate-400'}">${isLit ? `✦ 已解锁 · ${item.flights.length} 次` : '待解锁'}</span>
                                    <span class="text-[10px] text-slate-400">${this.escapeHtml(item.makerCn)}</span>
                                </div>
                                <div class="text-sm font-bold ${isLit ? 'text-cyan-100' : 'text-slate-300'} mt-1.5">${this.escapeHtml(item.family)}</div>
                                <div class="text-[10px] text-amber-200/85 font-mono">${this.escapeHtml(item.short)}</div>
                            </div>
                            ${this.getAircraftSilhouetteSvg(item.sil, isLit)}
                        </div>
                        <div class="text-[11px] text-slate-400 leading-relaxed">${this.escapeHtml(item.desc)}</div>
                        ${isLit ? `<div class="flex flex-wrap gap-1 pt-0.5">${[...item.subModels].map(m => `<span class="px-2 py-0.5 rounded-md bg-sky-400/15 border border-sky-300/25 text-sky-200 text-[10px] font-medium">${this.escapeHtml(m)}</span>`).join('')}</div>` : ''}
                    </div>
                    <div class="pt-2 border-t border-slate-500/15 text-[10px] space-y-1">
                        ${isLit ? `
                            <div class="flex items-center justify-between text-slate-300"><span><i class="fa-solid fa-flag-checkered text-amber-300 mr-1"></i>首飞：${this.escapeHtml(firstText)}</span><span class="font-mono text-cyan-200">${Math.round(item.totalKm).toLocaleString()} km</span></div>
                            <div class="flex items-center justify-between gap-2">
                                <span class="text-slate-400 truncate">${topAirline ? `常飞航司：${this.escapeHtml(topAirline[0])} (${topAirline[1]}次)` : ''}</span>
                                <div class="flex items-center gap-1 shrink-0">
                                    ${item.samplePhotoFlightId ? `<button type="button" data-ac-photo-flight="${this.escapeHtml(item.samplePhotoFlightId)}" class="px-2 py-0.5 rounded bg-sky-400/20 hover:bg-sky-400/30 text-sky-200 transition"><i class="fa-solid fa-jet-fighter mr-0.5"></i>实拍</button>` : ''}
                                    <button type="button" data-ac-filter-query="${this.escapeHtml(searchKw)}" class="px-2 py-0.5 rounded bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 transition">检索航段</button>
                                </div>
                            </div>
                        ` : `<div class="text-slate-500">在航班记录中选择该系列机型即可点亮专属勋章档案</div>`}
                    </div>
                </div>`;
            }).join('');
        },

        // ================= 重逢老熟机注册号彩蛋与机队档案 =================
        _reunionModalTab: 'reunion', // 'reunion' | 'all'
        _reunionFocusReg: '',

        openReunionAircraftModal(focusNormReg = '') {
            const norm = AppState.normalizeTailReg(focusNormReg);
            this._reunionFocusReg = norm;
            const allMap = AppState.getReunionAircraftMap(AppState.flights);
            const hasReunions = [...allMap.values()].some(x => x.count >= 2);
            if (norm && allMap.has(norm) && allMap.get(norm).count < 2) {
                this._reunionModalTab = 'all';
            } else if (!norm && !hasReunions && allMap.size > 0) {
                this._reunionModalTab = 'all';
            } else if (norm && hasReunions) {
                this._reunionModalTab = 'reunion';
            }
            const inp = document.getElementById('reunionSearchInput');
            if (inp) inp.value = '';
            this.renderReunionAircraftModal();
            document.getElementById('reunionAircraftModal').classList.remove('hidden');
            if (norm) {
                setTimeout(() => {
                    const el = document.querySelector(`[data-reunion-card="${CSS.escape(norm)}"]`);
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 60);
            }
        },

        renderReunionAircraftModal() {
            const allMap = AppState.getReunionAircraftMap(AppState.flights);
            const entries = [...allMap.values()].sort((a, b) => b.count - a.count || b.totalKm - a.totalKm || a.reg.localeCompare(b.reg));
            const reunionEntries = entries.filter(x => x.count >= 2);
            const q = String(document.getElementById('reunionSearchInput')?.value || '').trim().toLowerCase();

            document.querySelectorAll('.reunion-tab-btn').forEach(btn => {
                const active = btn.dataset.reunionTab === this._reunionModalTab;
                btn.className = active
                    ? 'reunion-tab-btn px-3 py-1.5 rounded-xl bg-amber-400/25 text-amber-100 border border-amber-300/45 font-semibold transition'
                    : 'reunion-tab-btn px-3 py-1.5 rounded-xl glass-subtle text-slate-300 hover:bg-white/10 transition';
            });

            const sub = document.getElementById('reunionModalSubtitle');
            if (sub) {
                sub.textContent = `共登记 ${entries.length} 架独立注册号客机 · 其中跨航段重逢 ≥ 2 次的「老熟机」共 ${reunionEntries.length} 架`;
            }

            const srcList = this._reunionModalTab === 'reunion' ? reunionEntries : entries;
            const filtered = srcList.filter(item => {
                if (!q) return true;
                const hay = `${item.reg} ${[...item.models].join(' ')} ${[...item.airlines].join(' ')}`.toLowerCase();
                return hay.includes(q);
            });

            const body = document.getElementById('reunionModalBody');
            if (!body) return;
            if (!filtered.length) {
                body.innerHTML = `<div class="py-14 text-center space-y-2.5 text-slate-400">
                    <i class="fa-solid fa-plane-lock text-3xl text-amber-300/60"></i>
                    <div class="text-sm font-semibold text-slate-200">${this._reunionModalTab === 'reunion' ? '暂未出现搭乘 2 次及以上的同一注册号飞机' : '暂无匹配的注册号记录'}</div>
                    <div class="text-xs max-w-md mx-auto leading-relaxed">${entries.length > 0 ? `您已记录了 ${entries.length} 架不同注册号客机，可点击上方「全部已记录机号名录」检视完整机队档案；未来再次偶遇其中任意一架时，将自动触发老熟机重逢彩蛋！` : '在添加或编辑航班时填入飞机注册号（如 B-304D、JA873A），系统将自动追踪您与每一架飞机的缘分重逢。'}</div>
                </div>`;
                return;
            }

            body.innerHTML = filtered.map(item => {
                const isFocused = this._reunionFocusReg && item.normReg === this._reunionFocusReg;
                const firstDate = item.flights[0]?.date || '';
                const lastDate = item.flights[item.flights.length - 1]?.date || '';
                let spanDaysText = '';
                if (item.count >= 2 && firstDate && lastDate && firstDate !== lastDate) {
                    const diff = Math.round((new Date(lastDate) - new Date(firstDate)) / 86400000);
                    if (Number.isFinite(diff) && diff >= 0) spanDaysText = `跨越 ${diff} 天`;
                }
                const photoFlight = item.flights.find(f => f.aircraftPhotoId && PhotoStore.has(f.aircraftPhotoId));
                const modelJoined = [...item.models].join(' ');
                const inferMaker = (s) => {
                    if (/A\d{3}|空客|Airbus/i.test(s)) return '空中客车 Airbus';
                    if (/B?7\d7|波音|Boeing/i.test(s)) return '波音 Boeing';
                    if (/C9\d{2}|ARJ21|C909|商飞|COMAC/i.test(s)) return '中国商飞 COMAC';
                    if (/E1[79]\d|ERJ|巴航|Embraer/i.test(s)) return '巴航工业 Embraer';
                    if (/CRJ|庞巴迪|Bombardier/i.test(s)) return '庞巴迪 Bombardier';
                    if (/ATR/i.test(s)) return 'ATR';
                    return '';
                };
                const makerName = inferMaker(modelJoined);
                const encounterSpan = firstDate ? (lastDate && lastDate !== firstDate ? `首次相遇 ${firstDate} · 最近 ${lastDate}` : `相遇日期 ${firstDate}`) : '';

                const legsHtml = item.flights.map((f, idx) => {
                    const a = AppState.getAirportById(f.fromAirportId), b = AppState.getAirportById(f.toAirportId);
                    const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                    const route = `${a?.city || ''} ${a?.iata || '?'}${via ? ` → ${via.iata || via.city}(经停)` : ''} → ${b?.city || ''} ${b?.iata || '?'}`.trim();
                    let gapBadge = '';
                    if (idx > 0 && item.flights[idx - 1]?.date && f.date) {
                        const dGap = Math.round((new Date(f.date) - new Date(item.flights[idx - 1].date)) / 86400000);
                        if (Number.isFinite(dGap) && dGap >= 0) {
                            gapBadge = `<span class="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[9px] font-semibold">${dGap === 0 ? '同日连飞重逢' : `时隔 ${dGap} 天重逢`}</span>`;
                        }
                    }
                    const detail = [f.flightNumber, AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber), f.seatNumber ? `座位 ${f.seatNumber}` : '', (f.aircraftAge !== '' && f.aircraftAge !== null && f.aircraftAge !== undefined) ? `当时机龄 ${f.aircraftAge} 年` : '', f.livery ? `🎨 ${f.livery}` : ''].filter(Boolean).join(' · ');
                    return `<div class="flex items-center justify-between gap-2 rounded-xl bg-slate-950/45 px-3 py-2 border border-slate-700/40 text-xs">
                        <div class="min-w-0 space-y-0.5">
                            <div class="flex flex-wrap items-center gap-1.5">
                                <span class="font-mono text-amber-300 font-bold">#${idx + 1}</span>
                                <span class="font-mono text-slate-300">${this.escapeHtml(f.date || '未填日期')}</span>
                                <span class="font-semibold text-cyan-100">${this.escapeHtml(route)}</span>
                                ${gapBadge}
                            </div>
                            <div class="text-[11px] text-slate-400 truncate">${this.escapeHtml(detail)}</div>
                        </div>
                        <button type="button" data-reunion-bp-flight="${this.escapeHtml(f.id)}" class="shrink-0 px-2.5 py-1 rounded-lg bg-cyan-400/15 hover:bg-cyan-400/25 text-cyan-200 text-[10px] transition"><i class="fa-solid fa-ticket mr-1"></i>登机牌</button>
                    </div>`;
                }).join('');

                return `<div data-reunion-card="${this.escapeHtml(item.normReg)}" class="glass-subtle rounded-2xl p-4 border transition space-y-3 ${isFocused ? 'border-amber-400 ring-2 ring-amber-400/35' : (item.count >= 2 ? 'border-amber-400/35' : 'border-slate-600/30')}">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="px-3 py-1 rounded-xl bg-slate-950/80 border border-amber-400/45 font-mono text-sm font-black text-amber-300 tracking-wider">${this.escapeHtml(item.reg)}</span>
                            ${item.count >= 2 ? `<span class="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-xs font-extrabold">🔁 老熟机 ×${item.count} 次相遇</span>` : `<span class="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[11px]">相遇 1 次</span>`}
                            <span class="text-xs font-semibold text-cyan-100">${this.escapeHtml([...item.models].join(' / ') || '机型未填')}</span>
                            ${makerName ? `<span class="px-2 py-0.5 rounded-full bg-sky-400/15 border border-sky-300/25 text-sky-200 text-[10px]">${this.escapeHtml(makerName)}</span>` : ''}
                            <span class="text-xs text-slate-400">${this.escapeHtml([...item.airlines].join(' · '))}</span>
                        </div>
                        <div class="flex flex-wrap items-center gap-2 text-xs">
                            ${encounterSpan ? `<span class="text-[11px] text-slate-400">${this.escapeHtml(encounterSpan)}</span>` : ''}
                            ${spanDaysText ? `<span class="text-amber-200 font-medium">${spanDaysText}</span>` : ''}
                            <span class="font-mono text-sky-300 font-bold">共飞 ${Math.round(item.totalKm).toLocaleString()} km</span>
                            ${photoFlight ? `<button type="button" data-reunion-plane-flight="${this.escapeHtml(photoFlight.id)}" class="px-2.5 py-1 rounded-lg bg-sky-400/20 hover:bg-sky-400/30 border border-sky-300/35 text-sky-200 text-[11px] transition"><i class="fa-solid fa-jet-fighter mr-1"></i>查看拍机照</button>` : ''}
                        </div>
                    </div>
                    <div class="space-y-1.5">${legsHtml}</div>
                </div>`;
            }).join('');
        },

        // ================= 环球主题探索集邮册（5 大高契合专题：邮轮港严格按邮轮出行点亮 / 超级枢纽 / 传奇小众机场 / 手动打卡主题乐园 / 世界遗产奇观） =================
        _activeThemeColKey: 'cruise',
        _themeColStatusFilter: 'all',
        _editingThemeParkId: '',

        getThemeCollectionDefs() {
            return [
                {
                    key: 'cruise',
                    name: '邮轮母港与海港巡礼',
                    icon: 'fa-solid fa-ship',
                    accent: 'text-cyan-300',
                    desc: '仅当城市手账含「🚢 邮轮/轮渡」出行方式时点亮！涵盖东亚/日韩热门停靠港、东南亚与全球经典邮轮母港',
                    kind: 'cruise_city',
                    items: [
                        { id: 'cn_shanghai', subtitle: '吴淞口国际邮轮港 · 亚洲第一邮轮母港' },
                        { id: 'cn_tianjin', subtitle: '天津国际邮轮母港 · 环渤海母港' },
                        { id: 'cn_hongkong', subtitle: '启德 / 海运大厦邮轮码头' },
                        { id: 'cn_xiamen', subtitle: '厦门国际邮轮中心 · 东渡母港' },
                        { id: 'cn_sanya', subtitle: '三亚凤凰岛国际邮轮港' },
                        { id: 'cn_qingdao', subtitle: '青岛邮轮母港 · 老港区' },
                        { id: 'cn_dalian', subtitle: '大连港国际邮轮中心' },
                        { id: 'cn_guangzhou', subtitle: '广州南沙国际邮轮母港' },
                        { id: 'cn_shenzhen', subtitle: '深圳蛇口邮轮母港' },
                        { id: 'cn_keelung', subtitle: '台湾基隆港 · 亚洲重要母港' },
                        { id: 'cn_kaohsiung', subtitle: '台湾高雄港旅运中心' },
                        { id: 'jp_fukuoka', subtitle: '福冈博多港 · 日韩航线核心港' },
                        { id: 'jp_nagasaki', subtitle: '长崎松枝国际邮轮码头' },
                        { id: 'jp_sasebo', subtitle: '佐世保港 · 九十九岛与豪斯登堡（长崎）' },
                        { id: 'jp_kitakyushu', subtitle: '北九州门司港 · 关门海峡复古海港（福冈）' },
                        { id: 'jp_kumamoto', subtitle: '熊本八代港 · 熊本熊迎宾主题邮轮港' },
                        { id: 'jp_kagoshima', subtitle: '鹿儿岛樱岛港 · 活火山海湾' },
                        { id: 'jp_okinawa', subtitle: '冲绳那霸港 · 琉球航线明珠' },
                        { id: 'jp_miyako', subtitle: '冲绳宫古岛平良港 · 宫古蓝' },
                        { id: 'jp_ishigaki', subtitle: '冲绳石垣岛港 · 八重山门户' },
                        { id: 'jp_shimonoseki', subtitle: '山口下关港 · 关门海峡对岸' },
                        { id: 'jp_yokohama', subtitle: '横滨大栈桥国际客轮码头' },
                        { id: 'jp_tokyo', subtitle: '东京国际邮轮码头 (台场)' },
                        { id: 'jp_osaka', subtitle: '大阪天保山客船码头' },
                        { id: 'jp_kobe', subtitle: '神户港美利坚公园码头' },
                        { id: 'jp_maizuru', subtitle: '京都府舞鹤港 · 日本海秘境港' },
                        { id: 'jp_kanazawa', subtitle: '石川金泽港 · 兼六园门户' },
                        { id: 'jp_hakodate', subtitle: '北海道函馆港 · 百万夜景海港' },
                        { id: 'kr_jeju', subtitle: '济州港 / 西归浦江汀邮轮港' },
                        { id: 'kr_busan', subtitle: '釜山国际邮轮码头' },
                        { id: 'kr_incheon', subtitle: '仁川国际邮轮码头 · 首尔门户' },
                        { id: 'kr_yeosu', subtitle: '丽水世博邮轮港 · 全罗南道' },
                        { id: 'kr_sokcho', subtitle: '江原道束草港 · 雪岳山海港' },
                        { id: 'sg_singapore', subtitle: '新加坡滨海湾邮轮中心' },
                        { id: 'my_penang', subtitle: '槟城瑞天咸码头 · 南洋乔治市' },
                        { id: 'th_phuket', subtitle: '普吉岛深水港 / 芭东锚地' },
                        { id: 'es_barcelona', subtitle: '巴塞罗那港 · 地中海第一母港' },
                        { id: 'it_venice', subtitle: '威尼斯 · 亚得里亚海传奇港' },
                        { id: 'fr_marseille', subtitle: '马赛普罗旺斯邮轮码头' },
                        { id: 'gr_athens', subtitle: '雅典比雷埃夫斯港 · 爱琴海母港' },
                        { id: 'gr_santorini', subtitle: '圣托里尼悬崖旧港锚地' },
                        { id: 'hr_dubrovnik', subtitle: '杜布罗夫尼克格鲁日港' },
                        { id: 'us_miami', subtitle: '迈阿密港 · 世界邮轮之都' },
                        { id: 'ca_vancouver', subtitle: '温哥华加拿大广场 · 阿拉斯加母港' },
                        { id: 'au_sydney', subtitle: '悉尼环形码头 · 歌剧院正对泊位' }
                    ]
                },
                {
                    key: 'hubs',
                    name: '全球超级枢纽机场',
                    icon: 'fa-solid fa-plane-departure',
                    accent: 'text-sky-300',
                    desc: '精选全球 39 座殿堂级国际航空超级枢纽（自动匹配您的机场飞行记录）',
                    kind: 'airport',
                    items: [
                        { iata: 'PVG', subtitle: '上海浦东 · 东亚国际门户' },
                        { iata: 'SHA', subtitle: '上海虹桥 · 精品商务快线枢纽' },
                        { iata: 'PEK', subtitle: '北京首都 · 经典第一国门' },
                        { iata: 'PKX', subtitle: '北京大兴 · 凤凰展翅新国门' },
                        { iata: 'CAN', subtitle: '广州白云 · 华南超级枢纽' },
                        { iata: 'SZX', subtitle: '深圳宝安 · 大湾区蜂巢航站楼' },
                        { iata: 'TFU', subtitle: '成都天府 · 西南国际新枢纽' },
                        { iata: 'CTU', subtitle: '成都双流 · 蓉城经典空中门户' },
                        { iata: 'CKG', subtitle: '重庆江北 · 巴渝山地枢纽' },
                        { iata: 'XIY', subtitle: '西安咸阳 · 西北丝路门户' },
                        { iata: 'HGH', subtitle: '杭州萧山 · 江南航空门户' },
                        { iata: 'HKG', subtitle: '香港赤鱲角 · 亚太璀璨枢纽' },
                        { iata: 'TPE', subtitle: '台北桃园 · 宝岛国际门户' },
                        { iata: 'SIN', subtitle: '新加坡樟宜 · 星耀奇迹全球最佳' },
                        { iata: 'HND', subtitle: '东京羽田 · 东京湾都会枢纽' },
                        { iata: 'NRT', subtitle: '东京成田 · 跨太平洋门户' },
                        { iata: 'KIX', subtitle: '大阪关西 · 全球首座全填海国际枢纽' },
                        { iata: 'ICN', subtitle: '首尔仁川 · 东北亚超级转机港' },
                        { iata: 'BKK', subtitle: '曼谷素万那普 · 中南半岛门户' },
                        { iata: 'KUL', subtitle: '吉隆坡国际 · 森林中的航站楼' },
                        { iata: 'DXB', subtitle: '迪拜国际 · 全球国际客流之王' },
                        { iata: 'DOH', subtitle: '多哈哈马德 · 热带雨林花园枢纽' },
                        { iata: 'AUH', subtitle: '阿布扎比扎耶德 · 未来主义新航站楼' },
                        { iata: 'IST', subtitle: '伊斯坦布尔 · 欧亚非十字路口巨无霸' },
                        { iata: 'LHR', subtitle: '伦敦希思罗 · 欧洲第一跨洋枢纽' },
                        { iata: 'CDG', subtitle: '巴黎戴高乐 · 法兰西航空门户' },
                        { iata: 'FRA', subtitle: '法兰克福 · 欧陆心脏枢纽' },
                        { iata: 'AMS', subtitle: '阿姆斯特丹史基浦 · 低地国单屋顶枢纽' },
                        { iata: 'MAD', subtitle: '马德里巴拉哈斯 · 欧拉美桥梁' },
                        { iata: 'ZRH', subtitle: '苏黎世 · 瑞士精密转机典范' },
                        { iata: 'MUC', subtitle: '慕尼黑 · 欧洲五星级啤酒花枢纽' },
                        { iata: 'JFK', subtitle: '纽约肯尼迪 · 美国东海岸国际门户' },
                        { iata: 'LAX', subtitle: '洛杉矶国际 · 太平洋彼岸超级门户' },
                        { iata: 'SFO', subtitle: '旧金山国际 · 湾区平行双跑道降落' },
                        { iata: 'ORD', subtitle: '芝加哥奥黑尔 · 北美中枢十字星' },
                        { iata: 'ATL', subtitle: '亚特兰大哈茨菲尔德 · 全球吞吐量冠军' },
                        { iata: 'YVR', subtitle: '温哥华国际 · 北美最佳门户机场' },
                        { iata: 'SYD', subtitle: '悉尼金斯福德 · 南半球第一门户' },
                        { iata: 'AKL', subtitle: '奥克兰国际 · 长白云之乡门户' }
                    ]
                },
                {
                    key: 'niche_airports',
                    name: '传奇与特色小众机场',
                    icon: 'fa-solid fa-mountain-sun',
                    accent: 'text-violet-300',
                    desc: '收藏即将谢幕的经典老机场（「晚安·高崎」「晚安·周水子」）、世界之巅高高原机场与奇观跑道圣地',
                    kind: 'airport',
                    items: [
                        { iata: 'XMN', subtitle: '晚安·高崎 · 鹭岛市中心传奇单跑道，即将移交翔安新机场' },
                        { iata: 'DLC', subtitle: '晚安·周水子 · 百年海滨老场，即将交棒离岸人工岛金州湾机场' },
                        { iata: 'FUK', subtitle: '市中心 5 分钟地铁 · 日本最繁忙单跑道都会传奇' },
                        { iata: 'TSA', subtitle: '台北松山 · 闹市核心起降与传奇飞机巷低空掠影' },
                        { iata: 'ITM', subtitle: '大阪伊丹 · 掠过城市屋顶的千里川拍机圣地' },
                        { iata: 'LCY', subtitle: '伦敦城市 · 泰晤士河畔 5.5° 陡降进近金融城跑道' },
                        { iata: 'DCY', subtitle: '海拔 4,411m · 全球海拔最高的民用机场（稻城亚丁）' },
                        { iata: 'BPX', subtitle: '海拔 4,334m · 曾创世界最高与最长跑道纪录（昌都邦达）' },
                        { iata: 'LPB', subtitle: '海拔 4,061m · 全球海拔最高国际都会机场（拉巴斯）' },
                        { iata: 'LXA', subtitle: '海拔 3,570m · 雅鲁藏布江河谷雪域天路门户（拉萨贡嘎）' },
                        { iata: 'CUZ', subtitle: '海拔 3,310m · 安第斯峡谷盘旋进近（库斯科）' },
                        { iata: 'LJG', subtitle: '海拔 2,243m · 推窗即见玉龙雪山云端起降（丽江三义）' },
                        { iata: 'XNN', subtitle: '海拔 2,178m · 青藏高原东方门户（西宁曹家堡）' },
                        { iata: 'KMG', subtitle: '海拔 2,103m · 彩云之南百强高原枢纽（昆明长水）' },
                        { iata: 'SXM', subtitle: '马霍海滩超低空贴头顶降落 · 全球飞友终极朝圣地' },
                        { iata: 'GIB', subtitle: '跑道与城市主干道十字平交 · 飞机过街亮红灯（直布罗陀）' },
                        { iata: 'FNC', subtitle: '180 根巨型高架立柱架于大西洋之上（马德拉 C罗机场）' },
                        { iata: 'PBH', subtitle: '喜马拉雅深谷纯目视进近 · 全球仅少数机长持证（不丹帕罗）' },
                        { iata: 'MFM', subtitle: '跨海独立填海跑道 + 双滑行桥连接航站楼（澳门国际）' },
                        { iata: 'MLE', subtitle: '一岛一机场 · 印度洋翡翠礁湖环抱水上跑道（马累）' },
                        { iata: 'USM', subtitle: '热带椰林花园露天木屋航站楼 · 最美度假机场（苏梅岛）' },
                        { iata: 'ZQN', subtitle: '南阿尔卑斯雪峰峡湾环抱 · 世界最美降落视角（皇后镇）' },
                        { iata: 'KEF', subtitle: '北大西洋火山熔岩荒原与极光门户（冰岛凯夫拉维克）' },
                        { iata: 'TOS', subtitle: '北纬 69.6° 北极圈内追光门户（挪威特罗姆瑟）' },
                        { iata: 'USH', subtitle: '世界尽头 · 南纬 54.8° 通往南极大陆的最后跑道（乌斯怀亚）' },
                        { iata: 'SYX', subtitle: '北纬 18° 热带滨海椰林起降视角（三亚凤凰）' }
                    ]
                },
                {
                    key: 'parks',
                    name: '全球主题乐园集邮',
                    icon: 'fa-solid fa-wand-sparkles',
                    accent: 'text-pink-300',
                    desc: '默认全部未点亮！点击任意乐园即可手动打卡并记录入园日期与回忆，避免路过城市却未进园的误统计',
                    kind: 'manual_park',
                    items: [
                        { id: 'park_sh_disney', title: '上海迪士尼乐园', region: '中国 · 上海', cityId: 'cn_shanghai', subtitle: '奇幻童话城堡 · 疯狂动物城 · 创极速光轮' },
                        { id: 'park_hk_disney', title: '香港迪士尼乐园', region: '中国香港', cityId: 'cn_hongkong', subtitle: '魔雪奇缘世界 · 奇妙梦想城堡' },
                        { id: 'park_bj_universal', title: '北京环球影城', region: '中国 · 北京', cityId: 'cn_beijing', subtitle: '哈利波特魔法世界 · 变形金刚基地 · 功夫熊猫' },
                        { id: 'park_zh_chimelong', title: '珠海长隆海洋王国', region: '中国 · 珠海', cityId: 'cn_zhuhai', subtitle: '鲸鲨馆吉尼斯纪录 · 鹦鹉过山车' },
                        { id: 'park_zh_spaceship', title: '珠海长隆飞船乐园', region: '中国 · 珠海', cityId: 'cn_zhuhai', subtitle: '全球最大室内宇宙飞船主题海洋乐园' },
                        { id: 'park_gz_chimelong', title: '广州长隆欢乐世界', region: '中国 · 广州', cityId: 'cn_guangzhou', subtitle: '垂直过山车 · 十环过山车经典记忆' },
                        { id: 'park_hk_ocean', title: '香港海洋公园', region: '中国香港', cityId: 'cn_hongkong', subtitle: '南朗山跨海缆车 · 依山傍海经典乐园' },
                        { id: 'park_sh_haichang', title: '上海海昌海洋公园', region: '中国 · 上海', cityId: 'cn_shanghai', subtitle: '虎鲸剧场 · 火山漂流 · 极地海洋' },
                        { id: 'park_sh_legoland', title: '上海乐高乐园度假区', region: '中国 · 上海', cityId: 'cn_shanghai', subtitle: '金山乐高大飞车 · 江南水乡迷你天地' },
                        { id: 'park_tokyo_disneyland', title: '东京迪士尼乐园 (TDL)', region: '日本 · 东京', cityId: 'jp_tokyo', subtitle: '美女与野兽魔法城堡 · 亚洲首座迪士尼' },
                        { id: 'park_tokyo_disneysea', title: '东京迪士尼海洋 (TDS)', region: '日本 · 东京', cityId: 'jp_tokyo', subtitle: '全球唯一海洋主题迪士尼 · 梦幻泉乡' },
                        { id: 'park_osaka_usj', title: '日本环球影城 (USJ)', region: '日本 · 大阪', cityId: 'jp_osaka', subtitle: '超级任天堂世界 · 咚奇刚国度 · 翼龙过山车' },
                        { id: 'park_tokyo_hp', title: '东京华纳哈利波特影城', region: '日本 · 东京', cityId: 'jp_tokyo', subtitle: '亚洲首座霍格沃茨实景片场沉浸体验' },
                        { id: 'park_jp_fujiq', title: '富士急乐园 (Fuji-Q)', region: '日本 · 山梨', cityId: 'jp_hakone', subtitle: '富士山脚下的世界级尖叫过山车圣地' },
                        { id: 'park_jp_ghibli', title: '吉卜力公园 (Ghibli Park)', region: '日本 · 名古屋', cityId: 'jp_nagoya', subtitle: '宫崎骏动画实景世界 · 魔女之谷' },
                        { id: 'park_jp_huistenbosch', title: '长崎豪斯登堡', region: '日本 · 佐世保', cityId: 'jp_sasebo', subtitle: '欧洲运河花海城堡 · 九州璀璨灯光秀' },
                        { id: 'park_kr_lotte', title: '首尔乐天世界', region: '韩国 · 首尔', cityId: 'kr_seoul', subtitle: '巨型室内玻璃穹顶与魔幻岛城堡' },
                        { id: 'park_kr_everland', title: '韩国爱宝乐园 (Everland)', region: '韩国 · 龙仁', cityId: 'kr_seoul', subtitle: '木质过山车 T-Express 与熊猫世界' },
                        { id: 'park_sg_uss', title: '新加坡环球影城 (USS)', region: '新加坡', cityId: 'sg_singapore', subtitle: '圣淘沙双轨过山车 · 木乃伊复仇记' },
                        { id: 'park_ae_ferrari', title: '阿布扎比法拉利世界', region: '阿联酋 · 阿布扎比', cityId: 'ae_abudhabi', subtitle: '世界最快过山车 Formula Rossa (240km/h)' },
                        { id: 'park_us_disneyland', title: '加州迪士尼乐园 (Disneyland)', region: '美国 · 洛杉矶', cityId: 'us_losangeles', subtitle: '1955 年全球第一座迪士尼 · 星球大战园区' },
                        { id: 'park_us_ush', title: '好莱坞环球影城 (USH)', region: '美国 · 洛杉矶', cityId: 'us_losangeles', subtitle: '传奇好莱坞电影片场小火车之旅' },
                        { id: 'park_us_wdw', title: '奥兰多迪士尼世界 (WDW)', region: '美国 · 奥兰多', cityId: 'us_orlando', subtitle: '全球最大迪士尼度假区 · 四大主题园' },
                        { id: 'park_us_uor', title: '奥兰多环球影城 (UOR)', region: '美国 · 奥兰多', cityId: 'us_orlando', subtitle: '对角巷霍格沃茨特快 · 史诗宇宙新园区' },
                        { id: 'park_fr_disney', title: '巴黎迪士尼乐园', region: '法国 · 巴黎', cityId: 'fr_paris', subtitle: '欧洲唯一迪士尼 · 粉色睡美人城堡' },
                        { id: 'park_uk_hp', title: '伦敦华纳哈利波特片场', region: '英国 · 伦敦', cityId: 'gb_london', subtitle: '原版霍格沃茨礼堂与九又四分之三站台' },
                        { id: 'park_de_europa', title: '德国欧洲公园 (Europa-Park)', region: '德国 · 鲁斯特', cityId: 'de_frankfurt', subtitle: '屡获世界最佳主题乐园 · 欧洲风情主题区' },
                        { id: 'park_dk_tivoli', title: '哥本哈根蒂沃利公园', region: '丹麦 · 哥本哈根', cityId: 'dk_copenhagen', subtitle: '1843 年开业 · 迪士尼的灵感源泉' }
                    ]
                },
                {
                    key: 'wonders',
                    name: '世界遗产与人文奇观',
                    icon: 'fa-solid fa-landmark',
                    accent: 'text-amber-300',
                    desc: '精选全球 36 处跨越古代文明、丝绸之路与自然奇观的一生必去人类遗产坐标',
                    kind: 'city',
                    items: [
                        { id: 'cn_beijing', subtitle: '万里长城 & 紫禁城故宫 · 中华文明中轴' },
                        { id: 'cn_xian', subtitle: '秦始皇兵马俑 & 大雁塔 · 丝绸之路起点' },
                        { id: 'cn_lhasa', subtitle: '布达拉宫 & 大昭寺 · 雪域高原圣殿' },
                        { id: 'cn_dunhuang', subtitle: '莫高窟 & 鸣沙山 · 大漠千年艺术宝库' },
                        { id: 'cn_guilin', subtitle: '桂林山水 & 漓江 · 喀斯特地貌世界遗产' },
                        { id: 'cn_jiuzhaigou', subtitle: '九寨沟钙华彩池 · 童话世界自然遗产' },
                        { id: 'cn_zhangjiajie', subtitle: '武陵源砂岩峰林 · 悬浮山奇观' },
                        { id: 'cn_pingyao', subtitle: '平遥古城 · 完整明清晋商城垣' },
                        { id: 'cn_lijiang', subtitle: '丽江古城 & 三江并流 · 纳西茶马古道' },
                        { id: 'jp_kyoto', subtitle: '古都京都文化遗产群 · 清水寺与金阁寺' },
                        { id: 'jp_hakone', subtitle: '富士山信仰与艺术之源 · 绝美火山倒影' },
                        { id: 'kh_siemreap', subtitle: '吴哥窟古迹群 · 丛林中的高棉微笑' },
                        { id: 'in_agra', subtitle: '泰姬陵 · 白色大理石永恒情诗' },
                        { id: 'mm_bagan', subtitle: '蒲甘万塔之城 · 晨雾热气球佛塔海' },
                        { id: 'id_yogyakarta', subtitle: '婆罗浮屠 & 普兰巴南 · 爪哇石造佛塔奇迹' },
                        { id: 'tr_istanbul', subtitle: '圣索菲亚与伊斯坦布尔历史区 · 千年帝国交汇' },
                        { id: 'tr_cappadocia', subtitle: '格雷梅岩窟与精灵烟囱 · 月球地貌热气球' },
                        { id: 'gr_athens', subtitle: '雅典卫城 & 帕特农神庙 · 西方古典文明之巅' },
                        { id: 'gr_santorini', subtitle: '爱琴海火山口蓝白悬崖落日' },
                        { id: 'it_rome', subtitle: '古罗马斗兽场 & 梵蒂冈 · 永恒之城' },
                        { id: 'it_venice', subtitle: '威尼斯及其潟湖 · 漂浮的文艺复兴水城' },
                        { id: 'it_florence', subtitle: '佛罗伦萨历史中心 · 圣母百花大教堂' },
                        { id: 'es_barcelona', subtitle: '圣家族大教堂 & 高迪建筑奇观' },
                        { id: 'es_granada', subtitle: '阿尔罕布拉宫 · 摩尔人红堡建筑巅峰' },
                        { id: 'fr_paris', subtitle: '塞纳河畔、卢浮宫与凡尔赛宫' },
                        { id: 'eg_cairo', subtitle: '吉萨金字塔群 & 狮身人面像 · 古代七大奇迹唯一存世' },
                        { id: 'eg_luxor', subtitle: '底比斯古城、卡尔纳克神庙与帝王谷' },
                        { id: 'jo_petra', subtitle: '佩特拉玫瑰古城 · 悬崖凿刻的纳巴泰奇迹' },
                        { id: 'pe_cusco', subtitle: '马丘比丘 & 库斯科 · 云端印加天空之城' },
                        { id: 'mx_cancun', subtitle: '奇琴伊察羽蛇神金字塔 · 玛雅文明圣城' },
                        { id: 'us_grandcanyon', subtitle: '科罗拉多大峡谷 · 地球地质史诗画卷' },
                        { id: 'ar_iguazu', subtitle: '伊瓜苏大瀑布 · 魔鬼咽喉世界最宽瀑布群' },
                        { id: 'ch_interlaken', subtitle: '少女峰-阿莱奇冰川 · 阿尔卑斯群峰之巅' },
                        { id: 'au_sydney', subtitle: '悉尼歌剧院 · 20 世纪建筑艺术皇冠' },
                        { id: 'is_reykjavik', subtitle: '辛格韦德利黄金圈 & 冰火极光奇观' },
                        { id: 'no_tromso', subtitle: '北极圈峡湾与舞动极光之都' }
                    ]
                }
            ];
        },

        evaluateThemeCollections() {
            const officialDefs = this.getThemeCollectionDefs();
            const customDefs = (AppState.customThemeCollections || []).map(c => ({
                key: c.key,
                name: c.name,
                icon: c.icon || 'fa-solid fa-star',
                accent: c.accent || 'text-violet-300',
                desc: c.desc || '用户自定义专属主题集邮册（支持记录历次到访与最多 3 张集邮专属照片）',
                kind: 'custom_item',
                isCustom: true,
                items: Array.isArray(c.items) ? c.items : []
            }));
            const defs = [...officialDefs, ...customDefs];
            const allAirports = AppState.getAllAirports();
            const flights = AppState.flights || [];
            const stampRecords = AppState.themeStampRecords || {};
            const legacyParks = AppState.themeParkCheckins || {};

            return defs.map(def => {
                const resolved = def.items.map(it => {
                    const itemRawKey = def.kind === 'airport' ? String(it.iata || '').toUpperCase() : String(it.id || '');
                    const stampKey = `${def.key}:${itemRawKey}`;
                    const manualVisits = Array.isArray(stampRecords[stampKey]?.visits) ? stampRecords[stampKey].visits : [];
                    let autoVisits = [];
                    let locKind = '', locId = '', title = '', region = '', subtitle = it.subtitle || '', extraNonShip = false;

                    if (def.kind === 'airport') {
                        const iata = itemRawKey;
                        const apt = allAirports.find(a => String(a.iata || '').toUpperCase() === iata);
                        locKind = apt ? 'airport' : '';
                        locId = apt ? apt.id : '';
                        title = apt ? `${iata} · ${apt.name}` : iata;
                        region = apt ? `${apt.city || ''} · ${apt.country || ''}` : '';
                        if (apt) {
                            const relFlights = flights.filter(f => f.fromAirportId === apt.id || f.toAirportId === apt.id || f.stopoverAirportId === apt.id);
                            autoVisits = relFlights.map(f => {
                                const fa = AppState.getAirportById(f.fromAirportId), fb = AppState.getAirportById(f.toAirportId);
                                const role = f.stopoverAirportId === apt.id ? '经停' : (f.fromAirportId === apt.id ? '起飞' : '抵达');
                                return {
                                    id: 'auto_fl_' + f.id,
                                    source: 'auto',
                                    date: f.date || '',
                                    note: `✈️ ${fa?.iata || '?'} → ${fb?.iata || '?'} (${role}${f.flightNumber ? ' · ' + f.flightNumber : ''})`,
                                    photos: []
                                };
                            });
                        }
                    } else if (def.kind === 'manual_park') {
                        title = it.title;
                        region = it.region || '';
                        locKind = it.cityId ? 'city' : '';
                        locId = it.cityId || '';
                        if (!manualVisits.length && legacyParks[it.id]) {
                            autoVisits = [{ id: 'legacy_pk_' + it.id, source: 'auto', date: legacyParks[it.id].date || '', note: legacyParks[it.id].note || '入园打卡', photos: [] }];
                        }
                    } else if (def.kind === 'custom_item') {
                        title = it.title;
                        region = it.region || '自定义藏品';
                    } else if (def.kind === 'cruise_city') {
                        const city = AppState.getCityById(it.id);
                        locKind = city ? 'city' : '';
                        locId = city ? city.id : '';
                        title = city ? city.name : it.id;
                        region = city ? `${city.country} · ${city.continent}` : '';
                        const cVisits = (city && AppState.visited[city.id]) ? AppState.getVisitRecords(city.id) : [];
                        const shipVisits = cVisits.filter(v => v.transport === 'ship');
                        extraNonShip = shipVisits.length === 0 && manualVisits.length === 0 && cVisits.length > 0;
                        autoVisits = shipVisits.map((v, idx) => ({
                            id: `auto_ship_${it.id}_${idx}`,
                            source: 'auto',
                            date: v.date || '',
                            note: `🚢 邮轮/轮渡到访${v.notes ? ' · ' + v.notes : ''}`,
                            photos: []
                        }));
                    } else {
                        const city = AppState.getCityById(it.id);
                        locKind = city ? 'city' : '';
                        locId = city ? city.id : '';
                        title = city ? city.name : it.id;
                        region = city ? `${city.country} · ${city.continent}` : '';
                        const cVisits = (city && AppState.visited[city.id]) ? AppState.getVisitRecords(city.id) : [];
                        autoVisits = cVisits.map((v, idx) => ({
                            id: `auto_city_${it.id}_${idx}`,
                            source: 'auto',
                            date: v.date || '',
                            note: v.notes || (v.tripLabel ? `行程：${v.tripLabel}` : '城市足迹点亮'),
                            photos: []
                        }));
                    }

                    const combinedVisits = [
                        ...autoVisits,
                        ...manualVisits.map(v => ({ ...v, source: 'manual', photos: Array.isArray(v.photos) ? v.photos : [] }))
                    ].sort((a, b) => String(a.date || '9999-99-99').localeCompare(String(b.date || '9999-99-99')));

                    const unlocked = combinedVisits.length > 0;
                    const firstDate = combinedVisits.map(v => v.date).find(Boolean) || '';
                    // 卡片默认只展示第一次到访日期；点击卡片才展开完整多次到访记录与专属照片
                    let badgeText = '待解锁';
                    if (unlocked) {
                        badgeText = firstDate ? `首次 ${firstDate}` : '已点亮';
                    } else if (def.kind === 'cruise_city' && extraNonShip) {
                        badgeText = '非邮轮到访';
                    } else if (def.kind === 'manual_park' || def.kind === 'custom_item') {
                        badgeText = '+ 点击记录';
                    }

                    const stampPhotoCount = manualVisits.reduce((s, v) => s + (Array.isArray(v.photos) ? v.photos.length : 0), 0);

                    return {
                        stampKey,
                        colKey: def.key,
                        colName: def.name,
                        isCustomCol: Boolean(def.isCustom),
                        rawItemId: itemRawKey,
                        unlocked,
                        kind: def.kind,
                        locKind,
                        locId,
                        title,
                        region,
                        subtitle,
                        badgeText,
                        firstDate,
                        visitCount: combinedVisits.length,
                        stampPhotoCount,
                        combinedVisits
                    };
                });
                const litCount = resolved.filter(x => x.unlocked).length;
                return { ...def, resolved, litCount, total: resolved.length };
            });
        },

        openThemeCollectionsModal() {
            const modal = document.getElementById('themeCollectionsModal');
            if (!modal) return;
            this.renderThemeCollections();
            modal.classList.remove('hidden');
        },

        renderThemeCollections() {
            const tabsEl = document.getElementById('themeCollectionsTabs');
            const overviewEl = document.getElementById('themeCollectionsOverview');
            const gridEl = document.getElementById('themeCollectionsGrid');
            if (!tabsEl || !overviewEl || !gridEl) return;

            const evaluated = this.evaluateThemeCollections();
            this._lastEvaluatedCollections = evaluated;
            if (!evaluated.some(e => e.key === this._activeThemeColKey)) {
                this._activeThemeColKey = evaluated[0].key;
            }
            const active = evaluated.find(e => e.key === this._activeThemeColKey) || evaluated[0];
            const totalLitAll = evaluated.reduce((s, x) => s + x.litCount, 0);
            const totalItemsAll = evaluated.reduce((s, x) => s + x.total, 0);

            document.querySelectorAll('.theme-status-filter-btn').forEach(btn => {
                const isAct = (btn.dataset.themeStatusFilter || 'all') === (this._themeColStatusFilter || 'all');
                btn.className = isAct
                    ? 'theme-status-filter-btn px-2 py-1 rounded-lg bg-amber-400/25 text-amber-100 font-semibold transition'
                    : 'theme-status-filter-btn px-2 py-1 rounded-lg text-slate-300 hover:bg-white/10 transition';
            });

            tabsEl.innerHTML = evaluated.map(col => {
                const isAct = col.key === active.key;
                return `<button type="button" data-theme-col-key="${this.escapeHtml(col.key)}" class="px-2.5 py-1.5 rounded-xl border transition flex items-center gap-1.5 ${isAct ? 'bg-amber-400/20 border-amber-300/50 text-amber-100 font-bold' : 'glass-subtle border-transparent text-slate-300 hover:bg-white/10'}">
                    <i class="${this.escapeHtml(col.icon)} ${this.escapeHtml(col.accent)}"></i>
                    <span>${this.escapeHtml(col.name)}</span>
                    <span class="font-mono text-[10px] ${isAct ? 'text-amber-300' : 'text-slate-400'}">${col.litCount}/${col.total}</span>
                </button>`;
            }).join('');

            const pct = active.total ? Math.round((active.litCount / active.total) * 100) : 0;
            const customToolsHtml = active.isCustom
                ? `<div class="flex items-center gap-1.5 mt-2">
                        <button type="button" data-action="add-custom-col-item" class="px-3 py-1 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-100 text-[11px] font-semibold transition"><i class="fa-solid fa-plus mr-1"></i>添加本专题藏品</button>
                        <button type="button" data-action="delete-custom-col" class="px-2.5 py-1 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[11px] transition"><i class="fa-solid fa-trash-can mr-1"></i>删除本专题</button>
                   </div>`
                : '';

            overviewEl.innerHTML = `
                <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div class="min-w-0 flex-1">
                        <div class="text-sm font-bold text-slate-100 flex items-center gap-2"><i class="${this.escapeHtml(active.icon)} ${this.escapeHtml(active.accent)}"></i>${this.escapeHtml(active.name)}</div>
                        <div class="text-[11px] text-slate-400 mt-0.5">${this.escapeHtml(active.desc)}</div>
                        ${customToolsHtml}
                    </div>
                    <div class="text-right shrink-0">
                        <div class="text-sm font-bold font-mono text-amber-300">${active.litCount} / ${active.total} (${pct}%)</div>
                        <div class="text-[10px] text-slate-400">全 ${evaluated.length} 册总进度 ${totalLitAll} / ${totalItemsAll}</div>
                    </div>
                </div>
                <div class="w-full h-2 rounded-full bg-slate-800/80 overflow-hidden">
                    <div class="h-full bg-gradient-to-r from-amber-400 via-rose-400 to-cyan-400 transition-all duration-500" style="width:${pct}%"></div>
                </div>`;

            let listItems = active.resolved.slice().sort((a, b) => Number(b.unlocked) - Number(a.unlocked));
            if (this._themeColStatusFilter === 'lit') listItems = listItems.filter(x => x.unlocked);
            else if (this._themeColStatusFilter === 'unlit') listItems = listItems.filter(x => !x.unlocked);

            if (!listItems.length) {
                const emptyMsg = active.isCustom && active.total === 0
                    ? '本自定义专题还没有藏品项目，点击上方「+ 添加本专题藏品」开始创建吧！'
                    : (this._themeColStatusFilter === 'lit' ? '当前专题尚未点亮项目，点击任意卡片即可填写首次与历次到访记录！' : '太棒了，当前专题已全部集齐！');
                gridEl.innerHTML = `<div class="col-span-full py-10 text-center text-xs text-slate-400">${emptyMsg}</div>`;
                return;
            }
            gridEl.innerHTML = listItems.map(item => `
                <button type="button" data-stamp-key="${this.escapeHtml(item.stampKey)}" class="text-left rounded-2xl p-3 border transition flex items-start justify-between gap-2 ${item.unlocked ? 'bg-amber-400/12 border-amber-300/40 hover:bg-amber-400/20' : 'glass-subtle border-slate-600/25 opacity-82 hover:opacity-100 hover:bg-white/10'}">
                    <div class="min-w-0 flex-1">
                        <div class="text-xs font-bold ${item.unlocked ? 'text-amber-100' : 'text-slate-200'} truncate">${this.escapeHtml(item.title)}</div>
                        <div class="text-[10px] text-slate-400 line-clamp-2 mt-0.5 leading-snug">${this.escapeHtml(item.subtitle || '点击查看/补充历次到访档案与集邮照片')}</div>
                        <div class="flex items-center gap-2 text-[9px] text-slate-500 truncate mt-1">
                            ${item.region ? `<span class="truncate">${this.escapeHtml(item.region)}</span>` : ''}
                            ${item.visitCount > 1 ? `<span class="text-sky-300 shrink-0">· 点击看全部 ${item.visitCount} 次</span>` : ''}
                            ${item.stampPhotoCount > 0 ? `<span class="text-amber-300 shrink-0"><i class="fa-solid fa-camera mr-0.5"></i>${item.stampPhotoCount}</span>` : ''}
                        </div>
                    </div>
                    <span class="shrink-0 px-2 py-0.5 rounded-full text-[9px] font-semibold whitespace-nowrap ${item.unlocked ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/35' : 'bg-slate-700/50 text-slate-400'}">${this.escapeHtml(item.badgeText)}</span>
                </button>
            `).join('');
        },

        _activeStampKey: '',
        _editingStampVisitId: '',
        _editingStampPhotos: [],
        _stampDetailLightboxPhotos: [],

        findEvaluatedStamp(stampKey) {
            const cols = this.evaluateThemeCollections();
            for (const c of cols) {
                const hit = c.resolved.find(it => it.stampKey === stampKey);
                if (hit) return hit;
            }
            return null;
        },

        openThemeStampDetailModal(stampKey) {
            const item = this.findEvaluatedStamp(stampKey);
            if (!item) return;
            this._activeStampKey = stampKey;
            this.resetStampVisitForm();
            this.renderThemeStampDetailContent(item);
            document.getElementById('themeStampDetailModal').classList.remove('hidden');
        },

        renderThemeStampDetailContent(item = null) {
            const target = item || this.findEvaluatedStamp(this._activeStampKey);
            if (!target) return;
            document.getElementById('stampDetailCatBadge').textContent = `${target.colName} · 集邮档案`;
            document.getElementById('stampDetailTitle').textContent = target.title;
            document.getElementById('stampDetailSub').textContent = [target.region, target.subtitle].filter(Boolean).join(' · ');

            const locBtn = document.getElementById('btnStampLocateMap');
            if (locBtn) {
                if (target.locKind && target.locId) {
                    locBtn.classList.remove('hidden');
                    locBtn.dataset.locKind = target.locKind;
                    locBtn.dataset.locId = target.locId;
                } else {
                    locBtn.classList.add('hidden');
                }
            }
            const delItemBtn = document.getElementById('btnDeleteCustomStampItem');
            if (delItemBtn) delItemBtn.classList.toggle('hidden', !target.isCustomCol);

            const sumEl = document.getElementById('stampDetailVisitSummary');
            if (sumEl) {
                sumEl.textContent = target.combinedVisits.length
                    ? `共 ${target.combinedVisits.length} 次到访 · 首次 ${target.firstDate || '未填日期'}`
                    : '尚未点亮 · 在下方添加第 1 次到访记录即可点亮';
            }

            const listEl = document.getElementById('stampDetailVisitsList');
            this._stampDetailLightboxPhotos = [];
            if (!target.combinedVisits.length) {
                listEl.innerHTML = `<div class="rounded-2xl glass-subtle p-4 text-center text-slate-400">暂无到访记录。在下方填写日期（并可上传最多 3 张集邮专属照片）即可点亮此枚印章！</div>`;
                return;
            }
            listEl.innerHTML = target.combinedVisits.map((v, idx) => {
                const isFirst = idx === 0;
                const photos = Array.isArray(v.photos) ? v.photos : [];
                const photosHtml = photos.length ? `<div class="grid grid-cols-3 gap-2 mt-2">${photos.map(p => {
                    const fullUrl = PhotoStore.get(p.id);
                    const thumbUrl = PhotoStore.getThumb(p.id) || fullUrl;
                    if (!fullUrl) return '';
                    const lbIdx = this._stampDetailLightboxPhotos.length;
                    this._stampDetailLightboxPhotos.push({
                        src: fullUrl,
                        caption: p.caption || `${target.title} · 第${idx + 1}次到访`,
                        meta: `${target.colName} · ${v.date || '未填日期'}（集邮册专属珍藏）`
                    });
                    return `<div data-stamp-photo-idx="${lbIdx}" class="relative rounded-xl overflow-hidden aspect-[4/3] bg-slate-900/60 border border-slate-600/35 cursor-zoom-in group">
                        <img src="${thumbUrl}" alt="" loading="lazy" class="w-full h-full object-cover block group-hover:scale-105 transition-transform duration-200">
                        ${p.caption ? `<div class="absolute inset-x-0 bottom-0 bg-black/65 text-[9px] text-slate-200 px-1.5 py-0.5 truncate">${this.escapeHtml(p.caption)}</div>` : ''}
                    </div>`;
                }).join('')}</div>` : '';

                const actionsHtml = v.source === 'manual'
                    ? `<div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" data-stamp-visit-edit="${this.escapeHtml(v.id)}" class="px-2 py-1 rounded-lg bg-sky-400/15 hover:bg-sky-400/25 text-sky-200 text-[10px]">编辑</button>
                        <button type="button" data-stamp-visit-del="${this.escapeHtml(v.id)}" class="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[10px]">删除</button>
                       </div>`
                    : `<span class="px-2 py-0.5 rounded-full bg-cyan-400/15 text-cyan-200 text-[9px] shrink-0">自动关联</span>`;

                return `<div class="rounded-2xl p-3 border ${isFirst ? 'bg-amber-400/10 border-amber-300/35' : 'glass-subtle border-slate-600/25'}">
                    <div class="flex items-start justify-between gap-2">
                        <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${isFirst ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-200'}">第 ${idx + 1} 次${isFirst ? ' · 首次到访' : ''}</span>
                                <span class="font-mono font-bold text-amber-200">${this.escapeHtml(v.date || '未填日期')}</span>
                            </div>
                            ${v.note ? `<div class="text-slate-300 mt-1.5 leading-relaxed">${this.escapeHtml(v.note)}</div>` : ''}
                        </div>
                        ${actionsHtml}
                    </div>
                    ${photosHtml}
                </div>`;
            }).join('');
        },

        resetStampVisitForm() {
            this._editingStampVisitId = '';
            this._editingStampPhotos = [];
            const dInp = document.getElementById('stampVisitDateInput');
            const nInp = document.getElementById('stampVisitNoteInput');
            if (dInp) dInp.value = GeoUtils.getLocalDateStr();
            if (nInp) nInp.value = '';
            const hEl = document.getElementById('stampVisitFormHeading');
            if (hEl) hEl.innerHTML = '<i class="fa-solid fa-plus-circle mr-1.5"></i>新增一次到访打卡记录';
            const btnTxt = document.getElementById('btnSaveStampVisitText');
            if (btnTxt) btnTxt.textContent = '保存本次到访记录';
            document.getElementById('btnCancelStampVisitEdit')?.classList.add('hidden');
            this.renderStampVisitPhotosPreview();
        },

        startEditStampVisit(visitId) {
            const rec = (AppState.themeStampRecords || {})[this._activeStampKey];
            const visit = rec?.visits?.find(v => v.id === visitId);
            if (!visit) return;
            this._editingStampVisitId = visitId;
            this._editingStampPhotos = JSON.parse(JSON.stringify(visit.photos || []));
            document.getElementById('stampVisitDateInput').value = visit.date || '';
            document.getElementById('stampVisitNoteInput').value = visit.note || '';
            document.getElementById('stampVisitFormHeading').innerHTML = '<i class="fa-solid fa-pen-to-square mr-1.5"></i>编辑该次到访记录';
            document.getElementById('btnSaveStampVisitText').textContent = '更新该次到访记录';
            document.getElementById('btnCancelStampVisitEdit')?.classList.remove('hidden');
            this.renderStampVisitPhotosPreview();
        },

        renderStampVisitPhotosPreview() {
            const grid = document.getElementById('stampVisitPhotosPreview');
            const upBtn = document.getElementById('btnUploadStampPhotos');
            if (!grid) return;
            const photos = this._editingStampPhotos || [];
            if (upBtn) upBtn.classList.toggle('opacity-45', photos.length >= 3);
            if (!photos.length) {
                grid.innerHTML = '<div class="col-span-3 rounded-xl bg-slate-950/35 border border-dashed border-slate-600/40 py-2.5 text-center text-[10px] text-slate-500">可添加 1～3 张本次集邮专属照片（仅在本集邮册内独立保存展示）</div>';
                return;
            }
            grid.innerHTML = '';
            photos.forEach((p, idx) => {
                const url = PhotoStore.getThumb(p.id) || PhotoStore.get(p.id);
                const box = document.createElement('div');
                box.className = 'rounded-xl bg-slate-950/55 border border-slate-700/60 p-1.5 space-y-1';
                box.innerHTML = `
                    <div class="relative aspect-[4/3] rounded-lg overflow-hidden bg-slate-900">
                        ${url ? `<img src="${url}" alt="" class="w-full h-full object-cover block">` : ''}
                        <button type="button" class="stamp-ph-del absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 hover:bg-rose-500 text-white text-[9px] flex items-center justify-center"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <input type="text" maxlength="40" value="${this.escapeHtml(p.caption || '')}" placeholder="照片简注..." class="stamp-ph-cap input-surface w-full px-1.5 py-0.5 rounded bg-slate-900/80 border border-slate-700/50 text-[9px]">
                `;
                box.querySelector('.stamp-ph-del').addEventListener('click', () => {
                    this._editingStampPhotos.splice(idx, 1);
                    this.renderStampVisitPhotosPreview();
                });
                box.querySelector('.stamp-ph-cap').addEventListener('input', ev => {
                    p.caption = ev.target.value.slice(0, 40);
                });
                grid.appendChild(box);
            });
        },

        async handleStampPhotoUpload(event) {
            const files = Array.from(event.target.files || []);
            event.target.value = '';
            if (!files.length) return;
            const remain = 3 - (this._editingStampPhotos?.length || 0);
            if (remain <= 0) {
                this.showToast('单次集邮到访最多上传 3 张专属照片', 'warning');
                return;
            }
            let added = 0;
            for (const file of files.slice(0, remain)) {
                try {
                    const dataUrl = await PhotoStore.compressFile(file, 1920, 0.90);
                    const id = 'stamp_photo_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
                    PhotoStore.put(id, dataUrl);
                    this._editingStampPhotos.push({ id, caption: '' });
                    added++;
                } catch (_) {}
            }
            if (added > 0) {
                this.renderStampVisitPhotosPreview();
                this.showToast(`已载入 ${added} 张集邮专属照片（点击下方保存生效）`, 'success');
            }
        },

        syncLegacyParkCheckinFromStamps(stampKey) {
            if (!stampKey.startsWith('parks:')) return;
            const parkId = stampKey.slice(6);
            AppState.themeParkCheckins = AppState.themeParkCheckins || {};
            const visits = AppState.themeStampRecords?.[stampKey]?.visits || [];
            if (!visits.length) {
                delete AppState.themeParkCheckins[parkId];
            } else {
                const sorted = visits.slice().sort((a, b) => String(a.date || '9999-99-99').localeCompare(String(b.date || '9999-99-99')));
                AppState.themeParkCheckins[parkId] = { date: sorted[0].date || '', note: sorted[0].note || '' };
            }
        },

        saveStampVisitRecord() {
            const sKey = this._activeStampKey;
            if (!sKey) return;
            const dateVal = document.getElementById('stampVisitDateInput').value.trim();
            const noteVal = document.getElementById('stampVisitNoteInput').value.trim().slice(0, 120);
            const photosCopy = JSON.parse(JSON.stringify(this._editingStampPhotos || [])).slice(0, 3);
            UndoManager.record('保存集邮册到访记录');
            AppState.themeStampRecords = AppState.themeStampRecords || {};
            if (!AppState.themeStampRecords[sKey]) AppState.themeStampRecords[sKey] = { visits: [] };
            const list = AppState.themeStampRecords[sKey].visits;

            if (this._editingStampVisitId) {
                const idx = list.findIndex(v => v.id === this._editingStampVisitId);
                if (idx >= 0) list[idx] = { id: this._editingStampVisitId, date: dateVal, note: noteVal, photos: photosCopy };
            } else {
                list.push({
                    id: 'sv_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                    date: dateVal,
                    note: noteVal,
                    photos: photosCopy
                });
            }
            this.syncLegacyParkCheckinFromStamps(sKey);
            AppState.pruneOrphanPhotos();
            AppState.markDirty();
            this.resetStampVisitForm();
            this.renderThemeCollections();
            this.renderThemeStampDetailContent();
            this.updateStats();
            SoundEngine.playLightUp();
            this.showToast('已保存集邮册到访记录！', 'success', { undo: true });
        },

        deleteStampVisitRecord(visitId) {
            const sKey = this._activeStampKey;
            const rec = AppState.themeStampRecords?.[sKey];
            if (!rec || !Array.isArray(rec.visits)) return;
            UndoManager.record('删除集邮册单次到访记录');
            rec.visits = rec.visits.filter(v => v.id !== visitId);
            if (!rec.visits.length) delete AppState.themeStampRecords[sKey];
            this.syncLegacyParkCheckinFromStamps(sKey);
            AppState.pruneOrphanPhotos();
            AppState.markDirty();
            if (this._editingStampVisitId === visitId) this.resetStampVisitForm();
            this.renderThemeCollections();
            this.renderThemeStampDetailContent();
            this.updateStats();
            this.showToast('已移除该次集邮到访记录', 'info', { undo: true });
        },

        openCustomCollectionModal() {
            document.getElementById('customColNameInput').value = '';
            document.getElementById('customColDescInput').value = '';
            document.getElementById('customCollectionModal').classList.remove('hidden');
        },

        saveCustomCollection() {
            const name = document.getElementById('customColNameInput').value.trim();
            if (!name) {
                this.showToast('请填写自定义专题名称', 'warning');
                return;
            }
            const icon = document.getElementById('customColIconSelect').value || 'fa-solid fa-star';
            const desc = document.getElementById('customColDescInput').value.trim();
            UndoManager.record(`创建自定义专题「${name}」`);
            const key = 'custom_col_' + Date.now();
            AppState.customThemeCollections = AppState.customThemeCollections || [];
            AppState.customThemeCollections.push({
                key,
                name: name.slice(0, 24),
                icon,
                accent: 'text-violet-300',
                desc: desc || `自定义探索专题 · ${name}`,
                isCustom: true,
                items: []
            });
            AppState.markDirty();
            this._activeThemeColKey = key;
            this.closeModalById('customCollectionModal');
            this.renderThemeCollections();
            this.showToast(`已创建专属收藏册「${name}」，现在可添加藏品坐标了！`, 'success', { undo: true });
        },

        openCustomColItemModal() {
            document.getElementById('customColItemTitleInput').value = '';
            document.getElementById('customColItemRegionInput').value = '';
            document.getElementById('customColItemSubInput').value = '';
            document.getElementById('customColItemModal').classList.remove('hidden');
        },

        saveCustomColItem() {
            const col = (AppState.customThemeCollections || []).find(c => c.key === this._activeThemeColKey);
            if (!col) return;
            const title = document.getElementById('customColItemTitleInput').value.trim();
            if (!title) {
                this.showToast('请填写藏品项目名称', 'warning');
                return;
            }
            const region = document.getElementById('customColItemRegionInput').value.trim();
            const subtitle = document.getElementById('customColItemSubInput').value.trim();
            UndoManager.record(`添加藏品「${title}」`);
            col.items = col.items || [];
            col.items.push({
                id: 'citem_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                title: title.slice(0, 32),
                region: region.slice(0, 32),
                subtitle: subtitle.slice(0, 70)
            });
            AppState.markDirty();
            this.closeModalById('customColItemModal');
            this.renderThemeCollections();
            this.showToast(`已加入「${title}」，点击卡片即可记录到访与上传照片！`, 'success', { undo: true });
        },

        deleteActiveCustomCollection() {
            const col = (AppState.customThemeCollections || []).find(c => c.key === this._activeThemeColKey);
            if (!col) return;
            this.openConfirm('删除自定义专题', `确定要删除自定义专题「${col.name}」及其所有藏品打卡记录吗？`, () => {
                UndoManager.record(`删除自定义专题「${col.name}」`);
                AppState.customThemeCollections = (AppState.customThemeCollections || []).filter(c => c.key !== col.key);
                for (const k of Object.keys(AppState.themeStampRecords || {})) {
                    if (k.startsWith(`${col.key}:`)) delete AppState.themeStampRecords[k];
                }
                AppState.pruneOrphanPhotos();
                AppState.markDirty();
                this._activeThemeColKey = 'cruise';
                this.renderThemeCollections();
                this.showToast(`已删除专题「${col.name}」`, 'info', { undo: true });
            });
        },

        deleteCurrentCustomStampItem() {
            const sKey = this._activeStampKey;
            if (!sKey || !sKey.includes(':')) return;
            const [colKey, itemId] = sKey.split(':');
            const col = (AppState.customThemeCollections || []).find(c => c.key === colKey);
            if (!col) return;
            UndoManager.record('删除自定义藏品');
            col.items = (col.items || []).filter(it => it.id !== itemId);
            if (AppState.themeStampRecords) delete AppState.themeStampRecords[sKey];
            AppState.pruneOrphanPhotos();
            AppState.markDirty();
            this.closeModalById('themeStampDetailModal');
            this.renderThemeCollections();
            this.showToast('已从专题移除该藏品项目', 'info', { undo: true });
        },

        // 2) 导出当前「主题探索集邮册」高清图鉴
        exportThemeCollectionImage() {
            const evaluated = this.evaluateThemeCollections();
            const active = evaluated.find(e => e.key === this._activeThemeColKey) || evaluated[0];
            if (!active) return;
            let items = active.resolved.slice().sort((a, b) => Number(b.unlocked) - Number(a.unlocked));
            if (this._themeColStatusFilter === 'lit') items = items.filter(x => x.unlocked);
            else if (this._themeColStatusFilter === 'unlit') items = items.filter(x => !x.unlocked);
            if (!items.length) {
                this.showToast('当前筛选下暂无可导出的集邮项目', 'warning');
                return;
            }
            const cols = 3, cardW = 368, cardH = 92, gap = 16, padX = 48, headerH = 195, footerH = 56;
            const rows = Math.ceil(items.length / cols);
            const W = padX * 2 + cols * cardW + (cols - 1) * gap;
            const H = headerH + rows * (cardH + gap) + footerH;
            const { canvas, ctx } = this._createHdPosterCanvas(W, H);

            const pct = active.total ? Math.round((active.litCount / active.total) * 100) : 0;
            ctx.fillStyle = '#fda4af';
            ctx.font = 'bold 13px "Noto Sans SC", sans-serif';
            ctx.fillText('STARPATH · THEMED COLLECTOR ATLAS', padX, 50);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 30px "Noto Sans SC", sans-serif';
            ctx.fillText(`主题探索集邮册 · ${active.name}`, padX, 90);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '13px "Noto Sans SC", sans-serif';
            ctx.fillText(this._fitCanvasText(ctx, active.desc, W - padX * 2 - 220), padX, 118);

            // 右上角进度
            ctx.textAlign = 'right';
            ctx.fillStyle = '#fbbf24';
            ctx.font = 'bold 28px monospace';
            ctx.fillText(`${active.litCount} / ${active.total} (${pct}%)`, W - padX, 90);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '12px "Noto Sans SC", sans-serif';
            ctx.fillText(`导出日期 ${GeoUtils.getLocalDateStr()}`, W - padX, 116);
            ctx.textAlign = 'left';

            // 进度条
            this._drawPosterRoundRect(ctx, padX, 140, W - padX * 2, 12, 6);
            ctx.fillStyle = 'rgba(51, 65, 85, 0.75)';
            ctx.fill();
            if (pct > 0) {
                const barW = Math.max(12, (W - padX * 2) * (pct / 100));
                this._drawPosterRoundRect(ctx, padX, 140, barW, 12, 6);
                const g = ctx.createLinearGradient(padX, 0, padX + barW, 0);
                g.addColorStop(0, '#fbbf24'); g.addColorStop(0.5, '#fb7185'); g.addColorStop(1, '#38bdf8');
                ctx.fillStyle = g;
                ctx.fill();
            }

            items.forEach((it, idx) => {
                const col = idx % cols, row = Math.floor(idx / cols);
                const x = padX + col * (cardW + gap), y = headerH + row * (cardH + gap);
                this._drawPosterRoundRect(ctx, x, y, cardW, cardH, 16);
                ctx.fillStyle = it.unlocked ? 'rgba(251, 191, 36, 0.13)' : 'rgba(30, 41, 59, 0.55)';
                ctx.fill();
                ctx.strokeStyle = it.unlocked ? 'rgba(251, 191, 36, 0.45)' : 'rgba(148, 163, 184, 0.18)';
                ctx.lineWidth = 1.2;
                ctx.stroke();

                // 右上角状态徽章
                ctx.font = 'bold 11px "Noto Sans SC", sans-serif';
                const bTxt = String(it.badgeText || (it.unlocked ? '已集齐' : '待解锁'));
                const bw = Math.min(115, ctx.measureText(bTxt).width + 18);
                this._drawPosterRoundRect(ctx, x + cardW - bw - 12, y + 12, bw, 22, 11);
                ctx.fillStyle = it.unlocked ? 'rgba(16, 185, 129, 0.25)' : 'rgba(51, 65, 85, 0.65)';
                ctx.fill();
                ctx.fillStyle = it.unlocked ? '#6ee7b7' : '#94a3b8';
                ctx.textAlign = 'center';
                ctx.fillText(this._fitCanvasText(ctx, bTxt, bw - 8), x + cardW - bw / 2 - 12, y + 27);
                ctx.textAlign = 'left';

                ctx.fillStyle = it.unlocked ? '#fef3c7' : '#cbd5e1';
                ctx.font = 'bold 15px "Noto Sans SC", sans-serif';
                ctx.fillText(this._fitCanvasText(ctx, it.title, cardW - bw - 34), x + 16, y + 30);

                ctx.fillStyle = '#94a3b8';
                ctx.font = '12px "Noto Sans SC", sans-serif';
                ctx.fillText(this._fitCanvasText(ctx, it.subtitle, cardW - 32), x + 16, y + 54);

                ctx.fillStyle = '#64748b';
                ctx.font = '11px "Noto Sans SC", sans-serif';
                ctx.fillText(this._fitCanvasText(ctx, it.region || '', cardW - 32), x + 16, y + 76);
            });

            ctx.fillStyle = '#64748b';
            ctx.font = '12px "Noto Sans SC", sans-serif';
            ctx.fillText('星迹 · 环球旅行足迹图鉴  |  STARPATH WORLD TRAVEL ATLAS', padX, H - 22);
            this._downloadCanvasPng(canvas, `星迹_主题集邮册_${active.name}_${GeoUtils.getLocalDateStr()}.png`, `主题集邮册「${active.name}」高清图`);
        },

        // 3) 导出星迹极值榜单 & 成就勋章墙高清图
        exportAchievementsImage() {
            const { extremes, badges, unlockedBadges } = AchievementEngine.compute();
            const sortedBadges = [...badges].sort((a, b) => Number(b.unlocked) - Number(a.unlocked));
            const cols = 3, cardW = 368, cardH = 84, gap = 14, padX = 48;
            const extRows = Math.ceil(extremes.length / 3);
            const extTop = 148, extH = extRows * (74 + 12) + 34;
            const badgeTop = extTop + extH + 22;
            const badgeRows = Math.ceil(sortedBadges.length / cols);
            const W = padX * 2 + cols * cardW + (cols - 1) * gap;
            const H = badgeTop + badgeRows * (cardH + gap) + 60;
            const { canvas, ctx } = this._createHdPosterCanvas(W, H);

            ctx.fillStyle = '#fbbf24';
            ctx.font = 'bold 13px "Noto Sans SC", sans-serif';
            ctx.fillText('STARPATH · ACHIEVEMENTS & EXTREMES', padX, 48);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 30px "Noto Sans SC", sans-serif';
            ctx.fillText('星迹极值榜单 & 旅行飞行成就勋章墙', padX, 88);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '13px "Noto Sans SC", sans-serif';
            ctx.fillText(`已解锁 ${unlockedBadges.length} / ${badges.length} 枚探索勋章 · 导出日期 ${GeoUtils.getLocalDateStr()}`, padX, 116);

            ctx.fillStyle = '#fde68a';
            ctx.font = 'bold 15px "Noto Sans SC", sans-serif';
            ctx.fillText('足迹地理与旅程极值', padX, extTop);
            extremes.forEach((ex, i) => {
                const col = i % 3, row = Math.floor(i / 3);
                const x = padX + col * (cardW + gap), y = extTop + 14 + row * 86;
                this._drawPosterRoundRect(ctx, x, y, cardW, 74, 14);
                ctx.fillStyle = 'rgba(30, 41, 59, 0.72)'; ctx.fill();
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)'; ctx.stroke();
                ctx.fillStyle = '#94a3b8'; ctx.font = '12px "Noto Sans SC", sans-serif';
                ctx.fillText(ex.label, x + 16, y + 24);
                ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 16px "Noto Sans SC", sans-serif';
                ctx.fillText(this._fitCanvasText(ctx, ex.val, cardW - 32), x + 16, y + 48);
                ctx.fillStyle = '#38bdf8'; ctx.font = '11px "Noto Sans SC", sans-serif';
                ctx.fillText(this._fitCanvasText(ctx, ex.meta, cardW - 32), x + 16, y + 66);
            });

            ctx.fillStyle = '#7dd3fc';
            ctx.font = 'bold 15px "Noto Sans SC", sans-serif';
            ctx.fillText(`旅行与飞行成就勋章墙（已点亮 ${unlockedBadges.length} / ${badges.length}）`, padX, badgeTop - 12);

            sortedBadges.forEach((b, i) => {
                const col = i % cols, row = Math.floor(i / cols);
                const x = padX + col * (cardW + gap), y = badgeTop + row * (cardH + gap);
                this._drawPosterRoundRect(ctx, x, y, cardW, cardH, 14);
                ctx.fillStyle = b.unlocked ? 'rgba(251, 191, 36, 0.14)' : 'rgba(30, 41, 59, 0.45)';
                ctx.fill();
                ctx.strokeStyle = b.unlocked ? 'rgba(251, 191, 36, 0.45)' : 'rgba(148, 163, 184, 0.15)';
                ctx.stroke();

                ctx.fillStyle = b.unlocked ? '#fef3c7' : '#94a3b8';
                ctx.font = 'bold 15px "Noto Sans SC", sans-serif';
                ctx.fillText(this._fitCanvasText(ctx, `${b.unlocked ? '★ ' : '○ '}${b.title}`, cardW - 110), x + 16, y + 30);

                ctx.textAlign = 'right';
                ctx.fillStyle = b.unlocked ? '#fbbf24' : '#64748b';
                ctx.font = 'bold 12px monospace';
                ctx.fillText(this._fitCanvasText(ctx, b.progress, 95), x + cardW - 14, y + 30);
                ctx.textAlign = 'left';

                ctx.fillStyle = b.unlocked ? '#cbd5e1' : '#64748b';
                ctx.font = '12px "Noto Sans SC", sans-serif';
                ctx.fillText(this._fitCanvasText(ctx, b.desc, cardW - 32), x + 16, y + 58);
            });

            ctx.fillStyle = '#64748b';
            ctx.font = '12px "Noto Sans SC", sans-serif';
            ctx.fillText('星迹 · 环球旅行足迹图鉴  |  STARPATH WORLD TRAVEL ATLAS', padX, H - 22);
            this._downloadCanvasPng(canvas, `星迹_旅行成就勋章墙_${GeoUtils.getLocalDateStr()}.png`, '成就勋章墙高清大图');
        },

        // 5) 导出机型收集图鉴册高清大图
        exportAircraftAtlasImage() {
            const catalog = this.getAircraftCollectorCatalog();
            const flights = AppState.getOrderedFlights();
            const buckets = catalog.map(spec => ({ ...spec, count: 0, km: 0, subModels: new Set(), airlines: new Set() }));
            for (const f of flights) {
                const rawModel = String(f.aircraftModel || '').trim();
                if (!rawModel) continue;
                const fam = this.getAircraftFamily(rawModel);
                const km = this.computeFlightKm(f);
                const al = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber);
                const target = buckets.find(c => c.family === fam || (Array.isArray(c.matchFamilies) && c.matchFamilies.includes(fam)));
                if (target) {
                    target.count++; target.km += km; target.subModels.add(rawModel);
                    if (al) target.airlines.add(al);
                }
            }
            const unlockedCount = buckets.filter(b => b.count > 0).length;
            const ordered = buckets.slice().sort((a, b) => (b.count > 0) - (a.count > 0) || b.count - a.count);
            const cols = 3, cardW = 368, cardH = 96, gap = 16, padX = 48, headerH = 175, footerH = 54;
            const rows = Math.ceil(ordered.length / cols);
            const W = padX * 2 + cols * cardW + (cols - 1) * gap;
            const H = headerH + rows * (cardH + gap) + footerH;
            const { canvas, ctx } = this._createHdPosterCanvas(W, H);

            ctx.fillStyle = '#38bdf8';
            ctx.font = 'bold 13px "Noto Sans SC", sans-serif';
            ctx.fillText('STARPATH · GLOBAL AIRCRAFT COLLECTOR ATLAS', padX, 48);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 30px "Noto Sans SC", sans-serif';
            ctx.fillText('星迹 · 全球民航机型收集图鉴册', padX, 88);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '13px "Noto Sans SC", sans-serif';
            ctx.fillText(`已点亮 ${unlockedCount} / ${ordered.length} 个主流民航机族 · 共 ${flights.length} 段航程 · ${GeoUtils.getLocalDateStr()}`, padX, 116);

            const pct = ordered.length ? Math.round((unlockedCount / ordered.length) * 100) : 0;
            this._drawPosterRoundRect(ctx, padX, 134, W - padX * 2, 10, 5);
            ctx.fillStyle = 'rgba(51, 65, 85, 0.75)'; ctx.fill();
            if (pct > 0) {
                this._drawPosterRoundRect(ctx, padX, 134, Math.max(10, (W - padX * 2) * pct / 100), 10, 5);
                ctx.fillStyle = '#38bdf8'; ctx.fill();
            }

            ordered.forEach((b, idx) => {
                const col = idx % cols, row = Math.floor(idx / cols);
                const x = padX + col * (cardW + gap), y = headerH + row * (cardH + gap);
                const lit = b.count > 0;
                this._drawPosterRoundRect(ctx, x, y, cardW, cardH, 16);
                ctx.fillStyle = lit ? 'rgba(56, 189, 248, 0.13)' : 'rgba(30, 41, 59, 0.48)'; ctx.fill();
                ctx.strokeStyle = lit ? 'rgba(56, 189, 248, 0.45)' : 'rgba(148, 163, 184, 0.16)'; ctx.stroke();

                ctx.fillStyle = lit ? '#e0f2fe' : '#94a3b8';
                ctx.font = 'bold 16px "Noto Sans SC", sans-serif';
                ctx.fillText(this._fitCanvasText(ctx, b.family, cardW - 110), x + 16, y + 30);

                ctx.textAlign = 'right';
                ctx.fillStyle = lit ? '#fbbf24' : '#64748b';
                ctx.font = 'bold 12px monospace';
                ctx.fillText(lit ? `${b.count} 次 · ${Math.round(b.km).toLocaleString()}km` : '待解锁', x + cardW - 14, y + 30);
                ctx.textAlign = 'left';

                ctx.fillStyle = '#94a3b8';
                ctx.font = '12px "Noto Sans SC", sans-serif';
                const line2 = lit ? `子型号：${[...b.subModels].slice(0, 3).join(' / ')}` : b.short;
                ctx.fillText(this._fitCanvasText(ctx, line2, cardW - 32), x + 16, y + 56);

                ctx.fillStyle = '#64748b';
                ctx.font = '11px "Noto Sans SC", sans-serif';
                const line3 = lit ? `执飞航司：${[...b.airlines].slice(0, 3).join(' · ') || '已点亮'}` : `${b.makerCn} · ${b.desc}`;
                ctx.fillText(this._fitCanvasText(ctx, line3, cardW - 32), x + 16, y + 78);
            });

            ctx.fillStyle = '#64748b';
            ctx.font = '12px "Noto Sans SC", sans-serif';
            ctx.fillText('星迹 · 环球旅行足迹图鉴  |  STARPATH AIRCRAFT ATLAS', padX, H - 22);
            this._downloadCanvasPng(canvas, `星迹_全球民航机型收集图鉴_${GeoUtils.getLocalDateStr()}.png`, '机型收集图鉴高清大图');
        },
});
