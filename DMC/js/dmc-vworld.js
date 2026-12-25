/**
 * Sangam DMC Real 3D City Explorer — Powered by VWorld WebGL 3D API 3.0 (CesiumJS engine).
 * Features:
 * - Real government aerial photogrammetry 3D buildings & terrain (MBC, SBS, YTN, CJ ENM, TRUTEC, etc.)
 * - Curated 13 Sangam DMC landmarks with drone / street-level / top-down camera views
 * - WASD / Arrows / Q-E free-flight + mobile touch pad + 360° orbit auto-tour
 * - Real-time VWorld place search via /api/dmc-search
 * - 3D building layer toggle, 3D floating landmark pins, solar time-of-day lighting, live compass & telemetry
 */

const LANDMARKS = [
  {
    id: 'overview',
    label: '상암 DMC 스카이라인',
    lat: 37.5802,
    lon: 126.8908,
    cam: { lon: 126.8895, lat: 37.5752, alt: 330, heading: 12, pitch: -28 },
    pin: false
  },
  {
    id: 'mbc',
    label: 'MBC 상암 신사옥',
    lat: 37.58102,
    lon: 126.8910,
    cam: { lon: 126.8898, lat: 37.5792, alt: 165, heading: 28, pitch: -26 },
    pin: true,
    pinHeight: 88
  },
  {
    id: 'sbs',
    label: 'SBS 프리즘타워',
    lat: 37.57973,
    lon: 126.89292,
    cam: { lon: 126.8914, lat: 37.5782, alt: 170, heading: 36, pitch: -28 },
    pin: true,
    pinHeight: 96
  },
  {
    id: 'ytn',
    label: 'YTN 뉴스퀘어',
    lat: 37.57914,
    lon: 126.89216,
    cam: { lon: 126.8907, lat: 37.5777, alt: 160, heading: 38, pitch: -27 },
    pin: true,
    pinHeight: 96
  },
  {
    id: 'cj',
    label: 'CJ ENM 센터',
    lat: 37.57845,
    lon: 126.89157,
    cam: { lon: 126.8901, lat: 37.5770, alt: 165, heading: 38, pitch: -27 },
    pin: true,
    pinHeight: 98
  },
  {
    id: 'nuritkum',
    label: '누리꿈스퀘어',
    lat: 37.57917,
    lon: 126.89018,
    cam: { lon: 126.8886, lat: 37.5777, alt: 155, heading: 40, pitch: -28 },
    pin: true,
    pinHeight: 84
  },
  {
    id: 'trutec',
    label: 'TRUTEC 빌딩',
    lat: 37.58113,
    lon: 126.88806,
    cam: { lon: 126.8895, lat: 37.5797, alt: 145, heading: -38, pitch: -26 },
    pin: true,
    pinHeight: 74
  },
  {
    id: 'dmc',
    label: '디지털미디어시티역',
    lat: 37.5765,
    lon: 126.8989,
    cam: { lon: 126.8970, lat: 37.5745, alt: 195, heading: 38, pitch: -30 },
    pin: true,
    pinHeight: 48
  },
  {
    id: 'japanese',
    label: '서울일본인학교',
    lat: 37.58354,
    lon: 126.88396,
    cam: { lon: 126.8856, lat: 37.5820, alt: 130, heading: -40, pitch: -28 },
    pin: true,
    pinHeight: 42
  },
  {
    id: 'guryong',
    label: '구룡근린공원',
    lat: 37.58318,
    lon: 126.88361,
    cam: { lon: 126.8852, lat: 37.5815, alt: 145, heading: -36, pitch: -28 },
    pin: true,
    pinHeight: 44
  },
  {
    id: 'stream',
    label: '불광천',
    lat: 37.57465,
    lon: 126.9009,
    cam: { lon: 126.9022, lat: 37.5728, alt: 125, heading: -28, pitch: -24 },
    pin: true,
    pinHeight: 32
  },
  {
    id: 'maebong',
    label: '매봉산 · 문화비축기지',
    lat: 37.5718,
    lon: 126.8935,
    cam: { lon: 126.8915, lat: 37.5692, alt: 235, heading: 32, pitch: -28 },
    pin: true,
    pinHeight: 80
  },
  {
    id: 'stadium',
    label: '서울월드컵경기장',
    lat: 37.5683,
    lon: 126.8973,
    cam: { lon: 126.8938, lat: 37.5655, alt: 260, heading: 45, pitch: -30 },
    pin: true,
    pinHeight: 72
  }
];

