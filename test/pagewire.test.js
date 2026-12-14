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
// this stand-in browser is at the preview host (its location, in boot; w.host plays another), so pay.js gives it what a test host
// gets: the staging service and Stripe's test key, payments on, so the form can open (any host that isn't ours or a test host,
// and the live site before switch-on, keep the pay button off: pay.test.js, quiz.test.js, and "L-2: ... never asked for" here)
const CODE = ["account.js", "pay.js", "builder.js", "tripview.js", "quiz.js"].map(pub).join("\n");

// an answer, whole. raw: text that needn't be JSON
const raw = (status, text) => ({ ok: status < 400, status, text: async () => text, json: async () => JSON.parse(text), clone() { return this; } });
const res = (status, body) => raw(status, JSON.stringify(body));
const tick = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const offer = (productId, priceCents) => ({ productId, priceCents, currency: "nzd" });

const ANSWERS = (start, end, days) => ({ start, end, band: "weekend", days, season: "unsure", month: null, pace: "some", drive: 240, who: "couple", age: "30-44", vibes: ["relax"], into: [], food: true, activities: [], heard: "google", pick: null });
const FREE = "two-days-in-christchurch", BUILT = "built-christchurch-2-loop"; // christchurch and back in 2 days
const HAND = "christchurch-to-queenstown-via-tekapo-and-mount-cook", BUILT4 = "built-christchurch-4-oneway"; // christchurch to queenstown in 4

function boot(answers, w0 = {}) {
  const w = { trips: [], premium: false, paidTrips: 0, calls: [], saves: [], spends: [], checkouts: 0, checkoutOffers: [], events: [], accts: {}, held: [], asked: [], sent: [], hangs: [], login: { idToken: "ID", localId: "u1" }, ...w0 };
  const acctOf = (opts) => { const tok = String((opts.headers || {}).Authorization || "").replace("Bearer ", ""); return tok === "ID" ? w : (w.accts[tok] = w.accts[tok] || { premium: false, paidTrips: 0 }); };
  const serverFn = async (url, opts = {}) => {
    const m = opts.method || "GET";
    if (url === "/plan/builder-data.json") return res(200, w.data || data);
    if (url.includes("accounts:signUp") && w.signUpError) return res(400, { error: { message: w.signUpError } }); // (an email that has an account, say)
    if (url.includes("accounts:signInWithPassword") && w.signInError) return res(400, { error: { message: w.signInError } });
    if (url.includes("identitytoolkit")) return res(200, { idToken: w.login.idToken, email: "a@b.nz", localId: w.login.localId });
    if (url.includes("firestore")) return res(200, {});
    // w.host: a host the page plays other than the preview (a test host): it calls the production service, so only that one answers
    const path = url.replace(w.host ? "https://commerce.blacksands.app/v1/apps/southislandguide" : "https://commerce-staging.blacksands.app/v1/apps/southislandguide", "COMMERCE").replace("https://api.blacksands.app/v1/southislandguide/itineraries", "TRIPS");
    w.calls.push(m + " " + path);
    const tok = String((opts.headers || {}).Authorization || "").replace("Bearer ", "");
    // a call the test answers when it likes: release() answers the last one and holds no more; held has each one, oldest first
    if (w.hold === path) await new Promise((r) => { w.release = () => { w.hold = null; r(); }; w.held.push({ tok, go: r }); });
    if ((w.expired || []).includes(tok) && /^(COMMERCE|TRIPS)/.test(path)) return res(401, { ok: false, error: "unauthorized" });
    if (w.answer && w.answer[m + " " + path]) return w.answer[m + " " + path](opts); // an answer of the test's own
    if (path === "TRIPS" && m === "GET") return res(200, { data: { itineraries: w.trips } });
    if (path === "TRIPS" || path.startsWith("TRIPS/")) {
      const b = JSON.parse(opts.body);
      w.saves.push({ m, path, tok, title: b.title, start: b.startDate, n: b.days.reduce((t, d) => t + d.items.length, 0), ok: !w.saveFails && !(w.overlapMonth && b.startDate.startsWith(w.overlapMonth)) });
      if (w.overlapMonth && b.startDate.startsWith(w.overlapMonth)) return res(409, { error: "date_overlap" });
      if (w.real && !w.saveFails) {
        if (w.beforeSave) { const f = w.beforeSave; w.beforeSave = null; f(b); }
        const id = path.slice("TRIPS/".length);
        if (m === "PUT" && !w.trips.some((x) => x.id === id)) return res(404, { ok: false, error: "itinerary_not_found" });
        if (w.trips.some((x) => x.id !== id && b.startDate <= x.endDate && b.endDate >= x.startDate)) return res(409, { ok: false, error: "date_overlap" });
        const trip = { ...b, id: id || "t" + (w.made = (w.made || 0) + 1), updatedAt: w.calls.length };
        w.trips = m === "PUT" ? w.trips.map((x) => (x.id === id ? { ...x, ...trip } : x)) : [...w.trips, trip];
      }
      return w.saveFails ? res(500, {}) : res(200, { data: { id: "new" } });
    }
    const A = acctOf(opts);
    if (path === "COMMERCE/entitlements?fresh=1" && w.entFails) return res(500, {});
    if (path === "COMMERCE/entitlements?fresh=1") return res(200, { ok: true, data: { entitlements: A.premium ? [{ productId: "prod_premium", purchaseId: "x", grantedAt: 1 }] : [], paidTrips: A.paidTrips } });
    if (path === "COMMERCE/offers" && w.offersFail) return res(500, {});
    if (path === "COMMERCE/checkout" && w.checkoutFails) return res(w.checkoutFails, { ok: false, error: "x" });
    if (path === "COMMERCE/offers") return res(200, { ok: true, data: { premium: A.premium ? null : offer("prod_premium", 2500), trip: A.paidTrips ? null : offer(A.premium ? "prod_trip_alone" : "prod_bundle", A.premium ? 1500 : 2000), paidTrips: A.paidTrips } });
    // (Part H: as the server has answered since Task 3f, what the account already has comes first: a paid trip left, or Premium)
    if (path === "COMMERCE/checkout" && (JSON.parse(opts.body).offer === "premium" ? A.premium : A.paidTrips > 0)) return res(409, { ok: false, error: JSON.parse(opts.body).offer === "premium" ? "owned" : "has_paid_trip" });
    if (path === "COMMERCE/checkout") { w.checkouts++; w.checkoutOffers.push(JSON.parse(opts.body).offer); return res(200, { ok: true, data: { clientSecret: "cs_" + w.checkouts, sessionId: "sess_" + w.checkouts } }); }
    if (path === "COMMERCE/trips/spend" && w.real) {
      const id = JSON.parse(opts.body).spendId;
      if (!w.spends.includes(id)) { if (!A.paidTrips) return res(409, { ok: false, error: "no_paid_trip" }); A.paidTrips--; w.spends.push(id); }
      return res(200, { ok: true, data: { spent: true, paidTrips: A.paidTrips } });
    }
    if (path === "COMMERCE/trips/spend") { w.spends.push(JSON.parse(opts.body).spendId); return res(200, { ok: true, data: { spent: true, paidTrips: 0 } }); }
    throw new Error("unexpected " + m + " " + url);
  };
  // The network. A call stops when its signal says so, and so does its body. w.hangs: { on: "POST TRIPS", when, times (1), skip (0) }:
  // "before" it never reaches the server; "after" it does, and its answer never comes; "body" its answer starts and never ends;
  // "lost" it reaches the server and the connection drops; "garbled" it reaches the server, and a web page comes back (status);
  // "blocked" a web page comes back instead, and it never reaches the server. w.asked: every call made (w.calls: those that reached the server);
  // w.sent: what each save sent, whether or not it got there.
  const fetchFn = (url, opts = {}) => new Promise((ok, no) => {
    const sig = opts.signal, stopped = (f) => { const go = () => f(Object.assign(new Error("aborted"), { name: "AbortError" })); if (sig && sig.aborted) go(); else if (sig) sig.addEventListener("abort", go); };
    const name = (opts.method || "GET") + " " + url.replace(/^https:\/\/commerce.*southislandguide/, "COMMERCE").replace(/^https:\/\/api.*itineraries/, "TRIPS");
    w.asked.push(name);
    if (/^(POST|PUT) TRIPS/.test(name)) w.sent.push({ name, body: JSON.parse(opts.body), limits: page ? page.timers.filter((ms) => ms === 30000).length : 0 });
    const h = w.hangs.find((x) => x.on === name && x.times !== 0 && !(x.skip > 0 && x.skip--));
    if (h) h.times = (h.times === undefined ? 1 : h.times) - 1;
    stopped(no);
    if (h && h.when === "before") return;
    if (h && h.when === "blocked") return ok(raw(h.status || 200, "<html>blocked</html>"));
    serverFn(url, opts).then((r) => (w.latency ? new Promise((go) => { setTimer(() => go(r), w.latency).net = true; }) : r)).then((r) => {
      if (h && h.when === "after") return;
      if (h && h.when === "garbled") return ok(raw(h.status || 200, "<html>an error page</html>"));
      if (h && h.when === "lost") return no(new TypeError("Failed to fetch"));
      const never = () => new Promise((_, x) => stopped(x)), cut = { ok: r.ok, status: r.status, json: never, text: never, clone() { return cut; } };
      ok(h && h.when === "body" ? cut : r);
    }, no);
  });

  const els = {};
  const listeners = (o) => (o.l = {});
  // (Part C: an element keeps the attributes the page sets on it, so the calendar's Previous month can be read)
  const mk = (id) => { const o = { id, innerHTML: "", textContent: "", value: "", className: "", style: {}, hidden: false, disabled: false, open: false, parentNode: { hidden: false, setAttribute() {} }, classList: { toggle() {} }, attrs: {}, setAttribute(n, v) { o.attrs[n] = String(v); }, removeAttribute(n) { delete o.attrs[n]; }, getAttribute(n) { return n in o.attrs ? o.attrs[n] : null; }, focus() {}, remove() { o.removed = true; }, appendChild() {}, insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; }, getBoundingClientRect: () => ({ top: 0 }), scrollIntoView() {}, scrollTop: 0, scrollLeft: 0 };
    listeners(o);
    o.addEventListener = (t, f) => { (o.l[t] = o.l[t] || []).push(f); };
    o.fire = (t, e) => (o.l[t] || []).forEach((f) => f(e));
    // as in browsers: showing an open dialog throws (the unlock dialog: the quiz draws its own anew each time), closing a
    // closed one does nothing, and the close event comes later
    o.showModal = () => { if (o.open && id === "dialog") throw new Error("InvalidStateError"); o.open = true; };
    o.close = () => { if (!o.open) return; o.open = false; setImmediate(() => o.fire("close", { target: o })); };
    return o; };
  const root = mk("q"), bar = mk("bar"), back = mk("back"), body = mk("body"), dialogs = [];
  root.contains = (x) => !!x && x !== body; // (Part C, fix round 1: focus on the page's body is outside the quiz)
  // the page focuses and relabels buttons it just drew; the unlock button and the line under it can also be changed in place
  const line = /<p class="q-lead" id="q-unlock-line">([^<]*)<\/p>/, label = /(data-act="unlock">)[^<]*/, firstLead = /<p class="q-lead"[^>]*>[^<]*<\/p>/;
  // BF-9: the page's classes (q-calm: taps on the quiz are paused); a tap is dropped while they are
  body.classList = { on: new Set(), toggle(n, v) { if (v === undefined ? !this.on.has(n) : v) this.on.add(n); else this.on.delete(n); }, contains(n) { return this.on.has(n); } };
  // BF-12: Unlock takes focus (named for whether the page scrolled to it)
  const unlockFocus = { focus(o) { document.activeElement = { name: o && o.preventScroll ? "unlock" : "unlock, scrolled to" }; } };
  // V2 fix round 1: the trip card's photos, which the first view's rule (quiz.js fitFold) sizes; each height set and each measure
  // is logged (w.fold), so a test sees whether the page was laid out (and when it was scrolled, that it wasn't)
  w.fold = [];
  const heroEl = { style: { set height(v) { w.fold.push("height " + v); }, get height() { return ""; }, aspectRatio: "" }, getBoundingClientRect() { w.fold.push("measure"); return { top: 0, bottom: 0, width: 0, height: 0 }; }, contains: () => false };
  root.querySelector = (s) => {
    if (s === ".q-paytrip .q-hero") return /class="q-hero"/.test(root.innerHTML) ? heroEl : null;
    const el = { focus() {}, textContent: "", parentNode: {}, offsetLeft: 0, offsetWidth: 0, clientWidth: 0, style: {}, contains: () => false, getBoundingClientRect: () => ({ top: 0 }), scrollIntoView() {} };
    if (s === ".q-lead") return firstLead.test(root.innerHTML) ? { ...el, remove() { root.innerHTML = root.innerHTML.replace(firstLead, ""); }, set textContent(v) { root.innerHTML = root.innerHTML.replace(firstLead, (m) => m.replace(/>[^<]*</, ">" + v + "<")); } } : null;
    if (s === '[data-act="unlock"]') return label.test(root.innerHTML) ? Object.defineProperty({ ...el, ...unlockFocus }, "textContent", { set(v) { root.innerHTML = root.innerHTML.replace(label, (m, a) => a + v); } }) : null;
    // Part C: a day on the calendar takes focus (named for its date), if it's drawn
    const day = /^\[data-act="day"\]\[data-val="([\d-]+)"\]$/.exec(s);
    if (day) return (document.getElementById("q-cal-months") || { innerHTML: "" }).innerHTML.includes('data-val="' + day[1] + '"') ? { ...el, focus() { document.activeElement = { name: "day " + day[1] }; } } : null;
    return el;
  };
  body.appendChild = (d) => { dialogs.push(d); };
  // the trip view: how often it is drawn
  const tvEl = mk("tv");
  let tvHtml = "";
  w.tvDrawn = 0;
  Object.defineProperty(tvEl, "innerHTML", { get: () => tvHtml, set(v) { tvHtml = v; w.tvDrawn++; } });
  tvEl.querySelector = () => ({ offsetLeft: 0, offsetWidth: 0, offsetHeight: 0, style: {}, getBoundingClientRect: () => ({ top: 0 }), parentNode: { scrollLeft: 0, clientWidth: 0 } }); // (and the open day's panel, kept above the bar on a wide screen)
  const focusable = (d) => {
    let html = "", kids = {};
    // (L-1: a button's words, as drawn until the page changes them, and its classes)
    const kid = (n) => kids[n] || (kids[n] = { name: n, off: false, cls: new Set(), setAttribute() {}, focus() { if (!this.off) document.activeElement = this; }, get disabled() { return this.off; }, set disabled(v) { this.off = v; if (v && document.activeElement === this) document.activeElement = body; },
      get textContent() { return this.words !== undefined ? this.words : (html.match(new RegExp('data-u="' + n + '"[^>]*>([^<]*)<')) || [])[1]; }, set textContent(v) { this.words = v; },
      get classList() { const c = this.cls; return { toggle(x, v) { if (v === undefined ? !c.has(x) : v) c.add(x); else c.delete(x); }, contains: (x) => c.has(x) }; } });
    // a new drawing has new elements: the form's box, and the one in its place while it loads (L-1), are fresh each time, as in a browser
    Object.defineProperty(d, "innerHTML", { get: () => html, set(v) { html = v; if (Object.values(kids).includes(document.activeElement)) document.activeElement = body; kids = {}; delete els["u-checkout"]; delete els["u-loading"]; } });
    const names = () => [...html.matchAll(/data-u="(\w+)"/g)].map((m) => m[1]);
    d.querySelector = (s) => (s === "h2" ? (/<h2/.test(html) ? kid("title") : null) : names().includes((s.match(/data-u="?(\w+)/) || [])[1]) ? kid(s.match(/data-u="?(\w+)/)[1]) : null);
    d.querySelectorAll = () => names().map(kid);
    d.contains = (x) => x === d || Object.values(kids).includes(x);
    d.kid = kid;
    return d;
  };
  const screenHtml = () => root.innerHTML + dialogs.map((d) => d.innerHTML).join("");
  const document = {
    getElementById(id) {
      if (id === "q") return root; if (id === "bar") return bar; if (id === "back") return back;
      if (!screenHtml().includes('id="' + id + '"')) return null;
      if (id === "tv") return tvEl;
      // Part C, fix round 1: drawing the months anew takes the days that were there, so a day that had focus loses it, as in a browser
      if (id === "q-cal-months" && !els[id]) { let h = ""; els[id] = Object.defineProperty(mk(id), "innerHTML", { get: () => h, set(v) { h = v; if (/^day /.test((document.activeElement || {}).name || "")) document.activeElement = body; } }); }
      if (id === "q-unlock-line") return { id, get textContent() { return (root.innerHTML.match(line) || [])[1]; }, set textContent(v) { root.innerHTML = root.innerHTML.replace(line, (m, x) => m.replace(x, v)); }, remove() { root.innerHTML = root.innerHTML.replace(line, ""); } };
      // the sign-up's round 3: the email form behind Continue with email, that button, and the password field's type (its eye), each
      // read from and written to what is drawn, so a test reads the screen
      if (id === "q-mail") return { id, get hidden() { return / id="q-mail"[^>]* hidden>/.test(root.innerHTML); }, set hidden(v) { root.innerHTML = root.innerHTML.replace(/( id="q-mail"[^>]*?)( hidden)?>/, (m, a) => a + (v ? " hidden" : "") + ">"); } };
      if (id === "q-mail-btn") return { id, setAttribute(n, v) { root.innerHTML = root.innerHTML.replace(new RegExp('( id="q-mail-btn"[^>]* ' + n + '=")[^"]*'), "$1" + v); } };
      if (els[id]) return els[id];
      // (w.email: what the email field holds, when a test says)
      els[id] = Object.defineProperty(mk(id), "value", { get: () => (id === "q-email" ? (w.email === undefined ? "a@b.nz" : w.email) : "pw"), set(v) { if (id === "q-pass") w.passSet = v; if (id === "q-email") w.emailSet = v; } }); // (w.passSet, w.emailSet: what the page last put in those fields)
      if (id === "q-pass") Object.assign(Object.defineProperty(els[id], "type", { get: () => (root.innerHTML.match(/id="q-pass" type="(\w+)"/) || [])[1], set(v) { root.innerHTML = root.innerHTML.replace(/(id="q-pass" type=")\w+/, "$1" + v); } }),
        { name: "the password field", selectionStart: 0, selectionEnd: 0, focus() { document.activeElement = els[id]; }, setSelectionRange(a, b) { els[id].selectionStart = a; els[id].selectionEnd = b; } }); // (it takes focus and keeps its caret)
      return els[id];
    },
    createElement(tag) { return tag === "dialog" ? focusable(mk("dialog")) : mk(tag); },
    // (fitFold reads each line's box: none in the stand-in)
    createTreeWalker() { return { nextNode: () => null }; }, createRange() { return { selectNodeContents() {}, getClientRects: () => [] }; },
    activeElement: body,
    querySelector() { return null; }, addEventListener() {}, removeEventListener() {}, body,
    // Stripe.js: w.stripeJsFails, how many requests for it fail; w.holdStripeJs: each arrives (or fails) when the test says (stripeJsGo)
    head: { appendChild(s) { w.scripts = (w.scripts || []).concat(s.src); if (!/stripe/.test(s.src)) return; const fails = w.stripeJsFails > 0 && w.stripeJsFails--, go = () => { if (fails) return s.onerror(); win.Stripe = fakeStripe; s.onload(); }; if (w.holdStripeJs) w.stripeJsGo = go; else setImmediate(go); } },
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
    replaceState(s, t, url) { hist.list[hist.i] = { hash: url === undefined ? hist.list[hist.i].hash : url.includes("#") ? url.slice(url.indexOf("#")) : "", state: s }; },
    go(n) { w.went = (w.went || 0) + 1; if (w.moves === "slow") slow.push(() => travel(n)); else if (w.moves !== "dead") setImmediate(() => travel(n)); },
  };
  const location = {
    get hash() { return hist.list[hist.i].hash; },
    set hash(v) { const was = this.hash; if (v === was) return; push({ hash: v, state: null }); Promise.resolve().then(() => told(was)); },
    replace(v) { const was = this.hash; hist.list[hist.i] = { hash: v, state: null }; Promise.resolve().then(() => told(was)); },
    assign() {}, pathname: "/plan/", search: "", hostname: w.host || "paid-kiwiguide.blacksands.workers.dev", origin: "https://" + (w.host || "paid-kiwiguide.blacksands.workers.dev"),
  };
  const store = { "kg-quiz": JSON.stringify(answers), ...w.store };
  const sessionStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const forms = [];
  // the form's frame loads a moment after it is mounted, as a frame does (a load event on its box: L-1), or when the test says
  // (w.holdFrame: frameLoad). w.heldForms: each held form's release, oldest first
  const fakeStripe = (key) => ({ createEmbeddedCheckoutPage: async (opts) => { if (w.holdForm) await new Promise((r) => { w.releaseForm = r; (w.heldForms = w.heldForms || []).push(r); }); if (w.stripeFails) throw new Error("no form"); const f = { key, secret: await opts.fetchClientSecret(), opts, mounted: false, destroyed: false,
    mount(at) { f.mounted = true; const box = document.getElementById(at.slice(1)), go = () => box.fire("load", { target: { tagName: "IFRAME" } }); if (w.holdFrame) w.frameLoad = go; else setImmediate(go); }, destroy() { f.destroyed = true; } }; forms.push(f); return f; } });
  // w.nav: what the browser says it is (F-1); none by default. w.resized(): the window changes size (F-4)
  // w.ro (an array): the browser has a ResizeObserver, and each one made is kept there ({ cb, els, off }); a test calls cb() as
  // the browser would when an observed box changes size. Without w.ro there is none, as in an old browser
  const RO = function (cb) { const o = { cb, els: [], off: false, observe(el) { o.els.push(el); }, disconnect() { o.off = true; } }; w.ro.push(o); return o; };
  const win = { addEventListener(t, f) { if (t === "hashchange") hashers.push(f); if (t === "popstate") poppers.push(f); if (t === "resize") w.resized = f; }, scrollTo() {}, track: (n, p) => w.events.push([n, p]), KiwiPack: pack, navigator: w.nav, ResizeObserver: w.ro ? RO : undefined };
  // F-4: w.cards, the answer cards on screen, each as tall as its words (natural) when let out, else as the CSS has it (56 to 96px);
  // w.fontsIn(): the web fonts have arrived
  root.querySelectorAll = (s) => (s === ".q-btn" && w.cards) || [];
  document.fonts = { addEventListener(t, f) { if (t === "loadingdone") w.fontsIn = f; } };
  // w.code: the page's code changed for one test (G-2: a trip with no box to show)
  const fn = new Function("window", "document", "location", "history", "sessionStorage", "fetch", "crypto", "matchMedia", "setTimeout", "clearTimeout", "Date", "with (window) {\n" + (w.code ? w.code(CODE) : CODE) + "\n}");
  let uuid = 0;
  // a 1 second timer is the page giving up on a move that never landed: it runs when the test says (timeUp); the rest run at once
  // (a call's time limit, 30 seconds or what is left of 90, never runs by itself)
  // w.clock: no timer runs until the test moves the time (wait). The date only moves when a test moves it (wait, later, and the
  // gap before each press), and a millisecond each time it is read, so a busy machine can't change what a test sees.
  const clock = { now: 0, list: [] }, T0 = Date.now();
  let skew = 0, beat = 0, page = null;
  class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(Clock.now()); } static now() { return T0 + clock.now + skew + ++beat; } }
  const setTimer = (f, ms) => {
    if (w.clock) { const x = { f, at: clock.now + (ms || 0), ms }; clock.list.push(x); return x; }
    if (ms !== 1000 && !(ms > 2000)) return setImmediate(f);
    const x = { f, ms };
    timers.add(x);
    return x;
  };
  const clearTimer = (x) => { const i = clock.list.indexOf(x); if (i >= 0) clock.list.splice(i, 1); else if (!timers.delete(x)) clearImmediate(x); };
  fn(win, document, location, history, sessionStorage, fetchFn, { randomUUID: () => "uuid-" + ++uuid, getRandomValues: (a) => a, subtle: crypto.subtle }, (q) => ({ matches: !!w.wide && q === "(min-width: 1024px)", addEventListener() {} }), setTimer, clearTimer, Clock);

  const btn = (attrs) => ({ getAttribute: (n) => (n in attrs ? attrs[n] : null), focus() {}, classList: { toggle() {} } });
  page = {
    w, root, forms, dialogs, location, hist, back, store, tv: tvEl,
    get ud() { return dialogs[0]; },
    html: () => root.innerHTML,
    text: (id) => (document.getElementById(id) || {}).textContent || "",
    el: (id) => document.getElementById(id),
    udHtml: () => (dialogs[0] ? dialogs[0].innerHTML.replace(/&#39;/g, "'") : ""),
    // a click on a [data-act] button of the quiz (inTv: inside the trip view)
    async click(act, val, inTv) {
      const b = btn({ "data-act": act, "data-val": val === undefined ? null : val });
      root.fire("click", { target: { closest: (s) => (s === "[data-act]" ? b : s === "#tv" ? (inTv ? {} : null) : null) } });
      await tick();
    },
    // a tap inside the trip view that isn't on a button (a photo, a place, a gap)
    async tapTrip() { root.fire("click", { target: { closest: (s) => (s === "#tv" ? tvEl : null) } }); await tick(); },
    // a click on a button of the unlock dialog
    async dlg(action) {
      const b = btn({ "data-u": action });
      if (dialogs[0].innerHTML.includes('data-u="' + action + '"')) dialogs[0].kid(action).focus(); // as a tap does
      dialogs[0].fire("click", { target: { closest: (s) => (s === "[data-u]" ? b : null) } });
      await tick();
    },
    async escape() { const e = { prevented: false, preventDefault() { e.prevented = true; } }; dialogs[0].fire("cancel", e); if (!e.prevented) dialogs[0].close(); await tick(); return e; },
    // an Escape the page can't stop (Chrome's second in a row: a cancel event that can't be prevented, then the close)
    async hardEscape() { dialogs[0].fire("cancel", { preventDefault() {} }); dialogs[0].close(); await tick(); },
    // the browser's own Back (-1), Forward (1), or a jump down its list
    // (a press of its own, a while after the last thing they did; quick: straight after it)
    async move(n) { skew += 600; travel(n); await tick(); },
    async quick(n) { travel(n); await tick(); },
    get calm() { return body.classList.contains("q-calm"); },
    async tap(act, val) { if (page.calm) { w.dropped = (w.dropped || 0) + 1; return; } await page.click(act, val); },
    async tapBack() { if (page.calm) { w.dropped = (w.dropped || 0) + 1; return; } back.fire("click", { detail: 1 }); await tick(); },
    async keyBack() { back.fire("click", { detail: 0 }); await tick(); },
    // Part C, fix round 1: a tap on a quiz button that stays on screen (a month button), named, as a browser makes it: Chrome focuses
    // the button first (focused), Safari and Firefox on macOS don't; the page can give it focus
    async tapButton(act, val, name, focused) {
      const b = { ...btn({ "data-act": act, "data-val": val }), name, focus() { document.activeElement = b; } };
      if (focused) document.activeElement = b;
      root.fire("click", { target: { closest: (s) => (s === "[data-act]" ? b : null) } });
      await tick();
    },
    later(ms) { skew += ms; },
    get focus() { return document.activeElement === body ? "nothing" : document.activeElement.name; },
    // focus leaves what had it (a touch on a button can take it, as can a key on one the stand-in doesn't name)
    blur() { document.activeElement = body; },
    async land() { while (slow.length) { slow.shift()(); await tick(); } },
    async timeUp() { for (const x of [...timers].filter((y) => y.ms === 1000)) { timers.delete(x); x.f(); } await tick(); },
    // moves the clock on, running what falls due on the way
    async wait(ms) {
      const end = clock.now + ms;
      await tick();
      for (let x; (x = clock.list.filter((y) => y.at <= end).sort((a, b) => a.at - b.at)[0]); ) { clock.list.splice(clock.list.indexOf(x), 1); clock.now = Math.max(clock.now, x.at); x.f(); await tick(); }
      clock.now = end;
      await tick();
    },
    // how long each timer still set was set for
    get timers() { return (w.clock ? clock.list : [...timers]).filter((x) => !x.net).map((x) => x.ms); },
    async go(step) { skew += 600; location.hash = "#" + STEPS.indexOf(step); await tick(); },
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
        else if (name === "into") { await page.click("no"); if (w.clock) await page.wait(300); }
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
  assert.match(p.udHtml(), /paid trip waiting/);
});

test("W13: the unlock saves its own trip, not whichever is on screen", async () => {
  const p = boot(ANSWERS("christchurch", "christchurch", 2), { paidTrips: 1 });
  await p.signIn();
  await p.pick(BUILT);
  await p.click("unlock");
  await p.dlg("go");
  assert.deepEqual(p.w.saves.map((s) => s.title), [built(ANSWERS("christchurch", "christchurch", 2), BUILT).label]); // (G-1: its route's name)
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
  assert.deepEqual([items(p.udHtml()).map((x) => x.name), /Unlock for \$25\.00/.test(p.udHtml())], [includedFor({ offer: "premium" }, data.templates.length).map((x) => x.name), true], "read again: this trip needs premium, priced as such");
  assert.deepEqual([p.w.checkouts, p.forms.length], [1, 1]);
  await p.dlg("later");
  await p.pick(BUILT4); // and the built trip the payment was for unlocks with no price
  await p.click("unlock");
  assert.match(p.udHtml(), /You've paid for a trip that isn't saved yet/);
  assert.ok(!/Unlock for/.test(p.udHtml()));
  await p.dlg("go");
  assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts, purchases(p)], [1, 1, 1, 1]);
});

test("W14 (Part H, H-2): form mounted, Not now (or Escape), Unlock again for the same product: the server is asked again, and its new session is mounted, never the old one", async () => {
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
    assert.equal(p.w.checkouts, 2, how + ": asked again");
    assert.equal(p.forms.length, 2);
    assert.equal(p.forms[1].secret, "cs_2", "the new session's secret");
    assert.deepEqual(p.w.saves, [], "nothing saved by closing a form");
  }
});

test("W14 (Part H, H-2): a payment finished in the form of a second Unlock unlocks the trip; purchase is counted once, for its own session", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay");
  await p.dlg("later");
  await p.click("unlock");
  await p.dlg("pay");
  assert.deepEqual(p.forms.map((f) => f.secret), ["cs_1", "cs_2"], "a new session, mounted");
  p.w.paidTrips = 1;
  await p.complete();
  assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts, purchases(p)], [1, 1, 2, 1]);
  assert.equal(p.w.events.find((e) => e[0] === "purchase")[1].transaction_id, "sess_2");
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
  assert.ok(!p.html().includes("Unlock this trip</button>"));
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
  assert.deepEqual(items(p.udHtml()).map((x) => x.name), includedFor({ offer: "trip", bundle: true }, data.templates.length).map((x) => x.name), "the bundle's list (its trip and Premium), not premium's");
  assert.match(p.udHtml(), /\$20\.00/);
  await p.dlg("pay");
  assert.deepEqual(p.w.checkoutOffers, ["premium", "trip"]);
  assert.deepEqual(p.forms.map((f) => f.secret), ["cs_1", "cs_2"], "the premium session was mounted once, the new one is the trip's");
});

