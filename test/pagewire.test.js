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
const { STEPS, monthsOf, startDateFor, includedFor } = req("../public/plan/quiz.js");
// the placeholder key keeps the pay button off (tested in quiz.test.js); here a test key, so the form can open
const CODE = ["account.js", "pay.js", "builder.js", "tripview.js", "quiz.js"].map(pub).join("\n").replace('var STRIPE_KEY = "pk_test_REPLACE_BEFORE_PREVIEW";', 'var STRIPE_KEY = "pk_test_HARNESS";');
assert.ok(CODE.includes("pk_test_HARNESS"));

const res = (status, body) => ({ ok: status < 400, status, json: async () => body });
const tick = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const offer = (productId, priceCents) => ({ productId, priceCents, currency: "nzd" });

const ANSWERS = (start, end, days) => ({ start, end, band: "weekend", days, season: "unsure", month: null, pace: "some", drive: 240, who: "couple", age: "30-44", vibes: ["relax"], into: [], food: true, activities: [], heard: "google", pick: null });
const FREE = "two-days-in-christchurch", BUILT = "built-christchurch-2-loop"; // christchurch and back in 2 days
const HAND = "christchurch-to-queenstown-via-tekapo-and-mount-cook", BUILT4 = "built-christchurch-4-oneway"; // christchurch to queenstown in 4

function boot(answers, w0 = {}) {
  const w = { trips: [], premium: false, paidTrips: 0, calls: [], saves: [], spends: [], checkouts: 0, checkoutOffers: [], events: [], accts: {}, held: [], login: { idToken: "ID", localId: "u1" }, ...w0 };
  const acctOf = (opts) => { const tok = String((opts.headers || {}).Authorization || "").replace("Bearer ", ""); return tok === "ID" ? w : (w.accts[tok] = w.accts[tok] || { premium: false, paidTrips: 0 }); };
  const fetchFn = async (url, opts = {}) => {
    const m = opts.method || "GET";
    if (url === "/plan/builder-data.json") return res(200, data);
    if (url.includes("identitytoolkit")) return res(200, { idToken: w.login.idToken, email: "a@b.nz", localId: w.login.localId });
    if (url.includes("firestore")) return res(200, {});
    const path = url.replace("https://commerce.blacksands.app/v1/apps/southislandguide", "COMMERCE").replace("https://api.blacksands.app/v1/southislandguide/itineraries", "TRIPS");
    w.calls.push(m + " " + path);
    const tok = String((opts.headers || {}).Authorization || "").replace("Bearer ", "");
    // a call the test answers when it likes: release() answers the last one and holds no more; held has each one, oldest first
    if (w.hold === path) await new Promise((r) => { w.release = () => { w.hold = null; r(); }; w.held.push({ tok, go: r }); });
    if ((w.expired || []).includes(tok) && /^(COMMERCE|TRIPS)/.test(path)) return res(401, { ok: false, error: "unauthorized" });
    if (path === "TRIPS" && m === "GET") return res(200, { data: { itineraries: w.trips } });
    if (path === "TRIPS" || path.startsWith("TRIPS/")) {
      const b = JSON.parse(opts.body);
      w.saves.push({ m, path, tok, title: b.title, start: b.startDate, n: b.days.reduce((t, d) => t + d.items.length, 0), ok: !w.saveFails && !(w.overlapMonth && b.startDate.startsWith(w.overlapMonth)) });
      if (w.overlapMonth && b.startDate.startsWith(w.overlapMonth)) return res(409, { error: "date_overlap" });
      return w.saveFails ? res(500, {}) : res(200, { data: { id: "new" } });
    }
    const A = acctOf(opts);
    if (path === "COMMERCE/entitlements?fresh=1") return res(200, { ok: true, data: { entitlements: A.premium ? [{ productId: "prod_premium", purchaseId: "x", grantedAt: 1 }] : [], paidTrips: A.paidTrips } });
    if (path === "COMMERCE/offers" && w.offersFail) return res(500, {});
    if (path === "COMMERCE/checkout" && w.checkoutFails) return res(w.checkoutFails, { ok: false, error: "x" });
    if (path === "COMMERCE/offers") return res(200, { ok: true, data: { premium: A.premium ? null : offer("prod_premium", 2500), trip: A.paidTrips ? null : offer(A.premium ? "prod_trip_alone" : "prod_bundle", A.premium ? 1500 : 2000), paidTrips: A.paidTrips } });
    if (path === "COMMERCE/checkout") { w.checkouts++; w.checkoutOffers.push(JSON.parse(opts.body).offer); return res(200, { ok: true, data: { clientSecret: "cs_" + w.checkouts, sessionId: "sess_" + w.checkouts } }); }
    if (path === "COMMERCE/trips/spend") { w.spends.push(JSON.parse(opts.body).spendId); return res(200, { ok: true, data: { spent: true, paidTrips: 0 } }); }
    throw new Error("unexpected " + m + " " + url);
  };

  const els = {};
  const listeners = (o) => (o.l = {});
  const mk = (id) => { const o = { id, innerHTML: "", textContent: "", value: "", className: "", style: {}, hidden: false, disabled: false, open: false, parentNode: { hidden: false, setAttribute() {} }, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getAttribute() { return null; }, focus() {}, remove() {}, appendChild() {}, insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; }, scrollTop: 0, scrollLeft: 0 };
    listeners(o);
    o.addEventListener = (t, f) => { (o.l[t] = o.l[t] || []).push(f); };
    o.fire = (t, e) => (o.l[t] || []).forEach((f) => f(e));
    // as in browsers: showing an open dialog throws (the unlock dialog: the quiz draws its own anew each time), closing a
    // closed one does nothing, and the close event comes later
    o.showModal = () => { if (o.open && id === "dialog") throw new Error("InvalidStateError"); o.open = true; };
    o.close = () => { if (!o.open) return; o.open = false; setImmediate(() => o.fire("close", { target: o })); };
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
  // The tab's history, as Chrome runs it: a new address drops what was ahead; go() lands later; popstate, then hashchange if
  // the address changed. w.left: a move left the page. w.moves: "slow" lands when the test says (land), "dead" never does.
  const hashers = [], poppers = [], slow = [], timers = new Set();
  const hist = w.hist || { list: [{ hash: "#" + STEPS.indexOf("heard"), state: null }, { hash: "#" + STEPS.indexOf("account"), state: null }], i: 1 };
  const told = (was) => { poppers.forEach((f) => f({ state: hist.list[hist.i].state })); if (hist.list[hist.i].hash !== was) hashers.forEach((f) => f()); };
  const push = (e) => { hist.list.splice(hist.i + 1, Infinity, e); hist.i++; };
  const travel = (n) => { const to = hist.i + n, was = hist.list[hist.i].hash; if (to < 0) { w.left = true; return; } if (to >= hist.list.length) return; hist.i = to; told(was); };
  const history = {
    get state() { return hist.list[hist.i].state; },
    pushState(s) { push({ hash: hist.list[hist.i].hash, state: s }); },
    replaceState(s) { hist.list[hist.i] = { hash: hist.list[hist.i].hash, state: s }; },
    go(n) { w.went = (w.went || 0) + 1; if (w.moves === "slow") slow.push(() => travel(n)); else if (w.moves !== "dead") setImmediate(() => travel(n)); },
  };
  const location = {
    get hash() { return hist.list[hist.i].hash; },
    set hash(v) { const was = this.hash; if (v === was) return; push({ hash: v, state: null }); Promise.resolve().then(() => told(was)); },
    replace(v) { const was = this.hash; hist.list[hist.i] = { hash: v, state: null }; Promise.resolve().then(() => told(was)); },
    assign() {}, pathname: "/plan/", search: "", origin: "https://kiwiguide.app",
  };
  const store = { "kg-quiz": JSON.stringify(answers) };
  const sessionStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const forms = [];
  const fakeStripe = (key) => ({ createEmbeddedCheckoutPage: async (opts) => { if (w.holdForm) await new Promise((r) => { w.releaseForm = r; }); if (w.stripeFails) throw new Error("no form"); const f = { key, secret: await opts.fetchClientSecret(), opts, mounted: false, destroyed: false, mount() { f.mounted = true; }, destroy() { f.destroyed = true; } }; forms.push(f); return f; } });
  const win = { addEventListener(t, f) { if (t === "hashchange") hashers.push(f); if (t === "popstate") poppers.push(f); }, scrollTo() {}, track: (n, p) => w.events.push([n, p]), KiwiPack: pack };
  const fn = new Function("window", "document", "location", "history", "sessionStorage", "fetch", "crypto", "matchMedia", "setTimeout", "clearTimeout", "with (window) {\n" + CODE + "\n}");
  let uuid = 0;
  // a 1 second timer is the page giving up on a move that never landed: it runs when the test says (timeUp); the rest run at once
  const setTimer = (f, ms) => { if (ms !== 1000) return setImmediate(f); const x = { f }; timers.add(x); return x; };
  fn(win, document, location, history, sessionStorage, fetchFn, { randomUUID: () => "uuid-" + ++uuid, getRandomValues: (a) => a }, () => ({ matches: false, addEventListener() {} }), setTimer, (x) => { if (!timers.delete(x)) clearImmediate(x); });

  const btn = (attrs) => ({ getAttribute: (n) => (n in attrs ? attrs[n] : null), focus() {}, classList: { toggle() {} } });
  const page = {
    w, root, forms, dialogs, location, hist, back,
    get ud() { return dialogs[0]; },
    html: () => root.innerHTML,
    text: (id) => (document.getElementById(id) || {}).textContent || "",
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
    // an Escape the page can't stop (Chrome's second in a row: a cancel event that can't be prevented, then the close)
    async hardEscape() { dialogs[0].fire("cancel", { preventDefault() {} }); dialogs[0].close(); await tick(); },
    // the browser's own Back (-1), Forward (1), or a jump down its list
    async move(n) { travel(n); await tick(); },
    async land() { while (slow.length) { slow.shift()(); await tick(); } },
    async timeUp() { for (const x of [...timers]) { timers.delete(x); x.f(); } await tick(); },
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
        const name = STEPS[parseInt(location.hash.slice(1), 10)];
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

const purchases = (p) => p.w.events.filter((e) => e[0] === "purchase").length;
const CHRIST_QT = () => ANSWERS("christchurch", "queenstown", 4);
// the visitor answers "food" differently: the same kind of trip with another route shows (a new trip, the same key)
async function changeFood(p) { await p.go("food"); await p.click("food", "no"); await p.click("heard", "skip"); }

// ---- W14 (as W15 reshapes it): a payment that may have gone through is never forgotten ----
test("W14: a completed payment whose grant hasn't shown: a different product's unlock makes no checkout and mounts nothing; when the grant lands the account is read again and it goes on from there", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for/);
  await p.dlg("pay");
  assert.equal(p.w.checkouts, 1);
  await p.complete(); // the form says paid; the webhook hasn't landed
  assert.match(p.udHtml(), /will show on your account shortly/);
  await p.dlg("close");
  await p.pick(HAND); // a hand-checked trip needs premium: a different product
  await p.click("unlock");
  assert.match(p.udHtml(), /will show on your account shortly/, "the page says the payment went through");
  assert.ok(!/data-u="pay"/.test(p.udHtml()), "no price, no pay button");
  assert.deepEqual([p.w.checkouts, p.forms.length], [1, 1], "no second checkout, nothing mounted");
  p.w.paidTrips = 1; // the webhook lands
  await p.dlg("retry");
  assert.match(p.udHtml(), /Every place in the guide and every trip feature, this trip included\./, "read again: this trip needs premium, priced as such");
  assert.deepEqual([p.w.checkouts, p.forms.length], [1, 1]);
  await p.dlg("later");
  await p.pick(BUILT4); // and the built trip the payment was for unlocks with no price
  await p.click("unlock");
  assert.match(p.udHtml(), /You've paid for a trip that isn't saved yet/);
  assert.ok(!/Unlock for/.test(p.udHtml()));
  await p.dlg("go");
  assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts, purchases(p)], [1, 1, 1, 1]);
});