const LM_MAP = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]));

const loadingOverlay = document.getElementById('loadingOverlay');
const loadingSub = document.getElementById('loadingSub');
const keyModal = document.getElementById('keyModal');
const keyModalMsg = document.getElementById('keyModalMsg');
const keyInput = document.getElementById('keyInput');
const domainInput = document.getElementById('domainInput');

const altReadout = document.getElementById('altReadout');
const pitchReadout = document.getElementById('pitchReadout');
const gpsReadout = document.getElementById('gpsReadout');
const nearReadout = document.getElementById('nearReadout');
const compassNeedle = document.getElementById('compassNeedle');

let vwMap = null;
let viewer = null;
let activeViewMode = 'drone'; // 'drone' | 'street' | 'top'
let activeLandmark = LM_MAP.overview;
let buildingsVisible = true;
let pinsVisible = true;
let orbitActive = false;
let orbitAngle = 0;
let pinEntities = [];
let searchEntity = null;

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
    const statusText =
      src === 'env'
        ? '현재 Netlify 환경변수(VWORLD_API_KEY)로 연결되어 있습니다.'
        : src === 'local'
        ? '현재 브라우저 로컬 저장 키로 연결되어 있습니다.'
        : '현재 브이월드 API 키가 설정되지 않았습니다. Netlify에 VWORLD_API_KEY를 등록하거나 아래에 직접 입력해 테스트하세요.';
    keyModalMsg.textContent = statusText;
  }
  keyModal.classList.remove('hidden');
}

function closeKeyModal() {
  keyModal.classList.add('hidden');
}

// Modal controls
document.getElementById('openKeyModalBtn').addEventListener('click', () => openKeyModal());
document.getElementById('closeKeyModalBtn').addEventListener('click', closeKeyModal);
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

function stopOrbit() {
  if (!orbitActive) return;
  orbitActive = false;
  document.getElementById('toggleOrbit').classList.remove('active');
}

/**
 * Compute camera pose for a given target & viewMode ('drone' | 'street' | 'top').
 */
function buildPoseForLandmark(lm, mode) {
  if (mode === 'top') {
    return { lon: lm.lon, lat: lm.lat, alt: lm.id === 'overview' ? 950 : 480, heading: 0, pitch: -88 };
  }
  if (mode === 'street') {
    // Low-altitude street-level vantage ~85m offset looking up/across at the real building facade
    const dLon = (lm.cam.lon - lm.lon) * 0.42;
    const dLat = (lm.cam.lat - lm.lat) * 0.42;
    return {
      lon: lm.lon + (Math.abs(dLon) > 0.0002 ? dLon : -0.0007),
      lat: lm.lat + (Math.abs(dLat) > 0.0002 ? dLat : -0.0007),
      alt: 38,
      heading: lm.cam.heading,
      pitch: -10
    };
  }
  return lm.cam;
}

function flyToPose({ lon, lat, alt, heading = 0, pitch = -30 }, duration = 1.4) {
  stopOrbit();
  if (viewer && window.Cesium) {
    const Cesium = window.Cesium;
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(lon, lat, alt),
      orientation: {
        heading: Cesium.Math.toRadians(heading),
        pitch: Cesium.Math.toRadians(pitch),
        roll: 0.0
      },
      duration
    });
    return;
  }
  if (vwMap && window.vw) {
    try {
      const pos = new window.vw.CameraPosition(
        new window.vw.CoordZ(lon, lat, alt),
        new window.vw.Direction(heading, pitch, 0)
      );
      vwMap.moveTo(pos);
    } catch (err) {
      console.warn('vwMap.moveTo error:', err);
    }
  }
}

