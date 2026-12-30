// Run: npm test. Pure functions and the Worker, with stand-ins for Cloudflare's KV and cache.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const dir = await mkdtemp(join(tmpdir(), "orbit-"));
globalThis.document ??= { documentElement: { lang: "en" } };
globalThis.window ??= globalThis;
globalThis.location ??= new URL("https://example.test/");
async function load(file) {
  const out = join(dir, file.replace(/\W/g, "_") + ".mjs");
  await build({ entryPoints: [resolve(file)], bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], define: { __VERSION__: '"test"' }, outfile: out, logLevel: "error" });
  return import(pathToFileURL(out));
}

test("JPL close approach dates are read in every browser", async () => {
  const { cadDate, createToday } = await load("web/today.js");
  assert.equal(cadDate("2026-Dec-20 12:34").toISOString(), "2026-12-20T12:34:00.000Z");
  assert.ok(Number.isNaN(+cadDate("soon")));
  const t = createToday({ scene: { add() {} }, earth: {}, earthSize: 1 });
  const d = new Date(Date.now() + 3 * 864e5), mon = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const cd = `${d.getUTCFullYear()}-${mon}-${String(d.getUTCDate()).padStart(2, "0")} 12:00`;
  t.cad = { fields: ["des", "cd", "dist", "v_rel", "h", "diameter", "fullname"], data: [["X1", "2020-Jan-01 00:00", "0.01", "9", "22", null, "past"], ["X2", cd, "0.01", "9", "22", null, "coming"]] };
  for (const mode of ["curious", "learn", "fan"]) {
    const h = t.html(mode);
    assert.match(h, /<td>coming<\/td>/, mode);
    assert.doesNotMatch(h, /<td>past<\/td>|Invalid Date/, mode);
  }
});

test("storm level follows NOAA's thirds", async () => {
  const { kpLevel } = await load("web/spaceweather.js");
  assert.deepEqual([4.33, 4.67, 5, 5.33, 5.67, 9].map(kpLevel), [4, 5, 5, 5, 6, 9]);
});

test("eclipse texts fit the kind of eclipse", async () => {
  const { skyEvents } = await load("web/events.js");
  const ev = skyEvents(new Date("2024-01-01"), 3 * 365).filter((e) => e.kind === "eclipse");
  const of = (re) => ev.filter((e) => re.test(e.title));
  assert.ok(of(/^Partial solar/).length && of(/^Penumbral/).length && of(/^Annular/).length);
  for (const e of of(/^Partial solar/)) assert.doesNotMatch(e.text.curious, /narrow path/);
  for (const e of of(/^Penumbral/)) assert.doesNotMatch(e.text.curious, /part of it darkens/);
});

test("the eclipse page never promises a safe moment outside totality", async () => {
  const src = await readFile("scripts/build.mjs", "utf8");
  const line = src.split("\n").find((l) => l.includes("at any moment of this eclipse"));
  assert.match(line, /!\/\^total\/i\.test\(e\.title\)/);
});

function world(fetchImpl) {
  const kv = new Map();
  globalThis.caches = { default: { m: new Map(), async match(r) { return this.m.get(r.url)?.clone(); }, async put(r, v) { this.m.set(r.url, v); } } };
  globalThis.fetch = fetchImpl;
  let reads = 0;
  const env = { SNAP: {
    async getWithMetadata(k) { reads++; const v = kv.get(k); return v ? { value: new Response(v.value).body, metadata: v.metadata } : { value: null, metadata: null }; },
    async get(k, o) { reads++; const v = kv.get(k); return !v ? null : o?.type === "json" ? JSON.parse(v.value) : new Response(v.value).body; },
    async put(k, v, o) { kv.set(k, { value: typeof v === "string" ? v : await new Response(v).text(), metadata: o.metadata }); },
  }, ASSETS: { fetch: () => new Response("page") } };
  const waits = [];
  return { kv, env, ctx: { waitUntil: (p) => waits.push(p) }, settle: async () => { while (waits.length) await waits.shift(); }, reads: () => reads };
}

test("Worker: unreachable source, unknown key and health cache", async () => {
  const worker = (await load("worker/index.js")).default;
  const w = world(async () => { throw new TypeError("network"); });
  const get = async (p) => { const r = await worker.fetch(new Request("https://orbitnow.space" + p), w.env, w.ctx); await w.settle(); return r; };
  assert.equal((await get("/api/news")).status, 503);
  assert.equal(w.kv.get("news").metadata.failStatus, 599);
  assert.equal((await get("/api/constructor")).status, 404);
  assert.equal((await get("/api/health")).status, 200);
  const before = w.reads();
  assert.equal((await get("/api/health")).status, 200);
  assert.equal(w.reads(), before);
});

test("Worker: a comet that failed today keeps its last orbit", async () => {
  const worker = (await load("worker/index.js")).default;
  const w = world(async (u) => {
    if (!String(u).includes("sbdb.api")) return new Response("", { status: 500 });
    if (!String(u).endsWith("sstr=1P")) return new Response("", { status: 503 });
    return Response.json({ object: { fullname: "new" }, orbit: { epoch: 1, elements: [{ name: "e", value: 0.9 }, { name: "q", value: 0.5 }, { name: "tp", value: 2 }] } });
  });
  w.kv.set("comets", { value: JSON.stringify({ comets: [{ des: "1P", name: "old" }, { des: "2P", name: "old" }] }), metadata: { at: "2020-01-01T00:00:00Z" } });
  await worker.scheduled({}, w.env, w.ctx); await w.settle();
  assert.deepEqual(JSON.parse(w.kv.get("comets").value).comets.map((c) => c.des + " " + c.name), ["1P new", "2P old"]);
});
