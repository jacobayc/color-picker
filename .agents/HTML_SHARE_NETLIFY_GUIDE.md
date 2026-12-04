# HTML Share (Netlify 단독 구축용 개발 가이드)

> **목적:** AI 에이전트에게 이 문서만 전달해도 현재 HTML Share 서비스와 동일한 스펙으로 **독립된 Netlify 프로젝트**를 처음부터 끝까지 구현·배포할 수 있도록 작성한 구축 명세서.

---

## 1. 아키텍처 개요

```mermaid
flowchart LR
  U1["일반 사용자<br/>/?t=doc-id"] --> FE["정적 index.html<br/>(Tailwind CDN + Vanilla JS)"]
  U2["관리자<br/>/ (404 위장 → 5연타 게이트)"] --> FE
  FE -->|"GET /api/html/:id<br/>POST /api/html/:id/unlock"| FN["Netlify Function<br/>netlify/functions/html.mjs"]
  FE -->|"GET / POST / DELETE /api/html<br/>(Header: x-admin-key)"| FN
  FN -->|"consistency: strong"| BLOB["Netlify Blobs<br/>Store: published-html-pages"]
```

- **프론트엔드:** 별도 번들러(React/Vite 등) 없이 단일 `index.html` (Tailwind CSS CDN + Pretendard + JetBrains Mono + Vanilla JS)로 완결한다.
- **백엔드:** Netlify Functions v2 (`netlify/functions/html.mjs`) 단일 파일, 표준 Web `Request`/`Response` API 사용.
- **스토리지:** `@netlify/blobs` (`consistency: 'strong'`). Netlify 대시보드에서 별도 DB/버킷을 생성할 필요가 없다.
- **격리 원칙:** 공유된 HTML(뷰어 및 스튜디오 미리보기)은 반드시 `<iframe sandbox="allow-scripts" allow="clipboard-write *" referrerpolicy="no-referrer">`의 `srcdoc`으로만 렌더링한다. (`allow="clipboard-write *"`로 opaque origin에서도 문서 내 복사 버튼 동작 지원)
- **코드 블록 안전장치 (`sanitizeRawTagsInCode`):** 뷰어(`#viewerFrame`)와 미리보기(`#localPreviewFrame`)에 `srcdoc`을 주입하기 직전, `<code>...</code>` 블록 안에 이스케이프되지 않은 위험 태그(`<title>`, `<textarea>`, `<script>`, `<style>`, `<iframe>`, `<xmp>`, `<plaintext>`)가 있으면 `&lt;...&gt;`로 자동 변환한다. 코드 하이라이팅용 `<span>` 태그와 본문의 정상 `<script>`·`<style>`은 그대로 유지한다.

---

## 2. 프로젝트 디렉터리 구조 및 설정 파일

```text
html-share/
├── .agents/
│   └── html-share-spec.md      # 프로젝트 구축 및 기능 명세서
├── index.html                  # 뷰어(MODE A) + 404 위장/히든 게이트/발행 스튜디오(MODE B)
├── package.json                # @netlify/blobs 단일 의존성
├── netlify.toml                # Functions 번들러 및 배포 설정
├── .gitignore
└── netlify/
    └── functions/
        └── html.mjs            # /api/html, /api/html/* API 핸들러
```

### `package.json`
```json
{
  "name": "html-share",
  "private": true,
  "type": "module",
  "dependencies": {
    "@netlify/blobs": "^11.1.9"
  }
}
```

### `netlify.toml`
```toml
[build]
  publish = "."

[functions]
  directory = "netlify/functions"
  node_bundler = "esbuild"
```

### `.gitignore`
```text
node_modules/
.netlify/
.DS_Store
```

---

## 3. 백엔드 API 명세 (`netlify/functions/html.mjs`)

### 3-1. 기본 설정 및 상수
- **라우팅:** `export const config = { path: ['/api/html', '/api/html/*'] };`
- **환경변수:** `process.env.HTML_ADMIN_KEY` (단, 에러 메시지나 프론트 UI에 **환경변수 이름을 절대 노출하지 않는다** — 미설정 시에도 `'Server admin key is not configured'` 같은 일반 메시지만 반환).
- **스토리지:** `getStore({ name: 'published-html-pages', consistency: 'strong' })`
- **제한값:**
  - `MAX_HTML_CHARS = 512 * 1024` (512KB)
  - `MAX_ITEMS = 500` (초과 시 오래된 항목부터 Blob 및 인덱스 자동 정리)
  - `MIN_PASSCODE_LEN = 6`, `MAX_PASSCODE_LEN = 128`
  - `ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,79}$/` (`_index`, `unlock`, `..` 포함 금지)
  - `failDelayMs = 400` (열람 암호 오답 시 브루트포스 방지 지연)

