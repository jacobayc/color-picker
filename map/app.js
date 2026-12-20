import { COUNTRIES } from './countries.js';

const WORLD_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json';
const MAX_LIVES = 5;
const ARROWS = ['⬆️', '↗️', '➡️', '↘️', '⬇️', '↙️', '⬅️', '↖️'];

const el = {
  svg: document.getElementById('map-svg'),
  loading: document.getElementById('loading'),
  input: document.getElementById('guess-input'),
  submit: document.getElementById('submit-btn'),
  suggestions: document.getElementById('suggestions'),
  guesses: document.getElementById('guesses'),
  hearts: document.getElementById('hearts'),
  score: document.getElementById('score'),
  streak: document.getElementById('streak'),
  hintContinent: document.getElementById('hint-continent'),
  hintCapital: document.getElementById('hint-capital'),
  hintFlag: document.getElementById('hint-flag'),
  resultBox: document.getElementById('result-box'),
  resultTitle: document.getElementById('result-title'),
  resultMeta: document.getElementById('result-meta'),
  nextBtn: document.getElementById('next-btn'),
  skipBtn: document.getElementById('skip-btn'),
  focusBtn: document.getElementById('focus-btn'),
  resetZoomBtn: document.getElementById('reset-zoom-btn'),
  themeBtn: document.getElementById('theme-btn'),
  flagModal: document.getElementById('flag-modal'),
  flagModalEmoji: document.getElementById('flag-modal-emoji'),
  diffBtns: document.querySelectorAll('.diff-btn'),
  diffSpec: document.getElementById('diff-spec'),
  roundStatus: document.getElementById('round-status'),
  resultStamp: document.getElementById('result-stamp'),
  tallyMarks: document.getElementById('tally-marks'),
  roundModal: document.getElementById('round-modal'),
  roundConfetti: document.getElementById('round-confetti'),
  roundModalTag: document.getElementById('round-modal-tag'),
  roundModalHeadline: document.getElementById('round-modal-headline'),
  roundModalFlag: document.getElementById('round-modal-flag'),
  roundModalKo: document.getElementById('round-modal-ko'),
  roundModalEn: document.getElementById('round-modal-en'),
  roundModalMeta: document.getElementById('round-modal-meta'),
  roundModalReward: document.getElementById('round-modal-reward'),
  modalNextBtn: document.getElementById('modal-next-btn'),
  modalCloseBtn: document.getElementById('modal-close-btn'),
  searchRow: document.querySelector('.search-row'),
  mapCard: document.querySelector('.map-card'),
};

const DIFF_LABELS = {
  easy: 'ST-E / EASY',
  normal: 'ST-N / NORMAL',
  hard: 'ST-H / HARD',
};

let svg, g, labelsG, projection, pathGen, zoom;
let width = 960, height = 560;
let features = [];
let neighborsByIndex = [];
let playable = []; // { id, index, feature, centroid, ko, en, continent, capital, flag, aliases }
let byId = new Map();

let state = {
  difficulty: 'easy',
  target: null,
  deck: [],
  lives: MAX_LIVES,
  guesses: [],
  finished: false,
  finishedAt: 0,
  score: 0,
  streak: 0,
  activeSuggestion: -1,
  filtered: [],
};

function calcBearing([lon1, lat1], [lon2, lat2]) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return ARROWS[Math.round(deg / 45) % 8];
}

function calcDistanceKm(c1, c2) {
  return Math.round(d3.geoDistance(c1, c2) * 6371);
}

