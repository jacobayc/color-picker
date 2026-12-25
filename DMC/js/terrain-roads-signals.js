/**
 * Sangam DMC Terrain + Pixel-Accurate Korean Roads + Authentic Road Markings
 * + 11 Working Korean 4-Lens Horizontal Traffic Signal Gantries + Railway + Bulgwangcheon Stream.
 */
import * as THREE from 'three';
import { W_W, W_H, DEM_W, DEM_H, DEM, getElev, distToSegmentSq } from './geo-utils.js';
import { SANGAM_NODES, SANGAM_EDGES, SANGAM_RAIL, SANGAM_STREAM } from '../data/sangam-roads.js';

const ROAD_OFFSET_Y = 0.28;
const JUNCTION_OFFSET_Y = 0.31;
const MARKING_OFFSET_Y = 0.34;
const SIGNAL_CYCLE = 36.0;

// Deterministic fast noise for asphalt aggregate
function hash2(x, y) {
  let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Generates crisp 512x512 POT Korean road asphalt texture with:
 *  - Fine dark asphalt aggregate grain + subtle tire tracks per lane
 *  - Double yellow solid centerline
 *  - White dashed lane dividers (matching exact lane count: 4 or 6)
 *  - Optional Seoul blue bus-only lane line on outer lanes
 *  - Solid white shoulder edge lines
 */
function createKoreanRoadTexture(lanes, busLane, maxAniso) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');

  // 1. Rich dark asphalt aggregate base using fast ImageData
  const imgData = ctx.createImageData(S, S);
  const d = imgData.data;
  const halfLanes = lanes / 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n1 = hash2(x, y);
      const n2 = hash2(x >> 2, y >> 2);
      // Subtle darker tire-track wear along lane centers
      const u = x / S;
      const lanePos = Math.abs((u * lanes) % 1 - 0.5) * 2; // 0 at lane center, 1 at line
      const tireWear = (Math.exp(-((lanePos - 0.36) ** 2) * 22)) * 9;
      const base = 44 + (n1 - 0.5) * 16 + (n2 - 0.5) * 10 - tireWear;
      const idx = (y * S + x) * 4;
      d[idx] = Math.max(22, Math.min(82, base));
      d[idx + 1] = Math.max(24, Math.min(85, base + 2));
      d[idx + 2] = Math.max(28, Math.min(92, base + 6));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // 2. Solid white outer edge lines (u = 0.03 & u = 0.97)
  ctx.fillStyle = '#e5e9ef';
  ctx.fillRect(Math.round(S * 0.022), 0, 6, S);
  ctx.fillRect(Math.round(S * 0.978) - 6, 0, 6, S);

  // 3. Double yellow solid centerline (Korean arterial standard!)
  ctx.fillStyle = '#f5be18';
  ctx.fillRect(S / 2 - 7, 0, 5, S);
  ctx.fillRect(S / 2 + 2, 0, 5, S);

  // 4. Lane dividers per direction
  const usableHalf = S * 0.455;
  const laneW = usableHalf / halfLanes;
  for (let side of [-1, 1]) {
    for (let l = 1; l < halfLanes; l++) {
      const lx = Math.round(S / 2 + side * (l * laneW + 8));
      const isBusDivider = busLane && l === halfLanes - 1;
      if (isBusDivider) {
        // Seoul Blue Bus-Only Lane solid line!
        ctx.fillStyle = '#2480eb';
        ctx.fillRect(lx - 4, 0, 8, S);
      } else {
        // Crisp white dashed lane dividers (2 dashes per 16m tile -> 3m dash, 5m gap)
        ctx.fillStyle = '#eef2f6';
        ctx.fillRect(lx - 3, 28, 6, 108);
        ctx.fillRect(lx - 3, 284, 6, 108);
      }
    }
  }

  // Subtle bus-lane blue chevron/tint strip on outermost lane if busLane
  if (busLane) {
    ctx.fillStyle = 'rgba(30, 122, 232, 0.14)';
    ctx.fillRect(Math.round(S * 0.032), 0, Math.round(laneW - 8), S);
    ctx.fillRect(Math.round(S * 0.968 - laneW + 8), 0, Math.round(laneW - 8), S);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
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
      const v = 42 + (hash2(x, y) - 0.5) * 14 + (hash2(x >> 2, y >> 2) - 0.5) * 9;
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
  ctx.fillStyle = '#aeb3ba';
  ctx.fillRect(0, 0, S, S);
  // Crisp Korean interlocking paver grid
  ctx.strokeStyle = 'rgba(72, 78, 88, 0.42)';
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
  // Granite curb edge highlight on left (road side) + subtle tactile strip
  ctx.fillStyle = '#d3d7dd';
  ctx.fillRect(0, 0, 18, S);
  ctx.fillStyle = '#e5b822'; // yellow Korean tactile braille paving strip near curb
  ctx.fillRect(36, 0, 12, S);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Generates crisp Korean Approach Pavement Decal:
 *  - Thick white stop line
 *  - Zebra crosswalk bars
 *  - Lane direction arrows (Left-turn, Straight, Straight+Right)
 *  - Speed limit pavement text ('50' or '60')
 */
function createApproachMarkingTexture(lanes, speedLimit, maxAniso) {
  const W = 512;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // v=0 (top of canvas) = intersection side; v=H (bottom) = upstream approaching traffic
  // 1. Zebra Crosswalk (y: 12..108, spanning full road width)
  ctx.fillStyle = 'rgba(242, 245, 250, 0.94)';
  const stripeCount = lanes >= 6 ? 11 : 8;
  const marginX = 18;
  const usableW = W - marginX * 2;
  const stepX = usableW / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillRect(marginX + i * stepX + stepX * 0.18, 12, stepX * 0.62, 92);
  }

  // 2. White Stop Line on the RIGHT-HAND incoming half only (right half of canvas x: W/2+10..W-16)
  ctx.fillStyle = 'rgba(248, 250, 252, 0.96)';
  ctx.fillRect(W * 0.5 + 10, 138, W * 0.5 - 26, 20);

  // 3. Lane Direction Arrows on incoming right half (facing UP toward y=0 intersection)
  const halfLanes = Math.max(2, Math.floor(lanes / 2));
  const rx0 = W * 0.5 + 14;
  const rxW = W * 0.5 - 28;
  const lw = rxW / halfLanes;

  ctx.fillStyle = 'rgba(240, 244, 248, 0.92)';
  ctx.strokeStyle = 'rgba(240, 244, 248, 0.92)';
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';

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

  for (let l = 0; l < halfLanes; l++) {
    const cx = rx0 + (l + 0.5) * lw;
    if (l === 0) drawLeftArrow(cx, 198);
    else if (l === halfLanes - 1) drawStraightRightArrow(cx, 198);
    else drawStraightArrow(cx, 198);
  }

  // 4. Korean Speed Limit Pavement Stencil ('50' or '60') behind arrows
  ctx.save();
  ctx.fillStyle = 'rgba(242, 245, 250, 0.88)';
  ctx.font = '900 72px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const spCenterX = rx0 + (halfLanes >= 3 ? 1.5 : 0.5) * lw;
  ctx.translate(spCenterX, 420);
  ctx.scale(0.85, 1.45); // elongated Korean pavement typography
  ctx.fillText(String(speedLimit || 50), 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crisp overhead Korean green highway/street directional sign texture!
 */
function createKoreanStreetSignTexture(roadName, nextLabel) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  // Korean urban arterial sign: deep Seoul green (#006b4f) with crisp white border
  ctx.fillStyle = '#065f46';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 7;
  ctx.strokeRect(7, 7, 498, 114);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(roadName, 256, 52);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 22px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.fillText(nextLabel || '상암 DMC · 마포구', 256, 95);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates glowing left-turn green arrow lens texture for Korean 4-lens traffic signal!
 */
function createLeftArrowLensTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#06261a';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#22ff88';
  // Left-pointing arrow inside green lens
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
 * Builds a terrain-conforming flat ribbon mesh between (ax, az) and (bx, bz).
 */
function buildRoadStripGeo(ax, az, bx, bz, width, yOffset, uTileLen = 16, padStart = 0, padEnd = 0) {
  const dx = bx - ax;
  const dz = bz - az;
  const totalLen = Math.hypot(dx, dz);
  const startT = Math.min(0.45, padStart / Math.max(1, totalLen));
  const endT = Math.max(0.55, 1 - padEnd / Math.max(1, totalLen));
  const sx = ax + dx * startT;
  const sz = az + dz * startT;
  const ex = ax + dx * endT;
  const ez = az + dz * endT;
  const segLen = Math.hypot(ex - sx, ez - sz);
  if (segLen < 1.0) return null;

  const ux = dx / totalLen;
  const uz = dz / totalLen;
  // Right vector in (+X east, +Y up, +Z south): (-uz, ux)
  const rx = -uz;
  const rz = ux;
  const halfW = width * 0.5;
  const steps = Math.max(2, Math.ceil(segLen / 10));

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = sx + (ex - sx) * t;
    const cz = sz + (ez - sz) * t;
    const lx = cx - rx * halfW;
    const lz = cz - rz * halfW;
    const rpx = cx + rx * halfW;
    const rpz = cz + rz * halfW;
    // Use centerline elevation + slight edge blend so road stays flat across width!
    const yC = getElev(cx, cz) + yOffset;
    const yL = yC * 0.72 + (getElev(lx, lz) + yOffset) * 0.28;
    const yR = yC * 0.72 + (getElev(rpx, rpz) + yOffset) * 0.28;

    positions.push(lx, yL, lz, rpx, yR, rpz);
    normals.push(0, 1, 0, 0, 1, 0);
    const vCoord = (t * segLen) / uTileLen;
    uvs.push(0, vCoord, 1, vCoord);

    if (i < steps) {
      const base = i * 2;
      // FrontSide (+Y normal): check winding in (+X, +Z)
      // L(i) -> R(i) -> L(i+1) has cross((rx,0,rz), (ux,0,uz)) = (0, rz*ux - rx*uz, 0) = (0, ux^2+uz^2, 0) = +Y!
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds raised sidewalk + granite curb strip along one side of a road edge.
 */
function buildSidewalkStripGeo(ax, az, bx, bz, roadWidth, swWidth, sideSign, padStart, padEnd) {
  const dx = bx - ax;
  const dz = bz - az;
  const totalLen = Math.hypot(dx, dz);
  const startT = Math.min(0.45, padStart / Math.max(1, totalLen));
  const endT = Math.max(0.55, 1 - padEnd / Math.max(1, totalLen));
  const sx = ax + dx * startT;
  const sz = az + dz * startT;
  const ex = ax + dx * endT;
  const ez = az + dz * endT;
  const segLen = Math.hypot(ex - sx, ez - sz);
  if (segLen < 2.0) return null;

  const ux = dx / totalLen;
  const uz = dz / totalLen;
  const rx = -uz * sideSign;
  const rz = ux * sideSign;
  const innerOff = roadWidth * 0.5 + 0.05;
  const outerOff = innerOff + swWidth;
  const steps = Math.max(2, Math.ceil(segLen / 12));

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = sx + (ex - sx) * t;
    const cz = sz + (ez - sz) * t;
    const ix = cx + rx * innerOff;
    const iz = cz + rz * innerOff;
    const ox = cx + rx * outerOff;
    const oz = cz + rz * outerOff;
    const yBase = getElev(cx, cz) + ROAD_OFFSET_Y;
    const yTop = yBase + 0.18;
    const vCoord = (t * segLen) / 6.0;

    // 3 vertices per cross-section: curb bottom, curb top (inner), sidewalk outer
    positions.push(
      ix, yBase - 0.12, iz,
      ix, yTop, iz,
      ox, yTop, oz
    );
    normals.push(
      -rx, 0.2, -rz,
      0, 1, 0,
      0, 1, 0
    );
    uvs.push(
      0, vCoord,
      0.06, vCoord,
      1, vCoord
    );

    if (i < steps) {
      const b0 = i * 3;
      const b1 = (i + 1) * 3;
      if (sideSign > 0) {
        // Curb vertical face + top surface
        indices.push(b0, b0 + 1, b1, b0 + 1, b1 + 1, b1);
        indices.push(b0 + 1, b0 + 2, b1 + 1, b0 + 2, b1 + 2, b1 + 1);
      } else {
        indices.push(b0, b1, b0 + 1, b0 + 1, b1, b1 + 1);
        indices.push(b0 + 1, b1 + 1, b0 + 2, b0 + 2, b1 + 1, b1 + 2);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds a terrain-conforming flat rectangular decal oriented along (ux, uz).
 */
function buildAlignedDecalGeo(cx, cz, ux, uz, width, length, yOffset) {
  const rx = -uz;
  const rz = ux;
  const hw = width * 0.5;
  const hl = length * 0.5;
  // Local corners: front (+u, intersection side, v=0) & back (-u, upstream, v=1)
  // Left = -r (u=0), Right = +r (u=1)
  const pts = [
    [cx - rx * hw + ux * hl, cz - rz * hw + uz * hl, 0, 0], // front-left
    [cx + rx * hw + ux * hl, cz + rz * hw + uz * hl, 1, 0], // front-right
    [cx - rx * hw - ux * hl, cz - rz * hw - uz * hl, 0, 1], // back-left
    [cx + rx * hw - ux * hl, cz + rz * hw - uz * hl, 1, 1], // back-right
  ];
  const yCenter = getElev(cx, cz) + yOffset;
  const positions = [];
  const normals = [];
  const uvs = [];
  for (const [px, pz, u, v] of pts) {
    const py = yCenter * 0.7 + (getElev(px, pz) + yOffset) * 0.3;
    positions.push(px, py, pz);
    normals.push(0, 1, 0);
    uvs.push(u, v);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  // FrontSide (+Y normal): BL(2) -> BR(3) -> FL(0), BR(3) -> FR(1) -> FL(0)
  geo.setIndex([2, 3, 0, 3, 1, 0]);
  return geo;
}

export function buildTerrainRoadsAndSignals(scene, renderer, { isMobile = false, onSatelliteLoaded } = {}) {
  const maxAniso = Math.min(isMobile ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // =========================================================================
  // 1. DEM Terrain + Non-Blocking High-Res Satellite Base
  // =========================================================================
  const terrainGeo = new THREE.PlaneGeometry(W_W, W_H, DEM_W - 1, DEM_H - 1);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;
  const tUv = terrainGeo.attributes.uv;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    tPos.setY(i, getElev(x, z));
    // Matches satTex.flipY = false invariant: u = x/W_W + 0.5, v = z/W_H + 0.5
    tUv.setXY(i, x / W_W + 0.5, z / W_H + 0.5);
  }
  terrainGeo.computeVertexNormals();

  // Instant solid urban-ground placeholder so first paint takes <10ms
  const phData = new Uint8Array([92, 98, 92, 255, 86, 94, 88, 255, 88, 96, 86, 255, 92, 98, 92, 255]);
  const phTex = new THREE.DataTexture(phData, 2, 2);
  phTex.colorSpace = THREE.SRGBColorSpace;
  phTex.needsUpdate = true;

  const terrainMat = new THREE.MeshStandardMaterial({
    map: phTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);

  // Non-blocking satellite.jpg swap (always allocate fresh THREE.Texture!)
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
  // 2. Korean Road Materials & Precomputed Adjacency
  // =========================================================================
  const roadTex6Bus = createKoreanRoadTexture(6, true, maxAniso);
  const roadTex6 = createKoreanRoadTexture(6, false, maxAniso);
  const roadTex4 = createKoreanRoadTexture(4, false, maxAniso);
  const plainAsphaltTex = createPlainAsphaltTexture(maxAniso);
  plainAsphaltTex.repeat.set(3, 3);
  const sidewalkTex = createSidewalkTexture(maxAniso);

  const makeRoadMat = (tex) =>
    new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.78,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

  const matRoad6Bus = makeRoadMat(roadTex6Bus);
  const matRoad6 = makeRoadMat(roadTex6);
  const matRoad4 = makeRoadMat(roadTex4);
  const matJunction = new THREE.MeshStandardMaterial({
    map: plainAsphaltTex,
    roughness: 0.80,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const matSidewalk = new THREE.MeshStandardMaterial({
    map: sidewalkTex,
    roughness: 0.86,
    metalness: 0.02,
  });

  // Compute node adjacency & max incident road width
  const nodeAdj = {};
  for (const id of Object.keys(SANGAM_NODES)) nodeAdj[id] = [];
  for (const edge of SANGAM_EDGES) {
    nodeAdj[edge.from].push({ to: edge.to, edge });
    nodeAdj[edge.to].push({ to: edge.from, edge });
  }

  const nodePadRadius = {};
  for (const [id, n] of Object.entries(SANGAM_NODES)) {
    const inc = nodeAdj[id];
    const maxW = inc.reduce((m, it) => Math.max(m, it.edge.width), 14);
    nodePadRadius[id] = inc.length >= 3 ? maxW * 0.62 + 3.2 : maxW * 0.5 + 1.2;
  }

  // =========================================================================
  // 3. Build All 40 Pixel-Accurate Sangam DMC Road Segments + Sidewalks
  // =========================================================================
  const roadsGroup = new THREE.Group();
  worldGroup.add(roadsGroup);

  const lampPositions = [];
  const edgeMeta = [];

  for (const edge of SANGAM_EDGES) {
    const a = SANGAM_NODES[edge.from];
    const b = SANGAM_NODES[edge.to];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const ux = dx / len;
    const uz = dz / len;
    const padA = nodeAdj[edge.from].length >= 3 ? nodePadRadius[edge.from] * 0.78 : 0;
    const padB = nodeAdj[edge.to].length >= 3 ? nodePadRadius[edge.to] * 0.78 : 0;

    const roadMat = edge.lanes >= 6 ? (edge.busLane ? matRoad6Bus : matRoad6) : matRoad4;
    const stripGeo = buildRoadStripGeo(a.x, a.z, b.x, b.z, edge.width, ROAD_OFFSET_Y, 16, padA * 0.45, padB * 0.45);
    if (stripGeo) {
      const m = new THREE.Mesh(stripGeo, roadMat);
      m.receiveShadow = true;
      roadsGroup.add(m);
    }

    // Sidewalks + granite curbs on both sides (skip short connectors < 32m)
    if (len > 36) {
      const swW = edge.lanes >= 6 ? 3.5 : 2.6;
      for (const side of [-1, 1]) {
        const swGeo = buildSidewalkStripGeo(a.x, a.z, b.x, b.z, edge.width, swW, side, padA + 2, padB + 2);
        if (swGeo) {
          const swMesh = new THREE.Mesh(swGeo, matSidewalk);
          swMesh.receiveShadow = true;
          roadsGroup.add(swMesh);
        }
      }
    }

    // Streetlamp placements every ~48m on major avenues (fewer on mobile)
    const lampStep = isMobile ? 75 : 46;
    if (len > 55 && edge.lanes >= 4) {
      const rx = -uz;
      const rz = ux;
      const lampOff = edge.width * 0.5 + 1.1;
      for (let d = padA + 18; d < len - padB - 18; d += lampStep) {
        const lx = a.x + ux * d;
        const lz = a.z + uz * d;
        lampPositions.push({
          x: lx + rx * lampOff,
          z: lz + rz * lampOff,
          yaw: Math.atan2(-rx, -rz),
        });
        if (!isMobile && edge.lanes >= 6) {
          lampPositions.push({
            x: lx - rx * lampOff,
            z: lz - rz * lampOff,
            yaw: Math.atan2(rx, rz),
          });
        }
      }
    }

    edgeMeta.push({ edge, a, b, len, ux, uz });
  }

  // =========================================================================
  // 4. Intersection Junction Pads + Korean Crosswalks + Arrows + 4-Lens Traffic Signals!
  // =========================================================================
  const approachTexCache = new Map();
  const getApproachMat = (lanes, speed) => {
    const key = `${lanes}_${speed}`;
    if (approachTexCache.has(key)) return approachTexCache.get(key);
    const tex = createApproachMarkingTexture(lanes, speed, maxAniso);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      roughness: 0.72,
      metalness: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    approachTexCache.set(key, mat);
    return mat;
  };

  // Shared traffic gantry geometries & materials
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.65, roughness: 0.35 });
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.25, roughness: 0.72 });
  const leftArrowTex = createLeftArrowLensTexture();

  // Soft additive glow sprite for lit traffic signal lenses (visible from 120m+ day & night!)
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

  // Store active signal controllers per intersection node
  const signalNodes = [];
  const signalNodeMap = new Map();
  let sigIdx = 0;

  for (const [nodeId, node] of Object.entries(SANGAM_NODES)) {
    const inc = nodeAdj[nodeId];
    if (inc.length < 2) continue;

    // Smooth dark asphalt junction disc (conforms cleanly to ground height)
    const padR = nodePadRadius[nodeId];
    const discGeo = new THREE.CircleGeometry(padR, 20);
    discGeo.rotateX(-Math.PI / 2);
    const dPos = discGeo.attributes.position;
    const baseY = getElev(node.x, node.z) + JUNCTION_OFFSET_Y;
    for (let i = 0; i < dPos.count; i++) {
      const px = node.x + dPos.getX(i);
      const pz = node.z + dPos.getZ(i);
      dPos.setY(i, baseY * 0.72 + (getElev(px, pz) + JUNCTION_OFFSET_Y) * 0.28);
    }
    discGeo.computeVertexNormals();
    const discMesh = new THREE.Mesh(discGeo, matJunction);
    discMesh.position.set(node.x, 0, node.z);
    discMesh.receiveShadow = true;
    roadsGroup.add(discMesh);

    if (!node.signal) continue;

    // High-contrast self-lit LED materials so traffic lights pop clearly in bright daylight AND night!
    const makeLensMats = () => ({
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
    });

    const axisMats = {
      nwse: makeLensMats(),
      swne: makeLensMats(),
    };

    const approaches = [];

    // Place crosswalk + stop line + arrows + speed text + 4-lens gantry on every incoming arm!
    for (const { to, edge } of inc) {
      const other = SANGAM_NODES[to];
      const dx = node.x - other.x;
      const dz = node.z - other.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 24) continue;
      const ux = dx / segLen;
      const uz = dz / segLen;
      const rx = -uz;
      const rz = ux;
      const axis = edge.axis || 'nwse';
      const mats = axisMats[axis];

      // Approach pavement markings decal placed cleanly OUTSIDE junction disc so entire Zebra Crosswalk is 100% uncovered!
      const decalLen = 20.0;
      const decalStartDist = padR + decalLen * 0.5 - 0.8;
      const dcx = node.x - ux * decalStartDist;
      const dcz = node.z - uz * decalStartDist;
      const decalGeo = buildAlignedDecalGeo(dcx, dcz, ux, uz, edge.width - 0.5, decalLen, MARKING_OFFSET_Y + 0.03);
      const decalMesh = new THREE.Mesh(decalGeo, getApproachMat(edge.lanes, edge.speed));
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

      // Korean 4-Lens Horizontal Cantilevered Traffic Light Gantry on FAR-RIGHT corner facing oncoming drivers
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

      const armLen = Math.min(8.6, edge.width * 0.48 + 2.0);
      const arm = new THREE.Mesh(armGeo, poleMat);
      arm.scale.x = armLen / 7.6;
      arm.position.set(-armLen * 0.5, 6.25, 0);
      gantry.add(arm);

      // Bold 4-Lens Korean Signal Housing (Red | Yellow | Left-Arrow | Green)
      const boxX = -armLen * 0.64;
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

      // Korean Green Overhead Street Name Sign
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
        const signMesh = new THREE.Mesh(signGeo, signMat);
        signMesh.position.set(-armLen * 0.24, 6.85, 0.18);
        gantry.add(signMesh);
      }

      // Pedestrian signal box on pole at 2.9m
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
      // Stagger phase slightly along avenues for realistic Seoul green-wave progression!
      phaseOffset: (sigIdx * 4.5) % SIGNAL_CYCLE,
      axisMats,
      approaches,
      state: { nwse: 'green', swne: 'red', nwseRem: 13, swneRem: 18 },
    };
    signalNodes.push(sigObj);
    signalNodeMap.set(nodeId, sigObj);
    sigIdx++;
  }

  // =========================================================================
  // 5. Instanced Seoul Streetlamps (glowing warm LED at sunset/night)
  // =========================================================================
  const lampCount = lampPositions.length;
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xffd58a,
    emissiveIntensity: 0.15,
    roughness: 0.3,
  });
  if (lampCount > 0) {
    const lPoleGeo = new THREE.CylinderGeometry(0.08, 0.11, 7.6, 6);
    const lArmGeo = new THREE.BoxGeometry(0.12, 0.1, 1.8);
    const lHeadGeo = new THREE.BoxGeometry(0.32, 0.12, 0.68);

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

  // =========================================================================
  // 6. Gyeongui-Jungang / AREX Railway Corridor & Bulgwangcheon Stream
  // =========================================================================
  const buildPolylineCorridor = (pts, width, mat, yOff, tileLen = 18) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const geo = buildRoadStripGeo(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], width, yOff, tileLen, 0, 0);
      if (geo) {
        const m = new THREE.Mesh(geo, mat);
        m.receiveShadow = true;
        roadsGroup.add(m);
      }
    }
  };

  // Crisp railway gravel + twin steel rails texture
  const railCanvas = document.createElement('canvas');
  railCanvas.width = 256;
  railCanvas.height = 256;
  const rCtx = railCanvas.getContext('2d');
  rCtx.fillStyle = '#5c5852';
  rCtx.fillRect(0, 0, 256, 256);
  // Ballast & sleepers
  for (let y = 0; y < 256; y += 16) {
    rCtx.fillStyle = '#3f3a34';
    rCtx.fillRect(14, y, 228, 6);
  }
  // 4 pairs of gleaming steel rails (AREX + Gyeongui-Jungang)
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
  buildPolylineCorridor(
    SANGAM_RAIL.pts,
    SANGAM_RAIL.width,
    new THREE.MeshStandardMaterial({ map: railTex, roughness: 0.88, metalness: 0.22 }),
    0.22,
    12
  );

  // Bulgwangcheon Stream reflective water surface
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x1d6a8c,
    roughness: 0.16,
    metalness: 0.55,
    envMapIntensity: 1.4,
  });
  buildPolylineCorridor(SANGAM_STREAM.pts, SANGAM_STREAM.width, waterMat, 0.18, 20);

  // =========================================================================
  // 7. Live Traffic Signal Phase Simulation & Player Red-Light Violation Detector
  // =========================================================================
  let simTime = 3.0; // start with nwse GREEN for immediate driving flow on 성암로!
  const prevDistToSig = new Map();
  let lastViolationAt = 0;

  function computeAxisStates(tCycle) {
    // 0..13: nwse GREEN | 13..15.5: nwse YELLOW | 15.5..17.5: nwse LEFT | 17.5..18.5: ALL RED
    // 18.5..31.5: swne GREEN | 31.5..34: swne YELLOW | 34..35.5: swne LEFT | 35.5..36: ALL RED
    if (tCycle < 13.0) return { nwse: 'green', swne: 'red', nwseRem: 13.0 - tCycle, swneRem: 18.5 - tCycle };
    if (tCycle < 15.5) return { nwse: 'yellow', swne: 'red', nwseRem: 15.5 - tCycle, swneRem: 18.5 - tCycle };
    if (tCycle < 17.5) return { nwse: 'left', swne: 'red', nwseRem: 17.5 - tCycle, swneRem: 18.5 - tCycle };
    if (tCycle < 18.5) return { nwse: 'red', swne: 'red', nwseRem: 36.0 - tCycle, swneRem: 18.5 - tCycle };
    if (tCycle < 31.5) return { nwse: 'red', swne: 'green', nwseRem: 36.0 - tCycle, swneRem: 31.5 - tCycle };
    if (tCycle < 34.0) return { nwse: 'red', swne: 'yellow', nwseRem: 36.0 - tCycle, swneRem: 34.0 - tCycle };
    if (tCycle < 35.5) return { nwse: 'red', swne: 'left', nwseRem: 36.0 - tCycle, swneRem: 35.5 - tCycle };
    return { nwse: 'red', swne: 'red', nwseRem: 36.0 - tCycle, swneRem: 36.0 - tCycle + 18.5 };
  }

  let nightBoost = 1.0;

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

  // Run once immediately so frame 0 has bright lit traffic signals!
  updateSignals(0);

  function getSignalState(nodeId, axis) {
    const sig = signalNodeMap.get(nodeId);
    if (!sig) return { phase: 'green', rem: 99 };
    return {
      phase: sig.state[axis] || 'green',
      rem: axis === 'nwse' ? sig.state.nwseRem : sig.state.swneRem,
    };
  }

  /**
   * Returns current road info + upcoming traffic signal + red-light violation detection for HUD.
   */
  function getDriverNavigationInfo(x, z, yaw, speedMs) {
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);

    // 1. Find nearest road segment
    let bestRoad = null;
    let bestDistSq = Infinity;
    for (const em of edgeMeta) {
      const dSq = distToSegmentSq(x, z, em.a.x, em.a.z, em.b.x, em.b.z);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestRoad = em.edge;
      }
    }
    const onRoad = bestRoad && bestDistSq < (bestRoad.width * 0.72) ** 2;

    // 2. Find upcoming signalized intersection ahead of the Cybertruck (within 130m, cone dot > 0.62)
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

      // Check which approach matches our travel heading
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
        // Longitudinal distance from car to stop line along approach axis
        const along = dx * bestApp.ux + dz * bestApp.uz;
        const lateral = Math.abs(-dx * bestApp.uz + dz * bestApp.ux);
        const distToStop = along - bestApp.stopLineDist;
        const sigPhase = sig.state[bestApp.axis];
        const sigRem = bestApp.axis === 'nwse' ? sig.state.nwseRem : sig.state.swneRem;

        if (lateral < bestApp.width * 0.75) {
          // Detect crossing stop line on RED!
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
      onRoad,
      upcoming,
      redLightViolation,
    };
  }

  /**
   * Returns exact ground surface height (terrain + road pad offset when on road) so Cybertruck tires sit cleanly on asphalt!
   */
  function getRoadSurfaceElev(x, z) {
    const base = getElev(x, z);
    // Check if inside any road segment or junction pad
    for (const em of edgeMeta) {
      const halfW = em.edge.width * 0.52;
      if (distToSegmentSq(x, z, em.a.x, em.a.z, em.b.x, em.b.z) <= halfW * halfW) {
        return base + ROAD_OFFSET_Y + 0.02;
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
    updateSignals,
    getSignalState,
    getDriverNavigationInfo,
    getRoadSurfaceElev,
    setNightFactor,
  };
}
