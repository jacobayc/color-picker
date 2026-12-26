/**
 * Instanced Sangam DMC Street & Park Trees (Live Road-Aware + Natural Korean Garosu Silhouettes)
 * - Uses 542 real Sangam tree coordinates from WORLD.trees AND automatically plants
 *   realistic Seoul avenue street trees (느티나무/은행나무 가로수) along >=4-lane sidewalks.
 * - Multi-lobe sculpted flat-shaded organic canopies + branching trunks with ZERO extra draw calls.
 * - Supports `setRoadNetwork({ nodes, edges })` so live VWorld road hot-swaps keep
 *   100% of road surfaces clear and line real VWorld avenues neatly outside streetlamps.
 */
import * as THREE from 'three';
import { WORLD } from '../data/world-data.js';
import { SANGAM_NODES, SANGAM_EDGES } from '../data/sangam-roads.js';
import { getElev, distToSegmentSq, isInsideAnyBuilding } from './geo-utils.js';

function mergeNonIndexedGeos(geos) {
  let totalVerts = 0;
  const nonIndexed = geos.map((g) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.computeVertexNormals();
    totalVerts += ng.attributes.position.count;
    return ng;
  });
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (const ng of nonIndexed) {
    pos.set(ng.attributes.position.array, offset);
    norm.set(ng.attributes.normal.array, offset);
    offset += ng.attributes.position.array.length;
    ng.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.computeBoundingSphere();
  return merged;
}

function createBranchingTrunkGeo() {
  const parts = [];
  const main = new THREE.CylinderGeometry(0.11, 0.21, 3.15, 7);
  main.translate(0, 1.57, 0);
  parts.push(main);

  // Two subtle natural primary V-branches supporting the canopy
  const b1 = new THREE.CylinderGeometry(0.05, 0.095, 1.35, 6);
  b1.rotateZ(0.46);
  b1.translate(-0.28, 3.05, 0.08);
  parts.push(b1);

  const b2 = new THREE.CylinderGeometry(0.05, 0.095, 1.25, 6);
  b2.rotateZ(-0.42);
  b2.rotateY(1.1);
  b2.translate(0.24, 2.98, -0.14);
  parts.push(b2);

  return mergeNonIndexedGeos(parts);
}

function createOrganicCanopyGeo() {
  // Sculpted 4-lobe organic Korean zelkova canopy (replaces toy-like single spheres!)
  const specs = [
    { r: 1.48, sx: 1.12, sy: 0.86, sz: 1.08, x: 0.0, y: 3.95, z: 0.0 },
    { r: 1.18, sx: 1.06, sy: 0.88, sz: 1.02, x: -0.78, y: 3.65, z: 0.36 },
    { r: 1.15, sx: 1.04, sy: 0.86, sz: 1.06, x: 0.72, y: 3.78, z: -0.42 },
    { r: 1.05, sx: 1.0, sy: 0.82, sz: 0.98, x: 0.14, y: 4.92, z: 0.16 },
  ];
  const parts = specs.map((sp, idx) => {
    const g = new THREE.DodecahedronGeometry(sp.r, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      // Gentle deterministic organic surface ripple so leaf clusters never look spherical
      const n = 1.0 + 0.13 * Math.sin(vx * 2.7 + idx * 1.9) * Math.cos(vz * 2.5 - vy * 1.7);
      p.setXYZ(i, vx * sp.sx * n + sp.x, vy * sp.sy * n + sp.y, vz * sp.sz * n + sp.z);
    }
    return g;
  });
  return mergeNonIndexedGeos(parts);
}

