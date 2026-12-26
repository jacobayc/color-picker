/**
 * Live VWorld Road Network Loader & Compiler (WFS 1.1.0 + 2D Data API 2.0)
 *
 * Queries Ministry of Land (국토교통부 브이월드) layers directly from the user's browser
 * via official VWorld JSONP:
 *   1. Domain & key verification + road polygons via 2D Data API 2.0 (`https://api.vworld.kr/req/data`):
 *        - LT_C_UPISUQ151 : 도시계획시설 도로 폴리곤 (실제 도로 폭 · 골목길 · 가감속 차로 경계)
 *   2. Traffic nodes & links via WFS API 2.0 (`https://api.vworld.kr/req/wfs`, lowercase TYPENAME):
 *        - lt_p_moctnode  : 표준노드링크 교통노드 (실제 교차로 좌표 · 교차로명 · 노드유형)
 *        - lt_l_moctlink  : 표준노드링크 교통링크 (실제 곡선 도로 중심선 · 편도 차로수 · 도로명 · 최고제한속도)
 *        - lt_l_n3a0020000: 도로중심선 (교통링크 미응답 시 보조 레이어)
 *
 * Why direct browser JSONP first:
 *   api.vworld.kr geo-blocks overseas cloud server IPs (such as US serverless lambdas),
 *   whereas Korean client browsers connect directly to api.vworld.kr in ~100ms.
 *
 * Why WFS for MOCTNODE/MOCTLINK:
 *   In VWorld 2.0, LT_P_MOCTNODE / LT_L_MOCTLINK are served by WFS (`/req/wfs`, lowercase
 *   `lt_p_moctnode` / `lt_l_moctlink` with `OUTPUT=text/javascript&FORMAT_OPTIONS=callback:...`),
 *   not by `/req/data` (which serves 158 layers including LT_C_UPISUQ151).
 */
import { W_W, W_H, toLat, toLon, toWorldX, toWorldZ, isInsideAnyBuilding } from './geo-utils.js';

const CACHE_KEY = 'dmc_vworld_roads_cache_v3';
const MERC_HALF = 20037508.34;
let cbCounter = 0;

function getProp(props, ...keys) {
  if (!props) return undefined;
  for (const k of keys) {
    if (props[k] !== undefined && props[k] !== null && props[k] !== '') return props[k];
    const up = k.toUpperCase();
    if (props[up] !== undefined && props[up] !== null && props[up] !== '') return props[up];
    const low = k.toLowerCase();
    if (props[low] !== undefined && props[low] !== null && props[low] !== '') return props[low];
  }
  return undefined;
}

function lonLatToMercator(lon, lat) {
  const x = (lon * MERC_HALF) / 180;
  const y = (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / (Math.PI / 180)) * (MERC_HALF / 180);
  return [x, y];
}

function mercatorToLonLat(mx, my) {
  const lon = (mx / MERC_HALF) * 180;
  const lat = (Math.atan(Math.exp((my / MERC_HALF) * Math.PI)) * 360) / Math.PI - 90;
  return [lon, lat];
}

/**
 * Converts a GeoJSON coordinate pair [x, y] from any of:
 *   - Web Mercator (EPSG:900913 / EPSG:3857) meters
 *   - WGS84 [lon, lat]
 *   - Swapped WFS 1.1.0 WGS84 [lat, lon]
 * into our 3D Sangam world [wx, wz] meters.
 */
function coordToWorldXZ(coord) {
  if (!Array.isArray(coord) || coord.length < 2) return null;
  const rawX = Number(coord[0]);
  const rawY = Number(coord[1]);
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return null;

  let lon;
  let lat;
  if (Math.abs(rawX) > 1000 || Math.abs(rawY) > 1000) {
    [lon, lat] = mercatorToLonLat(rawX, rawY);
  } else if (rawX >= 30 && rawX <= 45 && rawY >= 120 && rawY <= 135) {
    // Swapped [lat, lon] order
    lat = rawX;
    lon = rawY;
  } else {
    lon = rawX;
    lat = rawY;
  }

  const wx = Math.round(toWorldX(lon) * 10) / 10;
  const wz = Math.round(toWorldZ(lat) * 10) / 10;
  if (!Number.isFinite(wx) || !Number.isFinite(wz)) return null;
  return [wx, wz];
}

export function getSangamBboxBounds() {
  const padM = 75;
  const minLon = toLon(-W_W * 0.5 - padM);
  const maxLon = toLon(W_W * 0.5 + padM);
  // +Z is South -> larger Z is smaller latitude
  const minLat = toLat(W_H * 0.5 + padM);
  const maxLat = toLat(-W_H * 0.5 - padM);
  const [minMx, minMy] = lonLatToMercator(minLon, minLat);
  const [maxMx, maxMy] = lonLatToMercator(maxLon, maxLat);
  return {
    wgs84: `${minLon.toFixed(6)},${minLat.toFixed(6)},${maxLon.toFixed(6)},${maxLat.toFixed(6)}`,
    wfs4326: `${minLat.toFixed(6)},${minLon.toFixed(6)},${maxLat.toFixed(6)},${maxLon.toFixed(6)}`,
    mercator: `${minMx.toFixed(1)},${minMy.toFixed(1)},${maxMx.toFixed(1)},${maxMy.toFixed(1)}`,
  };
}

export function getSangamBboxString() {
  return getSangamBboxBounds().wgs84;
}

/**
 * Low-level browser JSONP helper with clean timeout & script cleanup.
 */
function loadJsonpScript(buildUrl, timeoutMs = 8500, tag = 'VWORLD_JSONP') {
  return new Promise((resolve, reject) => {
    const cbName = `__dmcVwCb_${++cbCounter}_${Math.floor(Math.random() * 1e6)}`;
    let settled = false;
    const script = document.createElement('script');
    script.async = true;

    const cleanup = () => {
      clearTimeout(timer);
      try {
        delete window[cbName];
      } catch {
        window[cbName] = undefined;
      }
      if (script.parentNode) script.parentNode.removeChild(script);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`${tag}_TIMEOUT`));
    }, timeoutMs);

    window[cbName] = (payload) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(payload);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`${tag}_NETWORK_ERROR`));
    };

    script.src = buildUrl(cbName);
    document.head.appendChild(script);
  });
}

/**
 * Executes a single VWorld 2D Data API 2.0 GetFeature JSONP request.
 */
function vworldDataJsonpGetFeature({ apiKey, domain, dataName, bbox, page = 1, size = 1000, timeoutMs = 8000 }) {
  return loadJsonpScript(
    (cbName) => {
      const params = new URLSearchParams({
        service: 'data',
        request: 'GetFeature',
        version: '2.0',
        data: dataName,
        key: apiKey,
        format: 'json',
        errorFormat: 'json',
        crs: 'EPSG:4326',
        size: String(Math.min(1000, size)),
        page: String(page),
        geometry: 'true',
        attribute: 'true',
        geomFilter: `BOX(${bbox})`,
        callback: cbName,
      });
      if (domain) params.set('domain', domain);
      return `https://api.vworld.kr/req/data?${params.toString()}`;
    },
    timeoutMs,
    'VWORLD_DATA'
  );
}

/**
 * Executes a single VWorld WFS API 2.0 (WFS 1.1.0) GetFeature JSONP request.
 * Per VWorld WMS/WFS 2.0 docs:
 *   - TYPENAME must be lowercase (e.g. lt_p_moctnode, lt_l_moctlink, lt_l_n3a0020000)
 *   - OUTPUT=text/javascript + FORMAT_OPTIONS=callback:<cbName> returns GeoJSONP
 */
