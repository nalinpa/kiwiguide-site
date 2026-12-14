import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const A = createRequire(import.meta.url)("../public/plan/account.js");
const { tripBody, authErrorMessage, saveErrorMessage, saveFlow, signUp, replaceTrip, tripDates, guard, GOOGLE_WEB_CLIENT_ID, googleAuthUrl, readGoogleReturn, signInWithGoogle, completeGoogle, newToken, createAccount } = A;
const { trips } = JSON.parse(readFileSync(new URL("../public/plan/trips.json", import.meta.url), "utf8"));
const ten = trips.find((t) => t.days.length === 10);
let n = 0;
const uuid = () => "u" + ++n;

test("tripBody: 10-day trip from 2027-01-01 ends 2027-01-10, days day_1..day_10 with consecutive dates", () => {
  const b = tripBody(ten, "2027-01-01", uuid);
  assert.equal(b.startDate, "2027-01-01");
  assert.equal(b.endDate, "2027-01-10");
  assert.deepEqual(b.days.map((d) => d.id), Array.from({ length: 10 }, (_, i) => "day_" + (i + 1)));
  assert.equal(b.days[9].date, "2027-01-10");
  assert.equal(tripBody(ten, "2027-02-25", uuid).days[4].date, "2027-03-01");
});

test("tripBody: items carry exactly the app's fields and an item_ id", () => {
  const b = tripBody(ten, "2027-01-01", uuid);
  const item = b.days[0].items[0];
  assert.deepEqual(Object.keys(item).sort(), ["durationLabel", "durationSlots", "id", "siteId", "siteName", "slotIndex", "timeLabel"]);
  assert.match(item.id, /^item_u\d+$/);
  assert.equal(b.days.reduce((s, d) => s + d.items.length, 0), ten.days.reduce((s, d) => s + d.items.length, 0));
});

test("tripBody: title is the trip's label", () => {
  assert.equal(tripBody(ten, "2027-01-01", uuid).title, ten.label);
});

// The app draws day 1's drive out of the start town from it (api: itineraries' startArea, 2026-11-27).
test("tripBody: startArea is the town the trip starts from, and left out when the trip has none", () => {
  assert.equal(tripBody(ten, "2027-01-01", uuid).startArea, ten.start);
  assert.equal("startArea" in tripBody({ ...ten, start: undefined }, "2027-01-01", uuid), false);
});

test("authErrorMessage", () => {
  assert.match(authErrorMessage("EMAIL_EXISTS"), /sign in/i);
  assert.match(authErrorMessage("WEAK_PASSWORD : Password should be at least 6 characters"), /6 characters/);
  assert.match(authErrorMessage("INVALID_LOGIN_CREDENTIALS"), /email or password is wrong/);
  assert.match(authErrorMessage("TOO_MANY_ATTEMPTS_TRY_LATER : blah"), /wait/i);
  assert.equal(authErrorMessage("<img onerror=x>"), "Something went wrong. Check your connection and try again.");
});

test("saveErrorMessage", () => {
  assert.match(saveErrorMessage(409, "date_overlap"), /overlap/);
  assert.match(saveErrorMessage(409, "date_overlap"), /another month/);
  assert.match(saveErrorMessage(0), /signal|connection/i);
  assert.match(saveErrorMessage(0), /account is kept|still here|kept/i);
});

const res = (status, body) => ({ ok: status < 400, status, json: async () => body });
function fake(script) {
  const calls = [];
  const f = async (url, opts) => { calls.push({ url, opts }); return script(url, opts, calls.length); };
  f.calls = calls;
  return f;
}
const body = tripBody(ten, "2027-01-01", uuid);

test("signUp sends returnSecureToken and returns the token; errors carry the code", async () => {
  const f = fake((u) => (u.includes("signUp") ? res(200, { idToken: "T", email: "a@b.co", localId: "u0" }) : res(400, {})));
  assert.deepEqual(await signUp(f, "a@b.co", "pw1234"), { idToken: "T", email: "a@b.co", uid: "u0", isNew: true });
  assert.equal(JSON.parse(f.calls[0].opts.body).returnSecureToken, true);
  const bad = fake(() => res(400, { error: { message: "EMAIL_EXISTS" } }));
  await assert.rejects(signUp(bad, "a@b.co", "x"), (e) => e.code === "EMAIL_EXISTS");
});

test("saveFlow: after a failed POST, calling it again reaches the api with the same Bearer token and no identitytoolkit call", async () => {
  let posts = 0;
  const f = fake((u, o) => {
    if (o.method === "POST") { posts++; if (posts === 1) throw new TypeError("network"); return res(200, { ok: true, data: { itinerary: {} } }); }
    return res(200, { ok: true, data: { itineraries: [] } });
  });
  await assert.rejects(saveFlow(f, "TOK", body), (e) => e.status === 0);
  assert.equal((await saveFlow(f, "TOK", body)).result, "saved");
  assert.ok(f.calls.every((c) => c.opts.headers.Authorization === "Bearer TOK"));
  assert.ok(f.calls.every((c) => !c.url.includes("identitytoolkit")));
});

