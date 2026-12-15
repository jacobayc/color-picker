import * as THREE from 'three';
import {
  ASL_OFFSET,
  getHeight,
  trailCenterX,
  HIKE_SUMMIT_WAYPOINTS,
  HIKE_OVERLOOK_WAYPOINTS,
} from './terrain.js';
import { OVERLOOK_DECK, SUMMIT_STONE_POS } from './assets.js';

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
  } else if (x >= 18.9 && x <= OVERLOOK_DECK.x - OVERLOOK_DECK.width * 0.5 && Math.abs(z - OVERLOOK_DECK.z) <= 1.45) {
    // Smooth wooden stair ramp up onto the observation deck
    const t = clamp((x - 18.9) / (OVERLOOK_DECK.x - OVERLOOK_DECK.width * 0.5 - 18.9), 0, 1);
    ground = Math.max(ground, THREE.MathUtils.lerp(ground, OVERLOOK_DECK.y, t));
  }
  return ground;
}

function forwardFromAngles(yaw, pitch, out = new THREE.Vector3()) {
  const cp = Math.cos(pitch);
  return out.set(cp * Math.sin(yaw), Math.sin(pitch), -cp * Math.cos(yaw)).normalize();
}

function shortestAngleTarget(current, target) {
  const twoPi = Math.PI * 2;
  let diff = ((target - current) % twoPi + twoPi) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  return current + diff;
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
    dist: 108,
    yaw: deg(24),
    pitch: deg(-25),
    fov: 52,
  },
  trail: {
    mode: 'look360',
    pos: new THREE.Vector3(trailCenterX(-26), floorHeightAt(trailCenterX(-26), -26) + 1.68, -26),
    yaw: deg(10),
    pitch: deg(4),
    fov: 58,
  },
  camp: {
    mode: 'drone',
    target: new THREE.Vector3(-4.5, floorHeightAt(-4.5, 16.5) + 1.25, 16.5),
    dist: 20,
    yaw: deg(32),
    pitch: deg(-18),
    fov: 46,
  },
  campWalk: {
    mode: 'look360',
    pos: new THREE.Vector3(-1.6, floorHeightAt(-1.6, 28.0) + 1.68, 28.0),
    yaw: deg(2),
    pitch: deg(2),
    fov: 60,
  },
};

function buildGroundCurve(waypoints) {
  const pts = waypoints.map(([x, z]) => new THREE.Vector3(x, floorHeightAt(x, z) + 1.68, z));
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.45);
}

