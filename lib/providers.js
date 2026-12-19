// Free temp-mail providers. No API key, no signup.
// Both providers are public: anyone who knows an address can read it.
// Docs: https://tempmo.com/developers  ·  https://throwawaymail.app/for-agents

const TIMEOUT = 15000;
const TEMPBOXY = 'https://tempboxy.com/api/v1';
const GRABMAIL = 'https://grabmail.io/api/v1';

const randId = (n = 10) =>
  Math.random().toString(36).slice(2, 2 + n) + Math.random().toString(36).slice(2, 6);

async function request(url, opts = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers: {
        accept: 'application/json',
        ...(opts.body ? { 'content-type': 'application/json' } : {}),
      },
      body: opts.body,
      signal: AbortSignal.timeout(opts.timeout ?? TIMEOUT),
    });
    const text = await res.text().catch(() => '');

    // grabmail = 1 request/sec/address; others use per-IP fair-use limits.
    if (res.status === 429 && attempt < 2) {
      const retry = Number(res.headers.get('retry-after')) || 1.5;
      await new Promise((r) => setTimeout(r, Math.min(retry * 1000, 3000)));
      continue;
    }

    if (!res.ok) throw new Error(`HTTP ${res.status} ${text.slice(0, 160)}`);
    try {
      return text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`Bad JSON: ${text.slice(0, 160)}`);
    }
  }
}

const cut = (value, n = 140) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

function normalizeTempmo(m) {
  const ex = m.extracted || {};
  return {
    id: String(m.id),
    from: m.from || m.from_address || m.sender || 'unknown',
    subject: cut(m.subject || '(no subject)', 90),
    date: m.date || m.received_at || null,
    otp: ex.code || m.otp_code || m.otp || null,
    link: ex.verification_link || null,
    preview: cut(m.text || m.body_text || m.snippet || m.summary || ''),
  };
}

function normalizeThrowaway(m) {
  return {
    id: String(m.message_id || m.id),
    from: m.from_address || m.from || 'unknown',
    subject: cut(m.subject || '(no subject)', 90),
    date: m.date || m.created_at || null,
    otp: m.otp_code || m.verification_code || null,
    link: m.verification_link || null,
    preview: cut(m.text || m.body_text || m.snippet || ''),
  };
}

function first(values) {
  if (Array.isArray(values)) return values[0] || null;
  return values || null;
}

function normalizeTempboxy(m) {
  return {
    id: String(m.id),
    from: m.from_name ? `${m.from_name} <${m.from || ''}>` : m.from || 'unknown',
    subject: cut(m.subject || '(no subject)', 90),
    date: m.date || m.received_at || null,
    otp: first(m.verification_code) || m.otp_code || null,
    link: first(m.verification_links) || m.verification_link || null,
    preview: cut(m.text_body || m.html_body || ''),
    rawText: m.text_body || '',
    rawHtml: m.html_body || null,
  };
}

function normalizeGrabmail(m) {
  return {
    id: String(m.id),
    from: m.from || 'unknown',
    subject: cut(m.subject || '(no subject)', 90),
    date: m.date || null,
    otp: m.otp_code || null,
    link: m.verification_link || null,
    preview: cut(m.text || m.html || ''),
  };
}

