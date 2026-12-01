import { CONFIG } from '../config.js';

/* ---------- Safe storage (private mode / blocked storage never breaks the funnel) ---------- */
const mem = new Map();
function wrap(area) {
  return {
    get(key) {
      try {
        const raw = window[area].getItem(key);
        return raw == null ? null : JSON.parse(raw);
      } catch {
        return mem.has(area + key) ? mem.get(area + key) : null;
      }
    },
    set(key, value) {
      mem.set(area + key, value);
      try { window[area].setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
    },
    remove(key) {
      mem.delete(area + key);
      try { window[area].removeItem(key); } catch { /* ignore */ }
    },
  };
}
export const local = wrap('localStorage');
export const session = wrap('sessionStorage');

/* ---------- Query params: capture click IDs / sub IDs once, keep them for the whole session ---------- */
const PARAM_KEYS = [
  'clickid', 'ClickID', 'subid', 'clkid', 'p1', 'p2', 'p3', 'p4', 'p5',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
  'fbclid', 'gclid', 'ttclid', 'hl',
];
export const query = new URLSearchParams(location.search);
export function captureParams() {
  const stored = session.get('cai_params') || {};
  PARAM_KEYS.forEach((k) => {
    const v = query.get(k);
    if (v) stored[k] = v.slice(0, 256);
  });
  session.set('cai_params', stored);
  return stored;
}
export const getParams = () => session.get('cai_params') || {};

/* ---------- Analytics: one event bus → dataLayer (GTM) + Meta pixel ---------- */
const META_MAP = { vsl_unlock: 'ViewContent', form_start: 'InitiateCheckout', lead: 'Lead', call_booked: 'Schedule' };
// Custom events for audiences such as 'watched 75%, no lead' or 'clicked the button, didn't finish'.
const META_CUSTOM = { vsl_play: 'VSL_Play', vsl_unlock: 'VSL_Unlocked', vsl_complete: 'VSL_100', cta_click: 'CTA_Click', form_close: 'Form_Abandon', partial_lead: 'Partial_Lead' };
window.dataLayer = window.dataLayer || [];
export function track(event, data = {}, opts = {}) {
  window.dataLayer.push({ event, ...data });
  // eventID lets Meta deduplicate the browser event against the server (Conversions API) event.
  if (window.fbq && META_MAP[event]) window.fbq('track', META_MAP[event], data, opts.eventID ? { eventID: opts.eventID } : undefined);
  // Retargeting audiences (VSL principle: retarget viewers by how far they got). No personal data is sent.
  const custom = event === 'vsl_progress' ? `VSL_${data.percent}` : META_CUSTOM[event];
  if (window.fbq && custom) window.fbq('trackCustom', custom, data);
  if (CONFIG.debug || query.has('debug')) console.info('[track]', event, data);
}

/* Load third-party pixels only once the page is idle (protects LCP / INP on slow phones). */
export function loadPixels() {
  const { metaPixelId, gtmId } = CONFIG.pixels;
  if (!metaPixelId && !gtmId) return;
  onIdle(() => {
    if (gtmId) {
      window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      injectScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`);
    }
    if (metaPixelId) {
      /* eslint-disable */
      !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[]}(window,document);
      /* eslint-enable */
      window.fbq('init', metaPixelId);
      window.fbq('track', 'PageView');
      injectScript('https://connect.facebook.net/en_US/fbevents.js');
    }
  }, 2500);
}

/* Meta browser IDs, forwarded to the server so Conversions API events match the same person */
export function metaIds() {
  const cookie = (n) => (document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)')) || [])[1] || '';
  const fbclid = getParams().fbclid;
  return { fbp: cookie('_fbp'), fbc: cookie('_fbc') || (fbclid ? `fb.1.${Date.now()}.${fbclid}` : '') };
}
export const newEventId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/* ---------- Small utilities ---------- */
/** Run fn after the page has loaded, waited `delay` ms, and the main thread is idle. */
export function onIdle(fn, delay = 0) {
  const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 50));
  const run = () => setTimeout(idle, delay);
  if (document.readyState === 'complete') run();
  else addEventListener('load', run, { once: true });
}

/**
 * "Load on engagement": run fn on the visitor's first scroll / touch / pointer move / key press
 * (real people do this within a second or two), or after `fallback` ms if they don't.
 * Keeps heavy work (video decoding, third-party scripts) out of the page-load window.
 */
export function onEngage(fn, fallback = 6000) {
  let done = false;
  const events = ['pointerdown', 'pointermove', 'touchstart', 'scroll', 'wheel', 'keydown'];
  const go = () => {
    if (done) return;
    done = true;
    events.forEach((e) => removeEventListener(e, go, true));
    'requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1000 }) : setTimeout(fn, 0);
  };
  events.forEach((e) => addEventListener(e, go, { capture: true, passive: true, once: true }));
  onIdle(go, fallback);
}

export function injectScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded) return resolve();
      existing.addEventListener('load', () => resolve(), { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => { s.dataset.loaded = '1'; resolve(); };
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

export function prefetch(href) {
  const l = document.createElement('link');
  l.rel = 'prefetch';
  l.href = href;
  l.as = 'script';
  document.head.appendChild(l);
}

export const fmtTime = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
