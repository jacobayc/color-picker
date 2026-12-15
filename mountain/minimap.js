import { getHeight, HIKE_FULL_COURSE_WAYPOINTS, ASL_OFFSET } from './terrain.js';
import { SUMMIT_STONE_POS, KT_TOWER_POS, SAEBONG_DECK } from './assets.js';

const MIN_X = -190;
const MAX_X = 190;
const MIN_Z = -375;
const MAX_Z = 275;
const PX_PER_M = 1.1;
const TOPO_W = Math.round((MAX_X - MIN_X) * PX_PER_M); // 418
const TOPO_H = Math.round((MAX_Z - MIN_Z) * PX_PER_M); // 715

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function worldToTopo(x, z) {
  return [(x - MIN_X) * PX_PER_M, (z - MIN_Z) * PX_PER_M];
}

function drawMarchingContour(ctx, gx, gz, hGrid, interval, lineWidth, strokeStyle) {
  ctx.beginPath();
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = strokeStyle;

  const cellW = TOPO_W / (gx - 1);
  const cellH = TOPO_H / (gz - 1);

  for (let iz = 0; iz < gz - 1; iz++) {
    const row0 = iz * gx;
    const row1 = (iz + 1) * gx;
    const y0 = iz * cellH;
    const y1 = (iz + 1) * cellH;

    for (let ix = 0; ix < gx - 1; ix++) {
      const h00 = hGrid[row0 + ix];
      const h10 = hGrid[row0 + ix + 1];
      const h01 = hGrid[row1 + ix];
      const h11 = hGrid[row1 + ix + 1];

      const minH = Math.min(h00, h10, h01, h11);
      const maxH = Math.max(h00, h10, h01, h11);
      const startLevel = Math.ceil(minH / interval) * interval;
      if (startLevel > maxH) continue;

      const x0 = ix * cellW;
      const x1 = (ix + 1) * cellW;

      for (let lvl = startLevel; lvl <= maxH; lvl += interval) {
        const pts = [];
        // Top edge: (x0,y0) -> (x1,y0)
        if ((h00 < lvl) !== (h10 < lvl)) {
          const t = (lvl - h00) / (h10 - h00 || 1e-5);
          pts.push([x0 + t * cellW, y0]);
        }
        // Right edge: (x1,y0) -> (x1,y1)
        if ((h10 < lvl) !== (h11 < lvl)) {
          const t = (lvl - h10) / (h11 - h10 || 1e-5);
          pts.push([x1, y0 + t * cellH]);
        }
        // Bottom edge: (x0,y1) -> (x1,y1)
        if ((h01 < lvl) !== (h11 < lvl)) {
          const t = (lvl - h01) / (h11 - h01 || 1e-5);
          pts.push([x0 + t * cellW, y1]);
        }
        // Left edge: (x0,y0) -> (x0,y1)
        if ((h00 < lvl) !== (h01 < lvl)) {
          const t = (lvl - h00) / (h01 - h00 || 1e-5);
          pts.push([x0, y0 + t * cellH]);
        }
        if (pts.length >= 2) {
          ctx.moveTo(pts[0][0], pts[0][1]);
          ctx.lineTo(pts[1][0], pts[1][1]);
        }
        if (pts.length === 4) {
          ctx.moveTo(pts[2][0], pts[2][1]);
          ctx.lineTo(pts[3][0], pts[3][1]);
        }
      }
    }
  }
  ctx.stroke();
}

