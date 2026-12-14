import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  SHAPES,
  FINISHES,
  COLOURS,
  PATTERNS,
  createWinterEnvMap,
  createOrnamentMesh,
  drawThumbnailIcon,
} from './ornaments.js';
import { WinterAudio } from './sound.js';

/* ============================================================================
 * 1. i18n Dictionary (Korean Cozy Mood + English Luxury Mood)
 * ========================================================================== */
const I18N = {
  ko: {
    loading: '겨울밤 트리에 불을 밝히는 중...',
    fallbackTitle: '3D 그래픽을 표시할 수 없습니다',
    fallbackDesc: '브라우저의 WebGL 설정을 확인하거나 최신 브라우저로 접속해주세요.',
    brandTitle: '겨울 트리 아틀리에',
    studioTitle: '겨울 트리 아틀리에',
    ornamentUnit: '개 장식됨',
    lightUp: '불 켜기',
    lightingBtn: '조명',
    messagesBtn: '메시지',
    saveCard: '카드 저장',
    shareBtn: '공유',
    lightModeLabel: '전구 점등 모드',
    lightColorLabel: '전구 색온도',
    snowToggleLabel: '눈 내리기',
    autoRotateLabel: '천천히 회전',
    sharedEyebrow: '공유된 겨울 트리',
    viewWishes: '메시지 보기',
    makeMyOwn: '나도 꾸며보기',
    drawerHint: '오너먼트 꾸미기',
    dragToSpin: '드래그하여 회전',
    labelShape: '모양',
    labelFinish: '질감',
    labelColour: '색상',
    labelPattern: '패턴',
    labelPatternColour: '패턴 색상',
    ctaWish: '메시지 담아 달기',
    placeManual: '트리에서 직접 위치 고르기',
    placeManualActive: '트리의 원하는 가지를 클릭하세요',
    undo: '되돌리기',
    clearAll: '비우기',
    treeHintDefault: '트리를 드래그해 돌려보거나 오너먼트를 달아보세요',
    treeHintManual: '트리의 원하는 가지를 클릭하면 오너먼트가 달립니다',
    treeHintShared: '오너먼트를 클릭하면 담긴 메시지를 볼 수 있어요',
    removeOrnament: '이 오너먼트 떼기',
    close: '닫기',
    cancel: '취소',
    hangOnTree: '트리에 달기',
    wishModalTitle: '오너먼트에 메시지를 남겨보세요',
    wishModalSub: '비워두어도 바로 트리에 예쁘게 달 수 있어요.',
    wishPlaceholder: '올겨울 남기고 싶은 따뜻한 한마디...',
    shareModalTitle: '나만의 겨울 트리 공유하기',
    shareModalSub: '링크를 열면 지금 꾸민 트리와 불빛, 메시지가 그대로 보입니다.',
    treeTitleLabel: '트리 이름',
    treeTitlePlaceholder: '예: 2026 겨울의 따뜻한 기록',
    defaultTreeTitle: '나의 겨울 트리',
    shareLinkLabel: '공유 링크',
    copyLink: '복사',
    wishesListTitle: '트리에 담긴 메시지',
    noWishesYet: '아직 남긴 메시지가 없어요. 오너먼트를 달며 메시지를 남겨보세요.',
    noWishOnOrnament: '메시지 없이 반짝이는 오너먼트입니다.',
    toastHung: '오너먼트가 트리에 예쁘게 달렸어요 ✦',
    toastCopied: '공유 링크가 복사되었어요!',
    toastCardSaved: '겨울 포스트카드가 저장되었어요 ✦',
    toastLightUp: '트리에 따뜻한 불이 켜졌어요 ✦',
    toastMaxOrnaments: '트리에 최대 60개까지 장식할 수 있어요.',
    toastCleared: '트리를 새로 비웠어요.',
    toastRemix: '이제 나만의 트리로 자유롭게 꾸며보세요!',
    confirmClear: '트리에 단 오너먼트를 모두 비울까요?',
    modes: {
      twinkle: '반짝임',
      warm: '은은한 고정',
      wave: '물결',
      cascade: '폭포 점등',
      off: '소등',
    },
    lightColors: {
      gold: '웜 골드',
      champagne: '샴페인',
      frost: '프로스트 화이트',
      festive: '클래식 멀티',
    },
  },
  en: {
    loading: 'Lighting up the winter tree...',
    fallbackTitle: 'WebGL Not Available',
    fallbackDesc: 'Please enable WebGL or open this page in a modern browser.',
    brandTitle: 'Winter Tree Atelier',
    studioTitle: 'Winter Tree Atelier',
    ornamentUnit: 'hung',
    lightUp: 'Light Up',
    lightingBtn: 'Lights',
    messagesBtn: 'Messages',
    saveCard: 'Postcard',
    shareBtn: 'Share',
    lightModeLabel: 'Fairy Light Mode',
    lightColorLabel: 'Light Tone',
    snowToggleLabel: 'Snowfall',
    autoRotateLabel: 'Gentle Orbit',
    sharedEyebrow: 'A Shared Winter Tree',
    viewWishes: 'Messages',
    makeMyOwn: 'Make My Own',
    drawerHint: 'Craft Ornament',
    dragToSpin: 'Drag to spin',
    labelShape: 'SHAPE',
    labelFinish: 'FINISH',
    labelColour: 'COLOUR',
    labelPattern: 'PATTERN',
    labelPatternColour: 'PATTERN COLOUR',
    ctaWish: 'Add a message',
    placeManual: 'Pick a spot on the tree',
    placeManualActive: 'Click any branch on the tree',
    undo: 'Undo',
    clearAll: 'Clear',
    treeHintDefault: 'Drag to orbit the tree or craft an ornament',
    treeHintManual: 'Click any branch on the tree to hang your ornament',
    treeHintShared: 'Click any ornament on the tree to read its message',
    removeOrnament: 'Remove ornament',
    close: 'Close',
    cancel: 'Cancel',
    hangOnTree: 'Hang on Tree',
    wishModalTitle: 'Leave a winter message',
    wishModalSub: 'Leave it blank if you just want to hang the ornament.',
    wishPlaceholder: 'Write a warm note for this winter...',
    shareModalTitle: 'Share Your Winter Tree',
    shareModalSub: 'Anyone with this link sees your exact ornaments, lights, and messages.',
    treeTitleLabel: 'Tree Title',
    treeTitlePlaceholder: 'e.g. Winter Notes 2026',
    defaultTreeTitle: 'My Winter Tree',
    shareLinkLabel: 'Shareable Link',
    copyLink: 'Copy',
    wishesListTitle: 'Messages on This Tree',
    noWishesYet: 'No messages yet — leave a note when you hang an ornament.',
    noWishOnOrnament: 'A quiet ornament glowing on the branch.',
    toastHung: 'Ornament hung on the tree ✦',
    toastCopied: 'Shareable link copied!',
    toastCardSaved: 'Winter postcard saved ✦',
    toastLightUp: 'The tree is aglow ✦',
    toastMaxOrnaments: 'You can hang up to 60 ornaments on the tree.',
    toastCleared: 'Tree cleared.',
    toastRemix: 'Studio unlocked — make it yours!',
    confirmClear: 'Remove all ornaments from the tree?',
    modes: {
      twinkle: 'Twinkle',
      warm: 'Warm Glow',
      wave: 'Breathing',
      cascade: 'Cascade',
      off: 'Off',
    },
    lightColors: {
      gold: 'Warm Gold',
      champagne: 'Champagne',
      frost: 'Frost White',
      festive: 'Festive Multi',
    },
  },
};

const LIGHT_MODES = ['twinkle', 'warm', 'wave', 'cascade', 'off'];
const LIGHT_PALETTES = [
  { id: 'gold', swatch: '#ffcf75', colors: ['#ffd685', '#ffbe55', '#ffe7a8'] },
  { id: 'champagne', swatch: '#fff0d4', colors: ['#fff4dc', '#ffe8be', '#ffffff'] },
  { id: 'frost', swatch: '#bfe4ff', colors: ['#c8e8ff', '#eef7ff', '#9cd4ff'] },
  { id: 'festive', swatch: 'conic-gradient(#ff6b6b, #ffd56b, #52d68a, #6bb8ff, #ff6b6b)', colors: ['#ff6b6b', '#ffd670', '#58d68d', '#ffad5c'] },
];

const MAX_ORNAMENTS = 60;

/* ============================================================================
 * 2. Application State
 * ========================================================================== */
const state = {
  lang: 'ko',
  spec: {
    shape: 'ball',
    finish: 'glossy',
    colour: 'ribbon',
    pattern: 'stripes',
    patternColour: 'cookie',
  },
  lightMode: 'twinkle',
  lightColor: 'gold',
  snowEnabled: true,
  autoRotate: false,
  manualPlacement: false,
  sharedViewMode: false,
  treeTitle: '',
  ornaments: [], // { id, spec, theta, yNorm, rOff, wish, mesh }
  selectedOrnamentId: null,
  ceremonyTime: -1, // >= 0 when Light Up animation is running
};

