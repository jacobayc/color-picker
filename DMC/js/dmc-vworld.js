/**
 * SANGAM DMC DRIVE — Real-World 3D Car Driving Simulator on VWorld WebGL 3D API 3.0 (CesiumJS)
 *
 * - Drives sculpted PBR 3D car GLB models (Sport Sedan / Flagship SUV) across real Sangam DMC roads
 * - Real-time VWorld terrain height & slope clamping via ws3d.viewer.scene.globe.getHeight()
 * - Car physics: throttle, reverse, speed-sensitive steering, handbrake drift, turbo boost, P/R/N/D/S gear
 * - 3 Cameras: Spring-damped Chase Cam (with mouse look-around), 1st-Person Hood Cam, Free Drone Cam
 * - Web Audio API dynamic engine synth (Sport / SUV) + dual-tone horn (H)
 * - Curated 10 Sangam road spawns + live VWorld place search (/api/dmc-search)
 */

const ROAD_SPOTS = [
  { id: 'seongam_mbc', name: '성암로 (MBC ↔ TRUTEC)', sub: '6차선 핵심 대로 · 기본 출발', lat: 37.58002, lon: 126.89018, heading: 311 },
  { id: 'dms_media', name: 'DMS 미디어스트리트', sub: 'SBS · YTN · CJ ENM 앞', lat: 37.57892, lon: 126.89205, heading: 312 },
  { id: 'worldcup_buk', name: '월드컵북로 대로', sub: '누리꿈스퀘어 · 방송가 중심', lat: 37.57845, lon: 126.88935, heading: 312 },
  { id: 'dmc_station', name: '디지털미디어시티역', sub: '환승대로 · 공항철도 앞', lat: 37.57642, lon: 126.89815, heading: 310 },
  { id: 'japanese_guryong', name: '서울일본인학교 · 구룡공원', sub: '상암 서북부 주거·공원길', lat: 37.58255, lon: 126.88495, heading: 312 },
  { id: 'bulgwangcheon', name: '불광천변 도로', sub: '불광천 수변 주행 코스', lat: 37.57482, lon: 126.90055, heading: 215 },
  { id: 'maebong', name: '매봉산 · 문화비축기지', sub: '오르막 와인딩 코스', lat: 37.57245, lon: 126.89355, heading: 225 },
  { id: 'stadium', name: '서울월드컵경기장', sub: '경기장 서문 광폭 대로', lat: 37.56865, lon: 126.89505, heading: 315 },
  { id: 'haneul', name: '하늘공원 · 난지천로', sub: '평화의공원 진입 대로', lat: 37.56985, lon: 126.88565, heading: 310 },
  { id: 'susaek', name: '수색로 고속 직선구간', sub: '최고속 부스트 테스트', lat: 37.58082, lon: 126.89425, heading: 310 }
];

const LANDMARK_PINS = [
  { id: 'mbc', label: 'MBC 상암 신사옥', lat: 37.58102, lon: 126.8910, h: 86, hero: true },
  { id: 'sbs', label: 'SBS 프리즘타워', lat: 37.57973, lon: 126.89292, h: 94, hero: true },
  { id: 'ytn', label: 'YTN 뉴스퀘어', lat: 37.57914, lon: 126.89216, h: 94, hero: true },
  { id: 'cj', label: 'CJ ENM 센터', lat: 37.57845, lon: 126.89157, h: 96, hero: true },
  { id: 'nuritkum', label: '누리꿈스퀘어', lat: 37.57917, lon: 126.89018, h: 80, hero: false },
  { id: 'trutec', label: 'TRUTEC 빌딩', lat: 37.58113, lon: 126.88806, h: 72, hero: true },
  { id: 'dmc', label: '디지털미디어시티역', lat: 37.5765, lon: 126.8989, h: 48, hero: true },
  { id: 'japanese', label: '서울일본인학교', lat: 37.58354, lon: 126.88396, h: 40, hero: false },
  { id: 'guryong', label: '구룡근린공원', lat: 37.58318, lon: 126.88361, h: 44, hero: false },
  { id: 'stadium', label: '서울월드컵경기장', lat: 37.5683, lon: 126.8973, h: 72, hero: true }
];

