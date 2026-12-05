import { prepareHero } from "./hero.js";

const opening = document.querySelector("#opening");
const hero = document.querySelector("#top");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const heroEffects = prepareHero(hero, motion);
const sessionKey = "rahul-opening-v1";

function getGsap() {
  if (window.gsap) return Promise.resolve(window.gsap);
  return new Promise((resolve) => {
    const dependency = document.querySelector("#opening-gsap");
    const controller = new AbortController();
    const settle = () => {
      clearTimeout(timeout);
      controller.abort();
      resolve(window.gsap);
    };
    const timeout = setTimeout(settle, 1050);
    dependency.addEventListener("load", settle, { signal: controller.signal });
    dependency.addEventListener("error", settle, { signal: controller.signal });
  });
}

async function startOpening() {
  if (opening.hidden) {
    heroEffects.enable();
    return;
  }

  const gsap = await getGsap();
  if (!gsap || opening.hidden || location.hash || motion.matches || document.hidden) {
    opening.hidden = true;
    heroEffects.enable();
    return;
  }

  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const skip = opening.querySelector("button");
  const background = [...document.querySelectorAll("body > .site-header, body > .skip-link, main > section:not(.intro)")];
  const tracks = [...opening.querySelectorAll(".reel-track")];
  const letters = tracks.map((track) => track.textContent.trim());
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const compact = matchMedia("(max-width: 48rem)").matches;
  const lastLock = compact ? 2.3 : 2.8;
  const curtainAt = lastLock + (compact ? .35 : .48);
  let timeline;
  let watchdog;
  let finished = false;

  function finish(focusHero = false) {
    if (finished) return;
    finished = true;
    clearTimeout(watchdog);
    listeners.abort();
    timeline?.kill();
    opening.hidden = true;
    opening.style.removeProperty("transform");
    background.forEach((item) => { item.inert = false; });
    tracks.forEach((track, index) => {
      track.textContent = letters[index];
      track.removeAttribute("style");
    });
    heroEffects.resetEntrance();
    if (focusHero || document.activeElement === skip) hero.focus({ preventScroll: true });
    heroEffects.enable();
  }

  try {
    watchdog = setTimeout(() => finish(), 5600);
    opening.dispatchEvent(new Event("opening-ready"));
    skip.addEventListener("click", () => finish(true), options);
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape") finish(true);
    }, options);
    window.addEventListener("hashchange", () => finish(), options);
    window.addEventListener("pagehide", () => finish(), options);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) finish();
    }, options);
    motion.addEventListener("change", () => {
      if (motion.matches) finish();
    }, options);

    sessionStorage.setItem(sessionKey, "1");
    background.forEach((item) => { item.inert = true; });
    skip.focus({ preventScroll: true });
    timeline = gsap.timeline({ paused: true, onComplete: () => finish() });

    tracks.forEach((track, index) => {
      const finalIndex = alphabet.indexOf(letters[index]);
      const steps = (compact ? 21 : 35) + index % 4;
      const fragment = document.createDocumentFragment();
      for (let row = 0; row <= steps; row++) {
        const character = document.createElement("span");
        character.textContent = alphabet[(finalIndex - steps + row + 52) % 26];
        fragment.append(character);
      }
      track.replaceChildren(fragment);
      const start = index * .004;
      const lock = lastLock - (tracks.length - 1 - index) * .088;
      gsap.set(track, { filter: "blur(1.8px)" });
      timeline.to(track, {
        yPercent: -100 * steps / (steps + 1),
        duration: lock - start,
        ease: (progress) => 1 - (1 - progress) ** 2.25
      }, start);
      timeline.to(track, { filter: "blur(0px)", duration: .52, ease: "power1.out" }, lock - .52);
    });

    heroEffects.entrance(gsap, timeline, curtainAt);
    timeline.to(opening, { yPercent: -101, duration: .7, ease: "power3.inOut" }, curtainAt);
    timeline.play(0);
  } catch {
    finish();
  }
}

startOpening();
