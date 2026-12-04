# Living Spec: Developer Workspace Suite & Utilities

```mermaid
flowchart TD
    ROOT["Root Landing Hub (index.html)<br/>Developer Suite Launcher"]

    subgraph Tools ["Core Developer Tools (Active)"]
        PICKER["Color Picker (/picker/)<br/>100+ Palettes & Color Manager"]
        CLIP["Image Clip (/clip/)<br/>Capture, Crop & Image Editor"]
        PREVIEW["Markdown Preview (/preview/)<br/>2-Pane, Mermaid v11, 100 FIFO History"]
        JWT["JWT Inspector (/JWT/)<br/>Decode, Expiry, HMAC Verify, Base64/Epoch"]
        SHOWCASE3D["3D Rig Showcase (/3d/)<br/>Three.js Factory Live View & Rig Tester"]
        HTMLSHARE["HTML Share (/html/)<br/>Publish, Passcode Lock & Sandbox Viewer"]
    end

    subgraph Cloud ["Server History & HTML Sync (Netlify)"]
        HISTFN["Netlify Functions v2 (/api/histories*)<br/>x-admin-key Write Guard & CDN Cache"]
        BLOBS["Netlify Blobs (rig-code-histories)<br/>_index + code/:id + thumb/:id"]
        HTMLFN["Netlify Functions v2 (/api/html*)<br/>HISTORY_ADMIN_KEY + scrypt Passcode"]
        HTMLBLOBS["Netlify Blobs (published-html-pages)<br/>_index + page/:id"]
        HISTFN --> BLOBS
        HTMLFN --> HTMLBLOBS
    end

    subgraph Archived ["Archived / Disabled (URL Access Blocked)"]
        TRIP["_archive/trip/ (404 / Redirect Block)"]
        WG["_archive/wg/ (404 / Redirect Block)"]
    end

    ROOT -->|단축키 1 / Click| PICKER
    ROOT -->|단축키 2 / Click| CLIP
    ROOT -->|단축키 3 / Click| PREVIEW
    ROOT -->|단축키 4 / Click| JWT
    ROOT -->|단축키 5 / Click| SHOWCASE3D
    ROOT -->|단축키 6 / Click| HTMLSHARE
    SHOWCASE3D -.->|"수동 저장·공유(?id=)"| HISTFN
    HTMLSHARE -.->|"발행·삭제·잠금 해제(?t=)"| HTMLFN
```

---

## 1. 프로젝트 개요 & 통합 허브 구조

- **목적:** 번들러나 백엔드 서버 없이 브라우저에서 즉시 실행되는 경량 모던 웹 개발 유틸리티 스위트
- **배포:** Vercel, Netlify, GitHub Pages, 로컬 `file:///` 100% 호환 단일 정적 웹 구조
- **진입 경로:**
  1. `index.html` ➔ 통합 런처 대시보드 (5대 도구 안내 및 키보드 단축키 1~5 바로가기)
  2. `picker/index.html` ➔ 100개 이상의 체계적인 컬러 팔레트 관리자
  3. `clip/index.html` ➔ 웹 기반 이미지 크롭 & 클리핑 도구
  4. `preview/index.html` ➔ Linear/Notion 스타일 실시간 마크다운 & Mermaid v11 뷰어
  5. `JWT/index.html` ➔ 100% 로컬 JWT 디코더, 만료 시각 계산, HMAC 서명 검증 및 Base64/Epoch 보조 변환기
  6. `3d/index.html` ➔ `CustomVehicleRig` 협업 규약 기반 Three.js 3D 모델 라이브 쇼케이스 & 동작 검증기
  7. `html/index.html` ➔ Netlify Blobs 기반 HTML 코드 발행, 선택적 열람 암호 잠금 및 샌드박스 렌더링 뷰어 (`/html?t=`)
  8. `_archive/` ➔ 비활성화된 기존 프로젝트(`trip`, `wg`)를 안전하게 격리 보관 (URL 직접 접근 시 리다이렉트 및 404 차단)

---

## 2. 디자인 시스템 (Linear / Notion Dark Theme)

- **전체 배경:** `#1a1d24` (메인 셸)
- **패널 및 카드 표면:** `#1e212b` (미세 딥네이비 차콜)
- **보더 및 구분선:** `#2d313f` (1px 정돈된 보더)
- **타이포그래피:** Pretendard (UI), JetBrains Mono (코드)

---

## 3. 핵심 도구별 명세

### ① Markdown Preview (`preview/index.html`)

- **2-Pane Split View:** 좌우 드래그 리사이저(20%~80%) 및 에디터 접기/펼치기 토글 (단축키 `Ctrl + B` 지원)
- **공식 Mermaid v11 파이프라인:** markdownlivepreview.com 공식 스펙과 100% 일치하는 `<pre class="mermaid">` 및 비동기 렌더링, 클릭 시 전체화면 인스펙터 팝업 모달(5%~3,000% 마우스 휠 줌, 드래그 팬, 화면 맞춤 단축키 지원)
- **로컬 이력 & 간격 반복 복습 큐:** IndexedDB 기반 최대 1,000건 보관, 제목·본문·`#태그` 실시간 검색, `D+1 / D+3 / D+7 / D+30 / 졸업` 복습 스케줄링 및 GNB `복습 N` 배지 알림
- **학습 집중 모드 & 퀴즈 UI:** `뼈대만`(제목·인용구·Mermaid 중심 섹션 접기), `빈칸`(강조/인라인 코드 블러 테스트), `카드 뷰`(`##`/`---` 단위 쇼츠형 슬라이드 및 방향키 네비게이션), `<details>` 퀴즈 아코디언 스타일 및 TTS 접힌 정답 스포일러 방지
- **브라우저 AI(Gemini in Chrome) 프롬프트 프리셋 4종:** `개념 학습` · `PR/코드 분석` · `설계/아키텍처` · `트러블슈팅` 원클릭 복사 (열린 웹페이지 기준 즉시 실행 및 바깥 코드펜스 금지 지시 포함)
- **고해상도 캡처:** 2x Retina PNG 다운로드 및 클립보드 복사 (복습 액션 바는 캡처 영역 외부 분리)
- **코드 리가처 차단:** `!==`, `===` 등 프로그래밍 연산자 원본 1:1 보존

