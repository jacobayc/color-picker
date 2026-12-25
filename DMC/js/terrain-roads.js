import * as THREE from 'three';
import { DMC_ROADS, DMC_RAIL, DMC_STREAM, DMC_INTERSECTIONS } from '../data/dmc-roads.js';
import { W_W, W_H, DEM_W, DEM_H, DEM, getElev, getTerrainNormal } from './geo-utils.js';

/**
 * Sample a smoothed 2D polyline using centripetal CatmullRomCurve3.
 * Returns array of { x, z, tx, tz, nx, nz, dist } along the curve.
 */
export function sampleRoadCurve(rawPts, stepMeters = 6.0) {
  const vecs = rawPts.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.5);
  const totalLen = curve.getLength();
  const count = Math.max(8, Math.ceil(totalLen / stepMeters));
  const out = [];
  let acc = 0;
  let prev = null;

  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const tl = Math.hypot(tan.x, tan.z) || 1;
    const tx = tan.x / tl;
    const tz = tan.z / tl;
    // Right-hand perpendicular in XZ plane
    const nx = -tz;
    const nz = tx;
    if (prev) acc += Math.hypot(p.x - prev.x, p.z - prev.z);
    out.push({ x: p.x, z: p.z, tx, tz, nx, nz, dist: acc });
    prev = p;
  }
  return { samples: out, length: totalLen, curve };
}

/**
 * Push an upward-facing quad strip between two offset curves (offsetL -> offsetR)
 * with +Y CCW winding in Three.js.
 */
function appendRibbon(pos, norm, uv, samples, offA, offB, yFnA, yFnB, vScale = 18.0, uA = 0, uB = 1) {
  for (let i = 0; i < samples.length - 1; i++) {
    const s0 = samples[i];
    const s1 = samples[i + 1];

    const ax0 = s0.x + s0.nx * offA;
    const az0 = s0.z + s0.nz * offA;
    const bx0 = s0.x + s0.nx * offB;
    const bz0 = s0.z + s0.nz * offB;

    const ax1 = s1.x + s1.nx * offA;
    const az1 = s1.z + s1.nz * offA;
    const bx1 = s1.x + s1.nx * offB;
    const bz1 = s1.z + s1.nz * offB;

    const ay0 = yFnA(ax0, az0);
    const by0 = yFnB(bx0, bz0);
    const ay1 = yFnA(ax1, az1);
    const by1 = yFnB(bx1, bz1);

    const v0 = s0.dist / vScale;
    const v1 = s1.dist / vScale;

    // Cross check for +Y normal:
    // s0 -> s1 is along tangent T=(tx,0,tz), A -> B is along N=(-tz,0,tx) when offB > offA.
    // (B0 - A0) x (A1 - A0) = N x T = (-tz,0,tx) x (tx,0,tz) = (0, tx^2 + tz^2, 0) = +Y!
    const swap = offB < offA;
    if (!swap) {
      // Tri 1: A0 -> B0 -> A1; Tri 2: B0 -> B1 -> A1
      pos.push(
        ax0, ay0, az0,  bx0, by0, bz0,  ax1, ay1, az1,
        bx0, by0, bz0,  bx1, by1, bz1,  ax1, ay1, az1
      );
      uv.push(
        uA, v0,  uB, v0,  uA, v1,
        uB, v0,  uB, v1,  uA, v1
      );
    } else {
      // Flip winding if offB < offA so normal still points +Y
      pos.push(
        ax0, ay0, az0,  ax1, ay1, az1,  bx0, by0, bz0,
        bx0, by0, bz0,  ax1, ay1, az1,  bx1, by1, bz1
      );
      uv.push(
        uA, v0,  uA, v1,  uB, v0,
        uB, v0,  uA, v1,  uB, v1
      );
    }
    for (let k = 0; k < 6; k++) norm.push(0, 1, 0);
  }
}

/**
 * Push a vertical curb riser wall along a road edge facing toward the road center.
 */
