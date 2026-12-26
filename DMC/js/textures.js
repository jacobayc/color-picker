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

  // Authentic bright modern Sangam DMC Korean architectural palette (zero muddy dark boxes!)
  const styles = [
    // 0: High-tech DMC Azure Glass Curtain-Wall Tower (SBS/MBC/IT Tower style)
    { wall: '#c7d8e8', spandrel: '#88aac7', mullion: '#e8eff7', glassA: '#4385b8', glassB: '#7bc0eb', glassDeep: '#24527a', wallR: 92, glassR: 18, cols: 8, rows: 4, padX: 3, padTop: 10, padBot: 14, metalness: 0.42, envBoost: 1.55, louver: false, balcony: false, glassTower: true },
    // 1: Sleek Silver-Titanium Media Office Curtain Wall
    { wall: '#aebcc9', spandrel: '#6e8196', mullion: '#dde5ef', glassA: '#366894', glassB: '#66a2cf', glassDeep: '#1d3e5e', wallR: 105, glassR: 20, cols: 8, rows: 4, padX: 3, padTop: 12, padBot: 16, metalness: 0.38, envBoost: 1.45, louver: false, balcony: false, glassTower: true },
    // 2: Bright White-Silver Composite Media Center with Horizontal Louvers
    { wall: '#dfe5ec', spandrel: '#c3cdd8', mullion: '#f1f5f9', glassA: '#3b739e', glassB: '#6ba7d1', glassDeep: '#214563', wallR: 135, glassR: 24, cols: 6, rows: 4, padX: 5, padTop: 16, padBot: 18, metalness: 0.28, envBoost: 1.35, louver: true, balcony: false, glassTower: true },
    // 3: Bright Seoul Warm Limestone / Cream Stone Office Tower
    { wall: '#e3d8c9', spandrel: '#cbbba6', mullion: '#f3ece2', glassA: '#3d6382', glassB: '#6a94b5', glassDeep: '#233f57', wallR: 198, glassR: 32, cols: 6, rows: 4, padX: 10, padTop: 18, padBot: 20, metalness: 0.08, envBoost: 1.1, louver: false, balcony: false, stone: true },
    // 4: Sangam World Cup Park Bright Ivory Korean Apartments (clean white + glass balconies)
    { wall: '#eef1ee', spandrel: '#d6ddd9', mullion: '#94a3b8', glassA: '#3d6785', glassB: '#6da0c2', glassDeep: '#244359', wallR: 214, glassR: 38, cols: 4, rows: 4, padX: 14, padTop: 16, padBot: 26, metalness: 0.04, envBoost: 1.0, louver: false, balcony: true, accentBar: '#7eb8a8' },
    // 5: Bright Modern Korean Neighborhood Commercial/Residential (warm sandstone & crisp frames)
    { wall: '#ded4c8', spandrel: '#c6b8a8', mullion: '#64748b', glassA: '#3d607a', glassB: '#6690ad', glassDeep: '#243d52', wallR: 218, glassR: 42, cols: 5, rows: 4, padX: 12, padTop: 20, padBot: 22, metalness: 0.05, envBoost: 1.0, louver: false, balcony: false, stone: true },
    // 6: Contemporary Gunmetal & Sky-Mirror Steel Office Tower (bright reflections, not flat black!)
    { wall: '#5c6d80', spandrel: '#435263', mullion: '#b4c2d1', glassA: '#3b79ab', glassB: '#70b2e0', glassDeep: '#1e4669', wallR: 98, glassR: 20, cols: 8, rows: 4, padX: 3, padTop: 12, padBot: 16, metalness: 0.45, envBoost: 1.55, louver: true, balcony: false, glassTower: true },
    // 7: Modern Silver-White Architectural Facility / Station Hall
    { wall: '#cfd7e0', spandrel: '#b0bac7', mullion: '#e8edf3', glassA: '#467ca6', glassB: '#76b0d9', glassDeep: '#254a69', wallR: 168, glassR: 44, cols: 6, rows: 4, padX: 7, padTop: 12, padBot: 46, metalness: 0.28, envBoost: 1.25, louver: false, balcony: false, corrugated: true },
  ];

  const st = styles[slot] || styles[1];

  ctx.fillStyle = st.wall;
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = `rgb(${st.wallR},${st.wallR},${st.wallR})`;
  rctx.fillRect(0, 0, S, S);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, S, S);
  if (bctx) {
    bctx.fillStyle = 'rgb(168,168,168)';
    bctx.fillRect(0, 0, S, S);
  }

  // Subtle architectural panel seams / stone blocks / corrugated ribs
  if (st.corrugated) {
    const step = Math.max(4, Math.round(10 * sc));
    for (let x = 0; x < S; x += step) {
      ctx.fillStyle = (x / step) % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(30,41,59,0.08)';
      ctx.fillRect(x, 0, Math.max(1, step >> 1), S);
    }
  } else if (st.stone) {
    const rowStep = Math.max(8, Math.round(18 * sc));
    ctx.fillStyle = 'rgba(45, 55, 72, 0.08)';
    for (let y = 0; y < S; y += rowStep) {
      ctx.fillRect(0, y, S, 1);
    }
    const colStep = Math.max(16, Math.round(48 * sc));
    for (let x = 0; x < S; x += colStep) {
      ctx.fillRect(x, 0, 1, S);
    }
  }

  const cellW = S / st.cols;
  const cellH = S / st.rows;
  const padX = Math.max(1, st.padX * sc);
  const padTop = Math.max(2, st.padTop * sc);
  const padBot = Math.max(3, st.padBot * sc);

  // Horizontal architectural floor slabs & spandrel bands
  for (let r = 0; r < st.rows; r++) {
    const y0 = r * cellH;
    ctx.fillStyle = st.spandrel;
    ctx.fillRect(0, y0, S, padTop);
    ctx.fillRect(0, y0 + cellH - padBot, S, padBot);
    // Crisp sunlit top highlight + underside slab shadow
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, y0 + padTop - 2 * sc, S, Math.max(1, 2 * sc));
    ctx.fillStyle = 'rgba(15,23,42,0.24)';
    ctx.fillRect(0, y0, S, Math.max(1, 2.5 * sc));

    if (st.accentBar && r === 0) {
      ctx.fillStyle = st.accentBar;
      ctx.fillRect(0, y0 + 2 * sc, S, Math.max(3, 6 * sc));
    }

    if (bctx) {
      bctx.fillStyle = 'rgb(225,225,225)';
      bctx.fillRect(0, y0, S, padTop);
      bctx.fillRect(0, y0 + cellH - padBot, S, padBot);
    }
  }

  // Crisp architectural windows with sky reflections, interior depth & sharp aluminum mullions
  for (let r = 0; r < st.rows; r++) {
    for (let c = 0; c < st.cols; c++) {
      const x = c * cellW + padX;
      const y = r * cellH + padTop;
      const w = Math.max(2, cellW - padX * 2);
      const h = Math.max(2, cellH - padTop - padBot);

      // Sky-reflecting glass vertical gradient
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, st.glassB);
      grad.addColorStop(0.52, st.glassA);
      grad.addColorStop(1, st.glassDeep);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // Crisp diagonal sky/cloud reflection sheen across glass panes
      if (st.glassTower || rand() < 0.55) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        ctx.fillStyle = 'rgba(232, 246, 255, 0.20)';
        ctx.beginPath();
        ctx.moveTo(x - w * 0.1, y);
        ctx.lineTo(x + w * 0.55, y);
        ctx.lineTo(x + w * 0.15, y + h);
        ctx.lineTo(x - w * 0.35, y + h);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Subtle interior office ceiling light / Venetian blind variation
      if (rand() < 0.42) {
        ctx.fillStyle = 'rgba(241, 245, 249, 0.18)';
        ctx.fillRect(x + 2, y + 2, w - 4, h * (0.22 + rand() * 0.28));
      } else if (rand() < 0.32) {
        ctx.fillStyle = 'rgba(255, 244, 214, 0.14)';
        ctx.fillRect(x + 2, y + h * 0.1, w - 4, h * 0.22);
      }

      // Recessed top window shadow for 3D depth
      ctx.fillStyle = 'rgba(10, 20, 35, 0.28)';
      ctx.fillRect(x, y, w, Math.max(2, 4 * sc));

      // Sharp aluminum mullions & transoms
      ctx.strokeStyle = st.mullion;
      ctx.lineWidth = Math.max(1.2, 2.4 * sc);
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      if (w > 24) {
        ctx.fillStyle = st.mullion;
        ctx.fillRect(x + w * 0.5 - 1, y, Math.max(1.5, 2 * sc), h);
      }
      if (st.glassTower && h > 36) {
        ctx.fillStyle = 'rgba(226, 236, 245, 0.55)';
        ctx.fillRect(x, y + h * 0.62, w, Math.max(1, 1.5 * sc));
      }

      rctx.fillStyle = `rgb(${st.glassR},${st.glassR},${st.glassR})`;
      rctx.fillRect(x + 1, y + 1, w - 2, h - 2);

      if (bctx) {
        bctx.fillStyle = 'rgb(64,64,64)';
        bctx.fillRect(x + 1, y + 1, w - 2, h - 2);
      }

      // Korean apartment glass balustrade balcony
      if (st.balcony) {
        const railH = Math.round(h * 0.34);
        const railY = y + h - railH;
        ctx.fillStyle = 'rgba(241, 245, 249, 0.90)';
        ctx.fillRect(x - 2, railY, w + 4, Math.max(2, 4 * sc));
        ctx.fillStyle = 'rgba(71, 110, 145, 0.42)';
        ctx.fillRect(x, railY + 3 * sc, w, Math.max(1, railH - 3 * sc));
      }

      // Exterior metallic sun-shading fin/louver
      if (st.louver) {
        ctx.fillStyle = 'rgba(241, 245, 249, 0.62)';
        ctx.fillRect(x - 1, y - 2 * sc, w + 2, Math.max(2, 3.5 * sc));
      }

      // Warm & cool night window illumination map
      const litProb = slot <= 1 || slot === 6 ? 0.58 : 0.46;
      if (rand() < litProb) {
        const warm = rand();
        const eCol = warm < 0.62 ? '#ffd28e' : warm < 0.86 ? '#ffebc4' : '#bce2ff';
        const eGrad = ectx.createLinearGradient(x, y, x, y + h);
        eGrad.addColorStop(0, eCol);
        eGrad.addColorStop(1, '#856434');
        ectx.fillStyle = eGrad;
        ectx.fillRect(x + 1, y + 1, w - 2, h - 2);
        if (w > 24) {
          ectx.fillStyle = '#000000';
          ectx.fillRect(x + w * 0.5 - 1, y, Math.max(1.5, 2 * sc), h);
        }
      }
    }
  }

  return {
    map: finalizeTexture(colC, aniso, { srgb: true }),
    roughnessMap: finalizeTexture(rghC, aniso, { srgb: false }),
    bumpMap: bmpC ? finalizeTexture(bmpC, aniso, { srgb: false }) : null,
    emissiveMap: finalizeTexture(emiC, aniso, { srgb: true }),
    metalness: st.metalness,
    envBoost: st.envBoost || 1.0,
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

  // Clean bright Korean granite ground-floor podium & columns (not pitch-black!)
  ctx.fillStyle = '#adb7c4';
  ctx.fillRect(0, 0, S, S);
  // Subtle granite stone horizontal joints
  ctx.fillStyle = 'rgba(45, 55, 72, 0.14)';
  for (let y = 0; y < S; y += Math.round(32 * sc)) {
    ctx.fillRect(0, y, S, 2);
  }
  rctx.fillStyle = 'rgb(140,140,140)';
  rctx.fillRect(0, 0, S, S);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, S, S);

  const bays = 4;
  const bw = S / bays;
  const fasciaStyles = [
    { bg: '#0c4a6e', accent: '#38bdf8' }, // Modern cafe / tech lobby
    { bg: '#1e3a5f', accent: '#f8fafc' }, // Media office entrance
    { bg: '#115e59', accent: '#5eead4' }, // Convenience / bakery
    { bg: '#334155', accent: '#fbbf24' }, // Modern retail
  ];

  for (let i = 0; i < bays; i++) {
    const x = i * bw + 10 * sc;
    const y = 66 * sc;
    const w = bw - 20 * sc;
    const h = S - 82 * sc;

    // Bright reflective double-height lobby / retail storefront glass
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#5a94bf');
    g.addColorStop(0.45, '#3b6d94');
    g.addColorStop(1, '#4f4638');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    // Diagonal glass reflection
    ctx.fillStyle = 'rgba(235, 248, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(x + 4 * sc, y);
    ctx.lineTo(x + w * 0.45, y);
    ctx.lineTo(x + w * 0.18, y + h);
    ctx.lineTo(x + 4 * sc, y + h);
    ctx.closePath();
    ctx.fill();

    // Korean retail signage fascia band above shopfront
    const fs = fasciaStyles[i % fasciaStyles.length];
    ctx.fillStyle = fs.bg;
    ctx.fillRect(x - 2, 16 * sc, w + 4, 38 * sc);
    ctx.fillStyle = fs.accent;
    ctx.fillRect(x + 12 * sc, 29 * sc, w * 0.56, 11 * sc);

    // Brushed steel shopfront frame & doorway mullion
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = Math.max(1.5, 3 * sc);
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x + w * 0.5 - 1.5 * sc, y, 3 * sc, h);

    rctx.fillStyle = 'rgb(20,20,20)';
    rctx.fillRect(x + 1, y + 1, w - 2, h - 2);

    if (rand() < 0.85) {
      const eg = ectx.createLinearGradient(x, y, x, y + h);
      eg.addColorStop(0, '#ffd89c');
      eg.addColorStop(1, '#c4863b');
      ectx.fillStyle = eg;
      ectx.fillRect(x + 2, y + 2, w - 4, h - 4);
      ectx.fillStyle = '#e0f2fe';
      ectx.fillRect(x + 12 * sc, 28 * sc, w * 0.56, 12 * sc);
    }
  }

  return {
    map: finalizeTexture(colC, aniso, { srgb: true }),
    roughnessMap: finalizeTexture(rghC, aniso, { srgb: false }),
    emissiveMap: finalizeTexture(emiC, aniso, { srgb: true }),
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
  const S = 256;
  const colC = makeCanvas(S);
  const ctx = colC.getContext('2d');
  const tile = makeGrainPatternCanvas(808, 174, 180, 188, 22);
  ctx.fillStyle = ctx.createPattern(tile, 'repeat');
  ctx.fillRect(0, 0, S, S);
  // Crisp architectural precast roof slab seams
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.24)';
  ctx.lineWidth = 2;
  for (let p = 0; p < S; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, S);
    ctx.moveTo(0, p);
    ctx.lineTo(S, p);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  for (let p = 2; p < S; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, S);
    ctx.moveTo(0, p);
    ctx.lineTo(S, p);
    ctx.stroke();
  }
  // Subtle gravel/waterproofing membrane aggregate bands
  ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
  ctx.fillRect(8, 8, 48, 48);
  ctx.fillRect(136, 136, 48, 48);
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
  const aniso = Math.min(profile.isMobile ? 8 : 16, maxAniso || 4);
  const facadeSize = 512;
  const useBump = true;

  const facades = [];
  for (let slot = 0; slot < 8; slot++) {
    facades.push(buildFacadeSlotSet(slot, aniso, facadeSize, useBump));
  }

  return {
    facades,
    groundFloor: buildGroundFloorSet(aniso, facadeSize),
    rooftop: buildRooftopTexture(aniso),
  };
}

