import crypto from 'node:crypto';

export const config = {
  path: '/api/hub-auth',
};

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_DEFAULT_MS = 12 * 60 * 60 * 1000;

const NO_STORE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, max-age=0',
  'Netlify-CDN-Cache-Control': 'no-store',
};

function readEnv(name) {
  try {
    const val = globalThis.Netlify?.env?.get?.(name);
    if (val) return String(val).trim();
  } catch {
    // Fallback to process.env
  }
  return String(process.env[name] || '').trim();
}

function getConfiguredSecret() {
  return (
    readEnv('HISTORY_ADMIN_KEY') ||
    readEnv('HUB_ACCESS_TOKEN') ||
    readEnv('HUB_PASSCODE') ||
    readEnv('HUB_PASSWORD')
  );
}

function timingSafeEqualStr(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function signSession(secret, expiresAt) {
  const payload = String(expiresAt);
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`hub-session:${payload}`)
    .digest('hex');
  return `${payload}.${sig}`;
}

function verifySession(secret, sessionToken) {
  if (!sessionToken || typeof sessionToken !== 'string') return false;
  const parts = sessionToken.split('.');
  if (parts.length !== 2) return false;
  const [expStr, sig] = parts;
  const expiresAt = Number(expStr);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`hub-session:${expStr}`)
    .digest('hex');
  return timingSafeEqualStr(sig, expected);
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: NO_STORE_HEADERS,
  });
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Cache-Control': 'no-store, max-age=0',
        'Netlify-CDN-Cache-Control': 'no-store',
      },
    });
  }

  const fetchSite = (req.headers.get('sec-fetch-site') || '').toLowerCase();
  if (fetchSite === 'cross-site') {
    return jsonResponse({ ok: false, error: 'Forbidden' }, 403);
  }

  const secret = getConfiguredSecret();
  if (!secret) {
    return jsonResponse(
      {
        ok: false,
        authenticated: false,
        error: 'Netlify 환경변수 HISTORY_ADMIN_KEY가 설정되지 않았습니다.',
      },
      503
    );
  }

  // GET: 기존 세션 토큰 유효성 검증
  if (req.method === 'GET') {
    const authHeader = req.headers.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1].trim() : '';
    const authenticated = verifySession(secret, token);
    return jsonResponse({ authenticated }, authenticated ? 200 : 401);
  }

  // POST: 사용자 입력 토큰 검증 후 서명된 세션 토큰 발급
  if (req.method === 'POST') {
    let body = {};
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ ok: false, error: '잘못된 요청 형식입니다.' }, 400);
    }

    const inputToken = typeof body?.token === 'string' ? body.token.trim() : '';
    const remember = Boolean(body?.remember);

    if (!inputToken || !timingSafeEqualStr(inputToken, secret)) {
      return jsonResponse(
        { ok: false, error: '세션 토큰이 올바르지 않습니다.' },
        401
      );
    }

    const ttl = remember ? SEVEN_DAYS_MS : SESSION_DEFAULT_MS;
    const expiresAt = Date.now() + ttl;
    const sessionToken = signSession(secret, expiresAt);

    return jsonResponse({
      ok: true,
      sessionToken,
      expiresAt,
      remember,
    });
  }

  return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
}
