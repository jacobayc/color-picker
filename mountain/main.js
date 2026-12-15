import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  createSnowTextures,
  createRockTextures,
  createBarkTextures,
  createWoodDeckTextures,
  createSnowFlakeTexture,
} from './textures.js';
import { buildInnerTerrain, buildOuterTerrain } from './terrain.js';
import { buildMountainAssets } from './assets.js';
import {
  TIME_PRESETS,
  sunDirectionFromAngles,
  createSkyDome,
  updateEnvironmentMap,
  createSeaOfClouds,
  createEastSea,
  createGangneungLights,
  createSnowParticles,
  createStarfield,
} from './atmosphere.js';
import { MountainCameraController } from './camera.js';
import { createFirstPersonHiker } from './hiker.js';
import { createTopographicMinimap } from './minimap.js';
import { createMountainAudio } from './audio.js';

const canvas = document.getElementById('mountain-canvas');
const loadingVeil = document.getElementById('loading-veil');
const webglFallback = document.getElementById('webgl-fallback');
const altEl = document.getElementById('hud-alt');
const compassTape = document.getElementById('compass-tape');
const compassReadout = document.getElementById('compass-readout');
const helpBtn = document.getElementById('help-btn');
const flashlightBtn = document.getElementById('flashlight-btn');
const audioBtn = document.getElementById('audio-btn');
const fsBtn = document.getElementById('fs-btn');
const helpCard = document.getElementById('help-card');
const helpClose = document.getElementById('help-close');

const minimapWidget = document.getElementById('minimap-widget');
const minimapCanvas = document.getElementById('minimap-canvas');
const minimapDist = document.getElementById('minimap-dist');
const mapModal = document.getElementById('map-modal');
const mapModalClose = document.getElementById('map-modal-close');
const mapModalMeta = document.getElementById('map-modal-meta');
const fullmapCanvas = document.getElementById('fullmap-canvas');

const droneHud = document.getElementById('drone-hud');
const droneAglEl = document.getElementById('drone-agl');
const droneSpdEl = document.getElementById('drone-spd');
const droneDistEl = document.getElementById('drone-dist');
const droneGimbalDot = document.getElementById('drone-gimbal-dot');
const droneGimbalDeg = document.getElementById('drone-gimbal-deg');

const hikePicker = document.getElementById('hike-picker');
const hikeBar = document.getElementById('hike-bar');
const hikeStage = document.getElementById('hike-stage');
const hikePct = document.getElementById('hike-pct');
const hikeFill = document.getElementById('hike-progress-fill');
const hikePauseBtn = document.getElementById('hike-pause');
const hikeSpeedBtn = document.getElementById('hike-speed');
const hikeFullCourseBtn = document.getElementById('hike-full-course');
const hikeRestartBtn = document.getElementById('hike-restart');
const hikeCloseBtn = document.getElementById('hike-close');

const btnAutoHike = document.getElementById('btn-auto-hike');
const btnDroneTour = document.getElementById('btn-drone-tour');
const navPad = document.getElementById('nav-pad');
const joystickEl = document.getElementById('mobile-joystick');
const joystickBase = document.getElementById('joystick-base');
const joystickKnob = document.getElementById('joystick-knob');

const orientModal = document.getElementById('orient-modal');
const orientHint = document.getElementById('orient-hint');
const btnStartLandscape = document.getElementById('btn-start-landscape');
const btnKeepPortrait = document.getElementById('btn-keep-portrait');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
} catch (err) {
  loadingVeil.classList.add('fade-out');
  webglFallback.classList.remove('hidden');
  throw err;
}

if (!renderer.getContext()) {
  loadingVeil.classList.add('fade-out');
  webglFallback.classList.remove('hidden');
  throw new Error('WebGL context unavailable');
}

const glCtx = renderer.getContext();
const dbgInfo = glCtx.getExtension('WEBGL_DEBUG_RENDERER_INFO');
const rendererStr = dbgInfo ? String(glCtx.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) || '') : '';
const isSoftwareGL = /swiftshader|llvmpipe|softpipe|software/i.test(rendererStr);

const dpr = isSoftwareGL ? 1 : Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(dpr);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = TIME_PRESETS.sunrise.exposure;

// Scene & Fog
const scene = new THREE.Scene();
const initialPreset = TIME_PRESETS.sunrise;
scene.fog = new THREE.FogExp2(initialPreset.fogColor.clone(), initialPreset.fogDensity);

// Camera (near = 0.16 for close 1st-person boots/poles; far = 7000 for expanded ranges + sky/stars)
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.16, 7000);

// Postprocessing pipeline
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.34,
  0.65,
  0.88
);
const outputPass = new OutputPass();
composer.addPass(renderPass);
if (!isSoftwareGL) {
  composer.addPass(bloomPass);
}
composer.addPass(outputPass);

// Lighting Rig
const sunTarget = new THREE.Object3D();
sunTarget.position.set(4, 99, -314);
scene.add(sunTarget);

