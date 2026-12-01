/**
 * Offline tests for api/lead.mjs — no network: CRM and Meta are mocked.
 * Usage: node scripts/test-api.mjs
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import handler from '../api/lead.mjs';

const sha = (v) => createHash('sha256').update(v).digest('hex');
const lead = {
  FirstName: 'Sam', LastName: 'Taylor', Email: ' Sam@Example.com ', phone_e164: '+61491570156', countryiso: 'AU', tc: '1',
  experience: 'never', budget: '250-1000', angle: 'no-time', event_id: 'evt-123', fbp: 'fb.1.1.111', fbc: '', ClickID: 'CLK9',
  landing: 'https://example.com/',
};

function call(body, env, fetchImpl) {
  const req = { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'UA-test', 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }, body: new URLSearchParams(body).toString() };
  const res = { statusCode: 0, headers: {}, out: '', setHeader(k, v) { this.headers[k] = v; }, end(s = '') { this.out = s; return this; } };
  return handler(req, res, { env, fetchImpl }).then(() => res);
}

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log('  ✓', name); };

await test('forwards the lead to the CRM unchanged and sends a deduplicated, hashed Lead to Meta', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push({ url, opts }); return { ok: true, status: 200 }; };
  const res = await call(lead, { CRM_URL: 'https://crm.test/leads', META_PIXEL_ID: '42', META_CAPI_TOKEN: 'tok' }, fetchImpl);
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.out).capi, 'sent');
  assert.equal(calls[0].url, 'https://crm.test/leads');
  assert.equal(new URLSearchParams(calls[0].opts.body).get('ClickID'), 'CLK9');
  const capi = JSON.parse(calls[1].opts.body).data[0];
  assert.match(calls[1].url, /graph\.facebook\.com\/v23\.0\/42\/events/);
  assert.equal(capi.event_name, 'Lead');
  assert.equal(capi.event_id, 'evt-123');
  assert.equal(capi.user_data.em[0], sha('sam@example.com'));
  assert.equal(capi.user_data.ph[0], sha('61491570156'));
  assert.equal(capi.user_data.client_ip_address, '203.0.113.7');
  assert.ok(!JSON.stringify(capi).includes('Sam@Example'), 'no plain-text email sent to Meta');
});

await test('CRM failure returns 502 so the browser keeps the input and asks to retry', async () => {
  const res = await call(lead, { CRM_URL: 'https://crm.test/leads' }, async () => ({ ok: false, status: 500 }));
  assert.equal(res.statusCode, 502);
});

await test('Meta failure never blocks the visitor', async () => {
  const fetchImpl = async (url) => { if (url.includes('facebook')) throw new Error('down'); return { ok: true, status: 200 }; };
  const res = await call(lead, { CRM_URL: 'https://crm.test/leads', META_PIXEL_ID: '42', META_CAPI_TOKEN: 'tok' }, fetchImpl);
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.out).capi, 'failed');
});

await test('missing required fields → 422', async () => {
  const res = await call({ FirstName: 'Sam' }, {}, async () => ({ ok: true }));
  assert.equal(res.statusCode, 422);
});

await test('honeypot filled → 200 and nothing is sent anywhere', async () => {
  let sent = 0;
  const res = await call({ ...lead, website: 'spam' }, { CRM_URL: 'https://crm.test/leads' }, async () => { sent++; return { ok: true }; });
  assert.equal(res.statusCode, 200);
  assert.equal(sent, 0);
});

console.log(`\n${passed} tests passed`);
