export const config = {
  path: '/api/dmc-vworld-config',
};

/**
 * Delivers runtime VWorld Data API configuration from Netlify Environment Variables
 * (VWORLD_API_KEY, optional VWORLD_API_DOMAIN) to same-origin /DMC client browsers so
 * Korean client IPs can query https://api.vworld.kr/req/data directly via official JSONP
 * without exposing keys in Git or static build artifacts, and without hitting overseas
 * AWS Lambda IP geo-blocks on api.vworld.kr.
 */
export default async function handler(req, _context) {
  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const fetchSite = (req.headers.get('sec-fetch-site') || '').toLowerCase();
  if (fetchSite === 'cross-site') {
    return new Response(JSON.stringify({ error: 'Forbidden' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const apiKey = (process.env.VWORLD_API_KEY || '').trim();
  const domain = (process.env.VWORLD_API_DOMAIN || '').trim();

  return new Response(
    JSON.stringify({
      hasKey: Boolean(apiKey),
      apiKey,
      domain,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store, max-age=0',
      },
    }
  );
}
