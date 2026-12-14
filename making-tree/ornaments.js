import * as THREE from 'three';

export const SHAPES = [
  { id: 'ball', ko: '클래식 볼', en: 'Ball' },
  { id: 'finial', ko: '물방울', en: 'Finial' },
  { id: 'bell', ko: '종', en: 'Bell' },
  { id: 'star', ko: '별', en: 'Star' },
  { id: 'cane', ko: '캔디 케인', en: 'Candy cane' },
];

export const FINISHES = [
  { id: 'glossy', ko: '유광 유리', en: 'Glossy glass' },
  { id: 'chrome', ko: '다크 미러', en: 'Dark mirror' },
  { id: 'glitter', ko: '글리터', en: 'Glitter' },
  { id: 'matte', ko: '매트 벨벳', en: 'Matte velvet' },
  { id: 'frosted', ko: '서리 사틴', en: 'Frosted satin' },
  { id: 'metallic', ko: '메탈릭 펄', en: 'Metallic pearl' },
];

export const COLOURS = [
  { id: 'snow', hex: '#f3f0e8', ko: '스노우 화이트', en: 'Snow white' },
  { id: 'ribbon', hex: '#b61f24', ko: '리본 레드', en: 'Ribbon' },
  { id: 'pine', hex: '#14583c', ko: '파인 그린', en: 'Pine' },
  { id: 'cookie', hex: '#f1e3c2', ko: '슈가 쿠키', en: 'Sugar cookie' },
  { id: 'ginger', hex: '#8c5122', ko: '진저브레드', en: 'Gingerbread' },
  { id: 'midnight', hex: '#234273', ko: '미드나잇 블루', en: 'Midnight' },
];

export const PATTERNS = [
  { id: 'solid', ko: '솔리드', en: 'Solid' },
  { id: 'stripes', ko: '사선 스트라이프', en: 'Stripes' },
  { id: 'dots', ko: '폴카 도트', en: 'Polka dots' },
  { id: 'chevron', ko: '쉐브론', en: 'Chevron' },
  { id: 'checkered', ko: '깅엄 체크', en: 'Checkered' },
  { id: 'bands', ko: '클래식 밴드', en: 'Bands' },
];

const textureCache = new Map();
let cachedGlitterBump = null;
let cachedGoldMaterial = null;
const shapeGeometryCache = new Map();

/**
 * Generates a studio-like winter night PMREM environment map for crisp
 * specular highlights on glossy glass, mirror chrome, and metallic finishes.
 */
export function createWinterEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#13223b');

  // Cool moonlight dome panel
  const moonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#c8e0ff').multiplyScalar(2.6), side: THREE.DoubleSide });
  const moonPanel = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), moonMat);
  moonPanel.position.set(-6, 7, 5);
  moonPanel.lookAt(0, 0, 0);
  envScene.add(moonPanel);

  // Warm cabin / fairy-light key reflection panel
  const warmMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe0a8').multiplyScalar(3.2), side: THREE.DoubleSide });
  const warmPanel = new THREE.Mesh(new THREE.PlaneGeometry(6, 5), warmMat);
  warmPanel.position.set(7, 4, 6);
  warmPanel.lookAt(0, 0, 0);
  envScene.add(warmPanel);

  // Soft snow bounce from below
  const bounceMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#5a7599').multiplyScalar(1.4), side: THREE.DoubleSide });
  const bouncePanel = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), bounceMat);
  bouncePanel.position.set(0, -6, 0);
  bouncePanel.rotation.x = -Math.PI / 2;
  envScene.add(bouncePanel);

  // Tiny bright bokeh points for sparkling reflections
  const dotGeo = new THREE.SphereGeometry(0.35, 8, 8);
  const dotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff2cc').multiplyScalar(4.2) });
  const positions = [
    [4, 2, -6], [-5, 3, -5], [6, -1, -4], [-3, 6, 4], [2, 5, 7], [-6, 1, 6],
  ];
  for (const [x, y, z] of positions) {
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.position.set(x, y, z);
    envScene.add(dot);
  }

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

function getGlitterBumpMap() {
  if (cachedGlitterBump) return cachedGlitterBump;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(110 + Math.random() * 145);
    const r = 0.7 + Math.random() * 1.4;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, r, r);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  cachedGlitterBump = tex;
  return tex;
}

