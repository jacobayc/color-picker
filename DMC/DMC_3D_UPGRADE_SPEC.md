# 상암 DMC 3D 맵 전면 고도화 설계서 (Option 1: API 키 없는 독립형 Three.js PBR 리빌드)

> **목표**: 외부 지도 API 키·유료 타일·런타임 네트워크 의존성 **0개**로, 현재 `/DMC`의 치명적 렌더링 버그(외벽 앞뒷면 뒤집힘, Mipmap 아틀라스 줄무늬, 저해상도 위성 바닥 뭉개짐, 철도 시설 48m 장벽, AABB 충돌 벽)를 완전히 해결하고 **도보·자전거 눈높이(1.8m)에서도 선명하고 입체감 있는 독립형 Three.js PBR 도시 탐색 맵**으로 전면 재구축한다.
>
> **작성 대상 실행 에이전트**: `Neon High` (최소 토큰 소비 · 1회성 일괄 구현 최적화)

---

## 0. Neon High 실행 에이전트 필독: 토큰 절약 수칙

> **절대 금지**
> 현행 `DMC/index.html`(약 1.52MB)의 **147~149번 줄**에는 아래 3개의 초장문 단일 라인 데이터가 인라인되어 있다.
> - `147행`: `SAT_DATA_URI` (약 890KB, Base64 JPEG `1536×1248`)
> - `148행`: `ATLAS_DATA_URI` (약 360KB, Base64 JPEG `2048×1024`)
> - `149행`: `WORLD` JSON (약 224KB, DEM + 건물 1,447동 + 수목 542그루 + 랜드마크 13개)
>
> **`DMC/index.html` 전체를 `view_file`로 읽거나 `replace_file_content`로 직접 수정하지 말 것.** 컨텍스트가 즉시 폭발한다.

### 1단계: 자동 추출 스크립트로 데이터 분리 (컨텍스트 소비 0)
반드시 Node.js(`node -e ...`) 또는 Python 스크립트로 `DMC/index.html`을 디스크에서 직접 파싱해 아래 작업을 수행한다.

1. **`SAT_DATA_URI` → `DMC/assets/satellite.jpg`** 바이너리 JPEG 파일로 디코딩·저장 (`1536×1248`, RGB, 약 668KB). LLM 컨텍스트에 Base64 문자열을 절대 출력하지 않는다.
2. **`WORLD` JSON → `DMC/data/world-data.js`** (`export const WORLD = ...;`)로 저장하되, **Section 4의 데이터 정제 규칙**(철도 시설 높이 교정, 이상치 캡핑)을 스크립트 내부에서 즉시 적용한다.
3. **`ATLAS_DATA_URI`는 폐기**한다. 런타임 Canvas2D 프로시저럴 PBR 텍스처 생성기(`DMC/js/textures.js`)로 대체해 **360KB를 제거**하고, Mipmap 경계 줄무늬(Seam)를 원천 차단한다.

### 추출 스크립트 예시 (Python 3)
```bash
python3 - <<'EOF'
import base64, json, os, re

os.makedirs("DMC/assets", exist_ok=True)
os.makedirs("DMC/data", exist_ok=True)

with open("DMC/index.html", "r", encoding="utf-8") as f:
    src = f.read()

# 1. satellite.jpg 추출
sat_m = re.search(r'const SAT_DATA_URI = "data:image/jpeg;base64,([^"]+)";', src)
assert sat_m, "SAT_DATA_URI not found"
with open("DMC/assets/satellite.jpg", "wb") as out:
    out.write(base64.b64decode(sat_m.group(1)))

# 2. WORLD 파싱 및 오류 장벽 교정
world_m = re.search(r'const WORLD = (\{.*?\});', src)
assert world_m, "WORLD not found"
world = json.loads(world_m.group(1))

overrides = {
    134: (7, 8.5),   # 경의선 수색~DMC 철도 시설물
    764: (7, 9.5),   # 수색차량사업소 중검수고
    765: (7, 9.0),   # 수색차량사업소 부속동
}
for idx, (slot, h) in overrides.items():
    if idx < len(world["buildings"]):
        world["buildings"][idx][0] = slot
        world["buildings"][idx][1] = h

with open("DMC/data/world-data.js", "w", encoding="utf-8") as out:
    out.write("export const WORLD = ")
    json.dump(world, out, ensure_ascii=False, separators=(",", ":"))
    out.write(";\n")

print("Extracted satellite.jpg and world-data.js successfully.")
EOF
```

### 빌드리스(Buildless) 정적 호환성 규약
- **API 키 0개 / 유료 타일 0개 / 런타임·빌드타임 외부 지도 API(Overpass 등) 의존 0개**.
- 현행 `DMC/index.html` 7번 줄의 내부 전용 스크립트(`https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js`)를 **반드시 제거**한다.
- 저장소 내 `/mountain/`과 동일한 스택을 사용한다:
  - 순수 CSS (`DMC/styles.css`) + Pretendard & JetBrains Mono 웹폰트
  - Three.js `0.170.0` `importmap`:
    ```html
    <script type="importmap">
      {
        "imports": {
          "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
          "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"
        }
      }
    </script>
    ```
- `scripts/build-public.mjs`는 `DMC/` 하위의 `.html`, `.css`, `.js`, `.jpg`를 그대로 `dist/DMC/`로 복사하고 `*.md` 파일은 자동 제외한다.

---

## 1. 현행 `/DMC` 문제 진단 요약 (Root-Cause Analysis)

`Neon High`가 동일한 실수를 반복하지 않도록, 현행 `DMC/index.html`에서 확인된 5가지 결함을 기록한다.

