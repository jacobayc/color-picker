import { WORLD } from '../data/world-data.js';

export const W_W = WORLD.w;
export const W_H = WORLD.h;
export const DEM_W = WORLD.demW;
export const DEM_H = WORLD.demH;
export const DEM = WORLD.dem;

export const M_PER_LAT = 111320.0;
export const M_PER_LON = 111320.0 * Math.cos((WORLD.latMid * Math.PI) / 180);

export const toLat = (z) => WORLD.latMid - z / M_PER_LAT;
export const toLon = (x) => WORLD.lonMid + x / M_PER_LON;
export const toWorldX = (lon) => (lon - WORLD.lonMid) * M_PER_LON;
export const toWorldZ = (lat) => (WORLD.latMid - lat) * M_PER_LAT;

export const HERO_BUILDING_INDICES = new Set([
  787,              // TRUTEC 빌딩
  769, 770, 771, 772, // MBC 상암 신사옥 복합단지
  712,              // SBS 프리즘타워
  710,              // YTN 뉴스퀘어
  39,               // CJ ENM 센터
  31,               // 누리꿈스퀘어
  154,              // 한샘 상암사옥
  829,              // 서울일본인학교
  984               // 수색역 선상역사
]);

export function getElev(x, z) {
  const u = Math.max(0, Math.min(0.9999, x / W_W + 0.5)) * (DEM_W - 1);
  const v = Math.max(0, Math.min(0.9999, z / W_H + 0.5)) * (DEM_H - 1);
  const ix = Math.floor(u);
  const iy = Math.floor(v);
  const fx = u - ix;
  const fy = v - iy;
  const ix1 = Math.min(DEM_W - 1, ix + 1);
  const iy1 = Math.min(DEM_H - 1, iy + 1);
  const h00 = DEM[iy * DEM_W + ix];
  const h10 = DEM[iy * DEM_W + ix1];
  const h01 = DEM[iy1 * DEM_W + ix];
  const h11 = DEM[iy1 * DEM_W + ix1];
  return (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;
}

export function getTerrainNormal(x, z) {
  const e = 6.0;
  const hx = getElev(x + e, z) - getElev(x - e, z);
  const hz = getElev(x, z + e) - getElev(x, z - e);
  const nx = -hx;
  const ny = 2 * e;
  const nz = -hz;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

/**
 * Convert flat [x0, z0, x1, z1, ...] to deduplicated [[x, z], ...] with signedArea > 0
 * in the (x, z) plane, matching Section 3.4 invariants.
 */
export function parsePolygon(flat) {
  const raw = [];
  for (let i = 0; i < flat.length; i += 2) {
    const px = flat[i];
    const pz = flat[i + 1];
    if (raw.length > 0) {
      const prev = raw[raw.length - 1];
      if (Math.hypot(px - prev[0], pz - prev[1]) < 0.15) continue;
    }
    raw.push([px, pz]);
  }
  if (raw.length > 2) {
    const first = raw[0];
    const last = raw[raw.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.15) {
      raw.pop();
    }
  }
  if (raw.length < 3) return null;

  let signedArea = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    signedArea += a[0] * b[1] - b[0] * a[1];
  }
  if (Math.abs(signedArea) < 1.0) return null;
  if (signedArea < 0) {
    raw.reverse();
    signedArea = -signedArea;
  }

  let cx = 0;
  let cz = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [px, pz] of raw) {
    cx += px;
    cz += pz;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  cx /= raw.length;
  cz /= raw.length;

  return {
    pts: raw,
    area: signedArea * 0.5,
    cx,
    cz,
    minX,
    maxX,
    minZ,
    maxZ
  };
}

/**
 * Estimate oriented bounding box (OBB) dimensions by testing all edge directions.
 * Used for Section 4.1 defensive capping of abnormally long railway/industrial polygons.
 */
export function computeOBBStats(pts) {
  let bestArea = Infinity;
  let bestLong = 0;
  let bestShort = 0;
  let bestAngle = 0;

  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    const ux = dx / len;
    const uz = dz / len;
    const vx = -uz;
    const vz = ux;

    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const p of pts) {
      const pu = p[0] * ux + p[1] * uz;
      const pv = p[0] * vx + p[1] * vz;
      if (pu < minU) minU = pu;
      if (pu > maxU) maxU = pu;
      if (pv < minV) minV = pv;
      if (pv > maxV) maxV = pv;
    }
    const w = maxU - minU;
    const h = maxV - minV;
    const area = w * h;
    if (area < bestArea) {
      bestArea = area;
      bestLong = Math.max(w, h);
      bestShort = Math.max(0.1, Math.min(w, h));
      bestAngle = w >= h ? Math.atan2(uz, ux) : Math.atan2(vz, vx);
    }
  }
  return {
    obbArea: bestArea,
    longSide: bestLong,
    shortSide: bestShort,
    aspect: bestLong / bestShort,
    angle: bestAngle
  };
}

