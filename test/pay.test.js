import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const req = createRequire(import.meta.url);
const P = req("../public/plan/pay.js");
const read = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");

const res = (status, body) => ({ ok: status < 400, status, json: async () => body });
function fake(script) {
  const calls = [];
  const f = async (url, opts) => { calls.push({ url, opts }); return script(url, opts, calls.length); };
  f.calls = calls;
  return f;
}
const offer = (priceCents, currency = "nzd") => ({ productId: "p", priceCents, currency });
const built = { kind: "built", key: "built-x" };
const hand = { kind: "suggested", key: "two-days-x" };
const free = { kind: "suggested", key: "christchurch-in-a-day", free: true };
const none = { premium: false, paidTrips: 0 };

test("tripOffer, the six rules in order (the app's)", () => {
  // 1. hand-checked and free
  assert.deepEqual(P.tripOffer(free, none), { kind: "free" });
  assert.deepEqual(P.tripOffer(free, { premium: true, paidTrips: 2 }), { kind: "free" });
  // 2. hand-checked, premium owned
  assert.deepEqual(P.tripOffer(hand, { premium: true, paidTrips: 0 }), { kind: "owned" });
  // 3. hand-checked: buy premium (a paid trip left doesn't pay for a hand-checked trip)
  assert.deepEqual(P.tripOffer(hand, none), { kind: "buy", offer: "premium" });
  assert.deepEqual(P.tripOffer(hand, { premium: false, paidTrips: 3 }), { kind: "buy", offer: "premium" });
  // 4. built, a paid trip left (premium or not)
  assert.deepEqual(P.tripOffer(built, { premium: false, paidTrips: 1 }), { kind: "credit" });
  assert.deepEqual(P.tripOffer(built, { premium: true, paidTrips: 1 }), { kind: "credit" });
  // 5. built, premium owned: the trip alone (the page only ever sends "trip")
  assert.deepEqual(P.tripOffer(built, { premium: true, paidTrips: 0 }), { kind: "buy", offer: "trip", bundle: false });
  // 6. built: the bundle
  assert.deepEqual(P.tripOffer(built, none), { kind: "buy", offer: "trip", bundle: true });
});

// W1: unknown never means free
test("tripOffer: an account state it doesn't understand is never free, owned or credit", () => {
  for (const bad of [undefined, null, {}, { premium: "yes", paidTrips: 0 }, { premium: false, paidTrips: "1" }, { premium: false, paidTrips: -1 }, { premium: false, paidTrips: 1.5 }]) {
    assert.deepEqual(P.tripOffer(built, bad), { kind: "unknown" }, JSON.stringify(bad));
    assert.deepEqual(P.tripOffer(hand, bad), { kind: "unknown" }, JSON.stringify(bad));
  }
  assert.deepEqual(P.tripOffer(free, undefined), { kind: "free" }, "a free trip needs no answer");
});

test("the commerce base is the one service, and every call carries the visitor's token", async () => {
  assert.equal(P.COMMERCE, "https://commerce-staging.blacksands.app/v1/apps/southislandguide"); // no page host here: staging (Part T)
  const f = fake((u) => res(200, { ok: true, data: u.endsWith("/offers") ? { premium: offer(2500), trip: offer(1500), paidTrips: 0 } : { entitlements: [], paidTrips: 0 } }));
  await P.getOffers(f, "TOK");
  await P.getEntitlements(f, "TOK");
  assert.deepEqual(f.calls.map((c) => [c.opts.method, c.url]), [["GET", P.COMMERCE + "/offers"], ["GET", P.COMMERCE + "/entitlements?fresh=1"]]);
  assert.ok(f.calls.every((c) => c.opts.headers.Authorization === "Bearer TOK"));
});

