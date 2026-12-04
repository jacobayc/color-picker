# Design Spec: Dark Lime Obsidian Card Showcase (Document Pack Style)

![Dark Lime Card Showcase Reference](./demo.jpg)

## 1. 컨셉 & 용도
- **스타일:** 딥 옵시디언 다크 캔버스 + 네온 라임 포인트 + 고대비 실물 카드(ID/티켓/패스/배지) 대칭 갤러리
- **톤앤매너:** 묵직하고 테크니컬하며 세련된 다크 쇼케이스, 어두운 배경 위에 밝고 디테일한 카드 오브젝트를 띄워 시선을 완전히 집중시키는 구조
- **적합한 콘텐츠:** UI 컴포넌트 킷/디자인 시스템 쇼케이스, 게임·앱 에셋 팩, 개발자 포트폴리오, 기능 카드/티켓/대시보드 위젯 소개, 다크모드 기술 프레젠테이션

## 2. 컬러 토큰 (Color Palette)

| 토큰명 | HEX / RGBA | 용도 |
| :--- | :--- | :--- |
| `--bg` | `#0B0C0E` | 메인 딥 옵시디언 페이지 배경 |
| `--bg-elevated` | `#14161A` | 다크 케이스/컨테이너 카드 배경 |
| `--lime` | `#D4F637` | 시그니처 네온 라임 액센트 (상단 필 뱃지, 히어로 1행 타이틀, 핵심 하이라이트) |
| `--lime-glow` | `rgba(212, 246, 55, 0.12)` | 히어로 상단 미세 라디얼 글로우 |
| `--surface-light` | `#F8F9FA` | 고대비 실물형 카드(ID/인증서/문서 UI) 표면 |
| `--text` | `#F3F4F6` | 히어로 2행 타이틀, 주요 헤드라인 |
| `--muted` | `#8A8F98` | 본문 설명, 하단 캡션, 영문 서브 텍스트 |
| `--border-dark` | `rgba(255, 255, 255, 0.08)` | 다크 카드 1px 미세 보더 |
| `--watermark` | `rgba(255, 255, 255, 0.04)` | 푸터 배경 초대형 워터마크 텍스트 |

## 3. 타이포그래피 (Typography)
- **디스플레이/히어로:** `Oswald` 또는 `Anton` (`700`, 대문자, `line-height: 0.96`, `letter-spacing: -0.02em`)
- **한글/본문:** `Pretendard, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` (`line-height: 1.65`)
- **코드/메타/시리얼:** `JetBrains Mono` — 카드 내 ID 번호, 상태 코드, 캡션 메타
- **스케일 규칙:**
  - Hero H1: `clamp(2.8rem, 6vw, 4.4rem)` / 1행 `--lime`, 2행 `--text`
  - Goal / Section Heading: `0.95rem ~ 1.1rem` / `font-weight: 700`
  - Caption: `0.76rem` / `--muted` / 중앙 정렬 (`항목명 / 영문 또는 부제`)

## 4. 레이아웃 & 섹션 리듬 (Obsidian Gallery Flow)

최대 너비 `1040px` 중앙 정렬 컨테이너(`padding: 0 24px`). 섹션 배경색을 바꾸지 않고 단일 딥 다크 캔버스 위에서 **카드 그리드 변주(2열 → 3열 → 2열 → 1열 중앙)**와 넉넉한 수직 여백(`48px~64px`)으로 리듬을 만든다.

1. **Hero (Obsidian + Subtle Lime Glow):** 좌측 네온 라임 필 뱃지(`UI/UX`) + 2줄 초대형 콘덴스드 타이틀(1줄 라임 / 2줄 화이트) + 짧은 소개글 + 브랜드 마크 / 우측 살짝 기울어진(`rotate`) 3~4장 대표 카드 콜라주
2. **Design Goals (Minimal Intro):** 장식 없는 좌측 정렬 소제목 + 2~3줄 핵심 설계 목표 (화이트 본문 + 뮤트 그레이 보조 설명)
3. **2-Column Pair Showcase (가로형 카드):** 앞면·뒷면 또는 A/B 비교용 가로형 밝은 카드 2열 배치 + 하단 중앙 캡션
4. **3-Column Dark Folder / Badge Grid:** 다크 컨테이너(`--bg-elevated`) 안에 상단 헤더 카드 + 하단 엠블럼/메타를 담은 3열 대칭 그리드
5. **3-Column Portrait ID Cards:** 상단 컬러 포인트(블루·그린·레드 등 카테고리별 액센트) + 프로필/스펙 + 하단 바코드/태그 바가 들어간 세로형 카드 3열
6. **Single Focus Highlight (1-Column Center):** 단독으로 강조할 핵심 카드 1장을 중앙에 배치해 시선 환기
7. **Footer (Watermark + Minimal Bar):** 초대형 초저대비 배경 워터마크(`THANKS FOR WATCHING`) + 소셜/링크 바 + 프로젝트 크레딧

## 5. 핵심 컴포넌트 규격
- **Neon Lime Pill Badge (시그니처):**
  ```css
  display: inline-block;
  background: #D4F637;
  color: #0B0C0E;
  font-weight: 900;
  font-size: 0.78rem;
  padding: 5px 14px;
  border-radius: 999px;
  letter-spacing: 0.04em;
  ```
- **High-Contrast Showcase Card:** 밝은 카드(`#F8F9FA`, `border-radius: 12px`, `box-shadow: 0 20px 45px rgba(0,0,0,0.55)`) 또는 다크 케이스 카드(`#14161A`, `border: 1px solid rgba(255,255,255,0.08)`, `border-radius: 14px`)
- **Card Caption:** 카드 하단 `12px` 여백, 중앙 정렬, `Primary Title` (`#E5E7EB`) + `/ Secondary` (`#6B7280`)
- **반응형 브레이크포인트:** `860px` 이하 3열 → 2열, 히어로 1열 스택 / `560px` 이하 전체 1열 스택

## 6. AI 재생성 시 제약 사항 (Prompt Guardrails)
- 페이지 전체 배경은 반드시 딥 옵시디언 다크(`#0B0C0E`) 단일 톤을 유지하고, 화이트 섹션 블로킹으로 끊지 말 것
- 네온 라임(`#D4F637`)은 상단 필 뱃지, 히어로 타이틀 1행, 핵심 수치/강조에만 절제해서 사용 (본문 전체에 남발 금지)
- 어두운 배경 위에서 **카드 자체의 디테일과 밝기 대비**가 주인공이 되도록 여백을 넉넉히 확보할 것
- 외부 JS 프레임워크 없이 단일 HTML/CSS 파일로 완결할 것