test("W15: the same product on another built trip, the account has a trip: Replace or Keep comes before any checkout; Keep mounts nothing (Part H: Replace, then pay, asks the server again)", async () => {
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
      assert.deepEqual([p.forms.length, p.w.checkouts], [2, 2]);
      assert.equal(p.forms[1].secret, "cs_2");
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

test("W15 (Part H, fix round 1, M4): a second Unlock's form that won't open says so in the owner's words, and never what was charged", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay");
  await p.dlg("later");
  await p.click("unlock");
  p.w.stripeFails = true; // the form can't open
  await p.dlg("pay");
  assert.ok(!/charged/.test(p.udHtml() + p.text("u-err")));
  assert.equal(p.text("u-err"), "The payment form didn't open. Go back to your trip and tap Unlock again.");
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
  const p = boot({ ...CHRIST_QT(), season: "summer", month: months[0], date: "unsure" }, { paidTrips: 1, overlapMonth: first.slice(0, 7) });
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("go");
  assert.match(p.udHtml(), /overlap/);
  await p.dlg("close");
  await p.go("month");
  await p.click("month", months[1].month + "-" + months[1].year);
  await p.click("dates", "unsure"); // (Part C: the calendar comes after the month, and a new month clears its answer)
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

test("W18 (Part H, H-2): another product's price shown over an opened record, then Not now: the first product's next pay tap asks the server again, and mounts its new session", async () => {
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
  assert.deepEqual(p.w.checkoutOffers, ["premium", "premium"], "asked again for premium");
  assert.equal(p.forms[1].secret, "cs_2");
});

test("W18: a payment dialog closed without a cancel event is Not now: the next Unlock works (Part H, H-2: its pay tap asks the server again, so a form's session is never mounted twice)", async () => {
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
    assert.equal(p.w.checkouts, at === "form" ? 2 : 1, at + ": one checkout for each pay tap");
    assert.equal(p.forms[p.forms.length - 1].secret, at === "form" ? "cs_2" : "cs_1");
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
// What's included, each name with its line (G-4's How it works comes after it, in the same shape: left out)
const items = (h) => [...(h.match(/<ul class="q-inc"[^]*?<\/ul>/) || [""])[0].matchAll(/<b>([^<]*)<\/b> ([^<]*)<\/span><\/li>/g)].map((m) => ({ name: m[1], line: m[2] }));
// what only the selling page has (G-3's trip and G-4's How it works too)
const LIST = /What's included|q-inc|How it works|q-paytrip|q-more|One payment|q-pay-bar|data-u="pay"|\$\d/; // (q-more: the long page's days, app screen and questions)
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

// (the paywall's round 4, owner 2026-12-03: the line under the trip is the same for every offer; each offer's own note leads into its list;
// the long page's days, the app's screen and the questions; Back to your trip is the band's round X, named as before)
test("B-1, B-2: selling is a page: Back to your trip on top, then the title, the trip, its line and the whole list, then the long page's parts, then the bar; each offer has its own items; the price is on the button only", async () => {
  for (const [what, w0, key, sold, note] of [
    ["a built trip without Premium", {}, BUILT4, { offer: "trip", bundle: true }, "You also get all of this in the app:"],
    ["a built trip with Premium", { premium: true }, BUILT4, { offer: "trip", bundle: false }, "Your account has Premium already, so you pay for this trip only."],
    ["a hand-checked trip", {}, HAND, { offer: "premium" }, "You also get all of this in the app:"],
  ]) {
    const p = await atTrip(w0, key);
    await p.click("unlock");
    assert.ok(isPage(p), what + ": a page");
    const [top, body, bar, ...rest] = tops(p.udHtml());
    assert.deepEqual(rest, [], what + ": the bar is the last thing on the page, in nothing else");
    assert.match(top, /^<div class="q-top"><button type="button" class="q-up" data-u="back" aria-label="Back to your trip">.*<span>Back to your trip<\/span><svg class="q-x" [^]*<\/button><\/div>$/);
    // (G-3: their trip between the title and the line; then What's included, with the offer's own note; G-4: How it works after the list)
    assert.ok(body.startsWith('<div class="q-body"><h2 id="u-h">Unlock this trip</h2>' + payCard(body) + "<p>" + PAID + "</p><h3>What's included</h3>" + '<p class="q-inc-note">' + note + '</p><ul class="q-inc" role="list"><li>'), what + ": " + body.slice(0, 400));
    assert.deepEqual(payTrip(body), { name: text(built(CHRIST_QT(), key).label).replace(/&#39;/g, "'"), line: "Christchurch → Queenstown 4 days", photos: 3 }, what + ": its trip");
    const at = ["</li></ul>" + DAYS_PART, SHOTS_PART, HOW_IT_WORKS, FAQ_PART].map((x) => body.indexOf(x));
    assert.ok(at.every((x, i) => x > 0 && (!i || x > at[i - 1])), what + ": the list, its days, the app, How it works, then the questions: " + at);
    assert.ok(body.endsWith("</details></div></section></div>"), what + ": the questions end the part that scrolls");
    assert.deepEqual(items(body), includedFor(sold, data.templates.length), what + ": every name with its own line");
    assert.match(bar, /^<div class="q-pay-bar"><p class="q-error" id="u-err" role="alert"><\/p><div class="q-actions q-stack"><button type="button" class="q-cta" data-u="pay">Unlock for \$\d+\.00<\/button><p class="q-once"><b>One payment\. No subscription\.<\/b> <span class="q-secure">Paid via Stripe\.<\/span> <a href="\/terms\/" target="_blank" rel="noopener">Terms<\/a><\/p><button type="button" class="q-again" data-u="later">Not now<\/button><\/div><\/div>$/, what + ": the error, the button, the caption directly under it (One payment, Paid via Stripe, then Terms), Not now");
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
    assert.deepEqual([t.length, /Back to your trip/.test(t[0]), t[1].startsWith('<div class="q-body"><h2 id="u-h">Unlock this trip</h2>')], [2, true, true]);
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
  assert.ok(isPopup(p) && /We couldn’t reach the payment service/.test(p.udHtml()));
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

test("B-4: the form open, loaded or still loading: every way out ends it as Not now does, and the next Unlock asks the server again (Part H, H-2)", async () => {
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
    assert.deepEqual([p.w.checkouts, p.forms.length, p.forms[1].secret, p.forms[1].mounted], [2, 2, "cs_2", true], what + ": its own new session");
    p.w.paidTrips = 1;
    await p.complete();
    assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts, purchases(p)], [1, 1, 2, 1], what + ": and the payment isn't lost");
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
    assert.deepEqual([p.w.checkouts, p.forms[1].secret], [2, "cs_2"], how + ": the next Unlock asks again (Part H, H-2), and mounts what it gets");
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
    assert.ok(isPage(p) && /We couldn’t reach the payment service\. Nothing was saved\./.test(p.udHtml()), how);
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
    assert.match(p.html(), /Unlock this trip/);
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
    assert.ok(isPage(p) && /You have a paid trip waiting on your account/.test(p.udHtml()), how);
    assert.doesNotMatch(p.udHtml(), LIST);
    await leave(p);
    assert.deepEqual([p.ud.open, p.hist.i], [false, 3], how + " closes it");
    assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts], [0, 0, 1]);
  }
});

// the words of the dialog's error line (a pop-up's or a page's), or the start of the dialog when there is none
const alertText = (p) => (/<p class="q-error"[^>]*role="alert">([^<]*)<\/p>/.exec(p.udHtml()) || [, p.udHtml().slice(0, 300)])[1];
// M8: that refusal says what the account has and what it unlocks, never that it unlocks "the trip on screen", which may be
// the other kind (a paid trip unlocks a custom trip, Premium a suggested one) or need nothing bought
test("M8: the refusal while another trip is on screen: a paid trip is for a custom trip, Premium for a suggested one, and with nothing bought it only says the trip changed", async () => {
  const TRIP = "You have a paid trip waiting on your account. Close this and use it to unlock a custom trip.";
  const PREMIUM = "Your payment went through and Premium will show on your account shortly. Close this and use it to unlock a suggested trip.";
  const CHANGED = "The trip on screen has changed. Close this and try again.";
  const cases = {
    "a custom trip bought, a suggested trip on screen": [BUILT4, {}, async (p) => { await p.click("unlock"); await p.dlg("pay"); await p.click("pick", HAND); await p.complete(); }, TRIP],
    "Premium bought, a custom trip on screen": [HAND, {}, async (p) => { await p.click("unlock"); await p.dlg("pay"); await p.click("pick", BUILT4); await p.complete(); }, PREMIUM],
    "a paid trip left on the account, a suggested trip on screen": [BUILT4, { paidTrips: 1 }, async (p) => { await p.click("unlock"); await p.click("pick", HAND); await p.dlg("go"); }, TRIP],
    // Premium owned: a suggested trip saves with nothing bought; its save fails, the trip behind changes, then Try again
    "nothing bought (Premium owned), a custom trip on screen": [HAND, { premium: true, saveFails: true }, async (p) => { await p.click("unlock"); assert.match(p.udHtml(), /data-u="retry"/); p.w.saveFails = false; await p.click("pick", BUILT4); await p.dlg("retry"); }, CHANGED],
  };
  for (const [what, [from, w0, run, want]] of Object.entries(cases)) {
    const p = await atTrip(w0, from);
    await run(p);
    assert.equal(alertText(p), want, what);
    assert.ok(p.w.saves.every((s) => !s.ok) && p.w.spends.length === 0, what + ": nothing saved, nothing spent");
    assert.match(p.udHtml(), /data-u="close"/, what + ": Close");
  }
});

// After that refusal, Close, then back to the trip that was paid for: its Unlock picks its unlock up again, as Try again would
// have done had the trip stayed on screen (again: a payment made here that hasn't shown is asked about first). Before, the
// kept unlock had nothing to run, so the tap did nothing.
test("the refusal, Close, back to the trip paid for, Unlock: it goes on and saves that trip, once", async () => {
  const cases = {
    "a custom trip bought": [BUILT4, HAND, {}, async (p) => { await p.dlg("pay"); await p.click("pick", HAND); await p.complete(); }, (w) => { w.paidTrips = 1; }, null, { spends: 1, checkouts: 1 }],
    "Premium bought": [HAND, BUILT4, {}, async (p) => { await p.dlg("pay"); await p.click("pick", BUILT4); await p.complete(); }, (w) => { w.premium = true; }, null, { spends: 0, checkouts: 1 }],
    // (its Unlock asks again, as the first one did: the no-charge screen, then its button)
    "a paid trip left on the account": [BUILT4, HAND, { paidTrips: 1 }, async (p) => { await p.click("pick", HAND); await p.dlg("go"); }, () => {}, async (p) => { assert.match(p.udHtml(), /You've paid for a trip that isn't saved yet/); await p.dlg("go"); await tick(60); }, { spends: 1, checkouts: 0 }],
  };
  for (const [what, [from, to, w0, run, lands, then, want]] of Object.entries(cases)) {
    const p = await atTrip(w0, from);
    await p.click("unlock");
    await run(p);
    assert.match(alertText(p), /^(You have a paid trip waiting|Your payment went through and Premium)/, what + ": refused, " + to + " on screen");
    await p.dlg("close");
    await tick(40);
    await p.click("pick", from);
    lands(p.w); // the webhook has landed
    await p.click("unlock");
    await tick(60);
    if (then) await then(p);
    assert.ok(savedNow(p), what + ": saved (" + (p.ud && p.ud.open ? alertText(p) : p.html().slice(0, 120)) + ")");
    assert.deepEqual([p.w.saves.filter((s) => s.ok).map((s) => s.title), p.w.spends.length, p.w.checkouts],
      [[built(CHRIST_QT(), from).label], want.spends, want.checkouts], what + ": the trip paid for, saved once");
  }
  // the grant hasn't shown yet: the page says so and offers Try again, as on the trip's own page
  const p = await atTrip({}, BUILT4);
  await p.click("unlock");
  await p.dlg("pay");
  await p.click("pick", HAND);
  await p.complete();
  await p.dlg("close");
  await tick(40);
  await p.click("pick", BUILT4);
  p.w.answer = { "POST COMMERCE/checkout": () => res(503, { ok: false, error: "grant_pending" }) };
  await p.click("unlock");
  await tick(60);
  assert.equal(alertText(p), "Your payment went through and will show on your account shortly. Try again in a moment.");
  assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts], [0, 0, 1], "nothing saved or bought yet");
});

// M8: Unlock reads the account's trips first (Replace or Keep); when that read fails the message names the trips, not the payment service
test("M8: the trip list can't be read as Unlock starts: the message says so, Try again reads it again; the payment service failing keeps its own message", async () => {
  for (const [how, fail] of [["an error answer", (p) => { p.w.answer = { "GET TRIPS": () => res(500, {}) }; }], ["no signal", (p) => { p.w.hangs.push({ on: "GET TRIPS", when: "lost" }); }]]) {
    const p = await atTrip({});
    fail(p);
    await p.click("unlock");
    assert.ok(isPopup(p), how);
    assert.equal(alertText(p), "We couldn’t check your saved trips. Nothing was saved.", how);
    assert.doesNotMatch(p.udHtml(), /payment service/, how);
    assert.deepEqual([p.w.calls.filter((c) => c.startsWith("GET COMMERCE")), p.w.checkouts], [[], 0], how + ": the payment service wasn't asked");
    p.w.answer = null;
    await p.dlg("retry");
    assert.ok(isPage(p) && /data-u="pay"/.test(p.udHtml()), how + ": Try again reads the list, then the price page");
  }
  const p = await atTrip({ entFails: true });
  await p.click("unlock");
  assert.equal(alertText(p), "We couldn’t reach the payment service. Nothing was saved.", "the list was read; the account's purchases weren't");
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
    p.later(600); // a press of its own (BF-3), with the step still to land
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
  assert.match(p.html(), /Create your account/);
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

// Currencies (Task 5): the visitor's country changed between the price and the payment (wifi to roaming, a VPN switched on), so
// the service would now charge in another currency. It refuses a checkout asked for in the old one (409 price_changed); asked with
// no currency (an old page) it sells in its own pick, which is what this test's service does too.
test("currencies: a checkout the service refuses with 409 price_changed reads /offers once more and shows the new price; no form opens in a currency other than the one on the button", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for \$20\.00/);
  const now = { productId: "prod_bundle", priceCents: 1999, currency: "AUD" }, sent = [];
  p.w.answer = {
    "GET COMMERCE/offers": () => res(200, { ok: true, data: { premium: { productId: "prod_premium", priceCents: 2499, currency: "AUD" }, trip: now, paidTrips: 0 } }),
    "POST COMMERCE/checkout": (opts) => {
      const b = JSON.parse(opts.body);
      sent.push(b);
      return b.currency && b.currency !== now.currency ? res(409, { ok: false, error: "price_changed" }) : res(200, { ok: true, data: { clientSecret: "cs_aud", sessionId: "sess_aud" } });
    },
  };
  const offersRead = () => p.w.calls.filter((c) => c === "GET COMMERCE/offers").length, before = offersRead();
  await p.dlg("pay");
  await tick(20);
  assert.deepEqual(sent, [{ offer: "trip", currency: "nzd", shownCents: 2000 }], "asked for in the currency, and at the amount, the button showed");
  assert.equal(offersRead(), before + 1, "the price is read again, once");
  assert.ok(isPage(p));
  assert.match(p.udHtml(), /Unlock for A\$19\.99/);
  assert.doesNotMatch(p.udHtml(), /\$20\.00/, "the old price is gone");
  assert.equal(p.forms.length, 0, "nothing was mounted");
  // their own next tap pays in the currency the button shows now
  await p.dlg("pay");
  await tick(20);
  assert.deepEqual(sent[1], { offer: "trip", currency: "AUD", shownCents: 1999 });
  assert.deepEqual(p.forms.map((f) => [f.secret, f.mounted]), [["cs_aud", true]]);
  assert.equal(offersRead(), before + 1, "and the price isn't read again");
});

// Final review F2: the amount alone changed between the price and the payment (the web discount switched on or off, a price
// edited). The service refuses a checkout asked for at the old amount (409 price_changed); asked with no amount (an old page) it
// sells at its own, which is what this test's service does too.
test("currencies: the amount alone changed (409 price_changed, the same currency): /offers is read once more and the new price is on the button; no form opens at a price other than the button's", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for \$20\.00/);
  const now = offer("prod_bundle", 1600), sent = [];
  p.w.answer = {
    "GET COMMERCE/offers": () => res(200, { ok: true, data: { premium: offer("prod_premium", 2500), trip: now, paidTrips: 0 } }),
    "POST COMMERCE/checkout": (opts) => {
      const b = JSON.parse(opts.body);
      sent.push(b);
      return b.shownCents && b.shownCents !== now.priceCents ? res(409, { ok: false, error: "price_changed" }) : res(200, { ok: true, data: { clientSecret: "cs_now", sessionId: "sess_now" } });
    },
  };
  const offersRead = () => p.w.calls.filter((c) => c === "GET COMMERCE/offers").length, before = offersRead();
  await p.dlg("pay");
  await tick(20);
  assert.deepEqual(sent, [{ offer: "trip", currency: "nzd", shownCents: 2000 }], "asked for at the amount the button showed");
  assert.equal(offersRead(), before + 1, "the price is read again, once");
  assert.ok(isPage(p));
  assert.match(p.udHtml(), /Unlock for \$16\.00/);
  assert.doesNotMatch(p.udHtml(), /\$20\.00/, "the old price is gone");
  assert.equal(p.forms.length, 0, "nothing was mounted");
  // their own next tap pays the amount the button shows now
  await p.dlg("pay");
  await tick(20);
  assert.deepEqual(sent[1], { offer: "trip", currency: "nzd", shownCents: 1600 });
  assert.deepEqual(p.forms.map((f) => [f.secret, f.mounted]), [["cs_now", true]]);
  assert.equal(offersRead(), before + 1, "and the price isn't read again");
});

// Task 5b (the owner, 2026-12-13): after a 409 price_changed, the page the re-check draws says why its price changed, in the line
// above its button (u-err), until the next pay tap. Set up as the two tests above.
const MOVED = "The price is now in another currency because you’re connecting from a different country.";
const REPRICED = "The price changed while this page was open. This is the price now.";
test("currencies (Task 5b): the currency changed (409 price_changed): the line above the button says why, the new price is on the button, and the next pay tap clears the line", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for \$20\.00/);
  const now = { productId: "prod_bundle", priceCents: 1999, currency: "AUD" };
  p.w.answer = {
    "GET COMMERCE/offers": () => res(200, { ok: true, data: { premium: { productId: "prod_premium", priceCents: 2499, currency: "AUD" }, trip: now, paidTrips: 0 } }),
    "POST COMMERCE/checkout": (opts) => (JSON.parse(opts.body).currency !== now.currency ? res(409, { ok: false, error: "price_changed" }) : res(200, { ok: true, data: { clientSecret: "cs_aud", sessionId: "sess_aud" } })),
  };
  await p.dlg("pay");
  await tick(20);
  assert.match(p.udHtml(), /Unlock for A\$19\.99/);
  assert.equal(p.text("u-err"), MOVED);
  await p.dlg("pay");
  await tick(20);
  assert.deepEqual(p.forms.map((f) => [f.secret, f.mounted]), [["cs_aud", true]]);
  assert.equal(p.text("u-err"), "", "gone with the next pay tap");
});

test("currencies (Task 5b): the amount alone changed (409 price_changed, the same currency): the line above the button says the price changed while the page was open, with the new price on the button", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for \$20\.00/);
  const now = offer("prod_bundle", 1600);
  p.w.answer = {
    "GET COMMERCE/offers": () => res(200, { ok: true, data: { premium: offer("prod_premium", 2500), trip: now, paidTrips: 0 } }),
    "POST COMMERCE/checkout": (opts) => (JSON.parse(opts.body).shownCents !== now.priceCents ? res(409, { ok: false, error: "price_changed" }) : res(200, { ok: true, data: { clientSecret: "cs_now", sessionId: "sess_now" } })),
  };
  await p.dlg("pay");
  await tick(20);
  assert.match(p.udHtml(), /Unlock for \$16\.00/);
  assert.equal(p.text("u-err"), REPRICED);
});

test("currencies (Task 5b): no line after any other 409 (a paid trip or Premium arrived), nor after a price_changed whose re-check brings the same price or nothing to pay", async () => {
  const priceChanged = { "POST COMMERCE/checkout": () => res(409, { ok: false, error: "price_changed" }) };
  for (const [what, w, shows] of [
    ["another 409 (has_paid_trip): a paid trip arrived", { paidTrips: 1 }, /You've paid for a trip that isn't saved yet/],
    ["another 409 (owned): Premium landed on the account during the settle, and the price on the button changed with it", { answer: { "POST COMMERCE/checkout": () => res(409, { ok: false, error: "owned" }) }, premium: true }, /Unlock for \$15\.00/],
    ["price_changed, and the account now has a paid trip", { answer: priceChanged, paidTrips: 1 }, /You've paid for a trip that isn't saved yet/],
    ["price_changed, and the same price comes back", { answer: priceChanged }, /Unlock for \$20\.00/],
  ]) {
    const p = await atTrip({});
    await p.click("unlock");
    assert.match(p.udHtml(), /Unlock for \$20\.00/, what);
    Object.assign(p.w, w);
    await p.dlg("pay");
    await tick(20);
    assert.match(p.udHtml(), shows, what);
    assert.equal(p.text("u-err"), "", what + ": no line");
    assert.equal(p.forms.length, 0, what + ": nothing was mounted");
  }
});

// R40 (kept as built): Premium arrived and the service answers 409 price_changed: the trip-alone price comes with the amount sentence
test("currencies (Task 5b, R40): Premium arrived and the checkout is answered 409 price_changed: the trip-alone price is on the button, with the amount sentence", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for \$20\.00/);
  p.w.premium = true;
  p.w.answer = { "POST COMMERCE/checkout": () => res(409, { ok: false, error: "price_changed" }) };
  await p.dlg("pay");
  await tick(20);
  assert.match(p.udHtml(), /Unlock for \$15\.00/);
  assert.equal(p.text("u-err"), REPRICED);
  assert.equal(p.forms.length, 0, "nothing was mounted");
});

// R39: a re-check that fails leaves them on the same unlock: after Try again the new price still comes with its reason
test("currencies (Task 5b, R39): price_changed, the re-check fails, then Try again: the new price is on the button and the reason line shows", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for \$20\.00/);
  const now = { productId: "prod_bundle", priceCents: 1999, currency: "AUD" };
  p.w.answer = {
    "GET COMMERCE/offers": () => res(200, { ok: true, data: { premium: { productId: "prod_premium", priceCents: 2499, currency: "AUD" }, trip: now, paidTrips: 0 } }),
    "POST COMMERCE/checkout": (opts) => (JSON.parse(opts.body).currency !== now.currency ? res(409, { ok: false, error: "price_changed" }) : res(200, { ok: true, data: { clientSecret: "cs_aud", sessionId: "sess_aud" } })),
  };
  p.w.entFails = true; // the re-check can't read the account
  await p.dlg("pay");
  await tick(20);
  assert.equal(alertText(p), "We couldn’t reach the payment service. Nothing was saved.");
  assert.match(p.udHtml(), /data-u="retry"/);
  p.w.entFails = false;
  await p.dlg("retry");
  await tick(20);
  assert.match(p.udHtml(), /Unlock for A\$19\.99/);
  assert.equal(p.text("u-err"), MOVED);
  assert.equal(p.forms.length, 0, "nothing was mounted");
});

// R39: the refused offer is the unlock's, taken and cleared when a re-check completes; so the old price is forgotten once its
// line has shown, and a new unlock remembers nothing
test("currencies (Task 5b, R39): after the amount sentence, Premium lands and the next pay tap is answered 409 owned: the trip-alone price is on the button, and no line", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for \$20\.00/);
  const now = offer("prod_bundle", 1600);
  p.w.answer = {
    "GET COMMERCE/offers": () => res(200, { ok: true, data: { premium: offer("prod_premium", 2500), trip: now, paidTrips: 0 } }),
    "POST COMMERCE/checkout": (opts) => (JSON.parse(opts.body).shownCents !== now.priceCents ? res(409, { ok: false, error: "price_changed" }) : res(200, { ok: true, data: { clientSecret: "cs_now", sessionId: "sess_now" } })),
  };
  await p.dlg("pay");
  await tick(20);
  assert.match(p.udHtml(), /Unlock for \$16\.00/);
  assert.equal(p.text("u-err"), REPRICED);
  p.w.premium = true;
  p.w.answer = { "POST COMMERCE/checkout": () => res(409, { ok: false, error: "owned" }) };
  await p.dlg("pay");
  await tick(20);
  assert.match(p.udHtml(), /Unlock for \$15\.00/);
  assert.equal(p.text("u-err"), "", "the price refused before is forgotten");
  assert.equal(p.forms.length, 0, "nothing was mounted");
});

test("currencies (Task 5b, R39): price_changed, the re-check fails, then Not now and Unlock again: the new price is on the button, with no line", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  assert.match(p.udHtml(), /Unlock for \$20\.00/);
  const now = { productId: "prod_bundle", priceCents: 1999, currency: "AUD" };
  p.w.answer = {
    "GET COMMERCE/offers": () => res(200, { ok: true, data: { premium: { productId: "prod_premium", priceCents: 2499, currency: "AUD" }, trip: now, paidTrips: 0 } }),
    "POST COMMERCE/checkout": (opts) => (JSON.parse(opts.body).currency !== now.currency ? res(409, { ok: false, error: "price_changed" }) : res(200, { ok: true, data: { clientSecret: "cs_aud", sessionId: "sess_aud" } })),
  };
  p.w.entFails = true; // the re-check can't read the account
  await p.dlg("pay");
  await tick(20);
  assert.match(p.udHtml(), /data-u="retry"/);
  await p.dlg("later"); // Not now: this unlock ends
  p.w.entFails = false;
  await p.click("unlock"); // a new unlock
  await tick(20);
  assert.match(p.udHtml(), /Unlock for A\$19\.99/);
  assert.equal(p.text("u-err"), "", "a new unlock remembers nothing");
  assert.equal(p.forms.length, 0, "nothing was mounted");
});

