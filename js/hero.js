export function prepareHero(hero, motion) {
  const heading = hero.querySelector("h1");
  const word = heading.querySelector("span");
  const mask = hero.querySelector(".hero-title-mask");
  const titleEntrance = hero.querySelector(".hero-title-entrance");
  const cameraEntrance = hero.querySelector(".hero-camera-entrance");
  const camera = hero.querySelector(".hero-camera-parallax");
  const labels = [...hero.querySelectorAll(".hero-baseline > *, .hero-scroll")];
  const displacement = hero.querySelector("feDisplacementMap");
  const pointer = matchMedia("(hover: hover) and (pointer: fine) and (min-width: 769px)");
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  let inView = true;
  let enabled = false;
  let frame = 0;
  let lastTime = 0;
  let parallaxX = 0;
  let parallaxY = 0;
  let targetX = 0;
  let targetY = 0;
  let energy = 0;
  let previous;
  let ink;
  let inkRequested = false;

  function fitWord() {
    const width = word.getBoundingClientRect().width;
    const fontSize = parseFloat(getComputedStyle(word).fontSize);
    if (width > 0 && fontSize > 0) {
      hero.style.setProperty("--word-ratio", (width / fontSize).toFixed(5));
    }
  }

  document.fonts?.addEventListener("loadingdone", fitWord, options);
  document.fonts?.ready.then(() => {
    if (!lifetime.signal.aborted) fitWord();
  });
  fitWord();

  const active = () => enabled && inView && !document.hidden && pointer.matches && !motion.matches;

  function draw(time) {
    frame = 0;
    const dt = lastTime ? Math.min((time - lastTime) / 1000, .05) : 1 / 60;
    lastTime = time;
    const follow = 1 - Math.exp(-10 * dt);
    parallaxX += (targetX - parallaxX) * follow;
    parallaxY += (targetY - parallaxY) * follow;
    energy *= Math.exp(-5.5 * dt);
    const moving = Math.abs(targetX - parallaxX) + Math.abs(targetY - parallaxY) > .12;
    camera.style.transform = `translate3d(${moving ? parallaxX : targetX}px, ${moving ? parallaxY : targetY}px, 0)`;
    if (energy >= .045) {
      displacement.setAttribute("scale", (energy * 5).toFixed(2));
    } else {
      mask.removeAttribute("data-ripple");
    }
    if (moving || energy >= .045) frame = requestAnimationFrame(draw);
    else lastTime = 0;
  }

  function syncActivity() {
    ink?.setActive(active());
    if (active()) return;
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
    previous = undefined;
    targetX = targetY = parallaxX = parallaxY = energy = 0;
    camera.style.removeProperty("transform");
    mask.removeAttribute("data-ripple");
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  hero.addEventListener("pointermove", (event) => {
    if (!active() || event.pointerType !== "mouse") return;
    if (!inkRequested) {
      inkRequested = true;
      import("./hero-ink.js").then(({ createInk }) => {
        if (lifetime.signal.aborted) return;
        ink = createInk(hero.querySelector("canvas"));
        syncActivity();
      }).catch(() => { /* The hero already has a static yellow background. */ });
    }

    const bounds = hero.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    targetX = (x - .5) * 30;
    targetY = (y - .5) * 20;
    if (previous && event.timeStamp - previous.time < 90) {
      ink?.stir(x, 1 - y, x - previous.x, previous.y - y);
      const distance = Math.hypot((x - previous.x) * bounds.width, (y - previous.y) * bounds.height);
      const title = mask.getBoundingClientRect();
      if (distance > 1 && event.clientY > title.top - 45 && event.clientY < title.bottom + 45) {
        energy = Math.max(energy, Math.min(distance / 30, 1));
        mask.style.setProperty("--ripple-x", `${event.clientX - title.left}px`);
        const padding = (title.height - heading.getBoundingClientRect().height) / 2;
        mask.style.setProperty("--ripple-y", `${event.clientY - title.top - padding}px`);
        mask.style.setProperty("--ripple-radius", `${Math.min(105, Math.max(62, bounds.width * .07))}px`);
        mask.setAttribute("data-ripple", "");
      }
    }
    previous = { x, y, time: event.timeStamp };
    schedule();
  }, { ...options, passive: true });

  hero.addEventListener("pointerleave", () => {
    previous = undefined;
    targetX = targetY = 0;
    if (active()) schedule();
  }, options);

  const visibility = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting && entry.intersectionRatio > .08;
    syncActivity();
  }, { threshold: [.08] });
  visibility.observe(hero);
  document.addEventListener("visibilitychange", syncActivity, options);
  motion.addEventListener("change", syncActivity, options);
  pointer.addEventListener("change", syncActivity, options);
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    lifetime.abort();
    visibility.disconnect();
    cancelAnimationFrame(frame);
    ink?.destroy();
  }, options);

  return {
    enable() {
      enabled = true;
      syncActivity();
    },
    entrance(gsap, timeline, at) {
      gsap.set(titleEntrance, { yPercent: 105 });
      gsap.set(cameraEntrance, { y: () => hero.clientHeight * .89 });
      gsap.set(labels, { y: 9, opacity: 0 });
      timeline.to(titleEntrance, { yPercent: 0, duration: .63, ease: "power3.out" }, at + .12);
      timeline.to(cameraEntrance, { y: 0, duration: .82, ease: "power3.out" }, at + .16);
      timeline.to(labels, { y: 0, opacity: 1, duration: .36, stagger: .085, ease: "power2.out" }, at + .48);
    },
    resetEntrance() {
      for (const element of [titleEntrance, cameraEntrance, ...labels]) {
        element.style.removeProperty("transform");
        element.style.removeProperty("opacity");
      }
    }
  };
}
