const UI = {
        confirmCallback: null,
        clockTimer: null,
        autoCustomIsoValue: '',
        _modalReturnStack: [],
        MODAL_LAYER_ORDER: [
            'exportModal', 'routeModal', 'airportRouteModal', 'provinceAtlasModal',
            'achievementsModal', 'photoGalleryModal',
            'passportModal', 'wrappedModal', 'flightChartsModal', 'boardingPassWalletModal',
            'aviationGalleryModal', 'aircraftAtlasModal', 'reunionAircraftModal',
            'tripTimelineModal', 'activityHeatmapModal', 'themeCollectionsModal',
            'allFlightsFullscreenModal', 'tripManagerModal', 'tripPlannerBudgetModal',
            'travelPhotobookModal', 'customCityModal', 'flightModal', 'customAirportModal',
            'boardingPassModal', 'duplicateFlightsModal', 'passportStampDetailModal',
            'themeStampDetailModal', 'customCollectionModal', 'customColItemModal', 'tripEditModal',
            'mapLaunchPickerModal',
            'globalSearchModal',
            'photoLightboxModal', 'confirmModal'
        ],

        isModalVisible(modalId) {
            const el = modalId ? document.getElementById(modalId) : null;
            return Boolean(el && !el.classList.contains('hidden'));
        },

        pushSubModalReturn(childId, parentId, hideParent = true) {
            if (!childId || !parentId || childId === parentId) return;
            if (!this.isModalVisible(parentId)) return;
            if (hideParent) {
                document.getElementById(parentId)?.classList.add('hidden');
            }
            this._modalReturnStack = (this._modalReturnStack || []).filter(x => x.child !== childId);
            this._modalReturnStack.push({ child: childId, hiddenParent: hideParent ? parentId : '' });
        },

        getTopmostOpenModalId() {
            // 优先匹配返回栈中最靠后的当前可见弹窗（确保同 z-index 弹窗嵌套时先关最顶层）
            const stack = this._modalReturnStack || [];
            for (let i = stack.length - 1; i >= 0; i--) {
                if (this.isModalVisible(stack[i].child)) {
                    // 但若有更高 z-index 层级（如 confirmModal / photoLightboxModal / globalSearchModal / z-50）正开启，则以更高 z-index 为准
                    const childRank = this.MODAL_LAYER_ORDER.indexOf(stack[i].child);
                    let higherVisible = '';
                    for (let j = this.MODAL_LAYER_ORDER.length - 1; j > childRank; j--) {
                        if (this.isModalVisible(this.MODAL_LAYER_ORDER[j])) {
                            higherVisible = this.MODAL_LAYER_ORDER[j];
                            break;
                        }
                    }
                    return higherVisible || stack[i].child;
                }
            }
            for (let i = this.MODAL_LAYER_ORDER.length - 1; i >= 0; i--) {
                if (this.isModalVisible(this.MODAL_LAYER_ORDER[i])) return this.MODAL_LAYER_ORDER[i];
            }
            return '';
        },

        closeModalById(modalId) {
            if (!modalId) return;
            const el = document.getElementById(modalId);
            if (!el) return;
            el.classList.add('hidden');

            // 弹窗专属收尾状态清理
            if (modalId === 'flightModal') {
                AppState.editingFlightId = null;
                this._editingFlightAttachments = { boardingPassPhotoId: '', flightLogPhotoId: '', aircraftPhotoId: '' };
                AppState.pruneOrphanPhotos();
            } else if (modalId === 'customCityModal') {
                AppState.pendingCoords = null;
            } else if (modalId === 'customAirportModal') {
                AppState.pendingCoords = null;
                AppState.editingAirportId = null;
                if (AppState.addCityMode) this.setAddCityMode(false);
            } else if (modalId === 'confirmModal') {
                this.confirmCallback = null;
            } else if (modalId === 'photoLightboxModal') {
                const lbImg = document.getElementById('lightboxImg');
                if (lbImg) {
                    lbImg.onload = null;
                    lbImg.onerror = null;
                    lbImg.removeAttribute('src');
                }
                this._lightboxState = { items: [], index: 0, zoom: 1, cityId: null, currentSrc: '', currentCaption: '', reqToken: 0 };
            }

            // 弹出当前二级/三级页面的来源记录，若之前隐藏了一级父页面则自动恢复展示
            const stack = this._modalReturnStack || [];
            let restoreId = '';
            for (let i = stack.length - 1; i >= 0; i--) {
                if (stack[i].child === modalId) {
                    restoreId = stack[i].hiddenParent || '';
                    stack.splice(i, 1);
                    break;
                }
            }
            if (restoreId) {
                const parentEl = document.getElementById(restoreId);
                if (parentEl) {
                    parentEl.classList.remove('hidden');
                    if (restoreId === 'allFlightsFullscreenModal' && this.renderAllFlightsFullscreenList) this.renderAllFlightsFullscreenList();
                    else if (restoreId === 'aviationGalleryModal' && this.renderAviationGallery) this.renderAviationGallery();
                    else if (restoreId === 'tripManagerModal' && this.renderTripManagerModal) this.renderTripManagerModal();
                    else if (restoreId === 'boardingPassModal' && this.renderBoardingPassCanvas) this.renderBoardingPassCanvas();
                    else if (restoreId === 'boardingPassWalletModal' && this.renderBoardingPassWallet) this.renderBoardingPassWallet();
                    else if (restoreId === 'achievementsModal' && this.renderAchievementsModal) this.renderAchievementsModal();
                }
            }
            if (typeof MapEngine !== 'undefined' && MapEngine.wake) MapEngine.wake();
        },

        clearModalReturnStack(hideOpenModals = false) {
            this._modalReturnStack = [];
            if (hideOpenModals) {
                for (const id of this.MODAL_LAYER_ORDER) {
                    document.getElementById(id)?.classList.add('hidden');
                }
                document.getElementById('headerCollectionsPopover')?.classList.add('hidden');
                document.getElementById('mobileMapToolsSheet')?.classList.add('hidden');
            }
            if (typeof MapEngine !== 'undefined' && MapEngine.wake) MapEngine.wake();
        },

        init() {
            this.bindElements();
            this.applyThemeVisuals();
            this.updateHeaderMeta();
            this.updateStats();
            this.updateToolbarStates();
            this.updateSaveIndicators();
            this.updateCountryFilterOptions();
            this.renderCityList();
            const posterCenterSelect = document.getElementById('posterCenterMode');
            if (posterCenterSelect) posterCenterSelect.value = AppState.mapCenterMode || 'pacific';
            if (AppState.dataMode === 'airport') {
                document.getElementById('citySidebarHeader').classList.add('hidden');
                document.getElementById('cityListContainer').classList.add('hidden');
                document.getElementById('citySidebarFooter').classList.add('hidden');
                document.getElementById('airportSidebarPanel').classList.remove('hidden');
                document.getElementById('airportSidebarPanel').classList.add('flex');
                document.getElementById('btnOpenRouteManager').classList.add('hidden');
                document.getElementById('btnRandomCity').classList.add('hidden');
                document.getElementById('btnTimeMachine').title = '按起飞日期与时间回放航班';
                document.getElementById('btnAddCityMode').title = '在地图上拾取坐标并添加机场';
            }
            const dbHint = document.getElementById('airportDbHint');
            if (dbHint) {
                dbHint.textContent = `内置精选 ${AIRPORT_DATABASE.length} 座民航机场（覆盖中国 34 省级行政区）；未收录机场可自行补充并随时编辑`;
            }
            this.renderAirportSidebar();

            if (window.innerWidth < 768) {
                document.getElementById('leftSidebar').classList.add('-translate-x-[120%]');
            }

            this.clockTimer = setInterval(() => {
                if (document.hidden) return;
                if (AppState.selectedCityId) {
                    const city = AppState.getCityById(AppState.selectedCityId);
                    if (city) {
                        const el = document.getElementById('detailLocalTime');
                        if (el) el.textContent = GeoUtils.formatLocalTime(GeoUtils.resolveCityTimezone(city));
                    }
                }
                if (AppState.selectedAirportId) {
                    const apt = AppState.getAirportById(AppState.selectedAirportId);
                    if (apt) {
                        const el = document.getElementById('airportDetailLocalTime');
                        if (el) el.textContent = GeoUtils.formatLocalTime(GeoUtils.estimateAirportTimezone(apt));
                    }
                }
            }, 30000);
        },

        updateHeaderMeta() {
            const sub = document.getElementById('headerSubtitle');
            if (sub) {
                sub.textContent = AppState.dataMode === 'airport'
                    ? `已记录 ${AppState.flights.length} 段航班 · ${AppState.getUsedAirports().length} 座机场`
                    : `收录全球 ${AppState.getAllCities().length} 个热门城市与极地景区`;
            }
        },

        updateCountryFilterOptions() {
            const select = document.getElementById('countryFilterSelect');
            if (!select) return;
            const previous = AppState.countryFilter || 'all';
            const countries = Array.from(new Set(
                AppState.getAllCities()
                    .filter(city => AppState.continentFilter === 'all' || city.continent === AppState.continentFilter)
                    .map(city => String(city.country || '').trim())
                    .filter(Boolean)
            )).sort((a, b) => a.localeCompare(b, 'zh-CN'));

            select.innerHTML = '';
            const allOption = document.createElement('option');
            allOption.value = 'all';
            allOption.textContent = '全部国家 / 地区';
            select.appendChild(allOption);
            for (const country of countries) {
                const option = document.createElement('option');
                option.value = country;
                option.textContent = country;
                select.appendChild(option);
            }

            if (previous !== 'all' && countries.includes(previous)) {
                AppState.countryFilter = previous;
            } else {
                AppState.countryFilter = 'all';
            }
            select.value = AppState.countryFilter;
        },

        syncContinentPills() {
            document.querySelectorAll('.continent-pill').forEach(btn => {
                const active = btn.dataset.continent === AppState.continentFilter;
                btn.className = active
                    ? 'continent-pill shrink-0 px-2.5 py-1 rounded-full bg-sky-400/25 text-sky-300 border border-sky-400/40 font-medium transition'
                    : 'continent-pill shrink-0 px-2.5 py-1 rounded-full glass-subtle hover:bg-white/10 transition';
            });
        },

        bindElements() {
            // 统一全局图片加载失败降级处理（照片墙、手账、航空影像、纪念册共用）
            document.addEventListener('error', (ev) => {
                const img = ev.target;
                if (!img || img.tagName !== 'IMG' || !img.dataset || !img.dataset.starpathPhoto) return;
                if (img.dataset.fallbackApplied === '1') return;
                img.dataset.fallbackApplied = '1';
                img.src = PhotoStore.MISSING_PLACEHOLDER;
                img.classList.add('opacity-85');
            }, true);

            // 照片墙单一事件委托（避免每次筛选重绘重复挂载大量监听器）
            document.getElementById('photoGalleryGrid')?.addEventListener('click', (e) => {
                const moreBtn = e.target.closest('#btnPhotoGalleryLoadMore');
                if (moreBtn) {
                    this._photoGalleryLimit = (this._photoGalleryLimit || 36) + 36;
                    this.renderPhotoGallery(true);
                    return;
                }
                const flyBtn = e.target.closest('[data-gallery-fly]');
                if (flyBtn) {
                    e.stopPropagation();
                    const cid = flyBtn.dataset.galleryFly;
                    this.closeModalById('photoGalleryModal');
                    if (AppState.dataMode !== 'city') this.toggleDataMode();
                    this.selectCity(cid, true);
                    return;
                }
                const zoomEl = e.target.closest('[data-gallery-zoom]');
                if (zoomEl) {
                    const idx = Number(zoomEl.dataset.galleryZoom) || 0;
                    const items = this._photoGalleryLightboxItems || [];
                    const item = items[idx];
                    if (item) this.openPhotoLightbox(item.src || item.thumbSrc, item.caption, item.meta, { items, index: idx, cityId: item.cityId, photoId: item.photoId });
                }
            });
            const statsPanel = document.getElementById('airportStatsPanel');
            const statsTarget = document.getElementById('airportStatsDrawerContent');
            if (statsPanel && statsTarget && statsPanel.parentElement !== statsTarget) statsTarget.appendChild(statsPanel);
            statsPanel?.classList.add('overflow-y-auto','custom-scroll','p-3');
            const leftSidebar = document.getElementById('leftSidebar');
            const toggleLeft = (show) => {
                const hidden = show === undefined ? !leftSidebar.classList.contains('-translate-x-[120%]') : !show;
                leftSidebar.classList.toggle('-translate-x-[120%]', hidden);
                document.getElementById('btnRevealLeftSidebar').classList.toggle('hidden', !hidden);
                return !hidden;
            };
            const toggleRight = (show) => {
                const statsDrawer = document.getElementById('airportStatsDrawer');
                const detailDrawer = document.getElementById('detailDrawer');
                const airportDetail = document.getElementById('airportDetailDrawer');
                if (AppState.dataMode === 'airport') {
                    if (airportDetail && !airportDetail.classList.contains('translate-x-[120%]')) airportDetail.classList.add('translate-x-[120%]');
                    const currentlyOpen = !statsDrawer.classList.contains('translate-x-[120%]');
                    const open = show === undefined ? !currentlyOpen : show;
                    statsDrawer.classList.toggle('translate-x-[120%]', !open);
                    document.getElementById('btnRevealRightSidebar').classList.toggle('hidden', open);
                } else {
                    const currentlyOpen = !detailDrawer.classList.contains('translate-x-[120%]');
                    const open = show === undefined ? !currentlyOpen : show;
                    detailDrawer.classList.toggle('translate-x-[120%]', !open);
                    document.getElementById('btnRevealRightSidebar').classList.toggle('hidden', open);
                }
            };
            this.toggleLeftSidebar = toggleLeft;
            this.toggleRightSidebar = toggleRight;
            document.getElementById('btnToggleSidebar').addEventListener('click', () => toggleLeft());
            document.getElementById('btnRevealLeftSidebar').addEventListener('click', () => toggleLeft(true));
            document.getElementById('btnCollapseLeftSidebarCity').addEventListener('click', () => toggleLeft(false));
            document.getElementById('btnCollapseLeftSidebarAirport').addEventListener('click', () => toggleLeft(false));
            document.getElementById('btnRevealRightSidebar').addEventListener('click', () => toggleRight(true));
            document.getElementById('btnCloseAirportStatsDrawer').addEventListener('click', () => toggleRight(false));
            if (window.innerWidth < 768) toggleLeft(false);

            // 搜索输入
            const searchInput = document.getElementById('citySearchInput');
            const clearBtn = document.getElementById('btnClearSearch');
            searchInput.addEventListener('input', () => {
                AppState.searchQuery = searchInput.value.trim();
                AppState.listLimit = 120;
                clearBtn.classList.toggle('hidden', !AppState.searchQuery);
                this.renderCityList();
            });
            clearBtn.addEventListener('click', () => {
                searchInput.value = '';
                AppState.searchQuery = '';
                clearBtn.classList.add('hidden');
                this.renderCityList();
                searchInput.focus();
            });

            // 状态 Tab 切换
            document.querySelectorAll('.status-tab').forEach(btn => {
                btn.addEventListener('click', () => {
                    AppState.statusFilter = btn.dataset.status;
                    AppState.listLimit = 120;
                    document.querySelectorAll('.status-tab').forEach(b => {
                        const active = b === btn;
                        b.className = active
                            ? 'status-tab py-1.5 rounded-lg bg-amber-400 text-slate-950 font-semibold transition'
                            : 'status-tab py-1.5 rounded-lg hover:bg-white/10 transition';
                    });
                    this.renderCityList();
                });
            });

            // 大洲胶囊筛选（含第七大洲南极洲）
            document.querySelectorAll('.continent-pill').forEach(btn => {
                btn.addEventListener('click', () => {
                    AppState.continentFilter = btn.dataset.continent;
                    AppState.countryFilter = 'all';
                    AppState.listLimit = 120;
                    this.syncContinentPills();
                    this.updateCountryFilterOptions();
                    this.renderCityList();
                });
            });
            document.getElementById('countryFilterSelect').addEventListener('change', (e) => {
                AppState.countryFilter = e.target.value || 'all';
                AppState.listLimit = 120;
                this.renderCityList();
            });
            document.getElementById('cityTripFilter').addEventListener('change', e => {
                AppState.cityTripFilter = e.target.value || 'all';
                AppState._mapVisitedCityCache = null; AppState._visitedIsoCache = null;
                AppState._visitedProvinceCache = null;
                MapEngine._arcPairsCache = null; MapEngine._arcPairsCacheSignature = '';
                this.updateStats(); this.renderCityList(); MapEngine.draw(performance.now());
            });

            // 中国 34 省级行政区点亮图鉴弹窗（城市与机场模式双入口）
            document.getElementById('provinceProgress').addEventListener('click', () => this.openProvinceAtlasModal());
            document.getElementById('airportProvinceProgress').addEventListener('click', () => this.openProvinceAtlasModal());
            document.getElementById('btnCloseProvinceAtlas').addEventListener('click', () => this.closeModalById('provinceAtlasModal'));
            document.getElementById('provinceAtlasModal').addEventListener('click', (e) => {
                if (e.target.id === 'provinceAtlasModal') this.closeModalById('provinceAtlasModal');
            });
            document.querySelectorAll('.province-filter-tab').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.provinceAtlasFilter = btn.dataset.filter || 'all';
                    document.querySelectorAll('.province-filter-tab').forEach(b => {
                        const active = b === btn;
                        b.className = active
                            ? 'province-filter-tab px-2.5 py-1 rounded-lg bg-emerald-400/20 text-emerald-200 border border-emerald-400/35 font-semibold'
                            : 'province-filter-tab px-2.5 py-1 rounded-lg glass-subtle hover:bg-white/10';
                    });
                    this.renderProvinceAtlasBody();
                });
            });
            document.getElementById('provinceAtlasBody').addEventListener('click', (e) => {
                const card = e.target.closest('[data-prov-code]');
                if (!card) return;
                const prov = ProvinceHelper.byCode.get(card.dataset.provCode);
                if (!prov) return;
                this.clearModalReturnStack(true);
                const cityId = card.dataset.targetCity;
                const aptId = card.dataset.targetAirport;
                if (AppState.dataMode === 'airport' && aptId) {
                    const apt = AppState.getAirportById(aptId);
                    if (apt) { MapEngine.flyTo(apt.lon, apt.lat, MapEngine.mode === '3d' ? 2.3 : 2.8); this.openAirportDetailDrawer(apt.id); return; }
                } else if (AppState.dataMode === 'city' && cityId) {
                    this.selectCity(cityId, true); return;
                }
                MapEngine.flyTo(prov.lon, prov.lat, MapEngine.mode === '3d' ? 2.1 : 2.6);
            });

            // 极值足迹与成就勋章馆弹窗
            document.getElementById('btnOpenAchievements').addEventListener('click', () => this.openAchievementsModal());
            document.getElementById('btnDockAchievements').addEventListener('click', () => this.openAchievementsModal());
            document.getElementById('btnCloseAchievements').addEventListener('click', () => this.closeModalById('achievementsModal'));
            document.getElementById('achievementsModal').addEventListener('click', (e) => {
                if (e.target.id === 'achievementsModal') this.closeModalById('achievementsModal');
            });

            // 拍立得大图灯箱（支持 100%~350% 无损放大、翻页、保存原图与直飞城市）
            document.getElementById('btnCloseLightbox').addEventListener('click', () => this.closeModalById('photoLightboxModal'));
            document.getElementById('photoLightboxModal').addEventListener('click', (e) => {
                if (e.target.id === 'photoLightboxModal') this.closeModalById('photoLightboxModal');
            });
            document.getElementById('btnLightboxZoomIn').addEventListener('click', () => this.adjustLightboxZoom(0.5));
            document.getElementById('btnLightboxZoomOut').addEventListener('click', () => this.adjustLightboxZoom(-0.5));
            document.getElementById('lightboxViewport').addEventListener('wheel', (e) => {
                if (e.ctrlKey || this._lightboxState.zoom > 1 || e.deltaY < 0) {
                    e.preventDefault();
                    this.adjustLightboxZoom(e.deltaY < 0 ? 0.25 : -0.25);
                }
            }, { passive: false });
            document.getElementById('btnLightboxPrev').addEventListener('click', () => this.stepLightbox(-1));
            document.getElementById('btnLightboxNext').addEventListener('click', () => this.stepLightbox(1));
            document.getElementById('btnLightboxFlyTo').addEventListener('click', () => {
                const cid = this._lightboxState.cityId;
                if (!cid) return;
                this.clearModalReturnStack(true);
                if (AppState.dataMode !== 'city') this.toggleDataMode();
                this.selectCity(cid, true);
            });
            document.getElementById('btnLightboxDownload').addEventListener('click', () => {
                const src = this._lightboxState.currentSrc;
                if (!src) return;
                const ext = src.startsWith('data:image/png') ? 'png' : (src.startsWith('data:image/webp') ? 'webp' : 'jpg');
                const a = document.createElement('a');
                a.href = src;
                a.download = `星迹拍立得_${(this._lightboxState.currentCaption || '旅途瞬间').replace(/[\\/:*?"<>|]/g, '_')}.${ext}`;
                a.click();
            });

            // 全球拍立得光影墙、心愿单行程沙盘、电子护照、年度报告、电子登机牌与飞行可视化图表
            ['btnOpenPhotoGallery', 'btnSidebarPhotoGallery', 'btnAchOpenGallery'].forEach(id => {
                document.getElementById(id)?.addEventListener('click', () => this.openPhotoGalleryModal());
            });
            document.getElementById('btnClosePhotoGallery').addEventListener('click', () => this.closeModalById('photoGalleryModal'));
            document.getElementById('photoGalleryModal').addEventListener('click', e => { if (e.target.id === 'photoGalleryModal') this.closeModalById('photoGalleryModal'); });
            ['gallerySearchInput'].forEach(id => document.getElementById(id).addEventListener('input', () => this.renderPhotoGallery()));
            document.getElementById('galleryContinentFilter').addEventListener('change', () => {
                this.refreshGalleryLocationFilters(true);
                this.renderPhotoGallery();
            });
            ['galleryCountryFilter', 'galleryYearFilter'].forEach(id => document.getElementById(id).addEventListener('change', () => this.renderPhotoGallery()));

            ['btnOpenPassport', 'btnAchOpenPassport', 'btnSidebarPassport'].forEach(id => {
                document.getElementById(id)?.addEventListener('click', () => this.openPassportModal());
            });
            document.getElementById('btnClosePassport').addEventListener('click', () => this.closeModalById('passportModal'));
            document.getElementById('passportModal').addEventListener('click', e => { if (e.target.id === 'passportModal') this.closeModalById('passportModal'); });
            document.getElementById('btnDownloadPassportPng').addEventListener('click', () => this.downloadPassportPng());
            document.querySelectorAll('.pp-cont-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this._passportContinent = btn.dataset.ppCont || 'all';
                    document.querySelectorAll('.pp-cont-btn').forEach(b => {
                        b.className = b === btn
                            ? 'pp-cont-btn px-2.5 py-1 rounded-lg bg-amber-400/20 text-amber-200 border border-amber-300/35 font-semibold'
                            : 'pp-cont-btn px-2.5 py-1 rounded-lg glass-subtle hover:bg-white/10';
                    });
                    this.renderPassportCanvas();
                });
            });

            ['btnOpenWrapped', 'btnAchOpenWrapped'].forEach(id => {
                document.getElementById(id)?.addEventListener('click', () => this.openWrappedModal());
            });
            document.getElementById('btnCloseWrapped').addEventListener('click', () => this.closeModalById('wrappedModal'));
            document.getElementById('wrappedModal').addEventListener('click', e => { if (e.target.id === 'wrappedModal') this.closeModalById('wrappedModal'); });
            document.getElementById('wrappedYearSelect').addEventListener('change', () => this.renderWrappedReport());
            document.getElementById('btnDownloadWrappedPoster').addEventListener('click', () => this.downloadWrappedPoster());

            document.getElementById('btnCloseBoardingPass').addEventListener('click', () => this.closeModalById('boardingPassModal'));
            document.getElementById('boardingPassModal').addEventListener('click', e => { if (e.target.id === 'boardingPassModal') this.closeModalById('boardingPassModal'); });
            document.getElementById('btnDownloadBoardingPass').addEventListener('click', () => this.downloadBoardingPassPng());
            ['bpPrivHidePassenger', 'bpPrivHideFlight', 'bpPrivHideDate', 'bpPrivHideSeatReg', 'bpPrivHideNotes'].forEach(id => {
                document.getElementById(id)?.addEventListener('change', () => this.renderBoardingPassCanvas());
            });
            ['pbPrivHideDate', 'pbPrivHideFlight', 'pbPrivHideNotes'].forEach(id => {
                document.getElementById(id)?.addEventListener('change', () => this.rebuildAndRenderPhotobook(true));
            });
            ['flightDate', 'flightTime', 'flightDuration'].forEach(id => {
                document.getElementById(id)?.addEventListener('input', () => this.updateFlightModalDistanceHint());
                document.getElementById(id)?.addEventListener('change', () => this.updateFlightModalDistanceHint());
            });
            document.getElementById('posterPrivacyMode')?.addEventListener('change', () => this.renderPosterCanvas());
            document.getElementById('bpPassengerName').addEventListener('input', (e) => {
                const val = String(e.target.value || '').trim().slice(0, 26);
                AppState.bpPassengerName = val || 'STARPATH TRAVELER';
                const walletNameInput = document.getElementById('walletPassengerNameInput');
                if (walletNameInput && walletNameInput.value !== e.target.value) walletNameInput.value = e.target.value;
                AppState.markDirty({ debounce: true });
                this._walletRenderCache.clear();
                this.renderBoardingPassCanvas();
            });
            document.querySelectorAll('.bp-style-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.setBoardingPassStyle(btn.dataset.bpStyle || 'airline', true);
                });
            });
            document.getElementById('btnBpTabUploaded').addEventListener('click', () => {
                this._boardingPassTab = 'uploaded';
                this.syncBoardingPassModalView();
            });
            document.getElementById('btnBpTabGenerated').addEventListener('click', () => {
                this._boardingPassTab = 'generated';
                this.syncBoardingPassModalView();
                this.renderBoardingPassCanvas();
            });
            document.getElementById('btnBpUploadReal').addEventListener('click', () => document.getElementById('bpDirectUploadInput').click());
            document.getElementById('bpDirectUploadInput').addEventListener('change', e => this.handleBpDirectUpload(e));
            document.getElementById('btnBpRemoveReal').addEventListener('click', () => this.removeBpUploadedImage());
            document.getElementById('btnBpViewFlightLog').addEventListener('click', () => {
                if (this._boardingPassFlightId) this.openFlightAttachmentLightbox(this._boardingPassFlightId, 'flightLogPhotoId');
            });
            document.getElementById('btnBpViewAircraftPhoto').addEventListener('click', () => {
                if (this._boardingPassFlightId) this.openFlightAttachmentLightbox(this._boardingPassFlightId, 'aircraftPhotoId');
            });
            document.getElementById('chkBpUploadedCoverFit').addEventListener('change', e => {
                this._bpUploadedCoverFit = Boolean(e.target.checked);
                this.syncBoardingPassModalView();
            });
            document.getElementById('bpUploadedFrameBox').addEventListener('click', () => {
                if (this._boardingPassFlightId) this.openFlightAttachmentLightbox(this._boardingPassFlightId, 'boardingPassPhotoId');
            });

            // 全部登机牌票夹陈列馆绑定
            ['btnOpenBoardingPassWallet', 'btnHeaderBoardingPassWallet', 'btnBpOpenWallet'].forEach(id => {
                document.getElementById(id)?.addEventListener('click', () => this.openBoardingPassWalletModal());
            });
            document.getElementById('btnCloseBoardingPassWallet').addEventListener('click', () => this.closeModalById('boardingPassWalletModal'));
            document.getElementById('boardingPassWalletModal').addEventListener('click', e => {
                if (e.target.id === 'boardingPassWalletModal') this.closeModalById('boardingPassWalletModal');
            });
            document.querySelectorAll('.wallet-src-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this._walletSourceMode = btn.dataset.walletSource || 'mixed';
                    this._walletFanPage = 0;
                    this.syncWalletToolbarButtons();
                    this.renderBoardingPassWallet();
                });
            });
            document.querySelectorAll('.wallet-layout-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this._walletLayoutMode = btn.dataset.walletLayout || 'grid';
                    this.syncWalletToolbarButtons();
                    this.renderBoardingPassWallet();
                });
            });
            document.getElementById('walletYearFilter').addEventListener('change', () => {
                this._walletFanPage = 0;
                this.renderBoardingPassWallet();
            });
            document.getElementById('btnExportWalletYearLongImg').addEventListener('click', () => {
                this.exportWalletYearLongImage();
            });
            document.querySelectorAll('.wallet-bp-style-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.setBoardingPassStyle(btn.dataset.walletBpStyle || 'airline', true);
                });
            });
            document.getElementById('walletPassengerNameInput')?.addEventListener('input', e => {
                const val = String(e.target.value || '').trim().slice(0, 26);
                AppState.bpPassengerName = val || 'STARPATH TRAVELER';
                const singleInput = document.getElementById('bpPassengerName');
                if (singleInput && singleInput.value !== e.target.value) singleInput.value = e.target.value;
                AppState.markDirty({ debounce: true });
                this._walletRenderCache.clear();
                this.renderBoardingPassWallet();
            });
            document.getElementById('btnWalletToAviationGallery')?.addEventListener('click', () => {
                this.pushSubModalReturn('aviationGalleryModal', 'boardingPassWalletModal', true);
                this.openAviationGalleryModal();
            });
            document.getElementById('walletFanPager').addEventListener('click', e => {
                const pBtn = e.target.closest('[data-fan-page]');
                if (!pBtn) return;
                this._walletFanPage = Number(pBtn.dataset.fanPage);
                this.renderBoardingPassWallet();
            });
            document.getElementById('walletShowcaseBody').addEventListener('mouseover', e => {
                const fanCard = e.target.closest('[data-fan-info]');
                if (!fanCard) return;
                const infoEl = document.getElementById('walletFanHoverInfo');
                if (infoEl) infoEl.textContent = `🎫 ${fanCard.dataset.fanInfo}（点击打开大图）`;
            });
            document.getElementById('walletShowcaseBody').addEventListener('click', e => {
                const card = e.target.closest('[data-wallet-flight]');
                if (!card) return;
                const fid = card.dataset.walletFlight;
                const tab = card.dataset.walletTab || null;
                this.openBoardingPassModal(fid, tab);
            });

            document.getElementById('btnRecordTimeMachine').addEventListener('click', () => this.toggleRecordTimeMachineVideo());
            document.getElementById('btnOpenFlightChartsModal').addEventListener('click', () => this.openFlightChartsModal());
            document.getElementById('btnCloseFlightCharts').addEventListener('click', () => this.closeModalById('flightChartsModal'));
            document.getElementById('flightChartsModal').addEventListener('click', e => { if (e.target.id === 'flightChartsModal') this.closeModalById('flightChartsModal'); });

            document.getElementById('btnBatchSyncFlightsToCities').addEventListener('click', () => this.batchSyncAllFlightsToCities());
            document.getElementById('btnCheckDuplicateFlights').addEventListener('click', () => this.openDuplicateFlightsModal());
            document.getElementById('btnCloseDuplicateFlights').addEventListener('click', () => this.closeModalById('duplicateFlightsModal'));
            document.getElementById('duplicateFlightsModal').addEventListener('click', e => { if (e.target.id === 'duplicateFlightsModal') this.closeModalById('duplicateFlightsModal'); });
            document.getElementById('btnCleanSelectedDuplicates').addEventListener('click', () => this.cleanSelectedDuplicateFlights());

            document.getElementById('airportFlightSearchInput').addEventListener('input', e => {
                AppState.airportSearchQuery = e.target.value.trim();
                this.renderAirportSidebar();
            });
            document.getElementById('airportFlightSort').addEventListener('change', e => {
                AppState.airportSortBy = e.target.value || 'date_desc';
                this.renderAirportSidebar();
            });
            document.getElementById('airportExtraFilter')?.addEventListener('change', e => {
                AppState.airportExtraFilter = e.target.value || 'all';
                this.renderAirportSidebar();
            });

            // 航空影像典藏馆、机型收集图鉴册、重逢老熟机档案、单次旅程游记时间轴与航司涂装色航线切换
            document.getElementById('btnOpenAviationGallery')?.addEventListener('click', () => this.openAviationGalleryModal());
            document.getElementById('btnCloseAviationGallery')?.addEventListener('click', () => this.closeModalById('aviationGalleryModal'));
            document.getElementById('aviationGalleryModal')?.addEventListener('click', e => {
                if (e.target.id === 'aviationGalleryModal') this.closeModalById('aviationGalleryModal');
            });
            document.querySelectorAll('.av-tab-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this._avGalleryTab = btn.dataset.avTab || 'all';
                    this.refreshAviationGalleryFilters();
                    this.renderAviationGallery();
                });
            });
            ['avGalleryYearFilter', 'avGalleryAirlineFilter', 'avGalleryModelFilter'].forEach(id => {
                document.getElementById(id)?.addEventListener('change', () => this.renderAviationGallery());
            });
            document.getElementById('avGalleryGrid')?.addEventListener('click', e => {
                const viewBox = e.target.closest('[data-av-idx]');
                if (viewBox) {
                    this.openAviationGalleryLightboxAt(Number(viewBox.dataset.avIdx) || 0);
                    return;
                }
                const reunionBtn = e.target.closest('[data-av-reunion]');
                if (reunionBtn) {
                    this.pushSubModalReturn('reunionAircraftModal', 'aviationGalleryModal', true);
                    this.openReunionAircraftModal(reunionBtn.dataset.avReunion);
                    return;
                }
                const editBtn = e.target.closest('[data-av-edit-flight]');
                if (editBtn) {
                    this.pushSubModalReturn('flightModal', 'aviationGalleryModal', true);
                    this.openFlightModal(editBtn.dataset.avEditFlight);
                }
            });

            ['btnOpenAircraftAtlas', 'btnStatsAircraftAtlas'].forEach(id => {
                document.getElementById(id)?.addEventListener('click', () => this.openAircraftAtlasModal());
            });
            document.getElementById('btnCloseAircraftAtlas')?.addEventListener('click', () => this.closeModalById('aircraftAtlasModal'));
            document.getElementById('aircraftAtlasModal')?.addEventListener('click', e => {
                if (e.target.id === 'aircraftAtlasModal') this.closeModalById('aircraftAtlasModal');
            });
            document.querySelectorAll('.ac-status-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this._aircraftAtlasStatus = btn.dataset.acStatus || 'all';
                    this.renderAircraftAtlas();
                });
            });
            document.querySelectorAll('.ac-maker-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this._aircraftAtlasMaker = btn.dataset.acMaker || 'all';
                    this.renderAircraftAtlas();
                });
            });
            document.getElementById('aircraftAtlasBody')?.addEventListener('click', e => {
                const photoBtn = e.target.closest('[data-ac-photo-flight]');
                if (photoBtn) {
                    this.openFlightAttachmentLightbox(photoBtn.dataset.acPhotoFlight, 'aircraftPhotoId');
                    return;
                }
                const filterBtn = e.target.closest('[data-ac-filter-query]');
                if (filterBtn) {
                    const q = filterBtn.dataset.acFilterQuery || '';
                    this.clearModalReturnStack(true);
                    if (AppState.dataMode !== 'airport') this.toggleDataMode();
                    AppState.airportSearchQuery = q;
                    AppState.airportExtraFilter = 'all';
                    const inp = document.getElementById('airportFlightSearchInput');
                    if (inp) inp.value = q;
                    this.renderAirportSidebar();
                    this.showToast(`已筛选「${q}」相关航段记录`, 'info');
                }
            });

            document.getElementById('btnOpenReunionModalFromStats')?.addEventListener('click', () => this.openReunionAircraftModal());
            document.getElementById('btnCloseReunionModal')?.addEventListener('click', () => this.closeModalById('reunionAircraftModal'));
            document.getElementById('reunionAircraftModal')?.addEventListener('click', e => {
                if (e.target.id === 'reunionAircraftModal') this.closeModalById('reunionAircraftModal');
            });
            document.querySelectorAll('.reunion-tab-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this._reunionModalTab = btn.dataset.reunionTab || 'reunion';
                    this.renderReunionAircraftModal();
                });
            });
            document.getElementById('reunionSearchInput')?.addEventListener('input', () => this.renderReunionAircraftModal());
            document.getElementById('reunionModalBody')?.addEventListener('click', e => {
                const planeBtn = e.target.closest('[data-reunion-plane-flight]');
                if (planeBtn) {
                    this.openFlightAttachmentLightbox(planeBtn.dataset.reunionPlaneFlight, 'aircraftPhotoId');
                    return;
                }
                const bpBtn = e.target.closest('[data-reunion-bp-flight]');
                if (bpBtn) {
                    this.pushSubModalReturn('boardingPassModal', 'reunionAircraftModal', true);
                    this.openBoardingPassModal(bpBtn.dataset.reunionBpFlight);
                }
            });
            document.getElementById('airportReunionStats')?.addEventListener('click', e => {
                const item = e.target.closest('[data-reunion-reg]');
                if (item) this.openReunionAircraftModal(item.dataset.reunionReg);
            });

            document.getElementById('btnToggleAirportRouteColor')?.addEventListener('click', () => this.toggleAirportRouteColorMode());

            const headerStatsScroll = document.getElementById('headerStatsScroll');
            const headerStatsViewport = document.getElementById('headerStatsViewport');
            const updateHeaderScrollEdges = () => {
                const remaining = headerStatsScroll.scrollWidth - headerStatsScroll.clientWidth;
                headerStatsViewport.toggleAttribute('data-scroll-left', headerStatsScroll.scrollLeft > 1);
                headerStatsViewport.toggleAttribute('data-scroll-right', remaining - headerStatsScroll.scrollLeft > 1);
                headerStatsScroll.tabIndex = remaining > 1 ? 0 : -1;
            };
            headerStatsScroll.addEventListener('scroll', updateHeaderScrollEdges, { passive: true });
            const headerStatsResize = new ResizeObserver(updateHeaderScrollEdges);
            headerStatsResize.observe(headerStatsScroll);
            headerStatsResize.observe(headerStatsScroll.firstElementChild);
            updateHeaderScrollEdges();

            // 顶栏「典藏探索馆」收纳下拉菜单 + 外部点击自动收起
            const colMenuBtn = document.getElementById('btnHeaderCollectionsMenu');
            const colPopover = document.getElementById('headerCollectionsPopover');
            const closeColPopover = () => {
                if (!colPopover) return;
                colPopover.classList.add('hidden');
                if (colMenuBtn) colMenuBtn.setAttribute('aria-expanded', 'false');
                const ch = document.getElementById('headerCollectionsChevron');
                if (ch) ch.style.transform = '';
            };
            if (colMenuBtn && colPopover) {
                colMenuBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const opening = colPopover.classList.contains('hidden');
                    colPopover.classList.toggle('hidden', !opening);
                    colMenuBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
                    const ch = document.getElementById('headerCollectionsChevron');
                    if (ch) ch.style.transform = opening ? 'rotate(180deg)' : '';
                });
                colPopover.addEventListener('click', (e) => {
                    if (e.target.closest('button')) {
                        closeColPopover();
                        this.clearModalReturnStack(true);
                    }
                }, { capture: true });
                document.addEventListener('click', (e) => {
                    if (!colPopover.classList.contains('hidden') && !colPopover.contains(e.target) && !colMenuBtn.contains(e.target)) {
                        closeColPopover();
                    }
                });
            }
            document.getElementById('btnHeaderAviationGallery')?.addEventListener('click', () => this.openAviationGalleryModal());
            document.getElementById('btnHeaderAircraftAtlas')?.addEventListener('click', () => this.openAircraftAtlasModal());
            document.getElementById('btnHeaderReunionAircraft')?.addEventListener('click', () => this.openReunionAircraftModal());
            document.getElementById('btnHeaderActivityHeatmap')?.addEventListener('click', () => this.openActivityHeatmapModal());
            document.getElementById('btnHeaderThemeCollections')?.addEventListener('click', () => this.openThemeCollectionsModal());
            ['btnHeaderTripManager', 'btnSidebarTripManager'].forEach(id => {
                document.getElementById(id)?.addEventListener('click', () => this.openTripManagerModal());
            });
            ['btnHeaderTripPlanner', 'btnSidebarTripPlanner'].forEach(id => {
                document.getElementById(id)?.addEventListener('click', () => this.openTripPlannerModal());
            });
            document.getElementById('btnHeaderPhotobook')?.addEventListener('click', () => this.openTravelPhotobookModal());
            document.getElementById('btnHeaderAllFlights')?.addEventListener('click', () => this.openAllFlightsFullscreenModal());

            // 手机端底部展开式地图控制面板 & 照片灯箱/票夹触屏滑动手势
            const mobileSheet = document.getElementById('mobileMapToolsSheet');
            document.getElementById('btnMobileMoreMapTools')?.addEventListener('click', (e) => {
                e.stopPropagation();
                const opening = mobileSheet?.classList.contains('hidden');
                if (opening && window.innerWidth < 640 && this.toggleLeftSidebar) {
                    this.toggleLeftSidebar(false);
                }
                mobileSheet?.classList.toggle('hidden');
            });
            document.getElementById('btnCloseMobileMapTools')?.addEventListener('click', () => mobileSheet?.classList.add('hidden'));
            mobileSheet?.addEventListener('click', (e) => {
                const proxy = e.target.closest('[data-mobile-proxy]');
                if (!proxy) return;
                const targetBtn = document.getElementById(proxy.dataset.mobileProxy);
                if (targetBtn) targetBtn.click();
                if (['btnOpenRouteManager', 'btnTimeMachine', 'btnAddCityMode', 'btnDockAchievements', 'btnOpenExport'].includes(proxy.dataset.mobileProxy)) {
                    mobileSheet.classList.add('hidden');
                }
            });
            document.addEventListener('click', (e) => {
                if (mobileSheet && !mobileSheet.classList.contains('hidden') && !mobileSheet.contains(e.target) && !e.target.closest('#btnMobileMoreMapTools')) {
                    mobileSheet.classList.add('hidden');
                }
            });

            // 拍立得大图灯箱：手机端单指左右滑动快速翻页
            const lbModal = document.getElementById('photoLightboxModal');
            if (lbModal) {
                let lbSx = 0, lbSy = 0;
                lbModal.addEventListener('touchstart', e => {
                    if (e.touches.length === 1) { lbSx = e.touches[0].clientX; lbSy = e.touches[0].clientY; }
                }, { passive: true });
                lbModal.addEventListener('touchend', e => {
                    if (!lbSx || !e.changedTouches.length) return;
                    if ((this._lightboxState?.zoom || 1) > 1.08) { lbSx = 0; return; }
                    const dx = e.changedTouches[0].clientX - lbSx;
                    const dy = e.changedTouches[0].clientY - lbSy;
                    lbSx = 0;
                    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.35) {
                        this.stepLightbox(dx < 0 ? 1 : -1);
                    }
                }, { passive: true });
            }

            // 登机牌票夹折扇舞台：手机端左右滑动切换折扇组
            const walletBody = document.getElementById('walletShowcaseBody');
            if (walletBody) {
                let wkSx = 0, wkSy = 0;
                walletBody.addEventListener('touchstart', e => {
                    if (e.touches.length === 1) { wkSx = e.touches[0].clientX; wkSy = e.touches[0].clientY; }
                }, { passive: true });
                walletBody.addEventListener('touchend', e => {
                    if (!wkSx || !e.changedTouches.length || this._walletLayoutMode !== 'fan') return;
                    const dx = e.changedTouches[0].clientX - wkSx;
                    const dy = e.changedTouches[0].clientY - wkSy;
                    wkSx = 0;
                    if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.4 && this._walletFanPage >= 0) {
                        const pageBtns = [...document.querySelectorAll('#walletFanPager [data-fan-page]')].map(b => Number(b.dataset.fanPage)).filter(n => n >= 0);
                        if (pageBtns.length > 1) {
                            const next = Math.max(0, Math.min(pageBtns.length - 1, this._walletFanPage + (dx < 0 ? 1 : -1)));
                            if (next !== this._walletFanPage) {
                                this._walletFanPage = next;
                                this.renderBoardingPassWallet();
                            }
                        }
                    }
                }, { passive: true });
            }

            // 全局快捷搜索中心 (Ctrl+K) 事件绑定
            ['btnOpenGlobalSearch', 'btnPopoverQuickSearch', 'btnMobileSearchQuick'].forEach(id => {
                document.getElementById(id)?.addEventListener('click', () => this.openGlobalSearchModal());
            });
            // 顶栏「探索导航」收纳菜单与全局搜索弹窗关闭绑定
            document.getElementById('btnCloseGlobalSearch')?.addEventListener('click', () => this.closeModalById('globalSearchModal'));
            document.getElementById('globalSearchModal')?.addEventListener('click', e => {
                if (e.target.id === 'globalSearchModal') this.closeModalById('globalSearchModal');
            });
            document.getElementById('globalSearchInput')?.addEventListener('input', () => {
                this._globalSearchActiveIdx = 0;
                if (this._globalSearchDebounceTimer) clearTimeout(this._globalSearchDebounceTimer);
                this._globalSearchDebounceTimer = setTimeout(() => {
                    this._globalSearchDebounceTimer = null;
                    this.renderGlobalSearchResults();
                }, 180);
            });
            document.getElementById('globalSearchRecentBar')?.addEventListener('click', (e) => {
                if (e.target.closest('#btnClearRecentSearches')) {
                    this.clearRecentSearches();
                    this.renderGlobalSearchRecentBar();
                    return;
                }
                const chip = e.target.closest('[data-recent-q]');
                if (!chip) return;
                const inp = document.getElementById('globalSearchInput');
                if (inp) {
                    inp.value = chip.dataset.recentQ || '';
                    inp.focus();
                    this._globalSearchActiveIdx = 0;
                    this.renderGlobalSearchResults();
                }
            });
            document.getElementById('globalSearchInput')?.addEventListener('keydown', e => {
                const items = this._globalSearchMatchedItems || [];
                if (!items.length) return;
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    this._globalSearchActiveIdx = (this._globalSearchActiveIdx + 1) % items.length;
                    this.syncGlobalSearchActiveRow();
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    this._globalSearchActiveIdx = (this._globalSearchActiveIdx - 1 + items.length) % items.length;
                    this.syncGlobalSearchActiveRow();
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    this.executeGlobalSearchItem(this._globalSearchActiveIdx);
                }
            });
            document.getElementById('globalSearchScopeTabs')?.addEventListener('click', e => {
                const btn = e.target.closest('[data-gsearch-scope]');
                if (!btn) return;
                this._globalSearchScope = btn.dataset.gsearchScope || 'all';
                this._globalSearchActiveIdx = 0;
                document.querySelectorAll('.gsearch-scope-btn').forEach(b => {
                    const active = b.dataset.gsearchScope === this._globalSearchScope;
                    b.className = active
                        ? 'gsearch-scope-btn shrink-0 px-2.5 py-1 rounded-full bg-sky-400 text-slate-950 font-bold'
                        : 'gsearch-scope-btn shrink-0 px-2.5 py-1 rounded-full glass-subtle text-slate-300 hover:bg-white/10';
                });
                this.renderGlobalSearchResults();
            });
            document.getElementById('globalSearchResultsList')?.addEventListener('click', e => {
                const row = e.target.closest('[data-gsearch-idx]');
                if (!row) return;
                this.executeGlobalSearchItem(Number(row.dataset.gsearchIdx) || 0);
            });

            // 左侧栏「筛选与快捷馆」与机场模式「工具」抽屉折叠切换
            document.getElementById('btnToggleCityMoreFilters')?.addEventListener('click', () => {
                const drawer = document.getElementById('cityMoreFiltersDrawer');
                const btn = document.getElementById('btnToggleCityMoreFilters');
                const ch = document.getElementById('cityMoreFiltersChevron');
                if (!drawer) return;
                const opening = drawer.classList.contains('hidden');
                drawer.classList.toggle('hidden', !opening);
                if (btn) btn.setAttribute('aria-expanded', opening ? 'true' : 'false');
                if (ch) ch.style.transform = opening ? 'rotate(180deg)' : '';
            });
            document.getElementById('btnToggleAirportTools')?.addEventListener('click', () => {
                const drawer = document.getElementById('airportSidebarToolsDrawer');
                const btn = document.getElementById('btnToggleAirportTools');
                const ch = document.getElementById('airportToolsChevron');
                if (!drawer) return;
                const opening = drawer.classList.contains('hidden');
                drawer.classList.toggle('hidden', !opening);
                if (btn) btn.setAttribute('aria-expanded', opening ? 'true' : 'false');
                if (ch) ch.style.transform = opening ? 'rotate(180deg)' : '';
            });

            // 航司涂装悬浮图例：单击聚焦单家航司 / 取消聚焦 / 折叠
            document.getElementById('airlineLegendItems')?.addEventListener('click', (e) => {
                const pill = e.target.closest('[data-legend-airline]');
                if (!pill) return;
                const name = pill.dataset.legendAirline || '';
                AppState.focusedAirlineName = (AppState.focusedAirlineName === name) ? '' : name;
                this.renderAirlineLegendCard();
                if (AppState.focusedAirlineName) {
                    this.showToast(`已聚焦「${AppState.focusedAirlineName}」专属航线网络（再次点击或点「显示全部航司」恢复）`, 'info');
                }
            });
            document.getElementById('btnClearAirlineFocus')?.addEventListener('click', () => {
                AppState.focusedAirlineName = '';
                this.renderAirlineLegendCard();
            });
            document.getElementById('btnToggleAirlineLegendCollapse')?.addEventListener('click', () => {
                this._airlineLegendCollapsed = !this._airlineLegendCollapsed;
                this.renderAirlineLegendCard();
            });

            // 城市手账 ↔ 民航航班双向联动点击
            document.getElementById('cityRelatedFlightsList')?.addEventListener('click', (e) => {
                const bpBtn = e.target.closest('[data-city-flight-bp]');
                if (bpBtn) { this.openBoardingPassModal(bpBtn.dataset.cityFlightBp); return; }
                const logBtn = e.target.closest('[data-city-flight-log]');
                if (logBtn) { this.openFlightAttachmentLightbox(logBtn.dataset.cityFlightLog, 'flightLogPhotoId'); return; }
                const planeBtn = e.target.closest('[data-city-flight-plane]');
                if (planeBtn) { this.openFlightAttachmentLightbox(planeBtn.dataset.cityFlightPlane, 'aircraftPhotoId'); return; }
            });
            document.getElementById('btnAirportJumpToCity')?.addEventListener('click', (e) => {
                const cityId = e.currentTarget.dataset.cityId;
                if (!cityId) return;
                if (AppState.dataMode !== 'city') this.toggleDataMode();
                this.selectCity(cityId, true);
            });

            // JSON 导入策略切换同步粘贴按钮文案
            document.getElementById('jsonImportModeSelect')?.addEventListener('change', (e) => {
                const applyBtn = document.getElementById('btnApplyImport');
                if (applyBtn) applyBtn.textContent = e.target.value === 'merge' ? '确认智能合并去重' : '确认导入并覆盖';
            });

            // 年度旅行活跃热力年历事件
            document.getElementById('btnCloseActivityHeatmap')?.addEventListener('click', () => this.closeModalById('activityHeatmapModal'));
            document.getElementById('activityHeatmapModal')?.addEventListener('click', e => {
                if (e.target.id === 'activityHeatmapModal') this.closeModalById('activityHeatmapModal');
            });
            document.getElementById('activityHeatmapYearSelect')?.addEventListener('change', () => this.renderActivityHeatmap());
            document.getElementById('activityHeatmapMatrixWrap')?.addEventListener('click', e => {
                const cell = e.target.closest('[data-hm-date]');
                if (!cell) return;
                this._heatmapSelectedDate = cell.dataset.hmDate;
                document.querySelectorAll('#activityHeatmapMatrixWrap .heatmap-cell.heatmap-selected').forEach(el => el.classList.remove('heatmap-selected'));
                cell.classList.add('heatmap-selected');
                this.renderActivityHeatmapDayDetail(cell.dataset.hmDate);
            });
            document.getElementById('activityHeatmapDayDetail')?.addEventListener('click', e => {
                const cBtn = e.target.closest('[data-hm-jump-city]');
                if (cBtn) {
                    this.clearModalReturnStack(true);
                    if (AppState.dataMode !== 'city') this.toggleDataMode();
                    this.selectCity(cBtn.dataset.hmJumpCity, true);
                    return;
                }
                const fBtn = e.target.closest('[data-hm-jump-flight]');
                if (fBtn) {
                    this.openBoardingPassModal(fBtn.dataset.hmJumpFlight);
                }
            });

            // 主题探索集邮册事件（全项目支持多次到访、最多 3 张集邮专属照片、默认展示首次日期、以及自定义主题收藏册）
            document.getElementById('btnCloseThemeCollections')?.addEventListener('click', () => this.closeModalById('themeCollectionsModal'));
            document.getElementById('themeCollectionsModal')?.addEventListener('click', e => {
                if (e.target.id === 'themeCollectionsModal') this.closeModalById('themeCollectionsModal');
            });
            document.getElementById('themeCollectionsTabs')?.addEventListener('click', e => {
                const tab = e.target.closest('[data-theme-col-key]');
                if (!tab) return;
                this._activeThemeColKey = tab.dataset.themeColKey;
                this.renderThemeCollections();
            });
            document.querySelectorAll('.theme-status-filter-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this._themeColStatusFilter = btn.dataset.themeStatusFilter || 'all';
                    this.renderThemeCollections();
                });
            });
            document.getElementById('themeCollectionsOverview')?.addEventListener('click', e => {
                if (e.target.closest('[data-action="add-custom-col-item"]')) {
                    this.openCustomColItemModal();
                } else if (e.target.closest('[data-action="delete-custom-col"]')) {
                    this.deleteActiveCustomCollection();
                }
            });
            document.getElementById('themeCollectionsGrid')?.addEventListener('click', e => {
                const card = e.target.closest('[data-stamp-key]');
                if (!card) return;
                this.openThemeStampDetailModal(card.dataset.stampKey);
            });
            document.getElementById('btnCloseStampDetail')?.addEventListener('click', () => this.closeModalById('themeStampDetailModal'));
            document.getElementById('themeStampDetailModal')?.addEventListener('click', e => {
                if (e.target.id === 'themeStampDetailModal') this.closeModalById('themeStampDetailModal');
            });
            document.getElementById('btnStampLocateMap')?.addEventListener('click', e => {
                const kind = e.currentTarget.dataset.locKind;
                const id = e.currentTarget.dataset.locId;
                if (!kind || !id) return;
                this.clearModalReturnStack(true);
                if (kind === 'airport') {
                    if (AppState.dataMode !== 'airport') this.toggleDataMode();
                    const apt = AppState.getAirportById(id);
                    if (apt) {
                        MapEngine.flyTo(apt.lon, apt.lat, MapEngine.mode === '3d' ? 2.3 : 2.8);
                        this.openAirportDetailDrawer(apt.id);
                    }
                } else {
                    if (AppState.dataMode !== 'city') this.toggleDataMode();
                    this.selectCity(id, true);
                }
            });
            document.getElementById('btnDeleteCustomStampItem')?.addEventListener('click', () => this.deleteCurrentCustomStampItem());
            document.getElementById('btnUploadStampPhotos')?.addEventListener('click', () => document.getElementById('stampPhotoFileInput')?.click());
            document.getElementById('stampPhotoFileInput')?.addEventListener('change', e => this.handleStampPhotoUpload(e));
            document.getElementById('btnSaveStampVisit')?.addEventListener('click', () => this.saveStampVisitRecord());
            document.getElementById('btnCancelStampVisitEdit')?.addEventListener('click', () => this.resetStampVisitForm());
            document.getElementById('stampDetailVisitsList')?.addEventListener('click', e => {
                const editBtn = e.target.closest('[data-stamp-visit-edit]');
                if (editBtn) { this.startEditStampVisit(editBtn.dataset.stampVisitEdit); return; }
                const delBtn = e.target.closest('[data-stamp-visit-del]');
                if (delBtn) { this.deleteStampVisitRecord(delBtn.dataset.stampVisitDel); return; }
                const imgBox = e.target.closest('[data-stamp-photo-idx]');
                if (imgBox) {
                    const idx = Number(imgBox.dataset.stampPhotoIdx) || 0;
                    const items = this._stampDetailLightboxPhotos || [];
                    const cur = items[idx];
                    if (cur) this.openPhotoLightbox(cur.src, cur.caption, cur.meta, { items, index: idx });
                }
            });
            document.getElementById('btnNewCustomCollection')?.addEventListener('click', () => this.openCustomCollectionModal());
            document.getElementById('btnCloseCustomCollectionModal')?.addEventListener('click', () => this.closeModalById('customCollectionModal'));
            document.getElementById('customCollectionModal')?.addEventListener('click', e => {
                if (e.target.id === 'customCollectionModal') this.closeModalById('customCollectionModal');
            });
            document.getElementById('btnSaveCustomCollection')?.addEventListener('click', () => this.saveCustomCollection());
            document.getElementById('btnCloseCustomColItemModal')?.addEventListener('click', () => this.closeModalById('customColItemModal'));
            document.getElementById('customColItemModal')?.addEventListener('click', e => {
                if (e.target.id === 'customColItemModal') this.closeModalById('customColItemModal');
            });
            document.getElementById('btnSaveCustomColItem')?.addEventListener('click', () => this.saveCustomColItem());
            document.getElementById('btnExportThemeCollectionsPng')?.addEventListener('click', () => this.exportThemeCollectionImage());
            document.getElementById('btnExportActivityHeatmapPng')?.addEventListener('click', () => this.exportActivityHeatmapImage());
            document.getElementById('btnExportAchievementsPng')?.addEventListener('click', () => this.exportAchievementsImage());
            document.getElementById('btnExportFlightChartsPng')?.addEventListener('click', () => this.exportFlightChartsImage());
            document.getElementById('btnExportAircraftAtlasPng')?.addEventListener('click', () => this.exportAircraftAtlasImage());

            // 航线模式：大屏全景倒序航班列表事件
            document.getElementById('btnOpenAllFlightsModal')?.addEventListener('click', () => this.openAllFlightsFullscreenModal());
            document.getElementById('btnCloseAllFlightsModal')?.addEventListener('click', () => this.closeModalById('allFlightsFullscreenModal'));
            document.getElementById('allFlightsFullscreenModal')?.addEventListener('click', e => {
                if (e.target.id === 'allFlightsFullscreenModal') this.closeModalById('allFlightsFullscreenModal');
            });
            document.getElementById('btnAllFlightsAddNew')?.addEventListener('click', () => {
                this.pushSubModalReturn('flightModal', 'allFlightsFullscreenModal', true);
                this.openFlightModal();
            });
            document.getElementById('allFlightsSearchInput')?.addEventListener('input', () => this.renderAllFlightsFullscreenList());
            ['allFlightsYearFilter', 'allFlightsAirlineFilter', 'allFlightsExtraFilter', 'allFlightsSortSelect'].forEach(id => {
                document.getElementById(id)?.addEventListener('change', () => this.renderAllFlightsFullscreenList());
            });
            document.getElementById('allFlightsTableBody')?.addEventListener('click', e => {
                const actBtn = e.target.closest('[data-fullflight-action]');
                if (!actBtn) return;
                const action = actBtn.dataset.fullflightAction;
                const fid = actBtn.dataset.flightId;
                if (action === 'bp') this.openBoardingPassModal(fid);
                else if (action === 'log') this.openFlightAttachmentLightbox(fid, 'flightLogPhotoId');
                else if (action === 'plane') this.openFlightAttachmentLightbox(fid, 'aircraftPhotoId');
                else if (action === 'edit') {
                    this.pushSubModalReturn('flightModal', 'allFlightsFullscreenModal', true);
                    this.openFlightModal(fid);
                } else if (action === 'return') {
                    this.pushSubModalReturn('flightModal', 'allFlightsFullscreenModal', true);
                    this.openReturnOrNextFlight(fid, 'return');
                } else if (action === 'next') {
                    this.pushSubModalReturn('flightModal', 'allFlightsFullscreenModal', true);
                    this.openReturnOrNextFlight(fid, 'nextleg');
                } else if (action === 'delete') this.deleteFlightRecord(fid);
                else if (action === 'reunion') {
                    this.pushSubModalReturn('reunionAircraftModal', 'allFlightsFullscreenModal', true);
                    this.openReunionAircraftModal(actBtn.dataset.reg || '');
                }
            });

            ['btnHeaderTripTimeline', 'btnSidebarTripTimeline', 'btnAirportTripTimeline'].forEach(id => {
                document.getElementById(id)?.addEventListener('click', () => this.openTripTimelineModal());
            });
            document.getElementById('btnCloseTripTimeline')?.addEventListener('click', () => this.closeModalById('tripTimelineModal'));
            document.getElementById('tripTimelineModal')?.addEventListener('click', e => {
                if (e.target.id === 'tripTimelineModal') this.closeModalById('tripTimelineModal');
            });
            document.getElementById('tripTimelinePresetSelect')?.addEventListener('change', () => this.handleTripTimelinePresetChange());
            ['tripTimelineStartDate', 'tripTimelineEndDate'].forEach(id => {
                document.getElementById(id)?.addEventListener('change', () => this.renderTripTimelinePreview());
            });
            document.getElementById('tripTimelineCustomTitle')?.addEventListener('input', () => this.renderTripTimelinePreview());
            document.getElementById('btnExportTripTimelinePng')?.addEventListener('click', () => this.exportTripTimelineLongImage());
            document.getElementById('tripTimelinePreviewBody')?.addEventListener('click', e => {
                const imgBox = e.target.closest('[data-tl-photo-idx]');
                if (imgBox) {
                    const idx = Number(imgBox.dataset.tlPhotoIdx) || 0;
                    const items = this._tripTimelinePhotos || [];
                    const cur = items[idx];
                    if (cur) this.openPhotoLightbox(cur.src, cur.caption, cur.meta, { items, index: idx });
                }
            });

            document.getElementById('btnClosePassportStampDetail')?.addEventListener('click', () => this.closeModalById('passportStampDetailModal'));
            document.getElementById('passportStampDetailModal')?.addEventListener('click', e => {
                if (e.target.id === 'passportStampDetailModal') this.closeModalById('passportStampDetailModal');
            });
            document.getElementById('passportStampIndexPills')?.addEventListener('click', e => {
                const pill = e.target.closest('[data-stamp-key]');
                if (pill) this.openPassportStampDetailByKey(pill.dataset.stampKey);
            });
            document.getElementById('ppDetailRecordsList')?.addEventListener('click', e => {
                const jumpBtn = e.target.closest('[data-pp-jump-city]');
                if (jumpBtn) {
                    const cId = jumpBtn.dataset.ppJumpCity;
                    const vIdx = Number(jumpBtn.dataset.ppVisitIdx) || 0;
                    this.clearModalReturnStack(true);
                    if (AppState.dataMode !== 'city') this.toggleDataMode();
                    AppState.activeJournalCityId = cId;
                    AppState.journalVisitIndex = vIdx;
                    this.selectCity(cId, true);
                }
            });
            const ppCanvas = document.getElementById('passportCanvas');
            if (ppCanvas) {
                ppCanvas.addEventListener('click', e => this.handlePassportCanvasClick(e));
                ppCanvas.addEventListener('mousemove', e => this.handlePassportCanvasHover(e));
            }

            document.getElementById('jsonExportModeSelect').addEventListener('change', () => this.updateJsonExportSizeHint());
            document.getElementById('btnDismissBackupReminder').addEventListener('click', () => {
                AppState.backupMeta.dismissedAtCount = AppState.backupMeta.editsSinceExport || 0;
                AppState.saveBackupMeta();
                this.updateSaveIndicators();
            });
            document.getElementById('tmPolaroidWrap').addEventListener('click', () => {
                const tm = AppState.timeMachine;
                if (tm.active && !tm.paused) this.togglePauseTimeMachine();
                const img = document.getElementById('tmPolaroidImg');
                if (img && img.src) {
                    this.openPhotoLightbox(img.src, img.dataset.caption || '', document.getElementById('tmCityName').textContent || '');
                }
            });

            // 右侧详情抽屉关闭与操作
            document.getElementById('btnCloseDetail').addEventListener('click', () => this.closeDetailDrawer());
            document.getElementById('btnToggleVisited').addEventListener('click', () => {
                if (AppState.selectedCityId) this.toggleCityVisited(AppState.selectedCityId);
            });
            document.getElementById('btnToggleWishlist').addEventListener('click', () => {
                if (AppState.selectedCityId) this.toggleCityWishlist(AppState.selectedCityId);
            });
            document.getElementById('btnSetHome').addEventListener('click', () => {
                if (!AppState.selectedCityId) return;
                const city = AppState.getCityById(AppState.selectedCityId);
                if (!city) return;
                AppState.homeCityId = city.id;
                AppState.markDirty();
                this.renderDetailDrawer(city);
                this.updateStats();
                this.renderCityList();
                this.showToast(`已将「${city.name}」设为出发大本营`, 'success');
            });
            document.getElementById('btnDeleteCustomCity').addEventListener('click', () => {
                const city = AppState.getCityById(AppState.selectedCityId);
                if (!city || !city.custom) return;
                this.openConfirm('删除自定义城市', `确定要删除自定义城市「${city.name}」吗？`, () => {
                    UndoManager.record(`删除自定义城市「${city.name}」`);
                    AppState.customCities = AppState.customCities.filter(c => c.id !== city.id);
                    if (Array.isArray(AppState.routePlan)) {
                        AppState.routePlan = AppState.routePlan.filter(id => id !== city.id);
                    }
                    delete AppState.visited[city.id];
                    delete AppState.wishlist[city.id];
                    if (AppState.homeCityId === city.id) AppState.homeCityId = 'cn_shanghai';
                    AppState.selectedCityId = null;
                    AppState.markDirty();
                    this.closeDetailDrawer();
                    this.updateHeaderMeta();
                    this.updateStats();
                    this.updateCountryFilterOptions();
                    this.renderCityList();
                    this.showToast(`已删除「${city.name}」`, 'info', { undo: true });
                });
            });

            // 多次到访记录的新增与删除
            document.getElementById('btnAddVisitRecord').addEventListener('click', () => this.addJournalVisitRecord());
            document.getElementById('btnDeleteVisitRecord').addEventListener('click', () => this.deleteJournalVisitRecord());

            // 拍立得照片上传
            document.getElementById('btnAddJournalPhoto').addEventListener('click', () => {
                document.getElementById('journalPhotoInput').click();
            });
            document.getElementById('journalPhotoInput').addEventListener('change', (e) => this.handleJournalPhotoUpload(e));

            // 手账表单输入时自动同步并启用 300ms 防抖落盘，避免每次按键阻塞主线程
            ['journalDate', 'journalDays', 'journalDayOrder', 'journalTripLabel', 'journalNotes'].forEach(id => {
                document.getElementById(id).addEventListener('input', () => {
                    this.syncJournalFormToState(true, true);
                });
            });
            document.getElementById('journalTransport').addEventListener('change', () => {
                this.syncJournalFormToState(true, false);
                MapEngine._arcPairsCache = null;
            });
            document.getElementById('journalIsEntry').addEventListener('change', () => {
                this.syncJournalFormToState(true, false);
            });
            document.getElementById('journalTripSelect')?.addEventListener('change', (e) => {
                const tid = e.target.value || '';
                const trip = (AppState.trips || []).find(t => t.id === tid);
                const lblEl = document.getElementById('journalTripLabel');
                if (trip && lblEl && !lblEl.value.trim()) lblEl.value = trip.title;
                this.syncJournalFormToState(true, false);
            });
            document.getElementById('flightTripSelect')?.addEventListener('change', (e) => {
                const tid = e.target.value || '';
                const trip = (AppState.trips || []).find(t => t.id === tid);
                const lblEl = document.getElementById('flightTripLabel');
                if (trip && lblEl && !lblEl.value.trim()) lblEl.value = trip.title;
            });

            // 完整旅行档案管理系统事件
            document.getElementById('btnCloseTripManager')?.addEventListener('click', () => this.closeModalById('tripManagerModal'));
            document.getElementById('tripManagerModal')?.addEventListener('click', e => {
                if (e.target.id === 'tripManagerModal') this.closeModalById('tripManagerModal');
            });
            document.getElementById('btnNewTripEntity')?.addEventListener('click', () => this.openTripEditModal());
            document.getElementById('btnAutoDiscoverTrips')?.addEventListener('click', () => this.autoDiscoverTripsFromData());
            document.querySelectorAll('.trip-mgr-status-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this._tripMgrStatusFilter = btn.dataset.tripMgrStatus || 'all';
                    this.renderTripManagerModal();
                });
            });
            document.getElementById('tripManagerCardsList')?.addEventListener('click', e => {
                const card = e.target.closest('[data-trip-card-id]');
                if (!card) return;
                this._selectedTripEntityId = card.dataset.tripCardId;
                this.renderTripManagerModal();
            });
            document.getElementById('tripManagerDetailPane')?.addEventListener('click', e => {
                const act = e.target.closest('[data-trip-detail-action]');
                if (!act) return;
                const action = act.dataset.tripDetailAction;
                const tid = act.dataset.tripId || this._selectedTripEntityId;
                if (action === 'edit') this.openTripEditModal(tid);
                else if (action === 'delete') this.deleteTripEntity(tid);
                else if (action === 'timeline') {
                    this.pushSubModalReturn('tripTimelineModal', 'tripManagerModal', true);
                    this.openTripTimelineModalForTrip(tid);
                } else if (action === 'photobook') {
                    this.pushSubModalReturn('travelPhotobookModal', 'tripManagerModal', true);
                    if (this.openTravelPhotobookModal) this.openTravelPhotobookModal(tid);
                } else if (action === 'planner') {
                    this.pushSubModalReturn('tripPlannerBudgetModal', 'tripManagerModal', true);
                    if (this.openTripPlannerModal) this.openTripPlannerModal(tid);
                } else if (action === 'add-daily-log') {
                    this.addTripDailyLog(tid);
                } else if (action === 'import-from-plan') {
                    this.importPlanItemsToTrip(tid);
                } else if (action === 'del-daily-log') {
                    this.deleteTripDailyLog(tid, act.dataset.logId);
                } else if (action === 'jump-city') {
                    this.clearModalReturnStack(true);
                    if (AppState.dataMode !== 'city') this.toggleDataMode();
                    this.selectCity(act.dataset.cityId, true);
                } else if (action === 'open-bp') {
                    this.openBoardingPassModal(act.dataset.flightId);
                }
            });
            document.getElementById('btnCloseTripEditModal')?.addEventListener('click', () => this.closeModalById('tripEditModal'));
            document.getElementById('tripEditModal')?.addEventListener('click', e => {
                if (e.target.id === 'tripEditModal') this.closeModalById('tripEditModal');
            });
            document.getElementById('btnSaveTripEntity')?.addEventListener('click', () => this.saveTripEntity());

            // 大屏旅行计划与预算管家事件
            document.getElementById('btnCloseTripPlanner')?.addEventListener('click', () => this.closeModalById('tripPlannerBudgetModal'));
            document.getElementById('tripPlannerBudgetModal')?.addEventListener('click', e => {
                if (e.target.id === 'tripPlannerBudgetModal') this.closeModalById('tripPlannerBudgetModal');
            });
            document.getElementById('plannerSelect')?.addEventListener('change', e => {
                this._activePlanId = e.target.value;
                this._editingPlanItemId = '';
                this.renderTripPlannerModal();
            });
            document.getElementById('btnNewTravelPlan')?.addEventListener('click', () => this.createNewTravelPlan());
            document.getElementById('btnDeleteTravelPlan')?.addEventListener('click', () => this.deleteActiveTravelPlan());
            document.getElementById('btnExportPlannerCsv')?.addEventListener('click', () => this.exportActivePlanCsv());
            document.getElementById('btnExportPlannerPng')?.addEventListener('click', () => this.exportActivePlanLongImage());
            ['plannerTitleInput', 'plannerCitiesInput', 'plannerStartInput', 'plannerEndInput', 'plannerTravelersInput', 'plannerCurrencySelect', 'plannerTotalBudgetInput'].forEach(id => {
                document.getElementById(id)?.addEventListener('change', () => this.syncActivePlanMeta());
            });
            document.getElementById('plannerTravelersInput')?.addEventListener('input', () => this.syncActivePlanMeta());
            ['btnPlannerViewTotal', 'btnPlannerViewPerPerson'].forEach(id => {
                document.getElementById(id)?.addEventListener('click', e => {
                    const plan = this.getActiveTravelPlan();
                    if (!plan) return;
                    plan.costViewMode = e.currentTarget.dataset.costView === 'perPerson' ? 'perPerson' : 'total';
                    AppState.markDirty({ debounce: true });
                    this.renderTripPlannerModal();
                });
            });
            document.getElementById('btnRefreshPlannerFx')?.addEventListener('click', () => CurrencyRateService.refreshRates(false));
            document.querySelectorAll('.planner-tab-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this._activePlannerTab = btn.dataset.plannerTab || 'schedule';
                    this.renderTripPlannerModal();
                });
            });
            document.getElementById('planItemCat')?.addEventListener('change', () => this.syncPlannerTransportFields());
            document.getElementById('btnTogglePlannerTopMeta')?.addEventListener('click', () => {
                const box = document.getElementById('plannerTopMetaCollapsible');
                const lbl = document.getElementById('plannerTopMetaBtnLabel');
                if (!box) return;
                const collapsed = box.classList.toggle('hidden');
                if (lbl) lbl.textContent = collapsed ? '展开概览' : '收起概览';
            });
            document.getElementById('btnTogglePlannerForm')?.addEventListener('click', () => {
                const box = document.getElementById('plannerRowFormFields');
                const btn = document.getElementById('btnTogglePlannerForm');
                if (!box) return;
                const collapsed = box.classList.toggle('hidden');
                if (btn) btn.textContent = collapsed ? '展开录入区' : '收起录入区';
            });
            document.getElementById('btnSavePlannerItem')?.addEventListener('click', () => this.savePlannerScheduleItem());
            document.getElementById('btnCancelPlannerRowEdit')?.addEventListener('click', () => this.resetPlannerRowForm());
            document.getElementById('plannerScheduleTableWrap')?.addEventListener('click', e => {
                const walkBtn = e.target.closest('[data-map-walk-from]');
                if (walkBtn) {
                    const from = String(walkBtn.dataset.mapWalkFrom || '').trim();
                    const to = String(walkBtn.dataset.mapWalkTo || '').trim();
                    if (!from || !to) {
                        this.showToast('请先填写前后两条行程的地点或交通起止站，再跳转步行导航', 'warning');
                        return;
                    }
                    this.openMapLaunchPicker({ mode: 'route', travelMode: 'walking', from, to });
                    return;
                }
                const routeBtn = e.target.closest('[data-map-route-from]');
                if (routeBtn) {
                    this.openMapLaunchPicker({
                        mode: 'route',
                        from: routeBtn.dataset.mapRouteFrom || '',
                        to: routeBtn.dataset.mapRouteTo || ''
                    });
                    return;
                }
                const placeBtn = e.target.closest('[data-map-place]');
                if (placeBtn) {
                    this.openMapLaunchPicker({
                        mode: 'place',
                        query: placeBtn.dataset.mapPlace || '',
                        label: placeBtn.dataset.mapLabel || placeBtn.dataset.mapPlace || ''
                    });
                    return;
                }
                const editBtn = e.target.closest('[data-plan-item-edit]');
                if (editBtn) { this.startEditPlannerItem(editBtn.dataset.planItemEdit); return; }
                const delBtn = e.target.closest('[data-plan-item-del]');
                if (delBtn) { this.deletePlannerItem(delBtn.dataset.planItemDel); return; }
                const statusBtn = e.target.closest('[data-plan-item-cycle-status]');
                if (statusBtn) { this.cyclePlannerItemStatus(statusBtn.dataset.planItemCycleStatus); }
            });
            document.getElementById('plannerScheduleTableWrap')?.addEventListener('input', e => {
                const inp = e.target.closest('[data-walk-pair]');
                if (!inp) return;
                const plan = this.getActiveTravelPlan();
                if (!plan) return;
                const pairKey = inp.dataset.walkPair;
                if (!pairKey) return;
                plan.walkConnectors = (plan.walkConnectors && typeof plan.walkConnectors === 'object') ? plan.walkConnectors : {};
                const raw = String(inp.value ?? '').trim();
                if (raw === '') {
                    delete plan.walkConnectors[pairKey];
                } else {
                    plan.walkConnectors[pairKey] = Math.max(0, Math.min(999, Math.round(Number(raw) || 0)));
                }
                AppState.markDirty({ debounce: true });
            });
            document.getElementById('btnCloseMapLaunchPicker')?.addEventListener('click', () => this.closeModalById('mapLaunchPickerModal'));
            document.getElementById('mapLaunchPickerModal')?.addEventListener('click', e => {
                if (e.target.id === 'mapLaunchPickerModal') this.closeModalById('mapLaunchPickerModal');
            });
            document.getElementById('btnAddPlannerTodo')?.addEventListener('click', () => this.addPlannerChecklistEntry('todos'));
            document.getElementById('btnAddPlannerDoc')?.addEventListener('click', () => this.addPlannerDocEntry());
            document.getElementById('btnAddPlannerPack')?.addEventListener('click', () => this.addPlannerChecklistEntry('packing'));
            document.querySelectorAll('[data-pack-tpl]').forEach(btn => {
                btn.addEventListener('click', () => this.applyPlannerPackingTemplate(btn.dataset.packTpl));
            });
            document.getElementById('plannerChecklistsPane')?.addEventListener('click', e => {
                const tog = e.target.closest('[data-chk-toggle]');
                if (tog) { this.togglePlannerChecklistItem(tog.dataset.chkList, tog.dataset.chkToggle); return; }
                const del = e.target.closest('[data-chk-del]');
                if (del) { this.deletePlannerChecklistItem(del.dataset.chkList, del.dataset.chkDel); }
            });

            // 电子旅行纪念册工坊事件
            document.getElementById('btnCloseTravelPhotobook')?.addEventListener('click', () => this.closeModalById('travelPhotobookModal'));
            document.getElementById('travelPhotobookModal')?.addEventListener('click', e => {
                if (e.target.id === 'travelPhotobookModal') this.closeModalById('travelPhotobookModal');
            });
            document.getElementById('photobookSourceSelect')?.addEventListener('change', () => this.handlePhotobookSourceChange());
            document.getElementById('pbCoverPhotoInput')?.addEventListener('change', e => this.handlePhotobookCoverUpload('coverPhotos', e));
            document.getElementById('pbBackPhotoInput')?.addEventListener('change', e => this.handlePhotobookCoverUpload('backPhotos', e));
            document.getElementById('pbCoverThumbList')?.addEventListener('click', e => {
                const btn = e.target.closest('[data-pb-cover-del]');
                if (btn) this.deletePhotobookCoverPhoto('coverPhotos', Number(btn.dataset.pbCoverDel));
            });
            document.getElementById('pbBackThumbList')?.addEventListener('click', e => {
                const btn = e.target.closest('[data-pb-cover-del]');
                if (btn) this.deletePhotobookCoverPhoto('backPhotos', Number(btn.dataset.pbCoverDel));
            });
            document.getElementById('photobookCustomTitleInput')?.addEventListener('input', () => {
                this._photobookCustomTitle = document.getElementById('photobookCustomTitleInput')?.value || '';
                this.rebuildAndRenderPhotobook(true);
            });
            ['photobookThemeSelect', 'photobookLayoutSelect'].forEach(id => {
                document.getElementById(id)?.addEventListener('change', () => this.renderPhotobookCurrentSpread());
            });
            document.getElementById('btnPhotobookPrev')?.addEventListener('click', () => this.stepPhotobookSpread(-1));
            document.getElementById('btnPhotobookNext')?.addEventListener('click', () => this.stepPhotobookSpread(1));
            document.getElementById('photobookChapterPills')?.addEventListener('click', e => {
                const pill = e.target.closest('[data-pb-spread-idx]');
                if (!pill) return;
                this._photobookSpreadIndex = Number(pill.dataset.pbSpreadIdx) || 0;
                this.renderPhotobookCurrentSpread();
            });
            document.getElementById('btnExportPhotobookPagePng')?.addEventListener('click', () => this.exportPhotobookCurrentPagePng());
            document.getElementById('btnExportPhotobookAllPng')?.addEventListener('click', () => this.exportPhotobookAllSpreadsPng());
            const pbStage = document.getElementById('photobookCanvasStage');
            if (pbStage) {
                let pbTouchX = 0, pbTouchY = 0;
                pbStage.addEventListener('touchstart', e => {
                    if (e.touches.length === 1) { pbTouchX = e.touches[0].clientX; pbTouchY = e.touches[0].clientY; }
                }, { passive: true });
                pbStage.addEventListener('touchend', e => {
                    if (!pbTouchX || !e.changedTouches.length) return;
                    const dx = e.changedTouches[0].clientX - pbTouchX;
                    const dy = e.changedTouches[0].clientY - pbTouchY;
                    pbTouchX = 0;
                    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                        this.stepPhotobookSpread(dx < 0 ? 1 : -1);
                    }
                }, { passive: true });
            }
            window.addEventListener('keydown', e => {
                const pbModal = document.getElementById('travelPhotobookModal');
                if (!pbModal || pbModal.classList.contains('hidden')) return;
                const inField = e.target && e.target.closest && e.target.closest('input, textarea, select');
                if (inField) return;
                if (e.key === 'ArrowLeft') { e.preventDefault(); this.stepPhotobookSpread(-1); }
                else if (e.key === 'ArrowRight') { e.preventDefault(); this.stepPhotobookSpread(1); }
            });

            // 三处显式「保存修改」按钮 + 页面卸载自动 flush + Ctrl+S / Ctrl+Z 快捷键
            document.getElementById('btnQuickSave').addEventListener('click', () => AppState.commitSave(false));
            document.getElementById('btnDockSave').addEventListener('click', () => AppState.commitSave(false));
            document.getElementById('btnSaveJournal').addEventListener('click', () => {
                if (AppState.selectedCityId && !AppState.visited[AppState.selectedCityId]) {
                    this.toggleCityVisited(AppState.selectedCityId, true);
                }
                AppState.commitSave(false);
            });
            window.addEventListener('pagehide', () => AppState.flushPendingStorage());
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'hidden') AppState.flushPendingStorage();
            });
            window.addEventListener('beforeunload', (e) => {
                AppState.flushPendingStorage();
                if (AppState.isDirty && !AppState.storageAvailable) {
                    e.preventDefault();
                    e.returnValue = '';
                    return '';
                }
            });
            window.addEventListener('keydown', (e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                    e.preventDefault();
                    if (this.openGlobalSearchModal) this.openGlobalSearchModal();
                } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                    e.preventDefault();
                    AppState.commitSave(false);
                } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
                    const inField = e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]');
                    if (!inField && UndoManager.stack.length > 0) {
                        e.preventDefault();
                        UndoManager.undoLatest();
                    }
                } else if (e.key === 'Escape') {
                    const colPop = document.getElementById('headerCollectionsPopover');
                    if (colPop && !colPop.classList.contains('hidden')) {
                        colPop.classList.add('hidden');
                        document.getElementById('btnHeaderCollectionsMenu')?.setAttribute('aria-expanded', 'false');
                        const ch = document.getElementById('headerCollectionsChevron');
                        if (ch) ch.style.transform = '';
                        return;
                    }
                    const mobSheet = document.getElementById('mobileMapToolsSheet');
                    if (mobSheet && !mobSheet.classList.contains('hidden')) {
                        mobSheet.classList.add('hidden');
                        return;
                    }
                    const topModalId = this.getTopmostOpenModalId();
                    if (topModalId) {
                        this.closeModalById(topModalId);
                        return;
                    }
                    if (AppState.addCityMode) this.setAddCityMode(false);
                    this.stopTimeMachine();
                }
            });

            // 底部悬浮工具栏按钮
            document.getElementById('btnToggleMode').addEventListener('click', () => MapEngine.toggleMode());
            document.getElementById('btnToggleCenter2D').addEventListener('click', () => MapEngine.toggleCenter2D());
            document.getElementById('btnToggleDataMode').addEventListener('click', () => this.toggleDataMode());
            document.getElementById('btnAddFlight').addEventListener('click', () => this.openFlightModal());
            document.getElementById('btnAddAirport').addEventListener('click', () => this.openCustomAirportModal());
            document.getElementById('btnOpenAirportRouteManager').addEventListener('click', () => this.openAirportRouteManager());
            document.getElementById('btnCloseAirportRouteModal').addEventListener('click', () => this.closeAirportRouteManager());
            document.getElementById('btnDoneAirportRouteModal').addEventListener('click', () => this.closeAirportRouteManager());
            document.getElementById('btnAirportRouteAutoDate').addEventListener('click', () => this.restoreAutomaticAirportRoute());
            document.getElementById('airportRoutePlanList').addEventListener('click', e => { const btn=e.target.closest('[data-flight-route-action]'); if(!btn) return; const i=Number(btn.dataset.index); if(btn.dataset.flightRouteAction==='up') this.moveAirportRouteFlight(i,-1); else if(btn.dataset.flightRouteAction==='down') this.moveAirportRouteFlight(i,1); });
            document.getElementById('airportRouteModal').addEventListener('click', e => { if(e.target.id==='airportRouteModal') this.closeAirportRouteManager(); });
            document.getElementById('btnCloseAirportDetail').addEventListener('click', () => this.closeAirportDetailDrawer());
            document.getElementById('btnToggleBaseAirport').addEventListener('click', () => this.toggleBaseAirport());
            document.getElementById('btnFlightFromAirport').addEventListener('click', () => {
                const airportId = AppState.selectedAirportId;
                if (!airportId) return;
                this.closeAirportDetailDrawer();
                this.openFlightModal(null, { fromAirportId: airportId });
            });
            document.getElementById('btnEditCustomAirport').addEventListener('click', () => {
                const apt = AppState.getAirportById(AppState.selectedAirportId);
                if (apt && apt.custom) this.openCustomAirportModal(apt.lon, apt.lat, apt.id);
            });
            document.getElementById('btnDeleteCustomAirport').addEventListener('click', () => {
                if (AppState.selectedAirportId) this.deleteCustomAirport(AppState.selectedAirportId);
            });
            document.getElementById('airportDetailFlights').addEventListener('click', e => {
                const reunionBtn = e.target.closest('[data-airport-flight-reunion]');
                if (reunionBtn) { this.openReunionAircraftModal(reunionBtn.dataset.airportFlightReunion); return; }
                const bpBtn = e.target.closest('[data-airport-flight-bp]');
                if (bpBtn) { this.openBoardingPassModal(bpBtn.dataset.airportFlightBp); return; }
                const logBtn = e.target.closest('[data-airport-flight-log]');
                if (logBtn) { this.openFlightAttachmentLightbox(logBtn.dataset.airportFlightLog, 'flightLogPhotoId'); return; }
                const planeBtn = e.target.closest('[data-airport-flight-plane]');
                if (planeBtn) { this.openFlightAttachmentLightbox(planeBtn.dataset.airportFlightPlane, 'aircraftPhotoId'); return; }
                const btn = e.target.closest('[data-airport-flight-edit]');
                if (btn) this.openFlightModal(btn.dataset.airportFlightEdit);
            });
            document.getElementById('airportStatsYear').addEventListener('change', e => {
                AppState.airportStatsYear = e.target.value || 'all';
                this.renderAirportSidebar(); this.updateStats();
            });
            document.getElementById('airportTripFilter').addEventListener('change', e => {
                AppState.tripFilter = e.target.value || 'all';
                AppState._filteredFlightsCache = null;
                this.renderAirportSidebar(); this.updateStats();
            });
            document.getElementById('btnExportFlightsCsv').addEventListener('click', () => this.exportFlightsCsv());
            document.getElementById('btnImportFlightsCsv').addEventListener('click', () => document.getElementById('flightCsvInput').click());
            document.getElementById('flightCsvInput').addEventListener('change', e => this.importFlightsCsv(e));

            // 航班录入弹窗与智能识别、返程/续飞、起降互换、机场自动匹配
            window.matchMedia('(min-width: 640px)').addEventListener('change', () => this.syncFlightDetailsDisclosure());
            document.getElementById('closeFlightModal').addEventListener('click', () => this.closeFlightModal());
            document.getElementById('cancelFlightBtn').addEventListener('click', () => this.closeFlightModal());
            document.getElementById('saveFlightBtn').addEventListener('click', () => this.saveFlightRecord('close'));
            document.getElementById('saveAndReturnFlightBtn').addEventListener('click', () => this.saveFlightRecord('return'));
            document.getElementById('saveAndNextLegBtn').addEventListener('click', () => this.saveFlightRecord('nextleg'));
            document.getElementById('btnSwapFlightAirports').addEventListener('click', () => {
                const fromSel = document.getElementById('flightFromAirport');
                const toSel = document.getElementById('flightToAirport');
                const a = fromSel.value, b = toSel.value;
                document.getElementById('flightFromAirportSearch').value = '';
                document.getElementById('flightToAirportSearch').value = '';
                this.refreshAirportSelects(b, a, document.getElementById('flightStopoverAirport').value);
            });
            document.getElementById('flightNumber').addEventListener('input', () => {
                this.applyFlightAirlineRecognition(false);
            });
            document.getElementById('flightDate').addEventListener('change', () => {
                this.applyFlightAirlineRecognition(true);
            });
            document.getElementById('flightAirline').addEventListener('input', (e) => {
                const val = e.target.value.trim();
                if (!val) {
                    this._airlineManuallyEdited = false;
                    this.applyFlightAirlineRecognition(false);
                } else if (val !== this._lastAutoAirline) {
                    this._airlineManuallyEdited = true;
                }
            });
            document.getElementById('flightAlliance').addEventListener('change', (e) => {
                const val = e.target.value;
                this._allianceManuallyEdited = Boolean(val) || this._lastAutoAlliance !== '';
            });

            document.getElementById('flightHasStopover').addEventListener('change', e => {
                document.getElementById('flightStopoverFields').classList.toggle('hidden', !e.target.checked);
                this.updateFlightModalDistanceHint();
            });
            ['flightFromAirport', 'flightToAirport', 'flightStopoverAirport'].forEach(id => {
                document.getElementById(id).addEventListener('change', () => this.updateFlightModalDistanceHint());
            });
            document.getElementById('btnFillEstimatedFlightMetrics').addEventListener('click', () => this.fillEstimatedFlightMetrics());
            [
                ['flightFromAirportSearch', 'from'],
                ['flightToAirportSearch', 'to'],
                ['flightStopoverAirportSearch', 'stopover']
            ].forEach(([id, role]) => {
                document.getElementById(id).addEventListener('input', () => {
                    this.refreshAirportSelects(
                        document.getElementById('flightFromAirport').value,
                        document.getElementById('flightToAirport').value,
                        document.getElementById('flightStopoverAirport').value,
                        role
                    );
                });
            });
            document.getElementById('flightAircraftSearch').addEventListener('input', () => this.refreshAircraftModelOptions(document.getElementById('flightAircraftModel').value));
            document.getElementById('flightAircraftModel').addEventListener('change', () => { document.getElementById('flightCustomAircraftModel').value = ''; });
            document.getElementById('flightCustomAircraftModel').addEventListener('input', () => { if (document.getElementById('flightCustomAircraftModel').value.trim()) document.getElementById('flightAircraftModel').value = ''; });
            document.getElementById('btnAddAircraftModel').addEventListener('click', () => this.addCustomAircraftModel());
            document.getElementById('customAircraftModelManageList').addEventListener('click', (e) => {
                const btn = e.target.closest('[data-aircraft-manage]');
                if (!btn) return;
                const modelName = btn.dataset.model;
                if (btn.dataset.aircraftManage === 'rename') this.renameCustomAircraftModel(modelName);
                else if (btn.dataset.aircraftManage === 'delete') this.deleteCustomAircraftModel(modelName);
            });
            document.getElementById('btnAircraftStatsFamily').addEventListener('click', () => { this.aircraftStatsMode = 'family'; this.renderAirportStats(); });
            document.getElementById('btnAircraftStatsDetail').addEventListener('click', () => { this.aircraftStatsMode = 'detail'; this.renderAirportStats(); });
            document.getElementById('flightModal').addEventListener('click', e => { if (e.target.id === 'flightModal') this.closeFlightModal(); });
            document.getElementById('flightAttachmentFileInput').addEventListener('change', e => this.handleFlightModalAttachmentFile(e));
            document.getElementById('flightModalAttachmentsGrid').addEventListener('click', e => {
                const upBtn = e.target.closest('[data-flight-att-upload]');
                if (upBtn) {
                    this._pendingAttachmentField = upBtn.dataset.flightAttUpload;
                    document.getElementById('flightAttachmentFileInput').click();
                    return;
                }
                const rmBtn = e.target.closest('[data-flight-att-remove]');
                if (rmBtn) {
                    const fKey = rmBtn.dataset.flightAttRemove;
                    if (fKey && this._editingFlightAttachments) {
                        this._editingFlightAttachments[fKey] = '';
                        this.renderFlightModalAttachments();
                    }
                    return;
                }
                const prevBox = e.target.closest('[data-flight-att-preview]');
                if (prevBox) {
                    const fKey = prevBox.dataset.flightAttPreview;
                    const pid = this._editingFlightAttachments?.[fKey] || '';
                    const url = pid ? PhotoStore.get(pid) : '';
                    if (url) this.openPhotoLightbox(url, '航班实拍影像预览', '保存航班后可随时在列表或登机牌馆查看');
                }
            });

            // 自定义机场弹窗及列表管理
            document.getElementById('closeCustomAirportModal').addEventListener('click', () => this.closeCustomAirportModal());
            document.getElementById('cancelCustomAirportBtn').addEventListener('click', () => this.closeCustomAirportModal());
            document.getElementById('saveCustomAirportBtn').addEventListener('click', () => this.saveCustomAirport());
            document.getElementById('customAirportModal').addEventListener('click', e => { if (e.target.id === 'customAirportModal') this.closeCustomAirportModal(); });
            document.getElementById('customAirportManageList').addEventListener('click', (e) => {
                const btn = e.target.closest('[data-custom-apt-action]');
                if (!btn) return;
                const aptId = btn.dataset.aptId;
                const apt = AppState.getAirportById(aptId);
                if (!apt) return;
                if (btn.dataset.customAptAction === 'edit') {
                    this.openCustomAirportModal(apt.lon, apt.lat, apt.id);
                } else if (btn.dataset.customAptAction === 'delete') {
                    this.deleteCustomAirport(apt.id);
                }
            });

            document.getElementById('airportFlightList').addEventListener('click', e => {
                const btn = e.target.closest('[data-flight-action]'); if (!btn) return;
                const action = btn.dataset.flightAction;
                const fId = btn.dataset.flightId;
                if (action === 'edit') this.openFlightModal(fId);
                else if (action === 'delete') this.deleteFlightRecord(fId);
                else if (action === 'return') this.openReturnOrNextFlight(fId, 'return');
                else if (action === 'nextleg') this.openReturnOrNextFlight(fId, 'nextleg');
                else if (action === 'boardingpass') this.openBoardingPassModal(fId);
                else if (action === 'viewlog') this.openFlightAttachmentLightbox(fId, 'flightLogPhotoId');
                else if (action === 'viewplane') this.openFlightAttachmentLightbox(fId, 'aircraftPhotoId');
                else if (action === 'reunion') this.openReunionAircraftModal(btn.dataset.reg || '');
            });

            document.getElementById('btnToggleRotate').addEventListener('click', () => {
                if (MapEngine.mode !== '3d') {
                    this.showToast('地球自转仅在 3D 模式下可用', 'info');
                    return;
                }
                MapEngine.autoRotate = !MapEngine.autoRotate;
                this.updateToolbarStates();
            });
            document.getElementById('btnToggleTerminator').addEventListener('click', () => {
                AppState.solarTerminator = !AppState.solarTerminator;
                this.updateToolbarStates();
                this.showToast(AppState.solarTerminator ? '已开启实时昼夜晨昏线与夜半球城市灯火' : '已关闭实时晨昏线', 'info');
            });
            document.getElementById('btnToggleArcs').addEventListener('click', () => {
                if (AppState.dataMode === 'airport') {
                    if (!AppState.airportArcsVisible) {
                        AppState.airportArcsVisible = true;
                        AppState.airportArcColorMode = 'heat';
                        this.showToast('已显示航线：热力流光模式', 'info');
                    } else if (AppState.airportArcColorMode !== 'airline') {
                        AppState.airportArcColorMode = 'airline';
                        this.showToast('🎨 已切换航线为「航司涂装品牌色」模式', 'info');
                    } else {
                        AppState.airportArcsVisible = false;
                        this.showToast('已隐藏机场航线', 'info');
                    }
                } else {
                    const order = ['hub', 'chrono', 'off'];
                    AppState.arcMode = order[(order.indexOf(AppState.arcMode) + 1) % order.length];
                }
                this.updateToolbarStates();
                this.updateStats();
            });
            this.bindAirportHeatCenter();
            document.getElementById('btnOpenRouteManager').addEventListener('click', () => this.openRouteManager());
            document.getElementById('btnCloseRouteModal').addEventListener('click', () => this.closeRouteManager());
            document.getElementById('btnDoneRouteModal').addEventListener('click', () => this.closeRouteManager());
            document.getElementById('btnAddRouteStop').addEventListener('click', () => this.addRouteStop());
            document.getElementById('btnRouteFromDates').addEventListener('click', () => this.generateRouteFromDates());
            document.getElementById('btnRouteAutoMode').addEventListener('click', () => this.restoreAutomaticRoute());
            document.getElementById('btnClearRoutePlan').addEventListener('click', () => this.clearRoutePlan());
            document.getElementById('routePlanList').addEventListener('click', (e) => {
                const button = e.target.closest('[data-route-action]');
                if (!button) return;
                const index = Number(button.dataset.index);
                const action = button.dataset.routeAction;
                if (!Number.isInteger(index)) return;
                if (action === 'up') this.moveRouteStop(index, -1);
                else if (action === 'down') this.moveRouteStop(index, 1);
                else if (action === 'remove') this.removeRouteStop(index);
                else if (action === 'transport') this.cycleRouteStopTransport(index);
            });
            document.getElementById('routeModal').addEventListener('click', (e) => {
                if (e.target.id === 'routeModal') this.closeRouteManager();
            });
            document.getElementById('btnTimeMachine').addEventListener('click', () => this.toggleTimeMachine());
            document.getElementById('btnStopTimeMachine').addEventListener('click', () => this.stopTimeMachine());
            document.getElementById('btnPauseTimeMachine').addEventListener('click', () => this.togglePauseTimeMachine());
            document.getElementById('tmSpeedSelect').addEventListener('change', e => this.setTimeMachineSpeed(Number(e.target.value) || 1));
            document.getElementById('tmProgress').addEventListener('input', e => this.seekTimeMachine(Number(e.target.value) || 0));
            document.getElementById('tmYearSelect').addEventListener('change', () => this.handleTimeMachineFilterChange('year'));
            document.getElementById('tmTripSelect').addEventListener('change', () => this.handleTimeMachineFilterChange('trip'));
            document.getElementById('btnRandomCity').addEventListener('click', () => this.pickRandomCity());

            document.getElementById('btnAddCityMode').addEventListener('click', () => this.setAddCityMode(!AppState.addCityMode));
            document.getElementById('btnSidebarAddCity').addEventListener('click', () => this.openCustomCityModal());
            document.getElementById('btnCancelAddMode').addEventListener('click', () => this.setAddCityMode(false));

            document.getElementById('btnCycleTheme').addEventListener('click', () => {
                const next = THEME_ORDER[(THEME_ORDER.indexOf(AppState.theme) + 1) % THEME_ORDER.length];
                AppState.theme = next;
                this.applyThemeVisuals();
                this.updateToolbarStates();
                this.showToast(`已切换至「${THEMES[next].name}」主题`, 'info');
            });

            document.getElementById('btnToggleSound').addEventListener('click', () => {
                AppState.soundEnabled = !AppState.soundEnabled;
                this.updateToolbarStates();
                if (AppState.soundEnabled) SoundEngine.playSoftClick();
            });

            // 自定义城市弹窗
            document.getElementById('closeCustomModal').addEventListener('click', () => this.closeCustomCityModal());
            document.getElementById('cancelCustomBtn').addEventListener('click', () => this.closeCustomCityModal());
            document.getElementById('confirmCustomBtn').addEventListener('click', () => this.confirmAddCustomCity());
            ['customLonInput', 'customLatInput'].forEach(id => {
                document.getElementById(id).addEventListener('input', () => this.refreshCustomCoordsPreview());
            });
            document.getElementById('customCountryInput').addEventListener('input', () => this.tryInferCustomIso());
            document.getElementById('customIsoInput').addEventListener('input', (e) => {
                if (e.target.value.trim() !== this.autoCustomIsoValue) this.autoCustomIsoValue = '';
            });

            // 导出海报与本地存档中心弹窗
            document.getElementById('btnOpenExport').addEventListener('click', () => this.openExportModal());
            document.getElementById('closeExportModal').addEventListener('click', () => {
                this.closeModalById('exportModal');
            });
            document.getElementById('exportModal')?.addEventListener('click', (e) => {
                if (e.target.id === 'exportModal') this.closeModalById('exportModal');
            });
            document.getElementById('btnDownloadPoster').addEventListener('click', () => this.downloadPoster());
            ['posterRatio','posterCenterMode','posterSubtitle','posterSignature','posterLabels','posterCurrentView','posterShowBadges'].forEach(id => {
                document.getElementById(id).addEventListener('change', (e) => {
                    if (id === 'posterCenterMode') {
                        AppState.mapCenterMode = e.target.value || 'pacific';
                        if (MapEngine.mode === '2d') { MapEngine.pan2D = [0, 0]; MapEngine.rotation[0] = AppState.mapCenterMode === 'atlantic' ? -15 : -150; }
                        this.updateToolbarStates();
                    }
                    this.renderPosterCanvas();
                });
            });
            ['posterSubtitle','posterSignature'].forEach(id => document.getElementById(id).addEventListener('input', () => this.renderPosterCanvas()));
            document.getElementById('btnDownloadJsonFile').addEventListener('click', () => this.downloadJsonFile());
            document.getElementById('btnImportJsonFile').addEventListener('click', () => {
                document.getElementById('importFileInput').click();
            });
            document.getElementById('importFileInput').addEventListener('change', (e) => this.handleImportFile(e));
            document.getElementById('btnCopyJson').addEventListener('click', () => this.copyJsonBackup());
            document.getElementById('btnImportJsonToggle').addEventListener('click', () => {
                document.getElementById('importJsonBox').classList.toggle('hidden');
            });
            document.getElementById('btnApplyImport').addEventListener('click', () => this.applyPastedJson());
            document.getElementById('btnDownloadCorruptedRaw')?.addEventListener('click', () => {
                const info = StorageGuardian.getCorruptedInfo();
                if (!info || !info.raw) return;
                const blob = new Blob([info.raw], { type: 'application/json;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `星迹_原始异常存档抢救副本_${GeoUtils.getLocalDateStr()}.json`;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(() => URL.revokeObjectURL(url), 5000);
                this.showToast('已下载原始损坏存档副本供抢救检视', 'info');
            });
            document.getElementById('localHistorySnapshotsList')?.addEventListener('click', (e) => {
                const delBtn = e.target.closest('[data-delete-snap-id]');
                if (delBtn) {
                    const snapId = delBtn.dataset.deleteSnapId;
                    const entry = StorageGuardian.getHistorySnapshots().find(x => x.id === snapId);
                    if (!entry) return;
                    this.openConfirm('删除历史恢复点', `确定删除「${entry.label}」吗？删除后，仅被该历史快照引用的旧图片将被安全回收以释放存储空间。`, () => {
                        if (StorageGuardian.deleteSnapshot(snapId)) {
                            this.updateSaveIndicators();
                            this.updateJsonExportSizeHint();
                            this.showToast(`已删除历史恢复点「${entry.label}」`, 'info');
                        }
                    });
                    return;
                }
                const btn = e.target.closest('[data-restore-snap-id]');
                if (!btn) return;
                const snapId = btn.dataset.restoreSnapId;
                const entry = StorageGuardian.getHistorySnapshots().find(x => x.id === snapId);
                if (!entry || !entry.snap) return;
                this.openConfirm('回滚至本地历史恢复点', `确定恢复至「${entry.label}」（${entry.citiesCount} 城 · ${entry.flightsCount} 段航班）吗？恢复后仍可撤销。`, () => {
                    UndoManager.record('恢复本地历史快照前状态');
                    AppState.applyImportedData(entry.snap, true);
                    this.afterDataImported(`已恢复至历史恢复点「${entry.label}」`);
                });
            });

            document.getElementById('btnRestoreDemo').addEventListener('click', () => {
                this.openConfirm('载入示例数据', '这将替换当前点亮记录为内置示例足迹，确定继续吗？', () => {
                    UndoManager.record('载入示例数据前状态');
                    AppState.loadDemoData(false);
                    AppState.commitSave(true);
                    this.updateHeaderMeta();
                    this.updateStats();
                    this.updateCountryFilterOptions();
                    this.renderCityList();
                    this.renderPosterCanvas();
                    this.showToast('已载入示例旅行足迹并保存', 'success', { undo: true });
                });
            });
            document.getElementById('btnClearInitialDemo').addEventListener('click', () => this.clearInitialDemo());
            window.addEventListener('storage', (event) => {
                if (AppState.initialDemoArchive === null || event.storageArea !== window.localStorage) return;
                if ((event.key === STORAGE_KEY || event.key === null) && !AppState.canClearInitialDemo()) {
                    AppState.initialDemoArchive = null;
                    this.updateInitialDemoBanner();
                }
            });

            document.getElementById('btnClearAllData').addEventListener('click', () => {
                this.openConfirm('清空全部足迹', '确定要清空城市与机场的全部记录、航班、相片、心愿单、自定义地点和线路吗？', () => {
                    UndoManager.record('清空全部足迹');
                    AppState.visited = {}; AppState.wishlist = {}; AppState.customCities = [];
                    AppState.themeParkCheckins = {}; AppState.themeStampRecords = {}; AppState.customThemeCollections = [];
                    AppState.trips = []; AppState.travelPlans = [];
                    AppState.flights = []; AppState.customAirports = []; AppState.baseAirportIds = []; AppState.customAircraftModels = [];
                    AppState.routePlan = null; AppState.routeTransports = null; AppState.flightRoutePlan = null;
                    AppState.selectedCityId = null; AppState.selectedAirportId = null;
                    AppState.airportStatsYear = 'all'; AppState.tripFilter = 'all'; AppState.cityTripFilter = 'all';
                    AppState.invalidateCaches();
                    AppState.pruneOrphanPhotos();
                    this.stopTimeMachine(); this.closeDetailDrawer(); this.closeAirportDetailDrawer();
                    AppState.markDirty(); AppState.commitSave(true);
                    this.updateHeaderMeta(); this.updateStats(); this.updateCountryFilterOptions(); this.renderCityList(); this.renderAirportSidebar(); this.refreshAirportSelects(); this.renderPosterCanvas();
                    this.showToast('已清空城市与机场的全部足迹数据', 'info', { undo: true });
                });
            });

            // 通用确认弹窗
            document.getElementById('confirmCancelBtn').addEventListener('click', () => {
                this.closeModalById('confirmModal');
            });
            document.getElementById('confirmOkBtn').addEventListener('click', () => {
                const fn = this.confirmCallback;
                this.closeModalById('confirmModal');
                if (typeof fn === 'function') fn();
            });
        },

        updateInitialDemoBanner() {
            document.getElementById('initialDemoBanner').classList.toggle('hidden', AppState.initialDemoArchive === null);
        },

        clearInitialDemo() {
            if (AppState.initialDemoArchive === null) return;
            if (!AppState.canClearInitialDemo()) {
                AppState.initialDemoArchive = null;
                this.updateInitialDemoBanner();
                this.showToast('本地存档已更新，请刷新后查看', 'warning');
                return;
            }

            UndoManager.record('清空首次示例前状态');
            AppState.initialDemoArchive = null;
            AppState.visited = {};
            AppState.wishlist = {};
            AppState.baseAirportIds = [];
            this.stopTimeMachine();
            this.closeDetailDrawer();
            this.closeAirportDetailDrawer();
            AppState.invalidateCaches();
            const saved = AppState.commitSave(true);
            this.updateHeaderMeta();
            this.updateStats();
            this.updateCountryFilterOptions();
            this.renderCityList();
            this.renderAirportSidebar();
            this.refreshAirportSelects();
            this.renderPosterCanvas();
            this.showToast(
                saved ? '示例已清空并保存，可以记录自己的旅程了' : '示例已清空，浏览器未能保存本次修改',
                saved ? 'success' : 'warning',
                { undo: true }
            );
        },

        updateSaveIndicators() {
            this.updateInitialDemoBanner();
            const quickBtn = document.getElementById('btnQuickSave');
            const quickDot = document.getElementById('quickSaveDot');
            const quickText = document.getElementById('quickSaveText');
            const dockBtn = document.getElementById('btnDockSave');
            const dockText = document.getElementById('dockSaveText');
            const storageLast = document.getElementById('storageLastSavedText');

            if (AppState.isDirty) {
                quickBtn.classList.add('save-dirty-glow');
                quickDot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0';
                quickText.textContent = '保存修改';
                quickText.className = 'whitespace-nowrap text-amber-300';
                dockBtn.className = 'shrink-0 px-2.5 h-9 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold flex items-center gap-1.5 text-xs transition active:scale-95';
                dockText.textContent = '保存修改';
            } else {
                quickBtn.classList.remove('save-dirty-glow');
                quickDot.className = 'w-2 h-2 rounded-full bg-emerald-400 shrink-0';
                quickText.textContent = '已保存';
                quickText.className = 'whitespace-nowrap text-emerald-300';
                dockBtn.className = 'shrink-0 px-2.5 h-9 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 border border-emerald-400/30 flex items-center gap-1.5 text-xs font-medium transition active:scale-95';
                dockText.textContent = '已保存';
            }

            if (storageLast) {
                storageLast.textContent = AppState.lastSavedAt
                    ? `上次保存：${GeoUtils.formatSavedTime(AppState.lastSavedAt)}`
                    : '随时可导出 .json 文件异地备份';
            }

            const statusIcon = document.getElementById('storageStatusIcon');
            const statusText = document.getElementById('storageStatusText');
            if (statusIcon && statusText) {
                if (AppState.lastStorageError) {
                    statusIcon.className = 'fa-solid fa-triangle-exclamation text-rose-400 shrink-0';
                    statusText.textContent = '本地存储写入存在异常，请优先下载完整 .json 存档防丢';
                } else if (AppState.storageAvailable && PhotoStore.idbAvailable) {
                    statusIcon.className = 'fa-solid fa-circle-check text-emerald-400 shrink-0';
                    statusText.textContent = `本地存储正常（档案格式 v${CURRENT_ARCHIVE_VERSION}）· IndexedDB 2K 高清分层图库已启用`;
                } else if (AppState.storageAvailable && !PhotoStore.idbAvailable) {
                    statusIcon.className = 'fa-solid fa-circle-exclamation text-amber-400 shrink-0';
                    statusText.textContent = 'localStorage 正常，但当前环境 IndexedDB 图库不可用；上传照片后请务必下载完整 .json 存档防丢';
                } else {
                    statusIcon.className = 'fa-solid fa-triangle-exclamation text-amber-400 shrink-0';
                    statusText.textContent = '当前嵌入环境限制本地存储，请使用下方「保存完整存档 (.json)」留存记录';
                }
            }
            const healthEl = document.getElementById('storageHealthMetrics');
            if (healthEl) {
                const pStats = PhotoStore.getStats ? PhotoStore.getStats() : { count: PhotoStore.memory.size, totalBytes: PhotoStore.estimateTotalBytes() };
                const photoSizeStr = pStats.totalBytes >= 1048576
                    ? `${(pStats.totalBytes / 1048576).toFixed(2)} MB`
                    : `${Math.max(0, Math.round(pStats.totalBytes / 1024))} KB`;
                const autoSaveStr = AppState.lastAutoSavedAt
                    ? GeoUtils.formatSavedTime(AppState.lastAutoSavedAt)
                    : (AppState.lastSavedAt ? GeoUtils.formatSavedTime(AppState.lastSavedAt) : '尚未写入');
                const lastBackupStr = AppState.backupMeta?.lastExportAt
                    ? GeoUtils.formatSavedTime(AppState.backupMeta.lastExportAt)
                    : '尚未导出';
                healthEl.innerHTML = [
                    `<span><i class="fa-solid fa-database mr-1 ${PhotoStore.idbAvailable ? 'text-emerald-400' : 'text-amber-400'}"></i>IndexedDB：${PhotoStore.idbAvailable ? '可用' : '降级'}</span>`,
                    `<span><i class="fa-solid fa-images mr-1 text-sky-300"></i>图库：${pStats.count} 张（约 ${photoSizeStr}）</span>`,
                    `<span><i class="fa-regular fa-clock mr-1 text-amber-300"></i>最近保存：${this.escapeHtml(autoSaveStr)}</span>`,
                    `<span><i class="fa-solid fa-file-shield mr-1 text-violet-300"></i>最近备份：${this.escapeHtml(lastBackupStr)}</span>`
                ].join('');
            }
            const errAlertEl = document.getElementById('storageErrorAlert');
            if (errAlertEl) {
                errAlertEl.classList.toggle('hidden', !AppState.lastStorageError);
                if (AppState.lastStorageError) {
                    errAlertEl.textContent = `⚠️ ${AppState.lastStorageError}`;
                }
            }
            if (this.renderLocalHistorySnapshots) this.renderLocalHistorySnapshots();

            const needRemind = AppState.shouldShowBackupReminder();
            const exportDot = document.getElementById('exportBackupDot');
            if (exportDot) exportDot.classList.toggle('hidden', !needRemind);
            const remindBanner = document.getElementById('backupReminderBanner');
            const remindText = document.getElementById('backupReminderText');
            if (remindBanner) {
                remindBanner.classList.toggle('hidden', !needRemind);
                if (needRemind && remindText) {
                    const edits = AppState.backupMeta.editsSinceExport || 0;
                    remindText.textContent = `距上次导出 .json 备份已累计 ${edits} 项新记录，建议下载一份本地 .json 存档留底防丢失。`;
                }
            }
        },

        applyThemeVisuals() {
            const isVintage = AppState.theme === 'vintage';
            document.body.classList.toggle('theme-vintage', isVintage);
            if (typeof MapEngine !== 'undefined' && MapEngine.wake) MapEngine.wake();
        },

        updateToolbarStates() {
            if (typeof MapEngine !== 'undefined' && MapEngine.wake) MapEngine.wake();
            const modeIcon = document.getElementById('modeIcon');
            const modeLabel = document.getElementById('modeLabel');
            modeIcon.className = MapEngine.mode === '3d' ? 'fa-solid fa-globe' : 'fa-solid fa-map';
            modeLabel.textContent = MapEngine.mode === '3d' ? '3D' : '2D';

            const center2DBtn = document.getElementById('btnToggleCenter2D');
            const center2DLabel = document.getElementById('center2DLabel');
            if (center2DBtn && center2DLabel) {
                center2DBtn.classList.toggle('hidden', MapEngine.mode !== '2d');
                center2DBtn.classList.toggle('flex', MapEngine.mode === '2d');
                center2DLabel.textContent = AppState.mapCenterMode === 'pacific' ? '太平洋中心' : '大西洋中心';
            }

            const rotIcon = document.getElementById('rotateIcon');
            rotIcon.className = MapEngine.autoRotate
                ? 'fa-solid fa-rotate fa-spin text-amber-400'
                : 'fa-solid fa-rotate text-slate-300';

            const termBtn = document.getElementById('btnToggleTerminator');
            const termIcon = document.getElementById('terminatorIcon');
            if (termBtn && termIcon) {
                termBtn.className = AppState.solarTerminator
                    ? 'shrink-0 w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300/35 hover:bg-amber-400/30 flex items-center justify-center transition'
                    : 'shrink-0 w-9 h-9 rounded-xl glass-subtle hover:bg-white/10 flex items-center justify-center transition';
                termIcon.className = AppState.solarTerminator
                    ? 'fa-solid fa-circle-half-stroke text-amber-300'
                    : 'fa-solid fa-circle-half-stroke text-slate-400';
            }

            const dataModeLabel = document.getElementById('dataModeLabel');
            const dataModeIcon = document.getElementById('dataModeIcon');
            if (dataModeLabel) dataModeLabel.textContent = AppState.dataMode === 'airport' ? '机场模式' : '城市模式';
            if (dataModeIcon) dataModeIcon.className = AppState.dataMode === 'airport' ? 'fa-solid fa-plane' : 'fa-solid fa-city';
            const arcLabel = document.getElementById('arcLabel');
            const arcButton = document.getElementById('btnToggleArcs');
            if (AppState.dataMode === 'airport') {
                const visible = AppState.airportArcsVisible;
                const isAirlineCol = AppState.airportArcColorMode === 'airline';
                arcLabel.textContent = !visible ? '航线关闭' : (isAirlineCol ? '航司涂装色' : '热力航线');
                arcButton.title = '循环切换：热力流光航线 / 航司涂装品牌色 / 关闭航线';
            } else {
                const arcNames = { hub: '辐射航线', chrono: '行程线路', off: '航线关闭' };
                arcLabel.textContent = arcNames[AppState.arcMode] || '辐射航线';
                arcButton.title = '切换辐射 / 行程线路显示方式';
            }
            const routeColBtnLbl = document.getElementById('airportRouteColorBtnLabel');
            if (routeColBtnLbl) {
                routeColBtnLbl.textContent = AppState.airportArcColorMode === 'airline' ? '航司涂装色' : '热力流光';
            }
            this.updateAirportHeatCenter();
            if (this.renderAirlineLegendCard) this.renderAirlineLegendCard();

            const themeLabel = document.getElementById('themeLabel');
            themeLabel.textContent = (THEMES[AppState.theme] && THEMES[AppState.theme].name) || '暗夜星辉';

            const soundIcon = document.getElementById('soundIcon');
            soundIcon.className = AppState.soundEnabled
                ? 'fa-solid fa-volume-high text-amber-300'
                : 'fa-solid fa-volume-xmark text-slate-500';
        },

        updateStats() {
            const ach = AchievementEngine.compute();
            const badgeBtnText = document.getElementById('headerBadgeCount');
            if (badgeBtnText) badgeBtnText.textContent = `勋章 ${ach.unlockedBadges.length}/${ach.badges.length}`;

            if (AppState.dataMode === 'airport') {
                const flights = AppState.getFilteredFlights();
                const used = AppState.getUsedAirports();
                const airlines = new Set(flights.map(f => AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber)).filter(Boolean));
                let km = 0;
                for (const f of flights) {
                    const a = AppState.getAirportById(f.fromAirportId), b = AppState.getAirportById(f.toAirportId);
                    const via = f.stopoverAirportId ? AppState.getAirportById(f.stopoverAirportId) : null;
                    km += Number(f.mileageKm) > 0 ? Number(f.mileageKm) : (a && b ? (via ? GeoUtils.distanceKm(a.lon,a.lat,via.lon,via.lat) + GeoUtils.distanceKm(via.lon,via.lat,b.lon,b.lat) : GeoUtils.distanceKm(a.lon,a.lat,b.lon,b.lat)) : 0);
                }
                document.getElementById('statCities').textContent = used.length;
                document.getElementById('statCountries').textContent = flights.length;
                document.getElementById('statContinents').textContent = airlines.size;
                document.getElementById('statContinentsMax')?.classList.add('hidden');
                document.getElementById('statDistance').textContent = Math.round(km).toLocaleString();
                const airportProvinceText = document.getElementById('airportProvinceProgressText');
                if (airportProvinceText) {
                    const provinceCount = AppState.getAirportVisitedProvinceSet().size;
                    airportProvinceText.innerHTML = `<i class="fa-solid fa-plane-circle-check mr-1.5 text-sky-300"></i>中国省级版图 ${Math.min(34, provinceCount)} / 34`;
                }
                const valueLabels = document.querySelectorAll('#mainHeader .text-center > div:first-child');
                if (valueLabels[0]) valueLabels[0].textContent = '到访机场';
                if (valueLabels[1]) valueLabels[1].textContent = '航段数量';
                if (valueLabels[2]) valueLabels[2].textContent = '航司数量';
                const meta = document.getElementById('headerSubtitle');
                if (meta) meta.textContent = `当前筛选 ${flights.length} 段航班 · ${used.length} 座机场`;
                return;
            }
            const visitedList = AppState.getMapVisitedCities();
            const countries = new Set(); const continents = new Set();
            const home = AppState.getCityById(AppState.homeCityId) || AppState.getCityById('cn_shanghai') || AppState.getCityById('cn_beijing');
            let totalKm = 0;
            for (const c of visitedList) { const rk = AppState.getRegionStatKey(c.iso, c.country); if (rk) countries.add(rk); if (c.continent) continents.add(c.continent); }
            if (home && AppState.arcMode === 'hub') {
                for (const c of visitedList) if (c.id !== home.id) totalKm += GeoUtils.distanceKm(home.lon, home.lat, c.lon, c.lat);
            } else {
                const sequence = AppState.cityTripFilter !== 'all'
                    ? [AppState.getCityById(AppState.homeCityId), ...AppState.getFilteredVisitEvents().map(event => event.city)].filter(Boolean)
                    : AppState.getRouteCitySequence();
                for (let i = 0; i < sequence.length - 1; i++) totalKm += GeoUtils.distanceKm(sequence[i].lon, sequence[i].lat, sequence[i + 1].lon, sequence[i + 1].lat);
            }
            document.getElementById('statCities').textContent = visitedList.length;
            document.getElementById('statCountries').textContent = countries.size;
            document.getElementById('statContinents').textContent = continents.size;
            const maxEl = document.getElementById('statContinentsMax');
            if (maxEl) {
                maxEl.classList.remove('hidden');
                maxEl.textContent = continents.has('南极洲') ? '/7' : '/6';
            }
            document.getElementById('statDistance').textContent = totalKm.toLocaleString();
            const provinceProgress = document.getElementById('provinceProgress');
            const provinceProgressText = document.getElementById('provinceProgressText');
            if (provinceProgress) {
                const provinceCount = AppState.getVisitedProvinceSet().size;
                provinceProgress.classList.toggle('hidden', AppState.dataMode === 'airport');
                if (provinceProgressText) {
                    provinceProgressText.innerHTML = `<i class="fa-solid fa-map-location-dot mr-1.5 text-emerald-300"></i>中国省级版图 ${Math.min(34, provinceCount)} / 34`;
                }
            }
            const valueLabels = document.querySelectorAll('#mainHeader .text-center > div:first-child');
            if (valueLabels[0]) valueLabels[0].textContent = '点亮城市';
            if (valueLabels[1]) valueLabels[1].textContent = '国家/地区';
            if (valueLabels[2]) valueLabels[2].textContent = '大洲';
        },

        refreshCityTripFilterOptions() {
            const select = document.getElementById('cityTripFilter');
            if (!select) return;
            const current = AppState.cityTripFilter || 'all';
            const trips = AppState.getTripLabels('city');
            select.innerHTML = '<option value="all">全部城市足迹</option>' + trips.map(t => `<option value="${this.escapeHtml(t)}">${this.escapeHtml(t)}</option>`).join('');
            select.value = trips.includes(current) ? current : 'all';
            AppState.cityTripFilter = select.value;
        },

        renderCityList() {
            if (AppState.dataMode === 'airport') { this.renderAirportSidebar(); return; }
            this.refreshCityTripFilterOptions();
            const container = document.getElementById('cityListContainer');
            const countEl = document.getElementById('listCountText');
            const q = AppState.searchQuery.toLowerCase();

            const filtered = AppState.getAllCities().filter(c => {
                const isVisited = Boolean(AppState.visited[c.id]);
                const isWish = Boolean(AppState.wishlist[c.id]);
                if (AppState.statusFilter === 'visited' && !isVisited) return false;
                if (AppState.statusFilter === 'wishlist' && !isWish) return false;
                if (AppState.statusFilter === 'unvisited' && (isVisited || isWish)) return false;
                if (AppState.continentFilter !== 'all' && c.continent !== AppState.continentFilter) return false;
                if (AppState.countryFilter !== 'all' && c.country !== AppState.countryFilter) return false;
                if (AppState.cityTripFilter !== 'all' && !AppState.getVisitRecords(c.id).some(visit => String(visit.tripLabel || '') === String(AppState.cityTripFilter))) return false;
                if (q) {
                    const hay = `${c.name} ${c.en || ''} ${c.country || ''} ${c.continent || ''} ${c.kw || ''}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                }
                return true;
            });

            filtered.sort((a, b) => {
                const selectedA = a.id === AppState.selectedCityId ? 1 : 0;
                const selectedB = b.id === AppState.selectedCityId ? 1 : 0;
                if (selectedB !== selectedA) return selectedB - selectedA;
                const va = AppState.visited[a.id] ? 2 : (AppState.wishlist[a.id] ? 1 : 0);
                const vb = AppState.visited[b.id] ? 2 : (AppState.wishlist[b.id] ? 1 : 0);
                if (vb !== va) return vb - va;
                if (Boolean(b.custom) !== Boolean(a.custom)) return b.custom ? 1 : -1;
                if (Boolean(b.hub) !== Boolean(a.hub)) return b.hub ? 1 : -1;
                return 0;
            });

            countEl.textContent = `匹配 ${filtered.length} 个目的地`;
            container.innerHTML = '';

            if (!filtered.length) {
                container.innerHTML = `
                    <div class="py-10 px-4 text-center text-xs text-muted text-slate-400 space-y-2">
                        <i class="fa-solid fa-map-location-dot text-2xl opacity-40"></i>
                        <div>没有找到匹配的城市或景区</div>
                        <button id="emptyAddBtn" class="mt-1 px-3 py-1.5 rounded-xl bg-amber-400/20 text-amber-300 hover:bg-amber-400/30 transition">
                            + 在地图上自定义添加
                        </button>
                    </div>`;
                const btn = document.getElementById('emptyAddBtn');
                if (btn) btn.addEventListener('click', () => this.setAddCityMode(true));
                return;
            }

            const fragment = document.createDocumentFragment();
            const visibleSlice = filtered.slice(0, AppState.listLimit);

            for (const city of visibleSlice) {
                const isVisited = Boolean(AppState.visited[city.id]);
                const isWish = Boolean(AppState.wishlist[city.id]);
                const isSelected = AppState.selectedCityId === city.id;
                const isHome = AppState.homeCityId === city.id;
                const hasPhoto = isVisited && Boolean(AppState.getCityLatestPhoto(city.id));
                const latestTransport = isVisited ? (AppState.getVisitRecords(city.id).at(-1)?.transport || '') : '';
                const tEmoji = latestTransport && TRANSPORT_MODES[latestTransport] ? TRANSPORT_MODES[latestTransport].emoji : '';

                const row = document.createElement('div');
                row.className = `group flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl cursor-pointer transition ${
                    isSelected ? 'bg-amber-400/20 border border-amber-400/40' : 'hover:bg-white/10 border border-transparent'
                }`;

                const dotColor = isHome
                    ? 'bg-emerald-400'
                    : (isVisited ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]' : (isWish ? 'bg-pink-400' : (city.hub ? 'bg-slate-400' : 'bg-slate-600/60')));

                row.innerHTML = `
                    <div class="flex items-center gap-2.5 min-w-0 flex-1">
                        <span class="w-2 h-2 rounded-full shrink-0 ${dotColor}"></span>
                        <div class="min-w-0 flex-1">
                            <div class="text-xs font-semibold truncate flex items-center gap-1.5">
                                <span>${this.escapeHtml(city.name)}</span>
                                ${tEmoji ? `<span class="text-[10px]">${tEmoji}</span>` : ''}
                                ${hasPhoto ? '<i class="fa-solid fa-camera text-[9px] text-amber-300" title="含拍立得照片"></i>' : ''}
                                ${isHome ? '<span class="text-[9px] px-1 py-0.2 rounded bg-emerald-400/20 text-emerald-300">大本营</span>' : ''}
                                ${city.custom ? '<span class="text-[9px] px-1 py-0.2 rounded bg-sky-400/20 text-sky-300">自定义</span>' : ''}
                            </div>
                            <div class="text-[10px] text-muted text-slate-400 truncate">${this.escapeHtml(city.country)} · ${this.escapeHtml(city.en || city.continent)}${isVisited ? ` · 到访 ${AppState.getVisitRecords(city.id).length} 次${AppState.getVisitRecords(city.id).reduce((sum, visit) => sum + (Number(visit.days) || 0), 0) > 0 ? ` · ${AppState.getVisitRecords(city.id).reduce((sum, visit) => sum + (Number(visit.days) || 0), 0)} 天` : ''}` : ''}</div>
                        </div>
                    </div>
                    <button class="quick-star w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition active:scale-90 ${
                        isVisited ? 'text-amber-400 bg-amber-400/15 hover:bg-amber-400/25' : 'text-slate-500 hover:text-amber-300 hover:bg-white/10'
                    }" title="${isVisited ? '取消点亮' : '一键点亮'}">
                        <i class="${isVisited ? 'fa-solid' : 'fa-regular'} fa-star text-xs"></i>
                    </button>
                `;

                row.addEventListener('click', (e) => {
                    if (e.target.closest('.quick-star')) return;
                    SoundEngine.playSoftClick();
                    this.selectCity(city.id, true);
                    if (window.innerWidth < 768) {
                        document.getElementById('leftSidebar').classList.add('-translate-x-[120%]');
                    }
                });

                row.querySelector('.quick-star').addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.toggleCityVisited(city.id);
                });

                fragment.appendChild(row);
            }

            if (filtered.length > AppState.listLimit) {
                const moreBtn = document.createElement('button');
                moreBtn.className = 'w-full py-2 mt-1 rounded-xl glass-subtle hover:bg-white/10 text-[11px] text-amber-300 font-medium transition';
                moreBtn.textContent = `展开更多（还有 ${filtered.length - AppState.listLimit} 个目的地）`;
                moreBtn.addEventListener('click', () => {
                    AppState.listLimit += 120;
                    this.renderCityList();
                });
                fragment.appendChild(moreBtn);
            }

            container.appendChild(fragment);
        },

        selectCity(cityId, shouldFly = true) {
            const city = AppState.getCityById(cityId);
            if (!city) return;
            AppState.selectedCityId = city.id;
            if (shouldFly) {
                MapEngine.flyTo(city.lon, city.lat, MapEngine.mode === '3d' ? 1.85 : 2.35);
            }
            this.renderDetailDrawer(city);
            this.renderCityList();
            document.getElementById('airportStatsDrawer').classList.add('translate-x-[120%]');
            document.getElementById('airportDetailDrawer').classList.add('translate-x-[120%]');
            document.getElementById('detailDrawer').classList.remove('translate-x-[120%]');
            document.getElementById('btnRevealRightSidebar').classList.add('hidden');
        },

        closeDetailDrawer() {
            AppState.flushPendingStorage();
            document.getElementById('detailDrawer').classList.add('translate-x-[120%]');
            document.getElementById('btnRevealRightSidebar').classList.remove('hidden');
            AppState.selectedCityId = null;
            AppState.activeJournalCityId = null;
            AppState.journalVisitIndex = 0;
            this.renderCityList();
        },

        renderDetailDrawer(city) {
            const record = AppState.visited[city.id] ? AppState.ensureCityVisitRecord(city.id) : null;
            const isVisited = Boolean(record);
            if (AppState.activeJournalCityId !== city.id) {
                AppState.activeJournalCityId = city.id;
                AppState.journalVisitIndex = record ? Math.max(0, record.visits.length - 1) : 0;
            }
            const visitRecords = record ? record.visits : [];
            if (AppState.journalVisitIndex >= visitRecords.length) AppState.journalVisitIndex = Math.max(0, visitRecords.length - 1);
            const currentVisit = visitRecords[AppState.journalVisitIndex] || null;
            const isWish = Boolean(AppState.wishlist[city.id]);
            const isHome = AppState.homeCityId === city.id;

            document.getElementById('detailName').textContent = city.name;
            document.getElementById('detailSub').textContent = `${city.en || ''} · ${city.country} · ${city.continent}`;

            const badge = document.getElementById('detailBadge');
            if (isVisited) {
                badge.textContent = AppState.getVisitRecords(city.id).length > 1 ? `已点亮 · 到访 ${AppState.getVisitRecords(city.id).length} 次` : '已点亮';
                badge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 font-semibold';
            } else if (isWish) {
                badge.textContent = '心愿单';
                badge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-pink-400/20 text-pink-300 font-semibold';
            } else {
                badge.textContent = '未探索';
                badge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-slate-500/25 text-slate-300 font-medium';
            }

            const visitBtn = document.getElementById('btnToggleVisited');
            const visitText = document.getElementById('btnToggleVisitedText');
            if (isVisited) {
                visitBtn.className = 'py-2.5 px-3 rounded-2xl bg-amber-400/20 hover:bg-amber-400/30 text-amber-300 border border-amber-400/45 font-bold text-xs flex items-center justify-center gap-2 transition active:scale-95';
                visitText.textContent = '已点亮（取消）';
            } else {
                visitBtn.className = 'py-2.5 px-3 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 hover:brightness-105 transition active:scale-95';
                visitText.textContent = '点亮这座城市';
            }

            const wishIcon = document.getElementById('wishlistIcon');
            const wishText = document.getElementById('btnToggleWishlistText');
            wishIcon.className = isWish ? 'fa-solid fa-heart text-pink-400' : 'fa-regular fa-heart text-pink-400';
            wishText.textContent = isWish ? '移出心愿单' : '加入心愿单';

            document.getElementById('btnSetHomeText').textContent = isHome ? '当前出发大本营' : '设为出发大本营';
            document.getElementById('btnDeleteCustomCity').classList.toggle('hidden', !city.custom);

            document.getElementById('detailCoords').textContent = GeoUtils.formatCoords(city.lon, city.lat);
            document.getElementById('detailLocalTime').textContent = GeoUtils.formatLocalTime(GeoUtils.resolveCityTimezone(city));
            const home = AppState.getCityById(AppState.homeCityId);
            const dist = (home && home.id !== city.id) ? GeoUtils.distanceKm(home.lon, home.lat, city.lon, city.lat) : 0;
            document.getElementById('detailDistance').textContent = `${dist.toLocaleString()} km`;

            const visitSummary = document.getElementById('journalVisitSummary');
            const visitList = document.getElementById('journalVisitRecords');
            const deleteVisitBtn = document.getElementById('btnDeleteVisitRecord');
            visitSummary.textContent = `到访记录：${visitRecords.length} 次${visitRecords.length ? ` · 当前第 ${AppState.journalVisitIndex + 1} 次` : ''}`;
            visitList.innerHTML = '';
            visitRecords.forEach((visit, index) => {
                const chip = document.createElement('button');
                chip.type = 'button';
                const tSpec = TRANSPORT_MODES[visit.transport || ''];
                const tPrefix = tSpec && tSpec.key ? `${tSpec.emoji} ` : '';
                const entrySuffix = (!AppState.isMainlandChinaCity(city) && visit.isEntry === true) ? ' · 🛂入境' : '';
                chip.className = `px-2.5 py-1.5 rounded-lg border text-[10px] transition ${index === AppState.journalVisitIndex ? 'bg-amber-400/20 border-amber-400/45 text-amber-200' : 'glass-subtle border-transparent text-slate-300 hover:bg-white/10'}`;
                chip.textContent = `${tPrefix}第${index + 1}次 · ${visit.date || '未填写日期'}${Number(visit.days) > 0 ? ` · ${visit.days}天` : ''}${entrySuffix}`;
                chip.addEventListener('click', () => {
                    this.syncJournalFormToState(false);
                    AppState.journalVisitIndex = index;
                    this.renderDetailDrawer(city);
                });
                visitList.appendChild(chip);
            });
            deleteVisitBtn.disabled = visitRecords.length <= 1;
            deleteVisitBtn.classList.toggle('opacity-40', visitRecords.length <= 1);
            deleteVisitBtn.classList.toggle('cursor-not-allowed', visitRecords.length <= 1);

            const isNonMainland = !AppState.isMainlandChinaCity(city);
            const entryWrap = document.getElementById('journalEntryFieldWrap');
            const entrySelect = document.getElementById('journalIsEntry');
            const entryBadge = document.getElementById('journalCountryEntryBadge');
            if (entryWrap) entryWrap.classList.toggle('hidden', !isNonMainland);
            if (entrySelect) entrySelect.value = (currentVisit && currentVisit.isEntry === true) ? 'yes' : 'no';
            if (entryBadge && isNonMainland) {
                entryBadge.textContent = AppState.getCountryEntrySummaryText(city);
            }

            document.getElementById('journalDate').value = (currentVisit && currentVisit.date) || '';
            document.getElementById('journalDays').value = (currentVisit && currentVisit.days !== undefined ? currentVisit.days : '') || '';
            document.getElementById('journalTransport').value = (currentVisit && currentVisit.transport) || '';
            document.getElementById('journalDayOrder').value = (currentVisit && currentVisit.dayOrder) || '';
            this.populateTripSelectOptions('journalTripSelect', (currentVisit && currentVisit.tripId) || '');
            document.getElementById('journalTripLabel').value = (currentVisit && currentVisit.tripLabel) || '';
            document.getElementById('journalNotes').value = (currentVisit && currentVisit.notes) || '';

            const ratingVal = (currentVisit && currentVisit.rating) || 0;
            const ratingEl = document.getElementById('journalRating');
            ratingEl.innerHTML = '';
            for (let s = 1; s <= 5; s++) {
                const starBtn = document.createElement('button');
                starBtn.type = 'button';
                starBtn.className = `transition hover:scale-110 ${s <= ratingVal ? 'text-amber-400' : 'text-slate-600'}`;
                starBtn.innerHTML = `<i class="${s <= ratingVal ? 'fa-solid' : 'fa-regular'} fa-star"></i>`;
                starBtn.addEventListener('click', () => {
                    if (!AppState.visited[city.id]) {
                        this.toggleCityVisited(city.id, true);
                    }
                    const visits = AppState.ensureCityVisitRecord(city.id).visits;
                    const visit = visits[AppState.journalVisitIndex] || visits[visits.length - 1];
                    if (visit) visit.rating = s;
                    AppState.syncLegacyVisitSummary(AppState.visited[city.id]);
                    AppState.markDirty();
                    this.renderDetailDrawer(city);
                });
                ratingEl.appendChild(starBtn);
            }

            const activeTags = new Set((currentVisit && currentVisit.tags) || []);
            const tagsEl = document.getElementById('journalTags');
            tagsEl.innerHTML = '';
            for (const tag of MOOD_TAGS) {
                const active = activeTags.has(tag);
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = `px-2.5 py-1 rounded-full text-[11px] transition ${
                    active ? 'bg-amber-400/25 text-amber-300 border border-amber-400/50 font-medium' : 'glass-subtle hover:bg-white/10'
                }`;
                chip.textContent = tag;
                chip.addEventListener('click', () => {
                    if (!AppState.visited[city.id]) {
                        this.toggleCityVisited(city.id, true);
                    }
                    const visits = AppState.ensureCityVisitRecord(city.id).visits;
                    const visit = visits[AppState.journalVisitIndex] || visits[visits.length - 1];
                    if (!visit) return;
                    const list = new Set(visit.tags || []);
                    if (list.has(tag)) list.delete(tag);
                    else list.add(tag);
                    visit.tags = Array.from(list);
                    AppState.syncLegacyVisitSummary(AppState.visited[city.id]);
                    AppState.markDirty();
                    this.renderDetailDrawer(city);
                });
                tagsEl.appendChild(chip);
            }

            this.renderJournalPhotosGrid(city, currentVisit);
            this.renderCityRelatedFlights(city);
        },

        renderJournalPhotosGrid(city, currentVisit) {
            const grid = document.getElementById('journalPhotosGrid');
            const addBtn = document.getElementById('btnAddJournalPhoto');
            if (!grid) return;
            const photos = (currentVisit && Array.isArray(currentVisit.photos)) ? currentVisit.photos : [];
            if (addBtn) addBtn.classList.toggle('opacity-45', photos.length >= 5);
            if (!photos.length) {
                grid.innerHTML = `<div class="col-span-3 rounded-xl glass-subtle px-3 py-3 text-center text-[10px] text-slate-400">暂无相片 · 每次到访可添加 1～5 张拍立得瞬间，地图悬停与光影墙将自动展现</div>`;
                return;
            }
            grid.innerHTML = '';
            photos.forEach((photo, idx) => {
                const hasPhoto = PhotoStore.has(photo.id);
                const thumbUrl = hasPhoto ? (PhotoStore.getThumb(photo.id) || PhotoStore.get(photo.id)) : '';
                const wrap = document.createElement('div');
                wrap.className = `relative polaroid-frame ${idx % 2 === 0 ? 'polaroid-tilt-left' : 'polaroid-tilt-right'}`;
                wrap.style.padding = '4px 4px 8px 4px';
                wrap.innerHTML = `
                    <div class="relative group">
                        ${thumbUrl ? `<img src="${thumbUrl}" data-starpath-photo="1" alt="" loading="lazy" class="w-full h-20 object-cover rounded-[3px] cursor-zoom-in block">` : `<div class="w-full h-20 rounded bg-slate-200 flex items-center justify-center text-[10px] text-slate-500">图片未载入</div>`}
                        <button type="button" title="移除相片" class="photo-del absolute top-1 right-1 w-5 h-5 rounded-full bg-black/65 text-white text-[9px] flex items-center justify-center opacity-85 hover:bg-rose-500 transition"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <input type="text" maxlength="36" value="${this.escapeHtml(photo.caption || '')}" placeholder="相片注脚..." class="photo-cap mt-1 w-full bg-transparent border-0 border-b border-slate-300/80 text-[10px] text-slate-700 text-center focus:outline-none focus:border-amber-500">
                `;
                const imgEl = wrap.querySelector('img');
                if (imgEl && hasPhoto) {
                    imgEl.addEventListener('click', () => {
                        const visitItems = photos.filter(p => PhotoStore.has(p.id)).map(p => ({
                            photoId: p.id,
                            src: PhotoStore.get(p.id),
                            thumbSrc: PhotoStore.getThumb(p.id),
                            caption: p.caption || `${city.name} · 旅行记忆`,
                            meta: `${city.country} · ${currentVisit.date || '未填日期'}`,
                            cityId: city.id
                        }));
                        const startIdx = Math.max(0, visitItems.findIndex(x => x.photoId === photo.id));
                        this.openPhotoLightbox(thumbUrl, photo.caption || `${city.name} · 旅行记忆`, `${city.country} · ${currentVisit.date || ''}`, {
                            items: visitItems,
                            index: startIdx,
                            cityId: city.id,
                            photoId: photo.id
                        });
                    });
                }
                wrap.querySelector('.photo-del').addEventListener('click', () => {
                    UndoManager.record(`移除「${city.name}」拍立得照片`);
                    currentVisit.photos.splice(idx, 1);
                    AppState.markDirty();
                    this.updateStats();
                    this.renderCityList();
                    this.renderJournalPhotosGrid(city, currentVisit);
                    this.showToast('已移除该张拍立得相片', 'info', { undo: true });
                });
                wrap.querySelector('.photo-cap').addEventListener('input', (ev) => {
                    photo.caption = ev.target.value.slice(0, 36);
                    AppState.markDirty({ debounce: true });
                });
                grid.appendChild(wrap);
            });
        },

        async handleJournalPhotoUpload(event) {
            const files = Array.from(event.target.files || []);
            event.target.value = '';
            if (!files.length || !AppState.selectedCityId) return;
            const city = AppState.getCityById(AppState.selectedCityId);
            if (!city) return;

            if (!AppState.visited[city.id]) {
                this.toggleCityVisited(city.id, true);
            }
            const record = AppState.ensureCityVisitRecord(city.id);
            if (!record.visits[AppState.journalVisitIndex]) {
                record.visits.push({ date: GeoUtils.getLocalDateStr(), dayOrder: '', tripLabel: '', transport: '', days: '', rating: 5, tags: [], notes: '', photos: [] });
                AppState.journalVisitIndex = record.visits.length - 1;
            }
            const visit = record.visits[AppState.journalVisitIndex];
            if (!Array.isArray(visit.photos)) visit.photos = [];
            const remain = 5 - visit.photos.length;
            if (remain <= 0) {
                this.showToast('每次到访最多保存 5 张拍立得相片，可新增一次到访或移除旧相片', 'warning');
                return;
            }

            let added = 0;
            for (const file of files.slice(0, remain)) {
                try {
                    const dataUrl = await PhotoStore.compressFile(file, 2048, 0.92);
                    const photoId = 'photo_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
                    PhotoStore.put(photoId, dataUrl);
                    visit.photos.push({ id: photoId, caption: '' });
                    added++;
                } catch (err) {
                    console.warn('压缩相片失败:', err);
                }
            }
            if (added > 0) {
                AppState.markDirty();
                this.updateStats();
                this.renderCityList();
                this.renderDetailDrawer(city);
                this.showToast(`📸 已添加 ${added} 张拍立得相片（导出 .json 存档时将完整打包带走）`, 'success');
            } else {
                this.showToast('相片读取失败，请尝试常见 JPG/PNG/WebP 图片', 'warning');
            }
        },

        syncJournalFormToState(markDirtyFlag = true, debounceStorage = false) {
            const id = AppState.selectedCityId;
            if (!id) return;
            const city = AppState.getCityById(id);
            const isNonMainland = city ? !AppState.isMainlandChinaCity(city) : false;
            const dateVal = document.getElementById('journalDate').value;
            const daysVal = document.getElementById('journalDays').value;
            const transportVal = document.getElementById('journalTransport').value || '';
            const isEntryVal = isNonMainland && document.getElementById('journalIsEntry')?.value === 'yes';
            const dayOrderVal = document.getElementById('journalDayOrder').value;
            const tripIdVal = document.getElementById('journalTripSelect')?.value || '';
            const tripLabelVal = document.getElementById('journalTripLabel').value.trim();
            const previousTripLabel = AppState.getVisitRecords(id)[AppState.journalVisitIndex]?.tripLabel || '';
            const notesVal = document.getElementById('journalNotes').value;
            const hasContent = Boolean(dateVal || daysVal || transportVal || isEntryVal || dayOrderVal || tripIdVal || tripLabelVal || notesVal.trim());

            if (!AppState.visited[id]) {
                if (!hasContent) return;
                AppState.visited[id] = { visits: [] };
                delete AppState.wishlist[id];
                this.updateStats();
            }
            const cityRecord = AppState.ensureCityVisitRecord(id);
            if (!cityRecord.visits[AppState.journalVisitIndex]) {
                cityRecord.visits.push({ date: '', dayOrder: '', tripId: '', tripLabel: '', transport: '', isEntry: false, days: '', rating: 0, tags: [], notes: '', photos: [] });
                AppState.journalVisitIndex = cityRecord.visits.length - 1;
            }
            const visit = cityRecord.visits[AppState.journalVisitIndex];
            visit.date = dateVal;
            visit.transport = TRANSPORT_MODES[transportVal] ? transportVal : '';
            visit.isEntry = Boolean(isEntryVal);
            visit.dayOrder = dayOrderVal && Number(dayOrderVal) > 0 ? Number(dayOrderVal) : '';
            visit.tripId = tripIdVal;
            visit.tripLabel = tripLabelVal;
            visit.days = daysVal ? Number(daysVal) : '';
            visit.notes = notesVal;
            AppState.syncLegacyVisitSummary(cityRecord);
            const visitList = document.getElementById('journalVisitRecords');
            const currentChip = visitList && visitList.children[AppState.journalVisitIndex];
            if (currentChip) {
                const indexLabel = AppState.journalVisitIndex + 1;
                const tSpec = TRANSPORT_MODES[visit.transport || ''];
                const tPrefix = tSpec && tSpec.key ? `${tSpec.emoji} ` : '';
                const entrySuffix = (isNonMainland && visit.isEntry === true) ? ' · 🛂入境' : '';
                currentChip.textContent = `${tPrefix}第${indexLabel}次 · ${visit.date || '未填写日期'}${Number(visit.days) > 0 ? ` · ${visit.days}天` : ''}${entrySuffix}`;
            }
            const entryBadge = document.getElementById('journalCountryEntryBadge');
            if (entryBadge && isNonMainland && city) {
                entryBadge.textContent = AppState.getCountryEntrySummaryText(city);
            }
            const visitSummary = document.getElementById('journalVisitSummary');
            if (visitSummary) visitSummary.textContent = `到访记录：${cityRecord.visits.length} 次 · 当前第 ${AppState.journalVisitIndex + 1} 次`;
            if (previousTripLabel !== tripLabelVal) { this.refreshCityTripFilterOptions(); this.renderCityList(); }
            if (markDirtyFlag) {
                AppState.markDirty({ debounce: debounceStorage });
                this.updateStats();
            }
        },

        addJournalVisitRecord() {
            const id = AppState.selectedCityId;
            const city = AppState.getCityById(id);
            if (!city) return;
            this.syncJournalFormToState(false);
            if (!AppState.visited[id]) AppState.visited[id] = { visits: [] };
            const record = AppState.ensureCityVisitRecord(id);
            record.visits.push({
                date: GeoUtils.getLocalDateStr(),
                dayOrder: '',
                tripLabel: '',
                transport: '',
                isEntry: false,
                days: '',
                rating: 0,
                tags: [],
                notes: '',
                photos: []
            });
            AppState.journalVisitIndex = record.visits.length - 1;
            AppState.syncLegacyVisitSummary(record);
            delete AppState.wishlist[id];
            AppState.markDirty();
            this.updateStats();
            this.renderCityList();
            this.renderDetailDrawer(city);
            this.showToast(`已为「${city.name}」新增第 ${record.visits.length} 次到访记录`, 'success');
        },

        deleteJournalVisitRecord() {
            const id = AppState.selectedCityId;
            const city = AppState.getCityById(id);
            if (!city || !AppState.visited[id]) return;
            this.syncJournalFormToState(false);
            const record = AppState.ensureCityVisitRecord(id);
            if (record.visits.length <= 1) {
                this.showToast('至少保留一条到访记录；如需取消点亮，请使用上方城市点亮按钮', 'warning');
                return;
            }
            UndoManager.record(`删除「${city.name}」的一次到访记录`);
            record.visits.splice(AppState.journalVisitIndex, 1);
            AppState.journalVisitIndex = Math.min(AppState.journalVisitIndex, record.visits.length - 1);
            AppState.syncLegacyVisitSummary(record);
            AppState.markDirty();
            this.updateStats();
            this.renderCityList();
            this.renderDetailDrawer(city);
            this.showToast(`已删除「${city.name}」的一次到访记录`, 'info', { undo: true });
        },

        toggleCityVisited(cityId, forceVisit = null) {
            const city = AppState.getCityById(cityId);
            if (!city) return;
            const willVisit = forceVisit !== null ? forceVisit : !AppState.visited[cityId];

            if (willVisit) {
                const hadAntarctica = AppState.getAllCities().some(c => AppState.visited[c.id] && c.continent === '南极洲');
                const today = GeoUtils.getLocalDateStr();
                if (!AppState.visited[cityId]) {
                    AppState.visited[cityId] = { visits: [{ date: today, dayOrder: '', tripLabel: '', transport: '', isEntry: false, days: '', rating: 5, tags: [], notes: '', photos: [] }] };
                } else {
                    AppState.visited[cityId] = AppState.normalizeCityVisitRecord(AppState.visited[cityId]);
                }
                delete AppState.wishlist[cityId];
                SoundEngine.playLightUp();
                const theme = THEMES[AppState.theme] || THEMES.night;
                MapEngine.spawnCityCelebration(city.lon, city.lat, theme.cityVisitedGlow);
                if (!MapEngine.isFrontHemisphere(city.lon, city.lat)) {
                    MapEngine.flyTo(city.lon, city.lat);
                }
                if (!hadAntarctica && city.continent === '南极洲') {
                    this.showToast(`❄️ 恭喜踏足第七大洲「南极洲」（${city.name}）！大洲统计已升级为 /7`, 'success');
                } else {
                    this.showToast(`✨ 已点亮「${city.name}」！记得点击顶部「保存修改」`, 'success');
                }
            } else {
                UndoManager.record(`取消点亮「${city.name}」`);
                delete AppState.visited[cityId];
                if (Array.isArray(AppState.routePlan)) {
                    const nextPlan = [], nextTrans = [];
                    AppState.routePlan.forEach((id, idx) => {
                        if (id !== cityId) {
                            nextPlan.push(id);
                            if (Array.isArray(AppState.routeTransports)) nextTrans.push(AppState.routeTransports[idx] || '');
                        }
                    });
                    AppState.routePlan = nextPlan;
                    if (Array.isArray(AppState.routeTransports)) AppState.routeTransports = nextTrans;
                }
                SoundEngine.playUnlight();
                this.showToast(`已取消点亮「${city.name}」`, 'info', { undo: true });
            }

            AppState.markDirty();
            this.updateStats();
            this.renderCityList();
            if (AppState.selectedCityId === cityId) {
                this.renderDetailDrawer(city);
            }
        },

        toggleCityWishlist(cityId) {
            const city = AppState.getCityById(cityId);
            if (!city) return;
            if (AppState.wishlist[cityId]) {
                delete AppState.wishlist[cityId];
                this.showToast(`已将「${city.name}」移出心愿单`, 'info');
            } else {
                AppState.wishlist[cityId] = true;
                SoundEngine.playSoftClick();
                this.showToast(`💖 已将「${city.name}」加入心愿单`, 'success');
            }
            AppState.markDirty();
            this.renderCityList();
            if (AppState.selectedCityId === cityId) {
                this.renderDetailDrawer(city);
            }
        },

        pickRandomCity() {
            const unvisited = AppState.getAllCities().filter(c => !AppState.visited[c.id]);
            const pool = unvisited.length ? unvisited : AppState.getAllCities();
            const pick = pool[Math.floor(Math.random() * pool.length)];
            if (!pick) return;
            SoundEngine.playSoftClick();
            this.selectCity(pick.id, true);
            this.showToast(`🎲 下一站灵感推荐：${pick.name}（${pick.country}）`, 'info');
        },

        setAddCityMode(active) {
            AppState.addCityMode = active;
            document.getElementById('addCityBanner').classList.toggle('hidden', !active);
            document.getElementById('mapCanvas').classList.toggle('add-mode', active);
            document.getElementById('addCityIcon').className = active
                ? 'fa-solid fa-map-pin text-amber-300 animate-bounce'
                : (AppState.dataMode === 'airport' ? 'fa-solid fa-location-crosshairs text-cyan-300' : 'fa-solid fa-map-pin text-emerald-400');
            const banner = document.querySelector('#addCityBanner span');
            if (banner) banner.textContent = AppState.dataMode === 'airport' ? '点击地图上的位置拾取机场坐标' : '点击地图上的位置拾取坐标';
        },

        openCustomCityModal(lon = null, lat = null) {
            if (AppState.dataMode === 'airport') { this.openCustomAirportModal(lon, lat); return; }
            const hasCoords = Number.isFinite(Number(lon)) && Number.isFinite(Number(lat)) && lon !== null && lat !== null;
            AppState.pendingCoords = hasCoords ? [Number(lon), Number(lat)] : null;
            document.getElementById('customLonInput').value = hasCoords ? String(Number(lon)) : '';
            document.getElementById('customLatInput').value = hasCoords ? String(Number(lat)) : '';
            document.getElementById('customCoordsDisplay').textContent = hasCoords
                ? GeoUtils.formatCoords(Number(lon), Number(lat))
                : '请输入经纬度，或从地图拾取';
            document.getElementById('customNameInput').value = '';
            document.getElementById('customEnInput').value = '';
            document.getElementById('customCountryInput').value = '';
            document.getElementById('customIsoInput').value = '';
            this.autoCustomIsoValue = '';
            document.getElementById('customContinentSelect').value = (hasCoords && Number(lat) <= -60) ? '南极洲' : '亚洲';
            this.populateCustomCountrySuggestions();
            document.getElementById('customMarkVisitedCheck').checked = true;
            document.getElementById('customCityModal').classList.remove('hidden');
            setTimeout(() => document.getElementById('customNameInput').focus(), 60);
        },

        refreshCustomCoordsPreview() {
            const lonRaw = document.getElementById('customLonInput').value.trim();
            const latRaw = document.getElementById('customLatInput').value.trim();
            const display = document.getElementById('customCoordsDisplay');
            if (!lonRaw || !latRaw) {
                AppState.pendingCoords = null;
                display.textContent = '请输入完整经纬度';
                return;
            }
            const lon = Number(lonRaw);
            const lat = Number(latRaw);
            if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < -180 || lon > 180 || lat < -90 || lat > 90) {
                AppState.pendingCoords = null;
                display.textContent = '坐标超出有效范围';
                return;
            }
            AppState.pendingCoords = [lon, lat];
            display.textContent = GeoUtils.formatCoords(lon, lat);
        },

        populateCustomCountrySuggestions() {
            const datalist = document.getElementById('customCountryOptions');
            if (!datalist) return;
            const countries = Array.from(new Set(AppState.getAllCities().map(c => String(c.country || '').trim()).filter(Boolean)))
                .sort((a, b) => a.localeCompare(b, 'zh-CN'));
            datalist.innerHTML = '';
            for (const country of countries) {
                const option = document.createElement('option');
                option.value = country;
                datalist.appendChild(option);
            }
        },

        tryInferCustomIso() {
            const country = document.getElementById('customCountryInput').value.trim();
            const isoInput = document.getElementById('customIsoInput');
            const currentValue = isoInput.value.trim();
            if (currentValue && currentValue !== this.autoCustomIsoValue) return;
            if (currentValue === this.autoCustomIsoValue) isoInput.value = '';
            this.autoCustomIsoValue = '';
            if (country === '南极洲' || country.toLowerCase() === 'antarctica') {
                this.autoCustomIsoValue = '010';
                isoInput.value = '010';
                document.getElementById('customContinentSelect').value = '南极洲';
                return;
            }
            const match = CITY_DATABASE.find(c => String(c.country || '').trim().toLowerCase() === country.toLowerCase() && c.iso);
            if (match) {
                this.autoCustomIsoValue = String(match.iso).padStart(3, '0');
                isoInput.value = this.autoCustomIsoValue;
                if (match.continent) document.getElementById('customContinentSelect').value = match.continent;
            }
        },

        closeCustomCityModal() {
            this.closeModalById('customCityModal');
        },

        confirmAddCustomCity() {
            const name = document.getElementById('customNameInput').value.trim();
            const en = document.getElementById('customEnInput').value.trim() || name;
            const country = document.getElementById('customCountryInput').value.trim();
            const continent = document.getElementById('customContinentSelect').value;
            const lonRaw = document.getElementById('customLonInput').value.trim();
            const latRaw = document.getElementById('customLatInput').value.trim();
            const isoRaw = document.getElementById('customIsoInput').value.trim();

            if (!name) {
                this.showToast('请输入自定义城市名称', 'warning');
                document.getElementById('customNameInput').focus();
                return;
            }
            if (!country) {
                this.showToast('请输入国家 / 地区名称，以便加入对应国家列表', 'warning');
                document.getElementById('customCountryInput').focus();
                return;
            }
            if (!lonRaw || !latRaw) {
                this.showToast('请填写经度和纬度，或先在地图上拾取坐标', 'warning');
                return;
            }
            const lon = Number(lonRaw);
            const lat = Number(latRaw);
            if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
                this.showToast('经度必须在 -180° 到 180° 之间', 'warning');
                document.getElementById('customLonInput').focus();
                return;
            }
            if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
                this.showToast('纬度必须在 -90° 到 90° 之间', 'warning');
                document.getElementById('customLatInput').focus();
                return;
            }
            if (isoRaw && !/^\d{1,3}$/.test(isoRaw)) {
                this.showToast('国家数字代码应为 1 至 3 位数字，例如日本 392', 'warning');
                document.getElementById('customIsoInput').focus();
                return;
            }

            const inferred = CITY_DATABASE.find(c => String(c.country || '').trim().toLowerCase() === country.toLowerCase() && c.iso);
            const fallbackIso = /台湾|taiwan/i.test(country) ? '158'
                : (/香港|hong\s*kong/i.test(country) ? '344'
                : (/澳门|macau|macao/i.test(country) ? '446'
                : String(AIRPORT_COUNTRY_ISO[country] || AIRPORT_COUNTRY_ISO[country.toLowerCase()] || '')));
            const iso = isoRaw ? isoRaw.padStart(3, '0') : (continent === '南极洲' ? '010' : (inferred ? String(inferred.iso).padStart(3, '0') : fallbackIso));
            const markVisited = document.getElementById('customMarkVisitedCheck').checked;
            const tz = GeoUtils.estimateCityTimezoneByCountry(country, lon, lat);
            const newCity = {
                id: 'custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
                name, en, country, iso, continent, lon, lat, tz,
                custom: true,
                kw: `${name} ${en} ${country} ${continent} 自定义`
            };

            AppState.customCities.unshift(newCity);
            AppState.searchQuery = '';
            AppState.statusFilter = 'all';
            AppState.continentFilter = continent;
            AppState.countryFilter = country;
            AppState.listLimit = Math.max(AppState.listLimit, 120);
            document.getElementById('citySearchInput').value = '';
            document.getElementById('btnClearSearch').classList.add('hidden');
            document.querySelectorAll('.status-tab').forEach(btn => {
                const active = btn.dataset.status === 'all';
                btn.className = active
                    ? 'status-tab py-1.5 rounded-lg bg-amber-400 text-slate-950 font-semibold transition'
                    : 'status-tab py-1.5 rounded-lg hover:bg-white/10 transition';
            });
            this.syncContinentPills();
            this.updateCountryFilterOptions();
            this.closeCustomCityModal();
            this.setAddCityMode(false);
            this.updateHeaderMeta();
            this.updateStats();

            if (markVisited) {
                this.toggleCityVisited(newCity.id, true);
            } else {
                AppState.markDirty();
                this.renderCityList();
            }
            this.selectCity(newCity.id, true);
            this.showToast(`已将「${name}」加入「${continent} · ${country}」列表`, 'success');
        },

        showTooltip(city, x, y) {
            const tip = document.getElementById('hoverTooltip');
            const isVisited = Boolean(AppState.visited[city.id]);
            const isWish = Boolean(AppState.wishlist[city.id]);
            const isHome = AppState.homeCityId === city.id;

            document.getElementById('tooltipName').textContent = city.name;
            document.getElementById('tooltipSub').textContent = `${city.country} · ${GeoUtils.formatCoords(city.lon, city.lat)}`;

            const dot = document.getElementById('tooltipDot');
            const status = document.getElementById('tooltipStatus');
            if (isHome) {
                dot.className = 'w-2 h-2 rounded-full bg-emerald-400 shrink-0';
                status.textContent = '出发大本营';
                status.className = 'text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 shrink-0';
            } else if (isVisited) {
                dot.className = 'w-2 h-2 rounded-full bg-amber-400 shrink-0';
                status.textContent = '已点亮';
                status.className = 'text-[10px] px-1.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 shrink-0';
            } else if (isWish) {
                dot.className = 'w-2 h-2 rounded-full bg-pink-400 shrink-0';
                status.textContent = '心愿单';
                status.className = 'text-[10px] px-1.5 py-0.5 rounded-full bg-pink-400/20 text-pink-300 shrink-0';
            } else {
                dot.className = 'w-2 h-2 rounded-full bg-slate-400 shrink-0';
                status.textContent = '未探索';
                status.className = 'text-[10px] px-1.5 py-0.5 rounded-full bg-slate-500/25 text-slate-300 shrink-0';
            }

            const polaroidBox = document.getElementById('tooltipPolaroid');
            const photo = isVisited ? AppState.getCityLatestPhoto(city.id) : null;
            if (photo && photo.dataUrl) {
                document.getElementById('tooltipPolaroidImg').src = photo.dataUrl;
                document.getElementById('tooltipPolaroidCap').textContent = photo.caption || (photo.date ? `${city.name} · ${photo.date}` : city.name);
                polaroidBox.classList.remove('hidden');
            } else {
                polaroidBox.classList.add('hidden');
            }

            tip.classList.remove('hidden');
            const left = Math.min(window.innerWidth - 255, x + 14);
            const top = Math.max(12, photo ? y - 165 : y - 54);
            tip.style.left = `${left}px`;
            tip.style.top = `${top}px`;
        },

        hideTooltip() {
            document.getElementById('hoverTooltip').classList.add('hidden');
        },

        // 检查当前是否有全屏遮罩弹窗处于开启状态（开启时自动休眠底层 60fps Canvas 绘制，显著降低 GPU/风扇功耗）
        hasOpenBlockingModal() {
            const blockingIds = [
                'exportModal', 'routeModal', 'airportRouteModal', 'provinceAtlasModal',
                'achievementsModal', 'photoGalleryModal',
                'boardingPassModal', 'passportModal', 'wrappedModal', 'flightChartsModal',
                'duplicateFlightsModal', 'boardingPassWalletModal', 'photoLightboxModal',
                'aviationGalleryModal', 'aircraftAtlasModal', 'reunionAircraftModal',
                'passportStampDetailModal', 'tripTimelineModal', 'activityHeatmapModal',
                'themeCollectionsModal', 'themeStampDetailModal', 'customCollectionModal', 'customColItemModal',
                'allFlightsFullscreenModal', 'tripManagerModal', 'tripEditModal',
                'tripPlannerBudgetModal', 'mapLaunchPickerModal', 'travelPhotobookModal', 'globalSearchModal',
                'customCityModal', 'flightModal', 'customAirportModal'
            ];
            for (const id of blockingIds) {
                const el = document.getElementById(id);
                if (el && !el.classList.contains('hidden')) return true;
            }
            return false;
        },

        openConfirm(title, message, onConfirm) {
            document.getElementById('confirmTitle').textContent = title;
            document.getElementById('confirmMessage').textContent = message;
            this.confirmCallback = onConfirm;
            document.getElementById('confirmModal').classList.remove('hidden');
        },

        showToast(msg, type = 'info', opts = {}) {
            const container = document.getElementById('toastContainer');
            const toast = document.createElement('div');
            const colorMap = {
                success: 'border-emerald-400/45 text-emerald-200',
                warning: 'border-amber-400/50 text-amber-200',
                info: 'border-sky-400/45 text-sky-100'
            };
            const iconMap = {
                success: 'fa-circle-check text-emerald-400',
                warning: 'fa-triangle-exclamation text-amber-400',
                info: 'fa-sparkles text-sky-400'
            };
            const canUndo = Boolean(opts.undo && UndoManager.stack.length > 0);
            const duration = canUndo ? 5500 : (opts.duration || 2700);
            toast.className = `toast-enter glass-panel px-4 py-2 rounded-2xl text-xs font-medium flex items-center gap-2.5 border pointer-events-auto ${colorMap[type] || colorMap.info}`;
            toast.innerHTML = `<i class="fa-solid ${iconMap[type] || iconMap.info}"></i><span>${this.escapeHtml(msg)}</span>${
                canUndo ? '<button type="button" class="toast-undo-btn ml-1 px-2.5 py-0.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] transition active:scale-95">撤销</button>' : ''
            }`;
            if (canUndo) {
                const btn = toast.querySelector('.toast-undo-btn');
                btn.addEventListener('click', () => {
                    toast.remove();
                    UndoManager.undoLatest();
                });
            }
            container.appendChild(toast);
            setTimeout(() => {
                if (!toast.parentElement) return;
                toast.style.opacity = '0';
                toast.style.transform = 'translateY(-6px)';
                toast.style.transition = 'all 0.25s ease';
                setTimeout(() => toast.remove(), 260);
            }, duration);
        },

        sanitizeUrl(url, allowDataImage = false) {
            const s = String(url || '').trim();
            if (!s) return '';
            if (allowDataImage && /^data:image\/(png|jpe?g|webp|gif|svg\+xml);/i.test(s)) return s;
            if (/^https?:\/\//i.test(s)) return s;
            return '';
        },

        escapeHtml(str) {
            return String(str || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        },
};