function vworldWfsJsonpGetFeature({
  apiKey,
  domain,
  typeName,
  bbox,
  srsName = 'EPSG:900913',
  maxFeatures = 1000,
  timeoutMs = 8500,
}) {
  return loadJsonpScript(
    (cbName) => {
      const params = new URLSearchParams({
        SERVICE: 'WFS',
        VERSION: '1.1.0',
        REQUEST: 'GetFeature',
        TYPENAME: typeName.toLowerCase(),
        BBOX: bbox,
        SRSNAME: srsName,
        OUTPUT: 'text/javascript',
        FORMAT_OPTIONS: `callback:${cbName}`,
        MAXFEATURES: String(Math.min(1000, maxFeatures)),
        EXCEPTIONS: 'text/xml',
        KEY: apiKey,
      });
      if (domain) params.set('DOMAIN', domain);
      return `https://api.vworld.kr/req/wfs?${params.toString()}`;
    },
    timeoutMs,
    'VWORLD_WFS'
  );
}

async function fetchAllDataJsonpPages({ apiKey, domain, dataName, bbox, maxPages = 2 }) {
  const first = await vworldDataJsonpGetFeature({ apiKey, domain, dataName, bbox, page: 1, size: 1000 });
  const status = first?.response?.status;
  if (status === 'NOT_FOUND') return [];
  if (status !== 'OK') {
    const code = first?.response?.error?.code || status || 'ERROR';
    const text = first?.response?.error?.text || 'VWorld 응답 오류';
    const err = new Error(`${code}: ${text}`);
    err.code = code;
    throw err;
  }
  const features = [...(first?.response?.result?.featureCollection?.features || [])];
  const totalPages = Math.min(maxPages, Number(first?.response?.page?.total) || 1);
  if (totalPages > 1) {
    const restPromises = [];
    for (let p = 2; p <= totalPages; p++) {
      restPromises.push(vworldDataJsonpGetFeature({ apiKey, domain, dataName, bbox, page: p, size: 1000 }));
    }
    const rest = await Promise.allSettled(restPromises);
    for (const r of rest) {
      if (r.status === 'fulfilled' && r.value?.response?.status === 'OK') {
        const f2 = r.value?.response?.result?.featureCollection?.features;
        if (Array.isArray(f2)) features.push(...f2);
      }
    }
  }
  return features;
}

/**
 * Fetches features from VWorld WFS 1.1.0 via JSONP, automatically trying
 * EPSG:900913 (VWorld's canonical example CRS), EPSG:3857 with CRS suffix,
 * and EPSG:4326 (ymin,xmin,ymax,xmax exception order) if needed.
 */
async function fetchWfsFeaturesWithFallback({ apiKey, domain, typeName, bounds, maxFeatures = 1000 }) {
  const attempts = [
    { srsName: 'EPSG:900913', bbox: bounds.mercator, timeoutMs: 8500 },
    { srsName: 'EPSG:3857', bbox: `${bounds.mercator},EPSG:3857`, timeoutMs: 7000 },
    { srsName: 'EPSG:4326', bbox: `${bounds.wfs4326},EPSG:4326`, timeoutMs: 7000 },
  ];

  let lastErr = '';
  for (const att of attempts) {
    try {
      const payload = await vworldWfsJsonpGetFeature({
        apiKey,
        domain,
        typeName,
        bbox: att.bbox,
        srsName: att.srsName,
        maxFeatures,
        timeoutMs: att.timeoutMs,
      });
      if (Array.isArray(payload?.features) && payload.features.length > 0) {
        return { features: payload.features, srsUsed: att.srsName };
      }
      if (Array.isArray(payload?.features)) {
        // Valid empty GeoJSON response -> try next BBOX/SRS convention once in case of axis mismatch
        lastErr = 'EMPTY_FEATURES';
        continue;
      }
      lastErr = 'INVALID_WFS_PAYLOAD';
    } catch (err) {
      lastErr = String(err?.message || err);
      if (lastErr.includes('NETWORK_ERROR')) break;
    }
  }
  return { features: [], error: lastErr };
}

function buildDomainCandidates(envDomain, loc) {
  const out = [];
  const add = (v) => {
    if (v === undefined || v === null) return;
    const s = String(v).trim();
    if (!out.includes(s)) out.push(s);
  };

  if (envDomain) {
    const clean = envDomain.trim();
    const noSlash = clean.replace(/\/+$/, '');
    const bare = noSlash.replace(/^https?:\/\//i, '');
    const bareHost = bare.split('/')[0];
    add(clean);
    add(noSlash);
    add(`${noSlash}/`);
    if (!/^https?:\/\//i.test(clean)) {
      add(`https://${bare}`);
      add(`https://${bare}/`);
      add(`http://${bare}`);
    }
    add(bare);
    if (bareHost && bareHost !== bare) {
      add(`https://${bareHost}`);
      add(`https://${bareHost}/`);
      add(bareHost);
    }
  }

  const origin = loc?.origin || '';
  const host = loc?.host || '';
  const hostname = loc?.hostname || '';
  const cleanHref = (loc?.href || '').split('?')[0].split('#')[0];

  if (origin) {
    add(origin);
    add(`${origin}/`);
    add(`${origin}/DMC`);
    add(`${origin}/DMC/`);
    add(`${origin}/DMC/index.html`);
  }
  if (host) {
    add(host);
    add(`${host}/`);
    add(`${host}/DMC`);
    add(`${host}/DMC/`);
    add(`http://${host}`);
    add(`http://${host}/`);
  }
  if (hostname) {
    add(hostname);
    add(`http://${hostname}`);
  }
  if (cleanHref) add(cleanHref);
  add(''); // Also allow empty domain parameter as final candidate

  return out;
}

function polylineLength(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return len;
}

function resamplePolyline(pts, count) {
  if (pts.length <= 1 || count <= 1) return pts.map((p) => [p[0], p[1]]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  if (total < 1e-4) return [[pts[0][0], pts[0][1]], [pts[pts.length - 1][0], pts[pts.length - 1][1]]];

  const out = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / (count - 1)) * total;
    while (seg < cum.length - 2 && cum[seg + 1] < target) seg++;
    const segLen = cum[seg + 1] - cum[seg] || 1;
    const t = Math.max(0, Math.min(1, (target - cum[seg]) / segLen));
    out.push([
      pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * t,
      pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * t,
    ]);
  }
  return out;
}

function classifySangamAxis(pts) {
  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  // Sangam DMC grid: NW<->SE boulevards (성암로, 월드컵북로, 수색로) align with ~(0.78, 0.625)
  // Cross streets (가양대로, 상암산로, 매봉산로, 증산로) align with ~(0.625, -0.78)
  const dotNwse = Math.abs(ux * 0.78 + uz * 0.625);
  const dotSwne = Math.abs(ux * 0.625 - uz * 0.78);
  return dotNwse >= dotSwne ? 'nwse' : 'swne';
}

function detectBusLane(roadName, totalLanes) {
  if (!roadName || totalLanes < 6) return { busLane: false, busLaneType: 'none' };
  if (roadName.includes('수색로') || roadName.includes('양화로')) {
    return { busLane: true, busLaneType: 'median' };
  }
  if (roadName.includes('성암로') || roadName.includes('월드컵북로')) {
    return { busLane: true, busLaneType: 'curb' };
  }
  return { busLane: false, busLaneType: 'none' };
}

