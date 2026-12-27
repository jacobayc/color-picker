/**
 * TE-84 Tactile Blocks — Core Game Engine, Renderer & UI Controller
 * Full SRS rotation + 7-Bag + Lock Delay + T-Spin + Overdrive + 4 Modes.
 */

import { TetrisAudio } from './audio.js';

const COLS = 10;
const VISIBLE_ROWS = 20;
const BUFFER_ROWS = 4;
const TOTAL_ROWS = VISIBLE_ROWS + BUFFER_ROWS;
const LOCK_DELAY_MS = 500;
const MAX_LOCK_RESETS = 15;
const OVERDRIVE_DURATION_MS = 10000;
const OVERDRIVE_SEGMENTS = 12;
const BLITZ_DURATION_MS = 120000;
const SPRINT_TARGET_LINES = 40;
const CHEESE_ROWS = 8;
const CHEESE_INTERVAL_MS = 14000;
const CLEAR_FLASH_MS = 115;
const STORAGE_KEY = 'te84_tetris_v1';

// High-contrast industrial piece palette (zero purple/violet)
const PIECE_COLORS = {
  I: { fill: '#28B8D5', hi: '#6CE0F5', lo: '#127389', pip: 'bar' },
  O: { fill: '#F2BF26', hi: '#FFE178', lo: '#A67C0C', pip: 'square' },
  T: { fill: '#E6536E', hi: '#FF8FA3', lo: '#962338', pip: 'diamond' },
  S: { fill: '#29C477', hi: '#6EEB9F', lo: '#137A48', pip: 'tri-up' },
  Z: { fill: '#E54934', hi: '#FF8675', lo: '#942113', pip: 'tri-dn' },
  J: { fill: '#3B7BF6', hi: '#7EAAFF', lo: '#1B469E', pip: 'ring' },
  L: { fill: '#F37820', hi: '#FFA966', lo: '#A04507', pip: 'cross' },
  G: { fill: '#59606D', hi: '#7B8494', lo: '#323740', pip: 'rivet' },
  C: { fill: '#D9A929', hi: '#FFE27A', lo: '#8A660C', pip: 'core' },
};

// Piece matrices [rotation][row][col]
const SHAPES = {
  I: [
    [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    [
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 1, 0],
      [0, 0, 1, 0],
    ],
    [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
    ],
    [
      [0, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 1, 0, 0],
      [0, 1, 0, 0],
    ],
  ],
  O: [
    [
      [1, 1],
      [1, 1],
    ],
    [
      [1, 1],
      [1, 1],
    ],
    [
      [1, 1],
      [1, 1],
    ],
    [
      [1, 1],
      [1, 1],
    ],
  ],
  T: [
    [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
    [
      [0, 1, 0],
      [0, 1, 1],
      [0, 1, 0],
    ],
    [
      [0, 0, 0],
      [1, 1, 1],
      [0, 1, 0],
    ],
    [
      [0, 1, 0],
      [1, 1, 0],
      [0, 1, 0],
    ],
  ],
  S: [
    [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0],
    ],
    [
      [0, 1, 0],
      [0, 1, 1],
      [0, 0, 1],
    ],
    [
      [0, 0, 0],
      [0, 1, 1],
      [1, 1, 0],
    ],
    [
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ],
  ],
  Z: [
    [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0],
    ],
    [
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    [
      [0, 0, 0],
      [1, 1, 0],
      [0, 1, 1],
    ],
    [
      [0, 1, 0],
      [1, 1, 0],
      [1, 0, 0],
    ],
  ],
  J: [
    [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
    [
      [0, 1, 1],
      [0, 1, 0],
      [0, 1, 0],
    ],
    [
      [0, 0, 0],
      [1, 1, 1],
      [0, 0, 1],
    ],
    [
      [0, 1, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  ],
  L: [
    [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0],
    ],
    [
      [0, 1, 0],
      [0, 1, 0],
      [0, 1, 1],
    ],
    [
      [0, 0, 0],
      [1, 1, 1],
      [1, 0, 0],
    ],
    [
      [1, 1, 0],
      [0, 1, 0],
      [0, 1, 0],
    ],
  ],
};

// Standard SRS kick offsets [dx, dy] where +dy is UP -> applied as (col + dx, row - dy)
const JLSTZ_KICKS = {
  '0>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '1>0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '1>2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '2>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '2>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '3>2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '3>0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  '0>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};

const I_KICKS = {
  '0>1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '1>0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '1>2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  '2>1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '2>3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '3>2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  '3>0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  '0>3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};

const KICKS_180 = [[0, 0], [0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0]];

// Front corner coordinates relative to T's 3x3 box for each rotation state
const T_FRONT_CORNERS = [
  [[0, 0], [2, 0]], // 0: North
  [[2, 0], [2, 2]], // 1: East
  [[0, 2], [2, 2]], // 2: South
  [[0, 0], [0, 2]], // 3: West
];

const HANDLING_PRESETS = {
  standard: { das: 135, arr: 28, softArr: 36 },
  fast: { das: 95, arr: 14, softArr: 24 },
  pro: { das: 75, arr: 0, softArr: 14 },
};

const MODE_META = {
  marathon: {
    label: 'MARATHON',
    kicker: 'TE-84 · MARATHON',
    title: 'TACTILE BLOCKS',
    desc: '10줄마다 레벨이 상승합니다. 콤보와 T-Spin으로 오버드라이브를 채워 점수 2배와 바닥 1줄 소거를 터뜨리세요.',
    bestLabel: 'HIGH SCORE',
    overdrive: true,
  },
  sprint: {
    label: 'SPRINT 40L',
    kicker: 'TE-84 · SPEEDRUN',
    title: 'SPRINT 40L',
    desc: '최대한 빠른 시간 안에 40줄을 클리어하세요. 순수 기록 측정을 위해 오버드라이브가 비활성화됩니다.',
    bestLabel: 'BEST TIME',
    overdrive: false,
  },
  blitz: {
    label: 'BLITZ 2:00',
    kicker: 'TE-84 · SCORE ATTACK',
    title: 'BLITZ 2:00',
    desc: '제한 시간 2분 안에 최고 점수에 도전하세요! 6줄마다 레벨업하며 오버드라이브가 더 빠르게 충전됩니다.',
    bestLabel: 'HIGH SCORE',
    overdrive: true,
  },
  cheese: {
    label: 'CHEESE DIG',
    kicker: 'TE-84 · EXCAVATION',
    title: 'CHEESE DIG',
    desc: '구멍 뚫린 쓰레기 블록을 파내어 맨 아래 황금 코어 줄을 파괴하세요! 콤보로 상승 타이머를 지연시킬 수 있습니다.',
    bestLabel: 'BEST SCORE',
    overdrive: true,
  },
};

function defaultStore() {
  return {
    theme: 'dark',
    sfxEnabled: true,
    bgmEnabled: true,
    handling: 'standard',
    startLevel: 1,
    mobileLayout: 'arcade',
    hapticsEnabled: true,
    ghostEnabled: true,
    shakeEnabled: true,
    shapePips: false,
    touchGestures: true,
    records: {
      marathonScore: 0,
      marathonLevel: 1,
      sprintBestMs: null,
      blitzScore: 0,
      cheeseScore: 0,
      cheeseCores: 0,
    },
  };
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStore();
    const parsed = JSON.parse(raw);
    const base = defaultStore();
    return {
      ...base,
      ...parsed,
      records: { ...base.records, ...(parsed.records || {}) },
    };
  } catch {
    return defaultStore();
  }
}

function saveStore(store) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota/privacy failures
  }
}

