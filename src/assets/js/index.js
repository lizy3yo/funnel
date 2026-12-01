import { CONFIG } from './config.js';
import { local, session, query, captureParams, getParams, track, loadPixels, fmtTime, reducedMotion, escapeHtml, metaIds, newEventId } from './lib/core.js';
import { createPlayer } from './lib/player.js';
import { COUNTRIES, detectCountry, checkPhone, checkEmail, checkName } from './lib/validate.js';

captureParams();
loadPixels();

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const UNLOCK_AT = query.has('unlock') ? 0 : CONFIG.unlockAt;
// Only a real watch-through is remembered; the ?unlock=1 QA shortcut applies to that visit only.
const UNLOCK_KEY = 'cai_unlocked_v2';
let unlocked = UNLOCK_AT === 0 || !!local.get(UNLOCK_KEY);
const answers = session.get('cai_answers') || {};
const country = detectCountry(CONFIG.defaultCountry);

$('[data-year]').textContent = new Date().getFullYear();
$$('[data-cur]').forEach((el) => { el.textContent = el.textContent.replace(/A\$/g, CONFIG.currency); });

const bigBtns = $$('[data-bigbtn]');
const hint = $('[data-cta-hint]');
const dock = $('[data-dock]');
const headerCta = $('.header__cta');
const modal = $('[data-modal]');
let heroBtnVisible = true;
let submitted = false;

/* =========================================================================
   1. Video → the button
   Locked: the button fills up as they watch (goal-gradient, ties the CTA to video position).
   Unlocked: solid orange, opens the sign-up popup.
   ========================================================================= */
let videoTime = 0;
const player = createPlayer($('[data-player]'), {
  pausedSub: (t) => (unlocked ? 'Click to keep watching' : `Your free access unlocks in ${fmtTime(UNLOCK_AT - t)}`),
  onTime(t, d, max = t) {
    // Progress toward unlock follows the furthest point watched, so rewinding never takes it backwards
    videoTime = Math.max(videoTime, max);
    if (!unlocked) {
      renderLocked(max);
      if (max >= UNLOCK_AT) unlock(true);
    }
  },
  onEnded() { if (!unlocked) unlock(true); },
});

function renderLocked(t) {
  const p = Math.min(1, t / CONFIG.unlockAt).toFixed(4);
  bigBtns.forEach((b) => b.style.setProperty('--p', p));
  if (t > 0) hint.innerHTML = `Unlocks in <b>${fmtTime(UNLOCK_AT - t)}</b>. Keep watching.`;
}
hint.innerHTML = `Unlocks at <b>${fmtTime(CONFIG.unlockAt)}</b> in the video. Keep watching.`;
if (!unlocked && player.maxWatched) renderLocked(player.maxWatched);

/* =========================================================================
   Proof next to the ask — config-driven, real and checkable only (rating with source, named testimonials).
   Nothing renders until the client supplies data, so no invented proof can ship.
   ========================================================================= */
