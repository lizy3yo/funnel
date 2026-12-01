/**
 * POST /api/lead — server side of the lead form (Vercel Node function; works on Netlify with a 3-line adapter).
 *
 * 1. Forwards the lead to your CRM unchanged (same field names as the original funnel).
 * 2. Sends the same Lead to Meta's Conversions API, with the browser's event_id so Meta deduplicates
 *    it against the pixel event. Recovers conversions lost to ad blockers / iOS tracking limits.
 *
 * Environment variables:
 *   CRM_URL               where leads are forwarded (form-urlencoded POST)       — required in production
 *   META_PIXEL_ID         dataset / pixel ID                                      — optional
 *   META_CAPI_TOKEN       Conversions API access token (Events Manager)          — optional
 *   META_TEST_EVENT_CODE  e.g. TEST12345 while checking in Events Manager        — optional
 *   META_API_VERSION      Graph API version, default v23.0                        — optional
 *
 * Personal data is SHA-256 hashed before it goes to Meta, as Meta requires. Nothing is logged.
 */
import { createHash } from 'node:crypto';

const sha = (v) => (v ? createHash('sha256').update(String(v).trim().toLowerCase()).digest('hex') : undefined);
const REQUIRED = ['FirstName', 'LastName', 'Email', 'phone_e164', 'tc'];

export async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const raw = typeof req.body === 'string' ? req.body : await new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => { d += c; });
    req.on('end', () => resolve(d));
  });
  const type = req.headers['content-type'] || '';
  if (type.includes('application/json')) return JSON.parse(raw || '{}');
  return Object.fromEntries(new URLSearchParams(raw));
}

/** Builds the Conversions API event (exported for tests). */
export function buildCapiEvent(lead, req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
  return {
    event_name: 'Lead',
    event_time: Math.floor(Date.now() / 1000),
    event_id: lead.event_id, // same ID as the browser pixel → counted once
    action_source: 'website',
    event_source_url: lead.landing || undefined,
    user_data: {
      em: [sha(lead.Email)],
      ph: [sha(String(lead.phone_e164 || '').replace(/\D/g, ''))],
      fn: [sha(lead.FirstName)],
      ln: [sha(lead.LastName)],
      country: [sha(lead.countryiso)],
      client_ip_address: ip || undefined,
      client_user_agent: req.headers['user-agent'] || undefined,
      fbp: lead.fbp || undefined,
      fbc: lead.fbc || undefined,
    },
    custom_data: { experience: lead.experience || undefined, budget: lead.budget || undefined, angle: lead.angle || undefined },
  };
}

async function sendCapi(event, env, fetchImpl) {
  if (!env.META_PIXEL_ID || !env.META_CAPI_TOKEN) return { skipped: true };
  const url = `https://graph.facebook.com/${env.META_API_VERSION || 'v23.0'}/${env.META_PIXEL_ID}/events?access_token=${encodeURIComponent(env.META_CAPI_TOKEN)}`;
  const body = { data: [event] };
  if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE;
  const res = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
  return { ok: res.ok, status: res.status };
}

export default async function handler(req, res, { env = process.env, fetchImpl = fetch } = {}) {
  if (req.method !== 'POST') { res.statusCode = 405; res.setHeader('Allow', 'POST'); return res.end(); }
  let lead;
  try { lead = await readBody(req); } catch { res.statusCode = 400; return res.end('Bad request'); }

  // Bots: honeypot filled → pretend success, store nothing
  if (lead.website) { res.statusCode = 200; return res.end(JSON.stringify({ ok: true })); }
  const missing = REQUIRED.filter((k) => !lead[k]);
  if (missing.length) { res.statusCode = 422; return res.end(JSON.stringify({ ok: false, missing })); }

  // CRM first: if it fails the browser shows "try again" and keeps the visitor's input
  if (env.CRM_URL) {
    try {
      const crm = await fetchImpl(env.CRM_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(lead),
        signal: AbortSignal.timeout(15000),
      });
      if (!crm.ok) throw new Error(`CRM ${crm.status}`);
    } catch {
      res.statusCode = 502;
      return res.end(JSON.stringify({ ok: false }));
    }
  }

  // Conversions API never blocks the visitor
  let capi;
  try { capi = await sendCapi(buildCapiEvent(lead, req), env, fetchImpl); } catch { capi = { ok: false }; }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  return res.end(JSON.stringify({ ok: true, capi: capi.skipped ? 'skipped' : capi.ok ? 'sent' : 'failed' }));
}