const initialSunDir = sunDirectionFromAngles(initialPreset.az, initialPreset.el);
const activeSunDir = initialSunDir.clone();
const sunLight = new THREE.DirectionalLight(initialPreset.sunLightColor.clone(), initialPreset.sunIntensity);
sunLight.position.copy(sunTarget.position).addScaledVector(activeSunDir, 195);
sunLight.target = sunTarget;
sunLight.castShadow = true;
const shadowRes = isSoftwareGL ? 1024 : 2048;
sunLight.shadow.mapSize.set(shadowRes, shadowRes);
sunLight.shadow.camera.left = -95;
sunLight.shadow.camera.right = 95;
sunLight.shadow.camera.top = 95;
sunLight.shadow.camera.bottom = -95;
sunLight.shadow.camera.near = 15;
sunLight.shadow.camera.far = 420;
sunLight.shadow.bias = -0.0004;
sunLight.shadow.normalBias = 0.08;
scene.add(sunLight);

const hemiLight = new THREE.HemisphereLight(
  initialPreset.hemiSky.clone(),
  initialPreset.hemiGround.clone(),
  initialPreset.hemiIntensity
);
scene.add(hemiLight);

const fillLight = new THREE.DirectionalLight(initialPreset.fillColor.clone(), initialPreset.fillIntensity);
fillLight.position.set(-140, 120, 90);
scene.add(fillLight);

// Procedural PBR Textures
const textures = {
  snow: createSnowTextures(),
  rock: createRockTextures(),
  bark: createBarkTextures(),
  wood: createWoodDeckTextures(),
  flake: createSnowFlakeTexture(),
};

// Terrain
const innerTerrain = buildInnerTerrain(textures.snow);
const outerTerrain = buildOuterTerrain(textures.snow);
scene.add(innerTerrain, outerTerrain);

// Assets & 1st-Person Hiker Gear + Night Flashlight
const assets = buildMountainAssets(textures);
scene.add(assets.group);

scene.add(camera);
const hiker = createFirstPersonHiker(camera, scene);
scene.add(hiker.group);

const minimap = createTopographicMinimap({
  miniCanvas: minimapCanvas,
  fullCanvas: fullmapCanvas,
  distLabelEl: minimapDist,
  modalCoordsEl: mapModalMeta,
  mapData: assets.mapData,
});
const mountainAudio = createMountainAudio();

// Atmosphere, Sky, Starfield, Sea of Clouds, East Sea, Dawn/Night City Lights & Particles
const skyDome = createSkyDome(initialPreset);
scene.add(skyDome.mesh);

const starfield = createStarfield(textures.flake, initialPreset, dpr);
scene.add(starfield.group);

const envState = { pmremGenerator: null, currentRT: null };
scene.environment = updateEnvironmentMap(renderer, skyDome, envState);
scene.environmentIntensity = 0.65;

const cloudSea = createSeaOfClouds(initialPreset);
scene.add(cloudSea.group);

const eastSea = createEastSea(initialPreset);
scene.add(eastSea.mesh);

const gangneungLights = createGangneungLights(textures.flake, initialPreset);
scene.add(gangneungLights.points);

const particles = createSnowParticles(textures.flake, initialPreset);
scene.add(particles.snowPoints);

// 360° Dynamic Compass Tape Setup
const COMPASS_PX_PER_DEG = 2.8;
const COMPASS_LABELS = new Map([
  [0,   { text: 'N',  sub: '오대산', cardinal: true }],
  [45,  { text: 'NE', sub: '', cardinal: false }],
  [90,  { text: 'E',  sub: '동해·강릉', cardinal: true }],
  [135, { text: 'SE', sub: '', cardinal: false }],
  [180, { text: 'S',  sub: '발왕산', cardinal: true }],
  [225, { text: 'SW', sub: '', cardinal: false }],
  [270, { text: 'W',  sub: '대관령', cardinal: true }],
  [315, { text: 'NW', sub: '', cardinal: false }],
]);

(function buildCompassTape() {
  const frag = document.createDocumentFragment();
  for (let cycle = -1; cycle <= 1; cycle++) {
    for (let deg = 0; deg < 360; deg += 15) {
      const totalDeg = cycle * 360 + deg;
      const tick = document.createElement('div');
      const info = COMPASS_LABELS.get(deg);
      tick.className = 'compass-tick' + (info ? ' major' : '') + (info && info.cardinal ? ' cardinal' : '');
      tick.style.left = `${(totalDeg + 360) * COMPASS_PX_PER_DEG}px`;

      const line = document.createElement('span');
      line.className = 'compass-tick-line';
      tick.appendChild(line);

      if (info) {
        const lbl = document.createElement('span');
        lbl.className = 'compass-tick-label';
        lbl.textContent = info.text;
        tick.appendChild(lbl);
        if (info.sub) {
          const sub = document.createElement('span');
          sub.className = 'compass-tick-sub';
          sub.textContent = info.sub;
          tick.appendChild(sub);
        }
      }
      frag.appendChild(tick);
    }
  }
  compassTape.appendChild(frag);
})();