export function getPatternTexture(patternId, baseHex, patternHex) {
  const key = `${patternId}|${baseHex}|${patternHex}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = patternHex;
  ctx.strokeStyle = patternHex;

  if (patternId === 'stripes') {
    ctx.save();
    ctx.lineWidth = 34;
    for (let i = -size; i < size * 2; i += 85.33) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
    }
    ctx.restore();
  } else if (patternId === 'dots') {
    const cols = 8;
    const rows = 6;
    const dx = size / cols;
    const dy = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ox = (r % 2 === 0 ? 0.5 : 0) * dx;
        ctx.beginPath();
        ctx.arc((c * dx + ox) % size, (r + 0.5) * dy, 13, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (patternId === 'chevron') {
    ctx.lineWidth = 24;
    ctx.lineJoin = 'miter';
    const stepX = size / 6;
    for (let y = 38; y < size; y += 84) {
      ctx.beginPath();
      for (let x = -stepX; x <= size + stepX; x += stepX) {
        ctx.lineTo(x, y);
        ctx.lineTo(x + stepX * 0.5, y - 34);
      }
      ctx.stroke();
    }
  } else if (patternId === 'checkered') {
    const cells = 10;
    const cell = size / cells;
    ctx.globalAlpha = 0.85;
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        if ((r + c) % 2 === 0) {
          ctx.fillRect(c * cell, r * cell, cell, cell);
        }
      }
    }
    ctx.globalAlpha = 1;
  } else if (patternId === 'bands') {
    const bands = [
      { y: 120, h: 28 },
      { y: 215, h: 66 },
      { y: 345, h: 28 },
    ];
    for (const b of bands) {
      ctx.fillRect(0, b.y, size, b.h);
    }
    // Thin gold accent pinstripes
    ctx.fillStyle = '#e8c97a';
    ctx.fillRect(0, 206, size, 5);
    ctx.fillRect(0, 285, size, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  textureCache.set(key, tex);
  return tex;
}

function getGoldCapMaterial() {
  if (cachedGoldMaterial) return cachedGoldMaterial;
  cachedGoldMaterial = new THREE.MeshStandardMaterial({
    color: '#e6c273',
    metalness: 0.92,
    roughness: 0.2,
  });
  return cachedGoldMaterial;
}

function getShapeGeometry(shapeId) {
  if (shapeGeometryCache.has(shapeId)) return shapeGeometryCache.get(shapeId);
  let geo;

  if (shapeId === 'ball') {
    geo = new THREE.SphereGeometry(0.5, 40, 32);
  } else if (shapeId === 'finial') {
    const pts = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 bottom tip -> 1 top neck
      const y = (t - 0.5) * 1.38;
      let r;
      if (t < 0.25) {
        r = Math.pow(t / 0.25, 1.45) * 0.28;
      } else if (t < 0.65) {
        const u = (t - 0.25) / 0.4;
        r = 0.28 + Math.sin(u * Math.PI) * 0.14;
      } else {
        const u = (t - 0.65) / 0.35;
        r = 0.28 * Math.cos(u * Math.PI * 0.46) + 0.03;
      }
      pts.push(new THREE.Vector2(Math.max(0.004, r), y));
    }
    geo = new THREE.LatheGeometry(pts, 36);
  } else if (shapeId === 'bell') {
    const pts = [
      new THREE.Vector2(0.01, -0.46),
      new THREE.Vector2(0.47, -0.46),
      new THREE.Vector2(0.49, -0.41),
      new THREE.Vector2(0.39, -0.28),
      new THREE.Vector2(0.31, -0.04),
      new THREE.Vector2(0.28, 0.22),
      new THREE.Vector2(0.21, 0.39),
      new THREE.Vector2(0.1, 0.46),
      new THREE.Vector2(0.01, 0.48),
    ];
    geo = new THREE.LatheGeometry(pts, 36);
  } else if (shapeId === 'star') {
    const starShape = new THREE.Shape();
    const spikes = 5;
    const outerR = 0.52;
    const innerR = 0.23;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / spikes - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = -Math.sin(a) * r;
      if (i === 0) starShape.moveTo(x, y);
      else starShape.lineTo(x, y);
    }
    starShape.closePath();
    geo = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.055,
      bevelSegments: 4,
    });
    geo.center();
    // Normalize UVs for pattern mapping
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * 0.9 + 0.5, pos.getY(i) * 0.9 + 0.5);
    }
  } else if (shapeId === 'cane') {
    const curvePts = [
      new THREE.Vector3(-0.08, -0.58, 0),
      new THREE.Vector3(-0.08, 0.18, 0),
      new THREE.Vector3(-0.06, 0.42, 0),
      new THREE.Vector3(0.08, 0.54, 0),
      new THREE.Vector3(0.24, 0.47, 0),
      new THREE.Vector3(0.26, 0.26, 0),
    ];
    const curve = new THREE.CatmullRomCurve3(curvePts);
    geo = new THREE.TubeGeometry(curve, 36, 0.095, 16, false);
    geo.center();
  }

  shapeGeometryCache.set(shapeId, geo);
  return geo;
}

export function createOrnamentMaterial(spec) {
  const baseCol = COLOURS.find((c) => c.id === spec.colour) || COLOURS[1];
  const patCol = COLOURS.find((c) => c.id === spec.patternColour) || COLOURS[3];
  const map = getPatternTexture(spec.pattern, baseCol.hex, patCol.hex);

  const mat = new THREE.MeshPhysicalMaterial({
    map,
    color: '#ffffff',
    roughness: 0.14,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.35,
  });

  switch (spec.finish) {
    case 'glossy':
      mat.roughness = 0.08;
      mat.metalness = 0.08;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.05;
      mat.reflectivity = 1.0;
      mat.envMapIntensity = 1.65;
      break;
    case 'chrome':
      mat.color = new THREE.Color('#8f95a6');
      mat.roughness = 0.06;
      mat.metalness = 0.94;
      mat.clearcoat = 0.9;
      mat.clearcoatRoughness = 0.04;
      mat.envMapIntensity = 2.0;
      break;
    case 'glitter':
      mat.roughness = 0.3;
      mat.metalness = 0.58;
      mat.clearcoat = 0.6;
      mat.clearcoatRoughness = 0.25;
      mat.bumpMap = getGlitterBumpMap();
      mat.bumpScale = 0.025;
      mat.envMapIntensity = 1.9;
      mat.emissive = new THREE.Color(baseCol.hex);
      mat.emissiveIntensity = 0.12;
      break;
    case 'matte':
      mat.roughness = 0.86;
      mat.metalness = 0.02;
      mat.clearcoat = 0.0;
      mat.sheen = 0.65;
      mat.sheenRoughness = 0.7;
      mat.sheenColor = new THREE.Color('#fff4e6');
      mat.envMapIntensity = 0.55;
      break;
    case 'frosted':
      mat.roughness = 0.34;
      mat.metalness = 0.06;
      mat.clearcoat = 0.25;
      mat.clearcoatRoughness = 0.4;
      mat.transmission = 0.16;
      mat.thickness = 0.6;
      mat.envMapIntensity = 1.25;
      break;
    case 'metallic':
      mat.roughness = 0.2;
      mat.metalness = 0.76;
      mat.clearcoat = 0.5;
      mat.clearcoatRoughness = 0.16;
      mat.envMapIntensity = 1.7;
      break;
  }

  return mat;
}

/**
 * Builds a complete 3D ornament Group (body + gold cap + wire ring).
 */
export function createOrnamentMesh(spec) {
  const group = new THREE.Group();
  const geo = getShapeGeometry(spec.shape);
  const mat = createOrnamentMaterial(spec);

  const body = new THREE.Mesh(geo, mat);
  body.castShadow = false;
  body.receiveShadow = false;
  group.add(body);

  // Add metallic crown cap & hanging ring (except candy cane which hangs by its hook)
  if (spec.shape !== 'cane') {
    const goldMat = getGoldCapMaterial();
    let capY = 0.5;
    if (spec.shape === 'finial') capY = 0.68;
    else if (spec.shape === 'bell') capY = 0.47;
    else if (spec.shape === 'star') capY = 0.52;

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, 0.12, 16), goldMat);
    cap.position.y = capY;
    group.add(cap);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 10, 20), goldMat);
    ring.position.y = capY + 0.09;
    group.add(ring);

    if (spec.shape === 'bell') {
      const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), goldMat);
      clapper.position.y = -0.47;
      group.add(clapper);
    }
  }

  return group;
}

/**
 * Draws crisp 2D thumbnail icons for SHAPE, FINISH, and PATTERN option tiles
 * so the tiles dynamically reflect the selected Colour & Pattern Colour.
 */
export function drawThumbnailIcon(canvas, kind, itemId, state) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const baseHex = (COLOURS.find((c) => c.id === state.colour) || COLOURS[1]).hex;
  const patHex = (COLOURS.find((c) => c.id === state.patternColour) || COLOURS[3]).hex;

  const drawGoldCap = (cx, cy) => {
    ctx.fillStyle = '#d9b566';
    ctx.fillRect(cx - 5, cy - 5, 10, 7);
    ctx.strokeStyle = '#efd28a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy - 7, 3.5, 0, Math.PI * 2);
    ctx.stroke();
  };

  if (kind === 'shape') {
    ctx.save();
    const grad = ctx.createRadialGradient(w * 0.38, h * 0.42, 2, w * 0.5, h * 0.56, w * 0.45);
    grad.addColorStop(0, lightenHex(baseHex, 36));
    grad.addColorStop(0.55, baseHex);
    grad.addColorStop(1, darkenHex(baseHex, 48));
    ctx.fillStyle = grad;

    if (itemId === 'ball') {
      drawGoldCap(w / 2, 18);
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.57, 20, 0, Math.PI * 2);
      ctx.fill();
      drawGlossDot(ctx, w / 2 - 7, h * 0.57 - 7, 5);
    } else if (itemId === 'finial') {
      drawGoldCap(w / 2, 14);
      ctx.beginPath();
      ctx.moveTo(w / 2, 16);
      ctx.bezierCurveTo(w / 2 + 16, 26, w / 2 + 14, 52, w / 2, 68);
      ctx.bezierCurveTo(w / 2 - 14, 52, w / 2 - 16, 26, w / 2, 16);
      ctx.fill();
      drawGlossDot(ctx, w / 2 - 4, 34, 3.5);
    } else if (itemId === 'bell') {
      drawGoldCap(w / 2, 17);
      ctx.beginPath();
      ctx.moveTo(w / 2 - 9, 20);
      ctx.quadraticCurveTo(w / 2, 16, w / 2 + 9, 20);
      ctx.quadraticCurveTo(w / 2 + 14, 42, w / 2 + 21, 56);
      ctx.lineTo(w / 2 - 21, 56);
      ctx.quadraticCurveTo(w / 2 - 14, 42, w / 2 - 9, 20);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e6c273';
      ctx.beginPath();
      ctx.arc(w / 2, 59, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (itemId === 'star') {
      drawGoldCap(w / 2, 15);
      ctx.beginPath();
      const cx = w / 2;
      const cy = 43;
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 22 : 9.5;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    } else if (itemId === 'cane') {
      ctx.strokeStyle = baseHex;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w / 2 - 4, 64);
      ctx.lineTo(w / 2 - 4, 28);
      ctx.arc(w / 2 + 6, 28, 10, Math.PI, 0, false);
      ctx.lineTo(w / 2 + 16, 34);
      ctx.stroke();

      ctx.strokeStyle = patHex;
      ctx.lineWidth = 4;
      ctx.setLineDash([5, 7]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
    return;
  }

  // For FINISH and PATTERN, render a miniature bauble showing that finish/pattern
  const cx = w / 2;
  const cy = h * 0.57;
  const r = 19;
  drawGoldCap(cx, 19);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  const usePattern = kind === 'pattern' ? itemId : state.pattern;
  const useFinish = kind === 'finish' ? itemId : state.finish;

  // Base fill
  let fillBase = baseHex;
  if (useFinish === 'chrome') fillBase = darkenHex(baseHex, 65);
  ctx.fillStyle = fillBase;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Pattern overlay
  ctx.fillStyle = patHex;
  ctx.strokeStyle = patHex;
  if (usePattern === 'stripes') {
    ctx.lineWidth = 4.5;
    for (let i = -30; i < 40; i += 11) {
      ctx.beginPath();
      ctx.moveTo(cx - r + i, cy + r);
      ctx.lineTo(cx - r + i + 26, cy - r);
      ctx.stroke();
    }
  } else if (usePattern === 'dots') {
    for (let dy = -12; dy <= 12; dy += 8) {
      for (let dx = -12; dx <= 12; dx += 8) {
        ctx.beginPath();
        ctx.arc(cx + dx + (dy % 16 === 0 ? 0 : 4), cy + dy, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (usePattern === 'chevron') {
    ctx.lineWidth = 2.6;
    for (let y = cy - 12; y <= cy + 14; y += 9) {
      ctx.beginPath();
      for (let x = cx - 22; x <= cx + 22; x += 10) {
        ctx.lineTo(x, y);
        ctx.lineTo(x + 5, y - 4);
      }
      ctx.stroke();
    }
  } else if (usePattern === 'checkered') {
    const s = 6;
    for (let y = -3; y <= 3; y++) {
      for (let x = -3; x <= 3; x++) {
        if ((x + y) % 2 === 0) ctx.fillRect(cx + x * s, cy + y * s, s, s);
      }
    }
  } else if (usePattern === 'bands') {
    ctx.fillRect(cx - r, cy - 4, r * 2, 8);
    ctx.fillRect(cx - r, cy - 12, r * 2, 3);
    ctx.fillRect(cx - r, cy + 9, r * 2, 3);
  }

  // Finish shading
  const shade = ctx.createRadialGradient(cx - 6, cy - 7, 2, cx, cy, r * 1.1);
  if (useFinish === 'matte') {
    shade.addColorStop(0, 'rgba(255,255,255,0.12)');
    shade.addColorStop(1, 'rgba(0,0,0,0.48)');
  } else if (useFinish === 'frosted') {
    shade.addColorStop(0, 'rgba(255,255,255,0.42)');
    shade.addColorStop(0.6, 'rgba(220,235,255,0.16)');
    shade.addColorStop(1, 'rgba(10,20,38,0.45)');
  } else if (useFinish === 'chrome') {
    shade.addColorStop(0, 'rgba(255,255,255,0.55)');
    shade.addColorStop(0.35, 'rgba(0,0,0,0.2)');
    shade.addColorStop(1, 'rgba(0,0,0,0.78)');
  } else if (useFinish === 'metallic') {
    shade.addColorStop(0, 'rgba(255,248,220,0.62)');
    shade.addColorStop(0.5, 'rgba(255,220,160,0.08)');
    shade.addColorStop(1, 'rgba(0,0,0,0.56)');
  } else {
    shade.addColorStop(0, 'rgba(255,255,255,0.34)');
    shade.addColorStop(1, 'rgba(0,0,0,0.52)');
  }
  ctx.fillStyle = shade;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  if (useFinish === 'glitter') {
    for (let i = 0; i < 42; i++) {
      const gx = cx + (Math.sin(i * 12.9898) * 0.5) * r * 1.8;
      const gy = cy + (Math.cos(i * 78.233) * 0.5) * r * 1.8;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,244,200,0.95)' : 'rgba(255,255,255,0.75)';
      ctx.fillRect(gx, gy, 1.8, 1.8);
    }
  }

  if (useFinish === 'glossy' || useFinish === 'chrome') {
    drawGlossDot(ctx, cx - 6, cy - 7, 4.5);
  }

  ctx.restore();
}

function drawGlossDot(ctx, x, y, r) {
  const g = ctx.createRadialGradient(x, y, 0.5, x, y, r);
  g.addColorStop(0, 'rgba(255,255,255,0.92)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function lightenHex(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, (n >> 16) + amt);
  const g = Math.min(255, ((n >> 8) & 255) + amt);
  const b = Math.min(255, (n & 255) + amt);
  return `rgb(${r},${g},${b})`;
}

function darkenHex(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, (n >> 16) - amt);
  const g = Math.max(0, ((n >> 8) & 255) - amt);
  const b = Math.max(0, (n & 255) - amt);
  return `rgb(${r},${g},${b})`;
}
