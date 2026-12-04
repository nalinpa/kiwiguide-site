// Home page: the bar's "Plan your trip" stays hidden while the first view's own button is on screen, so the first view
// offers one button (owner, 2026-12-04). Hidden means visibility: hidden (.lp-off): no layout change in the bar, not
// focusable, not read out. No motion. Without JavaScript or IntersectionObserver the bar's button simply shows.
(function () {
  var big = document.querySelector(".lp-hero .go"), bar = document.querySelector(".lp-bar .go");
  if (!big || !bar || !("IntersectionObserver" in window)) return;
  var under = 64; // the pinned bar's height (60px on a phone, 64px wider): a button under it counts as off screen
  function set(on) { bar.classList.toggle("lp-off", on); }
  var r = big.getBoundingClientRect();
  set(r.bottom > under && r.top < window.innerHeight); // at once (a deferred script: a slow first load can paint both for a moment)
  new IntersectionObserver(function (es) { set(es[es.length - 1].isIntersecting); }, { rootMargin: "-" + under + "px 0px 0px 0px" }).observe(big);
})();