const CAR_SPECS = {
  sport: {
    name: '스포츠 세단',
    uri: new URL('../assets/car-sport.glb', import.meta.url).href,
    cruiseMs: 28.0, // ~100 km/h
    boostMs: 49.0,  // ~176 km/h
    accel: 14.5,
    boostAccel: 24.0,
    hoodHeight: 1.52,
    sound: 'sport'
  },
  suv: {
    name: '플래그십 SUV',
    uri: new URL('../assets/car-suv.glb', import.meta.url).href,
    cruiseMs: 25.0, // ~90 km/h
    boostMs: 42.0,  // ~151 km/h
    accel: 12.2,
    boostAccel: 19.5,
    hoodHeight: 1.88,
    sound: 'suv'
  }
};

// =========================================================================
// Web Audio API Engine Synth & Dual-Tone Car Horn
// =========================================================================
class DriveAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ready = false;
    this.mode = 'sport';
    this.osc1 = null;
    this.osc2 = null;
    this.filter = null;
    this.gain = null;
    this.hornGain = null;
  }

  ensureInit(mode = this.mode) {
    this.mode = mode;
    if (this.muted) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ready) return;

    const ctx = this.ctx;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0.0;

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 240;

    this.osc1 = ctx.createOscillator();
    this.osc2 = ctx.createOscillator();
    this.applyModeTimbre();

    const g2 = ctx.createGain();
    g2.gain.value = 0.42;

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
    if (this.mode === 'sport') {
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'triangle';
    } else {
      this.osc1.type = 'triangle';
      this.osc2.type = 'sine';
    }
  }

  setMode(mode) {
    this.mode = mode;
    this.applyModeTimbre();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.gain && this.ctx) {
      this.gain.gain.setTargetAtTime(muted ? 0 : 0.025, this.ctx.currentTime, 0.06);
    }
  }

  update(speedMs, boosting) {
    if (!this.ready || this.muted || !this.ctx || !this.gain) return;
    const now = this.ctx.currentTime;
    const ratio = Math.min(1.25, Math.abs(speedMs) / 42);
    const baseFreq = this.mode === 'sport' ? 54 : 44;
    const freq1 = baseFreq + ratio * (boosting ? 145 : 105);
    const freq2 = freq1 * (this.mode === 'sport' ? 1.5 : 2.0);
    const cutoff = (this.mode === 'sport' ? 220 : 180) + ratio * (boosting ? 1250 : 760);
    const vol = 0.018 + ratio * (boosting ? 0.075 : 0.048);

    this.osc1.frequency.setTargetAtTime(freq1, now, 0.05);
    this.osc2.frequency.setTargetAtTime(freq2, now, 0.05);
    this.filter.frequency.setTargetAtTime(cutoff, now, 0.06);
    this.gain.gain.setTargetAtTime(vol, now, 0.06);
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

// =========================================================================
// DOM Elements & State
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

const keyModal = document.getElementById('keyModal');
const keyModalMsg = document.getElementById('keyModalMsg');
const keyInput = document.getElementById('keyInput');
const domainInput = document.getElementById('domainInput');

let vwMap = null;
let viewer = null;
let carEntity = null;
let pinEntities = [];
let buildingsVisible = true;
let pinsVisible = true;

let currentSpot = ROAD_SPOTS[0];
let currentCarType = 'sport';
let currentPaintHex = '#eef4ff';
let camMode = 'chase'; // 'chase' | 'hood' | 'drone'
const CAM_MODES = [
  { id: 'chase', label: '체이스', toast: '🎥 3인칭 체이스 캠' },
  { id: 'hood', label: '운전석', toast: '🚘 1인칭 보닛 운전석 뷰' },
  { id: 'drone', label: '드론', toast: '🚁 자유 드론 뷰 (마우스 드래그/휠 자유 조작)' }
];

// Vehicle dynamic state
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

// Camera spring-follow state
const camState = {
  headingRad: car.headingRad,
  orbitYawOffset: 0,
  orbitPitchOffset: 0,
  dragging: false,
  lastX: 0,
  lastY: 0
};

// Reusable Cesium position/orientation updated every frame via CallbackProperty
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
// Drawer, Spot Selector, Car Selector & Color Swatches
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

function updateCarTransforms() {
  if (!window.Cesium) return;
  const Cesium = window.Cesium;
  carCartesian = Cesium.Cartesian3.fromDegrees(car.lon, car.lat, car.alt + 0.08);
  // Our GLB nose faces +X; in Cesium ENU +X = East, so compassHeading - PI/2 aligns nose to compass heading!
  const hpr = new Cesium.HeadingPitchRoll(
    car.headingRad - Math.PI / 2,
    car.pitchRad,
    car.rollRad
  );
  carOrientation = Cesium.Transforms.headingPitchRollQuaternion(carCartesian, hpr);
}

function spawnCarAtSpot(spot, silent = false) {
  currentSpot = spot;
  car.lon = spot.lon;
  car.lat = spot.lat;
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
      destination: Cesium.Cartesian3.fromDegrees(car.lon - 0.0012, car.lat - 0.0012, car.alt + 140),
      orientation: {
        heading: car.headingRad,
        pitch: Cesium.Math.toRadians(-32),
        roll: 0
      },
      duration: 1.0
    });
  }
  if (!silent) showToast(`📍 ${spot.name} 도로 출발`);
}