export class MountainCameraController {
  constructor(camera, domElement, callbacks = {}) {
    this.camera = camera;
    this.dom = domElement;
    this.onModeChange = typeof callbacks === 'function' ? callbacks : callbacks.onModeChange;
    this.onHikeStateChange = typeof callbacks === 'function' ? null : callbacks.onHikeStateChange;
    this.onDroneTourChange = typeof callbacks === 'function' ? null : callbacks.onDroneTourChange;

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
    this.virtualInput = { forward: false, backward: false, up: false, down: false };
    this.pointers = new Map();
    this.dragMode = null;
    this.lastX = 0;
    this.lastY = 0;
    this.pinchDist = 0;

    this.flight = null;
    this.stepPhase = 0;
    this.bobOffset = 0;

    // Hike Curves (Camp -> Summit Stone, Summit Stone -> Eastern Deck)
    this.hikeCurves = {
      summit: buildGroundCurve(HIKE_SUMMIT_WAYPOINTS),
      overlook: buildGroundCurve(HIKE_OVERLOOK_WAYPOINTS),
    };
    this.autoHike = {
      active: false,
      paused: false,
      arrived: false,
      segment: 'summit',
      progress: 0,
      speedMult: 1,
      lookYawOffset: 0,
      lookPitchOffset: 0,
      baseYaw: 0,
    };

    // Wide Mountain-Range Drone Tour Curve
    this.droneTourCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-90, 155, 85),
        new THREE.Vector3(-145, 195, -160),
        new THREE.Vector3(20, 220, -340),
        new THREE.Vector3(260, 155, -140),
        new THREE.Vector3(340, 115, 95),
        new THREE.Vector3(120, 145, 220),
        new THREE.Vector3(-180, 175, 190),
      ],
      true,
      'centripetal',
      0.5
    );
    this.droneTour = {
      active: false,
      t: 0,
      lookYawOffset: 0,
      lookPitchOffset: 0,
    };

    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._worldUp = new THREE.Vector3(0, 1, 0);
    this._lastEmittedHikeKey = '';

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
        const isPan =
          this.mode === 'drone' &&
          !this.droneTour.active &&
          (e.button === 2 || e.button === 1 || e.shiftKey);
        this.dragMode = isPan ? 'pan' : 'look';
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.lastX = (pts[0].x + pts[1].x) * 0.5;
        this.lastY = (pts[0].y + pts[1].y) * 0.5;
        this.dragMode = this.mode === 'drone' && !this.droneTour.active ? 'pinchPan' : 'pinch';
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

        if (this.autoHike.active && !this.autoHike.arrived) {
          this.autoHike.lookYawOffset -= dx * 0.0042;
          this.autoHike.lookPitchOffset = clamp(this.autoHike.lookPitchOffset + dy * 0.0040, deg(-80), deg(78));
        } else if (this.droneTour.active) {
          this.droneTour.lookYawOffset -= dx * 0.0042;
          this.droneTour.lookPitchOffset = clamp(this.droneTour.lookPitchOffset + dy * 0.0040, deg(-55), deg(65));
        } else if (this.mode === 'look360') {
          this.goalYaw -= dx * 0.0042;
          this.goalPitch = clamp(this.goalPitch + dy * 0.0040, deg(-82), deg(80));
        } else if (this.dragMode === 'pan') {
          this._panTarget(dx, dy);
        } else {
          this.goalYaw += dx * 0.0048;
          this.goalPitch = clamp(this.goalPitch - dy * 0.0044, deg(-85), deg(28));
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

        if (this.mode === 'drone' && !this.droneTour.active) {
          this.goalDist = clamp(this.goalDist * (1 - dd * 0.004), 6, 650);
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
        if (this.mode === 'look360' || this.droneTour.active) {
          this.goalFov = clamp(this.goalFov + e.deltaY * 0.025, 24, 72);
        } else {
          const factor = Math.exp(e.deltaY * 0.0011);
          this.goalDist = clamp(this.goalDist * factor, 6, 650);
        }
      },
      { passive: false }
    );

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      this.keys.add(e.code);
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        this.flight = null;
        if (this.autoHike.active) this.stopAutoHike();
        if (this.droneTour.active) this.stopDroneTour();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.virtualInput.forward = false;
      this.virtualInput.backward = false;
      this.virtualInput.up = false;
      this.virtualInput.down = false;
    });
  }

  setVirtualInput(action, active) {
    if (action in this.virtualInput) {
      this.virtualInput[action] = Boolean(active);
      if (active) {
        this.flight = null;
        if (this.autoHike.active) this.stopAutoHike();
        if (this.droneTour.active) this.stopDroneTour();
      }
    }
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
    this.goalTarget.x = clamp(this.goalTarget.x, -1550, 1550);
    this.goalTarget.z = clamp(this.goalTarget.z, -1550, 1550);
    this.goalTarget.y = clamp(this.goalTarget.y, -90, 520);
  }

  setMode(newMode) {
    if (newMode === this.mode && !this.autoHike.active && !this.droneTour.active) return;
    this.flight = null;
    if (this.autoHike.active) this.stopAutoHike();
    if (this.droneTour.active) this.stopDroneTour();

    if (newMode === 'drone') {
      forwardFromAngles(this.yaw, this.pitch, this._fwd);
      this.dist = clamp(this.dist || 42, 12, 140);
      this.goalDist = this.dist;
      this.target.copy(this.pos).addScaledVector(this._fwd, this.dist);
      this.goalTarget.copy(this.target);
      this.goalPitch = clamp(this.pitch, deg(-85), deg(28));
      this.pitch = this.goalPitch;
      this.goalFov = 52;
    } else {
      const eye = this.camera.position.clone();
      const minY = floorHeightAt(eye.x, eye.z) + 1.68;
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
    if (this.autoHike.active) this.stopAutoHike();
    if (this.droneTour.active) this.stopDroneTour();

    const targetYaw = shortestAngleTarget(this.yaw, preset.yaw);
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

  // ---------------------------------------------------------------------------
  // AUTO-HIKE (야영지 -> 정상석 -> 전망대)
  // ---------------------------------------------------------------------------
  startAutoHike(segment = 'summit') {
    this.flight = null;
    if (this.droneTour.active) this.stopDroneTour();

    if (this.mode !== 'look360') {
      this.mode = 'look360';
      if (this.onModeChange) this.onModeChange('look360');
    }

    const curve = this.hikeCurves[segment] || this.hikeCurves.summit;
    const p0 = curve.getPointAt(0);
    const t0 = curve.getTangentAt(0);
    const startYaw = Math.atan2(t0.x, -t0.z);

    this.autoHike.active = true;
    this.autoHike.paused = false;
    this.autoHike.arrived = false;
    this.autoHike.segment = segment;
    this.autoHike.progress = 0;
    this.autoHike.lookYawOffset = 0;
    this.autoHike.lookPitchOffset = 0;
    this.autoHike.baseYaw = startYaw;
    this.stepPhase = 0;
    this.bobOffset = 0;

    this.pos.copy(p0);
    this.goalPos.copy(p0);
    this.yaw = startYaw;
    this.goalYaw = startYaw;
    this.pitch = deg(2);
    this.goalPitch = deg(2);
    this.goalFov = 60;

    this.applyImmediate();
    this._emitHikeState(true);
  }

  toggleAutoHikePause() {
    if (!this.autoHike.active) return;
    if (this.autoHike.arrived) {
      this.startAutoHike(this.autoHike.segment);
      return;
    }
    this.autoHike.paused = !this.autoHike.paused;
    this._emitHikeState(true);
  }

  setAutoHikeSpeed(mult) {
    this.autoHike.speedMult = mult === 2 ? 2 : 1;
    if (this.autoHike.active) this._emitHikeState(true);
  }

  stopAutoHike() {
    if (!this.autoHike.active) return;
    this.autoHike.active = false;
    this.autoHike.paused = false;
    this.autoHike.arrived = false;
    this.bobOffset = 0;
    this.goalPos.copy(this.pos);
    this.goalYaw = this.yaw;
    this.goalPitch = this.pitch;
    this._emitHikeState(true);
  }

  _getHikeStageLabel() {
    const p = this.autoHike.progress;
    if (this.autoHike.segment === 'overlook') {
      if (this.autoHike.arrived || p >= 0.995) return '동해·운해 전망대 도착!';
      if (p < 0.65) return '동해 전망대로 이동 중';
      return '전망대 계단 오르는 중';
    }
    if (this.autoHike.arrived || p >= 0.995) return '선자령 정상석 도착!';
    if (p < 0.25) return '야영지 출발';
    if (p < 0.62) return '설원 능선길 오르는 중';
    if (p < 0.88) return '정상 갈림길 통과';
    return '선자령 정상석 접근 중';
  }

  _emitHikeState(force = false) {
    if (!this.onHikeStateChange) return;
    const pct = Math.round(this.autoHike.progress * 100);
    const label = this._getHikeStageLabel();
    const key = `${this.autoHike.active}|${this.autoHike.paused}|${this.autoHike.arrived}|${this.autoHike.segment}|${this.autoHike.speedMult}|${pct}|${label}`;
    if (!force && key === this._lastEmittedHikeKey) return;
    this._lastEmittedHikeKey = key;
    this.onHikeStateChange({
      active: this.autoHike.active,
      paused: this.autoHike.paused,
      arrived: this.autoHike.arrived,
      segment: this.autoHike.segment,
      progress: this.autoHike.progress,
      speedMult: this.autoHike.speedMult,
      stageLabel: label,
    });
  }

  // ---------------------------------------------------------------------------
  // WIDE MOUNTAIN-RANGE DRONE TOUR (산맥 투어)
  // ---------------------------------------------------------------------------
  startDroneTour() {
    this.flight = null;
    if (this.autoHike.active) this.stopAutoHike();

    if (this.mode !== 'drone') {
      this.mode = 'drone';
      if (this.onModeChange) this.onModeChange('drone');
    }

    this.droneTour.active = true;
    this.droneTour.t = 0;
    this.droneTour.lookYawOffset = 0;
    this.droneTour.lookPitchOffset = 0;
    this.goalFov = 54;
    if (this.onDroneTourChange) this.onDroneTourChange(true);
  }

  stopDroneTour() {
    if (!this.droneTour.active) return;
    this.droneTour.active = false;
    this.goalTarget.copy(this.target);
    this.goalDist = this.dist;
    this.goalYaw = this.yaw;
    this.goalPitch = this.pitch;
    if (this.onDroneTourChange) this.onDroneTourChange(false);
  }

  toggleDroneTour() {
    if (this.droneTour.active) {
      this.stopDroneTour();
    } else {
      this.startDroneTour();
    }
  }

  // ---------------------------------------------------------------------------
  // UPDATE LOOP
  // ---------------------------------------------------------------------------
  update(dt) {
    const safeDt = Math.min(dt, 0.05);
    const damp = 1 - Math.exp(-10.5 * safeDt);

    if (this.flight) {
      const f = this.flight;
      f.elapsed += Math.min(dt, 0.25);
      const raw = clamp(f.elapsed / f.duration, 0, 1);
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

    // 1. Auto-Hike Progression
    if (this.autoHike.active) {
      const curve = this.hikeCurves[this.autoHike.segment] || this.hikeCurves.summit;
      const totalLen = Math.max(1, curve.getLength());
      const stepDt = Math.min(dt, 0.12);

      if (!this.autoHike.paused && !this.autoHike.arrived) {
        const speedMps = 3.4 * this.autoHike.speedMult;
        this.autoHike.progress = clamp(this.autoHike.progress + (speedMps * stepDt) / totalLen, 0, 1);
        this.stepPhase += stepDt * 7.8 * this.autoHike.speedMult;
        this.bobOffset = Math.sin(this.stepPhase) * 0.042;

        const pt = curve.getPointAt(this.autoHike.progress);
        const tang = curve.getTangentAt(this.autoHike.progress);
        this.pos.set(pt.x, floorHeightAt(pt.x, pt.z) + 1.68 + this.bobOffset, pt.z);
        this.goalPos.copy(this.pos);

        let targetBaseYaw = Math.atan2(tang.x, -tang.z);
        let targetBasePitch = clamp(Math.asin(clamp(tang.y, -0.5, 0.5)) * 0.55, deg(-15), deg(16));

        if (this.autoHike.segment === 'summit' && this.autoHike.progress > 0.84) {
          const blend = THREE.MathUtils.smoothstep(this.autoHike.progress, 0.84, 1.0);
          const dxS = SUMMIT_STONE_POS.x - this.pos.x;
          const dzS = SUMMIT_STONE_POS.z - this.pos.z;
          const stoneYaw = Math.atan2(dxS, -dzS);
          const unwrappedStone = shortestAngleTarget(targetBaseYaw, stoneYaw);
          targetBaseYaw = THREE.MathUtils.lerp(targetBaseYaw, unwrappedStone, blend);
          targetBasePitch = THREE.MathUtils.lerp(targetBasePitch, deg(2), blend);
          this.autoHike.lookYawOffset = THREE.MathUtils.lerp(this.autoHike.lookYawOffset, 0, blend * 0.25);
          this.autoHike.lookPitchOffset = THREE.MathUtils.lerp(this.autoHike.lookPitchOffset, 0, blend * 0.25);
        } else if (this.autoHike.segment === 'overlook' && this.autoHike.progress > 0.78) {
          const blend = THREE.MathUtils.smoothstep(this.autoHike.progress, 0.78, 1.0);
          const unwrappedEast = shortestAngleTarget(targetBaseYaw, deg(102));
          targetBaseYaw = THREE.MathUtils.lerp(targetBaseYaw, unwrappedEast, blend);
          targetBasePitch = THREE.MathUtils.lerp(targetBasePitch, deg(-14), blend);
          this.autoHike.lookYawOffset = THREE.MathUtils.lerp(this.autoHike.lookYawOffset, 0, blend * 0.25);
          this.autoHike.lookPitchOffset = THREE.MathUtils.lerp(this.autoHike.lookPitchOffset, 0, blend * 0.25);
        }

        const nextUnwrapped = shortestAngleTarget(this.autoHike.baseYaw, targetBaseYaw);
        this.autoHike.baseYaw = THREE.MathUtils.lerp(this.autoHike.baseYaw, nextUnwrapped, 1 - Math.exp(-6.0 * stepDt));
        this.goalYaw = this.autoHike.baseYaw + this.autoHike.lookYawOffset;
        this.goalPitch = clamp(targetBasePitch + this.autoHike.lookPitchOffset, deg(-82), deg(80));

        if (this.autoHike.progress >= 1) {
          this.autoHike.arrived = true;
          this.bobOffset = 0;
          this.pos.y = floorHeightAt(this.pos.x, this.pos.z) + 1.68;
          this.goalPos.copy(this.pos);
        }
        this._emitHikeState(false);
      } else {
        // Paused or arrived: free 360° look around
        this.bobOffset = THREE.MathUtils.lerp(this.bobOffset, 0, damp);
      }

      this.yaw = THREE.MathUtils.lerp(this.yaw, this.goalYaw, damp);
      this.pitch = THREE.MathUtils.lerp(this.pitch, this.goalPitch, damp);
      this.fov = THREE.MathUtils.lerp(this.fov, this.goalFov, damp);
      this.applyImmediate();
      return;
    }

    // 2. Wide Mountain-Range Drone Tour
    if (this.droneTour.active) {
      const tourDt = Math.min(dt, 0.12);
      this.droneTour.t = (this.droneTour.t + tourDt / 52.0) % 1.0;
      const tourPos = this.droneTourCurve.getPointAt(this.droneTour.t);
      const tourTang = this.droneTourCurve.getTangentAt(this.droneTour.t);

      const centerFocus = new THREE.Vector3(12, 76, -35);
      const toCenter = centerFocus.clone().sub(tourPos).normalize();
      const lookVec = toCenter.lerp(tourTang, 0.25).normalize();

      const baseYaw = Math.atan2(lookVec.x, -lookVec.z);
      const basePitch = clamp(Math.asin(clamp(lookVec.y, -0.8, 0.5)), deg(-55), deg(15));

      this.goalYaw = shortestAngleTarget(this.yaw, baseYaw + this.droneTour.lookYawOffset);
      this.goalPitch = clamp(basePitch + this.droneTour.lookPitchOffset, deg(-82), deg(32));

      this.yaw = THREE.MathUtils.lerp(this.yaw, this.goalYaw, 1 - Math.exp(-5.0 * tourDt));
      this.pitch = THREE.MathUtils.lerp(this.pitch, this.goalPitch, 1 - Math.exp(-5.0 * tourDt));
      this.fov = THREE.MathUtils.lerp(this.fov, this.goalFov, damp);

      forwardFromAngles(this.yaw, this.pitch, this._fwd);
      this.dist = 120;
      this.goalDist = 120;
      this.target.copy(tourPos).addScaledVector(this._fwd, this.dist);
      this.goalTarget.copy(this.target);

      this.applyImmediate();
      return;
    }

    // 3. Manual Movement (WASD / Arrows / Q / E + On-Screen Virtual Controls)
    const fast = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 2.8 : 1.0;
    const moveForward =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.virtualInput.forward ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.virtualInput.backward ? 1 : 0);
    const moveRight =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const moveUp =
      (this.keys.has('KeyE') || this.virtualInput.up ? 1 : 0) -
      (this.keys.has('KeyQ') || this.virtualInput.down ? 1 : 0);

    if (moveForward !== 0 || moveRight !== 0 || moveUp !== 0) {
      const horizFwd = new THREE.Vector3(Math.sin(this.goalYaw), 0, -Math.cos(this.goalYaw));
      const horizRight = new THREE.Vector3(Math.cos(this.goalYaw), 0, Math.sin(this.goalYaw));

      if (this.mode === 'look360') {
        const speed = 8.5 * fast * safeDt;
        this.goalPos.addScaledVector(horizFwd, moveForward * speed);
        this.goalPos.addScaledVector(horizRight, moveRight * speed);
        this.goalPos.x = clamp(this.goalPos.x, -750, 750);
        this.goalPos.z = clamp(this.goalPos.z, -750, 750);
        this.stepPhase += safeDt * 7.8 * (fast > 1 ? 1.5 : 1.0);
        this.bobOffset = Math.sin(this.stepPhase) * 0.035;
        this.goalPos.y = floorHeightAt(this.goalPos.x, this.goalPos.z) + 1.68 + this.bobOffset;
      } else {
        const speed = Math.min(380.0, Math.max(24.0, this.goalDist * 0.95)) * fast * safeDt;
        this.goalTarget.addScaledVector(horizFwd, moveForward * speed);
        this.goalTarget.addScaledVector(horizRight, moveRight * speed);
        this.goalTarget.y += moveUp * speed * 0.78;
        this._clampTargetBounds();
      }
    } else if (this.mode === 'look360') {
      this.bobOffset = THREE.MathUtils.lerp(this.bobOffset, 0, damp);
      this.goalPos.y = floorHeightAt(this.goalPos.x, this.goalPos.z) + 1.68;
    }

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