test("B-5: a form that fails to load after its page was left says nothing on the next trip's page", async () => {
  const p = await atTrip({ holdForm: true });
  await p.click("unlock");
  await p.dlg("pay");
  await p.dlg("later");
  await p.pick(HAND);
  await p.click("unlock");
  assert.deepEqual([items(p.udHtml())[0].name, /Unlock for \$25\.00/.test(p.udHtml())], ["Every place in the guide", true], "the hand-checked trip's own page: Premium");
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
  "hand-checked: form, Escape, again, pay": { // (Part H, H-2: every Unlock asks the server, so the second pay tap makes its own checkout, counted once for its unlock)
    calls: "GET TRIPS, GET entitlements, GET offers, POST checkout, GET TRIPS, GET entitlements, GET offers, POST checkout",
    bought: "premium,premium",
    saves: "",
    spends: 0,
    events: [
      "paywall_shown",
      "begin_checkout {\"value\":25,\"currency\":\"nzd\"}",
      "paywall_shown",
      "begin_checkout {\"value\":25,\"currency\":\"nzd\"}"
    ],
    forms: "cs_1 mounted destroyed,cs_2 mounted",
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
    stripe: 1, // L-2: Stripe.js is asked for as the paywall opens to sell something (it was on the pay tap: 0)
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
const UNLOCK = "Unlock this trip", OWNED = "Save and open in the app"; // (sentence case: the paywall's round 4)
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
test("account read: A's late Premium answer, B's button: still Unlock this trip, and it opens B's own price", async () => {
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

// ---- The whole trip shows before it's unlocked ----
// The line under the trip's button, in its bar (the trip page's round 3, owner 2026-12-03): what saving or unlocking adds, for what the
// account is known to have (quiz.js UNLOCK_LINE, unlockLine). A built trip's account is read only at Unlock (a hand-checked trip's
// as it is shown), so until then a built trip has the line that is true whatever the account has (TRIP_LINE).
const MORE_LINE = "Save it, change anything and get every place in the guide."; // a hand-checked trip (Premium unlocks it), or a built trip's bundle (Premium in it)
const TRIP_LINE = "Save it to Trips and change anything."; // a built trip alone: the account has Premium, or it isn't read yet
const CREDIT_LINE = "Save it at no charge. You’ve already paid for a trip.";
const FREE_LINE = "This trip is free.";
const HAND21 = "south-island-in-21-days-from-christchurch", BUILT21 = "built-christchurch-21-loop";
const CHCH = (days, more) => ({ ...ANSWERS("christchurch", "christchurch", days), ...more });
const withFree = (...keys) => ({ ...data, templates: data.templates.map((t) => (keys.includes(t.key) ? { ...t, free: true } : t)) });
const line = (p) => (p.html().match(/<p class="q-lead" id="q-unlock-line">([^<]*)<\/p>/) || [])[1];
const OWNED_LINE = "Included with your Premium and yours to change.";
const acts = (p) => p.html().match(/<p class="q-act">.*?<\/p>/g) || [];
// what the trip view shows: which view is on, the day that's open, and all of it
const view = (p) => ({ cls: p.tv.className, html: p.tv.innerHTML });
const openDay = (p) => [/tv-on-days/.test(p.tv.className) ? "days" : "trip", (p.tv.innerHTML.match(/data-act="tv-tab" data-val="(\d+)" aria-pressed="true"/) || [])[1]];
async function shown(answers, key, w0) {
  const p = boot(answers, w0);
  await p.signIn();
  await p.pick(key);
  await tick(20);
  return p;
}
// the trip as the builder makes it, for what each day should show (read apart from the page)
const built = (answers, key) => req("../public/plan/builder.js").buildTrips(data, pack, answers).find((t) => t.key === key);
const text = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
// the trip's own actions, as a tap (or Enter or Space) on each of its buttons sends them, and a tap on no button at all
async function browse(p, days, each) {
  const go = async (act, val) => { await p.click(act, val, true); if (each) each(act + " " + val); };
  await go("tv-view", "days");
  for (let i = 0; i < days; i++) await go("tv-tab", String(i));
  await go("tv-view", "trip");
  for (let i = days - 1; i >= 0; i--) { await go("tv-day", String(i)); await go("tv-view", "trip"); }
  await p.tapTrip();
  if (each) each("a tap on no button");
}

test("E-1: a trip still to unlock shows exactly what the same trip shows free: the switch, every tab, every day and the activity lines, on a phone and a wide screen", async () => {
  const rest = (p) => p.html().replace(/<p class="q-lead"[^>]*>[^<]*<\/p>/, "").replace(/data-act="(save|unlock)">[^<]*</, "><");
  for (const [key, answers, days] of [[HAND, CHRIST_QT(), 4], [HAND21, CHCH(21, { activities: ["hot-pools", "stargazing"] }), 21], ["two-days-in-christchurch", CHCH(2), 2], ["south-island-in-7-days-from-christchurch", { ...ANSWERS("christchurch", "queenstown", 7), season: "summer", date: "unsure", activities: ["hot-pools", "stargazing"] }, 7]]) {
    for (const wide of [false, true]) {
      const what = key + (wide ? ", wide" : ", phone");
      const all = { ...data, templates: data.templates.map((t) => ({ ...t, free: false })) };
      const lockedTrip = await shown(answers, key, { wide, data: all }), free = await shown(answers, key, { wide, data: withFree(key) });
      assert.deepEqual([line(lockedTrip), line(free)], [MORE_LINE, FREE_LINE], what + ": one is still to unlock, the other is free");
      const seen = { a: [], b: [] };
      seen.a.push(view(lockedTrip));
      seen.b.push(view(free));
      await browse(lockedTrip, days, () => seen.a.push(view(lockedTrip)));
      await browse(free, days, () => seen.b.push(view(free)));
      assert.equal(seen.a.length, 1 + 1 + days + 1 + 2 * days + 1, what + ": every step looked at");
      assert.deepEqual(seen.a, seen.b, what + ": the same at every step");
      assert.ok(new Set(seen.a.map((v) => v.html)).size > days, what + ": and the steps differ from each other");
      assert.deepEqual(acts(lockedTrip), acts(free), what);
      assert.equal(rest(lockedTrip), rest(free), what + ": and the rest of the screen: the season line, the summary and what this route has none of");
      if (answers.activities.length) assert.ok(acts(lockedTrip).length > 0, what + ": with activity lines to compare");
    }
  }
});

test("E-1: built trips of 2, 4 and 21 days, still to unlock: it starts on Trip, with the switch, a tab for every day, every day's places, its long drives and its activity lines", async () => {
  for (const [answers, key, days] of [[CHCH(2), BUILT, 2], [CHRIST_QT(), BUILT4, 4], [CHCH(21, { activities: ["hot-pools", "stargazing"] }), BUILT21, 21]]) {
    for (const wide of [false, true]) {
      const what = key + (wide ? ", wide" : ", phone"), p = await shown(answers, key, { wide }), t = built(answers, key);
      assert.equal(line(p), TRIP_LINE, what + ": still to unlock (the account not read yet)");
      assert.deepEqual([t.days.length, openDay(p)], [days, ["trip", "0"]], what + ": starts on Trip, day 1 open beside it");
      assert.equal((p.tv.innerHTML.match(/data-act="tv-view"/g) || []).length, 2, what + ": Trip | Days");
      assert.equal((p.tv.innerHTML.match(/data-act="tv-tab"/g) || []).length, days, what + ": a tab for every day");
      assert.equal((p.tv.innerHTML.match(/data-act="tv-day"/g) || []).length, days, what + ": a row for every day");
      assert.doesNotMatch(p.tv.className, /locked/);
      let drives = 0;
      for (let i = 0; i < days; i++) {
        await p.click("tv-tab", String(i), true);
        const day = p.tv.innerHTML.slice(p.tv.innerHTML.indexOf('class="tv-head"'));
        for (const it of t.days[i].items) assert.ok(day.includes(text(it.siteName)), what + ", day " + (i + 1) + ": " + it.siteName);
        assert.equal(/Long drive\./.test(day), !!t.days[i].overLimit, what + ", day " + (i + 1) + ": its long drive");
        if (t.days[i].overLimit) drives++;
      }
      if (days === 21) {
        assert.ok(drives > 0, what + ": has a long drive to show");
        assert.ok(acts(p).length > 0 && acts(p).every((a) => /\(Day \d+\)/.test(a)), what + ": where each activity is, with its day");
      }
    }
  }
});

test("E-2: browsing a trip still to unlock, by every action it has, opens nothing, asks for nothing and sends no event; only Unlock opens the page, once", async () => {
  for (const [answers, key, days, w0] of [[CHCH(2), BUILT, 2, {}], [CHRIST_QT(), BUILT4, 4, { premium: true }], [CHRIST_QT(), HAND, 4, {}], [CHRIST_QT(), BUILT4, 4, { paidTrips: 1 }], [CHCH(21), BUILT21, 21, {}]]) {
    for (const wide of [false, true]) {
      const p = await shown(answers, key, { wide, ...w0 }), calls = p.w.calls.length, events = p.w.events.length;
      let n = 0;
      await browse(p, days, (what) => {
        n++;
        assert.deepEqual([!!p.ud, p.w.calls.length, p.w.events.length], [false, calls, events], key + (wide ? ", wide: " : ", phone: ") + what);
      });
      assert.equal(n, 3 * days + 3);
      assert.deepEqual([step(p), p.w.saves.length, p.hist.list.length], ["reveal", 0, 4]);
      p.click("unlock"); // twice in a row
      await p.click("unlock");
      assert.ok(p.ud.open, key + ": Unlock opens it");
      assert.equal(p.w.events.filter((e) => e[0] === "paywall_shown").length, w0.paidTrips ? 0 : 1, key + ": once (a paid trip to use has no price to show)");
      assert.equal(p.w.calls.filter((c) => c === "GET TRIPS").length, 1, key);
    }
  }
});

test("E-1: the open day stays open when the trip is drawn again, and when the page opens and closes, however it is left", async () => {
  const day3 = async (w0, wide) => {
    const p = await shown(CHRIST_QT(), BUILT4, { wide, ...w0 });
    await p.click("tv-view", "days", true);
    await p.click("tv-tab", "2", true);
    assert.deepEqual(openDay(p), ["days", "2"]);
    return p;
  };
  for (const wide of [false, true]) {
    for (const [how, leave] of Object.entries({ ...ALL, "a jump two entries back": async (p) => { await p.move(-2); await tick(20); } })) {
      const p = await day3({}, wide), was = view(p);
      for (let n = 0; n < 2; n++) {
        await p.click("unlock");
        assert.ok(isPage(p), how);
        await leave(p);
        assert.ok(!p.ud.open, how);
        assert.deepEqual([step(p), view(p)], ["reveal", was], how + ": day 3, as it was");
      }
    }
    // the form, opened and left; the question about the account's own trip, which draws the trip again
    const f = await day3({}, wide), wasF = view(f);
    await f.click("unlock");
    await f.dlg("pay");
    await f.move(-1);
    assert.deepEqual(view(f), wasF, "after the form");
    const q = await day3({ trips: OLD_TRIP() }, wide), wasQ = view(q);
    await q.click("unlock");
    assert.match(q.html(), /Your account already has a trip/);
    assert.deepEqual(view(q), wasQ, "drawn again with the question");
    await q.click("replace");
    assert.ok(isPage(q));
    await q.move(-1);
    assert.deepEqual(view(q), wasQ, "and after it");
  }
});

test("E-3: each kind of trip keeps its rule, whole trip showing: free saves, owned saves, the rest have to be unlocked first", async () => {
  const price = (cents) => new RegExp("Unlock for \\$" + cents + "\\.00");
  for (const [what, answers, key, w0, want] of [
    ["free", CHCH(2), FREE, {}, { act: "save", label: OWNED, line: FREE_LINE, saved: 1 }],
    ["hand-checked, no Premium", CHRIST_QT(), HAND, {}, { act: "unlock", label: UNLOCK, line: MORE_LINE, page: price(25) }],
    ["hand-checked, owned", CHRIST_QT(), HAND, { premium: true }, { act: "unlock", label: OWNED, line: OWNED_LINE, saved: 1 }],
    // (a built trip's account isn't read until Unlock)
    ["built, no Premium", CHRIST_QT(), BUILT4, {}, { act: "unlock", label: UNLOCK, line: TRIP_LINE, page: price(20) }],
    ["built, with Premium", CHRIST_QT(), BUILT4, { premium: true }, { act: "unlock", label: UNLOCK, line: TRIP_LINE, page: price(15) }],
    ["built, a paid trip to use", CHRIST_QT(), BUILT4, { paidTrips: 1 }, { act: "unlock", label: UNLOCK, line: TRIP_LINE, popup: /You've paid for a trip that isn't saved yet/ }],
  ]) {
    const p = await shown(answers, key, w0);
    const top = p.html().match(/data-act="(save|unlock)">([^<]*)</);
    assert.deepEqual([top[1], top[2], line(p)], [want.act, want.label, want.line], what);
    assert.equal((p.tv.innerHTML.match(/data-act="tv-tab"/g) || []).length, answers.days, what + ": every day");
    assert.equal((p.tv.innerHTML.match(/data-act="tv-view"/g) || []).length, 2, what + ": the switch");
    await browse(p, answers.days);
    assert.equal(p.w.saves.length, 0, what + ": browsing saves nothing");
    await p.click(top[1]);
    if (want.page) assert.ok(isPage(p) && want.page.test(p.udHtml()), what + ": its price");
    if (want.popup) {
      assert.ok(isPopup(p) && want.popup.test(p.udHtml()), what);
      assert.deepEqual([p.w.saves.length, p.w.spends.length], [0, 0], what + ": not until they say so");
      await p.dlg("go");
      assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts], [1, 1, 0], what + ": then saved with the paid trip");
    } else assert.deepEqual([p.w.saves.length, p.w.spends.length, p.w.checkouts], [want.saved || 0, 0, 0], what);
  }
});

// every trip that has to be unlocked, and what is known about the account; then the line under its button
const LOCKED = {
  "built, no Premium": [BUILT4, {}, null, TRIP_LINE],
  "built, with Premium": [BUILT4, { premium: true }, null, TRIP_LINE],
  "built, a paid trip to use": [BUILT4, { paidTrips: 1 }, null, TRIP_LINE],
  "hand-checked, no Premium": [HAND, {}, null, MORE_LINE],
  "hand-checked, a paid trip to use": [HAND, { paidTrips: 1 }, null, MORE_LINE],
  "hand-checked, the account not read yet": [HAND, { hold: ENT }, null, MORE_LINE],
  // the account is only read on a hand-checked trip: here it was, before the built one was picked
  "built, the account already read: nothing owned": [BUILT4, {}, HAND, MORE_LINE],
  "built, the account already read: Premium": [BUILT4, { premium: true }, HAND, TRIP_LINE],
  "built, the account already read: a paid trip to use": [BUILT4, { paidTrips: 1 }, HAND, CREDIT_LINE],
};
async function shownLocked([key, w0, first, want], more) {
  const p = await shown(CHRIST_QT(), first || key, { ...w0, ...more });
  if (first) {
    assert.ok(p.w.calls.includes("GET " + ENT), "the account was read");
    await p.pick(key);
  }
  assert.deepEqual([line(p), topButton(p)], [want, UNLOCK]);
  return p;
}
const day2 = async (p) => { await p.click("tv-view", "days", true); await p.click("tv-tab", "1", true); };

test("E-3: save and Replace, sent without their buttons after reading the whole trip, save nothing and spend nothing", async () => {
  for (const [what, trip] of Object.entries(LOCKED)) {
    for (const trips of [[], OLD_TRIP()]) for (const list of [["save"], ["replace"], ["save", "replace"], ["save", "save"], ["unlock", "replace"], ["unlock", "save"], ["replace", "save"]]) {
      const p = await shownLocked(trip, { trips });
      await day2(p);
      p.w.hold = null;
      for (const act of list) await p.click(act);
      paidNothing(p, what + (trips.length ? ", with a trip already: " : ": ") + list.join(", "));
      assert.equal(step(p), "reveal");
    }
  }
});

test("E-3: what a free trip's save leaves behind (a question, an error and its Try again) can't save a trip that has to be unlocked", async () => {
  for (const list of [["replace"], ["save"], ["save", "replace"], ["keep"]]) {
    const p = await shown(CHCH(2), FREE, { trips: OLD_TRIP() });
    await p.click("save");
    assert.match(p.html(), /Your account already has a trip/);
    await p.click("pick", BUILT); // the locked trip, at the same address (its account not read: a free trip's isn't)
    assert.equal(line(p), TRIP_LINE);
    for (const act of list) await p.click(act);
    paidNothing(p, "the question, then " + list.join(", "));
  }
  const p = await shown(CHCH(2), FREE, { saveFails: true });
  await p.click("save");
  assert.match(p.html(), /data-act="save">Try again</);
  p.w.saveFails = false;
  const tries = p.w.saves.length;
  await p.click("pick", BUILT);
  assert.match(p.html(), /data-act="unlock">Try again</, "its Try again is the unlock's");
  await p.click("save");
  await p.click("unlock");
  assert.deepEqual([p.w.saves.length, p.w.saves.filter((s) => s.ok).length, p.w.spends.length], [tries, 0, 0], "only the free trip's own failed try");
});

test("E-3: a retry saves nothing until it is paid for: the account, the offers or the checkout failing, then Try again, with save and Replace sent too", async () => {
  // (with a paid trip to use there is no price: that is tested with the rules above)
  for (const [what, trip] of Object.entries(LOCKED).filter(([, [, w]]) => !w.paidTrips && !w.hold)) {
    for (const fails of ["offersFail", "account", "checkoutFails"]) {
      const p = await shownLocked(trip), name = what + ", " + fails;
      await day2(p);
      if (fails === "offersFail") p.w.offersFail = true;
      if (fails === "account") p.w.entFails = true;
      if (fails === "checkoutFails") p.w.checkoutFails = 500;
      await p.click("unlock");
      if (fails === "checkoutFails") await p.dlg("pay");
      assert.match(fails === "checkoutFails" ? p.text("u-err") : p.udHtml(), /We couldn’t reach the payment service/, name);
      for (const act of ["save", "replace"]) await p.click(act);
      p.w.offersFail = p.w.entFails = false;
      p.w.checkoutFails = 0;
      if (fails === "checkoutFails") await p.dlg("pay"); else await p.dlg("retry");
      assert.ok(isPage(p), name + ": on to the price, or the form");
      for (const act of ["save", "replace"]) await p.click(act);
      assert.deepEqual([p.w.saves, p.w.spends.length], [[], 0], name);
    }
  }
});

test("E-3: a reload or a typed address saves nothing: the trip needs a sign-in, and its own screen needs a save", async () => {
  const at = (name) => ({ list: [{ hash: "#" + STEPS.indexOf("heard"), state: null }, { hash: "#" + STEPS.indexOf(name), state: null }], i: 1 });
  for (const key of [BUILT4, HAND]) {
    for (const name of ["reveal", "done", "choice", "account"]) {
      const stored = { "kg-saved": JSON.stringify({ email: "a@b.nz", title: "Another", kept: false, pick: "two-days-in-christchurch" }) }; // another trip's save
      const p = boot({ ...CHRIST_QT(), pick: key }, { premium: true, hist: at(name), store: stored });
      await tick(20);
      assert.equal(step(p), "account", key + ", reloaded on " + name + ": signed out");
      for (const act of ["save", "replace", "keep", "unlock"]) { try { await p.click(act); } catch (e) { /* nothing to act on */ } }
      assert.deepEqual(p.w.calls, [], key + ", " + name + ": nothing is asked for");
    }
    for (const name of ["done", "reveal", "account", "choice"]) {
      const p = await shown(CHRIST_QT(), key, {});
      await day2(p);
      await p.go(name);
      assert.notEqual(step(p), "done", key + ", typed " + name);
      for (const act of ["save", "replace"]) await p.click(act);
      paidNothing(p, key + ", typed " + name);
    }
  }
});

test("E-3: coming back from Google or Apple signs in and saves nothing, with a trip already picked; then the trip is shown whole and still has to be unlocked", async () => {
  const jwt = (nonce) => "h." + Buffer.from(JSON.stringify({ nonce })).toString("base64url") + ".s";
  const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("N"))).toString("hex");
  for (const key of [BUILT4, HAND]) for (const [by, token, saved] of [["google", jwt("N"), {}], ["apple", jwt(hash), { provider: "apple" }]]) {
    const what = key + ", " + by;
    const p = boot({ ...CHRIST_QT(), pick: key }, {
      trips: OLD_TRIP(),
      hist: { list: [{ hash: "#id_token=" + token + "&state=S", state: null }], i: 0 },
      store: { "kg-google": JSON.stringify({ state: "S", nonce: "N", ...saved }) },
    });
    await tick(60);
    assert.equal(step(p), "choice", what + ": signed in, on to the trips");
    paidNothing(p, what + ": on the way back");
    assert.deepEqual(p.w.calls.filter((c) => !/^GET/.test(c)), [], what + ": and nothing sent");
    await p.pick(key);
    await tick(20);
    assert.deepEqual([line(p), topButton(p)], [key === HAND ? MORE_LINE : TRIP_LINE, UNLOCK], what);
    await browse(p, 4);
    for (const act of ["save", "replace"]) await p.click(act);
    paidNothing(p, what);
  }
});

test("E-3: a late Premium answer changes only the button and the line under it: the day, the place on the page and the rest of the trip stay", async () => {
  for (const wide of [false, true]) {
    const p = await shown(CHRIST_QT(), HAND, { wide, premium: true, hold: ENT });
    assert.deepEqual([line(p), topButton(p)], [MORE_LINE, UNLOCK], "not read yet");
    await p.click("tv-view", "days", true);
    await p.click("tv-tab", "2", true);
    p.root.innerHTML += "<!--drawn once-->";
    const was = view(p), drawn = p.w.tvDrawn;
    p.root.scrollTop = 500;
    p.w.release();
    await tick(30);
    assert.deepEqual([line(p), topButton(p)], [OWNED_LINE, OWNED], "the line says it's included, and the button saves");
    assert.ok(p.html().endsWith("<!--drawn once-->"), "nothing else is drawn again");
    assert.deepEqual([view(p), openDay(p), p.w.tvDrawn], [was, ["days", "2"], drawn], "day 3, untouched");
    assert.equal(p.root.scrollTop, 500, "the words and the button are in the bar at the screen's foot: nothing above them moves, so the scroll stays");
    await p.click("unlock");
    assert.deepEqual([p.w.saves.length, p.w.checkouts, p.w.spends.length], [1, 0, 0], "and the button saves it, as an owned trip");
  }
  // an answer that isn't Premium, or none, changes nothing
  for (const fails of [false, true]) {
    const p = await shown(CHRIST_QT(), HAND, { hold: ENT });
    p.root.innerHTML += "<!--drawn once-->";
    p.root.scrollTop = 500;
    if (fails) p.w.expired = ["ID"];
    p.w.release();
    await tick(30);
    assert.deepEqual([line(p), topButton(p), p.root.scrollTop, p.html().endsWith("<!--drawn once-->")], [MORE_LINE, UNLOCK, 500, true]);
  }
});

test("E-3: a late Premium answer keeps Try again, and leaves the question or the page over the trip as they are", async () => {
  const q = await shown(CHRIST_QT(), HAND, { premium: true, hold: ENT, trips: OLD_TRIP() });
  const first = q.w.held[0];
  q.w.hold = null;
  await q.click("unlock"); // the question about their own trip comes up while the first read is still on its way
  assert.match(q.html(), /Your account already has a trip/);
  const asked = q.html().slice(q.html().indexOf('<dialog class="q-dialog"'));
  q.root.innerHTML += "<!--drawn once-->";
  first.go();
  await tick(30);
  assert.deepEqual([line(q), topButton(q)], [OWNED_LINE, OWNED]);
  assert.equal(q.html().slice(q.html().indexOf('<dialog class="q-dialog"')), asked + "<!--drawn once-->", "the question isn't drawn again");

  const p = await shown(CHRIST_QT(), HAND, { hold: ENT });
  const read = p.w.held[0];
  p.w.hold = null;
  await p.click("unlock");
  assert.ok(isPage(p) && /Unlock for \$25\.00/.test(p.udHtml()));
  const page = p.udHtml();
  p.root.innerHTML += "<!--drawn once-->";
  p.w.premium = true;
  read.go();
  await tick(30);
  assert.deepEqual([isPage(p), p.udHtml(), topButton(p), p.html().endsWith("<!--drawn once-->")], [true, page, UNLOCK, true], "the page stays up; the unlock's own read counts, not the older one that came later (BF-10)");
  await p.move(-1);
  assert.deepEqual([p.ud.open, step(p)], [false, "reveal"]);

  // a free trip's save failed, and the other hand-checked trip is picked at the same address: its button says Try again
  const [one, two] = ["queenstown-in-three-days", "queenstown-and-fiordland-in-three-days"];
  const e = await shown(ANSWERS("queenstown", "queenstown", 3), one, { premium: true, saveFails: true, data: withFree(one) });
  await e.click("save");
  e.w.hold = ENT;
  await e.click("pick", two);
  assert.deepEqual([line(e), topButton(e), e.w.held.length], [MORE_LINE, "Try again", 1]);
  const failed = e.w.saves.length;
  e.w.release();
  await tick(30);
  assert.deepEqual([line(e), topButton(e)], [OWNED_LINE, "Try again"], "owned now, so the line says so, and it still says Try again");
  e.w.saveFails = false;
  await e.click("unlock");
  assert.deepEqual([e.w.saves.length - failed, e.w.saves[failed].ok, e.w.spends.length, e.w.checkouts], [1, true, 0, 0], "and trying again saves it");
});

test("E-3: a late Premium answer after they've moved on doesn't draw that screen again, or touch another trip; the trip it was for is right when they come back", async () => {
  for (const to of ["choice", "days", "food", "into"]) {
    const p = await shown(CHRIST_QT(), HAND, { premium: true, hold: ENT });
    await p.go(to);
    p.root.innerHTML += "<!--drawn once-->";
    p.root.scrollTop = 500;
    p.w.release();
    await tick(30);
    assert.deepEqual([step(p), p.html().endsWith("<!--drawn once-->"), p.root.scrollTop], [to, true, 500], to + ": left alone");
    if (to !== "choice") continue;
    await p.pick(HAND);
    assert.deepEqual([line(p), topButton(p)], [OWNED_LINE, OWNED], "back on the trip");
  }
  const p = await shown(CHRIST_QT(), HAND, { premium: true, hold: ENT });
  await p.pick(BUILT4); // a built trip still has to be unlocked, with or without Premium
  p.root.innerHTML += "<!--drawn once-->";
  p.root.scrollTop = 500;
  p.w.release();
  await tick(30);
  assert.deepEqual([line(p), topButton(p), p.root.scrollTop, p.html().endsWith("<!--drawn once-->")], [TRIP_LINE, UNLOCK, 500, true], "another trip");
  await p.click("save");
  paidNothing(p, "another trip");
});

// ---- Fix round 1, BF-1: no request can hold anyone, and a save with no clear answer is looked for before it is sent again ----
// The clock is the test's (wait), calls can hang, and the server keeps trips and paid trips by its real rules.
const NONE_SAVED = "We couldn’t reach the payment service. Nothing was saved.";
const JUST_AGAIN = "We couldn’t reach the payment service. Try again.";
const TRIPS_NONE_SAVED = "We couldn’t check your saved trips. Nothing was saved."; // (M8: the trips are read first; when that fails, they are named)
const UNSURE = "Your trip is paid for, but we couldn't check that it was saved. Try again at no charge.";
const UNSURE_OWNED = "We couldn't check that your trip was saved. Try again.";
const OVERLAP = /Those dates overlap your trip in Kiwi Guide\. Go back and pick another month\. Your paid trip is kept for it\./;
const THEIRS = (more) => ({ id: "theirs", title: "Their own trip", startDate: "2020-01-01", endDate: "2020-01-02", days: [{ id: "d", date: "2020-01-01", items: [{ id: "their-item", siteId: "s", slotIndex: 1, durationSlots: 1 }] }], updatedAt: 1, ...more });
const summer = () => monthsOf("summer", new Date());
const SUMMER = () => ({ ...CHRIST_QT(), season: "summer", month: summer()[0], date: "unsure" }); // (Part C: I don't know my dates yet, so the month decides)
const copy = (x) => JSON.parse(JSON.stringify(x));
const itemIds = (t) => t.days.flatMap((d) => d.items.map((i) => i.id));
const asks = (p, name) => p.w.asked.filter((x) => x === name).length;
const noTimers = (p, what) => assert.deepEqual([p.timers.filter((ms) => ms !== 450), p.timers.length <= 1], [[], true], what + ": no timers left running (but BF-9's pause on taps)");
// what they can press now (a button that's off isn't)
const pressable = (p) => (p.ud && p.ud.open ? [...p.udHtml().matchAll(/data-u="(\w+)"/g)].map((m) => m[1]).filter((n) => !p.ud.kid(n).off) : []);
const savedNow = (p) => /Your trip is saved/.test(p.html()) && !(p.ud && p.ud.open);
// seconds until there is something to press, or the trip is saved
async function freed(p) {
  for (let s = 0; s <= 200; s++) { if (pressable(p).length || savedNow(p)) return s; await p.wait(1000); }
  return Infinity;
}
async function clocked(w0, key = BUILT4, answers = CHRIST_QT()) {
  const p = boot(answers, { clock: true, real: true, ...w0 });
  await p.signIn();
  await p.wait(10);
  await p.pick(key);
  await p.wait(10);
  return p;
}
async function toForm(p) { await p.click("unlock"); await p.wait(20); if (/Replace it/.test(p.html())) { await p.click("replace"); await p.wait(20); } await p.dlg("pay"); await p.wait(20); assert.ok(p.forms.at(-1).mounted); return p; }
// paid, with what hangs from here on; the payment shows on the account straight away, unless landed is 0
async function payNow(p, hangs, landed = 1) { p.w.hangs = copy(hangs || []); /* they are used up */ p.w.paidTrips = landed; p.forms.at(-1).opts.onComplete(); await p.wait(10); }
async function toMonth(p, m) { await p.go("month"); await p.click("month", m.month + "-" + m.year); await p.click("dates", "unsure"); await p.pick(BUILT4); await p.wait(10); } // (Part C: then the calendar)
// however it got there: one payment, one spend, one trip from this unlock (others: trips that were there before), nothing left running
function ends(p, what, { others = 0, spends = 1, payments = 1, trips = 1 } = {}) {
  assert.deepEqual({ trips: p.w.trips.length - others, spends: p.w.spends.length, payments: purchases(p), checkouts: p.w.checkouts }, { trips, spends, payments, checkouts: payments }, what);
  noTimers(p, what);
}
// the ways a save can end with no clear answer, and whether it got to the server
const NO_ANSWER = {
  "it never gets there": [{ when: "before" }, false],
  "it gets there, and nothing comes back": [{ when: "after" }, true],
  "it gets there, and its answer stops part way": [{ when: "body" }, true],
  "it gets there, and the connection drops": [{ when: "lost" }, true],
  "it gets there, and a 200 that can't be read comes back": [{ when: "garbled", status: 200 }, true],
  "it gets there, and a 502 that can't be read comes back": [{ when: "garbled", status: 502 }, true],
  "a 200 web page comes back instead, and it never gets there": [{ when: "blocked", status: 200 }, false],
  "a 503 web page comes back instead, and it never gets there": [{ when: "blocked", status: 503 }, false],
};
const OUTS = { "Try again": (p) => p.dlg("retry"), "Close, then Unlock": async (p) => { await p.dlg("close"); await p.wait(700); await p.click("unlock"); }, "Back to your trip, then Unlock": async (p) => { await p.dlg("back"); await p.wait(700); await p.click("unlock"); }, "browser Back, then Unlock": async (p) => { await p.move(-1); await p.wait(700); await p.click("unlock"); } };

test("BF-1: the first check: whichever call hangs, and however, gives up after 30 seconds with words that are true; it can be left, and Try again works (a list cut off is never no trips)", async () => {
  for (const on of ["GET TRIPS", "GET " + ENT, "GET COMMERCE/offers"]) for (const when of ["before", "after", "body"]) {
    for (const how of ["retry", ...Object.keys(WAYS).filter((x) => !/Back/.test(x)), "later"]) {
      const what = on + " hangs, " + when + ", then " + how, p = await clocked({ trips: on === "GET TRIPS" ? [THEIRS()] : [] });
      p.w.hangs = [{ on, when }];
      await p.click("unlock");
      await p.wait(29000);
      assert.deepEqual([!!p.ud, p.text("q-status")], [false, "Checking…"], what + ": still looking at 29 seconds");
      await p.wait(1500);
      assert.ok(isPopup(p) && p.udHtml().includes(on === "GET TRIPS" ? TRIPS_NONE_SAVED : NONE_SAVED), what);
      noTimers(p, what);
      assert.deepEqual([p.w.checkouts, p.w.sent.length], [0, 0], what);
      if (how === "retry" || how === "later") await p.dlg(how); else await WAYS[how](p);
      await p.wait(700);
      if (how !== "retry") { assert.ok(!p.ud.open, what + ": left"); await p.click("unlock"); await p.wait(50); }
      if (on === "GET TRIPS") assert.match(p.html(), /Your account already has a trip/, what + ": their trip is asked about");
      else assert.ok(isPage(p) && /Unlock for \$20\.00/.test(p.udHtml()), what);
      noTimers(p, what);
    }
  }
});

test("BF-1: creating the checkout: a hang gives up after 30 seconds and says nothing about what was charged; every way out works, a checkout nobody saw can't be paid, and trying again ends in one payment", async () => {
  for (const when of ["before", "after", "body"]) for (const [how, leave] of Object.entries({ "Pay again": null, ...ALL })) {
    const what = when + ", then " + how, p = await clocked({});
    await p.click("unlock");
    await p.wait(20);
    p.w.hangs = [{ on: "POST COMMERCE/checkout", when }];
    await p.dlg("pay");
    await p.wait(29000);
    assert.deepEqual([pressable(p), p.forms.length], [[], 0], what + ": on its way, and its buttons are off");
    await p.wait(1500);
    assert.ok(isPage(p));
    assert.equal(p.text("u-err"), NONE_SAVED, what);
    assert.deepEqual(pressable(p), ["back", "pay", "later"], what);
    noTimers(p, what);
    if (leave) {
      await leave(p);
      await p.wait(700);
      assert.deepEqual([p.ud.open, step(p), p.hist.i], [false, "reveal", 3], what);
      await p.click("unlock");
      await p.wait(20);
    }
    await p.dlg("pay");
    await p.wait(20);
    assert.deepEqual([p.forms.length, p.forms[0].secret], [1, "cs_" + p.w.checkouts], what + ": one form, for the newest checkout (an unseen one's secret never reached the page)");
    await payNow(p);
    await p.wait(5000);
    assert.ok(savedNow(p), what);
    assert.deepEqual([p.w.trips.length, p.w.spends.length, purchases(p), p.w.checkouts], [1, 1, 1, when === "before" ? 1 : 2], what);
    noTimers(p, what);
  }
});

test("BF-1: checking for the payment: a look that hangs (the first, the last, every one, or their answers) ends within two and a half minutes, can be left every way, says nothing about what was charged, and one payment saves one trip", async () => {
  const look = "GET " + ENT;
  for (const [what, hangs, landed, most] of [
    ["the first look", [{ on: look, when: "after" }], 1, 35],
    ["the last look", [{ on: look, when: "after", skip: 29 }], 0, 95],
    ["every look", [{ on: look, when: "before", times: 99 }], 1, 150],
    ["every look's answer", [{ on: look, when: "body", times: 99 }], 1, 150],
  ]) for (const [how, leave] of Object.entries({ Close: (p) => p.dlg("close"), ...WAYS })) {
    const name = what + ", " + how, p = await toForm(await clocked({}));
    const before = asks(p, look);
    await payNow(p, hangs, landed);
    assert.deepEqual([/Payment received/.test(p.udHtml()), pressable(p)], [true, []], name);
    const s = await freed(p);
    assert.ok(s <= most, name + ": " + s + " seconds");
    if (what === "the first look") { assert.ok(savedNow(p), name); ends(p, name); continue; }
    assert.ok(isPage(p) && /Your payment went through and will show on your account shortly/.test(p.udHtml()) && !/charged/.test(p.udHtml()), name);
    assert.equal(asks(p, look) - before, 30, name + ": 30 looks, as ever");
    assert.ok(p.w.hangs.every((h) => h.times < (what === "the last look" ? 1 : 99)), name + ": and it did hang");
    noTimers(p, name);
    await leave(p);
    await p.wait(700);
    assert.deepEqual([p.ud.open, step(p), p.hist.i], [false, "reveal", 3], name);
    p.w.hangs = [];
    p.w.paidTrips = 1;
    await p.click("unlock");
    await p.wait(5000);
    assert.ok(savedNow(p), name);
    ends(p, name);
  }
});

test("BF-1: a new trip's save with no clear answer, got there or not: says it couldn't be checked; every next try looks first, and one payment makes one trip", async () => {
  for (const [what, [hang, arrived]] of Object.entries(NO_ANSWER)) for (const [how, again] of Object.entries(OUTS)) {
    const name = what + ", then " + how, p = await toForm(await clocked({}));
    await payNow(p, [{ on: "POST TRIPS", ...hang }]);
    const s = await freed(p);
    assert.ok(s <= 31, name + ": " + s + " seconds");
    assert.ok(isPage(p) && p.udHtml().includes(UNSURE), name + ": " + p.udHtml().slice(-260));
    assert.deepEqual([p.w.trips.length, p.w.spends.length, p.w.paidTrips], [arrived ? 1 : 0, 0, 1], name + ": nothing spent while it isn't known");
    noTimers(p, name);
    const first = p.w.sent[0], from = p.w.asked.length;
    await again(p);
    await p.wait(5000);
    assert.ok(savedNow(p), name + ": " + p.udHtml().slice(-260));
    assert.equal(p.w.asked[from], "GET TRIPS", name + ": it looks before anything else");
    assert.equal(asks(p, "POST TRIPS"), arrived ? 1 : 2, name + ": never sent again once it's there");
    if (arrived) assert.deepEqual(itemIds(p.w.trips[0]), itemIds(first.body), name + ": the very trip that was sent");
    ends(p, name);
    assert.deepEqual(p.w.events.filter((e) => e[0] === "trip_saved").map((e) => e[1].replaced), [false], name + ": one trip saved, none of theirs replaced");
  }
});

test("BF-1: a Replace's save (PUT) with no clear answer: the same, and their trip is replaced once, never added to", async () => {
  for (const [what, [hang, arrived]] of Object.entries(NO_ANSWER)) for (const [how, again] of Object.entries(OUTS)) {
    const name = what + ", then " + how, p = await toForm(await clocked({ trips: [THEIRS()] }));
    await payNow(p, [{ on: "PUT TRIPS/theirs", ...hang }]);
    await freed(p);
    assert.ok(isPage(p) && p.udHtml().includes(UNSURE), name);
    assert.deepEqual([p.w.trips[0].title === "Their own trip", p.w.spends.length], [!arrived, 0], name);
    noTimers(p, name);
    const from = p.w.asked.length;
    await again(p);
    await p.wait(5000);
    assert.ok(savedNow(p), name + ": " + p.udHtml().slice(-260));
    assert.equal(p.w.asked[from], "GET TRIPS", name);
    assert.deepEqual([p.w.trips.map((t) => t.id), p.w.trips[0].title, asks(p, "PUT TRIPS/theirs"), asks(p, "POST TRIPS")], [["theirs"], built(CHRIST_QT(), BUILT4).label, arrived ? 1 : 2, 0], name);
    ends(p, name);
    assert.deepEqual(p.w.events.filter((e) => e[0] === "trip_saved").map((e) => e[1].replaced), [true], name + ": they chose Replace");
  }
});

test("BF-1: an owned trip's save with no clear answer: its own words, nothing spent, and the next try looks first", async () => {
  for (const [what, [hang, arrived]] of Object.entries(NO_ANSWER)) for (const [how, again] of Object.entries(OUTS).slice(0, 2)) {
    const name = what + ", then " + how, p = await clocked({ premium: true }, HAND);
    p.w.hangs = [{ on: "POST TRIPS", ...hang }];
    await p.click("unlock");
    await freed(p);
    assert.ok(isPopup(p) && p.udHtml().includes(UNSURE_OWNED) && !/paid|charge|No signal/.test(p.udHtml()), name + ": " + p.udHtml().slice(0, 300));
    const from = p.w.asked.length;
    await again(p);
    await p.wait(5000);
    assert.ok(savedNow(p), name);
    assert.deepEqual([p.w.asked[from], asks(p, "POST TRIPS")], ["GET TRIPS", arrived ? 1 : 2], name);
    ends(p, name, { spends: 0, payments: 0 });
  }
});

test("BF-1: a clear answer, good or bad, is handled as ever, with no look: 500, 400, 409, 404 and 401", async () => {
  for (const [status, body, words] of [[500, {}, /isn't saved yet/], [400, { error: "invalid_days" }, /isn't saved yet/], [409, { error: "date_overlap" }, OVERLAP], [404, { error: "itinerary_not_found" }, /isn't saved yet/]]) {
    const p = await toForm(await clocked({ answer: { "POST TRIPS": () => res(status, body) } }));
    await payNow(p, []);
    await p.wait(5000);
    assert.match(p.udHtml(), words, status + "");
    const lists = asks(p, "GET TRIPS");
    p.w.answer = {};
    await p.dlg("retry");
    await p.wait(5000);
    assert.equal(asks(p, "GET TRIPS"), lists, status + ": no look");
    assert.ok(savedNow(p));
    ends(p, status + "");
  }
  const q = await toForm(await clocked({ answer: { "POST TRIPS": () => res(401, { error: "unauthorized" }) } }));
  await payNow(q, []);
  await q.wait(5000);
  assert.match(q.html(), /sign in again/i);
  noTimers(q, "401");
});

test("BF-1: it arrives after the look, and before the next save's date check: that save is refused, one more look finds it, and nothing is sent again", async () => {
  const p = await toForm(await clocked({}));
  await payNow(p, [{ on: "POST TRIPS", when: "before" }]);
  await freed(p);
  const first = p.w.sent[0].body;
  p.w.beforeSave = () => { p.w.trips = [{ ...copy(first), id: "late", updatedAt: 1 }]; };
  const from = p.w.asked.length;
  await p.dlg("retry");
  await p.wait(5000);
  assert.ok(savedNow(p), p.udHtml().slice(-260));
  assert.deepEqual(p.w.asked.slice(from), ["GET TRIPS", "POST TRIPS", "GET TRIPS", "POST COMMERCE/trips/spend"]);
  assert.deepEqual(p.w.trips.map((t) => t.id), ["late"]);
  ends(p, "found by the second look");
  // and when that second look fails, nothing more is sent, and it says only what is known
  const q = await toForm(await clocked({}));
  await payNow(q, [{ on: "POST TRIPS", when: "before" }]);
  await freed(q);
  const sent = q.w.sent[0].body;
  q.w.beforeSave = () => { q.w.trips = [{ ...copy(sent), id: "late", updatedAt: 1 }]; };
  q.w.hangs = [{ on: "GET TRIPS", when: "lost", skip: 1 }];
  await q.dlg("retry");
  await q.wait(5000);
  assert.ok(q.udHtml().includes(UNSURE));
  assert.deepEqual([asks(q, "POST TRIPS"), q.w.spends.length], [2, 0]);
  await q.dlg("retry");
  await q.wait(5000);
  assert.ok(savedNow(q));
  ends(q, "found by the third");
});

test("BF-1: the list for the look fails, hangs, is cut off or isn't a whole, proper list: nothing is sent, the words stay true, and it goes on once the list can be read, wherever in it the trip is", async () => {
  const list = (itineraries) => () => res(200, { data: { itineraries } });
  const bad = {
    hangs: { hangs: [{ on: "GET TRIPS", when: "before" }] }, "hangs after it got there": { hangs: [{ on: "GET TRIPS", when: "after" }] },
    "is cut off": { hangs: [{ on: "GET TRIPS", when: "body" }] }, "drops": { hangs: [{ on: "GET TRIPS", when: "lost" }] },
    "is a web page (200)": { hangs: [{ on: "GET TRIPS", when: "garbled", status: 200 }] }, "is a web page (503)": { hangs: [{ on: "GET TRIPS", when: "garbled", status: 503 }] },
    "is a 500": { answer: () => res(500, {}) }, "has no list": { answer: () => res(200, { data: {} }) }, "is null": { answer: () => res(200, null) }, "has something else for a list": { answer: list({ 0: "t" }) },
    "has a gap": { answer: list([null]) }, "has a trip with no days": { answer: list([{ id: "x", title: "X" }]) }, "has a day with no items": { answer: list([{ id: "x", days: [{ id: "d" }] }]) }, "has an item missing": { answer: list([{ id: "x", days: [{ id: "d", items: [null] }] }]) }, "has a trip with no id": { answer: list([{ days: [] }]) },
  };
  for (const [what, b] of Object.entries(bad)) for (const arrived of [true, false]) {
    const name = what + (arrived ? ", the save there" : ", the save not there"), p = await toForm(await clocked({}));
    await payNow(p, [{ on: "POST TRIPS", when: arrived ? "after" : "before" }]);
    await freed(p);
    const server = copy(p.w.trips), sends = p.w.sent.length;
    p.w.hangs = copy(b.hangs || []);
    if (b.answer) p.w.answer = { "GET TRIPS": b.answer };
    for (let n = 0; n < (b.answer ? 2 : 1); n++) {
      await p.dlg("retry");
      const s = await freed(p);
      assert.ok(s <= 31, name + ": " + s);
      assert.ok(isPage(p) && p.udHtml().includes(UNSURE), name + ": " + p.udHtml().slice(-200));
      assert.deepEqual([p.w.sent.length, p.w.spends.length, p.w.trips], [sends, 0, server], name + ": nothing sent");
      noTimers(p, name);
    }
    p.w.hangs = [];
    p.w.answer = {};
    // in any order, among other trips
    const others = [THEIRS({ id: "a" }), THEIRS({ id: "b", startDate: "2021-01-01", endDate: "2021-01-02" })];
    p.w.trips = arrived ? [others[0], ...p.w.trips, others[1]] : others;
    await p.dlg("retry");
    await p.wait(5000);
    assert.ok(savedNow(p), name);
    ends(p, name, { others: 2 });
  }
  // signed out when it looks: that is a clear answer, handled as ever
  const q = await toForm(await clocked({}));
  await payNow(q, [{ on: "POST TRIPS", when: "after" }]);
  await freed(q);
  q.w.expired = ["ID"];
  await q.dlg("retry");
  await q.wait(100);
  assert.match(q.html(), /sign in again/i);
  assert.equal(q.w.sent.length, 1);
  noTimers(q, "signed out");
});

test("BF-1: only this save's own ids count: another trip with its name, dates and places is never taken for it, and part of the ids is neither found nor missing, so nothing is sent", async () => {
  // a lookalike in the way, with other ids: refused, as ever, and left alone
  const p = await toForm(await clocked({}));
  await payNow(p, [{ on: "POST TRIPS", when: "before" }]);
  await freed(p);
  const twin = { ...copy(p.w.sent[0].body), id: "twin", updatedAt: 1 };
  twin.days.forEach((d) => d.items.forEach((i, n) => { i.id = "other_" + d.id + n; }));
  p.w.trips = [copy(twin)];
  await p.dlg("retry");
  await p.wait(5000);
  assert.match(p.udHtml(), OVERLAP);
  assert.deepEqual([p.w.trips, p.w.spends.length, asks(p, "POST TRIPS"), asks(p, "PUT TRIPS/twin")], [[twin], 0, 2, 0]);
  noTimers(p, "a lookalike");
  // the same, spread over two trips
  const spread = await toForm(await clocked({}));
  await payNow(spread, [{ on: "POST TRIPS", when: "before" }]);
  await freed(spread);
  const [one, two] = [copy(spread.w.sent[0].body), copy(spread.w.sent[0].body)];
  spread.w.trips = [{ ...one, id: "one", days: one.days.slice(0, 2), startDate: "2021-01-01", endDate: "2021-01-02" }, { ...two, id: "two", days: two.days.slice(2), startDate: "2022-01-01", endDate: "2022-01-02" }];
  for (const [what, q] of [["spread over two trips", spread]]) {
    const was = copy(q.w.trips);
    await q.dlg("retry");
    await q.wait(5000);
    assert.match(q.html(), /Your account already has a trip/, what + ": asked afresh in the same press (F-7, fix round 1)");
    assert.deepEqual([q.w.trips, q.w.sent.length, q.w.spends.length], [was, 1, 0], what + ": nothing sent");
  }
  // it arrived, and in the app they took a stop out (any one of them): some of the ids are left
  const n = (await (async () => { const x = await toForm(await clocked({})); await payNow(x, [{ on: "POST TRIPS", when: "after" }]); await freed(x); return itemIds(x.w.trips[0]).length; })());
  for (const gone of [0, Math.floor(n / 2), n - 1]) for (const month of [false, true]) {
    const q = await toForm(await clocked({}, BUILT4, SUMMER())), what = "without stop " + gone + (month ? ", another month" : "");
    await payNow(q, [{ on: "POST TRIPS", when: "after" }]);
    await freed(q);
    const out = itemIds(q.w.trips[0])[gone];
    q.w.trips[0].days.forEach((d) => { d.items = d.items.filter((i) => i.id !== out); });
    const was = copy(q.w.trips);
    if (month) { await q.dlg("close"); await q.wait(700); await toMonth(q, summer()[1]); await q.click("unlock"); } else await q.dlg("retry");
    await q.wait(5000);
    assert.match(q.html(), /Your account already has a trip/, what + ": asked afresh in the same press (F-7, fix round 1): " + q.udHtml().slice(-200));
    assert.deepEqual([q.w.trips, q.w.sent.length, q.w.spends.length], [was, 1, 0], what + ": nothing sent, and their changes stay");
    noTimers(q, what);
  }
});

test("BF-1: found, with nothing changed: not sent again. Found, with another month picked: that same trip moves to it. Back to the first month: not sent again", async () => {
  for (const [what, months, put] of [["the same month", [], 0], ["another month", [1], 1], ["another month and back", [1, 0], 0]]) {
    const p = await toForm(await clocked({}, BUILT4, SUMMER()));
    await payNow(p, [{ on: "POST TRIPS", when: "after" }]);
    await freed(p);
    const id = p.w.trips[0].id, first = p.w.trips[0].startDate;
    await p.dlg("close");
    await p.wait(700);
    for (const m of months) await toMonth(p, summer()[m]);
    await p.click("unlock");
    await p.wait(5000);
    assert.ok(savedNow(p), what);
    assert.deepEqual([p.w.trips.map((t) => t.id), asks(p, "POST TRIPS"), asks(p, "PUT TRIPS/" + id), p.w.trips[0].startDate === first], [[id], 1, put, !put], what);
    ends(p, what);
    assert.deepEqual(p.w.events.filter((e) => e[0] === "trip_saved").map((e) => e[1].replaced), [false], what);
  }
  // that PUT has no clear answer either, then they go back to the first month: still the one trip, in the month they chose last
  for (const when of ["before", "after"]) for (const back of [false, true]) {
    const what = "its PUT " + when + (back ? ", then back to the first month" : ""), p = await toForm(await clocked({}, BUILT4, SUMMER()));
    await payNow(p, [{ on: "POST TRIPS", when: "after" }, { on: "PUT TRIPS/t1", when }]);
    await freed(p);
    const first = p.w.trips[0].startDate;
    await p.dlg("close");
    await p.wait(700);
    await toMonth(p, summer()[1]);
    await p.click("unlock");
    await freed(p);
    assert.ok(p.udHtml().includes(UNSURE), what);
    assert.equal(p.w.spends.length, 0, what);
    if (back) { await p.dlg("close"); await p.wait(700); await toMonth(p, summer()[0]); await p.click("unlock"); } else await p.dlg("retry");
    await p.wait(5000);
    assert.ok(savedNow(p), what + ": " + p.udHtml().slice(-200));
    assert.deepEqual([p.w.trips.map((t) => t.id), p.w.trips[0].startDate === first, asks(p, "POST TRIPS")], [["t1"], back, 1], what);
    ends(p, what);
    assert.deepEqual(p.w.events.filter((e) => e[0] === "trip_saved").map((e) => e[1].replaced), [false], what + ": none of theirs was replaced");
  }
  // the trip they chose to replace moves the same way, and still counts as replaced
  const r = await toForm(await clocked({ trips: [THEIRS()] }, BUILT4, SUMMER()));
  await payNow(r, [{ on: "PUT TRIPS/theirs", when: "after" }]);
  await freed(r);
  const start = r.w.trips[0].startDate;
  await r.dlg("close");
  await r.wait(700);
  await toMonth(r, summer()[1]);
  await r.click("unlock");
  await r.wait(5000);
  assert.ok(savedNow(r), "Replace, another month: " + r.udHtml().slice(-200));
  assert.deepEqual([r.w.trips.map((t) => t.id), r.w.trips[0].startDate === start, asks(r, "POST TRIPS"), asks(r, "PUT TRIPS/theirs")], [["theirs"], false, 0, 2], "Replace, another month");
  ends(r, "Replace, another month");
  assert.deepEqual(r.w.events.filter((e) => e[0] === "trip_saved").map((e) => e[1].replaced), [true], "Replace, another month: theirs was replaced");
});

test("BF-1: found, but changed in the app since: their changes are never overwritten, in the same month or another, and it counts as saved", async () => {
  const edits = {
    "renamed": (t) => { t.title = "Our trip"; },
    "moved to other dates": (t) => { t.startDate = "2031-01-01"; t.endDate = "2031-01-04"; },
    "a note on a stop": (t) => { t.days[0].items[0].note = "Book this"; },
    "a stop moved to another time": (t) => { t.days[0].items[0].slotIndex += 1; },
    "a stop moved to another day": (t) => { t.days[1].items.push(t.days[0].items.shift()); },
    "stops in another order": (t) => { t.days[0].items.reverse(); },
    "a stop added": (t) => { t.days[0].items.push({ id: "added", siteId: "x", siteName: "X", slotIndex: 40, durationSlots: 1 }); },
    "a day added": (t) => { t.days.push({ id: "day_9", date: "2031-01-05", items: [] }); },
    "another start town": (t) => { t.startArea = "nelson"; },
  };
  for (const [what, edit] of Object.entries(edits)) for (const month of [false, true]) {
    const name = what + (month ? ", and another month picked here" : ""), p = await toForm(await clocked({}, BUILT4, SUMMER()));
    await payNow(p, [{ on: "POST TRIPS", when: "after" }]);
    await freed(p);
    edit(p.w.trips[0]);
    const was = copy(p.w.trips);
    if (month) { await p.dlg("close"); await p.wait(700); await toMonth(p, summer()[1]); await p.click("unlock"); } else await p.dlg("retry");
    await p.wait(5000);
    assert.ok(savedNow(p), name + ": " + p.udHtml().slice(-200));
    assert.deepEqual([p.w.trips, p.w.sent.length], [was, 1], name + ": theirs, untouched");
    ends(p, name);
  }
  // Replace: the PUT got there, and they changed the trip after it; or it didn't, and they changed their own trip since they chose Replace
  for (const arrived of [true, false]) for (const what of ["renamed", "a note on a stop"]) {
    const name = "Replace, " + (arrived ? "there" : "not there") + ", " + what, p = await toForm(await clocked({ trips: [THEIRS()] }));
    await payNow(p, [{ on: "PUT TRIPS/theirs", when: arrived ? "after" : "before" }]);
    await freed(p);
    edits[what](p.w.trips[0]);
    const was = copy(p.w.trips);
    await p.dlg("retry");
    await p.wait(5000);
    assert.deepEqual([p.w.trips, p.w.sent.length], [was, 1], name + ": theirs, untouched");
    if (arrived) { assert.ok(savedNow(p), name); ends(p, name, { trips: 1 }); } else assert.match(p.html(), /Your account already has a trip/, name + ": asked afresh in the same press (F-7, fix round 1)");
    noTimers(p, name);
  }
});

test("BF-1: two saves in a row with no clear answer, whichever got there: each one's ids are remembered, and it ends with one trip", async () => {
  for (const a of ["before", "after"]) for (const b of ["before", "after", "body"]) {
    const what = "first " + a + ", second " + b, p = await toForm(await clocked({}));
    await payNow(p, [{ on: "POST TRIPS", when: a }]);
    await freed(p);
    p.w.hangs = [{ on: "POST TRIPS", when: b }];
    await p.dlg("retry");
    await freed(p);
    if (a === "before") { assert.ok(p.udHtml().includes(UNSURE), what); assert.equal(p.w.sent.length, 2, what); p.w.hangs = []; await p.dlg("retry"); await p.wait(5000); }
    assert.ok(savedNow(p), what + ": " + p.udHtml().slice(-200));
    ends(p, what);
  }
  // neither had arrived when it looked; then the FIRST one does, before the third try: found by its own ids
  const p = await toForm(await clocked({}));
  await payNow(p, [{ on: "POST TRIPS", when: "before", times: 2 }]);
  await freed(p);
  await p.dlg("retry");
  await freed(p);
  const ids = p.w.sent.map((x) => itemIds(x.body));
  assert.equal(new Set(ids.flat()).size, ids[0].length * 2, "each save has ids of its own");
  p.w.trips = [{ ...copy(p.w.sent[0].body), id: "first", updatedAt: 1 }];
  await p.dlg("retry");
  await p.wait(5000);
  assert.ok(savedNow(p));
  assert.deepEqual([p.w.trips.map((t) => t.id), p.w.sent.length], [["first"], 2]);
  ends(p, "the first one, late");
  // a clear refusal in between doesn't make it forget: the first arrives after that, and they've picked another month
  const q = await toForm(await clocked({}, BUILT4, SUMMER()));
  await payNow(q, [{ on: "POST TRIPS", when: "before" }]);
  await freed(q);
  q.w.saveFails = true;
  await q.dlg("retry");
  await q.wait(5000);
  assert.match(q.udHtml(), /isn't saved yet/);
  q.w.saveFails = false;
  q.w.trips = [{ ...copy(q.w.sent[0].body), id: "first", updatedAt: 1 }];
  await q.dlg("close");
  await q.wait(700);
  await toMonth(q, summer()[1]);
  await q.click("unlock");
  await q.wait(5000);
  assert.ok(savedNow(q));
  assert.deepEqual([q.w.trips.map((t) => t.id), q.w.trips[0].startDate !== q.w.sent[0].body.startDate], [["first"], true]);
  ends(q, "after a clear refusal");
});

test("BF-1: what is remembered belongs to that unlock only: another trip, another account, signing back in, and a new unlock never use it", async () => {
  // another trip, then the first one again: a new unlock each time, which asks as any new one does
  for (const arrived of [true, false]) {
    const p = await toForm(await clocked({}));
    await payNow(p, [{ on: "POST TRIPS", when: arrived ? "after" : "before" }]);
    await freed(p);
    await p.dlg("close");
    await p.wait(700);
    await p.pick(HAND);
    await p.wait(10);
    const from = p.w.asked.length;
    await p.click("unlock");
    await p.wait(50);
    assert.equal(p.w.sent.length, 1, "nothing is sent for the other trip");
    if (arrived) { assert.match(p.html(), /Your account already has a trip/, "the saved trip is asked about, as any is"); await p.click("replace"); await p.wait(50); }
    assert.ok(isPage(p) && /Unlock for \$25\.00/.test(p.udHtml()));
    assert.equal(p.w.asked.slice(from).filter((x) => x === "GET TRIPS").length, 1, "the question's own list, and no look");
    await p.dlg("later");
    await p.wait(700);
    await p.pick(BUILT4);
    await p.wait(10);
    await p.click("unlock");
    await p.wait(50);
    if (arrived) { assert.match(p.html(), /Your account already has a trip/); await p.click("replace"); await p.wait(50); }
    assert.ok(/You've paid for a trip that isn't saved yet/.test(p.udHtml()));
    const lists = asks(p, "GET TRIPS");
    await p.dlg("go");
    await p.wait(5000);
    assert.ok(savedNow(p));
    assert.equal(asks(p, "GET TRIPS"), lists, "a new unlock's save isn't looked for");
    ends(p, "another trip, then this one");
  }
  // signed out by the look; then B, then A again
  const p = await toForm(await clocked({}));
  await payNow(p, [{ on: "POST TRIPS", when: "after" }]);
  await freed(p);
  const ofA = p.w.trips;
  p.w.expired = ["ID"];
  await p.dlg("retry");
  await p.wait(100);
  assert.match(p.html(), /sign in again/i);
  p.w.expired = [];
  p.w.login = { idToken: "ID2", localId: "u2" };
  p.w.trips = []; // B's own
  await p.signIn();
  await p.wait(10);
  await p.pick(BUILT4);
  await p.wait(10);
  const from = p.w.asked.length;
  await p.click("unlock");
  await p.wait(50);
  assert.ok(isPage(p) && /Unlock for \$20\.00/.test(p.udHtml()), "B's own price");
  assert.deepEqual([p.w.asked.slice(from), p.w.sent.length], [["GET TRIPS", "GET " + ENT, "GET COMMERCE/offers"], 1]);
  await p.dlg("later");
  await p.wait(700);
  await p.click("again");
  await p.wait(10);
  p.w.login = { idToken: "ID", localId: "u1" };
  p.w.trips = ofA;
  await p.answerQuiz("christchurch", "queenstown");
  await p.signIn();
  await p.wait(10);
  await p.pick(BUILT4);
  await p.wait(10);
  await p.click("unlock");
  await p.wait(50);
  assert.match(p.html(), /Your account already has a trip/, "A's saved trip is asked about");
  await p.click("keep");
  await p.wait(50);
  assert.match(p.html(), /Your trip is unchanged/);
  assert.deepEqual([p.w.trips, p.w.sent.length, p.w.spends.length], [ofA, 1, 0], "Keep: nothing sent, nothing spent");
  noTimers(p, "Keep");
});

test("BF-1: a found save goes on to the spend with the same spend id; a spend with no answer still ends on the saved screen, and is never made twice", async () => {
  for (const when of ["before", "after", "body", "lost"]) {
    const p = await toForm(await clocked({}));
    await payNow(p, [{ on: "POST TRIPS", when: "after" }, { on: "POST COMMERCE/trips/spend", when }]);
    await freed(p);
    await p.dlg("retry");
    const s = await freed(p);
    assert.ok(savedNow(p) && s <= 31, when + ": " + s);
    ends(p, when, { spends: when === "before" ? 0 : 1 });
    assert.equal(asks(p, "POST COMMERCE/trips/spend"), 1, when + ": asked for once");
    if (when !== "before") assert.deepEqual(p.w.spends, ["uuid-1"], when + ": with the id made when Unlock was pressed");
  }
});

test("BF-1c: what's left (accepted): a first save that gets there after the look makes a second trip; still one payment and one spend, nothing is written over, and the one in the month they chose last is the one found", async () => {
  // both saves pass the server's date check before either is written
  const p = await toForm(await clocked({}));
  await payNow(p, [{ on: "POST TRIPS", when: "before" }]);
  await freed(p);
  assert.ok(p.udHtml().includes(UNSURE));
  const first = copy(p.w.sent[0].body);
  await p.dlg("retry");
  await p.wait(5000);
  p.w.trips.push({ ...first, id: "late", updatedAt: 1 });
  assert.ok(savedNow(p));
  ends(p, "the same month", { trips: 2 });
  // another month is picked, its save has no clear answer either, and the first gets there too: two of this unlock's trips
  for (const order of [[0, 1], [1, 0]]) {
    const q = await toForm(await clocked({}, BUILT4, SUMMER()));
    await payNow(q, [{ on: "POST TRIPS", when: "before" }]);
    await freed(q);
    await q.dlg("close");
    await q.wait(700);
    await toMonth(q, summer()[1]);
    q.w.hangs = [{ on: "POST TRIPS", when: "after" }];
    await q.click("unlock");
    await freed(q);
    assert.ok(q.udHtml().includes(UNSURE));
    const both = [{ ...copy(q.w.sent[0].body), id: "late", updatedAt: 1 }, q.w.trips[0]];
    q.w.trips = order.map((n) => both[n]);
    const was = copy(q.w.trips);
    await q.dlg("retry");
    await q.wait(5000);
    assert.ok(savedNow(q), "order " + order + ": " + q.udHtml().slice(-200));
    assert.deepEqual([q.w.trips, q.w.sent.length], [was, 2], "order " + order + ": neither is changed or sent again");
    ends(q, "another month, order " + order, { trips: 2 });
  }
});

test("BF-1: no save is tried again by itself, two presses make one try, and no try starts while an earlier save's timer runs", async () => {
  const p = await toForm(await clocked({}));
  await payNow(p, [{ on: "POST TRIPS", when: "before", times: 9 }]);
  await freed(p);
  await p.wait(300000);
  assert.equal(p.w.sent.length, 1, "five minutes later, still one");
  p.dlg("retry");
  p.dlg("retry");
  await p.wait(10000);
  assert.deepEqual([asks(p, "GET TRIPS"), p.w.sent.length], [2, 2], "one look (and the first check's list), one save");
  await p.dlg("retry");
  await p.wait(10000);
  assert.equal(p.w.sent.length, 2, "not while that one is still out");
  await p.wait(30000);
  noTimers(p, "once it has given up");
  assert.deepEqual(p.w.sent.map((x) => x.limits), [1, 1], "each save went out with its own limit set, and no other");
});

test("BF-1: every timer ends with its own call, and can't stop a later one; reads stop 90 seconds after their step starts, and a save has its full 30", async () => {
  // a whole purchase, each call quick: nothing is left set at any point where nothing is running
  const p = await clocked({});
  for (const go of [() => p.click("unlock"), () => p.dlg("pay"), async () => { p.w.paidTrips = 1; p.forms[0].opts.onComplete(); }]) { await go(); await p.wait(100); noTimers(p, "between steps"); }
  assert.ok(savedNow(p));
  await p.wait(200000);
  ends(p, "a whole purchase");
  // 90 seconds of looks that hang: the rest stop at once, though the answer (a fifth of a second away) says it's paid
  const r = await toForm(await clocked({}));
  r.w.latency = 200;
  await payNow(r, [{ on: "GET " + ENT, when: "before", times: 3 }]);
  await r.wait(93000);
  const looked = asks(r, "GET " + ENT);
  await r.wait(20000);
  assert.ok(asks(r, "GET " + ENT) >= looked + 8, "they go on being made");
  assert.deepEqual([r.w.sent.length, pressable(r)], [0, []], "and stopped, so nothing is saved on one of them");
  assert.ok((await freed(r)) < 60);
  assert.match(r.udHtml(), /will show on your account shortly/);
  noTimers(r, "90 seconds of looks");
  // two looks that hang, a third that finds it, then a save: it has its own full 30 seconds, past the 90
  const q = await toForm(await clocked({}));
  await payNow(q, [{ on: "GET " + ENT, when: "before", times: 2 }, { on: "POST TRIPS", when: "after" }]);
  let s = 0;
  while (!q.w.sent.length && s++ < 100) await q.wait(1000);
  assert.ok(s > 60 && s < 70, "saved after " + s + " seconds");
  await q.wait(28500);
  assert.deepEqual(pressable(q), [], "the save is still out 28 seconds later");
  await q.wait(2500);
  assert.ok(q.udHtml().includes(UNSURE));
  noTimers(q, "a save after the looks");
});

test("BF-1b: net() passes on every whole answer as it came (the same object, unread), and a body that doesn't all arrive is a failed call", async () => {
  const src = pub("quiz.js"), at = src.indexOf("  function net() {"), code = src.slice(at, src.indexOf("\n  }\n", at) + 4);
  const set = new Set();
  const make = (f) => new Function("fetch", "setTimeout", "clearTimeout", code + "; return net();")(f, (g, ms) => { const x = { g, ms }; set.add(x); return x; }, (x) => set.delete(x));
  for (const [status, body, type] of [[200, '{"ok":true}', "application/json"], [200, "<html>not json</html>", "text/html"], [200, "", "text/plain"], [204, null, ""], [304, null, ""], [401, '{"error":"unauthorized"}', "application/json"], [409, '{"error":"date_overlap"}', "application/json"], [500, "oops", "text/plain"], [503, "<html>busy</html>", "text/html"], [200, "x".repeat(300000), "text/plain"]]) {
    const r = new Response(body, { status, headers: { "X-One": "1", ...(type ? { "Content-Type": type } : {}) } });
    let sent = null;
    const got = await make(async (url, o) => { sent = { url, o }; return r; })("https://x.test/y", { method: "POST", headers: { A: "b" }, body: "{}" });
    const what = status + " " + String(body).slice(0, 20);
    assert.ok(got === r && !got.bodyUsed, what + ": the same answer, not read yet");
    assert.deepEqual([got.status, got.ok, got.headers.get("X-One"), await got.text()], [status, status >= 200 && status < 300, "1", body || ""], what);
    const { signal, ...rest } = sent.o;
    assert.deepEqual([sent.url, rest, signal.aborted, set.size], ["https://x.test/y", { method: "POST", headers: { A: "b" }, body: "{}" }, false, 0], what + ": sent as it was, with a signal, and its timer ended");
  }
  // a body that stops part way (and one that never ends, when its time is up), for a read and for a save
  for (const method of ["GET", "POST"]) for (const never of [false, true]) {
    const f = make(async (url, o) => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"data":')); if (!never) setImmediate(() => c.error(new Error("cut off"))); else o.signal.addEventListener("abort", () => c.error(new Error("aborted"))); } }), { status: 200 }));
    const call = f("https://x.test/y", { method });
    call.catch(() => {});
    await tick();
    if (never) { assert.deepEqual([...set].map((x) => x.ms), [30000]); for (const x of set) x.g(); }
    await assert.rejects(call, method + (never ? " never ends" : " cut off"));
    assert.equal(set.size, 0, "its timer ended");
  }
  // and the page treats a whole answer that isn't JSON as it always has: a list as no trips, anything from payments as a failure
  const p = await clocked({ answer: { "GET TRIPS": () => raw(200, "<html>") } });
  await p.click("unlock");
  await p.wait(50);
  assert.ok(isPage(p), "a list");
  for (const name of ["GET " + ENT, "GET COMMERCE/offers"]) {
    const q = await clocked({ answer: { [name]: () => raw(200, "<html>") } });
    await q.click("unlock");
    await q.wait(50);
    assert.ok(isPopup(q) && q.udHtml().includes(NONE_SAVED), name);
    noTimers(q, name);
  }
});

test("BF-1: the account read behind a hand-checked trip, and signing in, still work: a read that hangs holds nothing up, gives up, and the next draw reads again", async () => {
  for (const when of ["before", "after", "body"]) {
    const p = boot(CHRIST_QT(), { clock: true, real: true, premium: true, hangs: [{ on: "GET " + ENT, when }] });
    await p.signIn();
    await p.wait(10);
    assert.equal(step(p), "choice", "signed in");
    await p.pick(HAND);
    await p.wait(10);
    assert.deepEqual([topButton(p), p.timers], [UNLOCK, [30000]], when + ": still reading");
    await p.click("tv-view", "days", true);
    assert.equal(openDay(p)[0], "days", "and nothing is held up");
    await p.wait(30500);
    assert.equal(topButton(p), UNLOCK, when + ": unread is never taken for Premium");
    noTimers(p, when);
    await p.pick(HAND);
    await p.wait(50);
    assert.equal(topButton(p), OWNED, when + ": the next draw reads again");
    noTimers(p, when);
  }
});

// what the page says when a trip's first check hangs (the trip is picked first, unless it is the one showing)
async function saysFor(p, key) {
  if (key) { await p.pick(key); await p.wait(10); }
  const trip = key || BUILT4;
  p.w.hangs = [{ on: "GET " + ENT, when: "before" }, { on: "GET " + ENT, when: "before" }];
  if (trip === HAND) await p.wait(31000); // its own read of the account goes first
  await p.click("unlock");
  if (/Replace it/.test(p.html())) { await p.click("replace"); }
  await p.wait(31000);
  const said = (p.udHtml().match(/We couldn’t reach the payment service\.[^<]*/) || ["(" + p.udHtml().slice(0, 200) + ")"])[0];
  p.w.hangs = [];
  await p.dlg("later");
  await p.wait(700);
  noTimers(p, "after " + trip);
  return said;
}
const signInNext = async (p, login) => { await p.click("again"); await p.wait(10); p.w.login = login; await p.answerQuiz("christchurch", "queenstown"); await p.signIn(); await p.wait(10); };
const A = { idToken: "ID", localId: "u1" }, B = { idToken: "ID2", localId: "u2" };

test("BF-1d, BF-1f: the page never says what was charged. It says nothing was saved until a payment completes here for this account, then only Try again, whichever trip is showing, with another checkout opened since, and after switching accounts and back", async () => {
  const p = await clocked({});
  assert.deepEqual([await saysFor(p, BUILT4), await saysFor(p, HAND)], [NONE_SAVED, NONE_SAVED], "before any payment");
  await p.pick(BUILT4);
  await p.wait(10);
  await toForm(p);
  await p.dlg("later");
  await p.wait(700);
  assert.deepEqual([await saysFor(p, BUILT4), await saysFor(p, HAND)], [NONE_SAVED, NONE_SAVED], "opened, not paid");
  // paid, and not on the account yet
  await p.pick(BUILT4);
  await p.wait(10);
  await toForm(p);
  await payNow(p, [], 0);
  await p.wait(70000);
  assert.match(p.udHtml(), /will show on your account shortly/);
  await p.dlg("close");
  await p.wait(700);
  assert.deepEqual([await saysFor(p, HAND), await saysFor(p, BUILT4)], [JUST_AGAIN, JUST_AGAIN], "paid, not showing yet");
  // it shows, and the save is clearly refused
  p.w.paidTrips = 1;
  p.w.saveFails = true;
  await p.pick(BUILT4);
  await p.wait(10);
  await p.click("unlock");
  await p.wait(50);
  await p.dlg("go");
  await p.wait(5000);
  assert.match(p.udHtml(), /paid for but isn't saved yet/);
  await p.dlg("close");
  await p.wait(700);
  assert.equal(await saysFor(p, HAND), JUST_AGAIN, "another trip, its first check");
  // another trip's checkout hangs; then one is opened and left
  await p.pick(HAND);
  await p.wait(10);
  await p.click("unlock");
  await p.wait(50);
  p.w.hangs = [{ on: "POST COMMERCE/checkout", when: "after" }];
  await p.dlg("pay");
  await p.wait(31000);
  assert.equal(p.text("u-err"), JUST_AGAIN, "another trip, its checkout");
  await p.dlg("pay");
  await p.wait(50);
  assert.ok(p.forms.at(-1).mounted);
  await p.dlg("later");
  await p.wait(700);
  assert.deepEqual([await saysFor(p, HAND), await saysFor(p, BUILT4)], [JUST_AGAIN, JUST_AGAIN], "with another checkout opened since");
  // B, who has paid nothing here, then A again
  await signInNext(p, B);
  assert.deepEqual([await saysFor(p, BUILT4), await saysFor(p, HAND)], [NONE_SAVED, NONE_SAVED], "B");
  await signInNext(p, A);
  assert.deepEqual([await saysFor(p, HAND), await saysFor(p, BUILT4)], [JUST_AGAIN, JUST_AGAIN], "A again");
  assert.equal(purchases(p), 1);
  // a fresh page (a reload, or another device) can't know: still nothing about what was charged
  const fresh = await clocked({});
  assert.equal(await saysFor(fresh, BUILT4), NONE_SAVED);
});

test("BF-1f: after a save with no clear answer, nothing says nothing was saved for that account, with no payment made here: an owned trip, a paid trip there already, and a free one", async () => {
  for (const [what, hang] of [["it got there", "after"], ["it didn't", "before"]]) {
    // an owned trip
    const owned = await clocked({ premium: true }, HAND);
    owned.w.hangs = [{ on: "POST TRIPS", when: hang }];
    await owned.click("unlock");
    await freed(owned);
    assert.ok(owned.udHtml().includes(UNSURE_OWNED), what);
    await owned.dlg("close");
    await owned.wait(700);
    assert.equal(await saysFor(owned, BUILT4), JUST_AGAIN, "owned, " + what + ": another trip");
    await signInNext(owned, B);
    assert.equal(await saysFor(owned, BUILT4), NONE_SAVED, "owned, " + what + ": B");
    await signInNext(owned, A);
    assert.equal(await saysFor(owned, BUILT4), JUST_AGAIN, "owned, " + what + ": A again");
    // a paid trip that was on the account already
    const paid = await clocked({ paidTrips: 1 });
    await paid.click("unlock");
    await paid.wait(20);
    paid.w.hangs = [{ on: "POST TRIPS", when: hang }];
    await paid.dlg("go");
    await freed(paid);
    assert.ok(paid.udHtml().includes(UNSURE), what);
    await paid.dlg("close");
    await paid.wait(700);
    assert.equal(await saysFor(paid, HAND), JUST_AGAIN, "a paid trip, " + what);
    assert.equal(purchases(paid), 0);
  }
  // a free trip's own save (it doesn't change): no clear answer, after it got there
  for (const [hang, words] of [[{ when: "lost" }, /No signal, so the trip was not saved/], [{ when: "garbled", status: 502 }, /The trip could not be saved/]]) {
    const free = await clocked({}, FREE, ANSWERS("christchurch", "christchurch", 2));
    free.w.hangs = [{ on: "POST TRIPS", ...hang }];
    await free.click("save");
    await free.wait(50);
    assert.equal(free.w.trips.length, 1, hang.when);
    assert.match(free.html(), words, "its own words, as ever");
    assert.equal(await saysFor(free, BUILT), JUST_AGAIN, hang.when + ", then a trip to unlock");
  }
  // and any save that is clearly refused wasn't saved, so it can say so: a free one, and an owned one
  const refuse = { "POST TRIPS": () => res(409, { ok: false, error: "date_overlap" }) };
  const free = await clocked({ answer: refuse }, FREE, ANSWERS("christchurch", "christchurch", 2));
  await free.click("save");
  await free.wait(50);
  assert.match(free.html(), /Those dates overlap your trip/);
  assert.equal(await saysFor(free, BUILT), NONE_SAVED, "a free trip, refused");
  const owned = await clocked({ premium: true, answer: refuse }, HAND);
  await owned.click("unlock");
  await owned.wait(50);
  assert.match(owned.udHtml(), /Those dates overlap your trip/);
  await owned.dlg("close");
  await owned.wait(700);
  assert.equal(await saysFor(owned, BUILT4), NONE_SAVED, "an owned trip, refused");
});

// ---- Fix round 1, BF-2 to BF-8 ----
const shownTimes = (p) => p.w.events.filter((e) => e[0] === "paywall_shown").length;
const cardsUp = (p, what) => { assert.deepEqual([step(p), !!(p.ud && p.ud.open)], ["choice", false], what + ": the cards, with nothing over them"); assert.match(p.html(), /Which one sounds like you\?/, what); };
// from the cards: the trip again, its page, and back to it
async function worksAgain(p, key, price, what) {
  await p.pick(key);
  await p.click("unlock");
  assert.ok(isPage(p) && p.udHtml().includes("Unlock for " + price), what + ": Unlock works from the trip");
  const i = p.hist.i;
  await p.dlg("back");
  assert.deepEqual([step(p), p.ud.open, p.hist.i], ["reveal", false, i - 1], what + ": and Back to your trip goes back to it");
}

test("BF-2: Back while it says Checking…: the price opens nothing over the cards, adds nothing to the history and counts nothing as shown", async () => {
  for (const hold of ["TRIPS", ENT, "COMMERCE/offers"]) for (const n of [-1, -2]) {
    const what = hold + " " + n, p = await atTrip({});
    p.w.hold = hold;
    await p.click("unlock");
    assert.equal(p.text("q-status"), "Checking…", what);
    await p.move(n);
    const list = steps(p), i = p.hist.i, drawn = p.html(), at = step(p);
    p.w.release();
    await tick(30);
    assert.deepEqual([steps(p), p.hist.i, p.html(), step(p), shownTimes(p), p.w.checkouts, !!(p.ud && p.ud.open)], [list, i, drawn, at, 0, 0, false], what);
    if (n === -1) { cardsUp(p, what); await worksAgain(p, BUILT4, "$20.00", what); }
  }
  // Forward to the trip before the price arrives: it opens there
  const p = await atTrip({ hold: "COMMERCE/offers" });
  await p.click("unlock");
  await p.move(-1);
  await p.move(1);
  p.w.release();
  await tick(30);
  assert.ok(isPage(p) && shownTimes(p) === 1);
});

test("BF-2: Back behind the couldn't reach payments pop-up, then Try again: the pop-up goes, and no page opens over the cards", async () => {
  const p = await atTrip({ offersFail: true });
  await p.click("unlock");
  assert.ok(isPopup(p));
  await p.move(-1);
  p.w.offersFail = false;
  await p.dlg("retry");
  await tick(30);
  cardsUp(p, "Try again");
  assert.deepEqual([shownTimes(p), steps(p)], [0, TRIP]);
  await worksAgain(p, BUILT4, "$20.00", "Try again");
});

test("BF-2: a price that arrives once another trip is showing opens nothing over it, and that trip's Unlock shows its own price", async () => {
  for (const [from, to, price] of [[BUILT4, HAND, "$25.00"], [HAND, BUILT4, "$20.00"]]) {
    const p = await atTrip({ offersFail: true }, from);
    await p.click("unlock");
    await p.pick(to); // under the pop-up
    p.w.offersFail = false;
    p.w.hold = "COMMERCE/offers";
    await p.dlg("retry");
    p.w.release();
    await tick(30);
    assert.deepEqual([step(p), p.ud.open, shownTimes(p)], ["reveal", false, 0], from + " then " + to);
    await p.click("unlock");
    assert.ok(isPage(p) && p.udHtml().includes("Unlock for " + price), to + ": its own price");
  }
});

test("BF-2: an owned trip still saves after Back, as before; the two short pop-ups still show; and a 409 re-check with the page open still ends on the page", async () => {
  const p = await atTrip({ premium: true }, HAND);
  p.w.hold = ENT;
  await p.click("unlock");
  await p.move(-1);
  p.w.release();
  await tick(40);
  assert.match(p.html(), /Your trip is saved/);
  assert.deepEqual([p.w.saves.length, p.w.checkouts], [1, 0]);
  const c = await atTrip({ paidTrips: 1, hold: ENT });
  await c.click("unlock");
  await c.move(-1);
  c.w.release();
  await tick(30);
  assert.ok(isPopup(c) && /You've paid for a trip/.test(c.udHtml()));
  for (const n of [-1, -2, -3]) {
    const q = await atTrip({});
    await q.click("unlock");
    q.w.checkoutFails = 409;
    q.w.premium = true;
    q.w.hold = "COMMERCE/offers";
    await q.dlg("pay");
    q.w.moves = "slow";
    await q.quick(n); // refused: our step forward is still on its way
    q.w.checkoutFails = 0;
    q.w.release();
    await tick(30);
    await q.land();
    assert.ok(isPage(q) && /Unlock for \$15\.00/.test(q.udHtml()), n + "");
    assert.deepEqual(onPageEntry(q), [4, true]);
    sameTrip(q, n + "");
  }
});

test("BF-3: two quick presses, whichever of Back to your trip, Escape, the browser's Back and the quiz's own arrow they land on, end on the same trip, with nothing left in the history; later presses work", async () => {
  const press = {
    "Back to your trip": (p) => p.dlg("back"), Escape: (p) => p.escape(), "a forced Escape": (p) => p.hardEscape(),
    "browser Back": (p) => p.quick(-1), "the quiz's arrow": async (p) => { p.back.fire("click"); await tick(); },
  };
  for (const a of ["Back to your trip", "Escape", "a forced Escape", "browser Back"]) for (const b of ["the quiz's arrow", "browser Back", "Escape"]) for (const slow of [false, true]) {
    if (b === "Escape" && !/Back/.test(a)) continue; // two Escapes: there is nothing left for the second
    const what = a + ", then " + b + (slow ? " (our step lands late)" : ""), p = await atTrip({});
    for (const time of ["", " (the second time)"]) { // it opens twice: each close has its own half second
      await p.click("unlock");
      p.later(5000);
      if (slow) p.w.moves = "slow";
      await press[a](p);
      if (p.ud.open || b !== "Escape") await press[b](p);
      await p.land();
      p.w.moves = undefined;
      await tick(20);
      assert.deepEqual([p.ud.open, p.hist.i], [false, 3], what + time);
      sameTrip(p, what + time);
      assert.ok(p.hist.list.length <= 5 && !steps(p).slice(0, 4).some((x) => x.endsWith("*")), what + time + ": nothing left behind, " + steps(p));
      await p.move(1);
      assert.deepEqual([p.ud.open, p.hist.i], [false, 3], what + time + ": Forward opens nothing");
    }
    // a press of its own, later, does what it always has
    p.later(600);
    if (b === "the quiz's arrow") { p.back.fire("click"); await tick(); } else await p.move(-1);
    assert.equal(step(p), "choice", what + ": a later press");
    assert.match(p.html(), /Which one sounds like you\?/, what);
  }
});

test("BF-3: a second press that comes before the dialog's close event (Chrome handles a tap before that event's task) is part of the same Back", async () => {
  const first = { "Not now": (p) => p.dlg("later"), "Back to your trip": (p) => p.dlg("back") };
  const second = { "the quiz's arrow": async (p) => { p.back.fire("click"); await tick(); }, "browser Back": (p) => p.quick(-1) };
  for (const [a, one] of Object.entries(first)) for (const [b, two] of Object.entries(second)) {
    const what = a + ", then " + b + ", before the close event", p = await atTrip({});
    await p.click("unlock");
    p.later(5000);
    const closing = one(p); // it closes now; its close event comes on a later tick
    await two(p);
    await closing;
    await p.land();
    await tick(20);
    assert.deepEqual([p.ud.open, p.hist.i], [false, 3], what);
    sameTrip(p, what);
    p.later(600);
    if (b === "the quiz's arrow") { p.back.fire("click"); await tick(); } else await p.move(-1);
    assert.equal(step(p), "choice", what + ": a later press");
  }
});

test("BF-3: just after the page closes, anything else they choose still works at once: Start again, Unlock, and a finished save, with Back from it as it was", async () => {
  for (const [how, leave] of Object.entries(ALL)) {
    const p = await atTrip({});
    await p.click("unlock");
    await (how === "the browser's Back" ? p.quick(-1) : leave(p));
    await p.click("unlock");
    assert.ok(isPage(p) && onPageEntry(p)[1], how + ": Unlock");
    await (how === "the browser's Back" ? p.quick(-1) : leave(p));
    await p.click("again");
    await tick(20);
    assert.match(p.html(), /Where do you start\?/, how + ": Start again");
    assert.ok(!p.timers.includes(1000), how + ": at once, not after the wait for a lost move");
  }
  const p = await atTrip({});
  await p.click("unlock");
  await p.dlg("pay");
  p.w.paidTrips = 1;
  await p.complete();
  assert.match(p.html(), /Your trip is saved/);
  assert.deepEqual([steps(p), p.hist.i, p.timers.includes(1000)], [[...TRIP, "done"], 4, false]);
  await p.quick(-1);
  assert.match(p.html(), /Your trip is saved/);
  assert.deepEqual([steps(p), p.hist.i], [["heard", "account", "choice", "done", "done"], 3]);
});

test("BF-5: each time the page opens or changes, focus is on its title; a checkout that fails later puts it back on Unlock, unless they've moved it", async () => {
  const p = await atTrip({});
  const onTitle = (what) => assert.equal(p.focus, "title", what);
  await p.click("unlock");
  onTitle("opened");
  for (const status of [500, 503]) {
    p.w.hold = "COMMERCE/checkout";
    p.w.checkoutFails = status;
    await p.dlg("pay");
    assert.deepEqual([p.focus, p.ud.kid("pay").off, p.ud.kid("back").off, p.ud.kid("later").off], ["nothing", true, true, true], "its buttons are off, so it's lost");
    p.ud.scrollTop = 120;
    p.w.release();
    await tick(20);
    assert.match(p.text("u-err"), /We couldn’t reach the payment service/);
    assert.deepEqual([p.focus, p.ud.kid("pay").off, p.ud.scrollTop], ["pay", false, 120], "back on Unlock, with no jump");
  }
  // they moved it (to Terms) while it was out: it stays
  p.w.hold = "COMMERCE/checkout";
  await p.dlg("pay");
  assert.equal(p.text("u-err"), "", "and the old error goes while it tries again");
  p.ud.kid("terms").focus();
  p.w.release();
  await tick(20);
  assert.equal(p.focus, "terms");
  p.w.checkoutFails = 0;
  await p.dlg("pay");
  onTitle("the form");
  await p.dlg("later");
  await p.click("unlock");
  onTitle("opened again");
  await p.dlg("pay");
  p.w.hold = ENT;
  p.forms.at(-1).opts.onComplete();
  await tick();
  onTitle("saving");
  await p.hardEscape();
  onTitle("after a close it couldn't stop");
  p.w.release();
  await tick(60);
  onTitle("the paid wait");
  const q = await atTrip({ offersFail: true });
  await q.click("unlock");
  assert.equal(q.focus, "title", "a pop-up");
});

test("BF-6: Replace or Keep over a couldn't reach payments pop-up: Keep closes both, and Replace goes on as before", async () => {
  for (const act of ["keep", "replace"]) {
    const p = await atTrip({ trips: OLD_TRIP(), hangs: [{ on: "GET TRIPS", when: "lost" }] });
    await p.click("unlock");
    assert.ok(isPopup(p) && /We couldn’t check your saved trips/.test(p.udHtml()));
    await p.dlg("retry");
    assert.match(p.html(), /Your account already has a trip/);
    assert.ok(p.ud.open, "the pop-up is still under the question: closing it there would end the unlock");
    await p.click(act);
    if (act === "keep") {
      assert.match(p.html(), /Your trip is unchanged/);
      assert.equal(p.ud.open, false, "nothing over the final screen");
      assert.deepEqual([p.w.saves.length, p.w.checkouts, step(p)], [0, 0, "done"]);
    } else assert.ok(isPage(p) && /Unlock for \$20\.00/.test(p.udHtml()));
  }
});

test("BF-7: the pop-ups keep the page's rules: nothing closes one while a step runs, and a close the browser forces is undone, in Try again, Checking and saving a paid trip", async () => {
  const outs = { Escape: (p) => p.escape(), "a forced Escape": (p) => p.hardEscape(), "a close with no cancel at all": async (p) => { p.ud.close(); await tick(); }, "Not now": (p) => p.dlg("later"), Close: (p) => p.dlg("close") };
  for (const [how, leave] of Object.entries(outs)) {
    const p = await atTrip({ offersFail: true });
    await p.click("unlock");
    p.w.offersFail = false;
    p.w.hold = "COMMERCE/offers";
    await p.dlg("retry");
    for (let n = 0; n < 3; n++) {
      await leave(p);
      assert.ok(isPopup(p) && /We couldn’t reach the payment service/.test(p.udHtml()), how + ": Try again is running");
      assert.ok(["retry", "later"].every((b) => p.ud.kid(b).off), how + ": its buttons are off");
    }
    p.w.release();
    await tick(20);
    assert.ok(isPage(p) && /Unlock for \$20\.00/.test(p.udHtml()), how + ": and it goes on to the page");
    assert.equal(p.text("q-err"), "", how);
    for (const key of [BUILT4, HAND]) {
      const q = await atTrip(key === HAND ? { premium: true } : { paidTrips: 1 }, key);
      q.w.hold = "TRIPS";
      if (key === HAND) { q.w.hold = null; await tick(20); }
      if (key === BUILT4) { q.w.hold = null; await q.click("unlock"); q.w.hold = "TRIPS"; await q.dlg("go"); } else { q.w.answer = { "POST TRIPS": () => new Promise((r) => { q.w.release = () => r(res(200, { data: { id: "new" } })); }) }; await q.click("unlock"); await tick(20); }
      for (let n = 0; n < 3; n++) {
        await leave(q);
        assert.ok(isPopup(q) && /Saving your trip…/.test(q.udHtml()), how + ", " + key + ": still saving");
        assert.equal(q.focus, "title", how);
      }
      q.w.release();
      await tick(40);
      assert.match(q.html(), /Your trip is saved/, how + ", " + key);
      assert.equal(q.ud.open, false);
    }
  }
});

test("BF-8: a step that changed without being drawn is drawn once the page has gone: a typed address, and Forward twice onto a closed page's entry", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  p.location.hash = "#" + STEPS.indexOf("pace");
  await tick(20);
  assert.deepEqual([p.ud.open, step(p)], [false, "pace"]);
  await p.timeUp();
  assert.match(p.html(), /How active\?/, "the typed step");
  const q = await atTrip({});
  await q.click("unlock");
  await q.dlg("later");
  await q.move(-1);
  assert.match(q.html(), /Which one sounds like you\?/);
  await q.move(2);
  await tick(20);
  assert.deepEqual([step(q), q.hist.i, q.ud.open], ["reveal", 3, false]);
  assert.match(q.html(), /Unlock this trip/, "the trip, not the cards");
});

test("BF-8: a fresh page after a reload: checkout answers 409 because the first payment is on the account now; the re-check unlocks the trip with no other charge, for a trip and for Premium", async () => {
  for (const [key, has, price] of [[BUILT4, { paidTrips: 1 }, "$20.00"], [HAND, { premium: true }, "$25.00"]]) for (const trips of [[], OLD_TRIP()]) {
    const what = key + (trips.length ? ", with a trip already" : "");
    // before the reload: paid, and it hasn't shown yet
    const a = await atTrip({ trips }, key);
    await a.click("unlock");
    if (trips.length) await a.click("replace");
    await a.dlg("pay");
    await a.complete();
    assert.match(a.udHtml(), /will show on your account shortly/, what);
    // after it: nothing is remembered here (and nothing was stored), and the payment still hasn't shown, so it's for sale
    assert.deepEqual(Object.keys(a.store).filter((k) => !/^kg-(quiz|revealed|hint)$/.test(k)), [], what + ": no payment kept in the browser");
    const p = boot({ ...CHRIST_QT(), pick: key }, { trips, store: a.store });
    await p.signIn();
    await p.pick(key);
    await p.click("unlock");
    if (trips.length) await p.click("replace");
    assert.ok(isPage(p) && p.udHtml().includes("Unlock for " + price), what);
    // it shows between the price and the press, so the server won't sell again
    Object.assign(p.w, has, { checkoutFails: 409 });
    await p.dlg("pay");
    await tick(40);
    if (key === BUILT4) {
      assert.ok(isPage(p) && /You've paid for a trip that isn't saved yet\. Unlock this one at no charge\./.test(p.udHtml()), what + ": " + p.udHtml().slice(-300));
      await p.dlg("go");
      await tick(40);
    }
    assert.match(p.html(), /Your trip is saved/, what);
    assert.deepEqual([p.forms.length, p.w.checkouts, purchases(p), p.w.saves.map((s) => s.m), p.w.spends.length], [0, 0, 0, [trips.length ? "PUT" : "POST"], key === BUILT4 ? 1 : 0], what + ": saved once, nothing charged here");
  }
});

test("BF-8: after the form: the payment has to show before anything is saved, the trip on screen is what's saved, and the spend comes last", async () => {
  for (const key of [BUILT4, HAND]) {
    const p = await atTrip({}, key);
    await p.click("unlock");
    await p.dlg("pay");
    const from = p.w.calls.length;
    p.w.hold = ENT;
    p.forms[0].opts.onComplete();
    await tick(30);
    assert.deepEqual([p.w.calls.slice(from), p.w.sent.length, p.w.spends.length], [["GET " + ENT], 0, 0], "nothing until it shows");
    p.w[key === HAND ? "premium" : "paidTrips"] = key === HAND ? true : 1;
    p.w.release();
    await tick(40);
    assert.deepEqual(p.w.calls.slice(from), ["GET " + ENT, "POST TRIPS", ...(key === HAND ? [] : ["POST COMMERCE/trips/spend"])]);
    const t = req("../public/plan/builder.js").buildTrips(data, pack, CHRIST_QT()).find((x) => x.key === key);
    assert.deepEqual(p.w.sent[0].body.days.map((d) => d.items.map((i) => i.siteId)), t.days.map((d) => d.items.map((i) => i.siteId)), "the trip's own places, day by day");
    assert.match(p.html(), /Your trip is saved/);
  }
});

// ---- Fix round 1, BF-9 to BF-13 (from the review of the sample page) ----
const OWNED_LINE_3 = "Included with your Premium and yours to change.";
const accountReads = (p) => p.w.asked.filter((x) => x.startsWith("GET COMMERCE/entitlements")).length;

test("BF-9: a tap on its way as the page or a pop-up closes reaches nothing under it, whichever way it closes; keys work at once, taps again after 450 ms, and nothing stays blocked", async () => {
  const ways = { "Not now": (p) => p.dlg("later"), "Back to your trip": (p) => p.dlg("back"), Escape: (p) => p.escape(), "browser Back": (p) => p.quick(-1), "a pop-up's Not now": (p) => p.dlg("later") };
  for (const [how, leave] of Object.entries(ways)) for (const under of ["Start again", "a day", "the quiz's arrow", "Unlock"]) {
    const what = how + ", then a tap on " + under, p = await clocked({}, BUILT4);
    if (how === "a pop-up's Not now") { p.w.hangs = [{ on: "GET TRIPS", when: "before" }]; await p.click("unlock"); await p.wait(31000); assert.ok(isPopup(p), what); }
    else { await p.click("unlock"); await p.wait(20); assert.ok(isPage(p), what); }
    await leave(p);
    const s = step(p), was = view(p), html = p.html();
    assert.ok(!p.ud.open && p.calm, what + ": closed, and taps on the quiz paused");
    if (under === "Start again") await p.tap("again"); else if (under === "a day") await p.tap("tv-day", "2"); else if (under === "the quiz's arrow") await p.tapBack(); else await p.tap("unlock");
    await p.wait(10);
    assert.deepEqual([step(p), view(p), p.html() === html, !!p.ud.open, p.w.dropped], [s, was, true, false, 1], what + ": nothing under it took the tap");
    await p.click("tv-view", "days"); // a key (or a screen reader) works at once
    assert.equal(openDay(p)[0], "days", what + ": a key works at once");
    await p.wait(440);
    assert.ok(!p.calm, what + ": nothing stays blocked");
    await p.tap("tv-view", "trip");
    assert.equal(openDay(p)[0], "trip", what + ": a tap works again");
    noTimers(p, what);
  }
  // a tap that comes before the dialog's close event (Chrome handles a tap before that event's task)
  for (const under of ["again", "tv-day"]) {
    const p = await clocked({}, BUILT4);
    await p.click("unlock");
    await p.wait(20);
    const s = step(p), was = view(p), closing = p.dlg("later");
    await p.tap(under, under === "tv-day" ? "2" : undefined);
    await closing;
    await p.wait(10);
    assert.deepEqual([step(p), view(p), p.w.dropped], [s, was, 1], under + ", before the close event");
    await p.wait(500);
    noTimers(p, under);
  }
  // the quiz's arrow by a key, straight after the page closes: it works (only a tap is part of the same Back)
  const k = await clocked({}, BUILT4);
  await k.click("unlock");
  await k.wait(20);
  await k.dlg("later");
  await k.keyBack();
  await k.wait(10);
  assert.equal(step(k), "choice", "the arrow by a key, at once");
  await k.wait(500);
  noTimers(k, "the arrow by a key");
});

test("BF-10: once an unlock has read the account, its answer counts: a Premium that has gone can't save a hand-checked trip, by its button, or by a save or a Replace sent without one", async () => {
  const p = await shown(CHRIST_QT(), HAND, { premium: true });
  await tick(30);
  assert.deepEqual([line(p), topButton(p)], [OWNED_LINE_3, OWNED], "read: Premium");
  p.w.premium = false; // refunded, say
  await p.click("unlock");
  assert.ok(isPage(p) && /Unlock for \$25\.00/.test(p.udHtml()), "the unlock's own read: no Premium, so the price");
  assert.deepEqual([line(p), topButton(p)], [MORE_LINE, UNLOCK], "and the trip under it says so");
  await p.dlg("later");
  await tick(20);
  assert.deepEqual([line(p), topButton(p)], [MORE_LINE, UNLOCK], "after Not now");
  await p.click("save");
  await tick(20);
  assert.ok(isPage(p), "a save sent without its button opens the price");
  await p.dlg("later");
  await tick(20);
  await p.click("replace");
  await tick(20);
  await p.dlg("later");
  await tick(20);
  assert.deepEqual([p.w.saves.length, p.w.checkouts, p.w.spends.length], [0, 0, 0], "nothing saved");
  // and back: Premium again (bought in the app, say): the unlock reads it, and saves it as owned
  p.w.premium = true;
  await p.click("unlock");
  await tick(30);
  assert.deepEqual([p.w.saves.length, p.w.checkouts], [1, 0], "Premium again: saved, nothing bought");
});

test("BF-10: an older read of the account that answers after the unlock's own read changes nothing", async () => {
  for (const was of [true, false]) {
    const q = await shown(CHRIST_QT(), HAND, { premium: was, hold: ENT });
    const old = q.w.held[0];
    q.w.hold = null;
    q.w.premium = false;
    await q.click("unlock"); // its own read: no Premium
    assert.ok(isPage(q) && /Unlock for \$25\.00/.test(q.udHtml()));
    q.w.premium = true; // the older read says Premium
    old.go();
    await tick(30);
    assert.deepEqual([line(q), topButton(q)], [MORE_LINE, UNLOCK], "Premium " + was + ": the older answer isn't used");
    q.w.premium = false;
    await q.dlg("later");
    await tick(20);
    await q.click("save");
    await tick(20);
    assert.deepEqual([q.w.saves.length, isPage(q)], [0, true], "Premium " + was + ": a save opens the price");
  }
});

test("BF-11: a late Premium answer changes only the line's words and the button, found by the line's own id, and an owned trip drawn later says the same", async () => {
  const p = await shown(CHRIST_QT(), HAND, { premium: true, hold: ENT });
  p.root.innerHTML = p.root.innerHTML.replace('<p class="q-kicker">', '<p class="q-lead">Why this trip?</p><p class="q-kicker">'); // another line of that class, above it
  p.root.scrollTop = 300;
  p.w.release();
  await tick(30);
  assert.deepEqual([line(p), topButton(p), p.html().includes('<p class="q-lead">Why this trip?</p>')], [OWNED_LINE_3, OWNED, true], "only its own line");
  assert.equal(p.root.scrollTop, 300, "taller words and a taller button, in the bar at the foot: the trip stays where it was on the screen, with no scroll");
  await p.move(-1);
  await p.pick(HAND);
  assert.deepEqual([line(p), topButton(p)], [OWNED_LINE_3, OWNED], "drawn again, owned: the same words");
});

test("BF-12: when the page or a pop-up closes, focus goes back to Unlock, with no scroll, while it's there", async () => {
  const ways = { "Not now": (p) => p.dlg("later"), "Back to your trip": (p) => p.dlg("back"), Escape: (p) => p.escape(), "browser Back": (p) => p.move(-1) };
  for (const [how, leave] of Object.entries(ways)) {
    const p = await atTrip({});
    await p.click("unlock");
    assert.equal(p.focus, "title", how + ": the page's title first");
    await leave(p);
    await tick(20);
    assert.deepEqual([p.ud.open, p.focus], [false, "unlock"], how);
  }
  const q = await atTrip({ offersFail: true });
  await q.click("unlock");
  assert.ok(isPopup(q));
  await q.dlg("later");
  await tick(20);
  assert.equal(q.focus, "unlock", "a pop-up");
  // saved: the saved screen draws its own focus, and Unlock has gone
  const s = await atTrip({ paidTrips: 1 });
  await s.click("unlock");
  await s.dlg("go");
  await tick(30);
  assert.ok(/Your trip is saved/.test(s.html()) && s.focus !== "unlock", "saved");
});

// (that a different account's sign-in clears the earlier one's question and trip: quiz.test.js, the account screen; no way to it
// through the page was found, as Keep holds the saved screen and Start again, a 401 and a reload start acct again)
test("BF-12: a Replace sent without its button, with no question asked of this account, sends nothing and throws nothing", async () => {
  for (const key of [FREE, BUILT]) {
    const p = boot(CHCH(2), { trips: OLD_TRIP() });
    await p.signIn();
    await p.pick(key);
    await p.click("replace");
    await tick(20);
    assert.deepEqual([p.w.saves.length, p.w.calls.filter((c) => /PUT/.test(JSON.stringify(c))).length], [0, 0], key);
    assert.doesNotMatch(p.html(), /id="q-err" role="alert">[^<]/, key + ": and no error, as nothing went wrong");
  }
});

test("BF-12: steps waiting for the page's move check they still apply, and one can't stop the rest: Back, then Start again, ends on the first question", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  p.w.moves = "slow"; // the step off the page's entry lands late, so the presses wait for it
  await p.dlg("later");
  p.later(600);
  await p.keyBack(); // the quiz's ‹ Back
  await p.click("again"); // Start again: the answers go
  await p.land();
  p.w.moves = undefined;
  await tick(30);
  assert.match(p.html(), /Where do you start\?/, "Start again ran: " + p.html().slice(0, 120));
  assert.equal(step(p), "start");
});

test("BF-12: two presses of the quiz's arrow that both wait for the page's move go back one step, from where they were pressed", async () => {
  const p = await atTrip({});
  await p.click("unlock");
  p.w.moves = "slow";
  await p.dlg("later");
  p.later(600);
  await p.keyBack();
  await p.keyBack();
  await p.land();
  p.w.moves = undefined;
  await tick(30);
  assert.equal(step(p), "choice", "one step: both were pressed on the trip");
});

test("BF-13: a built or a free trip makes no account read; a hand-checked one makes one", async () => {
  for (const [key, answers, n] of [[BUILT4, CHRIST_QT(), 0], [FREE, CHCH(2), 0], [BUILT, CHCH(2), 0], [HAND, CHRIST_QT(), 1]]) {
    const p = await shown(answers, key, {});
    await tick(30);
    await p.click("tv-view", "days");
    await p.click("tv-view", "trip");
    assert.equal(accountReads(p), n, key);
  }
});

test("BF-13: back from the cards to the same trip, the open view and day stay; another trip opens on Trip", async () => {
  const p = await shown(CHRIST_QT(), BUILT4, {});
  await p.click("tv-view", "days");
  await p.click("tv-tab", "2");
  assert.deepEqual(openDay(p), ["days", "2"]);
  await p.move(-1);
  assert.equal(step(p), "choice");
  await p.pick(BUILT4);
  assert.deepEqual(openDay(p), ["days", "2"], "the same trip: as it was");
  await p.move(-1);
  await p.pick(HAND);
  assert.equal(openDay(p)[0], "trip", "another trip: on Trip");
});

// ---- Part F: from the Headspace comparison (F-1 to F-4), and F-6 and F-7 from the paywall re-review ----
const NOT_ANDROID = "<b>Kiwi Guide isn't available on Android.</b> To use your trip, you'll need an iPhone or iPad.";
const UA_ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const UA_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
// (every kind of browser, one by one: quiz.test.js, onAndroid)
const NAVS = {
  "an Android phone": [{ userAgent: UA_ANDROID }, true],
  "an Android tablet": [{ userAgent: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" }, true],
  "an iPhone": [{ userAgent: UA_IPHONE }, false],
  "an iPad that says it's a Mac": [{ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15", maxTouchPoints: 5 }, false],
  Windows: [{ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", userAgentData: { platform: "Windows" } }, false],
  // fix round 1 (I-1): Chrome's default "desktop site" on a large Android tablet says Linux, hints and all; a Linux desktop has no touch
  "an Android tablet in Chrome's desktop mode": [{ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", maxTouchPoints: 5, userAgentData: { platform: "Linux", mobile: false } }, true],
  "a Linux desktop": [{ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", maxTouchPoints: 0, userAgentData: { platform: "Linux", mobile: false } }, false],
  "a browser that says nothing": [undefined, false],
  "a browser that hides what it is": [{ get userAgent() { throw new Error("hidden"); } }, false],
};
const stepOne = (p) => (p.html().match(/<li><b>1<\/b><span>Get Kiwi Guide(.*?)<a class="badge" href="https:\/\/apps\.apple\.com\/[^"]*"><img src="\/img\/app-store-badge-black\.svg"/) || [])[1];

test("F-1: the paywall says it's for iPhone and iPad; on Android a notice comes first under the title, and the done page says the same with the App Store badge; nowhere else", async () => {
  for (const [what, [nav, android]] of Object.entries(NAVS)) for (const key of [BUILT4, HAND]) {
    const name = what + ", " + key, p = await atTrip({ nav }, key);
    await p.click("unlock");
    assert.ok(isPage(p), name);
    const [, body, bar] = tops(p.udHtml());
    assert.ok(body.startsWith('<div class="q-body"><h2 id="u-h">Unlock this trip</h2>' + (android ? '<p class="q-warn">' + NOT_ANDROID + "</p>" : "") + '<div class="q-paytrip">'), name + ": " + body.slice(0, 240)); // (then G-3's trip)
    assert.equal((p.udHtml().match(/Android/g) || []).length, android ? 1 : 0, name + ": once, and only there");
    // (the paywall's round 4: For iPhone and iPad is in How it works and the questions, always; the bar's caption says how it's paid)
    assert.ok(body.includes("<b>Get the app.</b> For iPhone and iPad. Sign in with the same account."), name + ": How it works, always");
    assert.ok(body.includes("<summary>Do I need the app?</summary><p>Yes. Your trip and everything included are in the Kiwi Guide app, for iPhone and iPad.</p>"), name + ": and the questions");
    assert.match(bar, /<p class="q-once"><b>One payment\. No subscription\.<\/b> <span class="q-secure">Paid via Stripe\.<\/span> <a href="\/terms\/" target="_blank" rel="noopener">Terms<\/a><\/p>/, name + ": the bar, always (Paid via Stripe its own span: very short screens leave it out, styles.css)");
    assert.doesNotMatch(p.html(), /Android|iPhone and iPad/, name + ": not on the trip under it");
  }
  for (const [what, [nav, android]] of Object.entries(NAVS)) {
    const p = await atTrip({ nav, paidTrips: 1 }); // a paid trip left: no charge, straight to the done page
    await p.click("unlock");
    await p.dlg("go");
    await tick(30);
    assert.match(p.html(), /Your trip is saved/, what);
    assert.equal(stepOne(p), android ? '<span class="q-warn">' + NOT_ANDROID + "</span>" : "<small>For iPhone and iPad</small>", what + ": under Get Kiwi Guide, then the badge");
    assert.match(p.html(), /<li><b>2<\/b><span>Sign in with a@b\.nz, and open Trips\.<\/span><\/li>/, what + ": the second step as it was");
  }
});

test("F-1: the notice only warns: on Android, paying makes the same calls, events, forms, saves and spends as anywhere else", async () => {
  const run = async (nav) => {
    const p = await atTrip({ nav });
    await p.click("unlock");
    const notice = p.udHtml().includes(NOT_ANDROID), button = (p.udHtml().match(/<button type="button" class="q-cta" data-u="pay">[^<]*<\/button>/) || [])[0];
    await p.dlg("pay");
    await tick(20);
    p.w.paidTrips = 1;
    await p.complete();
    await tick(40);
    assert.match(p.html(), /Your trip is saved/);
    return [notice, { button, asked: p.w.asked, events: p.w.events, forms: p.forms.map((f) => [f.key, f.secret, f.mounted, f.destroyed]), sent: p.w.sent.map((s) => [s.name, s.body]), spends: p.w.spends, checkouts: p.w.checkoutOffers, history: steps(p) }];
  };
  const [shown, onAndroid] = await run({ userAgent: UA_ANDROID }), [notShown, onIphone] = await run({ userAgent: UA_IPHONE }), [, unknown] = await run(undefined);
  assert.deepEqual([shown, notShown], [true, false]);
  assert.match(onAndroid.button, /Unlock for \$20\.00/);
  assert.deepEqual(onAndroid, onIphone);
  assert.deepEqual(onAndroid, unknown);
});

// The sign-up's round 3 and the questions' round 2 (owner, 2026-12-03): the title itself says the trip comes next, the way to the
// other mode under it; no grey kicker over the account step or over How did you hear about us (the old grey lines have gone)
test("F-2, F-3: the account step's title says their trip comes next (nothing there while resetting a password); How did you hear about us is the question alone, the trip so far under it", async () => {
  const p = boot(CHRIST_QT());
  await tick();
  const title = () => (p.html().match(/^<h1 tabindex="-1">([^<]*)<\/h1>/) || [])[1];
  const lead = () => (p.html().match(/<\/h1><p class="q-lead">(.*?)<\/p>/) || [])[1];
  const to = (m, label) => '<button type="button" class="q-link" data-act="mode" data-val="' + m + '">' + label + "</button>";
  assert.deepEqual([step(p), title(), lead()], ["account", "Create your account and we’ll build your trip", "Already have one? " + to("signin", "Sign in")], "creating an account");
  await p.click("mode", "signin");
  assert.deepEqual([title(), lead()], ["Sign in and we’ll build your trip", "Use your Kiwi Guide account. New here? " + to("create", "Create account")], "signing in");
  await p.click("mode", "forgot");
  assert.deepEqual([title(), lead()], ["Reset your password", "We’ll email you a link to choose a new password."], "resetting a password");
  assert.doesNotMatch(p.html(), /build your trip/, "nothing about the trip while resetting a password");
  await p.click("mode", "create");
  assert.equal(title(), "Create your account and we’ll build your trip");
  assert.doesNotMatch(p.html(), /q-kicker/, "no kicker over it");
  await p.go("heard");
  assert.match(p.html(), /^<div class="q-ask"><h1 tabindex="-1">How did you hear about us\?<\/h1><\/div>/);
  assert.match(p.html(), /<div class="q-sofar">.*<p>Your trip so far<\/p>/, "the trip so far at its foot");
  assert.doesNotMatch(p.html(), /q-kicker|Almost there|Last one|Last step/);
});

test("F-4: a card whose words need more than 96px is let out to fit them, measured with every card let out; the rest keep today's cap; again when the window changes or the fonts arrive", async () => {
  const card = (natural) => ({ natural, classList: { on: new Set(), add(n) { this.on.add(n); }, remove(n) { this.on.delete(n); }, toggle(n, v) { if (v) this.on.add(n); else this.on.delete(n); }, contains(n) { return this.on.has(n); } },
    get offsetHeight() { return this.classList.contains("q-fit") ? Math.max(56, this.natural) : Math.min(96, Math.max(56, this.natural)); } });
  const cards = [40, 60, 96, 97, 140].map(card), out = () => cards.map((c) => c.classList.contains("q-fit"));
  const p = boot(CHRIST_QT(), { cards });
  await tick();
  for (const s of ["season", "pace", "heard"]) { cards.forEach((c) => c.classList.add("q-fit")); await p.go(s); assert.deepEqual(out(), [false, false, false, true, true], s + ": drawn"); }
  cards[4].natural = 80; // a wider window: its words fit now
  cards[0].natural = 130; // and these need more
  p.w.resized();
  assert.deepEqual(out(), [true, false, false, true, false], "the window changed");
  cards[0].natural = 50;
  cards[2].natural = 110; // the web font is wider than the one shown first
  p.w.fontsIn();
  assert.deepEqual(out(), [false, false, true, true, false], "the fonts arrived");
});

// (fix round 1 of the port, the review's M1: the line and the button are in the bar seen at the screen's foot, after everything else,
// so their growing words move nothing above them: the page never scrolls for them, wherever the visitor is)
test("F-6: a late Premium answer, wherever the visitor is on the page: no scroll, so nothing they are reading moves, however much the words grow", async () => {
  for (const [from, to] of [[0, 0], [30, 30], [40, 40], [41, 41], [300, 300], [500, 500]]) {
    const p = await shown(CHRIST_QT(), HAND, { premium: true, hold: ENT });
    p.root.scrollTop = from;
    p.w.release();
    await tick(30);
    assert.deepEqual([line(p), topButton(p), p.root.scrollTop], [OWNED_LINE, OWNED, to], "scrolled " + from);
  }
});

// F-7: a paid or owned unlock that can't go on as it was chosen starts afresh for the same trip, at no charge. Fix round 1 (owner,
// 2026-12-02): in the same press that finds it, with no "couldn't check" first; and a fresh unlock saves with no no-charge screen.
const partOnly = (p) => { const out = itemIds(p.w.trips[0])[0]; p.w.trips[0].days.forEach((d) => { d.items = d.items.filter((i) => i.id !== out); }); };
const ASKS = /Your account already has a trip/;
const CHECKED = /couldn't check|You've paid for a trip that isn't saved yet/;
// every way to press again: Try again, or leaving the page (Close, Back to your trip, the browser's Back) and then Unlock (M-2)
const AGAIN = OUTS;

test("F-7 (#17): only part of a lost save is there (they took a stop out in the app): the press that finds it asks Replace or Keep straight away, however it's made; Replace saves at no charge with no other screen; nothing paid or spent twice, no second trip, the same spend id", async () => {
  for (const kind of ["paid", "owned"]) for (const [how, again] of Object.entries(kind === "paid" ? AGAIN : { "Try again": AGAIN["Try again"], "Close, then Unlock": AGAIN["Close, then Unlock"] })) for (const choice of ["replace", "keep"]) {
    const what = kind + ", " + how + ", " + choice;
    let p;
    if (kind === "paid") { p = await toForm(await clocked({})); await payNow(p, [{ on: "POST TRIPS", when: "after" }]); }
    else { p = await clocked({ premium: true }, HAND); p.w.hangs = [{ on: "POST TRIPS", when: "after" }]; await p.click("unlock"); }
    await freed(p);
    assert.ok(p.udHtml().includes(kind === "paid" ? UNSURE : UNSURE_OWNED), what + ": the save got no answer");
    partOnly(p);
    const theirs = copy(p.w.trips), from = p.w.asked.length;
    await again(p);
    await p.wait(5000);
    assert.match(p.html(), ASKS, what + ": asked in the same press: " + p.html().slice(0, 120));
    assert.doesNotMatch(p.udHtml(), CHECKED, what + ": with no couldn't check, and no no-charge screen");
    assert.deepEqual([p.w.asked.slice(from), p.w.sent.length, p.w.trips], [["GET TRIPS", "GET TRIPS"], 1, theirs], what + ": the look, then their trips read again; nothing sent, and theirs as they left it");
    await p.click(choice);
    await p.wait(5000);
    if (choice === "keep") {
      assert.ok(/Your trip is unchanged/.test(p.html()) && !p.ud.open, what);
      assert.deepEqual([p.w.trips, p.w.sent.length], [theirs, 1], what + ": theirs, untouched");
      ends(p, what, kind === "paid" ? { spends: 0 } : { spends: 0, payments: 0 });
      continue;
    }
    assert.ok(savedNow(p), what + ": saved at no charge, with no other screen: " + p.udHtml().slice(-200));
    assert.deepEqual([p.w.trips.map((t) => t.id), asks(p, "PUT TRIPS/" + theirs[0].id), asks(p, "POST TRIPS")], [[theirs[0].id], 1, 1], what + ": the trip they chose to replace, replaced once; no second trip");
    assert.deepEqual(p.w.spends, kind === "paid" ? ["uuid-1"] : [], what + ": spent once, with the id made when Unlock was first pressed");
    ends(p, what, kind === "paid" ? {} : { spends: 0, payments: 0 });
  }
});

test("F-7 (#23): they chose Replace, its save never got there, and they changed that trip in the app: the press that finds it asks about it as it is now, straight away; it's only written over if they choose Replace again", async () => {
  for (const [how, again] of Object.entries(AGAIN)) for (const choice of ["replace", "keep"]) {
    const what = how + ", " + choice, p = await toForm(await clocked({ trips: [THEIRS()] }));
    await payNow(p, [{ on: "PUT TRIPS/theirs", when: "before" }]);
    await freed(p);
    assert.ok(p.udHtml().includes(UNSURE), what + ": the save got no answer");
    p.w.trips[0].title = "Our trip"; // changed in the app
    const was = copy(p.w.trips), from = p.w.asked.length;
    await again(p);
    await p.wait(5000);
    assert.match(p.html(), /Your account already has a trip[^]*Our trip/, what + ": asked about it as it is now, in the same press");
    assert.doesNotMatch(p.udHtml(), CHECKED, what);
    assert.deepEqual([p.w.asked.slice(from), p.w.trips, p.w.sent.length], [["GET TRIPS", "GET TRIPS"], was, 1], what + ": nothing sent");
    await p.click(choice);
    await p.wait(5000);
    if (choice === "keep") {
      assert.ok(/Your trip is unchanged/.test(p.html()), what);
      assert.deepEqual([p.w.trips, p.w.sent.length], [was, 1], what + ": theirs, untouched");
      ends(p, what, { spends: 0 });
      continue;
    }
    assert.ok(savedNow(p), what + ": saved with no other screen: " + p.udHtml().slice(-200));
    assert.deepEqual([p.w.trips.map((t) => t.id), p.w.trips[0].title, asks(p, "POST TRIPS"), asks(p, "PUT TRIPS/theirs"), p.w.spends], [["theirs"], built(CHRIST_QT(), BUILT4).label, 0, 2, ["uuid-1"]], what + ": replaced, as they chose again");
    ends(p, what);
  }
});

test("F-7: they chose Replace, then deleted that trip in the app (its save answers 404, or a page that can't be read, every time): the press that finds it reads their trips again and saves it as new, or asks about the trip they have now, straight away", async () => {
  const OTHER = () => THEIRS({ id: "other", title: "Another trip", startDate: "2021-01-01", endDate: "2021-01-02" });
  for (const [what, hangs] of [["a 404", []], ["a 404 that can't be read, every time", [{ on: "PUT TRIPS/theirs", when: "garbled", status: 404, times: 99 }]]]) for (const other of [false, true]) {
    const name = what + (other ? ", another trip there" : ""), p = await toForm(await clocked({ trips: [THEIRS()] }));
    p.w.trips = other ? [OTHER()] : []; // deleted in the app
    await payNow(p, hangs);
    await p.wait(5000);
    if (hangs.length) {
      assert.ok(p.udHtml().includes(UNSURE), name + ": an answer that can't be read isn't known, so it says so (as before)");
      await p.dlg("retry"); // the look finds their trip gone
      await p.wait(5000);
    }
    if (other) {
      assert.match(p.html(), /Your account already has a trip[^]*Another trip/, name + ": asked about the trip they have now, in the same press");
      assert.doesNotMatch(p.udHtml(), CHECKED, name);
      await p.click("replace");
      await p.wait(5000);
    }
    assert.ok(savedNow(p), name + ": " + p.udHtml().slice(-200));
    const after = p.w.asked.slice(p.w.asked.lastIndexOf("PUT TRIPS/theirs") + 1);
    assert.deepEqual(after, [...(hangs.length ? ["GET TRIPS"] : []), "GET TRIPS", "GET " + ENT, other ? "PUT TRIPS/other" : "POST TRIPS", "POST COMMERCE/trips/spend"], name + ": the look (when it couldn't tell), their trips and the account read again, then the one save and the spend");
    assert.deepEqual([asks(p, "PUT TRIPS/theirs"), p.w.trips.length, p.w.spends], [1, 1, ["uuid-1"]], name + ": never sent to the deleted trip again; one trip, spent once with the first id");
    ends(p, name);
  }
});

test("F-7: the question asked over the page is answered first: Checking… while it reads, then the browser's Back leaves both up, and Replace saves at no charge", async () => {
  const p = await toForm(await clocked({}));
  await payNow(p, [{ on: "POST TRIPS", when: "after" }]);
  await freed(p);
  partOnly(p);
  p.w.hold = "TRIPS";
  await p.dlg("retry");
  await p.wait(100); // the look's read waits
  p.w.release();
  p.w.hold = "TRIPS"; // the look answers; the fresh unlock's own read waits
  await p.wait(100);
  assert.deepEqual([isPage(p), /Checking…/.test(p.udHtml()), CHECKED.test(p.udHtml()), pressable(p)], [true, true, false, []], "while it reads their trips: Checking…, and nothing of the error before");
  p.w.release();
  await p.wait(5000);
  assert.ok(isPage(p) && ASKS.test(p.html()), "the question, over the page");
  await p.move(-1);
  await p.wait(1500);
  assert.deepEqual([isPage(p), ASKS.test(p.html()), step(p), onPageEntry(p)], [true, true, "reveal", [4, true]], "Back: nothing closes, and the page keeps its entry");
  await p.click("replace");
  await p.wait(5000);
  assert.ok(savedNow(p), p.udHtml().slice(-200));
  ends(p, "Back, then Replace");
});

test("F-7: the question asked over a pop-up (an owned trip's): Checking… with its own Close, so after the browser's Back to the cards nothing is stuck over them, and the trip still saves", async () => {
  const p = await clocked({ premium: true }, HAND);
  p.w.hangs = [{ on: "POST TRIPS", when: "after" }];
  await p.click("unlock");
  await freed(p);
  partOnly(p);
  await p.dlg("retry");
  await p.wait(5000);
  assert.ok(isPopup(p) && ASKS.test(p.html()) && /Checking…/.test(p.udHtml()) && !CHECKED.test(p.udHtml()), "asked straight away, over the pop-up");
  await p.move(-1);
  await p.wait(1500);
  assert.equal(step(p), "choice", "Back: the cards, as Back from the question always went");
  assert.deepEqual(pressable(p), ["close"], "the pop-up over them can still be closed");
  await p.dlg("close");
  await p.wait(700);
  assert.ok(!p.ud.open, "and closed");
  const esc = await clocked({ premium: true }, HAND);
  esc.w.hangs = [{ on: "POST TRIPS", when: "after" }];
  await esc.click("unlock");
  await freed(esc);
  partOnly(esc);
  await esc.dlg("retry");
  await esc.wait(5000);
  await esc.move(-1);
  await esc.wait(1500);
  assert.equal((await esc.escape()).prevented, false, "Escape closes it too, once the question has gone");
  await esc.wait(700);
  assert.ok(!esc.ud.open);
  ends(esc, "owned, Back, then Escape", { spends: 0, payments: 0 });
  await p.pick(HAND);
  await p.wait(10);
  await p.click("unlock");
  await p.wait(5000);
  assert.match(p.html(), ASKS);
  await p.click("replace");
  await p.wait(5000);
  assert.ok(savedNow(p), p.udHtml().slice(-200));
  assert.deepEqual([p.w.trips.length, asks(p, "POST TRIPS"), p.w.spends], [1, 1, []]);
  ends(p, "owned, Back, Close, then Unlock", { spends: 0, payments: 0 });
});

// M1 (Part T): the stand-in browser says which host it plays, the preview, so its payments go to staging with Stripe's test key
// (pay.js's payTarget). At kiwiguide.app pay.js's live key opens it against production (switch-on, below).
test("the stand-in browser is at the preview host: checkout goes to staging, and the form gets Stripe's test key", async () => {
  const p = boot(CHRIST_QT());
  assert.equal(p.location.hostname, "paid-kiwiguide.blacksands.workers.dev");
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay");
  assert.ok(p.w.calls.includes("POST COMMERCE/checkout"), "the stand-in server only answers the staging address");
  assert.deepEqual(p.forms.map((f) => f.key), ["pk_test_51UFQzuKL24Ka53qRKEZ0uiS1Aqt8pYfism0Fxv9E5BRAVMJAxgXFpVSsKYQKhrC6xYsrnFJVxlegz1EO6tLMv7dj00JwOUhA2W"]);
});

// ---- Part G: a trip that feels like theirs ----
// G-3: the paywall's card, as drawn (the paywall's round 4): the trip's own photos (quiz.js heroPhotos), then its name (in groups
// that wrap whole), then where it goes and its days and when (the page's dots: the centred one), each line read as its words.
// G-4: How it works, word for word
const payCard = (html) => { const at = html.indexOf('<div class="q-paytrip">'); return at < 0 ? "" : html.slice(at, html.indexOf("</p></div>", at) + 10); };
const payTrip = (html) => { const c = payCard(html), ps = [...c.matchAll(/<p>(.*?)<\/p>/g)].map((m) => m[1].replace(/<[^>]*>/g, "")); return { name: ps[0], line: ps[1], photos: (c.match(/<img /g) || []).length }; };
const HOW_IT_WORKS = '<h3>How it works</h3><ol class="q-inc q-how" role="list">' +
  '<li><span class="q-n">1</span><span><b>Pay here.</b> Then we save your trip to your account.</span></li>' +
  '<li><span class="q-n">2</span><span><b>Get the app.</b> For iPhone and iPad. Sign in with the same account.</span></li>' +
  '<li><span class="q-n">3</span><span><b>Open Trips.</b> Your trip is there, ready to change.</span></li></ol>';
// the long page's other parts, in their order (quiz.js dayStrip, SHOTS, FAQ), and the line under the trip for every offer
const DAYS_PART = '<section class="q-more"><h3 id="u-days-h">Your trip, day by day</h3>', SHOTS_PART = '<section class="q-more"><h3>What the app looks like</h3>', FAQ_PART = '<section class="q-more"><h3>Questions</h3>';
const PAID = "Pay once and your trip is saved to your account, ready in the Kiwi Guide app.";
const { whyBoxes } = req("../public/plan/quiz.js"), TV = req("../public/plan/tripview.js");
const WHY_ICON = { Pace: "footprints", Driving: "car", Interests: "camera", Food: "utensils" }; // (the app's icons: tripview.js)
const cardName = (p, key) => (p.html().match(new RegExp('data-val="' + key + '">.*?<strong>([^<]*)</strong>')) || [])[1];
// the title, read as its words (the trip page's is in groups that wrap whole)
const h1 = (p) => { const m = p.html().match(/<h1 tabindex="-1">(.*?)<\/h1>/); return m ? m[1].replace(/<[^>]*>/g, "") : undefined; };

test("G-1: one name everywhere: the trip card, the trip page, the paywall and the done page say it, the trip is saved under it, and it never says Your", async () => {
  // (Christchurch and back in 2 days at an easy pace, 2 hours' driving: no town between)
  for (const [key, answers, w0] of [[BUILT4, CHRIST_QT(), {}], [BUILT, { ...ANSWERS("christchurch", "christchurch", 2), pace: "easy", drive: 120 }, {}], [BUILT, ANSWERS("christchurch", "christchurch", 2), {}], [HAND, CHRIST_QT(), {}], [BUILT4, CHRIST_QT(), { trips: OLD_TRIP() }]]) {
    const name = built(answers, key).label, what = key + " (" + name + ")" + (w0.trips ? ", replacing their trip" : "");
    assert.doesNotMatch(name, /\byour\b/i);
    if (key === BUILT && answers.pace === "easy") assert.equal(name, "Custom 2-Day Christchurch Trip");
    if (key === HAND) assert.equal(name, "Christchurch to Queenstown via Tekapo and Mount Cook", "a hand-checked trip keeps its own");
    const p = boot(answers, w0);
    await p.signIn();
    await p.go("choice");
    assert.equal(cardName(p, key), text(name), what + ": the card");
    await p.click("pick", key);
    assert.equal(h1(p), text(name), what + ": the trip page");
    await p.click("unlock");
    if (w0.trips) { assert.match(p.html(), /Your account already has a trip/); await p.click("replace"); }
    assert.equal(payTrip(p.udHtml()).name, text(name).replace(/&#39;/g, "'"), what + ": the paywall");
    await p.dlg("pay");
    if (key === HAND) p.w.premium = true; else p.w.paidTrips = 1;
    await p.complete();
    assert.deepEqual(p.w.saves.map((s) => [s.m, s.title]), [[w0.trips ? "PUT" : "POST", name]], what + ": saved under it");
    assert.ok(p.html().includes('<h1 tabindex="-1">Your trip is saved</h1><p class="q-lead">' + text(name) + "</p>"), what + ": the done page");
  }
});

test("G-2: Why this trip? stands where the long sentence was, for built and hand-checked trips, with boxes true of the trip; the Nothing for line and the activity lines stay", async () => {
  const answers = { ...CHRIST_QT(), into: ["Scenic", "Walks"], activities: ["stargazing", "wine"] };
  for (const key of [BUILT4, HAND]) {
    const p = await shown(answers, key), t = built(answers, key);
    const boxes = whyBoxes(t, answers, (id) => data.places[id]);
    assert.deepEqual(boxes.map((b) => b.label), key === HAND ? ["Pace", "Interests", "Food"] : ["Pace", "Driving", "Interests", "Food"], key); // (Driving: built trips only)
    // (the trip page's round 4: its heading for screen readers, each row its subject's picture, then their answer in bold and what
    // the trip does with it; after the bar for the keyboard, seen joined to the trip's card; then Day by day over the trip)
    const section = '<div class="q-why"><h2 class="q-vh">Why this trip?</h2><ul role="list">' + boxes.map((b) => '<li><span class="q-why-i">' + TV.icon(WHY_ICON[b.label]) + "</span><span><b>" + text(b.said) + "</b>, " + text(b.line) + "</span></li>").join("") + "</ul></div>";
    assert.ok(p.html().includes('<p class="q-lead" id="q-unlock-line">' + line(p) + "</p></div>" + section + '<p class="q-miss">Nothing for wine on this route.</p><h2 class="q-sect">Day by day</h2><div id="tv"'), key + ": " + p.html().slice(p.html().indexOf("q-err"), p.html().indexOf('id="tv"')));
    assert.doesNotMatch(p.html(), /Built for you:|Hand-checked trip:|q-match/, key + ": the long sentence has gone");
    assert.match(p.html(), /<p class="q-act">Stargazing: [^<]*\(Day \d\)/, key + ": where each activity is");
  }
  // a trip with no box to show: no heading either
  const p = await shown(answers, BUILT4, { code: (c) => c.replace("var boxes = whyBoxes(", "var boxes = [] || whyBoxes(") });
  assert.doesNotMatch(p.html(), /Why this trip|q-why/);
  assert.match(p.html(), /<p class="q-lead" id="q-unlock-line">[^<]*<\/p><\/div><p class="q-miss">/);
});

// G-2, fix round 1 (the review's I1): Queenstown and back in 12 days, Some driving, had "Up to 4 hours a day" beside a day row
// reading "5 hours driving". The box now says what the trip aims for; the rows and their warnings are as they were.
test("G-2 (fix round 1): the Driving box says what the trip aims for, beside the day rows as they were; no box when the question was skipped", async () => {
  const why = (p) => (p.html().match(/<div class="q-why">.*?<\/div>/) || [""])[0];
  const drive = (p) => { const m = why(p).match(/#car"\/><\/svg><\/span><span><b>([^<]*)<\/b>, ([^<]*)<\/span><\/li>/); return m ? m[1] + ", " + m[2] : undefined; }; // (the Driving row: its car)
  const qt12 = { ...ANSWERS("queenstown", "queenstown", 12), band: "fortnight" };
  for (const [answers, key, line] of [
    [qt12, "built-queenstown-12-loop", "Some driving, so drives are kept to a medium length where possible."],
    [{ ...qt12, drive: 120 }, "built-queenstown-12-loop", "A little driving, so drives are kept short where possible."],
    [{ ...qt12, drive: 360 }, "built-queenstown-12-loop", "Happy to drive, so longer drives are fine."],
    // hand-checked: not planned with the driving answer, so no Driving box, whatever the answer
    [CHRIST_QT(), HAND, undefined],
    [{ ...CHRIST_QT(), drive: 120 }, HAND, undefined],
    [{ ...CHRIST_QT(), drive: 360 }, HAND, undefined],
  ]) {
    const p = await shown(answers, key);
    assert.equal(drive(p), line, key + " " + answers.drive);
    assert.doesNotMatch(why(p).replace(/<[^>]*>/g, " "), /hours? a day|Longest day|\d/, key + ": no hours or figures in the box: " + why(p));
    assert.match(p.tv.innerHTML, /\d+(\.5)? hours? driving/, key + ": the day rows say their own driving, as before");
  }
  // the review's own trip: day 5's row still says 5 hours, now beside the aim rather than a 4-hour promise
  const p = await shown(qt12, "built-queenstown-12-loop");
  assert.match(p.tv.innerHTML, /5 hours driving/);
  // the question skipped (a long way in two days: Happy to drive was set for them): no Driving box
  const far = { ...ANSWERS("christchurch", "picton", 2), drive: 360 };
  const q = await shown(far, "built-christchurch-2-oneway");
  assert.match(why(q), /#footprints"\/><\/svg><\/span><span><b>Some walking<\/b>/, "the pace's row");
  assert.equal(drive(q), undefined, "not asked: no box");
});

test("G-3: their trip on the paywall: its name, start and finish, days and when (the trip page's words), after the title and the Android notice, before the line; not a button", async () => {
  const days = (p) => tripWhen(p); // the trip page's own words for the days and when
  const month = new Date(summer()[0].year, summer()[0].month).toLocaleString("en", { month: "long" }) + " " + summer()[0].year;
  for (const [what, answers, key, route, expect, w0] of [
    ["a built one-way", CHRIST_QT(), BUILT4, "Christchurch → Queenstown", "4 days"],
    ["a built loop", ANSWERS("christchurch", "christchurch", 2), BUILT, "Christchurch loop", "2 days"],
    ["a hand-checked trip in a month", SUMMER(), HAND, "Christchurch → Queenstown", "4 days ∙ " + month],
    ["a built trip in a month", SUMMER(), BUILT4, "Christchurch → Queenstown", "4 days ∙ " + month],
    ["a built trip in a season", { ...CHRIST_QT(), season: "autumn", date: "unsure" }, BUILT4, "Christchurch → Queenstown", "4 days ∙ Autumn"],
    ["on Android", CHRIST_QT(), BUILT4, "Christchurch → Queenstown", "4 days", { nav: { userAgent: UA_ANDROID } }],
  ]) {
    const p = boot(answers, w0);
    await p.signIn();
    await p.pick(key);
    const when = days(p);
    assert.equal(when, expect, what + ": the trip page");
    await p.click("unlock");
    assert.ok(isPage(p), what);
    const body = tops(p.udHtml())[1];
    // (the paywall's round 4: where it goes, then its days and when, the trip page's own words, on a line under its name)
    assert.ok(body.startsWith('<div class="q-body"><h2 id="u-h">Unlock this trip</h2>' + (w0 ? '<p class="q-warn">' + NOT_ANDROID + "</p>" : "") + payCard(body) + "<p>"), what + ": " + body.slice(0, 400));
    assert.deepEqual([payTrip(body).name, payTrip(body).line], [text(built(answers, key).label).replace(/&#39;/g, "'"), route + " " + when], what + ": the paywall");
    assert.doesNotMatch(payCard(body), /<button|<a |data-u|tabindex/, what + ": nothing to press");
  }
});

test("G-3: the panel shows the trip the paywall opened for, after another was picked or unlocked, never another trip on the page", async () => {
  const p = boot(CHRIST_QT());
  await p.signIn();
  const panelName = () => payTrip(p.udHtml()).name;
  await p.pick(BUILT4);
  await p.pick(HAND); // picked one, then another: the paywall is for the one on screen
  await p.click("unlock");
  assert.equal(panelName(), text(built(CHRIST_QT(), HAND).label));
  await p.dlg("later");
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.equal(panelName(), text(built(CHRIST_QT(), BUILT4).label), "a second trip's paywall: its own");
  await p.dlg("back");
  await p.pick(HAND);
  await p.click("unlock");
  assert.equal(panelName(), text(built(CHRIST_QT(), HAND).label), "and back to the first: its own again");
  // the trip changes under an unlock (another answer, the same key): its paywall says the trip that's shown now
  await p.dlg("later");
  await changeFood(p);
  await p.pick(BUILT4);
  const now = built({ ...CHRIST_QT(), food: false }, BUILT4).label;
  await p.click("unlock");
  assert.equal(panelName(), text(now));
  assert.equal(h1(p), text(now));
});

test("G-3, G-4: How it works comes after What's included, as a numbered list; the trip and How it works are only on the selling page, never on the form, saving, the paid wait, an error or a pop-up", async () => {
  const sells = (p, what) => { assert.ok(isPage(p) && p.udHtml().includes(HOW_IT_WORKS + FAQ_PART) && /q-paytrip/.test(p.udHtml()), what + ": the page sells, with its trip and How it works (then the questions)"); assert.equal((p.udHtml().match(/How it works/g) || []).length, 1); };
  const none = (p, what) => assert.doesNotMatch(p.udHtml(), /How it works|q-how|q-paytrip|What's included/, what + ": nothing of the selling page");
  for (const key of [BUILT4, HAND]) {
    const p = await atTrip({ saveFails: true }, key);
    await p.click("unlock");
    sells(p, key);
    assert.ok(p.udHtml().indexOf("<h3>What's included</h3>") < p.udHtml().indexOf("<h3>How it works</h3>"), key + ": after What's included");
    await p.dlg("pay");
    none(p, key + ": the form");
    p.w.hold = "COMMERCE/entitlements?fresh=1";
    p.forms[0].opts.onComplete();
    await tick();
    none(p, key + ": saving");
    p.w.release();
    await tick(60);
    assert.match(p.udHtml(), /will show on your account shortly/);
    none(p, key + ": the paid wait");
    if (key === HAND) p.w.premium = true; else p.w.paidTrips = 1;
    await p.dlg("retry");
    assert.match(p.udHtml(), /isn't saved yet|could not be saved/);
    none(p, key + ": a save that failed");
  }
  let p = await atTrip({ paidTrips: 1 });
  await p.click("unlock");
  assert.ok(isPopup(p));
  none(p, "the no-charge pop-up");
  p = await atTrip({ offersFail: true });
  await p.click("unlock");
  assert.ok(isPopup(p));
  none(p, "payments out of reach");
  p.w.offersFail = false;
  await p.dlg("retry");
  sells(p, "then something to sell");
  p = await atTrip({ checkoutFails: 500 });
  await p.click("unlock");
  await p.dlg("pay");
  assert.match(p.text("u-err"), /We couldn’t reach the payment service/);
  sells(p, "a checkout that failed keeps the page as it was, its error in the bar"); // B-3: the page stays, its button tries again
});

// ---- Part L: the payment form shows it's loading, and opens sooner ----
const OPENING = "Opening secure checkout…", LOADING = "Loading secure payment…", SLOW = "Still loading. This can take a few seconds on a slow connection.";
const STRIPE_JS = "https://js.stripe.com/dahlia/stripe.js";
const stripeLoads = (p) => (p.w.scripts || []).filter((s) => s === STRIPE_JS).length;
// the pay button now: its words, whether it shows it's working (its spinner: styles.css .q-wait), and whether it's off
const payButton = (p) => { if (!/data-u="pay"/.test(p.udHtml())) return null; const b = p.ud.kid("pay"); return { words: b.textContent, working: b.classList.contains("q-wait"), off: b.off }; };
const PRICE = { words: "Unlock for $20.00", working: false, off: false };
// the box in the form's place: its words, or null when there is none (not drawn, or gone)
const loadingBox = (p) => (p.ud && p.ud.open && /id="u-loading"/.test(p.udHtml()) && !p.el("u-loading").removed ? p.el("u-loading").textContent || (p.udHtml().match(/id="u-loading"[^>]*>([^<]*)</) || [])[1] : null);

test("L-1: while the checkout is made, the pay button reads Opening secure checkout… with a spinner and stays off; its own words come back if it fails", async () => {
  for (const fails of [500, 409]) {
    const what = "a " + fails, p = await atTrip({ checkoutFails: fails });
    await p.click("unlock");
    assert.deepEqual(payButton(p), PRICE, what);
    const page = p.udHtml();
    p.w.hold = "COMMERCE/checkout";
    await p.dlg("pay");
    assert.deepEqual(payButton(p), { words: OPENING, working: true, off: true }, what + ": working, and off");
    assert.deepEqual([p.udHtml(), loadingBox(p)], [page, null], what + ": the page isn't drawn again; no box yet");
    p.w.release();
    await tick(40);
    assert.deepEqual(payButton(p), PRICE, what + ": it failed: its own words, and it can be pressed again");
    if (fails === 500) assert.equal(p.text("u-err"), NONE_SAVED, what + ": with the error it always had");
    // again, and it works: the form's place follows
    p.w.checkoutFails = 0;
    p.w.hold = "COMMERCE/checkout";
    await p.dlg("pay");
    assert.deepEqual(payButton(p), { words: OPENING, working: true, off: true }, what);
    p.w.release();
    await tick(40);
    assert.deepEqual([payButton(p), p.forms.length, p.forms[0].mounted], [null, 1, true], what + ": the form's page");
  }
});

test("L-1: while the form loads, a box in its place says Loading secure payment…, as a status, beside the form's own box; it goes when the form's frame has loaded, not before, whichever part is slow", async () => {
  for (const slow of ["the form's frame", "Stripe.js", "Stripe's form"]) {
    const p = await atTrip({ holdFrame: true, holdStripeJs: slow === "Stripe.js", holdForm: slow === "Stripe's form" });
    await p.click("unlock");
    await p.dlg("pay");
    assert.equal(loadingBox(p), LOADING, slow);
    assert.ok(p.udHtml().includes('<h2 id="u-h">Unlock this trip</h2><div class="q-loading" id="u-loading" role="status">' + LOADING + '</div><div id="u-checkout"></div>'), slow + ": a status, in the form's place, beside its box (left empty for Stripe), never in it");
    if (slow === "Stripe.js") { await tick(20); assert.deepEqual([loadingBox(p), p.forms.length], [LOADING, 0], slow); p.w.stripeJsGo(); await tick(20); }
    if (slow === "Stripe's form") { await tick(20); assert.deepEqual([loadingBox(p), p.forms.length], [LOADING, 0], slow); p.w.releaseForm(); await tick(20); }
    assert.ok(p.forms[0].mounted, slow);
    await tick(20);
    assert.equal(loadingBox(p), LOADING, slow + ": mounted, but its frame hasn't loaded");
    p.w.frameLoad();
    await tick();
    assert.equal(loadingBox(p), null, slow + ": drawn, and the box has gone (taken out, not over or under the form)");
    const box = p.el("u-checkout");
    assert.deepEqual([box.hidden, box.style, box.className], [false, {}, ""], slow + ": the form's own box is never hidden");
    assert.deepEqual(p.timers, [], slow + ": no timer left");
  }
});
test("L-1, the owner's round (2026-12-04): with a ResizeObserver the box goes as soon as the form's box has a height (Stripe's frame goes in at its full height and draws itself there), not at the frame's load event, which came 20 seconds after the form showed; no height keeps it", async () => {
  const p = await atTrip({ holdFrame: true, ro: [] });
  await p.click("unlock");
  await p.dlg("pay");
  await tick(20);
  assert.ok(p.forms[0].mounted);
  const box = p.el("u-checkout"), o = p.w.ro.find((x) => x.els.includes(box));
  assert.ok(o, "the form's box is watched");
  box.offsetHeight = 0;
  o.cb();
  assert.equal(loadingBox(p), LOADING, "no height yet: the box stays");
  box.offsetHeight = 620;
  o.cb();
  assert.equal(loadingBox(p), null, "the frame is in: the box has gone, before the frame's load event");
  assert.ok(o.off, "and it stops watching");
  assert.deepEqual(p.timers, [], "no timer left");
  p.w.frameLoad();
  await tick();
  assert.equal(loadingBox(p), null, "the load event later changes nothing");
  assert.deepEqual([box.hidden, box.style, box.className], [false, {}, ""], "the form's own box is never hidden");
});

test("L-1: after 8 seconds of either wait its words become Still loading…, and nothing else changes; the checkout's 30-second limit and its error stay; no timer is left", async () => {
  const p = await clocked({ holdFrame: true });
  await p.click("unlock");
  await p.wait(20);
  p.w.hold = "COMMERCE/checkout";
  await p.dlg("pay");
  await p.wait(7990);
  assert.deepEqual(payButton(p), { words: OPENING, working: true, off: true });
  await p.wait(20);
  assert.deepEqual(payButton(p), { words: SLOW, working: true, off: true }, "8 seconds: only its words change");
  p.w.release();
  await p.wait(20);
  assert.equal(loadingBox(p), LOADING, "the form's wait has 8 seconds of its own");
  await p.wait(7970);
  assert.equal(loadingBox(p), LOADING);
  await p.wait(20);
  assert.deepEqual([loadingBox(p), p.text("u-err")], [SLOW, ""], "8 seconds: its words, and no error");
  await p.wait(60000);
  assert.deepEqual([loadingBox(p), p.text("u-err"), pressable(p)], [SLOW, "", ["back", "later"]], "no time limit or error of its own: it waits for the form, and they can leave");
  p.w.frameLoad();
  await p.wait(10);
  assert.equal(loadingBox(p), null);
  noTimers(p, "drawn");
  // a checkout that never answers: the button's words change at 8 seconds, and at 30 the limit and its error are as before
  const q = await clocked({});
  await q.click("unlock");
  await q.wait(20);
  q.w.hangs = [{ on: "POST COMMERCE/checkout", when: "after" }];
  await q.dlg("pay");
  await q.wait(8010);
  assert.deepEqual(payButton(q), { words: SLOW, working: true, off: true });
  await q.wait(21000);
  assert.deepEqual([payButton(q).words, q.text("u-err")], [SLOW, ""], "29 seconds: still on its way");
  await q.wait(1500);
  assert.deepEqual([payButton(q), q.text("u-err")], [PRICE, NONE_SAVED], "30 seconds, as before: its error, and its own words");
  noTimers(q, "a checkout that never answered");
});

test("L-1: when the form can't open, the box goes and its error shows (Part H, fix round 1: in the owner's words): Stripe.js fails (at the paywall, then again on the tap), or Stripe's form fails", async () => {
  for (const [what, w0] of [["Stripe.js", { holdStripeJs: true, stripeJsFails: 2 }], ["Stripe's form", { holdForm: true, stripeFails: true }]]) {
    const p = await atTrip({ holdFrame: true, ...w0 });
    await p.click("unlock");
    if (what === "Stripe.js") { p.w.stripeJsGo(); await tick(20); } // the one asked for as the paywall opened
    await p.dlg("pay");
    await tick(20);
    assert.equal(loadingBox(p), LOADING, what + ": loading");
    if (what === "Stripe.js") p.w.stripeJsGo(); else p.w.releaseForm();
    await tick(20);
    assert.equal(loadingBox(p), null, what + ": the box has gone");
    assert.equal(p.text("u-err"), "The payment form didn't open. Go back to your trip and tap Unlock again.", what);
    assert.deepEqual([p.forms.filter((f) => f.mounted).length, p.timers], [0, []], what + ": no form, no timer left");
  }
});

test("L-1: leaving while the form loads ends its wait with the page (no timer left); opening it again starts afresh", async () => {
  // (the review's M1: a close the browser makes with no cancel event at all ends it too)
  for (const [how, leave] of Object.entries({ ...ALL, "a close with no cancel at all": async (p) => { p.ud.close(); await tick(); } })) {
    const p = await clocked({ holdFrame: true });
    await p.click("unlock");
    await p.wait(20);
    await p.dlg("pay");
    await p.wait(20);
    assert.equal(loadingBox(p), LOADING, how);
    await leave(p);
    await p.wait(700);
    assert.equal(p.ud.open, false, how);
    noTimers(p, how + ", while the form loads");
    assert.ok(p.el("u-loading").removed, how + ": its box has gone");
    await p.click("unlock");
    await p.wait(20);
    assert.deepEqual(payButton(p), PRICE, how + ": the price page as always");
    await p.dlg("pay");
    await p.wait(20);
    assert.equal(loadingBox(p), LOADING, how + ": again, from the start");
    await p.wait(8000);
    assert.equal(loadingBox(p), SLOW, how);
  }
});

test("L-2: Stripe.js is asked for as the paywall opens with something for sale, once; the pay tap uses it, and the checkout still waits for the tap", async () => {
  const p = await atTrip({});
  assert.equal(stripeLoads(p), 0, "not on the account step, the cards or the trip page");
  await p.click("unlock");
  assert.ok(isPage(p) && /data-u="pay"/.test(p.udHtml()));
  assert.deepEqual([stripeLoads(p), p.w.checkouts], [1, 0], "asked for as the paywall opens; no checkout before the tap");
  await p.dlg("later");
  await p.click("unlock");
  assert.equal(stripeLoads(p), 1, "it's there: not asked for again");
  await p.dlg("pay");
  assert.deepEqual([stripeLoads(p), p.w.checkouts, p.forms.length, p.forms[0].mounted], [1, 1, 1, true], "the tap uses it");
  assert.deepEqual(p.w.scripts, [STRIPE_JS], "no other new request");
});

test("L-2: if Stripe.js can't be fetched as the paywall opens, the page says nothing about it, and the pay tap asks again, as before", async () => {
  const p = await atTrip({ stripeJsFails: 1 });
  await p.click("unlock");
  await tick(20);
  assert.deepEqual([stripeLoads(p), p.text("u-err"), payButton(p)], [1, "", PRICE], "asked for, failed, and the price page is as it was");
  await p.dlg("pay");
  await tick(20);
  assert.deepEqual([stripeLoads(p), p.forms.length, p.forms[0].mounted, p.text("u-err")], [2, 1, true, ""], "the tap asks again, and the form opens");
});

// pay.js's live key (set 2026-12-14, ahead of switch-on day), and the page's code as it was before that, with the placeholder.
const LIVE_KEY = /var LIVE_KEY = "([^"]*)";/.exec(CODE)[1];
const beforeSwitchOn = (c) => { const parts = c.split('"' + LIVE_KEY + '"'); assert.equal(parts.length, 2, "the live key once, in pay.js"); return parts.join('"pk_test_REPLACE_BEFORE_PREVIEW"'); };
test("L-2: Stripe.js is never asked for where nothing is for sale: a paid trip to use, Premium owned, the Replace or Keep question, payments out of reach, or the live site's placeholder key", async () => {
  const OLD = { id: "old", title: "Old", startDate: "2027-01-01", endDate: "2027-01-02", updatedAt: 5 };
  const cases = {
    "a paid trip to use, at no charge": [BUILT4, { paidTrips: 1 }, async (p) => { await p.click("unlock"); assert.ok(isPopup(p)); await p.dlg("go"); assert.ok(savedNow(p)); }],
    "Premium owned, a hand-checked trip": [HAND, { premium: true }, async (p) => { await p.click("unlock"); assert.ok(savedNow(p)); }],
    "the Replace or Keep question": [BUILT4, { trips: [OLD] }, async (p) => { await p.click("unlock"); assert.match(p.html(), /Your account already has a trip/); }],
    "payments out of reach": [BUILT4, { offersFail: true }, async (p) => { await p.click("unlock"); assert.ok(isPopup(p)); }],
  };
  for (const [what, [key, w0, run]] of Object.entries(cases)) {
    const p = await atTrip(w0, key);
    await run(p);
    await tick(20);
    assert.equal(stripeLoads(p), 0, what);
  }
  // payments off (pay.js PAY_ON): the live site while its key was the placeholder, and any host that is neither ours nor a test
  // host (M1), live key and all. The paywall opens from the production service, and its button says payments aren't set up
  for (const [host, code] of [["kiwiguide.app", beforeSwitchOn], ["www.kiwiguide.app", beforeSwitchOn], ["kiwiguide.blacksands.app"], ["kiwiguide.app.example.com"]]) {
    const p = await atTrip({ host, code });
    await p.click("unlock");
    assert.ok(isPage(p) && /data-u="pay"/.test(p.udHtml()), host);
    await p.dlg("pay");
    await tick(20);
    assert.deepEqual([stripeLoads(p), p.w.checkouts, p.text("u-err"), payButton(p)], [0, 0, "Payments aren't set up yet.", PRICE], host);
    assert.ok(p.w.asked.length > 0 && p.w.calls.includes("GET COMMERCE/offers"), host + ": the production service answered");
  }
});

// I2: pay.js's live key (set ahead of switch-on day) turns payments on at kiwiguide.app and www.kiwiguide.app, and nowhere
// else: the paywall preloads Stripe.js and the form opens with the live key; another host keeps the button off
test("switch-on: with pay.js's live key, kiwiguide.app and www.kiwiguide.app sell through production with it; any other host stays off", async () => {
  for (const host of ["kiwiguide.app", "www.kiwiguide.app"]) {
    const p = await atTrip({ host });
    await p.click("unlock");
    assert.equal(stripeLoads(p), 1, host + ": Stripe.js asked for as the paywall opens");
    await p.dlg("pay");
    assert.deepEqual([p.w.checkouts, p.text("u-err"), p.forms.map((f) => f.key)], [1, "", [LIVE_KEY]], host);
    assert.ok(p.w.calls.includes("POST COMMERCE/checkout"), host + ": the checkout went to production");
  }
  for (const host of ["kiwiguide.blacksands.app", "kiwiguide.app.example.com", "KIWIGUIDE.APP"]) {
    const p = await atTrip({ host });
    await p.click("unlock");
    await p.dlg("pay");
    await tick(20);
    assert.deepEqual([stripeLoads(p), p.w.checkouts, p.text("u-err"), p.forms.length], [0, 0, "Payments aren't set up yet.", 0], host);
  }
});

test("L-1: a form left behind (Not now while it loaded, then Unlock and pay again) can't end the new page's wait, or put its error there", async () => {
  const p = await atTrip({ holdFrame: true, holdForm: true });
  await p.click("unlock");
  await p.dlg("pay");
  await p.dlg("later");
  await p.click("unlock");
  await p.dlg("pay");
  assert.deepEqual([loadingBox(p), p.w.heldForms.length], [LOADING, 2]);
  p.w.stripeFails = true;
  p.w.heldForms[0](); // the first one fails, after it was left
  await tick(20);
  assert.deepEqual([loadingBox(p), p.text("u-err")], [LOADING, ""], "the old form's failure isn't this page's");
  p.w.stripeFails = false;
  p.w.heldForms[1]();
  await tick(20);
  assert.equal(loadingBox(p), LOADING, "this page's form: mounted, not drawn yet");
  p.w.frameLoad();
  await tick();
  assert.deepEqual([loadingBox(p), p.forms.length, p.forms[0].mounted], [null, 1, true]);
});

// ---- Part C: when the trip starts (the calendar) ----
const Z = req("../public/plan/quiz.js"), { tripDates } = req("../public/plan/account.js");
// the quiz answered to the calendar, in the summer's second coming month (always a month that has days to pick)
const CAL = (more) => ({ ...CHRIST_QT(), season: "summer", month: summer()[1], date: null, ...more });
const ymOf = (m) => m.year + "-" + String(m.month + 1).padStart(2, "0");
const lastOf = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate();
const quiz = (p) => JSON.parse(p.store["kg-quiz"]);
// the calendar as drawn: its months, each day's button, its class and label, the tab stop, Continue and Previous month
const grid = (p) => p.el("q-cal-months").innerHTML;
const months = (p) => [...grid(p).matchAll(/data-month="([\d-]+)"/g)].map((m) => m[1]);
const dayB = (p, d) => (grid(p).match(new RegExp('<button [^>]*data-val="' + d + '"[^>]*>\\d+</button>')) || [])[0] || null;
const attrOf = (h, n) => (h && (h.match(new RegExp(" " + n + '="([^"]*)"')) || [])[1]) || null;
const cls = (p, d) => attrOf(dayB(p, d), "class");
const lab = (p, d) => attrOf(dayB(p, d), "aria-label");
const stops = (p) => [...grid(p).matchAll(/<button [^>]*data-val="([\d-]+)"[^>]*tabindex="0"/g)].map((m) => m[1]);
const contOff = (p) => p.el("q-cal-go").disabled;
const prevOff = (p) => p.el("q-cal-prev").getAttribute("aria-disabled");
const calSum = (p) => (p.el("q-cal-sum").innerHTML || (p.html().match(/id="q-cal-sum"[^>]*>(.*?)<\/p>/) || [])[1] || "").replace(/<\/b>/g, " / ").replace(/<[^>]*>/g, "");
// the trip page's own words for its days and when, on its card (the trip page's round 2): the dates alone when there are some (they
// say how long), else its days and the month or season
const tripWhen = (p) => (p.html().match(/<div class="q-paytrip">.*?<p><span class="q-nb">([^<]*)<\/span><\/p><\/div>/) || [])[1];
// the trip so far at a question's foot (quiz.js soFar), read as its words
const soFar = (p) => {
  const m = p.html().match(/<div class="q-sofar"><img [^>]*><div><p>Your trip so far<\/p><p><span class="q-sofar-to">([^<]*) <\/span>(.*?)<\/p><\/div><\/div>/);
  return m ? [m[1], ...[...m[2].matchAll(/<span class="q-nb"><span class="q-sep">∙<\/span>([^<]*)<\/span>/g)].map((x) => x[1])].join(" ∙ ") : undefined;
};
// a key pressed on a day
async function keyOn(p, d, key, mods = {}) {
  const e = { key, ...mods, target: { closest: (s) => (s === '[data-act="day"]' ? { getAttribute: (n) => (n === "data-val" ? d : "day") } : null) }, prevented: false, preventDefault() { e.prevented = true; } };
  p.root.fire("keydown", e);
  await tick();
  return e;
}

test("C-1: the calendar comes straight after the month, whatever its answer; Not sure yet skips both; Back from How active? goes to it, or to the season when they were skipped; its progress is 39", async () => {
  const p = boot({ ...CHRIST_QT(), season: null, pace: null, drive: null, who: null, age: null, vibes: null, into: null, activities: null, food: null, heard: null });
  await tick();
  assert.equal(step(p), "season");
  await p.click("season", "summer");
  const m = summer()[1];
  await p.click("month", m.month + "-" + m.year);
  assert.equal(step(p), "dates", "after a month");
  assert.equal(p.el("bar").style.width, "39%");
  await p.tapBack();
  assert.equal(step(p), "month");
  await p.click("month", ""); // Not sure which month
  assert.equal(step(p), "dates", "after Not sure which month too");
  await p.click("dates", "unsure");
  assert.equal(step(p), "pace");
  await p.tapBack();
  assert.equal(step(p), "dates", "Back from How active?");
  await p.tapBack();
  assert.equal(step(p), "month");
  await p.tapBack();
  assert.equal(step(p), "season");
  await p.click("season", "unsure");
  assert.equal(step(p), "pace", "Not sure yet: no month, no calendar");
  await p.tapBack();
  assert.equal(step(p), "season", "and Back skips them too");
  await p.go("dates");
  assert.equal(step(p), "season", "a typed # can't land on the calendar it skipped");
  await p.go("month");
  assert.equal(step(p), "season");
});

test("C-2: another season or month clears the date, the same one keeps it; the days changed keep it (its trip grows or shrinks); every change of the date clears the trip picked, the same date keeps it", async () => {
  const ym = ymOf(summer()[1]), d = ym + "-14", e = ym + "-20";
  let p = boot(CAL({ date: d, pick: BUILT4 }));
  await tick();
  await p.go("season");
  await p.click("season", "summer");
  assert.deepEqual([quiz(p).date, quiz(p).month], [d, summer()[1]], "the same season: the date and month kept");
  assert.equal(step(p), "month");
  await p.click("month", summer()[1].month + "-" + summer()[1].year);
  assert.equal(quiz(p).date, d, "the same month: kept");
  assert.equal(step(p), "dates");
  assert.deepEqual([cls(p, d), stops(p), contOff(p)], ["q-day q-first", [d], false], "and shown picked");
  // the same date again keeps the trip picked; another clears it
  p = boot(CAL({ date: d, pick: BUILT4 }));
  await tick();
  await p.go("dates");
  await p.click("dates");
  assert.deepEqual([step(p), quiz(p).date, quiz(p).pick], ["pace", d, BUILT4], "the same date: the trip picked stays");
  await p.go("dates");
  await p.click("day", e);
  await p.click("dates");
  assert.deepEqual([quiz(p).date, quiz(p).pick], [e, null], "another date: the trip is picked again");
  p = boot(CAL({ date: d, pick: BUILT4 }));
  await tick();
  await p.go("dates");
  await p.click("dates", "unsure");
  assert.deepEqual([quiz(p).date, quiz(p).pick], ["unsure", null], "I don't know my dates yet, after a date: a change too");
  // another month, Not sure which month, another season, Not sure yet: the date goes
  for (const [what, act, val] of [["another month", "month", summer()[2].month + "-" + summer()[2].year], ["Not sure which month", "month", ""], ["another season", "season", "autumn"], ["Not sure yet", "season", "unsure"]]) {
    p = boot(CAL({ date: d }));
    await tick();
    await p.go(act);
    await p.click(act, val);
    assert.equal(quiz(p).date, null, what);
  }
  // the days changed: the date stays, and its trip is as long as the new days
  p = boot(CAL({ date: d, pick: BUILT4 }));
  await tick();
  await p.go("days");
  await p.click("setdays", "10");
  await p.click("days");
  assert.deepEqual([quiz(p).date, quiz(p).days, quiz(p).pick], [d, 10, null]);
  await p.go("dates");
  assert.equal(step(p), "dates");
  assert.equal(cls(p, Z.plusDays(d, 9)), "q-day q-last");
  assert.equal(soFar(p), undefined, "no trip so far on the calendar (V2 fix 18)");
  assert.match(calSum(p), new RegExp("^" + tripDates(d, Z.plusDays(d, 9)) + " ∙ 10 days \/ Christchurch → Queenstown$"), "its own line: the new days, and where it goes");
});

// (which saved quiz keeps the trip picked is cleanState's, in calendar.test.js: answering the calendar changes the date, which clears it)
test("C-2: a saved quiz from before the calendar, with a bad date, or one that has passed lands on the calendar from every later step (a reload, an old tab, a typed #, a saved trip's done page), keeping every other answer", async () => {
  const ym = ymOf(summer()[1]);
  const before = CAL({ pick: BUILT4 });
  delete before.date;
  const cases = { "from before the calendar": before, "a bad date": CAL({ date: ym + "-32", pick: BUILT4 }), "a date that has passed": CAL({ date: "2020-02-02", pick: BUILT4 }) };
  // fix round 1 (the review's I1): each of them in a month that has gone by too (January 2020: never a month summer offers again)
  for (const [what, answers] of Object.entries(cases)) cases[what + ", in a month gone by"] = { ...answers, month: { month: 0, year: 2020 } };
  for (const [what, answers] of Object.entries(cases)) {
    for (const s of STEPS.slice(STEPS.indexOf("dates") + 1)) {
      const p = boot(answers, { hist: { list: [{ hash: "#" + STEPS.indexOf(s), state: null }], i: 0 }, store: { "kg-saved": JSON.stringify({ email: "a@b.nz", title: "T", pick: BUILT4 }) } });
      await tick(20);
      assert.deepEqual([step(p), contOff(p), grid(p).includes("q-first")], ["dates", true, false], what + ", at " + s + ": asked, with nothing picked");
      await p.go(s);
      assert.equal(step(p), "dates", what + ": a typed # to " + s + " can't skip it");
      await p.click("dates", "unsure");
      assert.equal(step(p), "pace", what);
      const q = quiz(p);
      assert.deepEqual([q.date, q.pick, q.pace, q.drive, q.who, q.age, q.vibes, q.into, q.activities, q.food, q.heard], ["unsure", null, "some", 240, "couple", "30-44", ["relax"], [], [], true, "google"], what + ", at " + s + ": nothing else lost");
      assert.deepEqual(q.month, /gone by/.test(what) ? null : summer()[1], what + ": a month gone by is cleared, one still offered is kept");
    }
  }
});

test("C-2 (fix round 1, the review's M1): a date that passes while the page stays open is asked again at the next step, and the trip picked goes with it; until it's over it stays, and so do a later date and I don't know my dates yet", async () => {
  const DAY = 86400000, tomorrow = Z.firstPick(new Date()), far = Z.plusDays(tomorrow, 400);
  const p = boot(CAL({ date: tomorrow, pick: BUILT4 }));
  await tick();
  assert.equal(step(p), "account");
  p.later(DAY); // tomorrow is today now: still good until it's over
  await p.go("heard");
  assert.deepEqual([step(p), quiz(p).date, quiz(p).pick], ["heard", tomorrow, BUILT4]);
  p.later(2 * DAY); // now it has passed
  await p.go("account");
  assert.deepEqual([step(p), quiz(p).date, quiz(p).pick], ["dates", null, null], "the calendar again; the trip picked is gone");
  assert.deepEqual([contOff(p), grid(p).includes("q-first"), quiz(p).heard], [true, false, "google"], "nothing picked, the rest kept");
  for (const date of [far, "unsure"]) {
    const q = boot(CAL({ date, pick: BUILT4 }));
    await tick();
    q.later(3 * DAY);
    await q.go("heard");
    assert.deepEqual([step(q), quiz(q).date, quiz(q).pick], ["heard", date, BUILT4], date);
  }
  // signed in, on the trip: the next step it's drawn again (Back to the cards) asks the calendar first, so no save goes with a date nobody picked
  const r = boot(CHCH(2, { season: "summer", month: summer()[1], date: tomorrow }));
  await r.signIn();
  await r.pick("two-days-in-christchurch");
  assert.equal(tripWhen(r), tripDates(tomorrow, Z.plusDays(tomorrow, 1)));
  r.later(3 * DAY);
  await r.go("choice");
  assert.deepEqual([step(r), r.w.saves.length], ["dates", 0]);
});

test("C-4 (fix round 1, the review's M3): Next and Previous month keep focus on the button pressed, also where a tap doesn't focus it (Safari, Firefox on macOS) and the day that had focus is drawn anew; where it does (Chrome), or by key, it stays there", async () => {
  const ym = ymOf(summer()[1]), d = ym + "-14";
  const p = boot(CAL());
  await tick();
  for (const [val, name] of [["1", "Next month"], ["-1", "Previous month"]]) {
    if (!dayB(p, d)) await p.click("cal-month", "-1"); // (back to its month)
    await p.click("day", d);
    assert.equal(p.focus, "day " + d);
    await p.tapButton("cal-month", val, name, false);
    assert.equal(p.focus, name, name + ": a tap that doesn't focus it");
  }
  await p.tapButton("cal-month", "1", "Next month", true);
  assert.equal(p.focus, "Next month", "a tap that does, or Enter on it");
});

test("C-2, C-3: a date more than a year away survives a reload, and the trip is saved with it", async () => {
  const far = new Date().getFullYear() + 2 + "-03-10";
  const answers = CHCH(2, { season: "summer", month: summer()[0], date: far });
  const p = boot(answers);
  await tick();
  assert.equal(step(p), "account", "nothing to ask again");
  assert.deepEqual([quiz(p).date, quiz(p).month], [far, summer()[0]], "and the month stays as chosen");
  await p.signIn();
  await p.pick("two-days-in-christchurch");
  assert.equal(tripWhen(p), tripDates(far, Z.plusDays(far, 1)));
  await p.click("save");
  assert.deepEqual(p.w.saves.map((s) => [s.start, s.ok]), [[far, true]]);
});

test("C-3: the date picked is the trip's: the saved trip starts on it, and the trip page, the paywall's trip, the season tip, How active?'s line and the activities offered all follow it, not the month chosen", async () => {
  const july = summer()[1].year + "-07-20", jan = ymOf(summer()[1]) + "-10";
  // a place off this route that's tagged for skiing, so skiing can be offered (June to October)
  const ski = Object.keys(data.places).find((k) => data.places[k].area === "golden-bay");
  const withSki = { ...data, places: { ...data.places, [ski]: { ...data.places[ski], activities: [...data.places[ski].activities, "skiing"] } } };
  for (const [date, when, tip, skiing] of [[july, tripDates(july, Z.plusDays(july, 3)), /Winter: /, true], [jan, tripDates(jan, Z.plusDays(jan, 3)), /Summer: /, false]]) {
    const what = date, p = boot(CAL({ date, activities: ["skiing"] }), { paidTrips: 1, data: withSki });
    await p.signIn();
    await p.pick(BUILT4);
    assert.equal(tripWhen(p), when, what + ": the trip page");
    assert.match(p.html().match(/<p class="q-season">([^<]*)<\/p>/)[1], tip, what + ": the season tip");
    assert.equal(/Nothing for skiing on this route\./.test(p.html()), skiing, what + ": skiing is offered only for a June to October start");
    assert.match(p.tv.innerHTML, new RegExp(">Day 1<small>" + new Date(date + "T00:00:00").toLocaleDateString("en-NZ", { day: "numeric", month: "short" }) + "</small>"), what + ": the day tabs");
    // the paywall's trip: the trip page's own words (Part G's rule)
    const q = boot(CAL({ date }));
    await q.signIn();
    await q.pick(BUILT4);
    await q.click("unlock");
    assert.ok(isPage(q), what);
    assert.deepEqual([payTrip(q.udHtml()).name, payTrip(q.udHtml()).line], [text(built(CAL(), BUILT4).label), "Christchurch → Queenstown 4 days ∙ " + tripWhen(q)], what + ": " + q.udHtml().slice(0, 300));
    assert.ok(q.udHtml().includes(when), what + ": with its dates");
    // How active?'s trip so far (its grey line has gone: the questions' round 2): the date picked, not the month chosen
    await p.go("pace");
    assert.equal(soFar(p), "Christchurch → Queenstown ∙ " + when, what);
    // saved with it (a paid trip left on the account: no checkout)
    await p.go("reveal");
    await p.click("unlock");
    await p.dlg("go");
    assert.deepEqual(p.w.saves.map((s) => [s.start, s.ok]), [[date, true]], what + ": the saved trip's first day");
    assert.deepEqual([p.w.checkouts, p.w.spends.length], [0, 1]);
  }
  // I don't know my dates yet: the month, as before
  const p = boot(CAL({ date: "unsure" }));
  await p.signIn();
  await p.pick(BUILT4);
  assert.equal(tripWhen(p), "4 days ∙ " + ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][summer()[1].month] + " " + summer()[1].year);
  await p.go("pace");
  assert.equal(soFar(p), "Christchurch → Queenstown ∙ 4 days ∙ " + Z.monthName(ymOf(summer()[1])), "and How active?'s trip so far");
});

test("C-4: the calendar page: its line and heading, the month it opens on, one tab stop, Continue off until a day is picked; one tap picks the whole trip, its ends marked, and says its dates; another tap moves it; nothing is saved until Continue", async () => {
  const ym = ymOf(summer()[1]), first = Z.firstPick(new Date());
  const p = boot(CAL());
  await tick();
  assert.equal(step(p), "dates");
  assert.match(p.html(), /^<div class="q-ask"><h1 tabindex="-1">When does your trip start\?<\/h1><\/div>/);
  assert.equal(soFar(p), undefined, "no trip so far on the calendar: its own line says the route and the days, and the dates as they are picked (V2 fix 18)");
  assert.deepEqual([months(p), p.el("q-cal-title").textContent], [[ym], Z.monthName(ym)], "the month they chose");
  assert.deepEqual([stops(p), contOff(p)], [[ym + "-01" > first ? ym + "-01" : first], true], "one tab stop; Continue off");
  assert.match(p.html(), /<button type="button" class="q-cta" id="q-cal-go" data-act="dates" disabled>Continue<\/button>/);
  assert.match(p.html(), /<button type="button" class="q-again q-unsure" data-act="dates" data-val="unsure">I don’t know my dates yet<small>Set your dates later in the app\.<\/small><\/button>/);
  assert.equal(calSum(p), "4 days / Christchurch → Queenstown", "no dates yet: the days and the towns");
  assert.ok(grid(p).includes('<thead aria-hidden="true"><tr><th>M</th><th>T</th><th>W</th><th>T</th><th>F</th><th>S</th><th>S</th></tr></thead>'), "Monday first");
  // nothing picked or moved to, in tomorrow's month: the tab stop is tomorrow, never a day before it that can't be picked
  for (let i = 0; i < 60; i++) await p.click("cal-month", "-1");
  assert.deepEqual([months(p), stops(p)], [[first.slice(0, 7)], [first]]);
  for (let i = 0; i < 60 && months(p)[0] !== ym; i++) await p.click("cal-month", "1");
  const d = ym + "-14", last = Z.plusDays(d, 3);
  await p.click("day", d);
  assert.deepEqual([-1, 0, 1, 2, 3, 4].map((i) => cls(p, Z.plusDays(d, i))), ["q-day", "q-day q-first", "q-day q-in", "q-day q-in", "q-day q-last", "q-day"]);
  assert.deepEqual([-1, 0, 1, 3].map((i) => lab(p, Z.plusDays(d, i))), [Z.dayName(Z.plusDays(d, -1)), Z.dayName(d) + ", first day of your trip", Z.dayName(Z.plusDays(d, 1)) + ", in your trip", Z.dayName(last) + ", last day of your trip"]);
  assert.equal(calSum(p), tripDates(d, last) + " ∙ 4 days / Christchurch → Queenstown");
  assert.deepEqual([stops(p), contOff(p), p.focus], [[d], false, "day " + d], "picked: its tab stop, Continue on, focus on the day drawn again");
  assert.equal(quiz(p).date, null, "nothing saved yet");
  const e = ym + "-20";
  await p.click("day", e);
  assert.deepEqual([cls(p, d), cls(p, e), cls(p, Z.plusDays(e, 3))], ["q-day", "q-day q-first", "q-day q-last"], "another tap moves it");
  assert.equal(calSum(p), tripDates(e, Z.plusDays(e, 3)) + " ∙ 4 days / Christchurch → Queenstown");
  // the months: Next has no end, Previous stops at tomorrow's month, and neither saves
  for (let i = 0; i < 30; i++) await p.click("cal-month", "1");
  assert.deepEqual([months(p), p.el("q-cal-title").textContent, prevOff(p)], [[Z.monthAdd(ym, 30)], Z.monthName(Z.monthAdd(ym, 30)), "false"]);
  for (let i = 0; i < 60; i++) await p.click("cal-month", "-1");
  const firstM = first.slice(0, 7), below = (d) => (d.slice(0, 7) === Z.monthAdd(firstM, 1) ? [firstM, d.slice(0, 7)] : [firstM]); // (the month below shows while the trip is in it)
  assert.deepEqual([months(p), prevOff(p)], [below(e), "true"], "back to tomorrow's month, and no further");
  assert.equal(quiz(p).date, null);
  // in tomorrow's month: the days before it can't be picked, and say so; a tap on one does nothing
  const today = Z.isoDay(new Date());
  for (const day of Z.monthGrid(first.slice(0, 7)).flat().filter(Boolean)) assert.equal(attrOf(dayB(p, day), "aria-disabled"), day < first ? "true" : null, day);
  if (today.slice(0, 7) === first.slice(0, 7)) {
    await p.click("day", today);
    assert.equal(cls(p, today), "q-day");
    assert.equal(calSum(p), tripDates(e, Z.plusDays(e, 3)) + " ∙ 4 days / Christchurch → Queenstown", "still the day picked before");
  }
  await p.click("day", first);
  assert.equal(cls(p, first), "q-day q-first", "tomorrow can be");
});

test("C-4: a trip that runs into the next month shows that month below it; a pick there stays put; one that runs on past it brings its first month up, so the whole trip shows; 2 and 21 days", async () => {
  const ym = ymOf(summer()[1]), next = Z.monthAdd(ym, 1), after = Z.monthAdd(ym, 2), n = lastOf(ym);
  const p = boot(CAL());
  await tick();
  const d = ym + "-" + (n - 1);
  await p.click("day", d);
  assert.deepEqual(months(p), [ym, next]);
  assert.deepEqual([1, 2, 3].map((i) => cls(p, next + "-0" + i)), ["q-day q-in", "q-day q-last", "q-day"]);
  assert.match(grid(p), new RegExp('<h2 id="q-cal-t' + next + '">' + Z.monthName(next) + "</h2>"), "its own heading");
  assert.equal(p.el("q-cal-title").textContent, Z.monthName(ym), "the month in view stays");
  assert.equal(calSum(p), tripDates(d, Z.plusDays(d, 3)) + " ∙ 4 days / Christchurch → Queenstown");
  const e = next + "-10";
  await p.click("day", e);
  assert.deepEqual([months(p), p.focus], [[ym, next], "day " + e], "picked in the month below: it stays where it was");
  const f = next + "-" + (lastOf(next) - 1);
  await p.click("day", f);
  assert.deepEqual([months(p), p.el("q-cal-title").textContent, p.focus], [[next, after], Z.monthName(next), "day " + f], "runs on past it: its first month comes up");
  // 2 days, back where they started: one town
  const q = boot(CHCH(2, { season: "summer", month: summer()[1], date: null }));
  await tick();
  assert.equal(soFar(q), undefined, "no trip so far on the calendar (V2 fix 18)");
  await q.click("day", d);
  assert.deepEqual([cls(q, d), cls(q, Z.plusDays(d, 1)), months(q)], ["q-day q-first", "q-day q-last", [ym]]);
  assert.equal(calSum(q), tripDates(d, Z.plusDays(d, 1)) + " ∙ 2 days / Christchurch");
  // 21 days: every one of them marked, across two months
  const r = boot(CHCH(21, { band: "long", season: "summer", month: summer()[1], date: null }));
  await tick();
  const g = ym + "-20";
  await r.click("day", g);
  const marks = Array.from({ length: 23 }, (_, i) => cls(r, Z.plusDays(g, i - 1)));
  assert.deepEqual([marks[0], marks[1], marks.slice(2, 21).every((c) => c === "q-day q-in"), marks[21], marks[22]], ["q-day", "q-day q-first", true, "q-day q-last", "q-day"]);
  assert.deepEqual(months(r), [ym, next]);
  assert.equal(calSum(r), tripDates(g, Z.plusDays(g, 20)) + " ∙ 21 days / Christchurch");
});

test("C-4: the arrow keys move the one tab stop by a day or a week, across months (which says so), never before tomorrow; focus follows it through each redraw; Enter and Space are the day's own button; moving isn't picking", async () => {
  const ym = ymOf(summer()[1]), n = lastOf(ym), next = Z.monthAdd(ym, 1), first = Z.firstPick(new Date());
  const p = boot(CAL({ date: ym + "-10" }));
  await tick();
  await p.go("dates");
  assert.deepEqual(stops(p), [ym + "-10"], "the tab stop is the date picked");
  for (const [from, key, to] of [["-10", "ArrowRight", "-11"], ["-11", "ArrowDown", "-18"], ["-18", "ArrowLeft", "-17"], ["-17", "ArrowUp", "-10"]]) {
    const e = await keyOn(p, ym + from, key);
    assert.deepEqual([e.prevented, stops(p), p.focus], [true, [ym + to], "day " + ym + to], key);
  }
  assert.equal(cls(p, ym + "-10"), "q-day q-first", "moving isn't picking");
  assert.equal(quiz(p).date, ym + "-10");
  // across the month's end: the next month comes into view, and its name is said
  await keyOn(p, ym + "-" + n, "ArrowRight");
  assert.deepEqual([months(p), p.el("q-cal-title").textContent, stops(p), p.focus], [[next], Z.monthName(next), [next + "-01"], "day " + next + "-01"]);
  await keyOn(p, next + "-03", "ArrowUp");
  assert.deepEqual([months(p), p.focus], [[ym], "day " + Z.plusDays(next + "-03", -7)], "and back");
  // modifiers and other keys are the browser's (Enter and Space press the button: a click)
  for (const [key, mods] of [["Enter"], [" "], ["Tab"], ["Home"], ["a"], ["ArrowRight", { ctrlKey: true }], ["ArrowRight", { altKey: true }], ["ArrowRight", { metaKey: true }], ["ArrowDown", { shiftKey: true }]]) {
    const before = grid(p), e = await keyOn(p, ym + "-12", key, mods);
    assert.deepEqual([e.prevented, grid(p)], [false, before], JSON.stringify([key, mods]));
  }
  // never before tomorrow
  for (let i = 0; i < 70; i++) await keyOn(p, stops(p)[0], "ArrowUp");
  const firstM = first.slice(0, 7);
  assert.deepEqual([stops(p), p.focus, months(p)], [[first], "day " + first, (ym === Z.monthAdd(firstM, 1) ? [firstM, ym] : [firstM])], "(the month below while the trip picked is in it)");
  await keyOn(p, first, "ArrowLeft");
  assert.deepEqual([stops(p), p.focus], [[first], "day " + first]);
  // a tab stop that has gone out of view: the date picked if it's in the month shown, else that month's first day
  await p.click("cal-month", "1");
  const shownM = Z.monthAdd(first.slice(0, 7), 1);
  assert.deepEqual(stops(p), [(ym + "-10").startsWith(shownM) ? ym + "-10" : shownM + "-01"]);
});

test("C-4: Continue saves the day picked and goes on to How active?; I don't know my dates yet saves that; the event says picked or none and never the date; Back shows what was saved", async () => {
  const ym = ymOf(summer()[1]), d = ym + "-14";
  const p = boot(CAL());
  await tick();
  await p.click("dates"); // Continue, off: nothing
  assert.deepEqual([step(p), quiz(p).date, p.w.events.filter((e) => e[1] && e[1].step === "dates")], ["dates", null, []]);
  await p.click("day", d);
  await p.click("dates");
  assert.deepEqual([step(p), quiz(p).date], ["pace", d]);
  assert.deepEqual(p.w.events.filter((e) => e[1] && e[1].step === "dates"), [["quiz_step", { step: "dates", answer: "picked" }]]);
  await p.tapBack();
  assert.deepEqual([step(p), cls(p, d), stops(p), contOff(p), months(p)], ["dates", "q-day q-first", [d], false, [ym]]);
  await p.click("dates", "unsure");
  assert.deepEqual([step(p), quiz(p).date], ["pace", "unsure"]);
  assert.deepEqual(p.w.events.filter((e) => e[1] && e[1].step === "dates").map((e) => e[1].answer), ["picked", "none"]);
  await p.tapBack();
  assert.deepEqual([stops(p).length, contOff(p), months(p), grid(p).includes("q-first")], [1, true, [ym], false], "not sure: nothing picked, the month they chose");
  // the date is never sent to analytics, whole or in part
  const sent = JSON.stringify(p.w.events);
  for (const x of [d, d.slice(5)]) assert.ok(!sent.includes(x), x);
});

test("C-2: back from Google or Apple with every answer but the date (a quiz from before the calendar): signed in, no 'answers were lost', and the calendar question first", async () => {
  const jwt = (nonce) => "h." + Buffer.from(JSON.stringify({ nonce })).toString("base64url") + ".s";
  const hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("N"))).toString("hex");
  for (const [by, token, saved] of [["google", jwt("N"), {}], ["apple", jwt(hash), { provider: "apple" }]]) {
    const old = CAL();
    delete old.date;
    const p = boot(old, { hist: { list: [{ hash: "#id_token=" + token + "&state=S", state: null }], i: 0 }, store: { "kg-google": JSON.stringify({ state: "S", nonce: "N", ...saved }) } });
    await tick(60);
    assert.equal(step(p), "dates", by);
    assert.doesNotMatch(p.html(), /were lost/, by);
    assert.ok(p.w.asked.some((x) => /signInWithIdp/.test(x)), by + ": signed in");
    await p.click("dates", "unsure");
    await p.go("choice");
    assert.equal(step(p), "choice", by + ": still signed in, on to the trips");
  }
});

test("C-6: the date changed after paying: the payment stays the account's, and the same trip is saved once, with the new date: no second checkout, one spend; a new date that changes the trip uses the paid trip at no charge", async () => {
  const ym = ymOf(summer()[1]), d1 = ym + "-10", d2 = ym + "-20";
  const p = boot(CAL({ date: d1 }), { saveFails: true });
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  await p.dlg("pay");
  p.w.paidTrips = 1; // the payment shows on the account
  await p.complete();
  assert.match(p.udHtml(), /paid for but isn't saved yet/);
  await p.dlg("close");
  p.w.saveFails = false;
  await p.go("dates");
  await p.click("day", d2);
  await p.click("dates");
  assert.equal(quiz(p).pick, null, "a new date: the trip is picked again");
  await p.pick(BUILT4);
  assert.equal(tripWhen(p), tripDates(d2, Z.plusDays(d2, 3)), "the trip page: the new dates (alone: they say how long)");
  await p.click("unlock");
  assert.deepEqual(p.w.saves.map((s) => [s.start, s.ok]), [[d1, false], [d2, true]], "the paid trip, saved with its new date");
  assert.deepEqual([p.w.checkouts, p.w.spends.length, purchases(p)], [1, 1, 1]);
  assert.match(p.html(), /Your trip is saved/);
  // a date that changes what the trip is (skiing comes in for July): another trip, so a new unlock, which uses the paid trip at no charge
  const ski = Object.keys(data.places).find((k) => data.places[k].area === "golden-bay");
  const withSki = { ...data, places: { ...data.places, [ski]: { ...data.places[ski], activities: [...data.places[ski].activities, "skiing"] } } };
  const q = boot(CAL({ date: d1, activities: ["skiing"] }), { saveFails: true, data: withSki });
  await q.signIn();
  await q.pick(BUILT4);
  await q.click("unlock");
  await q.dlg("pay");
  q.w.paidTrips = 1;
  await q.complete();
  await q.dlg("close");
  q.w.saveFails = false;
  const july = (+ym.slice(5) <= 7 ? +ym.slice(0, 4) : +ym.slice(0, 4) + 1) + "-07-20"; // the first one after the month chosen
  await q.go("dates");
  for (let i = 0; i < 12 && !dayB(q, july); i++) await q.click("cal-month", "1");
  await q.click("day", july);
  await q.click("dates");
  await q.pick(BUILT4);
  assert.match(q.html(), /Nothing for skiing on this route\./, "skiing is in it now");
  await q.click("unlock");
  assert.match(q.udHtml(), /You've paid for a trip that isn't saved yet/, "the paid trip, offered for this one");
  await q.dlg("go");
  assert.deepEqual(q.w.saves.map((s) => [s.start, s.ok]), [[d1, false], [july, true]]);
  assert.deepEqual([q.w.checkouts, q.w.spends.length, purchases(q)], [1, 1, 1]);
});

// ---- Part H: the page and the payment service agree about payments ----
// The payment service as Task 3f left it (task-3f-report-built.md, section 4), and the trips api, shared by every tab made from it
// (tab: a page, the same page after a reload, or another device), for any account (by token). Each account has one session on
// record. /checkout first gives the answers it always gave (409 for a paid trip left, or Premium owned); then it settles the
// recorded session (open: expired, so its form can't be paid any more; paid and not on the account yet: put on it; refunded: it
// doesn't count) and answers 409 if that changed what was asked for or its product; only then does it make a new session and record
// it. pay(): someone pays the form a tab has open (Stripe takes nothing on a session that has gone). land(): the webhook. refund():
// Stripe refunds a payment, and what it gave goes. answer: the next /checkout's own answer, when a test gives one.
function service() {
  const sv = { accts: {}, sessions: [], spends: [], asked: [], answer: null };
  const acct = (tok) => sv.accts[tok] || (sv.accts[tok] = { premium: false, paidTrips: 0, trips: [], last: null });
  const tokOf = (o) => String((o.headers || {}).Authorization || "").replace("Bearer ", "");
  const give = (s) => { const a = acct(s.tok); s.recorded = true; if (s.offer === "premium" || s.bundle) a.premium = true; if (s.offer === "trip") a.paidTrips++; };
  const take = (s) => { const a = acct(s.tok); if (s.offer === "premium" || s.bundle) a.premium = false; if (s.offer === "trip" && a.paidTrips) a.paidTrips--; };
  const routes = {
    ["GET " + ENT]: (o) => { const a = acct(tokOf(o)); return res(200, { ok: true, data: { entitlements: a.premium ? [{ productId: "prod_premium", purchaseId: "x", grantedAt: 1 }] : [], paidTrips: a.paidTrips } }); },
    "GET COMMERCE/offers": (o) => { const a = acct(tokOf(o)); return res(200, { ok: true, data: { premium: a.premium ? null : offer("prod_premium", 2500), trip: a.paidTrips ? null : offer(a.premium ? "prod_trip_alone" : "prod_bundle", a.premium ? 1500 : 2000), paidTrips: a.paidTrips } }); },
    "POST COMMERCE/checkout": (o) => {
      const tok = tokOf(o), want = JSON.parse(o.body).offer, a = acct(tok);
      sv.asked.push(tok + " " + want);
      const own = sv.answer && sv.answer();
      if (own) { sv.answer = null; return own; }
      const has = () => (want === "premium" ? a.premium && "owned" : a.paidTrips > 0 && "has_paid_trip");
      const product = () => (want === "premium" ? "premium" : a.premium ? "trip" : "bundle");
      if (has()) return res(409, { ok: false, error: has() });
      const was = product(), last = a.last;
      if (last && last.state === "open") last.state = "expired";
      if (last && last.state === "paid" && !last.refunded && !last.recorded) give(last);
      if (has() || product() !== was) return res(409, { ok: false, error: has() || "owned" });
      const s = (a.last = { id: sv.sessions.length + 1, tok, offer: want, bundle: product() === "bundle", state: "open" });
      sv.sessions.push(s);
      return res(200, { ok: true, data: { clientSecret: "cs_" + s.id, sessionId: "sess_" + s.id } });
    },
    "POST COMMERCE/trips/spend": (o) => {
      const a = acct(tokOf(o)), id = JSON.parse(o.body).spendId;
      if (!sv.spends.includes(id)) { if (!a.paidTrips) return res(409, { ok: false, error: "no_paid_trip" }); a.paidTrips--; sv.spends.push(id); }
      return res(200, { ok: true, data: { spent: true, paidTrips: a.paidTrips } });
    },
    "GET TRIPS": (o) => res(200, { data: { itineraries: acct(tokOf(o)).trips } }),
    "POST TRIPS": (o) => {
      const a = acct(tokOf(o)), b = JSON.parse(o.body), n = Object.values(sv.accts).reduce((t, x) => t + x.trips.length, 0) + 1;
      if (a.trips.some((x) => b.startDate <= x.endDate && b.endDate >= x.startDate)) return res(409, { ok: false, error: "date_overlap" });
      a.trips.push({ ...b, id: "t" + n, updatedAt: n });
      return res(200, { data: { id: "t" + n } });
    },
  };
  sv.tab = async (login = A, key = BUILT4, w0 = {}) => {
    const p = boot(CHRIST_QT(), { login, answer: routes, ...w0 });
    await p.signIn();
    if (p.w.clock) await p.wait(10);
    await p.pick(key);
    if (p.w.clock) await p.wait(10);
    return p;
  };
  sv.pay = async (p, { form = p.forms.length - 1, webhook = false, says = true } = {}) => {
    const f = p.forms[form], s = sv.sessions.find((x) => "cs_" + x.id === f.secret);
    if (f.destroyed || !s || s.state !== "open") return false;
    s.state = "paid";
    if (webhook) give(s);
    if (says) { f.opts.onComplete(); await tick(200); }
    return true;
  };
  sv.land = () => sv.sessions.filter((s) => s.state === "paid" && !s.refunded && !s.recorded).forEach(give);
  sv.refund = (id) => { const s = sv.sessions[id - 1]; s.refunded = true; if (s.recorded) take(s); };
  sv.acct = acct;
  return sv;
}
// what was charged (and kept), refunded, saved and spent, and the sessions that could still be paid
const ledger = (sv) => ({ charged: sv.sessions.filter((s) => s.state === "paid" && !s.refunded).length, refunded: sv.sessions.filter((s) => s.refunded).length, saved: Object.values(sv.accts).reduce((t, a) => t + a.trips.length, 0), spent: sv.spends.length, payable: sv.sessions.filter((s) => s.state === "open").length });
const WAIT = "Your payment went through and will show on your account shortly. Try again in a moment.";
const CREDIT = "You've paid for a trip that isn't saved yet. Unlock this one at no charge.";
const evCount = (p, name) => p.w.events.filter((e) => e[0] === name).length;
// what a tab says now, in short; and nothing it shows says, or suggests, what was charged (H-1)
function said(p) {
  assert.doesNotMatch(p.html() + p.udHtml() + p.text("u-err") + p.text("q-err") + p.text("q-status"), /charged/i, "nothing says what was charged");
  if (!(p.ud && p.ud.open)) return /Your trip is saved/.test(p.html()) ? "saved" : "the trip: " + topButton(p);
  const h = p.udHtml();
  if (/id="u-checkout"/.test(h)) return "the form";
  if (/data-u="pay"/.test(h)) return "the price, " + (h.match(/Unlock for ([^<]*)</) || [])[1] + (p.text("u-err") ? ": " + p.text("u-err") : "");
  return (h.match(/role="(?:alert|status)">([^<]+)</) || h.match(/<p>([^<]+)<\/p>/) || [, "?"])[1];
}
async function paidWait(sv, p) {
  await p.click("unlock");
  if (p.w.clock) await p.wait(20);
  await p.dlg("pay");
  if (p.w.clock) await p.wait(20);
  assert.equal(await sv.pay(p), true);
  if (p.w.clock) await p.wait(70000);
  assert.equal(said(p), WAIT, "paid, and it isn't on the account yet");
}

test("H-2: every Unlock asks the server: a form opened and left any way, then Unlock and pay make a new session and its own form; the old one can't be paid, nothing of it is left on screen, and begin_checkout counts once for each unlock", async () => {
  for (const [how, leave] of Object.entries(ALL)) {
    const sv = service(), p = await sv.tab();
    await p.click("unlock");
    await p.dlg("pay");
    assert.equal(said(p), "the form");
    await leave(p);
    await tick(20);
    assert.ok(p.forms[0].destroyed && !p.ud.open, how + ": the form is gone");
    await p.click("unlock");
    assert.equal(said(p), "the price, $20.00", how);
    assert.doesNotMatch(p.udHtml(), /u-checkout|u-loading/, how + ": nothing of the old form");
    assert.equal(sv.sessions.length, 1, how + ": nothing is asked for until they tap pay");
    await p.dlg("pay");
    assert.deepEqual([p.forms.map((f) => f.secret), sv.sessions.map((s) => s.state)], [["cs_1", "cs_2"], ["expired", "open"]], how + ": a new session, its own form; the old one can't be paid");
    assert.equal(await sv.pay(p, { form: 0 }), false, how + ": the old form takes nothing");
    assert.equal(await sv.pay(p, { webhook: true }), true);
    assert.equal(said(p), "saved", how);
    assert.deepEqual(ledger(sv), { charged: 1, refunded: 0, saved: 1, spent: 1, payable: 0 }, how);
    assert.deepEqual([evCount(p, "paywall_shown"), evCount(p, "begin_checkout"), evCount(p, "purchase")], [2, 2, 1], how + ": once for each unlock");
  }
});

test("H-2: a form paid just as it was left (the page never heard): Unlock and pay, and the server says what they have, so it unlocks with no second charge, whether or not the webhook has come", async () => {
  for (const webhook of ["never", "after the price showed"]) {
    const sv = service(), p = await sv.tab();
    await p.click("unlock");
    await p.dlg("pay");
    await sv.pay(p, { says: false });
    await p.dlg("later");
    await p.click("unlock");
    assert.equal(said(p), "the price, $20.00", webhook + ": the account doesn't show it yet");
    if (webhook !== "never") sv.land();
    await p.dlg("pay");
    assert.equal(said(p), CREDIT, webhook);
    assert.equal(p.forms.length, 1, webhook + ": no form for the paid session");
    await p.dlg("go");
    assert.equal(said(p), "saved", webhook);
    assert.deepEqual(ledger(sv), { charged: 1, refunded: 0, saved: 1, spent: 1, payable: 0 }, webhook);
    assert.equal(sv.sessions.length, 1, webhook + ": no second session");
  }
});

test("H-3: paid, and the webhook is late or never comes: Try again (or leaving and Unlock) asks /checkout first, with the payment's own offer, before it reads the account; the payment is put on the account and the trip is saved and spent once", async () => {
  for (const webhook of ["never", "late"]) for (const [how, again] of Object.entries(OUTS)) {
    const what = webhook + ", " + how, sv = service(), p = await sv.tab();
    await paidWait(sv, p);
    if (webhook === "late") sv.land();
    const from = p.w.calls.length;
    await again(p);
    await tick(200);
    await tick(60);
    assert.deepEqual(p.w.calls.slice(from, from + 2), ["POST COMMERCE/checkout", "GET " + ENT], what + ": /checkout first, then the account");
    assert.deepEqual(sv.asked, ["ID trip", "ID trip"], what);
    assert.equal(said(p), "saved", what);
    assert.deepEqual(ledger(sv), { charged: 1, refunded: 0, saved: 1, spent: 1, payable: 0 }, what);
    assert.deepEqual([sv.sessions.length, evCount(p, "purchase"), evCount(p, "begin_checkout")], [1, 1, 1], what);
  }
});

// Final review F2 and F5: the look after a payment names the offer and nothing else. Its 409 is read as "the payment is on the
// account", so it must never carry a currency or an amount that the service could refuse as changed.
test("H-3: Try again's /checkout sends the offer's name alone, never the currency or the amount a button showed", async () => {
  const sv = service(), p = await sv.tab(), bodies = [], ask = p.w.answer["POST COMMERCE/checkout"];
  p.w.answer["POST COMMERCE/checkout"] = (o) => { bodies.push(JSON.parse(o.body)); return ask(o); };
  await paidWait(sv, p);
  await p.dlg("retry");
  await tick(200);
  await tick(60);
  assert.deepEqual(bodies, [{ offer: "trip", currency: "nzd", shownCents: 2000 }, { offer: "trip" }], "the pay tap sends what its button showed; the look after the payment, the name only");
  assert.equal(said(p), "saved");
});

test("H-3: refunded before Try again: the server sells again (200), so the page forgets that payment, opens no form, and shows the price; only their own tap opens a new one", async () => {
  for (const landed of [false, true]) for (const [how, again] of Object.entries(OUTS)) {
    const what = (landed ? "on the account, then refunded" : "refunded before it was on the account") + ", " + how, sv = service(), p = await sv.tab();
    await paidWait(sv, p);
    if (landed) sv.land();
    sv.refund(1);
    await again(p);
    await tick(200);
    assert.equal(said(p), "the price, $20.00", what);
    assert.ok(isPage(p), what + ": a page, as for any price");
    assert.equal(p.forms.length, 1, what + ": no form opened by itself");
    assert.deepEqual(ledger(sv), { charged: 0, refunded: 1, saved: 0, spent: 0, payable: 1 }, what + ": the session made for that answer is never opened");
    await p.dlg("pay");
    assert.deepEqual([p.forms.map((f) => f.secret), sv.sessions.map((s) => s.state)], [["cs_1", "cs_3"], ["paid", "expired", "open"]], what + ": their tap makes a new one");
    await sv.pay(p, { webhook: true });
    assert.equal(said(p), "saved", what);
    assert.deepEqual(ledger(sv), { charged: 1, refunded: 1, saved: 1, spent: 1, payable: 0 }, what);
    assert.deepEqual([evCount(p, "purchase"), evCount(p, "begin_checkout")], [2, 2], what + ": two payments; the 200 starts a fresh unlock, which counts its own (fix round 1)");
  }
});

test("H-3: Try again gets grant_pending or an answer that isn't clear: the paid wait stays, with its words, for the payment's own unlock and for another trip's; nothing is opened, saved or spent, and the next Try again goes on", async () => {
  const UNCLEAR = {
    "503 grant_pending": () => res(503, { ok: false, error: "grant_pending" }),
    "503 checkout_unavailable": () => res(503, { ok: false, error: "checkout_unavailable" }),
    "500": () => res(500, { ok: false, error: "internal" }),
    "404 no_product": () => res(404, { ok: false, error: "no_product" }),
    "400": () => res(400, { ok: false, error: "bad_request" }),
    "a web page": () => raw(502, "<html>bad gateway</html>"),
    "a 200 with no session in it": () => res(200, { ok: true, data: {} }),
    "the connection drops": () => Promise.reject(new TypeError("Failed to fetch")),
  };
  for (const [what, answer] of Object.entries(UNCLEAR)) for (const at of ["its own unlock", "another trip's unlock"]) {
    const sv = service(), p = await sv.tab();
    await paidWait(sv, p);
    if (at !== "its own unlock") {
      await p.dlg("close");
      await p.pick(HAND);
      await p.click("unlock");
      assert.equal(said(p), WAIT, at);
    }
    sv.answer = answer;
    await p.dlg("retry");
    await tick(200);
    assert.equal(said(p), WAIT, what + ", " + at + ": the wait stays");
    assert.deepEqual(pressable(p).filter((n) => n !== "back"), ["retry", "close"], what + ", " + at + " (and Back to your trip, on a page)");
    assert.deepEqual([p.forms.length, ledger(sv)], [1, { charged: 1, refunded: 0, saved: 0, spent: 0, payable: 0 }], what + ", " + at);
    await p.dlg("retry");
    await tick(200);
    await tick(60);
    assert.equal(said(p), "saved", what + ", " + at + ": the next Try again");
    assert.deepEqual(ledger(sv), { charged: 1, refunded: 0, saved: 1, spent: at === "its own unlock" ? 1 : 0, payable: 0 }, what + ", " + at + " (a hand-checked trip never spends)");
  }
});

test("H-3: a Try again that hangs, however, gives up after 30 seconds and the wait stays; if it got there the payment was settled; the next Try again goes on, and no timers are left", async () => {
  for (const when of ["before", "after", "body"]) {
    const sv = service(), p = await sv.tab(A, BUILT4, { clock: true });
    await paidWait(sv, p);
    p.w.hangs = [{ on: "POST COMMERCE/checkout", when }];
    await p.dlg("retry");
    await tick(200);
    await p.wait(29000);
    assert.deepEqual(pressable(p), [], when + ": still asking at 29 seconds");
    await p.wait(1500);
    assert.equal(said(p), WAIT, when + ": the wait stays");
    assert.deepEqual(ledger(sv), { charged: 1, refunded: 0, saved: 0, spent: 0, payable: 0 }, when);
    await p.dlg("retry");
    await tick(200);
    await p.wait(100);
    assert.equal(said(p), "saved", when);
    assert.equal(sv.asked.length, when === "before" ? 2 : 3, when);
    assert.deepEqual(ledger(sv), { charged: 1, refunded: 0, saved: 1, spent: 1, payable: 0 }, when);
    noTimers(p, when);
  }
});

test("H-3: quick repeated taps on Try again, and Close, Escape or Back to your trip while it asks: one /checkout, one save, one spend", async () => {
  const sv = service(), p = await sv.tab();
  await paidWait(sv, p);
  p.w.hold = "COMMERCE/checkout";
  await p.dlg("retry");
  await p.dlg("retry");
  await p.dlg("close");
  assert.ok((await p.escape()).prevented, "Escape waits");
  await p.dlg("back");
  assert.deepEqual([p.w.held.length, p.ud.open], [1, true]);
  p.w.release();
  await tick(60);
  await p.dlg("retry");
  await tick(200);
  assert.equal(said(p), "saved");
  assert.deepEqual(sv.asked, ["ID trip", "ID trip"]);
  assert.deepEqual(ledger(sv), { charged: 1, refunded: 0, saved: 1, spent: 1, payable: 0 });
});

test("H-3: a reload in the middle (before Try again, while it asks, or after a refund's 200): a fresh page has no memory of the payment, never says what was charged, and the server still unlocks it with no second charge", async () => {
  for (const when of ["before Try again", "while Try again asks", "after a refund and a 200"]) {
    const sv = service(), p = await sv.tab();
    await paidWait(sv, p);
    if (when === "while Try again asks") { p.w.hangs = [{ on: "POST COMMERCE/checkout", when: "after" }]; await p.dlg("retry"); }
    if (when === "after a refund and a 200") { sv.refund(1); await p.dlg("retry"); await tick(200); assert.equal(said(p), "the price, $20.00"); }
    const q = await sv.tab(); // the page again, after a reload (or on another device)
    await q.click("unlock");
    if (when === "while Try again asks") assert.equal(said(q), CREDIT, when + ": settled while it asked");
    else {
      assert.equal(said(q), "the price, $20.00", when + ": the account doesn't show it");
      await q.dlg("pay");
      if (when === "after a refund and a 200") {
        assert.equal(await sv.pay(q, { webhook: true }), true);
        assert.equal(said(q), "saved");
        assert.deepEqual(ledger(sv), { charged: 1, refunded: 1, saved: 1, spent: 1, payable: 0 }, when);
        continue;
      }
      assert.equal(said(q), CREDIT, when + ": the server found it");
    }
    await q.dlg("go");
    assert.equal(said(q), "saved", when);
    assert.deepEqual(ledger(sv), { charged: 1, refunded: 0, saved: 1, spent: 1, payable: 0 }, when);
    assert.equal(sv.sessions.length, 1, when);
  }
});

test("H-3: two tabs on one account: the payment one tab waits for is used by the other, so Try again sells again (200) and shows the price; a 200 there also ends the form another tab has open (note 4); no tab says anything untrue, and nothing is charged twice", async () => {
  // the other tab unlocks the trip with the payment the first is waiting for
  let sv = service();
  const a = await sv.tab(), b = await sv.tab();
  await paidWait(sv, a);
  await b.click("unlock");
  assert.equal(said(b), "the price, $20.00", "b: the account doesn't show it yet");
  await b.dlg("pay");
  assert.equal(said(b), CREDIT, "b: the server found it");
  await b.dlg("go");
  assert.deepEqual([said(b), said(a)], ["saved", WAIT]);
  await a.dlg("retry");
  await tick(200);
  assert.match(a.html(), /Your account already has a trip/, "a: it was used, so a fresh unlock: their trips read again, and Replace or Keep asked before any price (fix round 1)");
  assert.deepEqual([said(a), said(b)], ["Checking…", "saved"]);
  await a.click("keep");
  assert.deepEqual([a.forms.length, ledger(sv)], [1, { charged: 1, refunded: 0, saved: 1, spent: 1, payable: 1 }], "Keep charges nothing");
  // refunded; the other tab opens a form; Try again here (200) means that form can't be paid any more
  sv = service();
  const c = await sv.tab(), d = await sv.tab();
  await paidWait(sv, c);
  sv.refund(1);
  await d.click("unlock");
  await d.dlg("pay");
  assert.equal(said(d), "the form");
  await c.dlg("retry");
  await tick(200);
  assert.deepEqual([said(c), said(d)], ["the price, $20.00", "the form"]);
  assert.equal(await sv.pay(d), false, "d's form can't be paid now (Stripe says so, in the form)");
  assert.equal(said(d), "the form", "d says nothing of its own about it");
  await d.dlg("later");
  await d.click("unlock");
  await d.dlg("pay");
  assert.equal(await sv.pay(d, { webhook: true }), true);
  assert.deepEqual([said(d), said(c)], ["saved", "the price, $20.00"]);
  assert.deepEqual(ledger(sv), { charged: 1, refunded: 1, saved: 1, spent: 1, payable: 0 });
});

test("H-3: two accounts in one tab: each Try again asks with its own account and its own payment; B never sees A's wait; nothing is charged twice", async () => {
  const sv = service(), p = await sv.tab(A);
  await paidWait(sv, p);
  await p.dlg("close");
  await signInNext(p, B);
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.equal(said(p), "the price, $20.00", "B: B's own price");
  await p.dlg("pay");
  await sv.pay(p);
  assert.equal(said(p), WAIT, "B paid; the webhook hasn't come");
  await p.dlg("retry");
  await tick(200);
  assert.equal(said(p), "saved", "B");
  await signInNext(p, A);
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.equal(said(p), WAIT, "A's payment is remembered");
  await p.dlg("retry");
  await tick(200);
  assert.equal(said(p), CREDIT, "A's account read again");
  await p.dlg("go");
  assert.equal(said(p), "saved", "A");
  assert.deepEqual(sv.asked, ["ID trip", "ID2 trip", "ID2 trip", "ID trip"]);
  assert.deepEqual([sv.acct("ID").trips.length, sv.acct("ID2").trips.length, ledger(sv)], [1, 1, { charged: 2, refunded: 0, saved: 2, spent: 2, payable: 0 }]);
});

test("H-3 (note 3): the wait on another trip's unlock asks with the offer that payment was for, never the unlock's own, so an early 409 can't answer before the payment is looked at", async () => {
  // paid for a built trip; Premium comes from the app meanwhile; the wait shows on a hand-checked trip
  const sv = service(), p = await sv.tab();
  await paidWait(sv, p);
  await p.dlg("close");
  await p.pick(HAND);
  await p.click("unlock");
  assert.equal(said(p), WAIT);
  sv.acct("ID").premium = true;
  await p.dlg("retry");
  await tick(200);
  assert.deepEqual(sv.asked, ["ID trip", "ID trip"], "the payment's offer");
  assert.equal(said(p), "saved", "the hand-checked trip is theirs with Premium");
  assert.deepEqual([sv.acct("ID").paidTrips, ledger(sv)], [1, { charged: 1, refunded: 0, saved: 1, spent: 0, payable: 0 }], "and the payment is on the account, a trip still to unlock");
  // paid for Premium; the wait shows on a built trip: it asks for Premium
  const sv2 = service(), q = await sv2.tab(A, HAND);
  await paidWait(sv2, q);
  await q.dlg("close");
  await q.pick(BUILT4);
  await q.click("unlock");
  assert.equal(said(q), WAIT);
  await q.dlg("retry");
  await tick(200);
  assert.deepEqual(sv2.asked, ["ID premium", "ID premium"]);
  assert.equal(said(q), "the price, $15.00", "Premium is on the account: the trip alone");
});

test("H-3: signed out while Try again asks (401): sign in again; the payment is still remembered, and Try again then goes on", async () => {
  const sv = service(), p = await sv.tab();
  await paidWait(sv, p);
  sv.answer = () => res(401, { ok: false, error: "unauthorized" });
  await p.dlg("retry");
  await tick(200);
  assert.match(p.html(), /sign in again/i);
  assert.ok(!p.ud.open);
  await p.signIn();
  await p.pick(BUILT4);
  await p.click("unlock");
  assert.equal(said(p), WAIT);
  await p.dlg("retry");
  await tick(200);
  await p.dlg("go");
  assert.equal(said(p), "saved");
  assert.deepEqual(ledger(sv), { charged: 1, refunded: 0, saved: 1, spent: 1, payable: 0 });
});

test("H-3: the account can't be read after Try again's 409: the wait stays, and its Try again asks /checkout again (409 straight away now) and goes on", async () => {
  const sv = service(), p = await sv.tab();
  await paidWait(sv, p);
  p.w.hangs = [{ on: "GET " + ENT, when: "lost", times: 30 }];
  await p.dlg("retry");
  await tick(200);
  assert.equal(said(p), WAIT, "still waiting: the account couldn't be read");
  await p.dlg("retry");
  await tick(200);
  assert.deepEqual(sv.asked, ["ID trip", "ID trip", "ID trip"]);
  assert.equal(said(p), "saved");
  assert.deepEqual(ledger(sv), { charged: 1, refunded: 0, saved: 1, spent: 1, payable: 0 });
});

test("H-3: after Try again's 200 the unlock is an ordinary one that hasn't paid: every way out leaves it, and the next Unlock starts afresh at the price", async () => {
  for (const [how, leave] of Object.entries(ALL)) {
    const sv = service(), p = await sv.tab();
    await paidWait(sv, p);
    sv.refund(1);
    await p.dlg("retry");
    await tick(200);
    assert.equal(said(p), "the price, $20.00", how);
    await leave(p);
    await tick(20);
    assert.ok(!p.ud.open, how + ": it leaves, as an unpaid price does");
    await p.click("unlock");
    assert.equal(said(p), "the price, $20.00", how + ": a new unlock");
    assert.deepEqual([p.forms.length, ledger(sv)], [1, { charged: 0, refunded: 1, saved: 0, spent: 0, payable: 1 }], how);
  }
});

test("H-1: whatever fails, on a fresh page (a reload, or another device) after a payment made elsewhere, for the same product or another, nothing says or suggests what was charged, and nothing is charged twice", async () => {
  const lost = (on) => (sv, p) => { p.w.hangs = [{ on, when: "lost" }]; };
  const FAILS = {
    "the account can't be read": lost("GET " + ENT),
    "the trips can't be read": lost("GET TRIPS"),
    "the price can't be read": lost("GET COMMERCE/offers"),
    "checkout: 503 checkout_unavailable": (sv) => { sv.answer = () => res(503, { ok: false, error: "checkout_unavailable" }); },
    "checkout: 503 grant_pending": (sv) => { sv.answer = () => res(503, { ok: false, error: "grant_pending" }); },
    "checkout: 500": (sv) => { sv.answer = () => res(500, { ok: false, error: "internal" }); },
    "checkout: the connection drops": lost("POST COMMERCE/checkout"),
  };
  const SAYS = [/^We couldn’t reach the payment service\. Nothing was saved\.$/, /^the price, \$\d+\.00: (We couldn’t reach the payment service\. Nothing was saved\.|A payment on this account is still being confirmed\. Try again in a minute\.)$/]; // (fix round 1, M5)
  for (const paidFor of [BUILT4, HAND]) for (const unlocks of [BUILT4, HAND]) for (const [what, fail] of Object.entries(FAILS)) {
    const name = "paid for " + (paidFor === HAND ? "Premium" : "a trip") + ", then " + (unlocks === HAND ? "a hand-checked trip" : "a built trip") + " on a fresh page, " + what;
    const sv = service(), first = await sv.tab(A, paidFor);
    await paidWait(sv, first);
    const p = await sv.tab(A, unlocks);
    if (!/checkout/.test(what)) fail(sv, p);
    await p.click("unlock");
    if (/checkout/.test(what)) { fail(sv, p); await p.dlg("pay"); }
    await tick(60);
    const now = said(p);
    if (what === "the trips can't be read") assert.equal(now, TRIPS_NONE_SAVED, name); // (M8)
    else assert.ok(SAYS.some((re) => re.test(now)), name + ": " + now);
    assert.equal(ledger(sv).charged, 1, name);
  }
});

test("H-3: Unlock on the trip, with the paid wait closed, says Checking… while it asks (as the account read does), and the line goes with the answer", async () => {
  for (const [what, answer] of [["409", null], ["unclear", () => res(503, { ok: false, error: "checkout_unavailable" })]]) {
    const sv = service(), p = await sv.tab();
    await paidWait(sv, p);
    await p.dlg("close");
    await tick(20);
    sv.answer = answer;
    p.w.hold = "COMMERCE/checkout";
    await p.click("unlock");
    assert.deepEqual([p.text("q-status"), p.ud.open, p.w.held.length], ["Checking…", false, 1], what + ": asking, with the trip on screen");
    p.w.release();
    await tick(200);
    assert.equal(p.text("q-status"), "", what);
    assert.equal(said(p), what === "409" ? "saved" : WAIT, what);
  }
});

// ---- Part H, fix round 1 ----
test("H-3 fix round 1 (I1, the review's PROBE-4): after a 200 the unlock looks again: another tab used the payment and saved the trip, so Try again reads their trips, says Checking… while it does (M2), and asks Replace or Keep before any price; Keep charges nothing", async () => {
  for (const choice of ["keep", "replace"]) {
    const sv = service(), a = await sv.tab(), b = await sv.tab();
    await paidWait(sv, a);
    await b.click("unlock");
    await b.dlg("pay");
    assert.equal(said(b), CREDIT);
    await b.dlg("go");
    assert.equal(said(b), "saved");
    a.w.hold = "TRIPS";
    await a.dlg("retry");
    await tick(60);
    assert.deepEqual([said(a), a.w.held.length], ["Checking…", 1], choice + ": the wait's words go, and their trips are read again");
    a.w.release();
    await tick(200);
    assert.match(a.html(), /Your account already has a trip/, choice + ": asked first");
    assert.doesNotMatch(a.udHtml(), /data-u="pay"|\$/, choice + ": no price yet");
    await a.click(choice);
    await tick(200);
    if (choice === "keep") assert.ok(!a.ud.open && !/data-u="pay"/.test(a.udHtml()), "Keep: nothing to pay");
    else assert.equal(said(a), "the price, $15.00", "Replace: only now the price, for the trip they chose to replace");
    assert.deepEqual([a.forms.length, ledger(sv)], [1, { charged: 1, refunded: 0, saved: 1, spent: 1, payable: 1 }], choice + ": nothing more charged, saved or spent");
  }
});

test("H-3 fix round 1 (M3, the review's PROBE-2): a 200 given to the wait shown on another trip's unlock: that payment is forgotten, that trip's own price shows with no form, and paying saves it once", async () => {
  const sv = service(), p = await sv.tab();
  await paidWait(sv, p);
  await p.dlg("close");
  await p.pick(HAND);
  await p.click("unlock");
  assert.equal(said(p), WAIT);
  sv.refund(1);
  await p.dlg("retry");
  await tick(200);
  assert.deepEqual([said(p), sv.asked, p.forms.length], ["the price, $25.00", ["ID trip", "ID trip"], 1], "asked with the payment's own offer, then this trip's price");
  await p.dlg("pay");
  assert.equal(await sv.pay(p, { webhook: true }), true);
  assert.equal(said(p), "saved");
  assert.deepEqual(ledger(sv), { charged: 1, refunded: 1, saved: 1, spent: 0, payable: 0 }, "a hand-checked trip never spends");
});

test("H fix round 1 (M5): a pay tap answered 503 grant_pending says a payment is still being confirmed, in the paywall's error line, and the price button comes back as it was; nothing is charged, and the next tap asks again", async () => {
  const sv = service(), p = await sv.tab();
  await p.click("unlock");
  sv.answer = () => res(503, { ok: false, error: "grant_pending" });
  await p.dlg("pay");
  await tick(20);
  assert.deepEqual([p.text("u-err"), payButton(p), isPage(p), p.forms.length], ["A payment on this account is still being confirmed. Try again in a minute.", { words: "Unlock for $20.00", working: false, off: false }, true, 0]);
  assert.equal(said(p), "the price, $20.00: A payment on this account is still being confirmed. Try again in a minute.");
  await p.dlg("pay");
  await tick(20);
  assert.deepEqual([said(p), sv.asked, ledger(sv)], ["the form", ["ID trip", "ID trip"], { charged: 0, refunded: 0, saved: 0, spent: 0, payable: 1 }]);
});

// ---- The flow gauntlet's picks (owner, 2026-12-03): sign-up round 3, trip page round 4, paywall round 4, break 1 round 2, break 2
// round 3, questions round 2 ----
const Q = req("../public/plan/quiz.js");
const mailForm = (p) => { const m = p.html().match(/<div id="q-mail"[^>]*>/); return m && { open: !/ hidden>$/.test(m[0]), expanded: (p.html().match(/id="q-mail-btn"[^>]* aria-expanded="(\w+)"/) || [])[1] }; };

test("sign-up: Apple, Google, then Continue with email, which opens the email form in place and keeps it open; the email box sits just above Build my trip", async () => {
  const p = boot(CHRIST_QT(), { email: "" });
  await tick();
  assert.equal(step(p), "account");
  assert.deepEqual(mailForm(p), { open: false, expanded: "false" }, "a first visit: the form closed behind its button");
  assert.deepEqual([...p.html().matchAll(/<button type="button" class="q-(apple|google|mailbtn)"/g)].map((m) => m[1]), ["apple", "google", "mailbtn"]);
  assert.ok(p.html().includes('<button type="button" class="q-mailbtn" id="q-mail-btn" data-act="email" aria-expanded="false" aria-controls="q-mail">'));
  assert.ok(p.html().includes('<div id="q-mail" class="q-mail" role="region" aria-labelledby="q-mail-btn" hidden><form id="q-form"'), "a region named by its button");
  assert.match(p.html(), /<p class="q-error" id="q-err" role="alert"><\/p><label class="q-optin">[^]*?<\/label><button type="submit" class="q-cta" id="q-go" aria-describedby="q-err">Build my trip<\/button><\/form>/);
  assert.doesNotMatch(p.html(), /Confirm password|q-pass2/, "one password field");
  await p.click("email");
  assert.deepEqual(mailForm(p), { open: true, expanded: "true" }, "opened in place");
  await p.click("email");
  assert.deepEqual(mailForm(p), { open: true, expanded: "true" }, "a second tap leaves it open");
  await p.click("mode", "signin");
  assert.deepEqual(mailForm(p), { open: true, expanded: "true" }, "drawn again with nothing typed: still open");
});

test("sign-up: the email form is open from the start when there is email to go on: an email in its field, an error to show, or the reset path", async () => {
  const n = boot(CHRIST_QT(), { email: "" });
  await tick();
  await n.click("mode", "signin");
  assert.deepEqual(mailForm(n), { open: false, expanded: "false" }, "nothing to go on: closed, drawn again or not");
  const e = boot(CHRIST_QT(), { email: "x@y.nz" });
  await tick();
  await e.click("mode", "signin");
  assert.deepEqual(mailForm(e), { open: true, expanded: "true" }, "an email in its field");
  // the sign-in ran out before the save: the account step again, signing in, its error shown in the form
  const r = boot(CHCH(2));
  await r.signIn();
  await r.pick(FREE);
  r.w.expired = ["ID"];
  await r.click("save");
  await tick(20);
  assert.equal(step(r), "account");
  assert.deepEqual(mailForm(r), { open: true, expanded: "true" }, "an error to show");
  assert.match(r.html(), /<div id="q-mail"[^>]*><form id="q-form"[^]*<p class="q-error" id="q-err" role="alert">Please sign in again to save your trip\.<\/p>/, "in the form");
  // the reset path: the form alone (no other way in), open, and not a region of a button that isn't there
  const f = boot(CHRIST_QT(), { email: "" });
  await tick();
  await f.click("mode", "forgot");
  assert.ok(f.html().includes('<div id="q-mail" class="q-mail"><form id="q-form"'), "open, as the step's only content");
  assert.doesNotMatch(f.html(), /q-mail-btn|q-apple|q-google/);
  // the rule, and an error shown later opens the form it's in
  assert.match(CODE, /open = mode === "forgot" \|\| !!\(acct\.open \|\| acct\.email \|\| acct\.error\)/);
  assert.match(CODE, /function setErr\(text, field, ok\) \{\s*if \(text\) openEmail\(\);/);
});

test("sign-up: the password's eye shows and hides it, its pressed state and its name in step with what the field shows; a tap on it leaves focus in the field", async () => {
  const p = boot(CHRIST_QT());
  await tick();
  const eyeTag = () => (p.html().match(/<button type="button" class="q-eye"[^>]*>/) || [])[0];
  const field = () => (p.html().match(/<input id="q-pass" type="(\w+)"/) || [])[1];
  // the eye as drawn, the button outside the field's label
  assert.ok(p.html().includes('<div class="q-field"><label for="q-pass">Password</label><span class="q-pw"><input id="q-pass" type="password"'));
  assert.deepEqual([field(), eyeTag()], ["password", '<button type="button" class="q-eye" data-act="eye" aria-pressed="false" aria-label="Show password">']);
  // a tap on it (the button as drawn: its attributes read from and written to the screen)
  const re = (n) => new RegExp('(class="q-eye"[^>]* ' + n + '=")([^"]*)');
  const eye = { getAttribute: (n) => (p.html().match(re(n)) || [])[2] ?? null, setAttribute(n, v) { p.root.innerHTML = p.root.innerHTML.replace(re(n), "$1" + v); }, focus() {}, classList: { toggle() {} } };
  const tap = async () => { p.root.fire("click", { target: { closest: (s) => (s === "[data-act]" ? eye : null) } }); await tick(); };
  await tap();
  assert.deepEqual([field(), eyeTag()], ["text", '<button type="button" class="q-eye" data-act="eye" aria-pressed="true" aria-label="Hide password">'], "shown");
  await tap();
  assert.deepEqual([field(), eyeTag()], ["password", '<button type="button" class="q-eye" data-act="eye" aria-pressed="false" aria-label="Show password">'], "hidden again");
  // signing in has the same eye
  await p.click("mode", "signin");
  assert.deepEqual([field(), eyeTag()], ["password", '<button type="button" class="q-eye" data-act="eye" aria-pressed="false" aria-label="Show password">']);
  // a press on it doesn't take focus from the field
  const down = { prevented: false, preventDefault() { down.prevented = true; }, target: { closest: (s) => (s === '[data-act="eye"]' ? eye : null) } };
  p.root.fire("mousedown", down);
  assert.ok(down.prevented);
  // (fix round 1, the review's M4) a pointer tap while typing, when focus leaves the field all the same (a touch can move it to the
  // button): the field gets it back, its caret where it was, as it shows its words
  const pw = p.el("q-pass"), onEye = { target: { closest: (s) => (s === '[data-act="eye"]' ? eye : null) }, preventDefault() {} };
  pw.focus();
  pw.setSelectionRange(2, 4);
  p.root.fire("pointerdown", onEye);
  p.root.fire("mousedown", onEye);
  p.blur();
  pw.setSelectionRange(0, 0);
  await tap();
  assert.deepEqual([field(), p.focus, pw.selectionStart, pw.selectionEnd], ["text", "the password field", 2, 4], "focus and the caret back in the field");
  // from the keyboard (no pointer first): focus stays where it was, and the caret too
  p.blur();
  await tap();
  assert.deepEqual([field(), p.focus, pw.selectionStart, pw.selectionEnd], ["password", "nothing", 2, 4], "a key on the button: focus stays with the button");
  // a pointer tap that started outside the field: nothing to give back
  p.root.fire("pointerdown", onEye);
  await tap();
  assert.deepEqual([field(), p.focus], ["text", "nothing"]);
});

// ---- Fix round 1 of the port (the review's I1): the paywall without the trip view ----
test("I1: with tripview.js lost on the way (one dropped request), Unlock still shows the price, with no day strip, and paywall_shown counts it once, as with it", async () => {
  const run = async (w0) => {
    const p = await atTrip(w0);
    await p.click("unlock");
    assert.ok(isPage(p), "the selling page");
    const page = p.udHtml(), first = shownTimes(p);
    await p.dlg("later");
    await p.click("unlock");
    return { p, page, first, again: shownTimes(p) };
  };
  const lost = await run({ code: (c) => c.replace(pub("tripview.js"), "") }), whole = await run({});
  assert.match(lost.p.tv.innerHTML, /Your days would not show\. Reload the page to see them\./, "the trip page says so (tripview.js lost)");
  assert.match(lost.page, /<button type="button" class="q-cta" data-u="pay">Unlock for \$20\.00<\/button>/, "the price");
  assert.doesNotMatch(lost.page, /u-days-h|q-strip|We couldn’t reach the payment service/, "no day strip, and no failure");
  assert.ok(lost.page.includes(SHOTS_PART) && lost.page.includes(HOW_IT_WORKS + FAQ_PART), "the rest of the page as ever");
  assert.ok(whole.page.includes(DAYS_PART), "(with the trip view: its days)");
  assert.equal(lost.page, whole.page.replace(/<section class="q-more"><h3 id="u-days-h">.*?<\/section>/, ""), "the same page, less the day strip");
  assert.deepEqual([lost.first, lost.again], [1, whole.again], "counted once, and as often as with the trip view");
  assert.equal(whole.first, 1);
  // drawn first, then counted: a page that couldn't be drawn was never shown
  const fnAt = CODE.indexOf("  function showPrice("), body = CODE.slice(fnAt, CODE.indexOf("\n  }\n", fnAt));
  assert.ok(body.indexOf("showU(") > 0 && body.indexOf('track("paywall_shown")') > body.indexOf("showU("), body.slice(0, 200));
});

test("the trip so far, under the answers of every question after the first: only the answers to the steps before it (Back to a question never shows its own), never on the start, a break, the calendar (V2 fix 18) or from the account step on; each part after the first whole, with its dot in front (V2 fix 17)", async () => {
  const d = ymOf(summer()[1]) + "-10", dates = tripDates(d, Z.plusDays(d, 3)), to = "Christchurch → Queenstown";
  const p = boot(CAL({ date: d }));
  await tick();
  const want = {
    start: undefined, band: "From Christchurch", days: "From Christchurch ∙ A long weekend", finish: "From Christchurch ∙ 4 days", break1: undefined,
    season: to + " ∙ 4 days", month: to + " ∙ 4 days ∙ Summer", dates: undefined, // (the calendar's own line instead: V2 fix 18)
    pace: to + " ∙ " + dates, drive: to + " ∙ " + dates, who: to + " ∙ " + dates, age: to + " ∙ " + dates, vibe: to + " ∙ " + dates, break2: undefined,
    into: undefined, // (What are you into?: the cards alone, owner 2026-12-04)
    food: to + " ∙ " + dates, heard: to + " ∙ " + dates, account: undefined,
  };
  for (const [name, line] of Object.entries(want)) {
    await p.go(name);
    assert.equal(step(p), name);
    assert.equal(soFar(p), line, name);
    assert.equal((p.html().match(/class="q-sofar"/g) || []).length, line ? 1 : 0, name + ": once at most");
    // a line never starts or ends on a dot: where it goes on its own line, then each other part kept whole with its dot in front,
    // in the line that is pulled back by the dot's width (styles.css .q-sofar-more), so a dot shows only between two parts
    if (line) {
      const more = (p.html().match(/<span class="q-sofar-more">(.*?)<\/span><\/p>/) || [])[1] || "";
      assert.deepEqual([...more.matchAll(/<span class="q-nb"><span class="q-sep">(∙)<\/span>([^<]*)<\/span>/g)].map((m) => m[1] + m[2]), line.split(" ∙ ").slice(1).map((x) => "∙" + x), name);
    }
  }
  // Not sure yet: no when at all
  const u = boot(CHRIST_QT());
  await tick();
  await u.go("pace");
  assert.equal(soFar(u), to + " ∙ 4 days");
  // signed in: the cards and the trip have none
  await u.go("account");
  await u.signIn();
  await u.pick(BUILT4);
  assert.equal(soFar(u), undefined, "the trip");
  await u.go("choice");
  assert.equal(soFar(u), undefined, "the cards");
});

test("the trip page's Why rows: a row only for an answer they gave that is true of the trip, their answer in bold", async () => {
  const rows = (p) => [...p.html().matchAll(/<li><span class="q-why-i"><svg class="tv-i" aria-hidden="true"><use href="[^"#]*#([\w-]+)"\/><\/svg><\/span><span><b>([^<]*)<\/b>, [^<]+<\/span><\/li>/g)].map((m) => m[1] + ": " + m[2]);
  // no cards said yes to: no Interests row
  assert.deepEqual(rows(await shown(CHRIST_QT(), BUILT4)), ["footprints: Some walking", "car: Some driving", "utensils: Food tips"]);
  // cards said yes to that the trip has: their row, after the driving
  const into = rows(await shown({ ...CHRIST_QT(), into: ["Scenic", "Walks"] }, BUILT4));
  assert.deepEqual(into.map((r) => r.split(":")[0]), ["footprints", "car", "camera", "utensils"]);
  assert.match(into[2], /^camera: (Scenic|Walks)/);
  // the driving question never asked (a long way in two days): no Driving row; a hand-checked trip has none either (not planned with it)
  assert.deepEqual(rows(await shown({ ...ANSWERS("christchurch", "picton", 2), drive: 360 }, "built-christchurch-2-oneway")).filter((r) => r.startsWith("car")), []);
  assert.deepEqual(rows(await shown(CHRIST_QT(), HAND)).filter((r) => r.startsWith("car")), []);
  // no food tips asked for: never a row saying the trip has them; "No food tips" only when no place in it is one to eat (else no row)
  const noFood = { ...CHRIST_QT(), food: false }, eats = built(noFood, BUILT4).days.some((d) => d.items.some((it) => data.places[it.siteId].category.includes("Food")));
  assert.deepEqual(rows(await shown(noFood, BUILT4)).filter((r) => r.startsWith("utensils")), eats ? [] : ["utensils: No food tips"]);
});

test("the photo breaks: break 1 is the trip so far (Round 2): the start town's card photo and two of its featured places (never the one that photo shows), where it goes and its days, the town's line, Next: when you’re going; break 2 (Round 3): the line on the band, the vibe's photo and its credit, Next: what you’re into", async () => {
  const img = (src) => '<img src="' + src + '" alt="" width="640" height="480" />', thumb = (id) => data.places[id].thumb, town = (id) => Q.TOWNS.find((t) => t.id === id);
  for (const [start, end, days, route, places] of [
    ["christchurch", "queenstown", 4, "Christchurch → Queenstown", ["awaroa-godley-head-loop", "bridle-path"]],
    // Larnach Castle is featured, but it's what the card photo shows (TOWNS site): the next two
    ["dunedin", "dunedin", 4, "Dunedin loop", ["royal-albatross-centre", "st-clair-hot-salt-water-pool"]],
    // its one featured place is the card photo's: the card photo alone
    ["queenstown", "queenstown", 3, "Queenstown loop", []],
  ]) {
    const p = boot(ANSWERS(start, end, days));
    await tick();
    await p.go("break1");
    assert.equal(step(p), "break1", start);
    assert.equal(p.html(), '<h1 tabindex="-1">Your trip so far</h1><div class="q-paytrip q-brk"><div class="q-hero">' + [town(start).img, ...places.map(thumb)].map(img).join("") + "</div>" +
      "<p>" + route + '</p><p><span class="q-nb">' + days + ' days</span></p><p class="q-brk-body"><b>' + town(start).name + ".</b> " + town(start).fact + "</p></div>" +
      '<button type="button" class="q-cta q-next" data-act="next">Next: when you’re going</button>', start);
    await p.click("next");
    assert.equal(step(p), "season", start + ": the step its button named");
  }
  const b = Q.breakLine(2, { vibes: ["relax"] }), p = boot(CHRIST_QT());
  await tick();
  await p.go("break2");
  assert.equal(p.html(), '<h1 tabindex="-1">Over 500 places on the island</h1><p class="q-brk-body">Picking the ones that fit you.</p><div class="q-brk"><div class="q-hero">' + img(b.img) + '</div><small class="q-brk-credit">' + b.credit + "</small></div>" +
    '<button type="button" class="q-cta q-next" data-act="next">Next: what you’re into</button>');
  await p.click("next");
  assert.equal(step(p), "into", "the step its button named");
});

test("the paywall's card, and the trip page's, for a trip with no photo of its own: no photos at all, the card's words as ever", async () => {
  const none = { ...data, places: Object.fromEntries(Object.entries(data.places).map(([k, v]) => [k, { ...v, thumb: null }])) };
  const p = await atTrip({ data: none });
  assert.ok(p.html().includes('<div class="q-paytrip"><p>Christchurch → Queenstown</p><p><span class="q-nb">4 days</span></p></div>'), "the trip page");
  await p.click("unlock");
  assert.deepEqual(payTrip(p.udHtml()), { name: text(built(CHRIST_QT(), BUILT4).label), line: "Christchurch → Queenstown 4 days", photos: 0 });
  assert.doesNotMatch(payCard(p.udHtml()), /q-hero/);
});

// ---- Task V2: the flow redesign's small fixes (owner, 2026-12-03) ----
test("V2 fix 12: the email form's button says Build my trip when creating an account (Sign in and Send reset email as they were), and true to it: the sign-up goes straight on to the trips built for them", async () => {
  const go = (p) => (p.html().match(/<button type="submit" class="q-cta" id="q-go" aria-describedby="q-err">([^<]*)<\/button>/) || [])[1];
  const p = boot(CHRIST_QT(), { email: "" });
  await tick();
  assert.equal(go(p), "Build my trip");
  await p.click("mode", "signin");
  assert.equal(go(p), "Sign in");
  await p.click("mode", "forgot");
  assert.equal(go(p), "Send reset email");
  await p.click("mode", "create");
  assert.equal(go(p), "Build my trip");
  // an email sign-up: signUp, then the trips built for the answers (the choice step), nothing else first
  p.w.email = "new@b.nz";
  await p.click("email");
  p.root.fire("submit", { preventDefault() {} });
  await tick(20);
  assert.ok(p.w.asked.some((a) => /^POST https:\/\/identitytoolkit\.googleapis\.com\/v1\/accounts:signUp\?/.test(a)), p.w.asked.join(" | "));
  assert.equal(step(p), "choice");
  assert.match(p.html(), /data-act="pick"/, "the trips");
});

// ---- The owner's phone round (2026-12-04): signing in after a sign-up with an email that has an account ----
// (2026-12-04, later: the switch with the same error read as nothing happening, so the typed password is tried first)
const authCalls = (p, from = 0) => p.w.asked.slice(from).filter((a) => /identitytoolkit/.test(a)).map((a) => a.match(/accounts:(\w+)/)[1]);
test("sign-up with an email that already has an account and its own password: signed in, on to the trips, as a sign-in (no sign-up counted, no opt-in saved)", async () => {
  const p = boot(CHRIST_QT(), { email: "", signUpError: "EMAIL_EXISTS" });
  await tick();
  p.w.email = "has@b.nz";
  await p.click("email");
  p.root.fire("submit", { preventDefault() {} });
  await tick(20);
  assert.deepEqual(authCalls(p), ["signUp", "signInWithPassword"]);
  assert.equal(step(p), "choice");
  assert.match(p.html(), /data-act="pick"/, "the trips");
  assert.ok(!p.w.events.some(([n]) => n === "sign_up"), "not a new account");
  assert.ok(!p.w.asked.some((a) => /firestore/.test(a)), "no opt-in written");
});
test("sign-up with an email that already has an account, a password not its own (or a Google or Apple account): Sign in, the email kept, the password empty, focused and marked, and its password signs in", async () => {
  const go = (p) => (p.html().match(/<button type="submit" class="q-cta" id="q-go" aria-describedby="q-err">([^<]*)<\/button>/) || [])[1];
  const p = boot(CHRIST_QT(), { email: "", signUpError: "EMAIL_EXISTS", signInError: "INVALID_LOGIN_CREDENTIALS" });
  await tick();
  p.w.email = "has@b.nz";
  await p.click("email");
  p.root.fire("submit", { preventDefault() {} });
  await tick(20);
  assert.deepEqual(authCalls(p), ["signUp", "signInWithPassword"]);
  assert.equal(step(p), "account");
  assert.equal(go(p), "Sign in", "the form is Sign in now");
  assert.match(p.html(), /<h1 tabindex="-1">Sign in and we’ll build your trip<\/h1>/);
  assert.equal(p.text("q-err"), "That email already has an account. Sign in with its password, or with Google or Apple.");
  assert.deepEqual(mailForm(p), { open: true, expanded: "true" }, "the form open");
  assert.equal(p.w.emailSet, "has@b.nz", "the email kept");
  assert.equal(p.w.passSet, undefined, "the password not put back: it wasn't this account's");
  assert.equal(p.el("q-pass").getAttribute("aria-invalid"), "true", "the password marked");
  assert.equal(p.focus, "the password field");
  // (the stand-in keeps one password field across redraws, so the order is read from the source: marked and focused in the form
  // drawn anew, then scrolled to; and only on the account step, as the answer can land after Back: R1-M1, parked)
  assert.match(CODE, /render\(\);\s*setErr\(acct\.error, "q-pass"\);\s*var f = document\.getElementById\("q-pass"\); if \(f\) \{ f\.focus\(\{ preventScroll: true \}\); f\.scrollIntoView\(\{ block: "center" \}\); \}/);
  assert.match(CODE, /if \(err && !session && shown === "account" && acct\.mode === "create" && err\.code === "EXISTS_OTHER_PASSWORD"\)/);
  // its own password: a sign-in, not another sign-up, and on to the trips
  p.w.signUpError = p.w.signInError = null;
  const before = p.w.asked.length;
  p.root.fire("submit", { preventDefault() {} });
  await tick(20);
  assert.deepEqual(authCalls(p, before), ["signInWithPassword"]);
  assert.equal(step(p), "choice");
});
test("sign-up with an email that already has an account, and the sign-in after it fails another way (too many tries): that error, in the create form", async () => {
  const p = boot(CHRIST_QT(), { email: "", signUpError: "EMAIL_EXISTS", signInError: "TOO_MANY_ATTEMPTS_TRY_LATER : Access disabled" });
  await tick();
  p.w.email = "has@b.nz";
  await p.click("email");
  p.root.fire("submit", { preventDefault() {} });
  await tick(20);
  assert.equal(step(p), "account");
  assert.equal(p.text("q-err"), "Too many tries. Wait a few minutes and try again.");
  assert.match(p.html(), /<h1 tabindex="-1">Create your account/, "still the create form");
  // another sign-up error is shown as before, with no sign-in tried
  const q = boot(CHRIST_QT(), { email: "", signUpError: "WEAK_PASSWORD : Password should be at least 6 characters" });
  await tick();
  q.w.email = "new@b.nz";
  await q.click("email");
  q.root.fire("submit", { preventDefault() {} });
  await tick(20);
  assert.deepEqual(authCalls(q), ["signUp"]);
  assert.equal(q.text("q-err"), "Choose a password with at least 6 characters.");
});
test("a trip that ends where it starts is a loop, never 'and back' (owner, 2026-12-04): the trip so far and the cards' line", async () => {
  const p = boot(ANSWERS("christchurch", "christchurch", 2), { email: "" });
  await tick();
  await p.go("season");
  assert.equal(soFar(p), "Christchurch loop ∙ 2 days");
  await p.go("account");
  p.w.email = "new@b.nz";
  await p.click("email");
  p.root.fire("submit", { preventDefault() {} });
  await tick(20);
  assert.equal(step(p), "choice");
  assert.match(p.html(), /<p class="q-kicker">\d+ trips? for a Christchurch loop . 2 days<\/p>/); // (trip variety: "for", not "fit")
  assert.doesNotMatch(CODE, /" and back"/, "nowhere in the planner");
});

// ---- Task V2, fix round 1 (I1, M8 of its review): the first view's photos are sized only with the page at its top ----
test("V2 fixes 3 and 5, fix rounds 1 and 2: the trip card's photos are fitted to the fold only at the top, never on a tap: once scrolled, a view switched, a resize, the fonts arriving or the bar's words changing measure and change nothing; at the top a view switch or a day tab doesn't either", async () => {
  const p = await shown(CHRIST_QT(), HAND, { premium: true, hold: ENT }); // (a late Premium answer to come: the bar's words change)
  assert.ok(p.w.fold.includes("measure") && p.w.fold.includes("height "), "drawn at the top: measured and fitted: " + p.w.fold);
  p.w.fold.length = 0;
  p.w.fontsIn(); // the web fonts arriving before any tap: fitted again
  assert.ok(p.w.fold.includes("measure"), "fonts before a tap: fitted again");
  p.root.scrollTop = 150;
  p.w.fold.length = 0;
  await p.click("tv-view", "days", true); // the view switched (paintTrip)
  p.w.resized(); // resized, or turned
  p.w.fontsIn(); // the web fonts arrived
  p.w.release(); // the account read: Premium, so the bar's words change (showOwned)
  await tick(30);
  assert.equal(line(p), OWNED_LINE, "(the bar's words did change)");
  assert.deepEqual(p.w.fold, [], "nothing measured or changed while scrolled");
  // back at the top: a tap on the view switch or a day tab changes nothing either, nor do fonts that arrive after it (a view's own
  // weight), so what is under the finger stays put (N1)
  p.root.scrollTop = 0;
  await p.click("tv-view", "trip", true);
  await p.click("tv-view", "days", true);
  await p.click("tv-tab", "1", true);
  p.w.fontsIn();
  assert.deepEqual(p.w.fold, [], "a tap at the top, then fonts: nothing measured or changed");
  // a resize at the top fits it again, its own height put back first, then measured
  p.w.resized();
  assert.deepEqual(p.w.fold.slice(0, 2), ["height ", "measure"]);
});

// ---- Trip variety (Task 4): the cards say "for", and a card whose trip has days over the driving answer says how many ----
// Each card as drawn: its trip's key, its photo, its long driving line (undefined: none), and its words from the foot on
const tripCards = (p) => [...p.html().matchAll(/<button type="button" class="q-trip" data-act="pick" data-val="([^"]*)">(.*?)<\/button>/g)].map((m) => ({
  key: m[1], img: (m[2].match(/<img src="([^"]*)"/) || [])[1], long: (m[2].match(/<em class="q-trip-long">([^<]*)<\/em>/) || [])[1], end: m[2].slice(m[2].indexOf("<em>")),
}));
const kicker = (p) => (p.html().match(/<p class="q-kicker">([^<]*)<\/p>/) || [])[1];

test("trip variety: the kicker says for; a card with days over the driving answer says how many under its foot, a hand-checked one too; a card without has no empty row", async () => {
  // Christchurch to Queenstown in 4 days: on Some driving only the Deep South's trip has days over it (two), on A little every trip has
  for (const [drive, want] of [
    [240, [[HAND, undefined], [BUILT4, undefined], [BUILT4 + "-south", "2 long driving days"]]],
    [120, [[HAND, "2 long driving days"], [BUILT4, "2 long driving days"], [BUILT4 + "-south", "2 long driving days"]]],
  ]) {
    const p = boot({ ...CHRIST_QT(), drive });
    await p.signIn();
    await p.go("choice");
    assert.equal(kicker(p), "3 trips for Christchurch to Queenstown ∙ 4 days", drive + ": the kicker");
    const cards = tripCards(p);
    assert.deepEqual(cards.map((c) => [c.key, c.long]), want, drive + ": " + p.html());
    // the line right after the foot, last on the card; no line, no row
    for (const c of cards) assert.equal(c.end, "<em>4 days ∙ Ends in Queenstown</em>" + (c.long ? '<em class="q-trip-long">' + c.long + "</em>" : "") + "</span>", drive + ", " + c.key);
  }
});

test("trip variety: five cards that share towns each get a photo of their own, and their long driving lines", async () => {
  // A fortnight's loop from Christchurch on A little driving: the hand-checked trip first, then the built ones by fewest days over it
  const p = boot(CHCH(14, { drive: 120 }));
  await p.signIn();
  await p.go("choice");
  assert.equal(kicker(p), "5 trips for a Christchurch loop ∙ 14 days");
  const cards = tripCards(p);
  assert.deepEqual(cards.map((c) => c.long), ["7 long driving days", "4 long driving days", "4 long driving days", "5 long driving days", "5 long driving days"]);
  assert.ok(cards.every((c) => c.img), "a photo on every card");
  assert.equal(new Set(cards.map((c) => c.img)).size, 5, "five different photos: " + cards.map((c) => c.img).join(" "));
});
