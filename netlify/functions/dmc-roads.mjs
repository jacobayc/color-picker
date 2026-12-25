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

function roundCoords(coords) {
  if (!Array.isArray(coords)) return coords;
  if (typeof coords[0] === 'number') {
    return [Math.round(coords[0] * 1e6) / 1e6, Math.round(coords[1] * 1e6) / 1e6];
  }
  return coords.map(roundCoords);
}

async function fetchVWorldLayer({ apiKey, domain, dataName, bbox, size = 1000 }) {
  const params = new URLSearchParams({
    service: 'data',
    request: 'GetFeature',
    version: '2.0',
    data: dataName,
    key: apiKey,
    format: 'json',
    errorformat: 'json',
    crs: 'EPSG:4326',
    size: String(size),
    page: '1',
    geometry: 'true',
    attribute: 'true',
    geomFilter: `BOX(${bbox})`,
  });
  if (domain) params.set('domain', domain);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
  try {
    const res = await fetch(`https://api.vworld.kr/req/data?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const json = await res.json();
    const fc = json?.response?.result?.featureCollection;
    return Array.isArray(fc?.features) ? fc.features : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches real Ministry of Land (VWorld) Sangam DMC road polygons (LT_C_UPISUQ151)
 * and real traffic road centerlines with lane counts & road names (LT_L_MOCTLINK).
 */
export default async function handler(req, _context) {
  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405, 0);
  }

  const headerKey = (req.headers.get('x-vworld-key') || '').trim();
  const apiKey = headerKey || (process.env.VWORLD_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse({ error: 'VWORLD_API_KEY not configured', roadPolys: [], roadLinks: [] }, 400, 0);
  }

  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const domain = (process.env.VWORLD_API_DOMAIN || '').trim() || (host ? `https://${host}` : '');

  // Sangam DMC + World Cup Stadium + Bulgwangcheon bounding box
  const bbox = '126.8780,37.5665,126.9040,37.5885';

  const [rawPolys, rawLinks] = await Promise.all([
    fetchVWorldLayer({ apiKey, domain, dataName: 'LT_C_UPISUQ151', bbox, size: 600 }),
    fetchVWorldLayer({ apiKey, domain, dataName: 'LT_L_MOCTLINK', bbox, size: 1000 }),
  ]);

  // Extract outer rings of real urban road polygons
  const roadPolys = [];
  for (const f of rawPolys) {
    const geom = f?.geometry;
    if (!geom) continue;
    if (geom.type === 'Polygon' && Array.isArray(geom.coordinates?.[0])) {
      roadPolys.push(roundCoords(geom.coordinates[0]));
    } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
      for (const poly of geom.coordinates) {
        if (Array.isArray(poly?.[0])) roadPolys.push(roundCoords(poly[0]));
      }
    }
  }

  // Extract real traffic centerlines with lane counts & road names
  const roadLinks = [];
  for (const f of rawLinks) {
    const geom = f?.geometry;
    const props = f?.properties || {};
    if (!geom) continue;
    const lanes = Math.max(1, Math.min(8, Number(props.lanes) || 2));
    const name = String(props.road_name || props.rd_nm || '').trim();
    const lines =
      geom.type === 'LineString'
        ? [geom.coordinates]
        : geom.type === 'MultiLineString'
        ? geom.coordinates
        : [];
    for (const line of lines) {
      if (Array.isArray(line) && line.length >= 2) {
        roadLinks.push({
          name,
          lanes,
          coords: roundCoords(line),
        });
      }
    }
  }

  return jsonResponse({ roadPolys, roadLinks }, 200, 86400);
}