function cardinalName(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

// Camera Controller & UI Sync
const modeButtons = document.querySelectorAll('.mode-group .seg-btn[data-mode]');
const viewButtons = document.querySelectorAll('#view-dock .view-btn[data-view]');
const timeButtons = document.querySelectorAll('.time-group .seg-btn[data-time]');

let activeTimeKey = 'sunrise';
let flashlightUserOverride = null;
let flashlightLevel = 0;

function isFlashlightDesired() {
  if (camCtrl && camCtrl.mode !== 'look360') return false;
  if (flashlightUserOverride !== null) return flashlightUserOverride;
  return activeTimeKey === 'night';
}

function syncFlashlightButton() {
  const on = isFlashlightDesired();
  flashlightBtn.classList.toggle('active', on);
  flashlightBtn.setAttribute('aria-pressed', String(on));
  flashlightBtn.classList.toggle('hidden', camCtrl.mode !== 'look360');
}

function toggleHikePicker(force) {
  const show = typeof force === 'boolean' ? force : hikePicker.classList.contains('hidden');
  hikePicker.classList.toggle('hidden', !show);
}

function toggleMapModal(force) {
  const show = typeof force === 'boolean' ? force : mapModal.classList.contains('hidden');
  mapModal.classList.toggle('hidden', !show);
  minimap.setExpanded(show);
}

function syncModeButtons(mode) {
  modeButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  navPad.classList.toggle('hidden', mode !== 'drone');
  droneHud.classList.toggle('hidden', mode !== 'drone');
  syncFlashlightButton();
}

function syncHikeBar(state) {
  btnAutoHike.classList.toggle('active', state.active);
  hikeBar.classList.toggle('hidden', !state.active);
  if (!state.active) return;

  viewButtons.forEach((b) => b.classList.remove('active'));
  const pct = Math.round(state.progress * 100);
  hikeStage.textContent = state.stageLabel;
  hikePct.textContent = `${pct}%`;
  hikeFill.style.width = `${pct}%`;

  hikePauseBtn.textContent = state.paused ? '계속' : '일시정지';
  hikePauseBtn.classList.toggle('hidden', state.arrived);
  hikeSpeedBtn.textContent = `${state.speedMult}x`;
  hikeSpeedBtn.classList.toggle('hidden', state.arrived);

  hikeFullCourseBtn.textContent = state.segment === 'full' ? '박지 코스 (단축)' : '풀코스 (숲길→정상)';
  hikeFullCourseBtn.classList.toggle('active', state.segment === 'full');
  hikeRestartBtn.classList.toggle('hidden', !state.arrived);
}

function syncDroneTourButton(active) {
  btnDroneTour.classList.toggle('active', active);
  btnDroneTour.textContent = active ? '투어 중지' : '산맥 투어';
}

var camCtrl = new MountainCameraController(camera, canvas, {
  onModeChange: syncModeButtons,
  onHikeStateChange: syncHikeBar,
  onDroneTourChange: syncDroneTourButton,
});

// Prevent Space/Arrow keys from re-triggering recently clicked HUD buttons
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (btn) btn.blur();
});

viewButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    toggleHikePicker(false);
    viewButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    camCtrl.goToView(btn.dataset.view);
  });
});

modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    toggleHikePicker(false);
    camCtrl.setMode(btn.dataset.mode);
  });
});

// Auto-Hike & Course Selection Popover
btnAutoHike.addEventListener('click', (e) => {
  e.stopPropagation();
  if (camCtrl.autoHike.active) {
    camCtrl.stopAutoHike();
    toggleHikePicker(false);
  } else {
    toggleHikePicker();
  }
});

document.querySelectorAll('#hike-picker .picker-opt[data-course]').forEach((opt) => {
  opt.addEventListener('click', () => {
    toggleHikePicker(false);
    camCtrl.startAutoHike(opt.dataset.course);
  });
});

hikePauseBtn.addEventListener('click', () => camCtrl.toggleAutoHikePause());
hikeSpeedBtn.addEventListener('click', () => {
  const cur = camCtrl.autoHike.speedMult;
  camCtrl.setAutoHikeSpeed(cur === 1 ? 2 : cur === 2 ? 4 : 1);
});
hikeFullCourseBtn.addEventListener('click', () => {
  camCtrl.startAutoHike(camCtrl.autoHike.segment === 'full' ? 'summit' : 'full');
});
hikeRestartBtn.addEventListener('click', () => camCtrl.startAutoHike(camCtrl.autoHike.segment));
hikeCloseBtn.addEventListener('click', () => camCtrl.stopAutoHike());

// Drone Elevation & Tour Pad
btnDroneTour.addEventListener('click', () => {
  viewButtons.forEach((b) => b.classList.remove('active'));
  camCtrl.toggleDroneTour();
});

