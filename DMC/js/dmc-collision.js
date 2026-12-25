import { BUILDING_COLLIDERS } from '../data/dmc-colliders.js';

const CELL_DEG = 0.0006; // ~60m spatial hash cells
const M_PER_LAT = 111320.0;

function metersPerLon(lat) {
  return 111320.0 * Math.cos((lat * Math.PI) / 180);
}

function pointInPoly(lon, lat, flat) {
  let inside = false;
  const n = flat.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const xi = flat[i];
    const yi = flat[i + 1];
    const xj = flat[j];
    const yj = flat[j + 1];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Spatial hash grid over all 1,447 real Sangam DMC OSM building footprints.
 * Provides deterministic 2D circle-vs-polygon wall-sliding collision in metric space.
 */
export function createBuildingCollider() {
  const polyGrid = new Map();
  const segGrid = new Map();

  const addToCell = (map, gx, gy, item) => {
    const key = `${gx},${gy}`;
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(item);
  };

  for (let idx = 0; idx < BUILDING_COLLIDERS.length; idx++) {
    const flat = BUILDING_COLLIDERS[idx];
    if (!flat || flat.length < 6) continue;

    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (let i = 0; i < flat.length; i += 2) {
      const lo = flat[i];
      const la = flat[i + 1];
      if (lo < minLon) minLon = lo;
      if (lo > maxLon) maxLon = lo;
      if (la < minLat) minLat = la;
      if (la > maxLat) maxLat = la;
    }

    const poly = { flat, minLon, maxLon, minLat, maxLat };
    const pad = 0.00005;
    const x0 = Math.floor((minLon - pad) / CELL_DEG);
    const x1 = Math.floor((maxLon + pad) / CELL_DEG);
    const y0 = Math.floor((minLat - pad) / CELL_DEG);
    const y1 = Math.floor((maxLat + pad) / CELL_DEG);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gy = y0; gy <= y1; gy++) {
        addToCell(polyGrid, gx, gy, poly);
      }
    }

    const n = flat.length;
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n;
      const aLon = flat[i];
      const aLat = flat[i + 1];
      const bLon = flat[j];
      const bLat = flat[j + 1];
      if (Math.abs(bLon - aLon) < 1e-7 && Math.abs(bLat - aLat) < 1e-7) continue;

      const seg = { aLon, aLat, bLon, bLat };
      const sx0 = Math.floor((Math.min(aLon, bLon) - pad) / CELL_DEG);
      const sx1 = Math.floor((Math.max(aLon, bLon) + pad) / CELL_DEG);
      const sy0 = Math.floor((Math.min(aLat, bLat) - pad) / CELL_DEG);
      const sy1 = Math.floor((Math.max(aLat, bLat) + pad) / CELL_DEG);
      for (let gx = sx0; gx <= sx1; gx++) {
        for (let gy = sy0; gy <= sy1; gy++) {
          addToCell(segGrid, gx, gy, seg);
        }
      }
    }
  }

  function isInsideBuilding(lon, lat) {
    const gx = Math.floor(lon / CELL_DEG);
    const gy = Math.floor(lat / CELL_DEG);
    const list = polyGrid.get(`${gx},${gy}`);
    if (!list) return false;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (lon < p.minLon || lon > p.maxLon || lat < p.minLat || lat > p.maxLat) continue;
      if (pointInPoly(lon, lat, p.flat)) return true;
    }
    return false;
  }

  function minClearanceMeters(lon, lat) {
    if (isInsideBuilding(lon, lat)) return -1;
    const mLon = metersPerLon(lat);
    const cgx = Math.floor(lon / CELL_DEG);
    const cgy = Math.floor(lat / CELL_DEG);
    let bestSq = 9999;
    const seen = new Set();

    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const list = segGrid.get(`${cgx + ox},${cgy + oy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          if (seen.has(s)) continue;
          seen.add(s);

          const ax = (s.aLon - lon) * mLon;
          const ay = (s.aLat - lat) * M_PER_LAT;
          const bx = (s.bLon - lon) * mLon;
          const by = (s.bLat - lat) * M_PER_LAT;
          const dx = bx - ax;
          const dy = by - ay;
          const lenSq = dx * dx + dy * dy;
          if (lenSq < 1e-4) continue;
          const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
          const cx = ax + t * dx;
          const cy = ay + t * dy;
          const dSq = cx * cx + cy * cy;
          if (dSq < bestSq) bestSq = dSq;
        }
      }
    }
    return Math.sqrt(bestSq);
  }

  /**
   * Resolves 2D wall-sliding collision for a car circle of radiusM around (nextLon, nextLat).
   * Returns { lon, lat, collided, normalEast, normalNorth }.
   */
  function resolveCarCollision(nextLon, nextLat, prevLon, prevLat, radiusM = 2.35) {
    let lon = nextLon;
    let lat = nextLat;
    let collided = false;
    let nEast = 0;
    let nNorth = 0;
    const rSq = radiusM * radiusM;

    for (let iter = 0; iter < 3; iter++) {
      const mLon = metersPerLon(lat);
      const cgx = Math.floor(lon / CELL_DEG);
      const cgy = Math.floor(lat / CELL_DEG);
      const seen = new Set();

      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const list = segGrid.get(`${cgx + ox},${cgy + oy}`);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const s = list[i];
            if (seen.has(s)) continue;
            seen.add(s);

            const ax = (s.aLon - lon) * mLon;
            const ay = (s.aLat - lat) * M_PER_LAT;
            const bx = (s.bLon - lon) * mLon;
            const by = (s.bLat - lat) * M_PER_LAT;
            const dx = bx - ax;
            const dy = by - ay;
            const lenSq = dx * dx + dy * dy;
            if (lenSq < 1e-4) continue;

            // Closest point on segment relative to car (car is at origin 0,0)
            const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
            const cx = ax + t * dx;
            const cy = ay + t * dy;
            const dSq = cx * cx + cy * cy;

            if (dSq < rSq) {
              collided = true;
              const dist = Math.sqrt(dSq);
              // Push car away from closest point on wall (-cx, -cy)
              let px, py;
              if (dist > 1e-3) {
                px = -cx / dist;
                py = -cy / dist;
              } else {
                const segL = Math.sqrt(lenSq);
                px = -dy / segL;
                py = dx / segL;
              }
              const push = radiusM - dist + 0.04;
              lon += (px * push) / mLon;
              lat += (py * push) / M_PER_LAT;
              nEast += px;
              nNorth += py;
            }
          }
        }
      }
    }

    // Hard safety net: never allow ending inside a building polygon
    if (isInsideBuilding(lon, lat)) {
      const mLon = metersPerLon(prevLat);
      const dE = (prevLon - nextLon) * mLon;
      const dN = (prevLat - nextLat) * M_PER_LAT;
      const dl = Math.hypot(dE, dN) || 1;
      return {
        lon: prevLon,
        lat: prevLat,
        collided: true,
        normalEast: dE / dl,
        normalNorth: dN / dl
      };
    }

    const nl = Math.hypot(nEast, nNorth);
    return {
      lon,
      lat,
      collided,
      normalEast: nl > 1e-4 ? nEast / nl : 0,
      normalNorth: nl > 1e-4 ? nNorth / nl : 0
    };
  }

  /**
   * Finds nearest open road point outside all buildings (used when spawning via place search).
   */
  function findSafeRoadPoint(lon, lat, minClearance = 4.5) {
    if (minClearanceMeters(lon, lat) >= minClearance) {
      return { lon, lat };
    }
    const mLon = metersPerLon(lat);
    for (let r = 8; r <= 96; r += 8) {
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const cLon = lon + (Math.cos(ang) * r) / mLon;
        const cLat = lat + (Math.sin(ang) * r) / M_PER_LAT;
        if (minClearanceMeters(cLon, cLat) >= minClearance) {
          return { lon: cLon, lat: cLat };
        }
      }
    }
    return { lon, lat };
  }

  return {
    isInsideBuilding,
    minClearanceMeters,
    resolveCarCollision,
    findSafeRoadPoint
  };
}