function buildPrebakedTopoCanvas(mapData) {
  const canvas = document.createElement('canvas');
  canvas.width = TOPO_W;
  canvas.height = TOPO_H;
  const ctx = canvas.getContext('2d');

  // 1. Sample terrain heightfield across 105 x 175 grid
  const gx = 105;
  const gz = 175;
  const hGrid = new Float32Array(gx * gz);
  for (let iz = 0; iz < gz; iz++) {
    const z = MIN_Z + (iz / (gz - 1)) * (MAX_Z - MIN_Z);
    for (let ix = 0; ix < gx; ix++) {
      const x = MIN_X + (ix / (gx - 1)) * (MAX_X - MIN_X);
      hGrid[iz * gx + ix] = getHeight(x, z);
    }
  }

  // 2. Render alpine slate-teal shaded relief onto small canvas and upscale smoothly
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = gx;
  tmpCanvas.height = gz;
  const tmpCtx = tmpCanvas.getContext('2d');
  const img = tmpCtx.createImageData(gx, gz);
  const d = img.data;

  for (let iz = 0; iz < gz; iz++) {
    for (let ix = 0; ix < gx; ix++) {
      const h = hGrid[iz * gx + ix];
      const hL = hGrid[iz * gx + Math.max(0, ix - 1)];
      const hR = hGrid[iz * gx + Math.min(gx - 1, ix + 1)];
      const hU = hGrid[Math.max(0, iz - 1) * gx + ix];
      const hD = hGrid[Math.min(gz - 1, iz + 1) * gx + ix];

      const slopeShade = clamp(((hL - hR) + (hU - hD)) * 0.015, -0.16, 0.16);
      const t = clamp((h + 75) / 178, 0, 1);

      const r = clamp(Math.round((16 + t * 34) * (1 + slopeShade)), 8, 82);
      const g = clamp(Math.round((32 + t * 52) * (1 + slopeShade)), 16, 118);
      const b = clamp(Math.round((46 + t * 62) * (1 + slopeShade)), 24, 140);

      const p = (iz * gx + ix) * 4;
      d[p] = r;
      d[p + 1] = g;
      d[p + 2] = b;
      d[p + 3] = 255;
    }
  }
  tmpCtx.putImageData(img, 0, 0);

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tmpCanvas, 0, 0, TOPO_W, TOPO_H);

  // 3. Crisp topographic contour lines (minor 6m, index 24m)
  drawMarchingContour(ctx, gx, gz, hGrid, 6, 0.75, 'rgba(186, 224, 240, 0.16)');
  drawMarchingContour(ctx, gx, gz, hGrid, 24, 1.35, 'rgba(204, 238, 252, 0.34)');

  // 4. Parkji golden campsite cluster dots + pale ice igloo markers
  if (mapData && Array.isArray(mapData.campSpots)) {
    for (const spot of mapData.campSpots) {
      const [ux, uz] = worldToTopo(spot.x, spot.z);
      ctx.beginPath();
      ctx.arc(ux, uz, 4.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ux, uz, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = spot.glow ? '#fbbf24' : '#d99a4e';
      ctx.fill();
    }
  }

  if (mapData && Array.isArray(mapData.iglooSpots)) {
    for (const ig of mapData.iglooSpots) {
      const [ux, uz] = worldToTopo(ig.x, ig.z);
      ctx.beginPath();
      ctx.arc(ux, uz, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#bae6fd';
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
    }
  }

  // 5. Wind turbine 3-blade glyphs
  if (mapData && Array.isArray(mapData.turbineSpecs)) {
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.9)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    for (const tb of mapData.turbineSpecs) {
      if (tb.x < MIN_X + 6 || tb.x > MAX_X - 6 || tb.z < MIN_Z + 6 || tb.z > MAX_Z - 6) continue;
      const [tx, tz] = worldToTopo(tb.x, tb.z);
      for (let k = 0; k < 3; k++) {
        const ang = -Math.PI * 0.5 + (k * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(tx, tz);
        ctx.lineTo(tx + Math.cos(ang) * 4.5, tz + Math.sin(ang) * 4.5);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(tx, tz, 1.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
  }

  // KT Tower & Saebong deck subtle badges
  const [ktx, ktz] = worldToTopo(KT_TOWER_POS.x, KT_TOWER_POS.z);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(ktx - 2.5, ktz - 2.5, 5, 5);

  const [sbx, sbz] = worldToTopo(SAEBONG_DECK.x, SAEBONG_DECK.z);
  ctx.fillStyle = '#fde68a';
  ctx.fillRect(sbx - 2.5, sbz - 2.5, 5, 5);

  // 6. Bold orange hiking trail polyline
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  HIKE_FULL_COURSE_WAYPOINTS.forEach(([wx, wz], idx) => {
    const [tx, tz] = worldToTopo(wx, wz);
    if (idx === 0) ctx.moveTo(tx, tz);
    else ctx.lineTo(tx, tz);
  });
  ctx.lineWidth = 4.6;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.stroke();

  ctx.lineWidth = 2.6;
  ctx.strokeStyle = '#f59e0b';
  ctx.stroke();
  ctx.restore();

  // 7. Numbered trail waypoint circles
  const milestones = [
    { num: '1', x: -4.0, z: 226.0 },
    { num: '2', x: -1.8, z: 22.0 },
    { num: '3', x: -4.4, z: -76.0 },
    { num: '4', x: -6.4, z: -198.0 },
    { num: '5', x: 1.4, z: -284.0 },
  ];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 9px "JetBrains Mono", sans-serif';
  for (const ms of milestones) {
    const [mx, mz] = worldToTopo(ms.x, ms.z);
    ctx.beginPath();
    ctx.arc(mx, mz, 7.2, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#f59e0b';
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.fillText(ms.num, mx, mz + 0.5);
  }

  // 8. Summit Flag Badge at SUMMIT_STONE_POS
  const [sx, sz] = worldToTopo(SUMMIT_STONE_POS.x, SUMMIT_STONE_POS.z);
  ctx.beginPath();
  ctx.arc(sx, sz, 10, 0, Math.PI * 2);
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();

  // Flag glyph inside summit badge
  ctx.strokeStyle = '#0f172a';
  ctx.fillStyle = '#0f172a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(sx - 3.2, sz + 4.8);
  ctx.lineTo(sx - 3.2, sz - 5.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sx - 2.6, sz - 5.0);
  ctx.lineTo(sx + 4.8, sz - 2.2);
  ctx.lineTo(sx - 2.6, sz + 0.6);
  ctx.closePath();
  ctx.fill();

  return canvas;
}

function drawHeadingMarker(ctx, px, py, headingRad, fovDeg, coneLen = 48, arrowSize = 8.5) {
  const fx = Math.sin(headingRad);
  const fy = -Math.cos(headingRad);
  const canvasAngle = Math.atan2(fy, fx);
  const halfFov = ((fovDeg || 58) * Math.PI) / 180 * 0.55;

  // Translucent cyan field-of-view cone
  const grad = ctx.createRadialGradient(px, py, 2, px, py, coneLen);
  grad.addColorStop(0, 'rgba(125, 211, 252, 0.45)');
  grad.addColorStop(0.65, 'rgba(56, 189, 248, 0.16)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');

  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.arc(px, py, coneLen, canvasAngle - halfFov, canvasAngle + halfFov);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Bright cyan player/drone directional arrow
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(headingRad);
  ctx.beginPath();
  ctx.moveTo(0, -arrowSize);
  ctx.lineTo(arrowSize * 0.68, arrowSize * 0.68);
  ctx.lineTo(0, arrowSize * 0.34);
  ctx.lineTo(-arrowSize * 0.68, arrowSize * 0.68);
  ctx.closePath();
  ctx.fillStyle = '#7dd3fc';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();
  ctx.restore();
}

export function createTopographicMinimap({
  miniCanvas,
  fullCanvas,
  distLabelEl,
  modalCoordsEl,
  mapData,
}) {
  const topoCanvas = buildPrebakedTopoCanvas(mapData);
  const miniCtx = miniCanvas ? miniCanvas.getContext('2d') : null;
  const fullCtx = fullCanvas ? fullCanvas.getContext('2d') : null;

  let expanded = false;
  let lastDistText = '';
  let lastModalText = '';
  let lastDrawSig = '';
  let lastState = {
    x: 4.0,
    z: -310.2,
    headingRad: 0,
    fovDeg: 54,
    altitudeM: 1159,
    mode: 'look360',
  };

  function renderMini(state) {
    if (!miniCtx || !miniCanvas) return;
    const w = miniCanvas.width;
    const h = miniCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const radius = Math.min(cx, cy);

    const viewMeters = state.mode === 'drone' ? 300 : 170;
    const pxScale = radius / viewMeters;

    miniCtx.clearRect(0, 0, w, h);
    miniCtx.save();
    miniCtx.beginPath();
    miniCtx.arc(cx, cy, radius - 1, 0, Math.PI * 2);
    miniCtx.clip();

    miniCtx.fillStyle = '#0d1e2a';
    miniCtx.fillRect(0, 0, w, h);

    // Draw shifted prebaked topo map around current (x, z)
    const [tx, tz] = worldToTopo(state.x, state.z);
    const drawScale = pxScale / PX_PER_M;
    miniCtx.drawImage(
      topoCanvas,
      cx - tx * drawScale,
      cy - tz * drawScale,
      TOPO_W * drawScale,
      TOPO_H * drawScale
    );

    // Subtle distance circle (100m)
    miniCtx.beginPath();
    miniCtx.arc(cx, cy, 100 * pxScale, 0, Math.PI * 2);
    miniCtx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
    miniCtx.lineWidth = 1;
    miniCtx.stroke();

    // Dashed white guide line toward Summit (or Parkji if already near summit)
    const distSummit = Math.hypot(state.x - SUMMIT_STONE_POS.x, state.z - SUMMIT_STONE_POS.z);
    const targetPt = distSummit > 24 ? SUMMIT_STONE_POS : { x: -2.0, z: 12.0 };
    const gx = cx + (targetPt.x - state.x) * pxScale;
    const gz = cy + (targetPt.z - state.z) * pxScale;

    miniCtx.save();
    miniCtx.setLineDash([4, 4]);
    miniCtx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
    miniCtx.lineWidth = 1.3;
    miniCtx.beginPath();
    miniCtx.moveTo(cx, cy);
    miniCtx.lineTo(gx, gz);
    miniCtx.stroke();
    miniCtx.restore();

    drawHeadingMarker(miniCtx, cx, cy, state.headingRad, state.fovDeg, 52, 9);
    miniCtx.restore();
  }

  function renderFull(state) {
    if (!fullCtx || !fullCanvas) return;
    const w = fullCanvas.width;
    const h = fullCanvas.height;

    fullCtx.clearRect(0, 0, w, h);
    fullCtx.fillStyle = '#091521';
    fullCtx.fillRect(0, 0, w, h);

    const pad = 12;
    const scale = Math.min((w - pad * 2) / TOPO_W, (h - pad * 2) / TOPO_H);
    const drawW = TOPO_W * scale;
    const drawH = TOPO_H * scale;
    const ox = (w - drawW) * 0.5;
    const oy = (h - drawH) * 0.5;

    fullCtx.drawImage(topoCanvas, ox, oy, drawW, drawH);

    // Frame border
    fullCtx.strokeStyle = 'rgba(186, 224, 240, 0.2)';
    fullCtx.lineWidth = 1;
    fullCtx.strokeRect(ox, oy, drawW, drawH);

    const toFull = (wx, wz) => {
      const [tx, tz] = worldToTopo(wx, wz);
      return [ox + tx * scale, oy + tz * scale];
    };

    // Place clean Korean landmark labels
    const labels = [
      { text: '선자령 정상석 (1,157m)', x: 4, z: -332, dx: 0, dy: -6, align: 'center', color: '#fde68a', font: '700 12px "Pretendard", sans-serif' },
      { text: '바람 능선', x: -18, z: -278, dx: -12, dy: 0, align: 'right', color: '#e2e8f0' },
      { text: '겨울 관목 눈길', x: 18, z: -185, dx: 12, dy: 0, align: 'left', color: '#e2e8f0' },
      { text: '풍차 언덕', x: -24, z: -70, dx: -14, dy: 2, align: 'right', color: '#bae6fd' },
      { text: '눈꽃 야영지 (박지)', x: -14, z: 14, dx: -16, dy: 2, align: 'right', color: '#fcd34d', font: '600 11.5px "Pretendard", sans-serif' },
      { text: '새봉 전망대', x: 26, z: 106, dx: 12, dy: 2, align: 'left', color: '#e2e8f0' },
      { text: 'KT 송신소', x: -26, z: 136, dx: -12, dy: 2, align: 'right', color: '#cbd5e1' },
      { text: '전나무 숲길', x: 8, z: 226, dx: 14, dy: 2, align: 'left', color: '#a7f3d0' },
    ];

    labels.forEach((lb) => {
      const [lx, ly] = toFull(lb.x, lb.z);
      fullCtx.font = lb.font || '600 11px "Pretendard", sans-serif';
      fullCtx.textAlign = lb.align;
      fullCtx.textBaseline = 'middle';
      fullCtx.lineWidth = 3;
      fullCtx.strokeStyle = 'rgba(9, 21, 33, 0.88)';
      fullCtx.strokeText(lb.text, lx + lb.dx, ly + lb.dy);
      fullCtx.fillStyle = lb.color;
      fullCtx.fillText(lb.text, lx + lb.dx, ly + lb.dy);
    });

    // Live position & gaze marker on expanded map
    const clampedX = clamp(state.x, MIN_X + 6, MAX_X - 6);
    const clampedZ = clamp(state.z, MIN_Z + 6, MAX_Z - 6);
    const [px, pz] = toFull(clampedX, clampedZ);
    drawHeadingMarker(fullCtx, px, pz, state.headingRad, state.fovDeg, 56, 9.5);

    // Top-left N badge & Bottom-left 100m scale bar
    fullCtx.font = '700 12px "JetBrains Mono", monospace';
    fullCtx.textAlign = 'left';
    fullCtx.textBaseline = 'top';
    fullCtx.fillStyle = '#f8fafc';
    fullCtx.fillText('N', ox + 12, oy + 10);

    const barPx = 100 * PX_PER_M * scale;
    const bx = ox + 14;
    const by = oy + drawH - 18;
    fullCtx.strokeStyle = '#e2e8f0';
    fullCtx.lineWidth = 2;
    fullCtx.beginPath();
    fullCtx.moveTo(bx, by - 4);
    fullCtx.lineTo(bx, by);
    fullCtx.lineTo(bx + barPx, by);
    fullCtx.lineTo(bx + barPx, by - 4);
    fullCtx.stroke();

    fullCtx.font = '600 10.5px "JetBrains Mono", monospace';
    fullCtx.textBaseline = 'bottom';
    fullCtx.fillStyle = '#e2e8f0';
    fullCtx.fillText('100m', bx + 4, by - 3);
  }

  function updateLabels(state) {
    const distSummit = Math.round(Math.hypot(state.x - SUMMIT_STONE_POS.x, state.z - SUMMIT_STONE_POS.z));
    const distParkji = Math.round(Math.hypot(state.x + 2.0, state.z - 12.0));

    if (distLabelEl) {
      const text = distSummit <= 22 ? `야영지 ${distParkji}m` : `정상석 ${distSummit}m`;
      if (text !== lastDistText) {
        lastDistText = text;
        distLabelEl.textContent = text;
      }
    }

    if (modalCoordsEl && expanded) {
      const mText = `해발 ${Math.round(state.altitudeM).toLocaleString('ko-KR')}m · 정상석까지 ${distSummit}m`;
      if (mText !== lastModalText) {
        lastModalText = mText;
        modalCoordsEl.textContent = mText;
      }
    }
  }

  function update(state) {
    if (!state) return;
    lastState = state;
    updateLabels(state);

    const sig = `${Math.round(state.x * 4)}|${Math.round(state.z * 4)}|${Math.round(state.headingRad * 120)}|${Math.round(state.fovDeg)}|${state.mode}|${expanded ? 1 : 0}`;
    if (sig === lastDrawSig) return;
    lastDrawSig = sig;

    renderMini(state);
    if (expanded) renderFull(state);
  }

  function setExpanded(open) {
    expanded = Boolean(open);
    lastDrawSig = '';
    if (expanded) {
      update(lastState);
    }
  }

  // Initial draw
  update(lastState);

  return { update, setExpanded };
}