function focusOnTarget(animated = true) {
  if (!state.target) return;
  const [[x0, y0], [x1, y1]] = pathGen.bounds(state.target.feature);
  const dx = Math.max(x1 - x0, 12);
  const dy = Math.max(y1 - y0, 12);
  // 경도 180도 걸친 국가(러시아, 미국 등)는 bounds가 과도하게 넓으므로 중심 기준 적정 줌 사용
  let k, tx, ty;
  if (dx > width * 0.75) {
    const [cx, cy] = projection(state.target.centroid);
    k = 2.2;
    tx = width / 2 - k * cx;
    ty = height / 2 - k * cy;
  } else {
    k = Math.max(2.0, Math.min(18, 0.26 / Math.max(dx / width, dy / height)));
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    tx = width / 2 - k * cx;
    ty = height / 2 - k * cy;
  }
  const transform = d3.zoomIdentity.translate(tx, ty).scale(k);
  if (animated) {
    svg.transition().duration(650).call(zoom.transform, transform);
  } else {
    svg.call(zoom.transform, transform);
  }
}

function resetZoom() {
  svg.transition().duration(500).call(zoom.transform, d3.zoomIdentity);
}

function renderMapState() {
  const t = state.target;
  if (!t) return;

  const neighborIds = new Set(
    (neighborsByIndex[t.index] || [])
      .map((idx) => features[idx]?.id)
      .filter((id) => id && id !== t.id && byId.has(id))
  );
  const guessedIds = new Set(state.guesses.map((g) => g.country.id));

  g.selectAll('path.country')
    .attr('class', (d) => {
      if (d.id === t.id) return state.finished ? 'country solved' : 'country target';
      if (guessedIds.has(d.id)) return 'country guessed';
      if (neighborIds.has(d.id)) return 'country neighbor';
      return 'country';
    });

  labelsG.selectAll('*').remove();

  const placed = [];
  const currentK = d3.zoomTransform(svg.node()).k || 1;
  const labelFont = Math.max(1.1, 12 / Math.pow(currentK, 0.78));
  const markFontBase = Math.max(0.95, 11 / Math.pow(currentK, 0.86));

  function getInnerPointAndBounds(feature) {
    let targetGeom = feature;
    if (feature.geometry?.type === 'MultiPolygon') {
      let bestArea = -1;
      for (const coords of feature.geometry.coordinates) {
        const poly = { type: 'Polygon', coordinates: coords };
        const a = pathGen.area(poly);
        if (a > bestArea) {
          bestArea = a;
          targetGeom = poly;
        }
      }
    }
    const center = pathGen.centroid(targetGeom);
    const [[x0, y0], [x1, y1]] = pathGen.bounds(targetGeom);
    return { cx: center[0], cy: center[1], bw: Math.max(1, x1 - x0), bh: Math.max(1, y1 - y0) };
  }

  // 문제 국가 ? 마커 (또는 정답 공개 시 국가명)
  const targetBox = getInnerPointAndBounds(t.feature);
  const [tx, ty] = projection(t.centroid);
  if (Number.isFinite(tx) && Number.isFinite(ty)) {
    const fittedMark = Math.max(
      0.7,
      Math.min(markFontBase, targetBox.bh * 0.58, targetBox.bw * 0.68)
    );
    const fontSize = state.finished ? labelFont : fittedMark;
    const strokeW = Math.min(fontSize * 0.13, 1.35 / currentK);
    labelsG
      .append('text')
      .attr('class', state.finished ? 'map-label' : 'target-mark')
      .attr('x', tx)
      .attr('y', ty)
      .style('font-size', `${fontSize}px`)
      .style('stroke-width', `${strokeW}px`)
      .text(state.finished ? `${t.flag} ${t.ko}` : '?');
    placed.push({ x: tx, y: ty, w: 18 / Math.pow(currentK, 0.6), h: 12 / Math.pow(currentK, 0.6) });
  }

  const placeLabel = (country, cls) => {
    const { cx, cy, bw, bh } = getInnerPointAndBounds(country.feature);
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
    const maxByWidth = (bw * 0.85) / Math.max(country.ko.length, 1);
    const maxByHeight = bh * 0.55;
    const fittedFont = Math.max(0.75, Math.min(labelFont, maxByWidth, maxByHeight));
    const strokeW = Math.min(fittedFont * 0.13, 1.3 / currentK);

    labelsG
      .append('text')
      .attr('class', cls)
      .attr('x', cx)
      .attr('y', cy)
      .attr('dominant-baseline', 'central')
      .style('font-size', `${fittedFont}px`)
      .style('stroke-width', `${strokeW}px`)
      .text(country.ko);
  };

  // 오답 제출한 국가 이름 표시 (모든 난이도)
  for (const item of state.guesses) {
    if (!item.correct) {
      placeLabel(item.country, 'map-label guessed-label');
    }
  }

  // 난이도별 주변국 라벨 (이미 오답으로 표시된 국가는 제외)
  if (state.difficulty !== 'hard') {
    let neighborList = [...neighborIds]
      .filter((id) => !guessedIds.has(id))
      .map((id) => byId.get(id))
      .filter(Boolean);
    if (state.difficulty === 'normal') {
      neighborList = neighborList.slice(0, 2);
    }
    for (const nb of neighborList) {
      placeLabel(nb, 'map-label');
    }
  }
}