const safeUrl = (u) => (/^https:\/\//i.test(u || '') ? escapeHtml(u) : '');
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill="currentColor"/></svg>';
function ratingHtml(r) {
  const url = safeUrl(r.url);
  const text = `<b>${escapeHtml(String(r.score))}/5</b> from ${Number(r.count).toLocaleString('en-AU')} reviews on ${escapeHtml(r.source)}`;
  return `<span class="rating__stars" style="--score:${Math.max(0, Math.min(5, Number(r.score)))}">${STAR.repeat(5)}</span><span>${url ? `<a href="${url}" target="_blank" rel="noopener">${text}</a>` : text}</span>`;
}
const proof = CONFIG.proof || {};
if (proof.rating && proof.rating.score && proof.rating.source) {
  // 1) under the hero button, 2) beside the final submit button in the popup
  [['.assure', 'after'], ['[data-submit]', 'after']].forEach(([sel, where]) => {
    const p = document.createElement('p');
    p.className = sel === '.assure' ? 'rating' : 'rating rating--light';
    p.innerHTML = ratingHtml(proof.rating);
    $(sel)[where](p);
  });
}
/* "What customers say": real testimonials → cards. None yet → labelled placeholders in demo mode only
   (so the layout can be reviewed), and the whole section is removed once the funnel is live. */
const quotesSection = $('[data-quotes]');
const quotes = Array.isArray(proof.testimonials) ? proof.testimonials.slice(0, 3) : [];
const starsHtml = (n) => `<span class="quote__stars" role="img" aria-label="${n} out of 5 stars">${STAR.repeat(Math.round(n))}</span>`;
const quoteCard = (q, badge = '') => {
  const url = safeUrl(q.url);
  const photo = q.photo ? `<img src="${escapeHtml(q.photo)}" width="48" height="48" alt="" loading="lazy" decoding="async">` : `<span class="quote__initial" aria-hidden="true">${escapeHtml((q.name || '?')[0])}</span>`;
  const src = q.source ? (url ? `<a href="${url}" target="_blank" rel="noopener">${escapeHtml(q.source)}</a>` : escapeHtml(q.source)) : '';
  return `<figure class="quote">${q.stars ? starsHtml(q.stars) : ''}<blockquote>“${escapeHtml(q.quote)}”</blockquote><figcaption>${photo}<span><b>${escapeHtml(q.name)}</b>${q.city ? `, ${escapeHtml(q.city)}` : ''}${src ? `<small>via ${src}</small>` : ''}</span></figcaption>${badge}</figure>`;
};
// Client-preview samples: demo mode only, tagged "Sample", never shipped once leadEndpoint is set.
// Experience-based on purpose (no profit claims) so they mirror what real finance testimonials may say.
const SAMPLE_QUOTES = [
  { stars: 5, name: 'Karen W.', city: 'Brisbane', quote: 'I’d never bought a share in my life. The specialist walked me through every setting on the call, and I set my own limits before anything happened.' },
  { stars: 4, name: 'Graham T.', city: 'Adelaide', quote: 'I was sceptical, so I asked a lot of questions. Nobody pushed me, and I started small while I learn how it all works.' },
  { stars: 5, name: 'Mel D.', city: 'Geelong', quote: 'The video explained it better than anything I’d read. Booking the call took a minute, and they rang exactly when they said they would.' },
];
if (quotes.length) {
  $('[data-quotes-list]').innerHTML = quotes.map((q) => quoteCard(q)).join('');
} else if (!CONFIG.leadEndpoint) {
  $('[data-quotes-lead]').textContent = 'What people say after their free setup call.';
  $('[data-quotes-list]').innerHTML = SAMPLE_QUOTES.map((q) => quoteCard(q, '<span class="quote__badge">Sample</span>')).join('');
} else {
  quotesSection.remove();
}

function unlock(animate) {
  unlocked = true;
  if (!query.has('unlock')) local.set(UNLOCK_KEY, true);
  bigBtns.forEach((b) => {
    b.classList.add('is-live');
    b.removeAttribute('aria-disabled');
    if (animate) { b.classList.add('is-unlocking'); setTimeout(() => b.classList.remove('is-unlocking'), 800); }
  });
  $$('[data-bigbtn-text]').forEach((s) => { s.textContent = 'Get My Free Access'; });
  hint.textContent = 'Unlocked. Click the button to claim your free spot.';
  hint.classList.add('is-live');
  headerCta.hidden = false;
  headerCta.textContent = 'Get My Free Access';
  // The rest of the page appears only after the pitch (classic VSL: nothing to do but watch until then)
  $$('[data-after]').forEach((s) => { s.hidden = false; });
  document.body.classList.add('has-dock');
  if (animate) {
    if (navigator.vibrate) try { navigator.vibrate(30); } catch { /* ignore */ }
    track('vsl_unlock', { at: Math.round(videoTime) });
  }
  updateDock();
}
if (unlocked) unlock(false);

/* Every button on the page does the same thing — and gets the same label. */
$$('[data-cta]').forEach((btn) => btn.addEventListener('click', () => {
  if (unlocked) return openModal(btn.closest('.dock') ? 'dock' : btn.closest('.header') ? 'header' : btn.closest('.final') ? 'final' : 'hero');
  // Locked click: make it useful — start the video (it's a user gesture) and explain the lock.
  btn.classList.remove('is-shake'); void btn.offsetWidth; btn.classList.add('is-shake');
  track('cta_locked_click');
  if (!player.started) $('[data-cover-main]').click();
  hint.innerHTML = `Almost there. The button unlocks in <b>${fmtTime(UNLOCK_AT - videoTime)}</b>.`;
}));

/* Sticky dock: only after unlock, only while the hero button is off-screen */
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([e]) => { heroBtnVisible = e.isIntersecting; updateDock(); }).observe($('#cta .bigbtn'));
}
function updateDock() {
  const show = unlocked && !heroBtnVisible && !submitted && !modal.open;
  dock.classList.toggle('is-on', show);
  dock.setAttribute('aria-hidden', String(!show));
  $('.bigbtn', dock).tabIndex = show ? 0 : -1;
}

