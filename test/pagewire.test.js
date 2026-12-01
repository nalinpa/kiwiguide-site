// Runs the quiz page's own code (account.js, pay.js, builder.js, tripview.js, quiz.js) in a stand-in browser and drives its
// buttons: the unlock wiring (which trip an unlock belongs to, what is remembered about a payment) is page code, so these
// tests count what goes over the wire: checkouts, saves, spends, and which Stripe sessions get mounted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const req = createRequire(import.meta.url);
const pub = (f) => readFileSync(new URL("../public/plan/" + f, import.meta.url), "utf8");
const data = JSON.parse(pub("builder-data.json"));
const pack = req("../public/plan/pack.js");
const { STEPS } = req("../public/plan/quiz.js");
// the placeholder key keeps the pay button off (tested in quiz.test.js); here a test key, so the form can open
const CODE = ["account.js", "pay.js", "builder.js", "tripview.js", "quiz.js"].map(pub).join("\n").replace('var STRIPE_KEY = "pk_test_REPLACE_BEFORE_PREVIEW";', 'var STRIPE_KEY = "pk_test_HARNESS";');
assert.ok(CODE.includes("pk_test_HARNESS"));

const res = (status, body) => ({ ok: status < 400, status, json: async () => body });
const tick = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const offer = (priceCents) => ({ productId: "p", priceCents, currency: "nzd" });

const ANSWERS = (start, end, days) => ({ start, end, band: "weekend", days, season: "unsure", month: null, pace: "some", drive: 240, who: "couple", age: "30-44", vibes: ["relax"], into: [], food: true, activities: [], heard: "google", pick: null });
const FREE = "two-days-in-christchurch", BUILT = "built-christchurch-2-loop"; // christchurch and back in 2 days
const HAND = "christchurch-to-queenstown-via-tekapo-and-mount-cook", BUILT4 = "built-christchurch-4-oneway"; // christchurch to queenstown in 4

