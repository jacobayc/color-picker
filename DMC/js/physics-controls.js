import { WORLD } from '../data/world-data.js';
import { W_W, W_H, getElev, getParsedBuildings, pointInPoly } from './geo-utils.js';

const CELL_SIZE = 64.0;
const PLAYER_RADIUS = 1.6;

/**
 * Builds a 64m spatial hash grid of 2D building exterior segments for fast wall-sliding collision.
 */
function buildSegmentSpatialGrid() {
  const segGrid = new Map();
  const polyGrid = new Map();
  const polys = getParsedBuildings();

  const addToCell = (map, gx, gz, item) => {
    const key = `${gx},${gz}`;
    let arr = map.get(key);
    if (!arr) {
      arr = [];
      map.set(key, arr);
    }
    arr.push(item);
  };

  for (const poly of polys) {
    const pts = poly.pts;
    const px0 = Math.floor((poly.minX - PLAYER_RADIUS) / CELL_SIZE);
    const px1 = Math.floor((poly.maxX + PLAYER_RADIUS) / CELL_SIZE);
    const pz0 = Math.floor((poly.minZ - PLAYER_RADIUS) / CELL_SIZE);
    const pz1 = Math.floor((poly.maxZ + PLAYER_RADIUS) / CELL_SIZE);
    for (let gx = px0; gx <= px1; gx++) {
      for (let gz = pz0; gz <= pz1; gz++) {
        addToCell(polyGrid, gx, gz, poly);
      }
    }

    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 0.04) continue;
      const len = Math.sqrt(lenSq);
      // Outward normal for signedArea > 0 polygon
      const seg = {
        ax: a[0],
        az: a[1],
        bx: b[0],
        bz: b[1],
        dx,
        dz,
        lenSq,
        nx: dz / len,
        nz: -dx / len
      };

      const minX = Math.min(a[0], b[0]) - PLAYER_RADIUS;
      const maxX = Math.max(a[0], b[0]) + PLAYER_RADIUS;
      const minZ = Math.min(a[1], b[1]) - PLAYER_RADIUS;
      const maxZ = Math.max(a[1], b[1]) + PLAYER_RADIUS;

      const x0 = Math.floor(minX / CELL_SIZE);
      const x1 = Math.floor(maxX / CELL_SIZE);
      const z0 = Math.floor(minZ / CELL_SIZE);
      const z1 = Math.floor(maxZ / CELL_SIZE);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          addToCell(segGrid, gx, gz, seg);
        }
      }
    }
  }

  function resolveSliding(nx, nz, prevX, prevZ) {
    let x = nx;
    let z = nz;
    let collided = false;

    for (let iter = 0; iter < 2; iter++) {
      const cgx = Math.floor(x / CELL_SIZE);
      const cgz = Math.floor(z / CELL_SIZE);
      const seen = new Set();

      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const list = segGrid.get(`${cgx + ox},${cgz + oz}`);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const s = list[i];
            if (seen.has(s)) continue;
            seen.add(s);

            const t = Math.max(0, Math.min(1, ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.lenSq));
            const cx = s.ax + t * s.dx;
            const cz = s.az + t * s.dz;
            const vx = x - cx;
            const vz = z - cz;
            const dSq = vx * vx + vz * vz;

            if (dSq < PLAYER_RADIUS * PLAYER_RADIUS) {
              collided = true;
              const dist = Math.sqrt(dSq);
              if (dist > 1e-4) {
                const push = PLAYER_RADIUS - dist;
                x += (vx / dist) * push;
                z += (vz / dist) * push;
              } else {
                x += s.nx * PLAYER_RADIUS;
                z += s.nz * PLAYER_RADIUS;
              }
            }
          }
        }
      }
    }

    // Safety check: if somehow pushed inside a polygon, revert to previous safe position
    if (isPointBlocked(x, z)) {
      return { x: prevX, z: prevZ, collided: true };
    }
    return { x, z, collided };
  }

  function isPointBlocked(x, z) {
    const gx = Math.floor(x / CELL_SIZE);
    const gz = Math.floor(z / CELL_SIZE);
    const plist = polyGrid.get(`${gx},${gz}`);
    if (!plist) return false;
    for (const p of plist) {
      if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
      if (pointInPoly(x, z, p.pts)) return true;
    }
    return false;
  }

  return { resolveSliding, isPointBlocked };
}

