/**
 * Funnel configuration — the only file a media buyer / ops person should need to touch.
 * Everything that changes between offers, geos or A/B variants lives here.
 */
export const CONFIG = {
  brand: 'Compass AI',

  /* ---------- Video (Mux) ---------- */
  video: {
    playbackId: 'B00k4dwSuB8s8iRoGLcEPBP9NaXa8DvZpZEntjssTyyo',
    duration: 785, // seconds — used before metadata loads so the countdown is right on first paint
    previewSrc: 'assets/media/preview-640.mp4', // 9s self-hosted muted loop (≈380 KB) — no player library needed
    hlsLib: 'assets/vendor/hls.light.min.js', // loaded only when the visitor taps for sound
  },

  /* ---------- Gating ---------- */
  unlockAt: 516, // seconds into the VSL when registration opens (prod value from the original funnel: 8:36)
  // Append ?unlock=1 to any URL to skip the gate (QA / reviewers / retargeting traffic).

  /* ---------- Qualification + capacity ---------- */
  currency: 'A$',
  // Real onboarding capacity, e.g. { remaining: 4, period: 'this week' } fed from the CRM.
  // Leave null and no scarcity message is shown — never fake it.
  availability: null,
  // Real, checkable proof only. Shown next to the button (rating) and after the pitch (testimonials).
  // Leave null and nothing is shown. Example shape:
  // proof: {
  //   rating: { score: 4.6, count: 1200, source: 'Trustpilot', url: 'https://www.trustpilot.com/review/…' },
  //   testimonials: [{ quote: '…', name: 'Karen W.', city: 'Brisbane', photo: 'assets/img/…', source: 'Trustpilot', url: '…' }],
  // },
  proof: null,

  /* ---------- Lead capture ---------- */
  // POST endpoint for leads (form-urlencoded, same field names as the original funnel).
  // Leave empty to run in demo mode: submission is simulated and the funnel continues to the thank-you page.
  // On Vercel, set it to '/api/lead' (api/lead.mjs: forwards to CRM_URL + sends Meta Conversions API).
  leadEndpoint: '',
  // Optional: endpoint that receives the preferred call window from the thank-you page ("hold" in the original funnel).
  holdEndpoint: '',
  // Optional: receives name + email as soon as the details step is done (partial lead), so email nurture
  // can start even if the visitor never finishes the phone step. Leave empty to disable.
  partialEndpoint: '',
  defaultCountry: 'AU',
  hidden: {
    Description: 'CompassAI|AU-EN|redesign-v1|p1-08:36',
    Page: 'Compass AI',
  },

  /* ---------- Thank-you page ---------- */
  thankYou: {
    promptAt: 50, // seconds into the thank-you video before the "pick a call time" sheet opens (original: 0:50)
    callFrom: 'an Australian number',
    // The number your call centre dials from. Visitors save it as a contact so they pick up.
    // PLACEHOLDER: ACMA-reserved fictional AU mobile — replace with the real caller ID before launch.
    callerNumber: '+61491570156',
    callerName: 'Compass AI Setup Team',
    callHours: { start: 9, end: 20 }, // local hours when 'Call me now' is offered
  },

  /* ---------- Tracking ---------- */
  // Pixels load after the page is interactive so they never compete with the first paint.
  pixels: {
    metaPixelId: '', // e.g. '1234567890'
    gtmId: '', // e.g. 'GTM-XXXXXXX'
  },
  debug: false,
};
