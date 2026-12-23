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
  // SCENE 1: 눈 내리는 유럽 광장 (Snowy European Plaza)
  //  - 좌우 목조/석조 상점 따뜻한 쇼윈도, 빈티지 가스 가로등, 코블스톤 반사
  //  - 대형 트리 전구 70개 + 상점 처마 가랜드 18개 = 88개
  // =========================================================================
  function createPlazaScene(SCORE, NOTE_T) {
    let data = null;

    function buildAndBake() {
      const rand = makeRng(20261225);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=solid, 1=cobble, 2=sky, 3=windowGlow, 4=tree, 5=ornament
      const aoBuf = new Float32Array(N_PIX);
      aoBuf.fill(1.0);

      const groundY = 0.72;
      const tiers = [
        [0.145, 0.255, 0.006, 0.056],
        [0.215, 0.340, 0.022, 0.088],
        [0.295, 0.435, 0.042, 0.122],
        [0.380, 0.530, 0.062, 0.155],
        [0.468, 0.625, 0.084, 0.184],
        [0.558, 0.725, 0.106, 0.212],
      ];

      // 좌/우 상점 스펙
      const buildings = [
        { x0: 0.00, x1: 0.135, roofY: 0.25, wallC: [88, 66, 58], trimC: [44, 28, 22], winY: [0.46, 0.66], winXs: [0.028, 0.095] },
        { x0: 0.135, x1: 0.255, roofY: 0.33, wallC: [112, 86, 68], trimC: [52, 34, 24], winY: [0.49, 0.66], winXs: [0.165, 0.222] },
        { x0: 0.745, x1: 0.865, roofY: 0.32, wallC: [98, 72, 62], trimC: [48, 30, 22], winY: [0.49, 0.66], winXs: [0.778, 0.835] },
        { x0: 0.865, x1: 1.00, roofY: 0.24, wallC: [78, 62, 74], trimC: [42, 26, 24], winY: [0.45, 0.66], winXs: [0.905, 0.968] },
      ];

      const plazaOrnaments = [
        [0.482, 0.27, [235, 48, 52]], [0.518, 0.31, [246, 206, 86]],
        [0.455, 0.38, [232, 240, 250]], [0.542, 0.40, [235, 48, 52]],
        [0.495, 0.46, [246, 206, 86]], [0.428, 0.52, [235, 48, 52]],
        [0.562, 0.53, [232, 240, 250]], [0.465, 0.60, [246, 206, 86]],
        [0.535, 0.62, [235, 48, 52]], [0.415, 0.67, [246, 206, 86]],
        [0.585, 0.66, [235, 48, 52]], [0.498, 0.56, [232, 240, 250]],
      ];

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2; // 기본 하늘
          let r = 0, g = 0, b = 0;

          // 깊은 유럽 겨울 밤하늘 + 별
          const skyT = clamp01(v / groundY);
          r = 10 + 22 * skyT;
          g = 16 + 34 * skyT;
          b = 42 + 64 * skyT;
          if (v < 0.45 && hash2(Math.floor(u * 190), Math.floor(v * 95)) > 0.992) {
            r = 228; g = 238; b = 255;
          }
          // 은은한 보름달 (좌상단)
          const moonD = Math.hypot((u - 0.34) / 0.024, (v - 0.16) / 0.044);
          if (moonD <= 1.0) { r = 246; g = 240; b = 205; }
          else if (moonD < 3.4) {
            const mh = Math.exp(-moonD * 0.85) * 0.42;
            r += mh * 85; g += mh * 100; b += mh * 145;
          }

          // 원경 성당/시계탑 실루엣 (트리 뒤 양쪽)
          if (v >= 0.24 && v < groundY) {
            // 시계탑 (좌측 원경)
            if (u >= 0.285 && u <= 0.345 && v >= 0.36) {
              mat = 0; r = 24; g = 28; b = 46;
              if (Math.hypot((u - 0.315) / 0.013, (v - 0.42) / 0.023) < 1.0) {
                mat = 3; r = 245; g = 212; b = 132;
              }
            }
            if (u >= 0.280 && u <= 0.350 && v >= 0.24 && v < 0.36) {
              const prog = (v - 0.24) / 0.12;
              if (Math.abs(u - 0.315) <= prog * 0.034) {
                mat = 0; r = prog < 0.3 ? 195 : 22; g = prog < 0.3 ? 210 : 28; b = prog < 0.3 ? 235 : 48;
              }
            }
            // 원경 지붕라인
            const skyLine = 0.54 + 0.025 * Math.sin(u * 38) + (Math.abs(u - 0.67) < 0.04 ? -0.10 : 0);
            if (v >= skyLine && u > 0.24 && u < 0.76) {
              mat = 0; r = 26; g = 30; b = 48;
              if (Math.abs(v - skyLine) < 0.012) { r = 165; g = 182; b = 215; } // 눈 덮인 지붕
              // 원경 작은 불 켜진 창
              if (v > skyLine + 0.03 && ((Math.floor(u * 90) + Math.floor(v * 35)) % 7 === 0) &&
                  (u * 90) % 1 > 0.3 && (u * 90) % 1 < 0.7 && (v * 35) % 1 > 0.25 && (v * 35) % 1 < 0.75) {
                mat = 3; r = 232; g = 178; b = 96;
              }
            }
          }

          // 좌/우 유럽 목조 상점
          for (const bd of buildings) {
            if (u >= bd.x0 && u <= bd.x1 && v >= bd.roofY - 0.05 && v < groundY) {
              const roofLine = bd.roofY + (bd.x0 < 0.5 ? (u - bd.x0) * 0.45 : (bd.x1 - u) * 0.45);
              if (v < roofLine - 0.02) continue;
              if (v >= roofLine - 0.02 && v <= roofLine + 0.02) {
                mat = 0;
                const underLip = v > roofLine + 0.008;
                r = underLip ? 148 : 218; g = underLip ? 170 : 230; b = underLip ? 204 : 248; // 지붕 위 두꺼운 눈 + 하단 음영
              } else {
                mat = 0;
                const tex = noise2(u * 70, v * 50) * 14;
                r = bd.wallC[0] + tex; g = bd.wallC[1] + tex * 0.8; b = bd.wallC[2] + tex * 0.6;
                // 하프팀버 목조 기둥/가로보
                const isBeam = Math.abs(Math.sin((u - bd.x0) * 85)) < 0.09 || Math.abs(v - 0.42) < 0.011 || Math.abs(v - 0.56) < 0.009;
                if (isBeam) { r = bd.trimC[0]; g = bd.trimC[1]; b = bd.trimC[2]; }

                // 따뜻한 쇼윈도
                for (const wx of bd.winXs) {
                  if (Math.abs(u - wx) < 0.022 && v >= bd.winY[0] && v <= bd.winY[1]) {
                    const mullion = Math.abs(u - wx) < 0.003 || Math.abs(v - (bd.winY[0] + bd.winY[1]) * 0.5) < 0.008;
                    if (mullion) { r = 42; g = 28; b = 20; }
                    else {
                      mat = 3;
                      const glow = 1.0 - Math.abs(u - wx) * 12;
                      r = 252 * (0.85 + 0.15 * glow); g = 192 * (0.82 + 0.18 * glow); b = 96;
                    }
                  }
                }
                // 상단 작은 다락방 창
                const midX = (bd.x0 + bd.x1) * 0.5;
                if (Math.abs(u - midX) < 0.016 && v >= bd.roofY + 0.07 && v <= bd.roofY + 0.13) {
                  mat = 3; r = 248; g = 198; b = 108;
                }
                // 처마 눈
                if (Math.abs(v - 0.445) < 0.009) { r = 212; g = 224; b = 242; mat = 0; }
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
            const base = 36 + ((row * 13 + col * 29) % 5) * 4;
            const dShade = 0.65 + 0.35 * depth;
            if (snowPatch > 0.66 && !seam) {
              r = 165 * dShade; g = 182 * dShade; b = 214 * dShade;
            } else {
              const s = seam ? 0.48 : 1.0;
              r = base * dShade * s; g = (base + 4) * dShade * s; b = (base + 14) * dShade * s;
            }
          }

          // 빈티지 가스 가로등 2기 (좌 0.285, 우 0.715)
          for (const lx of [0.285, 0.715]) {
            if (Math.abs(u - lx) < 0.0045 && v >= 0.43 && v <= 0.76) {
              mat = 0; r = 34; g = 38; b = 44;
            }
            if (Math.abs(u - lx) < 0.016 && v >= 0.745 && v <= 0.765) {
              mat = 0; r = 38; g = 42; b = 48;
            }
            if (Math.abs(u - lx) < 0.012 && v >= 0.385 && v <= 0.432) {
              mat = 3; r = 255; g = 218; b = 132;
            }
            if (Math.abs(u - lx) < 0.016 && v >= 0.372 && v < 0.385) {
              mat = 0; r = 225; g = 235; b = 250; // 가로등 위 눈
            }
          }

          // 광장 중앙 대형 크리스마스 트리
          if (u >= 0.478 && u <= 0.522 && v >= 0.705 && v <= 0.775) {
            mat = 0; r = 56; g = 34; b = 18;
          }
          for (let t = 0; t < tiers.length; t++) {
            const [y0, y1, w0, w1] = tiers[t];
            if (v >= y0 && v <= y1) {
              const prog = (v - y0) / (y1 - y0);
              const halfW = w0 + (w1 - w0) * prog;
              const droop = 0.010 * Math.sin((u - 0.50) * 90 + t * 1.9) * prog;
              const dxC = u - 0.50;
              if (Math.abs(dxC) <= halfW + droop) {
                mat = 4;
                const n = noise2(u * 130, v * 110);
                const snowTip = prog > 0.78 && Math.abs(dxC) > halfW * 0.42 && n > 0.50;
                if (snowTip) {
                  r = 192; g = 210; b = 236;
                } else {
                  const sh = 0.58 + 0.42 * prog;
                  r = (12 + 18 * n) * sh; g = (58 + 64 * n) * sh; b = (26 + 24 * n) * sh;
                }
                const gPhase = (v - 0.16) * 26.0 - dxC * 9.5;
                if (Math.abs(Math.sin(gPhase)) < 0.055 && Math.abs(dxC) < halfW * 0.85) {
                  r = 186; g = 148; b = 60;
                }
              }
            }
          }

          for (const [ox, oy, oc] of plazaOrnaments) {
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

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([2, 3, 5]), 155);

      // 프리베이크 조명 계수
      const lampK = new Float32Array(N_PIX);
      const treeK = new Float32Array(N_PIX);
      const cobbleReflK = new Float32Array(N_PIX);
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          const mat = matBuf[idx];
          if (mat === 2) continue;
          for (const lx of [0.285, 0.715]) {
            const d = Math.pow((u - lx) / 0.16, 2) + Math.pow((v - 0.44) / 0.28, 2);
            if (d < 2.2) lampK[idx] += Math.exp(-d * 1.9) * 0.52;
          }
          const dt = Math.pow((u - 0.50) / 0.26, 2) + Math.pow((v - 0.52) / 0.36, 2);
          if (dt < 2.0) treeK[idx] = Math.exp(-dt * 2.0) * 0.42;
          if (mat === 1) {
            const depth = (v - groundY) / (1 - groundY);
            const rT = Math.exp(-Math.pow((u - 0.50) / 0.16, 2)) * (1 - depth * 0.55);
            const rL = (Math.exp(-Math.pow((u - 0.285) / 0.08, 2)) + Math.exp(-Math.pow((u - 0.715) / 0.08, 2))) * (1 - depth * 0.65);
            cobbleReflK[idx] = rT * 0.7 + rL * 0.9;
          }
        }
      }

      // 트리 70개 + 좌/우 상점 처마 가랜드 18개 = 88개
      const bulbs = buildTreeBulbs(rand, NOTE_T, SCORE.silentStart, {
        startIdx: 0, count: 70, cx: 0.50, yBottom: 0.71, yTop: 0.175, wTop: 0.015, wRange: 0.185, swirls: 6.8,
      });
      for (let j = 0; j < 18; j++) {
        const isLeft = j < 9;
        const k = isLeft ? j : j - 9;
        const vx = isLeft ? 0.02 + k * 0.027 : 0.76 + k * 0.027;
        const sag = Math.sin((k / 8) * Math.PI) * 0.024;
        const vy = 0.448 + sag;
        const idx = 70 + j;
        bulbs.push({
          x: Math.max(2, Math.min(W - 3, Math.round(vx * (W - 1)))),
          y: Math.max(2, Math.min(H - 3, Math.round(vy * (H - 1)))),
          u: vx, v: vy,
          col: WARM_PALETTE[j % WARM_PALETTE.length],
          phase: rand() * Math.PI * 2,
          tOn: makeNoteTime(NOTE_T, SCORE.silentStart, idx),
        });
      }

      // 화면 전체 2-레이어 함박눈
      const snow = [];
      for (let i = 0; i < 84; i++) {
        const near = i < 42;
        snow.push({
          u: rand(), v: rand(),
          spd: near ? 0.085 + rand() * 0.055 : 0.036 + rand() * 0.032,
          phase: rand() * Math.PI * 2,
          bright: near ? 1.0 : 0.62,
          big: near && i % 4 === 0,
        });
      }

      data = {
        albedoRGB, aoBuf, matBuf, edgeGlyph, bulbs,
        starX: Math.round(W * 0.50), starY: Math.round(H * 0.130),
        lampK, treeK, cobbleReflK, snow,
      };
    }

    return {
      id: 'plaza',
      icon: '🏛',
      label: '유럽 광장',
      snowCount: 84,
      ensureReady() { if (!data) buildAndBake(); return data; },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal, forceAllOn, treeWarmth } = st;
        const lampRamp = forceAllOn ? 1.0 : Math.min(1.0, Math.max(0.28, tTotal / 2.2));
        const flicker = lampRamp * (0.90 + 0.06 * Math.sin(tTotal * 5.8) + 0.04 * Math.sin(tTotal * 11.3));
        const amb = 0.62 + 0.24 * lampRamp + 0.26 * treeWarmth;

        for (let i = 0; i < N_PIX; i++) {
          const o = i * 3;
          const mat = d.matBuf[i];
          let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
          if (mat === 2) {
            frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
            continue;
          }
          if (mat === 3) {
            const w = 0.78 + 0.22 * flicker;
            r *= w; g *= w; b *= w;
          } else {
            r *= amb; g *= amb; b *= amb;
          }
          const lk = d.lampK[i] * flicker;
          if (lk > 0) { r += lk * 175; g += lk * 124; b += lk * 48; }
          const tk = d.treeK[i] * treeWarmth;
          if (tk > 0) { r += tk * 145; g += tk * 112; b += tk * 58; }
          if (mat === 1 && d.cobbleReflK[i] > 0) {
            const rf = d.cobbleReflK[i] * (0.45 * flicker + 0.55 * treeWarmth);
            r += rf * 120; g += rf * 84; b += rf * 38;
          }
          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        // 가스 가로등 할로
        addGlow(frameRGB, Math.round(W * 0.285), Math.round(H * 0.408), 265 * flicker, 200 * flicker, 102 * flicker, 5, 1.0);
        addGlow(frameRGB, Math.round(W * 0.715), Math.round(H * 0.408), 265 * flicker, 200 * flicker, 102 * flicker, 5, 1.0);

        // 화면 전체 2-레이어 함박눈
        for (let i = 0; i < d.snow.length; i++) {
          const s = d.snow[i];
          const cv = (s.v + s.spd * tTotal) % 1.0;
          const cu = (s.u + 0.012 * Math.sin(tTotal * 1.4 + s.phase) + 1.0) % 1.0;
          const sx = Math.floor(cu * (W - 1));
          const sy = Math.floor(cv * (H - 1));
          const o = (sy * W + sx) * 3;
          const add = 215 * s.bright;
          frameRGB[o] = Math.max(frameRGB[o], add);
          frameRGB[o + 1] = Math.max(frameRGB[o + 1], add * 1.04);
          frameRGB[o + 2] = Math.max(frameRGB[o + 2], add * 1.12);
          if (s.big && sx + 1 < W) {
            frameRGB[o + 3] = Math.max(frameRGB[o + 3], add * 0.8);
            frameRGB[o + 4] = Math.max(frameRGB[o + 4], add * 0.84);
            frameRGB[o + 5] = Math.max(frameRGB[o + 5], add * 0.92);
          }
        }

        return `lamps ${Math.round(clamp01(flicker) * 100)}%`;
      },
    };
  }

  // =========================================================================
  // SCENE 2: 북극 오로라 설원 산장 (Arctic Aurora Cabin)
  //  - 실시간 물결치는 에메랄드/바이올렛 오로라 + 얼어붙은 호수 반사 + 통나무 산장
  //  - 야외 소나무 트리 64개 + 산장 처마/창틀 24개 = 88개
  // =========================================================================
  function createAuroraScene(SCORE, NOTE_T) {
    let data = null;

    function buildAndBake() {
      const rand = makeRng(20261226);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=solid, 1=lake(반사), 2=sky(오로라), 3=cabinWin, 4=tree, 5=snowGround
      const aoBuf = new Float32Array(N_PIX);
      aoBuf.fill(1.0);

      const lakeY = 0.725;
      const tiers = [
        [0.26, 0.36, 0.005, 0.044],
        [0.33, 0.44, 0.016, 0.070],
        [0.41, 0.53, 0.032, 0.098],
        [0.49, 0.62, 0.048, 0.125],
        [0.57, 0.695, 0.066, 0.148],
      ];

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          // 깊은 북극 밤하늘 + 별빛
          const st = clamp01(v / lakeY);
          r = 4 + 10 * st; g = 8 + 18 * st; b = 22 + 38 * st;
          if (v < 0.50 && hash2(Math.floor(u * 210), Math.floor(v * 100)) > 0.989) {
            r = 225; g = 238; b = 255;
          }

          // 원경 설산 능선 2겹
          const ridgeFar = 0.50 + 0.055 * Math.sin(u * 8.5 + 0.6) + 0.025 * Math.cos(u * 21);
          const ridgeNear = 0.57 + 0.032 * Math.sin(u * 13.0 + 2.1) + 0.015 * Math.cos(u * 29);
          if (v >= ridgeFar && v < lakeY) {
            mat = 0;
            const sh = clamp01((v - ridgeFar) / 0.12);
            r = 48 - 18 * sh; g = 68 - 22 * sh; b = 104 - 28 * sh;
          }
          if (v >= ridgeNear && v < lakeY) {
            mat = 5;
            const sh = clamp01((v - ridgeNear) / 0.15);
            r = 128 - 44 * sh; g = 148 - 44 * sh; b = 186 - 42 * sh;
          }

          // 설원 기슭 (호수 위쪽)
          const shoreY = lakeY - 0.045 + 0.022 * Math.sin(u * 9.0 + 0.4);
          if (v >= shoreY && v < lakeY) {
            mat = 5;
            const sn = noise2(u * 35, v * 28);
            r = 138 + 22 * sn; g = 158 + 22 * sn; b = 194 + 20 * sn;
          }

          // 원경 숲 실루엣
          for (let i = 0; i < 11; i++) {
            const px = 0.05 + i * 0.088;
            if (px > 0.22 && px < 0.45) continue; // 메인 트리 자리
            if (px > 0.56 && px < 0.88) continue; // 산장 자리
            const ph = 0.075 + (i % 3) * 0.022;
            const py = shoreY + 0.01;
            if (v >= py - ph && v <= py && Math.abs(u - px) <= ((v - (py - ph)) / ph) * 0.020) {
              mat = 0; r = 14; g = 34; b = 38;
            }
          }

          // 우측 따뜻한 통나무 산장 (0.62 ~ 0.87)
          const cabX0 = 0.625, cabX1 = 0.865;
          const roofApexX = 0.745, roofApexY = 0.345, eaveY = 0.505;
          // 굴뚝
          if (u >= 0.805 && u <= 0.832 && v >= 0.355 && v <= 0.455) {
            mat = 0; r = 68; g = 54; b = 48;
          }
          // 산장 통나무 벽
          if (u >= cabX0 + 0.012 && u <= cabX1 - 0.012 && v >= eaveY && v <= 0.695) {
            mat = 0;
            const logRow = (v * 44) % 1;
            const logShade = logRow < 0.18 ? 0.55 : 0.85 + 0.15 * Math.sin(logRow * Math.PI);
            r = 104 * logShade; g = 58 * logShade; b = 34 * logShade;
            // 문 (중앙 우측)
            if (u >= 0.768 && u <= 0.808 && v >= 0.590 && v <= 0.695) {
              r = 68; g = 38; b = 22;
              if (Math.hypot((u - 0.788) / 0.008, (v - 0.625) / 0.015) < 1.0) {
                mat = 3; r = 250; g = 198; b = 108;
              }
            }
            // 따뜻한 격자 창문 2개
            for (const wx of [0.680, 0.735]) {
              if (Math.abs(u - wx) < 0.020 && v >= 0.555 && v <= 0.635) {
                const mull = Math.abs(u - wx) < 0.003 || Math.abs(v - 0.595) < 0.008;
                if (mull) { r = 46; g = 28; b = 18; }
                else { mat = 3; r = 255; g = 196; b = 96; }
              }
            }
          }
          // 두꺼운 눈 덮인 박공 지붕
          if (v >= roofApexY && v <= eaveY + 0.015) {
            const prog = (v - roofApexY) / (eaveY - roofApexY);
            const hw = 0.01 + prog * 0.132;
            if (Math.abs(u - roofApexX) <= hw) {
              mat = 0;
              if (v > eaveY - 0.012) {
                r = 128; g = 152; b = 192; // 처마 하단 눈 음영
              } else if (Math.abs(u - roofApexX) > hw - 0.020 || v < roofApexY + 0.022) {
                r = 216; g = 232; b = 250; // 지붕 눈 하이라이트
              } else {
                const sh = 0.78 + 0.22 * noise2(u * 40, v * 40);
                r = 165 * sh; g = 188 * sh; b = 218 * sh;
              }
            }
          }

          // 좌/중앙 설원 위 야생 전나무 트리 (cx = 0.34)
          if (u >= 0.324 && u <= 0.356 && v >= 0.68 && v <= 0.725) { mat = 0; r = 52; g = 30; b = 18; }
          for (let t = 0; t < tiers.length; t++) {
            const [y0, y1, w0, w1] = tiers[t];
            if (v >= y0 && v <= y1) {
              const prog = (v - y0) / (y1 - y0);
              const hw = w0 + (w1 - w0) * prog;
              const dxC = u - 0.34;
              if (Math.abs(dxC) <= hw + 0.008 * Math.sin(dxC * 95 + t) * prog) {
                mat = 4;
                const n = noise2(u * 130, v * 110);
                if (prog > 0.80 && n > 0.48) { r = 186; g = 210; b = 236; }
                else {
                  const sh = 0.56 + 0.44 * prog;
                  r = (10 + 16 * n) * sh; g = (52 + 60 * n) * sh; b = (30 + 26 * n) * sh;
                }
              }
            }
          }

          // 전경 얼어붙은 호수 빙판
          if (v >= lakeY) {
            mat = 1;
            const depth = clamp01((v - lakeY) / (1 - lakeY));
            const ice = noise2(u * 28, depth * 18);
            const crack = Math.abs(Math.sin(u * 22 + depth * 16)) < 0.015;
            r = (26 + 18 * ice + (crack ? 40 : 0)) * (0.72 + 0.28 * (1 - depth));
            g = (44 + 28 * ice + (crack ? 48 : 0)) * (0.72 + 0.28 * (1 - depth));
            b = (74 + 34 * ice + (crack ? 54 : 0)) * (0.72 + 0.28 * (1 - depth));
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2, 3]), 150);

      // 오로라 하늘 픽셀 & 호수 반사 픽셀 목록 프리베이크
      const skyIdx = [], skyU = [], skyV = [];
      const lakeIdx = [], lakeU = [], lakeV = [];
      const cabinGlowK = new Float32Array(N_PIX);
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          const mat = matBuf[idx];
          if (mat === 2 && v < 0.52) { skyIdx.push(idx); skyU.push(u); skyV.push(v); }
          if (mat === 1) { lakeIdx.push(idx); lakeU.push(u); lakeV.push(v); }
          const dc = Math.pow((u - 0.72) / 0.24, 2) + Math.pow((v - 0.62) / 0.22, 2);
          if (dc < 2.2 && mat !== 2 && mat !== 3) cabinGlowK[idx] = Math.exp(-dc * 1.9) * 0.48;
        }
      }

      // 설원 트리 64개 + 산장 처마/지붕 라인 24개 = 88개
      const bulbs = buildTreeBulbs(rand, NOTE_T, SCORE.silentStart, {
        startIdx: 0, count: 64, cx: 0.34, yBottom: 0.685, yTop: 0.285, wTop: 0.012, wRange: 0.132, swirls: 6.2,
      });
      for (let j = 0; j < 24; j++) {
        let vx, vy;
        if (j < 12) {
          // 지붕 왼쪽 경사
          const t = j / 11;
          vx = 0.62 + t * 0.125;
          vy = 0.505 - t * 0.155;
        } else {
          // 지붕 오른쪽 경사
          const t = (j - 12) / 11;
          vx = 0.745 + t * 0.125;
          vy = 0.35 + t * 0.155;
        }
        const idx = 64 + j;
        bulbs.push({
          x: Math.max(2, Math.min(W - 3, Math.round(vx * (W - 1)))),
          y: Math.max(2, Math.min(H - 3, Math.round(vy * (H - 1)))),
          u: vx, v: vy,
          col: WARM_PALETTE[j % WARM_PALETTE.length],
          phase: rand() * Math.PI * 2,
          tOn: makeNoteTime(NOTE_T, SCORE.silentStart, idx),
        });
      }

      const snow = [];
      for (let i = 0; i < 72; i++) {
        const near = i < 30;
        snow.push({
          u: rand(), v: rand(),
          spd: near ? 0.052 + rand() * 0.04 : 0.024 + rand() * 0.025,
          phase: rand() * Math.PI * 2,
          bright: near ? 0.95 : 0.58,
        });
      }

      data = {
        albedoRGB, aoBuf, matBuf, edgeGlyph, bulbs,
        starX: Math.round(W * 0.34), starY: Math.round(H * 0.242),
        skyIdx, skyU, skyV, lakeIdx, lakeU, lakeV, cabinGlowK, snow,
      };
    }

    return {
      id: 'aurora',
      icon: '🌌',
      label: '오로라 산장',
      snowCount: 72,
      ensureReady() { if (!data) buildAndBake(); return data; },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal, forceAllOn, treeWarmth } = st;
        const aurStrength = 0.72 + 0.18 * Math.sin(tTotal * 0.85) + 0.10 * Math.sin(tTotal * 1.9);
        const winFlick = forceAllOn ? 1.0 : Math.min(1.0, Math.max(0.35, tTotal / 2.2));
        const snowAmb = 0.72 + 0.20 * aurStrength + 0.18 * treeWarmth;

        // 정적 배경 복사 + 산장 온기
        for (let i = 0; i < N_PIX; i++) {
          const o = i * 3;
          const mat = d.matBuf[i];
          let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
          if (mat === 3) {
            r *= winFlick; g *= winFlick; b *= winFlick;
          } else if (mat !== 2) {
            r *= snowAmb; g *= snowAmb; b *= snowAmb;
          }
          const cg = d.cabinGlowK[i] * winFlick;
          if (cg > 0) { r += cg * 185; g += cg * 105; b += cg * 32; }
          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        // 실시간 물결치는 다층 오로라 커튼 (에메랄드 -> 시안 -> 바이올렛)
        for (let k = 0; k < d.skyIdx.length; k++) {
          const idx = d.skyIdx[k], u = d.skyU[k], v = d.skyV[k], o = idx * 3;
          const wave1 = 0.24 + 0.08 * Math.sin(u * 5.2 + tTotal * 0.55) + 0.04 * Math.sin(u * 12.0 - tTotal * 0.35);
          const wave2 = 0.18 + 0.06 * Math.cos(u * 6.8 - tTotal * 0.42);
          const d1 = v - wave1;
          const d2 = v - wave2;
          const ray = 0.65 + 0.35 * Math.sin(u * 48 + tTotal * 1.1);
          const c1 = d1 > -0.14 && d1 < 0.06 ? Math.exp(-Math.pow((d1 + 0.03) / 0.065, 2)) * ray : 0;
          const c2 = d2 > -0.12 && d2 < 0.06 ? Math.exp(-Math.pow((d2 + 0.02) / 0.055, 2)) * (0.7 + 0.3 * Math.cos(u * 38 - tTotal * 0.9)) : 0;
          const a1 = c1 * aurStrength;
          const a2 = c2 * aurStrength * 0.72;
          frameRGB[o] += a1 * 28 + a2 * 118;
          frameRGB[o + 1] += a1 * 215 + a2 * 96;
          frameRGB[o + 2] += a1 * 138 + a2 * 228;
        }

        // 전경 얼어붙은 호수 반사 (오로라 + 산장 창빛 + 트리 온기)
        for (let k = 0; k < d.lakeIdx.length; k++) {
          const idx = d.lakeIdx[k], u = d.lakeU[k], v = d.lakeV[k], o = idx * 3;
          const depth = (v - 0.725) / 0.275;
          const rip = 0.82 + 0.18 * Math.sin(v * 95 + tTotal * 3.0);
          const aw = Math.exp(-Math.pow((u - 0.45 + 0.12 * Math.sin(tTotal * 0.5)) / 0.38, 2)) * aurStrength * (1 - depth * 0.45);
          const cr = Math.exp(-Math.pow((u - 0.72) / 0.11, 2)) * (1 - depth * 0.5) * winFlick;
          const tr = Math.exp(-Math.pow((u - 0.34) / 0.11, 2)) * (1 - depth * 0.5) * treeWarmth;
          frameRGB[o] += (aw * 30 + cr * 165 + tr * 92) * rip;
          frameRGB[o + 1] += (aw * 118 + cr * 94 + tr * 72) * rip;
          frameRGB[o + 2] += (aw * 95 + cr * 28 + tr * 34) * rip;
        }

        // 통나무 산장 굴뚝 연기
        for (let k = 0; k < 7; k++) {
          const prog = (tTotal * 0.26 + k / 7) % 1.0;
          const su = 0.818 + prog * 0.06 + 0.008 * Math.sin(tTotal * 2 + k);
          const sv = 0.352 - prog * 0.18;
          const sx = Math.round(su * (W - 1)), sy = Math.round(sv * (H - 1));
          if (sx >= 0 && sx < W && sy >= 0 && sy < H) {
            const fade = Math.sin(prog * Math.PI) * 52;
            const o = (sy * W + sx) * 3;
            frameRGB[o] += fade; frameRGB[o + 1] += fade; frameRGB[o + 2] += fade * 1.1;
          }
        }

        // 잔잔한 설원 눈발
        for (let i = 0; i < d.snow.length; i++) {
          const s = d.snow[i];
          const cv = (s.v + s.spd * tTotal) % 1.0;
          const cu = (s.u + 0.015 * Math.sin(tTotal * 1.2 + s.phase) + 1.0) % 1.0;
          const sx = Math.floor(cu * (W - 1)), sy = Math.floor(cv * (H - 1));
          const o = (sy * W + sx) * 3;
          const add = 205 * s.bright;
          frameRGB[o] = Math.max(frameRGB[o], add);
          frameRGB[o + 1] = Math.max(frameRGB[o + 1], add * 1.05);
          frameRGB[o + 2] = Math.max(frameRGB[o + 2], add * 1.15);
        }

        return `aurora ${Math.round(clamp01(aurStrength) * 100)}%`;
      },
    };
  }

  // =========================================================================
  // SCENE 3: 심야 특급열차 창가 (Midnight Express Train)
  //  - 3D 원근 객실 + 넓은 파노라마 차창 밖 패럴랙스 설원 숲 + 미세 흔들림
  //  - 창틀/천장 가랜드 56개 + 테이블 미니트리 32개 = 88개
  // =========================================================================
  function createTrainScene(SCORE, NOTE_T) {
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
      id: 'train',
      icon: '🚂',
      label: '심야 특급열차',
      snowCount: 96,
      ensureReady() { if (!data) buildAndBake(); return data; },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal, forceAllOn, treeWarmth } = st;
        const lampRamp = forceAllOn ? 1.0 : Math.min(1.0, Math.max(0.32, tTotal / 2.0));
        const cabinAmb = 0.52 + 0.26 * lampRamp + 0.28 * treeWarmth;
        const scrollFar = tTotal * 0.045;
        const scrollMid = tTotal * 0.26;
        const scrollNear = tTotal * 0.72;
        const bob = Math.sin(tTotal * 9.5) * 0.003;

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

        // 차창 밖 패럴랙스 설원 숲 & 달 & 전신주
        for (let k = 0; k < d.winIdx.length; k++) {
          const idx = d.winIdx[k], u = d.winU[k], v = d.winV[k] + bob, o = idx * 3;
          const skyT = clamp01((v - 0.17) / 0.42);
          let r = 8 + 14 * skyT, g = 14 + 26 * skyT, b = 38 + 56 * skyT;

          // 달 (아주 느리게)
          const moonD = Math.hypot((u - 0.31) / 0.022, (v - 0.24) / 0.042);
          if (moonD <= 1.0) { r = 250; g = 244; b = 202; }
          else if (moonD < 2.8) {
            const mh = Math.exp(-moonD * 0.9) * 0.35;
            r += mh * 85; g += mh * 100; b += mh * 135;
          }

          // 원경 설산 (느린 패럴랙스)
          const mf = u + scrollFar;
          const hill = 0.42 + 0.032 * Math.sin(mf * 12) + 0.015 * Math.cos(mf * 27);
          if (v >= hill) { r = 112; g = 134; b = 172; }

          // 중경 눈 덮인 소나무 숲 (중간 속도)
          const mm = u + scrollMid;
          const slotM = (mm * 14) % 1;
          const treeHM = 0.13 + ((Math.floor(mm * 14) * 17) % 5) * 0.018;
          if (v >= 0.56 - treeHM && v <= 0.56) {
            const prog = (v - (0.56 - treeHM)) / treeHM;
            if (Math.abs(slotM - 0.5) < prog * 0.38) { r = 22; g = 44; b = 52; }
          }

          // 근경 설원 지면 & 빠르게 스치는 전나무
          if (v >= 0.525) { r = 172; g = 190; b = 222; }
          const mn = u + scrollNear;
          const slotN = (mn * 5.5) % 1;
          const poleSlot = (mn * 1.4) % 1;
          if (poleSlot < 0.018 && v >= 0.22 && v <= 0.59) { r = 32; g = 34; b = 46; }
          if (slotN > 0.36 && slotN < 0.64 && v >= 0.35 && v <= 0.59) {
            const prog = (v - 0.35) / 0.24;
            if (Math.abs(slotN - 0.5) < prog * 0.16) {
              const snowEdge = Math.abs(slotN - 0.5) > prog * 0.11;
              r = snowEdge ? 195 : 14; g = snowEdge ? 210 : 30; b = snowEdge ? 236 : 38;
            }
          }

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

        // 창밖 비스듬히 스쳐가는 눈보라
        for (let i = 0; i < d.snow.length; i++) {
          const s = d.snow[i];
          const su = 0.14 + ((s.u - s.spdX * tTotal) % 0.72 + 0.72) % 0.72;
          const sv = 0.17 + ((s.v + s.spdY * tTotal) % 0.42);
          const sx = Math.floor(su * (W - 1)), sy = Math.floor(sv * (H - 1));
          if (sx >= 0 && sx < W && sy >= 0 && sy < H && d.matBuf[sy * W + sx] === 2) {
            const o = (sy * W + sx) * 3;
            const add = 220 * s.bright;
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

        // 미니트리 반사 (테이블 위)
        const kmh = Math.round(64 + 6 * Math.sin(tTotal * 0.5));
        return `train ${kmh}km/h`;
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
      const treeCx = 0.565;
      const husCx = 0.355;
      const tiers = [
        [0.18, 0.28, 0.006, 0.046],
        [0.25, 0.37, 0.018, 0.072],
        [0.33, 0.46, 0.032, 0.100],
        [0.41, 0.55, 0.048, 0.126],
        [0.50, 0.64, 0.066, 0.148],
        [0.58, 0.73, 0.084, 0.168],
      ];

      const ornaments = [
        [treeCx - 0.015, 0.30, [238, 48, 52]], [treeCx + 0.016, 0.34, [248, 208, 86]],
        [treeCx - 0.036, 0.41, [235, 242, 250]], [treeCx + 0.036, 0.43, [238, 48, 52]],
        [treeCx - 0.006, 0.49, [248, 208, 86]], [treeCx - 0.056, 0.55, [238, 48, 52]],
        [treeCx + 0.052, 0.56, [235, 242, 250]], [treeCx - 0.028, 0.63, [248, 208, 86]],
        [treeCx + 0.030, 0.65, [238, 48, 52]], [treeCx - 0.070, 0.69, [248, 208, 86]],
        [treeCx + 0.072, 0.68, [238, 48, 52]],
      ];

      const stalls = [
        { x0: 0.01, x1: 0.140, roofY: 0.51, bodyY: 0.565, stripe: true },
        { x0: 0.148, x1: 0.258, roofY: 0.53, bodyY: 0.58, stripe: false },
        { x0: 0.742, x1: 0.855, roofY: 0.53, bodyY: 0.58, stripe: false },
        { x0: 0.862, x1: 0.99, roofY: 0.51, bodyY: 0.565, stripe: true },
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
          const mD = Math.hypot((u - 0.18) / 0.022, (v - 0.16) / 0.042);
          if (mD <= 1.0) { r = 250; g = 242; b = 202; }
          else if (mD < 3.2) {
            const mh = Math.exp(-mD * 0.9) * 0.36;
            r += mh * 90; g += mh * 95; b += mh * 140;
          }

          // 좌측: 구시청사 천문시계탑
          if (v >= 0.16 && v < groundY) {
            if (u >= 0.270 && u <= 0.335 && v >= 0.30) {
              mat = 0; r = 36; g = 34; b = 48;
              if (Math.abs(u - 0.302) < 0.026 && v >= 0.32 && v <= 0.36) { r = 52; g = 46; b = 62; }
              // 천문시계 다이얼 (상/하 황금빛 원반)
              if (Math.hypot((u - 0.302) / 0.015, (v - 0.42) / 0.026) < 1.0) {
                mat = 3; r = 250; g = 208; b = 112;
                if (Math.hypot((u - 0.302) / 0.008, (v - 0.42) / 0.014) < 1.0) {
                  r = 68; g = 104; b = 178; // 천문시계 블루 코어
                }
              }
              if (Math.hypot((u - 0.302) / 0.012, (v - 0.475) / 0.020) < 1.0) {
                mat = 3; r = 236; g = 188; b = 96;
              }
            }
            // 시계탑 뾰족한 고딕 지붕
            if (v >= 0.16 && v < 0.30 && Math.abs(u - 0.302) <= ((v - 0.16) / 0.14) * 0.036) {
              mat = 0; r = v < 0.20 ? 198 : 26; g = v < 0.20 ? 210 : 30; b = v < 0.20 ? 236 : 48;
            }
          }

          // 우측 중앙: 틴 성당(Týn Church) 쌍둥이 고딕 첨탑
          if (v >= 0.10 && v < groundY) {
            // 성당 본체
            if (u >= 0.615 && u <= 0.770 && v >= 0.38) {
              mat = 0; r = 42; g = 38; b = 52;
              if (v >= 0.46 && v <= 0.56 && (Math.abs(u - 0.692) < 0.010)) {
                mat = 3; r = 246; g = 200; b = 108; // 스테인드글라스 창
              }
            }
            // 쌍둥이 첨탑 2기
            for (const tx of [0.648, 0.736]) {
              if (u >= tx - 0.024 && u <= tx + 0.024 && v >= 0.28 && v < 0.39) {
                mat = 0; r = 38; g = 36; b = 50;
              }
              if (v >= 0.11 && v < 0.28 && Math.abs(u - tx) <= ((v - 0.11) / 0.17) * 0.028) {
                mat = 0;
                const isTip = v < 0.15;
                r = isTip ? 235 : 24; g = isTip ? 198 : 26; b = isTip ? 92 : 44;
              }
              // 작은 주변 포탑들
              for (const ox of [-0.022, 0.022]) {
                if (v >= 0.19 && v < 0.29 && Math.abs(u - (tx + ox)) <= ((v - 0.19) / 0.10) * 0.008) {
                  mat = 0; r = v < 0.21 ? 232 : 28; g = v < 0.21 ? 192 : 30; b = v < 0.21 ? 88 : 48;
                }
              }
            }
          }

          // 원경 프라하 구시가지 지붕라인
          const skyLine = 0.50 + 0.03 * Math.sin(u * 42 + 1.0);
          if (v >= skyLine && v < groundY && u > 0.22 && u < 0.78) {
            if (mat === 2) {
              mat = 0; r = 34; g = 32; b = 46;
              if (v - skyLine < 0.015) { r = 178; g = 194; b = 224; }
              if (v > skyLine + 0.03 && ((Math.floor(u * 85) + Math.floor(v * 38)) % 6 === 0) &&
                  (u * 85) % 1 > 0.28 && (u * 85) % 1 < 0.72 && (v * 38) % 1 > 0.25 && (v * 38) % 1 < 0.75) {
                mat = 3; r = 242; g = 186; b = 98;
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
                if (v < st2.roofY + 0.014) { r = 220; g = 232; b = 248; } // 지붕 눈
                else if (underLip) { r = 98; g = 30; b = 32; }
                else if (stripeR) { r = 196; g = 42; b = 46; }
                else { r = 222; g = 206; b = 188; }
              } else if (v < 0.655 && u > st2.x0 + 0.012 && u < st2.x1 - 0.012) {
                // 따뜻한 가판대 내부 조명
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
          // 얀 후스 동상 (Pomník Mistra Jana Husa) — 전경 좌중앙
          //  - 3단 화강암 기단 + 눈 쌓인 상판 + 황동 명판
          //  - 청동 파티나(베르디그리) 후스파 군상(좌) + 망명자·모자상(우)
          //  - 중앙 높이 솟은 얀 후스 입상 (긴 망토, 고딕 성당을 향한 머리)
          // -----------------------------------------------------------------
          const hdu = u - husCx;
          const hadu = Math.abs(hdu);
          // 1) 3단 계단식 어두운 화강암 기단
          const inStep1 = v >= 0.778 && v <= 0.806 && hadu <= 0.104;
          const inStep2 = v >= 0.752 && v < 0.778 && hadu <= 0.092;
          const inStep3 = v >= 0.728 && v < 0.752 && hadu <= 0.080;
          if (inStep1 || inStep2 || inStep3) {
            mat = 0;
            const gn = noise2(u * 90, v * 70) * 14;
            const isSnowCap =
              (inStep1 && v < 0.785 && hadu > 0.088) ||
              (inStep2 && v < 0.759 && hadu > 0.076) ||
              (inStep3 && v < 0.735);
            if (isSnowCap) {
              r = 188 + gn * 0.6; g = 204 + gn * 0.6; b = 228 + gn * 0.6;
            } else {
              const tierShade = inStep1 ? 0.78 : inStep2 ? 0.90 : 1.02;
              r = (66 + gn) * tierShade;
              g = (64 + gn) * tierShade;
              b = (74 + gn) * tierShade;
              // 중앙 전면 황금빛 청동 명판 ("Pravda vítězí" 상징)
              if (inStep2 && hadu <= 0.028 && v >= 0.761 && v <= 0.772) {
                r = 168; g = 136; b = 76;
              }
            }
          }

          // 2) 좌/우 청동 파티나(Verdigris) 군상 실루엣
          const drawBronze = (uOff, vTop, baseW, topW, skew = 0) => {
            const topY = vTop;
            if (v >= topY && v <= 0.730) {
              const p = clamp01((v - topY) / (0.730 - topY));
              const center = husCx + uOff + skew * p;
              const hw = topW + (baseW - topW) * Math.sqrt(p);
              const d = u - center;
              if (Math.abs(d) <= hw) {
                mat = 0;
                const fold = 0.74 + 0.26 * Math.sin((u - husCx) * 155 + v * 18);
                const rim = Math.abs(d) > hw * 0.68 ? 1.18 : 1.0;
                const snowTop = v < topY + 0.008 && d < hw * 0.45;
                if (snowTop) {
                  r = 196; g = 212; b = 236;
                } else {
                  // 베르디그리 청동 (어두운 청록~따뜻한 올리브 브론즈)
                  r = (58 + 26 * fold) * rim;
                  g = (98 + 34 * fold) * rim;
                  b = (90 + 26 * fold) * rim;
                }
                return true;
              }
            }
            return false;
          };

          // 좌측: 승리한 후스파 전사들 군상 (점차 바깥으로 기울어지는 역동적 실루엣)
          drawBronze(-0.056, 0.668, 0.022, 0.011, -0.010);
          drawBronze(-0.036, 0.636, 0.024, 0.012, -0.006);
          // 우측: 망명자와 어머니·아이 군상
          drawBronze(0.054, 0.664, 0.022, 0.011, 0.009);
          drawBronze(0.032, 0.642, 0.022, 0.011, 0.004);
          // 군상 하단 연결 망토(아르누보 덩어리감)
          if (v >= 0.692 && v <= 0.730 && hadu <= 0.074 - (0.730 - v) * 0.35) {
            mat = 0;
            const fold = 0.75 + 0.25 * Math.sin(u * 140 + v * 22);
            r = 50 + 24 * fold;
            g = 86 + 32 * fold;
            b = 80 + 24 * fold;
          }

          // 3) 중앙 얀 후스 입상 (우뚝 솟은 긴 수도사 망토 + 머리)
          drawBronze(0.0, 0.562, 0.022, 0.013, 0.0);
          // 후스의 머리 (살짝 오른쪽 틴 성당 쪽을 바라보는 형태)
          const hdx = (u - (husCx + 0.002)) / 0.011;
          const hdy = (v - 0.542) / 0.020;
          if (hdx * hdx + hdy * hdy <= 1.0) {
            mat = 0;
            if (hdy < -0.58) {
              r = 204; g = 218; b = 240; // 머리 위 소복한 눈
            } else {
              const lit = hdx > -0.15 ? 1.18 : 0.86;
              r = 76 * lit; g = 114 * lit; b = 104 * lit;
            }
          }
          // 오른팔/가슴을 감싸는 청동 어깨 망토 윤곽 하이라이트
          if (v >= 0.566 && v <= 0.582 && hadu <= 0.017) {
            r = Math.min(255, r + 18);
            g = Math.min(255, g + 22);
            b = Math.min(255, b + 16);
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([2, 3, 5]), 152);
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
          const dt = Math.pow((u - treeCx) / 0.23, 2) + Math.pow((v - 0.52) / 0.34, 2);
          if (dt < 2.0) treeK[idx] = Math.exp(-dt * 2.0) * 0.42;
          // 얀 후스 동상 하단 -> 상단으로 비추는 따뜻한 황금 업라이트
          const dh = Math.pow((u - husCx) / 0.13, 2) + Math.pow((v - 0.67) / 0.18, 2);
          if (dh < 2.2) husK[idx] = Math.exp(-dh * 1.9) * 0.48;
          const dL = Math.pow((u - 0.13) / 0.19, 2) + Math.pow((v - 0.62) / 0.22, 2);
          const dR = Math.pow((u - 0.87) / 0.19, 2) + Math.pow((v - 0.62) / 0.22, 2);
          if (dL < 2.0) stallK[idx] += Math.exp(-dL * 1.9) * 0.54;
          if (dR < 2.0) stallK[idx] += Math.exp(-dR * 1.9) * 0.54;
          if (mat === 1) {
            const depth = (v - groundY) / (1 - groundY);
            cobbleReflK[idx] =
              (Math.exp(-Math.pow((u - treeCx) / 0.15, 2)) * 0.7 +
                Math.exp(-Math.pow((u - husCx) / 0.10, 2)) * 0.65 +
                Math.exp(-Math.pow((u - 0.13) / 0.11, 2)) * 0.85 +
                Math.exp(-Math.pow((u - 0.87) / 0.11, 2)) * 0.85) *
              (1 - depth * 0.58);
          }
        }
      }

      // 트리 64개 + 좌/우 마켓 처마 가랜드 24개 = 88개
      const bulbs = buildTreeBulbs(rand, NOTE_T, SCORE.silentStart, {
        startIdx: 0, count: 64, cx: treeCx, yBottom: 0.71, yTop: 0.21, wTop: 0.013, wRange: 0.148, swirls: 6.4,
      });
      for (let j = 0; j < 24; j++) {
        const isLeft = j < 12;
        const k = isLeft ? j : j - 12;
        const vx = isLeft ? 0.02 + k * 0.021 : 0.75 + k * 0.021;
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
          else { r *= amb; g *= amb; b *= amb; }
          const sk = d.stallK[i] * flicker;
          if (sk > 0) { r += sk * 185; g += sk * 116; b += sk * 42; }
          const tk = d.treeK[i] * treeWarmth;
          if (tk > 0) { r += tk * 150; g += tk * 114; b += tk * 54; }
          const hk = d.husK[i] * ramp;
          if (hk > 0) { r += hk * 145; g += hk * 110; b += hk * 58; }
          if (mat === 1 && d.cobbleReflK[i] > 0) {
            const rf = d.cobbleReflK[i] * (0.45 * flicker + 0.55 * treeWarmth);
            r += rf * 118; g += rf * 80; b += rf * 34;
          }
          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        // 천문시계탑 은은한 황금빛 글로우 + 얀 후스 동상 바닥 업라이트
        addGlow(frameRGB, Math.round(W * 0.302), Math.round(H * 0.42), 210 * flicker, 170 * flicker, 82 * flicker, 4, 0.8);
        addGlow(frameRGB, Math.round(W * 0.355), Math.round(H * 0.785), 165 * ramp, 128 * ramp, 68 * ramp, 4, 0.55);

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
  // SCENE 7: 눈 내리는 산타 마을 (Lapland Santa Village & Sleigh)
  //  - 붉은 통나무 산타 공방/우체국 + 밤하늘을 가르는 산타 썰매 실루엣
  //  - 중앙 대형 트리 64개 + 좌/우 공방 지붕 라인 24개 = 88개
  // =========================================================================
  function createLaplandScene(SCORE, NOTE_T) {
    let data = null;

    function buildAndBake() {
      const rand = makeRng(20261231);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=solid, 1=snowGround, 2=sky, 3=warmWin, 4=tree
      const aoBuf = new Float32Array(N_PIX);
      aoBuf.fill(1.0);

      const groundY = 0.72;
      const tiers = [
        [0.21, 0.31, 0.006, 0.048],
        [0.28, 0.40, 0.018, 0.076],
        [0.36, 0.49, 0.034, 0.106],
        [0.44, 0.58, 0.052, 0.134],
        [0.53, 0.67, 0.070, 0.160],
        [0.61, 0.73, 0.088, 0.184],
      ];

      const cabins = [
        { x0: 0.03, x1: 0.25, apexX: 0.14, apexY: 0.40, eaveY: 0.54, doorX: 0.14 },
        { x0: 0.75, x1: 0.97, apexX: 0.86, apexY: 0.39, eaveY: 0.53, doorX: 0.86 },
      ];

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          // 깊은 북극 밤하늘 + 별 + 큰 보름달
          const st = clamp01(v / groundY);
          r = 6 + 14 * st; g = 12 + 26 * st; b = 34 + 56 * st;
          if (v < 0.48 && hash2(Math.floor(u * 210), Math.floor(v * 95)) > 0.988) {
            r = 230; g = 240; b = 255;
          }
          const mD = Math.hypot((u - 0.68) / 0.044, (v - 0.20) / 0.078);
          if (mD <= 1.0) { r = 252; g = 246; b = 212; }
          else if (mD < 3.0) {
            const mh = Math.exp(-mD * 0.88) * 0.42;
            r += mh * 90; g += mh * 108; b += mh * 150;
          }

          // 완만한 설원 언덕
          const hillY = 0.62 + 0.032 * Math.sin(u * 6.5 + 0.5);
          if (v >= hillY && v < groundY) {
            mat = 1;
            const sn = noise2(u * 32, v * 24);
            r = 148 + 20 * sn; g = 166 + 20 * sn; b = 204 + 18 * sn;
          }

          // 전경 마을 설원
          if (v >= groundY) {
            mat = 1;
            const sn = noise2(u * 36, v * 26);
            const depth = clamp01((v - groundY) / (1 - groundY));
            r = (162 + 20 * sn) * (0.94 - 0.12 * depth);
            g = (178 + 20 * sn) * (0.94 - 0.12 * depth);
            b = (214 + 18 * sn) * (0.94 - 0.12 * depth);
          }

          // 좌/우 붉은 통나무 산타 공방 & 우체국
          for (const cb of cabins) {
            // 굴뚝
            if (Math.abs(u - (cb.apexX + 0.065)) < 0.013 && v >= cb.apexY + 0.01 && v <= cb.eaveY - 0.02) {
              mat = 0; r = 74; g = 54; b = 48;
            }
            // 지붕
            if (v >= cb.apexY && v <= cb.eaveY + 0.015) {
              const prog = (v - cb.apexY) / (cb.eaveY - cb.apexY);
              if (Math.abs(u - cb.apexX) <= 0.012 + prog * 0.112) {
                mat = 0;
                r = v > cb.eaveY - 0.008 ? 132 : 218;
                g = v > cb.eaveY - 0.008 ? 156 : 232;
                b = v > cb.eaveY - 0.008 ? 196 : 250;
              }
            }
            // 붉은 목조 벽
            if (u >= cb.x0 + 0.014 && u <= cb.x1 - 0.014 && v >= cb.eaveY && v <= 0.72) {
              mat = 0;
              const logRow = (v * 40) % 1;
              const sh = logRow < 0.16 ? 0.62 : 0.96;
              r = 148 * sh; g = 42 * sh; b = 44 * sh;
              // 문
              if (Math.abs(u - cb.doorX) < 0.020 && v >= 0.61 && v <= 0.72) {
                r = 78; g = 46; b = 26;
              }
              // 양옆 따뜻한 창문
              for (const wx of [cb.doorX - 0.056, cb.doorX + 0.056]) {
                if (Math.abs(u - wx) < 0.020 && v >= 0.585 && v <= 0.662) {
                  const mull = Math.abs(u - wx) < 0.003 || Math.abs(v - 0.624) < 0.008;
                  if (mull) { r = 232; g = 224; b = 210; }
                  else { mat = 3; r = 255; g = 204; b = 104; }
                }
              }
            }
          }

          // 중앙 마을 크리스마스 트리
          if (u >= 0.482 && u <= 0.518 && v >= 0.70 && v <= 0.76) { mat = 0; r = 56; g = 34; b = 18; }
          for (let t = 0; t < tiers.length; t++) {
            const [y0, y1, w0, w1] = tiers[t];
            if (v >= y0 && v <= y1) {
              const prog = (v - y0) / (y1 - y0);
              const hw = w0 + (w1 - w0) * prog;
              if (Math.abs(u - 0.50) <= hw + 0.008 * Math.sin(u * 100 + t) * prog) {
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
      const cabinK = new Float32Array(N_PIX);
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          if (matBuf[idx] === 2 || matBuf[idx] === 3) continue;
          const dL = Math.pow((u - 0.14) / 0.22, 2) + Math.pow((v - 0.65) / 0.22, 2);
          const dR = Math.pow((u - 0.86) / 0.22, 2) + Math.pow((v - 0.65) / 0.22, 2);
          if (dL < 2.0) cabinK[idx] += Math.exp(-dL * 1.9) * 0.46;
          if (dR < 2.0) cabinK[idx] += Math.exp(-dR * 1.9) * 0.46;
        }
      }

      const bulbs = buildTreeBulbs(rand, NOTE_T, SCORE.silentStart, {
        startIdx: 0, count: 64, cx: 0.50, yBottom: 0.715, yTop: 0.235, wTop: 0.014, wRange: 0.162, swirls: 6.4,
      });
      for (let j = 0; j < 24; j++) {
        const isLeft = j < 12;
        const k = isLeft ? j : j - 12;
        const vx = isLeft ? 0.035 + k * 0.019 : 0.755 + k * 0.019;
        const vy = (isLeft ? 0.542 : 0.532) + Math.sin((k / 11) * Math.PI) * 0.012;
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
        starX: Math.round(W * 0.50), starY: Math.round(H * 0.185),
        cabinK, snow,
      };
    }

    return {
      id: 'lapland',
      icon: '🎅',
      label: '산타 마을',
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
          const ck = d.cabinK[i] * winFlick;
          if (ck > 0) { r += ck * 185; g += ck * 112; b += ck * 38; }
          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        // 밤하늘을 가로지르는 산타 썰매 & 루돌프 실루엣 + 별가루 꼬리
        const sProg = (tTotal * 0.055) % 1.0;
        const su = 1.06 - sProg * 1.18;
        const sv = 0.20 + Math.sin(sProg * Math.PI * 2) * 0.025;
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
        // 루돌프 & 썰매 픽셀
        const sleighPts = [
          [-6, 0], [-5, 0], [-5, -1], [-3, 0], [-2, 0], // 순록 2마리
          [0, 0], [1, 0], [2, 0], [3, 0], [2, -1], [3, -1], [1, 1], [2, 1], [3, 1], // 썰매
        ];
        for (const [dx, dy] of sleighPts) {
          const px = sx0 + dx, py = sy0 + dy;
          if (px >= 0 && px < W && py >= 0 && py < H) {
            const o = (py * W + px) * 3;
            frameRGB[o] = 28; frameRGB[o + 1] = 22; frameRGB[o + 2] = 36;
          }
        }
        // 루돌프 빨간 코
        if (sx0 - 7 >= 0 && sx0 - 7 < W && sy0 >= 0 && sy0 < H) {
          const o = (sy0 * W + (sx0 - 7)) * 3;
          frameRGB[o] = 255; frameRGB[o + 1] = 54; frameRGB[o + 2] = 54;
        }

        // 좌/우 공방 굴뚝 연기
        for (const cx of [0.205, 0.925]) {
          for (let k = 0; k < 5; k++) {
            const prog = (tTotal * 0.25 + k * 0.2) % 1.0;
            const rx = Math.round((cx + prog * 0.04 + 0.006 * Math.sin(tTotal * 2 + k)) * (W - 1));
            const ry = Math.round((0.40 - prog * 0.14) * (H - 1));
            if (rx >= 0 && rx < W && ry >= 0 && ry < H) {
              const fade = Math.sin(prog * Math.PI) * 52;
              const o = (ry * W + rx) * 3;
              frameRGB[o] += fade; frameRGB[o + 1] += fade; frameRGB[o + 2] += fade * 1.1;
            }
          }
        }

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

        return `santa ${Math.round(winFlick * 100)}%`;
      },
    };
  }

  function createScenes(SCORE, NOTE_T) {
    return [
      createLivingRoomScene(SCORE, NOTE_T),
      createPlazaScene(SCORE, NOTE_T),
      createAuroraScene(SCORE, NOTE_T),
      createTrainScene(SCORE, NOTE_T),
      createPragueScene(SCORE, NOTE_T),
      createAlpsScene(SCORE, NOTE_T),
      createHallstattScene(SCORE, NOTE_T),
      createLaplandScene(SCORE, NOTE_T),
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