| 구분 | 현행 결함 | 원인 (검증 완료) | 해결 전략 |
| :--- | :--- | :--- | :--- |
| **치명적 버그 #1** | 전 건물(1,447동) 앞벽이 투명하게 사라지고 내부 뒷벽만 병풍처럼 보임 | `WORLD.buildings` 폴리곤이 `(x, z)` 평면에서 `signedArea > 0` 정렬인데, 기존 `558~561행`이 `(a,baseY) → (c,baseY) → (c,topY)`로 삼각형을 만들어 외적이 **안쪽**을 향함 + `gl.CULL_FACE` 활성 | Section 3의 검증된 CCW 공식으로 전면 교체 (`THREE.FrontSide`) |
| **치명적 버그 #2** | 모든 외벽 타일 경계에 격자 줄무늬(Seam) 발생 | 단일 아틀라스에서 `fract(vUV)` 타일링을 하면서 `LINEAR_MIPMAP_LINEAR` Mipmap을 켜, UV 불연속(`0.99 → 0.0`)에서 미분값이 폭발해 최저 Mip 픽셀이 섞임 | 아틀라스 폐기, 슬롯별 독립 `512×512` POT 텍스처 + `RepeatWrapping` |
| **구조 한계 #1** | 지상 눈높이(1.8m)에서 바닥이 흐릿한 얼룩 수프로 뭉개짐 | `1536×1248` 위성사진을 `2073.2×1669.8m`에 씌워 **1.35m/px** 해상도뿐이며, 도로·차선·보도·연석 3D 메쉬가 없음 | 멀티스케일 마이크로 노이즈 합성 지형 + OSM/수동 정제 벡터 3D 도로·차선·연석·불광천 수면 |
| **구조 한계 #2** | 220~315m 거대 회색 장벽이 시야를 차단 & 대각선 도로가 투명 벽에 막힘 | 철도·차량기지 저층 건물(`#134`, `#764`, `#765`)에 `h = 48.0m`가 잘못 부여됨 + 충돌 판정이 회전 없는 AABB 박스 | Section 4 높이 하향 교정 + `64m` 공간 해시 기반 2D 선분-원 슬라이딩 충돌 |
| **구조 한계 #3** | 평지붕 단조 박스, 그림자/반사 부재, 박스 3개짜리 나무 | 그림자 맵·환경맵·옥상 파라펫·1층 상가층 분리 없음 | Three.js PBR + 플레이어 추적 `2048` 그림자 + PMREM 환경맵 + 3단 건물 + 8대 랜드마크 프리팹 + `InstancedMesh` 다면체 수목 |

---

## 2. 목표 아키텍처 & 모듈 구조

```mermaid
flowchart TD
    subgraph StaticData ["정적 데이터 계층 (API 키 0개)"]
        SAT["DMC/assets/satellite.jpg<br/>1536×1248 위성 색감 베이스"]
        WD["DMC/data/world-data.js<br/>정제된 DEM + 1,447 건물 + 수목 + 랜드마크"]
        RD["DMC/data/dmc-roads.js<br/>간선·보조도로 + DMS + 철도 + 불광천"]
    end

    subgraph Core ["렌더링 코어 & 텍스처"]
        TEX["DMC/js/textures.js<br/>512×512 프로시저럴 PBR 텍스처"]
        MAIN["DMC/js/main.js<br/>Renderer, 추적 그림자, Sky, PMREM, Bloom"]
    end

    subgraph SceneBuilders ["3D 월드 빌더"]
        TR["DMC/js/terrain-roads.js<br/>DEM 지형 + 도로/차선/연석/철도/수면"]
        BLD["DMC/js/buildings.js<br/>일반 건물 3단 배칭 (≤10 드로우콜)"]
        LM["DMC/js/landmarks.js<br/>상암 8대 시그니처 프리팹"]
        PT["DMC/js/props-traffic.js<br/>InstancedMesh 수목·가로등·차량·전동차"]
    end

    subgraph Gameplay ["물리 & HUD"]
        PHY["DMC/js/physics-controls.js<br/>64m 공간 해시 2D 슬라이딩 충돌 & 3모드 카메라"]
        HUD["DMC/js/minimap-hud.js<br/>하이브리드 미니맵 + 3D 지명 배지"]
    end

    SAT --> TR
    SAT --> HUD
    WD --> TR
    WD --> BLD
    WD --> LM
    WD --> PT
    WD --> PHY
    WD --> HUD
    RD --> TR
    RD --> PT
    RD --> HUD
    TEX --> TR
    TEX --> BLD
    TEX --> LM
    TR --> MAIN
    BLD --> MAIN
    LM --> MAIN
    PT --> MAIN
    PHY --> MAIN
    HUD --> MAIN
```

### 디렉토리 및 파일 구성 (`/mountain/` 패턴 준수)
```text
DMC/
├── DMC_3D_UPGRADE_SPEC.md    # 본 설계서 (scripts/build-public.mjs가 dist에서 자동 제외)
├── index.html                # 시맨틱 HUD 마크업, 로딩 베일, WebGL 폴백, importmap (< 220줄)
├── styles.css                # 다크 글래스모피즘 HUD, 필 버튼, 배지, 핸들바, 모바일 패드
├── assets/
│   └── satellite.jpg         # DMC/index.html에서 추출된 1536×1248 위성 이미지
├── data/
│   ├── world-data.js         # 정제된 WORLD export (DEM, buildings, trees, landmarks)
│   └── dmc-roads.js          # 상암 간선/보조도로, DMS, 경의선/공항철도, 불광천 폴리라인
└── js/
    ├── main.js               # WebGLRenderer, 그림자, Sky Dome, PMREM, Bloom, 메인 루프
    ├── textures.js           # Canvas2D 기반 512×512 POT PBR 텍스처 생성기
    ├── terrain-roads.js      # 멀티스케일 DEM 지형, 3D 도로/차선/횡단보도/14cm 연석/철도/수면
    ├── buildings.js          # 일반 건물 3단(1층 로비·상가 / 기준층 / 파라펫·설비) 배칭
    ├── landmarks.js          # 상암 8대 시그니처 랜드마크 커스텀 프로시저럴 3D 프리팹
    ├── props-traffic.js      # InstancedMesh 가로수·가로등·신호등·차량 60대·전동차 2편성
    ├── physics-controls.js   # 64m 공간 해시 2D 선분-원 슬라이딩 충돌 + 도보/자전거/드론 물리
    └── minimap-hud.js        # 위성+벡터 도로 오버레이 미니맵(클릭 이동), 3D 투영 지명 배지
```