function flyToLandmark(lm, duration = 1.4) {
  activeLandmark = lm;
  document.querySelectorAll('.tp-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.lm === lm.id);
  });
  flyToPose(buildPoseForLandmark(lm, activeViewMode), duration);
}

// Landmark strip buttons
document.querySelectorAll('.tp-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const lm = LM_MAP[btn.dataset.lm];
    if (lm) flyToLandmark(lm, 1.4);
  });
});

// View mode buttons (drone / street / top)
document.querySelectorAll('.view-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeViewMode = btn.dataset.view;
    document.querySelectorAll('.view-btn').forEach((b) => b.classList.toggle('active', b === btn));
    flyToLandmark(activeLandmark, 1.1);
  });
});

// Toggle 3D Buildings Layer ('facility_build')
document.getElementById('toggleBuildings').addEventListener('click', (e) => {
  buildingsVisible = !buildingsVisible;
  e.currentTarget.classList.toggle('active', buildingsVisible);
  try {
    const layer = vwMap && vwMap.getLayerElement && vwMap.getLayerElement('facility_build');
    if (layer) {
      if (buildingsVisible) layer.show();
      else layer.hide();
    }
  } catch (err) {
    console.warn('Building layer toggle warning:', err);
  }
});

// Toggle 3D Landmark Pins
document.getElementById('togglePins').addEventListener('click', (e) => {
  pinsVisible = !pinsVisible;
  e.currentTarget.classList.toggle('active', pinsVisible);
  for (const ent of pinEntities) {
    ent.show = pinsVisible;
  }
});

// Toggle 360° Auto Orbit Tour around active landmark
document.getElementById('toggleOrbit').addEventListener('click', (e) => {
  orbitActive = !orbitActive;
  e.currentTarget.classList.toggle('active', orbitActive);
  if (orbitActive && viewer && window.Cesium) {
    orbitAngle = viewer.camera.heading;
  }
});

// Compass click -> reset heading to North (0°)
document.getElementById('compassBtn').addEventListener('click', () => {
  if (!viewer || !window.Cesium) return;
  stopOrbit();
  const Cesium = window.Cesium;
  const carto = viewer.camera.positionCartographic;
  if (!carto) return;
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromRadians(carto.longitude, carto.latitude, carto.height),
    orientation: {
      heading: 0,
      pitch: viewer.camera.pitch,
      roll: 0
    },
    duration: 0.7
  });
});

