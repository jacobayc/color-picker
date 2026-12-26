/**
 * Articulated Multi-Part Seoul AI Traffic & AREX Airport Train System
 * - ZERO single-box vehicles! Every Seoul blue/green bus, taxi, SUV, and sedan is built
 *   from multi-part shared geometries (body, greenhouse cabin, windows, roof AC/taxi cap,
 *   4 wheels with rims, headlights, and reactive brake lights).
 * - Strictly obeys all 11 Korean traffic signals (decelerates & stops behind stop lines on RED/YELLOW)
 *   and avoids rear-ending lead vehicles or the player's Cybertruck.
 */
import * as THREE from 'three';
import { SANGAM_NODES, SANGAM_EDGES, SANGAM_AI_ROUTES, SANGAM_RAIL } from '../data/sangam-roads.js';
import { getElev } from './geo-utils.js';

function createBusLedTexture(routeNum, destText) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#090d12';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#ff9d1a';
  ctx.font = 'bold 34px "Pretendard", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(routeNum, 12, 34);
  ctx.fillStyle = '#22e584';
  ctx.font = 'bold 24px "Pretendard", sans-serif';
  ctx.fillText(destText, 92, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBusSideWindowsTexture(bodyHex) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bodyHex;
  ctx.fillRect(0, 0, 512, 128);
  // Crisp white Seoul livery horizontal accent stripe
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 84, 512, 12);
  // Dark tinted panoramic passenger windows with vertical pillars
  ctx.fillStyle = '#121c29';
  ctx.fillRect(14, 14, 484, 62);
  ctx.fillStyle = '#263447';
  for (let x = 22; x < 480; x += 68) {
    ctx.fillRect(x, 18, 56, 54);
  }
  // Vertical window mullions
  ctx.fillStyle = '#0b1018';
  for (let x = 80; x < 480; x += 68) {
    ctx.fillRect(x, 14, 6, 62);
  }
  // Front & center boarding doors
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 16, 48, 96);
  ctx.strokeRect(244, 16, 52, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildAITraffic(scene, { isMobile = false, getSignalState, getRoadSurfaceElev }) {
  const group = new THREE.Group();
  scene.add(group);

  // Build quick lookup for edge metadata (width, axis, speed)
  const edgeLookup = new Map();
  for (const e of SANGAM_EDGES) {
    edgeLookup.set(`${e.from}->${e.to}`, e);
    edgeLookup.set(`${e.to}->${e.from}`, e);
  }

  // Shared PBR Materials & Geometries
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.75 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x162231, roughness: 0.16, metalness: 0.55, envMapIntensity: 1.3 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1f242b, roughness: 0.8, metalness: 0.15 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff5df, emissiveIntensity: 1.4 });
  const acMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.5, metalness: 0.15 });

  const busWheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.32, 14);
  busWheelGeo.rotateZ(Math.PI / 2);
  const busRimGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.34, 10);
  busRimGeo.rotateZ(Math.PI / 2);

  const carWheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12);
  carWheelGeo.rotateZ(Math.PI / 2);
  const carRimGeo = new THREE.CylinderGeometry(0.20, 0.20, 0.26, 8);
  carRimGeo.rotateZ(Math.PI / 2);

  // Bus livery textures
  const blueBusSideTex = createBusSideWindowsTexture('#1d5fc4');
  const greenBusSideTex = createBusSideWindowsTexture('#2b8a44');
  const ledBlueTex = createBusLedTexture('271', '상암DMC·홍대');
  const ledGreenTex = createBusLedTexture('7711', '상암·연신내');

  /**
   * Articulated Multi-Part Seoul City Bus (10.6m long, 2.5m wide, 3.1m tall)
   * Local +Z = front, y = 0 ground.
   */
  function createSeoulBusMesh(isBlue) {
    const root = new THREE.Group();
    const paintHex = isBlue ? 0x1d5fc4 : 0x2b8a44;
    const paintMat = new THREE.MeshStandardMaterial({ color: paintHex, roughness: 0.36, metalness: 0.22 });
    const sideMat = new THREE.MeshStandardMaterial({
      map: isBlue ? blueBusSideTex : greenBusSideTex,
      roughness: 0.35,
      metalness: 0.25,
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0x550000,
      emissive: 0xff1e1e,
      emissiveIntensity: 0.9,
    });

    // Main coach hull with textured side windows & boarding doors
    const hullMats = [sideMat, sideMat, acMat, trimMat, paintMat, paintMat];
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.48, 2.42, 10.4), hullMats);
    hull.position.y = 1.62;
    hull.castShadow = !isMobile;
    hull.receiveShadow = true;
    root.add(hull);

    // Rounded aerodynamic upper brow + lower front/rear bumpers
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.48, 0.32), trimMat);
    frontBumper.position.set(0, 0.62, 5.18);
    root.add(frontBumper);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.48, 0.28), trimMat);
    rearBumper.position.set(0, 0.62, -5.18);
    root.add(rearBumper);

    // Wide panoramic front windshield + glowing orange LED route sign
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.34, 1.32, 0.08), glassMat);
    windshield.position.set(0, 1.92, 5.21);
    windshield.rotation.x = -0.06;
    root.add(windshield);

    const ledMat = new THREE.MeshStandardMaterial({
      map: isBlue ? ledBlueTex : ledGreenTex,
      emissiveMap: isBlue ? ledBlueTex : ledGreenTex,
      emissive: 0xffffff,
      emissiveIntensity: 1.5,
    });
    const frontLed = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.34), ledMat);
    frontLed.position.set(0, 2.66, 5.22);
    root.add(frontLed);

    // Rear glass window
    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.92, 0.06), glassMat);
    rearGlass.position.set(0, 2.15, -5.21);
    root.add(rearGlass);

    // Twin roof HVAC / CNG pods
    const pod1 = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.28, 3.2), acMat);
    pod1.position.set(0, 2.96, 0.6);
    const pod2 = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.22, 2.2), acMat);
    pod2.position.set(0, 2.93, -2.8);
    root.add(pod1, pod2);

    // Side mirrors
    for (const sx of [-1, 1]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.16), trimMat);
      mirror.position.set(sx * 1.36, 2.05, 5.05);
      root.add(mirror);
    }

    // Twin LED Headlights & Rear Taillights
    for (const sx of [-0.88, 0.88]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.08), headMat);
      hl.position.set(sx, 0.88, 5.22);
      root.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.08), tailMat);
      tl.position.set(sx, 1.05, -5.22);
      root.add(tl);
    }

    // 4 heavy-duty bus wheels with metallic rims
    const wheels = [];
    for (const [wx, wz] of [[-1.18, 3.15], [1.18, 3.15], [-1.18, -2.95], [1.18, -2.95]]) {
      const wg = new THREE.Group();
      wg.position.set(wx, 0.48, wz);
      wg.add(new THREE.Mesh(busWheelGeo, tireMat), new THREE.Mesh(busRimGeo, rimMat));
      root.add(wg);
      wheels.push(wg);
    }

    return { mesh: root, wheels, tailMat, halfLen: 5.5, radius: 1.85 };
  }

  /**
   * Articulated Multi-Part Modern Sedan / Seoul Taxi / SUV (4.6m long, 1.85m wide)
   */
  function createCarMesh({ color, isTaxi = false, isSuv = false }) {
    const root = new THREE.Group();
    const paintMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.28,
      metalness: 0.45,
      envMapIntensity: 1.25,
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0x550000,
      emissive: 0xff1a1a,
      emissiveIntensity: 0.9,
    });

    // Lower sculpted body (hood + beltline + trunk)
    const bodyH = isSuv ? 0.68 : 0.56;
    const bodyL = isSuv ? 4.55 : 4.65;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.86, bodyH, bodyL), paintMat);
    lower.position.y = 0.34 + bodyH * 0.5;
    lower.castShadow = !isMobile;
    lower.receiveShadow = true;
    root.add(lower);

    // Upper greenhouse cabin (tapered roof + angled windshield + rear glass)
    const cabL = isSuv ? 2.75 : 2.28;
    const cabH = isSuv ? 0.58 : 0.48;
    const cabZ = isSuv ? -0.35 : -0.18;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.58, cabH, cabL), glassMat);
    cab.position.set(0, 0.34 + bodyH + cabH * 0.46, cabZ);
    root.add(cab);

    // Painted roof cap panel on top of greenhouse
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.07, cabL - 0.36), paintMat);
    roof.position.set(0, 0.34 + bodyH + cabH * 0.95, cabZ);
    root.add(roof);

    // Sloped front windshield glass bridging hood -> roof
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.05, 0.78), glassMat);
    ws.position.set(0, 0.34 + bodyH + cabH * 0.46, cabZ + cabL * 0.5 + 0.16);
    ws.rotation.x = 0.68;
    root.add(ws);

    // Sloped rear fastback glass
    const rws = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.05, 0.68), glassMat);
    rws.position.set(0, 0.34 + bodyH + cabH * 0.45, cabZ - cabL * 0.5 - 0.12);
    rws.rotation.x = -0.62;
    root.add(rws);

    // Front radiator grille + bumpers
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.24, 0.08), trimMat);
    grille.position.set(0, 0.54, bodyL * 0.5 + 0.01);
    root.add(grille);

    const fBump = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.18, 0.16), trimMat);
    fBump.position.set(0, 0.35, bodyL * 0.5 - 0.04);
    const rBump = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.18, 0.16), trimMat);
    rBump.position.set(0, 0.35, -bodyL * 0.5 + 0.04);
    root.add(fBump, rBump);

    // Seoul Taxi glowing roof cap sign!
    if (isTaxi) {
      const taxiMat = new THREE.MeshStandardMaterial({
        color: 0xffd13b,
        emissive: 0xffa800,
        emissiveIntensity: 1.5,
      });
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.18, 0.22), taxiMat);
      cap.position.set(0, 0.34 + bodyH + cabH + 0.10, cabZ + 0.15);
      root.add(cap);
    }

    // Modern sleek LED headlights & full-width taillight strip
    for (const sx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.06), headMat);
      hl.position.set(sx, 0.66, bodyL * 0.5 + 0.02);
      root.add(hl);
    }
    const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.10, 0.06), tailMat);
    rearBar.position.set(0, 0.72, -bodyL * 0.5 - 0.01);
    root.add(rearBar);

    // 4 spinning tires with metallic alloy rims
    const wheels = [];
    for (const [wx, wz] of [[-0.90, 1.38], [0.90, 1.38], [-0.90, -1.38], [0.90, -1.38]]) {
      const wg = new THREE.Group();
      wg.position.set(wx, 0.34, wz);
      wg.add(new THREE.Mesh(carWheelGeo, tireMat), new THREE.Mesh(carRimGeo, rimMat));
      root.add(wg);
      wheels.push(wg);
    }

    return { mesh: root, wheels, tailMat, halfLen: 2.45, radius: 1.35 };
  }

  // =========================================================================
  // Spawn Balanced Fleet of Seoul Buses, Taxis, Sedans & SUVs Across All 4 Loops
  // =========================================================================
  const agents = [];
  const fleetConfigs = [
    // Loop 0 (DMC Core: 성암로 <-> 매봉산로 <-> 월드컵북로 <-> 상암산로)
    { routeIdx: 0, seg: 3, t: 0.45, type: 'bus_blue', maxSpd: 11.5, laneSlot: 1 },
    { routeIdx: 0, seg: 0, t: 0.30, type: 'taxi',     maxSpd: 14.0, laneSlot: 0 },
    { routeIdx: 0, seg: 5, t: 0.55, type: 'suv',      color: 0xe8edf3, maxSpd: 13.5, laneSlot: 0 },
    { routeIdx: 0, seg: 8, t: 0.40, type: 'sedan',    color: 0x263140, maxSpd: 14.5, laneSlot: 0 },
    // Loop 1 (Grand DMC Loop: 성암로 <-> 증산로 <-> 월드컵북로 <-> 가양대로)
    { routeIdx: 1, seg: 4, t: 0.20, type: 'bus_green',maxSpd: 11.2, laneSlot: 1 },
    { routeIdx: 1, seg: 7, t: 0.50, type: 'bus_blue', maxSpd: 11.8, laneSlot: 1 },
    { routeIdx: 1, seg: 11,t: 0.45, type: 'taxi',     maxSpd: 14.2, laneSlot: 0 },
    { routeIdx: 1, seg: 15,t: 0.35, type: 'sedan',    color: 0xdbe3ec, maxSpd: 14.8, laneSlot: 0 },
    { routeIdx: 1, seg: 19,t: 0.60, type: 'suv',      color: 0x3b4452, maxSpd: 13.5, laneSlot: 0 },
    // Loop 2 (MBC · TRUTEC · SBS tight downtown loop)
    { routeIdx: 2, seg: 1, t: 0.55, type: 'taxi',     maxSpd: 13.2, laneSlot: 0 },
    { routeIdx: 2, seg: 3, t: 0.30, type: 'sedan',    color: 0x8f1d24, maxSpd: 13.8, laneSlot: 0 },
    { routeIdx: 2, seg: 6, t: 0.50, type: 'bus_green',maxSpd: 10.8, laneSlot: 1 },
    // Loop 3 (DMC Station · Jeungsan-ro · Sangam)
    { routeIdx: 3, seg: 2, t: 0.40, type: 'bus_blue', maxSpd: 11.6, laneSlot: 1 },
    { routeIdx: 3, seg: 5, t: 0.30, type: 'suv',      color: 0x1e3a5f, maxSpd: 13.6, laneSlot: 0 },
    { routeIdx: 3, seg: 9, t: 0.55, type: 'sedan',    color: 0xc2cbd4, maxSpd: 14.0, laneSlot: 0 },
  ];

  const activeCount = isMobile ? 10 : fleetConfigs.length;

  let activeNodes = SANGAM_NODES;
  let activeLookup = edgeLookup;

  function buildRouteSegments(nodeIds, nodesMap = activeNodes, lookupMap = activeLookup) {
    const segs = [];
    for (let i = 0; i < nodeIds.length; i++) {
      const fromId = nodeIds[i];
      const toId = nodeIds[(i + 1) % nodeIds.length];
      const a = nodesMap[fromId];
      const b = nodesMap[toId];
      if (!a || !b) continue;
      const edge = lookupMap.get(`${fromId}->${toId}`) || { width: 16, lanes: 4, axis: 'nwse' };
      let pts = [[a.x, a.z], [b.x, b.z]];
      if (Array.isArray(edge.pts) && edge.pts.length >= 2) {
        pts = edge.from === fromId ? edge.pts : [...edge.pts].reverse();
      }
      for (let k = 0; k < pts.length - 1; k++) {
        const ax = pts[k][0];
        const az = pts[k][1];
        const bx = pts[k + 1][0];
        const bz = pts[k + 1][1];
        const dx = bx - ax;
        const dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 0.8) continue;
        const isLastSubSeg = k === pts.length - 2;
        segs.push({
          fromId,
          toId,
          ax,
          az,
          bx,
          bz,
          ux: dx / len,
          uz: dz / len,
          len,
          width: edge.width || 16,
          lanes: edge.lanes || 4,
          axis: edge.axis || 'nwse',
          toSignal: isLastSubSeg && !!b.signal,
          stopDistFromEnd: isLastSubSeg && b.signal ? (edge.width || 16) * 0.55 + 7.2 : 0,
        });
      }
    }
    return segs;
  }

  let routeSegTables = SANGAM_AI_ROUTES.map((r) => buildRouteSegments(r.nodes));

  for (let i = 0; i < activeCount; i++) {
    const cfg = fleetConfigs[i];
    const segs = routeSegTables[cfg.routeIdx];
    const segIdx = cfg.seg % segs.length;
    const seg = segs[segIdx];

    let rig;
    if (cfg.type === 'bus_blue') rig = createSeoulBusMesh(true);
    else if (cfg.type === 'bus_green') rig = createSeoulBusMesh(false);
    else if (cfg.type === 'taxi') rig = createCarMesh({ color: 0xee6c1e, isTaxi: true });
    else if (cfg.type === 'suv') rig = createCarMesh({ color: cfg.color || 0x475569, isSuv: true });
    else rig = createCarMesh({ color: cfg.color || 0xe2e8f0 });

    group.add(rig.mesh);

    const laneOff = cfg.laneSlot === 1
      ? Math.max(2.6, seg.width * 0.36)
      : Math.max(2.2, seg.width * 0.20);
    const rx = -seg.uz;
    const rz = seg.ux;
    const dist = seg.len * cfg.t;
    const x = seg.ax + seg.ux * dist + rx * laneOff;
    const z = seg.az + seg.uz * dist + rz * laneOff;
    const yaw = Math.atan2(seg.ux, seg.uz);

    agents.push({
      rig,
      segs,
      segIdx,
      dist,
      laneSlot: cfg.laneSlot,
      speed: cfg.maxSpd * 0.6,
      maxSpd: cfg.maxSpd,
      x,
      z,
      yaw,
      isBus: cfg.type.startsWith('bus'),
      braking: false,
    });
  }

  // =========================================================================
  // Articulated 5-Car AREX Airport Express Train Gliding Along SANGAM_RAIL
  // =========================================================================
  const trainGroup = new THREE.Group();
  const trainBodyMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf5, roughness: 0.3, metalness: 0.35 });
  const trainStripeMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35, metalness: 0.25 });
  const trainWinMat = new THREE.MeshStandardMaterial({ color: 0x101c2c, emissive: 0xffdf99, emissiveIntensity: 0.25 });
  const trainCars = [];
  const carCount = isMobile ? 4 : 5;
  for (let c = 0; c < carCount; c++) {
    const car = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.1, 17.5), trainBodyMat);
    hull.position.y = 2.05;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.16, 0.42, 17.55), trainStripeMat);
    stripe.position.y = 1.45;
    const wins = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.95, 15.8), trainWinMat);
    wins.position.y = 2.48;
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 15.0), trimMat);
    bogie.position.y = 0.42;
    car.add(hull, stripe, wins, bogie);
    if (c === 0) {
      const nose = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.2, 1.4), trainBodyMat);
      nose.position.set(0, 1.85, 9.2);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.28, 0.12), headMat);
      hl.position.set(0, 1.35, 9.92);
      car.add(nose, hl);
    }
    trainGroup.add(car);
    trainCars.push(car);
  }
  group.add(trainGroup);

  // Precompute railway cumulative distances
  const railPts = SANGAM_RAIL.pts;
  const railCum = [0];
  for (let i = 1; i < railPts.length; i++) {
    railCum.push(railCum[i - 1] + Math.hypot(railPts[i][0] - railPts[i - 1][0], railPts[i][1] - railPts[i - 1][1]));
  }
  const railTotalLen = railCum[railCum.length - 1];
  let trainDist = 340;

  function sampleRail(d) {
    const wrapped = ((d % railTotalLen) + railTotalLen) % railTotalLen;
    for (let i = 0; i < railPts.length - 1; i++) {
      if (wrapped <= railCum[i + 1] || i === railPts.length - 2) {
        const segLen = railCum[i + 1] - railCum[i] || 1;
        const t = Math.max(0, Math.min(1, (wrapped - railCum[i]) / segLen));
        const ax = railPts[i][0], az = railPts[i][1];
        const bx = railPts[i + 1][0], bz = railPts[i + 1][1];
        return {
          x: ax + (bx - ax) * t,
          z: az + (bz - az) * t,
          yaw: Math.atan2(bx - ax, bz - az),
        };
      }
    }
    return { x: railPts[0][0], z: railPts[0][1], yaw: 0 };
  }

  function update(dt, playerX, playerZ) {
    const cdt = Math.min(0.05, dt);

    // 1. Update road AI vehicles (signal-aware + gap-keeping + player-aware!)
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const seg = a.segs[a.segIdx];
      let targetSpeed = a.maxSpd;

      // (a) Obey upcoming Korean traffic signal at end of current segment!
      if (seg.toSignal && getSignalState) {
        const distToStop = (seg.len - seg.stopDistFromEnd) - a.dist;
        if (distToStop > -1.5 && distToStop < 42) {
          const sig = getSignalState(seg.toId, seg.axis);
          if (sig.phase === 'red' || (sig.phase === 'yellow' && distToStop > 8) || sig.phase === 'left') {
            if (distToStop <= 2.2) {
              targetSpeed = 0;
            } else {
              // Smooth braking curve toward stop line
              targetSpeed = Math.min(targetSpeed, Math.max(0, (distToStop - 1.5) * 0.42));
            }
          }
        }
      }

      // (b) Slow down gently before sharp turns into next segment
      const nextSeg = a.segs[(a.segIdx + 1) % a.segs.length];
      const turnDot = seg.ux * nextSeg.ux + seg.uz * nextSeg.uz;
      if (turnDot < 0.72 && seg.len - a.dist < 22) {
        targetSpeed = Math.min(targetSpeed, 6.2);
      }

      // (c) Maintain safe headway behind any vehicle directly ahead (AI or Player Cybertruck!)
      const fwdX = Math.sin(a.yaw);
      const fwdZ = Math.cos(a.yaw);
      const safeBuffer = a.rig.halfLen + 5.5;

      // Check Player Cybertruck ahead
      const pdx = playerX - a.x;
      const pdz = playerZ - a.z;
      const pAlong = pdx * fwdX + pdz * fwdZ;
      const pLat = Math.abs(-pdx * fwdZ + pdz * fwdX);
      if (pAlong > 0 && pAlong < safeBuffer + 12 && pLat < 2.6) {
        if (pAlong < safeBuffer + 2.5) targetSpeed = 0;
        else targetSpeed = Math.min(targetSpeed, (pAlong - safeBuffer) * 0.7);
      }

      // Check other AI vehicles ahead
      for (let j = 0; j < agents.length; j++) {
        if (i === j) continue;
        const o = agents[j];
        const odx = o.x - a.x;
        const odz = o.z - a.z;
        const distSq = odx * odx + odz * odz;
        if (distSq > 900) continue;
        const oAlong = odx * fwdX + odz * fwdZ;
        const oLat = Math.abs(-odx * fwdZ + odz * fwdX);
        const minGap = a.rig.halfLen + o.rig.halfLen + 3.8;
        if (oAlong > 0 && oAlong < minGap + 14 && oLat < 2.4) {
          if (oAlong < minGap) targetSpeed = 0;
          else targetSpeed = Math.min(targetSpeed, Math.min(o.speed, (oAlong - minGap) * 0.65));
        }
      }

      // Smooth longitudinal acceleration / braking
      const prevSpd = a.speed;
      if (targetSpeed < a.speed) {
        a.speed = Math.max(targetSpeed, a.speed - 9.5 * cdt);
      } else {
        a.speed = Math.min(targetSpeed, a.speed + 4.8 * cdt);
      }
      a.braking = a.speed < prevSpd - 0.04 || (a.speed < 0.4 && targetSpeed < 0.2);
      a.rig.tailMat.emissiveIntensity = a.braking ? 3.8 : 0.85;

      // Advance along route
      a.dist += a.speed * cdt;
      while (a.dist >= a.segs[a.segIdx].len) {
        a.dist -= a.segs[a.segIdx].len;
        a.segIdx = (a.segIdx + 1) % a.segs.length;
      }

      const cur = a.segs[a.segIdx];
      const laneOff = a.laneSlot === 1
        ? Math.max(2.6, cur.width * 0.36)
        : Math.max(2.2, cur.width * 0.20);
      const rx = -cur.uz;
      const rz = cur.ux;
      const targetX = cur.ax + cur.ux * a.dist + rx * laneOff;
      const targetZ = cur.az + cur.uz * a.dist + rz * laneOff;
      const targetYaw = Math.atan2(cur.ux, cur.uz);

      // Smooth position & corner turning interpolation
      const posAlpha = 1 - Math.exp(-9.0 * cdt);
      a.x += (targetX - a.x) * posAlpha;
      a.z += (targetZ - a.z) * posAlpha;
      let dYaw = targetYaw - a.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      a.yaw += dYaw * (1 - Math.exp(-7.5 * cdt));

      const y = getRoadSurfaceElev ? getRoadSurfaceElev(a.x, a.z) : getElev(a.x, a.z) + 0.3;
      a.rig.mesh.position.set(a.x, y, a.z);
      a.rig.mesh.rotation.y = a.yaw;

      // Spin wheels proportional to speed!
      const wheelR = a.isBus ? 0.48 : 0.34;
      const spin = (a.speed * cdt) / wheelR;
      for (const w of a.rig.wheels) w.rotation.x += spin;
    }

    // 2. Update AREX Airport Express Train along Gyeongui-Jungang corridor
    trainDist = (trainDist + 24.0 * cdt) % railTotalLen;
    for (let c = 0; c < trainCars.length; c++) {
      const s = sampleRail(trainDist - c * 18.4);
      const y = getElev(s.x, s.z) + 0.26;
      trainCars[c].position.set(s.x, y, s.z);
      trainCars[c].rotation.y = s.yaw;
    }
  }

  /**
   * Bumper collision against AI buses & cars so the Cybertruck bounces cleanly off traffic!
   */
  function resolvePlayerCollision(px, pz, playerRadius = 2.0) {
    let cx = px;
    let cz = pz;
    let hit = false;
    let nx = 0;
    let nz = 0;

    for (const a of agents) {
      const dx = cx - a.x;
      const dz = cz - a.z;
      const maxR = a.rig.halfLen + playerRadius + 1.5;
      if (dx * dx + dz * dz > maxR * maxR) continue;

      // Transform player position into AI vehicle local oriented box frame
      const fwdX = Math.sin(a.yaw);
      const fwdZ = Math.cos(a.yaw);
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const localZ = dx * fwdX + dz * fwdZ;
      const localX = dx * rightX + dz * rightZ;

      const halfW = a.isBus ? 1.32 : 0.98;
      const halfL = a.rig.halfLen;
      const clampedX = Math.max(-halfW, Math.min(halfW, localX));
      const clampedZ = Math.max(-halfL, Math.min(halfL, localZ));
      const diffX = localX - clampedX;
      const diffZ = localZ - clampedZ;
      const distSq = diffX * diffX + diffZ * diffZ;

      if (distSq < playerRadius * playerRadius) {
        const dist = Math.sqrt(distSq);
        let lnx, lnz, pen;
        if (dist > 1e-4) {
          lnx = diffX / dist;
          lnz = diffZ / dist;
          pen = playerRadius - dist + 0.05;
        } else {
          lnx = 1;
          lnz = 0;
          pen = playerRadius + halfW;
        }
        nx = lnx * rightX + lnz * fwdX;
        nz = lnx * rightZ + lnz * fwdZ;
        cx += nx * pen;
        cz += nz * pen;
        hit = true;
      }
    }
    return { x: cx, z: cz, hit, nx, nz };
  }

  function setNightFactor(nf) {
    headMat.emissiveIntensity = 1.2 + nf * 2.4;
    trainWinMat.emissiveIntensity = 0.15 + nf * 1.6;
  }

  function setRoadNetwork({ nodes, edges, aiRoutes }) {
    if (!nodes || !edges || !Array.isArray(aiRoutes) || !aiRoutes.length) return;
    const nextLookup = new Map();
    for (const e of edges) {
      nextLookup.set(`${e.from}->${e.to}`, e);
      if (!e.oneWay) nextLookup.set(`${e.to}->${e.from}`, e);
    }
    const nextTables = aiRoutes
      .map((r) => buildRouteSegments(r.nodes, nodes, nextLookup))
      .filter((t) => t.length >= 3);
    if (!nextTables.length) return;

    activeNodes = nodes;
    activeLookup = nextLookup;
    routeSegTables = nextTables;

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const segs = routeSegTables[i % routeSegTables.length];
      const segIdx = (i * 2) % segs.length;
      const seg = segs[segIdx];
      const laneOff = a.laneSlot === 1
        ? Math.max(2.4, seg.width * 0.35)
        : Math.max(2.0, seg.width * 0.19);
      const rx = -seg.uz;
      const rz = seg.ux;
      a.segs = segs;
      a.segIdx = segIdx;
      a.dist = seg.len * ((i * 0.27) % 0.8 + 0.1);
      a.x = seg.ax + seg.ux * a.dist + rx * laneOff;
      a.z = seg.az + seg.uz * a.dist + rz * laneOff;
      a.yaw = Math.atan2(seg.ux, seg.uz);
    }
  }

  // Place all vehicles on road at frame 0
  update(0.016, 9999, 9999);

  return {
    group,
    agents,
    update,
    resolvePlayerCollision,
    setNightFactor,
    setRoadNetwork,
  };
}
