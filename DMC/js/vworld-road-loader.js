/**
 * Live VWorld 2D Data API 2.0 Client-Side Road Network Loader & Compiler
 *
 * Queries Ministry of Land (국토교통부 브이월드) layers directly from the user's browser
 * via official VWorld JSONP (`https://api.vworld.kr/req/data?...&format=json&callback=...`):
 *   - LT_P_MOCTNODE : 표준노드링크 교통노드 (실제 교차로 좌표 · 교차로명 · 노드유형)
 *   - LT_L_MOCTLINK : 표준노드링크 교통링크 (실제 곡선 도로 중심선 · 편도 차로수 · 도로명 · 최고제한속도)
 *   - LT_C_UPISUQ151: 도시계획시설 도로 폴리곤 (실제 도로 폭 · 골목길 · 가감속 차로 아스팔트 경계)
 *
 * Why direct browser JSONP first:
 *   api.vworld.kr geo-blocks overseas cloud server IPs (such as US serverless lambdas),
 *   whereas Korean client browsers connect directly to api.vworld.kr in ~100ms.
 */
import { W_W, W_H, toLat, toLon, toWorldX, toWorldZ, isInsideAnyBuilding } from './geo-utils.js';

const CACHE_KEY = 'dmc_vworld_roads_cache_v2';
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

export function getSangamBboxString() {
  const padM = 75;
  const minLon = toLon(-W_W * 0.5 - padM);
  const maxLon = toLon(W_W * 0.5 + padM);
  // +Z is South -> larger Z is smaller latitude
  const minLat = toLat(W_H * 0.5 + padM);
  const maxLat = toLat(-W_H * 0.5 - padM);
  return `${minLon.toFixed(6)},${minLat.toFixed(6)},${maxLon.toFixed(6)},${maxLat.toFixed(6)}`;
}

/**
 * Executes a single VWorld Data API 2.0 GetFeature JSONP request from the client browser.
 */
function vworldJsonpGetFeature({ apiKey, domain, dataName, bbox, page = 1, size = 1000, timeoutMs = 8000 }) {
  return new Promise((resolve, reject) => {
    const cbName = `__dmcVwJsonp_${++cbCounter}_${Math.floor(Math.random() * 1e6)}`;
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
      reject(new Error('VWORLD_JSONP_TIMEOUT'));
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
      reject(new Error('VWORLD_JSONP_NETWORK_ERROR'));
    };

    script.src = `https://api.vworld.kr/req/data?${params.toString()}`;
    document.head.appendChild(script);
  });
}

