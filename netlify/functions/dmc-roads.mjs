export const config = {
  path: '/api/dmc-roads',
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

function jsonResponse(payload, status = 200, maxAge = 86400) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': status === 200 && maxAge > 0 ? `public, max-age=${maxAge}, s-maxage=${maxAge}` : 'no-store',
      'Netlify-CDN-Cache-Control': status === 200 && maxAge > 0 ? `public, max-age=${maxAge}` : 'no-store',
    },
  });
}

function lonLatToMercator(lon, lat) {
  const x = (lon * 20037508.34) / 180;
  const y = (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / (Math.PI / 180)) * (20037508.34 / 180);
  return [x, y];
}

async function fetchVWorldWfsLayer({ apiKey, domain, typeName, bboxMerc, maxFeatures = 1000 }) {
  const params = new URLSearchParams({
    SERVICE: 'WFS',
    VERSION: '1.1.0',
    REQUEST: 'GetFeature',
    TYPENAME: typeName.toLowerCase(),
    BBOX: bboxMerc,
    SRSNAME: 'EPSG:900913',
    OUTPUT: 'application/json',
    MAXFEATURES: String(maxFeatures),
    EXCEPTIONS: 'text/xml',
    KEY: apiKey,
  });
  if (domain) params.set('DOMAIN', domain);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`https://api.vworld.kr/req/wfs?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) return { features: [], status: `HTTP_${res.status}` };
    const text = await res.text();
    if (!text.trim().startsWith('{')) {
      return { features: [], status: 'WFS_XML_ERROR', message: text.slice(0, 220) };
    }
    const json = JSON.parse(text);
    const features = Array.isArray(json?.features) ? json.features : [];
    return { status: 'OK', features };
  } catch (err) {
    return { features: [], status: 'TIMEOUT_OR_BLOCKED', message: String(err?.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchVWorldDataLayer({ apiKey, domain, dataName, bboxWgs84, size = 1000 }) {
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
    geomFilter: `BOX(${bboxWgs84})`,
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
 *  - WFS lt_p_moctnode (intersection nodes & names)
 *  - WFS lt_l_moctlink (traffic road centerlines, lane counts, speed limits, road names)
 *  - Data API LT_C_UPISUQ151 (urban planning road footprint polygons)
 */
export default async function handler(req, _context) {
  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405, 0);
  }

  const headerKey = (req.headers.get('x-vworld-key') || '').trim();
  const apiKey = headerKey || readEnv('VWORLD_API_KEY');
  if (!apiKey) {
    return jsonResponse({ error: 'VWORLD_API_KEY not configured', nodeFeatures: [], linkFeatures: [], polyFeatures: [] }, 400, 0);
  }

  const headerDomain = (req.headers.get('x-vworld-domain') || '').trim();
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const domain = headerDomain || readEnv('VWORLD_API_DOMAIN') || (host ? `https://${host}` : '');

  const minLon = 126.8775;
  const minLat = 37.5725;
  const maxLon = 126.9032;
  const maxLat = 37.5895;
  const bboxWgs84 = `${minLon},${minLat},${maxLon},${maxLat}`;
  const [minMx, minMy] = lonLatToMercator(minLon, minLat);
  const [maxMx, maxMy] = lonLatToMercator(maxLon, maxLat);
  const bboxMerc = `${minMx.toFixed(1)},${minMy.toFixed(1)},${maxMx.toFixed(1)},${maxMy.toFixed(1)}`;

  const [nodesRes, linksRes, polysRes] = await Promise.all([
    fetchVWorldWfsLayer({ apiKey, domain, typeName: 'lt_p_moctnode', bboxMerc, maxFeatures: 1000 }),
    fetchVWorldWfsLayer({ apiKey, domain, typeName: 'lt_l_moctlink', bboxMerc, maxFeatures: 1000 }),
    fetchVWorldDataLayer({ apiKey, domain, dataName: 'LT_C_UPISUQ151', bboxWgs84, size: 800 }),
  ]);

  if (!linksRes.features.length) {
    return jsonResponse(
      {
        ok: false,
        status: linksRes.status,
        error: linksRes.error || linksRes.message || null,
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
