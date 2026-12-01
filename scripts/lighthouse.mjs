/**
 * Lighthouse performance reports for the production build, served locally with brotli + cache headers.
 *  - Mobile = Lighthouse default: Moto G Power emulation, slow 4G (150 ms RTT, 1.6 Mbps), 4× CPU slowdown.
 *  - Desktop = Lighthouse desktop preset.
 *  - Each page/device runs 3 times; the median run (by performance score) is kept, as Google recommends
 *    for lab data, because single runs vary.
 * Usage: npm run build && npm run lighthouse
 */
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const PORT = 5180;
const RUNS = Number(process.env.RUNS || 3);
const TMP = '.lighthouse-tmp';
mkdirSync(TMP, { recursive: true });
mkdirSync('reports', { recursive: true });
const server = spawn(process.execPath, ['serve.mjs', 'dist', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));

const pages = [['vsl', '/'], ['thank-you', '/thank-you.html']];
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const summary = [];
try {
  for (const [name, path] of pages) {
    for (const preset of ['mobile', 'desktop']) {
      const runs = [];
      for (let i = 0; i < RUNS; i++) {
        const out = `${TMP}/${name}-${preset}-${i}`;
        const args = ['-y', 'lighthouse@13.6.0', `http://localhost:${PORT}${path}`, '--output=html', '--output=json',
          `--output-path=${out}`, '--chrome-flags="--headless=new"', '--quiet',
          '--only-categories=performance,accessibility,best-practices,seo'];
        if (preset === 'desktop') args.push('--preset=desktop');
        spawnSync(npx, args, { stdio: 'inherit', shell: true });
        const r = JSON.parse(readFileSync(`${out}.report.json`, 'utf8'));
        runs.push({ out, r, score: r.categories.performance.score });
      }
      runs.sort((a, b) => a.score - b.score);
      const med = runs[Math.floor(runs.length / 2)];
      const dest = `reports/lighthouse-${name}-${preset}`;
      copyFileSync(`${med.out}.report.html`, `${dest}.html`);
      copyFileSync(`${med.out}.report.json`, `${dest}.json`);
      const { r } = med;
      const a = r.audits;
      summary.push({
        page: name, device: preset,
        performance: Math.round(r.categories.performance.score * 100),
        runs: runs.map((x) => Math.round(x.score * 100)).join('/'),
        accessibility: Math.round(r.categories.accessibility.score * 100),
        bestPractices: Math.round(r.categories['best-practices'].score * 100),
        seo: Math.round(r.categories.seo.score * 100),
        FCP: a['first-contentful-paint'].displayValue,
        LCP: a['largest-contentful-paint'].displayValue,
        TBT: a['total-blocking-time'].displayValue,
        CLS: a['cumulative-layout-shift'].displayValue,
        SI: a['speed-index'].displayValue,
        weight: a['total-byte-weight'].displayValue,
      });
    }
  }
} finally {
  server.kill();
  rmSync(TMP, { recursive: true, force: true });
}
console.table(summary);
writeFileSync('reports/summary.json', JSON.stringify(summary, null, 2));