---

## 3. 좌표계 및 기하 불변식 (Coordinate & Geometry Invariants)

구현 시 단 하나의 축 반전·법선 뒤집힘도 발생하지 않도록 아래 수식을 **그대로** 사용한다.

### 3.1 월드 좌표계 & 위경도 변환
- 월드 크기: `W_W = 2073.2` (`x ∈ [-1036.6, +1036.6]`), `W_H = 1669.8` (`z ∈ [-834.9, +834.9]`)
- 중심 좌표: `latMid = 37.581`, `lonMid = 126.89025000000001`
- 축 정의 (Three.js 오른손 좌표계):
  - `+X`: 동쪽 (East)
  - `+Y`: 해발 고도 위쪽 (Up, meters)
  - `+Z`: 남쪽 (South)
- 변환 상수 및 함수:
  ```js
  export const M_PER_LAT = 111320.0;
  export const M_PER_LON = 111320.0 * Math.cos(WORLD.latMid * Math.PI / 180); // ≈ 88219.41

  export const toLat = (z) => WORLD.latMid - z / M_PER_LAT;
  export const toLon = (x) => WORLD.lonMid + x / M_PER_LON;
  export const toWorldX = (lon) => (lon - WORLD.lonMid) * M_PER_LON;
  export const toWorldZ = (lat) => (WORLD.latMid - lat) * M_PER_LAT;
  ```

### 3.2 DEM 바이리니어 보간 `getElev(x, z)`
- 격자: `DEM_W = 112`, `DEM_H = 90`, 고도 범위: `3.4m ~ 143.6m`
  ```js
  export function getElev(x, z) {
    const u = Math.max(0, Math.min(0.9999, (x / WORLD.w) + 0.5)) * (WORLD.demW - 1);
    const v = Math.max(0, Math.min(0.9999, (z / WORLD.h) + 0.5)) * (WORLD.demH - 1);
    const ix = Math.floor(u), iy = Math.floor(v);
    const fx = u - ix, fy = v - iy;
    const ix1 = Math.min(WORLD.demW - 1, ix + 1);
    const iy1 = Math.min(WORLD.demH - 1, iy + 1);
    const h00 = WORLD.dem[iy * WORLD.demW + ix];
    const h10 = WORLD.dem[iy * WORLD.demW + ix1];
    const h01 = WORLD.dem[iy1 * WORLD.demW + ix];
    const h11 = WORLD.dem[iy1 * WORLD.demW + ix1];
    return (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;
  }
  ```

### 3.3 위성 텍스처 UV 매핑 규약
- `satellite.jpg` 로드 시 **`satTex.flipY = false; satTex.colorSpace = THREE.SRGBColorSpace;`** 설정 시:
  - `u = (x / W_W) + 0.5` (`x = -W_W/2 → u = 0`, 서쪽)
  - `v = (z / W_H) + 0.5` (`z = -W_H/2 → v = 0`, 북쪽 / `z = +W_H/2 → v = 1`, 남쪽)
- 만약 Three.js 기본값 `flipY = true`를 사용한다면 **반드시** `v = 1.0 - ((z / W_H) + 0.5)`를 사용해야 남북이 뒤집히지 않는다.

### 3.4 외벽 · 옥상 삼각형 정점 순서 (Front-Face `CCW` 보장 공식)
> **가장 중요한 섹션.** `THREE.FrontSide` 기본 컬링에서 앞벽이 절대 사라지지 않도록 아래 부호와 순서를 엄격히 준수한다.

1. 폴리곤 `pts = [[x0, z0], [x1, z1], ...]`에 대해 부호 면적을 계산:
   ```js
   let signedArea = 0;
   for (let i = 0; i < pts.length; i++) {
     const a = pts[i], b = pts[(i + 1) % pts.length];
     signedArea += a[0] * b[1] - b[0] * a[1];
   }
   if (signedArea < 0) pts.reverse(); // 항상 signedArea > 0 유지
   ```
2. 연속된 두 정점 `a = pts[i]`, `c = pts[(i + 1) % pts.length]`에 대해:
   - 변 벡터: `dx = c[0] - a[0]`, `dz = c[1] - a[1]`, `segLen = Math.hypot(dx, dz)`
   - **바깥 단위 법선**: `nx = dz / segLen`, `nz = -dx / segLen`
   - **정확한 외벽 CCW 삼각형 2개**:
     - Tri 1: `(c[0], baseY, c[1]) → (a[0], baseY, a[1]) → (a[0], topY, a[1])`
     - Tri 2: `(c[0], baseY, c[1]) → (a[0], topY, a[1]) → (c[0], topY, c[1])`
   - UV 매핑 (바닥 `v = 0` → 상단 `v = vRepeat`):
     - Tri 1 UV: `(uRepeat, 0) → (0, 0) → (0, vRepeat)`
     - Tri 2 UV: `(uRepeat, 0) → (0, vRepeat) → (uRepeat, vRepeat)`
   - **외적 검증식**:
     - `(v1 - v0) × (v2 - v0) = (a.x - c.x, 0, a.z - c.z) × (0, topY - baseY, 0)` (동일 정점 `(a.x, y, a.z)` 수직 벡터 성분에 의해 `(a.x - c.x, 0, a.z - c.z) × (a.x - c.x, topY - baseY, a.z - c.z)`와 동치)
     - 결과: `((topY - baseY) * (c.z - a.z), 0, -(topY - baseY) * (c.x - a.x))`
     - 바깥 법선 `(nx, 0, nz)`와의 내적 = `(topY - baseY) * segLen > 0` ✅ (100% 바깥쪽이 앞면!)
