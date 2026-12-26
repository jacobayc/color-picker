/**
 * Tesla Cybertruck 3D Vehicle Rig (ported directly from /3d/index.html createCybertruck3D)
 * + Dynamic brake/reverse lights, night headlight beams, ground shadow blob, suspension pivot,
 *   and Web Audio API EV powertrain + dual-tone horn + impact audio synth.
 *
 * Coordinate convention: +Z forward, +Y up, Ground at y = 0.00m.
 */
import * as THREE from 'three';

export const CYBERTRUCK_WRAPS = {
  steel: { name: '스테인리스', color: 0xadb6c0, metalness: 0.64, roughness: 0.34 },
  matteBlack: { name: '매트 블랙', color: 0x22262c, metalness: 0.35, roughness: 0.52 },
  cyberWhite: { name: '펄 화이트', color: 0xd8e0e8, metalness: 0.28, roughness: 0.28 },
  midnightBlue: { name: '미드나잇 블루', color: 0x1d3557, metalness: 0.62, roughness: 0.28 },
};

function createBrushedSteelTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#edf1f6';
  ctx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y++) {
    const v = 228 + Math.round((Math.sin(y * 1.9) * 0.5 + Math.cos(y * 7.3) * 0.5) * 14);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(0, y, S, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createTonneauTexture() {
  const W = 512;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#232830';
  ctx.fillRect(0, 0, W, H);

  // Horizontal interlocking armored slats of the Tesla Cybertruck motorized Vault cover
  const slats = 18;
  const slatH = H / slats;
  for (let i = 0; i < slats; i++) {
    const y = i * slatH;
    const grad = ctx.createLinearGradient(0, y, 0, y + slatH);
    grad.addColorStop(0.0, '#12161c');
    grad.addColorStop(0.14, '#39414d');
    grad.addColorStop(0.5, '#2b313c');
    grad.addColorStop(0.86, '#1f242c');
    grad.addColorStop(1.0, '#0d1015');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, W, slatH);
    // Subtle metallic bevel highlight on each slat edge
    ctx.fillStyle = 'rgba(186, 206, 232, 0.14)';
    ctx.fillRect(0, y + 3, W, 2);
  }
  // Subtle recessed dark side channels along left/right vault rails
  ctx.fillStyle = 'rgba(8, 10, 14, 0.65)';
  ctx.fillRect(0, 0, 20, H);
  ctx.fillRect(W - 20, 0, 20, H);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 128, 18, 64, 128, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.68)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.scale(1, 2.0);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createCybertruckRig(isMobile = false) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group(); // suspension pitch & roll pivot
  root.add(bodyPivot);

  // Soft ground contact shadow under the truck so it looks planted on asphalt
  const shadowTex = createContactShadowTexture();
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.75, 5.75),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  // 1. Materials (cold-rolled brushed stainless exoskeleton + ribbed dark vault cover)
  const brushedSteelTex = createBrushedSteelTexture();
  const tonneauTex = createTonneauTexture();
  const steelMat = new THREE.MeshStandardMaterial({
    color: CYBERTRUCK_WRAPS.steel.color,
    map: brushedSteelTex,
    metalness: CYBERTRUCK_WRAPS.steel.metalness,
    roughness: CYBERTRUCK_WRAPS.steel.roughness,
    envMapIntensity: 1.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e23,
    metalness: 0.18,
    roughness: 0.78,
  });
  const tonneauMat = new THREE.MeshStandardMaterial({
    map: tonneauTex,
    color: 0x8690a0,
    metalness: 0.36,
    roughness: 0.56,
    envMapIntensity: 0.78,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x15171a,
    metalness: 0.06,
    roughness: 0.9,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x121a24,
    emissive: 0x070c14,
    emissiveIntensity: 0.35,
    metalness: 0.45,
    roughness: 0.14,
    envMapIntensity: 1.45,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xd8dde3,
    metalness: 0.2,
    roughness: 0.45,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xeef7ff,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0x550000,
    emissive: 0xff1a1a,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xd0d8e0,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });

  const width = 1.96;
  const halfW = width / 2;

  const getFrontBowOffset = (x) => {
    const nx = Math.min(1, Math.abs(x) / halfW);
    return (1 - Math.cos(nx * Math.PI * 0.5)) * 0.38;
  };

  // 2. Multi-segment curved bullnose Cybertruck stainless exoskeleton
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(2.40, 0.40);
  bodyShape.lineTo(2.46, 0.80);
  bodyShape.lineTo(2.26, 0.89);
  bodyShape.lineTo(0.16, 1.60);
  bodyShape.lineTo(-2.32, 1.16);
  bodyShape.lineTo(-2.38, 0.86);
  bodyShape.lineTo(-2.30, 0.40);
  bodyShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: width,
    steps: 28,
    bevelEnabled: false,
  });
  bodyGeo.translate(0, 0, -halfW);
  bodyGeo.rotateY(-Math.PI / 2);

  const posAttr = bodyGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    let x = posAttr.getX(i);
    const y = posAttr.getY(i);
    let z = posAttr.getZ(i);
    const nx = Math.min(1, Math.abs(x) / halfW);

    if (z > 0.8) {
      const fFactor = Math.min(1, (z - 0.8) / 1.66);
      const smoothF = fFactor * fFactor * (3 - 2 * fFactor);
      z -= smoothF * getFrontBowOffset(x);
      x *= 1 - smoothF * Math.pow(nx, 2.2) * 0.065;
    }
    if (y > 0.96) {
      const hFactor = Math.min(1, (y - 0.96) / 0.64);
      x *= 1 - hFactor * 0.08;
    }
    posAttr.setXYZ(i, x, y, z);
  }
  bodyGeo.computeVertexNormals();

  const bodyMesh = new THREE.Mesh(bodyGeo, steelMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyPivot.add(bodyMesh);

  // Motorized dark ribbed Vault tonneau cover sitting flush on top of the rear wedge deck (-0.92..-2.29)
  const tonneauDz = 1.37;
  const tonneauDy = 0.243;
  const tonneauLen = Math.hypot(tonneauDz, tonneauDy);
  const tonneauAngle = Math.atan2(tonneauDy, tonneauDz);
  const tonneauCover = new THREE.Mesh(
    new THREE.BoxGeometry(1.52, 0.028, tonneauLen),
    tonneauMat
  );
  tonneauCover.position.set(0, 1.304, -1.605);
  tonneauCover.rotation.x = -tonneauAngle;
  bodyPivot.add(tonneauCover);

  // Brushed sail-pillar edge moldings flanking the Vault tonneau cover
  for (const side of [-1, 1]) {
    const sailRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.10, 0.042, tonneauLen + 0.06),
      trimMat
    );
    sailRail.position.set(side * 0.815, 1.312, -1.60);
    sailRail.rotation.x = -tonneauAngle;
    bodyPivot.add(sailRail);
  }

  // Crisp matte-black rear tailgate top spoiler lip & lightbar bezel
  const tailgateLip = new THREE.Mesh(
    new THREE.BoxGeometry(1.88, 0.036, 0.065),
    trimMat
  );
  tailgateLip.position.set(0, 1.162, -2.315);
  bodyPivot.add(tailgateLip);

  const rearBezel = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.05, 0.092, 0.042),
    trimMat
  );
  rearBezel.position.set(0, 0.96, -2.348);
  bodyPivot.add(rearBezel);

  // 3. Lower chassis, curved wrap-around front bumper, plate & skid plate
  const lowerChassis = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.02, 0.16, 4.46),
    trimMat
  );
  lowerChassis.position.set(0, 0.36, -0.06);
  bodyPivot.add(lowerChassis);

  const frontBumperGeo = new THREE.BoxGeometry(width + 0.05, 0.23, 0.26, 32, 1, 4);
  const fbPos = frontBumperGeo.attributes.position;
  for (let i = 0; i < fbPos.count; i++) {
    let bx = fbPos.getX(i);
    let bz = fbPos.getZ(i);
    const nx = Math.min(1, Math.abs(bx) / (halfW + 0.025));
    bz -= getFrontBowOffset(bx) * 1.05;
    bx *= 1 - Math.pow(nx, 2.2) * 0.06;
    fbPos.setXYZ(i, bx, fbPos.getY(i), bz);
  }
  frontBumperGeo.computeVertexNormals();
  const frontBumper = new THREE.Mesh(frontBumperGeo, trimMat);
  frontBumper.position.set(0, 0.44, 2.34);
  bodyPivot.add(frontBumper);

  const plateGeo = new THREE.BoxGeometry(0.50, 0.11, 0.03, 12, 1, 1);
  const pPos = plateGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    const px = pPos.getX(i);
    pPos.setZ(i, pPos.getZ(i) - getFrontBowOffset(px));
  }
  plateGeo.computeVertexNormals();
  const licensePlate = new THREE.Mesh(plateGeo, plateMat);
  licensePlate.position.set(0, 0.45, 2.47);
  bodyPivot.add(licensePlate);

  // Korean blue EV rear license plate!
  const krEvPlateCanvas = document.createElement('canvas');
  krEvPlateCanvas.width = 256;
  krEvPlateCanvas.height = 64;
  const kpCtx = krEvPlateCanvas.getContext('2d');
  kpCtx.fillStyle = '#5eb0e5';
  kpCtx.fillRect(0, 0, 256, 64);
  kpCtx.strokeStyle = '#1b3c59';
  kpCtx.lineWidth = 4;
  kpCtx.strokeRect(4, 4, 248, 56);
  kpCtx.fillStyle = '#0f172a';
  kpCtx.font = 'bold 34px sans-serif';
  kpCtx.textAlign = 'center';
  kpCtx.textBaseline = 'middle';
  kpCtx.fillText('서울 88아 2026', 128, 34);
  const krPlateTex = new THREE.CanvasTexture(krEvPlateCanvas);
  krPlateTex.colorSpace = THREE.SRGBColorSpace;
  const rearPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.12, 0.025),
    new THREE.MeshStandardMaterial({ map: krPlateTex, roughness: 0.35, metalness: 0.1 })
  );
  rearPlate.position.set(0, 0.62, -2.355);
  bodyPivot.add(rearPlate);

  const skidGeo = new THREE.BoxGeometry(1.46, 0.10, 0.28, 20, 1, 1);
  const sPos = skidGeo.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const sx = sPos.getX(i);
    sPos.setZ(i, sPos.getZ(i) - getFrontBowOffset(sx));
  }
  skidGeo.computeVertexNormals();
  const skidPlate = new THREE.Mesh(skidGeo, trimMat);
  skidPlate.position.set(0, 0.31, 2.30);
  skidPlate.rotation.x = -0.32;
  bodyPivot.add(skidPlate);

  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.04, 0.24, 0.24),
    trimMat
  );
  rearBumper.position.set(0, 0.45, -2.32);
  bodyPivot.add(rearBumper);

  const towHitch = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.12, 0.14),
    trimMat
  );
  towHitch.position.set(0, 0.34, -2.41);
  bodyPivot.add(towHitch);

  // 4. Full-width curved DRL front lightbar + brow lip + full-width rear LED bar + reverse lights
  const drlGeo = new THREE.BoxGeometry(width - 0.04, 0.048, 0.06, 32, 1, 1);
  const dPos = drlGeo.attributes.position;
  for (let i = 0; i < dPos.count; i++) {
    let dx = dPos.getX(i);
    let dz = dPos.getZ(i);
    const nx = Math.min(1, Math.abs(dx) / halfW);
    dz -= getFrontBowOffset(dx);
    dx *= 1 - Math.pow(nx, 2.2) * 0.065;
    dPos.setXYZ(i, dx, dPos.getY(i), dz);
  }
  drlGeo.computeVertexNormals();
  const frontLightBar = new THREE.Mesh(drlGeo, headlightMat);
  frontLightBar.position.set(0, 0.80, 2.45);
  bodyPivot.add(frontLightBar);

  const browGeo = new THREE.BoxGeometry(width - 0.02, 0.038, 0.09, 32, 1, 1);
  const brPos = browGeo.attributes.position;
  for (let i = 0; i < brPos.count; i++) {
    let bx = brPos.getX(i);
    let bz = brPos.getZ(i);
    const nx = Math.min(1, Math.abs(bx) / halfW);
    bz -= getFrontBowOffset(bx);
    bx *= 1 - Math.pow(nx, 2.2) * 0.065;
    brPos.setXYZ(i, bx, brPos.getY(i), bz);
  }
  browGeo.computeVertexNormals();
  const browLip = new THREE.Mesh(browGeo, steelMat);
  browLip.position.set(0, 0.835, 2.44);
  bodyPivot.add(browLip);

  const rearLight = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.10, 0.048, 0.055),
    taillightMat
  );
  rearLight.position.set(0, 0.96, -2.355);
  bodyPivot.add(rearLight);

  const revLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.035, 0.04),
    reverseLightMat
  );
  revLight.position.set(0, 0.88, -2.355);
  bodyPivot.add(revLight);

  // Real forward headlight beam + road-pool fill light (illuminates road & crosswalks vividly at sunset/night!)
  let headSpot = null;
  let headPool = null;
  if (!isMobile) {
    headSpot = new THREE.SpotLight(0xe6f4ff, 0, 92, Math.PI * 0.32, 0.52, 1.05);
    headSpot.position.set(0, 0.92, 2.35);
    headSpot.target.position.set(0, 0.0, 26);
    bodyPivot.add(headSpot);
    bodyPivot.add(headSpot.target);
  }
  headPool = new THREE.PointLight(0xeef6ff, 0, 34, 1.4);
  headPool.position.set(0, 1.8, 7.5);
  bodyPivot.add(headPool);

  // 5. Full-sweep panoramic windshield, glass roof, rear cabin window, giga wiper, side windows & mirrors
  const dzGlass = 2.06;
  const dyGlass = 0.70;
  const fullGlassLen = Math.hypot(dzGlass, dyGlass);
  const fullGlassAngle = Math.atan2(dyGlass, dzGlass);

  const windshieldGeo = new THREE.BoxGeometry(1.66, 0.028, fullGlassLen, 24, 1, 16);
  const wPos = windshieldGeo.attributes.position;
  for (let i = 0; i < wPos.count; i++) {
    let wx = wPos.getX(i);
    const wy = wPos.getY(i);
    let wz = wPos.getZ(i);
    const tFront = (wz + fullGlassLen / 2) / fullGlassLen;
    const topRatio = 1 - tFront;
    wx *= 1 - topRatio * 0.075;
    wz -= Math.pow(tFront, 1.5) * getFrontBowOffset(wx) * 0.78;
    wPos.setXYZ(i, wx, wy, wz);
  }
  windshieldGeo.computeVertexNormals();
  const windshield = new THREE.Mesh(windshieldGeo, glassMat);
  windshield.position.set(0, 1.252, 1.20);
  windshield.rotation.x = fullGlassAngle;
  bodyPivot.add(windshield);

  const roofDz = 1.08;
  const roofDy = 0.188;
  const roofLen = Math.hypot(roofDz, roofDy);
  const roofAngle = Math.atan2(roofDy, roofDz);
  const roofGlass = new THREE.Mesh(
    new THREE.BoxGeometry(1.52, 0.028, roofLen),
    glassMat
  );
  roofGlass.position.set(0, 1.508, -0.37);
  roofGlass.rotation.x = -roofAngle;
  bodyPivot.add(roofGlass);

  const rearWindow = new THREE.Mesh(
    new THREE.BoxGeometry(1.50, 0.30, 0.025),
    glassMat
  );
  rearWindow.position.set(0, 1.28, -0.90);
  rearWindow.rotation.x = -0.12;
  bodyPivot.add(rearWindow);

  const wiper = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.03, 1.48),
    trimMat
  );
  wiper.position.set(-0.68, 1.275, 1.12);
  wiper.rotation.x = fullGlassAngle;
  wiper.rotation.y = 0.05;
  bodyPivot.add(wiper);

  const frontWinShape = new THREE.Shape();
  frontWinShape.moveTo(1.56, 0.98);
  frontWinShape.lineTo(0.14, 1.54);
  frontWinShape.lineTo(0.14, 0.98);
  frontWinShape.closePath();
  const frontWinGeo = new THREE.ExtrudeGeometry(frontWinShape, { depth: 0.02, bevelEnabled: false });
  frontWinGeo.translate(0, 0, -0.01);
  frontWinGeo.rotateY(-Math.PI / 2);

  const rearWinShape = new THREE.Shape();
  rearWinShape.moveTo(0.04, 1.54);
  rearWinShape.lineTo(-0.88, 1.36);
  rearWinShape.lineTo(-0.88, 0.98);
  rearWinShape.lineTo(0.04, 0.98);
  rearWinShape.closePath();
  const rearWinGeo = new THREE.ExtrudeGeometry(rearWinShape, { depth: 0.02, bevelEnabled: false });
  rearWinGeo.translate(0, 0, -0.01);
  rearWinGeo.rotateY(-Math.PI / 2);

  const doorSeamPositions = [
    { z: 0.94, h: 0.56, y: 0.70 },
    { z: 0.09, h: 0.56, y: 0.70 },
    { z: -0.88, h: 0.54, y: 0.71 },
  ];

  for (const side of [-1, 1]) {
    const fWin = new THREE.Mesh(frontWinGeo, glassMat);
    fWin.position.set(side * (halfW - 0.022), 0, 0);
    fWin.rotation.z = side * 0.12;
    bodyPivot.add(fWin);

    const rWin = new THREE.Mesh(rearWinGeo, glassMat);
    rWin.position.set(side * (halfW - 0.022), 0, 0);
    rWin.rotation.z = side * 0.12;
    bodyPivot.add(rWin);

    for (const seam of doorSeamPositions) {
      const seamLine = new THREE.Mesh(new THREE.BoxGeometry(0.012, seam.h, 0.012), trimMat);
      seamLine.position.set(side * (halfW + 0.002), seam.y, seam.z);
      bodyPivot.add(seamLine);
    }

    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.06), trimMat);
    mirrorArm.position.set(side * (halfW + 0.04), 1.04, 1.22);
    bodyPivot.add(mirrorArm);

    const mirrorHead = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.19, 3), trimMat);
    mirrorHead.rotation.z = side * (Math.PI / 2);
    mirrorHead.rotation.y = side * 0.25;
    mirrorHead.position.set(side * (halfW + 0.14), 1.05, 1.20);
    bodyPivot.add(mirrorHead);
  }

  // 6. Trapezoidal angular wheel arches + 7-spoke Cybertruck aero wheels
  const archShape = new THREE.Shape();
  archShape.moveTo(-0.60, 0);
  archShape.lineTo(-0.39, 0.39);
  archShape.lineTo(0.39, 0.39);
  archShape.lineTo(0.60, 0);
  archShape.lineTo(0.47, 0);
  archShape.lineTo(0.31, 0.27);
  archShape.lineTo(-0.31, 0.27);
  archShape.lineTo(-0.47, 0);
  archShape.closePath();

  const archGeo = new THREE.ExtrudeGeometry(archShape, { depth: 0.20, bevelEnabled: false });
  archGeo.translate(0, 0, -0.10);
  archGeo.rotateY(-Math.PI / 2);

  const tireGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.30, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const aeroPlateGeo = new THREE.CylinderGeometry(0.26, 0.27, 0.315, 7);
  aeroPlateGeo.rotateZ(Math.PI / 2);
  const aeroWingGeo = new THREE.BoxGeometry(0.325, 0.068, 0.36);
  const centerHexGeo = new THREE.CylinderGeometry(0.09, 0.10, 0.34, 7);
  centerHexGeo.rotateZ(Math.PI / 2);

  const wheels = [];
  const frontSteerPivots = [];
  const wheelPositions = [
    { x: -1.00, z: 1.48, isFront: true },
    { x: 1.00, z: 1.48, isFront: true },
    { x: -1.00, z: -1.50, isFront: false },
    { x: 1.00, z: -1.50, isFront: false },
  ];

  for (const pos of wheelPositions) {
    const arch = new THREE.Mesh(archGeo, trimMat);
    arch.position.set(pos.x > 0 ? 1.00 : -1.00, 0.43, pos.z);
    bodyPivot.add(arch);

    const steerPivot = new THREE.Group();
    steerPivot.position.set(pos.x, 0.39, pos.z);

    const wheelSpin = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    const aeroPlate = new THREE.Mesh(aeroPlateGeo, trimMat);
    const centerHex = new THREE.Mesh(centerHexGeo, trimMat);
    tire.castShadow = true;
    wheelSpin.add(tire, aeroPlate, centerHex);

    for (let i = 0; i < 7; i++) {
      const wing = new THREE.Mesh(aeroWingGeo, trimMat);
      wing.rotation.x = (i * Math.PI * 2) / 7;
      wheelSpin.add(wing);
    }

    steerPivot.add(wheelSpin);
    root.add(steerPivot); // wheels stay planted on road even while body pitches/rolls!
    wheels.push(wheelSpin);
    if (pos.isFront) frontSteerPivots.push(steerPivot);
  }

  return {
    group: root,
    bodyPivot,
    wheels,
    frontSteerPivots,
    steelMat,
    headlightMat,
    taillightMat,
    reverseLightMat,
    headSpot,
    setWrap(wrapKey) {
      const w = CYBERTRUCK_WRAPS[wrapKey];
      if (!w) return;
      steelMat.color.setHex(w.color);
      steelMat.metalness = w.metalness;
      steelMat.roughness = w.roughness;
    },
    setNightFactor(nightFactor) {
      headlightMat.emissiveIntensity = 1.4 + nightFactor * 2.2;
      if (headSpot) {
        headSpot.intensity = nightFactor > 0.15 ? nightFactor * 22 : 0;
      }
      if (headPool) {
        headPool.intensity = nightFactor > 0.15 ? nightFactor * 6 : 0;
      }
    },
    updateVisuals({ dt, speedMs, steerAngle, accel, braking, reversing }) {
      // Spin all 4 wheels proportional to forward velocity (radius = 0.39m)
      const spinDelta = (speedMs * dt) / 0.39;
      for (const w of wheels) w.rotation.x += spinDelta;
      // Steer front wheels smoothly
      for (const p of frontSteerPivots) p.rotation.y = steerAngle;
      // Subtle suspension pitch (squat on accel, nose-dive on brake) & body roll in corners
      const targetPitch = Math.max(-0.045, Math.min(0.045, -accel * 0.0022));
      const targetRoll = Math.max(-0.06, Math.min(0.06, -steerAngle * Math.min(1, Math.abs(speedMs) / 14) * 0.12));
      const alpha = 1 - Math.exp(-9 * dt);
      bodyPivot.rotation.x += (targetPitch - bodyPivot.rotation.x) * alpha;
      bodyPivot.rotation.z += (targetRoll - bodyPivot.rotation.z) * alpha;
      // Reactive brake lights & reverse lights
      taillightMat.emissiveIntensity = braking ? 4.2 : 1.15;
      reverseLightMat.emissiveIntensity = reversing ? 3.2 : 0.0;
    },
  };
}

