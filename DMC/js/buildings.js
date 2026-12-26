import * as THREE from 'three';
import { WORLD } from '../data/world-data.js';
import {
  W_W,
  W_H,
  HERO_BUILDING_INDICES,
  getElev,
  parsePolygon,
  computeOBBStats,
  triangulatePoly
} from './geo-utils.js';

function createBucket() {
  return { pos: [], norm: [], uv: [] };
}

function finalizeBucket(b) {
  if (b.pos.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Push an outward-facing vertical wall quad strictly following Section 3.4 CCW invariant.
 * Given pts normalized with signedArea > 0 in XZ plane, edge a -> c has outward normal (dz, 0, -dx)/len.
 * Tri 1: (c, baseY) -> (a, baseY) -> (a, topY)
 * Tri 2: (c, baseY) -> (a, topY) -> (c, topY)
 */
function pushWallQuadCCW(bucket, ax, az, cx, cz, baseY, topY, tileW, tileH) {
  const dx = cx - ax;
  const dz = cz - az;
  const segLen = Math.hypot(dx, dz);
  if (segLen < 0.2 || topY <= baseY + 0.05) return;

  const nx = dz / segLen;
  const nz = -dx / segLen;
  const uRep = segLen / tileW;
  const vRep = (topY - baseY) / tileH;

  // Tri 1: (c, base) -> (a, base) -> (a, top)
  // Tri 2: (c, base) -> (a, top) -> (c, top)
  bucket.pos.push(
    cx, baseY, cz,  ax, baseY, az,  ax, topY, az,
    cx, baseY, cz,  ax, topY, az,   cx, topY, cz
  );
  for (let k = 0; k < 6; k++) bucket.norm.push(nx, 0, nz);
  bucket.uv.push(
    uRep, 0,  0, 0,     0, vRep,
    uRep, 0,  0, vRep,  uRep, vRep
  );
}

/**
 * Push a simple axis-aligned box (used for rooftop penthouses & parapet caps) with outward CCW normals.
 */
function pushBox(bucket, cx, y0, cz, w, h, d, tile = 8.0) {
  const x0 = cx - w * 0.5;
  const x1 = cx + w * 0.5;
  const z0 = cz - d * 0.5;
  const z1 = cz + d * 0.5;
  const y1 = y0 + h;

  const quad = (p0, p1, p2, p3, n, uw, vh) => {
    bucket.pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    for (let k = 0; k < 6; k++) bucket.norm.push(...n);
    bucket.uv.push(0, 0, uw, 0, uw, vh, 0, 0, uw, vh, 0, vh);
  };

  const uW = w / tile;
  const uD = d / tile;
  const vH = h / tile;

  quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], uW, vH);  // +Z
  quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], uW, vH); // -Z
  quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], uD, vH);  // +X
  quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], uD, vH); // -X
  quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], uW, uD);  // +Y
}

/**
 * Push a low-poly cooling tower cylinder on large rooftops.
 */
function pushCylinder(bucket, cx, y0, cz, r, h, segs = 10) {
  const y1 = y0 + h;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const x0 = cx + c0 * r, z0 = cz + s0 * r;
    const x1 = cx + c1 * r, z1 = cz + s1 * r;

    // Outward side quad (CCW when viewed from outside)
    bucket.pos.push(
      x1, y0, z1,  x0, y0, z0,  x0, y1, z0,
      x1, y0, z1,  x0, y1, z0,  x1, y1, z1
    );
    bucket.norm.push(
      c1, 0, s1,  c0, 0, s0,  c0, 0, s0,
      c1, 0, s1,  c0, 0, s0,  c1, 0, s1
    );
    bucket.uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);

    // Top cap (+Y)
    bucket.pos.push(cx, y1, cz, x1, y1, z1, x0, y1, z0);
    bucket.norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    bucket.uv.push(0.5, 0.5, 0.5 + c1 * 0.5, 0.5 + s1 * 0.5, 0.5 + c0 * 0.5, 0.5 + s0 * 0.5);
  }
}

/**
 * Push perimeter parapet wall + top cap around roof polygon.
 */