function updateHints() {
  const t = state.target;
  const wrongCount = state.guesses.filter((g) => !g.correct).length;

  const showContinent = state.difficulty === 'easy' || wrongCount >= 1 || state.finished;
  const showCapital = wrongCount >= 1 || state.finished;
  const showFlag = wrongCount >= 2 || state.finished;

  el.hintContinent.textContent = showContinent ? t.continent : '1차 오답 시 공개';
  el.hintContinent.className = showContinent ? '' : 'hint-locked';

  el.hintCapital.textContent = showCapital ? t.capital : '1차 오답 시 공개';
  el.hintCapital.className = showCapital ? '' : 'hint-locked';

  if (showFlag) {
    el.hintFlag.className = '';
    el.hintFlag.innerHTML = `<button type="button" class="flag-btn" title="클릭하여 국기 크게 보기"><span class="flag-emoji">${t.flag}</span><span>ZOOM ↗</span></button>`;
    el.hintFlag.querySelector('.flag-btn').addEventListener('click', () => {
      el.flagModalEmoji.textContent = t.flag;
      el.flagModal.classList.add('open');
    });
  } else {
    el.hintFlag.textContent = '2차 오답 시 공개';
    el.hintFlag.className = 'hint-locked';
  }
}

function renderTallyMarks(count) {
  if (!el.tallyMarks) return;
  const maxShow = Math.min(count, 5);
  // Hand-drawn scratch tally mark strokes (바를 정 / street doodle feel)
  const strokes = [
    '<path d="M4 13L5 3" stroke="#0F4CE8" stroke-width="2.2" stroke-linecap="round"/>',
    '<path d="M9 13L10 2.5" stroke="#0F4CE8" stroke-width="2.2" stroke-linecap="round"/>',
    '<path d="M14 13.5L15 3" stroke="#0F4CE8" stroke-width="2.2" stroke-linecap="round"/>',
    '<path d="M19 13L20 2.5" stroke="#0F4CE8" stroke-width="2.2" stroke-linecap="round"/>',
    '<path d="M2 10.5L22 5" stroke="#D9480F" stroke-width="2.3" stroke-linecap="round"/>',
  ];
  const label = `${count} / ${MAX_LIVES}`;
  const isDark = document.documentElement.dataset.theme === 'dark';
  const strokeColor = isDark ? '#FFD200' : '#0F4CE8';
  const svgInner = strokes
    .slice(0, maxShow)
    .map((s) => s.replace('#0F4CE8', strokeColor))
    .join('');
  el.tallyMarks.innerHTML =
    (maxShow > 0
      ? `<svg width="24" height="15" viewBox="0 0 24 15" fill="none" aria-hidden="true">${svgInner}</svg>`
      : '') + `<span>${label}</span>`;
}

function updateHearts() {
  el.hearts.setAttribute('aria-label', `남은 기회 ${state.lives}회`);
  let html = '';
  for (let i = 0; i < MAX_LIVES; i++) {
    html += `<span class="life-slab${i >= state.lives ? ' used' : ''}" aria-hidden="true"></span>`;
  }
  el.hearts.innerHTML = html;
  renderTallyMarks(state.guesses.filter((g) => !g.correct).length);
}