function boot(answers, w0 = {}) {
  const w = { trips: [], premium: false, paidTrips: 0, calls: [], saves: [], spends: [], checkouts: 0, events: [], grantOn: null, ...w0 };
  const fetchFn = async (url, opts = {}) => {
    const m = opts.method || "GET";
    if (url === "/plan/builder-data.json") return res(200, data);
    if (url.includes("identitytoolkit")) return res(200, { idToken: "ID", email: "a@b.nz", localId: "u1" });
    if (url.includes("firestore")) return res(200, {});
    const path = url.replace("https://commerce.blacksands.app/v1/apps/southislandguide", "COMMERCE").replace("https://api.blacksands.app/v1/southislandguide/itineraries", "TRIPS");
    w.calls.push(m + " " + path);
    if (path === "TRIPS" && m === "GET") return res(200, { data: { itineraries: w.trips } });
    if (path === "TRIPS" || path.startsWith("TRIPS/")) { const b = JSON.parse(opts.body); w.saves.push({ m, path, title: b.title }); return res(200, { data: { id: "new" } }); }
    if (path === "COMMERCE/entitlements") return res(200, { ok: true, data: { entitlements: w.premium ? [{ productId: "p", purchaseId: "x", grantedAt: 1 }] : [], paidTrips: w.paidTrips } });
    if (path === "COMMERCE/offers") return res(200, { ok: true, data: { premium: w.premium ? null : offer(2500), trip: w.paidTrips ? null : offer(2000), paidTrips: w.paidTrips } });
    if (path === "COMMERCE/checkout") { w.checkouts++; return res(200, { ok: true, data: { clientSecret: "cs_" + w.checkouts, sessionId: "sess_" + w.checkouts } }); }
    if (path === "COMMERCE/trips/spend") { w.spends.push(JSON.parse(opts.body).spendId); return res(200, { ok: true, data: { spent: true, paidTrips: 0 } }); }
    throw new Error("unexpected " + m + " " + url);
  };

  const els = {};
  const listeners = (o) => (o.l = {});
  const mk = (id) => { const o = { id, innerHTML: "", textContent: "", value: "", className: "", style: {}, hidden: false, disabled: false, open: false, parentNode: { hidden: false, setAttribute() {} }, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getAttribute() { return null; }, focus() {}, remove() {}, appendChild() {}, insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; }, scrollTop: 0, scrollLeft: 0 };
    listeners(o);
    o.addEventListener = (t, f) => { (o.l[t] = o.l[t] || []).push(f); };
    o.fire = (t, e) => (o.l[t] || []).forEach((f) => f(e));
    o.showModal = () => { o.open = true; };
    o.close = () => { o.open = false; o.fire("close", { target: o }); };
    return o; };
  const root = mk("q"), bar = mk("bar"), back = mk("back"), body = mk("body"), dialogs = [];
  root.querySelector = () => ({ focus() {}, textContent: "", parentNode: {}, offsetLeft: 0, offsetWidth: 0, clientWidth: 0 }); // the page focuses and relabels buttons it just drew
  body.appendChild = (d) => { dialogs.push(d); };
  const screenHtml = () => root.innerHTML + dialogs.map((d) => d.innerHTML).join("");
  const document = {
    getElementById(id) {
      if (id === "q") return root; if (id === "bar") return bar; if (id === "back") return back;
      if (!screenHtml().includes('id="' + id + '"')) return null;
      return els[id] || (els[id] = Object.defineProperty(mk(id), "value", { get: () => (id === "q-email" ? "a@b.nz" : "pw"), set() {} }));
    },
    createElement(tag) { return tag === "dialog" ? mk("dialog") : mk(tag); },
    querySelector() { return null; }, addEventListener() {}, removeEventListener() {}, body,
    head: { appendChild(s) { w.scripts = (w.scripts || []).concat(s.src); if (/stripe/.test(s.src)) { win.Stripe = fakeStripe; setImmediate(() => s.onload()); } } },
  };
  const hashers = [];
  const location = { _h: "#" + STEPS.indexOf("account"), get hash() { return this._h; }, set hash(v) { this._h = v; Promise.resolve().then(() => hashers.forEach((f) => f())); }, replace(v) { this.hash = v; }, assign() {}, pathname: "/plan/", search: "", origin: "https://kiwiguide.app" };
  const store = { "kg-quiz": JSON.stringify(answers) };
  const sessionStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const forms = [];
  const fakeStripe = (key) => ({ createEmbeddedCheckoutPage: async (opts) => { const f = { key, secret: await opts.fetchClientSecret(), opts, mounted: false, destroyed: false, mount() { f.mounted = true; }, destroy() { f.destroyed = true; } }; forms.push(f); return f; } });
  const win = { addEventListener(t, f) { if (t === "hashchange") hashers.push(f); }, scrollTo() {}, track: (n, p) => w.events.push([n, p]), KiwiPack: pack };
  const fn = new Function("window", "document", "location", "history", "sessionStorage", "fetch", "crypto", "matchMedia", "setTimeout", "clearTimeout", "with (window) {\n" + CODE + "\n}");
  let uuid = 0;
  fn(win, document, location, { replaceState() {} }, sessionStorage, fetchFn, { randomUUID: () => "uuid-" + ++uuid, getRandomValues: (a) => a }, () => ({ matches: false, addEventListener() {} }), (f) => setImmediate(f), () => {});

  const btn = (attrs) => ({ getAttribute: (n) => (n in attrs ? attrs[n] : null), focus() {}, classList: { toggle() {} } });
  const page = {
    w, root, forms, dialogs, location,
    get ud() { return dialogs[0]; },
    html: () => root.innerHTML,
    udHtml: () => (dialogs[0] ? dialogs[0].innerHTML.replace(/&#39;/g, "'") : ""),
    // a click on a [data-act] button of the quiz (inTv: inside the trip view)
    async click(act, val, inTv) {
      const b = btn({ "data-act": act, "data-val": val === undefined ? null : val });
      root.fire("click", { target: { closest: (s) => (s === "[data-act]" ? b : s === "#tv" ? (inTv ? {} : null) : null) } });
      await tick();
    },
    // a click on a button of the unlock dialog
    async dlg(action) {
      const b = btn({ "data-u": action });
      dialogs[0].fire("click", { target: { closest: (s) => (s === "[data-u]" ? b : null) } });
      await tick();
    },
    async escape() { const e = { prevented: false, preventDefault() { e.prevented = true; } }; dialogs[0].fire("cancel", e); if (!e.prevented) dialogs[0].close(); await tick(); return e; },
    async go(step) { location.hash = "#" + STEPS.indexOf(step); await tick(); },
    async signIn() {
      await tick();
      await page.click("mode", "signin");
      root.fire("submit", { preventDefault() {} });
      await tick(20);
    },
    // the quiz answered from the start screen to the account step (after Start again)
    async answerQuiz(start, end) {
      for (let i = 0; i < 60; i++) {
        const name = STEPS[parseInt(location._h.slice(1), 10)];
        if (name === "start") await page.click("start", start);
        else if (name === "band") await page.click("band", "weekend");
        else if (name === "days") await page.click("days");
        else if (name === "finish") await page.click("finish", end);
        else if (name === "break1" || name === "break2") await page.click("next");
        else if (name === "season") await page.click("season", "unsure");
        else if (name === "pace") await page.click("pace", "some");
        else if (name === "drive") await page.click("drive", "240");
        else if (name === "who") await page.click("who", "couple");
        else if (name === "age") await page.click("age", "30-44");
        else if (name === "vibe") await page.click("picked", "vibes");
        else if (name === "into") await page.click("no");
        else if (name === "food") await page.click("food", "yes");
        else if (name === "heard") await page.click("heard", "skip");
        else return;
      }
    },
    async pick(key) { await page.go("choice"); await page.click("pick", key); },
    // the payment form reports completion, as Stripe does
    async complete(i) { forms[i === undefined ? forms.length - 1 : i].opts.onComplete(); await tick(40); },
  };
  return page;
}

// ---- W13: an unlock belongs to one trip ----
test("W13: Replace on a free trip never runs the unlock left open on another trip: no price, no credit, no spend", async () => {
  for (const paidTrips of [0, 1]) {
    const p = boot(ANSWERS("christchurch", "christchurch", 2), { trips: [{ id: "old", title: "Old", startDate: "2027-01-01", endDate: "2027-01-02", updatedAt: 5 }], paidTrips });
    await p.signIn();
    await p.pick(BUILT);
    await p.click("unlock"); // "Your account already has a trip" opens, and the visitor leaves with Back (no Keep)
    assert.match(p.html(), /Your account already has a trip/);
    await p.pick(FREE);
    await p.click("save"); // the free trip: the same question
    assert.match(p.html(), /Your account already has a trip/);
    await p.click("replace");
    assert.deepEqual(p.w.saves.map((s) => [s.m, s.path, s.title]), [["PUT", "TRIPS/old", "Two Days in Christchurch"]], "the free trip is saved by the free path");
    assert.deepEqual([p.w.checkouts, p.w.spends.length], [0, 0], "nothing bought, nothing spent");
    assert.ok(!p.ud || !/Unlock for|paid for a trip|Payment received/.test(p.udHtml()), "no price or credit dialog over a free trip");
  }
});

test("W13: a finish for one trip while another is on screen saves nothing and spends nothing", async () => {
  const p = boot(ANSWERS("christchurch", "christchurch", 2), { paidTrips: 1 });
  await p.signIn();
  await p.pick(BUILT);
  await p.click("unlock");
  assert.match(p.udHtml(), /You've paid for a trip that isn't saved yet/);
  await p.pick(FREE); // the dialog is still up (Back moved the page behind it)
  await p.dlg("go");
  assert.deepEqual(p.w.saves, [], "nothing saved");
  assert.deepEqual(p.w.spends, [], "the paid trip is not spent");
  assert.match(p.udHtml(), /paid trip is waiting/);
});

test("W13: the unlock saves its own trip, not whichever is on screen", async () => {
  const p = boot(ANSWERS("christchurch", "christchurch", 2), { paidTrips: 1 });
  await p.signIn();
  await p.pick(BUILT);
  await p.click("unlock");
  await p.dlg("go");
  assert.deepEqual(p.w.saves.map((s) => s.title), ["South Island in 2 Days"]);
  assert.equal(p.w.spends.length, 1);
});

// ---- W14: a payment that may have gone through is never forgotten ----
test("W14: paid, the grant not seen, Close, another trip, Unlock: no second checkout; the page waits; then the grant unlocks it with no price", async () => {
  const p = boot(ANSWERS("christchurch", "queenstown", 4));
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for/);
  await p.dlg("pay");
  assert.equal(p.w.checkouts, 1);
  await p.complete(); // the form says paid; the webhook hasn't landed
  assert.match(p.udHtml(), /will show on your account shortly/);
  await p.dlg("close");
  await p.pick(HAND); // another trip
  await p.click("unlock");
  if (/data-u="pay"/.test(p.udHtml())) await p.dlg("pay"); // a price offered would be a second charge
  assert.equal(p.w.checkouts, 1, "no second checkout");
  assert.match(p.udHtml(), /will show on your account shortly/, "the page says the payment went through");
  assert.ok(!/Unlock for/.test(p.udHtml()), "no price");
  p.w.paidTrips = 1; // the webhook lands
  await p.dlg("recheck");
  assert.equal(p.w.checkouts, 1);
  // the grant is seen, so the payment is no longer pending: the hand-checked trip is a different product (premium), priced as such
  assert.match(p.udHtml(), /Every place in the guide and every trip feature, this trip included\./);
  await p.dlg("later");
  // and the built trip the payment was for unlocks with no price
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.equal(p.w.checkouts, 1);
  assert.match(p.udHtml(), /You've paid for a trip that isn't saved yet/, "no price: the paid trip is used");
  assert.ok(!/Unlock for/.test(p.udHtml()));
});