3. **옥상 삼각형 (`+Y` 법선)**:
   - `signedArea > 0` 기준 Ear-Clipping(`triangulatePoly`) 결과 `(i0, i1, i2)`에 대해:
     - `(p0[0], topY, p0[1]) → (p2[0], topY, p2[1]) → (p1[0], topY, p1[1])`
     - 검증: `(p2 - p0) × (p1 - p0)`의 Y 성분 = `-(p2.x - p0.x)(p1.z - p0.z) + (p2.z - p0.z)(p1.x - p0.x)` = `signedArea_tri > 0` ✅ (`+Y` 법선)

---

## 4. 데이터 정제 규칙 & 상암 DMC 벡터 가로망/수계 명세

### 4.1 오류 장벽 폴리곤 교정 테이블 (검증 완료된 실제 인덱스)
| 인덱스 | 위치 `(x, z)` | 스팬 | 정체 추정 | 기존 `(slot, h)` | 교정 `(slot, h)` |
| :---: | :---: | :---: | :--- | :---: | :---: |
| **`#134`** | `(328.9, 43.4)` | `223×195m` | 경의선 수색~DMC 철도 시설물 (스크린샷 정면 장벽) | `(1, 48.0)` | **`(7, 8.5)`** |
| **`#764`** | `(-153.7, -325.4)` | `315×279m` | 수색차량사업소 중검수고 | `(6, 48.0)` | **`(7, 9.5)`** |
| **`#765`** | `(-176.5, -302.0)` | `143×126m` | 수색차량사업소 부속동 | `(1, 48.0)` | **`(7, 9.0)`** |

- **일반 방어 규칙** (`buildings.js` 안전장치):
  - 비-랜드마크 건물 중 폴리곤 **OBB(최소 외접 직사각형)** 기준 `장변 > 130m`이고 `면적 / OBB면적 > 0.65`이며 `장변 / 단변 > 4.5`이면 높이를 `Math.min(h, 11.0)`, `slot = 7`로 캡핑한다.

### 4.2 시그니처 프리팹 대체 인덱스 목록 (`HERO_BUILDING_INDICES`)
일반 건물 압출기(`buildings.js`)에서는 **건너뛰고**(`new Set([787, 769, 770, 771, 772, 712, 710, 39, 31, 154, 829, 984])`), `landmarks.js`에서 커스텀 프로시저럴 3D 건축 프리팹으로 대체한다.

| `bldg` 인덱스 | 랜드마크 | 중심 `(x, z)` | 기준 높이 |
| :---: | :--- | :---: | :---: |
| `#787` | **TRUTEC 빌딩** | `(-192.0, -11.5)` | `54.0m` (표시 `64m`) |
| `#769, #770, #771, #772` | **MBC 상암 신사옥 복합단지** | `(66.2, -2.2)` | 경영 `72m`, 방송 `52m`, 포디움 `14.8m` |
| `#712` | **SBS 프리즘타워** | `(235.8, 136.9)` | `81.0m` |
| `#710` | **YTN 뉴스퀘어** | `(164.7, 209.9)` | `82.0m` |
| `#39` | **CJ ENM 센터** | `(116.5, 279.1)` | `84.0m` |
| `#31` | **누리꿈스퀘어** | `(-4.9, 203.4)` | `59.2m` |
| `#154` | **한샘 상암사옥** | `(753.3, 542.0)` | `100.0m` |
| `#829` | **서울일본인학교** | `(-518.5, -283.2)` | `18.5m` |
| `#984` | **수색역 선상역사** | `(485.0, 5.0)` | `14.0m` |
| *(신규 배치)* | **DMC역 복합선상역사** | `(763.1, 500.9)` | `22.0m` |

> **충돌 데이터 주의**: `HERO_BUILDING_INDICES` 건물은 일반 압출만 생략하되, **다각형 충돌(`physics-controls.js`)에는 원본 `WORLD.buildings` 폴리곤을 그대로 유지**하거나 프리팹 전용 충돌 폴리곤을 등록해 플레이어가 랜드마크를 뚫고 지나가지 않도록 한다.

### 4.3 상암 DMC 벡터 가로망·철도·불광천 명세 (`DMC/data/dmc-roads.js`)
모든 좌표는 월드 로컬 `(x, z)` 미터 단위다. 곡선 보간은 `CatmullRomCurve3(pts, false, 'centripetal', 0.5)`로 스무딩한다.