### ② Color Picker (`picker/index.html`)

- 100개 이상의 정돈된 디자인 시스템 컬러 팔레트 라이브러리
- HEX/RGB/HSL 색상 조회 및 원클릭 클립보드 복사

### ③ Image Clip (`clip/index.html`)

- 브라우저 기반 이미지 자르기, 영역 캡처 및 편집 최적화

### ④ JWT Inspector (`JWT/index.html`)

- `Bearer ` 접두사 자동 제거 및 Header/Payload/Signature 3-Part 색상 분리
- UTF-8(한글 클레임) 안전 Base64URL 디코딩, JSON 하이라이팅 및 표준 클레임 설명
- `iat`/`exp`/`nbf` 로컬 시각(KST) 자동 변환 및 실시간 만료 카운트다운
- Web Crypto API 기반 로컬 HMAC(`HS256`/`HS384`/`HS512`) 서명 검증
- 보조 탭: `Base64 / URL` 인코더·디코더, `Epoch Time` 변환기

### ⑤ 3D Rig Showcase (`3d/index.html`)

- **2-Pane Split View:** 좌측 `createXxx3D()` 에디터(20%~80% 리사이저, `Ctrl+B` 접기/펼치기) + 우측 Three.js r147 UMD 쇼케이스 뷰포트 (`file:///` 100% 호환)
- **경량 TS→JS 전처리기:** `import`/`export`/`interface`/변수·파라미터·리턴 타입 어노테이션을 스트리핑해 무빌드 환경에서 `CustomVehicleRig` TS 코드 즉시 실행
- **6방향 + Iso 카메라 & 규약 HUD:** `OrbitControls` 회전, `Front(+Z)`/`Back(-Z)`/`Left`/`Right`/`Top`/`Bottom`/`Iso` 전환, 치수(`W×H×D`), 바닥 접촉(`y=0`) 오차 검사, 폴리곤 수 표시
- **Rig 라이브 테스터:** `wheels` 구름 회전, `frontSteerPivots` 조향 슬라이더(`-35°~+35°`), `headlightMat`/`taillightMat` 점등·브레이크 테스트, 주간/야간 조명, 턴테이블, PNG 캡처
- **하이브리드 모델 이력 (Netlify Blobs 서버 수동 저장 + IndexedDB 자동 백업, 최대 1,000건):**
  - 로컬 자동 누적(`IndexedDB` 1.4초 디바운스·3분 내 동일 제목 병합, API 호출 0회) + `[💾 저장]` 클릭 시에만 `POST /api/histories` 수동 서버 저장 (`rig-code-histories` 스토어에 `_index` / `code/:id` / `thumb/:id` 분리 보관 및 `Netlify-CDN-Cache-Control` 장기 캐시)
  - `codeHash` 대조로 헤더(`+N`) 및 로컬 백업 탭에서 `저장할 내용 N건` 실시간 표시, 20건 청크 일괄 업로드(`POST /api/histories/import`) 및 단건 업로드 지원
  - 공유 링크(`🔗`, `/3d/?id=<id>`)로 키 없이 열람 가능(서버 이력 클릭 시 주소창 `?id=<id>` 자동 분기, 공유 URL 진입 시 에디터 자동 접힘·모바일 3D View 기본 전환·턴테이블 자동 회전), `HISTORY_ADMIN_KEY` 설정 시 쓰기/삭제 `x-admin-key` 인증 및 `file:///`·오프라인 환경 IndexedDB 폴백 지원
- **시승 테스트 세트장 (`3d/drive.js`):** 코드 주석 스펙(크루즈/부스트 km/h, `ev`/`sport`/`car` 사운드) 파싱 연동, 시작 전 트랙(`아스팔트` / `오프로드` 램프·요철) 및 모바일 가상 패드(`A안` 통합 스틱 / `B안` 레이싱 패드) 사전 선택, PC(`방향키`·`Shift`·`Space`·`B`) 및 멀티터치 주행·바퀴 구름·조향·제동등 실시간 검증

### ⑥ HTML Share (`html/index.html` + `netlify/functions/html.mjs`)

- **발행·목록·삭제 보호:** 기존 `HISTORY_ADMIN_KEY`(`x-admin-key` 헤더, fail-closed) 검증 통과 시에만 HTML 발행(`POST /api/html`), 목록 조회(`GET /api/html`), 삭제(`DELETE /api/html/:id`) 허용
- **URL 커스텀 & 선택적 열람 암호:** `t` 슬러그(예: `something.html`) 직접 지정 또는 랜덤 ID 자동 생성, 선택적 열람 암호(설정 시 최소 6자 이상, `scrypt` + 랜덤 salt 해싱, 실패 시 지연 응답)
- **FAKE 4자리 PIN 잠금 UI & 브라우저 기억:** 겉보기 4자리 PIN 입력창 UI(실제 6자 이상 지원 및 Enter/열기 제출), `"이 브라우저에 암호 저장"` 체크 시 `localStorage`(`html_share_pass:<id>`) 저장 및 재방문 자동 열람
- **격리 렌더링:** `<iframe sandbox="allow-scripts">` (`allow-same-origin` 미포함) + `srcdoc`으로 메인 도메인 스토리지/쿠키 접근 차단

---

## 4. Changelog

### [2026-12-04] HTML Share (`/html/`) 발행·공유·암호 잠금·샌드박스 뷰어 구축

- **요약:** HTML 코드를 입력해 공유 URL(`/html?t=...`)을 발행하고, `HISTORY_ADMIN_KEY` 기반 발행·삭제 권한 제어와 선택적 문서별 열람 암호(6자 이상, FAKE 4자리 PIN UI, `localStorage` 자동 열람), `<iframe sandbox="allow-scripts">` 격리 렌더링을 구현.
- **주요 변경:**
  - `netlify/functions/html.mjs` 신규 생성: `@netlify/blobs`(`published-html-pages`) 기반 `/api/html*` 엔드포인트, fail-closed `HISTORY_ADMIN_KEY` 검증, `scrypt` + `timingSafeEqual` 문서 암호 검증.
  - `html/index.html` 신규 생성: `?t=` 유무에 따른 스튜디오/뷰어 자동 분기, FAKE 4자리 PIN UI + 로컬 암호 저장, 관리자 목록/삭제 기능.
  - `index.html`: 6번 카드 `HTML Share` 추가 및 단축키 `6` 연동.