test("W14: form mounted, Not now (or Escape), Unlock again: the same session is mounted, never a new one", async () => {
  for (const how of ["later", "escape"]) {
    const p = boot(ANSWERS("christchurch", "queenstown", 4));
    await p.signIn();
    await p.pick(BUILT4);
    await p.click("unlock");
    await p.dlg("pay");
    assert.equal(p.forms.length, 1);
    if (how === "later") await p.dlg("later"); else await p.escape();
    assert.ok(p.forms[0].destroyed, "the form is closed");
    await p.click("unlock");
    assert.equal(p.w.checkouts, 1, how + ": no second checkout");
    assert.match(p.udHtml(), /Unlock for/, "the pending offer's price, to pay in the same session");
    await p.dlg("repay");
    assert.equal(p.w.checkouts, 1);
    assert.equal(p.forms.length, 2);
    assert.equal(p.forms[1].secret, "cs_1", "the same client secret");
    assert.deepEqual(p.w.saves, [], "nothing saved by closing a form");
  }
});

test("W14: a payment finished in a remounted form is waited for, then the trip unlocks with no second checkout", async () => {
  const p = boot(ANSWERS("christchurch", "queenstown", 4));
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay");
  await p.dlg("later");
  await p.click("unlock");
  await p.dlg("repay");
  assert.equal(p.forms.length, 2, "the same session mounted again");
  p.w.paidTrips = 1;
  await p.complete();
  assert.equal(p.w.checkouts, 1);
  assert.match(p.udHtml(), /You've paid for a trip that isn't saved yet/);
  await p.dlg("go");
  assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts], [1, 1, 1]);
});

test("W14: Start again after paying, in the same tab: no second checkout", async () => {
  const p = boot(ANSWERS("christchurch", "queenstown", 4));
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay");
  await p.complete(); // paid, grant not seen
  await p.dlg("close");
  await p.click("again");
  assert.equal(p.w.checkouts, 1);
  // the visitor answers the quiz again and signs in; the page still remembers the payment, so Unlock opens no checkout
  await p.answerQuiz("christchurch", "queenstown");
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  if (/data-u="pay"/.test(p.udHtml())) await p.dlg("pay");
  assert.equal(p.w.checkouts, 1, "no second checkout");
  const q = p;
  assert.match(q.udHtml(), /will show on your account shortly/);
});