export function buildSangamFoliage(scene, { isMobile = false } = {}) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'SangamFoliage';
  scene.add(rootGroup);

  const grateGeo = new THREE.BoxGeometry(1.42, 0.08, 1.42);
  const trunkGeo = createBranchingTrunkGeo();
  const crownGeo = createOrganicCanopyGeo();

  const grateMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.84, metalness: 0.26 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4838, roughness: 0.94, metalness: 0.0 });
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true,
  });

  // Authentic desaturated Korean urban Zelkova & park foliage palette
  const palette = [
    new THREE.Color(0x366f3e),
    new THREE.Color(0x457f46),
    new THREE.Color(0x2e6338),
    new THREE.Color(0x528848),
    new THREE.Color(0x3e7642),
  ];

  let activeLayer = null;
  let count = 0;

  function setRoadNetwork({ nodes = SANGAM_NODES, edges = SANGAM_EDGES } = {}) {
    if (activeLayer) {
      rootGroup.remove(activeLayer);
      activeLayer = null;
    }

    const roadSegs = [];
    const nodeCoords = Object.values(nodes || {});
    for (const e of edges || []) {
      const a = nodes?.[e.from];
      const b = nodes?.[e.to];
      if (!a || !b) continue;
      const pts =
        Array.isArray(e.pts) && e.pts.length >= 2
          ? e.pts
          : [
              [a.x, a.z],
              [b.x, b.z],
            ];
      const padSq = ((e.width || 12) * 0.5 + 1.85) ** 2;
      for (let i = 0; i < pts.length - 1; i++) {
        roadSegs.push({
          ax: pts[i][0],
          az: pts[i][1],
          bx: pts[i + 1][0],
          bz: pts[i + 1][1],
          padSq,
        });
      }
    }

    const isOnAnyRoad = (x, z) => {
      for (let s = 0; s < roadSegs.length; s++) {
        const seg = roadSegs[s];
        if (distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz) < seg.padSq) return true;
      }
      return false;
    };

    const kept = [];

    // 1. Real park & plaza trees from WORLD.trees (filtered against active road network)
    for (let i = 0; i < WORLD.trees.length; i++) {
      const [tx, tz, scale, kind] = WORLD.trees[i];
      if (!isOnAnyRoad(tx, tz)) {
        kept.push([tx, tz, scale, kind, false]);
      }
    }

    // 2. Auto-planted Seoul street trees (가로수) neatly lining >=4-lane avenue outer sidewalks
    const streetStep = isMobile ? 34 : 26;
    const maxStreetTrees = isMobile ? 220 : 380;
    let streetAdded = 0;

    for (const e of edges || []) {
      if (streetAdded >= maxStreetTrees) break;
      if ((e.lanes || 0) < 4 || e.oneWay) continue;
      const a = nodes?.[e.from];
      const b = nodes?.[e.to];
      if (!a || !b) continue;
      const pts =
        Array.isArray(e.pts) && e.pts.length >= 2
          ? e.pts
          : [
              [a.x, a.z],
              [b.x, b.z],
            ];
      // Placed cleanly behind streetlights on outer sidewalk edge so canopies never clip lamp poles
      const sideOff = (e.width || 14) * 0.5 + 2.75;
      let accum = 20;

      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0];
        const az = pts[i][1];
        const bx = pts[i + 1][0];
        const bz = pts[i + 1][1];
        const dx = bx - ax;
        const dz = bz - az;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 4) continue;
        const ux = dx / segLen;
        const uz = dz / segLen;
        const rx = -uz;
        const rz = ux;

        let d = accum;
        while (d < segLen - 18 && streetAdded < maxStreetTrees) {
          const cx = ax + ux * d;
          const cz = az + uz * d;
          for (const side of [-1, 1]) {
            if (streetAdded >= maxStreetTrees) break;
            const tx = cx + rx * side * sideOff;
            const tz = cz + rz * side * sideOff;
            if (isInsideAnyBuilding(tx, tz, 2.2)) continue;
            if (isOnAnyRoad(tx, tz)) continue;
            let nearNode = false;
            for (let ni = 0; ni < nodeCoords.length; ni++) {
              const nd = nodeCoords[ni];
              if (Math.hypot(nd.x - tx, nd.z - tz) < 22) {
                nearNode = true;
                break;
              }
            }
            if (nearNode) continue;
            kept.push([tx, tz, 0.35 + ((streetAdded * 37) % 10) * 0.028, streetAdded % 5, true]);
            streetAdded++;
          }
          d += streetStep;
        }
        accum = Math.max(14, d - segLen);
      }
    }

    count = kept.length;
    if (count === 0) return;

    const layer = new THREE.Group();
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, count);
    const streetCount = kept.filter((t) => t[4]).length;
    const grateInst = streetCount > 0 ? new THREE.InstancedMesh(grateGeo, grateMat, streetCount) : null;

    crownInst.castShadow = !isMobile;
    crownInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    let gIdx = 0;

    for (let i = 0; i < count; i++) {
      const [tx, tz, sc, kind, isStreet] = kept[i];
      const s = isStreet ? 0.78 + sc * 0.36 : 0.72 + sc * 0.56;
      const y = getElev(tx, tz) + (isStreet ? 0.50 : 0.0);
      const rotY = (i * 2.13) % (Math.PI * 2);

      if (isStreet && grateInst) {
        dummy.position.set(tx, y + 0.04, tz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        grateInst.setMatrixAt(gIdx++, dummy.matrix);
      }

      dummy.position.set(tx, y, tz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      crownInst.setMatrixAt(i, dummy.matrix);

      const col = palette[(kind + i) % palette.length];
      crownInst.setColorAt(i, col);
    }

    trunkInst.instanceMatrix.needsUpdate = true;
    crownInst.instanceMatrix.needsUpdate = true;
    if (grateInst) grateInst.instanceMatrix.needsUpdate = true;
    if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;

    layer.add(trunkInst, crownInst);
    if (grateInst) layer.add(grateInst);
    rootGroup.add(layer);
    activeLayer = layer;
  }

  setRoadNetwork({ nodes: SANGAM_NODES, edges: SANGAM_EDGES });

  return {
    group: rootGroup,
    get count() {
      return count;
    },
    setRoadNetwork,
  };
}
