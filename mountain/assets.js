import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng, getHeight, getNormal, trailCenterX, noise2, HIKE_SUMMIT_WAYPOINTS } from './terrain.js';
import {
  createHoarfrostCardTextures,
  createSummitStoneTexture,
  createSignpostTexture,
  createTentGlowMap,
} from './textures.js';

export const OVERLOOK_DECK = {
  x: 24.0,
  z: -6.0,
  y: getHeight(20.8, -6.0) + 0.96,
  width: 5.8,
  depth: 7.4,
};

export const SUMMIT_STONE_POS = {
  x: 6.5,
  z: -12.5,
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
  // Chamfered 8-subdivision rounded box for realistic carved snow blocks
  const geo = new THREE.BoxGeometry(0.62, 0.30, 0.34, 2, 2, 2);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Softly round corners & slightly bulge top edge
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

    // Subtle cool blue shading near base crevices, bright white on upper face
    const tY = (v.y + 0.15) / 0.30;
    colors[i * 3]     = 0.80 + tY * 0.18;
    colors[i * 3 + 1] = 0.87 + tY * 0.12;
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
    colors[i * 3]     = THREE.MathUtils.lerp(0.28, 0.93, snow);
    colors[i * 3 + 1] = THREE.MathUtils.lerp(0.30, 0.95, snow);
    colors[i * 3 + 2] = THREE.MathUtils.lerp(0.35, 1.00, snow);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function createSnowConiferGeometries() {
  // Trunk
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.28, 2.8, 7, 1);
  trunkGeo.translate(0, 1.3, 0);

  // 5 layered scalloped snow-laden evergreen bough tiers
  const tierParts = [];
  const tiers = [
    { y: 2.35, r: 2.15, h: 2.1 },
    { y: 3.55, r: 1.78, h: 1.9 },
    { y: 4.65, r: 1.42, h: 1.75 },
    { y: 5.65, r: 1.06, h: 1.55 },
    { y: 6.55, r: 0.68, h: 1.35 },
  ];

  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    const cone = new THREE.ConeGeometry(tier.r, tier.h, 8, 2, false);
    const pos = cone.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const v = new THREE.Vector3();

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const ang = Math.atan2(v.z, v.x);
      const radial = Math.hypot(v.x, v.z);
      const normY = (v.y + tier.h * 0.5) / tier.h; // 0 at bottom rim, 1 at tip

      // Scalloped drooping bough lobes
      if (radial > 0.05) {
        const lobe = 1.0 + 0.16 * Math.cos(ang * 6.0 + t * 1.1);
        v.x *= lobe;
        v.z *= lobe;
        v.y -= (1.0 - normY) * 0.22 * (0.5 + 0.5 * Math.cos(ang * 6.0 + t));
      }
      pos.setXYZ(i, v.x, v.y + tier.y, v.z);

      // Deep winter evergreen underside, heavy crisp snow pile on upper needles
      const snowBlend = THREE.MathUtils.smoothstep(normY + 0.12 * Math.cos(ang * 6.0), 0.28, 0.66);
      colors[i * 3]     = THREE.MathUtils.lerp(0.11, 0.92, snowBlend);
      colors[i * 3 + 1] = THREE.MathUtils.lerp(0.20, 0.95, snowBlend);
      colors[i * 3 + 2] = THREE.MathUtils.lerp(0.18, 1.00, snowBlend);
    }
    cone.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    cone.computeVertexNormals();
    tierParts.push(cone);
  }

  const foliageGeo = mergeGeometries(tierParts);
  tierParts.forEach((g) => g.dispose());
  return { trunkGeo, foliageGeo };
}

function createCrossedFrostCardGeo() {
  // Two intersecting planes at 60 deg + slight tilted horizontal canopy plane for lush 360° silhouette
  const p1 = new THREE.PlaneGeometry(1.75, 1.75);
  p1.translate(0, 0.52, 0);

  const p2 = new THREE.PlaneGeometry(1.75, 1.75);
  p2.rotateY(Math.PI / 3);
  p2.translate(0, 0.52, 0);

  const p3 = new THREE.PlaneGeometry(1.65, 1.65);
  p3.rotateY(-Math.PI / 3);
  p3.rotateX(0.32);
  p3.translate(0, 0.56, 0);

  const merged = mergeGeometries([p1, p2, p3]);
  p1.dispose();
  p2.dispose();
  p3.dispose();
  return merged;
}

