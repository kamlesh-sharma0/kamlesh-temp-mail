import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBox, getProvider } from './lib/providers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3000);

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
