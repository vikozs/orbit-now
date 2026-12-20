import PKG from "../package.json";
// Orbit Now Worker: serves the static site (dist/) and /api/*.
// 0.1 has no live sources yet: planets and the Moon are computed in the browser (astronomy-engine).
// From 0.2 on, a cron fetches each live source once and stores a snapshot, so that visitors never
// hit CelesTrak, NOAA or Launch Library directly (their limits are per IP and strict).

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      return Response.json({ ok: true, version: PKG.version, at: new Date().toISOString(), sources: [] },
        { headers: { "cache-control": "no-store" } });
    }
    if (url.pathname.startsWith("/api/")) return Response.json({ error: "not found" }, { status: 404 });
    return env.ASSETS.fetch(request);
  },
};