### 3-2. 데이터 스키마 (Netlify Blobs)
- **인덱스 키 (`_index`):** 메타데이터 배열 (최신순 정렬)
  ```json
  [
    {
      "id": "meeting-2026",
      "title": "회의록",
      "locked": true,
      "sizeBytes": 12480,
      "createdAt": 1764820000000,
      "updatedAt": 1764820000000
    }
  ]
  ```
- **문서 키 (`page/<id>`):** 위 메타 + `html` + (잠금 시) `passSalt`(16바이트 hex), `passHash`(`scryptSync(passcode, passSalt, 32)` hex).

### 3-3. 엔드포인트 명세

| 메서드 | 경로 | 인증 | 동작 |
| :--- | :--- | :--- | :--- |
| `OPTIONS` | `/api/html*` | 없음 | `204` + CORS 헤더 (`GET, POST, DELETE, OPTIONS`, `Content-Type, x-admin-key`) |
| `GET` | `/api/html` | `x-admin-key` | 발행 문서 목록 `{ items, total }` 반환 (`Cache-Control: no-store`). **프론트 관리자 게이트 인증 검증에도 이 엔드포인트를 그대로 사용한다.** |
| `POST` | `/api/html` | `x-admin-key` | Body `{ html, id?, title?, passcode?, keepPasscode? }`로 발행/덮어쓰기. `id` 미입력 시 `randomBytes(4).toString('hex')`로 중복 없는 랜덤 ID 생성. `title` 미입력 시 HTML `<title>` 태그 자동 추출(없으면 `id`). 기존 잠금 문서를 덮어쓸 때 `passcode`가 비어 있고 `keepPasscode: true`이면 기존 `passSalt`/`passHash`를 그대로 유지한다. 반환: `{ ...meta, overwritten }` (`201` 또는 덮어쓰기 시 `200`). |
| `GET` | `/api/html/:id` | 선택 (`x-admin-key`) | 공개 문서(`locked: false`)는 `{ ...meta, html }` 반환. 잠금 문서(`locked: true`)는 기본적으로 **`html`을 제외한 메타만** 반환하되, 유효한 `x-admin-key` 헤더가 포함된 관리자 편집 조회 요청인 경우 `{ ...meta, html }`을 반환한다(`passSalt`/`passHash`는 절대 반환 금지). 없으면 `404`. |
| `POST` | `/api/html/:id/unlock` | 없음 | Body `{ passcode }` 검증 (`scryptSync` + `timingSafeEqual`). 성공 시 `{ ...meta, html }` 반환. 실패 시 400ms 지연 후 `403`. |
| `DELETE` | `/api/html/:id` | `x-admin-key` | `page/<id>` Blob 삭제 + `_index`에서 제거. 반환: `{ deleted: id, total }`. |

### 3-4. 보안 구현 필수 규칙
- 관리자 키(`x-admin-key`) 및 열람 암호(`passHash`) 비교는 반드시 `node:crypto`의 `timingSafeEqual`을 사용한다(버퍼 길이 비교 선행).
- 모든 데이터 응답에 `Cache-Control: no-store` 헤더를 포함한다.

---

## 4. 프론트엔드 UX/UI 명세 (`index.html`)

URL 쿼리 `?t=<id>` 유무로 **MODE A(공유 뷰어)**와 **MODE B(관리자 발행 스튜디오)**를 완전히 분기한다.
(단독 배포 기준 공유 URL 형식: `${origin}/?t=${encodeURIComponent(id)}`)

### 4-0. 도메인 기반 멀티 테마
- **기본 도메인(그 외 모든 도메인):** 눈이 편안한 웜 크림(`#F8F4EE`) 배경 + 아이보리 카드(`#FFFDF9`) + 더스티 로즈(`#D46E7F`)·세이지·허니 포인트의 아기자기하고 컴팩트한 밝은 톤.
- **`spotv-docs.netlify.app` 전용 (`html[data-theme="spotv"]`):** `<head>` 내 동기 스크립트로 호스트명을 감지하여 **2026 디자인 트렌드 스펙** 적용.
  - **의도된 불완전성 (Anti-Polish):** 은은한 아날로그 종이/필름 그레인 노이즈 오버레이(`body::after`, `pointer-events: none`).
  - **구조적 명료함 (Exposed Grid & Monospace):** 24px 노출 그리드 배경 + 탭·배지·테이블 헤더에 `JetBrains Mono` 고정폭 타이포 + 선명한 구조 보더.
  - **리퀴드 글래스 (Liquid Glass):** 반투명 유리 카드(`backdrop-filter` + 상단 스페큘러 하이라이트) + 마우스 커서 위치(`--mx`, `--my`)에 반응하는 유동적 빛 굴절.
  - **촉각적 3D 질감 (Gimme Gummy) & 대담한 맥시멀리즘:** 입체 광택 3D 주요 버튼 + 코발트·애시드 라임·코랄 도파민 포인트.

