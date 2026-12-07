const CACHE_PREFIX = `starpath-offline:${self.registration.scope}:`;
const CACHE_NAME = `${CACHE_PREFIX}__STARPATH_BUILD_REVISION__`;
const SHELL_URL = new URL("__STARPATH_ENTRY_URL__", self.registration.scope).href;
const SHELL_PATH = new URL(SHELL_URL).pathname;
const LEGACY_ENTRY_PATHS = new Set([
    './',
    './index.html',
    './星迹环球旅行足迹图鉴.html',
].map(path => new URL(path, self.registration.scope).pathname));
const INSTALL_URLS = [
    SHELL_URL,
    // INJECT_PWA_FILES
].map(path => new URL(path, self.registration.scope).href);

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        await cache.addAll(INSTALL_URLS.map(url => new Request(url, { cache: 'reload' })));
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names
            .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
            .map(name => caches.delete(name)));
        await self.clients.claim();
    })());
});

async function serveShell(request) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
        const response = await fetch(request, { signal: controller.signal });
        if (response.ok) return response;
    } catch (_) {
        // Offline and timeout both use the installed shell.
    } finally {
        clearTimeout(timeout);
    }
    const cache = await caches.open(CACHE_NAME);
    return await cache.match(SHELL_URL) || Response.error();
}

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (!/^https?:$/.test(url.protocol)) return;

    if (url.pathname === SHELL_PATH && url.origin === self.location.origin) {
        event.respondWith(serveShell(request));
        return;
    }
    if (request.mode === 'navigate' && url.origin === self.location.origin && LEGACY_ENTRY_PATHS.has(url.pathname)) {
        const target = new URL(SHELL_URL);
        target.search = url.search;
        event.respondWith(Response.redirect(target.href));
        return;
    }
    if (request.mode === 'navigate') return;

    const cache = caches.open(CACHE_NAME).catch(() => null);
    const network = fetch(request).then(async response => {
        if (response.ok || response.type === 'opaque') {
            const store = await cache;
            await store?.put(request, response.clone()).catch(() => {});
        }
        return response;
    }).catch(() => null);

    event.waitUntil(network.then(() => {}));
    event.respondWith((async () => {
        const store = await cache;
        const cached = await store?.match(request).catch(() => null);
        return cached || await network || Response.error();
    })());
});
