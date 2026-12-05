export function setupCursor(cursor, signal) {
  const capability = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  const label = cursor.querySelector("span");
  const options = { signal };
  const nativeControls = "input, textarea, select, video, audio, iframe, [contenteditable], summary";
  const reading = "p, h1, h2, h3, h4, dd, dt, blockquote, figcaption, address, .about-tools, .filmstrip-window";
  let enabled = false;
  let marked;
  let frame = 0;
  let previous;
  let x = 0;
  let y = 0;
  let targetX = 0;
  let targetY = 0;

  function reset() {
    marked?.removeAttribute("data-custom-pointer");
    marked = undefined;
    cursor.hidden = true;
    cancelAnimationFrame(frame);
    frame = 0;
    previous = undefined;
  }

  function draw(now) {
    frame = 0;
    const elapsed = previous === undefined ? 16 : Math.min(40, now - previous);
    previous = now;
    const blend = 1 - Math.exp(-elapsed / 32);
    x += (targetX - x) * blend;
    y += (targetY - y) * blend;
    const moving = Math.hypot(targetX - x, targetY - y) > .35;
    cursor.style.transform = `translate3d(${moving ? x : targetX}px,${moving ? y : targetY}px,0)`;
    if (moving) frame = requestAnimationFrame(draw);
    else previous = undefined;
  }

  function update(event) {
    const hit = event.target;
    if (!enabled || !capability.matches || event.pointerType !== "mouse" || event.buttons ||
        !(hit instanceof Element) || hit.closest(nativeControls) ||
        document.body.matches("[data-navigating], :has(.intro:not([hidden]))")) {
      reset();
      return;
    }
    const action = hit.closest("a, button, [data-cursor]");
    if (!action && hit.closest(reading)) {
      reset();
      return;
    }
    if (marked !== hit) {
      marked?.removeAttribute("data-custom-pointer");
      marked = hit;
      marked.setAttribute("data-custom-pointer", "");
    }
    let state = action?.dataset.cursor;
    if (state === "play" && !document.getElementById(action.getAttribute("aria-controls"))
      ?.matches('video[src]:not([src=""]), video:has(source[src]:not([src=""]))')) state = undefined;
    if (!state && action?.matches('a[target="_blank"]')) state = "open";
    if (!["play", "view", "open"].includes(state)) state = undefined;
    if (state !== cursor.dataset.state) {
      if (state) cursor.dataset.state = state;
      else cursor.removeAttribute("data-state");
      label.textContent = state?.toUpperCase() ?? "";
    }

    const media = hit.closest(".media");
    const photo = hit.closest(".about-photo") || media?.querySelector("img:not([hidden])");
    const light = hit.closest(".hero, .about, [data-light], .contact-row[href]") ||
      media?.matches(".project:nth-child(3n) .media, .project:nth-child(3n + 1) .media");
    const tone = photo ? "photo" : light ? "light" : "dark";
    if (cursor.dataset.tone !== tone) cursor.dataset.tone = tone;
    targetX = event.clientX;
    targetY = event.clientY;
    if (cursor.hidden) {
      x = targetX;
      y = targetY;
      cursor.style.transform = `translate3d(${x}px,${y}px,0)`;
      cursor.hidden = false;
    } else if (!frame) {
      frame = requestAnimationFrame(draw);
    }
  }

  window.addEventListener("pointermove", update, { ...options, passive: true });
  window.addEventListener("pointerover", update, { ...options, passive: true });
  window.addEventListener("pointerdown", reset, { ...options, passive: true, capture: true });
  window.addEventListener("pointerout", (event) => { if (!event.relatedTarget) reset(); }, options);
  window.addEventListener("keydown", (event) => { if (event.key === "Tab") reset(); }, options);
  window.addEventListener("blur", reset, options);
  document.addEventListener("visibilitychange", reset, options);
  capability.addEventListener("change", reset, options);
  signal.addEventListener("abort", reset, { once: true });

  return {
    enable() { enabled = true; },
    place(parent) {
      reset();
      parent.append(cursor);
    },
    reset
  };
}