### 4-1. MODE A: 공유 뷰어 (`?t=<id>` 존재 시)
1. **초기 진입 흐름:**
   - 로딩 스피너 표시 → `GET /api/html/:id` 호출.
   - `404`/오류 시 에러 카드 표시 (**발행기/홈 이동 링크나 버튼 절대 넣지 않음**).
   - `locked: false` → 즉시 샌드박스 iframe 렌더링.
   - `locked: true` → `localStorage.getItem('html_share_pass:' + id)`에 저장된 암호가 있으면 먼저 자동 `POST /unlock` 시도. 실패 시 저장 암호 삭제 후 잠금 화면 표시.
2. **가짜 4자리 PIN 잠금 화면 (Fake 4-digit PIN UI):**
   - 실제 암호는 6~128자이지만, 화면에는 4칸 PIN 박스와 그 위를 덮는 투명 `<input type="password">`를 배치한다.
   - 1~4자 입력 시 해당 칸까지 `•` 표시, **5자 이상 입력해도 4칸 모두 채워진 상태만 유지**해 실제 암호 길이를 노출하지 않는다.
   - 4자 입력 시 자동 제출하지 않고, 반드시 `Enter` 또는 `열기` 버튼으로만 제출한다.
   - `이 브라우저에 암호 저장` 체크박스 제공. 오답 시 흔들림(`animate-shake`) + 에러 문구.
3. **문서 렌더링 및 HUD 정책:**
   - `<iframe sandbox="allow-scripts" allow="clipboard-write *" referrerpolicy="no-referrer">`의 `srcdoc`에 HTML 주입, 풀스크린(`fixed inset-0`) 표시.
   - **상단 플로팅 툴바(제목·새로고침·발행기 링크 등)는 넣지 않는다.**
4. **우상단 단일 자물쇠 아이콘 (`viewerLockBtn`):**
   - **공개 문서에서는 완전히 숨긴다.** 암호 잠금 문서(`locked: true`) 열람 시에만 우상단에 반투명 원형 자물쇠 버튼 1개만 표시한다.
   - 열람 중(특히 로컬 PW 유지 중)에는 **열린 자물쇠(🔓)** 아이콘 표시.
   - 클릭 시:
     1. 아이콘을 즉시 **채워진 자물쇠(🔒)**로 변경.
     2. 커스텀 확인 모달 표시: `"페이지를 닫으시겠습니까?"` / `"저장된 암호를 삭제하고 문서를 잠급니다. 다시 열람하려면 암호를 재입력해야 합니다."` + `[아니오]` / `[예]` 버튼.
     3. **`예` 클릭:** `localStorage.removeItem(passStorageKey)` → `viewerFrame.srcdoc = ''` (문서 즉시 폐기) → `passInput.value = ''` → 잠금 화면으로 복귀 (PW 재입력 전까지 열람 불가).
     4. **`아니오` 또는 배경 클릭:** 모달 닫고 열린 자물쇠 아이콘 복원.

### 4-2. MODE B: 404 위장 + 히든 게이트 → 발행 스튜디오 (`?t=` 없음)
1. **기본 진입 화면 (404 위장):**
   - `?t=` 없이 루트(`/`)에 접속하면 스튜디오(`studioRoot`)는 `hidden`으로 감추고, MODE A의 에러 화면과 **시각적으로 100% 동일한 404 화면**(`문서를 찾을 수 없습니다 / 요청한 URL이 존재하지 않거나 삭제되었습니다.`)만 표시한다.
   - 새로고침 시 `localStorage`에 키가 저장되어 있더라도 스튜디오를 자동 노출하지 않고 항상 404부터 표시한다.
