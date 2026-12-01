/**
 * QA for the proof component and thank-you contact features.
 * SAMPLE proof data is injected into the served JS at test time only — it is never part of the build.
 * Usage: npm run build && node scripts/qa-proof-contact.mjs
 */
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const PORT = 5191;
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const server = spawn(process.execPath, ['serve.mjs', 'dist', String(PORT)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const base = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SAMPLE = 'proof:{rating:{score:4.5,count:1234,source:"SAMPLE Reviews",url:"https://example.com/"},testimonials:[{quote:"SAMPLE testimonial text for QA only.",name:"Sample Person",city:"Sydney",source:"SAMPLE Reviews",url:"https://example.com/"},{quote:"SAMPLE second testimonial for layout testing.",name:"Test User",city:"Perth"}]}';
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new' });
const mobile = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

try {
  // ---- Proof (sample injected)
  const p = await browser.newPage();
  await p.setViewport(mobile);
  await p.setRequestInterception(true);
  p.on('request', async (req) => {
    if (/assets\/js\/index\.[a-f0-9]+\.js$/.test(req.url())) {
      const js = await (await fetch(req.url())).text();
      assert.ok(js.includes('proof:null'), 'build ships with no proof');
      return req.respond({ status: 200, contentType: 'text/javascript', body: js.replace('proof:null', SAMPLE) });
    }
    req.continue();
  });
  await p.goto(`${base}/?unlock=1`, { waitUntil: 'networkidle0' });
  const r = await p.evaluate(() => ({ hero: document.querySelector('.rating')?.innerText, quotes: document.querySelectorAll('.quote').length, quotesVisible: !document.querySelector('[aria-labelledby="quotes-title"]').hidden, inModal: !!document.querySelector('[data-pane=phone] .rating') }));
  assert.match(r.hero, /4\.5\/5 from 1,234 reviews on SAMPLE Reviews/);
  assert.equal(r.quotes, 2); assert.ok(r.quotesVisible); assert.ok(r.inModal);
  await p.screenshot({ path: 'reports/screens/11-mobile-proof-rating.png' });
  await p.evaluate(() => document.querySelector('[aria-labelledby="quotes-title"]').scrollIntoView());
  await wait(300);
  await p.screenshot({ path: 'reports/screens/12-mobile-proof-testimonials.png' });
  console.log('  ✓ proof: rating under button + in popup, testimonials after unlock');

  // ---- Locked page: testimonials visible from the start (like How it works)
  const l = await browser.newPage();
  await l.setRequestInterception(true);
  l.on('request', async (req) => {
    if (/assets\/js\/index\.[a-f0-9]+\.js$/.test(req.url())) {
      const js = await (await fetch(req.url())).text();
      return req.respond({ status: 200, contentType: 'text/javascript', body: js.replace('proof:null', SAMPLE) });
    }
    req.continue();
  });
  await l.goto(`${base}/`, { waitUntil: 'networkidle0' });
  await l.evaluate(() => localStorage.clear());
  await l.reload({ waitUntil: 'networkidle0' });
  const pre = await l.evaluate(() => ({ visible: !document.querySelector('[data-quotes]').hidden, cards: document.querySelectorAll('.quote').length, placeholders: document.querySelectorAll('.quote--placeholder').length }));
  assert.ok(pre.visible); assert.equal(pre.cards, 2); assert.equal(pre.placeholders, 0);
  console.log('  ✓ proof: real testimonials visible before unlock, no placeholders when data exists');

  // ---- Thank-you inside call hours (London ~ daytime now)
  const t = await browser.newPage();
  await t.setViewport(mobile);
  await t.emulateTimezone(process.env.TZ_IN_HOURS || 'Europe/London');
  await t.goto(`${base}/thank-you.html`, { waitUntil: 'networkidle0' });
  await t.evaluate(() => sessionStorage.setItem('cai_lead', JSON.stringify({ fn: 'Sam', e164: '+61491570156', iso: 'AU', eventId: 'evt-1', at: Date.now() })));
  await t.reload({ waitUntil: 'networkidle0' });
  const ty = await t.evaluate(() => ({
    save: !document.querySelector('[data-savecard]').hidden, caller: document.querySelector('[data-caller]').textContent,
    nowPicked: document.querySelector('[data-win=now]').getAttribute('aria-pressed'), book: document.querySelector('[data-book]').textContent,
    hour: new Date().getHours(),
  }));
  assert.ok(ty.save); assert.equal(ty.caller, '+61 491 570 156');
  if (ty.hour >= 9 && ty.hour < 19) { assert.equal(ty.nowPicked, 'true'); assert.equal(ty.book, 'Call Me Now'); }
  await t.screenshot({ path: 'reports/screens/13-mobile-thank-you-contact.png' });
  await t.click('[data-book]'); await wait(900);
  const booked = await t.evaluate(() => ({ title: document.querySelector('[data-booked-title]').textContent, ics: document.querySelector('[data-ics]').hidden, ev: dataLayer.map((e) => e.event) }));
  if (ty.hour >= 9 && ty.hour < 19) { assert.equal(booked.title, 'We’re calling you shortly'); assert.ok(booked.ics); }
  assert.ok(booked.ev.includes('lead') && booked.ev.includes('call_booked'));
  console.log(`  ✓ thank-you: save-contact card, "Call me now" preselected (local hour ${ty.hour}), booking works`);

  // ---- Outside hours: "now" disabled, falls back to a time window
  const n = await browser.newPage();
  await n.setViewport(mobile);
  await n.emulateTimezone('Pacific/Kiritimati');
  await n.goto(`${base}/thank-you.html`, { waitUntil: 'networkidle0' });
  const night = await n.evaluate(() => ({ hour: new Date().getHours(), nowDisabled: document.querySelector('[data-win=now]').disabled, book: document.querySelector('[data-book]').textContent, bookDisabled: document.querySelector('[data-book]').disabled }));
  if (night.hour < 9 || night.hour >= 19) { assert.ok(night.nowDisabled); assert.equal(night.book, 'Book My Free Call'); assert.equal(night.bookDisabled, false); }
  console.log(`  ✓ thank-you: outside hours (local hour ${night.hour}) → "now" ${night.nowDisabled ? 'disabled' : 'enabled'}, button "${night.book}"`);
} finally {
  await browser.close();
  server.kill();
}
