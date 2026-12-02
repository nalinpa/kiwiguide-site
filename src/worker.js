// Runs first for every request (run_worker_first in wrangler.jsonc). The first home, kiwiguide.blacksands.app, sends everything
// to kiwiguide.app (same path and query), so a /go/ link there is logged once, on kiwiguide.app. On every other host /go/* and
// /plan/apple run here, and the rest is public/ through env.ASSETS (which applies _headers and _redirects as before).
import campaigns from "./campaigns.js";
import { normaliseName, resolve, device, isBot, referrerHost } from "./links.js";
import { appleReturn } from "./apple.js";

export default {
  async fetch(request, env, ctx) {
    const u = new URL(request.url);
    if (u.hostname === "kiwiguide.blacksands.app") return Response.redirect("https://kiwiguide.app" + u.pathname + u.search, 301);
    if (u.pathname === "/plan/apple") return appleReturn(request);
    if (!u.pathname.startsWith("/go/")) return env.ASSETS.fetch(request);
    const name = normaliseName(u.pathname.slice("/go/".length));
    const { url, known } = resolve(name, campaigns, request.url);
    // Logging must never slow or break the redirect: run it after responding and drop any error.
    ctx.waitUntil(log(request, env, name, known).catch(() => {}));
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store" } });
  },
};

// Anonymous: no IP address, no full user agent, no cookies.
async function log(request, env, campaign, known) {
  const ua = request.headers.get("User-Agent") ?? "";
  await env.DB.prepare(
    "INSERT INTO clicks (at, campaign, known, country, referrer, device, bot) VALUES (?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(
      new Date().toISOString(),
      campaign,
      known,
      request.cf?.country ?? null,
      referrerHost(request.headers.get("Referer")),
      device(ua),
      isBot(ua)
    )
    .run();
}