```diff
+ netlify/functions/html.mjs (/api/html, /api/html/:id, /api/html/:id/unlock)
+ html/index.html (발행 스튜디오, 관리 목록/삭제, FAKE 4자리 잠금 UI, sandbox="allow-scripts" 뷰어)
~ index.html: 6번 HTML Share 카드 및 단축키 [6] 추가
```

### [2026-12-01] Markdown Preview 학습·복습 고도화 4종 통합 및 Gemini in Chrome 프롬프트 최적화

- **요약:** `/preview`를 단순 뷰어에서 능동 학습·장기 기억 도구로 확장 — 뼈대만/빈칸 테스트 모드, `<details>` 퀴즈 아코디언, 카드 슬라이드(쇼츠) 모달, 간격 반복 복습 큐(`D+1·3·7·30·졸업`) + 이력 검색/`#태그` 필터, 그리고 Gemini in Chrome 바로 붙여넣기 호환 4종 프롬프트 프리셋을 통합.
- **주요 변경:**
  - `preview/index.html`: `PROMPT_PRESETS` 4종(`study`/`pr`/`arch`/`debug`) 드롭다운화 및 브라우저 AI 열린 탭 자동 인식·외부 코드블록 래핑 방지 지시 추가.
  - `preview/index.html`: 프리뷰 서브헤더 `뼈대만`/`빈칸`/`카드 뷰` 토글, `#modal-card-slide`(방향키 `←`/`→`/`ESC` 및 Mermaid 인스펙터 연동), `<details>` 다크 아코디언 CSS, TTS `details:not([open])` 스포일러 방지 적용.
  - `preview/index.html`: `IndexedDB` 이력에 `tags`/`reviewStage`/`nextReviewAt` 메타데이터 추가, 캡처 영역 외부 `#review-action-bar`, GNB `#badge-review-due`, 이력 모달 실시간 검색 및 필터 탭(`전체`/`복습`/`졸업`)·태그 바 구현.

```diff
+ preview/index.html: PROMPT_PRESETS(4종, Gemini in Chrome 최적화), #btn-study-outline, #btn-study-cloze, #modal-card-slide
+ preview/index.html: #review-action-bar(D+1/3/7/30/졸업), #badge-review-due, #history-search-input, #history-tag-bar
~ preview/index.html: selectHistoryItem() 복습 일정 보존, extractTtsItems() 접힌 <details> 제외
```

### [2026-12-01] Markdown Preview 4단계 학습용 AI 프롬프트 원클릭 복사 버튼 추가

- **요약:** `/preview` 상단 GNB에 현재 에디터 내용을 덮어쓰지 않고 4단계 마크다운 학습 프롬프트(ELI5, Mermaid, 기술 명세, `<details>` 셀프 퀴즈)를 클립보드로 즉시 복사하는 버튼 추가.
- **주요 변경:**
  - `preview/index.html`: 상단 GNB `#btn-copy-prompt` (`학습 프롬프트`) 버튼 추가 및 `STUDY_PROMPT_TEMPLATE` 배열 병합 문자열, Clipboard API(`execCommand` 폴백 포함) + 1.8초 체크 피드백 핸들러 구현.

```diff
+ preview/index.html: #btn-copy-prompt 버튼 추가 및 STUDY_PROMPT_TEMPLATE 원클릭 클립보드 복사 핸들러 구현
```

### [2026-11-23] 3D Rig Showcase 서버 이력 URL 분기(`?id=`) 및 공유 진입 프리뷰 최적화

- **요약:** 서버 저장 이력 클릭 시 주소창을 `?id=<id>`로 자동 분기해 주소창 복사만으로 공유 가능하게 하고, 공유 URL 진입 시 데스크톱 에디터 접힘·모바일 `3D View` 기본 전환·턴테이블 자동 회전을 적용.
- **주요 변경:**
  - `3d/index.html`: `pushNavLayer(layer, url)` 및 `syncModelQueryUrl(id)` 추가(서버 이력 클릭 시 `?id=<id>` 반영, 로컬 이력·프리셋 전환 시 `?id=` 제거).
  - `3d/index.html`: `setTurntable(enabled)`, `showSharedPreviewLayout()` 추가 및 `loadSharedModelFromQuery()` 성공 시 자동 호출.

```diff
+ 3d/index.html: pushNavLayer(layer, url), syncModelQueryUrl(id), setTurntable(enabled), showSharedPreviewLayout()
~ 3d/index.html: 서버 이력 클릭 시 ?id=<id> URL 분기 및 공유 진입 시 3D 뷰포트 단독 노출 + 턴테이블 자동 회전
```

### [2026-11-19] 3D Rig Showcase Netlify Blobs 하이브리드 이력 저장소 및 공유 링크 구축

- **요약:** Netlify 무료 티어(300 크레딧) 최적화를 위해 `IndexedDB` 자동 백업(서버 호출 0회)을 유지하면서 `[💾 저장]` 수동 서버 저장, `_index`·`code/`·`thumb/` 3분할 Blob 저장, `codeHash` 기반 `저장할 내용 N건` 동기화 카운트/일괄 업로드, `?id=...` 공유 링크 열람을 구현.
- **주요 변경:**
  - `netlify/functions/histories.mjs`, `netlify.toml`, `package.json`, `.gitignore` 신규 생성 (`@netlify/blobs`, Functions v2 라우팅, `HISTORY_ADMIN_KEY` 검증, `POST /api/histories/import` 배치 업로드).
  - `3d/index.html`: 헤더 미저장 뱃지(`+N`), 이력 모달 2-탭(`☁️ 서버 이력` / `💻 로컬 백업`), 동기화 상태 바, 카드 공유 링크(`🔗`) 및 단건 업로드(`☁️`), `#modal-admin-key` 인증 UI, `?id=` 초기 로드 추가.

