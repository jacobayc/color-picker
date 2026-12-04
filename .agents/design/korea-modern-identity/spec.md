# Design Spec: Korea Modern Brand Identity (Electric Blue & Weaving Grid)

![Korea Modern Brand Identity Reference](./demo.jpg)

## 1. 컨셉 & 용도
- **스타일:** 한국적 조형(한글 정사각 블록·직조/격자 패턴) + 일렉트릭 블루·네온 마젠타·에메랄드 하이패션 컬러 블로킹
- **톤앤매너:** 강렬하고 컨템포러리한 에디토리얼 브랜딩, 깊은 블랙과 선명한 원색 블록을 교차해 전시/포스터 같은 몰입감을 주는 구조
- **적합한 콘텐츠:** 브랜드 아이덴티티/리브랜딩 소개서, 전시·컬처·패션 랜딩 페이지, K-콘텐츠/디자인 시스템 쇼케이스, 임팩트 강한 포트폴리오 및 캠페인 원페이저

## 2. 컬러 토큰 (Color Palette)

| 토큰명 | HEX | 용도 |
| :--- | :--- | :--- |
| `--blue` | `#0047FF` | 메인 시그니처 일렉트릭 로열 블루 (대형 컬러 블록, 심볼, 핵심 포인트) |
| `--magenta` | `#FF55E8` | 네온 마젠타 포인트 (컬러 스와치, 픽셀 패턴, 배너 액센트) |
| `--emerald` | `#14D678` | 비비드 에메랄드 포인트 (대비 타일, 직조 패턴, 포스터 오버레이) |
| `--periwinkle` | `#9EAEE8` | 소프트 라벤더 블루 (보조 컬러 스트립, 라이트 타일) |
| `--cyan` | `#5DE0EE` | 쿨 시안 포인트 (서브 컬러 바, 타이포 하이라이트) |
| `--black` | `#07080A` | 메인 다크 캔버스, 에디토리얼 섹션, 푸터 배경 |
| `--navy-deep` | `#0E121B` | 은은한 딥 네이비 서피스 (로고 락업/그리드 섹션) |
| `--surface-light` | `#F5F6FA` | 심볼·패턴 시연용 쿨 오프화이트 캔버스 |
| `--white` | `#FFFFFF` | 다크 배경 위 텍스트, 심볼 반전 컬러 |
| `--muted` | `#8E95A5` | 보조 영문 라벨, 캡션, 설명 텍스트 |

## 3. 타이포그래피 (Typography)
- **한글 메인:** `Pretendard, -apple-system, BlinkMacSystemFont, sans-serif` (강한 볼드 `800~900`, 정사각 블록/포스터형 배치)
- **영문 포인트:** `Inter` 또는 `Space Grotesk` (`500~700`, 대문자, 넓은 자간 `letter-spacing: 0.16em ~ 0.22em`)
- **스케일 규칙:**
  - Poster / Block Title: `clamp(2.4rem, 5.5vw, 4.2rem)` / `font-weight: 900` / `line-height: 1.05`
  - Eyebrow / Sub-label: `0.72rem ~ 0.8rem` / 대문자 + 넓은 자간 (`0.18em`)
  - Body Copy: `0.9rem ~ 0.96rem` / `line-height: 1.7` / 간결한 2~3줄 서사

## 4. 레이아웃 & 섹션 리듬 (High-Contrast Brand Book Flow)

최대 너비 `1040px` 기준(풀블리드 컬러 블록·포스터 섹션은 `100%` 확장). **다크 에디토리얼 → 라이트 심볼 시연 → 풀블리드 일렉트릭 컬러 블록 → 2×2 포스터 그리드 → 와이드 패턴 배너** 순서로 강한 시각적 기복을 만든다.

1. **Hero (Full-Bleed Visual + Center Block Mark):** 텍스처/그라데이션 풀블리드 배경 + 중앙 정렬 영문 소라벨 & 정사각 볼드 한글 타이틀 마크
2. **Brand Statement & 3-Tile Mood Strip (Pitch Black):** 다크 배경 중앙 정렬 미니멀 브랜드 선언문 + 여백 없는 3열 정사각 비주얼 무드보드(전통·현대·소재 대비)
3. **Identity & Grid System (Deep Navy → Cool Off-White):** 다크 배경 위 로고/타이포 락업 정리 → 쿨 오프화이트 배경 위 일렉트릭 블루 심볼 & 직조(체커보드) 패턴 2열 비교
4. **Signature Color System Block (Full-Bleed):** 좌측 60% 일렉트릭 블루(`#0047FF`) 대형 블록 + 우측 40% 5단 수평 컬러 스트립 → 바로 아래 4열 정사각 컬러 스와치 타일(블루·마젠타·에메랄드·페리윙클)
5. **2×2 Editorial Poster Grid (Zero-Gap):** 어두운 사진/텍스처 위에 초대형 컬러 타이포(블루·화이트·시안·에메랄드)를 얹은 2×2 포스터 그리드
6. **Horizontal Pattern Banner Trio:** 3개의 와이드 가로 배너(픽셀/직조 패턴을 좌우 모서리에 배치한 비주얼 카드) 수직 스택
7. **Minimal Pitch-Black Footer:** 깊은 블랙 배경 위 중앙 정렬 미니 심볼 1개 + 간결한 크레딧

## 5. 핵심 컴포넌트 규격
- **Weaving / Pixel Grid Pattern (시그니처 장식):** CSS `repeating-conic-gradient` 또는 SVG 직사각 모듈 격자를 배너 모서리·카드 액센트에 배치
- **Color Swatch Tile:** 정사각형(`aspect-ratio: 1 / 1`), 여백 없는 풀블리드 타일, 중앙에 대비 컬러 심볼/라벨 배치
- **Wide Eyebrow Label:**
  ```css
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  ```
- **반응형 브레이크포인트:** `820px` 이하 컬러 블록 1열 스택·4열 스와치 → 2×2 전환 / `520px` 이하 2×2 포스터 → 1열 스택

## 6. AI 재생성 시 제약 사항 (Prompt Guardrails)
- 둥글고 아기자기한 파스텔 카드나 소프트 드롭섀도우 사용 금지 — **날카로운 직각(`border-radius: 0 ~ 4px`)과 풀블리드 컬러 블로킹** 중심 유지
- 색상은 반드시 **일렉트릭 블루(`#0047FF`) + 딥 블랙(`#07080A`)**을 주축으로 두고, 마젠타/에메랄드/시안은 컬러 시스템·패턴·포스터 포인트로만 강렬하게 대비시킬 것
- 여백 없는 그리드(zero-gap mood strip, 4-tile swatch, 2×2 poster)를 적극 활용해 전시/브랜드북 느낌을 살릴 것
- 외부 JS 프레임워크 없이 단일 HTML/CSS 파일로 완결할 것