test("getOffers: the answer as given; a malformed answer, an error or no signal is a rejection, never a default", async () => {
  const good = { premium: offer(2500), trip: null, paidTrips: 1 };
  assert.deepEqual(await P.getOffers(fake(() => res(200, { ok: true, data: good })), "T"), good);
  const bad = [
    res(200, { ok: true }), res(200, { ok: true, data: {} }), res(200, { ok: true, data: { premium: null, trip: null } }),
    res(200, { ok: true, data: { premium: offer("25"), trip: null, paidTrips: 0 } }),
    res(200, { ok: true, data: { premium: offer(0), trip: null, paidTrips: 0 } }),
    res(200, { ok: true, data: { premium: offer(2500, "dollars"), trip: null, paidTrips: 0 } }),
    res(200, { ok: true, data: { premium: null, trip: undefined, paidTrips: 0 } }),
    res(200, { ok: false, error: "x" }), res(500, { ok: false, error: "boom" }), res(200, "not an object"),
    { ok: true, status: 200, json: async () => { throw new SyntaxError("html"); } },
  ];
  for (const r of bad) await assert.rejects(P.getOffers(fake(() => r), "T"), (e) => typeof e.status === "number");
  await assert.rejects(P.getOffers(fake(() => { throw new TypeError("network"); }), "T"), (e) => e.status === 0);
});

test("getEntitlements: premium is any entry; the paid trips are the count; a malformed answer rejects", async () => {
  const ok = (d) => fake(() => res(200, { ok: true, data: d }));
  assert.deepEqual(await P.getEntitlements(ok({ entitlements: [], paidTrips: 0 }), "T"), { premium: false, paidTrips: 0 });
  assert.deepEqual(await P.getEntitlements(ok({ entitlements: [{ productId: "a", purchaseId: "b", grantedAt: 1 }], paidTrips: 2 }), "T"), { premium: true, paidTrips: 2 });
  for (const d of [undefined, {}, { entitlements: "x", paidTrips: 0 }, { entitlements: [], paidTrips: "0" }, { entitlements: [], paidTrips: -1 }])
    await assert.rejects(P.getEntitlements(ok(d), "T"), (e) => typeof e.status === "number", JSON.stringify(d));
  await assert.rejects(P.getEntitlements(fake(() => res(401, { ok: false, error: "unauthorized" })), "T"), (e) => e.status === 401);
});

test("createCheckout: sends only the offer name; gives back the client secret and session id; errors carry status and name", async () => {
  const f = fake(() => res(200, { ok: true, data: { clientSecret: "cs_x", sessionId: "cs_1" } }));
  assert.deepEqual(await P.createCheckout(f, "TOK", "trip"), { clientSecret: "cs_x", sessionId: "cs_1" });
  assert.equal(f.calls[0].url, P.COMMERCE + "/checkout");
  assert.equal(f.calls[0].opts.method, "POST");
  assert.deepEqual(JSON.parse(f.calls[0].opts.body), { offer: "trip" }, "never a product id or a price");
  await assert.rejects(P.createCheckout(fake(() => res(409, { ok: false, error: "has_paid_trip" })), "T", "trip"), (e) => e.status === 409 && e.error === "has_paid_trip");
  await assert.rejects(P.createCheckout(fake(() => res(503, { ok: false, error: "checkout_unavailable" })), "T", "trip"), (e) => e.status === 503);
  for (const d of [undefined, {}, { clientSecret: "", sessionId: "s" }, { clientSecret: "c" }, { clientSecret: 5, sessionId: "s" }])
    await assert.rejects(P.createCheckout(fake(() => res(200, { ok: true, data: d })), "T", "trip"), (e) => typeof e.status === "number");
});

// Currencies (Task 5): the service picks the currency from the visitor's country; the page sends back the one it showed, and the
// service refuses (409 price_changed) when it would now charge in another
test("createCheckout: the currency the price was shown in goes beside the offer's name, as /offers gave it", async () => {
  const f = fake(() => res(200, { ok: true, data: { clientSecret: "cs_x", sessionId: "cs_1" } }));
  assert.deepEqual(await P.createCheckout(f, "TOK", "premium", "NZD"), { clientSecret: "cs_x", sessionId: "cs_1" });
  assert.equal(f.calls[0].opts.body, '{"offer":"premium","currency":"NZD"}');
  await assert.rejects(P.createCheckout(fake(() => res(409, { ok: false, error: "price_changed" })), "T", "trip", "NZD"), (e) => e.status === 409 && e.error === "price_changed");
});