const OLD = [{ id: "trip1", title: "Old", startDate: "2027-03-01", endDate: "2027-03-10" }, { id: "trip2" }];
const withTrip = (onPut) => fake((u, o) => (o.method === "GET" ? res(200, { ok: true, data: { itineraries: OLD } }) : onPut(u, o)));

test("an account with a trip: confirm, then PUT to that trip's id, never POST", async () => {
  const f = withTrip(() => res(200, { ok: true }));
  const r = await saveFlow(f, "TOK", body);
  assert.equal(r.result, "has-trip");
  assert.equal(r.existing.id, "trip1");
  assert.ok(f.calls.every((c) => c.opts.method === "GET"));
  await replaceTrip(f, "TOK", r.existing.id, body);
  const put = f.calls[f.calls.length - 1];
  assert.equal(put.opts.method, "PUT");
  assert.ok(put.url.endsWith("/itineraries/trip1"));
  assert.deepEqual(JSON.parse(put.opts.body), body);
  assert.equal(put.opts.headers.Authorization, "Bearer TOK");
  assert.ok(f.calls.every((c) => c.opts.method !== "POST" && c.opts.method !== "DELETE"));
});

test("saveFlow with an existing trip only reads; nothing is written until replaceTrip is called", async () => {
  const f = withTrip(() => assert.fail("no write"));
  await saveFlow(f, "TOK", body); // the page then just shows the unchanged screen
  assert.deepEqual(f.calls.map((c) => c.opts.method), ["GET"]);
});

test("a 409 on replace carries the overlap error", async () => {
  const f = withTrip(() => res(409, { ok: false, error: "date_overlap" }));
  await assert.rejects(replaceTrip(f, "T", "trip1", body), (e) => e.status === 409 && saveErrorMessage(e.status, e.error).includes("overlap"));
});

test("saveFlow replaces the most recently updated trip, whatever the list order", async () => {
  const list = [{ id: "old", updatedAt: "2027-01-01T00:00:00Z" }, { id: "new", updatedAt: "2027-02-01T00:00:00Z" }, { id: "mid", updatedAt: "2027-01-15T00:00:00Z" }];
  const f = fake(() => res(200, { ok: true, data: { itineraries: list } }));
  assert.equal((await saveFlow(f, "T", body)).existing.id, "new");
});

test("saveErrorMessage(401) asks them to sign in again", () => {
  assert.equal(saveErrorMessage(401), "Please sign in again to save your trip.");
});

test("guard: a second call while one is pending is ignored; it works again after", async () => {
  const g = guard();
  let release, runs = 0;
  const first = g.run(() => { runs++; return new Promise((r) => (release = r)); });
  assert.equal(g.busy(), true);
  assert.equal(g.run(() => { runs++; return Promise.resolve(); }), null);
  release("a");
  assert.equal(await first, "a");
  assert.equal(g.busy(), false);
  await g.run(() => { runs++; return Promise.reject(new Error("x")); }).catch(() => {});
  assert.equal(g.busy(), false);
  await g.run(() => { runs++; throw new Error("sync"); }).catch(() => {});
  assert.equal(g.busy(), false);
  assert.equal(runs, 3);
});

test("tripDates", () => {
  assert.equal(tripDates("2027-03-01", "2027-03-10"), "1–10 Mar 2027");
  assert.equal(tripDates("2027-02-28", "2027-03-03"), "28 Feb – 3 Mar 2027");
  assert.equal(tripDates("2026-12-30", "2027-01-02"), "30 Dec 2026 – 2 Jan 2027");
  assert.equal(tripDates("x", "y"), "");
});

test("saveTrip 409 throws status and error", async () => {
  const f = fake((u, o) => (o.method === "POST" ? res(409, { ok: false, error: "date_overlap" }) : res(200, { data: { itineraries: [] } })));
  await assert.rejects(saveFlow(f, "T", body), (e) => e.status === 409 && e.error === "date_overlap");
});

// ---- Continue with Google ----
const jwt = (nonce) => "h." + Buffer.from(JSON.stringify({ nonce })).toString("base64url") + ".s";
const SAVED_G = { state: "S1", nonce: "N1" };

