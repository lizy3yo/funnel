import { CONFIG } from './config.js';
import { session, track, loadPixels, getParams, escapeHtml } from './lib/core.js';
import { createPlayer } from './lib/player.js';
import { COUNTRIES, checkPhone, formatE164, detectCountry } from './lib/validate.js';

loadPixels();
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const lead = session.get('cai_lead') || {};
$('[data-year]').textContent = new Date().getFullYear();
$('[data-call-from]').textContent = CONFIG.thankYou.callFrom;
if (lead.fn) $('[data-name]').innerHTML = `, <span class="nm">${escapeHtml(lead.fn)}</span>`;
if (lead.e164) $('[data-num]').textContent = formatE164(lead.e164);

// Fire the conversion once per lead (refreshes / back-forward don't double count)
if (lead.at && !session.get('cai_lead_tracked')) {
  session.set('cai_lead_tracked', true);
  track('lead', { country: lead.iso }, { eventID: lead.eventId });
}

/* ---------- Edit number (fixes typos before the call centre dials a dead number) ---------- */
const edit = $('[data-numedit]');
const cc = $('#cc');
const ph = $('#ph');
cc.innerHTML = COUNTRIES.map((c) => `<option value="${c.iso}">${c.iso} +${c.dial}</option>`).join('');
cc.value = lead.iso || detectCountry(CONFIG.defaultCountry);
$('[data-edit]').addEventListener('click', () => {
  edit.hidden = false;
  $('[data-numbox]').hidden = true;
  ph.focus();
});
edit.addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = checkPhone(ph.value, cc.value);
  ph.closest('.field').classList.toggle('is-invalid', !res.ok);
  $('#ph-err').textContent = res.ok ? '' : res.message;
  if (!res.ok) return;
  lead.e164 = res.e164;
  lead.iso = cc.value;
  session.set('cai_lead', lead);
  $('[data-num]').textContent = formatE164(res.e164);
  edit.hidden = true;
  $('[data-numbox]').hidden = false;
  track('phone_corrected', { country: cc.value });
  await send({ action: 'update_phone' });
});

/* ---------- Pick a call window ("hold" in the original funnel) ---------- */
const daysEl = $('[data-days]');
const now = new Date();
const days = [];
for (let i = 0; days.length < 5 && i < 9; i++) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
  if (i === 0 && now.getHours() >= 19) continue; // too late for today
  days.push(d);
}
const dayName = (d, i) => (sameDay(d, now) ? 'Today' : i <= 1 && sameDay(d, new Date(now.getTime() + 864e5)) ? 'Tomorrow' : d.toLocaleDateString('en-AU', { weekday: 'short' }));
function sameDay(a, b) { return a.toDateString() === b.toDateString(); }
daysEl.innerHTML = days.map((d, i) => `<button type="button" class="chip" aria-pressed="false" data-day="${d.toISOString()}">${dayName(d, i)}<small>${d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}</small></button>`).join('');

const pick = { day: null, win: null };
function choose(group, attr, btn) {
  $$('.chip', group).forEach((c) => c.setAttribute('aria-pressed', String(c === btn)));
  pick[attr] = btn.dataset[attr];
  refreshWindows();
  $('[data-book]').disabled = !(pick.day && pick.win);
}
daysEl.addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) choose(daysEl, 'day', b); });
$('[data-windows]').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b && !b.disabled) choose($('[data-windows]'), 'win', b); });

// Hide windows that already passed today; "Call me now" only today, inside call-centre hours
const { start: OPEN, end: CLOSE } = CONFIG.thankYou.callHours;
const canCallNow = () => now.getHours() >= OPEN && now.getHours() < CLOSE;
function refreshWindows() {
  const isToday = pick.day && sameDay(new Date(pick.day), now);
  const ends = { morning: 12, afternoon: 17, evening: 20 };
  $$('[data-win]').forEach((b) => {
    const w = b.dataset.win;
    const off = w === 'now' ? !(isToday && canCallNow()) : isToday && now.getHours() >= ends[w] - 1;
    b.disabled = off;
    if (off && pick.win === w) { pick.win = null; b.setAttribute('aria-pressed', 'false'); }
  });
  $('[data-book]').textContent = pick.win === 'now' ? 'Call Me Now' : 'Book My Free Call';
}
// Pre-select the first day: one less decision
choose(daysEl, 'day', $('.chip', daysEl));
// …and the first available window ("Call me now" when the team is on), so booking is a single tap
const firstWin = $$('[data-win]').find((b) => !b.disabled);
if (firstWin) choose($('[data-windows]'), 'win', firstWin);