// Final review F2: the amount on the button goes too, as shownCents, and the service refuses when it would now charge another
test("createCheckout: the amount the price was shown at goes with its currency, as shownCents", async () => {
  const f = fake(() => res(200, { ok: true, data: { clientSecret: "cs_x", sessionId: "cs_1" } }));
  assert.deepEqual(await P.createCheckout(f, "TOK", "premium", "NZD", 2499), { clientSecret: "cs_x", sessionId: "cs_1" });
  assert.equal(f.calls[0].opts.body, '{"offer":"premium","currency":"NZD","shownCents":2499}');
});

test("waitForGrant resolves when paidTrips rises and gives up after 30 tries", async () => {
  const state = (n) => res(200, { ok: true, data: { entitlements: [], paidTrips: n } });
  // rises on the 4th look
  const f = fake((u, o, k) => state(k < 4 ? 0 : 1));
  assert.equal(await P.waitForGrant(f, "T", { paidTrips: 0, premium: false }, { ms: 0 }), true);
  assert.equal(f.calls.length, 4);
  // never rises: exactly 30 looks, then false
  const never = fake(() => state(0));
  assert.equal(await P.waitForGrant(never, "T", { paidTrips: 0, premium: false }, { ms: 0 }), false);
  assert.equal(never.calls.length, 30);
  // a failed look is a try, not a throw; the grant after it still counts
  const flaky = fake((u, o, k) => { if (k < 3) throw new TypeError("network"); return state(1); });
  assert.equal(await P.waitForGrant(flaky, "T", { paidTrips: 0, premium: false }, { ms: 0 }), true);
  // a count that didn't rise is no grant
  assert.equal(await P.waitForGrant(fake(() => state(1)), "T", { paidTrips: 1, premium: false }, { tries: 3, ms: 0 }), false);
  // the number of tries is the caller's
  const three = fake(() => state(0));
  await P.waitForGrant(three, "T", { paidTrips: 0, premium: false }, { tries: 3, ms: 0 });
  assert.equal(three.calls.length, 3);
});

test("waitForGrant for a hand-checked trip waits for premium, not for a paid trip", async () => {
  const withPremium = res(200, { ok: true, data: { entitlements: [{ productId: "p", purchaseId: "x", grantedAt: 1 }], paidTrips: 0 } });
  assert.equal(await P.waitForGrant(fake(() => withPremium), "T", { paidTrips: 0, premium: false }, { want: "premium", ms: 0 }), true);
  // premium alone is no grant for a built trip
  assert.equal(await P.waitForGrant(fake(() => withPremium), "T", { paidTrips: 0, premium: false }, { want: "trip", tries: 2, ms: 0 }), false);
  // and a paid trip alone is none for a hand-checked one
  const trip = res(200, { ok: true, data: { entitlements: [], paidTrips: 1 } });
  assert.equal(await P.waitForGrant(fake(() => trip), "T", { paidTrips: 0, premium: false }, { want: "premium", tries: 2, ms: 0 }), false);
});

test("spendTrip posts the spend id and nothing else; 409 no_paid_trip rejects", async () => {
  const f = fake(() => res(200, { ok: true, data: { spent: true, paidTrips: 0 } }));
  assert.deepEqual(await P.spendTrip(f, "TOK", "sp-1"), { spent: true, paidTrips: 0 });
  assert.equal(f.calls[0].url, P.COMMERCE + "/trips/spend");
  assert.deepEqual(JSON.parse(f.calls[0].opts.body), { spendId: "sp-1" });
  await assert.rejects(P.spendTrip(fake(() => res(409, { ok: false, error: "no_paid_trip" })), "T", "s"), (e) => e.status === 409 && e.error === "no_paid_trip");
  await assert.rejects(P.spendTrip(fake(() => res(200, { ok: true, data: { spent: false } })), "T", "s"), (e) => typeof e.status === "number");
});