function renderGuesses() {
  el.guesses.innerHTML = '';
  for (const item of state.guesses) {
    const row = document.createElement('div');
    row.className = `guess-row${item.correct ? ' correct' : ''}`;
    row.innerHTML = `
      <span>${item.country.flag} ${item.country.ko}</span>
      <span class="dist">${item.correct ? 'BINGO!' : `${item.distance.toLocaleString()} KM`}</span>
      <span class="guess-arrow">${item.correct ? '★' : item.arrow}</span>
    `;
    el.guesses.appendChild(row);
  }
}

function triggerFlash(node, cls, duration = 650) {
  if (!node) return;
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
  setTimeout(() => node.classList.remove(cls), duration);
}

function spawnConfetti() {
  if (!el.roundConfetti) return;
  el.roundConfetti.innerHTML = '';
  const colors = ['#FFD200', '#0F4CE8', '#00C853', '#F59B00', '#FAF6EE', '#111111'];
  const count = 28;
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const dist = 110 + Math.random() * 210;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist + 140 + Math.random() * 140;
    const rot = (Math.random() > 0.5 ? 1 : -1) * (240 + Math.random() * 480);
    const dur = 0.85 + Math.random() * 0.5;
    const size = 8 + Math.random() * 8;
    piece.style.width = `${size}px`;
    piece.style.height = `${Math.random() > 0.45 ? size : size * 0.55}px`;
    piece.style.background = colors[i % colors.length];
    piece.style.setProperty('--dx', `${dx.toFixed(1)}px`);
    piece.style.setProperty('--dy', `${dy.toFixed(1)}px`);
    piece.style.setProperty('--rot', `${rot.toFixed(0)}deg`);
    piece.style.setProperty('--dur', `${dur.toFixed(2)}s`);
    el.roundConfetti.appendChild(piece);
  }
  setTimeout(() => {
    if (el.roundConfetti) el.roundConfetti.innerHTML = '';
  }, 1500);
}

function closeRoundModal() {
  if (el.roundModal) el.roundModal.classList.remove('open');
}

function openRoundModal(won, reason, earnedPoints, prevStreak) {
  if (!el.roundModal) return;
  const t = state.target;
  el.roundModal.classList.remove('win', 'lose');
  el.roundModal.classList.add(won ? 'win' : 'lose', 'open');

  if (won) {
    el.roundModalTag.textContent = 'BINGO // ROUND CLEAR';
    el.roundModalHeadline.textContent = '정답! ★';
  } else if (reason === 'skip') {
    el.roundModalTag.textContent = 'SKIP // ANSWER REVEAL';
    el.roundModalHeadline.textContent = '정답 공개';
  } else {
    el.roundModalTag.textContent = 'MISSED // OUT OF CHANCES';
    el.roundModalHeadline.textContent = '오답! ✕';
  }

  el.roundModalFlag.textContent = t.flag;
  el.roundModalKo.textContent = t.ko;
  el.roundModalEn.textContent = t.en;
  el.roundModalMeta.textContent = `CONTINENT: ${t.continent} · CAPITAL: ${t.capital}`;

  if (won) {
    el.roundModalReward.innerHTML = `
      <span class="reward-chip">+${earnedPoints} PTS</span>
      <span class="reward-chip cobalt">STREAK ${state.streak} ★</span>
    `;
  } else {
    el.roundModalReward.innerHTML = prevStreak > 0
      ? `<span class="reward-chip muted">STREAK RESET (${prevStreak} → 0)</span>`
      : `<span class="reward-chip muted">TOTAL ${state.score} PTS</span>`;
  }

  if (el.modalNextBtn) {
    setTimeout(() => el.modalNextBtn.focus(), 60);
  }
}

