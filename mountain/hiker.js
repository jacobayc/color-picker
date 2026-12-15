import * as THREE from 'three';
import { floorHeightAt } from './camera.js';

function deg(d) {
  return THREE.MathUtils.degToRad(d);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function disableCulling(obj, shadow = true) {
  obj.traverse((child) => {
    child.frustumCulled = false;
    if (child.isMesh && shadow) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return obj;
}

function createBootModel(side, mats) {
  // side: -1 = left, +1 = right
  const root = new THREE.Group();

  // Lugged rubber outsole
  const sole = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.028, 0.295), mats.outsole);
  sole.position.set(0, 0.014, -0.02);
  root.add(sole);

  // Protective toe & heel lugs
  const frontLug = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.057, 0.028, 12), mats.outsole);
  frontLug.position.set(0, 0.014, -0.155);
  root.add(frontLug);

  // Mudguard rand
  const rand = new THREE.Mesh(new THREE.BoxGeometry(0.116, 0.032, 0.285), mats.rand);
  rand.position.set(0, 0.038, -0.022);
  root.add(rand);

  // Gore-Tex / nubuck upper body
  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.102, 0.088, 0.245), mats.bootUpper);
  upper.position.set(0, 0.088, -0.012);
  root.add(upper);

  // Sculpted reinforced toe cap
  const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), mats.toeCap);
  toeCap.scale.set(0.98, 0.72, 1.38);
  toeCap.position.set(0, 0.068, -0.132);
  root.add(toeCap);

  // Subtle snow dusting along front toe bumper
  const snowDust = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), mats.snowDust);
  snowDust.scale.set(0.95, 0.28, 1.05);
  snowDust.position.set(0, 0.082, -0.148);
  root.add(snowDust);

  // Boot tongue + warm amber hiking laces
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.085, 0.038), mats.rand);
  tongue.rotation.x = deg(26);
  tongue.position.set(0, 0.125, -0.065);
  root.add(tongue);

  for (let i = 0; i < 4; i++) {
    const lace = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.008, 0.009), mats.lace);
    lace.position.set(0, 0.105 + i * 0.024, -0.095 + i * 0.017);
    root.add(lace);
  }

  // Padded ankle collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.058, 0.068, 14), mats.bootUpper);
  collar.position.set(0, 0.145, 0.025);
  root.add(collar);

  // Waterproof winter gaiter (스패츠) with buckle
  const gaiter = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.065, 0.21, 14), mats.gaiter);
  gaiter.position.set(0, 0.25, 0.026);
  root.add(gaiter);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.022, 0.032), mats.metal);
  buckle.position.set(side * 0.064, 0.23, 0.02);
  root.add(buckle);

  root.rotation.y = -side * deg(7);
  return disableCulling(root);
}

function createPoleModel(side, mats) {
  // Built along +Y: y = 0 is carbide tip touching snow, y = 1.16 is top of grip
  const root = new THREE.Group();

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0065, 0.042, 8), mats.metal);
  tip.rotation.x = Math.PI;
  tip.position.y = 0.021;
  root.add(tip);

  const basketCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.014, 0.022, 10), mats.outsole);
  basketCollar.position.y = 0.068;
  root.add(basketCollar);

  const basketDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.044, 0.007, 16), mats.outsole);
  basketDisc.position.y = 0.072;
  root.add(basketDisc);

  const basketRim = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.0045, 6, 18), mats.rand);
  basketRim.rotation.x = Math.PI * 0.5;
  basketRim.position.y = 0.072;
  root.add(basketRim);

  const lowerShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0082, 0.0072, 0.48, 10), mats.titanium);
  lowerShaft.position.y = 0.28;
  root.add(lowerShaft);

  const lock1 = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.028, 10), mats.outsole);
  lock1.position.y = 0.52;
  root.add(lock1);

  const midShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0096, 0.0086, 0.34, 10), mats.shaftDark);
  midShaft.position.y = 0.69;
  root.add(midShaft);

  const lock2 = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0135, 0.028, 10), mats.outsole);
  lock2.position.y = 0.85;
  root.add(lock2);

  const accentBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0112, 0.0112, 0.026, 12), mats.lace);
  accentBand.position.y = 0.945;
  root.add(accentBand);

  const gripLower = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0115, 0.09, 12), mats.outsole);
  gripLower.position.y = 0.99;
  root.add(gripLower);

  const gripCork = new THREE.Mesh(new THREE.CylinderGeometry(0.0175, 0.0148, 0.13, 12), mats.cork);
  gripCork.position.y = 1.09;
  root.add(gripCork);

  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.0195, 12, 8), mats.outsole);
  pommel.scale.set(1.0, 0.72, 1.15);
  pommel.position.y = 1.158;
  root.add(pommel);

  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0045, 6, 14), mats.rand);
  strap.rotation.y = side * deg(24);
  strap.rotation.x = deg(35);
  strap.position.set(-side * 0.015, 1.095, 0.028);
  root.add(strap);

  // Winter mountaineering glove gripping the handle cleanly (forearm sleeve meets wrist directly)
  const glovePalm = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), mats.glove);
  glovePalm.scale.set(1.02, 1.42, 0.96);
  glovePalm.position.set(0, 1.092, 0.012);
  root.add(glovePalm);

  const gloveCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.034, 0.055, 12), mats.gaiter);
  gloveCuff.rotation.x = deg(56);
  gloveCuff.rotation.z = -side * deg(14);
  gloveCuff.position.set(side * 0.008, 1.072, 0.044);
  root.add(gloveCuff);

  return disableCulling(root);
}

