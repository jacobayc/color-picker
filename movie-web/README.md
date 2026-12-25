# movie-web

스크롤에 반응해서 영상이 앞뒤로 부드럽게 재생되는 시네마틱 웹사이트 템플릿입니다.

## 실행 방법

```bash
cd /home/antigravity/movie-web
python3 -m http.server 4173
```

브라우저에서 `http://localhost:4173`을 열면 됩니다.

## 내 영상 넣는 방법

1. **드래그 앤 드롭 / 파일 선택**: 오른쪽 상단 `영상 불러오기` 버튼을 누르거나 MP4/WebM/MOV 파일을 화면에 끌어다 놓습니다.
2. **기본 영상으로 고정**: 이 폴더에 `video.mp4` 이름으로 저장하면 페이지 로드 시 자동으로 적용됩니다.

## 스크롤이 끊길 때 (권장 인코딩)

브라우저에서 스크롤로 영상을 탐색(seek)할 때 키프레임 간격이 길면 버벅일 수 있습니다. `ffmpeg`로 키프레임을 촘촘하게 다시 인코딩하면 훨씬 부드럽습니다.

```bash
ffmpeg -i input.mp4 -c:v libx264 -g 10 -keyint_min 10 -movflags faststart -an video.mp4
```

## 문구 수정

`index.html`의 `.chapter` 요소에 있는 `data-start`, `data-end` (0.0 ~ 1.0) 값으로 스크롤 구간별 텍스트를 자유롭게 바꿀 수 있습니다.