document.querySelectorAll('#nav-pad .nav-btn[data-vkey]').forEach((btn) => {
  const action = btn.dataset.vkey;
  const press = (e) => {
    e.preventDefault();
    btn.classList.add('pressed');
    camCtrl.setVirtualInput(action, true);
  };
  const release = () => {
    btn.classList.remove('pressed');
    camCtrl.setVirtualInput(action, false);
  };
  btn.addEventListener('pointerdown', press);
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointerleave', release);
  btn.addEventListener('pointercancel', release);
});

// Mobile / Touch Virtual Joystick (Bottom-Left)
if (joystickEl && joystickBase && joystickKnob) {
  window.addEventListener(
    'touchstart',
    () => {
      document.body.classList.add('has-touch');
    },
    { passive: true, once: true }
  );

  let joyPointerId = null;
  let joyCenterX = 0;
  let joyCenterY = 0;
  let joyMaxR = 32;

  const updateJoystickFromPoint = (clientX, clientY) => {
    let dx = clientX - joyCenterX;
    let dy = clientY - joyCenterY;
    const dist = Math.hypot(dx, dy);
    if (dist > joyMaxR && dist > 0) {
      dx = (dx / dist) * joyMaxR;
      dy = (dy / dist) * joyMaxR;
    }

    joystickKnob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;

    const normDist = Math.min(1, dist / joyMaxR);
    if (normDist < 0.12) {
      camCtrl.setJoystickInput(0, 0);
      return;
    }

    const scaled = Math.pow((normDist - 0.12) / 0.88, 1.3);
    const inv = dist > 0 ? scaled / dist : 0;
    const nx = dx * inv;
    const ny = -dy * inv; // Drag up = forward (+Y)
    camCtrl.setJoystickInput(nx, ny);
  };

  const resetJoystick = () => {
    joyPointerId = null;
    joystickEl.classList.remove('active');
    joystickKnob.style.transform = 'translate3d(0, 0, 0)';
    camCtrl.setJoystickInput(0, 0);
  };

  joystickEl.addEventListener('pointerdown', (e) => {
    if (joyPointerId !== null) return;
    e.stopPropagation();
    e.preventDefault();
    joyPointerId = e.pointerId;
    if (joystickEl.setPointerCapture) {
      try {
        joystickEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures on synthetic pointers
      }
    }
    const rect = joystickBase.getBoundingClientRect();
    joyCenterX = rect.left + rect.width * 0.5;
    joyCenterY = rect.top + rect.height * 0.5;
    joyMaxR = Math.max(24, rect.width * 0.34);
    joystickEl.classList.add('active');
    updateJoystickFromPoint(e.clientX, e.clientY);
  });

  joystickEl.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    e.stopPropagation();
    updateJoystickFromPoint(e.clientX, e.clientY);
  });

  const endJoystick = (e) => {
    if (e.pointerId !== joyPointerId) return;
    resetJoystick();
  };
  joystickEl.addEventListener('pointerup', endJoystick);
  joystickEl.addEventListener('pointercancel', endJoystick);
  window.addEventListener('blur', resetJoystick);
}

// Time-of-Day Interpolation
const currentAtmo = {
  az: initialPreset.az,
  el: initialPreset.el,
  campGlow: initialPreset.campGlow,
  starOpacity: initialPreset.starOpacity,
  sunDiscOpacity: initialPreset.sunDiscOpacity,
  moonOpacity: initialPreset.moonOpacity,
};

const timeAnim = {
  active: false,
  elapsed: 0,
  duration: 0.95,
  from: null,
  to: TIME_PRESETS.sunrise,
  needsEnvUpdate: false,
};

function snapshotAtmosphereState() {
  return {
    az: currentAtmo.az,
    el: currentAtmo.el,
    zenithColor: skyDome.uniforms.uZenithColor.value.clone(),
    midColor: skyDome.uniforms.uMidColor.value.clone(),
    horizonColor: skyDome.uniforms.uHorizonColor.value.clone(),
    sunColor: skyDome.uniforms.uSunColor.value.clone(),
    sunLightColor: sunLight.color.clone(),
    sunIntensity: sunLight.intensity,
    hemiSky: hemiLight.color.clone(),
    hemiGround: hemiLight.groundColor.clone(),
    hemiIntensity: hemiLight.intensity,
    fillColor: fillLight.color.clone(),
    fillIntensity: fillLight.intensity,
    fogColor: scene.fog.color.clone(),
    fogDensity: scene.fog.density,
    cloudTopColor: cloudSea.uniforms.uTopColor.value.clone(),
    cloudShadowColor: cloudSea.uniforms.uShadowColor.value.clone(),
    cloudRimColor: cloudSea.uniforms.uRimColor.value.clone(),
    oceanDeepColor: eastSea.uniforms.uDeepColor.value.clone(),
    campGlow: currentAtmo.campGlow,
    cityLightsOpacity: gangneungLights.uniforms.uOpacity.value,
    starOpacity: currentAtmo.starOpacity,
    sunDiscOpacity: currentAtmo.sunDiscOpacity,
    moonOpacity: currentAtmo.moonOpacity,
    exposure: renderer.toneMappingExposure,
  };
}