/**
 * Ear-clipping triangulation for normalized (signedArea > 0) 2D polygons in (x, z).
 * Returns index triples (i0, i1, i2) with positive signed area.
 */
export function triangulatePoly(pts) {
  const n = pts.length;
  if (n < 3) return [];
  if (n === 3) return [0, 1, 2];

  const idx = [];
  for (let i = 0; i < n; i++) idx.push(i);

  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const ptInTri = (p, a, b, c) => {
    const c1 = cross(a, b, p);
    const c2 = cross(b, c, p);
    const c3 = cross(c, a, p);
    return c1 >= -1e-4 && c2 >= -1e-4 && c3 >= -1e-4;
  };

  const tris = [];
  let guard = n * 4;
  while (idx.length > 3 && guard-- > 0) {
    let earFound = false;
    const m = idx.length;
    for (let i = 0; i < m; i++) {
      const i0 = idx[(i - 1 + m) % m];
      const i1 = idx[i];
      const i2 = idx[(i + 1) % m];
      const a = pts[i0];
      const b = pts[i1];
      const c = pts[i2];
      if (cross(a, b, c) <= 1e-4) continue;

      let inside = false;
      for (let j = 0; j < m; j++) {
        const k = idx[j];
        if (k === i0 || k === i1 || k === i2) continue;
        if (ptInTri(pts[k], a, b, c)) {
          inside = true;
          break;
        }
      }
      if (!inside) {
        tris.push(i0, i1, i2);
        idx.splice(i, 1);
        earFound = true;
        break;
      }
    }
    if (!earFound) break;
  }
  if (idx.length === 3) tris.push(idx[0], idx[1], idx[2]);
  return tris;
}

export function pointInPoly(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const zi = pts[i][1];
    const xj = pts[j][0];
    const zj = pts[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Precompute building bounding boxes & polygons for fast building-overlap checks
let _cachedPolys = null;
let _buildingGrid = null;
const GRID_CELL = 64;

function ensureBuildingGrid() {
  if (_buildingGrid) return;
  _cachedPolys = [];
  _buildingGrid = new Map();

  for (let idx = 0; idx < WORLD.buildings.length; idx++) {
    const b = WORLD.buildings[idx];
    const poly = parsePolygon(b[2]);
    if (!poly) continue;
    poly.idx = idx;
    poly.slot = b[0];
    poly.h = b[1];
    _cachedPolys.push(poly);

    const x0 = Math.floor((poly.minX - 4) / GRID_CELL);
    const x1 = Math.floor((poly.maxX + 4) / GRID_CELL);
    const z0 = Math.floor((poly.minZ - 4) / GRID_CELL);
    const z1 = Math.floor((poly.maxZ + 4) / GRID_CELL);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const key = `${gx},${gz}`;
        let list = _buildingGrid.get(key);
        if (!list) {
          list = [];
          _buildingGrid.set(key, list);
        }
        list.push(poly);
      }
    }
  }
}

export function getParsedBuildings() {
  ensureBuildingGrid();
  return _cachedPolys;
}

