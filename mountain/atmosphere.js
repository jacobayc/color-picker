import * as THREE from 'three';
import { createRng, getHeight, SEA_LEVEL } from './terrain.js';

export function sunDirectionFromAngles(azDeg, elDeg) {
  const az = THREE.MathUtils.degToRad(azDeg);
  const el = THREE.MathUtils.degToRad(elDeg);
  return new THREE.Vector3(
    Math.cos(el) * Math.sin(az),
    Math.sin(el),
    -Math.cos(el) * Math.cos(az)
  ).normalize();
}

export const TIME_PRESETS = {
  night: {
    label: '야간',
    clock: '23:30 PM',
    az: 245,
    el: 38.0,
    zenithColor: new THREE.Color(0x01030b),
    midColor: new THREE.Color(0x040a1d),
    horizonColor: new THREE.Color(0x0b162f),
    sunColor: new THREE.Color(0x9ec0ff),
    sunLightColor: new THREE.Color(0x89aef0),
    sunIntensity: 0.44,
    hemiSky: new THREE.Color(0x24365e),
    hemiGround: new THREE.Color(0x0f1728),
    hemiIntensity: 0.46,
    fillColor: new THREE.Color(0x1e3054),
    fillIntensity: 0.24,
    fogColor: new THREE.Color(0x070e1f),
    fogDensity: 0.00024,
    cloudTopColor: new THREE.Color(0x243354),
    cloudShadowColor: new THREE.Color(0x0a1122),
    cloudRimColor: new THREE.Color(0x3b5280),
    oceanDeepColor: new THREE.Color(0x030917),
    campGlow: 2.35,
    cityLightsOpacity: 1.45,
    starOpacity: 1.0,
    sunDiscOpacity: 0.0,
    moonOpacity: 1.0,
    exposure: 1.08,
  },
  dawn: {
    label: '여명',
    clock: '06:45 AM',
    az: 115,
    el: 1.8,
    zenithColor: new THREE.Color(0x0c1532),
    midColor: new THREE.Color(0x3b2c52),
    horizonColor: new THREE.Color(0xd96136),
    sunColor: new THREE.Color(0xff7d3b),
    sunLightColor: new THREE.Color(0xff8e4a),
    sunIntensity: 1.85,
    hemiSky: new THREE.Color(0x5269a8),
    hemiGround: new THREE.Color(0x2d354d),
    hemiIntensity: 0.72,
    fillColor: new THREE.Color(0x4d68ab),
    fillIntensity: 0.45,
    fogColor: new THREE.Color(0x4c425e),
    fogDensity: 0.00052,
    cloudTopColor: new THREE.Color(0xc9b4d4),
    cloudShadowColor: new THREE.Color(0x283254),
    cloudRimColor: new THREE.Color(0xff9452),
    oceanDeepColor: new THREE.Color(0x081529),
    campGlow: 1.15,
    cityLightsOpacity: 1.0,
    starOpacity: 0.35,
    sunDiscOpacity: 0.85,
    moonOpacity: 0.0,
    exposure: 1.02,
  },
  sunrise: {
    label: '일출',
    clock: '07:18 AM',
    az: 108,
    el: 8.8,
    zenithColor: new THREE.Color(0x162b5c),
    midColor: new THREE.Color(0x78556e),
    horizonColor: new THREE.Color(0xf69054),
    sunColor: new THREE.Color(0xffbe6b),
    sunLightColor: new THREE.Color(0xffb46b),
    sunIntensity: 3.15,
    hemiSky: new THREE.Color(0x7994cf),
    hemiGround: new THREE.Color(0x596682),
    hemiIntensity: 0.92,
    fillColor: new THREE.Color(0x6d89cc),
    fillIntensity: 0.48,
    fogColor: new THREE.Color(0xa68989),
    fogDensity: 0.00040,
    cloudTopColor: new THREE.Color(0xfce6d4),
    cloudShadowColor: new THREE.Color(0x4a597f),
    cloudRimColor: new THREE.Color(0xffbe6a),
    oceanDeepColor: new THREE.Color(0x0e2340),
    campGlow: 0.55,
    cityLightsOpacity: 0.48,
    starOpacity: 0.0,
    sunDiscOpacity: 1.0,
    moonOpacity: 0.0,
    exposure: 1.04,
  },
  noon: {
    label: '정오',
    clock: '11:30 AM',
    az: 168,
    el: 34.0,
    zenithColor: new THREE.Color(0x1e539e),
    midColor: new THREE.Color(0x6fa2da),
    horizonColor: new THREE.Color(0xc6def5),
    sunColor: new THREE.Color(0xfff5de),
    sunLightColor: new THREE.Color(0xfff8eb),
    sunIntensity: 3.45,
    hemiSky: new THREE.Color(0xa1c4f0),
    hemiGround: new THREE.Color(0x7a8ca8),
    hemiIntensity: 1.05,
    fillColor: new THREE.Color(0x8bb0e8),
    fillIntensity: 0.42,
    fogColor: new THREE.Color(0xb8cde4),
    fogDensity: 0.00027,
    cloudTopColor: new THREE.Color(0xffffff),
    cloudShadowColor: new THREE.Color(0x7d96bd),
    cloudRimColor: new THREE.Color(0xfff7e6),
    oceanDeepColor: new THREE.Color(0x143e6b),
    campGlow: 0.0,
    cityLightsOpacity: 0.0,
    starOpacity: 0.0,
    sunDiscOpacity: 1.0,
    moonOpacity: 0.0,
    exposure: 0.98,
  },
};

