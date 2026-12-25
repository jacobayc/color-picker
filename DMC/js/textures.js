import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

/**
 * Generates a fast 64x64 repeatable speckle grain canvas via a single ImageData pass
 * instead of tens of thousands of slow ctx.fillRect calls.
 */
function makeGrainPatternCanvas(seed, baseR, baseG, baseB, spread) {
  const S = 64;
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const rand = mulberry32(seed);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.floor((rand() - 0.5) * spread);
    d[i] = Math.max(0, Math.min(255, baseR + v));
    d[i + 1] = Math.max(0, Math.min(255, baseG + v));
    d[i + 2] = Math.max(0, Math.min(255, baseB + v));
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function finalizeTexture(canvas, aniso, { srgb = true, repeat = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = aniso;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildFacadeSlotSet(slot, aniso, size, useBump) {
  const S = size;
  const sc = S / 512;
  const colC = makeCanvas(S);
  const rghC = makeCanvas(S);
  const emiC = makeCanvas(S);
  const bmpC = useBump ? makeCanvas(S) : null;

  const ctx = colC.getContext('2d');
  const rctx = rghC.getContext('2d');
  const ectx = emiC.getContext('2d');
  const bctx = bmpC ? bmpC.getContext('2d') : null;

  const rand = mulberry32(1009 + slot * 7919);

  const styles = [
    { wall: '#7b94ad', spandrel: '#526b85', mullion: '#cbd5e1', glassA: '#2e597a', glassB: '#487ca3', wallR: 115, glassR: 26, cols: 8, rows: 4, padX: 3, padTop: 10, padBot: 16, metalness: 0.35, louver: false, balcony: false },
    { wall: '#37485d', spandrel: '#253345', mullion: '#64748b', glassA: '#1d3650', glassB: '#33597d', wallR: 140, glassR: 31, cols: 8, rows: 4, padX: 3, padTop: 14, padBot: 18, metalness: 0.30, louver: false, balcony: false },
    { wall: '#9aa4b0', spandrel: '#7c8794', mullion: '#d8dee6', glassA: '#27445e', glassB: '#3e6282', wallR: 158, glassR: 40, cols: 6, rows: 4, padX: 5, padTop: 18, padBot: 22, metalness: 0.25, louver: true, balcony: false },
    { wall: '#c9b49b', spandrel: '#a98e73', mullion: '#e5d9c9', glassA: '#334d63', glassB: '#4d6f8a', wallR: 224, glassR: 46, cols: 6, rows: 4, padX: 12, padTop: 20, padBot: 24, metalness: 0.04, louver: false, balcony: false, brick: true },
    { wall: '#d8dad5', spandrel: '#bec2bc', mullion: '#64748b', glassA: '#2b4257', glassB: '#44627c', wallR: 230, glassR: 52, cols: 4, rows: 4, padX: 16, padTop: 18, padBot: 30, metalness: 0.02, louver: false, balcony: true },
    { wall: '#b8a99a', spandrel: '#9a8b7c', mullion: '#475569', glassA: '#2a3e50', glassB: '#425d75', wallR: 234, glassR: 56, cols: 5, rows: 4, padX: 14, padTop: 22, padBot: 26, metalness: 0.02, louver: false, balcony: false, brick: true },
    { wall: '#2c3440', spandrel: '#1e242e', mullion: '#526072', glassA: '#1d3b54', glassB: '#315d80', wallR: 132, glassR: 36, cols: 8, rows: 4, padX: 4, padTop: 16, padBot: 20, metalness: 0.38, louver: true, balcony: false },
    { wall: '#858e99', spandrel: '#6c7580', mullion: '#aab3bd', glassA: '#2f495e', glassB: '#486a85', wallR: 216, glassR: 90, cols: 6, rows: 4, padX: 8, padTop: 12, padBot: 54, metalness: 0.22, louver: false, balcony: false, corrugated: true }
  ];

  const st = styles[slot] || styles[1];

  ctx.fillStyle = st.wall;
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = `rgb(${st.wallR},${st.wallR},${st.wallR})`;
  rctx.fillRect(0, 0, S, S);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, S, S);
  if (bctx) {
    bctx.fillStyle = 'rgb(160,160,160)';
    bctx.fillRect(0, 0, S, S);
  }

  if (st.corrugated) {
    const step = Math.max(3, Math.round(8 * sc));
    for (let x = 0; x < S; x += step) {
      ctx.fillStyle = (x / step) % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, 0, Math.max(1, step >> 1), S);
    }
  } else if (st.brick) {
    const rowStep = Math.max(4, Math.round(12 * sc));
    ctx.fillStyle = 'rgba(0,0,0,0.07)';
    for (let y = 0; y < S; y += rowStep) {
      ctx.fillRect(0, y, S, 1);
    }
  }

  const cellW = S / st.cols;
  const cellH = S / st.rows;
  const padX = Math.max(1, st.padX * sc);
  const padTop = Math.max(2, st.padTop * sc);
  const padBot = Math.max(3, st.padBot * sc);

  for (let r = 0; r < st.rows; r++) {
    const y0 = r * cellH;
    ctx.fillStyle = st.spandrel;
    ctx.fillRect(0, y0, S, padTop);
    ctx.fillRect(0, y0 + cellH - padBot, S, padBot);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y0, S, Math.max(1, Math.round(2 * sc)));
    if (bctx) {
      bctx.fillStyle = 'rgb(205,205,205)';
      bctx.fillRect(0, y0, S, padTop);
      bctx.fillRect(0, y0 + cellH - padBot, S, padBot);
    }
  }

  for (let r = 0; r < st.rows; r++) {
    for (let c = 0; c < st.cols; c++) {
      const x = c * cellW + padX;
      const y = r * cellH + padTop;
      const w = Math.max(2, cellW - padX * 2);
      const h = Math.max(2, cellH - padTop - padBot);

      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, st.glassB);
      grad.addColorStop(0.55, st.glassA);
      grad.addColorStop(1, '#142334');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      if (rand() < 0.38) {
        ctx.fillStyle = 'rgba(200, 215, 230, 0.12)';
        ctx.fillRect(x + 1, y + 1, w - 2, h * (0.28 + rand() * 0.35));
      }

      ctx.strokeStyle = st.mullion;
      ctx.lineWidth = Math.max(1, 2 * sc);
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      if (w > 22) {
        ctx.fillStyle = st.mullion;
        ctx.fillRect(x + w * 0.5 - 0.5, y, Math.max(1, 1.5 * sc), h);
      }

      rctx.fillStyle = `rgb(${st.glassR},${st.glassR},${st.glassR})`;
      rctx.fillRect(x + 1, y + 1, w - 2, h - 2);

      if (bctx) {
        bctx.fillStyle = 'rgb(76,76,76)';
        bctx.fillRect(x + 1, y + 1, w - 2, h - 2);
      }

      if (st.balcony) {
        const railH = Math.round(h * 0.34);
        const railY = y + h - railH;
        ctx.fillStyle = 'rgba(220, 226, 232, 0.72)';
        ctx.fillRect(x - 1, railY, w + 2, Math.max(1.5, 3 * sc));
        ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
        ctx.fillRect(x, railY + 2, w, Math.max(1, railH - 2));
      }

      if (st.louver) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.35)';
        ctx.fillRect(x - 1, y - 2 * sc, w + 2, Math.max(1.5, 3 * sc));
      }

      const litProb = slot <= 1 || slot === 6 ? 0.56 : 0.44;
      if (rand() < litProb) {
        const warm = rand();
        const eCol = warm < 0.65 ? '#ffcf86' : warm < 0.88 ? '#ffe9bd' : '#b8deff';
        const eGrad = ectx.createLinearGradient(x, y, x, y + h);
        eGrad.addColorStop(0, eCol);
        eGrad.addColorStop(1, '#7a5a2d');
        ectx.fillStyle = eGrad;
        ectx.fillRect(x + 1, y + 1, w - 2, h - 2);
        if (w > 22) {
          ectx.fillStyle = '#000000';
          ectx.fillRect(x + w * 0.5 - 0.5, y, Math.max(1, 1.5 * sc), h);
        }
      }
    }
  }

  return {
    map: finalizeTexture(colC, aniso, { srgb: true }),
    roughnessMap: finalizeTexture(rghC, aniso, { srgb: false }),
    bumpMap: bmpC ? finalizeTexture(bmpC, aniso, { srgb: false }) : null,
    emissiveMap: finalizeTexture(emiC, aniso, { srgb: true }),
    metalness: st.metalness
  };
}