test("W14: form mounted, Not now (or Escape), Unlock again for the same product: the same session is mounted, never a new one", async () => {
  for (const how of ["later", "escape"]) {
    const p = boot(CHRIST_QT());
    await p.signIn();
    await p.pick(BUILT4);
    await p.click("unlock");
    await p.dlg("pay");
    assert.equal(p.forms.length, 1);
    if (how === "later") await p.dlg("later"); else await p.escape();
    assert.ok(p.forms[0].destroyed, "the form is closed");
    await p.click("unlock");
    assert.match(p.udHtml(), /Unlock for/, "the price again, for this trip");
    await p.dlg("pay");
    assert.equal(p.w.checkouts, 1, how + ": no second checkout");
    assert.equal(p.forms.length, 2);
    assert.equal(p.forms[1].secret, "cs_1", "the same client secret");
    assert.deepEqual(p.w.saves, [], "nothing saved by closing a form");
  }
});

test("W14: a payment finished in a remounted form unlocks the trip with no second checkout, and purchase is counted once", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay");
  await p.dlg("later");
  await p.click("unlock");
  await p.dlg("pay");
  assert.equal(p.forms.length, 2, "the same session mounted again");
  p.w.paidTrips = 1;
  await p.complete();
  assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts, purchases(p)], [1, 1, 1, 1]);
  assert.equal(p.w.events.find((e) => e[0] === "purchase")[1].transaction_id, "sess_1");
});

test("W14: Start again after paying, in the same tab: no second checkout; the page waits, then the grant unlocks it with no price", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay");
  await p.complete(); // paid, grant not seen
  await p.dlg("close");
  await p.click("again");
  await p.answerQuiz("christchurch", "queenstown");
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.ok(!/data-u="pay"/.test(p.udHtml()));
  assert.match(p.udHtml(), /will show on your account shortly/);
  assert.deepEqual([p.w.checkouts, p.forms.length], [1, 1], "no second checkout");
  p.w.paidTrips = 1;
  await p.dlg("retry");
  assert.match(p.udHtml(), /You've paid for a trip that isn't saved yet/);
  assert.ok(!/Unlock for/.test(p.udHtml()));
});

// ---- W15: a remembered payment only acts on an unlock that needs the same product ----
test("W15: premium account, a built trip's form opened and closed: an owned hand-checked trip shows whole and saves with no checkout, no mount, no spend", async () => {
  const p = boot(CHRIST_QT(), { premium: true });
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay"); // the trip alone, opened
  await p.dlg("later");
  assert.deepEqual([p.w.checkouts, p.forms.length], [1, 1]);
  await p.pick(HAND);
  await tick(20);
  assert.ok(p.html().includes('data-act="unlock">Save and open in the app'), "the whole trip and the save words");
  assert.ok(!p.html().includes("Unlock This Trip</button>"));
  await p.click("unlock");
  assert.equal(p.w.saves.length, 1, "saved");
  assert.deepEqual([p.w.checkouts, p.forms.length, p.w.spends.length], [1, 1, 0], "no checkout, no mount, no spend");
});

test("W15: a paid trip left, a hand-checked trip's premium form opened and closed: a built trip unlocks with the credit, no price, no mount", async () => {
  const p = boot(CHRIST_QT(), { paidTrips: 1 });
  await p.signIn();
  await p.pick(HAND);
  await p.click("unlock");
  await p.dlg("pay"); // premium, opened
  await p.dlg("later");
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.match(p.udHtml(), /You've paid for a trip that isn't saved yet/);
  assert.ok(!/Unlock for/.test(p.udHtml()), "no price");
  await p.dlg("go");
  assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts, p.forms.length], [1, 1, 1, 1]);
});

test("W15: a hand-checked trip's premium form opened and closed, then a built trip: its own checkout (offer trip), its own words and price; the premium session is never mounted again", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  await p.pick(HAND);
  await p.click("unlock");
  await p.dlg("pay");
  await p.dlg("later");
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.match(p.udHtml(), /Premium is included: every place in the guide, and every trip feature\./, "the bundle's words, not premium's");
  assert.match(p.udHtml(), /\$20\.00/);
  await p.dlg("pay");
  assert.deepEqual(p.w.checkoutOffers, ["premium", "trip"]);
  assert.deepEqual(p.forms.map((f) => f.secret), ["cs_1", "cs_2"], "the premium session was mounted once, the new one is the trip's");
});

