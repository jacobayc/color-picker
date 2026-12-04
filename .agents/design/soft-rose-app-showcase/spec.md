# Design Spec: Soft Rose Editorial & Mobile Showcase

![Soft Rose App Showcase Reference](./demo.jpg)

## 1. 컨셉 & 용도
- **스타일:** 소프트 블러시 핑크 캔버스 + 클린 화이트 카드 + 코랄 로즈 포인트의 프리미엄 프로덕트 케이스 스터디
- **톤앤매너:** 부드럽고 세련된 에어리(Airy) 감성, 정보 밀도가 높아도 여백과 옅은 핑크 톤으로 시각적 피로를 낮춘 구조
- **적합한 콘텐츠:** 모바일 앱/서비스 소개서, UI/UX 리디자인 케이스 스터디, 기능 쇼케이스 랜딩, 디자인 시스템 문서, 감성적인 프로덕트 리포트

## 2. 컬러 토큰 (Color Palette)

| 토큰명 | HEX / RGBA | 용도 |
| :--- | :--- | :--- |
| `--rose` | `#E84A5F` | 메인 액센트 (핵심 키워드 강조, 앱 뱃지, CTA 버튼, 스텝 넘버) |
| `--rose-dark` | `#C9364B` | 버튼 호버, 강한 강조 텍스트 |
| `--blush` | `#FCE8EC` | 메인 캔버스/쇼케이스 섹션 배경 (소프트 로즈 핑크) |
| `--blush-deep` | `#F6D2D9` | 히어로/배너 그라데이션 보조 톤, 3D 오브젝트/배경 포인트 |
| `--tint` | `#FFF6F7` | 연한 로즈 틴트 서브 카드, 태그·필 배경 |
| `--white` | `#FFFFFF` | 메인 카드 서피스, 섹션 구분 여백, 디바이스 내부 화면 |
| `--ink` | `#1A1A1F` | 헤드라인, 주요 타이틀, 다크 스와치 |
| `--muted` | `#6B6870` | 본문 보조 설명, 캡션, 메타 텍스트 |
| `--border` | `rgba(232, 74, 95, 0.14)` | 1px 섬세한 소프트 보더 |

## 3. 타이포그래피 (Typography)
- **한글/본문:** `Pretendard, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` (`line-height: 1.65`)
- **영문/디스플레이:** `Plus Jakarta Sans` 또는 `Inter` (`700`, `800`) — 깔끔한 기하학적 산세리프
- **스케일 규칙:**
  - Hero H1: `clamp(2.1rem, 4.6vw, 3.2rem)` / `font-weight: 800` / `letter-spacing: -0.03em` (핵심 단어 1~2개만 `--rose` 적용)
  - Section H2: `clamp(1.35rem, 2.8vw, 1.85rem)` / `font-weight: 800` / `letter-spacing: -0.025em`
  - Card Title: `0.95rem ~ 1.05rem` / `font-weight: 700`
  - Caption / Meta: `0.78rem ~ 0.84rem` / `--muted`

## 4. 레이아웃 & 섹션 리듬 (Airy Rose & White Flow)

최대 너비 `960px` 중앙 정렬 컨테이너(`padding: 0 24px`). 각 섹션은 둥근 모서리(`20px~24px`)의 소프트 블러시 핑크 패널과 화이트 여백(`24px~36px`)을 교차 배치해 잡지 페이지처럼 구성.

1. **Hero Banner (Blush Gradient):** 좌측 라운드 앱 아이콘 + 2줄 볼드 헤드라인(코랄 포인트) + 짧은 요약 / 우측 2열 플로팅 디바이스 또는 핵심 프리뷰 카드
2. **Overview & Context (Soft Rose Panel + White Cards):** 상단 타이틀·스토리 / 중간 3열 핵심 목표·지표 화이트 카드 / 하단 2열 문제점·인사이트 정리
3. **Process & Information Architecture (Soft Rose Panel):** 3열 핵심 전략 카드 → 4열 스텝 플로우 카드(원형 코랄 넘버 배지) → 하단 요약 배너
4. **Visual Identity / Design System (Blush Gradient):** 앱 아이콘 + 헤드라인 + 4열 컬러 스와치 카드(`#E84A5F`, `#FFFFFF`, `#1A1A1F`, `#FCE8EC`) + 타이포그래피(`Aa`) + 핵심 버튼/필 컴포넌트 미리보기
5. **Showcase Grid Blocks (Blush Panel + 3×2 Cards):** 기능/주제별 반복 섹션 — 좌상단 짧은 타이틀 + 3열×2행 라운드 화이트 카드(스크린샷/핵심 UI 프리뷰 + 하단 짧은 캡션)
6. **Conclusion & Takeaways (Soft Rose Banner + Clean White Footer):** 3열 최종 성과 카드 → 화이트 배경의 간결한 마무리 텍스트 및 크레딧

## 5. 핵심 컴포넌트 규격
- **Soft Floating Card (시그니처):**
  ```css
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid rgba(232, 74, 95, 0.14);
  border-radius: 16px;
  box-shadow: 0 10px 30px -12px rgba(232, 74, 95, 0.18);
  ```
- **Rose Pill / Badge:** `border-radius: 999px`, `background: #E84A5F`, `color: #FFFFFF` (또는 연한 버전 `background: #FCE8EC`, `color: #C9364B`)
- **Showcase Device/Preview Frame:** `border-radius: 22px`, `border: 3px solid #1A1A1F` (모바일 목업형) 또는 `border: 1px solid rgba(26, 26, 31, 0.08)` (클린 카드형)
- **반응형 브레이크포인트:** `820px` 이하 3열 → 2열 전환, `520px` 이하 전체 1열 스택

## 6. AI 재생성 시 제약 사항 (Prompt Guardrails)
- 검은색 두꺼운 보더(`2px solid #000`)나 블러 없는 하드 쉐도우(네오브루탈리즘 스타일) 사용 금지
- 어두운 다크모드 섹션 대신 **소프트 블러시 핑크(`#FCE8EC`) + 퓨어 화이트(`#FFFFFF`)** 기반의 밝고 에어리한 톤 유지
- 코랄 로즈(`#E84A5F`)는 전체 면적의 10~15% 이내 포인트(핵심 단어, 아이콘, 배지, CTA)로만 절제해서 사용
- 외부 JS 프레임워크 없이 단일 HTML/CSS 파일로 완결할 것
