import * as THREE from 'three';

import { createProceduralTextures } from './textures.js';
import { buildTerrainAndRoads } from './terrain-roads.js';
import { buildGeneralBuildings } from './buildings.js';
import { buildSignatureLandmarks } from './landmarks.js';
import { buildPropsAndTraffic } from './props-traffic.js';
import { createPhysicsAndControls } from './physics-controls.js';
import { createMinimapAndHud } from './minimap-hud.js';

function detectQualityProfile() {
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const narrow = window.innerWidth <= 820;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent || '');
  const lowCores = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4;
  const isMobile = coarse || narrow || uaMobile;

  return {
    isMobile,
    maxDpr: isMobile ? 1.25 : 1.5,
    antialias: !isMobile,
    shadowSize: isMobile ? 1024 : 2048,
    shadowRange: isMobile ? 120 : 170,
    useBloomOnNight: !isMobile && !lowCores,
    useEnvMap: !isMobile
  };
}

const TIME_PRESETS = {
  day: {
    zenith: new THREE.Color(0x2868c8),
    horizon: new THREE.Color(0xaed3f2),
    sunDir: new THREE.Vector3(0.48, 0.78, 0.38).normalize(),
    sunCol: new THREE.Color(0xfff7e6),
    sunIntensity: 2.35,
    hemiSky: new THREE.Color(0x9ac8f5),
    hemiGround: new THREE.Color(0x4b5563),
    hemiIntensity: 0.78,
    fogCol: new THREE.Color(0xa6cbe8),
    fogDensity: 0.00052,
    emissiveIntensity: 0.0,
    bloomStrength: 0.14,
    bloomRadius: 0.35,
    bloomThreshold: 0.92,
    exposure: 1.08,
    nightFactor: 0.0
  },
  sunset: {
    zenith: new THREE.Color(0x272b66),
    horizon: new THREE.Color(0xf07d4f),
    sunDir: new THREE.Vector3(-0.82, 0.22, 0.35).normalize(),
    sunCol: new THREE.Color(0xff9b54),
    sunIntensity: 1.95,
    hemiSky: new THREE.Color(0xee8a62),
    hemiGround: new THREE.Color(0x2e293d),
    hemiIntensity: 0.55,
    fogCol: new THREE.Color(0xd68567),
    fogDensity: 0.00068,
    emissiveIntensity: 0.95,
    bloomStrength: 0.36,
    bloomRadius: 0.45,
    bloomThreshold: 0.72,
    exposure: 1.02,
    nightFactor: 0.5
  },
  night: {
    zenith: new THREE.Color(0x04091a),
    horizon: new THREE.Color(0x13203d),
    sunDir: new THREE.Vector3(0.2, 0.85, -0.35).normalize(),
    sunCol: new THREE.Color(0x5274a8),
    sunIntensity: 0.55,
    hemiSky: new THREE.Color(0x243b66),
    hemiGround: new THREE.Color(0x0d1424),
    hemiIntensity: 0.28,
    fogCol: new THREE.Color(0x0e182e),
    fogDensity: 0.0008,
    emissiveIntensity: 1.75,
    bloomStrength: 0.55,
    bloomRadius: 0.52,
    bloomThreshold: 0.56,
    exposure: 0.96,
    nightFactor: 1.0
  }
};

function createSkyDomeShader(uniforms) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform float uNight;
      varying vec3 vDir;

      float starHash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y * 1.25 + 0.08, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.58));

        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunCol * pow(sunAmt, 16.0) * (0.45 * (1.0 - uNight * 0.65));
        col += uSunCol * smoothstep(0.9975, 0.9994, sunAmt) * (1.35 * (1.0 - uNight * 0.7));

        if (uNight > 0.2 && dir.y > 0.06) {
          vec3 cell = floor(dir * 260.0);
          float s = starHash(cell);
          float star = step(0.9965, s) * smoothstep(0.06, 0.32, dir.y) * uNight;
          col += vec3(0.85, 0.92, 1.0) * star * 0.9;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

function makePlaceholderSatCanvas() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 4;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#475447';
  ctx.fillRect(0, 0, 4, 4);
  return c;
}