test("googleAuthUrl has the client id, the redirect, response_type id_token, the nonce and the state", () => {
  const u = new URL(googleAuthUrl("https://kiwiguide.app", "S1", "N1"));
  assert.equal(u.origin + u.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(u.searchParams.get("client_id"), GOOGLE_WEB_CLIENT_ID);
  assert.match(GOOGLE_WEB_CLIENT_ID, /^317359472880-e6b6.*\.apps\.googleusercontent\.com$/);
  assert.equal(u.searchParams.get("redirect_uri"), "https://kiwiguide.app/plan/");
  assert.equal(u.searchParams.get("response_type"), "id_token");
  assert.equal(u.searchParams.get("scope"), "openid email profile");
  assert.equal(u.searchParams.get("nonce"), "N1");
  assert.equal(u.searchParams.get("state"), "S1");
  assert.equal(u.searchParams.get("prompt"), "select_account");
});

test("readGoogleReturn reads id_token and state from the fragment; null without them", () => {
  assert.deepEqual(readGoogleReturn("#id_token=abc.d.e&state=S1&authuser=0"), { idToken: "abc.d.e", state: "S1" });
  assert.deepEqual(readGoogleReturn("#error=access_denied&state=S1"), { error: "access_denied", state: "S1" });
  assert.equal(readGoogleReturn("#7"), null);
  assert.equal(readGoogleReturn(""), null);
  assert.equal(readGoogleReturn("#id_token=abc"), null);
  assert.equal(readGoogleReturn("#state=S1"), null);
});

test("newToken is base64url of at least 16 random bytes, different each time", () => {
  const a = newToken(), b = newToken();
  assert.match(a, /^[A-Za-z0-9_-]{22,}$/);
  assert.notEqual(a, b);
});

test("a returned state that doesn't match the saved one is refused, with no network call", async () => {
  const f = fake(() => res(200, {}));
  for (const [ret, saved] of [[{ idToken: jwt("N1"), state: "OTHER" }, SAVED_G], [{ idToken: jwt("N1"), state: "S1" }, null], [{ idToken: jwt("N1"), state: "S1" }, { state: "", nonce: "N1" }], [{ idToken: jwt("WRONG"), state: "S1" }, SAVED_G]]) {
    await assert.rejects(completeGoogle(f, ret, saved, "https://kiwiguide.app/plan/"), (e) => typeof e.code === "string");
  }
  assert.equal(f.calls.length, 0);
});

test("a Google error (cancelled) with the right state ends with the cancel code, no network call", async () => {
  const f = fake(() => res(200, {}));
  await assert.rejects(completeGoogle(f, { error: "access_denied", state: "S1" }, SAVED_G, "x"), { code: "GOOGLE_CANCELLED" });
  await assert.rejects(completeGoogle(f, { error: "server_error", state: "S1" }, SAVED_G, "x"), { code: "" });
  assert.equal(f.calls.length, 0);
});

test("signInWithGoogle posts postBody with id_token and providerId google.com, and returns the idToken", async () => {
  const f = fake(() => res(200, { idToken: "FT", email: "g@x.co", localId: "u1", isNewUser: true }));
  assert.deepEqual(await signInWithGoogle(f, "G.T.K", "https://kiwiguide.app/plan/"), { idToken: "FT", email: "g@x.co", uid: "u1", isNew: true });
  assert.match(f.calls[0].url, /accounts:signInWithIdp\?key=/);
  assert.deepEqual(JSON.parse(f.calls[0].opts.body), { postBody: "id_token=G.T.K&providerId=google.com", requestUri: "https://kiwiguide.app/plan/", returnSecureToken: true, returnIdpCredential: true });
});

test("signInWithGoogle: needConfirmation (the email has a password account) and api errors carry codes", async () => {
  await assert.rejects(signInWithGoogle(fake(() => res(200, { needConfirmation: true, email: "a@b.co" })), "t", "u"), { code: "NEED_CONFIRMATION" });
  await assert.rejects(signInWithGoogle(fake(() => res(400, { error: { message: "FEDERATED_USER_ID_ALREADY_LINKED" } })), "t", "u"), { code: "FEDERATED_USER_ID_ALREADY_LINKED" });
  await assert.rejects(signInWithGoogle(async () => { throw new Error("offline"); }, "t", "u"), { code: "" });
});

test("authErrorMessage: an email that already has a password account says to sign in with the password", () => {
  for (const c of ["NEED_CONFIRMATION", "FEDERATED_USER_ID_ALREADY_LINKED"]) assert.match(authErrorMessage(c), /password/i);
  assert.match(authErrorMessage("NEED_CONFIRMATION"), /sign in with your password/i);
  assert.equal(authErrorMessage("GOOGLE_CANCELLED"), "");
});

test("after Google sign-in the save flow runs as for email: list, then POST", async () => {
  const f = fake((u, o) => {
    if (u.includes("signInWithIdp")) return res(200, { idToken: "FT", email: "g@x.co" });
    if (o.method === "GET") return res(200, { ok: true, data: { itineraries: [] } });
    return res(200, { ok: true });
  });
  const s = await completeGoogle(f, { idToken: jwt("N1"), state: "S1" }, SAVED_G, "https://kiwiguide.app/plan/");
  assert.equal((await saveFlow(f, s.idToken, body)).result, "saved");
  assert.deepEqual(f.calls.map((c) => (c.opts.method || "") + " " + (c.url.includes("identity") ? "idp" : "api")), ["POST idp", "GET api", "POST api"]);
  assert.equal(f.calls[1].opts.headers.Authorization, "Bearer FT");
});

// One password field and a show/hide button, no Confirm password (owner, 2026-12-03): what was typed goes to signUp as it is,
// and the mismatch error has no field to come from
test("create account: one password, no confirm: it signs up once with the email and password as typed", async () => {
  const f = fake(() => res(200, { idToken: "T", email: "a@b.co" }));
  assert.equal((await createAccount(f, "a@b.co", "pw1234")).idToken, "T");
  assert.equal(f.calls.length, 1);
  assert.match(f.calls[0].url, /accounts:signUp\?/);
  assert.deepEqual(JSON.parse(f.calls[0].opts.body), { email: "a@b.co", password: "pw1234", returnSecureToken: true });
  assert.equal(authErrorMessage("PASSWORDS_DIFFER"), authErrorMessage("SOMETHING_ELSE"), "no message of its own");
});

test("signInWithGoogle: Identity Toolkit's 200 with errorMessage and no idToken (returnIdpCredential) means a password account; the email is kept", async () => {
  for (const b of [{ needConfirmation: true, email: "a@b.co" }, { errorMessage: "EMAIL_EXISTS", email: "a@b.co" }, { errorMessage: "FEDERATED_USER_ID_ALREADY_LINKED", email: "a@b.co" }]) {
    await assert.rejects(signInWithGoogle(fake(() => res(200, b)), "t", "u"), { code: "NEED_CONFIRMATION", email: "a@b.co" });
  }
  await assert.rejects(signInWithGoogle(fake(() => res(200, { errorMessage: "SOMETHING_ELSE" })), "t", "u"), { code: "" });
});

// ---- Continue with Apple (owner, 2026-11-26) ----
const SAVED_A = { state: "S1", nonce: "N1", provider: "apple" };

test("appleAuthUrl: the website's Services ID, the worker's return, form_post with the email, the hashed nonce and the state", () => {
  const u = new URL(A.appleAuthUrl("https://kiwiguide.app", "S1", "H1"));
  assert.equal(u.origin + u.pathname, "https://appleid.apple.com/auth/authorize");
  assert.equal(A.APPLE_SERVICES_ID, "app.blacksands.southislandguide.web");
  assert.deepEqual(Object.fromEntries(u.searchParams), { client_id: A.APPLE_SERVICES_ID, redirect_uri: "https://kiwiguide.app/plan/apple", response_type: "code id_token", scope: "email", response_mode: "form_post", nonce: "H1", state: "S1" });
});

test("sha256Hex is the hex SHA-256 Apple's token carries", async () => {
  assert.equal(await A.sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("Apple's return: the token's nonce must be the saved nonce's hash; Firebase gets apple.com and the nonce itself", async () => {
  const f = fake(() => res(200, { idToken: "FT", email: "a@privaterelay.appleid.com", localId: "u1", isNewUser: true }));
  // the raw nonce in the token (Google's check) is refused for Apple, with no network call
  await assert.rejects(completeGoogle(f, { idToken: jwt("N1"), state: "S1" }, SAVED_A, "u"), { code: "" });
  assert.equal(f.calls.length, 0);
  const s = await completeGoogle(f, { idToken: jwt(await A.sha256Hex("N1")), state: "S1" }, SAVED_A, "https://kiwiguide.app/plan/");
  assert.deepEqual(s, { idToken: "FT", email: "a@privaterelay.appleid.com", uid: "u1", isNew: true });
  const tok = jwt(await A.sha256Hex("N1"));
  assert.deepEqual(JSON.parse(f.calls[0].opts.body), { postBody: "id_token=" + tok + "&providerId=apple.com&nonce=N1", requestUri: "https://kiwiguide.app/plan/", returnSecureToken: true, returnIdpCredential: true });
  // cancelled at Apple (the worker passes it on as access_denied): the cancel code, no message
  await assert.rejects(completeGoogle(f, { error: "access_denied", state: "S1" }, SAVED_A, "u"), { code: "GOOGLE_CANCELLED" });
});

test("signUp gives uid and isNew; sign-in isNew false; signInWithIdp passes isNewUser", async () => {
  const ok = fake(() => res(200, { idToken: "t", email: "a@b.nz", localId: "u1" }));
  assert.deepEqual(await A.signUp(ok, "a@b.nz", "pw1234"), { idToken: "t", email: "a@b.nz", uid: "u1", isNew: true });
  assert.deepEqual(await A.signIn(ok, "a@b.nz", "pw1234"), { idToken: "t", email: "a@b.nz", uid: "u1", isNew: false });
  const idp = fake(() => res(200, { idToken: "t", email: "a@b.nz", localId: "u1", isNewUser: true }));
  assert.deepEqual(await A.signInWithGoogle(idp, "g", "u"), { idToken: "t", email: "a@b.nz", uid: "u1", isNew: true });
});

test("saveEmailOptIn writes the app's record", async () => {
  for (const value of [true, false]) {
    const f = fake(() => res(200, {}));
    await A.saveEmailOptIn(f, "t", "u1", value);
    const c = f.calls[0];
    assert.equal(c.url, "https://firestore.googleapis.com/v1/projects/southislandguide/databases/(default)/documents:commit");
    assert.equal(c.opts.method, "POST");
    assert.equal(c.opts.headers.Authorization, "Bearer t");
    assert.deepEqual(JSON.parse(c.opts.body), { writes: [{ update: { name: "projects/southislandguide/databases/(default)/documents/users/u1",
      fields: { emailOptIn: { mapValue: { fields: { value: { booleanValue: value } } } } } },
      updateMask: { fieldPaths: ["emailOptIn.value"] },
      updateTransforms: [{ fieldPath: "emailOptIn.at", setToServerValue: "REQUEST_TIME" }] }] });
  }
});

test("saveEmailOptIn rejects on 403 and on a network error", async () => {
  await assert.rejects(A.saveEmailOptIn(fake(() => res(403, {})), "t", "u1", true));
  await assert.rejects(A.saveEmailOptIn(fake(() => { throw new TypeError("network"); }), "t", "u1", true));
});

test("the plan page CSP allows Firestore", () => {
  const h = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
  const conn = (path) => {
    const block = h.split(/\r?\n(?=\S)/).find((b) => b.startsWith(path + "\n") || b.startsWith(path + "\r"));
    return /connect-src[^;\r\n]*/.exec(block)[0];
  };
  assert.match(conn("/plan/*"), /https:\/\/firestore\.googleapis\.com/);
  assert.doesNotMatch(conn("/reset/*"), /firestore/);
  assert.doesNotMatch(h.split(/\r?\n(?=\S)/).find((b) => b.includes("/*\n") || /^\/\*\r?\n/.test(b)).match(/connect-src[^\r\n]*/)[0], /firestore/);
});

// ---- Paying for a trip (Task 11): the order, one unlock at a time, nothing paid-for saved free ----
const P = createRequire(import.meta.url)("../public/plan/pay.js");
const { newUnlock, unlockPrepare, unlockCheckout, unlockFinish } = A;
const builtTrip = { kind: "built", key: "built-x", label: "Built", start: "christchurch", days: ten.days };
const handTrip = { kind: "suggested", key: "two-days-x", label: "Hand", start: "christchurch", days: ten.days };
const offerOf = (priceCents, currency = "nzd") => ({ productId: "p", priceCents, currency });
const goodBody = tripBody(ten, "2027-01-01", uuid);
const NOWAIT = { ms: 0 };

// The api, the payment service and the trip api as one stand-in. w.calls holds "METHOD what" in the order sent.
function world(o = {}) {
  const w = { trips: [], premium: false, paidTrips: 0, calls: [], spends: [], posts: 0, ...o };
  const f = async (url, opts) => {
    const m = opts.method || "GET", path = url.replace(P.COMMERCE, "COMMERCE").replace("https://api.blacksands.app/v1/southislandguide/itineraries", "TRIPS");
    w.calls.push(m + " " + path);
    if (w.down && path.startsWith("COMMERCE")) throw new TypeError("network");
    if (w.answer && w.answer[m + " " + path]) return w.answer[m + " " + path]();
    if (path === "TRIPS") {
      if (m === "GET") return res(200, { data: { itineraries: w.trips } });
      if (w.saveFails) return res(500, {});
      w.posts++; return res(200, { data: { id: "new" } });
    }
    if (path.startsWith("TRIPS/")) return w.saveFails ? res(500, {}) : res(200, {});
    if (path === "COMMERCE/entitlements?fresh=1") return res(200, { ok: true, data: { entitlements: w.premium ? [{ productId: "p", purchaseId: "x", grantedAt: 1 }] : [], paidTrips: w.paidTrips } });
    if (path === "COMMERCE/offers") return res(200, { ok: true, data: { premium: w.premium ? null : offerOf(2500), trip: w.paidTrips ? null : offerOf(w.premium ? 1500 : 2000), paidTrips: w.paidTrips } });
    if (path === "COMMERCE/checkout") return w.checkoutStatus ? res(w.checkoutStatus, { ok: false, error: w.checkoutError }) : res(200, { ok: true, data: { clientSecret: "cs", sessionId: "sess_1" } });
    if (path === "COMMERCE/trips/spend") {
      if (w.spendFails) return res(500, { ok: false, error: "x" });
      w.spends.push(JSON.parse(opts.body).spendId); return res(200, { ok: true, data: { spent: true, paidTrips: 0 } });
    }
    throw new Error("unexpected " + m + " " + path);
  };
  f.world = w;
  return f;
}
const what = (f) => f.world.calls;
const paid = (f) => { f.world.paidTrips += 1; }; // the webhook lands
const sees = (f, re) => f.world.calls.some((c) => re.test(c));
const prepared = async (f, trip) => { const u = newUnlock(trip, () => "spend-1"); const r = await unlockPrepare(f, "T", P, u); return { u, r }; };

test("newUnlock: the spend id is made once, with the unlock", () => {
  let k = 0;
  const u = newUnlock(builtTrip, () => "id-" + ++k);
  assert.equal(u.spendId, "id-1");
  assert.equal(k, 1);
});

test("with a trip on the account: Replace or Keep shows before the checkout; Keep opens no checkout", async () => {
  const f = world({ trips: [{ id: "old", title: "Old", updatedAt: 5 }] });
  const { u, r } = await prepared(f, builtTrip);
  assert.deepEqual([r.result, r.existing.id], ["has-trip", "old"]);
  // nothing about money is asked or sent while the question is open
  assert.deepEqual(what(f), ["GET TRIPS"]);
  // and the checkout refuses until Replace was chosen: Keep never gets here
  await assert.rejects(unlockCheckout(f, "T", P, u), (e) => e.error === "replace_first");
  assert.ok(!sees(f, /checkout/), "Keep (no Replace) never opens a checkout");
  // Replace: now the offer is read, then the checkout may open
  u.replace = true;
  assert.equal((await unlockPrepare(f, "T", P, u)).result, "pay");
  assert.equal((await unlockCheckout(f, "T", P, u)).sessionId, "sess_1");
  assert.equal(what(f).filter((c) => c === "GET TRIPS").length, 1, "the list is read once");
});

test("prepare: no trip on the account goes to the offer, its price read from the payment service", async () => {
  const { r } = await prepared(world({}), builtTrip);
  assert.equal(r.result, "pay");
  assert.deepEqual([r.offer.offer, r.offer.bundle, r.offer.priceCents, r.offer.currency], ["trip", true, 2000, "nzd"]);
  assert.deepEqual(r.before, { paidTrips: 0, premium: false });
  const p2 = await prepared(world({ premium: true }), builtTrip);
  assert.deepEqual([p2.r.offer.bundle, p2.r.offer.priceCents], [false, 1500], "premium owner: the trip alone, at its own price");
  const p3 = await prepared(world({}), handTrip);
  assert.deepEqual([p3.r.offer.offer, p3.r.offer.priceCents], ["premium", 2500]);
});

// Currencies (Task 5, and the final review's F2): the service refuses a checkout in a currency, or at an amount, other than the
// one it would charge now
test("the checkout is asked for in the currency and at the amount the offer's price was read in", async () => {
  const f = world({ answer: { "GET COMMERCE/offers": () => res(200, { ok: true, data: { premium: offerOf(2499, "AUD"), trip: offerOf(999, "EUR"), paidTrips: 0 } }) } });
  for (const [trip, want] of [[builtTrip, ["trip", "EUR", 999]], [handTrip, ["premium", "AUD", 2499]]]) {
    const { u } = await prepared(f, trip), asked = [];
    await unlockCheckout(f, "T", { ...P, createCheckout: (fetchFn, idToken, ...rest) => { asked.push(rest); return P.createCheckout(fetchFn, idToken, ...rest); } }, u);
    assert.deepEqual(asked, [want]);
  }
});

test("after payment: save (POST, or PUT over the replaced trip), then spend with the unlock's own id, in that order", async () => {
  for (const replace of [false, true]) {
    const f = world(replace ? { trips: [{ id: "old", updatedAt: 1 }] } : {});
    const { u, r } = await prepared(f, builtTrip);
    if (replace) { u.replace = true; assert.equal((await unlockPrepare(f, "T", P, u)).result, "pay"); } else assert.equal(r.result, "pay");
    await unlockCheckout(f, "T", P, u);
    paid(f);
    f.world.calls.length = 0;
    assert.deepEqual(await unlockFinish(f, "T", P, u, goodBody, NOWAIT), { saved: true, spent: true });
    assert.deepEqual(what(f), ["GET COMMERCE/entitlements?fresh=1", replace ? "PUT TRIPS/old" : "POST TRIPS", "POST COMMERCE/trips/spend"]);
    assert.deepEqual(f.world.spends, ["spend-1"], "the id made when Unlock was clicked");
  }
});

test("the order: no save before the grant shows, never on the form's word alone; the retry only re-checks", async () => {
  const f = world({});
  const { u } = await prepared(f, builtTrip);
  await unlockCheckout(f, "T", P, u);
  f.world.calls.length = 0;
  // the form said complete but the paid trip never shows (30 looks): nothing saved, nothing spent
  await assert.rejects(unlockFinish(f, "T", P, u, goodBody, NOWAIT), (e) => e.error === "grant_pending");
  assert.ok(!sees(f, /TRIPS|spend/), what(f).join(", "));
  assert.equal(what(f).filter((c) => c === "GET COMMERCE/entitlements?fresh=1").length, 30);
  // it shows on the retry: re-check, save, spend; never a second checkout
  paid(f);
  assert.deepEqual(await unlockFinish(f, "T", P, u, goodBody, NOWAIT), { saved: true, spent: true });
  assert.equal(what(f).filter((c) => c === "POST COMMERCE/checkout").length, 0);
});

test("a failed save after paying leaves the paid trip alone; the retry saves at no charge, then spends once", async () => {
  const f = world({});
  const { u } = await prepared(f, builtTrip);
  await unlockCheckout(f, "T", P, u);
  paid(f);
  f.world.saveFails = true;
  await assert.rejects(unlockFinish(f, "T", P, u, goodBody, NOWAIT), (e) => e.status === 500);
  assert.deepEqual(f.world.spends, [], "not spent: the trip isn't saved");
  assert.equal(f.world.paidTrips, 1, "the paid trip is still on the account");
  f.world.saveFails = false;
  f.world.calls.length = 0;
  assert.deepEqual(await unlockFinish(f, "T", P, u, goodBody, NOWAIT), { saved: true, spent: true });
  assert.ok(!sees(f, /checkout/), "a retry never opens another checkout");
  assert.deepEqual(f.world.spends, ["spend-1"]);
});

test("a failed spend after a good save keeps the saved trip and goes on", async () => {
  const f = world({ paidTrips: 1 });
  const { u } = await prepared(f, builtTrip);
  f.world.spendFails = true;
  assert.deepEqual(await unlockFinish(f, "T", P, u, goodBody, NOWAIT), { saved: true, spent: false });
  assert.equal(f.world.posts, 1);
});

test("with a paid trip left: no checkout; save then spend", async () => {
  const f = world({ paidTrips: 1 });
  const { u, r } = await prepared(f, builtTrip);
  assert.deepEqual([r.result, r.offer.kind], ["ready", "credit"]);
  await assert.rejects(unlockCheckout(f, "T", P, u), (e) => e.error === "nothing_to_buy");
  f.world.calls.length = 0;
  assert.deepEqual(await unlockFinish(f, "T", P, u, goodBody, NOWAIT), { saved: true, spent: true });
  assert.deepEqual(what(f), ["POST TRIPS", "POST COMMERCE/trips/spend"], "no grant wait for a trip already paid");
});

test("a hand-checked trip never spends a paid trip: premium owned saves with no spend; bought premium saves after its grant", async () => {
  const owned = world({ premium: true, paidTrips: 2 });
  const a = await prepared(owned, handTrip);
  assert.deepEqual([a.r.result, a.r.offer.kind], ["ready", "owned"]);
  assert.deepEqual(await unlockFinish(owned, "T", P, a.u, goodBody, NOWAIT), { saved: true, spent: null });
  assert.ok(!sees(owned, /spend/));
  const f = world({ paidTrips: 2 });
  const { u, r } = await prepared(f, handTrip);
  assert.deepEqual([r.result, r.offer.offer], ["pay", "premium"]);
  await unlockCheckout(f, "T", P, u);
  await assert.rejects(unlockFinish(f, "T", P, u, goodBody, NOWAIT), (e) => e.error === "grant_pending"); // a paid trip is no grant for premium
  f.world.premium = true;
  assert.deepEqual(await unlockFinish(f, "T", P, u, goodBody, NOWAIT), { saved: true, spent: null });
  assert.ok(!sees(f, /spend/));
  assert.equal(f.world.paidTrips, 2);
});

// W1: every way the answer can fail ends in no save
test("W1: the payment service down, or an answer it doesn't understand, saves nothing", async () => {
  const cases = {
    down: { down: true },
    notJson: { answer: { "GET COMMERCE/entitlements?fresh=1": () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("<html>"); } }) } },
    noData: { answer: { "GET COMMERCE/entitlements?fresh=1": () => res(200, { ok: true }) } },
    badCount: { answer: { "GET COMMERCE/entitlements?fresh=1": () => res(200, { ok: true, data: { entitlements: [], paidTrips: "1" } }) } },
    serverError: { answer: { "GET COMMERCE/entitlements?fresh=1": () => res(500, { ok: false, error: "x" }) } },
    noOffer: { answer: { "GET COMMERCE/offers": () => res(200, { ok: true, data: { premium: null, trip: null, paidTrips: 0 } }) } },
  };
  for (const trip of [builtTrip, handTrip]) for (const [name, o] of Object.entries(cases)) {
    const f = world(o);
    const u = newUnlock(trip, () => "s");
    await assert.rejects(unlockPrepare(f, "T", P, u), (e) => typeof e.status === "number", name);
    // and the save step refuses an unlock nothing cleared
    await assert.rejects(unlockFinish(f, "T", P, u, goodBody, NOWAIT), (e) => e.error === "not_cleared", name);
    assert.ok(!sees(f, /POST TRIPS|PUT TRIPS|spend|checkout/), name + ": " + what(f).join(", "));
  }
});

test("W1: a refused checkout clears nothing, so nothing is saved", async () => {
  for (const [status, error] of [[409, "owned"], [409, "has_paid_trip"], [404, "no_product"], [503, "checkout_unavailable"], [401, "unauthorized"]]) {
    const f = world({ checkoutStatus: status, checkoutError: error });
    const { u } = await prepared(f, builtTrip);
    await assert.rejects(unlockCheckout(f, "T", P, u), (e) => e.status === status && e.error === error);
    await assert.rejects(unlockFinish(f, "T", P, u, goodBody, NOWAIT), (e) => e.error === "grant_pending");
    assert.ok(!sees(f, /POST TRIPS|PUT TRIPS|spend/), error);
  }
  const f = world({});
  await assert.rejects(unlockFinish(f, "T", P, newUnlock(builtTrip, () => "s"), goodBody, NOWAIT), (e) => e.error === "not_cleared");
  assert.deepEqual(what(f), []);
});

// W3
test("W3: a second click, a second dialog or a slow answer starts one checkout, one save and one spend", async () => {
  const f = world({});
  const { u } = await prepared(f, builtTrip);
  const [a, b] = await Promise.all([unlockCheckout(f, "T", P, u), unlockCheckout(f, "T", P, u)]);
  assert.deepEqual(a, b);
  await unlockCheckout(f, "T", P, u);
  assert.equal(what(f).filter((c) => c === "POST COMMERCE/checkout").length, 1);
  paid(f);
  const [x, y] = await Promise.all([unlockFinish(f, "T", P, u, goodBody, NOWAIT), unlockFinish(f, "T", P, u, goodBody, NOWAIT)]);
  assert.deepEqual(x, y);
  await unlockFinish(f, "T", P, u, goodBody, NOWAIT);
  assert.equal(f.world.posts, 1, "one save");
  assert.deepEqual(f.world.spends, ["spend-1"], "one spend");
});

// W4
test("W4: paid, then the tab closed: signing in again, the same trip unlocks with no checkout and no price", async () => {
  const f = world({ paidTrips: 1 }); // the first visit paid; this is a fresh page and a fresh unlock
  const { u, r } = await prepared(f, builtTrip);
  assert.equal(r.result, "ready");
  assert.ok(!sees(f, /checkout|offers/));
  assert.deepEqual(await unlockFinish(f, "T", P, u, goodBody, NOWAIT), { saved: true, spent: true });
});

test("the plan page CSP allows Stripe's form and the payment service, and loosens nothing else", () => {
  const h = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
  const blocks = h.split(/\r?\n(?=\S)/);
  const csp = (path) => /Content-Security-Policy: ([^\r\n]*)/.exec(blocks.find((b) => b.startsWith(path + "\n") || b.startsWith(path + "\r")))[1];
  const dir = (c, name) => (c.split("; ").find((d) => d.startsWith(name + " ")) || "").split(" ").slice(1);
  const plan = csp("/plan/*");
  // docs.stripe.com/security/guide, "Stripe.js": script-src and frame-src js.stripe.com and *.js.stripe.com; frame-src hooks.stripe.com (redirect methods); connect-src api.stripe.com
  for (const s of ["https://js.stripe.com", "https://*.js.stripe.com"]) assert.ok(dir(plan, "script-src").includes(s) && dir(plan, "frame-src").includes(s), s);
  assert.ok(dir(plan, "frame-src").includes("https://hooks.stripe.com"));
  for (const s of ["https://api.stripe.com", "https://commerce.blacksands.app"]) assert.ok(dir(plan, "connect-src").includes(s), s);
  // what was there stays
  for (const s of ["'self'", "https://www.googletagmanager.com"]) assert.ok(dir(plan, "script-src").includes(s), s);
  for (const s of ["'self'", "https://identitytoolkit.googleapis.com", "https://firestore.googleapis.com", "https://api.blacksands.app", "https://*.google-analytics.com", "https://analytics.google.com", "https://*.analytics.google.com", "https://*.googletagmanager.com"]) assert.ok(dir(plan, "connect-src").includes(s), s);
  assert.deepEqual(dir(plan, "img-src"), ["'self'", "https://api.blacksands.app", "https://*.google-analytics.com", "https://*.googletagmanager.com"]);
  assert.deepEqual(dir(plan, "default-src"), ["'self'"]);
  for (const d of ["object-src", "base-uri", "form-action", "frame-ancestors"]) assert.deepEqual(dir(plan, d), ["'none'"], d);
  assert.ok(!plan.includes("unsafe-inline") && !plan.includes("unsafe-eval"));
  // no other block knows Stripe or the payment service
  for (const b of blocks) if (!b.startsWith("/plan/*") && !b.startsWith("#")) assert.doesNotMatch(b, /stripe|commerce/i, b.split("\n")[0]);
  assert.deepEqual(dir(csp("/reset/*"), "connect-src"), ["https://identitytoolkit.googleapis.com"]);
});
