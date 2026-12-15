import * as THREE from 'three';

export const ASL_OFFSET = 1058; // Summit y ≈ 99.0m => 1,157m ASL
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
 * Remains anchored near x = 0 through the core Seonjaryeong corridor [-180, +250]
 * so the eastern escarpment stays crisp along the entire trail, then snakes outward.
 */
export function ridgeSpineX(z) {
  const outerFactor = smoothstep(320, 620, Math.abs(z + 45));
  return (Math.sin(z * 0.0028) * 52.0 + Math.cos(z * 0.007) * 16.0) * outerFactor;
}

// Monotonic South -> North trail centerline anchor points [z, x]
const TRAIL_Z_ANCHORS = [
  [255, -4.4],
  [226, -4.0],
  [198, -2.2],
  [168, -3.2],
  [140, -5.0],
  [114, 2.5],
  [92,  6.0],
  [62,  1.2],
  [36,  -1.8],
  [22,  -1.8],
  [6,   -1.2],
  [-18, -0.4],
  [-46, -2.8],
  [-76, -4.4],
  [-108, -1.6],
  [-138, 4.8],
  [-168, -2.2],
  [-198, -6.4],
  [-228, -0.8],
  [-256, 5.2],
  [-284, 1.4],
  [-306, 3.8],
  [-314, 4.0],
  [-335, 3.8],
];

/**
 * Smooth X centerline of the snow-packed forestry road & ridge trail at z.
 */
export function trailCenterX(z) {
  if (z >= TRAIL_Z_ANCHORS[0][0]) return TRAIL_Z_ANCHORS[0][1];
  const last = TRAIL_Z_ANCHORS[TRAIL_Z_ANCHORS.length - 1];
  if (z <= last[0]) return last[1];

  for (let i = 0; i < TRAIL_Z_ANCHORS.length - 1; i++) {
    const [z0, x0] = TRAIL_Z_ANCHORS[i];
    const [z1, x1] = TRAIL_Z_ANCHORS[i + 1];
    if (z <= z0 && z >= z1) {
      const t = (z0 - z) / (z0 - z1);
      const st = t * t * (3 - 2 * t);
      return mix(x0, x1, st);
    }
  }
  return 0;
}

// Parkji -> Wind Turbine Meadow -> Serpentine Winter Scrub Snow Trail -> Seonjaryeong 1,157m Summit Plaza (~355m)
export const HIKE_SUMMIT_WAYPOINTS = [
  [-1.8, 22.0],
  [-1.2, 6.0],
  [-0.4, -18.0],
  [-2.8, -46.0],
  [-4.4, -76.0],
  [-1.6, -108.0],
  [4.8, -138.0],
  [-2.2, -168.0],
  [-6.4, -198.0],
  [-0.8, -228.0],
  [5.2, -256.0],
  [1.4, -284.0],
  [3.8, -304.0],
  [4.0, -310.2],
];

// Full Course: Fir Forest Road -> KT Tower Ridge -> Saebong -> Parkji -> Scrub Snow Trail -> 1,157m Summit (~590m)
export const HIKE_FULL_COURSE_WAYPOINTS = [
  [-4.0, 226.0],
  [-2.2, 198.0],
  [-3.2, 168.0],
  [-5.0, 140.0],
  [2.5, 114.0],
  [6.0, 92.0],
  [1.2, 62.0],
  [-1.8, 36.0],
  ...HIKE_SUMMIT_WAYPOINTS,
];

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
 * Continuous 7.2km x 7.2km Seonjaryeong & surrounding Taebaek heightfield.
 * South (+Z) -> North (-Z) climbs from Fir Forest Road (y≈53m) past KT Tower (y≈71m)
 * & Saebong Overlook (y≈69m), through Sheltered Backpacking Parkji (y≈79m),
 * across Wind-Turbine Meadow & Winding Winter Scrub Trail, up to the Treeless Summit Plaza (z=-318 => 1,157m ASL).
 */