```diff
+ package.json, netlify.toml, .gitignore (@netlify/blobs 의존성 및 Functions v2 환경 구성)
+ netlify/functions/histories.mjs (_index / code/:id / thumb/:id 분리 저장, import 배치, x-admin-key 보호)
~ 3d/index.html: 하이브리드 이력(서버 수동 + IndexedDB 자동 백업), 저장할 내용 N건 비교/업로드, ?id= 공유 열람
```

### [2026-11-18] 3D Rig Showcase 기본 프리셋에 체코 프라하 트램(`createCzechTram3D`) 추가

- **요약:** `3d/index.html` 프리셋 선택기(`#preset-select`)에 `🚋 체코 프라하 트램 (Tatra T3)`(`createCzechTram3D`, 크루즈 55 / 부스트 85 km/h, `ev` 사운드) 샘플 모델을 추가.
- **주요 변경:**
  - `3d/index.html`: `#preset-select` 및 `PRESETS.tram` 추가.

```diff
+ 3d/index.html: PRESETS.tram (🚋 체코 프라하 트램 Tatra T3) 프리셋 등록
```

### [2026-11-18] 3D Rig Showcase 모바일 헤더 2단 분리 및 뷰포트 오버레이 겹침 해결

- **요약:** 좁은 모바일 화면에서 상단 헤더·에디터 서브헤더 버튼이 줄바꿈/잘림으로 깨지던 문제와 3D 뷰포트 카메라 바·치수 HUD 겹침을, 헤더 2단 반응형 배치(`Code|3D View` + `#preset-select` 2행 분리) 및 뷰포트 컨트롤 가로 스크롤화로 해결.
- **주요 변경:**
  - `3d/index.html`: `<header>` 모바일 2행 분리(`flex-wrap md:flex-nowrap`), 에디터 서브헤더 축약, `#showcase-cam-bar` 및 `#showcase-bottom-dock` 가로 스크롤 처리, `#showcase-metrics-hud` 모바일 `top-12` 배치, `#drive-hud` 상단 컴팩트화.

```diff
~ 3d/index.html: 모바일 2단 헤더(1행 액션 / 2행 탭+프리셋) 및 뷰포트 HUD 겹침 방지
```

### [2026-11-18] 3D Rig Showcase 기본 프리셋에 부가티 미스트랄(`createBugatti3D`) 및 슈퍼카 사운드 연동

- **요약:** `3d/index.html` 프리셋 선택기에 `🏎️ 부가티 미스트랄`(`createBugatti3D`, 크루즈 110 / 부스트 220 km/h)을 추가하고, `3d/drive.js` 사운드 파서가 `슈퍼카(supercar)`를 `sport` 프로파일로 매핑하도록 보완.
- **주요 변경:**
  - `3d/index.html`: `#preset-select` 및 `PRESETS.bugatti` 추가.
  - `3d/drive.js`: `parseVehicleSpec`에서 `super`/`슈퍼` 키워드 → `sport` 사운드 매핑 추가.

```diff
+ 3d/index.html: PRESETS.bugatti (🏎️ 부가티 미스트랄) 프리셋 등록
~ 3d/drive.js: supercar/슈퍼카 사운드 매핑 추가
```

### [2026-11-18] 3D Rig Showcase 기본 프리셋에 경운기(`createCultivator3D`) 및 디젤 사운드 추가

- **요약:** `3d/index.html` 프리셋 선택기에 `🚜 경운기`(`createCultivator3D`, 크루즈 28 / 부스트 48 km/h)를 추가하고, `3d/drive.js`에 `diesel`(디젤 엔진) 주행음 합성 프로파일을 연동.
- **주요 변경:**
  - `3d/index.html`: `#preset-select` 및 `PRESETS.cultivator` 추가.
  - `3d/drive.js`: `parseVehicleSpec` 및 `DriveAudioSynth`에 `diesel` 사운드 지원 추가.

```diff
+ 3d/index.html: PRESETS.cultivator (🚜 경운기) 프리셋 등록
+ 3d/drive.js: diesel 사운드 파싱 및 저음 단기통 디젤 합성음 추가
```

### [2026-11-18] 3D Rig Showcase 시승 테스트 세트장(`🏁 시승하기`) 구축

- **요약:** `3d/drive.js`를 추가해 렌더링된 3D 모델과 주석 스펙(속도·사운드) 그대로 아스팔트/오프로드 세트장에서 직접 주행·점프·경적 테스트를 수행할 수 있도록 확장.
- **주요 변경:**
  - `3d/drive.js` 신규 생성: `parseVehicleSpec`, Web Audio 합성기(`ev`/`sport`/`car` + 경적), `아스팔트`(차선·슬라럼 콘) / `오프로드`(잔디·요철·점프 램프 2개) 씬 및 차량 물리·체이스/휠/탑다운 카메라 구현.
  - `3d/index.html`: 상단 `🏁 시승하기` 버튼, 사전 설정 모달(`#modal-drive-setup`: 트랙·모바일 A/B안 선택), 주행 HUD 속도계 및 멀티터치 가상 조이스틱/버튼 바인딩 추가.

```diff
+ 3d/drive.js: DriveSession, 아스팔트/오프로드 세트장, Web Audio 합성기, 스펙 파서
~ 3d/index.html: #modal-drive-setup, #drive-hud, 모바일 A/B안 가상 조이스틱·버튼 연동
```

### [2026-11-18] 3D Rig Showcase 기본 사이버트럭 프리셋 고도화

- **요약:** `3d/index.html`의 초기 하드코딩 프리셋(`PRESETS.cybertruck`)을 28-step 곡면 라운드 노즈·일체형 DRL·파노라믹 루프 글래스·적재함 베드·도어 심·삼각 사이드 미러·7스포크 에어로 휠 커버 버전으로 교체.
- **주요 변경:**
  - `3d/index.html`: `PRESETS.cybertruck` 업데이트 (`getFrontBowOffset`, `steps: 28` 곡면 보정, 통유리/천장/후면/2분할 측면 유리, 7스포크 윙 커버).

