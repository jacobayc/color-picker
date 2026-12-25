import { createBuildingCollider } from './dmc-collision.js';
import { loadSangamAsphaltOverlay, tuneVWorldVisuals } from './dmc-roads-overlay.js';

/**
 * SANGAM DMC DRIVE — Real-World 3D Car Driving Simulator on VWorld WebGL 3D API 3.0
 *
 * - Museum-grade /3d/ Bugatti Mistral (23.7k tris) & Cybertruck (4.9k tris) GLB vehicles (+Z forward)
 * - Deterministic 1,447-building 2D wall-sliding collision + outside-Sangam 3D tile wall guard
 * - Crisp Ministry-of-Land road polygon asphalt & lane marking overlay (/api/dmc-roads)
 * - Real-time VWorld terrain elevation & road slope clamping
 * - Dynamic chase cam / 1st-person hood cam / free drone cam + Web Audio supercar/EV engine, horn & impact thud
 */

// Mathematically verified wide-avenue spawn coordinates (25m–42m+ clearance from all 1,447 buildings)
const ROAD_SPOTS = [
  { id: 'seongam_mbc', name: '성암로 (MBC ↔ TRUTEC)', sub: '광폭 6차선 대로 · 기본 출발', lat: 37.581238, lon: 126.889239, heading: 311 },
  { id: 'dms_sbs', name: 'SBS · YTN 매봉산로', sub: '방송가 핵심 대로 앞', lat: 37.579139, lon: 126.893282, heading: 312 },
  { id: 'worldcup_buk', name: '월드컵북로 (누리꿈·CJ)', sub: '8차선 상암 중심 대로', lat: 37.578242, lon: 126.890559, heading: 312 },
  { id: 'trutec', name: 'TRUTEC 앞 성암로', sub: '서북 방향 직선 대로', lat: 37.581884, lon: 126.887789, heading: 311 },
  { id: 'dmc_station', name: '디지털미디어시티역', sub: '환승 광폭 대로', lat: 37.576948, lon: 126.898869, heading: 310 },
  { id: 'japanese_guryong', name: '서울일본인학교 · 구룡공원', sub: '상암 서북부 공원 도로', lat: 37.582892, lon: 126.883539, heading: 312 },
  { id: 'susaek_ro', name: '수색로 고속 직선구간', sub: '최고속 부스트 테스트', lat: 37.580159, lon: 126.895884, heading: 310 },
  { id: 'bulgwangcheon', name: '불광천변 도로', sub: '불광천 수변 주행 코스', lat: 37.57482, lon: 126.90055, heading: 215 },
  { id: 'maebong', name: '매봉산 · 문화비축기지', sub: '오르막 와인딩 코스', lat: 37.57245, lon: 126.89355, heading: 225 },
  { id: 'stadium', name: '서울월드컵경기장', sub: '경기장 서문 광폭 대로', lat: 37.56865, lon: 126.89505, heading: 315 }
];

const LANDMARK_PINS = [
  { id: 'mbc', label: 'MBC 상암 신사옥', lat: 37.58102, lon: 126.8910, h: 88, hero: true },
  { id: 'sbs', label: 'SBS 프리즘타워', lat: 37.57973, lon: 126.89292, h: 96, hero: true },
  { id: 'ytn', label: 'YTN 뉴스퀘어', lat: 37.57914, lon: 126.89216, h: 96, hero: true },
  { id: 'cj', label: 'CJ ENM 센터', lat: 37.57845, lon: 126.89157, h: 98, hero: true },
  { id: 'nuritkum', label: '누리꿈스퀘어', lat: 37.57917, lon: 126.89018, h: 82, hero: false },
  { id: 'trutec', label: 'TRUTEC 빌딩', lat: 37.58113, lon: 126.88806, h: 74, hero: true },
  { id: 'dmc', label: '디지털미디어시티역', lat: 37.5765, lon: 126.8989, h: 48, hero: true },
  { id: 'japanese', label: '서울일본인학교', lat: 37.58354, lon: 126.88396, h: 42, hero: false },
  { id: 'guryong', label: '구룡근린공원', lat: 37.58318, lon: 126.88361, h: 46, hero: false },
  { id: 'stadium', label: '서울월드컵경기장', lat: 37.5683, lon: 126.8973, h: 74, hero: true }
];

const CAR_SPECS = {
  bugatti: {
    name: '부가티 미스트랄',
    uri: new URL('../assets/bugatti-mistral.glb', import.meta.url).href,
    scale: 1.05,
    radiusM: 2.35,
    cruiseMs: 32.0, // ~115 km/h
    boostMs: 61.0,  // ~220 km/h
    accel: 16.5,
    boostAccel: 28.0,
    hoodHeight: 1.38,
    sound: 'supercar'
  },
  cybertruck: {
    name: '사이버트럭',
    uri: new URL('../assets/cybertruck.glb', import.meta.url).href,
    scale: 1.02,
    radiusM: 2.55,
    cruiseMs: 26.0, // ~94 km/h
    boostMs: 46.0,  // ~165 km/h
    accel: 14.2,
    boostAccel: 23.0,
    hoodHeight: 1.72,
    sound: 'ev'
  }
};