/**
 * Web Audio API EV Powertrain + Dual-Tone Horn + Wall Impact Thud Synth
 */
export class CybertruckAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.started = false;
    this.osc1 = null;
    this.osc2 = null;
    this.filter = null;
    this.engineGain = null;
    this.hornNodes = null;
    this.lastImpactAt = 0;
  }

  ensureStarted() {
    if (this.started || this.muted) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      if (!this.ctx) this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      const ctx = this.ctx;
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0.0;
      this.filter = ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 1750;

      this.osc1 = ctx.createOscillator();
      this.osc2 = ctx.createOscillator();
      this.osc1.type = 'sine';
      this.osc2.type = 'triangle';
      this.osc1.frequency.value = 165;
      this.osc2.frequency.value = 330;

      const g2 = ctx.createGain();
      g2.gain.value = 0.3;
      this.osc1.connect(this.filter);
      this.osc2.connect(g2);
      g2.connect(this.filter);
      this.filter.connect(this.engineGain);
      this.engineGain.connect(ctx.destination);
      this.osc1.start();
      this.osc2.start();
      this.started = true;
    } catch (_) {}
  }

  update(speedRatio, isBoosting) {
    if (!this.started || !this.ctx || !this.engineGain) return;
    const t = this.ctx.currentTime;
    if (this.muted) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.05);
      return;
    }
    const r = Math.min(1.4, Math.max(0, speedRatio));
    const base = 155 + r * 660 + (isBoosting ? 95 : 0);
    this.osc1.frequency.setTargetAtTime(base, t, 0.06);
    this.osc2.frequency.setTargetAtTime(base * 2.01, t, 0.06);
    const vol = r > 0.01 ? 0.008 + Math.min(0.052, r * 0.048) : 0.0;
    this.engineGain.gain.setTargetAtTime(vol, t, 0.08);
  }

  setHorn(active) {
    if (active) this.ensureStarted();
    if (!this.ctx || this.muted) {
      if (!active) this.stopHorn();
      return;
    }
    if (active && !this.hornNodes) {
      const ctx = this.ctx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const gain = ctx.createGain();
      gain.gain.value = 0.075;
      const o1 = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      o1.type = 'sawtooth';
      o2.type = 'sawtooth';
      o1.frequency.value = 440;
      o2.frequency.value = 554.37;
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = 1400;
      o1.connect(flt);
      o2.connect(flt);
      flt.connect(gain);
      gain.connect(ctx.destination);
      o1.start();
      o2.start();
      this.hornNodes = { o1, o2, gain };
    } else if (!active && this.hornNodes) {
      this.stopHorn();
    }
  }

  stopHorn() {
    if (!this.hornNodes) return;
    try {
      this.hornNodes.o1.stop();
      this.hornNodes.o2.stop();
    } catch (_) {}
    this.hornNodes = null;
  }

  playImpact(strength = 0.6) {
    const now = performance.now();
    if (now - this.lastImpactAt < 180 || this.muted) return;
    this.lastImpactAt = now;
    this.ensureStarted();
    if (!this.ctx) return;
    try {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(115 + strength * 40, t);
      osc.frequency.exponentialRampToValueAtTime(36, t + 0.16);
      g.gain.setValueAtTime(Math.min(0.22, 0.07 + strength * 0.14), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
    } catch (_) {}
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) this.stopHorn();
  }
}