```diff
~ 3d/index.html: PRESETS.cybertruck 고도화 모델로 교체
```

### [2026-11-18] 3D Rig Showcase IndexedDB 1,000건 히스토리 및 썸네일 미리보기 추가

- **요약:** `RigShowcaseDB` IndexedDB에 최대 1,000건의 3D 모델 코드와 `240×150` WebGL 캔버스 썸네일·치수·폴리곤 수를 증분 저장(`put`/`delete`)하고, 검색 가능한 카드 모달에서 이전 모델을 즉시 복원할 수 있도록 확장.
- **주요 변경:**
  - `3d/index.html` 헤더에 `이력` 버튼(카운트 뱃지) 및 `💾 저장` 버튼 추가, `#modal-history` 썸네일 카드 모달 구현.
  - 렌더링 성공 시(`lastRenderOk`)만 디바운스 자동 저장(`scheduleHistoryAutoSave`), `captureThumbnailDataUrl()`로 경량 JPEG 썸네일 생성.

```diff
+ 3d/index.html: RigShowcaseDB(IndexedDB, 1,000 FIFO), 240x150 JPEG 썸네일 캡처, #modal-history 검색/복원/삭제 모달
```

### [2026-11-18] 5번 유틸리티 `3D Rig Showcase` (`/3d/`) 신규 구축 및 런처 단축키 `5` 연동

- **요약:** `CustomVehicleRig` 협업 규약(`+Z` 전방, `y=0` 지면, `wheels`/`frontSteerPivots`/`headlightMat`/`taillightMat`)에 맞춘 Three.js 팩토리 함수 코드를 붙여넣으면 즉시 3D 모델링과 6방향 회전·조향·조명 검증을 수행할 수 있는 `3d/index.html` 구축 및 루트 런처 연동.
- **주요 변경:**
  - `3d/index.html` 신규 생성 (경량 TS 스트리퍼, Cybertruck/Roadster/Empty 프리셋, 6방향 카메라 프리셋, `y=0` 바닥 및 `+Z FRONT` 가이드, Rig 동작 테스터, PNG 저장).
  - `index.html` 카드 그리드를 `xl:grid-cols-5`로 확장하고 단축키 `5` ➔ `./3d/` 연결.

```diff
+ 3d/index.html (2-Pane Three.js CustomVehicleRig Live Showcase & Tester)
+ index.html: <a href="./3d/"> (단축키 [5])
```

- **요약:** 100% 로컬 브라우저 환경에서 외부 통신 없이 JWT 토큰을 즉시 해부(Header/Payload/만료 시각/HMAC 서명 검증)하고 Base64·URL·Epoch 시간 변환까지 지원하는 `JWT/index.html` 추가 및 루트 `index.html` 런처 연동.
- **주요 변경:**
  - `JWT/index.html` 신규 생성 (Option A: JWT 집중형 2-Pane UI + Base64/URL, Epoch Time 보조 탭).
  - `index.html` 카드 그리드를 4열(`lg:grid-cols-4`)로 확장하고 단축키 `4` ➔ `./JWT/` 연결.

```diff
+ JWT/index.html (JWT Inspector + Web Crypto HMAC Verify + Base64/URL + Epoch)
+ index.html: <a href="./JWT/"> (단축키 [4])
```

### [2026-11-17] 볼드 닫는 기호(`**`) 직후 콜론(`:`) 결합 시 프리뷰 볼드 풀림 버그 수정

- **요약:** `**선택 취소 불가**:`처럼 볼드 닫는 기호(`**`) 바로 뒤에 콜론(`:`)이 붙어 `marked` 파서에서 볼드가 해제되던 문제를, 전처리 임시 접합 토큰 치환 및 파싱 직후 원복 파이프라인으로 해결하여 프리뷰에 불필요한 공백 없이 원본 표기 그대로 볼드 렌더링되도록 개선.
- **주요 변경:**
  - `preprocessMarkdownEmphasis(md, colonJoinToken)`에 `3-1` 규칙 추가: `**...**:` 패턴을 `**...** %%MDCOLONJOIN%%:` 형태로 임시 분리.
  - `renderMarkdown()`에서 입력 본문과 충돌하지 않는 `colonJoinToken`을 생성해 전달하고, `marked.parse()` 직후 `</strong> ${colonJoinToken}:` → `</strong>:`(및 미소비 토큰 ` ${colonJoinToken}:` → `:`)로 복원.

```diff
- const normalizedMarkdown = preprocessMarkdownEmphasis(rawMarkdown);
- const parsedHtml = marked.parse(normalizedMarkdown);
+ fixed = fixed.replace(/(\*\*[^\*\s\r\n][^\*\r\n]*?\*\*):/g, (match, p1) => `${p1} ${colonJoinToken}:`);
+ const parsedHtml = marked.parse(normalizedMarkdown)
+   .replaceAll(`</strong> ${colonJoinToken}:`, "</strong>:")
+   .replaceAll(` ${colonJoinToken}:`, ":");
```

### [2026-11-16] Mermaid 확대 뷰어 모달 SVG 0×0 붕괴 버그 수정 및 초장형 다이어그램 배율 최적화

- **요약:** Mermaid v11이 `width="100%"` + `viewBox`만 생성하는 SVG가 확대 모달의 Flexbox(`#mermaid-viewer-stage`) 안에서 CSS `width: auto !important; height: auto !important;`와 충돌해 `0px × 0px`로 붕괴하던 문제를 해결하고, 가로/세로로 매우 긴 다이어그램도 한눈에 맞춰지고 자유롭게 확대/축소되도록 최소 줌 하한을 `5%`로 완화.
- **주요 변경:**
  - `#mermaid-viewer-stage svg`에서 `width: auto !important; height: auto !important;` 제거 및 스테이지에 `shrink-0` 적용.
  - `getMermaidSvgSize()` 헬퍼 도입: `viewBox` → 픽셀 속성 → 원본 `getBoundingClientRect()` → `getBBox()` 순으로 원본 크기를 안전하게 추출해 `openMermaidViewer()`에서 인라인 픽셀 `width`/`height` 명시.
  - `setMermaidZoom()` 및 `fitMermaidToScreen()` 최소 배율 하한을 `0.05`(5%)로 낮추고, `Math.floor(fitScale * 100) / 100`으로 잘림 없는 화면맞춤 계산 적용.

