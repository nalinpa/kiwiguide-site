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
const { STEPS, monthsOf, startDateFor } = req("../public/plan/quiz.js");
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
  const w = { trips: [], premium: false, paidTrips: 0, calls: [], saves: [], spends: [], checkouts: 0, checkoutOffers: [], events: [], accts: {}, login: { idToken: "ID", localId: "u1" }, ...w0 };
  const acctOf = (opts) => { const tok = String((opts.headers || {}).Authorization || "").replace("Bearer ", ""); return tok === "ID" ? w : (w.accts[tok] = w.accts[tok] || { premium: false, paidTrips: 0 }); };
  const fetchFn = async (url, opts = {}) => {
    const m = opts.method || "GET";
    if (url === "/plan/builder-data.json") return res(200, data);
    if (url.includes("identitytoolkit")) return res(200, { idToken: w.login.idToken, email: "a@b.nz", localId: w.login.localId });
    if (url.includes("firestore")) return res(200, {});
    const path = url.replace("https://commerce.blacksands.app/v1/apps/southislandguide", "COMMERCE").replace("https://api.blacksands.app/v1/southislandguide/itineraries", "TRIPS");
    w.calls.push(m + " " + path);
    const tok = String((opts.headers || {}).Authorization || "").replace("Bearer ", "");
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
  const fakeStripe = (key) => ({ createEmbeddedCheckoutPage: async (opts) => { if (w.stripeFails) throw new Error("no form"); const f = { key, secret: await opts.fetchClientSecret(), opts, mounted: false, destroyed: false, mount() { f.mounted = true; }, destroy() { f.destroyed = true; } }; forms.push(f); return f; } });
  const win = { addEventListener(t, f) { if (t === "hashchange") hashers.push(f); }, scrollTo() {}, track: (n, p) => w.events.push([n, p]), KiwiPack: pack };
  const fn = new Function("window", "document", "location", "history", "sessionStorage", "fetch", "crypto", "matchMedia", "setTimeout", "clearTimeout", "with (window) {\n" + CODE + "\n}");
  let uuid = 0;
  fn(win, document, location, { replaceState() {} }, sessionStorage, fetchFn, { randomUUID: () => "uuid-" + ++uuid, getRandomValues: (a) => a }, () => ({ matches: false, addEventListener() {} }), (f) => setImmediate(f), () => {});

  const btn = (attrs) => ({ getAttribute: (n) => (n in attrs ? attrs[n] : null), focus() {}, classList: { toggle() {} } });
  const page = {
    w, root, forms, dialogs, location,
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

// ---- Task P: the long paywall: what each offer includes, with the price and the button in a bar at the bottom ----
const INC_NAMES = ["Your custom trip", "Every place in the guide", "Every suggested trip", "Plan your own trips", "Change anything", "Every place on the map"];
const incShown = (h) => INC_NAMES.filter((n) => h.includes("<b>" + n + "</b>"));
const BAR = '<div class="q-pay-bar">';

test("Task P: the price dialog lists what the offer includes under What's included; the price, the buttons and the caption with Terms sit in the bar after it", async () => {
  for (const [what, w0, key, want] of [
    ["a built trip without Premium (the bundle)", {}, BUILT4, INC_NAMES],
    ["a built trip with Premium (the trip alone)", { premium: true }, BUILT4, INC_NAMES.slice(0, 1)],
    ["a hand-checked trip (Premium)", {}, HAND, INC_NAMES.slice(1)],
  ]) {
    const p = boot(CHRIST_QT(), w0);
    await p.signIn();
    await p.pick(key);
    await p.click("unlock");
    const h = p.udHtml();
    assert.match(h, /Unlock for/, what);
    assert.deepEqual(incShown(h), want, what);
    assert.match(h, /<h3>What's included<\/h3><ul class="q-inc">/, what);
    if (want.includes("Every suggested trip")) assert.ok(h.includes("All " + data.templates.length + " hand-checked trips, from a day in one town"), what + ": {N} from the trip list");
    const at = h.indexOf(BAR), bar = h.slice(at);
    assert.ok(at > h.indexOf("</ul>"), what + ": the bar comes after the list");
    for (const bit of ['<p class="q-price">', 'id="u-err"', 'data-u="pay"', 'data-u="later"', "One payment. No subscription.", '<a href="/terms/" target="_blank" rel="noopener">Terms</a>'])
      assert.ok(bar.includes(bit), what + ": " + bit + " in the bar");
    assert.ok(bar.indexOf('data-u="pay"') < bar.indexOf("One payment."), what + ": the caption under the button");
  }
});

test("Task P: a paid trip not used yet keeps the short dialog: no list, no caption", async () => {
  const p = boot(ANSWERS("christchurch", "christchurch", 2), { paidTrips: 1 });
  await p.signIn();
  await p.pick(BUILT);
  await p.click("unlock");
  assert.match(p.udHtml(), /You've paid for a trip that isn't saved yet/);
  assert.doesNotMatch(p.udHtml(), /What's included|q-inc|One payment|q-pay-bar/);
});

test("Task P: once the payment form opens, the dialog is the form alone: no list, no bar over it; Not now still closes it", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.ok(p.udHtml().includes(BAR), "the price dialog has its bar");
  await p.dlg("pay");
  assert.equal(p.forms.length, 1);
  assert.match(p.udHtml(), /id="u-checkout"/);
  assert.doesNotMatch(p.udHtml(), /q-pay-bar|What's included|One payment/);
  await p.dlg("later");
  assert.ok(!p.ud.open && p.forms[0].destroyed, "closed, the form with it");
});
