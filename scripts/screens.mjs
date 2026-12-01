/**
 * Real-browser screenshots of every funnel state (mobile 390×844 @3x-equivalent, desktop 1440×900).
 * Usage: npm run build && node scripts/screens.mjs
 */
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';

const PORT = 5190;
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const server = spawn(process.execPath, ['serve.mjs', 'dist', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const base = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--autoplay-policy=no-user-gesture-required'] });

async function shoot(name, viewport, url, steps = async () => {}) {
  const page = await browser.newPage();
  await page.emulateTimezone('Australia/Sydney');
  await page.setViewport(viewport);
  await page.goto(base + url, { waitUntil: 'networkidle0' });
  await page.evaluate(() => { localStorage.clear(); });
  await steps(page);
  await wait(500);
  await page.screenshot({ path: `reports/screens/${name}.png` });
  await page.close();
}
const mobile = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const desktop = { width: 1440, height: 900, deviceScaleFactor: 1 };

try {
  await shoot('01-mobile-locked', mobile, '/');
  await shoot('02-mobile-watching', mobile, '/', async (p) => {
    await p.evaluate(() => { document.querySelectorAll('[data-bigbtn]').forEach((b) => b.style.setProperty('--p', 0.62)); document.querySelector('[data-cta-hint]').innerHTML = 'Unlocks in <b>3:16</b>. Keep watching.'; });
  });
  await shoot('03-mobile-unlocked', mobile, '/?unlock=1');
  const open = async (p) => { await p.click('#cta .bigbtn'); await wait(400); };
  await shoot('04-mobile-popup-q1', mobile, '/?unlock=1', open);
  await shoot('05-mobile-popup-details', mobile, '/?unlock=1', async (p) => {
    await open(p); await p.click('[data-q=experience] .opt'); await wait(400); await p.click('[data-q=budget] .opt:nth-child(2)'); await wait(500);
  });
  await shoot('06-mobile-popup-phone', mobile, '/?unlock=1', async (p) => {
    await open(p); await p.click('[data-q=experience] .opt'); await wait(400); await p.click('[data-q=budget] .opt:nth-child(2)'); await wait(500);
    await p.type('#fn', 'Sam'); await p.type('#ln', 'Taylor'); await p.type('#em', 'sam@example.com'); await p.click('[data-next-details]'); await wait(500);
  });
  await shoot('07-mobile-thank-you', mobile, '/thank-you.html', async (p) => {
    await p.evaluate(() => sessionStorage.setItem('cai_lead', JSON.stringify({ fn: 'Sam', e164: '+61412345678', iso: 'AU', at: Date.now() })));
    await p.reload({ waitUntil: 'networkidle0' });
  });
  await shoot('08-desktop-locked', desktop, '/');
  await shoot('09-desktop-unlocked-popup', desktop, '/?unlock=1', open);
  await shoot('10-desktop-thank-you', desktop, '/thank-you.html', async (p) => {
    await p.evaluate(() => sessionStorage.setItem('cai_lead', JSON.stringify({ fn: 'Sam', e164: '+61412345678', iso: 'AU', at: Date.now() })));
    await p.reload({ waitUntil: 'networkidle0' });
  });
  console.log('screens saved to reports/screens');
} finally {
  await browser.close();
  server.kill();
}