// =========================================================================
// Web Audio API Engine Synth (Supercar W16 / Cybertruck EV) + Horn + Impact
// =========================================================================
class DriveAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ready = false;
    this.mode = 'supercar';
    this.osc1 = null;
    this.osc2 = null;
    this.filter = null;
    this.gain = null;
    this.hornGain = null;
    this.lastThudMs = 0;
  }

  ensureInit(mode = this.mode) {
    this.mode = mode;
    if (this.muted) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    if (this.ready) return;

    const ctx = this.ctx;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0.0;

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 260;

    this.osc1 = ctx.createOscillator();
    this.osc2 = ctx.createOscillator();
    this.applyModeTimbre();

    const g2 = ctx.createGain();
    g2.gain.value = 0.4;

    this.osc1.connect(this.filter);
    this.osc2.connect(g2);
    g2.connect(this.filter);
    this.filter.connect(this.gain);
    this.gain.connect(ctx.destination);

    this.osc1.start();
    this.osc2.start();
    this.ready = true;
  }

  applyModeTimbre() {
    if (!this.osc1 || !this.osc2) return;
    if (this.mode === 'ev') {
      this.osc1.type = 'sine';
      this.osc2.type = 'triangle';
    } else {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'square';
    }
  }

  setMode(mode) {
    this.mode = mode;
    this.applyModeTimbre();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.gain && this.ctx) {
      this.gain.gain.setTargetAtTime(muted ? 0 : 0.02, this.ctx.currentTime, 0.06);
    }
  }

  update(speedMs, boosting) {
    if (!this.ready || this.muted || !this.ctx || !this.gain) return;
    const now = this.ctx.currentTime;
    const ratio = Math.min(1.4, Math.abs(speedMs) / 48);

    if (this.mode === 'ev') {
      const freq1 = 155 + ratio * (boosting ? 390 : 280);
      this.osc1.frequency.setTargetAtTime(freq1, now, 0.05);
      this.osc2.frequency.setTargetAtTime(freq1 * 2.02, now, 0.05);
      this.filter.frequency.setTargetAtTime(1400 + ratio * 1200, now, 0.06);
      this.gain.gain.setTargetAtTime(0.008 + ratio * (boosting ? 0.048 : 0.032), now, 0.06);
    } else {
      const freq1 = 62 + ratio * (boosting ? 175 : 120);
      this.osc1.frequency.setTargetAtTime(freq1, now, 0.045);
      this.osc2.frequency.setTargetAtTime(freq1 * 0.5, now, 0.045);
      this.filter.frequency.setTargetAtTime(240 + ratio * (boosting ? 1500 : 880), now, 0.06);
      this.gain.gain.setTargetAtTime(0.018 + ratio * (boosting ? 0.072 : 0.046), now, 0.06);
    }
  }

  playImpact(strength = 0.6) {
    if (this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastThudMs < 180) return;
    this.lastThudMs = nowMs;
    this.ensureInit();
    if (!this.ctx) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.14);
    g.gain.setValueAtTime(Math.min(0.22, 0.06 + strength * 0.14), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  horn(active) {
    if (this.muted) return;
    this.ensureInit();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (active) {
      if (this.hornGain) return;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.03);
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 950;
      const o1 = this.ctx.createOscillator();
      const o2 = this.ctx.createOscillator();
      o1.type = 'sawtooth';
      o2.type = 'sawtooth';
      o1.frequency.value = 415;
      o2.frequency.value = 515;
      o1.connect(f);
      o2.connect(f);
      f.connect(g);
      g.connect(this.ctx.destination);
      o1.start();
      o2.start();
      this.hornGain = { g, o1, o2 };
    } else if (this.hornGain) {
      const { g, o1, o2 } = this.hornGain;
      this.hornGain = null;
      g.gain.setTargetAtTime(0.0001, now, 0.03);
      setTimeout(() => {
        try {
          o1.stop();
          o2.stop();
        } catch (_) {}
      }, 120);
    }
  }
}

const audio = new DriveAudio();
const collider = createBuildingCollider();

// =========================================================================
// DOM References & State
// =========================================================================
const loadingOverlay = document.getElementById('loadingOverlay');
const loadingSub = document.getElementById('loadingSub');
const navDrawer = document.getElementById('navDrawer');
const toggleDrawerBtn = document.getElementById('toggleDrawerBtn');
const camLabel = document.getElementById('camLabel');
const audioIco = document.getElementById('audioIco');
const locationReadout = document.getElementById('locationReadout');
const headingText = document.getElementById('headingText');
const altText = document.getElementById('altText');
const gpsText = document.getElementById('gpsText');
const compassNeedle = document.getElementById('compassNeedle');
const gaugeArc = document.getElementById('gaugeArc');
const speedVal = document.getElementById('speedVal');
const gearBadge = document.getElementById('gearBadge');
const boostTag = document.getElementById('boostTag');
const nitroFill = document.getElementById('nitroFill');
const hudToast = document.getElementById('hudToast');
const impactFlash = document.getElementById('impactFlash');

const keyModal = document.getElementById('keyModal');
const keyModalMsg = document.getElementById('keyModalMsg');
const keyInput = document.getElementById('keyInput');
const domainInput = document.getElementById('domainInput');

let vwMap = null;
let viewer = null;
let carEntity = null;
let roadOverlay = null;
let pinEntities = [];
let buildingsVisible = true;
let roadsVisible = true;
let pinsVisible = true;

let currentSpot = ROAD_SPOTS[0];
let currentCarType = 'bugatti';
let currentPaintHex = 'original';
let camMode = 'chase';
const CAM_MODES = [
  { id: 'chase', label: '체이스', toast: '🎥 3인칭 체이스 캠' },
  { id: 'hood', label: '운전석', toast: '🚘 1인칭 운전석 보닛 뷰' },
  { id: 'drone', label: '드론', toast: '🚁 자유 드론 뷰 (마우스 드래그/휠 자유 조작)' }
];

