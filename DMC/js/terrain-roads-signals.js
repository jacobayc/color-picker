/**
 * Sangam DMC Terrain + Multi-Lane Curved Korean Roads (2/4/6/8-Lane & Median/Curb Bus Lanes & 1-Way)
 * + VWorld Live Road Hot-Swap Engine (LT_L_MOCTLINK + LT_P_MOCTNODE + LT_C_UPISUQ151)
 * + Authentic Korean Pavement Markings + Working 4-Lens Horizontal Traffic Signal Gantries
 * + Gyeongui-Jungang/AREX Railway + Bulgwangcheon Stream.
 */
import * as THREE from 'three';
import { W_W, W_H, DEM_W, DEM_H, DEM, getElev, distToSegmentSq, parsePolygon, triangulatePoly } from './geo-utils.js';
import { SANGAM_NODES, SANGAM_EDGES, SANGAM_RAIL, SANGAM_STREAM } from '../data/sangam-roads.js';

const POLY_ROAD_OFFSET_Y = 0.20;
const ROAD_OFFSET_Y = 0.28;
const JUNCTION_OFFSET_Y = 0.31;
const MARKING_OFFSET_Y = 0.34;
const SIGNAL_CYCLE = 36.0;

// Deterministic fast noise for asphalt aggregate
function hash2(x, y) {
  let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Generates crisp 512x512 POT Korean road asphalt texture supporting:
 *  - 2, 4, 6, 8 two-way lanes (single yellow centerline for 2-lane, double yellow for >=4-lane)
 *  - Seoul curb blue bus-only lanes (`busLane && busLaneType !== 'median'`)
 *  - Seoul median central blue bus-only lanes (`busLane && busLaneType === 'median'`, e.g. 수색로!)
 *  - 1-way roads & ramps (`oneWay === true`: white edge lines + dashed white lanes, no yellow centerline)
 */
function createKoreanRoadTexture({ lanes = 4, busLane = false, busLaneType = 'curb', oneWay = false }, maxAniso) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');

  const totalLanes = Math.max(1, Math.min(8, lanes));

  // 1. Rich dark charcoal asphalt aggregate base + subtle tire-track wear along lane centers
  const imgData = ctx.createImageData(S, S);
  const d = imgData.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n1 = hash2(x, y);
      const n2 = hash2(x >> 2, y >> 2);
      const u = x / S;
      const lanePos = Math.abs(((u * totalLanes) % 1) - 0.5) * 2;
      const tireWear = Math.exp(-((lanePos - 0.36) ** 2) * 22) * 9;
      const base = 43 + (n1 - 0.5) * 16 + (n2 - 0.5) * 10 - tireWear;
      const idx = (y * S + x) * 4;
      d[idx] = Math.max(22, Math.min(82, base));
      d[idx + 1] = Math.max(24, Math.min(85, base + 2));
      d[idx + 2] = Math.max(28, Math.min(92, base + 6));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // 2. Solid white shoulder edge lines
  ctx.fillStyle = '#e5e9ef';
  ctx.fillRect(Math.round(S * 0.024), 0, 6, S);
  ctx.fillRect(Math.round(S * 0.976) - 6, 0, 6, S);

  if (oneWay) {
    const usableW = S * 0.94;
    const x0 = S * 0.03;
    const lw = usableW / totalLanes;
    ctx.fillStyle = '#eef2f6';
    for (let l = 1; l < totalLanes; l++) {
      const lx = Math.round(x0 + l * lw);
      ctx.fillRect(lx - 3, 28, 6, 108);
      ctx.fillRect(lx - 3, 284, 6, 108);
    }
  } else if (totalLanes <= 2) {
    // Korean 2-lane local/collector street: crisp single solid yellow centerline
    ctx.fillStyle = '#f5be18';
    ctx.fillRect(S / 2 - 3, 0, 6, S);
  } else {
    // Korean >=4-lane arterial road: double yellow solid centerline
    ctx.fillStyle = '#f5be18';
    ctx.fillRect(S / 2 - 7, 0, 5, S);
    ctx.fillRect(S / 2 + 2, 0, 5, S);

    const halfLanes = Math.max(2, Math.floor(totalLanes / 2));
    const usableHalf = S * 0.452;
    const laneW = usableHalf / halfLanes;
    const isMedianBus = busLane && busLaneType === 'median';
    const isCurbBus = busLane && busLaneType !== 'median';

    // Subtle blue lane tint on bus-only lanes
    if (isMedianBus) {
      ctx.fillStyle = 'rgba(30, 122, 232, 0.16)';
      ctx.fillRect(Math.round(S / 2 - laneW - 6), 0, Math.round(laneW - 2), S);
      ctx.fillRect(Math.round(S / 2 + 8), 0, Math.round(laneW - 2), S);
    } else if (isCurbBus) {
      ctx.fillStyle = 'rgba(30, 122, 232, 0.14)';
      ctx.fillRect(Math.round(S * 0.032), 0, Math.round(laneW - 8), S);
      ctx.fillRect(Math.round(S * 0.968 - laneW + 8), 0, Math.round(laneW - 8), S);
    }

    for (const side of [-1, 1]) {
      for (let l = 1; l < halfLanes; l++) {
        const lx = Math.round(S / 2 + side * (l * laneW + 8));
        const isBlueLine = (isMedianBus && l === 1) || (isCurbBus && l === halfLanes - 1);
        if (isBlueLine) {
          ctx.fillStyle = '#2480eb';
          ctx.fillRect(lx - 4, 0, 8, S);
        } else {
          ctx.fillStyle = '#eef2f6';
          ctx.fillRect(lx - 3, 28, 6, 108);
          ctx.fillRect(lx - 3, 284, 6, 108);
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function createPlainAsphaltTexture(maxAniso) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const v = 42 + (hash2(x, y) - 0.5) * 14 + (hash2(x >> 2, y >> 2) - 0.5) * 9;
      const i = (y * S + x) * 4;
      d[i] = v;
      d[i + 1] = v + 2;
      d[i + 2] = v + 6;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createSidewalkTexture(maxAniso) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#aeb3ba';
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(72, 78, 88, 0.42)';
  ctx.lineWidth = 2;
  for (let y = 0; y < S; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
    const off = ((y / 32) % 2) * 16;
    for (let x = off; x < S; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 32);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#d3d7dd';
  ctx.fillRect(0, 0, 18, S);
  ctx.fillStyle = '#e5b822';
  ctx.fillRect(36, 0, 12, S);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Generates crisp Korean Approach Pavement Decal (zebra crosswalk + stop line + arrows + speed stencil).
 */
function createApproachMarkingTexture(lanes, speedLimit, oneWay, maxAniso) {
  const W = 512;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // 1. Zebra Crosswalk
  ctx.fillStyle = 'rgba(242, 245, 250, 0.94)';
  const stripeCount = lanes >= 8 ? 13 : lanes >= 6 ? 11 : lanes >= 4 ? 8 : 5;
  const marginX = 18;
  const usableW = W - marginX * 2;
  const stepX = usableW / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillRect(marginX + i * stepX + stepX * 0.18, 12, stepX * 0.62, 92);
  }

  // 2. White Stop Line (full width if 1-way, right incoming half if 2-way)
  const rx0 = oneWay ? 18 : W * 0.5 + 10;
  const rxW = oneWay ? W - 36 : W * 0.5 - 26;
  ctx.fillStyle = 'rgba(248, 250, 252, 0.96)';
  ctx.fillRect(rx0, 138, rxW, 20);

  // 3. Lane Direction Arrows
  const inLanes = oneWay ? Math.max(1, lanes) : Math.max(1, Math.floor(lanes / 2));
  const lw = rxW / inLanes;
  ctx.fillStyle = 'rgba(240, 244, 248, 0.92)';

  const drawStraightArrow = (cx, yTop) => {
    ctx.fillRect(cx - 7, yTop + 34, 14, 96);
    ctx.beginPath();
    ctx.moveTo(cx, yTop);
    ctx.lineTo(cx - 22, yTop + 42);
    ctx.lineTo(cx + 22, yTop + 42);
    ctx.closePath();
    ctx.fill();
  };

  const drawLeftArrow = (cx, yTop) => {
    ctx.fillRect(cx + 4, yTop + 34, 12, 96);
    ctx.fillRect(cx - 12, yTop + 34, 28, 14);
    ctx.beginPath();
    ctx.moveTo(cx - 26, yTop + 41);
    ctx.lineTo(cx - 4, yTop + 20);
    ctx.lineTo(cx - 4, yTop + 62);
    ctx.closePath();
    ctx.fill();
  };

  const drawStraightRightArrow = (cx, yTop) => {
    drawStraightArrow(cx - 6, yTop);
    ctx.fillRect(cx - 2, yTop + 62, 22, 12);
    ctx.beginPath();
    ctx.moveTo(cx + 30, yTop + 68);
    ctx.lineTo(cx + 12, yTop + 50);
    ctx.lineTo(cx + 12, yTop + 86);
    ctx.closePath();
    ctx.fill();
  };

  for (let l = 0; l < inLanes; l++) {
    const cx = rx0 + (l + 0.5) * lw;
    if (inLanes === 1) drawStraightArrow(cx, 198);
    else if (l === 0) drawLeftArrow(cx, 198);
    else if (l === inLanes - 1) drawStraightRightArrow(cx, 198);
    else drawStraightArrow(cx, 198);
  }

  // 4. Korean Speed Limit Pavement Stencil ('30', '40', '50', '60')
  ctx.save();
  ctx.fillStyle = 'rgba(242, 245, 250, 0.88)';
  ctx.font = '900 72px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const spCenterX = rx0 + (inLanes >= 3 ? 1.5 : inLanes === 2 ? 1.0 : 0.5) * lw;
  ctx.translate(spCenterX, 420);
  ctx.scale(0.85, 1.45);
  ctx.fillText(String(speedLimit || 50), 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function createKoreanStreetSignTexture(roadName, nextLabel) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#065f46';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 7;
  ctx.strokeRect(7, 7, 498, 114);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 40px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(roadName || '상암 DMC').slice(0, 14), 256, 52);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 22px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.fillText(String(nextLabel || '상암 DMC · 마포구').slice(0, 20), 256, 95);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLeftArrowLensTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#06261a';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#22ff88';
  ctx.beginPath();
  ctx.moveTo(10, 32);
  ctx.lineTo(30, 14);
  ctx.lineTo(30, 24);
  ctx.lineTo(54, 24);
  ctx.lineTo(54, 40);
  ctx.lineTo(30, 40);
  ctx.lineTo(30, 50);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Trims a polyline by `padStart` / `padEnd` meters and subdivides spans > `maxStep` meters
 * so terrain elevation and UVs remain smooth around bends.
 */
function prepareDensePolyline(rawPts, padStart = 0, padEnd = 0, maxStep = 9.0) {
  if (!rawPts || rawPts.length < 2) return null;
  const cum = [0];
  for (let i = 1; i < rawPts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(rawPts[i][0] - rawPts[i - 1][0], rawPts[i][1] - rawPts[i - 1][1]));
  }
  const totalLen = cum[cum.length - 1];
  if (totalLen < 1.5) return null;

  const d0 = Math.min(totalLen * 0.42, Math.max(0, padStart));
  const d1 = Math.max(totalLen * 0.58, totalLen - Math.max(0, padEnd));
  if (d1 - d0 < 1.0) return null;

  const sampleAt = (d) => {
    for (let i = 0; i < rawPts.length - 1; i++) {
      if (d <= cum[i + 1] || i === rawPts.length - 2) {
        const segLen = cum[i + 1] - cum[i] || 1;
        const t = Math.max(0, Math.min(1, (d - cum[i]) / segLen));
        return [
          rawPts[i][0] + (rawPts[i + 1][0] - rawPts[i][0]) * t,
          rawPts[i][1] + (rawPts[i + 1][1] - rawPts[i][1]) * t,
        ];
      }
    }
    return [rawPts[rawPts.length - 1][0], rawPts[rawPts.length - 1][1]];
  };

  // Collect trimmed vertices
  const trimmed = [sampleAt(d0)];
  for (let i = 1; i < rawPts.length - 1; i++) {
    if (cum[i] > d0 + 0.5 && cum[i] < d1 - 0.5) {
      trimmed.push([rawPts[i][0], rawPts[i][1]]);
    }
  }
  trimmed.push(sampleAt(d1));

  // Subdivide each segment to <= maxStep
  const dense = [trimmed[0]];
  const dists = [0];
  for (let i = 0; i < trimmed.length - 1; i++) {
    const a = trimmed[i];
    const b = trimmed[i + 1];
    const slen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (slen < 0.25) continue;
    const steps = Math.max(1, Math.ceil(slen / maxStep));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const prev = dense[dense.length - 1];
      const stepD = Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
      if (stepD > 0.15) {
        dense.push(pt);
        dists.push(dists[dists.length - 1] + stepD);
      }
    }
  }
  return dense.length >= 2 ? { pts: dense, dists, totalLen: dists[dists.length - 1] } : null;
}

function computeMiterFrames(pts) {
  const n = pts.length;
  const frames = [];
  for (let i = 0; i < n; i++) {
    let tx = 0;
    let tz = 1;
    let rPrevX = 1;
    let rPrevZ = 0;
    if (i === 0) {
      const dx = pts[1][0] - pts[0][0];
      const dz = pts[1][1] - pts[0][1];
      const L = Math.hypot(dx, dz) || 1;
      tx = dx / L;
      tz = dz / L;
      rPrevX = -tz;
      rPrevZ = tx;
    } else if (i === n - 1) {
      const dx = pts[n - 1][0] - pts[n - 2][0];
      const dz = pts[n - 1][1] - pts[n - 2][1];
      const L = Math.hypot(dx, dz) || 1;
      tx = dx / L;
      tz = dz / L;
      rPrevX = -tz;
      rPrevZ = tx;
    } else {
      const dx0 = pts[i][0] - pts[i - 1][0];
      const dz0 = pts[i][1] - pts[i - 1][1];
      const L0 = Math.hypot(dx0, dz0) || 1;
      const u0x = dx0 / L0;
      const u0z = dz0 / L0;

      const dx1 = pts[i + 1][0] - pts[i][0];
      const dz1 = pts[i + 1][1] - pts[i][1];
      const L1 = Math.hypot(dx1, dz1) || 1;
      const u1x = dx1 / L1;
      const u1z = dz1 / L1;

      const sx = u0x + u1x;
      const sz = u0z + u1z;
      const sL = Math.hypot(sx, sz);
      if (sL > 1e-3) {
        tx = sx / sL;
        tz = sz / sL;
      } else {
        tx = u1x;
        tz = u1z;
      }
      rPrevX = -u0z;
      rPrevZ = u0x;
    }
    const rx = -tz;
    const rz = tx;
    const dot = Math.max(0.70, rx * rPrevX + rz * rPrevZ);
    const miter = Math.min(1.42, 1.0 / dot);
    frames.push({ rx: rx * miter, rz: rz * miter, unitRx: rx, unitRz: rz, tx, tz });
  }
  return frames;
}

/**
 * Builds a smooth terrain-conforming multi-vertex curved road ribbon mesh along `rawPts`.
 */
function buildPolylineRoadGeo(rawPts, width, yOffset, uTileLen = 16, padStart = 0, padEnd = 0) {
  const prep = prepareDensePolyline(rawPts, padStart, padEnd, 9.0);
  if (!prep) return null;
  const { pts, dists } = prep;
  const frames = computeMiterFrames(pts);
  const halfW = width * 0.5;

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < pts.length; i++) {
    const cx = pts[i][0];
    const cz = pts[i][1];
    const { rx, rz } = frames[i];
    const lx = cx - rx * halfW;
    const lz = cz - rz * halfW;
    const rpx = cx + rx * halfW;
    const rpz = cz + rz * halfW;

    const yC = getElev(cx, cz) + yOffset;
    const yL = yC * 0.72 + (getElev(lx, lz) + yOffset) * 0.28;
    const yR = yC * 0.72 + (getElev(rpx, rpz) + yOffset) * 0.28;

    positions.push(lx, yL, lz, rpx, yR, rpz);
    normals.push(0, 1, 0, 0, 1, 0);
    const vCoord = dists[i] / uTileLen;
    uvs.push(0, vCoord, 1, vCoord);

    if (i < pts.length - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds raised sidewalk + granite curb strip along one side of a curved polyline road.
 */
function buildPolylineSidewalkGeo(rawPts, roadWidth, swWidth, sideSign, padStart, padEnd) {
  const prep = prepareDensePolyline(rawPts, padStart, padEnd, 11.0);
  if (!prep || prep.totalLen < 4.0) return null;
  const { pts, dists } = prep;
  const frames = computeMiterFrames(pts);

  const innerOff = roadWidth * 0.5 + 0.05;
  const outerOff = innerOff + swWidth;

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < pts.length; i++) {
    const cx = pts[i][0];
    const cz = pts[i][1];
    const rx = frames[i].rx * sideSign;
    const rz = frames[i].rz * sideSign;
    const urx = frames[i].unitRx * sideSign;
    const urz = frames[i].unitRz * sideSign;

    const ix = cx + rx * innerOff;
    const iz = cz + rz * innerOff;
    const ox = cx + rx * outerOff;
    const oz = cz + rz * outerOff;
    const yBase = getElev(cx, cz) + ROAD_OFFSET_Y;
    const yTop = yBase + 0.18;
    const vCoord = dists[i] / 6.0;

    positions.push(ix, yBase - 0.12, iz, ix, yTop, iz, ox, yTop, oz);
    normals.push(-urx, 0.2, -urz, 0, 1, 0, 0, 1, 0);
    uvs.push(0, vCoord, 0.06, vCoord, 1, vCoord);

    if (i < pts.length - 1) {
      const b0 = i * 3;
      const b1 = (i + 1) * 3;
      if (sideSign > 0) {
        indices.push(b0, b0 + 1, b1, b0 + 1, b1 + 1, b1);
        indices.push(b0 + 1, b0 + 2, b1 + 1, b0 + 2, b1 + 2, b1 + 1);
      } else {
        indices.push(b0, b1, b0 + 1, b0 + 1, b1, b1 + 1);
        indices.push(b0 + 1, b1 + 1, b0 + 2, b0 + 2, b1 + 1, b1 + 2);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds merged terrain-conforming asphalt geometry from VWorld LT_C_UPISUQ151 urban road polygons.
 * Subdivides large triangles (>28m edge) so asphalt hugs DEM hills without terrain poke-through.
 */
function buildUrbanRoadPolygonsGeo(roadPolys) {
  if (!Array.isArray(roadPolys) || !roadPolys.length) return null;
  const positions = [];
  const normals = [];
  const uvs = [];

  const emitTri = (ax, az, bx, bz, cx, cz, depth) => {
    const dab = Math.hypot(bx - ax, bz - az);
    const dbc = Math.hypot(cx - bx, cz - bz);
    const dca = Math.hypot(ax - cx, az - cz);
    const maxEdge = Math.max(dab, dbc, dca);
    if (maxEdge > 28.0 && depth < 4) {
      if (dab >= dbc && dab >= dca) {
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        emitTri(ax, az, mx, mz, cx, cz, depth + 1);
        emitTri(mx, mz, bx, bz, cx, cz, depth + 1);
      } else if (dbc >= dab && dbc >= dca) {
        const mx = (bx + cx) * 0.5;
        const mz = (bz + cz) * 0.5;
        emitTri(ax, az, bx, bz, mx, mz, depth + 1);
        emitTri(ax, az, mx, mz, cx, cz, depth + 1);
      } else {
        const mx = (cx + ax) * 0.5;
        const mz = (cz + az) * 0.5;
        emitTri(ax, az, bx, bz, mx, mz, depth + 1);
        emitTri(mx, mz, bx, bz, cx, cz, depth + 1);
      }
      return;
    }
    const ya = getElev(ax, az) + POLY_ROAD_OFFSET_Y;
    const yb = getElev(bx, bz) + POLY_ROAD_OFFSET_Y;
    const yc = getElev(cx, cz) + POLY_ROAD_OFFSET_Y;
    // parsePolygon returns signedArea > 0 in (x, z); FrontSide (+Y) requires (a -> c -> b)
    positions.push(ax, ya, az, cx, yc, cz, bx, yb, bz);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uvs.push(ax / 12, az / 12, cx / 12, cz / 12, bx / 12, bz / 12);
  };

  for (const ring of roadPolys) {
    if (!Array.isArray(ring) || ring.length < 3 || ring.length > 260) continue;
    const flat = [];
    for (const p of ring) flat.push(p[0], p[1]);
    const parsed = parsePolygon(flat);
    if (!parsed) continue;
    const tris = triangulatePoly(parsed.pts);
    for (let i = 0; i < tris.length; i += 3) {
      const a = parsed.pts[tris[i]];
      const b = parsed.pts[tris[i + 1]];
      const c = parsed.pts[tris[i + 2]];
      emitTri(a[0], a[1], b[0], b[1], c[0], c[1], 0);
    }
  }

  if (!positions.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

function buildAlignedDecalGeo(cx, cz, ux, uz, width, length, yOffset) {
  const rx = -uz;
  const rz = ux;
  const hw = width * 0.5;
  const hl = length * 0.5;
  const pts = [
    [cx - rx * hw + ux * hl, cz - rz * hw + uz * hl, 0, 0],
    [cx + rx * hw + ux * hl, cz + rz * hw + uz * hl, 1, 0],
    [cx - rx * hw - ux * hl, cz - rz * hw - uz * hl, 0, 1],
    [cx + rx * hw - ux * hl, cz + rz * hw - uz * hl, 1, 1],
  ];
  const yCenter = getElev(cx, cz) + yOffset;
  const positions = [];
  const normals = [];
  const uvs = [];
  for (const [px, pz, u, v] of pts) {
    const py = yCenter * 0.7 + (getElev(px, pz) + yOffset) * 0.3;
    positions.push(px, py, pz);
    normals.push(0, 1, 0);
    uvs.push(u, v);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex([2, 3, 0, 3, 1, 0]);
  return geo;
}

export function buildTerrainRoadsAndSignals(scene, renderer, { isMobile = false, onSatelliteLoaded } = {}) {
  const maxAniso = Math.min(isMobile ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // =========================================================================
  // 1. DEM Terrain + Non-Blocking High-Res Satellite Base
  // =========================================================================
  const terrainGeo = new THREE.PlaneGeometry(W_W, W_H, DEM_W - 1, DEM_H - 1);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;
  const tUv = terrainGeo.attributes.uv;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    tPos.setY(i, getElev(x, z));
    tUv.setXY(i, x / W_W + 0.5, z / W_H + 0.5);
  }
  terrainGeo.computeVertexNormals();

  const phData = new Uint8Array([92, 98, 92, 255, 86, 94, 88, 255, 88, 96, 86, 255, 92, 98, 92, 255]);
  const phTex = new THREE.DataTexture(phData, 2, 2);
  phTex.colorSpace = THREE.SRGBColorSpace;
  phTex.needsUpdate = true;

  const terrainMat = new THREE.MeshStandardMaterial({
    map: phTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);

  const satImg = new Image();
  satImg.decoding = 'async';
  satImg.onload = () => {
    const satTex = new THREE.Texture(satImg);
    satTex.flipY = false;
    satTex.colorSpace = THREE.SRGBColorSpace;
    satTex.anisotropy = Math.min(8, maxAniso);
    satTex.needsUpdate = true;
    terrainMat.map = satTex;
    terrainMat.needsUpdate = true;
    phTex.dispose();
    if (onSatelliteLoaded) onSatelliteLoaded(satImg);
  };
  satImg.src = './assets/satellite.jpg';

  // =========================================================================
  // 2. Shared Korean Road Materials Cache (2/4/6/8-Lane + Bus Lanes + 1-Way)
  // =========================================================================
  const roadMatCache = new Map();
  const getRoadMaterial = (edge) => {
    const lanes = Math.max(1, Math.min(8, Number(edge.lanes) || 4));
    const oneWay = Boolean(edge.oneWay);
    const busLane = !oneWay && Boolean(edge.busLane) && lanes >= 6;
    const busLaneType = busLane ? edge.busLaneType || 'curb' : 'none';
    const key = `${lanes}_${oneWay ? '1w' : '2w'}_${busLaneType}`;
    if (roadMatCache.has(key)) return roadMatCache.get(key);

    const tex = createKoreanRoadTexture({ lanes, busLane, busLaneType, oneWay }, maxAniso);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.78,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    roadMatCache.set(key, mat);
    return mat;
  };

  const plainAsphaltTex = createPlainAsphaltTexture(maxAniso);
  plainAsphaltTex.repeat.set(3, 3);
  const polyAsphaltTex = createPlainAsphaltTexture(maxAniso);
  const sidewalkTex = createSidewalkTexture(maxAniso);

  const matUrbanPolyRoad = new THREE.MeshStandardMaterial({
    map: polyAsphaltTex,
    roughness: 0.84,
    metalness: 0.03,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const matJunction = new THREE.MeshStandardMaterial({
    map: plainAsphaltTex,
    roughness: 0.80,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const matSidewalk = new THREE.MeshStandardMaterial({
    map: sidewalkTex,
    roughness: 0.86,
    metalness: 0.02,
  });

  const approachTexCache = new Map();
  const getApproachMat = (lanes, speed, oneWay) => {
    const key = `${lanes}_${speed}_${oneWay ? 1 : 0}`;
    if (approachTexCache.has(key)) return approachTexCache.get(key);
    const tex = createApproachMarkingTexture(lanes, speed, oneWay, maxAniso);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      roughness: 0.72,
      metalness: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    approachTexCache.set(key, mat);
    return mat;
  };

  // Shared traffic gantry & streetlamp geometries/materials
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.65, roughness: 0.35 });
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.25, roughness: 0.72 });
  const leftArrowTex = createLeftArrowLensTexture();

  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 64;
  glowCanvas.height = 64;
  const gCtx = glowCanvas.getContext('2d');
  const gRad = gCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  gRad.addColorStop(0, 'rgba(255,255,255,0.95)');
  gRad.addColorStop(0.38, 'rgba(255,255,255,0.45)');
  gRad.addColorStop(1, 'rgba(255,255,255,0)');
  gCtx.fillStyle = gRad;
  gCtx.fillRect(0, 0, 64, 64);
  const lensGlowTex = new THREE.CanvasTexture(glowCanvas);

  const poleGeo = new THREE.CylinderGeometry(0.16, 0.21, 6.6, 10);
  const armGeo = new THREE.CylinderGeometry(0.11, 0.13, 7.6, 8);
  armGeo.rotateZ(Math.PI / 2);
  const housingGeo = new THREE.BoxGeometry(3.05, 0.84, 0.44);
  const visorGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.32, 12, 1, true, 0, Math.PI);
  visorGeo.rotateX(Math.PI / 2);
  const lensGeo = new THREE.CircleGeometry(0.245, 16);
  const pedBoxGeo = new THREE.BoxGeometry(0.42, 0.84, 0.32);
  const pedLensGeo = new THREE.CircleGeometry(0.135, 12);
  const signGeo = new THREE.PlaneGeometry(3.8, 0.96);

  const lPoleGeo = new THREE.CylinderGeometry(0.08, 0.11, 7.6, 6);
  const lArmGeo = new THREE.BoxGeometry(0.12, 0.1, 1.8);
  const lHeadGeo = new THREE.BoxGeometry(0.32, 0.12, 0.68);
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xffd58a,
    emissiveIntensity: 0.15,
    roughness: 0.3,
  });

  // =========================================================================
  // 3. Permanent Gyeongui-Jungang / AREX Railway Corridor & Bulgwangcheon Stream
  // =========================================================================
  const fixedCorridorGroup = new THREE.Group();
  worldGroup.add(fixedCorridorGroup);

  const railCanvas = document.createElement('canvas');
  railCanvas.width = 256;
  railCanvas.height = 256;
  const rCtx = railCanvas.getContext('2d');
  rCtx.fillStyle = '#5c5852';
  rCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    rCtx.fillStyle = '#3f3a34';
    rCtx.fillRect(14, y, 228, 6);
  }
  rCtx.fillStyle = '#cbd5e1';
  for (const cx of [38, 96, 160, 218]) {
    rCtx.fillRect(cx - 12, 0, 4, 256);
    rCtx.fillRect(cx + 8, 0, 4, 256);
  }
  const railTex = new THREE.CanvasTexture(railCanvas);
  railTex.wrapS = THREE.ClampToEdgeWrapping;
  railTex.wrapT = THREE.RepeatWrapping;
  railTex.colorSpace = THREE.SRGBColorSpace;
  railTex.anisotropy = maxAniso;
  const railGeo = buildPolylineRoadGeo(SANGAM_RAIL.pts, SANGAM_RAIL.width, 0.22, 12, 0, 0);
  if (railGeo) {
    const rm = new THREE.Mesh(railGeo, new THREE.MeshStandardMaterial({ map: railTex, roughness: 0.88, metalness: 0.22 }));
    rm.receiveShadow = true;
    fixedCorridorGroup.add(rm);
  }

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x1d6a8c,
    roughness: 0.16,
    metalness: 0.55,
    envMapIntensity: 1.4,
  });
  const streamGeo = buildPolylineRoadGeo(SANGAM_STREAM.pts, SANGAM_STREAM.width, 0.18, 20, 0, 0);
  if (streamGeo) {
    const sm = new THREE.Mesh(streamGeo, waterMat);
    sm.receiveShadow = true;
    fixedCorridorGroup.add(sm);
  }

  // =========================================================================
  // 4. Dynamic Road Network Layer (Supports Instant Hot-Swap to Live VWorld Data!)
  // =========================================================================
  let roadsGroup = null;
  let disposableGeos = [];
  let disposableMats = [];
  const signalNodes = [];
  const signalNodeMap = new Map();
  let edgeMeta = [];
  const prevDistToSig = new Map();

  let simTime = 3.0;
  let lastViolationAt = 0;
  let nightBoost = 1.0;

  function computeAxisStates(tCycle) {
    if (tCycle < 13.0) return { nwse: 'green', swne: 'red', nwseRem: 13.0 - tCycle, swneRem: 18.5 - tCycle };
    if (tCycle < 15.5) return { nwse: 'yellow', swne: 'red', nwseRem: 15.5 - tCycle, swneRem: 18.5 - tCycle };
    if (tCycle < 17.5) return { nwse: 'left', swne: 'red', nwseRem: 17.5 - tCycle, swneRem: 18.5 - tCycle };
    if (tCycle < 18.5) return { nwse: 'red', swne: 'red', nwseRem: 36.0 - tCycle, swneRem: 18.5 - tCycle };
    if (tCycle < 31.5) return { nwse: 'red', swne: 'green', nwseRem: 36.0 - tCycle, swneRem: 31.5 - tCycle };
    if (tCycle < 34.0) return { nwse: 'red', swne: 'yellow', nwseRem: 36.0 - tCycle, swneRem: 34.0 - tCycle };
    if (tCycle < 35.5) return { nwse: 'red', swne: 'left', nwseRem: 36.0 - tCycle, swneRem: 35.5 - tCycle };
    return { nwse: 'red', swne: 'red', nwseRem: 36.0 - tCycle, swneRem: 36.0 - tCycle + 18.5 };
  }

  function applyLensColors(mats, phase, crossPhase) {
    const rOn = phase === 'red' || phase === 'left';
    const yOn = phase === 'yellow';
    const lOn = phase === 'left';
    const gOn = phase === 'green';
    const haloOp = Math.min(1.0, 0.55 + (nightBoost - 1.0) * 0.5);

    mats.red.color.setHex(rOn ? 0xff2b2b : 0x2a0b0b);
    mats.yellow.color.setHex(yOn ? 0xffd000 : 0x2a2006);
    mats.left.color.setHex(lOn ? 0x38ff9c : 0x162b1f);
    mats.green.color.setHex(gOn ? 0x00ff7f : 0x0a2919);

    mats.haloMatR.opacity = rOn ? haloOp : 0.0;
    mats.haloMatY.opacity = yOn ? haloOp : 0.0;
    mats.haloMatL.opacity = lOn ? haloOp : 0.0;
    mats.haloMatG.opacity = gOn ? haloOp : 0.0;

    const pedGo = crossPhase === 'red' && phase === 'green';
    mats.pedGreen.color.setHex(pedGo ? 0x00ff80 : 0x0a2919);
    mats.pedRed.color.setHex(pedGo ? 0x2a0b0b : 0xff2b2b);
  }

  function updateSignals(dt) {
    simTime = (simTime + dt) % SIGNAL_CYCLE;
    for (const sig of signalNodes) {
      const localT = (simTime + sig.phaseOffset) % SIGNAL_CYCLE;
      sig.state = computeAxisStates(localT);
      applyLensColors(sig.axisMats.nwse, sig.state.nwse, sig.state.swne);
      applyLensColors(sig.axisMats.swne, sig.state.swne, sig.state.nwse);
    }
  }

  function disposeCurrentRoads() {
    if (roadsGroup) {
      worldGroup.remove(roadsGroup);
      roadsGroup = null;
    }
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) {
      if (m.map && m.map !== leftArrowTex && m.map !== lensGlowTex) m.map.dispose();
      m.dispose();
    }
    disposableGeos = [];
    disposableMats = [];
    signalNodes.length = 0;
    signalNodeMap.clear();
    edgeMeta = [];
    prevDistToSig.clear();
  }

  /**
   * Computes incoming tangent `(ux, uz)` approaching `targetNode` along `pts`
   * (`forward === true` means `pts` ends at `targetNode`; `false` means `pts` starts at `targetNode`).
   */
  function getApproachDirection(pts, forward) {
    if (forward) {
      const end = pts[pts.length - 1];
      for (let i = pts.length - 2; i >= 0; i--) {
        const dx = end[0] - pts[i][0];
        const dz = end[1] - pts[i][1];
        const d = Math.hypot(dx, dz);
        if (d >= 10.0 || i === 0) {
          return { ux: dx / (d || 1), uz: dz / (d || 1) };
        }
      }
    } else {
      const start = pts[0];
      for (let i = 1; i < pts.length; i++) {
        const dx = start[0] - pts[i][0];
        const dz = start[1] - pts[i][1];
        const d = Math.hypot(dx, dz);
        if (d >= 10.0 || i === pts.length - 1) {
          return { ux: dx / (d || 1), uz: dz / (d || 1) };
        }
      }
    }
    return { ux: 0, uz: 1 };
  }

  function setRoadNetwork({ nodes = SANGAM_NODES, edges = SANGAM_EDGES, roadPolys = [] } = {}) {
    disposeCurrentRoads();
    roadsGroup = new THREE.Group();
    worldGroup.add(roadsGroup);

    // Optional base layer: VWorld LT_C_UPISUQ151 urban road polygons paving all alleys & corner flares
    if (Array.isArray(roadPolys) && roadPolys.length > 0) {
      const polyGeo = buildUrbanRoadPolygonsGeo(roadPolys);
      if (polyGeo) {
        disposableGeos.push(polyGeo);
        const polyMesh = new THREE.Mesh(polyGeo, matUrbanPolyRoad);
        polyMesh.receiveShadow = true;
        roadsGroup.add(polyMesh);
      }
    }

    const nodeAdj = {};
    for (const id of Object.keys(nodes)) nodeAdj[id] = [];
    for (const edge of edges) {
      if (!nodes[edge.from] || !nodes[edge.to]) continue;
      const pts =
        Array.isArray(edge.pts) && edge.pts.length >= 2
          ? edge.pts
          : [
              [nodes[edge.from].x, nodes[edge.from].z],
              [nodes[edge.to].x, nodes[edge.to].z],
            ];
      nodeAdj[edge.from].push({ to: edge.to, edge, pts, forwardToNode: false });
      nodeAdj[edge.to].push({ to: edge.from, edge, pts, forwardToNode: true });
    }

    const nodePadRadius = {};
    for (const id of Object.keys(nodes)) {
      const inc = nodeAdj[id] || [];
      const maxW = inc.reduce((m, it) => Math.max(m, it.edge.width || 12), 10);
      nodePadRadius[id] = inc.length >= 3 ? maxW * 0.58 + 2.8 : maxW * 0.48 + 0.8;
    }

    const lampPositions = [];

    for (const edge of edges) {
      const a = nodes[edge.from];
      const b = nodes[edge.to];
      if (!a || !b) continue;
      const pts =
        Array.isArray(edge.pts) && edge.pts.length >= 2
          ? edge.pts
          : [
              [a.x, a.z],
              [b.x, b.z],
            ];

      let len = 0;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        const [px, pz] = pts[i];
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
        if (i > 0) len += Math.hypot(px - pts[i - 1][0], pz - pts[i - 1][1]);
      }
      if (len < 2.0) continue;

      const padA = nodeAdj[edge.from].length >= 3 ? nodePadRadius[edge.from] * 0.76 : 0;
      const padB = nodeAdj[edge.to].length >= 3 ? nodePadRadius[edge.to] * 0.76 : 0;

      const roadMat = getRoadMaterial(edge);
      const stripGeo = buildPolylineRoadGeo(pts, edge.width, ROAD_OFFSET_Y, 16, padA * 0.42, padB * 0.42);
      if (stripGeo) {
        disposableGeos.push(stripGeo);
        const m = new THREE.Mesh(stripGeo, roadMat);
        m.receiveShadow = true;
        roadsGroup.add(m);
      }

      // Raised Korean paver sidewalks + curbs on two-way streets > 36m
      if (len > 36 && !edge.oneWay) {
        const swW = edge.lanes >= 6 ? 3.4 : edge.lanes >= 4 ? 2.5 : 1.9;
        for (const side of [-1, 1]) {
          const swGeo = buildPolylineSidewalkGeo(pts, edge.width, swW, side, padA + 2, padB + 2);
          if (swGeo) {
            disposableGeos.push(swGeo);
            const swMesh = new THREE.Mesh(swGeo, matSidewalk);
            swMesh.receiveShadow = true;
            roadsGroup.add(swMesh);
          }
        }
      }

      // Streetlamps along >=4-lane avenues
      const lampStep = isMobile ? 76 : 48;
      if (len > 55 && edge.lanes >= 4 && lampPositions.length < (isMobile ? 220 : 520)) {
        const prep = prepareDensePolyline(pts, padA + 16, padB + 16, lampStep);
        if (prep) {
          const frames = computeMiterFrames(prep.pts);
          const lampOff = edge.width * 0.5 + 1.1;
          for (let i = 0; i < prep.pts.length; i++) {
            const [lx, lz] = prep.pts[i];
            const { unitRx: rx, unitRz: rz } = frames[i];
            lampPositions.push({
              x: lx + rx * lampOff,
              z: lz + rz * lampOff,
              yaw: Math.atan2(-rx, -rz),
            });
            if (!isMobile && edge.lanes >= 6) {
              lampPositions.push({
                x: lx - rx * lampOff,
                z: lz - rz * lampOff,
                yaw: Math.atan2(rx, rz),
              });
            }
          }
        }
      }

      edgeMeta.push({ edge, pts, len, minX, maxX, minZ, maxZ });
    }

    // Build intersection discs, crosswalks, stop lines, arrows, and 4-lens Korean traffic signals
    let sigIdx = 0;
    for (const [nodeId, node] of Object.entries(nodes)) {
      const inc = nodeAdj[nodeId];
      if (!inc || inc.length < 2) continue;

      const padR = nodePadRadius[nodeId];
      const discGeo = new THREE.CircleGeometry(padR, 20);
      discGeo.rotateX(-Math.PI / 2);
      const dPos = discGeo.attributes.position;
      const baseY = getElev(node.x, node.z) + JUNCTION_OFFSET_Y;
      for (let i = 0; i < dPos.count; i++) {
        const px = node.x + dPos.getX(i);
        const pz = node.z + dPos.getZ(i);
        dPos.setY(i, baseY * 0.72 + (getElev(px, pz) + JUNCTION_OFFSET_Y) * 0.28);
      }
      discGeo.computeVertexNormals();
      disposableGeos.push(discGeo);
      const discMesh = new THREE.Mesh(discGeo, matJunction);
      discMesh.position.set(node.x, 0, node.z);
      discMesh.receiveShadow = true;
      roadsGroup.add(discMesh);

      if (!node.signal) continue;

      const makeLensMats = () => {
        const m = {
          red: new THREE.MeshBasicMaterial({ color: 0x2b0a0a }),
          yellow: new THREE.MeshBasicMaterial({ color: 0x2b2005 }),
          left: new THREE.MeshBasicMaterial({ map: leftArrowTex, color: 0x1a2e22 }),
          green: new THREE.MeshBasicMaterial({ color: 0x092919 }),
          pedRed: new THREE.MeshBasicMaterial({ color: 0x2b0a0a }),
          pedGreen: new THREE.MeshBasicMaterial({ color: 0x092919 }),
          haloMatR: new THREE.SpriteMaterial({ map: lensGlowTex, color: 0xff3b30, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }),
          haloMatY: new THREE.SpriteMaterial({ map: lensGlowTex, color: 0xffcc00, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }),
          haloMatL: new THREE.SpriteMaterial({ map: lensGlowTex, color: 0x10ff80, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }),
          haloMatG: new THREE.SpriteMaterial({ map: lensGlowTex, color: 0x00ff75, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }),
        };
        disposableMats.push(
          m.red, m.yellow, m.left, m.green, m.pedRed, m.pedGreen,
          m.haloMatR, m.haloMatY, m.haloMatL, m.haloMatG
        );
        return m;
      };

      const axisMats = {
        nwse: makeLensMats(),
        swne: makeLensMats(),
      };

      const approaches = [];
      const placedDirs = [];

      for (const { to, edge, pts, forwardToNode } of inc) {
        // Skip outgoing-only arm on a 1-way street
        if (edge.oneWay && !forwardToNode) continue;

        let armLen = 0;
        for (let k = 1; k < pts.length; k++) {
          armLen += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
        }
        if (armLen < 24) continue;

        const { ux, uz } = getApproachDirection(pts, forwardToNode);
        // Avoid duplicate overlapping approach decals if two parallel links meet within 18 deg
        if (placedDirs.some((d) => d.ux * ux + d.uz * uz > 0.94)) continue;
        placedDirs.push({ ux, uz });

        const rx = -uz;
        const rz = ux;
        const axis = edge.axis || 'nwse';
        const mats = axisMats[axis];

        const decalLen = 20.0;
        const decalStartDist = padR + decalLen * 0.5 - 0.8;
        const dcx = node.x - ux * decalStartDist;
        const dcz = node.z - uz * decalStartDist;
        const decalGeo = buildAlignedDecalGeo(dcx, dcz, ux, uz, Math.max(6, edge.width - 0.5), decalLen, MARKING_OFFSET_Y + 0.03);
        disposableGeos.push(decalGeo);
        const decalMesh = new THREE.Mesh(decalGeo, getApproachMat(edge.lanes, edge.speed, edge.oneWay));
        decalMesh.renderOrder = 4;
        roadsGroup.add(decalMesh);

        const stopLineDist = padR + 5.2;
        approaches.push({
          from: to,
          axis,
          ux,
          uz,
          stopLineDist,
          roadName: edge.name,
          speed: edge.speed,
          width: edge.width,
        });

        // 4-Lens Korean Horizontal Cantilevered Traffic Light Gantry
        const gantryDistAhead = padR + 1.8;
        const poleSideOff = edge.width * 0.5 + 1.4;
        const px = node.x + ux * gantryDistAhead + rx * poleSideOff;
        const pz = node.z + uz * gantryDistAhead + rz * poleSideOff;
        const py = getElev(px, pz) + ROAD_OFFSET_Y;

        const gantry = new THREE.Group();
        gantry.position.set(px, py, pz);
        gantry.rotation.y = Math.atan2(-ux, -uz);

        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.y = 3.3;
        gantry.add(pole);

        const cantLen = Math.min(8.6, edge.width * 0.48 + 2.0);
        const arm = new THREE.Mesh(armGeo, poleMat);
        arm.scale.x = cantLen / 7.6;
        arm.position.set(-cantLen * 0.5, 6.25, 0);
        gantry.add(arm);

        const boxX = -cantLen * 0.64;
        const box = new THREE.Mesh(housingGeo, housingMat);
        box.position.set(boxX, 5.9, 0.20);
        gantry.add(box);

        const lensSpecs = [
          { x: -1.02, mat: mats.red, halo: mats.haloMatR },
          { x: -0.34, mat: mats.yellow, halo: mats.haloMatY },
          { x:  0.34, mat: mats.left, halo: mats.haloMatL },
          { x:  1.02, mat: mats.green, halo: mats.haloMatG },
        ];
        for (const ls of lensSpecs) {
          const lens = new THREE.Mesh(lensGeo, ls.mat);
          lens.position.set(boxX + ls.x, 5.9, 0.44);
          gantry.add(lens);
          const visor = new THREE.Mesh(visorGeo, housingMat);
          visor.position.set(boxX + ls.x, 5.9, 0.52);
          gantry.add(visor);
          const halo = new THREE.Sprite(ls.halo);
          halo.scale.set(1.55, 1.55, 1);
          halo.position.set(boxX + ls.x, 5.9, 0.58);
          gantry.add(halo);
        }

        if (!isMobile || sigIdx % 2 === 0) {
          const signTex = createKoreanStreetSignTexture(edge.name, node.name);
          const signMat = new THREE.MeshStandardMaterial({
            map: signTex,
            roughness: 0.38,
            metalness: 0.08,
            emissiveMap: signTex,
            emissive: 0xffffff,
            emissiveIntensity: 0.42,
          });
          disposableMats.push(signMat);
          const signMesh = new THREE.Mesh(signGeo, signMat);
          signMesh.position.set(-cantLen * 0.24, 6.85, 0.18);
          gantry.add(signMesh);
        }

        const pedBox = new THREE.Mesh(pedBoxGeo, housingMat);
        pedBox.position.set(-0.24, 2.95, 0.14);
        gantry.add(pedBox);
        const pedRed = new THREE.Mesh(pedLensGeo, mats.pedRed);
        pedRed.position.set(-0.24, 3.16, 0.32);
        gantry.add(pedRed);
        const pedGreen = new THREE.Mesh(pedLensGeo, mats.pedGreen);
        pedGreen.position.set(-0.24, 2.74, 0.32);
        gantry.add(pedGreen);

        roadsGroup.add(gantry);
      }

      const sigObj = {
        id: nodeId,
        name: node.name,
        x: node.x,
        z: node.z,
        padR,
        phaseOffset: (sigIdx * 4.5) % SIGNAL_CYCLE,
        axisMats,
        approaches,
        state: { nwse: 'green', swne: 'red', nwseRem: 13, swneRem: 18 },
      };
      signalNodes.push(sigObj);
      signalNodeMap.set(nodeId, sigObj);
      sigIdx++;
    }

    // Instanced Seoul Streetlamps
    const lampCount = lampPositions.length;
    if (lampCount > 0) {
      const poleInst = new THREE.InstancedMesh(lPoleGeo, poleMat, lampCount);
      const armInst = new THREE.InstancedMesh(lArmGeo, poleMat, lampCount);
      const headInst = new THREE.InstancedMesh(lHeadGeo, lampHeadMat, lampCount);
      const dummy = new THREE.Object3D();

      for (let i = 0; i < lampCount; i++) {
        const lp = lampPositions[i];
        const y = getElev(lp.x, lp.z) + ROAD_OFFSET_Y;

        dummy.position.set(lp.x, y + 3.8, lp.z);
        dummy.rotation.set(0, lp.yaw, 0);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i, dummy.matrix);

        const fx = Math.sin(lp.yaw);
        const fz = Math.cos(lp.yaw);
        dummy.position.set(lp.x + fx * 0.85, y + 7.55, lp.z + fz * 0.85);
        dummy.updateMatrix();
        armInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(lp.x + fx * 1.65, y + 7.48, lp.z + fz * 1.65);
        dummy.updateMatrix();
        headInst.setMatrixAt(i, dummy.matrix);
      }
      poleInst.instanceMatrix.needsUpdate = true;
      armInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;
      roadsGroup.add(poleInst, armInst, headInst);
    }

    updateSignals(0);
  }

  // Build baseline verified 63-edge Sangam DMC road network immediately (0ms wait)
  setRoadNetwork({ nodes: SANGAM_NODES, edges: SANGAM_EDGES, roadPolys: [] });

  function getSignalState(nodeId, axis) {
    const sig = signalNodeMap.get(nodeId);
    if (!sig) return { phase: 'green', rem: 99 };
    return {
      phase: sig.state[axis] || 'green',
      rem: axis === 'nwse' ? sig.state.nwseRem : sig.state.swneRem,
    };
  }

  function distToPolylineSq(x, z, pts) {
    let best = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const d = distToSegmentSq(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      if (d < best) best = d;
    }
    return best;
  }

  function getDriverNavigationInfo(x, z, yaw, speedMs) {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);

    let bestRoad = null;
    let bestDistSq = Infinity;
    for (const em of edgeMeta) {
      const pad = em.edge.width + 18;
      if (x < em.minX - pad || x > em.maxX + pad || z < em.minZ - pad || z > em.maxZ + pad) continue;
      const dSq = distToPolylineSq(x, z, em.pts);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestRoad = em.edge;
      }
    }
    const onRoad = bestRoad && bestDistSq < (bestRoad.width * 0.75) ** 2;

    let upcoming = null;
    let bestAheadDist = 135;
    let redLightViolation = null;

    for (const sig of signalNodes) {
      const dx = sig.x - x;
      const dz = sig.z - z;
      const dist = Math.hypot(dx, dz);
      if (dist > 140) {
        prevDistToSig.delete(sig.id);
        continue;
      }

      let bestApp = null;
      let bestAlign = 0.65;
      for (const app of sig.approaches) {
        const align = fwdX * app.ux + fwdZ * app.uz;
        if (align > bestAlign) {
          bestAlign = align;
          bestApp = app;
        }
      }

      if (bestApp) {
        const along = dx * bestApp.ux + dz * bestApp.uz;
        const lateral = Math.abs(-dx * bestApp.uz + dz * bestApp.ux);
        const distToStop = along - bestApp.stopLineDist;
        const sigPhase = sig.state[bestApp.axis];
        const sigRem = bestApp.axis === 'nwse' ? sig.state.nwseRem : sig.state.swneRem;

        if (lateral < bestApp.width * 0.75) {
          const prev = prevDistToSig.get(sig.id);
          if (
            prev !== undefined &&
            prev > 0.5 &&
            distToStop <= 0.5 &&
            distToStop > -8.0 &&
            sigPhase === 'red' &&
            speedMs > 3.5 &&
            performance.now() - lastViolationAt > 4000
          ) {
            lastViolationAt = performance.now();
            redLightViolation = { name: sig.name, road: bestApp.roadName };
          }
          prevDistToSig.set(sig.id, distToStop);

          if (distToStop > -3 && distToStop < bestAheadDist) {
            bestAheadDist = distToStop;
            upcoming = {
              id: sig.id,
              name: sig.name,
              dist: Math.max(0, Math.round(distToStop)),
              phase: sigPhase,
              rem: Math.ceil(sigRem),
            };
          }
        }
      }
    }

    return {
      roadName: onRoad ? bestRoad.name : '상암 DMC 구역',
      speedLimit: onRoad ? bestRoad.speed : 50,
      lanes: onRoad ? bestRoad.lanes : 0,
      onRoad,
      upcoming,
      redLightViolation,
    };
  }

  function getRoadSurfaceElev(x, z) {
    const base = getElev(x, z);
    for (const em of edgeMeta) {
      const halfW = em.edge.width * 0.54;
      if (x < em.minX - halfW || x > em.maxX + halfW || z < em.minZ - halfW || z > em.maxZ + halfW) continue;
      if (distToPolylineSq(x, z, em.pts) <= halfW * halfW) {
        return base + ROAD_OFFSET_Y + 0.02;
      }
    }
    return base + 0.04;
  }

  function setNightFactor(nf) {
    nightBoost = 1.0 + nf * 0.85;
    lampHeadMat.emissiveIntensity = 0.12 + nf * 3.4;
    updateSignals(0);
  }

  return {
    group: worldGroup,
    signalNodes,
    setRoadNetwork,
    updateSignals,
    getSignalState,
    getDriverNavigationInfo,
    getRoadSurfaceElev,
    setNightFactor,
  };
}