function createOrUpdateCarEntity() {
  if (!viewer || !window.Cesium) return;
  const Cesium = window.Cesium;
  if (carEntity) {
    viewer.entities.remove(carEntity);
    carEntity = null;
  }

  const spec = CAR_SPECS[currentCarType];
  const color = Cesium.Color.fromCssColorString(currentPaintHex);
  updateCarTransforms();

  carEntity = viewer.entities.add({
    id: 'sangam-player-car',
    name: spec.name,
    position: new Cesium.CallbackProperty(() => carCartesian, false),
    orientation: new Cesium.CallbackProperty(() => carOrientation, false),
    model: {
      uri: spec.uri,
      scale: 1.15,
      minimumPixelSize: 28,
      color,
      colorBlendMode: Cesium.ColorBlendMode.MIX,
      colorBlendAmount: currentPaintHex === '#eef4ff' ? 0.08 : 0.42
    }
  });
}

// Car type buttons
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

// Paint color swatches
document.querySelectorAll('.swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    currentPaintHex = btn.dataset.color;
    document.querySelectorAll('.swatch').forEach((b) => b.classList.toggle('active', b === btn));
    if (carEntity && carEntity.model && window.Cesium) {
      carEntity.model.color = window.Cesium.Color.fromCssColorString(currentPaintHex);
      carEntity.model.colorBlendAmount = currentPaintHex === '#eef4ff' ? 0.08 : 0.45;
    }
  });
});

// Camera mode switch
function setCamMode(nextId) {
  camMode = nextId;
  camState.orbitYawOffset = 0;
  camState.orbitPitchOffset = 0;
  const meta = CAM_MODES.find((m) => m.id === camMode) || CAM_MODES[0];
  if (camLabel) camLabel.textContent = meta.label;

  if (viewer && viewer.scene && viewer.scene.screenSpaceCameraController) {
    // Enable full native Cesium drag/zoom in Drone mode; lock native pan in Chase/Hood so car drives cleanly
    viewer.scene.screenSpaceCameraController.enableInputs = camMode === 'drone';
  }
  if (carEntity) {
    carEntity.show = camMode !== 'hood';
  }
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
  const next = CAM_MODES[(idx + 1) % CAM_MODES.length];
  setCamMode(next.id);
}

document.getElementById('cycleCamBtn').addEventListener('click', cycleCamMode);

// Audio toggle
document.getElementById('toggleAudioBtn').addEventListener('click', () => {
  const nextMuted = !audio.muted;
  audio.setMuted(nextMuted);
  if (audioIco) audioIco.textContent = nextMuted ? '🔇' : '🔊';
  showToast(nextMuted ? '🔇 사운드 음소거' : '🔊 엔진 사운드 켜짐');
});

// Horn & Reset buttons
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

// Layer toggles & Solar time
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
  const kstHour = preset === 'morning' ? 8.5 : preset === 'sunset' ? 18.1 : 13.0;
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
// Place Search (/api/dmc-search) -> Spawns Car Right at Searched Location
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
// Driving Input (Keyboard + Mobile Racing Pedals + Chase Cam Mouse Look)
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