const car = {
  lon: ROAD_SPOTS[0].lon,
  lat: ROAD_SPOTS[0].lat,
  alt: 18.0,
  headingRad: (ROAD_SPOTS[0].heading * Math.PI) / 180,
  pitchRad: 0,
  rollRad: 0,
  speedMs: 0,
  steerSmooth: 0,
  nitro: 100
};

const camState = {
  headingRad: car.headingRad,
  orbitYawOffset: 0,
  orbitPitchOffset: 0,
  shake: 0,
  dragging: false,
  lastX: 0,
  lastY: 0
};

let carCartesian = null;
let carOrientation = null;

let toastTimer = null;
function showToast(text) {
  if (!hudToast) return;
  hudToast.textContent = text;
  hudToast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => hudToast.classList.remove('show'), 1800);
}

let impactTimer = null;
function triggerImpactFeedback(intensity) {
  audio.playImpact(intensity);
  camState.shake = Math.min(1.0, camState.shake + 0.35 + intensity * 0.5);
  if (impactFlash) {
    impactFlash.classList.add('hit');
    clearTimeout(impactTimer);
    impactTimer = setTimeout(() => impactFlash.classList.remove('hit'), 150);
  }
}

function hideLoading() {
  if (!loadingOverlay || loadingOverlay.classList.contains('hidden')) return;
  loadingOverlay.classList.add('fade-out');
  setTimeout(() => loadingOverlay.classList.add('hidden'), 420);
}

function openKeyModal(errorText = '') {
  try {
    keyInput.value = localStorage.getItem('dmc_vworld_key') || '';
    domainInput.value = localStorage.getItem('dmc_vworld_domain') || '';
  } catch (_) {}

  if (errorText) {
    keyModalMsg.textContent = errorText;
    keyModalMsg.classList.add('error');
  } else {
    keyModalMsg.classList.remove('error');
    const src = window.__DMC_VWORLD_SOURCE__;
    keyModalMsg.textContent =
      src === 'env'
        ? 'Netlify 환경변수(VWORLD_API_KEY)가 정상 연결되어 있습니다.'
        : src === 'local'
        ? '브라우저 로컬 저장 키로 연결되어 있습니다.'
        : '브이월드 API 키가 설정되지 않았습니다. Netlify VWORLD_API_KEY 등록 또는 아래에 직접 입력하세요.';
  }
  keyModal.classList.remove('hidden');
}

document.getElementById('openKeyModalBtn').addEventListener('click', () => openKeyModal());
document.getElementById('closeKeyModalBtn').addEventListener('click', () => keyModal.classList.add('hidden'));
document.getElementById('clearKeyBtn').addEventListener('click', () => {
  try {
    localStorage.removeItem('dmc_vworld_key');
    localStorage.removeItem('dmc_vworld_domain');
  } catch (_) {}
  location.reload();
});
document.getElementById('keyForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const k = keyInput.value.trim();
  const d = domainInput.value.trim();
  try {
    if (k) localStorage.setItem('dmc_vworld_key', k);
    else localStorage.removeItem('dmc_vworld_key');
    if (d) localStorage.setItem('dmc_vworld_domain', d);
    else localStorage.removeItem('dmc_vworld_domain');
  } catch (_) {}
  location.reload();
});

// =========================================================================
// Drawer, Road Spots, Car Garage & Layers
// =========================================================================
toggleDrawerBtn.addEventListener('click', () => {
  const open = navDrawer.classList.toggle('hidden') === false;
  toggleDrawerBtn.classList.toggle('active', open);
  toggleDrawerBtn.setAttribute('aria-expanded', String(open));
});

const spotGrid = document.getElementById('spotGrid');
function renderSpotButtons() {
  spotGrid.innerHTML = '';
  for (const sp of ROAD_SPOTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'spot-btn' + (sp.id === currentSpot.id ? ' active' : '');
    btn.dataset.spot = sp.id;
    btn.innerHTML = `<span class="spot-name">${sp.name}</span><span class="spot-sub">${sp.sub}</span>`;
    btn.addEventListener('click', () => {
      spawnCarAtSpot(sp);
      navDrawer.classList.add('hidden');
      toggleDrawerBtn.classList.remove('active');
    });
    spotGrid.appendChild(btn);
  }
}
renderSpotButtons();

function sampleGroundHeight(lon, lat, fallback = car.alt) {
  if (!viewer || !window.Cesium) return fallback;
  const Cesium = window.Cesium;
  try {
    const h = viewer.scene.globe.getHeight(Cesium.Cartographic.fromDegrees(lon, lat));
    if (Number.isFinite(h) && h > -50 && h < 600) return h;
  } catch (_) {}
  return fallback;
}

/**
 * Updates Cesium Cartesian3 position & HeadingPitchRoll quaternion.
 * Both bugatti-mistral.glb and cybertruck.glb follow standard glTF 2.0 (+Z forward, +Y up).
 * In VWorld/CesiumJS (>= 1.97), glTF +Z maps to Cesium ENU +X (East at heading=0),
 * so heading = car.headingRad - Math.PI / 2 points the vehicle nose EXACTLY along car.headingRad!
 */
function updateCarTransforms() {
  if (!window.Cesium) return;
  const Cesium = window.Cesium;
  carCartesian = Cesium.Cartesian3.fromDegrees(car.lon, car.lat, car.alt + 0.06);
  const hpr = new Cesium.HeadingPitchRoll(
    car.headingRad - Math.PI / 2,
    car.pitchRad,
    car.rollRad
  );
  carOrientation = Cesium.Transforms.headingPitchRollQuaternion(carCartesian, hpr);
}