function finishRound(won, reason = 'guess') {
  state.finished = true;
  state.finishedAt = Date.now();
  el.input.blur();
  el.input.disabled = true;
  el.submit.disabled = true;
  el.skipBtn.disabled = true;
  closeSuggestions();

  let earnedPoints = 0;
  const prevStreak = state.streak;
  if (won) {
    const diffMult = state.difficulty === 'hard' ? 3 : state.difficulty === 'normal' ? 2 : 1;
    earnedPoints = state.lives * 20 * diffMult;
    state.score += earnedPoints;
    state.streak += 1;
  } else {
    state.streak = 0;
  }
  el.score.textContent = state.score;
  el.streak.textContent = state.streak;

  const t = state.target;
  el.resultBox.className = `result-box show ${won ? 'win' : 'lose'}`;
  if (el.resultStamp) {
    el.resultStamp.textContent = won
      ? `BINGO // +${earnedPoints} PTS`
      : reason === 'skip'
        ? 'SKIP // ANSWER REVEAL'
        : 'MISSED // ANSWER REVEAL';
  }
  if (el.roundStatus) {
    el.roundStatus.textContent = won ? 'ROUND CLEAR' : 'ROUND OVER';
  }
  el.resultTitle.textContent = won
    ? `정답! ${t.flag} ${t.ko} (${t.en})`
    : `정답은 ${t.flag} ${t.ko} (${t.en})`;
  el.resultMeta.textContent = `CONTINENT: ${t.continent} · CAPITAL: ${t.capital}`;

  updateHints();
  renderMapState();

  if (won) {
    triggerFlash(el.mapCard, 'flash-win', 700);
    spawnConfetti();
  }
  openRoundModal(won, reason, earnedPoints, prevStreak);
}

function submitGuess(country) {
  if (state.finished || !country) return;
  if (state.guesses.some((g) => g.country.id === country.id)) return;

  const isCorrect = country.id === state.target.id;
  const distance = isCorrect ? 0 : calcDistanceKm(country.centroid, state.target.centroid);
  const arrow = isCorrect ? '🎉' : calcBearing(country.centroid, state.target.centroid);

  state.guesses.unshift({ country, correct: isCorrect, distance, arrow });
  if (!isCorrect) state.lives -= 1;

  el.input.value = '';
  closeSuggestions();
  updateHearts();
  renderGuesses();
  updateHints();
  renderMapState();

  if (isCorrect) {
    finishRound(true, 'guess');
  } else if (state.lives <= 0) {
    triggerFlash(el.searchRow, 'shake', 360);
    triggerFlash(el.mapCard, 'flash-wrong', 500);
    finishRound(false, 'lives');
  } else {
    triggerFlash(el.searchRow, 'shake', 360);
    triggerFlash(el.mapCard, 'flash-wrong', 500);
  }
}

function refillDeck() {
  const arr = [...playable];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (state.target && arr.length > 1 && arr[arr.length - 1].id === state.target.id) {
    [arr[0], arr[arr.length - 1]] = [arr[arr.length - 1], arr[0]];
  }
  state.deck = arr;
}

function startNewRound() {
  if (state.deck.length === 0) refillDeck();
  state.target = state.deck.pop();
  state.lives = MAX_LIVES;
  state.guesses = [];
  state.finished = false;

  closeRoundModal();
  if (el.roundConfetti) el.roundConfetti.innerHTML = '';

  el.input.value = '';
  el.input.disabled = false;
  el.submit.disabled = false;
  el.skipBtn.disabled = false;
  el.resultBox.className = 'result-box';
  if (el.roundStatus) el.roundStatus.textContent = 'ACTIVE ROUND';

  updateHearts();
  renderGuesses();
  updateHints();
  renderMapState();
  el.input.blur();
  if (window.scrollY > 0) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  focusOnTarget(true);
}

const CHOSUNG = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];