function setTimePreset(key) {
  const next = TIME_PRESETS[key];
  if (!next || key === activeTimeKey) return;
  activeTimeKey = key;
  flashlightUserOverride = null;
  timeButtons.forEach((b) => b.classList.toggle('active', b.dataset.time === key));
  syncFlashlightButton();

  timeAnim.from = snapshotAtmosphereState();
  timeAnim.to = next;
  timeAnim.elapsed = 0;
  timeAnim.active = true;
  timeAnim.needsEnvUpdate = true;
}

timeButtons.forEach((btn) => {
  btn.addEventListener('click', () => setTimePreset(btn.dataset.time));
});

// Flashlight Toggle (auto-equips at night in 1st-person; manual toggle via L or button)
flashlightBtn.addEventListener('click', () => {
  if (camCtrl.mode !== 'look360') return;
  flashlightUserOverride = !isFlashlightDesired();
  syncFlashlightButton();
});
syncFlashlightButton();

// Procedural Mountain & Drone Audio
const ICON_AUDIO_ON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14" /></svg>';
const ICON_AUDIO_OFF =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><line x1="23" y1="9" x2="17" y2="15" /><line x1="17" y1="9" x2="23" y2="15" /></svg>';

const unlockAudioOnce = () => mountainAudio.unlock();
window.addEventListener('pointerdown', unlockAudioOnce, { once: true, passive: true });
window.addEventListener('keydown', unlockAudioOnce, { once: true });

audioBtn.addEventListener('click', () => {
  mountainAudio.unlock();
  const nextMuted = !mountainAudio.isMuted();
  mountainAudio.setMuted(nextMuted);
  audioBtn.classList.toggle('active', !nextMuted);
  audioBtn.setAttribute('aria-pressed', String(!nextMuted));
  audioBtn.innerHTML = nextMuted ? ICON_AUDIO_OFF : ICON_AUDIO_ON;
});

// Minimap & Expanded Full Map Modal
minimapWidget.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleMapModal(true);
});
mapModalClose.addEventListener('click', () => toggleMapModal(false));
mapModal.addEventListener('click', (e) => {
  if (e.target === mapModal) toggleMapModal(false);
});

// Controls & Settings Help Popover
const lookModeButtons = document.querySelectorAll('.look-mode-opt[data-look-mode]');
const LOOK_MODE_STORAGE_KEY = 'mountain_look_control_mode';

function applyLookControlMode(mode, persist = true) {
  const normalized = mode === 'drag' ? 'drag' : 'direct';
  camCtrl.setLookControlMode(normalized);
  lookModeButtons.forEach((btn) => {
    const isActive = btn.dataset.lookMode === normalized;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-checked', String(isActive));
  });
  if (persist) {
    try {
      window.localStorage.setItem(LOOK_MODE_STORAGE_KEY, normalized);
    } catch (_) {
      // Ignore storage failures in private browsing modes
    }
  }
}

let savedLookMode = 'direct';
try {
  savedLookMode = window.localStorage.getItem(LOOK_MODE_STORAGE_KEY) || 'direct';
} catch (_) {
  savedLookMode = 'direct';
}
applyLookControlMode(savedLookMode, false);

lookModeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    applyLookControlMode(btn.dataset.lookMode, true);
  });
});

function toggleHelp(force) {
  const show = typeof force === 'boolean' ? force : helpCard.classList.contains('hidden');
  helpCard.classList.toggle('hidden', !show);
  helpBtn.setAttribute('aria-expanded', String(show));
}

helpBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleHelp();
});
helpClose.addEventListener('click', () => toggleHelp(false));
document.addEventListener('click', (e) => {
  if (!helpCard.classList.contains('hidden') && !helpCard.contains(e.target) && !helpBtn.contains(e.target)) {
    toggleHelp(false);
  }
  if (!hikePicker.classList.contains('hidden') && !hikePicker.contains(e.target) && !btnAutoHike.contains(e.target)) {
    toggleHikePicker(false);
  }
});

// Fullscreen Toggle (hides browser URL bar & OS chrome)
const ICON_EXPAND =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" /></svg>';
const ICON_COMPRESS =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" /></svg>';

function isFullscreenActive() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function syncFullscreenUI() {
  const active = isFullscreenActive();
  fsBtn.classList.toggle('active', active);
  fsBtn.setAttribute('aria-pressed', String(active));
  fsBtn.title = active ? '전체 화면 종료 (F / Esc)' : '전체 화면 (F)';
  fsBtn.innerHTML = active ? ICON_COMPRESS : ICON_EXPAND;
}

function toggleFullscreen() {
  if (!isFullscreenActive()) {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) {
      Promise.resolve(req.call(el)).catch(() => {});
    }
  } else {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) {
      Promise.resolve(exit.call(document)).catch(() => {});
    }
  }
}

fsBtn.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => {
  syncFullscreenUI();
  handleResize();
});
document.addEventListener('webkitfullscreenchange', () => {
  syncFullscreenUI();
  handleResize();
});