function spawnCarAtSpot(spot, silent = false) {
  currentSpot = spot;
  const safe = collider.findSafeRoadPoint(spot.lon, spot.lat, 4.5);
  car.lon = safe.lon;
  car.lat = safe.lat;
  car.headingRad = ((spot.heading ?? 311) * Math.PI) / 180;
  car.speedMs = 0;
  car.steerSmooth = 0;
  car.pitchRad = 0;
  car.rollRad = 0;
  car.alt = sampleGroundHeight(car.lon, car.lat, 18.0);
  camState.headingRad = car.headingRad;
  camState.orbitYawOffset = 0;
  camState.orbitPitchOffset = 0;
  updateCarTransforms();

  document.querySelectorAll('.spot-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.spot === spot.id);
  });
  if (locationReadout) locationReadout.textContent = spot.name;

  if (camMode === 'drone' && viewer && window.Cesium) {
    const Cesium = window.Cesium;
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(car.lon - 0.0011, car.lat - 0.0011, car.alt + 135),
      orientation: {
        heading: car.headingRad,
        pitch: Cesium.Math.toRadians(-32),
        roll: 0
      },
      duration: 1.0
    });
  }
  if (!silent) showToast(`📍 ${spot.name} 출발`);
}

function applyPaintToEntity() {
  if (!carEntity || !carEntity.model || !window.Cesium) return;
  const Cesium = window.Cesium;
  if (currentPaintHex === 'original') {
    carEntity.model.color = Cesium.Color.WHITE;
    carEntity.model.colorBlendAmount = 0.0;
  } else {
    carEntity.model.color = Cesium.Color.fromCssColorString(currentPaintHex);
    carEntity.model.colorBlendMode = Cesium.ColorBlendMode.MIX;
    carEntity.model.colorBlendAmount = 0.42;
  }
}

function createOrUpdateCarEntity() {
  if (!viewer || !window.Cesium) return;
  const Cesium = window.Cesium;
  if (carEntity) {
    viewer.entities.remove(carEntity);
    carEntity = null;
  }

  const spec = CAR_SPECS[currentCarType];
  updateCarTransforms();

  const modelOpts = {
    uri: spec.uri,
    scale: spec.scale,
    minimumPixelSize: 32,
    color: Cesium.Color.WHITE,
    colorBlendMode: Cesium.ColorBlendMode.MIX,
    colorBlendAmount: 0.0,
    lightColor: new Cesium.Cartesian3(2.2, 2.15, 2.05)
  };
  if (Cesium.ShadowMode) {
    modelOpts.shadows = Cesium.ShadowMode.ENABLED;
  }

  carEntity = viewer.entities.add({
    id: 'sangam-player-car',
    name: spec.name,
    position: new Cesium.CallbackProperty(() => carCartesian, false),
    orientation: new Cesium.CallbackProperty(() => carOrientation, false),
    model: modelOpts
  });
  carEntity.show = camMode !== 'hood';
  applyPaintToEntity();
}

document.querySelectorAll('[data-car]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const t = btn.dataset.car;
    if (!CAR_SPECS[t]) return;
    currentCarType = t;
    document.querySelectorAll('[data-car]').forEach((b) => b.classList.toggle('active', b === btn));
    audio.setMode(CAR_SPECS[t].sound);
    createOrUpdateCarEntity();
    showToast(`🚘 ${CAR_SPECS[t].name} 출고 완료`);
  });
});

document.querySelectorAll('.swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    currentPaintHex = btn.dataset.color;
    document.querySelectorAll('.swatch').forEach((b) => b.classList.toggle('active', b === btn));
    applyPaintToEntity();
  });
});

function setCamMode(nextId) {
  camMode = nextId;
  camState.orbitYawOffset = 0;
  camState.orbitPitchOffset = 0;
  const meta = CAM_MODES.find((m) => m.id === camMode) || CAM_MODES[0];
  if (camLabel) camLabel.textContent = meta.label;

  if (viewer && viewer.scene && viewer.scene.screenSpaceCameraController) {
    viewer.scene.screenSpaceCameraController.enableInputs = camMode === 'drone';
  }
  if (carEntity) carEntity.show = camMode !== 'hood';

  if (camMode === 'drone' && viewer && window.Cesium) {
    const Cesium = window.Cesium;
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(car.lon - 0.001, car.lat - 0.0012, car.alt + 135),
      orientation: {
        heading: car.headingRad,
        pitch: Cesium.Math.toRadians(-34),
        roll: 0
      },
      duration: 0.9
    });
  }
  showToast(meta.toast);
}

function cycleCamMode() {
  const idx = CAM_MODES.findIndex((m) => m.id === camMode);
  setCamMode(CAM_MODES[(idx + 1) % CAM_MODES.length].id);
}

document.getElementById('cycleCamBtn').addEventListener('click', cycleCamMode);

document.getElementById('toggleAudioBtn').addEventListener('click', () => {
  const nextMuted = !audio.muted;
  audio.setMuted(nextMuted);
  if (audioIco) audioIco.textContent = nextMuted ? '🔇' : '🔊';
  showToast(nextMuted ? '🔇 사운드 음소거' : '🔊 엔진 사운드 켜짐');
});

const hornBtn = document.getElementById('hornBtn');
hornBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.horn(true);
});
const releaseHorn = () => audio.horn(false);
hornBtn.addEventListener('pointerup', releaseHorn);
hornBtn.addEventListener('pointerleave', releaseHorn);
hornBtn.addEventListener('pointercancel', releaseHorn);

document.getElementById('resetSpotBtn').addEventListener('click', () => spawnCarAtSpot(currentSpot));