```diff
- #mermaid-viewer-stage svg { height: auto !important; width: auto !important; }
+ /* openMermaidViewer()에서 viewBox 기반 픽셀 width/height 직접 주입 + stage shrink-0 */
- const clampedZoom = Math.min(Math.max(nextZoom, 0.2), 30.0);
+ const clampedZoom = Math.min(Math.max(nextZoom, 0.05), 30.0);
```

### [2026-11-12] Mermaid 다이어그램 원클릭 전체화면 줌/팬(Inspector) 모달 도입

- **요약:** 다이어그램이 복잡하거나 가로로 길어서 글씨를 읽기 어려운 경우, 다이어그램을 클릭하면 즉시 전체화면 인스펙터 팝업 모달이 열려 최대 3,000%(30배)까지 원하는 특정 영역을 초고배율로 확대하고 마우스 커서 위치를 기준으로 직관적으로 줌/팬(Pan)할 수 있는 대화형 뷰어 기능 추가.
- **주요 변경:**
  - `#modal-mermaid-viewer` 전체화면 팝업 추가: 마우스 커서 중심 휠 줌(20%~3,000%), 드래그 팬, 100% 원본 리셋, 화면 맞춤(Fit to screen), ESC 및 단축키(+/-) 바인딩.
  - 인스펙터 스테이지 내 SVG의 `max-width: 100%` 제약을 해제하여 가로로 긴 타임라인 다이어그램도 글자/노드 단위로 화면 가득 확대 가능.
  - 프리뷰 내 Mermaid 다이어그램 호버 시 `확대 뷰어` 뱃지 노출 및 커서 피드백 제공.
  - SVG 내부 링크/버튼과 충돌하지 않도록 인터랙션 격리 처리.

### [2026-11-12] 한국어 마크다운 강조(Intra-word emphasis 및 Flanking 공백) 자동 교정 파이프라인 추가

- **요약:** CommonMark 명세로 인해 `**텍스트**조사` 형태로 붙거나 `** 텍스트 **`, `**텍스트 **`처럼 볼드 기호 안쪽에 공백이 포함되어 볼드가 풀리던 문제를 해결하기 위해, `marked.parse()` 직전에 코드 블록을 안전하게 보호하고 강조 태그 내부 공백 트림 및 단어 경계 공백을 자동 보정하는 전처리 함수(`preprocessMarkdownEmphasis`) 도입.
- **주요 변경:**
  - `preview/index.html` 내 `renderMarkdown` 진입 시 `preprocessMarkdownEmphasis` 호출.
  - `** 텍스트 **` 또는 `**텍스트 **`처럼 안쪽에 공백이 들어간 비표준 볼드 문법 트림 보정.
  - `**메타**:`처럼 콜론 등의 인접 기호가 붙을 때도 안전하게 볼드 태그를 보존하고 try-catch 폴백 방어 처리.
  - 코드 블록(```) 및 인라인 코드(`)를 임시 토큰으로 보관 후 복원하여 코드 내 기호 왜곡 방지.

### [2026-11-11] 새 문서(+) 원클릭 작성 버튼 및 모바일 헤더 겹침·표(Table) 가로 스크롤 최적화

- **요약:** 현재 작업본을 IndexedDB에 즉시 보관하고 빈 에디터로 전환하는 `+ 새 문서` 버튼 추가, 모바일 화면에서 상단 툴바가 2줄로 꺾여 아래 서브헤더를 덮치던 버그 수정, 그리고 프리뷰 내 테이블이 화면 폭보다 넓을 때 자연스럽게 넘겨볼 수 있는 가로 스크롤 래퍼 및 가독성 최적화 적용.
- **주요 변경:**
  - 상단 툴바에 `#btn-new-doc` 추가 (클릭 시 기존 문서 이력 저장 -> 에디터 초기화 -> 모바일 탭 Editor 자동 전환 -> 포커스).
  - 모바일(<768px)에서 데스크톱 전용 접기 버튼(`<<`)을 숨김(`hidden md:flex`) 및 로고 텍스트를 컴팩트화하여 헤더 2줄 꺾임 및 요소 겹침 완전 해결.
  - 마크다운 파싱 시 테이블을 `.table-responsive-wrapper`(`overflow-x: auto`)로 자동 감싸고, 테이블 셀의 텍스트 줄바꿈(`nowrap`)을 보존하여 시원하고 가독성 높은 가로 스크롤 뷰 구현.

### [2026-10-29] 리사이저 고스트 가이드(Deferred Ghost Mode) 리사이징 구현

- **요약:** 실시간 DOM 리사이징 중 발생하던 깜빡임과 닫힘 버그를 원천 차단하기 위해, 드래그 중에는 예상 위치 가이드 라인(Ghost Guide)만 이동하고 마우스를 놓았을 때 최종 위치로 스냅/확정되는 지연 리사이즈 모드 도입.
- **주요 변경:**
  - 드래그 중 DOM 리플로우 및 실시간 접힘 로직 비활성화, 고스트 라인 커서 추종 및 비율 뱃지 실시간 표시.
  - 좌측 끝(80px/12% 이하) 도달 시 고스트 라인이 붉은색(`놓으면 접힘`)으로 반응하며 피드백 제공.
  - 마우스를 놓는(`pointerup`) 순간 단 1회 최종 위치로 부드럽게 스냅 적용.

### [2026-10-29] 리사이저 드래그 접기/펼치기 UX 전면 개선 (깜빡임 루프 제거 & 부드러운 스냅)