export function createPhysicsAndControls(canvas) {
  const { resolveSliding, isPointBlocked } = buildSegmentSpatialGrid();

  const lmMap = {};
  for (const lm of WORLD.landmarks) {
    lmMap[lm.id] = lm;
  }

  // Spawn on wide Seongam-ro between MBC & TRUTEC facing TRUTEC / Seoul Japanese School / Guryong Park
  const trutec = lmMap.trutec || { x: -193.2, z: -14.5 };
  let startX = trutec.x + 55;
  let startZ = trutec.z + 45;
  if (isPointBlocked(startX, startZ)) {
    startX = trutec.x + 48;
    startZ = trutec.z + 52;
  }

  const player = {
    x: startX,
    y: getElev(startX, startZ) + 1.85,
    z: startZ,
    yaw: -0.95,
    pitch: 0.03,
    bank: 0,
    steerSmooth: 0,
    speed: 0,
    vx: 0,
    vz: 0,
    vy: 0,
    mode: 'bike',
    bobPhase: 0
  };

  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });
  window.addEventListener('blur', () => {
    for (const k of Object.keys(keys)) keys[k] = false;
  });

  function bindTouch(id, code) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      keys[code] = true;
    });
    const up = () => {
      keys[code] = false;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('pointercancel', up);
  }
  bindTouch('tUp', 'KeyW');
  bindTouch('tDown', 'KeyS');
  bindTouch('tLeft', 'KeyA');
  bindTouch('tRight', 'KeyD');

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('pointerup', () => {
    dragging = false;
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    player.yaw -= (e.clientX - lastX) * 0.0044;
    player.pitch = Math.max(-1.25, Math.min(1.15, player.pitch - (e.clientY - lastY) * 0.0034));
    lastX = e.clientX;
    lastY = e.clientY;
  });

  const bikeOverlay = document.getElementById('bikeOverlay');
  const bikeSvg = document.getElementById('bikeSvg');

  function teleportTo(x, z, yaw = null) {
    const halfW = W_W * 0.485;
    const halfH = W_H * 0.485;
    let tx = Math.max(-halfW, Math.min(halfW, x));
    let tz = Math.max(-halfH, Math.min(halfH, z));

    if (player.mode !== 'drone' && isPointBlocked(tx, tz)) {
      const rings = [24, 42, 64, 88];
      let found = false;
      for (const r of rings) {
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          const cx = tx + Math.cos(ang) * r;
          const cz = tz + Math.sin(ang) * r;
          if (!isPointBlocked(cx, cz)) {
            tx = cx;
            tz = cz;
            found = true;
            break;
          }
        }
        if (found) break;
      }
    }

    player.x = tx;
    player.z = tz;
    if (yaw !== null) player.yaw = yaw;
    player.speed = 0;
    player.vx = 0;
    player.vz = 0;
    player.vy = 0;
    const g = getElev(tx, tz);
    player.y = player.mode === 'drone' ? g + 115 : g + 1.85;
    if (player.mode === 'drone') player.pitch = -0.44;
    else player.pitch = 0.04;
  }

  function setMode(m) {
    player.mode = m;
    player.speed = 0;
    player.vx = 0;
    player.vz = 0;
    player.vy = 0;
    document.querySelectorAll('.mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === m);
    });
    if (bikeOverlay) bikeOverlay.classList.toggle('hidden', m !== 'bike');

    const g = getElev(player.x, player.z);
    if (m === 'drone') {
      if (player.y < g + 48) player.y = g + 112;
      player.pitch = -0.42;
    } else {
      player.y = g + 1.85;
      player.pitch = 0.03;
      if (isPointBlocked(player.x, player.z)) {
        teleportTo(player.x, player.z);
      }
    }
  }

  document.querySelectorAll('.mode-btn').forEach((b) => {
    b.addEventListener('click', () => setMode(b.dataset.mode));
  });

  document.querySelectorAll('.tp-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lm = lmMap[btn.dataset.tp];
      if (!lm) return;
      const sx = lm.x + 54;
      const sz = lm.z + 46;
      const yawToTarget = Math.atan2(lm.x - sx, lm.z - sz);
      teleportTo(sx, sz, yawToTarget);
    });
  });

  setMode('bike');

  function update(dt, camera) {
    const fwd = keys['KeyW'] || keys['ArrowUp'] ? 1 : keys['KeyS'] || keys['ArrowDown'] ? -1 : 0;
    const turn = keys['KeyA'] || keys['ArrowLeft'] ? 1 : keys['KeyD'] || keys['ArrowRight'] ? -1 : 0;
    const boost = Boolean(keys['ShiftLeft'] || keys['ShiftRight']);
    const brake = Boolean(keys['Space']);

    const dirX = Math.sin(player.yaw);
    const dirZ = Math.cos(player.yaw);
    const halfW = W_W * 0.485;
    const halfH = W_H * 0.485;

    player.steerSmooth += (turn - player.steerSmooth) * Math.min(1, dt * 8.5);

    if (player.mode === 'bike') {
      const steerRate = 1.65 * (0.48 + Math.min(1, Math.abs(player.speed) / 9));
      player.yaw += turn * steerRate * dt;

      const maxSpd = boost ? 26.0 : 15.0;
      if (fwd > 0) player.speed += (boost ? 18.5 : 11.5) * dt;
      else if (fwd < 0) player.speed -= 12.0 * dt;
      else player.speed *= Math.pow(0.42, dt);

      if (brake) player.speed *= Math.pow(0.03, dt);

      // Terrain slope resistance
      const hNow = getElev(player.x, player.z);
      const hAhead = getElev(player.x + dirX * 3.2, player.z + dirZ * 3.2);
      player.speed -= ((hAhead - hNow) / 3.2) * 14.5 * dt;
      player.speed = Math.max(-5.0, Math.min(maxSpd, player.speed));

      const rawX = Math.max(-halfW, Math.min(halfW, player.x + dirX * player.speed * dt));
      const rawZ = Math.max(-halfH, Math.min(halfH, player.z + dirZ * player.speed * dt));
      const res = resolveSliding(rawX, rawZ, player.x, player.z);
      player.x = res.x;
      player.z = res.z;
      if (res.collided) player.speed *= 0.84;

      player.bobPhase += Math.abs(player.speed) * dt * 1.05;
      const targetY = getElev(player.x, player.z) + 1.85 + Math.sin(player.bobPhase) * 0.028;
      player.y += (targetY - player.y) * Math.min(1, dt * 14);

      // Subtle camera bank (±3°) & handlebar SVG roll during steering
      const spdFactor = Math.min(1, Math.abs(player.speed) / 14);
      const targetBank = player.steerSmooth * 0.052 * spdFactor;
      player.bank += (targetBank - player.bank) * Math.min(1, dt * 9);
      if (bikeSvg) {
        const deg = -player.steerSmooth * 6.5 * (0.35 + 0.65 * spdFactor);
        const bobPx = Math.sin(player.bobPhase) * 2.5 * spdFactor;
        bikeSvg.style.transform = `translateY(${bobPx.toFixed(1)}px) rotate(${deg.toFixed(2)}deg)`;
      }
    } else if (player.mode === 'walk') {
      player.yaw += turn * 2.05 * dt;
      const targetSpd = fwd * (boost ? 13.0 : 6.0);
      player.speed += (targetSpd - player.speed) * Math.min(1, dt * 10);

      const rawX = Math.max(-halfW, Math.min(halfW, player.x + dirX * player.speed * dt));
      const rawZ = Math.max(-halfH, Math.min(halfH, player.z + dirZ * player.speed * dt));
      const res = resolveSliding(rawX, rawZ, player.x, player.z);
      player.x = res.x;
      player.z = res.z;

      if (Math.abs(player.speed) > 0.25) {
        player.bobPhase += dt * (boost ? 13 : 9);
      }
      const targetY = getElev(player.x, player.z) + 1.8 + Math.sin(player.bobPhase) * 0.045;
      player.y += (targetY - player.y) * Math.min(1, dt * 12);
      player.bank *= Math.pow(0.05, dt);
    } else {
      // Drone mode with smooth inertia damping
      player.yaw += turn * 1.8 * dt;
      const maxSpd = boost ? 120.0 : 58.0;
      const tvx = dirX * fwd * maxSpd;
      const tvz = dirZ * fwd * maxSpd;
      const damp = Math.min(1, dt * 5.2);
      player.vx += (tvx - player.vx) * damp;
      player.vz += (tvz - player.vz) * damp;
      player.speed = Math.hypot(player.vx, player.vz);

      player.x = Math.max(-halfW, Math.min(halfW, player.x + player.vx * dt));
      player.z = Math.max(-halfH, Math.min(halfH, player.z + player.vz * dt));

      const vertInput = (keys['KeyE'] ? 1 : 0) - (keys['KeyQ'] ? 1 : 0);
      const targetVy = vertInput * (boost ? 85 : 52);
      player.vy += (targetVy - player.vy) * Math.min(1, dt * 6);
      const minY = getElev(player.x, player.z) + 8.0;
      player.y = Math.max(minY, Math.min(480, player.y + player.vy * dt));

      const targetBank = player.steerSmooth * 0.045;
      player.bank += (targetBank - player.bank) * Math.min(1, dt * 6);
    }

    // Apply camera transform (yaw/pitch/bank)
    const fx = Math.sin(player.yaw) * Math.cos(player.pitch);
    const fy = Math.sin(player.pitch);
    const fz = Math.cos(player.yaw) * Math.cos(player.pitch);

    camera.position.set(player.x, player.y, player.z);
    camera.up.set(0, 1, 0);
    camera.lookAt(player.x + fx, player.y + fy, player.z + fz);
    if (Math.abs(player.bank) > 0.0005) {
      camera.rotateZ(player.bank);
    }
  }

  return { player, lmMap, setMode, teleportTo, update };
}