document.getElementById('toggleRoads').addEventListener('click', (e) => {
  roadsVisible = !roadsVisible;
  e.currentTarget.classList.toggle('active', roadsVisible);
  if (roadOverlay) roadOverlay.setVisible(roadsVisible);
});

document.getElementById('toggleBuildings').addEventListener('click', (e) => {
  buildingsVisible = !buildingsVisible;
  e.currentTarget.classList.toggle('active', buildingsVisible);
  try {
    const layer = vwMap && vwMap.getLayerElement && vwMap.getLayerElement('facility_build');
    if (layer) {
      if (buildingsVisible) layer.show();
      else layer.hide();
    }
  } catch (_) {}
});

document.getElementById('togglePins').addEventListener('click', (e) => {
  pinsVisible = !pinsVisible;
  e.currentTarget.classList.toggle('active', pinsVisible);
  for (const ent of pinEntities) ent.show = pinsVisible;
});

function applySolarTime(preset) {
  if (!viewer || !window.Cesium) return;
  const Cesium = window.Cesium;
  const kstHour = preset === 'morning' ? 9.0 : preset === 'sunset' ? 17.8 : 13.0;
  const utc = new Date(Date.UTC(2026, 4, 15, Math.floor(kstHour - 9), Math.round((kstHour % 1) * 60), 0));
  if (viewer.clock) {
    viewer.clock.currentTime = Cesium.JulianDate.fromDate(utc);
    viewer.clock.shouldAnimate = false;
  }
  if (viewer.scene && viewer.scene.globe) {
    viewer.scene.globe.enableLighting = preset !== 'noon';
  }
}

document.querySelectorAll('.solar-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.solar-btn').forEach((b) => b.classList.toggle('active', b === btn));
    applySolarTime(btn.dataset.solar);
  });
});

// =========================================================================
// Place Search (/api/dmc-search) -> Spawns Safely on Nearest Open Road
// =========================================================================
const searchForm = document.getElementById('searchForm');
const searchInput = document.getElementById('searchInput');
const searchResults = document.getElementById('searchResults');

searchForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = searchInput.value.trim();
  if (!q) {
    searchResults.classList.add('hidden');
    return;
  }
  searchResults.innerHTML = '<div class="search-empty">검색 중...</div>';
  searchResults.classList.remove('hidden');

  try {
    const headers = {};
    try {
      const lk = localStorage.getItem('dmc_vworld_key');
      if (lk) headers['x-vworld-key'] = lk;
    } catch (_) {}

    const res = await fetch(`/api/dmc-search?q=${encodeURIComponent(q)}`, { headers });
    const data = await res.json();
    const items = data.items || [];
    if (!items.length) {
      searchResults.innerHTML = '<div class="search-empty">결과가 없습니다. (예: 상암 MBC, 누리꿈스퀘어)</div>';
      return;
    }
    searchResults.innerHTML = '';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-item';
      btn.innerHTML = `<span class="search-item-title"></span><span class="search-item-addr"></span>`;
      btn.querySelector('.search-item-title').textContent = item.title;
      btn.querySelector('.search-item-addr').textContent = item.road || item.parcel || item.category || '';
      btn.addEventListener('click', () => {
        searchResults.classList.add('hidden');
        navDrawer.classList.add('hidden');
        toggleDrawerBtn.classList.remove('active');
        searchInput.blur();
        spawnCarAtSpot({
          id: 'search',
          name: item.title,
          sub: item.road || '',
          lat: item.lat,
          lon: item.lon,
          heading: 311
        });
      });
      searchResults.appendChild(btn);
    }
  } catch (_) {
    searchResults.innerHTML = '<div class="search-empty">검색은 Netlify 배포 환경에서 동작합니다.</div>';
  }
});

// =========================================================================
// Driving Controls (Keyboard + Mobile Racing Pedals + Chase Look)
// =========================================================================
const keys = {};

window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  audio.ensureInit();
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  if (!e.repeat) {
    if (e.code === 'KeyC') cycleCamMode();
    if (e.code === 'KeyR') spawnCarAtSpot(currentSpot);
    if (e.code === 'KeyH') audio.horn(true);
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'KeyH') audio.horn(false);
});

window.addEventListener('blur', () => {
  for (const k of Object.keys(keys)) keys[k] = false;
  audio.horn(false);
});

