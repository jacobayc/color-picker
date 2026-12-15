import * as THREE from 'three';

export const ASL_OFFSET = 1065; // y = 92m => 1,157m ASL
export const SEA_LEVEL = -102.0;

export function createRng(seed = 11572026) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function hash2(ix, iz) {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function noise2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * freq, z * freq);
    norm += amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}

export function ridgedFbm2(x, z, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let weight = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    let n = 1.0 - Math.abs(noise2(x * freq, z * freq) * 2.0 - 1.0);
    n = n * n * weight;
    weight = clamp(n * 1.45, 0.2, 1.0);
    sum += n * amp;
    norm += amp;
    freq *= 2.07;
    amp *= 0.5;
  }
  return sum / norm;
}

/**
 * Main Baekdudaegan north-south ridge spine x-offset as a function of z.
 */
export function ridgeSpineX(z) {
  const dz = z + 12;
  return Math.sin(dz * 0.0036) * 42.0 + Math.sin(dz * 0.0092) * 14.0;
}

/**
 * Local snow footpath center X along the Seonjaryeong ridge.
 */
export function trailCenterX(z) {
  return Math.sin(z * 0.044) * 3.4 + Math.cos(z * 0.021) * 1.6 - 1.2;
}

export const HIKE_SUMMIT_WAYPOINTS = [
  [-1.6, 28.0],
  [-1.3, 21.0],
  [-0.5, 13.0],
  [0.2, 4.5],
  [0.7, -3.5],
  [1.4, -9.2],
  [5.4, -10.5],
  [9.8, -11.6],
];

export const HIKE_OVERLOOK_WAYPOINTS = [
  [9.8, -11.6],
  [13.8, -9.8],
  [17.8, -7.2],
  [20.6, -6.0],
  [24.8, -5.8],
];

/**
 * Distance from point (x, z) to a finite 2D line segment (ax, az) -> (bx, bz).
 */
function distToSegment(x, z, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz || 1;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / lenSq, 0, 1);
  const px = ax + dx * t;
  const pz = az + dz * t;
  return Math.hypot(x - px, z - pz);
}

/**
 * Continuous 6.4km x 6.4km Seonjaryeong & surrounding Taebaek heightfield.
 * Summit knoll sits at ~92m (1,157m ASL). East (+X) plunges steeply toward
 * valleys, Sea of Clouds, and East Sea (-102m).
 */
