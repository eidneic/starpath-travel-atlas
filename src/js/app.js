    /* ======================== 0. PWA Manifest 动态挂载 ======================== */
    (function setupPWA() {
        if (!/^https?:$/.test(location.protocol)) return;
        const link = document.createElement('link');
        link.rel = 'manifest';
        link.href = './manifest.webmanifest';
        document.head.appendChild(link);
    })();

    /* ======================== 8. 应用启动入口（多源等待 + 防重入 + 弱网重试/存档抢救兜底） ======================== */
    window.addEventListener('load', () => {
        const subEl = document.getElementById('loadingSubtext');
        const spinnerEl = document.getElementById('loadingSpinner') || document.querySelector('#loadingOverlay .animate-spin');
        const actionsEl = document.getElementById('loadingErrorActions');
        let attempts = 0;
        let pollTimer = null;

        const showBootFailure = (msg) => {
            if (subEl) subEl.textContent = msg;
            if (spinnerEl) spinnerEl.classList.add('hidden');
            if (actionsEl) actionsEl.classList.remove('hidden');
        };

        const runAppBoot = async (skipMap = false) => {
            if (window.__starpathBooted) return;
            window.__starpathBooted = true;
            if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
            try {
                await PhotoStore.init();
                AppState.loadFromStorage();
                AppState.pruneOrphanPhotos();
                UI.init();
                if (!skipMap && typeof d3 !== 'undefined') {
                    MapEngine.init();
                } else {
                    const overlay = document.getElementById('loadingOverlay');
                    if (overlay) overlay.classList.add('hidden', 'opacity-0', 'pointer-events-none');
                    UI.openExportModal();
                    UI.showToast('当前未加载地图组件，已进入离线本地存档与备份抢救模式', 'warning', { duration: 6000 });
                }
                if (StorageGuardian.hasCorruptedBackup) {
                    UI.showToast('检测到本地存档异常，已自动隔离保护原始数据（可在「海报/存档」中心导出或恢复历史快照）', 'warning', { duration: 6000 });
                }
                if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
                    navigator.serviceWorker.register('./sw.js').catch(() => {});
                }
            } catch (err) {
                window.__starpathBooted = false;
                console.error('星迹地图启动异常:', err);
                showBootFailure(`地图启动失败：${err?.message || '未知错误'}。可点击下方重试，或直接进入本地存档管理。`);
            }
        };

        const checkAndBoot = () => {
            if (window.__starpathBooted) return;
            if (typeof d3 !== 'undefined' && typeof topojson !== 'undefined') {
                runAppBoot(false);
                return;
            }
            attempts++;
            const stillLoadingFallback = (window.__starpathPendingFallbacks || 0) > 0;
            // 备用 CDN 仍在加载时不提前判定失败（最长宽限至 ~20 秒），避免误报
            if (stillLoadingFallback && attempts < 80) {
                if (subEl) subEl.textContent = `正在连接地图核心组件备用 CDN...（${Math.ceil(attempts / 4)}s）`;
                pollTimer = setTimeout(checkAndBoot, 250);
                return;
            }
            if (attempts < 32) {
                if (subEl) subEl.textContent = '正在等待地图核心组件就绪...';
                pollTimer = setTimeout(checkAndBoot, 250);
                return;
            }
            showBootFailure('地图核心组件加载超时或网络受阻，请点击「重试加载地图」，或先进入存档中心导出备份。');
        };

        window.addEventListener('starpath-cdn-update', () => {
            if (!window.__starpathBooted && typeof d3 !== 'undefined' && typeof topojson !== 'undefined') {
                runAppBoot(false);
            }
        });

        document.getElementById('btnBootRetry')?.addEventListener('click', () => {
            if (typeof d3 !== 'undefined' && typeof topojson !== 'undefined') {
                runAppBoot(false);
                return;
            }
            if (actionsEl) actionsEl.classList.add('hidden');
            if (spinnerEl) spinnerEl.classList.remove('hidden');
            if (subEl) subEl.textContent = '正在重新尝试连接地图核心组件...';
            attempts = 0;
            if (typeof d3 === 'undefined') {
                window.__starpathLoadFallback(null, [
                    'https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js',
                    'https://fastly.jsdelivr.net/npm/d3@7/dist/d3.min.js',
                    'https://unpkg.com/d3@7/dist/d3.min.js',
                    'https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js'
                ], true);
            }
            if (typeof topojson === 'undefined') {
                window.__starpathLoadFallback(null, [
                    'https://cdn.jsdelivr.net/npm/topojson-client@3/dist/topojson-client.min.js',
                    'https://fastly.jsdelivr.net/npm/topojson-client@3/dist/topojson-client.min.js',
                    'https://unpkg.com/topojson-client@3/dist/topojson-client.min.js',
                    'https://cdnjs.cloudflare.com/ajax/libs/topojson/3.0.2/topojson.min.js'
                ], true);
            }
            checkAndBoot();
        });

        document.getElementById('btnBootOfflineRescue')?.addEventListener('click', () => {
            runAppBoot(true);
        });

        checkAndBoot();
    });
