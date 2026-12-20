import PKG from "../package.json";
// Orbit Now Worker: serves the static site (dist/) and /api/*.
// Live sources are never called from visitors' browsers. A cron (every 15 min) fetches each source when it is
// due and stores the raw response in KV, streamed without parsing (the free plan allows 10 ms of CPU).
// Visitors read the snapshot through the edge cache. Planets and the Moon are computed in the browser.

const UA = { "user-agent": `OrbitNow/${PKG.version} (+https://orbitnow.space/about/)` };
const MIN = 60 * 1000;

// key: KV key and /api/<key>; every: minimum age before refetching; type: content type served
export const JOBS = {
  sats: {
    url: "https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=csv",
    every: 120 * MIN, type: "text/csv; charset=utf-8", ttl: 900,
    name: "Active satellites", source: "CelesTrak GP (GROUP=active)", sourceUrl: "https://celestrak.org/",
  },
};

// metadata without reading the (large) value: open it as a stream and cancel it (one KV read, no CPU;
// KV list would be cheaper to write but the free plan allows only 1,000 lists a day)
async function metaOf(env, key) {
  const r = await env.SNAP.getWithMetadata(key, { type: "stream" });
  if (r?.value) r.value.cancel().catch(() => {});
  return r?.metadata || null;
}

async function runJob(env, key, job, force = false) {
  const meta = await metaOf(env, key);
  const age = meta?.at ? Date.now() - Date.parse(meta.at) : Infinity;
  // CelesTrak asks for at most one download per update; after an error we wait a full period too
  const last = Math.max(age, meta?.failAt ? Date.now() - Date.parse(meta.failAt) : Infinity);
  if (!force && last < job.every - 2 * MIN) return { key, skipped: true };
  const r = await fetch(job.url, { headers: UA });
  if (!r.ok || !r.body) {
    // keep the old snapshot; remember the failure in its metadata (one write) so we do not retry early
    const old = await env.SNAP.get(key, { type: "stream" });
    if (old) await env.SNAP.put(key, old, { metadata: { ...meta, failAt: new Date().toISOString(), failStatus: r.status } });
    return { key, status: r.status };
  }
  await env.SNAP.put(key, r.body, { metadata: { at: new Date().toISOString(), status: r.status } });
  return { key, status: r.status };
}

async function serveSnapshot(env, ctx, request, key) {
  const job = JOBS[key];
  const cache = caches.default;
  const cacheKey = new Request(new URL(`/api/${key}?v=1`, request.url).toString());
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  let snap = await env.SNAP.getWithMetadata(key, { type: "stream" });
  if (!snap?.value) {
    // first run after deploy: fetch once now instead of waiting for the cron
    await runJob(env, key, job, true);
    snap = await env.SNAP.getWithMetadata(key, { type: "stream" });
    if (!snap?.value) return Response.json({ error: "not available yet" }, { status: 503, headers: { "retry-after": "300" } });
  }
  const res = new Response(snap.value, {
    headers: {
      "content-type": job.type,
      "cache-control": `public, max-age=${job.ttl}`,
      "x-snapshot-at": snap.metadata?.at || "",
      "access-control-expose-headers": "x-snapshot-at",
    },
  });
  ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

async function health(env) {
  const out = [];
  for (const [key, job] of Object.entries(JOBS)) {
    const meta = (await metaOf(env, key)) || {};
    const age = meta.at ? Math.round((Date.now() - Date.parse(meta.at)) / 60000) : null;
    out.push({ key, name: job.name, source: job.source, sourceUrl: job.sourceUrl, at: meta.at || null, ageMin: age,
      ok: age !== null && age < (job.every / MIN) * 3, lastError: meta.failAt ? { at: meta.failAt, status: meta.failStatus } : null });
  }
  return out;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // one address for search engines: www and workers.dev redirect to orbitnow.space
    if (url.hostname === "www.orbitnow.space" || url.hostname.endsWith(".workers.dev")) {
      if (!url.pathname.startsWith("/api/")) return Response.redirect(`https://orbitnow.space${url.pathname}${url.search}`, 301);
    }
    const p = url.pathname;
    if (p === "/api/health") {
      return Response.json({ ok: true, version: PKG.version, at: new Date().toISOString(), sources: await health(env) },
        { headers: { "cache-control": "public, max-age=60" } });
    }
    if (p === "/api/where") {
      // approximate visitor location from Cloudflare (city level); the page may ask for a precise one instead
      const cf = request.cf || {};
      return Response.json({ lat: Number(cf.latitude) || null, lon: Number(cf.longitude) || null, city: cf.city || null, country: cf.country || null, tz: cf.timezone || null },
        { headers: { "cache-control": "private, no-store" } });
    }
    const key = p.slice(5);
    if (JOBS[key]) return serveSnapshot(env, ctx, request, key);
    if (p.startsWith("/api/")) return Response.json({ error: "not found" }, { status: 404 });
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    for (const [key, job] of Object.entries(JOBS)) ctx.waitUntil(runJob(env, key, job).catch((e) => console.log(key, String(e))));
  },
};