function buildGroundFloorSet(aniso, size) {
  const S = size;
  const sc = S / 512;
  const colC = makeCanvas(S);
  const rghC = makeCanvas(S);
  const emiC = makeCanvas(S);
  const ctx = colC.getContext('2d');
  const rctx = rghC.getContext('2d');
  const ectx = emiC.getContext('2d');
  const rand = mulberry32(4242);

  ctx.fillStyle = '#2d333d';
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = 'rgb(165,165,165)';
  rctx.fillRect(0, 0, S, S);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, S, S);

  const bays = 4;
  const bw = S / bays;
  for (let i = 0; i < bays; i++) {
    const x = i * bw + 10 * sc;
    const y = 52 * sc;
    const w = bw - 20 * sc;
    const h = S - 76 * sc;

    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#1f364d');
    g.addColorStop(0.6, '#2a4054');
    g.addColorStop(1, '#3d362c');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    const signColors = ['#1e3a5f', '#3b2f4a', '#26463b', '#4a3426'];
    ctx.fillStyle = signColors[i % signColors.length];
    ctx.fillRect(x - 1, 16 * sc, w + 2, 24 * sc);

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = Math.max(1, 3 * sc);
    ctx.strokeRect(x, y, w, h);

    rctx.fillStyle = 'rgb(28,28,28)';
    rctx.fillRect(x + 1, y + 1, w - 2, h - 2);

    if (rand() < 0.78) {
      const eg = ectx.createLinearGradient(x, y, x, y + h);
      eg.addColorStop(0, '#ffd494');
      eg.addColorStop(1, '#b87c35');
      ectx.fillStyle = eg;
      ectx.fillRect(x + 2, y + 2, w - 4, h - 4);
      ectx.fillStyle = '#e0f2fe';
      ectx.fillRect(x + 10 * sc, 22 * sc, w - 20 * sc, 10 * sc);
    }
  }

  return {
    map: finalizeTexture(colC, aniso, { srgb: true }),
    roughnessMap: finalizeTexture(rghC, aniso, { srgb: false }),
    emissiveMap: finalizeTexture(emiC, aniso, { srgb: true })
  };
}