test("W15: the same product on another built trip, the account has a trip: Replace or Keep comes before the remembered session is mounted; Keep mounts nothing", async () => {
  const old = [{ id: "old", title: "Old", startDate: "2027-01-01", endDate: "2027-01-02", updatedAt: 5 }];
  for (const choice of ["keep", "replace"]) {
    const p = boot(CHRIST_QT(), { trips: old });
    await p.signIn();
    await p.pick(BUILT4);
    await p.click("unlock");
    await p.click("replace"); // settled for the first unlock
    await p.dlg("pay");
    await p.dlg("later");
    assert.equal(p.forms.length, 1);
    await changeFood(p); // another built trip of the same product
    await p.pick(BUILT4);
    await p.click("unlock");
    assert.match(p.html(), /Your account already has a trip/, "asked first");
    assert.deepEqual([p.forms.length, p.w.checkouts], [1, 1], "nothing mounted yet");
    await p.click(choice);
    if (choice === "keep") {
      assert.deepEqual([p.forms.length, p.w.checkouts, p.w.saves.length], [1, 1, 0], "Keep mounts nothing, saves nothing");
    } else {
      await p.dlg("pay");
      assert.deepEqual([p.forms.length, p.w.checkouts], [2, 1]);
      assert.equal(p.forms[1].secret, "cs_1");
    }
  }
});

test("W15: two accounts in one tab: the second's payment and grant leave the first's completed record, and the first signed in again gets no second checkout", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay");
  await p.complete(); // account A: paid, grant not seen
  await p.dlg("close");
  await p.click("again");
  p.w.login = { idToken: "ID2", localId: "u2" }; // account B
  await p.answerQuiz("christchurch", "queenstown");
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for/, "B has nothing remembered");
  await p.dlg("pay");
  assert.equal(p.w.checkouts, 2);
  p.w.accts.ID2 = { premium: false, paidTrips: 1 };
  await p.complete();
  assert.deepEqual([p.w.saves.length, p.w.spends.length], [1, 1], "B saved");
  await p.click("again");
  p.w.login = { idToken: "ID", localId: "u1" }; // A again
  await p.answerQuiz("christchurch", "queenstown");
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.match(p.udHtml(), /will show on your account shortly/, "A's payment is still remembered");
  assert.ok(!/data-u="pay"/.test(p.udHtml()));
  assert.deepEqual([p.w.checkouts, p.forms.length, purchases(p)], [2, 2, 2], "no third checkout; two payments, two purchases");
});

test("W15: a remembered session that won't open never says nothing was charged", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay");
  await p.dlg("later");
  await p.click("unlock");
  p.w.stripeFails = true; // the form can't open
  await p.dlg("pay");
  assert.ok(!/Nothing was charged/.test(p.udHtml() + p.text("u-err")));
  assert.match(p.text("u-err"), /payment already made will show on your account shortly/);
});

// ---- W16: the same trip means the trip as shown ----
test("W16: an unlock left open, the visitor changes an answer, the same key shows a different trip: Unlock saves the trip on screen", async () => {
  const p = boot(CHRIST_QT(), { paidTrips: 1, saveFails: true });
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("go"); // the save fails after the paid trip was found
  assert.equal(p.w.saves.length, 1);
  await p.dlg("close");
  p.w.saveFails = false;
  await changeFood(p);
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("go");
  assert.equal(p.w.saves.length, 2);
  assert.ok(p.w.saves[1].ok && p.w.saves[1].n < p.w.saves[0].n, "the new trip's stops (" + p.w.saves[1].n + "), not the old one's (" + p.w.saves[0].n + ")");
  assert.equal(p.w.spends.length, 1);
  assert.equal(p.w.checkouts, 0);
});

test("W16: paid, the save fails with the overlap answer, the visitor picks another month, Unlock: saved against the paid trip, no checkout, one spend", async () => {
  const months = monthsOf("summer", new Date());
  const first = startDateFor({ season: "summer", month: months[0] }, new Date());
  const p = boot({ ...CHRIST_QT(), season: "summer", month: months[0] }, { paidTrips: 1, overlapMonth: first.slice(0, 7) });
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("go");
  assert.match(p.udHtml(), /overlap/);
  await p.dlg("close");
  await p.go("month");
  await p.click("month", months[1].month + "-" + months[1].year);
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.equal(p.w.saves.length, 2);
  assert.ok(p.w.saves[1].ok && !p.w.saves[1].start.startsWith(first.slice(0, 7)), "the new month: " + p.w.saves[1].start);
  assert.deepEqual([p.w.spends.length, p.w.checkouts], [1, 0]);
});

// ---- W17: an unlock belongs to the account that made it ----
test("W17: account A's cleared unlock does not survive A's session: B opens the same trip and gets B's own offer, nothing saved to B, nothing spent for A", async () => {
  const p = boot(ANSWERS("christchurch", "christchurch", 2), { paidTrips: 1, saveFails: true });
  await p.signIn(); // A, who has a paid trip
  await p.pick(BUILT);
  await p.click("unlock");
  await p.dlg("go"); // cleared by A's credit; the save fails
  assert.equal(p.w.saves.length, 1);
  await p.dlg("close"); // the unlock is kept for a retry
  p.w.saveFails = false;
  p.w.expired = ["ID"];
  await p.pick(FREE);
  await p.click("save"); // A's token has expired: 401, the session ends
  assert.match(p.html(), /sign in again/i);
  assert.ok(!p.ud.open, "no dialog left over from A");
  p.w.login = { idToken: "ID2", localId: "u2" }; // B, with nothing paid
  await p.signIn();
  await p.pick(BUILT);
  await p.click("unlock");
  assert.deepEqual(p.w.saves.filter((s) => s.tok === "ID2"), [], "nothing saved to B's account without B's own clearance");
  assert.match(p.udHtml(), /Unlock for/, "B's own price");
  assert.deepEqual([p.w.spends.length, p.w.checkouts], [0, 0]);
});

test("W17: A signs back in after B and still gets no second checkout for the payment A completed", async () => {
  const p = boot(ANSWERS("christchurch", "christchurch", 2));
  await p.signIn();
  await p.pick(BUILT);
  await p.click("unlock");
  await p.dlg("pay");
  await p.complete(); // A paid, grant not seen
  await p.dlg("close");
  p.w.expired = ["ID"];
  await p.pick(FREE);
  await p.click("save"); // A's session ends
  p.w.login = { idToken: "ID2", localId: "u2" };
  await p.signIn();
  await p.pick(BUILT);
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for/, "B has nothing remembered, and A's unlock is not B's");
  await p.dlg("later");
  p.w.expired = ["ID", "ID2"];
  await p.pick(FREE);
  await p.click("save"); // B's session ends
  p.w.expired = [];
  p.w.login = { idToken: "ID", localId: "u1" };
  await p.signIn();
  await p.pick(BUILT);
  await p.click("unlock");
  assert.match(p.udHtml(), /will show on your account shortly/, "A's payment is still remembered");
  assert.deepEqual([p.w.checkouts, p.forms.length], [1, 1], "no second checkout for A");
});

// ---- W18 ----
test("W18: a form left behind its unlock completes: its own record becomes completed, and no second checkout follows for that account", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay");
  await p.click("again"); // the unlock is dropped, Stripe's frame is still there
  p.forms[0].opts.onComplete(); // and the payment goes through in it
  await tick(20);
  assert.equal(purchases(p), 1);
  await p.answerQuiz("christchurch", "queenstown");
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.match(p.udHtml(), /will show on your account shortly/, "completed, not offered again");
  assert.ok(!/data-u="pay"/.test(p.udHtml()));
  assert.deepEqual([p.w.checkouts, p.forms.length], [1, 1]);
});

test("W18: a stale form's completion never marks the current unlock", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  await p.pick(HAND);
  await p.click("unlock");
  await p.dlg("pay"); // premium, cs_1
  await p.click("again");
  await p.answerQuiz("christchurch", "queenstown");
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay"); // the trip's own product, cs_2, the current unlock
  assert.deepEqual(p.forms.map((f) => f.secret), ["cs_1", "cs_2"]);
  p.forms[0].opts.onComplete(); // the old frame completes
  await tick(20);
  assert.deepEqual([p.w.saves.length, p.w.spends.length], [0, 0]);
  assert.ok(/u-checkout/.test(p.udHtml()), "the current unlock is still at its form");
  p.w.paidTrips = 1;
  await p.complete(1); // its own payment
  assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts], [1, 1, 2]);
});

