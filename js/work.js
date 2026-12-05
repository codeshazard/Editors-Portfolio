const desktop = matchMedia("(min-width: 64rem) and (min-height: 32rem)");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const hover = matchMedia("(hover: hover)");
const layout = document.querySelector(".work-layout");
const header = document.querySelector(".site-header");

function setupFilmstrip(strip, speed) {
  const viewport = strip.querySelector(".filmstrip-window");
  const track = strip.querySelector(".filmstrip-track");
  const original = strip.querySelector(".filmstrip-sequence");
  const toggle = strip.querySelector(".filmstrip-toggle");
  const side = strip.classList.contains("filmstrip--left") ? "left" : "right";
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const copies = [];
  let animation;
  let distance = 0;
  let visible = false;
  let paused = false;
  let hovered = false;

  function syncPlayback() {
    if (!animation) return;
    if (paused || hovered || viewport.matches(":focus-within") || !visible || document.hidden) {
      animation.pause();
    } else {
      animation.play();
    }
  }

  function updateToggle() {
    const action = paused ? "Resume" : "Pause";
    toggle.textContent = action;
    toggle.setAttribute("aria-label", `${action} ${side} audience feedback`);
  }

  function clearMotion() {
    animation?.cancel();
    animation = undefined;
    distance = 0;
    while (copies.length) copies.pop().remove();
    strip.removeAttribute("data-moving");
    toggle.hidden = true;
  }

  function layoutTrack() {
    if (!desktop.matches || motion.matches) {
      clearMotion();
      return;
    }
    if (!strip.hasAttribute("data-moving")) {
      viewport.scrollTop = 0;
      strip.setAttribute("data-moving", "");
      toggle.hidden = false;
      hovered = hover.matches && strip.matches(":hover");
    }
    const height = original.getBoundingClientRect().height;
    if (!height || !viewport.clientHeight) return;

    // Each repeat includes its trailing gap. Keep an extra repeat beyond the visible window.
    const requiredCopies = Math.ceil(viewport.clientHeight / height) + 1;
    while (copies.length < requiredCopies) {
      const copy = original.cloneNode(true);
      copy.setAttribute("aria-hidden", "true");
      copy.inert = true;
      copy.querySelectorAll("[id]").forEach((element) => element.removeAttribute("id"));
      track.append(copy);
      copies.push(copy);
    }
    while (copies.length > requiredCopies) copies.pop().remove();

    if (animation && Math.abs(height - distance) < .01) return;
    const previousDuration = distance / speed * 1000;
    const phase = previousDuration ? ((animation?.currentTime ?? 0) % previousDuration) / previousDuration : 0;
    const duration = height / speed * 1000;
    animation?.cancel();
    distance = height;
    animation = track.animate([
      { transform: `translate3d(0, ${-distance}px, 0)` },
      { transform: "translate3d(0, 0, 0)" }
    ], { duration, iterations: Infinity, easing: "linear" });
    animation.pause();
    animation.currentTime = phase * duration;
    syncPlayback();
  }

  toggle.addEventListener("click", () => {
    paused = !paused;
    updateToggle();
    syncPlayback();
  }, options);
  strip.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "touch") return;
    hovered = true;
    syncPlayback();
  }, options);
  strip.addEventListener("pointerleave", () => {
    hovered = false;
    syncPlayback();
  }, options);
  viewport.addEventListener("focusin", syncPlayback, options);
  viewport.addEventListener("focusout", () => queueMicrotask(syncPlayback), options);
  document.addEventListener("visibilitychange", syncPlayback, options);
  desktop.addEventListener("change", layoutTrack, options);
  motion.addEventListener("change", layoutTrack, options);

  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncPlayback();
  });
  intersection.observe(strip);
  const resize = new ResizeObserver(layoutTrack);
  resize.observe(original);
  resize.observe(viewport);
  layoutTrack();

  return () => {
    listeners.abort();
    intersection.disconnect();
    resize.disconnect();
    clearMotion();
  };
}

if ("ResizeObserver" in window) {
  const headerResize = new ResizeObserver(() => {
    layout.style.setProperty("--work-sticky-top", `calc(${header.offsetHeight}px + .75rem)`);
  });
  headerResize.observe(header);
  const cleanups = "IntersectionObserver" in window && typeof Element.prototype.animate === "function"
    ? [...layout.querySelectorAll(".filmstrip")].map((strip, index) => setupFilmstrip(strip, index === 0 ? 29 : 39))
    : [];
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    headerResize.disconnect();
    cleanups.forEach((cleanup) => cleanup());
  });
}
