import * as THREE from 'three';
import { WORLD } from '../data/world-data.js';
import { DMC_ROADS, DMC_RAIL, DMC_STREAM } from '../data/dmc-roads.js';
import { W_W, W_H, getElev, toLat, toLon } from './geo-utils.js';

export function createMinimapAndHud(teleportTo, satImage) {
  const labelsLayer = document.getElementById('labelsLayer');
  const heroIds = new Set(['trutec', 'japanese', 'guryong', 'dmc', 'mbc', 'sbs', 'ytn', 'cj', 'hanssem']);

  const landmarks = WORLD.landmarks.map((lm) => {
    const el = document.createElement('div');
    el.className = 'lm-badge' + (heroIds.has(lm.id) ? ' hero' : '');
    el.textContent = lm.label;
    labelsLayer.appendChild(el);
    return {
      ...lm,
      y: getElev(lm.x, lm.z) + lm.h + 4.0,
      el
    };
  });

  let showLabels = true;
  const toggleBtn = document.getElementById('toggleLabels');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', (e) => {
      showLabels = !showLabels;
      e.currentTarget.classList.toggle('active', showLabels);
      labelsLayer.style.display = showLabels ? 'block' : 'none';
    });
  }

  const speedEl = document.getElementById('speedReadout');
  const bikeSpdSvg = document.getElementById('bikeSpdSvg');
  const elevEl = document.getElementById('elevReadout');
  const gpsEl = document.getElementById('gpsReadout');
  const nearEl = document.getElementById('nearLabel');

  const mini = document.getElementById('minimap');
  const mctx = mini.getContext('2d');

  // Pre-render static hybrid map base (satellite + dark tint + roads + rail + stream + landmarks)
  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = mini.width;
  baseCanvas.height = mini.height;
  const bctx = baseCanvas.getContext('2d');

  const toMiniX = (wx) => (wx / W_W + 0.5) * baseCanvas.width;
  const toMiniY = (wz) => (wz / W_H + 0.5) * baseCanvas.height;

  function renderStaticMinimapBase(img) {
    const mw = baseCanvas.width;
    const mh = baseCanvas.height;
    if (img) {
      bctx.drawImage(img, 0, 0, mw, mh);
      bctx.fillStyle = 'rgba(10, 18, 34, 0.34)';
      bctx.fillRect(0, 0, mw, mh);
    } else {
      bctx.fillStyle = '#0f172a';
      bctx.fillRect(0, 0, mw, mh);
    }

    // Bulgwangcheon stream blue line
    bctx.save();
    bctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    bctx.lineWidth = 5;
    bctx.lineCap = 'round';
    bctx.beginPath();
    DMC_STREAM.pts.forEach(([x, z], idx) => {
      if (idx === 0) bctx.moveTo(toMiniX(x), toMiniY(z));
      else bctx.lineTo(toMiniX(x), toMiniY(z));
    });
    bctx.stroke();

    // Railway dashed corridor
    bctx.strokeStyle = 'rgba(203, 213, 225, 0.72)';
    bctx.lineWidth = 3;
    bctx.setLineDash([6, 5]);
    bctx.beginPath();
    DMC_RAIL.pts.forEach(([x, z], idx) => {
      if (idx === 0) bctx.moveTo(toMiniX(x), toMiniY(z));
      else bctx.lineTo(toMiniX(x), toMiniY(z));
    });
    bctx.stroke();
    bctx.setLineDash([]);

    // Arterial & collector roads
    for (const road of DMC_ROADS) {
      bctx.strokeStyle = road.type === 'arterial' ? 'rgba(250, 204, 21, 0.72)' : 'rgba(226, 232, 240, 0.52)';
      bctx.lineWidth = road.type === 'arterial' ? 3.2 : 2.0;
      bctx.beginPath();
      road.pts.forEach(([x, z], idx) => {
        if (idx === 0) bctx.moveTo(toMiniX(x), toMiniY(z));
        else bctx.lineTo(toMiniX(x), toMiniY(z));
      });
      bctx.stroke();
    }

    // Landmark pins
    for (const lm of landmarks) {
      const lx = toMiniX(lm.x);
      const ly = toMiniY(lm.z);
      const isHero = heroIds.has(lm.id);
      bctx.fillStyle = isHero ? '#38bdf8' : 'rgba(226, 232, 240, 0.85)';
      bctx.beginPath();
      bctx.arc(lx, ly, isHero ? 5.2 : 3.6, 0, Math.PI * 2);
      bctx.fill();
      if (isHero) {
        bctx.strokeStyle = '#0f172a';
        bctx.lineWidth = 1.5;
        bctx.stroke();
      }
    }
    bctx.restore();
  }

  renderStaticMinimapBase(satImage);

  mini.addEventListener('click', (e) => {
    const rect = mini.getBoundingClientRect();
    const u = (e.clientX - rect.left) / rect.width;
    const v = (e.clientY - rect.top) / rect.height;
    const wx = (u - 0.5) * W_W;
    const wz = (v - 0.5) * W_H;
    teleportTo(wx, wz);
  });

  const projVec = new THREE.Vector3();
  let lastMiniMs = 0;

  function update(player, camera, nowMs = performance.now()) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let nearest = null;
    let bestD = Infinity;
    const visibleBadges = [];

    for (const lm of landmarks) {
      const d = Math.hypot(lm.x - player.x, lm.z - player.z);
      if (d < bestD) {
        bestD = d;
        nearest = lm;
      }
      if (!showLabels) continue;

      if (d > 1350) {
        if (lm.el.style.opacity !== '0') lm.el.style.opacity = '0';
        continue;
      }

      projVec.set(lm.x, lm.y, lm.z);
      projVec.project(camera);

      if (projVec.z > 1 || projVec.z < -1) {
        if (lm.el.style.opacity !== '0') lm.el.style.opacity = '0';
        continue;
      }

      const sx = (projVec.x * 0.5 + 0.5) * vw;
      let sy = (-projVec.y * 0.5 + 0.5) * vh;

      if (sx < -60 || sx > vw + 60 || sy < 44 || sy > vh - 44) {
        if (lm.el.style.opacity !== '0') lm.el.style.opacity = '0';
        continue;
      }

      for (const prev of visibleBadges) {
        if (Math.abs(sx - prev.sx) < 96 && Math.abs(sy - prev.sy) < 28) {
          sy = prev.sy - 30;
        }
      }
      visibleBadges.push({ sx, sy });

      lm.el.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
      const alpha = d < 950 ? '1' : Math.max(0, 1 - (d - 950) / 400).toFixed(2);
      if (lm.el.style.opacity !== alpha) lm.el.style.opacity = alpha;
    }

    // Throttle telemetry DOM + minimap 2D blit to ~15fps (every 66ms)
    if (nowMs - lastMiniMs < 66) return;
    lastMiniMs = nowMs;

    const kmh = Math.abs(player.speed * 3.6);
    if (speedEl) speedEl.textContent = `${kmh.toFixed(1)} km/h`;
    if (bikeSpdSvg) bikeSpdSvg.textContent = String(Math.round(kmh));
    if (elevEl) elevEl.textContent = `해발 ${Math.round(player.y)}m`;
    if (gpsEl) gpsEl.textContent = `${toLat(player.z).toFixed(4)}, ${toLon(player.x).toFixed(4)}`;
    if (nearEl && nearest) nearEl.textContent = nearest.label;

    mctx.drawImage(baseCanvas, 0, 0);

    const px = toMiniX(player.x);
    const py = toMiniY(player.z);
    mctx.save();
    mctx.translate(px, py);
    const ang = Math.atan2(Math.sin(player.yaw), -Math.cos(player.yaw));
    mctx.rotate(ang);

    mctx.fillStyle = 'rgba(34, 197, 94, 0.36)';
    mctx.beginPath();
    mctx.moveTo(0, 0);
    mctx.arc(0, 0, 34, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
    mctx.closePath();
    mctx.fill();

    mctx.fillStyle = '#22c55e';
    mctx.strokeStyle = '#ffffff';
    mctx.lineWidth = 2.4;
    mctx.beginPath();
    mctx.moveTo(0, -11);
    mctx.lineTo(8, 9);
    mctx.lineTo(-8, 9);
    mctx.closePath();
    mctx.fill();
    mctx.stroke();
    mctx.restore();
  }

  return { update, setSatImage: renderStaticMinimapBase };
}