function bindPedal(id, code) {
  const el = document.getElementById(id);
  if (!el) return;
  const down = (e) => {
    e.preventDefault();
    audio.ensureInit();
    keys[code] = true;
  };
  const up = () => {
    keys[code] = false;
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointerleave', up);
  el.addEventListener('pointercancel', up);
}
bindPedal('mLeft', 'KeyA');
bindPedal('mRight', 'KeyD');
bindPedal('mGas', 'KeyW');
bindPedal('mBrake', 'KeyS');
bindPedal('mBoost', 'ShiftLeft');

const vmapEl = document.getElementById('vmap');
vmapEl.addEventListener('pointerdown', (e) => {
  if (camMode !== 'chase') return;
  camState.dragging = true;
  camState.lastX = e.clientX;
  camState.lastY = e.clientY;
});
window.addEventListener('pointerup', () => {
  camState.dragging = false;
});
window.addEventListener('pointermove', (e) => {
  if (!camState.dragging || camMode !== 'chase') return;
  camState.orbitYawOffset += (e.clientX - camState.lastX) * 0.0055;
  camState.orbitPitchOffset = Math.max(-0.3, Math.min(0.42, camState.orbitPitchOffset + (e.clientY - camState.lastY) * 0.004));
  camState.lastX = e.clientX;
  camState.lastY = e.clientY;
});

// =========================================================================
// 3D Landmark Pins
// =========================================================================
function createLandmarkPins() {
  if (!viewer || !window.Cesium) return;
  const Cesium = window.Cesium;
  pinEntities = [];
  for (const lm of LANDMARK_PINS) {
    const ent = viewer.entities.add({
      id: `pin-${lm.id}`,
      position: Cesium.Cartesian3.fromDegrees(lm.lon, lm.lat, lm.h),
      point: {
        pixelSize: lm.hero ? 7 : 5,
        color: Cesium.Color.fromCssColorString(lm.hero ? '#38bdf8' : '#34d399'),
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY
      },
      label: {
        text: lm.label,
        font: lm.hero ? '700 12px Pretendard, sans-serif' : '600 11px Pretendard, sans-serif',
        fillColor: Cesium.Color.WHITE,
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString(
          lm.hero ? 'rgba(15, 23, 42, 0.86)' : 'rgba(15, 23, 42, 0.72)'
        ),
        backgroundPadding: new Cesium.Cartesian2(8, 4),
        pixelOffset: new Cesium.Cartesian2(0, -14),
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(45, 2400),
        disableDepthTestDistance: Number.POSITIVE_INFINITY
      }
    });
    ent.show = pinsVisible;
    pinEntities.push(ent);
  }
}

// =========================================================================
// Outside-Sangam Secondary 3D Tile Building Wall Guard
// =========================================================================
function checkOutsideTileWall(probeLon, probeLat) {
  if (!viewer || !window.Cesium || !viewer.scene || typeof viewer.scene.sampleHeight !== 'function') {
    return false;
  }
  const Cesium = window.Cesium;
  try {
    const carto = Cesium.Cartographic.fromDegrees(probeLon, probeLat);
    const groundH = viewer.scene.globe.getHeight(carto);
    if (!Number.isFinite(groundH)) return false;
    const objectsToExclude = carEntity ? [carEntity] : [];
    const sceneH = viewer.scene.sampleHeight(carto, objectsToExclude);
    if (Number.isFinite(sceneH) && sceneH - groundH > 2.6) {
      return true;
    }
  } catch (_) {}
  return false;
}

// =========================================================================
// Main 60fps Driving Physics + Dual Building Collision + Chase Cam Loop
// =========================================================================
function compassCardinal(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function startDrivingLoop() {
  let lastNow = performance.now();
  let lastHudMs = 0;
  let tileCheckTick = 0;

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    if (!viewer || !window.Cesium) return;

    const Cesium = window.Cesium;
    const spec = CAR_SPECS[currentCarType];

    // 1. Read driving inputs
    const throttle = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
    const steerInput = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
    const handbrake = Boolean(keys['Space']);
    const wantBoost = Boolean(keys['ShiftLeft'] || keys['ShiftRight']) && throttle > 0 && car.nitro > 4;

    if (wantBoost) car.nitro = Math.max(0, car.nitro - 24 * dt);
    else car.nitro = Math.min(100, car.nitro + 15 * dt);

    // 2. Longitudinal vehicle physics
    const maxFwd = wantBoost ? spec.boostMs : spec.cruiseMs;
    const maxRev = -10.5;
    const accelRate = wantBoost ? spec.boostAccel : spec.accel;

    if (handbrake) {
      car.speedMs *= Math.pow(0.05, dt);
      if (Math.abs(car.speedMs) < 0.25) car.speedMs = 0;
    } else if (throttle > 0) {
      if (car.speedMs < 0) car.speedMs += 30 * dt;
      else car.speedMs += accelRate * dt;
    } else if (throttle < 0) {
      if (car.speedMs > 0.6) car.speedMs -= 30 * dt;
      else car.speedMs -= 10.5 * dt;
    } else {
      car.speedMs *= Math.pow(0.56, dt);
      if (Math.abs(car.speedMs) < 0.12) car.speedMs = 0;
    }
    car.speedMs = Math.max(maxRev, Math.min(maxFwd, car.speedMs));

    // 3. Speed-sensitive steering
    car.steerSmooth += (steerInput - car.steerSmooth) * Math.min(1, dt * 10);
    const absSpd = Math.abs(car.speedMs);
    if (absSpd > 0.15) {
      const revSign = car.speedMs >= 0 ? 1 : -1;
      const turnGain = 1.7 * Math.min(1, absSpd / 5.2) * (1 / (1 + absSpd * 0.022)) * (handbrake ? 1.4 : 1.0);
      car.headingRad += car.steerSmooth * turnGain * revSign * dt;
    }

    // 4. Advance & resolve Dual Building Wall Collision (1,447 Sangam OSM polygons + 3D Tile guard)
    const mPerLat = 111320.0;
    const mPerLon = 111320.0 * Math.cos((car.lat * Math.PI) / 180);
    const sinH = Math.sin(car.headingRad);
    const cosH = Math.cos(car.headingRad);

    const prevLon = car.lon;
    const prevLat = car.lat;
    const stepDist = car.speedMs * dt;
    const rawLon = prevLon + (sinH * stepDist) / mPerLon;
    const rawLat = prevLat + (cosH * stepDist) / mPerLat;

    // Layer 1: Deterministic 1,447 Sangam building polygon wall-sliding collision
    const col = collider.resolveCarCollision(rawLon, rawLat, prevLon, prevLat, spec.radiusM);
    car.lon = col.lon;
    car.lat = col.lat;

    if (col.collided) {
      // Compute head-on vs grazing component against wall normal
      const vEast = sinH * car.speedMs;
      const vNorth = cosH * car.speedMs;
      const intoWall = -(vEast * col.normalEast + vNorth * col.normalNorth);
      if (intoWall > 3.5) {
        triggerImpactFeedback(Math.min(1, intoWall / 28));
        // Head-on impact rebounds slightly; grazing scrape slides along wall with friction
        const grazing = Math.max(0, 1 - intoWall / (absSpd + 0.1));
        car.speedMs = grazing < 0.35 ? -Math.sign(car.speedMs) * Math.min(4.0, intoWall * 0.22) : car.speedMs * 0.72;
      } else {
        car.speedMs *= 0.92;
      }
    } else if (absSpd > 1.2 && ++tileCheckTick % 3 === 0) {
      // Layer 2: Outside Sangam 3D tile building wall check
      const dirSign = car.speedMs >= 0 ? 1 : -1;
      const probeLon = car.lon + (sinH * dirSign * 3.4) / mPerLon;
      const probeLat = car.lat + (cosH * dirSign * 3.4) / mPerLat;
      if (checkOutsideTileWall(probeLon, probeLat)) {
        car.lon = prevLon;
        car.lat = prevLat;
        if (absSpd > 4.0) triggerImpactFeedback(Math.min(1, absSpd / 28));
        car.speedMs = -dirSign * Math.min(3.5, absSpd * 0.25);
      }
    }

    // 5. Real-time VWorld terrain height & road slope clamping
    const targetAlt = sampleGroundHeight(car.lon, car.lat, car.alt);
    car.alt += (targetAlt - car.alt) * Math.min(1, dt * 12);

    const hAhead = sampleGroundHeight(car.lon + (sinH * 4) / mPerLon, car.lat + (cosH * 4) / mPerLat, targetAlt);
    const slopePitch = Math.atan2(hAhead - targetAlt, 4.0);
    const accelPitch = wantBoost ? -0.024 : throttle > 0 ? -0.01 : throttle < 0 && car.speedMs > 1 ? 0.02 : 0;
    car.pitchRad += (Math.max(-0.2, Math.min(0.2, slopePitch + accelPitch)) - car.pitchRad) * Math.min(1, dt * 8);

    const targetRoll = -car.steerSmooth * Math.min(1, absSpd / 18) * 0.06;
    car.rollRad += (targetRoll - car.rollRad) * Math.min(1, dt * 9);

    updateCarTransforms();

    // 6. Dynamic Forza-style Chase / Hood Camera
    camState.shake *= Math.pow(0.008, dt);

    if (camMode === 'chase') {
      let diff = car.headingRad - camState.headingRad;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      camState.headingRad += diff * Math.min(1, dt * 6.8);

      if (!camState.dragging && absSpd > 1.5) {
        camState.orbitYawOffset *= Math.pow(0.16, dt);
        camState.orbitPitchOffset *= Math.pow(0.16, dt);
      }

      const viewHeading = camState.headingRad + camState.orbitYawOffset;
      const spdFrac = Math.min(1, absSpd / spec.boostMs);
      const distBack = 10.8 + spdFrac * 3.8 + (wantBoost ? 1.8 : 0);
      const camH = 3.5 + spdFrac * 0.9;

      const shakeX = camState.shake > 0.01 ? (Math.random() - 0.5) * camState.shake * 0.45 : 0;
      const shakeY = camState.shake > 0.01 ? (Math.random() - 0.5) * camState.shake * 0.35 : 0;

      const camLon = car.lon - (Math.sin(viewHeading) * distBack) / mPerLon + shakeX / mPerLon;
      const camLat = car.lat - (Math.cos(viewHeading) * distBack) / mPerLat + shakeY / mPerLat;
      const groundAtCam = sampleGroundHeight(camLon, camLat, car.alt);
      const camAlt = Math.max(groundAtCam + 1.8, car.alt + camH);

      viewer.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(camLon, camLat, camAlt),
        orientation: {
          heading: viewHeading,
          pitch: Cesium.Math.toRadians(-10.5) - camState.orbitPitchOffset,
          roll: 0
        }
      });
    } else if (camMode === 'hood') {
      const hoodLon = car.lon + (sinH * 0.45) / mPerLon;
      const hoodLat = car.lat + (cosH * 0.45) / mPerLat;
      viewer.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(hoodLon, hoodLat, car.alt + spec.hoodHeight),
        orientation: {
          heading: car.headingRad,
          pitch: Cesium.Math.toRadians(-2.8) + car.pitchRad * 0.4,
          roll: car.rollRad * 0.35
        }
      });
    }

    // 7. Audio & Cockpit Gauge Updates
    audio.update(car.speedMs, wantBoost);

    const kmh = Math.round(absSpd * 3.6);
    if (speedVal) speedVal.textContent = String(kmh);
    if (gaugeArc) {
      const frac = Math.min(1, kmh / 220);
      gaugeArc.style.strokeDashoffset = (268 * (1 - frac)).toFixed(1);
    }
    if (nitroFill) nitroFill.style.width = `${Math.round(car.nitro)}%`;
    if (boostTag) boostTag.classList.toggle('active', wantBoost);

    if (gearBadge) {
      let g = 'D';
      gearBadge.classList.remove('reverse', 'sport');
      if (absSpd < 0.25 && throttle === 0) g = 'P';
      else if (car.speedMs < -0.2) {
        g = 'R';
        gearBadge.classList.add('reverse');
      } else if (wantBoost || kmh > 125) {
        g = 'S';
        gearBadge.classList.add('sport');
      }
      if (gearBadge.textContent !== g) gearBadge.textContent = g;
    }

    if (now - lastHudMs > 110) {
      lastHudMs = now;
      const deg = Math.round((((car.headingRad * 180) / Math.PI) % 360 + 360) % 360);
      if (headingText) headingText.textContent = `${compassCardinal(deg)} ${deg}°`;
      if (altText) altText.textContent = `${Math.round(car.alt)}m`;
      if (gpsText) gpsText.textContent = `${car.lat.toFixed(4)}, ${car.lon.toFixed(4)}`;
      if (compassNeedle) compassNeedle.style.transform = `rotate(${deg}deg)`;

      // Prefer real Ministry-of-Land road name from /api/dmc-roads, fallback to nearest landmark
      const realRoad = roadOverlay ? roadOverlay.findNearestRoadName(car.lon, car.lat) : '';
      let nearest = LANDMARK_PINS[0];
      let bestD = Infinity;
      for (const lm of LANDMARK_PINS) {
        const d = Math.hypot(lm.lat - car.lat, lm.lon - car.lon);
        if (d < bestD) {
          bestD = d;
          nearest = lm;
        }
      }
      if (locationReadout) {
        if (realRoad && bestD < 0.0035) locationReadout.textContent = `${realRoad} · ${nearest.label}`;
        else if (realRoad) locationReadout.textContent = `${realRoad} 주행 중`;
        else if (bestD < 0.004) locationReadout.textContent = `${nearest.label} 부근`;
        else locationReadout.textContent = '상암 DMC 일대 주행 중';
      }
    }
  }

  requestAnimationFrame(tick);
}

