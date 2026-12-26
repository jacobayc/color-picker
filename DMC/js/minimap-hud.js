/**
 * Live Sangam DMC Hybrid Navigation Minimap
 * Renders satellite aerial + curved multi-lane Sangam/VWorld roads + live traffic signal states + AI buses/cars + Cybertruck heading.
 */
import { W_W, W_H } from './geo-utils.js';
import { SANGAM_NODES, SANGAM_EDGES } from '../data/sangam-roads.js';

export function createMinimap(canvas, { isMobile = false, onTeleport } = {}) {
  const ctx = canvas.getContext('2d');
  const size = isMobile ? 112 : 176;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;

  let satImage = null;
  let activeNodes = SANGAM_NODES;
  let activeEdges = SANGAM_EDGES;
  let lastDrawAt = 0;
  const minInterval = isMobile ? 95 : 55;
  const viewHalfMeters = 330;

  function worldToMap(wx, wz, cx, cz) {
    const scale = (size * 0.5) / viewHalfMeters;
    return [
      size * 0.5 + (wx - cx) * scale,
      size * 0.5 + (wz - cz) * scale,
    ];
  }

  let lastCenterX = null;
  let lastCenterZ = null;

  canvas.addEventListener('click', (e) => {
    if (!onTeleport || lastCenterX === null) return;
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * size;
    const my = ((e.clientY - rect.top) / rect.height) * size;
    const scale = viewHalfMeters / (size * 0.5);
    const tx = lastCenterX + (mx - size * 0.5) * scale;
    const tz = lastCenterZ + (my - size * 0.5) * scale;
    onTeleport(tx, tz);
  });

  function draw({ x, z, yaw, signalNodes, aiAgents }) {
    const now = performance.now();
    if (now - lastDrawAt < minInterval) return;
    lastDrawAt = now;
    lastCenterX = x;
    lastCenterZ = z;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, size, size);

    if (satImage && satImage.complete && satImage.naturalWidth > 0) {
      const iw = satImage.naturalWidth;
      const ih = satImage.naturalHeight;
      const sx = ((x - viewHalfMeters) / W_W + 0.5) * iw;
      const sy = ((z - viewHalfMeters) / W_H + 0.5) * ih;
      const sw = ((viewHalfMeters * 2) / W_W) * iw;
      const sh = ((viewHalfMeters * 2) / W_H) * ih;
      ctx.globalAlpha = 0.50;
      ctx.drawImage(satImage, sx, sy, sw, sh, 0, 0, size, size);
      ctx.globalAlpha = 1.0;
    }

    // Crisp curved multi-lane Sangam / VWorld road polylines
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const e of activeEdges) {
      const a = activeNodes[e.from];
      const b = activeNodes[e.to];
      if (!a || !b) continue;
      const pts = Array.isArray(e.pts) && e.pts.length >= 2 ? e.pts : [[a.x, a.z], [b.x, b.z]];
      ctx.strokeStyle =
        e.lanes >= 8
          ? 'rgba(56, 189, 248, 0.86)'
          : e.lanes >= 6
          ? 'rgba(56, 189, 248, 0.74)'
          : e.lanes >= 4
          ? 'rgba(148, 163, 184, 0.68)'
          : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = e.lanes >= 8 ? 4.8 : e.lanes >= 6 ? 4.0 : e.lanes >= 4 ? 2.6 : 1.7;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const [mx, my] = worldToMap(pts[i][0], pts[i][1], x, z);
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      }
      ctx.stroke();
    }

    if (signalNodes) {
      for (const sig of signalNodes) {
        const [sx, sy] = worldToMap(sig.x, sig.z, x, z);
        if (sx < -6 || sx > size + 6 || sy < -6 || sy > size + 6) continue;
        const ph = sig.state.nwse;
        ctx.fillStyle = ph === 'green' ? '#22c55e' : ph === 'yellow' ? '#facc15' : ph === 'left' ? '#34d399' : '#ef4444';
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    if (aiAgents) {
      for (const a of aiAgents) {
        const [ax, ay] = worldToMap(a.x, a.z, x, z);
        if (ax < -4 || ax > size + 4 || ay < -4 || ay > size + 4) continue;
        ctx.fillStyle = a.isBus ? '#38bdf8' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(ax, ay, a.isBus ? 2.6 : 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const pins = [
      { l: 'MBC', x: 66, z: -2 },
      { l: 'SBS', x: 235, z: 141 },
      { l: 'YTN', x: 168, z: 207 },
      { l: 'CJ', x: 116, z: 283 },
      { l: 'TRUTEC', x: -193, z: -14 },
      { l: 'DMC역', x: 775, z: 465 },
    ];
    ctx.font = '700 9px "Pretendard", sans-serif';
    ctx.textAlign = 'center';
    for (const p of pins) {
      const [px, py] = worldToMap(p.x, p.z, x, z);
      if (px < 8 || px > size - 8 || py < 8 || py > size - 8) continue;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
      ctx.fillRect(px - 16, py - 6, 32, 12);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(p.l, px, py + 3);
    }

    const cx = size * 0.5;
    const cy = size * 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI - yaw);
    ctx.fillStyle = '#38bdf8';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6.5);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-5.5, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.font = '800 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('N', 8, 15);

    ctx.restore();
  }

  return {
    setSatelliteImage(img) {
      satImage = img;
    },
    setRoadNetwork({ nodes, edges }) {
      if (nodes && edges) {
        activeNodes = nodes;
        activeEdges = edges;
      }
    },
    draw,
  };
}
