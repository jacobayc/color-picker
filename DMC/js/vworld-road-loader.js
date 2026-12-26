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

/**
 * Discovers closed drivable cycles on the VWorld graph for AI Seoul buses & taxis.
 */
function discoverDrivableLoops(nodes, edges) {
  const adj = new Map();
  for (const id of Object.keys(nodes)) adj.set(id, []);

  for (const e of edges) {
    if (e.lanes < 4) continue;
    const a = nodes[e.from];
    const b = nodes[e.to];
    if (!a || !b) continue;
    if (Math.abs(a.x) > W_W * 0.46 || Math.abs(a.z) > W_H * 0.46) continue;
    if (Math.abs(b.x) > W_W * 0.46 || Math.abs(b.z) > W_H * 0.46) continue;
    const mid = e.pts[Math.floor(e.pts.length * 0.5)];
    if (isInsideAnyBuilding(mid[0], mid[1], 0.4)) continue;

    adj.get(e.from)?.push({ to: e.to, edge: e });
    if (!e.oneWay) {
      adj.get(e.to)?.push({ to: e.from, edge: e });
    }
  }

  const candidates = Object.entries(nodes)
    .filter(([id, n]) => (adj.get(id)?.length || 0) >= 2 && Math.hypot(n.x - 100, n.z - 80) < 620)
    .sort((a, b) => Math.hypot(a[1].x - 100, a[1].z - 80) - Math.hypot(b[1].x - 100, b[1].z - 80))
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
    while (queue.length > 0 && visits < 450 && loops.length < 5) {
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
  return loops;
}

/**
 * Compiles raw VWorld GeoJSON features (lt_p_moctnode, lt_l_moctlink / lt_l_n3a0020000, LT_C_UPISUQ151)
 * in either WGS84 (EPSG:4326) or Web Mercator (EPSG:900913 / EPSG:3857)
 * into our 3D engine's unified Sangam road network schema:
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
  const findOrCreateEndpointNode = (nodeId, pt) => {
    if (nodeId && nodes[nodeId]) return nodeId;
    let bestId = null;
    let bestD = 9.0;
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
  const rawLinks = [];
  for (const f of linkFeatures) {
    const geom = f?.geometry;
    const props = f?.properties || {};
    if (!geom) continue;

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

    const anyInside = worldPts.some((p) => Math.abs(p[0]) <= boundX && Math.abs(p[1]) <= boundZ);
    if (!anyInside) continue;

    const fNodeRaw = String(getProp(props, 'f_node') || '').trim();
    const tNodeRaw = String(getProp(props, 't_node') || '').trim();
    const fromId = findOrCreateEndpointNode(fNodeRaw, worldPts[0]);
    const toId = findOrCreateEndpointNode(tNodeRaw, worldPts[worldPts.length - 1]);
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
      len: polylineLength(worldPts),
    });
  }

  // 3. Pair opposite directional carriageways (u -> v and v -> u) into unified Korean two-way roads!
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
  for (const bucket of byPair.values()) {
    const { u, v, uv, vu } = bucket;
    if (uv.length > 0 && vu.length > 0) {
      uv.sort((a, b) => (a.connect === '000' ? -1 : 1) - (b.connect === '000' ? -1 : 1) || b.lanes - a.lanes);
      vu.sort((a, b) => (a.connect === '000' ? -1 : 1) - (b.connect === '000' ? -1 : 1) || b.lanes - a.lanes);
      const primaryUV = uv[0];
      const primaryVU = vu[0];

      const avgLen = (primaryUV.len + primaryVU.len) * 0.5;
      const sampleCnt = Math.max(2, Math.min(20, Math.ceil(avgLen / 18) + 1));
      const resUV = resamplePolyline(primaryUV.pts, sampleCnt);
      const resVU = resamplePolyline([...primaryVU.pts].reverse(), sampleCnt);

      let maxSep = 0;
      for (let i = 0; i < sampleCnt; i++) {
        maxSep = Math.max(maxSep, Math.hypot(resUV[i][0] - resVU[i][0], resUV[i][1] - resVU[i][1]));
      }

      if (maxSep <= 34.0) {
        const midPts = resUV.map((p, i) => [
          Math.round(((p[0] + resVU[i][0]) * 0.5) * 10) / 10,
          Math.round(((p[1] + resVU[i][1]) * 0.5) * 10) / 10,
        ]);
        midPts[0] = [nodes[u].x, nodes[u].z];
        midPts[midPts.length - 1] = [nodes[v].x, nodes[v].z];

        const rawSum = primaryUV.lanes + primaryVU.lanes;
        const totalLanes = Math.max(2, Math.min(8, rawSum % 2 === 1 ? rawSum + 1 : rawSum));
        const name = primaryUV.name !== '상암 DMC 도로' ? primaryUV.name : primaryVU.name;
        const speed = Math.max(primaryUV.speed, primaryVU.speed);
        const { busLane, busLaneType } = detectBusLane(name, totalLanes);
        const width =
          Math.round(Math.max(totalLanes * 3.25 + 1.4, Math.min(28, totalLanes * 3.25 + maxSep * 0.3)) * 10) / 10;

        edges.push({
          from: u,
          to: v,
          name,
          width,
          lanes: totalLanes,
          busLane,
          busLaneType,
          speed,
          oneWay: false,
          axis: classifySangamAxis(midPts),
          pts: midPts,
        });

        for (const extra of [...uv.slice(1), ...vu.slice(1)]) {
          const pts = [...extra.pts];
          pts[0] = [nodes[extra.from].x, nodes[extra.from].z];
          pts[pts.length - 1] = [nodes[extra.to].x, nodes[extra.to].z];
          edges.push({
            from: extra.from,
            to: extra.to,
            name: extra.name,
            width: Math.max(5.8, extra.lanes * 3.4 + 1.2),
            lanes: extra.lanes,
            busLane: false,
            busLaneType: 'none',
            speed: extra.speed,
            oneWay: true,
            axis: classifySangamAxis(pts),
            pts,
          });
        }
        continue;
      }
    }

    // Unpaired links: MOCT links are directional 1-way; 도로중심선(n3a0020000) links are undirected 2-way centerlines
    for (const lk of [...uv, ...vu]) {
      const pts = [...lk.pts];
      pts[0] = [nodes[lk.from].x, nodes[lk.from].z];
      pts[pts.length - 1] = [nodes[lk.to].x, nodes[lk.to].z];
      const twoWayCenterline = !lk.isMoct;
      const totalLanes = twoWayCenterline ? Math.max(2, Math.min(8, lk.lanes * 2)) : lk.lanes;
      const { busLane, busLaneType } = twoWayCenterline
        ? detectBusLane(lk.name, totalLanes)
        : { busLane: false, busLaneType: 'none' };
      const width = lk.rawWidth
        ? Math.max(6.0, Math.min(28.0, lk.rawWidth))
        : Math.max(6.0, totalLanes * 3.3 + 1.2);

      edges.push({
        from: lk.from,
        to: lk.to,
        name: lk.name,
        width: Math.round(width * 10) / 10,
        lanes: totalLanes,
        busLane,
        busLaneType,
        speed: lk.speed,
        oneWay: !twoWayCenterline,
        axis: classifySangamAxis(pts),
        pts,
      });
    }
  }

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
      majorArms >= 2 &&
      hasCrossAxes &&
      Math.abs(n.x) <= W_W * 0.46 &&
      Math.abs(n.z) <= W_H * 0.46
    ) {
      const score =
        inc.reduce((s, e) => s + e.lanes, 0) + (n.name.includes('사거리') || n.name.includes('교차로') ? 4 : 0);
      sigCandidates.push({ id, n, score });
    }
  }

  sigCandidates.sort((a, b) => b.score - a.score);
  const chosenSigs = [];
  for (const cand of sigCandidates) {
    if (chosenSigs.length >= 22) break;
    const tooClose = chosenSigs.some((s) => Math.hypot(s.x - cand.n.x, s.z - cand.n.z) < 72);
    if (!tooClose) {
      cand.n.signal = true;
      chosenSigs.push(cand.n);
    }
  }

  // 5. Parse LT_C_UPISUQ151 urban planning road polygons in world (x, z)
  const roadPolys = [];
  for (const f of polyFeatures) {
    const geom = f?.geometry;
    if (!geom) continue;
    const rings =
      geom.type === 'Polygon' && Array.isArray(geom.coordinates?.[0])
        ? [geom.coordinates[0]]
        : geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)
        ? geom.coordinates.map((p) => p?.[0]).filter(Array.isArray)
        : [];
    for (const ring of rings) {
      const pts = [];
      let insideAny = false;
      for (const c of ring) {
        const xz = coordToWorldXZ(c);
        if (!xz) continue;
        if (Math.abs(xz[0]) <= boundX && Math.abs(xz[1]) <= boundZ) insideAny = true;
        if (
          !pts.length ||
          Math.hypot(xz[0] - pts[pts.length - 1][0], xz[1] - pts[pts.length - 1][1]) >= 0.8
        ) {
          pts.push(xz);
        }
      }
      if (insideAny && pts.length >= 3) {
        roadPolys.push(pts);
      }
    }
  }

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
      rawPolys: roadPolys.length,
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

    const [nodesWfs, linksWfs, polyFeatures] = await Promise.all([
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
      fetchAllDataJsonpPages({
        apiKey,
        domain: acceptedDomain,
        dataName: 'LT_C_UPISUQ151',
        bbox: bounds.wgs84,
        maxPages: 2,
      }).catch(() => []),
    ]);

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
