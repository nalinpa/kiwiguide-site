// The home page (public/index.html, landing.js): the flow gauntlet's landing Round 3b (owner, 2026-12-04).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const page = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const code = readFileSync(new URL("../public/landing.js", import.meta.url), "utf8");

// landing.js run against a stand-in page: the hero's button at `top`, a window `h` tall, and an IntersectionObserver unless `noIO`
function run({ top = 300, h = 852, noIO = false } = {}) {
  const cls = new Set(), seen = [];
  const bar = { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) } };
  const big = { getBoundingClientRect: () => ({ top, bottom: top + 56 }) };
  const win = { innerHeight: h };
  if (!noIO) win.IntersectionObserver = function (cb, opts) { seen.push({ cb, opts }); return { observe: (el) => (seen[seen.length - 1].el = el) }; };
  const document = { querySelector: (s) => (s === ".lp-hero .go" ? big : s === ".lp-bar .go" ? bar : null) };
  vm.runInNewContext(code, { window: win, document, IntersectionObserver: win.IntersectionObserver });
  return { hidden: () => cls.has("lp-off"), io: seen[0] };
}

test("the bar's Plan your trip is hidden while the first view's own button is on screen, and shows once it has scrolled under the bar", () => {
  const p = run({ top: 300 });
  assert.equal(p.hidden(), true, "on screen at load: hidden before the first paint, so it never flashes");
  assert.match(p.io.opts.rootMargin, /^-\d+px 0px 0px 0px$/, "under the pinned bar counts as off screen");
  p.io.cb([{ isIntersecting: false }]);
  assert.equal(p.hidden(), false, "scrolled away: the bar's button shows");
  p.io.cb([{ isIntersecting: true }]);
  assert.equal(p.hidden(), true, "back at the top: hidden again");
  assert.equal(run({ top: 2000 }).hidden(), false, "a page opened scrolled down (a link to #trips): it shows");
});

test("without IntersectionObserver the bar's button simply shows; hidden means visibility only (no jump, not focusable)", () => {
  assert.equal(run({ noIO: true }).hidden(), false);
  const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.lp-bar \.go\.lp-off \{ visibility: hidden; \}/);
  assert.doesNotMatch(page, /lp-off/, "never hidden in the HTML itself: without the script it shows");
});

test("the home page: one main action, Plan your trip, to the planner; the App Store as the quiet line under it; the script from the site", () => {
  assert.match(page, /<script src="\/landing\.js" defer><\/script>/);
  assert.doesNotMatch(page, /<script>(?!\s*$)|<script(?![^>]*\bsrc=)(?![^>]*application\/ld\+json)[^>]*>/, "no inline script (the CSP)");
  const goes = [...page.matchAll(/<a class="go[^"]*" href="([^"]+)">([^<]+)<\/a>/g)];
  assert.ok(goes.length >= 4, "in the bar, the first view, the trips, after the day and the closing card");
  for (const g of goes) assert.deepEqual([g[1], g[2]], ["/plan/", "Plan your trip"]);
  assert.equal((page.match(/Already have a trip\? <a [^>]*href="https:\/\/apps\.apple\.com\/[^"]+"[^>]*>Get the app<\/a>/g) || []).length, 2, "the first view and the closing card");
});