function formatClock(ms, withTenths = true) {
  const safe = Math.max(0, ms);
  const mins = Math.floor(safe / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const tenths = Math.floor((safe % 1000) / 100);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return withTenths ? `${mm}:${ss}.${tenths}` : `${mm}:${ss}`;
}

function formatSprintTime(ms) {
  if (ms == null) return '--:--.--';
  const safe = Math.max(0, ms);
  const mins = Math.floor(safe / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const hundredths = Math.floor((safe % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function gravityMsForLevel(level) {
  const lv = Math.max(1, level);
  if (lv >= 15) return Math.max(14, 60 - (lv - 15) * 8);
  const secPerRow = Math.pow(0.8 - (lv - 1) * 0.007, lv - 1);
  return Math.max(22, secPerRow * 1000);
}

class TetrisApp {
  constructor() {
    this.store = loadStore();
    this.audio = new TetrisAudio({
      sfxEnabled: this.store.sfxEnabled,
      bgmEnabled: this.store.bgmEnabled,
    });

    // DOM elements
    this.dom = {
      root: document.documentElement,
      bezel: document.getElementById('playfield-bezel'),
      garbageRail: document.getElementById('garbage-rail'),
      garbageFill: document.getElementById('garbage-fill'),
      boardCanvas: document.getElementById('board-canvas'),
      holdCanvas: document.getElementById('hold-canvas'),
      nextCanvas: document.getElementById('next-canvas'),
      mHoldCanvas: document.getElementById('mobile-hold-canvas'),
      mNextCanvas: document.getElementById('mobile-next-canvas'),
      holdBay: document.getElementById('hold-bay'),
      mHoldBay: document.getElementById('mobile-hold-bay'),
      calloutLayer: document.getElementById('callout-layer'),

      overlay: document.getElementById('board-overlay'),
      overlayKicker: document.getElementById('overlay-kicker'),
      overlayTitle: document.getElementById('overlay-title'),
      overlayDesc: document.getElementById('overlay-desc'),
      overlayStats: document.getElementById('overlay-stats'),
      overlayHint: document.getElementById('overlay-hint'),
      btnStart: document.getElementById('btn-start-game'),
      btnOverlaySecondary: document.getElementById('btn-overlay-secondary'),

      modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
      btnBgm: document.getElementById('btn-bgm'),
      btnSfx: document.getElementById('btn-sfx'),
      btnTheme: document.getElementById('btn-theme'),
      themeLabel: document.getElementById('theme-label'),
      btnSettings: document.getElementById('btn-settings'),
      btnPause: document.getElementById('btn-pause'),
      btnMobilePause: document.getElementById('btn-mobile-pause'),
      btnRestart: document.getElementById('btn-restart'),

      mobilePad: document.getElementById('mobile-pad'),
      leftMoveZone: document.getElementById('left-move-zone'),
      gestureLegend: document.getElementById('gesture-legend'),
      touchLeft: document.getElementById('touch-left'),
      touchRight: document.getElementById('touch-right'),
      touchSoft: document.getElementById('touch-soft'),
      dpadHard: document.getElementById('dpad-hard'),

      overdriveModule: document.getElementById('overdrive-module'),
      overdriveBadge: document.getElementById('overdrive-badge'),
      overdriveSegments: document.getElementById('overdrive-segments'),
      overdriveStatus: document.getElementById('overdrive-status'),
      overdrivePct: document.getElementById('overdrive-pct'),

      statScore: document.getElementById('stat-score'),
      scoreMult: document.getElementById('score-mult'),
      statLevel: document.getElementById('stat-level'),
      statLinesLabel: document.getElementById('stat-lines-label'),
      statLines: document.getElementById('stat-lines'),
      statTimeLabel: document.getElementById('stat-time-label'),
      statTime: document.getElementById('stat-time'),
      statPps: document.getElementById('stat-pps'),
      statExtraLabel: document.getElementById('stat-extra-label'),
      statExtra: document.getElementById('stat-extra'),
      statCombo: document.getElementById('stat-combo'),
      ledCombo: document.getElementById('led-combo'),
      statB2b: document.getElementById('stat-b2b'),
      ledB2b: document.getElementById('led-b2b'),
      statTetris: document.getElementById('stat-tetris'),
      statTspins: document.getElementById('stat-tspins'),
      statMaxCombo: document.getElementById('stat-max-combo'),
      modeIndicator: document.getElementById('mode-indicator'),
      bestModeTag: document.getElementById('best-mode-tag'),
      bestLabel: document.getElementById('best-label'),
      bestValue: document.getElementById('best-value'),

      mScore: document.getElementById('m-score'),
      mLinesLabel: document.getElementById('m-lines-label'),
      mLines: document.getElementById('m-lines'),
      mTimeLabel: document.getElementById('m-time-label'),
      mTime: document.getElementById('m-time'),

      settingsModal: document.getElementById('settings-modal'),
      btnCloseSettings: document.getElementById('btn-close-settings'),
      mobileLayoutBtns: Array.from(document.querySelectorAll('#mobile-layout-group .seg-btn')),
      handlingBtns: Array.from(document.querySelectorAll('#handling-group .seg-btn')),
      startLevelBtns: Array.from(document.querySelectorAll('#start-level-group .seg-btn')),
      optGhost: document.getElementById('opt-ghost'),
      optShake: document.getElementById('opt-shake'),
      optHaptics: document.getElementById('opt-haptics'),
      optPips: document.getElementById('opt-pips'),
      optGestures: document.getElementById('opt-gestures'),
    };

    // Build Overdrive LED segments once
    this.odSegEls = [];
    for (let i = 0; i < OVERDRIVE_SEGMENTS; i++) {
      const seg = document.createElement('div');
      seg.className = 'od-seg';
      this.dom.overdriveSegments.appendChild(seg);
      this.odSegEls.push(seg);
    }

    // Canvas contexts
    this.boardCtx = this.dom.boardCanvas.getContext('2d');
    this.holdCtx = this.dom.holdCanvas.getContext('2d');
    this.nextCtx = this.dom.nextCanvas.getContext('2d');
    this.mHoldCtx = this.dom.mHoldCanvas.getContext('2d');
    this.mNextCtx = this.dom.mNextCanvas.getContext('2d');

    this.cellSize = 28;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Game state
    this.mode = 'marathon';
    this.phase = 'idle'; // 'idle' | 'playing' | 'paused' | 'gameover' | 'finish'
    this.grid = this._createEmptyGrid();
    this.bag = [];
    this.queue = [];
    this.active = null;
    this.holdType = null;
    this.canHold = true;
    this.lastAction = 'spawn'; // 'spawn' | 'move' | 'drop' | 'rotate'
    this.lastKickIndex = 0;
    this.lastTspin = false;

    this.score = 0;
    this.level = 1;
    this.lines = 0;
    this.piecesPlaced = 0;
    this.elapsedMs = 0;
    this.combo = -1;
    this.maxCombo = 0;
    this.b2bActive = false;
    this.tetrisCount = 0;
    this.tspinCount = 0;
    this.coresCleared = 0;
    this.cheeseWave = 1;
    this.lastCheeseHole = -1;
    this.cheeseTimerMs = 0;
    this.cheeseWarned = false;

    this.overdriveCharge = 0; // 0..100
    this.overdriveTimerMs = 0;
    this.isFever = false;

    this.gravityAccum = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.lowestRow = 0;
    this.grounded = false;

    // Clear animation state
    this.clearingRows = null; // number[]
    this.clearTimerMs = 0;
    this.pendingClearMeta = null;

    // Juice / FX state
    this.particles = [];
    this.beams = []; // hard drop vertical beams
    this.shakeX = 0;
    this.shakeY = 0;
    this.shakeMag = 0;
    this.recoilY = 0;
    this.recoilVel = 0;
    this.flashAlpha = 0;
    this.flashColor = '#FFFFFF';
    this.isDanger = false;

    // Input state (independent of OS repeat)
    this.held = { left: false, right: false, down: false };
    this.horizDir = 0; // -1, 0, +1 (most recent key wins)
    this.dasTimer = 0;
    this.arrTimer = 0;
    this.softArrTimer = 0;

    // Touch gesture tracking
    this.gesture = null;

    // Loop bookkeeping
    this.rafId = null;
    this.lastFrameTime = 0;

    this._applyPreferencesToUI();
    this._bindEvents();
    this._resizeCanvases();
    this._showModeIntro();
    this._renderAll();
    this._updateHud();

    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame((t) => this._loop(t));
  }

  _createEmptyGrid() {
    return Array.from({ length: TOTAL_ROWS }, () => Array(COLS).fill(null));
  }

  // --------------------------------------------------------------------------
  // Preferences & UI Binding
  // --------------------------------------------------------------------------
  _haptic(pattern = 6) {
    if (!this.store.hapticsEnabled) return;
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch {
      // Ignore unsupported/blocked vibration API
    }
  }

  _applyPreferencesToUI() {
    this.dom.root.setAttribute('data-theme', this.store.theme);
    if (this.dom.themeLabel) {
      this.dom.themeLabel.textContent = this.store.theme === 'dark' ? 'LIGHT' : 'DARK';
    }

    this.dom.btnBgm.classList.toggle('is-on', this.store.bgmEnabled);
    this.dom.btnBgm.setAttribute('aria-pressed', String(this.store.bgmEnabled));

    this.dom.btnSfx.classList.toggle('is-on', this.store.sfxEnabled);
    this.dom.btnSfx.setAttribute('aria-pressed', String(this.store.sfxEnabled));

    const layout = ['arcade', 'dpad', 'gesture'].includes(this.store.mobileLayout)
      ? this.store.mobileLayout
      : 'arcade';
    this.store.mobileLayout = layout;
    if (this.dom.mobilePad) {
      this.dom.mobilePad.setAttribute('data-pad-layout', layout);
    }
    if (this.dom.gestureLegend) {
      this.dom.gestureLegend.hidden = layout !== 'gesture';
    }
    this.dom.mobileLayoutBtns.forEach((b) => {
      b.classList.toggle('is-active', b.dataset.layout === layout);
    });

    this.dom.handlingBtns.forEach((b) => {
      b.classList.toggle('is-active', b.dataset.handling === this.store.handling);
    });
    this.dom.startLevelBtns.forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.level) === this.store.startLevel);
    });

    this.dom.optGhost.checked = this.store.ghostEnabled;
    this.dom.optShake.checked = this.store.shakeEnabled;
    if (this.dom.optHaptics) {
      this.dom.optHaptics.checked = this.store.hapticsEnabled;
    }
    this.dom.optPips.checked = this.store.shapePips;
    this.dom.optGestures.checked = this.store.touchGestures;
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._resizeCanvases());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.phase === 'playing') {
        this.togglePause(true);
      }
    });

    // Mode switching
    this.dom.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        const nextMode = btn.dataset.mode;
        if (!nextMode || (nextMode === this.mode && this.phase === 'idle')) return;
        this.selectMode(nextMode);
      });
    });

    // Header toggles
    this.dom.btnBgm.addEventListener('click', () => {
      this.store.bgmEnabled = !this.store.bgmEnabled;
      saveStore(this.store);
      this.audio.setBgmEnabled(this.store.bgmEnabled);
      this._applyPreferencesToUI();
      if (this.store.bgmEnabled && this.phase === 'playing') {
        this.audio.startBgm(false);
      }
    });

    this.dom.btnSfx.addEventListener('click', () => {
      this.store.sfxEnabled = !this.store.sfxEnabled;
      saveStore(this.store);
      this.audio.setSfxEnabled(this.store.sfxEnabled);
      this._applyPreferencesToUI();
      if (this.store.sfxEnabled) this.audio.move();
    });

    this.dom.btnTheme.addEventListener('click', () => {
      this.store.theme = this.store.theme === 'dark' ? 'light' : 'dark';
      saveStore(this.store);
      this._applyPreferencesToUI();
      this._renderPreviews();
    });

    if (this.dom.btnMobilePause) {
      this.dom.btnMobilePause.addEventListener('click', () => {
        this.audio.unlock();
        this._haptic(6);
        this.togglePause();
      });
    }

    // Settings modal
    this.dom.btnSettings.addEventListener('click', () => {
      if (this.phase === 'playing') this.togglePause(true);
      this.dom.settingsModal.classList.remove('is-hidden');
    });
    this.dom.btnCloseSettings.addEventListener('click', () => this._closeSettings());
    this.dom.settingsModal.addEventListener('click', (e) => {
      if (e.target === this.dom.settingsModal) this._closeSettings();
    });

    this.dom.mobileLayoutBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.mobileLayout = btn.dataset.layout;
        saveStore(this.store);
        this._applyPreferencesToUI();
        this._resizeCanvases();
      });
    });

    this.dom.handlingBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.handling = btn.dataset.handling;
        saveStore(this.store);
        this._applyPreferencesToUI();
      });
    });

    this.dom.startLevelBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.startLevel = Number(btn.dataset.level);
        saveStore(this.store);
        this._applyPreferencesToUI();
        if (this.mode === 'marathon' && this.phase === 'idle') {
          this.level = this.store.startLevel;
          this._updateHud();
        }
      });
    });

    this.dom.optGhost.addEventListener('change', () => {
      this.store.ghostEnabled = this.dom.optGhost.checked;
      saveStore(this.store);
    });
    this.dom.optShake.addEventListener('change', () => {
      this.store.shakeEnabled = this.dom.optShake.checked;
      saveStore(this.store);
    });
    if (this.dom.optHaptics) {
      this.dom.optHaptics.addEventListener('change', () => {
        this.store.hapticsEnabled = this.dom.optHaptics.checked;
        saveStore(this.store);
        if (this.store.hapticsEnabled) this._haptic(8);
      });
    }
    this.dom.optPips.addEventListener('change', () => {
      this.store.shapePips = this.dom.optPips.checked;
      saveStore(this.store);
      this._renderAll();
    });
    this.dom.optGestures.addEventListener('change', () => {
      this.store.touchGestures = this.dom.optGestures.checked;
      saveStore(this.store);
    });

    // Tap/Click-to-Hold on HUD Hold slots
    const triggerHoldFromSlot = (e) => {
      if (this.phase !== 'playing') return;
      e.preventDefault();
      this.audio.unlock();
      this._haptic(6);
      this.holdPiece();
    };
    if (this.dom.holdBay) {
      this.dom.holdBay.addEventListener('pointerdown', triggerHoldFromSlot);
    }
    if (this.dom.mHoldBay) {
      this.dom.mHoldBay.addEventListener('pointerdown', triggerHoldFromSlot);
      this.dom.mHoldBay.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') triggerHoldFromSlot(e);
      });
    }

    // Overlay & console buttons
    this.dom.btnStart.addEventListener('click', () => {
      this.audio.unlock();
      if (this.phase === 'paused') {
        this.togglePause(false);
      } else {
        this.startGame();
      }
    });
    this.dom.btnOverlaySecondary.addEventListener('click', () => {
      this.audio.unlock();
      this.startGame();
    });
    this.dom.btnPause.addEventListener('click', () => this.togglePause());
    this.dom.btnRestart.addEventListener('click', () => {
      this.audio.unlock();
      this.startGame();
    });

    // Keyboard controls
    window.addEventListener('keydown', (e) => this._onKeyDown(e));
    window.addEventListener('keyup', (e) => this._onKeyUp(e));
    window.addEventListener('blur', () => this._resetHeldInputs());

    // Mobile Ergonomic Controller: slide-capable left cradle + crisp right buttons
    this._bindLeftMoveZone();
    this._bindTapButton('touch-hard', () => this.hardDrop(), 0);
    this._bindTapButton('touch-cw', () => this.rotate(1), 6);
    this._bindTapButton('touch-ccw', () => this.rotate(-1), 6);
    this._bindTapButton('touch-180', () => this.rotate(2), 6);
    this._bindTapButton('touch-hold', () => this.holdPiece(), 6);

    // Optional direct board touch gestures
    this._bindBoardGestures();
  }

  _closeSettings() {
    this.dom.settingsModal.classList.add('is-hidden');
  }

  _bindTapButton(id, action, hapticMs = 6) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.audio.unlock();
      el.classList.add('is-pressed');
      if (this.phase === 'playing') {
        if (hapticMs > 0) this._haptic(hapticMs);
        action();
      }
    });
    const clear = () => el.classList.remove('is-pressed');
    el.addEventListener('pointerup', clear);
    el.addEventListener('pointercancel', clear);
    el.addEventListener('pointerleave', clear);
  }

  _bindLeftMoveZone() {
    const zone = this.dom.leftMoveZone;
    if (!zone) return;

    const btnMap = {
      left: this.dom.touchLeft,
      right: this.dom.touchRight,
      soft: this.dom.touchSoft,
    };
    const activePointers = new Map(); // pointerId -> { action: 'left'|'right'|'soft'|'hard'|null }

    const resolveMoveAction = (x, y) => {
      const hit = document.elementFromPoint(x, y);
      const btn = hit && hit.closest('[data-move-action]');
      return btn && zone.contains(btn) ? btn.dataset.moveAction : null;
    };

    const setPressedVisual = (action, pressed) => {
      const el = btnMap[action];
      if (el) el.classList.toggle('is-pressed', pressed);
    };

    const applyActionTransition = (prev, next) => {
      if (prev === next) return;
      if (prev === 'left') {
        setPressedVisual('left', false);
        this._releaseDir(-1);
      } else if (prev === 'right') {
        setPressedVisual('right', false);
        this._releaseDir(1);
      } else if (prev === 'soft') {
        setPressedVisual('soft', false);
        this.held.down = false;
      }

      if (next === 'left') {
        setPressedVisual('left', true);
        if (this.phase === 'playing') this._haptic(6);
        this._pressDir(-1);
      } else if (next === 'right') {
        setPressedVisual('right', true);
        if (this.phase === 'playing') this._haptic(6);
        this._pressDir(1);
      } else if (next === 'soft') {
        setPressedVisual('soft', true);
        if (this.phase === 'playing') this._haptic(5);
        this.held.down = true;
        this.softArrTimer = 0;
        if (this.phase === 'playing' && !this.clearingRows) {
          this._stepSoftDrop();
        }
      }
    };

    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.audio.unlock();
      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable in synthetic tests
      }

      // Direct tap on classic cross D-pad UP arm triggers hardDrop once (never on slide-over)
      const directBtn = e.target.closest('[data-direct-action]');
      if (directBtn && directBtn.dataset.directAction === 'hard') {
        directBtn.classList.add('is-pressed');
        activePointers.set(e.pointerId, { action: 'hard', el: directBtn });
        if (this.phase === 'playing') {
          this.hardDrop();
        }
        return;
      }

      const moveBtn = e.target.closest('[data-move-action]');
      const action = moveBtn ? moveBtn.dataset.moveAction : resolveMoveAction(e.clientX, e.clientY);
      activePointers.set(e.pointerId, { action });
      if (action) applyActionTransition(null, action);
    });

    zone.addEventListener('pointermove', (e) => {
      const state = activePointers.get(e.pointerId);
      if (!state || state.action === 'hard') return;
      const next = resolveMoveAction(e.clientX, e.clientY);
      if (next && next !== state.action) {
        applyActionTransition(state.action, next);
        state.action = next;
      }
    });

    const endPointer = (e) => {
      const state = activePointers.get(e.pointerId);
      if (!state) return;
      activePointers.delete(e.pointerId);
      if (state.action === 'hard') {
        if (state.el) state.el.classList.remove('is-pressed');
        return;
      }
      applyActionTransition(state.action, null);
    };

    zone.addEventListener('pointerup', endPointer);
    zone.addEventListener('pointercancel', endPointer);
    zone.addEventListener('lostpointercapture', endPointer);
  }

  _bindBoardGestures() {
    const canvas = this.dom.boardCanvas;
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.store.touchGestures || this.phase !== 'playing') return;
      if (e.pointerType === 'mouse') return;
      this.audio.unlock();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore unsupported capture
      }
      const now = performance.now();
      this.gesture = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        recentX: e.clientX,
        recentY: e.clientY,
        recentAt: now,
        startAt: now,
        maxTravel: 0,
        movedCells: 0,
        droppedRows: 0,
      };
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!this.gesture || e.pointerId !== this.gesture.id) return;
      if (this.phase !== 'playing' || this.clearingRows) return;
      const now = performance.now();
      const dx = e.clientX - this.gesture.startX;
      const dy = e.clientY - this.gesture.startY;
      this.gesture.maxTravel = Math.max(this.gesture.maxTravel, Math.hypot(dx, dy));

      // Keep rolling ~85ms anchor for accurate flick velocity detection
      if (now - this.gesture.recentAt > 85) {
        this.gesture.recentX = this.gesture.lastX;
        this.gesture.recentY = this.gesture.lastY;
        this.gesture.recentAt = now - 16;
      }

      const stepX = Math.max(18, this.cellSize * 0.85);
      const targetCells = Math.trunc(dx / stepX);
      while (this.gesture.movedCells < targetCells) {
        this.moveHorizontal(1);
        this.gesture.movedCells++;
      }
      while (this.gesture.movedCells > targetCells) {
        this.moveHorizontal(-1);
        this.gesture.movedCells--;
      }

      const stepY = Math.max(20, this.cellSize * 0.9);
      const targetDrop = Math.trunc(Math.max(0, dy) / stepY);
      if (Math.abs(dx) < stepX * 0.9) {
        while (this.gesture.droppedRows < targetDrop) {
          this._stepSoftDrop();
          this.gesture.droppedRows++;
        }
      }
      this.gesture.lastX = e.clientX;
      this.gesture.lastY = e.clientY;
    });

    const endGesture = (e) => {
      if (!this.gesture || e.pointerId !== this.gesture.id) return;
      const now = performance.now();
      const dt = now - this.gesture.startAt;
      const flickDt = Math.max(16, now - this.gesture.recentAt);
      const flickDx = e.clientX - this.gesture.recentX;
      const flickDy = e.clientY - this.gesture.recentY;
      const flickVy = flickDy / flickDt; // px/ms

      if (this.phase === 'playing' && !this.clearingRows) {
        if (flickVy > 0.72 && flickDy > 34 && Math.abs(flickDy) > Math.abs(flickDx) * 1.6) {
          this.hardDrop();
        } else if (
          flickVy < -0.65 &&
          flickDy < -34 &&
          Math.abs(flickDy) > Math.abs(flickDx) * 1.5 &&
          this.gesture.droppedRows === 0
        ) {
          this._haptic(6);
          this.holdPiece();
        } else if (this.gesture.maxTravel < 13 && dt < 230) {
          const rect = canvas.getBoundingClientRect();
          const relX = (e.clientX - rect.left) / rect.width;
          this._haptic(5);
          this.rotate(relX < 0.35 ? -1 : 1);
        }
      }
      this.gesture = null;
    };

    canvas.addEventListener('pointerup', endGesture);
    canvas.addEventListener('pointercancel', () => {
      this.gesture = null;
    });
  }

  _resetHeldInputs() {
    this.held.left = false;
    this.held.right = false;
    this.held.down = false;
    this.horizDir = 0;
    this.dasTimer = 0;
    this.arrTimer = 0;
  }

  _pressDir(dir) {
    if (dir === -1) this.held.left = true;
    else this.held.right = true;
    this.horizDir = dir;
    this.dasTimer = 0;
    this.arrTimer = 0;
    if (this.phase === 'playing' && !this.clearingRows) {
      this.moveHorizontal(dir);
    }
  }

  _releaseDir(dir) {
    if (dir === -1) this.held.left = false;
    else this.held.right = false;
    if (this.horizDir === dir) {
      if (this.held.left) this.horizDir = -1;
      else if (this.held.right) this.horizDir = 1;
      else this.horizDir = 0;
      this.dasTimer = 0;
      this.arrTimer = 0;
    }
  }

  _onKeyDown(e) {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const code = e.code;
    const navKeys = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space'];
    if (navKeys.includes(code)) {
      e.preventDefault();
    }

    if (e.repeat) return;
    this.audio.unlock();

    // Settings modal Escape
    if (!this.dom.settingsModal.classList.contains('is-hidden')) {
      if (code === 'Escape') this._closeSettings();
      return;
    }

    if (code === 'KeyP' || code === 'Escape') {
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (code === 'KeyR') {
      this.startGame();
      return;
    }

    if (code === 'KeyM') {
      this.dom.btnBgm.click();
      return;
    }

    // Start / Resume from overlay
    if (this.phase === 'idle' || this.phase === 'gameover' || this.phase === 'finish') {
      if (code === 'Enter' || code === 'Space') {
        this.startGame();
      }
      return;
    }

    if (this.phase === 'paused') {
      if (code === 'Enter' || code === 'Space') {
        this.togglePause(false);
      }
      return;
    }

    // Active play bindings
    switch (code) {
      case 'ArrowLeft':
        this._pressDir(-1);
        break;
      case 'ArrowRight':
        this._pressDir(1);
        break;
      case 'ArrowDown':
        this.held.down = true;
        this.softArrTimer = 0;
        if (!this.clearingRows) this._stepSoftDrop();
        break;
      case 'Space':
        this.hardDrop();
        break;
      case 'ArrowUp':
      case 'KeyX':
        this.rotate(1);
        break;
      case 'KeyZ':
      case 'ControlLeft':
      case 'ControlRight':
        this.rotate(-1);
        break;
      case 'KeyA':
        this.rotate(2);
        break;
      case 'KeyC':
      case 'ShiftLeft':
      case 'ShiftRight':
        this.holdPiece();
        break;
      default:
        break;
    }
  }

  _onKeyUp(e) {
    switch (e.code) {
      case 'ArrowLeft':
        this._releaseDir(-1);
        break;
      case 'ArrowRight':
        this._releaseDir(1);
        break;
      case 'ArrowDown':
        this.held.down = false;
        break;
      default:
        break;
    }
  }

  // --------------------------------------------------------------------------
  // Canvas Responsive Sizing (HiDPI)
  // --------------------------------------------------------------------------
  _resizeCanvases() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const stage = this.dom.bezel.parentElement;
    if (!stage) return;

    const isMobile = window.innerWidth <= 899;
    const padW = isMobile ? 22 : 28;
    const padH = isMobile ? 16 : 24;
    const availW = Math.max(160, stage.clientWidth - padW);
    const availH = Math.max(260, stage.clientHeight - padH);

    const cellByH = Math.floor(availH / VISIBLE_ROWS);
    const cellByW = Math.floor(availW / COLS);
    this.cellSize = Math.max(14, Math.min(34, cellByH, cellByW));

    const boardW = this.cellSize * COLS;
    const boardH = this.cellSize * VISIBLE_ROWS;

    this.dom.boardCanvas.style.width = `${boardW}px`;
    this.dom.boardCanvas.style.height = `${boardH}px`;
    this.dom.boardCanvas.width = Math.round(boardW * this.dpr);
    this.dom.boardCanvas.height = Math.round(boardH * this.dpr);
    this.boardCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this._sizePreviewCanvas(this.dom.holdCanvas, this.holdCtx);
    this._sizePreviewCanvas(this.dom.nextCanvas, this.nextCtx);
    this._sizePreviewCanvas(this.dom.mHoldCanvas, this.mHoldCtx);
    this._sizePreviewCanvas(this.dom.mNextCanvas, this.mNextCtx);

    this._renderAll();
  }

  _sizePreviewCanvas(canvas, ctx) {
    if (!canvas || !canvas.parentElement) return;
    const w = Math.max(40, canvas.parentElement.clientWidth);
    const h = Math.max(40, canvas.parentElement.clientHeight);
    canvas.width = Math.round(w * this.dpr);
    canvas.height = Math.round(h * this.dpr);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  // --------------------------------------------------------------------------
  // Mode & Game Lifecycle
  // --------------------------------------------------------------------------
  selectMode(mode) {
    if (!MODE_META[mode]) return;
    this.mode = mode;
    this.dom.modeBtns.forEach((b) => {
      b.classList.toggle('is-active', b.dataset.mode === mode);
    });
    this.audio.stopBgm();
    this._resetGameState();
    this.phase = 'idle';
    this._showModeIntro();
    this._updateHud();
    this._renderAll();
  }

  _resetGameState() {
    this.grid = this._createEmptyGrid();
    this.bag = [];
    this.queue = [];
    this._refillQueue();

    this.active = null;
    this.holdType = null;
    this.canHold = true;
    this.lastAction = 'spawn';
    this.lastKickIndex = 0;
    this.lastTspin = false;

    this.score = 0;
    this.level = this.mode === 'marathon' ? this.store.startLevel : 1;
    this.lines = 0;
    this.piecesPlaced = 0;
    this.elapsedMs = 0;
    this.combo = -1;
    this.maxCombo = 0;
    this.b2bActive = false;
    this.tetrisCount = 0;
    this.tspinCount = 0;
    this.coresCleared = 0;
    this.cheeseWave = 1;
    this.lastCheeseHole = -1;
    this.cheeseTimerMs = 0;
    this.cheeseWarned = false;

    this.overdriveCharge = 0;
    this.overdriveTimerMs = 0;
    this.isFever = false;

    this.gravityAccum = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.lowestRow = 0;
    this.grounded = false;

    this.clearingRows = null;
    this.clearTimerMs = 0;
    this.pendingClearMeta = null;

    this.particles = [];
    this.beams = [];
    this.shakeMag = 0;
    this.recoilY = 0;
    this.recoilVel = 0;
    this.flashAlpha = 0;
    this.isDanger = false;

    this.dom.calloutLayer.innerHTML = '';
    this.dom.bezel.classList.remove('is-danger', 'is-fever');
    this.dom.garbageRail.classList.toggle('is-visible', this.mode === 'cheese');
    this.dom.garbageFill.style.height = '0%';
    this.dom.garbageFill.classList.remove('is-imminent');

    this._resetHeldInputs();

    if (this.mode === 'cheese') {
      this._seedCheeseWave(CHEESE_ROWS, true);
    }
  }

  startGame() {
    this._resetGameState();
    this.phase = 'playing';
    this.dom.overlay.classList.add('is-hidden');
    this.dom.btnPause.textContent = 'PAUSE (P)';

    this._spawnNextPiece();
    this.audio.setUrgency(this.level, false, false);
    this.audio.startBgm(true);
    this._updateHud();
    this._renderAll();
  }

  togglePause(forceState) {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    const shouldPause = typeof forceState === 'boolean' ? forceState : this.phase === 'playing';
    if (shouldPause) {
      this.phase = 'paused';
      this._resetHeldInputs();
      this.audio.stopBgm();
      this.dom.btnPause.textContent = 'RESUME (P)';
      this._showOverlay({
        kicker: MODE_META[this.mode].kicker,
        title: 'PAUSED',
        desc: '잠시 숨을 고르세요. P 또는 Enter로 바로 이어서 플레이할 수 있습니다.',
        stats: null,
        primaryLabel: 'RESUME',
        secondaryLabel: 'RESTART',
        hint: 'Esc / P / Enter로 재개',
      });
    } else {
      this.phase = 'playing';
      this.dom.overlay.classList.add('is-hidden');
      this.dom.btnPause.textContent = 'PAUSE (P)';
      this.audio.startBgm(false);
    }
  }

  _showModeIntro() {
    const meta = MODE_META[this.mode];
    this.dom.btnPause.textContent = 'PAUSE (P)';
    this._showOverlay({
      kicker: meta.kicker,
      title: meta.title,
      desc: meta.desc,
      stats: null,
      primaryLabel: 'PLAY',
      secondaryLabel: null,
      hint: 'Enter 또는 Space로 즉시 시작',
    });
  }

  _showOverlay({ kicker, title, desc, stats, primaryLabel, secondaryLabel, hint }) {
    this.dom.overlayKicker.textContent = kicker;
    this.dom.overlayTitle.textContent = title;
    this.dom.overlayDesc.textContent = desc;
    this.dom.btnStart.textContent = primaryLabel;
    this.dom.overlayHint.textContent = hint || '';

    if (secondaryLabel) {
      this.dom.btnOverlaySecondary.textContent = secondaryLabel;
      this.dom.btnOverlaySecondary.hidden = false;
    } else {
      this.dom.btnOverlaySecondary.hidden = true;
    }

    if (stats && stats.length) {
      this.dom.overlayStats.innerHTML = stats
        .map(
          (s) => `
          <div class="overlay-stat">
            <span class="overlay-stat-label">${s.label}</span>
            <span class="overlay-stat-val ${s.accent ? 'overlay-stat-val--record' : ''}">${s.value}</span>
          </div>`
        )
        .join('');
      this.dom.overlayStats.hidden = false;
    } else {
      this.dom.overlayStats.hidden = true;
      this.dom.overlayStats.innerHTML = '';
    }

    this.dom.overlay.classList.remove('is-hidden');
  }

  _finishRun(reason = 'gameover') {
    this.phase = reason === 'finish' ? 'finish' : 'gameover';
    this.audio.stopBgm();
    this._resetHeldInputs();

    if (reason === 'finish') {
      this.audio.finish();
    } else {
      this.audio.gameOver();
    }

    const r = this.store.records;
    let isNewRecord = false;
    let stats = [];
    let title = 'GAME OVER';
    let desc = '다시 도전해서 더 높은 기록을 세워보세요.';

    const pps = this.elapsedMs > 500 ? (this.piecesPlaced / (this.elapsedMs / 1000)).toFixed(2) : '0.00';

    if (this.mode === 'marathon') {
      if (this.score > r.marathonScore) {
        r.marathonScore = this.score;
        isNewRecord = true;
      }
      if (this.level > r.marathonLevel) r.marathonLevel = this.level;
      stats = [
        { label: 'SCORE', value: this.score.toLocaleString(), accent: isNewRecord },
        { label: 'BEST', value: r.marathonScore.toLocaleString() },
        { label: 'LEVEL', value: `${this.level}` },
        { label: 'LINES', value: `${this.lines}` },
      ];
      desc = isNewRecord ? '신기록 달성! 마라톤 최고 점수를 경신했습니다.' : `PPS ${pps} · 최대 콤보 ${this.maxCombo}`;
    } else if (this.mode === 'sprint') {
      if (reason === 'finish') {
        title = 'FINISH!';
        if (r.sprintBestMs == null || this.elapsedMs < r.sprintBestMs) {
          r.sprintBestMs = Math.round(this.elapsedMs);
          isNewRecord = true;
        }
        desc = isNewRecord ? '신기록! 40L 최단 기록을 경신했습니다!' : `40줄 완주 성공 · PPS ${pps}`;
      }
      stats = [
        { label: 'TIME', value: formatSprintTime(this.elapsedMs), accent: isNewRecord },
        { label: 'BEST', value: formatSprintTime(r.sprintBestMs) },
        { label: 'LINES', value: `${this.lines} / ${SPRINT_TARGET_LINES}` },
        { label: 'PPS', value: pps },
      ];
    } else if (this.mode === 'blitz') {
      title = reason === 'finish' ? 'TIME UP!' : 'GAME OVER';
      if (this.score > r.blitzScore) {
        r.blitzScore = this.score;
        isNewRecord = true;
      }
      desc = isNewRecord ? '신기록! 2분 블리츠 최고 점수를 경신했습니다!' : `PPS ${pps} · T-Spin ${this.tspinCount} · Tetris ${this.tetrisCount}`;
      stats = [
        { label: 'SCORE', value: this.score.toLocaleString(), accent: isNewRecord },
        { label: 'BEST', value: r.blitzScore.toLocaleString() },
        { label: 'LEVEL', value: `${this.level}` },
        { label: 'LINES', value: `${this.lines}` },
      ];
    } else if (this.mode === 'cheese') {
      if (this.score > r.cheeseScore) {
        r.cheeseScore = this.score;
        isNewRecord = true;
      }
      if (this.coresCleared > r.cheeseCores) r.cheeseCores = this.coresCleared;
      desc = isNewRecord ? '신기록! 치즈 땅파기 최고 기록!' : `코어 ${this.coresCleared}회 파괴 · 최대 콤보 ${this.maxCombo}`;
      stats = [
        { label: 'SCORE', value: this.score.toLocaleString(), accent: isNewRecord },
        { label: 'BEST', value: r.cheeseScore.toLocaleString() },
        { label: 'CORES', value: `${this.coresCleared}` },
        { label: 'LINES', value: `${this.lines}` },
      ];
    }

    saveStore(this.store);
    this._updateHud();

    this._showOverlay({
      kicker: isNewRecord ? 'NEW RECORD!' : MODE_META[this.mode].kicker,
      title,
      desc,
      stats,
      primaryLabel: 'PLAY AGAIN',
      secondaryLabel: null,
      hint: 'Enter 또는 R로 즉시 재시작',
    });
  }

  // --------------------------------------------------------------------------
  // 7-Bag Randomizer & Piece Spawning
  // --------------------------------------------------------------------------
  _refillQueue() {
    while (this.queue.length < 14) {
      const bag = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      this.queue.push(...bag);
    }
  }

  _spawnPieceByType(type) {
    const matrix = SHAPES[type][0];
    const col = type === 'O' ? 4 : Math.floor((COLS - matrix[0].length) / 2);
    const row = type === 'I' ? 3 : 4;
    this.active = { type, rot: 0, row, col };
    this.gravityAccum = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.lowestRow = row;
    this.lastAction = 'spawn';
    this.lastKickIndex = 0;
    this.grounded = this._collides(type, 0, row + 1, col);

    // Block-out check: if spawn position collides, game over
    if (this._collides(type, 0, row, col)) {
      // Try one row higher inside buffer before conceding
      if (!this._collides(type, 0, row - 1, col)) {
        this.active.row = row - 1;
        this.lowestRow = row - 1;
      } else {
        this._finishRun('gameover');
        return false;
      }
    }
    return true;
  }

  _spawnNextPiece() {
    this._refillQueue();
    const type = this.queue.shift();
    this._refillQueue();
    this.canHold = true;
    return this._spawnPieceByType(type);
  }

  _collides(type, rot, row, col) {
    const mat = SHAPES[type][rot];
    for (let r = 0; r < mat.length; r++) {
      for (let c = 0; c < mat[r].length; c++) {
        if (!mat[r][c]) continue;
        const gr = row + r;
        const gc = col + c;
        if (gc < 0 || gc >= COLS || gr >= TOTAL_ROWS) return true;
        if (gr >= 0 && this.grid[gr][gc] !== null) return true;
      }
    }
    return false;
  }

  _getGhostRow() {
    if (!this.active) return 0;
    let gRow = this.active.row;
    while (!this._collides(this.active.type, this.active.rot, gRow + 1, this.active.col)) {
      gRow++;
    }
    return gRow;
  }

  // --------------------------------------------------------------------------
  // Piece Controls: Move, Rotate (SRS), Soft/Hard Drop, Hold
  // --------------------------------------------------------------------------
  moveHorizontal(dir) {
    if (this.phase !== 'playing' || !this.active || this.clearingRows) return false;
    const nextCol = this.active.col + dir;
    if (this._collides(this.active.type, this.active.rot, this.active.row, nextCol)) return false;

    this.active.col = nextCol;
    this.lastAction = 'move';
    this.audio.move();
    this._onPieceAdjusted();
    return true;
  }

  rotate(delta) {
    if (this.phase !== 'playing' || !this.active || this.clearingRows) return false;
    const { type, rot, row, col } = this.active;
    if (type === 'O') return false;

    const nextRot = (rot + delta + 4) % 4;
    let kicks;
    if (delta === 2) {
      kicks = KICKS_180;
    } else {
      const key = `${rot}>${nextRot}`;
      kicks = type === 'I' ? I_KICKS[key] : JLSTZ_KICKS[key];
    }

    for (let i = 0; i < kicks.length; i++) {
      const [dx, dy] = kicks[i];
      // Standard SRS +dy = UP, grid row index increases DOWN
      const nextCol = col + dx;
      const nextRow = row - dy;
      if (!this._collides(type, nextRot, nextRow, nextCol)) {
        this.active.rot = nextRot;
        this.active.col = nextCol;
        this.active.row = nextRow;
        this.lastAction = 'rotate';
        this.lastKickIndex = i;
        this.audio.rotate(delta === 2);
        this._onPieceAdjusted();
        return true;
      }
    }
    return false;
  }

  _onPieceAdjusted() {
    if (!this.active) return;
    if (this.active.row > this.lowestRow) {
      this.lowestRow = this.active.row;
      this.lockResets = 0;
      this.lockTimer = 0;
    }
    const nowGrounded = this._collides(this.active.type, this.active.rot, this.active.row + 1, this.active.col);
    if (this.grounded && this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimer = 0;
      this.lockResets++;
    }
    this.grounded = nowGrounded;
  }

  _stepSoftDrop() {
    if (!this.active || this.clearingRows) return false;
    if (!this._collides(this.active.type, this.active.rot, this.active.row + 1, this.active.col)) {
      this.active.row++;
      this.gravityAccum = 0;
      this.lastAction = 'drop';
      if (this.active.row > this.lowestRow) {
        this.lowestRow = this.active.row;
        this.lockResets = 0;
        this.lockTimer = 0;
      }
      this.score += this.isFever ? 2 : 1;
      this.grounded = this._collides(this.active.type, this.active.rot, this.active.row + 1, this.active.col);
      this.audio.softDrop();
      return true;
    }
    return false;
  }

  hardDrop() {
    if (this.phase !== 'playing' || !this.active || this.clearingRows) return;
    const startRow = this.active.row;
    const ghostRow = this._getGhostRow();
    const dist = ghostRow - startRow;

    if (dist > 0) {
      this._spawnHardDropBeam(this.active, startRow, ghostRow);
      this.active.row = ghostRow;
      this.lastAction = 'drop';
      this.score += dist * 2 * (this.isFever ? 2 : 1);
    }

    this.audio.hardDrop(dist);
    this._haptic(12);
    this.recoilVel += Math.min(220, 65 + dist * 10);
    if (this.store.shakeEnabled && dist >= 4) {
      this._addShake(Math.min(4.5, 1.5 + dist * 0.16));
    }
    this._spawnLandingSparks(this.active, dist >= 6 ? 12 : 6);
    this._lockActivePiece();
  }

  holdPiece() {
    if (this.phase !== 'playing' || !this.active || !this.canHold || this.clearingRows) return;
    const currentType = this.active.type;
    this.audio.hold();

    if (this.holdType === null) {
      this.holdType = currentType;
      this._spawnNextPiece();
    } else {
      const swap = this.holdType;
      this.holdType = currentType;
      this._spawnPieceByType(swap);
    }

    this.canHold = false;
    this._renderPreviews();
    this._updateHud();
  }

  // --------------------------------------------------------------------------
  // T-Spin Detection, Locking & Line Clear Resolution
  // --------------------------------------------------------------------------
  _detectTSpin() {
    if (!this.active || this.active.type !== 'T' || this.lastAction !== 'rotate') {
      return { type: null };
    }
    const { row, col, rot } = this.active;
    const corners = [
      [0, 0],
      [2, 0],
      [0, 2],
      [2, 2],
    ];
    let occupied = 0;
    const cornerOccupied = new Map();
    for (const [cx, cy] of corners) {
      const gr = row + cy;
      const gc = col + cx;
      const isHit = gc < 0 || gc >= COLS || gr >= TOTAL_ROWS || (gr >= 0 && this.grid[gr][gc] !== null);
      if (isHit) occupied++;
      cornerOccupied.set(`${cx},${cy}`, isHit);
    }
    if (occupied < 3) return { type: null };

    const front = T_FRONT_CORNERS[rot];
    const frontCount = front.filter(([fx, fy]) => cornerOccupied.get(`${fx},${fy}`)).length;
    if (frontCount === 2 || this.lastKickIndex === 4) {
      return { type: 'full' };
    }
    return { type: 'mini' };
  }

  _lockActivePiece() {
    if (!this.active) return;
    const tspin = this._detectTSpin();
    const { type, rot, row, col } = this.active;
    const mat = SHAPES[type][rot];

    let allAboveVisible = true;
    for (let r = 0; r < mat.length; r++) {
      for (let c = 0; c < mat[r].length; c++) {
        if (!mat[r][c]) continue;
        const gr = row + r;
        const gc = col + c;
        if (gr >= BUFFER_ROWS) allAboveVisible = false;
        if (gr >= 0 && gr < TOTAL_ROWS && gc >= 0 && gc < COLS) {
          this.grid[gr][gc] = type;
        }
      }
    }

    this.piecesPlaced++;
    this.active = null;
    this.grounded = false;
    this.lockTimer = 0;
    this.lockResets = 0;

    // Lock-out check: entire piece locked above the visible field
    if (allAboveVisible) {
      this._finishRun('gameover');
      return;
    }

    // Check full lines
    const fullRows = [];
    for (let r = 0; r < TOTAL_ROWS; r++) {
      if (this.grid[r].every((cell) => cell !== null)) {
        fullRows.push(r);
      }
    }

    if (fullRows.length > 0) {
      const hasCore = this.mode === 'cheese' && fullRows.some((r) => this.grid[r].some((cell) => cell === 'C'));
      this.clearingRows = fullRows;
      this.clearTimerMs = CLEAR_FLASH_MS;
      this.pendingClearMeta = { tspin: tspin.type, hasCore };

      // Spawn shatter particles right at flash start
      for (const r of fullRows) {
        this._spawnRowShatter(r);
      }
      this.audio.lock();
    } else {
      // No line clear: check for 0-line T-Spin bonus, reset combo
      this.combo = -1;
      if (tspin.type) {
        const pts = (tspin.type === 'full' ? 400 : 100) * this.level * (this.isFever ? 2 : 1);
        this.score += pts;
        this.tspinCount++;
        this._addCallout(tspin.type === 'full' ? 'T-SPIN!' : 'T-SPIN MINI', 'tspin', `+${pts.toLocaleString()}`);
        this.audio.clear({ lines: 0, tSpin: true, fever: this.isFever });
        this._addOverdrive(tspin.type === 'full' ? 14 : 6);
      } else {
        this.audio.lock();
      }
      this._checkDangerAndAdvanceCheese();
      if (this.phase === 'playing') {
        this._spawnNextPiece();
      }
    }

    this._updateHud();
  }

  _finalizeLineClear() {
    const rows = this.clearingRows;
    const meta = this.pendingClearMeta || { tspin: null, hasCore: false };
    this.clearingRows = null;
    this.pendingClearMeta = null;

    const count = rows.length;
    // Remove cleared rows from grid
    const rowSet = new Set(rows);
    const remaining = this.grid.filter((_, idx) => !rowSet.has(idx));
    while (remaining.length < TOTAL_ROWS) {
      remaining.unshift(Array(COLS).fill(null));
    }
    this.grid = remaining;

    // Combo & B2B
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const isTspin = Boolean(meta.tspin);
    const isDifficult = count === 4 || isTspin;
    const isB2B = isDifficult && this.b2bActive;
    if (isDifficult) this.b2bActive = true;
    else this.b2bActive = false;

    if (count === 4) this.tetrisCount++;
    if (isTspin) this.tspinCount++;

    // Base score (Guideline)
    let base = 0;
    let label = '';
    let style = 'main';
    if (meta.tspin === 'full') {
      base = count === 1 ? 800 : count === 2 ? 1200 : 1600;
      label = count === 1 ? 'T-SPIN SINGLE' : count === 2 ? 'T-SPIN DOUBLE!' : 'T-SPIN TRIPLE!';
      style = 'tspin';
    } else if (meta.tspin === 'mini') {
      base = count === 1 ? 200 : 400;
      label = count === 1 ? 'T-SPIN MINI S' : 'T-SPIN MINI D';
      style = 'tspin';
    } else if (count === 4) {
      base = 800;
      label = 'TETRIS!';
      style = 'tetris';
    } else if (count === 3) {
      base = 500;
      label = 'TRIPLE';
    } else if (count === 2) {
      base = 300;
      label = 'DOUBLE';
    } else {
      base = 100;
      label = '';
    }

    let pts = base * this.level;
    if (isB2B) pts = Math.round(pts * 1.5);
    if (this.combo >= 1) pts += 50 * this.combo * this.level;

    // Check Perfect Clear (All Clear)
    const isPerfectClear = this.grid.every((row) => row.every((cell) => cell === null));
    if (isPerfectClear) {
      pts += 3000 * this.level;
    }

    // Overdrive multiplier
    if (this.isFever) pts *= 2;
    this.score += pts;
    this.lines += count;

    // Juice & callouts
    if (isPerfectClear) {
      this._addCallout('PERFECT CLEAR!', 'pc', `+${pts.toLocaleString()}`, this.combo >= 1 ? `COMBO ×${this.combo}` : null);
      this.flashAlpha = 0.45;
      this.flashColor = '#F2BF26';
      this._addShake(8);
    } else {
      const subParts = [];
      if (isB2B) subParts.push('B2B ×1.5');
      if (this.combo >= 1) subParts.push(`COMBO ×${this.combo}`);
      if (label || subParts.length) {
        this._addCallout(label || `COMBO ×${this.combo}`, style, `+${pts.toLocaleString()}`, label && subParts.length ? subParts.join(' · ') : null);
      }
      if (count >= 4 || meta.tspin === 'full') {
        this._addShake(count >= 4 ? 6 : 5);
        this.flashAlpha = 0.16;
        this.flashColor = count >= 4 ? '#28B8D5' : '#E6536E';
      } else if (count >= 2) {
        this._addShake(2.4);
      }
    }

    this.audio.clear({
      lines: count,
      combo: this.combo,
      tSpin: isTspin,
      b2b: isB2B,
      perfectClear: isPerfectClear,
      fever: this.isFever,
    });

    // Cheese mode core break & timer relief
    if (this.mode === 'cheese') {
      this.cheeseTimerMs = Math.max(0, this.cheeseTimerMs - count * 3400);
      if (meta.hasCore) {
        this.coresCleared++;
        const bonus = 2500 * this.cheeseWave * (this.isFever ? 2 : 1);
        this.score += bonus;
        this.cheeseWave++;
        this.audio.coreBreak();
        this._addShake(7);
        this.flashAlpha = 0.28;
        this.flashColor = '#F2BF26';
        this._addCallout('CORE BREAK!', 'pc', `+${bonus.toLocaleString()}`, `WAVE ${this.cheeseWave}`);
        this._seedCheeseWave(Math.min(10, 6 + Math.floor(this.cheeseWave / 2)), false);
      }
    }

    // Mode progression & Level-up
    if (this.mode === 'marathon') {
      const targetLv = this.store.startLevel + Math.floor(this.lines / 10);
      if (targetLv > this.level) {
        this.level = targetLv;
        this.audio.levelUp();
        this._addCallout(`LEVEL ${this.level}`, 'sub');
      }
    } else if (this.mode === 'blitz') {
      const targetLv = 1 + Math.floor(this.lines / 6);
      if (targetLv > this.level) {
        this.level = targetLv;
        this.audio.levelUp();
      }
    }

    // Sprint completion check
    if (this.mode === 'sprint' && this.lines >= SPRINT_TARGET_LINES) {
      this.lines = SPRINT_TARGET_LINES;
      this._finishRun('finish');
      return;
    }

    // Overdrive charging (disabled in Sprint 40L)
    if (MODE_META[this.mode].overdrive && !this.isFever) {
      let gain = count === 4 ? 38 : count === 3 ? 24 : count === 2 ? 15 : 8;
      if (isTspin) gain += 16;
      if (this.combo >= 1) gain += Math.min(18, this.combo * 4);
      if (isPerfectClear) gain = 100;
      if (this.mode === 'blitz') gain = Math.round(gain * 1.25);
      this._addOverdrive(gain);
    }

    this._checkDangerState();
    this._spawnNextPiece();
    this._updateHud();
  }

  // --------------------------------------------------------------------------
  // Overdrive / Fever Mechanic
  // --------------------------------------------------------------------------
  _addOverdrive(amount) {
    if (!MODE_META[this.mode].overdrive || this.isFever) return;
    this.overdriveCharge = Math.min(100, this.overdriveCharge + amount);
    if (this.overdriveCharge >= 100) {
      this._activateOverdrive();
    }
  }

  _activateOverdrive() {
    this.isFever = true;
    this.overdriveCharge = 100;
    this.overdriveTimerMs = OVERDRIVE_DURATION_MS;
    this.dom.bezel.classList.add('is-fever');
    this.audio.feverStart();
    this.flashAlpha = 0.28;
    this.flashColor = '#F37820';
    this._addShake(6);

    // Vaporize the bottom-most non-empty row as a thrilling clutch clear!
    const bottomIdx = TOTAL_ROWS - 1;
    const hasBlocks = this.grid[bottomIdx].some((c) => c !== null);
    let subText = 'SCORE ×2 · 10s';
    if (hasBlocks) {
      const hadCore = this.mode === 'cheese' && this.grid[bottomIdx].some((c) => c === 'C');
      this._spawnRowShatter(bottomIdx);
      this.grid.splice(bottomIdx, 1);
      this.grid.unshift(Array(COLS).fill(null));
      this.score += 500 * this.level;
      subText = 'BOTTOM ROW CLEARED · ×2';

      if (hadCore) {
        this.coresCleared++;
        const bonus = 2500 * this.cheeseWave * 2;
        this.score += bonus;
        this.cheeseWave++;
        this.audio.coreBreak();
        subText = `CORE BREAK +${bonus.toLocaleString()}`;
        this._seedCheeseWave(Math.min(10, 6 + Math.floor(this.cheeseWave / 2)), false);
      }
    }

    this._addCallout('OVERDRIVE!', 'fever', subText);
  }

  // --------------------------------------------------------------------------
  // Cheese Dig Garbage Mechanics
  // --------------------------------------------------------------------------
  _makeCheeseRow(isCore = false) {
    let hole;
    do {
      hole = Math.floor(Math.random() * COLS);
    } while (hole === this.lastCheeseHole && Math.random() < 0.72);
    this.lastCheeseHole = hole;

    const row = Array(COLS).fill(isCore ? 'C' : 'G');
    row[hole] = null;
    return row;
  }

  _seedCheeseWave(rowCount, replaceBottom) {
    if (replaceBottom) {
      this.grid = this._createEmptyGrid();
    }
    for (let i = 0; i < rowCount; i++) {
      this.grid.shift();
      this.grid.push(this._makeCheeseRow(i === rowCount - 1));
    }
    this.cheeseTimerMs = 0;
    this.cheeseWarned = false;
  }

  _pushGarbageRow() {
    // Check if pushing top row causes overflow
    const topOccupied = this.grid[0].some((c) => c !== null) || this.grid[1].some((c) => c !== null);
    this.grid.shift();
    this.grid.push(this._makeCheeseRow(false));
    this.audio.garbageRise();
    this._addShake(2.8);

    // Bump active piece up if it now overlaps
    if (this.active && this._collides(this.active.type, this.active.rot, this.active.row, this.active.col)) {
      this.active.row--;
      if (this._collides(this.active.type, this.active.rot, this.active.row, this.active.col)) {
        this._finishRun('gameover');
        return;
      }
    }
    if (topOccupied) {
      this._checkDangerState();
    }
  }

  _checkDangerAndAdvanceCheese() {
    this._checkDangerState();
  }

  _checkDangerState() {
    let danger = false;
    for (let r = BUFFER_ROWS; r < BUFFER_ROWS + 4; r++) {
      if (this.grid[r].some((c) => c !== null)) {
        danger = true;
        break;
      }
    }
    if (danger !== this.isDanger) {
      this.isDanger = danger;
      this.dom.bezel.classList.toggle('is-danger', danger);
    }
    this.audio.setUrgency(this.level, this.isDanger, this.isFever);
  }

  // --------------------------------------------------------------------------
  // Particles, Beams, Shake & Callouts
  // --------------------------------------------------------------------------
  _addShake(mag) {
    if (!this.store.shakeEnabled) return;
    this.shakeMag = Math.min(10, Math.max(this.shakeMag, mag));
  }

  _addCallout(mainText, style = 'main', scoreText = null, subText = null) {
    const layer = this.dom.calloutLayer;
    // Keep layer clean so callouts never stack excessively
    while (layer.children.length > 3) {
      layer.removeChild(layer.firstChild);
    }
    const wrap = document.createElement('div');
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.alignItems = 'center';

    const mainEl = document.createElement('div');
    mainEl.className = `callout-item callout-item--${style}`;
    mainEl.textContent = mainText;
    wrap.appendChild(mainEl);

    if (subText) {
      const subEl = document.createElement('div');
      subEl.className = 'callout-item callout-item--sub';
      subEl.textContent = subText;
      wrap.appendChild(subEl);
    }
    if (scoreText) {
      const scEl = document.createElement('div');
      scEl.className = 'callout-item callout-item--score';
      scEl.textContent = scoreText;
      wrap.appendChild(scEl);
    }
    layer.appendChild(wrap);
    window.setTimeout(() => {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    }, 1080);
  }

  _spawnHardDropBeam(piece, fromRow, toRow) {
    const mat = SHAPES[piece.type][piece.rot];
    let minC = 99;
    let maxC = -1;
    let maxR = -1;
    for (let r = 0; r < mat.length; r++) {
      for (let c = 0; c < mat[r].length; c++) {
        if (!mat[r][c]) continue;
        minC = Math.min(minC, piece.col + c);
        maxC = Math.max(maxC, piece.col + c);
        maxR = Math.max(maxR, toRow + r);
      }
    }
    this.beams.push({
      x: minC * this.cellSize,
      y: Math.max(0, (fromRow - BUFFER_ROWS) * this.cellSize),
      w: (maxC - minC + 1) * this.cellSize,
      h: Math.max(0, (maxR - Math.max(fromRow, BUFFER_ROWS) + 1) * this.cellSize),
      color: PIECE_COLORS[piece.type].fill,
      life: 0.19,
      maxLife: 0.19,
    });
  }

  _spawnLandingSparks(piece, count) {
    const mat = SHAPES[piece.type][piece.rot];
    const color = PIECE_COLORS[piece.type].hi;
    const cells = [];
    for (let r = 0; r < mat.length; r++) {
      for (let c = 0; c < mat[r].length; c++) {
        if (!mat[r][c]) continue;
        cells.push([piece.col + c, piece.row + r]);
      }
    }
    for (let i = 0; i < count; i++) {
      const [gc, gr] = cells[Math.floor(Math.random() * cells.length)];
      if (gr < BUFFER_ROWS) continue;
      this.particles.push({
        x: (gc + Math.random()) * this.cellSize,
        y: (gr - BUFFER_ROWS + 1) * this.cellSize,
        vx: (Math.random() - 0.5) * 140,
        vy: -30 - Math.random() * 110,
        size: 2 + Math.random() * 3,
        color,
        life: 0.25 + Math.random() * 0.2,
        maxLife: 0.45,
        gravity: 340,
      });
    }
  }

  _spawnRowShatter(gridRow) {
    const visRow = gridRow - BUFFER_ROWS;
    if (visRow < 0) return;
    for (let c = 0; c < COLS; c++) {
      const type = this.grid[gridRow][c];
      const color = type ? PIECE_COLORS[type].fill : '#FFFFFF';
      for (let k = 0; k < 2; k++) {
        this.particles.push({
          x: (c + Math.random()) * this.cellSize,
          y: (visRow + Math.random()) * this.cellSize,
          vx: (Math.random() - 0.5) * 210,
          vy: -60 - Math.random() * 170,
          size: 3 + Math.random() * (this.cellSize * 0.22),
          color: k === 0 ? color : '#FFFFFF',
          life: 0.36 + Math.random() * 0.25,
          maxLife: 0.61,
          gravity: 520,
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // Fixed/Delta Update Loop
  // --------------------------------------------------------------------------
  _loop(now) {
    const dt = Math.min(50, Math.max(0, now - this.lastFrameTime));
    this.lastFrameTime = now;

    this._updateFx(dt);

    if (this.phase === 'playing') {
      this._updateGameplay(dt);
    }

    this._renderAll();
    if (this.phase === 'playing') {
      this._updateHud();
    }

    this.rafId = requestAnimationFrame((t) => this._loop(t));
  }

  _updateGameplay(dt) {
    this.elapsedMs += dt;

    // Blitz countdown
    if (this.mode === 'blitz' && this.elapsedMs >= BLITZ_DURATION_MS) {
      this.elapsedMs = BLITZ_DURATION_MS;
      this._finishRun('finish');
      return;
    }

    // Overdrive countdown
    if (this.isFever) {
      this.overdriveTimerMs -= dt;
      if (this.overdriveTimerMs <= 0) {
        this.isFever = false;
        this.overdriveTimerMs = 0;
        this.overdriveCharge = 0;
        this.dom.bezel.classList.remove('is-fever');
        this.audio.setUrgency(this.level, this.isDanger, false);
      } else {
        this.overdriveCharge = (this.overdriveTimerMs / OVERDRIVE_DURATION_MS) * 100;
      }
    }

    // Cheese garbage timer (pauses while clearing lines!)
    if (this.mode === 'cheese' && !this.clearingRows) {
      const interval = Math.max(8500, CHEESE_INTERVAL_MS - (this.cheeseWave - 1) * 700);
      this.cheeseTimerMs += dt;
      const ratio = Math.min(1, this.cheeseTimerMs / interval);
      this.dom.garbageFill.style.height = `${ratio * 100}%`;
      this.dom.garbageFill.classList.toggle('is-imminent', ratio > 0.78);
      if (ratio > 0.8 && !this.cheeseWarned) {
        this.cheeseWarned = true;
        this.audio.garbageWarn();
      }
      if (this.cheeseTimerMs >= interval) {
        this.cheeseTimerMs = 0;
        this.cheeseWarned = false;
        this._pushGarbageRow();
        if (this.phase !== 'playing') return;
      }
    }

    // Handle active line clear flash delay
    if (this.clearingRows) {
      this.clearTimerMs -= dt;
      if (this.clearTimerMs <= 0) {
        this._finalizeLineClear();
      }
      return;
    }

    // DAS / ARR horizontal repeat
    const handling = HANDLING_PRESETS[this.store.handling] || HANDLING_PRESETS.standard;
    if (this.horizDir !== 0) {
      this.dasTimer += dt;
      if (this.dasTimer >= handling.das) {
        if (handling.arr === 0) {
          while (this.moveHorizontal(this.horizDir)) {
            // Instant teleport to wall
          }
        } else {
          this.arrTimer += dt;
          while (this.arrTimer >= handling.arr) {
            this.arrTimer -= handling.arr;
            if (!this.moveHorizontal(this.horizDir)) break;
          }
        }
      }
    }

    // Soft drop repeat
    if (this.held.down && this.active) {
      this.softArrTimer += dt;
      while (this.softArrTimer >= handling.softArr) {
        this.softArrTimer -= handling.softArr;
        if (!this._stepSoftDrop()) break;
      }
    }

    // Gravity
    if (!this.active) return;
    const gInterval = gravityMsForLevel(this.level);
    this.gravityAccum += dt;
    while (this.gravityAccum >= gInterval) {
      this.gravityAccum -= gInterval;
      if (!this._collides(this.active.type, this.active.rot, this.active.row + 1, this.active.col)) {
        this.active.row++;
        this.lastAction = 'drop';
        if (this.active.row > this.lowestRow) {
          this.lowestRow = this.active.row;
          this.lockResets = 0;
          this.lockTimer = 0;
        }
      } else {
        this.gravityAccum = 0;
        break;
      }
    }

    // Lock delay
    this.grounded = this._collides(this.active.type, this.active.rot, this.active.row + 1, this.active.col);
    if (this.grounded) {
      this.lockTimer += dt;
      if (this.lockTimer >= LOCK_DELAY_MS) {
        this._lockActivePiece();
      }
    } else {
      this.lockTimer = 0;
    }
  }

  _updateFx(dt) {
    const sec = dt / 1000;

    // Damped spring recoil (hard drop bounce)
    const springK = 420;
    const damping = 26;
    const force = -springK * this.recoilY - damping * this.recoilVel;
    this.recoilVel += force * sec;
    this.recoilY += this.recoilVel * sec;
    if (Math.abs(this.recoilY) < 0.08 && Math.abs(this.recoilVel) < 0.5) {
      this.recoilY = 0;
      this.recoilVel = 0;
    }

    // Shake decay
    if (this.shakeMag > 0.1) {
      this.shakeX = (Math.random() - 0.5) * 2 * this.shakeMag;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shakeMag;
      this.shakeMag *= Math.pow(0.015, sec);
    } else {
      this.shakeMag = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }

    const totalY = this.recoilY + this.shakeY;
    if (Math.abs(this.shakeX) > 0.05 || Math.abs(totalY) > 0.05) {
      this.dom.bezel.style.transform = `translate3d(${this.shakeX.toFixed(2)}px, ${totalY.toFixed(2)}px, 0)`;
    } else if (this.dom.bezel.style.transform) {
      this.dom.bezel.style.transform = '';
    }

    // Flash decay
    if (this.flashAlpha > 0.005) {
      this.flashAlpha *= Math.pow(0.01, sec);
    } else {
      this.flashAlpha = 0;
    }

    // Beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= sec;
      if (this.beams[i].life <= 0) this.beams.splice(i, 1);
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= sec;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * sec;
      p.x += p.vx * sec;
      p.y += p.vy * sec;
    }
  }

  // --------------------------------------------------------------------------
  // Canvas Rendering
  // --------------------------------------------------------------------------
  _renderAll() {
    this._renderBoard();
    this._renderPreviews();
  }

  _renderBoard() {
    const ctx = this.boardCtx;
    const cs = this.cellSize;
    const w = COLS * cs;
    const h = VISIBLE_ROWS * cs;

    // OLED matte background
    ctx.fillStyle = this.isFever ? '#12100E' : '#0C0E11';
    ctx.fillRect(0, 0, w, h);

    // Subtle Fever warm top tint
    if (this.isFever) {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(243, 120, 32, 0.14)');
      grad.addColorStop(0.5, 'rgba(243, 120, 32, 0.03)');
      grad.addColorStop(1, 'rgba(40, 184, 213, 0.10)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle corner micro-dots (no heavy grid lines)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (let r = 1; r < VISIBLE_ROWS; r++) {
      for (let c = 1; c < COLS; c++) {
        ctx.fillRect(c * cs - 0.5, r * cs - 0.5, 1.2, 1.2);
      }
    }

    // Danger top-zone subtle indicator line
    if (this.isDanger) {
      ctx.fillStyle = 'rgba(229, 73, 52, 0.14)';
      ctx.fillRect(0, 0, w, cs * 2);
      ctx.fillStyle = 'rgba(229, 73, 52, 0.65)';
      ctx.fillRect(0, 0, w, 2);
    }

    // Hard-drop beams (behind blocks)
    for (const b of this.beams) {
      const alpha = (b.life / b.maxLife) * 0.24;
      const grad = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(1, b.color);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = grad;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.restore();
    }

    // Locked blocks
    const clearSet = this.clearingRows ? new Set(this.clearingRows) : null;
    for (let r = BUFFER_ROWS; r < TOTAL_ROWS; r++) {
      const visR = r - BUFFER_ROWS;
      const isClearing = clearSet && clearSet.has(r);
      for (let c = 0; c < COLS; c++) {
        const cell = this.grid[r][c];
        if (!cell) continue;
        this._drawMino(ctx, c * cs, visR * cs, cs, cell, 1);
      }
      if (isClearing) {
        const prog = 1 - Math.max(0, this.clearTimerMs / CLEAR_FLASH_MS);
        ctx.fillStyle = `rgba(255, 255, 255, ${0.88 - prog * 0.25})`;
        ctx.fillRect(0, visR * cs, w, cs);
      }
    }

    // Ghost piece
    if (this.active && !this.clearingRows && this.store.ghostEnabled && this.phase === 'playing') {
      const gRow = this._getGhostRow();
      if (gRow !== this.active.row) {
        const mat = SHAPES[this.active.type][this.active.rot];
        const colDef = PIECE_COLORS[this.active.type];
        for (let r = 0; r < mat.length; r++) {
          for (let c = 0; c < mat[r].length; c++) {
            if (!mat[r][c]) continue;
            const gr = gRow + r - BUFFER_ROWS;
            if (gr < 0 || gr >= VISIBLE_ROWS) continue;
            const gx = (this.active.col + c) * cs;
            const gy = gr * cs;
            ctx.save();
            ctx.strokeStyle = colDef.fill;
            ctx.globalAlpha = 0.42;
            ctx.lineWidth = 1.5;
            ctx.strokeRect(gx + 2, gy + 2, cs - 4, cs - 4);
            ctx.fillStyle = colDef.fill;
            ctx.globalAlpha = 0.08;
            ctx.fillRect(gx + 2, gy + 2, cs - 4, cs - 4);
            ctx.restore();
          }
        }
      }
    }

    // Active piece
    if (this.active && !this.clearingRows) {
      const mat = SHAPES[this.active.type][this.active.rot];
      const lockFrac = this.grounded ? Math.min(1, this.lockTimer / LOCK_DELAY_MS) : 0;
      for (let r = 0; r < mat.length; r++) {
        for (let c = 0; c < mat[r].length; c++) {
          if (!mat[r][c]) continue;
          const visR = this.active.row + r - BUFFER_ROWS;
          if (visR < 0 || visR >= VISIBLE_ROWS) continue;
          const px = (this.active.col + c) * cs;
          const py = visR * cs;
          this._drawMino(ctx, px, py, cs, this.active.type, 1);
          // Subtle darkening sheen indicating lock delay countdown
          if (lockFrac > 0.05) {
            ctx.fillStyle = `rgba(255, 255, 255, ${Math.sin(lockFrac * Math.PI) * 0.22})`;
            ctx.fillRect(px + 1, py + 1, cs - 2, cs - 2);
          }
        }
      }
    }

    // Particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      ctx.restore();
    }

    // Screen flash
    if (this.flashAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  _drawMino(ctx, x, y, size, type, alpha = 1) {
    const def = PIECE_COLORS[type] || PIECE_COLORS.G;
    const gap = Math.max(1, Math.round(size * 0.045));
    const bx = x + gap;
    const by = y + gap;
    const bw = size - gap * 2;
    const bh = size - gap * 2;
    const bevel = Math.max(2, Math.round(bw * 0.14));

    ctx.save();
    ctx.globalAlpha = alpha;

    // Base fill
    ctx.fillStyle = def.fill;
    ctx.fillRect(bx, by, bw, bh);

    // Top & Left specular highlight
    ctx.fillStyle = def.hi;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + bw, by);
    ctx.lineTo(bx + bw - bevel, by + bevel);
    ctx.lineTo(bx + bevel, by + bevel);
    ctx.lineTo(bx + bevel, by + bh - bevel);
    ctx.lineTo(bx, by + bh);
    ctx.closePath();
    ctx.fill();

    // Bottom & Right machined shadow
    ctx.fillStyle = def.lo;
    ctx.beginPath();
    ctx.moveTo(bx + bw, by);
    ctx.lineTo(bx + bw, by + bh);
    ctx.lineTo(bx, by + bh);
    ctx.lineTo(bx + bevel, by + bh - bevel);
    ctx.lineTo(bx + bw - bevel, by + bh - bevel);
    ctx.lineTo(bx + bw - bevel, by + bevel);
    ctx.closePath();
    ctx.fill();

    // Inner recessed hardware face
    ctx.fillStyle = def.fill;
    ctx.fillRect(bx + bevel, by + bevel, bw - bevel * 2, bh - bevel * 2);

    // Special cheese garbage rivet or golden core mark
    const cx = bx + bw * 0.5;
    const cy = by + bh * 0.5;
    if (type === 'G') {
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      const d = Math.max(1.2, bw * 0.11);
      ctx.fillRect(cx - d * 0.5, cy - d * 0.5, d, d);
    } else if (type === 'C') {
      ctx.fillStyle = '#FFF5C4';
      const d = Math.max(2, bw * 0.24);
      ctx.fillRect(cx - d * 0.5, cy - d * 0.5, d, d);
    } else if (this.store.shapePips && bw >= 12) {
      this._drawShapePip(ctx, cx, cy, bw * 0.22, def.pip);
    }

    ctx.restore();
  }

  _drawShapePip(ctx, cx, cy, r, pip) {
    ctx.fillStyle = 'rgba(12, 14, 17, 0.52)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = Math.max(1, r * 0.35);

    ctx.beginPath();
    if (pip === 'bar') {
      ctx.fillRect(cx - r * 1.15, cy - r * 0.35, r * 2.3, r * 0.7);
      return;
    }
    if (pip === 'square') {
      ctx.fillRect(cx - r * 0.75, cy - r * 0.75, r * 1.5, r * 1.5);
      return;
    }
    if (pip === 'diamond') {
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fill();
      return;
    }
    if (pip === 'tri-up') {
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy + r * 0.8);
      ctx.lineTo(cx - r, cy + r * 0.8);
      ctx.closePath();
      ctx.fill();
      return;
    }
    if (pip === 'tri-dn') {
      ctx.moveTo(cx, cy + r);
      ctx.lineTo(cx + r, cy - r * 0.8);
      ctx.lineTo(cx - r, cy - r * 0.8);
      ctx.closePath();
      ctx.fill();
      return;
    }
    if (pip === 'ring') {
      ctx.arc(cx, cy, r * 0.75, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    if (pip === 'cross') {
      ctx.fillRect(cx - r * 0.3, cy - r, r * 0.6, r * 2);
      ctx.fillRect(cx - r, cy - r * 0.3, r * 2, r * 0.6);
    }
  }

  _drawCenteredPiece(ctx, type, areaX, areaY, areaW, areaH, maxCell, alpha = 1) {
    if (!type) return;
    const mat = SHAPES[type][0];
    let minR = 99;
    let maxR = -1;
    let minC = 99;
    let maxC = -1;
    for (let r = 0; r < mat.length; r++) {
      for (let c = 0; c < mat[r].length; c++) {
        if (!mat[r][c]) continue;
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
        minC = Math.min(minC, c);
        maxC = Math.max(maxC, c);
      }
    }
    const pieceCols = maxC - minC + 1;
    const pieceRows = maxR - minR + 1;
    const cs = Math.max(6, Math.floor(Math.min(maxCell, (areaW * 0.76) / pieceCols, (areaH * 0.78) / pieceRows)));
    const startX = Math.round(areaX + (areaW - pieceCols * cs) / 2);
    const startY = Math.round(areaY + (areaH - pieceRows * cs) / 2);

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (!mat[r][c]) continue;
        this._drawMino(ctx, startX + (c - minC) * cs, startY + (r - minR) * cs, cs, type, alpha);
      }
    }
  }

  _renderPreviews() {
    const holdAlpha = this.canHold ? 1 : 0.36;
    this.dom.holdBay.classList.toggle('is-locked', !this.canHold && this.holdType !== null);
    this.dom.mHoldBay.classList.toggle('is-locked', !this.canHold && this.holdType !== null);

    // Desktop hold
    const hw = this.dom.holdCanvas.width / this.dpr;
    const hh = this.dom.holdCanvas.height / this.dpr;
    this.holdCtx.fillStyle = '#0E1014';
    this.holdCtx.fillRect(0, 0, hw, hh);
    if (this.holdType) {
      this._drawCenteredPiece(this.holdCtx, this.holdType, 0, 0, hw, hh, 20, holdAlpha);
    }

    // Desktop next (5 queue)
    const nw = this.dom.nextCanvas.width / this.dpr;
    const nh = this.dom.nextCanvas.height / this.dpr;
    this.nextCtx.fillStyle = '#0E1014';
    this.nextCtx.fillRect(0, 0, nw, nh);
    const slotH = nh / 5;
    for (let i = 0; i < 5; i++) {
      const t = this.queue[i];
      if (!t) continue;
      if (i === 0) {
        this.nextCtx.fillStyle = 'rgba(255, 255, 255, 0.035)';
        this.nextCtx.fillRect(0, 0, nw, slotH);
      }
      this._drawCenteredPiece(this.nextCtx, t, 0, i * slotH, nw, slotH, i === 0 ? 19 : 14, i === 0 ? 1 : 0.85);
    }

    // Mobile hold
    const mhw = this.dom.mHoldCanvas.width / this.dpr;
    const mhh = this.dom.mHoldCanvas.height / this.dpr;
    this.mHoldCtx.fillStyle = '#0E1014';
    this.mHoldCtx.fillRect(0, 0, mhw, mhh);
    if (this.holdType) {
      this._drawCenteredPiece(this.mHoldCtx, this.holdType, 0, 6, mhw, mhh - 8, 11, holdAlpha);
    }

    // Mobile next (1 primary)
    const mnw = this.dom.mNextCanvas.width / this.dpr;
    const mnh = this.dom.mNextCanvas.height / this.dpr;
    this.mNextCtx.fillStyle = '#0E1014';
    this.mNextCtx.fillRect(0, 0, mnw, mnh);
    if (this.queue[0]) {
      this._drawCenteredPiece(this.mNextCtx, this.queue[0], 0, 6, mnw, mnh - 8, 11, 1);
    }
  }

  // --------------------------------------------------------------------------
  // HUD Updates
  // --------------------------------------------------------------------------
  _updateHud() {
    const meta = MODE_META[this.mode];
    const r = this.store.records;

    this.dom.statScore.textContent = this.score.toLocaleString();
    this.dom.mScore.textContent = this.score.toLocaleString();
    this.dom.statLevel.textContent = `${this.level}`;
    this.dom.scoreMult.classList.toggle('is-active', this.isFever);

    if (this.mode === 'sprint') {
      const left = Math.max(0, SPRINT_TARGET_LINES - this.lines);
      this.dom.statLinesLabel.textContent = 'LEFT';
      this.dom.statLines.textContent = `${left}`;
      this.dom.mLinesLabel.textContent = 'LEFT';
      this.dom.mLines.textContent = `${left}`;
      this.dom.statTimeLabel.textContent = 'TIME';
      this.dom.statTime.textContent = formatSprintTime(this.elapsedMs);
      this.dom.mTimeLabel.textContent = 'TIME';
      this.dom.mTime.textContent = formatClock(this.elapsedMs, false);
      this.dom.statExtraLabel.textContent = 'BEST';
      this.dom.statExtra.textContent = r.sprintBestMs != null ? formatSprintTime(r.sprintBestMs) : '--';
      this.dom.bestValue.textContent = formatSprintTime(r.sprintBestMs);
    } else if (this.mode === 'blitz') {
      const remain = Math.max(0, BLITZ_DURATION_MS - this.elapsedMs);
      this.dom.statLinesLabel.textContent = 'LINES';
      this.dom.statLines.textContent = `${this.lines}`;
      this.dom.mLinesLabel.textContent = 'LINES';
      this.dom.mLines.textContent = `${this.lines}`;
      this.dom.statTimeLabel.textContent = 'REMAIN';
      this.dom.statTime.textContent = formatClock(remain, true);
      this.dom.mTimeLabel.textContent = 'LEFT';
      this.dom.mTime.textContent = formatClock(remain, false);
      this.dom.statExtraLabel.textContent = 'BEST';
      this.dom.statExtra.textContent = r.blitzScore.toLocaleString();
      this.dom.bestValue.textContent = r.blitzScore.toLocaleString();
    } else if (this.mode === 'cheese') {
      this.dom.statLinesLabel.textContent = 'LINES';
      this.dom.statLines.textContent = `${this.lines}`;
      this.dom.mLinesLabel.textContent = 'CORE';
      this.dom.mLines.textContent = `${this.coresCleared}`;
      this.dom.statTimeLabel.textContent = 'TIME';
      this.dom.statTime.textContent = formatClock(this.elapsedMs, true);
      this.dom.mTimeLabel.textContent = 'WAVE';
      this.dom.mTime.textContent = `W${this.cheeseWave}`;
      this.dom.statExtraLabel.textContent = 'CORES';
      this.dom.statExtra.textContent = `${this.coresCleared}`;
      this.dom.bestValue.textContent = r.cheeseScore.toLocaleString();
    } else {
      this.dom.statLinesLabel.textContent = 'LINES';
      this.dom.statLines.textContent = `${this.lines}`;
      this.dom.mLinesLabel.textContent = 'LINES';
      this.dom.mLines.textContent = `${this.lines}`;
      this.dom.statTimeLabel.textContent = 'TIME';
      this.dom.statTime.textContent = formatClock(this.elapsedMs, true);
      this.dom.mTimeLabel.textContent = 'LV';
      this.dom.mTime.textContent = `${this.level}`;
      this.dom.statExtraLabel.textContent = 'MAX LV';
      this.dom.statExtra.textContent = `${Math.max(this.level, r.marathonLevel)}`;
      this.dom.bestValue.textContent = r.marathonScore.toLocaleString();
    }

    const pps = this.elapsedMs > 500 ? (this.piecesPlaced / (this.elapsedMs / 1000)).toFixed(2) : '0.00';
    this.dom.statPps.textContent = pps;

    this.dom.statCombo.textContent = this.combo >= 1 ? `×${this.combo}` : '-';
    this.dom.ledCombo.classList.toggle('is-combo', this.combo >= 1);

    this.dom.statB2b.textContent = this.b2bActive ? 'ON' : 'OFF';
    this.dom.ledB2b.classList.toggle('is-b2b', this.b2bActive);

    this.dom.statTetris.textContent = `${this.tetrisCount}`;
    this.dom.statTspins.textContent = `${this.tspinCount}`;
    this.dom.statMaxCombo.textContent = `${this.maxCombo}`;

    this.dom.modeIndicator.textContent = meta.label;
    this.dom.bestModeTag.textContent = meta.label;
    this.dom.bestLabel.textContent = meta.bestLabel;

    // Overdrive LED bar
    this.dom.overdriveModule.classList.toggle('is-disabled', !meta.overdrive);
    this.dom.overdriveModule.classList.toggle('is-fever', this.isFever);

    if (!meta.overdrive) {
      this.dom.overdriveBadge.textContent = 'OFF';
      this.dom.overdriveStatus.textContent = 'PURE';
      this.dom.overdrivePct.textContent = '--';
      this.odSegEls.forEach((el) => (el.className = 'od-seg'));
    } else if (this.isFever) {
      const secs = (this.overdriveTimerMs / 1000).toFixed(1);
      this.dom.overdriveBadge.textContent = 'ACTIVE';
      this.dom.overdriveStatus.textContent = '×2.0';
      this.dom.overdrivePct.textContent = `${secs}s`;
      const filled = Math.ceil((this.overdriveCharge / 100) * OVERDRIVE_SEGMENTS);
      this.odSegEls.forEach((el, i) => {
        el.className = i < filled ? 'od-seg is-fever' : 'od-seg';
      });
    } else {
      const pct = Math.round(this.overdriveCharge);
      this.dom.overdriveBadge.textContent = pct >= 75 ? 'HOT' : 'READY';
      this.dom.overdriveStatus.textContent = '×1.0';
      this.dom.overdrivePct.textContent = `${pct}%`;
      const filled = Math.floor((this.overdriveCharge / 100) * OVERDRIVE_SEGMENTS);
      this.odSegEls.forEach((el, i) => {
        if (i < filled) {
          el.className = i >= 9 ? 'od-seg is-high' : 'od-seg is-filled';
        } else {
          el.className = 'od-seg';
        }
      });
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__TE84_TETRIS__ = new TetrisApp();
});
