/** Full-page mobile + desktop captures of the VSL page, plus the ?hl= hook variant. */
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const PORT = 5192;
const server = spawn(process.execPath, ['serve.mjs', 'dist', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const shot = async (name, vp, url, full = false) => {
  const p = await browser.newPage();
  await p.setViewport(vp);
  await p.goto(`http://localhost:${PORT}${url}`, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 1500));
  const info = await p.evaluate(() => ({ h1: document.getElementById('headline').innerHTML, docW: document.documentElement.scrollWidth, sections: [...document.querySelectorAll('main h2')].map((h) => h.textContent + (h.closest('[hidden]') ? ' (hidden)' : '')) }));
  console.log(name, JSON.stringify(info));
  await p.screenshot({ path: `reports/screens/${name}.png`, fullPage: full });
  await p.close();
};
try {
  const m = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  await shot('14-mobile-hero-hook', m, '/');
  await shot('15-mobile-full-page', { ...m, deviceScaleFactor: 1 }, '/', true);
  await shot('16-mobile-hook-variant', m, '/?hl=no-experience');
  await shot('17-desktop-full-page', { width: 1440, height: 900 }, '/', true);
} finally { await browser.close(); server.kill(); }