/* =========================================================================
   2. Sign-up popup (two-step opt-in: the click is the commitment)
   ========================================================================= */
const form = $('[data-form]');
const ORDER = ['q1', 'q2', 'details', 'phone', 'sending'];
const STEP_LABEL = { q1: 'Step 1 of 3', q2: 'Step 1 of 3', details: 'Step 2 of 3', phone: 'Step 3 of 3', sending: 'Almost done' };
const BAR = { q1: 0.15, q2: 0.35, details: 0.6, phone: 0.85, sending: 1 };
let step = answers.budget ? 'details' : answers.experience ? 'q2' : 'q1';
let formStarted = false;

function openModal(source) {
  track('cta_click', { source });
  if (typeof modal.showModal === 'function') modal.showModal(); else modal.setAttribute('open', '');
  document.documentElement.style.overflow = 'hidden';
  go(step, true);
  updateDock();
  if (!formStarted) { formStarted = true; track('form_start'); }
}
function closeModal() {
  if (step === 'sending') return;
  if (modal.close) modal.close(); else modal.removeAttribute('open');
}
modal.addEventListener('close', () => { document.documentElement.style.overflow = ''; track('form_close', { step }); updateDock(); });
$('[data-close]').addEventListener('click', closeModal);
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); }); // backdrop click
modal.addEventListener('cancel', (e) => { if (step === 'sending') e.preventDefault(); });