// Keyboard Shortcuts (1-6 Viewpoints, H Auto-Hike, T Tour, L Flashlight, M Map, N Night, F Fullscreen, Tab Mode, Esc)
const VIEW_ORDER = ['summit', 'snowTrail', 'forestRoad', 'valley', 'drone', 'camp'];
window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;

  if (e.key >= '1' && e.key <= '6') {
    toggleHikePicker(false);
    const viewName = VIEW_ORDER[Number(e.key) - 1];
    viewButtons.forEach((b) => b.classList.toggle('active', b.dataset.view === viewName));
    camCtrl.goToView(viewName);
  } else if (e.code === 'KeyH') {
    toggleHikePicker(false);
    if (camCtrl.autoHike.active) camCtrl.stopAutoHike();
    else camCtrl.startAutoHike('summit');
  } else if (e.code === 'KeyT') {
    toggleHikePicker(false);
    viewButtons.forEach((b) => b.classList.remove('active'));
    camCtrl.toggleDroneTour();
  } else if (e.code === 'KeyL') {
    if (camCtrl.mode === 'look360') {
      flashlightUserOverride = !isFlashlightDesired();
      syncFlashlightButton();
    }
  } else if (e.code === 'KeyM') {
    toggleMapModal();
  } else if (e.code === 'KeyN') {
    setTimePreset(activeTimeKey === 'night' ? 'sunrise' : 'night');
  } else if (e.code === 'KeyF') {
    toggleFullscreen();
  } else if (e.code === 'Tab') {
    e.preventDefault();
    toggleHikePicker(false);
    camCtrl.setMode(camCtrl.mode === 'look360' ? 'drone' : 'look360');
  } else if (e.code === 'Escape') {
    toggleHelp(false);
    toggleHikePicker(false);
    toggleMapModal(false);
  }
});

// Mobile First-Entry Landscape Recommendation
const isMobileEnv = () =>
  window.matchMedia('(pointer: coarse)').matches ||
  /Mobi|Android|iPhone|iPod|iPad/i.test(navigator.userAgent);
const isPortrait = () => window.innerHeight > window.innerWidth;
let orientDismissed = false;

function dismissOrientModal() {
  orientDismissed = true;
  if (orientModal) orientModal.classList.add('hidden');
}

if (orientModal && isMobileEnv() && isPortrait()) {
  orientModal.classList.remove('hidden');
}

if (btnKeepPortrait) {
  btnKeepPortrait.addEventListener('click', () => {
    mountainAudio.unlock();
    dismissOrientModal();
  });
}

if (btnStartLandscape) {
  btnStartLandscape.addEventListener('click', () => {
    mountainAudio.unlock();
    const el = document.documentElement;
    const reqFs = el.requestFullscreen || el.webkitRequestFullscreen;
    const fsPromise = reqFs ? Promise.resolve(reqFs.call(el)).catch(() => {}) : Promise.resolve();

    fsPromise.finally(() => {
      const lockPromise =
        screen.orientation && typeof screen.orientation.lock === 'function'
          ? Promise.resolve(screen.orientation.lock('landscape')).catch(() => {})
          : Promise.resolve();

      lockPromise.finally(() => {
        setTimeout(() => {
          handleResize();
          if (!isPortrait()) {
            dismissOrientModal();
          } else if (orientHint) {
            orientHint.classList.remove('hidden');
          }
        }, 320);
      });
    });
  });
}

// Resize & Orientation Handlers
function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
  if (!orientDismissed && !isPortrait()) {
    dismissOrientModal();
  }
}
window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', () => setTimeout(handleResize, 120));

// Animation Loop
const clock = new THREE.Clock();
let firstFrame = true;
let lastReadoutStr = '';
let lastAltStr = '';
let lastDroneAglStr = '';
let lastDroneSpdStr = '';
let lastDroneDistStr = '';
let lastDroneGimbalStr = '';

