/**
 * Phone + email validation without the ~250 KB intl-tel-input bundle.
 * Covers the geos this offer buys traffic in; add a row to support another country.
 * [iso, dial code, min digits, max digits, example (national, no trunk 0)]
 */
export const COUNTRIES = [
  ['AU', '61', 9, 9, '412 345 678'],
  ['NZ', '64', 8, 10, '21 123 4567'],
  ['GB', '44', 10, 10, '7400 123456'],
  ['IE', '353', 9, 9, '85 012 3456'],
  ['CA', '1', 10, 10, '506 234 5678'],
  ['US', '1', 10, 10, '201 555 0123'],
  ['ZA', '27', 9, 9, '71 123 4567'],
  ['SG', '65', 8, 8, '8123 4567'],
  ['MY', '60', 9, 10, '12 345 6789'],
  ['HK', '852', 8, 8, '5123 4567'],
  ['AE', '971', 9, 9, '50 123 4567'],
  ['DE', '49', 10, 11, '1512 3456789'],
  ['NL', '31', 9, 9, '6 12345678'],
  ['FR', '33', 9, 9, '6 12 34 56 78'],
  ['ES', '34', 9, 9, '612 34 56 78'],
  ['IT', '39', 9, 10, '312 345 6789'],
  ['CH', '41', 9, 9, '78 123 45 67'],
  ['AT', '43', 10, 13, '664 123456'],
  ['BE', '32', 9, 9, '470 12 34 56'],
  ['SE', '46', 7, 9, '70 123 45 67'],
  ['NO', '47', 8, 8, '406 12 345'],
  ['DK', '45', 8, 8, '32 12 34 56'],
  ['FI', '358', 9, 10, '41 2345678'],
  ['PL', '48', 9, 9, '512 345 678'],
  ['PT', '351', 9, 9, '912 345 678'],
  ['IN', '91', 10, 10, '81234 56789'],
  ['PH', '63', 10, 10, '905 123 4567'],
  ['MX', '52', 10, 10, '222 123 4567'],
  ['BR', '55', 10, 11, '11 96123 4567'],
].map(([iso, dial, min, max, example]) => ({ iso, dial, min, max, example }));

const byIso = Object.fromEntries(COUNTRIES.map((c) => [c.iso, c]));
export const getCountry = (iso) => byIso[iso] || byIso.AU;

/* Best-guess country from the device timezone, then locale — no IP lookup, no network request. */
const TZ = {
  'Pacific/Auckland': 'NZ', 'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Africa/Johannesburg': 'ZA',
  'Asia/Singapore': 'SG', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Hong_Kong': 'HK', 'Asia/Dubai': 'AE',
  'Europe/Berlin': 'DE', 'Europe/Amsterdam': 'NL', 'Europe/Paris': 'FR', 'Europe/Madrid': 'ES', 'Europe/Rome': 'IT',
  'Europe/Zurich': 'CH', 'Europe/Vienna': 'AT', 'Europe/Brussels': 'BE', 'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO',
  'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI', 'Europe/Warsaw': 'PL', 'Europe/Lisbon': 'PT', 'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN', 'Asia/Manila': 'PH', 'America/Mexico_City': 'MX', 'America/Sao_Paulo': 'BR',
  'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Edmonton': 'CA', 'America/Winnipeg': 'CA', 'America/Halifax': 'CA',
};
export function detectCountry(fallback = 'AU') {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.startsWith('Australia/')) return 'AU';
    if (TZ[tz]) return TZ[tz];
    if (tz.startsWith('America/')) return 'US';
  } catch { /* ignore */ }
  const region = (navigator.language || '').split('-')[1];
  if (region && byIso[region.toUpperCase()]) return region.toUpperCase();
  return fallback;
}

export function regionName(iso) {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(iso); } catch { return iso; }
}

/** Returns { ok, national, e164, message } */
export function checkPhone(raw, iso) {
  const c = getCountry(iso);
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('00' + c.dial)) digits = digits.slice(2 + c.dial.length);
  else if (String(raw).trim().startsWith('+') && digits.startsWith(c.dial)) digits = digits.slice(c.dial.length);
  if (c.dial !== '1' && digits.startsWith('0')) digits = digits.slice(1); // trunk prefix, e.g. AU 0412… → 412…
  if (!digits) return { ok: false, message: 'Enter your mobile number so your specialist can reach you.' };
  if (digits.length < c.min || digits.length > c.max) {
    return { ok: false, message: `That doesn’t look like a full ${regionName(c.iso)} number — e.g. ${c.example}.` };
  }
  if (c.iso === 'AU' && !digits.startsWith('4')) {
    return { ok: false, message: 'Please use your mobile (starts with 04) so we can text your access details.' };
  }
  return { ok: true, national: digits, e164: `+${c.dial}${digits}`, dial: c.dial };
}

export function formatE164(e164 = '') {
  const m = String(e164).match(/^\+(61)(\d{3})(\d{3})(\d{3})$/);
  if (m) return `+${m[1]} ${m[2]} ${m[3]} ${m[4]}`;
  return String(e164).replace(/^(\+\d{1,3})(\d+)/, (_, a, b) => `${a} ${b.replace(/(\d{3,4})(?=\d)/g, '$1 ')}`);
}

/* ---------- Email ---------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const DOMAIN_FIX = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmal.com': 'gmail.com', 'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.con': 'yahoo.com',
  'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com', 'iclod.com': 'icloud.com', 'icloud.con': 'icloud.com', 'icoud.com': 'icloud.com',
  'bigpond.con': 'bigpond.com', 'bigpon.com': 'bigpond.com', 'optusnet.com': 'optusnet.com.au', 'live.con': 'live.com',
};
export function checkEmail(raw) {
  const v = String(raw || '').trim();
  if (!v) return { ok: false, message: 'Enter the email where we should send your access.' };
  if (!EMAIL_RE.test(v)) return { ok: false, message: 'Check your email — it looks incomplete.' };
  const [user, domain] = v.split('@');
  const fix = DOMAIN_FIX[domain.toLowerCase()];
  return { ok: true, value: v, suggestion: fix ? `${user}@${fix}` : null };
}

export function checkName(raw, label) {
  const v = String(raw || '').trim().replace(/\s+/g, ' ');
  if (v.length < 2) return { ok: false, message: `Enter your ${label}.` };
  if (!/^[\p{L}][\p{L}\s'’.-]*$/u.test(v)) return { ok: false, message: `Use letters only for your ${label}.` };
  return { ok: true, value: v };
}
