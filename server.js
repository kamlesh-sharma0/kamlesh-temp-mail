import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBox, getProvider } from './lib/providers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3000);
const SMS_GVPN = 'https://getvirtualphonenumber.com/api/v1';
const SMS_ONLINESIM = 'https://onlinesim.io/api';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

const json = (res, status, data) =>
  send(res, status, JSON.stringify(data), 'application/json; charset=utf-8');

async function body(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 64_000) throw new Error('Body bahut bada hai');
  }
  return raw ? JSON.parse(raw) : {};
}

function validBox(box) {
  if (!box || typeof box !== 'object') return false;
  if (!box.address || !box.provider) return false;
  const p = getProvider(box.provider);
  return p.name === box.provider;
}

async function j(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ---------- Free public SMS (shared inboxes) ----------
async function smsCountries() {
  try {
    const d = await j(`${SMS_GVPN}/countries`);
    const list = (d.countries || [])
      .filter((c) => c.numbers_online > 0)
      .map((c) => ({ code: c.country_code, name: c.country, slug: c.country_slug, provider: 'gvpn' }));
    if (list.length) return list;
  } catch {}
  const d = await j(`${SMS_ONLINESIM}/getFreeList?lang=en`);
  return (d.countries || []).slice(0, 25).map((c) => ({
    code: String(c.country),
    name: c.country_text,
    slug: String(c.country),
    provider: 'onlinesim',
  }));
}

async function gvpnPool(country) {
  const d = await j(`${SMS_GVPN}/numbers?country=${encodeURIComponent(country)}&limit=500`);
  return (d.numbers || []).filter((n) => n.online);
}

// Fresh = abhi tak koi SMS nahi aaya (sms_total 0). Agar selected country me
// fresh nahi to doosre free country se fresh number laata hai.
async function pickFreshNumber(country) {
  let pool = [];
  try { pool = await gvpnPool(country); } catch {}

  let fresh = pool.filter((n) => (n.sms_total || 0) === 0);
  let switched = null;
  if (!fresh.length) {
    try {
      const c = await j(`${SMS_GVPN}/countries`);
      for (const co of c.countries || []) {
        if (co.country_code === country || co.numbers_online <= 0) continue;
        const p = await gvpnPool(co.country_slug);
        const f = p.filter((n) => (n.sms_total || 0) === 0);
        if (f.length) { fresh = f; switched = co.country; break; }
      }
    } catch {}
  }

  const from = (pick) => ({
    number: pick.number,
    country: pick.country,
    provider: 'gvpn',
    smsTotal: pick.sms_total || 0,
    added: pick.added || null,
    fresh: (pick.sms_total || 0) === 0,
    switched,
  });

  if (fresh.length) return from(fresh[Math.floor(Math.random() * fresh.length)]);

  // Kahi bhi fresh nahi → sabse kam use wala number.
  if (pool.length) {
    const least = [...pool].sort((a, b) => (a.sms_total || 0) - (b.sms_total || 0))[0];
    return from(least);
  }
  return null;
}

async function smsNewNumber(country) {
  try {
    const fresh = await pickFreshNumber(country);
    if (fresh) return fresh;
  } catch {}

  const d = await j(
    `${SMS_ONLINESIM}/getFreeList?country=${encodeURIComponent(country)}&lang=en&count=10`
  );
  const nums = Object.keys(d.numbers || {});
  if (!nums.length) throw new Error('Is country me koi free number nahi mila');
  const local = nums[Math.floor(Math.random() * nums.length)];
  const meta = d.numbers[local] || {};
  return {
    number: '+' + (meta.full_number || local),
    country: String(country),
    provider: 'onlinesim',
    local,
    smsTotal: null,
    fresh: false,
    switched: null,
  };
}

async function smsInbox(entry) {
  if (!entry?.number) throw new Error('Pehle number lo');
  if (entry.provider === 'onlinesim') {
    const local = entry.local || entry.number.replace(/\D/g, '').slice(-10);
    const d = await j(
      `${SMS_ONLINESIM}/getFreeList?country=${encodeURIComponent(entry.country)}&number=${encodeURIComponent(local)}&lang=en&count=50`
    );
    return (d.messages?.data || []).map((m) => ({
      service: m.service || null,
      from: m.in_number || '',
      text: m.text || '',
      code: m.code || null,
      date: m.created_at || null,
    }));
  }
  const d = await j(`${SMS_GVPN}/sms?number=${encodeURIComponent(entry.number)}&limit=50`);
  return (d.messages || []).map((m) => ({
    service: m.service || null,
    from: m.from || '',
    text: m.text || '',
    code: m.code || null,
    date: m.received || null,
  }));
}

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    return send(res, 400, 'Bad request');
  }

  // ---------- API ----------
  if (url.pathname.startsWith('/api/')) {
    try {
      if (url.pathname === '/api/health') {
        return json(res, 200, { ok: true, service: 'KAMLESH TEMP MAIL' });
      }

      if (url.pathname === '/api/new' && req.method === 'POST') {
        const box = await createBox();
        return json(res, 200, { ok: true, box });
      }

      if (url.pathname === '/api/inbox' && req.method === 'POST') {
        const { box } = await body(req);
        if (!validBox(box)) return json(res, 400, { ok: false, error: 'Invalid mailbox' });
        const messages = await getProvider(box.provider).list(box);
        return json(res, 200, { ok: true, messages });
      }

      if (url.pathname === '/api/read' && req.method === 'POST') {
        const { box, id } = await body(req);
        if (!validBox(box) || !id) return json(res, 400, { ok: false, error: 'Invalid request' });
        const message = await getProvider(box.provider).read(box, String(id));
        return json(res, 200, { ok: true, message });
      }

      if (url.pathname === '/api/delete' && req.method === 'POST') {
        const { box } = await body(req);
        if (!validBox(box)) return json(res, 400, { ok: false, error: 'Invalid mailbox' });
        await getProvider(box.provider).destroy(box).catch(() => {});
        return json(res, 200, { ok: true });
      }

      if (url.pathname === '/api/sms/countries') {
        return json(res, 200, { ok: true, countries: await smsCountries() });
      }
      if (url.pathname === '/api/sms/number' && req.method === 'POST') {
        const { country } = await body(req);
        if (!country) return json(res, 400, { ok: false, error: 'Country chahiye' });
        return json(res, 200, { ok: true, number: await smsNewNumber(String(country)) });
      }
      if (url.pathname === '/api/sms/inbox' && req.method === 'POST') {
        const { number } = await body(req);
        return json(res, 200, { ok: true, messages: await smsInbox(number) });
      }

      return json(res, 404, { ok: false, error: 'Not found' });
    } catch (err) {
      console.error('[api]', url.pathname, err.message);
      return json(res, 500, { ok: false, error: err.message || 'Server error' });
    }
  }

  // ---------- Static files ----------
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const file = path.resolve(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep) && file !== path.join(PUBLIC, 'index.html')) {
    return send(res, 403, 'Forbidden');
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      return send(res, 404, 'Not found');
    }
    send(res, 200, data, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`KAMLESH TEMP MAIL → http://localhost:${PORT}`);
});
