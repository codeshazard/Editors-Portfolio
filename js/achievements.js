import { loadScrollAnimation } from "./scroll-animation.js";

const section = document.querySelector(".achievements");
const immersive = matchMedia("(min-width: 900px) and (min-height: 680px) and (prefers-reduced-motion: no-preference)");
function mountWall(gsap, ScrollTrigger) {
  const viewport = section.querySelector(".achievement-viewport");
  const scene = section.querySelector(".achievement-scene");
  const wall = section.querySelector(".achievement-wall");
  const footer = section.querySelector(".achievement-footer");
  const progressBar = footer.querySelector(".achievement-progress");
  const photo = section.querySelector("img");
  const header = document.querySelector(".site-header");
  const following = section.nextElementSibling;
  const panels = [...section.querySelectorAll(".achievement-panel")];
  const rows = 2;
  const columns = Math.ceil(panels.length / rows);
  const turn = { progress: 0 };
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let geometry;
  let tween;
  let pendingRefresh = 0;
  let pendingFocus = 0;

  function paint() {
    if (!geometry) return;
    const angle = geometry.first + turn.progress * geometry.range;
    wall.style.setProperty("--achievement-turn", `${angle}deg`);
    progressBar.style.setProperty("--achievement-progress", turn.progress);
    panels.forEach((panel, index) => {
      const departure = Math.abs(angle - Math.floor(index / rows) * geometry.step);
      panel.toggleAttribute("data-outside", departure >= 74);
      panel.style.setProperty("--panel-shade", Math.min(.48, (departure / 92) ** 1.55).toFixed(3));
    });
  }

  function layout() {
    const headerOffset = header.offsetHeight;
    viewport.style.setProperty("--achievement-header-offset", `${headerOffset}px`);
    const width = Math.min(410, Math.max(252, section.clientWidth * .29));
    const gap = Math.max(14, width * .06);
    const radius = width * 1.75;
    const height = Math.min(280, (scene.clientHeight - gap) / 2.24);
    // Neighboring panels lie on tangent planes separated by one panel width plus a gap.
    const step = 2 * Math.atan((width + gap) / (2 * radius)) * 180 / Math.PI;
    const first = step * .58;
    const range = (columns - 1) * step - 2 * first;
    geometry = { first, range, step, headerOffset };
    scene.style.setProperty("--achievement-perspective", `${Math.max(950, radius * 3.55)}px`);
    wall.style.setProperty("--achievement-radius", `${radius}px`);
    wall.style.setProperty("--achievement-width", `${width}px`);
    wall.style.setProperty("--achievement-height", `${height}px`);
    panels.forEach((panel, index) => {
      panel.style.setProperty("--panel-angle", `${-Math.floor(index / rows) * step}deg`);
      panel.style.setProperty("--panel-row", `${(index % rows - (rows - 1) / 2) * (height + gap)}px`);
    });
    paint();
  }

  function preserveFollowing(change) {
    const previousTop = following.getBoundingClientRect().top;
    change();
    if (previousTop <= header.offsetHeight + 2) {
      window.scrollBy(0, following.getBoundingClientRect().top - previousTop);
    }
  }

  function queueRefresh() {
    if (pendingRefresh || listeners.signal.aborted) return;
    pendingRefresh = requestAnimationFrame(() => {
      pendingRefresh = 0;
      preserveFollowing(() => tween.scrollTrigger.refresh());
    });
  }

  const observer = new ResizeObserver(queueRefresh);
  function unmount() {
    listeners.abort();
    observer.disconnect();
    cancelAnimationFrame(pendingRefresh);
    cancelAnimationFrame(pendingFocus);
    preserveFollowing(() => {
      tween?.scrollTrigger?.kill(true);
      tween?.kill();
      section.removeAttribute("data-immersive");
      footer.hidden = true;
      for (const element of [viewport, scene, wall, progressBar, ...panels]) {
        element.removeAttribute("style");
        element.removeAttribute("data-outside");
      }
    });
  }

  try {
    preserveFollowing(() => {
      footer.hidden = false;
      section.setAttribute("data-immersive", "");
      layout();
      tween = gsap.to(turn, {
        progress: 1,
        ease: "none",
        onUpdate: paint,
        scrollTrigger: {
          id: "achievement-wall",
          trigger: section,
          pin: viewport,
          start: () => `top ${geometry.headerOffset}px`,
          end: () => `+=${Math.round(innerHeight * Math.min(2.45, Math.max(1.5, columns * .42)))}`,
          scrub: true,
          anticipatePin: 1,
          onRefreshInit: layout,
          onRefresh: layout
        }
      });
    });
    observer.observe(scene);
    photo.addEventListener("load", queueRefresh, options);
    document.fonts?.addEventListener("loadingdone", queueRefresh, options);
    section.addEventListener("focusin", (event) => {
      const panel = event.target.closest(".achievement-panel");
      if (!panel || !tween.scrollTrigger) return;
      cancelAnimationFrame(pendingFocus);
      // Let the browser finish native focus scrolling before centering the panel.
      pendingFocus = requestAnimationFrame(() => {
        if (!panel.contains(document.activeElement)) return;
        const column = Math.floor(panels.indexOf(panel) / rows);
        const angle = geometry.first + turn.progress * geometry.range;
        if (Math.abs(angle - column * geometry.step) < geometry.step) return;
        const fraction = Math.max(0, Math.min(1, (column * geometry.step - geometry.first) / geometry.range));
        const { start, end } = tween.scrollTrigger;
        window.scrollTo(0, start + (end - start) * fraction);
        ScrollTrigger.update();
      });
    }, options);
    return unmount;
  } catch {
    unmount();
  }
}

let unmount;
let near = false;
let stopped = false;

async function synchronize() {
  if (!immersive.matches) {
    unmount?.();
    unmount = undefined;
    return;
  }
  if (stopped || !near || unmount) return;
  const libraries = await loadScrollAnimation();
  if (libraries && immersive.matches && !stopped && near && !unmount) {
    unmount = mountWall(libraries.gsap, libraries.ScrollTrigger);
  }
}

if ("IntersectionObserver" in window && "ResizeObserver" in window && CSS.supports("transform-style", "preserve-3d")) {
  const observer = new IntersectionObserver(([entry]) => {
    near = entry.isIntersecting;
    if (near) synchronize();
  }, { rootMargin: "750px 0px" });
  observer.observe(section);
  immersive.addEventListener("change", synchronize);
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    stopped = true;
    observer.disconnect();
    immersive.removeEventListener("change", synchronize);
    unmount?.();
  });
}