- **요약:** 20% 하한 제한을 해제하여 에디터가 자연스럽게 10%까지 줄어들다 80px 이하에서 부드럽게 스냅 접히도록 개선하고, 접힌 상태에서 우측 드래그 시 즉시 펼쳐지는 무한 깜빡임 루프 버그 해결.
- **주요 변경:**
  - `setSplitRatio`의 고정 20% clamp 제거 (에디터가 더 좁은 폭까지 줄어들도록 허용).
  - 접힘/펼침 시 `transition: width 0.22s, opacity 0.22s` 부드러운 애니메이션 적용.
  - 접힌 상태에서 우측 드래그 시 `isEditorCollapsed = false`로 즉시 상태 전환하여 깜빡임 없이 마우스 위치를 1:1 추종하도록 개선.

### [2026-10-29] 리사이저 바 스마트 오토 접기/펼치기 제스처 구현

- **요약:** 최소 너비(15% 또는 100px) 이하로 좌측 드래그 시 에디터 자동 접힘 처리 및 접힌 상태에서 리사이저 클릭/우측 드래그 시 자동 펼침 제스처 추가.
- **주요 변경:**
  - `setEditorCollapse(true)` 시에도 리사이저 바를 좌측 끝에 유지하여 시각적 힌트 제공.
  - 마우스 드래그 임계값 감지(좌측 끝 도달 시 자동 접기, 접힌 상태에서 우측 드래그 시 자동 복귀) 및 단순 클릭 시 5:5 복귀 기능 탑재.

### [2026-11-06] 마크다운 이력 스토리지 IndexedDB 전환 및 보관 용량 확장(최대 1,000건)

- **요약:** 5MB 용량 한계가 있는 LocalStorage에서 브라우저 내장 IndexedDB 비동기 스토리지(`MarkdownStudioDB`)로 전환하여 최대 1,000건까지 대용량 마크다운 문서를 성능 저하 없이 영구 보관.
- **주요 변경:**
  - `openDB()`, `initHistoryStore()`, `saveHistoryList()` 등 초경량 Promise 기반 IndexedDB 래퍼 구현.
  - 최초 실행 시 기존 `LocalStorage`(`md_studio_history_v1`)에 보관되던 이력을 IndexedDB로 100% 무손실 자동 마이그레이션.
  - `MAX_HISTORY_ITEMS`를 100건에서 1,000건으로 10배 확장.
  - UI 툴팁 및 모달 풋터 안내 문구 갱신 (`최대 1,000건 (IndexedDB)`).

### [2026-11-06] 프리뷰 헤더 문서 제목 타이포그래피 강조 및 30종 고대비 비비드 랜덤 컬러 적용

- **요약:** PREVIEW 헤더의 문서 제목(`#preview-doc-title`) 폰트 크기를 키우고(`text-[13px] font-bold`), 다크 배경에 묻히지 않는 30가지 고대비 비비드 & 네온 팔레트에서 랜덤으로 색상이 부여되도록 시각적 강조 효과 확장.
- **주요 변경:**
  - `#preview-doc-title` 스타일을 `text-[13px] font-bold tracking-tight`로 격상.
  - 마크다운 파싱 시 제목이 변경되거나 최초 로드될 때마다 30종 비비드 컬러(시안, 민트, 라임, 오렌지, 앰버, 로즈, 바이올렛 등) 중 무작위 1개 색상을 인라인 컬러로 지정 (타이핑 시 깜빡임 방지 캐싱 유지).

### [2026-11-04] 에디터 접기/펼치기 Flexbox min-width 계산 충돌 버그 수정

- **요약:** 에디터 패널 접기/펼치기 토글 시 텍스트/아이콘 상태는 변경되지만 실제 UI가 접히거나 펴지지 않던 Flexbox `min-width: auto` 및 모바일 탭 상태 불일치 버그 해결.
- **주요 변경:**
  - `#pane-editor`에 `min-w-0 flex-shrink-0` 클래스 부여로 내부 텍스트 길이에 따른 강제 최소 너비 방어.
  - `setEditorCollapse()`에서 접힐 때 `minWidth = "0px"`, `flex = "0 0 0px"`, `pointerEvents = "none"`을 명시하여 완전한 0px 접힘 보장.
  - 모바일 해상도(<768px)에서는 split 너비 조절 대신 `mobileTabPreview`/`mobileTabEditor` 탭 전환을 직접 트리거하도록 안전 가드 추가.

### [2026-11-04] 에디터 및 프리뷰 서브헤더 문서 제목(H1) 표시 및 반응형 말줄임 처리

- **요약:** EDITOR 및 PREVIEW 패널 헤더 좌측 라벨 우측에 마크다운 첫 번째 `h1` 태그(또는 첫 줄 폴백)의 문서 제목을 실시간으로 표시하고, 공간 부족 시 자연스러운 말줄임(...)을 적용.
- **주요 변경:**
  - `#pane-editor` 및 `#pane-preview` 상단 바에 `#editor-doc-title`, `#preview-doc-title` 요소 추가.
  - 좌측 컨테이너에 `min-w-0 flex-1 mr-3`, 우측 정보 영역에 `flex-shrink-0`을 적용하여 화면이 좁아져도 우측 카운터가 밀려나지 않고 제목 텍스트만 `truncate` 처리되도록 개선.
  - 마크다운 파싱 시 `previewRender.querySelector('h1')`로 제목을 즉시 추출하여 실시간 연동.

### [2026-10-29] TTS 문장 중복 낭독 및 가비지 컬렉션(GC) 조기 수거 버그 픽스

- **요약:** Web 및 모바일 환경에서 음성 읽기 시 동일한 문장만 반복하거나 다음 문장으로 넘어가지 못하고 멈추던 가비지 컬렉션(GC) 및 부모/자식 요소 중복 수집 버그 수정.
- **주요 변경:**
  - `window.__activeTtsUtterance` 전역 바인딩으로 Chrome/WebKit의 `SpeechSynthesisUtterance` 조기 가비지 컬렉션 및 `onend` 소실 방어.
  - `blockquote` 및 `li` 내부 `p` 태그가 이중 수집되던 DOM 필터링 보강.
  - `cancel()` 비동기 큐 정리 딜레이(50ms) 및 안전한 순차 재귀 낭독 구조 확보.

