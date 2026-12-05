const cdn = "https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/";

function loadDependency(globalName, id, filename) {
  if (window[globalName]) return Promise.resolve(window[globalName]);
  const existing = document.getElementById(id);
  const script = existing ?? document.createElement("script");
  return new Promise((resolve) => {
    const listeners = new AbortController();
    function settle() {
      clearTimeout(timeout);
      listeners.abort();
      resolve(window[globalName]);
    }
    const timeout = setTimeout(settle, 5000);
    script.addEventListener("load", settle, { signal: listeners.signal });
    script.addEventListener("error", settle, { signal: listeners.signal });
    if (!existing) {
      script.id = id;
      script.async = true;
      script.src = cdn + filename;
      document.head.append(script);
    }
  });
}

let dependencies;

export function loadScrollAnimation() {
  return (dependencies ??= (async () => {
    const gsap = await loadDependency("gsap", "opening-gsap", "gsap.min.js");
    if (!gsap) return;
    const ScrollTrigger = await loadDependency("ScrollTrigger", "achievement-scrolltrigger", "ScrollTrigger.min.js");
    if (!ScrollTrigger) return;
    gsap.registerPlugin(ScrollTrigger);
    return { gsap, ScrollTrigger };
  })().catch(() => undefined));
}
