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
  kp: {
    url: "https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json",
    every: 30 * MIN, type: "application/json", ttl: 600,
    name: "Kp index, last week and 3-day forecast", source: "NOAA SWPC", sourceUrl: "https://www.swpc.noaa.gov/",
  },
  aurora: {
    url: "https://services.swpc.noaa.gov/json/ovation_aurora_latest.json",
    every: 30 * MIN, type: "application/json", ttl: 600,
    name: "Aurora forecast (OVATION)", source: "NOAA SWPC", sourceUrl: "https://www.swpc.noaa.gov/products/aurora-30-minute-forecast",
  },
  flares: {
    url: "https://services.swpc.noaa.gov/json/goes/primary/xray-flares-7-day.json",
    every: 60 * MIN, type: "application/json", ttl: 900,
    name: "Solar flares, last 7 days (GOES X-ray)", source: "NOAA SWPC", sourceUrl: "https://www.swpc.noaa.gov/products/goes-x-ray-flux",
  },
  donki: {
    url: (env) => `https://api.nasa.gov/DONKI/notifications?type=all&startDate=${new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)}&api_key=${env.NASA_API_KEY || "DEMO_KEY"}`,
    every: 180 * MIN, type: "application/json", ttl: 1800,
    name: "Space weather notifications", source: "NASA DONKI", sourceUrl: "https://kauai.ccmc.gsfc.nasa.gov/DONKI/",
  },
  cad: {
    url: () => `https://ssd-api.jpl.nasa.gov/cad.api?dist-max=0.05&date-min=${new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)}&date-max=%2B60&sort=date&fullname=true&diameter=true`,
    every: 360 * MIN, type: "application/json", ttl: 3600,
    name: "Close approaches of asteroids and comets", source: "NASA JPL SBDB Close Approach API", sourceUrl: "https://ssd-api.jpl.nasa.gov/doc/cad.html",
  },
  fireballs: {
    url: "https://ssd-api.jpl.nasa.gov/fireball.api?limit=25",
    every: 360 * MIN, type: "application/json", ttl: 3600,
    name: "Fireballs reported by U.S. Government sensors", source: "NASA JPL CNEOS Fireball API", sourceUrl: "https://cneos.jpl.nasa.gov/fireballs/",
  },
  launches: {
    // Launch Library 2 allows 15 requests an hour without a key: 4 an hour here plus 1 every 6 h for astronauts
    build: launches, every: 15 * MIN, type: "application/json", ttl: 600,
    name: "Upcoming launches", source: "The Space Devs, Launch Library 2 (RocketLaunch.Live when it is busy)", sourceUrl: "https://thespacedevs.com/llapi",
  },
  astronauts: {
    build: astronauts, every: 360 * MIN, type: "application/json", ttl: 3600,
    name: "People in space", source: "The Space Devs, Launch Library 2 (Open Notify when it is busy)", sourceUrl: "https://thespacedevs.com/llapi",
  },
  news: {
    url: "https://api.spaceflightnewsapi.net/v4/articles/?limit=12",
    every: 60 * MIN, type: "application/json", ttl: 1200,
    name: "Spaceflight news", source: "Spaceflight News API", sourceUrl: "https://www.spaceflightnewsapi.net/",
  },
  probes: {
    build: probes, every: 24 * 60 * MIN, type: "application/json", ttl: 3600,
    name: "Spacecraft positions (±60 days)", source: "NASA JPL Horizons", sourceUrl: "https://ssd.jpl.nasa.gov/horizons/",
  },
  comets: {
    build: comets, every: 24 * 60 * MIN, type: "application/json", ttl: 3600,
    name: "Comet orbits", source: "NASA JPL Small-Body Database", sourceUrl: "https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html",
  },
  exoplanets: {
    url: "https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=select+count(*)+as+n+from+pscomppars&format=json",
    every: 24 * 60 * MIN, type: "application/json", ttl: 3600,
    name: "Number of known exoplanets", source: "NASA Exoplanet Archive", sourceUrl: "https://exoplanetarchive.ipac.caltech.edu/",
  },
};

// Launch Library 2 limits anonymous use per IP address, and Workers share their addresses with many other sites,
// so it often answers 429. Then we use a second free source and turn its answer into the same shape.
async function launches() {
  const r = await fetch("https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=12", { headers: UA });
  if (r.ok) return r;
  const f = await fetch("https://fdo.rocketlaunch.live/json/launches/next/5", { headers: UA });
  if (!f.ok) return new Response(`launches ${r.status}/${f.status}`, { status: r.status });
  const j = await f.json();
  const results = (j.result || []).map((l) => ({
    name: [l.vehicle?.name, l.name].filter(Boolean).join(" | "),
    net: l.t0 || l.win_open || (l.sort_date ? new Date(Number(l.sort_date) * 1000).toISOString() : null),
    status: { name: l.t0 || l.win_open ? "Scheduled" : "Date approximate" },
    launch_service_provider: { name: l.provider?.name || "" },
    pad: { name: l.pad?.name || "", location: { name: [l.pad?.location?.name, l.pad?.location?.statename || l.pad?.location?.country].filter(Boolean).join(", ") } },
  })).filter((l) => l.net);
  return new Response(JSON.stringify({ source: "RocketLaunch.Live", results }));
}
async function astronauts() {
  const r = await fetch("https://ll.thespacedevs.com/2.3.0/astronauts/?in_space=true&limit=40", { headers: UA });
  if (r.ok) return r;
  const f = await fetch("http://api.open-notify.org/astros.json", { headers: UA });
  if (!f.ok) return new Response(`astronauts ${r.status}/${f.status}`, { status: r.status });
  const j = await f.json();
  const results = (j.people || []).map((p) => ({ name: p.name, agency: { abbrev: p.craft } }));
  return new Response(JSON.stringify({ source: "Open Notify", results }));
}