export const providers = {
  tempmo: {
    name: 'tempmo',
    label: 'tempmo.com',
    retention: '~24 ghante',
    async create() {
      const d = await request('https://tempmo.com/api/address', {
        method: 'POST',
        body: '{}',
      });
      if (!d.address) throw new Error('tempmo: no address in response');
      // tempmo uses the address itself as the id for all endpoints.
      return { address: d.address, ref: d.address, provider: 'tempmo', expiresAt: null };
    },
    async list(box) {
      const d = await request(
        `https://tempmo.com/api/inbox/${encodeURIComponent(box.address)}`
      );
      return (d.messages || []).map(normalizeTempmo);
    },
    async read(box, id) {
      const q = new URLSearchParams({ address: box.address });
      const d = await request(
        `https://tempmo.com/api/message/${encodeURIComponent(id)}?${q}`
      );
      const m = d.message || d;
      const ex = m.extracted || {};
      return {
        from: m.from || m.from_address || 'unknown',
        subject: m.subject || '(no subject)',
        date: m.date || null,
        text: m.text || m.text_body || m.body_text || '',
        html: m.html || null,
        otp: ex.code || m.otp_code || null,
        link: ex.verification_link || null,
      };
    },
    async wait(box, timeout = 30, after) {
      const q = new URLSearchParams({ timeout: String(timeout) });
      if (after) q.set('after', after);
      const d = await request(
        `https://tempmo.com/api/inbox/${encodeURIComponent(box.address)}/wait?${q}`,
        { timeout: (timeout + 12) * 1000 }
      );
      if (d.timed_out || !d.message) return null;
      return normalizeTempmo(d.message);
    },
    async destroy(box) {
      // tempmo has no public "delete inbox" call; mail auto-expires in 24h.
      return { ok: true, note: 'auto-expires in 24h' };
    },
  },

  throwaway: {
    name: 'throwaway',
    label: 'throwawaymail.app',
    retention: '~10 minute',
    async create() {
      const d = await request('https://throwawaymail.app/api/mailboxes', {
        method: 'POST',
        body: '{}',
      });
      if (!d.address || !d.mailbox_id) throw new Error('throwaway: bad response');
      return {
        address: d.address,
        ref: d.mailbox_id,
        provider: 'throwaway',
        expiresAt: d.expires_at || null,
      };
    },
    async list(box) {
      const d = await request(
        `https://throwawaymail.app/api/mailboxes/${encodeURIComponent(box.ref)}/messages`
      );
      const arr = Array.isArray(d) ? d : d.messages || [];
      return arr.map(normalizeThrowaway);
    },
    async read(box, id) {
      const d = await request(
        `https://throwawaymail.app/api/mailboxes/${encodeURIComponent(box.ref)}/messages/${encodeURIComponent(id)}`
      );
      const m = d.message || d;
      return {
        from: m.from_address || m.from || 'unknown',
        subject: m.subject || '(no subject)',
        date: m.date || m.created_at || null,
        text: m.text || m.text_body || m.body_text || '',
        html: m.html || null,
        otp: m.otp_code || m.verification_code || null,
        link: m.verification_link || null,
      };
    },
    async wait() {
      // No long-poll endpoint — the watcher uses list() instead.
      return null;
    },
    async destroy(box) {
      await request(
        `https://throwawaymail.app/api/mailboxes/${encodeURIComponent(box.ref)}`,
        { method: 'DELETE' }
      );
      return { ok: true, note: 'deleted immediately' };
    },
  },

  // No-expiry private inbox. Signed inbox_id = only the holder can read.
  // Docs: https://tempboxy.com/temp-mail-api
  tempboxy: {
    name: 'tempboxy',
    label: 'tempboxy (no-expiry)',
    retention: 'Expiry nahi (~10 saal)',
    async create() {
      const d = await request(`${TEMPBOXY}/inboxes`, {
        method: 'POST',
        body: JSON.stringify({ provider: 'tempmail', ttl: 'never' }),
      });
      if (!d.inbox_id || !d.address) throw new Error('tempboxy: bad response');
      return {
        address: d.address,
        ref: d.inbox_id,
        recoveryToken: d.recovery_token,
        provider: 'tempboxy',
        expiresAt: d.expires_at || null,
      };
    },
    async list(box) {
      const d = await request(
        `${TEMPBOXY}/inboxes/${encodeURIComponent(box.ref)}/messages`
      );
      const arr = Array.isArray(d) ? d : d.messages || [];
      return arr.map(normalizeTempboxy);
    },
    async read(box, id) {
      const msgs = await this.list(box);
      const m = msgs.find((x) => x.id === String(id));
      if (!m) throw new Error('Mail nahi mila (expired ya delete ho gaya?)');
      return {
        from: m.from,
        subject: m.subject,
        date: m.date,
        text: m.rawText || '',
        html: m.rawHtml || null,
        otp: m.otp,
        link: m.link,
      };
    },
    async wait(box, timeout = 30) {
      // /code endpoint se naya OTP poll karo (docs: har 2-4 sec).
      const deadline = Date.now() + timeout * 1000;
      while (Date.now() < deadline) {
        const d = await request(
          `${TEMPBOXY}/inboxes/${encodeURIComponent(box.ref)}/code`
        );
        if (d.found && d.code && d.received_at !== box.waitAfter) {
          return {
            id: d.received_at || 'code',
            from: d.from || 'unknown',
            subject: d.subject || '(no subject)',
            date: d.received_at || null,
            otp: d.code,
            link: d.verification_link || null,
            preview: d.subject || '',
          };
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
      return null;
    },
    async destroy(box) {
      await request(`${TEMPBOXY}/inboxes/${encodeURIComponent(box.ref)}`, {
        method: 'DELETE',
      });
      return { ok: true, note: 'deleted immediately' };
    },
  },

  // 30-day public inbox. Address itself is the only credential.
  grabmail: {
    name: 'grabmail',
    label: 'grabmail.io (30 din)',
    retention: '30 din',
    async create() {
      const address = `${randId(9)}@grabmail.io`;
      // Quick health check — provider zinda hai ya nahi.
      await request(`${GRABMAIL}/mailbox?address=${encodeURIComponent(address)}`);
      return { address, ref: address, provider: 'grabmail', expiresAt: null };
    },
    async list(box) {
      const d = await request(
        `${GRABMAIL}/mailbox?address=${encodeURIComponent(box.address)}`
      );
      return (d.messages || []).map(normalizeGrabmail);
    },
    async read(box, id) {
      const q = new URLSearchParams({ mailbox: box.address });
      const d = await request(
        `${GRABMAIL}/message/${encodeURIComponent(id)}?${q}`
      );
      return {
        from: d.from || 'unknown',
        subject: d.subject || '(no subject)',
        date: d.date || null,
        text: d.text || '',
        html: d.html || null,
        otp: d.otp_code || null,
        link: d.verification_link || null,
      };
    },
    async wait() {
      return null;
    },
    async destroy() {
      // Public inbox — server-side delete nahi hai; local state hat jata hai.
      return { ok: true, note: 'local state removed; auto-expires in 30 days' };
    },
  },
};

export const ALL_PROVIDERS = ['tempboxy', 'grabmail', 'tempmo', 'throwaway'];

export const providerOrder = () => {
  const wanted = (process.env.PROVIDER || 'tempboxy').toLowerCase();
  if (!ALL_PROVIDERS.includes(wanted)) return [...ALL_PROVIDERS];
  return [wanted, ...ALL_PROVIDERS.filter((n) => n !== wanted)];
};

export function getProvider(name) {
  return providers[name] || providers.tempmo;
}

// Try primary, then fallback, so a single provider outage doesn't kill /new.
export async function createBox() {
  let lastError;
  for (const name of providerOrder()) {
    try {
      const box = await providers[name].create();
      box.provider = name;
      box.createdAt = Date.now();
      box.seen = [];
      return box;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('No provider available');
}
