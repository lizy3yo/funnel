/**
 * Production build — zero-config, one dependency (esbuild).
 *  - Bundles + minifies each page's ES module (tree-shaken, one request per page)
 *  - Minifies CSS and inlines it into every HTML page (no render-blocking stylesheet request)
 *  - Content-hashes JS file names (safe to cache for a year)
 *  - Copies static assets and writes host headers for Netlify / Vercel / Cloudflare Pages
 */
import { build, transform } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const SRC = 'src';
const OUT = 'dist';
const PAGES = ['index.html', 'thank-you.html', 'legal.html'];
const ENTRIES = { 'index.html': 'assets/js/index.js', 'thank-you.html': 'assets/js/thank-you.js' };

await rm(OUT, { recursive: true, force: true });
await mkdir(join(OUT, 'assets/js'), { recursive: true });

// 1. CSS → minified string (font urls rewritten for inlining at the site root)
const rawCss = await readFile(join(SRC, 'assets/css/main.css'), 'utf8');
const { code: css } = await transform(rawCss, { loader: 'css', minify: true, target: ['chrome100', 'safari15', 'firefox100'] });
const inlineCss = css.replace(/url\(\.\.\//g, 'url(assets/');

// 2. JS bundles
const jsNames = {};
for (const [page, entry] of Object.entries(ENTRIES)) {
  const res = await build({
    entryPoints: [join(SRC, entry)], bundle: true, minify: true, format: 'esm',
    target: ['es2020', 'safari15'], write: false, legalComments: 'none',
  });
  const code = res.outputFiles[0].text;
  const hash = createHash('sha256').update(code).digest('hex').slice(0, 8);
  const name = entry.replace(/\.js$/, `.${hash}.js`);
  await writeFile(join(OUT, name), code);
  jsNames[page] = { entry, name, bytes: code.length };
}

// 3. HTML: inline CSS, point to hashed bundle, strip comments/indentation
for (const page of PAGES) {
  let html = await readFile(join(SRC, page), 'utf8');
  html = html.replace(/<link rel="stylesheet" href="assets\/css\/main\.css">/, `<style>${inlineCss}</style>`);
  if (jsNames[page]) html = html.replace(jsNames[page].entry, jsNames[page].name);
  html = html
    .replace(/<!--(?!\[)[\s\S]*?-->/g, '')
    .replace(/\n\s+/g, '\n')
    .replace(/\n{2,}/g, '\n');
  await writeFile(join(OUT, page), html);
}

// 4. Static assets
for (const dir of ['img', 'media', 'fonts', 'vendor']) {
  await cp(join(SRC, 'assets', dir), join(OUT, 'assets', dir), { recursive: true });
}

// 5. Hosting headers: long cache for fingerprinted/static assets, revalidate HTML, basic security headers
const headers = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  X-Frame-Options: SAMEORIGIN
/*.html
  Cache-Control: public, max-age=0, must-revalidate
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;
await writeFile(join(OUT, '_headers'), headers);
await writeFile(join(OUT, 'vercel.json'), JSON.stringify({
  cleanUrls: false,
  headers: [
    { source: '/assets/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    { source: '/(.*)', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    ] },
  ],
}, null, 2));

// Report
const sizeOf = async (p) => (await stat(p)).size;
console.log('\nBuild complete → dist/');
for (const page of PAGES) console.log(`  ${page.padEnd(16)} ${(await sizeOf(join(OUT, page)) / 1024).toFixed(1)} KB (CSS inlined)`);
for (const { name, bytes } of Object.values(jsNames)) console.log(`  ${name.padEnd(36)} ${(bytes / 1024).toFixed(1)} KB`);
const media = await readdir(join(OUT, 'assets/media'));
for (const m of media) console.log(`  assets/media/${m.padEnd(22)} ${(await sizeOf(join(OUT, 'assets/media', m)) / 1024).toFixed(0)} KB (loaded after first paint)`);
