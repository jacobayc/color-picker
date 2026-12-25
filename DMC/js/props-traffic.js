import * as THREE from 'three';
import { WORLD } from '../data/world-data.js';
import { DMC_INTERSECTIONS } from '../data/dmc-roads.js';
import { getElev, isInsideAnyBuilding } from './geo-utils.js';

function nearIntersection(x, z, pad = 16) {
  for (const ix of DMC_INTERSECTIONS) {
    if (Math.hypot(x - ix.x, z - ix.z) < ix.radius + pad) return true;
  }
  return false;
}

/**
 * Builds all instanced street props (polyhedral trees, streetlights, traffic signals)
 * and live animated vehicles (60 road cars/buses + 2 x 6-car EMU trains) in <= 10 draw calls.
 */
export function buildPropsAndTraffic(sampledRoads, railSampled, streamSampled, profile = { isMobile: false }) {
  const group = new THREE.Group();
  group.name = 'PropsAndTraffic';

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const isMobile = Boolean(profile.isMobile);

  // =========================================================================
  // 1. Polyhedral Trees (WORLD.trees + sidewalk street trees + stream cherry trees)
  // Uses low-poly Icosahedron(1, 0) x 2 clusters (~83% fewer triangles than detail 1 x 3)
  // =========================================================================
  const treeSpots = [];

  for (let i = 0; i < WORLD.trees.length; i++) {
    if (isMobile && i % 3 === 2) continue; // Keep 67% dense park canopy on mobile
    const [tx, tz, sc, isCherry] = WORLD.trees[i];
    treeSpots.push({ x: tx, z: tz, sc: sc * 1.05, cherry: Boolean(isCherry) });
  }

  const streetTreeSpacing = isMobile ? 28.0 : 20.0;
  for (const sr of sampledRoads) {
    const { road, samples } = sr;
    const treeOff = road.width * 0.5 + Math.min(2.2, road.sidewalk * 0.52);
    let nextDist = 14;
    for (const s of samples) {
      if (s.dist < nextDist) continue;
      nextDist = s.dist + streetTreeSpacing;
      for (const side of [-1, 1]) {
        const tx = s.x + s.nx * treeOff * side;
        const tz = s.z + s.nz * treeOff * side;
        if (nearIntersection(tx, tz, 11)) continue;
        if (isInsideAnyBuilding(tx, tz, 2.4)) continue;
        const sc = 0.85 + ((Math.abs(Math.sin(tx * 0.13 + tz * 0.17)) * 100) % 1) * 0.35;
        treeSpots.push({ x: tx, z: tz, sc, cherry: false });
      }
    }
  }

  {
    let nextDist = 10;
    const bankOff = 13 + 5.8;
    const cherryStep = isMobile ? 24.0 : 18.0;
    for (const s of streamSampled.samples) {
      if (s.dist < nextDist) continue;
      nextDist = s.dist + cherryStep;
      for (const side of [-1, 1]) {
        const tx = s.x + s.nx * bankOff * side;
        const tz = s.z + s.nz * bankOff * side;
        if (isInsideAnyBuilding(tx, tz, 2.4)) continue;
        treeSpots.push({ x: tx, z: tz, sc: 1.05, cherry: true });
      }
    }
  }

  const treeCount = treeSpots.length;
  const trunkGeom = new THREE.CylinderGeometry(0.18, 0.32, 3.6, 5);
  trunkGeom.translate(0, 1.8, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92, metalness: 0.0 });
  const trunkIM = new THREE.InstancedMesh(trunkGeom, trunkMat, treeCount);
  trunkIM.castShadow = false;
  trunkIM.receiveShadow = !isMobile;

  // 2 asymmetric low-poly icosahedron puffs per tree (40 tris/tree vs 240 tris previously)
  const crownGeom = new THREE.IcosahedronGeometry(1.0, 0);
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.0,
    flatShading: true
  });
  const crownIM = new THREE.InstancedMesh(crownGeom, crownMat, treeCount * 2);
  crownIM.castShadow = !isMobile;
  crownIM.receiveShadow = !isMobile;

  const greenPalette = [0x2d5a34, 0x35693c, 0x3f7843, 0x2a5233, 0x4b7f48];
  const cherryPalette = [0xf2b5c8, 0xf7cad9, 0xeba0b9];

  for (let i = 0; i < treeCount; i++) {
    const t = treeSpots[i];
    const gy = getElev(t.x, t.z);
    const seed = Math.abs(Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453);
    const rot = (seed % 1) * Math.PI * 2;

    dummy.position.set(t.x, gy - 0.15, t.z);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(t.sc, t.sc, t.sc);
    dummy.updateMatrix();
    trunkIM.setMatrixAt(i, dummy.matrix);

    const pal = t.cherry ? cherryPalette : greenPalette;
    const baseHex = pal[Math.floor((seed * 7) % pal.length)];
    const offsets = [
      [0, 4.35, 0, 2.5, 2.15, 2.5],
      [Math.cos(rot) * 0.9, 5.45, Math.sin(rot) * 0.9, 1.85, 1.65, 1.85]
    ];
    for (let c = 0; c < 2; c++) {
      const o = offsets[c];
      dummy.position.set(t.x + o[0] * t.sc, gy + o[1] * t.sc, t.z + o[2] * t.sc);
      dummy.rotation.set(c * 0.5, rot + c * 1.3, c * 0.25);
      dummy.scale.set(o[3] * t.sc, o[4] * t.sc, o[5] * t.sc);
      dummy.updateMatrix();
      const idx = i * 2 + c;
      crownIM.setMatrixAt(idx, dummy.matrix);
      color.setHex(baseHex).offsetHSL(0, 0, c === 1 ? 0.035 : -0.02);
      crownIM.setColorAt(idx, color);
    }
  }
  trunkIM.instanceMatrix.needsUpdate = true;
  crownIM.instanceMatrix.needsUpdate = true;
  if (crownIM.instanceColor) crownIM.instanceColor.needsUpdate = true;
  group.add(trunkIM, crownIM);

  // =========================================================================
  // 2. Streetlights (adaptive spacing along arterial & collector sidewalks)
  // =========================================================================
  const lampSpots = [];
  const lampSpacing = isMobile ? 46.0 : 32.0;
  for (const sr of sampledRoads) {
    const { road, samples } = sr;
    if (road.type === 'plaza_road') continue;
    const off = road.width * 0.5 + 0.85;
    let nextDist = 20;
    for (const s of samples) {
      if (s.dist < nextDist) continue;
      nextDist = s.dist + lampSpacing;
      for (const side of [-1, 1]) {
        const lx = s.x + s.nx * off * side;
        const lz = s.z + s.nz * off * side;
        if (nearIntersection(lx, lz, 9)) continue;
        if (isInsideAnyBuilding(lx, lz, 2.0)) continue;
        const yaw = Math.atan2(-s.nx * side, -s.nz * side);
        lampSpots.push({ x: lx, z: lz, yaw });
      }
    }
  }

  const poleGeom = new THREE.CylinderGeometry(0.11, 0.16, 8.2, 6);
  poleGeom.translate(0, 4.1, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.45, metalness: 0.72 });
  const poleIM = new THREE.InstancedMesh(poleGeom, poleMat, Math.max(1, lampSpots.length));

  const armGeom = new THREE.BoxGeometry(0.18, 0.16, 2.2);
  armGeom.translate(0, 8.05, 1.0);
  const armIM = new THREE.InstancedMesh(armGeom, poleMat, Math.max(1, lampSpots.length));

  const headGeom = new THREE.BoxGeometry(0.42, 0.16, 0.75);
  headGeom.translate(0, 7.95, 1.95);
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: new THREE.Color(0xffcf70),
    emissiveIntensity: 0.15,
    roughness: 0.2
  });
  const headIM = new THREE.InstancedMesh(headGeom, lampHeadMat, Math.max(1, lampSpots.length));

  for (let i = 0; i < lampSpots.length; i++) {
    const l = lampSpots[i];
    const gy = getElev(l.x, l.z);
    dummy.position.set(l.x, gy + 0.18, l.z);
    dummy.rotation.set(0, l.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleIM.setMatrixAt(i, dummy.matrix);
    armIM.setMatrixAt(i, dummy.matrix);
    headIM.setMatrixAt(i, dummy.matrix);
  }
  poleIM.instanceMatrix.needsUpdate = true;
  armIM.instanceMatrix.needsUpdate = true;
  headIM.instanceMatrix.needsUpdate = true;
  group.add(poleIM, armIM, headIM);

  // =========================================================================
  // 3. Intersection Traffic Signals
  // =========================================================================
  const sigGroup = new THREE.Group();
  const sigPoleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.7 });
  const sigGreenMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: new THREE.Color(0x22c55e),
    emissiveIntensity: 1.4
  });
  const sigRedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: new THREE.Color(0xef4444),
    emissiveIntensity: 1.4
  });

  const sigPoleG = new THREE.CylinderGeometry(0.14, 0.18, 6.8, 6);
  const sigBoomG = new THREE.BoxGeometry(5.5, 0.18, 0.18);
  const sigBoxG = new THREE.BoxGeometry(1.4, 0.45, 0.3);
  const sigLensG = new THREE.SphereGeometry(0.14, 6, 6);

  for (const ix of DMC_INTERSECTIONS) {
    const corners = [
      [ix.radius * 0.9, ix.radius * 0.9, -0.8],
      [-ix.radius * 0.9, -ix.radius * 0.9, 2.34]
    ];
    for (const [ox, oz, ry] of corners) {
      const sx = ix.x + ox;
      const sz = ix.z + oz;
      if (isInsideAnyBuilding(sx, sz, 1.5)) continue;
      const gy = getElev(sx, sz);
      const sg = new THREE.Group();
      sg.position.set(sx, gy + 0.15, sz);
      sg.rotation.y = ry;

      const p = new THREE.Mesh(sigPoleG, sigPoleMat);
      p.position.y = 3.4;
      sg.add(p);
      const bm = new THREE.Mesh(sigBoomG, sigPoleMat);
      bm.position.set(2.6, 6.4, 0);
      sg.add(bm);
      const bx = new THREE.Mesh(sigBoxG, sigPoleMat);
      bx.position.set(3.8, 6.35, 0.15);
      sg.add(bx);

      const gL = new THREE.Mesh(sigLensG, sigGreenMat);
      gL.position.set(4.15, 6.35, 0.32);
      sg.add(gL);
      const rL = new THREE.Mesh(sigLensG, sigRedMat);
      rL.position.set(3.45, 6.35, 0.32);
      sg.add(rL);
      sigGroup.add(sg);
    }
  }
  group.add(sigGroup);

  // =========================================================================
  // 4. Live Road Traffic (60 Vehicles: Sedans & Seoul Blue/Green Buses)
  // =========================================================================
  const trafficRoads = sampledRoads.filter((sr) =>
    ['seongam', 'worldcup_buk', 'susaek', 'dms'].includes(sr.road.id)
  );
  const vehicleCount = isMobile ? 32 : 60;
  const vehicles = [];
  const sedanColors = [0xf8fafc, 0xcbd5e1, 0x334155, 0x1e3a5f, 0x64748b, 0x991b1b];
  const busColors = [0x1d4ed8, 0x15803d]; // Seoul Trunk Blue / Branch Green

  const vehBodyGeom = new THREE.BoxGeometry(1, 1, 1);
  const vehBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.55 });
  const vehBodyIM = new THREE.InstancedMesh(vehBodyGeom, vehBodyMat, vehicleCount);
  vehBodyIM.castShadow = !isMobile;

  const headLightGeom = new THREE.BoxGeometry(0.84, 0.18, 0.12);
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xfff5d6),
    emissiveIntensity: 1.2
  });
  const headLightIM = new THREE.InstancedMesh(headLightGeom, headLightMat, vehicleCount);

  const tailLightGeom = new THREE.BoxGeometry(0.84, 0.18, 0.12);
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: new THREE.Color(0xff2222),
    emissiveIntensity: 1.2
  });
  const tailLightIM = new THREE.InstancedMesh(tailLightGeom, tailLightMat, vehicleCount);

  for (let i = 0; i < vehicleCount; i++) {
    const sr = trafficRoads[i % trafficRoads.length];
    const dir = i % 2 === 0 ? 1 : -1;
    const isBus = i % 6 === 0;
    const laneIdx = (i >> 1) % 2;
    const laneOff = dir * (sr.road.width * (laneIdx === 0 ? 0.16 : 0.34));
    const speed = isBus ? 9.5 + (i % 3) * 1.4 : 13.0 + (i % 5) * 2.1;

    vehicles.push({
      sr,
      dir,
      isBus,
      laneOff,
      speed,
      u: ((i * 0.173) % 1),
      w: isBus ? 2.45 : 1.85,
      h: isBus ? 3.1 : 1.45,
      l: isBus ? 10.6 : 4.4
    });

    const hex = isBus ? busColors[i % busColors.length] : sedanColors[i % sedanColors.length];
    vehBodyIM.setColorAt(i, color.setHex(hex));
  }
  if (vehBodyIM.instanceColor) vehBodyIM.instanceColor.needsUpdate = true;
  group.add(vehBodyIM, headLightIM, tailLightIM);

  // =========================================================================
  // 5. Gyeongui-Jungang & AREX Trains (2 x 6-car EMU sets)
  // =========================================================================
  const carsPerTrain = 6;
  const totalCars = carsPerTrain * 2;
  const carGeom = new THREE.BoxGeometry(3.1, 3.6, 18.2);
  const carMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.3,
    metalness: 0.45
  });
  const trainIM = new THREE.InstancedMesh(carGeom, carMat, totalCars);
  trainIM.castShadow = true;

  for (let i = 0; i < totalCars; i++) {
    // Train 0: Gyeongui-Jungang mint/silver; Train 1: AREX sky-blue/orange accent
    const hex = i < carsPerTrain ? 0xdbeafe : 0xe0f2fe;
    trainIM.setColorAt(i, color.setHex(hex));
  }
  if (trainIM.instanceColor) trainIM.instanceColor.needsUpdate = true;
  group.add(trainIM);

  const trains = [
    { u: 0.18, dir: 1, trackOff: -5.5, baseSpeed: 22.0 },
    { u: 0.78, dir: -1, trackOff: 5.5, baseSpeed: 24.0 }
  ];

  // Helper to sample position & tangent at normalized parameter u in [0, 1]
  const tmpP = new THREE.Vector3();
  const tmpT = new THREE.Vector3();

  function update(dt, elapsed, nightFactor) {
    // Streetlight glow intensity by time of day
    lampHeadMat.emissiveIntensity = 0.08 + nightFactor * 2.4;
    headLightMat.emissiveIntensity = 0.4 + nightFactor * 2.2;
    tailLightMat.emissiveIntensity = 0.45 + nightFactor * 2.0;

    // Alternate intersection signals gently
    const phase = Math.floor(elapsed / 8) % 2 === 0;
    sigGreenMat.emissiveIntensity = phase ? 1.8 : 0.15;
    sigRedMat.emissiveIntensity = phase ? 0.15 : 1.8;

    // Update 60 road vehicles
    for (let i = 0; i < vehicleCount; i++) {
      const v = vehicles[i];
      v.u += (v.dir * v.speed * dt) / v.sr.length;
      if (v.u > 1) v.u -= 1;
      if (v.u < 0) v.u += 1;

      v.sr.curve.getPointAt(v.u, tmpP);
      v.sr.curve.getTangentAt(v.u, tmpT);
      const tl = Math.hypot(tmpT.x, tmpT.z) || 1;
      const tx = (tmpT.x / tl) * v.dir;
      const tz = (tmpT.z / tl) * v.dir;
      const nx = -tmpT.z / tl;
      const nz = tmpT.x / tl;

      const vx = tmpP.x + nx * v.laneOff;
      const vz = tmpP.z + nz * v.laneOff;
      const gy = getElev(vx, vz) + 0.12;
      const yaw = Math.atan2(tx, tz);

      dummy.position.set(vx, gy + v.h * 0.5, vz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(v.w, v.h, v.l);
      dummy.updateMatrix();
      vehBodyIM.setMatrixAt(i, dummy.matrix);

      // Headlights (+front)
      dummy.position.set(vx + tx * (v.l * 0.5 + 0.05), gy + 0.65, vz + tz * (v.l * 0.5 + 0.05));
      dummy.scale.set(v.w, 1, 1);
      dummy.updateMatrix();
      headLightIM.setMatrixAt(i, dummy.matrix);

      // Taillights (-rear)
      dummy.position.set(vx - tx * (v.l * 0.5 + 0.05), gy + 0.7, vz - tz * (v.l * 0.5 + 0.05));
      dummy.scale.set(v.w, 1, 1);
      dummy.updateMatrix();
      tailLightIM.setMatrixAt(i, dummy.matrix);
    }
    vehBodyIM.instanceMatrix.needsUpdate = true;
    headLightIM.instanceMatrix.needsUpdate = true;
    tailLightIM.instanceMatrix.needsUpdate = true;

    // Update 2 x 6-car trains along DMC_RAIL with gentle slowdown near DMC & Susaek stations
    const railLen = railSampled.length;
    for (let tIdx = 0; tIdx < trains.length; tIdx++) {
      const tr = trains[tIdx];
      // Station positions along curve: Susaek ~0.62, DMC ~0.82
      const nearSt = Math.min(Math.abs(tr.u - 0.62), Math.abs(tr.u - 0.82));
      const spdFactor = nearSt < 0.05 ? 0.35 + (nearSt / 0.05) * 0.65 : 1.0;

      tr.u += (tr.dir * tr.baseSpeed * spdFactor * dt) / railLen;
      if (tr.u > 0.96) {
        tr.u = 0.96;
        tr.dir = -1;
      } else if (tr.u < 0.04) {
        tr.u = 0.04;
        tr.dir = 1;
      }

      const carStepU = 19.2 / railLen;
      for (let c = 0; c < carsPerTrain; c++) {
        const cu = Math.max(0.005, Math.min(0.995, tr.u - tr.dir * c * carStepU));
        railSampled.curve.getPointAt(cu, tmpP);
        railSampled.curve.getTangentAt(cu, tmpT);
        const tl = Math.hypot(tmpT.x, tmpT.z) || 1;
        const tx = tmpT.x / tl;
        const tz = tmpT.z / tl;
        const nx = -tz;
        const nz = tx;

        const cx = tmpP.x + nx * tr.trackOff;
        const cz = tmpP.z + nz * tr.trackOff;
        const gy = getElev(cx, cz) + 0.35;
        const yaw = Math.atan2(tx * tr.dir, tz * tr.dir);

        dummy.position.set(cx, gy + 1.85, cz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        trainIM.setMatrixAt(tIdx * carsPerTrain + c, dummy.matrix);
      }
    }
    trainIM.instanceMatrix.needsUpdate = true;
  }

  return { group, treeCount, lampCount: lampSpots.length, update };
}