export function distToSegmentSq(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) return (px - ax) ** 2 + (pz - az) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const cx = ax + t * dx;
  const cz = az + t * dz;
  return (px - cx) ** 2 + (pz - cz) ** 2;
}

export function isInsideAnyBuilding(x, z, margin = 2.0) {
  ensureBuildingGrid();
  const gx = Math.floor(x / GRID_CELL);
  const gz = Math.floor(z / GRID_CELL);
  const list = _buildingGrid.get(`${gx},${gz}`);
  if (!list) return false;

  const mSq = margin * margin;
  for (const poly of list) {
    if (x < poly.minX - margin || x > poly.maxX + margin || z < poly.minZ - margin || z > poly.maxZ + margin) {
      continue;
    }
    if (pointInPoly(x, z, poly.pts)) return true;
    if (margin > 0) {
      const pts = poly.pts;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (distToSegmentSq(x, z, a[0], a[1], b[0], b[1]) < mSq) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Deterministic 2D circle-vs-polygon wall-sliding collision resolver across all 1,447 buildings.
 * Returns { x, z, hit, nx, nz, penetration }.
 */
export function resolveBuildingCollision(x, z, radius = 1.65) {
  ensureBuildingGrid();
  let curX = x;
  let curZ = z;
  let hit = false;
  let outNx = 0;
  let outNz = 0;
  let maxPen = 0;

  // Two passes cleanly resolve concave corners between adjacent buildings
  for (let pass = 0; pass < 2; pass++) {
    const gx = Math.floor(curX / GRID_CELL);
    const gz = Math.floor(curZ / GRID_CELL);
    const list = _buildingGrid.get(`${gx},${gz}`);
    if (!list) break;

    let anyPassHit = false;
    for (const poly of list) {
      if (
        curX < poly.minX - radius - 1 ||
        curX > poly.maxX + radius + 1 ||
        curZ < poly.minZ - radius - 1 ||
        curZ > poly.maxZ + radius + 1
      ) {
        continue;
      }

      const pts = poly.pts;
      const inside = pointInPoly(curX, curZ, pts);
      let bestDistSq = Infinity;
      let bestCx = curX;
      let bestCz = curZ;
      let bestEx = 0;
      let bestEz = 1;

      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const lenSq = dx * dx + dz * dz;
        const t = lenSq < 1e-8 ? 0 : Math.max(0, Math.min(1, ((curX - a[0]) * dx + (curZ - a[1]) * dz) / lenSq));
        const cx = a[0] + t * dx;
        const cz = a[1] + t * dz;
        const dSq = (curX - cx) ** 2 + (curZ - cz) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestCx = cx;
          bestCz = cz;
          const len = Math.sqrt(lenSq) || 1;
          // Outward normal for signedArea > 0 polygon in (x, z) is (dz/len, -dx/len)
          bestEx = dz / len;
          bestEz = -dx / len;
        }
      }

      const dist = Math.sqrt(bestDistSq);
      if (inside) {
        const pen = dist + radius + 0.15;
        curX = bestCx + bestEx * (radius + 0.15);
        curZ = bestCz + bestEz * (radius + 0.15);
        hit = true;
        anyPassHit = true;
        if (pen > maxPen) {
          maxPen = pen;
          outNx = bestEx;
          outNz = bestEz;
        }
      } else if (dist < radius) {
        let nx, nz;
        if (dist > 1e-4) {
          nx = (curX - bestCx) / dist;
          nz = (curZ - bestCz) / dist;
        } else {
          nx = bestEx;
          nz = bestEz;
        }
        const pen = radius - dist + 0.02;
        curX += nx * pen;
        curZ += nz * pen;
        hit = true;
        anyPassHit = true;
        if (pen > maxPen) {
          maxPen = pen;
          outNx = nx;
          outNz = nz;
        }
      }
    }
    if (!anyPassHit) break;
  }

  return { x: curX, z: curZ, hit, nx: outNx, nz: outNz, penetration: maxPen };
}