test("W18: another product's price shown over an opened record, then Not now: the record stays, and the first product's unlock reuses its session", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  await p.pick(HAND);
  await p.click("unlock");
  await p.dlg("pay"); // premium, cs_1, opened
  await p.dlg("later");
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.match(p.udHtml(), /\$20\.00/, "the bundle's price is shown");
  await p.dlg("later");
  await p.pick(HAND);
  await p.click("unlock");
  await p.dlg("pay");
  assert.equal(p.w.checkouts, 1, "no second checkout for premium");
  assert.equal(p.forms[1].secret, "cs_1");
});

test("W18: a payment dialog closed without a cancel event is Not now: the next Unlock works and makes no second checkout for the same product", async () => {
  for (const at of ["price", "form"]) {
    const p = boot(CHRIST_QT());
    await p.signIn();
    await p.pick(BUILT4);
    await p.click("unlock");
    if (at === "form") await p.dlg("pay");
    p.ud.close(); // Chrome can do this on Escape
    await tick();
    if (at === "form") assert.ok(p.forms[0].destroyed, "the form is destroyed");
    await p.click("unlock");
    assert.ok(p.ud.open, at + ": the dialog is back");
    assert.match(p.udHtml(), /Unlock for/, at + ": the Unlock button works again");
    await p.dlg("pay");
    assert.equal(p.w.checkouts, 1, at + ": no second checkout");
    assert.equal(p.forms[p.forms.length - 1].secret, "cs_1");
  }
});

// ---- The paywall is a page of its own ----
// The dialog's top-level elements, each as its own html
function tops(html) {
  const out = [];
  let depth = 0, from = 0;
  for (const m of html.matchAll(/<(\/?)[a-z0-9]+\b[^>]*?(\/?)>/g)) {
    if (m[2]) continue;
    if (!m[1]) { if (!depth++) from = m.index; } else if (!--depth) out.push(html.slice(from, m.index + m[0].length));
  }
  return out;
}
const pageClass = (p) => p.ud.className.split(" ").includes("q-page");
const isPage = (p) => !!p.ud && p.ud.open && pageClass(p);
const isPopup = (p) => !!p.ud && p.ud.open && !pageClass(p);
const items = (h) => [...h.matchAll(/<b>([^<]*)<\/b> ([^<]*)<\/span><\/li>/g)].map((m) => ({ name: m[1], line: m[2] }));
const LIST = /What's included|q-inc|One payment|q-pay-bar|data-u="pay"|\$\d/;
// the tab's history as step names; * is the page's own entry
const steps = (p) => p.hist.list.map((e) => STEPS[+e.hash.slice(1)] + (e.state && e.state.page ? "*" : ""));
const step = (p) => STEPS[+p.location.hash.slice(1)];
const TRIP = ["heard", "account", "choice", "reveal"];
async function atTrip(w0, key = BUILT4) {
  const p = boot(CHRIST_QT(), w0);
  await p.signIn();
  await p.pick(key);
  assert.deepEqual([steps(p), p.hist.i], [TRIP, 3]);
  p.root.innerHTML += "<!--drawn once-->"; // gone if the quiz is drawn again
  return p;
}
const sameTrip = (p, what) => {
  assert.equal(step(p), "reveal", what + ": still the trip");
  assert.ok(p.html().endsWith("<!--drawn once-->"), what + ": the quiz wasn't drawn again");
  assert.ok(!p.w.left, what + ": the quiz wasn't left");
};
const onPageEntry = (p) => [p.hist.i, !!(p.hist.list[p.hist.i].state || {}).page];
const WAYS = {
  "Back to your trip": (p) => p.dlg("back"),
  Escape: (p) => p.escape(),
  "an Escape the page can't stop": (p) => p.hardEscape(),
  "the browser's Back": (p) => p.move(-1),
};
const ALL = { "Not now": (p) => p.dlg("later"), ...WAYS };

test("B-1, B-2: selling is a page: Back to your trip on top, then the title, line and whole list, then the bar; each offer has its own items; the price is on the button only", async () => {
  for (const [what, w0, key, sold, line] of [
    ["a built trip without Premium", {}, BUILT4, { offer: "trip", bundle: true }, "Your trip, saved to Trips and yours to change. Premium is included: every place in the guide, and every trip feature."],
    ["a built trip with Premium", { premium: true }, BUILT4, { offer: "trip", bundle: false }, "Your trip, saved to Trips and yours to change."],
    ["a hand-checked trip", {}, HAND, { offer: "premium" }, "Every place in the guide and every trip feature, this trip included."],
  ]) {
    const p = await atTrip(w0, key);
    await p.click("unlock");
    assert.ok(isPage(p), what + ": a page");
    const [top, body, bar, ...rest] = tops(p.udHtml());
    assert.deepEqual(rest, [], what + ": the bar is the last thing on the page, in nothing else");
    assert.match(top, /^<div class="q-top"><button type="button" class="q-up" data-u="back">.*Back to your trip<\/button><\/div>$/);
    assert.ok(body.startsWith('<div class="q-body"><h2 id="u-h">Unlock This Trip</h2><p>' + line + "</p><h3>What's included</h3>" + '<ul class="q-inc" role="list"><li>'), what + ": " + body.slice(0, 300));
    assert.ok(body.endsWith("</li></ul></div>"), what + ": the list ends the part that scrolls");
    assert.deepEqual(items(body), includedFor(sold, data.templates.length), what + ": every name with its own line");
    assert.match(bar, /^<div class="q-pay-bar"><p class="q-error" id="u-err" role="alert"><\/p><div class="q-actions q-stack"><button type="button" class="q-cta" data-u="pay">Unlock for \$\d+\.00<\/button><p class="q-once">One payment\. No subscription\. <a href="\/terms\/" target="_blank" rel="noopener">Terms<\/a><\/p><button type="button" class="q-again" data-u="later">Not now<\/button><\/div><\/div>$/, what + ": the error, the button, the caption directly under it, Not now");
    assert.equal(p.udHtml().match(/\$/g).length, 1, what + ": one price, on the button");
  }
});

