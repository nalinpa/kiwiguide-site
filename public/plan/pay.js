// Paying for a trip: the calls to the payment service (commerce.blacksands.app, or its staging copy on test hosts) and
// the app's rules for what a trip needs.
// Small functions that take fetchFn and the visitor's id token, so they test without a browser (test/pay.test.js); the
// flow that ties them together is account.js (unlockPrepare, unlockCheckout, unlockFinish), the screens are quiz.js.
// Prices are never written here: the page shows what /offers says will be charged.

// The live site's Stripe key: a publishable key (pk_live_...), never a secret one. Set 2026-12-14, ahead of switch-on day
// (README, "Taking payments"): payments come on at kiwiguide.app once this code is deployed there. Were it anything but a
// live key, payments would stay off on the live site.
var LIVE_KEY = "pk_live_51UFQzuKL24Ka53qRz2QVhxW5ihv32dOYWxWsYL8jeJVZ0A8SQLptFFWPh4DhkTpZnaQcKHvJkhFBmPQmJThLmRmo00AUHSHqyB";

// A test host: *.workers.dev, localhost or 127.0.0.1 (the one place that says so: payTarget and payCountry both ask here).
function payTestHost(host) {
  return host === "localhost" || host === "127.0.0.1" || (typeof host === "string" && /^[a-z0-9.-]+\.workers\.dev$/.test(host));
}
// The payment service, the Stripe key and whether payments are on (on: quiz.js reads it as PAY_ON, never the key) for a host
// name (location.hostname: never a port). Matched exactly: other letter case, a trailing dot, a port or a look-alike is none
// of them.
// - kiwiguide.app and www.kiwiguide.app: production and the live key; on once that key is a live one.
// - a test host (*.workers.dev, localhost, 127.0.0.1): staging and Stripe's test key, on.
// - any other host: production and the live key, off, as the live site before switch-on.
function payTarget(host) {
  var target = { commerce: "https://commerce.blacksands.app/v1/apps/southislandguide", key: LIVE_KEY, on: false };
  if (host === "kiwiguide.app" || host === "www.kiwiguide.app") target.on = /^pk_live_/.test(LIVE_KEY);
  else if (payTestHost(host))
    target = { commerce: "https://commerce-staging.blacksands.app/v1/apps/southislandguide", key: "pk_test_51UFQzuKL24Ka53qRKEZ0uiS1Aqt8pYfism0Fxv9E5BRAVMJAxgXFpVSsKYQKhrC6xYsrnFJVxlegz1EO6tLMv7dj00JwOUhA2W", on: true };
  return target;
}
// Playing a visitor from another country, on a test host only: what the calls that price (/offers, /checkout) add to their
// address, for a host name and the page's own query string (location.search). "?country=XX" when the page has ?country= with
// exactly two letters (upper case out), else nothing. The staging service prices by it; the live site never sends it.
function payCountry(host, search) {
  var c = payTestHost(host) && typeof search === "string" ? new URLSearchParams(search).get("country") : null;
  return c && /^[A-Za-z]{2}$/.test(c) ? "?country=" + c.toUpperCase() : "";
}
// chosen once, when the page loads (no page in node: a test host)
var PAY_HOST = typeof location === "undefined" ? "localhost" : location.hostname;
var PAY_TARGET = payTarget(PAY_HOST);
var COMMERCE = PAY_TARGET.commerce;
var STRIPE_KEY = PAY_TARGET.key;
var PAY_ON = PAY_TARGET.on;
// ponytail: read once and kept nowhere. If a sign-in redirect drops it from the address, the real country's price shows
// (a tester adds it again); keep it in sessionStorage if that gets in the way.
var PAY_COUNTRY = payCountry(PAY_HOST, typeof location === "undefined" ? "" : location.search);

function payCount(n) { return typeof n === "number" && n >= 0 && n % 1 === 0; }
function payBad() { return { status: 0, error: "bad_answer" }; }

// What a trip needs, by the app's rules, in order. ent is { premium, paidTrips } from getEntitlements; anything else is
// "unknown", never free: a trip is only saved when this says free, owned or credit, or once its payment has shown.
function tripOffer(trip, ent) {
  if (trip.kind === "suggested" && trip.free === true) return { kind: "free" };
  if (!ent || typeof ent.premium !== "boolean" || !payCount(ent.paidTrips)) return { kind: "unknown" };
  if (trip.kind === "suggested") return ent.premium ? { kind: "owned" } : { kind: "buy", offer: "premium" };
  if (ent.paidTrips > 0) return { kind: "credit" };
  // the server picks the product (the trip alone, or the bundle with premium) from what the account has
  return { kind: "buy", offer: "trip", bundle: !ent.premium };
}