async function init() {
  const tBoot = performance.now();
  const profile = detectQualityProfile();

  const canvas = document.getElementById('glCanvas');
  const loadingOverlay = document.getElementById('loadingOverlay');
  const loadingSub = document.getElementById('loadingSub');
  const webglFallback = document.getElementById('webglFallback');

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: profile.antialias,
      powerPreference: 'high-performance'
    });
  } catch (err) {
    console.error('WebGL initialization failed:', err);
    if (loadingOverlay) loadingOverlay.classList.add('hidden');
    if (webglFallback) webglFallback.classList.remove('hidden');
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.maxDpr));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = TIME_PRESETS.day.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = profile.isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(TIME_PRESETS.day.fogCol.getHex(), TIME_PRESETS.day.fogDensity);

  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.6, profile.isMobile ? 1900 : 2500);

  // Lazy-loaded Bloom Composer (only fetched & used on PC during sunset/night; Daytime & Mobile render direct for 2x FPS!)
  let composer = null;
  let bloomPass = null;
  let bloomLoading = false;

  async function ensureBloomLoaded() {
    if (!profile.useBloomOnNight || composer || bloomLoading) return;
    bloomLoading = true;
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
        import('three/addons/postprocessing/EffectComposer.js'),
        import('three/addons/postprocessing/RenderPass.js'),
        import('three/addons/postprocessing/UnrealBloomPass.js'),
        import('three/addons/postprocessing/OutputPass.js')
      ]);
      const c = new EffectComposer(renderer);
      c.addPass(new RenderPass(scene, camera));
      const bp = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        curState.bloomStrength,
        curState.bloomRadius,
        curState.bloomThreshold
      );
      c.addPass(bp);
      c.addPass(new OutputPass());
      composer = c;
      bloomPass = bp;
    } catch (e) {
      console.warn('Bloom lazy load skipped:', e);
    } finally {
      bloomLoading = false;
    }
  }

  // Lighting: Texel-snapped player-following shadow camera
  const sunLight = new THREE.DirectionalLight(TIME_PRESETS.day.sunCol, TIME_PRESETS.day.sunIntensity);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(profile.shadowSize, profile.shadowSize);
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.035;
  const sr = profile.shadowRange;
  sunLight.shadow.camera.left = -sr;
  sunLight.shadow.camera.right = sr;
  sunLight.shadow.camera.top = sr;
  sunLight.shadow.camera.bottom = -sr;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 850;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(
    TIME_PRESETS.day.hemiSky,
    TIME_PRESETS.day.hemiGround,
    TIME_PRESETS.day.hemiIntensity
  );
  scene.add(hemiLight);

  // Procedural Sky Dome
  const skyUniforms = {
    uZenith: { value: TIME_PRESETS.day.zenith.clone() },
    uHorizon: { value: TIME_PRESETS.day.horizon.clone() },
    uSunDir: { value: TIME_PRESETS.day.sunDir.clone() },
    uSunCol: { value: TIME_PRESETS.day.sunCol.clone() },
    uNight: { value: 0.0 }
  };
  const skyMat = createSkyDomeShader(skyUniforms);
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1850, 24, 16), skyMat);
  skyDome.frustumCulled = false;
  scene.add(skyDome);

  // Deferred PMREM Environment Map (built after first render on desktop)
  let pmremGen = null;
  let envScene = null;
  let envSkyMat = null;
  let envRT = null;

  function rebuildEnvMap(preset) {
    if (!profile.useEnvMap) return;
    if (!pmremGen) {
      pmremGen = new THREE.PMREMGenerator(renderer);
      pmremGen.compileEquirectangularShader();
      envScene = new THREE.Scene();
      envSkyMat = createSkyDomeShader({
        uZenith: { value: preset.zenith.clone() },
        uHorizon: { value: preset.horizon.clone() },
        uSunDir: { value: preset.sunDir.clone() },
        uSunCol: { value: preset.sunCol.clone() },
        uNight: { value: preset.nightFactor }
      });
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 12, 8), envSkyMat));
    } else {
      envSkyMat.uniforms.uZenith.value.copy(preset.zenith);
      envSkyMat.uniforms.uHorizon.value.copy(preset.horizon);
      envSkyMat.uniforms.uSunDir.value.copy(preset.sunDir);
      envSkyMat.uniforms.uSunCol.value.copy(preset.sunCol);
      envSkyMat.uniforms.uNight.value = preset.nightFactor;
    }
    if (envRT) envRT.dispose();
    envRT = pmremGen.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
  }

  // Non-blocking Satellite Texture: render immediately with placeholder, hot-swap when satellite.jpg arrives
  const satTex = new THREE.Texture(makePlaceholderSatCanvas());
  satTex.flipY = false;
  satTex.colorSpace = THREE.SRGBColorSpace;
  satTex.wrapS = THREE.ClampToEdgeWrapping;
  satTex.wrapT = THREE.ClampToEdgeWrapping;
  satTex.anisotropy = Math.min(profile.isMobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  satTex.needsUpdate = true;

  // Stage 1: Core city (fast procedural textures, DEM terrain & roads, buildings, 8 landmarks, controls, HUD)
  if (loadingSub) loadingSub.textContent = '핵심 도시 · 도로 · 랜드마크 구성 중...';
  const textures = createProceduralTextures(renderer, profile);
  const terrainSystem = buildTerrainAndRoads(satTex, textures);
  scene.add(terrainSystem.group);

  const buildingSystem = buildGeneralBuildings(textures, satTex, profile);
  scene.add(buildingSystem.group);

  const landmarkSystem = buildSignatureLandmarks(textures);
  scene.add(landmarkSystem.group);

  const allEmissiveMats = [...buildingSystem.emissiveMaterials, ...landmarkSystem.emissiveMaterials];

  const controls = createPhysicsAndControls(canvas);
  const hud = createMinimapAndHud(controls.teleportTo, null);

  // Stream satellite.jpg asynchronously so slow mobile networks never stall first 3D frame
  const satImg = new Image();
  satImg.decoding = 'async';
  satImg.onload = () => {
    const realSatTex = new THREE.Texture(satImg);
    realSatTex.flipY = false;
    realSatTex.colorSpace = THREE.SRGBColorSpace;
    realSatTex.wrapS = THREE.ClampToEdgeWrapping;
    realSatTex.wrapT = THREE.ClampToEdgeWrapping;
    realSatTex.generateMipmaps = false;
    realSatTex.minFilter = THREE.LinearFilter;
    realSatTex.magFilter = THREE.LinearFilter;
    realSatTex.anisotropy = Math.min(profile.isMobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
    realSatTex.needsUpdate = true;

    terrainSystem.setSatelliteTexture(realSatTex);
    buildingSystem.setSatelliteTexture(realSatTex);
    satTex.dispose();
    hud.setSatImage(satImg);
  };
  satImg.src = './assets/satellite.jpg';

  let targetPreset = TIME_PRESETS.day;
  const curState = {
    zenith: TIME_PRESETS.day.zenith.clone(),
    horizon: TIME_PRESETS.day.horizon.clone(),
    sunDir: TIME_PRESETS.day.sunDir.clone(),
    sunCol: TIME_PRESETS.day.sunCol.clone(),
    sunIntensity: TIME_PRESETS.day.sunIntensity,
    hemiSky: TIME_PRESETS.day.hemiSky.clone(),
    hemiGround: TIME_PRESETS.day.hemiGround.clone(),
    hemiIntensity: TIME_PRESETS.day.hemiIntensity,
    fogCol: TIME_PRESETS.day.fogCol.clone(),
    fogDensity: TIME_PRESETS.day.fogDensity,
    emissiveIntensity: TIME_PRESETS.day.emissiveIntensity,
    bloomStrength: TIME_PRESETS.day.bloomStrength,
    bloomRadius: TIME_PRESETS.day.bloomRadius,
    bloomThreshold: TIME_PRESETS.day.bloomThreshold,
    exposure: TIME_PRESETS.day.exposure,
    nightFactor: TIME_PRESETS.day.nightFactor
  };

  document.querySelectorAll('.time-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.time;
      if (!TIME_PRESETS[key]) return;
      targetPreset = TIME_PRESETS[key];
      document.querySelectorAll('.time-btn').forEach((b) => b.classList.toggle('active', b === btn));
      if (key !== 'day') ensureBloomLoaded();
      rebuildEnvMap(targetPreset);
    });
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (composer) composer.setSize(w, h);
    if (bloomPass) bloomPass.resolution.set(w, h);
  });

  // Render initial frame & immediately lift loading screen!
  controls.update(0.016, camera);
  const initSx = Math.round(controls.player.x / 10) * 10;
  const initSz = Math.round(controls.player.z / 10) * 10;
  sunLight.target.position.set(initSx, 0, initSz);
  sunLight.position.set(
    initSx + curState.sunDir.x * 320,
    curState.sunDir.y * 320,
    initSz + curState.sunDir.z * 320
  );
  sunLight.target.updateMatrixWorld();
  renderer.render(scene, camera);

  if (loadingOverlay) {
    loadingOverlay.classList.add('fade-out');
    setTimeout(() => loadingOverlay.classList.add('hidden'), 320);
  }
  console.info(
    `[DMC 3D] First frame ready in ${Math.round(performance.now() - tBoot)}ms (profile: ${profile.isMobile ? 'mobile' : 'desktop'})`
  );

  // Stage 2 (Progressive): attach instanced trees/streetlights/traffic & PMREM sky env map after first paint
  let propsSystem = null;
  setTimeout(() => {
    propsSystem = buildPropsAndTraffic(
      terrainSystem.sampledRoads,
      terrainSystem.railSampled,
      terrainSystem.streamSampled,
      profile
    );
    scene.add(propsSystem.group);
    rebuildEnvMap(targetPreset);
  }, 40);

  let lastTime = performance.now();
  let elapsed = 0;

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    elapsed += dt;

    controls.update(dt, camera);

    const lerpT = Math.min(1, dt * 3.5);
    curState.zenith.lerp(targetPreset.zenith, lerpT);
    curState.horizon.lerp(targetPreset.horizon, lerpT);
    curState.sunDir.lerp(targetPreset.sunDir, lerpT).normalize();
    curState.sunCol.lerp(targetPreset.sunCol, lerpT);
    curState.sunIntensity += (targetPreset.sunIntensity - curState.sunIntensity) * lerpT;
    curState.hemiSky.lerp(targetPreset.hemiSky, lerpT);
    curState.hemiGround.lerp(targetPreset.hemiGround, lerpT);
    curState.hemiIntensity += (targetPreset.hemiIntensity - curState.hemiIntensity) * lerpT;
    curState.fogCol.lerp(targetPreset.fogCol, lerpT);
    curState.fogDensity += (targetPreset.fogDensity - curState.fogDensity) * lerpT;
    curState.emissiveIntensity += (targetPreset.emissiveIntensity - curState.emissiveIntensity) * lerpT;
    curState.bloomStrength += (targetPreset.bloomStrength - curState.bloomStrength) * lerpT;
    curState.bloomRadius += (targetPreset.bloomRadius - curState.bloomRadius) * lerpT;
    curState.bloomThreshold += (targetPreset.bloomThreshold - curState.bloomThreshold) * lerpT;
    curState.exposure += (targetPreset.exposure - curState.exposure) * lerpT;
    curState.nightFactor += (targetPreset.nightFactor - curState.nightFactor) * lerpT;

    skyDome.position.set(controls.player.x, 0, controls.player.z);
    skyUniforms.uZenith.value.copy(curState.zenith);
    skyUniforms.uHorizon.value.copy(curState.horizon);
    skyUniforms.uSunDir.value.copy(curState.sunDir);
    skyUniforms.uSunCol.value.copy(curState.sunCol);
    skyUniforms.uNight.value = curState.nightFactor;

    sunLight.color.copy(curState.sunCol);
    sunLight.intensity = curState.sunIntensity;
    hemiLight.color.copy(curState.hemiSky);
    hemiLight.groundColor.copy(curState.hemiGround);
    hemiLight.intensity = curState.hemiIntensity;

    scene.fog.color.copy(curState.fogCol);
    scene.fog.density = curState.fogDensity;
    renderer.toneMappingExposure = curState.exposure;

    for (let i = 0; i < allEmissiveMats.length; i++) {
      allEmissiveMats[i].emissiveIntensity = curState.emissiveIntensity;
    }

    const sx = Math.round(controls.player.x / 10) * 10;
    const sz = Math.round(controls.player.z / 10) * 10;
    sunLight.target.position.set(sx, 0, sz);
    sunLight.position.set(
      sx + curState.sunDir.x * 320,
      curState.sunDir.y * 320,
      sz + curState.sunDir.z * 320
    );
    sunLight.target.updateMatrixWorld();

    terrainSystem.update(dt);
    landmarkSystem.update(elapsed, curState.nightFactor);
    if (propsSystem) propsSystem.update(dt, elapsed, curState.nightFactor);

    // Direct render in daytime & mobile for max FPS; Bloom composer only when sunset/night is active on desktop
    if (composer && bloomPass && curState.nightFactor > 0.08) {
      bloomPass.strength = curState.bloomStrength;
      bloomPass.radius = curState.bloomRadius;
      bloomPass.threshold = curState.bloomThreshold;
      composer.render();
    } else {
      renderer.render(scene, camera);
    }

    hud.update(controls.player, camera, now);
  }

  requestAnimationFrame(animate);
}

init().catch((err) => {
  console.error('Failed to boot Sangam DMC 3D City:', err);
  const sub = document.getElementById('loadingSub');
  if (sub) sub.textContent = '초기화 오류: ' + (err?.message || err);
});