const audio = new WinterAudio();

/* ============================================================================
 * 3. DOM References
 * ========================================================================== */
const dom = {
  treeCanvas: document.getElementById('tree-canvas'),
  previewCanvas: document.getElementById('preview-canvas'),
  previewStage: document.getElementById('preview-stage'),
  loadingVeil: document.getElementById('loading-veil'),
  webglFallback: document.getElementById('webgl-fallback'),
  studioPanel: document.getElementById('studio-panel'),
  mobileDrawerHandle: document.getElementById('mobile-drawer-handle'),
  ornamentCount: document.getElementById('ornament-count'),
  gridShape: document.getElementById('grid-shape'),
  gridFinish: document.getElementById('grid-finish'),
  gridColour: document.getElementById('grid-colour'),
  gridPattern: document.getElementById('grid-pattern'),
  gridPatternColour: document.getElementById('grid-pattern-colour'),
  valueShape: document.getElementById('value-shape'),
  valueFinish: document.getElementById('value-finish'),
  valueColour: document.getElementById('value-colour'),
  valuePattern: document.getElementById('value-pattern'),
  valuePatternColour: document.getElementById('value-pattern-colour'),
  btnMakeWish: document.getElementById('btn-make-wish'),
  btnPlaceManual: document.getElementById('btn-place-manual'),
  btnUndo: document.getElementById('btn-undo'),
  btnClear: document.getElementById('btn-clear'),
  btnLightUp: document.getElementById('btn-light-up'),
  btnLightingPopover: document.getElementById('btn-lighting-popover'),
  lightingPopover: document.getElementById('lighting-popover'),
  lightModeChips: document.getElementById('light-mode-chips'),
  lightColorSwatches: document.getElementById('light-color-swatches'),
  btnSnowToggle: document.getElementById('btn-snow-toggle'),
  btnRotateToggle: document.getElementById('btn-rotate-toggle'),
  btnSound: document.getElementById('btn-sound'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  btnMessages: document.getElementById('btn-messages'),
  btnPostcard: document.getElementById('btn-postcard'),
  btnShare: document.getElementById('btn-share'),
  btnLang: document.getElementById('btn-lang'),
  langLabel: document.getElementById('lang-label'),
  sharedBanner: document.getElementById('shared-banner'),
  sharedTitleDisplay: document.getElementById('shared-title-display'),
  btnSharedWishes: document.getElementById('btn-shared-wishes'),
  btnRemixTree: document.getElementById('btn-remix-tree'),
  treeHintText: document.getElementById('tree-hint-text'),
  placementReticle: document.getElementById('placement-reticle'),
  ornamentInspector: document.getElementById('ornament-inspector'),
  inspectorMeta: document.getElementById('inspector-meta'),
  inspectorWish: document.getElementById('inspector-wish'),
  btnDeleteOrnament: document.getElementById('btn-delete-ornament'),
  btnCloseInspector: document.getElementById('btn-close-inspector'),
  wishModal: document.getElementById('wish-modal'),
  wishInput: document.getElementById('wish-input'),
  wishChars: document.getElementById('wish-chars'),
  btnWishCancel: document.getElementById('btn-wish-cancel'),
  btnWishConfirm: document.getElementById('btn-wish-confirm'),
  shareModal: document.getElementById('share-modal'),
  treeTitleInput: document.getElementById('tree-title-input'),
  shareUrlOutput: document.getElementById('share-url-output'),
  btnCopyUrl: document.getElementById('btn-copy-url'),
  btnShareClose: document.getElementById('btn-share-close'),
  wishesModal: document.getElementById('wishes-modal'),
  wishesList: document.getElementById('wishes-list'),
  btnWishesClose: document.getElementById('btn-wishes-close'),
  toast: document.getElementById('toast'),
};

function t(key) {
  return I18N[state.lang][key] ?? key;
}

let toastTimer = null;
function showToast(msg) {
  dom.toast.textContent = msg;
  dom.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.add('hidden'), 2600);
}

/* ============================================================================
 * 4. Soft Radial Sprite Textures (Bokeh, Snow, Sparkles)
 * ========================================================================== */