// Solar lighting presets (Morning / Noon / Sunset in KST = UTC+9)
function applySolarTime(preset) {
  if (!viewer || !window.Cesium) return;
  const Cesium = window.Cesium;
  // Use clear late-spring Seoul day (May 15) for crisp architectural sun angles
  const kstHour = preset === 'morning' ? 8.5 : preset === 'sunset' ? 18.2 : 13.0;
  const utcDate = new Date(Date.UTC(2026, 4, 15, Math.floor(kstHour - 9), Math.round((kstHour % 1) * 60), 0));
  if (viewer.clock) {
    viewer.clock.currentTime = Cesium.JulianDate.fromDate(utcDate);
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
// Place Search (/api/dmc-search)
// =========================================================================
const searchForm = document.getElementById('searchForm');
const searchInput = document.getElementById('searchInput');
const searchResults = document.getElementById('searchResults');

function hideSearchResults() {
  searchResults.classList.add('hidden');
}

function showSearchPin(item) {
  if (!viewer || !window.Cesium) return;
  const Cesium = window.Cesium;
  if (searchEntity) {
    viewer.entities.remove(searchEntity);
    searchEntity = null;
  }
  searchEntity = viewer.entities.add({
    position: Cesium.Cartesian3.fromDegrees(item.lon, item.lat, 55),
    point: {
      pixelSize: 11,
      color: Cesium.Color.fromCssColorString('#f59e0b'),
      outlineColor: Cesium.Color.WHITE,
      outlineWidth: 2,
      disableDepthTestDistance: Number.POSITIVE_INFINITY
    },
    label: {
      text: item.title,
      font: '600 13px Pretendard, sans-serif',
      fillColor: Cesium.Color.WHITE,
      showBackground: true,
      backgroundColor: Cesium.Color.fromCssColorString('rgba(180, 83, 9, 0.9)'),
      backgroundPadding: new Cesium.Cartesian2(8, 5),
      pixelOffset: new Cesium.Cartesian2(0, -18),
      disableDepthTestDistance: Number.POSITIVE_INFINITY
    }
  });
}

searchForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = searchInput.value.trim();
  if (!q) {
    hideSearchResults();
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
      searchResults.innerHTML = '<div class="search-empty">검색 결과가 없습니다. (예: 상암 MBC, 누리꿈스퀘어, DMC역)</div>';
      return;
    }

    searchResults.innerHTML = '';
    items.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-item';
      const titleEl = document.createElement('span');
      titleEl.className = 'search-item-title';
      titleEl.textContent = item.title;
      const addrEl = document.createElement('span');
      addrEl.className = 'search-item-addr';
      addrEl.textContent = item.road || item.parcel || item.category || '';
      btn.append(titleEl, addrEl);
      btn.addEventListener('click', () => {
        hideSearchResults();
        searchInput.blur();
        activeLandmark = {
          id: 'search',
          label: item.title,
          lat: item.lat,
          lon: item.lon,
          cam: { lon: item.lon - 0.0011, lat: item.lat - 0.0012, alt: 145, heading: 38, pitch: -28 }
        };
        showSearchPin(item);
        flyToPose(buildPoseForLandmark(activeLandmark, activeViewMode), 1.3);
      });
      searchResults.appendChild(btn);
    });
  } catch (err) {
    searchResults.innerHTML = '<div class="search-empty">검색은 Netlify 배포 환경에서 지원됩니다.</div>';
  }
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-wrap')) hideSearchResults();
});

// =========================================================================
// Keyboard Free-Flight (WASD / Arrows / Q-E / Shift) + Mobile Touch Pad
// =========================================================================
const keys = {};
window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    stopOrbit();
  }
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});
window.addEventListener('blur', () => {
  for (const k of Object.keys(keys)) keys[k] = false;
});

