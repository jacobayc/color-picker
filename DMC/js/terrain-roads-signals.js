/**
 * Sangam DMC Terrain + Multi-Lane Curved Korean Roads (2/4/6/8-Lane & Median/Curb Bus Lanes & 1-Way)
 * + VWorld Live Road Hot-Swap Engine (LT_L_MOCTLINK + LT_P_MOCTNODE + LT_C_UPISUQ151)
 * + Authentic Korean Pavement Markings + Working 4-Lens Horizontal Traffic Signal Gantries
 * + Gyeongui-Jungang/AREX Railway + Bulgwangcheon Stream.
 */
import * as THREE from 'three';
import { W_W, W_H, DEM_W, DEM_H, DEM, getElev, distToSegmentSq, parsePolygon, triangulatePoly } from './geo-utils.js';
import { SANGAM_NODES, SANGAM_EDGES, SANGAM_RAIL, SANGAM_STREAM } from '../data/sangam-roads.js';

const POLY_ROAD_OFFSET_Y = 0.24;
const ROAD_OFFSET_Y = 0.34;
const JUNCTION_OFFSET_Y = 0.37;
const MARKING_OFFSET_Y = 0.41;
const SIGNAL_CYCLE = 36.0;

// Deterministic fast noise for asphalt aggregate
function hash2(x, y) {
  let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Generates ultra-crisp 1024x1024 POT Korean road asphalt texture supporting:
 *  - 2, 4, 6, 8 two-way lanes (single yellow centerline for 2-lane, double yellow for >=4-lane)
 *  - Seoul curb blue bus-only lanes (`busLane && busLaneType !== 'median'`) + white 버스전용 stencil
 *  - Seoul median central blue bus-only lanes (`busLane && busLaneType === 'median'`, e.g. 수색로!)
 *  - 1-way roads & ramps (`oneWay === true`: white edge lines + dashed white lanes, no yellow centerline)
 */
function createKoreanRoadTexture({ lanes = 4, busLane = false, busLaneType = 'curb', oneWay = false }, maxAniso) {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');

  const totalLanes = Math.max(1, Math.min(8, lanes));

  // 1. Rich realistic weathered Seoul asphalt aggregate + subtle dual wheel-track wear + edge curb shadow
  const imgData = ctx.createImageData(S, S);
  const d = imgData.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n1 = hash2(x, y);
      const n2 = hash2(x >> 2, y >> 2);
      const n3 = hash2(x >> 4, y >> 4);
      const u = x / S;
      const lanePos = Math.abs(((u * totalLanes) % 1) - 0.5) * 2;
      const tireWear = Math.exp(-((lanePos - 0.36) ** 2) * 26) * 9.5;
      const edgeAO = (u < 0.03 ? (0.03 - u) / 0.03 : u > 0.97 ? (u - 0.97) / 0.03 : 0) * 16;
      const base = 60 + (n1 - 0.5) * 16 + (n2 - 0.5) * 10 + (n3 - 0.5) * 6 - tireWear - edgeAO;
      const idx = (y * S + x) * 4;
      d[idx] = Math.max(30, Math.min(104, base));
      d[idx + 1] = Math.max(32, Math.min(107, base + 2));
      d[idx + 2] = Math.max(36, Math.min(114, base + 6));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Subtle asphalt transverse expansion seam
  ctx.fillStyle = 'rgba(20, 24, 30, 0.32)';
  ctx.fillRect(0, Math.round(S * 0.5), S, 3);

  // 2. Solid crisp white shoulder edge lines
  ctx.fillStyle = '#edf1f7';
  ctx.fillRect(Math.round(S * 0.022), 0, 10, S);
  ctx.fillRect(Math.round(S * 0.978) - 10, 0, 10, S);

  if (oneWay) {
    const usableW = S * 0.944;
    const x0 = S * 0.028;
    const lw = usableW / totalLanes;
    ctx.fillStyle = '#f1f5f9';
    for (let l = 1; l < totalLanes; l++) {
      const lx = Math.round(x0 + l * lw);
      ctx.fillRect(lx - 5, 56, 10, 210);
      ctx.fillRect(lx - 5, 568, 10, 210);
    }
  } else if (totalLanes <= 2) {
    // Korean 2-lane local/collector street: crisp single solid yellow centerline
    ctx.fillStyle = '#f8c318';
    ctx.fillRect(S / 2 - 6, 0, 12, S);
  } else {
    // Korean >=4-lane arterial road: crisp double yellow solid centerline
    ctx.fillStyle = '#f8c318';
    ctx.fillRect(S / 2 - 14, 0, 9, S);
    ctx.fillRect(S / 2 + 5, 0, 9, S);

    const halfLanes = Math.max(2, Math.floor(totalLanes / 2));
    const usableHalf = S * 0.452;
    const laneW = usableHalf / halfLanes;
    const isMedianBus = busLane && busLaneType === 'median';
    const isCurbBus = busLane && busLaneType !== 'median';

    const drawBusStencil = (cx, flip) => {
      ctx.save();
      ctx.translate(cx, S * 0.52);
      if (flip) ctx.rotate(Math.PI);
      ctx.fillStyle = 'rgba(232, 244, 255, 0.84)';
      ctx.font = '900 32px "Pretendard", "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.scale(0.82, 1.85);
      ctx.fillText('버스전용', 0, 0);
      ctx.restore();
    };

    // Crisp Seoul blue bus-only lane wash + 버스전용 pavement stencil
    if (isMedianBus) {
      ctx.fillStyle = 'rgba(29, 124, 242, 0.24)';
      ctx.fillRect(Math.round(S / 2 - laneW - 14), 0, Math.round(laneW - 2), S);
      ctx.fillRect(Math.round(S / 2 + 16), 0, Math.round(laneW - 2), S);
      drawBusStencil(S / 2 - laneW * 0.5 - 14, true);
      drawBusStencil(S / 2 + laneW * 0.5 + 14, false);
    } else if (isCurbBus) {
      ctx.fillStyle = 'rgba(29, 124, 242, 0.21)';
      ctx.fillRect(Math.round(S * 0.032), 0, Math.round(laneW - 14), S);
      ctx.fillRect(Math.round(S * 0.968 - laneW + 14), 0, Math.round(laneW - 14), S);
      drawBusStencil(S * 0.032 + laneW * 0.46, true);
      drawBusStencil(S * 0.968 - laneW * 0.46, false);
    }

    for (const side of [-1, 1]) {
      for (let l = 1; l < halfLanes; l++) {
        const lx = Math.round(S / 2 + side * (l * laneW + 14));
        const isBlueLine = (isMedianBus && l === 1) || (isCurbBus && l === halfLanes - 1);
        if (isBlueLine) {
          ctx.fillStyle = '#2082f6';
          ctx.fillRect(lx - 8, 0, 6, S);
          ctx.fillRect(lx + 2, 0, 6, S);
        } else {
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(lx - 5, 56, 10, 210);
          ctx.fillRect(lx - 5, 568, 10, 210);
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

/**
 * Generates a high-frequency seamless 512x512 Seoul architectural granite plaza paver texture
 * blended onto the Sangam ground terrain so ground next to roads looks crisp instead of blurry satellite mud.
 */
function createUrbanGroundDetailTexture(maxAniso) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');

  // Fine mineral granite grain base
  const img = ctx.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n1 = hash2(x, y);
      const n2 = hash2(x >> 2, y >> 2);
      const tx = x >> 6;
      const ty = y >> 6;
      const tileTone = (hash2(tx * 17 + 3, ty * 31 + 7) - 0.5) * 26;
      const warmTint = ((tx + ty) % 3 === 0) ? 5 : -2;
      const v = 204 + tileTone + (n1 - 0.5) * 24 + (n2 - 0.5) * 14;
      const i = (y * S + x) * 4;
      d[i] = Math.max(145, Math.min(246, v + warmTint));
      d[i + 1] = Math.max(148, Math.min(248, v + warmTint * 0.5));
      d[i + 2] = Math.max(150, Math.min(250, v - warmTint * 0.4 + 3));
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle architectural Seoul granite plaza joint grid (64px ≈ 1.75m stone slabs + running bond offset)
  ctx.strokeStyle = 'rgba(58, 68, 82, 0.30)';
  ctx.lineWidth = 2;
  for (let y = 0; y < S; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
    const xOff = ((y / 64) % 2) * 32;
    for (let x = xOff; x < S; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 64);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1;
  for (let y = 2; y < S; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates authentic Korean blue overhead highway/arterial directional sign (도로표지판).
 */
function createOverheadKoreanSignTexture(roadName) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d');

  // Official Korean urban arterial sign blue (#005eb8)
  ctx.fillStyle = '#005bb5';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 1004, 236);

  // Subtle divider line
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(510, 26, 4, 204);

  const nm = roadName || '성암로';
  const leftLabel = nm.includes('수색') ? '수색 · 은평' : nm.includes('월드컵') ? '월드컵경기장' : 'MBC · SBS · YTN';
  const rightLabel = nm.includes('수색') ? '디지털미디어시티역' : nm.includes('가양') ? '가양대교 · 김포공항' : '상암 DMC · CJ ENM';

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 46px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.fillText(`↑  ${leftLabel}`, 260, 104);
  ctx.fillText(`${rightLabel}  ↗`, 766, 104);

  ctx.fillStyle = '#dbeafe';
  ctx.font = '700 28px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.fillText(nm, 260, 180);
  ctx.fillText('SANGAM DIGITAL MEDIA CITY', 766, 180);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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
      const v = 46 + (hash2(x, y) - 0.5) * 14 + (hash2(x >> 2, y >> 2) - 0.5) * 9;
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
  ctx.fillStyle = '#c5cbd4';
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(78, 88, 102, 0.36)';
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
  // Light granite curb stone + Korean yellow tactile paving (점자블록)
  ctx.fillStyle = '#dde2e8';
  ctx.fillRect(0, 0, 22, S);
  ctx.fillStyle = '#f2c122';
  ctx.fillRect(42, 0, 16, S);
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
 * Builds a smooth terrain-hugging curved road ribbon mesh along `rawPts` using a 3-point cross-section
 * (left edge, crown center, right edge) + modest grounded curb skirts so roads follow Sangam hills
 * continuously with ZERO vertical cliffs and ZERO terrain poke-through.
 */
function buildPolylineRoadGeo(rawPts, width, yOffset, uTileLen = 16, padStart = 0, padEnd = 0) {
  const prep = prepareDensePolyline(rawPts, padStart, padEnd, 6.5);
  if (!prep) return null;
  const { pts, dists } = prep;
  const frames = computeMiterFrames(pts);
  const halfW = width * 0.5;
  const n = pts.length;

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < n; i++) {
    const cx = pts[i][0];
    const cz = pts[i][1];
    const { rx, rz, unitRx, unitRz } = frames[i];
    const lx = cx - rx * halfW;
    const lz = cz - rz * halfW;
    const rpx = cx + rx * halfW;
    const rpz = cz + rz * halfW;

    const eL = getElev(lx, lz);
    const eC = getElev(cx, cz);
    const eR = getElev(rpx, rpz);
    // Keep cross-slope gentle and ensure center crown never dips below chord between edges
    const yL = eL + yOffset;
    const yR = eR + yOffset;
    const yC = Math.max(eC, (eL + eR) * 0.5) + yOffset + 0.02;
    const vCoord = dists[i] / uTileLen;

    // 5 vertices per cross-section: [0]=left skirt, [1]=left edge, [2]=center crown, [3]=right edge, [4]=right skirt
    positions.push(
      lx, yL - 0.50, lz,
      lx, yL, lz,
      cx, yC, cz,
      rpx, yR, rpz,
      rpx, yR - 0.50, rpz
    );
    normals.push(
      -unitRx, 0.25, -unitRz,
      0, 1, 0,
      0, 1, 0,
      0, 1, 0,
      unitRx, 0.25, unitRz
    );
    uvs.push(
      0.01, vCoord,
      0.0, vCoord,
      0.5, vCoord,
      1.0, vCoord,
      0.99, vCoord
    );

    if (i < n - 1) {
      const b0 = i * 5;
      const b1 = (i + 1) * 5;
      // Left curb skirt
      indices.push(b0, b0 + 1, b1, b0 + 1, b1 + 1, b1);
      // Left half road surface (+Y)
      indices.push(b0 + 1, b0 + 2, b1 + 1, b0 + 2, b1 + 2, b1 + 1);
      // Right half road surface (+Y)
      indices.push(b0 + 2, b0 + 3, b1 + 2, b0 + 3, b1 + 3, b1 + 2);
      // Right curb skirt
      indices.push(b0 + 3, b0 + 4, b1 + 3, b0 + 4, b1 + 4, b1 + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  return geo;
}

/**
 * Builds raised sidewalk + granite curb strip along one side of a curved polyline road.
 * Automatically skips any segment that overlaps another road carriageway or intersection
 * so sidewalks NEVER form walls cutting across intersections or side streets.
 */
function buildPolylineSidewalkGeo(rawPts, roadWidth, swWidth, sideSign, padStart, padEnd, isBlockedFn = null) {
  const prep = prepareDensePolyline(rawPts, padStart, padEnd, 8.0);
  if (!prep || prep.totalLen < 4.0) return null;
  const { pts, dists } = prep;
  const frames = computeMiterFrames(pts);

  const halfW = roadWidth * 0.5;
  const innerOff = halfW + 0.04;
  const outerOff = innerOff + swWidth;

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const sampleCoords = [];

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
    const eIn = getElev(ix, iz);
    const eOut = getElev(ox, oz);
    const yIn = eIn + ROAD_OFFSET_Y + 0.14;
    const yOut = Math.max(eOut + ROAD_OFFSET_Y + 0.12, yIn - 0.18);
    const vCoord = dists[i] / 6.0;

    sampleCoords.push({ ix, iz, ox, oz, mx: (ix + ox) * 0.5, mz: (iz + oz) * 0.5 });

    // 4 vertices: [0]=inner curb bottom, [1]=inner curb top, [2]=outer sidewalk top, [3]=outer skirt bottom
    positions.push(
      ix, yIn - 0.34, iz,
      ix, yIn, iz,
      ox, yOut, oz,
      ox, yOut - 0.48, oz
    );
    normals.push(
      -urx, 0.2, -urz,
      0, 1, 0,
      0, 1, 0,
      urx, 0.2, urz
    );
    uvs.push(
      0, vCoord,
      0.06, vCoord,
      0.96, vCoord,
      1.0, vCoord
    );

    if (i < pts.length - 1) {
      // Skip emitting quad if either endpoint or midpoint overlaps another road or intersection!
      if (isBlockedFn) {
        const s0 = sampleCoords[i];
        const nxPt = pts[i + 1];
        const nrx = frames[i + 1].rx * sideSign;
        const nrz = frames[i + 1].rz * sideSign;
        const nix = nxPt[0] + nrx * innerOff;
        const niz = nxPt[1] + nrz * innerOff;
        const nox = nxPt[0] + nrx * outerOff;
        const noz = nxPt[1] + nrz * outerOff;
        const qmx = (s0.mx + (nix + nox) * 0.5) * 0.5;
        const qmz = (s0.mz + (niz + noz) * 0.5) * 0.5;
        if (
          isBlockedFn(s0.ix, s0.iz) ||
          isBlockedFn(s0.ox, s0.oz) ||
          isBlockedFn(nix, niz) ||
          isBlockedFn(nox, noz) ||
          isBlockedFn(qmx, qmz)
        ) {
          continue;
        }
      }
      const b0 = i * 4;
      const b1 = (i + 1) * 4;
      if (sideSign > 0) {
        indices.push(b0, b0 + 1, b1, b0 + 1, b1 + 1, b1);
        indices.push(b0 + 1, b0 + 2, b1 + 1, b0 + 2, b1 + 2, b1 + 1);
        indices.push(b0 + 2, b0 + 3, b1 + 2, b0 + 3, b1 + 3, b1 + 2);
      } else {
        indices.push(b0, b1, b0 + 1, b0 + 1, b1, b1 + 1);
        indices.push(b0 + 1, b1 + 1, b0 + 2, b0 + 2, b1 + 1, b1 + 2);
        indices.push(b0 + 2, b1 + 2, b0 + 3, b0 + 3, b1 + 2, b1 + 3);
      }
    }
  }

  if (indices.length === 0) return null;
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
  const fx = cx + ux * hl;
  const fz = cz + uz * hl;
  const bx = cx - ux * hl;
  const bz = cz - uz * hl;
  const pts = [
    [fx - rx * hw, fz - rz * hw, 0, 0],
    [fx + rx * hw, fz + rz * hw, 1, 0],
    [bx - rx * hw, bz - rz * hw, 0, 1],
    [bx + rx * hw, bz + rz * hw, 1, 1],
  ];
  const positions = [];
  const normals = [];
  const uvs = [];
  for (const [px, pz, u, v] of pts) {
    const py = getElev(px, pz) + yOffset + 0.04;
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
  const maxAniso = Math.min(isMobile ? 8 : 16, renderer.capabilities.getMaxAnisotropy());
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // =========================================================================
  // 1. DEM Terrain + Crisp Tiled Urban Plaza / Park Detail + Satellite Macro Albedo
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

  const phData = new Uint8Array([148, 154, 162, 255, 142, 148, 156, 255, 144, 150, 158, 255, 148, 154, 162, 255]);
  const phTex = new THREE.DataTexture(phData, 2, 2);
  phTex.colorSpace = THREE.SRGBColorSpace;
  phTex.needsUpdate = true;

  const urbanDetailTex = createUrbanGroundDetailTexture(maxAniso);

  const terrainMat = new THREE.MeshStandardMaterial({
    map: phTex,
    roughness: 0.90,
    metalness: 0.02,
  });
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetailMap = { value: urbanDetailTex };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTerrainWorldXZ;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvec4 dmcWp = modelMatrix * vec4(transformed, 1.0);\nvTerrainWorldXZ = dmcWp.xz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uDetailMap;\nvarying vec2 vTerrainWorldXZ;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 detPaver = texture2D(uDetailMap, vTerrainWorldXZ / 14.0).rgb;
        float isParkGreen = smoothstep(0.008, 0.065, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
        vec3 crispUrban = vec3(0.30, 0.33, 0.37) * (0.72 + detPaver * 0.44);
        vec3 urbanMix = mix(crispUrban, diffuseColor.rgb * (0.76 + detPaver * 0.40), 0.32);
        vec3 parkMix = mix(diffuseColor.rgb, vec3(0.11, 0.27, 0.09), 0.52) * (0.78 + detPaver * 0.38);
        diffuseColor.rgb = mix(urbanMix, parkMix, isParkGreen);`
      );
  };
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
  let drivableMeshes = [];
  const signalNodes = [];
  const signalNodeMap = new Map();
  let edgeMeta = [];
  const prevDistToSig = new Map();
  const surfRaycaster = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const rayDown = new THREE.Vector3(0, -1, 0);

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
    drivableMeshes = [];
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
    const junctionPads = [];
    for (const id of Object.keys(nodes)) {
      const inc = nodeAdj[id] || [];
      const maxW = inc.reduce((m, it) => Math.max(m, it.edge.width || 12), 10);
      nodePadRadius[id] = inc.length >= 3 ? maxW * 0.58 + 2.8 : maxW * 0.48 + 0.8;
      if (inc.length >= 3) {
        const padClear = nodePadRadius[id] + 2.2;
        junctionPads.push({ x: nodes[id].x, z: nodes[id].z, rSq: padClear * padClear });
      }
    }

    // Precompute all road carriageway footprints so sidewalks cleanly cut out at every cross-street and junction!
    const allRoadFootprints = [];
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
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        const [px, pz] = pts[i];
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
      const clearR = (edge.width || 12) * 0.5 + 1.5;
      allRoadFootprints.push({ edge, pts, clearR, clearRSq: clearR * clearR, minX, maxX, minZ, maxZ });
    }

    const makeSidewalkBlocker = (selfEdge) => (x, z) => {
      for (let i = 0; i < junctionPads.length; i++) {
        const jp = junctionPads[i];
        const dx = x - jp.x;
        const dz = z - jp.z;
        if (dx * dx + dz * dz < jp.rSq) return true;
      }
      for (let i = 0; i < allRoadFootprints.length; i++) {
        const fp = allRoadFootprints[i];
        if (fp.edge === selfEdge) continue;
        if (x < fp.minX - fp.clearR || x > fp.maxX + fp.clearR || z < fp.minZ - fp.clearR || z > fp.maxZ + fp.clearR) continue;
        if (distToPolylineSq(x, z, fp.pts) < fp.clearRSq) return true;
      }
      return false;
    };

    const lampPositions = [];
    const overheadSignSpecs = [];
    const busShelterSpecs = [];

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

      // Deterministic lane-priority Y layering (wider arterials sit cleanly above narrower streets -> zero Z-fighting)
      const edgeY = ROAD_OFFSET_Y + Math.min(8, edge.lanes || 4) * 0.004;
      const roadMat = getRoadMaterial(edge);
      const stripGeo = buildPolylineRoadGeo(pts, edge.width, edgeY, 18, padA * 0.42, padB * 0.42);
      if (stripGeo) {
        disposableGeos.push(stripGeo);
        const m = new THREE.Mesh(stripGeo, roadMat);
        m.receiveShadow = true;
        roadsGroup.add(m);
        m.updateMatrixWorld(true);
        const bb = stripGeo.boundingBox;
        drivableMeshes.push({
          mesh: m,
          minX: bb.min.x - 0.5,
          maxX: bb.max.x + 0.5,
          minZ: bb.min.z - 0.5,
          maxZ: bb.max.z + 0.5,
        });
      }

      // Raised Korean paver sidewalks + granite curbs + yellow braille strips (auto-cut at cross-streets & junctions!)
      if (len > 24 && (!edge.oneWay || edge.lanes >= 2)) {
        const swW = edge.lanes >= 6 ? 3.5 : edge.lanes >= 4 ? 2.6 : 1.9;
        const sides = edge.oneWay ? [1] : [-1, 1];
        const swBlocker = makeSidewalkBlocker(edge);
        for (const side of sides) {
          const swGeo = buildPolylineSidewalkGeo(pts, edge.width, swW, side, padA + 2, padB + 2, swBlocker);
          if (swGeo) {
            swGeo.computeBoundingBox();
            disposableGeos.push(swGeo);
            const swMesh = new THREE.Mesh(swGeo, matSidewalk);
            swMesh.receiveShadow = true;
            roadsGroup.add(swMesh);
            swMesh.updateMatrixWorld(true);
            const sbb = swGeo.boundingBox;
            drivableMeshes.push({
              mesh: swMesh,
              minX: sbb.min.x - 0.5,
              maxX: sbb.max.x + 0.5,
              minZ: sbb.min.z - 0.5,
              maxZ: sbb.max.z + 0.5,
            });
          }
        }
      }

      // Streetlamps along >=4-lane avenues (both sides on >=6-lane avenues even on mobile!)
      const lampStep = isMobile ? 48 : 38;
      if (len > 44 && edge.lanes >= 4 && lampPositions.length < (isMobile ? 340 : 560)) {
        const prep = prepareDensePolyline(pts, padA + 14, padB + 14, lampStep);
        if (prep) {
          const frames = computeMiterFrames(prep.pts);
          const lampOff = edge.width * 0.5 + 1.15;
          for (let i = 0; i < prep.pts.length; i++) {
            const [lx, lz] = prep.pts[i];
            const { unitRx: rx, unitRz: rz } = frames[i];
            lampPositions.push({
              x: lx + rx * lampOff,
              z: lz + rz * lampOff,
              yaw: Math.atan2(-rx, -rz),
            });
            if (edge.lanes >= 6) {
              lampPositions.push({
                x: lx - rx * lampOff,
                z: lz - rz * lampOff,
                yaw: Math.atan2(rx, rz),
              });
            }
          }
        }
      }

      // Korean Blue Overhead Directional Gantry Signs spanning >=6-lane Sangam arterials
      if (len >= 120 && edge.lanes >= 6 && !edge.oneWay && overheadSignSpecs.length < 10) {
        const prepMid = prepareDensePolyline(pts, len * 0.45, len * 0.45, 20);
        if (prepMid && prepMid.pts.length >= 2) {
          const mp = prepMid.pts[0];
          const mf = computeMiterFrames(prepMid.pts)[0];
          const tooClose = overheadSignSpecs.some((s) => Math.hypot(s.x - mp[0], s.z - mp[1]) < 155);
          if (!tooClose) {
            overheadSignSpecs.push({
              x: mp[0],
              z: mp[1],
              tx: mf.tx,
              tz: mf.tz,
              width: edge.width,
              name: edge.name,
            });
          }
        }
      }

      // Seoul Smart Bus Shelters along sidewalks of bus-lane arterials
      if (len >= 85 && edge.busLane && !edge.oneWay && busShelterSpecs.length < 12) {
        const prepBus = prepareDensePolyline(pts, len * 0.32, len * 0.32, 30);
        if (prepBus && prepBus.pts.length >= 2) {
          const bp = prepBus.pts[0];
          const bf = computeMiterFrames(prepBus.pts)[0];
          const off = edge.width * 0.5 + 2.1;
          const sx = bp[0] + bf.unitRx * off;
          const sz = bp[1] + bf.unitRz * off;
          const tooClose = busShelterSpecs.some((s) => Math.hypot(s.x - sx, s.z - sz) < 120);
          if (!tooClose) {
            busShelterSpecs.push({
              x: sx,
              z: sz,
              yaw: Math.atan2(-bf.unitRx, -bf.unitRz),
            });
          }
        }
      }

      edgeMeta.push({ edge, pts, len, minX, maxX, minZ, maxZ });
    }

    // Build Korean Blue Overhead Highway Gantry Signs
    if (overheadSignSpecs.length > 0) {
      const trussMat = new THREE.MeshStandardMaterial({ color: 0xb8c4d0, metalness: 0.72, roughness: 0.30 });
      disposableMats.push(trussMat);
      for (const spec of overheadSignSpecs) {
        const y = getElev(spec.x, spec.z) + ROAD_OFFSET_Y;
        const g = new THREE.Group();
        g.position.set(spec.x, y, spec.z);
        g.rotation.y = Math.atan2(spec.tx, spec.tz);

        const span = spec.width + 2.4;
        const h = 7.4;
        const pillarGeo = new THREE.CylinderGeometry(0.20, 0.24, h, 8);
        const beamGeo = new THREE.BoxGeometry(span, 0.38, 0.36);
        const panelW = Math.min(10.5, span * 0.58);
        const panelGeo = new THREE.BoxGeometry(panelW, 2.35, 0.16);
        disposableGeos.push(pillarGeo, beamGeo, panelGeo);

        const pL = new THREE.Mesh(pillarGeo, trussMat);
        pL.position.set(-span * 0.5, h * 0.5, 0);
        const pR = new THREE.Mesh(pillarGeo, trussMat);
        pR.position.set(span * 0.5, h * 0.5, 0);
        const beam = new THREE.Mesh(beamGeo, trussMat);
        beam.position.set(0, h - 0.3, 0);

        const signTex = createOverheadKoreanSignTexture(spec.name);
        const signFaceMat = new THREE.MeshStandardMaterial({
          map: signTex,
          roughness: 0.34,
          metalness: 0.08,
          emissiveMap: signTex,
          emissive: 0xffffff,
          emissiveIntensity: 0.35,
        });
        disposableMats.push(signFaceMat);
        const panelMats = [trussMat, trussMat, trussMat, trussMat, signFaceMat, signFaceMat];
        const panel = new THREE.Mesh(panelGeo, panelMats);
        panel.position.set(0, h - 0.1, 0);

        g.add(pL, pR, beam, panel);
        roadsGroup.add(g);
      }
    }

    // Build Seoul Smart Bus Shelters along bus-lane sidewalks
    if (busShelterSpecs.length > 0) {
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.32 });
      const glassCanopyMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.42,
        roughness: 0.15,
        metalness: 0.35,
      });
      const kioskMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.55,
        roughness: 0.25,
      });
      disposableMats.push(frameMat, glassCanopyMat, kioskMat);

      const roofGeo = new THREE.BoxGeometry(6.4, 0.14, 1.9);
      const backGeo = new THREE.BoxGeometry(6.0, 2.3, 0.08);
      const postGeo = new THREE.BoxGeometry(0.14, 2.55, 0.14);
      const benchGeo = new THREE.BoxGeometry(3.2, 0.12, 0.48);
      const kioskGeo = new THREE.BoxGeometry(0.9, 1.95, 0.18);
      disposableGeos.push(roofGeo, backGeo, postGeo, benchGeo, kioskGeo);

      for (const bs of busShelterSpecs) {
        const y = getElev(bs.x, bs.z) + ROAD_OFFSET_Y + 0.18;
        const g = new THREE.Group();
        g.position.set(bs.x, y, bs.z);
        g.rotation.y = bs.yaw;

        const roof = new THREE.Mesh(roofGeo, frameMat);
        roof.position.set(0, 2.58, 0);
        const back = new THREE.Mesh(backGeo, glassCanopyMat);
        back.position.set(0, 1.32, -0.78);
        const p1 = new THREE.Mesh(postGeo, frameMat);
        p1.position.set(-2.9, 1.28, -0.72);
        const p2 = new THREE.Mesh(postGeo, frameMat);
        p2.position.set(2.9, 1.28, -0.72);
        const bench = new THREE.Mesh(benchGeo, frameMat);
        bench.position.set(-0.7, 0.48, -0.45);
        const kiosk = new THREE.Mesh(kioskGeo, kioskMat);
        kiosk.position.set(2.35, 1.2, -0.58);

        g.add(roof, back, p1, p2, bench, kiosk);
        roadsGroup.add(g);
      }
    }

    // Build intersection discs, crosswalks, stop lines, arrows, and 4-lens Korean traffic signals
    let sigIdx = 0;
    for (const [nodeId, node] of Object.entries(nodes)) {
      const inc = nodeAdj[nodeId];
      if (!inc || inc.length < 2) continue;

      const padR = nodePadRadius[nodeId];
      const discGeo = new THREE.CircleGeometry(padR, 24);
      discGeo.rotateX(-Math.PI / 2);
      const dPos = discGeo.attributes.position;
      for (let i = 0; i < dPos.count; i++) {
        const px = node.x + dPos.getX(i);
        const pz = node.z + dPos.getZ(i);
        dPos.setY(i, getElev(px, pz) + JUNCTION_OFFSET_Y + 0.01);
      }
      discGeo.computeVertexNormals();
      discGeo.computeBoundingBox();
      disposableGeos.push(discGeo);
      const discMesh = new THREE.Mesh(discGeo, matJunction);
      discMesh.position.set(node.x, 0, node.z);
      discMesh.receiveShadow = true;
      roadsGroup.add(discMesh);
      discMesh.updateMatrixWorld(true);
      drivableMeshes.push({
        mesh: discMesh,
        minX: node.x - padR - 0.5,
        maxX: node.x + padR + 0.5,
        minZ: node.z - padR - 0.5,
        maxZ: node.z + padR + 0.5,
      });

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
    // Fast 2D AABB filter so raycaster only tests the 1-3 road/junction meshes directly under (x, z)
    const candidates = [];
    for (let i = 0; i < drivableMeshes.length; i++) {
      const dm = drivableMeshes[i];
      if (x >= dm.minX && x <= dm.maxX && z >= dm.minZ && z <= dm.maxZ) {
        candidates.push(dm.mesh);
      }
    }
    if (candidates.length > 0) {
      rayOrigin.set(x, base + 40, z);
      surfRaycaster.set(rayOrigin, rayDown);
      surfRaycaster.near = 0;
      surfRaycaster.far = 85;
      const hits = surfRaycaster.intersectObjects(candidates, false);
      if (hits.length > 0) {
        let bestY = hits[0].point.y;
        for (let i = 1; i < hits.length; i++) {
          if (hits[i].point.y > bestY) bestY = hits[i].point.y;
        }
        return Math.max(base + 0.04, bestY + 0.02);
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
    get edges() {
      return edgeMeta.map((em) => em.edge);
    },
    setRoadNetwork,
    updateSignals,
    getSignalState,
    getDriverNavigationInfo,
    getRoadSurfaceElev,
    setNightFactor,
  };
}
