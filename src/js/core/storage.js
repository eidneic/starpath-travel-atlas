    /* ======================== 4. 全局状态与显式保存/本地存档管理 ======================== */
    const STORAGE_KEY = 'starpath_travel_map_save_v3';
    const BACKUP_META_KEY = 'starpath_backup_meta_v1';

    const CURRENT_ARCHIVE_VERSION = 13;

    // 损坏存档隔离抢救 & 最近 3 次本地历史快照恢复点管家（基于稳定内容指纹去重）
    const StorageGuardian = {
        RING_KEY: 'starpath_history_ring_v1',
        CORRUPT_KEY: 'starpath_corrupted_raw_v1',
        hasCorruptedBackup: false,

        isolateCorruptedRaw(rawStr, reason = '') {
            if (!rawStr) return;
            this.hasCorruptedBackup = true;
            try {
                window.localStorage.setItem(this.CORRUPT_KEY, JSON.stringify({
                    isolatedAt: new Date().toISOString(),
                    reason: String(reason || 'JSON 解析或关键字段校验异常'),
                    raw: String(rawStr)
                }));
            } catch (_) {}
        },

        getCorruptedInfo() {
            try {
                const raw = window.localStorage.getItem(this.CORRUPT_KEY);
                if (!raw) return null;
                const parsed = JSON.parse(raw);
                return (parsed && parsed.raw) ? parsed : null;
            } catch (_) { return null; }
        },

        clearCorruptedInfo() {
            this.hasCorruptedBackup = false;
            try { window.localStorage.removeItem(this.CORRUPT_KEY); } catch (_) {}
        },

        getHistorySnapshots() {
            try {
                const raw = window.localStorage.getItem(this.RING_KEY);
                const list = raw ? JSON.parse(raw) : [];
                return Array.isArray(list) ? list : [];
            } catch (_) { return []; }
        },

        // 稳定内容摘要：忽略易变时间戳，递归规范化对象键序并计算双 32 位哈希指纹，精准识别游记/日期/备注/相片注脚/档案变化
        computeSnapshotFingerprint(snap) {
            if (!snap || typeof snap !== 'object') return 'empty';
            const canonicalize = (val) => {
                if (val === null || val === undefined) return val;
                if (Array.isArray(val)) return val.map(canonicalize);
                if (typeof val === 'object') {
                    const out = {};
                    const keys = Object.keys(val).sort();
                    for (const k of keys) {
                        if (k === 'savedAt' || k === 'version') continue;
                        out[k] = canonicalize(val[k]);
                    }
                    return out;
                }
                return val;
            };
            let str = '';
            try {
                str = JSON.stringify(canonicalize(snap));
            } catch (_) {
                str = String(Object.keys(snap.visited || {}).length) + ':' + String((snap.flights || []).length);
            }
            let h1 = 0x811c9dc5;
            let h2 = 5381;
            for (let i = 0; i < str.length; i++) {
                const c = str.charCodeAt(i);
                h1 ^= c;
                h1 = Math.imul(h1, 0x01000193);
                h2 = ((h2 << 5) + h2) ^ c;
            }
            return `${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}_${str.length}`;
        },

        pushSnapshot(label = '自动恢复点') {
            if (!AppState.storageAvailable) return false;
            try {
                const snap = AppState.buildSnapshot({ includePhotos: false });
                const fingerprint = this.computeSnapshotFingerprint(snap);
                const entry = {
                    id: 'snap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                    label: String(label || '历史快照'),
                    savedAt: new Date().toISOString(),
                    citiesCount: Object.keys(snap.visited || {}).length,
                    flightsCount: (snap.flights || []).length,
                    fingerprint,
                    snap
                };
                const list = this.getHistorySnapshots();
                const latestFp = list.length > 0 ? (list[0].fingerprint || this.computeSnapshotFingerprint(list[0].snap)) : '';
                // 仅当实际业务数据内容完全一致时复用最新槽位，避免相同数据重复占满 3 个历史恢复点
                if (list.length > 0 && latestFp === fingerprint) {
                    list[0] = { ...list[0], savedAt: entry.savedAt, label: entry.label, fingerprint };
                } else {
                    list.unshift(entry);
                }
                while (list.length > 3) list.pop();
                try {
                    window.localStorage.setItem(this.RING_KEY, JSON.stringify(list));
                } catch (_) {
                    // 空间紧张时优先保留最新 1-2 份恢复点
                    while (list.length > 1) {
                        list.pop();
                        try {
                            window.localStorage.setItem(this.RING_KEY, JSON.stringify(list));
                            return true;
                        } catch (__) {}
                    }
                    return false;
                }
                return true;
            } catch (_) {
                return false;
            }
        },

        deleteSnapshot(snapId) {
            if (!snapId || !AppState.storageAvailable) return false;
            try {
                const list = this.getHistorySnapshots();
                const next = list.filter(x => x && x.id !== snapId);
                if (next.length === list.length) return false;
                window.localStorage.setItem(this.RING_KEY, JSON.stringify(next));
                // 删除历史快照后才允许回收不再被任何有效记录或剩余快照引用的孤儿图片
                if (typeof AppState !== 'undefined' && AppState.pruneOrphanPhotos) {
                    AppState.pruneOrphanPhotos();
                }
                return true;
            } catch (_) {
                return false;
            }
        }
    };

    /* ======================== 3.4 拍立得照片手账存储引擎（IndexedDB 分层索引 + 有界 LRU 原图缓存 + JSON 完整随档迁移） ======================== */
    const PhotoStore = {
        DB_NAME: 'starpath_photo_atlas_v1',
        STORE_NAME: 'photos',
        MAX_FULL_CACHE: 40, // IndexedDB 可用时内存中最多常驻的 2K 高清原图张数（LRU 自动淘汰，用时秒从 IDB 读回）
        MISSING_PLACEHOLDER: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 240'%3E%3Crect width='320' height='240' fill='%230f172a'/%3E%3Crect x='14' y='14' width='292' height='212' rx='14' fill='none' stroke='%23475569' stroke-dasharray='6 6' stroke-width='2'/%3E%3Ctext x='160' y='114' text-anchor='middle' fill='%2394a3b8' font-family='sans-serif' font-size='15' font-weight='bold'%3E图片未载入或缺失%3C/text%3E%3Ctext x='160' y='140' text-anchor='middle' fill='%2364748b' font-family='sans-serif' font-size='11'%3E可能来自轻量纯文本存档或本地缓存已清理%3C/text%3E%3C/svg%3E",
        db: null,
        idbAvailable: false,
        index: new Map(),  // photoId -> { bytes: number } 轻量元数据索引（不占大内存）
        memory: new Map(), // photoId -> full 2K dataUrl (LRU 缓存，按访问顺序维护)
        thumbs: new Map(), // photoId -> lightweight ~420px thumbnail dataUrl for smooth gallery/drawer grids
        _thumbPending: new Set(),

        _estimateDataUrlBytes(url) {
            return url ? Math.round((String(url).length * 3) / 4) : 0;
        },

        _setMemoryLRU(photoId, dataUrl) {
            if (!photoId || !dataUrl) return;
            if (this.memory.has(photoId)) this.memory.delete(photoId);
            this.memory.set(photoId, dataUrl);
            // 仅在 IndexedDB 持久化可用时执行 LRU 内存淘汰；无 IDB 时必须保留在内存避免丢失
            if (this.idbAvailable && this.db) {
                while (this.memory.size > this.MAX_FULL_CACHE) {
                    const oldestKey = this.memory.keys().next().value;
                    if (!oldestKey || oldestKey === photoId) break;
                    this.memory.delete(oldestKey);
                }
            }
        },

        async init() {
            if (!window.indexedDB) {
                this.idbAvailable = false;
                return;
            }
            try {
                this.db = await new Promise((resolve, reject) => {
                    const req = window.indexedDB.open(this.DB_NAME, 1);
                    req.onupgradeneeded = () => {
                        const db = req.result;
                        if (!db.objectStoreNames.contains(this.STORE_NAME)) {
                            db.createObjectStore(this.STORE_NAME, { keyPath: 'id' });
                        }
                    };
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => reject(req.error);
                });
                this.idbAvailable = Boolean(this.db);
                // 使用 Cursor 逐条扫描构建索引与缩略图缓存，避免无条件将数百张 2K 原图全部塞进内存
                await new Promise((resolve) => {
                    try {
                        const tx = this.db.transaction(this.STORE_NAME, 'readonly');
                        const store = tx.objectStore(this.STORE_NAME);
                        const cursorReq = store.openCursor();
                        cursorReq.onsuccess = (ev) => {
                            const cursor = ev.target.result;
                            if (!cursor) { resolve(); return; }
                            const item = cursor.value;
                            if (item && item.id && item.dataUrl) {
                                const bytes = this._estimateDataUrlBytes(item.dataUrl);
                                this.index.set(item.id, { bytes });
                                if (item.thumbUrl) {
                                    this.thumbs.set(item.id, item.thumbUrl);
                                } else {
                                    this._scheduleThumbBuild(item.id, item.dataUrl);
                                }
                                // 仅预热最多 MAX_FULL_CACHE 张热图到内存 LRU
                                if (this.memory.size < this.MAX_FULL_CACHE) {
                                    this.memory.set(item.id, item.dataUrl);
                                }
                            }
                            cursor.continue();
                        };
                        cursorReq.onerror = () => resolve();
                    } catch (_) {
                        resolve();
                    }
                });
            } catch (err) {
                this.idbAvailable = false;
                console.warn('IndexedDB 照片缓存不可用，将使用内存与 .json 存档模式:', err);
            }
        },

        has(photoId) {
            if (!photoId) return false;
            return this.index.has(photoId) || this.memory.has(photoId) || this.thumbs.has(photoId);
        },

        get(photoId) {
            if (!photoId) return '';
            const full = this.memory.get(photoId);
            if (full) {
                // 刷新 LRU 热度
                this.memory.delete(photoId);
                this.memory.set(photoId, full);
                return full;
            }
            // 若原图已被 LRU 移出内存，先同步返回缩略图避免裂图，同时后台静默预热原图
            const thumb = this.thumbs.get(photoId) || '';
            if (this.idbAvailable && this.db && this.index.has(photoId)) {
                this.getFullAsync(photoId).catch(() => {});
            }
            return thumb;
        },

        async getFullAsync(photoId) {
            if (!photoId) return '';
            const hit = this.memory.get(photoId);
            if (hit) {
                this.memory.delete(photoId);
                this.memory.set(photoId, hit);
                return hit;
            }
            if (!this.db) return this.thumbs.get(photoId) || '';
            return new Promise((resolve) => {
                try {
                    const tx = this.db.transaction(this.STORE_NAME, 'readonly');
                    const req = tx.objectStore(this.STORE_NAME).get(photoId);
                    req.onsuccess = () => {
                        const rec = req.result;
                        if (rec && rec.dataUrl) {
                            this._setMemoryLRU(photoId, rec.dataUrl);
                            if (rec.thumbUrl && !this.thumbs.has(photoId)) this.thumbs.set(photoId, rec.thumbUrl);
                            resolve(rec.dataUrl);
                        } else {
                            resolve(this.thumbs.get(photoId) || '');
                        }
                    };
                    req.onerror = () => resolve(this.thumbs.get(photoId) || '');
                } catch (_) {
                    resolve(this.thumbs.get(photoId) || '');
                }
            });
        },

        async preloadIds(ids) {
            if (!this.db || !ids) return;
            const list = [...new Set(ids)].filter(id => id && !this.memory.has(id) && this.index.has(id));
            if (!list.length) return;
            await Promise.all(list.slice(0, this.MAX_FULL_CACHE).map(id => this.getFullAsync(id)));
        },

        // 完整导出 .json 专用：直接从 IndexedDB 按需汇总原图 Map，不挤爆运行态 LRU 缓存
        async exportAllFullMap(ids = null) {
            const out = new Map();
            const targetSet = ids instanceof Set ? ids : null;
            for (const [id, url] of this.memory.entries()) {
                if (!targetSet || targetSet.has(id)) out.set(id, url);
            }
            if (!this.db) return out;
            const missing = [];
            const sourceIds = targetSet ? [...targetSet] : [...this.index.keys()];
            for (const id of sourceIds) {
                if (!out.has(id) && this.index.has(id)) missing.push(id);
            }
            if (!missing.length) return out;
            await new Promise((resolve) => {
                try {
                    const tx = this.db.transaction(this.STORE_NAME, 'readonly');
                    const store = tx.objectStore(this.STORE_NAME);
                    let pending = missing.length;
                    for (const id of missing) {
                        const req = store.get(id);
                        req.onsuccess = () => {
                            if (req.result && req.result.dataUrl) out.set(id, req.result.dataUrl);
                            if (--pending === 0) resolve();
                        };
                        req.onerror = () => {
                            if (--pending === 0) resolve();
                        };
                    }
                } catch (_) {
                    resolve();
                }
            });
            return out;
        },

        getStats() {
            const count = this.index.size > 0 ? this.index.size : this.memory.size;
            return {
                count,
                totalBytes: this.estimateTotalBytes(),
                cachedFull: this.memory.size,
                cachedThumbs: this.thumbs.size
            };
        },

        // 画廊与手账网格优先读取轻量缩略图，后台空闲自动生成并写回 IndexedDB，点击大图灯箱时才读取 2K 原片
        getThumb(photoId) {
            if (!photoId) return '';
            const hit = this.thumbs.get(photoId);
            if (hit) return hit;
            const full = this.memory.get(photoId) || '';
            if (full && !this._thumbPending.has(photoId)) {
                this._scheduleThumbBuild(photoId, full);
            }
            return full;
        },

        _scheduleThumbBuild(photoId, dataUrl) {
            if (!photoId || !dataUrl || this._thumbPending.has(photoId)) return;
            this._thumbPending.add(photoId);
            const run = () => {
                const img = new Image();
                img.onload = () => {
                    try {
                        const maxSide = 420;
                        const w = img.naturalWidth || img.width || 1;
                        const h = img.naturalHeight || img.height || 1;
                        if (Math.max(w, h) <= maxSide) {
                            this.thumbs.set(photoId, dataUrl);
                        } else {
                            const ratio = maxSide / Math.max(w, h);
                            const cw = Math.max(1, Math.round(w * ratio));
                            const ch = Math.max(1, Math.round(h * ratio));
                            const cv = document.createElement('canvas');
                            cv.width = cw; cv.height = ch;
                            const c = cv.getContext('2d');
                            c.imageSmoothingEnabled = true;
                            c.imageSmoothingQuality = 'high';
                            c.drawImage(img, 0, 0, cw, ch);
                            const thumbUrl = cv.toDataURL('image/jpeg', 0.80);
                            this.thumbs.set(photoId, thumbUrl);
                            if (this.db && this.index.has(photoId)) {
                                try {
                                    const tx = this.db.transaction(this.STORE_NAME, 'readwrite');
                                    tx.objectStore(this.STORE_NAME).put({ id: photoId, dataUrl, thumbUrl });
                                } catch (_) {}
                            }
                        }
                    } catch (_) {}
                    this._thumbPending.delete(photoId);
                };
                img.onerror = () => this._thumbPending.delete(photoId);
                img.src = dataUrl;
            };
            if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1500 });
            else setTimeout(run, 60);
        },

        put(photoId, dataUrl, thumbUrl = '') {
            if (!photoId || !dataUrl) return;
            this.index.set(photoId, { bytes: this._estimateDataUrlBytes(dataUrl) });
            this._setMemoryLRU(photoId, dataUrl);
            if (thumbUrl) this.thumbs.set(photoId, thumbUrl);
            else this._scheduleThumbBuild(photoId, dataUrl);
            if (!this.db) return;
            try {
                const tx = this.db.transaction(this.STORE_NAME, 'readwrite');
                tx.onabort = () => {
                    const errName = tx.error?.name || '';
                    if (typeof AppState !== 'undefined') {
                        AppState.lastStorageError = errName === 'QuotaExceededError' ? 'IndexedDB 图片存储空间已满' : 'IndexedDB 图片写入中止';
                    }
                    if (typeof UI !== 'undefined' && UI.showToast) {
                        UI.showToast(errName === 'QuotaExceededError' ? '浏览器图片存储空间已满！请导出 .json 完整存档备份并清理无用照片' : 'IndexedDB 高清图库写入受阻，建议及时导出 .json 完整存档', 'warning');
                    }
                };
                tx.onerror = () => {
                    if (typeof AppState !== 'undefined') AppState.lastStorageError = 'IndexedDB 图片写入失败';
                    if (typeof UI !== 'undefined' && UI.showToast) {
                        UI.showToast('图片写入本地数据库失败，请及时下载 .json 完整存档防丢', 'warning');
                    }
                };
                tx.objectStore(this.STORE_NAME).put({ id: photoId, dataUrl, thumbUrl: thumbUrl || this.thumbs.get(photoId) || '' });
            } catch (_) {}
        },

        remove(photoId) {
            if (!photoId) return;
            this.index.delete(photoId);
            this.memory.delete(photoId);
            this.thumbs.delete(photoId);
            if (!this.db) return;
            try {
                const tx = this.db.transaction(this.STORE_NAME, 'readwrite');
                tx.objectStore(this.STORE_NAME).delete(photoId);
            } catch (_) {}
        },

        clearAll() {
            this.index.clear();
            this.memory.clear();
            this.thumbs.clear();
            if (!this.db) return;
            try {
                const tx = this.db.transaction(this.STORE_NAME, 'readwrite');
                tx.objectStore(this.STORE_NAME).clear();
            } catch (_) {}
        },

        pruneOrphans(keepIds) {
            if (!(keepIds instanceof Set)) return 0;
            let removed = 0;
            const allKeys = new Set([...this.index.keys(), ...this.memory.keys(), ...this.thumbs.keys()]);
            const toDelete = [];
            for (const id of allKeys) {
                if (!keepIds.has(id)) toDelete.push(id);
            }
            for (const id of toDelete) {
                this.remove(id);
                removed++;
            }
            return removed;
        },

        estimateTotalBytes(activeIds = null) {
            let bytes = 0;
            if (activeIds instanceof Set) {
                for (const id of activeIds) {
                    const meta = this.index.get(id);
                    if (meta && Number.isFinite(meta.bytes)) {
                        bytes += meta.bytes;
                    } else {
                        const url = this.memory.get(id);
                        if (url) bytes += this._estimateDataUrlBytes(url);
                    }
                }
                return bytes;
            }
            if (this.index.size > 0) {
                for (const meta of this.index.values()) bytes += (meta?.bytes || 0);
                return bytes;
            }
            for (const url of this.memory.values()) {
                bytes += this._estimateDataUrlBytes(url);
            }
            return bytes;
        },

        // 轻度微对比度锐化卷积（消除大图缩采样产生的发虚感，保留胶片细节）
        applySubtleSharpen(ctx, w, h, amount = 0.16) {
            if (w < 64 || h < 64 || amount <= 0) return;
            try {
                const src = ctx.getImageData(0, 0, w, h);
                const out = ctx.createImageData(w, h);
                const s = src.data, d = out.data;
                d.set(s);
                const row = w * 4;
                for (let y = 1; y < h - 1; y++) {
                    let idx = (y * w + 1) * 4;
                    for (let x = 1; x < w - 1; x++, idx += 4) {
                        for (let c = 0; c < 3; c++) {
                            const center = s[idx + c];
                            const lap = 4 * center - s[idx - 4 + c] - s[idx + 4 + c] - s[idx - row + c] - s[idx + row + c];
                            const val = center + lap * amount;
                            d[idx + c] = val < 0 ? 0 : (val > 255 ? 255 : val);
                        }
                    }
                }
                ctx.putImageData(out, 0, 0);
            } catch (_) {}
        },

        // 高清多级渐进缩采样（2K 长边 <= 2048px + 高质量重采样 + 微锐化补偿 + 0.92 高画质编码）
        compressFile(file, maxEdge = 2048, quality = 0.92) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onerror = () => reject(new Error('读取图片失败'));
                reader.onload = (ev) => {
                    const rawDataUrl = ev.target.result;
                    const img = new Image();
                    img.onerror = () => reject(new Error('解析图片格式失败'));
                    img.onload = () => {
                        const origW = img.naturalWidth || img.width;
                        const origH = img.naturalHeight || img.height;
                        // 若原图已在高清阈值内且文件体积合理（<= 2.2 MB），直接无损保留原图编码以获得 100% 原片画质
                        if (origW <= maxEdge && origH <= maxEdge && file && file.size > 0 && file.size <= 2.2 * 1024 * 1024 && /^data:image\/(jpeg|jpg|webp|png)/i.test(rawDataUrl)) {
                            resolve(rawDataUrl);
                            return;
                        }
                        let w = origW;
                        let h = origH;
                        if (w > maxEdge || h > maxEdge) {
                            if (w >= h) { h = Math.round((h * maxEdge) / w); w = maxEdge; }
                            else { w = Math.round((w * maxEdge) / h); h = maxEdge; }
                        }
                        w = Math.max(1, w);
                        h = Math.max(1, h);

                        // 多级渐进二分缩采样，彻底消除高像素相机直出图一步缩放带来的锯齿与涂抹感
                        let curCanvas = document.createElement('canvas');
                        let curW = origW, curH = origH;
                        if (curW > w * 1.9 || curH > h * 1.9) {
                            curW = Math.max(w, Math.round(curW * 0.5));
                            curH = Math.max(h, Math.round(curH * 0.5));
                            curCanvas.width = curW;
                            curCanvas.height = curH;
                            const sctx = curCanvas.getContext('2d');
                            sctx.imageSmoothingEnabled = true;
                            sctx.imageSmoothingQuality = 'high';
                            sctx.drawImage(img, 0, 0, curW, curH);
                            while (curW > w * 1.9 || curH > h * 1.9) {
                                const nextW = Math.max(w, Math.round(curW * 0.5));
                                const nextH = Math.max(h, Math.round(curH * 0.5));
                                const nextCanvas = document.createElement('canvas');
                                nextCanvas.width = nextW;
                                nextCanvas.height = nextH;
                                const nctx = nextCanvas.getContext('2d');
                                nctx.imageSmoothingEnabled = true;
                                nctx.imageSmoothingQuality = 'high';
                                nctx.drawImage(curCanvas, 0, 0, curW, curH, 0, 0, nextW, nextH);
                                curCanvas = nextCanvas;
                                curW = nextW;
                                curH = nextH;
                            }
                        } else {
                            curCanvas = null;
                        }

                        const canvas = document.createElement('canvas');
                        canvas.width = w;
                        canvas.height = h;
                        const ctx = canvas.getContext('2d');
                        ctx.imageSmoothingEnabled = true;
                        ctx.imageSmoothingQuality = 'high';
                        if (curCanvas) {
                            ctx.drawImage(curCanvas, 0, 0, curW, curH, 0, 0, w, h);
                        } else {
                            ctx.drawImage(img, 0, 0, w, h);
                        }
                        // 对发生明显缩放的照片补充轻微锐化，使建筑线条、文字与风景纹理更通透锐利
                        if (origW > w * 1.25 || origH > h * 1.25) {
                            this.applySubtleSharpen(ctx, w, h, 0.15);
                        }
                        let dataUrl = canvas.toDataURL('image/webp', quality);
                        if (!dataUrl.startsWith('data:image/webp')) {
                            dataUrl = canvas.toDataURL('image/jpeg', quality);
                        }
                        resolve(dataUrl);
                    };
                    img.src = rawDataUrl;
                };
                reader.readAsDataURL(file);
            });
        }
    };

    /* ======================== 3.5 误操作保护撤销栈（UndoManager · 轻量引用零拷贝图片） ======================== */
    const UndoManager = {
        stack: [],
        maxSize: 12,
        record(label) {
            try {
                // 仅保存轻量元数据与 photoId 引用，不重复拷贝 2K Base64 大图，避免连续操作撑爆内存
                const snap = AppState.buildSnapshot({ includePhotos: false });
                this.stack.push({
                    label,
                    snap,
                    selectedCityId: AppState.selectedCityId,
                    selectedAirportId: AppState.selectedAirportId,
                    createdAt: Date.now()
                });
                if (this.stack.length > this.maxSize) {
                    this.stack.shift();
                    AppState.pruneOrphanPhotos();
                }
            } catch (_) {}
        },
        undoLatest() {
            const entry = this.stack.pop();
            if (!entry) return false;
            AppState.applyImportedData(entry.snap, false);
            AppState.markDirty();
            AppState.pruneOrphanPhotos();
            UI.syncDataModeLayout();
            UI.applyThemeVisuals();
            UI.updateHeaderMeta();
            UI.updateStats();
            UI.updateToolbarStates();
            UI.updateCountryFilterOptions();
            UI.renderCityList();
            UI.renderAirportSidebar();
            if (AppState.dataMode === 'city' && entry.selectedCityId && AppState.getCityById(entry.selectedCityId)) {
                UI.selectCity(entry.selectedCityId, false);
            } else if (AppState.dataMode === 'airport' && entry.selectedAirportId && AppState.getAirportById(entry.selectedAirportId)) {
                UI.openAirportDetailDrawer(entry.selectedAirportId);
            }
            SoundEngine.playSoftClick();
            UI.showToast(`已撤销：${entry.label}`, 'success');
            return true;
        }
    };

    const AppState = {
        visited: {},
        wishlist: {},
        customCities: [],
        routePlan: null,
        routeTransports: null, // 与手动 routePlan 对齐的各段出行方式
        dataMode: 'city',
        flights: [],
        customAircraftModels: [],
        customAirports: [],
        baseAirportIds: [],
        airportStatsYear: 'all',
        flightRoutePlan: null,
        selectedAirportId: null,
        editingAirportId: null,
        mapCenterMode: 'pacific', // 'pacific' (150°E 中国/亚太视角) | 'atlantic' (15°E 传统视角)
        _orderedFlightsCache: null,
        _orderedFlightsSignature: '',
        _flightDataVersion: 0,
        _orderedFlightsCacheVersion: -1,
        _filteredFlightsCache: null,
        _usedAirportsCache: null,
        _airportVisitedIsoCache: null,
        _airportVisitedProvinceCache: null,
        _mapVisitedCityCache: null,
        _visitedIsoCache: null,
        _visitedProvinceCache: null,
        _storageDebounceTimer: null,
        tripFilter: 'all',
        cityTripFilter: 'all',
        editingFlightId: null,
        homeCityId: 'cn_shanghai',
        theme: 'night',
        arcMode: 'chrono',
        themeParkCheckins: {}, // 旧版兼容：{ [parkId]: { date, note } }
        themeStampRecords: {}, // 集邮册全项目多次到访记录与专属照片：{ [stampKey]: { visits: [{ id, date, note, photos: [{id, caption}] }] } }
        customThemeCollections: [], // 用户自定义主题集邮册：[{ key, name, icon, desc, items: [{ id, title, region, subtitle, cityId, airportIata }] }]
        trips: [], // 独立旅行管理实体：[{ id, title, destination, startDate, endDate, status, notes, dailyLogs: [] }]
        travelPlans: [], // 旅行计划与预算表：[{ id, tripId, title, destination, startDate, endDate, currency, totalBudget, travelers, costViewMode, items: [], todos: [], docs: [], packing: [] }]
        photobookCustomCovers: {}, // 纪念册首页与尾页自定义照片：{ [sourceKey]: { coverPhotos: [{id, caption}], backPhotos: [{id, caption}] } }
        airportArcsVisible: true,
        solarTerminator: true,
        syncFlightToCity: true,
        airportArcColorMode: 'heat', // 'heat' (热力流光) | 'airline' (航司涂装色)
        airportHeatCenterCityId: 'cn_shanghai',
        focusedAirlineName: '', // 航司涂装图例单击聚焦过滤，空字符串代表展示全部航司
        bpPassengerName: 'STARPATH TRAVELER',
        bpDefaultStyle: 'airline',
        airportSearchQuery: '',
        airportSortBy: 'date_desc',
        airportExtraFilter: 'all',
        backupMeta: {
            editsSinceExport: 0,
            lastExportAt: null,
            dismissedAtCount: -1
        },
        soundEnabled: true,
        selectedCityId: null,
        activeJournalCityId: null,
        journalVisitIndex: 0,
        hoveredCityId: null,
        searchQuery: '',
        statusFilter: 'all',
        continentFilter: 'all',
        countryFilter: 'all',
        listLimit: 120,
        addCityMode: false,
        pendingCoords: null,
        isDirty: false,
        lastSavedAt: null,
        lastAutoSavedAt: null,
        lastStorageError: '',
        _storageErrorNotified: false,
        storageAvailable: true,
        initialDemoArchive: null,
        timeMachine: {
            active: false,
            paused: false,
            timerId: null,
            list: [],
            index: 0,
            speed: 1,
            mode: 'city',
            stepStartedAt: 0,
            stepElapsed: 0,
            stepTotalMs: 2600,
            year: 'all',
            trip: 'all',
            effectTimerId: null,
            lastValidYear: 'all',
            lastValidTrip: 'all'
        },

        getAllCities() {
            const seen = new Set();
            return [...CITY_DATABASE, ...(this.customCities || [])].filter(city => {
                if (!city || !city.id || seen.has(city.id)) return false;
                seen.add(city.id); return true;
            });
        },

        getCityById(id) {
            if (!id) return null;
            return CITY_DATABASE.find(c => c.id === id) || (this.customCities || []).find(c => c.id === id) || null;
        },

        getAirportHeatCenterCity(id = this.airportHeatCenterCityId) {
            const city = this.getCityById(id);
            return city && Number.isFinite(city.lon) && Number.isFinite(city.lat)
                ? city
                : this.getCityById('cn_shanghai');
        },

        getAllAirports() {
            return AIRPORT_DATABASE.concat(this.customAirports || []);
        },

        getAirportById(id) {
            return this.getAllAirports().find(a => a.id === id) || null;
        },

        getAirportContinent(airport) {
            if (!airport) return '';
            const country = String(airport.country || '').trim();
            const countryKey = country.toLocaleLowerCase();
            if (country === '南极洲' || countryKey === 'antarctica' || Number(airport.lat) <= -60) return '南极洲';
            const isoRaw = AIRPORT_COUNTRY_ISO[country] || AIRPORT_COUNTRY_ISO[countryKey] || '';
            const iso = this.normalizeIso(isoRaw);
            const groups = {
                '亚洲': new Set(['156','392','410','702','458','764','360','608','704','116','418','104','096','356','144','524','050','634','682','792','784','344','446','462','268','398','860','400','512']),
                '欧洲': new Set(['208','826','250','528','276','756','040','203','616','724','380','056','300','578','372','752','246','620','352','348']),
                '北美洲': new Set(['124','484','840']),
                '南美洲': new Set(['076','032','152','604','170']),
                '非洲': new Set(['710','818','504','404','231']),
                '大洋洲': new Set(['036','554','242']),
                '南极洲': new Set(['010'])
            };
            if (iso === '643') {
                const lon = Number(airport.lon);
                if (Number.isFinite(lon)) return lon < 60 ? '欧洲' : '亚洲';
            }
            for (const [continent, codes] of Object.entries(groups)) if (codes.has(iso)) return continent;

            const cities = this.getAllCities();
            const countryMatch = cities.find(city =>
                String(city.country || '').trim().toLocaleLowerCase() === countryKey && city.continent
            );
            if (countryMatch) return countryMatch.continent;
            return '';
        },

        getFilteredFlights() {
            const ordered = this.getOrderedFlights();
            const year = String(this.airportStatsYear || 'all');
            const trip = String(this.tripFilter || 'all');
            const signature = `${year}|${trip}|${this._orderedFlightsSignature}`;
            if (this._filteredFlightsCache && this._filteredFlightsCache.signature === signature) return this._filteredFlightsCache.items;
            const items = ordered.filter(f => (year === 'all' || String(f.date || '').slice(0, 4) === year) && (trip === 'all' || String(f.tripLabel || '') === trip));
            this._filteredFlightsCache = { signature, items };
            return items;
        },

        getTripLabels(mode = 'airport') {
            const labels = new Set();
            if (mode === 'airport') {
                for (const f of this.flights || []) if (String(f.tripLabel || '').trim()) labels.add(String(f.tripLabel).trim());
            } else {
                for (const record of Object.values(this.visited || {})) {
                    for (const visit of (record.visits || [])) if (String(visit.tripLabel || '').trim()) labels.add(String(visit.tripLabel).trim());
                }
            }
            return [...labels].sort((a,b)=>a.localeCompare(b,'zh-CN'));
        },

        getFilteredVisitEvents(trip = this.cityTripFilter || 'all') {
            const events = this.getOrderedVisitEvents();
            return trip === 'all' ? events : events.filter(event => String(event.visit?.tripLabel || '') === trip);
        },

        getMapVisitedCities() {
            const trip = this.cityTripFilter || 'all';
            if (this._mapVisitedCityCache && this._mapVisitedCityCache.trip === trip) return this._mapVisitedCityCache.items;
            const events = this.getFilteredVisitEvents(trip);
            const ids = new Set(events.map(event => event.city.id));
            const items = trip === 'all'
                ? this.getAllCities().filter(city => this.visited[city.id])
                : this.getAllCities().filter(city => ids.has(city.id));
            this._mapVisitedCityCache = { trip, items };
            return items;
        },

        getUsedAirports(includeBase = true, ignoreFilters = false) {
            const base = includeBase && (ignoreFilters || (this.airportStatsYear === 'all' && (this.tripFilter || 'all') === 'all')) ? (this.baseAirportIds || []).join(',') : '';
            const key = `${this._flightDataVersion}|${ignoreFilters ? 'ALL' : this.airportStatsYear}|${ignoreFilters ? 'ALL' : this.tripFilter}|${base}`;
            if (!ignoreFilters && this._usedAirportsCache && this._usedAirportsCache.key === key) return this._usedAirportsCache.items;
            const ids = new Set();
            const srcFlights = ignoreFilters ? (this.flights || []) : this.getFilteredFlights();
            for (const f of srcFlights) {
                if (f.fromAirportId) ids.add(f.fromAirportId);
                if (f.toAirportId) ids.add(f.toAirportId);
                if (f.stopoverAirportId) ids.add(f.stopoverAirportId);
            }
            if (base) for (const id of this.baseAirportIds || []) ids.add(id);
            const items = [...ids].map(id => this.getAirportById(id)).filter(Boolean);
            if (!ignoreFilters) this._usedAirportsCache = { key, items };
            return items;
        },

        getOrderedFlights() {
            const flights = this.flights || [];
            const planSignature = Array.isArray(this.flightRoutePlan) ? this.flightRoutePlan.join(',') : 'auto';
            const signature = `${this._flightDataVersion}|${planSignature}`;
            if (this._orderedFlightsCache && this._orderedFlightsCacheSignature === signature) return [...this._orderedFlightsCache];
            const stamp = f => {
                const v = `${f.date || '9999-99-99'}T${f.time || '23:59'}`;
                const n = Date.parse(v);
                return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
            };
            const chronological = [...flights].sort((a, b) => stamp(a) - stamp(b) || String(a.id).localeCompare(String(b.id)));
            let ordered = chronological;
            if (Array.isArray(this.flightRoutePlan)) {
                const byId = new Map(flights.map(f => [String(f.id), f]));
                const used = new Set();
                ordered = [];
                for (const id of this.flightRoutePlan) {
                    const f = byId.get(String(id));
                    if (f && !used.has(String(id))) { ordered.push(f); used.add(String(id)); }
                }
                for (const f of chronological) if (!used.has(String(f.id))) ordered.push(f);
            }
            this._orderedFlightsCache = ordered;
            this._orderedFlightsSignature = signature;
            this._orderedFlightsCacheVersion = this._flightDataVersion;
            this._orderedFlightsCacheSignature = signature;
            return [...ordered];
        },

        // 城市模式中国 34 省级行政区集合（含港澳台、近海岛屿与填海边界容错）
        getVisitedProvinceSet(opts = {}) {
            const ignoreTrip = Boolean(opts.ignoreTripFilter);
            if (!ignoreTrip && this._visitedProvinceCache) return new Set(this._visitedProvinceCache);
            const out = new Set();
            const cities = ignoreTrip ? this.getAllCities().filter(c => this.visited[c.id]) : this.getMapVisitedCities();
            for (const city of cities) {
                if (!ProvinceHelper.isChineseTarget(city.iso, city.country)) continue;
                const code = ProvinceHelper.resolveProvinceCode(city.lon, city.lat, city);
                if (code && ProvinceHelper.byCode.has(code)) out.add(code);
            }
            if (!ignoreTrip) this._visitedProvinceCache = [...out];
            return out;
        },

        // 机场模式中国 34 省级行政区集合（支持 HKG 赤鱲角、MFM 澳门填海跑道等精确归位）
        getAirportVisitedProvinceSet(opts = {}) {
            const ignoreFilters = Boolean(opts.ignoreFilters);
            const features = MapEngine.chinaProvinceContainsFeatures || MapEngine.chinaProvinceFeatures || [];
            const key = `${this._flightDataVersion}|${ignoreFilters ? 'ALL' : this.airportStatsYear}|${ignoreFilters ? 'ALL' : this.tripFilter}|${(this.baseAirportIds || []).join(',')}|${features.length}`;
            if (!ignoreFilters && this._airportVisitedProvinceCache && this._airportVisitedProvinceCache.key === key) {
                return new Set(this._airportVisitedProvinceCache.values);
            }
            const out = new Set();
            for (const airport of this.getUsedAirports(true, ignoreFilters)) {
                const rawIso = AIRPORT_COUNTRY_ISO[airport.country] || AIRPORT_COUNTRY_ISO[String(airport.country || '').toLowerCase()] || '';
                if (!ProvinceHelper.isChineseTarget(rawIso, airport.country)) continue;
                const code = ProvinceHelper.resolveProvinceCode(airport.lon, airport.lat, { ...airport, iso: rawIso });
                if (code && ProvinceHelper.byCode.has(code)) out.add(code);
            }
            if (!ignoreFilters) this._airportVisitedProvinceCache = { key, values: [...out] };
            return out;
        },

        // 判定是否为中国大陆（港澳台 344/446/158 属于非中国大陆，保留独立护照章与入境开关）
        isMainlandChinaCountry(country, rawIso = '') {
            const c = String(country || '').trim();
            const iso = rawIso !== null && rawIso !== undefined && String(rawIso).trim() !== ''
                ? String(rawIso).trim().padStart(3, '0')
                : '';
            if (iso === '344' || iso === '446' || iso === '158') return false;
            if (/香港|澳门|台湾|hong\s*kong|macau|macao|taiwan/i.test(c)) return false;
            if (iso === '156') return true;
            return c === '中国' || c.toLowerCase() === 'china';
        },

        isMainlandChinaCity(city) {
            if (!city) return false;
            if (/^(cn_hongkong|cn_macau|cn_taipei|cn_kaohsiung|cn_taichung|cn_tainan|cn_kinmen|cn_hualien|cn_kenting|cn_alishan|cn_sunmoonlake|cn_jiufen|cn_keelung|cn_penghu)$/.test(city.id)) return false;
            return this.isMainlandChinaCountry(city.country, city.iso);
        },

        // 统计某非中国大陆国家/地区的累计入境次数（严格仅计入城市手账中「是否为入境 = 是」的记录，避免过境中转或跨夜航班重复计次）
        getCountryEntryCount(cityOrCountry, rawIso = '') {
            const targetCountry = typeof cityOrCountry === 'object' ? String(cityOrCountry?.country || '').trim() : String(cityOrCountry || '').trim();
            const targetIso = typeof cityOrCountry === 'object' ? String(cityOrCountry?.iso || '').trim() : String(rawIso || '').trim();
            if (!targetCountry || this.isMainlandChinaCountry(targetCountry, targetIso)) return 0;
            const normKey = (cName, cIso) => {
                const p = cIso ? String(cIso).trim().padStart(3, '0') : '';
                if (p === '344' || /香港/.test(cName)) return 'HKG';
                if (p === '446' || /澳门/.test(cName)) return 'MAC';
                if (p === '158' || /台湾/.test(cName)) return 'TWN';
                return p || cName;
            };
            const targetKey = normKey(targetCountry, targetIso);
            let count = 0;
            for (const c of this.getAllCities()) {
                if (!this.visited[c.id] || this.isMainlandChinaCity(c)) continue;
                if (normKey(c.country, c.iso) !== targetKey) continue;
                for (const v of this.getVisitRecords(c.id)) {
                    if (v && v.isEntry === true) {
                        count++;
                    }
                }
            }
            return count;
        },

        // 生成与电子护照分章口径完全对齐的国家/地区累计入境徽章文案（日本区分航空/邮轮，韩国区分本土/济州岛）
        getCountryEntrySummaryText(cityOrCountry, rawIso = '') {
            const targetCountry = typeof cityOrCountry === 'object' ? String(cityOrCountry?.country || '').trim() : String(cityOrCountry || '').trim();
            const targetIso = typeof cityOrCountry === 'object' ? String(cityOrCountry?.iso || '').trim() : String(rawIso || '').trim();
            if (!targetCountry || this.isMainlandChinaCountry(targetCountry, targetIso)) return '';
            const normKey = (cName, cIso) => {
                const p = cIso ? String(cIso).trim().padStart(3, '0') : '';
                if (p === '344' || /香港/.test(cName)) return 'HKG';
                if (p === '446' || /澳门/.test(cName)) return 'MAC';
                if (p === '158' || /台湾/.test(cName)) return 'TWN';
                return p || cName;
            };
            const targetKey = normKey(targetCountry, targetIso);
            let total = 0, jpAir = 0, jpCruise = 0, krMain = 0, krJeju = 0;
            for (const c of this.getAllCities()) {
                if (!this.visited[c.id] || this.isMainlandChinaCity(c)) continue;
                if (normKey(c.country, c.iso) !== targetKey) continue;
                const isJejuCity = c.id === 'kr_jeju' || /济州|jeju/i.test(`${c.name || ''} ${c.en || ''}`);
                for (const v of this.getVisitRecords(c.id)) {
                    if (!v || v.isEntry !== true) continue;
                    total++;
                    if (targetKey === '392' || targetCountry === '日本') {
                        if (v.transport === 'ship') jpCruise++;
                        else jpAir++;
                    } else if (targetKey === '410' || targetCountry === '韩国') {
                        if (isJejuCity) krJeju++;
                        else krMain++;
                    }
                }
            }
            if ((targetKey === '392' || targetCountry === '日本') && total > 0) {
                return `${targetCountry} 累计入境 ${total} 次（航空 ${jpAir} · 邮轮 ${jpCruise}）`;
            }
            if ((targetKey === '410' || targetCountry === '韩国') && total > 0) {
                return `${targetCountry} 累计入境 ${total} 次（本土 ${krMain} · 济州岛 ${krJeju}）`;
            }
            return `${targetCountry} 累计入境 ${total} 次`;
        },

        // 统计用的国家/地区唯一键（保留中国台湾 158、中国香港 344、中国澳门 446 与中国大陆 156 各自独立统计，仅地图多边形填充使用 normalizeIso）
        getRegionStatKey(iso, country = '') {
            const c = String(country || '').trim();
            const raw = iso !== null && iso !== undefined && String(iso).trim() !== ''
                ? String(iso).trim().padStart(3, '0')
                : '';
            if (raw === '344' || /香港|hong\s*kong/i.test(c)) return '344';
            if (raw === '446' || /澳门|macau|macao/i.test(c)) return '446';
            if (raw === '158' || /台湾|taiwan/i.test(c)) return '158';
            if (raw) return raw;
            const mapped = AIRPORT_COUNTRY_ISO[c] || AIRPORT_COUNTRY_ISO[c.toLowerCase()] || '';
            if (mapped) return String(mapped).padStart(3, '0');
            return c ? c.toLowerCase() : '';
        },

        // 标准化飞机注册号（忽略大小写与多余空白，剔除占位符）
        normalizeTailReg(reg) {
            const s = String(reg || '').trim().toUpperCase().replace(/\s+/g, '');
            if (!s || s === '--' || s === '-' || s === 'NONE' || s === 'UNKNOWN' || s.length < 3) return '';
            return s;
        },

        // 扫描所有航班中的同注册号重逢记录（返回 Map<normReg, { reg, count, flights, totalKm, airlines, models }>）
        getReunionAircraftMap(flightList = null) {
            const src = Array.isArray(flightList) ? flightList : this.getOrderedFlights();
            const map = new Map();
            for (const f of src) {
                const norm = this.normalizeTailReg(f.registration);
                if (!norm) continue;
                let entry = map.get(norm);
                if (!entry) {
                    entry = {
                        normReg: norm,
                        reg: String(f.registration || norm).trim().toUpperCase(),
                        count: 0,
                        flights: [],
                        totalKm: 0,
                        airlines: new Set(),
                        models: new Set()
                    };
                    map.set(norm, entry);
                }
                entry.count++;
                entry.flights.push(f);
                const a = this.getAirportById(f.fromAirportId), b = this.getAirportById(f.toAirportId);
                const via = f.stopoverAirportId ? this.getAirportById(f.stopoverAirportId) : null;
                const km = Number(f.mileageKm) > 0
                    ? Number(f.mileageKm)
                    : (a && b ? (via ? GeoUtils.distanceKm(a.lon, a.lat, via.lon, via.lat) + GeoUtils.distanceKm(via.lon, via.lat, b.lon, b.lat) : GeoUtils.distanceKm(a.lon, a.lat, b.lon, b.lat)) : 0);
                entry.totalKm += km;
                const al = AirlineRecognizer.normalizeAirlineName(f.airline, f.flightNumber);
                if (al) entry.airlines.add(al);
                if (f.aircraftModel) entry.models.add(f.aircraftModel);
            }
            for (const entry of map.values()) {
                entry.flights.sort((x, y) => `${x.date || ''} ${x.time || ''}`.localeCompare(`${y.date || ''} ${y.time || ''}`));
            }
            return map;
        },

        // 收集某个状态快照中引用的全部 photoId
        collectPhotoIdsFromState(stateLike, outSet = new Set()) {
            if (!stateLike || typeof stateLike !== 'object') return outSet;
            const vis = stateLike.visited || {};
            for (const rec of Object.values(vis)) {
                if (!rec || typeof rec !== 'object') continue;
                for (const v of (rec.visits || [])) {
                    for (const p of (v?.photos || [])) {
                        if (p && p.id) outSet.add(String(p.id));
                    }
                }
                for (const p of (rec.photos || [])) {
                    if (p && p.id) outSet.add(String(p.id));
                }
            }
            for (const f of (stateLike.flights || [])) {
                if (!f) continue;
                if (f.boardingPassPhotoId) outSet.add(String(f.boardingPassPhotoId));
                if (f.flightLogPhotoId) outSet.add(String(f.flightLogPhotoId));
                if (f.aircraftPhotoId) outSet.add(String(f.aircraftPhotoId));
            }
            const stampMap = stateLike.themeStampRecords || {};
            for (const sRec of Object.values(stampMap)) {
                if (!sRec || !Array.isArray(sRec.visits)) continue;
                for (const v of sRec.visits) {
                    for (const p of (v?.photos || [])) {
                        if (p && p.id) outSet.add(String(p.id));
                    }
                }
            }
            const pbCovers = stateLike.photobookCustomCovers || {};
            for (const cov of Object.values(pbCovers)) {
                if (!cov || typeof cov !== 'object') continue;
                for (const p of [...(cov.coverPhotos || []), ...(cov.backPhotos || [])]) {
                    if (p && p.id) outSet.add(String(p.id));
                }
            }
            return outSet;
        },

        getActivePhotoIds() {
            const keep = this.collectPhotoIdsFromState(this, new Set());
            if (typeof UI !== 'undefined') {
                if (Array.isArray(UI._editingVisitPhotos)) {
                    for (const p of UI._editingVisitPhotos) if (p?.id) keep.add(String(p.id));
                }
                if (Array.isArray(UI._editingStampPhotos)) {
                    for (const p of UI._editingStampPhotos) if (p?.id) keep.add(String(p.id));
                }
                if (UI._editingFlightAttachments) {
                    for (const id of Object.values(UI._editingFlightAttachments)) {
                        if (id) keep.add(String(id));
                    }
                }
            }
            return keep;
        },

        // 安全清理无引用的孤儿图片（保留当前状态 + 正在编辑弹窗 + Undo 撤销栈 + 历史快照引用的图片，绝不误删历史快照照片）
        pruneOrphanPhotos() {
            const keep = this.getActivePhotoIds();
            if (typeof UndoManager !== 'undefined' && Array.isArray(UndoManager.stack)) {
                for (const item of UndoManager.stack) {
                    if (item?.snap) this.collectPhotoIdsFromState(item.snap, keep);
                }
            }
            if (typeof StorageGuardian !== 'undefined' && StorageGuardian.getHistorySnapshots) {
                for (const hist of StorageGuardian.getHistorySnapshots()) {
                    if (hist?.snap) this.collectPhotoIdsFromState(hist.snap, keep);
                }
            }
            return PhotoStore.pruneOrphans(keep);
        },

        // 标准化每次到访记录（支持多次到访、交通方式 transport、是否为入境 isEntry 与拍立得照片 photos）
        normalizeCityVisitRecord(record) {
            const source = record && typeof record === 'object' ? record : {};
            const normalizePhotos = (arr) => {
                if (!Array.isArray(arr)) return [];
                const out = [];
                for (const p of arr.slice(0, 5)) {
                    if (!p) continue;
                    const id = String(p.id || ('photo_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)));
                    const caption = String(p.caption || '').slice(0, 80);
                    if (p.dataUrl && typeof p.dataUrl === 'string' && p.dataUrl.startsWith('data:image/')) {
                        PhotoStore.put(id, p.dataUrl);
                    }
                    out.push({ id, caption });
                }
                return out;
            };
            let visits;
            if (Array.isArray(source.visits)) {
                visits = source.visits.map(item => ({
                    date: item && item.date ? String(item.date) : '',
                    dayOrder: item && Number(item.dayOrder) > 0 ? Number(item.dayOrder) : '',
                    tripId: String(item && item.tripId || ''),
                    tripLabel: String(item && item.tripLabel || ''),
                    transport: TRANSPORT_MODES[item?.transport] ? String(item.transport) : '',
                    isEntry: Boolean(item && item.isEntry === true),
                    days: item && item.days !== undefined ? item.days : '',
                    rating: Number(item && item.rating) || 0,
                    tags: Array.isArray(item && item.tags) ? [...item.tags] : [],
                    notes: item && item.notes ? String(item.notes) : '',
                    photos: normalizePhotos(item && item.photos)
                }));
            } else {
                visits = [{
                    date: source.date ? String(source.date) : '',
                    dayOrder: source.dayOrder && Number(source.dayOrder) > 0 ? Number(source.dayOrder) : '',
                    tripId: String(source.tripId || ''),
                    tripLabel: String(source.tripLabel || ''),
                    transport: TRANSPORT_MODES[source.transport] ? String(source.transport) : '',
                    isEntry: Boolean(source.isEntry === true),
                    days: source.days !== undefined ? source.days : '',
                    rating: Number(source.rating) || 0,
                    tags: Array.isArray(source.tags) ? [...source.tags] : [],
                    notes: source.notes ? String(source.notes) : '',
                    photos: normalizePhotos(source.photos)
                }];
            }
            const normalized = { visits };
            this.syncLegacyVisitSummary(normalized);
            return normalized;
        },

        syncLegacyVisitSummary(record) {
            if (!record || !Array.isArray(record.visits) || !record.visits.length) return;
            const latest = [...record.visits].sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).at(-1) || record.visits[record.visits.length - 1];
            record.date = latest.date || '';
            record.days = record.visits.reduce((sum, visit) => sum + (Number(visit.days) || 0), 0);
            record.rating = latest.rating || 0;
            record.tags = [...(latest.tags || [])];
            record.notes = latest.notes || '';
        },

        getVisitRecords(cityId) {
            const record = this.visited[cityId];
            return record && Array.isArray(record.visits) ? record.visits : [];
        },

        getCityLatestPhoto(cityId, preferVisitIndex = null) {
            const visits = this.getVisitRecords(cityId);
            if (!visits.length) return null;
            if (preferVisitIndex !== null && visits[preferVisitIndex]?.photos?.length) {
                const p = visits[preferVisitIndex].photos[0];
                const url = PhotoStore.get(p.id);
                if (url) return { ...p, dataUrl: url, date: visits[preferVisitIndex].date || '' };
            }
            for (let i = visits.length - 1; i >= 0; i--) {
                const photos = visits[i].photos || [];
                for (const p of photos) {
                    const url = PhotoStore.get(p.id);
                    if (url) return { ...p, dataUrl: url, date: visits[i].date || '' };
                }
            }
            return null;
        },

        ensureCityVisitRecord(cityId) {
            if (!this.visited[cityId]) this.visited[cityId] = { visits: [] };
            this.visited[cityId] = this.normalizeCityVisitRecord(this.visited[cityId]);
            return this.visited[cityId];
        },

        getOrderedVisitEvents() {
            const events = [];
            let stableIndex = 0;
            for (const city of this.getAllCities()) {
                if (!this.visited[city.id]) continue;
                const visits = this.getVisitRecords(city.id);
                visits.forEach((visit, index) => events.push({ city, visit, visitIndex: index, stableIndex: stableIndex++ }));
            }
            return events.sort((a, b) => {
                const da = a.visit.date || '9999-99-99';
                const db = b.visit.date || '9999-99-99';
                if (da !== db) return da.localeCompare(db);
                const oa = Number(a.visit.dayOrder) > 0 ? Number(a.visit.dayOrder) : Number.MAX_SAFE_INTEGER;
                const ob = Number(b.visit.dayOrder) > 0 ? Number(b.visit.dayOrder) : Number.MAX_SAFE_INTEGER;
                return oa - ob || a.stableIndex - b.stableIndex;
            });
        },

        getDateOrderedRouteEvents() {
            return this.getOrderedVisitEvents();
        },

        getDateOrderedRouteStops() {
            return this.getDateOrderedRouteEvents().map(event => event.city);
        },

        getRouteCitySequence() {
            const home = this.getCityById(this.homeCityId) || this.getAllCities().find(c => this.visited[c.id]) || null;
            const stopIds = Array.isArray(this.routePlan)
                ? this.routePlan
                : this.getDateOrderedRouteStops().map(c => c.id);
            const stops = stopIds.map(id => this.getCityById(id)).filter(c => c && (this.visited[c.id] || c.id === this.homeCityId));
            return home ? [home, ...stops] : stops;
        },

        // 获取连续线路每一段的起点、终点与对应交通方式
        getRouteSegments() {
            const home = this.getCityById(this.homeCityId) || this.getAllCities().find(c => this.visited[c.id]) || null;
            const segments = [];
            if (this.cityTripFilter !== 'all') {
                const events = this.getFilteredVisitEvents();
                let prev = home;
                for (const ev of events) {
                    if (prev && prev.id !== ev.city.id) {
                        segments.push({ from: prev, to: ev.city, transport: ev.visit?.transport || '' });
                    }
                    prev = ev.city;
                }
                return segments;
            }
            if (Array.isArray(this.routePlan)) {
                let prev = home;
                const occMap = new Map();
                this.routePlan.forEach((cityId, idx) => {
                    const city = this.getCityById(cityId);
                    if (!city || !(this.visited[city.id] || city.id === this.homeCityId)) return;
                    const occ = (occMap.get(city.id) || 0);
                    occMap.set(city.id, occ + 1);
                    const explicitTransport = Array.isArray(this.routeTransports) && this.routeTransports[idx] !== undefined
                        ? this.routeTransports[idx]
                        : (this.getVisitRecords(city.id)[occ]?.transport || this.getVisitRecords(city.id).at(-1)?.transport || '');
                    if (prev && prev.id !== city.id) {
                        segments.push({ from: prev, to: city, transport: explicitTransport || '' });
                    }
                    prev = city;
                });
                return segments;
            }
            const events = this.getDateOrderedRouteEvents();
            let prev = home;
            for (const ev of events) {
                if (prev && prev.id !== ev.city.id) {
                    segments.push({ from: prev, to: ev.city, transport: ev.visit?.transport || '' });
                }
                prev = ev.city;
            }
            return segments;
        },

        normalizeIso(iso) {
            if (iso === null || iso === undefined) return '';
            const padded = String(iso).padStart(3, '0');
            return padded === '158' ? '156' : padded;
        },

        getVisitedIsoSet() {
            const trip = this.cityTripFilter || 'all';
            if (this._visitedIsoCache && this._visitedIsoCache.trip === trip) return new Set(this._visitedIsoCache.values);
            const set = new Set();
            for (const c of this.getMapVisitedCities()) if (c.iso) set.add(this.normalizeIso(c.iso));
            this._visitedIsoCache = { trip, values: [...set] };
            return set;
        },

        getAirportVisitedIsoSet() {
            const key = `${this._flightDataVersion}|${this.airportStatsYear}|${this.tripFilter}|${(this.baseAirportIds || []).join(',')}`;
            if (this._airportVisitedIsoCache && this._airportVisitedIsoCache.key === key) return new Set(this._airportVisitedIsoCache.values);
            const set = new Set();
            for (const airport of this.getUsedAirports()) {
                const country = String(airport.country || '').trim();
                let iso = AIRPORT_COUNTRY_ISO[country] || AIRPORT_COUNTRY_ISO[country.toLowerCase()] || '';
                if (!iso) {
                    const matchedCity = this.getAllCities().find(city => city.country === country && city.iso);
                    if (matchedCity) iso = matchedCity.iso;
                }
                if (iso) set.add(this.normalizeIso(iso));
            }
            this._airportVisitedIsoCache = { key, values: [...set] };
            return set;
        },

        isCityVisibleOnMap(city) {
            if (!city) return false;
            return Boolean(
                this.visited[city.id] ||
                this.wishlist[city.id] ||
                this.homeCityId === city.id ||
                this.selectedCityId === city.id ||
                city.custom
            );
        },

        checkStorageAvailable() {
            try {
                const testKey = '__starpath_test__';
                window.localStorage.setItem(testKey, '1');
                window.localStorage.removeItem(testKey);
                this.storageAvailable = true;
            } catch (e) {
                this.storageAvailable = false;
            }
            return this.storageAvailable;
        },

        // 构造可序列化的存档快照；includePhotos=true 时将所有拍立得相片与航班影像完整内嵌进 JSON 供跨设备/下次直接导入恢复
        buildSnapshot(opts = {}) {
            const includePhotos = Boolean(opts.includePhotos);
            const photoMap = opts.photoMap instanceof Map ? opts.photoMap : null;
            const readFullPhoto = (pid) => {
                if (!pid) return '';
                if (photoMap && photoMap.has(pid)) return photoMap.get(pid) || '';
                return PhotoStore.get(pid) || '';
            };
            const visitedCopy = JSON.parse(JSON.stringify(this.visited || {}));
            const flightsCopy = JSON.parse(JSON.stringify(this.flights || []));
            const stampsCopy = JSON.parse(JSON.stringify(this.themeStampRecords || {}));
            const pbCoversCopy = JSON.parse(JSON.stringify(this.photobookCustomCovers || {}));
            if (includePhotos) {
                for (const rec of Object.values(visitedCopy)) {
                    for (const v of (rec.visits || [])) {
                        if (Array.isArray(v.photos)) {
                            v.photos = v.photos.map(p => ({
                                id: p.id,
                                caption: p.caption || '',
                                dataUrl: readFullPhoto(p.id) || p.dataUrl || ''
                            })).filter(p => p.id);
                        }
                    }
                }
                for (const f of flightsCopy) {
                    if (f.boardingPassPhotoId) f.boardingPassPhotoData = readFullPhoto(f.boardingPassPhotoId) || '';
                    if (f.flightLogPhotoId) f.flightLogPhotoData = readFullPhoto(f.flightLogPhotoId) || '';
                    if (f.aircraftPhotoId) f.aircraftPhotoData = readFullPhoto(f.aircraftPhotoId) || '';
                }
                for (const sRec of Object.values(stampsCopy)) {
                    for (const v of (sRec?.visits || [])) {
                        if (Array.isArray(v.photos)) {
                            v.photos = v.photos.map(p => ({
                                id: p.id,
                                caption: p.caption || '',
                                dataUrl: readFullPhoto(p.id) || p.dataUrl || ''
                            })).filter(p => p.id);
                        }
                    }
                }
                for (const cov of Object.values(pbCoversCopy)) {
                    if (!cov || typeof cov !== 'object') continue;
                    for (const key of ['coverPhotos', 'backPhotos']) {
                        if (Array.isArray(cov[key])) {
                            cov[key] = cov[key].map(p => ({
                                id: p.id,
                                caption: p.caption || '',
                                dataUrl: readFullPhoto(p.id) || p.dataUrl || ''
                            })).filter(p => p.id);
                        }
                    }
                }
            } else {
                // localStorage 仅存轻量照片引用 ID，实际图片由 IndexedDB 承载，彻底避免 5MB 容量溢出
                for (const rec of Object.values(visitedCopy)) {
                    for (const v of (rec.visits || [])) {
                        if (Array.isArray(v.photos)) {
                            v.photos = v.photos.map(p => ({ id: p.id, caption: p.caption || '' }));
                        }
                    }
                }
                for (const f of flightsCopy) {
                    delete f.boardingPassPhotoData;
                    delete f.flightLogPhotoData;
                    delete f.aircraftPhotoData;
                }
                for (const sRec of Object.values(stampsCopy)) {
                    for (const v of (sRec?.visits || [])) {
                        if (Array.isArray(v.photos)) {
                            v.photos = v.photos.map(p => ({ id: p.id, caption: p.caption || '' }));
                        }
                    }
                }
                for (const cov of Object.values(pbCoversCopy)) {
                    if (!cov || typeof cov !== 'object') continue;
                    for (const key of ['coverPhotos', 'backPhotos']) {
                        if (Array.isArray(cov[key])) {
                            cov[key] = cov[key].map(p => ({ id: p.id, caption: p.caption || '' }));
                        }
                    }
                }
            }
            return {
                version: CURRENT_ARCHIVE_VERSION,
                savedAt: new Date().toISOString(),
                homeCityId: this.homeCityId,
                theme: this.theme,
                mapCenterMode: this.mapCenterMode,
                arcMode: this.arcMode,
                airportArcsVisible: this.airportArcsVisible,
                airportArcColorMode: this.airportArcColorMode,
                airportHeatCenterCityId: this.getAirportHeatCenterCity().id,
                bpPassengerName: this.bpPassengerName,
                bpDefaultStyle: this.bpDefaultStyle,
                solarTerminator: this.solarTerminator,
                syncFlightToCity: this.syncFlightToCity,
                soundEnabled: this.soundEnabled,
                visited: visitedCopy,
                wishlist: this.wishlist,
                themeParkCheckins: this.themeParkCheckins || {},
                themeStampRecords: stampsCopy,
                customThemeCollections: this.customThemeCollections || [],
                trips: this.trips || [],
                travelPlans: this.travelPlans || [],
                photobookCustomCovers: pbCoversCopy,
                customCities: this.customCities,
                routePlan: this.routePlan,
                routeTransports: this.routeTransports,
                dataMode: this.dataMode,
                flights: flightsCopy,
                customAircraftModels: this.customAircraftModels,
                customAirports: this.customAirports,
                baseAirportIds: this.baseAirportIds,
                airportStatsYear: this.airportStatsYear,
                tripFilter: this.tripFilter,
                cityTripFilter: this.cityTripFilter,
                flightRoutePlan: this.flightRoutePlan
            };
        },

        // 存档结构校验与渐进式版本迁移（兼容 v1–v13 历史存档，拦截未知高版本直接覆盖与空/畸形 JSON）
        validateAndMigrateSnapshot(parsed) {
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                return { ok: false, error: '存档根结构无效，应为 JSON 对象' };
            }
            const hasVisitedObj = parsed.visited !== undefined && parsed.visited !== null && typeof parsed.visited === 'object' && !Array.isArray(parsed.visited);
            const hasFlightsArr = Array.isArray(parsed.flights);
            if (!hasVisitedObj && !hasFlightsArr) {
                return { ok: false, error: '缺少核心业务字段（visited 城市记录或 flights 航班数组）' };
            }
            if (parsed.visited !== undefined && !hasVisitedObj) {
                return { ok: false, error: 'visited 字段格式损坏（应为对象）' };
            }
            if (parsed.flights !== undefined && !hasFlightsArr) {
                return { ok: false, error: 'flights 字段格式损坏（应为数组）' };
            }

            const rawVer = parsed.version === undefined || parsed.version === null ? 1 : Number(parsed.version);
            const version = Number.isFinite(rawVer) && rawVer >= 0 ? rawVer : 1;
            const isFutureVersion = version > CURRENT_ARCHIVE_VERSION;
            const warnings = [];
            if (isFutureVersion) {
                warnings.push(`检测到更新版本存档（v${version}，当前程序支持至 v${CURRENT_ARCHIVE_VERSION}），部分新版本专属字段可能无法识别`);
            }

            // 渐进式字段安全默认补齐（无损保留原对象数据，不修改输入引用）
            const migrated = {
                ...parsed,
                version: Math.min(version, CURRENT_ARCHIVE_VERSION),
                visited: hasVisitedObj ? parsed.visited : {},
                wishlist: (parsed.wishlist && typeof parsed.wishlist === 'object' && !Array.isArray(parsed.wishlist)) ? parsed.wishlist : {},
                flights: hasFlightsArr ? parsed.flights : [],
                customCities: Array.isArray(parsed.customCities) ? parsed.customCities : [],
                customAirports: Array.isArray(parsed.customAirports) ? parsed.customAirports : [],
                customAircraftModels: Array.isArray(parsed.customAircraftModels) ? parsed.customAircraftModels : [],
                trips: Array.isArray(parsed.trips) ? parsed.trips : [],
                travelPlans: Array.isArray(parsed.travelPlans) ? parsed.travelPlans : [],
                themeParkCheckins: (parsed.themeParkCheckins && typeof parsed.themeParkCheckins === 'object' && !Array.isArray(parsed.themeParkCheckins)) ? parsed.themeParkCheckins : {},
                themeStampRecords: (parsed.themeStampRecords && typeof parsed.themeStampRecords === 'object' && !Array.isArray(parsed.themeStampRecords)) ? parsed.themeStampRecords : {},
                customThemeCollections: Array.isArray(parsed.customThemeCollections) ? parsed.customThemeCollections : [],
                photobookCustomCovers: (parsed.photobookCustomCovers && typeof parsed.photobookCustomCovers === 'object' && !Array.isArray(parsed.photobookCustomCovers)) ? parsed.photobookCustomCovers : {}
            };
            return { ok: true, version, isFutureVersion, warnings, data: migrated };
        },

        loadFromStorage() {
            this.checkStorageAvailable();
            this.loadBackupMeta();
            if (this.storageAvailable) {
                let raw = null;
                try {
                    raw = window.localStorage.getItem(STORAGE_KEY);
                    if (raw) {
                        const parsed = JSON.parse(raw);
                        const checked = this.validateAndMigrateSnapshot(parsed);
                        if (!checked.ok) throw new Error(checked.error || '存档关键字段缺失');
                        if (checked.isFutureVersion) {
                            // 检测到未知高版本存档时先保留原始副本，防止被旧版逻辑直接覆盖
                            StorageGuardian.isolateCorruptedRaw(raw, `存档版本 v${checked.version} 高于当前程序 v${CURRENT_ARCHIVE_VERSION}`);
                        } else if (checked.version < CURRENT_ARCHIVE_VERSION) {
                            // 历史版本升级前在恢复点中留存迁移前快照
                            try {
                                const curHist = StorageGuardian.getHistorySnapshots();
                                if (!curHist.length) {
                                    window.localStorage.setItem(StorageGuardian.RING_KEY, JSON.stringify([{
                                        id: 'snap_pre_migrate_' + Date.now(),
                                        label: `v${checked.version} 升级前原始备份`,
                                        savedAt: parsed.savedAt || new Date().toISOString(),
                                        citiesCount: Object.keys(checked.data.visited || {}).length,
                                        flightsCount: (checked.data.flights || []).length,
                                        fingerprint: StorageGuardian.computeSnapshotFingerprint(checked.data),
                                        snap: checked.data
                                    }]));
                                }
                            } catch (_) {}
                        }
                        this.applyImportedData(checked.data, false);
                        if (checked.version === CURRENT_ARCHIVE_VERSION && parsed.initialDemo === true) {
                            this.initialDemoArchive = raw;
                        }
                        // 每次打开程序固定默认视图：3D 地球 + 城市模式 + 行程线路 + 暗夜星辉（不影响用户已保存的旅行与飞行数据）
                        this.dataMode = 'city';
                        this.arcMode = 'chrono';
                        this.theme = 'night';
                        this.lastSavedAt = parsed.savedAt || null;
                        this.isDirty = false;
                        return;
                    }
                } catch (err) {
                    console.warn('读取本地存档异常，已隔离保护原始损坏副本且不覆盖原键:', err);
                    StorageGuardian.isolateCorruptedRaw(raw, err?.message || 'JSON 解析异常');
                    // 若存在最近自动历史恢复点，优先从历史恢复点恢复而不覆盖为示例数据
                    const history = StorageGuardian.getHistorySnapshots();
                    if (history.length > 0 && history[0]?.snap) {
                        try {
                            this.applyImportedData(history[0].snap, false);
                            this.dataMode = 'city'; this.arcMode = 'chrono'; this.theme = 'night';
                            this.isDirty = true;
                            return;
                        } catch (_) {}
                    }
                    this.loadDemoData(false);
                    // 注意：检测到损坏存档时绝不主动 persistToStorage 覆盖用户原始 STORAGE_KEY！
                    return;
                }
            }
            this.loadDemoData(false);
            if (!StorageGuardian.getCorruptedInfo() && StorageGuardian.getHistorySnapshots().length === 0) {
                this.initialDemoArchive = '';
            }
            this.persistToStorage(true);
        },

        canClearInitialDemo() {
            if (this.initialDemoArchive === null) return false;
            if (!this.storageAvailable) return true;
            try {
                const raw = window.localStorage.getItem(STORAGE_KEY);
                return (raw ?? '') === this.initialDemoArchive;
            } catch (_) {
                return false;
            }
        },

        loadDemoData(markDirtyFlag = true) {
            this.initialDemoArchive = null;
            this.visited = JSON.parse(JSON.stringify(DEMO_STATE.visited));
            for (const cityId of Object.keys(this.visited)) {
                this.visited[cityId] = this.normalizeCityVisitRecord(this.visited[cityId]);
            }
            this.wishlist = JSON.parse(JSON.stringify(DEMO_STATE.wishlist));
            this.themeParkCheckins = {};
            this.themeStampRecords = {};
            this.customThemeCollections = [];
            this.trips = [];
            this.travelPlans = [];
            this.photobookCustomCovers = {};
            this.customCities = [];
            this.customAirports = [];
            this.customAircraftModels = [];
            this.flights = [];
            this.baseAirportIds = ['apt_pvg', 'apt_sha'];
            this.flightRoutePlan = null;
            this.airportStatsYear = 'all';
            this.tripFilter = 'all'; this.cityTripFilter = 'all';
            this._flightDataVersion++;
            this._orderedFlightsCache = null; this._orderedFlightsCacheVersion = -1; this._filteredFlightsCache = null;
            this._usedAirportsCache = null; this._airportVisitedIsoCache = null; this._airportVisitedProvinceCache = null; this._mapVisitedCityCache = null; this._visitedIsoCache = null; this._visitedProvinceCache = null;
            this.dataMode = 'city';
            this.routePlan = null;
            this.routeTransports = null;
            this.homeCityId = DEMO_STATE.homeCityId;
            if (typeof MapEngine !== 'undefined') { MapEngine._arcPairsCache = null; MapEngine._arcPairsCacheSignature = ''; MapEngine._airportRouteDrawCache = null; MapEngine._airportRouteGeometryCache = null; }
            if (markDirtyFlag) this.markDirty();
        },

        applyImportedData(data, markSaved = true) {
            this.initialDemoArchive = null;
            this.visited = (data.visited && typeof data.visited === 'object') ? data.visited : {};
            for (const cityId of Object.keys(this.visited)) {
                this.visited[cityId] = this.normalizeCityVisitRecord(this.visited[cityId]);
            }
            this.wishlist = (data.wishlist && typeof data.wishlist === 'object') ? data.wishlist : {};
            // 兼容旧版 JSON 存档：缺失 themeParkCheckins / themeStampRecords / customThemeCollections / trips / travelPlans 时平滑初始化
            this.themeParkCheckins = {};
            if (data.themeParkCheckins && typeof data.themeParkCheckins === 'object') {
                for (const [pid, rec] of Object.entries(data.themeParkCheckins)) {
                    if (rec && typeof rec === 'object') {
                        this.themeParkCheckins[String(pid)] = {
                            date: String(rec.date || '').trim(),
                            note: String(rec.note || '').trim().slice(0, 60)
                        };
                    }
                }
            }
            this.themeStampRecords = {};
            if (data.themeStampRecords && typeof data.themeStampRecords === 'object') {
                for (const [sKey, sRec] of Object.entries(data.themeStampRecords)) {
                    if (!sRec || !Array.isArray(sRec.visits)) continue;
                    const normVisits = sRec.visits.map(v => {
                        if (!v || typeof v !== 'object') return null;
                        const photos = Array.isArray(v.photos) ? v.photos.slice(0, 3).map(p => {
                            if (!p) return null;
                            const id = String(p.id || ('stamp_photo_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)));
                            if (p.dataUrl && typeof p.dataUrl === 'string' && p.dataUrl.startsWith('data:image/')) {
                                PhotoStore.put(id, p.dataUrl);
                            }
                            return { id, caption: String(p.caption || '').slice(0, 60) };
                        }).filter(Boolean) : [];
                        return {
                            id: String(v.id || ('sv_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6))),
                            date: String(v.date || '').trim(),
                            note: String(v.note || '').trim().slice(0, 120),
                            photos
                        };
                    }).filter(Boolean);
                    if (normVisits.length) this.themeStampRecords[String(sKey)] = { visits: normVisits };
                }
            }
            // 将上一版单次 themeParkCheckins 无损迁移进多段式 themeStampRecords['parks:xxx']
            for (const [pid, rec] of Object.entries(this.themeParkCheckins)) {
                const sKey = `parks:${pid}`;
                if (!this.themeStampRecords[sKey]) {
                    this.themeStampRecords[sKey] = {
                        visits: [{ id: 'sv_migrated_' + pid, date: rec.date || '', note: rec.note || '', photos: [] }]
                    };
                }
            }
            this.customThemeCollections = Array.isArray(data.customThemeCollections) ? data.customThemeCollections.map(col => ({
                key: String(col.key || ('custom_col_' + Date.now())),
                name: String(col.name || '自定义专题').slice(0, 30),
                icon: String(col.icon || 'fa-solid fa-star'),
                accent: String(col.accent || 'text-violet-300'),
                desc: String(col.desc || '').slice(0, 100),
                isCustom: true,
                items: Array.isArray(col.items) ? col.items.map(it => ({
                    id: String(it.id || ('citem_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6))),
                    title: String(it.title || '未命名项目').slice(0, 40),
                    region: String(it.region || '').slice(0, 40),
                    subtitle: String(it.subtitle || '').slice(0, 80)
                })) : []
            })) : [];
            this.trips = Array.isArray(data.trips) ? data.trips : [];
            this.travelPlans = Array.isArray(data.travelPlans) ? data.travelPlans : [];
            this.photobookCustomCovers = {};
            if (data.photobookCustomCovers && typeof data.photobookCustomCovers === 'object') {
                for (const [srcKey, cov] of Object.entries(data.photobookCustomCovers)) {
                    if (!cov || typeof cov !== 'object') continue;
                    const normArr = (arr) => Array.isArray(arr) ? arr.slice(0, 3).map(p => {
                        if (!p) return null;
                        const id = String(p.id || ('pb_cov_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)));
                        if (p.dataUrl && typeof p.dataUrl === 'string' && p.dataUrl.startsWith('data:image/')) {
                            PhotoStore.put(id, p.dataUrl);
                        }
                        return { id, caption: String(p.caption || '').slice(0, 80) };
                    }).filter(Boolean) : [];
                    this.photobookCustomCovers[String(srcKey)] = {
                        coverPhotos: normArr(cov.coverPhotos),
                        backPhotos: normArr(cov.backPhotos)
                    };
                }
            }
            this.customCities = Array.isArray(data.customCities) ? data.customCities.map(c => {
                if (!c || typeof c !== 'object') return c;
                return { ...c, custom: true, tz: GeoUtils.resolveCityTimezone({ ...c, custom: true }) };
            }) : [];
            this.airportHeatCenterCityId = this.getAirportHeatCenterCity(data.airportHeatCenterCityId ?? '').id;
            this.customAirports = Array.isArray(data.customAirports) ? data.customAirports : [];
            this.flights = Array.isArray(data.flights) ? data.flights.map(f => {
                const fn = String(f.flightNumber || '');
                const bpId = String(f.boardingPassPhotoId || '');
                const logId = String(f.flightLogPhotoId || '');
                const acId = String(f.aircraftPhotoId || '');
                if (bpId && typeof f.boardingPassPhotoData === 'string' && f.boardingPassPhotoData.startsWith('data:image/')) {
                    PhotoStore.put(bpId, f.boardingPassPhotoData);
                }
                if (logId && typeof f.flightLogPhotoData === 'string' && f.flightLogPhotoData.startsWith('data:image/')) {
                    PhotoStore.put(logId, f.flightLogPhotoData);
                }
                if (acId && typeof f.aircraftPhotoData === 'string' && f.aircraftPhotoData.startsWith('data:image/')) {
                    PhotoStore.put(acId, f.aircraftPhotoData);
                }
                return {
                    id: String(f.id || ('flight_' + Date.now() + '_' + Math.random().toString(36).slice(2,7))),
                    date: f.date ? String(f.date) : '', time: f.time ? String(f.time) : '',
                    duration: f.duration === '' || f.duration === null || f.duration === undefined ? '' : Number(f.duration),
                    flightNumber: fn, registration: String(f.registration || ''),
                    airline: AirlineRecognizer.normalizeAirlineName(f.airline || '', fn),
                    alliance: String(f.alliance || ''), aircraftModel: String(f.aircraftModel || ''),
                    aircraftAge: f.aircraftAge === '' || f.aircraftAge === null || f.aircraftAge === undefined ? '' : Number(f.aircraftAge),
                    mileageKm: (f.mileageKm ?? f.distanceKm ?? '') === '' || (f.mileageKm ?? f.distanceKm ?? '') === null ? '' : Number(f.mileageKm ?? f.distanceKm),
                    cabinClass: String(f.cabinClass || ''), seatNumber: String(f.seatNumber || ''), seatPreference: String(f.seatPreference || ''), livery: String(f.livery || ''),
                    tripId: String(f.tripId || ''), tripLabel: String(f.tripLabel || ''),
                    fromAirportId: String(f.fromAirportId || ''), toAirportId: String(f.toAirportId || ''), stopoverAirportId: String(f.stopoverAirportId || ''), stopoverDuration: f.stopoverDuration ?? '', notes: String(f.notes || ''),
                    boardingPassPhotoId: bpId, flightLogPhotoId: logId, aircraftPhotoId: acId
                };
            }) : [];
            this.baseAirportIds = Array.isArray(data.baseAirportIds) ? [...new Set(data.baseAirportIds.map(String).filter(id => this.getAirportById(id))) ] : [];
            this.airportStatsYear = ['all', ...new Set(this.flights.map(f => String(f.date || '').slice(0,4)).filter(y => /^\d{4}$/.test(y)))].includes(String(data.airportStatsYear || 'all')) ? String(data.airportStatsYear || 'all') : 'all';
            this.tripFilter = ['all', ...this.getTripLabels('airport')].includes(String(data.tripFilter || 'all')) ? String(data.tripFilter || 'all') : 'all';
            this.cityTripFilter = ['all', ...this.getTripLabels('city')].includes(String(data.cityTripFilter || 'all')) ? String(data.cityTripFilter || 'all') : 'all';
            this.flightRoutePlan = Array.isArray(data.flightRoutePlan) ? data.flightRoutePlan.map(String) : null;
            this._flightDataVersion++;
            this._orderedFlightsCache = null; this._orderedFlightsCacheVersion = -1; this._filteredFlightsCache = null;
            this._usedAirportsCache = null; this._airportVisitedIsoCache = null; this._airportVisitedProvinceCache = null; this._mapVisitedCityCache = null; this._visitedIsoCache = null; this._visitedProvinceCache = null;
            if (typeof MapEngine !== 'undefined') { MapEngine._arcPairsCache = null; MapEngine._arcPairsCacheSignature = ''; MapEngine._airportRouteDrawCache = null; MapEngine._airportRouteGeometryCache = null; }
            this.customAircraftModels = Array.isArray(data.customAircraftModels) ? [...new Set(data.customAircraftModels.map(x => String(x || '').trim()).filter(Boolean))] : [];
            this.dataMode = data.dataMode === 'airport' ? 'airport' : 'city';
            this.routePlan = Array.isArray(data.routePlan) ? data.routePlan.filter(id => typeof id === 'string') : null;
            this.routeTransports = Array.isArray(data.routeTransports) ? data.routeTransports.map(t => TRANSPORT_MODES[t] ? String(t) : '') : null;
            if (data.mapCenterMode === 'atlantic' || data.mapCenterMode === 'pacific') {
                this.mapCenterMode = data.mapCenterMode;
            }
            if (data.homeCityId && this.getCityById(data.homeCityId)) {
                this.homeCityId = data.homeCityId;
            } else {
                this.homeCityId = 'cn_shanghai';
            }
            if (data.theme && THEMES[data.theme]) {
                this.theme = data.theme;
            }
            if (['hub', 'chrono', 'off'].includes(data.arcMode)) {
                this.arcMode = data.arcMode;
            }
            this.airportArcsVisible = typeof data.airportArcsVisible === 'boolean'
                ? data.airportArcsVisible
                : !(data.dataMode === 'airport' && data.arcMode === 'off');
            if (data.airportArcColorMode === 'airline' || data.airportArcColorMode === 'heat') {
                this.airportArcColorMode = data.airportArcColorMode;
            }
            if (typeof data.bpPassengerName === 'string' && data.bpPassengerName.trim()) {
                this.bpPassengerName = data.bpPassengerName.trim().slice(0, 26);
            }
            if (['airline', 'obsidian', 'vintage'].includes(data.bpDefaultStyle)) {
                this.bpDefaultStyle = data.bpDefaultStyle;
            }
            if (typeof data.soundEnabled === 'boolean') {
                this.soundEnabled = data.soundEnabled;
            }
            if (typeof data.solarTerminator === 'boolean') {
                this.solarTerminator = data.solarTerminator;
            }
            if (typeof data.syncFlightToCity === 'boolean') {
                this.syncFlightToCity = data.syncFlightToCity;
            }
            if (markSaved) {
                this.commitSave(true);
            }
        },

        // 智能合并去重导入（保留现有城市/手账/航班/相片，仅追加新记录并回填缺失媒体与字段）
        mergeImportedData(data, markSaved = true) {
            this.initialDemoArchive = null;
            let addedCities = 0, addedVisits = 0, addedFlights = 0, mergedFlights = 0;

            // 1. 合并自定义城市与自定义机场、自定义机型、大本营机场
            if (Array.isArray(data.customCities)) {
                const existCityIds = new Set(this.getAllCities().map(c => c.id));
                for (const c of data.customCities) {
                    if (c && c.id && !existCityIds.has(c.id)) {
                        this.customCities.push({ ...c, custom: true, tz: GeoUtils.resolveCityTimezone({ ...c, custom: true }) });
                        existCityIds.add(c.id);
                    }
                }
            }
            if (Array.isArray(data.customAirports)) {
                const existAptIds = new Set(this.getAllAirports().map(a => a.id));
                for (const a of data.customAirports) {
                    if (a && a.id && !existAptIds.has(a.id)) {
                        this.customAirports.push(a);
                        existAptIds.add(a.id);
                    }
                }
            }
            if (Array.isArray(data.customAircraftModels)) {
                const mergedModels = new Set(this.customAircraftModels || []);
                data.customAircraftModels.forEach(m => { const s = String(m || '').trim(); if (s) mergedModels.add(s); });
                this.customAircraftModels = [...mergedModels];
            }
            if (Array.isArray(data.baseAirportIds)) {
                const baseSet = new Set(this.baseAirportIds || []);
                data.baseAirportIds.forEach(id => { if (this.getAirportById(String(id))) baseSet.add(String(id)); });
                this.baseAirportIds = [...baseSet];
            }

            // 2. 合并心愿单与主题乐园手动打卡记录
            if (data.wishlist && typeof data.wishlist === 'object') {
                for (const [cid, val] of Object.entries(data.wishlist)) {
                    if (val && !this.visited[cid]) this.wishlist[cid] = val;
                }
            }
            if (data.themeParkCheckins && typeof data.themeParkCheckins === 'object') {
                this.themeParkCheckins = this.themeParkCheckins || {};
                for (const [pid, rec] of Object.entries(data.themeParkCheckins)) {
                    if (rec && typeof rec === 'object' && !this.themeParkCheckins[pid]) {
                        this.themeParkCheckins[String(pid)] = {
                            date: String(rec.date || '').trim(),
                            note: String(rec.note || '').trim().slice(0, 60)
                        };
                    }
                }
            }
            if (data.themeStampRecords && typeof data.themeStampRecords === 'object') {
                this.themeStampRecords = this.themeStampRecords || {};
                for (const [sKey, sRec] of Object.entries(data.themeStampRecords)) {
                    if (!sRec || !Array.isArray(sRec.visits)) continue;
                    if (!this.themeStampRecords[sKey]) this.themeStampRecords[sKey] = { visits: [] };
                    const existSet = new Set(this.themeStampRecords[sKey].visits.map(v => `${v.date || ''}|${v.note || ''}`));
                    for (const v of sRec.visits) {
                        if (!v) continue;
                        const photos = Array.isArray(v.photos) ? v.photos.slice(0, 3).map(p => {
                            if (!p) return null;
                            const id = String(p.id || ('stamp_photo_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)));
                            if (p.dataUrl && typeof p.dataUrl === 'string' && p.dataUrl.startsWith('data:image/')) PhotoStore.put(id, p.dataUrl);
                            return { id, caption: String(p.caption || '').slice(0, 60) };
                        }).filter(Boolean) : [];
                        const sig = `${v.date || ''}|${v.note || ''}`;
                        if (!existSet.has(sig)) {
                            this.themeStampRecords[sKey].visits.push({
                                id: String(v.id || ('sv_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6))),
                                date: String(v.date || '').trim(),
                                note: String(v.note || '').trim().slice(0, 120),
                                photos
                            });
                            existSet.add(sig);
                        }
                    }
                }
            }
            if (Array.isArray(data.customThemeCollections)) {
                this.customThemeCollections = this.customThemeCollections || [];
                const existColKeys = new Set(this.customThemeCollections.map(c => c.key));
                for (const col of data.customThemeCollections) {
                    if (col && col.key && !existColKeys.has(col.key)) {
                        this.customThemeCollections.push(col);
                        existColKeys.add(col.key);
                    }
                }
            }
            if (Array.isArray(data.trips)) {
                this.trips = this.trips || [];
                const existTripIds = new Set(this.trips.map(t => t.id));
                for (const t of data.trips) {
                    if (t && t.id && !existTripIds.has(t.id)) {
                        this.trips.push(t);
                        existTripIds.add(t.id);
                    }
                }
            }
            if (Array.isArray(data.travelPlans)) {
                this.travelPlans = this.travelPlans || [];
                const existPlanIds = new Set(this.travelPlans.map(p => p.id));
                for (const p of data.travelPlans) {
                    if (p && p.id && !existPlanIds.has(p.id)) {
                        this.travelPlans.push(p);
                        existPlanIds.add(p.id);
                    }
                }
            }
            if (data.photobookCustomCovers && typeof data.photobookCustomCovers === 'object') {
                this.photobookCustomCovers = this.photobookCustomCovers || {};
                for (const [srcKey, cov] of Object.entries(data.photobookCustomCovers)) {
                    if (!cov || typeof cov !== 'object') continue;
                    const cur = this.photobookCustomCovers[srcKey] || { coverPhotos: [], backPhotos: [] };
                    for (const key of ['coverPhotos', 'backPhotos']) {
                        const existIds = new Set((cur[key] || []).map(p => p.id));
                        for (const p of (Array.isArray(cov[key]) ? cov[key] : [])) {
                            if (!p || cur[key].length >= 3) continue;
                            const id = String(p.id || ('pb_cov_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)));
                            if (p.dataUrl && typeof p.dataUrl === 'string' && p.dataUrl.startsWith('data:image/')) {
                                PhotoStore.put(id, p.dataUrl);
                            }
                            if (!existIds.has(id)) {
                                cur[key].push({ id, caption: String(p.caption || '').slice(0, 80) });
                                existIds.add(id);
                            }
                        }
                    }
                    this.photobookCustomCovers[srcKey] = cur;
                }
            }

            // 3. 合并已点亮城市与多段到访记录（自动去重并保留内嵌相片）
            if (data.visited && typeof data.visited === 'object') {
                for (const [cityId, rawRec] of Object.entries(data.visited)) {
                    const incoming = this.normalizeCityVisitRecord(JSON.parse(JSON.stringify(rawRec)));
                    if (!this.visited[cityId]) {
                        this.visited[cityId] = incoming;
                        delete this.wishlist[cityId];
                        addedCities++;
                        addedVisits += (incoming.visits || []).length;
                    } else {
                        const existing = this.normalizeCityVisitRecord(this.visited[cityId]);
                        const existingKeys = new Set((existing.visits || []).map(v =>
                            `${v.date || ''}|${v.transport || ''}|${(v.notes || '').trim()}|${(v.tripLabel || '').trim()}`
                        ));
                        for (const v of (incoming.visits || [])) {
                            const vKey = `${v.date || ''}|${v.transport || ''}|${(v.notes || '').trim()}|${(v.tripLabel || '').trim()}`;
                            if (!existingKeys.has(vKey)) {
                                existing.visits.push(v);
                                existingKeys.add(vKey);
                                addedVisits++;
                            } else {
                                // 若同一条到访记录在导入档里多了照片或入境标记，无损补全
                                const match = existing.visits.find(ev =>
                                    `${ev.date || ''}|${ev.transport || ''}|${(ev.notes || '').trim()}|${(ev.tripLabel || '').trim()}` === vKey
                                );
                                if (match) {
                                    if (v.isEntry && !match.isEntry) match.isEntry = true;
                                    if (Array.isArray(v.photos) && v.photos.length) {
                                        const pidSet = new Set((match.photos || []).map(p => p.id));
                                        for (const p of v.photos) {
                                            if (p && p.id && !pidSet.has(p.id) && (match.photos || []).length < 5) {
                                                match.photos = match.photos || [];
                                                match.photos.push(p);
                                                pidSet.add(p.id);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        this.visited[cityId] = this.normalizeCityVisitRecord(existing);
                    }
                }
            }

            // 4. 合并民航航班记录（按日期+航班号+起降机场去重，同时补全实拍登机牌/Flight Log/拍机照）
            if (Array.isArray(data.flights)) {
                const flightKeyOf = (f) => {
                    const d = String(f.date || '').trim();
                    const fn = String(f.flightNumber || '').trim().toUpperCase().replace(/\s+/g, '');
                    const fr = String(f.fromAirportId || '').trim();
                    const to = String(f.toAirportId || '').trim();
                    const tm = String(f.time || '').trim();
                    return `${d}|${fn}|${fr}|${to}|${fn ? '' : tm}`;
                };
                const existingMap = new Map();
                for (const ef of this.flights) existingMap.set(flightKeyOf(ef), ef);

                for (const f of data.flights) {
                    if (!f || !f.fromAirportId || !f.toAirportId) continue;
                    const fn = String(f.flightNumber || '');
                    const bpId = String(f.boardingPassPhotoId || '');
                    const logId = String(f.flightLogPhotoId || '');
                    const acId = String(f.aircraftPhotoId || '');
                    if (bpId && typeof f.boardingPassPhotoData === 'string' && f.boardingPassPhotoData.startsWith('data:image/')) PhotoStore.put(bpId, f.boardingPassPhotoData);
                    if (logId && typeof f.flightLogPhotoData === 'string' && f.flightLogPhotoData.startsWith('data:image/')) PhotoStore.put(logId, f.flightLogPhotoData);
                    if (acId && typeof f.aircraftPhotoData === 'string' && f.aircraftPhotoData.startsWith('data:image/')) PhotoStore.put(acId, f.aircraftPhotoData);

                    const normalized = {
                        id: String(f.id || ('flight_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7))),
                        date: f.date ? String(f.date) : '', time: f.time ? String(f.time) : '',
                        duration: f.duration === '' || f.duration === null || f.duration === undefined ? '' : Number(f.duration),
                        flightNumber: fn, registration: String(f.registration || ''),
                        airline: AirlineRecognizer.normalizeAirlineName(f.airline || '', fn),
                        alliance: String(f.alliance || ''), aircraftModel: String(f.aircraftModel || ''),
                        aircraftAge: f.aircraftAge === '' || f.aircraftAge === null || f.aircraftAge === undefined ? '' : Number(f.aircraftAge),
                        mileageKm: (f.mileageKm ?? f.distanceKm ?? '') === '' || (f.mileageKm ?? f.distanceKm ?? '') === null ? '' : Number(f.mileageKm ?? f.distanceKm),
                        cabinClass: String(f.cabinClass || ''), seatNumber: String(f.seatNumber || ''), seatPreference: String(f.seatPreference || ''),
                        livery: String(f.livery || ''), tripLabel: String(f.tripLabel || ''),
                        fromAirportId: String(f.fromAirportId || ''), toAirportId: String(f.toAirportId || ''),
                        stopoverAirportId: String(f.stopoverAirportId || ''), stopoverDuration: f.stopoverDuration ?? '',
                        notes: String(f.notes || ''),
                        boardingPassPhotoId: bpId, flightLogPhotoId: logId, aircraftPhotoId: acId
                    };
                    const key = flightKeyOf(normalized);
                    const dup = existingMap.get(key);
                    if (dup) {
                        if (!dup.boardingPassPhotoId && bpId) dup.boardingPassPhotoId = bpId;
                        if (!dup.flightLogPhotoId && logId) dup.flightLogPhotoId = logId;
                        if (!dup.aircraftPhotoId && acId) dup.aircraftPhotoId = acId;
                        if (!dup.registration && normalized.registration) dup.registration = normalized.registration;
                        if (!dup.aircraftModel && normalized.aircraftModel) dup.aircraftModel = normalized.aircraftModel;
                        if (!dup.seatNumber && normalized.seatNumber) dup.seatNumber = normalized.seatNumber;
                        if (!dup.tripLabel && normalized.tripLabel) dup.tripLabel = normalized.tripLabel;
                        if (!dup.notes && normalized.notes) dup.notes = normalized.notes;
                        mergedFlights++;
                    } else {
                        if (this.flights.some(ef => ef.id === normalized.id)) {
                            normalized.id = 'flight_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
                        }
                        this.flights.push(normalized);
                        existingMap.set(key, normalized);
                        addedFlights++;
                    }
                }
            }

            this._flightDataVersion++;
            this._orderedFlightsCache = null; this._orderedFlightsCacheVersion = -1; this._filteredFlightsCache = null;
            this._usedAirportsCache = null; this._airportVisitedIsoCache = null; this._airportVisitedProvinceCache = null;
            this._mapVisitedCityCache = null; this._visitedIsoCache = null; this._visitedProvinceCache = null;
            if (typeof MapEngine !== 'undefined') {
                MapEngine._arcPairsCache = null; MapEngine._arcPairsCacheSignature = '';
                MapEngine._airportRouteDrawCache = null; MapEngine._airportRouteGeometryCache = null;
            }
            if (markSaved) this.commitSave(true);
            return { addedCities, addedVisits, addedFlights, mergedFlights };
        },

        loadBackupMeta() {
            if (!this.storageAvailable) return;
            try {
                const raw = window.localStorage.getItem(BACKUP_META_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && typeof parsed === 'object') {
                        this.backupMeta = {
                            editsSinceExport: Math.max(0, Number(parsed.editsSinceExport) || 0),
                            lastExportAt: parsed.lastExportAt ? String(parsed.lastExportAt) : null,
                            dismissedAtCount: Number.isFinite(Number(parsed.dismissedAtCount)) ? Number(parsed.dismissedAtCount) : -1
                        };
                    }
                }
            } catch (_) {}
        },

        saveBackupMeta() {
            if (!this.storageAvailable) return;
            try {
                window.localStorage.setItem(BACKUP_META_KEY, JSON.stringify(this.backupMeta));
            } catch (_) {}
        },

        recordBackupEdit() {
            this.backupMeta.editsSinceExport = (this.backupMeta.editsSinceExport || 0) + 1;
            this.saveBackupMeta();
        },

        markJsonBackupExported() {
            this.backupMeta.editsSinceExport = 0;
            this.backupMeta.lastExportAt = new Date().toISOString();
            this.backupMeta.dismissedAtCount = -1;
            this.saveBackupMeta();
            if (typeof UI !== 'undefined' && UI.updateSaveIndicators) UI.updateSaveIndicators();
        },

        shouldShowBackupReminder() {
            const edits = this.backupMeta.editsSinceExport || 0;
            if (this.backupMeta.dismissedAtCount >= 0 && edits - this.backupMeta.dismissedAtCount < 8) return false;
            if (edits >= 10) return true;
            if (this.backupMeta.lastExportAt) {
                const days = (Date.now() - new Date(this.backupMeta.lastExportAt).getTime()) / 86400000;
                if (days >= 30 && edits >= 1) return true;
            }
            return false;
        },

        invalidateCaches() {
            this._flightDataVersion++;
            this._orderedFlightsCache = null;
            this._orderedFlightsCacheVersion = -1;
            this._orderedFlightsSignature = '';
            this._filteredFlightsCache = null;
            this._usedAirportsCache = null;
            this._airportVisitedIsoCache = null;
            this._airportVisitedProvinceCache = null;
            this._mapVisitedCityCache = null;
            this._visitedIsoCache = null;
            this._visitedProvinceCache = null;
            if (typeof MapEngine !== 'undefined') {
                MapEngine._arcPairsCache = null;
                MapEngine._arcPairsCacheSignature = '';
                MapEngine._airportRouteDrawCache = null;
                MapEngine._airportRouteGeometryCache = null;
                if (MapEngine.wake) MapEngine.wake();
            }
        },

        // 支持防抖落盘：在手账高频打字时传 { debounce: true } 避免每次按键全量 JSON 序列化阻塞主线程
        markDirty(opts = {}) {
            this.initialDemoArchive = null;
            this.isDirty = true;
            this.invalidateCaches();
            if (!opts.debounce) this.recordBackupEdit();
            if (opts.debounce) {
                if (this._storageDebounceTimer) clearTimeout(this._storageDebounceTimer);
                this._storageDebounceTimer = setTimeout(() => {
                    this._storageDebounceTimer = null;
                    this.persistToStorage(false);
                }, 300);
            } else {
                if (this._storageDebounceTimer) {
                    clearTimeout(this._storageDebounceTimer);
                    this._storageDebounceTimer = null;
                }
                this.persistToStorage(false);
            }
            UI.updateSaveIndicators();
        },

        flushPendingStorage() {
            if (this._storageDebounceTimer) {
                clearTimeout(this._storageDebounceTimer);
                this._storageDebounceTimer = null;
                this.persistToStorage(false);
            }
        },

        persistToStorage(updateSavedTime = false) {
            if (!this.storageAvailable) {
                this.lastStorageError = '当前浏览环境不支持或禁用了 localStorage 本地写入';
                return false;
            }
            try {
                const writeSnapshot = (snapshot) => {
                    if (this.initialDemoArchive !== null) snapshot.initialDemo = true;
                    const raw = JSON.stringify(snapshot);
                    window.localStorage.setItem(STORAGE_KEY, raw);
                    if (this.initialDemoArchive !== null) this.initialDemoArchive = raw;
                };
                // 若 IndexedDB 不可用，尝试携带照片存入 localStorage；超限时自动降级为仅存元数据
                const useInlinePhotos = !PhotoStore.db && PhotoStore.memory.size > 0;
                const snap = this.buildSnapshot({ includePhotos: useInlinePhotos });
                if (!updateSavedTime && this.lastSavedAt) {
                    snap.savedAt = this.lastSavedAt;
                }
                let degradedWithoutInlinePhotos = false;
                try {
                    writeSnapshot(snap);
                } catch (quotaErr) {
                    const slimSnap = this.buildSnapshot({ includePhotos: false });
                    if (!updateSavedTime && this.lastSavedAt) slimSnap.savedAt = this.lastSavedAt;
                    writeSnapshot(slimSnap);
                    if (useInlinePhotos) degradedWithoutInlinePhotos = true;
                }
                this.lastAutoSavedAt = new Date().toISOString();
                if (updateSavedTime) {
                    this.lastSavedAt = snap.savedAt;
                }
                if (degradedWithoutInlinePhotos) {
                    this.lastStorageError = 'localStorage 空间紧张：已保存文字与航班数据，但无 IndexedDB 时内联照片无法存入，请立即导出完整 .json 备份';
                    if (!this._storageErrorNotified && typeof UI !== 'undefined' && UI.showToast) {
                        this._storageErrorNotified = true;
                        UI.showToast(this.lastStorageError, 'warning', { duration: 6000 });
                    }
                } else {
                    this.lastStorageError = '';
                    this._storageErrorNotified = false;
                }
                return true;
            } catch (e) {
                const isQuota = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
                this.lastStorageError = isQuota
                    ? '浏览器本地存储空间已满（QuotaExceededError），本次修改未能写入 localStorage，请立即导出 .json 完整备份！'
                    : `本地存储写入失败（${e?.message || '未知异常'}），请及时导出 .json 完整备份防丢失！`;
                console.warn('本地存储写入失败:', e);
                if (!this._storageErrorNotified && typeof UI !== 'undefined' && UI.showToast) {
                    this._storageErrorNotified = true;
                    UI.showToast(this.lastStorageError, 'warning', { duration: 6500 });
                }
                return false;
            }
        },

        commitSave(silent = false) {
            this.flushPendingStorage();
            if (this.selectedCityId) {
                UI.syncJournalFormToState(false);
            }
            const ok = this.persistToStorage(true);
            this.isDirty = !ok;
            if (ok) {
                StorageGuardian.pushSnapshot('手动保存恢复点');
            }
            UI.updateSaveIndicators();
            if (!silent) {
                SoundEngine.playSave();
                if (ok) {
                    const msg = this.dataMode === 'airport'
                        ? `已保存全部修改！当前共记录 ${this.flights.length} 段航班`
                        : `已保存全部修改！当前共点亮 ${Object.keys(this.visited).length} 座城市`;
                    UI.showToast(msg, 'success');
                } else {
                    UI.showToast('当前浏览环境受限，请点击「海报/存档」下载 .json 文件保存', 'warning');
                }
            }
            return ok;
        }
    };