function toChosung(str) {
  let out = '';
  for (const ch of str) {
    if (ch === ' ') continue;
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      out += CHOSUNG[Math.floor((code - 0xac00) / 588)];
    } else {
      out += ch.toLowerCase();
    }
  }
  return out;
}

function isChosungQuery(q) {
  return /^[ㄱ-ㅎ\s]+$/.test(q);
}

function findMatches(query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const qNoSpace = q.replace(/\s+/g, '');
  const chosungMode = isChosungQuery(q);

  return playable
    .filter((c) => {
      if (
        c.ko.toLowerCase().includes(q) ||
        c.en.toLowerCase().includes(q) ||
        c.aliases.some((a) => a.toLowerCase().includes(q))
      ) {
        return true;
      }
      if (chosungMode) {
        return (
          c.koChosung.includes(qNoSpace) ||
          c.aliasChosungs.some((ac) => ac.includes(qNoSpace))
        );
      }
      return false;
    })
    .slice(0, 8);
}

function closeSuggestions() {
  el.suggestions.classList.remove('open');
  el.suggestions.innerHTML = '';
  state.activeSuggestion = -1;
  state.filtered = [];
}

function renderSuggestions(list) {
  state.filtered = list;
  state.activeSuggestion = list.length ? 0 : -1;
  if (!list.length) {
    closeSuggestions();
    return;
  }
  el.suggestions.innerHTML = '';
  list.forEach((c, idx) => {
    const div = document.createElement('div');
    div.className = `suggestion-item${idx === 0 ? ' active' : ''}`;
    div.innerHTML = `<span>${c.flag} ${c.ko}</span><span class="suggestion-en">${c.en}</span>`;
    div.addEventListener('mousedown', (e) => {
      e.preventDefault();
      submitGuess(c);
    });
    el.suggestions.appendChild(div);
  });
  el.suggestions.classList.add('open');
}

function handleSubmitText() {
  const q = el.input.value.trim().toLowerCase();
  if (!q) return;
  const exact = playable.find(
    (c) =>
      c.ko.toLowerCase() === q ||
      c.en.toLowerCase() === q ||
      c.aliases.some((a) => a.toLowerCase() === q)
  );
  if (exact) {
    submitGuess(exact);
  } else if (state.filtered.length > 0) {
    const pick = state.filtered[Math.max(0, state.activeSuggestion)];
    submitGuess(pick);
  }
}

async function init() {
  try {
    const world = await d3.json(WORLD_URL);
    const geom = world.objects.countries;
    features = topojson.feature(world, geom).features;
    neighborsByIndex = topojson.neighbors(geom.geometries);

    features.forEach((feature, index) => {
      const id = String(feature.id).padStart(3, '0');
      feature.id = id;
      const meta = COUNTRIES[id];
      if (!meta || byId.has(id)) return;
      const [ko, en, continent, capital, flag, aliases = []] = meta;
      const item = {
        id,
        index,
        feature,
        centroid: d3.geoCentroid(feature),
        ko,
        en,
        continent,
        capital,
        flag,
        aliases,
        koChosung: toChosung(ko),
        aliasChosungs: aliases.map(toChosung),
      };
      playable.push(item);
      byId.set(id, item);
    });

    svg = d3.select('#map-svg').attr('viewBox', `0 0 ${width} ${height}`);

    const defs = svg.append('defs');
    const hatch = defs
      .append('pattern')
      .attr('id', 'stack-hatch')
      .attr('patternUnits', 'userSpaceOnUse')
      .attr('width', 6)
      .attr('height', 6)
      .attr('patternTransform', 'rotate(-45)');
    hatch.append('rect').attr('width', 6).attr('height', 6).attr('fill', '#F59B00');
    hatch.append('line').attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 6).attr('stroke', '#111111').attr('stroke-width', 1.8).attr('stroke-opacity', 0.35);

    projection = d3.geoNaturalEarth1().fitSize([width, height], { type: 'Sphere' });
    pathGen = d3.geoPath(projection);

    const rootG = svg.append('g');
    rootG
      .append('path')
      .datum(d3.geoGraticule10())
      .attr('d', pathGen)
      .attr('fill', 'none')
      .attr('stroke', 'rgba(255, 255, 255, 0.14)')
      .attr('stroke-width', 0.5)
      .attr('vector-effect', 'non-scaling-stroke')
      .attr('pointer-events', 'none');
    g = rootG.append('g');
    labelsG = rootG.append('g');

    g.selectAll('path.country')
      .data(features)
      .join('path')
      .attr('class', 'country')
      .attr('d', pathGen);

    zoom = d3
      .zoom()
      .scaleExtent([1, 28])
      .on('zoom', (event) => {
        rootG.attr('transform', event.transform);
      })
      .on('end', () => {
        if (state.target) renderMapState();
      });

    svg.call(zoom);
    el.loading.style.display = 'none';
    startNewRound();
  } catch (err) {
    el.loading.innerHTML = '<div class="loading-card"><strong>LOAD ERROR</strong>지도 데이터를 불러오지 못했습니다. 새로고침해 주세요.</div>';
    console.error(err);
  }
}

