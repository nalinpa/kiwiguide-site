// The Worker: the first home (kiwiguide.blacksands.app) sends every request to kiwiguide.app, path and query kept; on every
// other host /go/* and /plan/apple run here as before, and everything else is the static site (env.ASSETS).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";

// a Worker's world: the static site (ASSETS) and the click log (DB), each counting what it's asked
function world() {
  const w = { assets: [], logged: [], waits: [] };
  const env = {
    ASSETS: { fetch: async (req) => { w.assets.push(req.url); return new Response("asset " + new URL(req.url).pathname, { status: 200 }); } },
    DB: { prepare: () => ({ bind: (...v) => ({ run: async () => { w.logged.push(v[1]); } }) }) },
  };
  const ctx = { waitUntil: (p) => { w.waits.push(p); } };
  w.hit = async (url, init) => { const r = await worker.fetch(new Request(url, init), env, ctx); await Promise.all(w.waits); return r; };
  return w;
}
const where = (r) => [r.status, r.headers.get("Location")];
const OLD = "https://kiwiguide.blacksands.app";

test("the first home sends every request to kiwiguide.app with the same path and query, and serves and logs nothing", async () => {
  const paths = ["/", "/plan/", "/plan/?a=1&b=two%20words", "/privacy/", "/terms/", "/app", "/img/hero.webp", "/nope/deep/path?x", "/go/poster", "/go/Poster/?utm_source=qr", "/go/unknown", "/plan/apple", "/.well-known/apple-app-site-association"];
  for (const path of paths) for (const method of ["GET", "HEAD", "POST"]) {
    const w = world();
    const r = await w.hit(OLD + path, { method, body: method === "POST" ? "id_token=x" : undefined });
    assert.deepEqual(where(r), [301, "https://kiwiguide.app" + path], method + " " + path);
    assert.deepEqual([w.assets, w.logged], [[], []], method + " " + path + ": nothing served, nothing logged");
  }
  // as Workers give it, the host is lower case: a request typed in capitals arrives as the same host
  assert.deepEqual(where(await world().hit("https://KIWIGUIDE.Blacksands.APP/plan/?x=1")), [301, "https://kiwiguide.app/plan/?x=1"]);
});

test("every other host is served as before: the site from ASSETS, /go/* logged and sent on, /plan/apple handled", async () => {
  for (const host of ["kiwiguide.app", "www.kiwiguide.app", "paid-kiwiguide.blacksands.workers.dev", "kiwiguide.blacksands.app.example.com", "xkiwiguide.blacksands.app", "blacksands.app", "kiwiguide.blacksands.app."]) {
    const base = "https://" + host;
    let w = world();
    for (const path of ["/", "/plan/?a=1", "/privacy/", "/app", "/go", "/img/hero.webp"]) {
      const r = await w.hit(base + path);
      assert.equal(r.status, 200, host + path);
      assert.equal(await r.text(), "asset " + new URL(base + path).pathname, host + path);
    }
    assert.equal(w.assets.length, 6, host + ": each served once, from the static site");
    assert.deepEqual(w.logged, [], host + ": a page is not a click");
    w = world();
    const go = await w.hit(base + "/go/poster");
    assert.equal(go.status, 302, host);
    assert.equal(new URL(go.headers.get("Location")).searchParams.get("ct"), "poster", host);
    assert.deepEqual([w.logged, w.assets], [["poster"], []], host + ": one click logged, no asset");
    w = world();
    const apple = await w.hit(base + "/plan/apple", { method: "POST", body: new URLSearchParams({ id_token: "h.p.s", state: "S1" }) });
    assert.deepEqual(where(apple), [303, new URL(base).origin + "/plan/#id_token=h.p.s&state=S1"], host);
    assert.deepEqual([w.logged, w.assets], [[], []], host);
  }
});

test("a campaign link on the first home still works, and its click is logged once, on kiwiguide.app", async () => {
  const w = world();
  const first = await w.hit(OLD + "/go/poster");
  assert.deepEqual(w.logged, [], "nothing logged on the old host");
  const second = await w.hit(first.headers.get("Location"));
  assert.equal(second.status, 302);
  assert.equal(new URL(second.headers.get("Location")).hostname, "apps.apple.com");
  assert.deepEqual(w.logged, ["poster"], "logged once, after the redirect");
  // a page destination now lands on kiwiguide.app, not the old host
  const w2 = world();
  const home = await w2.hit((await w2.hit(OLD + "/go/test")).headers.get("Location"));
  assert.deepEqual(where(home), [302, "https://kiwiguide.app/"]);
  assert.deepEqual(w2.logged, ["test"]);
});

test("the Worker runs first for every request, and the static site is its ASSETS binding", () => {
  const cfg = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  assert.match(cfg, /"assets": \{ "directory": "\.\/public", "binding": "ASSETS", "run_worker_first": true \}/);
  assert.match(cfg, /\{ "pattern": "kiwiguide\.blacksands\.app", "custom_domain": true \}/, "the old host stays attached, so it can redirect");
});
