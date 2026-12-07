    /* ======================== 6. 3D/2D 交互式地图渲染引擎 ======================== */
    const MapEngine = {
        canvas: null,
        ctx: null,
        width: 0,
        height: 0,
        dpr: 1,

        mode: '3d', // '3d' | '2d'
        rotation: [-115, -28, 0], // 默认对准中国/东亚视角
        velocity: [0, 0],
        scaleFactor: 1.0,
        targetScaleFactor: 1.0,
        pan2D: [0, 0],
        autoRotate: false,

        countries: [],
        chinaProvincesMesh: null,
        chinaProvinceFeatures: [],
        chinaProvinceContainsFeatures: [],
        _arcPairsCache: null,
        _arcPairsCacheSignature: '',
        graticule: null,
        projection: null,
        pathGen: null,
        stars: [],

        isDragging: false,
        dragStart: [0, 0],
        lastPointer: [0, 0],
        dragMoved: false,
        pinchDist: 0,
        activeTouches: new Map(),

        flightAnim: null,
        particles: [],
        ripples: [],
        arcPhase: 0,
        lastFrameTime: 0,
        _rafId: null,
        _visibilityBound: false,
        _idleFrames: 0,
        screenCityCache: [],
        screenAirportCache: [],
        _airportRouteGeometryCache: null,
        timeMachinePath: null,

        init() {
            this.canvas = document.getElementById('mapCanvas');
            if (!this.canvas) throw new Error('地图画布 mapCanvas 不存在');
            if (typeof d3 === 'undefined') throw new Error('D3 地图绘图库加载失败，请检查网络或 CDN 访问');
            this.ctx = this.canvas.getContext('2d');
            if (!this.ctx) throw new Error('浏览器无法创建 2D Canvas 上下文');
            this.graticule = d3.geoGraticule10();
            this.resize();
            this.generateStars();
            this.bindEvents();
            if (!this._visibilityBound) {
                this._visibilityBound = true;
                document.addEventListener('visibilitychange', () => {
                    if (document.hidden) {
                        this.stopLoop();
                    } else {
                        this.wake();
                    }
                });
            }
            this.lastFrameTime = performance.now();
            this.startLoop();
            this.loadGeoData();
        },

        resize() {
            this.dpr = Math.min(window.devicePixelRatio || 1, 2);
            this.width = window.innerWidth;
            this.height = window.innerHeight;
            this.canvas.width = Math.floor(this.width * this.dpr);
            this.canvas.height = Math.floor(this.height * this.dpr);
            this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
            this.generateStars();
            this.wake();
        },

        generateStars() {
            const count = Math.min(260, Math.floor((this.width * this.height) / 5200));
            this.stars = [];
            for (let i = 0; i < count; i++) {
                this.stars.push({
                    x: Math.random() * this.width,
                    y: Math.random() * this.height,
                    r: Math.random() * 1.45 + 0.35,
                    alpha: Math.random() * 0.65 + 0.25,
                    speed: Math.random() * 1.8 + 0.6,
                    phase: Math.random() * Math.PI * 2
                });
            }
        },

        async loadGeoData() {
            const subEl = document.getElementById('loadingSubtext');
            const fetchFirstSuccess = async (urls) => {
                for (const url of urls) {
                    try {
                        const res = await fetch(url);
                        if (res.ok) return await res.json();
                    } catch (e) {}
                }
                return null;
            };

            try {
                const worldTopo = await GeoDataCache.fetchWithCache('world_110m_v2', [
                    'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json',
                    'https://fastly.jsdelivr.net/npm/world-atlas@2/countries-110m.json',
                    'https://unpkg.com/world-atlas@2/countries-110m.json'
                ]);

                if (worldTopo && typeof topojson !== 'undefined') {
                    const features = topojson.feature(worldTopo, worldTopo.objects.countries).features;
                    this.countries = features.map(f => ({
                        ...f,
                        normIso: AppState.normalizeIso(f.id)
                    }));
                    this.wake();
                } else {
                    UI.showToast('世界地图底图离线无缓存，联网打开一次后即可永久离线查看', 'warning');
                }

                if (subEl) subEl.textContent = '加载中国省级行政区划界线...';
                GeoDataCache.fetchWithCache('china_provinces_ne_v1', []).then(chinaGeo => {
                    if (chinaGeo) {
                        const sourceFeatures = chinaGeo.type === 'FeatureCollection' ? chinaGeo.features : [chinaGeo];
                        const validFeatures = [];
                        const simplifyRing = ring => {
                            if (!Array.isArray(ring) || ring.length < 4) return ring;
                            const out = [ring[0]]; let prev = ring[0];
                            for (let i = 1; i < ring.length - 1; i++) {
                                const pt = ring[i]; if (!Array.isArray(pt) || pt.length < 2) continue;
                                const dx = pt[0] - prev[0], dy = pt[1] - prev[1];
                                if (dx * dx + dy * dy >= 0.0016) { out.push(pt); prev = pt; }
                            }
                            out.push(ring[ring.length - 1]); return out;
                        };
                        for (const rawFeature of sourceFeatures) {
                            if (!rawFeature || !rawFeature.geometry || !['Polygon','MultiPolygon'].includes(rawFeature.geometry.type)) continue;
                            const f = JSON.parse(JSON.stringify(rawFeature));
                            const props = f.properties || {};
                            const name = String(props.name || props.fullname || props.NAME_1 || props.NL_NAME_1 || props.NAME || props.adname || props.name_zh || props.province || '').trim();
                            const adcode = String(props.adcode || props.ad_code || props.id || '').trim();
                            if (!name || /九段线|南海诸岛|辅助线|边界线|中华人民共和国/.test(name) || /100000_JD|_JD$/i.test(adcode)) continue;
                            try {
                                if (d3.geoArea(f) > 2 * Math.PI) {
                                    if (f.geometry.type === 'Polygon') f.geometry.coordinates = f.geometry.coordinates.map(r => [...r].reverse());
                                    else f.geometry.coordinates = f.geometry.coordinates.map(poly => poly.map(r => [...r].reverse()));
                                }
                            } catch (_) {}
                            ProvinceHelper.getFeatureCode(f);
                            validFeatures.push(f);
                        }
                        ProvinceHelper.featureSampleVertices.clear();
                        this.chinaProvinceContainsFeatures = validFeatures;
                        const thin = feature => {
                            const clone = JSON.parse(JSON.stringify(feature));
                            if (clone.geometry.type === 'Polygon') clone.geometry.coordinates = clone.geometry.coordinates.map(simplifyRing);
                            else clone.geometry.coordinates = clone.geometry.coordinates.map(poly => poly.map(simplifyRing));
                            ProvinceHelper.getFeatureCode(clone);
                            return clone;
                        };
                        this.chinaProvinceFeatures = validFeatures.map(thin);
                        this.chinaProvincesMesh = GeoUtils.extractProvinceLines({ type: 'FeatureCollection', features: this.chinaProvinceFeatures });
                        AppState._visitedProvinceCache = null;
                        AppState._airportVisitedProvinceCache = null;
                        UI.updateStats();
                        this.wake();
                    }
                }).catch(() => {});
            } catch (err) {
                console.error('地理数据加载异常:', err);
            } finally {
                const overlay = document.getElementById('loadingOverlay');
                if (overlay) {
                    overlay.classList.add('opacity-0', 'pointer-events-none');
                    setTimeout(() => overlay.classList.add('hidden'), 520);
                }
            }
        },

        getProjection() {
            const minDim = Math.min(this.width, this.height);
            if (this.mode === '3d') {
                const baseRadius = minDim * (this.width < 640 ? 0.41 : 0.39);
                return d3.geoOrthographic()
                    .scale(baseRadius * this.scaleFactor)
                    .translate([this.width / 2, this.height / 2])
                    .rotate(this.rotation)
                    .clipAngle(90);
            } else {
                const baseScale = Math.min(this.width / 5.4, this.height / 2.85);
                return d3.geoNaturalEarth1()
                    .scale(baseScale * this.scaleFactor)
                    .translate([this.width / 2 + this.pan2D[0], this.height / 2 + this.pan2D[1]])
                    .rotate([this.rotation[0], 0, 0]);
            }
        },

        toggleMode() {
            this.mode = this.mode === '3d' ? '2d' : '3d';
            this.velocity = [0, 0];
            this.flightAnim = null;
            if (this.mode === '2d') {
                this.autoRotate = false;
                this.pan2D = [0, 0];
                this.rotation[0] = AppState.mapCenterMode === 'atlantic' ? -15 : -150;
                this.targetScaleFactor = Math.min(this.targetScaleFactor, 1.35);
            } else {
                this.targetScaleFactor = Math.max(0.85, Math.min(this.targetScaleFactor, 60));
            }
            UI.updateToolbarStates();
            this.wake();
            UI.showToast(this.mode === '3d' ? '已切换至 3D 立体地球仪模式' : `已切换至 2D 世界地图（${AppState.mapCenterMode === 'pacific' ? '太平洋中心·中国视角' : '大西洋中心'}）`, 'info');
        },

        toggleCenter2D() {
            AppState.mapCenterMode = AppState.mapCenterMode === 'pacific' ? 'atlantic' : 'pacific';
            if (this.mode === '2d') {
                this.pan2D = [0, 0];
                this.rotation[0] = AppState.mapCenterMode === 'atlantic' ? -15 : -150;
                this.scaleFactor = 1.0;
                this.targetScaleFactor = 1.0;
            }
            const posterSelect = document.getElementById('posterCenterMode');
            if (posterSelect) posterSelect.value = AppState.mapCenterMode;
            UI.updateToolbarStates();
            this.wake();
            UI.showToast(AppState.mapCenterMode === 'pacific' ? '已切换至「太平洋中心（中国/亚太视角）」，跨洋航线完整连贯' : '已切换至「大西洋中心（传统视角）」', 'info');
        },

        flyTo(lon, lat, zoomMultiplier = null) {
            this.autoRotate = false;
            this.velocity = [0, 0];
            UI.updateToolbarStates();
            this.wake();

            if (this.mode === '3d') {
                const startRot = [...this.rotation];
                const targetLon = -lon;
                const targetLat = Math.max(-72, Math.min(72, -lat));
                let dLon = ((targetLon - startRot[0] + 540) % 360) - 180;
                const endRot = [startRot[0] + dLon, targetLat, 0];
                const startScale = this.scaleFactor;
                const endScale = zoomMultiplier ? Math.max(startScale, zoomMultiplier) : Math.max(startScale, 1.45);
                this.targetScaleFactor = endScale;
                this.flightAnim = {
                    mode: '3d',
                    startTime: performance.now(),
                    duration: 920,
                    startRot,
                    endRot,
                    startScale,
                    endScale
                };
            } else {
                const endScale = zoomMultiplier ? Math.max(this.scaleFactor, zoomMultiplier) : Math.max(this.scaleFactor, 2.1);
                const startPan = [...this.pan2D];
                const startScale = this.scaleFactor;
                const startRotLon = this.rotation[0];
                let dLon = ((-lon - startRotLon + 540) % 360) - 180;
                const endRotLon = startRotLon + dLon;
                const tempProj = d3.geoNaturalEarth1()
                    .scale(Math.min(this.width / 5.4, this.height / 2.85) * endScale)
                    .translate([this.width / 2, this.height / 2])
                    .rotate([endRotLon, 0, 0]);
                const pt = tempProj([lon, lat]);
                const endPan = pt ? [this.width / 2 - pt[0], this.height / 2 - pt[1]] : [0, 0];
                this.targetScaleFactor = endScale;
                this.flightAnim = {
                    mode: '2d',
                    startTime: performance.now(),
                    duration: 780,
                    startRotLon,
                    endRotLon,
                    startPan,
                    endPan,
                    startScale,
                    endScale
                };
            }
        },

        spawnCityCelebration(lon, lat, color = '#fbbf24') {
            const proj = this.getProjection();
            const pt = proj([lon, lat]);
            if (!pt) return;
            const [x, y] = pt;

            this.ripples.push({
                lon, lat,
                progress: 0,
                color,
                maxRadius: 42
            });

            for (let i = 0; i < 24; i++) {
                const angle = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.25;
                const speed = 1.4 + Math.random() * 3.2;
                this.particles.push({
                    x, y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    life: 1.0,
                    decay: 0.018 + Math.random() * 0.016,
                    size: 1.5 + Math.random() * 2.5,
                    color: i % 3 === 0 ? '#ffffff' : color
                });
            }
            this.wake();
        },

        screenToLonLat(x, y) {
            const proj = this.getProjection();
            if (!proj || typeof proj.invert !== 'function') return null;
            if (this.mode === '3d') {
                const dx = x - this.width / 2;
                const dy = y - this.height / 2;
                const r = proj.scale();
                if (dx * dx + dy * dy > r * r) return null;
            }
            const coords = proj.invert([x, y]);
            if (!coords || isNaN(coords[0]) || isNaN(coords[1])) return null;
            if (Math.abs(coords[0]) > 180 || Math.abs(coords[1]) > 90) return null;
            return coords;
        },

        isFrontHemisphere(lon, lat) {
            if (this.mode !== '3d') return true;
            const center = [-this.rotation[0], -this.rotation[1]];
            return d3.geoDistance([lon, lat], center) <= Math.PI / 2 - 0.015;
        },

        findCityAt(x, y, radius = 16) {
            if (AppState.dataMode === 'airport') return this.findAirportAt(x, y, radius);
            let best = null;
            let bestDist = radius * radius;
            for (let i = this.screenCityCache.length - 1; i >= 0; i--) {
                const item = this.screenCityCache[i];
                const dx = x - item.x;
                const dy = y - item.y;
                const d2 = dx * dx + dy * dy;
                if (d2 <= bestDist) {
                    bestDist = d2;
                    best = item.city;
                }
            }
            return best;
        },

        bindEvents() {
            const c = this.canvas;

            c.addEventListener('mousedown', (e) => {
                if (e.button !== 0) return;
                this.isDragging = true;
                this.dragMoved = false;
                this.flightAnim = null;
                this.velocity = [0, 0];
                this.dragStart = [e.clientX, e.clientY];
                this.lastPointer = [e.clientX, e.clientY];
                this.wake();
            });

            window.addEventListener('mousemove', (e) => {
                if (this.isDragging) {
                    const dx = e.clientX - this.lastPointer[0];
                    const dy = e.clientY - this.lastPointer[1];
                    if (Math.hypot(e.clientX - this.dragStart[0], e.clientY - this.dragStart[1]) > 4) {
                        this.dragMoved = true;
                    }
                    this.applyDragDelta(dx, dy);
                    this.lastPointer = [e.clientX, e.clientY];
                    UI.hideTooltip();
                    return;
                }

                if (e.target === this.canvas) {
                    const hit = this.findCityAt(e.clientX, e.clientY, 15);
                    AppState.hoveredCityId = hit ? hit.id : null;
                    if (hit && !AppState.addCityMode) {
                        this.hoveredRouteKey = null;
                        this.canvas.style.cursor = 'pointer';
                        if (AppState.dataMode === 'airport') UI.showAirportTooltip(hit, e.clientX, e.clientY);
                        else UI.showTooltip(hit, e.clientX, e.clientY);
                    } else if (!AppState.addCityMode && AppState.dataMode === 'airport' && AppState.airportArcsVisible && !AppState.timeMachine.active) {
                        const routeHit = this.findFlightArcAt(e.clientX, e.clientY, 10);
                        this.hoveredRouteKey = routeHit ? routeHit.key : null;
                        if (routeHit) {
                            this.canvas.style.cursor = 'pointer';
                            UI.showRouteTooltip(routeHit, e.clientX, e.clientY);
                        } else {
                            this.canvas.style.cursor = 'grab';
                            UI.hideTooltip();
                        }
                    } else {
                        this.hoveredRouteKey = null;
                        this.canvas.style.cursor = AppState.addCityMode ? 'crosshair' : 'grab';
                        UI.hideTooltip();
                    }
                } else {
                    AppState.hoveredCityId = null;
                    this.hoveredRouteKey = null;
                    UI.hideTooltip();
                }
            });

            window.addEventListener('mouseup', (e) => {
                if (!this.isDragging) return;
                this.isDragging = false;
                if (!this.dragMoved && e.target === this.canvas) {
                    this.handleTap(e.clientX, e.clientY, 16);
                }
            });

            c.addEventListener('wheel', (e) => {
                e.preventDefault();
                this.flightAnim = null;
                const factor = e.deltaY < 0 ? 1.14 : 0.88;
                const maxScale = 60;
                const minScale = this.mode === '3d' ? 0.65 : 0.75;
                this.targetScaleFactor = Math.max(minScale, Math.min(maxScale, this.targetScaleFactor * factor));
                this.wake();
            }, { passive: false });

            c.addEventListener('touchstart', (e) => {
                this.wake();
                if (e.touches.length === 1) {
                    const t = e.touches[0];
                    this.isDragging = true;
                    this.dragMoved = false;
                    this.flightAnim = null;
                    this.velocity = [0, 0];
                    this.dragStart = [t.clientX, t.clientY];
                    this.lastPointer = [t.clientX, t.clientY];
                } else if (e.touches.length === 2) {
                    this.isDragging = false;
                    this.dragMoved = true;
                    this.flightAnim = null;
                    this.pinchDist = Math.hypot(
                        e.touches[0].clientX - e.touches[1].clientX,
                        e.touches[0].clientY - e.touches[1].clientY
                    );
                }
            }, { passive: false });

            c.addEventListener('touchmove', (e) => {
                e.preventDefault();
                if (e.touches.length === 1 && this.isDragging) {
                    const t = e.touches[0];
                    const dx = t.clientX - this.lastPointer[0];
                    const dy = t.clientY - this.lastPointer[1];
                    if (Math.hypot(t.clientX - this.dragStart[0], t.clientY - this.dragStart[1]) > 6) {
                        this.dragMoved = true;
                    }
                    this.applyDragDelta(dx, dy);
                    this.lastPointer = [t.clientX, t.clientY];
                } else if (e.touches.length === 2) {
                    const dist = Math.hypot(
                        e.touches[0].clientX - e.touches[1].clientX,
                        e.touches[0].clientY - e.touches[1].clientY
                    );
                    if (this.pinchDist > 0) {
                        const ratio = dist / this.pinchDist;
                        const maxScale = 60;
                        const minScale = this.mode === '3d' ? 0.65 : 0.75;
                        this.targetScaleFactor = Math.max(minScale, Math.min(maxScale, this.targetScaleFactor * ratio));
                    }
                    this.pinchDist = dist;
                }
            }, { passive: false });

            c.addEventListener('touchend', (e) => {
                if (e.touches.length === 0) {
                    if (this.isDragging && !this.dragMoved && e.changedTouches.length === 1) {
                        const t = e.changedTouches[0];
                        this.handleTap(t.clientX, t.clientY, 24);
                    }
                    this.isDragging = false;
                    this.pinchDist = 0;
                }
            });

            window.addEventListener('resize', () => this.resize());
        },

        applyDragDelta(dx, dy) {
            if (this.mode === '3d') {
                const sensitivity = 0.28 / Math.pow(this.scaleFactor, 0.78);
                this.rotation[0] += dx * sensitivity;
                this.rotation[1] = Math.max(-78, Math.min(78, this.rotation[1] - dy * sensitivity));
                this.velocity = [dx * sensitivity, -dy * sensitivity];
            } else {
                this.pan2D[0] += dx;
                this.pan2D[1] += dy;
                const maxPanY = this.height * 0.55 * this.scaleFactor;
                const maxPanX = this.width * 0.85 * this.scaleFactor;
                this.pan2D[0] = Math.max(-maxPanX, Math.min(maxPanX, this.pan2D[0]));
                this.pan2D[1] = Math.max(-maxPanY, Math.min(maxPanY, this.pan2D[1]));
                this.velocity = [dx * 0.35, dy * 0.35];
            }
        },

        handleTap(x, y, hitRadius) {
            if (AppState.addCityMode) {
                const coords = this.screenToLonLat(x, y);
                if (coords) {
                    if (AppState.dataMode === 'airport') UI.openCustomAirportModal(coords[0], coords[1], AppState.editingAirportId);
                    else UI.openCustomCityModal(coords[0], coords[1]);
                } else {
                    UI.showToast('请点击地球或地图有效区域拾取坐标', 'warning');
                }
                return;
            }
            const target = this.findCityAt(x, y, hitRadius);
            if (target) {
                SoundEngine.playSoftClick();
                if (AppState.dataMode === 'airport') {
                    AppState.selectedAirportId = target.id;
                    UI.openAirportDetailDrawer(target.id);
                } else UI.selectCity(target.id, false);
                return;
            }
            if (AppState.dataMode === 'airport' && AppState.airportArcsVisible && !AppState.timeMachine.active) {
                const routeHit = this.findFlightArcAt(x, y, 11);
                if (routeHit && routeHit.points && routeHit.points[1]) {
                    SoundEngine.playSoftClick();
                    AppState.selectedAirportId = routeHit.points[1].id;
                    UI.openAirportDetailDrawer(routeHit.points[1].id);
                }
            }
        },

        hasDynamicContent() {
            if (typeof UI !== 'undefined' && UI._tmRecording) return true;
            if (this.isDragging || this.flightAnim) return true;
            if (Math.abs(this.targetScaleFactor - this.scaleFactor) > 0.0015) return true;
            if (Math.abs(this.velocity[0]) > 0.005 || Math.abs(this.velocity[1]) > 0.005) return true;
            if (this.mode === '3d' && this.autoRotate) return true;
            if (this.particles.length > 0 || this.ripples.length > 0) return true;
            if (AppState.timeMachine && AppState.timeMachine.active && !AppState.timeMachine.paused) return true;
            // 有可见航线流光时维持流畅动画；无航线且静止时可安全进入省电休眠，交互即刻唤醒
            const hasAnimatedArcs = AppState.dataMode === 'airport'
                ? Boolean(AppState.airportArcsVisible && (AppState.flights || []).length > 0)
                : Boolean(AppState.arcMode !== 'off' && Object.keys(AppState.visited || {}).length > 0);
            return hasAnimatedArcs;
        },

        stopLoop() {
            if (this._rafId !== null) {
                cancelAnimationFrame(this._rafId);
                this._rafId = null;
            }
        },

        wake() {
            this._idleFrames = 0;
            if (!this.canvas || !this.ctx || typeof d3 === 'undefined') return;
            if (document.hidden) return;
            const isRecording = typeof UI !== 'undefined' && UI._tmRecording;
            if (!isRecording && typeof UI !== 'undefined' && UI.hasOpenBlockingModal && UI.hasOpenBlockingModal()) return;
            if (this._rafId === null) {
                this.lastFrameTime = performance.now();
                this.startLoop();
            }
        },

        startLoop() {
            if (this._rafId !== null) return;
            const tick = (now) => {
                this._rafId = null;
                const isRecording = typeof UI !== 'undefined' && UI._tmRecording;
                const pausedByState = !isRecording && (document.hidden || (typeof UI !== 'undefined' && UI.hasOpenBlockingModal && UI.hasOpenBlockingModal()));
                if (pausedByState) {
                    this.lastFrameTime = now;
                    return; // 真正暂停 rAF 循环，不空转耗电；页面恢复可见或弹窗关闭时由 wake() 重新拉起
                }
                const dt = Math.min(48, Math.max(0, now - this.lastFrameTime)) / 16.667;
                this.lastFrameTime = now;
                this.update(now, dt);
                this.draw(now);
                if (this.hasDynamicContent()) {
                    this._idleFrames = 0;
                    this._rafId = requestAnimationFrame(tick);
                } else if (++this._idleFrames < 4) {
                    // 静止前补绘最后几帧收尾平滑状态，随后进入零耗电休眠，任何交互/状态变更立即唤醒
                    this._rafId = requestAnimationFrame(tick);
                }
            };
            this._rafId = requestAnimationFrame(tick);
        },

        update(now, dt) {
            this.arcPhase = (this.arcPhase + 0.0042 * dt) % 1;

            if (this.flightAnim) {
                const f = this.flightAnim;
                const t = Math.min(1, (now - f.startTime) / f.duration);
                const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
                if (f.mode === '3d') {
                    this.rotation[0] = f.startRot[0] + (f.endRot[0] - f.startRot[0]) * ease;
                    this.rotation[1] = f.startRot[1] + (f.endRot[1] - f.startRot[1]) * ease;
                    this.scaleFactor = f.startScale + (f.endScale - f.startScale) * ease;
                } else {
                    this.rotation[0] = f.startRotLon + (f.endRotLon - f.startRotLon) * ease;
                    this.pan2D[0] = f.startPan[0] + (f.endPan[0] - f.startPan[0]) * ease;
                    this.pan2D[1] = f.startPan[1] + (f.endPan[1] - f.startPan[1]) * ease;
                    this.scaleFactor = f.startScale + (f.endScale - f.startScale) * ease;
                }
                if (t >= 1) this.flightAnim = null;
            } else {
                this.scaleFactor += (this.targetScaleFactor - this.scaleFactor) * Math.min(1, 0.16 * dt);

                if (!this.isDragging) {
                    if (this.mode === '3d') {
                        if (Math.abs(this.velocity[0]) > 0.005 || Math.abs(this.velocity[1]) > 0.005) {
                            this.rotation[0] += this.velocity[0] * dt;
                            this.rotation[1] = Math.max(-78, Math.min(78, this.rotation[1] + this.velocity[1] * dt));
                            this.velocity[0] *= Math.pow(0.91, dt);
                            this.velocity[1] *= Math.pow(0.91, dt);
                        } else if (this.autoRotate) {
                            this.rotation[0] += 0.14 * dt;
                        }
                    } else if (Math.abs(this.velocity[0]) > 0.1 || Math.abs(this.velocity[1]) > 0.1) {
                        this.pan2D[0] += this.velocity[0] * dt;
                        this.pan2D[1] += this.velocity[1] * dt;
                        this.velocity[0] *= Math.pow(0.88, dt);
                        this.velocity[1] *= Math.pow(0.88, dt);
                    }
                }
            }

            for (let i = this.particles.length - 1; i >= 0; i--) {
                const p = this.particles[i];
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.vx *= 0.96;
                p.vy *= 0.96;
                p.life -= p.decay * dt;
                if (p.life <= 0) this.particles.splice(i, 1);
            }

            for (let i = this.ripples.length - 1; i >= 0; i--) {
                this.ripples[i].progress += 0.022 * dt;
                if (this.ripples[i].progress >= 1) this.ripples.splice(i, 1);
            }
        },

        draw(now) {
            const ctx = this.ctx;
            const theme = THEMES[AppState.theme] || THEMES.night;
            const w = this.width;
            const h = this.height;

            const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
            bgGrad.addColorStop(0, theme.bgTop);
            bgGrad.addColorStop(1, theme.bgBottom);
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, 0, w, h);

            if (theme.showStars) {
                for (let i = 0; i < this.stars.length; i++) {
                    const s = this.stars[i];
                    const twinkle = 0.55 + 0.45 * Math.sin(now * 0.0014 * s.speed + s.phase);
                    ctx.fillStyle = `rgba(226, 232, 240, ${(s.alpha * twinkle).toFixed(3)})`;
                    ctx.beginPath();
                    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            const proj = this.getProjection();
            const path = d3.geoPath(proj, ctx);
            const isAirportMode = AppState.dataMode === 'airport';
            const airportMapColors = isAirportMode && AppState.theme === 'vintage' ? AIRPORT_MAP_COLORS.vintage : AIRPORT_MAP_COLORS;
            const visitedIsoSet = isAirportMode ? AppState.getAirportVisitedIsoSet() : AppState.getVisitedIsoSet();
            const litProvinceCodes = isAirportMode ? AppState.getAirportVisitedProvinceSet() : AppState.getVisitedProvinceSet();
            const mapVisitedIsoSet = new Set(visitedIsoSet);
            if (litProvinceCodes.size > 0 || mapVisitedIsoSet.has('344') || mapVisitedIsoSet.has('446')) {
                mapVisitedIsoSet.add('156');
            }

            if (this.mode === '3d') {
                const r = proj.scale();
                const cx = w / 2;
                const cy = h / 2;

                const atmoGrad = ctx.createRadialGradient(cx, cy, r * 0.88, cx, cy, r * 1.18);
                atmoGrad.addColorStop(0, theme.atmosphereColor);
                atmoGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ctx.fillStyle = atmoGrad;
                ctx.beginPath();
                ctx.arc(cx, cy, r * 1.18, 0, Math.PI * 2);
                ctx.fill();

                const oceanGrad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, r * 0.1, cx, cy, r);
                oceanGrad.addColorStop(0, theme.oceanInner);
                oceanGrad.addColorStop(1, theme.oceanOuter);
                ctx.beginPath();
                path({ type: 'Sphere' });
                ctx.fillStyle = oceanGrad;
                ctx.fill();
            } else {
                ctx.beginPath();
                path({ type: 'Sphere' });
                ctx.fillStyle = theme.oceanInner;
                ctx.fill();
                ctx.strokeStyle = theme.landStroke;
                ctx.lineWidth = 1;
                ctx.stroke();
            }

            ctx.beginPath();
            path(this.graticule);
            ctx.strokeStyle = theme.graticule;
            ctx.lineWidth = 0.65;
            ctx.stroke();

            for (let i = 0; i < this.countries.length; i++) {
                const feat = this.countries[i];
                const isLit = mapVisitedIsoSet.has(feat.normIso);
                ctx.beginPath();
                path(feat);
                ctx.fillStyle = isLit ? (isAirportMode ? airportMapColors.countryFill : theme.visitedCountryFill) : theme.landFill;
                ctx.fill();
                ctx.strokeStyle = isLit ? (isAirportMode ? airportMapColors.countryStroke : theme.visitedCountryStroke) : theme.landStroke;
                ctx.lineWidth = isLit ? 0.95 : 0.6;
                ctx.stroke();
            }

            if (this.chinaProvinceFeatures && this.chinaProvinceFeatures.length) {
                for (const feature of this.chinaProvinceFeatures) {
                    const code = ProvinceHelper.getFeatureCode(feature);
                    if (!litProvinceCodes.has(code)) continue;
                    ctx.beginPath(); path(feature);
                    ctx.fillStyle = isAirportMode ? airportMapColors.provinceFill : (theme.visitedProvinceFill || theme.visitedCountryFill);
                    ctx.fill();
                }
            }

            if (this.chinaProvincesMesh) {
                const chinaLit = litProvinceCodes.size > 0 || mapVisitedIsoSet.has('156');
                ctx.save();
                ctx.beginPath();
                path(this.chinaProvincesMesh);
                ctx.strokeStyle = chinaLit ? (isAirportMode ? airportMapColors.provinceStroke : theme.visitedProvinceStroke) : theme.provinceStroke;
                ctx.lineWidth = Math.min(1.1, Math.max(0.42, 0.52 * Math.sqrt(this.scaleFactor)));
                ctx.lineJoin = 'round';
                ctx.stroke();
                ctx.restore();
            }

            if (AppState.solarTerminator) {
                this.drawSolarTerminator(ctx, proj, path, theme);
            }

            if (this.mode === '3d') {
                ctx.beginPath();
                path({ type: 'Sphere' });
                ctx.strokeStyle = theme.atmosphereColor;
                ctx.lineWidth = 1.2;
                ctx.stroke();
            }

            if (!AppState.timeMachine.active) {
                if (AppState.dataMode === 'airport') {
                    if (AppState.airportArcsVisible) this.drawAirportFlights(ctx, proj, path, theme, now);
                } else if (AppState.arcMode !== 'off') {
                    this.drawFlightArcs(ctx, proj, path, theme);
                }
            }

            for (let i = 0; i < this.ripples.length; i++) {
                const rip = this.ripples[i];
                if (!this.isFrontHemisphere(rip.lon, rip.lat)) continue;
                const pt = proj([rip.lon, rip.lat]);
                if (!pt) continue;
                ctx.save();
                ctx.strokeStyle = rip.color;
                ctx.globalAlpha = Math.max(0, 1 - rip.progress);
                ctx.lineWidth = 2.2 * (1 - rip.progress * 0.5);
                ctx.beginPath();
                ctx.arc(pt[0], pt[1], 4 + rip.progress * rip.maxRadius, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }

            if (AppState.dataMode === 'airport') this.drawAirports(ctx, proj, theme, now);
            else this.drawCities(ctx, proj, theme, now);

            if (AppState.timeMachine.active && this.timeMachinePath) {
                this.drawTimeMachinePath(ctx, proj, path, theme, now);
            }

            for (let i = 0; i < this.particles.length; i++) {
                const p = this.particles[i];
                ctx.save();
                ctx.globalAlpha = Math.max(0, p.life);
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        },

        hoveredRouteKey: null,
        screenFlightArcCache: [],
        _solarCache: null,
        _solarCacheMin: -1,

        getCachedSubsolar() {
            const nowMin = Math.floor(Date.now() / 60000);
            if (!this._solarCache || this._solarCacheMin !== nowMin) {
                this._solarCache = GeoUtils.getSubsolarPoint(new Date());
                this._solarCacheMin = nowMin;
            }
            return this._solarCache;
        },

        drawSolarTerminator(ctx, proj, path, theme) {
            if (typeof d3 === 'undefined' || !d3.geoCircle) return;
            const s = this.getCachedSubsolar();
            ctx.save();
            // 三层平滑暮曙光半影（民用昏影 90° -> 航海昏影 84° -> 天文深夜 77°）
            const layers = theme.isLight
                ? [
                    { radius: 90, fill: 'rgba(15, 23, 42, 0.11)' },
                    { radius: 83, fill: 'rgba(15, 23, 42, 0.08)' },
                    { radius: 75, fill: 'rgba(15, 23, 42, 0.06)' }
                ]
                : [
                    { radius: 90, fill: 'rgba(2, 6, 23, 0.25)' },
                    { radius: 83, fill: 'rgba(2, 6, 23, 0.17)' },
                    { radius: 74, fill: 'rgba(2, 6, 23, 0.14)' }
                ];
            for (const layer of layers) {
                const circle = d3.geoCircle().center([s.antiLon, s.antiLat]).radius(layer.radius).precision(2)();
                ctx.beginPath();
                path(circle);
                ctx.fillStyle = layer.fill;
                ctx.fill();
            }
            // 晨昏分界柔光金青弧线
            const terminatorRing = d3.geoCircle().center([s.antiLon, s.antiLat]).radius(90).precision(1.5)();
            ctx.beginPath();
            path(terminatorRing);
            ctx.strokeStyle = theme.isLight ? 'rgba(217, 119, 6, 0.34)' : 'rgba(251, 191, 36, 0.24)';
            ctx.lineWidth = 1.15;
            ctx.setLineDash([4, 4]);
            ctx.stroke();
            ctx.setLineDash([]);

            // 太阳直射点微光标记（在白天半球正面时淡淡呈现）
            if (this.isFrontHemisphere(s.sunLon, s.sunLat)) {
                const sp = proj([s.sunLon, s.sunLat]);
                if (sp) {
                    const sg = ctx.createRadialGradient(sp[0], sp[1], 1, sp[0], sp[1], 16);
                    sg.addColorStop(0, theme.isLight ? 'rgba(245, 158, 11, 0.38)' : 'rgba(253, 224, 71, 0.26)');
                    sg.addColorStop(1, 'rgba(253, 224, 71, 0)');
                    ctx.fillStyle = sg;
                    ctx.beginPath();
                    ctx.arc(sp[0], sp[1], 16, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
            ctx.restore();
        },

        findFlightArcAt(x, y, maxDist = 10) {
            if (!this.screenFlightArcCache || !this.screenFlightArcCache.length) return null;
            let best = null;
            let bestD2 = maxDist * maxDist;
            for (let g = this.screenFlightArcCache.length - 1; g >= 0; g--) {
                const item = this.screenFlightArcCache[g];
                const segs = item.segments;
                for (let i = 0; i < segs.length; i++) {
                    const [x1, y1, x2, y2] = segs[i];
                    const vx = x2 - x1, vy = y2 - y1;
                    const len2 = vx * vx + vy * vy;
                    let t = len2 > 1e-4 ? ((x - x1) * vx + (y - y1) * vy) / len2 : 0;
                    t = Math.max(0, Math.min(1, t));
                    const px = x1 + t * vx, py = y1 + t * vy;
                    const d2 = (x - px) * (x - px) + (y - py) * (y - py);
                    if (d2 <= bestD2) {
                        bestD2 = d2;
                        best = item;
                    }
                }
            }
            return best;
        },

        airportRouteStepsPerLeg: 36,

        _sampleAirportRoute(points, stepsPerLeg = this.airportRouteStepsPerLeg) {
            const coords = [];
            for (let leg = 0; leg < points.length - 1; leg++) {
                const a = [Number(points[leg].lon), Number(points[leg].lat)];
                const b = [Number(points[leg + 1].lon), Number(points[leg + 1].lat)];
                const interp = d3.geoInterpolate(a, b);
                for (let j = leg === 0 ? 0 : 1; j <= stepsPerLeg; j++) coords.push(interp(j / stepsPerLeg));
            }
            return coords;
        },

        getAirportRouteDirectionType(route, heatCenter = AppState.getAirportHeatCenterCity()) {
            // 热力航线以所选城市为方向基准，近中心起飞的航段使用离开配色。
            const center = [heatCenter.lon, heatCenter.lat];
            const origin = route?.points?.[0];
            const firstDestination = route?.points?.[1];
            if (!origin || !firstDestination) return 'away';
            const originPoint = [Number(origin.lon), Number(origin.lat)];
            const destinationPoint = [Number(firstDestination.lon), Number(firstDestination.lat)];
            const originDistance = d3.geoDistance(center, originPoint) * 6371;
            const destinationDistance = d3.geoDistance(center, destinationPoint) * 6371;
            if (originDistance <= 180) return 'away';
            return destinationDistance < originDistance - 12 ? 'toward' : 'away';
        },

        hexToRgbTuple(hex) {
            const h = String(hex || '').replace('#', '').trim();
            if (h.length === 3) {
                return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
            }
            if (h.length === 6) {
                return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
            }
            return [56, 189, 248];
        },

        // 获取航司在地球夜幕/羊皮纸底图上高辨识度的专属航线涂装色 RGB
        getAirlineRouteRgb(flight) {
            const isLight = Boolean((THEMES[AppState.theme] || THEMES.night).isLight);
            const { code } = (typeof UI !== 'undefined' && UI.getAirlineCodeAndName) ? UI.getAirlineCodeAndName(flight) : { code: '' };
            const vividDarkMap = {
                MU: [244, 63, 94], FM: [244, 63, 94], KN: [248, 113, 113],
                CA: [251, 191, 36], ZH: [249, 115, 22], SC: [56, 189, 248],
                CZ: [56, 189, 248], MF: [34, 211, 238],
                CX: [20, 184, 166], KA: [45, 212, 191],
                HU: [250, 204, 21], JD: [251, 113, 133], GS: [251, 146, 60], '8L': [251, 146, 60],
                HO: [236, 72, 153], '9C': [16, 185, 129], '3U': [251, 113, 133],
                EU: [249, 115, 22], GJ: [45, 212, 191], G5: [96, 165, 250],
                NX: [20, 184, 166], HX: [244, 63, 94], UO: [192, 132, 252], HB: [56, 189, 248],
                BR: [52, 211, 153], CI: [244, 114, 182], JX: [217, 119, 6],
                NH: [59, 130, 246], JL: [239, 68, 68], MM: [232, 121, 249],
                SQ: [245, 158, 11], TR: [250, 204, 21],
                KE: [56, 189, 248], OZ: [248, 113, 113],
                TG: [192, 132, 252], VN: [45, 212, 191], MH: [96, 165, 250], AK: [239, 68, 68],
                AF: [96, 165, 250], KL: [56, 189, 248], LH: [250, 204, 21], BA: [248, 113, 113],
                QR: [236, 72, 153], EK: [245, 158, 11], TK: [239, 68, 68],
                UA: [59, 130, 246], DL: [239, 68, 68], AA: [96, 165, 250], AC: [239, 68, 68],
                QF: [239, 68, 68], NZ: [45, 212, 191]
            };
            let rgb = vividDarkMap[code];
            if (!rgb && typeof UI !== 'undefined' && UI.getAirlineBrandPalette) {
                const pal = UI.getAirlineBrandPalette(flight);
                rgb = this.hexToRgbTuple(pal[1] || pal[0]);
            }
            if (!rgb) rgb = [56, 189, 248];
            if (isLight) {
                return rgb.map(v => Math.max(20, Math.round(v * 0.68)));
            }
            return rgb;
        },

        getAirportRouteVisualStyle(directionType = 'away', heat = 1, sampleFlight = null) {
            const intensity = Math.max(0, Math.min(1, Math.log2(Math.max(1, heat)) / Math.log2(12)));
            if (AppState.airportArcColorMode === 'airline' && sampleFlight) {
                const rgb = this.getAirlineRouteRgb(sampleFlight);
                const rgbText = rgb.join(', ');
                return {
                    rgb,
                    color: `rgba(${rgbText}, ${0.80 + intensity * 0.19})`,
                    glow: `rgba(${rgbText}, ${0.20 + intensity * 0.30})`,
                    dot: `rgba(${rgbText}, 0.95)`
                };
            }
            const palette = directionType === 'toward'
                ? { low: [99, 102, 241], high: [167, 139, 250] }
                : { low: [14, 165, 233], high: [56, 189, 248] };
            const rgb = palette.low.map((value, index) => Math.round(value + (palette.high[index] - value) * intensity));
            const rgbText = rgb.join(', ');
            return {
                rgb,
                color: `rgba(${rgbText}, ${0.76 + intensity * 0.23})`,
                glow: `rgba(${rgbText}, ${0.14 + intensity * 0.27})`,
                dot: `rgba(${rgbText}, ${0.88 + intensity * 0.10})`
            };
        },

        getAirportRouteLaneMap(routes, heatCenter) {
            const groups = new Map();
            for (const route of routes) {
                const ids = route.points.map(point => String(point.id));
                const key = ids.join('>');
                let group = groups.get(key);
                if (!group) {
                    group = {
                        key,
                        ids,
                        points: route.points.slice(),
                        flights: [],
                        directionType: this.getAirportRouteDirectionType(route, heatCenter),
                        rawCoordinates: this._sampleAirportRoute(route.points)
                    };
                    groups.set(key, group);
                }
                group.flights.push(route.flight);
            }

            const list = [...groups.values()].sort((a, b) => b.flights.length - a.flights.length || a.key.localeCompare(b.key));
            const obstacles = AppState.getUsedAirports()
                .filter(airport => Number.isFinite(Number(airport.lon)) && Number.isFinite(Number(airport.lat)))
                .map(airport => ({ id: String(airport.id), point: [Number(airport.lon), Number(airport.lat)] }));
            const assignedRoutes = [];

            const routeSamples = coordinates => {
                const stride = Math.max(2, Math.floor(coordinates.length / 24));
                const out = [];
                for (let i = 3; i < coordinates.length - 3; i += stride) out.push(coordinates[i]);
                return out.length ? out : coordinates.slice(1, -1);
            };
            const candidateScore = (coordinates, routeIds) => {
                const samples = routeSamples(coordinates);
                if (!samples.length) return 0;
                let score = 0;

                for (const airport of obstacles) {
                    if (routeIds.has(airport.id)) continue;
                    let nearest = Infinity;
                    for (const sample of samples) {
                        const distance = d3.geoDistance(sample, airport.point) * 6371;
                        if (distance < nearest) nearest = distance;
                        if (nearest < 45) break;
                    }
                    if (nearest < 125) {
                        const severity = (125 - nearest) / 125;
                        score += severity * severity * 2.4;
                    }
                }

                for (const other of assignedRoutes) {
                    const otherSamples = routeSamples(other.coordinates);
                    let near = 0;
                    for (const sample of samples) {
                        let nearest = Infinity;
                        for (const otherPoint of otherSamples) {
                            const distance = d3.geoDistance(sample, otherPoint) * 6371;
                            if (distance < nearest) nearest = distance;
                            if (nearest < 35) break;
                        }
                        if (nearest < 85) near++;
                    }
                    const fraction = near / samples.length;
                    if (fraction > 0.12) score += fraction * 4.2;
                }
                return score;
            };

            for (const group of list) {
                const totalKm = group.rawCoordinates.slice(1).reduce((sum, point, index) =>
                    sum + d3.geoDistance(group.rawCoordinates[index], point) * 6371, 0);
                const baseBulge = Math.max(42, Math.min(255, totalKm * 0.035));
                const routeIds = new Set(group.ids);
                const candidates = [0, 55, 110, 165, 220].map(extra => Math.min(520, baseBulge + extra));
                let bestCoordinates = null;
                let bestScore = Infinity;
                let bestBulge = baseBulge;

                for (const bulge of candidates) {
                    const coordinates = this.getAirportRouteCoordinates(group.rawCoordinates, bulge, group.points.length);
                    const score = candidateScore(coordinates, routeIds);
                    if (score < bestScore - 1e-6) {
                        bestScore = score;
                        bestCoordinates = coordinates;
                        bestBulge = bulge;
                    }
                    if (score < 0.025) break;
                }
                group.arcBulgeKm = bestBulge;
                group.coordinates = bestCoordinates || group.rawCoordinates.map(point => point.slice());
                group.lengths = [];
                group.cumulative = [0];
                group.totalLength = 0;
                for (let i = 0; i < group.coordinates.length - 1; i++) {
                    const length = d3.geoDistance(group.coordinates[i], group.coordinates[i + 1]);
                    group.lengths.push(length);
                    group.totalLength += length;
                    group.cumulative.push(group.totalLength);
                }
                assignedRoutes.push(group);
            }
            return list;
        },

        getAirportRouteCoordinates(rawCoordinates, offsetKm = 0, routePointCount = 2) {
            if (!Array.isArray(rawCoordinates) || rawCoordinates.length < 3 || !offsetKm) {
                return (rawCoordinates || []).map(point => [point[0], point[1]]);
            }
            const steps = this.airportRouteStepsPerLeg;
            const legCount = Math.max(1, Number(routePointCount) - 1);
            const toVec = ([lon, lat]) => {
                const longitude = lon * Math.PI / 180, latitude = lat * Math.PI / 180;
                const cosLatitude = Math.cos(latitude);
                return [cosLatitude * Math.cos(longitude), cosLatitude * Math.sin(longitude), Math.sin(latitude)];
            };
            const fromVec = ([x, y, z]) => [Math.atan2(y, x) * 180 / Math.PI, Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI];
            const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
            const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
            const norm = vector => Math.hypot(vector[0], vector[1], vector[2]) || 1;
            const result = rawCoordinates.map(point => [point[0], point[1]]);
            const deltaBase = offsetKm / 6371;

            for (let leg = 0; leg < legCount; leg++) {
                const startIndex = leg * steps;
                const endIndex = Math.min(rawCoordinates.length - 1, (leg + 1) * steps);
                for (let index = startIndex + 1; index < endIndex; index++) {
                    const t = (index - startIndex) / Math.max(1, endIndex - startIndex);
                    const v = toVec(rawCoordinates[index]);
                    const previous = toVec(rawCoordinates[index - 1]);
                    const next = toVec(rawCoordinates[index + 1]);
                    let tangent = [next[0] - previous[0], next[1] - previous[1], next[2] - previous[2]];
                    const radial = dot(tangent, v);
                    tangent = [tangent[0] - radial * v[0], tangent[1] - radial * v[1], tangent[2] - radial * v[2]];
                    const tangentLength = norm(tangent);
                    tangent = tangent.map(value => value / tangentLength);
                    let left = cross(v, tangent);
                    const leftLength = norm(left);
                    left = left.map(value => value / leftLength);
                    const arcWeight = Math.sin(Math.PI * t) ** 2;
                    const angle = deltaBase * arcWeight;
                    const shifted = [
                        v[0] * Math.cos(angle) + left[0] * Math.sin(angle),
                        v[1] * Math.cos(angle) + left[1] * Math.sin(angle),
                        v[2] * Math.cos(angle) + left[2] * Math.sin(angle)
                    ];
                    result[index] = fromVec(shifted);
                }
            }
            return result;
        },

        getAirportRouteGeometryMap(flights = AppState.getFilteredFlights()) {
            const avoidAirports = AppState.getUsedAirports();
            const avoidSignature = avoidAirports.map(airport => String(airport.id)).sort().join(',');
            const heatCenter = AppState.getAirportHeatCenterCity();
            const signature = `${AppState._flightDataVersion}|${flights.map(f => f.id).join(',')}|${flights.map(f => `${f.fromAirportId}/${f.stopoverAirportId || ''}/${f.toAirportId}`).join(';')}|avoid:${avoidSignature}|heat:${heatCenter.lon},${heatCenter.lat}|leftarc-v3`;
            if (this._airportRouteGeometryCache?.signature === signature) return this._airportRouteGeometryCache;

            const routes = flights.map((flight, index) => {
                const from = AppState.getAirportById(flight.fromAirportId);
                const via = flight.stopoverAirportId ? AppState.getAirportById(flight.stopoverAirportId) : null;
                const to = AppState.getAirportById(flight.toAirportId);
                return { flight, from, via, to, points: [from, ...(via ? [via] : []), to].filter(Boolean), index };
            }).filter(route => route.from && route.to && route.points.length >= 2);

            const groups = this.getAirportRouteLaneMap(routes, heatCenter);
            const groupByKey = new Map(groups.map(group => [group.key, group]));
            const byFlightId = new Map();
            for (const route of routes) {
                const key = route.points.map(point => String(point.id)).join('>');
                const group = groupByKey.get(key);
                if (!group) continue;
                const coordinates = group.coordinates;
                const lengths = [];
                const cumulative = [0];
                let totalLength = 0;
                for (let i = 0; i < coordinates.length - 1; i++) {
                    const length = d3.geoDistance(coordinates[i], coordinates[i + 1]);
                    lengths.push(length);
                    totalLength += length;
                    cumulative.push(totalLength);
                }
                byFlightId.set(String(route.flight.id), {
                    group,
                    coordinates,
                    lengths,
                    cumulative,
                    totalLength,
                    directionType: group.directionType,
                    reversed: false
                });
            }
            this._airportRouteGeometryCache = { signature, groups, byFlightId, routes };
            return this._airportRouteGeometryCache;
        },

        drawAirportFlights(ctx, proj, path, theme, now) {
            const flights = AppState.getFilteredFlights();
            const geometry = this.getAirportRouteGeometryMap(AppState.getOrderedFlights());
            const visibleFlightIds = new Set(flights.map(flight => String(flight.id)));
            this.screenFlightArcCache = [];
            ctx.save();
            ctx.lineCap = 'round';
            const visibleHeatByGroup = new Map();
            const focusedAl = (AppState.airportArcColorMode === 'airline' && AppState.focusedAirlineName) ? AppState.focusedAirlineName : '';
            for (const group of geometry.groups) {
                if (!group.coordinates || group.coordinates.length < 2) continue;
                const groupFlights = group.flights.filter(flight => visibleFlightIds.has(String(flight.id)));
                const visibleCount = groupFlights.length;
                if (!visibleCount) continue;
                visibleHeatByGroup.set(group.key, visibleCount);
                const isHovered = this.hoveredRouteKey === group.key;
                const freqRatio = Math.min(1, Math.log2(Math.max(1, visibleCount)) / Math.log2(8));
                const focusedMatchFlight = focusedAl
                    ? groupFlights.find(gf => AirlineRecognizer.normalizeAirlineName(gf.airline, gf.flightNumber) === focusedAl)
                    : null;
                const isDimmed = Boolean(focusedAl && !focusedMatchFlight);
                // 航司涂装色模式下，若已聚焦某航司则优先用该航司代表色，否则选取执飞频次最高的主力航司代表色
                let dominantFlight = focusedMatchFlight || groupFlights[0];
                if (!focusedMatchFlight && groupFlights.length > 1 && AppState.airportArcColorMode === 'airline') {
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
                const style = this.getAirportRouteVisualStyle(group.directionType, visibleCount, dominantFlight);
                ctx.save();
                if (isDimmed) ctx.globalAlpha = 0.13;
                ctx.beginPath();
                path({ type: 'LineString', coordinates: group.coordinates });
                // 高频航线与悬停/聚焦航线分级提亮加粗：单次轻盈虚线，多次紧密长划线，≥5 次或悬停呈流光主干线
                if (isHovered || visibleCount >= 5 || focusedMatchFlight) ctx.setLineDash([]);
                else if (visibleCount >= 2) ctx.setLineDash([6, 3]);
                else ctx.setLineDash([4, 4]);
                ctx.lineWidth = isHovered ? 3.0 : (focusedMatchFlight ? (2.1 + freqRatio * 1.2) : (1.2 + freqRatio * 1.55));
                ctx.strokeStyle = isHovered ? '#fef08a' : style.color;
                ctx.shadowColor = isHovered ? 'rgba(251, 191, 36, 0.85)' : style.glow;
                ctx.shadowBlur = isDimmed ? 0 : (isHovered ? 11 : (focusedMatchFlight ? 9 : (0.9 + freqRatio * 6.5)));
                ctx.stroke();
                ctx.restore();

                // 抽样缓存正面可见航段屏幕折线，供鼠标悬停命中浮层卡片
                const segs = [];
                let prevPt = null;
                for (let k = 0; k < group.coordinates.length; k += 2) {
                    const c = group.coordinates[k];
                    if (this.isFrontHemisphere(c[0], c[1])) {
                        const pt = proj(c);
                        if (pt && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
                            if (prevPt && Math.hypot(pt[0] - prevPt[0], pt[1] - prevPt[1]) < 260) {
                                segs.push([prevPt[0], prevPt[1], pt[0], pt[1]]);
                            }
                            prevPt = pt;
                        } else prevPt = null;
                    } else prevPt = null;
                }
                const lastCoord = group.coordinates[group.coordinates.length - 1];
                if (prevPt && this.isFrontHemisphere(lastCoord[0], lastCoord[1])) {
                    const lpt = proj(lastCoord);
                    if (lpt && Math.hypot(lpt[0] - prevPt[0], lpt[1] - prevPt[1]) < 260) {
                        segs.push([prevPt[0], prevPt[1], lpt[0], lpt[1]]);
                    }
                }
                if (segs.length) {
                    this.screenFlightArcCache.push({
                        key: group.key,
                        points: group.points,
                        flights: groupFlights,
                        directionType: group.directionType,
                        segments: segs
                    });
                }
            }
            ctx.setLineDash([]);

            flights.forEach((flight, index) => {
                if (focusedAl && AirlineRecognizer.normalizeAirlineName(flight.airline, flight.flightNumber) !== focusedAl) return;
                const route = geometry.byFlightId.get(String(flight.id));
                if (!route || route.totalLength <= 1e-9) return;
                const heat = visibleHeatByGroup.get(route.group.key) || 1;
                const style = this.getAirportRouteVisualStyle(route.directionType, heat, flight);
                let remain = ((now * 0.00012 + index * 0.137) % 1) * route.totalLength;
                let leg = 0;
                while (leg < route.lengths.length - 1 && remain > route.lengths[leg]) {
                    remain -= route.lengths[leg];
                    leg++;
                }
                const segmentLength = route.lengths[leg] || 0;
                const t = segmentLength > 1e-9 ? Math.max(0, Math.min(1, remain / segmentLength)) : 0;
                const position = d3.geoInterpolate(route.coordinates[leg], route.coordinates[leg + 1])(t);
                if (!this.isFrontHemisphere(position[0], position[1])) return;
                const point = proj(position);
                if (!point) return;
                const [red, green, blue] = style.rgb;
                const glow = ctx.createRadialGradient(point[0], point[1], 0.3, point[0], point[1], 7.2);
                glow.addColorStop(0, 'rgba(239, 246, 255, 0.98)');
                glow.addColorStop(0.38, `rgba(${red}, ${green}, ${blue}, 0.82)`);
                glow.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
                ctx.fillStyle = glow;
                ctx.beginPath();
                ctx.arc(point[0], point[1], 7.2, 0, Math.PI * 2);
                ctx.fill();
                ctx.beginPath();
                ctx.arc(point[0], point[1], 1.8, 0, Math.PI * 2);
                ctx.fillStyle = '#eff6ff';
                ctx.shadowColor = style.dot;
                ctx.shadowBlur = 5;
                ctx.fill();
                ctx.shadowBlur = 0;
                ctx.strokeStyle = style.dot;
                ctx.lineWidth = 0.75;
                ctx.stroke();
            });
            ctx.restore();
        },

        drawAirports(ctx, proj, theme, now) {
            this.screenAirportCache = [];
            const airports = AppState.getUsedAirports();
            const visible = [];
            for (const airport of airports) {
                if (!this.isFrontHemisphere(airport.lon, airport.lat)) continue;
                const pt = proj([airport.lon, airport.lat]);
                if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
                if (pt[0] < -40 || pt[0] > this.width + 40 || pt[1] < -40 || pt[1] > this.height + 40) continue;
                visible.push({ airport, x: pt[0], y: pt[1] });
            }
            const pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
            for (const item of visible) {
                const isSelected = AppState.selectedAirportId === item.airport.id;
                const isBase = (AppState.baseAirportIds || []).includes(item.airport.id);
                const mainColor = isBase ? '#34d399' : '#38bdf8';
                const haloRadius = (isSelected ? 16 : (isBase ? 12 : 11)) + pulse * 2.5;
                ctx.save();

                const glow = ctx.createRadialGradient(item.x, item.y, 0.8, item.x, item.y, haloRadius);
                glow.addColorStop(0, isBase ? 'rgba(52, 211, 153, 0.88)' : 'rgba(56, 189, 248, 0.9)');
                glow.addColorStop(0.45, isBase ? 'rgba(52, 211, 153, 0.32)' : 'rgba(56, 189, 248, 0.36)');
                glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ctx.fillStyle = glow;
                ctx.beginPath(); ctx.arc(item.x, item.y, haloRadius, 0, Math.PI * 2); ctx.fill();

                if (isSelected || isBase) {
                    ctx.beginPath();
                    ctx.arc(item.x, item.y, isSelected ? 9.5 + pulse * 2.5 : 7.5 + pulse, 0, Math.PI * 2);
                    ctx.strokeStyle = mainColor;
                    ctx.lineWidth = isSelected ? 1.8 : 1.2;
                    ctx.stroke();
                }

                ctx.beginPath();
                ctx.arc(item.x, item.y, isSelected ? 4.8 : (isBase ? 4.2 : 3.8), 0, Math.PI * 2);
                ctx.fillStyle = isBase ? '#d1fae5' : '#eff6ff';
                ctx.fill();
                ctx.strokeStyle = mainColor;
                ctx.lineWidth = 1.4;
                ctx.stroke();
                ctx.restore();
                this.screenAirportCache.push(item);
            }
            const candidates = visible.map(item => ({ ...item, label: item.airport.iata || item.airport.city || item.airport.name }));
            candidates.sort((a, b) => (a.airport.id === AppState.selectedAirportId ? -1 : 0) - (b.airport.id === AppState.selectedAirportId ? -1 : 0));
            const occupied = [];
            ctx.font = '700 10px Inter, "Noto Sans SC", sans-serif'; ctx.textBaseline = 'middle';
            for (const item of candidates) {
                const text = item.label;
                const w = ctx.measureText(text).width + 12;
                const x = item.x + 8, y = item.y - 9, h = 18;
                if (occupied.some(b => x < b.x + b.w + 3 && x + w + 3 > b.x && y < b.y + b.h + 2 && y + h + 2 > b.y)) continue;
                occupied.push({ x, y, w, h });
                ctx.save();
                ctx.fillStyle = 'rgba(3, 17, 31, .84)';
                if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, h, 5); ctx.fill(); }
                else { ctx.fillRect(x, y, w, h); }
                ctx.fillStyle = '#dbeafe'; ctx.fillText(text, x + 6, y + h / 2);
                ctx.restore();
            }
        },

        drawTransportHead(ctx, x, y, transportKey, theme, angle = 0, accentColor = null) {
            const mode = TRANSPORT_MODES[transportKey];
            if (!mode || !mode.key) {
                ctx.fillStyle = theme.arcPlane;
                ctx.beginPath();
                ctx.arc(x, y, 2.8, 0, Math.PI * 2);
                ctx.fill();
                return;
            }
            const dx = Math.cos(angle);
            const dy = Math.sin(angle);
            const strokeOutline = theme.isLight ? 'rgba(15,23,42,0.82)' : 'rgba(2,6,23,0.9)';
            const primaryFill = accentColor || (theme.isLight ? '#1e293b' : '#fef3c7');
            const detailFill = theme.isLight ? '#f8fafc' : '#0f172a';
            const glowColor = accentColor || theme.cityVisitedGlow || '#fbbf24';

            ctx.save();
            ctx.translate(x, y);

            // 柔和底层光晕，确保亮暗主题和海陆底图下都清晰醒目
            const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 12);
            halo.addColorStop(0, theme.isLight ? 'rgba(255,255,255,0.85)' : 'rgba(251,191,36,0.32)');
            halo.addColorStop(1, 'rgba(251,191,36,0)');
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(0, 0, 12, 0, Math.PI * 2);
            ctx.fill();

            if (mode.key === 'plane') {
                // 俯视航机剪影：机头默认朝 +X，360° 贴合真实航向
                ctx.rotate(angle);
                ctx.shadowColor = glowColor;
                ctx.shadowBlur = 7;
                ctx.fillStyle = primaryFill;
                ctx.strokeStyle = strokeOutline;
                ctx.lineWidth = 1.05;
                ctx.lineJoin = 'round';
                ctx.beginPath();
                ctx.moveTo(9.2, 0);
                ctx.quadraticCurveTo(6.2, -1.3, 2.6, -1.35);
                ctx.lineTo(-1.8, -8.8);
                ctx.lineTo(-3.9, -8.8);
                ctx.lineTo(-1.7, -1.35);
                ctx.lineTo(-5.8, -1.1);
                ctx.lineTo(-8.2, -3.7);
                ctx.lineTo(-9.4, -3.7);
                ctx.lineTo(-7.9, 0);
                ctx.lineTo(-9.4, 3.7);
                ctx.lineTo(-8.2, 3.7);
                ctx.lineTo(-5.8, 1.1);
                ctx.lineTo(-1.7, 1.35);
                ctx.lineTo(-3.9, 8.8);
                ctx.lineTo(-1.8, 8.8);
                ctx.lineTo(2.6, 1.35);
                ctx.quadraticCurveTo(6.2, 1.3, 9.2, 0);
                ctx.closePath();
                ctx.fill();
                ctx.shadowBlur = 0;
                ctx.stroke();
            } else {
                // 侧视交通工具（高铁/汽车/轮船/徒步）：向左行进时水平镜像并保持车顶/船舱朝上，车头/船首始终朝向行进前方
                if (dx < 0) {
                    ctx.scale(-1, 1);
                    ctx.rotate(Math.atan2(-dy, Math.abs(dx)));
                } else {
                    ctx.rotate(Math.atan2(dy, dx));
                }
                ctx.shadowColor = glowColor;
                ctx.shadowBlur = 6;
                ctx.lineJoin = 'round';
                ctx.lineCap = 'round';

                if (mode.key === 'train') {
                    // 高铁动车侧影：流线型车头朝 +X
                    ctx.fillStyle = theme.isLight ? '#f8fafc' : '#f1f5f9';
                    ctx.strokeStyle = strokeOutline;
                    ctx.lineWidth = 1.1;
                    ctx.beginPath();
                    ctx.moveTo(-8.2, 3.0);
                    ctx.lineTo(-8.2, -2.6);
                    ctx.quadraticCurveTo(-8.2, -3.5, -7.2, -3.5);
                    ctx.lineTo(2.6, -3.5);
                    ctx.quadraticCurveTo(6.5, -3.4, 9.2, 1.2);
                    ctx.quadraticCurveTo(9.5, 2.7, 7.8, 3.0);
                    ctx.closePath();
                    ctx.fill();
                    ctx.shadowBlur = 0;
                    ctx.stroke();
                    // 车窗与流线腰线
                    ctx.fillStyle = '#0284c7';
                    ctx.fillRect(-7.1, -1.6, 9.6, 1.6);
                    ctx.beginPath();
                    ctx.moveTo(3.4, -2.2);
                    ctx.lineTo(6.6, 0.3);
                    ctx.lineTo(3.4, 0.3);
                    ctx.closePath();
                    ctx.fill();
                    ctx.strokeStyle = '#38bdf8';
                    ctx.lineWidth = 1.0;
                    ctx.beginPath();
                    ctx.moveTo(-7.5, 1.3);
                    ctx.lineTo(7.4, 1.3);
                    ctx.stroke();
                } else if (mode.key === 'car') {
                    // 公路座驾侧影：车头朝 +X
                    ctx.fillStyle = accentColor || '#fbbf24';
                    ctx.strokeStyle = strokeOutline;
                    ctx.lineWidth = 1.05;
                    ctx.beginPath();
                    ctx.moveTo(-7.4, 2.4);
                    ctx.lineTo(-7.4, -0.4);
                    ctx.lineTo(-4.6, -0.7);
                    ctx.lineTo(-2.5, -3.5);
                    ctx.lineTo(2.4, -3.5);
                    ctx.lineTo(4.9, -0.6);
                    ctx.quadraticCurveTo(7.6, -0.3, 7.8, 1.4);
                    ctx.lineTo(7.8, 2.4);
                    ctx.closePath();
                    ctx.fill();
                    ctx.shadowBlur = 0;
                    ctx.stroke();
                    // 车窗
                    ctx.fillStyle = detailFill;
                    ctx.beginPath();
                    ctx.moveTo(-3.6, -0.9);
                    ctx.lineTo(-2.1, -2.7);
                    ctx.lineTo(2.0, -2.7);
                    ctx.lineTo(3.9, -0.9);
                    ctx.closePath();
                    ctx.fill();
                    // 车轮
                    ctx.fillStyle = '#0f172a';
                    ctx.strokeStyle = '#e2e8f0';
                    ctx.lineWidth = 0.8;
                    for (const wx of [-4.1, 4.1]) {
                        ctx.beginPath();
                        ctx.arc(wx, 2.6, 1.75, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.stroke();
                    }
                } else if (mode.key === 'ship') {
                    // 邮轮/轮渡侧影：锐利船首朝 +X
                    ctx.fillStyle = theme.isLight ? '#f8fafc' : '#e2e8f0';
                    ctx.strokeStyle = strokeOutline;
                    ctx.lineWidth = 1.0;
                    // 上层船舱
                    ctx.beginPath();
                    ctx.moveTo(-5.8, 0.2);
                    ctx.lineTo(-5.2, -3.0);
                    ctx.lineTo(1.8, -3.0);
                    ctx.lineTo(4.2, 0.2);
                    ctx.closePath();
                    ctx.fill();
                    ctx.shadowBlur = 0;
                    ctx.stroke();
                    // 烟囱
                    ctx.fillStyle = '#f59e0b';
                    ctx.fillRect(-3.8, -4.6, 1.8, 1.6);
                    // 船体
                    ctx.fillStyle = '#0284c7';
                    ctx.beginPath();
                    ctx.moveTo(-7.2, 0.1);
                    ctx.lineTo(8.4, -0.6);
                    ctx.lineTo(6.1, 3.2);
                    ctx.lineTo(-6.2, 3.2);
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();
                } else if (mode.key === 'walk') {
                    // 徒步/背包客剪影：面向 +X 大步前行
                    ctx.shadowBlur = 0;
                    ctx.strokeStyle = primaryFill;
                    ctx.fillStyle = primaryFill;
                    // 背包
                    ctx.fillRect(-3.6, -2.6, 2.2, 3.8);
                    // 头部
                    ctx.beginPath();
                    ctx.arc(0.8, -4.8, 1.75, 0, Math.PI * 2);
                    ctx.fill();
                    // 躯干与摆臂、迈步双腿
                    ctx.lineWidth = 2.0;
                    ctx.beginPath();
                    ctx.moveTo(0.4, -2.9);
                    ctx.lineTo(-0.5, 1.2);
                    ctx.moveTo(-0.5, 1.2);
                    ctx.lineTo(3.3, 5.2);
                    ctx.moveTo(-0.5, 1.2);
                    ctx.lineTo(-3.5, 5.0);
                    ctx.moveTo(0.2, -2.0);
                    ctx.lineTo(3.4, -0.3);
                    ctx.stroke();
                }
            }
            ctx.restore();
        },

        computeScreenHeadingAngle(proj, coordinates, out, fallbackHead) {
            const headPt = proj(fallbackHead);
            if (!headPt) return 0;
            for (let i = out.length - 2; i >= 0; i--) {
                const pt = proj(out[i]);
                if (!pt) continue;
                const dx = headPt[0] - pt[0];
                const dy = headPt[1] - pt[1];
                if (dx * dx + dy * dy > 1.2) return Math.atan2(dy, dx);
            }
            if (Array.isArray(coordinates) && coordinates.length >= 2) {
                const aPt = proj(coordinates[0]), bPt = proj(coordinates[1]);
                if (aPt && bPt) {
                    const dx = bPt[0] - aPt[0], dy = bPt[1] - aPt[1];
                    if (dx * dx + dy * dy > 0.25) return Math.atan2(dy, dx);
                }
            }
            return 0;
        },

        drawTimeMachinePath(ctx, proj, path, theme, now) {
            const route = this.timeMachinePath;
            if (!route) return;
            const frameNow = route.pausedAt || now;
            const elapsed = Math.max(0, frameNow - route.startTime);
            const progress = Math.max(0, Math.min(1, elapsed / route.duration));
            let coordinates = Array.isArray(route.coordinates) && route.coordinates.length >= 2 ? route.coordinates : null;
            if (!coordinates) {
                const points = Array.isArray(route.points) && route.points.length >= 2 ? route.points : [route.from, route.to];
                coordinates = [];
                for (let leg = 0; leg < points.length - 1; leg++) {
                    const a = [points[leg].lon, points[leg].lat], b = [points[leg + 1].lon, points[leg + 1].lat];
                    const interp = d3.geoInterpolate(a,b);
                    for (let i = leg === 0 ? 0 : 1; i <= 48; i++) coordinates.push(interp(i/48));
                }
            }
            const cumulative = [0]; let totalLength = 0; const lengths = [];
            for (let i=0;i<coordinates.length-1;i++) { const d=d3.geoDistance(coordinates[i],coordinates[i+1]); lengths.push(d); totalLength+=d; cumulative.push(totalLength); }
            if (totalLength <= 1e-9) return;
            const targetLength = progress * totalLength;
            const out = [coordinates[0]]; let head = coordinates[0];
            for (let i=0;i<lengths.length;i++) {
                if (targetLength >= cumulative[i+1]) { out.push(coordinates[i+1]); head=coordinates[i+1]; continue; }
                const len=lengths[i];
                const t=len>1e-9 ? Math.max(0,Math.min(1,(targetLength-cumulative[i])/len)) : 0;
                if (t>0) { head=d3.geoInterpolate(coordinates[i],coordinates[i+1])(t); out.push(head); }
                break;
            }
            if (out.length >= 2) {
                ctx.save(); ctx.beginPath(); path({ type:'LineString', coordinates:out });
                if (route.kind === 'airport') {
                    const style = this.getAirportRouteVisualStyle(route.directionType || 'away', 1);
                    ctx.strokeStyle = style.color; ctx.lineWidth = 2.1; ctx.shadowColor = style.glow; ctx.shadowBlur = 7;
                } else {
                    const tMode = TRANSPORT_MODES[route.transport || ''];
                    if (tMode && tMode.key) ctx.setLineDash(tMode.dash);
                    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2.7; ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 13;
                }
                ctx.lineCap = 'round'; ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur = 0;
                if (this.isFrontHemisphere(head[0],head[1])) {
                    const pt = proj(head);
                    if (pt) {
                        const headingAngle = this.computeScreenHeadingAngle(proj, coordinates, out, head);
                        if (route.kind === 'airport') {
                            const style = this.getAirportRouteVisualStyle(route.directionType || 'away', 1);
                            this.drawTransportHead(ctx, pt[0], pt[1], 'plane', theme, headingAngle, style.dot || '#eff6ff');
                        } else if (route.transport && TRANSPORT_MODES[route.transport]?.key) {
                            this.drawTransportHead(ctx, pt[0], pt[1], route.transport, theme, headingAngle);
                        } else {
                            ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(pt[0], pt[1], 3.3, 0, Math.PI * 2); ctx.fill();
                        }
                    }
                }
                ctx.restore();
            }
        },

        findAirportAt(x, y, radius = 18) {
            let best = null, bestDist = radius * radius;
            for (let i = this.screenAirportCache.length - 1; i >= 0; i--) {
                const item = this.screenAirportCache[i];
                const d2 = (x - item.x) ** 2 + (y - item.y) ** 2;
                if (d2 <= bestDist) { bestDist = d2; best = item.airport; }
            }
            return best;
        },

        getArcPairs() {
            const routeSignature = Array.isArray(AppState.routePlan)
                ? `${AppState.routePlan.join(',')}|${(AppState.routeTransports || []).join(',')}`
                : `auto|${AppState._flightDataVersion}`;
            const signature = `${AppState.arcMode}|${AppState.cityTripFilter || 'all'}|${AppState.homeCityId}|${routeSignature}`;
            if (this._arcPairsCache && this._arcPairsCacheSignature === signature) return this._arcPairsCache;
            const visitedCities = AppState.getMapVisitedCities();
            const pairs = [];

            if (AppState.arcMode === 'hub') {
                const home = AppState.getCityById(AppState.homeCityId) || visitedCities[0];
                if (!home) return [];
                for (const c of visitedCities) {
                    if (c.id !== home.id) {
                        const latestTransport = AppState.getVisitRecords(c.id).at(-1)?.transport || '';
                        pairs.push([home, c, latestTransport]);
                    }
                }
            } else if (AppState.arcMode === 'chrono') {
                for (const seg of AppState.getRouteSegments()) {
                    pairs.push([seg.from, seg.to, seg.transport || '']);
                }
            }
            this._arcPairsCache = pairs;
            this._arcPairsCacheSignature = signature;
            return pairs;
        },

        drawFlightArcs(ctx, proj, path, theme) {
            const pairs = this.getArcPairs();
            if (!pairs.length) return;

            ctx.save();
            ctx.lineCap = 'round';
            for (let i = 0; i < pairs.length; i++) {
                const [a, b] = pairs[i];
                const line = {
                    type: 'LineString',
                    coordinates: [[a.lon, a.lat], [b.lon, b.lat]]
                };

                ctx.beginPath();
                path(line);
                ctx.strokeStyle = theme.arcColor;
                ctx.lineWidth = 1.3;
                ctx.setLineDash([4, 4]);
                ctx.stroke();
                ctx.setLineDash([]);

                const interp = d3.geoInterpolate([a.lon, a.lat], [b.lon, b.lat]);
                const t = (this.arcPhase + (i * 0.17)) % 1;
                const pos = interp(t);
                if (this.isFrontHemisphere(pos[0], pos[1])) {
                    const pt = proj(pos);
                    if (pt) {
                        ctx.fillStyle = theme.arcPlane;
                        ctx.beginPath();
                        ctx.arc(pt[0], pt[1], 2.4, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }
            ctx.restore();
        },

        drawCities(ctx, proj, theme, now) {
            const allCities = AppState.getAllCities();
            const tripCityIds = AppState.cityTripFilter === 'all' ? null : new Set([AppState.homeCityId, ...AppState.getFilteredVisitEvents().map(e => e.city.id)]);
            const unvisitedHubs = [];
            const wishlistCities = [];
            const visitedCities = [];
            this.screenCityCache = [];

            for (let i = 0; i < allCities.length; i++) {
                const city = allCities[i];
                if (tripCityIds && !tripCityIds.has(city.id)) continue;
                if (!AppState.isCityVisibleOnMap(city)) continue;
                if (!this.isFrontHemisphere(city.lon, city.lat)) continue;

                const pt = proj([city.lon, city.lat]);
                if (!pt || isNaN(pt[0]) || isNaN(pt[1])) continue;
                if (pt[0] < -30 || pt[0] > this.width + 30 || pt[1] < -30 || pt[1] > this.height + 30) continue;

                const entry = { city, x: pt[0], y: pt[1] };
                if (AppState.visited[city.id] || AppState.homeCityId === city.id) {
                    visitedCities.push(entry);
                } else if (AppState.wishlist[city.id]) {
                    wishlistCities.push(entry);
                } else {
                    unvisitedHubs.push(entry);
                }
            }

            const pulse = 0.5 + 0.5 * Math.sin(now * 0.004);

            for (const item of unvisitedHubs) {
                const isSelected = AppState.selectedCityId === item.city.id;
                const isHovered = AppState.hoveredCityId === item.city.id;
                const r = isSelected || isHovered ? 4.4 : 2.6;

                ctx.beginPath();
                ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
                ctx.fillStyle = isSelected || isHovered ? '#38bdf8' : theme.cityUnvisited;
                ctx.fill();

                if (isSelected) {
                    ctx.beginPath();
                    ctx.arc(item.x, item.y, 9 + pulse * 3, 0, Math.PI * 2);
                    ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                }
                this.screenCityCache.push(item);
            }

            for (const item of wishlistCities) {
                const isSelected = AppState.selectedCityId === item.city.id;
                const isHovered = AppState.hoveredCityId === item.city.id;
                const r = isSelected || isHovered ? 4.8 : 3.4;

                const glow = ctx.createRadialGradient(item.x, item.y, 1, item.x, item.y, 11);
                glow.addColorStop(0, 'rgba(244, 114, 182, 0.65)');
                glow.addColorStop(1, 'rgba(244, 114, 182, 0)');
                ctx.fillStyle = glow;
                ctx.beginPath();
                ctx.arc(item.x, item.y, 11, 0, Math.PI * 2);
                ctx.fill();

                ctx.beginPath();
                ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
                ctx.fillStyle = theme.cityWishlist;
                ctx.fill();
                this.screenCityCache.push(item);
            }

            const subsolar = AppState.solarTerminator ? this.getCachedSubsolar() : null;
            for (const item of visitedCities) {
                const isHome = AppState.homeCityId === item.city.id;
                const isVisited = Boolean(AppState.visited[item.city.id]);
                const isSelected = AppState.selectedCityId === item.city.id;
                const isHovered = AppState.hoveredCityId === item.city.id;
                const visitCount = isVisited ? AppState.getVisitRecords(item.city.id).length : 1;
                const freqBoost = Math.min(4.5, Math.max(0, visitCount - 1) * 1.35);
                const inNight = subsolar && !theme.isLight ? GeoUtils.isNightAt(item.city.lon, item.city.lat, subsolar) : false;
                const mainColor = isHome ? theme.cityHome : theme.cityVisitedGlow;
                const haloR = (isSelected || isHovered ? 16 : 11) + freqBoost + (inNight ? 3.2 : 0) + pulse * 3;

                const glow = ctx.createRadialGradient(item.x, item.y, 0.8, item.x, item.y, haloR);
                glow.addColorStop(0, mainColor);
                glow.addColorStop(0.45, isHome ? 'rgba(52, 211, 153, 0.36)' : (inNight ? 'rgba(251, 191, 36, 0.56)' : 'rgba(251, 191, 36, 0.35)'));
                glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ctx.fillStyle = glow;
                ctx.beginPath();
                ctx.arc(item.x, item.y, haloR, 0, Math.PI * 2);
                ctx.fill();

                if (isSelected || isHome) {
                    ctx.beginPath();
                    ctx.arc(item.x, item.y, isSelected ? 9.5 + pulse * 2.5 : 7.5, 0, Math.PI * 2);
                    ctx.strokeStyle = mainColor;
                    ctx.lineWidth = isSelected ? 1.8 : 1.15;
                    ctx.stroke();
                }

                ctx.beginPath();
                ctx.arc(item.x, item.y, isSelected || isHovered ? 4.8 : (isVisited ? 3.8 : 3.3), 0, Math.PI * 2);
                ctx.fillStyle = isVisited ? theme.cityVisitedCore : mainColor;
                ctx.fill();
                ctx.strokeStyle = mainColor;
                ctx.lineWidth = 1.4;
                ctx.stroke();

                this.screenCityCache.push(item);
            }

            const labelCandidates = [];
            const pushCandidate = (item, priority) => labelCandidates.push({ ...item, priority });

            for (const item of visitedCities) {
                let p = 50;
                if (item.city.id === AppState.selectedCityId) p = 100;
                else if (item.city.id === AppState.hoveredCityId) p = 95;
                else if (item.city.id === AppState.homeCityId) p = 85;
                else if (item.city.hub) p = 65;
                pushCandidate(item, p);
            }
            for (const item of wishlistCities) {
                if (item.city.id === AppState.selectedCityId || item.city.id === AppState.hoveredCityId || this.scaleFactor >= 1.8) {
                    pushCandidate(item, item.city.id === AppState.selectedCityId ? 100 : 40);
                }
            }
            for (const item of unvisitedHubs) {
                if (item.city.id === AppState.selectedCityId) {
                    pushCandidate(item, 100);
                } else if (item.city.id === AppState.hoveredCityId) {
                    pushCandidate(item, 95);
                } else if (item.city.custom) {
                    pushCandidate(item, 62);
                }
            }

            labelCandidates.sort((a, b) => b.priority - a.priority);
            const occupiedBoxes = [];
            ctx.font = '600 11px "Inter", "Noto Sans SC", sans-serif';
            ctx.textBaseline = 'middle';

            for (const item of labelCandidates) {
                const text = item.city.name;
                const tw = ctx.measureText(text).width;
                const padX = 6;
                const boxW = tw + padX * 2;
                const boxH = 20;
                const bx = item.x + 8;
                const by = item.y - boxH / 2;

                let overlaps = false;
                if (item.priority < 95) {
                    for (const ob of occupiedBoxes) {
                        if (bx < ob.x + ob.w + 4 && bx + boxW + 4 > ob.x && by < ob.y + ob.h + 3 && by + boxH + 3 > ob.y) {
                            overlaps = true;
                            break;
                        }
                    }
                }
                if (overlaps) continue;
                occupiedBoxes.push({ x: bx, y: by, w: boxW, h: boxH });

                ctx.save();
                ctx.fillStyle = theme.labelBg;
                ctx.strokeStyle = theme.labelBorder;
                ctx.lineWidth = 1;
                this.roundRect(ctx, bx, by, boxW, boxH, 7);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = theme.labelText;
                ctx.fillText(text, bx + padX, item.y + 0.5);
                ctx.restore();
            }
        },

        roundRect(ctx, x, y, w, h, r) {
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.lineTo(x + w - r, y);
            ctx.quadraticCurveTo(x + w, y, x + w, y + r);
            ctx.lineTo(x + w, y + h - r);
            ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
            ctx.lineTo(x + r, y + h);
            ctx.quadraticCurveTo(x, y + h, x, y + h - r);
            ctx.lineTo(x, y + r);
            ctx.quadraticCurveTo(x, y, x + r, y);
            ctx.closePath();
        }
    };