// One call. Every answer is { ok: true, data } or { ok: false, error }; anything else (a page, a half answer, no signal)
// rejects, so the page can never take "unknown" for "fine".
function payCall(fetchFn, idToken, method, path, payload) {
  var opts = { method: method, headers: { Authorization: "Bearer " + idToken } };
  if (payload) { opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(payload); }
  return fetchFn(COMMERCE + path, opts).then(function (r) {
    return r.json().then(function (b) { return b; }, function () { return null; }).then(function (b) {
      if (!r.ok || !b || b.ok !== true || !b.data || typeof b.data !== "object") throw { status: r.ok ? 0 : r.status, error: b && typeof b.error === "string" ? b.error : "bad_answer" };
      return b.data;
    });
  }, function () { throw { status: 0, error: "" }; });
}

function goodOffer(o) {
  return o === null || (!!o && typeof o === "object" && typeof o.productId === "string" && typeof o.priceCents === "number" && o.priceCents > 0 && o.priceCents % 1 === 0 && typeof o.currency === "string" && /^[A-Za-z]{3}$/.test(o.currency));
}
// { premium, trip, paidTrips }: each offer is { productId, priceCents, currency } or null. priceCents is what will be charged.
function getOffers(fetchFn, idToken) {
  return payCall(fetchFn, idToken, "GET", "/offers" + PAY_COUNTRY).then(function (d) {
    if (!goodOffer(d.premium) || !goodOffer(d.trip) || !payCount(d.paidTrips)) throw payBad();
    return d;
  });
}
// { premium, paidTrips }: premium is any entry. fresh=1: the service reads the record, not its copy, which can lag a grant.
function getEntitlements(fetchFn, idToken) {
  return payCall(fetchFn, idToken, "GET", "/entitlements?fresh=1").then(function (d) {
    if (!Array.isArray(d.entitlements) || !payCount(d.paidTrips)) throw payBad();
    return { premium: d.entitlements.length > 0, paidTrips: d.paidTrips };
  });
}
// Only the offer's name goes, and the currency and the amount its price was shown in (the amount as shownCents): the server picks
// the product and the price, and refuses (409 price_changed) when it would now charge another amount, or in another currency.
// Called with neither, only the name goes and the server's own pick is charged.
// ponytail: no branch for that: JSON.stringify leaves out a key whose value is undefined.
function createCheckout(fetchFn, idToken, offer, currency, priceCents) {
  return payCall(fetchFn, idToken, "POST", "/checkout" + PAY_COUNTRY, { offer: offer, currency: currency, shownCents: priceCents }).then(function (d) {
    if (typeof d.clientSecret !== "string" || !d.clientSecret || typeof d.sessionId !== "string" || !d.sessionId) throw payBad();
    return { clientSecret: d.clientSecret, sessionId: d.sessionId };
  });
}

// After the form says the payment completed, the grant lands by webhook: look until it shows. true when it does, false
// after the tries; a look that fails counts as a try. before: { paidTrips, premium } as read before the checkout. want
// "premium" (a hand-checked trip) waits for premium, "trip" (the default) for the paid-trip count to rise.
function waitForGrant(fetchFn, idToken, before, opts) {
  var tries = opts && opts.tries !== undefined ? opts.tries : 30, ms = opts && opts.ms !== undefined ? opts.ms : 2000, want = (opts && opts.want) || "trip";
  function look(n) {
    return getEntitlements(fetchFn, idToken).then(function (now) {
      return want === "premium" ? now.premium && !before.premium : now.paidTrips > before.paidTrips;
    }, function () { return false; }).then(function (got) {
      if (got) return true;
      if (n + 1 >= tries) return false;
      return new Promise(function (go) { setTimeout(go, ms); }).then(function () { return look(n + 1); });
    });
  }
  return tries > 0 ? look(0) : Promise.resolve(false);
}

// The spend id is made when Unlock is clicked: the same id twice spends once.
function spendTrip(fetchFn, idToken, spendId) {
  return payCall(fetchFn, idToken, "POST", "/trips/spend", { spendId: spendId }).then(function (d) {
    if (d.spent !== true) throw payBad();
    return d;
  });
}

// The label for an amount in the offer's own currency.
function priceLabel(cents, currency) {
  return new Intl.NumberFormat("en-NZ", { style: "currency", currency: currency }).format(cents / 100);
}

if (typeof module !== "undefined") module.exports = { payTarget: payTarget, payCountry: payCountry, COMMERCE: COMMERCE, STRIPE_KEY: STRIPE_KEY, PAY_ON: PAY_ON, tripOffer: tripOffer, getOffers: getOffers, getEntitlements: getEntitlements, createCheckout: createCheckout, waitForGrant: waitForGrant, spendTrip: spendTrip, priceLabel: priceLabel };
