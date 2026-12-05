function loadThumbnail(image) {
  let usedFallback = false;
  function retryThumbnail() {
    if (usedFallback) {
      image.removeAttribute("src");
      return;
    }
    usedFallback = true;
    image.src = image.dataset.fallback;
  }

  image.addEventListener("error", retryThumbnail);
  image.addEventListener("load", () => {
    // YouTube can return a small placeholder for an unavailable max-resolution image.
    if (!usedFallback && image.naturalWidth <= 120) {
      retryThumbnail();
    } else if (image.naturalWidth > 120) {
      image.hidden = false;
    }
  });
  image.src = image.dataset.thumbnail;
}

const thumbnails = document.querySelectorAll("img[data-thumbnail]");
if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      loadThumbnail(entry.target.querySelector("img[data-thumbnail]"));
    }
  }, { rootMargin: "240px" });

  for (const image of thumbnails) observer.observe(image.closest(".media"));
} else {
  thumbnails.forEach(loadThumbnail);
}
