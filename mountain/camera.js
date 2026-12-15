import * as THREE from 'three';
import { ASL_OFFSET, getHeight, trailCenterX } from './terrain.js';
import { OVERLOOK_DECK } from './assets.js';

function deg(d) {
  return THREE.MathUtils.degToRad(d);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function floorHeightAt(x, z) {
  let ground = getHeight(x, z);
  const halfW = OVERLOOK_DECK.width * 0.5 + 0.15;
  const halfD = OVERLOOK_DECK.depth * 0.5 + 0.15;
  if (Math.abs(x - OVERLOOK_DECK.x) <= halfW && Math.abs(z - OVERLOOK_DECK.z) <= halfD) {
    ground = Math.max(ground, OVERLOOK_DECK.y);
  }
  return ground;
}

function forwardFromAngles(yaw, pitch, out = new THREE.Vector3()) {
  const cp = Math.cos(pitch);
  return out.set(cp * Math.sin(yaw), Math.sin(pitch), -cp * Math.cos(yaw)).normalize();
}

export const VIEW_PRESETS = {
  overlook: {
    mode: 'look360',
    pos: new THREE.Vector3(OVERLOOK_DECK.x + 1.35, OVERLOOK_DECK.y + 1.68, OVERLOOK_DECK.z + 0.2),
    yaw: deg(102),
    pitch: deg(-14),
    fov: 58,
  },
  valley: {
    mode: 'drone',
    target: new THREE.Vector3(138, 14, -6),
    dist: 132,
    yaw: deg(98),
    pitch: deg(-42),
    fov: 54,
  },
  drone: {
    mode: 'drone',
    target: new THREE.Vector3(2, 82, -8),
    dist: 92,
    yaw: deg(24),
    pitch: deg(-25),
    fov: 50,
  },
  trail: {
    mode: 'look360',
    pos: new THREE.Vector3(trailCenterX(-26), getHeight(trailCenterX(-26), -26) + 1.68, -26),
    yaw: deg(10),
    pitch: deg(4),
    fov: 58,
  },
  camp: {
    mode: 'drone',
    target: new THREE.Vector3(-4.5, getHeight(-4.5, 16.5) + 1.25, 16.5),
    dist: 20,
    yaw: deg(32),
    pitch: deg(-18),
    fov: 46,
  },
};

export class MountainCameraController {
  constructor(camera, domElement, onModeChange) {
    this.camera = camera;
    this.dom = domElement;
    this.onModeChange = onModeChange;

    this.mode = 'look360';
    this.yaw = VIEW_PRESETS.overlook.yaw;
    this.pitch = VIEW_PRESETS.overlook.pitch;
    this.fov = VIEW_PRESETS.overlook.fov;
    this.pos = VIEW_PRESETS.overlook.pos.clone();
    this.target = this.pos.clone().addScaledVector(forwardFromAngles(this.yaw, this.pitch), 36);
    this.dist = 36;

    this.goalYaw = this.yaw;
    this.goalPitch = this.pitch;
    this.goalFov = this.fov;
    this.goalPos = this.pos.clone();
    this.goalTarget = this.target.clone();
    this.goalDist = this.dist;

    this.keys = new Set();
    this.pointers = new Map();
    this.dragMode = null; // 'look' | 'pan'
    this.lastX = 0;
    this.lastY = 0;
    this.pinchDist = 0;

    this.flight = null;
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._worldUp = new THREE.Vector3(0, 1, 0);

    this._bindEvents();
    this.applyImmediate();
  }

  _bindEvents() {
    this.dom.addEventListener('contextmenu', (e) => e.preventDefault());

    this.dom.addEventListener('pointerdown', (e) => {
      this.flight = null;
      this.dom.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1) {
        const isPan = this.mode === 'drone' && (e.button === 2 || e.button === 1 || e.shiftKey);
        this.dragMode = isPan ? 'pan' : 'look';
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.lastX = (pts[0].x + pts[1].x) * 0.5;
        this.lastY = (pts[0].y + pts[1].y) * 0.5;
        this.dragMode = this.mode === 'drone' ? 'pinchPan' : 'pinch';
      }
    });

    this.dom.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;

        if (this.mode === 'look360') {
          this.goalYaw -= dx * 0.0042;
          this.goalPitch = clamp(this.goalPitch + dy * 0.0040, deg(-82), deg(80));
        } else if (this.dragMode === 'pan') {
          this._panTarget(dx, dy);
        } else {
          this.goalYaw += dx * 0.0048;
          this.goalPitch = clamp(this.goalPitch - dy * 0.0044, deg(-85), deg(24));
        }
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        const cx = (pts[0].x + pts[1].x) * 0.5;
        const cy = (pts[0].y + pts[1].y) * 0.5;
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const dd = d - this.pinchDist;
        const dx = cx - this.lastX;
        const dy = cy - this.lastY;
        this.pinchDist = d;
        this.lastX = cx;
        this.lastY = cy;

        if (this.mode === 'drone') {
          this.goalDist = clamp(this.goalDist * (1 - dd * 0.004), 6, 320);
          this._panTarget(dx, dy);
        } else {
          this.goalFov = clamp(this.goalFov - dd * 0.08, 24, 72);
        }
      }
    });

    const releasePointer = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size === 1) {
        const rem = [...this.pointers.values()][0];
        this.lastX = rem.x;
        this.lastY = rem.y;
        this.dragMode = 'look';
      } else if (this.pointers.size === 0) {
        this.dragMode = null;
      }
    };
    this.dom.addEventListener('pointerup', releasePointer);
    this.dom.addEventListener('pointercancel', releasePointer);

    this.dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.flight = null;
        if (this.mode === 'look360') {
          this.goalFov = clamp(this.goalFov + e.deltaY * 0.025, 24, 72);
        } else {
          const factor = Math.exp(e.deltaY * 0.0011);
          this.goalDist = clamp(this.goalDist * factor, 6, 320);
        }
      },
      { passive: false }
    );

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      this.keys.add(e.code);
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        this.flight = null;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => this.keys.clear());
  }

  _panTarget(dx, dy) {
    forwardFromAngles(this.goalYaw, this.goalPitch, this._fwd);
    this._right.crossVectors(this._fwd, this._worldUp).normalize();
    this._up.crossVectors(this._right, this._fwd).normalize();
    const panScale = this.goalDist * 0.0014;
    this.goalTarget.addScaledVector(this._right, -dx * panScale);
    this.goalTarget.addScaledVector(this._up, dy * panScale);
    this._clampTargetBounds();
  }

  _clampTargetBounds() {
    this.goalTarget.x = clamp(this.goalTarget.x, -950, 950);
    this.goalTarget.z = clamp(this.goalTarget.z, -950, 950);
    this.goalTarget.y = clamp(this.goalTarget.y, -95, 280);
  }

  setMode(newMode) {
    if (newMode === this.mode) return;
    this.flight = null;

    if (newMode === 'drone') {
      // Place drone target ahead of current eye along look direction
      forwardFromAngles(this.yaw, this.pitch, this._fwd);
      this.dist = clamp(this.dist || 36, 12, 120);
      this.goalDist = this.dist;
      this.target.copy(this.pos).addScaledVector(this._fwd, this.dist);
      this.goalTarget.copy(this.target);
      this.goalPitch = clamp(this.pitch, deg(-85), deg(24));
      this.pitch = this.goalPitch;
      this.goalFov = 52;
    } else {
      // Drop smoothly into 360° look mode at current eye position
      const eye = this.camera.position.clone();
      const minY = floorHeightAt(eye.x, eye.z) + 1.65;
      eye.y = Math.max(eye.y, minY);
      this.pos.copy(eye);
      this.goalPos.copy(eye);
      this.goalPitch = clamp(this.pitch, deg(-82), deg(80));
      this.pitch = this.goalPitch;
      this.goalFov = 58;
    }

    this.mode = newMode;
    if (this.onModeChange) this.onModeChange(newMode);
  }

  goToView(name) {
    const preset = VIEW_PRESETS[name];
    if (!preset) return;

    const targetYaw = this._shortestAngleTarget(this.yaw, preset.yaw);
    const currentFwd = forwardFromAngles(this.yaw, this.pitch);
    const desiredDist = preset.dist || 32;
    const startTarget =
      this.mode === 'drone'
        ? this.target.clone()
        : this.camera.position.clone().addScaledVector(currentFwd, desiredDist);

    const startState = {
      pos: this.camera.position.clone(),
      target: startTarget,
      dist: this.mode === 'drone' ? this.dist : desiredDist,
      yaw: this.yaw,
      pitch: this.pitch,
      fov: this.fov,
    };

    if (preset.mode !== this.mode) {
      this.mode = preset.mode;
      if (this.onModeChange) this.onModeChange(preset.mode);
    }

    const endPos =
      preset.mode === 'look360'
        ? preset.pos.clone()
        : preset.target.clone().addScaledVector(forwardFromAngles(targetYaw, preset.pitch), -preset.dist);

    const endTarget =
      preset.mode === 'drone'
        ? preset.target.clone()
        : preset.pos.clone().addScaledVector(forwardFromAngles(targetYaw, preset.pitch), 32);

    this.flight = {
      elapsed: 0,
      duration: 1.05,
      mode: preset.mode,
      startPos: startState.pos,
      endPos,
      startTarget: startState.target,
      endTarget,
      startDist: startState.dist,
      endDist: desiredDist,
      startYaw: startState.yaw,
      endYaw: targetYaw,
      startPitch: startState.pitch,
      endPitch: preset.pitch,
      startFov: startState.fov,
      endFov: preset.fov,
    };
  }

  _shortestAngleTarget(current, target) {
    const twoPi = Math.PI * 2;
    let diff = ((target - current) % twoPi + twoPi) % twoPi;
    if (diff > Math.PI) diff -= twoPi;
    return current + diff;
  }

  update(dt) {
    const safeDt = Math.min(dt, 0.05);

    if (this.flight) {
      const f = this.flight;
      f.elapsed += Math.min(dt, 0.25);
      const raw = clamp(f.elapsed / f.duration, 0, 1);
      // Cubic ease in-out
      const t = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;

      this.yaw = THREE.MathUtils.lerp(f.startYaw, f.endYaw, t);
      this.pitch = THREE.MathUtils.lerp(f.startPitch, f.endPitch, t);
      this.fov = THREE.MathUtils.lerp(f.startFov, f.endFov, t);
      this.goalYaw = this.yaw;
      this.goalPitch = this.pitch;
      this.goalFov = this.fov;

      if (f.mode === 'look360') {
        this.pos.lerpVectors(f.startPos, f.endPos, t);
        this.goalPos.copy(this.pos);
      } else {
        this.target.lerpVectors(f.startTarget, f.endTarget, t);
        this.dist = THREE.MathUtils.lerp(f.startDist, f.endDist, t);
        this.goalTarget.copy(this.target);
        this.goalDist = this.dist;
      }

      if (raw >= 1) this.flight = null;
      this.applyImmediate();
      return;
    }

    // Keyboard movement (WASD / Arrows / Q / E)
    const fast = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 2.4 : 1.0;
    const moveForward =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const moveRight =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const moveUp = (this.keys.has('KeyE') ? 1 : 0) - (this.keys.has('KeyQ') ? 1 : 0);

    if (moveForward !== 0 || moveRight !== 0 || moveUp !== 0) {
      const horizFwd = new THREE.Vector3(Math.sin(this.goalYaw), 0, -Math.cos(this.goalYaw));
      const horizRight = new THREE.Vector3(Math.cos(this.goalYaw), 0, Math.sin(this.goalYaw));

      if (this.mode === 'look360') {
        const speed = 11.0 * fast * safeDt;
        this.goalPos.addScaledVector(horizFwd, moveForward * speed);
        this.goalPos.addScaledVector(horizRight, moveRight * speed);
        this.goalPos.x = clamp(this.goalPos.x, -480, 480);
        this.goalPos.z = clamp(this.goalPos.z, -480, 480);
        this.goalPos.y = floorHeightAt(this.goalPos.x, this.goalPos.z) + 1.68;
      } else {
        const speed = Math.max(18.0, this.goalDist * 0.72) * fast * safeDt;
        this.goalTarget.addScaledVector(horizFwd, moveForward * speed);
        this.goalTarget.addScaledVector(horizRight, moveRight * speed);
        this.goalTarget.y += moveUp * speed * 0.75;
        this._clampTargetBounds();
      }
    }

    const damp = 1 - Math.exp(-10.5 * safeDt);
    this.yaw = THREE.MathUtils.lerp(this.yaw, this.goalYaw, damp);
    this.pitch = THREE.MathUtils.lerp(this.pitch, this.goalPitch, damp);
    this.fov = THREE.MathUtils.lerp(this.fov, this.goalFov, damp);

    if (this.mode === 'look360') {
      this.pos.lerp(this.goalPos, damp);
      const minY = floorHeightAt(this.pos.x, this.pos.z) + 1.55;
      if (this.pos.y < minY) this.pos.y = minY;
    } else {
      this.target.lerp(this.goalTarget, damp);
      this.dist = THREE.MathUtils.lerp(this.dist, this.goalDist, damp);
    }

    this.applyImmediate();
  }

  applyImmediate() {
    forwardFromAngles(this.yaw, this.pitch, this._fwd);

    if (this.mode === 'look360') {
      this.camera.position.copy(this.pos);
      const lookTarget = this.camera.position.clone().add(this._fwd);
      this.camera.lookAt(lookTarget);
    } else {
      this.camera.position.copy(this.target).addScaledVector(this._fwd, -this.dist);
      const minEyeY = floorHeightAt(this.camera.position.x, this.camera.position.z) + 2.2;
      if (this.camera.position.y < minEyeY) {
        this.camera.position.y = minEyeY;
      }
      this.camera.lookAt(this.target);
    }

    if (Math.abs(this.camera.fov - this.fov) > 0.02) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  getTelemetry() {
    this.camera.getWorldDirection(this._fwd);
    const headingDeg = ((Math.atan2(this._fwd.x, -this._fwd.z) * 180) / Math.PI + 360) % 360;
    const pitchDeg = Math.round(THREE.MathUtils.radToDeg(Math.asin(clamp(this._fwd.y, -1, 1))));
    const altitudeM = Math.round(this.camera.position.y + ASL_OFFSET);
    return {
      headingDeg,
      pitchDeg,
      altitudeM,
      mode: this.mode,
    };
  }
}