function normalizeKoreanArterialMeta(roadName, totalLanes, rawSpeed) {
  let lanes = Math.max(2, Math.min(8, totalLanes));
  let speed = rawSpeed >= 20 && rawSpeed <= 90 ? rawSpeed : lanes >= 6 ? 60 : lanes >= 4 ? 50 : 30;
  const nm = roadName || '';

  if (nm.includes('수색로')) {
    lanes = Math.max(lanes, 8);
    speed = Math.max(speed, 60);
  } else if (nm.includes('가양대로') || nm.includes('증산로') || nm.includes('월드컵북로')) {
    lanes = Math.max(lanes, 6);
    speed = Math.max(speed, 60);
  } else if (nm.includes('성암로')) {
    lanes = Math.max(lanes, 6);
    speed = Math.max(speed, 50);
  } else if (nm.includes('상암산로') || nm.includes('매봉산로') || nm.includes('월드컵로')) {
    lanes = Math.max(lanes, 4);
    speed = Math.max(speed, 50);
  } else if (lanes >= 4 && speed < 40) {
    speed = 50;
  }

  // Ensure even lane count for two-way Korean roads
  if (lanes > 2 && lanes % 2 === 1) lanes = Math.min(8, lanes + 1);
  return { lanes, speed };
}

function isNamedSangamArterial(roadName) {
  if (!roadName) return false;
  return (
    roadName.includes('성암로') ||
    roadName.includes('월드컵북로') ||
    roadName.includes('수색로') ||
    roadName.includes('상암산로') ||
    roadName.includes('매봉산로') ||
    roadName.includes('가양대로') ||
    roadName.includes('증산로') ||
    roadName.includes('월드컵로') ||
    roadName.includes('모래내로')
  );
}

/**
 * Discovers closed drivable cycles + long arterial round-trip patrols on the VWorld graph
 * so Seoul buses, orange taxis, and sedans always populate live VWorld roads.
 */
function discoverDrivableLoops(nodes, edges) {
  const adj = new Map();
  for (const id of Object.keys(nodes)) adj.set(id, []);

  for (const e of edges) {
    if (e.lanes < 4 || e.oneWay) continue;
    const a = nodes[e.from];
    const b = nodes[e.to];
    if (!a || !b) continue;
    if (Math.abs(a.x) > W_W * 0.48 || Math.abs(a.z) > W_H * 0.48) continue;
    if (Math.abs(b.x) > W_W * 0.48 || Math.abs(b.z) > W_H * 0.48) continue;
    const mid = e.pts[Math.floor(e.pts.length * 0.5)];
    if (isInsideAnyBuilding(mid[0], mid[1], 0.35)) continue;

    adj.get(e.from)?.push({ to: e.to, edge: e });
    adj.get(e.to)?.push({ to: e.from, edge: e });
  }

  const candidates = Object.entries(nodes)
    .filter(([id, n]) => (adj.get(id)?.length || 0) >= 2 && Math.hypot(n.x - 80, n.z - 60) < 760)
    .sort((a, b) => Math.hypot(a[1].x - 80, a[1].z - 60) - Math.hypot(b[1].x - 80, b[1].z - 60))
    .map(([id]) => id);

  const loops = [];
  const usedSignatures = new Set();

  for (const startId of candidates) {
    if (loops.length >= 5) break;
    const queue = [];
    for (const first of adj.get(startId) || []) {
      queue.push({ cur: first.to, prev: startId, path: [startId, first.to] });
    }
    let visits = 0;
    while (queue.length > 0 && visits < 520 && loops.length < 5) {
      visits++;
      const item = queue.shift();
      if (item.path.length > 18) continue;
      for (const nxt of adj.get(item.cur) || []) {
        if (nxt.to === item.prev) continue;
        if (nxt.to === startId && item.path.length >= 4) {
          const sig = [...item.path].sort().join('|');
          if (!usedSignatures.has(sig)) {
            usedSignatures.add(sig);
            loops.push({
              id: `vworld_loop_${loops.length}`,
              name: `VWorld 실시간 순환 ${loops.length + 1}`,
              nodes: item.path,
            });
          }
          break;
        }
        if (!item.path.includes(nxt.to)) {
          queue.push({ cur: nxt.to, prev: item.cur, path: [...item.path, nxt.to] });
        }
      }
    }
  }

  // Fallback: synthesize clean back-and-forth arterial chains so buses/taxis always run even if cycles are scarce
  if (loops.length < 4) {
    const startOrder = Object.entries(nodes)
      .filter(([id]) => (adj.get(id)?.length || 0) >= 1)
      .sort((a, b) => Math.hypot(a[1].x - 60, a[1].z - 40) - Math.hypot(b[1].x - 60, b[1].z - 40))
      .map(([id]) => id);

    for (const startId of startOrder) {
      if (loops.length >= 4) break;
      const chain = [startId];
      let prev = null;
      let cur = startId;
      for (let step = 0; step < 7; step++) {
        const nbrs = (adj.get(cur) || []).filter((x) => x.to !== prev && !chain.includes(x.to));
        if (!nbrs.length) break;
        nbrs.sort((a, b) => b.edge.lanes - a.edge.lanes);
        prev = cur;
        cur = nbrs[0].to;
        chain.push(cur);
      }
      if (chain.length >= 3) {
        const sig = [...chain].sort().join('|');
        if (!usedSignatures.has(sig)) {
          usedSignatures.add(sig);
          const roundTrip = [...chain, ...chain.slice(1, -1).reverse()];
          loops.push({
            id: `vworld_patrol_${loops.length}`,
            name: `VWorld 간선 순환 ${loops.length + 1}`,
            nodes: roundTrip,
          });
        }
      }
    }
  }
  return loops;
}

/**
 * Compiles raw VWorld GeoJSON features (lt_p_moctnode, lt_l_moctlink / lt_l_n3a0020000)
 * in either WGS84 (EPSG:4326) or Web Mercator (EPSG:900913 / EPSG:3857)
 * into our 3D engine's unified Korean Sangam road network schema:
 *   { source: 'vworld', nodes, edges, aiRoutes, roadPolys, stats }
 */