export function getHeight(x, z) {
  const rx = ridgeSpineX(z);
  const dxRidge = x - rx;
  const distFromCenter = Math.hypot(x, z);

  // 1. Base Baekdudaegan ridge elevation (~82-98m along spine, gentle hills north/south)
  const ridgeUndulation =
    Math.sin((z + 12) * 0.011) * 6.5 +
    Math.cos((z + 30) * 0.0048) * 12.0 +
    (fbm2(x * 0.0035 + 4.1, z * 0.0035 + 2.3, 4) - 0.5) * 26.0;
  let y = 84.5 + ridgeUndulation * smoothstep(32, 130, distFromCenter);

  // 2. Dramatic Eastern Yeongdong Escarpment (+X side plunging right below the cliff deck toward Gangneung & East Sea)
  if (dxRidge > 21.0) {
    const cliffLip = smoothstep(21.0, 50.0, dxRidge);
    const eastPlunge1 = smoothstep(22.0, 240.0, dxRidge);
    const eastPlunge2 = smoothstep(225.0, 540.0, dxRidge);
    const eastPlungeSea = smoothstep(530.0, 810.0, dxRidge);

    y -= cliffLip * 32.0;
    y -= eastPlunge1 * 112.0;
    y -= eastPlunge2 * 40.0;
    y -= eastPlungeSea * 20.0;

    // Steep rocky spurs and ravines down the eastern face (kept clean right under the cliff deck lip)
    const spurMask = smoothstep(30.0, 95.0, dxRidge) * (1.0 - smoothstep(420.0, 740.0, dxRidge));
    const spurs = (ridgedFbm2(x * 0.0052 + 11.4, z * 0.0072 + 3.8, 4) - 0.38) * 42.0;
    const gullies = (fbm2(x * 0.015 + 2.2, z * 0.015 + 7.1, 3) - 0.5) * 12.0;
    y += (spurs + gullies) * spurMask;

    // Coastal mountain headlands framing Gangneung bay on NE and SE
    const bayNorthSouth = smoothstep(360.0, 950.0, Math.abs(z));
    const coastalMask = smoothstep(180.0, 520.0, dxRidge) * (1.0 - smoothstep(1250.0, 2150.0, dxRidge));
    const coastalRange = ridgedFbm2(x * 0.0022 + 1.9, z * 0.0022 + 9.4, 5) * 148.0;
    y += bayNorthSouth * coastalMask * coastalRange;
  }

  // 3. Western Daegwallyeong high plateau & distant Taebaek peaks (-X side)
  if (dxRidge < -18.0) {
    const westDrop = smoothstep(-18.0, -210.0, dxRidge);
    const westRoll = (fbm2(x * 0.0048 + 8.3, z * 0.0048 + 5.1, 4) - 0.45) * 30.0;
    y -= westDrop * 44.0;
    y += smoothstep(-40.0, -180.0, dxRidge) * westRoll;

    // Distant western mountain chains (r > 380m west)
    const westPeaksMask = smoothstep(-320.0, -760.0, dxRidge);
    const westPeaks = ridgedFbm2(x * 0.0019 + 6.7, z * 0.0019 + 14.2, 5) * 138.0;
    y += westPeaksMask * westPeaks;
  }

  // 4. Distant Northern (오대산·곤신봉) & Southern (능경봉·발왕산) mountain silhouettes
  if (Math.abs(z) > 190.0 && dxRidge < 320.0) {
    const nsMask = smoothstep(190.0, 620.0, Math.abs(z)) * (1.0 - smoothstep(110.0, 340.0, dxRidge));
    const nsPeaks = (ridgedFbm2(x * 0.0018 + 18.2, z * 0.0018 + 4.7, 5) - 0.25) * 155.0;
    y += nsMask * nsPeaks;
  }

  // 5. Local Seonjaryeong Summit Knoll, Observation Deck Lip, Campsite Bowl & Snow Drifts
  // Keep local saddle shaping strictly west of the steep eastern cliff lip (dxRidge < 23.5m)
  const localWeight = (1.0 - smoothstep(75.0, 175.0, distFromCenter)) * (1.0 - smoothstep(19.0, 23.5, dxRidge));
  if (localWeight > 0.001) {
    // Broad ridge dome + snow drifts
    const dome = Math.exp(-((x - 1.5) * (x - 1.5)) / 1450.0) * 5.2;
    const drifts = (fbm2(x * 0.042 + 3.1, z * 0.042 + 6.7, 3) - 0.5) * 2.2;
    const microDrifts = (fbm2(x * 0.13 + 1.4, z * 0.13 + 9.2, 2) - 0.5) * 0.36;

    // Summit Knoll peaking at (4.5, -12.0) => y ≈ 92.0m (1,157m ASL)
    const dSummit = Math.hypot((x - 4.5) * 0.9, z + 12.0);
    const summitKnoll = Math.exp(-(dSummit * dSummit) / 310.0) * 5.6;

    // Gentle flattening for the campsite saddle bowl around x ∈ [-22, 14], z ∈ [8, 46]
    const dCamp = Math.hypot((x + 4.0) / 21.0, (z - 25.0) / 22.0);
    const campFlatten = Math.exp(-(dCamp * dCamp) * 1.4);

    // Compacted snow trail along trailCenterX(z), summit stone spur, and overlook deck spur
    const trailMask = smoothstep(-85, -70, z) * (1.0 - smoothstep(55, 72, z));
    const dMainTrail = Math.abs(x - trailCenterX(z));
    const dSummitSpur = distToSegment(x, z, 0.8, -8.5, 9.8, -11.6);
    const dDeckSpur = distToSegment(x, z, 9.8, -11.6, 20.6, -6.0);
    const dTrail = Math.min(dMainTrail, dSummitSpur, dDeckSpur);
    const trailDip = Math.exp(-(dTrail * dTrail) / 3.4) * 0.34 * trailMask;
    const trailBerm = Math.exp(-Math.pow((dTrail - 2.3) / 1.05, 2)) * 0.13 * trailMask;

    // Keep observation deck approach pad at (20.2, -6.0) smooth before the steep cliff lip
    const dDeck = Math.hypot((x - 20.2) / 4.2, (z + 6.0) / 5.5);
    const deckPad = Math.exp(-(dDeck * dDeck) * 1.6);

    const baseLocal = 83.2 + dome + summitKnoll + (drifts * (1.0 - campFlatten * 0.72) + microDrifts) - trailDip + trailBerm;
    const targetLocal = mix(baseLocal, 85.4, deckPad * 0.72);
    y = mix(y, targetLocal, localWeight);
  }

  // Keep deep sea floor smoothly below SEA_LEVEL far to the east
  if (dxRidge > 740.0 && Math.abs(z) < 950.0) {
    const openSea = smoothstep(740.0, 960.0, dxRidge) * (1.0 - smoothstep(520.0, 950.0, Math.abs(z)));
    y = mix(y, -108.0, openSea);
  }

  return y;
}