async function fetchAllJsonpPages({ apiKey, domain, dataName, bbox, maxPages = 3 }) {
  const first = await vworldJsonpGetFeature({ apiKey, domain, dataName, bbox, page: 1, size: 1000 });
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
      restPromises.push(vworldJsonpGetFeature({ apiKey, domain, dataName, bbox, page: p, size: 1000 }));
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
    // Ensure midpoints don't pass inside a building footprint
    const mid = e.pts[Math.floor(e.pts.length * 0.5)];
    if (isInsideAnyBuilding(mid[0], mid[1], 0.4)) continue;

    adj.get(e.from)?.push({ to: e.to, edge: e });
    if (!e.oneWay) {
      adj.get(e.to)?.push({ to: e.from, edge: e });
    }
  }

  // Find clean simple cycles using bounded DFS from central DMC nodes
  const candidates = Object.entries(nodes)
    .filter(([id, n]) => (adj.get(id)?.length || 0) >= 2 && Math.hypot(n.x - 100, n.z - 80) < 620)
    .sort((a, b) => Math.hypot(a[1].x - 100, a[1].z - 80) - Math.hypot(b[1].x - 100, b[1].z - 80))
    .map(([id]) => id);

  const loops = [];
  const usedSignatures = new Set();

  for (const startId of candidates) {
    if (loops.length >= 5) break;
    // BFS shortest cycle returning to startId without immediate U-turn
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
        if (nxt.to === item.prev) continue; // no U-turn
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
 * Compiles raw VWorld GeoJSON features (LT_P_MOCTNODE, LT_L_MOCTLINK, LT_C_UPISUQ151)
 * into our 3D engine's unified Sangam road network schema:
 *   { source: 'vworld', nodes, edges, aiRoutes, roadPolys, stats }
 */
export function compileVWorldRoadNetwork({ nodeFeatures = [], linkFeatures = [], polyFeatures = [] }) {
  const nodes = {};
  const boundX = W_W * 0.53;
  const boundZ = W_H * 0.53;

  // 1. Ingest LT_P_MOCTNODE official intersection nodes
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
    if (!Array.isArray(coord) || coord.length < 2) continue;
    const x = Math.round(toWorldX(Number(coord[0])) * 10) / 10;
    const z = Math.round(toWorldZ(Number(coord[1])) * 10) / 10;
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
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

  // Helper to resolve or synthesize endpoint node for a MOCT_LINK polyline
  let synthSeq = 0;
  const findOrCreateEndpointNode = (nodeId, pt) => {
    if (nodeId && nodes[nodeId]) return nodeId;
    // Snap to an existing node within 9m if ID wasn't in nodeFeatures page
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

  // 2. Ingest directed LT_L_MOCTLINK features
  const rawLinks = [];
  for (const f of linkFeatures) {
    const geom = f?.geometry;
    const props = f?.properties || {};
    if (!geom) continue;

    // Exclude underground tunnels ('004') & underpasses ('002') so they don't pave over surface buildings
    const roadType = String(getProp(props, 'road_type') || '000');
    if (roadType === '002' || roadType === '004') continue;
    // Exclude elevated expressways ('101' 고속국도, '102' 도시고속도로 강변북로/내부순환로) outside local streets
    const roadRank = String(getProp(props, 'road_rank') || '104');
    if (roadRank === '101' || roadRank === '102') continue;

    const lines =
      geom.type === 'LineString'
        ? [geom.coordinates]
        : geom.type === 'MultiLineString'
        ? geom.coordinates
        : [];
    if (!lines.length) continue;

    // Merge contiguous MultiLineString parts or take primary LineString
    const worldPts = [];
    for (const line of lines) {
      if (!Array.isArray(line)) continue;
      for (const c of line) {
        if (!Array.isArray(c) || c.length < 2) continue;
        const wx = Math.round(toWorldX(Number(c[0])) * 10) / 10;
        const wz = Math.round(toWorldZ(Number(c[1])) * 10) / 10;
        if (!Number.isFinite(wx) || !Number.isFinite(wz)) continue;
        if (!worldPts.length || Math.hypot(wx - worldPts[worldPts.length - 1][0], wz - worldPts[worldPts.length - 1][1]) >= 1.2) {
          worldPts.push([wx, wz]);
        }
      }
    }
    if (worldPts.length < 2) continue;

    // Keep links that have at least one vertex inside the Sangam map
    const anyInside = worldPts.some((p) => Math.abs(p[0]) <= boundX && Math.abs(p[1]) <= boundZ);
    if (!anyInside) continue;

    const fNodeRaw = String(getProp(props, 'f_node') || '').trim();
    const tNodeRaw = String(getProp(props, 't_node') || '').trim();
    const fromId = findOrCreateEndpointNode(fNodeRaw, worldPts[0]);
    const toId = findOrCreateEndpointNode(tNodeRaw, worldPts[worldPts.length - 1]);
    if (fromId === toId) continue;

    const dirLanes = Math.max(1, Math.min(6, Number(getProp(props, 'lanes')) || 2));
    const rawRoadName = String(getProp(props, 'road_name', 'rd_nm') || '').trim();
    const roadName = rawRoadName && rawRoadName !== '-' && rawRoadName !== 'null' ? rawRoadName : '상암 DMC 도로';
    const rawSpd = Number(getProp(props, 'max_spd'));
    const speed = rawSpd >= 20 && rawSpd <= 90 ? rawSpd : dirLanes >= 3 ? 60 : dirLanes === 2 ? 50 : 30;
    const connect = String(getProp(props, 'connect') || '000');

    rawLinks.push({
      from: fromId,
      to: toId,
      lanes: dirLanes,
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
    if (!byPair.has(key)) byPair.set(key, { u: lk.from < lk.to ? lk.from : lk.to, v: lk.from < lk.to ? lk.to : lk.from, uv: [], vu: [] });
    const bucket = byPair.get(key);
    if (lk.from === bucket.u) bucket.uv.push(lk);
    else bucket.vu.push(lk);
  }

  const edges = [];
  for (const bucket of byPair.values()) {
    const { u, v, uv, vu } = bucket;
    if (uv.length > 0 && vu.length > 0) {
      // Pick mainline link in each direction (prefer connect === '000' and largest lane count)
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
        const width = Math.round(Math.max(totalLanes * 3.25 + 1.4, Math.min(28, totalLanes * 3.25 + maxSep * 0.3)) * 10) / 10;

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

        // Any extra slip-roads beyond primaryUV / primaryVU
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

    // Unpaired or widely separated carriageways -> render as crisp 1-way Korean roads
    for (const lk of [...uv, ...vu]) {
      const pts = [...lk.pts];
      pts[0] = [nodes[lk.from].x, nodes[lk.from].z];
      pts[pts.length - 1] = [nodes[lk.to].x, nodes[lk.to].z];
      edges.push({
        from: lk.from,
        to: lk.to,
        name: lk.name,
        width: Math.max(6.0, lk.lanes * 3.4 + 1.2),
        lanes: lk.lanes,
        busLane: false,
        busLaneType: 'none',
        speed: lk.speed,
        oneWay: true,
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
      n.name = roadNames.length >= 2
        ? `${roadNames[0]}·${roadNames[1]} 교차로`
        : roadNames.length === 1
        ? `${roadNames[0]} 교차로`
        : '상암 DMC 교차로';
    }
    activeNodes[id] = n;

    // Candidate signalized intersection: >= 3 arms with major >=4-lane roads inside playable map
    const majorArms = inc.filter((e) => e.lanes >= 4).length;
    const hasCrossAxes = inc.some((e) => e.axis === 'nwse') && inc.some((e) => e.axis === 'swne');
    if (
      inc.length >= 3 &&
      majorArms >= 2 &&
      hasCrossAxes &&
      Math.abs(n.x) <= W_W * 0.46 &&
      Math.abs(n.z) <= W_H * 0.46
    ) {
      const score = inc.reduce((s, e) => s + e.lanes, 0) + (n.name.includes('사거리') || n.name.includes('교차로') ? 4 : 0);
      sigCandidates.push({ id, n, score });
    }
  }

  // Space signal gantries at least 72m apart so split-node intersections never overlap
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
        if (!Array.isArray(c) || c.length < 2) continue;
        const wx = Math.round(toWorldX(Number(c[0])) * 10) / 10;
        const wz = Math.round(toWorldZ(Number(c[1])) * 10) / 10;
        if (!Number.isFinite(wx) || !Number.isFinite(wz)) continue;
        if (Math.abs(wx) <= boundX && Math.abs(wz) <= boundZ) insideAny = true;
        if (!pts.length || Math.hypot(wx - pts[pts.length - 1][0], wz - pts[pts.length - 1][1]) >= 0.8) {
          pts.push([wx, wz]);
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
 *   3. Direct Korean browser JSONP (`https://api.vworld.kr/req/data`) with automatic domain format discovery
 *   4. Server-side `/api/dmc-roads` fallback
 */
export async function loadLiveVWorldRoadNetwork({ customKey = '', customDomain = '', skipCache = false, onStatus } = {}) {
  const report = (state, message, detail = {}) => {
    if (onStatus) onStatus({ state, message, ...detail });
  };

  // Allow deterministic Playwright verification of the full VWorld compiler & 3D hot-swap pipeline
  if (typeof window !== 'undefined' && window.__DMC_VWORLD_MOCK__) {
    const compiled = compileVWorldRoadNetwork(window.__DMC_VWORLD_MOCK__);
    report('connected', `VWorld 실시간 도로 연동 완료 (링크 ${compiled.stats.mergedEdges}개 · 신호 ${compiled.stats.signalCount}곳)`, {
      stats: compiled.stats,
      domain: 'mock-verified',
    });
    return compiled;
  }

  if (!skipCache) {
    try {
      const cached = sessionStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.nodeFeatures && parsed?.linkFeatures?.length >= 8) {
          const compiled = compileVWorldRoadNetwork(parsed);
          if (compiled.edges.length >= 8) {
            report('connected', `VWorld 실시간 도로 연동됨 (링크 ${compiled.stats.mergedEdges}개 · 신호 ${compiled.stats.signalCount}곳)`, {
              stats: compiled.stats,
              domain: parsed.domain || '',
              cached: true,
            });
            return compiled;
          }
        }
      }
    } catch {
      // Ignore sessionStorage parse issues
    }
  }

  // 1. Resolve API key & domain (localStorage override -> Netlify /api/dmc-vworld-config)
  let apiKey = customKey.trim();
  let envDomain = customDomain.trim();
  let keySource = apiKey ? 'manual' : 'none';

  if (!apiKey) {
    try {
      apiKey = (localStorage.getItem('dmc_vworld_key') || '').trim();
      if (apiKey) keySource = 'localStorage';
      if (!envDomain) envDomain = (localStorage.getItem('dmc_vworld_domain') || '').trim();
    } catch {
      // Ignore storage access errors
    }
  }

  const loc = typeof window !== 'undefined' ? window.location : { origin: '', host: '', hostname: '', port: '', href: '' };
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
        }
        if (!envDomain && cfg?.domain) {
          envDomain = String(cfg.domain).trim();
        }
      }
    } catch {
      // Local static server without Netlify functions
    }
  }

  if (!apiKey) {
    report('no_key', '내장 상암 정밀 도로망 사용 중 (VWorld 키 미설정 — 메뉴에서 키 입력 시 실시간 연동)', { keySource });
    return null;
  }

  report('loading', '국토교통부 VWorld 실시간 상암 도로·차선·교차로 불러오는 중...', { keySource });

  const bbox = getSangamBboxString();

  // Build deduplicated domain candidates so any VWorld 서비스URL registration style matches automatically!
  const cleanHref = (loc.href || '').split('?')[0].split('#')[0];
  const domainCandidates = [
    ...new Set(
      [
        envDomain,
        envDomain && !/^https?:\/\//i.test(envDomain) ? `https://${envDomain}` : '',
        envDomain ? envDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '') : '',
        loc.origin,
        loc.host,
        loc.hostname,
        loc.origin ? `${loc.origin}/DMC` : '',
        loc.origin ? `${loc.origin}/DMC/` : '',
        cleanHref,
        '',
      ].filter((v) => v !== undefined && v !== null)
    ),
  ];

  let lastError = '';
  for (const candDomain of domainCandidates) {
    try {
      const nodeFeatures = await fetchAllJsonpPages({
        apiKey,
        domain: candDomain,
        dataName: 'LT_P_MOCTNODE',
        bbox,
        maxPages: 2,
      });

      // Domain accepted by VWorld! Fetch LT_L_MOCTLINK and LT_C_UPISUQ151 in parallel!
      const [linkFeatures, polyFeatures] = await Promise.all([
        fetchAllJsonpPages({ apiKey, domain: candDomain, dataName: 'LT_L_MOCTLINK', bbox, maxPages: 3 }),
        fetchAllJsonpPages({ apiKey, domain: candDomain, dataName: 'LT_C_UPISUQ151', bbox, maxPages: 2 }).catch(() => []),
      ]);

      if (linkFeatures.length >= 6) {
        try {
          sessionStorage.setItem(
            CACHE_KEY,
            JSON.stringify({ domain: candDomain, nodeFeatures, linkFeatures, polyFeatures })
          );
        } catch {
          // Quota exceeded or private mode — safe to ignore
        }

        const compiled = compileVWorldRoadNetwork({ nodeFeatures, linkFeatures, polyFeatures });
        if (compiled.edges.length >= 6) {
          report(
            'connected',
            `VWorld 실시간 도로 연동됨 (링크 ${compiled.stats.mergedEdges}개 · 교차로 ${compiled.stats.activeNodes}곳)`,
            { stats: compiled.stats, domain: candDomain, keySource }
          );
          return compiled;
        }
      }
    } catch (err) {
      lastError = String(err?.message || err);
      // If network timeout (e.g. overseas IP geo-block), don't waste 8s × 8 candidates! Break immediately to fallback.
      if (lastError.includes('TIMEOUT') || lastError.includes('NETWORK_ERROR')) {
        break;
      }
      // If INVALID_KEY, no other domain candidate will fix the key itself
      if (err?.code === 'INVALID_KEY' || lastError.includes('INVALID_KEY')) {
        break;
      }
    }
  }

  // Fallback: try /api/dmc-roads server endpoint once
  try {
    const headers = keySource === 'manual' || keySource === 'localStorage' ? { 'x-vworld-key': apiKey } : {};
    const res = await fetch('/api/dmc-roads', { headers });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.linkFeatures) && data.linkFeatures.length >= 6) {
        const compiled = compileVWorldRoadNetwork(data);
        if (compiled.edges.length >= 6) {
          report(
            'connected',
            `VWorld 실시간 도로 연동됨 (링크 ${compiled.stats.mergedEdges}개 · 교차로 ${compiled.stats.activeNodes}곳)`,
            { stats: compiled.stats, domain: 'server-proxy', keySource }
          );
          return compiled;
        }
      }
    }
  } catch {
    // Ignore fallback error
  }

  const friendlyErr = lastError.includes('INCORRECT_DOMAIN') || lastError.includes('DOMAIN')
    ? `VWorld 등록 서비스URL(도메인) 불일치 (${lastError}) — 설정 메뉴에서 발급 시 입력한 서비스URL을 입력해 주세요`
    : lastError.includes('TIMEOUT') || lastError.includes('NETWORK_ERROR')
    ? 'VWorld 서버 응답 지연(해외 IP 차단 또는 점검) — 내장 상암 정밀 도로망으로 주행합니다'
    : `VWorld 응답 확인 필요 (${lastError || '데이터 없음'}) — 내장 상암 정밀 도로망 사용 중`;

  report('fallback', friendlyErr, { error: lastError, keySource });
  return null;
}