function pushParapet(parapetBucket, pts, roofY, height = 0.85, thickness = 0.45) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const c = pts[(i + 1) % n];
    const dx = c[0] - a[0];
    const dz = c[1] - a[1];
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.6) continue;

    // Outward normal (nx, nz), inward is (-nx, -nz)
    const nx = dz / segLen;
    const nz = -dx / segLen;
    const ix = -nx * thickness;
    const iz = -nz * thickness;

    const topY = roofY + height;
    const aInX = a[0] + ix;
    const aInZ = a[1] + iz;
    const cInX = c[0] + ix;
    const cInZ = c[1] + iz;

    // Outer face (CCW)
    pushWallQuadCCW(parapetBucket, a[0], a[1], c[0], c[1], roofY, topY, 10, 4);

    // Inner face (reversed a/c -> faces inward)
    pushWallQuadCCW(parapetBucket, cInX, cInZ, aInX, aInZ, roofY, topY, 10, 4);

    // Top cap (+Y normal): a -> aIn -> cIn -> c
    // Vector (c - a) = (dx,0,dz), (aIn - a) = (-nx,0,-nz)*t
    // (aIn - a) x (c - a) = (-dz, 0, dx) x (dx, 0, dz) = (0, dx^2 + dz^2, 0) = +Y!
    parapetBucket.pos.push(
      a[0], topY, a[1],  aInX, topY, aInZ,  cInX, topY, cInZ,
      a[0], topY, a[1],  cInX, topY, cInZ,  c[0], topY, c[1]
    );
    for (let k = 0; k < 6; k++) parapetBucket.norm.push(0, 1, 0);
    const u = segLen / 8;
    parapetBucket.uv.push(0, 0, 0, 0.2, u, 0.2, 0, 0, u, 0.2, u, 0);
  }
}

