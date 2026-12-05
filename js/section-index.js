export function setupSectionIndex(header, index, menu, signal) {
  const indexLinks = [...index.querySelectorAll("a")];
  const menuLinks = [...menu.querySelectorAll("nav a")];
  const sections = indexLinks.map((link) => document.getElementById(link.hash.slice(1)));
  const wallIndex = sections.findIndex((section) => section.id === "experience");
  const options = { signal };
  let boundaries = [];
  let headerHeight = 0;
  let bottom = 0;
  let active;
  let frame = 0;
  let needsMeasure = false;
  let scrollTrigger;
  let wallPin;

  function update() {
    frame = 0;
    if (needsMeasure) {
      needsMeasure = false;
      headerHeight = header.offsetHeight;
      boundaries = sections.map((section) => section.getBoundingClientRect().top + scrollY);
      bottom = document.documentElement.scrollHeight - innerHeight;
      wallPin = scrollTrigger?.getById?.("achievement-wall");
    }
    const probe = scrollY + headerHeight + 2;
    const withinPin = wallPin?.isActive && scrollY >= wallPin.start && scrollY < wallPin.end;
    const current = withinPin ? wallIndex : scrollY >= bottom - 2
      ? sections.length - 1
      : Math.max(0, boundaries.findLastIndex((top) => top <= probe));
    if (active === current) return;
    active = current;
    for (const collection of [indexLinks, menuLinks]) {
      collection.forEach((link, i) => {
        if (i === current) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    }
    const light = sections[current].hasAttribute("data-nav-light");
    header.toggleAttribute("data-light", light);
    index.toggleAttribute("data-light", light);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function measure() {
    needsMeasure = true;
    schedule();
  }

  window.addEventListener("scroll", schedule, { ...options, passive: true });
  window.addEventListener("resize", measure, options);
  window.addEventListener("pageshow", measure, options);
  window.addEventListener("hashchange", measure, options);
  document.fonts?.addEventListener("loadingdone", measure, options);
  const resize = "ResizeObserver" in window ? new ResizeObserver(measure) : undefined;
  [header, ...sections].forEach((section) => resize?.observe(section));
  signal.addEventListener("abort", () => {
    resize?.disconnect();
    cancelAnimationFrame(frame);
  }, { once: true });
  needsMeasure = true;
  update();

  return {
    measure,
    useScrollTrigger(plugin) {
      scrollTrigger = plugin;
      measure();
    }
  };
}
