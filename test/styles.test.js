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
  // the account step (and the photo breaks) 520px at most from 768px up, by padding, so its sign-yellow band still runs the
  // header's width (the sign-up's round 2); nothing wider from 1024px
  const f = decl(m768, ".q-main:has(.q-form), .q-main:has(> .q-brk)").match(/padding-inline:\s*max\(24px, calc\(\(100% - (\d+)px\) \/ 2\)\)/);
  assert.ok(f && +f[1] <= 520, "account step stays at most 520px");
  assert.doesNotMatch(m1024, /\.q-form\)/, "and no other width from 1024px");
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

// The paywall's round 4 (owner, 2026-12-03): on the selling page Back to your trip is a round X at the top right of its band, and
// scrolls away with it; Not now stays in the bar, which never moves. Every other page keeps Back to your trip at the top.
test("the paywall page: the bar stays at the bottom, also if it is wrapped, and no screen size unfixes it; Back to your trip stays at the top but on the selling page, where it is the band's X", () => {
  assert.match(decl(base(), ".q-top"), /position:\s*sticky;\s*top:\s*0;/);
  assert.match(decl(base(), ".q-pay-bar"), /position:\s*sticky;\s*bottom:\s*0;/);
  assert.match(decl(base(), ".q-body"), /flex:\s*1 0 auto;/, "short content still leaves the bar at the bottom");
  assert.match(decl(base(), ".q-page > :not(.q-body):has(.q-pay-bar)"), /position:\s*sticky;\s*bottom:\s*0;/, "a wrapper round the bar sticks in its place");
  for (const sel of [".q-top", ".q-pay-bar"]) assert.match(decl(base(), sel), /background:\s*var\(--(paper|bar)\);/, sel + ": the list doesn't show through");
  // the selling page (it alone has the trip's card): Back is the band's round X at its top right, in the column, scrolling with it
  const X = ".q-page:has(.q-paytrip) .q-top";
  assert.match(decl(base(), X), /position:\s*absolute;\s*top:\s*0;/);
  assert.match(decl(base(), ".q-page:has(.q-paytrip) .q-up"), /width:\s*44px;/, "44px to tap");
  // every rule that names them, in or out of a media query: none unfixes the bar, and only the X's own rule moves Back
  let seen = 0;
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (/\.q-top\b|\.q-pay-bar/.test(m[1]) && m[1].trim() !== X) { seen++; assert.doesNotMatch(m[2], /position:\s*(?!sticky)\w|display:\s*none/, m[1].trim()); }
  assert.ok(seen > 3, "rules were looked at");
  // (V2 fix 3, fix round 1: no fade over the page above the bar; the photos take up the fold, quiz.js fitFold)
  assert.doesNotMatch(css, /\.q-pay-bar::before/);
});

test("the paywall page: a 44px Not now without a border, a Terms link 44px tall, and a compact bar on short screens that follows the text size", () => {
  assert.match(decl(base(), ".q-pay-bar .q-again"), /min-height:\s*44px;\s*border:\s*0;/);
  assert.match(decl(base(), ".q-pay-bar .q-once a"), /display:\s*inline-flex;[^}]*min-height:\s*44px;/);
  assert.match(css, /@media \(max-height: 30rem\) \{\s*\.q-/, "rem, so larger text counts as a shorter screen");
  assert.doesNotMatch(css, /\.q-price/, "no separate price line");
});

// the rules inside one media query, written exactly as given
function inside(query) {
  const at = css.indexOf("@media " + query + " {");
  if (at < 0) return "";
  let i = css.indexOf("{", at) + 1;
  const from = i;
  for (let depth = 1; depth; i++) depth += css[i] === "{" ? 1 : css[i] === "}" ? -1 : 0;
  return css.slice(from, i - 1);
}
// a font-size in px, worked out: root is 1rem, high the screen's height (min, max, sums, rem, px and vh)
const px = (size, root, high) => Function("min", "max", "return " + size.replace(/([\d.]+)rem/g, (m, n) => "(" + n * root + ")").replace(/([\d.]+)vh/g, (m, n) => "(" + (n * high) / 100 + ")").replace(/([\d.]+)px/g, "$1"))(Math.min, Math.max);