function appendCurbFace(pos, norm, uv, samples, offset, yLowOff, yHighOff, faceSign) {
  // faceSign: +1 means normal points toward +N, -1 means normal points toward -N
  for (let i = 0; i < samples.length - 1; i++) {
    const s0 = samples[i];
    const s1 = samples[i + 1];
    const x0 = s0.x + s0.nx * offset;
    const z0 = s0.z + s0.nz * offset;
    const x1 = s1.x + s1.nx * offset;
    const z1 = s1.z + s1.nz * offset;

    const g0 = getElev(x0, z0);
    const g1 = getElev(x1, z1);
    const l0 = g0 + yLowOff;
    const h0 = g0 + yHighOff;
    const l1 = g1 + yLowOff;
    const h1 = g1 + yHighOff;

    const nx = s0.nx * faceSign;
    const nz = s0.nz * faceSign;
    const v0 = s0.dist / 4;
    const v1 = s1.dist / 4;

    if (faceSign < 0) {
      // Normal = -N: (s1-s0) x (up) = T x Y = (-tz,0,tx) = +N, so reverse to get -N
      pos.push(
        x0, l0, z0,  x0, h0, z0,  x1, h1, z1,
        x0, l0, z0,  x1, h1, z1,  x1, l1, z1
      );
      uv.push(v0, 0,  v0, 1,  v1, 1,  v0, 0,  v1, 1,  v1, 0);
    } else {
      pos.push(
        x0, l0, z0,  x1, l1, z1,  x1, h1, z1,
        x0, l0, z0,  x1, h1, z1,  x0, h0, z0
      );
      uv.push(v0, 0,  v1, 0,  v1, 1,  v0, 0,  v1, 1,  v0, 1);
    }
    for (let k = 0; k < 6; k++) norm.push(nx, 0, nz);
  }
}

function makeBufferGeom(pos, norm, uv) {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geom.computeBoundingSphere();
  return geom;
}

