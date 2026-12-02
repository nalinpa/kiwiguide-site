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

// Part T: the service and the Stripe key come from the page's own host name. Production and the live key on kiwiguide.app
// and www.kiwiguide.app only; staging and the test key everywhere else, so the test site pays through the test server.
const PROD = "https://commerce.blacksands.app/v1/apps/southislandguide";
const STAGING = "https://commerce-staging.blacksands.app/v1/apps/southislandguide";
const TEST_KEY = "pk_test_51UFQzuKL24Ka53qRKEZ0uiS1Aqt8pYfism0Fxv9E5BRAVMJAxgXFpVSsKYQKhrC6xYsrnFJVxlegz1EO6tLMv7dj00JwOUhA2W";
// the live key's placeholder, as quiz.js's payClick checks it ("Payments aren't set up yet.", no checkout; quiz.test.js)
const PLACEHOLDER = /STRIPE_KEY === "([^"]+)"/.exec(read("plan/quiz.js"))[1];
const LIVE = { commerce: PROD, key: PLACEHOLDER }, TEST = { commerce: STAGING, key: TEST_KEY };

test("payTarget: production and the live key on exactly kiwiguide.app and www.kiwiguide.app; every other host gets staging and the test key", () => {
  assert.equal(PLACEHOLDER, "pk_test_REPLACE_BEFORE_PREVIEW", "the live site keeps today's placeholder");
  for (const h of ["kiwiguide.app", "www.kiwiguide.app"]) assert.deepEqual(P.payTarget(h), LIVE, h);
  const others = ["paid-kiwiguide.blacksands.workers.dev", "1a2b3c4d-paid-kiwiguide.blacksands.workers.dev", "localhost", "127.0.0.1", "kiwiguide.blacksands.app",
    "kiwiguide.app.example.com", "www.kiwiguide.app.example.com", "xkiwiguide.app", "evil-kiwiguide.app", "app.kiwiguide.app", "kiwiguide.app.", "www.kiwiguide.app.",
    "KIWIGUIDE.APP", "Kiwiguide.app", "WWW.KIWIGUIDE.APP", " kiwiguide.app", "kiwiguide.app ", "kiwiguide.app/", "https://kiwiguide.app", "kiwiguide",
    // a host with a port isn't one of the two (location.hostname never has one)
    "kiwiguide.app:443", "www.kiwiguide.app:443", "localhost:8787",
    "", undefined, null, ["kiwiguide.app"], { toString: () => "kiwiguide.app" }];
  for (const h of others) assert.deepEqual(P.payTarget(h), TEST, JSON.stringify(h) || String(h));
});

// pay.js as the page runs it: a script, with the page's location
function payOn(location) {
  const module = {};
  new Function("location", "module", read("plan/pay.js"))(location, module);
  return module.exports;
}

test("pay.js reads the host name once, when it loads: the live site keeps the placeholder and production, a preview calls staging with the test key", async () => {
  for (const [host, want] of [["kiwiguide.app", LIVE], ["www.kiwiguide.app", LIVE], ["paid-kiwiguide.blacksands.workers.dev", TEST], ["localhost", TEST], ["xkiwiguide.app", TEST]]) {
    let reads = 0;
    const M = payOn({ get hostname() { reads++; return host; } });
    assert.deepEqual({ commerce: M.COMMERCE, key: M.STRIPE_KEY }, want, host);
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
