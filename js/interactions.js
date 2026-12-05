import { loadScrollAnimation } from "./scroll-animation.js";
import { setupSectionIndex } from "./section-index.js";
import { setupCursor } from "./cursor.js";

const header = document.querySelector(".site-header");
const menu = document.querySelector("#navigation");
const toggle = header.querySelector(".menu-trigger");
const closeButton = menu.querySelector("button");
const menuLabels = [...menu.querySelectorAll("nav li a > span:last-child")];
const curtain = document.querySelector(".navigation-curtain");
const lifetime = new AbortController();
const options = { signal: lifetime.signal };
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
const sectionIndex = setupSectionIndex(header, document.querySelector(".section-index"), menu, lifetime.signal);
const cursor = setupCursor(document.querySelector(".adaptive-cursor"), lifetime.signal);
let libraries;
let seams;
let menuMotion;
let menuTimer;
let menuClosing = false;
let restoreMenuFocus = false;
let route;

const canAnimate = () => libraries && motion.matches && !document.hidden;

function stopMenuMotion() {
  clearTimeout(menuTimer);
  menuMotion?.kill();
  menuMotion = undefined;
}

function clearMenuPresentation() {
  menu.style.removeProperty("clip-path");
  menuLabels.forEach((label) => {
    label.style.removeProperty("transform");
    label.style.removeProperty("opacity");
  });
}

function settleMenuClosed() {
  stopMenuMotion();
  menuClosing = false;
  clearMenuPresentation();
  document.body.classList.remove("menu-open");
  toggle.setAttribute("aria-expanded", "false");
  cursor.place(document.body);
}

function closeMenuNow(restoreFocus) {
  if (!menu.open) return;
  restoreMenuFocus = restoreFocus;
  menu.close();
  settleMenuClosed();
  if (restoreFocus) toggle.focus({ preventScroll: true });
}

function closeMenu() {
  if (!menu.open) return;
  if (route) dismissRoute(false);
  if (menuClosing || !canAnimate()) {
    closeMenuNow(true);
    return;
  }
  stopMenuMotion();
  menuClosing = true;
  const finish = () => closeMenuNow(true);
  try {
    if (!menu.style.clipPath) menu.style.clipPath = "inset(0% 0% 0% 0%)";
    menuTimer = setTimeout(finish, 460);
    menuMotion = libraries.gsap.to(menu, {
      clipPath: "inset(0% 0% 100% 0%)", duration: .28, ease: "power2.inOut", onComplete: finish
    });
  } catch {
    finish();
  }
}

function openMenu() {
  if (menu.open) return;
  dismissRoute(false);
  restoreMenuFocus = false;
  toggle.focus({ preventScroll: true });
  menu.showModal();
  document.body.classList.add("menu-open");
  toggle.setAttribute("aria-expanded", "true");
  closeButton.focus({ preventScroll: true });
  cursor.place(menu);
  if (!canAnimate()) return;
  const finish = () => {
    stopMenuMotion();
    clearMenuPresentation();
  };
  try {
    const gsap = libraries.gsap;
    gsap.set(menu, { clipPath: "inset(0% 0% 100% 0%)" });
    gsap.set(menuLabels, { y: 12, opacity: 0 });
    menuTimer = setTimeout(finish, 730);
    menuMotion = gsap.timeline({ onComplete: finish })
      .to(menu, { clipPath: "inset(0% 0% 0% 0%)", duration: .42, ease: "power3.inOut" }, 0)
      .to(menuLabels, { y: 0, opacity: 1, duration: .27, stagger: .045, ease: "power2.out" }, .14);
  } catch {
    finish();
  }
}

if (typeof menu.showModal === "function") {
  toggle.hidden = false;
  header.querySelector(".fallback-nav").hidden = true;
  toggle.addEventListener("click", openMenu, options);
  menu.querySelector("form").addEventListener("submit", (event) => {
    event.preventDefault();
    closeMenu();
  }, options);
  menu.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeMenu();
  }, options);
  menu.addEventListener("close", () => {
    if (menu.open) return;
    if (document.body.classList.contains("menu-open")) settleMenuClosed();
    if (restoreMenuFocus) toggle.focus({ preventScroll: true });
    restoreMenuFocus = false;
  }, options);
}

function goTo(target) {
  const hash = `#${target.id}`;
  if (location.hash !== hash) history.pushState(null, "", hash);
  target.scrollIntoView({ block: "start" });
  target.focus({ preventScroll: true });
  libraries?.ScrollTrigger.update();
  sectionIndex.measure();
}

function moveRoute(next) {
  if (next.moved) return;
  next.moved = true;
  closeMenuNow(false);
  document.body.append(curtain);
  goTo(next.target);
}

