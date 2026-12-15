import * as THREE from 'three';
import {
  ASL_OFFSET,
  getHeight,
  trailCenterX,
  HIKE_SUMMIT_WAYPOINTS,
  HIKE_FULL_COURSE_WAYPOINTS,
} from './terrain.js';
import { SAEBONG_DECK, SUMMIT_STONE_POS } from './assets.js';

function deg(d) {
  return THREE.MathUtils.degToRad(d);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function floorHeightAt(x, z) {
  let ground = getHeight(x, z);
  const halfW = SAEBONG_DECK.width * 0.5 + 0.15;
  const halfD = SAEBONG_DECK.depth * 0.5 + 0.15;
  if (Math.abs(x - SAEBONG_DECK.x) <= halfW && Math.abs(z - SAEBONG_DECK.z) <= halfD) {
    ground = Math.max(ground, SAEBONG_DECK.y);
  } else if (x >= 19.2 && x <= SAEBONG_DECK.x - SAEBONG_DECK.width * 0.5 && Math.abs(z - SAEBONG_DECK.z) <= 1.45) {
    // Smooth western stair ramp up onto the Saebong observation deck
    const t = clamp((x - 19.2) / (SAEBONG_DECK.x - SAEBONG_DECK.width * 0.5 - 19.2), 0, 1);
    ground = Math.max(ground, THREE.MathUtils.lerp(ground, SAEBONG_DECK.y, t));
  }
  return ground;
}

function forwardFromAngles(yaw, pitch, out = new THREE.Vector3()) {
  const cp = Math.cos(pitch);
  return out.set(cp * Math.sin(yaw), Math.sin(pitch), -cp * Math.cos(yaw)).normalize();
}

function dronePosFromLook(target, dist, yaw, pitch) {
  return target.clone().addScaledVector(forwardFromAngles(yaw, pitch), -dist);
}

function shortestAngleTarget(current, target) {
  const twoPi = Math.PI * 2;
  let diff = ((target - current) % twoPi + twoPi) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  return current + diff;
}

export const VIEW_PRESETS = {
  summit: {
    mode: 'look360',
    pos: new THREE.Vector3(4.0, floorHeightAt(4.0, -310.2) + 1.68, -310.2),
    yaw: deg(0),
    pitch: deg(6),
    fov: 54,
  },
  snowTrail: {
    mode: 'look360',
    pos: new THREE.Vector3(trailCenterX(-188), floorHeightAt(trailCenterX(-188), -188) + 1.68, -188.0),
    yaw: Math.atan2(trailCenterX(-212) - trailCenterX(-188), 24),
    pitch: deg(2),
    fov: 58,
  },
  forestRoad: {
    mode: 'look360',
    pos: new THREE.Vector3(trailCenterX(230), floorHeightAt(trailCenterX(230), 230) + 1.68, 230.0),
    yaw: deg(-3),
    pitch: deg(4),
    fov: 58,
  },
  valley: {
    mode: 'drone',
    pos: dronePosFromLook(new THREE.Vector3(108, 24, 92), 126, deg(94), deg(-34)),
    yaw: deg(94),
    pitch: deg(-34),
    fov: 56,
  },
  drone: {
    mode: 'drone',
    pos: dronePosFromLook(new THREE.Vector3(0, 82, -85), 240, deg(24), deg(-20)),
    yaw: deg(24),
    pitch: deg(-20),
    fov: 52,
  },
  camp: {
    mode: 'drone',
    pos: dronePosFromLook(new THREE.Vector3(-8, floorHeightAt(-8, 12) + 1.5, 12), 42, deg(28), deg(-24)),
    yaw: deg(28),
    pitch: deg(-24),
    fov: 50,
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
    this.yaw = VIEW_PRESETS.summit.yaw;
    this.pitch = VIEW_PRESETS.summit.pitch;
    this.fov = VIEW_PRESETS.summit.fov;
    this.pos = VIEW_PRESETS.summit.pos.clone();

    this.goalYaw = this.yaw;
    this.goalPitch = this.pitch;
    this.goalFov = this.fov;
    this.goalPos = this.pos.clone();

    this.bodyYaw = this.yaw;
    this.walkBlend = 0;

    this.droneRoll = 0;
    this.droneSpeedMps = 0;
    this.droneThrottle = 0;
    this.droneClimbing = false;
    this.hoverTime = 0;
    this._prevPos = this.pos.clone();
    this._prevYaw = this.yaw;

    this.keys = new Set();
    this.virtualInput = { up: false, down: false };
    this.joystickInput = { x: 0, y: 0 };
    this.pointers = new Map();
    this.dragMode = null;
    this.lastX = 0;
    this.lastY = 0;
    this.pinchDist = 0;
    this.lookControlMode = 'direct'; // 'direct' (FPS/game) | 'drag' (panorama grab)

    this.flight = null;
    this.stepPhase = 0;
    this.bobOffset = 0;

    // Hike Curves (Parkji -> Summit Stone ~355m, Full Daegwallyeong Forest Road -> Summit Stone ~590m)
    this.hikeCurves = {
      summit: buildGroundCurve(HIKE_SUMMIT_WAYPOINTS),
      full: buildGroundCurve(HIKE_FULL_COURSE_WAYPOINTS),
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
        new THREE.Vector3(-115, 175, 225),
        new THREE.Vector3(-165, 210, -160),
        new THREE.Vector3(15, 240, -420),
        new THREE.Vector3(260, 165, -210),
        new THREE.Vector3(345, 130, 115),
        new THREE.Vector3(120, 160, 260),
        new THREE.Vector3(-180, 185, 240),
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
    this._lookGoal = new THREE.Vector3();
    this._centerFocus = new THREE.Vector3(4, 80, -85);
    this._toCenter = new THREE.Vector3();
    this._lastEmittedHikeKey = '';

    this._bindEvents();
    this.applyImmediate();
  }

  setLookControlMode(mode) {
    this.lookControlMode = mode === 'drag' ? 'drag' : 'direct';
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

        const lookSign = this.lookControlMode === 'drag' ? -1 : 1;
        const dYaw = dx * 0.0042 * lookSign;
        const dPitch = -dy * 0.0040 * lookSign;

        if (this.autoHike.active && !this.autoHike.arrived) {
          this.autoHike.lookYawOffset += dYaw;
          this.autoHike.lookPitchOffset = clamp(this.autoHike.lookPitchOffset + dPitch, deg(-85), deg(78));
        } else if (this.droneTour.active) {
          this.droneTour.lookYawOffset += dYaw;
          this.droneTour.lookPitchOffset = clamp(this.droneTour.lookPitchOffset + dPitch, deg(-55), deg(65));
        } else if (this.mode === 'look360') {
          this.goalYaw += dYaw;
          this.goalPitch = clamp(this.goalPitch + dPitch, deg(-85), deg(80));
        } else if (this.dragMode === 'pan') {
          this._panPosition(dx, dy);
        } else {
          // Direct or grab look rotation in free-fly drone mode
          this.goalYaw += dYaw;
          this.goalPitch = clamp(this.goalPitch + dPitch, deg(-85), deg(50));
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
          const agl = Math.max(8, this.goalPos.y - floorHeightAt(this.goalPos.x, this.goalPos.z));
          const step = dd * clamp(agl * 0.006, 0.12, 1.4);
          forwardFromAngles(this.goalYaw, this.goalPitch, this._fwd);
          this.goalPos.addScaledVector(this._fwd, step);
          this._panPosition(dx, dy);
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
        } else if (e.deltaY !== 0) {
          // Scroll up flies forward along gaze; scroll down backs up
          const agl = Math.max(8, this.goalPos.y - floorHeightAt(this.goalPos.x, this.goalPos.z));
          const mag = clamp(agl * 0.16, 4.5, 42) * Math.min(2.0, Math.abs(e.deltaY) / 100);
          const dir = -Math.sign(e.deltaY);
          forwardFromAngles(this.goalYaw, this.goalPitch, this._fwd);
          this.goalPos.addScaledVector(this._fwd, dir * mag);
          this._clampDroneBounds();
        }
      },
      { passive: false }
    );

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      if (
        ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)
      ) {
        this.flight = null;
        if (this.autoHike.active) this.stopAutoHike();
        if (this.droneTour.active) this.stopDroneTour();
      } else if (this.mode === 'drone' && ['KeyQ', 'KeyE', 'KeyC', 'Space'].includes(e.code)) {
        this.flight = null;
        if (this.droneTour.active) this.stopDroneTour();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.virtualInput.up = false;
      this.virtualInput.down = false;
      this.joystickInput.x = 0;
      this.joystickInput.y = 0;
    });
  }

  setVirtualInput(action, active) {
    if (action in this.virtualInput) {
      this.virtualInput[action] = Boolean(active);
      if (active) {
        this.flight = null;
        if (this.droneTour.active) this.stopDroneTour();
      }
    }
  }

  setJoystickInput(x, y) {
    const cx = clamp(x, -1, 1);
    const cy = clamp(y, -1, 1);
    this.joystickInput.x = cx;
    this.joystickInput.y = cy;
    if (Math.hypot(cx, cy) > 0.06) {
      this.flight = null;
      if (this.autoHike.active) this.stopAutoHike();
      if (this.droneTour.active) this.stopDroneTour();
    }
  }

  _panPosition(dx, dy) {
    forwardFromAngles(this.goalYaw, this.goalPitch, this._fwd);
    this._right.crossVectors(this._fwd, this._worldUp).normalize();
    this._up.crossVectors(this._right, this._fwd).normalize();
    const agl = Math.max(8, this.goalPos.y - floorHeightAt(this.goalPos.x, this.goalPos.z));
    const panScale = clamp(agl * 0.0022, 0.035, 0.75);
    this.goalPos.addScaledVector(this._right, -dx * panScale);
    this.goalPos.addScaledVector(this._up, dy * panScale);
    this._clampDroneBounds();
  }

  _clampDroneBounds() {
    this.goalPos.x = clamp(this.goalPos.x, -1600, 1600);
    this.goalPos.z = clamp(this.goalPos.z, -1600, 1600);
    const minY = floorHeightAt(this.goalPos.x, this.goalPos.z) + 2.5;
    this.goalPos.y = clamp(this.goalPos.y, minY, 580);
  }

  setMode(newMode) {
    if (newMode === this.mode && !this.autoHike.active && !this.droneTour.active) return;
    this.flight = null;
    if (this.autoHike.active) this.stopAutoHike();
    if (this.droneTour.active) this.stopDroneTour();

    const startState = {
      pos: this.pos.clone(),
      yaw: this.yaw,
      pitch: this.pitch,
      fov: this.fov,
    };

    const endPos = this.pos.clone();
    let endPitch;
    let endFov;
    let duration;

    if (newMode === 'drone') {
      const hx = Math.sin(this.yaw);
      const hz = -Math.cos(this.yaw);
      endPos.x = clamp(this.pos.x - hx * 18, -1600, 1600);
      endPos.z = clamp(this.pos.z - hz * 18, -1600, 1600);
      const ground = floorHeightAt(endPos.x, endPos.z);
      endPos.y = clamp(Math.max(this.pos.y + 22, ground + 24), ground + 2.5, 580);
      endPitch = deg(-22);
      endFov = 52;
      duration = 0.65;
    } else {
      endPos.x = clamp(this.pos.x, -740, 740);
      endPos.z = clamp(this.pos.z, -740, 740);
      endPos.y = floorHeightAt(endPos.x, endPos.z) + 1.68;
      endPitch = deg(0);
      endFov = 58;
      duration = 0.75;
      this.bodyYaw = this.yaw;
      this.walkBlend = 0;
    }

    this.mode = newMode;
    if (this.onModeChange) this.onModeChange(newMode);

    this.flight = {
      elapsed: 0,
      duration,
      startPos: startState.pos,
      endPos,
      startYaw: startState.yaw,
      endYaw: startState.yaw,
      startPitch: startState.pitch,
      endPitch,
      startFov: startState.fov,
      endFov,
    };
  }

  goToView(name) {
    const preset = VIEW_PRESETS[name];
    if (!preset) return;
    if (this.autoHike.active) this.stopAutoHike();
    if (this.droneTour.active) this.stopDroneTour();

    const targetYaw = shortestAngleTarget(this.yaw, preset.yaw);
    const startState = {
      pos: this.camera.position.clone(),
      yaw: this.yaw,
      pitch: this.pitch,
      fov: this.fov,
    };

    if (preset.mode !== this.mode) {
      this.mode = preset.mode;
      if (this.onModeChange) this.onModeChange(preset.mode);
    }
    this.bodyYaw = targetYaw;
    this.walkBlend = 0;

    this.flight = {
      elapsed: 0,
      duration: 1.05,
      startPos: startState.pos,
      endPos: preset.pos.clone(),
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
    this.bodyYaw = startYaw;
    this.walkBlend = 1;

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
    this.autoHike.speedMult = mult === 4 ? 4 : mult === 2 ? 2 : 1;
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
    if (this.autoHike.segment === 'full') {
      if (this.autoHike.arrived || p >= 0.995) return '선자령 정상석 (1,157m) 도착!';
      if (p < 0.16) return '대관령 전나무 숲길 통과 중';
      if (p < 0.30) return 'KT송신소 · 새봉 갈림길 지나가는 중';
      if (p < 0.44) return '백패킹 박지 통과 중';
      if (p < 0.62) return '풍력발전기 바람의 언덕 지나가는 중';
      if (p < 0.93) return '겨울 관목 눈길 등산로 걷는 중';
      return '선자령 정상석 접근 중';
    }
    if (this.autoHike.arrived || p >= 0.995) return '선자령 정상석 (1,157m) 도착!';
    if (p < 0.15) return '백패킹 박지 출발';
    if (p < 0.38) return '풍력발전기 설원 능선 오르는 중';
    if (p < 0.88) return '겨울 관목 눈길 등산로 걷는 중';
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
    this.goalPos.copy(this.pos);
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

      this.pos.lerpVectors(f.startPos, f.endPos, t);
      this.yaw = THREE.MathUtils.lerp(f.startYaw, f.endYaw, t);
      this.pitch = THREE.MathUtils.lerp(f.startPitch, f.endPitch, t);
      this.fov = THREE.MathUtils.lerp(f.startFov, f.endFov, t);

      this.goalPos.copy(this.pos);
      this.goalYaw = this.yaw;
      this.goalPitch = this.pitch;
      this.goalFov = this.fov;
      this.bodyYaw = this.yaw;

      if (raw >= 1) this.flight = null;
      this.applyImmediate();
      return;
    }

    // 1. Auto-Hike Progression
    if (this.autoHike.active) {
      const curve = this.hikeCurves[this.autoHike.segment] || this.hikeCurves.summit;
      const totalLen = Math.max(1, curve.getLength());
      const stepDt = Math.min(dt, 0.12);
      const activelyWalking = !this.autoHike.paused && !this.autoHike.arrived;

      if (activelyWalking) {
        const baseSpeed = this.autoHike.segment === 'full' ? 7.2 : 5.5;
        const speedMps = baseSpeed * this.autoHike.speedMult;
        this.autoHike.progress = clamp(this.autoHike.progress + (speedMps * stepDt) / totalLen, 0, 1);
        this.stepPhase += stepDt * 7.8 * this.autoHike.speedMult;
        this.bobOffset = Math.sin(this.stepPhase) * 0.042;

        const pt = curve.getPointAt(this.autoHike.progress);
        const tang = curve.getTangentAt(this.autoHike.progress);
        this.pos.set(pt.x, floorHeightAt(pt.x, pt.z) + 1.68 + this.bobOffset, pt.z);
        this.goalPos.copy(this.pos);

        let targetBaseYaw = Math.atan2(tang.x, -tang.z);
        let targetBasePitch = clamp(Math.asin(clamp(tang.y, -0.5, 0.5)) * 0.55, deg(-15), deg(16));

        const blendStart = this.autoHike.segment === 'full' ? 0.94 : 0.90;
        if (this.autoHike.progress > blendStart) {
          const blend = THREE.MathUtils.smoothstep(this.autoHike.progress, blendStart, 1.0);
          const dxS = SUMMIT_STONE_POS.x - this.pos.x;
          const dzS = SUMMIT_STONE_POS.z - this.pos.z;
          const stoneYaw = Math.atan2(dxS, -dzS);
          const unwrappedStone = shortestAngleTarget(targetBaseYaw, stoneYaw);
          targetBaseYaw = THREE.MathUtils.lerp(targetBaseYaw, unwrappedStone, blend);
          targetBasePitch = THREE.MathUtils.lerp(targetBasePitch, deg(6), blend);
          this.autoHike.lookYawOffset = THREE.MathUtils.lerp(this.autoHike.lookYawOffset, 0, blend * 0.25);
          this.autoHike.lookPitchOffset = THREE.MathUtils.lerp(this.autoHike.lookPitchOffset, 0, blend * 0.25);
        }

        const nextUnwrapped = shortestAngleTarget(this.autoHike.baseYaw, targetBaseYaw);
        this.autoHike.baseYaw = THREE.MathUtils.lerp(this.autoHike.baseYaw, nextUnwrapped, 1 - Math.exp(-6.0 * stepDt));
        this.goalYaw = this.autoHike.baseYaw + this.autoHike.lookYawOffset;
        this.goalPitch = clamp(targetBasePitch + this.autoHike.lookPitchOffset, deg(-85), deg(80));

        const targetBody = shortestAngleTarget(this.bodyYaw, this.autoHike.baseYaw);
        this.bodyYaw = THREE.MathUtils.lerp(this.bodyYaw, targetBody, 1 - Math.exp(-8 * stepDt));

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
        this._updateIdleBodyYaw(safeDt);
      }

      this.walkBlend = THREE.MathUtils.lerp(this.walkBlend, activelyWalking ? 1 : 0, 1 - Math.exp(-10 * safeDt));
      this.yaw = THREE.MathUtils.lerp(this.yaw, this.goalYaw, damp);
      this.pitch = THREE.MathUtils.lerp(this.pitch, this.goalPitch, damp);
      this.fov = THREE.MathUtils.lerp(this.fov, this.goalFov, damp);
      this.applyImmediate();
      return;
    }

    // 2. Wide Mountain-Range Drone Tour
    if (this.droneTour.active) {
      const tourDt = Math.min(dt, 0.12);
      this.hoverTime += tourDt;
      this.droneTour.t = (this.droneTour.t + tourDt / 60.0) % 1.0;
      const tourPos = this.droneTourCurve.getPointAt(this.droneTour.t);
      const tourTang = this.droneTourCurve.getTangentAt(this.droneTour.t);

      this._toCenter.copy(this._centerFocus).sub(tourPos).normalize();
      const lookVec = this._toCenter.lerp(tourTang, 0.25).normalize();

      const baseYaw = Math.atan2(lookVec.x, -lookVec.z);
      const basePitch = clamp(Math.asin(clamp(lookVec.y, -0.8, 0.5)), deg(-55), deg(15));

      this.goalYaw = shortestAngleTarget(this.yaw, baseYaw + this.droneTour.lookYawOffset);
      this.goalPitch = clamp(basePitch + this.droneTour.lookPitchOffset, deg(-82), deg(32));

      this.pos.copy(tourPos);
      this.goalPos.copy(tourPos);
      this.yaw = THREE.MathUtils.lerp(this.yaw, this.goalYaw, 1 - Math.exp(-5.0 * tourDt));
      this.pitch = THREE.MathUtils.lerp(this.pitch, this.goalPitch, 1 - Math.exp(-5.0 * tourDt));
      this.fov = THREE.MathUtils.lerp(this.fov, this.goalFov, damp);
      this.walkBlend = 0;

      const moved = this.pos.distanceTo(this._prevPos);
      const rawSpd = moved / Math.max(0.008, tourDt);
      this.droneSpeedMps = THREE.MathUtils.lerp(this.droneSpeedMps, rawSpd, 1 - Math.exp(-6 * tourDt));
      this.droneThrottle = THREE.MathUtils.lerp(this.droneThrottle, clamp(rawSpd / 45, 0.22, 0.85), 1 - Math.exp(-5 * tourDt));
      this.droneClimbing = false;
      const targetRoll = clamp(-(this.goalYaw - this.yaw) * 0.28, -0.06, 0.06);
      this.droneRoll = THREE.MathUtils.lerp(this.droneRoll, targetRoll, 1 - Math.exp(-6 * tourDt));
      this._prevPos.copy(this.pos);
      this._prevYaw = this.yaw;

      this.applyImmediate();
      return;
    }

    this.hoverTime += safeDt;

    // 3. Manual Movement (WASD / Arrows / Q-E-Space-C + Mobile Joystick)
    const isShift = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const keyFwd =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const keyRight =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    let moveForward = clamp(keyFwd + this.joystickInput.y, -1, 1);
    let moveRight = clamp(keyRight + this.joystickInput.x, -1, 1);
    const moveMag = Math.hypot(moveForward, moveRight);
    if (moveMag > 1) {
      moveForward /= moveMag;
      moveRight /= moveMag;
    }
    const moveStrength = Math.min(1, moveMag);

    const moveUp =
      (this.keys.has('KeyE') || this.keys.has('Space') || this.virtualInput.up ? 1 : 0) -
      (this.keys.has('KeyQ') || this.keys.has('KeyC') || this.virtualInput.down ? 1 : 0);

    let isWalking = false;

    if (moveStrength > 0.02 || moveUp !== 0) {
      const horizFwdX = Math.sin(this.goalYaw);
      const horizFwdZ = -Math.cos(this.goalYaw);
      const horizRightX = Math.cos(this.goalYaw);
      const horizRightZ = Math.sin(this.goalYaw);

      const wx = horizFwdX * moveForward + horizRightX * moveRight;
      const wz = horizFwdZ * moveForward + horizRightZ * moveRight;

      if (this.mode === 'look360') {
        if (moveStrength > 0.02) {
          isWalking = true;
          const fastWalk = isShift ? 2.2 : 1.0;
          const speed = 8.5 * fastWalk * safeDt;
          this.goalPos.x = clamp(this.goalPos.x + wx * speed, -750, 750);
          this.goalPos.z = clamp(this.goalPos.z + wz * speed, -750, 750);

          this.stepPhase += safeDt * 7.8 * (isShift ? 1.5 : 1.0) * moveStrength;
          this.bobOffset = Math.sin(this.stepPhase) * 0.035;
          this.goalPos.y = floorHeightAt(this.goalPos.x, this.goalPos.z) + 1.68 + this.bobOffset;

          // Steer boots naturally along stride direction (keep boots forward if backpedaling)
          const dirSign = moveForward < -0.25 ? -1 : 1;
          const walkYaw = Math.atan2(wx * dirSign, -wz * dirSign);
          const targetBody = shortestAngleTarget(this.bodyYaw, walkYaw);
          this.bodyYaw = THREE.MathUtils.lerp(this.bodyYaw, targetBody, 1 - Math.exp(-8.5 * safeDt));
        }
      } else {
        const agl = Math.max(0, this.goalPos.y - floorHeightAt(this.goalPos.x, this.goalPos.z));
        const fastDrone = isShift ? 2.4 : 1.0;
        const speed = Math.min(360, clamp(18 + agl * 0.65, 20, 165) * fastDrone);
        this.goalPos.x += wx * speed * safeDt;
        this.goalPos.z += wz * speed * safeDt;
        this.goalPos.y += moveUp * speed * 0.72 * safeDt;
        this._clampDroneBounds();
      }
    } else if (this.mode === 'look360') {
      this.bobOffset = THREE.MathUtils.lerp(this.bobOffset, 0, damp);
      this.goalPos.y = floorHeightAt(this.goalPos.x, this.goalPos.z) + 1.68;
      this._updateIdleBodyYaw(safeDt);
    }

    this.walkBlend = THREE.MathUtils.lerp(this.walkBlend, isWalking ? 1 : 0, 1 - Math.exp(-10 * safeDt));
    this.yaw = THREE.MathUtils.lerp(this.yaw, this.goalYaw, damp);
    this.pitch = THREE.MathUtils.lerp(this.pitch, this.goalPitch, damp);
    this.fov = THREE.MathUtils.lerp(this.fov, this.goalFov, damp);

    this.pos.lerp(this.goalPos, damp);
    if (this.mode === 'look360') {
      const minY = floorHeightAt(this.pos.x, this.pos.z) + 1.55;
      if (this.pos.y < minY) this.pos.y = minY;
      this.droneRoll = 0;
      this.droneSpeedMps = 0;
      this.droneThrottle = 0;
      this.droneClimbing = false;
    } else {
      const minDroneY = floorHeightAt(this.pos.x, this.pos.z) + 2.5;
      if (this.pos.y < minDroneY) this.pos.y = minDroneY;

      const moved = this.pos.distanceTo(this._prevPos);
      const rawSpd = moved / Math.max(0.004, safeDt);
      this.droneSpeedMps = THREE.MathUtils.lerp(this.droneSpeedMps, rawSpd, 1 - Math.exp(-8 * safeDt));
      this.droneClimbing = moveUp > 0;
      const targetThrottle = clamp(rawSpd / 45 + (this.droneClimbing ? 0.35 : 0), 0.08, 1.0);
      this.droneThrottle = THREE.MathUtils.lerp(this.droneThrottle, targetThrottle, 1 - Math.exp(-6 * safeDt));

      const yawDiff = this.goalYaw - this.yaw;
      const targetRoll = clamp(-moveRight * 0.075 - yawDiff * 0.35, -0.085, 0.085);
      this.droneRoll = THREE.MathUtils.lerp(this.droneRoll, targetRoll, 1 - Math.exp(-8 * safeDt));
    }

    this._prevPos.copy(this.pos);
    this._prevYaw = this.yaw;
    this.applyImmediate();
  }

  _updateIdleBodyYaw(dt) {
    const target = shortestAngleTarget(this.bodyYaw, this.yaw);
    const diff = target - this.bodyYaw;
    if (this.pitch < deg(-28)) {
      this.bodyYaw = THREE.MathUtils.lerp(this.bodyYaw, target, 1 - Math.exp(-7.5 * dt));
    } else if (Math.abs(diff) > deg(32)) {
      const goalBody = target - Math.sign(diff) * deg(32);
      this.bodyYaw = THREE.MathUtils.lerp(this.bodyYaw, goalBody, 1 - Math.exp(-7 * dt));
    }
  }

  applyImmediate() {
    forwardFromAngles(this.yaw, this.pitch, this._fwd);
    const minOff = this.mode === 'look360' ? 1.55 : 2.5;
    const minY = floorHeightAt(this.pos.x, this.pos.z) + minOff;
    if (this.pos.y < minY) this.pos.y = minY;

    this.camera.position.copy(this.pos);
    if (this.mode === 'drone') {
      this.camera.position.y += Math.sin(this.hoverTime * 1.35) * 0.04;
    }
    this._lookGoal.copy(this.camera.position).add(this._fwd);
    this.camera.lookAt(this._lookGoal);

    if (this.mode === 'drone' && Math.abs(this.droneRoll) > 0.0005) {
      this.camera.rotateZ(this.droneRoll);
    }

    if (Math.abs(this.camera.fov - this.fov) > 0.02) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  getHikerState() {
    const groundY = floorHeightAt(this.pos.x, this.pos.z);
    const visible = this.mode === 'look360' && !this.flight && this.pos.y - groundY < 2.6;
    return {
      visible,
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
      groundY,
      bodyYaw: this.bodyYaw,
      cameraYaw: this.yaw,
      cameraPitch: this.pitch,
      stepPhase: this.stepPhase,
      walkBlend: this.walkBlend,
    };
  }

  getDroneTelemetry() {
    const groundY = floorHeightAt(this.pos.x, this.pos.z);
    const aglM = Math.max(0, Math.round(this.pos.y - groundY));
    const aslM = Math.round(this.camera.position.y + ASL_OFFSET);
    const distToSummitM = Math.round(Math.hypot(this.pos.x - SUMMIT_STONE_POS.x, this.pos.z - SUMMIT_STONE_POS.z));
    const gimbalPitchDeg = Math.round(THREE.MathUtils.radToDeg(this.pitch));
    return {
      active: this.mode === 'drone',
      aglM,
      aslM,
      speedMps: this.droneSpeedMps,
      distToSummitM,
      gimbalPitchDeg,
      throttle: this.droneThrottle,
      climbing: this.droneClimbing,
    };
  }

  getTelemetry() {
    this.camera.getWorldDirection(this._fwd);
    const headingRad = Math.atan2(this._fwd.x, -this._fwd.z);
    const headingDeg = ((headingRad * 180) / Math.PI + 360) % 360;
    const pitchDeg = Math.round(THREE.MathUtils.radToDeg(Math.asin(clamp(this._fwd.y, -1, 1))));
    const altitudeM = Math.round(this.camera.position.y + ASL_OFFSET);
    return {
      headingDeg,
      headingRad,
      pitchDeg,
      altitudeM,
      mode: this.mode,
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
      fovDeg: this.camera.fov,
      stepPhase: this.stepPhase,
      walkBlend: this.walkBlend,
      isWalking: this.walkBlend > 0.25,
    };
  }
}