function createSoftCircleTexture(innerColor, outerColor) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.45, outerColor);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStarGlintTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, 36);
  glow.addColorStop(0, 'rgba(255,252,235,1)');
  glow.addColorStop(0.35, 'rgba(255,236,185,0.45)');
  glow.addColorStop(1, 'rgba(255,236,185,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255,252,240,0.95)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx, 12);
  ctx.lineTo(cx, size - 12);
  ctx.moveTo(12, cy);
  ctx.lineTo(size - 12, cy);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ============================================================================
 * 5. Main 3D Winter Tree Scene Setup
 * ========================================================================== */
const TREE_BASE_Y = 0.65;
const TREE_TOP_Y = 6.75;
const TREE_HEIGHT = TREE_TOP_Y - TREE_BASE_Y;
const TREE_MAX_R = 2.35;

function getTreeRadiusAt(yNorm) {
  // Subtle organic S-curve taper so the spruce looks natural rather than a rigid cone
  const clamped = THREE.MathUtils.clamp(yNorm, 0, 1);
  return TREE_MAX_R * Math.pow(1 - clamped, 1.06) + 0.08 * Math.sin(clamped * Math.PI * 5) * (1 - clamped);
}

let renderer, scene, camera, controls, composer, bloomPass, mainEnvMap;
let treeGroup, treeCollider, ornamentGroup;
let fairyMesh, fairyData = [], topperMat, topperLight;
let snowPoints, snowVelocities;
let sparkleSprites = [];
let flyingAnimations = [];
let burstParticles = [];

function initMainScene() {
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: dom.treeCanvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch {
    dom.webglFallback.classList.remove('hidden');
    dom.loadingVeil.classList.add('fade-out');
    return false;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#101d34', 0.036);

  mainEnvMap = createWinterEnvMap(renderer);
  scene.environment = mainEnvMap;

  camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0.8, 3.85, 11.4);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 5.4;
  controls.maxDistance = 15.5;
  controls.minPolarAngle = Math.PI * 0.24;
  controls.maxPolarAngle = Math.PI * 0.54;
  updateCameraFraming();

  // Post-processing with selective UnrealBloomPass for fairy lights & topper star
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.58,
    0.65,
    0.84
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  buildSkyAndBackdrop();
  buildSnowTerrain();
  buildLighting();
  buildLushPineTree();
  buildFairyLights();
  buildSnowAndGlints();

  ornamentGroup = new THREE.Group();
  treeGroup.add(ornamentGroup);

  return true;
}

function updateCameraFraming() {
  if (!controls) return;
  const isDesktop = window.innerWidth > 860 && !state.sharedViewMode;
  // Offset target left on desktop so the tree frames gracefully on the right side
  controls.target.set(isDesktop ? -1.35 : 0, 3.35, 0);
  controls.update();
}

function buildSkyAndBackdrop() {
  // Twilight gradient sky dome
  const skyGeo = new THREE.SphereGeometry(52, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color('#0c172b') },
      uMid: { value: new THREE.Color('#1a2d4d') },
      uHorizon: { value: new THREE.Color('#2c4366') },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = mix(uHorizon, uMid, smoothstep(-0.05, 0.28, h));
        col = mix(col, uTop, smoothstep(0.24, 0.72, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // Distant blurred pine silhouettes around the perimeter
  const silMat = new THREE.MeshBasicMaterial({ color: '#0d192c', transparent: true, opacity: 0.78 });
  const silGeo = new THREE.ConeGeometry(1.9, 6.8, 7);
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
    const dist = 16 + Math.random() * 14;
    const m = new THREE.Mesh(silGeo, silMat);
    const s = 0.75 + Math.random() * 1.15;
    m.scale.set(s, s * (0.9 + Math.random() * 0.4), s);
    m.position.set(Math.cos(angle) * dist, 2.2 * s - 0.5, Math.sin(angle) * dist);
    scene.add(m);
  }

  // Warm distant village / cabin bokeh lights (reference mood!)
  const bokehTex = createSoftCircleTexture('rgba(255,232,175,0.92)', 'rgba(255,190,108,0.34)');
  const bokehGroup = new THREE.Group();
  for (let i = 0; i < 34; i++) {
    const angle = (i / 34) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
    const dist = 14 + Math.random() * 12;
    const y = 0.7 + Math.random() * 2.6;
    const mat = new THREE.SpriteMaterial({
      map: bokehTex,
      color: i % 3 === 0 ? '#ffd78c' : '#ffbe6b',
      transparent: true,
      opacity: 0.28 + Math.random() * 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    const sz = 0.75 + Math.random() * 1.45;
    sp.scale.set(sz, sz, 1);
    sp.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
    bokehGroup.add(sp);
  }
  scene.add(bokehGroup);
}

function buildSnowTerrain() {
  const geo = new THREE.PlaneGeometry(70, 70, 64, 64);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const d = Math.hypot(x, z);
    // Gentle snow mound around tree base + rolling hills farther out
    const mound = Math.exp(-d * d * 0.08) * 0.42;
    const waves = (Math.sin(x * 0.22) * Math.cos(z * 0.19) * 0.55 + Math.sin(x * 0.11 + z * 0.14) * 0.4) * Math.min(1, d / 7);
    pos.setY(i, mound + waves - 0.12);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: '#9db3d1',
    roughness: 0.78,
    metalness: 0.04,
  });
  const ground = new THREE.Mesh(geo, mat);
  scene.add(ground);
}

function buildLighting() {
  const hemi = new THREE.HemisphereLight('#7fa4d6', '#1b2c44', 0.95);
  scene.add(hemi);

  const moonDir = new THREE.DirectionalLight('#bfd8ff', 1.15);
  moonDir.position.set(-7, 12, 8);
  scene.add(moonDir);

  const warmRim = new THREE.DirectionalLight('#ffd79c', 0.7);
  warmRim.position.set(8, 5, -6);
  scene.add(warmRim);

  // Warm glow emanating from inside the tree
  const treeCoreLight = new THREE.PointLight('#ffca78', 3.4, 11, 1.6);
  treeCoreLight.position.set(0, 3.1, 0.8);
  scene.add(treeCoreLight);
}

function buildLushPineTree() {
  treeGroup = new THREE.Group();
  scene.add(treeGroup);

  // Dark spruce trunk
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.36, 5.4, 12),
    new THREE.MeshStandardMaterial({ color: '#2b1d14', roughness: 0.95 })
  );
  trunk.position.y = 2.7;
  treeGroup.add(trunk);

  // Invisible smooth collider cone for exact raycasting when placing ornaments manually
  const colliderGeo = new THREE.ConeGeometry(TREE_MAX_R * 0.94, TREE_HEIGHT, 24, 1, true);
  treeCollider = new THREE.Mesh(
    colliderGeo,
    new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
  );
  treeCollider.position.y = TREE_BASE_Y + TREE_HEIGHT / 2;
  treeGroup.add(treeCollider);

  // Sculpted pine bough tuft geometry (stretched multi-faced frond cone)
  const boughGeo = new THREE.ConeGeometry(0.36, 1.05, 6);
  boughGeo.translate(0, 0.35, 0);
  boughGeo.rotateX(Math.PI / 2); // Point outward along +Z

  const boughMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.88,
    metalness: 0.02,
    flatShading: true,
  });

  // Deterministic seeded PRNG so tree shape is identical across shared URLs!
  let seed = 20261225;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const boughMatrices = [];
  const boughColors = [];
  const snowMatrices = [];

  const tiers = 26;
  const dummy = new THREE.Object3D();
  const cInner = new THREE.Color('#091c12');
  const cMid = new THREE.Color('#133322');
  const cTip = new THREE.Color('#1e4b31');
  const tmpColor = new THREE.Color();

  for (let tier = 0; tier < tiers; tier++) {
    const yNorm = tier / (tiers - 1);
    const y = TREE_BASE_Y + yNorm * (TREE_HEIGHT - 0.25);
    const maxR = getTreeRadiusAt(yNorm);
    const count = Math.max(5, Math.round(10 + (1 - yNorm) * 28));

    for (let j = 0; j < count; j++) {
      const theta = (j / count) * Math.PI * 2 + tier * 0.618 + (rand() - 0.5) * 0.26;
      const radialLayer = 0.42 + rand() * 0.58;
      const r = maxR * radialLayer * 0.72;
      const droop = 0.22 + (1 - yNorm) * 0.24 + (rand() - 0.5) * 0.14;

      dummy.position.set(
        Math.cos(theta) * r,
        y + (rand() - 0.5) * 0.16,
        Math.sin(theta) * r
      );
      dummy.rotation.set(droop, -theta + Math.PI / 2, (rand() - 0.5) * 0.35, 'YXZ');

      const lenScale = (0.58 + (1 - yNorm) * 0.92) * (0.78 + rand() * 0.44);
      const widScale = (0.68 + (1 - yNorm) * 0.72) * (0.8 + rand() * 0.35);
      dummy.scale.set(widScale, widScale * 0.65, lenScale);
      dummy.updateMatrix();
      boughMatrices.push(dummy.matrix.clone());

      // Rich natural spruce shading (darker inside, deeper pine green outside)
      tmpColor.copy(cInner).lerp(cMid, radialLayer * 0.75 + rand() * 0.2);
      if (radialLayer > 0.72) tmpColor.lerp(cTip, (radialLayer - 0.72) * 2.2);
      boughColors.push(tmpColor.clone());

      // Snow-dusted tufts on upper outer tips
      if (radialLayer > 0.64 && rand() > 0.42) {
        dummy.position.y += 0.11;
        dummy.position.x += Math.cos(theta) * lenScale * 0.32;
        dummy.position.z += Math.sin(theta) * lenScale * 0.32;
        dummy.scale.set(widScale * 0.62, widScale * 0.22, lenScale * 0.52);
        dummy.updateMatrix();
        snowMatrices.push(dummy.matrix.clone());
      }
    }
  }

  // Crown spire tip
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 0.08, TREE_TOP_Y - 0.32, Math.sin(a) * 0.08);
    dummy.rotation.set(-0.9, -a + Math.PI / 2, 0, 'YXZ');
    dummy.scale.set(0.42, 0.38, 0.58);
    dummy.updateMatrix();
    boughMatrices.push(dummy.matrix.clone());
    boughColors.push(cTip.clone());
  }

  const foliageMesh = new THREE.InstancedMesh(boughGeo, boughMat, boughMatrices.length);
  for (let i = 0; i < boughMatrices.length; i++) {
    foliageMesh.setMatrixAt(i, boughMatrices[i]);
    foliageMesh.setColorAt(i, boughColors[i]);
  }
  foliageMesh.instanceMatrix.needsUpdate = true;
  foliageMesh.instanceColor.needsUpdate = true;
  treeGroup.add(foliageMesh);

  // Snow patches on branches
  const snowGeo = new THREE.DodecahedronGeometry(0.28, 1);
  const snowMat = new THREE.MeshStandardMaterial({
    color: '#d8e4f4',
    roughness: 0.72,
    metalness: 0.05,
  });
  const snowCapMesh = new THREE.InstancedMesh(snowGeo, snowMat, snowMatrices.length);
  for (let i = 0; i < snowMatrices.length; i++) {
    snowCapMesh.setMatrixAt(i, snowMatrices[i]);
  }
  snowCapMesh.instanceMatrix.needsUpdate = true;
  treeGroup.add(snowCapMesh);

  // Golden 3D Star Topper
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.42 : 0.17;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = -Math.sin(a) * r;
    if (i === 0) starShape.moveTo(x, y);
    else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const topperGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  topperGeo.center();
  topperMat = new THREE.MeshStandardMaterial({
    color: '#f2ca74',
    metalness: 0.82,
    roughness: 0.22,
    emissive: new THREE.Color('#ffcf70'),
    emissiveIntensity: 1.45,
  });
  const topper = new THREE.Mesh(topperGeo, topperMat);
  topper.position.set(0, TREE_TOP_Y + 0.28, 0);
  treeGroup.add(topper);

  topperLight = new THREE.PointLight('#ffdb8a', 2.4, 5.5, 1.8);
  topperLight.position.set(0, TREE_TOP_Y + 0.3, 0.3);
  treeGroup.add(topperLight);
}

function buildFairyLights() {
  const count = 230;
  const bulbGeo = new THREE.SphereGeometry(0.042, 8, 8);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  fairyMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, count);

  const dummy = new THREE.Object3D();
  fairyData = [];

  for (let i = 0; i < count; i++) {
    const tNorm = i / (count - 1);
    const yNorm = 0.03 + tNorm * 0.92;
    const y = TREE_BASE_Y + yNorm * (TREE_HEIGHT - 0.15);
    const rBase = getTreeRadiusAt(yNorm);
    const spiralTurns = 11.5;
    const theta = tNorm * Math.PI * 2 * spiralTurns + Math.sin(i * 1.7) * 0.15;
    const r = rBase * (0.86 + 0.14 * Math.sin(i * 3.1));

    const pos = new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);
    dummy.position.copy(pos);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    fairyMesh.setMatrixAt(i, dummy.matrix);

    fairyData.push({
      pos,
      yNorm,
      phase: Math.random() * Math.PI * 2,
      speed: 1.4 + Math.random() * 2.2,
      colorIndex: i,
    });
  }
  fairyMesh.instanceMatrix.needsUpdate = true;
  treeGroup.add(fairyMesh);
}

