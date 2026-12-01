/** The preview clip and video library must stay out of the page-load window; they start on engagement or after 6s. */
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const PORT = 5200;
const server = spawn(process.execPath, ['serve.mjs', 'dist', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--autoplay-policy=no-user-gesture-required'] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const watch = async () => {
  const p = await browser.newPage();
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const t0 = Date.now(); const hits = {};
  p.on('request', (r) => { const u = r.url(); if (u.includes('preview-640.mp4') && !hits.preview) hits.preview = Date.now() - t0; if (u.includes('hls.light') && !hits.hls) hits.hls = Date.now() - t0; });
  await p.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
  return { p, hits, t0 };
};
try {
  // 1) No engagement: nothing during load, fallback starts the preview at ~6s
  let { p, hits } = await watch();
  await wait(3000);
  assert.ok(!hits.preview && !hits.hls, `nothing heavy during the first 3s (got ${JSON.stringify(hits)})`);
  await wait(5000);
  const state1 = await p.evaluate(() => document.querySelector('[data-player]').dataset.state);
  assert.ok(hits.preview >= 5500, `fallback preview after ~6s (got ${hits.preview}ms)`);
  console.log(`  ✓ no interaction: preview requested at ${hits.preview} ms (fallback), state "${state1}"; nothing loaded during page load`);
  await p.close();
  // 2) Visitor scrolls at 1s: preview starts right away
  ({ p, hits } = await watch());
  await wait(1000);
  await p.evaluate(() => scrollBy(0, 40));
  await wait(1500);
  const state2 = await p.evaluate(() => document.querySelector('[data-player]').dataset.state);
  assert.ok(hits.preview && hits.preview < 2600, `preview starts on scroll (got ${hits.preview}ms)`);
  assert.equal(state2, 'preview');
  await wait(2000);
  assert.ok(hits.hls, 'video library preloaded after engagement');
  console.log(`  ✓ scroll at 1 s: preview requested at ${hits.preview} ms, playing ("${state2}"); video library preloaded at ${hits.hls} ms`);
  await p.close();
} finally { await browser.close(); server.kill(); }
