/** Legal page Back: at the top of the policy, returns to the same spot on the funnel. */
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const PORT = 5198;
const base = `http://localhost:${PORT}`;
const server = spawn(process.execPath, ['serve.mjs', 'dist', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const p = await browser.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${base}/`, { waitUntil: 'networkidle0' });
  // Footer link → legal page
  await p.evaluate(() => document.querySelector('.footer__links a[href="legal.html#terms"]').scrollIntoView());
  const scrollBefore = await p.evaluate(() => Math.round(scrollY));
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle0' }), p.click('.footer__links a[href="legal.html#terms"]')]);
  // Use the in-page tabs a few times, scroll down: Back must still be visible
  await p.click('.legal__nav a[href="#cookies"]'); await wait(200);
  await p.click('.legal__nav a[href="#privacy"]'); await wait(200);
  await p.evaluate(() => scrollTo(0, 0)); await wait(200);
  const vis = await p.evaluate(() => { const b = document.querySelector('.legal .backbtn').getBoundingClientRect(); const nav = document.querySelector('.legal__nav').getBoundingClientRect(); const h1 = document.querySelector('.legal h1').getBoundingClientRect(); return { top: Math.round(b.top), h: Math.round(b.height), w: Math.round(b.width), aboveTabs: b.bottom <= nav.top, aboveTitle: b.bottom <= h1.top, left: Math.round(b.left) }; });
  assert.ok(vis.aboveTabs && vis.aboveTitle, 'Back sits at the top of the policy, above the tabs and title');
  assert.ok(vis.h >= 44, 'tap target ≥ 44px');
  await p.screenshot({ path: 'reports/screens/24-mobile-legal-back.png' });
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}), p.click('.legal .backbtn')]);
  await wait(600);
  const back = await p.evaluate(() => ({ path: location.pathname, scroll: Math.round(scrollY) }));
  assert.equal(back.path, '/');
  assert.ok(Math.abs(back.scroll - scrollBefore) < 80, `returned to the same spot (${back.scroll} vs ${scrollBefore})`);
  console.log(`  ✓ footer → legal → section tabs → Back returns to the funnel at the same scroll position (${back.scroll}px)`);
  console.log(`  ✓ Back sits at the top of the policy, above the tabs and title (left ${vis.left}px, ${vis.w}×${vis.h}px tap target)`);
  // New tab (e.g. from the popup consent links): Back goes to the funnel start
  const n = await browser.newPage();
  await n.goto(`${base}/legal.html#terms`, { waitUntil: 'networkidle0' });
  await Promise.all([n.waitForNavigation({ waitUntil: 'networkidle0' }), n.click('.legal .backbtn')]);
  assert.equal(await n.evaluate(() => location.pathname), '/');
  console.log('  ✓ opened in a new tab: Back goes to the funnel');
} finally { await browser.close(); server.kill(); }
