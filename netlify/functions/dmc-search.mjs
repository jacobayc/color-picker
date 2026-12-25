export const config = {
  path: '/api/dmc-search',
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * Server-side proxy for VWorld Place Search API 2.0 scoped around Sangam DMC / Seoul.
 * Avoids browser CORS/JSONP issues and keeps VWORLD_API_KEY server-side for search queries.
 */
export default async function handler(req, _context) {
  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405);
  }

  const reqUrl = new URL(req.url);
  const query = (reqUrl.searchParams.get('q') || '').trim();
  if (!query || query.length > 80) {
    return jsonResponse({ items: [] }, 200);
  }

  const headerKey = (req.headers.get('x-vworld-key') || '').trim();
  const apiKey = headerKey || (process.env.VWORLD_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse({ error: 'VWORLD_API_KEY is not configured', items: [] }, 400);
  }

  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const domain = (process.env.VWORLD_API_DOMAIN || '').trim() || (host ? `https://${host}` : '');

  const params = new URLSearchParams({
    service: 'search',
    request: 'search',
    version: '2.0',
    crs: 'EPSG:4326',
    size: '8',
    page: '1',
    query,
    type: 'place',
    format: 'json',
    errorformat: 'json',
    key: apiKey,
  });
  if (domain) params.set('domain', domain);

  try {
    const upstream = await fetch(`https://api.vworld.kr/req/search?${params.toString()}`);
    if (!upstream.ok) {
      return jsonResponse({ error: `Upstream HTTP ${upstream.status}`, items: [] }, 502);
    }
    const data = await upstream.json();
    const rawItems = data?.response?.result?.items || [];
    const items = rawItems.map((it) => ({
      id: it.id || '',
      title: (it.title || '').replace(/<[^>]+>/g, ''),
      category: it.category || '',
      road: it.address?.road || '',
      parcel: it.address?.parcel || '',
      lon: Number(it.point?.x),
      lat: Number(it.point?.y),
    })).filter((it) => Number.isFinite(it.lon) && Number.isFinite(it.lat));

    return jsonResponse({ status: data?.response?.status || 'OK', items }, 200);
  } catch (err) {
    return jsonResponse({ error: err?.message || 'Search failed', items: [] }, 502);
  }
}