test("priceLabel: the amount in its currency, en-NZ, from the offer", () => {
  assert.equal(P.priceLabel(1500, "nzd"), new Intl.NumberFormat("en-NZ", { style: "currency", currency: "nzd" }).format(15));
  assert.match(P.priceLabel(1550, "NZD"), /15\.50/);
  assert.match(P.priceLabel(1000, "usd"), /10\.00/);
});

// (pinned whole, so a change of locale, or of how Node writes one, is noticed)
test("priceLabel: each currency the site sells in, as the button shows it", () => {
  for (const [cents, currency, label] of [[2499, "NZD", "$24.99"], [1999, "AUD", "A$19.99"], [1999, "CAD", "CA$19.99"], [1499, "USD", "US$14.99"], [999, "EUR", "€9.99"], [999, "GBP", "£9.99"]])
    assert.equal(P.priceLabel(cents, currency), label, currency);
});

// W5: prices come only from /offers
test("no price, currency or percent in the page's code or text", () => {
  for (const f of ["plan/pay.js", "plan/quiz.js", "plan/account.js", "plan/index.html"]) {
    assert.doesNotMatch(read(f), /\$\s?\d|\d\s?(NZD|USD|AUD)|\b(NZD|USD|AUD)\b|\d+\s?%\s?off|\bsale\b|\bwas\s+\$/i, f);
  }
  assert.doesNotMatch(read("plan/quiz.js") + read("plan/account.js"), /priceCents\s*[=:]\s*\d/);
});

// W6
test("STRIPE_KEY is a publishable key, and no secret key is anywhere in public/", () => {
  assert.match(P.STRIPE_KEY, /^pk_/);
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const files = walk(fileURLToPath(new URL("../public", import.meta.url))).filter((p) => !/\.(webp|png|jpg|jpeg|ico|woff2?|mp4)$/i.test(p));
  assert.ok(files.length > 10);
  for (const p of files) assert.doesNotMatch(readFileSync(p, "utf8"), /\b(sk_(test|live)_|rk_(test|live)_|whsec_)/, p);
});

test("pay.js is on the plan page before the quiz, and Stripe.js is not (it loads only when someone pays)", () => {
  const html = read("plan/index.html");
  assert.ok(html.indexOf("/plan/pay.js") > html.indexOf("/plan/account.js") && html.indexOf("/plan/pay.js") < html.indexOf("/plan/quiz.js"));
  assert.ok(!/stripe/i.test(html));
});