// =========================================================================
// VWorld WebGL 3.0 Initialization
// =========================================================================
function attachViewer(v) {
  if (viewer) return;
  viewer = v;

  try {
    const isMobile = window.innerWidth <= 860;
    viewer.resolutionScale = isMobile
      ? Math.min(window.devicePixelRatio || 1, 1.25)
      : Math.min(window.devicePixelRatio || 1, 1.5);

    if (viewer.scene) {
      viewer.scene.fog.enabled = true;
      viewer.scene.fog.density = 0.00012;
      if (viewer.scene.screenSpaceCameraController) {
        viewer.scene.screenSpaceCameraController.enableInputs = false;
      }
    }
  } catch (err) {
    console.warn('Viewer setup warning:', err);
  }

  tuneVWorldVisuals(viewer);
  createLandmarkPins();
  applySolarTime('noon');
  spawnCarAtSpot(ROAD_SPOTS[0], true);
  createOrUpdateCarEntity();
  hideLoading();
  showToast('🏎️ 부가티 미스트랄 출고 · W/↑ 키로 성암로 주행!');
  startDrivingLoop();

  // Load real Ministry of Land crisp asphalt & lane markings asynchronously
  loadSangamAsphaltOverlay(viewer).then((ov) => {
    roadOverlay = ov;
    if (roadOverlay) roadOverlay.setVisible(roadsVisible);
  });
}

