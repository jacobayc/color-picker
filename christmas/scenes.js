/* scenes.js — 크리스마스 4장면 레지스트리 & 프리베이크드 조명/지연 베이크(Lazy Bake)
 *  0: livingroom — 벽난로 거실 (실내, 3D 원근, 불꽃/불티/마루 반사/머그컵 김)
 *  1: plaza      — 눈 내리는 유럽 광장 (야외, 목조 상점/가스 가로등/코블스톤 반사/함박눈)
 *  2: aurora     — 북극 오로라 설원 산장 (오로라 커튼/통나무 산장/굴뚝 연기/얼어붙은 호수 반사)
 *  3: train      — 심야 특급열차 창가 (객실 원근/패럴랙스 설원 숲/브라스 램프/코코아 김) */
(() => {
  'use strict';

  const W = 200;
  const H = 86;
  const N_PIX = W * H;
  const N_BULBS = 88;

  const EDGE_SLASH = 18;
  const EDGE_BSLASH = 19;
  const EDGE_PIPE = 20;
  const EDGE_UNDER = 21;

  const BULB_PALETTE = [
    [255, 214, 108], // 웜 골드
    [255, 76, 72],   // 루비 레드
    [90, 238, 148],  // 에메랄드
    [106, 198, 255], // 크리스탈 블루
    [255, 162, 74],  // 앰버
  ];

  const WARM_PALETTE = [
    [255, 224, 138],
    [255, 192, 96],
    [255, 238, 178],
    [255, 166, 76],
  ];

  function makeRng(seedInit) {
    let s = seedInit >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function hash2(x, y) {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  function noise2(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
  }

  function computeEdges(albedoRGB, matBuf, skipMats, threshold = 145) {
    const edgeGlyph = new Uint8Array(N_PIX);
    const lumAt = (x, y) => {
      const o = (y * W + x) * 3;
      return 0.299 * albedoRGB[o] + 0.587 * albedoRGB[o + 1] + 0.114 * albedoRGB[o + 2];
    };
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const idx = y * W + x;
        if (skipMats.has(matBuf[idx])) continue;
        const gx =
          -lumAt(x - 1, y - 1) - 2 * lumAt(x - 1, y) - lumAt(x - 1, y + 1) +
          lumAt(x + 1, y - 1) + 2 * lumAt(x + 1, y) + lumAt(x + 1, y + 1);
        const gy =
          -lumAt(x - 1, y - 1) - 2 * lumAt(x, y - 1) - lumAt(x + 1, y - 1) +
          lumAt(x - 1, y + 1) + 2 * lumAt(x, y + 1) + lumAt(x + 1, y + 1);
        if (Math.hypot(gx, gy) > threshold) {
          const deg = ((Math.atan2(gy, gx) * 180) / Math.PI + 180) % 180;
          if (deg < 22 || deg >= 158) edgeGlyph[idx] = EDGE_PIPE;
          else if (deg >= 68 && deg < 112) edgeGlyph[idx] = EDGE_UNDER;
          else if (deg >= 22 && deg < 68) edgeGlyph[idx] = EDGE_BSLASH;
          else edgeGlyph[idx] = EDGE_SLASH;
        }
      }
    }
    return edgeGlyph;
  }

  function addGlow(frameRGB, cx, cy, r, g, b, radius, crossBoost = 1.0) {
    const y0 = Math.max(0, cy - radius);
    const y1 = Math.min(H - 1, cy + radius);
    const x0 = Math.max(0, cx - radius);
    const x1 = Math.min(W - 1, cx + radius);
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > radius * radius) continue;
        let w = Math.exp(-d2 / (radius * 0.85 + 0.45)) * 0.5;
        if (dx === 0 || dy === 0) {
          w += (0.58 * crossBoost) / (Math.abs(dx) + Math.abs(dy) + 0.72);
        }
        const o = (y * W + x) * 3;
        frameRGB[o] += r * w;
        frameRGB[o + 1] += g * w;
        frameRGB[o + 2] += b * w;
      }
    }
  }

  function makeNoteTime(NOTE_T, fallbackStart, i) {
    return i < NOTE_T.length ? NOTE_T[i] : fallbackStart + i * 0.35;
  }

  function buildTreeBulbs(rand, NOTE_T, fallbackStart, opts) {
    const {
      startIdx = 0,
      count = 88,
      cx = 0.494,
      yBottom = 0.728,
      yTop = 0.166,
      wTop = 0.016,
      wRange = 0.194,
      swirls = 7.8,
      phase0 = 1.4,
      palette = BULB_PALETTE,
    } = opts;
    const out = [];
    for (let j = 0; j < count; j++) {
      const i = startIdx + j;
      const frac = (j + 0.5) / count;
      const vy = yBottom - frac * (yBottom - yTop);
      const hFromTop = clamp01((vy - (yTop - 0.03)) / (yBottom - yTop + 0.05));
      const maxHalfW = wTop + hFromTop * wRange;
      const ang = frac * swirls * Math.PI * 2 + phase0;
      const vx = cx + Math.sin(ang) * maxHalfW * 0.88 + (rand() - 0.5) * 0.01;
      out.push({
        x: Math.max(3, Math.min(W - 4, Math.round(vx * (W - 1)))),
        y: Math.max(3, Math.min(H - 4, Math.round(vy * (H - 1)))),
        u: vx,
        v: vy,
        col: palette[i % palette.length],
        phase: rand() * Math.PI * 2,
        tOn: makeNoteTime(NOTE_T, fallbackStart, i),
      });
    }
    return out;
  }

  // =========================================================================
  // SCENE 0: 벽난로 거실 (Cozy Fireplace Living Room) — 원형 보존
  // =========================================================================
  function createLivingRoomScene(SCORE, NOTE_T) {
    const ORNAMENTS = [
      [0.478, 0.25, [225, 42, 46]], [0.515, 0.29, [242, 198, 72]],
      [0.455, 0.35, [232, 238, 248]], [0.535, 0.37, [225, 42, 46]],
      [0.492, 0.42, [242, 198, 72]], [0.432, 0.47, [225, 42, 46]],
      [0.558, 0.48, [232, 238, 248]], [0.468, 0.54, [242, 198, 72]],
      [0.528, 0.56, [225, 42, 46]], [0.408, 0.61, [242, 198, 72]],
      [0.585, 0.62, [225, 42, 46]], [0.452, 0.67, [232, 238, 248]],
      [0.545, 0.68, [242, 198, 72]], [0.495, 0.63, [225, 42, 46]],
    ];

    let data = null;

    function buildAndBake() {
      const rand = makeRng(20251224);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const normalXYZ = new Float32Array(N_PIX * 3);
      const aoBuf = new Float32Array(N_PIX);
      const matBuf = new Uint8Array(N_PIX);

      const floorY = 0.725;
      const ceilY = 0.085;
      const stockings = [
        [0.085, [198, 38, 44], [242, 232, 214]],
        [0.145, [34, 132, 58], [242, 232, 214]],
        [0.205, [188, 42, 48], [240, 208, 114]],
      ];
      const berries = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        berries.push([0.145 + 0.045 * Math.cos(a), 0.265 + 0.075 * Math.sin(a)]);
      }
      const tiers = [
        [0.132, 0.235, 0.006, 0.058],
        [0.200, 0.318, 0.022, 0.090],
        [0.275, 0.408, 0.040, 0.124],
        [0.355, 0.495, 0.060, 0.156],
        [0.435, 0.582, 0.082, 0.186],
        [0.515, 0.665, 0.102, 0.212],
        [0.592, 0.748, 0.120, 0.232],
      ];
      const gifts = [
        { x0: 0.340, x1: 0.410, y0: 0.752, y1: 0.855, c: [198, 38, 46], r: [250, 212, 82] },
        { x0: 0.418, x1: 0.472, y0: 0.776, y1: 0.865, c: [38, 102, 186], r: [238, 242, 250] },
        { x0: 0.496, x1: 0.568, y0: 0.746, y1: 0.862, c: [34, 138, 70], r: [232, 54, 52] },
        { x0: 0.576, x1: 0.635, y0: 0.782, y1: 0.860, c: [152, 56, 174], r: [252, 218, 94] },
        { x0: 0.452, x1: 0.498, y0: 0.816, y1: 0.880, c: [218, 152, 44], r: [192, 34, 40] },
      ];

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 0;
          let nx = 0, ny = 0, nz = 1;
          let ao = 1.0;

          const stripe = 0.5 + 0.5 * Math.sin(u * Math.PI * 72);
          const damask = noise2(u * 26, v * 26) * 5;
          let r = 34 + 6 * stripe + damask * 0.4;
          let g = 18 + 3 * stripe + damask * 0.25;
          let b = 21 + 3 * stripe + damask * 0.28;

          if (v >= 0.57 && v < floorY) {
            const slot = Math.abs(Math.sin(u * Math.PI * 15)) < 0.075;
            r = slot ? 22 : 44; g = slot ? 14 : 26; b = slot ? 11 : 18;
            if (v <= 0.585) { r = 68; g = 44; b = 28; ny = -0.5; nz = 0.86; }
          }
          if (v < ceilY) {
            nx = 0; ny = 1; nz = 0.2;
            const beam = Math.abs(Math.sin(((u - 0.5) * 13) / Math.max(0.2, 1.0 - v * 3))) < 0.14;
            r = beam ? 24 : 15; g = beam ? 15 : 10; b = beam ? 14 : 13;
          }
          if (v >= ceilY - 0.012 && v <= ceilY + 0.011) { r = 62; g = 42; b = 30; }

          const wallH = clamp01((floorY - v) / (floorY - ceilY));
          if (u < 0.065 * (1 - wallH * 0.5) && v >= ceilY && v < floorY) { nx = 0.72; nz = 0.69; ao *= 0.78; }
          else if (u > 1 - 0.055 * (1 - wallH * 0.5) && v >= ceilY && v < floorY) { nx = -0.72; nz = 0.69; ao *= 0.78; }

          if (v >= floorY - 0.025 && v < floorY) { r = 54; g = 34; b = 22; ao *= 0.88; }

          if (u >= 0.285 && u <= 0.352 && v >= 0.22 && v <= 0.365) {
            if (u < 0.293 || u > 0.344 || v < 0.236 || v > 0.349) {
              r = 148; g = 112; b = 48;
            } else {
              const pv = (v - 0.236) / 0.113;
              r = pv > 0.62 ? 175 : 28 + 20 * pv;
              g = pv > 0.62 ? 188 : 42 + 25 * pv;
              b = pv > 0.62 ? 215 : 72 + 30 * pv;
            }
          }

          if (v >= floorY) {
            mat = 1; nx = 0; ny = -1; nz = 0.15;
            const depth = Math.max(0.01, clamp01((v - floorY) / (1 - floorY)));
            const pU = (u - 0.5) / (depth + 0.15);
            const seam = Math.abs(Math.sin(pU * 11.5)) < 0.042 || Math.abs(Math.sin(Math.sqrt(depth) * 32.0)) < 0.052;
            const wood = noise2(pU * 15, depth * 30);
            const pVar = ((Math.floor(pU * 3.5) * 13 + Math.floor(depth * 10) * 7) & 3) * 4.5;
            const shade = (0.58 + 0.42 * depth) * (seam ? 0.46 : 1.0);
            r = (50 + 18 * wood + pVar) * shade;
            g = (27 + 10 * wood + pVar * 0.55) * shade;
            b = (16 + 5 * wood + pVar * 0.3) * shade;
          }

          const rugD = Math.pow((u - 0.495) / 0.29, 2) + Math.pow((v - 0.865) / 0.115, 2);
          if (rugD <= 1.0) {
            mat = 0; nx = 0; ny = -1; nz = 0.2;
            const motif = Math.sin(u * 135) * Math.cos(v * 95);
            if (rugD > 0.85) { r = 158; g = 118; b = 48; }
            else if (rugD > 0.77) { r = 30; g = 78; b = 44; }
            else if (motif > 0.26) { r = 132; g = 34; b = 36; }
            else { r = 98; g = 20; b = 26; }
            const tShad = Math.pow((u - 0.495) / 0.18, 2) + Math.pow((v - 0.82) / 0.08, 2);
            if (tShad < 1.0) ao *= 0.62 + 0.38 * tShad;
          }

          if (u >= 0.015 && u <= 0.275 && v >= 0.748 && v <= 0.792) {
            mat = 0; nx = 0; ny = -0.85; nz = 0.52;
            r = v < 0.775 ? 92 : 56; g = v < 0.775 ? 82 : 48; b = v < 0.775 ? 74 : 44;
          }

          if (u >= 0.022 && u <= 0.268 && v >= 0.085 && v <= 0.760) {
            mat = 0;
            const isRightFace = u > 0.242;
            nx = isRightFace ? 0.88 : 0.12; ny = 0; nz = isRightFace ? 0.47 : 0.99;
            const bRow = Math.floor(v * 38);
            const bCol = Math.floor(u * 30 + (bRow % 2) * 0.5);
            const mortar = v * 38 - bRow < 0.13 || u * 30 + (bRow % 2) * 0.5 - bCol < 0.09;
            const bVar = ((bRow * 19 + bCol * 37) % 9) * 3.5;
            const sMul = isRightFace ? 0.64 : 1.0;
            if (mortar) { r = 40 * sMul; g = 34 * sMul; b = 30 * sMul; }
            else { r = (112 + bVar) * sMul; g = (45 + bVar * 0.45) * sMul; b = (33 + bVar * 0.35) * sMul; }
          }

          if (u >= 0.010 && u <= 0.280 && v >= 0.412 && v <= 0.470) {
            nx = 0; ny = v <= 0.428 ? -0.7 : 0; nz = 0.75;
            if (v <= 0.428) { r = 126; g = 80; b = 46; }
            else if (v <= 0.455) { r = 86; g = 48; b = 26; }
            else { r = 44; g = 22; b = 12; ao *= 0.8; }
          }

          if (u >= 0.02 && u <= 0.265 && v >= 0.396 && v <= 0.422) {
            if (Math.abs(v - 0.409 - Math.sin(u * 95) * 0.008) < 0.011) { r = 22; g = 92; b = 36; }
          }

          for (const cx of [0.052, 0.234]) {
            if (Math.abs(u - cx) <= 0.007 && v >= 0.362 && v <= 0.412) { r = 232; g = 216; b = 188; }
            if (Math.abs(u - cx) <= 0.006 && v >= 0.338 && v < 0.362) { mat = 6; r = 255; g = 214; b = 110; }
          }

          const adx = (u - 0.140) / 0.076;
          const ady = (v - 0.585) / 0.076;
          if ((u >= 0.064 && u <= 0.216 && v >= 0.585 && v <= 0.752) || (adx * adx + ady * ady <= 1.0 && v <= 0.585)) {
            mat = 2; r = 12; g = 6; b = 5;
            const log1 = v >= 0.702 && v <= 0.744 && u >= 0.084 && u <= 0.198;
            const log2 = v >= 0.684 && v <= 0.720 && u >= 0.102 && u <= 0.180 && Math.abs((u - 0.140) * 0.8 + (v - 0.702)) < 0.024;
            if (log1 || log2) { r = 46; g = 20; b = 11; }
          }

          const wr = Math.hypot((u - 0.145) / 0.060, (v - 0.265) / 0.096);
          if (wr >= 0.48 && wr <= 1.04) {
            const wn = noise2(u * 92, v * 92);
            r = 18 + 18 * wn; g = 78 + 46 * wn; b = 26 + 16 * wn;
          }
          for (const [bx, by] of berries) {
            if ((u - bx) * (u - bx) + Math.pow((v - by) * 0.65, 2) < 0.00012) { r = 232; g = 34; b = 36; }
          }
          if (u >= 0.125 && u <= 0.165 && v >= 0.346 && v <= 0.384) { r = 212; g = 30; b = 36; }

          for (const [sx, bodyC, cuffC] of stockings) {
            const cuff = Math.abs(u - sx) <= 0.015 && v >= 0.470 && v <= 0.494;
            const leg = Math.abs(u - sx) <= 0.012 && v >= 0.494 && v <= 0.556;
            const foot = u >= sx - 0.012 && u <= sx + 0.024 && v >= 0.536 && v <= 0.566;
            if (leg || foot) { r = bodyC[0]; g = bodyC[1]; b = bodyC[2]; }
            if (cuff) { r = cuffC[0]; g = cuffC[1]; b = cuffC[2]; }
          }

          const winOuter = u >= 0.695 && u <= 0.942 && v >= 0.128 && v <= 0.545;
          const winInner = u >= 0.712 && u <= 0.925 && v >= 0.152 && v <= 0.520;
          const winGlass = winInner && Math.abs(u - 0.818) >= 0.0065 && Math.abs(v - 0.334) >= 0.010;
          if (winGlass) {
            mat = 3;
            const skyT = clamp01((v - 0.152) / 0.368);
            r = 6 + 13 * skyT; g = 12 + 25 * skyT; b = 34 + 56 * skyT;
            const hillFar = 0.425 + 0.024 * Math.sin(u * 24 + 0.8);
            const hillNear = 0.455 + 0.018 * Math.sin(u * 38) + 0.010 * Math.cos(u * 62);
            if (v >= hillFar) { r = 95; g = 118; b = 158; }
            if (v >= hillNear) {
              r = 165 + 32 * (1 - (v - hillNear) * 6);
              g = 184 + 30 * (1 - (v - hillNear) * 6);
              b = 222 + 24 * (1 - (v - hillNear) * 6);
            }
            for (const [px, py, ph] of [[0.748, 0.458, 0.095], [0.785, 0.470, 0.080], [0.890, 0.455, 0.105]]) {
              if (v >= py - ph && v <= py && Math.abs(u - px) <= ((v - (py - ph)) / ph) * 0.022) {
                r = 14; g = 32; b = 46;
              }
            }
            const mDist = Math.hypot((u - 0.878) / 0.020, (v - 0.214) / 0.036);
            const moonCut = Math.hypot((u - 0.888) / 0.018, (v - 0.205) / 0.032) <= 1.0;
            if (mDist <= 1.0 && !moonCut) { r = 252; g = 246; b = 204; }
            else if (mDist < 2.8) {
              const mh = Math.exp(-mDist * 0.9) * 0.35;
              r += mh * 90; g += mh * 105; b += mh * 140;
            } else if (v < 0.38 && hash2(Math.floor(u * 180), Math.floor(v * 90)) > 0.991) {
              r = 225; g = 236; b = 255;
            }
            const edgeD = Math.min(u - 0.712, 0.925 - u, v - 0.152, 0.520 - v);
            if (edgeD < 0.014) {
              const frost = (1 - edgeD / 0.014) * 0.38;
              r = r * (1 - frost) + 190 * frost;
              g = g * (1 - frost) + 215 * frost;
              b = b * (1 - frost) + 245 * frost;
            }
          } else if (winOuter) { mat = 0; r = 74; g = 48; b = 32; }
          if (u >= 0.712 && u <= 0.926 && v >= 0.506 && v <= 0.522) { r = 216; g = 230; b = 248; }

          const cWL = 0.011 * Math.sin(v * 18);
          const cWR = 0.011 * Math.sin(v * 18 + 1.2);
          if ((u >= 0.678 && u <= 0.718 + cWL && v >= 0.12 && v <= 0.62) ||
              (u >= 0.918 - cWR && u <= 0.958 && v >= 0.12 && v <= 0.62)) {
            mat = 0;
            const fold = 0.62 + 0.38 * Math.sin(u * 210);
            r = 108 * fold; g = 24 * fold; b = 30 * fold;
            nx = Math.cos(u * 210) * 0.55; nz = 0.83;
          }

          if (u >= 0.642 && u <= 0.692 && v >= 0.708 && v <= 0.722) { mat = 0; r = 98; g = 58; b = 32; ny = -0.7; nz = 0.7; }
          if (Math.abs(u - 0.667) <= 0.005 && v >= 0.722 && v <= 0.822) { mat = 0; r = 74; g = 44; b = 24; }
          if (u >= 0.658 && u <= 0.676 && v >= 0.680 && v <= 0.708) { mat = 0; r = 205; g = 48; b = 46; }

          const chBack = u >= 0.730 && u <= 0.840 && v >= 0.538 && v <= 0.738;
          const chSeat = u >= 0.710 && u <= 0.860 && v >= 0.668 && v <= 0.778;
          const chArmL = u >= 0.700 && u <= 0.734 && v >= 0.612 && v <= 0.772;
          const chArmR = u >= 0.834 && u <= 0.868 && v >= 0.612 && v <= 0.772;
          const chLegs = (((u >= 0.716 && u <= 0.730) || (u >= 0.838 && u <= 0.852)) && v >= 0.778 && v <= 0.828);
          if (chBack) {
            mat = 0; nx = -0.35; ny = -0.1; nz = 0.93;
            const tuft = 0.82 + 0.18 * Math.sin((u - 0.785) * 65) * Math.cos((v - 0.63) * 45);
            r = 114 * tuft; g = 30 * tuft; b = 34 * tuft;
          }
          if (chSeat) { mat = 0; nx = -0.25; ny = -0.6; nz = 0.76; r = 134; g = 38; b = 40; }
          if (chArmL || chArmR) { mat = 0; nx = chArmL ? -0.6 : 0.4; nz = 0.8; r = 92; g = 24; b = 26; }
          if (chLegs) { mat = 0; r = 54; g = 32; b = 18; }
          if (Math.pow((u - 0.782) / 0.035, 2) + Math.pow((v - 0.642) / 0.042, 2) <= 1.0) {
            r = 216; g = 192; b = 152; nx = -0.3; nz = 0.95;
          }

          if ((Math.abs(u - 0.912) <= 0.0045 && v >= 0.495 && v <= 0.825) ||
              (Math.abs(u - 0.912) <= 0.028 && v >= 0.815 && v <= 0.838)) {
            mat = 0; r = 154; g = 122; b = 60;
          }
          const shadeW = 0.020 + 0.026 * clamp01((v - 0.405) / 0.105);
          if (Math.abs(u - 0.912) <= shadeW && v >= 0.405 && v <= 0.508) {
            mat = 5;
            const sg = 1.0 - (0.25 * Math.abs(u - 0.912)) / shadeW;
            r = 252 * sg; g = 212 * sg; b = 132 * sg;
          }

          if (u >= 0.474 && u <= 0.514 && v >= 0.715 && v <= 0.824) { mat = 0; r = 64; g = 36; b = 18; }
          for (let t = 0; t < tiers.length; t++) {
            const [y0, y1, w0, w1] = tiers[t];
            if (v >= y0 && v <= y1) {
              const prog = (v - y0) / (y1 - y0);
              const halfW = w0 + (w1 - w0) * prog;
              const droop = 0.010 * Math.sin((u - 0.494) * 95 + t * 2.1) * prog;
              const dxC = u - 0.494;
              if (Math.abs(dxC) <= halfW + droop) {
                mat = 4;
                const needle = noise2(u * 135, v * 115);
                nx = Math.max(-0.92, Math.min(0.92, dxC / Math.max(halfW, 0.015)));
                ny = -0.25 + (needle - 0.5) * 0.3;
                nz = Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny * 0.3));
                const bShade = 0.54 + 0.46 * prog;
                ao = 0.72 + 0.28 * prog;
                const tipRim = prog > 0.76 && Math.abs(dxC) > halfW * 0.52 ? 1.18 : 1.0;
                r = (10 + 18 * needle) * bShade * tipRim;
                g = (52 + 64 * needle) * bShade * tipRim;
                b = (20 + 24 * needle) * bShade * tipRim;
                const gPhase = (v - 0.15) * 27.0 - dxC * 10.0;
                if (Math.abs(Math.sin(gPhase)) < 0.062 && Math.abs(dxC) < halfW * 0.88) {
                  r = 186; g = 148; b = 60;
                }
              }
            }
          }

          for (const [ox, oy, oc] of ORNAMENTS) {
            const dx = (u - ox) / 0.0085;
            const dy = (v - oy) / 0.0155;
            const d2 = dx * dx + dy * dy;
            if (d2 <= 1.0) {
              mat = 7; nx = dx; ny = dy; nz = Math.sqrt(Math.max(0.05, 1 - d2));
              const spec = dx < -0.1 && dy < -0.1 && d2 < 0.42 ? 85 : 0;
              const rim = d2 > 0.72 ? 0.78 : 1.0;
              r = Math.min(255, oc[0] * rim + spec);
              g = Math.min(255, oc[1] * rim + spec);
              b = Math.min(255, oc[2] * rim + spec);
              ao = 1.0;
            }
          }

          for (const gb of gifts) {
            if (u >= gb.x0 && u <= gb.x1 && v >= gb.y0 && v <= gb.y1) {
              mat = 0; ao = 1.0;
              const mx = (gb.x0 + gb.x1) * 0.5;
              const my = (gb.y0 + gb.y1) * 0.5;
              const isSide = u > gb.x0 + (gb.x1 - gb.x0) * 0.72;
              const isLid = v < gb.y0 + 0.016;
              const isRib = Math.abs(u - mx) < 0.0065 || Math.abs(v - my) < 0.012;
              nx = isSide ? 0.8 : -0.1; ny = isLid ? -0.8 : 0; nz = 0.6;
              const col = isRib ? gb.r : gb.c;
              const mul = isLid ? 1.18 : isSide ? 0.70 : 1.0;
              r = col[0] * mul; g = col[1] * mul; b = col[2] * mul;
            }
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          normalXYZ[o] = nx; normalXYZ[o + 1] = ny; normalXYZ[o + 2] = nz;
          aoBuf[idx] = ao; matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([2, 3, 7]));

      // 프리베이크 조명 계수
      const fireK = new Float32Array(N_PIX);
      const fireSpecK = new Float32Array(N_PIX);
      const treeK = new Float32Array(N_PIX);
      const lampK = new Float32Array(N_PIX);
      const moonK = new Float32Array(N_PIX);
      const floorFireK = new Float32Array(N_PIX);
      const floorTreeK = new Float32Array(N_PIX);
      const flameIdx = [], flameU = [], flameV = [];

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          const o = idx * 3;
          const mat = matBuf[idx];
          const ao = aoBuf[idx];
          if (mat === 2) { flameIdx.push(idx); flameU.push(u); flameV.push(v); }
          if (mat === 3) continue;

          if (mat !== 2) {
            const lx = 0.140 - u, ly = 0.67 - v;
            const d2 = (lx * lx) / 0.22 + (ly * ly) / 0.18;
            if (d2 < 3.2) {
              const nx = normalXYZ[o], ny = normalXYZ[o + 1], nz = normalXYZ[o + 2];
              const invL = 1 / Math.max(0.08, Math.hypot(lx, ly, 0.25));
              const ndl = Math.max(0.18, (nx * lx + ny * ly + nz * 0.25) * invL);
              fireK[idx] = Math.exp(-d2 * 1.65) * 0.62 * ndl * ao;
              if (mat === 7) fireSpecK[idx] = Math.pow(ndl, 6) * 180;
            }
          }
          const dt = Math.pow((u - 0.494) / 0.29, 2) + Math.pow((v - 0.54) / 0.38, 2);
          if (dt < 2.2) treeK[idx] = Math.exp(-dt * 2.0) * 0.42 * ao;
          const dl = Math.pow((u - 0.912) / 0.18, 2) + Math.pow((v - 0.52) / 0.28, 2);
          if (dl < 2.1) lampK[idx] = Math.exp(-dl * 2.1) * 0.44;
          if (u > 0.48) {
            const rim = mat === 4 ? Math.max(0, normalXYZ[o]) * 0.55 : mat === 1 ? 0.35 : 0.12;
            const dm = Math.pow((u - 0.82) / 0.28, 2) + Math.pow((v - 0.48) / 0.42, 2);
            if (dm < 2.0) moonK[idx] = Math.exp(-dm * 1.8) * rim;
          }
          if (mat === 1) {
            const depth = (v - 0.725) / 0.275;
            floorFireK[idx] = Math.exp(-Math.pow((u - 0.140) / 0.11, 2)) * (1 - depth * 0.65);
            floorTreeK[idx] = Math.exp(-Math.pow((u - 0.494) / 0.16, 2)) * (1 - depth * 0.6);
          }
        }
      }

      const bulbs = buildTreeBulbs(rand, NOTE_T, SCORE.silentStart, {
        count: N_BULBS, cx: 0.494, yBottom: 0.728, yTop: 0.166, wTop: 0.016, wRange: 0.194,
      });

      const snow = [];
      for (let i = 0; i < 84; i++) {
        const near = i < 36;
        snow.push({
          u: 0.712 + rand() * 0.213,
          v: 0.152 + rand() * 0.368,
          spd: near ? 0.065 + rand() * 0.055 : 0.028 + rand() * 0.032,
          phase: rand() * Math.PI * 2,
          bright: near ? 1.0 : 0.62,
        });
      }

      const embers = [];
      for (let i = 0; i < 28; i++) {
        embers.push({
          u: 0.095 + rand() * 0.09,
          v: 0.60 + rand() * 0.13,
          spd: 0.08 + rand() * 0.12,
          phase: rand() * Math.PI * 2,
        });
      }

      data = {
        albedoRGB, aoBuf, matBuf, edgeGlyph, bulbs,
        starX: Math.round(W * 0.494), starY: Math.round(H * 0.120),
        fireK, fireSpecK, treeK, lampK, moonK, floorFireK, floorTreeK,
        flameIdx, flameU, flameV, snow, embers, rowRipple: new Float32Array(H),
      };
    }

    return {
      id: 'livingroom',
      icon: '🏠',
      label: '벽난로 거실',
      snowCount: 84,
      ensureReady() { if (!data) buildAndBake(); return data; },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal, forceAllOn, treeWarmth } = st;
        const fireRamp = forceAllOn ? 1.0 : Math.min(1.0, tTotal / 2.2);
        const lampRamp = forceAllOn ? 1.0 : Math.min(1.0, Math.max(0.15, (tTotal - 1.8) / 2.0));
        const firePulse = fireRamp * (0.84 + 0.10 * Math.sin(tTotal * 7.2) + 0.06 * Math.sin(tTotal * 14.7));
        const roomAmb = 0.24 + 0.26 * fireRamp + 0.14 * lampRamp + 0.44 * treeWarmth;

        for (let y = 0; y < H; y++) d.rowRipple[y] = 0.8 + 0.2 * Math.sin(y * 1.27 + tTotal * 8);
        for (let y = 0; y < H; y++) {
          const rip = d.rowRipple[y];
          for (let x = 0; x < W; x++) {
            const idx = y * W + x;
            const o = idx * 3;
            const mat = d.matBuf[idx];
            let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
            if (mat === 3) { frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b; continue; }
            if (mat === 5 || mat === 6) { r *= lampRamp; g *= lampRamp; b *= lampRamp; }
            else { const k = roomAmb * d.aoBuf[idx]; r *= k; g *= k; b *= k; }

            const fk = d.fireK[idx] * firePulse;
            if (fk > 0) {
              const sp = d.fireSpecK[idx] * firePulse;
              r += fk * 205 + sp; g += fk * 90 + sp * 0.6; b += fk * 22 + sp * 0.2;
            }
            const tk = d.treeK[idx] * treeWarmth;
            if (tk > 0) { r += tk * 165; g += tk * 122; b += tk * 52; }
            const lk = d.lampK[idx] * lampRamp;
            if (lk > 0) { r += lk * 175; g += lk * 125; b += lk * 54; }
            const mk = d.moonK[idx];
            if (mk > 0) { r += mk * 55; g += mk * 92; b += mk * 170; }
            if (mat === 1) {
              const ff = d.floorFireK[idx] * firePulse * rip;
              const ft = d.floorTreeK[idx] * treeWarmth;
              r += ff * 135 + ft * 82; g += ff * 56 + ft * 60; b += ff * 14 + ft * 24;
            }
            frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
          }
        }

        if (firePulse > 0.02) {
          for (let k = 0; k < d.flameIdx.length; k++) {
            const idx = d.flameIdx[k], u = d.flameU[k], v = d.flameV[k], o = idx * 3;
            const fy = (0.75 - v) / 0.19, fx = (u - 0.140) / 0.066;
            const turb = (noise2(u * 26, v * 22 - tTotal * 5.2) - 0.5) * 0.65 + (noise2(u * 54 + 3.1, v * 46 - tTotal * 9.8) - 0.5) * 0.35;
            const fv = clamp01(((1.0 - fy * 0.90) * firePulse - Math.abs(fx + turb * 0.55) * 0.88) * 1.75);
            if (fv > 0.06) {
              frameRGB[o] = 220 + 185 * fv;
              frameRGB[o + 1] = 52 + 280 * Math.pow(fv, 1.35);
              frameRGB[o + 2] = 10 + 210 * Math.pow(fv, 2.5);
            } else if (v > 0.695) {
              const ember = 0.5 + 0.5 * Math.sin(tTotal * 4.5 + u * 80);
              frameRGB[o] += 110 * ember * firePulse;
              frameRGB[o + 1] += 28 * ember * firePulse;
            }
          }
        }

        if (firePulse > 0.12) {
          for (let i = 0; i < d.embers.length; i++) {
            const e = d.embers[i];
            const ev = 0.74 - ((e.v - 0.58 + e.spd * tTotal) % 0.16);
            const eu = e.u + 0.012 * Math.sin(tTotal * 5.2 + e.phase);
            const ex = Math.floor(eu * (W - 1)), ey = Math.floor(ev * (H - 1));
            if (ex >= 0 && ex < W && ey >= 0 && ey < H && d.matBuf[ey * W + ex] === 2) {
              const o = (ey * W + ex) * 3;
              frameRGB[o] = 360; frameRGB[o + 1] = 240; frameRGB[o + 2] = 90;
            }
          }
        }

        for (let k = 0; k < 5; k++) {
          const prog = (tTotal * 0.45 + k * 0.2) % 1.0;
          const sx = Math.round((0.667 + 0.005 * Math.sin(tTotal * 3 + k * 1.7 + prog * 6)) * (W - 1));
          const sy = Math.round((0.678 - prog * 0.048) * (H - 1));
          if (sx >= 0 && sx < W && sy >= 0 && sy < H) {
            const fade = Math.sin(prog * Math.PI) * 58;
            const o = (sy * W + sx) * 3;
            frameRGB[o] += fade; frameRGB[o + 1] += fade; frameRGB[o + 2] += fade * 1.05;
          }
        }

        const cFlick = lampRamp * (0.86 + 0.14 * Math.sin(tTotal * 9.5));
        if (cFlick > 0.05) {
          addGlow(frameRGB, Math.round(W * 0.052), Math.round(H * 0.350), 270 * cFlick, 195 * cFlick, 80 * cFlick, 3, 0.75);
          addGlow(frameRGB, Math.round(W * 0.234), Math.round(H * 0.350), 270 * cFlick, 195 * cFlick, 80 * cFlick, 3, 0.75);
        }

        for (let i = 0; i < d.snow.length; i++) {
          const s = d.snow[i];
          const cv = 0.152 + ((s.v - 0.152 + s.spd * tTotal) % 0.368);
          const cu = s.u + 0.007 * Math.sin(tTotal * 1.9 + s.phase);
          const sx = Math.max(0, Math.min(W - 1, Math.floor(cu * (W - 1))));
          const sy = Math.max(0, Math.min(H - 1, Math.floor(cv * (H - 1))));
          if (d.matBuf[sy * W + sx] === 3) {
            const o = (sy * W + sx) * 3;
            frameRGB[o] = 245 * s.bright; frameRGB[o + 1] = 258 * s.bright; frameRGB[o + 2] = 285 * s.bright;
          }
        }

        return `fire ${Math.round(clamp01(firePulse) * 100)}%`;
      },
    };
  }

  // =========================================================================
  // SCENE 1: 스트라스부르 성당 앞 (Cathédrale Notre-Dame de Strasbourg)
  //  - 붉은 보주(Vosges) 사암 대성당: 좌측 142m 단일 첨탑 + 우측 평탄한 미완성 탑 + 장미창
  //  - 좌/우 알자스 전통 목골조(Colombages) 주택 & 메종 카메르첼 풍 건물 + 광장 트리
  //  - 대성당 앞 대형 트리 64개 + 목골조 처마/마켓 가랜드 24개 = 88개
  // =========================================================================
  function createStrasbourgScene(SCORE, NOTE_T) {
    let data = null;

    function buildAndBake() {
      const rand = makeRng(20261225);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=solid, 1=cobble, 2=sky, 3=warmGlow, 4=tree, 5=ornament
      const aoBuf = new Float32Array(N_PIX);
      aoBuf.fill(1.0);

      const groundY = 0.725;
      const treeCx = 0.645; // 성당 좌측 첨탑/장미창이 가려지지 않도록 우중앙 배치
      const tiers = [
        [0.24, 0.34, 0.006, 0.044],
        [0.31, 0.42, 0.018, 0.068],
        [0.39, 0.50, 0.032, 0.094],
        [0.47, 0.58, 0.048, 0.118],
        [0.55, 0.66, 0.064, 0.140],
        [0.62, 0.73, 0.080, 0.158],
      ];

      // 알자스 전통 하프팀버(목골조) 건물들
      const houses = [
        { x0: 0.00, x1: 0.125, roofY: 0.25, wallC: [164, 134, 108], trimC: [56, 34, 24], winYs: [0.40, 0.55] },
        { x0: 0.125, x1: 0.235, roofY: 0.31, wallC: [142, 108, 92], trimC: [48, 28, 20], winYs: [0.44, 0.58] },
        { x0: 0.775, x1: 0.885, roofY: 0.30, wallC: [154, 122, 102], trimC: [52, 32, 22], winYs: [0.43, 0.57] },
        { x0: 0.885, x1: 1.00, roofY: 0.24, wallC: [132, 118, 114], trimC: [46, 30, 24], winYs: [0.40, 0.55] },
      ];

      const ornaments = [
        [treeCx - 0.014, 0.36, [238, 48, 52]], [treeCx + 0.016, 0.40, [248, 208, 86]],
        [treeCx - 0.036, 0.47, [235, 242, 250]], [treeCx + 0.036, 0.49, [238, 48, 52]],
        [treeCx - 0.008, 0.55, [248, 208, 86]], [treeCx - 0.056, 0.61, [238, 48, 52]],
        [treeCx + 0.052, 0.62, [235, 242, 250]], [treeCx - 0.030, 0.68, [248, 208, 86]],
        [treeCx + 0.034, 0.69, [238, 48, 52]],
      ];

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          // 겨울 알자스 밤하늘 + 별 + 달
          const skyT = clamp01(v / groundY);
          r = 10 + 22 * skyT; g = 14 + 28 * skyT; b = 40 + 62 * skyT;
          if (v < 0.42 && hash2(Math.floor(u * 195), Math.floor(v * 92)) > 0.992) {
            r = 228; g = 238; b = 255;
          }
          const moonD = Math.hypot((u - 0.72) / 0.022, (v - 0.14) / 0.040);
          if (moonD <= 1.0) { r = 248; g = 242; b = 208; }
          else if (moonD < 3.4) {
            const mh = Math.exp(-moonD * 0.85) * 0.38;
            r += mh * 85; g += mh * 100; b += mh * 145;
          }

          // -----------------------------------------------------------------
          // 스트라스부르 대성당 (분홍빛 보주 사암 + 비대칭 단일 첨탑 + 장미창)
          //  - 좌탑: u 0.255..0.345 + 142m 뾰족한 고딕 첨탑 (v 0.06..0.28)
          //  - 중앙 본체: u 0.345..0.505 (웅장한 장미창 & 고딕 아치 정문)
          //  - 우탑: u 0.505..0.595 (평탄한 미완성 테라스 탑)
          // -----------------------------------------------------------------
          const sandNoise = noise2(u * 110, v * 85);
          const inCathedralBase = u >= 0.252 && u <= 0.598 && v >= 0.29 && v < groundY;
          const inLeftSpire = v >= 0.055 && v < 0.29 && Math.abs(u - 0.300) <= ((v - 0.055) / 0.235) * 0.046;
          const inRightFlatTower = u >= 0.505 && u <= 0.598 && v >= 0.26 && v < 0.29;
          if (inCathedralBase || inLeftSpire || inRightFlatTower) {
            mat = 0;
            // 분홍빛 보주 사암(Pink Vosges Sandstone)
            const rib = Math.abs(Math.sin((u - 0.252) * 185)) < 0.14;
            const horiz = Math.abs(Math.sin(v * 95)) < 0.08;
            const shade = rib ? 0.78 : horiz ? 0.84 : 1.0;
            r = (146 + 24 * sandNoise) * shade;
            g = (98 + 16 * sandNoise) * shade;
            b = (86 + 14 * sandNoise) * shade;

            // 좌측 첨탑 고딕 투각 디테일 & 눈
            if (inLeftSpire) {
              const spEdge = Math.abs(u - 0.300) > ((v - 0.055) / 0.235) * 0.036;
              const filigree = ((Math.floor(u * 190) + Math.floor(v * 80)) % 3 === 0) && v > 0.11;
              if (v < 0.095) { r = 236; g = 212; b = 148; } // 첨탑 십자가 끝
              else if (spEdge) { r = 198; g = 210; b = 232; } // 첨탑 모서리 눈
              else if (filigree) { r = 56; g = 40; b = 46; } // 고딕 레이스 창
            }
            // 우측 미완성 평탄 탑 테라스 눈
            if (inRightFlatTower && v < 0.270) {
              r = 214; g = 226; b = 244;
            }
            // 중앙 대성당 상징적인 스테인드글라스 장미창 (u = 0.425, v = 0.45)
            const rdx = (u - 0.425) / 0.048;
            const rdy = (v - 0.45) / 0.082;
            const rd2 = rdx * rdx + rdy * rdy;
            if (rd2 <= 1.0) {
              const ang = Math.atan2(rdy, rdx);
              const spoke = Math.abs(Math.sin(ang * 6.0)) < 0.16;
              const ring = Math.abs(Math.sqrt(rd2) - 0.56) < 0.07 || rd2 > 0.86;
              if (spoke || ring) { r = 68; g = 46; b = 44; }
              else {
                mat = 3;
                const inner = rd2 < 0.26;
                r = inner ? 255 : 238;
                g = inner ? 214 : (Math.sin(ang * 6) > 0 ? 96 : 168);
                b = inner ? 108 : 72;
              }
            }
            // 하단 3연 고딕 아치 정문 (포털)
            for (const px of [0.345, 0.425, 0.505]) {
              const pw = px === 0.425 ? 0.028 : 0.020;
              const ph = px === 0.425 ? 0.125 : 0.095;
              if (Math.abs(u - px) <= pw && v >= groundY - ph && v < groundY) {
                const arch = (v - (groundY - ph)) / ph;
                if (arch > 0.35 || Math.abs(u - px) <= pw * (0.35 + arch * 1.85)) {
                  mat = 3; r = 216; g = 148; b = 68;
                  if (Math.abs(u - px) < 0.004 || v > groundY - 0.018) { mat = 0; r = 64; g = 40; b = 34; }
                }
              }
            }
          }

          // 좌/우 알자스 전통 목골조(Colombages) 주택
          for (const bd of houses) {
            if (u >= bd.x0 && u <= bd.x1 && v >= bd.roofY - 0.04 && v < groundY) {
              const roofLine = bd.roofY + (bd.x0 < 0.5 ? (u - bd.x0) * 0.42 : (bd.x1 - u) * 0.42);
              if (v < roofLine - 0.02) continue;
              if (v >= roofLine - 0.02 && v <= roofLine + 0.018) {
                mat = 0;
                const underLip = v > roofLine + 0.006;
                r = underLip ? 142 : 218; g = underLip ? 164 : 230; b = underLip ? 198 : 248;
              } else {
                mat = 0;
                const tex = noise2(u * 75, v * 55) * 10;
                r = bd.wallC[0] * 0.72 + tex; g = bd.wallC[1] * 0.72 + tex * 0.8; b = bd.wallC[2] * 0.72 + tex * 0.6;
                // 알자스 특징: X자/수직 목조 프레임
                const localU = (u - bd.x0) / (bd.x1 - bd.x0);
                const beam =
                  Math.abs(Math.sin(localU * Math.PI * 4)) < 0.085 ||
                  Math.abs(Math.sin(v * 34)) < 0.08 ||
                  Math.abs((localU * 2 % 1) - (v * 8 % 1)) < 0.07;
                if (beam) { r = bd.trimC[0]; g = bd.trimC[1]; b = bd.trimC[2]; }

                // 따뜻한 창문
                for (const wy of bd.winYs) {
                  for (const wxFrac of [0.28, 0.72]) {
                    const wx = bd.x0 + (bd.x1 - bd.x0) * wxFrac;
                    if (Math.abs(u - wx) < 0.018 && v >= wy && v <= wy + 0.082) {
                      const mull = Math.abs(u - wx) < 0.003 || Math.abs(v - (wy + 0.041)) < 0.007;
                      if (mull) { r = 46; g = 30; b = 22; }
                      else { mat = 3; r = 252; g = 196; b = 98; }
                    }
                  }
                }
                // 1층 마켓 천막(붉은색)
                if (v >= 0.64 && v <= 0.665) {
                  r = 186; g = 42; b = 46;
                }
              }
            }
          }

          // 광장 젖은 돌바닥(코블스톤) 원근 타일 + 부분 적설
          if (v >= groundY) {
            mat = 1;
            const depth = Math.max(0.01, clamp01((v - groundY) / (1 - groundY)));
            const pU = (u - 0.5) / (depth + 0.18);
            const row = Math.floor(Math.sqrt(depth) * 18);
            const col = Math.floor(pU * 6.5 + (row % 2) * 0.5);
            const seam = (Math.sqrt(depth) * 18) % 1 < 0.12 || ((pU * 6.5 + (row % 2) * 0.5 + 100) % 1) < 0.10;
            const snowPatch = noise2(pU * 3.8, depth * 7.5);
            const base = 38 + ((row * 13 + col * 29) % 5) * 4;
            const dShade = 0.65 + 0.35 * depth;
            if (snowPatch > 0.67 && !seam) {
              r = 168 * dShade; g = 182 * dShade; b = 214 * dShade;
            } else {
              const s = seam ? 0.48 : 1.0;
              r = base * dShade * s; g = (base + 4) * dShade * s; b = (base + 14) * dShade * s;
            }
          }

          // 대성당 앞 대형 크리스마스 트리 (Grand Sapin)
          if (u >= treeCx - 0.016 && u <= treeCx + 0.016 && v >= 0.705 && v <= 0.775) {
            mat = 0; r = 56; g = 34; b = 18;
          }
          for (let t = 0; t < tiers.length; t++) {
            const [y0, y1, w0, w1] = tiers[t];
            if (v >= y0 && v <= y1) {
              const prog = (v - y0) / (y1 - y0);
              const hw = w0 + (w1 - w0) * prog;
              const droop = 0.009 * Math.sin((u - treeCx) * 95 + t * 1.9) * prog;
              const dxC = u - treeCx;
              if (Math.abs(dxC) <= hw + droop) {
                mat = 4;
                const n = noise2(u * 130, v * 110);
                if (prog > 0.78 && Math.abs(dxC) > hw * 0.42 && n > 0.50) {
                  r = 196; g = 214; b = 240;
                } else {
                  const sh = 0.56 + 0.44 * prog;
                  r = (12 + 18 * n) * sh; g = (58 + 64 * n) * sh; b = (26 + 24 * n) * sh;
                }
                const gPhase = (v - 0.25) * 27.0 - dxC * 10.0;
                if (Math.abs(Math.sin(gPhase)) < 0.056 && Math.abs(dxC) < hw * 0.85) {
                  r = 192; g = 152; b = 62;
                }
              }
            }
          }

          for (const [ox, oy, oc] of ornaments) {
            const dx = (u - ox) / 0.0085;
            const dy = (v - oy) / 0.0155;
            const d2 = dx * dx + dy * dy;
            if (d2 <= 1.0) {
              mat = 5;
              const spec = dx < -0.1 && dy < -0.1 && d2 < 0.42 ? 85 : 0;
              const rim = d2 > 0.72 ? 0.78 : 1.0;
              r = Math.min(255, oc[0] * rim + spec);
              g = Math.min(255, oc[1] * rim + spec);
              b = Math.min(255, oc[2] * rim + spec);
            }
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([2, 3, 5]), 152);
      const roseK = new Float32Array(N_PIX);
      const treeK = new Float32Array(N_PIX);
      const cobbleReflK = new Float32Array(N_PIX);
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          const mat = matBuf[idx];
          if (mat === 2) continue;
          const dr = Math.pow((u - 0.425) / 0.22, 2) + Math.pow((v - 0.48) / 0.28, 2);
          if (dr < 2.2) roseK[idx] = Math.exp(-dr * 1.9) * 0.48;
          const dt = Math.pow((u - treeCx) / 0.22, 2) + Math.pow((v - 0.56) / 0.30, 2);
          if (dt < 2.0) treeK[idx] = Math.exp(-dt * 2.0) * 0.42;
          if (mat === 1) {
            const depth = (v - groundY) / (1 - groundY);
            cobbleReflK[idx] =
              (Math.exp(-Math.pow((u - treeCx) / 0.14, 2)) * 0.72 +
                Math.exp(-Math.pow((u - 0.425) / 0.14, 2)) * 0.65) *
              (1 - depth * 0.55);
          }
        }
      }

      // 트리 64개 + 좌/우 목골조 주택 처마 가랜드 24개 = 88개
      const bulbs = buildTreeBulbs(rand, NOTE_T, SCORE.silentStart, {
        startIdx: 0, count: 64, cx: treeCx, yBottom: 0.715, yTop: 0.265, wTop: 0.012, wRange: 0.142, swirls: 6.4,
      });
      for (let j = 0; j < 24; j++) {
        const isLeft = j < 12;
        const k = isLeft ? j : j - 12;
        const vx = isLeft ? 0.015 + k * 0.019 : 0.78 + k * 0.019;
        const vy = 0.635 + Math.sin((k / 11) * Math.PI) * 0.016;
        bulbs.push({
          x: Math.max(2, Math.min(W - 3, Math.round(vx * (W - 1)))),
          y: Math.max(2, Math.min(H - 3, Math.round(vy * (H - 1)))),
          u: vx, v: vy,
          col: WARM_PALETTE[j % WARM_PALETTE.length],
          phase: rand() * Math.PI * 2,
          tOn: makeNoteTime(NOTE_T, SCORE.silentStart, 64 + j),
        });
      }

      const snow = [];
      for (let i = 0; i < 84; i++) {
        const near = i < 40;
        snow.push({
          u: rand(), v: rand(),
          spd: near ? 0.078 + rand() * 0.048 : 0.032 + rand() * 0.028,
          phase: rand() * Math.PI * 2,
          bright: near ? 1.0 : 0.6,
        });
      }

      data = {
        albedoRGB, aoBuf, matBuf, edgeGlyph, bulbs,
        starX: Math.round(W * treeCx), starY: Math.round(H * 0.222),
        roseK, treeK, cobbleReflK, snow,
      };
    }

    return {
      id: 'strasbourg',
      icon: '⛪',
      label: '스트라스부르 성당',
      snowCount: 84,
      ensureReady() { if (!data) buildAndBake(); return data; },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal, forceAllOn, treeWarmth } = st;
        const ramp = forceAllOn ? 1.0 : Math.min(1.0, Math.max(0.32, tTotal / 2.2));
        const flicker = ramp * (0.91 + 0.05 * Math.sin(tTotal * 5.6) + 0.04 * Math.sin(tTotal * 11.4));
        const amb = 0.62 + 0.22 * ramp + 0.22 * treeWarmth;

        for (let i = 0; i < N_PIX; i++) {
          const o = i * 3;
          const mat = d.matBuf[i];
          let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
          if (mat === 2) { frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b; continue; }
          if (mat === 3) { const w = 0.8 + 0.2 * flicker; r *= w; g *= w; b *= w; }
          else { r *= amb; g *= amb; b *= amb; }
          const rk = d.roseK[i] * flicker;
          if (rk > 0) { r += rk * 165; g += rk * 105; b += rk * 52; }
          const tk = d.treeK[i] * treeWarmth;
          if (tk > 0) { r += tk * 145; g += tk * 112; b += tk * 54; }
          if (mat === 1 && d.cobbleReflK[i] > 0) {
            const rf = d.cobbleReflK[i] * (0.45 * flicker + 0.55 * treeWarmth);
            r += rf * 124; g += rf * 84; b += rf * 38;
          }
          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        // 장미창 따뜻한 발광
        addGlow(frameRGB, Math.round(W * 0.425), Math.round(H * 0.45), 220 * flicker, 148 * flicker, 78 * flicker, 4, 0.7);

        for (let i = 0; i < d.snow.length; i++) {
          const s = d.snow[i];
          const cv = (s.v + s.spd * tTotal) % 1.0;
          const cu = (s.u + 0.012 * Math.sin(tTotal * 1.4 + s.phase) + 1.0) % 1.0;
          const sx = Math.floor(cu * (W - 1)), sy = Math.floor(cv * (H - 1));
          const o = (sy * W + sx) * 3;
          const add = 214 * s.bright;
          frameRGB[o] = Math.max(frameRGB[o], add);
          frameRGB[o + 1] = Math.max(frameRGB[o + 1], add * 1.04);
          frameRGB[o + 2] = Math.max(frameRGB[o + 2], add * 1.12);
        }

        return `cathedral ${Math.round(clamp01(flicker) * 100)}%`;
      },
    };
  }

  // =========================================================================
  // SCENE 2: 아이슬란드 오로라 (Kirkjufell & Kirkjufellsfoss, Iceland)
  //  - 키르큐펠(Kirkjufell) 특유의 화살촉/원뿔형 현무암 성층 화산봉
  //  - 전경 키르큐펠스포스 쌍둥이 폭포(실시간 물줄기) + 오로라 커튼 & 수면 반영
  //  - 좌측 작은 소나무 56개 + 우측 아이슬란드 코티지/데크 32개 = 88개
  // =========================================================================
  function createIcelandScene(SCORE, NOTE_T) {
    let data = null;

    function buildAndBake() {
      const rand = makeRng(20261226);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=solid, 1=water(반사), 2=sky(오로라), 3=warmWin, 4=tree, 5=fall(폭포)
      const aoBuf = new Float32Array(N_PIX);
      aoBuf.fill(1.0);

      const poolY = 0.72;
      const kirkCx = 0.36;
      const tiers = [
        [0.44, 0.52, 0.004, 0.026],
        [0.50, 0.59, 0.010, 0.042],
        [0.57, 0.66, 0.018, 0.058],
        [0.63, 0.72, 0.026, 0.072],
      ];

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          // 깊은 아이슬란드 북극 밤하늘 + 별빛
          const st = clamp01(v / poolY);
          r = 4 + 8 * st; g = 8 + 18 * st; b = 22 + 40 * st;
          if (v < 0.48 && hash2(Math.floor(u * 215), Math.floor(v * 98)) > 0.988) {
            r = 228; g = 240; b = 255;
          }

          // 원경 스나이펠스네스 해안 설산 능선
          const farRidge = 0.56 + 0.038 * Math.sin(u * 7.5 + 1.2) + 0.018 * Math.cos(u * 19);
          if (v >= farRidge && v < poolY) {
            mat = 0;
            const sh = clamp01((v - farRidge) / 0.16);
            r = 42 - 14 * sh; g = 60 - 18 * sh; b = 96 - 24 * sh;
          }

          // 상징적인 키르큐펠(Kirkjufell) 화살촉 성층 봉우리 (u = 0.36, 정상 v = 0.24)
          const kDist = Math.abs(u - kirkCx);
          const kProg = clamp01((v - 0.235) / (0.64 - 0.235));
          const kHalfW = 0.012 + Math.pow(kProg, 0.85) * 0.235 + 0.012 * Math.sin(v * 28);
          if (v >= 0.235 && v <= 0.65 && kDist <= kHalfW) {
            mat = 0;
            // 수평 현무암 주상절리/성층 띠 + 쌓인 눈
            const strata = Math.sin(v * 82 + noise2(u * 24, v * 12) * 2.2);
            const lit = u > kirkCx; // 오른쪽 오로라/달빛을 살짝 받는 면
            if (strata > 0.35 || v < 0.28) {
              r = lit ? 158 : 88; g = lit ? 182 : 112; b = lit ? 212 : 154;
            } else {
              r = lit ? 44 : 24; g = lit ? 56 : 34; b = lit ? 78 : 56;
            }
          }

          // 기슭 설원 & 검은 현무암 바위 턱
          const shoreY = 0.645 + 0.025 * Math.sin(u * 9.5 + 0.8);
          if (v >= shoreY && v < poolY) {
            mat = 0;
            const n = noise2(u * 40, v * 28);
            const snow = n > 0.38;
            r = snow ? 148 + 20 * n : 36;
            g = snow ? 168 + 20 * n : 40;
            b = snow ? 202 + 18 * n : 52;
          }

          // 우측 원경 아이슬란드 전통 붉은 지붕 코티지 (u = 0.83)
          if (u >= 0.775 && u <= 0.895 && v >= 0.54 && v <= 0.67) {
            if (v < 0.595) {
              const prog = (v - 0.54) / 0.055;
              if (Math.abs(u - 0.835) <= 0.010 + prog * 0.056) {
                mat = 0;
                r = v < 0.558 ? 208 : 162; g = v < 0.558 ? 222 : 42; b = v < 0.558 ? 242 : 46;
              }
            } else if (u >= 0.790 && u <= 0.880) {
              mat = 0;
              r = 44; g = 46; b = 54; // 어두운 목조 코티지 외벽
              for (const wx of [0.816, 0.854]) {
                if (Math.abs(u - wx) < 0.010 && v >= 0.612 && v <= 0.646) {
                  mat = 3; r = 255; g = 204; b = 104;
                }
              }
            }
          }

          // 전경 호수/강 빙판
          if (v >= poolY) {
            mat = 1;
            const depth = clamp01((v - poolY) / (1 - poolY));
            r = (20 + 14 * (1 - depth));
            g = (38 + 24 * (1 - depth));
            b = (66 + 32 * (1 - depth));
          }

          // 키르큐펠스포스(Kirkjufellsfoss) 쌍둥이 폭포 현무암 절벽 + 물줄기 (u = 0.57..0.72)
          if (v >= 0.65 && v <= 0.83 && u >= 0.52 && u <= 0.76) {
            const cliffTop = 0.66 + 0.012 * Math.sin(u * 35);
            if (v >= cliffTop && v <= 0.76) {
              const isFall1 = u >= 0.575 && u <= 0.625;
              const isFall2 = u >= 0.665 && u <= 0.715;
              if (isFall1 || isFall2) {
                mat = 5; r = 185; g = 218; b = 238;
              } else {
                mat = 0;
                const rock = noise2(u * 90, v * 65) * 18;
                r = 28 + rock; g = 34 + rock; b = 46 + rock;
              }
            }
          }

          // 좌측 해안 설원 소나무 (cx = 0.13)
          if (u >= 0.122 && u <= 0.138 && v >= 0.70 && v <= 0.745) { mat = 0; r = 52; g = 30; b = 18; }
          for (let t = 0; t < tiers.length; t++) {
            const [y0, y1, w0, w1] = tiers[t];
            if (v >= y0 && v <= y1) {
              const prog = (v - y0) / (y1 - y0);
              const hw = w0 + (w1 - w0) * prog;
              if (Math.abs(u - 0.13) <= hw + 0.006 * Math.sin(u * 110 + t)) {
                mat = 4;
                const n = noise2(u * 135, v * 115);
                if (prog > 0.78 && n > 0.48) { r = 192; g = 214; b = 240; }
                else {
                  const sh = 0.56 + 0.44 * prog;
                  r = (10 + 16 * n) * sh; g = (52 + 60 * n) * sh; b = (30 + 26 * n) * sh;
                }
              }
            }
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2, 3, 5]), 150);
      const skyIdx = [], skyU = [], skyV = [];
      const waterIdx = [], waterU = [], waterV = [];
      const fallIdx = [], fallU = [], fallV = [];
      const cottageK = new Float32Array(N_PIX);
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          const mat = matBuf[idx];
          if (mat === 2 && v < 0.55) { skyIdx.push(idx); skyU.push(u); skyV.push(v); }
          if (mat === 1) { waterIdx.push(idx); waterU.push(u); waterV.push(v); }
          if (mat === 5) { fallIdx.push(idx); fallU.push(u); fallV.push(v); }
          const dc = Math.pow((u - 0.835) / 0.16, 2) + Math.pow((v - 0.63) / 0.18, 2);
          if (dc < 2.0 && mat !== 2 && mat !== 3) cottageK[idx] = Math.exp(-dc * 1.9) * 0.46;
        }
      }

      // 좌측 소나무 56개 + 우측 아이슬란드 코티지 처마/해안 데크 32개 = 88개
      const bulbs = buildTreeBulbs(rand, NOTE_T, SCORE.silentStart, {
        startIdx: 0, count: 56, cx: 0.13, yBottom: 0.705, yTop: 0.455, wTop: 0.008, wRange: 0.068, swirls: 5.6,
      });
      for (let j = 0; j < 32; j++) {
        let vx, vy;
        if (j < 12) {
          const t = j / 11;
          vx = 0.778 + t * 0.057;
          vy = 0.595 - t * 0.050;
        } else if (j < 24) {
          const t = (j - 12) / 11;
          vx = 0.835 + t * 0.057;
          vy = 0.545 + t * 0.050;
        } else {
          const t = (j - 24) / 7;
          vx = 0.76 + t * 0.16;
          vy = 0.678;
        }
        bulbs.push({
          x: Math.max(2, Math.min(W - 3, Math.round(vx * (W - 1)))),
          y: Math.max(2, Math.min(H - 3, Math.round(vy * (H - 1)))),
          u: vx, v: vy,
          col: WARM_PALETTE[j % WARM_PALETTE.length],
          phase: rand() * Math.PI * 2,
          tOn: makeNoteTime(NOTE_T, SCORE.silentStart, 56 + j),
        });
      }

      const snow = [];
      for (let i = 0; i < 68; i++) {
        const near = i < 28;
        snow.push({
          u: rand(), v: rand(),
          spd: near ? 0.050 + rand() * 0.038 : 0.022 + rand() * 0.024,
          phase: rand() * Math.PI * 2,
          bright: near ? 0.94 : 0.56,
        });
      }

      data = {
        albedoRGB, aoBuf, matBuf, edgeGlyph, bulbs,
        starX: Math.round(W * 0.13), starY: Math.round(H * 0.415),
        skyIdx, skyU, skyV, waterIdx, waterU, waterV, fallIdx, fallU, fallV, cottageK, snow,
      };
    }

    return {
      id: 'iceland',
      icon: '🌋',
      label: '아이슬란드 오로라',
      snowCount: 68,
      ensureReady() { if (!data) buildAndBake(); return data; },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal, forceAllOn, treeWarmth } = st;
        const aurStrength = 0.78 + 0.16 * Math.sin(tTotal * 0.85) + 0.08 * Math.sin(tTotal * 1.9);
        const winFlick = forceAllOn ? 1.0 : Math.min(1.0, Math.max(0.35, tTotal / 2.2));
        const amb = 0.68 + 0.22 * aurStrength + 0.12 * treeWarmth;

        for (let i = 0; i < N_PIX; i++) {
          const o = i * 3;
          const mat = d.matBuf[i];
          let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
          if (mat === 3) { r *= winFlick; g *= winFlick; b *= winFlick; }
          else if (mat !== 2) { r *= amb; g *= amb; b *= amb; }
          const ck = d.cottageK[i] * winFlick;
          if (ck > 0) { r += ck * 185; g += ck * 105; b += ck * 34; }
          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        // 키르큐펠 상공 다층 오로라 커튼 (에메랄드 -> 시안 -> 바이올렛)
        for (let k = 0; k < d.skyIdx.length; k++) {
          const idx = d.skyIdx[k], u = d.skyU[k], v = d.skyV[k], o = idx * 3;
          const wave1 = 0.22 + 0.09 * Math.sin(u * 5.0 + tTotal * 0.55) + 0.04 * Math.sin(u * 11.5 - tTotal * 0.35);
          const wave2 = 0.15 + 0.07 * Math.cos(u * 6.5 - tTotal * 0.42);
          const d1 = v - wave1;
          const d2 = v - wave2;
          const ray = 0.62 + 0.38 * Math.sin(u * 50 + tTotal * 1.15);
          const c1 = d1 > -0.15 && d1 < 0.07 ? Math.exp(-Math.pow((d1 + 0.03) / 0.068, 2)) * ray : 0;
          const c2 = d2 > -0.12 && d2 < 0.06 ? Math.exp(-Math.pow((d2 + 0.02) / 0.056, 2)) * (0.7 + 0.3 * Math.cos(u * 40 - tTotal * 0.9)) : 0;
          const a1 = c1 * aurStrength;
          const a2 = c2 * aurStrength * 0.78;
          frameRGB[o] += a1 * 24 + a2 * 124;
          frameRGB[o + 1] += a1 * 226 + a2 * 94;
          frameRGB[o + 2] += a1 * 144 + a2 * 232;
        }

        // 키르큐펠스포스 쌍둥이 폭포 실시간 물줄기 애니메이션
        for (let k = 0; k < d.fallIdx.length; k++) {
          const idx = d.fallIdx[k], u = d.fallU[k], v = d.fallV[k], o = idx * 3;
          const streak = 0.72 + 0.28 * Math.sin(v * 95 - tTotal * 12.0 + Math.sin(u * 180));
          const foam = v > 0.735 ? 1.25 : 1.0;
          frameRGB[o] = 158 * streak * foam;
          frameRGB[o + 1] = 198 * streak * foam;
          frameRGB[o + 2] = 228 * streak * foam;
        }

        // 전경 물웅덩이 오로라 & 코티지 반사
        for (let k = 0; k < d.waterIdx.length; k++) {
          const idx = d.waterIdx[k], u = d.waterU[k], v = d.waterV[k], o = idx * 3;
          const depth = (v - 0.72) / 0.28;
          const rip = 0.80 + 0.20 * Math.sin(v * 98 + tTotal * 3.2);
          const aw = Math.exp(-Math.pow((u - 0.38 + 0.12 * Math.sin(tTotal * 0.5)) / 0.36, 2)) * aurStrength * (1 - depth * 0.42);
          const cr = Math.exp(-Math.pow((u - 0.835) / 0.10, 2)) * (1 - depth * 0.5) * winFlick;
          const fr = Math.exp(-Math.pow((u - 0.645) / 0.11, 2)) * (1 - depth * 0.6) * 0.7;
          frameRGB[o] += (aw * 26 + cr * 165 + fr * 95) * rip;
          frameRGB[o + 1] += (aw * 126 + cr * 94 + fr * 118) * rip;
          frameRGB[o + 2] += (aw * 102 + cr * 28 + fr * 145) * rip;
        }

        for (let i = 0; i < d.snow.length; i++) {
          const s = d.snow[i];
          const cv = (s.v + s.spd * tTotal) % 1.0;
          const cu = (s.u + 0.015 * Math.sin(tTotal * 1.2 + s.phase) + 1.0) % 1.0;
          const sx = Math.floor(cu * (W - 1)), sy = Math.floor(cv * (H - 1));
          const o = (sy * W + sx) * 3;
          const add = 200 * s.bright;
          frameRGB[o] = Math.max(frameRGB[o], add);
          frameRGB[o + 1] = Math.max(frameRGB[o + 1], add * 1.05);
          frameRGB[o + 2] = Math.max(frameRGB[o + 2], add * 1.15);
        }

        return `aurora ${Math.round(clamp01(aurStrength) * 100)}%`;
      },
    };
  }

  // =========================================================================
  // SCENE 3: 부다페스트행 야간열차 (Budapest Night Express — Danube & Parliament)
  //  - 3D 원근 객실 + 파노라마 차창 밖 다뉴브강/국회의사당/세체니 다리 야경
  //  - 창틀/천장 가랜드 56개 + 테이블 미니트리 32개 = 88개
  // =========================================================================
  function createBudapestTrainScene(SCORE, NOTE_T) {
    let data = null;

    function buildAndBake() {
      const rand = makeRng(20261227);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=cabin, 1=table(반사), 2=window, 3=lamp, 4=miniTree
      const aoBuf = new Float32Array(N_PIX);
      aoBuf.fill(1.0);

      const tiers = [
        [0.44, 0.51, 0.004, 0.022],
        [0.49, 0.57, 0.011, 0.036],
        [0.54, 0.635, 0.018, 0.050],
      ];

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 0;
          let r = 42, g = 24, b = 18;

          // 마호가니 원목 패널 질감
          const wood = noise2(u * 35, v * 12);
          r = 46 + 18 * wood; g = 24 + 10 * wood; b = 16 + 6 * wood;

          // 천장 아치형 패널
          if (v < 0.14) {
            const rib = Math.abs(Math.sin(u * Math.PI * 10)) < 0.08;
            r = rib ? 28 : 54; g = rib ? 18 : 34; b = rib ? 14 : 24;
          }

          // 넓은 파노라마 차창 (0.14 ~ 0.86, v 0.17 ~ 0.59)
          const inWin = u >= 0.14 && u <= 0.86 && v >= 0.17 && v <= 0.59;
          const winFrame = u >= 0.12 && u <= 0.88 && v >= 0.15 && v <= 0.615;
          if (inWin) {
            // 중앙 얇은 창살
            if (Math.abs(u - 0.50) < 0.007) {
              mat = 0; r = 82; g = 46; b = 26;
            } else {
              mat = 2; r = 8; g = 14; b = 36;
            }
          } else if (winFrame) {
            mat = 0;
            r = 86; g = 48; b = 28;
            if (v >= 0.592) { r = 112; g = 68; b = 36; } // 창틀 선반
          }

          // 좌/우 버건디 벨벳 커튼 드레이프
          const cWave = 0.012 * Math.sin(v * 20);
          if ((u >= 0.105 && u <= 0.165 + cWave && v >= 0.14 && v <= 0.60) ||
              (u >= 0.835 - cWave && u <= 0.895 && v >= 0.14 && v <= 0.60)) {
            mat = 0;
            const fold = 0.62 + 0.38 * Math.sin(u * 210);
            r = 118 * fold; g = 24 * fold; b = 30 * fold;
          }

          // 좌/우 브라스 벽등 (0.065, 0.935)
          for (const lx of [0.065, 0.935]) {
            if (Math.abs(u - lx) < 0.020 && v >= 0.28 && v <= 0.35) {
              mat = 3; r = 255; g = 216; b = 132;
            } else if (Math.abs(u - lx) < 0.007 && v >= 0.35 && v <= 0.42) {
              mat = 0; r = 165; g = 132; b = 64;
            }
          }

          // 좌/우 벨벳 열차 좌석
          if ((u < 0.26 || u > 0.74) && v >= 0.62) {
            mat = 0;
            const tuft = 0.82 + 0.18 * Math.sin(v * 52) * Math.cos(u * 64);
            r = 112 * tuft; g = 28 * tuft; b = 34 * tuft;
          }

          // 앞쪽 원목 테이블 (0.23 ~ 0.77, v 0.64 ~ 1.0)
          if (u >= 0.23 && u <= 0.77 && v >= 0.64) {
            mat = 1;
            const grain = noise2(u * 40, v * 20);
            const depth = (v - 0.64) / 0.36;
            r = (86 + 22 * grain) * (0.72 + 0.28 * depth);
            g = (48 + 12 * grain) * (0.72 + 0.28 * depth);
            b = (26 + 7 * grain) * (0.72 + 0.28 * depth);
            // 흰색 레이스 테이블 러너 (중앙)
            if (u >= 0.40 && u <= 0.60 && v >= 0.64 && v <= 0.74) {
              r = 214; g = 204; b = 192;
            }
            // 브라스 테이블 테두리
            if (Math.abs(v - 0.646) < 0.008) { r = 178; g = 142; b = 66; }
          }

          // 테이블 위 핫초코 머그컵 (0.37, 0.66) + 접시
          if (u >= 0.340 && u <= 0.405 && v >= 0.705 && v <= 0.722) { mat = 0; r = 225; g = 218; b = 208; }
          if (u >= 0.352 && u <= 0.392 && v >= 0.652 && v <= 0.708) { mat = 0; r = 208; g = 46; b = 46; }
          if (u >= 0.356 && u <= 0.388 && v >= 0.648 && v <= 0.656) { mat = 0; r = 242; g = 232; b = 220; } // 마시멜로/거품

          // 테이블 위 미니 크리스마스 트리 (cx = 0.61)
          if (u >= 0.594 && u <= 0.626 && v >= 0.630 && v <= 0.668) { mat = 0; r = 165; g = 42; b = 38; } // 빨간 화분
          for (let t = 0; t < tiers.length; t++) {
            const [y0, y1, w0, w1] = tiers[t];
            if (v >= y0 && v <= y1) {
              const prog = (v - y0) / (y1 - y0);
              const hw = w0 + (w1 - w0) * prog;
              if (Math.abs(u - 0.61) <= hw + 0.005 * Math.sin(u * 140 + t)) {
                mat = 4;
                const n = noise2(u * 160, v * 130);
                const sh = 0.62 + 0.38 * prog;
                r = (14 + 20 * n) * sh; g = (66 + 66 * n) * sh; b = (26 + 24 * n) * sh;
              }
            }
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([2, 3]), 150);

      // 창문 픽셀 목록 & 벽등 조명 계수 프리베이크
      const winIdx = [], winU = [], winV = [];
      const lampK = new Float32Array(N_PIX);
      const tableTreeK = new Float32Array(N_PIX);
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          const mat = matBuf[idx];
          if (mat === 2) { winIdx.push(idx); winU.push(u); winV.push(v); continue; }
          for (const lx of [0.065, 0.935]) {
            const d = Math.pow((u - lx) / 0.24, 2) + Math.pow((v - 0.36) / 0.36, 2);
            if (d < 2.2) lampK[idx] += Math.exp(-d * 1.8) * 0.56;
          }
          const dt = Math.pow((u - 0.61) / 0.16, 2) + Math.pow((v - 0.56) / 0.22, 2);
          if (dt < 2.0) tableTreeK[idx] = Math.exp(-dt * 2.0) * 0.48;
        }
      }

      // 차창 상단/천장 가랜드 56개 + 테이블 미니트리 32개 = 88개
      const bulbs = [];
      for (let j = 0; j < 56; j++) {
        const frac = j / 55;
        const vx = 0.08 + frac * 0.84;
        const sag = Math.abs(Math.sin(frac * Math.PI * 4)) * 0.028;
        const vy = 0.138 + sag;
        bulbs.push({
          x: Math.max(2, Math.min(W - 3, Math.round(vx * (W - 1)))),
          y: Math.max(2, Math.min(H - 3, Math.round(vy * (H - 1)))),
          u: vx, v: vy,
          col: WARM_PALETTE[j % WARM_PALETTE.length],
          phase: rand() * Math.PI * 2,
          tOn: makeNoteTime(NOTE_T, SCORE.silentStart, j),
        });
      }
      bulbs.push(
        ...buildTreeBulbs(rand, NOTE_T, SCORE.silentStart, {
          startIdx: 56, count: 32, cx: 0.61, yBottom: 0.625, yTop: 0.455, wTop: 0.005, wRange: 0.046, swirls: 4.5,
        })
      );

      // 창밖 눈보라 (96개)
      const snow = [];
      for (let i = 0; i < 96; i++) {
        const near = i < 48;
        snow.push({
          u: rand(), v: rand(),
          spdX: near ? 0.55 + rand() * 0.28 : 0.22 + rand() * 0.14,
          spdY: near ? 0.12 + rand() * 0.08 : 0.05 + rand() * 0.04,
          bright: near ? 1.0 : 0.65,
        });
      }

      data = {
        albedoRGB, aoBuf, matBuf, edgeGlyph, bulbs,
        starX: Math.round(W * 0.61), starY: Math.round(H * 0.425),
        winIdx, winU, winV, lampK, tableTreeK, snow,
      };
    }

    return {
      id: 'budapest',
      icon: '🌉',
      label: '부다페스트 야간열차',
      snowCount: 96,
      ensureReady() { if (!data) buildAndBake(); return data; },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal, forceAllOn, treeWarmth } = st;
        const lampRamp = forceAllOn ? 1.0 : Math.min(1.0, Math.max(0.32, tTotal / 2.0));
        const cabinAmb = 0.52 + 0.26 * lampRamp + 0.28 * treeWarmth;
        const drift = (tTotal * 0.022) % 1.0; // 천천히 스쳐가는 부다페스트 다뉴브 야경
        const scrollNear = tTotal * 0.55;
        const bob = Math.sin(tTotal * 9.5) * 0.0025;

        for (let i = 0; i < N_PIX; i++) {
          const o = i * 3;
          const mat = d.matBuf[i];
          if (mat === 2) continue;
          let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
          if (mat === 3) { r *= lampRamp; g *= lampRamp; b *= lampRamp; }
          else { r *= cabinAmb; g *= cabinAmb; b *= cabinAmb; }
          const lk = d.lampK[i] * lampRamp;
          if (lk > 0) { r += lk * 175; g += lk * 118; b += lk * 48; }
          const tk = d.tableTreeK[i] * treeWarmth;
          if (tk > 0) { r += tk * 150; g += tk * 112; b += tk * 56; }
          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        const danubeY = 0.455;
        // 차창 밖 부다페스트 다뉴브강 + 국회의사당(Országház) + 세체니 다리(Chain Bridge)
        for (let k = 0; k < d.winIdx.length; k++) {
          const idx = d.winIdx[k], u = d.winU[k], v = d.winV[k] + bob, o = idx * 3;
          const skyT = clamp01((v - 0.17) / (danubeY - 0.17));
          let r = 8 + 16 * skyT, g = 14 + 22 * skyT, b = 36 + 48 * skyT;

          // 별 & 달
          if (v < 0.34 && hash2(Math.floor(u * 210), Math.floor(v * 95)) > 0.992) {
            r = 228; g = 236; b = 255;
          }
          const moonD = Math.hypot((u - 0.24) / 0.020, (v - 0.23) / 0.038);
          if (moonD <= 1.0) { r = 250; g = 242; b = 204; }
          else if (moonD < 2.8) {
            const mh = Math.exp(-moonD * 0.9) * 0.34;
            r += mh * 85; g += mh * 96; b += mh * 135;
          }

          // 느리게 흐르는 부다페스트 스카이라인 좌표 (uWrap 0..1)
          const uw = (u + drift) % 1.0;

          // 원경 겔레르트 언덕(Gellért Hill) 실루엣
          const hill = 0.39 + 0.035 * Math.sin(uw * Math.PI * 2 + 0.9);
          if (v >= hill && v < danubeY) {
            r = 22; g = 26; b = 46;
          }

          // 헝가리 국회의사당 (Országház) — 황금 조명 네오고딕 대칭 건축 (uw = 0.42..0.82)
          const pCenter = 0.62;
          const pdu = Math.abs(uw - pCenter);
          if (pdu <= 0.19 && v >= 0.265 && v < danubeY) {
            // 본관 날개
            const inWing = v >= 0.365 && pdu <= 0.185;
            // 중앙 돔 (붉은빛 상단 + 황금빛 네오고딕 둥근 지붕)
            const inDome = v >= 0.275 && v < 0.37 && Math.abs(pdu) <= 0.036 * Math.sqrt(Math.max(0, 1 - Math.pow((0.37 - v) / 0.105, 2)));
            const inSpire = v >= 0.252 && v < 0.285 && pdu <= 0.005;
            // 양쪽 소형 첨탑들
            const inTurret =
              (Math.abs(pdu - 0.068) < 0.007 || Math.abs(pdu - 0.132) < 0.007 || Math.abs(pdu - 0.175) < 0.006) &&
              v >= 0.315 && v < 0.37;
            if (inWing || inDome || inSpire || inTurret) {
              const winGrid = inWing && v > 0.382 && v < 0.440 && Math.sin(uw * 260) > 0.35 && Math.sin(v * 180) > 0.15;
              if (inSpire) { r = 252; g = 210; b = 112; }
              else if (inDome) { r = v < 0.305 ? 196 : 238; g = v < 0.305 ? 72 : 186; b = v < 0.305 ? 64 : 92; }
              else if (winGrid) { r = 255; g = 224; b = 128; }
              else { r = 208; g = 158; b = 78; }
            }
          }

          // 세체니 다리 (Széchenyi Lánchíd) — 쌍둥이 석조 교각 & 현수교 케이블 (uw = 0.06..0.40)
          const b0 = 0.06, b1 = 0.40;
          if (uw >= b0 && uw <= b1 && v >= 0.335 && v < danubeY + 0.01) {
            const tower1 = Math.abs(uw - 0.155) < 0.012 && v >= 0.338;
            const tower2 = Math.abs(uw - 0.305) < 0.012 && v >= 0.338;
            const deck = Math.abs(v - 0.422) < 0.008;
            // 현수교 케이블 (포물선)
            const tMid = (uw - 0.230) / 0.075;
            const cableMid = 0.350 + 0.062 * (1 - tMid * tMid);
            const cableSide = uw < 0.155 ? 0.350 + ((0.155 - uw) / 0.095) * 0.072 : uw > 0.305 ? 0.350 + ((uw - 0.305) / 0.095) * 0.072 : 1.0;
            const onCable = (Math.abs(uw - 0.230) <= 0.075 && Math.abs(v - cableMid) < 0.006) || Math.abs(v - cableSide) < 0.006;
            if (tower1 || tower2) {
              const arch = (v > 0.372 && v < 0.415) && (Math.abs(uw - 0.155) < 0.005 || Math.abs(uw - 0.305) < 0.005);
              if (arch) { r = 24; g = 30; b = 50; }
              else { r = 216; g = 182; b = 112; }
            } else if (deck) {
              r = 250; g = 210; b = 114;
            } else if (onCable) {
              const lampDot = Math.sin(uw * 280) > 0.45;
              r = lampDot ? 255 : 196; g = lampDot ? 232 : 158; b = lampDot ? 148 : 88;
            }
          }

          // 다뉴브강 (Danube River) — 국회의사당 & 세체니 다리 황금빛 물결 반사
          if (v >= danubeY) {
            const depth = clamp01((v - danubeY) / (0.59 - danubeY));
            const rip = 0.72 + 0.28 * Math.sin(v * 145 + tTotal * 3.8 + Math.sin(u * 40));
            const parlRefl = Math.exp(-Math.pow((uw - pCenter) / 0.16, 2)) * (1 - depth * 0.55);
            const bridgeRefl = Math.exp(-Math.pow((uw - 0.230) / 0.14, 2)) * (1 - depth * 0.62);
            const gold = (parlRefl * 1.15 + bridgeRefl * 0.85) * rip;
            r = 14 + gold * 195;
            g = 22 + gold * 140;
            b = 48 + gold * 56;
          }

          // 근경 철교/전신주 빠르게 스침
          const poleSlot = ((u + scrollNear * 0.35) % 1 + 1) % 1;
          if (poleSlot < 0.012 && v >= 0.17 && v <= 0.59) { r = 24; g = 24; b = 34; }

          // 차창 테두리 미세 성에(서리) 반사
          const winEdgeD = Math.min(u - 0.14, 0.86 - u, d.winV[k] - 0.17, 0.59 - d.winV[k]);
          if (winEdgeD < 0.014) {
            const frost = (1 - winEdgeD / 0.014) * 0.28;
            r = r * (1 - frost) + 188 * frost;
            g = g * (1 - frost) + 214 * frost;
            b = b * (1 - frost) + 244 * frost;
          }

          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        // 창밖 비스듬히 스쳐가는 눈발
        for (let i = 0; i < d.snow.length; i++) {
          const s = d.snow[i];
          const su = 0.14 + ((s.u - s.spdX * tTotal) % 0.72 + 0.72) % 0.72;
          const sv = 0.17 + ((s.v + s.spdY * tTotal) % 0.42);
          const sx = Math.floor(su * (W - 1)), sy = Math.floor(sv * (H - 1));
          if (sx >= 0 && sx < W && sy >= 0 && sy < H && d.matBuf[sy * W + sx] === 2) {
            const o = (sy * W + sx) * 3;
            const add = 216 * s.bright;
            frameRGB[o] = Math.max(frameRGB[o], add);
            frameRGB[o + 1] = Math.max(frameRGB[o + 1], add * 1.05);
            frameRGB[o + 2] = Math.max(frameRGB[o + 2], add * 1.12);
          }
        }

        // 좌/우 브라스 벽등 할로
        addGlow(frameRGB, Math.round(W * 0.065), Math.round(H * 0.315), 265 * lampRamp, 198 * lampRamp, 96 * lampRamp, 4, 0.9);
        addGlow(frameRGB, Math.round(W * 0.935), Math.round(H * 0.315), 265 * lampRamp, 198 * lampRamp, 96 * lampRamp, 4, 0.9);

        // 핫초코 머그컵 김
        for (let k = 0; k < 5; k++) {
          const prog = (tTotal * 0.48 + k * 0.2) % 1.0;
          const sx = Math.round((0.372 + 0.006 * Math.sin(tTotal * 3 + k * 1.7 + prog * 6)) * (W - 1));
          const sy = Math.round((0.646 - prog * 0.055) * (H - 1));
          if (sx >= 0 && sx < W && sy >= 0 && sy < H) {
            const fade = Math.sin(prog * Math.PI) * 62;
            const o = (sy * W + sx) * 3;
            frameRGB[o] += fade; frameRGB[o + 1] += fade; frameRGB[o + 2] += fade * 1.05;
          }
        }

        const kmh = Math.round(58 + 5 * Math.sin(tTotal * 0.5));
        return `budapest ${kmh}km/h`;
      },
    };
  }

  // =========================================================================
  // SCENE 4: 프라하 크리스마스 마켓 (Prague Old Town Square Market)
  //  - 틴 성당 쌍둥이 고딕 첨탑 + 구시청사 천문시계탑 + 얀 후스 동상 + 붉은 지붕 마켓 가판대
  //  - 중앙 우측 대형 트리 전구 64개 + 마켓 가판대 처마 가랜드 24개 = 88개
  // =========================================================================
  function createPragueScene(SCORE, NOTE_T) {
    let data = null;

    function buildAndBake() {
      const rand = makeRng(20261228);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=solid, 1=cobble, 2=sky, 3=warmGlow, 4=tree, 5=ornament
      const aoBuf = new Float32Array(N_PIX);
      aoBuf.fill(1.0);

      const groundY = 0.725;
      const treeCx = 0.592;
      const husCx = 0.340;
      const tiers = [
        [0.18, 0.28, 0.006, 0.045],
        [0.25, 0.37, 0.018, 0.070],
        [0.33, 0.46, 0.032, 0.096],
        [0.41, 0.55, 0.046, 0.120],
        [0.50, 0.64, 0.064, 0.142],
        [0.58, 0.73, 0.080, 0.160],
      ];

      const ornaments = [
        [treeCx - 0.015, 0.30, [238, 48, 52]], [treeCx + 0.016, 0.34, [248, 208, 86]],
        [treeCx - 0.035, 0.41, [235, 242, 250]], [treeCx + 0.035, 0.43, [238, 48, 52]],
        [treeCx - 0.006, 0.49, [248, 208, 86]], [treeCx - 0.052, 0.55, [238, 48, 52]],
        [treeCx + 0.050, 0.56, [235, 242, 250]], [treeCx - 0.026, 0.63, [248, 208, 86]],
        [treeCx + 0.028, 0.65, [238, 48, 52]], [treeCx - 0.066, 0.69, [248, 208, 86]],
        [treeCx + 0.068, 0.68, [238, 48, 52]],
      ];

      const stalls = [
        { x0: 0.01, x1: 0.132, roofY: 0.51, bodyY: 0.565, stripe: true },
        { x0: 0.138, x1: 0.232, roofY: 0.53, bodyY: 0.58, stripe: false },
        { x0: 0.755, x1: 0.862, roofY: 0.53, bodyY: 0.58, stripe: false },
        { x0: 0.868, x1: 0.99, roofY: 0.51, bodyY: 0.565, stripe: true },
      ];

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          // 프라하 겨울 황혼~밤하늘 (보랏빛 남색 그라데이션)
          const st = clamp01(v / groundY);
          r = 12 + 28 * st; g = 14 + 26 * st; b = 42 + 60 * st;
          if (v < 0.44 && hash2(Math.floor(u * 195), Math.floor(v * 92)) > 0.991) {
            r = 232; g = 238; b = 255;
          }
          const mD = Math.hypot((u - 0.16) / 0.022, (v - 0.15) / 0.042);
          if (mD <= 1.0) { r = 250; g = 242; b = 202; }
          else if (mD < 3.2) {
            const mh = Math.exp(-mD * 0.9) * 0.36;
            r += mh * 90; g += mh * 95; b += mh * 140;
          }

          // 좌측: 구시청사 천문시계탑
          if (v >= 0.15 && v < groundY) {
            if (u >= 0.245 && u <= 0.310 && v >= 0.29) {
              mat = 0; r = 36; g = 34; b = 48;
              if (Math.abs(u - 0.277) < 0.026 && v >= 0.31 && v <= 0.35) { r = 52; g = 46; b = 62; }
              // 천문시계 다이얼 (상/하 황금빛 원반)
              if (Math.hypot((u - 0.277) / 0.015, (v - 0.41) / 0.026) < 1.0) {
                mat = 3; r = 250; g = 208; b = 112;
                if (Math.hypot((u - 0.277) / 0.008, (v - 0.41) / 0.014) < 1.0) {
                  r = 68; g = 104; b = 178; // 천문시계 블루 코어
                }
              }
              if (Math.hypot((u - 0.277) / 0.012, (v - 0.465) / 0.020) < 1.0) {
                mat = 3; r = 236; g = 188; b = 96;
              }
            }
            // 시계탑 뾰족한 고딕 지붕
            if (v >= 0.15 && v < 0.29 && Math.abs(u - 0.277) <= ((v - 0.15) / 0.14) * 0.036) {
              mat = 0; r = v < 0.19 ? 198 : 26; g = v < 0.19 ? 210 : 30; b = v < 0.19 ? 236 : 48;
            }
          }

          // 우측 중앙: 틴 성당(Týn Church) 쌍둥이 고딕 첨탑
          if (v >= 0.10 && v < groundY) {
            if (u >= 0.630 && u <= 0.785 && v >= 0.38) {
              mat = 0; r = 42; g = 38; b = 52;
              if (v >= 0.46 && v <= 0.56 && (Math.abs(u - 0.707) < 0.010)) {
                mat = 3; r = 246; g = 200; b = 108;
              }
            }
            for (const tx of [0.663, 0.751]) {
              if (u >= tx - 0.024 && u <= tx + 0.024 && v >= 0.28 && v < 0.39) {
                mat = 0; r = 38; g = 36; b = 50;
              }
              if (v >= 0.11 && v < 0.28 && Math.abs(u - tx) <= ((v - 0.11) / 0.17) * 0.028) {
                mat = 0;
                const isTip = v < 0.15;
                r = isTip ? 235 : 24; g = isTip ? 198 : 26; b = isTip ? 92 : 44;
              }
              for (const ox of [-0.022, 0.022]) {
                if (v >= 0.19 && v < 0.29 && Math.abs(u - (tx + ox)) <= ((v - 0.19) / 0.10) * 0.008) {
                  mat = 0; r = v < 0.21 ? 232 : 28; g = v < 0.21 ? 192 : 30; b = v < 0.21 ? 88 : 48;
                }
              }
            }
          }

          // 원경 프라하 구시가지 바로크 파사드 (어두운 얀 후스 청동 실루엣을 돋보이게 하는 따뜻한 야간 외벽)
          if (v >= 0.45 && v < groundY && u > 0.21 && u < 0.78 && mat === 2) {
            const bIdx = Math.floor((u - 0.21) / 0.082);
            const bLocal = ((u - 0.21) % 0.082) / 0.082;
            const roofH = [0.505, 0.485, 0.468, 0.482, 0.495, 0.478, 0.492][bIdx % 7];
            // 바로크 곡선 박공 지붕
            const gable = roofH - 0.024 * Math.sin(bLocal * Math.PI);
            if (v >= gable) {
              mat = 0;
              if (v < gable + 0.015) {
                r = 185; g = 198; b = 224; // 지붕 눈
              } else if (v < roofH + 0.025) {
                r = 88; g = 42; b = 40; // 프라하 붉은 테라코타 지붕
              } else {
                // 야간 조명 받은 프라하 파스텔 파사드 (크림/오커/로즈 톤)
                const palettes = [
                  [78, 70, 76], [90, 74, 68], [86, 80, 66], [76, 68, 74],
                ];
                const pal = palettes[bIdx % palettes.length];
                const colShade = Math.abs(bLocal - 0.5) > 0.45 ? 0.78 : 1.0;
                r = pal[0] * colShade; g = pal[1] * colShade; b = pal[2] * colShade;
                // 규칙적인 창문 격자
                const winCol = (bLocal * 3) % 1;
                const winRow = ((v - roofH) * 26) % 1;
                if (v > roofH + 0.04 && winCol > 0.28 && winCol < 0.72 && winRow > 0.24 && winRow < 0.76) {
                  const lit = ((bIdx * 7 + Math.floor(bLocal * 3) * 3 + Math.floor(v * 26)) % 3) !== 0;
                  if (lit) { mat = 3; r = 238; g = 188; b = 104; }
                  else { r *= 0.55; g *= 0.55; b *= 0.62; }
                }
              }
            }
          }

          // 좌/우 크리스마스 마켓 목조 가판대
          for (const st2 of stalls) {
            if (u >= st2.x0 && u <= st2.x1 && v >= st2.roofY && v < groundY) {
              if (v < st2.bodyY) {
                mat = 0;
                const underLip = v > st2.bodyY - 0.012;
                const stripeR = st2.stripe && ((Math.floor((u - st2.x0) * 90) & 1) === 0);
                if (v < st2.roofY + 0.014) { r = 220; g = 232; b = 248; }
                else if (underLip) { r = 98; g = 30; b = 32; }
                else if (stripeR) { r = 196; g = 42; b = 46; }
                else { r = 222; g = 206; b = 188; }
              } else if (v < 0.655 && u > st2.x0 + 0.012 && u < st2.x1 - 0.012) {
                mat = 3;
                const gFade = 1.0 - Math.abs(v - 0.61) * 6;
                r = 252 * (0.85 + 0.15 * gFade); g = 188 * (0.82 + 0.18 * gFade); b = 86;
              } else {
                mat = 0;
                const plank = Math.sin(v * 160) * 10;
                r = 88 + plank; g = 52 + plank * 0.6; b = 32 + plank * 0.4;
              }
            }
          }

          // 광장 젖은 코블스톤 바닥 + 적설
          if (v >= groundY) {
            mat = 1;
            const depth = Math.max(0.01, clamp01((v - groundY) / (1 - groundY)));
            const pU = (u - 0.5) / (depth + 0.18);
            const row = Math.floor(Math.sqrt(depth) * 19);
            const col = Math.floor(pU * 6.8 + (row % 2) * 0.5);
            const seam = (Math.sqrt(depth) * 19) % 1 < 0.12 || ((pU * 6.8 + (row % 2) * 0.5 + 100) % 1) < 0.10;
            const snowPatch = noise2(pU * 4.2, depth * 7.8);
            const base = 34 + ((row * 17 + col * 31) % 5) * 4;
            const dShade = 0.66 + 0.34 * depth;
            if (snowPatch > 0.69 && !seam) {
              r = 166 * dShade; g = 182 * dShade; b = 216 * dShade;
            } else {
              const s = seam ? 0.48 : 1.0;
              r = base * dShade * s; g = (base + 2) * dShade * s; b = (base + 12) * dShade * s;
            }
          }

          // 중앙 우측 대형 크리스마스 트리
          if (u >= treeCx - 0.018 && u <= treeCx + 0.018 && v >= 0.70 && v <= 0.765) {
            mat = 0; r = 56; g = 34; b = 18;
          }
          for (let t = 0; t < tiers.length; t++) {
            const [y0, y1, w0, w1] = tiers[t];
            if (v >= y0 && v <= y1) {
              const prog = (v - y0) / (y1 - y0);
              const hw = w0 + (w1 - w0) * prog;
              const droop = 0.009 * Math.sin((u - treeCx) * 95 + t * 2.0) * prog;
              const dxC = u - treeCx;
              if (Math.abs(dxC) <= hw + droop) {
                mat = 4;
                const n = noise2(u * 135, v * 115);
                const sh = 0.56 + 0.44 * prog;
                r = (10 + 18 * n) * sh; g = (56 + 64 * n) * sh; b = (24 + 22 * n) * sh;
                const gPhase = (v - 0.19) * 27.0 - dxC * 10.0;
                if (Math.abs(Math.sin(gPhase)) < 0.056 && Math.abs(dxC) < hw * 0.86) {
                  r = 192; g = 152; b = 62;
                }
              }
            }
          }

          for (const [ox, oy, oc] of ornaments) {
            const dx = (u - ox) / 0.0085;
            const dy = (v - oy) / 0.0155;
            const d2 = dx * dx + dy * dy;
            if (d2 <= 1.0) {
              mat = 5;
              const spec = dx < -0.1 && dy < -0.1 && d2 < 0.42 ? 85 : 0;
              const rim = d2 > 0.72 ? 0.78 : 1.0;
              r = Math.min(255, oc[0] * rim + spec);
              g = Math.min(255, oc[1] * rim + spec);
              b = Math.min(255, oc[2] * rim + spec);
            }
          }

          // -----------------------------------------------------------------
          // 얀 후스 기념비 (Pomník Mistra Jana Husa — Ladislav Šaloun, 1915)
          //  실사 구도 충실 반영 (mat=6: 짙은 흑청동 전용 머티리얼로 과노출 방지):
          //  1) 하단 넓은 5단 타원 곡선 화강암 계단 (기단과 빈틈없이 밀착)
          //  2) 거친 밝은 회색 화강암 비대칭 거대 기단 + 좌우 날개 좌대
          //     + 상단 음각 비문 띠 + 중앙 아르누보 S자 물결 양각 부조
          //  3) 좌측 중반 우뚝 솟은 얀 후스 입상 (뚜렷한 머리·목·넓은 어깨·세로 주름 망토·우측 자락)
          //  4) 좌측 웅크린 인물 군상 & 우측 사선 청동 모노리스 + 기대어 선 전사/모자상
          // -----------------------------------------------------------------
          const hdu = u - husCx;
          const hadu = Math.abs(hdu);

          // 1) 넓은 5단 원형 곡선 화강암 계단 (v: 0.768 ~ 0.875)
          const stepRadius = 0.168;
          if (hadu <= stepRadius && v >= 0.765 && v <= 0.882) {
            const curve = (1.0 - Math.pow(hdu / stepRadius, 2)) * 0.020;
            const sv = v - curve;
            if (sv >= 0.768 && sv <= 0.858) {
              const stepFloat = (sv - 0.768) / 0.018; // 5단
              const stepIdx = Math.floor(stepFloat);
              const stepFrac = stepFloat - stepIdx;
              const allowedW = 0.122 + stepIdx * 0.010;
              if (hadu <= allowedW) {
                mat = 0;
                const gn = noise2(u * 125, v * 95) * 10;
                const sideShade = 1.0 - 0.18 * (hadu / allowedW);
                if (stepFrac > 0.82) {
                  // 계단 경계 짙은 수평 그림자선
                  r = (34 + gn * 0.4) * sideShade;
                  g = (36 + gn * 0.4) * sideShade;
                  b = (42 + gn * 0.4) * sideShade;
                } else if (stepFrac > 0.40) {
                  // 어두운 화강암 수직 디딤면
                  r = (66 + gn) * sideShade;
                  g = (69 + gn) * sideShade;
                  b = (77 + gn) * sideShade;
                } else {
                  // 밝은 계단 윗면
                  const frost = noise2(u * 65 + 2, v * 65) > 0.72 ? 22 : 0;
                  r = (114 + gn + frost) * sideShade;
                  g = (118 + gn + frost) * sideShade;
                  b = (128 + gn + frost * 1.1) * sideShade;
                }
              }
            }
          }

          // 2) 비대칭 거대 화강암 기단 + 좌우 날개 좌대 (계단 윗면과 완전히 밀착)
          const plinthBot = 0.774 + (1.0 - Math.min(1, Math.pow(hdu / stepRadius, 2))) * 0.020;
          let plinthTop = 9.0;
          let isWing = false;
          if (hdu >= -0.094 && hdu <= 0.082) {
            const norm = (hdu + 0.094) / 0.176;
            plinthTop = 0.674 - 0.010 * Math.sin(norm * Math.PI) + (norm < 0.24 ? (0.24 - norm) * 0.036 : 0);
          } else if (hdu >= -0.126 && hdu < -0.094) {
            plinthTop = 0.712 + (-0.094 - hdu) * 0.22;
            isWing = true;
          } else if (hdu > 0.082 && hdu <= 0.124) {
            plinthTop = 0.704 + (hdu - 0.082) * 0.18;
            isWing = true;
          }

          if (v >= plinthTop && v <= plinthBot) {
            mat = 0;
            const gn = (noise2(u * 140, v * 110) - 0.5) * 18;
            const coarse = (noise2(u * 45, v * 38) - 0.5) * 14;
            const facetShade = isWing
              ? (hdu < 0 ? 0.72 : 0.78)
              : (hdu < -0.072 ? 0.80 : hdu > 0.062 ? 0.70 : 1.0);
            const vertGrad = 0.88 + 0.16 * (1.0 - clamp01((v - plinthTop) / (plinthBot - plinthTop)));
            let pr = (106 + gn + coarse) * facetShade * vertGrad;
            let pg = (108 + gn + coarse) * facetShade * vertGrad;
            let pb = (116 + gn + coarse) * facetShade * vertGrad;

            // 기단 최상단 모서리 눈/서리
            if (v < plinthTop + 0.008) {
              pr = 168 + gn * 0.4; pg = 180 + gn * 0.4; pb = 202 + gn * 0.4;
            } else if (!isWing) {
              // 2-a) 상단 음각 비문 띠 ("MILUJTE SE, PRAVDY KAŽDÉMU PŘEJTE")
              const textY = plinthTop + 0.022;
              if (Math.abs(v - textY) < 0.008 && hdu > -0.078 && hdu < 0.064) {
                const glyphTick = Math.sin(u * 480) * Math.cos(u * 175 + 0.6);
                if (glyphTick > 0.15) {
                  pr *= 0.46; pg *= 0.46; pb *= 0.50;
                }
              }

              // 2-b) 정면 중앙 아르누보 물결 양각 부조 (강한 명암 대비)
              const relU = (hdu + 0.004) / 0.072;
              const wave1 = 0.744 + 0.017 * Math.sin(relU * 5.0 - 0.5) - 0.012 * relU;
              const wave2 = 0.764 + 0.013 * Math.sin(relU * 5.8 + 0.8) - 0.008 * relU;
              const dW1 = v - wave1;
              const dW2 = v - wave2;
              if (Math.abs(relU) < 0.96) {
                if ((dW1 > -0.008 && dW1 < 0.0) || (dW2 > -0.007 && dW2 < 0.0)) {
                  pr += 34; pg += 34; pb += 30; // 양각 하이라이트 능선
                } else if ((dW1 >= 0.0 && dW1 < 0.011) || (dW2 >= 0.0 && dW2 < 0.009)) {
                  pr *= 0.48; pg *= 0.48; pb *= 0.54; // 깊은 음각 그림자 골
                }
              }
              // 기단 하단 계단 접지 그림자
              if (v > plinthBot - 0.009) {
                pr *= 0.58; pg *= 0.58; pb *= 0.62;
              }
            }
            r = pr; g = pg; b = pb;
          }

          // 3) 청동 군상 전용 셰이더 (mat=6: 짙은 흑청동 본연의 무게감 + 청록 림라이트)
          const shadeBronze = (localX, hw, topDist, facetBias = 0) => {
            mat = 6;
            const fold = 0.65 + 0.35 * Math.sin((u - husCx) * 230 + v * 28);
            const micro = (noise2(u * 170, v * 140) - 0.5) * 10;
            const edgeRatio = Math.min(1, Math.abs(localX) / Math.max(hw, 0.004));
            const rim = edgeRatio > 0.70 ? 1.55 : 1.0;
            const lightSide = localX > 0 ? 1.18 : 0.86;
            if (topDist < 0.0055 && localX < hw * 0.35) {
              // 청동 상단 모서리 은은한 눈/서리 포인트
              r = 148 + micro * 0.4; g = 166 + micro * 0.4; b = 186 + micro * 0.4;
            } else {
              // 실제 사진의 짙은 흑청동(#263030) + 미세한 베르디그리 광택
              const base = (24 + 20 * fold + facetBias * 20) * rim * lightSide;
              r = Math.max(14, base * 0.88 + micro * 0.4);
              g = Math.max(18, base * 1.12 + micro * 0.5);
              b = Math.max(18, base * 1.06 + micro * 0.5);
            }
          };

          // 3-a) 왼쪽 웅크린/쓰러진 인물 군상 (hdu: -0.114 ~ -0.042)
          if (hdu >= -0.114 && hdu <= -0.072 && v >= 0.664 && v <= 0.716) {
            const p = clamp01((v - 0.664) / 0.052);
            const c = -0.090 - 0.011 * p;
            const hw = 0.008 + 0.015 * Math.sqrt(p);
            if (Math.abs(hdu - c) <= hw) shadeBronze(hdu - c, hw, v - 0.664, -0.08);
          }
          if (hdu >= -0.088 && hdu <= -0.036 && v >= 0.624 && v <= 0.684) {
            const archTop = 0.628 + 0.028 * Math.pow((hdu + 0.062) / 0.027, 2);
            if (v >= archTop) shadeBronze(hdu + 0.062, 0.025, v - archTop, 0.08);
          }
          if (Math.hypot((hdu + 0.066) / 0.0085, (v - 0.622) / 0.013) <= 1.0) {
            shadeBronze(hdu + 0.066, 0.0085, v - 0.609, 0.22);
          }

          // 3-b) 우측 사선 청동 모노리스(방패/석판) + 전사/어머니 군상 (hdu: +0.002 ~ +0.108)
          if (hdu >= 0.002 && hdu <= 0.046 && v >= 0.634 && v <= 0.682) {
            const top = 0.638 + 0.022 * Math.pow((hdu - 0.026) / 0.024, 2);
            if (v >= top) shadeBronze(hdu - 0.026, 0.022, v - top, 0.04);
          }
          if (hdu >= 0.020 && hdu <= 0.058 && v >= 0.590 && v <= 0.680) {
            const p = clamp01((v - 0.590) / 0.090);
            const c = 0.038 - 0.005 * p;
            const hw = 0.011 + 0.011 * p;
            if (Math.abs(hdu - c) <= hw) shadeBronze(hdu - c, hw, v - 0.590, 0.14);
          }
          // 우측 군상 두상 2개
          for (const [hx, hy] of [[0.036, 0.580], [0.056, 0.576]]) {
            if (Math.hypot((hdu - hx) / 0.008, (v - hy) / 0.013) <= 1.0) {
              shadeBronze(hdu - hx, 0.008, v - (hy - 0.013), 0.26);
            }
          }
          // 사선 청동 모노리스/석판 (뚜렷한 2면 각진 음영)
          if (v >= 0.594 && v <= 0.692) {
            const p = clamp01((v - 0.594) / 0.098);
            const monoCenter = 0.055 + 0.008 * (1.0 - p);
            const monoHw = 0.016 + 0.004 * p;
            const md = hdu - monoCenter;
            if (Math.abs(md) <= monoHw) {
              const isSideFace = md > monoHw * 0.38;
              const isLeftRim = md < -monoHw * 0.72;
              mat = 6;
              const gn = (noise2(u * 130, v * 110) - 0.5) * 10;
              const lit = isSideFace ? 0.45 : isLeftRim ? 1.55 : (1.05 - md * 5.0);
              r = (44 + gn) * lit;
              g = (56 + gn) * lit;
              b = (58 + gn) * lit;
            }
          }
          // 우측 끝 몸을 숙여 팔을 뻗은 인물 실루엣
          if (hdu >= 0.070 && hdu <= 0.100 && v >= 0.624 && v <= 0.706) {
            const p = clamp01((v - 0.624) / 0.082);
            const c = 0.080 + 0.008 * p;
            const hw = 0.009 + 0.009 * p;
            if (Math.abs(hdu - c) <= hw) shadeBronze(hdu - c, hw, v - 0.624, -0.06);
          }
          if (hdu >= 0.085 && hdu <= 0.110 && Math.abs(v - (0.652 + (hdu - 0.085) * 0.52)) < 0.007) {
            shadeBronze(0.004, 0.008, 0.01, 0.18);
          }

          // 3-c) 중앙 약간 좌측에 우뚝 솟은 얀 후스 입상 (명확한 인체 실루엣: 머리-목-어깨-긴 망토-자락)
          const husU = husCx - 0.030;
          const duH = u - husU;

          // 우측 하단으로 유려하게 끌리는 긴 망토 자락 (Trailing Cloak)
          if (v >= 0.598 && v <= 0.684 && duH >= 0.008 && duH <= 0.056) {
            const p = clamp01((v - 0.598) / 0.086);
            const trailMax = 0.014 + 0.040 * Math.pow(p, 1.3);
            if (duH <= trailMax) {
              const dr = duH / Math.max(trailMax, 0.005);
              shadeBronze(duH, trailMax, v - (0.598 + dr * 0.042), 0.14 - dr * 0.24);
            }
          }

          // 얀 후스 본체 — 넓은 어깨에서 단단히 수직 낙하하는 굵은 주름 망토 (v: 0.512 ~ 0.682)
          if (v >= 0.512 && v <= 0.682) {
            const p = clamp01((v - 0.512) / 0.170);
            // 어깨(p=0.0..0.12)가 넓고 자연스럽게 이어지며 몸통이 곧게 낙하
            const shoulder = p < 0.10 ? (0.0115 + (p / 0.10) * 0.008) : 0.0195;
            const skirt = p > 0.55 ? ((p - 0.55) / 0.45) * 0.0075 : 0;
            const hw = shoulder + skirt;
            const ld = duH - 0.002 * p;
            if (Math.abs(ld) <= hw) {
              mat = 6;
              // 굵고 깊은 수직 수도사 망토 주름
              const pleats = 0.58 + 0.42 * Math.cos(ld * 520 + p * 1.8);
              const rim = Math.abs(ld) > hw * 0.72 ? 1.58 : 1.0;
              const sideLit = ld > -0.003 ? 1.15 : 0.84;
              const collarShade = p < 0.06 ? 1.12 : 1.0;
              const base = (22 + 24 * pleats) * rim * sideLit * collarShade;
              r = base * 0.86;
              g = base * 1.12;
              b = base * 1.06;
            }
          }

          // 잘록한 목 (머리-어깨 연결, v: 0.504 ~ 0.514)
          if (v >= 0.504 && v <= 0.514 && Math.abs(duH) <= 0.0068) {
            mat = 6; r = 24; g = 32; b = 31;
          }

          // 얀 후스의 수염 있는 머리 (v: 0.474 ~ 0.508)
          const headDx = (duH - 0.001) / 0.010;
          const headDy = (v - 0.491) / 0.0175;
          if (headDx * headDx + headDy * headDy <= 1.0) {
            mat = 6;
            // 이마·광대 밝고, 수염(하단)은 짙은 청동 입체감
            const topRim = headDy < -0.58 ? 1.38 : 1.0;
            const beard = headDy > 0.25 ? 0.68 : 1.05;
            const faceLit = (headDx > -0.18 ? 1.38 : 0.82) * beard * topRim;
            r = 38 * faceLit;
            g = 52 * faceLit;
            b = 50 * faceLit;
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([2, 3, 5]), 136);
      const stallK = new Float32Array(N_PIX);
      const treeK = new Float32Array(N_PIX);
      const husK = new Float32Array(N_PIX);
      const cobbleReflK = new Float32Array(N_PIX);
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          const mat = matBuf[idx];
          if (mat === 2) continue;
          const dt = Math.pow((u - treeCx) / 0.22, 2) + Math.pow((v - 0.52) / 0.34, 2);
          if (dt < 2.0) treeK[idx] = Math.exp(-dt * 2.0) * 0.42;
          // 얀 후스 동상 기단 하단 업라이트 (화강암 기단과 계단 강조, 청동은 과노출되지 않게 절제)
          const dhL = Math.pow((u - (husCx - 0.032)) / 0.12, 2) + Math.pow((v - 0.72) / 0.18, 2);
          const dhR = Math.pow((u - (husCx + 0.055)) / 0.11, 2) + Math.pow((v - 0.74) / 0.16, 2);
          if (dhL < 2.2) husK[idx] += Math.exp(-dhL * 2.0) * 0.34;
          if (dhR < 2.0) husK[idx] += Math.exp(-dhR * 2.1) * 0.26;
          const dL = Math.pow((u - 0.12) / 0.18, 2) + Math.pow((v - 0.62) / 0.22, 2);
          const dR = Math.pow((u - 0.88) / 0.18, 2) + Math.pow((v - 0.62) / 0.22, 2);
          if (dL < 2.0) stallK[idx] += Math.exp(-dL * 1.9) * 0.54;
          if (dR < 2.0) stallK[idx] += Math.exp(-dR * 1.9) * 0.54;
          if (mat === 1) {
            const depth = (v - groundY) / (1 - groundY);
            cobbleReflK[idx] =
              (Math.exp(-Math.pow((u - treeCx) / 0.15, 2)) * 0.7 +
                Math.exp(-Math.pow((u - husCx) / 0.14, 2)) * 0.55 +
                Math.exp(-Math.pow((u - 0.12) / 0.11, 2)) * 0.85 +
                Math.exp(-Math.pow((u - 0.88) / 0.11, 2)) * 0.85) *
              (1 - depth * 0.58);
          }
        }
      }

      // 트리 64개 + 좌/우 마켓 처마 가랜드 24개 = 88개
      const bulbs = buildTreeBulbs(rand, NOTE_T, SCORE.silentStart, {
        startIdx: 0, count: 64, cx: treeCx, yBottom: 0.71, yTop: 0.21, wTop: 0.013, wRange: 0.142, swirls: 6.4,
      });
      for (let j = 0; j < 24; j++) {
        const isLeft = j < 12;
        const k = isLeft ? j : j - 12;
        const vx = isLeft ? 0.02 + k * 0.019 : 0.76 + k * 0.019;
        const sag = Math.sin((k / 11) * Math.PI) * 0.020;
        const vy = 0.562 + sag;
        bulbs.push({
          x: Math.max(2, Math.min(W - 3, Math.round(vx * (W - 1)))),
          y: Math.max(2, Math.min(H - 3, Math.round(vy * (H - 1)))),
          u: vx, v: vy,
          col: WARM_PALETTE[j % WARM_PALETTE.length],
          phase: rand() * Math.PI * 2,
          tOn: makeNoteTime(NOTE_T, SCORE.silentStart, 64 + j),
        });
      }

      const snow = [];
      for (let i = 0; i < 84; i++) {
        const near = i < 38;
        snow.push({
          u: rand(), v: rand(),
          spd: near ? 0.072 + rand() * 0.048 : 0.032 + rand() * 0.028,
          phase: rand() * Math.PI * 2,
          bright: near ? 0.98 : 0.6,
        });
      }

      data = {
        albedoRGB, aoBuf, matBuf, edgeGlyph, bulbs,
        starX: Math.round(W * treeCx), starY: Math.round(H * 0.165),
        stallK, treeK, husK, cobbleReflK, snow,
      };
    }

    return {
      id: 'prague',
      icon: '🏰',
      label: '프라하 마켓',
      snowCount: 84,
      ensureReady() { if (!data) buildAndBake(); return data; },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal, forceAllOn, treeWarmth } = st;
        const ramp = forceAllOn ? 1.0 : Math.min(1.0, Math.max(0.32, tTotal / 2.2));
        const flicker = ramp * (0.91 + 0.05 * Math.sin(tTotal * 6.0) + 0.04 * Math.sin(tTotal * 12.1));
        const amb = 0.60 + 0.22 * ramp + 0.26 * treeWarmth;

        for (let i = 0; i < N_PIX; i++) {
          const o = i * 3;
          const mat = d.matBuf[i];
          let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
          if (mat === 2) { frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b; continue; }
          if (mat === 3) { const w = 0.8 + 0.2 * flicker; r *= w; g *= w; b *= w; }
          else if (mat === 6) {
            // 짙은 흑청동 전용 조명: 화강암/배경 대비 또렷한 실루엣 유지 + 미세한 황금 광택
            const bAmb = 0.78 + 0.18 * ramp + 0.14 * treeWarmth;
            r *= bAmb; g *= bAmb; b *= bAmb;
            const hk = d.husK[i] * ramp * 0.35;
            if (hk > 0) { r += hk * 95; g += hk * 80; b += hk * 48; }
            frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
            continue;
          } else { r *= amb; g *= amb; b *= amb; }
          const sk = d.stallK[i] * flicker;
          if (sk > 0) { r += sk * 185; g += sk * 116; b += sk * 42; }
          const tk = d.treeK[i] * treeWarmth;
          if (tk > 0) { r += tk * 150; g += tk * 114; b += tk * 54; }
          const hk = d.husK[i] * ramp;
          if (hk > 0) { r += hk * 85; g += hk * 70; b += hk * 42; }
          if (mat === 1 && d.cobbleReflK[i] > 0) {
            const rf = d.cobbleReflK[i] * (0.45 * flicker + 0.55 * treeWarmth);
            r += rf * 118; g += rf * 80; b += rf * 34;
          }
          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        // 천문시계탑 황금빛 글로우 + 얀 후스 계단 하단 은은한 야간 스포트라이트
        addGlow(frameRGB, Math.round(W * 0.277), Math.round(H * 0.41), 210 * flicker, 170 * flicker, 82 * flicker, 4, 0.8);
        addGlow(frameRGB, Math.round(W * 0.308), Math.round(H * 0.80), 95 * ramp, 78 * ramp, 46 * ramp, 3, 0.35);
        addGlow(frameRGB, Math.round(W * 0.388), Math.round(H * 0.80), 88 * ramp, 72 * ramp, 42 * ramp, 3, 0.35);

        for (let i = 0; i < d.snow.length; i++) {
          const s = d.snow[i];
          const cv = (s.v + s.spd * tTotal) % 1.0;
          const cu = (s.u + 0.011 * Math.sin(tTotal * 1.5 + s.phase) + 1.0) % 1.0;
          const sx = Math.floor(cu * (W - 1)), sy = Math.floor(cv * (H - 1));
          const o = (sy * W + sx) * 3;
          const add = 212 * s.bright;
          frameRGB[o] = Math.max(frameRGB[o], add);
          frameRGB[o + 1] = Math.max(frameRGB[o + 1], add * 1.04);
          frameRGB[o + 2] = Math.max(frameRGB[o + 2], add * 1.12);
        }

        return `market ${Math.round(clamp01(flicker) * 100)}%`;
      },
    };
  }

  // =========================================================================
  // SCENE 5: 알프스 설산 풍경 (Alpine Winter Peaks & Gondola)
  //  - 달빛 받는 웅장한 알프스 만년설 봉우리 + 협곡을 가로지르는 케이블카
  //  - 전경 전나무 트리 64개 + 알프스 샬레 처마 24개 = 88개
  // =========================================================================
  function createAlpsScene(SCORE, NOTE_T) {
    let data = null;

    function buildAndBake() {
      const rand = makeRng(20261229);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=solid, 1=snowSlope, 2=sky, 3=warmWin, 4=tree
      const aoBuf = new Float32Array(N_PIX);
      aoBuf.fill(1.0);

      const tiers = [
        [0.34, 0.44, 0.005, 0.040],
        [0.41, 0.52, 0.015, 0.064],
        [0.49, 0.61, 0.028, 0.088],
        [0.57, 0.70, 0.044, 0.114],
        [0.65, 0.79, 0.060, 0.136],
      ];

      function peakHeight(u, peaks) {
        let minY = 0.78;
        for (const [px, py, slope] of peaks) {
          const y = py + Math.abs(u - px) * slope;
          if (y < minY) minY = y;
        }
        return minY;
      }

      const farPeaks = [
        [0.18, 0.24, 0.92],
        [0.46, 0.17, 1.02],
        [0.72, 0.21, 0.95],
        [0.92, 0.28, 0.85],
      ];
      const midPeaks = [
        [0.10, 0.36, 0.82],
        [0.34, 0.33, 0.90],
        [0.60, 0.37, 0.88],
        [0.86, 0.34, 0.82],
      ];

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          // 맑은 고산 겨울 밤하늘 + 별 + 보름달
          const st = clamp01(v / 0.72);
          r = 6 + 16 * st; g = 12 + 30 * st; b = 32 + 58 * st;
          if (v < 0.45 && hash2(Math.floor(u * 215), Math.floor(v * 98)) > 0.988) {
            r = 228; g = 240; b = 255;
          }
          const mD = Math.hypot((u - 0.80) / 0.026, (v - 0.14) / 0.048);
          if (mD <= 1.0) { r = 250; g = 246; b = 220; }
          else if (mD < 3.6) {
            const mh = Math.exp(-mD * 0.82) * 0.40;
            r += mh * 95; g += mh * 112; b += mh * 155;
          }

          // 원경 알프스 만년설 봉우리 (우측 달빛 면 밝게, 좌측 그늘 푸르게)
          const farY = peakHeight(u, farPeaks) + 0.014 * Math.sin(u * 55);
          if (v >= farY) {
            mat = 0;
            const slope = peakHeight(u + 0.008, farPeaks) - farY;
            const lit = slope < 0; // 우측 달빛을 받는 사면
            const snowLine = v < farY + 0.12 + 0.03 * noise2(u * 24, v * 20);
            if (snowLine) {
              r = lit ? 210 : 96; g = lit ? 226 : 122; b = lit ? 248 : 168;
            } else {
              r = lit ? 82 : 34; g = lit ? 102 : 48; b = lit ? 138 : 82;
            }
          }

          // 중경 능선
          const midY = peakHeight(u, midPeaks) + 0.012 * Math.cos(u * 48);
          if (v >= midY) {
            mat = 1;
            const slope = peakHeight(u + 0.008, midPeaks) - midY;
            const lit = slope < 0;
            const depth = clamp01((v - midY) / 0.25);
            if (depth < 0.36) {
              r = lit ? 190 : 80; g = lit ? 208 : 104; b = lit ? 236 : 148;
            } else {
              r = (lit ? 110 : 52) * (0.95 - depth * 0.25);
              g = (lit ? 132 : 70) * (0.95 - depth * 0.25);
              b = (lit ? 172 : 108) * (0.95 - depth * 0.25);
            }
          }

          // 전경 설원 슬로프
          const slopeY = 0.66 + 0.055 * Math.sin(u * 4.5 + 0.8) + 0.018 * Math.cos(u * 11);
          if (v >= slopeY) {
            mat = 1;
            const sn = noise2(u * 30, v * 22);
            const depth = clamp01((v - slopeY) / 0.34);
            r = (146 + 22 * sn) * (0.85 + 0.15 * (1 - depth));
            g = (166 + 22 * sn) * (0.85 + 0.15 * (1 - depth));
            b = (204 + 20 * sn) * (0.85 + 0.15 * (1 - depth));
          }

          // 중경 우측 알프스 샬레(산장)
          if (u >= 0.64 && u <= 0.82 && v >= 0.56 && v <= 0.74) {
            if (v < 0.635) {
              const prog = (v - 0.56) / 0.075;
              if (Math.abs(u - 0.73) <= 0.015 + prog * 0.088) {
                mat = 0;
                const under = v > 0.625;
                r = under ? 128 : 216; g = under ? 150 : 230; b = under ? 190 : 248;
              }
            } else if (u >= 0.66 && u <= 0.80) {
              mat = 0;
              const logRow = (v * 42) % 1;
              const sh = logRow < 0.18 ? 0.6 : 0.92;
              r = 104 * sh; g = 60 * sh; b = 36 * sh;
              for (const wx of [0.692, 0.730, 0.768]) {
                if (Math.abs(u - wx) < 0.012 && v >= 0.66 && v <= 0.708) {
                  mat = 3; r = 255; g = 204; b = 106;
                }
              }
            }
          }

          // 원경 설원 침엽수 실루엣
          for (let i = 0; i < 14; i++) {
            const px = 0.04 + i * 0.072;
            if (px > 0.14 && px < 0.36) continue;
            if (px > 0.62 && px < 0.84) continue;
            const py = 0.68 + 0.03 * Math.sin(px * 9);
            const ph = 0.08 + (i % 3) * 0.025;
            if (v >= py - ph && v <= py && Math.abs(u - px) <= ((v - (py - ph)) / ph) * 0.022) {
              mat = 0; r = 16; g = 40; b = 48;
            }
          }

          // 좌측 전경 장식 전나무 트리 (cx = 0.25)
          if (u >= 0.236 && u <= 0.264 && v >= 0.76 && v <= 0.82) { mat = 0; r = 52; g = 30; b = 18; }
          for (let t = 0; t < tiers.length; t++) {
            const [y0, y1, w0, w1] = tiers[t];
            if (v >= y0 && v <= y1) {
              const prog = (v - y0) / (y1 - y0);
              const hw = w0 + (w1 - w0) * prog;
              const dxC = u - 0.25;
              if (Math.abs(dxC) <= hw + 0.008 * Math.sin(dxC * 95 + t) * prog) {
                mat = 4;
                const n = noise2(u * 135, v * 115);
                if (prog > 0.78 && n > 0.46) { r = 198; g = 218; b = 242; }
                else {
                  const sh = 0.56 + 0.44 * prog;
                  r = (10 + 16 * n) * sh; g = (52 + 60 * n) * sh; b = (32 + 28 * n) * sh;
                }
              }
            }
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([2, 3]), 148);
      const chaletK = new Float32Array(N_PIX);
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          if (matBuf[idx] === 2 || matBuf[idx] === 3) continue;
          const dc = Math.pow((u - 0.73) / 0.18, 2) + Math.pow((v - 0.69) / 0.18, 2);
          if (dc < 2.0) chaletK[idx] = Math.exp(-dc * 1.9) * 0.46;
        }
      }

      // 전나무 트리 64개 + 알프스 샬레 지붕 처마 24개 = 88개
      const bulbs = buildTreeBulbs(rand, NOTE_T, SCORE.silentStart, {
        startIdx: 0, count: 64, cx: 0.25, yBottom: 0.77, yTop: 0.365, wTop: 0.011, wRange: 0.124, swirls: 6.2,
      });
      for (let j = 0; j < 24; j++) {
        const left = j < 12;
        const t = left ? j / 11 : (j - 12) / 11;
        const vx = left ? 0.642 + t * 0.088 : 0.730 + t * 0.088;
        const vy = left ? 0.635 - t * 0.070 : 0.565 + t * 0.070;
        bulbs.push({
          x: Math.max(2, Math.min(W - 3, Math.round(vx * (W - 1)))),
          y: Math.max(2, Math.min(H - 3, Math.round(vy * (H - 1)))),
          u: vx, v: vy,
          col: WARM_PALETTE[j % WARM_PALETTE.length],
          phase: rand() * Math.PI * 2,
          tOn: makeNoteTime(NOTE_T, SCORE.silentStart, 64 + j),
        });
      }

      const snow = [];
      for (let i = 0; i < 90; i++) {
        const near = i < 40;
        snow.push({
          u: rand(), v: rand(),
          spd: near ? 0.068 + rand() * 0.044 : 0.028 + rand() * 0.028,
          phase: rand() * Math.PI * 2,
          bright: near ? 1.0 : 0.6,
        });
      }

      data = {
        albedoRGB, aoBuf, matBuf, edgeGlyph, bulbs,
        starX: Math.round(W * 0.25), starY: Math.round(H * 0.315),
        chaletK, snow,
      };
    }

    return {
      id: 'alps',
      icon: '🏔',
      label: '알프스 설산',
      snowCount: 90,
      ensureReady() { if (!data) buildAndBake(); return data; },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal, forceAllOn, treeWarmth } = st;
        const winFlick = forceAllOn ? 1.0 : Math.min(1.0, Math.max(0.36, tTotal / 2.0));
        const amb = 0.72 + 0.14 * winFlick + 0.14 * treeWarmth;

        for (let i = 0; i < N_PIX; i++) {
          const o = i * 3;
          const mat = d.matBuf[i];
          let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
          if (mat === 2) { frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b; continue; }
          if (mat === 3) { r *= winFlick; g *= winFlick; b *= winFlick; }
          else { r *= amb; g *= amb; b *= amb; }
          const ck = d.chaletK[i] * winFlick;
          if (ck > 0) { r += ck * 185; g += ck * 112; b += ck * 38; }
          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        // 협곡 대각선 케이블카 와이어 & 천천히 이동하는 빨간 곤돌라
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const wy = Math.round((0.40 - u * 0.16) * (H - 1));
          if (wy >= 0 && wy < H) {
            const o = (wy * W + x) * 3;
            frameRGB[o] *= 0.65; frameRGB[o + 1] *= 0.68; frameRGB[o + 2] *= 0.75;
          }
        }
        const gProg = (tTotal * 0.045) % 1.0;
        const gu = 0.08 + gProg * 0.84;
        const gv = 0.40 - gu * 0.16 + 0.022;
        const gx = Math.round(gu * (W - 1)), gy = Math.round(gv * (H - 1));
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const px = gx + dx, py = gy + dy;
            if (px >= 0 && px < W && py >= 0 && py < H) {
              const o = (py * W + px) * 3;
              if (dy === 0 && Math.abs(dx) <= 1) { frameRGB[o] = 255; frameRGB[o + 1] = 212; frameRGB[o + 2] = 112; }
              else { frameRGB[o] = 198; frameRGB[o + 1] = 44; frameRGB[o + 2] = 46; }
            }
          }
        }

        for (let i = 0; i < d.snow.length; i++) {
          const s = d.snow[i];
          const cv = (s.v + s.spd * tTotal) % 1.0;
          const cu = (s.u + 0.016 * Math.sin(tTotal * 1.3 + s.phase) + 1.0) % 1.0;
          const sx = Math.floor(cu * (W - 1)), sy = Math.floor(cv * (H - 1));
          const o = (sy * W + sx) * 3;
          const add = 218 * s.bright;
          frameRGB[o] = Math.max(frameRGB[o], add);
          frameRGB[o + 1] = Math.max(frameRGB[o + 1], add * 1.04);
          frameRGB[o + 2] = Math.max(frameRGB[o + 2], add * 1.12);
        }

        return `alps -12°C`;
      },
    };
  }

  // =========================================================================
  // SCENE 6: 겨울 할슈타트 (Winter Hallstatt Lakeside Village)
  //  - 설산 비탈에 겹겹이 쌓인 목조 주택 + 루터교회 첨탑 + 잔잔한 호수 반영
  //  - 호숫가 트리 60개 + 수변 가로등/가랜드 28개 = 88개
  // =========================================================================
  function createHallstattScene(SCORE, NOTE_T) {
    let data = null;

    function buildAndBake() {
      const rand = makeRng(20261230);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=solid, 1=lake, 2=sky, 3=warmWin, 4=tree
      const aoBuf = new Float32Array(N_PIX);
      aoBuf.fill(1.0);

      const lakeY = 0.695;
      const houses = [
        { x0: 0.06, x1: 0.16, y0: 0.48, y1: lakeY, wall: [148, 128, 114] },
        { x0: 0.15, x1: 0.27, y0: 0.44, y1: lakeY, wall: [172, 134, 112] },
        { x0: 0.26, x1: 0.36, y0: 0.49, y1: lakeY, wall: [132, 126, 138] },
        { x0: 0.36, x1: 0.48, y0: 0.42, y1: lakeY, wall: [162, 120, 108] },
        { x0: 0.56, x1: 0.67, y0: 0.47, y1: lakeY, wall: [152, 132, 122] },
        { x0: 0.66, x1: 0.77, y0: 0.52, y1: lakeY, wall: [122, 116, 128] },
        { x0: 0.19, x1: 0.30, y0: 0.34, y1: 0.45, wall: [142, 116, 102] }, // 2층 단차 집
        { x0: 0.32, x1: 0.43, y0: 0.33, y1: 0.44, wall: [162, 136, 120] },
      ];
      const tiers = [
        [0.42, 0.50, 0.004, 0.028],
        [0.48, 0.57, 0.011, 0.044],
        [0.55, 0.64, 0.020, 0.062],
        [0.61, 0.70, 0.030, 0.078],
      ];

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          // 차분한 블루바이올렛 알프스 황혼 하늘
          const st = clamp01(v / lakeY);
          r = 10 + 28 * st; g = 18 + 38 * st; b = 46 + 68 * st;
          if (v < 0.42 && hash2(Math.floor(u * 200), Math.floor(v * 92)) > 0.991) {
            r = 228; g = 238; b = 255;
          }

          // 다흐슈타인 설산 급사면 (좌측 높고 우측 완만)
          const mtnY = 0.20 + u * 0.22 + 0.04 * Math.sin(u * 9.5 + 0.4) + 0.018 * Math.cos(u * 23);
          if (v >= mtnY && v < lakeY) {
            mat = 0;
            const sh = clamp01((v - mtnY) / 0.26);
            const snowN = noise2(u * 26, v * 22);
            if (snowN > 0.42 || sh < 0.35) {
              r = 128 - 44 * sh; g = 148 - 42 * sh; b = 186 - 38 * sh;
            } else {
              r = 46; g = 58; b = 88;
            }
          }

          // 할슈타트 겹겹이 쌓인 호숫가 마을 집들
          for (const h of houses) {
            if (u >= h.x0 && u <= h.x1 && v >= h.y0 && v < h.y1) {
              mat = 0;
              const roofH = 0.036;
              if (v < h.y0 + roofH) {
                const under = v > h.y0 + roofH - 0.010;
                r = under ? 132 : 216; g = under ? 154 : 230; b = under ? 194 : 248;
              } else {
                const tex = noise2(u * 75, v * 55) * 10;
                r = h.wall[0] * 0.72 + tex; g = h.wall[1] * 0.72 + tex * 0.8; b = h.wall[2] * 0.72 + tex * 0.7;
                // 따뜻한 창문 격자
                const cu = ((u - h.x0) * 34) % 1;
                const cv = ((v - h.y0 - roofH) * 20) % 1;
                if (cu > 0.28 && cu < 0.72 && cv > 0.26 && cv < 0.74) {
                  mat = 3; r = 255; g = 198; b = 98;
                }
              }
            }
          }

          // 상징적인 루터교회(Lutheran Church) 뾰족한 첨탑 (u = 0.515)
          if (u >= 0.486 && u <= 0.544 && v >= 0.42 && v < lakeY) {
            mat = 0; r = 136; g = 126; b = 122;
            if (Math.abs(u - 0.515) < 0.009 && v >= 0.49 && v <= 0.56) {
              mat = 3; r = 252; g = 204; b = 108;
            }
          }
          if (v >= 0.175 && v < 0.42 && Math.abs(u - 0.515) <= ((v - 0.175) / 0.245) * 0.032) {
            mat = 0;
            const edge = Math.abs(u - 0.515) > ((v - 0.175) / 0.245) * 0.022;
            r = edge ? 196 : 36; g = edge ? 210 : 40; b = edge ? 236 : 56;
          }

          // 우측 호숫가 작은 크리스마스 트리 (cx = 0.84)
          if (u >= 0.832 && u <= 0.848 && v >= 0.67 && v <= lakeY) { mat = 0; r = 52; g = 30; b = 18; }
          for (let t = 0; t < tiers.length; t++) {
            const [y0, y1, w0, w1] = tiers[t];
            if (v >= y0 && v <= y1) {
              const prog = (v - y0) / (y1 - y0);
              const hw = w0 + (w1 - w0) * prog;
              if (Math.abs(u - 0.84) <= hw + 0.006 * Math.sin(u * 120 + t)) {
                mat = 4;
                const n = noise2(u * 140, v * 120);
                if (prog > 0.78 && n > 0.48) { r = 198; g = 216; b = 240; }
                else {
                  const sh = 0.58 + 0.42 * prog;
                  r = (10 + 16 * n) * sh; g = (52 + 60 * n) * sh; b = (28 + 24 * n) * sh;
                }
              }
            }
          }

          // 고요한 할슈타트 호수
          if (v >= lakeY) {
            mat = 1;
            const depth = clamp01((v - lakeY) / (1 - lakeY));
            r = 16 + 10 * (1 - depth);
            g = 28 + 18 * (1 - depth);
            b = 56 + 26 * (1 - depth);
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2, 3]), 150);
      const lakeIdx = [], lakeU = [], lakeV = [];
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const idx = y * W + x;
          if (matBuf[idx] === 1) { lakeIdx.push(idx); lakeU.push(x / (W - 1)); lakeV.push(v); }
        }
      }

      // 호숫가 트리 60개 + 수변 가랜드 28개 = 88개
      const bulbs = buildTreeBulbs(rand, NOTE_T, SCORE.silentStart, {
        startIdx: 0, count: 60, cx: 0.84, yBottom: 0.685, yTop: 0.435, wTop: 0.008, wRange: 0.072, swirls: 5.8,
      });
      for (let j = 0; j < 28; j++) {
        const vx = 0.05 + (j / 27) * 0.72;
        const vy = lakeY - 0.012 + Math.sin(j * 0.8) * 0.008;
        bulbs.push({
          x: Math.max(2, Math.min(W - 3, Math.round(vx * (W - 1)))),
          y: Math.max(2, Math.min(H - 3, Math.round(vy * (H - 1)))),
          u: vx, v: vy,
          col: WARM_PALETTE[j % WARM_PALETTE.length],
          phase: rand() * Math.PI * 2,
          tOn: makeNoteTime(NOTE_T, SCORE.silentStart, 60 + j),
        });
      }

      const snow = [];
      for (let i = 0; i < 76; i++) {
        const near = i < 34;
        snow.push({
          u: rand(), v: rand(),
          spd: near ? 0.058 + rand() * 0.042 : 0.024 + rand() * 0.026,
          phase: rand() * Math.PI * 2,
          bright: near ? 0.96 : 0.58,
        });
      }

      data = {
        albedoRGB, aoBuf, matBuf, edgeGlyph, bulbs,
        starX: Math.round(W * 0.84), starY: Math.round(H * 0.39),
        lakeIdx, lakeU, lakeV, snow,
      };
    }

    return {
      id: 'hallstatt',
      icon: '⛪',
      label: '겨울 할슈타트',
      snowCount: 76,
      ensureReady() { if (!data) buildAndBake(); return data; },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal, forceAllOn, treeWarmth } = st;
        const winFlick = forceAllOn ? 1.0 : Math.min(1.0, Math.max(0.35, tTotal / 2.2));
        const amb = 0.68 + 0.16 * winFlick + 0.16 * treeWarmth;

        for (let i = 0; i < N_PIX; i++) {
          const o = i * 3;
          const mat = d.matBuf[i];
          let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
          if (mat === 2) { frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b; continue; }
          if (mat === 3) { r *= winFlick; g *= winFlick; b *= winFlick; }
          else { r *= amb; g *= amb; b *= amb; }
          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        // 호수 위 수직 반사 (실제 상단 픽셀 미러링 + 미세 물결)
        for (let k = 0; k < d.lakeIdx.length; k++) {
          const idx = d.lakeIdx[k], u = d.lakeU[k], v = d.lakeV[k], o = idx * 3;
          const dy = v - 0.695;
          const wave = 0.004 * Math.sin(v * 110 + tTotal * 2.6);
          const srcU = Math.max(0, Math.min(1, u + wave));
          const srcV = Math.max(0, Math.min(0.694, 0.695 - dy * 1.15));
          const sx = Math.floor(srcU * (W - 1));
          const sy = Math.floor(srcV * (H - 1));
          const so = (sy * W + sx) * 3;
          const fade = Math.max(0.2, 0.72 - dy * 1.5);
          frameRGB[o] = frameRGB[o] * 0.48 + frameRGB[so] * fade * 0.72;
          frameRGB[o + 1] = frameRGB[o + 1] * 0.48 + frameRGB[so + 1] * fade * 0.72;
          frameRGB[o + 2] = frameRGB[o + 2] * 0.48 + frameRGB[so + 2] * fade * 0.78;
        }

        for (let i = 0; i < d.snow.length; i++) {
          const s = d.snow[i];
          const cv = (s.v + s.spd * tTotal) % 1.0;
          const cu = (s.u + 0.012 * Math.sin(tTotal * 1.3 + s.phase) + 1.0) % 1.0;
          const sx = Math.floor(cu * (W - 1)), sy = Math.floor(cv * (H - 1));
          const o = (sy * W + sx) * 3;
          const add = 208 * s.bright;
          frameRGB[o] = Math.max(frameRGB[o], add);
          frameRGB[o + 1] = Math.max(frameRGB[o + 1], add * 1.04);
          frameRGB[o + 2] = Math.max(frameRGB[o + 2], add * 1.12);
        }

        return `lake ${Math.round(winFlick * 100)}%`;
      },
    };
  }

  // =========================================================================
  // SCENE 7: 핀란드 로바니에미 산타마을 (Rovaniemi — Arctic Circle 66°32'35"N)
  //  - 북극권(Napapiiri) 빛나는 라인 & 기둥 + 산타 본청 급경사 뾰족 목조 타워
  //  - 눈을 잔뜩 뒤집어쓴 핀란드 전나무(tykky) + 밤하늘의 오로라/루돌프 썰매
  //  - 광장 대형 트리 60개 + 북극권 아치/산타 본청 지붕 28개 = 88개
  // =========================================================================
  function createRovaniemiScene(SCORE, NOTE_T) {
    let data = null;

    function buildAndBake() {
      const rand = makeRng(20261231);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=solid, 1=snowGround, 2=sky, 3=warmWin, 4=tree
      const aoBuf = new Float32Array(N_PIX);
      aoBuf.fill(1.0);

      const groundY = 0.725;
      const treeCx = 0.65;
      const tiers = [
        [0.24, 0.34, 0.006, 0.044],
        [0.31, 0.42, 0.018, 0.068],
        [0.39, 0.50, 0.032, 0.092],
        [0.47, 0.58, 0.048, 0.116],
        [0.55, 0.66, 0.064, 0.138],
        [0.62, 0.73, 0.080, 0.156],
      ];

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          // 깊은 핀란드 라플란드 밤하늘 + 별 + 큰 보름달
          const st = clamp01(v / groundY);
          r = 5 + 14 * st; g = 12 + 26 * st; b = 32 + 58 * st;
          if (v < 0.48 && hash2(Math.floor(u * 210), Math.floor(v * 95)) > 0.988) {
            r = 230; g = 240; b = 255;
          }
          const mD = Math.hypot((u - 0.78) / 0.042, (v - 0.18) / 0.075);
          if (mD <= 1.0) { r = 252; g = 246; b = 214; }
          else if (mD < 3.0) {
            const mh = Math.exp(-mD * 0.88) * 0.40;
            r += mh * 90; g += mh * 108; b += mh * 150;
          }

          // 완만한 라플란드 툰투리(fell) 설원 구릉
          const hillY = 0.58 + 0.035 * Math.sin(u * 5.8 + 0.4) + 0.014 * Math.cos(u * 14);
          if (v >= hillY && v < groundY) {
            mat = 1;
            const sn = noise2(u * 32, v * 24);
            r = 136 + 20 * sn; g = 156 + 20 * sn; b = 196 + 18 * sn;
          }

          // 눈을 무겁게 뒤집어쓴 핀란드 전나무(tykky) 배경 실루엣
          for (let i = 0; i < 16; i++) {
            const px = 0.04 + i * 0.062;
            if (px > 0.13 && px < 0.46) continue;
            if (px > 0.54 && px < 0.77) continue;
            const py = 0.69 + 0.02 * Math.sin(i * 1.7);
            const ph = 0.12 + (i % 3) * 0.03;
            if (v >= py - ph && v <= py) {
              const p = (v - (py - ph)) / ph;
              const hw = 0.004 + p * 0.018;
              if (Math.abs(u - px) <= hw) {
                mat = 0;
                const snowHeavy = Math.abs(u - px) > hw * 0.35 || p < 0.25;
                r = snowHeavy ? 182 : 20;
                g = snowHeavy ? 202 : 48;
                b = snowHeavy ? 230 : 52;
              }
            }
          }

          // 전경 설원 광장 + 상징적인 북극권(Arctic Circle 66°32'35"N) 빛나는 선
          if (v >= groundY) {
            mat = 1;
            const sn = noise2(u * 36, v * 26);
            const depth = clamp01((v - groundY) / (1 - groundY));
            r = (160 + 20 * sn) * (0.94 - 0.12 * depth);
            g = (176 + 20 * sn) * (0.94 - 0.12 * depth);
            b = (212 + 18 * sn) * (0.94 - 0.12 * depth);
            // 북극권(Napapiiri) 광장 바닥 표시 라인
            if (Math.abs(v - 0.79) < 0.009) {
              mat = 3; r = 248; g = 212; b = 122;
            }
          }

          // 좌측: 로바니에미 산타 클로스 본청(Main Office) — 급경사 뾰족 목조 타워 & 날개
          const offCx = 0.30;
          // 본청 좌/우 붉은 통나무 날개
          if (u >= 0.14 && u <= 0.46 && v >= 0.56 && v <= groundY) {
            mat = 0;
            const logRow = (v * 42) % 1;
            const sh = logRow < 0.16 ? 0.62 : 0.96;
            r = 128 * sh; g = 46 * sh; b = 42 * sh;
            for (const wx of [0.19, 0.24, 0.36, 0.41]) {
              if (Math.abs(u - wx) < 0.015 && v >= 0.595 && v <= 0.665) {
                const mull = Math.abs(u - wx) < 0.003 || Math.abs(v - 0.630) < 0.007;
                if (mull) { r = 228; g = 218; b = 204; }
                else { mat = 3; r = 255; g = 204; b = 104; }
              }
            }
          }
          // 날개 지붕 눈
          if (u >= 0.125 && u <= 0.475 && v >= 0.51 && v <= 0.565) {
            mat = 0;
            r = v > 0.552 ? 128 : 216;
            g = v > 0.552 ? 152 : 230;
            b = v > 0.552 ? 192 : 248;
          }
          // 산타 본청 상징적인 중앙 급경사 뾰족 타워 (u = 0.30, 정상 v = 0.24)
          if (u >= 0.245 && u <= 0.355 && v >= 0.42 && v <= groundY) {
            mat = 0;
            const logRow = (v * 44) % 1;
            const sh = logRow < 0.16 ? 0.62 : 0.96;
            r = 112 * sh; g = 52 * sh; b = 38 * sh;
            // 본청 아치형 출입문 & 상단 둥근 창
            if (Math.abs(u - offCx) < 0.022 && v >= 0.625 && v <= groundY) {
              mat = 3; r = 252; g = 198; b = 98;
            }
            if (Math.hypot((u - offCx) / 0.018, (v - 0.49) / 0.032) < 1.0) {
              mat = 3; r = 255; g = 214; b = 122;
            }
          }
          if (v >= 0.235 && v <= 0.43 && Math.abs(u - offCx) <= 0.008 + ((v - 0.235) / 0.195) * 0.068) {
            mat = 0;
            const edge = Math.abs(u - offCx) > ((v - 0.235) / 0.195) * 0.050;
            r = edge ? 216 : 64; g = edge ? 232 : 46; b = edge ? 250 : 42;
          }

          // 북극권(66°32'35"N) 좌/우 빛나는 목조 마커 기둥
          for (const px of [0.10, 0.90]) {
            if (Math.abs(u - px) < 0.011 && v >= 0.50 && v <= 0.79) {
              mat = 0; r = 82; g = 54; b = 34;
            }
            if (Math.abs(u - px) < 0.016 && v >= 0.47 && v < 0.505) {
              mat = 3; r = 255; g = 224; b = 132;
            }
          }

          // 광장 대형 크리스마스 트리 (cx = 0.65)
          if (u >= treeCx - 0.016 && u <= treeCx + 0.016 && v >= 0.705 && v <= 0.765) {
            mat = 0; r = 56; g = 34; b = 18;
          }
          for (let t = 0; t < tiers.length; t++) {
            const [y0, y1, w0, w1] = tiers[t];
            if (v >= y0 && v <= y1) {
              const prog = (v - y0) / (y1 - y0);
              const hw = w0 + (w1 - w0) * prog;
              if (Math.abs(u - treeCx) <= hw + 0.008 * Math.sin(u * 100 + t) * prog) {
                mat = 4;
                const n = noise2(u * 135, v * 115);
                if (prog > 0.80 && n > 0.50) { r = 198; g = 216; b = 242; }
                else {
                  const sh = 0.56 + 0.44 * prog;
                  r = (10 + 16 * n) * sh; g = (54 + 62 * n) * sh; b = (26 + 24 * n) * sh;
                }
              }
            }
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([2, 3]), 150);
      const officeK = new Float32Array(N_PIX);
      const skyIdx = [], skyU = [], skyV = [];
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          const mat = matBuf[idx];
          if (mat === 2 && v < 0.45) { skyIdx.push(idx); skyU.push(u); skyV.push(v); }
          if (mat === 2 || mat === 3) continue;
          const dc = Math.pow((u - 0.30) / 0.24, 2) + Math.pow((v - 0.64) / 0.22, 2);
          if (dc < 2.0) officeK[idx] = Math.exp(-dc * 1.9) * 0.48;
        }
      }

      // 광장 트리 60개 + 북극권(66°32'35"N) 전구 아치/라인 28개 = 88개
      const bulbs = buildTreeBulbs(rand, NOTE_T, SCORE.silentStart, {
        startIdx: 0, count: 60, cx: treeCx, yBottom: 0.715, yTop: 0.265, wTop: 0.012, wRange: 0.142, swirls: 6.2,
      });
      for (let j = 0; j < 28; j++) {
        const t = j / 27;
        const vx = 0.10 + t * 0.80;
        const vy = 0.495 + Math.sin(t * Math.PI) * 0.055; // 광장을 가로지르는 북극권 전구 아치
        bulbs.push({
          x: Math.max(2, Math.min(W - 3, Math.round(vx * (W - 1)))),
          y: Math.max(2, Math.min(H - 3, Math.round(vy * (H - 1)))),
          u: vx, v: vy,
          col: WARM_PALETTE[j % WARM_PALETTE.length],
          phase: rand() * Math.PI * 2,
          tOn: makeNoteTime(NOTE_T, SCORE.silentStart, 60 + j),
        });
      }

      const snow = [];
      for (let i = 0; i < 88; i++) {
        const near = i < 40;
        snow.push({
          u: rand(), v: rand(),
          spd: near ? 0.068 + rand() * 0.044 : 0.028 + rand() * 0.026,
          phase: rand() * Math.PI * 2,
          bright: near ? 0.98 : 0.6,
        });
      }

      data = {
        albedoRGB, aoBuf, matBuf, edgeGlyph, bulbs,
        starX: Math.round(W * treeCx), starY: Math.round(H * 0.222),
        officeK, skyIdx, skyU, skyV, snow,
      };
    }

    return {
      id: 'rovaniemi',
      icon: '🎅',
      label: '핀란드 로바니에미',
      snowCount: 88,
      ensureReady() { if (!data) buildAndBake(); return data; },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal, forceAllOn, treeWarmth } = st;
        const winFlick = forceAllOn ? 1.0 : Math.min(1.0, Math.max(0.35, tTotal / 2.2));
        const amb = 0.68 + 0.16 * winFlick + 0.16 * treeWarmth;

        for (let i = 0; i < N_PIX; i++) {
          const o = i * 3;
          const mat = d.matBuf[i];
          let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
          if (mat === 2) { frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b; continue; }
          if (mat === 3) { r *= winFlick; g *= winFlick; b *= winFlick; }
          else { r *= amb; g *= amb; b *= amb; }
          const ok = d.officeK[i] * winFlick;
          if (ok > 0) { r += ok * 185; g += ok * 112; b += ok * 42; }
          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        // 북극 하늘 은은한 에메랄드 오로라 띠
        const aurStr = 0.42 + 0.14 * Math.sin(tTotal * 0.7);
        for (let k = 0; k < d.skyIdx.length; k++) {
          const idx = d.skyIdx[k], u = d.skyU[k], v = d.skyV[k], o = idx * 3;
          const wave = 0.16 + 0.05 * Math.sin(u * 5.2 + tTotal * 0.45);
          const dd = v - wave;
          if (dd > -0.10 && dd < 0.05) {
            const a = Math.exp(-Math.pow((dd + 0.02) / 0.048, 2)) * aurStr;
            frameRGB[o] += a * 26; frameRGB[o + 1] += a * 185; frameRGB[o + 2] += a * 124;
          }
        }

        // 밤하늘을 가로지르는 산타 썰매 & 루돌프 실루엣 + 별가루 꼬리
        const sProg = (tTotal * 0.055) % 1.0;
        const su = 1.06 - sProg * 1.18;
        const sv = 0.19 + Math.sin(sProg * Math.PI * 2) * 0.024;
        const sx0 = Math.round(su * (W - 1)), sy0 = Math.round(sv * (H - 1));
        for (let t = 0; t < 12; t++) {
          const tx = sx0 + 6 + t * 2;
          const ty = sy0 + Math.round(Math.sin(tTotal * 6 + t) * 1.0);
          if (tx >= 0 && tx < W && ty >= 0 && ty < H && d.matBuf[ty * W + tx] === 2) {
            const fade = (1 - t / 12) * 170;
            const o = (ty * W + tx) * 3;
            frameRGB[o] += fade; frameRGB[o + 1] += fade * 0.9; frameRGB[o + 2] += fade * 0.5;
          }
        }
        const sleighPts = [
          [-6, 0], [-5, 0], [-5, -1], [-3, 0], [-2, 0],
          [0, 0], [1, 0], [2, 0], [3, 0], [2, -1], [3, -1], [1, 1], [2, 1], [3, 1],
        ];
        for (const [dx, dy] of sleighPts) {
          const px = sx0 + dx, py = sy0 + dy;
          if (px >= 0 && px < W && py >= 0 && py < H) {
            const o = (py * W + px) * 3;
            frameRGB[o] = 28; frameRGB[o + 1] = 22; frameRGB[o + 2] = 36;
          }
        }
        if (sx0 - 7 >= 0 && sx0 - 7 < W && sy0 >= 0 && sy0 < H) {
          const o = (sy0 * W + (sx0 - 7)) * 3;
          frameRGB[o] = 255; frameRGB[o + 1] = 54; frameRGB[o + 2] = 54;
        }

        // 북극권 마커 기둥 램프 글로우
        addGlow(frameRGB, Math.round(W * 0.10), Math.round(H * 0.488), 220 * winFlick, 185 * winFlick, 96 * winFlick, 3, 0.7);
        addGlow(frameRGB, Math.round(W * 0.90), Math.round(H * 0.488), 220 * winFlick, 185 * winFlick, 96 * winFlick, 3, 0.7);

        for (let i = 0; i < d.snow.length; i++) {
          const s = d.snow[i];
          const cv = (s.v + s.spd * tTotal) % 1.0;
          const cu = (s.u + 0.013 * Math.sin(tTotal * 1.4 + s.phase) + 1.0) % 1.0;
          const sx = Math.floor(cu * (W - 1)), sy = Math.floor(cv * (H - 1));
          const o = (sy * W + sx) * 3;
          const add = 212 * s.bright;
          frameRGB[o] = Math.max(frameRGB[o], add);
          frameRGB[o + 1] = Math.max(frameRGB[o + 1], add * 1.04);
          frameRGB[o + 2] = Math.max(frameRGB[o + 2], add * 1.12);
        }

        return `66°32'N`;
      },
    };
  }

  function createScenes(SCORE, NOTE_T) {
    return [
      createLivingRoomScene(SCORE, NOTE_T),
      createStrasbourgScene(SCORE, NOTE_T),
      createIcelandScene(SCORE, NOTE_T),
      createBudapestTrainScene(SCORE, NOTE_T),
      createPragueScene(SCORE, NOTE_T),
      createAlpsScene(SCORE, NOTE_T),
      createHallstattScene(SCORE, NOTE_T),
      createRovaniemiScene(SCORE, NOTE_T),
    ];
  }

  window.ChristmasScenes = {
    W,
    H,
    N_PIX,
    N_BULBS,
    EDGE_SLASH,
    EDGE_BSLASH,
    EDGE_PIPE,
    EDGE_UNDER,
    addGlow,
    createScenes,
  };
})();