export function getNormal(x, z, eps = 0.45) {
  const hL = getHeight(x - eps, z);
  const hR = getHeight(x + eps, z);
  const hD = getHeight(x, z - eps);
  const hU = getHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2.0 * eps;
  const nz = hD - hU;
  const inv = 1.0 / Math.hypot(nx, ny, nz);
  return new THREE.Vector3(nx * inv, ny * inv, nz * inv);
}

function computeTerrainVertexColor(x, y, z, ny, targetColor) {
  const nVar = noise2(x * 0.055 + 3.7, z * 0.055 + 8.1);
  const fineVar = noise2(x * 0.24 + 1.1, z * 0.24 + 5.4);

  // Base fresh sunlit alpine snow
  let r = 0.94 + fineVar * 0.04;
  let g = 0.96 + fineVar * 0.03;
  let b = 1.00;

  // Compacted snow trail footprint tint
  if (Math.hypot(x, z) < 120) {
    const dMainTrail = Math.abs(x - trailCenterX(z));
    const dSummitSpur = distToSegment(x, z, 0.8, -8.5, 9.8, -11.6);
    const dDeckSpur = distToSegment(x, z, 9.8, -11.6, 20.6, -6.0);
    const dTrail = Math.min(dMainTrail, dSummitSpur, dDeckSpur);
    const tr = Math.exp(-(dTrail * dTrail) / 3.2) * (1.0 - smoothstep(65, 85, Math.abs(z)));
    r = mix(r, 0.77 - fineVar * 0.04, tr);
    g = mix(g, 0.84 - fineVar * 0.03, tr);
    b = mix(b, 0.93, tr);
  }

  // Deep winter forest undertone on lower slopes (below ~52m ASL equivalent)
  const forestBelt = smoothstep(58.0, 12.0, y) * smoothstep(0.64, 0.88, ny);
  if (forestBelt > 0.01) {
    const pineR = 0.14 + nVar * 0.08;
    const pineG = 0.21 + nVar * 0.09;
    const pineB = 0.25 + nVar * 0.07;
    // Retain snow patches in forest clearings
    const snowGully = smoothstep(0.56, 0.78, nVar);
    const fR = mix(pineR, 0.84, snowGully * 0.65);
    const fG = mix(pineG, 0.89, snowGully * 0.65);
    const fB = mix(pineB, 0.96, snowGully * 0.65);
    r = mix(r, fR, forestBelt * 0.82);
    g = mix(g, fG, forestBelt * 0.82);
    b = mix(b, fB, forestBelt * 0.82);
  }

  // Exposed dark Korean granite cliffs on steep slopes
  const rockMask = smoothstep(0.76, 0.50, ny + (nVar - 0.5) * 0.08);
  if (rockMask > 0.01) {
    const rockBase = 0.22 + nVar * 0.14 + fineVar * 0.06;
    r = mix(r, rockBase * 0.96, rockMask);
    g = mix(g, rockBase * 1.00, rockMask);
    b = mix(b, rockBase * 1.12, rockMask);
  }

  // Coastal seabed / wet shore transition near sea level
  if (y < SEA_LEVEL + 4.0) {
    const shore = smoothstep(SEA_LEVEL + 4.0, SEA_LEVEL - 4.0, y);
    r = mix(r, 0.16, shore);
    g = mix(g, 0.22, shore);
    b = mix(b, 0.28, shore);
  }

  targetColor.setRGB(r, g, b);
}