// Part T, and the final review's I2 and M1: the service, the Stripe key and whether payments are on (PAY_ON) come from the
// page's own host name, decided in pay.js alone; quiz.js reads PAY_ON, never the key's text. Three kinds of host:
// - kiwiguide.app and www.kiwiguide.app: production and the live key, on only once that key is a live one (pk_live_);
// - a test host (*.workers.dev, localhost, 127.0.0.1): staging and Stripe's test key, on;
// - every other host: production and the live key, off, so the test key and staging never reach it.
const PROD = "https://commerce.blacksands.app/v1/apps/southislandguide";
const STAGING = "https://commerce-staging.blacksands.app/v1/apps/southislandguide";
const TEST_KEY = "pk_test_51UFQzuKL24Ka53qRKEZ0uiS1Aqt8pYfism0Fxv9E5BRAVMJAxgXFpVSsKYQKhrC6xYsrnFJVxlegz1EO6tLMv7dj00JwOUhA2W";
// The live key as pay.js holds it (set 2026-12-14, ahead of switch-on day); the placeholder it replaced plays the site before.
const LIVE_KEY = /var LIVE_KEY = "([^"]*)";/.exec(read("plan/pay.js"))[1], PLACEHOLDER = "pk_test_REPLACE_BEFORE_PREVIEW";
const ON = { commerce: PROD, key: LIVE_KEY, on: true }, OFF = { commerce: PROD, key: LIVE_KEY, on: false };
const BEFORE = { commerce: PROD, key: PLACEHOLDER, on: false }, TEST = { commerce: STAGING, key: TEST_KEY, on: true };
const LIVE_HOSTS = ["kiwiguide.app", "www.kiwiguide.app"];
const TEST_HOSTS = ["paid-kiwiguide.blacksands.workers.dev", "1a2b3c4d-paid-kiwiguide.blacksands.workers.dev", "localhost", "127.0.0.1"];
const OFF_HOSTS = ["kiwiguide.blacksands.app",
  "kiwiguide.app.example.com", "www.kiwiguide.app.example.com", "xkiwiguide.app", "evil-kiwiguide.app", "app.kiwiguide.app", "kiwiguide.app.", "www.kiwiguide.app.",
  "KIWIGUIDE.APP", "Kiwiguide.app", "WWW.KIWIGUIDE.APP", " kiwiguide.app", "kiwiguide.app ", "kiwiguide.app/", "https://kiwiguide.app", "kiwiguide",
  // look-alikes of the test hosts
  "workers.dev", ".workers.dev", "paid-kiwiguide.blacksands.workers.dev.", "PAID-KIWIGUIDE.BLACKSANDS.WORKERS.DEV", "evilworkers.dev", "x.workers.dev.example.com",
  "workers.dev.example.com", "https://x.workers.dev", "x.workers.dev/", "x y.workers.dev", "localhost.", "LOCALHOST", "localhost.example.com", "127.0.0.1.", "127.0.0.2", "127.0.0.1.example.com",
  // a host with a port is none of them (location.hostname never has one)
  "kiwiguide.app:443", "www.kiwiguide.app:443", "localhost:8787", "127.0.0.1:8787", "x.workers.dev:443",
  "", undefined, null, ["kiwiguide.app"], { toString: () => "kiwiguide.app" }, ["localhost"], { toString: () => "x.workers.dev" }];
const hostName = (h) => JSON.stringify(h) || String(h);

test("payTarget: the live hosts get production and the live key, on; test hosts get staging, the test key, on; any other host gets production and the live key, off", () => {
  for (const h of LIVE_HOSTS) assert.deepEqual(P.payTarget(h), ON, h);
  for (const h of TEST_HOSTS) assert.deepEqual(P.payTarget(h), TEST, h);
  for (const h of OFF_HOSTS) assert.deepEqual(P.payTarget(h), OFF, hostName(h));
});

// pay.js as the page runs it: a script, with the page's location. code: pay.js's text, changed as a test needs
function payOn(location, code = read("plan/pay.js")) {
  const module = {};
  new Function("location", "module", code)(location, module);
  return module.exports;
}
const target = (M) => ({ commerce: M.COMMERCE, key: M.STRIPE_KEY, on: M.PAY_ON });

test("switch-on: pay.js holds Kiwi Guide's live key, once, and it turns payments on at kiwiguide.app and www.kiwiguide.app only", () => {
  const src = read("plan/pay.js");
  assert.match(LIVE_KEY, /^pk_live_51UFQzuKL24Ka53qR[A-Za-z0-9]+$/, "a live publishable key of the test key's own Stripe account");
  assert.ok(TEST_KEY.startsWith("pk_test_51UFQzuKL24Ka53qR"), "the test key's account part, as above");
  assert.equal(LIVE_KEY.length, TEST_KEY.length, "as long as the test key: a short paste fails here");
  assert.equal(src.split('"' + LIVE_KEY + '"').length - 1, 1, "the live key is written once in pay.js");
  for (const h of LIVE_HOSTS) assert.deepEqual(target(payOn({ hostname: h })), ON, h);
  for (const h of TEST_HOSTS) assert.deepEqual(target(payOn({ hostname: h })), TEST, h);
  for (const h of OFF_HOSTS) assert.deepEqual(target(payOn({ hostname: h })), OFF, hostName(h));
  // before it, with the placeholder: off on the live hosts
  const before = src.replace('"' + LIVE_KEY + '"', '"' + PLACEHOLDER + '"');
  for (const h of LIVE_HOSTS) assert.deepEqual(target(payOn({ hostname: h }, before)), BEFORE, h);
  // any other kind of key there is off too (a test key, a secret one by mistake, none)
  for (const k of ["pk_test_51abc", "sk_live_x", "", "pk_live"]) assert.equal(payOn({ hostname: "kiwiguide.app" }, src.replace('"' + LIVE_KEY + '"', JSON.stringify(k))).PAY_ON, false, k);
});

