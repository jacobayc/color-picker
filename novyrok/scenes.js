/* scenes.js — Nový rok 2027 대한민국 10대 명소 연하장 레지스트리 (200x86 프리베이크 & 지연 베이크)
 *  01: hangang       — 서울 · 한강 야경 (롯데월드타워, 잠실철교 빛 궤적, 한강 수면 반영, 새해 불꽃)
 *  02: namsan        — 서울 · 남산타워 (N서울타워, 야경 스카이라인, 한강, 불꽃놀이)
 *  03: gyeongbokgung — 서울 · 경복궁 (설경 근정전, 월대, 북악산, 별똥별)
 *  04: jeongdongjin  — 강원 · 정동진 (동해 해돋이, 해안 소나무, 바닷가 기차역, 윤슬)
 *  05: homigot       — 경북 · 호미곶 (상생의 손, 붉은 일출, 동해 파도)
 *  06: gwangandaegyo — 부산 · 광안대교 (다이아몬드 주탑, 마린시티, 불꽃놀이 바다 반사)
 *  07: wolji         — 경북 · 경주 동궁과 월지 (신라 누각 데칼코마니, 보름달, 풍등)
 *  08: jeonju        — 전북 · 전주 한옥마을 (눈 쌓인 기와 처마, 창호지 불빛, 청사초롱, 풍등)
 *  09: yeosu         — 전남 · 여수 밤바다 (돌산대교 야경, 해상 케이블카, 바다 빛 반사)
 *  10: seongsan      — 제주 · 성산일출봉 (화산 분화구 실루엣, 현무암 해안, 붉은 해돋이) */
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

  function makeStars(rand, count, maxV, matBuf, skyMat = 2) {
    const stars = [];
    for (let i = 0; i < count; i++) {
      const x = Math.floor(rand() * W);
      const y = Math.floor(rand() * Math.floor(H * maxV));
      if (!matBuf || matBuf[y * W + x] === skyMat) {
        stars.push({ x, y, phase: rand() * Math.PI * 2, spd: 1.4 + rand() * 2.4 });
      }
    }
    return stars;
  }

  function drawStars(frameRGB, stars, tTotal, boost = 0) {
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tTotal * s.spd + s.phase)) + boost;
      const o = (s.y * W + s.x) * 3;
      frameRGB[o] += 210 * tw;
      frameRGB[o + 1] += 220 * tw;
      frameRGB[o + 2] += 250 * tw;
    }
  }

  function makeSnow(rand, count, u0 = 0, u1 = 1, v0 = 0, v1 = 1) {
    const snow = [];
    for (let i = 0; i < count; i++) {
      const near = i < count * 0.42;
      snow.push({
        u: u0 + rand() * (u1 - u0),
        v: v0 + rand() * (v1 - v0),
        spd: near ? 0.062 + rand() * 0.044 : 0.025 + rand() * 0.028,
        phase: rand() * Math.PI * 2,
        bright: near ? 1.0 : 0.62,
      });
    }
    return snow;
  }

  function drawSnow(frameRGB, snow, tTotal, matBuf, onlySky = false, skyMat = 2) {
    for (let i = 0; i < snow.length; i++) {
      const s = snow[i];
      const cv = (s.v + s.spd * tTotal) % 1.0;
      const cu = (s.u + 0.011 * Math.sin(tTotal * 1.5 + s.phase) + 1.0) % 1.0;
      const sx = Math.floor(cu * (W - 1));
      const sy = Math.floor(cv * (H - 1));
      const idx = sy * W + sx;
      if (onlySky && matBuf[idx] !== skyMat) continue;
      const o = idx * 3;
      const add = 216 * s.bright;
      frameRGB[o] = Math.max(frameRGB[o], add);
      frameRGB[o + 1] = Math.max(frameRGB[o + 1], add * 1.04);
      frameRGB[o + 2] = Math.max(frameRGB[o + 2], add * 1.12);
    }
  }

  const FW_PALETTES = [
    [[255, 224, 128], [255, 174, 82]],   // 샴페인 골드
    [[255, 102, 88],  [255, 210, 120]],  // 버밀리온 & 골드
    [[112, 198, 255], [228, 244, 255]],  // 사파이어 & 펄
    [[98, 238, 178],  [255, 224, 132]],  // 에메랄드 & 골드
    [[255, 168, 216], [255, 234, 170]],  // 로즈 샴페인
  ];

  function createFireworkSystem(horizonV, reflect = true) {
    const rockets = [];
    const sparks = [];
    let nextLaunchT = 0.2;
    let colorCycle = 0;

    function explodeAt(u, v, tTotal, paletteIdx) {
      const pal = FW_PALETTES[paletteIdx % FW_PALETTES.length];
      const count = 46;
      const aspectY = (W * 6) / (H * 9);
      for (let i = 0; i < count; i++) {
        const ring = i < 30 ? 1.0 : 0.56;
        const ang = (i / (i < 30 ? 30 : 16)) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
        const spd = (0.14 + Math.random() * 0.068) * ring;
        sparks.push({
          u0: u, v0: v,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd * aspectY * 0.68,
          t0: tTotal,
          dur: 1.7 + Math.random() * 0.6,
          col: i % 3 === 0 ? pal[1] : pal[0],
        });
      }
      sparks.push({
        u0: u, v0: v, vx: 0, vy: 0, t0: tTotal, dur: 0.55,
        col: [255, 248, 220], isFlash: true,
      });
      if (sparks.length > 300) sparks.splice(0, sparks.length - 300);
    }

    function launch(u, v, tTotal) {
      rockets.push({
        u0: u + (Math.random() - 0.5) * 0.05,
        v0: horizonV - 0.04,
        u1: u, v1: v,
        t0: tTotal,
        dur: 0.68 + Math.random() * 0.24,
        pal: colorCycle++,
      });
    }

    function updateAndDraw(frameRGB, tTotal, matBuf, autoInterval = 1.6) {
      if (sparks.length === 0 && rockets.length === 0 && nextLaunchT < tTotal) {
        explodeAt(0.24, 0.20, tTotal - 0.28, colorCycle++);
        explodeAt(0.76, 0.22, tTotal - 0.12, colorCycle++);
        nextLaunchT = tTotal + autoInterval * 0.75;
      } else if (tTotal >= nextLaunchT) {
        launch(0.14 + Math.random() * 0.72, 0.11 + Math.random() * 0.22, tTotal);
        if (Math.random() > 0.5) {
          launch(0.14 + Math.random() * 0.72, 0.10 + Math.random() * 0.21, tTotal + 0.18);
        }
        nextLaunchT = tTotal + autoInterval + Math.random() * 0.9;
      }

      const maxSkyRow = Math.floor(horizonV * (H - 1));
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
        addGlow(frameRGB, Math.round(cu * (W - 1)), Math.round(cv * (H - 1)), 255, 224, 150, 2, 1.0);
        for (let t = 1; t < 7; t++) {
          const tp = Math.max(0, ease - t * 0.032);
          const tx = Math.round((rk.u0 + (rk.u1 - rk.u0) * tp) * (W - 1));
          const ty = Math.round((rk.v0 + (rk.v1 - rk.v0) * tp) * (H - 1));
          if (tx >= 0 && tx < W && ty >= 0 && ty < maxSkyRow && (!matBuf || matBuf[ty * W + tx] === 2)) {
            const fade = (1 - t / 7) * 140;
            const o = (ty * W + tx) * 3;
            frameRGB[o] += fade; frameRGB[o + 1] += fade * 0.85; frameRGB[o + 2] += fade * 0.52;
          }
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        const dt = tTotal - sp.t0;
        if (dt > sp.dur) { sparks.splice(i, 1); continue; }
        if (dt < 0) continue;
        const fade = Math.pow(1 - dt / sp.dur, 1.35);
        if (sp.isFlash) {
          addGlow(
            frameRGB,
            Math.round(sp.u0 * (W - 1)),
            Math.round(sp.v0 * (H - 1)),
            sp.col[0] * fade * 1.1,
            sp.col[1] * fade * 1.1,
            sp.col[2] * fade * 1.1,
            6, 1.1
          );
          continue;
        }
        const drag = 1 - Math.exp(-dt * 2.1);
        const su = sp.u0 + sp.vx * drag * 0.92;
        const sv = sp.v0 + sp.vy * drag * 0.92 + 0.072 * dt * dt;
        const sx = Math.round(su * (W - 1));
        const sy = Math.round(sv * (H - 1));
        if (sx >= 0 && sx < W && sy >= 0 && sy < maxSkyRow) {
          addGlow(
            frameRGB, sx, sy,
            sp.col[0] * fade * 1.15,
            sp.col[1] * fade * 1.15,
            sp.col[2] * fade * 1.15,
            2, 0.85
          );
        }
        if (reflect && i % 3 === 0 && sx >= 0 && sx < W) {
          const refY = Math.round((horizonV + (horizonV - sv) * 0.48) * (H - 1));
          if (refY >= maxSkyRow && refY < H) {
            const rx = Math.max(0, Math.min(W - 1, sx + Math.round(Math.sin(tTotal * 6 + i) * 1.2)));
            const o = (refY * W + rx) * 3;
            const rf = fade * 0.56;
            frameRGB[o] += sp.col[0] * rf;
            frameRGB[o + 1] += sp.col[1] * rf;
            frameRGB[o + 2] += sp.col[2] * rf;
          }
        }
      }
    }

    return {
      burst(u, v, tTotal) {
        explodeAt(Math.max(0.08, Math.min(0.92, u)), Math.max(0.08, Math.min(horizonV - 0.16, v)), tTotal, colorCycle++);
      },
      updateAndDraw,
    };
  }

  function createFlockSystem(horizonV) {
    const birds = [];
    return {
      spawn(tTotal, startU, startV) {
        for (let i = 0; i < 5; i++) {
          birds.push({
            u0: startU - i * 0.024,
            v0: startV + Math.sin(i * 1.3) * 0.024,
            spd: 0.068 + Math.random() * 0.025,
            t0: tTotal,
            dur: 9.0,
            phase: i * 1.15,
          });
        }
        if (birds.length > 20) birds.splice(0, birds.length - 20);
      },
      draw(frameRGB, tTotal) {
        const maxY = Math.floor(horizonV * H);
        for (let i = birds.length - 1; i >= 0; i--) {
          const fl = birds[i];
          const dt = tTotal - fl.t0;
          if (dt > fl.dur) { birds.splice(i, 1); continue; }
          const bx = Math.round((fl.u0 + fl.spd * dt) * (W - 1));
          const by = Math.round((fl.v0 - 0.008 * dt + Math.sin(dt * 1.9 + fl.phase) * 0.012) * (H - 1));
          const flap = Math.sin(dt * 9.0 + fl.phase) > 0 ? -1 : 0;
          for (const [dx, dy] of [[0, 0], [-1, flap], [1, flap]]) {
            const px = bx + dx, py = by + dy;
            if (px >= 0 && px < W && py >= 0 && py < maxY) {
              const o = (py * W + px) * 3;
              frameRGB[o] = 28; frameRGB[o + 1] = 24; frameRGB[o + 2] = 42;
            }
          }
        }
      },
    };
  }

  function createLanternSystem() {
    const lanterns = [];
    return {
      spawn(u, v, tTotal) {
        lanterns.push({
          u0: Math.max(0.08, Math.min(0.92, u)),
          v0: Math.max(0.28, Math.min(0.68, v)),
          t0: tTotal,
          dur: 10 + Math.random() * 4,
          phase: Math.random() * Math.PI * 2,
          spd: 0.036 + Math.random() * 0.018,
        });
        if (lanterns.length > 18) lanterns.shift();
      },
      seed(tTotal, count = 4) {
        for (let i = 0; i < count; i++) {
          lanterns.push({
            u0: 0.16 + (i / Math.max(1, count - 1)) * 0.68 + (Math.random() - 0.5) * 0.06,
            v0: 0.34 + Math.random() * 0.18,
            t0: tTotal - Math.random() * 3,
            dur: 12,
            phase: Math.random() * Math.PI * 2,
            spd: 0.025 + Math.random() * 0.012,
          });
        }
      },
      draw(frameRGB, tTotal, waterY = 1.0) {
        for (let i = lanterns.length - 1; i >= 0; i--) {
          const lt = lanterns[i];
          const dt = tTotal - lt.t0;
          if (dt > lt.dur) { lanterns.splice(i, 1); continue; }
          if (dt < 0) continue;
          const lu = lt.u0 + 0.024 * Math.sin(dt * 0.9 + lt.phase);
          const lv = lt.v0 - lt.spd * dt;
          if (lv < 0.03) { lanterns.splice(i, 1); continue; }
          const fade = Math.min(1, dt * 1.6) * (1 - Math.pow(dt / lt.dur, 2));
          const lx = Math.round(lu * (W - 1));
          const ly = Math.round(lv * (H - 1));
          addGlow(frameRGB, lx, ly, 255 * fade, 196 * fade, 92 * fade, 3, 0.95);
          if (waterY < 0.95 && lv < waterY) {
            const ry = Math.round((waterY + (waterY - lv) * 0.52) * (H - 1));
            if (ry >= Math.floor(waterY * (H - 1)) && ry < H) {
              const o = (ry * W + lx) * 3;
              frameRGB[o] += 180 * fade * 0.45;
              frameRGB[o + 1] += 130 * fade * 0.45;
              frameRGB[o + 2] += 55 * fade * 0.45;
            }
          }
        }
      },
    };
  }

  // 전통 한옥 팔작지붕(곡선 처마) 판별 헬퍼
  function inCurvedRoof(u, v, cx, topY, botY, topHalfW, botHalfW, flare = 0.032) {
    if (v < topY || v > botY) return false;
    const p = (v - topY) / Math.max(0.001, botY - topY);
    const hw = topHalfW + (botHalfW - topHalfW) * Math.pow(p, 0.85) + flare * p * p;
    const eaveLift = Math.pow(Math.max(0, Math.abs(u - cx) / Math.max(0.01, botHalfW) - 0.65), 2) * 0.055;
    return Math.abs(u - cx) <= hw && v <= botY - eaveLift * 0.35;
  }

  // 새벽 하늘 그라데이션 헬퍼
  function sampleDawnSky(t) {
    if (t < 0.46) {
      const p = t / 0.46;
      return [12 + p * 68, 22 + p * 26, 56 + p * 38];
    }
    if (t < 0.78) {
      const p = (t - 0.46) / 0.32;
      return [80 + p * 128, 48 + p * 64, 94 - p * 30];
    }
    const p = (t - 0.78) / 0.22;
    return [208 + p * 44, 112 + p * 86, 64 + p * 38];
  }

  // =========================================================================
  // 01. 서울 · 한강 야경 (Han River Nightscape — Lotte World Tower & Jamsil Bridge)
  // =========================================================================
  function createHangangScene() {
    let data = null;
    const fw = createFireworkSystem(0.64, true);

    function buildAndBake() {
      const rand = makeRng(20270001);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX); // 0=solid, 1=water, 2=sky, 3=emissive
      const waterY = 0.648;
      const towerCX = 0.432;
      const towerTop = 0.135;
      const towerBot = 0.628;

      // 잠실/강변 스카이라인 빌딩 데이터 생성
      const buildings = [];
      const presets = [
        // 좌측 도심
        [0.00, 0.045, 0.535, 'cool'], [0.048, 0.042, 0.505, 'warm'], [0.095, 0.036, 0.528, 'cool'],
        [0.136, 0.040, 0.548, 'cool'], [0.180, 0.034, 0.500, 'cool'], [0.218, 0.040, 0.482, 'cool'],
        [0.264, 0.044, 0.486, 'warm'], [0.315, 0.038, 0.545, 'cool'], [0.356, 0.028, 0.520, 'cool'],
        // 롯데월드타워 좌/우 메인 타워군 (시원한 시안/블루 오피스)
        [0.382, 0.034, 0.488, 'cyan'], [0.464, 0.046, 0.484, 'cyan'], [0.514, 0.038, 0.488, 'cyan'],
        [0.556, 0.034, 0.500, 'cyan'], [0.594, 0.028, 0.548, 'warm'],
        // 우측 주거/아파트 단지
        [0.645, 0.042, 0.578, 'cool'], [0.692, 0.048, 0.562, 'cool'], [0.744, 0.040, 0.558, 'cool'],
        [0.788, 0.042, 0.572, 'cool'], [0.832, 0.068, 0.498, 'amber'], [0.905, 0.042, 0.558, 'cool'],
        [0.950, 0.052, 0.542, 'cool'],
      ];
      for (const [x0, bw, topV, style] of presets) {
        buildings.push({ x0, x1: x0 + bw, topV, style, seed: Math.floor(rand() * 9999) });
      }

      // 1단계: 하늘 + 원경 산능선 + 스카이라인 + 롯데월드타워 + 강변 도로불빛
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        if (v >= waterY) break;
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          // 깊은 청록빛 서울 밤하늘 + 구름 결 + 지평선 노을 잔광
          const st = clamp01(v / waterY);
          const cloud = noise2(u * 5.2 + 1.3, v * 10.5) * 0.55 + noise2(u * 11.0, v * 19.0) * 0.45;
          r = 9 + 20 * st + cloud * 12;
          g = 28 + 38 * st + cloud * 18;
          b = 44 + 48 * st + cloud * 22;

          // 지평선 은은한 로즈/마젠타 잔광 (오른쪽·중앙)
          const horizonGlow = Math.exp(-Math.pow((v - 0.56) / 0.10, 2)) * (0.45 + 0.55 * clamp01((u - 0.25) / 0.7));
          r += horizonGlow * 42;
          g += horizonGlow * 14;
          b += horizonGlow * 26;

          // 우측 원경 남한산성/청계산 능선
          const mH = 0.555 + 0.022 * Math.sin(u * 9.5 + 1.2) + 0.012 * Math.cos(u * 21);
          if (u > 0.60 && v >= mH) {
            mat = 0;
            r = 16; g = 34; b = 52;
          }

          // 스카이라인 빌딩
          for (let bi = 0; bi < buildings.length; bi++) {
            const bd = buildings[bi];
            if (u >= bd.x0 && u <= bd.x1 && v >= bd.topV && v < waterY - 0.018) {
              mat = 0;
              const bx = (u - bd.x0) / Math.max(0.005, bd.x1 - bd.x0);
              const by = (v - bd.topV) / Math.max(0.02, waterY - 0.018 - bd.topV);
              const winX = Math.floor(bx * 7);
              const winY = Math.floor(by * 12);
              const winHash = hash2(winX + bd.seed, winY * 3.1 + bi);
              const isWin = (bx * 7 - winX > 0.24 && bx * 7 - winX < 0.78) && (by * 12 - winY > 0.28 && by * 12 - winY < 0.76) && winHash > 0.36;

              if (bd.style === 'cyan') {
                r = 24; g = 58; b = 78;
                if (isWin) { mat = 3; r = 132; g = 214; b = 238; }
              } else if (bd.style === 'amber') {
                r = 44; g = 32; b = 34;
                if (isWin) { mat = 3; r = 246; g = 178; b = 104; }
              } else if (bd.style === 'warm') {
                r = 30; g = 38; b = 52;
                if (isWin) {
                  mat = 3;
                  r = winHash > 0.72 ? 250 : 154;
                  g = winHash > 0.72 ? 174 : 210;
                  b = winHash > 0.72 ? 104 : 228;
                }
              } else {
                r = 22; g = 42; b = 58;
                if (isWin) {
                  mat = 3;
                  r = winHash > 0.78 ? 242 : 124;
                  g = winHash > 0.78 ? 198 : 196;
                  b = winHash > 0.78 ? 132 : 218;
                }
              }
              // 옥상 붉은 항공장애등 포인트
              if (by < 0.06 && bx > 0.42 && bx < 0.58 && (bi === 6 || bi === 10 || bi === 19)) {
                mat = 3; r = 255; g = 88; b = 72;
              }
              break;
            }
          }

          // 롯데월드타워 (중앙 좌측 아이코닉 실루엣)
          if (v >= towerTop && v <= towerBot) {
            const tp = clamp01((v - towerTop) / (towerBot - towerTop));
            const halfW = 0.0042 + Math.pow(tp, 0.84) * 0.0235;
            const du = Math.abs(u - towerCX);
            if (du <= halfW) {
              mat = 0;
              const nx = (u - towerCX) / Math.max(0.003, halfW);
              const edgeShade = 0.72 + 0.34 * (1 - nx * nx);
              const floorBand = Math.sin(tp * 76) > 0.15;
              const centerSeam = Math.abs(nx) < 0.16;

              if (tp < 0.12) {
                // 최상단 에메랄드/시안 크라운 랜턴
                mat = 3;
                r = 76 * edgeShade; g = 248 * edgeShade; b = 204 * edgeShade;
              } else if (tp < 0.29) {
                // 상부 붉은빛/주황 포인트 조명
                mat = 3;
                r = (floorBand ? 248 : 185) * edgeShade;
                g = (floorBand ? 118 : 76) * edgeShade;
                b = (floorBand ? 84 : 68) * edgeShade;
              } else {
                // 중단~하단 샴페인 골드 & 쿨 스틸블루 층별 유리창
                const warmFloor = floorBand || centerSeam;
                mat = warmFloor ? 3 : 0;
                r = (warmFloor ? 214 : 62) * edgeShade;
                g = (warmFloor ? 178 : 96) * edgeShade;
                b = (warmFloor ? 128 : 124) * edgeShade;
              }
            }
          }

          // 강변 제방 & 올림픽대로 따뜻한 황금빛 가로등 띠
          if (v >= waterY - 0.024 && v < waterY) {
            mat = 0;
            const lamp = Math.sin(u * 230) > 0.35;
            if (lamp && v < waterY - 0.008) {
              mat = 3; r = 252; g = 180; b = 92;
            } else {
              r = 24; g = 34; b = 46;
            }
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      // 2단계: 한강 수면 거울 반영 (하늘 + 롯데월드타워 + 스카이라인)
      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        if (v < waterY) continue;
        const dv = (v - waterY) / (1 - waterY);
        const refV = waterY - (v - waterY) * 0.90;
        const ry = Math.max(0, Math.min(H - 1, Math.round(refV * (H - 1))));
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          const ro = (ry * W + x) * 3;
          const ripple = 0.72 + 0.20 * Math.sin(y * 2.6 + u * 24) + 0.08 * noise2(u * 26, v * 32);
          const o = idx * 3;
          albedoRGB[o]     = albedoRGB[ro]     * 0.56 * ripple + 6  * (1 - dv * 0.3);
          albedoRGB[o + 1] = albedoRGB[ro + 1] * 0.64 * ripple + 26 * (1 - dv * 0.3);
          albedoRGB[o + 2] = albedoRGB[ro + 2] * 0.72 * ripple + 42 * (1 - dv * 0.25);
          matBuf[idx] = 1;
        }
      }

      // 3단계: 대각선 잠실철교 (좌중간 u=0.19, v=0.645 -> 우하단 u=1.00, v=0.918)
      const bridgeDeckV = (u) => 0.644 + clamp01((u - 0.185) / 0.815) * 0.278;
      const piers = [];
      for (let i = 0; i < 14; i++) {
        const t = 0.03 + (i / 13) * 0.92;
        const pu = 0.19 + t * 0.80;
        const topV = bridgeDeckV(pu) + 0.012 + t * 0.014;
        const h = 0.042 + t * 0.082;
        const pw = 0.004 + t * 0.009;
        piers.push({ pu, topV, botV: Math.min(0.995, topV + h), pw, t });
      }

      // 교각 + 수면 아래 황금빛 교각 반사 먼저 그리기
      for (const p of piers) {
        const x0 = Math.max(0, Math.floor((p.pu - p.pw) * (W - 1)));
        const x1 = Math.min(W - 1, Math.ceil((p.pu + p.pw) * (W - 1)));
        const y0 = Math.max(0, Math.floor(p.topV * (H - 1)));
        const y1 = Math.min(H - 1, Math.ceil(p.botV * (H - 1)));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const idx = y * W + x;
            const o = idx * 3;
            const nx = (x / (W - 1) - p.pu) / Math.max(0.002, p.pw);
            const lit = nx < 0.25 ? 1.0 : 0.62;
            albedoRGB[o] = 205 * lit;
            albedoRGB[o + 1] = 166 * lit;
            albedoRGB[o + 2] = 116 * lit;
            matBuf[idx] = 0;
          }
        }
        // 교각 아래 물빛 반사
        const refEnd = Math.min(H - 1, y1 + Math.round((y1 - y0) * 0.75));
        for (let y = y1 + 1; y <= refEnd; y++) {
          const fade = 1 - (y - y1) / Math.max(1, refEnd - y1);
          for (let x = x0; x <= x1; x++) {
            const o = (y * W + x) * 3;
            albedoRGB[o] += 110 * fade;
            albedoRGB[o + 1] += 84 * fade;
            albedoRGB[o + 2] += 48 * fade;
          }
        }
      }

      // 교량 상판 + 붉은/황금 차량 빛 궤적 + 시안 하부 거더
      for (let x = Math.floor(W * 0.185); x < W; x++) {
        const u = x / (W - 1);
        const t = clamp01((u - 0.185) / 0.815);
        const dv = bridgeDeckV(u);
        const thick = 0.014 + t * 0.022;
        const y0 = Math.max(0, Math.floor((dv - thick * 0.5) * (H - 1)));
        const y1 = Math.min(H - 1, Math.ceil((dv + thick * 0.7) * (H - 1)));
        for (let y = y0; y <= y1; y++) {
          const v = y / (H - 1);
          const rel = (v - (dv - thick * 0.5)) / Math.max(0.005, thick * 1.2);
          const idx = y * W + x;
          const o = idx * 3;
          if (rel < 0.30) {
            // 상부 주황/골드 차량 빛 궤적
            albedoRGB[o] = 250; albedoRGB[o + 1] = 158; albedoRGB[o + 2] = 84;
            matBuf[idx] = 3;
          } else if (rel < 0.62) {
            // 중앙 흰/시안 철교 난간·조명
            albedoRGB[o] = 172; albedoRGB[o + 1] = 218; albedoRGB[o + 2] = 236;
            matBuf[idx] = 0;
          } else {
            // 하부 어두운 강철 거더
            albedoRGB[o] = 44; albedoRGB[o + 1] = 68; albedoRGB[o + 2] = 88;
            matBuf[idx] = 0;
          }
        }
      }

      // 교량 가로등(스타버스트 포인트) 위치 저장
      const bridgeLamps = [];
      for (let i = 0; i < 11; i++) {
        const t = 0.06 + (i / 10) * 0.86;
        const lu = 0.19 + t * 0.80;
        const lv = bridgeDeckV(lu) - (0.012 + t * 0.014);
        bridgeLamps.push({
          x: Math.round(lu * (W - 1)),
          y: Math.round(lv * (H - 1)),
          scale: 0.55 + t * 0.75,
          phase: i * 0.85,
        });
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2, 3]), 134);
      const stars = makeStars(rand, 46, 0.44, matBuf);
      data = { albedoRGB, matBuf, edgeGlyph, stars, bridgeLamps, waterY, towerCX, towerTop, bridgeDeckV };
    }

    return {
      id: 'hangang',
      num: '01/10',
      region: '서울',
      title: '서울 · 한강 야경',
      titles: {
        ko: '서울 · 한강 야경',
        en: 'Seoul · Han River Night',
        es: 'Seúl · Río Han de Noche',
        cs: 'Soul · Řeka Han v noci',
      },
      subtitle: '01/10 · 서울 · 한강 야경',
      ambience: 'breeze',
      tapSound: 'firework',
      defaultMessage: '불빛이 강물 위로 잔잔히 흐르는 한강의 겨울밤입니다.\n지나온 날들에 감사하며, 빛나고 평안한 2027년을 맞이하시길 바랍니다.',
      messages: {
        ko: '불빛이 강물 위로 잔잔히 흐르는 한강의 겨울밤입니다.\n지나온 날들에 감사하며, 빛나고 평안한 2027년을 맞이하시길 바랍니다.',
        en: 'City lights shimmer softly across the Han River on a winter night.\nWith gratitude for the year gone by, wishing you a luminous and peaceful 2027.',
        es: 'Las luces de Seúl brillan sobre el río Han en esta noche de invierno.\nCon gratitud por el año que termina, te deseo un 2027 lleno de luz y paz.',
        cs: 'Světla Soulu se třpytí na klidné hladině řeky Han.\nS vděčností za uplynulý rok vám přejeme jasný a pokojný rok 2027.',
      },
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        fw.burst(clamp01(u), Math.min(0.42, Math.max(0.10, v)), tTotal);
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;

        frameRGB.set(d.albedoRGB);
        drawStars(frameRGB, d.stars, tTotal);

        // 롯데월드타워 최상단 에메랄드/골드 숨쉬는 광채 + 상부 붉은빛
        const pulse = 0.82 + 0.18 * Math.sin(tTotal * 2.2);
        addGlow(frameRGB, Math.round(W * d.towerCX), Math.round(H * (d.towerTop + 0.015)), 78 * pulse, 255 * pulse, 208 * pulse, 5, 1.15);
        addGlow(frameRGB, Math.round(W * d.towerCX), Math.round(H * (d.towerTop + 0.085)), 240 * pulse, 108 * pulse, 76 * pulse, 4, 0.7);

        // 잠실철교 스타버스트 가로등 반짝임
        for (let i = 0; i < d.bridgeLamps.length; i++) {
          const lp = d.bridgeLamps[i];
          const tw = 0.82 + 0.18 * Math.sin(tTotal * 3.2 + lp.phase);
          const rad = Math.max(2, Math.round(2.5 + lp.scale * 2.2));
          addGlow(frameRGB, lp.x, lp.y, 195 * tw * lp.scale, 232 * tw * lp.scale, 255 * tw * lp.scale, rad, 1.35);
        }

        // 대각선 철교 위 흐르는 차량 불빛 (전조등 백색 / 후미등 주황·적색)
        for (let c = 0; c < 4; c++) {
          const p1 = (tTotal * 0.14 + c * 0.25) % 1.0;
          const u1 = 0.19 + p1 * 0.80;
          const v1 = d.bridgeDeckV(u1) - 0.002;
          addGlow(frameRGB, Math.round(u1 * (W - 1)), Math.round(v1 * (H - 1)), 255, 148, 72, 2, 0.85);

          const p2 = 1.0 - ((tTotal * 0.11 + c * 0.25 + 0.12) % 1.0);
          const u2 = 0.19 + p2 * 0.80;
          const v2 = d.bridgeDeckV(u2) + 0.003;
          addGlow(frameRGB, Math.round(u2 * (W - 1)), Math.round(v2 * (H - 1)), 220, 240, 255, 2, 0.7);
        }

        // 한강 수면 잔잔한 윤슬/물결 반짝임
        const startRow = Math.floor(d.waterY * (H - 1));
        for (let y = startRow + 1; y < H; y += 2) {
          const wave = Math.sin(tTotal * 2.3 + y * 0.65);
          for (let x = 2; x < W - 2; x += 3) {
            const idx = y * W + x;
            if (d.matBuf[idx] !== 1) continue;
            const sh = Math.sin(x * 0.16 + tTotal * 1.9 + wave * 1.4);
            if (sh > 0.82) {
              const o = idx * 3;
              const k = (sh - 0.82) * 140;
              frameRGB[o] += k * 0.75;
              frameRGB[o + 1] += k * 0.92;
              frameRGB[o + 2] += k * 1.05;
            }
          }
        }

        // 탭 시(및 가끔 자동) 한강 밤하늘 불꽃놀이 + 수면 반영
        fw.updateAndDraw(frameRGB, tTotal, d.matBuf, 4.6);
      },
    };
  }

  // =========================================================================
  // 02. 서울 · 남산타워 (N Seoul Tower)
  // =========================================================================
  function createNamsanScene() {
    let data = null;
    const fw = createFireworkSystem(0.68, false);

    function buildAndBake() {
      const rand = makeRng(20270002);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX);

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          const st = clamp01(v / 0.72);
          r = 8 + 20 * st * st; g = 12 + 22 * st; b = 32 + 54 * st;

          // 먼 서울 강북/강남 야경 스카이라인
          if (v >= 0.59 && v < 0.74) {
            const bIdx = Math.floor(u * 38);
            const bTop = 0.61 + ((bIdx * 17 + 3) % 7) * 0.014;
            if (v >= bTop) {
              mat = 0; r = 24; g = 28; b = 46;
              const lit = hash2(Math.floor(u * 130), Math.floor(v * 60));
              if (lit > 0.74 && v > bTop + 0.012) {
                mat = 3;
                const warm = lit > 0.86;
                r = warm ? 248 : 168; g = warm ? 204 : 210; b = warm ? 116 : 252;
              }
            }
          }

          // 한강 야경 리본
          if (v >= 0.74 && v < 0.80) {
            mat = 1;
            const d = clamp01((v - 0.74) / 0.06);
            r = 14 + 8 * (1 - d); g = 20 + 12 * (1 - d); b = 48 + 22 * (1 - d);
          }

          // 남산 정상 언덕 실루엣
          const hill = 0.81 - 0.31 * Math.exp(-Math.pow((u - 0.50) / 0.25, 2)) - 0.02 * Math.sin(u * 18);
          if (v >= hill) {
            mat = 0;
            const ridge = (v - hill) < 0.02;
            r = ridge ? 38 : 14; g = ridge ? 44 : 20; b = ridge ? 64 : 34;
            // 남산 아래 흩어진 서울 불빛
            if (v > 0.79) {
              const city = hash2(Math.floor(u * 115), Math.floor(v * 52));
              if (city > 0.84) {
                mat = 3; r = 246; g = 198; b = 108;
              }
            }
          }

          // N서울타워 (기둥 + 전망대 포드 + 상부 첨탑)
          const tx = 0.500;
          if (Math.abs(u - tx) <= 0.022 && v >= 0.45 && v <= 0.52) {
            mat = 0; r = 72; g = 78; b = 96; // 팔각정/타워 기단
          }
          if (Math.abs(u - tx) <= 0.008 && v >= 0.285 && v <= 0.49) {
            mat = 0; r = 178; g = 188; b = 212;
          }
          // 전망대 링 (2단)
          if (v >= 0.245 && v <= 0.292 && Math.abs(u - tx) <= 0.032) {
            const pod = v < 0.268 ? 1.0 : 0.78;
            mat = 3; r = 246 * pod; g = 210 * pod; b = 128 * pod;
            if (v >= 0.258 && v <= 0.270) { r = 102; g = 196; b = 255; } // 시그니처 블루 링
          }
          // 타워 상부 붉은/금색 안테나 첨탑
          if (v >= 0.135 && v < 0.245 && Math.abs(u - tx) <= 0.003 + ((v - 0.135) / 0.11) * 0.009) {
            mat = 0; r = 218; g = 224; b = 238;
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2, 3]), 140);
      const stars = makeStars(rand, 58, 0.50, matBuf);
      data = { albedoRGB, matBuf, edgeGlyph, stars };
    }

    return {
      id: 'namsan',
      num: '02/10',
      region: '서울',
      title: '서울 · 남산타워',
      titles: {
        ko: '서울 · 남산타워',
        en: 'Seoul · Namsan Tower',
        es: 'Seúl · Torre Namsan',
        cs: 'Soul · Věž Namsan',
      },
      subtitle: '02/10 · 서울 · 남산타워',
      ambience: 'city',
      tapSound: 'firework',
      defaultMessage: '서울의 밤하늘을 수놓는 불빛처럼,\n다가오는 2027년에는 반짝이는 일들이 매일 찾아오길 응원합니다.',
      messages: {
        ko: '서울의 밤하늘을 수놓는 불빛처럼,\n다가오는 2027년에는 반짝이는 일들이 매일 찾아오길 응원합니다.',
        en: 'Like the city lights shimmering beneath Namsan Tower,\nmay sparkling moments find you every single day of 2027.',
        es: 'Como las luces que iluminan el cielo nocturno de Seúl,\nque cada día de 2027 llegue lleno de momentos brillantes.',
        cs: 'Jako světla, která rozzáří noční oblohu nad Soulem,\nkéž vám rok 2027 přináší zářivé chvíle každý den.',
      },
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        fw.burst(u, v, tTotal);
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;
        frameRGB.set(d.albedoRGB);
        drawStars(frameRGB, d.stars, tTotal);

        // N서울타워 전망대 색상 호흡(청명한 블루 → 샴페인 골드)
        const pulse = 0.5 + 0.5 * Math.sin(tTotal * 1.1);
        addGlow(
          frameRGB,
          Math.round(W * 0.500),
          Math.round(H * 0.268),
          95 + pulse * 145,
          175 + pulse * 30,
          245 - pulse * 105,
          8, 1.1
        );
        // 정상 항공등 깜빡임
        const beacon = 0.4 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(tTotal * 4.2), 3);
        addGlow(frameRGB, Math.round(W * 0.500), Math.round(H * 0.132), 255 * beacon, 72 * beacon, 68 * beacon, 4, 1.2);

        // 한강 불빛 일렁임
        for (let x = 0; x < W; x += 3) {
          const sh = 0.45 + 0.55 * Math.sin(x * 0.35 + tTotal * 3.1);
          if (sh > 0.7) {
            const ry = Math.round(0.77 * (H - 1));
            const o = (ry * W + x) * 3;
            frameRGB[o] += 135 * sh; frameRGB[o + 1] += 108 * sh; frameRGB[o + 2] += 60 * sh;
          }
        }

        fw.updateAndDraw(frameRGB, tTotal, d.matBuf, 1.7);
      },
    };
  }

  // =========================================================================
  // 03. 서울 · 경복궁 (Gyeongbokgung Geunjeongjeon in Snow)
  // =========================================================================
  function createGyeongbokgungScene() {
    let data = null;
    const starsList = [];
    const shooting = [];
    let lastAuto = -10;

    function buildAndBake() {
      const rand = makeRng(20270003);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX);
      const courtY = 0.735;

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          const st = clamp01(v / courtY);
          r = 9 + 18 * st; g = 14 + 24 * st; b = 36 + 56 * st;

          // 초승달 (좌상단)
          const mu = 0.16, mv = 0.18;
          const md = Math.hypot((u - mu) / 0.022, (v - mv) / 0.042);
          const mCut = Math.hypot((u - (mu + 0.010)) / 0.019, (v - (mv - 0.008)) / 0.036);
          if (md <= 1.0 && mCut > 0.95) { r = 255; g = 246; b = 205; }
          else if (md < 3.0) {
            const mh = Math.exp(-md * 0.9) * 0.30;
            r += mh * 90; g += mh * 100; b += mh * 140;
          }

          // 북악산 능선 (경복궁 뒤편)
          const bukak = 0.45 - 0.13 * Math.exp(-Math.pow((u - 0.48) / 0.32, 2)) - 0.025 * Math.sin(u * 14);
          if (v >= bukak && v < courtY) {
            mat = 0;
            const snowCrest = (v - bukak) < 0.022;
            r = snowCrest ? 110 : 22; g = snowCrest ? 124 : 28; b = snowCrest ? 156 : 48;
          }

          // 눈 쌓인 근정전 마당(조정) & 품계석
          if (v >= courtY) {
            mat = 1;
            const grain = noise2(u * 42, v * 48) * 14;
            const path = Math.abs(u - 0.50) < 0.055;
            r = (path ? 168 : 132) + grain;
            g = (path ? 178 : 146) + grain;
            b = (path ? 204 : 182) + grain;
            for (const py of [0.78, 0.83, 0.89]) {
              for (const px of [0.39, 0.61]) {
                if (Math.abs(u - px) < 0.008 && Math.abs(v - py) < 0.015) {
                  mat = 0; r = 74; g = 74; b = 84;
                }
              }
            }
          }

          // 2단 석조 월대(테라스)
          if (u >= 0.16 && u <= 0.84 && v >= 0.66 && v <= courtY) {
            mat = 0;
            const snow = v < 0.674 || Math.abs(v - 0.702) < 0.009;
            r = snow ? 202 : 98; g = snow ? 214 : 96; b = snow ? 236 : 108;
            if (Math.abs(u - 0.50) < 0.045) { r = 132; g = 122; b = 116; } // 어도
          }

          // 근정전 본체(하층/상층 기둥 & 은은한 창호 조명)
          if (u >= 0.21 && u <= 0.79 && v >= 0.545 && v <= 0.66) {
            mat = 0;
            const col = Math.abs(Math.sin((u - 0.21) * 110)) < 0.24;
            if (col) { r = 148; g = 52; b = 40; }
            else { mat = 3; r = 214; g = 158; b = 88; }
          }
          if (u >= 0.27 && u <= 0.73 && v >= 0.425 && v <= 0.49) {
            mat = 0;
            const col = Math.abs(Math.sin((u - 0.27) * 105)) < 0.25;
            if (col) { r = 146; g = 52; b = 40; }
            else { mat = 3; r = 204; g = 150; b = 82; }
          }

          // 하층 처마 지붕 + 상층 중층 팔작지붕 (하얀 눈 이불)
          if (inCurvedRoof(u, v, 0.500, 0.485, 0.558, 0.24, 0.34, 0.048)) {
            mat = 0;
            const snow = v < 0.515;
            r = snow ? 212 : 48; g = snow ? 224 : 54; b = snow ? 244 : 74;
          }
          if (inCurvedRoof(u, v, 0.500, 0.295, 0.428, 0.145, 0.292, 0.056)) {
            mat = 0;
            const snow = v < 0.352;
            const tile = 0.8 + 0.2 * Math.sin(u * 230);
            r = snow ? 216 : 44 * tile; g = snow ? 228 : 50 * tile; b = snow ? 246 : 68 * tile;
            if (v < 0.310 && Math.abs(u - 0.500) < 0.155) { r = 224; g = 232; b = 248; }
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2, 3]), 136);
      starsList.push(...makeStars(rand, 58, 0.42, matBuf));
      const snow = makeSnow(rand, 60);
      data = { albedoRGB, matBuf, edgeGlyph, snow };
    }

    return {
      id: 'gyeongbokgung',
      num: '03/10',
      region: '서울',
      title: '서울 · 경복궁',
      titles: {
        ko: '서울 · 경복궁',
        en: 'Seoul · Gyeongbokgung',
        es: 'Seúl · Gyeongbokgung',
        cs: 'Soul · Palác Kjongbokkung',
      },
      subtitle: '03/10 · 서울 · 경복궁',
      ambience: 'quiet',
      tapSound: 'star',
      defaultMessage: '하얀 눈이 소복이 쌓인 고궁의 고요한 겨울밤처럼,\n올 한 해 수고한 마음에 따뜻한 쉼과 온기가 가득하길 바랍니다.',
      messages: {
        ko: '하얀 눈이 소복이 쌓인 고궁의 고요한 겨울밤처럼,\n올 한 해 수고한 마음에 따뜻한 쉼과 온기가 가득하길 바랍니다.',
        en: 'Like a quiet snowy winter night at Gyeongbokgung Palace,\nmay your heart find gentle rest and lasting warmth after this year.',
        es: 'Como una tranquila noche de nieve en el palacio Gyeongbokgung,\nque tu corazón encuentre descanso sereno y calidez este nuevo año.',
        cs: 'Jako tichá zasněžená noc v paláci Kjongbokkung,\nkéž vaše srdce najde po celém roce klidný odpočinek a hřejivé teplo.',
      },
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        shooting.push({ u0: Math.max(0.12, Math.min(0.75, u)), v0: Math.max(0.08, Math.min(0.28, v)), t0: tTotal, dur: 1.2 });
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;
        if (tTotal - lastAuto > 9.5) {
          lastAuto = tTotal;
          shooting.push({ u0: 0.25 + Math.random() * 0.3, v0: 0.10, t0: tTotal, dur: 1.2 });
        }
        frameRGB.set(d.albedoRGB);
        drawStars(frameRGB, starsList, tTotal);

        // 월대 야간 경관 조명
        const warm = 0.85 + 0.15 * Math.sin(tTotal * 1.6);
        addGlow(frameRGB, Math.round(W * 0.50), Math.round(H * 0.60), 215 * warm, 162 * warm, 88 * warm, 10, 0.5);

        // 별똥별
        for (let i = shooting.length - 1; i >= 0; i--) {
          const ss = shooting[i];
          const p = (tTotal - ss.t0) / ss.dur;
          if (p > 1) { shooting.splice(i, 1); continue; }
          if (p < 0) continue;
          const alpha = Math.sin(p * Math.PI);
          const hu = ss.u0 + 0.28 * p;
          const hv = ss.v0 + 0.14 * p;
          for (let t = 0; t < 16; t++) {
            const tf = t / 16;
            const px = Math.floor((hu - 0.11 * tf) * (W - 1));
            const py = Math.floor((hv - 0.055 * tf) * (H - 1));
            if (px >= 0 && px < W && py >= 0 && py < H && d.matBuf[py * W + px] === 2) {
              const f = (1 - tf) * alpha;
              const o = (py * W + px) * 3;
              frameRGB[o] += 270 * f; frameRGB[o + 1] += 250 * f; frameRGB[o + 2] += 205 * f;
            }
          }
        }
        drawSnow(frameRGB, d.snow, tTotal, d.matBuf, false);
      },
    };
  }

  // =========================================================================
  // 04. 강원 · 정동진 (Jeongdongjin East Sea Sunrise & Pine)
  // =========================================================================
  function createJeongdongjinScene() {
    let data = null;
    let pulseT0 = -10;
    const flock = createFlockSystem(0.62);

    function buildAndBake() {
      const rand = makeRng(20270004);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX);
      const horizonY = 0.62;

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          if (v < horizonY) {
            [r, g, b] = sampleDawnSky(clamp01(v / horizonY));
          } else {
            mat = 1;
            const d = clamp01((v - horizonY) / (1 - horizonY));
            r = 166 - d * 126; g = 98 - d * 68; b = 78 - d * 28;
          }

          // 좌측 해변 언덕 & 모래사장
          if (u < 0.29 && v > 0.60) {
            const sandTop = 0.61 + u * 0.26;
            if (v >= sandTop) { mat = 0; r = 46; g = 34; b = 36; }
          }
          // 해변 기차역/정동진 소나무 실루엣
          const trunk = Math.abs(u - (0.145 + 0.025 * Math.sin(v * 14))) < 0.011 && v >= 0.34 && v <= 0.68;
          const canopy1 = Math.hypot((u - 0.16) / 0.095, (v - 0.33) / 0.048) <= 1.0;
          const canopy2 = Math.hypot((u - 0.23) / 0.068, (v - 0.39) / 0.036) <= 1.0;
          if (trunk || canopy1 || canopy2) {
            mat = 0;
            r = 16; g = 22; b = 30;
          }
          // 우측 작은 해안 바위
          if (u > 0.78 && v > horizonY - 0.045 * Math.exp(-Math.pow((u - 0.88) / 0.08, 2))) {
            mat = 0; r = 24; g = 24; b = 36;
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2]), 145);
      const stars = makeStars(rand, 22, 0.24, matBuf);
      data = { albedoRGB, matBuf, edgeGlyph, stars, horizonY };
    }

    return {
      id: 'jeongdongjin',
      num: '04/10',
      region: '강원',
      title: '강원 · 정동진',
      titles: {
        ko: '강원 · 정동진',
        en: 'Gangwon · Jeongdongjin',
        es: 'Gangwon · Jeongdongjin',
        cs: 'Kangwon · Čongdongdžin',
      },
      subtitle: '04/10 · 강원 · 정동진',
      ambience: 'sea',
      tapSound: 'dawn',
      defaultMessage: '정동진 수평선 너머로 새해의 첫 태양이 떠오릅니다.\n올해는 소망하는 모든 일에 밝은 빛이 환하게 비추기를 바랍니다.',
      messages: {
        ko: '정동진 수평선 너머로 새해의 첫 태양이 떠오릅니다.\n올해는 소망하는 모든 일에 밝은 빛이 환하게 비추기를 바랍니다.',
        en: 'The first sunrise of the year rises over Jeongdongjin sea.\nMay bright light shine generously upon every wish you hold.',
        es: 'El primer amanecer del año despunta sobre el mar de Jeongdongjin.\nQue una luz brillante ilumine cada uno de tus sueños en 2027.',
        cs: 'První východ slunce nového roku stoupá nad mořem v Čongdongdžinu.\nKéž jasné světlo provází každé vaše přání po celý rok.',
      },
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        pulseT0 = tTotal;
        flock.spawn(tTotal, Math.max(0.18, Math.min(0.68, u - 0.06)), Math.max(0.16, Math.min(0.45, v)));
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;
        const sunU = 0.56;
        const sunV = d.horizonY - 0.072 - 0.032 * (0.5 + 0.5 * Math.sin(tTotal * 0.16 - 0.8));
        const pAge = tTotal - pulseT0;
        const pBoost = pAge >= 0 && pAge < 2.2 ? Math.exp(-pAge * 1.4) * 0.65 : 0;

        for (let y = 0; y < H; y++) {
          const v = y / (H - 1);
          for (let x = 0; x < W; x++) {
            const u = x / (W - 1);
            const idx = y * W + x;
            const o = idx * 3;
            const mat = d.matBuf[idx];
            let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
            if (mat === 2) {
              const halo = Math.exp(-Math.hypot((u - sunU) / 0.28, (v - sunV) / 0.22) * 1.85) * (0.65 + pBoost * 0.5);
              r += halo * 120; g += halo * 72; b += halo * 22;
            } else if (mat === 1) {
              const dp = clamp01((v - d.horizonY) / (1 - d.horizonY));
              const pathW = 0.04 + dp * 0.15;
              const inPath = Math.exp(-Math.pow((u - sunU + Math.sin(y * 1.9 - tTotal * 2.8) * 0.012) / pathW, 2));
              const sh = 0.62 + 0.38 * Math.sin(y * 2.5 + tTotal * 4.2 + x * 0.12);
              const k = inPath * sh * (0.95 - dp * 0.30 + pBoost * 0.5);
              r += k * 218; g += k * 148; b += k * 56;
            }
            frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
          }
        }
        drawStars(frameRGB, d.stars, tTotal, -0.2);

        // 태양 원반
        for (let y = 0; y < Math.floor(d.horizonY * H); y++) {
          const v = y / (H - 1);
          for (let x = 0; x < W; x++) {
            const u = x / (W - 1);
            const dist = Math.hypot((u - sunU) / 0.056, (v - sunV) / 0.102);
            if (dist <= 1.0 && d.matBuf[y * W + x] === 2) {
              const o = (y * W + x) * 3;
              const core = 1 - dist * 0.30;
              frameRGB[o] = 285 * core; frameRGB[o + 1] = (232 - dist * 46) * core; frameRGB[o + 2] = (146 - dist * 68) * core;
            }
          }
        }
        addGlow(frameRGB, Math.round(sunU * (W - 1)), Math.round(sunV * (H - 1)), 255, 198, 108, 10, 0.9);
        flock.draw(frameRGB, tTotal);
      },
    };
  }

  // =========================================================================
  // 05. 경북 · 호미곶 (Homigot Hand of Harmony Sunrise)
  // =========================================================================
  function createHomigotScene() {
    let data = null;
    let pulseT0 = -10;
    const flock = createFlockSystem(0.64);

    function inHand(u, v) {
      // 손목 + 손바닥
      if (u >= 0.54 && u <= 0.65 && v >= 0.50 && v <= 0.80) return true;
      if (Math.hypot((u - 0.595) / 0.068, (v - 0.50) / 0.088) <= 1.0) return true;
      // 5개의 손가락 실루엣 (상생의 손)
      const fingers = [
        [0.520, 0.495, 0.488, 0.395, 0.015], // 엄지
        [0.548, 0.425, 0.538, 0.255, 0.015], // 검지
        [0.588, 0.415, 0.590, 0.215, 0.016], // 중지
        [0.625, 0.425, 0.638, 0.245, 0.015], // 약지
        [0.658, 0.455, 0.682, 0.320, 0.013], // 소지
      ];
      for (const [x0, y0, x1, y1, rad] of fingers) {
        const dx = x1 - x0, dy = y1 - y0;
        const len2 = dx * dx + dy * dy;
        const t = clamp01(((u - x0) * dx + (v - y0) * dy) / len2);
        const px = x0 + dx * t, py = y0 + dy * t;
        if (Math.hypot((u - px) / rad, (v - py) / (rad * 1.75)) <= 1.0) return true;
      }
      return false;
    }

    function buildAndBake() {
      const rand = makeRng(20270005);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX);
      const horizonY = 0.64;

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          if (v < horizonY) {
            [r, g, b] = sampleDawnSky(clamp01(v / horizonY));
          } else {
            mat = 1;
            const d = clamp01((v - horizonY) / (1 - horizonY));
            r = 162 - d * 124; g = 92 - d * 64; b = 78 - d * 26;
          }

          if (inHand(u, v)) {
            mat = 0;
            // 역광 청동 손 실루엣 + 가장자리 붉은 림라이트
            const edge = !inHand(u - 0.008, v) || !inHand(u + 0.008, v);
            r = edge ? 148 : 34;
            g = edge ? 92 : 28;
            b = edge ? 66 : 38;
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2]), 135);
      const stars = makeStars(rand, 18, 0.22, matBuf);
      data = { albedoRGB, matBuf, edgeGlyph, stars, horizonY };
    }

    return {
      id: 'homigot',
      num: '05/10',
      region: '경북',
      title: '경북 · 호미곶',
      titles: {
        ko: '경북 · 호미곶',
        en: 'Pohang · Homigot',
        es: 'Pohang · Homigot',
        cs: 'Pchohang · Homigot',
      },
      subtitle: '05/10 · 경북 · 호미곶',
      ambience: 'sea',
      tapSound: 'dawn',
      defaultMessage: '호미곶 바다 위 상생의 손처럼 서로를 다정히 마주 잡는 한 해,\n함께 웃고 나누는 따뜻한 날들이 이어지길 기원합니다.',
      messages: {
        ko: '호미곶 바다 위 상생의 손처럼 서로를 다정히 마주 잡는 한 해,\n함께 웃고 나누는 따뜻한 날들이 이어지길 기원합니다.',
        en: 'Like Homigot’s Hand of Harmony reaching across the winter sea,\nmay 2027 be filled with kind hands, shared laughter, and warmth.',
        es: 'Como la Mano de la Armonía en Homigot sobre el mar de invierno,\nque 2027 sea un año de cercanía, risas compartidas y afecto.',
        cs: 'Jako Ruka harmonie v Homigotu nad zimním mořem,\nkéž je rok 2027 plný blízkosti, společného smíchu a laskavosti.',
      },
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        pulseT0 = tTotal;
        flock.spawn(tTotal, Math.max(0.08, Math.min(0.65, u - 0.05)), Math.max(0.14, Math.min(0.42, v)));
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;
        const sunU = 0.42;
        const sunV = 0.48 - 0.03 * Math.sin(tTotal * 0.22);
        const pAge = tTotal - pulseT0;
        const pBoost = pAge >= 0 && pAge < 2.2 ? Math.exp(-pAge * 1.4) * 0.65 : 0;

        for (let y = 0; y < H; y++) {
          const v = y / (H - 1);
          for (let x = 0; x < W; x++) {
            const u = x / (W - 1);
            const idx = y * W + x;
            const o = idx * 3;
            const mat = d.matBuf[idx];
            let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
            if (mat === 2) {
              const halo = Math.exp(-Math.hypot((u - sunU) / 0.30, (v - sunV) / 0.26) * 1.7) * (0.72 + pBoost * 0.55);
              r += halo * 125; g += halo * 74; b += halo * 22;
            } else if (mat === 1) {
              const dp = clamp01((v - d.horizonY) / (1 - d.horizonY));
              const inPath = Math.exp(-Math.pow((u - sunU) / (0.06 + dp * 0.14), 2));
              const foam = Math.sin(y * 2.4 + tTotal * 3.8 + x * 0.18) > 0.72 ? 42 : 0;
              r += inPath * 185 + foam; g += inPath * 122 + foam * 0.85; b += inPath * 48 + foam * 0.75;
            }
            frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
          }
        }
        drawStars(frameRGB, d.stars, tTotal, -0.25);

        for (let y = 0; y < Math.floor(d.horizonY * H); y++) {
          const v = y / (H - 1);
          for (let x = 0; x < W; x++) {
            const u = x / (W - 1);
            const dist = Math.hypot((u - sunU) / 0.065, (v - sunV) / 0.118);
            if (dist <= 1.0 && d.matBuf[y * W + x] === 2) {
              const o = (y * W + x) * 3;
              const core = 1 - dist * 0.28;
              frameRGB[o] = 285 * core; frameRGB[o + 1] = (224 - dist * 52) * core; frameRGB[o + 2] = (132 - dist * 70) * core;
            }
          }
        }
        addGlow(frameRGB, Math.round(sunU * (W - 1)), Math.round(sunV * (H - 1)), 255, 192, 98, 11, 0.9);
        flock.draw(frameRGB, tTotal);
      },
    };
  }

  // =========================================================================
  // 06. 부산 · 광안대교 (Gwangan Bridge & Fireworks over Busan Sea)
  // =========================================================================
  function createGwangandaegyoScene() {
    let data = null;
    const fw = createFireworkSystem(0.64, true);

    function buildAndBake() {
      const rand = makeRng(20270006);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX);
      const seaY = 0.66;

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          const st = clamp01(v / seaY);
          r = 6 + 16 * st * st; g = 10 + 22 * st; b = 28 + 56 * st;

          // 마린시티 초고층 빌딩 스카이라인 (좌/우)
          if ((u < 0.23 || u > 0.77) && v >= 0.42 && v < seaY) {
            const bIdx = Math.floor(u * 42);
            const bTop = 0.45 + ((bIdx * 19) % 5) * 0.036;
            if (v >= bTop) {
              mat = 0; r = 20; g = 26; b = 48;
              const wl = hash2(Math.floor(u * 145), Math.floor(v * 68));
              if (wl > 0.68 && v > bTop + 0.015) {
                mat = 3;
                r = wl > 0.85 ? 250 : 122;
                g = wl > 0.85 ? 208 : 206;
                b = wl > 0.85 ? 128 : 255;
              }
            }
          }

          // 광안대교 2층 상판
          if (v >= 0.565 && v <= 0.592) {
            mat = 3; r = 132; g = 196; b = 250;
            if (v > 0.576 && v < 0.582) { r = 248; g = 212; b = 128; }
          }

          // 광안대교 다이아몬드 주탑 2개
          for (const tx of [0.31, 0.69]) {
            const inLeg =
              v >= 0.34 && v <= seaY &&
              (Math.abs(Math.abs(u - tx) - 0.014) <= 0.005);
            const cross =
              v >= 0.34 && v <= 0.58 && Math.abs(u - tx) <= 0.016 &&
              (Math.abs(v - 0.36) < 0.009 || Math.abs(v - 0.45) < 0.008 || Math.abs(v - 0.53) < 0.008);
            if (inLeg || cross) {
              mat = 3; r = 242; g = 232; b = 208;
            }
          }

          // 현수교 케이블 곡선
          const span = Math.abs(u - 0.50);
          let cabV = 99;
          if (span <= 0.19) {
            const t = span / 0.19;
            cabV = 0.56 - (0.56 - 0.355) * t * t;
          } else if (span <= 0.40) {
            const t = (span - 0.19) / 0.21;
            cabV = 0.355 + (0.565 - 0.355) * t * 0.85;
          }
          if (Math.abs(v - cabV) < 0.007) {
            mat = 3; r = 255; g = 210; b = 128;
          }
          if (v > cabV && v < 0.565 && Math.abs(Math.sin(u * 140)) < 0.14) {
            mat = 3; r = 138; g = 186; b = 245;
          }

          // 부산 밤바다
          if (v >= seaY) {
            mat = 1;
            const d = clamp01((v - seaY) / (1 - seaY));
            r = 8 + 10 * (1 - d); g = 14 + 18 * (1 - d); b = 36 + 34 * (1 - d);
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2, 3]), 145);
      const stars = makeStars(rand, 48, 0.42, matBuf);
      data = { albedoRGB, matBuf, edgeGlyph, stars, seaY };
    }

    return {
      id: 'gwangandaegyo',
      num: '06/10',
      region: '부산',
      title: '부산 · 광안대교',
      titles: {
        ko: '부산 · 광안대교',
        en: 'Busan · Gwangan Bridge',
        es: 'Busan · Puente Gwangan',
        cs: 'Pusan · Most Gwangan',
      },
      subtitle: '06/10 · 부산 · 광안대교',
      ambience: 'city',
      tapSound: 'firework',
      defaultMessage: '광안리 밤바다를 물들이는 찬란한 불꽃처럼,\n새해에는 가슴 설레는 기쁨과 행운이 넘실대길 바랍니다.',
      messages: {
        ko: '광안리 밤바다를 물들이는 찬란한 불꽃처럼,\n새해에는 가슴 설레는 기쁨과 행운이 넘실대길 바랍니다.',
        en: 'Like dazzling fireworks reflecting across Gwangalli Bay,\nmay thrilling joy and good fortune overflow throughout your new year.',
        es: 'Como los fuegos artificiales reflejados en la bahía de Gwangalli,\nque tu nuevo año rebose de alegría emocionante y buena fortuna.',
        cs: 'Jako oslnivý ohňostroj nad zálivem Gwangalli,\nkéž vás v novém roce provází radostné nadšení a spousta štěstí.',
      },
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        fw.burst(u, v, tTotal);
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;
        const wave = 0.5 + 0.5 * Math.sin(tTotal * 1.4);

        for (let y = 0; y < H; y++) {
          const v = y / (H - 1);
          const rw = 0.60 + 0.40 * Math.sin(y * 1.85 + tTotal * 3.4);
          for (let x = 0; x < W; x++) {
            const u = x / (W - 1);
            const idx = y * W + x;
            const o = idx * 3;
            const mat = d.matBuf[idx];
            let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
            if (mat === 1) {
              const dp = clamp01((v - d.seaY) / (1 - d.seaY));
              const bridgeGlow = Math.exp(-Math.pow((u - 0.50) / 0.34, 2)) * (1 - dp * 0.62) * rw;
              const twL = Math.exp(-Math.pow((u - 0.31) / 0.04, 2)) * (1 - dp * 0.5) * rw;
              const twR = Math.exp(-Math.pow((u - 0.69) / 0.04, 2)) * (1 - dp * 0.5) * rw;
              r += bridgeGlow * (45 + wave * 35) + (twL + twR) * 140;
              g += bridgeGlow * (68 + wave * 20) + (twL + twR) * 124;
              b += bridgeGlow * (110 + wave * 30) + (twL + twR) * 86;
            }
            frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
          }
        }
        drawStars(frameRGB, d.stars, tTotal);
        addGlow(frameRGB, Math.round(W * 0.31), Math.round(H * 0.36), 255, 224, 150, 5, 0.9);
        addGlow(frameRGB, Math.round(W * 0.69), Math.round(H * 0.36), 255, 224, 150, 5, 0.9);
        fw.updateAndDraw(frameRGB, tTotal, d.matBuf, 1.45);
      },
    };
  }

  // =========================================================================
  // 07. 경북 · 경주 동궁과 월지 (Gyeongju Wolji Pond Reflection & Lanterns)
  // =========================================================================
  function createWoljiScene() {
    let data = null;
    const lanterns = createLanternSystem();
    let seeded = false;

    function buildAndBake() {
      const rand = makeRng(20270007);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX);
      const pondY = 0.585;

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          const st = clamp01(v / pondY);
          r = 7 + 16 * st; g = 11 + 20 * st; b = 28 + 46 * st;

          // 보름달 (우상단)
          const md = Math.hypot((u - 0.82) / 0.032, (v - 0.19) / 0.058);
          if (md <= 1.0) { r = 255; g = 248; b = 212; }
          else if (md < 3.2) {
            const mh = Math.exp(-md * 0.9) * 0.32;
            r += mh * 95; g += mh * 98; b += mh * 126;
          }

          // 신라 연못가 석축과 언덕
          if (v >= pondY - 0.035 && v < pondY) {
            mat = 0; r = 38; g = 34; b = 36;
          }

          // 3개의 황금빛 신라 누각 (중앙 임해전, 좌/우 누각)
          const pavs = [
            [0.24, 0.48, 0.11, 0.06],
            [0.50, 0.42, 0.16, 0.09],
            [0.73, 0.49, 0.10, 0.055],
          ];
          for (const [cx, topY, bw, rh] of pavs) {
            if (u >= cx - bw * 0.65 && u <= cx + bw * 0.65 && v >= topY + rh && v <= pondY - 0.015) {
              mat = 0;
              const col = Math.abs(Math.sin((u - cx) * 145)) < 0.25;
              if (col) { r = 138; g = 52; b = 36; }
              else { mat = 3; r = 242; g = 188; b = 96; }
            }
            if (inCurvedRoof(u, v, cx, topY, topY + rh + 0.02, bw * 0.42, bw * 0.88, 0.035)) {
              mat = 0; r = 56; g = 52; b = 60;
              if (v > topY + rh) { r = 184; g = 140; b = 74; } // 처마 밑 반사광
            }
          }

          // 좌/우 수양버들 실루엣
          for (const wx of [0.06, 0.94]) {
            if (Math.hypot((u - wx) / 0.08, (v - 0.45) / 0.14) <= 1.0) {
              mat = 0; r = 14; g = 22; b = 32;
            }
          }

          // 잔잔한 월지 연못 (거울 반사)
          if (v >= pondY) {
            mat = 1;
            const refV = pondY - (v - pondY) * 0.85;
            const ry = Math.max(0, Math.min(H - 1, Math.round(refV * (H - 1))));
            const ro = (ry * W + x) * 3;
            const wob = 0.68 + 0.22 * Math.sin(y * 2.2);
            r = albedoRGB[ro] * 0.62 * wob;
            g = albedoRGB[ro + 1] * 0.60 * wob;
            b = albedoRGB[ro + 2] * 0.68 * wob + 10;
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2, 3]), 136);
      const stars = makeStars(rand, 52, 0.42, matBuf);
      data = { albedoRGB, matBuf, edgeGlyph, stars, pondY };
    }

    return {
      id: 'wolji',
      num: '07/10',
      region: '경북',
      title: '경북 · 경주 동궁과 월지',
      titles: {
        ko: '경북 · 경주 동궁과 월지',
        en: 'Gyeongju · Wolji Pond',
        es: 'Gyeongju · Estanque Wolji',
        cs: 'Kjongdžu · Jezírko Woldži',
      },
      subtitle: '07/10 · 경북 · 경주 동궁과 월지',
      ambience: 'quiet',
      tapSound: 'lantern',
      defaultMessage: '천 년의 밤을 비추는 월지의 잔잔한 물결처럼,\n새해에도 흔들림 없는 평온과 고운 인연이 오래 머물길 바랍니다.',
      messages: {
        ko: '천 년의 밤을 비추는 월지의 잔잔한 물결처럼,\n새해에도 흔들림 없는 평온과 고운 인연이 오래 머물길 바랍니다.',
        en: 'Like Wolji Pond mirroring golden eaves through a thousand nights,\nmay steady peace and cherished bonds stay with you all year.',
        es: 'Como el estanque Wolji reflejando la luz tras mil años,\nque la serenidad firme y los buenos afectos te acompañen siempre.',
        cs: 'Jako hladina jezírka Woldži zrcadlící světla po tisíc nocí,\nkéž s vámi zůstává tichý klid a krásná přátelství.',
      },
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        lanterns.spawn(u, Math.min(0.55, Math.max(0.28, v)), tTotal);
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;
        if (!seeded) { seeded = true; lanterns.seed(tTotal, 4); }

        for (let y = 0; y < H; y++) {
          const rip = y >= Math.floor(d.pondY * H) ? 0.80 + 0.20 * Math.sin(y * 1.9 + tTotal * 2.8) : 1.0;
          for (let x = 0; x < W; x++) {
            const idx = y * W + x;
            const o = idx * 3;
            frameRGB[o] = d.albedoRGB[o] * rip;
            frameRGB[o + 1] = d.albedoRGB[o + 1] * rip;
            frameRGB[o + 2] = d.albedoRGB[o + 2] * rip;
          }
        }
        drawStars(frameRGB, d.stars, tTotal);
        const pulse = 0.88 + 0.12 * Math.sin(tTotal * 1.8);
        addGlow(frameRGB, Math.round(W * 0.50), Math.round(H * 0.53), 235 * pulse, 178 * pulse, 84 * pulse, 10, 0.55);
        addGlow(frameRGB, Math.round(W * 0.24), Math.round(H * 0.55), 210 * pulse, 158 * pulse, 74 * pulse, 6, 0.45);
        addGlow(frameRGB, Math.round(W * 0.73), Math.round(H * 0.55), 210 * pulse, 158 * pulse, 74 * pulse, 6, 0.45);
        lanterns.draw(frameRGB, tTotal, d.pondY);
      },
    };
  }

  // =========================================================================
  // 08. 전북 · 전주 한옥마을 (Jeonju Hanok Village Snow & Lanterns)
  // =========================================================================
  function createJeonjuScene() {
    let data = null;
    const lanterns = createLanternSystem();
    let seeded = false;

    function buildAndBake() {
      const rand = makeRng(20270008);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX);

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          const st = clamp01(v / 0.75);
          r = 10 + 18 * st; g = 14 + 22 * st; b = 34 + 48 * st;

          // 눈 쌓인 골목 바닥
          if (v >= 0.79) {
            mat = 1;
            const grain = noise2(u * 40, v * 48) * 14;
            r = 132 + grain; g = 142 + grain; b = 168 + grain;
          }

          // 겹겹이 이어지는 한옥 기와집들
          const houses = [
            { cx: 0.16, top: 0.48, bw: 0.19, wallBot: 0.79 },
            { cx: 0.52, top: 0.44, bw: 0.24, wallBot: 0.80 },
            { cx: 0.85, top: 0.49, bw: 0.18, wallBot: 0.79 },
          ];
          for (const h of houses) {
            if (u >= h.cx - h.bw * 0.72 && u <= h.cx + h.bw * 0.72 && v >= h.top + 0.13 && v <= h.wallBot) {
              mat = 0;
              // 황토 담장 & 나무 기둥
              const col = Math.abs(Math.sin((u - h.cx) * 58)) < 0.16;
              r = col ? 78 : 118; g = col ? 48 : 88; b = col ? 34 : 66;
              // 따뜻한 창호지 문
              const winX = Math.abs((u - h.cx)) > 0.025 && Math.abs((u - h.cx)) < h.bw * 0.56;
              if (winX && v >= h.top + 0.16 && v <= h.wallBot - 0.05) {
                const grid = Math.abs(Math.sin(u * 190)) < 0.14 || Math.abs(Math.sin(v * 110)) < 0.14;
                if (!grid) { mat = 3; r = 248; g = 198; b = 104; }
                else { r = 64; g = 38; b = 26; }
              }
            }
            if (inCurvedRoof(u, v, h.cx, h.top, h.top + 0.145, h.bw * 0.46, h.bw * 0.96, 0.042)) {
              mat = 0;
              const snow = v < h.top + 0.072;
              const tile = 0.82 + 0.18 * Math.sin(u * 210);
              r = snow ? 210 : 48 * tile; g = snow ? 222 : 52 * tile; b = snow ? 240 : 66 * tile;
            }
          }

          // 처마 아래 청사초롱
          for (const lx of [0.27, 0.39, 0.65, 0.77]) {
            if (Math.hypot((u - lx) / 0.011, (v - 0.615) / 0.022) <= 1.0) {
              mat = 3; r = v < 0.615 ? 255 : 108; g = v < 0.615 ? 92 : 168; b = v < 0.615 ? 78 : 255;
            }
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2, 3]), 136);
      const stars = makeStars(rand, 52, 0.42, matBuf);
      const snow = makeSnow(rand, 64);
      data = { albedoRGB, matBuf, edgeGlyph, stars, snow };
    }

    return {
      id: 'jeonju',
      num: '08/10',
      region: '전북',
      title: '전북 · 전주 한옥마을',
      titles: {
        ko: '전북 · 전주 한옥마을',
        en: 'Jeonju · Hanok Village',
        es: 'Jeonju · Aldea Hanok',
        cs: 'Čondžu · Vesnice Hanok',
      },
      subtitle: '08/10 · 전북 · 전주 한옥마을',
      ambience: 'quiet',
      tapSound: 'lantern',
      defaultMessage: '눈 내린 한옥 처마 아래 따스한 불빛이 번지듯,\n올 한 해 감사했던 마음을 담아 포근하고 복된 새해를 기원합니다.',
      messages: {
        ko: '눈 내린 한옥 처마 아래 따스한 불빛이 번지듯,\n올 한 해 감사했던 마음을 담아 포근하고 복된 새해를 기원합니다.',
        en: 'Like warm lantern light glowing beneath snowy hanok eaves,\nwith gratitude for this year, wishing you a cozy and blessed 2027.',
        es: 'Como la luz cálida bajo los aleros nevados de los hanok,\ncon gratitud por este año, te deseo un 2027 acogedor y dichoso.',
        cs: 'Jako hřejivé světlo pod zasněženými střechami domů hanok,\ns vděčností za uplynulý rok vám přeji útulný a šťastný rok 2027.',
      },
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        lanterns.spawn(u, Math.min(0.46, Math.max(0.24, v)), tTotal);
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;
        if (!seeded) { seeded = true; lanterns.seed(tTotal, 3); }
        frameRGB.set(d.albedoRGB);
        drawStars(frameRGB, d.stars, tTotal);

        const flick = 0.88 + 0.12 * Math.sin(tTotal * 4.1);
        for (const lx of [0.27, 0.39, 0.65, 0.77]) {
          addGlow(frameRGB, Math.round(W * lx), Math.round(H * 0.615), 255 * flick, 152 * flick, 82 * flick, 4, 0.75);
        }
        lanterns.draw(frameRGB, tTotal);
        drawSnow(frameRGB, d.snow, tTotal, d.matBuf, false);
      },
    };
  }

  // =========================================================================
  // 09. 전남 · 여수 밤바다 (Yeosu Dolsan Bridge & Cable Car)
  // =========================================================================
  function createYeosuScene() {
    let data = null;
    const fw = createFireworkSystem(0.66, true);

    function buildAndBake() {
      const rand = makeRng(20270009);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX);
      const seaY = 0.67;

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          const st = clamp01(v / seaY);
          r = 8 + 20 * st; g = 10 + 18 * st; b = 30 + 54 * st;

          // 돌산·자산공원 어두운 해안 능선
          const shore = 0.56 - 0.14 * Math.exp(-Math.pow((u - 0.08) / 0.14, 2)) - 0.15 * Math.exp(-Math.pow((u - 0.94) / 0.14, 2));
          if (v >= shore && v < seaY) {
            mat = 0; r = 20; g = 22; b = 38;
            if (v > 0.52) {
              const wl = hash2(Math.floor(u * 120), Math.floor(v * 58));
              if (wl > 0.84) { mat = 3; r = 250; g = 198; b = 112; }
            }
          }

          // 돌산대교 상판
          if (v >= 0.595 && v <= 0.618) {
            mat = 3; r = 235; g = 140; b = 210;
          }

          // 돌산대교 사장교 주탑 2개 & 부채꼴 케이블
          for (const tx of [0.33, 0.67]) {
            if (Math.abs(u - tx) <= 0.011 && v >= 0.34 && v <= seaY) {
              mat = 3; r = 255; g = 116; b = 148;
            }
            if (v >= 0.35 && v < 0.60 && Math.abs(u - tx) < 0.18) {
              const dy = v - 0.355;
              const dx = Math.abs(u - tx);
              if (dx > 0.008 && Math.abs(dy / Math.max(0.01, dx) - 1.55) < 0.15) {
                mat = 3; r = 248; g = 178; b = 120;
              }
              if (dx > 0.008 && Math.abs(dy / Math.max(0.01, dx) - 2.35) < 0.16) {
                mat = 3; r = 118; g = 216; b = 255;
              }
            }
          }

          // 여수 밤바다
          if (v >= seaY) {
            mat = 1;
            const d = clamp01((v - seaY) / (1 - seaY));
            r = 12 + 10 * (1 - d); g = 14 + 14 * (1 - d); b = 38 + 30 * (1 - d);
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2, 3]), 145);
      const stars = makeStars(rand, 54, 0.42, matBuf);
      data = { albedoRGB, matBuf, edgeGlyph, stars, seaY };
    }

    return {
      id: 'yeosu',
      num: '09/10',
      region: '전남',
      title: '전남 · 여수 밤바다',
      titles: {
        ko: '전남 · 여수 밤바다',
        en: 'Yeosu · Night Sea',
        es: 'Yeosu · Mar Nocturno',
        cs: 'Josu · Noční moře',
      },
      subtitle: '09/10 · 전남 · 여수 밤바다',
      ambience: 'sea',
      tapSound: 'firework',
      defaultMessage: '여수 밤바다의 은은한 불빛과 잔잔한 파도처럼,\n당신의 새해가 낭만과 다정한 순간들로 채워지길 바랍니다.',
      messages: {
        ko: '여수 밤바다의 은은한 불빛과 잔잔한 파도처럼,\n당신의 새해가 낭만과 다정한 순간들로 채워지길 바랍니다.',
        en: 'Like the soft lights and gentle waves of Yeosu’s night sea,\nmay your new year be filled with wonder and tender moments.',
        es: 'Como las luces suaves y olas tranquilas del mar nocturno de Yeosu,\nque tu año nuevo se llene de encanto y momentos entrañables.',
        cs: 'Jako jemná světla a klidné vlny nočního moře v Josu,\nkéž je váš nový rok plný kouzelných a něžných okamžiků.',
      },
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        fw.burst(u, v, tTotal);
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;
        const hueWave = 0.5 + 0.5 * Math.sin(tTotal * 0.9);

        for (let y = 0; y < H; y++) {
          const v = y / (H - 1);
          const rw = 0.62 + 0.38 * Math.sin(y * 1.9 + tTotal * 3.1);
          for (let x = 0; x < W; x++) {
            const u = x / (W - 1);
            const idx = y * W + x;
            const o = idx * 3;
            const mat = d.matBuf[idx];
            let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
            if (mat === 1) {
              const dp = clamp01((v - d.seaY) / (1 - d.seaY));
              const tw = (Math.exp(-Math.pow((u - 0.33) / 0.06, 2)) + Math.exp(-Math.pow((u - 0.67) / 0.06, 2))) * (1 - dp * 0.55) * rw;
              r += tw * (135 + hueWave * 60);
              g += tw * (82 + (1 - hueWave) * 70);
              b += tw * 138;
            }
            frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
          }
        }
        drawStars(frameRGB, d.stars, tTotal);

        // 하늘 위를 오가는 해상 케이블카 캐빈 2대
        for (let i = 0; i < 2; i++) {
          const cp = (tTotal * 0.045 + i * 0.5) % 1.0;
          const cu = i === 0 ? 0.14 + cp * 0.72 : 0.86 - cp * 0.72;
          const cv = 0.38 + Math.sin(cp * Math.PI) * 0.025;
          addGlow(frameRGB, Math.round(cu * (W - 1)), Math.round(cv * (H - 1)), 255, 224, 150, 2, 0.9);
        }

        fw.updateAndDraw(frameRGB, tTotal, d.matBuf, 2.2);
      },
    };
  }

  // =========================================================================
  // 10. 제주 · 성산일출봉 (Jeju Seongsan Ilchulbong Sunrise)
  // =========================================================================
  function createSeongsanScene() {
    let data = null;
    let pulseT0 = -10;
    const flock = createFlockSystem(0.66);

    function buildAndBake() {
      const rand = makeRng(20270010);
      const albedoRGB = new Float32Array(N_PIX * 3);
      const matBuf = new Uint8Array(N_PIX);
      const horizonY = 0.66;

      for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        for (let x = 0; x < W; x++) {
          const u = x / (W - 1);
          const idx = y * W + x;
          let mat = 2;
          let r = 0, g = 0, b = 0;

          if (v < horizonY) {
            [r, g, b] = sampleDawnSky(clamp01(v / horizonY));
          } else {
            mat = 1;
            const d = clamp01((v - horizonY) / (1 - horizonY));
            r = 160 - d * 124; g = 92 - d * 64; b = 78 - d * 28;
          }

          // 성산일출봉 (왕관 모양의 웅장한 화산 분화구 실루엣)
          const dx = Math.abs(u - 0.37);
          let coneH = horizonY;
          if (dx < 0.25) {
            const p = dx / 0.25;
            const rim = 0.32 + 0.022 * Math.sin((u - 0.37) * 58) - 0.015 * Math.cos((u - 0.37) * 95);
            coneH = p < 0.42 ? rim : rim + Math.pow((p - 0.42) / 0.58, 1.2) * (horizonY - rim);
          }
          if (v >= coneH && v < horizonY) {
            mat = 0;
            const cliff = Math.abs(Math.sin((u - 0.37) * 85)) < 0.22;
            const rimGlow = (v - coneH) < 0.022 && u > 0.37;
            r = rimGlow ? 176 : cliff ? 46 : 30;
            g = rimGlow ? 104 : cliff ? 36 : 28;
            b = rimGlow ? 76 : cliff ? 44 : 42;
          }

          // 앞쪽 제주 현무암 해안 바위
          if (v > 0.80 + 0.03 * Math.sin(u * 14) + 0.02 * Math.cos(u * 33)) {
            mat = 0; r = 20; g = 20; b = 28;
          }

          const o = idx * 3;
          albedoRGB[o] = r; albedoRGB[o + 1] = g; albedoRGB[o + 2] = b;
          matBuf[idx] = mat;
        }
      }

      const edgeGlyph = computeEdges(albedoRGB, matBuf, new Set([1, 2]), 145);
      const stars = makeStars(rand, 22, 0.24, matBuf);
      data = { albedoRGB, matBuf, edgeGlyph, stars, horizonY };
    }

    return {
      id: 'seongsan',
      num: '10/10',
      region: '제주',
      title: '제주 · 성산일출봉',
      titles: {
        ko: '제주 · 성산일출봉',
        en: 'Jeju · Seongsan Peak',
        es: 'Jeju · Pico Seongsan',
        cs: 'Čedžu · Seongsan',
      },
      subtitle: '10/10 · 제주 · 성산일출봉',
      ambience: 'sea',
      tapSound: 'dawn',
      defaultMessage: '성산일출봉 위로 힘차게 솟아오르는 새해 첫 빛처럼,\n2027년에는 건강과 새로운 희망이 가득 피어나길 응원합니다.',
      messages: {
        ko: '성산일출봉 위로 힘차게 솟아오르는 새해 첫 빛처럼,\n2027년에는 건강과 새로운 희망이 가득 피어나길 응원합니다.',
        en: 'Like the bold first light rising beside Seongsan Ilchulbong,\nmay 2027 bloom with good health and fresh hope every day.',
        es: 'Como la primera luz que emerge junto a Seongsan Ilchulbong,\nque 2027 florezca con salud y nuevas esperanzas para ti.',
        cs: 'Jako první paprsky vycházející u sopečného štítu Seongsan,\nkéž rok 2027 rozkvete zdravím a novou nadějí.',
      },
      ensureReady() { if (!data) buildAndBake(); return data; },
      onTap(u, v, tTotal) {
        pulseT0 = tTotal;
        flock.spawn(tTotal, Math.max(0.10, Math.min(0.68, u - 0.06)), Math.max(0.16, Math.min(0.42, v)));
        return true;
      },
      renderDynamic(frameRGB, st) {
        const d = data || buildAndBake() || data;
        const { tTotal } = st;
        const sunU = 0.72;
        const sunV = d.horizonY - 0.088 - 0.028 * Math.sin(tTotal * 0.16 - 0.5);
        const pAge = tTotal - pulseT0;
        const pBoost = pAge >= 0 && pAge < 2.2 ? Math.exp(-pAge * 1.4) * 0.65 : 0;

        for (let y = 0; y < H; y++) {
          const v = y / (H - 1);
          for (let x = 0; x < W; x++) {
            const u = x / (W - 1);
            const idx = y * W + x;
            const o = idx * 3;
            const mat = d.matBuf[idx];
            let r = d.albedoRGB[o], g = d.albedoRGB[o + 1], b = d.albedoRGB[o + 2];
            if (mat === 2) {
              const halo = Math.exp(-Math.hypot((u - sunU) / 0.28, (v - sunV) / 0.24) * 1.8) * (0.7 + pBoost * 0.5);
              r += halo * 124; g += halo * 72; b += halo * 24;
            } else if (mat === 1) {
              const dp = clamp01((v - d.horizonY) / (1 - d.horizonY));
              const inPath = Math.exp(-Math.pow((u - sunU) / (0.045 + dp * 0.14), 2));
              const sh = 0.62 + 0.38 * Math.sin(y * 2.5 + tTotal * 4.0 + x * 0.15);
              const k = inPath * sh * (0.95 - dp * 0.28 + pBoost * 0.5);
              r += k * 218; g += k * 146; b += k * 56;
            }
            frameRGB[o] = r; frameRGB[o + 1] = g; frameRGB[o + 2] = b;
          }
        }
        drawStars(frameRGB, d.stars, tTotal, -0.22);

        for (let y = 0; y < Math.floor(d.horizonY * H); y++) {
          const v = y / (H - 1);
          for (let x = 0; x < W; x++) {
            const u = x / (W - 1);
            const dist = Math.hypot((u - sunU) / 0.056, (v - sunV) / 0.102);
            if (dist <= 1.0 && d.matBuf[y * W + x] === 2) {
              const o = (y * W + x) * 3;
              const core = 1 - dist * 0.28;
              frameRGB[o] = 285 * core; frameRGB[o + 1] = (228 - dist * 48) * core; frameRGB[o + 2] = (140 - dist * 68) * core;
            }
          }
        }
        addGlow(frameRGB, Math.round(sunU * (W - 1)), Math.round(sunV * (H - 1)), 255, 198, 108, 10, 0.9);
        flock.draw(frameRGB, tTotal);
      },
    };
  }

  function createScenes() {
    return [
      createHangangScene(),
      createNamsanScene(),
      createGyeongbokgungScene(),
      createJeongdongjinScene(),
      createHomigotScene(),
      createGwangandaegyoScene(),
      createWoljiScene(),
      createJeonjuScene(),
      createYeosuScene(),
      createSeongsanScene(),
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