// Mouse drag look-around in Chase Camera (snaps smoothly back behind car when driving!)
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
  camState.orbitPitchOffset = Math.max(-0.35, Math.min(0.45, camState.orbitPitchOffset + (e.clientY - camState.lastY) * 0.004));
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
          lm.hero ? 'rgba(15, 23, 42, 0.84)' : 'rgba(15, 23, 42, 0.72)'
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
// Main 60fps Driving Physics + Camera + Cockpit Gauge Loop
// =========================================================================
function compassCardinal(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function startDrivingLoop() {
  let lastNow = performance.now();
  let lastHudMs = 0;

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

    if (wantBoost) {
      car.nitro = Math.max(0, car.nitro - 26 * dt);
    } else {
      car.nitro = Math.min(100, car.nitro + 14 * dt);
    }

    // 2. Longitudinal vehicle physics
    const maxFwd = wantBoost ? spec.boostMs : spec.cruiseMs;
    const maxRev = -9.5; // ~ -34 km/h
    const accelRate = wantBoost ? spec.boostAccel : spec.accel;

    if (handbrake) {
      car.speedMs *= Math.pow(0.06, dt);
      if (Math.abs(car.speedMs) < 0.25) car.speedMs = 0;
    } else if (throttle > 0) {
      if (car.speedMs < 0) car.speedMs += 28 * dt;
      else car.speedMs += accelRate * dt;
    } else if (throttle < 0) {
      if (car.speedMs > 0.6) car.speedMs -= 28 * dt; // braking
      else car.speedMs -= 9.5 * dt; // reversing
    } else {
      // Smooth aerodynamic + rolling drag
      car.speedMs *= Math.pow(0.55, dt);
      if (Math.abs(car.speedMs) < 0.12) car.speedMs = 0;
    }
    car.speedMs = Math.max(maxRev, Math.min(maxFwd, car.speedMs));

    // 3. Speed-sensitive steering & body dynamics
    car.steerSmooth += (steerInput - car.steerSmooth) * Math.min(1, dt * 10);
    const absSpd = Math.abs(car.speedMs);
    if (absSpd > 0.15) {
      const revSign = car.speedMs >= 0 ? 1 : -1;
      // Agile at city speed, stable at high boost speed
      const turnGain = 1.65 * Math.min(1, absSpd / 5.5) * (1 / (1 + absSpd * 0.025)) * (handbrake ? 1.4 : 1.0);
      car.headingRad += car.steerSmooth * turnGain * revSign * dt;
    }

    // Move along Earth surface (EPSG:4326 meters -> degrees)
    const mPerLat = 111320.0;
    const mPerLon = 111320.0 * Math.cos((car.lat * Math.PI) / 180);
    const sinH = Math.sin(car.headingRad);
    const cosH = Math.cos(car.headingRad);

    const stepDist = car.speedMs * dt;
    car.lon += (sinH * stepDist) / mPerLon;
    car.lat += (cosH * stepDist) / mPerLat;

    // 4. Real-time VWorld terrain height & road slope clamping
    const targetAlt = sampleGroundHeight(car.lon, car.lat, car.alt);
    car.alt += (targetAlt - car.alt) * Math.min(1, dt * 12);

    const hAhead = sampleGroundHeight(car.lon + (sinH * 4) / mPerLon, car.lat + (cosH * 4) / mPerLat, targetAlt);
    const slopePitch = Math.atan2(hAhead - targetAlt, 4.0);
    const accelPitch = (wantBoost ? -0.028 : throttle > 0 ? -0.012 : throttle < 0 && car.speedMs > 1 ? 0.022 : 0);
    car.pitchRad += (Math.max(-0.22, Math.min(0.22, slopePitch + accelPitch)) - car.pitchRad) * Math.min(1, dt * 8);

    const targetRoll = -car.steerSmooth * Math.min(1, absSpd / 18) * 0.065;
    car.rollRad += (targetRoll - car.rollRad) * Math.min(1, dt * 9);

    updateCarTransforms();

    // 5. Update Driving Camera (Chase or Hood)
    if (camMode === 'chase') {
      // Smooth spring-damped chase heading follows car turns naturally
      let diff = car.headingRad - camState.headingRad;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      camState.headingRad += diff * Math.min(1, dt * 6.5);

      // Slowly recenter mouse orbit offset while driving forward
      if (!camState.dragging && absSpd > 1.5) {
        camState.orbitYawOffset *= Math.pow(0.18, dt);
        camState.orbitPitchOffset *= Math.pow(0.18, dt);
      }

      const viewHeading = camState.headingRad + camState.orbitYawOffset;
      const spdFrac = Math.min(1, absSpd / spec.boostMs);
      const distBack = 14.5 + spdFrac * 4.5 + (wantBoost ? 2.0 : 0);
      const camH = 4.6 + spdFrac * 1.1;

      const camLon = car.lon - (Math.sin(viewHeading) * distBack) / mPerLon;
      const camLat = car.lat - (Math.cos(viewHeading) * distBack) / mPerLat;
      const groundAtCam = sampleGroundHeight(camLon, camLat, car.alt);
      const camAlt = Math.max(groundAtCam + 2.2, car.alt + camH);

      viewer.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(camLon, camLat, camAlt),
        orientation: {
          heading: viewHeading,
          pitch: Cesium.Math.toRadians(-13.5) - camState.orbitPitchOffset,
          roll: 0
        }
      });
    } else if (camMode === 'hood') {
      const hoodLon = car.lon + (sinH * 0.5) / mPerLon;
      const hoodLat = car.lat + (cosH * 0.5) / mPerLat;
      viewer.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(hoodLon, hoodLat, car.alt + spec.hoodHeight),
        orientation: {
          heading: car.headingRad,
          pitch: Cesium.Math.toRadians(-3.5) + car.pitchRad * 0.4,
          roll: car.rollRad * 0.35
        }
      });
    }

    // 6. Audio & Cockpit Gauge Updates
    audio.update(car.speedMs, wantBoost);

    const kmh = Math.round(absSpd * 3.6);
    if (speedVal) speedVal.textContent = String(kmh);
    if (gaugeArc) {
      const frac = Math.min(1, kmh / 180);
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
      } else if (wantBoost || kmh > 110) {
        g = 'S';
        gearBadge.classList.add('sport');
      }
      if (gearBadge.textContent !== g) gearBadge.textContent = g;
    }

    // Throttled 10fps compass & location telemetry
    if (now - lastHudMs > 100) {
      lastHudMs = now;
      const deg = Math.round((((car.headingRad * 180) / Math.PI) % 360 + 360) % 360);
      if (headingText) headingText.textContent = `${compassCardinal(deg)} ${deg}°`;
      if (altText) altText.textContent = `${Math.round(car.alt)}m`;
      if (gpsText) gpsText.textContent = `${car.lat.toFixed(4)}, ${car.lon.toFixed(4)}`;
      if (compassNeedle) compassNeedle.style.transform = `rotate(${deg}deg)`;

      let nearest = LANDMARK_PINS[0];
      let bestD = Infinity;
      for (const lm of LANDMARK_PINS) {
        const d = Math.hypot(lm.lat - car.lat, lm.lon - car.lon);
        if (d < bestD) {
          bestD = d;
          nearest = lm;
        }
      }
      if (locationReadout && nearest) {
        locationReadout.textContent = bestD < 0.004 ? `${nearest.label} 부근` : '상암 DMC 일대 주행 중';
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
      viewer.scene.fog.density = 0.00014;
      if (viewer.scene.screenSpaceCameraController) {
        viewer.scene.screenSpaceCameraController.enableInputs = false; // Chase mode default
      }
    }
  } catch (err) {
    console.warn('Viewer setup warning:', err);
  }

  createLandmarkPins();
  applySolarTime('noon');
  spawnCarAtSpot(ROAD_SPOTS[0], true);
  createOrUpdateCarEntity();
  hideLoading();
  showToast('🚗 W/↑ 키를 눌러 상암 성암로를 주행하세요!');
  startDrivingLoop();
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

  if (loadingSub) loadingSub.textContent = '상암 DMC 실사 3D 도로 · 차량 모델 준비 중...';

  const sp = ROAD_SPOTS[0];
  const options = {
    mapId: 'vmap',
    initPosition: new window.vw.CameraPosition(
      new window.vw.CoordZ(sp.lon, sp.lat, 85),
      new window.vw.Direction(sp.heading, -18, 0)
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