export function buildTerrainAndRoads(satTex, textures) {
  const group = new THREE.Group();
  group.name = 'TerrainAndRoads';

  // 1. Real DEM Terrain with Multiscale Procedural Micro-Noise Detail
  const gxN = DEM_W - 1;
  const gzN = DEM_H - 1;
  const dxStep = W_W / gxN;
  const dzStep = W_H / gzN;

  const tPos = [];
  const tNorm = [];
  const tUV = [];

  for (let iz = 0; iz < gzN; iz++) {
    for (let ix = 0; ix < gxN; ix++) {
      const x0 = -W_W / 2 + ix * dxStep;
      const x1 = x0 + dxStep;
      const z0 = -W_H / 2 + iz * dzStep;
      const z1 = z0 + dzStep;

      const u0 = ix / gxN;
      const u1 = (ix + 1) / gxN;
      const v0 = iz / gzN;
      const v1 = (iz + 1) / gzN;

      const y00 = DEM[iz * DEM_W + ix];
      const y10 = DEM[iz * DEM_W + ix + 1];
      const y01 = DEM[(iz + 1) * DEM_W + ix];
      const y11 = DEM[(iz + 1) * DEM_W + ix + 1];

      const n00 = getTerrainNormal(x0, z0);
      const n10 = getTerrainNormal(x1, z0);
      const n01 = getTerrainNormal(x0, z1);
      const n11 = getTerrainNormal(x1, z1);

      // +Y CCW winding in Three.js XZ plane:
      // (x0,z0) -> (x0,z1) -> (x1,z1) has cross (0,0,+dz) x (+dx,0,+dz) = (0,+dx*dz,0) = +Y
      tPos.push(x0, y00, z0,  x0, y01, z1,  x1, y11, z1);
      tNorm.push(...n00, ...n01, ...n11);
      tUV.push(u0, v0,  u0, v1,  u1, v1);

      tPos.push(x0, y00, z0,  x1, y11, z1,  x1, y10, z0);
      tNorm.push(...n00, ...n11, ...n10);
      tUV.push(u0, v0,  u1, v1,  u1, v0);
    }
  }

  const terrainGeom = makeBufferGeom(tPos, tNorm, tUV);
  const terrainMat = new THREE.MeshStandardMaterial({
    map: satTex,
    roughness: 0.95,
    metalness: 0.0
  });

  // Inject world-space dual-octave procedural micro-grain so 1.35m/px satellite pixels never look blurry at 1.8m eye height
  terrainMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTerrainWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWorldPos;
        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float nCoarse = vnoise(vTerrainWorldPos.xz * 0.45);
        float nFine = vnoise(vTerrainWorldPos.xz * 1.9);
        float detail = (nCoarse * 0.62 + nFine * 0.38 - 0.5) * 0.24;
        diffuseColor.rgb *= (1.0 + detail);
        // Slightly boost natural green foliage saturation on parks/hills
        float greenness = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * 3.0, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.94, 1.08, 0.92), greenness * 0.5);`
      );
  };

  const terrainMesh = new THREE.Mesh(terrainGeom, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Vector 3D Road Ribbons, Curbs, Sidewalks & Cycleways
  const roadPos = [];
  const roadNorm = [];
  const roadUV = [];
  const swPos = [];
  const swNorm = [];
  const swUV = [];
  const swCycPos = [];
  const swCycNorm = [];
  const swCycUV = [];
  const curbPos = [];
  const curbNorm = [];
  const curbUV = [];

  const sampledRoads = [];

  const tierOffsets = {
    arterial: 0.09,
    collector: 0.075,
    plaza_road: 0.06
  };

  for (const road of DMC_ROADS) {
    const sampled = sampleRoadCurve(road.pts, 6.0);
    sampledRoads.push({ road, ...sampled });

    const yRoad = tierOffsets[road.type] ?? 0.07;
    const yWalk = yRoad + 0.14; // 14cm raised curb
    const hw = road.width * 0.5;
    const sw = road.sidewalk;

    // Carriageway asphalt ribbon
    appendRibbon(
      roadPos,
      roadNorm,
      roadUV,
      sampled.samples,
      -hw,
      hw,
      (x, z) => getElev(x, z) + yRoad,
      (x, z) => getElev(x, z) + yRoad,
      18.0,
      0,
      1
    );

    // Sidewalks (left & right) + 14cm granite curb risers
    const targetPos = road.cycleway ? swCycPos : swPos;
    const targetNorm = road.cycleway ? swCycNorm : swNorm;
    const targetUV = road.cycleway ? swCycUV : swUV;

    // Right sidewalk (+hw -> +hw + sw)
    appendRibbon(
      targetPos,
      targetNorm,
      targetUV,
      sampled.samples,
      hw,
      hw + sw,
      (x, z) => getElev(x, z) + yWalk,
      (x, z) => getElev(x, z) + yWalk,
      6.0,
      0,
      1
    );
    // Left sidewalk (-hw -> -hw - sw)
    appendRibbon(
      targetPos,
      targetNorm,
      targetUV,
      sampled.samples,
      -hw,
      -(hw + sw),
      (x, z) => getElev(x, z) + yWalk,
      (x, z) => getElev(x, z) + yWalk,
      6.0,
      0,
      1
    );

    // Curb faces facing toward carriageway
    appendCurbFace(curbPos, curbNorm, curbUV, sampled.samples, hw, yRoad - 0.02, yWalk, -1);
    appendCurbFace(curbPos, curbNorm, curbUV, sampled.samples, -hw, yRoad - 0.02, yWalk, +1);
  }

  const asphaltMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt.map,
    bumpMap: textures.asphalt.bumpMap,
    bumpScale: 0.06,
    roughness: 0.88,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const roadMesh = new THREE.Mesh(makeBufferGeom(roadPos, roadNorm, roadUV), asphaltMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  const swMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk.map,
    bumpMap: textures.sidewalk.bumpMap,
    bumpScale: 0.04,
    roughness: 0.9,
    metalness: 0.02
  });
  const swMesh = new THREE.Mesh(makeBufferGeom(swPos, swNorm, swUV), swMat);
  swMesh.receiveShadow = true;
  group.add(swMesh);

  const swCycMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalkCycle.map,
    bumpMap: textures.sidewalkCycle.bumpMap,
    bumpScale: 0.04,
    roughness: 0.88,
    metalness: 0.02
  });
  const swCycMesh = new THREE.Mesh(makeBufferGeom(swCycPos, swCycNorm, swCycUV), swCycMat);
  swCycMesh.receiveShadow = true;
  group.add(swCycMesh);

  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xaeb6c2,
    roughness: 0.82,
    metalness: 0.05
  });
  const curbMesh = new THREE.Mesh(makeBufferGeom(curbPos, curbNorm, curbUV), curbMat);
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  // 3. Crosswalk zebra markings at key intersections
  const cwPos = [];
  const cwNorm = [];
  const cwUV = [];
  const pushStripe = (cx, cz, dirX, dirZ, len, wid) => {
    const nx = -dirZ;
    const nz = dirX;
    const hl = len * 0.5;
    const hw = wid * 0.5;
    const p0x = cx - dirX * hl - nx * hw, p0z = cz - dirZ * hl - nz * hw;
    const p1x = cx - dirX * hl + nx * hw, p1z = cz - dirZ * hl + nz * hw;
    const p2x = cx + dirX * hl + nx * hw, p2z = cz + dirZ * hl + nz * hw;
    const p3x = cx + dirX * hl - nx * hw, p3z = cz + dirZ * hl - nz * hw;
    const y0 = getElev(p0x, p0z) + 0.12;
    const y1 = getElev(p1x, p1z) + 0.12;
    const y2 = getElev(p2x, p2z) + 0.12;
    const y3 = getElev(p3x, p3z) + 0.12;
    cwPos.push(
      p0x, y0, p0z,  p1x, y1, p1z,  p2x, y2, p2z,
      p0x, y0, p0z,  p2x, y2, p2z,  p3x, y3, p3z
    );
    for (let k = 0; k < 6; k++) {
      cwNorm.push(0, 1, 0);
      cwUV.push(0, 0);
    }
  };

  for (const ix of DMC_INTERSECTIONS) {
    // Two orthogonal crosswalk strips on approach edges (aligned to Sangam ~38° diagonal grid)
    const ang = 0.65;
    const dirs = [
      [Math.cos(ang), Math.sin(ang)],
      [-Math.sin(ang), Math.cos(ang)]
    ];
    for (const [dx, dz] of dirs) {
      const nx = -dz;
      const nz = dx;
      for (const side of [-1, 1]) {
        const bx = ix.x + dx * side * (ix.radius + 1.5);
        const bz = ix.z + dz * side * (ix.radius + 1.5);
        for (let s = -4; s <= 4; s++) {
          pushStripe(bx + nx * s * 1.4, bz + nz * s * 1.4, dx, dz, 3.6, 0.62);
        }
      }
    }
  }
  const cwMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.78,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const cwMesh = new THREE.Mesh(makeBufferGeom(cwPos, cwNorm, cwUV), cwMat);
  cwMesh.receiveShadow = true;
  group.add(cwMesh);

  // 4. Railway Corridor (Gyeongui-Jungang & AREX Quad-Track)
  const railSampled = sampleRoadCurve(DMC_RAIL.pts, 8.0);
  const rPos = [];
  const rNorm = [];
  const rUV = [];
  appendRibbon(
    rPos,
    rNorm,
    rUV,
    railSampled.samples,
    -DMC_RAIL.width * 0.5,
    DMC_RAIL.width * 0.5,
    (x, z) => getElev(x, z) + 0.14,
    (x, z) => getElev(x, z) + 0.14,
    12.0,
    0,
    1
  );
  const railMat = new THREE.MeshStandardMaterial({
    map: textures.rail,
    roughness: 0.85,
    metalness: 0.18
  });
  const railMesh = new THREE.Mesh(makeBufferGeom(rPos, rNorm, rUV), railMat);
  railMesh.receiveShadow = true;
  group.add(railMesh);

  // 5. Bulgwangcheon Stream Water & Riverside Bike Paths
  const streamSampled = sampleRoadCurve(DMC_STREAM.pts, 8.0);
  const wPos = [];
  const wNorm = [];
  const wUV = [];
  const bankPos = [];
  const bankNorm = [];
  const bankUV = [];
  const shw = DMC_STREAM.width * 0.5;
  const pw = DMC_STREAM.pathWidth;

  appendRibbon(
    wPos,
    wNorm,
    wUV,
    streamSampled.samples,
    -shw,
    shw,
    (x, z) => getElev(x, z) - 0.15,
    (x, z) => getElev(x, z) - 0.15,
    16.0,
    0,
    2
  );

  // Riverside red cycleway & pedestrian banks
  appendRibbon(
    bankPos,
    bankNorm,
    bankUV,
    streamSampled.samples,
    shw + 1.0,
    shw + 1.0 + pw,
    (x, z) => getElev(x, z) + 0.25,
    (x, z) => getElev(x, z) + 0.25,
    7.0,
    0,
    1
  );
  appendRibbon(
    bankPos,
    bankNorm,
    bankUV,
    streamSampled.samples,
    -(shw + 1.0),
    -(shw + 1.0 + pw),
    (x, z) => getElev(x, z) + 0.25,
    (x, z) => getElev(x, z) + 0.25,
    7.0,
    0,
    1
  );

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e4e6e,
    roughness: 0.14,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    normalMap: textures.waterNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    envMapIntensity: 1.45
  });
  const waterMesh = new THREE.Mesh(makeBufferGeom(wPos, wNorm, wUV), waterMat);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  const bankMesh = new THREE.Mesh(makeBufferGeom(bankPos, bankNorm, bankUV), swCycMat);
  bankMesh.receiveShadow = true;
  group.add(bankMesh);

  return {
    group,
    sampledRoads,
    railSampled,
    streamSampled,
    setSatelliteTexture(tex) {
      terrainMat.map = tex;
      terrainMat.needsUpdate = true;
    },
    update(dt) {
      textures.waterNormal.offset.y = (textures.waterNormal.offset.y + dt * 0.08) % 1.0;
      textures.waterNormal.offset.x = (textures.waterNormal.offset.x + dt * 0.025) % 1.0;
    }
  };
}