2. **히든 진입 트리거 & 서버 검증 게이트 (`localStorage` 저장 지원):**
   - 404 화면 상단의 **경고 아이콘 박스**(`select-none`, 기본 커서 유지)를 **2.5초 이내 5회 연속 클릭/터치**하면:
     - `localStorage`에 저장된 관리자 암호가 있는 경우, 서버(`GET /api/html`)에 자동 검증을 시도해 통과(200)하면 **모달 없이 바로 스튜디오로 진입**한다. (401 실패 시 저장된 키를 삭제하고 모달 표시)
     - 저장된 키가 없으면 관리자 인증 모달(`studioGate`)이 열린다.
   - 모달에는 일반 placeholder(`"관리자 암호를 입력하세요"`, **환경변수명 표기 금지**)와 **`이 브라우저에 저장`** 체크박스를 제공한다.
   - 제출 시 `GET /api/html` (`x-admin-key`)로 실제 서버 검증을 수행한다.
     - 성공(200): 체크 여부에 따라 `localStorage` 저장/삭제, 404와 모달을 숨기고 `studioRoot` 표시, 입력 키를 스튜디오 `adminKeyInput`에 자동 반영, 응답으로 받은 발행 목록을 테이블에 즉시 렌더링.
     - 실패(401): 흔들림 애니메이션 + `"관리자 암호가 올바르지 않습니다."` 표시, 스튜디오는 계속 숨김.
3. **발행 스튜디오 구성:**
   - **헤더:** 서비스 타이틀 + 우측 `잠그기` 버튼 (클릭 시 `localStorage`/`sessionStorage` 키 삭제 + `resetStudio()` + 404 위장 화면 복귀).
   - **좌측 에디터 패널:**
     - 뷰 모드 탭: `MD` / `코드` / `분할` / `미리보기` (180ms 디바운스, `<iframe sandbox="allow-scripts" allow="clipboard-write *" referrerpolicy="no-referrer">` 미리보기).
     - 미리보기 전체화면 토글: `분할`/`미리보기` 패널 우상단에 텍스트 없는 원형 아이콘 전용 버튼(`w-9 h-9 rounded-full`, 펼치기 ↔ 접기 아이콘 전환)을 배치한다. 클릭 시 미리보기 패널을 `fixed inset-0 z-50` 전체화면으로 펼쳐 실제 HTML 풀스크린처럼 확인하고, 다시 클릭하거나 `Esc` 키·다른 탭 전환·초기화 시 원래 위치로 복귀한다.
     - 디자인 프롬프트 도구: 디자인 4종 셀렉트(`Korea Modern`, `PAKKA Yellow`, `Dark Lime`, `Soft Rose`) + `프롬프트 복사` 버튼(`MD` 입력 시 `[출력 규칙 + 디자인 스펙 + MD 원문]` 일괄 복사, 미입력 시 디자인 프롬프트만 복사) + `Gemini ↗` 새 탭 링크.
     - `코드` 탭 붙여넣기 시 앞뒤 마크다운 코드펜스(```` ```html ... ``` ````) 자동 제거.
     - 도구 버튼: 실시간 용량 배지(`0 B`), **`전체 선택`**(현재 탭의 MD 또는 HTML 코드 전체 선택, `미리보기` 탭에서는 `코드` 탭 전환 후 선택), `샘플 HTML`, **`전체 초기화`**.
   - **우측 발행 설정 패널:**
     - 관리자 암호(`이 브라우저에 저장` `localStorage` 체크박스 포함, placeholder에 변수명 노출 금지)
     - URL 이름(선택, 비우면 랜덤 생성, 하단에 예상 공유 URL 실시간 표시)
     - 문서 제목(선택, 비우면 HTML `<title>` 자동 추출)
     - 열람 암호(선택, 입력 시 최소 6자 이상 실시간 안내)
       - 기존 잠금 문서를 재편집 중이고 URL 이름이 동일할 때 **`기존 열람 암호 유지`** 체크박스 표시(기본 체크). 비워두고 발행 시 기존 암호 유지, 새 암호 입력 시 변경, 체크 해제 후 비우고 발행 시 공개 문서로 전환.
     - `발행하기` 버튼
     - 발행 완료 결과 카드: 공개/잠금 배지, 공유 URL 복사 입력창, `URL 복사`, `새 탭 열기`, **`새 문서 작성 (전체 초기화)`** 버튼.
   - **전체 초기화(`resetStudio()`) 규칙:**
     - `clearTimeout(previewTimer)` + 편집 상태(`editingDoc`) 및 `기존 열람 암호 유지` UI 초기화
     - `htmlInput.value = ''` + 용량 배지 `0 B` + `localPreviewFrame.srcdoc = ''` (현재 탭과 무관하게 즉시 비움)
     - `slugInput`, `titleInput`, `passcodeInput` 초기화 및 예상 URL·암호 안내 문구 원복
     - `publishStatusMsg`, `publishedResultBox` 숨김
     - 에디터 탭을 `코드`로 전환 후 `htmlInput.focus()`
     - **유지:** `adminKeyInput`(관리자 암호) 및 하단 `발행된 문서 관리` 목록.
   - **하단 발행된 문서 관리 테이블:**
     - 컬럼: ID(`t`), 제목, 보안(잠금/공개), 용량, 수정일, 작업(**`편집`** / `복사` / `열기` / `삭제`).
     - **`편집` 버튼:** `GET /api/html/:id` (`x-admin-key`)로 기존 HTML·제목·잠금 여부를 불러와 에디터와 발행 설정에 자동 채움(수정 후 `발행하기` 클릭 시 같은 URL에 덮어쓰기).
     - 모바일 가로 스크롤 대응: 테이블에 `min-w-[760px]` 및 전 컬럼 `whitespace-nowrap`을 적용해 보안·용량·수정일이 줄바꿈되지 않게 유지하고, `ID`(`max-w-[160px]`)·`제목`(`max-w-[220px]`)은 한 줄 말줄임(`truncate`) + `title` 툴팁 처리.
     - 상단에 `ID 직접 삭제` 입력창 + `목록 불러오기` 버튼. 삭제 시 `window.confirm` 확인 후 `DELETE /api/html/:id` 호출 + 목록 갱신.

