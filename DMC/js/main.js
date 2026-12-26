/**
 * Sangam DMC 3D Cybertruck Driving Simulator — Main Application Orchestrator
 * Real 1,447 Sangam OSM buildings + Pixel-accurate 40-edge Korean road network + 11 working 4-lens Korean traffic signals
 * + Articulated Seoul buses/taxis/cars/AREX train + Live Three.js Cybertruck 3D rig + PC/Mobile racing HUD.
 */
import * as THREE from 'three';
import { WORLD } from '../data/world-data.js';
import { SANGAM_SPAWNS } from '../data/sangam-roads.js';
import { resolveBuildingCollision } from './geo-utils.js';
import { createProceduralTextures } from './textures.js';
import { buildGeneralBuildings } from './buildings.js';
import { buildSignatureLandmarks } from './landmarks.js';
import { buildTerrainRoadsAndSignals } from './terrain-roads-signals.js';
import { buildSangamFoliage } from './foliage.js';
import { createCybertruckRig, CybertruckAudio, CYBERTRUCK_WRAPS } from './cybertruck.js';
import { buildAITraffic } from './ai-traffic.js';
import { createVehicleController } from './vehicle-physics.js';
import { createMinimap } from './minimap-hud.js';
import { loadLiveVWorldRoadNetwork } from './vworld-road-loader.js';

const IS_MOBILE = window.matchMedia('(max-width: 820px)').matches || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
const PROFILE = {
  isMobile: IS_MOBILE,
  maxDpr: IS_MOBILE ? 1.35 : 1.85,
  shadowSize: IS_MOBILE ? 1024 : 2048,
};

// =========================================================================
// Time-of-Day Presets (Day / Sunset / Night)
// =========================================================================
const TIME_PRESETS = {
  day: {
    label: '낮',
    skyTop: 0x2563eb,
    skyHorizon: 0xbfe3ff,
    groundColor: 0x4b5563,
    fogColor: 0xc5e1f7,
    fogNear: 320,
    fogFar: 1380,
    sunColor: 0xfff8eb,
    sunIntensity: 2.35,
    sunPos: [210, 290, 140],
    hemiSky: 0xc8e5ff,
    hemiGround: 0x5c6470,
    hemiIntensity: 1.05,
    exposure: 1.12,
    nightFactor: 0.0,
    windowEmissive: 0.0,
  },
  sunset: {
    label: '노을',
    skyTop: 0x243463,
    skyHorizon: 0xf97316,
    groundColor: 0x3b3042,
    fogColor: 0xe2996d,
    fogNear: 280,
    fogFar: 1280,
    sunColor: 0xffb36b,
    sunIntensity: 2.35,
    sunPos: [-260, 125, 190],
    hemiSky: 0xffc699,
    hemiGround: 0x5c4a66,
    hemiIntensity: 1.25,
    exposure: 1.28,
    nightFactor: 0.48,
    windowEmissive: 0.52,
  },
  night: {
    label: '야간',
    skyTop: 0x060b18,
    skyHorizon: 0x16284d,
    groundColor: 0x11192e,
    fogColor: 0x101c36,
    fogNear: 240,
    fogFar: 1120,
    sunColor: 0x9ec0ff,
    sunIntensity: 0.92,
    sunPos: [-160, 220, -140],
    hemiSky: 0x4c6fa8,
    hemiGround: 0x24324d,
    hemiIntensity: 0.95,
    exposure: 1.35,
    nightFactor: 1.0,
    windowEmissive: 1.25,
  },
};

