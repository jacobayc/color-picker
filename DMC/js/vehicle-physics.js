/**
 * Cybertruck Driving Physics, 1,447-Building Wall-Sliding Collision,
 * AI Vehicle Bumper Collision, Red-Light Violation Hook, and 3-Mode Driving Camera.
 *
 * Conventions:
 *  - +X East, +Y Up, +Z South
 *  - Cybertruck local +Z is forward nose; rotation.y = yaw -> forward = (sin(yaw), 0, cos(yaw))
 *  - Turning left (A / ArrowLeft) increases yaw (+dYaw)
 */
import * as THREE from 'three';
import { W_W, W_H, getElev, getTerrainNormal, resolveBuildingCollision } from './geo-utils.js';

export const CAM_MODES = ['chase', 'hood', 'drone'];

export function createVehicleController({
  camera,
  domElement,
  cybertruckRig,
  audio,
  initialSpawn,
  getRoadSurfaceElev,
  aiTraffic,
  onImpact,
}) {
  const state = {
    x: initialSpawn.x,
    z: initialSpawn.z,
    y: getRoadSurfaceElev ? getRoadSurfaceElev(initialSpawn.x, initialSpawn.z) : getElev(initialSpawn.x, initialSpawn.z),
    yaw: initialSpawn.yaw,
    vx: 0,
    vz: 0,
    speedMs: 0,          // signed forward speed (m/s)
    steerAngle: 0,       // front wheel visual steering angle (rad)
    boostEnergy: 1.0,    // 0..1
    isBoosting: false,
    braking: false,
    reversing: false,
    gear: 'P',
    camMode: 'chase',    // 'chase' | 'hood' | 'drone'
    camOrbitYaw: 0,      // relative offset behind car (rad)
    camOrbitPitch: 0.24, // elevation angle behind car
    camDist: 10.6,
    lastOrbitDragAt: 0,
    shake: 0,
    droneX: initialSpawn.x,
    droneY: 95,
    droneZ: initialSpawn.z + 90,
    droneYaw: initialSpawn.yaw,
    dronePitch: -0.55,
  };

  // Input state (PC keyboard + Mobile racing controls)
  const keys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    boost: false,
    handbrake: false,
    horn: false,
    up: false,
    down: false,
  };
  let mobileSteer = 0; // -1 (right) .. +1 (left)

  const keyMap = {
    KeyW: 'forward', ArrowUp: 'forward',
    KeyS: 'backward', ArrowDown: 'backward',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
    ShiftLeft: 'boost', ShiftRight: 'boost',
    Space: 'handbrake',
    KeyH: 'horn',
    KeyQ: 'down', KeyE: 'up',
  };

  const onKeyDown = (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const action = keyMap[e.code];
    if (action) {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      keys[action] = true;
      if (action === 'forward' || action === 'backward' || action === 'boost') {
        audio.ensureStarted();
      }
      if (action === 'horn') audio.setHorn(true);
    }
  };

  const onKeyUp = (e) => {
    const action = keyMap[e.code];
    if (action) {
      keys[action] = false;
      if (action === 'horn') audio.setHorn(false);
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => {
    Object.keys(keys).forEach((k) => { keys[k] = false; });
    mobileSteer = 0;
    audio.setHorn(false);
  });

  // Pointer drag camera look-around (works seamlessly alongside driving!)
  let dragging = false;
  let lastPtrX = 0;
  let lastPtrY = 0;

  domElement.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragging = true;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
    audio.ensureStarted();
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastPtrX;
    const dy = e.clientY - lastPtrY;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
    if (state.camMode === 'drone') {
      state.droneYaw -= dx * 0.005;
      state.dronePitch = Math.max(-1.42, Math.min(0.35, state.dronePitch - dy * 0.004));
    } else {
      state.camOrbitYaw -= dx * 0.0055;
      state.camOrbitPitch = Math.max(0.08, Math.min(0.95, state.camOrbitPitch + dy * 0.004));
      state.lastOrbitDragAt = performance.now();
    }
  });

  window.addEventListener('pointerup', () => { dragging = false; });
  domElement.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (state.camMode === 'drone') {
      state.droneY = Math.max(12, Math.min(480, state.droneY + e.deltaY * 0.12));
    } else {
      state.camDist = Math.max(6.2, Math.min(26, state.camDist + e.deltaY * 0.01));
    }
  }, { passive: false });

  // Smoothed chase-cam vectors
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();
  let camInitialized = false;

  // Terrain alignment helper
  const upVec = new THREE.Vector3(0, 1, 0);
  const surfNorm = new THREE.Vector3(0, 1, 0);
  const yawQuat = new THREE.Quaternion();
  const tiltQuat = new THREE.Quaternion();
  const targetQuat = new THREE.Quaternion();

  function snapToSpawn(spawn) {
    state.x = spawn.x;
    state.z = spawn.z;
    state.y = getRoadSurfaceElev ? getRoadSurfaceElev(spawn.x, spawn.z) : getElev(spawn.x, spawn.z);
    state.yaw = spawn.yaw;
    state.vx = 0;
    state.vz = 0;
    state.speedMs = 0;
    state.steerAngle = 0;
    state.camOrbitYaw = 0;
    state.camOrbitPitch = 0.24;
    state.droneX = spawn.x - Math.sin(spawn.yaw) * 45;
    state.droneZ = spawn.z - Math.cos(spawn.yaw) * 45;
    state.droneY = state.y + 42;
    state.droneYaw = spawn.yaw;
    state.dronePitch = -0.45;
    camInitialized = false;
    syncRigTransform(1.0);
  }

  function setCamMode(mode) {
    if (!CAM_MODES.includes(mode)) return;
    state.camMode = mode;
    if (mode === 'drone') {
      state.droneX = state.x - Math.sin(state.yaw) * 38;
      state.droneZ = state.z - Math.cos(state.yaw) * 38;
      state.droneY = state.y + 34;
      state.droneYaw = state.yaw;
      state.dronePitch = -0.48;
    } else {
      state.camOrbitYaw = 0;
      camInitialized = false;
    }
  }

  function cycleCamMode() {
    const idx = (CAM_MODES.indexOf(state.camMode) + 1) % CAM_MODES.length;
    setCamMode(CAM_MODES[idx]);
    return state.camMode;
  }

  function syncRigTransform(dt) {
    const sampleH = (px, pz) => (getRoadSurfaceElev ? getRoadSurfaceElev(px, pz) : getElev(px, pz));
    const fx = Math.sin(state.yaw);
    const fz = Math.cos(state.yaw);
    const rx = -fz;
    const rz = fx;

    const cY = sampleH(state.x, state.z);
    const fY = sampleH(state.x + fx * 1.65, state.z + fz * 1.65);
    const bY = sampleH(state.x - fx * 1.65, state.z - fz * 1.65);
    const lY = sampleH(state.x - rx * 0.92, state.z - rz * 0.92);
    const rY = sampleH(state.x + rx * 0.92, state.z + rz * 0.92);

    const targetY = Math.max(cY, (fY + bY) * 0.5, (lY + rY) * 0.5);
    if (dt >= 0.99 || !Number.isFinite(state.y)) {
      state.y = targetY;
    } else {
      // Rise immediately if road rises (never sink below asphalt!), ease smoothly on drops
      const alpha = targetY > state.y ? 1 - Math.exp(-26 * dt) : 1 - Math.exp(-16 * dt);
      state.y += (targetY - state.y) * alpha;
      if (state.y < targetY - 0.04) state.y = targetY - 0.04;
    }
    cybertruckRig.group.position.set(state.x, state.y, state.z);

    // Derive surface normal directly from the 4-point road mesh plane (clamped for realistic suspension)
    const dFwd = Math.max(-0.35, Math.min(0.35, (fY - bY) / 3.3));
    const dSide = Math.max(-0.28, Math.min(0.28, (rY - lY) / 1.84));
    const nx = -fx * dFwd - rx * dSide;
    const nz = -fz * dFwd - rz * dSide;
    surfNorm.set(nx, 1.0, nz).normalize();
    tiltQuat.setFromUnitVectors(upVec, surfNorm);
    yawQuat.setFromAxisAngle(upVec, state.yaw);
    targetQuat.copy(tiltQuat).multiply(yawQuat);
    if (dt >= 0.99) {
      cybertruckRig.group.quaternion.copy(targetQuat);
    } else {
      cybertruckRig.group.quaternion.slerp(targetQuat, 1 - Math.exp(-12 * dt));
    }
  }

  function update(dt) {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));

    if (state.camMode === 'drone') {
      // Free drone camera controls (WASD + QE)
      const fwdX = Math.sin(state.droneYaw);
      const fwdZ = Math.cos(state.droneYaw);
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const spd = keys.boost ? 140 : 62;
      if (keys.forward) { state.droneX += fwdX * spd * clampedDt; state.droneZ += fwdZ * spd * clampedDt; }
      if (keys.backward) { state.droneX -= fwdX * spd * clampedDt; state.droneZ -= fwdZ * spd * clampedDt; }
      if (keys.right) { state.droneX += rightX * spd * clampedDt; state.droneZ += rightZ * spd * clampedDt; }
      if (keys.left) { state.droneX -= rightX * spd * clampedDt; state.droneZ -= rightZ * spd * clampedDt; }
      if (keys.up) state.droneY += spd * 0.6 * clampedDt;
      if (keys.down) state.droneY -= spd * 0.6 * clampedDt;
      const minH = getElev(state.droneX, state.droneZ) + 6;
      state.droneY = Math.max(minH, Math.min(520, state.droneY));
      camera.position.set(state.droneX, state.droneY, state.droneZ);
      const lookX = state.droneX + Math.sin(state.droneYaw) * Math.cos(state.dronePitch) * 60;
      const lookY = state.droneY + Math.sin(state.dronePitch) * 60;
      const lookZ = state.droneZ + Math.cos(state.droneYaw) * Math.cos(state.dronePitch) * 60;
      camera.lookAt(lookX, lookY, lookZ);
      audio.update(0, false);
      return state;
    }

    // === Cybertruck Driving Physics ===
    const throttle = (keys.forward ? 1 : 0) - (keys.backward ? 1 : 0);
    const keySteer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
    const steerInput = Math.abs(mobileSteer) > 0.04 ? mobileSteer : keySteer;

    // Boost energy management
    const wantBoost = keys.boost && throttle > 0 && state.boostEnergy > 0.03;
    state.isBoosting = wantBoost;
    if (wantBoost) {
      state.boostEnergy = Math.max(0, state.boostEnergy - 0.24 * clampedDt);
    } else {
      state.boostEnergy = Math.min(1, state.boostEnergy + 0.13 * clampedDt);
    }

    const fwdX = Math.sin(state.yaw);
    const fwdZ = Math.cos(state.yaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    // Decompose current velocity into forward & lateral components
    let vFwd = state.vx * fwdX + state.vz * fwdZ;
    let vLat = state.vx * rightX + state.vz * rightZ;

    // Cybertruck Tri-Motor EV spec: 0-100 km/h snappy torque, cruise ~115 km/h (32 m/s), boost ~165 km/h (46 m/s)
    const maxFwd = wantBoost ? 46.0 : 32.0;
    const maxRev = -13.5;
    const prevVFwd = vFwd;

    let braking = false;
    if (keys.handbrake) {
      braking = true;
      const decel = 30.0 * clampedDt;
      if (Math.abs(vFwd) <= decel) vFwd = 0;
      else vFwd -= Math.sign(vFwd) * decel;
    } else if (throttle > 0) {
      if (vFwd < -0.5) {
        braking = true;
        vFwd = Math.min(0, vFwd + 32.0 * clampedDt);
      } else {
        const accelRate = wantBoost ? 24.0 : 15.5;
        vFwd = Math.min(maxFwd, vFwd + accelRate * clampedDt);
      }
    } else if (throttle < 0) {
      if (vFwd > 0.5) {
        braking = true;
        vFwd = Math.max(0, vFwd - 30.0 * clampedDt);
      } else {
        vFwd = Math.max(maxRev, vFwd - 11.5 * clampedDt);
      }
    } else {
      // Smooth EV regenerative coasting drag
      const drag = (2.6 + Math.abs(vFwd) * 0.14) * clampedDt;
      if (Math.abs(vFwd) <= drag) vFwd = 0;
      else vFwd -= Math.sign(vFwd) * drag;
    }

    // Speed-sensitive steering (agile in city turns, stable at 140+ km/h!)
    const absSpd = Math.abs(vFwd);
    const maxWheelSteer = 0.56;
    const targetWheelSteer = steerInput * maxWheelSteer * (1 - Math.min(0.45, absSpd / 55));
    state.steerAngle += (targetWheelSteer - state.steerAngle) * (1 - Math.exp(-13 * clampedDt));

    if (absSpd > 0.15) {
      const turnDir = vFwd >= 0 ? 1 : -1;
      const speedFactor = Math.min(1, absSpd / 5.5);
      const highSpeedDamp = 1 / (1 + absSpd * 0.022);
      const yawRate = state.steerAngle * 3.15 * speedFactor * highSpeedDamp * turnDir;
      state.yaw += yawRate * clampedDt;
    }

    // Lateral tire grip (allows playful drift on handbrake, super planted otherwise)
    const latGrip = keys.handbrake ? 3.2 : 11.5;
    vLat *= Math.exp(-latGrip * clampedDt);

    const newFwdX = Math.sin(state.yaw);
    const newFwdZ = Math.cos(state.yaw);
    const newRightX = -newFwdZ;
    const newRightZ = newFwdX;

    state.vx = newFwdX * vFwd + newRightX * vLat;
    state.vz = newFwdZ * vFwd + newRightZ * vLat;

    // Integrate position with substeps at high speeds so we never tunnel through a thin wall
    const subSteps = absSpd > 22 ? 2 : 1;
    const subDt = clampedDt / subSteps;
    let totalImpact = 0;

    for (let s = 0; s < subSteps; s++) {
      let nxPos = state.x + state.vx * subDt;
      let nzPos = state.z + state.vz * subDt;

      // World boundary clamping
      const maxX = W_W * 0.485;
      const maxZ = W_H * 0.485;
      if (nxPos < -maxX || nxPos > maxX) {
        nxPos = Math.max(-maxX, Math.min(maxX, nxPos));
        state.vx *= -0.25;
      }
      if (nzPos < -maxZ || nzPos > maxZ) {
        nzPos = Math.max(-maxZ, Math.min(maxZ, nzPos));
        state.vz *= -0.25;
      }

      // 1,447-Building Wall-Sliding Collision!
      const col = resolveBuildingCollision(nxPos, nzPos, 1.85);
      if (col.hit) {
        nxPos = col.x;
        nzPos = col.z;
        const vDotN = state.vx * col.nx + state.vz * col.nz;
        if (vDotN < 0) {
          const impactMag = Math.abs(vDotN);
          // Remove inward velocity component + small elastic bounce so car slides cleanly along wall
          state.vx -= col.nx * vDotN * 1.18;
          state.vz -= col.nz * vDotN * 1.18;
          state.vx *= 0.86;
          state.vz *= 0.86;
          if (impactMag > 2.2) {
            totalImpact = Math.max(totalImpact, Math.min(1.0, impactMag / 22));
          }
        }
      }

      // AI Traffic Vehicle Bumper Collision!
      if (aiTraffic && aiTraffic.resolvePlayerCollision) {
        const aiCol = aiTraffic.resolvePlayerCollision(nxPos, nzPos, 2.2);
        if (aiCol.hit) {
          nxPos = aiCol.x;
          nzPos = aiCol.z;
          const vDotN = state.vx * aiCol.nx + state.vz * aiCol.nz;
          if (vDotN < 0) {
            const impactMag = Math.abs(vDotN);
            state.vx -= aiCol.nx * vDotN * 1.25;
            state.vz -= aiCol.nz * vDotN * 1.25;
            state.vx *= 0.82;
            state.vz *= 0.82;
            if (impactMag > 1.8) {
              totalImpact = Math.max(totalImpact, Math.min(1.0, impactMag / 18));
            }
          }
        }
      }

      state.x = nxPos;
      state.z = nzPos;
    }

    if (totalImpact > 0.08) {
      state.shake = Math.min(1.0, state.shake + totalImpact * 0.85);
      audio.playImpact(totalImpact);
      if (onImpact) onImpact(totalImpact);
    }
    state.shake = Math.max(0, state.shake - clampedDt * 2.8);

    // Recompute signed forward speed after collision resolution
    state.speedMs = state.vx * newFwdX + state.vz * newFwdZ;
    state.braking = braking;
    state.reversing = state.speedMs < -0.35;

    // Gear badge logic
    if (Math.abs(state.speedMs) < 0.25 && throttle === 0) state.gear = 'P';
    else if (state.speedMs < -0.25) state.gear = 'R';
    else if (state.isBoosting) state.gear = 'S';
    else state.gear = 'D';

    // Update Cybertruck 3D rig (wheels, front steering, suspension pitch/roll, brake lights!)
    const accel = (state.speedMs - prevVFwd) / clampedDt;
    syncRigTransform(clampedDt);
    cybertruckRig.updateVisuals({
      dt: clampedDt,
      speedMs: state.speedMs,
      steerAngle: state.steerAngle,
      accel,
      braking,
      reversing: state.reversing,
    });

    // Update EV audio synth
    audio.update(Math.abs(state.speedMs) / 36, state.isBoosting);

    // === Camera Update ===
    const shakeAmt = state.shake * state.shake * 0.42;
    const shakeX = shakeAmt > 0.005 ? (Math.random() - 0.5) * shakeAmt : 0;
    const shakeY = shakeAmt > 0.005 ? (Math.random() - 0.5) * shakeAmt : 0;

    if (state.camMode === 'hood') {
      // 1st-person Cybertruck Hood / Windshield View
      const hx = state.x + newFwdX * 1.15;
      const hz = state.z + newFwdZ * 1.15;
      const hy = state.y + 1.62;
      camera.position.set(hx + shakeX * 0.4, hy + shakeY * 0.4, hz);
      camera.lookAt(
        state.x + newFwdX * 32,
        state.y + 1.35,
        state.z + newFwdZ * 32
      );
      camera.fov += (66 + Math.min(10, Math.abs(state.speedMs) * 0.22) - camera.fov) * 0.1;
      camera.updateProjectionMatrix();
    } else {
      // Dynamic 3rd-person Chase Cam (smoothly recenters behind car 1.6s after drag)
      if (!dragging && performance.now() - state.lastOrbitDragAt > 1600 && Math.abs(state.speedMs) > 1.2) {
        state.camOrbitYaw *= Math.exp(-2.8 * clampedDt);
      }

      const camAngle = state.yaw + state.camOrbitYaw;
      const dynDist = state.camDist + Math.min(3.2, Math.abs(state.speedMs) * 0.085) + (state.isBoosting ? 1.2 : 0);
      const horiz = Math.cos(state.camOrbitPitch) * dynDist;
      const vert = Math.sin(state.camOrbitPitch) * dynDist + 1.65;

      desiredCamPos.set(
        state.x - Math.sin(camAngle) * horiz,
        state.y + vert,
        state.z - Math.cos(camAngle) * horiz
      );
      // Prevent camera from dipping below terrain
      const camGround = getElev(desiredCamPos.x, desiredCamPos.z) + 1.5;
      if (desiredCamPos.y < camGround) desiredCamPos.y = camGround;

      desiredTarget.set(
        state.x + newFwdX * 4.5,
        state.y + 1.65,
        state.z + newFwdZ * 4.5
      );

      if (!camInitialized) {
        camPos.copy(desiredCamPos);
        camTarget.copy(desiredTarget);
        camInitialized = true;
      } else {
        const posLerp = 1 - Math.exp(-9.5 * clampedDt);
        const tgtLerp = 1 - Math.exp(-14.0 * clampedDt);
        camPos.lerp(desiredCamPos, posLerp);
        camTarget.lerp(desiredTarget, tgtLerp);
      }

      camera.position.set(camPos.x + shakeX, camPos.y + shakeY, camPos.z);
      camera.lookAt(camTarget);

      // Subtle dynamic speed FOV
      const targetFov = 58 + Math.min(14, Math.abs(state.speedMs) * 0.32) + (state.isBoosting ? 5 : 0);
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-6 * clampedDt));
        camera.updateProjectionMatrix();
      }
    }

    return state;
  }

  // Initialize transform cleanly
  snapToSpawn(initialSpawn);

  return {
    state,
    update,
    snapToSpawn,
    setCamMode,
    cycleCamMode,
    setControl(name, pressed) {
      if (name in keys) {
        keys[name] = !!pressed;
        if (pressed && (name === 'forward' || name === 'backward' || name === 'boost')) {
          audio.ensureStarted();
        }
        if (name === 'horn') audio.setHorn(!!pressed);
      }
    },
    setMobileSteer(val) {
      mobileSteer = Math.max(-1, Math.min(1, val));
    },
  };
}
