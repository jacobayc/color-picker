import * as THREE from 'three';

function createTexRng(seed = 1337) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function tileableValueNoise(x, y, period, seedOffset) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const ux = xf * xf * (3 - 2 * xf);
  const uy = yf * yf * (3 - 2 * yf);

  const hash = (ix, iy) => {
    const wx = ((ix % period) + period) % period;
    const wy = ((iy % period) + period) % period;
    const v = Math.sin(wx * 127.1 + wy * 311.7 + seedOffset * 74.7) * 43758.5453123;
    return v - Math.floor(v);
  };

  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function tileableFbm(u, v, basePeriod, octaves, seedOffset) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const p = basePeriod * freq;
    sum += amp * tileableValueNoise(u * p, v * p, p, seedOffset + i * 17.3);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function buildNormalCanvasFromHeight(heightField, size, strength = 2.4) {
  const normalCanvas = makeCanvas(size, size);
  const ctx = normalCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const sample = (x, y) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightField[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t  = sample(x,     y - 1);
      const tr = sample(x + 1, y - 1);
      const l  = sample(x - 1, y);
      const r  = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b  = sample(x,     y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      data[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return normalCanvas;
}

function makeRepeatTexture(canvas, isColor = true, repeat = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tileable wind-sculpted snow (sastrugi) albedo, normal, and sparkle roughness maps.
 */
export function createSnowTextures() {
  const size = 256;
  const rng = createTexRng(4109);
  const height = new Float32Array(size * size);

  const albedoCanvas = makeCanvas(size, size);
  const aCtx = albedoCanvas.getContext('2d');
  const aImg = aCtx.createImageData(size, size);

  const roughCanvas = makeCanvas(size, size);
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Wind-swept sastrugi wave ridges aligned mostly along WNW-ESE
      const warp = tileableFbm(u, v, 4, 3, 2.1) * 0.18;
      const sastrugi = tileableFbm(u * 1.0 + warp, v * 2.0, 6, 4, 5.7);
      const fine = tileableFbm(u, v, 16, 2, 11.4);
      const h = sastrugi * 0.72 + fine * 0.28;
      height[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const shade = 0.94 + h * 0.06;
      aImg.data[idx]     = Math.round(244 * shade);
      aImg.data[idx + 1] = Math.round(248 * shade);
      aImg.data[idx + 2] = Math.round(255 * Math.min(1, shade + 0.02));
      aImg.data[idx + 3] = 255;

      // Micro-crystal glints have lower roughness
      const glint = rng() > 0.975 ? 0.34 : (0.62 + (1 - h) * 0.26);
      const rv = Math.round(glint * 255);
      rImg.data[idx]     = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalCanvas = buildNormalCanvasFromHeight(height, size, 3.2);

  return {
    map: makeRepeatTexture(albedoCanvas, true, 1),
    normalMap: makeRepeatTexture(normalCanvas, false, 1),
    roughnessMap: makeRepeatTexture(roughCanvas, false, 1),
  };
}

/**
 * Tileable weathered Korean granite & frost vein textures for boulders and cliff outcrops.
 */
export function createRockTextures() {
  const size = 256;
  const height = new Float32Array(size * size);
  const albedoCanvas = makeCanvas(size, size);
  const aCtx = albedoCanvas.getContext('2d');
  const aImg = aCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const strata = tileableFbm(u, v * 2.0, 6, 4, 21.3);
      const cracks = Math.abs(tileableFbm(u, v, 8, 3, 31.8) - 0.5) * 2.0;
      const grain = tileableFbm(u, v, 24, 2, 42.1);
      const h = strata * 0.55 + cracks * 0.30 + grain * 0.15;
      height[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const base = 58 + h * 76;
      const frost = cracks < 0.12 ? 32 : 0;
      aImg.data[idx]     = Math.min(255, Math.round(base + frost * 0.9));
      aImg.data[idx + 1] = Math.min(255, Math.round(base * 1.03 + frost * 0.95));
      aImg.data[idx + 2] = Math.min(255, Math.round(base * 1.12 + frost * 1.05));
      aImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  const normalCanvas = buildNormalCanvasFromHeight(height, size, 4.4);

  return {
    map: makeRepeatTexture(albedoCanvas, true, 2),
    normalMap: makeRepeatTexture(normalCanvas, false, 2),
  };
}

/**
 * Tileable dark mountain oak bark with frozen rime crevices.
 */
export function createBarkTextures() {
  const size = 256;
  const height = new Float32Array(size * size);
  const albedoCanvas = makeCanvas(size, size);
  const aCtx = albedoCanvas.getContext('2d');
  const aImg = aCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Vertical bark ridges
      const furrow = tileableFbm(u * 2.0, v * 0.5, 10, 4, 61.5);
      const fine = tileableFbm(u, v, 18, 2, 73.1);
      const h = furrow * 0.78 + fine * 0.22;
      height[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const rime = h > 0.68 ? (h - 0.68) * 185 : 0;
      aImg.data[idx]     = Math.min(255, Math.round(44 + h * 46 + rime * 0.95));
      aImg.data[idx + 1] = Math.min(255, Math.round(37 + h * 41 + rime * 0.98));
      aImg.data[idx + 2] = Math.min(255, Math.round(39 + h * 44 + rime * 1.08));
      aImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  const bumpCanvas = makeCanvas(size, size);
  const bCtx = bumpCanvas.getContext('2d');
  const bImg = bCtx.createImageData(size, size);
  for (let i = 0; i < height.length; i++) {
    const val = Math.round(height[i] * 255);
    bImg.data[i * 4]     = val;
    bImg.data[i * 4 + 1] = val;
    bImg.data[i * 4 + 2] = val;
    bImg.data[i * 4 + 3] = 255;
  }
  bCtx.putImageData(bImg, 0, 0);

  return {
    map: makeRepeatTexture(albedoCanvas, true, 2),
    bumpMap: makeRepeatTexture(bumpCanvas, false, 2),
  };
}

/**
 * Weathered alpine timber plank texture for observation deck & signpost.
 */
export function createWoodDeckTextures() {
  const size = 256;
  const height = new Float32Array(size * size);
  const albedoCanvas = makeCanvas(size, size);
  const aCtx = albedoCanvas.getContext('2d');
  const aImg = aCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grain = tileableFbm(u * 0.5, v * 4.0, 8, 4, 91.2);
      const snowPatch = tileableFbm(u, v, 4, 3, 104.5);
      const h = grain * 0.75 + snowPatch * 0.25;
      height[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const frost = snowPatch > 0.62 ? (snowPatch - 0.62) * 2.2 : 0;
      const baseR = 112 + grain * 44;
      const baseG = 86 + grain * 34;
      const baseB = 64 + grain * 24;
      aImg.data[idx]     = Math.min(255, Math.round(baseR + (242 - baseR) * frost));
      aImg.data[idx + 1] = Math.min(255, Math.round(baseG + (246 - baseG) * frost));
      aImg.data[idx + 2] = Math.min(255, Math.round(baseB + (255 - baseB) * frost));
      aImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  const normalCanvas = buildNormalCanvasFromHeight(height, size, 2.2);

  return {
    map: makeRepeatTexture(albedoCanvas, true, 1),
    normalMap: makeRepeatTexture(normalCanvas, false, 1),
  };
}

/**
 * Generates 2 distinct 512x512 alpha-cutout lacy hoarfrost (상고대) branch textures.
 * Drawn recursively with fine dark winter twigs + delicate feathery ice-rime needles.
 */
export function createHoarfrostCardTextures() {
  const variants = [0, 1].map((variantIdx) => {
    const size = 512;
    const canvas = makeCanvas(size, size);
    const ctx = canvas.getContext('2d');
    const rng = createTexRng(8801 + variantIdx * 409);

    ctx.clearRect(0, 0, size, size);

    const twigNodes = [];

    function drawTwig(x, y, angle, len, width, depth) {
      const bend = (rng() - 0.5) * 0.28;
      const mx = x + Math.cos(angle + bend * 0.5) * (len * 0.5);
      const my = y + Math.sin(angle + bend * 0.5) * (len * 0.5);
      const ex = x + Math.cos(angle + bend) * len;
      const ey = y + Math.sin(angle + bend) * len;

      // Subtle frosted dark core twig
      ctx.strokeStyle = depth <= 2 ? 'rgba(56, 50, 58, 0.96)' : 'rgba(92, 92, 106, 0.90)';
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.stroke();

      const samples = depth <= 2 ? 5 : 7;
      for (let i = 1; i <= samples; i++) {
        const t = i / samples;
        const px = (1 - t) * (1 - t) * x + 2 * (1 - t) * t * mx + t * t * ex;
        const py = (1 - t) * (1 - t) * y + 2 * (1 - t) * t * my + t * t * ey;
        twigNodes.push({ x: px, y: py, angle: angle + bend * t, depth });
      }

      if (depth >= 5 || len < 11) return;

      const forks = depth === 0 ? 3 : 2 + (rng() > 0.4 ? 1 : 0);
      for (let f = 0; f < forks; f++) {
        const spread = (f - (forks - 1) * 0.5) * (0.54 + rng() * 0.26) + (rng() - 0.5) * 0.22;
        const startT = 0.30 + rng() * 0.65;
        const sx = x + (ex - x) * startT;
        const sy = y + (ey - y) * startT;
        drawTwig(
          sx,
          sy,
          angle + spread,
          len * (0.56 + rng() * 0.16),
          Math.max(0.9, width * 0.62),
          depth + 1
        );
      }
    }

    drawTwig(size * 0.5, size * 0.94, -Math.PI * 0.5 + (variantIdx === 0 ? -0.07 : 0.08), 146, 8.2, 0);
    if (variantIdx === 1) {
      drawTwig(size * 0.45, size * 0.72, -Math.PI * 0.76, 106, 4.8, 1);
      drawTwig(size * 0.56, size * 0.69, -Math.PI * 0.26, 102, 4.8, 1);
    }

    // Feathery hoarfrost ice needles along every twig segment
    for (const node of twigNodes) {
      const needleCount = node.depth <= 1 ? 7 : 13;
      for (let i = 0; i < needleCount; i++) {
        const side = rng() > 0.5 ? 1 : -1;
        const nAng = node.angle + side * (0.42 + rng() * 1.18);
        const nLen = (node.depth <= 1 ? 6 : 9) + rng() * 13;
        const nx = node.x + Math.cos(nAng) * nLen;
        const ny = node.y + Math.sin(nAng) * nLen;

        // Pale ice-blue rime base
        ctx.strokeStyle = `rgba(${214 + Math.floor(rng() * 20)}, ${228 + Math.floor(rng() * 18)}, 252, 0.95)`;
        ctx.lineWidth = 2.0 + rng() * 1.8;
        ctx.beginPath();
        ctx.moveTo(node.x, node.y);
        ctx.lineTo(nx, ny);
        ctx.stroke();

        // Crisp snow-white frost needles
        ctx.strokeStyle = 'rgba(252, 254, 255, 0.98)';
        ctx.lineWidth = 1.0 + rng() * 1.3;
        ctx.beginPath();
        ctx.moveTo(node.x + Math.cos(nAng) * 1.5, node.y + Math.sin(nAng) * 1.5);
        ctx.lineTo(nx, ny);
        ctx.stroke();

        if (node.depth >= 2 && rng() > 0.3) {
          const midX = (node.x + nx) * 0.55;
          const midY = (node.y + ny) * 0.55;
          const fAng = nAng + (rng() > 0.5 ? 0.65 : -0.65);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(midX, midY);
          ctx.lineTo(midX + Math.cos(fAng) * (4 + rng() * 6), midY + Math.sin(fAng) * (4 + rng() * 6));
          ctx.stroke();
        }
      }

      if (node.depth >= 1 && rng() > 0.52) {
        const rad = 3.2 + rng() * 4.8;
        ctx.fillStyle = 'rgba(247, 251, 255, 0.94)';
        ctx.beginPath();
        ctx.arc(node.x + (rng() - 0.5) * 4, node.y - 1.5 + (rng() - 0.5) * 3, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  });

  return variants;
}

/**
 * 512x512 alpha-cutout drooping Korean fir / pine bough texture heavily loaded with snow pillows
 * on top and deep winter evergreen needles along lower/outer edges (matching image.png).
 */
export function createSnowPineBoughTexture() {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rng = createTexRng(5190);

  ctx.clearRect(0, 0, size, size);

  const subBranches = [];
  // Central drooping spine from top-center (x=256, y=38) radiating out & down
  function drawBoughStem(x0, y0, x1, y1, width) {
    ctx.strokeStyle = '#3b2c25';
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Primary lateral bough ribs fanning downward/outward
  const ribSpecs = [
    { sy: 84,  len: 175, ang: 0.42 },
    { sy: 84,  len: 175, ang: Math.PI - 0.42 },
    { sy: 158, len: 205, ang: 0.50 },
    { sy: 158, len: 205, ang: Math.PI - 0.50 },
    { sy: 242, len: 210, ang: 0.62 },
    { sy: 242, len: 210, ang: Math.PI - 0.62 },
    { sy: 330, len: 165, ang: 0.78 },
    { sy: 330, len: 165, ang: Math.PI - 0.78 },
    { sy: 388, len: 98,  ang: 1.15 },
    { sy: 388, len: 98,  ang: Math.PI - 1.15 },
    { sy: 410, len: 82,  ang: Math.PI * 0.5 },
  ];

  drawBoughStem(256, 36, 256, 420, 9);
  for (const rib of ribSpecs) {
    const ex = 256 + Math.cos(rib.ang) * rib.len;
    const ey = rib.sy + Math.sin(rib.ang) * rib.len;
    drawBoughStem(256, rib.sy, ex, ey, 5.2);
    const steps = 11;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      subBranches.push({
        x: 256 + (ex - 256) * t,
        y: rib.sy + (ey - rib.sy) * t,
        ang: rib.ang,
        t,
      });
    }
  }

  // Pass 1: Deep winter evergreen Korean fir needles along lower & outer fringe
  for (const pt of subBranches) {
    const needleCluster = 16;
    for (let n = 0; n < needleCluster; n++) {
      const spread = (rng() - 0.5) * 2.1;
      const nAng = pt.ang + spread;
      const nLen = 18 + rng() * 24;
      const nx = pt.x + Math.cos(nAng) * nLen;
      const ny = pt.y + Math.sin(nAng) * nLen + 6;

      const gShade = Math.floor(rng() * 18);
      ctx.strokeStyle = `rgb(${20 + gShade}, ${46 + gShade}, ${38 + gShade})`;
      ctx.lineWidth = 2.6 + rng() * 2.0;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y + 3);
      ctx.lineTo(nx, ny);
      ctx.stroke();
    }
  }

  // Pass 2: Ice-blue shadowed snow cushion under-layer
  for (const pt of subBranches) {
    if (pt.t < 0.14) continue;
    const puffs = 3;
    for (let p = 0; p < puffs; p++) {
      const ox = (rng() - 0.5) * 24;
      const oy = (rng() - 0.5) * 14 - 4;
      const rad = 11 + rng() * 14 * (1 - pt.t * 0.25);
      ctx.fillStyle = 'rgba(206, 222, 245, 0.94)';
      ctx.beginPath();
      ctx.ellipse(pt.x + ox, pt.y + oy + 2, rad * 1.15, rad * 0.78, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Pass 3: Soft bright snow pillows piled heavily on top of needle sprays
  for (const pt of subBranches) {
    if (pt.t < 0.1) continue;
    const puffs = 4;
    for (let p = 0; p < puffs; p++) {
      const ox = (rng() - 0.5) * 22;
      const oy = (rng() - 0.5) * 12 - 8;
      const rad = 9 + rng() * 12 * (1 - pt.t * 0.22);
      ctx.fillStyle = `rgba(${244 + Math.floor(rng() * 11)}, ${248 + Math.floor(rng() * 7)}, 255, 0.97)`;
      ctx.beginPath();
      ctx.ellipse(pt.x + ox, pt.y + oy, rad * 1.12, rad * 0.72, (rng() - 0.5) * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-contrast weathered pale-gray Korean granite summit monolith texture (선자령 1,157m) + bump map.
 */
export function createSummitStoneTexture() {
  const w = 512;
  const h = 768;
  const rng = createTexRng(1157);

  const colorCanvas = makeCanvas(w, h);
  const cCtx = colorCanvas.getContext('2d');
  const bumpCanvas = makeCanvas(w, h);
  const bCtx = bumpCanvas.getContext('2d');

  // Pale-gray weathered natural granite base (matching real Seonjaryeong stone)
  const baseGrad = cCtx.createLinearGradient(0, 0, w, h);
  baseGrad.addColorStop(0.0, '#8b929d');
  baseGrad.addColorStop(0.5, '#727985');
  baseGrad.addColorStop(1.0, '#5a606c');
  cCtx.fillStyle = baseGrad;
  cCtx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#929292';
  bCtx.fillRect(0, 0, w, h);

  // Granite mineral speckles & natural stone fissures
  for (let i = 0; i < 12000; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 1 + rng() * 3.4;
    const lum = 78 + Math.floor(rng() * 105);
    cCtx.fillStyle = `rgba(${lum}, ${lum + 3}, ${lum + 7}, 0.52)`;
    cCtx.fillRect(x, y, r, r);

    const bLum = 110 + Math.floor(rng() * 70);
    bCtx.fillStyle = `rgb(${bLum},${bLum},${bLum})`;
    bCtx.fillRect(x, y, r, r);
  }

  // Subtle chiseled dark granite face panel
  cCtx.fillStyle = 'rgba(42, 47, 56, 0.42)';
  cCtx.fillRect(58, 64, w - 116, h - 128);
  cCtx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
  cCtx.lineWidth = 3;
  cCtx.strokeRect(58, 64, w - 116, h - 128);

  // Snow drifts caught along upper shoulder fissures
  const snowGrad = cCtx.createLinearGradient(0, 0, 0, 120);
  snowGrad.addColorStop(0, 'rgba(246, 250, 255, 0.94)');
  snowGrad.addColorStop(0.45, 'rgba(232, 240, 252, 0.52)');
  snowGrad.addColorStop(1, 'rgba(232, 240, 252, 0)');
  cCtx.fillStyle = snowGrad;
  cCtx.fillRect(0, 0, w, 120);

  const drawChiseledText = (ctx, fill, shadow) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (shadow) {
      ctx.shadowColor = shadow;
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
    } else {
      ctx.shadowColor = 'transparent';
    }

    // Top small calligraphy: 백두대간
    ctx.fillStyle = fill;
    ctx.font = '700 32px "Pretendard", "Apple SD Gothic Neo", sans-serif';
    ctx.fillText('백 두 대 간', w * 0.5, 134);

    // Bold large vertical calligraphy: 선 자 령
    ctx.font = '900 108px "Pretendard", "Apple SD Gothic Neo", sans-serif';
    ctx.fillText('선', w * 0.5, 256);
    ctx.fillText('자', w * 0.5, 376);
    ctx.fillText('령', w * 0.5, 496);

    // Elevation footer
    ctx.font = '700 36px "Pretendard", "JetBrains Mono", sans-serif';
    ctx.fillText('해발 1,157m', w * 0.5, 628);
    ctx.shadowColor = 'transparent';
  };

  // Dark carved shadow recess + crisp sunlit white/silver paint infill
  drawChiseledText(cCtx, '#11161f', null);
  cCtx.save();
  cCtx.translate(0, -2);
  drawChiseledText(cCtx, '#f8fafc', 'rgba(0, 0, 0, 0.8)');
  cCtx.restore();

  drawChiseledText(bCtx, '#181818', null);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;

  return { map, bumpMap };
}

/**
 * 512x384 weathered topographic trailhead map board texture (대관령 숲길 · 선자령 등산로 안내도).
 */
export function createTrailMapTexture() {
  const w = 512;
  const h = 384;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Pine green / alpine parchment map board
  ctx.fillStyle = '#e7efe6';
  ctx.fillRect(0, 0, w, h);

  // Header banner
  ctx.fillStyle = '#1f4d3a';
  ctx.fillRect(0, 0, w, 58);
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 24px "Pretendard", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText('대관령 숲길 · 선자령 등산로 안내도', w * 0.5, 29);

  // Topographic contour blobs & eastern valley shading
  ctx.fillStyle = 'rgba(130, 175, 210, 0.28)';
  ctx.fillRect(310, 58, 202, 326);

  ctx.strokeStyle = 'rgba(84, 128, 92, 0.35)';
  ctx.lineWidth = 2;
  for (let r = 36; r <= 180; r += 26) {
    ctx.beginPath();
    ctx.ellipse(235, 205, r * 1.15, r * 0.72, -0.25, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Red dashed main hiking route loop
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 5;
  ctx.setLineDash([10, 6]);
  ctx.beginPath();
  ctx.moveTo(118, 336);
  ctx.quadraticCurveTo(175, 275, 196, 224);
  ctx.quadraticCurveTo(240, 198, 232, 152);
  ctx.quadraticCurveTo(222, 114, 245, 94);
  ctx.stroke();
  ctx.setLineDash([]);

  // Landmark dots & labels
  const pts = [
    { x: 118, y: 336, label: '대관령휴게소 (들머리)', dx: 18, dy: 4, col: '#1e293b' },
    { x: 170, y: 266, label: 'KT송신소', dx: -68, dy: -6, col: '#334155' },
    { x: 256, y: 228, label: '새봉 전망대', dx: 14, dy: 4, col: '#0f766e' },
    { x: 228, y: 158, label: '백패킹 박지·풍차', dx: -124, dy: -4, col: '#b45309' },
    { x: 245, y: 94,  label: '★ 선자령 정상 (1,157m)', dx: 16, dy: -4, col: '#b91c1c' },
  ];
  ctx.font = '700 15px "Pretendard", sans-serif';
  ctx.textAlign = 'left';
  for (const pt of pts) {
    ctx.fillStyle = pt.col;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText(pt.label, pt.x + pt.dx, pt.y + pt.dy);
  }

  // Legend box bottom-right
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillRect(318, 294, 178, 74);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(318, 294, 178, 74);
  ctx.fillStyle = '#1e293b';
  ctx.font = '600 13px "Pretendard", sans-serif';
  ctx.fillText('현위치: 전나무 숲길 입구', 328, 318);
  ctx.fillStyle = '#475569';
  ctx.font = '500 12px "Pretendard", sans-serif';
  ctx.fillText('왕복 약 11.4km · 4시간', 328, 342);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Wooden trail signpost plank texture with crisp Korean text.
 */
export function createSignpostTexture(label, subLabel = '') {
  const w = 512;
  const h = 144;
  const rng = createTexRng(label.length * 97 + 19);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#5a412d';
  ctx.fillRect(0, 0, w, h);

  // Wood grain streaks
  for (let i = 0; i < 65; i++) {
    const y = rng() * h;
    ctx.fillStyle = `rgba(${70 + Math.floor(rng() * 45)}, ${50 + Math.floor(rng() * 30)}, ${32 + Math.floor(rng() * 20)}, 0.4)`;
    ctx.fillRect(0, y, w, 1.5 + rng() * 3.5);
  }

  // Snow dust on top rim
  ctx.fillStyle = 'rgba(242, 248, 255, 0.78)';
  ctx.fillRect(0, 0, w, 12);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 3;
  ctx.font = '700 42px "Pretendard", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText(label, w * 0.5, subLabel ? 56 : 74);

  if (subLabel) {
    ctx.font = '500 26px "JetBrains Mono", "Pretendard", sans-serif';
    ctx.fillStyle = '#fde68a';
    ctx.fillText(subLabel, w * 0.5, 104);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Soft radial sprite texture for drifting snow, spindrift, stove steam, and dawn lights.
 */
export function createSnowFlakeTexture() {
  const size = 64;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 0, size * 0.5, size * 0.5, size * 0.5);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.35, 'rgba(245, 250, 255, 0.85)');
  grad.addColorStop(0.75, 'rgba(225, 238, 255, 0.22)');
  grad.addColorStop(1.0, 'rgba(225, 238, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an interior lantern glow emissive map for backpacking tents.
 * Top rainfly cap and bottom snow skirt stay darker while lower-mid ripstop
 * panels glow warmly from an internal lantern, accented by subtle pole seams.
 */
export function createTentGlowMap() {
  const w = 256;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Vertical interior glow distribution (y=0 top cap -> y=256 ground skirt)
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0.00, '#140903');
  vGrad.addColorStop(0.22, '#421e0a');
  vGrad.addColorStop(0.42, '#ffb65c');
  vGrad.addColorStop(0.66, '#ffdf9a');
  vGrad.addColorStop(0.84, '#ff9c3d');
  vGrad.addColorStop(0.94, '#59280d');
  vGrad.addColorStop(1.00, '#1c0d04');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal ripstop stitch bands
  ctx.fillStyle = 'rgba(20, 8, 2, 0.22)';
  for (let i = 1; i <= 5; i++) {
    ctx.fillRect(0, (i / 6) * h, w, 2);
  }

  // 8 subtle vertical pole-sleeve / seam shadows
  for (let s = 0; s < 8; s++) {
    const sx = (s / 8) * w;
    const seamGrad = ctx.createLinearGradient(sx - 5, 0, sx + 5, 0);
    seamGrad.addColorStop(0.0, 'rgba(20, 8, 2, 0.0)');
    seamGrad.addColorStop(0.5, 'rgba(20, 8, 2, 0.42)');
    seamGrad.addColorStop(1.0, 'rgba(20, 8, 2, 0.0)');
    ctx.fillStyle = seamGrad;
    ctx.fillRect(sx - 5, 0, 10, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

