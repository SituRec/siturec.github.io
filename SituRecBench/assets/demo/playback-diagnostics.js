(() => {
  const videos = [document.getElementById("main-demo"), document.getElementById("action-video")].filter(Boolean);
  const box = document.createElement("aside");
  box.setAttribute("aria-label", "视频播放诊断");
  box.style.cssText = "position:fixed;z-index:9999;right:12px;bottom:12px;width:min(540px,calc(100vw - 24px));max-height:40vh;overflow:auto;background:#fff;color:#171717;border:1px solid #555;border-radius:8px;padding:12px;box-shadow:0 3px 16px #0003;font:12px/1.5 monospace;box-sizing:border-box";
  const close = document.createElement("button");
  close.textContent = "关闭诊断";
  close.style.cssText = "float:right;cursor:pointer";
  const heading = document.createElement("strong");
  heading.textContent = "播放诊断（仅此链接显示，不上传数据）";
  const output = document.createElement("pre");
  output.style.cssText = "white-space:pre-wrap;margin:8px 0 0;font:inherit;user-select:text";
  box.append(close, heading, output);
  document.body.append(box);
  const states = new Map(videos.map(video => [video, { events: [], waiting: 0, lastTime: video.currentTime, delta: 0 }]));
  const listeners = [];
  const ready = ["无数据", "元数据", "当前帧", "少量缓冲", "可持续播放"];
  function ahead(video) {
    for (let i = 0; i < video.buffered.length; i++) {
      if (video.buffered.start(i) <= video.currentTime + 0.05 && video.buffered.end(i) >= video.currentTime) {
        return video.buffered.end(i) - video.currentTime;
      }
    }
    return 0;
  }
  function source(video) {
    if (video.id === "action-video" && video.dataset.clipSource) return video.dataset.clipSource;
    const value = video.currentSrc || video.getAttribute("src");
    return value ? new URL(value, location.href).pathname.split("/").pop() : "未加载";
  }
  for (const video of videos) {
    for (const type of ["loadstart", "playing", "waiting", "stalled", "pause", "seeking", "seeked", "error"]) {
      const handler = () => {
        const state = states.get(video);
        if (type === "loadstart") { state.waiting = 0; state.lastTime = video.currentTime; state.events = []; }
        if (type === "waiting") state.waiting++;
        state.events.push(`${video.currentTime.toFixed(2)}s ${type} / 缓冲 ${ahead(video).toFixed(1)}s / ready ${video.readyState}`);
        state.events = state.events.slice(-6);
      };
      video.addEventListener(type, handler);
      listeners.push([video, type, handler]);
    }
  }
  function render() {
    if (document.hidden) return;
    output.textContent = videos.map(video => {
      const state = states.get(video);
      state.delta = video.currentTime - state.lastTime;
      state.lastTime = video.currentTime;
      const quality = video.getVideoPlaybackQuality?.();
      const dropped = quality ? `${quality.droppedVideoFrames}/${quality.totalVideoFrames}` : "浏览器未提供";
      return `${video.id === "main-demo" ? "主视频" : "动作视频"}：${source(video)}\n` +
        `${video.videoWidth}×${video.videoHeight} | ${video.paused ? "暂停" : "播放"} | ${video.currentTime.toFixed(2)}s\n` +
        `前方已缓冲 ${ahead(video).toFixed(1)}s | 掉帧/总帧 ${dropped}\n` +
        `状态 ${ready[video.readyState]} | waiting ${state.waiting} 次 | 本次时间推进 ${state.delta.toFixed(2)}s\n` + state.events.join("\n");
    }).join("\n\n");
  }
  render();
  const timer = setInterval(render, 1000);
  close.addEventListener("click", () => {
    clearInterval(timer);
    listeners.forEach(([video, type, handler]) => video.removeEventListener(type, handler));
    box.remove();
  });
})();
