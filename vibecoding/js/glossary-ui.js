/* ==========================================================================
   Vibe Coding Textbook — Glossary Modal & Inline Term Popover Controller
   ========================================================================== */

(function () {
  const TB = window.VibeTextbook = window.VibeTextbook || {};
  const escapeHtml = TB.utils.escapeHtml;
  const GLOSSARY = TB.GLOSSARY || [];

  // Build quick lookup & longest-first matcher list for safe inline highlighting
  const byId = {};
  const matchTokens = [];

  GLOSSARY.forEach(function (g) {
    byId[g.id] = g;
    const candidates = [g.term].concat(Array.isArray(g.aliases) ? g.aliases : []);
    candidates.forEach(function (c) {
      const clean = String(c || "").trim();
      // Skip overly short/ambiguous tokens so normal prose and page/char counts stay clean
      if (clean.length < 2) return;
      if (/^(AI|ID|OS|PR|IP|OK|200|400|401|404|500)$/i.test(clean)) return;
      matchTokens.push({ text: clean, id: g.id });
    });
  });

  // Deduplicate & sort longest-first
  const seenText = {};
  const uniqueTokens = [];
  matchTokens
    .sort(function (a, b) { return b.text.length - a.text.length; })
    .forEach(function (t) {
      const k = t.text.toLowerCase();
      if (seenText[k]) return;
      seenText[k] = true;
      uniqueTokens.push(t);
    });

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function buildTokenRegex(rawToken) {
    const escapedTok = escapeRegex(escapeHtml(rawToken));
    const startsAscii = /^[A-Za-z0-9]/.test(rawToken);
    const endsAscii = /[A-Za-z0-9]$/.test(rawToken);
    const prefix = startsAscii ? "(?<![A-Za-z0-9])" : "";
    const suffix = endsAscii ? "(?![A-Za-z0-9])" : "";
    return new RegExp(prefix + escapedTok + suffix);
  }

  // Safely escape plain text FIRST, then wrap matched terms via unique placeholders
  // so no HTML tag or attribute is ever corrupted.
  function formatWithTerms(plainText, usedIds) {
    const escaped = escapeHtml(plainText);
    if (!escaped || uniqueTokens.length === 0) return escaped;

    const tracked = usedIds || new Set();
    let out = escaped;
    const replacements = [];

    for (let i = 0; i < uniqueTokens.length; i++) {
      const tok = uniqueTokens[i];
      if (tracked.has(tok.id)) continue;
      const re = buildTokenRegex(tok.text);
      const m = re.exec(out);
      if (m) {
        tracked.add(tok.id);
        const placeholder = "@@GLOSS_" + replacements.length + "@@";
        const g = byId[tok.id];
        const btnHtml =
          '<button type="button" class="term-inline" data-term-id="' + escapeHtml(tok.id) + '" title="' +
          escapeHtml(g ? g.easy : "") + '">' + m[0] + "</button>";
        replacements.push({ ph: placeholder, html: btnHtml });
        out = out.slice(0, m.index) + placeholder + out.slice(m.index + m[0].length);
      }
    }

    for (let r = 0; r < replacements.length; r++) {
      out = out.replace(replacements[r].ph, replacements[r].html);
    }
    return out;
  }

  function initGlossaryUI(opts) {
    const onJumpWeek = opts && opts.onJumpWeek;
    const popover = document.getElementById("termPopover");
    const popTitle = document.getElementById("termPopTitle");
    const popEasy = document.getElementById("termPopEasy");
    const popAnalogy = document.getElementById("termPopAnalogy");
    const popEx = document.getElementById("termPopEx");
    const popClose = document.getElementById("termPopClose");
    const popJump = document.getElementById("termPopJump");

    const modal = document.getElementById("glossaryModal");
    const modalClose = document.getElementById("glossaryModalClose");
    const searchInput = document.getElementById("glossarySearch");
    const catsEl = document.getElementById("glossaryCats");
    const listEl = document.getElementById("glossaryList");
    const countEl = document.getElementById("glossaryCount");
    const openBtns = document.querySelectorAll("[data-open-glossary]");

    let activeCat = "전체";
    let popWeekId = null;

    const categories = ["전체"];
    GLOSSARY.forEach(function (g) {
      if (categories.indexOf(g.category) === -1) categories.push(g.category);
    });

    function showPopover(termId, anchorEl) {
      const g = byId[termId];
      if (!g || !popover) return;
      popWeekId = g.weekId || null;
      popTitle.textContent = g.term;
      popEasy.textContent = g.easy;
      popAnalogy.textContent = "💡 비유: " + g.analogy;
      popEx.textContent = "예시: " + g.example;
      if (popJump) {
        popJump.style.display = popWeekId ? "inline-flex" : "none";
        popJump.textContent = popWeekId ? popWeekId.toUpperCase() + " 주차로 이동 →" : "";
      }

      popover.classList.add("is-open");

      // Position near anchor while staying inside viewport
      const rect = anchorEl.getBoundingClientRect();
      const popW = Math.min(340, window.innerWidth - 24);
      const popH = popover.offsetHeight || 190;
      let left = rect.left;
      if (left + popW > window.innerWidth - 12) left = window.innerWidth - popW - 12;
      if (left < 12) left = 12;

      let top = rect.bottom + 8;
      if (top + popH > window.innerHeight - 12) {
        top = Math.max(12, rect.top - popH - 8);
      }
      popover.style.left = left + "px";
      popover.style.top = top + "px";
    }

    function hidePopover() {
      if (popover) popover.classList.remove("is-open");
    }

    function renderGlossaryModal() {
      if (!listEl || !catsEl) return;
      const q = ((searchInput && searchInput.value) || "").trim().toLowerCase();

      catsEl.innerHTML = categories.map(function (cat) {
        return '<button type="button" class="sim-tab-btn' + (cat === activeCat ? " is-active" : "") +
          '" data-gcat="' + escapeHtml(cat) + '">' + escapeHtml(cat) + "</button>";
      }).join("");

      const filtered = GLOSSARY.filter(function (g) {
        const catOk = activeCat === "전체" || g.category === activeCat;
        if (!catOk) return false;
        if (!q) return true;
        const hay = [g.term, (g.aliases || []).join(" "), g.category, g.easy, g.analogy, g.example]
          .join(" ").toLowerCase();
        return hay.indexOf(q) !== -1;
      });

      if (countEl) countEl.textContent = filtered.length + " / " + GLOSSARY.length + " 용어";

      if (filtered.length === 0) {
        listEl.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:32px;color:var(--ink-muted);">일치하는 용어가 없습니다. 다른 단어로 검색해 보세요.</div>';
        return;
      }

      listEl.innerHTML = filtered.map(function (g) {
        return '<article class="glossary-card">' +
          '<div class="glossary-card-head">' +
          '<span class="glossary-card-term">' + escapeHtml(g.term) + "</span>" +
          '<span class="glossary-card-cat">' + escapeHtml(g.category) + "</span>" +
          "</div>" +
          '<p class="glossary-card-easy">' + escapeHtml(g.easy) + "</p>" +
          '<p class="glossary-card-analogy">💡 ' + escapeHtml(g.analogy) + "</p>" +
          '<div class="glossary-card-foot">' +
          '<span>예: ' + escapeHtml(g.example) + "</span>" +
          (g.weekId ? '<button type="button" class="btn-mini" data-gjump="' + escapeHtml(g.weekId) + '">' + g.weekId.toUpperCase() + " →</button>" : "") +
          "</div></article>";
      }).join("");
    }

    function openModal() {
      if (!modal) return;
      hidePopover();
      renderGlossaryModal();
      modal.classList.add("is-open");
      document.body.classList.add("modal-open");
      if (searchInput) setTimeout(function () { searchInput.focus(); }, 60);
    }

    function closeModal() {
      if (!modal) return;
      modal.classList.remove("is-open");
      const focusModal = document.getElementById("focusModal");
      if (!focusModal || !focusModal.classList.contains("is-open")) {
        document.body.classList.remove("modal-open");
      }
    }

    openBtns.forEach(function (b) {
      b.addEventListener("click", openModal);
    });
    if (modalClose) modalClose.addEventListener("click", closeModal);
    if (modal) {
      modal.addEventListener("click", function (e) {
        if (e.target === modal) closeModal();
      });
    }
    if (searchInput) searchInput.addEventListener("input", renderGlossaryModal);
    if (catsEl) {
      catsEl.addEventListener("click", function (e) {
        const b = e.target.closest("[data-gcat]");
        if (!b) return;
        activeCat = b.getAttribute("data-gcat");
        renderGlossaryModal();
      });
    }
    if (listEl) {
      listEl.addEventListener("click", function (e) {
        const j = e.target.closest("[data-gjump]");
        if (!j) return;
        const wk = j.getAttribute("data-gjump");
        closeModal();
        if (onJumpWeek) onJumpWeek(wk);
      });
    }

    if (popClose) popClose.addEventListener("click", hidePopover);
    if (popJump) {
      popJump.addEventListener("click", function () {
        const wk = popWeekId;
        hidePopover();
        if (wk && onJumpWeek) onJumpWeek(wk);
      });
    }

    // Global click delegation for inline term buttons
    document.addEventListener("click", function (e) {
      const termBtn = e.target.closest(".term-inline[data-term-id]");
      if (termBtn) {
        e.stopPropagation();
        showPopover(termBtn.getAttribute("data-term-id"), termBtn);
        return;
      }
      if (popover && popover.classList.contains("is-open") && !popover.contains(e.target)) {
        hidePopover();
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        hidePopover();
        if (modal && modal.classList.contains("is-open")) {
          closeModal();
        }
      }
    });

    return {
      openModal: openModal,
      closeModal: closeModal,
      hidePopover: hidePopover
    };
  }

  TB.glossaryUI = {
    formatWithTerms: formatWithTerms,
    init: initGlossaryUI,
    byId: byId
  };
})();
