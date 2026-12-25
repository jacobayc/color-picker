(() => {
  const track = document.getElementById("cinema-track");
  const video = document.getElementById("scroll-video");
  const progressBar = document.getElementById("progress-bar");
  const timeReadout = document.getElementById("time-readout");
  const percentReadout = document.getElementById("percent-readout");
  const scrollHint = document.getElementById("scroll-hint");

  let videoDuration = 0;
  let targetProgress = 0;
  let currentProgress = 0;
  let unlocked = false;

  function unlockVideo() {
    if (unlocked) return;
    const p = video.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        video.pause();
        unlocked = true;
      }).catch(() => {});
    } else {
      video.pause();
      unlocked = true;
    }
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

    const safeDuration = Math.max(videoDuration - 0.05, 0);
    const curTime = currentProgress * videoDuration;
    const seekTime = Math.min(curTime, safeDuration);
    timeReadout.textContent = `${formatTime(curTime)} / ${formatTime(videoDuration)}`;

    if (videoDuration > 0 && video.readyState >= 1) {
      if (!video.seeking && Math.abs(video.currentTime - seekTime) > 0.02) {
        video.currentTime = seekTime;
      }
    }

    requestAnimationFrame(render);
  }

  video.addEventListener("loadedmetadata", () => {
    videoDuration = video.duration || 0;
    unlockVideo();
  });

  // Fallback unlock on first user interaction for strict iOS Safari policies
  ["touchstart", "pointerdown", "scroll"].forEach((evt) => {
    window.addEventListener(evt, unlockVideo, { once: true, passive: true });
  });

  requestAnimationFrame(render);
})();
