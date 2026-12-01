(() => {
  const video = document.getElementById("main-demo");
  video.muted = true;
  video.defaultMuted = true;
  video.autoplay = false;
  video.loop = false;
  const player = video.closest(".demo-player");
  const controls = player.querySelector(".demo-controls");
  const cover = player.querySelector(".demo-cover-play");
  const toggle = controls.querySelector(".demo-toggle");
  const fullscreen = controls.querySelector(".demo-fullscreen");
  const seek = controls.querySelector("input");
  const clock = controls.querySelector(".demo-time");
  const chapters = controls.querySelectorAll(".demo-chapter");
  const loading = player.querySelector(".media-load-status");
  const fps = 30;
  const expectedDuration = 5233 / fps;
  let pendingSeek = null;
  let loadingTask = null;
  let fullyLoaded = false;
  let readyToPlay = false;
  let loadFailed = false;
  let playRequested = false;
  let inViewport = true;

  function showProgress(percent) {
    loading.hidden = false;
    const text = percent === null ? "…" : percent + "%";
    if (loading.textContent !== text) {
      loading.textContent = text;
      if (percent !== null) loading.style.setProperty("--progress", text);
    }
    if (percent === null) loading.removeAttribute("aria-valuenow");
    else loading.setAttribute("aria-valuenow", String(percent));
  }

  async function bufferVideo(response) {
    if (!response.ok) throw new Error("Video request failed: " + response.status);
    const total = Number(response.headers.get("Content-Length"));
    if (!response.body?.getReader) return response.blob();
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    showProgress(total > 0 ? 0 : null);
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (total > 0) showProgress(Math.min(99, Math.floor(received / total * 100)));
    }
    return new Blob(chunks, { type: response.headers.get("Content-Type") || "video/webm" });
  }

  function startIfRequested() {
    if (!fullyLoaded || !playRequested || !inViewport || document.hidden) return;
    video.play().catch(() => {
      playRequested = false;
      updatePlayback();
    });
  }

  function prepareVideo() {
    if (fullyLoaded) {
      startIfRequested();
      return;
    }
    if (loadingTask) return;
    const source = Array.from(video.querySelectorAll("source[data-src]")).find(item => video.canPlayType(item.type));
    if (!source) {
      showLoadError();
      return;
    }
    loadFailed = false;
    loading.removeAttribute("data-state");
    loading.setAttribute("role", "progressbar");
    loading.setAttribute("aria-label", "Video loading");
    loading.removeAttribute("tabindex");
    showProgress(null);
    // Buffer the entire original file in browser memory before installing it.
    // No download prompt or user-visible file is created.
    loadingTask = fetch(source.dataset.src, { cache: "force-cache" })
      .then(bufferVideo)
      .then(blob => {
        fullyLoaded = true;
        showProgress(100);
        video.src = URL.createObjectURL(blob);
        video.preload = "auto";
        video.load();
        startIfRequested();
      })
      .catch(() => {
        loadingTask = null;
        playRequested = false;
        showLoadError();
      });
  }

  function showLoadError() {
    loadFailed = true;
    readyToPlay = false;
    loading.hidden = false;
    loading.textContent = "↻";
    loading.setAttribute("data-state", "error");
    loading.setAttribute("role", "button");
    loading.setAttribute("aria-label", "Retry loading video");
    loading.setAttribute("tabindex", "0");
    loading.removeAttribute("aria-valuenow");
    updatePlayback();
  }

  loading.addEventListener("click", () => {
    if (loadFailed) prepareVideo();
  });
  loading.addEventListener("keydown", event => {
    if (loadFailed && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      prepareVideo();
    }
  });

  // A main video is always user-started. Stop decoding it after it leaves view;
  // scrolling back must not silently restart it alongside an action clip.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(entries => {
      inViewport = entries[0].isIntersecting || document.fullscreenElement === player;
      if (!inViewport) {
        playRequested = false;
        video.pause();
      }
    }).observe(video);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      playRequested = false;
      video.pause();
    }
  });

  // Opt-in, local diagnostics; normal visits do not load the diagnostic script.
  if (new URLSearchParams(location.search).get("videoDebug") === "1") {
    const diagnostics = document.createElement("script");
    diagnostics.src = new URL("playback-diagnostics.js?v=2", document.currentScript.src).href;
    document.head.append(diagnostics);
  }

  function duration() {
    return Number.isFinite(video.duration) && video.duration > 0 ? video.duration : expectedDuration;
  }

  function timestamp(seconds) {
    const whole = Math.floor(seconds);
    return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
  }

  function updateTime() {
    const time = pendingSeek ?? video.currentTime;
    seek.value = time;
    seek.setAttribute("aria-valuetext", timestamp(time) + " of " + timestamp(duration()));
    seek.parentElement.style.setProperty("--played", (time / duration() * 100) + "%");
    clock.textContent = timestamp(time) + " / " + timestamp(duration());
  }

  function updateDuration() {
    seek.max = duration();
    chapters.forEach(chapter => {
      const fraction = Number(chapter.dataset.frame) / fps / duration();
      chapter.style.setProperty("--at", (100 * fraction) + "%");
    });
    updateTime();
  }

  function updatePlayback() {
    const paused = video.paused || video.ended;
    cover.hidden = !readyToPlay || !paused;
    controls.hidden = !readyToPlay;
    toggle.setAttribute("aria-label", paused ? "Play" : "Pause");
    toggle.querySelector(".demo-play-icon").toggleAttribute("hidden", !paused);
    toggle.querySelector(".demo-pause-icon").toggleAttribute("hidden", paused);
  }

  function play() {
    playRequested = true;
    prepareVideo();
  }

  function togglePlayback() {
    if (!readyToPlay) return;
    if (video.paused || video.ended) play();
    else {
      playRequested = false;
      video.pause();
    }
  }

  function jump(seconds) {
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
      video.currentTime = seconds;
    } else {
      // Apply the chapter only after the complete file has been preloaded.
      pendingSeek = seconds;
    }
    updateTime();
  }

  chapters.forEach(chapter => {
    chapter.addEventListener("click", () => {
      const frame = Number(chapter.dataset.frame);
      // Seek inside the first frame so clock rounding cannot select the preceding shot.
      jump(frame === 0 ? 0 : (frame + 0.5) / fps);
      play();
    });
  });
  seek.addEventListener("input", () => jump(Number(seek.value)));
  seek.addEventListener("keydown", event => {
    const steps = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 };
    if (!(event.key in steps)) return;
    event.preventDefault();
    jump(Math.min(duration(), Math.max(0, Number(seek.value) + steps[event.key])));
  });
  cover.addEventListener("click", play);
  toggle.addEventListener("click", togglePlayback);
  video.addEventListener("click", togglePlayback);
  video.addEventListener("loadedmetadata", () => {
    if (pendingSeek !== null) {
      video.currentTime = pendingSeek;
      pendingSeek = null;
    }
    updateDuration();
  });
  video.addEventListener("durationchange", updateDuration);
  video.addEventListener("loadeddata", () => {
    if (fullyLoaded) {
      readyToPlay = true;
      loading.hidden = true;
      updatePlayback();
    }
  });
  ["timeupdate", "seeked", "ended"].forEach(name => video.addEventListener(name, updateTime));
  ["play", "pause", "ended"].forEach(name => video.addEventListener(name, updatePlayback));
  video.addEventListener("error", () => {
    fullyLoaded = false;
    loadingTask = null;
    playRequested = false;
    showLoadError();
  });
  const canFullscreen = player.requestFullscreen && document.fullscreenEnabled;
  fullscreen.hidden = !canFullscreen && !video.webkitEnterFullscreen;
  fullscreen.addEventListener("click", () => {
    if (document.fullscreenElement === player) document.exitFullscreen().catch(() => {});
    else if (canFullscreen) player.requestFullscreen().catch(() => {});
    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
  });
  document.addEventListener("fullscreenchange", () => {
    fullscreen.setAttribute("aria-label", document.fullscreenElement === player ? "Exit fullscreen" : "Enter fullscreen");
  });
  updateDuration();
  updatePlayback();
  video.controls = false;
  prepareVideo();
})();
