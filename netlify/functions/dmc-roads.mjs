export const config = {
  path: '/api/dmc-roads',
};

function jsonResponse(payload, status = 200, maxAge = 86400) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': status === 200 ? `public, max-age=${maxAge}, s-maxage=${maxAge}` : 'no-store',
    },
  });
}

async function fetchVWorldLayer({ apiKey, domain, dataName, bbox, size = 1000 }) {
  const params = new URLSearchParams({
    service: 'data',
    request: 'GetFeature',
    version: '2.0',
    data: dataName,
    key: apiKey,
    format: 'json',
    errorFormat: 'json',
    crs: 'EPSG:4326',
    size: String(size),
    page: '1',
    geometry: 'true',
    attribute: 'true',
    geomFilter: `BOX(${bbox})`,
  });
  if (domain) params.set('domain', domain);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`https://api.vworld.kr/req/data?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) return { features: [], status: `HTTP_${res.status}` };
    const json = await res.json();
    const st = json?.response?.status || 'UNKNOWN';
    const fc = json?.response?.result?.featureCollection;
    return {
      status: st,
      error: json?.response?.error || null,
      features: Array.isArray(fc?.features) ? fc.features : [],
    };
  } catch (err) {
    return { features: [], status: 'TIMEOUT_OR_BLOCKED', message: String(err?.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Server-side fallback proxy for VWorld Sangam DMC road layers:
 *  - LT_P_MOCTNODE (intersection nodes & names)
 *  - LT_L_MOCTLINK (traffic road centerlines, lane counts, speed limits, road names)
 *  - LT_C_UPISUQ151 (urban planning road footprint polygons)
 */
export default async function handler(req, _context) {
  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405, 0);
  }

  const headerKey = (req.headers.get('x-vworld-key') || '').trim();
  const apiKey = headerKey || (process.env.VWORLD_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse({ error: 'VWORLD_API_KEY not configured', nodeFeatures: [], linkFeatures: [], polyFeatures: [] }, 400, 0);
  }

  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const domain = (process.env.VWORLD_API_DOMAIN || '').trim() || (host ? `https://${host}` : '');
  const bbox = '126.8775,37.5725,126.9032,37.5895';

  const [nodesRes, linksRes, polysRes] = await Promise.all([
    fetchVWorldLayer({ apiKey, domain, dataName: 'LT_P_MOCTNODE', bbox, size: 1000 }),
    fetchVWorldLayer({ apiKey, domain, dataName: 'LT_L_MOCTLINK', bbox, size: 1000 }),
    fetchVWorldLayer({ apiKey, domain, dataName: 'LT_C_UPISUQ151', bbox, size: 800 }),
  ]);

  if (!linksRes.features.length) {
    return jsonResponse(
      {
        ok: false,
        status: linksRes.status,
        error: linksRes.error || null,
        nodeFeatures: [],
        linkFeatures: [],
        polyFeatures: [],
      },
      200,
      0
    );
  }

  return jsonResponse(
    {
      ok: true,
      nodeFeatures: nodesRes.features,
      linkFeatures: linksRes.features,
      polyFeatures: polysRes.features,
    },
    200,
    86400
  );
}
