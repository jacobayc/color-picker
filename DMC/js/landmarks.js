import * as THREE from 'three';
import { getElev } from './geo-utils.js';

const SANGAM_ANGLE = -0.66; // ~38° Sangam urban grid alignment

function placeGroup(x, z, rotY = SANGAM_ANGLE) {
  const g = new THREE.Group();
  const groundY = getElev(x, z);
  g.position.set(x, groundY, z);
  g.rotation.y = rotY;
  return { g, groundY };
}

function addBox(parent, w, h, d, x, y, z, mat, cast = true, receive = true) {
  const geom = new THREE.BoxGeometry(w, h, d);
  if (mat && mat.map && mat.emissiveMap) {
    const uv = geom.attributes.uv;
    // BoxGeometry face order: +X(d,h), -X(d,h), +Y(w,d), -Y(w,d), +Z(w,h), -Z(w,h)
    const scales = [
      [d / 16, h / 14],
      [d / 16, h / 14],
      [w / 16, d / 16],
      [w / 16, d / 16],
      [w / 16, h / 14],
      [w / 16, h / 14]
    ];
    for (let f = 0; f < 6; f++) {
      const [su, sv] = scales[f];
      for (let v = 0; v < 4; v++) {
        const idx = f * 4 + v;
        uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
      }
    }
    uv.needsUpdate = true;
  }
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

function makeMediaFacadeTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 256, 128);
  grad.addColorStop(0, '#0ea5e9');
  grad.addColorStop(0.45, '#2563eb');
  grad.addColorStop(0.75, '#7c3aed');
  grad.addColorStop(1, '#ec4899');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i < 16; i++) {
    const bh = 24 + ((i * 19) % 68);
    ctx.fillRect(10 + i * 15, 110 - bh, 9, bh);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MBC · DMC', 128, 56);
  ctx.font = '600 13px monospace';
  ctx.fillStyle = '#bae6fd';
  ctx.fillText('DIGITAL MEDIA CITY', 128, 80);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeLandmarkSignTexture(title, subtitle, bgHex, fgHex = '#ffffff', accentHex = '#38bdf8') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 14, 128);
  ctx.fillRect(498, 0, 14, 128);
  ctx.fillStyle = fgHex;
  ctx.font = '900 62px "Pretendard", "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, subtitle ? 50 : 66);
  if (subtitle) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 22px "Pretendard", "Noto Sans KR", sans-serif';
    ctx.fillText(subtitle, 256, 98);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addBuildingSign(parent, w, h, x, y, z, rotY, title, subtitle, bgHex, accentHex, emissiveList) {
  const tex = makeLandmarkSignTexture(title, subtitle, bgHex, '#ffffff', accentHex);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.15,
  });
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.55), mat);
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  parent.add(m);
  if (emissiveList) emissiveList.push(mat);
  return m;
}

// Share existing GPU textures without cloning/re-uploading!
function makeSharedFacadeMat(tset, tint = 0xffffff, emissiveHex = 0xfff1d6) {
  return new THREE.MeshStandardMaterial({
    color: tint,
    map: tset.map,
    roughnessMap: tset.roughnessMap,
    bumpMap: tset.bumpMap || null,
    bumpScale: tset.bumpMap ? 0.06 : 0,
    emissive: new THREE.Color(emissiveHex),
    emissiveMap: tset.emissiveMap,
    emissiveIntensity: 0.0,
    metalness: tset.metalness,
    roughness: 1.0,
    envMapIntensity: tset.envBoost || 1.25
  });
}

function cloneFacadeMat(tset, _rx, _ry, tint = 0xffffff, emissiveHex = 0xfff1d6) {
  return makeSharedFacadeMat(tset, tint, emissiveHex);
}