function createFlashlightRig(camera, scene, mats) {
  const root = new THREE.Group();
  root.name = 'NightFlashlightHand';
  root.position.set(0.27, -0.23, -0.44);
  root.rotation.set(0.10, 0.24, -0.16);
  root.visible = false;

  // Tactical anodized body pointing toward -Z
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.016, 0.145, 14), mats.flashlightBody);
  body.rotation.x = Math.PI * 0.5;
  body.position.z = 0.0;
  root.add(body);

  // Flared aluminum head bezel
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.020, 0.048, 16), mats.flashlightHead);
  head.rotation.x = Math.PI * 0.5;
  head.position.z = -0.088;
  root.add(head);

  // Vivid orange accent ring around lens head
  const bezelRing = new THREE.Mesh(new THREE.TorusGeometry(0.0285, 0.0038, 8, 18), mats.orangeRing);
  bezelRing.position.z = -0.110;
  root.add(bezelRing);

  // Bright emissive LED lens disc
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xeef5ff,
    emissiveIntensity: 3.0,
    roughness: 0.12,
  });
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 16), lensMat);
  lens.rotation.y = Math.PI;
  lens.position.z = -0.113;
  root.add(lens);

  // Glowing green tactical side power indicator
  const switchMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x4ade80,
    emissiveIntensity: 2.8,
    roughness: 0.3,
  });
  const powerLed = new THREE.Mesh(new THREE.SphereGeometry(0.0046, 8, 6), switchMat);
  powerLed.position.set(0, 0.019, -0.022);
  root.add(powerLed);

  // Gloved hand gripping the flashlight + wrist anchor for articulated arm IK
  const gloveHand = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), mats.glove);
  gloveHand.scale.set(1.06, 0.98, 1.36);
  gloveHand.position.set(0.008, -0.012, 0.018);
  root.add(gloveHand);

  const wristAnchor = new THREE.Object3D();
  wristAnchor.position.set(0.016, -0.022, 0.056);
  root.add(wristAnchor);

  // Subtle volumetric light beam cone in front of lens
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.042,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamCone = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.44, 2.2, 16, 1, true), coneMat);
  beamCone.rotation.x = Math.PI * 0.5;
  beamCone.position.z = -1.21;
  root.add(beamCone);

  root.traverse((c) => {
    c.frustumCulled = false;
  });

  if (camera) camera.add(root);

  // Real scene SpotLight illuminating trails & trees cleanly
  const spotLight = new THREE.SpotLight(0xeef5ff, 0, 78, Math.PI * 0.21, 0.62, 1.35);
  spotLight.castShadow = false;
  const lightTarget = new THREE.Object3D();
  if (scene) {
    scene.add(spotLight);
    scene.add(lightTarget);
    spotLight.target = lightTarget;
  }

  return { root, wristAnchor, lensMat, switchMat, coneMat, spotLight, lightTarget };
}