const GLSL_NOISE = `
float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.04 + vec2(17.1, 9.3);
    a *= 0.5;
  }
  return v;
}
float fbm4(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.03 + vec2(17.1, 9.3);
    a *= 0.5;
  }
  return v;
}
`;

/**
 * Builds linear-HDR physical sky dome + matching offscreen sky scene for PMREM baking.
 */
export function createSkyDome(initialPreset) {
  const uniforms = {
    uSunDir: { value: sunDirectionFromAngles(initialPreset.az, initialPreset.el) },
    uZenithColor: { value: initialPreset.zenithColor.clone() },
    uMidColor: { value: initialPreset.midColor.clone() },
    uHorizonColor: { value: initialPreset.horizonColor.clone() },
    uSunColor: { value: initialPreset.sunColor.clone() },
    uFogColor: { value: initialPreset.fogColor.clone() },
    uStarOpacity: { value: initialPreset.starOpacity },
    uSunDiscOpacity: { value: initialPreset.sunDiscOpacity },
    uMoonOpacity: { value: initialPreset.moonOpacity },
    uTime: { value: 0 },
  };

  const vertexShader = `
    varying vec3 vDir;
    void main() {
      vDir = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  // Outputs strictly linear-space HDR colors (OutputPass applies ACES & sRGB)
  const fragmentShader = `
    precision highp float;
    varying vec3 vDir;
    uniform vec3 uSunDir;
    uniform vec3 uZenithColor;
    uniform vec3 uMidColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uSunColor;
    uniform vec3 uFogColor;
    uniform float uStarOpacity;
    uniform float uSunDiscOpacity;
    uniform float uMoonOpacity;
    uniform float uTime;

    ${GLSL_NOISE}

    void main() {
      vec3 rd = normalize(vDir);
      float h = rd.y;

      // Sky gradient
      vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(-0.04, 0.24, h));
      sky = mix(sky, uZenithColor, smoothstep(0.18, 0.76, h));

      float sunDot = max(dot(rd, normalize(uSunDir)), 0.0);

      // Mie forward scatter & golden solar corona (day/sunrise/dawn)
      if (uSunDiscOpacity > 0.005) {
        sky += uSunColor * pow(sunDot, 4.5) * 0.65 * uSunDiscOpacity;
        sky += uSunColor * pow(sunDot, 26.0) * 1.15 * uSunDiscOpacity;
        float sunDisc = smoothstep(0.9985, 0.99945, sunDot);
        sky = mix(sky, uSunColor * 4.2 + vec3(1.4), sunDisc * uSunDiscOpacity);
      }

      // Cool silver-blue winter moon disc & subtle lunar halo (night)
      if (uMoonOpacity > 0.005) {
        sky += vec3(0.45, 0.62, 0.95) * pow(sunDot, 16.0) * 0.22 * uMoonOpacity;
        float moonDisc = smoothstep(0.9988, 0.99945, sunDot);
        sky = mix(sky, vec3(1.55, 1.72, 2.05), moonDisc * uMoonOpacity);
      }

      // Delicate winter Milky Way galactic band (은하수) across upper night sky
      if (uStarOpacity > 0.005 && rd.y > 0.01) {
        vec3 galNormal = normalize(vec3(0.55, 0.42, -0.72));
        float planeDist = abs(dot(rd, galNormal));
        float band = exp(-planeDist * planeDist * 26.0) * smoothstep(0.01, 0.26, rd.y);
        vec2 gUv = vec2(rd.x * 2.4 + rd.z * 1.9, rd.y * 3.1 - rd.x * 1.4);
        float dustRift = fbm4(gUv * 2.2);
        float coreGlow = smoothstep(0.28, 0.85, dustRift) * band;
        sky += vec3(0.14, 0.20, 0.36) * coreGlow * uStarOpacity * 1.25;
      }

      // High-altitude windswept winter cirrus & stratocumulus (attenuated at night for clear stars)
      float cloudVis = 1.0 - uStarOpacity * 0.72;
      if (rd.y > 0.012 && cloudVis > 0.05) {
        vec2 uv = rd.xz / (rd.y + 0.17);
        float c1 = fbm4(uv * vec2(0.55, 1.65) + vec2(uTime * 0.004, 0.0));
        float c2 = fbm3(uv * vec2(1.30, 2.90) - vec2(uTime * 0.003, 1.7));
        float density = smoothstep(0.45, 0.84, c1 * 0.64 + c2 * 0.36);
        density *= smoothstep(0.012, 0.14, rd.y) * (1.0 - smoothstep(0.42, 0.85, rd.y));

        vec3 cloudShadow = uMidColor * 0.72;
        vec3 cloudLit = mix(uHorizonColor * 1.15, uSunColor * 1.55, pow(sunDot, 1.8));
        float litFactor = clamp(0.22 + pow(sunDot, 1.4) * 0.92 + (1.0 - c2) * 0.22, 0.0, 1.0);
        sky = mix(sky, mix(cloudShadow, cloudLit, litFactor), density * 0.74 * cloudVis);
      }

      // Seamless horizon haze matching scene exponential fog
      float horizonMist = smoothstep(0.08, -0.09, rd.y);
      sky = mix(sky, uFogColor, horizonMist * 0.88);

      gl_FragColor = vec4(max(sky, vec3(0.0)), 1.0);
    }
  `;

  const skyGeo = new THREE.SphereGeometry(4400, 40, 24);
  const skyMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'sky-dome';
  skyMesh.frustumCulled = false;

  // Dedicated miniature sky scene for PMREM baking
  const pmremScene = new THREE.Scene();
  const pmremSphere = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), skyMat);
  pmremScene.add(pmremSphere);

  return { mesh: skyMesh, uniforms, pmremScene };
}

/**
 * Bakes physical sky reflections into scene.environment using PMREMGenerator.
 */
export function updateEnvironmentMap(renderer, skyDome, envState) {
  if (!envState.pmremGenerator) {
    envState.pmremGenerator = new THREE.PMREMGenerator(renderer);
    envState.pmremGenerator.compileCubemapShader();
  }
  const rt = envState.pmremGenerator.fromScene(skyDome.pmremScene, 0.035);
  if (envState.currentRT) {
    envState.currentRT.dispose();
  }
  envState.currentRT = rt;
  return rt.texture;
}

/**
 * Creates 2 terrain-aware billowing Sea of Clouds (운해) layers nestled inside
 * the eastern, northeastern, and southeastern valleys below the summit cliff.
 */
export function createSeaOfClouds(initialPreset) {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sunDirectionFromAngles(initialPreset.az, initialPreset.el) },
    uTopColor: { value: initialPreset.cloudTopColor.clone() },
    uShadowColor: { value: initialPreset.cloudShadowColor.clone() },
    uRimColor: { value: initialPreset.cloudRimColor.clone() },
    uFogColor: { value: initialPreset.fogColor.clone() },
    uFogDensity: { value: initialPreset.fogDensity },
  };

  const vertexShader = `
    attribute float aClearance;
    varying vec3 vWorldPos;
    varying float vClearance;
    void main() {
      vClearance = aClearance;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragmentShader = `
    precision highp float;
    varying vec3 vWorldPos;
    varying float vClearance;

    uniform float uTime;
    uniform vec3 uSunDir;
    uniform vec3 uTopColor;
    uniform vec3 uShadowColor;
    uniform vec3 uRimColor;
    uniform vec3 uFogColor;
    uniform float uFogDensity;

    ${GLSL_NOISE}

    void main() {
      if (vClearance < 0.01) discard;

      vec2 p = vWorldPos.xz * 0.0024;
      float n1 = fbm4(p + vec2(uTime * 0.012, uTime * 0.004));
      float n2 = fbm3(p * 2.15 - vec2(uTime * 0.016, -uTime * 0.007));
      float billow = n1 * 0.65 + n2 * 0.35;

      // Soft billowing holes exposing dark valleys & East Sea glimpses below
      float alpha = smoothstep(0.32, 0.72, billow);
      alpha *= smoothstep(0.0, 0.55, vClearance);

      // Fade gracefully near extreme 3.4km perimeter
      float dist = length(vWorldPos - cameraPosition);
      float edgeFade = 1.0 - smoothstep(1800.0, 3400.0, dist);
      alpha *= edgeFade * 0.88;
      if (alpha < 0.01) discard;

      vec3 viewDir = normalize(vWorldPos - cameraPosition);
      float sunForward = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 3.0);
      float crest = smoothstep(0.36, 0.78, n2);

      vec3 col = mix(uShadowColor, uTopColor, crest * 0.85 + 0.15);
      col += uRimColor * (sunForward * 0.85 + crest * 0.25);

      // Exponential distance fog matching scene.fog
      float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
      col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.94));

      gl_FragColor = vec4(max(col, vec3(0.0)), alpha);
    }
  `;

  const group = new THREE.Group();
  group.name = 'sea-of-clouds';

  const layers = [
    { y: -26.0, seedShift: 0.0 },
    { y: -44.0, seedShift: 42.0 },
  ];

  layers.forEach((layer, idx) => {
    const width = 3000;
    const depth = 3600;
    const segs = 64;
    const geo = new THREE.PlaneGeometry(width, depth, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const centerX = 1450;
    const pos = geo.attributes.position;
    const clearance = new Float32Array(pos.count);

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + centerX;
      const wz = pos.getZ(i);
      // Gentle macro wave in cloud deck height
      const wave = Math.sin(wx * 0.005 + layer.seedShift) * 4.5 + Math.cos(wz * 0.006) * 4.0;
      const wy = layer.y + wave;
      pos.setXYZ(i, wx, wy, wz);

      const terrainY = getHeight(wx, wz);
      const diff = wy - terrainY;
      clearance[i] = THREE.MathUtils.clamp((diff + 4.0) / 26.0, 0.0, 1.0);
    }
    geo.setAttribute('aClearance', new THREE.BufferAttribute(clearance, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2 + idx;
    mesh.frustumCulled = false;
    group.add(mesh);
  });

  return { group, uniforms };
}

/**
 * Creates the East Sea (동해바다) water plane at SEA_LEVEL (-102m) with
 * animated sunrise specular path across winter swells.
 */
export function createEastSea(initialPreset) {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sunDirectionFromAngles(initialPreset.az, initialPreset.el) },
    uSunColor: { value: initialPreset.sunColor.clone() },
    uDeepColor: { value: initialPreset.oceanDeepColor.clone() },
    uSkyHorizon: { value: initialPreset.horizonColor.clone() },
    uFogColor: { value: initialPreset.fogColor.clone() },
    uFogDensity: { value: initialPreset.fogDensity },
  };

  const vertexShader = `
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragmentShader = `
    precision highp float;
    varying vec3 vWorldPos;

    uniform float uTime;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uDeepColor;
    uniform vec3 uSkyHorizon;
    uniform vec3 uFogColor;
    uniform float uFogDensity;

    ${GLSL_NOISE}

    void main() {
      vec2 p = vWorldPos.xz;
      // Animated multi-scale ocean wavelets
      float w1 = vnoise(p * 0.055 + vec2(uTime * 0.35, uTime * 0.18));
      float w2 = vnoise(p * 0.14 - vec2(uTime * 0.42, -uTime * 0.25));
      float gx = (vnoise((p + vec2(1.2, 0.0)) * 0.08 + vec2(uTime * 0.3, 0.0)) - w1) * 0.45;
      float gz = (vnoise((p + vec2(0.0, 1.2)) * 0.08 - vec2(0.0, uTime * 0.25)) - w2) * 0.45;
      vec3 N = normalize(vec3(-gx, 1.0, -gz));

      vec3 V = normalize(cameraPosition - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec3 H = normalize(L + V);

      float fresnel = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 4.0);
      vec3 col = mix(uDeepColor, uSkyHorizon * 0.72, fresnel * 0.85);

      // Shimmering HDR golden sunrise reflection path
      float specTight = pow(max(dot(N, H), 0.0), 190.0);
      float specBroad = pow(max(dot(N, H), 0.0), 26.0);
      col += uSunColor * (specTight * 3.8 + specBroad * 0.38);

      float dist = length(cameraPosition - vWorldPos);
      float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
      col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.96));

      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `;

  const geo = new THREE.PlaneGeometry(3800, 6600, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    fog: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'east-sea';
  mesh.position.set(2450, SEA_LEVEL, 0);
  return { mesh, uniforms };
}

/**
 * Subtle warm coastal town lights (강릉 시내 불빛) twinkling in the eastern valley at Dawn/Sunrise.
 */
export function createGangneungLights(flakeTex, initialPreset) {
  const rng = createRng(7721);
  const positions = [];
  const phases = [];
  const colors = [];

  for (let i = 0; i < 420 && positions.length < 240 * 3; i++) {
    const x = 470 + rng() * 310;
    const z = (rng() - 0.5) * 950;
    const y = getHeight(x, z);
    if (y < SEA_LEVEL + 1.5 || y > -45) continue;
    positions.push(x, y + 2.2, z);
    phases.push(rng() * Math.PI * 2);

    const warm = rng();
    if (warm < 0.65) {
      colors.push(1.0, 0.76, 0.38);
    } else if (warm < 0.9) {
      colors.push(1.0, 0.58, 0.25);
    } else {
      colors.push(0.95, 0.95, 1.0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));

  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: initialPreset.cityLightsOpacity },
    uSprite: { value: flakeTex },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute float aPhase;
      attribute vec3 aColor;
      uniform float uTime;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vColor = aColor;
        vTwinkle = 0.65 + 0.35 * sin(uTime * 2.2 + aPhase);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(2400.0 / max(-mv.z, 10.0), 2.0, 6.5);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform sampler2D uSprite;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        float a = texture2D(uSprite, gl_PointCoord).a * vTwinkle * uOpacity;
        if (a < 0.02) discard;
        gl_FragColor = vec4(vColor * 1.45, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'gangneung-lights';
  points.frustumCulled = false;
  return { points, uniforms };
}

/**
 * GPU-animated drifting snow, ridge spindrift wisps, and subtle camp stove steam.
 */
export function createSnowAndSteamParticles(flakeTex, stoveOrigin, initialPreset) {
  const rng = createRng(9901);

  // 1. Snowflakes (1200) + Spindrift (400)
  const totalSnow = 1600;
  const pos = new Float32Array(totalSnow * 3);
  const phase = new Float32Array(totalSnow);
  const kind = new Float32Array(totalSnow); // 0 = airborne snow, 1 = low ridge spindrift

  for (let i = 0; i < totalSnow; i++) {
    const isSpindrift = i >= 1200;
    const x = (rng() - 0.5) * 180;
    const z = (rng() - 0.5) * 180;
    const groundY = getHeight(x, z);
    const y = isSpindrift ? groundY + 0.3 + rng() * 2.4 : groundY + 2.0 + rng() * 48.0;
    pos[i * 3]     = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    phase[i] = rng();
    kind[i] = isSpindrift ? 1.0 : 0.0;
  }

  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  snowGeo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  snowGeo.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));

  const snowUniforms = {
    uTime: { value: 0 },
    uSunColor: { value: initialPreset.sunColor.clone() },
    uSprite: { value: flakeTex },
  };

  const snowMat = new THREE.ShaderMaterial({
    uniforms: snowUniforms,
    vertexShader: `
      attribute float aPhase;
      attribute float aKind;
      uniform float uTime;
      varying float vAlpha;
      varying float vKind;
      void main() {
        vKind = aKind;
        vec3 p = position;
        if (aKind < 0.5) {
          p.x = mod(p.x + uTime * (2.6 + aPhase * 1.8) + 90.0, 180.0) - 90.0;
          p.y -= mod(uTime * (1.2 + aPhase * 0.9), 42.0) - 18.0;
          p.z += sin(uTime * 0.8 + aPhase * 6.283) * 1.8;
        } else {
          // Fast wind-swept spindrift skimming across snow ridge
          p.x = mod(p.x + uTime * (6.5 + aPhase * 3.5) + 90.0, 180.0) - 90.0;
          p.y += sin(uTime * 2.6 + aPhase * 6.283) * 0.45;
          p.z += cos(uTime * 1.4 + aPhase * 6.283) * 0.9;
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float baseSize = aKind < 0.5 ? 260.0 : 420.0;
        gl_PointSize = clamp(baseSize / max(-mv.z, 2.0), 1.5, aKind < 0.5 ? 7.0 : 12.0);
        vAlpha = clamp(1.0 - (-mv.z) / 140.0, 0.12, 0.85);
      }
    `,
    fragmentShader: `
      uniform vec3 uSunColor;
      uniform sampler2D uSprite;
      varying float vAlpha;
      varying float vKind;
      void main() {
        float texA = texture2D(uSprite, gl_PointCoord).a;
        float alpha = texA * vAlpha * (vKind < 0.5 ? 0.62 : 0.24);
        if (alpha < 0.01) discard;
        vec3 col = mix(vec3(0.92, 0.96, 1.0), uSunColor * 1.15, 0.35);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.name = 'snow-particles';
  snowPoints.frustumCulled = false;

  // 2. Gentle Rising Camp Stove Steam (28 wisps)
  const steamCount = 28;
  const steamOffset = new Float32Array(steamCount * 3);
  const steamPhase = new Float32Array(steamCount);
  for (let i = 0; i < steamCount; i++) {
    steamOffset[i * 3]     = stoveOrigin.x + (rng() - 0.5) * 0.08;
    steamOffset[i * 3 + 1] = stoveOrigin.y;
    steamOffset[i * 3 + 2] = stoveOrigin.z + (rng() - 0.5) * 0.08;
    steamPhase[i] = i / steamCount;
  }

  const steamGeo = new THREE.BufferGeometry();
  steamGeo.setAttribute('position', new THREE.BufferAttribute(steamOffset, 3));
  steamGeo.setAttribute('aPhase', new THREE.BufferAttribute(steamPhase, 1));

  const steamUniforms = {
    uTime: { value: 0 },
    uSprite: { value: flakeTex },
  };
  const steamMat = new THREE.ShaderMaterial({
    uniforms: steamUniforms,
    vertexShader: `
      attribute float aPhase;
      uniform float uTime;
      varying float vFade;
      void main() {
        float age = fract(aPhase + uTime * 0.28);
        vec3 p = position;
        p.x += age * 0.55 + sin(uTime * 2.1 + aPhase * 6.28) * 0.07;
        p.y += age * 1.45;
        p.z += cos(uTime * 1.7 + aPhase * 6.28) * 0.06;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((140.0 + age * 260.0) / max(-mv.z, 1.0), 4.0, 26.0);
        vFade = sin(age * 3.14159) * 0.26;
      }
    `,
    fragmentShader: `
      uniform sampler2D uSprite;
      varying float vFade;
      void main() {
        float a = texture2D(uSprite, gl_PointCoord).a * vFade;
        if (a < 0.01) discard;
        gl_FragColor = vec4(0.95, 0.96, 1.0, a);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  const steamPoints = new THREE.Points(steamGeo, steamMat);
  steamPoints.name = 'camp-steam';

  return {
    snowPoints,
    snowUniforms,
    steamPoints,
    steamUniforms,
  };
}

/**
 * 4,500-star twinkling alpine winter sky + Milky Way dense band + 3 periodic shooting stars.
 */
export function createStarfield(flakeTex, initialPreset, pixelRatio = 1) {
  const rng = createRng(20261215);
  const group = new THREE.Group();
  group.name = 'night-starfield';

  const totalStars = 4500;
  const generalCount = 2700;
  const radius = 3900;

  const positions = new Float32Array(totalStars * 3);
  const colors = new Float32Array(totalStars * 3);
  const sizes = new Float32Array(totalStars);
  const phases = new Float32Array(totalStars);
  const speeds = new Float32Array(totalStars);

  // Orthonormal basis for tilted Winter Milky Way plane (matches SkyDome galNormal)
  const galNormal = new THREE.Vector3(0.55, 0.42, -0.72).normalize();
  const galU = new THREE.Vector3(1, 0, 0).cross(galNormal).normalize();
  const galV = new THREE.Vector3().crossVectors(galNormal, galU).normalize();

  const dir = new THREE.Vector3();
  const spectralPalette = [
    new THREE.Color(0xb9d5ff), // O/B blue-white
    new THREE.Color(0xdbeafe), // A cool white
    new THREE.Color(0xffffff), // F crisp white
    new THREE.Color(0xffe4b5), // G/K warm gold
    new THREE.Color(0xffcfa0), // M pale amber
  ];

  for (let i = 0; i < totalStars; i++) {
    if (i < generalCount) {
      // Full upper-hemisphere distribution down slightly past horizon (-0.04)
      const u = rng();
      const y = -0.04 + u * 1.04;
      const theta = rng() * Math.PI * 2;
      const rHoriz = Math.sqrt(Math.max(0, 1 - y * y));
      dir.set(Math.cos(theta) * rHoriz, y, Math.sin(theta) * rHoriz);
    } else {
      // Dense Milky Way star river along tilted galactic plane
      const lon = rng() * Math.PI * 2;
      // Gaussian-like spread around galactic equator
      const spread = (rng() + rng() + rng() - 1.5) * 0.19;
      dir
        .copy(galU)
        .multiplyScalar(Math.cos(lon))
        .addScaledVector(galV, Math.sin(lon))
        .addScaledVector(galNormal, spread)
        .normalize();
      if (dir.y < -0.05) dir.y = Math.abs(dir.y);
    }

    positions[i * 3]     = dir.x * radius;
    positions[i * 3 + 1] = dir.y * radius;
    positions[i * 3 + 2] = dir.z * radius;

    const sp = spectralPalette[Math.floor(rng() * spectralPalette.length)];
    // Power-law brightness so a handful of magnitude-1 stars gleam brightly
    const mag = Math.pow(rng(), 4.2);
    const hdrGain = 0.72 + mag * 1.55;
    colors[i * 3]     = sp.r * hdrGain;
    colors[i * 3 + 1] = sp.g * hdrGain;
    colors[i * 3 + 2] = sp.b * hdrGain;

    const baseSize = i < generalCount ? 2.1 + mag * 7.4 : 1.7 + mag * 4.8;
    sizes[i] = baseSize * Math.min(pixelRatio, 1.8);
    phases[i] = rng() * Math.PI * 2;
    speeds[i] = 1.4 + rng() * 3.8;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  starGeo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

  const uniforms = {
    uTime: { value: 0 },
    uOpacity: { value: initialPreset.starOpacity },
    uSprite: { value: flakeTex },
  };

  const starMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aSpeed;
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vColor = aColor;
        float tw = 0.68 + 0.32 * sin(uTime * aSpeed + aPhase);
        vTwinkle = tw * smoothstep(-160.0, 420.0, position.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uOpacity > 0.005 ? aSize : 0.0;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform sampler2D uSprite;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        if (uOpacity < 0.005) discard;
        float a = texture2D(uSprite, gl_PointCoord).a * vTwinkle * uOpacity;
        if (a < 0.015) discard;
        gl_FragColor = vec4(vColor * a, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.frustumCulled = false;
  starPoints.renderOrder = 1;
  group.add(starPoints);

  // 3 Periodic Shooting Stars (유성)
  const meteors = [];
  const meteorGeo = new THREE.PlaneGeometry(210, 7);
  for (let m = 0; m < 3; m++) {
    const mUniforms = { uAlpha: { value: 0 } };
    const mMat = new THREE.ShaderMaterial({
      uniforms: mUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          if (uAlpha < 0.01) discard;
          // Bright head at x=1, long fading tail toward x=0
          float tail = pow(clamp(vUv.x, 0.0, 1.0), 3.2);
          float core = exp(-pow((vUv.y - 0.5) * 4.5, 2.0));
          float a = tail * core * uAlpha;
          vec3 col = mix(vec3(0.6, 0.8, 1.0), vec3(1.8, 1.9, 2.2), tail);
          gl_FragColor = vec4(col * a, 1.0);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const mesh = new THREE.Mesh(meteorGeo, mMat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    meteors.push({
      mesh,
      uniforms: mUniforms,
      active: false,
      startTime: 2.0 + m * 4.2,
      duration: 0.85,
      startPos: new THREE.Vector3(),
      endPos: new THREE.Vector3(),
    });
  }

  function spawnMeteor(meteor, now) {
    const az = rng() * Math.PI * 2;
    const el = 0.28 + rng() * 0.65;
    const r = 3400;
    const p0 = new THREE.Vector3(
      Math.cos(el) * Math.sin(az) * r,
      Math.sin(el) * r,
      -Math.cos(el) * Math.cos(az) * r
    );
    // Tangent travel diagonally downward across the sky
    const tang = new THREE.Vector3(-Math.cos(az), -0.45 - rng() * 0.35, -Math.sin(az)).normalize();
    const p1 = p0.clone().addScaledVector(tang, 680 + rng() * 260);
    meteor.startPos.copy(p0);
    meteor.endPos.copy(p1);
    meteor.startTime = now;
    meteor.duration = 0.78 + rng() * 0.28;
    meteor.active = true;
    meteor.mesh.visible = true;
  }

  function update(elapsed, starOpacity) {
    uniforms.uTime.value = elapsed;
    uniforms.uOpacity.value = starOpacity;
    starPoints.visible = starOpacity > 0.005;

    for (let i = 0; i < meteors.length; i++) {
      const m = meteors[i];
      if (starOpacity < 0.45) {
        m.active = false;
        m.mesh.visible = false;
        continue;
      }
      if (!m.active) {
        if (elapsed >= m.startTime) {
          spawnMeteor(m, elapsed);
        }
        continue;
      }
      const prog = (elapsed - m.startTime) / m.duration;
      if (prog >= 1) {
        m.active = false;
        m.mesh.visible = false;
        m.startTime = elapsed + 3.8 + rng() * 5.2;
        continue;
      }
      m.mesh.position.lerpVectors(m.startPos, m.endPos, prog);
      // Orient streak plane along velocity direction while facing origin
      const travel = new THREE.Vector3().subVectors(m.endPos, m.startPos).normalize();
      const toCenter = m.mesh.position.clone().negate().normalize();
      const side = new THREE.Vector3().crossVectors(travel, toCenter).normalize();
      const normal = new THREE.Vector3().crossVectors(side, travel).normalize();
      const rotM = new THREE.Matrix4().makeBasis(travel, side, normal);
      m.mesh.quaternion.setFromRotationMatrix(rotM);
      m.uniforms.uAlpha.value = Math.sin(prog * Math.PI) * starOpacity * 1.3;
    }
  }

  return { group, uniforms, update };
}

