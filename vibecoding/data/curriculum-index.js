/* ==========================================================================
   Vibe Coding Textbook — Curriculum Aggregator & Search Indexer
   Combines Phases 1~4 (16 Weeks / 58 Lessons) and builds lookup tables
   ========================================================================== */

(function () {
  const TB = window.VibeTextbook = window.VibeTextbook || {};

  TB.PHASES = [
    { id: "p1", label: "1단계 · AI 기초", range: "1-4주차", desc: "원리·생성형 AI·윤리·명세서" },
    { id: "p2", label: "2단계 · 기획·질문", range: "5-8주차", desc: "프롬프트·기획서·시제품·중간" },
    { id: "p3", label: "3단계 · 제작·배포", range: "9-12주차", desc: "세팅·GitHub·디자인·화면" },
    { id: "p4", label: "4단계 · 심화·완성", range: "13-16주차", desc: "서버/API·RAG·보안·기말" }
  ];

  TB.SYLLABUS = [].concat(
    TB.PHASE1 || [],
    TB.PHASE2 || [],
    TB.PHASE3 || [],
    TB.PHASE4 || []
  );

  TB.ALL_LESSONS = [];
  TB.LESSON_BY_KEY = {};
  TB.EXAMPLE_MAP = {};

  TB.SYLLABUS.forEach(function (w) {
    w.lessons.forEach(function (l, li) {
      const key = w.id + "-" + li;
      l._key = key;
      l._weekId = w.id;
      l._weekNum = w.num;
      l._weekTitle = w.title;
      l._phase = w.phase;
      l._globalIdx = TB.ALL_LESSONS.length;

      if (l.example && l.example.code) {
        TB.EXAMPLE_MAP[key] = l.example.code;
      }

      const parts = [
        w.title, w.summary, l.code, l.type, l.level,
        l.title, l.subtitle, l.keyQuestion, l.goal, l.analogy, l.takeaway
      ];

      (l.terms || []).forEach(function (t) {
        parts.push(t.term, t.easy, t.pain, t.example);
      });
      if (l.eli5) {
        parts.push(l.eli5);
      }
      if (l.walkthrough) {
        parts.push(l.walkthrough.title, l.walkthrough.intro);
        (l.walkthrough.steps || []).forEach(function (st) {
          parts.push(st.badge, st.label, st.text, st.outcome);
        });
      }
      (l.vsPairs || []).forEach(function (vp) {
        parts.push(vp.leftTitle, vp.leftDesc, vp.rightTitle, vp.rightDesc, vp.tip);
      });
      if (l.story) {
        parts.push(l.story.persona, l.story.situation, l.story.turningPoint, l.story.insight);
      }
      (l.sections || []).forEach(function (s) {
        parts.push(s.title, s.body, (s.points || []).join(" "), s.miniExample);
      });
      (l.roleExamples || []).forEach(function (r) {
        parts.push(r.role, r.scenario, r.how);
      });
      if (l.compare) {
        parts.push(l.compare.bad, l.compare.badWhy, l.compare.good, l.compare.goodWhy);
      }
      if (l.example) {
        parts.push(l.example.label, l.example.code, (l.example.lineByLine || []).join(" "), l.example.expectedOutput);
      }
      if (l.lab) {
        parts.push(l.lab.title, l.lab.prep, (l.lab.steps || []).join(" "), l.lab.tip, l.lab.done);
      }
      (l.faqs || []).forEach(function (f) {
        parts.push(f.q, f.a);
      });
      (l.cheatSheet || []).forEach(function (c) {
        parts.push(c);
      });
      (l.weekRecap || []).forEach(function (r) {
        parts.push(r);
      });
      (l.quiz || []).forEach(function (q) {
        parts.push(q.q, q.explain, (q.options || []).join(" "));
      });
      if (l.discussion) {
        parts.push(l.discussion.topic, l.discussion.modelAnswer);
      }
      if (l.assignment) {
        parts.push(l.assignment.title, (l.assignment.items || []).join(" "));
      }

      l._searchText = parts.filter(Boolean).join(" ").toLowerCase();
      TB.ALL_LESSONS.push(l);
      TB.LESSON_BY_KEY[key] = l;
    });
  });
})();