test("B-3: once a page it stays a page, with short content and no list: the form, saving, the wait for the payment to show, a save that failed", async () => {
  const p = await atTrip({ saveFails: true });
  const short = (re) => {
    assert.ok(isPage(p), re + ": still a page");
    assert.match(p.udHtml(), re);
    assert.doesNotMatch(p.udHtml(), LIST);
    const t = tops(p.udHtml());
    assert.deepEqual([t.length, /Back to your trip/.test(t[0]), t[1].startsWith('<div class="q-body"><h2 id="u-h">Unlock This Trip</h2>')], [2, true, true]);
  };
  await p.click("unlock");
  await p.dlg("pay");
  short(/<div id="u-checkout"><\/div>/);
  p.w.hold = "COMMERCE/entitlements?fresh=1";
  p.forms[0].opts.onComplete();
  await tick();
  short(/<p role="status">Payment received\. Saving your trip…<\/p>/);
  p.w.release();
  await tick(60);
  short(/Your payment went through and will show on your account shortly/);
  p.w.paidTrips = 1;
  await p.dlg("retry");
  short(/Your trip is paid for but isn't saved yet/);
  p.w.saveFails = false;
  await p.dlg("retry");
  assert.ok(!p.ud.open);
  assert.match(p.html(), /Your trip is saved/);
});

test("B-3: a pop-up when nothing is being sold and no page is open: a paid trip not used, payments out of reach, a payment still to show; each opening decides afresh", async () => {
  let p = await atTrip({ paidTrips: 1 });
  await p.click("unlock");
  assert.ok(isPopup(p) && /You've paid for a trip that isn't saved yet\. Unlock this one at no charge\./.test(p.udHtml()));
  assert.doesNotMatch(p.udHtml(), LIST);
  assert.doesNotMatch(p.udHtml(), /Back to your trip|q-body/);
  assert.deepEqual([steps(p), p.w.went], [TRIP, undefined], "a pop-up has no entry of its own");

  p = await atTrip({ offersFail: true });
  await p.click("unlock");
  assert.ok(isPopup(p) && /We couldn't reach payments/.test(p.udHtml()));
  assert.doesNotMatch(p.udHtml(), LIST);
  p.w.offersFail = false;
  await p.dlg("retry"); // now there is something to sell: the pop-up becomes the page
  assert.ok(isPage(p) && /What's included/.test(p.udHtml()));
  assert.deepEqual(onPageEntry(p), [4, true]);
  await p.dlg("pay");
  await p.complete(); // paid, not on the account yet: a page still
  assert.ok(isPage(p) && /will show on your account shortly/.test(p.udHtml()));
  await p.dlg("close");
  await p.pick(HAND); // another trip, opened afresh: nothing is for sale, so a pop-up
  await p.click("unlock");
  assert.ok(isPopup(p) && /will show on your account shortly/.test(p.udHtml()), "opened from the trip, not from a page");
  assert.doesNotMatch(p.udHtml(), LIST);
});

test("B-3: nothing opens while the account and the price are first read, so a pop-up can't flash before the page", async () => {
  for (const hold of ["COMMERCE/entitlements?fresh=1", "COMMERCE/offers"]) {
    const p = await atTrip({ hold });
    await p.click("unlock");
    assert.ok(!p.ud, hold + ": no dialog yet");
    assert.equal(p.text("q-status"), "Checking…", "the trip says so");
    p.w.release();
    await tick(20);
    assert.ok(isPage(p), hold + ": the first thing that opens is the page");
  }
});

test("B-4: every way off the selling page goes back to the same trip, again and again, with no entry left to press Back through; Forward never reopens it", async () => {
  for (const [how, leave] of Object.entries(ALL)) {
    const p = await atTrip({});
    for (let n = 1; n <= 5; n++) {
      await p.click("unlock");
      assert.ok(isPage(p), how + " " + n);
      assert.deepEqual(onPageEntry(p), [4, true], "the page has one entry of its own");
      await leave(p);
      assert.ok(!p.ud.open, how + " closes it");
      assert.equal(p.hist.i, 3, how + " " + n + ": back on the trip's own entry");
      assert.ok(p.hist.list.length <= 5, "nothing piles up ahead either");
      sameTrip(p, how);
    }
    for (let n = 0; n < 2; n++) {
      await p.move(1); // Forward
      assert.deepEqual([p.ud.open, p.hist.i], [false, 3], how + ": Forward shows nothing and stays on the trip");
      sameTrip(p, how + ", Forward");
    }
    await p.move(-1);
    assert.equal(step(p), "choice", how + ": one Back from the trip is the step before it, as ever");
    assert.match(p.html(), /Which one sounds like you\?/);
    assert.deepEqual([p.w.checkouts, p.forms.length, p.w.saves.length], [0, 0, 0]);
  }
});

test("B-4: the form open, loaded or still loading: every way out ends it as Not now does, and the next Unlock uses the same session", async () => {
  for (const late of [false, true]) for (const [how, leave] of Object.entries(ALL)) {
    const what = how + (late ? " (form still loading)" : "");
    const p = await atTrip({ holdForm: late });
    await p.click("unlock");
    await p.dlg("pay");
    assert.ok(isPage(p) && /u-checkout/.test(p.udHtml()));
    assert.deepEqual(onPageEntry(p), [4, true], what + ": the same entry as the price");
    await leave(p);
    assert.deepEqual([p.ud.open, p.hist.i], [false, 3], what);
    sameTrip(p, what);
    if (late) { p.w.holdForm = false; p.w.releaseForm(); await tick(); assert.ok(!p.forms[0].mounted, what + ": never mounted once the page is gone"); }
    assert.ok(p.forms[0].destroyed, what + ": the form is destroyed");
    await p.move(1);
    assert.deepEqual([p.ud.open, p.hist.i, p.forms.length], [false, 3, 1], what + ": Forward doesn't reopen the form");
    await p.click("unlock");
    assert.match(p.udHtml(), /Unlock for/);
    await p.dlg("pay");
    assert.deepEqual([p.w.checkouts, p.forms.length, p.forms[1].secret, p.forms[1].mounted], [1, 2, "cs_1", true], what + ": no second checkout");
    p.w.paidTrips = 1;
    await p.complete();
    assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts, purchases(p)], [1, 1, 1, 1], what + ": and the payment isn't lost");
  }
});

test("B-4: a checkout on its way: nothing leaves the page (its buttons are off), so it isn't forgotten and no second one is made", async () => {
  for (const [how, leave] of Object.entries({ ...ALL, "a jump two entries back": (p) => p.move(-2) })) {
    const p = await atTrip({ hold: "COMMERCE/checkout" });
    await p.click("unlock");
    await p.dlg("pay");
    for (let n = 0; n < 3; n++) {
      await leave(p);
      assert.ok(isPage(p), how + ": still the page");
      assert.deepEqual(onPageEntry(p), [4, true], how + ": on its own entry");
      sameTrip(p, how);
    }
    p.w.release();
    await tick(20);
    assert.ok(isPage(p) && /u-checkout/.test(p.udHtml()), how + ": the form opens");
    assert.deepEqual([p.w.checkouts, p.forms.length, p.forms[0].mounted, p.text("q-err")], [1, 1, true, ""]);
    await p.dlg("later");
    await p.click("unlock");
    await p.dlg("pay");
    assert.deepEqual([p.w.checkouts, p.forms[1].secret], [1, "cs_1"], how + ": the same checkout again");
  }
});

test("B-4: saving after a payment: nothing leaves the page, not even repeated Escapes or Backs; then the save goes to its own screen, and Back from there is as it was", async () => {
  for (const [how, leave] of Object.entries({ ...WAYS, "a jump two entries back": (p) => p.move(-2), "a jump three back": (p) => p.move(-3) })) {
    const p = await atTrip({});
    await p.click("unlock");
    await p.dlg("pay");
    p.w.hold = "COMMERCE/entitlements?fresh=1";
    p.forms[0].opts.onComplete();
    await tick();
    for (let n = 0; n < 3; n++) {
      await leave(p);
      assert.ok(isPage(p) && /Payment received\. Saving your trip…/.test(p.udHtml()), how + ": still saving on the page");
      assert.deepEqual(onPageEntry(p), [4, true], how);
      sameTrip(p, how);
    }
    assert.equal(p.hist.list.length, 5, how + ": a refused Back adds no entries (browsers can skip a page that keeps adding them)");
    p.w.paidTrips = 1;
    const moves = p.w.went;
    p.w.release();
    await tick(60);
    assert.ok(!p.ud.open);
    assert.match(p.html(), /Your trip is saved/);
    assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts, purchases(p)], [1, 1, 1, 1]);
    assert.deepEqual([steps(p), p.hist.i], [[...TRIP, "done"], 4], how + ": the history a save always left");
    assert.equal(p.w.went, moves, how + ": the next screen takes the page's entry, with no move to race it");
    await p.move(-1); // the trip's entry: a saved trip shows its own screen, as before
    assert.match(p.html(), /Your trip is saved/);
    assert.deepEqual([steps(p), p.hist.i, p.ud.open], [["heard", "account", "choice", "done", "done"], 3, false]);
  }
});

test("B-4: several Backs at once while it can't be left, each landing late: they end on the page, with the quiz where it was", async () => {
  const p = await atTrip({ hold: "COMMERCE/checkout" });
  await p.click("unlock");
  await p.dlg("pay");
  p.w.moves = "slow";
  await p.move(-1);
  await p.move(-1);
  await p.land();
  assert.ok(isPage(p));
  assert.deepEqual([onPageEntry(p), p.hist.list.length], [[4, true], 5]);
  sameTrip(p, "two quick Backs");
});