function bootVWorld() {
  if (window.__DMC_VWORLD_NO_KEY__) {
    hideLoading();
    openKeyModal(
      '브이월드 API 키가 연결되지 않았습니다. Netlify VWORLD_API_KEY 설정 후 재배포하시거나 아래에 직접 입력하세요.'
    );
    return;
  }

  if (window.vworldIsValid === 'false') {
    hideLoading();
    const errMsg = window.vworldErrMsg || '인증키 또는 등록된 서비스URL(도메인)이 일치하지 않습니다.';
    openKeyModal(`브이월드 인증 오류: ${errMsg} (현재 주소: ${location.origin})`);
    return;
  }

  if (!window.vw || typeof window.vw.Map !== 'function') {
    hideLoading();
    openKeyModal('브이월드 WebGL 3.0 스크립트를 불러오지 못했습니다. 키/도메인 설정을 확인해 주세요.');
    return;
  }

  if (loadingSub) loadingSub.textContent = '상암 DMC 실사 3D 도로 · 부가티 미스트랄 준비 중...';

  const sp = ROAD_SPOTS[0];
  const options = {
    mapId: 'vmap',
    initPosition: new window.vw.CameraPosition(
      new window.vw.CoordZ(sp.lon, sp.lat, 85),
      new window.vw.Direction(sp.heading, -16, 0)
    ),
    logo: true,
    navigation: false
  };

  window.vw.ws3dInitCallBack = function () {
    if (window.ws3d && window.ws3d.viewer) {
      attachViewer(window.ws3d.viewer);
    } else {
      hideLoading();
    }
  };

  try {
    vwMap = new window.vw.Map();
    vwMap.setOption(options);
    if (typeof vwMap.setMapId === 'function') vwMap.setMapId('vmap');
    if (typeof vwMap.setInitPosition === 'function') vwMap.setInitPosition(options.initPosition);
    if (typeof vwMap.setLogoVisible === 'function') vwMap.setLogoVisible(true);
    if (typeof vwMap.setNavigationZoomVisible === 'function') vwMap.setNavigationZoomVisible(false);
    vwMap.start();
  } catch (err) {
    console.error('VWorld init error:', err);
    hideLoading();
    openKeyModal(`지도 초기화 오류: ${err?.message || err}`);
    return;
  }

  let tries = 0;
  const poll = setInterval(() => {
    tries++;
    if (window.ws3d && window.ws3d.viewer) {
      clearInterval(poll);
      attachViewer(window.ws3d.viewer);
    } else if (tries > 60) {
      clearInterval(poll);
      hideLoading();
    }
  }, 150);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootVWorld);
} else {
  bootVWorld();
}
