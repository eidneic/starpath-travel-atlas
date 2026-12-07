const { createHash } = require('node:crypto');
const { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');

const root = path.resolve(__dirname, '..');
const src = path.join(root, 'src');
const dist = path.join(root, 'dist');
const entryName = '星迹环球旅行足迹图鉴 - Starpath Global Travel Footprint Atlas.html';
const entryUrl = `./${encodeURIComponent(entryName)}`;

const modules = [
    'data/constants.js',
    'data/cities.js',
    'data/airports.js',
    'data/aircraft.js',
    'core/geo.js',
    'core/storage.js',
    'core/services.js',
    'core/map-engine.js',
    'ui/ui-core.js',
    'ui/ui-flights.js',
    'ui/ui-boarding-pass.js',
    'ui/ui-passport.js',
    'ui/ui-galleries.js',
    'ui/ui-trips.js',
    'ui/ui-planner.js',
    'ui/ui-photobook.js',
    'ui/ui-export-search.js',
    'app.js',
];

const vendors = {
    INJECT_TAILWIND: 'tailwind-3.4.17.js',
    INJECT_D3: 'd3-7.9.2.min.js',
    INJECT_TOPOJSON: 'topojson-client-3.1.0.min.js',
};

const geoFiles = {
    world_110m_v2: 'countries-110m-2.0.2.json',
    china_provinces_ne_v1: 'china-provinces-natural-earth-5.1.1.geojson',
};

const fontMimeTypes = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };

function readSource(relativePath) {
    return readFileSync(path.join(src, relativePath), 'utf8');
}

function replaceOnce(source, marker, content) {
    const index = source.indexOf(marker);
    if (index === -1 || source.indexOf(marker, index + marker.length) !== -1) {
        throw new Error(`Expected exactly one marker: ${marker}`);
    }
    return source.slice(0, index) + content + source.slice(index + marker.length);
}

function inlineScript(code) {
    if (/<\/script[\s/>]/i.test(code)) throw new Error('Inline JavaScript contains an HTML closing script tag');
    return `<script>\n${code.trimEnd()}\n</script>`;
}

function inlineData(value, attribute = '') {
    const json = JSON.stringify(value).replace(/</g, '\\u003c');
    return `<script type="application/json"${attribute}>${json}</script>`;
}

function inlineFonts() {
    const fonts = {};
    const digests = new Map();
    const sheets = {};
    for (const name of ['font-awesome', 'google-fonts']) {
        sheets[name] = readSource(`vendor/${name}.css`).replace(/starpath-font:([\w.-]+)/g, (_, file) => {
            if (!digests.has(file)) {
                const type = fontMimeTypes[path.extname(file)];
                if (!type) throw new Error(`Unrecognized font file: ${file}`);
                const font = readFileSync(path.join(src, 'vendor', 'fonts', file));
                const digest = createHash('sha256').update(font).digest('hex');
                fonts[digest] ??= { type, data: font.toString('base64') };
                digests.set(file, digest);
            }
            return `starpath-font:${digests.get(file)}`;
        });
    }
    return inlineData({ fonts, sheets });
}

function publicSourceUrl() {
    const repository = process.env.GITHUB_REPOSITORY;
    const revision = process.env.GITHUB_SHA;
    return /^[\w.-]+\/[\w.-]+$/.test(repository ?? '') && /^[a-f0-9]{40}$/.test(revision ?? '')
        ? `https://github.com/${repository}/archive/${revision}.zip`
        : 'https://github.com/eidneic/starpath-travel-atlas';
}

function inlineNotices(sourceUrl) {
    const files = readdirSync(path.join(src, 'vendor'))
        .filter(file => /-(?:LICENSE|OFL)\.txt$/.test(file)).sort();
    const notices = files.map(file => `${file}\n${readSource(`vendor/${file}`).trimEnd()}`).join('\n\n');
    const license = readFileSync(path.join(root, 'LICENSE'), 'utf8').trimEnd();
    const projectNotice = [
        '星迹 · 环球旅行足迹图鉴 | SPDX-License-Identifier: AGPL-3.0-only',
        'Copyright © 2026 eidneic',
        `Corresponding source: ${sourceUrl}`,
        license,
        'Third-party notices',
        notices,
    ].join('\n\n');
    return `<!--\n${projectNotice.replace(/-->/g, '-- >')}\n-->`;
}

function pagesIndex() {
    return Buffer.from(`<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=${entryUrl}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>星迹 · 环球旅行足迹图鉴</title>
<p><a href="${entryUrl}">打开星迹 · 环球旅行足迹图鉴</a></p>
</html>
`);
}