el.input.addEventListener('input', () => renderSuggestions(findMatches(el.input.value)));
el.input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' && state.filtered.length) {
    e.preventDefault();
    state.activeSuggestion = (state.activeSuggestion + 1) % state.filtered.length;
    [...el.suggestions.children].forEach((node, i) =>
      node.classList.toggle('active', i === state.activeSuggestion)
    );
  } else if (e.key === 'ArrowUp' && state.filtered.length) {
    e.preventDefault();
    state.activeSuggestion = (state.activeSuggestion - 1 + state.filtered.length) % state.filtered.length;
    [...el.suggestions.children].forEach((node, i) =>
      node.classList.toggle('active', i === state.activeSuggestion)
    );
  } else if (e.key === 'Enter') {
    e.preventDefault();
    handleSubmitText();
  } else if (e.key === 'Escape') {
    closeSuggestions();
  }
});
el.input.addEventListener('blur', () => setTimeout(closeSuggestions, 120));
el.submit.addEventListener('click', handleSubmitText);
el.nextBtn.addEventListener('click', startNewRound);
el.skipBtn.addEventListener('click', () => finishRound(false, 'skip'));
el.focusBtn.addEventListener('click', () => focusOnTarget(true));
el.resetZoomBtn.addEventListener('click', resetZoom);

if (el.modalNextBtn) {
  el.modalNextBtn.addEventListener('click', startNewRound);
}
if (el.modalCloseBtn) {
  el.modalCloseBtn.addEventListener('click', closeRoundModal);
}
if (el.roundModal) {
  el.roundModal.addEventListener('click', (e) => {
    if (e.target === el.roundModal) closeRoundModal();
  });
}

el.diffBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    el.diffBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.difficulty = btn.dataset.diff;
    if (el.diffSpec) {
      el.diffSpec.textContent = DIFF_LABELS[state.difficulty] || 'ST-E / EASY';
    }
    updateHints();
    renderMapState();
  });
});

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  el.themeBtn.textContent = isDark ? '☀ DAY' : '☾ NIGHT';
  localStorage.setItem('borders-theme', isDark ? 'dark' : 'light');
  renderTallyMarks(state.guesses.filter((g) => !g.correct).length);
}

el.themeBtn.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
});

el.flagModal.addEventListener('click', () => {
  el.flagModal.classList.remove('open');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    el.flagModal.classList.remove('open');
    closeRoundModal();
  } else if (
    e.key === 'Enter' &&
    state.finished &&
    Date.now() - state.finishedAt > 250 &&
    !el.flagModal.classList.contains('open') &&
    document.activeElement !== el.modalNextBtn &&
    document.activeElement !== el.modalCloseBtn &&
    document.activeElement !== el.nextBtn
  ) {
    e.preventDefault();
    startNewRound();
  }
});

applyTheme(localStorage.getItem('borders-theme') || 'light');
init();