export function getHeight(x, z) {
  const rx = ridgeSpineX(z);
  const dxRidge = x - rx;

  // Base South-to-North ridge climb along Baekdudaegan
  const climbT = smoothstep(265.0, -315.0, z);
  const outerUndulation =
    Math.sin(z * 0.008) * 7.5 +
    Math.cos(z * 0.0038) * 12.0 +
    (fbm2(x * 0.0034 + 4.1, z * 0.0034 + 2.3, 4) - 0.5) * 26.0;
  const outerFactor =
    smoothstep(310.0, 480.0, Math.abs(z + 45)) +
    (1.0 - smoothstep(310.0, 480.0, Math.abs(z + 45))) * smoothstep(45.0, 140.0, Math.abs(dxRidge));
  let y = mix(50.0, 91.5, climbT) + outerUndulation * clamp(outerFactor, 0, 1);

  // Beyond north of summit (z < -335), dip slightly into saddle before Odaesan / Hwangbyeongsan peaks rise
  if (z < -335.0) {
    const northRoll = smoothstep(-335.0, -620.0, z);
    y -= northRoll * 14.0;
  }

  // 2. Dramatic Eastern Yeongdong Escarpment (+X plunging down toward conifer valleys, Sea of Clouds & East Sea)
  if (dxRidge > 21.0) {
    const cliffLip = smoothstep(21.0, 52.0, dxRidge);
    const eastPlunge1 = smoothstep(22.0, 245.0, dxRidge);
    const eastPlunge2 = smoothstep(230.0, 550.0, dxRidge);
    const eastPlungeSea = smoothstep(540.0, 830.0, dxRidge);

    y -= cliffLip * 32.0;
    y -= eastPlunge1 * 112.0;
    y -= eastPlunge2 * 42.0;
    y -= eastPlungeSea * 20.0;

    // Steep rocky spurs and conifer-clad ravines
    const spurMask = smoothstep(32.0, 98.0, dxRidge) * (1.0 - smoothstep(430.0, 760.0, dxRidge));
    const spurs = (ridgedFbm2(x * 0.0052 + 11.4, z * 0.0068 + 3.8, 4) - 0.38) * 44.0;
    const gullies = (fbm2(x * 0.015 + 2.2, z * 0.015 + 7.1, 3) - 0.5) * 14.0;
    y += (spurs + gullies) * spurMask;

    // Coastal mountain headlands framing Gangneung bay on NE and SE
    const bayNorthSouth = smoothstep(460.0, 1080.0, Math.abs(z));
    const coastalMask = smoothstep(180.0, 540.0, dxRidge) * (1.0 - smoothstep(1300.0, 2350.0, dxRidge));
    const coastalRange = ridgedFbm2(x * 0.0020 + 1.9, z * 0.0020 + 9.4, 5) * 155.0;
    y += bayNorthSouth * coastalMask * coastalRange;
  }

  // 3. Western Daegwallyeong high plateau & Samyang Ranch hills (-X side)
  if (dxRidge < -28.0) {
    const westDrop = smoothstep(-32.0, -235.0, dxRidge);
    const westRoll = (fbm2(x * 0.0046 + 8.3, z * 0.0046 + 5.1, 4) - 0.45) * 32.0;
    y -= westDrop * 44.0;
    y += smoothstep(-52.0, -195.0, dxRidge) * westRoll;

    // Distant western Taebaek mountain chains
    const westPeaksMask = smoothstep(-340.0, -820.0, dxRidge);
    const westPeaks = ridgedFbm2(x * 0.0018 + 6.7, z * 0.0018 + 14.2, 5) * 142.0;
    y += westPeaksMask * westPeaks;
  }

  // 4. Distant Northern (오대산·황병산) & Southern (능경봉·발왕산) snow-capped mountain ranges
  if (Math.abs(z + 45) > 360.0 && dxRidge < 360.0) {
    const nsMask = smoothstep(360.0, 740.0, Math.abs(z + 45)) * (1.0 - smoothstep(140.0, 380.0, dxRidge));
    const nsPeaks = (ridgedFbm2(x * 0.0017 + 18.2, z * 0.0017 + 4.7, 5) - 0.20) * 185.0;
    y += nsMask * nsPeaks;
  }

  // 5. Local Corridor Shaping (Fir Road -> KT Knoll -> Saebong -> Parkji -> Turbines -> Scrub Trail -> Summit)
  const corridorZ = smoothstep(295.0, 250.0, z) * smoothstep(-375.0, -330.0, z);
  const corridorX = smoothstep(-95.0, -45.0, dxRidge) * (1.0 - smoothstep(19.5, 24.0, dxRidge));
  const corridorWeight = corridorZ * corridorX;

  if (corridorWeight > 0.001) {
    const dome = Math.exp(-((x - 0.5) * (x - 0.5)) / 1500.0) * 3.8;
    const drifts = (fbm2(x * 0.042 + 3.1, z * 0.042 + 6.7, 3) - 0.5) * 2.0;
    const microDrifts = (fbm2(x * 0.13 + 1.4, z * 0.13 + 9.2, 2) - 0.5) * 0.34;

    // KT Tower Hilltop Knoll at (-26, +134)
    const dKT = Math.hypot((x + 26.0) * 0.85, z - 134.0);
    const ktKnoll = Math.exp(-(dKT * dKT) / 390.0) * 10.5;

    // Expanded Sheltered Backpacking Parkji Hollow around z ∈ [-40, +50], x ∈ [-42, +19]
    const dParkji = Math.hypot((x + 6.0) / 38.0, (z - 4.0) / 48.0);
    const parkjiFlatten = Math.exp(-(dParkji * dParkji) * 1.35);

    // Treeless Seonjaryeong Summit Dome at (4.0, -316.0)
    const dSummit = Math.hypot((x - 4.0) * 0.88, z + 316.0);
    const summitDome = Math.exp(-(dSummit * dSummit) / 760.0) * 5.2;

    // Level summit clearing around (4.0, -315.0) (r ≈ 13m) for monument, fence, notice sign, and benches
    const dTerrace = Math.hypot((x - 4.0) / 13.0, (z + 315.0) / 13.0);
    const terraceFlat = Math.exp(-(dTerrace * dTerrace) * 1.6);

    // Snow-packed Forestry Road (z >= 92), Meadow Trail, and Winding Scrub Snow Trail (z ∈ [-302, -96])
    const roadBlend = smoothstep(82.0, 108.0, z);
    const scrubBlend = smoothstep(-96.0, -125.0, z) * smoothstep(-310.0, -290.0, z);
    const dMainTrail = Math.abs(x - trailCenterX(z));
    const dSaebongSpur = distToSegment(x, z, 4.0, 104.0, 21.5, 106.0);
    const dTrail = Math.min(dMainTrail, dSaebongSpur);

    const trailHalfWidthSq = mix(mix(3.4, 2.5, scrubBlend), 9.8, roadBlend);
    const bermOffset = mix(mix(2.3, 2.0, scrubBlend), 3.6, roadBlend);
    const trailDip = Math.exp(-(dTrail * dTrail) / trailHalfWidthSq) * (mix(0.32, 0.52, roadBlend) + 0.08 * scrubBlend) * (1.0 - terraceFlat * 0.85);
    const trailBerm = Math.exp(-Math.pow((dTrail - bermOffset) / 1.05, 2)) * (mix(0.14, 0.42, roadBlend) + 0.34 * scrubBlend) * (1.0 - terraceFlat * 0.85);

    // Smooth Saebong Deck pad at (21.2, 106.0) right before cliff drop
    const dSaebongPad = Math.hypot((x - 21.2) / 3.8, (z - 106.0) / 5.0);
    const saebongPad = Math.exp(-(dSaebongPad * dSaebongPad) * 1.6);

    const flatten = Math.max(
      parkjiFlatten * 0.72,
      terraceFlat * 0.88,
      roadBlend * Math.exp(-(dMainTrail * dMainTrail) / 16.0) * 0.85
    );
    const localBase =
      mix(48.5, 90.2, climbT) +
      dome +
      ktKnoll +
      summitDome +
      drifts * (1.0 - flatten) +
      microDrifts -
      trailDip +
      trailBerm;

    const targetLocal = mix(localBase, 75.2, saebongPad * 0.62);
    y = mix(y, targetLocal, corridorWeight);
  }

  // Deep sea floor smoothly below SEA_LEVEL far to the east
  if (dxRidge > 740.0 && Math.abs(z) < 1150.0) {
    const openSea = smoothstep(740.0, 960.0, dxRidge) * (1.0 - smoothstep(620.0, 1150.0, Math.abs(z)));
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

  let r = 0.94 + fineVar * 0.04;
  let g = 0.96 + fineVar * 0.03;
  let b = 1.00;

  // Compacted snow forestry road & hiking trail footprint tint
  if (z > -324 && z < 260 && Math.abs(x) < 42) {
    const roadBlend = smoothstep(82.0, 108.0, z);
    const scrubBlend = smoothstep(-96.0, -125.0, z) * smoothstep(-314.0, -292.0, z);
    const dMainTrail = Math.abs(x - trailCenterX(z));
    const dSaebongSpur = distToSegment(x, z, 4.0, 104.0, 21.5, 106.0);
    const dTrail = Math.min(dMainTrail, dSaebongSpur);
    const widthSq = mix(mix(3.2, 2.2, scrubBlend), 8.8, roadBlend);
    const tr = Math.exp(-(dTrail * dTrail) / widthSq) * smoothstep(262, 240, z) * smoothstep(-326, -304, z);
    r = mix(r, 0.78 - fineVar * 0.04, tr);
    g = mix(g, 0.85 - fineVar * 0.03, tr);
    b = mix(b, 0.94, tr);

    // Subtle frozen winter alpine earth peeking beneath dense scrub edge berms (matching image_2.png)
    const scrubEdge =
      scrubBlend *
      Math.exp(-Math.pow((dMainTrail - 2.35) / 0.7, 2)) *
      smoothstep(0.45, 0.82, nVar);
    if (scrubEdge > 0.01) {
      r = mix(r, 0.48, scrubEdge * 0.36);
      g = mix(g, 0.42, scrubEdge * 0.36);
      b = mix(b, 0.36, scrubEdge * 0.36);
    }
  }

  // Winter conifer forest undertone on slopes outside the treeless upper summit plateau
  const notSummit = smoothstep(-265.0, -140.0, z) + smoothstep(32.0, 75.0, Math.abs(x));
  const forestBelt = smoothstep(76.0, 16.0, y) * smoothstep(0.64, 0.88, ny) * clamp(notSummit, 0, 1);
  if (forestBelt > 0.01) {
    const pineR = 0.16 + nVar * 0.08;
    const pineG = 0.23 + nVar * 0.09;
    const pineB = 0.27 + nVar * 0.07;
    const snowGully = smoothstep(0.45, 0.76, nVar);
    const fR = mix(pineR, 0.88, snowGully * 0.72);
    const fG = mix(pineG, 0.92, snowGully * 0.72);
    const fB = mix(pineB, 0.98, snowGully * 0.72);
    r = mix(r, fR, forestBelt * 0.78);
    g = mix(g, fG, forestBelt * 0.78);
    b = mix(b, fB, forestBelt * 0.78);
  }

  // Exposed dark Korean granite cliffs on steep faces
  const rockMask = smoothstep(0.76, 0.50, ny + (nVar - 0.5) * 0.08);
  if (rockMask > 0.01) {
    const rockBase = 0.23 + nVar * 0.14 + fineVar * 0.06;
    r = mix(r, rockBase * 0.96, rockMask);
    g = mix(g, rockBase * 1.00, rockMask);
    b = mix(b, rockBase * 1.12, rockMask);
  }

  // Coastal shore near sea level
  if (y < SEA_LEVEL + 4.0) {
    const shore = smoothstep(SEA_LEVEL + 4.0, SEA_LEVEL - 4.0, y);
    r = mix(r, 0.16, shore);
    g = mix(g, 0.22, shore);
    b = mix(b, 0.28, shore);
  }

  targetColor.setRGB(r, g, b);
}

/**
 * High-detail 440m (X) x 680m (Z) inner mesh centered at (0, -45) covering z ∈ [-385, +295]:
 * Fir Forest Road (z=+245), KT Tower, Saebong, Parkji, Wind Turbines, Scrub Snow Trail, and 1,157m Summit Plaza.
 */
export function buildInnerTerrain(snowTextures) {
  const width = 440;
  const depth = 680;
  const centerZ = -45;
  const segX = 210;
  const segZ = 320;

  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, centerZ);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getHeight(x, z));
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
  normalMap.repeat.set(60, 92);
  normalMap.needsUpdate = true;

  const roughnessMap = snowTextures.roughnessMap.clone();
  roughnessMap.repeat.set(60, 92);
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
 * Concentric rectangular-ring outer terrain mesh centered at (0, -45)
 * from (212m x 332m) out to 3600m with zero seams.
 */
export function buildOuterTerrain(snowTextures) {
  const numRings = 80;
  const segsPerSide = 60;
  const ringVerts = segsPerSide * 4;
  const minHalfX = 212.0;
  const minHalfZ = 332.0;
  const maxHalf = 3600.0;
  const centerZ = -45.0;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let rIdx = 0; rIdx <= numRings; rIdx++) {
    const t = rIdx / numRings;
    const halfX = minHalfX * Math.pow(maxHalf / minHalfX, t);
    const halfZ = minHalfZ * Math.pow(maxHalf / minHalfZ, t);
    const seamDrop = rIdx === 0 ? -0.55 : rIdx === 1 ? -0.15 : 0.0;

    for (let s = 0; s < ringVerts; s++) {
      const side = Math.floor(s / segsPerSide);
      const frac = (s % segsPerSide) / segsPerSide;
      const u = -1 + frac * 2;
      let x = 0;
      let z = 0;
      if (side === 0) {
        x = u * halfX;
        z = centerZ - halfZ;
      } else if (side === 1) {
        x = halfX;
        z = centerZ + u * halfZ;
      } else if (side === 2) {
        x = -u * halfX;
        z = centerZ + halfZ;
      } else {
        x = -halfX;
        z = centerZ - u * halfZ;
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
