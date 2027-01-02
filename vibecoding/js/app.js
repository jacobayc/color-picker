/* ==========================================================================
   Vibe Coding Textbook — Main Application Controller
   Accordion, Focus Modal, Sidebar Tree, Filters, Reading Mode & Backups
   ========================================================================== */

(function () {
  const TB = window.VibeTextbook = window.VibeTextbook || {};
  const escapeHtml = TB.utils.escapeHtml;
  const copyText = TB.utils.copyText;
  const store = TB.store;
  const SYLLABUS = TB.SYLLABUS;
  const ALL_LESSONS = TB.ALL_LESSONS;
  const LESSON_BY_KEY = TB.LESSON_BY_KEY;
  const PHASES = TB.PHASES;

  // DOM References
  const desktopToc = document.getElementById("desktopToc");
  const mobileToc = document.getElementById("mobileToc");
  const weeksContainer = document.getElementById("weeksContainer");
  const roadmapGrid = document.getElementById("roadmapGrid");

  const searchInput = document.getElementById("searchInput");
  const searchClear = document.getElementById("searchClear");
  const phaseBtns = document.querySelectorAll(".phase-btn[data-phase]");
  const btnModeToggle = document.getElementById("btnModeToggle");
  const btnFontToggle = document.getElementById("btnFontToggle");
  const btnWrongFilter = document.getElementById("btnWrongFilter");
  const btnBookmarkFilter = document.getElementById("btnBookmarkFilter");
  const btnToggleAll = document.getElementById("btnToggleAll");

  const heroProgressLabel = document.getElementById("heroProgressLabel");
  const heroProgressFill = document.getElementById("heroProgressFill");
  const statusWeek = document.getElementById("statusWeek");
  const statusProgress = document.getElementById("statusProgress");
  const statusMode = document.getElementById("statusMode");

  const filterBanner = document.getElementById("filterBanner");
  const filterBannerText = document.getElementById("filterBannerText");
  const btnResetFilter = document.getElementById("btnResetFilter");

  const btnExport = document.getElementById("btnExport");
  const btnImport = document.getElementById("btnImport");
  const importFileInput = document.getElementById("importFileInput");
  const btnResetAll = document.getElementById("btnResetAll");

  const btnMobileToc = document.getElementById("btnMobileToc");
  const mobileDrawer = document.getElementById("mobileDrawer");
  const drawerBackdrop = document.getElementById("drawerBackdrop");
  const btnCloseDrawer = document.getElementById("btnCloseDrawer");

  const focusModal = document.getElementById("focusModal");
  const focusModalCode = document.getElementById("focusModalCode");
  const focusModalTitle = document.getElementById("focusModalTitle");
  const focusModalBm = document.getElementById("focusModalBm");
  const focusModalComplete = document.getElementById("focusModalComplete");
  const focusModalClose = document.getElementById("focusModalClose");
  const focusModalBody = document.getElementById("focusModalBody");
  const focusModalInner = document.getElementById("focusModalInner");
  const focusModalPrev = document.getElementById("focusModalPrev");
  const focusModalNext = document.getElementById("focusModalNext");
  const focusModalPos = document.getElementById("focusModalPos");

  let currentPhase = "all";
  let currentQuery = "";
  let filterMode = "none"; // "none" | "wrong" | "bookmark"
  let allExpanded = false;
  let activeModalKey = null;

  // === Preferences (Font size & Full/Summary mode) ===
  function applyPrefs() {
    const isLarge = store.prefs.fontSize === "large";
    const isSummary = store.prefs.readingMode === "summary";
    document.documentElement.setAttribute("data-font-size", isLarge ? "large" : "normal");
    document.documentElement.setAttribute("data-reading-mode", isSummary ? "summary" : "full");

    if (btnFontToggle) {
      btnFontToggle.textContent = isLarge ? "가+ 크게" : "가 보통";
      btnFontToggle.classList.toggle("is-active", isLarge);
    }
    if (btnModeToggle) {
      btnModeToggle.textContent = isSummary ? "핵심 요약" : "전체 교재";
      btnModeToggle.classList.toggle("is-active", isSummary);
    }
    if (statusMode) {
      statusMode.textContent = (isSummary ? "핵심 요약 모드" : "전체 교재 모드") + " · " + (isLarge ? "큰 글씨" : "기본 글씨");
    }
  }
  applyPrefs();

  if (btnFontToggle) {
    btnFontToggle.addEventListener("click", function () {
      store.prefs.fontSize = store.prefs.fontSize === "large" ? "normal" : "large";
      store.savePrefs();
      applyPrefs();
    });
  }
  if (btnModeToggle) {
    btnModeToggle.addEventListener("click", function () {
      store.prefs.readingMode = store.prefs.readingMode === "summary" ? "full" : "summary";
      store.savePrefs();
      applyPrefs();
    });
  }

  // === Hero Roadmap Cards ===
  if (roadmapGrid) {
    roadmapGrid.innerHTML = PHASES.map(function (p) {
      return '<button type="button" class="roadmap-card" data-jump-phase="' + p.id + '">' +
        '<div class="roadmap-step">' + escapeHtml(p.range) + "</div>" +
        '<div class="roadmap-title">' + escapeHtml(p.label) + "</div>" +
        '<div class="roadmap-sub">' + escapeHtml(p.desc) + "</div>" +
        "</button>";
    }).join("");
    roadmapGrid.addEventListener("click", function (e) {
      const card = e.target.closest("[data-jump-phase]");
      if (!card) return;
      const pId = card.getAttribute("data-jump-phase");
      applyFilters(pId, "", "none");
      const firstWeek = weeksContainer.querySelector('.week-block[data-phase="' + pId + '"]');
      if (firstWeek) firstWeek.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  // === Build Sidebar TOC (16 Weeks + Lesson Tree) ===
  function buildTocInto(targetEl) {
    if (!targetEl) return;
    let html = "";
    PHASES.forEach(function (p) {
      const weeks = SYLLABUS.filter(function (w) { return w.phase === p.id; });
      html += '<div class="sidebar-phase-label">' + escapeHtml(p.label) + " (" + escapeHtml(p.range) + ")</div>";
      html += '<ul class="toc-week-list">';
      weeks.forEach(function (w) {
        const shortName = w.title.replace(/^\d+주차:\s*/, "");
        html += '<li class="toc-week-item' + (w.id === "w01" ? " is-active" : "") + '" data-toc-item="' + w.id + '">' +
          '<button type="button" class="toc-week-btn' + (w.id === "w01" ? " is-active" : "") + '" data-target-week="' + w.id + '" data-label="W' + w.num + " · " + escapeHtml(shortName) + '">' +
          '<span class="toc-week-title"><span class="toc-week-num">W' + w.num + '</span><span class="toc-week-name">' + escapeHtml(shortName) + "</span></span>" +
          '<span class="toc-week-prog" data-toc-prog="' + w.id + '">0/' + w.lessons.length + "</span></button>" +
          '<ul class="toc-sub-list">';
        w.lessons.forEach(function (l) {
          html += '<li><button type="button" class="toc-sub-btn' + (store.doneSet.has(l._key) ? " is-done" : "") + '" data-target-lesson="' + l._key + '">' +
            '<span class="toc-sub-code">' + escapeHtml(l.code) + '</span><span class="toc-sub-text">' + escapeHtml(l.title) + "</span></button></li>";
        });
        html += "</ul></li>";
      });
      html += "</ul>";
    });
    targetEl.innerHTML = html;
  }
  buildTocInto(desktopToc);
  buildTocInto(mobileToc);

  // === Build Lightweight Skeleton Cards ===
  const frag = document.createDocumentFragment();
  SYLLABUS.forEach(function (w) {
    const sec = document.createElement("section");
    sec.id = w.id;
    sec.className = "week-block";
    sec.setAttribute("data-phase", w.phase);

    let html = '<div class="week-head"><div>' +
      '<div class="week-meta"><span class="week-badge' + (w.isExam ? " is-exam" : "") + '">' + escapeHtml(w.tag) + "</span>" +
      '<span class="week-badge">' + w.lessons.length + "차시</span></div>" +
      '<h2 class="week-title">' + escapeHtml(w.title) + "</h2>" +
      '<p class="week-summary">' + escapeHtml(w.summary) + "</p></div>" +
      '<div class="week-actions"><span class="week-stat" data-week-stat="' + w.id + '">0/' + w.lessons.length + " 완료</span>" +
      '<button type="button" class="btn-mini" data-week-toggle="' + w.id + '">주차 펼치기</button></div></div>' +
      '<div class="lesson-list">';

    w.lessons.forEach(function (l) {
      const isDone = store.doneSet.has(l._key);
      const isBm = store.bookmarkSet.has(l._key);
      const hasMemo = !!(store.notesMap[l._key] && store.notesMap[l._key].trim());
      const panelId = "panel-" + l._key;

      html += '<article class="lesson-card' +
        (isDone ? " is-completed" : "") +
        (isBm ? " is-bookmarked" : "") +
        (hasMemo ? " has-memo" : "") +
        '" id="card-' + l._key + '" data-lesson-key="' + l._key + '" data-week-id="' + w.id + '">' +
        '<div class="lesson-header-row">' +
        '<button type="button" class="lesson-trigger" aria-expanded="false" aria-controls="' + panelId + '">' +
        '<span class="lesson-code">' + escapeHtml(l.code) + "</span>" +
        '<span class="lesson-head-main">' +
        '<span class="lesson-title-row">' +
        '<span class="lesson-title">' + escapeHtml(l.title) + "</span>" +
        (l.level ? '<span class="badge badge-level-' + escapeHtml(l.level) + '">' + escapeHtml(l.level) + "</span>" : "") +
        '<span class="badge">' + escapeHtml(l.type) + "</span>" +
        (l.readTime ? '<span class="badge badge-time">⏱ ' + escapeHtml(l.readTime) + "</span>" : "") +
        (l.simId ? '<span class="badge badge-sim">⚡ 실험실</span>' : "") +
        '<span class="badge badge-bm">★ 북마크</span>' +
        '<span class="badge badge-done">✓ 완료</span>' +
        '<span class="badge badge-memo">✎ 메모</span>' +
        "</span>" +
        '<span class="lesson-subtitle">' + escapeHtml(l.subtitle || "") + "</span>" +
        "</span></button>" +
        '<div class="lesson-row-ctrls">' +
        '<button type="button" class="icon-ctrl' + (isBm ? " is-bm-on" : "") + '" data-bm-key="' + l._key + '" title="북마크 저장" aria-label="북마크">' + (isBm ? "★" : "☆") + "</button>" +
        '<button type="button" class="icon-ctrl" data-open-modal="' + l._key + '" title="전체 화면 집중 모달로 크게 보기">⤢ <span class="btn-text-hide-sm">크게</span></button>' +
        '<button type="button" class="icon-ctrl" data-toggle-card="' + l._key + '" aria-label="차시 펼치기/접기">+</button>' +
        "</div></div>" +
        '<div class="lesson-panel" id="' + panelId + '" role="region" data-rendered="0"></div>' +
        "</article>";
    });

    html += "</div>";
    sec.innerHTML = html;
    frag.appendChild(sec);
  });
  weeksContainer.appendChild(frag);

  // Lazy Render Helper
  function ensurePanelRendered(card) {
    if (!card) return;
    const panel = card.querySelector(".lesson-panel");
    if (!panel || panel.getAttribute("data-rendered") === "1") return;
    const key = card.getAttribute("data-lesson-key");
    const l = LESSON_BY_KEY[key];
    if (!l) return;
    panel.innerHTML = TB.renderer.buildPanelHtml(l, { inModal: false });
    panel.setAttribute("data-rendered", "1");
    TB.simulators.hydrate(panel);
  }

  function setCardOpen(card, open) {
    if (!card) return;
    if (open) ensurePanelRendered(card);
    card.classList.toggle("is-open", open);
    const trig = card.querySelector(".lesson-trigger");
    const icon = card.querySelector("[data-toggle-card]");
    if (trig) trig.setAttribute("aria-expanded", open ? "true" : "false");
    if (icon) {
      icon.textContent = open ? "−" : "+";
      icon.classList.toggle("is-open-icon", open);
    }
  }

  // Open 1-1 by default
  const firstCard = document.getElementById("card-w01-0");
  if (firstCard) setCardOpen(firstCard, true);

  // === Sync UI State ===
  function syncLessonStatusUI(key) {
    const isDone = store.doneSet.has(key);
    const isBm = store.bookmarkSet.has(key);
    const card = document.getElementById("card-" + key);
    if (card) {
      card.classList.toggle("is-completed", isDone);
      card.classList.toggle("is-bookmarked", isBm);
      const doneBtn = card.querySelector('[data-complete-key="' + key + '"]');
      if (doneBtn) {
        doneBtn.classList.toggle("is-done", isDone);
        doneBtn.textContent = isDone ? "✓ 학습 완료됨" : "○ 학습 완료 표시";
      }
      const bmBtn = card.querySelector('[data-bm-key="' + key + '"]');
      if (bmBtn) {
        bmBtn.classList.toggle("is-bm-on", isBm);
        bmBtn.textContent = isBm ? "★" : "☆";
      }
    }
    document.querySelectorAll('[data-target-lesson="' + key + '"]').forEach(function (el) {
      el.classList.toggle("is-done", isDone);
    });
    if (activeModalKey === key) {
      focusModalComplete.classList.toggle("is-done", isDone);
      focusModalComplete.textContent = isDone ? "✓ 완료됨" : "○ 완료";
      focusModalBm.classList.toggle("is-bm-on", isBm);
      focusModalBm.textContent = isBm ? "★ 북마크" : "☆ 북마크";
    }
  }

  function updateProgressUI() {
    const total = ALL_LESSONS.length;
    const done = store.doneSet.size;
    const pct = total ? Math.round((done / total) * 100) : 0;

    if (heroProgressLabel) heroProgressLabel.textContent = "진도율 " + done + " / " + total + " (" + pct + "%)";
    if (heroProgressFill) heroProgressFill.style.width = pct + "%";
    if (statusProgress) statusProgress.textContent = done + "/" + total + " 완료 (" + pct + "%)";
    if (btnWrongFilter) {
      btnWrongFilter.textContent = "오답 (" + store.wrongSet.size + ")";
      btnWrongFilter.classList.toggle("is-danger-active", filterMode === "wrong");
    }
    if (btnBookmarkFilter) {
      btnBookmarkFilter.textContent = "★ (" + store.bookmarkSet.size + ")";
      btnBookmarkFilter.classList.toggle("is-bookmark-active", filterMode === "bookmark");
    }

    SYLLABUS.forEach(function (w) {
      let wDone = 0;
      w.lessons.forEach(function (l) { if (store.doneSet.has(l._key)) wDone++; });
      const allDone = wDone === w.lessons.length;

      const statEl = document.querySelector('[data-week-stat="' + w.id + '"]');
      if (statEl) {
        statEl.textContent = wDone + "/" + w.lessons.length + " 완료";
        statEl.classList.toggle("is-done", allDone);
      }
      document.querySelectorAll('[data-toc-prog="' + w.id + '"]').forEach(function (el) {
        el.textContent = allDone ? "✓" : wDone + "/" + w.lessons.length;
        el.classList.toggle("is-done", allDone);
      });
    });
  }
  updateProgressUI();

  // === Focus Modal ===
  function openFocusModal(key) {
    const l = LESSON_BY_KEY[key];
    if (!l) return;
    activeModalKey = key;
    focusModalCode.textContent = l.code;
    focusModalTitle.textContent = l.title;
    focusModalInner.innerHTML = TB.renderer.buildPanelHtml(l, { inModal: true });
    TB.simulators.hydrate(focusModalInner);

    syncLessonStatusUI(key);
    focusModalPos.textContent = (l._globalIdx + 1) + " / " + ALL_LESSONS.length + " · " + l._weekTitle;
    focusModalPrev.disabled = l._globalIdx === 0;
    focusModalNext.disabled = l._globalIdx === ALL_LESSONS.length - 1;
    focusModalPrev.style.opacity = focusModalPrev.disabled ? "0.4" : "1";
    focusModalNext.style.opacity = focusModalNext.disabled ? "0.4" : "1";

    focusModal.classList.add("is-open");
    document.body.classList.add("modal-open");
    focusModalBody.scrollTop = 0;
  }

  function closeFocusModal() {
    focusModal.classList.remove("is-open");
    const glossaryModal = document.getElementById("glossaryModal");
    if (!glossaryModal || !glossaryModal.classList.contains("is-open")) {
      document.body.classList.remove("modal-open");
    }
    activeModalKey = null;
    if (TB.glossaryUI && TB.glossaryUI.hidePopover) {
      // popover closes cleanly via its own handler
    }
  }

  focusModalClose.addEventListener("click", closeFocusModal);
  focusModalComplete.addEventListener("click", function () {
    if (!activeModalKey) return;
    if (store.doneSet.has(activeModalKey)) store.doneSet.delete(activeModalKey);
    else store.doneSet.add(activeModalKey);
    store.saveDone();
    syncLessonStatusUI(activeModalKey);
    updateProgressUI();
  });
  focusModalBm.addEventListener("click", function () {
    if (!activeModalKey) return;
    if (store.bookmarkSet.has(activeModalKey)) store.bookmarkSet.delete(activeModalKey);
    else store.bookmarkSet.add(activeModalKey);
    store.saveBookmarks();
    syncLessonStatusUI(activeModalKey);
    updateProgressUI();
  });
  focusModalPrev.addEventListener("click", function () {
    if (!activeModalKey) return;
    const idx = LESSON_BY_KEY[activeModalKey]._globalIdx;
    if (idx > 0) openFocusModal(ALL_LESSONS[idx - 1]._key);
  });
  focusModalNext.addEventListener("click", function () {
    if (!activeModalKey) return;
    const idx = LESSON_BY_KEY[activeModalKey]._globalIdx;
    if (idx < ALL_LESSONS.length - 1) openFocusModal(ALL_LESSONS[idx + 1]._key);
  });

  document.addEventListener("keydown", function (e) {
    const glossaryModal = document.getElementById("glossaryModal");
    if (glossaryModal && glossaryModal.classList.contains("is-open")) return;
    if (!activeModalKey) return;
    const tag = (e.target && e.target.tagName) || "";
    if (e.key === "Escape") { closeFocusModal(); return; }
    if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return;
    const idx = LESSON_BY_KEY[activeModalKey]._globalIdx;
    if (e.key === "ArrowLeft" && idx > 0) openFocusModal(ALL_LESSONS[idx - 1]._key);
    if (e.key === "ArrowRight" && idx < ALL_LESSONS.length - 1) openFocusModal(ALL_LESSONS[idx + 1]._key);
  });

  // === Shared Panel Interactions (Inline & Modal) ===
  function handlePanelClick(e) {
    const jumpChip = e.target.closest("[data-jump-sec]");
    if (jumpChip) {
      const target = document.getElementById(jumpChip.getAttribute("data-jump-sec"));
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      return true;
    }

    const copyBtn = e.target.closest("[data-copy-key]");
    if (copyBtn) {
      const key = copyBtn.getAttribute("data-copy-key");
      if (TB.EXAMPLE_MAP[key]) copyText(TB.EXAMPLE_MAP[key], copyBtn);
      return true;
    }

    const optBtn = e.target.closest(".quiz-opt");
    if (optBtn) {
      const quizItem = optBtn.closest(".quiz-item");
      const qKey = quizItem.getAttribute("data-quiz-key");
      const answer = Number(quizItem.getAttribute("data-quiz-answer"));
      const chosen = Number(optBtn.getAttribute("data-opt-idx"));
      const opts = quizItem.querySelectorAll(".quiz-opt");
      const explainBox = quizItem.querySelector(".quiz-explain");

      opts.forEach(function (o) {
        o.classList.remove("is-correct", "is-wrong");
        if (Number(o.getAttribute("data-opt-idx")) === answer) o.classList.add("is-correct");
      });

      const ok = chosen === answer;
      if (!ok) {
        optBtn.classList.add("is-wrong");
        if (qKey) store.wrongSet.add(qKey);
        quizItem.classList.add("is-wrong-logged");
      } else {
        if (qKey) store.wrongSet.delete(qKey);
        quizItem.classList.remove("is-wrong-logged");
        const tag = quizItem.querySelector(".quiz-wrong-tag");
        if (tag) tag.remove();
      }
      store.saveWrong();
      updateProgressUI();

      if (explainBox) {
        explainBox.className = "quiz-explain is-visible " + (ok ? "is-ok" : "is-ng");
        explainBox.innerHTML = "<strong>" + (ok ? "✓ 정답입니다! " : "✕ 오답 노트에 저장됨 (정답: " + (answer + 1) + "번) ") + "</strong>" +
          escapeHtml(explainBox.getAttribute("data-explain"));
      }
      return true;
    }

    const modelBtn = e.target.closest(".model-answer-btn");
    if (modelBtn) {
      const body = modelBtn.nextElementSibling;
      if (body) {
        const open = body.classList.toggle("is-visible");
        modelBtn.textContent = open ? "모범 정리 숨기기" : "모범 정리 보기";
      }
      return true;
    }
    return false;
  }

  function handleCheckChange(e) {
    const chk = e.target.closest("input[data-check-key]");
    if (!chk) return;
    const key = chk.getAttribute("data-check-key");
    if (chk.checked) store.checkSet.add(key);
    else store.checkSet.delete(key);
    store.saveChecks();
    const label = chk.closest(".lab-step");
    if (label) label.classList.toggle("is-checked", chk.checked);
    // Sync duplicate checkbox if same lesson is open both inline and in modal
    document.querySelectorAll('input[data-check-key="' + key + '"]').forEach(function (other) {
      other.checked = chk.checked;
      const ol = other.closest(".lab-step");
      if (ol) ol.classList.toggle("is-checked", chk.checked);
    });
  }

  function handleMemoInput(e) {
    const ta = e.target.closest("[data-memo-key]");
    if (!ta) return;
    const key = ta.getAttribute("data-memo-key");
    const val = ta.value;
    if (val.trim()) store.notesMap[key] = val;
    else delete store.notesMap[key];
    store.saveNotes();
    const card = document.getElementById("card-" + key);
    if (card) card.classList.toggle("has-memo", !!val.trim());
    document.querySelectorAll('[data-memo-status="' + key + '"]').forEach(function (st) {
      st.textContent = val.trim() ? "✓ 자동 저장됨" : "메모 비어 있음";
    });
  }

  focusModalInner.addEventListener("click", handlePanelClick);
  focusModalInner.addEventListener("change", handleCheckChange);
  focusModalInner.addEventListener("input", handleMemoInput);

  weeksContainer.addEventListener("change", handleCheckChange);
  weeksContainer.addEventListener("input", handleMemoInput);
  weeksContainer.addEventListener("click", function (e) {
    const modalBtn = e.target.closest("[data-open-modal]");
    if (modalBtn) { openFocusModal(modalBtn.getAttribute("data-open-modal")); return; }

    const bmBtn = e.target.closest("[data-bm-key]");
    if (bmBtn) {
      const k = bmBtn.getAttribute("data-bm-key");
      if (store.bookmarkSet.has(k)) store.bookmarkSet.delete(k);
      else store.bookmarkSet.add(k);
      store.saveBookmarks();
      syncLessonStatusUI(k);
      updateProgressUI();
      if (filterMode === "bookmark") applyFilters(currentPhase, searchInput.value, filterMode);
      return;
    }

    const trigger = e.target.closest(".lesson-trigger");
    if (trigger) {
      const card = trigger.closest(".lesson-card");
      setCardOpen(card, !card.classList.contains("is-open"));
      return;
    }

    const toggleIcon = e.target.closest("[data-toggle-card]");
    if (toggleIcon) {
      const card = document.getElementById("card-" + toggleIcon.getAttribute("data-toggle-card"));
      if (card) setCardOpen(card, !card.classList.contains("is-open"));
      return;
    }

    const weekToggle = e.target.closest("[data-week-toggle]");
    if (weekToggle) {
      const sec = document.getElementById(weekToggle.getAttribute("data-week-toggle"));
      if (!sec) return;
      const cards = Array.from(sec.querySelectorAll(".lesson-card:not(.is-hidden)"));
      const shouldOpen = cards.some(function (c) { return !c.classList.contains("is-open"); });
      cards.forEach(function (c) { setCardOpen(c, shouldOpen); });
      weekToggle.textContent = shouldOpen ? "주차 접기" : "주차 펼치기";
      return;
    }

    const completeBtn = e.target.closest("[data-complete-key]");
    if (completeBtn) {
      const k = completeBtn.getAttribute("data-complete-key");
      if (store.doneSet.has(k)) store.doneSet.delete(k);
      else store.doneSet.add(k);
      store.saveDone();
      syncLessonStatusUI(k);
      updateProgressUI();
      return;
    }

    const nextBtn = e.target.closest("[data-next-key]");
    if (nextBtn) {
      const nk = nextBtn.getAttribute("data-next-key");
      const nc = document.getElementById("card-" + nk);
      if (nc) {
        if (nc.classList.contains("is-hidden")) applyFilters("all", "", "none");
        setCardOpen(nc, true);
        nc.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }

    handlePanelClick(e);
  });

  // === Filters & Search ===
  function lessonHasWrong(l) {
    if (!l.quiz || !l.quiz.length) return false;
    for (let i = 0; i < l.quiz.length; i++) {
      if (store.wrongSet.has(l._key + "-q" + i)) return true;
    }
    return false;
  }

  function applyFilters(phase, query, mode) {
    currentPhase = phase;
    currentQuery = (query || "").trim().toLowerCase();
    filterMode = mode || "none";

    if (searchInput && searchInput.value.trim().toLowerCase() !== currentQuery) searchInput.value = query || "";
    if (searchClear) searchClear.classList.toggle("is-visible", currentQuery.length > 0);

    phaseBtns.forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-phase") === currentPhase);
    });
    if (btnWrongFilter) btnWrongFilter.classList.toggle("is-danger-active", filterMode === "wrong");
    if (btnBookmarkFilter) btnBookmarkFilter.classList.toggle("is-bookmark-active", filterMode === "bookmark");

    let matched = 0;
    SYLLABUS.forEach(function (w) {
      const blk = document.getElementById(w.id);
      if (!blk) return;
      const phaseOk = currentPhase === "all" || w.phase === currentPhase;
      let weekMatch = 0;
      w.lessons.forEach(function (l) {
        const card = document.getElementById("card-" + l._key);
        if (!card) return;
        const queryOk = !currentQuery || l._searchText.indexOf(currentQuery) !== -1;
        const modeOk =
          filterMode === "none" ||
          (filterMode === "wrong" && lessonHasWrong(l)) ||
          (filterMode === "bookmark" && store.bookmarkSet.has(l._key));
        const visible = phaseOk && queryOk && modeOk;
        card.classList.toggle("is-hidden", !visible);
        if (visible) {
          weekMatch++;
          matched++;
          if (currentQuery || filterMode !== "none") setCardOpen(card, true);
        }
      });
      blk.classList.toggle("is-hidden", weekMatch === 0);
    });

    if (filterBanner && filterBannerText) {
      if (currentQuery || filterMode !== "none") {
        filterBanner.classList.add("is-visible");
        if (filterMode === "wrong") {
          filterBannerText.textContent = "오답 복습 모드: 틀린 문제가 있는 " + matched + "개 차시 표시 중" + (matched === 0 ? " (현재 오답 없음!)" : "");
        } else if (filterMode === "bookmark") {
          filterBannerText.textContent = "북마크 보기: 저장한 " + matched + "개 차시 표시 중" + (matched === 0 ? " (아직 ☆를 누른 차시가 없어요)" : "");
        } else {
          filterBannerText.textContent = '"' + query.trim() + '" 검색 결과: ' + matched + "개 차시";
        }
      } else {
        filterBanner.classList.remove("is-visible");
      }
    }
  }

  phaseBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyFilters(btn.getAttribute("data-phase"), searchInput.value, filterMode);
    });
  });
  if (searchInput) {
    searchInput.addEventListener("input", function () {
      applyFilters(currentPhase, searchInput.value, filterMode);
    });
  }
  if (searchClear) {
    searchClear.addEventListener("click", function () {
      applyFilters(currentPhase, "", filterMode);
      searchInput.focus();
    });
  }
  if (btnResetFilter) btnResetFilter.addEventListener("click", function () { applyFilters("all", "", "none"); });
  if (btnWrongFilter) {
    btnWrongFilter.addEventListener("click", function () {
      applyFilters("all", "", filterMode === "wrong" ? "none" : "wrong");
    });
  }
  if (btnBookmarkFilter) {
    btnBookmarkFilter.addEventListener("click", function () {
      applyFilters("all", "", filterMode === "bookmark" ? "none" : "bookmark");
    });
  }
  if (btnToggleAll) {
    btnToggleAll.addEventListener("click", function () {
      allExpanded = !allExpanded;
      document.querySelectorAll(".lesson-card:not(.is-hidden)").forEach(function (c) { setCardOpen(c, allExpanded); });
      btnToggleAll.textContent = allExpanded ? "모두 접기" : "모두 펼치기";
    });
  }

  // === Backup / Restore / Reset ===
  function refreshAllOpenPanels() {
    ALL_LESSONS.forEach(function (l) {
      syncLessonStatusUI(l._key);
      const card = document.getElementById("card-" + l._key);
      if (!card) return;
      card.classList.toggle("has-memo", !!(store.notesMap[l._key] && store.notesMap[l._key].trim()));
      const panel = card.querySelector(".lesson-panel");
      if (panel && panel.getAttribute("data-rendered") === "1") {
        panel.setAttribute("data-rendered", "0");
        if (card.classList.contains("is-open")) ensurePanelRendered(card);
      }
    });
    updateProgressUI();
  }

  if (btnExport) {
    btnExport.addEventListener("click", function () {
      const blob = new Blob([JSON.stringify(store.exportPayload(), null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "vibecoding-textbook-backup.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
  }
  if (btnImport && importFileInput) {
    btnImport.addEventListener("click", function () { importFileInput.click(); });
    importFileInput.addEventListener("change", function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        try {
          store.importPayload(JSON.parse(reader.result));
          applyPrefs();
          refreshAllOpenPanels();
        } catch (err) {
          alert("올바른 교재 백업 JSON 파일이 아닙니다. 기존 기록은 그대로 유지됩니다.");
        }
      };
      reader.readAsText(file);
      importFileInput.value = "";
    });
  }
  if (btnResetAll) {
    btnResetAll.addEventListener("click", function () {
      if (!confirm("완료 체크, 오답 기록, 실습 체크, 북마크, 개인 메모를 모두 초기화할까요?")) return;
      store.resetAll();
      refreshAllOpenPanels();
      applyFilters("all", "", "none");
    });
  }

  // === Mobile Drawer & Sidebar Navigation ===
  function openDrawer() {
    if (mobileDrawer) mobileDrawer.classList.add("is-open");
    if (drawerBackdrop) drawerBackdrop.classList.add("is-open");
    if (btnMobileToc) btnMobileToc.setAttribute("aria-expanded", "true");
  }
  function closeDrawer() {
    if (mobileDrawer) mobileDrawer.classList.remove("is-open");
    if (drawerBackdrop) drawerBackdrop.classList.remove("is-open");
    if (btnMobileToc) btnMobileToc.setAttribute("aria-expanded", "false");
  }
  if (btnMobileToc) btnMobileToc.addEventListener("click", openDrawer);
  if (btnCloseDrawer) btnCloseDrawer.addEventListener("click", closeDrawer);
  if (drawerBackdrop) drawerBackdrop.addEventListener("click", closeDrawer);

  function jumpToWeek(weekId) {
    const el = document.getElementById(weekId);
    if (!el) return;
    if (el.classList.contains("is-hidden")) applyFilters("all", "", "none");
    const first = el.querySelector(".lesson-card:not(.is-hidden)");
    if (first) setCardOpen(first, true);
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    closeDrawer();
  }

  function handleTocClick(e) {
    const lessonBtn = e.target.closest("[data-target-lesson]");
    if (lessonBtn) {
      const k = lessonBtn.getAttribute("data-target-lesson");
      const card = document.getElementById("card-" + k);
      if (card) {
        if (card.classList.contains("is-hidden")) applyFilters("all", "", "none");
        setCardOpen(card, true);
        card.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      closeDrawer();
      return;
    }
    const weekBtn = e.target.closest("[data-target-week]");
    if (weekBtn) {
      jumpToWeek(weekBtn.getAttribute("data-target-week"));
    }
  }
  if (desktopToc) desktopToc.addEventListener("click", handleTocClick);
  if (mobileToc) mobileToc.addEventListener("click", handleTocClick);

  // Initialize Glossary Modal & Inline Term Popover
  TB.glossaryUI.init({ onJumpWeek: jumpToWeek });

  // Active Week Sync on Scroll
  if ("IntersectionObserver" in window) {
    const weekBlocks = document.querySelectorAll(".week-block");
    const obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        const id = entry.target.id;
        document.querySelectorAll("[data-toc-item]").forEach(function (li) {
          li.classList.toggle("is-active", li.getAttribute("data-toc-item") === id);
        });
        document.querySelectorAll(".toc-week-btn").forEach(function (btn) {
          const active = btn.getAttribute("data-target-week") === id;
          btn.classList.toggle("is-active", active);
          if (active && statusWeek) statusWeek.textContent = btn.getAttribute("data-label") || id;
        });
      });
    }, { rootMargin: "-15% 0px -68% 0px" });
    weekBlocks.forEach(function (blk) { obs.observe(blk); });
  }
})();