function readApplication() {
    return modules.map(file => {
        const code = readSource(`js/${file}`);
        new Script(code, { filename: `src/js/${file}` });
        return `// src/js/${file}\n${code.trimEnd()}`;
    }).join('\n\n');
}

function checkHtmlScripts(html) {
    const scripts = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
    let count = 0;
    for (const [, attributes, code] of html.matchAll(scripts)) {
        if (/\btype="application\/json"/.test(attributes)) {
            JSON.parse(code);
            continue;
        }
        new Script(code, { filename: `dist/${entryName} (script ${++count})` });
    }
    return count;
}

function build(checkOnly, includePagesIndex) {
    let html = readSource('index.template.html');
    const sourceUrl = publicSourceUrl();
    html = replaceOnce(html, '__STARPATH_SOURCE_URL__', sourceUrl);
    for (const [marker, file] of Object.entries(vendors)) {
        html = replaceOnce(html, `<!-- ${marker} -->`, inlineScript(readSource(`vendor/${file}`)));
    }
    html = replaceOnce(html, '<!-- INJECT_FONT_DATA -->', inlineFonts());
    const css = readSource('css/styles.css');
    if (/<\/style[\s/>]/i.test(css)) throw new Error('Inline CSS contains an HTML closing style tag');
    html = replaceOnce(html, '<!-- INJECT_CSS -->', `<style>\n${css.trimEnd()}\n    </style>`);

    const geodata = Object.entries(geoFiles).map(([key, file]) => {
        const data = JSON.parse(readSource(`vendor/${file}`));
        return inlineData(data, ` data-starpath-geodata="${key}"`);
    });
    html = replaceOnce(html, '<!-- INJECT_JS -->', [
        inlineNotices(sourceUrl), ...geodata, inlineScript(readApplication()),
    ].join('\n    '));
    const scriptCount = checkHtmlScripts(html);
    const htmlBytes = Buffer.from(html);

    const manifestName = 'manifest.webmanifest';
    const manifest = replaceOnce(readSource(`pwa/${manifestName}`), '"__STARPATH_ENTRY_URL__"', JSON.stringify(entryUrl));
    const iconFiles = JSON.parse(manifest).icons.map(icon => path.basename(icon.src));
    const pwaFiles = new Map([[manifestName, Buffer.from(manifest)]]);
    for (const file of iconFiles) pwaFiles.set(file, readFileSync(path.join(src, 'pwa', file)));

    const worker = readSource('sw.js');
    new Script(worker, { filename: 'src/sw.js' });
    const revisionHash = createHash('sha256').update(htmlBytes).update(worker);
    for (const [file, data] of pwaFiles) revisionHash.update(`${file}:${data.length}\n`).update(data);
    const revision = revisionHash.digest('hex').slice(0, 16);
    const cacheFiles = [...pwaFiles.keys()].map(file => JSON.stringify(file)).join(', ');
    const workerWithEntry = replaceOnce(worker, '"__STARPATH_ENTRY_URL__"', JSON.stringify(entryUrl));
    const distWorker = replaceOnce(workerWithEntry, '// INJECT_PWA_FILES', `${cacheFiles},`);
    const workerBytes = Buffer.from(replaceOnce(distWorker, '__STARPATH_BUILD_REVISION__', revision));
    new Script(workerBytes.toString('utf8'), { filename: 'dist/sw.js' });

    const files = new Map([
        [entryName, htmlBytes], ['sw.js', workerBytes], ...pwaFiles,
    ]);
    if (includePagesIndex) files.set('index.html', pagesIndex());
    if (!checkOnly) mkdirSync(dist, { recursive: true });
    for (const [file, bytes] of files) {
        const target = path.join(dist, file);
        if (checkOnly) {
            if (!existsSync(target) || !readFileSync(target).equals(bytes)) {
                throw new Error(`Out of date: dist/${file}. Run node scripts/build.js.`);
            }
        } else {
            writeFileSync(target, bytes);
        }
    }

    console.log(`${modules.length} app modules, ${scriptCount} inline scripts, PWA revision ${revision}`);
    for (const file of modules) console.log(`  src/js/${file}`);
    for (const [file, bytes] of files) console.log(`  dist/${file}  ${bytes.length.toLocaleString('en-US')} bytes`);
}

try {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length === 1 && !['--check', '--pages'].includes(args[0]))) {
        throw new Error('Usage: node scripts/build.js [--check | --pages]');
    }
    build(args[0] === '--check', args[0] === '--pages');
} catch (error) {
    console.error(error.stack || error);
    process.exitCode = 1;
}
