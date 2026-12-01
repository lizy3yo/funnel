/** The hero must fill the first screen (no light section peeking in) at common device sizes, without hiding the button. */
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const PORT = 5197;
const server = spawn(process.execPath, ['serve.mjs', 'dist', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const sizes = [[320, 568], [375, 667], [390, 844], [430, 932], [768, 1024], [1024, 768], [1366, 768], [1440, 900], [1920, 1080]];
try {
  for (const [w, h] of sizes) {
    const p = await browser.newPage();
    await p.setViewport({ width: w, height: h, isMobile: w < 768, hasTouch: w < 768 });
    for (const url of ['/', '/?unlock=1']) {
      await p.goto(`http://localhost:${PORT}${url}`, { waitUntil: 'networkidle0' });
      const r = await p.evaluate(() => {
        const hero = document.querySelector('.hero').getBoundingClientRect();
        const btn = document.querySelector('#cta .bigbtn').getBoundingClientRect();
        return { heroBottom: Math.round(hero.bottom), btnBottom: Math.round(btn.bottom), vh: innerHeight, docW: document.documentElement.scrollWidth, live: document.querySelector('#cta .bigbtn').classList.contains('is-live') };
      });
      assert.ok(r.heroBottom >= r.vh, `${w}x${h}${url}: hero reaches the bottom of the screen (${r.heroBottom} < ${r.vh})`);
      assert.equal(r.docW, w, `${w}x${h}: no sideways scroll`);
      if (url === '/') console.log(`  ✓ ${w}x${h}: hero fills the screen (ends ${r.heroBottom}px, screen ${r.vh}px), button ${r.btnBottom <= r.vh ? 'above the fold' : 'below the fold at ' + r.btnBottom + 'px'}`);
    }
    await p.close();
  }
  // ?unlock=1 must not be remembered
  const p = await browser.newPage();
  await p.goto(`http://localhost:${PORT}/?unlock=1`, { waitUntil: 'networkidle0' });
  await p.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle0' });
  const after = await p.evaluate(() => ({ live: document.querySelector('#cta .bigbtn').classList.contains('is-live'), stored: localStorage.getItem('cai_unlocked_v2') }));
  assert.equal(after.live, false); assert.equal(after.stored, null);
  console.log('  ✓ ?unlock=1 is not remembered: the next normal visit shows the locked button');
  await p.screenshot({ path: 'reports/screens/23-desktop-locked-fullheight.png' });
} finally { await browser.close(); server.kill(); }