test("the live key is written once in the site, in pay.js, and the placeholder nowhere; quiz.js decides nothing from the key's text", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const walk = (d) => readdirSync(d).flatMap((n) => { if (["node_modules", ".git", ".wrangler", "test"].includes(n)) return []; const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const files = walk(root).filter((p) => !/\.(webp|png|jpg|jpeg|ico|woff2?|mp4|zip)$/i.test(p));
  const where = (s) => files.flatMap((p) => Array(readFileSync(p, "utf8").split(s).length - 1).fill(p.slice(root.length).replace(/\\/g, "/")));
  assert.deepEqual(where(LIVE_KEY), ["public/plan/pay.js"]);
  assert.deepEqual(where(PLACEHOLDER), []);
  assert.doesNotMatch(read("plan/quiz.js"), /pk_(test|live)_|STRIPE_KEY\s*[!=]==/, "no key text, and no comparison with the key");
});

test("pay.js reads the host name once, when it loads: the live site gets production and the live key, on; a test host calls staging with the test key; any other host calls production, off", async () => {
  for (const [host, want] of [["kiwiguide.app", ON], ["www.kiwiguide.app", ON], ["paid-kiwiguide.blacksands.workers.dev", TEST], ["localhost", TEST], ["127.0.0.1", TEST], ["xkiwiguide.app", OFF], ["kiwiguide.blacksands.app", OFF]]) {
    let reads = 0;
    const M = payOn({ get hostname() { reads++; return host; } });
    assert.deepEqual(target(M), want, host);
    const f = fake((u) => res(200, { ok: true, data: u.endsWith("/offers") ? { premium: offer(2500), trip: offer(1500), paidTrips: 0 } : u.endsWith("/checkout") ? { clientSecret: "cs", sessionId: "s" } : u.endsWith("/spend") ? { spent: true } : { entitlements: [], paidTrips: 0 } }));
    await M.getOffers(f, "TOK");
    await M.createCheckout(f, "TOK", "trip");
    await M.waitForGrant(f, "TOK", { paidTrips: 0, premium: false }, { tries: 1, ms: 0 });
    await M.spendTrip(f, "TOK", "sp1");
    assert.deepEqual(f.calls.map((c) => c.url), [want.commerce + "/offers", want.commerce + "/checkout", want.commerce + "/entitlements?fresh=1", want.commerce + "/trips/spend"], host);
    assert.equal(reads, 1, host + ": the host name is read once, when the script loads");
  }
});

test("the plan page may also call the staging service (connect-src), and only there", () => {
  const h = read("_headers");
  const plan = /\n\/plan\/\*\r?\n {2}! Content-Security-Policy\r?\n {2}Content-Security-Policy: ([^\r\n]*)/.exec(h)[1];
  const connect = plan.split("; ").find((d) => d.startsWith("connect-src ")).split(" ");
  for (const s of ["https://commerce-staging.blacksands.app", "https://commerce.blacksands.app"]) assert.ok(connect.includes(s), s);
  assert.equal(h.split("commerce-staging").length - 1, 1, "staging is named once in _headers");
});

// Currencies (Task 5): a tester plays a visitor from another country with ?country=XX on the page's address. Test hosts only (the
// staging service reads it; production never sees it): the live site, and any host that isn't a test host, adds nothing.
test("payCountry: on a test host, ?country= with exactly two letters is sent on in upper case; anything else, and any other host, adds nothing", () => {
  for (const h of TEST_HOSTS) {
    for (const [search, want] of [["?country=fr", "?country=FR"], ["?country=NZ", "?country=NZ"], ["?country=gB", "?country=GB"], ["?a=1&country=au&b=2", "?country=AU"], ["?country=%66r", "?country=FR"]])
      assert.equal(P.payCountry(h, search), want, h + " " + search);
    for (const search of ["", "?", "?country", "?country=", "?country=france", "?country=f", "?country=fra", "?country=f1", "?country=12", "?country=fr%20", "?country=+fr", "?country=éé", "?country=f&r=1", "?xcountry=fr", "?Country=fr", "?a=country=fr", "#country=fr", undefined, null, 5, ["country=fr"], { country: "fr" }])
      assert.equal(P.payCountry(h, search), "", h + " " + hostName(search));
  }
  for (const h of [...LIVE_HOSTS, ...OFF_HOSTS]) assert.equal(P.payCountry(h, "?country=fr"), "", hostName(h));
});

test("?country= is read once, when pay.js loads, and goes with /offers and /checkout only; kiwiguide.app never sends it, before switch-on day or after", async () => {
  const answer = (u) => res(200, { ok: true, data: /\/offers/.test(u) ? { premium: offer(2500), trip: offer(1500), paidTrips: 0 } : /\/checkout/.test(u) ? { clientSecret: "cs", sessionId: "s" } : /\/spend/.test(u) ? { spent: true } : { entitlements: [], paidTrips: 0 } });
  const paths = async (M) => {
    const f = fake(answer);
    await M.getOffers(f, "TOK");
    await M.createCheckout(f, "TOK", "trip", "EUR");
    await M.waitForGrant(f, "TOK", { paidTrips: 0, premium: false }, { tries: 1, ms: 0 });
    await M.spendTrip(f, "TOK", "sp1");
    return f.calls.map((c) => c.url.replace(M.COMMERCE, ""));
  };
  const PLAIN = ["/offers", "/checkout", "/entitlements?fresh=1", "/trips/spend"];
  for (const host of TEST_HOSTS) {
    let reads = 0;
    const location = { hostname: host, get search() { reads++; return "?country=fr"; } };
    const M = payOn(location);
    Object.defineProperty(location, "search", { get() { reads++; return "?country=de"; } }); // the address changes after the page loaded
    assert.deepEqual(await paths(M), ["/offers?country=FR", "/checkout?country=FR", "/entitlements?fresh=1", "/trips/spend"], host);
    assert.equal(reads, 1, host + ": the address is read once, when the script loads");
    assert.deepEqual(await paths(payOn({ hostname: host, search: "?country=france" })), PLAIN, host + ": not two letters");
    assert.deepEqual(await paths(payOn({ hostname: host, search: "" })), PLAIN, host + ": none");
  }
  const before = read("plan/pay.js").replace('"' + LIVE_KEY + '"', '"' + PLACEHOLDER + '"');
  for (const host of [...LIVE_HOSTS, "kiwiguide.blacksands.app", "xkiwiguide.app"]) for (const code of [undefined, before])
    assert.deepEqual(await paths(payOn({ hostname: host, search: "?country=fr" }, code)), PLAIN, host + (code ? ", with the placeholder" : ""));
});

// Currencies (Task 5), the words: the price is in the visitor's own currency now, so nothing says it is in US dollars only
test("the payment question and the terms say which currency as the owner approved them; nothing under public/ says prices are in US dollars only", () => {
  assert.ok(read("plan/quiz.js").includes('["Who takes the payment?", "Stripe, in the currency shown on the button. Its payment form opens on this page."]'), "the paywall's question");
  assert.ok(read("terms/index.html").includes("<p>Prices on kiwiguide.app are shown in New Zealand, Australian, Canadian or US dollars, pounds or euros, depending on the country you are in. In the app, the App Store shows the price in your store's currency. Either way, you see the price before you pay.</p>"), "the terms, section 2");
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const files = walk(fileURLToPath(new URL("../public", import.meta.url))).filter((p) => !/\.(webp|png|jpg|jpeg|ico|woff2?|mp4)$/i.test(p));
  assert.ok(files.length > 10);
  for (const p of files) assert.doesNotMatch(readFileSync(p, "utf8"), /in US dollars|\(USD\)/i, p);
});