function buildRoadAsphaltTextures(aniso, size, useBump) {
  const S = size;
  const sc = S / 512;
  const colC = makeCanvas(S);
  const ctx = colC.getContext('2d');

  // Instant ImageData asphalt grain tile repeated across canvas (no 16,000 fillRect loop!)
  const grainTile = makeGrainPatternCanvas(777, 46, 49, 54, 24);
  ctx.fillStyle = ctx.createPattern(grainTile, 'repeat');
  ctx.fillRect(0, 0, S, S);

  const drawTrack = (cx) => {
    const rw = 26 * sc;
    const g = ctx.createLinearGradient(cx - rw, 0, cx + rw, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(10,14,20,0.24)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - rw, 0, rw * 2, S);
  };
  drawTrack(S * 0.25);
  drawTrack(S * 0.75);

  ctx.fillStyle = 'rgba(235, 240, 246, 0.85)';
  ctx.fillRect(10 * sc, 0, Math.max(2, 7 * sc), S);
  ctx.fillRect(S - 17 * sc, 0, Math.max(2, 7 * sc), S);

  ctx.fillStyle = '#eab308';
  ctx.fillRect(S * 0.5 - 9 * sc, 0, Math.max(2, 5 * sc), S);
  ctx.fillRect(S * 0.5 + 4 * sc, 0, Math.max(2, 5 * sc), S);

  ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
  const dashStep = 128 * sc;
  const dashLen = 62 * sc;
  for (const dx of [S * 0.25, S * 0.75]) {
    for (let y = 24 * sc; y < S; y += dashStep) {
      ctx.fillRect(dx - 3 * sc, y, Math.max(2, 6 * sc), dashLen);
    }
  }

  let bumpMap = null;
  if (useBump) {
    const bmpTile = makeGrainPatternCanvas(778, 128, 128, 128, 60);
    bumpMap = finalizeTexture(bmpTile, aniso, { srgb: false });
  }

  return {
    map: finalizeTexture(colC, aniso, { srgb: true }),
    bumpMap
  };
}

