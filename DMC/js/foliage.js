/**
 * Instanced Sangam DMC Street & Park Trees (542 real tree coordinates from WORLD.trees)
 * Automatically skips any tree that overlaps our verified road strips so avenues stay 100% clear!
 */
import * as THREE from 'three';
import { WORLD } from '../data/world-data.js';
import { SANGAM_NODES, SANGAM_EDGES } from '../data/sangam-roads.js';
import { getElev, distToSegmentSq } from './geo-utils.js';

export function buildSangamFoliage(scene, { isMobile = false } = {}) {
  const group = new THREE.Group();
  group.name = 'SangamFoliage';

  // Precompute road segments for quick clearance filter
  const segs = SANGAM_EDGES.map((e) => ({
    ax: SANGAM_NODES[e.from].x,
    az: SANGAM_NODES[e.from].z,
    bx: SANGAM_NODES[e.to].x,
    bz: SANGAM_NODES[e.to].z,
    padSq: (e.width * 0.5 + 3.0) ** 2,
  }));

  const kept = [];
  const step = isMobile ? 2 : 1;
  for (let i = 0; i < WORLD.trees.length; i += step) {
    const [tx, tz, scale, kind] = WORLD.trees[i];
    let onRoad = false;
    for (let s = 0; s < segs.length; s++) {
      const seg = segs[s];
      if (distToSegmentSq(tx, tz, seg.ax, seg.az, seg.bx, seg.bz) < seg.padSq) {
        onRoad = true;
        break;
      }
    }
    if (!onRoad) kept.push([tx, tz, scale, kind]);
  }

  if (kept.length === 0) return { group, count: 0 };

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 3.4, 6);
  const crownGeo = new THREE.IcosahedronGeometry(2.35, 1);
  const crownTopGeo = new THREE.IcosahedronGeometry(1.75, 1);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.92, metalness: 0.0 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, kept.length);
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, kept.length);
  const crownTopInst = new THREE.InstancedMesh(crownTopGeo, crownMat, kept.length);
  crownInst.castShadow = !isMobile;
  crownInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const palette = [
    new THREE.Color(0x3a6b35),
    new THREE.Color(0x4b7f40),
    new THREE.Color(0x2f5e32),
    new THREE.Color(0x5d8b46),
  ];

  for (let i = 0; i < kept.length; i++) {
    const [tx, tz, sc, kind] = kept[i];
    const s = 0.82 + sc * 0.55;
    const y = getElev(tx, tz);

    dummy.position.set(tx, y + 1.6 * s, tz);
    dummy.rotation.set(0, (i * 1.7) % (Math.PI * 2), 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, y + 4.3 * s, tz);
    dummy.scale.set(s * 1.05, s * 0.92, s * 1.05);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx + 0.35 * s, y + 5.7 * s, tz - 0.25 * s);
    dummy.scale.set(s * 0.9, s * 0.85, s * 0.9);
    dummy.updateMatrix();
    crownTopInst.setMatrixAt(i, dummy.matrix);

    const col = palette[(kind + i) % palette.length];
    crownInst.setColorAt(i, col);
    crownTopInst.setColorAt(i, col.clone().offsetHSL(0.01, 0.04, 0.05));
  }

  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  crownTopInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  if (crownTopInst.instanceColor) crownTopInst.instanceColor.needsUpdate = true;

  group.add(trunkInst, crownInst, crownTopInst);
  scene.add(group);
  return { group, count: kept.length };
}