test("B-4: the paid wait and a failed save on the page: every way out closes it and keeps the payment; the next Unlock makes no checkout", async () => {
  for (const [how, leave] of Object.entries({ Close: (p) => p.dlg("close"), ...WAYS })) {
    for (const stage of ["wait", "save"]) {
      const what = how + ", " + stage, p = await atTrip({ saveFails: stage === "save" });
      await p.click("unlock");
      await p.dlg("pay");
      if (stage === "save") p.w.paidTrips = 1;
      await p.complete();
      assert.ok(isPage(p) && (stage === "save" ? /paid for but isn't saved yet/ : /will show on your account shortly/).test(p.udHtml()), what);
      assert.doesNotMatch(p.udHtml(), LIST);
      await leave(p);
      assert.deepEqual([p.ud.open, p.hist.i], [false, 3], what);
      sameTrip(p, what);
      await p.move(1);
      assert.deepEqual([p.ud.open, p.hist.i], [false, 3], what + ": Forward doesn't bring it back");
      p.w.paidTrips = 1;
      p.w.saveFails = false;
      await p.click("unlock");
      await tick(40);
      assert.match(p.html(), /Your trip is saved/, what);
      assert.deepEqual([p.w.spends.length, p.w.checkouts, p.forms.length, purchases(p)], [1, 1, 1, 1], what + ": one payment, used once");
    }
  }
});

test("B-4: an error reached from the page: every way out goes back to the trip, and the next Unlock starts again", async () => {
  for (const [how, leave] of Object.entries(ALL)) {
    const p = await atTrip({});
    await p.click("unlock");
    p.w.checkoutFails = 409; // the account changed, and it can't be read again
    p.w.offersFail = true;
    await p.dlg("pay");
    assert.ok(isPage(p) && /We couldn't reach payments\. Nothing was charged and nothing was saved\./.test(p.udHtml()), how);
    assert.doesNotMatch(p.udHtml(), LIST);
    await leave(p);
    assert.deepEqual([p.ud.open, p.hist.i], [false, 3], how);
    sameTrip(p, how);
    p.w.checkoutFails = 0;
    p.w.offersFail = false;
    await p.click("unlock");
    assert.ok(isPage(p) && /Unlock for/.test(p.udHtml()), how);
    assert.equal(p.w.checkouts, 0);
  }
});

test("B-4: a jump further back than the page, while it can be left: it closes on the trip, not on the step jumped to", async () => {
  for (const n of [-2, -3]) {
    const p = await atTrip({});
    await p.click("unlock");
    await p.move(n);
    await tick(20);
    assert.deepEqual([p.ud.open, p.hist.i, step(p)], [false, 3, "reveal"]);
    assert.match(p.html(), /Unlock This Trip/);
    await p.click("unlock");
    assert.ok(isPage(p), "and it opens again");
    assert.deepEqual(onPageEntry(p), [4, true]);
  }
});

test("B-4: another trip is on screen when a payment completes: that page offers Close, and every way out works; nothing is saved or spent", async () => {
  for (const [how, leave] of Object.entries({ Close: (p) => p.dlg("close"), ...WAYS })) {
    const p = await atTrip({});
    await p.click("unlock");
    await p.dlg("pay");
    await p.click("pick", HAND); // the trip under the page changes, at the same address
    await p.complete();
    assert.ok(isPage(p) && /Your paid trip is waiting on your account/.test(p.udHtml()), how);
    assert.doesNotMatch(p.udHtml(), LIST);
    await leave(p);
    assert.deepEqual([p.ud.open, p.hist.i], [false, 3], how + " closes it");
    assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts], [0, 0, 1]);
  }
});

test("B-4: signed out partway, before or after paying: the account screen takes the page's entry, and a payment already made is found again", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  p.w.expired = ["ID"];
  await p.dlg("pay");
  assert.ok(!p.ud.open);
  assert.match(p.html(), /sign in again/i);
  assert.deepEqual([steps(p), p.hist.i, p.w.went], [[...TRIP, "account"], 4, undefined], "the history a sign-out always left");
  const q = await atTrip({});
  await q.click("unlock");
  await q.dlg("pay");
  q.w.paidTrips = 1;
  q.w.hold = "TRIPS"; // the save, after the payment shows
  await q.complete();
  assert.match(q.udHtml(), /Saving your trip/);
  q.w.expired = ["ID"];
  q.w.release();
  await tick(20);
  assert.ok(!q.ud.open);
  assert.match(q.html(), /sign in again/i);
  assert.deepEqual([steps(q), q.hist.i], [[...TRIP, "account"], 4]);
  q.w.expired = [];
  await q.signIn();
  await q.pick(BUILT4);
  await q.click("unlock");
  assert.ok(isPopup(q) && /You've paid for a trip that isn't saved yet/.test(q.udHtml()));
  await q.dlg("go");
  assert.match(q.html(), /Your trip is saved/);
  assert.deepEqual([q.w.spends.length, q.w.checkouts, purchases(q)], [1, 1, 1], "one payment, used once");
});

test("B-4: Start again, or the quiz's own Back, before our step off the page has landed, waits for it: the two never race", async () => {
  for (const [what, act, want] of [["the quiz's Back", (p) => p.back.fire("click"), "choice"], ["Start again", (p) => p.click("again"), "start"]]) {
    const p = await atTrip({});
    await p.click("unlock");
    p.w.moves = "slow";
    await p.dlg("later");
    assert.equal(p.hist.i, 4, "closed, the step back still on its way");
    act(p);
    await tick();
    assert.equal(step(p), "reveal", what + " waits");
    await p.land();
    await tick();
    assert.deepEqual([steps(p), p.hist.i], [[...TRIP, want], 4], what + ": as if the page had never been open");
  }
});

test("B-4: opened again before the step off it has landed, the page gets its entry back, and Back still closes it", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  p.w.moves = "slow";
  await p.dlg("later");
  await p.click("unlock");
  assert.ok(isPage(p));
  await p.land();
  assert.deepEqual([isPage(p), onPageEntry(p), p.hist.list.length], [true, [4, true], 5]);
  p.w.moves = undefined;
  await p.move(-1);
  assert.deepEqual([p.ud.open, p.hist.i], [false, 3]);
  sameTrip(p, "reopened");
});

test("B-4: a move the browser never makes doesn't hold the quiz up: it carries on after a second, and a finished save needs no move", async () => {
  let p = await atTrip({});
  await p.click("unlock");
  p.w.moves = "dead";
  await p.dlg("later");
  await p.click("again");
  assert.equal(step(p), "reveal");
  await p.timeUp();
  assert.match(p.html(), /Where do you start\?/);
  p = await atTrip({ moves: "dead" });
  await p.click("unlock");
  await p.dlg("pay");
  p.w.paidTrips = 1;
  await p.complete();
  assert.match(p.html(), /Your trip is saved/);
});

test("B-4: reloaded with the page open, the quiz steps off the page's entry before it starts", async () => {
  const at = (name, state) => ({ hash: "#" + STEPS.indexOf(name), state: state || null });
  const p = boot({ ...CHRIST_QT(), pick: BUILT4 }, { hist: { list: [at("heard"), at("account"), at("choice"), at("reveal", { kg: 7 }), at("reveal", { kg: 7, page: true })], i: 4 } });
  await tick(20);
  assert.equal(p.hist.i, 3, "on the trip's entry");
  assert.equal(step(p), "account", "signed out by the reload, as ever");
  assert.match(p.html(), /Create your free account/);
  assert.ok(!p.ud, "no page, no form");
});

test("B-5: each opening, and each change of what the page shows, starts at the top", async () => {
  const p = await atTrip({});
  const scrolled = () => { p.ud.scrollTop = 300; };
  await p.click("unlock");
  scrolled();
  await p.dlg("later");
  await p.click("unlock");
  assert.equal(p.ud.scrollTop, 0, "after Not now");
  scrolled();
  await p.dlg("pay");
  assert.equal(p.ud.scrollTop, 0, "the price to the form");
  scrolled();
  await p.move(-1);
  await p.click("unlock");
  assert.equal(p.ud.scrollTop, 0, "after the form was scrolled");
  scrolled();
  await p.escape();
  await p.pick(HAND);
  await p.click("unlock");
  assert.equal(p.ud.scrollTop, 0, "another trip");
  await p.dlg("pay");
  scrolled();
  await p.complete();
  assert.equal(p.ud.scrollTop, 0, "the form to the wait");
  // opened again by the page itself, after an Escape it couldn't stop
  const q = await atTrip({ hold: "COMMERCE/checkout" });
  await q.click("unlock");
  await q.dlg("pay");
  q.ud.scrollTop = 300;
  await q.hardEscape();
  assert.deepEqual([isPage(q), q.ud.scrollTop], [true, 0]);
});

