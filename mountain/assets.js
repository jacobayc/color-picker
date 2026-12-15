import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng, getHeight, getNormal, trailCenterX, noise2, HIKE_SUMMIT_WAYPOINTS } from './terrain.js';
import {
  createHoarfrostCardTextures,
  createSnowPineBoughTexture,
  createPaleGraniteTexture,
  createSummitStoneTexture,
  createSummitPlaqueTexture,
  createSummitNoticeTexture,
  createWinterScrubTexture,
  createTrailMapTexture,
  createSignpostTexture,
  createTentGlowMap,
} from './textures.js';

export const SAEBONG_DECK = {
  x: 24.5,
  z: 106.0,
  y: getHeight(21.2, 106.0) + 0.96,
  width: 5.8,
  depth: 7.4,
};

export const SUMMIT_STONE_POS = {
  x: 4.0,
  z: -318.0,
};

export const KT_TOWER_POS = {
  x: -26.0,
  z: 134.0,
};

function makeSegmentCylinder(p0, p1, rBottom, rTop, radialSegs = 6) {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length();
  if (len < 0.001) return null;
  const geo = new THREE.CylinderGeometry(rTop, rBottom, len, radialSegs, 1, false);
  const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize()
  );
  const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(mat);
  return geo;
}

function createBeveledSnowBrickGeo() {
  const geo = new THREE.BoxGeometry(0.62, 0.30, 0.34, 2, 2, 2);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const ax = Math.abs(v.x) / 0.31;
    const ay = Math.abs(v.y) / 0.15;
    const az = Math.abs(v.z) / 0.17;
    if (ax > 0.7 && ay > 0.7) {
      v.x *= 0.93;
      v.y *= 0.92;
    }
    if (az > 0.7 && ay > 0.7) {
      v.z *= 0.93;
      v.y *= 0.92;
    }
    pos.setXYZ(i, v.x, v.y, v.z);

    const tY = (v.y + 0.15) / 0.30;
    colors[i * 3]     = 0.82 + tY * 0.16;
    colors[i * 3 + 1] = 0.88 + tY * 0.11;
    colors[i * 3 + 2] = 0.97 + tY * 0.03;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function createGraniteRockGeo() {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = noise2(v.x * 2.1 + 3.4, v.z * 2.1 + v.y * 1.7);
    const facet = 0.76 + n * 0.44;
    v.multiplyScalar(facet);
    v.y *= 0.72;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();

  const norm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const ny = norm.getY(i);
    const snow = THREE.MathUtils.smoothstep(ny, 0.42, 0.78);
    colors[i * 3]     = THREE.MathUtils.lerp(0.32, 0.94, snow);
    colors[i * 3 + 1] = THREE.MathUtils.lerp(0.34, 0.96, snow);
    colors[i * 3 + 2] = THREE.MathUtils.lerp(0.39, 1.00, snow);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Multi-tier alpha-cutout drooping snow-laden Korean fir / pine crown geometry.
 * Uses overlapping radial angled bough planes so a single InstancedMesh renders
 * rich snowy coniferous trees from 360° angles.
 */
function createSnowPineCrownGeo() {
  const parts = [];
  const tiers = [
    { y: 2.65, tilt: 1.06, w: 3.00, h: 2.35, count: 5, phase: 0.0 },
    { y: 3.65, tilt: 0.98, w: 2.55, h: 2.10, count: 5, phase: 0.34 },
    { y: 4.65, tilt: 0.90, w: 2.05, h: 1.85, count: 4, phase: 0.18 },
    { y: 5.55, tilt: 0.80, w: 1.55, h: 1.55, count: 4, phase: 0.52 },
    { y: 6.35, tilt: 0.68, w: 1.10, h: 1.25, count: 3, phase: 0.25 },
  ];

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3(1, 1, 1);

  for (const t of tiers) {
    for (let i = 0; i < t.count; i++) {
      const yaw = (i / t.count) * Math.PI * 2 + t.phase;
      const card = new THREE.PlaneGeometry(t.w, t.h, 2, 2);
      // Translate stem attachment (top of canvas, +Y) to the trunk axis
      card.translate(0, -t.h * 0.42, 0);

      // Gentle downward snow-weight bow along outer wing tips & lower needle fringe
      const cPos = card.attributes.position;
      for (let v = 0; v < cPos.count; v++) {
        const vx = cPos.getX(v);
        const vy = cPos.getY(v);
        const wingBow = Math.abs(vx / (t.w * 0.5)) * 0.24;
        const tipBow = vy < -t.h * 0.35 ? Math.abs(vy + t.h * 0.35) * 0.22 : 0;
        cPos.setZ(v, cPos.getZ(v) - wingBow - tipBow);
      }
      card.computeVertexNormals();

      q.setFromEuler(new THREE.Euler(-t.tilt, yaw, 0, 'YXZ'));
      p.set(0, t.y, 0);
      m.compose(p, q, s);
      card.applyMatrix4(m);
      parts.push(card);
    }
  }

  // Spire tip crossed vertical planes (rotated PI in Z so tip tapers upward)
  for (let i = 0; i < 2; i++) {
    const tip = new THREE.PlaneGeometry(0.95, 1.25);
    q.setFromEuler(new THREE.Euler(0, i * Math.PI * 0.5 + 0.3, Math.PI));
    p.set(0, 6.95, 0);
    m.compose(p, q, s);
    tip.applyMatrix4(m);
    parts.push(tip);
  }

  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());

  // Soften lighting normals upward so snowy pine boughs catch sky & sunrise light naturally
  const norm = merged.attributes.normal;
  for (let i = 0; i < norm.count; i++) {
    const nx = norm.getX(i) * 0.65;
    const ny = Math.max(0.32, Math.abs(norm.getY(i)) * 0.85 + 0.35);
    const nz = norm.getZ(i) * 0.65;
    const len = Math.hypot(nx, ny, nz) || 1;
    norm.setXYZ(i, nx / len, ny / len, nz / len);
  }
  return merged;
}

/**
 * Clustered winter reed blades (겨울 억새) instanced geometry.
 */
function createWinterReedClusterGeo() {
  const blades = [];
  const rng = createRng(7712);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3(1, 1, 1);

  for (let i = 0; i < 7; i++) {
    const h = 0.62 + rng() * 0.55;
    const g = new THREE.ConeGeometry(0.028, h, 3, 2);
    g.translate(0, h * 0.5, 0);
    const pos = g.attributes.position;
    const bend = 0.16 + rng() * 0.22;
    for (let v = 0; v < pos.count; v++) {
      const py = pos.getY(v);
      const t = py / h;
      pos.setZ(v, pos.getZ(v) + t * t * bend);
    }
    g.computeVertexNormals();

    const ang = (i / 7) * Math.PI * 2 + rng() * 0.45;
    p.set((rng() - 0.5) * 0.22, 0, (rng() - 0.5) * 0.22);
    q.setFromEuler(new THREE.Euler(0.1 + rng() * 0.18, ang, 0));
    m.compose(p, q, s);
    g.applyMatrix4(m);
    blades.push(g);
  }
  const merged = mergeGeometries(blades);
  blades.forEach((g) => g.dispose());
  return merged;
}

/**
 * 3 intersecting alpha-cutout planes forming a dense dark-brown winter scrub shrub (~1.8m wide x 1.75m tall).
 */
function createWinterScrubBushGeo() {
  const planes = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3(1, 1, 1);

  for (let i = 0; i < 3; i++) {
    const plane = new THREE.PlaneGeometry(1.85, 1.78, 2, 2);
    const tilt = (i - 1) * 0.08;
    q.setFromEuler(new THREE.Euler(tilt, (i * Math.PI) / 3, 0, 'YXZ'));
    p.set(0, 0.84, 0);
    m.compose(p, q, s);
    plane.applyMatrix4(m);
    planes.push(plane);
  }
  const merged = mergeGeometries(planes);
  planes.forEach((g) => g.dispose());

  // Soft upward-biased normals so bare winter twigs catch low-angle winter sun naturally
  const norm = merged.attributes.normal;
  for (let i = 0; i < norm.count; i++) {
    const nx = norm.getX(i) * 0.55;
    const ny = Math.max(0.35, Math.abs(norm.getY(i)) * 0.85 + 0.35);
    const nz = norm.getZ(i) * 0.55;
    const len = Math.hypot(nx, ny, nz) || 1;
    norm.setXYZ(i, nx / len, ny / len, nz / len);
  }
  return merged;
}

/**
 * Alpha-cutout green chain-link steel mesh fence texture matching left enclosure in image.png.
 */
function createGreenFenceTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = 4.5;
  const step = 32;
  for (let offset = -size; offset < size * 2; offset += step) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(offset + size, 0);
    ctx.lineTo(offset, size);
    ctx.stroke();
  }

  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = 7;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildMountainAssets(textures) {
  const rng = createRng(11572026);
  const group = new THREE.Group();
  group.name = 'mountain-assets';

  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.bark.map,
    bumpMap: textures.bark.bumpMap,
    bumpScale: 0.08,
    roughness: 0.92,
    metalness: 0.02,
  });

  const rockMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.rock.map,
    normalMap: textures.rock.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.88,
    metalness: 0.04,
  });

  const deckWoodMat = new THREE.MeshStandardMaterial({
    map: textures.wood.map,
    normalMap: textures.wood.normalMap,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.85,
    metalness: 0.04,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x202631,
    roughness: 0.45,
    metalness: 0.78,
  });

  const snowCapMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5ff,
    map: textures.snow.map,
    normalMap: textures.snow.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.76,
    metalness: 0.02,
  });

  const beaconLights = [];
  const beaconGeo = new THREE.SphereGeometry(0.24, 8, 8);

  // ---------------------------------------------------------------------------
  // 1. REAL SEONJARYEONG 1,157m SUMMIT MONOLITH & PLAZA (백두대간선자령 정상석)
  // ---------------------------------------------------------------------------
  const summitGroup = new THREE.Group();
  const sX = SUMMIT_STONE_POS.x;
  const sZ = SUMMIT_STONE_POS.z;
  const sY = getHeight(sX, sZ);
  summitGroup.position.set(sX, sY - 0.08, sZ);
  // Face due South (+Z) squarely toward incoming snow trail hikers
  summitGroup.rotation.y = 0.0;

  const paleGranite = createPaleGraniteTexture();
  const paleGraniteMat = new THREE.MeshStandardMaterial({
    map: paleGranite.map,
    bumpMap: paleGranite.bumpMap,
    bumpScale: 0.025,
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.03,
  });

  // Gravel-and-snow inner plaza pad inside granite curb (4.8m x 3.8m)
  const padMat = new THREE.MeshStandardMaterial({
    map: paleGranite.map,
    color: 0xd8d5cd,
    roughness: 0.94,
    metalness: 0.01,
  });
  const innerPad = new THREE.Mesh(new THREE.BoxGeometry(4.85, 0.22, 3.85), padMat);
  innerPad.position.y = 0.09;
  innerPad.receiveShadow = true;
  summitGroup.add(innerPad);

  // Corner winter snow drifts inside curb border
  [
    [-1.85, 1.45, 0.78, 0.58],
    [1.92, 1.42, 0.68, 0.54],
    [-1.88, -1.42, 0.85, 0.62],
    [1.82, -1.48, 0.72, 0.56],
  ].forEach(([dx, dz, rx, rz]) => {
    const cornerDrift = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 5), snowCapMat);
    cornerDrift.scale.set(rx, 0.22, rz);
    cornerDrift.position.set(dx, 0.20, dz);
    cornerDrift.receiveShadow = true;
    summitGroup.add(cornerDrift);
  });

  // 22-block Rectangular Granite Curb Enclosure (5.2m x 4.2m)
  const curbGeo = new THREE.BoxGeometry(0.72, 0.34, 0.30, 3, 2, 2);
  const curbPos = curbGeo.attributes.position;
  for (let i = 0; i < curbPos.count; i++) {
    const vx = curbPos.getX(i);
    const vy = curbPos.getY(i);
    const vz = curbPos.getZ(i);
    if (vy > 0.10) {
      const n = (noise2(vx * 7.2 + 1.1, vz * 7.2 + 2.3) - 0.5) * 0.035;
      curbPos.setXYZ(i, vx * 0.96, vy + n, vz * 0.92);
    }
  }
  curbGeo.computeVertexNormals();

  // 7 front blocks + 7 back blocks + 4 left blocks + 4 right blocks = 22 total blocks
  for (let i = 0; i < 7; i++) {
    const bx = -2.28 + i * 0.76;
    for (const side of [1, -1]) {
      const blk = new THREE.Mesh(curbGeo, paleGraniteMat);
      blk.position.set(bx, 0.16, side * 2.08 + (rng() - 0.5) * 0.03);
      blk.rotation.y = (rng() - 0.5) * 0.05;
      blk.castShadow = true;
      blk.receiveShadow = true;
      summitGroup.add(blk);
    }
  }
  for (let i = 0; i < 4; i++) {
    const bz = -1.24 + i * 0.825;
    for (const side of [-1, 1]) {
      const blk = new THREE.Mesh(curbGeo, paleGraniteMat);
      blk.position.set(side * 2.58 + (rng() - 0.5) * 0.03, 0.16, bz);
      blk.rotation.y = Math.PI * 0.5 + (rng() - 0.5) * 0.05;
      blk.castShadow = true;
      blk.receiveShadow = true;
      summitGroup.add(blk);
    }
  }

  // Broad Sculpted Dome-Shouldered Granite Pedestal (2.38m x 1.16m x 1.24m)
  const pedGeo = new THREE.BoxGeometry(2.38, 1.16, 1.24, 16, 12, 8);
  const pPos = pedGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    let vx = pPos.getX(i);
    let vy = pPos.getY(i);
    let vz = pPos.getZ(i);
    const hT = THREE.MathUtils.clamp((vy + 0.58) / 1.16, 0, 1);
    const nx = vx / 1.19;
    const nz = vz / 0.62;
    // Rounded boulder shoulders peaking gently across upper horizontal span
    const shoulderDrop = Math.pow(Math.abs(nx), 2.3) * 0.34 * hT + Math.pow(Math.abs(nz), 2.2) * 0.16 * hT;
    const radialTaper = 1.0 - Math.pow(hT, 1.8) * 0.16;
    const n = (noise2(vx * 2.4 + 4.1, vz * 2.4 + vy * 2.1) - 0.5) * 0.07;
    // Keep center front plaque mount planar
    const isPlaqueZone = vz > 0.38 && Math.abs(vx) < 0.45 && vy < 0.25 && vy > -0.45;
    vx = vx * radialTaper + (isPlaqueZone ? 0 : n * 0.55);
    vy = vy - shoulderDrop + (isPlaqueZone ? 0 : n * 0.35);
    vz = vz * radialTaper + (isPlaqueZone ? 0 : n * 0.55);
    pPos.setXYZ(i, vx, vy, vz);
  }
  pedGeo.computeVertexNormals();
  const pedestal = new THREE.Mesh(pedGeo, paleGraniteMat);
  pedestal.position.set(0, 0.76, 0);
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  summitGroup.add(pedestal);

  // Polished Black Granite Coordinate Plaque embedded into front pedestal
  const plaqueTex = createSummitPlaqueTexture();
  const plaqueMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.44, 0.045),
    [
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.24, metalness: 0.18 }),
      darkMetalMat,
    ]
  );
  plaqueMesh.position.set(0, 0.66, 0.605);
  plaqueMesh.rotation.x = -0.05;
  plaqueMesh.castShadow = true;
  summitGroup.add(plaqueMesh);

  // Towering 4.2m Sculpted Vertical Granite Stele (1.26m x 2.85m x 0.64m on pedestal top)
  const steleGeo = new THREE.BoxGeometry(1.26, 2.85, 0.64, 14, 28, 6);
  const stPos = steleGeo.attributes.position;
  for (let i = 0; i < stPos.count; i++) {
    let vx = stPos.getX(i);
    let vy = stPos.getY(i);
    let vz = stPos.getZ(i);
    const hT = THREE.MathUtils.clamp((vy + 1.425) / 2.85, 0, 1);
    const nx = vx / 0.63;

    // Gentle vertical boulder contour & rounded natural peak above hT = 0.84
    const peakTaper = hT > 0.84 ? Math.pow((hT - 0.84) / 0.16, 1.45) * 0.44 : 0.0;
    const widthFactor = 1.0 - hT * 0.08 - peakTaper + Math.sin(hT * Math.PI * 2.2) * 0.045;
    const crownDrop = Math.pow(Math.abs(nx), 2.1) * 0.30 * Math.pow(hT, 3.0);

    const edgeWobble = (noise2(vy * 2.3 + 2.7, vx * 3.1 + vz * 3.4) - 0.5) * 0.095;
    const zTaper = 1.0 - hT * 0.18;

    // Keep front text face (+Z) cleanly planar with soft edge relief only along far margins/top crest
    const isFrontFace = vz > 0.24;
    const marginMask = THREE.MathUtils.smoothstep(Math.abs(nx), 0.72, 1.0);
    vx = vx * widthFactor + (isFrontFace ? marginMask * edgeWobble * 0.55 : edgeWobble * 0.85);
    vy = vy - crownDrop + (isFrontFace ? 0 : edgeWobble * 0.35);
    vz = isFrontFace
      ? 0.32 * zTaper - marginMask * 0.025
      : vz * zTaper + edgeWobble * 0.75;

    stPos.setXYZ(i, vx, vy, vz);
  }
  steleGeo.computeVertexNormals();

  const summitTex = createSummitStoneTexture();
  const steleFrontMat = new THREE.MeshStandardMaterial({
    map: summitTex.map,
    bumpMap: summitTex.bumpMap,
    bumpScale: 0.05,
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.03,
  });
  const steleMesh = new THREE.Mesh(steleGeo, [
    paleGraniteMat,
    paleGraniteMat,
    paleGraniteMat,
    paleGraniteMat,
    steleFrontMat,
    paleGraniteMat,
  ]);
  steleMesh.position.set(0, 2.58, 0);
  steleMesh.castShadow = true;
  steleMesh.receiveShadow = true;
  summitGroup.add(steleMesh);

  group.add(summitGroup);

  // Forest-Green Steel-Mesh Protective Fence Enclosure on Left (x = -7.2..-2.2, z = -324..-319)
  const fenceGroup = new THREE.Group();
  const greenPoleMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.45, metalness: 0.42 });
  const greenMeshTex = createGreenFenceTexture();
  const greenMeshMat = new THREE.MeshStandardMaterial({
    map: greenMeshTex,
    alphaTest: 0.25,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.55,
  });

  const fencePanels = [
    [-7.2, -319.0, -2.2, -319.0],
    [-2.2, -319.0, -2.2, -324.0],
    [-2.2, -324.0, -7.2, -324.0],
    [-7.2, -324.0, -7.2, -319.0],
  ];
  const fenceH = 1.52;
  fencePanels.forEach(([x0, z0, x1, z1]) => {
    const y0 = getHeight(x0, z0);
    const y1 = getHeight(x1, z1);
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0);

    // Posts (including midpoint)
    [0, 0.5, 1].forEach((t) => {
      const px = THREE.MathUtils.lerp(x0, x1, t);
      const pz = THREE.MathUtils.lerp(z0, z1, t);
      const py = getHeight(px, pz);
      const fPost = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, fenceH + 0.18, 6), greenPoleMat);
      fPost.position.set(px, py + fenceH * 0.5, pz);
      fPost.castShadow = true;
      fenceGroup.add(fPost);
    });

    // Top & bottom horizontal green rails
    for (const rh of [0.16, fenceH - 0.04]) {
      const railGeo = makeSegmentCylinder(
        new THREE.Vector3(x0, y0 + rh, z0),
        new THREE.Vector3(x1, y1 + rh, z1),
        0.024, 0.024, 5
      );
      if (railGeo) fenceGroup.add(new THREE.Mesh(railGeo, greenPoleMat));
    }

    // Wire-mesh panel plane
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(len, fenceH - 0.22), greenMeshMat);
    panel.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5 + fenceH * 0.5 + 0.06, (z0 + z1) * 0.5);
    panel.rotation.y = yaw + Math.PI * 0.5;
    fenceGroup.add(panel);
  });

  // Small brown wooden ecology sign mounted inside green fence facing plaza (just like image.png)
  const ecoTex = createSignpostTexture('고산초지 보호구역', '자연생태 복원 관찰지');
  const ecoSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.58, 0.05),
    [deckWoodMat, deckWoodMat, deckWoodMat, deckWoodMat, new THREE.MeshStandardMaterial({ map: ecoTex, roughness: 0.72 }), deckWoodMat]
  );
  ecoSign.position.set(-4.7, getHeight(-4.7, -320.2) + 0.85, -320.2);
  ecoSign.rotation.x = -0.35;
  ecoSign.rotation.y = 0.25;
  fenceGroup.add(ecoSign);
  group.add(fenceGroup);

  // White-and-Green 안내문 Notice Board on Right-Rear (x=+9.2, z=-321.5)
  const noticeX = 9.2, noticeZ = -321.5;
  const noticeGroup = new THREE.Group();
  noticeGroup.position.set(noticeX, getHeight(noticeX, noticeZ) - 0.08, noticeZ);
  noticeGroup.rotation.y = -0.14;
  for (const px of [-0.54, 0.54]) {
    const nPost = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 1.88, 6), greenPoleMat);
    nPost.position.set(px, 0.94, 0);
    nPost.castShadow = true;
    noticeGroup.add(nPost);
  }
  const noticeTex = createSummitNoticeTexture();
  const noticeBoard = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 1.02, 0.045),
    [
      greenPoleMat, greenPoleMat, greenPoleMat, greenPoleMat,
      new THREE.MeshStandardMaterial({ map: noticeTex, roughness: 0.62 }),
      greenPoleMat,
    ]
  );
  noticeBoard.position.set(0, 1.38, 0);
  noticeBoard.castShadow = true;
  noticeGroup.add(noticeBoard);
  group.add(noticeGroup);

  // Two Pale Granite Resting Benches on Right Edge (x=+9.6, z=-314.0 & x=+10.2, z=-310.2)
  [
    { x: 9.6, z: -314.0, ry: -Math.PI * 0.45 },
    { x: 10.2, z: -310.2, ry: -Math.PI * 0.52 },
  ].forEach((b) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, getHeight(b.x, b.z) - 0.06, b.z);
    bGroup.rotation.y = b.ry;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.14, 0.46), paleGraniteMat);
    seat.position.y = 0.42;
    seat.castShadow = true;
    seat.receiveShadow = true;
    bGroup.add(seat);
    for (const lx of [-0.54, 0.54]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.38), paleGraniteMat);
      leg.position.set(lx, 0.18, 0);
      leg.castShadow = true;
      bGroup.add(leg);
    }
    group.add(bGroup);
  });

  // National Triangulation Survey Mark (삼각점) at (0.4, -313.6)
  const trigX = 0.4, trigZ = -313.6;
  const trigGroup = new THREE.Group();
  trigGroup.position.set(trigX, getHeight(trigX, trigZ) - 0.04, trigZ);
  const trigPost = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.22), paleGraniteMat);
  trigPost.position.y = 0.16;
  const trigBrass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.03, 12),
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.75 })
  );
  trigBrass.position.y = 0.325;
  trigGroup.add(trigPost, trigBrass);
  for (const [cx, cz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.18, 0.10), paleGraniteMat);
    corner.position.set(cx, 0.09, cz);
    trigGroup.add(corner);
  }
  group.add(trigGroup);

  // Helper to build Baekdudaegan Wooden Signpost
  function addSignpost(sx, sz, rotY, planks) {
    const sy = getHeight(sx, sz);
    const spGroup = new THREE.Group();
    spGroup.position.set(sx, sy - 0.15, sz);
    spGroup.rotation.y = rotY;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.085, 2.35, 8), deckWoodMat);
    post.position.y = 1.17;
    post.castShadow = true;
    spGroup.add(post);

    planks.forEach((pl, idx) => {
      const boardTex = createSignpostTexture(pl.title, pl.sub);
      const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.82 });
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.22, 0.045), [
        deckWoodMat, deckWoodMat, deckWoodMat, deckWoodMat, boardMat, boardMat,
      ]);
      board.position.set(pl.side * 0.28, 2.02 - idx * 0.27, 0);
      board.rotation.y = pl.yawOffset || 0;
      board.castShadow = true;
      spGroup.add(board);
    });
    group.add(spGroup);
  }

  // Summit Baekdudaegan signpost (-2.8, -310.8)
  addSignpost(-2.8, -310.8, 0.22, [
    { title: '← 곤신봉 4.8km', sub: '매봉 · 소황병산', side: -1, yawOffset: 0.12 },
    { title: '대관령 5.7km →', sub: '국사성황당 · 새봉', side: 1, yawOffset: -0.10 },
  ]);

  // Solar Multi-Purpose Rescue Location Post (다목적 위치표지판 선자령 01-12) at (11.4, -318.2)
  const rescueGroup = new THREE.Group();
  rescueGroup.position.set(11.4, getHeight(11.4, -318.2) - 0.1, -318.2);
  const rescuePole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.85, 8), darkMetalMat);
  rescuePole.position.y = 1.42;
  rescuePole.castShadow = true;
  const rescueSignTex = createSignpostTexture('현위치 선자령 01-12', '긴급구조 119 · 해발 1,157m');
  const rescuePlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.34, 0.04),
    new THREE.MeshStandardMaterial({ map: rescueSignTex, color: 0xfbbf24, roughness: 0.5 })
  );
  rescuePlate.position.set(0, 1.95, 0.05);
  const solarPanel = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.04, 0.38),
    new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.28, metalness: 0.65 })
  );
  solarPanel.position.set(0, 2.86, 0.06);
  solarPanel.rotation.x = 0.55;
  rescueGroup.add(rescuePole, rescuePlate, solarPanel);
  group.add(rescueGroup);

  // ---------------------------------------------------------------------------
  // 2. KT 송신소 (항공무선표지소 34m 빨강·하양 철탑 + 중계소 건물 at -26, 134)
  // ---------------------------------------------------------------------------
  const ktGroup = new THREE.Group();
  const ktX = KT_TOWER_POS.x;
  const ktZ = KT_TOWER_POS.z;
  const ktY = getHeight(ktX, ktZ);
  ktGroup.position.set(ktX, ktY - 0.25, ktZ);

  const redPaintMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.32 });
  const whitePaintMat = new THREE.MeshStandardMaterial({ color: 0xe8edf4, roughness: 0.42, metalness: 0.25 });
  const redParts = [];
  const whiteParts = [];

  const towerH = 29.0;
  const bays = 8;
  const baseHalf = 2.15;
  const topHalf = 0.58;

  for (let b = 0; b < bays; b++) {
    const t0 = b / bays;
    const t1 = (b + 1) / bays;
    const y0 = t0 * towerH;
    const y1 = t1 * towerH;
    const w0 = THREE.MathUtils.lerp(baseHalf, topHalf, t0);
    const w1 = THREE.MathUtils.lerp(baseHalf, topHalf, t1);
    const bucket = b % 2 === 0 ? redParts : whiteParts;

    const c0 = [
      new THREE.Vector3(-w0, y0, -w0),
      new THREE.Vector3(w0, y0, -w0),
      new THREE.Vector3(w0, y0, w0),
      new THREE.Vector3(-w0, y0, w0),
    ];
    const c1 = [
      new THREE.Vector3(-w1, y1, -w1),
      new THREE.Vector3(w1, y1, -w1),
      new THREE.Vector3(w1, y1, w1),
      new THREE.Vector3(-w1, y1, w1),
    ];

    for (let s = 0; s < 4; s++) {
      const sn = (s + 1) % 4;
      // Main corner leg
      const leg = makeSegmentCylinder(c0[s], c1[s], 0.085, 0.075, 5);
      if (leg) bucket.push(leg);
      // Horizontal top girt
      const girt = makeSegmentCylinder(c1[s], c1[sn], 0.042, 0.042, 4);
      if (girt) bucket.push(girt);
      // X-bracing diagonals on each side
      const d1 = makeSegmentCylinder(c0[s], c1[sn], 0.032, 0.032, 4);
      const d2 = makeSegmentCylinder(c0[sn], c1[s], 0.032, 0.032, 4);
      if (d1) bucket.push(d1);
      if (d2) bucket.push(d2);
    }
  }

  // Top spire 29m -> 34.2m
  const spireBot = new THREE.Vector3(0, towerH, 0);
  const spireTop = new THREE.Vector3(0, 34.2, 0);
  const spireGeo = makeSegmentCylinder(spireBot, spireTop, 0.14, 0.04, 6);
  if (spireGeo) redParts.push(spireGeo);

  if (redParts.length) {
    const redMesh = new THREE.Mesh(mergeGeometries(redParts), redPaintMat);
    redMesh.castShadow = true;
    redMesh.receiveShadow = true;
    ktGroup.add(redMesh);
    redParts.forEach((g) => g.dispose());
  }
  if (whiteParts.length) {
    const whiteMesh = new THREE.Mesh(mergeGeometries(whiteParts), whitePaintMat);
    whiteMesh.castShadow = true;
    whiteMesh.receiveShadow = true;
    ktGroup.add(whiteMesh);
    whiteParts.forEach((g) => g.dispose());
  }

  // Concrete corner foundation piers
  for (const [fx, fz] of [[-baseHalf, -baseHalf], [baseHalf, -baseHalf], [baseHalf, baseHalf], [-baseHalf, baseHalf]]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.2, 0.65), paleGraniteMat);
    pier.position.set(fx, 0.35, fz);
    pier.castShadow = true;
    ktGroup.add(pier);
  }

  // Upper maintenance platform & microwave drum dishes
  for (const platY of [24.2, 28.9]) {
    const pw = platY < 26 ? 2.1 : 1.7;
    const plat = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.14, pw), darkMetalMat);
    plat.position.y = platY;
    plat.castShadow = true;
    ktGroup.add(plat);
  }
  [
    { x: 0.95, y: 25.4, z: 0.25, ry: Math.PI * 0.42, sc: 1.0 },
    { x: -0.82, y: 26.8, z: 0.72, ry: -Math.PI * 0.22, sc: 0.85 },
    { x: 0.35, y: 22.0, z: -0.88, ry: Math.PI * 0.92, sc: 0.78 },
  ].forEach((d) => {
    const dishGroup = new THREE.Group();
    dishGroup.position.set(d.x, d.y, d.z);
    dishGroup.rotation.y = d.ry;
    dishGroup.scale.setScalar(d.sc);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.44, 14), whitePaintMat);
    drum.rotation.x = Math.PI * 0.5;
    drum.castShadow = true;
    const radome = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.06, 14), snowCapMat);
    radome.rotation.x = Math.PI * 0.5;
    radome.position.z = 0.23;
    dishGroup.add(drum, radome);
    ktGroup.add(dishGroup);
  });

  // Blinking aviation obstruction beacon atop KT spire
  const ktBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
  const ktBeacon = new THREE.Mesh(beaconGeo, ktBeaconMat);
  ktBeacon.position.set(0, 34.35, 0);
  ktBeacon.scale.setScalar(1.35);
  ktGroup.add(ktBeacon);
  beaconLights.push({ material: ktBeaconMat, phase: 0.25 });

  // Snow-roofed Relay Blockhouse adjacent to tower at (-20.4, 136.5)
  const bldgGroup = new THREE.Group();
  const bx = ktX + 5.6, bz = ktZ + 2.5;
  bldgGroup.position.set(bx, getHeight(bx, bz) - 0.15, bz);
  bldgGroup.rotation.y = 0.18;
  const bldgWall = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 3.1, 4.0),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 })
  );
  bldgWall.position.y = 1.55;
  bldgWall.castShadow = true;
  bldgWall.receiveShadow = true;
  const bldgRoofSnow = new THREE.Mesh(new THREE.BoxGeometry(5.45, 0.36, 4.25), snowCapMat);
  bldgRoofSnow.position.y = 3.24;
  bldgRoofSnow.receiveShadow = true;
  const bldgDoor = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.05, 0.08), darkMetalMat);
  bldgDoor.position.set(1.2, 1.04, 2.01);
  bldgGroup.add(bldgWall, bldgRoofSnow, bldgDoor);
  group.add(bldgGroup);
  group.add(ktGroup);

  // ---------------------------------------------------------------------------
  // 3. SAEBONG WOODEN OVERLOOK DECK (새봉 전망대 at x=24.5, z=106.0)
  // ---------------------------------------------------------------------------
  const deckGroup = new THREE.Group();
  deckGroup.position.set(SAEBONG_DECK.x, SAEBONG_DECK.y, SAEBONG_DECK.z);

  const hw = SAEBONG_DECK.width * 0.5;
  const hd = SAEBONG_DECK.depth * 0.5;

  const platform = new THREE.Mesh(new THREE.BoxGeometry(SAEBONG_DECK.width, 0.22, SAEBONG_DECK.depth), deckWoodMat);
  platform.position.y = -0.11;
  platform.castShadow = true;
  platform.receiveShadow = true;
  deckGroup.add(platform);

  // Subtle snow accumulation along deck edges
  const deckEdgeSnow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.10, SAEBONG_DECK.depth - 0.3), snowCapMat);
  deckEdgeSnow.position.set(hw - 0.18, 0.05, 0);
  deckEdgeSnow.receiveShadow = true;
  deckGroup.add(deckEdgeSnow);

  // Cantilevered steel support piers & diagonal cliff struts anchored into slope
  [
    [-hw + 0.5, -hd + 0.5],
    [-hw + 0.5, hd - 0.5],
    [hw - 0.5, -hd + 0.5],
    [hw - 0.5, hd - 0.5],
    [0, -hd + 0.5],
    [0, hd - 0.5],
  ].forEach(([px, pz]) => {
    const worldX = SAEBONG_DECK.x + px;
    const worldZ = SAEBONG_DECK.z + pz;
    const gy = getHeight(worldX, worldZ) - 1.2;
    const colH = Math.max(1.5, SAEBONG_DECK.y - gy);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.24, colH, 0.24), darkMetalMat);
    pier.position.set(px, -colH * 0.5 - 0.18, pz);
    pier.castShadow = true;
    deckGroup.add(pier);
  });

  // Diagonal cliff braces from outer edge back to rock slope
  for (const pz of [-hd + 0.6, hd - 0.6]) {
    const brace = makeSegmentCylinder(
      new THREE.Vector3(hw - 0.5, -0.35, pz),
      new THREE.Vector3(-hw + 0.4, -4.4, pz),
      0.09, 0.09, 6
    );
    if (brace) {
      const bm = new THREE.Mesh(brace, darkMetalMat);
      bm.castShadow = true;
      deckGroup.add(bm);
    }
  }

  // Timber safety railings along N, E, S edges (West side open for stairs)
  const railParts = [];
  const railCoords = [];
  for (let z = -hd + 0.15; z <= hd - 0.15; z += 1.44) railCoords.push([hw - 0.14, z]);
  for (let x = -hw + 0.2; x < hw - 0.4; x += 1.44) {
    railCoords.push([x, -hd + 0.14]);
    railCoords.push([x, hd - 0.14]);
  }
  railCoords.push([-hw + 0.14, -hd + 0.14], [-hw + 0.14, hd - 0.14]);

  for (const [rx, rz] of railCoords) {
    const post = new THREE.BoxGeometry(0.11, 1.06, 0.11);
    post.translate(rx, 0.53, rz);
    railParts.push(post);
  }
  const eastTop = new THREE.BoxGeometry(0.14, 0.08, SAEBONG_DECK.depth);
  eastTop.translate(hw - 0.14, 1.04, 0);
  const eastMid = new THREE.BoxGeometry(0.08, 0.05, SAEBONG_DECK.depth - 0.2);
  eastMid.translate(hw - 0.14, 0.54, 0);
  railParts.push(eastTop, eastMid);

  for (const side of [-1, 1]) {
    const sideTop = new THREE.BoxGeometry(SAEBONG_DECK.width, 0.08, 0.14);
    sideTop.translate(0, 1.04, side * (hd - 0.14));
    const sideMid = new THREE.BoxGeometry(SAEBONG_DECK.width - 0.2, 0.05, 0.08);
    sideMid.translate(0, 0.54, side * (hd - 0.14));
    railParts.push(sideTop, sideMid);
  }

  // West approach stairs (x = 21.6 down to x = 19.3) matching camera.js stair ramp
  for (let s = 0; s < 7; s++) {
    const stX = -hw - 0.22 - s * 0.34;
    const stY = -0.14 - s * 0.16;
    const step = new THREE.BoxGeometry(0.36, 0.12, 2.2);
    step.translate(stX, stY, 0);
    railParts.push(step);
  }

  const railMesh = new THREE.Mesh(mergeGeometries(railParts), deckWoodMat);
  railMesh.castShadow = true;
  railMesh.receiveShadow = true;
  deckGroup.add(railMesh);
  railParts.forEach((g) => g.dispose());

  // 2 Timber benches & East Sea Panorama Board on deck
  for (const bz of [-1.75, 1.75]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 1.55), deckWoodMat);
    bench.position.set(-1.3, 0.22, bz);
    bench.castShadow = true;
    deckGroup.add(bench);
  }
  const panoTex = createSignpostTexture('새봉 전망대 (1,129m)', '강릉 시내 · 동해 일출 조망');
  const panoBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.34, 1.15),
    new THREE.MeshStandardMaterial({ map: panoTex, roughness: 0.72 })
  );
  panoBoard.position.set(hw - 0.35, 0.92, 0);
  panoBoard.rotation.z = 0.45;
  deckGroup.add(panoBoard);

  group.add(deckGroup);

  // ---------------------------------------------------------------------------
  // 4. 대관령 숲길 TRAILHEAD MAP BOARD, WOODEN STAIRS & MILEAGE POSTS
  // ---------------------------------------------------------------------------
  // Topographic trailhead kiosk at (-7.2, 224.0) facing South/roadside hikers
  const mapGroup = new THREE.Group();
  const mapX = -7.2, mapZ = 224.0;
  mapGroup.position.set(mapX, getHeight(mapX, mapZ) - 0.12, mapZ);
  mapGroup.rotation.y = 0.28;

  for (const px of [-1.05, 1.05]) {
    const kPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 2.55, 8), deckWoodMat);
    kPost.position.set(px, 1.27, 0);
    kPost.castShadow = true;
    mapGroup.add(kPost);
  }
  const mapTex = createTrailMapTexture();
  const mapBoard = new THREE.Mesh(
    new THREE.BoxGeometry(2.05, 1.52, 0.09),
    [deckWoodMat, deckWoodMat, deckWoodMat, deckWoodMat, new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.65 }), deckWoodMat]
  );
  mapBoard.position.set(0, 1.55, 0);
  mapBoard.castShadow = true;
  mapGroup.add(mapBoard);

  const kioskRoof = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.14, 0.72), deckWoodMat);
  kioskRoof.position.set(0, 2.52, 0);
  kioskRoof.rotation.x = 0.14;
  const kioskSnow = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.16, 0.75), snowCapMat);
  kioskSnow.position.set(0, 2.64, 0);
  kioskSnow.rotation.x = 0.14;
  mapGroup.add(kioskRoof, kioskSnow);
  group.add(mapGroup);

  // 14-Step Wooden Ridge Stairway bridging trail at z = 186 -> 177
  const stairGeos = [];
  for (let i = 0; i < 14; i++) {
    const sz = 186.5 - i * 0.72;
    const sx = trailCenterX(sz);
    const sy = getHeight(sx, sz) + 0.04;
    const tread = new THREE.BoxGeometry(1.75, 0.12, 0.44);
    tread.translate(sx, sy, sz);
    stairGeos.push(tread);
    if (i % 3 === 0) {
      const rp = new THREE.BoxGeometry(0.09, 0.92, 0.09);
      rp.translate(sx + 0.92, sy + 0.46, sz);
      stairGeos.push(rp);
    }
  }
  const stairMesh = new THREE.Mesh(mergeGeometries(stairGeos), deckWoodMat);
  stairMesh.castShadow = true;
  stairMesh.receiveShadow = true;
  group.add(stairMesh);
  stairGeos.forEach((g) => g.dispose());

  // Forestry road wooden edge guide posts & mileage markers along z = 240 -> 148
  const bollardGeos = [];
  for (let z = 240; z >= 146; z -= 8.5) {
    const tx = trailCenterX(z);
    for (const side of [-1, 1]) {
      const bx = tx + side * (3.15 + Math.sin(z * 0.2) * 0.2);
      const by = getHeight(bx, z);
      const bGeo = new THREE.CylinderGeometry(0.065, 0.075, 1.05, 6);
      bGeo.translate(bx, by + 0.42, z);
      bollardGeos.push(bGeo);
    }
  }
  if (bollardGeos.length) {
    const bMesh = new THREE.Mesh(mergeGeometries(bollardGeos), deckWoodMat);
    bMesh.castShadow = true;
    group.add(bMesh);
    bollardGeos.forEach((g) => g.dispose());
  }

  // Distance Signposts along course
  addSignpost(trailCenterX(202) + 3.2, 202.0, -0.35, [
    { title: '선자령 정상 4.2km ↑', sub: 'KT송신소 · 새봉', side: 0, yawOffset: 0 },
  ]);
  addSignpost(trailCenterX(116) - 2.6, 116.0, 0.35, [
    { title: '새봉 전망대 →', sub: '동해 조망 120m', side: 1, yawOffset: -0.15 },
    { title: '← 선자령 정상 2.1km', sub: '백패킹 박지 1.2km', side: -1, yawOffset: 0.15 },
  ]);
  addSignpost(trailCenterX(-112) + 2.5, -112.0, -0.25, [
    { title: '선자령 정상 0.2km ↑', sub: '겨울 관목 눈길', side: 0, yawOffset: 0 },
  ]);

  // Wooden trail marker posts through open Parkji -> Turbine meadow (z > -115)
  const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55, side: THREE.DoubleSide });
  const ribbonGeo = new THREE.PlaneGeometry(0.11, 0.36);
  const markerPostGeos = [];
  for (let i = 0; i < HIKE_SUMMIT_WAYPOINTS.length - 1; i++) {
    const [wx, wz] = HIKE_SUMMIT_WAYPOINTS[i];
    if (wz <= -115) continue;
    const side = i % 2 === 0 ? 1.55 : -1.55;
    const mx = wx + side;
    const my = getHeight(mx, wz);
    const gPost = new THREE.CylinderGeometry(0.036, 0.044, 1.15, 5);
    gPost.translate(mx, my + 0.45, wz);
    markerPostGeos.push(gPost);

    const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbon.position.set(mx + 0.05, my + 0.88, wz + 0.03);
    ribbon.rotation.set(0.12, (i * 0.8) % Math.PI, -0.18);
    group.add(ribbon);
  }
  if (markerPostGeos.length) {
    const markerPostsMesh = new THREE.Mesh(mergeGeometries(markerPostGeos), deckWoodMat);
    markerPostsMesh.castShadow = true;
    group.add(markerPostsMesh);
    markerPostGeos.forEach((g) => g.dispose());
  }

  // ---------------------------------------------------------------------------
  // 5. HIGH-DETAIL ALPHA-CUTOUT SNOW-LADEN KOREAN FIR / PINE FOREST (~2,200 TREES)
  // ---------------------------------------------------------------------------
  const firNear = [];
  const firFar = [];

  function canPlaceFir(x, z, minRoadDist = 4.2) {
    // Keep Daegwallyeong forestry road & summit trail clear
    if (z > 82 && Math.abs(x - trailCenterX(z)) < minRoadDist) return false;
    // Keep KT station building / tower pad clear
    if (Math.hypot(x - KT_TOWER_POS.x, z - KT_TOWER_POS.z) < 9.0) return false;
    if (Math.hypot(x - (KT_TOWER_POS.x + 5.6), z - (KT_TOWER_POS.z + 2.5)) < 6.5) return false;
    // Keep trailhead map clear
    if (Math.hypot(x - mapX, z - mapZ) < 3.6) return false;
    // Keep Saebong deck clear
    if (Math.hypot(x - SAEBONG_DECK.x, z - SAEBONG_DECK.z) < 7.5) return false;
    // Keep expanded backpacking parkji meadow open
    if (z >= -48 && z <= 56 && x > -46 && x < 26) return false;
    // Keep upper alpine turbine meadow & winter scrub trail corridor free of tall conifers
    if (z < -15 && Math.abs(x) < 42) return false;
    // CRITICAL: Keep Seonjaryeong 1,157m summit broad treeless plateau (r > 42m conifer-free!)
    if (Math.hypot(x - SUMMIT_STONE_POS.x, z - SUMMIT_STONE_POS.z) < 42.0) return false;
    return true;
  }

  function addFirInstance(x, z, scale, isNear) {
    const y = getHeight(x, z) - 0.35;
    const mat = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(
        (rng() - 0.5) * 0.05,
        rng() * Math.PI * 2,
        (rng() - 0.5) * 0.05
      )),
      new THREE.Vector3(scale, scale * (0.90 + rng() * 0.24), scale)
    );
    const shade = 0.88 + rng() * 0.14;
    const col = new THREE.Color().setRGB(shade, shade * 1.01, Math.min(1, shade * 1.04));
    (isNear ? firNear : firFar).push({ matrix: mat, color: col });
  }

  // A. Dense overhanging Korean Fir avenues flanking Daegwallyeong forestry road (z = +255 -> +105)
  for (let z = 252; z >= 108; z -= 2.2) {
    const cx = trailCenterX(z);
    for (const side of [-1, 1]) {
      // Immediate tall foreground fir framing road shoulder
      const x1 = cx + side * (4.15 + rng() * 3.2);
      if (canPlaceFir(x1, z, 3.85)) {
        addFirInstance(x1, z + (rng() - 0.5) * 1.6, 1.08 + rng() * 0.55, true);
      }
      // Second deep forest tier
      const x2 = cx + side * (7.8 + rng() * 14.0);
      if (canPlaceFir(x2, z, 4.2)) {
        addFirInstance(x2, z + (rng() - 0.5) * 2.2, 0.95 + rng() * 0.72, true);
      }
      // Third outer hillside tier
      const x3 = cx + side * (22.0 + rng() * 34.0);
      if (canPlaceFir(x3, z, 4.5)) {
        addFirInstance(x3, z + (rng() - 0.5) * 3.0, 0.92 + rng() * 0.76, z > 135 && Math.abs(x3) < 42);
      }
    }
  }

  // B. Mid & upper sheltered forest flanks west & east of parkji / lower slopes (~1,200 additional trees)
  for (let i = 0; i < 820; i++) {
    const z = -345 + rng() * 610;
    const side = rng() > 0.5 ? 1 : -1;
    const distFromSpine = 34 + rng() * 130;
    const x = side * distFromSpine;
    if (!canPlaceFir(x, z, 5.0)) continue;
    const n = getNormal(x, z);
    if (n.y < 0.42) continue;
    const nearFlag = Math.abs(x) < 62 && z > -145 && z < 235;
    addFirInstance(x, z, 0.85 + rng() * 0.75, nearFlag);
  }

  // C. Deep outer Baekdudaegan valley & mountain flank forest fills (~1,030 background trees)
  for (let i = 0; i < 1140; i++) {
    const angle = rng() * Math.PI * 2;
    const r = 130 + rng() * 365;
    const x = Math.cos(angle) * r;
    const z = -45 + Math.sin(angle) * r * 1.18;
    if (!canPlaceFir(x, z, 6.0)) continue;
    const n = getNormal(x, z);
    if (n.y < 0.45) continue;
    addFirInstance(x, z, 1.05 + rng() * 0.85, false);
  }

  const firTrunkGeo = new THREE.CylinderGeometry(0.06, 0.27, 5.8, 6);
  firTrunkGeo.translate(0, 2.8, 0);
  const firCrownGeo = createSnowPineCrownGeo();
  const firCrownTex = createSnowPineBoughTexture();
  const firCrownMat = new THREE.MeshStandardMaterial({
    map: firCrownTex,
    alphaTest: 0.34,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.84,
    metalness: 0.02,
  });
  const firCrownDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: firCrownTex,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
  });

  function spawnFirTier(items, castShadow) {
    if (!items.length) return;
    const trunks = new THREE.InstancedMesh(firTrunkGeo, barkMat, items.length);
    trunks.castShadow = castShadow;
    trunks.receiveShadow = true;

    const crowns = new THREE.InstancedMesh(firCrownGeo, firCrownMat, items.length);
    crowns.castShadow = castShadow;
    crowns.receiveShadow = true;
    if (castShadow) crowns.customDepthMaterial = firCrownDepthMat;

    items.forEach((it, idx) => {
      trunks.setMatrixAt(idx, it.matrix);
      crowns.setMatrixAt(idx, it.matrix);
      crowns.setColorAt(idx, it.color);
    });
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    group.add(trunks, crowns);
  }

  spawnFirTier(firNear, true);
  spawnFirTier(firFar, false);

  // ---------------------------------------------------------------------------
  // 6. GNARLED HOARFROST DECIDUOUS TREES (~105 trees along frost ridge & road edges)
  // ---------------------------------------------------------------------------
  const barkGeos = [];
  const frostCardsA = [];
  const frostCardsB = [];

  function addHoarfrostTree(tx, tz, scale, detailLevel = 1) {
    if (Math.hypot(tx - SUMMIT_STONE_POS.x, tz - SUMMIT_STONE_POS.z) < 32.5) return;
    const ty = getHeight(tx, tz) - 0.28;
    const trunkH = (2.1 + rng() * 1.1) * scale;
    const leanX = (rng() - 0.5) * 0.85 * scale;
    const leanZ = (rng() - 0.5) * 0.85 * scale;

    const p0 = new THREE.Vector3(tx, ty, tz);
    const p1 = new THREE.Vector3(tx + leanX * 0.45, ty + trunkH * 0.52, tz + leanZ * 0.45);
    const p2 = new THREE.Vector3(tx + leanX, ty + trunkH, tz + leanZ);

    const g0 = makeSegmentCylinder(p0, p1, 0.28 * scale, 0.20 * scale, 6);
    const g1 = makeSegmentCylinder(p1, p2, 0.20 * scale, 0.13 * scale, 6);
    if (g0) barkGeos.push(g0);
    if (g1) barkGeos.push(g1);

    const boughCount = detailLevel === 2 ? 6 : 4;
    for (let b = 0; b < boughCount; b++) {
      const ang = (b / boughCount) * Math.PI * 2 + (rng() - 0.5) * 0.65;
      const spread = (1.5 + rng() * 1.1) * scale;
      const lift = (1.1 + rng() * 1.0) * scale;
      const bStart = b % 2 === 0 ? p2.clone() : new THREE.Vector3().lerpVectors(p1, p2, 0.62);
      const bMid = new THREE.Vector3(
        bStart.x + Math.cos(ang) * spread * 0.55,
        bStart.y + lift * 0.58 + (rng() - 0.3) * 0.25 * scale,
        bStart.z + Math.sin(ang) * spread * 0.55
      );
      const bEnd = new THREE.Vector3(
        bStart.x + Math.cos(ang + (rng() - 0.5) * 0.35) * spread,
        bStart.y + lift,
        bStart.z + Math.sin(ang + (rng() - 0.5) * 0.35) * spread
      );

      const gb1 = makeSegmentCylinder(bStart, bMid, 0.11 * scale, 0.07 * scale, 5);
      const gb2 = makeSegmentCylinder(bMid, bEnd, 0.07 * scale, 0.036 * scale, 5);
      if (gb1) barkGeos.push(gb1);
      if (gb2) barkGeos.push(gb2);

      const cardsPerBough = detailLevel === 2 ? 7 : 4;
      for (let c = 0; c < cardsPerBough; c++) {
        const t = 0.45 + (c / Math.max(1, cardsPerBough - 1)) * 0.58;
        const anchor = new THREE.Vector3().lerpVectors(bStart, bEnd, Math.min(1, t));
        anchor.x += (rng() - 0.5) * 0.85 * scale;
        anchor.y += (0.15 + rng() * 0.55) * scale;
        anchor.z += (rng() - 0.5) * 0.85 * scale;

        const cardScale = (0.92 + rng() * 0.58) * scale;
        const m = new THREE.Matrix4().compose(
          anchor,
          new THREE.Quaternion().setFromEuler(new THREE.Euler(
            (rng() - 0.5) * 0.45,
            rng() * Math.PI * 2,
            (rng() - 0.5) * 0.45
          )),
          new THREE.Vector3(cardScale, cardScale * (0.85 + rng() * 0.3), cardScale)
        );
        const tint = new THREE.Color().setRGB(0.95 + rng() * 0.05, 0.96 + rng() * 0.04, 1.0);
        (c % 2 === 0 ? frostCardsA : frostCardsB).push({ matrix: m, color: tint });
      }
    }

    const crownCards = detailLevel === 2 ? 5 : 3;
    for (let k = 0; k < crownCards; k++) {
      const anchor = new THREE.Vector3(
        p2.x + (rng() - 0.5) * 1.15 * scale,
        p2.y + (0.65 + rng() * 0.95) * scale,
        p2.z + (rng() - 0.5) * 1.15 * scale
      );
      const cardScale = (1.05 + rng() * 0.45) * scale;
      const m = new THREE.Matrix4().compose(
        anchor,
        new THREE.Quaternion().setFromEuler(new THREE.Euler((rng() - 0.5) * 0.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.4)),
        new THREE.Vector3(cardScale, cardScale, cardScale)
      );
      const tint = new THREE.Color().setRGB(0.97, 0.98, 1.0);
      (k % 2 === 0 ? frostCardsA : frostCardsB).push({ matrix: m, color: tint });
    }
  }

  // Hero gnarled hoarfrost trees along trail edges & widened parkji perimeter
  [
    [-8.5, 148.0, 1.32], [6.8, 140.0, 1.28],
    [13.8, 102.0, 1.24], [15.5, 92.0, 1.30],
    [-11.0, 74.0, 1.35], [10.8, 66.0, 1.25],
    [-19.5, 58.0, 1.24], [17.8, 52.0, 1.20],
    [-41.5, 24.0, 1.28], [23.8, 18.0, 1.22],
    [-42.0, -16.0, 1.24], [23.2, -16.0, 1.18],
  ].forEach(([x, z, sc]) => addHoarfrostTree(x, z, sc, 2));

  // Secondary hoarfrost oaks scattered along mid-altitude slopes & western plateau ridges
  for (let i = 0; i < 93; i++) {
    const isWestPlateau = i >= 68;
    const z = isWestPlateau ? -80 + rng() * 240 : -65 + rng() * 265;
    const side = isWestPlateau ? -1 : rng() > 0.5 ? 1 : -1;
    const x = isWestPlateau ? -(44 + rng() * 50) : side * (16 + rng() * 34);
    if (z > 82 && Math.abs(x - trailCenterX(z)) < 5.5) continue;
    if (z > -44 && z < 54 && x > -44 && x < 24) continue;
    if (Math.hypot(x - SUMMIT_STONE_POS.x, z - SUMMIT_STONE_POS.z) < 33) continue;
    addHoarfrostTree(x, z, 0.85 + rng() * 0.58, 1);
  }

  if (barkGeos.length) {
    const barkMesh = new THREE.Mesh(mergeGeometries(barkGeos), barkMat);
    barkMesh.castShadow = true;
    barkMesh.receiveShadow = true;
    group.add(barkMesh);
    barkGeos.forEach((g) => g.dispose());
  }

  const frostCardTexs = createHoarfrostCardTextures();
  const cardGeo = new THREE.PlaneGeometry(2.15, 2.15);

  function spawnFrostCards(items, tex) {
    if (!items.length) return;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.34,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02,
      emissive: new THREE.Color(0x161d2e),
      emissiveIntensity: 0.14,
    });
    const inst = new THREE.InstancedMesh(cardGeo, mat, items.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: tex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
    });
    items.forEach((it, idx) => {
      inst.setMatrixAt(idx, it.matrix);
      inst.setColorAt(idx, it.color);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);
  }

  spawnFrostCards(frostCardsA, frostCardTexs[0]);
  spawnFrostCards(frostCardsB, frostCardTexs[1]);

  // ---------------------------------------------------------------------------
  // 6B. WINDING WINTER SCRUB-OAK SNOW TRAIL (z = -108 -> -300 + SUMMIT PLAZA RIM)
  // ---------------------------------------------------------------------------
  const scrubGeo = createWinterScrubBushGeo();
  const scrubTexs = createWinterScrubTexture();
  const scrubBucketA = [];
  const scrubBucketB = [];

  function pushScrub(x, z, sc, idx) {
    if (Math.abs(x - trailCenterX(z)) < 2.15) return;
    if (Math.hypot(x - SUMMIT_STONE_POS.x, z - SUMMIT_STONE_POS.z) < 12.2) return;
    const n = getNormal(x, z);
    if (n.y < 0.45) return;

    const y = getHeight(x, z) - 0.08;
    const mat = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(
        (rng() - 0.5) * 0.14,
        rng() * Math.PI * 2,
        (rng() - 0.5) * 0.14
      )),
      new THREE.Vector3(sc * (0.9 + rng() * 0.25), sc, sc * (0.9 + rng() * 0.25))
    );
    const shade = 0.84 + rng() * 0.22;
    const col = new THREE.Color().setRGB(shade, shade * 0.96, shade * 0.92);
    (idx % 2 === 0 ? scrubBucketA : scrubBucketB).push({ matrix: mat, color: col });
  }

  let scrubIdx = 0;
  // Dense immediate scrub thickets hugging both banks of the ~200m serpentine snow trail
  for (let z = -108; z >= -298; z -= 0.78) {
    const cx = trailCenterX(z);
    for (const side of [-1, 1]) {
      const xNear = cx + side * (2.25 + rng() * 3.15);
      pushScrub(xNear, z + (rng() - 0.5) * 0.65, 0.78 + rng() * 0.42, scrubIdx++);
      if (rng() > 0.25) {
        const xMid = cx + side * (5.2 + rng() * 9.5);
        pushScrub(xMid, z + (rng() - 0.5) * 1.4, 0.90 + rng() * 0.55, scrubIdx++);
      }
    }
  }

  // Broader winter scrub hillside spreading west/east off the trail shoulders
  for (let i = 0; i < 260; i++) {
    const z = -302 + rng() * 195;
    const cx = trailCenterX(z);
    const side = rng() > 0.5 ? 1 : -1;
    const x = cx + side * (11.5 + rng() * 16.5);
    pushScrub(x, z, 0.95 + rng() * 0.70, scrubIdx++);
  }

  // Summit plaza perimeter scrub framing horizon & green fence / notice board
  for (let i = 0; i < 220; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 12.6 + rng() * 23.0;
    const x = SUMMIT_STONE_POS.x + Math.cos(ang) * rad;
    const z = (SUMMIT_STONE_POS.z + 2.0) + Math.sin(ang) * rad;
    if (z > -316 && Math.abs(x - trailCenterX(z)) < 3.4) continue;
    pushScrub(x, z, 0.85 + rng() * 0.65, scrubIdx++);
  }

  function spawnScrubTier(items, tex) {
    if (!items.length) return;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.30,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.90,
      metalness: 0.02,
    });
    const inst = new THREE.InstancedMesh(scrubGeo, mat, items.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: tex,
      alphaTest: 0.30,
      side: THREE.DoubleSide,
    });
    items.forEach((it, idx) => {
      inst.setMatrixAt(idx, it.matrix);
      inst.setColorAt(idx, it.color);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);
  }

  spawnScrubTier(scrubBucketA, scrubTexs[0]);
  spawnScrubTier(scrubBucketB, scrubTexs[1]);

  // 18 Small Colored Hiking Trail Ribbons tied onto scrub-edge twigs along z = -120 -> -290
  const scrubRibbonColors = [0xfacc15, 0xf472b6, 0xf97316];
  const scrubRibbonMats = scrubRibbonColors.map((hex) =>
    new THREE.MeshStandardMaterial({ color: hex, roughness: 0.5, side: THREE.DoubleSide })
  );
  const scrubTwigGeo = new THREE.CylinderGeometry(0.012, 0.020, 1.45, 4);
  const scrubRibbonPlane = new THREE.PlaneGeometry(0.075, 0.28);
  const twigStubGeos = [];
  for (let i = 0; i < 18; i++) {
    const rz = -122 - i * 9.8;
    const side = i % 2 === 0 ? 1 : -1;
    const rx = trailCenterX(rz) + side * (2.15 + (i % 3) * 0.14);
    const ry = getHeight(rx, rz);

    const twig = scrubTwigGeo.clone();
    twig.rotateZ(side * 0.24);
    twig.translate(rx, ry + 0.66, rz);
    twigStubGeos.push(twig);

    const rMesh = new THREE.Mesh(scrubRibbonPlane, scrubRibbonMats[i % scrubRibbonMats.length]);
    rMesh.position.set(rx - side * 0.14, ry + 1.24 + (i % 2) * 0.12, rz + 0.03);
    rMesh.rotation.set(0.08, (i * 1.1) % Math.PI, side * -0.14);
    group.add(rMesh);
  }
  if (twigStubGeos.length) {
    const twigsMesh = new THREE.Mesh(mergeGeometries(twigStubGeos), barkMat);
    twigsMesh.castShadow = true;
    group.add(twigsMesh);
    twigStubGeos.forEach((g) => g.dispose());
  }

  // ---------------------------------------------------------------------------
  // 7. ~440 WINTER ALPINE REEDS (겨울 억새) ALONG SUMMIT CLEARING & SCRUB EDGES
  // ---------------------------------------------------------------------------
  const reedGeo = createWinterReedClusterGeo();
  const reedMat = new THREE.MeshStandardMaterial({
    color: 0xd9c298,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const reedTransforms = [];
  for (let i = 0; i < 440; i++) {
    const nearSummit = i < 140;
    const z = nearSummit
      ? SUMMIT_STONE_POS.z + (rng() - 0.5) * 42
      : -340 + rng() * 490;
    const x = nearSummit
      ? SUMMIT_STONE_POS.x + (rng() - 0.5) * 42
      : (rng() - 0.5) * 56;
    if (Math.abs(x - trailCenterX(z)) < 2.2) continue;
    if (Math.hypot(x - SUMMIT_STONE_POS.x, z - SUMMIT_STONE_POS.z) < 4.4) continue;
    if (Math.hypot(x - SAEBONG_DECK.x, z - SAEBONG_DECK.z) < 4.8) continue;
    const y = getHeight(x, z) - 0.04;
    const sc = 0.78 + rng() * 0.75;
    reedTransforms.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng() * Math.PI * 2, 0)),
        new THREE.Vector3(sc, sc, sc)
      )
    );
  }
  const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, reedTransforms.length);
  reedInst.receiveShadow = true;
  reedTransforms.forEach((m, i) => reedInst.setMatrixAt(i, m));
  reedInst.instanceMatrix.needsUpdate = true;
  group.add(reedInst);

  // Granite Outcrops scattered along exposed ridges
  const rockGeo = createGraniteRockGeo();
  const rockTransforms = [];
  for (let i = 0; i < 54; i++) {
    const x = (rng() > 0.5 ? 1 : -1) * (10 + rng() * 46);
    const z = -345 + rng() * 520;
    if (Math.hypot(x - SUMMIT_STONE_POS.x, z - SUMMIT_STONE_POS.z) < 12.5) continue;
    if (Math.abs(x - trailCenterX(z)) < 4.5) continue;
    const y = getHeight(x, z) - 0.2;
    const sc = 0.7 + rng() * 1.4;
    rockTransforms.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4)),
        new THREE.Vector3(sc * (0.9 + rng() * 0.5), sc * 0.65, sc * (0.9 + rng() * 0.5))
      )
    );
  }
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockTransforms.length);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  rockTransforms.forEach((m, i) => rockInst.setMatrixAt(i, m));
  rockInst.instanceMatrix.needsUpdate = true;
  group.add(rockInst);

  // 3 Rustic Korean Stone Cairns (돌탑) marking ridge & trail turns
  const cairnRockMat = new THREE.MeshStandardMaterial({
    color: 0x6b7280,
    map: textures.rock.map,
    normalMap: textures.rock.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.90,
  });
  [
    { x: 3.4, z: -44.0, tiers: 6, sc: 1.05 },
    { x: -6.8, z: -106.0, tiers: 7, sc: 1.12 },
    { x: -3.2, z: -262.0, tiers: 6, sc: 0.98 },
  ].forEach((cairn) => {
    const cy = getHeight(cairn.x, cairn.z) - 0.06;
    const cGroup = new THREE.Group();
    cGroup.position.set(cairn.x, cy, cairn.z);
    cGroup.scale.setScalar(cairn.sc);
    let curY = 0;
    for (let t = 0; t < cairn.tiers; t++) {
      const f = t / cairn.tiers;
      const r = 0.42 * (1 - f * 0.68);
      const h = 0.14 + (1 - f) * 0.07;
      const stone = new THREE.Mesh(
        new THREE.DodecahedronGeometry(r, 0),
        cairnRockMat
      );
      stone.scale.set(1.15 + (rng() - 0.5) * 0.25, h / Math.max(0.08, r * 1.4), 1.05 + (rng() - 0.5) * 0.25);
      stone.rotation.set((rng() - 0.5) * 0.2, rng() * Math.PI * 2, (rng() - 0.5) * 0.2);
      stone.position.set((rng() - 0.5) * 0.04, curY + h * 0.48, (rng() - 0.5) * 0.04);
      stone.castShadow = true;
      stone.receiveShadow = true;
      cGroup.add(stone);
      curY += h * 0.85;
    }
    const snowHat = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), snowCapMat);
    snowHat.scale.set(1.1, 0.45, 1.0);
    snowHat.position.y = curY + 0.03;
    cGroup.add(snowHat);
    group.add(cGroup);
  });

  // ---------------------------------------------------------------------------
  // 8. EXPANDED BACKPACKING PARKJI (36 TENTS + 4 SNOW IGLOOS + 비화식 장비)
  // ---------------------------------------------------------------------------
  const campPalette = [
    0xe85a20, 0xc82c22, 0xe8a81d, 0x227c85,
    0x556c3b, 0xdd6b20, 0x356b7a, 0xd13e2a,
    0x2563eb, 0xf59e0b,
  ];
  const campSpots = [
    // Main parkji cluster flanking snow trail
    { x: -9.4, z: 24.5, sc: 1.02, type: 'dome', glow: true },
    { x: -16.8, z: 20.6, sc: 0.96, type: 'tunnel', glow: true },
    { x: -4.4, z: 18.8, sc: 1.06, type: 'dome', glow: true },
    { x: 7.4, z: 21.8, sc: 0.98, type: 'dome', glow: true },
    { x: 14.8, z: 17.6, sc: 1.02, type: 'tipi', glow: true },
    { x: 18.6, z: 23.4, sc: 0.92, type: 'dome', glow: false },

    // Sheltered hollow center
    { x: -12.0, z: 12.2, sc: 0.98, type: 'dome', glow: true },
    { x: -5.6, z: 8.6, sc: 0.94, type: 'dome', glow: true },
    { x: -18.2, z: 8.2, sc: 0.92, type: 'tipi', glow: false },
    { x: 6.4, z: 11.4, sc: 1.00, type: 'dome', glow: true },
    { x: 12.8, z: 8.4, sc: 0.95, type: 'tunnel', glow: true },
    { x: 17.6, z: 12.8, sc: 0.90, type: 'dome', glow: false },

    // Upper parkji edge toward ridge
    { x: -9.8, z: 1.8, sc: 0.92, type: 'dome', glow: true },
    { x: -16.2, z: -1.4, sc: 0.88, type: 'tipi', glow: true },
    { x: -4.4, z: -3.2, sc: 0.90, type: 'dome', glow: true },
    { x: 6.4, z: 2.0, sc: 0.92, type: 'tunnel', glow: true },
    { x: 12.2, z: -1.2, sc: 0.90, type: 'dome', glow: false },

    // Southern entrance tents
    { x: -9.2, z: 31.8, sc: 0.98, type: 'dome', glow: true },
    { x: -2.4, z: 33.4, sc: 1.02, type: 'tipi', glow: true },
    { x: 6.8, z: 31.0, sc: 0.96, type: 'dome', glow: true },
    { x: 13.5, z: 28.4, sc: 0.94, type: 'tunnel', glow: false },
    { x: -15.4, z: 34.5, sc: 0.90, type: 'dome', glow: false },

    // Expanded western snow meadow (x = -21 .. -36, z = -24 .. +38)
    { x: -22.8, z: 30.2, sc: 0.96, type: 'dome', glow: true },
    { x: -29.5, z: 25.4, sc: 1.02, type: 'tunnel', glow: true },
    { x: -34.2, z: 18.6, sc: 0.92, type: 'tipi', glow: false },
    { x: -25.4, z: 16.0, sc: 0.98, type: 'dome', glow: true },
    { x: -31.8, z: 9.2, sc: 0.95, type: 'dome', glow: true },
    { x: -35.6, z: -2.4, sc: 0.90, type: 'tunnel', glow: false },
    { x: -23.5, z: -8.6, sc: 0.96, type: 'dome', glow: true },
    { x: -29.2, z: -16.2, sc: 0.94, type: 'tipi', glow: true },
    { x: -21.8, z: -23.5, sc: 0.88, type: 'dome', glow: false },

    // Expanded northern & southern meadow flanks
    { x: -12.6, z: -12.2, sc: 0.92, type: 'tunnel', glow: true },
    { x: 7.8, z: -11.4, sc: 0.94, type: 'dome', glow: true },
    { x: 14.2, z: -19.8, sc: 0.88, type: 'tipi', glow: false },
    { x: -6.2, z: 42.2, sc: 0.98, type: 'dome', glow: true },
    { x: 7.4, z: 40.5, sc: 0.94, type: 'tunnel', glow: true },
  ];

  const iglooSpots = [
    { x: -13.2, z: 26.8, sc: 1.05, rotY: 0.45, glow: true },
    { x: 11.4,  z: 15.6, sc: 0.96, rotY: -0.95, glow: true },
    { x: -24.5, z: 5.8,  sc: 1.08, rotY: 0.82, glow: true },
    { x: -6.2,  z: -15.4, sc: 0.94, rotY: -0.35, glow: false },
  ];

  const tentGlowMap = createTentGlowMap();
  const snowBrickTransforms = [];
  const glowingTentMaterials = [];
  const campLanternLights = [];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.4, metalness: 0.7 });
  const guyLineMat = new THREE.MeshBasicMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.55 });

  function buildTent(spot, idx) {
    const colorHex = campPalette[idx % campPalette.length];
    const baseColor = new THREE.Color(colorHex);
    const sc = spot.sc;
    const rotY = (rng() - 0.5) * 1.15;
    const ty = getHeight(spot.x, spot.z) - 0.08;

    const tentGroup = new THREE.Group();
    tentGroup.position.set(spot.x, ty, spot.z);
    tentGroup.rotation.y = rotY;
    tentGroup.scale.setScalar(sc);

    const glowSeed = rng() * 10.0;
    const warmFabricEmissive = baseColor.clone().lerp(new THREE.Color(0xff9e3d), 0.58);

    const fabricMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      roughness: 0.52,
      metalness: 0.04,
      emissive: spot.glow ? warmFabricEmissive : new THREE.Color(0x000000),
      emissiveMap: spot.glow ? tentGlowMap : null,
      emissiveIntensity: spot.glow ? 0.55 : 0.0,
    });
    if (spot.glow) {
      fabricMat.userData = { glowType: 'fabric', glowSeed };
      glowingTentMaterials.push(fabricMat);
    }

    const doorMat = new THREE.MeshStandardMaterial({
      color: baseColor.clone().multiplyScalar(0.45),
      roughness: 0.65,
      emissive: spot.glow ? new THREE.Color(0xffa43f) : new THREE.Color(0x000000),
      emissiveMap: spot.glow ? tentGlowMap : null,
      emissiveIntensity: spot.glow ? 0.72 : 0.0,
    });
    if (spot.glow) {
      doorMat.userData = { glowType: 'door', glowSeed };
      glowingTentMaterials.push(doorMat);
    }

    if (spot.type === 'dome') {
      const domeGeo = new THREE.SphereGeometry(1.5, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
      const dPos = domeGeo.attributes.position;
      for (let i = 0; i < dPos.count; i++) {
        const vx = dPos.getX(i);
        const vy = dPos.getY(i);
        const vz = dPos.getZ(i);
        const ang = Math.atan2(vz, vx);
        const rib = 1.0 - 0.03 * Math.abs(Math.sin(ang * 4.0));
        dPos.setXYZ(i, vx * rib, vy * 0.80, vz * 1.08 * rib);
      }
      domeGeo.computeVertexNormals();
      const dome = new THREE.Mesh(domeGeo, fabricMat);
      dome.castShadow = true;
      dome.receiveShadow = true;
      tentGroup.add(dome);

      const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 1.15, 10, 1, false, 0, Math.PI), doorMat);
      vest.rotation.z = Math.PI / 2;
      vest.rotation.y = Math.PI / 2;
      vest.position.set(0, 0.42, 1.48);
      vest.castShadow = true;
      tentGroup.add(vest);

      for (const aAng of [Math.PI * 0.25, -Math.PI * 0.25]) {
        const pts = [];
        for (let k = 0; k <= 12; k++) {
          const t = (-0.5 + k / 12) * Math.PI;
          pts.push(new THREE.Vector3(
            Math.sin(t) * Math.cos(aAng) * 1.53,
            Math.cos(t) * 1.22,
            Math.sin(t) * Math.sin(aAng) * 1.65
          ));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        tentGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.024, 5, false), poleMat));
      }
    } else if (spot.type === 'tipi') {
      const tipi = new THREE.Mesh(new THREE.ConeGeometry(1.75, 2.05, 8, 1), fabricMat);
      tipi.position.y = 1.02;
      tipi.castShadow = true;
      tipi.receiveShadow = true;
      tentGroup.add(tipi);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.45, 8), doorMat);
      cap.position.y = 1.98;
      tentGroup.add(cap);

      const flap = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 1.18), doorMat);
      flap.position.set(0, 0.56, 1.15);
      flap.rotation.x = -0.68;
      tentGroup.add(flap);
    } else {
      const tunnel = new THREE.Mesh(
        new THREE.CylinderGeometry(1.06, 1.08, 2.85, 14, 1, false, 0, Math.PI),
        fabricMat
      );
      tunnel.rotation.z = Math.PI / 2;
      tunnel.rotation.y = Math.PI / 2;
      tunnel.scale.set(1.0, 1.05, 1.02);
      tunnel.position.y = 0.02;
      tunnel.castShadow = true;
      tunnel.receiveShadow = true;
      tentGroup.add(tunnel);

      const endCap = new THREE.Mesh(new THREE.CircleGeometry(1.04, 12, 0, Math.PI), doorMat);
      endCap.position.set(0, 0.02, 1.43);
      tentGroup.add(endCap);

      for (const hz of [-1.15, 0, 1.15]) {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(1.09, 0.024, 5, 16, Math.PI), poleMat);
        hoop.position.set(0, 0.02, hz);
        tentGroup.add(hoop);
      }
    }

    for (const [gx, gz] of [[-1.3, 1.3], [1.3, 1.3], [-1.3, -1.3], [1.3, -1.3]]) {
      const lineGeo = makeSegmentCylinder(
        new THREE.Vector3(gx * 0.72, 0.65, gz * 0.72),
        new THREE.Vector3(gx * 1.42, 0.02, gz * 1.42),
        0.008, 0.008, 3
      );
      if (lineGeo) tentGroup.add(new THREE.Mesh(lineGeo, guyLineMat));
    }

    group.add(tentGroup);

    // Horseshoe Stacked Snow-Block Windbreak Wall (눈담 / 설벽)
    const wallRadius = 2.48 * sc;
    const courses = 2 + (rng() > 0.42 ? 1 : 0);
    const blocksPerCourse = 13;
    const arcSpan = Math.PI * 1.42;
    const startAng = -arcSpan * 0.5 + rotY + Math.PI * 0.5;

    for (let row = 0; row < courses; row++) {
      const count = row === courses - 1 ? blocksPerCourse - 2 : blocksPerCourse;
      const stagger = (row % 2) * 0.5;
      for (let b = 0; b < count; b++) {
        const t = (b + stagger) / blocksPerCourse;
        if (t < 0.04 || t > 0.96) continue;
        const ang = startAng + t * arcSpan;
        const rJit = wallRadius + (rng() - 0.5) * 0.08 * sc;
        const bx = spot.x + Math.cos(ang) * rJit;
        const bz = spot.z + Math.sin(ang) * rJit;
        const by = getHeight(bx, bz) + 0.13 * sc + row * (0.26 * sc) - 0.04;

        snowBrickTransforms.push({
          x: bx, y: by, z: bz,
          rotY: -ang + Math.PI * 0.5 + (rng() - 0.5) * 0.14,
          rotX: (rng() - 0.5) * 0.08,
          rotZ: (rng() - 0.5) * 0.08,
          sx: (0.94 + rng() * 0.18) * sc,
          sy: (0.92 + rng() * 0.16) * sc,
          sz: (0.94 + rng() * 0.18) * sc,
        });
      }
    }
  }

  campSpots.forEach((spot, i) => buildTent(spot, i));

  // Handcrafted Spiral-Course Snow Igloos (눈 이글루 4동)
  const iglooCoreMat = new THREE.MeshStandardMaterial({
    color: 0xe6effc,
    map: textures.snow.map,
    normalMap: textures.snow.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.82,
    metalness: 0.02,
  });

  function buildSnowIgloo(spot, idx) {
    const iy = getHeight(spot.x, spot.z) - 0.08;
    const sc = spot.sc;
    const igGroup = new THREE.Group();
    igGroup.position.set(spot.x, iy, spot.z);
    igGroup.rotation.y = spot.rotY;
    igGroup.scale.setScalar(sc);

    // Recessed inner snow dome core for airtight seams
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(1.48, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      iglooCoreMat
    );
    core.scale.y = 0.88;
    core.receiveShadow = true;
    igGroup.add(core);

    // 4 concentric stacked snow-block courses around dome
    const ringConfigs = [
      { phi: 0.14, r: 1.54, count: 16, tilt: 0.14 },
      { phi: 0.44, r: 1.40, count: 14, tilt: 0.42 },
      { phi: 0.74, r: 1.14, count: 11, tilt: 0.72 },
      { phi: 1.04, r: 0.76, count: 7,  tilt: 1.02 },
    ];
    const cosR = Math.cos(spot.rotY), sinR = Math.sin(spot.rotY);

    ringConfigs.forEach((rc, rowIdx) => {
      const baseH = Math.sin(rc.phi) * 1.32;
      const stagger = (rowIdx % 2) * 0.5;
      for (let i = 0; i < rc.count; i++) {
        const ang = ((i + stagger) / rc.count) * Math.PI * 2;
        // Leave front (+Z in igloo space) open in lowest two rings for entrance tunnel
        const lx = Math.sin(ang) * rc.r;
        const lz = Math.cos(ang) * rc.r;
        if (rowIdx < 2 && lz > 0.65 && Math.abs(lx) < 0.62) continue;

        const wx = spot.x + (lx * cosR + lz * sinR) * sc;
        const wz = spot.z + (-lx * sinR + lz * cosR) * sc;
        const wy = iy + baseH * sc;

        snowBrickTransforms.push({
          x: wx, y: wy, z: wz,
          rotY: Math.atan2(-lx * cosR - lz * sinR, lx * sinR - lz * cosR) + Math.PI * 0.5,
          rotX: rc.tilt * 0.55,
          rotZ: (rng() - 0.5) * 0.06,
          sx: (0.86 + rng() * 0.10) * sc,
          sy: 0.94 * sc,
          sz: 0.90 * sc,
        });
      }
    });

    // Crown keystone block
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.54, 0.24, 8), iglooCoreMat);
    cap.position.y = 1.34;
    cap.castShadow = true;
    cap.receiveShadow = true;
    igGroup.add(cap);

    // Vaulted snow-block entrance tunnel facing local +Z
    const tunnelOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.68, 1.10, 12, 1, false, 0, Math.PI),
      iglooCoreMat
    );
    tunnelOuter.rotation.z = Math.PI * 0.5;
    tunnelOuter.rotation.y = Math.PI * 0.5;
    tunnelOuter.position.set(0, 0.04, 1.56);
    tunnelOuter.castShadow = true;
    tunnelOuter.receiveShadow = true;
    igGroup.add(tunnelOuter);

    const doorGlowMat = new THREE.MeshStandardMaterial({
      color: spot.glow ? 0x6b3f1a : 0x0f172a,
      roughness: 0.8,
      emissive: spot.glow ? new THREE.Color(0xff9b36) : new THREE.Color(0x000000),
      emissiveIntensity: spot.glow ? 0.92 : 0.0,
    });
    if (spot.glow) {
      doorGlowMat.userData = { glowType: 'door', glowSeed: 2.1 + idx * 1.4 };
      glowingTentMaterials.push(doorGlowMat);
    }
    const doorway = new THREE.Mesh(new THREE.CircleGeometry(0.50, 12, 0, Math.PI), doorGlowMat);
    doorway.position.set(0, 0.04, 1.88);
    igGroup.add(doorway);

    // Charming mini snowman beside hero igloo #0
    if (idx === 0) {
      const sm = new THREE.Group();
      sm.position.set(2.15, 0.02, 1.05);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), iglooCoreMat);
      body.position.y = 0.24;
      body.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), iglooCoreMat);
      head.position.y = 0.62;
      head.castShadow = true;
      const scarf = new THREE.Mesh(
        new THREE.TorusGeometry(0.16, 0.032, 6, 12),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.75 })
      );
      scarf.rotation.x = Math.PI * 0.5;
      scarf.position.y = 0.46;
      const nose = new THREE.Mesh(
        new THREE.ConeGeometry(0.028, 0.11, 6),
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 })
      );
      nose.rotation.x = Math.PI * 0.5;
      nose.position.set(0, 0.62, 0.22);
      sm.add(body, head, scarf, nose);
      igGroup.add(sm);
    }

    group.add(igGroup);
  }

  iglooSpots.forEach((ig, idx) => buildSnowIgloo(ig, idx));

  if (snowBrickTransforms.length) {
    const brickGeo = createBeveledSnowBrickGeo();
    const brickMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.snow.map,
      normalMap: textures.snow.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.78,
      metalness: 0.03,
    });
    const brickInst = new THREE.InstancedMesh(brickGeo, brickMat, snowBrickTransforms.length);
    brickInst.castShadow = true;
    brickInst.receiveShadow = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    snowBrickTransforms.forEach((b, idx) => {
      p.set(b.x, b.y, b.z);
      q.setFromEuler(new THREE.Euler(b.rotX, b.rotY, b.rotZ));
      s.set(b.sx, b.sy, b.sz);
      m.compose(p, q, s);
      brickInst.setMatrixAt(idx, m);
    });
    brickInst.instanceMatrix.needsUpdate = true;
    group.add(brickInst);
  }

  // Hero Campsite 비화식 (Fire-Free) Storytelling Props near (-3.6, 16.8)
  const propsOrigin = { x: -3.6, z: 16.8 };
  const propsY = getHeight(propsOrigin.x, propsOrigin.z);
  const propsGroup = new THREE.Group();
  propsGroup.position.set(propsOrigin.x, propsY, propsOrigin.z);

  const chairFabricMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
  [[-0.7, 0.2, 0.45], [0.5, 0.55, -0.55]].forEach(([cx, cz, ry]) => {
    const chair = new THREE.Group();
    chair.position.set(cx, 0, cz);
    chair.rotation.y = ry;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.42), chairFabricMat);
    seat.position.y = 0.34;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.05), chairFabricMat);
    back.position.set(0, 0.56, -0.18);
    back.rotation.x = -0.18;
    const legGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.42, 5);
    [[-0.19, -0.16], [0.19, -0.16], [-0.19, 0.16], [0.19, 0.16]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, darkMetalMat);
      leg.position.set(lx, 0.18, lz);
      chair.add(leg);
    });
    chair.add(seat, back);
    chair.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    propsGroup.add(chair);
  });

  // Backpacking Pack
  const pack = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.68, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.78 })
  );
  pack.position.set(-1.35, 0.34, -0.42);
  pack.rotation.set(-0.22, 0.55, 0);
  pack.castShadow = true;
  propsGroup.add(pack);

  // Red Alpine Snow Shovel
  const shovelShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.92, 6), darkMetalMat);
  shovelShaft.position.set(1.28, 0.45, -0.52);
  shovelShaft.rotation.z = -0.14;
  const shovelBlade = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.28, 0.025),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.3 })
  );
  shovelBlade.position.set(1.33, 0.14, -0.52);
  shovelBlade.rotation.z = -0.14;
  propsGroup.add(shovelShaft, shovelBlade);

  // Planted Trekking Poles
  for (const offset of [-0.08, 0.08]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.010, 1.18, 5), darkMetalMat);
    pole.position.set(-0.92 + offset, 0.56, 0.85);
    pole.rotation.set(0.08, 0, offset * 0.4);
    propsGroup.add(pole);
  }

  // Snow Block Table + Thermos Flask (보온병) + Stainless Camp Mug + Warm LED Lantern (NO open-flame stove)
  const snowTable = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.32, 0.56), new THREE.MeshStandardMaterial({
    color: 0xeef4ff,
    roughness: 0.8,
  }));
  snowTable.position.set(-0.1, 0.14, 0.95);
  snowTable.castShadow = true;
  snowTable.receiveShadow = true;
  propsGroup.add(snowTable);

  const thermosBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.052, 0.27, 12),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.26, metalness: 0.82 })
  );
  thermosBody.position.set(-0.22, 0.435, 0.96);
  const thermosCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.050, 0.050, 0.06, 12),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.38, metalness: 0.15 })
  );
  thermosCap.position.set(-0.22, 0.58, 0.96);

  const campMug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.042, 0.082, 10),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.85 })
  );
  campMug.position.set(-0.07, 0.34, 0.88);

  const mealPouch = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.04, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55 })
  );
  mealPouch.position.set(-0.04, 0.32, 1.06);
  mealPouch.rotation.y = 0.35;

  const lanternGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.14, 10),
    new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: 0xffa030,
      emissiveIntensity: 2.2,
      roughness: 0.25,
    })
  );
  lanternGlass.position.set(0.12, 0.37, 0.95);
  glowingTentMaterials.push(lanternGlass.material);
  lanternGlass.material.userData = { glowType: 'lantern', glowSeed: 1.5 };

  propsGroup.add(thermosBody, thermosCap, campMug, mealPouch, lanternGlass);
  group.add(propsGroup);

  // 10 Warm Practical PointLights illuminating the expanded Parkji tents & igloos
  [
    { x: -4.4,  z: 18.8, r: 17, base: 4.5 },
    { x: 7.4,   z: 21.8, r: 17, base: 4.2 },
    { x: -12.0, z: 12.2, r: 18, base: 4.0 },
    { x: 6.4,   z: 11.4, r: 17, base: 4.2 },
    { x: -9.8,  z: 1.8,  r: 17, base: 3.8 },
    { x: 12.8,  z: 8.4,  r: 16, base: 3.6 },
    { x: -27.5, z: 22.0, r: 20, base: 4.2 },
    { x: -28.0, z: 4.0,  r: 20, base: 4.0 },
    { x: -25.0, z: -14.0, r: 18, base: 3.8 },
    { x: -1.5,  z: 39.0, r: 18, base: 3.8 },
  ].forEach((lp) => {
    const pt = new THREE.PointLight(0xffa44a, 0.0, lp.r, 1.7);
    pt.position.set(lp.x, getHeight(lp.x, lp.z) + 0.95, lp.z);
    pt.userData = { baseIntensity: lp.base };
    group.add(pt);
    campLanternLights.push(pt);
  });

  // ---------------------------------------------------------------------------
  // 9. 16 ARTICULATED WIND TURBINES ON MEADOW, NW SUMMIT HORIZON & WEST PLATEAU
  // ---------------------------------------------------------------------------
  const turbineSpecs = [
    // Wind turbine meadow crest north of parkji (바람의 언덕 z = -48 .. -118)
    { x: -24.0, z: -48.0,  sc: 1.15, yaw: -0.28, speed: 0.44, phase: 0.4 },
    { x: 24.5,  z: -68.0,  sc: 1.08, yaw: -0.34, speed: 0.50, phase: 1.9 },
    { x: -21.0, z: -94.0,  sc: 1.02, yaw: -0.26, speed: 0.41, phase: 3.1 },
    { x: 26.0,  z: -118.0, sc: 0.98, yaw: -0.31, speed: 0.47, phase: 0.9 },
    // Flanking mid-distance outside winter scrub trail corridor
    { x: -44.0, z: -185.0, sc: 0.98, yaw: -0.29, speed: 0.43, phase: 2.2 },
    { x: 46.0,  z: -245.0, sc: 0.96, yaw: -0.32, speed: 0.46, phase: 4.4 },
    // NW & North Baekdudaegan horizon behind summit (visible past left green fence in image.png)
    { x: -46.0,  z: -372.0, sc: 1.02, yaw: -0.25, speed: 0.43, phase: 1.4 },
    { x: -82.0,  z: -425.0, sc: 0.96, yaw: -0.28, speed: 0.46, phase: 3.2 },
    { x: -26.0,  z: -468.0, sc: 0.94, yaw: -0.27, speed: 0.42, phase: 2.0 },
    { x: -118.0, z: -488.0, sc: 0.92, yaw: -0.24, speed: 0.45, phase: 0.7 },
    { x: 22.0,   z: -520.0, sc: 0.92, yaw: -0.30, speed: 0.47, phase: 3.6 },
    // Daegwallyeong western plateau turbines
    { x: -72.0,  z: 78.0,  sc: 0.95, yaw: -0.22, speed: 0.40, phase: 1.2 },
    { x: -102.0, z: 128.0, sc: 0.90, yaw: -0.25, speed: 0.44, phase: 2.7 },
    { x: -46.0,  z: 162.0, sc: 0.88, yaw: -0.20, speed: 0.47, phase: 0.6 },
    { x: -235.0, z: 48.0,  sc: 0.92, yaw: -0.24, speed: 0.41, phase: 2.1 },
    { x: -320.0, z: -96.0, sc: 0.90, yaw: -0.27, speed: 0.45, phase: 3.9 },
  ];

  const turbineBodyMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7fb,
    roughness: 0.36,
    metalness: 0.16,
  });
  const turbineTipMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.42,
    metalness: 0.1,
  });

  const rotorTemplate = new THREE.Group();
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.85, 14), turbineBodyMat);
  spinner.rotation.x = Math.PI / 2;
  spinner.position.z = 0.72;
  rotorTemplate.add(spinner);

  const bladeLen = 14.5;
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -0.18);
  bladeShape.quadraticCurveTo(0.45, -0.34, 0.85, 0.0);
  bladeShape.quadraticCurveTo(0.42, 0.24, 0, 0.16);
  bladeShape.closePath();

  const bladeRaw = new THREE.ExtrudeGeometry(bladeShape, {
    steps: 10,
    depth: bladeLen,
    bevelEnabled: false,
  });
  bladeRaw.rotateX(-Math.PI / 2);
  const bPos = bladeRaw.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    let bx = bPos.getX(i);
    const by = bPos.getY(i);
    let bz = bPos.getZ(i);
    const t = THREE.MathUtils.clamp(by / bladeLen, 0, 1);
    const chordScale = t < 0.12 ? 0.55 + t * 4.5 : 1.08 * Math.pow(1.0 - t * 0.84, 0.75);
    const thickScale = 1.0 - t * 0.76;
    bx *= chordScale;
    bz *= thickScale;
    const twist = 0.28 * (1.0 - t);
    const rx = bx * Math.cos(twist) - bz * Math.sin(twist);
    const rz = bx * Math.sin(twist) + bz * Math.cos(twist);
    bPos.setXYZ(i, rx, by + 0.35, rz);
  }
  bladeRaw.computeVertexNormals();

  const tipCapGeo = new THREE.BoxGeometry(0.18, 1.8, 0.08);
  tipCapGeo.translate(0.06, bladeLen - 0.65, 0);

  for (let b = 0; b < 3; b++) {
    const bladePivot = new THREE.Group();
    bladePivot.rotation.z = (b * Math.PI * 2) / 3;
    const bladeMesh = new THREE.Mesh(bladeRaw, turbineBodyMat);
    bladeMesh.castShadow = true;
    const tipMesh = new THREE.Mesh(tipCapGeo, turbineTipMat);
    bladePivot.add(bladeMesh, tipMesh);
    rotorTemplate.add(bladePivot);
  }

  const turbineRotors = [];
  turbineSpecs.forEach((spec, idx) => {
    const groundY = getHeight(spec.x, spec.z);
    const towerH = 29.0 * spec.sc;
    const embed = 4.0;

    const tGroup = new THREE.Group();
    tGroup.position.set(spec.x, groundY - embed, spec.z);

    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36 * spec.sc, 0.82 * spec.sc, towerH + embed, 14),
      turbineBodyMat
    );
    tower.position.y = (towerH + embed) * 0.5;
    tower.castShadow = true;
    tower.receiveShadow = true;
    tGroup.add(tower);

    const nacelleGroup = new THREE.Group();
    nacelleGroup.position.y = towerH + embed;
    nacelleGroup.rotation.y = spec.yaw;

    const nacelle = new THREE.Mesh(
      new THREE.BoxGeometry(1.32 * spec.sc, 1.32 * spec.sc, 3.25 * spec.sc),
      turbineBodyMat
    );
    nacelle.castShadow = true;
    nacelleGroup.add(nacelle);

    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(0, 0.84 * spec.sc, -0.95 * spec.sc);
    beacon.scale.setScalar(spec.sc);
    nacelleGroup.add(beacon);
    beaconLights.push({ material: beaconMat, phase: idx * 0.85 });

    const rotor = rotorTemplate.clone();
    rotor.position.set(0, 0, 1.78 * spec.sc);
    rotor.scale.setScalar(spec.sc);
    nacelleGroup.add(rotor);

    turbineRotors.push({ rotor, speed: spec.speed, phase: spec.phase });
    tGroup.add(nacelleGroup);
    group.add(tGroup);
  });

  return {
    group,
    turbineRotors,
    beaconLights,
    glowingTentMaterials,
    campLanternLights,
    mapData: { campSpots, iglooSpots, turbineSpecs },
  };
}