```js
export const DMC_ROADS = [
  {
    id: 'seongam', name: '성암로', type: 'arterial', lanes: 6, width: 24, sidewalk: 4.5, cycleway: true,
    pts: [[-960,-550], [-555,-260], [-193,22], [66,44], [255,118], [520,325], [763,515], [1010,705]]
  },
  {
    id: 'worldcup_buk', name: '월드컵북로', type: 'arterial', lanes: 6, width: 28, sidewalk: 5.0, cycleway: true,
    pts: [[-980,-225], [-520,45], [-45,248], [105,330], [395,540], [700,765]]
  },
  {
    id: 'susaek', name: '수색로', type: 'arterial', lanes: 6, width: 24, sidewalk: 4.0, cycleway: false,
    pts: [[-680,-705], [-120,-270], [280,42], [540,242], [860,490]]
  },
  {
    id: 'dms', name: '매봉산로 · DMS 미디어스트리트', type: 'plaza_road', lanes: 4, width: 16, sidewalk: 6.0, cycleway: false,
    pts: [[315,70], [236,141], [169,207], [117,284], [35,395]]
  },
  {
    id: 'wc54', name: '월드컵북로54길 (상암문화광장 축)', type: 'plaza_road', lanes: 4, width: 22, sidewalk: 5.5, cycleway: false,
    pts: [[125,-60], [66,-2], [-6,204], [-80,320]]
  },
  {
    id: 'wc56', name: '월드컵북로56길 (TRUTEC 축)', type: 'collector', lanes: 4, width: 18, sidewalk: 4.0, cycleway: false,
    pts: [[-130,-80], [-193,-15], [-285,95], [-365,190]]
  },
  {
    id: 'wc48', name: '월드컵북로48길 · 상암산로', type: 'collector', lanes: 2, width: 16, sidewalk: 3.5, cycleway: true,
    pts: [[-480,-360], [-555,-283], [-645,-170], [-755,-45]]
  },
  {
    id: 'dmc_transfer', name: 'DMC역 환승로 · 백련산로', type: 'collector', lanes: 4, width: 20, sidewalk: 4.0, cycleway: false,
    pts: [[835,415], [763,501], [670,615], [580,730]]
  }
];

export const DMC_RAIL = {
  id: 'gyeongui_arex', name: '경의중앙선 · 공항철도', width: 32, tracks: 4,
  pts: [[-740,-780], [-200,-350], [240,-10], [490,185], [763,485], [1010,680]]
};

export const DMC_STREAM = {
  id: 'bulgwangcheon', name: '불광천', width: 26, pathWidth: 4.5,
  pts: [[1030,400], [955,535], [895,645], [820,745], [725,830]]
};
```

- **건물 간섭 처리**:
  - 도로·보도 메쉬는 `y = getElev(x, z) + 0.06m`(차도), `+0.20m`(보도), 교차점 Z-fighting 방지를 위해 `arterial` > `collector` > `plaza_road` 순으로 `0.015m` 미세 단차 또는 `polygonOffset` 부여.
  - 건물 외벽 기단은 `baseY = groundY - 3.5m`까지 묻어 경사면 부유를 방지하되, 건물 내부가 불투명하게 닫혀 있으므로 도로 리본이 건물 외곽선과 일부 스쳐도 시각적 파고듦 없이 자연스럽게 연석으로 마감된다.
  - **가로수·가로등 자동 배치 시 `isInsideAnyBuilding(x, z, margin=2.2)` 검사**로 건물 내부 스폰을 100% 차단한다.

---

## 5. 바닥(지형 · 도로 · 연석 · 수면) 고해상도 렌더링 (`terrain-roads.js`, `textures.js`)

### 5.1 지형 멀티스케일 디테일 셰이딩
- `MeshStandardMaterial({ map: satTex, roughness: 0.96, metalness: 0.0 })`에 `onBeforeCompile`을 주입한다:
  - 버텍스 셰이더에서 `vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;` 전달.
  - 프래그먼트 셰이더에서 고주파 절차적 노이즈(2옥타브: `vWorldPos.xz * 0.45`, `vWorldPos.xz * 1.9`)를 계산해 베이스 위성 색상에 `±12%` 미세 명도·그레인 변조를 곱한다.
  - 효과: `1536×1248` 위성사진의 공원·산지·블록 색감은 유지하면서 **1.8m 눈높이에서도 1.35m 픽셀 계단이 전혀 보이지 않음**.

### 5.2 3D 도로 리본 & 14cm 입체 연석(Curb)
- `textures.js`에서 `512×512` POT(2의 거듭제곱) `CanvasTexture`를 생성하고, `wrapS = wrapT = THREE.RepeatWrapping`, `anisotropy = renderer.capabilities.getMaxAnisotropy()`를 적용한다.
- **차도 메쉬** (`y = groundY + 0.06m`):
  - 아스팔트 노이즈 알베도 + `bumpMap` + `roughnessMap(0.84~0.94)`
  - 중앙 황색 복선(도로 폭 중앙), 백색 차선 점선(`lanes` 수에 맞게 자동 배치), 주요 랜드마크·교차로 부근 정지선 및 횡단보도 흰 줄무늬 데칼
- **인도 & 연석 메쉬**:
  - 차도 양측 가장자리에서 `y = 0.06m → 0.20m`로 수직 상승하는 **14cm 화강석 연석(Curb) 옆면**
  - 상단 보도블록 타일(`sidewalk` 폭, `RepeatWrapping`), `cycleway: true` 구간은 보도 내측 `2.0m` 폭 **테라코타 레드 우레탄 자전거 전용도로** 스트립 포함
- **경의중앙선·공항철도 회랑**:
  - 자갈 도상(`ballast` 노이즈) 위 4조(복복선) 금속 레일 띠(`metalness: 0.8, roughness: 0.32`)와 침목 패턴 텍스처
- **불광천 수면 & 자전거길**:
  - 수면(`y = getElev(x, z) - 0.6m`): 프로시저럴 잔물결 `normalMap`을 매 프레임 `offset.y += dt * 0.08`로 스크롤, `MeshPhysicalMaterial` (`roughness: 0.14, metalness: 0.1, clearcoat: 1.0, envMapIntensity: 1.4`)로 하늘빛 반사
  - 양안 둔치: 초지 사면 + `4.5m` 폭 산책로/붉은 자전거길

---

## 6. 일반 건물 3단 건축 고도화 & 8대 랜드마크 프리팹

### 6.1 8종 외벽 아키타입 PBR 텍스처 세트 (`textures.js`)
기존 아틀라스를 완전히 제거하고, 각 슬롯마다 독립 `512×512` 캔버스로 **`map`, `roughnessMap`, `bumpMap`, `emissiveMap`** 4종을 생성한다 (`emissiveMap`은 창문 셀 단위로 랜덤 점등 마스크 생성, 밤 시간대 `emissiveIntensity`를 `0.0 → 1.6`으로 보간).