test("B-5: the re-check after a 409 shows no price or list, can't be left, and ends on what the account needs now", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for \$20\.00/);
  p.w.checkoutFails = 409; // Premium arrived from somewhere else
  p.w.premium = true;
  p.w.hold = "COMMERCE/offers";
  await p.dlg("pay");
  for (const leave of [null, ...Object.values(ALL)]) {
    if (leave) await leave(p);
    assert.ok(isPage(p));
    assert.match(p.udHtml(), /<p role="status">Checking…<\/p>/);
    assert.doesNotMatch(p.udHtml(), LIST, "nothing from the old offer");
    assert.deepEqual(onPageEntry(p), [4, true]);
  }
  p.w.checkoutFails = 0;
  p.w.release();
  await tick(20);
  assert.match(p.udHtml(), /Unlock for \$15\.00/);
  assert.deepEqual(items(p.udHtml()).map((x) => x.name), ["Your custom trip"]);
  assert.equal(p.w.checkouts, 0);
});

test("B-5: a form that fails to load after its page was left says nothing on the next trip's page", async () => {
  const p = await atTrip({ holdForm: true });
  await p.click("unlock");
  await p.dlg("pay");
  await p.dlg("later");
  await p.pick(HAND);
  await p.click("unlock");
  assert.match(p.udHtml(), /this trip included/);
  p.w.stripeFails = true;
  p.w.holdForm = false;
  p.w.releaseForm();
  await tick(20);
  assert.equal(p.text("u-err"), "", "the new page has no error of its own");
});

// Recorded by running this test on d784cc8, before the page (the same harness).
const FLOWS = {
  "bundle: price, Not now, again, pay, complete, saved, Back": {
    calls: "GET TRIPS, GET entitlements, GET offers, GET TRIPS, GET entitlements, GET offers, POST checkout, GET entitlements, POST TRIPS, POST trips/spend",
    bought: "trip",
    saves: "POST TRIPS",
    spends: 1,
    events: [
      "paywall_shown",
      "paywall_shown",
      "begin_checkout {\"value\":20,\"currency\":\"nzd\"}",
      "purchase {\"transaction_id\":\"sess_1\",\"value\":20,\"currency\":\"nzd\"}",
      "trip_saved {\"trip\":\"built-christchurch-4-oneway\",\"replaced\":false,\"kind\":\"built\",\"days\":4,\"start\":\"christchurch\",\"end\":\"queenstown\",\"pace\":\"some\",\"drive\":240}"
    ],
    forms: "cs_1 mounted destroyed",
    stripe: 1,
    end: "done",
    left: false
  },
  "hand-checked: form, Escape, again, pay": {
    calls: "GET TRIPS, GET entitlements, GET offers, POST checkout, GET TRIPS, GET entitlements, GET offers",
    bought: "premium",
    saves: "",
    spends: 0,
    events: [
      "paywall_shown",
      "begin_checkout {\"value\":25,\"currency\":\"nzd\"}",
      "paywall_shown"
    ],
    forms: "cs_1 mounted destroyed,cs_1 mounted",
    stripe: 1,
    end: "reveal, dialog open",
    left: false
  },
  "checkout fails, then works": {
    calls: "GET TRIPS, GET entitlements, GET offers, POST checkout, POST checkout",
    bought: "trip",
    saves: "",
    spends: 0,
    events: [
      "paywall_shown",
      "begin_checkout {\"value\":20,\"currency\":\"nzd\"}"
    ],
    forms: "cs_1 mounted",
    stripe: 1,
    end: "reveal, dialog open",
    left: false
  },
  "a trip already: Replace, pay": {
    calls: "GET TRIPS, GET entitlements, GET offers, POST checkout, GET entitlements, PUT TRIPS/old, POST trips/spend",
    bought: "trip",
    saves: "PUT TRIPS/old",
    spends: 1,
    events: [
      "paywall_shown",
      "begin_checkout {\"value\":20,\"currency\":\"nzd\"}",
      "purchase {\"transaction_id\":\"sess_1\",\"value\":20,\"currency\":\"nzd\"}",
      "trip_saved {\"trip\":\"built-christchurch-4-oneway\",\"replaced\":true,\"kind\":\"built\",\"days\":4,\"start\":\"christchurch\",\"end\":\"queenstown\",\"pace\":\"some\",\"drive\":240}"
    ],
    forms: "cs_1 mounted destroyed",
    stripe: 1,
    end: "done",
    left: false
  },
  "a paid trip waiting": {
    calls: "GET TRIPS, GET entitlements, POST TRIPS, POST trips/spend",
    bought: "",
    saves: "POST TRIPS",
    spends: 1,
    events: [
      "trip_saved {\"trip\":\"built-christchurch-4-oneway\",\"replaced\":false,\"kind\":\"built\",\"days\":4,\"start\":\"christchurch\",\"end\":\"queenstown\",\"pace\":\"some\",\"drive\":240}"
    ],
    forms: "",
    stripe: 0,
    end: "done",
    left: false
  },
  "offers fail, Try again works": {
    calls: "GET TRIPS, GET entitlements, GET offers, GET entitlements, GET offers",
    bought: "",
    saves: "",
    spends: 0,
    events: [
      "paywall_shown"
    ],
    forms: "",
    stripe: 0,
    end: "reveal, dialog open",
    left: false
  }
};
test("B-6: the six flows the review compared make the same calls, events and forms as before the page", async () => {
  const OLD = { id: "old", title: "Old", startDate: "2027-01-01", endDate: "2027-01-02", updatedAt: 5 };
  const flows = {
    "bundle: price, Not now, again, pay, complete, saved, Back": [BUILT4, {}, async (p) => { await p.click("unlock"); await p.dlg("later"); await p.click("unlock"); await p.dlg("pay"); p.w.paidTrips = 1; await p.complete(); await p.move(-1); }],
    "hand-checked: form, Escape, again, pay": [HAND, {}, async (p) => { await p.click("unlock"); await p.dlg("pay"); await p.escape(); await p.click("unlock"); await p.dlg("pay"); }],
    "checkout fails, then works": [BUILT4, { checkoutFails: 500 }, async (p) => { await p.click("unlock"); await p.dlg("pay"); p.w.checkoutFails = 0; await p.dlg("pay"); }],
    "a trip already: Replace, pay": [BUILT4, { trips: [OLD] }, async (p) => { await p.click("unlock"); await p.click("replace"); await p.dlg("pay"); p.w.paidTrips = 1; await p.complete(); }],
    "a paid trip waiting": [BUILT4, { paidTrips: 1 }, async (p) => { await p.click("unlock"); await p.dlg("go"); await p.move(-1); }],
    "offers fail, Try again works": [BUILT4, { offersFail: true }, async (p) => { await p.click("unlock"); p.w.offersFail = false; await p.dlg("retry"); }],
  };
  const got = {};
  for (const [name, [key, w0, run]] of Object.entries(flows)) {
    const p = await atTrip(w0, key);
    const from = p.w.calls.length;
    await run(p);
    got[name] = {
      calls: p.w.calls.slice(from).map((c) => c.replace("COMMERCE/", "").replace("?fresh=1", "")).join(", "),
      bought: p.w.checkoutOffers.join(),
      saves: p.w.saves.map((s) => s.m + " " + s.path).join(),
      spends: p.w.spends.length,
      events: p.w.events.filter((e) => /^(paywall_shown|begin_checkout|purchase|trip_saved)$/.test(e[0])).map((e) => e[0] + (e[1] ? " " + JSON.stringify(e[1]) : "")),
      forms: p.forms.map((f) => f.secret + (f.mounted ? " mounted" : "") + (f.destroyed ? " destroyed" : "")).join(),
      stripe: (p.w.scripts || []).filter((x) => /stripe/.test(x)).length,
      end: step(p) + (p.ud.open ? ", dialog open" : ""),
      left: !!p.w.left,
    };
  }
  assert.deepEqual(got, FLOWS);
});

// ---- What an account owns is only read for that account (readEnt) ----
const ENT = "COMMERCE/entitlements?fresh=1";
const OLD_TRIP = () => [{ id: "old", title: "Old", startDate: "2027-01-01", endDate: "2027-01-02", updatedAt: 5 }];
const topButton = (p) => (p.html().match(/data-act="unlock">([^<]*)</) || [])[1];
const UNLOCK = "Unlock This Trip", OWNED = "Save and open in the app";
const paidNothing = (p, what) => assert.deepEqual([p.w.saves, p.w.checkouts, p.w.spends.length], [[], 0, 0], what + ": nothing saved, bought or spent");
// A is on a hand-checked trip, and the answer to what A owns is on its way
async function slowRead(w0) {
  const p = boot(CHRIST_QT(), w0);
  await p.signIn();
  p.w.hold = ENT;
  await p.pick(HAND);
  assert.deepEqual(p.w.held.map((h) => h.tok), ["ID"]);
  return p;
}
// the two ways a session ends and leaves what was read behind (a finished save clears both)
const OUT = {
  "Start again": (p) => p.click("again"),
  "a sign-in that ran out": async (p) => { p.w.expired = ["ID"]; await p.click("unlock"); p.w.expired = []; assert.match(p.html(), /sign in again/i); },
};
// signed in next, on the same hand-checked trip (its own read is held too, while w.hold is on)
async function nextIn(p, idToken, localId, ent) {
  p.w.login = { idToken, localId };
  if (ent) p.w.accts[idToken] = ent;
  await p.answerQuiz("christchurch", "queenstown");
  await p.signIn();
  await p.pick(HAND);
}

