/* ==========================================================================
   Vibe Coding Textbook — 8-Block Lazy Panel Renderer
   Renders textbook blocks with inline glossary links & persistent checkboxes
   ========================================================================== */

(function () {
  const TB = window.VibeTextbook = window.VibeTextbook || {};
  const escapeHtml = TB.utils.escapeHtml;
  const formatWithTerms = TB.glossaryUI.formatWithTerms;
  const store = TB.store;

  function buildPanelHtml(l, opts) {
    const inModal = !!(opts && opts.inModal);
    const inSingle = !!(opts && opts.inSingle);
    const prefix = inModal ? "m-" : (inSingle ? "s-" : "p-");
    const usedIds = new Set(); // highlight each term at most once per lesson panel
    function fmt(text) { return formatWithTerms(text, usedIds); }

    let html = "";

    // Jump chips bar
    const jumps = [];
    if (l.terms && l.terms.length) jumps.push(["terms", "용어 예습"]);
    if (l.story) jumps.push(["story", "공감 스토리"]);
    if (l.analogy) jumps.push(["analogy", "직관 비유"]);
    if (l.sections && l.sections.length) jumps.push(["core", "핵심 원리"]);
    if (l.simId) jumps.push(["sim", "⚡ 실험실"]);
    if (l.walkthrough) jumps.push(["walk", "실패→수정"]);
    if (l.vsPairs && l.vsPairs.length) jumps.push(["vs", "A vs B"]);
    if (l.roleExamples && l.roleExamples.length) jumps.push(["roles", "직군 예시"]);
    if (l.compare) jumps.push(["compare", "실수 vs 정답"]);
    if (l.example) jumps.push(["example", "복붙 템플릿"]);
    if (l.lab) jumps.push(["lab", "10분 실습"]);
    if (l.faqs && l.faqs.length) jumps.push(["faq", "FAQ"]);
    if (l.quiz && l.quiz.length) jumps.push(["quiz", "퀴즈 " + l.quiz.length + "문항"]);

    html += '<div class="panel-jump-bar"><div class="jump-chips">';
    jumps.forEach(function (j) {
      html += '<button type="button" class="jump-chip" data-jump-sec="' + prefix + l._key + "-" + j[0] + '">' + escapeHtml(j[1]) + "</button>";
    });
    html += "</div>";
    if (!inModal && !inSingle) {
      html += '<button type="button" class="btn-mini is-primary" data-open-modal="' + l._key + '">⤢ 집중 학습 모달</button>';
    }
    html += "</div>";

    // 30-Sec Preview (Key Question + Goal + Optional Prerequisite Link)
    if (l.keyQuestion || l.goal || l.prereq) {
      html += '<div class="tb-block preview-box">' +
        (l.keyQuestion ? '<div class="preview-q">🤔 오늘의 궁금증: ' + fmt(l.keyQuestion) + "</div>" : "") +
        (l.goal ? '<div class="preview-goal"><strong>오늘 마치면 할 수 있는 일:</strong> ' + fmt(l.goal) + "</div>" : "") +
        (l.prereq
          ? '<div class="prereq-row"><span class="prereq-hint">헷갈린다면 먼저 보고 오세요 →</span>' +
            '<button type="button" class="prereq-link" data-open-single="' + escapeHtml(l.prereq.key) + '">' + escapeHtml(l.prereq.label) + "</button></div>"
          : "") +
        "</div>";
    }

    // Week Recap (for quiz / exam lessons)
    if (l.weekRecap && l.weekRecap.length) {
      html += '<div class="tb-block recap-box">' +
        '<div class="tb-kicker">📌 퀴즈 전 1분 핵심 복습</div>' +
        '<ul class="study-sec-list">';
      l.weekRecap.forEach(function (r) {
        html += "<li>" + fmt(r) + "</li>";
      });
      html += "</ul></div>";
    }

    // Block 1: Terms Preview (+ optional "pain" / 안 쓰면 생기는 일)
    if (l.terms && l.terms.length) {
      html += '<div class="tb-block summary-hide" id="' + prefix + l._key + '-terms">' +
        '<div class="tb-kicker">1 · 먼저 알아둘 쉬운 용어 (본문 점선 단어 클릭 시 팝업!)</div>' +
        '<div class="terms-grid">';
      l.terms.forEach(function (t) {
        html += '<div class="term-card">' +
          '<div class="term-card-head">' + escapeHtml(t.term) + "</div>" +
          '<div class="term-card-desc">' + escapeHtml(t.easy) + "</div>" +
          (t.pain ? '<div class="term-card-pain"><strong>모르면?</strong> ' + escapeHtml(t.pain) + "</div>" : "") +
          (t.example ? '<div class="term-card-ex">예: ' + escapeHtml(t.example) + "</div>" : "") +
          "</div>";
      });
      html += "</div></div>";
    }

    // Block 2: Everyday Non-Dev Story
    if (l.story) {
      html += '<div class="tb-block summary-hide" id="' + prefix + l._key + '-story">' +
        '<div class="tb-kicker">2 · 직장인·일상 공감 스토리</div>' +
        '<div class="story-box">' +
        '<span class="story-persona">' + escapeHtml(l.story.persona) + "</span>" +
        '<p class="story-text">' + fmt(l.story.situation) + "</p>" +
        '<p class="story-text"><strong>전환점:</strong> ' + fmt(l.story.turningPoint) + "</p>" +
        '<div class="story-insight">💡 ' + fmt(l.story.insight) + "</div>" +
        "</div></div>";
    }

    // Block 3: Analogy (+ optional ELI5 collapsible helper)
    if (l.analogy) {
      html += '<div class="tb-block" id="' + prefix + l._key + '-analogy">' +
        '<div class="tb-kicker">3 · 10초 직관 비유로 먼저 잡기</div>' +
        '<div class="analogy-box">' + fmt(l.analogy) + "</div>" +
        (l.eli5
          ? '<details class="eli5-box"><summary><span>초보자용 한 줄 더 쉽게 풀어보기</span><span class="eli5-badge">더 쉽게</span></summary>' +
            '<div class="eli5-body">' + fmt(l.eli5) + "</div></details>"
          : "") +
        "</div>";
    }

    // Block 4: Core Concept Sections + Mini Examples
    if (l.sections && l.sections.length) {
      html += '<div class="tb-block" id="' + prefix + l._key + '-core">' +
        '<div class="tb-kicker">4 · 쉬운 핵심 원리</div>' +
        '<div class="study-sections">';
      l.sections.forEach(function (s, idx) {
        html += '<div class="study-sec">' +
          '<div class="study-sec-title"><span class="study-sec-num">0' + (idx + 1) + "</span><span>" + escapeHtml(s.title) + "</span></div>" +
          '<p class="study-sec-body">' + fmt(s.body) + "</p>";
        if (s.points && s.points.length) {
          html += '<ul class="study-sec-list">';
          s.points.forEach(function (p) {
            html += "<li>" + fmt(p) + "</li>";
          });
          html += "</ul>";
        }
        if (s.miniExample) {
          html += '<div class="mini-example-box">' + fmt(s.miniExample) + "</div>";
        }
        html += "</div>";
      });
      html += "</div></div>";
    }

    // Worked Failure → Fix Walkthrough
    if (l.walkthrough && l.walkthrough.steps && l.walkthrough.steps.length) {
      html += '<div class="tb-block" id="' + prefix + l._key + '-walk">' +
        '<div class="tb-kicker">🔎 실제 사례로 따라가는 실패 → 수정</div>' +
        '<div class="walkthrough-box">' +
        '<div class="walkthrough-head">' + escapeHtml(l.walkthrough.title) + "</div>" +
        (l.walkthrough.intro ? '<p class="walkthrough-intro">' + fmt(l.walkthrough.intro) + "</p>" : "") +
        '<div class="walkthrough-steps">';
      l.walkthrough.steps.forEach(function (st) {
        const cls = st.isBad ? " is-bad" : (st.isGood ? " is-good" : "");
        html += '<div class="walkthrough-step' + cls + '">' +
          '<div class="walkthrough-step-meta">' +
          '<span class="walkthrough-badge">' + escapeHtml(st.badge) + "</span>" +
          '<span class="walkthrough-label">' + escapeHtml(st.label) + "</span></div>" +
          '<div class="walkthrough-text">' + escapeHtml(st.text) + "</div>" +
          (st.outcome ? '<div class="walkthrough-outcome">→ ' + fmt(st.outcome) + "</div>" : "") +
          "</div>";
      });
      html += "</div></div></div>";
    }

    // Diagram
    if (l.diagram) {
      html += '<div class="tb-block summary-hide">' +
        '<div class="tb-kicker">🗺 한눈에 보는 흐름 그림</div>' +
        '<div class="diagram-box"><pre class="diagram-pre">' + escapeHtml(l.diagram) + "</pre></div></div>";
    }

    // Interactive Simulator
    if (l.simId) {
      html += '<div class="tb-block" id="' + prefix + l._key + '-sim">' +
        TB.simulators.buildShell(l.simId) + "</div>";
    }

    // Confusing Pairs: A vs B 3-Sec Contrast
    if (l.vsPairs && l.vsPairs.length) {
      html += '<div class="tb-block" id="' + prefix + l._key + '-vs">' +
        '<div class="tb-kicker">⚖️ 자주 헷갈리는 짝 3초 구분</div>' +
        '<div class="vs-list">';
      l.vsPairs.forEach(function (vp) {
        html += '<div class="vs-pair">' +
          '<div class="vs-grid">' +
          '<div class="vs-card"><div class="vs-card-title">' + escapeHtml(vp.leftTitle) + '</div><div class="vs-card-desc">' + fmt(vp.leftDesc) + "</div></div>" +
          '<div class="vs-card is-right"><div class="vs-card-title">' + escapeHtml(vp.rightTitle) + '</div><div class="vs-card-desc">' + fmt(vp.rightDesc) + "</div></div>" +
          "</div>" +
          (vp.tip ? '<div class="vs-tip"><strong>한 줄 구분:</strong> ' + fmt(vp.tip) + "</div>" : "") +
          "</div>";
      });
      html += "</div></div>";
    }

    // Comparison Table
    if (l.table) {
      html += '<div class="tb-block summary-hide">' +
        '<div class="study-table-wrap"><table class="study-table"><thead><tr>';
      l.table.headers.forEach(function (h) { html += "<th>" + escapeHtml(h) + "</th>"; });
      html += "</tr></thead><tbody>";
      l.table.rows.forEach(function (row) {
        html += "<tr>";
        row.forEach(function (cell) { html += "<td>" + fmt(cell) + "</td>"; });
        html += "</tr>";
      });
      html += "</tbody></table></div></div>";
    }

    // Block 5: Non-IT Role Examples
    if (l.roleExamples && l.roleExamples.length) {
      html += '<div class="tb-block" id="' + prefix + l._key + '-roles">' +
        '<div class="tb-kicker">5 · 비IT 직군별 실전 활용 예시</div>' +
        '<div class="role-grid">';
      l.roleExamples.forEach(function (r) {
        html += '<div class="role-card">' +
          '<span class="role-badge">' + escapeHtml(r.role) + "</span>" +
          '<div class="role-scenario">' + escapeHtml(r.scenario) + "</div>" +
          '<div class="role-how">' + fmt(r.how) + "</div>" +
          "</div>";
      });
      html += "</div></div>";
    }

    // Block 6: Bad vs Good Comparison
    if (l.compare) {
      html += '<div class="tb-block" id="' + prefix + l._key + '-compare">' +
        '<div class="tb-kicker">6 · 흔한 실수 vs 고수의 한 수</div>' +
        '<div class="compare-grid">' +
        '<div class="compare-card is-bad"><div class="compare-head">✕ 흔한 실수 (BAD)</div><div class="compare-code">' + escapeHtml(l.compare.bad) + '</div><div class="compare-why">' + fmt(l.compare.badWhy) + "</div></div>" +
        '<div class="compare-card is-good"><div class="compare-head">✓ 고수의 한 수 (GOOD)</div><div class="compare-code">' + escapeHtml(l.compare.good) + '</div><div class="compare-why">' + fmt(l.compare.goodWhy) + "</div></div>" +
        "</div></div>";
    }

    // Block 7: Ready-to-Copy Example + Line-by-line + Expected AI Output
    if (l.example) {
      html += '<div class="tb-block summary-hide" id="' + prefix + l._key + '-example">' +
        '<div class="tb-kicker">7 · 바로 복사해 쓰는 템플릿 &amp; 쉬운 해설</div>' +
        '<div class="example-box">' +
        '<div class="example-head"><span>' + escapeHtml(l.example.label) + "</span>" +
        '<button type="button" class="copy-btn" data-copy-key="' + l._key + '">복사</button></div>' +
        '<pre class="example-pre">' + escapeHtml(l.example.code) + "</pre>";

      if (l.example.lineByLine && l.example.lineByLine.length) {
        html += '<div class="line-by-line"><div class="line-by-line-title">🔎 줄별 한국어 해설</div><ul>';
        l.example.lineByLine.forEach(function (line) {
          html += "<li>" + escapeHtml(line) + "</li>";
        });
        html += "</ul></div>";
      }

      if (l.example.expectedOutput) {
        html += '<div class="expected-output"><div class="expected-output-title">✨ 이렇게 답이 나와요 (예상 결과)</div>' +
          escapeHtml(l.example.expectedOutput) + "</div>";
      }
      html += "</div></div>";
    }

    // Block 8: 10-Min Hands-on Lab (persistent checkboxes!)
    if (l.lab) {
      html += '<div class="tb-block summary-hide" id="' + prefix + l._key + '-lab">' +
        '<div class="lab-box">' +
        '<div class="lab-head"><span class="lab-title">8 · ' + escapeHtml(l.lab.title) + '</span><span class="lab-badge">10분 따라하기</span></div>' +
        (l.lab.prep ? '<div class="lab-prep">🎒 ' + escapeHtml(l.lab.prep) + "</div>" : "") +
        '<ul class="lab-steps">';
      l.lab.steps.forEach(function (st, si) {
        const chkKey = l._key + "-lab-" + si;
        const checked = store.checkSet.has(chkKey);
        html += '<li><label class="lab-step' + (checked ? " is-checked" : "") + '">' +
          '<input type="checkbox" data-check-key="' + chkKey + '"' + (checked ? " checked" : "") + " />" +
          "<span><strong>Step " + (si + 1) + ".</strong> " + escapeHtml(st) + "</span></label></li>";
      });
      html += "</ul>" +
        (l.lab.tip ? '<div class="lab-tip">💡 막혔을 때 팁: ' + escapeHtml(l.lab.tip) + "</div>" : "") +
        '<div class="lab-done-check">✓ 성공 기준: ' + escapeHtml(l.lab.done) + "</div>" +
        "</div></div>";
    }

    // FAQs
    if (l.faqs && l.faqs.length) {
      html += '<div class="tb-block summary-hide" id="' + prefix + l._key + '-faq">' +
        '<div class="tb-kicker">🙋 초보자 안심 FAQ (눌러서 답 확인)</div>' +
        '<div class="faq-wrap">';
      l.faqs.forEach(function (f) {
        html += '<details class="faq-item"><summary>' + escapeHtml(f.q) + '</summary><div class="faq-body">' + fmt(f.a) + "</div></details>";
      });
      html += "</div></div>";
    }

    // Interactive Quiz
    if (l.quiz && l.quiz.length) {
      html += '<div class="tb-block" id="' + prefix + l._key + '-quiz">' +
        '<div class="tb-kicker">✅ 실전 이해 점검 퀴즈</div>' +
        '<div class="quiz-wrap">';
      l.quiz.forEach(function (q, qi) {
        const qKey = l._key + "-q" + qi;
        const isWrongLogged = store.wrongSet.has(qKey);
        html += '<div class="quiz-item' + (isWrongLogged ? " is-wrong-logged" : "") + '" data-quiz-key="' + qKey + '" data-quiz-answer="' + q.answer + '">' +
          '<div class="quiz-q"><span>' + escapeHtml(q.q) + "</span>" +
          (isWrongLogged ? '<span class="quiz-wrong-tag">오답 복습 대상</span>' : "") + "</div>" +
          '<div class="quiz-options">';
        q.options.forEach(function (opt, oi) {
          html += '<button type="button" class="quiz-opt" data-opt-idx="' + oi + '"><span class="quiz-opt-num">' + (oi + 1) + ".</span><span>" + escapeHtml(opt) + "</span></button>";
        });
        html += '</div><div class="quiz-explain" data-explain="' + escapeHtml(q.explain) + '"></div></div>';
      });
      html += "</div></div>";
    }

    // Discussion & Self Mission
    if (l.discussion) {
      html += '<div class="tb-block guide-box">' +
        '<div class="guide-title">💬 생각해 보기 &amp; 셀프 미션</div>' +
        '<p class="study-sec-body" style="font-weight:700;color:var(--ink-primary);margin-bottom:8px;">' + fmt(l.discussion.topic) + "</p>" +
        '<ul class="study-sec-list">';
      l.discussion.points.forEach(function (p) { html += "<li>" + fmt(p) + "</li>"; });
      html += '</ul><button type="button" class="btn-mini model-answer-btn" style="margin-top:10px;">모범 정리 보기</button>' +
        '<div class="model-answer-body">' + fmt(l.discussion.modelAnswer).replace(/\n/g, "<br />") + "</div></div>";
    }

    // Assignment Checklist (persistent!)
    if (l.assignment) {
      html += '<div class="tb-block guide-box">' +
        '<div class="guide-title">📋 ' + escapeHtml(l.assignment.title) + "</div>" +
        '<ul class="check-list">';
      l.assignment.items.forEach(function (item, ii) {
        const chkKey = l._key + "-asg-" + ii;
        const checked = store.checkSet.has(chkKey);
        html += '<li><label class="check-item">' +
          '<input type="checkbox" data-check-key="' + chkKey + '"' + (checked ? " checked" : "") + " />" +
          "<span>" + escapeHtml(item) + "</span></label></li>";
      });
      html += "</ul></div>";
    }

    // 1-Minute Takeaway + Cheat Sheet
    if (l.takeaway || (l.cheatSheet && l.cheatSheet.length)) {
      html += '<div class="tb-block takeaway-box">' +
        '<div class="takeaway-label">★ 1분 핵심 요약 (이것만 기억해도 성공!)</div>' +
        (l.takeaway ? '<div class="takeaway-main">' + fmt(l.takeaway) + "</div>" : "");
      if (l.cheatSheet && l.cheatSheet.length) {
        html += '<ul class="cheat-list">';
        l.cheatSheet.forEach(function (c) { html += "<li>" + fmt(c) + "</li>"; });
        html += "</ul>";
      }
      html += "</div>";
    }

    // Personal Memo
    const savedNote = store.notesMap[l._key] || "";
    html += '<details class="tb-block memo-box"' + (savedNote ? " open" : "") + ">" +
      '<summary><span>✎ 나만의 학습 메모 (자동 저장)</span><span>' + (savedNote ? "메모 있음" : "눌러서 적기") + "</span></summary>" +
      '<div class="memo-inner">' +
      '<textarea class="memo-textarea" data-memo-key="' + l._key + '" placeholder="헷갈렸던 말, 내 업무에 적용해 볼 아이디어, 직접 써본 프롬프트를 적어두세요...">' + escapeHtml(savedNote) + "</textarea>" +
      '<div class="memo-status" data-memo-status="' + l._key + '">' + (savedNote ? "✓ 브라우저에 저장됨" : "") + "</div>" +
      "</div></details>";

    // Inline panel footer (list view only; single view uses sticky bottom nav)
    if (!inModal && !inSingle) {
      const isDone = store.doneSet.has(l._key);
      const prevLesson = TB.ALL_LESSONS[l._globalIdx - 1];
      const nextLesson = TB.ALL_LESSONS[l._globalIdx + 1];
      html += '<div class="panel-footer">' +
        '<button type="button" class="btn-complete' + (isDone ? " is-done" : "") + '" data-complete-key="' + l._key + '">' +
        (isDone ? "✓ 학습 완료됨" : "○ 학습 완료 표시") + "</button>" +
        '<div class="btn-row">' +
        '<button type="button" class="btn-mini" data-open-single="' + l._key + '">이 차시만 보기</button>' +
        (prevLesson
          ? '<button type="button" class="ctrl-btn" data-prev-key="' + prevLesson._key + '">← [' + escapeHtml(prevLesson.code) + "]</button>"
          : "") +
        (nextLesson
          ? '<button type="button" class="btn-next" data-next-key="' + nextLesson._key + '">다음 차시 보러 가기 [' + escapeHtml(nextLesson.code) + "] →</button>"
          : '<span class="mono" style="font-size:12.5px;color:var(--ok-ink);font-weight:700;">★ 16주 전 과정 완주!</span>') +
        "</div></div>";
    }

    return html;
  }

  TB.renderer = {
    buildPanelHtml: buildPanelHtml
  };
})();