function go(next, initial = false) {
  step = next;
  $$('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== next; });
  $('[data-step-label]').textContent = STEP_LABEL[next];
  $('[data-bar]').style.transform = `scaleX(${BAR[next]})`;
  $('[data-back]').hidden = !['q2', 'details', 'phone'].includes(next);
  $('[data-close]').hidden = next === 'sending';
  const pane = $(`[data-pane="${next}"]`);
  const target = pane.querySelector('.opt, input:not([type=checkbox])');
  // Don't pop the keyboard on phones unasked; do focus the first option for keyboard users.
  if (target && !(target.tagName === 'INPUT' && matchMedia('(pointer: coarse)').matches)) setTimeout(() => target.focus({ preventScroll: true }), initial ? 80 : 30);
  $('.modal__panel').scrollTop = 0;
  if (!initial) track('step_view', { step: next });
}
$('[data-back]').addEventListener('click', () => go({ q2: 'q1', details: 'q2', phone: 'details' }[step] || 'q1'));

/* ---- Two tap-to-answer questions ---- */
$$('[data-q]').forEach((group) => {
  const key = group.dataset.q;
  if (answers[key]) $(`.opt[value="${answers[key]}"]`, group)?.classList.add('is-picked');
  group.addEventListener('click', (e) => {
    const opt = e.target.closest('.opt');
    if (!opt) return;
    $$('.opt', group).forEach((o) => o.classList.toggle('is-picked', o === opt));
    answers[key] = opt.value;
    session.set('cai_answers', answers);
    track('quiz_answer', { question: key, answer: opt.value });
    setTimeout(() => go(key === 'experience' ? 'q2' : 'details'), 220);
  });
});

// Real capacity only (config-driven) — no invented scarcity.
if (CONFIG.availability && Number.isFinite(CONFIG.availability.remaining)) {
  const a = $('[data-avail]');
  a.hidden = false;
  a.innerHTML = `Good news: <b>${CONFIG.availability.remaining}</b> setup calls left ${escapeHtml(CONFIG.availability.period || 'this week')}.`;
}

/* ---- Details + phone ---- */
const f = { fn: $('#fn'), ln: $('#ln'), em: $('#em'), cc: $('#cc'), ph: $('#ph'), tc: $('#tc') };
f.cc.innerHTML = COUNTRIES.map((c) => `<option value="${c.iso}">${c.iso} +${c.dial}</option>`).join('');
f.cc.value = country;
const setExample = () => { f.ph.placeholder = `e.g. ${COUNTRIES.find((c) => c.iso === f.cc.value).example}`; };
setExample();
f.cc.addEventListener('change', () => { setExample(); if (f.ph.value) validate('ph'); });

// Keep anything typed if they close the popup or refresh
const draft = session.get('cai_draft') || {};
['fn', 'ln', 'em', 'ph'].forEach((k) => { if (draft[k]) f[k].value = draft[k]; });
if (draft.cc) { f.cc.value = draft.cc; setExample(); }
form.addEventListener('input', () => session.set('cai_draft', { fn: f.fn.value, ln: f.ln.value, em: f.em.value, ph: f.ph.value, cc: f.cc.value }));

const suggestBtn = $('[data-suggest]');
function validate(key) {
  let res;
  if (key === 'fn') res = checkName(f.fn.value, 'first name');
  if (key === 'ln') res = checkName(f.ln.value, 'last name');
  if (key === 'em') {
    res = checkEmail(f.em.value);
    suggestBtn.hidden = !res.suggestion;
    if (res.suggestion) { suggestBtn.innerHTML = `Did you mean <b>${escapeHtml(res.suggestion)}</b>?`; suggestBtn.dataset.value = res.suggestion; }
  }
  if (key === 'ph') res = checkPhone(f.ph.value, f.cc.value);
  const field = f[key].closest('.field');
  field.classList.toggle('is-invalid', !res.ok);
  field.classList.toggle('is-valid', res.ok);
  f[key].setAttribute('aria-invalid', String(!res.ok));
  $(`#${key}-err`).textContent = res.ok ? '' : res.message;
  return res;
}
suggestBtn.addEventListener('click', () => { f.em.value = suggestBtn.dataset.value; suggestBtn.hidden = true; validate('em'); track('email_typo_fixed'); });
['fn', 'ln', 'em', 'ph'].forEach((k) => {
  f[k].addEventListener('blur', () => { if (f[k].value) validate(k); });
  f[k].addEventListener('input', () => { if (f[k].closest('.field').classList.contains('is-invalid')) validate(k); });
});
f.tc.addEventListener('change', () => { if (f.tc.checked) $('#tc-err').textContent = ''; });
f.fn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); f.ln.focus(); } });
f.ln.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); f.em.focus(); } });

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (step === 'details') {
    const bad = ['fn', 'ln', 'em'].find((k) => !validate(k).ok);
    if (bad) { f[bad].focus(); track('form_error', { field: bad }); return; }
    track('form_step', { step: 'details' });
    sendPartial();
    go('phone');
    return;
  }
  if (step === 'phone') submitLead();
});