function updateFairyLights(elapsed) {
  if (!fairyMesh) return;
  const palette = LIGHT_PALETTES.find((p) => p.id === state.lightColor) || LIGHT_PALETTES[0];
  const baseColors = palette.colors.map((hex) => new THREE.Color(hex));
  const tmpCol = new THREE.Color();
  const dummy = new THREE.Object3D();

  let ceremonyProgress = -1;
  if (state.ceremonyTime >= 0) {
    ceremonyProgress = (elapsed - state.ceremonyTime) / 2.2;
    if (ceremonyProgress > 1.35) {
      state.ceremonyTime = -1;
      ceremonyProgress = -1;
    }
  }

  for (let i = 0; i < fairyData.length; i++) {
    const f = fairyData[i];
    let intensity = 0;

    if (ceremonyProgress >= 0) {
      // Dramatic bottom-to-top Light Up sweep
      const wave = THREE.MathUtils.smoothstep(ceremonyProgress, f.yNorm * 0.85, f.yNorm * 0.85 + 0.25);
      const flash = Math.exp(-Math.pow((ceremonyProgress - f.yNorm * 0.85 - 0.12) * 6, 2)) * 1.8;
      intensity = wave * 2.2 + flash;
    } else if (state.lightMode === 'off') {
      intensity = 0.04;
    } else if (state.lightMode === 'warm') {
      intensity = 1.85 + 0.15 * Math.sin(elapsed * 1.1 + f.phase);
    } else if (state.lightMode === 'twinkle') {
      const tw = 0.5 + 0.5 * Math.sin(elapsed * f.speed + f.phase);
      intensity = 0.7 + Math.pow(tw, 2.2) * 2.1;
    } else if (state.lightMode === 'wave') {
      const w = 0.5 + 0.5 * Math.sin(elapsed * 2.1 - f.yNorm * 6.5);
      intensity = 0.45 + w * 2.3;
    } else if (state.lightMode === 'cascade') {
      const c = (elapsed * 0.55 - f.yNorm + 10) % 1;
      const pulse = Math.exp(-Math.pow((c - 0.5) * 5.2, 2));
      intensity = 0.35 + pulse * 2.85;
    }

    const base = baseColors[f.colorIndex % baseColors.length];
    tmpCol.copy(base).multiplyScalar(intensity);
    fairyMesh.setColorAt(i, tmpCol);

    const s = state.lightMode === 'off' && ceremonyProgress < 0 ? 0.55 : 0.72 + Math.min(0.65, intensity * 0.22);
    dummy.position.copy(f.pos);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    fairyMesh.setMatrixAt(i, dummy.matrix);
  }

  fairyMesh.instanceColor.needsUpdate = true;
  fairyMesh.instanceMatrix.needsUpdate = true;

  // Topper star intensity
  if (topperMat && topperLight) {
    let starGlow = state.lightMode === 'off' ? 0.2 : 1.45 + 0.25 * Math.sin(elapsed * 2.2);
    if (ceremonyProgress >= 0) {
      starGlow = 0.3 + THREE.MathUtils.smoothstep(ceremonyProgress, 0.72, 1.05) * 2.5;
    }
    topperMat.emissiveIntensity = starGlow;
    topperLight.intensity = starGlow * 1.5;
  }
}