function updateTimeTransition(dt) {
  if (!timeAnim.active) return;
  timeAnim.elapsed += Math.min(dt, 0.25);
  const raw = Math.min(1, timeAnim.elapsed / timeAnim.duration);
  const t = raw * raw * (3 - 2 * raw);
  const a = timeAnim.from;
  const b = timeAnim.to;

  currentAtmo.az = THREE.MathUtils.lerp(a.az, b.az, t);
  currentAtmo.el = THREE.MathUtils.lerp(a.el, b.el, t);
  currentAtmo.campGlow = THREE.MathUtils.lerp(a.campGlow, b.campGlow, t);
  currentAtmo.starOpacity = THREE.MathUtils.lerp(a.starOpacity, b.starOpacity, t);
  currentAtmo.sunDiscOpacity = THREE.MathUtils.lerp(a.sunDiscOpacity, b.sunDiscOpacity, t);
  currentAtmo.moonOpacity = THREE.MathUtils.lerp(a.moonOpacity, b.moonOpacity, t);

  const sunDir = sunDirectionFromAngles(currentAtmo.az, currentAtmo.el);
  activeSunDir.copy(sunDir);
  sunLight.position.copy(sunTarget.position).addScaledVector(activeSunDir, 195);
  sunLight.color.lerpColors(a.sunLightColor, b.sunLightColor, t);
  sunLight.intensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
  renderer.shadowMap.needsUpdate = true;

  hemiLight.color.lerpColors(a.hemiSky, b.hemiSky, t);
  hemiLight.groundColor.lerpColors(a.hemiGround, b.hemiGround, t);
  hemiLight.intensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);

  fillLight.color.lerpColors(a.fillColor, b.fillColor, t);
  fillLight.intensity = THREE.MathUtils.lerp(a.fillIntensity, b.fillIntensity, t);

  scene.fog.color.lerpColors(a.fogColor, b.fogColor, t);
  scene.fog.density = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, t);
  renderer.toneMappingExposure = THREE.MathUtils.lerp(a.exposure, b.exposure, t);

  skyDome.uniforms.uSunDir.value.copy(sunDir);
  skyDome.uniforms.uZenithColor.value.lerpColors(a.zenithColor, b.zenithColor, t);
  skyDome.uniforms.uMidColor.value.lerpColors(a.midColor, b.midColor, t);
  skyDome.uniforms.uHorizonColor.value.lerpColors(a.horizonColor, b.horizonColor, t);
  skyDome.uniforms.uSunColor.value.lerpColors(a.sunColor, b.sunColor, t);
  skyDome.uniforms.uFogColor.value.copy(scene.fog.color);
  skyDome.uniforms.uStarOpacity.value = currentAtmo.starOpacity;
  skyDome.uniforms.uSunDiscOpacity.value = currentAtmo.sunDiscOpacity;
  skyDome.uniforms.uMoonOpacity.value = currentAtmo.moonOpacity;

  cloudSea.uniforms.uSunDir.value.copy(sunDir);
  cloudSea.uniforms.uTopColor.value.lerpColors(a.cloudTopColor, b.cloudTopColor, t);
  cloudSea.uniforms.uShadowColor.value.lerpColors(a.cloudShadowColor, b.cloudShadowColor, t);
  cloudSea.uniforms.uRimColor.value.lerpColors(a.cloudRimColor, b.cloudRimColor, t);
  cloudSea.uniforms.uFogColor.value.copy(scene.fog.color);
  cloudSea.uniforms.uFogDensity.value = scene.fog.density;

  eastSea.uniforms.uSunDir.value.copy(sunDir);
  eastSea.uniforms.uSunColor.value.copy(skyDome.uniforms.uSunColor.value);
  eastSea.uniforms.uDeepColor.value.lerpColors(a.oceanDeepColor, b.oceanDeepColor, t);
  eastSea.uniforms.uSkyHorizon.value.copy(skyDome.uniforms.uHorizonColor.value);
  eastSea.uniforms.uFogColor.value.copy(scene.fog.color);
  eastSea.uniforms.uFogDensity.value = scene.fog.density;

  particles.snowUniforms.uSunColor.value.copy(skyDome.uniforms.uSunColor.value);
  gangneungLights.uniforms.uOpacity.value = THREE.MathUtils.lerp(a.cityLightsOpacity, b.cityLightsOpacity, t);

  if (raw >= 1) {
    timeAnim.active = false;
    if (timeAnim.needsEnvUpdate) {
      timeAnim.needsEnvUpdate = false;
      scene.environment = updateEnvironmentMap(renderer, skyDome, envState);
    }
  }
}

