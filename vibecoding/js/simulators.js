/* ==========================================================================
   Vibe Coding Textbook — 6 Interactive Simulators
   w02-temp | w05-prompt (NEW) | w11-tokens | w12-layout | w13-api (NEW) | w14-rag
   ========================================================================== */

(function () {
  const TB = window.VibeTextbook = window.VibeTextbook || {};
  const escapeHtml = TB.utils.escapeHtml;
  const copyText = TB.utils.copyText;

  const SIM_IDS = ["w02-temp", "w05-prompt", "w11-tokens", "w12-layout", "w13-api", "w14-rag"];

  function buildShell(simId) {
    if (simId === "w02-temp") {
      return (
        '<div class="sim-box" data-sim="w02-temp">' +
        '<div class="sim-head"><span class="sim-title">⚡ 체험 실험실 · Temperature &amp; Top-P 다음 단어 룰렛</span><span class="badge">2주차</span></div>' +
        '<div class="sim-mission"><strong>1분 미션</strong> ① Temperature를 <code>0.10</code>으로 내리고 3번 뽑아보세요 → ② <code>1.20</code>으로 올려 의외의 답이 섞이는지 비교해 보세요.</div>' +
        '<div class="sim-tabs">' +
        '<button type="button" class="sim-tab-btn is-active" data-preset="daily">일상: 점심 메뉴 추천</button>' +
        '<button type="button" class="sim-tab-btn" data-preset="code">코딩: JS 버튼 연결</button>' +
        "</div>" +
        '<div class="sim-controls">' +
        '<div class="sim-ctrl"><label><span>Temperature (무작위성)</span><strong class="mono" data-out="tempVal">0.20</strong></label><input type="range" data-in="temp" min="0.05" max="1.5" step="0.05" value="0.2" /></div>' +
        '<div class="sim-ctrl"><label><span>Top-P (엉뚱한 단어 컷)</span><strong class="mono" data-out="topPVal">0.90</strong></label><input type="range" data-in="topP" min="0.30" max="1.00" step="0.05" value="0.90" /></div>' +
        "</div>" +
        '<div class="sim-stage">' +
        '<div style="font-size:13px;font-weight:700;color:var(--ink-primary);margin-bottom:10px;" data-out="promptLine"></div>' +
        '<div data-out="probBars"></div>' +
        '<div class="sim-sample-out">' +
        '<span data-out="sampleText">버튼을 눌러 AI처럼 확률 룰렛에서 다음 말을 뽑아보세요.</span>' +
        '<button type="button" class="btn-mini is-primary" data-act="sampleToken">다음 단어 1회 뽑기</button>' +
        "</div></div></div>"
      );
    }

    if (simId === "w05-prompt") {
      return (
        '<div class="sim-box" data-sim="w05-prompt">' +
        '<div class="sim-head"><span class="sim-title">⚡ 체험 실험실 · RCTCF 프롬프트 조립기</span><span class="badge">5주차 신규</span></div>' +
        '<div class="sim-mission"><strong>1분 미션</strong> ① 처음 3칸만 켠 상태의 답변을 읽고 → ② <strong>C 제약</strong>과 <strong>F 출력 형식</strong>을 하나씩 켜서 답변이 어떻게 날카로워지는지 확인하세요.</div>' +
        '<div class="sim-tabs">' +
        '<button type="button" class="sim-tab-btn is-active" data-job="mkt">마케팅 기획안</button>' +
        '<button type="button" class="sim-tab-btn" data-job="cs">고객 CS 사과문</button>' +
        '<button type="button" class="sim-tab-btn" data-job="web">미니 웹앱 기능</button>' +
        "</div>" +
        '<div class="rctcf-checks" data-out="checks">' +
        '<label class="rctcf-chip is-on"><input type="checkbox" data-part="role" checked /> R 역할</label>' +
        '<label class="rctcf-chip is-on"><input type="checkbox" data-part="context" checked /> C 맥락</label>' +
        '<label class="rctcf-chip is-on"><input type="checkbox" data-part="task" checked /> T 작업</label>' +
        '<label class="rctcf-chip"><input type="checkbox" data-part="constraints" /> C 제약</label>' +
        '<label class="rctcf-chip"><input type="checkbox" data-part="format" /> F 출력 형식</label>' +
        "</div>" +
        '<div class="sim-stage">' +
        '<div class="rctcf-meter">' +
        '<span data-out="scoreLabel">프롬프트 완성도 60%</span>' +
        '<div class="progress-track"><div class="progress-fill" data-out="scoreFill" style="width:60%;"></div></div>' +
        '<button type="button" class="btn-mini" data-act="copyBuilt">조립 프롬프트 복사</button>' +
        "</div>" +
        '<div class="rctcf-grid">' +
        '<div><div style="font-size:11.5px;font-weight:700;margin-bottom:5px;color:var(--ink-secondary);">조립된 내 질문</div><div class="rctcf-out-box" data-out="promptOut"></div></div>' +
        '<div><div style="font-size:11.5px;font-weight:700;margin-bottom:5px;color:var(--ok-ink);">예상 AI 답변 변화</div><div class="rctcf-ai-box" data-out="aiOut"></div></div>' +
        "</div></div></div>"
      );
    }

    if (simId === "w11-tokens") {
      return (
        '<div class="sim-box" data-sim="w11-tokens">' +
        '<div class="sim-head"><span class="sim-title">⚡ 체험 실험실 · 디자인 토큰 가독성 실험기</span>' +
        '<div class="btn-row">' +
        '<button type="button" class="btn-mini" data-act="presetBad">나쁜 예시 적용</button>' +
        '<button type="button" class="btn-mini is-primary" data-act="presetGood">권장값 적용</button>' +
        "</div></div>" +
        '<div class="sim-mission"><strong>1분 미션</strong> ① <strong>나쁜 예시 적용</strong>을 눌러 눈이 왜 피곤한지 느껴보고 → ② <strong>권장값 적용</strong>과 비교해 행간·여백·글씨색 3가지를 기억하세요.</div>' +
        '<div class="sim-controls">' +
        '<div class="sim-ctrl"><label><span>line-height (행간)</span><strong class="mono" data-out="lhVal">1.70</strong></label><input type="range" data-in="lh" min="1.15" max="2.0" step="0.05" value="1.70" /></div>' +
        '<div class="sim-ctrl"><label><span>padding (안쪽 여백)</span><strong class="mono" data-out="padVal">20px</strong></label><input type="range" data-in="pad" min="6" max="32" step="2" value="20" /></div>' +
        '<div class="sim-ctrl"><label><span>border-radius (둥글기)</span><strong class="mono" data-out="radVal">8px</strong></label><input type="range" data-in="rad" min="0" max="24" step="2" value="8" /></div>' +
        '<div class="sim-ctrl"><label><span>본문 명도 대비</span><strong class="mono" data-out="contrastBadge">10.4:1 AAA</strong></label>' +
        '<select data-in="ink">' +
        '<option value="#a1a1aa|2.6:1 (FAIL · 너무 흐림)">#a1a1aa (흐린 회색 · 위험)</option>' +
        '<option value="#71717a|4.8:1 (AA 통과)">#71717a (중간 회색 · AA)</option>' +
        '<option value="#3f3a36|10.4:1 (AAA 권장)" selected>#3f3a36 (진회색 · 권장)</option>' +
        '<option value="#1c1917|17.8:1 (AAA 최고)">#1c1917 (진한 먹색 · 최고)</option>' +
        "</select></div></div>" +
        '<div class="sim-stage">' +
        '<div data-out="previewCard" style="border:1px solid var(--border-hairline);background:var(--bg-paper);transition:all 140ms ease;">' +
        '<div style="font-weight:800;font-size:16px;color:var(--text-primary);margin-bottom:6px;">읽기 편한 안내 카드 미리보기</div>' +
        '<p data-out="previewBody" style="font-size:14.5px;width:100%;">같은 글자 내용이라도 행간이 좁거나 글씨색이 너무 흐리면 순식간에 읽기 피곤해집니다. 위 버튼으로 나쁜 예시와 권장값을 번갈아 눌러 차이를 직접 확인해 보세요.</p>' +
        "</div></div></div>"
      );
    }

    if (simId === "w12-layout") {
      return (
        '<div class="sim-box" data-sim="w12-layout">' +
        '<div class="sim-head"><span class="sim-title">⚡ 체험 실험실 · 화면 배치 &amp; 모바일 깨짐(min-width: 0)</span><span class="badge">12주차</span></div>' +
        '<div class="sim-mission"><strong>1분 미션</strong> ① 안전핀을 <strong>OFF</strong>로 바꿔 긴 주소가 박스를 뚫고 나가는 걸 확인하고 → ② 다시 <strong>ON</strong>으로 돌려 해결 원리를 눈으로 익히세요.</div>' +
        '<div class="sim-controls">' +
        '<div class="sim-ctrl"><label><span>배치 모드</span></label><select data-in="mode"><option value="flex">Flexbox (한 줄 정렬)</option><option value="grid">CSS Grid (2열 격자)</option></select></div>' +
        '<div class="sim-ctrl"><label><span>gap (사이 간격)</span><strong class="mono" data-out="gapVal">12px</strong></label><input type="range" data-in="gap" min="0" max="28" step="4" value="12" /></div>' +
        '<div class="sim-ctrl"><label><span>min-width: 0 안전핀</span><strong class="mono" data-out="mwVal">ON (안전)</strong></label><select data-in="mw"><option value="on" selected>ON — 긴 주소 상자 안 스크롤</option><option value="off">OFF — 화면 밖 넘침 재현!</option></select></div>' +
        "</div>" +
        '<div class="sim-stage" style="overflow:hidden;">' +
        '<div data-out="layoutWrap" style="display:flex;gap:12px;border:1px dashed var(--border-strong);padding:10px;background:var(--bg-canvas);">' +
        '<div style="flex:0 0 88px;background:var(--text-primary);color:var(--bg-canvas);padding:8px;font-family:var(--font-mono);font-size:11px;">왼쪽 메뉴</div>' +
        '<div data-out="layoutMain" style="flex:1;min-width:0;background:var(--bg-paper);border:1px solid var(--border-hairline);padding:8px;">' +
        '<div style="font-size:11.5px;color:var(--text-muted);margin-bottom:4px;">아주 긴 URL / 코드 예시:</div>' +
        '<div style="overflow-x:auto;background:var(--bg-code);color:var(--ink-code);padding:7px 9px;font-family:var(--font-mono);font-size:11px;white-space:nowrap;">https://example.com/vibecoding/weeks/12/responsive-layout-min-width-zero-overflow-demo-999999</div>' +
        "</div></div>" +
        '<div data-out="layoutHint" style="margin-top:9px;font-size:12.5px;font-weight:600;color:var(--ok-ink);"></div>' +
        "</div></div>"
      );
    }

    if (simId === "w13-api") {
      return (
        '<div class="sim-box" data-sim="w13-api">' +
        '<div class="sim-head"><span class="sim-title">⚡ 체험 실험실 · 레스토랑으로 배우는 API &amp; 상태 코드</span><span class="badge">13주차 신규</span></div>' +
        '<div class="sim-mission"><strong>1분 미션</strong> ① 성공(<code>200·201</code>)과 실패(<code>400·401·404</code>) 탭을 번갈아 눌러 → ② <strong>어느 단계(홀·주방·창고)</strong>에서 멈추는지 비교해 보세요.</div>' +
        '<div class="sim-tabs" data-out="apiTabs">' +
        '<button type="button" class="sim-tab-btn is-active" data-sc="list">목록 조회 (GET 200)</button>' +
        '<button type="button" class="sim-tab-btn" data-sc="create">새 메모 저장 (POST 201)</button>' +
        '<button type="button" class="sim-tab-btn" data-sc="bad">빈 내용 전송 (POST 400)</button>' +
        '<button type="button" class="sim-tab-btn" data-sc="unauth">로그인 없음 (GET 401)</button>' +
        '<button type="button" class="sim-tab-btn" data-sc="notfound">없는 번호 (GET 404)</button>' +
        "</div>" +
        '<div class="sim-stage">' +
        '<div class="api-flow">' +
        '<div class="api-node" data-node="front"><div class="api-node-title">1. 브라우저 (홀)</div><div class="api-node-desc" data-out="nFront">주문 보내는 중</div></div>' +
        '<div class="api-node" data-node="server"><div class="api-node-title">2. 백엔드 서버 (주방)</div><div class="api-node-desc" data-out="nServer">검문·처리</div></div>' +
        '<div class="api-node" data-node="db"><div class="api-node-title">3. 데이터베이스 (창고)</div><div class="api-node-desc" data-out="nDb">보관·조회</div></div>' +
        "</div>" +
        '<div class="api-status-line is-ok" data-out="statusLine"></div>' +
        '<p style="font-size:13px;color:var(--ink-secondary);margin-bottom:10px;" data-out="easyDesc"></p>' +
        '<div class="rctcf-grid">' +
        '<div><div style="font-size:11.5px;font-weight:700;margin-bottom:4px;color:var(--ink-secondary);">보낸 요청 (Request)</div><div class="rctcf-out-box" data-out="reqBox"></div></div>' +
        '<div><div style="font-size:11.5px;font-weight:700;margin-bottom:4px;color:var(--ink-secondary);">받은 응답 (Response)</div><div class="rctcf-out-box" data-out="resBox"></div></div>' +
        "</div></div></div>"
      );
    }

    if (simId === "w14-rag") {
      return (
        '<div class="sim-box" data-sim="w14-rag">' +
        '<div class="sim-head"><span class="sim-title">⚡ 체험 실험실 · 문서 자르기(청킹) &amp; 겹치기(오버랩) 시각화기</span><span class="badge">14주차</span></div>' +
        '<div class="sim-mission"><strong>1분 미션</strong> ① <strong>겹침 크기</strong>를 <code>0자</code>로 내리고 <strong>쪽지(청크)</strong> 경계에서 어떤 문장이 반으로 잘리는지 찾아보세요 → ② <code>20~25자</code>로 올려 노란 밑줄로 문맥이 이어지는 걸 확인하세요.</div>' +
        '<div class="sim-tabs">' +
        '<button type="button" class="sim-tab-btn is-active" data-doc="hr">사내 복지·연차 규정 (비개발 추천)</button>' +
        '<button type="button" class="sim-tab-btn" data-doc="tech">RAG 기술 설명</button>' +
        "</div>" +
        '<div class="sim-controls">' +
        '<div class="sim-ctrl"><label><span>청크 크기 (쪽지 길이)</span><strong class="mono" data-out="csVal">90자</strong></label><input type="range" data-in="cs" min="45" max="155" step="5" value="90" /></div>' +
        '<div class="sim-ctrl"><label><span>겹침 크기 (앞뒤 안전 겹침)</span><strong class="mono" data-out="ovVal">20자</strong></label><input type="range" data-in="ov" min="0" max="40" step="5" value="20" /></div>' +
        "</div>" +
        '<div class="sim-stage">' +
        '<div style="font-size:12px;color:var(--ink-muted);margin-bottom:8px;" data-out="chunkSummary"></div>' +
        '<div class="chunk-grid" data-out="chunkGrid"></div>' +
        "</div></div>"
      );
    }

    return "";
  }

  function hydrate(root) {
    if (!root) return;

    // 1. W02 Temperature & Top-P
    root.querySelectorAll('[data-sim="w02-temp"]').forEach(function (box) {
      const PRESETS = {
        daily: {
          prompt: '문장: "오늘 점심 메뉴로 가장 추천하는 건 ____"',
          tokens: [
            { text: "김치찌개", logit: 4.1 },
            { text: "비빔밥", logit: 3.1 },
            { text: "돈까스", logit: 2.3 },
            { text: "쌀국수", logit: 1.4 },
            { text: "타코", logit: 0.6 },
            { text: "망고빙수", logit: -0.6 }
          ]
        },
        code: {
          prompt: '문장: "HTML 버튼 클릭 이벤트를 연결하는 JS 메서드는 ____"',
          tokens: [
            { text: "addEventListener", logit: 4.3 },
            { text: "onclick", logit: 2.6 },
            { text: "onClick", logit: 1.7 },
            { text: "bindEvent", logit: 0.9 },
            { text: "attachHandler", logit: 0.2 },
            { text: "magicTrigger", logit: -0.5 }
          ]
        }
      };

      let curPreset = "daily";
      let currentDist = [];
      const tempIn = box.querySelector('[data-in="temp"]');
      const topPIn = box.querySelector('[data-in="topP"]');
      const promptLine = box.querySelector('[data-out="promptLine"]');
      const barsEl = box.querySelector('[data-out="probBars"]');
      const sampleOut = box.querySelector('[data-out="sampleText"]');
      const sampleBtn = box.querySelector('[data-act="sampleToken"]');
      const tabBtns = box.querySelectorAll("[data-preset]");

      function render() {
        const preset = PRESETS[curPreset];
        const T = Math.max(0.05, Number(tempIn.value));
        const topP = Number(topPIn.value);
        box.querySelector('[data-out="tempVal"]').textContent = T.toFixed(2);
        box.querySelector('[data-out="topPVal"]').textContent = topP.toFixed(2);
        promptLine.textContent = preset.prompt;

        const scaled = preset.tokens.map(function (t) { return Math.exp(t.logit / T); });
        const sum = scaled.reduce(function (a, b) { return a + b; }, 0);
        const probs = preset.tokens.map(function (t, i) { return { text: t.text, p: scaled[i] / sum }; });

        let cum = 0;
        currentDist = [];
        barsEl.innerHTML = probs.map(function (item, idx) {
          const included = idx === 0 || cum < topP;
          cum += item.p;
          if (included) currentDist.push(item);
          const pct = (item.p * 100).toFixed(1);
          return '<div class="prob-row' + (included ? "" : " is-outside") + '">' +
            "<span>" + escapeHtml(item.text) + "</span>" +
            '<div class="prob-bar-bg"><div class="prob-bar-fill" style="width:' + pct + '%"></div></div>' +
            '<span class="mono" style="text-align:right;">' + pct + "%</span></div>";
        }).join("");
      }

      tabBtns.forEach(function (b) {
        b.addEventListener("click", function () {
          curPreset = b.getAttribute("data-preset");
          tabBtns.forEach(function (x) { x.classList.toggle("is-active", x === b); });
          sampleOut.textContent = "새 프리셋으로 바꿨어요! 다시 한 번 뽑아보세요.";
          render();
        });
      });
      tempIn.addEventListener("input", render);
      topPIn.addEventListener("input", render);
      sampleBtn.addEventListener("click", function () {
        const totalP = currentDist.reduce(function (a, b) { return a + b.p; }, 0);
        let r = Math.random() * totalP;
        let picked = currentDist[0];
        for (let i = 0; i < currentDist.length; i++) {
          r -= currentDist[i].p;
          if (r <= 0) { picked = currentDist[i]; break; }
        }
        sampleOut.innerHTML = '뽑힌 다음 말: <strong>"' + escapeHtml(picked.text) + '"</strong> (확률 ' + (picked.p * 100).toFixed(1) + "%)";
      });
      render();
    });

    // 2. W05 RCTCF Prompt Builder
    root.querySelectorAll('[data-sim="w05-prompt"]').forEach(function (box) {
      const JOBS = {
        mkt: {
          role: "[역할] 20~30대 직장인 공감을 잘하는 SNS 콘텐츠 에디터야.",
          context: "[맥락] 야근 없는 평일 저녁을 겨냥한 무설탕 허브티 신제품을 홍보해.",
          task: "[작업] 인스타그램 캡션 3개와 첫 줄 후킹 제목을 작성해 줘.",
          constraints: "[제약] '놓치지 마세요!'·느낌표 남발 금지, 각 120자 이내로 담백하게.",
          format: "[형식] 표 (버전 | 첫 줄 제목 | 본문 | 해시태그 3개)"
        },
        cs: {
          role: "[역할] 고객 감정을 먼저 어루만지는 10년 차 CS 팀장이야.",
          context: "[맥락] 택배사 지연으로 선물이 2일 늦게 도착해 고객이 크게 화가 났어.",
          task: "[작업] 진심 어린 사과 문자 초안 1통을 작성해 줘.",
          constraints: "[제약] 날씨·택배사 핑계 금지, 다음 주문 3,000원 쿠폰 지급 안내, 200자 이내.",
          format: "[형식] [사과 인사 → 보상 안내 → 재발 방지 약속] 3문단"
        },
        web: {
          role: "[역할] 비개발자에게 친절하게 설명하는 웹 프론트엔드 개발자야.",
          context: "[맥락] 설치 없는 단일 HTML 체크리스트 앱에 검색 기능을 붙이고 싶어.",
          task: "[작업] 제목과 본문에서 키워드를 실시간으로 찾는 검색 기능만 추가해 줘.",
          constraints: "[제약] 기존 색상·체크 저장 코드는 건드리지 말고, 결과 0건이면 초기화 버튼 표시.",
          format: "[형식] 바뀐 점 2줄 요약 후 코드 블록 제공"
        }
      };

      let curJob = "mkt";
      const tabBtns = box.querySelectorAll("[data-job]");
      const checkInputs = box.querySelectorAll("input[data-part]");
      const scoreLabel = box.querySelector('[data-out="scoreLabel"]');
      const scoreFill = box.querySelector('[data-out="scoreFill"]');
      const promptOut = box.querySelector('[data-out="promptOut"]');
      const aiOut = box.querySelector('[data-out="aiOut"]');
      const copyBtn = box.querySelector('[data-act="copyBuilt"]');
      let builtText = "";

      function render() {
        const job = JOBS[curJob];
        const lines = [];
        let count = 0;
        checkInputs.forEach(function (inp) {
          const on = inp.checked;
          inp.closest(".rctcf-chip").classList.toggle("is-on", on);
          if (on) {
            count++;
            lines.push(job[inp.getAttribute("data-part")]);
          }
        });

        const pct = count * 20;
        scoreLabel.textContent = "프롬프트 완성도 " + pct + "% (" + count + "/5 요소)";
        scoreFill.style.width = pct + "%";
        builtText = lines.length ? lines.join("\n") : "(체크박스를 1개 이상 켜 보세요!)";
        promptOut.textContent = builtText;

        if (count <= 1) {
          aiOut.textContent = "😵 너무 막연해요! AI가 뻔한 인사말과 두루뭉술한 긴 글을 써서 결국 직접 다시 고쳐야 합니다.";
        } else if (count <= 3) {
          aiOut.textContent = "🙂 방향은 맞지만, 금지 사항(제약)이나 원하는 모양(형식)이 빠져 2~3번 더 추가 수정을 시키게 됩니다.";
        } else if (count === 4) {
          aiOut.textContent = "👍 아주 훌륭해요! 거의 바로 쓸 수 있는 수준입니다. 마지막 1칸까지 채우면 복붙 컷!";
        } else {
          aiOut.textContent = "🎯 완벽해요! 뻔한 AI 말투는 싹 빠지고, 내가 원한 표·길이·톤으로 딱 한 번에 실무 투입 가능한 결과가 나옵니다.";
        }
      }

      tabBtns.forEach(function (b) {
        b.addEventListener("click", function () {
          curJob = b.getAttribute("data-job");
          tabBtns.forEach(function (x) { x.classList.toggle("is-active", x === b); });
          render();
        });
      });
      checkInputs.forEach(function (inp) { inp.addEventListener("change", render); });
      copyBtn.addEventListener("click", function () { copyText(builtText, copyBtn); });
      render();
    });

    // 3. W11 Design Tokens
    root.querySelectorAll('[data-sim="w11-tokens"]').forEach(function (box) {
      const lhIn = box.querySelector('[data-in="lh"]');
      const padIn = box.querySelector('[data-in="pad"]');
      const radIn = box.querySelector('[data-in="rad"]');
      const inkIn = box.querySelector('[data-in="ink"]');
      const card = box.querySelector('[data-out="previewCard"]');
      const body = box.querySelector('[data-out="previewBody"]');
      const badBtn = box.querySelector('[data-act="presetBad"]');
      const goodBtn = box.querySelector('[data-act="presetGood"]');

      function render() {
        const parts = inkIn.value.split("|");
        box.querySelector('[data-out="lhVal"]').textContent = Number(lhIn.value).toFixed(2);
        box.querySelector('[data-out="padVal"]').textContent = padIn.value + "px";
        box.querySelector('[data-out="radVal"]').textContent = radIn.value + "px";
        box.querySelector('[data-out="contrastBadge"]').textContent = parts[1];
        card.style.padding = padIn.value + "px";
        card.style.borderRadius = radIn.value + "px";
        body.style.lineHeight = lhIn.value;
        body.style.color = parts[0];
      }

      badBtn.addEventListener("click", function () {
        lhIn.value = "1.15";
        padIn.value = "6";
        radIn.value = "0";
        inkIn.selectedIndex = 0;
        render();
      });
      goodBtn.addEventListener("click", function () {
        lhIn.value = "1.70";
        padIn.value = "22";
        radIn.value = "10";
        inkIn.selectedIndex = 2;
        render();
      });
      [lhIn, padIn, radIn, inkIn].forEach(function (el) {
        el.addEventListener("input", render);
        el.addEventListener("change", render);
      });
      render();
    });

    // 4. W12 Layout & min-width: 0
    root.querySelectorAll('[data-sim="w12-layout"]').forEach(function (box) {
      const modeIn = box.querySelector('[data-in="mode"]');
      const gapIn = box.querySelector('[data-in="gap"]');
      const mwIn = box.querySelector('[data-in="mw"]');
      const wrap = box.querySelector('[data-out="layoutWrap"]');
      const main = box.querySelector('[data-out="layoutMain"]');
      const hint = box.querySelector('[data-out="layoutHint"]');

      function render() {
        const mode = modeIn.value;
        const gap = gapIn.value;
        const mwOn = mwIn.value === "on";
        box.querySelector('[data-out="gapVal"]').textContent = gap + "px";
        box.querySelector('[data-out="mwVal"]').textContent = mwOn ? "ON (안전)" : "OFF (넘침!)";
        wrap.style.gap = gap + "px";
        if (mode === "flex") {
          wrap.style.display = "flex";
          wrap.style.gridTemplateColumns = "";
        } else {
          wrap.style.display = "grid";
          wrap.style.gridTemplateColumns = mwOn ? "88px minmax(0, 1fr)" : "88px 1fr";
        }
        main.style.minWidth = mwOn ? "0" : "auto";
        if (mwOn) {
          hint.style.color = "var(--ok-ink)";
          hint.textContent = "✓ 안전: 긴 주소가 점선 테두리 밖으로 나가지 않고 검은 상자 안에서만 가로 스크롤됩니다.";
        } else {
          hint.style.color = "var(--err-ink)";
          hint.textContent = "⚠ 버그 재현: 안전핀을 끄자 긴 주소 때문에 상자가 오른쪽 테두리를 뚫고 밀려났습니다! 스마트폰에선 화면 전체가 덜렁거려요.";
        }
      }

      [modeIn, gapIn, mwIn].forEach(function (el) {
        el.addEventListener("input", render);
        el.addEventListener("change", render);
      });
      render();
    });

    // 5. W13 Restaurant API Simulator
    root.querySelectorAll('[data-sim="w13-api"]').forEach(function (box) {
      const SCENARIOS = {
        list: {
          ok: true,
          status: "200 OK — 주문 성공! 메모 목록을 받아왔습니다.",
          desc: "홀(화면)이 '메모 목록 보여줘(GET)'라고 주문하자, 주방(서버)이 창고(DB)에서 2건을 꺼내 안전하게 건넸습니다.",
          front: "GET 요청 전송",
          server: "확인 통과 → 조회",
          db: "2건 꺼내줌 ✓",
          hits: ["front", "server", "db"],
          errNode: "",
          req: "GET /api/notes\nHeader: Authorization: Bearer eyJ...",
          res: 'HTTP 200 OK\n[\n  { "id": 1, "content": "장보기" },\n  { "id": 2, "content": "회의 준비" }\n]'
        },
        create: {
          ok: true,
          status: "201 Created — 새 메모가 창고(DB)에 안전하게 저장되었습니다!",
          desc: "새로 등록할 땐 `POST` 메서드를 씁니다. 주방이 내용에 문제없는지 검사한 뒤 DB에 새 번호표(id: 3)를 붙여 보관했습니다.",
          front: "새 메모 JSON 전송",
          server: "빈칸 검사 통과",
          db: "id:3 새로 저장 ✓",
          hits: ["front", "server", "db"],
          errNode: "",
          req: 'POST /api/notes\nBody: { "content": "발표 연습하기" }',
          res: 'HTTP 201 Created\n{\n  "id": 3,\n  "content": "발표 연습하기"\n}'
        },
        bad: {
          ok: false,
          status: "400 Bad Request — 주문서 누락! 주방 입구에서 막았습니다.",
          desc: "내용을 빈칸으로 보냈더니 주방(서버)이 창고(DB)를 열지도 않고 '내용을 써주세요'라며 400으로 돌려보냈습니다. DB가 깨끗하게 지켜졌어요!",
          front: "빈 내용 전송",
          server: "✕ 빈칸 발견! 차단",
          db: "호출 안 됨 (보호)",
          hits: ["front"],
          errNode: "server",
          req: 'POST /api/notes\nBody: { "content": "   " }',
          res: 'HTTP 400 Bad Request\n{\n  "error": "EMPTY_CONTENT",\n  "message": "내용을 입력해 주세요."\n}'
        },
        unauth: {
          ok: false,
          status: "401 Unauthorized — 회원증(로그인)이 없어 입장 거부!",
          desc: "로그인 표식(토큰) 없이 비공개 메모를 요청해 주방 입구에서 정중히 돌려보냈습니다. 남의 정보를 지키는 핵심 방어선입니다.",
          front: "회원증 없이 요청",
          server: "✕ 로그인 확인 실패",
          db: "호출 안 됨 (보호)",
          hits: ["front"],
          errNode: "server",
          req: "GET /api/notes\n(Authorization 헤더 없음)",
          res: 'HTTP 401 Unauthorized\n{\n  "error": "LOGIN_REQUIRED",\n  "message": "먼저 로그인해 주세요."\n}'
        },
        notfound: {
          ok: false,
          status: "404 Not Found — 창고까지 찾아봤지만 999번 메모가 없습니다!",
          desc: "주방은 정상적으로 통과했지만 창고(DB)에 999번 메모가 존재하지 않아 '없음(404)'을 알려줬습니다.",
          front: "999번 메모 요청",
          server: "창고에 조회 전달",
          db: "✕ 999번 없음",
          hits: ["front", "server"],
          errNode: "db",
          req: "GET /api/notes/999\nHeader: Authorization: Bearer eyJ...",
          res: 'HTTP 404 Not Found\n{\n  "error": "NOT_FOUND",\n  "message": "해당 메모를 찾을 수 없습니다."\n}'
        }
      };

      const tabs = box.querySelectorAll("[data-sc]");
      const nFront = box.querySelector('[data-node="front"]');
      const nServer = box.querySelector('[data-node="server"]');
      const nDb = box.querySelector('[data-node="db"]');

      function render(key) {
        const s = SCENARIOS[key];
        [
          ["front", nFront, '[data-out="nFront"]', s.front],
          ["server", nServer, '[data-out="nServer"]', s.server],
          ["db", nDb, '[data-out="nDb"]', s.db]
        ].forEach(function (item) {
          item[1].classList.toggle("is-hit", s.hits.indexOf(item[0]) !== -1);
          item[1].classList.toggle("is-err", s.errNode === item[0]);
          box.querySelector(item[2]).textContent = item[3];
        });

        const line = box.querySelector('[data-out="statusLine"]');
        line.className = "api-status-line " + (s.ok ? "is-ok" : "is-err");
        line.textContent = s.status;
        box.querySelector('[data-out="easyDesc"]').textContent = s.desc;
        box.querySelector('[data-out="reqBox"]').textContent = s.req;
        box.querySelector('[data-out="resBox"]').textContent = s.res;
      }

      tabs.forEach(function (b) {
        b.addEventListener("click", function () {
          tabs.forEach(function (x) { x.classList.toggle("is-active", x === b); });
          render(b.getAttribute("data-sc"));
        });
      });
      render("list");
    });

    // 6. W14 RAG Chunking & Overlap
    root.querySelectorAll('[data-sim="w14-rag"]').forEach(function (box) {
      const DOCS = {
        hr: "연차 유급휴가는 최소 3일 전에 사내 시스템에서 신청하며 팀장 승인 후 확정됩니다. 경조사 휴가(본인 결혼 5일, 부모 상 5일)는 사유 발생일로부터 1개월 이내에 가족관계증명서를 인사팀에 제출해야 사용 가능합니다. 재택근무는 수습 종료 후 주 1회까지 사전 신청으로 이용할 수 있으며, 당일 급한 병가는 오전 9시 전 팀 메신저로 먼저 공유해 주세요.",
        tech: "RAG(검색 증강 생성)는 거대 언어 모델의 환각을 줄이기 위해 외부 지식 베이스에서 질문과 유사한 문서를 먼저 검색한 뒤 프롬프트에 주입하는 기법입니다. 긴 PDF 문서를 통째로 넣으면 토큰 한계를 초과하고 검색 정확도가 떨어지므로, 먼저 적절한 크기의 청크(Chunk)로 나눕니다. 이때 경계에서 문맥이 끊기지 않도록 앞뒤 글자를 겹쳐 자르는 오버랩 설정이 중요합니다."
      };

      let curDoc = "hr";
      const tabs = box.querySelectorAll("[data-doc]");
      const csIn = box.querySelector('[data-in="cs"]');
      const ovIn = box.querySelector('[data-in="ov"]');
      const grid = box.querySelector('[data-out="chunkGrid"]');
      const sumEl = box.querySelector('[data-out="chunkSummary"]');

      function render() {
        const text = DOCS[curDoc];
        const cs = Number(csIn.value);
        const ov = Math.min(Number(ovIn.value), cs - 15);
        box.querySelector('[data-out="csVal"]').textContent = cs + "자";
        box.querySelector('[data-out="ovVal"]').textContent = ov + "자";

        const step = Math.max(15, cs - ov);
        const chunks = [];
        for (let start = 0; start < text.length; start += step) {
          const end = Math.min(text.length, start + cs);
          chunks.push({ start: start, end: end, text: text.slice(start, end) });
          if (end >= text.length) break;
        }
        sumEl.textContent = "총 " + chunks.length + "개 조각 생성 (원문 " + text.length + "자 · 노란 밑줄 = 앞 조각과 겹치는 Overlap 구간)";
        grid.innerHTML = chunks.map(function (c, i) {
          const ovLen = i > 0 ? Math.min(ov, c.text.length) : 0;
          const head = ovLen > 0 ? '<span class="chunk-overlap">' + escapeHtml(c.text.slice(0, ovLen)) + "</span>" : "";
          const body = escapeHtml(c.text.slice(ovLen));
          return '<div class="chunk-card"><div class="chunk-meta"><span>Chunk #' + (i + 1) +
            "</span><span>" + c.start + "~" + c.end + "자 (" + c.text.length + "자)</span></div><div>" +
            head + body + "</div></div>";
        }).join("");
      }

      tabs.forEach(function (b) {
        b.addEventListener("click", function () {
          curDoc = b.getAttribute("data-doc");
          tabs.forEach(function (x) { x.classList.toggle("is-active", x === b); });
          render();
        });
      });
      csIn.addEventListener("input", render);
      ovIn.addEventListener("input", render);
      render();
    });
  }

  TB.simulators = {
    SIM_IDS: SIM_IDS,
    buildShell: buildShell,
    hydrate: hydrate
  };
})();