test("BF-4: on short screens the bar's words are capped; on tall ones they grow fully with the text size, and at normal text they never change", () => {
  const short = inside("(max-height: 30rem)");
  for (const [sel, rem, cap] of [[".q-up", 1, 20], [".q-pay-bar .q-error", 0.875, 18], [".q-pay-bar .q-cta", 1.125, 20], [".q-pay-bar .q-again", 1, 18], [".q-pay-bar .q-once", 0.8125, 16]]) {
    const size = (decl(short, sel).match(/font-size:\s*([^;]+);/) || [])[1];
    assert.ok(size, sel + " has a size of its own here");
    const at = (root, high) => Math.round(px(size, root, high) * 10) / 10;
    for (const high of [250, 256, 280, 331, 460]) assert.equal(at(32, high), cap, sel + " at 200%, " + high + " high: capped");
    for (const high of [660, 667, 800, 844, 900, 1180]) assert.equal(at(32, high), rem * 32, sel + " at 200%, " + high + " high: full size");
    for (const high of [480, 568, 600]) assert.ok(at(32, high) >= at(32, high - 20) && at(32, high) > cap && at(32, high) <= rem * 32, sel + " at 200%, " + high + " high: in between");
    for (const high of [200, 256, 331, 460, 480]) assert.equal(at(16, high), rem * 16, sel + " at normal text, " + high + " high");
    for (const high of [460, 660, 900]) assert.ok(at(24, high) <= rem * 24, sel + " at 150%");
  }
});

test("the compact bar on short screens: Unlock and Not now side by side, 44px, with the caption under both; stacked when large text needs the width and there is the height; and the page still scrolls", () => {
  const short = inside("(max-height: 30rem)");
  assert.match(decl(short, ".q-pay-bar .q-actions"), /display:\s*grid;\s*grid-template-columns:\s*1fr auto;/);
  assert.match(decl(short, ".q-pay-bar .q-once"), /grid-row:\s*2;\s*grid-column:\s*1 \/ -1;/);
  assert.match(decl(short, ".q-pay-bar .q-cta"), /min-height:\s*44px;/);
  assert.match(decl(short, ".q-pay-bar"), /padding-block:\s*6px 0;/);
  assert.match(decl(short, ".q-top"), /padding-block:\s*0;/);
  // the caption is taken out of its second row too, so it stays right under Unlock
  const tall = inside("(max-height: 30rem) and (max-width: 20rem) and (min-height: 500px)");
  assert.match(decl(tall, ".q-pay-bar .q-actions"), /grid-template-columns:\s*1fr;/);
  assert.match(decl(tall, ".q-pay-bar .q-once"), /grid-row:\s*auto;/);
  assert.ok(css.indexOf("(max-width: 20rem) and (min-height: 500px)") > css.indexOf("@media (max-height: 30rem) {"), "after the rule it changes");
  // no rule, in any media query, fixes a height or stops the page scrolling
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (/\.q-pay-bar/.test(m[1])) { assert.doesNotMatch(m[2], /(^|[;\s])height:/, m[1].trim()); for (const h of m[2].matchAll(/min-height:\s*([\d.]+)px/g)) assert.ok(+h[1] <= 56, m[1].trim() + ": " + h[0]); }
    if (/\.q-(page|pay)\b(?!-)/.test(m[1]) && !/::backdrop/.test(m[1])) assert.doesNotMatch(m[2], /overflow(-y)?:\s*(hidden|clip|visible)/, m[1].trim());
  }
});

test("dark mode: the open row on wide screens has the app's edge, not only its fill", () => {
  assert.match(decl(media(1024), '.tv-row[aria-current="true"]'), /box-shadow:\s*inset 0 0 0 1px var\(--tv-selEdgeDark\)/);
});