function updateHUD(elapsed, tel, droneTel) {
  const { headingDeg, pitchDeg, altitudeM } = tel;

  const viewportWidth = compassTape.parentElement ? compassTape.parentElement.clientWidth : 340;
  const offsetPx = viewportWidth * 0.5 - (headingDeg + 360) * COMPASS_PX_PER_DEG;
  compassTape.style.transform = `translate3d(${offsetPx.toFixed(1)}px, 0, 0)`;

  const degRound = Math.round(headingDeg) % 360;
  const signPitch = pitchDeg > 0 ? `+${pitchDeg}` : `${pitchDeg}`;
  const readoutStr = `${cardinalName(degRound)} ${String(degRound).padStart(3, '0')}° · 시선 ${signPitch}°`;
  if (readoutStr !== lastReadoutStr) {
    lastReadoutStr = readoutStr;
    compassReadout.textContent = readoutStr;
  }

  const altStr = `고도 ${altitudeM.toLocaleString('ko-KR')}m`;
  if (altStr !== lastAltStr) {
    lastAltStr = altStr;
    altEl.textContent = altStr;
  }

  minimap.update(tel);

  if (droneTel && droneTel.active) {
    const aglStr = `AGL ${droneTel.aglM}m`;
    if (aglStr !== lastDroneAglStr) {
      lastDroneAglStr = aglStr;
      droneAglEl.textContent = aglStr;
    }
    const spdStr = `SPD ${droneTel.speedMps.toFixed(1)}m/s`;
    if (spdStr !== lastDroneSpdStr) {
      lastDroneSpdStr = spdStr;
      droneSpdEl.textContent = spdStr;
    }
    const distStr = `DIST ${droneTel.distToSummitM}m`;
    if (distStr !== lastDroneDistStr) {
      lastDroneDistStr = distStr;
      droneDistEl.textContent = distStr;
    }
    const gimStr = `${droneTel.gimbalPitchDeg}°`;
    if (gimStr !== lastDroneGimbalStr) {
      lastDroneGimbalStr = gimStr;
      droneGimbalDeg.textContent = gimStr;
    }
    const dotPct = THREE.MathUtils.clamp(50 - (droneTel.gimbalPitchDeg / 85) * 44, 6, 94);
    droneGimbalDot.style.top = `${dotPct.toFixed(1)}%`;
  }

  // Tent & igloo interior glow + 10 campsite PointLights
  const globalFlicker = 0.94 + 0.06 * Math.sin(elapsed * 6.5) * Math.cos(elapsed * 3.7);
  assets.campLanternLights.forEach((light) => {
    const base = light.userData?.baseIntensity || 3.4;
    light.intensity = base * currentAtmo.campGlow * globalFlicker;
  });

  assets.glowingTentMaterials.forEach((mat) => {
    const meta = mat.userData || {};
    if (meta.glowType === 'lantern') {
      mat.emissiveIntensity = Math.min(2.0, 1.25 * currentAtmo.campGlow) * globalFlicker;
    } else {
      const tentFlicker = 0.90 + 0.10 * Math.sin(elapsed * 2.8 + (meta.glowSeed || 0));
      const baseStrength = meta.glowType === 'door' ? 1.12 : 0.88;
      mat.emissiveIntensity = baseStrength * currentAtmo.campGlow * tentFlicker;
    }
  });
}

let frameCounter = 0;

function animate() {
  const frameStart = performance.now();
  const dt = clock.getDelta();
  const elapsed = clock.elapsedTime;

  updateTimeTransition(dt);
  camCtrl.update(dt);

  const targetFlash = isFlashlightDesired() ? 1 : 0;
  flashlightLevel = THREE.MathUtils.lerp(flashlightLevel, targetFlash, 1 - Math.exp(-10 * Math.min(dt, 0.1)));
  hiker.update(camCtrl.getHikerState(), dt, flashlightLevel);

  const tel = camCtrl.getTelemetry();
  const droneTel = camCtrl.mode === 'drone' ? camCtrl.getDroneTelemetry() : null;
  mountainAudio.update(
    {
      mode: tel.mode,
      x: tel.x,
      y: tel.y,
      z: tel.z,
      stepPhase: tel.stepPhase,
      walkBlend: tel.walkBlend,
      starOpacity: currentAtmo.starOpacity,
      drone: droneTel,
    },
    dt
  );

  // Camera-following 2m-snapped directional shadow frustum across the entire corridor
  const snapX = Math.round(camera.position.x / 2) * 2;
  const snapY = Math.round(camera.position.y / 4) * 4;
  const snapZ = Math.round(camera.position.z / 2) * 2;
  if (
    sunTarget.position.x !== snapX ||
    sunTarget.position.y !== snapY ||
    sunTarget.position.z !== snapZ
  ) {
    sunTarget.position.set(snapX, snapY, snapZ);
    sunLight.position.copy(sunTarget.position).addScaledVector(activeSunDir, 195);
    sunLight.updateMatrixWorld();
    sunTarget.updateMatrixWorld();
    renderer.shadowMap.needsUpdate = true;
  }

  // Keep sky dome & starfield centered on camera
  skyDome.mesh.position.copy(camera.position);
  starfield.group.position.copy(camera.position);
  starfield.update(elapsed, currentAtmo.starOpacity);

  // Animate atmosphere shaders
  skyDome.uniforms.uTime.value = elapsed;
  cloudSea.uniforms.uTime.value = elapsed;
  eastSea.uniforms.uTime.value = elapsed;
  gangneungLights.uniforms.uTime.value = elapsed;
  particles.snowUniforms.uTime.value = elapsed;

  // Rotate wind turbines & blink aviation beacons
  assets.turbineRotors.forEach((t) => {
    t.rotor.rotation.z = -elapsed * t.speed + t.phase;
  });
  assets.beaconLights.forEach((b) => {
    const pulse = Math.pow(Math.max(0, Math.sin(elapsed * 2.4 + b.phase)), 6.0);
    b.material.color.setRGB(0.2 + 2.4 * pulse, 0.03 * pulse, 0.03 * pulse);
  });

  if (frameCounter % 6 === 0) {
    renderer.shadowMap.needsUpdate = true;
  }
  frameCounter++;

  updateHUD(elapsed, tel, droneTel);
  composer.render();

  if (firstFrame) {
    firstFrame = false;
    loadingVeil.classList.add('fade-out');
  }

  const renderMs = performance.now() - frameStart;
  if (isSoftwareGL || renderMs > 120) {
    setTimeout(() => requestAnimationFrame(animate), isSoftwareGL ? 260 : 60);
  } else {
    requestAnimationFrame(animate);
  }
}

animate();