function buildSidewalkTexture(aniso, size, withCycleway) {
  const S = size;
  const sc = S / 512;
  const colC = makeCanvas(S);
  const ctx = colC.getContext('2d');
  const rand = mulberry32(withCycleway ? 992 : 991);

  ctx.fillStyle = '#8b929c';
  ctx.fillRect(0, 0, S, S);

  const tile = Math.max(12, Math.round(32 * sc));
  for (let y = 0; y < S; y += tile) {
    for (let x = 0; x < S; x += tile) {
      const d = Math.floor((rand() - 0.5) * 16);
      ctx.fillStyle = `rgb(${138 + d},${143 + d},${150 + d})`;
      ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
    }
  }

  ctx.fillStyle = '#b4bcc6';
  ctx.fillRect(0, 0, 44 * sc, S);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(44 * sc, 0, Math.max(1, 3 * sc), S);

  if (withCycleway) {
    ctx.fillStyle = '#9c4338';
    ctx.fillRect(S * 0.52, 0, S * 0.42, S);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(S * 0.52, 0, Math.max(2, 5 * sc), S);
    ctx.fillRect(S * 0.94 - 5 * sc, 0, Math.max(2, 5 * sc), S);
    for (let y = 20 * sc; y < S; y += 96 * sc) {
      ctx.fillRect(S * 0.73 - 2 * sc, y, Math.max(1.5, 4 * sc), 44 * sc);
    }
  }

  return {
    map: finalizeTexture(colC, aniso, { srgb: true }),
    bumpMap: null
  };
}

function buildRailTexture(aniso, size) {
  const S = size;
  const sc = S / 512;
  const colC = makeCanvas(S);
  const ctx = colC.getContext('2d');

  const ballastTile = makeGrainPatternCanvas(551, 90, 86, 80, 46);
  ctx.fillStyle = ctx.createPattern(ballastTile, 'repeat');
  ctx.fillRect(0, 0, S, S);

  const trackCenters = [S * 0.16, S * 0.39, S * 0.61, S * 0.84];
  const sleeperStep = Math.max(8, Math.round(20 * sc));
  for (const tc of trackCenters) {
    ctx.fillStyle = '#75716b';
    for (let y = 0; y < S; y += sleeperStep) {
      ctx.fillRect(tc - 34 * sc, y, 68 * sc, Math.max(3, 8 * sc));
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(tc - 22 * sc, 0, Math.max(2, 5 * sc), S);
    ctx.fillRect(tc + 17 * sc, 0, Math.max(2, 5 * sc), S);
  }

  return finalizeTexture(colC, aniso, { srgb: true });
}

function buildRooftopTexture(aniso) {
  const S = 128;
  const colC = makeCanvas(S);
  const ctx = colC.getContext('2d');
  const tile = makeGrainPatternCanvas(808, 114, 118, 124, 30);
  ctx.fillStyle = ctx.createPattern(tile, 'repeat');
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.22)';
  ctx.lineWidth = 1;
  for (let p = 0; p < S; p += 32) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, S);
    ctx.moveTo(0, p);
    ctx.lineTo(S, p);
    ctx.stroke();
  }
  return finalizeTexture(colC, aniso, { srgb: true });
}

function buildWaterNormalMap(aniso) {
  const S = 64;
  const c = makeCanvas(S);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;

  for (let y = 0; y < S; y++) {
    const v = (y / S) * Math.PI * 2;
    for (let x = 0; x < S; x++) {
      const u = (x / S) * Math.PI * 2;
      const dx = Math.cos(u * 4 + v * 2) * 0.35 + Math.cos(u * 9 - v * 5) * 0.22;
      const dy = Math.sin(u * 3 + v * 6) * 0.35 + Math.cos(u * 6 + v * 11) * 0.22;
      const nx = dx * 0.45;
      const ny = dy * 0.45;
      const nz = Math.sqrt(Math.max(0.01, 1 - nx * nx - ny * ny));
      const i = (y * S + x) * 4;
      d[i] = Math.round((nx * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(c, aniso, { srgb: false });
}

export function createProceduralTextures(renderer, profile = { isMobile: false }) {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const aniso = Math.min(profile.isMobile ? 4 : 8, maxAniso || 4);
  const facadeSize = profile.isMobile ? 128 : 256;
  const roadSize = profile.isMobile ? 256 : 512;
  const useBump = !profile.isMobile;

  const facades = [];
  for (let slot = 0; slot < 8; slot++) {
    facades.push(buildFacadeSlotSet(slot, aniso, facadeSize, useBump));
  }

  return {
    facades,
    groundFloor: buildGroundFloorSet(aniso, facadeSize),
    asphalt: buildRoadAsphaltTextures(aniso, roadSize, useBump),
    sidewalk: buildSidewalkTexture(aniso, facadeSize, false),
    sidewalkCycle: buildSidewalkTexture(aniso, facadeSize, true),
    rail: buildRailTexture(aniso, facadeSize),
    rooftop: buildRooftopTexture(aniso),
    waterNormal: buildWaterNormalMap(aniso)
  };
}