### [2026-10-29] Web Speech API 기반 음성 읽어주기(TTS) 및 실시간 문장 하이라이트 구현

- **요약:** 브라우저 표준 Web Speech API를 활용하여 마크다운 본문을 음성으로 순차 낭독하고, 현재 읽고 있는 문단/문장을 Preview 화면에서 실시간으로 시각적 하이라이트 및 자동 스크롤 동기화하는 TTS 기능 구현.
- **주요 변경:**
  - 상단 툴바에 `#btn-tts-toggle`(재생/일시정지/계속) 및 `#btn-tts-stop`(정지) 컨트롤 배치.
  - 자동 재생 원천 금지: 유저가 버튼을 직접 클릭했을 때만 오디오 발화 시작.
  - 마크다운 Preview DOM에서 코드 블록(`pre`)을 제외한 본문 의미 단위(`p`, `h1~h6`, `li`, `blockquote`)만 정제 추출하여 크롬 15초 타임아웃 버그를 원천 차단하는 문장 청킹 낭독 루프 구축.
  - 현재 읽는 요소에 `.tts-active-node`(인디고 배경 + 3px 레프트 인디케이터 바) 클래스 부여 및 부드러운 스크롤 추종.
  - 에디터 내용 재입력 시 이전 낭독 자동 정지 및 리셋 안전 가드 추가.

### [2026-10-29] 샘플 불러오기 버튼 제거 및 반응형 툴바 단어 줄바꿈/깨짐 방지

- **요약:** 불필요한 '샘플 불러오기' 버튼을 제거하여 휴먼 에러를 방지하고, 화면 폭이 좁은 반응형 구간에서 툴바 버튼 텍스트가 여러 줄로 꺾여 깨지는 현상을 해결하기 위해 아이콘 우선 노출 및 `whitespace-nowrap` 반응형 최적화 적용.
- **주요 변경:**
  - 상단 툴바 `#btn-load-sample` 및 관련 클릭 핸들러/DOM 참조 제거 (최초 접속 시 자동 세팅 유지).
  - 툴바 버튼 텍스트에 반응형 브레이크포인트(`hidden sm:inline`, `hidden md:inline`, `hidden lg:inline`) 및 `whitespace-nowrap` 적용.
  - 모바일/태블릿 등 좁은 화면에서는 아이콘과 핵심 뱃지만 컴팩트하게 노출하여 1열 정렬 유지.

### [2026-10-29] 마크다운 원문 내용 원클릭 복사 버튼 추가

- **요약:** Editor 및 Preview 모드 어느 화면에서든 현재 작성/렌더링 중인 마크다운 텍스트 전문을 원클릭으로 클립보드에 복사할 수 있는 상단 툴바 액션 버튼 및 피드백 애니메이션 구현.
- **주요 변경:**
  - 상단 GNB에 `#btn-copy-text` ('내용 복사') 버튼 배치.
  - `navigator.clipboard.writeText` 지원 및 비동기 복사 실패 시 `document.execCommand` 폴백 로직 내장.
  - 클릭 시 1.8초 동안 체크 아이콘 및 초록색 상태 전환 피드백과 토스트 알림 제공.

### [2026-10-29] 마크다운 모바일 뷰 탭 전환 시 높이 계산 및 스크롤 단절 버그 픽스

- **요약:** 모바일 화면(<768px)에서 Editor에 긴 마크다운을 붙여넣고 Preview 탭으로 전환했을 때 컨테이너 높이가 붕괴되어 스크롤이 생기지 않고 잘리던 문제 해결.
- **주요 변경:**
  - `#pane-preview`에 `min-h-0` 추가 및 모바일 탭 전환 핸들러(`setupMobileTabs`)에서 `flex` 클래스를 명시적으로 토글하도록 개선 (`display: block` 폴백 방지).
  - `#preview-scroll-container`에 `min-h-0` 및 `-webkit-overflow-scrolling: touch;`를 부여하여 모바일 기기 네이티브 가속 스크롤 활성화.

### [2026-10-29] 에디터 접기/펼치기 토글 단축키(Ctrl + B) 적용

- **요약:** 에디터 패널을 키보드 단축키 `Ctrl + B` (Mac: `Cmd + B`)로 즉시 접고 펼칠 수 있도록 전역 키 이벤트 바인딩 및 툴팁 힌트 추가.
- **주요 변경:**
  - `window.addEventListener('keydown')`에 `Ctrl + B` 단축키 및 브라우저 북마크바 충돌 방지(`e.preventDefault()`) 적용.
  - 상단 접기 버튼 툴팁 및 배지에 `Ctrl+B` 표기.

### [2026-10-29] 프로젝트 구조 전면 개편 (3대 도구 런처 허브 구축 및 trip/wg 아카이브)

- **요약:** 루트의 Color Manager를 `picker/`로 이동하고, 루트(`index.html`)를 3대 도구(Color Picker, Image Clip, Markdown Preview) 런처 대시보드로 신규 구축. 미사용 프로젝트(`trip`, `wg`)는 `_archive/`로 안전 격리하여 URL 접근 원천 차단.
- **주요 변경:**
  - `picker/index.html` 신규 생성 및 기존 색상 매니저 이전 (`/picker/` 경로).
  - 루트 `index.html`을 Linear 다크 테마 기반 3대 핵심 도구 런처로 신규 개발 (키보드 단축키 1, 2, 3 지원).
  - `trip/`, `wg/`를 `_archive/`로 이동 및 접속 시 즉시 루트 리다이렉트 가드 주입 (URL 접근 원천 봉쇄).

### [2026-10-29] 마크다운 이력 관리(FIFO 100건) 및 이력 불러오기 모달 구현

- **요약:** 로컬스토리지 기반으로 작성/열람한 마크다운을 최대 100건까지 FIFO 큐로 자동 누적 저장하고, 상단 '이력 불러오기' 버튼을 통해 첫 줄 제목 기반 리스트에서 선택 로드 및 최신순 동기화 기능 추가.