| 슬롯 | 건축 아키타입 | 창호/외장 특징 | `roughness` (창 / 벽) | `metalness` |
| :---: | :--- | :--- | :---: | :---: |
| `0` | 크리스탈 커튼월 | 밝은 청록 반사유리 + 얇은 실버 멀리언 | `0.10 / 0.45` | `0.35` |
| `1` | 미디어 유리타워 | 딥 블루/차콜 글라스 + 층간 스팬드럴 바 | `0.12 / 0.55` | `0.30` |
| `2` | 알루미늄 루버 오피스 | 수평 메탈 핀 + 띠창 | `0.16 / 0.62` | `0.25` |
| `3` | 캠퍼스 브릭/베이지 | 따뜻한 테라코타·베이지 석재 + 정방 창호 | `0.18 / 0.88` | `0.04` |
| `4` | 모던 아파트 | 밝은 아이보리·그레이 콘크리트 + 발코니/섀시 | `0.20 / 0.90` | `0.02` |
| `5` | 저층 상가·다세대 | 벽돌/스타코 + 다양한 비율의 창호 | `0.22 / 0.92` | `0.02` |
| `6` | 하이테크 다크메탈 R&D | 어두운 티타늄 패널 + 코너 유리 모듈 | `0.14 / 0.52` | `0.38` |
| `7` | 철도역사·산업시설 | 골강판 메탈/콘크리트 + 고창(Clerestory) | `0.35 / 0.85` | `0.22` |

### 6.2 일반 건물 3단 구조 & 배칭 (`buildings.js`)
드로우콜을 **10회 이내**로 유지하기 위해 슬롯별(0~7) 단일 `BufferGeometry`로 병합(merge)하고, 1층 상가·옥상 파라펫·기계실도 각각 단일 병합 메쉬로 생성한다.
1. **1층 로비·상가 포디움 (`0 ~ min(4.2m, h)`)**: 어두운 화강석 프레임 + 쇼윈도 유리(야간 따뜻한 실내광 `emissive`). 단, `slot === 4, 5, 7` 중 `h < 10m` 저층 건물은 간소화 가능.
2. **기준층 (`4.2m ~ h`)**: 위 8종 슬롯 PBR 텍스처 매핑 (`u = segLen / 16`, `v = height / 14`). **반드시 Section 3.4의 CCW Winding 공식 사용**.
3. **옥상 파라펫 & 설비 (`h ~ h + 0.9m`)**:
   - 폴리곤 각 변을 따라 바깥 두께 `0.45m`, 높이 `0.85m` 콘크리트 난간(Parapet) 림 압출 → 원경/드론 뷰에서 칼 같은 박스 모서리를 입체 건축물처럼 보이게 함.
   - 옥상 바닥은 우레탄 방수/자갈 디테일 + 위성 UV 색감 혼합.
   - 풋프린트 면적 `>= 250m²`이고 높이 `>= 12m`인 건물 옥상 중심에 기계실 펜트하우스 박스(높이 `2.8~4.5m`)와 냉각탑 실린더 1~2기 배치.

### 6.3 상암 8대 시그니처 랜드마크 프로시저럴 프리팹 (`landmarks.js`)
| 랜드마크 | 좌표 `(x, z)` | 전용 조형 레시피 |
| :--- | :---: | :--- |
| **TRUTEC 빌딩** | `(-192.0, -11.5)` | 1층 필로티 기둥 열주 + 정면/측면 사선 다이아몬드 커튼월 외골격 프레임 + 코너 챔퍼 리세스 + 옥상 수평 루버 크라운 |
| **MBC 상암 신사옥** | `(66.2, -2.2)` | 경영센터(72m)·방송센터(52m) 트윈 타워 + 상층부 유리 스카이브릿지 + 저층 포디움(14.8m) + 전면 대형 LED 미디어 파사드(시간대별 `emissive` 애니메이션) + 상암문화광장 바닥 패턴 & 붉은 상징 조형물 |
| **SBS 프리즘타워** | `(235.8, 136.9)` | 정면·측면을 사선으로 감싸는 은백색 프리즘 트러스 외골격(Exoskeleton) + 삼각형 유리 면 분할 + 최상단 사선 크라운 라이트 |
| **YTN 뉴스퀘어** | `(164.7, 209.9)` | 수직 알루미늄 핀(Fin)이 촘촘한 82m 타워 + 돌출 저층 뉴스룸 포디움 + 옥상 방송 송신 철탑(붉은 항공장애등 점멸) |
| **CJ ENM 센터** | `(116.5, 279.1)` | 비대칭 적층 매스(블록 오프셋 3단) + 코너 컬러 미디어 라이트 스트립(야간 시안/마젠타 포인트) + 1층 오픈 스튜디오 통유리 |
| **누리꿈스퀘어** | `(-4.9, 203.4)` | 투타워 + 중앙 원형 유리 캐노피 아트리움 & 데크 플라자 |
| **한샘 상암사옥 & DMC역** | `(753.3, 542.0)` / `(763.1, 500.9)` | 한샘 100m 수직 커튼월 트윈 코어 타워 + DMC역 아치형 스틸 트러스 선상역사 지붕 및 선로 횡단 통로(수색역 `#984` 간소 선상역사 포함) |
| **서울일본인학교 & 구룡근린공원** | `(-518.5, -283.2)` / `(-585.8, -242.7)` | 베이지·테라코타 수평 차양 L/U형 캠퍼스 + 녹색 인조잔디 운동장 및 흰 트랙 라인 + 배후 구룡공원 목재 산책 데크·파고라·벚나무 군락 |

---

## 7. Three.js PBR 라이팅 · 추적 그림자 · 후처리 (`js/main.js`)

### 7.1 렌더러 설정
```js
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
```