// A has Premium; A's session ends; B, who has nothing, is on the same trip when A's answer lands
async function lateForB(leave, trips) {
  const p = await slowRead({ premium: true });
  await leave(p);
  if (trips) p.w.trips = OLD_TRIP();
  await nextIn(p, "ID2", "u2", { premium: false, paidTrips: 0 });
  p.w.hold = null;
  p.w.held[0].go();
  await tick(30);
  return p;
}
test("account read: A's late Premium answer, B's button: still Unlock This Trip, and it opens B's own price", async () => {
  for (const [out, leave] of Object.entries(OUT)) {
    const p = await lateForB(leave);
    assert.equal(topButton(p), UNLOCK, out);
    await p.click("unlock");
    assert.match(p.udHtml(), /Unlock for \$25\.00/, out);
    paidNothing(p, out);
  }
});

test("account read: A's late Premium answer, then save sent without its button: nothing is saved to B without paying", async () => {
  for (const [out, leave] of Object.entries(OUT)) {
    const p = await lateForB(leave);
    await p.click("save");
    paidNothing(p, out);
    assert.match(p.udHtml(), /Unlock for \$25\.00/, out + ": it goes to the price");
  }
});

test("account read: A's late Premium answer, then Replace (after save, on its own, or after Unlock): B's own trip isn't replaced without paying", async () => {
  for (const [out, leave] of Object.entries(OUT)) for (const acts of [["save", "replace"], ["replace"], ["unlock", "replace"]]) {
    const p = await lateForB(leave, true);
    for (const act of acts) await p.click(act);
    paidNothing(p, out + ", " + acts.join(" then "));
    assert.equal(step(p), "reveal");
  }
});

test("account read: B gets its own read while A's is still running, and only B's answer counts, whichever lands first", async () => {
  // a: what A's read ends in (null: it fails); b: whether B has Premium
  for (const out of Object.keys(OUT)) for (const [a, b] of [[true, false], [false, true], [null, true], [null, false]]) for (const order of [[0, 1], [1, 0]]) {
    const what = out + ", A's read " + (a === null ? "fails" : a ? "says Premium" : "says nothing") + ", B " + (b ? "has" : "hasn't") + " Premium, " + (order[0] ? "B's" : "A's") + " first", p = await slowRead({ premium: !!a });
    await OUT[out](p);
    await nextIn(p, "ID2", "u2", { premium: b, paidTrips: 0 });
    assert.deepEqual(p.w.held.map((h) => h.tok), ["ID", "ID2"], what + ": B's own read went out, with B's token");
    const want = b ? OWNED : UNLOCK;
    for (const n of order) {
      p.w.expired = a === null && n === 0 ? ["ID"] : [];
      p.w.held[n].go();
      await tick(30);
      p.w.expired = [];
      assert.equal(topButton(p), n === 1 || order[0] === 1 ? want : UNLOCK, what + ": after " + (n ? "B's" : "A's"));
    }
    await p.pick(HAND); // drawn again: what was read stays, with no more reads
    assert.deepEqual([topButton(p), p.w.held.length], [want, 2], what);
    p.w.hold = null;
    if (!b) { await p.click("save"); paidNothing(p, what); }
  }
});

test("account read: A's read failing late doesn't end B's, and B's own failure still lets the next draw read again", async () => {
  for (const [out, leave] of Object.entries(OUT)) {
    const p = await slowRead({});
    await leave(p);
    await nextIn(p, "ID2", "u2", { premium: true, paidTrips: 0 });
    assert.equal(p.w.held.length, 2, out + ": B's own read");
    p.w.expired = ["ID"];
    p.w.held[0].go(); // A's fails
    await tick(30);
    await p.pick(HAND);
    assert.equal(p.w.held.length, 2, out + ": B's read is still the one on its way, so drawing again sends no other");
    p.w.expired = ["ID2"];
    p.w.held[1].go(); // B's fails
    await tick(30);
    assert.equal(topButton(p), UNLOCK, out + ": unread is never taken for Premium");
    assert.equal(p.w.held.length, 2, out + ": a failure alone sends nothing");
    p.w.expired = [];
    await p.pick(HAND);
    assert.deepEqual(p.w.held.map((h) => h.tok), ["ID", "ID2", "ID2"], out + ": the next draw reads again, as before");
    p.w.held[2].go();
    await tick(30);
    assert.equal(topButton(p), OWNED, out);
  }
});

test("account read: the same person signing back in is a new session: its own read, and the old answer (or failure) is ignored", async () => {
  for (const out of Object.keys(OUT)) for (const old of ["Premium", "a failure"]) {
    const what = out + ", the old read ends in " + old, p = await slowRead({ premium: true });
    await OUT[out](p);
    await nextIn(p, "ID", "u1");
    assert.deepEqual(p.w.held.map((h) => h.tok), ["ID", "ID"], what + ": its own read");
    if (old === "a failure") p.w.expired = ["ID"];
    p.w.held[0].go();
    await tick(30);
    p.w.expired = [];
    assert.equal(topButton(p), UNLOCK, what + ": not the old session's answer");
    await p.pick(HAND);
    assert.equal(p.w.held.length, 2, what + ": the new read is still on its way");
    p.w.premium = false; // Premium has gone since
    p.w.held[1].go();
    await tick(30);
    assert.equal(topButton(p), UNLOCK, what);
    p.w.hold = null;
    await p.click("save");
    paidNothing(p, what);
  }
});

test("account read: signed out with nobody signed in next: a late answer or failure changes nothing on screen, and no action saves or asks for anything", async () => {
  for (const out of Object.keys(OUT)) for (const late of ["Premium", "a failure"]) {
    const what = out + ", " + late, p = await slowRead({ premium: true });
    await OUT[out](p);
    const at = step(p);
    p.root.innerHTML += "<!--drawn once-->";
    if (late === "a failure") p.w.expired = ["ID"];
    p.w.held[0].go();
    await tick(30);
    p.w.expired = [];
    assert.ok(p.html().endsWith("<!--drawn once-->"), what + ": the screen isn't drawn again (a form half filled in would be lost)");
    assert.equal(step(p), at, what);
    p.w.hold = null;
    const calls = p.w.calls.length;
    for (const act of ["save", "replace", "keep", "unlock"]) { try { await p.click(act); } catch (e) { /* no trip to act on: still no call */ } }
    assert.equal(p.w.calls.length, calls, what + ": signed out, nothing is asked for");
    paidNothing(p, what);
  }
});

test("account read: what A owned, already read, is kept by neither way of signing out: unusable while signed out, and gone once B signs in", async () => {
  for (const [out, leave] of Object.entries(OUT)) {
    const p = await slowRead({ premium: true });
    p.w.held[0].go();
    await tick(30);
    assert.equal(topButton(p), OWNED, "A has Premium, and it was read");
    p.w.hold = null;
    await leave(p);
    const calls = p.w.calls.length;
    for (const act of ["save", "replace", "keep", "unlock"]) { try { await p.click(act); } catch (e) { /* no trip to act on: still no call */ } }
    assert.equal(p.w.calls.length, calls, out + ": signed out, nothing is asked for");
    paidNothing(p, out + ", signed out");
    p.w.trips = OLD_TRIP();
    p.w.hold = ENT; // B's own answer never comes
    await nextIn(p, "ID2", "u2", { premium: false, paidTrips: 0 });
    assert.equal(topButton(p), UNLOCK, out + ": B starts with nothing read");
    p.w.hold = null;
    await p.click("save");
    await p.click("replace");
    paidNothing(p, out + ", B signed in");
  }
});