test("BF-9: while the page closes, taps on the quiz's header and screen wait (quiz.js calm); the page's own dialog and the keys never do", () => {
  const rule = css.replace(/\/\*[^]*?\*\//g, "").match(/([^{}]*)\{\s*pointer-events:\s*none;\s*\}/g) || [];
  assert.deepEqual(rule.map((r) => r.trim()), ["body.q-calm > .q-head, body.q-calm > .q-main { pointer-events: none; }"], "only the header and the quiz, and only while calm");
  const page = readFileSync(new URL("../public/plan/index.html", import.meta.url), "utf8");
  assert.match(page, /<body class="quiz">\s*<header class="q-head">[^]*<\/header>\s*<main id="q" class="q-main">/, "both are the body's own children (the dialog is added to the body, beside them)");
  assert.match(page, /\/styles\.css\?v=50"/, "a new version of the stylesheet"); // (Part C, its fix of Part L's M2, the flow gauntlet's port, its fix round 1, its small fixes and the owner's phone round)
});

test("F-4: an answer card still grows to fill the screen, to 96px at most, from 56px; one let out (quiz.js fitCards) is as tall as its words; in the iPad grid every card is", () => {
  const card = decl(base(), ".q-btn");
  assert.match(card, /flex:\s*1 0 auto;/, "it still grows to fill the screen");
  assert.match(card, /max-height:\s*96px;/, "to 96px at most");
  assert.match(card, /min-height:\s*56px;/, "from 56px: a card that fits keeps today's size");
  assert.match(card, /padding:\s*14px 18px;/, "the normal padding");
  assert.match(decl(base(), ".q-btn.q-fit"), /max-height:\s*none;\s*flex-grow:\s*0;/, "let out: its words' height, no more");
  assert.match(decl(media(768), ".q-main:has(> .q-btn) > .q-btn"), /min-height:\s*auto;\s*max-height:\s*none;/, "the grid: a row is as tall as its card's words, also when the screen is short");
  // nothing else caps it, or cuts its words off
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.q-btn\b/.test(m[1]) && !/::/.test(m[1])) assert.doesNotMatch(m[2], /(^|[;\s])height:|overflow:\s*(hidden|clip)|max-height:(?!\s*(96px|none);)/, m[1].trim());
});

test("F-1: the done page's first step: the number is the step's own, so the notice's bold words and the For iPhone and iPad line under Get Kiwi Guide aren't drawn as numbers or columns", () => {
  assert.match(decl(base(), ".q-steps li > b"), /border-radius:\s*50%;/, "the number");
  assert.match(decl(base(), ".q-steps li > span"), /flex-direction:\s*column;/, "the step's words");
  assert.doesNotMatch(css, /\.q-steps (b|span) \{/, "nothing inside a step is taken for its number or its column");
  assert.match(decl(base(), ".q-steps small"), /color:\s*var\(--muted\);/);
});

// (the paywall's round 4: the caption is One payment. No subscription. Paid via Stripe. Terms; For iPhone and iPad is in How it works)
test("F-1, fix round 1: on very short screens (480px or less, in px so larger text doesn't change it) the caption leaves out Paid via Stripe, and nothing else", () => {
  const short = inside("(max-height: 480px)");
  assert.match(decl(short, ".q-once .q-secure"), /display:\s*none;/);
  assert.equal(short.trim().split("}").filter((r) => r.trim()).length, 1, "only that rule");
  assert.doesNotMatch(base(), /\.q-secure\s*\{/, "on other screens it shows");
  const page = readFileSync(new URL("../public/plan/index.html", import.meta.url), "utf8");
  assert.match(page, /\/styles\.css\?v=50"/, "a new version of the stylesheet"); // (Part C, its fix of Part L's M2, the flow gauntlet's port, its fix round 1, its small fixes and the owner's phone round)
});

// (the trip page's round 4: Why this trip? is one panel joined to the trip's card, a row a reason, each one sentence)
test("G-2 to G-4: Why this trip's rows, the paywall's trip and How it works: framed, not only coloured; their words wrap and grow with the text", () => {
  assert.match(decl(base(), ".q-main > .q-why"), /border:\s*1px solid var\(--line\);/, "the reasons' panel has an edge, in light and dark (a colour token)");
  assert.match(decl(base(), ".q-why li + li"), /border-top:\s*1px solid var\(--line\);/, "and a line between its rows");
  const why = decl(base(), ".q-why li");
  assert.match(why, /overflow-wrap:\s*anywhere;/, "a long word wraps, never pushing the page sideways");
  assert.match(why, /font-size:\s*1rem;/, "its words grow with the text (rem)");
  assert.match(decl(base(), ".q-why-i"), /width:\s*[\d.]+rem;\s*height:\s*[\d.]+rem;/, "and so does each row's picture");
  // G-1: a name's longest word (Queenstown, Christchurch) is wider than a 320px screen in the title at 200% text: it wraps
  assert.match(decl(base(), ".q-main h1"), /overflow-wrap:\s*break-word;/, "a title's long word wraps, never cut off or pushing the page sideways");
  // fix round 1: hyphenated where the browser can (the page says it's in New Zealand English), the in-word wrap as the fallback
  assert.match(decl(base(), ".q-main h1"), /-webkit-hyphens:\s*auto;\s*hyphens:\s*auto;/, "a long word is hyphenated where the browser can");
  assert.match(readFileSync(new URL("../public/plan/index.html", import.meta.url), "utf8"), /<html lang="en-NZ">/, "hyphenation needs the page's language");
  assert.match(decl(base(), ".q-vh"), /position:\s*absolute;[^}]*clip-path:\s*inset\(50%\);/, "its heading for screen readers only: the rows are seen joined to the trip's card");
  assert.match(decl(base(), ".q-why b"), /font-weight:\s*700;\s*color:\s*var\(--ink\);/, "their answer in bold ink, then what the trip does with it, one sentence");
  // the card's own rules (from a line's start: the trip page's .q-main > .q-paytrip rules come first, and only resize it there)
  const trip = decl(base(), "\n.q-paytrip");
  assert.match(trip, /border:\s*1px solid var\(--line\);/);
  assert.match(trip, /overflow-wrap:\s*anywhere;/);
  assert.match(decl(base(), "\n.q-paytrip p"), /margin:\s*0;/, "the dialog's paragraph gap isn't inside it");
  const n = decl(base(), ".q-how .q-n");
  assert.match(n, /border-radius:\s*50%;/, "the number in a circle");
  assert.match(n, /width:\s*[\d.]+rem;\s*height:\s*[\d.]+rem;/, "that grows with the text");
  assert.match(n, /background:\s*var\(--kiwi\);\s*color:\s*#12292c;/, "the done page's colours: dark on yellow in light and dark");
  assert.doesNotMatch(css, /\.q-match\b/, "the long sentence's style has gone with it");
});

test("L-1: the box in the form's place while it loads is in the page's flow, beside the form's own box: never over it, and nothing hides the form; the spinners stop for reduced motion, leaving the words", () => {
  const box = decl(base(), ".q-loading");
  const h = box.match(/min-height:\s*(\d+)px;/);
  assert.ok(h && +h[1] >= 480, "about as tall as the form, so nothing jumps when it comes");
  assert.doesNotMatch(box, /justify-content:\s*(center|flex-end)/, "its words at the top, where a short screen shows them");
  assert.match(box, /border:\s*1px solid var\(--line\);/, "an edge, in light and dark (a colour token)");
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    // in the flow: nothing lifts it out, moves it or stacks it over the form
    if (/\.q-loading\b/.test(m[1])) assert.doesNotMatch(m[2], /position:|z-index:|inset|margin[a-z-]*:\s*-|transform:|float:/, m[1].trim());
    // the form's own box is never hidden, cut off or covered by its own rules
    if (/#u-checkout/.test(m[1])) assert.doesNotMatch(m[2], /display:\s*none|visibility|opacity|(^|[;\s])(max-)?height:|overflow|position|z-index|clip/, m[1].trim());
  }
  assert.match(decl(base(), ".q-loading + #u-checkout"), /min-height:\s*0;/, "no empty gap under the box while the form loads");
  assert.match(decl(base(), ".q-loading::before, .q-cta.q-wait::before"), /animation:\s*q-spin [^;]*infinite;/, "a spinner on each wait");
  assert.match(css, /@keyframes q-spin \{ to \{ transform: rotate\(360deg\); \} \}/);
  assert.match(inside("(prefers-reduced-motion: reduce)"), /\.q-loading::before, \.q-cta\.q-wait::before \{ display: none; \}/, "reduced motion: no spinning, the words alone");
  // a short screen (or larger text: rem follows it there): the words stay in view, the spinner beside them and the bar's cap on
  // their size (measured in Chrome at every B-5 size, at 200% text: before this, 320x256 showed 20px of them)
  const short = inside("(max-height: 30rem)");
  assert.match(decl(short, ".q-loading"), /flex-direction:\s*row;\s*align-items:\s*flex-start;[^}]*font-size:\s*min\(1\.0625rem, max\(18px, 18px \+ \(100vh - 460px\) \* 0\.05\)\);/);
  assert.match(decl(short, ".q-loading::before"), /width:\s*1\.25em;\s*height:\s*1\.25em;/, "a spinner the size of the words");
  const page = readFileSync(new URL("../public/plan/index.html", import.meta.url), "utf8");
  assert.match(page, /\/styles\.css\?v=50"/, "a new version of the stylesheet"); // (Part C, its fix of Part L's M2, the flow gauntlet's port, its fix round 1, its small fixes and the owner's phone round)
});

test("C-4: the calendar: seven columns sharing the width (a 320px screen fits them, at 200% text too), days and month buttons 44px tall at least, the trip's days a band with edges and its ends framed and filled (not only a colour), a focus ring; nothing inline", () => {
  const grid = decl(base(), ".q-cal-grid");
  assert.match(grid, /width:\s*100%;\s*table-layout:\s*fixed;/, "seven columns that share the width, whatever their words");
  const day = decl(base(), ".q-day");
  assert.match(day, /width:\s*100%;\s*min-height:\s*44px;\s*padding:\s*0;/, "a day fills its column, 44px tall at least, no padding to push it wider");
  assert.doesNotMatch(day, /font-size:\s*\d+px|(^|[;\s])height:|white-space/, "its number grows with the text");
  assert.match(day, /font-size:\s*min\(1em, 8\.5vw\);/, "until two digits would be wider than a column on a 320px screen (at 200% text, 34px digits are 43px wide: the column is 41)");
  assert.match(decl(base(), ".q-cal-go"), /width:\s*44px;\s*height:\s*44px;/, "Previous and Next month");
  assert.match(decl(base(), ".q-cal"), /max-width:\s*[\d.]+rem;/, "a readable width on a wide screen, growing with the text");
  // the trip: an edge above and below each day in it, one smooth band (V2 fix 19: no side borders, so no join at each day), its first
  // and last framed all round and filled, square where the band runs on from them
  assert.match(decl(base(), ".q-day.q-in"), /border-width:\s*2px 0;\s*border-color:\s*var\(--tv-selected\);[^}]*background:\s*var\(--tv-selFill\);/);
  assert.match(decl(base(), ".q-day.q-first:not(.q-last)"), /border-radius:\s*12px 0 0 12px;/);
  assert.match(decl(base(), ".q-day.q-last:not(.q-first)"), /border-radius:\s*0 12px 12px 0;/);
  assert.match(css, /\.q-cal-grid \{[^}]*border-collapse:\s*collapse;/, "the days' cells touch");
  assert.match(decl(base(), ".q-cal-grid td"), /padding:\s*2px 0;/, "no room between them across a row");
  assert.match(decl(base(), ".q-day.q-first, .q-day.q-last"), /border-color:\s*var\(--tv-selected\);\s*background:\s*var\(--tv-selected\);\s*color:\s*var\(--paper\);\s*font-weight:\s*800;/);
  assert.match(decl(base(), ".q-day"), /border:\s*2px solid transparent;/, "every day has the frame's room, so a pick moves nothing");
  assert.match(decl(base(), '.q-day[aria-disabled="true"]'), /cursor:\s*default;/);
  assert.match(decl(base(), ".q-day:focus-visible, .q-cal-go:focus-visible"), /outline:\s*3px solid var\(--kiwi\);/);
  assert.match(decl(base(), ".q-cal h2"), /max-width:\s*none;/, "not the site's 22ch heading");
  // the content security policy allows no inline styles: none in the quiz's markup
  assert.doesNotMatch(readFileSync(new URL("../public/plan/quiz.js", import.meta.url), "utf8"), /style="/);
  assert.match(readFileSync(new URL("../public/plan/index.html", import.meta.url), "utf8"), /\/styles\.css\?v=50"/, "a new version of the stylesheet");
});

test("L-1 (the review's M2): the pay button's words while it waits read as well as when it's on (white on green at full strength, about 5:1; dimmed to 60% it was about 2.5:1); every other button that's off is still dimmed", () => {
  assert.match(decl(base(), ".q-cta.q-wait:disabled"), /^[^{]*\{ opacity: 1; $/, "only its opacity");
  assert.match(decl(base(), "button.q-cta:disabled"), /opacity:\s*0\.6;/);
  assert.match(readFileSync(new URL("../public/plan/index.html", import.meta.url), "utf8"), /\/styles\.css\?v=50"/, "a new version of the stylesheet");
});

// Trip variety (Task 4): the long driving line under a card's foot is in the card's quiet words (its towns' line), not the foot's bold accent
test("trip variety: a card's long driving line is the cards' muted colour and size", () => {
  assert.match(decl(base(), ".q-trip-text .q-trip-long"), /margin-top:\s*0;\s*font-size:\s*0\.875rem;\s*font-weight:\s*400;\s*color:\s*var\(--muted\);/);
  assert.match(decl(base(), ".q-trip-text span"), /font-size:\s*0\.875rem;\s*color:\s*var\(--muted\);/, "the towns' line, the same");
});

// Fix round 1 of the port (the review's M3): a ring in ink where there was only the site's yellow (about 1.5:1 on the page in light)
// or, on a field in error (its edge stays red), a faint glow
test("focus: a field in error, the paywall's questions and its day strip show focus in ink, 3:1 or more on the page and its panels, light and dark", () => {
  // (V2 fix 11: drawn inside the field, past its red edge, so it never sticks out of the column)
  const err = '.q-form input[aria-invalid="true"]:focus-visible';
  assert.match(decl(base(), err), /box-shadow:\s*inset 0 0 0 2px var\(--bar\), inset 0 0 0 4px var\(--ink\);/);
  assert.ok(css.indexOf(err) > css.indexOf(".q-form input:focus-visible {"), "after the plain field's");
  assert.match(decl(base(), ".q-faq summary:focus-visible"), /outline:\s*3px solid var\(--ink\);/);
  assert.match(decl(base(), ".q-strip:focus-visible"), /outline-color:\s*var\(--ink\);/, "over the site's ring for a tab stop (its width and offset)");
  const tok = (name) => [...css.matchAll(new RegExp("--" + name + ": *(#[0-9a-fA-F]{6});", "g"))].map((m) => m[1]);
  const lum = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const [ink, paper, bar] = [tok("ink"), tok("paper"), tok("bar")];
  assert.deepEqual([ink.length, paper.length, bar.length], [2, 2, 2], "light, then dark");
  for (const m of [0, 1]) for (const ground of [paper[m], bar[m]]) assert.ok(ratio(ink[m], ground) >= 3, (m ? "dark" : "light") + ": " + ink[m] + " on " + ground);
});

// ---- Task V2: the flow redesign's small fixes (owner, 2026-12-03) ----
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lumOf = (rgb) => { const v = rgb.map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const contrast = (a, b) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const token = (name) => [...css.matchAll(new RegExp("--" + name + ": *(#[0-9a-fA-F]{6});", "g"))].map((m) => m[1]);

test("V2 fixes 6 and 7: each reason runs the row's whole width; its picture a teal circle with a yellow glyph, never green", () => {
  const line = decl(base(), ".q-why li > span:last-child");
  assert.match(line, /flex:\s*1;\s*min-width:\s*0;/, "the row's width after its picture");
  assert.doesNotMatch(line, /text-wrap:\s*balance/, "no balancing, which wrapped each line at about two-thirds");
  const tile = decl(base(), "\n.q-why-i"); // (from a line's start: the home page's ".lp-rows .q-why-i" comes first)
  assert.match(tile, /border-radius:\s*50%;\s*background:\s*var\(--teal\);\s*color:\s*var\(--kiwi\);/);
  assert.ok(contrast(hex(token("kiwi")[0]), hex(token("teal")[0])) >= 3, "the glyph 3:1 or more on its circle");
});

test("V2 fix 9: sign-up's Terms line right under the ways in, in ink: 4.5:1 or more, light and dark", () => {
  assert.match(decl(base(), "\n.q-main:has(.q-form) > .q-terms"), /margin-top:\s*0;\s*color:\s*var\(--ink\);/); // (from a line's start: it shares a rule above)
  const [ink, paper] = [token("ink"), token("paper")];
  for (const m of [0, 1]) assert.ok(contrast(hex(ink[m]), hex(paper[m])) >= 4.5, ink[m] + " on " + paper[m]);
});

test("V2 fix 11: a focused field's ring is drawn inside it, so nothing sticks out past the column's edges", () => {
  const plain = decl(base(), ".q-form input:focus-visible");
  assert.match(plain, /border-color:\s*var\(--ink\);\s*box-shadow:\s*inset 0 0 0 1px var\(--ink\);/);
  // every shadow on a field, focused or in error, is inside it (the transparent outline shows only in forced colours)
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/\.q-form input/.test(m[1])) continue;
    const sh = (m[2].match(/box-shadow:\s*([^;]+);/) || [])[1];
    if (sh) for (const part of sh.split(/,(?![^(]*\))/)) assert.match(part.trim(), /^inset /, m[1].trim() + ": " + part);
    assert.doesNotMatch(m[2], /outline-offset:\s*[1-9]/, m[1].trim());
  }
});

test("V2 fix 17: the trip so far sits right under the answers, not pinned to the screen's foot; a step's own button stays at the foot", () => {
  const card = decl(base(), ".q-main > .q-sofar");
  assert.ok(card.length > 0);
  assert.doesNotMatch(card, /margin-top:\s*auto/);
  assert.match(decl(base(), ".q-main:has(> .q-sofar) > :is(.q-next, .q-skip)"), /order:\s*1;\s*margin-top:\s*auto;/);
  assert.match(decl(base(), ".q-sofar p + p"), /overflow-wrap:\s*anywhere;/, "(its parts kept whole by quiz.js: pagewire.test.js)");
});

test("V2 fix 20: the town photos' scrim starts 40px above the words and is no darker than it needs: white words 4.5:1 or more over any photo, a white one too", () => {
  const box = decl(base(), ".q-town-text");
  const pad = +(box.match(/padding:\s*(\d+)px 16px 14px;/) || [])[1];
  const stop = box.match(/rgba\(4, 22, 25, 0\) 0, rgba\(4, 22, 25, ([\d.]+)\) (\d+)px\)/);
  assert.ok(pad && stop, box);
  const a = +stop[1], at = +stop[2];
  assert.ok(at <= pad, "full strength by the name's top");
  assert.ok(pad <= 40 && a < 0.9, "lighter than before (0.9 from 64px above the words): a photo keeps its colour");
  // browsers blend in sRGB: the scrim over a white photo, the worst any photo can be
  const over = [4, 22, 25].map((c) => a * c + (1 - a) * 255);
  assert.ok(contrast([255, 255, 255], over) >= 4.5, "white on the scrim over white: " + contrast([255, 255, 255], over).toFixed(2));
});

// ---- Task V2, fix round 1 ----
test("V2 fix 1, fix round 1: the day cards the same height by their content: the route and the place each a two-line slot; the strip's own room taken back, so a section's gap follows it", () => {
  assert.match(decl(base(), ".q-dcards b, .q-dcards li > span:last-child"), /display:\s*-webkit-box;\s*-webkit-box-orient:\s*vertical;\s*-webkit-line-clamp:\s*2;\s*overflow:\s*hidden;/);
  assert.match(decl(base(), "\n.q-dcards b"), /line-height:\s*1\.3;/);
  assert.ok(css.includes(".q-dcards b { min-height: calc(2 * 1.3em); }"), "two of the route's lines");
  assert.ok(css.includes(".q-dcards li > span:last-child { min-height: calc(2 * 1.4em); }"), "two of the place's lines (the card's line-height)");
  assert.match(decl(base(), ".q-dcards li"), /line-height:\s*1\.4;/);
  assert.match(decl(base(), ".q-strip"), /^\.q-strip \{ margin:\s*-4px;\s*padding:\s*4px;/, "its 4px of room for the cards' edges, taken back outside it");
});

test("V2 fix 8 and 10, fix round 1 (M2): once open, Continue with email keeps its envelope on the icons' edge, its words after it", () => {
  const open = decl(base(), '.q-mailbtn[aria-expanded="true"]');
  assert.match(open, /justify-content:\s*flex-start;/);
  assert.match(open, /padding-block:\s*0;\s*padding-right:\s*0;/, "its left padding the closed buttons' (52px: the icon at 20px, then the words)");
  assert.doesNotMatch(open, /padding-left|padding:\s/);
  assert.ok(!css.includes('.q-mailbtn[aria-expanded="true"] svg'), "its icon where the others are");
  assert.match(decl(base(), ".q-apple svg, .q-google svg, .q-mailbtn svg"), /left:\s*20px;\s*top:\s*0;\s*bottom:\s*0;\s*margin-block:\s*auto;/, "centred at any size");
});

test("V2 fix 17, fix round 1 (M3): the trip so far never starts or ends a line with its dot: where it goes on its own line, then the rest pulled back by the dot's width, which the line clips", () => {
  assert.match(decl(base(), ".q-sofar p + p"), /overflow:\s*hidden;/);
  assert.match(decl(base(), ".q-sofar-to"), /display:\s*block;/);
  assert.match(decl(base(), ".q-sofar-more"), /display:\s*block;\s*margin-left:\s*-0\.75em;/);
  assert.match(decl(base(), ".q-sofar-more .q-nb"), /display:\s*inline-block;/, "each part whole");
  assert.match(decl(base(), ".q-sep"), /left:\s*0;\s*width:\s*0\.75em;/, "as wide as the line is pulled back");
});

test("V2 fix 17, fix round 2: at large text a part wider than the line wraps inside itself, nothing cut, its dot in its own padding", () => {
  const nb = decl(base(), ".q-sofar-more .q-nb");
  assert.match(nb, /position:\s*relative;/);
  assert.match(nb, /padding-left:\s*0\.75em;/, "its lines start where the line does, the dot before them");
  assert.match(nb, /white-space:\s*normal;/, "not the page's nowrap .q-nb: it can wrap when it alone is wider than the line");
  assert.match(decl(base(), ".q-sep"), /position:\s*absolute;/, "out of the flow: no break between the dot and its part");
  assert.match(decl(base(), ".q-sofar p + p"), /overflow-wrap:\s*anywhere;/, "and a word longer than the line breaks too");
});

// The owner's phone round (2026-12-04): the season question a size down on a phone; no band over the "What are you into?" cards
test("the season question is a size down on a phone (desktop as it was); the cards' question band is hidden, kept for screen readers", () => {
  assert.match(css, /@media \(max-width: 767\.98px\) \{ \.q-main > \.q-ask-long h1 \{ font-size: 1\.5rem; \} \}/);
  assert.match(decl(css, ".q-vh"), /position: absolute;[^}]*clip-path: inset\(50%\)/, "the screen-reader-only rule");
  assert.match(decl(css, ".q-main > .q-deck-head.q-vh"), /margin: -1px; padding: 0;/, "and not the band's spacing");
});