### 7.2 플레이어 추적형 고해상도 그림자 (Texel-Snapped Shadow Camera)
- `sunLight = new THREE.DirectionalLight(...)`, `shadow.mapSize.set(2048, 2048)`, `bias = -0.0004`, `normalBias = 0.03`.
- 그림자 절두체를 `left=-180, right=180, top=180, bottom=-180, near=20, far=900`으로 좁혀 **픽셀당 약 17.5cm 선명한 그림자** 확보.
- 매 프레임 **10m 단위 스냅**으로 이동시켜 그림자 경계 떨림(Shimmering)을 방지:
  ```js
  const sx = Math.round(player.x / 10) * 10;
  const sz = Math.round(player.z / 10) * 10;
  sunLight.target.position.set(sx, 0, sz);
  sunLight.position.set(sx + dir.x * 320, dir.y * 320, sz + dir.z * 320);
  sunLight.target.updateMatrixWorld();
  ```

### 7.3 시간대 프리셋, Sky Dome, `PMREMGenerator` 환경맵 & Bloom
- `Sky Dome`: 반지름 `1900m` `THREE.BackSide` 구체의 커스텀 `ShaderMaterial`로 천정/지평선 그라데이션 + 태양 디스크/헤일로 + 밤 별빛 렌더링.
- `PMREMGenerator`: 시간대(`day` / `sunset` / `night`) 변경 시 간소화된 `skyEnvScene`으로부터 환경맵을 재생성하여 `scene.environment`에 할당 → 유리 커튼월 빌딩의 하늘 반사 실시간 일치.
- `EffectComposer` + `RenderPass` + `UnrealBloomPass` + `OutputPass`:

| 프리셋 | 태양 방향 `(x,y,z)` | `hemi` 강도 | `fogDensity` | 건물 창문 `emissiveIntensity` | Bloom `(strength, radius, threshold)` | Exposure |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`day`** | `(0.48, 0.78, 0.38)` | `0.78` | `0.00052` | `0.0` | `(0.14, 0.35, 0.92)` | `1.08` |
| **`sunset`** | `(-0.82, 0.22, 0.35)` | `0.55` | `0.00068` | `0.95` | `(0.36, 0.45, 0.72)` | `1.02` |
| **`night`** | `(0.20, 0.85, -0.35)` | `0.28` | `0.00080` | `1.65` | `(0.58, 0.55, 0.55)` | `0.95` |

---

## 8. 거리 소품 & 라이브 트래픽 시스템 (`js/props-traffic.js`)

모든 반복 소품은 **`THREE.InstancedMesh`**로 병합해 추가 드로우콜을 **10회 이내**로 제한한다.

1. **다면체 가로수 & 공원 수목 (약 1,200+ 그루)**:
   - 기존 `WORLD.trees`(542그루) + `DMC_ROADS` 양측 보도 안쪽 **18m 간격** 자동 식재(건물 내부·교차로 제외).
   - 형상: 테이퍼 원기둥 줄기(`CylinderGeometry(0.18, 0.30, 3.6, 6)`) + 비대칭 3송이 다면체 수관(`IcosahedronGeometry(1, 1)` 인스턴스 클러스터, 인스턴스별 컬러 변주: 소나무/느티나무 짙은 녹색~연녹색, 불광천·구룡공원 벚나무 연분홍).
2. **가로등 & 교차로 신호등**:
   - `arterial`·`collector` 도로변 양측 **32m 간격** 아치형 폴 가로등 (`emissive` 헤드 메쉬를 분리해 밤·노을에 일괄 점등).
   - 주요 교차로(성암로×DMS, 성암로×월드컵북로54길, 성암로×56길, 월드컵북로×수색로 등)에 수평 붐 신호등 배치.
3. **도로 트래픽 (60대)**:
   - 성암로·월드컵북로·수색로·매봉산로 차선 오프셋을 따라 양방향 순환하는 로우폴리 승용차(흰/은/검/남색) + 서울 시내버스(파란 간선/초록 지선).
   - 전면 백색 헤드라이트·후면 적색 테일라이트 스트립(야간 Bloom 연동).
4. **경의중앙선 · 공항철도 전동차 (2편성)**:
   - `DMC_RAIL` 복선 궤도를 따라 왕복 주행하는 6량 편성 열차 (DMC역 `x=763, z=485` 및 수색역 `x=490, z=185` 부근 감속/정차 연출).

---

## 9. 정밀 다각형 슬라이딩 충돌 · 주행 물리 · HUD

### 9.1 64m 공간 해시 그리드 + 2D 선분-원 슬라이딩 충돌 (`physics-controls.js`)
- 월드 전체를 **`64m × 64m` 셀 해시 맵**(`Map<string, Segment[]>`)으로 분할하고, 모든 건물 폴리곤(`HERO_BUILDING_INDICES` 포함)의 외곽 선분 `(ax, az, bx, bz)`을 해당 선분의 AABB가 걸치는 셀에 등록.
- 매 프레임 플레이어 위치 `(px, pz)` 주변 3×3 셀의 선분만 조회해, 플레이어 반경 **`R = 1.6m`**와 선분 최단거리 `dist < R`이면 법선 방향으로 `(R - dist)`만큼 밀어내는 **벽면 슬라이딩(Wall-Sliding)** 반복(최대 2회) 적용.
- 결과: 기존 AABB 충돌의 대각선 도로 투명 벽 문제 100% 해결, 대각선 벽면도 부드럽게 미끄러져 통과.

### 9.2 3가지 이동 모드 물리 고도화
| 모드 | 속도 (기본 / Shift 부스트) | 카메라 높이 | 고유 연출 |
| :--- | :---: | :---: | :--- |
| **`walk` (도보)** | `6.0 / 13.0 m/s` | `ground + 1.8m` | 걸음 주기 미세 상하 보빙 |
| **`bike` (자전거)** | 최고 `15.0 / 26.0 m/s` | `ground + 1.85m` | 가속·관성·브레이크(`Space`)·경사도 저항 + 조향에 따른 **핸들바 SVG 롤링(`rotate`) & 카메라 뱅크각(`±3°`)** |
| **`drone` (드론)** | `58.0 / 120.0 m/s` | `ground + 8m ~ 480m` | `Q/E` 수직 승강, 부드러운 관성 감속, 충돌 미적용 |

