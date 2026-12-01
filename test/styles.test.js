import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");

// Body of every `@media (min-width: Npx) { ... }` block, brace-matched.
function media(px) {
  const out = [];
  const re = new RegExp("@media \\(min-width: " + px + "px\\)\\s*\\{", "g");
  for (let m; (m = re.exec(css)); ) {
    let depth = 1, i = re.lastIndex;
    while (depth && i < css.length) depth += css[i] === "{" ? 1 : css[i] === "}" ? -1 : 0, i++;
    out.push(css.slice(re.lastIndex, i - 1));
  }
  return out.join("\n");
}
const decl = (block, sel) => {
  const i = block.indexOf(sel + " {");
  return i < 0 ? "" : block.slice(i, block.indexOf("}", i));
};
// The rules outside every @media block.
function base() {
  let out = "", i = 0;
  for (let at; (at = css.indexOf("@media", i)) >= 0; ) {
    let depth = 0, j = css.indexOf("{", at);
    do depth += css[j] === "{" ? 1 : css[j] === "}" ? -1 : 0, j++; while (depth && j < css.length);
    out += css.slice(i, at);
    i = j;
  }
  return out + css.slice(i);
}

test("quiz is wider on an iPad", () => {
  const m768 = media(768), m1024 = media(1024);
  const w = decl(m768, ".quiz").match(/max-width:\s*(\d+)px/);
  assert.ok(w && +w[1] > 520, ".quiz max-width above 520px from 768px");
  assert.match(decl(m1024, ".q-days"), /grid-template-columns:\s*\S+\s+\S+\s*;/, "reveal days in two columns from 1024px");
  for (const block of [m768, m1024]) {
    const f = decl(block, ".q-main:has(> .q-form)").match(/max-width:\s*(\d+)px/);
    assert.ok(f && +f[1] <= 520, "account step stays at most 520px");
  }
});

test("phone Days: the day strip stays at the top of the screen as the day scrolls", () => {
  // -8px cancels the scroller's top padding, as the Save bar's bottom: -24px does
  assert.match(decl(base(), ".tv-tabs"), /position:\s*sticky;\s*top:\s*-8px;/);
});

test("wide day heading: the route on one line, not the site's 22ch h2", () => {
  assert.match(decl(media(1024), ".tv-head"), /max-width:\s*none/);
});

test("larger text or page zoom: a block grows with its words instead of cutting them off", () => {
  const grid = decl(base(), ".tv-grid");
  assert.match(grid, /grid-template-rows:\s*repeat\(28,\s*minmax\(3\.25rem,\s*auto\)\)\s*1rem;/);
  assert.match(grid, /grid-auto-rows:\s*minmax\(3\.25rem,\s*auto\);/, "a stop past 10 PM too");
  assert.match(decl(base(), ".tv-stop, .tv-drv"), /line-height:\s*1\.3;/);
});

test("keyboard focus: rings inside the scrollers that would clip them", () => {
  assert.match(decl(base(), ".tv-tab:focus-visible, .tv-days:focus-visible"), /outline-offset:\s*-3px/);
});

test("the activity cards fill the screen's height; nothing else in the quiz shrinks", () => {
  assert.match(decl(base(), ".q-main > :not(.q-deck)"), /flex-shrink:\s*0/);
  assert.match(decl(base(), ".q-deck"), /flex:\s*1;/);
  assert.match(decl(base(), ".q-card-top"), /touch-action:\s*pan-y/, "a sideways drag moves the card; up and down still scroll");
});

test("the paywall page fills the window in the site's own colours, and only shows while it is open", () => {
  const page = decl(base(), ".q-page");
  for (const rule of ["position: fixed", "inset: 0", "width: 100%", "height: 100%", "max-width: none", "max-height: none", "margin: 0", "padding: 0", "border: 0", "border-radius: 0", "background: var(--paper)", "overscroll-behavior: contain"])
    assert.ok(page.includes(rule + ";"), rule);
  // a display on the dialog itself would show it while it is closed
  assert.doesNotMatch(page, /display:/);
  assert.match(decl(base(), ".q-page[open]"), /display:\s*flex;\s*flex-direction:\s*column;/);
  assert.ok(css.indexOf(".q-page {") > css.indexOf(".q-pay {"), "after the pop-up's size, which it replaces");
  assert.match(decl(base(), ".q-pay"), /overflow-y:\s*auto;/, "the dialog is the one scroller, so the keys scroll it from any button");
  assert.match(decl(base(), ".q-page::backdrop"), /background:\s*var\(--paper\);/, "nothing dimmed behind it");
});

test("the paywall page: Back to your trip stays at the top and the bar at the bottom, also if the bar is wrapped, and no screen size unfixes them", () => {
  assert.match(decl(base(), ".q-top"), /position:\s*sticky;\s*top:\s*0;/);
  assert.match(decl(base(), ".q-pay-bar"), /position:\s*sticky;\s*bottom:\s*0;/);
  assert.match(decl(base(), ".q-body"), /flex:\s*1 0 auto;/, "short content still leaves the bar at the bottom");
  assert.match(decl(base(), ".q-page > :not(.q-body):has(.q-pay-bar)"), /position:\s*sticky;\s*bottom:\s*0;/, "a wrapper round the bar sticks in its place");
  for (const sel of [".q-top", ".q-pay-bar"]) assert.match(decl(base(), sel), /background:\s*var\(--(paper|bar)\);/, sel + ": the list doesn't show through");
  // every rule that names them, in or out of a media query
  let seen = 0;
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (/\.q-top\b|\.q-pay-bar/.test(m[1])) { seen++; assert.doesNotMatch(m[2], /position:\s*(?!sticky)\w|display:\s*none/, m[1].trim()); }
  assert.ok(seen > 3, "rules were looked at");
});

test("the paywall page: a 44px Not now without a border, a Terms link 44px tall, and a compact bar on short screens that follows the text size", () => {
  assert.match(decl(base(), ".q-pay-bar .q-again"), /min-height:\s*44px;\s*border:\s*0;/);
  assert.match(decl(base(), ".q-pay-bar .q-once a"), /display:\s*inline-flex;[^}]*min-height:\s*44px;/);
  assert.match(css, /@media \(max-height: 30rem\) \{\s*\.q-/, "rem, so larger text counts as a shorter screen");
  assert.doesNotMatch(css, /\.q-price/, "no separate price line");
});

test("dark mode: the open row on wide screens has the app's edge, not only its fill", () => {
  assert.match(decl(media(1024), '.tv-row[aria-current="true"]'), /box-shadow:\s*inset 0 0 0 1px var\(--tv-selEdgeDark\)/);
});
