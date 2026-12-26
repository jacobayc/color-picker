export const config = {
  path: '/api/dmc-vworld-config',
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

/**
 * Delivers runtime VWorld API configuration from Netlify Environment Variables
 * (VWORLD_API_KEY, optional VWORLD_API_DOMAIN) to same-origin /DMC client browsers so
 * Korean client IPs can query https://api.vworld.kr directly via official JSONP
 * without exposing keys in Git or static build artifacts, and without hitting overseas
 * AWS Lambda IP geo-blocks on api.vworld.kr.
 */
export default async function handler(req, _context) {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Cache-Control': 'no-store, max-age=0',
        'Netlify-CDN-Cache-Control': 'no-store',
      },
    });
  }

  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store, max-age=0',
        'Netlify-CDN-Cache-Control': 'no-store',
      },
    });
  }

  const fetchSite = (req.headers.get('sec-fetch-site') || '').toLowerCase();
  if (fetchSite === 'cross-site') {
    return new Response(JSON.stringify({ error: 'Forbidden' }), {
      status: 403,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store, max-age=0',
        'Netlify-CDN-Cache-Control': 'no-store',
      },
    });
  }

  const apiKey = readEnv('VWORLD_API_KEY');
  const domain = readEnv('VWORLD_API_DOMAIN');

  return new Response(
    JSON.stringify({
      hasKey: Boolean(apiKey),
      keyLen: apiKey.length,
      apiKey,
      hasDomain: Boolean(domain),
      domain,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store, max-age=0',
        'Netlify-CDN-Cache-Control': 'no-store',
      },
    }
  );
}
