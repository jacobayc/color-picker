# Design Spec: Neo-Brutalist Yellow Editorial (PAKKA Style)

![PAKKA Yellow Editorial Reference](./demo.jpg)

## 1. 컨셉 & 용도
- **스타일:** 하이 콘트라스트 컬러 블로킹 + 에디토리얼 케이스 스터디 랜딩
- **톤앤매너:** 강렬하고 직관적, 잡지/리포트처럼 스크롤 리듬이 뚜렷한 정보 전달형
- **적합한 콘텐츠:** 기술 분석 리포트, 프로덕트 케이스 스터디, 비교/팩트체크 문서, 발표용 원페이저

## 2. 컬러 토큰 (Color Palette)

| 토큰명 | HEX | 용도 |
| :--- | :--- | :--- |
| `--yellow` | `#F5C518` | 메인 액센트 섹션 배경 (Hero, 핵심 팩트체크, 최종 전략) |
| `--yellow-soft` | `#FFF1B8` | 미니 카드 태그 배경 |
| `--dark` | `#16161D` | 다크 대비 섹션 배경, 기본 보더/솔리드 쉐도우, 뱃지 |
| `--dark-card` | `#22232D` | 다크 섹션 내부 콜아웃/비교 카드 배경 |
| `--white` | `#FFFFFF` | 본문 화이트 섹션 및 카드 배경 |
| `--bg-soft` | `#FAF9F6` | 서브 카드, 테이블 헤더, 플로우 박스 배경 |
| `--text` | `#1B1C22` | 기본 본문 텍스트 |
| `--muted` | `#5A5D6A` | 보조 설명, 서브타이틀, 메타 텍스트 |
| `--pastel-yellow` | `#FFF0B3` | 2×2 파스텔 카드 ①, 비교표 하이라이트 행 |
| `--pastel-purple` | `#ECE7FF` | 2×2 파스텔 카드 ② |
| `--pastel-mint` | `#DCF5E7` | 2×2 파스텔 카드 ③ |
| `--pastel-peach` | `#FFE8DF` | 2×2 파스텔 카드 ④ |

## 3. 타이포그래피 (Typography)
- **한글/본문:** `Pretendard, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` (`line-height: 1.65`)
- **숫자/영문 포인트:** `Oswald` (`600`, `700`) — 대형 스탯 숫자, 카드 넘버링(`01`, `02`)
- **스케일 규칙:**
  - Hero H1: `clamp(2.4rem, 5.2vw, 3.6rem)` / `font-weight: 900` / `letter-spacing: -0.04em`
  - Section H2: `clamp(1.5rem, 3vw, 2rem)` / `font-weight: 900` / `letter-spacing: -0.025em`
  - Stat Number: `clamp(2rem, 3.8vw, 2.6rem)` / `--yellow` 강조

## 4. 레이아웃 & 섹션 리듬 (Color Blocking Flow)

최대 너비 `960px` 중앙 정렬 컨테이너(`padding: 0 24px`). 섹션마다 배경색을 교차해 시각적 피로를 줄임.

1. **Hero (Yellow):** 좌측 초대형 타이틀+결론 뱃지 / 우측 3열 미니 카드(가운데 카드 `-10px` 상승) / 하단 4열 메타 정보 바
2. **Overview (White):** 2열 분할 — 좌측 핵심 서사 / 우측 솔리드 보더 카드(3단계 플로우)
3. **Key Metrics (Dark):** 4열 대형 옐로우 숫자 스탯 + 하단 다크 콜아웃 박스 1줄 요약
4. **Breakdown (White):** 2×2 파스텔 요약 카드 + 비교표(마지막 행 `--pastel-yellow` 강조)
5. **Quote / Fact-Check (Yellow):** 큰 따옴표 스타일 볼드 헤드라인 + 좌측 체크리스트 / 우측 솔리드 카드 요약
6. **Deep Dive (White):** 3열 넘버링(`01`~`03`) 카드
7. **VS Comparison (Dark):** 2열 대결 카드 (우세/추천 쪽만 `--yellow` 보더 강조)
8. **Action Plan (Yellow):** 4열 화이트 솔리드 보더 카드 스트립
9. **Footer (Dark):** 중앙 정렬 2줄 요약 및 기준일 표기

## 5. 핵심 컴포넌트 규격
- **Solid Border Card (시그니처):**
  ```css
  background: #FFFFFF;
  border: 2px solid #16161D;
  border-radius: 14px;
  box-shadow: 0 4px 0 #16161D; /* 블러 없는 하드 쉐도우 */
  ```
- **Pastel Card:** 둥근 모서리 `12px`, 옅은 보더 `1.5px solid rgba(22, 22, 29, 0.12)`, 불릿 리스트 중심
- **반응형 브레이크포인트:** `820px` 이하 1열/2열 전환, `520px` 이하 전체 1열 스택

## 6. AI 재생성 시 제약 사항 (Prompt Guardrails)
- 그라데이션, 블러(blur) 그림자, 과한 유리질감(glassmorphism) 사용 금지
- 외부 JS 프레임워크 없이 단일 HTML/CSS 파일로 완결할 것
- 섹션 배경색은 반드시 **Yellow / White / Dark** 교차 리듬을 유지할 것