function bindTouch(id, code) {
  const el = document.getElementById(id);
  if (!el) return;
  const down = (e) => {
    e.preventDefault();
    stopOrbit();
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
bindTouch('tUp', 'KeyW');
bindTouch('tDown', 'KeyS');
bindTouch('tLeft', 'KeyA');
bindTouch('tRight', 'KeyD');
bindTouch('tUpAlt', 'KeyE');
bindTouch('tDownAlt', 'KeyQ');

// =========================================================================
// Cesium 3D Landmark Pins & Animation/Telemetry Loop
// =========================================================================
function createLandmarkPins() {
  if (!viewer || !window.Cesium) return;
  const Cesium = window.Cesium;
  pinEntities = [];
  for (const lm of LANDMARKS) {
    if (!lm.pin) continue;
    const isHero = ['mbc', 'sbs', 'ytn', 'cj', 'trutec', 'dmc'].includes(lm.id);
    const ent = viewer.entities.add({
      id: `dmc-pin-${lm.id}`,
      name: lm.label,
      position: Cesium.Cartesian3.fromDegrees(lm.lon, lm.lat, lm.pinHeight || 60),
      point: {
        pixelSize: isHero ? 8 : 6,
        color: Cesium.Color.fromCssColorString(isHero ? '#38bdf8' : '#34d399'),
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY
      },
      label: {
        text: lm.label,
        font: isHero ? '700 12px Pretendard, sans-serif' : '600 11px Pretendard, sans-serif',
        fillColor: Cesium.Color.WHITE,
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString(
          isHero ? 'rgba(29, 78, 216, 0.85)' : 'rgba(15, 23, 42, 0.8)'
        ),
        backgroundPadding: new Cesium.Cartesian2(8, 4),
        pixelOffset: new Cesium.Cartesian2(0, -16),
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 3200),
        disableDepthTestDistance: Number.POSITIVE_INFINITY
      }
    });
    ent.show = pinsVisible;
    pinEntities.push(ent);
  }
}

function startFrameLoop() {
  let lastNow = performance.now();
  let lastTele = 0;

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;

    if (!viewer || !window.Cesium) return;
    const Cesium = window.Cesium;
    const cam = viewer.camera;
    const carto = cam.positionCartographic;
    if (!carto) return;

    const alt = Math.max(15, carto.height);

    // 1. Free-flight keyboard/touch movement
    const fwd = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
    const turn = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
    const vert = (keys['KeyE'] ? 1 : 0) - (keys['KeyQ'] ? 1 : 0);
    const boost = keys['ShiftLeft'] || keys['ShiftRight'] ? 2.6 : 1.0;

    if (fwd !== 0) {
      const moveSpeed = Math.max(24, Math.min(280, alt * 0.72)) * boost;
      // Move horizontally along camera heading so pitch doesn't dive into the ground
      const prevPitch = cam.pitch;
      cam.setView({
        orientation: { heading: cam.heading, pitch: 0, roll: 0 }
      });
      cam.moveForward(fwd * moveSpeed * dt);
      cam.setView({
        orientation: { heading: cam.heading, pitch: prevPitch, roll: 0 }
      });
    }
    if (turn !== 0) {
      cam.setView({
        orientation: {
          heading: cam.heading + turn * 1.15 * dt,
          pitch: cam.pitch,
          roll: 0
        }
      });
    }
    if (vert !== 0) {
      const vSpeed = Math.max(22, Math.min(180, alt * 0.55)) * boost;
      const nextAlt = Math.max(28, Math.min(2500, carto.height + vert * vSpeed * dt));
      cam.setView({
        destination: Cesium.Cartesian3.fromRadians(carto.longitude, carto.latitude, nextAlt),
        orientation: { heading: cam.heading, pitch: cam.pitch, roll: 0 }
      });
    }

    // 2. Smooth 360° orbit around active landmark
    if (orbitActive && activeLandmark) {
      orbitAngle += 0.22 * dt;
      const radiusM = activeViewMode === 'street' ? 115 : activeLandmark.id === 'overview' ? 420 : 210;
      const orbitAlt = activeViewMode === 'street' ? 48 : activeLandmark.id === 'overview' ? 280 : 155;
      const pitchDeg = activeViewMode === 'street' ? -14 : -28;
      const mPerLat = 111320;
      const mPerLon = 111320 * Math.cos((activeLandmark.lat * Math.PI) / 180);
      const camLon = activeLandmark.lon - (Math.sin(orbitAngle) * radiusM) / mPerLon;
      const camLat = activeLandmark.lat - (Math.cos(orbitAngle) * radiusM) / mPerLat;
      cam.setView({
        destination: Cesium.Cartesian3.fromDegrees(camLon, camLat, orbitAlt),
        orientation: {
          heading: orbitAngle,
          pitch: Cesium.Math.toRadians(pitchDeg),
          roll: 0
        }
      });
    }

    // 3. Throttled 10fps telemetry HUD updates
    if (now - lastTele > 100) {
      lastTele = now;
      const latDeg = Cesium.Math.toDegrees(carto.latitude);
      const lonDeg = Cesium.Math.toDegrees(carto.longitude);
      const headingDeg = Cesium.Math.toDegrees(cam.heading);
      const pitchDeg = Cesium.Math.toDegrees(cam.pitch);

      if (altReadout) altReadout.textContent = `고도 ${Math.round(carto.height)}m`;
      if (pitchReadout) pitchReadout.textContent = `${Math.round(pitchDeg)}°`;
      if (gpsReadout) gpsReadout.textContent = `${latDeg.toFixed(4)}, ${lonDeg.toFixed(4)}`;
      if (compassNeedle) compassNeedle.style.transform = `rotate(${(-headingDeg).toFixed(1)}deg)`;

      let nearest = LANDMARKS[1];
      let bestDist = Infinity;
      for (const lm of LANDMARKS) {
        if (!lm.pin) continue;
        const d = Math.hypot(lm.lat - latDeg, lm.lon - lonDeg);
        if (d < bestDist) {
          bestDist = d;
          nearest = lm;
        }
      }
      if (nearReadout && nearest) nearReadout.textContent = nearest.label;
    }
  }

  requestAnimationFrame(tick);
}

