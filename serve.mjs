/**
 * Tiny production-like static server for local testing and Lighthouse runs:
 * brotli/gzip compression + the same cache headers the hosting config sets.
 * Usage: node serve.mjs [dir=dist] [port=5173]
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { brotliCompressSync, gzipSync, constants } from 'node:zlib';

const root = resolve(process.argv[2] || 'dist');
const port = Number(process.argv[3] || process.env.PORT || 5173);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png',
  '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.ics': 'text/calendar',
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg']);
const cache = new Map();

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    const info = await stat(file);
    const ext = extname(file);
    const headers = {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    };
    let body = await readFile(file);

    // Range requests (Safari requires them for <video>)
    if (ext === '.mp4' && req.headers.range) {
      const [s, e] = req.headers.range.replace('bytes=', '').split('-');
      const start = Number(s);
      const end = e ? Number(e) : info.size - 1;
      res.writeHead(206, { ...headers, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${info.size}`, 'Content-Length': end - start + 1 });
      res.end(body.subarray(start, end + 1));
      return;
    }

    const enc = req.headers['accept-encoding'] || '';
    if (COMPRESSIBLE.has(ext)) {
      const key = `${file}:${info.mtimeMs}`;
      if (/\bbr\b/.test(enc)) {
        body = cache.get(key + 'br') || brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
        cache.set(key + 'br', body);
        headers['Content-Encoding'] = 'br';
      } else if (/gzip/.test(enc)) {
        body = gzipSync(body, { level: 9 });
        headers['Content-Encoding'] = 'gzip';
      }
      headers.Vary = 'Accept-Encoding';
    } else if (ext === '.mp4') headers['Accept-Ranges'] = 'bytes';
    res.writeHead(200, { ...headers, 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  }
}).listen(port, () => console.log(`Serving ${root} → http://localhost:${port}`));
