(() => {
  const track = document.getElementById("cinema-track");
  const stage = document.getElementById("cinema-stage");
  const video = document.getElementById("scroll-video");
  const canvas = document.getElementById("demo-canvas");
  const ctx = canvas.getContext("2d");
  const videoInput = document.getElementById("video-input");
  const dropOverlay = document.getElementById("drop-overlay");
  const statusBadge = document.getElementById("status-badge");
  const progressBar = document.getElementById("progress-bar");
  const timeReadout = document.getElementById("time-readout");
  const percentReadout = document.getElementById("percent-readout");
  const scrollHint = document.getElementById("scroll-hint");
  const chapters = Array.from(document.querySelectorAll(".chapter"));

  let hasVideo = false;
  let videoDuration = 12; // fallback demo duration (seconds)
  let targetProgress = 0;
  let currentProgress = 0;
  let objectUrl = null;

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "00:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function getScrollProgress() {
    const rect = track.getBoundingClientRect();
    const maxScroll = Math.max(track.offsetHeight - window.innerHeight, 1);
    const scrolled = -rect.top;
    return Math.min(Math.max(scrolled / maxScroll, 0), 1);
  }

  function updateChapters(p) {
    chapters.forEach((el) => {
      const start = Number(el.dataset.start);
      const end = Number(el.dataset.end);
      const active = p >= start && p <= end;
      el.classList.toggle("is-active", active);
    });
  }

  // Cinematic fallback canvas animation when no video file is loaded
  function drawDemoScene(p) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    const grad = ctx.createRadialGradient(
      w * (0.5 + Math.sin(p * Math.PI * 2) * 0.12),
      h * (0.48 + Math.cos(p * Math.PI * 2) * 0.08),
      40,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.85
    );
    grad.addColorStop(0, `hsl(${34 + p * 18}, 45%, ${22 + p * 8}%)`);
    grad.addColorStop(0.45, `hsl(${220 - p * 30}, 28%, 11%)`);
    grad.addColorStop(1, "#050608");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Perspective frame rings that zoom out like a camera dolly
    const zoom = 1 + p * 2.4;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    for (let i = 0; i < 7; i++) {
      const depth = ((i / 7 + p * 0.8) % 1) * zoom;
      const rw = w * 0.28 * (depth + 0.35);
      const rh = h * 0.28 * (depth + 0.35);
      const alpha = Math.max(0, 0.28 * (1 - depth / 3.4));
      ctx.strokeStyle = `rgba(212, 180, 131, ${alpha})`;
      ctx.lineWidth = 1.25;
      ctx.strokeRect(-rw / 2, -rh / 2, rw, rh);
    }
    ctx.restore();
  }

  function render() {
    targetProgress = getScrollProgress();
    currentProgress += (targetProgress - currentProgress) * 0.08;
    if (Math.abs(targetProgress - currentProgress) < 0.0001) {
      currentProgress = targetProgress;
    }

    const pct = Math.round(currentProgress * 100);
    progressBar.style.width = `${(currentProgress * 100).toFixed(2)}%`;
    percentReadout.textContent = `${pct}%`;
    scrollHint.style.opacity = currentProgress > 0.08 ? "0" : "";

    const curTime = currentProgress * videoDuration;
    timeReadout.textContent = `${formatTime(curTime)} / ${formatTime(videoDuration)}`;
    updateChapters(currentProgress);

    if (hasVideo && video.readyState >= 1) {
      if (!video.seeking && Math.abs(video.currentTime - curTime) > 0.02) {
        video.currentTime = curTime;
      }
    } else {
      drawDemoScene(currentProgress);
    }

    requestAnimationFrame(render);
  }

  function activateVideo(label) {
    hasVideo = true;
    videoDuration = video.duration || 1;
    video.classList.remove("is-hidden");
    canvas.classList.add("is-hidden");
    statusBadge.textContent = label;
    video.pause();
    video.currentTime = currentProgress * videoDuration;
  }

  function loadVideoFile(file) {
    if (!file || !file.type.startsWith("video/")) {
      statusBadge.textContent = "영상 파일만 지원합니다";
      return;
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    video.src = objectUrl;
    video.load();
    statusBadge.textContent = "로딩 중...";
  }

  video.addEventListener("loadedmetadata", () => {
    const fileLabel = video.src.startsWith("blob:") ? "영상 적용됨" : "video.mp4";
    activateVideo(fileLabel);
  });

  video.addEventListener("error", () => {
    if (!video.src.startsWith("blob:")) {
      hasVideo = false;
      video.classList.add("is-hidden");
      canvas.classList.remove("is-hidden");
      statusBadge.textContent = "데모 모드";
    }
  });

  videoInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) loadVideoFile(file);
  });

  // Drag & drop anywhere on the stage
  let dragDepth = 0;
  window.addEventListener("dragenter", (e) => {
    e.preventDefault();
    dragDepth += 1;
    dropOverlay.classList.add("is-visible");
  });

  window.addEventListener("dragover", (e) => {
    e.preventDefault();
  });

  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlay.classList.remove("is-visible");
  });

  window.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlay.classList.remove("is-visible");
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) loadVideoFile(file);
  });

  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();
  requestAnimationFrame(render);
})();
