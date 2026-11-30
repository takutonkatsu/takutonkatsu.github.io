const preview = document.querySelector(".preview");
const video = preview.querySelector("video");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
let inView = false;

function showPoster() {
  preview.removeAttribute("data-playing");
}

function updatePlayback() {
  if (reduceMotion.matches || !inView) {
    video.autoplay = false;
    video.pause();
    showPoster();
    return;
  }

  video.muted = true;
  video.autoplay = true;
  if (!video.hasAttribute("src")) {
    video.src = video.dataset.src;
  }
  video.play().catch(showPoster);
}

video.addEventListener("playing", () => {
  if (inView && !reduceMotion.matches && !video.paused) {
    preview.setAttribute("data-playing", "");
  }
});
video.addEventListener("pause", showPoster);
video.addEventListener("error", showPoster);
reduceMotion.addEventListener("change", updatePlayback);

new IntersectionObserver(([entry]) => {
  inView = entry.isIntersecting;
  updatePlayback();
}).observe(preview);
