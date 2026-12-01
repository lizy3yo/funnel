/** Mobile QA at 320 / 360 / 390 px: header on one line, resume overlay doesn't overlap, no sideways scroll. */
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const PORT = 5194;
const server = spawn(process.execPath, ['serve.mjs', 'dist', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const overlap = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
try {
  for (const width of [320, 360, 390]) {
    const p = await browser.newPage();
    await p.setViewport({ width, height: 740, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await p.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle0' });
    await p.evaluate(() => { localStorage.setItem('cai_vsl', JSON.stringify({ t: 197 })); });
    await p.goto(`http://localhost:${PORT}/?unlock=1&hl=no-time`, { waitUntil: 'networkidle0' });
    await new Promise((r) => setTimeout(r, 1200));
    const r = await p.evaluate(() => {
      const box = (s) => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, h: b.height }; };
      return {
        docW: document.documentElement.scrollWidth,
        header: box('.header'), logo: box('.logo'),
        headerCtaShown: getComputedStyle(document.querySelector('.header__cta')).display !== 'none',
        state: document.querySelector('[data-player]').dataset.state,
        text: box('.cover__text'), alt: box('[data-cover-alt]'), btn: box('.cover__btn'), player: box('.player'),
        cta: box('#cta .bigbtn'),
        topnote: box('.topnote'),
      };
    });
    assert.ok(r.topnote.h <= 34, `top note on one line at ${width}`);
    assert.equal(r.docW, width, `no sideways scroll at ${width}`);
    assert.ok(r.logo.h < 30, `logo on one line at ${width}`);
    assert.equal(r.headerCtaShown, false);
    assert.equal(r.state, 'resume');
    assert.ok(!overlap(r.text, r.alt), `resume text and "Start from the beginning" don't overlap at ${width}`);
    assert.ok(r.btn.top >= r.player.top && r.alt.bottom <= r.player.bottom, `overlay fits inside the player at ${width}`);
    console.log(`  ✓ ${width}px: no overflow, header one line (${Math.round(r.header.h)}px), resume overlay clear, CTA bottom at ${Math.round(r.cta.bottom)}px`);
    await p.screenshot({ path: `reports/screens/18-mobile-${width}-fixed.png` });

    // Paused state (CSS check): the overlay must sit above the control bar, not on it
    const paused = await p.evaluate(() => {
      const pl = document.querySelector('[data-player]');
      pl.classList.add('is-main', 'is-paused');
      pl.dataset.state = 'paused';
      document.querySelector('[data-cover-alt]').hidden = true;
      document.querySelector('[data-cover-title]').textContent = 'Paused';
      document.querySelector('[data-cover-sub]').textContent = 'Click to keep watching';
      const t = document.querySelector('.cover__text').getBoundingClientRect();
      const c = document.querySelector('.player__controls .ctl').getBoundingClientRect();
      return { textBottom: t.bottom, controlsTop: c.top };
    });
    assert.ok(paused.textBottom <= paused.controlsTop, `paused overlay clears the controls at ${width}`);
    console.log(`  ✓ ${width}px: paused overlay ends at ${Math.round(paused.textBottom)}px, controls start at ${Math.round(paused.controlsTop)}px`);
    await p.screenshot({ path: `reports/screens/18-mobile-${width}-paused.png` });
    await p.close();
  }
  const l = await browser.newPage();
  await l.setViewport({ width: 360, height: 740, deviceScaleFactor: 2, isMobile: true });
  await l.goto(`http://localhost:${PORT}/legal.html#terms`, { waitUntil: 'networkidle0' });
  const lr = await l.evaluate(() => ({ docW: document.documentElement.scrollWidth, sections: [...document.querySelectorAll('.legal section')].map((s) => s.id), email: document.querySelector('.legal__contact a').textContent }));
  assert.equal(lr.docW, 360); assert.deepEqual(lr.sections, ['privacy', 'terms', 'disclaimer', 'cookies']);
  console.log(`  ✓ legal page: ${lr.sections.join(', ')}; contact ${lr.email}; no overflow`);
  await l.screenshot({ path: 'reports/screens/19-mobile-legal.png' });
} finally { await browser.close(); server.kill(); }