export function buildGeneralBuildings(textures, satTex, profile = { isMobile: false }) {
  const group = new THREE.Group();
  group.name = 'GeneralBuildings';

  const slotBuckets = Array.from({ length: 8 }, createBucket);
  const groundBucket = createBucket();
  const roofBucket = createBucket();
  const parapetBucket = createBucket();

  const parapetMinH = 11.0;
  let builtCount = 0;

  for (let idx = 0; idx < WORLD.buildings.length; idx++) {
    if (HERO_BUILDING_INDICES.has(idx)) continue;

    const raw = WORLD.buildings[idx];
    let slot = raw[0];
    let h = raw[1];
    const poly = parsePolygon(raw[2]);
    if (!poly) continue;

    // Fast bbox pre-filter so computeOBBStats only runs on <0.5% candidate long polygons
    const spanX = poly.maxX - poly.minX;
    const spanZ = poly.maxZ - poly.minZ;
    if (Math.max(spanX, spanZ) > 125) {
      const obb = computeOBBStats(poly.pts);
      if (obb.longSide > 130 && poly.area / Math.max(1, obb.obbArea) > 0.65 && obb.aspect > 4.5) {
        h = Math.min(h, 11.0);
        slot = 7;
      }
    }

    const safeSlot = Math.max(0, Math.min(7, slot | 0));
    const groundY = getElev(poly.cx, poly.cz);
    const baseY = groundY - 3.5;
    const topY = groundY + h;

    const hasGroundTier = h >= 8.5 && safeSlot !== 7;
    const splitY = hasGroundTier ? groundY + Math.min(4.2, h * 0.38) : baseY;

    const pts = poly.pts;
    const wallBucket = slotBuckets[safeSlot];

    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const c = pts[(i + 1) % pts.length];
      if (hasGroundTier) {
        pushWallQuadCCW(groundBucket, a[0], a[1], c[0], c[1], baseY, splitY, 16.0, 4.5);
        pushWallQuadCCW(wallBucket, a[0], a[1], c[0], c[1], splitY, topY, 16.0, 14.0);
      } else {
        pushWallQuadCCW(wallBucket, a[0], a[1], c[0], c[1], baseY, topY, 16.0, 14.0);
      }
    }

    // Rooftop triangulation (+Y normal: p0 -> p2 -> p1) with crisp world-meter concrete slab UVs
    const tris = triangulatePoly(pts);
    for (let i = 0; i < tris.length; i += 3) {
      const p0 = pts[tris[i]];
      const p1 = pts[tris[i + 1]];
      const p2 = pts[tris[i + 2]];

      roofBucket.pos.push(
        p0[0], topY, p0[1],
        p2[0], topY, p2[1],
        p1[0], topY, p1[1]
      );
      roofBucket.norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      roofBucket.uv.push(
        p0[0] / 14.0, p0[1] / 14.0,
        p2[0] / 14.0, p2[1] / 14.0,
        p1[0] / 14.0, p1[1] / 14.0
      );
    }

    // Perimeter parapet rim on mid/high-rise buildings (and crisp taller crown parapet on DMC towers)
    if (h >= parapetMinH) {
      pushParapet(parapetBucket, pts, topY, h >= 30 ? 1.35 : h >= 20 ? 0.95 : 0.65, h >= 30 ? 0.55 : 0.45);
    }

    // Mechanical penthouse, crown screen & cooling towers on larger buildings (desktop + mobile)
    if (poly.area >= 260 && h >= 13.0) {
      const phW = Math.min(15, Math.max(4.5, spanX * 0.28));
      const phD = Math.min(13, Math.max(4.0, spanZ * 0.25));
      const phH = Math.min(4.8, 2.5 + h * 0.032);
      pushBox(parapetBucket, poly.cx, topY, poly.cz, phW, phH, phD, 6.0);

      if (poly.area >= 480) {
        const off = Math.min(phW * 0.65, 6.5);
        pushCylinder(parapetBucket, poly.cx + off, topY, poly.cz, 1.5, 2.5, 8);
      }
      if (h >= 30.0 && poly.area >= 380) {
        // Subtle secondary penthouse mast/elevator core box for realistic Sangam tower silhouette
        pushBox(parapetBucket, poly.cx - phW * 0.22, topY + phH, poly.cz, phW * 0.42, 1.8, phD * 0.42, 5.0);
      }
    }

    builtCount++;
  }

  const emissiveMaterials = [];

  for (let slot = 0; slot < 8; slot++) {
    const geom = finalizeBucket(slotBuckets[slot]);
    if (!geom) continue;
    const tset = textures.facades[slot];
    const mat = new THREE.MeshStandardMaterial({
      map: tset.map,
      roughnessMap: tset.roughnessMap,
      bumpMap: tset.bumpMap || null,
      bumpScale: tset.bumpMap ? 0.08 : 0,
      emissive: new THREE.Color(0xfff1d6),
      emissiveMap: tset.emissiveMap,
      emissiveIntensity: 0.0,
      metalness: tset.metalness,
      roughness: 1.0,
      envMapIntensity: tset.envBoost || 1.2,
      side: THREE.FrontSide
    });
    const mesh = new THREE.Mesh(geom, mat);
    // Low-rise residential sheds (slot 5) don't need expensive shadow map casting on mobile
    mesh.castShadow = !profile.isMobile || slot !== 5;
    mesh.receiveShadow = true;
    group.add(mesh);
    emissiveMaterials.push(mat);
  }

  const gGeom = finalizeBucket(groundBucket);
  if (gGeom) {
    const gMat = new THREE.MeshStandardMaterial({
      map: textures.groundFloor.map,
      roughnessMap: textures.groundFloor.roughnessMap,
      emissive: new THREE.Color(0xffdfa6),
      emissiveMap: textures.groundFloor.emissiveMap,
      emissiveIntensity: 0.0,
      metalness: 0.22,
      roughness: 1.0,
      envMapIntensity: 1.25,
      side: THREE.FrontSide
    });
    const gMesh = new THREE.Mesh(gGeom, gMat);
    gMesh.castShadow = !profile.isMobile;
    gMesh.receiveShadow = true;
    group.add(gMesh);
    emissiveMaterials.push(gMat);
  }

  const rGeom = finalizeBucket(roofBucket);
  if (rGeom) {
    const roofMat = new THREE.MeshStandardMaterial({
      map: textures.rooftop,
      roughness: 0.82,
      metalness: 0.08,
      color: 0xdce4ee,
      side: THREE.FrontSide
    });
    const rMesh = new THREE.Mesh(rGeom, roofMat);
    rMesh.receiveShadow = true;
    group.add(rMesh);
  }

  const pGeom = finalizeBucket(parapetBucket);
  if (pGeom) {
    const pMat = new THREE.MeshStandardMaterial({
      map: textures.rooftop,
      color: 0xd8e0ea,
      roughness: 0.76,
      metalness: 0.14,
      envMapIntensity: 0.95,
      side: THREE.FrontSide
    });
    const pMesh = new THREE.Mesh(pGeom, pMat);
    pMesh.castShadow = false; // Parapets sit on rooftops and don't need shadow map overhead
    pMesh.receiveShadow = true;
    group.add(pMesh);
  }

  return {
    group,
    emissiveMaterials,
    builtCount,
    setSatelliteTexture() {
      // Rooftops now use crisp world-tiled concrete slab textures instead of blurry satellite pixels
    }
  };
}