function buildSnowAndGlints() {
  const snowCount = 720;
  const positions = new Float32Array(snowCount * 3);
  snowVelocities = new Float32Array(snowCount * 3);

  for (let i = 0; i < snowCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 24;
    positions[i * 3 + 1] = Math.random() * 14;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 22;

    snowVelocities[i * 3] = (Math.random() - 0.5) * 0.22;
    snowVelocities[i * 3 + 1] = -(0.45 + Math.random() * 0.65);
    snowVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.18;
  }

  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const snowTex = createSoftCircleTexture('rgba(255,255,255,0.95)', 'rgba(220,235,255,0.45)');
  const snowMat = new THREE.PointsMaterial({
    size: 0.16,
    map: snowTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  snowPoints = new THREE.Points(snowGeo, snowMat);
  scene.add(snowPoints);

  // Delicate floating star glints in the winter air (reference detail)
  const glintTex = createStarGlintTexture();
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.SpriteMaterial({
      map: glintTex,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(
      (Math.random() - 0.5) * 7.5,
      1.6 + Math.random() * 5.2,
      (Math.random() - 0.5) * 5.5
    );
    sp.userData = { phase: Math.random() * Math.PI * 2, baseScale: 0.28 + Math.random() * 0.28 };
    scene.add(sp);
    sparkleSprites.push(sp);
  }
}

/* ============================================================================
 * 6. Live 3D Ornament Preview Stage (Inside Left Glass Panel)
 * ========================================================================== */
let previewRenderer, previewScene, previewCamera, previewOrnament, previewEnvMap;
let previewDragging = false;
let previewLastX = 0;
let previewLastY = 0;
let previewRotY = 0.35;
let previewRotX = 0.08;

function initPreviewScene() {
  previewRenderer = new THREE.WebGLRenderer({
    canvas: dom.previewCanvas,
    antialias: true,
    alpha: true,
  });
  previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  previewRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  previewRenderer.toneMappingExposure = 1.15;

  previewScene = new THREE.Scene();
  previewEnvMap = createWinterEnvMap(previewRenderer);
  previewScene.environment = previewEnvMap;

  previewCamera = new THREE.PerspectiveCamera(32, 2, 0.1, 20);
  previewCamera.position.set(0, 0.08, 3.25);

  const key = new THREE.DirectionalLight('#fff2dc', 1.6);
  key.position.set(3, 4, 4);
  previewScene.add(key);

  const fill = new THREE.DirectionalLight('#9bc4ff', 0.9);
  fill.position.set(-4, 2, 3);
  previewScene.add(fill);

  const rim = new THREE.PointLight('#ffd48a', 2.0, 10);
  rim.position.set(0, -2, -3);
  previewScene.add(rim);

  resizePreview();
  rebuildPreviewOrnament();

  // Interactive drag-to-spin on preview stage
  dom.previewStage.addEventListener('pointerdown', (e) => {
    previewDragging = true;
    previewLastX = e.clientX;
    previewLastY = e.clientY;
    dom.previewStage.setPointerCapture(e.pointerId);
  });
  dom.previewStage.addEventListener('pointermove', (e) => {
    if (!previewDragging) return;
    previewRotY += (e.clientX - previewLastX) * 0.015;
    previewRotX = THREE.MathUtils.clamp(previewRotX + (e.clientY - previewLastY) * 0.01, -0.7, 0.7);
    previewLastX = e.clientX;
    previewLastY = e.clientY;
  });
  const endDrag = () => { previewDragging = false; };
  dom.previewStage.addEventListener('pointerup', endDrag);
  dom.previewStage.addEventListener('pointercancel', endDrag);
}

function resizePreview() {
  if (!previewRenderer) return;
  const rect = dom.previewStage.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  previewRenderer.setSize(rect.width, rect.height, false);
  previewCamera.aspect = rect.width / rect.height;
  previewCamera.updateProjectionMatrix();
}

function rebuildPreviewOrnament() {
  if (!previewScene) return;
  if (previewOrnament) {
    previewScene.remove(previewOrnament);
  }
  previewOrnament = createOrnamentMesh(state.spec);
  previewOrnament.scale.setScalar(1.12);
  previewOrnament.rotation.set(previewRotX, previewRotY, 0);
  previewScene.add(previewOrnament);
}

/* ============================================================================
 * 7. Ornament Placement, Flying Arc Animation & Inspection
 * ========================================================================== */
function computeOrnamentPosition(theta, yNorm, rOff = 0) {
  const y = TREE_BASE_Y + yNorm * (TREE_HEIGHT - 0.4) + 0.15;
  const r = getTreeRadiusAt(yNorm) * 0.98 + 0.14 + rOff;
  return new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);
}

function pickAutoSpot() {
  // Golden-angle spiral biased slightly toward the front-facing arc so ornaments look balanced immediately
  const existing = state.ornaments;
  for (let attempt = 0; attempt < 48; attempt++) {
    const idx = existing.length + attempt;
    const yNorm = 0.12 + ((idx * 0.381966 + 0.15) % 0.76);
    const theta = (idx * 2.39996 + 0.3) % (Math.PI * 2);
    const candidate = computeOrnamentPosition(theta, yNorm, 0);
    const tooClose = existing.some((o) => {
      const p = computeOrnamentPosition(o.theta, o.yNorm, o.rOff);
      return p.distanceTo(candidate) < 0.56;
    });
    if (!tooClose) return { theta, yNorm, rOff: 0 };
  }
  return {
    theta: Math.random() * Math.PI * 2,
    yNorm: 0.14 + Math.random() * 0.72,
    rOff: 0.04,
  };
}

function spawnSparkleBurst(pos) {
  const tex = createSoftCircleTexture('rgba(255,244,200,1)', 'rgba(255,208,120,0.5)');
  for (let i = 0; i < 12; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    sp.scale.setScalar(0.18 + Math.random() * 0.14);
    treeGroup.add(sp);
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 1.4,
      0.4 + Math.random() * 1.2,
      (Math.random() - 0.5) * 1.4
    );
    burstParticles.push({ sprite: sp, vel, life: 0, maxLife: 0.75 + Math.random() * 0.35 });
  }
}

function addOrnamentToTree({ spec, theta, yNorm, rOff = 0, wish = '', animate = true }) {
  if (state.ornaments.length >= MAX_ORNAMENTS) {
    showToast(t('toastMaxOrnaments'));
    return null;
  }

  const id = `orn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const mesh = createOrnamentMesh(spec);
  const targetPos = computeOrnamentPosition(theta, yNorm, rOff);
  const scale = 0.42;

  mesh.scale.setScalar(scale);
  mesh.userData.ornamentId = id;
  mesh.traverse((child) => {
    child.userData.ornamentId = id;
  });

  // Orient ornament outward slightly
  mesh.rotation.y = -theta + Math.PI / 2;

  if (animate) {
    const startPos = new THREE.Vector3(-2.8, targetPos.y + 0.6, 3.6);
    mesh.position.copy(startPos);
    mesh.scale.setScalar(0.12);
    flyingAnimations.push({
      mesh,
      startPos,
      targetPos,
      targetScale: scale,
      progress: 0,
      onDone: () => spawnSparkleBurst(targetPos),
    });
  } else {
    mesh.position.copy(targetPos);
  }

  ornamentGroup.add(mesh);
  const record = { id, spec: { ...spec }, theta, yNorm, rOff, wish: wish.trim(), mesh };
  state.ornaments.push(record);
  updateOrnamentControlsUI();
  return record;
}

function removeOrnamentById(id) {
  const idx = state.ornaments.findIndex((o) => o.id === id);
  if (idx === -1) return;
  const [removed] = state.ornaments.splice(idx, 1);
  ornamentGroup.remove(removed.mesh);
  if (state.selectedOrnamentId === id) {
    closeOrnamentInspector();
  }
  updateOrnamentControlsUI();
}

const STORAGE_KEY = 'winter_tree_atelier_v1';
let isHydrating = false;

function saveLocalTree() {
  if (state.sharedViewMode || isHydrating) return;
  try {
    const data = {
      v: 1,
      lang: state.lang,
      treeTitle: state.treeTitle,
      lightMode: state.lightMode,
      lightColor: state.lightColor,
      snowEnabled: state.snowEnabled,
      ornaments: state.ornaments.map((o) => ({
        spec: o.spec,
        theta: o.theta,
        yNorm: o.yNorm,
        rOff: o.rOff,
        wish: o.wish,
      })),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function loadLocalTree() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return false;

    isHydrating = true;
    if (data.lang === 'ko' || data.lang === 'en') state.lang = data.lang;
    if (typeof data.treeTitle === 'string') state.treeTitle = data.treeTitle;
    if (LIGHT_MODES.includes(data.lightMode)) state.lightMode = data.lightMode;
    if (LIGHT_PALETTES.some((p) => p.id === data.lightColor)) state.lightColor = data.lightColor;
    if (typeof data.snowEnabled === 'boolean') state.snowEnabled = data.snowEnabled;

    if (Array.isArray(data.ornaments)) {
      for (const item of data.ornaments.slice(0, MAX_ORNAMENTS)) {
        if (!item || !item.spec) continue;
        addOrnamentToTree({
          spec: {
            shape: SHAPES.some((s) => s.id === item.spec.shape) ? item.spec.shape : 'ball',
            finish: FINISHES.some((f) => f.id === item.spec.finish) ? item.spec.finish : 'glossy',
            colour: COLOURS.some((c) => c.id === item.spec.colour) ? item.spec.colour : 'ribbon',
            pattern: PATTERNS.some((p) => p.id === item.spec.pattern) ? item.spec.pattern : 'stripes',
            patternColour: COLOURS.some((c) => c.id === item.spec.patternColour) ? item.spec.patternColour : 'cookie',
          },
          theta: Number(item.theta) || 0,
          yNorm: THREE.MathUtils.clamp(Number(item.yNorm) || 0.5, 0.08, 0.9),
          rOff: Number(item.rOff) || 0,
          wish: typeof item.wish === 'string' ? item.wish : '',
          animate: false,
        });
      }
    }
    isHydrating = false;
    applyLanguage();
    return true;
  } catch {
    isHydrating = false;
    return false;
  }
}

function updateOrnamentControlsUI() {
  dom.ornamentCount.textContent = String(state.ornaments.length);
  const hasAny = state.ornaments.length > 0;
  dom.btnUndo.disabled = !hasAny;
  dom.btnClear.disabled = !hasAny;
  saveLocalTree();
}

/* ============================================================================
 * 8. Raycasting for Manual Placement & Clicking Ornaments
 * ========================================================================== */
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };
let pendingManualSpot = null;

function setPointerFromEvent(e) {
  const rect = dom.treeCanvas.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

function setupCanvasInteractions() {
  dom.treeCanvas.addEventListener('pointerdown', (e) => {
    pointerDownPos = { x: e.clientX, y: e.clientY };
  });

  dom.treeCanvas.addEventListener('pointermove', (e) => {
    if (!state.manualPlacement) {
      dom.placementReticle.classList.add('hidden');
      return;
    }
    setPointerFromEvent(e);
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObject(treeCollider, false);
    if (hits.length > 0) {
      dom.placementReticle.style.left = `${e.clientX}px`;
      dom.placementReticle.style.top = `${e.clientY}px`;
      dom.placementReticle.classList.remove('hidden');
    } else {
      dom.placementReticle.classList.add('hidden');
    }
  });

  dom.treeCanvas.addEventListener('pointerup', (e) => {
    // Ignore drags (orbiting)
    if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 8) return;

    setPointerFromEvent(e);
    raycaster.setFromCamera(pointerNDC, camera);

    // 1. Always check existing ornaments FIRST so tapping an ornament shows its wish
    const ornHits = raycaster.intersectObjects(ornamentGroup.children, true);
    let tappedOrn = null;
    if (ornHits.length > 0) {
      const hitId = ornHits[0].object.userData.ornamentId;
      tappedOrn = state.ornaments.find((o) => o.id === hitId) || null;
    }

    // Mobile-friendly 26px screen-space fallback for small ornaments
    if (!tappedOrn && state.ornaments.length > 0) {
      const rect = dom.treeCanvas.getBoundingClientRect();
      const tapX = e.clientX - rect.left;
      const tapY = e.clientY - rect.top;
      const proj = new THREE.Vector3();
      let bestDist = 26;
      for (const orn of state.ornaments) {
        orn.mesh.getWorldPosition(proj);
        proj.project(camera);
        if (proj.z > 1) continue;
        const sx = (proj.x * 0.5 + 0.5) * rect.width;
        const sy = (-proj.y * 0.5 + 0.5) * rect.height;
        const d = Math.hypot(sx - tapX, sy - tapY);
        if (d < bestDist) {
          bestDist = d;
          tappedOrn = orn;
        }
      }
    }

    if (tappedOrn) {
      openOrnamentInspector(tappedOrn);
      audio.playTick(740, 0.04);
      return;
    }

    // 2. Manual placement mode on empty tree branches
    if (state.manualPlacement && !state.sharedViewMode) {
      const hits = raycaster.intersectObject(treeCollider, false);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const yNorm = THREE.MathUtils.clamp((pt.y - TREE_BASE_Y) / TREE_HEIGHT, 0.08, 0.9);
        const theta = Math.atan2(pt.z, pt.x);
        pendingManualSpot = { theta, yNorm, rOff: 0 };
        openWishModal();
      }
      return;
    }

    closeOrnamentInspector();
  });
}

function openOrnamentInspector(orn) {
  state.selectedOrnamentId = orn.id;
  const shape = SHAPES.find((s) => s.id === orn.spec.shape);
  const finish = FINISHES.find((f) => f.id === orn.spec.finish);
  const colour = COLOURS.find((c) => c.id === orn.spec.colour);
  const label = [shape?.[state.lang], finish?.[state.lang], colour?.[state.lang]].filter(Boolean).join(' · ');

  dom.inspectorMeta.textContent = label;
  dom.inspectorWish.textContent = orn.wish ? `“${orn.wish}”` : t('noWishOnOrnament');
  dom.btnDeleteOrnament.classList.toggle('hidden', state.sharedViewMode);
  dom.ornamentInspector.classList.remove('hidden');
}

function closeOrnamentInspector() {
  state.selectedOrnamentId = null;
  dom.ornamentInspector.classList.add('hidden');
}

/* ============================================================================
 * 9. Zero-Backend URL Sharing (#tree=...) & Shared Viewer Mode
 * ========================================================================== */
function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function encodeTreePayload() {
  const payload = {
    v: 1,
    t: state.treeTitle.trim() || t('defaultTreeTitle'),
    lm: LIGHT_MODES.indexOf(state.lightMode),
    lc: LIGHT_PALETTES.findIndex((p) => p.id === state.lightColor),
    sn: state.snowEnabled ? 1 : 0,
    o: state.ornaments.map((orn) => [
      SHAPES.findIndex((s) => s.id === orn.spec.shape),
      FINISHES.findIndex((f) => f.id === orn.spec.finish),
      COLOURS.findIndex((c) => c.id === orn.spec.colour),
      PATTERNS.findIndex((p) => p.id === orn.spec.pattern),
      COLOURS.findIndex((c) => c.id === orn.spec.patternColour),
      Math.round(orn.theta * 1000) / 1000,
      Math.round(orn.yNorm * 1000) / 1000,
      orn.wish || '',
    ]),
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(jsonBytes);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return 'z.' + toBase64Url(new Uint8Array(buf));
    } catch {
      // fallback below
    }
  }
  return 'p.' + toBase64Url(jsonBytes);
}

async function decodeTreePayload(encoded) {
  try {
    let bytes;
    if (encoded.startsWith('z.') && typeof DecompressionStream !== 'undefined') {
      const raw = fromBase64Url(encoded.slice(2));
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(raw);
      writer.close();
      const buf = await new Response(ds.readable).arrayBuffer();
      bytes = new Uint8Array(buf);
    } else if (encoded.startsWith('p.')) {
      bytes = fromBase64Url(encoded.slice(2));
    } else {
      return null;
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

async function tryLoadSharedTreeFromHash() {
  const hash = window.location.hash || '';
  const match = hash.match(/tree=([A-Za-z0-9._-]+)/);
  if (!match) return false;

  const data = await decodeTreePayload(match[1]);
  if (!data || !Array.isArray(data.o)) return false;

  state.treeTitle = typeof data.t === 'string' ? data.t : '';
  state.lightMode = LIGHT_MODES[data.lm] || 'twinkle';
  state.lightColor = (LIGHT_PALETTES[data.lc] || LIGHT_PALETTES[0]).id;
  state.snowEnabled = data.sn !== 0;

  for (const row of data.o.slice(0, MAX_ORNAMENTS)) {
    const [si, fi, ci, pi, pci, theta, yNorm, wish] = row;
    addOrnamentToTree({
      spec: {
        shape: (SHAPES[si] || SHAPES[0]).id,
        finish: (FINISHES[fi] || FINISHES[0]).id,
        colour: (COLOURS[ci] || COLOURS[1]).id,
        pattern: (PATTERNS[pi] || PATTERNS[1]).id,
        patternColour: (COLOURS[pci] || COLOURS[3]).id,
      },
      theta: Number(theta) || 0,
      yNorm: THREE.MathUtils.clamp(Number(yNorm) || 0.5, 0.08, 0.9),
      wish: typeof wish === 'string' ? wish : '',
      animate: false,
    });
  }

  enterSharedViewerMode();
  return true;
}

function enterSharedViewerMode() {
  state.sharedViewMode = true;
  state.autoRotate = true;
  dom.studioPanel.classList.add('viewer-hidden');
  dom.sharedBanner.classList.remove('hidden');
  dom.sharedTitleDisplay.textContent = state.treeTitle || t('defaultTreeTitle');
  dom.btnRotateToggle.classList.add('active');
  dom.btnRotateToggle.setAttribute('aria-checked', 'true');
  updateCameraFraming();
  syncLightingUI();
  updateHintBar();
  triggerLightUpCeremony(false);
}

function exitSharedViewerMode() {
  state.sharedViewMode = false;
  state.autoRotate = false;
  dom.studioPanel.classList.remove('viewer-hidden');
  dom.sharedBanner.classList.add('hidden');
  dom.btnRotateToggle.classList.remove('active');
  dom.btnRotateToggle.setAttribute('aria-checked', 'false');
  history.replaceState(null, '', window.location.pathname + window.location.search);
  updateCameraFraming();
  updateHintBar();
  showToast(t('toastRemix'));
}

/* ============================================================================
 * 10. Postcard PNG Export
 * ========================================================================== */
function exportPostcardPNG() {
  // Render a fresh frame right before capture
  composer.render();
  const src = renderer.domElement;

  const outW = 1200;
  const outH = 1500;
  const card = document.createElement('canvas');
  card.width = outW;
  card.height = outH;
  const ctx = card.getContext('2d');

  // Deep winter background
  ctx.fillStyle = '#0a1426';
  ctx.fillRect(0, 0, outW, outH);

  // Center-crop 3D scene into upper postcard frame
  const frameX = 56;
  const frameY = 56;
  const frameW = outW - 112;
  const frameH = outH - 280;

  ctx.save();
  roundRect(ctx, frameX, frameY, frameW, frameH, 28);
  ctx.clip();

  const srcAspect = src.width / src.height;
  const dstAspect = frameW / frameH;
  let sx = 0, sy = 0, sw = src.width, sh = src.height;
  if (srcAspect > dstAspect) {
    sw = src.height * dstAspect;
    // Shift crop slightly right if desktop panel was visible
    const bias = window.innerWidth > 860 && !state.sharedViewMode ? 0.62 : 0.5;
    sx = Math.max(0, Math.min(src.width - sw, (src.width - sw) * bias));
  } else {
    sh = src.width / dstAspect;
    sy = (src.height - sh) / 2;
  }
  ctx.drawImage(src, sx, sy, sw, sh, frameX, frameY, frameW, frameH);
  ctx.restore();

  // Subtle gold inner hairline border
  ctx.strokeStyle = 'rgba(245, 216, 154, 0.35)';
  ctx.lineWidth = 2;
  roundRect(ctx, frameX, frameY, frameW, frameH, 28);
  ctx.stroke();

  // Postcard caption typography
  const title = state.treeTitle.trim() || t('defaultTreeTitle');
  ctx.fillStyle = '#f5f6fa';
  ctx.font = '600 42px "Cormorant Garamond", "Gowun Batang", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, outW / 2, outH - 132);

  const dateStr = new Date().toLocaleDateString(state.lang === 'ko' ? 'ko-KR' : 'en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const subText = `${dateStr}  ·  ${state.ornaments.length} ${state.lang === 'ko' ? '개의 오너먼트' : 'Ornaments'}  ·  Winter Tree Atelier`;
  ctx.fillStyle = 'rgba(245, 216, 154, 0.78)';
  ctx.font = '400 20px "Pretendard", sans-serif';
  ctx.fillText(subText, outW / 2, outH - 82);

  const link = document.createElement('a');
  link.download = `winter-tree-${Date.now()}.png`;
  link.href = card.toDataURL('image/png');
  link.click();
  showToast(t('toastCardSaved'));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ============================================================================
 * 11. UI Rendering & Event Bindings
 * ========================================================================== */
function buildStudioControls() {
  // SHAPE tiles
  dom.gridShape.innerHTML = '';
  SHAPES.forEach((item) => {
    const btn = createOptionTile('shape', item.id, () => {
      state.spec.shape = item.id;
      onSpecChanged();
    });
    dom.gridShape.appendChild(btn);
  });

  // FINISH tiles
  dom.gridFinish.innerHTML = '';
  FINISHES.forEach((item) => {
    const btn = createOptionTile('finish', item.id, () => {
      state.spec.finish = item.id;
      onSpecChanged();
    });
    dom.gridFinish.appendChild(btn);
  });

  // COLOUR swatches
  dom.gridColour.innerHTML = '';
  COLOURS.forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-swatch';
    btn.dataset.id = item.id;
    btn.style.background = item.hex;
    btn.setAttribute('aria-label', item[state.lang]);
    btn.addEventListener('click', () => {
      state.spec.colour = item.id;
      onSpecChanged();
    });
    dom.gridColour.appendChild(btn);
  });

  // PATTERN tiles
  dom.gridPattern.innerHTML = '';
  PATTERNS.forEach((item) => {
    const btn = createOptionTile('pattern', item.id, () => {
      state.spec.pattern = item.id;
      onSpecChanged();
    });
    dom.gridPattern.appendChild(btn);
  });

  // PATTERN COLOUR swatches
  dom.gridPatternColour.innerHTML = '';
  COLOURS.forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-swatch';
    btn.dataset.id = item.id;
    btn.style.background = item.hex;
    btn.setAttribute('aria-label', item[state.lang]);
    btn.addEventListener('click', () => {
      state.spec.patternColour = item.id;
      onSpecChanged();
    });
    dom.gridPatternColour.appendChild(btn);
  });

  syncStudioUI();
}

function createOptionTile(kind, id, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'option-tile';
  btn.dataset.kind = kind;
  btn.dataset.id = id;
  const c = document.createElement('canvas');
  c.width = 76;
  c.height = 84;
  btn.appendChild(c);
  btn.addEventListener('click', onClick);
  return btn;
}

function onSpecChanged() {
  audio.playTick(560, 0.03);
  syncStudioUI();
  rebuildPreviewOrnament();
}

function syncStudioUI() {
  const shapeObj = SHAPES.find((s) => s.id === state.spec.shape);
  const finishObj = FINISHES.find((f) => f.id === state.spec.finish);
  const colourObj = COLOURS.find((c) => c.id === state.spec.colour);
  const patternObj = PATTERNS.find((p) => p.id === state.spec.pattern);
  const patColObj = COLOURS.find((c) => c.id === state.spec.patternColour);

  dom.valueShape.textContent = shapeObj?.[state.lang] || '';
  dom.valueFinish.textContent = finishObj?.[state.lang] || '';
  dom.valueColour.textContent = colourObj?.[state.lang] || '';
  dom.valuePattern.textContent = patternObj?.[state.lang] || '';
  dom.valuePatternColour.textContent = patColObj?.[state.lang] || '';

  // Update active states & dynamically redraw 2D thumbnails to match active colours
  dom.gridShape.querySelectorAll('.option-tile').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.id === state.spec.shape);
    drawThumbnailIcon(btn.querySelector('canvas'), 'shape', btn.dataset.id, state.spec);
  });
  dom.gridFinish.querySelectorAll('.option-tile').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.id === state.spec.finish);
    drawThumbnailIcon(btn.querySelector('canvas'), 'finish', btn.dataset.id, state.spec);
  });
  dom.gridPattern.querySelectorAll('.option-tile').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.id === state.spec.pattern);
    drawThumbnailIcon(btn.querySelector('canvas'), 'pattern', btn.dataset.id, state.spec);
  });
  dom.gridColour.querySelectorAll('.color-swatch').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.id === state.spec.colour);
  });
  dom.gridPatternColour.querySelectorAll('.color-swatch').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.id === state.spec.patternColour);
  });
}

function buildLightingUI() {
  dom.lightModeChips.innerHTML = '';
  LIGHT_MODES.forEach((mode) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mode-chip';
    btn.dataset.mode = mode;
    btn.addEventListener('click', () => {
      state.lightMode = mode;
      audio.playTick(620, 0.03);
      syncLightingUI();
    });
    dom.lightModeChips.appendChild(btn);
  });

  dom.lightColorSwatches.innerHTML = '';
  LIGHT_PALETTES.forEach((pal) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mini-swatch';
    btn.dataset.color = pal.id;
    btn.style.background = pal.swatch;
    btn.addEventListener('click', () => {
      state.lightColor = pal.id;
      if (state.lightMode === 'off') state.lightMode = 'twinkle';
      audio.playTick(680, 0.03);
      syncLightingUI();
    });
    dom.lightColorSwatches.appendChild(btn);
  });

  syncLightingUI();
}

function syncLightingUI() {
  const modeNames = I18N[state.lang].modes;
  const colNames = I18N[state.lang].lightColors;
  dom.lightModeChips.querySelectorAll('.mode-chip').forEach((btn) => {
    btn.textContent = modeNames[btn.dataset.mode];
    btn.classList.toggle('active', btn.dataset.mode === state.lightMode);
  });
  dom.lightColorSwatches.querySelectorAll('.mini-swatch').forEach((btn) => {
    btn.title = colNames[btn.dataset.color];
    btn.classList.toggle('active', btn.dataset.color === state.lightColor);
  });
  dom.btnSnowToggle.classList.toggle('active', state.snowEnabled);
  dom.btnSnowToggle.setAttribute('aria-checked', String(state.snowEnabled));
  dom.btnRotateToggle.classList.toggle('active', state.autoRotate);
  dom.btnRotateToggle.setAttribute('aria-checked', String(state.autoRotate));
  saveLocalTree();
}

function applyLanguage() {
  document.documentElement.lang = state.lang;
  dom.langLabel.textContent = state.lang === 'ko' ? 'EN' : '한';

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (I18N[state.lang][key]) {
      el.textContent = I18N[state.lang][key];
    }
  });

  dom.wishInput.placeholder = t('wishPlaceholder');
  dom.treeTitleInput.placeholder = t('treeTitlePlaceholder');

  if (state.sharedViewMode && !state.treeTitle) {
    dom.sharedTitleDisplay.textContent = t('defaultTreeTitle');
  }

  syncStudioUI();
  syncLightingUI();
  updateHintBar();
}

function updateHintBar() {
  if (state.sharedViewMode) {
    dom.treeHintText.textContent = t('treeHintShared');
  } else if (state.manualPlacement) {
    dom.treeHintText.textContent = t('treeHintManual');
  } else {
    dom.treeHintText.textContent = t('treeHintDefault');
  }
}

function triggerLightUpCeremony(showNotice = true) {
  if (state.lightMode === 'off') {
    state.lightMode = 'twinkle';
    syncLightingUI();
  }
  state.ceremonyTime = clock.getElapsedTime();
  audio.playLightUpCeremony();
  if (showNotice) showToast(t('toastLightUp'));
}

function openWishModal() {
  dom.wishInput.value = '';
  dom.wishChars.textContent = '0';
  dom.wishModal.classList.remove('hidden');
  setTimeout(() => dom.wishInput.focus(), 40);
}

function closeWishModal() {
  dom.wishModal.classList.add('hidden');
  pendingManualSpot = null;
}

async function openShareModal() {
  dom.treeTitleInput.value = state.treeTitle;
  dom.shareModal.classList.remove('hidden');
  await refreshShareUrl();
}

async function refreshShareUrl() {
  state.treeTitle = dom.treeTitleInput.value.trim();
  const encoded = await encodeTreePayload();
  const base = `${window.location.origin}${window.location.pathname}`;
  dom.shareUrlOutput.value = `${base}#tree=${encoded}`;
}

function openWishesListModal() {
  dom.wishesList.innerHTML = '';
  const withWishes = state.ornaments.filter((o) => o.wish);
  if (withWishes.length === 0) {
    const li = document.createElement('li');
    li.className = 'wish-list-item';
    li.innerHTML = `<div class="wish-list-body">${t('noWishesYet')}</div>`;
    dom.wishesList.appendChild(li);
  } else {
    withWishes.forEach((o, i) => {
      const li = document.createElement('li');
      li.className = 'wish-list-item';
      const col = COLOURS.find((c) => c.id === o.spec.colour)?.[state.lang] || '';
      const shp = SHAPES.find((s) => s.id === o.spec.shape)?.[state.lang] || '';
      const meta = document.createElement('div');
      meta.className = 'wish-list-meta';
      meta.textContent = `#${i + 1} · ${col} ${shp}`;
      const body = document.createElement('div');
      body.className = 'wish-list-body';
      body.textContent = `“${o.wish}”`;
      li.appendChild(meta);
      li.appendChild(body);
      dom.wishesList.appendChild(li);
    });
  }
  dom.wishesModal.classList.remove('hidden');
}

function bindEvents() {
  // Primary CTA -> open wish modal
  dom.btnMakeWish.addEventListener('click', () => {
    pendingManualSpot = null;
    openWishModal();
  });

  // Wish modal actions
  dom.wishInput.addEventListener('input', () => {
    dom.wishChars.textContent = String(dom.wishInput.value.length);
  });
  dom.btnWishCancel.addEventListener('click', closeWishModal);
  dom.wishModal.addEventListener('click', (e) => {
    if (e.target === dom.wishModal) closeWishModal();
  });
  dom.btnWishConfirm.addEventListener('click', () => {
    const wish = dom.wishInput.value.trim();
    const spot = pendingManualSpot || pickAutoSpot();
    const added = addOrnamentToTree({
      spec: state.spec,
      theta: spot.theta,
      yNorm: spot.yNorm,
      rOff: spot.rOff || 0,
      wish,
      animate: true,
    });
    closeWishModal();
    if (added) {
      audio.playHangChime();
      showToast(t('toastHung'));
      if (window.innerWidth <= 860) {
        dom.studioPanel.classList.remove('drawer-open');
      }
    }
  });

  // Manual placement toggle
  dom.btnPlaceManual.addEventListener('click', () => {
    state.manualPlacement = !state.manualPlacement;
    dom.btnPlaceManual.classList.toggle('active', state.manualPlacement);
    dom.btnPlaceManual.setAttribute('aria-checked', String(state.manualPlacement));
    dom.treeCanvas.classList.toggle('placing-mode', state.manualPlacement);
    const span = dom.btnPlaceManual.querySelector('span[data-i18n]');
    if (span) {
      span.textContent = state.manualPlacement ? t('placeManualActive') : t('placeManual');
    }
    if (state.manualPlacement && window.innerWidth <= 860) {
      dom.studioPanel.classList.remove('drawer-open');
    }
    updateHintBar();
  });

  // Undo & Clear
  dom.btnUndo.addEventListener('click', () => {
    const last = state.ornaments[state.ornaments.length - 1];
    if (last) {
      removeOrnamentById(last.id);
      audio.playTick(420, 0.03);
    }
  });

  dom.btnClear.addEventListener('click', () => {
    if (state.ornaments.length === 0) return;
    if (!window.confirm(t('confirmClear'))) return;
    while (state.ornaments.length > 0) {
      const o = state.ornaments.pop();
      ornamentGroup.remove(o.mesh);
    }
    closeOrnamentInspector();
    updateOrnamentControlsUI();
    showToast(t('toastCleared'));
  });

  // Inspector actions
  dom.btnDeleteOrnament.addEventListener('click', () => {
    if (state.selectedOrnamentId) removeOrnamentById(state.selectedOrnamentId);
  });
  dom.btnCloseInspector.addEventListener('click', closeOrnamentInspector);

  // Top-bar controls
  dom.btnLightUp.addEventListener('click', () => triggerLightUpCeremony(true));

  dom.btnLightingPopover.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = dom.lightingPopover.classList.toggle('hidden');
    dom.btnLightingPopover.setAttribute('aria-expanded', String(!isHidden));
  });
  document.addEventListener('click', (e) => {
    if (!dom.lightingPopover.contains(e.target) && e.target !== dom.btnLightingPopover) {
      dom.lightingPopover.classList.add('hidden');
      dom.btnLightingPopover.setAttribute('aria-expanded', 'false');
    }
  });

  dom.btnSnowToggle.addEventListener('click', () => {
    state.snowEnabled = !state.snowEnabled;
    if (snowPoints) snowPoints.visible = state.snowEnabled;
    syncLightingUI();
  });

  dom.btnRotateToggle.addEventListener('click', () => {
    state.autoRotate = !state.autoRotate;
    syncLightingUI();
  });

  dom.btnSound.addEventListener('click', () => {
    const on = audio.toggle();
    dom.btnSound.setAttribute('aria-pressed', String(on));
    dom.iconSoundOn.classList.toggle('hidden', !on);
    dom.iconSoundOff.classList.toggle('hidden', on);
  });

  dom.btnMessages.addEventListener('click', openWishesListModal);
  dom.btnPostcard.addEventListener('click', exportPostcardPNG);
  dom.btnShare.addEventListener('click', openShareModal);

  dom.treeTitleInput.addEventListener('input', refreshShareUrl);
  dom.btnCopyUrl.addEventListener('click', async () => {
    await refreshShareUrl();
    try {
      await navigator.clipboard.writeText(dom.shareUrlOutput.value);
    } catch {
      dom.shareUrlOutput.select();
      document.execCommand('copy');
    }
    showToast(t('toastCopied'));
  });
  dom.btnShareClose.addEventListener('click', () => dom.shareModal.classList.add('hidden'));
  dom.shareModal.addEventListener('click', (e) => {
    if (e.target === dom.shareModal) dom.shareModal.classList.add('hidden');
  });

  dom.btnSharedWishes.addEventListener('click', openWishesListModal);
  dom.btnWishesClose.addEventListener('click', () => dom.wishesModal.classList.add('hidden'));
  dom.wishesModal.addEventListener('click', (e) => {
    if (e.target === dom.wishesModal) dom.wishesModal.classList.add('hidden');
  });
  dom.btnRemixTree.addEventListener('click', exitSharedViewerMode);

  // Language switcher
  dom.btnLang.addEventListener('click', () => {
    state.lang = state.lang === 'ko' ? 'en' : 'ko';
    applyLanguage();
  });

  // Mobile drawer toggle
  dom.mobileDrawerHandle.addEventListener('click', () => {
    dom.studioPanel.classList.toggle('drawer-open');
    setTimeout(resizePreview, 360);
  });

  // Window resize
  window.addEventListener('resize', () => {
    if (!renderer || !camera) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
    updateCameraFraming();
    resizePreview();
  });

  // Escape closes modals
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeWishModal();
      dom.shareModal.classList.add('hidden');
      dom.wishesModal.classList.add('hidden');
      dom.lightingPopover.classList.add('hidden');
      closeOrnamentInspector();
    }
  });
}