/**
 * High-detail 320m x 320m inner summit ridge & cliff mesh.
 */
export function buildInnerTerrain(snowTextures) {
  const size = 320;
  const segments = 184;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getHeight(x, z);
    pos.setY(i, y);
  }
  geo.computeVertexNormals();

  const norm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = norm.getY(i);
    computeTerrainVertexColor(x, y, z, ny, tmpColor);
    colors[i * 3]     = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const normalMap = snowTextures.normalMap.clone();
  normalMap.repeat.set(44, 44);
  normalMap.needsUpdate = true;

  const roughnessMap = snowTextures.roughnessMap.clone();
  roughnessMap.repeat.set(44, 44);
  roughnessMap.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap,
    roughness: 0.80,
    metalness: 0.03,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'inner-terrain';
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

/**
 * Concentric square-ring outer terrain mesh from r = 152m out to r = 2400m.
 * Inner ring tucks seamlessly beneath the inner mesh edge for zero seams.
 */
export function buildOuterTerrain(snowTextures) {
  const numRings = 78;
  const segsPerSide = 56;
  const ringVerts = segsPerSide * 4;
  const minR = 152.0;
  const maxR = 3200.0;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let rIdx = 0; rIdx <= numRings; rIdx++) {
    const t = rIdx / numRings;
    // Exponential spacing: dense near cliffs (152-500m), broad at 2km horizon
    const radius = minR * Math.pow(maxR / minR, t);
    const seamDrop = rIdx === 0 ? -0.45 : rIdx === 1 ? -0.12 : 0.0;

    for (let s = 0; s < ringVerts; s++) {
      const side = Math.floor(s / segsPerSide);
      const frac = (s % segsPerSide) / segsPerSide;
      const u = -1 + frac * 2;
      let x = 0;
      let z = 0;
      if (side === 0) {
        x = u * radius;
        z = -radius;
      } else if (side === 1) {
        x = radius;
        z = u * radius;
      } else if (side === 2) {
        x = -u * radius;
        z = radius;
      } else {
        x = -radius;
        z = -u * radius;
      }

      const y = getHeight(x, z) + seamDrop;
      positions.push(x, y, z);
      uvs.push(x * 0.08, z * 0.08);
    }
  }

  for (let rIdx = 0; rIdx < numRings; rIdx++) {
    const base0 = rIdx * ringVerts;
    const base1 = (rIdx + 1) * ringVerts;
    for (let s = 0; s < ringVerts; s++) {
      const sNext = (s + 1) % ringVerts;
      const a = base0 + s;
      const b = base0 + sNext;
      const c = base1 + s;
      const d = base1 + sNext;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = norm.getY(i);
    computeTerrainVertexColor(x, y, z, ny, tmpColor);
    colors[i * 3]     = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const normalMap = snowTextures.normalMap.clone();
  normalMap.repeat.set(1, 1);
  normalMap.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.86,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'outer-terrain';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}