// Spacecraft: heliocentric ecliptic J2000 positions every 2 days from 60 days ago to 60 days ahead (AU).
// One small Horizons request per craft, once a day; a craft whose request fails keeps its last positions.
export const PROBES = [
  ["-31", "Voyager 1"], ["-32", "Voyager 2"], ["-98", "New Horizons"], ["-23", "Pioneer 10"], ["-24", "Pioneer 11"],
  ["-96", "Parker Solar Probe"], ["-144", "Solar Orbiter"], ["-121", "BepiColombo"], ["-61", "Juno"], ["-28", "JUICE"],
  ["-159", "Europa Clipper"], ["-49", "Lucy"], ["-255", "Psyche"],
];
// entries whose request failed today stay as they were in the last snapshot (it covers 60 days)
async function keepOld(env, key, out, id) {
  const old = await env.SNAP.get(key, { type: "json" }).catch(() => null);
  for (const o of old?.[key] || []) if (!out.some((x) => x[id] === o[id])) out.push(o);
}
const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
async function probes(env) {
  const start = isoDay(Date.now() - 60 * 864e5), stop = isoDay(Date.now() + 60 * 864e5), out = [];
  for (const [id, name] of PROBES) {
    const q = new URLSearchParams({ format: "json", COMMAND: `'${id}'`, OBJ_DATA: "'NO'", MAKE_EPHEM: "'YES'", EPHEM_TYPE: "'VECTORS'",
      CENTER: "'500@10'", START_TIME: `'${start}'`, STOP_TIME: `'${stop}'`, STEP_SIZE: "'2 d'", VEC_TABLE: "'1'",
      REF_PLANE: "'ECLIPTIC'", REF_SYSTEM: "'ICRF'", OUT_UNITS: "'AU-D'", CSV_FORMAT: "'YES'" });
    try {
      const r = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${q}`, { headers: UA });
      if (!r.ok) continue;
      const txt = (await r.json()).result || "";
      const a = txt.indexOf("$$SOE"), b = txt.indexOf("$$EOE");
      if (a < 0 || b < 0) continue;
      const pts = [];
      let jd0 = null;
      for (const line of txt.slice(a + 5, b).split("\n")) {
        const f = line.split(",");
        if (f.length < 5) continue;
        if (jd0 === null) jd0 = Number(f[0]);
        pts.push([Number(f[2]), Number(f[3]), Number(f[4])].map((v) => Math.round(v * 1e6) / 1e6));
      }
      if (pts.length > 2) out.push({ id, name, jd0, step: 2, pts });
    } catch { /* leave this craft out */ }
  }
  if (out.length && out.length < PROBES.length) await keepOld(env, "probes", out, "id");
  if (!out.length) return new Response("no spacecraft", { status: 502 });
  return new Response(JSON.stringify({ at: new Date().toISOString(), frame: "heliocentric ecliptic J2000, AU", probes: out }));
}

// Comets: osculating orbital elements (ecliptic J2000) from the Small-Body Database, once a day.
export const COMETS = ["1P", "2P", "12P", "67P", "109P", "55P", "21P", "3I"];
async function comets(env) {
  const out = [];
  for (const des of COMETS) {
    try {
      const r = await fetch(`https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=${des}`, { headers: UA });
      if (!r.ok) continue;
      const j = await r.json();
      const el = Object.fromEntries((j.orbit?.elements || []).map((e) => [e.name, Number(e.value)]));
      if (!(el.e >= 0) || !(el.q > 0) || !el.tp) continue;
      out.push({ des, name: j.object?.fullname || des, e: el.e, q: el.q, i: el.i, om: el.om, w: el.w, tp: el.tp, epoch: Number(j.orbit?.epoch) || null });
    } catch { /* skip */ }
  }
  if (out.length && out.length < COMETS.length) await keepOld(env, "comets", out, "des");
  if (!out.length) return new Response("no comets", { status: 502 });
  return new Response(JSON.stringify({ at: new Date().toISOString(), frame: "heliocentric ecliptic J2000; tp in JD TDB", comets: out }));
}

// Images are proxied through the edge cache only (no KV): NASA serves them from a CDN.
const IMAGES = {
  "sun.jpg": { url: "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_0193.jpg", ttl: 1800 },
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
  // (the newer of the last success and the last failure counts: with max, one old failure made the job run, and write,
  // at every cron tick, which used up the free plan's 1,000 KV writes a day)
  const last = Math.min(age, meta?.failAt ? Date.now() - Date.parse(meta.failAt) : Infinity);
  if (!force && last < job.every - 2 * MIN) return { key, skipped: true };
  // a source that cannot be reached at all counts as a failed answer, so the wait after an error applies to it too
  const r = await (async () => job.build ? await job.build(env) : await fetch(typeof job.url === "function" ? job.url(env) : job.url, { headers: UA }))()
    .catch((e) => { console.log("job", key, String(e)); return new Response(null, { status: 599 }); });
  if (!r.ok || !r.body) {
    // keep the old snapshot; remember the failure in its metadata (one write) so we do not retry early
    // (with no snapshot yet we store an empty value that only carries the failure, so /status/ can show it)
    const old = meta?.at ? await env.SNAP.get(key, { type: "stream" }) : null;
    await env.SNAP.put(key, old || "", { metadata: { ...(meta || {}), failAt: new Date().toISOString(), failStatus: r.status } });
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
  if (!snap?.metadata?.at) {
    snap?.value?.cancel().catch(() => {});
    // first run after deploy: fetch once now instead of waiting for the cron (not again after a recent failure)
    if (!snap?.metadata?.failAt) await runJob(env, key, job, true);
    snap = await env.SNAP.getWithMetadata(key, { type: "stream" });
    if (!snap?.metadata?.at) {
      snap?.value?.cancel().catch(() => {});
      return Response.json({ error: "not available yet" }, { status: 503, headers: { "retry-after": "300", "cache-control": "public, max-age=120" } });
    }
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

// Cloud cover for the sky map. It depends on the visitor's place, so it cannot be a cron snapshot: the Worker asks
// Open-Meteo for a 0.5° grid cell (about 50 km) and keeps the answer in the edge cache for an hour, so one cell
// costs at most 24 requests a day however many people look. Open-Meteo is free for non-commercial use (CC BY 4.0).
async function clouds(url, ctx) {
  const lat = Number(url.searchParams.get("lat")), lon = Number(url.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return Response.json({ error: "lat and lon required" }, { status: 400 });
  }
  const la = (Math.round(lat * 2) / 2).toFixed(1), lo = (Math.round(lon * 2) / 2).toFixed(1);
  const cache = caches.default, ck = new Request(`${url.origin}/api/clouds?lat=${la}&lon=${lo}&v=1`);
  const hit = await cache.match(ck);
  if (hit) return hit;
  const src = `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}` +
    "&hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high&forecast_days=3&timeformat=unixtime&timezone=GMT";
  const r = await fetch(src, { headers: UA });
  if (!r.ok) return Response.json({ error: "cloud forecast unavailable" }, { status: 502, headers: { "cache-control": "public, max-age=300" } });
  const res = new Response(r.body, { headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" } });
  ctx.waitUntil(cache.put(ck, res.clone()));
  return res;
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
      // cached: one answer costs a KV read for every source
      const cache = caches.default, ck = new Request(url.origin + p), hit = await cache.match(ck);
      if (hit) return hit;
      const res = Response.json({ ok: true, version: PKG.version, at: new Date().toISOString(), sources: await health(env) },
        { headers: { "cache-control": "public, max-age=60" } });
      ctx.waitUntil(cache.put(ck, res.clone()));
      return res;
    }
    if (p === "/api/where") {
      // approximate visitor location from Cloudflare (city level); the page may ask for a precise one instead
      const cf = request.cf || {};
      return Response.json({ lat: Number(cf.latitude) || null, lon: Number(cf.longitude) || null, city: cf.city || null, country: cf.country || null, tz: cf.timezone || null },
        { headers: { "cache-control": "private, no-store" } });
    }
    if (p === "/api/clouds") return clouds(url, ctx);
    const key = p.slice(5);
    if (Object.hasOwn(JOBS, key)) return serveSnapshot(env, ctx, request, key);
    if (Object.hasOwn(IMAGES, key)) {
      const cache = caches.default, ck = new Request(url.origin + p);
      const hit = await cache.match(ck);
      if (hit) return hit;
      const r = await fetch(IMAGES[key].url, { headers: UA });
      if (!r.ok) return new Response("image unavailable", { status: 502 });
      const res = new Response(r.body, { headers: { "content-type": r.headers.get("content-type") || "image/jpeg", "cache-control": `public, max-age=${IMAGES[key].ttl}` } });
      ctx.waitUntil(cache.put(ck, res.clone()));
      return res;
    }
    if (p.startsWith("/api/")) return Response.json({ error: "not found" }, { status: 404 });
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    for (const [key, job] of Object.entries(JOBS)) {
      ctx.waitUntil(runJob(env, key, job).then((r) => { if (!r.skipped) console.log("job", key, r.status); }).catch((e) => console.log("job", key, String(e))));
    }
  },
};