/* ============================================================================
 * 12. Animation Loop & Battery / Background Lifecycle
 * ========================================================================== */
const clock = new THREE.Clock();
let rafId = null;
let isTabHidden = document.hidden;

function startLoop() {
  if (rafId !== null || isTabHidden) return;
  clock.getDelta(); // reset delta after background pause
  rafId = requestAnimationFrame(animate);
}

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

document.addEventListener('visibilitychange', () => {
  isTabHidden = document.hidden;
  if (isTabHidden) {
    stopLoop();
    audio.pauseForBackground();
  } else {
    audio.resumeFromBackground();
    startLoop();
  }
});

window.addEventListener('pagehide', () => {
  isTabHidden = true;
  stopLoop();
  audio.pauseForBackground();
});

function animate() {
  if (isTabHidden) {
    rafId = null;
    return;
  }
  rafId = requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.getElapsedTime();

  // Gentle auto-orbit
  if (controls) {
    controls.autoRotate = state.autoRotate;
    controls.autoRotateSpeed = 0.75;
    controls.update();
  }

  // Update fairy lights & topper star
  updateFairyLights(elapsed);

  // Update falling snow
  if (snowPoints && state.snowEnabled) {
    const pos = snowPoints.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) + snowVelocities[i * 3] * dt + Math.sin(elapsed * 0.6 + i) * 0.003;
      let y = pos.getY(i) + snowVelocities[i * 3 + 1] * dt;
      let z = pos.getZ(i) + snowVelocities[i * 3 + 2] * dt;
      if (y < -0.2) {
        y = 13.5;
        x = (Math.random() - 0.5) * 24;
        z = (Math.random() - 0.5) * 22;
      }
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  }

  // Subtle air star glints
  for (const sp of sparkleSprites) {
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 1.9 + sp.userData.phase);
    const s = sp.userData.baseScale * (0.45 + pulse * 0.85);
    sp.scale.set(s, s, 1);
    sp.material.opacity = 0.15 + pulse * 0.75;
  }

  // Flying ornament placement animations
  for (let i = flyingAnimations.length - 1; i >= 0; i--) {
    const anim = flyingAnimations[i];
    anim.progress = Math.min(1, anim.progress + dt * 1.65);
    const ease = 1 - Math.pow(1 - anim.progress, 3);
    anim.mesh.position.lerpVectors(anim.startPos, anim.targetPos, ease);
    anim.mesh.position.y += Math.sin(anim.progress * Math.PI) * 1.15;
    anim.mesh.scale.setScalar(THREE.MathUtils.lerp(0.12, anim.targetScale, ease));
    anim.mesh.rotation.y += dt * 4.5 * (1 - ease);
    if (anim.progress >= 1) {
      anim.mesh.position.copy(anim.targetPos);
      anim.mesh.scale.setScalar(anim.targetScale);
      anim.onDone?.();
      flyingAnimations.splice(i, 1);
    }
  }

  // Sparkle burst particles
  for (let i = burstParticles.length - 1; i >= 0; i--) {
    const p = burstParticles[i];
    p.life += dt;
    p.sprite.position.addScaledVector(p.vel, dt);
    p.vel.y -= dt * 1.2;
    const alpha = Math.max(0, 1 - p.life / p.maxLife);
    p.sprite.material.opacity = alpha;
    if (p.life >= p.maxLife) {
      treeGroup.remove(p.sprite);
      p.sprite.material.dispose();
      burstParticles.splice(i, 1);
    }
  }

  // Subtle gentle sway on hung ornaments
  for (let i = 0; i < state.ornaments.length; i++) {
    const orn = state.ornaments[i];
    orn.mesh.rotation.z = Math.sin(elapsed * 1.3 + i * 1.1) * 0.04;
  }

  composer.render();

  // Render live 3D ornament preview only when actually visible (saves mobile GPU/battery)
  const previewVisible =
    !state.sharedViewMode &&
    (window.innerWidth > 860 || dom.studioPanel.classList.contains('drawer-open'));
  if (previewRenderer && previewOrnament && previewVisible) {
    if (!previewDragging) {
      previewRotY += dt * 0.45;
    }
    previewOrnament.rotation.y = previewRotY;
    previewOrnament.rotation.x = previewRotX + Math.sin(elapsed * 1.2) * 0.04;
    previewRenderer.render(previewScene, previewCamera);
  }
}

/* ============================================================================
 * 13. Bootstrap
 * ========================================================================== */
async function bootstrap() {
  const ok = initMainScene();
  if (!ok) return;

  initPreviewScene();
  buildStudioControls();
  buildLightingUI();
  setupCanvasInteractions();
  bindEvents();
  applyLanguage();

  const loadedShared = await tryLoadSharedTreeFromHash();
  if (!loadedShared) {
    loadLocalTree();
  }
  if (snowPoints) snowPoints.visible = state.snowEnabled;

  // Fade out loading veil once first frame is ready
  composer.render();
  requestAnimationFrame(() => {
    dom.loadingVeil.classList.add('fade-out');
  });

  startLoop();
}

bootstrap();