function createTorsoAndPelvis(mats) {
  // Origin is at (0, 0, 0) = hiker ground baseline beneath eyes; offset slightly back (+Z)
  // so looking down (-60..-85 deg) shows parka chest, straps, belt & pelvis without near-clipping.
  const root = new THREE.Group();
  root.name = 'HikerTorsoPelvis';

  // Solid upper pelvis / trouser waist block (y = 0.82..0.94)
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.14, 0.21), mats.pants);
  pelvis.scale.set(1.0, 1.0, 1.0);
  pelvis.position.set(0, 0.87, 0.125);
  root.add(pelvis);

  // Flared parka lower hem (y = 0.90..1.00)
  const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.195, 0.11, 16), mats.jacket);
  hem.scale.set(1.06, 1.0, 0.64);
  hem.position.set(0, 0.94, 0.135);
  root.add(hem);

  // 4 puffed horizontal winter down-parka baffles (y = 0.99..1.38)
  const baffles = [
    { y: 1.02, rx: 0.188, rz: 0.115, h: 0.105 },
    { y: 1.12, rx: 0.194, rz: 0.118, h: 0.108 },
    { y: 1.23, rx: 0.200, rz: 0.116, h: 0.112 },
    { y: 1.33, rx: 0.208, rz: 0.110, h: 0.102 },
  ];
  baffles.forEach((bf, idx) => {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(bf.rx, bf.rx * 0.98, bf.h, 16),
      idx === 3 ? mats.jacketDark : mats.jacket
    );
    seg.scale.set(1.0, 1.0, bf.rz / bf.rx);
    seg.position.set(0, bf.y, 0.142);
    root.add(seg);
  });

  // Reinforced upper shoulder yoke
  const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.085, 0.19), mats.jacketDark);
  shoulders.position.set(0, 1.375, 0.135);
  root.add(shoulders);

  // Front waterproof main zipper + amber zipper pull
  const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.44, 0.014), mats.outsole);
  zipper.position.set(0, 1.15, 0.024);
  root.add(zipper);

  const zipPull = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.028, 0.016), mats.lace);
  zipPull.position.set(0, 1.34, 0.022);
  root.add(zipPull);

  // Padded collar ring (well below & behind eye level)
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.102, 0.09, 14), mats.jacketDark);
  collar.position.set(0, 1.43, 0.145);
  root.add(collar);

  // Backpack shoulder straps draping down front chest + sternum strap + hip belt
  for (const side of [-1, 1]) {
    const strapFront = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.36, 0.024), mats.packStrap);
    strapFront.position.set(side * 0.115, 1.22, 0.032);
    strapFront.rotation.x = deg(8);
    strapFront.rotation.z = side * deg(6);
    root.add(strapFront);

    const strapTop = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.032, 0.18), mats.packStrap);
    strapTop.position.set(side * 0.125, 1.405, 0.13);
    strapTop.rotation.x = deg(10);
    root.add(strapTop);
  }

  const sternumStrap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.018), mats.packStrap);
  sternumStrap.position.set(0, 1.22, 0.018);
  root.add(sternumStrap);

  const sternumBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.026, 0.022), mats.lace);
  sternumBuckle.position.set(0, 1.22, 0.016);
  root.add(sternumBuckle);

  // Padded backpack waist hip belt & buckle
  const hipBelt = new THREE.Mesh(new THREE.CylinderGeometry(0.192, 0.194, 0.068, 16), mats.packStrap);
  hipBelt.scale.set(1.06, 1.0, 0.65);
  hipBelt.position.set(0, 0.94, 0.135);
  root.add(hipBelt);

  const waistBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.044, 0.024), mats.outsole);
  waistBuckle.position.set(0, 0.94, 0.012);
  root.add(waistBuckle);

  // Rear alpine backpack shell (casts authentic silhouette shadow on snow!)
  const packShell = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.48, 0.18), mats.packBody);
  packShell.position.set(0, 1.20, 0.30);
  root.add(packShell);

  const packLid = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.09, 0.20), mats.jacketDark);
  packLid.position.set(0, 1.44, 0.295);
  root.add(packLid);

  return disableCulling(root);
}

function createLegRig(side, mats) {
  // Unit-height cylinders (scale.y set dynamically via orientSegment)
  const thighMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.068, 1.0, 14), mats.pants);
  const kneeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), mats.kneePatch);
  const shinMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.067, 0.059, 1.0, 14), mats.pants);
  const boot = createBootModel(side, mats);
  [thighMesh, kneeMesh, shinMesh].forEach((m) => disableCulling(m));
  return { thighMesh, kneeMesh, shinMesh, boot };
}