- 초기 스폰 위치: `TRUTEC` 빌딩과 `MBC 신사옥` 사이 성암로 광폭 대로 위(`trutec.x + 55, trutec.z + 45`, `yaw = -0.95`), `TRUTEC`·서울일본인학교·구룡근린공원 방향을 정면으로 바라보도록 유지.

### 9.3 하이브리드 미니맵 & 3D 지명 배지 (`minimap-hud.js`)
- 미니맵(`176×142` 또는 고해상도 `2×`): `satellite.jpg` 배경 + 반투명 다크 틴트 + `DMC_ROADS` 주요 도로 라인/철도 점선/불광천 파란 라인 + 랜드마크 핀(히어로 강조) + 플레이어 시야 콘. 클릭 시 해당 월드 좌표로 `teleportTo(wx, wz)`(건물 내부면 최단 외부 오프셋 탐색).
- 3D 투영 지명 배지: `Vector3.project(camera)` 기반 화면 투영, 거리 페이드(`950~1350m`), 화면 겹침 방지 밀어내기 유지.

### 9.4 부록 — 루트 허브(`/index.html`) 연동 가이드 (선택 사항, Phase 5 이후)
구현 완료 후 루트 `index.html`의 `ROUTES` 배열(`interactive` 카테고리)에 아래 항목을 추가하고, 카테고리 카운트(`전체 12 → 13`, `3D · 인터랙티브 3 → 4`)를 업데이트한다.
```js
{
  title: '상암 DMC 3D',
  path: '/DMC',
  href: './DMC/',
  category: 'interactive',
  categoryLabel: '3D · 인터랙티브',
  shortcut: '',
  accent: 'blue',
  description: '상암 DMC 1,447동 실사 지형·주요 랜드마크·도로망·트래픽을 도보·자전거·드론으로 탐험하는 3D 도시 맵',
  keywords: 'dmc sangam mbc sbs trutec 3d map 상암 디지털미디어시티 지도 자전거',
  icon: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"></path>'
}
```

---

## 10. Neon High 구현 단계별 실행 플랜 & 검증 체크리스트

### 5-Phase 실행 순서
- [ ] **Phase 1 — 데이터 추출 & 가로망 구축**
  - Section 0 파이썬 스크립트로 `DMC/assets/satellite.jpg` 및 정제된 `DMC/data/world-data.js` 생성.
  - `DMC/data/dmc-roads.js` 작성 (Section 4.3 좌표 그대로 반영).
- [ ] **Phase 2 — 엔트리·스타일·텍스처·렌더 코어**
  - `DMC/index.html` (내부 gstatic tailwind 제거, Three.js `0.170.0` `importmap`, `< 220`줄)
  - `DMC/styles.css`
  - `DMC/js/textures.js` (8종 건물 PBR + 아스팔트/보도/자갈/잔디/수면 노멀)
  - `DMC/js/main.js` (Renderer, 추적 그림자, Sky Dome, PMREM, Bloom, 시간대 전환)
- [ ] **Phase 3 — 지형·도로·일반 건물 3단 배칭**
  - `DMC/js/terrain-roads.js` (멀티스케일 노이즈 지형, 3D 도로/차선/횡단보도/14cm 연석/철도/불광천)
  - `DMC/js/buildings.js` (Section 3.4 **CCW 공식 엄수**, 1층 상가·기준층·옥상 파라펫/설비, `HERO_BUILDING_INDICES` 제외)
- [ ] **Phase 4 — 시그니처 랜드마크 & 소품/트래픽**
  - `DMC/js/landmarks.js` (Section 6.3 8대 랜드마크 프리팹)
  - `DMC/js/props-traffic.js` (`InstancedMesh` 다면체 수목·가로등·신호등·차량 60대·전동차 2편성)
- [ ] **Phase 5 — 물리·미니맵·빌드 & 시각 검증**
  - `DMC/js/physics-controls.js` (64m 공간 해시 2D 슬라이딩 충돌, 자전거 롤링/뱅크)
  - `DMC/js/minimap-hud.js` (위성+도로 하이브리드 미니맵, 3D 투영 배지)
  - `node scripts/build-public.mjs` 실행 → `dist/DMC/`에 `.html`, `.css`, `.js`, `.jpg` 포함 및 `.md` 제외 확인
  - 브라우저에서 3개 검증 항목 확인:
    1. 콘솔 에러 `0건` (외부 CDN 및 로컬 모듈 로딩 정상)
    2. **건물 앞벽 정상 렌더링**(내부 뒷벽 투시/부유 없음) + **Mipmap 타일 줄무늬 없음**
    3. 낮/노을/밤 전환, 그림자 접지, 도보/자전거/드론 이동, 성암로·대각선 도로 슬라이딩 주행 정상

### 사용자용 Neon High 전달 프롬프트 (복사·붙여넣기용)
```text
DMC/DMC_3D_UPGRADE_SPEC.md 설계서를 기준으로 /DMC 3D 맵을 Phase 1~5까지 전면 리빌드해줘.
주의사항:
- 기존 DMC/index.html (1.52MB)을 view_file로 통째로 읽지 말고, 설계서 Section 0의 Python 스크립트로 satellite.jpg와 world-data.js를 먼저 추출해.
- 설계서 Section 3.4의 CCW 외벽 삼각형 공식과 Section 4의 오류 장벽 교정(#134, #764, #765)을 반드시 지켜줘.
- 외부 API 키 없이 Three.js 0.170.0 importmap + 순수 CSS로 구현하고, 완료 후 build-public.mjs 검증과 브라우저 시각 확인까지 해줘.
```