/* Partial lead (VSL principle: nurture everyone who doesn't finish). Sent once per email, never blocks the form. */
function sendPartial() {
  const email = f.em.value.trim().toLowerCase();
  if (form.website.value || session.get('cai_partial') === email) return;
  session.set('cai_partial', email);
  track('partial_lead', { experience: answers.experience || '', budget: answers.budget || '' });
  if (!CONFIG.partialEndpoint) return; // demo mode
  const p = getParams();
  const body = new URLSearchParams({
    FirstName: f.fn.value.trim(), LastName: f.ln.value.trim(), Email: f.em.value.trim(),
    experience: answers.experience || '', budget: answers.budget || '', partial: '1',
    ClickID: p.ClickID || p.clickid || '', subid: p.subid || '', angle: p.hl || 'default',
    utm_source: p.utm_source || '', utm_campaign: p.utm_campaign || '', ...CONFIG.hidden,
  });
  try {
    if (!navigator.sendBeacon || !navigator.sendBeacon(CONFIG.partialEndpoint, body)) {
      fetch(CONFIG.partialEndpoint, { method: 'POST', body, keepalive: true }).catch(() => {});
    }
  } catch { /* never block the visitor */ }
}

const openedAt = Date.now();
let sending = false;
async function submitLead() {
  if (sending) return;
  const phone = validate('ph');
  if (!phone.ok) { f.ph.focus(); track('form_error', { field: 'phone' }); return; }
  if (!f.tc.checked) { $('#tc-err').textContent = 'Please tick the box so your specialist can contact you.'; f.tc.focus(); return; }

  // Bot checks: honeypot filled or impossibly fast → pretend success, send nothing.
  const isBot = form.website.value || Date.now() - openedAt < 3000;
  const errBox = $('[data-form-error]');
  errBox.hidden = true;
  sending = true;

  const p = getParams();
  const payload = {
    FirstName: checkName(f.fn.value).value || f.fn.value.trim(),
    LastName: checkName(f.ln.value).value || f.ln.value.trim(),
    Email: f.em.value.trim(),
    telephone: phone.national,
    phone_e164: phone.e164,
    telephoneprefix: `+${phone.dial}`,
    countryiso: f.cc.value,
    tc: '1',
    experience: answers.experience || '',
    budget: answers.budget || '',
    ClickID: p.ClickID || p.clickid || '',
    subid: p.subid || '',
    clkid: p.clkid || '',
    P1: p.p1 || '', P2: p.p2 || '', P3: p.p3 || '', P4: p.p4 || '', P5: p.p5 || '',
    utm_source: p.utm_source || '', utm_medium: p.utm_medium || '', utm_campaign: p.utm_campaign || '',
    utm_content: p.utm_content || '', utm_term: p.utm_term || '',
    fbclid: p.fbclid || '', gclid: p.gclid || '',
    angle: p.hl || 'default',
    // Conversions API: same event_id as the browser Lead event (dedupe) + Meta browser IDs for matching
    event_id: newEventId(),
    ...metaIds(),
    ...CONFIG.hidden,
    landing: location.href.split('?')[0],
    watched_seconds: String(Math.round(Math.max(videoTime, player.currentTime))),
  };
  if (CONFIG.debug || query.has('debug')) console.info('[lead payload]', payload);

  go('sending');
  try {
    if (!isBot && CONFIG.leadEndpoint) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);
      const res = await fetch(CONFIG.leadEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(payload),
        signal: ctrl.signal,
        keepalive: true,
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } else {
      await new Promise((r) => setTimeout(r, 1200)); // demo mode
    }
    submitted = true;
    session.set('cai_lead', { fn: payload.FirstName, email: payload.Email, e164: payload.phone_e164, iso: payload.countryiso, eventId: payload.event_id, at: Date.now() });
    session.remove('cai_draft');
    track('lead_submitted', { country: payload.countryiso, experience: payload.experience, budget: payload.budget });
    location.href = `thank-you.html${location.search}`;
  } catch (err) {
    sending = false;
    go('phone');
    errBox.textContent = 'We couldn’t reach the server. Check your connection and press the button again. Your details are saved.';
    errBox.hidden = false;
    track('lead_error', { message: String(err.message || err) });
  }
}

// Back/forward cache: reset a stuck "sending" state
addEventListener('pageshow', (e) => { if (e.persisted && step === 'sending') { sending = false; go('phone'); } });

// Reduced-motion users: no shimmer on the live button
if (reducedMotion()) document.documentElement.classList.add('rm');