function createSkyDome(scene) {
  const skyUniforms = {
    topColor: { value: new THREE.Color(TIME_PRESETS.day.skyTop) },
    horizonColor: { value: new THREE.Color(TIME_PRESETS.day.skyHorizon) },
    groundColor: { value: new THREE.Color(TIME_PRESETS.day.groundColor) },
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 groundColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = h >= 0.0
          ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(horizonColor, groundColor, clamp(-h * 3.0, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(2400, 24, 16), skyMat);
  scene.add(skyDome);
  return { skyDome, skyUniforms };
}

function updateLoading(pct, text) {
  const bar = document.getElementById('loadingBar');
  const msg = document.getElementById('loadingText');
  if (bar) bar.style.width = `${pct}%`;
  if (msg && text) msg.textContent = text;
}

function hideLoading() {
  const el = document.getElementById('loadingOverlay');
  if (el) {
    el.classList.add('is-hidden');
    setTimeout(() => el.remove(), 420);
  }
}

async function boot() {
  updateLoading(14, '3D 렌더링 엔진 초기화 중...');

  const canvas = document.getElementById('dmcCanvas');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !IS_MOBILE,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PROFILE.maxDpr));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = TIME_PRESETS.day.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = IS_MOBILE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(TIME_PRESETS.day.fogColor, TIME_PRESETS.day.fogNear, TIME_PRESETS.day.fogFar);

  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.35, 2900);

  // Sky Dome + PMREM Environment Map so Cybertruck stainless steel reflects sky crisply!
  const { skyDome, skyUniforms } = createSkyDome(scene);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;

  function rebuildEnvMap() {
    const envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(skyDome.geometry, skyDome.material);
    envScene.add(envSky);
    const nextRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = nextRT.texture;
    if (envRT) envRT.dispose();
    envRT = nextRT;
  }

  // Lighting: Hemisphere + Texel-snapped Directional Sun centered on Cybertruck
  const hemiLight = new THREE.HemisphereLight(TIME_PRESETS.day.hemiSky, TIME_PRESETS.day.hemiGround, TIME_PRESETS.day.hemiIntensity);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(TIME_PRESETS.day.sunColor, TIME_PRESETS.day.sunIntensity);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(PROFILE.shadowSize, PROFILE.shadowSize);
  const shadowSpan = IS_MOBILE ? 95 : 155;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.camera.near = 15;
  sunLight.shadow.camera.far = 650;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);
  scene.add(sunLight.target);

  updateLoading(32, '상암 DMC 고해상도 건물 PBR 텍스처 생성 중...');
  const textures = createProceduralTextures(renderer, PROFILE);

  updateLoading(48, '실제 상암 도로망 · 차선 · 11개 한국식 신호등 구축 중...');
  const minimapCanvas = document.getElementById('minimapCanvas');
  let minimap = null;
  let buildingsRef = null;

  const roadWorld = buildTerrainRoadsAndSignals(scene, renderer, {
    isMobile: IS_MOBILE,
    onSatelliteLoaded(satImg) {
      if (minimap) minimap.setSatelliteImage(satImg);
      if (buildingsRef) {
        const roofSat = new THREE.Texture(satImg);
        roofSat.flipY = false;
        roofSat.colorSpace = THREE.SRGBColorSpace;
        roofSat.needsUpdate = true;
        buildingsRef.setSatelliteTexture(roofSat);
      }
    },
  });

  updateLoading(64, '1,447개 상암 건물 · MBC/SBS/YTN/CJ ENM 랜드마크 배치 중...');
  const placeholderRoofTex = new THREE.DataTexture(new Uint8Array([140, 146, 155, 255]), 1, 1);
  placeholderRoofTex.needsUpdate = true;
  buildingsRef = buildGeneralBuildings(textures, placeholderRoofTex, PROFILE);
  scene.add(buildingsRef.group);

  const landmarks = buildSignatureLandmarks(textures);
  scene.add(landmarks.group);

  buildSangamFoliage(scene, { isMobile: IS_MOBILE });

  updateLoading(80, '사이버트럭 3D 리그 · 서울 AI 버스/택시 교통 연결 중...');
  const cybertruck = createCybertruckRig(IS_MOBILE);
  scene.add(cybertruck.group);
  const audio = new CybertruckAudio();

  const aiTraffic = buildAITraffic(scene, {
    isMobile: IS_MOBILE,
    getSignalState: roadWorld.getSignalState,
    getRoadSurfaceElev: roadWorld.getRoadSurfaceElev,
  });

  // Impact & Toast UI helpers
  const impactFlashEl = document.getElementById('impactFlash');
  const toastEl = document.getElementById('toastAlert');
  let toastTimer = null;

  function showToast(msg, variant = 'info') {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.dataset.variant = variant;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2600);
  }

  function triggerImpactFlash(strength) {
    if (!impactFlashEl) return;
    impactFlashEl.style.opacity = String(Math.min(0.85, 0.3 + strength * 0.55));
    clearTimeout(impactFlashEl._t);
    impactFlashEl._t = setTimeout(() => {
      impactFlashEl.style.opacity = '0';
    }, 140);
  }

  const initialSpawn = SANGAM_SPAWNS[0];
  const controller = createVehicleController({
    camera,
    domElement: canvas,
    cybertruckRig: cybertruck,
    audio,
    initialSpawn,
    getRoadSurfaceElev: roadWorld.getRoadSurfaceElev,
    aiTraffic,
    onImpact: (strength) => {
      triggerImpactFlash(strength);
      if (strength > 0.32) showToast('💥 건물/차량 충돌! 벽면을 따라 주행하세요', 'warn');
    },
  });

  // Initialize Minimap
  minimap = createMinimap(minimapCanvas, {
    isMobile: IS_MOBILE,
    onTeleport(tx, tz) {
      const safe = resolveBuildingCollision(tx, tz, 2.8);
      controller.snapToSpawn({ x: safe.x, z: safe.z, yaw: controller.state.yaw });
      showToast('📍 미니맵 위치로 사이버트럭을 이동했습니다', 'info');
    },
  });

  // =========================================================================
  // Time-of-Day Switcher
  // =========================================================================
  let currentTimeMode = 'day';
  let currentSunDir = new THREE.Vector3(...TIME_PRESETS.day.sunPos);

  function applyTimeOfDay(mode) {
    const p = TIME_PRESETS[mode] || TIME_PRESETS.day;
    currentTimeMode = mode;
    skyUniforms.topColor.value.setHex(p.skyTop);
    skyUniforms.horizonColor.value.setHex(p.skyHorizon);
    skyUniforms.groundColor.value.setHex(p.groundColor);
    scene.fog.color.setHex(p.fogColor);
    scene.fog.near = p.fogNear;
    scene.fog.far = p.fogFar;
    sunLight.color.setHex(p.sunColor);
    sunLight.intensity = p.sunIntensity;
    currentSunDir.set(...p.sunPos);
    hemiLight.color.setHex(p.hemiSky);
    hemiLight.groundColor.setHex(p.hemiGround);
    hemiLight.intensity = p.hemiIntensity;
    renderer.toneMappingExposure = p.exposure;

    for (const m of buildingsRef.emissiveMaterials) m.emissiveIntensity = p.windowEmissive;
    for (const m of landmarks.emissiveMaterials) m.emissiveIntensity = p.windowEmissive;

    roadWorld.setNightFactor(p.nightFactor);
    cybertruck.setNightFactor(p.nightFactor);
    aiTraffic.setNightFactor(p.nightFactor);
    rebuildEnvMap();

    document.querySelectorAll('[data-time]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.time === mode);
    });
  }

  applyTimeOfDay('day');

  // =========================================================================
  // Wire Sleek Automotive Cockpit UI Controls
  // =========================================================================
  const drawerEl = document.getElementById('settingsDrawer');
  const drawerToggleBtn = document.getElementById('drawerToggleBtn');
  if (drawerToggleBtn && drawerEl) {
    drawerToggleBtn.addEventListener('click', () => {
      drawerEl.classList.toggle('is-open');
    });
  }
  const drawerCloseBtn = document.getElementById('drawerCloseBtn');
  if (drawerCloseBtn && drawerEl) {
    drawerCloseBtn.addEventListener('click', () => drawerEl.classList.remove('is-open'));
  }

  // Spawn Spot Buttons
  const spotListEl = document.getElementById('spotList');
  if (spotListEl) {
    SANGAM_SPAWNS.forEach((sp, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'spot-btn' + (idx === 0 ? ' is-active' : '');
      btn.innerHTML = `<span class="spot-title">${sp.label}</span><span class="spot-desc">${sp.desc}</span>`;
      btn.addEventListener('click', () => {
        controller.snapToSpawn(sp);
        spotListEl.querySelectorAll('.spot-btn').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        showToast(`🛻 ${sp.label} 차선으로 이동`, 'info');
        if (IS_MOBILE && drawerEl) drawerEl.classList.remove('is-open');
      });
      spotListEl.appendChild(btn);
    });
  }

  // Cybertruck Wrap Swatches
  const wrapListEl = document.getElementById('wrapList');
  if (wrapListEl) {
    Object.entries(CYBERTRUCK_WRAPS).forEach(([key, w], idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip-btn' + (idx === 0 ? ' is-active' : '');
      btn.textContent = w.name;
      btn.addEventListener('click', () => {
        cybertruck.setWrap(key);
        wrapListEl.querySelectorAll('.chip-btn').forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
      });
      wrapListEl.appendChild(btn);
    });
  }

  // Time-of-Day Buttons
  document.querySelectorAll('[data-time]').forEach((btn) => {
    btn.addEventListener('click', () => applyTimeOfDay(btn.dataset.time));
  });

  // Camera Mode Button + Key 'C'
  const camBtn = document.getElementById('camModeBtn');
  const camLabels = { chase: '🎥 추적 시점', hood: '🚘 보닛 시점', drone: '🚁 드론 시점' };
  function syncCamBtn() {
    if (camBtn) camBtn.textContent = camLabels[controller.state.camMode] || '🎥 시점';
  }
  if (camBtn) {
    camBtn.addEventListener('click', () => {
      controller.cycleCamMode();
      syncCamBtn();
    });
  }

  // Sound Mute Toggle
  const soundBtn = document.getElementById('soundBtn');
  let soundMuted = false;
  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      soundMuted = !soundMuted;
      audio.setMuted(soundMuted);
      soundBtn.textContent = soundMuted ? '🔇 음소거' : '🔊 EV 사운드';
    });
  }

  // Reset Position Button + Key 'R'
  const resetBtn = document.getElementById('resetCarBtn');
  const resetToSpot = () => {
    controller.snapToSpawn(SANGAM_SPAWNS[0]);
    showToast('🔄 성암로 메인 차선으로 복귀했습니다', 'info');
  };
  if (resetBtn) resetBtn.addEventListener('click', resetToSpot);

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.code === 'KeyC') {
      controller.cycleCamMode();
      syncCamBtn();
    } else if (e.code === 'KeyR') {
      resetToSpot();
    } else if (e.code === 'KeyN') {
      const order = ['day', 'sunset', 'night'];
      applyTimeOfDay(order[(order.indexOf(currentTimeMode) + 1) % order.length]);
    }
  });

  // =========================================================================
  // Live VWorld 2D Data API 2.0 Road Network Synchronization
  // =========================================================================
  const gisBadgeEl = document.getElementById('gisSourceBadge');
  const vworldStatusEl = document.getElementById('vworldStatusText');
  const vworldDomainInput = document.getElementById('vworldDomainInput');
  const vworldKeyInput = document.getElementById('vworldKeyInput');
  const vworldSyncBtn = document.getElementById('vworldSyncBtn');

  try {
    const savedDomain = localStorage.getItem('dmc_vworld_domain') || '';
    if (vworldDomainInput && savedDomain) vworldDomainInput.value = savedDomain;
  } catch {
    // Ignore storage read errors
  }

  async function syncLiveVWorldRoads({ customKey = '', customDomain = '', skipCache = false, announce = false } = {}) {
    const net = await loadLiveVWorldRoadNetwork({
      customKey,
      customDomain,
      skipCache,
      onStatus({ state, message, keySource }) {
        if (vworldStatusEl) {
          vworldStatusEl.dataset.state = state;
          vworldStatusEl.textContent = message;
        }
        if (vworldKeyInput && keySource === 'netlify' && !vworldKeyInput.value) {
          vworldKeyInput.placeholder = '✓ Netlify 키 자동 연결됨 (직접 입력 시 덮어씀)';
        }
        if (gisBadgeEl) {
          if (state === 'connected') {
            gisBadgeEl.dataset.state = 'connected';
            gisBadgeEl.textContent = 'VWORLD';
            gisBadgeEl.title = message;
          } else {
            gisBadgeEl.dataset.state = 'builtin';
            gisBadgeEl.textContent = 'GIS 63';
            gisBadgeEl.title = message;
          }
        }
      },
    });

    if (net && net.edges && net.edges.length >= 6) {
      roadWorld.setRoadNetwork(net);
      roadWorld.setNightFactor(TIME_PRESETS[currentTimeMode].nightFactor);
      aiTraffic.setRoadNetwork(net);
      minimap.setRoadNetwork(net);
      showToast(`🛰️ VWorld 실시간 도로 연동 완료 (${net.stats.mergedEdges}개 구간)`, 'info');
      return net;
    }
    if (announce && vworldStatusEl) {
      showToast(vworldStatusEl.textContent, 'warn');
    }
    return null;
  }

  if (vworldSyncBtn) {
    vworldSyncBtn.addEventListener('click', () => {
      const k = vworldKeyInput ? vworldKeyInput.value.trim() : '';
      const d = vworldDomainInput ? vworldDomainInput.value.trim() : '';
      try {
        if (k) {
          localStorage.setItem('dmc_vworld_key', k);
        } else {
          // Leaving the key input blank restores Netlify VWORLD_API_KEY automatically
          localStorage.removeItem('dmc_vworld_key');
        }
        if (vworldDomainInput) {
          if (d) localStorage.setItem('dmc_vworld_domain', d);
          else localStorage.removeItem('dmc_vworld_domain');
        }
      } catch {
        // Ignore storage write errors
      }
      syncLiveVWorldRoads({ customKey: k, customDomain: d, skipCache: true, announce: true });
    });
  }

  // =========================================================================
  // Mobile Racing Controls (Left Thumb Steering + Right Ergonomic Pedals)
  // =========================================================================
  const bindHold = (id, controlName) => {
    const el = document.getElementById(id);
    if (!el) return;
    const down = (e) => {
      e.preventDefault();
      el.classList.add('is-pressed');
      controller.setControl(controlName, true);
    };
    const up = (e) => {
      e.preventDefault();
      el.classList.remove('is-pressed');
      controller.setControl(controlName, false);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  };
  bindHold('btnGas', 'forward');
  bindHold('btnBrake', 'backward');
  bindHold('btnNitro', 'boost');
  bindHold('btnHorn', 'horn');
  bindHold('btnSteerLeft', 'left');
  bindHold('btnSteerRight', 'right');

  // =========================================================================
  // HUD Element References
  // =========================================================================
  const speedNumEl = document.getElementById('speedNum');
  const speedArcEl = document.getElementById('speedArc');
  const gearBadgeEl = document.getElementById('gearBadge');
  const boostFillEl = document.getElementById('boostFill');
  const roadNameEl = document.getElementById('roadNameText');
  const speedLimitEl = document.getElementById('speedLimitBadge');
  const sigBoxEl = document.getElementById('signalHudBox');
  const sigNameEl = document.getElementById('sigInterName');
  const sigDistEl = document.getElementById('sigDistText');
  const sigLensR = document.getElementById('sigLensR');
  const sigLensY = document.getElementById('sigLensY');
  const sigLensL = document.getElementById('sigLensL');
  const sigLensG = document.getElementById('sigLensG');
  const ARC_TOTAL = speedArcEl ? Math.ceil(speedArcEl.getTotalLength()) : 322;
  if (speedArcEl) {
    speedArcEl.style.strokeDasharray = String(ARC_TOTAL);
    speedArcEl.style.strokeDashoffset = String(ARC_TOTAL);
  }

  // Resize handling
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Expose lightweight debug hook for verification
  window.__DMC_APP = {
    controller,
    roadWorld,
    aiTraffic,
    cybertruck,
    minimap,
    applyTimeOfDay,
    syncLiveVWorldRoads,
    spawns: SANGAM_SPAWNS,
  };

  updateLoading(100, '상암 DMC 주행 준비 완료!');
  hideLoading();

  // Kick off non-blocking live VWorld road sync immediately after first frame!
  syncLiveVWorldRoads({ announce: false });

  // =========================================================================
  // Main 60 FPS Render Loop
  // =========================================================================
  const clock = new THREE.Clock();
  let hudTick = 0;

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    const elapsed = clock.elapsedTime;

    // 1. Update Korean Traffic Signals, Cybertruck Physics, AI Traffic, Landmarks
    roadWorld.updateSignals(dt);
    const vState = controller.update(dt);
    aiTraffic.update(dt, vState.x, vState.z);
    landmarks.update(elapsed, TIME_PRESETS[currentTimeMode].nightFactor);

    // 2. Texel-snapped directional shadow camera tracking Cybertruck (eliminates shadow swimming!)
    const texelSize = (shadowSpan * 2) / PROFILE.shadowSize;
    const snapX = Math.round(vState.x / texelSize) * texelSize;
    const snapZ = Math.round(vState.z / texelSize) * texelSize;
    sunLight.target.position.set(snapX, vState.y, snapZ);
    sunLight.position.set(snapX + currentSunDir.x, vState.y + currentSunDir.y, snapZ + currentSunDir.z);
    skyDome.position.set(vState.x, 0, vState.z);

    // 3. Render 3D Scene
    renderer.render(scene, camera);

    // 4. Update Digital Cockpit HUD & Live Minimap
    const kmh = Math.round(Math.abs(vState.speedMs) * 3.6);
    if (speedNumEl) speedNumEl.textContent = String(kmh);
    if (speedArcEl) {
      const ratio = Math.min(1, kmh / 165);
      speedArcEl.style.strokeDashoffset = String(ARC_TOTAL * (1 - ratio));
    }
    if (gearBadgeEl) {
      gearBadgeEl.textContent = vState.gear;
      gearBadgeEl.dataset.gear = vState.gear;
    }
    if (boostFillEl) {
      boostFillEl.style.width = `${Math.round(vState.boostEnergy * 100)}%`;
    }

    hudTick += dt;
    if (hudTick >= 0.08) {
      hudTick = 0;
      const nav = roadWorld.getDriverNavigationInfo(vState.x, vState.z, vState.yaw, vState.speedMs);
      if (roadNameEl) roadNameEl.textContent = nav.roadName;
      if (speedLimitEl) {
        speedLimitEl.textContent = String(nav.speedLimit);
        speedLimitEl.classList.toggle('is-over', kmh > nav.speedLimit + 10);
      }
      if (nav.redLightViolation) {
        showToast(`🚨 신호위반! ${nav.redLightViolation.name} 적색신호 통과`, 'danger');
        triggerImpactFlash(0.45);
      }

      if (sigBoxEl) {
        if (nav.upcoming) {
          sigBoxEl.classList.add('is-active');
          sigNameEl.textContent = nav.upcoming.name;
          sigDistEl.textContent = `${nav.upcoming.dist}m · ${nav.upcoming.rem}초`;
          const ph = nav.upcoming.phase;
          sigLensR.classList.toggle('on', ph === 'red' || ph === 'left');
          sigLensY.classList.toggle('on', ph === 'yellow');
          sigLensL.classList.toggle('on', ph === 'left');
          sigLensG.classList.toggle('on', ph === 'green');
        } else {
          sigBoxEl.classList.remove('is-active');
        }
      }
    }

    minimap.draw({
      x: vState.x,
      z: vState.z,
      yaw: vState.yaw,
      signalNodes: roadWorld.signalNodes,
      aiAgents: aiTraffic.agents,
    });
  }

  animate();
}

boot().catch((err) => {
  console.error('[DMC Boot Error]', err);
  updateLoading(100, `초기화 오류: ${err.message}`);
});
