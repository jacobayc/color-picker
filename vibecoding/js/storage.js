/* ==========================================================================
   Vibe Coding Textbook — Safe Storage, State & Utility Helpers
   Includes try-catch fallback for private browsing & blocked storage
   ========================================================================== */

(function () {
  const TB = window.VibeTextbook = window.VibeTextbook || {};

  const KEYS = {
    DONE: "vibe_tb_done_v1",
    WRONG: "vibe_tb_wrong_v1",
    NOTES: "vibe_tb_notes_v1",
    CHECKS: "vibe_tb_checks_v1",
    BOOKMARKS: "vibe_tb_bookmarks_v1",
    PREFS: "vibe_tb_prefs_v1"
  };

  function readJson(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, val) {
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      // Fallback: keep state in memory without crashing
    }
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function copyText(text, btn) {
    const orig = btn ? btn.textContent : "";
    const onDone = function () {
      if (!btn) return;
      btn.textContent = "✓ 복사됨";
      setTimeout(function () {
        btn.textContent = orig || "복사";
      }, 1400);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onDone).catch(function () {
        fallbackCopy(text, onDone);
      });
    } else {
      fallbackCopy(text, onDone);
    }
  }

  function fallbackCopy(text, cb) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      if (cb) cb();
    } catch (e) {}
  }

  const rawDone = readJson(KEYS.DONE, []);
  const rawWrong = readJson(KEYS.WRONG, []);
  const rawChecks = readJson(KEYS.CHECKS, []);
  const rawBookmarks = readJson(KEYS.BOOKMARKS, []);
  const rawNotes = readJson(KEYS.NOTES, {});
  const rawPrefs = readJson(KEYS.PREFS, {});

  const store = {
    doneSet: new Set(Array.isArray(rawDone) ? rawDone : []),
    wrongSet: new Set(Array.isArray(rawWrong) ? rawWrong : []),
    checkSet: new Set(Array.isArray(rawChecks) ? rawChecks : []),
    bookmarkSet: new Set(Array.isArray(rawBookmarks) ? rawBookmarks : []),
    notesMap: rawNotes && typeof rawNotes === "object" ? Object.assign({}, rawNotes) : {},
    prefs: Object.assign(
      { fontSize: "normal", readingMode: "full", viewMode: "single", activeKey: "w01-0" },
      rawPrefs && typeof rawPrefs === "object" ? rawPrefs : {}
    ),

    saveDone: function () { writeJson(KEYS.DONE, Array.from(store.doneSet)); },
    saveWrong: function () { writeJson(KEYS.WRONG, Array.from(store.wrongSet)); },
    saveChecks: function () { writeJson(KEYS.CHECKS, Array.from(store.checkSet)); },
    saveBookmarks: function () { writeJson(KEYS.BOOKMARKS, Array.from(store.bookmarkSet)); },
    saveNotes: function () { writeJson(KEYS.NOTES, store.notesMap); },
    savePrefs: function () { writeJson(KEYS.PREFS, store.prefs); },

    exportPayload: function () {
      return {
        app: "vibecoding-textbook",
        version: 1,
        exportedAt: new Date().toISOString(),
        done: Array.from(store.doneSet),
        wrong: Array.from(store.wrongSet),
        checks: Array.from(store.checkSet),
        bookmarks: Array.from(store.bookmarkSet),
        notes: store.notesMap,
        prefs: store.prefs
      };
    },

    importPayload: function (data) {
      if (!data || typeof data !== "object") throw new Error("INVALID_JSON");
      store.doneSet.clear();
      (Array.isArray(data.done) ? data.done : []).forEach(function (k) { store.doneSet.add(k); });
      store.wrongSet.clear();
      (Array.isArray(data.wrong) ? data.wrong : []).forEach(function (k) { store.wrongSet.add(k); });
      store.checkSet.clear();
      (Array.isArray(data.checks) ? data.checks : []).forEach(function (k) { store.checkSet.add(k); });
      store.bookmarkSet.clear();
      (Array.isArray(data.bookmarks) ? data.bookmarks : []).forEach(function (k) { store.bookmarkSet.add(k); });

      Object.keys(store.notesMap).forEach(function (k) { delete store.notesMap[k]; });
      if (data.notes && typeof data.notes === "object") {
        Object.assign(store.notesMap, data.notes);
      }
      if (data.prefs && typeof data.prefs === "object") {
        store.prefs.fontSize = data.prefs.fontSize === "large" ? "large" : "normal";
        store.prefs.readingMode = data.prefs.readingMode === "summary" ? "summary" : "full";
        store.prefs.viewMode = data.prefs.viewMode === "list" ? "list" : "single";
        if (typeof data.prefs.activeKey === "string" && data.prefs.activeKey) {
          store.prefs.activeKey = data.prefs.activeKey;
        }
      }

      store.saveDone();
      store.saveWrong();
      store.saveChecks();
      store.saveBookmarks();
      store.saveNotes();
      store.savePrefs();
    },

    resetAll: function () {
      store.doneSet.clear();
      store.wrongSet.clear();
      store.checkSet.clear();
      store.bookmarkSet.clear();
      Object.keys(store.notesMap).forEach(function (k) { delete store.notesMap[k]; });
      store.saveDone();
      store.saveWrong();
      store.saveChecks();
      store.saveBookmarks();
      store.saveNotes();
    }
  };

  TB.utils = {
    escapeHtml: escapeHtml,
    copyText: copyText
  };
  TB.store = store;
})();
