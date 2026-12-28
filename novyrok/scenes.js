/* scenes.js — Nový rok 2027 연하장 3장면 레지스트리 (200x86 프리베이크 조명 & 지연 베이크)
 *  0: desk    — 한 해를 정리하는 밤 (창가 책상, 촛불, 찻잔 김, 12월 31일 달력, 겨울 밤하늘과 별똥별)
 *  1: prague  — 자정의 프라하 (카를교, 프라하성, 성 비투스 대성당, 블타바강 반사, 자정 불꽃놀이)
 *  2: sunrise — 새해 첫 아침 (설산 능선, 겨울 바다 수평선, 여명과 일출, 황금빛 물결, 새 떼) */
(() => {
  'use strict';

  const W = 200;
  const H = 86;
  const N_PIX = W * H;

  const EDGE_SLASH = 18;
  const EDGE_BSLASH = 19;
  const EDGE_PIPE = 20;
  const EDGE_UNDER = 21;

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

  function computeEdges(albedoRGB, matBuf, skipMats, threshold = 135) {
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
    const r2Max = radius * radius;
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2Max) continue;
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

  // 작은 픽셀 숫자 '31' 마스크 (달력용 7x5 비트맵 × 2글자)
  const DIGIT_3 = [
    '11110',
    '00001',
    '01110',
    '00001',
    '11110',
  ];
  const DIGIT_1 = [
    '00100',
    '01100',
    '00100',
    '00100',
    '01110',
  ];

  // =========================================================================
  // SCENE 0: 한 해를 정리하는 밤 (Adieu 2026 · Dec 31)
  //  - 따뜻한 오크 책상 + 열린 일기장과 만년필 + 김이 오르는 찻잔
  //  - 황동 촛대와 흔들리는 불꽃 + 12월 31일 탁상 달력
  //  - 서리 낀 큰 밤창문 밖 초승달, 별빛, 눈 덮인 산맥, 잔잔한 함박눈
  //  - 탭 인터랙션: 창밖 밤하늘을 가로지르는 별똥별 발사
  // =========================================================================
  function createDeskScene() {
    let data = null;
    const shootingStars = [];
    let lastAutoStar = -10;
    let shimmerBoost = 0;

    function spawnShootingStar(tTotal, startU, startV, vx, vy) {
      shootingStars.push({
        t0: tTotal,
        dur: 1.15 + Math.random() * 0.45,
        u0: startU,
        v0: startV,
        vx,
        vy,
      });
      if (shootingStars.length > 6) shootingStars.shift();
    }

    function buildAndBake() {
      const rand = makeRng(20261231);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const normalXYZ = new Float32Array(N_PIX * 3);
      const aoBuf = new Float32Array(N_PIX);
      const matBuf = new Uint8Array(N_PIX); // 0=solid, 1=desk(refl), 2=windowSky, 3=flame, 4=paper, 5=brass

      const deskY = 0.695;
      const winX0 = 0.145, winX1 = 0.855, winY0 = 0.085, winY1 = 0.615;
      const candleU = 0.775, candleFlameV = 0.422;

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 0;
          let nx = 0, ny = 0, nz = 1;
          let ao = 1.0;

          // 벽면: 딥 미드나잇 인디고 월페이퍼 + 미세 스트라이프
          const stripe = 0.5 + 0.5 * Math.sin(u * Math.PI * 64);
          const wallN = noise2(u * 30, v * 28);
          let r = 24 + 5 * stripe + 4 * wallN;
          let g = 28 + 6 * stripe + 4 * wallN;
          let b = 48 + 9 * stripe + 6 * wallN;

          // 창문 위 커튼 봉 (좌우로 걷어진 따뜻한 버건디/인디고 커튼)
          if (v >= 0.04 && v <= 0.064 && u >= 0.05 && u <= 0.95) {
            r = 128; g = 98; b = 52; mat = 5;
          }

          // 큰 아치/격자 겨울 밤창문
          const winOuter = u >= winX0 - 0.018 && u <= winX1 + 0.018 && v >= winY0 - 0.022 && v <= winY1 + 0.028;
          const winInner = u >= winX0 && u <= winX1 && v >= winY0 && v <= winY1;
          const mullionV = Math.abs(u - 0.500) < 0.009 || Math.abs(u - 0.320) < 0.005 || Math.abs(u - 0.680) < 0.005;
          const mullionH = Math.abs(v - 0.345) < 0.010;
          if (winInner && !mullionV && !mullionH) {
            mat = 2;
            const st = clamp01((v - winY0) / (winY1 - winY0));
            // 차분한 미드나잇 블루 → 수평선 은빛 블루
            r = 6 + 18 * Math.pow(st, 1.3);
            g = 11 + 28 * Math.pow(st, 1.25);
            b = 30 + 62 * Math.pow(st, 1.1);

            // 은하수/겨울 밤 구름 결
            const nebula = noise2(u * 9 + v * 4, v * 12);
            if (nebula > 0.52 && v < 0.42) {
              const nw = (nebula - 0.52) * 0.42;
              r += nw * 45; g += nw * 60; b += nw * 115;
            }

            // 원경 설산 능선
            const mFar = 0.465 + 0.032 * Math.sin(u * 14 + 0.4) + 0.015 * Math.cos(u * 29);
            const mMid = 0.515 + 0.022 * Math.sin(u * 21 + 1.9) + 0.012 * Math.cos(u * 43);
            if (v >= mFar) {
              const crest = (v - mFar) < 0.022;
              r = crest ? 132 : 48; g = crest ? 152 : 64; b = crest ? 196 : 104;
            }
            if (v >= mMid) {
              const crest = (v - mMid) < 0.020;
              r = crest ? 168 : 74; g = crest ? 186 : 94; b = crest ? 222 : 138;
            }

            // 멀리 보이는 작은 마을 불빛 몇 점
            if (v >= 0.525 && v <= 0.568) {
              const vh = hash2(Math.floor(u * 165), Math.floor(v * 85));
              if (vh > 0.985) {
                r = 250; g = 198; b = 104;
              }
            }

            // 전나무 실루엣 (창문 좌/우 가장자리)
            const pines = [
              [0.185, 0.595, 0.145, 0.026],
              [0.215, 0.605, 0.115, 0.022],
              [0.265, 0.605, 0.088, 0.018],
              [0.785, 0.602, 0.125, 0.024],
              [0.828, 0.608, 0.155, 0.028],
            ];
            for (const [px, py, ph, pw] of pines) {
              if (v >= py - ph && v <= py) {
                const pr = (v - (py - ph)) / ph;
                const jit = 0.004 * Math.sin(pr * 26);
                if (Math.abs(u - px) <= pr * pw + jit) {
                  r = 12; g = 22; b = 38;
                }
              }
            }

            // 초승달 (좌상단 유리창 안)
            const mu = 0.238, mv = 0.185;
            const md = Math.hypot((u - mu) / 0.022, (v - mv) / 0.042);
            const mCut = Math.hypot((u - (mu + 0.010)) / 0.019, (v - (mv - 0.008)) / 0.036);
            if (md <= 1.0 && mCut > 0.95) {
              r = 255; g = 244; b = 200;
            } else if (md < 3.4) {
              const mh = Math.exp(-md * 0.9) * 0.34;
              r += mh * 95; g += mh * 102; b += mh * 138;
            }

            // 창문 가장자리 얇은 성에(Frost)
            const edgeD = Math.min(u - winX0, winX1 - u, v - winY0, winY1 - v);
            if (edgeD < 0.018) {
              const f = Math.pow(1 - edgeD / 0.018, 1.5) * 0.42;
              r = r * (1 - f) + 198 * f;
              g = g * (1 - f) + 216 * f;
              b = b * (1 - f) + 245 * f;
            }
          } else if (winOuter) {
            mat = 0;
            const isSill = v > winY1;
            r = isSill ? 82 : 52;
            g = isSill ? 56 : 38;
            b = isSill ? 44 : 34;
            if (isSill && v < winY1 + 0.012) { ny = -0.8; nz = 0.6; r = 104; g = 74; b = 56; }
          }

          // 창틀 위 얇게 쌓인 눈 (외부 느낌)
          if (u >= winX0 && u <= winX1 && v >= winY1 - 0.016 && v <= winY1 && !mullionV) {
            mat = 0; r = 188; g = 206; b = 232;
          }

          // 좌/우 드레이프 커튼
          const cWaveL = 0.014 * Math.sin(v * 11 + 0.6);
          const cWaveR = 0.014 * Math.sin(v * 11 + 2.1);
          const inCurtL = u >= 0.045 && u <= 0.148 + cWaveL && v >= 0.055 && v <= deskY + 0.02;
          const inCurtR = u >= 0.852 - cWaveR && u <= 0.955 && v >= 0.055 && v <= deskY + 0.02;
          if (inCurtL || inCurtR) {
            mat = 0;
            const fold = 0.56 + 0.44 * Math.sin((u + (inCurtL ? 0 : 0.03)) * 155);
            nx = Math.cos(u * 155) * 0.5; nz = 0.86;
            r = 86 * fold; g = 32 * fold; b = 42 * fold;
          }

          // 따뜻한 오크 나무 책상 상판 (원근감)
          if (v >= deskY) {
            mat = 1;
            nx = 0; ny = -0.92; nz = 0.39;
            const depth = clamp01((v - deskY) / (1 - deskY));
            const pU = (u - 0.5) / (depth + 0.35);
            const grain = noise2(pU * 14, depth * 34);
            const plank = Math.abs(Math.sin(Math.sqrt(depth) * 18.0)) < 0.035;
            const shade = (0.68 + 0.32 * (1 - depth * 0.35)) * (plank ? 0.62 : 1.0);
            r = (72 + 24 * grain) * shade;
            g = (44 + 14 * grain) * shade;
            b = (28 + 8 * grain) * shade;
          }

          // 작은 탁상 달력 '31' (좌측 뒤편)
          const calX0 = 0.145, calX1 = 0.252, calY0 = 0.505, calY1 = 0.692;
          if (u >= calX0 && u <= calX1 && v >= calY0 && v <= calY1) {
            mat = 4; ao = 0.95;
            if (v < calY0 + 0.044) {
              // 버밀리온 상단 띠 (DEC)
              r = 186; g = 58; b = 46;
              // 링 바인더
              for (const rx of [0.172, 0.198, 0.225]) {
                if (Math.abs(u - rx) < 0.004 && v < calY0 + 0.020) {
                  r = 228; g = 200; b = 128;
                }
              }
            } else {
              // 아이보리 종이
              const paperTex = noise2(u * 90, v * 90) * 8;
              r = 236 - paperTex; g = 226 - paperTex; b = 206 - paperTex;
              // 숫자 '31' 그리기
              const localU = (u - (calX0 + 0.015)) / (calX1 - calX0 - 0.030);
              const localV = (v - (calY0 + 0.068)) / 0.090;
              if (localU >= 0 && localU < 1 && localV >= 0 && localV < 1) {
                const gy = Math.floor(localV * 5);
                const gx = Math.floor(localU * 11);
                let hit = false;
                if (gx >= 0 && gx < 5 && DIGIT_3[gy][gx] === '1') hit = true;
                if (gx >= 6 && gx < 11 && DIGIT_1[gy][gx - 6] === '1') hit = true;
                if (hit) { r = 42; g = 34; b = 38; }
              }
              if (v > calY1 - 0.016) ao *= 0.72;
            }
          }

          // 펼친 일기장 / 새해 카드 종이 (중앙 앞쪽 원근 사다리꼴)
          const bookDepth = clamp01((v - 0.725) / 0.195);
          const bookHW = 0.158 + bookDepth * 0.052;
          if (v >= 0.725 && v <= 0.922 && Math.abs(u - 0.480) <= bookHW) {
            mat = 4; ao = 1.0;
            const spine = Math.abs(u - 0.480);
            if (v > 0.902) {
              // 가죽 표지 두께
              r = 66; g = 36; b = 32;
            } else if (spine < 0.008) {
              // 접힌 중앙 골
              r = 166; g = 152; b = 132;
            } else {
              const shade = 0.92 + 0.08 * clamp01(spine / 0.05);
              const pNoise = noise2(u * 80, v * 80) * 6;
              r = (238 - pNoise) * shade;
              g = (229 - pNoise) * shade;
              b = (208 - pNoise) * shade;
              // 손글씨 느낌의 잔잔한 줄
              const linePhase = ((v - 0.745) * 34) % 1;
              if (v > 0.748 && v < 0.875 && spine > 0.022 && spine < bookHW - 0.026) {
                if (linePhase > 0.35 && linePhase < 0.62) {
                  const ink = hash2(Math.floor(u * 140), Math.floor(v * 34));
                  if (ink > 0.28) {
                    r = 92; g = 86; b = 96;
                  }
                }
              }
              // 오른쪽 페이지 붉은 실링 포인트
              if (Math.hypot((u - 0.584) / 0.014, (v - 0.858) / 0.022) < 1.0) {
                r = 196; g = 60; b = 46;
              }
            }
          }

          // 만년필 (일기장 오른쪽 대각선 위)
          const penDist = Math.abs((v - 0.835) + (u - 0.648) * 0.85);
          if (u >= 0.598 && u <= 0.698 && v >= 0.770 && v <= 0.880 && penDist < 0.009) {
            mat = 5;
            if (u < 0.614) { r = 232; g = 196; b = 112; } // 금촉
            else { r = 28; g = 34; b = 58; } // 네이비 바디
          }

          // 따뜻한 도자기 찻잔 (달력과 일기장 사이)
          const cupU = 0.285;
          const cupTop = 0.688, cupBot = 0.788;
          const cupIn = Math.abs(u - cupU) <= 0.032 && v >= cupTop && v <= cupBot;
          const saucerIn = Math.hypot((u - cupU) / 0.050, (v - 0.790) / 0.016) <= 1.0;
          const handleIn = Math.hypot((u - (cupU - 0.038)) / 0.014, (v - 0.736) / 0.026) <= 1.0
            && Math.hypot((u - (cupU - 0.038)) / 0.007, (v - 0.736) / 0.014) > 1.0;
          if (saucerIn) { mat = 0; r = 212; g = 202; b = 186; }
          if (handleIn) { mat = 0; r = 224; g = 212; b = 194; }
          if (cupIn) {
            mat = 0;
            const cx = (u - cupU) / 0.032;
            const shade = 0.78 + 0.22 * (1 - cx * cx * 0.8) + (cx > 0.2 ? 0.14 : -0.06);
            nx = cx * 0.8; nz = 0.6;
            r = 228 * shade; g = 214 * shade; b = 196 * shade;
            // 찻잔 금테
            if (v < cupTop + 0.016) { r = 222; g = 184; b = 102; }
            if (Math.hypot((u - cupU) / 0.028, (v - (cupTop + 0.006)) / 0.012) <= 1.0 && v < cupTop + 0.014) {
              r = 128; g = 68; b = 36; // 따뜻한 홍차
            }
          }

          // 황동 촛대와 크림 양초 (우측 — 주광원)
          const candBase = Math.hypot((u - candleU) / 0.044, (v - 0.768) / 0.020) <= 1.0;
          const candStem = Math.abs(u - candleU) <= 0.009 && v >= 0.636 && v <= 0.768;
          const candDish = Math.hypot((u - candleU) / 0.028, (v - 0.636) / 0.014) <= 1.0;
          const waxBody = Math.abs(u - candleU) <= 0.017 && v >= 0.456 && v <= 0.636;
          const wick = Math.abs(u - candleU) <= 0.003 && v >= 0.438 && v < 0.458;
          if (candBase || candStem || candDish) {
            mat = 5;
            const bs = 0.72 + 0.28 * Math.sin(((u - candleU) / 0.04 + 0.5) * Math.PI);
            r = 204 * bs; g = 160 * bs; b = 78 * bs;
          }
          if (waxBody) {
            mat = 4;
            const wx = (u - candleU) / 0.017;
            const topGlow = Math.exp(-Math.pow((v - 0.485) / 0.055, 2));
            const ws = 0.80 + 0.20 * (1 - Math.abs(wx));
            r = (232 + 24 * topGlow) * ws;
            g = (212 + 12 * topGlow) * ws;
            b = (176 - 24 * topGlow) * ws;
            // 살짝 흐른 촛농
            if (Math.abs(u - (candleU - 0.010)) < 0.004 && v < 0.545) {
              r = 248; g = 236; b = 204;
            }
          }
          if (wick) { mat = 0; r = 42; g = 28; b = 22; }

          // 촛불 영역 마킹
          if (Math.hypot((u - candleU) / 0.016, (v - candleFlameV) / 0.038) <= 1.0) {
            mat = 3; r = 255; g = 210; b = 104;
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          normalXYZ[o] = nx; normalXYZ[o + 1] = ny; normalXYZ[o + 2] = nz;
          aoBuf[idx] = ao; matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([2, 3]), 132);

      // 프리베이크 촛불/달빛 계수
      const candleK = new Float32Array(N_PIX);
      const moonK = new Float32Array(N_PIX);
      const deskReflK = new Float32Array(N_PIX);

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          const o = idx * 3;
          const mat = matBuf[idx];
          if (mat === 2 || mat === 3) continue;

          const lx = candleU - u;
          const ly = candleFlameV - v;
          const d2 = (lx * lx) / 0.24 + (ly * ly) / 0.28;
          if (d2 < 3.8) {
            const nx = normalXYZ[o], ny = normalXYZ[o + 1], nz = normalXYZ[o + 2];
            const invL = 1 / Math.max(0.08, Math.hypot(lx, ly, 0.28));
            const ndl = Math.max(0.28, (nx * lx + ny * ly + nz * 0.28) * invL);
            candleK[idx] = Math.exp(-d2 * 1.25) * 0.95 * ndl;
          }
          // 창문 달빛(쿨 블루 림 라이트)
          const dm = Math.pow((u - 0.36) / 0.38, 2) + Math.pow((v - 0.45) / 0.44, 2);
          if (dm < 2.2) {
            moonK[idx] = Math.exp(-dm * 1.6) * (mat === 1 ? 0.34 : 0.18);
          }
          if (mat === 1) {
            deskReflK[idx] = Math.exp(-Math.pow((u - candleU) / 0.16, 2)) * clamp01(1 - Math.abs(v - 0.78) * 3.0);
          }
        }
      }

      // 창밖 별 & 눈송이
      const stars = [];
      for (let i = 0; i < 64; i++) {
        stars.push({
          x: Math.floor((winX0 + 0.015 + rand() * (winX1 - winX0 - 0.03)) * (W - 1)),
          y: Math.floor((winY0 + 0.015 + rand() * 0.34) * (H - 1)),
          phase: rand() * Math.PI * 2,
          spd: 1.5 + rand() * 2.5,
          warm: rand() > 0.65,
        });
      }

      const snow = [];
      for (let i = 0; i < 58; i++) {
        const near = i < 24;
        snow.push({
          u: winX0 + rand() * (winX1 - winX0),
          v: winY0 + rand() * (winY1 - winY0),
          spd: near ? 0.055 + rand() * 0.042 : 0.022 + rand() * 0.024,
          phase: rand() * Math.PI * 2,
          bright: near ? 1.0 : 0.6,
        });
      }

      data = { albedoRGB, aoBuf, matBuf, edgeGlyph, candleK, moonK, deskReflK, stars, snow, candleU, candleFlameV };
    }

    return {
      id: 'desk',
      title: '한 해를 정리하는 밤',
      subtitle: 'Adieu 2026 · Dec 31',
      defaultMessage: '올 한 해도 정말 수고 많았습니다.\n지나온 날들의 온기를 잘 담아, 다가오는 새해를 따뜻하게 맞이하세요.',
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        const sx = Math.max(0.20, Math.min(0.76, u));
        const sy = Math.max(0.11, Math.min(0.32, v));
        spawnShootingStar(tTotal, sx, sy, 0.28, 0.13);
        shimmerBoost = 1.0;
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;
        const flick = 0.88 + 0.07 * Math.sin(tTotal * 7.8) + 0.05 * Math.sin(tTotal * 13.4);
        const amb = 0.42 + 0.14 * flick;
        shimmerBoost = Math.max(0, shimmerBoost - 0.025);

        // 가끔 자동으로 창밖 별똥별 지나감
        if (tTotal - lastAutoStar > 11.5) {
          lastAutoStar = tTotal;
          spawnShootingStar(tTotal, 0.28 + (Math.sin(tTotal * 1.7) * 0.5 + 0.5) * 0.26, 0.13, 0.26, 0.12);
        }

        for (let i = 0; i < N_PIX; i++) {
          const o = i * 3;
          const mat = d.matBuf[i];
          let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
          if (mat === 2) {
            frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
            continue;
          }
          if (mat === 3) {
            frameRGB[o] = 260 * flick; frameRGB[o + 1] = 212 * flick; frameRGB[o + 2] = 96 * flick;
            continue;
          }
          const k = amb * d.aoBuf[i];
          r *= k; g *= k; b *= k;

          const ck = d.candleK[i] * flick;
          if (ck > 0) {
            r += ck * 198;
            g += ck * 124;
            b += ck * 48;
          }
          const mk = d.moonK[i];
          if (mk > 0) {
            r += mk * 62;
            g += mk * 92;
            b += mk * 158;
          }
          const dr = d.deskReflK[i] * flick;
          if (dr > 0) {
            r += dr * 92; g += dr * 54; b += dr * 18;
          }
          frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
        }

        // 창밖 반짝이는 별들
        for (let i = 0; i < d.stars.length; i++) {
          const s = d.stars[i];
          const idx = s.y * W + s.x;
          if (d.matBuf[idx] !== 2) continue;
          const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(tTotal * s.spd + s.phase)) + shimmerBoost * 0.45;
          const o = idx * 3;
          if (s.warm) {
            frameRGB[o] += 230 * tw; frameRGB[o + 1] += 205 * tw; frameRGB[o + 2] += 145 * tw;
          } else {
            frameRGB[o] += 195 * tw; frameRGB[o + 1] += 218 * tw; frameRGB[o + 2] += 255 * tw;
          }
        }

        // 별똥별 렌더링
        for (let k = shootingStars.length - 1; k >= 0; k--) {
          const ss = shootingStars[k];
          const p = (tTotal - ss.t0) / ss.dur;
          if (p < 0 || p > 1) {
            if (p > 1) shootingStars.splice(k, 1);
            continue;
          }
          const headU = ss.u0 + ss.vx * p;
          const headV = ss.v0 + ss.vy * p;
          const alpha = Math.sin(p * Math.PI);
          for (let t = 0; t < 18; t++) {
            const tf = t / 18;
            const tu = headU - ss.vx * tf * 0.34;
            const tv = headV - ss.vy * tf * 0.34;
            const px = Math.floor(tu * (W - 1));
            const py = Math.floor(tv * (H - 1));
            if (px >= 0 && px < W && py >= 0 && py < H && d.matBuf[py * W + px] === 2) {
              const fade = (1 - tf) * alpha;
              const o = (py * W + px) * 3;
              frameRGB[o] += 290 * fade;
              frameRGB[o + 1] += 265 * fade;
              frameRGB[o + 2] += 210 * fade;
            }
          }
          const hx = Math.round(headU * (W - 1));
          const hy = Math.round(headV * (H - 1));
          if (hx >= 0 && hx < W && hy >= 0 && hy < H && d.matBuf[hy * W + hx] === 2) {
            addGlow(frameRGB, hx, hy, 260 * alpha, 240 * alpha, 190 * alpha, 3, 1.3);
          }
        }

        // 창밖 잔잔한 눈
        for (let i = 0; i < d.snow.length; i++) {
          const s = d.snow[i];
          const spanV = 0.530;
          const cv = 0.085 + ((s.v - 0.085 + s.spd * tTotal) % spanV);
          const cu = s.u + 0.008 * Math.sin(tTotal * 1.6 + s.phase);
          const sx = Math.floor(cu * (W - 1));
          const sy = Math.floor(cv * (H - 1));
          if (sx >= 0 && sx < W && sy >= 0 && sy < H && d.matBuf[sy * W + sx] === 2) {
            const o = (sy * W + sx) * 3;
            frameRGB[o] = Math.max(frameRGB[o], 225 * s.bright);
            frameRGB[o + 1] = Math.max(frameRGB[o + 1], 238 * s.bright);
            frameRGB[o + 2] = Math.max(frameRGB[o + 2], 260 * s.bright);
          }
        }

        // 찻잔 위 피어오르는 부드러운 김
        for (let k = 0; k < 6; k++) {
          const prog = (tTotal * 0.42 + k / 6) % 1.0;
          const su = 0.285 + 0.008 * Math.sin(tTotal * 2.4 + k * 1.6 + prog * 5.2);
          const sv = 0.680 - prog * 0.095;
          const px = Math.round(su * (W - 1));
          const py = Math.round(sv * (H - 1));
          if (px >= 0 && px < W && py >= 0 && py < H) {
            const fade = Math.sin(prog * Math.PI) * 76;
            const o = (py * W + px) * 3;
            frameRGB[o] += fade;
            frameRGB[o + 1] += fade * 0.98;
            frameRGB[o + 2] += fade * 1.06;
          }
        }

        // 촛불 광채(코어 & 따뜻한 후광)
        const cx = Math.round(d.candleU * (W - 1)) + Math.round(Math.sin(tTotal * 9.2) * 0.35);
        const cy = Math.round(d.candleFlameV * (H - 1));
        addGlow(frameRGB, cx, cy, 290 * flick, 205 * flick, 92 * flick, 8, 1.35);
        addGlow(frameRGB, cx, cy - 1, 255 * flick, 240 * flick, 165 * flick, 3, 1.0);
      },
    };
  }

  // =========================================================================
  // SCENE 1: 자정의 프라하 (Nový rok · Prague)
  //  - 블타바강 위 카를교(석조 아치 & 고딕 교탑) + 좌상단 프라하성과 성 비투스 대성당
  //  - 밤하늘에 피어오르는 컬러 아스키 불꽃놀이와 강물 위 실시간 빛 반사
  //  - 탭 인터랙션: 클릭한 밤하늘 위치에서 즉시 맞춤 불꽃놀이 폭발
  // =========================================================================
  function createPragueScene() {
    let data = null;
    const rockets = [];
    const sparks = [];
    let nextLaunchT = 0.6;
    let colorCycle = 0;

    const FW_PALETTES = [
      [[255, 224, 128], [255, 174, 82]],   // 샴페인 골드
      [[255, 102, 88],  [255, 210, 120]],  // 버밀리온 & 골드
      [[112, 198, 255], [228, 244, 255]],  // 사파이어 & 펄
      [[98, 238, 178],  [255, 224, 132]],  // 에메랄드 & 골드
      [[255, 170, 210], [255, 236, 170]],  // 로즈 샴페인
    ];

    function explodeAt(u, v, tTotal, paletteIdx) {
      const pal = FW_PALETTES[paletteIdx % FW_PALETTES.length];
      const count = 48;
      const aspectY = (W * 6) / (H * 9); // 화면 비율에 맞는 원형 폭죽 보정
      for (let i = 0; i < count; i++) {
        const ring = i < 32 ? 1.0 : 0.56;
        const ang = (i / (i < 32 ? 32 : 16)) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
        const spd = (0.145 + Math.random() * 0.068) * ring;
        sparks.push({
          u0: u,
          v0: v,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd * aspectY * 0.68,
          t0: tTotal,
          dur: 1.75 + Math.random() * 0.65,
          col: i % 3 === 0 ? pal[1] : pal[0],
        });
      }
      // 폭발 섬광
      sparks.push({
        u0: u, v0: v, vx: 0, vy: 0, t0: tTotal, dur: 0.55,
        col: [255, 248, 220], isFlash: true,
      });
      if (sparks.length > 320) {
        sparks.splice(0, sparks.length - 320);
      }
    }

    function launchRocket(targetU, targetV, tTotal) {
      rockets.push({
        u0: targetU + (Math.random() - 0.5) * 0.05,
        v0: 0.61,
        u1: targetU,
        v1: targetV,
        t0: tTotal,
        dur: 0.72 + Math.random() * 0.25,
        pal: colorCycle++,
      });
    }

    function buildAndBake() {
      const rand = makeRng(20270101);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=solid, 1=water, 2=sky, 3=warmGlow
      const aoBuf = new Float32Array(N_PIX);
      aoBuf.fill(1.0);

      const riverY = 0.665;
      const bridgeTop = 0.592;
      const bridgeBot = 0.678;

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          // 자정 프라하 밤하늘 (딥 미드나잇 블루 → 옅은 바이올렛/남색 지평선)
          const st = clamp01(v / riverY);
          r = 7 + 20 * st * st;
          g = 11 + 22 * st;
          b = 28 + 56 * st;

          // 원경 페트린 언덕 & 프라하성 언덕 실루엣 (성 궁전 하단과 빈틈 없이 연결)
          const hillTop =
            0.448 +
            0.022 * Math.sin(u * 5.8 - 0.9) +
            0.105 * Math.pow(Math.max(0, u - 0.45), 1.35) +
            0.012 * Math.sin(u * 23);
          const hillH = v < riverY && v >= hillTop;
          if (hillH) {
            mat = 0;
            r = 22; g = 27; b = 44;
          }

          // 프라하성 궁전 (좌측~중앙 언덕 위, 따뜻하게 조명된 바로크 외벽 — 언덕과 밀착)
          if (u >= 0.14 && u <= 0.49 && v >= 0.392 && v <= 0.502) {
            mat = 0;
            const winC = Math.abs(Math.sin((u - 0.14) * 230)) < 0.36;
            const winR = Math.abs(Math.sin((v - 0.40) * 145)) < 0.34;
            if (v < 0.408) { r = 98; g = 58; b = 52; } // 테라코타 지붕
            else {
              r = 148; g = 116; b = 78;
              if (winC && winR && v > 0.415 && v < 0.478) {
                mat = 3; r = 250; g = 212; b = 128;
              }
            }
          }

          // 성 비투스 대성당(St. Vitus) 고딕 첨탑들 (u=0.255..0.370)
          const inNave = u >= 0.245 && u <= 0.382 && v >= 0.335 && v <= 0.415;
          if (inNave) {
            mat = 0; r = 138; g = 112; b = 82;
            const rib = Math.abs(Math.sin(u * 260)) < 0.18;
            if (rib) { r *= 0.72; g *= 0.72; b *= 0.75; }
          }
          const spires = [
            [0.268, 0.232, 0.345, 0.014],
            [0.296, 0.238, 0.345, 0.013],
            [0.336, 0.188, 0.345, 0.020], // 메인 시계탑/남탑
            [0.364, 0.268, 0.345, 0.011],
          ];
          for (const [sx, sTop, sBot, sw] of spires) {
            if (v >= sTop && v <= sBot) {
              const pr = (v - sTop) / (sBot - sTop);
              if (Math.abs(u - sx) <= pr * sw) {
                mat = 0;
                const lit = (u - sx) < 0 ? 1.15 : 0.78;
                r = (v < sTop + 0.022 ? 242 : 146) * lit;
                g = (v < sTop + 0.022 ? 204 : 118) * lit;
                b = (v < sTop + 0.022 ? 112 : 84) * lit;
              }
            }
          }

          // 우측 구시가지(Malá Strana / Old Town) 테라코타 지붕과 황금빛 창문 스카이라인
          if (u >= 0.52 && u <= 0.99 && v >= 0.48 && v < riverY) {
            const bIdx = Math.floor((u - 0.52) / 0.052);
            const bLoc = ((u - 0.52) % 0.052) / 0.052;
            const rTop = 0.505 + ((bIdx * 17) % 5) * 0.012;
            const gable = rTop - 0.018 * Math.sin(bLoc * Math.PI);
            if (v >= gable) {
              mat = 0;
              if (v < rTop + 0.022) {
                r = 112; g = 52; b = 46; // 프라하 붉은 지붕
              } else {
                const pal = [[74, 62, 68], [86, 68, 60], [68, 58, 70]][bIdx % 3];
                r = pal[0]; g = pal[1]; b = pal[2];
                const wc = (bLoc * 3) % 1;
                const wr = ((v - rTop) * 26) % 1;
                if (v > rTop + 0.035 && wc > 0.28 && wc < 0.72 && wr > 0.25 && wr < 0.74) {
                  if ((bIdx * 5 + Math.floor(bLoc * 3) + Math.floor(v * 28)) % 3 !== 0) {
                    mat = 3; r = 248; g = 200; b = 108;
                  }
                }
              }
            }
          }

          // 좌측 강변 주택 실루엣
          if (u >= 0.0 && u <= 0.17 && v >= 0.495 && v < riverY) {
            const bIdx = Math.floor(u / 0.042);
            const rTop = 0.515 + ((bIdx * 13) % 3) * 0.016;
            if (v >= rTop) {
              mat = 0;
              if (v < rTop + 0.020) { r = 102; g = 48; b = 46; }
              else {
                r = 68; g = 58; b = 64;
                const wl = hash2(Math.floor(u * 90), Math.floor(v * 35));
                if (wl > 0.86 && v > rTop + 0.03) { mat = 3; r = 242; g = 194; b = 106; }
              }
            }
          }

          // 카를교 (Charles Bridge) — 석조 아치 & 좌우 고딕 교탑
          if (v >= bridgeTop && v <= bridgeBot) {
            const archCount = 8;
            const au = (u * archCount) % 1;
            const archDist = Math.hypot((au - 0.5) / 0.36, (v - bridgeBot) / 0.056);
            const inArchHole = v > bridgeTop + 0.028 && archDist < 1.0 && u > 0.04 && u < 0.96;
            if (!inArchHole) {
              mat = 0;
              const stoneN = noise2(u * 120, v * 90);
              const parapet = v < bridgeTop + 0.016;
              r = (parapet ? 66 : 44) + 14 * stoneN;
              g = (parapet ? 58 : 38) + 10 * stoneN;
              b = (parapet ? 68 : 48) + 12 * stoneN;
            }
          }
          // 카를교 좌측 말라스트라나 교탑 & 우측 구시가지 교탑
          for (const [tx, tw, tTop] of [[0.145, 0.022, 0.435], [0.805, 0.026, 0.405]]) {
            if (Math.abs(u - tx) <= tw && v >= tTop + 0.065 && v <= bridgeBot) {
              mat = 0; r = 52; g = 46; b = 56;
              if (v >= tTop + 0.095 && v <= tTop + 0.125 && Math.abs(u - tx) < 0.007) {
                mat = 3; r = 244; g = 196; b = 108;
              }
            }
            if (v >= tTop && v < tTop + 0.068 && Math.abs(u - tx) <= ((v - tTop) / 0.068) * (tw + 0.006)) {
              mat = 0; r = 28; g = 34; b = 52;
            }
          }

          // 블타바강 (Vltava River) — 반사 전용 머티리얼
          if (v >= riverY) {
            mat = 1;
            const d = clamp01((v - riverY) / (1 - riverY));
            r = 8 + 10 * (1 - d);
            g = 14 + 16 * (1 - d);
            b = 34 + 30 * (1 - d);
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2, 3]), 138);

      // 밤하늘 별 좌표
      const stars = [];
      for (let i = 0; i < 62; i++) {
        const sx = Math.floor(rand() * W);
        const sy = Math.floor(rand() * Math.floor(H * 0.44));
        if (matBuf[sy * W + sx] === 2) {
          stars.push({ x: sx, y: sy, phase: rand() * Math.PI * 2, spd: 1.4 + rand() * 2.4 });
        }
      }

      // 카를교 가로등 위치
      const lamps = [];
      for (let i = 0; i < 9; i++) {
        lamps.push(0.08 + i * 0.105);
      }

      data = { albedoRGB, aoBuf, matBuf, edgeGlyph, stars, lamps, riverY };
    }

    return {
      id: 'prague',
      title: '자정의 프라하',
      subtitle: 'Nový rok · Prague',
      defaultMessage: '블타바강 위로 새해의 첫 불꽃이 피어오릅니다.\n새해에는 웃음과 행운이 오래도록 머물기를 바랍니다. Šťastný nový rok!',
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        const tu = Math.max(0.08, Math.min(0.92, u));
        const tv = Math.max(0.08, Math.min(0.46, v));
        explodeAt(tu, tv, tTotal, colorCycle++);
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;

        // 자동 불꽃 발사 (처음 진입할 때 바로 피어오르는 불꽃 2개 포함)
        if (sparks.length === 0 && rockets.length === 0 && nextLaunchT < tTotal) {
          explodeAt(0.62, 0.20, tTotal - 0.32, colorCycle++);
          explodeAt(0.20, 0.22, tTotal - 0.14, colorCycle++);
          nextLaunchT = tTotal + 1.15;
        } else if (tTotal >= nextLaunchT) {
          const tu = 0.14 + Math.random() * 0.72;
          const tv = 0.11 + Math.random() * 0.24;
          launchRocket(tu, tv, tTotal);
          if (Math.random() > 0.45) {
            launchRocket(0.14 + Math.random() * 0.72, 0.10 + Math.random() * 0.22, tTotal + 0.18);
          }
          nextLaunchT = tTotal + 1.35 + Math.random() * 1.05;
        }

        // 베이스 복사 + 강물 가로 잔물결 베이스 (대각선 줄무늬 제거)
        for (let y = 0; y < H; y++) {
          const v = y / (H - 1);
          const rowWave = 0.62 + 0.38 * Math.sin(y * 1.85 + tTotal * 3.2);
          for (let x = 0; x < W; x++) {
            const idx = y * W + x;
            const o = idx * 3;
            const mat = d.matBuf[idx];
            let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
            if (mat === 1) {
              const depth = clamp01((v - d.riverY) / (1 - d.riverY));
              const castleRef = Math.exp(-Math.pow((x / (W - 1) - 0.31) / 0.16, 2)) * (1 - depth * 0.68);
              const bridgeRef = Math.exp(-Math.pow((x / (W - 1) - 0.68) / 0.22, 2)) * (1 - depth * 0.72);
              const rip = rowWave * (0.72 + 0.28 * Math.sin(x * 0.28 - tTotal * 1.4 + y * 0.15));
              r += (castleRef * 92 + bridgeRef * 54) * rip;
              g += (castleRef * 68 + bridgeRef * 40) * rip;
              b += (castleRef * 34 + bridgeRef * 26) * rip;
            }
            frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
          }
        }

        // 밤하늘 별 반짝임
        for (let i = 0; i < d.stars.length; i++) {
          const s = d.stars[i];
          const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tTotal * s.spd + s.phase));
          const o = (s.y * W + s.x) * 3;
          frameRGB[o] += 210 * tw;
          frameRGB[o + 1] += 222 * tw;
          frameRGB[o + 2] += 250 * tw;
        }

        // 프라하성 은은한 야간 조명 후광
        const castlePulse = 0.85 + 0.15 * Math.sin(tTotal * 1.4);
        addGlow(frameRGB, Math.round(W * 0.33), Math.round(H * 0.40), 165 * castlePulse, 128 * castlePulse, 66 * castlePulse, 11, 0.45);

        // 카를교 가로등 & 강물 수직 반사
        for (let i = 0; i < d.lamps.length; i++) {
          const lu = d.lamps[i];
          const lx = Math.round(lu * (W - 1));
          const ly = Math.round(0.582 * (H - 1));
          const flick = 0.88 + 0.12 * Math.sin(tTotal * 3.8 + i * 1.7);
          addGlow(frameRGB, lx, ly, 250 * flick, 198 * flick, 96 * flick, 3, 0.85);
          // 강물에 길게 내려앉는 불빛
          for (let ry = Math.ceil(d.riverY * (H - 1)); ry < H; ry++) {
            const p = (ry / (H - 1) - d.riverY) / (1 - d.riverY);
            const sx = lx + Math.round(Math.sin(ry * 0.9 + tTotal * 4.2 + i) * (0.8 + p * 1.4));
            if (sx >= 0 && sx < W) {
              const fade = Math.exp(-p * 2.8) * (0.65 + 0.35 * Math.sin(ry * 1.9 + tTotal * 5.2)) * 0.85;
              const o = (ry * W + sx) * 3;
              frameRGB[o] += 210 * fade;
              frameRGB[o + 1] += 155 * fade;
              frameRGB[o + 2] += 70 * fade;
            }
          }
        }

        // 로켓 상승 궤적
        for (let i = rockets.length - 1; i >= 0; i--) {
          const rk = rockets[i];
          const p = (tTotal - rk.t0) / rk.dur;
          if (p >= 1) {
            explodeAt(rk.u1, rk.v1, tTotal, rk.pal);
            rockets.splice(i, 1);
            continue;
          }
          if (p < 0) continue;
          const ease = 1 - Math.pow(1 - p, 2);
          const cu = rk.u0 + (rk.u1 - rk.u0) * ease;
          const cv = rk.v0 + (rk.v1 - rk.v0) * ease;
          const rx = Math.round(cu * (W - 1));
          const ry = Math.round(cv * (H - 1));
          addGlow(frameRGB, rx, ry, 255, 224, 150, 2, 1.0);
          for (let t = 1; t < 7; t++) {
            const tp = Math.max(0, ease - t * 0.032);
            const tx = Math.round((rk.u0 + (rk.u1 - rk.u0) * tp) * (W - 1));
            const ty = Math.round((rk.v0 + (rk.v1 - rk.v0) * tp) * (H - 1));
            if (tx >= 0 && tx < W && ty >= 0 && ty < H && d.matBuf[ty * W + tx] === 2) {
              const fade = (1 - t / 7) * 145;
              const o = (ty * W + tx) * 3;
              frameRGB[o] += fade; frameRGB[o + 1] += fade * 0.85; frameRGB[o + 2] += fade * 0.52;
            }
          }
        }

        // 불꽃 스파크 & 강물 반사
        for (let i = sparks.length - 1; i >= 0; i--) {
          const sp = sparks[i];
          const dt = tTotal - sp.t0;
          if (dt > sp.dur) {
            sparks.splice(i, 1);
            continue;
          }
          if (dt < 0) continue;
          const p = dt / sp.dur;
          const fade = Math.pow(1 - p, 1.35);

          if (sp.isFlash) {
            const fx = Math.round(sp.u0 * (W - 1));
            const fy = Math.round(sp.v0 * (H - 1));
            addGlow(frameRGB, fx, fy, sp.col[0] * fade * 1.15, sp.col[1] * fade * 1.15, sp.col[2] * fade * 1.15, 7, 1.2);
            continue;
          }

          const drag = 1 - Math.exp(-dt * 2.1);
          const su = sp.u0 + sp.vx * drag * 0.92;
          const sv = sp.v0 + sp.vy * drag * 0.92 + 0.072 * dt * dt;
          const sx = Math.round(su * (W - 1));
          const sy = Math.round(sv * (H - 1));
          if (sx >= 0 && sx < W && sy >= 0 && sy < Math.floor(d.riverY * (H - 1))) {
            addGlow(frameRGB, sx, sy, sp.col[0] * fade * 1.2, sp.col[1] * fade * 1.2, sp.col[2] * fade * 1.2, 2, 0.9);
            // 짧은 꼬리 잔상
            const prevDt = Math.max(0, dt - 0.08);
            const pDrag = 1 - Math.exp(-prevDt * 2.1);
            const pu = sp.u0 + sp.vx * pDrag * 0.92;
            const pv = sp.v0 + sp.vy * pDrag * 0.92 + 0.072 * prevDt * prevDt;
            const px = Math.round(pu * (W - 1));
            const py = Math.round(pv * (H - 1));
            if (px >= 0 && px < W && py >= 0 && py < H) {
              const o = (py * W + px) * 3;
              frameRGB[o] += sp.col[0] * fade * 0.65;
              frameRGB[o + 1] += sp.col[1] * fade * 0.65;
              frameRGB[o + 2] += sp.col[2] * fade * 0.65;
            }
          }
          // 강물 위 불꽃 색 반사 (희미하게 흔들리는 빛)
          if (i % 3 === 0 && sx >= 0 && sx < W) {
            const refY = Math.round((d.riverY + (d.riverY - sv) * 0.48) * (H - 1));
            if (refY >= Math.ceil(d.riverY * (H - 1)) && refY < H) {
              const wob = Math.round(Math.sin(tTotal * 7 + i) * 1.2);
              const rx = Math.max(0, Math.min(W - 1, sx + wob));
              const o = (refY * W + rx) * 3;
              const rf = fade * 0.58;
              frameRGB[o] += sp.col[0] * rf;
              frameRGB[o + 1] += sp.col[1] * rf;
              frameRGB[o + 2] += sp.col[2] * rf;
            }
          }
        }
      },
    };
  }

  // =========================================================================
  // SCENE 2: 새해 첫 아침 (First Sunrise · Jan 1)
  //  - 깊은 인디고 새벽하늘 → 버밀리온/앰버/샴페인 골드 일출 그라데이션
  //  - 눈 덮인 원경 능선, 잔잔한 겨울 바다와 황금빛 윤슬(햇빛 반사 길)
  //  - 천천히 떠가는 새벽 구름과 탭 시 날아오르는 새 떼 + 빛 파동
  // =========================================================================
  function createSunriseScene() {
    let data = null;
    let pulseT0 = -10;
    const flocks = [];

    function spawnFlock(tTotal, startU, startV) {
      for (let i = 0; i < 5; i++) {
        flocks.push({
          u0: startU - i * 0.022,
          v0: startV + Math.sin(i * 1.3) * 0.025,
          spd: 0.065 + Math.random() * 0.025,
          t0: tTotal,
          dur: 9.0,
          phase: i * 1.1,
        });
      }
      if (flocks.length > 20) flocks.splice(0, flocks.length - 20);
    }

    function buildAndBake() {
      const rand = makeRng(20270102);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=ridge, 1=water, 2=sky
      const aoBuf = new Float32Array(N_PIX);
      aoBuf.fill(1.0);

      const horizonY = 0.620;

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          if (v < horizonY) {
            // 새벽 하늘 수직 그라데이션 (인디고 → 플럼/버밀리온 → 골드)
            const t = clamp01(v / horizonY);
            if (t < 0.48) {
              const p = t / 0.48;
              r = 14 + p * 68;
              g = 24 + p * 26;
              b = 58 + p * 36;
            } else if (t < 0.80) {
              const p = (t - 0.48) / 0.32;
              r = 82 + p * 124;
              g = 50 + p * 62;
              b = 94 - p * 28;
            } else {
              const p = (t - 0.80) / 0.20;
              r = 206 + p * 46;
              g = 112 + p * 84;
              b = 66 + p * 36;
            }

            // 좌/우 눈 덮인 설산 실루엣 (해가 뜨는 중앙은 탁 트인 수평선)
            const leftPeak =
              0.15 * Math.exp(-Math.pow((u - 0.08) / 0.14, 2)) +
              0.08 * Math.exp(-Math.pow((u - 0.25) / 0.10, 2));
            const rightPeak =
              0.16 * Math.exp(-Math.pow((u - 0.92) / 0.15, 2)) +
              0.09 * Math.exp(-Math.pow((u - 0.74) / 0.11, 2));
            const ridgeFar =
              horizonY - leftPeak - rightPeak - 0.012 * Math.sin(u * 21 + 0.5);
            const ridgeNear =
              horizonY -
              0.11 * Math.exp(-Math.pow((u - 0.03) / 0.11, 2)) -
              0.12 * Math.exp(-Math.pow((u - 0.97) / 0.12, 2)) -
              0.008 * Math.cos(u * 31);
            if (v >= ridgeFar && (leftPeak > 0.015 || rightPeak > 0.015)) {
              mat = 0;
              const edgeGlow = Math.exp(-Math.abs(u - 0.5) * 3.8);
              const snow = (v - ridgeFar) < 0.024;
              r = (snow ? 190 : 48) + edgeGlow * 72;
              g = (snow ? 152 : 38) + edgeGlow * 36;
              b = (snow ? 154 : 66) + edgeGlow * 14;
            }
            if (v >= ridgeNear && (u < 0.24 || u > 0.76)) {
              mat = 0;
              r = 26; g = 28; b = 46;
            }
          } else {
            // 잔잔한 새해 첫 겨울 바다
            mat = 1;
            const d = clamp01((v - horizonY) / (1 - horizonY));
            r = 164 - d * 128;
            g = 96 - d * 68;
            b = 76 - d * 24;
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2]), 145);

      const stars = [];
      for (let i = 0; i < 28; i++) {
        stars.push({
          x: Math.floor(rand() * W),
          y: Math.floor(rand() * Math.floor(H * 0.26)),
          phase: rand() * Math.PI * 2,
        });
      }

      const motes = [];
      for (let i = 0; i < 26; i++) {
        motes.push({
          u: 0.2 + rand() * 0.6,
          v: 0.2 + rand() * 0.7,
          spd: 0.015 + rand() * 0.022,
          phase: rand() * Math.PI * 2,
        });
      }

      data = { albedoRGB, aoBuf, matBuf, edgeGlyph, stars, motes, horizonY };
    }

    return {
      id: 'sunrise',
      title: '새해 첫 아침',
      subtitle: 'First Sunrise · Jan 1',
      defaultMessage: '새해 첫 해가 잔잔하게 떠오릅니다.\n올해는 마음이 바라는 곳마다 밝은 빛이 닿기를 응원합니다.',
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        pulseT0 = tTotal;
        spawnFlock(tTotal, Math.max(0.05, Math.min(0.65, u - 0.08)), Math.max(0.14, Math.min(0.45, v)));
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;

        // 해가 아주 천천히 숨 쉬듯 떠오른 위치 유지
        const rise = 0.5 + 0.5 * Math.sin(tTotal * 0.14 - 0.8);
        const sunU = 0.50;
        const sunV = d.horizonY - 0.068 - rise * 0.042;
        const pulseAge = tTotal - pulseT0;
        const pulseBoost = pulseAge >= 0 && pulseAge < 2.2 ? Math.exp(-pulseAge * 1.4) * 0.65 : 0;

        for (let y = 0; y < H; y++) {
          const v = y / (H - 1);
          for (let x = 0; x < W; x++) {
            const u = x / (W - 1);
            const idx = y * W + x;
            const o = idx * 3;
            const mat = d.matBuf[idx];
            let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];

            if (mat === 2) {
              // 태양 주변 따뜻한 수평선 대기 산란 + 새벽 구름
              const sd = Math.hypot((u - sunU) / 0.28, (v - sunV) / 0.22);
              const halo = Math.exp(-sd * 1.9) * (0.65 + pulseBoost * 0.55);
              r += halo * 115;
              g += halo * 72;
              b += halo * 22;

              if (v > 0.24 && v < d.horizonY - 0.02) {
                const cN = noise2(u * 6.5 - tTotal * 0.032, v * 16.0);
                if (cN > 0.58) {
                  const cw = (cN - 0.58) * 1.75;
                  const nearSun = Math.exp(-Math.pow((u - sunU) / 0.34, 2));
                  r += cw * (60 + nearSun * 120);
                  g += cw * (28 + nearSun * 72);
                  b += cw * (32 + nearSun * 22);
                }
              }
            } else if (mat === 1) {
              // 황금빛 윤슬(바다 위 일출 반사 길)
              const dp = clamp01((v - d.horizonY) / (1 - d.horizonY));
              const pathW = 0.038 + dp * 0.145;
              const wob = Math.sin(y * 1.9 - tTotal * 2.8) * 0.014;
              const inPath = Math.exp(-Math.pow((u - sunU + wob) / pathW, 2));
              const shimmer = 0.62 + 0.38 * Math.sin(y * 2.6 + tTotal * 4.2 + x * 0.14);
              const k = inPath * shimmer * (0.95 - dp * 0.32 + pulseBoost * 0.5);
              r += k * 215;
              g += k * 148;
              b += k * 58;
            }
            frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
          }
        }

        // 상단 하늘에 희미하게 남은 새벽별
        for (let i = 0; i < d.stars.length; i++) {
          const s = d.stars[i];
          const tw = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(tTotal * 1.8 + s.phase));
          const o = (s.y * W + s.x) * 3;
          frameRGB[o] += 190 * tw;
          frameRGB[o + 1] += 200 * tw;
          frameRGB[o + 2] += 232 * tw;
        }

        // 태양 원반 (수평선 위)
        const sunR = 0.056;
        const aspect = 0.55;
        for (let y = 0; y < Math.floor(d.horizonY * H); y++) {
          const v = y / (H - 1);
          for (let x = 0; x < W; x++) {
            const u = x / (W - 1);
            const dist = Math.hypot((u - sunU) / sunR, (v - sunV) / (sunR / aspect));
            if (dist <= 1.0) {
              const o = (y * W + x) * 3;
              const core = 1 - dist * 0.32;
              frameRGB[o] = 285 * core;
              frameRGB[o + 1] = (232 - dist * 46) * core;
              frameRGB[o + 2] = (148 - dist * 68) * core;
            }
          }
        }

        // 탭 시 퍼지는 황금빛 여명 링
        if (pulseAge >= 0 && pulseAge < 2.2) {
          const rad = 0.06 + pulseAge * 0.22;
          const alpha = Math.pow(1 - pulseAge / 2.2, 1.5) * 140;
          const sx = Math.round(sunU * (W - 1));
          const sy = Math.round(sunV * (H - 1));
          for (let a = 0; a < 48; a++) {
            const ang = (a / 48) * Math.PI * 2;
            const px = sx + Math.round(Math.cos(ang) * rad * W);
            const py = sy + Math.round(Math.sin(ang) * rad * H * 0.65);
            if (px >= 0 && px < W && py >= 0 && py < Math.floor(d.horizonY * H)) {
              const o = (py * W + px) * 3;
              frameRGB[o] += alpha;
              frameRGB[o + 1] += alpha * 0.82;
              frameRGB[o + 2] += alpha * 0.42;
            }
          }
        }

        // 중앙 태양 글로우
        addGlow(frameRGB, Math.round(sunU * (W - 1)), Math.round(sunV * (H - 1)), 255, 200, 112, 10, 0.9);

        // 하늘을 가로지르는 작은 새 떼
        for (let i = flocks.length - 1; i >= 0; i--) {
          const fl = flocks[i];
          const dt = tTotal - fl.t0;
          if (dt > fl.dur) { flocks.splice(i, 1); continue; }
          const bu = fl.u0 + fl.spd * dt;
          const bv = fl.v0 - 0.008 * dt + Math.sin(dt * 1.8 + fl.phase) * 0.012;
          const flap = Math.sin(dt * 9.0 + fl.phase) > 0 ? -1 : 0;
          const bx = Math.round(bu * (W - 1));
          const by = Math.round(bv * (H - 1));
          const pts = [[0, 0], [-1, flap], [1, flap]];
          for (const [dx, dy] of pts) {
            const px = bx + dx, py = by + dy;
            if (px >= 0 && px < W && py >= 0 && py < Math.floor(d.horizonY * H)) {
              const o = (py * W + px) * 3;
              frameRGB[o] = 28; frameRGB[o + 1] = 24; frameRGB[o + 2] = 42;
            }
          }
        }

        // 공기 중 천천히 떠오르는 황금빛 입자
        for (let i = 0; i < d.motes.length; i++) {
          const m = d.motes[i];
          const mv = 0.88 - ((m.v + m.spd * tTotal) % 0.72);
          const mu = m.u + 0.012 * Math.sin(tTotal * 1.2 + m.phase);
          const px = Math.floor(mu * (W - 1));
          const py = Math.floor(mv * (H - 1));
          if (px >= 0 && px < W && py >= 0 && py < H) {
            const fade = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tTotal * 2.5 + m.phase));
            const o = (py * W + px) * 3;
            frameRGB[o] += 180 * fade;
            frameRGB[o + 1] += 148 * fade;
            frameRGB[o + 2] += 88 * fade;
          }
        }
      },
    };
  }

  function createScenes() {
    return [
      createDeskScene(),
      createPragueScene(),
      createSunriseScene(),
    ];
  }

  window.NovyRokScenes = {
    W,
    H,
    N_PIX,
    EDGE_SLASH,
    EDGE_BSLASH,
    EDGE_PIPE,
    EDGE_UNDER,
    addGlow,
    createScenes,
  };
})();
