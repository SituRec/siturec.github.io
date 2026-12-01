(() => {
  const groups = {
    "pick-up": ["pick_up_item", "check_item", "drop_item", "add_to_cart", "do_not_add_to_cart"],
    walk: ["move_forward", "move_backward", "side_step", "move_and_turn", "turn_and_move"],
    look: ["turn", "look_up_down", "idle"],
    "visit-store": ["move_to_store"],
    "enter-area": ["move_to_area"],
    "approach-fixture": ["move_to_fixture"]
  };
  const labels = {
    check_item: "Inspect Item", do_not_add_to_cart: "Do Not Add to Cart",
    add_to_cart: "Add to Cart", move_and_turn: "Move Then Turn", turn_and_move: "Turn Then Move",
    look_up_down: "Look Up / Down", move_to_store: "Move to Store",
    move_to_area: "Move to Area", move_to_fixture: "Move to Fixture"
  };
  function label(key) {
    return labels[key] || key.split("_").map(w => w[0].toUpperCase() + w.slice(1)).join(" ");
  }
  const column = document.querySelector(".action-wheel-column");
  const sectors = Array.from(column.querySelectorAll(".action-sector"));
  const options = document.getElementById("action-choices");
  const img = document.getElementById("action-gif");
  const still = document.getElementById("action-still");
  const video = document.getElementById("action-video");
  const preview = document.getElementById("action-media");
  const loading = document.getElementById("action-loading");
  const picture = img.closest("picture");
  const mediaRevision = "a02f157a635a";
  const title = document.getElementById("action-title");
  const description = document.getElementById("action-description");
  const lastChoice = new Map();
  let selected;
  let activeClip;
  let inViewport = !("IntersectionObserver" in window);
  let restartOnPlay = true;
  let installedClip;
  const clips = new Map();

  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;

  function updateLoading(percent) {
    const text = percent === null ? "…" : percent + "%";
    if (loading.textContent !== text) {
      loading.textContent = text;
      if (percent !== null) loading.style.setProperty("--progress", text);
    }
    if (percent === null) loading.removeAttribute("aria-valuenow");
    else loading.setAttribute("aria-valuenow", String(percent));
  }

  async function readClip(response, key, entry) {
    const total = Number(response.headers?.get("Content-Length"));
    if (!response.body?.getReader) return response.blob();
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    const report = () => {
      if (key === activeClip && clips.get(key) === entry && !entry.controller.signal.aborted) {
        updateLoading(total > 0 ? Math.min(99, Math.floor(received / total * 100)) : null);
      }
    };
    report();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      report();
    }
    return new Blob(chunks, { type: response.headers?.get("Content-Type") || "video/mp4" });
  }

  function prepareClip() {
    if (!activeClip || video.hidden) return;
    if (installedClip === activeClip) return;
    const key = activeClip;
    const source = "assets/actions/recordings/" + key + ".mp4?v=" + mediaRevision;
    let entry = clips.get(key);
    if (entry) {
      if (entry.url) installClip(key, entry.url);
      return;
    }
    entry = { controller: new AbortController() };
    clips.set(key, entry);
    // Load the selected short clip completely before playing. Native loops then
    // read a local Blob instead of issuing more HTTP range requests mid-playback.
    fetch(source, { signal: entry.controller.signal, cache: "force-cache" })
      .then(response => {
        if (!response.ok) throw new Error("Clip request failed: " + response.status);
        return readClip(response, key, entry);
      })
      .then(blob => {
        if (entry.controller.signal.aborted || clips.get(key) !== entry) return;
        entry.url = URL.createObjectURL(blob);
        entry.blob = true;
        entry.bytes = blob.size;
        if (activeClip === key) installClip(key, entry.url);
      })
      .catch(error => {
        if (error.name === "AbortError" || clips.get(key) !== entry) return;
        clips.delete(key);
        if (activeClip === key) showPoster(key);
      });
  }

  // Keep completed clips for this page visit (at most the 16 available actions).
  // Switching back reuses their Blob URLs; only unfinished obsolete requests stop.

  function installClip(key, source) {
    if (key !== activeClip || video.hidden || installedClip === key) return;
    installedClip = key;
    restartOnPlay = true;
    video.preload = "auto";
    video.dataset.clipSource = key + ".mp4";
    if (clips.get(key)?.blob && !loading.hidden) updateLoading(100);
    video.src = source;
    setPlayback();
  }

  function showCover(key) {
    const poster = "assets/actions/recordings/" + key + ".jpg?v=" + mediaRevision;
    picture.hidden = false;
    img.hidden = true;
    img.alt = label(key) + " with before and after egocentric views";
    still.srcset = poster;
    img.src = poster;
    video.poster = poster;
    if (img.complete && img.naturalWidth && img.currentSrc === img.src) img.hidden = false;
  }

  function revealClip() {
    // A queued event from the previous source must never uncover its last frame.
    if (video.hidden || installedClip !== activeClip || video.currentSrc !== video.src || video.readyState < 2) return;
    if (video.paused && !video.controls) return;
    picture.hidden = true;
    preview.removeAttribute("aria-busy");
  }

  img.addEventListener("load", () => {
    if (img.currentSrc === img.src && img.naturalWidth) img.hidden = false;
  });

  function showPoster(key) {
    video.hidden = true;
    video.pause();
    video.removeAttribute("src");
    video.load();
    showCover(key);
    preview.removeAttribute("aria-busy");
    preview.setAttribute("data-load-error", "true");
    loading.textContent = "↻";
    loading.hidden = false;
    loading.setAttribute("data-state", "error");
    loading.setAttribute("role", "button");
    loading.setAttribute("aria-label", "Retry loading action video");
    loading.setAttribute("tabindex", "0");
    loading.removeAttribute("aria-valuenow");
  }

  function setPlayback() {
    if (video.hidden) return;
    video.controls = false;
    video.autoplay = inViewport && !document.hidden;
    if (!video.autoplay) {
      video.pause();
      restartOnPlay = true;
    } else {
      prepareClip();
      if (installedClip !== activeClip) return;
      if (restartOnPlay && video.readyState >= 1) {
        // A fresh source already starts at zero; seeking it again stalls decode.
        if (video.currentTime > 0.05) video.currentTime = 0;
        restartOnPlay = false;
      }
      if (!video.paused) return;
      const source = video.getAttribute("src");
      video.play().catch(error => {
        if (error.name === "NotAllowedError" && video.getAttribute("src") === source) {
          video.controls = true;
          revealClip();
        }
      });
    }
  }

  function showClip(key) {
    lastChoice.set(selected.dataset.action, key);
    if (activeClip === key && !preview.hasAttribute("data-load-error")) return;
    // Cover and stop the old video synchronously with the new wheel selection.
    updateLoading(null);
    loading.hidden = Boolean(clips.get(key)?.url);
    loading.removeAttribute("data-state");
    loading.setAttribute("role", "progressbar");
    loading.setAttribute("aria-label", "Action video loading");
    loading.removeAttribute("tabindex");
    preview.removeAttribute("data-load-error");
    preview.setAttribute("aria-busy", "true");
    showCover(key);
    video.pause();
    video.autoplay = false;
    video.removeAttribute("src");
    video.load();
    installedClip = null;
    delete video.dataset.clipSource;
    activeClip = key;
    for (const [otherKey, entry] of clips) {
      if (otherKey !== key && !entry.url) {
        entry.controller.abort();
        clips.delete(otherKey);
      }
    }
    video.hidden = false;
    video.setAttribute("aria-label", label(key) + " with before and after egocentric views");
    prepareClip();
    setPlayback();
  }

  loading.addEventListener("click", () => {
    if (preview.hasAttribute("data-load-error")) showClip(activeClip);
  });
  loading.addEventListener("keydown", event => {
    if (preview.hasAttribute("data-load-error") && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      showClip(activeClip);
    }
  });
  video.addEventListener("error", () => {
    if (!video.error || video.hidden) return;
    const entry = clips.get(activeClip);
    if (entry?.url) URL.revokeObjectURL(entry.url);
    clips.delete(activeClip);
    showPoster(activeClip);
  });
  video.addEventListener("loadedmetadata", setPlayback);
  video.addEventListener("playing", revealClip);
  video.addEventListener("canplay", () => {
    if (video.controls) revealClip();
  });
  document.addEventListener("visibilitychange", () => {
    prepareClip();
    setPlayback();
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(entries => {
      inViewport = entries[0].isIntersecting;
      setPlayback();
    }, { threshold: 0 }).observe(preview);
  }
  function selectCategory(button) {
    if (button === selected) {
      if (preview.hasAttribute("data-load-error")) showClip(options.value);
      return;
    }
    selected = button;
    const group = button.dataset.action;
    const actions = groups[group];
    sectors.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    title.textContent = button.dataset.title;
    description.textContent = button.dataset.description;
    options.replaceChildren(...actions.map(key => new Option(label(key), key)));
    options.hidden = actions.length < 2;
    options.value = lastChoice.get(group) || actions[0];
    showClip(options.value);
  }

  options.addEventListener("change", () => showClip(options.value));
  sectors.forEach((b, i) => {
    b.addEventListener("click", () => selectCategory(b));
    b.addEventListener("keydown", e => {
      const next = {ArrowRight: i+1, ArrowDown: i+1, ArrowLeft: i-1, ArrowUp: i-1, Home: 0, End: sectors.length-1}[e.key];
      if (next === undefined) return;
      e.preventDefault();
      sectors[(next + sectors.length) % sectors.length].focus();
    });
  });
  selectCategory(sectors.find(b => b.getAttribute("aria-pressed") === "true"));
})();