// =========================================================================
// Boot VWorld WebGL 3D API 3.0
// =========================================================================
function attachViewer(v) {
  if (viewer) return;
  viewer = v;

  // Stop auto-orbit if user interacts directly with the map canvas
  const vmapEl = document.getElementById('vmap');
  vmapEl.addEventListener('pointerdown', stopOrbit, { passive: true });
  vmapEl.addEventListener('wheel', stopOrbit, { passive: true });

  // Tune Cesium visual crispness & mobile performance
  try {
    const isMobile = window.innerWidth <= 820;
    viewer.resolutionScale = isMobile ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 1.5);
    if (viewer.scene) {
      viewer.scene.fog.enabled = true;
      viewer.scene.fog.density = 0.00018;
      if (viewer.scene.globe) {
        viewer.scene.globe.depthTestAgainstTerrain = false;
      }
    }
  } catch (err) {
    console.warn('Viewer tuning skipped:', err);
  }

  createLandmarkPins();
  applySolarTime('noon');
  hideLoading();
  startFrameLoop();
}

function bootVWorld() {
  // Check for missing key or invalid VWorld key/domain reported by webglMapInit.js.do
  if (window.__DMC_VWORLD_NO_KEY__) {
    hideLoading();
    openKeyModal(
      '브이월드 API 키가 아직 연결되지 않았습니다. Netlify에 VWORLD_API_KEY를 저장한 뒤 재배포하시거나, 아래에 인증키를 직접 입력해 바로 실행하세요.'
    );
    return;
  }

  if (window.vworldIsValid === 'false') {
    hideLoading();
    const errMsg = window.vworldErrMsg || '인증키 또는 등록된 서비스URL(도메인)이 일치하지 않습니다.';
    openKeyModal(`브이월드 인증 오류: ${errMsg} (현재 접속 주소: ${location.origin})`);
    return;
  }

  if (!window.vw || typeof window.vw.Map !== 'function') {
    hideLoading();
    openKeyModal(
      '브이월드 WebGL 3.0 스크립트를 불러오지 못했습니다. 네트워크 상태와 인증키/서비스URL 설정을 확인한 뒤 다시 시도해 주세요.'
    );
    return;
  }

  if (loadingSub) loadingSub.textContent = '상암 DMC 실사 3D 타일 스트리밍 초기화 중...';

  const initCam = LM_MAP.overview.cam;
  const options = {
    mapId: 'vmap',
    initPosition: new window.vw.CameraPosition(
      new window.vw.CoordZ(initCam.lon, initCam.lat, initCam.alt),
      new window.vw.Direction(initCam.heading, initCam.pitch, 0)
    ),
    logo: true,
    navigation: false
  };

  // Register official VWorld WebGL 3.0 init callback before map.start()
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
    console.error('VWorld map.start() error:', err);
    hideLoading();
    openKeyModal(`지도 초기화 오류: ${err?.message || err}`);
    return;
  }

  // Defensive poll in case ws3d.viewer attaches slightly before/without ws3dInitCallBack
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