---

## 5. Netlify 대시보드 배포 절차

1. GitHub에 위 프로젝트 레포지토리를 푸시한다.
2. Netlify 대시보드 → **Add new site** → **Import an existing project** → GitHub 레포 연결 (`netlify.toml` 자동 인식).
3. **Site configuration** → **Environment variables** → `HTML_ADMIN_KEY` 키에 사용할 관리자 암호를 등록한다.
4. **Deploys** → **Trigger deploy** 1회 실행. (Netlify Blobs는 자동 활성화되며 결제 카드 등록이 필요 없다.)
5. *(선택)* **Domain management**에서 커스텀 도메인을 연결한다.

---

## 6. 구현 완료 후 에이전트 자가 검증 체크리스트

- [ ] `node` 문법 검사로 `netlify/functions/html.mjs` 및 `index.html` 인라인 스크립트 파싱 오류 0건 확인
- [ ] `index.html` 내 `getElementById` 대상 ID 전수가 HTML 마크업에 존재하고 누락/미사용 참조가 없는지 확인
- [ ] `index.html` 및 에러 응답에 환경변수 이름(`HTML_ADMIN_KEY` 등)이 노출되지 않는지 문자열 검색으로 확인
- [ ] `GET /api/html`, `POST /api/html`, `DELETE /api/html/:id`가 잘못된/누락된 `x-admin-key`에 `401` 반환 확인
- [ ] 잠금 문서에 대해 미인증 `GET /api/html/:id`가 `html` 필드를 반환하지 않고, 유효한 `x-admin-key` 포함 시에만 `html`을 반환하는지 확인 (`passSalt`/`passHash`는 항상 제외)
- [ ] 잠금 문서 덮어쓰기 시 `keepPasscode: true`로 기존 암호가 유지되고, 새 `passcode` 입력 시 변경되며, 둘 다 없을 때 공개 전환되는지 확인
- [ ] `POST /api/html/:id/unlock` 오답 시 `403`, 정답 시 `200` + `html` 반환 확인
- [ ] 공유 뷰어(`/?t=<id>`)에 플로팅 툴바 및 발행기 링크가 없고, 잠금 문서에서만 우상단 자물쇠 버튼이 동작하는지 확인
- [ ] 뷰어·미리보기 `iframe`에 `allow="clipboard-write *"`가 포함되어 있는지 확인
- [ ] 자물쇠 클릭 → `예` 선택 시 `localStorage` 삭제 + `srcdoc` 폐기 + 잠금 화면 복귀 확인
- [ ] 루트(`/`) 접속 시 404 위장 화면만 보이고, 경고 아이콘 5연타 → 서버 검증 통과 시에만 스튜디오가 열리는지 확인 (`localStorage` 저장 시 5연타 자동 검증 포함)
- [ ] `분할`/`미리보기` 화면 우상단 아이콘 버튼 클릭 시 전체화면으로 펼쳐지고 접기 아이콘으로 전환되며, 재클릭 또는 `Esc`로 원래 화면으로 복귀하는지 확인
- [ ] 발행 후 `전체 초기화` / `새 문서 작성` 클릭 시 HTML·미리보기 iframe·발행 설정·편집 상태·결과 카드가 모두 비워지고 관리자 암호만 유지되는지 확인