function dismissRoute(commit) {
  const pending = route;
  if (!pending) return;
  route = undefined;
  clearTimeout(pending.timer);
  pending.timeline?.kill();
  try {
    if (commit) moveRoute(pending);
  } finally {
    curtain.hidden = true;
    curtain.removeAttribute("style");
    document.body.append(curtain);
    document.body.removeAttribute("data-navigating");
    if (!menu.open) sectionIndex.measure();
  }
}

function navigate(target) {
  if (route?.target === target) return;
  dismissRoute(false);
  const next = { target, moved: false };
  route = next;
  document.body.setAttribute("data-navigating", "");
  cursor.reset();
  if (menu.open) {
    stopMenuMotion();
    menuClosing = false;
    clearMenuPresentation();
    menu.append(curtain);
  }
  curtain.hidden = false;
  try {
    const gsap = libraries.gsap;
    gsap.set(curtain, { scaleY: 0, transformOrigin: "top" });
    next.timer = setTimeout(() => { if (route === next) dismissRoute(true); }, 900);
    next.timeline = gsap.timeline({ onComplete: () => { if (route === next) dismissRoute(true); } });
    next.timeline.to(curtain, { scaleY: 1, duration: .26, ease: "power3.inOut" }, 0);
    next.timeline.call(() => {
      if (route !== next) return;
      try { moveRoute(next); } catch { dismissRoute(false); }
    }, [], .26);
    next.timeline.call(() => {
      if (route !== next) return;
      libraries.ScrollTrigger.update();
      sectionIndex.measure();
    }, [], .34);
    next.timeline.set(curtain, { transformOrigin: "bottom" }, .35);
    next.timeline.to(curtain, { scaleY: 0, duration: .29, ease: "power2.inOut" }, .35);
  } catch {
    dismissRoute(true);
  }
}

document.addEventListener("click", (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest?.("a[data-section-link], .site-footer a[href='#top']");
  if (!link) return;
  const target = document.getElementById(link.hash.slice(1));
  if (!target) return;
  if (!canAnimate()) {
    if (menu.contains(link)) closeMenuNow(false);
    return;
  }
  event.preventDefault();
  navigate(target);
}, options);

function followHistory() {
  dismissRoute(false);
  closeMenuNow(false);
  cursor.reset();
  sectionIndex.measure();
}
window.addEventListener("popstate", followHistory, options);
window.addEventListener("hashchange", followHistory, options);

function settleInterruptedMotion() {
  dismissRoute(true);
  if (menuClosing) closeMenuNow(true);
  else if (menu.open) {
    stopMenuMotion();
    clearMenuPresentation();
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) settleInterruptedMotion();
}, options);
motion.addEventListener("change", () => {
  if (!motion.matches) settleInterruptedMotion();
  else initializeAnimation();
}, options);

function installSeams(gsap) {
  const responsive = gsap.matchMedia();
  responsive.add("(prefers-reduced-motion: no-preference)", () => {
    const layers = [];
    const cleanup = () => layers.forEach(({ layer, section }) => {
      layer.remove();
      section.classList.remove("has-section-seam");
    });
    try {
      for (const id of ["experience", "work", "about", "contact"]) {
        const section = document.getElementById(id);
        const layer = document.createElement("div");
        layer.className = "section-seam";
        layer.setAttribute("aria-hidden", "true");
        section.classList.add("has-section-seam");
        section.prepend(layer);
        const seam = { layer, section };
        layers.push(seam);
        seam.animation = gsap.fromTo(layer, { scaleY: 1 }, {
          scaleY: 0, ease: "none", scrollTrigger: {
            trigger: section, start: "top 96%", end: "top 58%", scrub: true, refreshPriority: -1
          }
        });
      }
    } catch {
      layers.forEach(({ animation }) => {
        animation?.scrollTrigger?.kill();
        animation?.kill();
      });
      cleanup();
    }
    return cleanup;
  });
  return responsive;
}

async function initializeAnimation() {
  if (libraries || !motion.matches || lifetime.signal.aborted) return;
  const available = await loadScrollAnimation();
  if (!available || libraries || lifetime.signal.aborted) return;
  libraries = available;
  cursor.enable();
  sectionIndex.useScrollTrigger(libraries.ScrollTrigger);
  libraries.ScrollTrigger.addEventListener("refresh", sectionIndex.measure);
  seams = installSeams(libraries.gsap);
}

if ("requestIdleCallback" in window) requestIdleCallback(initializeAnimation, { timeout: 900 });
else setTimeout(initializeAnimation, 0);

window.addEventListener("pagehide", (event) => {
  dismissRoute(false);
  closeMenuNow(false);
  if (event.persisted) return;
  seams?.revert();
  libraries?.ScrollTrigger.removeEventListener("refresh", sectionIndex.measure);
  lifetime.abort();
}, options);
