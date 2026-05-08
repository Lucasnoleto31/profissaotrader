/**
 * /api/lead — Serverless Function (Vercel · Node.js)
 *
 * Recebe o lead da landing page (POST JSON), valida, autentica no
 * Salesforce Marketing Cloud e insere/upserta uma linha na Data Extension.
 *
 * Variáveis de ambiente necessárias (configurar na Vercel):
 *   SFMC_CLIENT_ID
 *   SFMC_CLIENT_SECRET
 *   SFMC_AUTH_URL              (ex: https://SUBDOMAIN.auth.marketingcloudapis.com)
 *   SFMC_REST_URL              (ex: https://SUBDOMAIN.rest.marketingcloudapis.com)
 *   SFMC_DATA_EXTENSION_KEY    (External Key da DE)
 *
 * Nada aqui pode ir para o frontend: secrets ficam só server-side.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Algoritmo oficial dos dígitos verificadores. Rejeita sequências repetidas,
// que passam no cálculo mas são CPFs inválidos por convenção da Receita.
function isValidCPF(value) {
  const d = String(value || '').replace(/\D/g, '');
  if (d.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(d)) return false;
  const calc = (slice, factor) => {
    let sum = 0;
    for (let i = 0; i < slice.length; i++) sum += parseInt(slice[i], 10) * (factor - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  if (calc(d.slice(0, 9), 10) !== parseInt(d[9], 10)) return false;
  if (calc(d.slice(0, 10), 11) !== parseInt(d[10], 10)) return false;
  return true;
}

// Mascarar PII pra logs — nunca despeja CPF/email crus em log.
function maskCPF(d) {
  const s = String(d || '').replace(/\D/g, '');
  if (s.length !== 11) return '***';
  return s.slice(0, 3) + '.***.***-' + s.slice(9);
}
function maskEmail(e) {
  const s = String(e || '');
  const at = s.indexOf('@');
  if (at < 1) return '***';
  return s[0] + '***' + s.slice(at);
}

// Cache de token em escopo de módulo. Sobrevive entre invocações no mesmo
// container quente da Vercel — economiza ~300ms quando há tráfego.
let cachedToken = { value: null, exp: 0 };

async function getSfmcToken() {
  const now = Date.now();
  if (cachedToken.value && cachedToken.exp > now + 60_000) return cachedToken.value;

  const authBase = String(process.env.SFMC_AUTH_URL || '').replace(/\/+$/, '');
  if (!authBase || !process.env.SFMC_CLIENT_ID || !process.env.SFMC_CLIENT_SECRET) {
    console.error('[sfmc] env vars de auth ausentes');
    return null;
  }

  const r = await fetch(authBase + '/v2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      client_id: process.env.SFMC_CLIENT_ID,
      client_secret: process.env.SFMC_CLIENT_SECRET,
    }),
  });

  if (!r.ok) {
    console.error('[sfmc] auth fail HTTP', r.status);
    return null;
  }

  const body = await r.json().catch(() => ({}));
  if (!body.access_token) {
    console.error('[sfmc] auth response sem access_token');
    return null;
  }

  // Cache pelo TTL informado, com margem de 60s
  const ttlMs = Math.max(60, (body.expires_in || 1080) - 60) * 1000;
  cachedToken = { value: body.access_token, exp: now + ttlMs };
  return body.access_token;
}

async function sendToDataExtension(token, lead) {
  const restBase = String(process.env.SFMC_REST_URL || '').replace(/\/+$/, '');
  const deKey = process.env.SFMC_DATA_EXTENSION_KEY;
  if (!restBase || !deKey) {
    console.error('[sfmc] env vars de DE ausentes');
    return { ok: false, status: 500 };
  }

  const url = `${restBase}/hub/v1/dataevents/key:${encodeURIComponent(deKey)}/rowset`;

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify([
      {
        keys: { CPF: lead.cpf },
        values: {
          CPF: lead.cpf,
          Nome: lead.name,
          Telefone: lead.phone,
          Email: lead.email,
        },
      },
    ]),
  });

  return { ok: resp.ok, status: resp.status, response: resp };
}

// Body parser defensivo — Vercel parseia JSON quando Content-Type bate,
// mas em alguns casos vem string ou stream cru. Cobre os três.
async function readJson(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(data)); } catch { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

module.exports = async function handler(req, res) {
  // CORS — permissivo pra POST. Same-origin não precisa, mas evita
  // dor de cabeça em testes locais (vercel dev) ou domínios alternativos.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }

  let body;
  try {
    body = await readJson(req);
  } catch (err) {
    console.error('[lead] body parse fail:', err && err.message);
    return res.status(400).json({ ok: false, error: 'invalid_body' });
  }
  body = body || {};

  // Honeypot — se chegou preenchido, é bot driblando o JS do front
  if (body.website) return res.status(200).json({ ok: true });

  const name  = String(body.name  || '').trim();
  const cpf   = String(body.cpf   || '').replace(/\D/g, '');
  const phone = String(body.phone || '').replace(/\D/g, '');
  const email = String(body.email || '').trim().toLowerCase();

  if (name.length < 2 || name.length > 80) {
    return res.status(400).json({ ok: false, error: 'name' });
  }
  if (!isValidCPF(cpf)) {
    return res.status(400).json({ ok: false, error: 'cpf' });
  }
  if (phone.length < 10 || phone.length > 13) {
    return res.status(400).json({ ok: false, error: 'phone' });
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return res.status(400).json({ ok: false, error: 'email' });
  }

  console.log('[lead] novo', {
    cpf: maskCPF(cpf),
    email: maskEmail(email),
    phoneLen: phone.length,
    nameLen: name.length,
  });

  // 1) Auth SFMC
  let token;
  try {
    token = await getSfmcToken();
  } catch (err) {
    console.error('[sfmc] auth threw:', err && err.message);
    return res.status(502).json({ ok: false, error: 'sfmc_auth' });
  }
  if (!token) return res.status(502).json({ ok: false, error: 'sfmc_auth' });

  // 2) POST na DE — retry uma vez se 401 (token expirou no meio do voo)
  let result;
  try {
    result = await sendToDataExtension(token, { name, cpf, phone, email });
  } catch (err) {
    console.error('[sfmc] DE threw:', err && err.message);
    return res.status(502).json({ ok: false, error: 'sfmc_send' });
  }

  if (result.status === 401) {
    cachedToken = { value: null, exp: 0 };
    try {
      const fresh = await getSfmcToken();
      if (fresh) result = await sendToDataExtension(fresh, { name, cpf, phone, email });
    } catch (err) {
      console.error('[sfmc] retry threw:', err && err.message);
    }
  }

  if (!result.ok) {
    let snippet = '';
    try { snippet = (await result.response.text()).slice(0, 300); } catch (_) {}
    console.error('[sfmc] DE write fail HTTP', result.status, snippet);
    return res.status(502).json({ ok: false, error: 'sfmc_de' });
  }

  return res.status(200).json({ ok: true });
};