export function compileVWorldRoadNetwork({ nodeFeatures = [], linkFeatures = [], polyFeatures = [] }) {
  const nodes = {};
  const boundX = W_W * 0.53;
  const boundZ = W_H * 0.53;

  // 1. Ingest lt_p_moctnode official intersection nodes
  for (const f of nodeFeatures) {
    const geom = f?.geometry;
    const props = f?.properties || {};
    if (!geom) continue;
    const coord =
      geom.type === 'Point'
        ? geom.coordinates
        : geom.type === 'MultiPoint'
        ? geom.coordinates?.[0]
        : null;
    const xz = coordToWorldXZ(coord);
    if (!xz) continue;
    const [x, z] = xz;
    if (Math.abs(x) > boundX + 140 || Math.abs(z) > boundZ + 140) continue;

    const nodeId = String(getProp(props, 'node_id', 'id') || `VN_${Object.keys(nodes).length}`);
    const rawName = String(getProp(props, 'node_name', 'name') || '').trim();
    const nodeType = String(getProp(props, 'node_type') || '101');
    nodes[nodeId] = {
      x,
      z,
      name: rawName && rawName !== '-' && rawName !== 'null' ? rawName : '',
      nodeType,
      signal: false,
    };
  }

  let synthSeq = 0;
  const findOrCreateEndpointNode = (nodeId, pt, snapRadius = 11.0) => {
    if (nodeId && nodes[nodeId]) return nodeId;
    let bestId = null;
    let bestD = snapRadius;
    for (const [id, n] of Object.entries(nodes)) {
      const d = Math.hypot(n.x - pt[0], n.z - pt[1]);
      if (d < bestD) {
        bestD = d;
        bestId = id;
      }
    }
    if (bestId) return bestId;
    const newId = nodeId || `VNS_${++synthSeq}`;
    nodes[newId] = {
      x: Math.round(pt[0] * 10) / 10,
      z: Math.round(pt[1] * 10) / 10,
      name: '',
      nodeType: '101',
      signal: false,
    };
    return newId;
  };

  // 2. Ingest directed lt_l_moctlink (or undirected lt_l_n3a0020000 도로중심선) features
  let rawLinks = [];
  for (const f of linkFeatures) {
    const geom = f?.geometry;
    const props = f?.properties || {};
    if (!geom) continue;

    // Exclude underground tunnels ('004') & underpasses ('002') and elevated highways ('101','102')
    const roadType = String(getProp(props, 'road_type') || '000');
    if (roadType === '002' || roadType === '004') continue;
    const roadRank = String(getProp(props, 'road_rank') || '104');
    if (roadRank === '101' || roadRank === '102') continue;

    const lines =
      geom.type === 'LineString'
        ? [geom.coordinates]
        : geom.type === 'MultiLineString'
        ? geom.coordinates
        : [];
    if (!lines.length) continue;

    const worldPts = [];
    for (const line of lines) {
      if (!Array.isArray(line)) continue;
      for (const c of line) {
        const xz = coordToWorldXZ(c);
        if (!xz) continue;
        if (
          !worldPts.length ||
          Math.hypot(xz[0] - worldPts[worldPts.length - 1][0], xz[1] - worldPts[worldPts.length - 1][1]) >= 1.2
        ) {
          worldPts.push(xz);
        }
      }
    }
    if (worldPts.length < 2) continue;
    const len = polylineLength(worldPts);
    if (len < 4.5) continue;

    const anyInside = worldPts.some((p) => Math.abs(p[0]) <= boundX && Math.abs(p[1]) <= boundZ);
    if (!anyInside) continue;

    const fNodeRaw = String(getProp(props, 'f_node', 'f_node_id', 'st_node') || '').trim();
    const tNodeRaw = String(getProp(props, 't_node', 't_node_id', 'ed_node') || '').trim();
    const fromId = findOrCreateEndpointNode(fNodeRaw, worldPts[0], 11.0);
    const toId = findOrCreateEndpointNode(tNodeRaw, worldPts[worldPts.length - 1], 11.0);
    if (fromId === toId) continue;

    const isMoct = Boolean(fNodeRaw || tNodeRaw || getProp(props, 'lanes', 'link_id'));
    const rawLanes = Number(getProp(props, 'lanes', 'lane_co'));
    const rawWidth = Number(getProp(props, 'road_bt', 'width'));
    const dirLanes =
      rawLanes >= 1
        ? Math.max(1, Math.min(6, Math.round(rawLanes)))
        : rawWidth >= 4
        ? Math.max(1, Math.min(4, Math.round(rawWidth / 6.5)))
        : 2;

    const rawRoadName = String(getProp(props, 'road_name', 'rd_nm', 'rn', 'kor_rn', 'nam') || '').trim();
    const roadName = rawRoadName && rawRoadName !== '-' && rawRoadName !== 'null' ? rawRoadName : '상암 DMC 도로';
    const rawSpd = Number(getProp(props, 'max_spd'));
    const speed = rawSpd >= 20 && rawSpd <= 90 ? rawSpd : dirLanes >= 3 ? 60 : dirLanes === 2 ? 50 : 30;
    const connect = String(getProp(props, 'connect') || '000');

    // Drop tiny turning-pocket ramps ('101'..'107' connect codes) that visually slash diagonally across arterials
    if (connect !== '000' && len < 65) continue;

    rawLinks.push({
      from: fromId,
      to: toId,
      lanes: dirLanes,
      rawWidth: Number.isFinite(rawWidth) && rawWidth > 3 ? rawWidth : 0,
      isMoct,
      name: roadName,
      speed,
      connect,
      pts: worldPts,
      len,
    });
  }

  // 2b. Simplify intermediate collinear degree-2 splitter nodes on directed MOCT links
  //     (fixes A->M->B vs B->A mismatches caused by mid-block crosswalk/bus-bay nodes!)
  for (let pass = 0; pass < 3; pass++) {
    const inMap = new Map();
    const outMap = new Map();
    for (let i = 0; i < rawLinks.length; i++) {
      const lk = rawLinks[i];
      if (!outMap.has(lk.from)) outMap.set(lk.from, []);
      if (!inMap.has(lk.to)) inMap.set(lk.to, []);
      outMap.get(lk.from).push(i);
      inMap.get(lk.to).push(i);
    }

    const removed = new Set();
    let mergedAny = false;
    for (const [midId, ins] of inMap.entries()) {
      const outs = outMap.get(midId) || [];
      if (ins.length !== 1 || outs.length !== 1) continue;
      const iIn = ins[0];
      const iOut = outs[0];
      if (iIn === iOut || removed.has(iIn) || removed.has(iOut)) continue;
      const a = rawLinks[iIn];
      const b = rawLinks[iOut];
      if (a.from === b.to) continue;
      if (a.name !== b.name && a.name !== '상암 DMC 도로' && b.name !== '상암 DMC 도로') continue;

      const pa0 = a.pts[Math.max(0, a.pts.length - 2)];
      const pa1 = a.pts[a.pts.length - 1];
      const pb0 = b.pts[0];
      const pb1 = b.pts[Math.min(1, b.pts.length - 1)];
      const dA = Math.hypot(pa1[0] - pa0[0], pa1[1] - pa0[1]) || 1;
      const dB = Math.hypot(pb1[0] - pb0[0], pb1[1] - pb0[1]) || 1;
      const dot = ((pa1[0] - pa0[0]) / dA) * ((pb1[0] - pb0[0]) / dB) + ((pa1[1] - pa0[1]) / dA) * ((pb1[1] - pb0[1]) / dB);
      if (dot < 0.72) continue;

      const joinedPts = [...a.pts, ...b.pts.slice(1)];
      a.to = b.to;
      a.pts = joinedPts;
      a.len = polylineLength(joinedPts);
      a.lanes = Math.max(a.lanes, b.lanes);
      a.speed = Math.max(a.speed, b.speed);
      if (a.name === '상암 DMC 도로') a.name = b.name;
      removed.add(iOut);
      mergedAny = true;
    }
    if (!mergedAny) break;
    rawLinks = rawLinks.filter((_, idx) => !removed.has(idx));
  }

  // Helper to build a clean unified two-way Korean avenue from two opposite carriageways
  const makeMergedTwoWayEdge = (lkA, lkB, uId, vId, resA, resBRev, avgSep, maxSep) => {
    const midPts = resA.map((p, i) => [
      Math.round(((p[0] + resBRev[i][0]) * 0.5) * 10) / 10,
      Math.round(((p[1] + resBRev[i][1]) * 0.5) * 10) / 10,
    ]);
    midPts[0] = [nodes[uId].x, nodes[uId].z];
    midPts[midPts.length - 1] = [nodes[vId].x, nodes[vId].z];

    const name = lkA.name !== '상암 DMC 도로' ? lkA.name : lkB.name;
    const rawSum = lkA.lanes + lkB.lanes;
    const { lanes: totalLanes, speed } = normalizeKoreanArterialMeta(name, rawSum, Math.max(lkA.speed, lkB.speed));
    const { busLane, busLaneType } = detectBusLane(name, totalLanes);
    // Width covers full dual-carriageway footprint so ZERO blurry terrain gap shows between lanes!
    const laneSpanW = totalLanes * 3.35 + 1.8;
    const sepSpanW = avgSep + Math.max(lkA.lanes, lkB.lanes) * 3.2;
    const width = Math.round(Math.max(laneSpanW, Math.min(30.0, Math.max(sepSpanW, laneSpanW + maxSep * 0.25))) * 10) / 10;

    return {
      from: uId,
      to: vId,
      name,
      width,
      lanes: totalLanes,
      busLane,
      busLaneType,
      speed,
      oneWay: false,
      axis: classifySangamAxis(midPts),
      pts: midPts,
    };
  };

  // 3a. Stage 1 — Exact endpoint pairing (u -> v and v -> u)
  const byPair = new Map();
  for (const lk of rawLinks) {
    const key = lk.from < lk.to ? `${lk.from}|${lk.to}` : `${lk.to}|${lk.from}`;
    if (!byPair.has(key)) {
      byPair.set(key, {
        u: lk.from < lk.to ? lk.from : lk.to,
        v: lk.from < lk.to ? lk.to : lk.from,
        uv: [],
        vu: [],
      });
    }
    const bucket = byPair.get(key);
    if (lk.from === bucket.u) bucket.uv.push(lk);
    else bucket.vu.push(lk);
  }

  const edges = [];
  const unpaired = [];

  for (const bucket of byPair.values()) {
    const { u, v, uv, vu } = bucket;
    if (uv.length > 0 && vu.length > 0) {
      uv.sort((a, b) => (a.connect === '000' ? -1 : 1) - (b.connect === '000' ? -1 : 1) || b.lanes - a.lanes);
      vu.sort((a, b) => (a.connect === '000' ? -1 : 1) - (b.connect === '000' ? -1 : 1) || b.lanes - a.lanes);
      const primaryUV = uv[0];
      const primaryVU = vu[0];

      const avgLen = (primaryUV.len + primaryVU.len) * 0.5;
      const sampleCnt = Math.max(3, Math.min(24, Math.ceil(avgLen / 16) + 1));
      const resUV = resamplePolyline(primaryUV.pts, sampleCnt);
      const resVU = resamplePolyline([...primaryVU.pts].reverse(), sampleCnt);

      let maxSep = 0;
      let sumSep = 0;
      for (let i = 0; i < sampleCnt; i++) {
        const d = Math.hypot(resUV[i][0] - resVU[i][0], resUV[i][1] - resVU[i][1]);
        sumSep += d;
        if (d > maxSep) maxSep = d;
      }
      const avgSep = sumSep / sampleCnt;

      if (maxSep <= 38.0) {
        edges.push(makeMergedTwoWayEdge(primaryUV, primaryVU, u, v, resUV, resVU, avgSep, maxSep));
        continue;
      }
    }
    for (const lk of [...uv, ...vu]) unpaired.push(lk);
  }

  // 3b. Stage 2 — Geometric opposite-carriageway pairing for split-node MOCT boulevards!
  //     Handles BOTH symmetric pairs (A <-> B) AND asymmetric split-node corridors where one side
  //     is split at T-junctions (A1 + A2) while the opposite side is one continuous link (B),
  //     preserving all cross-street intersection nodes and preventing duplicate parallel avenues!
  const linkHeading = (lk) => {
    const a = lk.pts[0];
    const b = lk.pts[lk.pts.length - 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const L = Math.hypot(dx, dz) || 1;
    return [dx / L, dz / L];
  };

  const projectPointToPolyline = (px, pz, pts) => {
    let bestD2 = Infinity;
    let bestX = pts[0][0];
    let bestZ = pts[0][1];
    let bestUx = 1;
    let bestUz = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0];
      const az = pts[i][1];
      const bx = pts[i + 1][0];
      const bz = pts[i + 1][1];
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
      const qx = ax + dx * t;
      const qz = az + dz * t;
      const d2 = (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestX = qx;
        bestZ = qz;
        const L = Math.sqrt(l2) || 1;
        bestUx = dx / L;
        bestUz = dz / L;
      }
    }
    return { dist: Math.sqrt(bestD2), qx: bestX, qz: bestZ, ux: bestUx, uz: bestUz };
  };

  const evalPolylineCoverage = (srcPts, dstPts, maxDist, oppositeOnly) => {
    const samples = resamplePolyline(srcPts, 7);
    let hits = 0;
    let sumDist = 0;
    let maxFound = 0;
    for (let k = 1; k <= 5; k++) {
      const pPrev = samples[k - 1];
      const pCur = samples[k];
      const pNext = samples[k + 1];
      const tdx = pNext[0] - pPrev[0];
      const tdz = pNext[1] - pPrev[1];
      const tL = Math.hypot(tdx, tdz) || 1;
      const tux = tdx / tL;
      const tuz = tdz / tL;

      const proj = projectPointToPolyline(pCur[0], pCur[1], dstPts);
      const dot = tux * proj.ux + tuz * proj.uz;
      const dirOk = oppositeOnly ? dot < -0.74 : Math.abs(dot) > 0.76;
      if (dirOk && proj.dist <= maxDist) {
        hits++;
        sumDist += proj.dist;
        if (proj.dist > maxFound) maxFound = proj.dist;
      }
    }
    return { hits, avgDist: hits > 0 ? sumDist / hits : Infinity, maxDist: maxFound };
  };

  // Pre-compute degree of each endpoint node across ALL links so we prefer keeping junction-connected carriageways
  const nodeDegreeAll = new Map();
  for (const lk of rawLinks) {
    nodeDegreeAll.set(lk.from, (nodeDegreeAll.get(lk.from) || 0) + 1);
    nodeDegreeAll.set(lk.to, (nodeDegreeAll.get(lk.to) || 0) + 1);
  }

  const usedUnpaired = new Set();
  const absorbedByOpposite = new Set();
  const unpairedRes = unpaired.map((lk) => {
    const [ux, uz] = linkHeading(lk);
    const res = resamplePolyline(lk.pts, 7);
    const mid = res[3];
    const juncScore = (nodeDegreeAll.get(lk.from) || 0) + (nodeDegreeAll.get(lk.to) || 0);
    return { lk, ux, uz, res, mid, juncScore };
  });

  // Pass 2A: Symmetric 1-to-1 opposite-carriageway pairing
  for (let i = 0; i < unpairedRes.length; i++) {
    if (usedUnpaired.has(i)) continue;
    const A = unpairedRes[i];
    if (!A.lk.isMoct) continue;

    let bestJ = -1;
    let bestScore = Infinity;
    let bestStats = null;

    for (let j = i + 1; j < unpairedRes.length; j++) {
      if (usedUnpaired.has(j)) continue;
      const B = unpairedRes[j];
      if (!B.lk.isMoct) continue;

      const dot = A.ux * B.ux + A.uz * B.uz;
      if (dot > -0.76) continue;
      if (A.lk.name !== B.lk.name && A.lk.name !== '상암 DMC 도로' && B.lk.name !== '상암 DMC 도로') continue;

      const midDist = Math.hypot(A.mid[0] - B.mid[0], A.mid[1] - B.mid[1]);
      if (midDist > Math.max(A.lk.len, B.lk.len) * 0.45 + 34) continue;

      const revB = [...B.res].reverse();
      let sumLat = 0;
      let maxLat = 0;
      let sumDist = 0;
      for (let k = 0; k < 7; k++) {
        const dx = revB[k][0] - A.res[k][0];
        const dz = revB[k][1] - A.res[k][1];
        const lat = Math.abs(-dx * A.uz + dz * A.ux);
        const dist = Math.hypot(dx, dz);
        sumLat += lat;
        sumDist += dist;
        if (lat > maxLat) maxLat = lat;
      }
      const avgLat = sumLat / 7;
      const avgDist = sumDist / 7;
      if (avgLat > 26.0 || maxLat > 34.0) continue;
      const endA0B1 = Math.hypot(A.res[0][0] - revB[0][0], A.res[0][1] - revB[0][1]);
      const endA1B0 = Math.hypot(A.res[6][0] - revB[6][0], A.res[6][1] - revB[6][1]);
      if (Math.max(endA0B1, endA1B0) > Math.max(52, Math.min(A.lk.len, B.lk.len) * 0.55)) continue;

      const score = avgLat * 1.6 + avgDist * 0.35 + (A.lk.name === B.lk.name ? 0 : 8);
      if (score < bestScore) {
        bestScore = score;
        bestJ = j;
        bestStats = { avgLat, maxLat };
      }
    }

    if (bestJ >= 0) {
      usedUnpaired.add(i);
      usedUnpaired.add(bestJ);
      const B = unpairedRes[bestJ];
      const avgLen = (A.lk.len + B.lk.len) * 0.5;
      const sampleCnt = Math.max(4, Math.min(24, Math.ceil(avgLen / 16) + 1));
      const resA = resamplePolyline(A.lk.pts, sampleCnt);
      const resBRev = resamplePolyline([...B.lk.pts].reverse(), sampleCnt);

      // Prefer snapping endpoints to the higher-degree intersection nodes so cross-streets remain connected!
      const prefA = A.juncScore >= B.juncScore;
      const startPt = prefA ? [nodes[A.lk.from].x, nodes[A.lk.from].z] : [nodes[B.lk.to].x, nodes[B.lk.to].z];
      const endPt = prefA ? [nodes[A.lk.to].x, nodes[A.lk.to].z] : [nodes[B.lk.from].x, nodes[B.lk.from].z];
      const uId = prefA ? A.lk.from : B.lk.to;
      const vId = prefA ? A.lk.to : B.lk.from;
      const startMid = [(resA[0][0] + resBRev[0][0]) * 0.5, (resA[0][1] + resBRev[0][1]) * 0.5];
      const endMid = [
        (resA[sampleCnt - 1][0] + resBRev[sampleCnt - 1][0]) * 0.5,
        (resA[sampleCnt - 1][1] + resBRev[sampleCnt - 1][1]) * 0.5,
      ];
      // Keep original junction node IDs if close to centerline, otherwise find/create centered node
      const finalU = Math.hypot(startPt[0] - startMid[0], startPt[1] - startMid[1]) <= 22 ? uId : findOrCreateEndpointNode('', startMid, 20.0);
      const finalV = Math.hypot(endPt[0] - endMid[0], endPt[1] - endMid[1]) <= 22 ? vId : findOrCreateEndpointNode('', endMid, 20.0);
      if (finalU !== finalV) {
        edges.push(makeMergedTwoWayEdge(A.lk, B.lk, finalU, finalV, resA, resBRev, bestStats.avgLat, bestStats.maxLat));
      }
    }
  }

  // Pass 2B: Asymmetric split-node pairing (e.g. junction-split segments A1+A2 paired against 1 long opposite link B!)
  //          Projects each shorter junction-connected link halfway onto its long opposite partner and marks B absorbed.
  const remainingIdx = [];
  for (let i = 0; i < unpairedRes.length; i++) {
    if (!usedUnpaired.has(i)) remainingIdx.push(i);
  }
  // Process shorter junction-connected links first so they project cleanly onto longer opposite partners
  remainingIdx.sort((a, b) => unpairedRes[b].juncScore - unpairedRes[a].juncScore || unpairedRes[a].lk.len - unpairedRes[b].lk.len);

  for (const i of remainingIdx) {
    if (usedUnpaired.has(i) || absorbedByOpposite.has(i)) continue;
    const A = unpairedRes[i];
    if (!A.lk.isMoct) continue;

    let bestPartner = -1;
    let bestAvg = Infinity;
    let bestMax = 0;

    for (const j of remainingIdx) {
      if (j === i || usedUnpaired.has(j)) continue;
      const B = unpairedRes[j];
      if (!B.lk.isMoct) continue;
      if (A.lk.name !== B.lk.name && A.lk.name !== '상암 DMC 도로' && B.lk.name !== '상암 DMC 도로') continue;
      if (B.lk.len < A.lk.len * 0.85) continue;

      const cov = evalPolylineCoverage(A.lk.pts, B.lk.pts, 28.0, true);
      if (cov.hits >= 4 && cov.avgDist < bestAvg) {
        bestAvg = cov.avgDist;
        bestMax = cov.maxDist;
        bestPartner = j;
      }
    }

    if (bestPartner >= 0) {
      const B = unpairedRes[bestPartner];
      usedUnpaired.add(i);
      absorbedByOpposite.add(bestPartner);

      const sampleCnt = Math.max(4, Math.min(24, Math.ceil(A.lk.len / 16) + 1));
      const resA = resamplePolyline(A.lk.pts, sampleCnt);
      const resBProj = resA.map((p) => {
        const proj = projectPointToPolyline(p[0], p[1], B.lk.pts);
        return [proj.qx, proj.qz];
      });
      if (A.lk.from !== A.lk.to) {
        edges.push(makeMergedTwoWayEdge(A.lk, B.lk, A.lk.from, A.lk.to, resA, resBProj, bestAvg, bestMax));
      }
    }
  }

  // 3c. Stage 3 — Handle remaining unpaired links cleanly (true polyline-overlap culling + orphan arterial promotion)
  const isCoveredByExistingEdge = (lk, candWidth) => {
    for (const e of edges) {
      const maxLat = Math.max(24.0, (e.width + candWidth) * 0.54);
      const cov = evalPolylineCoverage(lk.pts, e.pts, maxLat, false);
      if (cov.hits >= 4) return true;
    }
    return false;
  };

  // Sort remaining orphans longest-first so a wide arterial suppresses shorter parallel slivers next to it
  const orphanOrder = [];
  for (let i = 0; i < unpairedRes.length; i++) {
    if (!usedUnpaired.has(i) && !absorbedByOpposite.has(i)) orphanOrder.push(i);
  }
  orphanOrder.sort((a, b) => unpairedRes[b].lk.len - unpairedRes[a].lk.len);

  for (const i of orphanOrder) {
    const lk = unpairedRes[i].lk;
    const promoteTwoWay = !lk.isMoct || isNamedSangamArterial(lk.name) || lk.lanes >= 2;
    const baseLanes = promoteTwoWay ? Math.max(2, lk.lanes * 2) : lk.lanes;
    const { lanes: totalLanes, speed } = promoteTwoWay
      ? normalizeKoreanArterialMeta(lk.name, baseLanes, lk.speed)
      : { lanes: lk.lanes, speed: lk.speed };
    const { busLane, busLaneType } = promoteTwoWay
      ? detectBusLane(lk.name, totalLanes)
      : { busLane: false, busLaneType: 'none' };
    const width = lk.rawWidth
      ? Math.max(7.2, Math.min(28.0, lk.rawWidth))
      : Math.max(7.2, totalLanes * 3.35 + 1.6);

    if (isCoveredByExistingEdge(lk, width)) continue;

    const pts = [...lk.pts];
    pts[0] = [nodes[lk.from].x, nodes[lk.from].z];
    pts[pts.length - 1] = [nodes[lk.to].x, nodes[lk.to].z];

    edges.push({
      from: lk.from,
      to: lk.to,
      name: lk.name,
      width: Math.round(width * 10) / 10,
      lanes: totalLanes,
      busLane,
      busLaneType,
      speed,
      oneWay: !promoteTwoWay,
      axis: classifySangamAxis(pts),
      pts,
    });
  }

  // 3d. Final parallel duplicate edge guard: if any shorter edge is still >75% overlapped by a wider parallel edge, drop it!
  const finalEdges = [];
  edges.sort((a, b) => b.lanes - a.lanes || polylineLength(b.pts) - polylineLength(a.pts));
  for (const e of edges) {
    let dup = false;
    for (const kept of finalEdges) {
      const maxLat = Math.max(20.0, (kept.width + e.width) * 0.48);
      const cov = evalPolylineCoverage(e.pts, kept.pts, maxLat, false);
      if (cov.hits >= 4) {
        dup = true;
        break;
      }
    }
    if (!dup) finalEdges.push(e);
  }
  edges.length = 0;
  for (const e of finalEdges) edges.push(e);

  // 4. Prune isolated nodes & enrich intersection names + Korean 4-lens traffic signal placement
  const incMap = new Map();
  for (const e of edges) {
    if (!incMap.has(e.from)) incMap.set(e.from, []);
    if (!incMap.has(e.to)) incMap.set(e.to, []);
    incMap.get(e.from).push(e);
    incMap.get(e.to).push(e);
  }

  const activeNodes = {};
  const sigCandidates = [];
  for (const [id, inc] of incMap.entries()) {
    const n = nodes[id];
    if (!n) continue;
    if (!n.name) {
      const roadNames = [...new Set(inc.map((e) => e.name).filter((nm) => nm && nm !== '상암 DMC 도로'))];
      n.name =
        roadNames.length >= 2
          ? `${roadNames[0]}·${roadNames[1]} 교차로`
          : roadNames.length === 1
          ? `${roadNames[0]} 교차로`
          : '상암 DMC 교차로';
    }
    activeNodes[id] = n;

    const majorArms = inc.filter((e) => e.lanes >= 4).length;
    const hasCrossAxes = inc.some((e) => e.axis === 'nwse') && inc.some((e) => e.axis === 'swne');
    if (
      inc.length >= 3 &&
      majorArms >= 1 &&
      (hasCrossAxes || majorArms >= 2) &&
      Math.abs(n.x) <= W_W * 0.47 &&
      Math.abs(n.z) <= W_H * 0.47
    ) {
      const score =
        inc.reduce((s, e) => s + e.lanes, 0) +
        (hasCrossAxes ? 6 : 0) +
        (n.name.includes('사거리') || n.name.includes('교차로') ? 4 : 0);
      sigCandidates.push({ id, n, score });
    }
  }

  sigCandidates.sort((a, b) => b.score - a.score);
  const chosenSigs = [];
  for (const cand of sigCandidates) {
    if (chosenSigs.length >= 24) break;
    const tooClose = chosenSigs.some((s) => Math.hypot(s.x - cand.n.x, s.z - cand.n.z) < 68);
    if (!tooClose) {
      cand.n.signal = true;
      chosenSigs.push(cand.n);
    }
  }

  // 5. Do NOT render raw LT_C_UPISUQ151 triangles over curved road ribbons (causes diagonal DEM Z-fighting)
  const roadPolys = [];

  const aiRoutes = discoverDrivableLoops(activeNodes, edges);

  return {
    source: 'vworld',
    nodes: activeNodes,
    edges,
    aiRoutes,
    roadPolys,
    stats: {
      rawLinks: linkFeatures.length,
      rawNodes: nodeFeatures.length,
      rawPolys: polyFeatures.length,
      mergedEdges: edges.length,
      activeNodes: Object.keys(activeNodes).length,
      signalCount: chosenSigs.length,
      aiLoopCount: aiRoutes.length,
    },
  };
}

