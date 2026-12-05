import { loadScrollAnimation } from "./scroll-animation.js";

const about = document.querySelector("#about");
const contact = document.querySelector("#contact");
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
let responsive;
let stopped = false;
let near = false;

function configureAnimation(gsap, ScrollTrigger) {
  responsive = gsap.matchMedia();
  responsive.add("(prefers-reduced-motion: no-preference)", (context) => {
    const listeners = new AbortController();
    const header = document.querySelector(".site-header");
    const pageTop = (element) => scrollY + element.getBoundingClientRect().top;

    function headingReveal(section, startAt, endAt, offset) {
      const heading = section.querySelector("h2");
      // Finish by the native anchor position, including on short viewports.
      const end = () => Math.min(pageTop(heading) - innerHeight * endAt, pageTop(section) - header.offsetHeight);
      const start = () => Math.min(pageTop(heading) - innerHeight * startAt, end() - Math.min(96, innerHeight * .25));
      const reveal = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: {
        trigger: heading, start, end, scrub: true
      } });
      heading.querySelectorAll(".editorial-line > *").forEach((line, index) => {
        reveal.fromTo(line, { yPercent: 108 }, { yPercent: 0, duration: 1 }, index * offset);
      });
    }

    headingReveal(about, .85, .40, .19);
    headingReveal(contact, .82, .43, .35);

    const photos = about.querySelector(".about-photos");
    const [primary, secondary] = photos.querySelectorAll(".about-photo-crop");
    const concealed = "inset(100% 0% 0% 0%)";
    const visible = "inset(0% 0% 0% 0%)";
    gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: {
      trigger: primary, start: "top 86%", end: "top 42%", scrub: true
    } })
      .fromTo(primary, { clipPath: concealed }, { clipPath: visible, duration: 1 }, 0)
      .fromTo(primary.querySelector("img"), { scale: 1.05 }, { scale: 1, duration: 1 }, 0);
    // Use the stationary figure as the trigger. Its nested crop can move without changing trigger geometry.
    gsap.fromTo(secondary, { clipPath: concealed, y: 18 }, {
      clipPath: visible, y: 0, ease: "none", scrollTrigger: {
        trigger: secondary.closest("figure"), start: "top 80%", end: "top 48%", scrub: true
      }
    });

    function timedVisit(section, groups) {
      // A group runs once during a visit. Only the whole section leaving rearms it.
      const played = new Set();
      const tweens = new Map();
      function reset() {
        tweens.forEach((tween) => tween.progress(1).kill());
        tweens.clear();
        played.clear();
      }
      ScrollTrigger.create({
        trigger: section, start: "top bottom",
        end: () => pageTop(section) + section.offsetHeight - header.offsetHeight,
        onLeave: reset, onLeaveBack: reset
      });
      groups.forEach(({ region, targets, duration, stagger, threshold, y }) => {
        function play() {
          if (played.has(region)) return;
          const rect = region.getBoundingClientRect();
          if (rect.bottom <= header.offsetHeight || rect.top >= innerHeight) return;
          played.add(region);
          context.add(() => {
            // Leave keyboard-focused content fully visible, even on a quick anchor jump.
            if (region.contains(document.activeElement)) return;
            const tween = gsap.from(targets, {
              y, opacity: .66, duration, stagger, ease: "power2.out", clearProps: "transform,opacity",
              onComplete: () => tweens.delete(region)
            });
            tweens.set(region, tween);
          });
        }
        ScrollTrigger.create({
          trigger: region,
          start: () => Math.min(pageTop(region) - innerHeight * threshold, ScrollTrigger.maxScroll(window) - 2),
          end: "bottom 30%",
          onEnter: play,
          onEnterBack: play
        });
        region.addEventListener("focusin", () => {
          played.add(region);
          tweens.get(region)?.progress(1);
        }, { signal: listeners.signal });
      });
    }

    const aboutGroups = [...about.querySelectorAll(".about-intro, .about-philosophy, .about-crafts, .about-tools")];
    timedVisit(about, aboutGroups.map((region) => ({
      region, targets: [...region.children], duration: .82, stagger: .13, threshold: .74, y: 16
    })));
    const methods = contact.querySelector(".contact-methods");
    const footer = contact.querySelector(".site-footer");
    timedVisit(contact, [
      { region: methods, targets: [...methods.children], duration: .78, stagger: .16, threshold: .73, y: 15 },
      { region: footer, targets: [...footer.children], duration: .65, stagger: .09, threshold: .94, y: 9 }
    ]);

    return () => listeners.abort();
  });

  responsive.add("(min-width: 769px) and (pointer: fine) and (prefers-reduced-motion: no-preference)", () => {
    const photos = about.querySelector(".about-photos");
    const layers = photos.querySelectorAll(".about-photo-motion");
    gsap.fromTo(layers, { y: (index) => index === 0 ? -10 : 8 }, {
      y: (index) => index === 0 ? 10 : -8,
      ease: "none",
      scrollTrigger: { trigger: photos, start: "top bottom", end: "bottom top", scrub: true }
    });
  });
}

async function activate() {
  if (!near || stopped || responsive || !motion.matches) return;
  const libraries = await loadScrollAnimation();
  if (libraries && !stopped && !responsive && motion.matches) {
    try {
      configureAnimation(libraries.gsap, libraries.ScrollTrigger);
    } catch {
      responsive?.revert();
    }
  }
}

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    near = true;
    observer.disconnect();
    activate();
  }, { rootMargin: "550px 0px" });
  observer.observe(about);
  observer.observe(contact);
  motion.addEventListener("change", activate);
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    stopped = true;
    observer.disconnect();
    motion.removeEventListener("change", activate);
    responsive?.revert();
  });
}