function createArmRig(side, mats) {
  const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.066, 12, 10), mats.jacketDark);
  const upperArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 1.0, 12), mats.jacket);
  const elbowMesh = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), mats.jacketDark);
  const forearmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.036, 1.0, 12), mats.jacket);
  [shoulderCap, upperArmMesh, elbowMesh, forearmMesh].forEach((m) => disableCulling(m));
  return { shoulderCap, upperArmMesh, elbowMesh, forearmMesh };
}

export function createFirstPersonHiker(camera = null, scene = null) {
  const group = new THREE.Group();
  group.name = 'FirstPersonHikerGear';

  const mats = {
    outsole: new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.92, metalness: 0.06 }),
    rand: new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.86, metalness: 0.08 }),
    bootUpper: new THREE.MeshStandardMaterial({ color: 0x334052, roughness: 0.76, metalness: 0.05 }),
    toeCap: new THREE.MeshStandardMaterial({ color: 0x1c2129, roughness: 0.74, metalness: 0.1 }),
    snowDust: new THREE.MeshStandardMaterial({ color: 0xe6eef8, roughness: 0.94, metalness: 0.0 }),
    lace: new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65, metalness: 0.05 }),
    orangeRing: new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45, metalness: 0.15 }),
    gaiter: new THREE.MeshStandardMaterial({ color: 0x222b3a, roughness: 0.80, metalness: 0.08 }),
    pants: new THREE.MeshStandardMaterial({ color: 0x2c374b, roughness: 0.86, metalness: 0.04 }),
    kneePatch: new THREE.MeshStandardMaterial({ color: 0x1d2636, roughness: 0.86, metalness: 0.05 }),
    jacket: new THREE.MeshStandardMaterial({ color: 0x264363, roughness: 0.72, metalness: 0.04 }),
    jacketDark: new THREE.MeshStandardMaterial({ color: 0x182738, roughness: 0.78, metalness: 0.05 }),
    packStrap: new THREE.MeshStandardMaterial({ color: 0x1d2633, roughness: 0.84, metalness: 0.04 }),
    packBody: new THREE.MeshStandardMaterial({ color: 0x2b415c, roughness: 0.76, metalness: 0.04 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.85 }),
    titanium: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.78 }),
    shaftDark: new THREE.MeshStandardMaterial({ color: 0x252c38, roughness: 0.42, metalness: 0.62 }),
    flashlightBody: new THREE.MeshStandardMaterial({ color: 0x171c24, roughness: 0.38, metalness: 0.68 }),
    flashlightHead: new THREE.MeshStandardMaterial({ color: 0x1d2430, roughness: 0.34, metalness: 0.74 }),
    cork: new THREE.MeshStandardMaterial({ color: 0x947350, roughness: 0.85, metalness: 0.02 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x1d2430, roughness: 0.84, metalness: 0.05 }),
  };

  const torso = createTorsoAndPelvis(mats);
  const leftLeg = createLegRig(-1, mats);
  const rightLeg = createLegRig(1, mats);
  const leftArm = createArmRig(-1, mats);
  const rightArm = createArmRig(1, mats);
  const leftPole = createPoleModel(-1, mats);
  const rightPole = createPoleModel(1, mats);

  group.add(
    torso,
    leftLeg.thighMesh, leftLeg.kneeMesh, leftLeg.shinMesh, leftLeg.boot,
    rightLeg.thighMesh, rightLeg.kneeMesh, rightLeg.shinMesh, rightLeg.boot,
    leftArm.shoulderCap, leftArm.upperArmMesh, leftArm.elbowMesh, leftArm.forearmMesh,
    rightArm.shoulderCap, rightArm.upperArmMesh, rightArm.elbowMesh, rightArm.forearmMesh,
    leftPole, rightPole
  );

  const flashRig = createFlashlightRig(camera, scene, mats);

  const upVec = new THREE.Vector3(0, 1, 0);
  const tipPos = new THREE.Vector3();
  const gripTarget = new THREE.Vector3();
  const poleDir = new THREE.Vector3();
  const camPosW = new THREE.Vector3();
  const camDirW = new THREE.Vector3();
  const camRightW = new THREE.Vector3();
  const camUpW = new THREE.Vector3();
  const matRot = new THREE.Matrix4();

  // Reusable IK scratch vectors
  const ikDiff = new THREE.Vector3();
  const ikDir = new THREE.Vector3();
  const ikBend = new THREE.Vector3();
  const segMid = new THREE.Vector3();
  const segDir = new THREE.Vector3();

  const hipPos = new THREE.Vector3();
  const anklePos = new THREE.Vector3();
  const kneePos = new THREE.Vector3();
  const kneeHint = new THREE.Vector3(0, 0, -1);

  const shoulderPos = new THREE.Vector3();
  const wristPos = new THREE.Vector3();
  const elbowPos = new THREE.Vector3();
  const elbowHint = new THREE.Vector3();
  const tmpFlashWrist = new THREE.Vector3();
  const leftWristPos = new THREE.Vector3();
  const rightWristPos = new THREE.Vector3();

  let breathePhase = 0;

  function toWorldXZ(hx, hz, bodyYaw, lx, lz) {
    const c = Math.cos(bodyYaw);
    const s = Math.sin(bodyYaw);
    return [hx + lx * c - lz * s, hz + lx * s + lz * c];
  }

  function solveTwoBoneIK(start, end, lenA, lenB, poleHint, outJoint) {
    ikDiff.subVectors(end, start);
    const rawLen = ikDiff.length();
    const d = clamp(rawLen, 0.12, (lenA + lenB) * 0.992);
    if (rawLen > 1e-5) ikDir.copy(ikDiff).multiplyScalar(1 / rawLen);
    else ikDir.set(0, -1, 0);

    const cosAlpha = clamp((lenA * lenA + d * d - lenB * lenB) / (2 * lenA * d), -0.999, 0.999);
    const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

    ikBend.copy(poleHint).addScaledVector(ikDir, -poleHint.dot(ikDir));
    if (ikBend.lengthSq() < 1e-6) {
      ikBend.set(0, 0, -1).cross(ikDir);
      if (ikBend.lengthSq() < 1e-6) ikBend.set(1, 0, 0);
    }
    ikBend.normalize();

    outJoint
      .copy(start)
      .addScaledVector(ikDir, lenA * cosAlpha)
      .addScaledVector(ikBend, lenA * sinAlpha);
  }

  function orientSegment(mesh, pA, pB, extraPad = 0.035) {
    segDir.subVectors(pB, pA);
    const len = segDir.length();
    if (len < 1e-4) return;
    segMid.addVectors(pA, pB).multiplyScalar(0.5);
    mesh.position.copy(segMid);
    mesh.scale.set(1, len + extraPad, 1);
    mesh.quaternion.setFromUnitVectors(upVec, segDir.multiplyScalar(1 / len));
  }

  function updateLeg(leg, side, state, baseY, phaseOffset) {
    const wb = state.walkBlend;
    const phase = state.stepPhase + phaseOffset;
    const stride = Math.sin(phase) * 0.14 * wb;
    const lift = Math.max(0, Math.cos(phase)) * 0.065 * wb;

    const lx = side * 0.142;
    const lz = -0.295 - stride;
    const [wx, wz] = toWorldXZ(state.x, state.z, state.bodyYaw, lx, lz);
    const ground = floorHeightAt(wx, wz);
    const footY = ground + lift;

    leg.boot.position.set(lx, footY, lz);
    leg.boot.rotation.x = -Math.sin(phase) * deg(10) * wb;

    // 2-bone IK from pelvis hip down to gaiter ankle target
    hipPos.set(side * 0.125, baseY + 0.91, 0.12);
    anklePos.set(lx, footY + 0.16, lz + 0.025);
    solveTwoBoneIK(hipPos, anklePos, 0.425, 0.415, kneeHint, kneePos);

    leg.kneeMesh.position.copy(kneePos);
    orientSegment(leg.thighMesh, hipPos, kneePos, 0.045);
    orientSegment(leg.shinMesh, kneePos, anklePos, 0.045);
  }

  function computePoleTransform(mesh, side, state, phaseOffset, breathe, outWrist) {
    const wb = state.walkBlend;
    const phase = state.stepPhase + phaseOffset;
    const swing = Math.sin(phase) * 0.12 * wb;
    const lift = Math.max(0, Math.cos(phase)) * 0.06 * wb;

    const tipX = side * 0.39;
    const tipZ = -0.66 - swing;
    const [wxTip, wzTip] = toWorldXZ(state.x, state.z, state.bodyYaw, tipX, tipZ);
    const tipGround = floorHeightAt(wxTip, wzTip);

    tipPos.set(tipX, tipGround + lift, tipZ);

    const gripX = side * 0.335;
    const gripZ = -0.45 - swing * 0.52;
    const [wxGrip, wzGrip] = toWorldXZ(state.x, state.z, state.bodyYaw, gripX, gripZ);
    const gripGround = floorHeightAt(wxGrip, wzGrip);
    const desiredGripY = gripGround + 1.04 + breathe * (1 - wb * 0.6) + lift * 0.4;

    gripTarget.set(gripX, Math.max(tipPos.y + 0.85, desiredGripY), gripZ);
    poleDir.subVectors(gripTarget, tipPos).normalize();

    mesh.position.copy(tipPos);
    mesh.quaternion.setFromUnitVectors(upVec, poleDir);

    // Wrist anchor right at gloved handle cuff
    outWrist.copy(tipPos).addScaledVector(poleDir, 1.075);
  }

  function updateArm(arm, side, baseY, wristTarget) {
    shoulderPos.set(side * 0.205, baseY + 1.31, 0.135);
    arm.shoulderCap.position.copy(shoulderPos);

    wristPos.copy(wristTarget);
    elbowHint.set(side * 0.55, -0.82, 0.28);
    solveTwoBoneIK(shoulderPos, wristPos, 0.35, 0.33, elbowHint, elbowPos);

    arm.elbowMesh.position.copy(elbowPos);
    orientSegment(arm.upperArmMesh, shoulderPos, elbowPos, 0.04);
    orientSegment(arm.forearmMesh, elbowPos, wristPos, 0.04);
  }

  function update(state, dt = 0.016, flashlightIntensity = 0) {
    const hasLight = Boolean(state && state.visible && flashlightIntensity > 0.02 && camera && scene);

    if (hasLight) {
      flashRig.root.visible = true;
      const swayX = Math.cos(state.stepPhase) * 0.012 * state.walkBlend;
      const swayY = Math.sin(state.stepPhase * 2) * 0.008 * state.walkBlend;
      flashRig.root.position.set(0.27 + swayX, -0.23 + swayY, -0.44);
      flashRig.lensMat.emissiveIntensity = 3.0 * flashlightIntensity;
      flashRig.switchMat.emissiveIntensity = 2.6 * flashlightIntensity;
      flashRig.coneMat.opacity = 0.044 * flashlightIntensity;

      camera.updateMatrixWorld();
      camPosW.setFromMatrixPosition(camera.matrixWorld);
      matRot.extractRotation(camera.matrixWorld);
      camRightW.set(1, 0, 0).applyMatrix4(matRot).normalize();
      camUpW.set(0, 1, 0).applyMatrix4(matRot).normalize();
      camDirW.set(0, 0, -1).applyMatrix4(matRot).normalize();

      flashRig.spotLight.position
        .copy(camPosW)
        .addScaledVector(camRightW, 0.24)
        .addScaledVector(camUpW, -0.18)
        .addScaledVector(camDirW, 0.35);

      flashRig.lightTarget.position
        .copy(camPosW)
        .addScaledVector(camDirW, 26.0)
        .addScaledVector(camRightW, 0.4)
        .addScaledVector(camUpW, -1.4);
      flashRig.lightTarget.updateMatrixWorld();
      flashRig.spotLight.intensity = 44 * flashlightIntensity;
    } else {
      flashRig.root.visible = false;
      flashRig.spotLight.intensity = 0;
    }

    if (!state || !state.visible) {
      group.visible = false;
      rightPole.visible = true;
      return;
    }

    group.visible = true;
    rightPole.visible = !hasLight;

    breathePhase += Math.min(dt, 0.1) * 1.9;
    const breathe = Math.sin(breathePhase) * 0.005;

    // Position and orient hiker root FIRST so worldToLocal resolves accurately on current frame
    group.position.set(state.x, 0, state.z);
    group.rotation.y = -state.bodyYaw;
    group.updateMatrixWorld(true);

    const baseY = state.y - 1.68;
    torso.position.set(0, baseY + breathe, 0);

    updateLeg(leftLeg, -1, state, baseY, 0);
    updateLeg(rightLeg, 1, state, baseY, Math.PI);

    computePoleTransform(leftPole, -1, state, Math.PI, breathe, leftWristPos);
    updateArm(leftArm, -1, baseY, leftWristPos);

    if (hasLight) {
      flashRig.wristAnchor.getWorldPosition(tmpFlashWrist);
      group.worldToLocal(tmpFlashWrist);
      updateArm(rightArm, 1, baseY, tmpFlashWrist);
    } else {
      computePoleTransform(rightPole, 1, state, 0, -breathe, rightWristPos);
      updateArm(rightArm, 1, baseY, rightWristPos);
    }
  }

  return { group, update };
}