const WIN_LABEL = { now: 'as soon as possible', morning: 'between 9am and 12pm', afternoon: 'between 12pm and 5pm', evening: 'between 5pm and 8pm' };
const WIN_HOURS = { morning: [9, 12], afternoon: [12, 17], evening: [17, 20] };

/* ---------- Save-our-number contact card (unknown numbers get ignored; a saved contact gets answered) ---------- */
const { callerNumber, callerName } = CONFIG.thankYou;
if (callerNumber) {
  $('[data-savecard]').hidden = false;
  $('[data-caller]').textContent = formatE164(callerNumber);
  $('[data-vcard]').addEventListener('click', () => {
    const vcf = [
      'BEGIN:VCARD', 'VERSION:3.0', `FN:${callerName}`, `ORG:${CONFIG.brand}`,
      `TEL;TYPE=WORK,VOICE:${callerNumber}`, 'NOTE:Your free setup call', 'END:VCARD',
    ].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([vcf], { type: 'text/vcard' }));
    a.download = `${CONFIG.brand.replace(/\s+/g, '-').toLowerCase()}.vcf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    $('[data-vcard]').textContent = 'Saved';
    track('contact_saved');
  });
}

$('[data-book]').addEventListener('click', async () => {
  const btn = $('[data-book]');
  btn.setAttribute('aria-busy', 'true');
  await send({ action: 'hold', day: pick.day.slice(0, 10), window: pick.win, tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
  btn.removeAttribute('aria-busy');
  const d = new Date(pick.day);
  $('[data-picker]').hidden = true;
  $('[data-booked]').hidden = false;
  if (pick.win === 'now') {
    $('[data-booked-title]').textContent = 'We’re calling you shortly';
    $('[data-booked-text]').textContent = ' Keep your phone close and answer the call.';
    $('[data-ics]').hidden = true;
  } else {
    $('[data-booked-title]').textContent = `Call booked: ${dayName(d, days.findIndex((x) => sameDay(x, d)))}, ${WIN_LABEL[pick.win]}`;
    $('[data-booked-text]').textContent = ' Keep your phone nearby.';
  }
  session.set('cai_hold', pick);
  track('call_booked', { window: pick.win });
});

// .ics so the call lands in the user's own calendar (reminders without SMS cost)
$('[data-ics]').addEventListener('click', () => {
  const d = new Date(pick.day);
  const [h1, h2] = WIN_HOURS[pick.win];
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h1);
  const e = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h2);
  const f = (x) => x.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Compass AI//Onboarding//EN', 'BEGIN:VEVENT',
    `UID:${Date.now()}@compass-ai`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(s)}`, `DTEND:${f(e)}`,
    'SUMMARY:Compass AI onboarding call', `DESCRIPTION:Your specialist will call you ${WIN_LABEL[pick.win]}. Keep your phone nearby.`,
    'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:Onboarding call soon', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'compass-ai-call.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  track('calendar_added');
});

async function send(extra) {
  if (!CONFIG.holdEndpoint) return new Promise((r) => setTimeout(r, 600)); // demo mode
  const p = getParams();
  try {
    await fetch(CONFIG.holdEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ Email: lead.email || '', phone_e164: lead.e164 || '', ClickID: p.ClickID || p.clickid || '', ...extra }),
      keepalive: true,
    });
  } catch { /* non-blocking: the lead is already captured */ }
}

/* ---------- Video + timed nudge (original: confirm modal at 0:50) ---------- */
const sheet = $('[data-sheet]');
const backdrop = $('[data-sheet-backdrop]');
let nudged = false;
function openSheet() {
  if (nudged || !$('[data-booked]').hidden) return;
  nudged = true;
  sheet.hidden = false; backdrop.hidden = false;
  requestAnimationFrame(() => { sheet.classList.add('is-on'); backdrop.classList.add('is-on'); });
  $('[data-sheet-go]').focus();
}
function closeSheet() {
  sheet.classList.remove('is-on'); backdrop.classList.remove('is-on');
  setTimeout(() => { sheet.hidden = true; backdrop.hidden = true; }, 400);
}
$('[data-sheet-close]').addEventListener('click', closeSheet);
backdrop.addEventListener('click', closeSheet);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
$('[data-sheet-go]').addEventListener('click', () => {
  closeSheet();
  player.video.pause();
  $('.call').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

const player = createPlayer($('[data-player]'), {
  storageKey: 'cai_ty_vsl',
  previewSrc: null,
  lockSeek: false,
  idleTitle: 'Click to watch',
  idleSub: 'What happens on your call',
  onTime(t) { if (t >= CONFIG.thankYou.promptAt) openSheet(); },
});