/**
 * Builds all 3D Seonjaryeong assets: hoarfrost oak forest, steep slope conifers,
 * summit granite stone, timber cliff deck, trail signpost & guide ropes,
 * detailed backpacking camp + snow windbreaks + props, and 9 wind turbines.
 */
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

  // ---------------------------------------------------------------------------
  // 1. SEONJARYEONG SUMMIT STONE (선자령 정상석 해발 1,157m)
  // ---------------------------------------------------------------------------
  const summitGroup = new THREE.Group();
  const sX = SUMMIT_STONE_POS.x;
  const sZ = SUMMIT_STONE_POS.z;
  const sY = getHeight(sX, sZ);
  summitGroup.position.set(sX, sY - 0.12, sZ);
  // Face toward ESE / observation deck & approach trail
  summitGroup.rotation.y = Math.PI * 0.42;

  // Stacked granite stone base plinth
  const plinthGeo = new THREE.CylinderGeometry(1.12, 1.32, 0.48, 8);
  const plinth = new THREE.Mesh(plinthGeo, new THREE.MeshStandardMaterial({
    map: textures.rock.map,
    normalMap: textures.rock.normalMap,
    color: 0x7d8490,
    roughness: 0.9,
  }));
  plinth.position.y = 0.24;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  summitGroup.add(plinth);

  // Carved irregular granite monolith body
  const monolithGeo = new THREE.BoxGeometry(1.06, 2.15, 0.56, 4, 8, 2);
  const mPos = monolithGeo.attributes.position;
  for (let i = 0; i < mPos.count; i++) {
    const vx = mPos.getX(i);
    const vy = mPos.getY(i);
    const vz = mPos.getZ(i);
    const hT = (vy + 1.075) / 2.15;
    const taper = 1.0 - hT * 0.22;
    const edgeNoise = (noise2(vx * 3.1 + vy * 2.2, vz * 3.1 + vy) - 0.5) * 0.09;
    // Keep front (+Z) face relatively flat for crisp inscription
    const zVal = vz > 0.15 ? vz * taper : vz * taper + edgeNoise;
    mPos.setXYZ(i, vx * taper + (Math.abs(vx) > 0.3 ? edgeNoise : 0), vy + Math.sin((vx + 0.5) * 2.5) * 0.04 * hT, zVal);
  }
  monolithGeo.computeVertexNormals();
  const monolith = new THREE.Mesh(monolithGeo, new THREE.MeshStandardMaterial({
    map: textures.rock.map,
    normalMap: textures.rock.normalMap,
    color: 0x868d98,
    roughness: 0.85,
  }));
  monolith.position.y = 1.48;
  monolith.castShadow = true;
  monolith.receiveShadow = true;
  summitGroup.add(monolith);

  // Engraved Korean front face tablet
  const summitTex = createSummitStoneTexture();
  const facePlate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 1.56),
    new THREE.MeshStandardMaterial({
      map: summitTex.map,
      bumpMap: summitTex.bumpMap,
      bumpScale: 0.03,
      roughness: 0.62,
      metalness: 0.08,
    })
  );
  facePlate.position.set(0, 1.46, 0.274);
  facePlate.rotation.x = -0.0285;
  facePlate.castShadow = false;
  facePlate.receiveShadow = true;
  summitGroup.add(facePlate);

  // Snow cap perched on top of summit stone
  const stoneSnowCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.46, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.82 })
  );
  stoneSnowCap.scale.set(1.05, 0.34, 0.62);
  stoneSnowCap.position.set(0, 2.54, -0.02);
  summitGroup.add(stoneSnowCap);
  group.add(summitGroup);

  // ---------------------------------------------------------------------------
  // 2. EASTERN CLIFF OBSERVATION DECK (동해·운해 목재 전망 데크)
  // ---------------------------------------------------------------------------
  const deckGroup = new THREE.Group();
  const dkX = OVERLOOK_DECK.x;
  const dkZ = OVERLOOK_DECK.z;
  const dkY = OVERLOOK_DECK.y;
  deckGroup.position.set(dkX, dkY, dkZ);

  // Individual deck planks running N-S for realistic close-up look
  const plankCount = 22;
  const plankW = OVERLOOK_DECK.width / plankCount;
  const plankGeo = new THREE.BoxGeometry(plankW * 0.90, 0.10, OVERLOOK_DECK.depth);
  for (let p = 0; p < plankCount; p++) {
    const px = -OVERLOOK_DECK.width * 0.5 + (p + 0.5) * plankW;
    const plank = new THREE.Mesh(plankGeo, deckWoodMat);
    plank.position.set(px, -0.05, 0);
    plank.castShadow = true;
    plank.receiveShadow = true;
    deckGroup.add(plank);
  }

  // Heavy structural sub-beams
  const beamGeo = new THREE.BoxGeometry(OVERLOOK_DECK.width + 0.2, 0.24, 0.24);
  [-3.1, -1.0, 1.0, 3.1].forEach((bz) => {
    const beam = new THREE.Mesh(beamGeo, deckWoodMat);
    beam.position.set(0, -0.22, bz);
    beam.castShadow = true;
    deckGroup.add(beam);
  });

  // Deep foundation support pilings anchored down into the steep eastern cliff face
  const postLocations = [
    [-2.6, -3.4], [-2.6, 0], [-2.6, 3.4],
    [0.0, -3.4],  [0.0, 3.4],
    [2.6, -3.4],  [2.6, -1.1], [2.6, 1.1], [2.6, 3.4],
  ];
  postLocations.forEach(([lx, lz]) => {
    const groundY = getHeight(dkX + lx, dkZ + lz);
    const drop = Math.max(2.2, dkY - groundY + 1.4);
    const piling = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, drop, 8),
      deckWoodMat
    );
    piling.position.set(lx, -drop * 0.5 - 0.1, lz);
    piling.castShadow = true;
    deckGroup.add(piling);
  });

  // Handrails around N, E, and S perimeter (leaving West side open for snow trail stairs)
  const railHeight = 1.08;
  const railPosts = [
    [-2.75, -3.55], [-0.9, -3.55], [0.95, -3.55], [2.75, -3.55],
    [2.75, -1.8], [2.75, 0], [2.75, 1.8],
    [2.75, 3.55], [0.95, 3.55], [-0.9, 3.55], [-2.75, 3.55],
  ];
  const postGeo = new THREE.BoxGeometry(0.12, railHeight, 0.12);
  railPosts.forEach(([rx, rz]) => {
    const post = new THREE.Mesh(postGeo, deckWoodMat);
    post.position.set(rx, railHeight * 0.5, rz);
    post.castShadow = true;
    deckGroup.add(post);
  });

  // Top wooden handrails + twin steel safety cables
  const topRailEast = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, OVERLOOK_DECK.depth + 0.16), deckWoodMat);
  topRailEast.position.set(2.75, railHeight, 0);
  topRailEast.castShadow = true;
  deckGroup.add(topRailEast);

  [-3.55, 3.55].forEach((rz) => {
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(OVERLOOK_DECK.width - 0.1, 0.08, 0.14), deckWoodMat);
    sideRail.position.set(0, railHeight, rz);
    sideRail.castShadow = true;
    deckGroup.add(sideRail);
  });

  // Steel tension cables
  [0.42, 0.74].forEach((cy) => {
    const eCable = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, OVERLOOK_DECK.depth, 6), darkMetalMat);
    eCable.rotation.x = Math.PI / 2;
    eCable.position.set(2.75, cy, 0);
    deckGroup.add(eCable);

    [-3.55, 3.55].forEach((rz) => {
      const sCable = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, OVERLOOK_DECK.width - 0.2, 6), darkMetalMat);
      sCable.rotation.z = Math.PI / 2;
      sCable.position.set(0, cy, rz);
      deckGroup.add(sCable);
    });
  });

  // West approach wooden steps down onto the snow ridge
  for (let st = 0; st < 5; st++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.10, 2.4), deckWoodMat);
    step.position.set(-OVERLOOK_DECK.width * 0.5 - 0.24 - st * 0.42, -0.18 - st * 0.18, 0);
    step.castShadow = true;
    step.receiveShadow = true;
    deckGroup.add(step);
  }
  group.add(deckGroup);

  // ---------------------------------------------------------------------------
  // 3. WOODEN TRAIL SIGNPOST (목재 이정표) & GUIDE ROPE POSTS
  // ---------------------------------------------------------------------------
  const signGroup = new THREE.Group();
  const sgX = 1.2;
  const sgZ = -16.0;
  const sgY = getHeight(sgX, sgZ);
  signGroup.position.set(sgX, sgY - 0.1, sgZ);

  const mainSignPost = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.65, 0.18), deckWoodMat);
  mainSignPost.position.y = 1.32;
  mainSignPost.castShadow = true;
  signGroup.add(mainSignPost);

  const signArms = [
    { label: '동해전망대 →', sub: '20m', y: 2.38, rot: -0.22 },
    { label: '← 곤신봉·오대산', sub: '4.8km', y: 2.02, rot: 1.48 },
    { label: '대관령 휴게소 →', sub: '5.2km', y: 1.66, rot: -1.45 },
  ];
  signArms.forEach((arm) => {
    const tex = createSignpostTexture(arm.label, arm.sub);
    const armBoard = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.28, 0.06),
      [
        deckWoodMat,
        deckWoodMat,
        deckWoodMat,
        deckWoodMat,
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }),
      ]
    );
    armBoard.position.set(Math.sin(arm.rot) * 0.22, arm.y, Math.cos(arm.rot) * 0.08);
    armBoard.rotation.y = arm.rot;
    armBoard.castShadow = true;
    signGroup.add(armBoard);
  });
  group.add(signGroup);

  // Guide rope posts lining the ridge trail toward forest & deck
  const guidePoints = [];
  for (let i = 0; i < 10; i++) {
    const gz = -18 - i * 4.2;
    const gx = trailCenterX(gz) + 2.35;
    guidePoints.push(new THREE.Vector3(gx, getHeight(gx, gz), gz));
  }
  const ropePostGeo = new THREE.CylinderGeometry(0.055, 0.065, 1.18, 6);
  const ropePostGeos = [];
  const ropeSpanGeos = [];
  for (let i = 0; i < guidePoints.length; i++) {
    const pt = guidePoints[i];
    const g = ropePostGeo.clone();
    g.translate(pt.x, pt.y + 0.45, pt.z);
    ropePostGeos.push(g);
    if (i > 0) {
      const prev = guidePoints[i - 1];
      const mid = new THREE.Vector3().addVectors(prev, pt).multiplyScalar(0.5);
      mid.y += 0.82;
      const pA = new THREE.Vector3(prev.x, prev.y + 0.92, prev.z);
      const pB = new THREE.Vector3(pt.x, pt.y + 0.92, pt.z);
      const seg1 = makeSegmentCylinder(pA, mid, 0.016, 0.016, 4);
      const seg2 = makeSegmentCylinder(mid, pB, 0.016, 0.016, 4);
      if (seg1) ropeSpanGeos.push(seg1);
      if (seg2) ropeSpanGeos.push(seg2);
    }
  }
  ropePostGeo.dispose();
  if (ropePostGeos.length) {
    const mPosts = new THREE.Mesh(mergeGeometries(ropePostGeos), deckWoodMat);
    mPosts.castShadow = true;
    group.add(mPosts);
    ropePostGeos.forEach((g) => g.dispose());
  }
  if (ropeSpanGeos.length) {
    const mRopes = new THREE.Mesh(mergeGeometries(ropeSpanGeos), darkMetalMat);
    group.add(mRopes);
    ropeSpanGeos.forEach((g) => g.dispose());
  }

  // Hiking Trail Marker Posts + Alpine Orange Trail Ribbons (야영지 -> 정상석 길안내)
  const hikeMarkerCurve = new THREE.CatmullRomCurve3(
    HIKE_SUMMIT_WAYPOINTS.slice(0, 7).map(([wx, wz]) => new THREE.Vector3(wx, getHeight(wx, wz), wz))
  );
  const markerPostGeo = new THREE.CylinderGeometry(0.042, 0.052, 1.15, 6);
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    emissive: new THREE.Color(0x3a1204),
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const ribbonGeo = new THREE.PlaneGeometry(0.06, 0.34);
  const markerPostGeos = [];
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const pt = hikeMarkerCurve.getPointAt(t);
    const tang = hikeMarkerCurve.getTangentAt(t);
    // Offset ~1.7m to the right edge of the hiking footpath
    const rx = -tang.z;
    const rz = tang.x;
    const rLen = Math.hypot(rx, rz) || 1;
    const mx = pt.x + (rx / rLen) * 1.72;
    const mz = pt.z + (rz / rLen) * 1.72;
    const my = getHeight(mx, mz);

    const gPost = markerPostGeo.clone();
    gPost.translate(mx, my + 0.45, mz);
    markerPostGeos.push(gPost);

    const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbon.position.set(mx + 0.05, my + 0.86, mz + 0.03);
    ribbon.rotation.set(0.12, (i * 0.8) % Math.PI, -0.18);
    group.add(ribbon);
  }
  markerPostGeo.dispose();
  if (markerPostGeos.length) {
    const markerPostsMesh = new THREE.Mesh(mergeGeometries(markerPostGeos), deckWoodMat);
    markerPostsMesh.castShadow = true;
    group.add(markerPostsMesh);
    markerPostGeos.forEach((g) => g.dispose());
  }

  // ---------------------------------------------------------------------------
  // 4. GNARLED HOARFROST OAKS (상고대 나무 숲) — Feathered Alpha-Cutout Cards!
  // ---------------------------------------------------------------------------
  const barkGeos = [];
  const frostCardsA = [];
  const frostCardsB = [];

  function addHoarfrostTree(tx, tz, scale, detailLevel = 1) {
    const ty = getHeight(tx, tz) - 0.28;
    const trunkH = (2.2 + rng() * 1.1) * scale;
    const leanX = (rng() - 0.5) * 0.85 * scale;
    const leanZ = (rng() - 0.5) * 0.85 * scale;

    const p0 = new THREE.Vector3(tx, ty, tz);
    const p1 = new THREE.Vector3(tx + leanX * 0.45, ty + trunkH * 0.52, tz + leanZ * 0.45);
    const p2 = new THREE.Vector3(tx + leanX, ty + trunkH, tz + leanZ);

    const g0 = makeSegmentCylinder(p0, p1, 0.29 * scale, 0.21 * scale, 7);
    const g1 = makeSegmentCylinder(p1, p2, 0.21 * scale, 0.14 * scale, 6);
    if (g0) barkGeos.push(g0);
    if (g1) barkGeos.push(g1);

    const boughCount = detailLevel === 2 ? 6 : 4;
    for (let b = 0; b < boughCount; b++) {
      const ang = (b / boughCount) * Math.PI * 2 + (rng() - 0.5) * 0.65;
      const spread = (1.55 + rng() * 1.15) * scale;
      const lift = (1.15 + rng() * 1.05) * scale;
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

      const gb1 = makeSegmentCylinder(bStart, bMid, 0.115 * scale, 0.075 * scale, 5);
      const gb2 = makeSegmentCylinder(bMid, bEnd, 0.075 * scale, 0.038 * scale, 5);
      if (gb1) barkGeos.push(gb1);
      if (gb2) barkGeos.push(gb2);

      // Secondary forks + feathered hoarfrost cards along & around bough
      const cardsPerBough = detailLevel === 2 ? 7 : 4;
      for (let c = 0; c < cardsPerBough; c++) {
        const t = 0.45 + (c / Math.max(1, cardsPerBough - 1)) * 0.58;
        const anchor = new THREE.Vector3().lerpVectors(bStart, bEnd, Math.min(1, t));
        anchor.x += (rng() - 0.5) * 0.85 * scale;
        anchor.y += (0.15 + rng() * 0.55) * scale;
        anchor.z += (rng() - 0.5) * 0.85 * scale;

        const cardScale = (0.88 + rng() * 0.58) * scale;
        const m = new THREE.Matrix4().compose(
          anchor,
          new THREE.Quaternion().setFromEuler(new THREE.Euler(
            (rng() - 0.5) * 0.45,
            rng() * Math.PI * 2,
            (rng() - 0.5) * 0.45
          )),
          new THREE.Vector3(cardScale, cardScale * (0.85 + rng() * 0.3), cardScale)
        );
        const tint = new THREE.Color().setRGB(
          0.95 + rng() * 0.05,
          0.96 + rng() * 0.04,
          1.0
        );
        (c % 2 === 0 ? frostCardsA : frostCardsB).push({ matrix: m, color: tint });
      }
    }

    // Crown cards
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
      const tint = new THREE.Color().setRGB(0.98, 0.98, 1.0);
      (k % 2 === 0 ? frostCardsA : frostCardsB).push({ matrix: m, color: tint });
    }
  }

  // Hero trees framing "상고대 숲길" trail (z = -19 to -56)
  const heroFrostTrees = [
    [-5.8, -21.5, 1.32], [5.4, -22.5, 1.42],
    [-8.6, -27.0, 1.25], [7.8, -27.8, 1.34],
    [-4.8, -32.2, 1.22], [5.2, -33.6, 1.28],
    [-7.5, -39.0, 1.35], [6.4, -41.5, 1.30],
    [-5.4, -48.5, 1.26], [5.8, -51.0, 1.28],
    [-19.5, 12.0, 1.25], [16.8, 14.5, 1.15],
  ];
  heroFrostTrees.forEach(([x, z, sc]) => addHoarfrostTree(x, z, sc, 2));

  // Ridge frost grove flanking west & north ridges (kept well clear of camp & eastern cliff lip)
  for (let i = 0; i < 58; i++) {
    const x = -48 + rng() * 68;
    const z = -72 + rng() * 124;
    if (Math.abs(x - trailCenterX(z)) < 4.4 && z > -64 && z < 56) continue;
    if (x > -24 && x < 17 && z > 2 && z < 48) continue; // campsite bowl
    if (x > 14 && z > -22 && z < 8) continue; // overlook & summit clearing
    if (Math.hypot(x - sX, z - sZ) < 6.0) continue;
    if (getHeight(x, z) < 64.0) continue;
    addHoarfrostTree(x, z, 0.88 + rng() * 0.68, 1);
  }

  if (barkGeos.length) {
    const trunkMesh = new THREE.Mesh(mergeGeometries(barkGeos), barkMat);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    group.add(trunkMesh);
    barkGeos.forEach((g) => g.dispose());
  }

  const [frostTexA, frostTexB] = createHoarfrostCardTextures();
  const frostCardGeo = createCrossedFrostCardGeo();
  [
    { list: frostCardsA, tex: frostTexA },
    { list: frostCardsB, tex: frostTexB },
  ].forEach(({ list, tex }) => {
    if (!list.length) return;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.02,
    });
    const inst = new THREE.InstancedMesh(frostCardGeo, mat, list.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    list.forEach((item, idx) => {
      inst.setMatrixAt(idx, item.matrix);
      inst.setColorAt(idx, item.color);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);
  });

  // ---------------------------------------------------------------------------
  // 5. SNOW-LADEN ALPINE CONIFERS (650+ Trees Tumbling Down Valleys & Spurs!)
  // ---------------------------------------------------------------------------
  const { trunkGeo: pineTrunkGeo, foliageGeo: pineFoliageGeo } = createSnowConiferGeometries();
  const coniferPlacements = [];
  for (let attempt = 0; attempt < 2600 && coniferPlacements.length < 660; attempt++) {
    // Concentrate dense forests on steep eastern drop, northern ridge flanks, and western plateau
    const angle = rng() * Math.PI * 2;
    const r = 34 + Math.pow(rng(), 0.78) * 430;
    const px = Math.cos(angle) * r + 42;
    const pz = Math.sin(angle) * r;

    // Exclude campsite, trail corridor, overlook deck, and immediate summit knoll
    if (px > -28 && px < 26 && pz > -24 && pz < 52) continue;
    if (Math.abs(px - trailCenterX(pz)) < 6.0 && pz > -85 && pz < 68) continue;

    const py = getHeight(px, pz);
    if (py < -48 || py > 84) continue;
    const n = getNormal(px, pz, 0.8);
    if (n.y < 0.58) continue; // avoid sheer vertical rock cliffs

    const sc = (0.85 + rng() * 0.95) * (py < 30 ? 1.35 : 1.0);
    coniferPlacements.push({ px, py: py - 0.35, pz, sc, rotY: rng() * Math.PI * 2 });
  }

  if (coniferPlacements.length) {
    const nearConifers = coniferPlacements.filter((p) => Math.hypot(p.px, p.pz) < 120);
    const farConifers = coniferPlacements.filter((p) => Math.hypot(p.px, p.pz) >= 120);
    const pineFoliageMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
    });

    const addConiferBatch = (items, castShadows) => {
      if (!items.length) return;
      const trunkInst = new THREE.InstancedMesh(pineTrunkGeo, barkMat, items.length);
      const foliageInst = new THREE.InstancedMesh(pineFoliageGeo, pineFoliageMat, items.length);
      trunkInst.castShadow = castShadows;
      foliageInst.castShadow = castShadows;
      foliageInst.receiveShadow = true;

      const mat4 = new THREE.Matrix4();
      const quat = new THREE.Quaternion();
      const posV = new THREE.Vector3();
      const sclV = new THREE.Vector3();
      const tint = new THREE.Color();

      items.forEach((p, idx) => {
        posV.set(p.px, p.py, p.pz);
        quat.setFromEuler(new THREE.Euler((rng() - 0.5) * 0.08, p.rotY, (rng() - 0.5) * 0.08));
        sclV.set(p.sc, p.sc * (0.9 + rng() * 0.25), p.sc);
        mat4.compose(posV, quat, sclV);
        trunkInst.setMatrixAt(idx, mat4);
        foliageInst.setMatrixAt(idx, mat4);
        const shade = 0.90 + rng() * 0.14;
        tint.setRGB(shade, shade, Math.min(1, shade + 0.03));
        foliageInst.setColorAt(idx, tint);
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      foliageInst.instanceMatrix.needsUpdate = true;
      if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
      group.add(trunkInst, foliageInst);
    };

    addConiferBatch(nearConifers, true);
    addConiferBatch(farConifers, false);
  }

  // ---------------------------------------------------------------------------
  // 6. GRANITE CRAGS & BOULDERS (Summit Outcrops & Eastern Cliff Lip)
  // ---------------------------------------------------------------------------
  const rockGeo = createGraniteRockGeo();
  const rockTransforms = [];
  // Hero boulders around summit knoll & cliff lip below deck
  for (let i = 0; i < 42; i++) {
    const rx = 22.8 + rng() * 18.0;
    const rz = -34.0 + rng() * 58.0;
    const ry = getHeight(rx, rz);
    rockTransforms.push({ x: rx, y: ry - 0.35, z: rz, sx: 0.9 + rng() * 2.2, sy: 0.7 + rng() * 1.5, sz: 0.9 + rng() * 2.1 });
  }
  // Summit knoll & ridge shoulder boulders
  for (let i = 0; i < 86; i++) {
    const rx = -38 + rng() * 76;
    const rz = -56 + rng() * 112;
    if (Math.abs(rx - trailCenterX(rz)) < 3.5) continue;
    if (Math.hypot(rx - sX, rz - sZ) < 2.2) continue;
    if (Math.hypot(rx - dkX, rz - dkZ) < 4.5) continue;
    if (rx > -20 && rx < 14 && rz > 6 && rz < 44) continue;
    const ry = getHeight(rx, rz);
    rockTransforms.push({ x: rx, y: ry - 0.25, z: rz, sx: 0.55 + rng() * 1.4, sy: 0.45 + rng() * 0.95, sz: 0.55 + rng() * 1.3 });
  }
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockTransforms.length);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    rockTransforms.forEach((r, i) => {
      p.set(r.x, r.y, r.z);
      q.setFromEuler(new THREE.Euler(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4));
      s.set(r.sx, r.sy, r.sz);
      m.compose(p, q, s);
      rockInst.setMatrixAt(i, m);
    });
    rockInst.instanceMatrix.needsUpdate = true;
  }
  group.add(rockInst);

  // ---------------------------------------------------------------------------
  // 7. BACKPACKING CAMPSITE (24 Detailed Tents + Snow Windbreak Walls + Props)
  // ---------------------------------------------------------------------------
  const campPalette = [
    0xe85a1f, // vivid orange
    0xc42b24, // expedition crimson
    0xe6a81c, // saffron gold
    0x217d85, // alpine teal
    0x566b3a, // olive moss
    0xd96b27, // burnt tangerine
    0x336b78, // slate cyan
    0xb83628, // rust red
  ];

  const campSpots = [
    // Hero campsite foreground cluster (around x = -5, z = 16 for close-up)
    { x: -5.2, z: 16.0, sc: 1.08, type: 'dome', glow: true },
    { x: -11.4, z: 18.6, sc: 1.02, type: 'tipi', glow: true },
    { x: 4.0, z: 19.2, sc: 1.04, type: 'tunnel', glow: true },
    { x: -7.8, z: 24.4, sc: 1.02, type: 'dome', glow: true },
    { x: -16.5, z: 22.8, sc: 0.96, type: 'dome', glow: true },
    { x: 7.8, z: 21.6, sc: 1.00, type: 'tipi', glow: true },
    { x: 12.6, z: 16.2, sc: 0.98, type: 'dome', glow: false },
    // Midground bowl
    { x: -12.0, z: 10.6, sc: 0.98, type: 'tunnel', glow: true },
    { x: -5.6, z: 8.6, sc: 0.94, type: 'dome', glow: true },
    { x: -18.2, z: 8.2, sc: 0.92, type: 'tipi', glow: false },
    { x: 6.4, z: 11.4, sc: 1.00, type: 'dome', glow: true },
    { x: 12.8, z: 8.4, sc: 0.95, type: 'tunnel', glow: true },
    { x: 17.6, z: 12.8, sc: 0.90, type: 'dome', glow: false },
    // Upper saddle toward summit
    { x: -9.8, z: 1.8, sc: 0.92, type: 'dome', glow: true },
    { x: -16.2, z: -1.4, sc: 0.88, type: 'tipi', glow: true },
    { x: -4.4, z: -3.2, sc: 0.90, type: 'dome', glow: true },
    { x: 6.4, z: 2.0, sc: 0.92, type: 'tunnel', glow: true },
    { x: 12.2, z: -1.2, sc: 0.90, type: 'dome', glow: false },
    // Southern approach tents
    { x: -9.2, z: 31.8, sc: 0.98, type: 'dome', glow: true },
    { x: -2.4, z: 33.4, sc: 1.02, type: 'tipi', glow: true },
    { x: 6.8, z: 31.0, sc: 0.96, type: 'dome', glow: true },
    { x: 13.5, z: 28.4, sc: 0.94, type: 'tunnel', glow: false },
    { x: -15.4, z: 34.5, sc: 0.90, type: 'dome', glow: false },
    { x: 2.8, z: 40.5, sc: 0.95, type: 'dome', glow: true },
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
      // Geodesic dome shell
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

      // Protruding front vestibule
      const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 1.15, 10, 1, false, 0, Math.PI), doorMat);
      vest.rotation.z = Math.PI / 2;
      vest.rotation.y = Math.PI / 2;
      vest.position.set(0, 0.42, 1.48);
      vest.castShadow = true;
      tentGroup.add(vest);

      // External crossed dark aluminum pole arches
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
        const pole = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.024, 5, false), poleMat);
        tentGroup.add(pole);
      }
    } else if (spot.type === 'tipi') {
      // Octagonal winter hot-tent pyramid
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
      // 3-hoop tunnel expedition tent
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

    // 4 taut guy-lines anchored to snow stakes
    for (const [gx, gz] of [[-1.3, 1.3], [1.3, 1.3], [-1.3, -1.3], [1.3, -1.3]]) {
      const start = new THREE.Vector3(gx * 0.72, 0.65, gz * 0.72);
      const end = new THREE.Vector3(gx * 1.42, 0.02, gz * 1.42);
      const lineGeo = makeSegmentCylinder(start, end, 0.008, 0.008, 3);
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
          x: bx,
          y: by,
          z: bz,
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

  // Instanced snow bricks
  if (snowBrickTransforms.length) {
    const brickGeo = createBeveledSnowBrickGeo();
    const brickMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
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

  // Hero Campsite Storytelling Props near (-4.2, 16.5)
  const propsOrigin = { x: -3.6, z: 16.8 };
  const propsY = getHeight(propsOrigin.x, propsOrigin.z);
  const propsGroup = new THREE.Group();
  propsGroup.position.set(propsOrigin.x, propsY, propsOrigin.z);

  // 2 Folding Alpine Camp Chairs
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

  // Backpacking Pack leaning near snow wall
  const pack = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.68, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.78 })
  );
  pack.position.set(-1.35, 0.34, -0.42);
  pack.rotation.set(-0.22, 0.55, 0);
  pack.castShadow = true;
  propsGroup.add(pack);

  // Red Alpine Snow Shovel planted upright in snow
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

  // Snow Table Block + Metal Camp Stove + Kettle + Warm Lantern
  const snowTable = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.32, 0.56), new THREE.MeshStandardMaterial({
    color: 0xeef4ff,
    roughness: 0.8,
  }));
  snowTable.position.set(-0.1, 0.14, 0.95);
  snowTable.castShadow = true;
  snowTable.receiveShadow = true;
  propsGroup.add(snowTable);

  const stoveCan = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.11, 10), new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.4,
    metalness: 0.55,
  }));
  stoveCan.position.set(-0.18, 0.35, 0.95);
  const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.10, 0.12, 10), new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.25,
    metalness: 0.85,
  }));
  kettle.position.set(-0.18, 0.47, 0.95);
  propsGroup.add(stoveCan, kettle);

  // Warm Camp Lantern on snow table (subtle camp accent so tent interiors dominate at night)
  const lanternBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.06, 0.14, 10),
    new THREE.MeshStandardMaterial({
      color: 0xffedd5,
      emissive: new THREE.Color(0xff9d3b),
      emissiveIntensity: 1.4,
      roughness: 0.2,
    })
  );
  lanternBody.position.set(0.14, 0.37, 0.92);
  lanternBody.material.userData = { glowType: 'lantern', glowSeed: 0 };
  glowingTentMaterials.push(lanternBody.material);
  propsGroup.add(lanternBody);

  // 6 Warm Tent-Interior PointLights casting golden pools across snow windbreaks & trail
  const campLightCoords = [
    { x: -5.2,  z: 16.0, base: 3.8 },
    { x: -11.4, z: 18.6, base: 3.4 },
    { x: 4.0,   z: 19.2, base: 3.5 },
    { x: -7.8,  z: 24.4, base: 3.2 },
    { x: 6.4,   z: 11.4, base: 3.0 },
    { x: -4.4,  z: -3.2, base: 2.8 },
  ];
  campLightCoords.forEach((lc) => {
    const ptLight = new THREE.PointLight(0xff9b40, lc.base, 15, 1.6);
    ptLight.position.set(lc.x, getHeight(lc.x, lc.z) + 1.05, lc.z);
    ptLight.userData = { baseIntensity: lc.base };
    group.add(ptLight);
    campLanternLights.push(ptLight);
  });

  group.add(propsGroup);

  // ---------------------------------------------------------------------------
  // 8. ARTICULATED WIND TURBINES (9 North Baekdudaegan Ridge + 5 West Plateau)
  // ---------------------------------------------------------------------------
  const turbineSpecs = [
    // Hero Baekdudaegan north ridge line
    { x: -8.0,  z: -56.0,  sc: 1.08, yaw: -0.28, speed: 0.46, phase: 0.3 },
    { x: 12.0,  z: -74.0,  sc: 1.02, yaw: -0.32, speed: 0.51, phase: 1.8 },
    { x: -16.0, z: -98.0,  sc: 1.00, yaw: -0.25, speed: 0.43, phase: 3.1 },
    { x: 8.0,   z: -128.0, sc: 0.96, yaw: -0.30, speed: 0.49, phase: 0.9 },
    { x: -22.0, z: -164.0, sc: 0.94, yaw: -0.24, speed: 0.45, phase: 2.4 },
    { x: 4.0,   z: -206.0, sc: 0.92, yaw: -0.28, speed: 0.48, phase: 4.1 },
    // Extended north Baekdudaegan ridge turbines for wide mountain-range flight
    { x: -12.0, z: -275.0, sc: 0.94, yaw: -0.26, speed: 0.42, phase: 1.4 },
    { x: 18.0,  z: -355.0, sc: 0.92, yaw: -0.30, speed: 0.47, phase: 3.6 },
    { x: -28.0, z: -445.0, sc: 0.90, yaw: -0.24, speed: 0.44, phase: 0.8 },
    // Daegwallyeong western plateau turbines
    { x: -72.0,  z: 96.0,  sc: 0.95, yaw: -0.22, speed: 0.40, phase: 1.2 },
    { x: -102.0, z: 142.0, sc: 0.90, yaw: -0.25, speed: 0.44, phase: 2.7 },
    { x: -46.0,  z: 168.0, sc: 0.88, yaw: -0.20, speed: 0.47, phase: 0.6 },
    { x: -235.0, z: 62.0,  sc: 0.92, yaw: -0.24, speed: 0.41, phase: 2.1 },
    { x: -320.0, z: -88.0, sc: 0.90, yaw: -0.27, speed: 0.45, phase: 3.9 },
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

  // Shared tapered airfoil rotor assembly
  const rotorTemplate = new THREE.Group();
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.85, 14), turbineBodyMat);
  spinner.rotation.x = Math.PI / 2;
  spinner.position.z = 0.72;
  rotorTemplate.add(spinner);

  // Build sculpted tapered blade geometry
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
  // Orient along +Y with chord taper & aerodynamic pitch twist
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

  // Red tip cap geometry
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
  const beaconLights = [];
  const beaconGeo = new THREE.SphereGeometry(0.24, 8, 8);

  turbineSpecs.forEach((spec, idx) => {
    const groundY = getHeight(spec.x, spec.z);
    const towerH = 29.0 * spec.sc;
    const embed = 4.0;

    const tGroup = new THREE.Group();
    tGroup.position.set(spec.x, groundY - embed, spec.z);

    // Tapered white tower with subtle flange rings
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36 * spec.sc, 0.82 * spec.sc, towerH + embed, 14),
      turbineBodyMat
    );
    tower.position.y = (towerH + embed) * 0.5;
    tower.castShadow = true;
    tower.receiveShadow = true;
    tGroup.add(tower);

    // Nacelle assembly rotated toward wind direction
    const nacelleGroup = new THREE.Group();
    nacelleGroup.position.y = towerH + embed;
    nacelleGroup.rotation.y = spec.yaw;

    const nacelle = new THREE.Mesh(
      new THREE.BoxGeometry(1.32 * spec.sc, 1.32 * spec.sc, 3.25 * spec.sc),
      turbineBodyMat
    );
    nacelle.castShadow = true;
    nacelleGroup.add(nacelle);

    // Blinking red aviation beacon atop nacelle
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(0, 0.84 * spec.sc, -0.95 * spec.sc);
    beacon.scale.setScalar(spec.sc);
    nacelleGroup.add(beacon);
    beaconLights.push({ material: beaconMat, phase: idx * 0.85 });

    // Rotating 3-blade rotor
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
    stoveOrigin: new THREE.Vector3(propsOrigin.x - 0.18, propsY + 0.55, propsOrigin.z + 0.95),
  };
}