export function buildSignatureLandmarks(textures) {
  const root = new THREE.Group();
  root.name = 'SignatureLandmarks';

  const emissiveMaterials = [];
  const signMaterials = [];
  const beaconMaterials = [];
  const mediaScreens = [];

  const frameSilver = new THREE.MeshStandardMaterial({
    color: 0xdbe4ee,
    roughness: 0.32,
    metalness: 0.72
  });
  const frameDark = new THREE.MeshStandardMaterial({
    color: 0x26303d,
    roughness: 0.42,
    metalness: 0.58
  });
  const concreteLight = new THREE.MeshStandardMaterial({
    color: 0xcbd2db,
    roughness: 0.85,
    metalness: 0.05
  });
  const concreteDark = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.84,
    metalness: 0.08
  });
  const warmStone = new THREE.MeshStandardMaterial({
    color: 0xd6bfa6,
    roughness: 0.84,
    metalness: 0.04
  });
  const terracottaMat = new THREE.MeshStandardMaterial({
    color: 0xb55d47,
    roughness: 0.8,
    metalness: 0.05
  });
  const lobbyGlass = new THREE.MeshPhysicalMaterial({
    color: 0x2a5275,
    roughness: 0.1,
    metalness: 0.25,
    clearcoat: 1.0,
    envMapIntensity: 1.5
  });

  // =========================================================================
  // 1. TRUTEC 빌딩 (-192.0, -11.5, h=54m)
  // Diagonal diamond curtain-wall exoskeleton + chamfered corners + piloti colonnade + rooftop louver crown
  // =========================================================================
  {
    const { g } = placeGroup(-192.0, -11.5, SANGAM_ANGLE);
    const glassMat = cloneFacadeMat(textures.facades[0], 3, 4, 0xdff2ff);
    emissiveMaterials.push(glassMat);

    addBox(g, 42, 4, 38, 0, -2, 0, concreteDark);
    addBox(g, 33, 6.2, 29, 0, 3.1, 0, lobbyGlass);
    for (let ix = -2; ix <= 2; ix++) {
      for (const sz of [-17, 17]) {
        addBox(g, 1.3, 6.5, 1.3, ix * 9.2, 3.25, sz, frameSilver);
      }
    }
    for (const sx of [-19, 19]) {
      addBox(g, 1.3, 6.5, 1.3, sx, 3.25, -6, frameSilver);
      addBox(g, 1.3, 6.5, 1.3, sx, 3.25, 6, frameSilver);
    }

    addBox(g, 38, 46, 34, 0, 29, 0, glassMat);
    for (const sx of [-18.8, 18.8]) {
      for (const sz of [-16.8, 16.8]) {
        const col = addBox(g, 2.8, 46.5, 2.8, sx, 29, sz, frameDark);
        col.rotation.y = Math.PI / 4;
      }
    }

    const diagLen = 30;
    for (const sz of [-17.25, 17.25]) {
      for (let tier = 0; tier < 3; tier++) {
        const cy = 14 + tier * 14.5;
        for (const sx of [-9.5, 9.5]) {
          const b1 = addBox(g, diagLen * 0.72, 0.55, 0.55, sx, cy, sz, frameSilver, false, false);
          b1.rotation.z = 0.62;
          const b2 = addBox(g, diagLen * 0.72, 0.55, 0.55, sx, cy, sz, frameSilver, false, false);
          b2.rotation.z = -0.62;
        }
      }
    }

    addBox(g, 39.5, 0.9, 35.5, 0, 52.4, 0, frameSilver);
    for (let ly = 53.6; ly <= 56.8; ly += 1.1) {
      addBox(g, 38.6, 0.35, 34.6, 0, ly, 0, frameSilver, false, false);
    }
    addBox(g, 16, 4.5, 14, 0, 54.5, 0, concreteDark);
    addBuildingSign(g, 18, 4.2, 0, 55.2, -17.6, Math.PI, 'TRUTEC', 'SANGAM DMC', '#0f172a', '#38bdf8', signMaterials);
    addBuildingSign(g, 18, 4.2, 0, 55.2, 17.6, 0, 'TRUTEC', 'SANGAM DMC', '#0f172a', '#38bdf8', signMaterials);

    root.add(g);
  }

  // =========================================================================
  // 2. MBC 상암 신사옥 복합단지 (66.2, -2.2)
  // Twin towers (72m Management, 52m Broadcast) + Skybridge + Podium + LED Media Facade + Plaza Sculpture
  // =========================================================================
  {
    const { g } = placeGroup(66.2, -2.2, SANGAM_ANGLE);
    const towerMatA = cloneFacadeMat(textures.facades[1], 3.5, 5.2, 0xdce8f5);
    const towerMatB = cloneFacadeMat(textures.facades[0], 3.0, 4.0, 0xd4e6f5);
    const podMat = cloneFacadeMat(textures.facades[6], 5, 1.4, 0xd8e0e8);
    emissiveMaterials.push(towerMatA, towerMatB, podMat);

    // Sangam Culture Plaza stone deck (kept cleanly inside block bounds, away from Seongam-ro)
    addBox(g, 102, 3.6, 74, 0, -1.65, 2, concreteLight, false, true);

    // Shared 14.8m media podium
    addBox(g, 88, 14.8, 52, 0, 7.4, 0, podMat);

    // Management Center Tower (72m, East/North-East side)
    addBox(g, 38, 58, 34, 22, 43.5, -8, towerMatA);
    addBox(g, 39.5, 2.2, 35.5, 22, 73.2, -8, frameSilver);
    addBuildingSign(g, 20, 5.2, 22, 68.5, -25.4, Math.PI, 'MBC', '상암 신사옥', '#0c2340', '#38bdf8', signMaterials);
    addBuildingSign(g, 20, 5.2, 22, 68.5, 9.4, 0, 'MBC', '상암 신사옥', '#0c2340', '#38bdf8', signMaterials);

    // Broadcast Center Tower (52m, West side)
    addBox(g, 36, 38, 34, -24, 33.5, 6, towerMatB);
    addBox(g, 37.5, 2.0, 35.5, -24, 53.2, 6, frameSilver);

    // Iconic upper glass skybridge connecting twin towers
    addBox(g, 22, 7.5, 12, -1, 41, -1, lobbyGlass);
    addBox(g, 22.5, 1.0, 12.6, -1, 45.2, -1, frameSilver);
    addBox(g, 22.5, 1.0, 12.6, -1, 36.8, -1, frameSilver);

    // Large LED Media Facades facing both 성암로 (-Z) and Sangam Culture Plaza (+Z)
    const mediaTex = makeMediaFacadeTexture();
    const mediaMat = new THREE.MeshStandardMaterial({
      map: mediaTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: mediaTex,
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.15
    });
    const screen = addBox(g, 28, 12, 0.8, 22, 24, 26.5, mediaMat, false, false);
    const screenNE = addBox(g, 28, 12, 0.8, 22, 24, -26.5, mediaMat, false, false);
    mediaScreens.push({ mat: mediaMat, tex: mediaTex, mesh: screen }, { mat: mediaMat, tex: mediaTex, mesh: screenNE });

    // Sangam Culture Plaza iconic red/silver sculpture in front of MBC
    const redSculptMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.28,
      metalness: 0.45
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.65, 12, 28), redSculptMat);
    ring.position.set(-4, 5.2, 33);
    ring.rotation.y = 0.4;
    ring.castShadow = true;
    g.add(ring);
    addBox(g, 4.5, 1.2, 4.5, -4, 0.6, 33, concreteDark);

    root.add(g);
  }

  // =========================================================================
  // 3. SBS 프리즘타워 (235.8, 136.9, h=81m)
  // Diagonal silver-white prism truss exoskeleton + triangular glass facets + angled illuminated crown
  // =========================================================================
  {
    const { g } = placeGroup(235.8, 136.9, SANGAM_ANGLE);
    const sbsGlass = cloneFacadeMat(textures.facades[0], 3, 6, 0xcce8ff);
    emissiveMaterials.push(sbsGlass);

    addBox(g, 48, 4, 44, 0, -2, 0, concreteDark);
    // Podium
    addBox(g, 44, 10, 40, 0, 5, 0, lobbyGlass);
    // Main 81m prism core
    addBox(g, 38, 70, 34, 0, 45, 0, sbsGlass);

    // Silver-white diagonal prism exoskeleton wrapping front, back & sides
    for (let k = 0; k < 5; k++) {
      const y = 17 + k * 14;
      for (const sz of [-17.3, 17.3]) {
        const d1 = addBox(g, 43, 0.85, 0.85, 0, y, sz, frameSilver, false, false);
        d1.rotation.z = 0.56;
        const d2 = addBox(g, 43, 0.85, 0.85, 0, y, sz, frameSilver, false, false);
        d2.rotation.z = -0.56;
      }
      for (const sx of [-19.3, 19.3]) {
        const s1 = addBox(g, 0.85, 0.85, 39, sx, y, 0, frameSilver, false, false);
        s1.rotation.x = 0.56;
        const s2 = addBox(g, 0.85, 0.85, 39, sx, y, 0, frameSilver, false, false);
        s2.rotation.x = -0.56;
      }
    }

    // Angled top prism crown with glowing accent strip
    const crownGlow = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.4,
      roughness: 0.2,
      metalness: 0.3
    });
    emissiveMaterials.push(crownGlow);
    const crown = addBox(g, 39, 4.5, 35, 0, 81.5, 0, frameSilver);
    crown.rotation.z = 0.08;
    const strip = addBox(g, 39.6, 1.1, 35.6, 0, 82.8, 0, crownGlow, false, false);
    strip.rotation.z = 0.08;
    addBuildingSign(g, 22, 5.4, 0, 75.5, -17.8, Math.PI, 'SBS', 'PRISM TOWER', '#082f49', '#38bdf8', signMaterials);
    addBuildingSign(g, 22, 5.4, 0, 75.5, 17.8, 0, 'SBS', 'PRISM TOWER', '#082f49', '#38bdf8', signMaterials);
    addBuildingSign(g, 18, 4.2, -19.8, 12.2, 0, -Math.PI / 2, 'SBS 프리즘타워', 'SANGAM DMC', '#082f49', '#38bdf8', signMaterials);

    root.add(g);
  }

  // =========================================================================
  // 4. YTN 뉴스퀘어 (164.7, 209.9, h=82m)
  // Dense vertical aluminum fins + protruding newsroom glass podium + rooftop broadcast lattice mast & blinking beacon
  // =========================================================================
  {
    const { g } = placeGroup(164.7, 209.9, SANGAM_ANGLE);
    const ytnGlass = cloneFacadeMat(textures.facades[1], 3, 6, 0xd8e4f0);
    emissiveMaterials.push(ytnGlass);

    addBox(g, 48, 4, 46, 0, -2, 0, concreteDark);
    addBox(g, 46, 12, 42, 0, 6, 4, lobbyGlass);
    addBox(g, 47, 1.0, 43, 0, 12.2, 4, frameSilver);

    addBox(g, 34, 70, 32, 0, 47, -2, ytnGlass);
    for (let fx = -15; fx <= 15; fx += 3.0) {
      addBox(g, 0.45, 71, 0.9, fx, 47, 14.3, frameSilver, false, false);
      addBox(g, 0.45, 71, 0.9, fx, 47, -18.3, frameSilver, false, false);
    }
    addBuildingSign(g, 20, 5.0, 0, 77.5, -18.6, Math.PI, 'YTN', 'NEWSQUARE', '#1e3a8a', '#ef4444', signMaterials);
    addBuildingSign(g, 20, 5.0, 0, 77.5, 14.6, 0, 'YTN', 'NEWSQUARE', '#1e3a8a', '#ef4444', signMaterials);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 2.2, 24, 6), frameSilver);
    mast.position.set(0, 94, -2);
    mast.castShadow = true;
    g.add(mast);
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 0.8, 1.4, 12), concreteLight);
    dish.position.set(2.5, 88, 0);
    dish.rotation.z = -0.6;
    g.add(dish);

    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff2a2a,
      emissive: new THREE.Color(0xff1e1e),
      emissiveIntensity: 2.2,
      roughness: 0.2
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 10), beaconMat);
    beacon.position.set(0, 106.5, -2);
    g.add(beacon);
    beaconMaterials.push(beaconMat);

    root.add(g);
  }

  // =========================================================================
  // 5. CJ ENM 센터 (116.5, 279.1, h=84m)
  // Asymmetric stacked offset block volumes + glowing cyan/magenta corner strips + open studio glass lobby
  // =========================================================================
  {
    const { g } = placeGroup(116.5, 279.1, SANGAM_ANGLE);
    const cjGlass = cloneFacadeMat(textures.facades[6], 3.2, 6, 0xd8e6f2);
    emissiveMaterials.push(cjGlass);

    addBox(g, 56, 4, 52, 0, -2, 0, concreteDark);
    addBox(g, 50, 10, 46, 0, 5, 0, lobbyGlass);
    addBox(g, 44, 26, 38, -2, 23, 2, cjGlass);
    addBox(g, 38, 26, 34, 4, 49, -3, cjGlass);
    addBox(g, 32, 22, 30, -3, 73, 1, cjGlass);

    const cyanStrip = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 0.85,
      roughness: 0.2
    });
    const magStrip = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: new THREE.Color(0xec4899),
      emissiveIntensity: 0.85,
      roughness: 0.2
    });
    emissiveMaterials.push(cyanStrip, magStrip);

    addBox(g, 1.1, 74, 1.1, 20.5, 47, 20.5, cyanStrip, false, false);
    addBox(g, 1.1, 74, 1.1, -23.5, 47, 20.5, magStrip, false, false);
    addBox(g, 34, 1.2, 32, -3, 84.4, 1, frameSilver);
    addBuildingSign(g, 20, 4.8, -3, 79.5, -14.5, Math.PI, 'CJ ENM', 'CENTER', '#18181b', '#f43f5e', signMaterials);
    addBuildingSign(g, 20, 4.8, -3, 79.5, 16.5, 0, 'CJ ENM', 'CENTER', '#18181b', '#f43f5e', signMaterials);

    root.add(g);
  }

  // =========================================================================
  // 6. 누리꿈스퀘어 (-4.9, 203.4, h=59.2m)
  // Twin towers + central circular glass canopy dome atrium & deck plaza
  // =========================================================================
  {
    const { g } = placeGroup(-4.9, 203.4, SANGAM_ANGLE);
    const nuriMat = cloneFacadeMat(textures.facades[2], 3, 4.5, 0xe2eaf2);
    emissiveMaterials.push(nuriMat);

    addBox(g, 74, 4, 52, 0, -2, 0, concreteLight);
    addBox(g, 24, 59, 30, -21, 29.5, -4, nuriMat);
    addBox(g, 24, 52, 30, 21, 26, -4, nuriMat);
    addBox(g, 25, 1.4, 31, -21, 59.5, -4, frameSilver);
    addBox(g, 25, 1.4, 31, 21, 52.5, -4, frameSilver);
    addBuildingSign(g, 18, 4.2, -21, 55.5, 11.6, 0, '누리꿈스퀘어', 'NURITKUM SQUARE', '#1e293b', '#38bdf8', signMaterials);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(13.5, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
      lobbyGlass
    );
    dome.position.set(0, 6.5, 8);
    dome.castShadow = true;
    g.add(dome);

    const canopyRing = new THREE.Mesh(new THREE.TorusGeometry(13.6, 0.55, 10, 28), frameSilver);
    canopyRing.rotation.x = Math.PI / 2;
    canopyRing.position.set(0, 6.8, 8);
    g.add(canopyRing);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addBox(g, 0.8, 7, 0.8, Math.cos(a) * 12.8, 3.5, 8 + Math.sin(a) * 12.8, frameSilver);
    }

    root.add(g);
  }

  // =========================================================================
  // 7. 한샘 상암사옥 (753.3, 542.0, h=100m) + DMC역 복합선상역사 (798, 438) + 수색역 (#984)
  // =========================================================================
  {
    const { g } = placeGroup(753.3, 542.0, SANGAM_ANGLE);
    const hsGlass = cloneFacadeMat(textures.facades[1], 3.5, 7.2, 0xd4e2f0);
    emissiveMaterials.push(hsGlass);

    addBox(g, 52, 4, 48, 0, -2, 0, concreteDark);
    addBox(g, 48, 12, 44, 0, 6, 0, lobbyGlass);
    addBox(g, 20, 88, 38, -11.5, 56, 0, hsGlass);
    addBox(g, 20, 88, 38, 11.5, 56, 0, hsGlass);
    addBox(g, 4, 84, 30, 0, 54, 0, lobbyGlass);
    addBox(g, 44, 2.2, 39, 0, 100.8, 0, frameSilver);
    addBuildingSign(g, 22, 5.0, 0, 96.0, -19.6, Math.PI, 'HANSSEM', '상암 사옥', '#0f172a', '#ef4444', signMaterials);

    const hsBeacon = new THREE.MeshStandardMaterial({
      color: 0xff2a2a,
      emissive: new THREE.Color(0xff1e1e),
      emissiveIntensity: 2.0
    });
    const sp = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 8), hsBeacon);
    sp.position.set(0, 104, 0);
    g.add(sp);
    beaconMaterials.push(hsBeacon);

    root.add(g);
  }
  {
    // 7B. DMC Station Elevated Arch Steel-Truss Concourse (positioned cleanly over railway tracks, beside Seongam-ro!)
    const { g } = placeGroup(798.0, 438.0, -0.68);
    const stGlass = cloneFacadeMat(textures.facades[7], 4, 1.5, 0xdde6ef);
    emissiveMaterials.push(stGlass);

    addBox(g, 76, 8.5, 24, 0, 11.5, 0, stGlass);
    for (const sx of [-32, -16, 16, 32]) {
      addBox(g, 2.4, 11, 18, sx, 3.5, 0, concreteDark);
    }
    const archGeom = new THREE.CylinderGeometry(13, 13, 78, 16, 1, false, 0, Math.PI);
    archGeom.rotateZ(Math.PI / 2);
    const archRoof = new THREE.Mesh(archGeom, frameSilver);
    archRoof.scale.set(1, 0.42, 1);
    archRoof.position.set(0, 15.6, 0);
    archRoof.castShadow = true;
    archRoof.receiveShadow = true;
    g.add(archRoof);

    addBuildingSign(g, 34, 4.6, 0, 14.5, 12.5, 0, '디지털미디어시티역', '6호선 · 경의중앙선 · 공항철도', '#0c4a6e', '#38bdf8', signMaterials);
    addBuildingSign(g, 34, 4.6, 0, 14.5, -12.5, Math.PI, '디지털미디어시티역', 'DIGITAL MEDIA CITY', '#0c4a6e', '#38bdf8', signMaterials);

    root.add(g);
  }
  {
    // 7C. Susaek Station (#984, 485, 5, h=14m)
    const { g } = placeGroup(485.0, 5.0, -0.68);
    const stMat = cloneFacadeMat(textures.facades[7], 3, 1.2, 0xd8dfe8);
    emissiveMaterials.push(stMat);
    addBox(g, 58, 7.5, 18, 0, 9.5, 0, stMat);
    for (const sx of [-24, 0, 24]) {
      addBox(g, 2.2, 9.5, 14, sx, 3.0, 0, concreteDark);
    }
    addBox(g, 60, 1.2, 20, 0, 13.8, 0, frameSilver);
    root.add(g);
  }

  // =========================================================================
  // 8. 서울일본인학교 (-518.5, -283.2) & 구룡근린공원 (-585.8, -242.7)
  // =========================================================================
  {
    const { g } = placeGroup(-518.5, -283.2, SANGAM_ANGLE);
    const schoolMat = cloneFacadeMat(textures.facades[3], 4, 1.6, 0xf2e4d5);
    emissiveMaterials.push(schoolMat);

    addBox(g, 76, 3.5, 64, 0, -1.6, 0, concreteLight, false, true);
    addBox(g, 62, 16.5, 18, 0, 8.25, -18, schoolMat);
    addBox(g, 18, 15.5, 42, -22, 7.75, 4, schoolMat);

    for (const y of [4.8, 9.2, 13.6]) {
      addBox(g, 63, 0.5, 19.2, 0, y, -18, terracottaMat, false, false);
      addBox(g, 19.2, 0.5, 43, -22, y, 4, terracottaMat, false, false);
    }
    addBox(g, 63, 0.9, 19, 0, 16.9, -18, warmStone);
    addBox(g, 19, 0.9, 43, -22, 15.9, 4, warmStone);

    const turfMat = new THREE.MeshStandardMaterial({ color: 0x2e7d47, roughness: 0.92, metalness: 0.0 });
    addBox(g, 42, 0.22, 34, 10, 0.25, 10, turfMat, false, true);

    const trackLineMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 });
    const track = new THREE.Mesh(new THREE.RingGeometry(11.5, 12.2, 32), trackLineMat);
    track.rotation.x = -Math.PI / 2;
    track.scale.set(1.35, 0.95, 1);
    track.position.set(10, 0.42, 10);
    g.add(track);

    root.add(g);
  }
  {
    const { g } = placeGroup(-585.8, -242.7, SANGAM_ANGLE);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8b5a34, roughness: 0.85, metalness: 0.02 });
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.88, metalness: 0.02 });

    addBox(g, 24, 1.2, 18, 0, 0.2, 0, woodMat, true, true);
    for (const sx of [-6, 6]) {
      for (const sz of [-4.5, 4.5]) {
        addBox(g, 0.45, 4.2, 0.45, sx, 2.8, sz, darkWood);
      }
    }
    for (let bx = -6.5; bx <= 6.5; bx += 1.3) {
      addBox(g, 0.22, 0.28, 10.2, bx, 4.95, 0, woodMat);
    }
    addBox(g, 13.5, 0.35, 0.4, 0, 4.75, -4.5, darkWood);
    addBox(g, 13.5, 0.35, 0.4, 0, 4.75, 4.5, darkWood);
    addBox(g, 3.2, 0.55, 0.8, -3, 1.0, 2.5, darkWood);
    addBox(g, 3.2, 0.55, 0.8, 3, 1.0, 2.5, darkWood);

    root.add(g);
  }

  return {
    group: root,
    emissiveMaterials,
    update(elapsed, nightFactor) {
      const blink = Math.sin(elapsed * 3.8) > 0.25 ? 2.6 : 0.2;
      for (const m of beaconMaterials) {
        m.emissiveIntensity = blink * (0.45 + nightFactor * 1.2);
      }
      for (const scr of mediaScreens) {
        scr.tex.offset.x = (elapsed * 0.045) % 1.0;
        scr.mat.emissiveIntensity = 0.55 + nightFactor * 1.25;
      }
      for (const sm of signMaterials) {
        sm.emissiveIntensity = 0.45 + nightFactor * 1.35;
      }
    }
  };
}