/**
 * Loads live VWorld Sangam DMC road data using:
 *   1. Test/mock override (`window.__DMC_VWORLD_MOCK__`) if injected
 *   2. Session cache (`sessionStorage`) for instant reloads
 *   3. Netlify runtime key (`/api/dmc-vworld-config`) + localStorage/manual override
 *   4. Official 2D Data API 2.0 (`LT_C_UPISUQ151`) key+domain auto-discovery
 *   5. Official WFS API 2.0 (`lt_p_moctnode`, `lt_l_moctlink`, fallback `lt_l_n3a0020000`) JSONP
 *   6. Server-side `/api/dmc-roads` fallback
 */
export async function loadLiveVWorldRoadNetwork({
  customKey = '',
  customDomain = '',
  skipCache = false,
  onStatus,
} = {}) {
  const report = (state, message, detail = {}) => {
    if (onStatus) onStatus({ state, message, ...detail });
  };

  if (typeof window !== 'undefined' && window.__DMC_VWORLD_MOCK__) {
    const compiled = compileVWorldRoadNetwork(window.__DMC_VWORLD_MOCK__);
    report(
      'connected',
      `VWorld 실시간 도로 연동 완료 (링크 ${compiled.stats.mergedEdges}개 · 신호 ${compiled.stats.signalCount}곳)`,
      {
        stats: compiled.stats,
        domain: 'mock-verified',
        keySource: 'mock',
      }
    );
    return compiled;
  }

  if (!skipCache) {
    try {
      const cached = sessionStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.linkFeatures?.length >= 6) {
          const compiled = compileVWorldRoadNetwork(parsed);
          if (compiled.edges.length >= 6) {
            report(
              'connected',
              `VWorld 실시간 도로 연동됨 (링크 ${compiled.stats.mergedEdges}개 · 신호 ${compiled.stats.signalCount}곳)`,
              {
                stats: compiled.stats,
                domain: parsed.domain || '',
                keySource: parsed.keySource || 'cache',
                cached: true,
              }
            );
            return compiled;
          }
        }
      }
    } catch {
      // Ignore sessionStorage parse issues
    }
  }

  // 1. Resolve API key & domain (manual input -> localStorage -> Netlify /api/dmc-vworld-config)
  let apiKey = customKey.trim();
  let envDomain = customDomain.trim();
  let keySource = apiKey ? 'manual' : 'none';
  let configDiag = '';

  if (!apiKey) {
    try {
      apiKey = (localStorage.getItem('dmc_vworld_key') || '').trim();
      if (apiKey) keySource = 'localStorage';
      if (!envDomain) envDomain = (localStorage.getItem('dmc_vworld_domain') || '').trim();
    } catch {
      // Ignore storage errors
    }
  }

  const loc =
    typeof window !== 'undefined'
      ? window.location
      : { origin: '', host: '', hostname: '', port: '', href: '' };
  const isPlainLocalStatic =
    (loc.hostname === '127.0.0.1' || loc.hostname === 'localhost') &&
    loc.port !== '8888' &&
    !(typeof window !== 'undefined' && window.__DMC_FORCE_CONFIG_FETCH__);

  if (!apiKey && !isPlainLocalStatic) {
    try {
      const cfgRes = await fetch('/api/dmc-vworld-config', { cache: 'no-store' });
      if (cfgRes.ok) {
        const cfg = await cfgRes.json();
        if (cfg?.apiKey) {
          apiKey = String(cfg.apiKey).trim();
          keySource = 'netlify';
          configDiag = `Netlify VWORLD_API_KEY 감지됨 (${apiKey.length}자)`;
        } else {
          configDiag = 'Netlify /api/dmc-vworld-config 응답은 정상이나 VWORLD_API_KEY 값이 비어 있음 (환경변수 저장 후 재배포 필요)';
        }
        if (!envDomain && cfg?.domain) {
          envDomain = String(cfg.domain).trim();
        }
      } else {
        configDiag = `/api/dmc-vworld-config HTTP ${cfgRes.status} 응답 (Netlify Functions 배포 여부 확인 필요)`;
      }
    } catch (err) {
      configDiag = `/api/dmc-vworld-config 요청 실패 (${String(err?.message || err)})`;
    }
  } else if (isPlainLocalStatic && !apiKey) {
    configDiag = '로컬 미리보기 서버 (Netlify 환경변수 미적용)';
  }

  if (!apiKey) {
    report(
      'no_key',
      `내장 상암 정밀 도로망 사용 중 (${configDiag || 'VWorld 키 미설정 — 메뉴에서 키 입력 시 실시간 연동'})`,
      { keySource, configDiag }
    );
    return null;
  }

  const keyLabel =
    keySource === 'netlify'
      ? 'Netlify 환경변수 키'
      : keySource === 'localStorage'
      ? '브라우저 저장 키'
      : '입력 키';

  report('loading', `${keyLabel} 확인됨 ✓ — 국토교통부 VWorld 인증 및 상암 도로망 불러오는 중...`, {
    keySource,
    keyLen: apiKey.length,
    configDiag,
  });

  const bounds = getSangamBboxBounds();
  const domainCandidates = buildDomainCandidates(envDomain, loc);

  // 2. Probe key + domain against confirmed 2D Data API 2.0 layer LT_C_UPISUQ151 (size=1)
  //    Data API returns structured JSONP error codes (INVALID_KEY vs INCORRECT_KEY for domain mismatch).
  let acceptedDomain = null;
  let lastCode = '';
  let lastError = '';

  for (const candDomain of domainCandidates) {
    try {
      const probe = await vworldDataJsonpGetFeature({
        apiKey,
        domain: candDomain,
        dataName: 'LT_C_UPISUQ151',
        bbox: bounds.wgs84,
        page: 1,
        size: 1,
        timeoutMs: 7500,
      });
      const st = probe?.response?.status;
      if (st === 'OK' || st === 'NOT_FOUND') {
        acceptedDomain = candDomain;
        break;
      }
      const code = probe?.response?.error?.code || st || 'ERROR';
      const text = probe?.response?.error?.text || 'VWorld 응답 오류';
      lastCode = code;
      lastError = `${code}: ${text}`;
      // Stop immediately on key-wide errors where changing domain won't help
      if (code === 'INVALID_KEY' || code === 'UNAVAILABLE_KEY' || code === 'OVER_REQUEST_LIMIT') {
        break;
      }
    } catch (err) {
      lastError = String(err?.message || err);
      if (lastError.includes('TIMEOUT') || lastError.includes('NETWORK_ERROR')) {
        lastCode = lastError.includes('TIMEOUT') ? 'TIMEOUT' : 'NETWORK_ERROR';
        break;
      }
    }
  }

  // 3. Domain accepted! Fetch real Sangam roads via official WFS 1.1.0 (lt_p_moctnode, lt_l_moctlink)
  //    + urban planning road polygons via 2D Data API 2.0 (LT_C_UPISUQ151).
  let wfsError = '';
  if (acceptedDomain !== null) {
    report('loading', `${keyLabel} · VWorld 인증 성공 ✓ — 상암 교통노드·도로링크(WFS) 수신 중...`, {
      keySource,
      domain: acceptedDomain,
    });

    const [nodesWfs, linksWfs] = await Promise.all([
      fetchWfsFeaturesWithFallback({
        apiKey,
        domain: acceptedDomain,
        typeName: 'lt_p_moctnode',
        bounds,
        maxFeatures: 1000,
      }),
      fetchWfsFeaturesWithFallback({
        apiKey,
        domain: acceptedDomain,
        typeName: 'lt_l_moctlink',
        bounds,
        maxFeatures: 1000,
      }),
    ]);
    const polyFeatures = [];

    let nodeFeatures = nodesWfs.features || [];
    let linkFeatures = linksWfs.features || [];
    let layerUsed = 'WFS lt_l_moctlink';
    wfsError = linksWfs.error || '';

    // Secondary WFS layer fallback: 도로중심선 (lt_l_n3a0020000)
    if (linkFeatures.length < 6) {
      const centerWfs = await fetchWfsFeaturesWithFallback({
        apiKey,
        domain: acceptedDomain,
        typeName: 'lt_l_n3a0020000',
        bounds,
        maxFeatures: 1000,
      });
      if ((centerWfs.features?.length || 0) >= 6) {
        linkFeatures = centerWfs.features;
        layerUsed = 'WFS 도로중심선';
      } else if (centerWfs.error) {
        wfsError = `${wfsError || 'empty'} / n3a:${centerWfs.error}`;
      }
    }

    if (linkFeatures.length >= 6) {
      try {
        sessionStorage.setItem(
          CACHE_KEY,
          JSON.stringify({
            domain: acceptedDomain,
            keySource,
            layerUsed,
            nodeFeatures,
            linkFeatures,
            polyFeatures,
          })
        );
      } catch {
        // Ignore sessionStorage quota issues
      }

      const compiled = compileVWorldRoadNetwork({ nodeFeatures, linkFeatures, polyFeatures });
      if (compiled.edges.length >= 6) {
        report(
          'connected',
          `VWorld 실시간 도로 연동됨 (${layerUsed} · 링크 ${compiled.stats.mergedEdges}개 · 교차로 ${compiled.stats.activeNodes}곳)`,
          { stats: compiled.stats, domain: acceptedDomain, keySource }
        );
        return compiled;
      }
    }
  }

  // 4. Server-side fallback via /api/dmc-roads (in case browser WFS JSONP failed while server can reach VWorld)
  if (!isPlainLocalStatic) {
    try {
      const headers = {};
      if (keySource === 'manual' || keySource === 'localStorage') headers['x-vworld-key'] = apiKey;
      const domainForServer = acceptedDomain || envDomain || loc.origin || '';
      if (domainForServer) headers['x-vworld-domain'] = domainForServer;

      const res = await fetch('/api/dmc-roads', { headers, cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.linkFeatures) && data.linkFeatures.length >= 6) {
          const compiled = compileVWorldRoadNetwork(data);
          if (compiled.edges.length >= 6) {
            report(
              'connected',
              `VWorld 실시간 도로 연동됨 (서버 경유 · 링크 ${compiled.stats.mergedEdges}개 · 교차로 ${compiled.stats.activeNodes}곳)`,
              { stats: compiled.stats, domain: 'server-proxy', keySource }
            );
            return compiled;
          }
        }
      }
    } catch {
      // Ignore server fallback error
    }
  }

  // 5. Produce a clear, actionable Korean diagnostic message
  let friendlyErr;
  if (lastCode === 'INCORRECT_KEY' || lastError.includes('INCORRECT_KEY') || lastError.includes('DOMAIN')) {
    friendlyErr =
      `${keyLabel}는 정상 로드됨 ✓ — 하지만 VWorld 키 발급 시 등록한 '서비스URL'이 현재 주소(${loc.origin || loc.host})와 달라 거부됨 (INCORRECT_KEY). ` +
      `아래 서비스URL 칸에 VWorld에 등록한 주소를 그대로 넣고 동기화를 누르세요.`;
  } else if (lastCode === 'INVALID_KEY' || lastError.includes('INVALID_KEY')) {
    friendlyErr = `${keyLabel}는 로드됐으나 VWorld에서 등록되지 않은 키로 거부됨 (INVALID_KEY) — Netlify VWORLD_API_KEY 값의 오타·공백이나 만료 여부를 확인하세요.`;
  } else if (lastCode === 'OVER_REQUEST_LIMIT') {
    friendlyErr = `${keyLabel} 일일 호출 한도 초과 (OVER_REQUEST_LIMIT) — 내장 상암 정밀 도로망으로 주행합니다.`;
  } else if (acceptedDomain !== null) {
    friendlyErr = `${keyLabel} 인증은 성공(도메인: ${acceptedDomain || '기본'})했으나 WFS 도로 레이어 수신 실패 (${wfsError || '데이터 없음'}) — VWorld 키 발급 시 'WMS/WFS API' 체크 여부를 확인하세요.`;
  } else if (lastCode === 'TIMEOUT' || lastCode === 'NETWORK_ERROR' || lastError.includes('TIMEOUT') || lastError.includes('NETWORK_ERROR')) {
    friendlyErr = `${keyLabel} 감지됨 ✓ — VWorld 서버 응답 지연/차단(${lastError})으로 내장 상암 정밀 도로망으로 주행합니다.`;
  } else {
    friendlyErr = `${keyLabel} 확인됨 — VWorld 응답 오류 (${lastError || '데이터 없음'}), 내장 상암 정밀 도로망 사용 중.`;
  }

  report('fallback', friendlyErr, {
    error: lastError || wfsError,
    errorCode: lastCode,
    keySource,
    domain: acceptedDomain,
  });
  return null;
}
