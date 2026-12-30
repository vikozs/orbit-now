// Checks the built site (dist/): SEO tags, sitemap, internal links, Cloudflare limits.
// Run: npm run build && node scripts/check.mjs   (also runs in GitHub Actions on every push)
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative as rel0, sep } from "node:path";
import { LANGS } from "../web/i18n.js";
const relative = (a, b) => rel0(a, b).split(sep).join("/");
const OUT = "dist";
const errors = [];
const err = (m) => { if (errors.length < 200) errors.push(m); };
async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p))); else out.push(p);
  }
  return out;
}
const files = await walk(OUT);
const langOf = (p) => (LANGS.find((l) => l.code !== "en" && p.startsWith(`/${l.code}/`)) || { code: "en" }).code;
if (files.length >= 20000) err(`too many files: ${files.length} (Cloudflare allows < 20,000)`);
for (const f of files) if ((await stat(f)).size >= 25 * 1024 * 1024) err(`file too large: ${f}`);
const html = files.filter((f) => f.endsWith(".html") && !f.endsWith("404.html"));
const sitemap = await readFile(join(OUT, "sitemap.xml"), "utf8");
const listed = new Set([...sitemap.matchAll(/<loc>https:\/\/[^/<]+([^<]*)<\/loc>/g)].map((m) => m[1]));
const paths = new Set(html.map((f) => "/" + relative(OUT, f).replace(/index\.html$/, "")));
for (const f of html) {
  const t = await readFile(f, "utf8"), r = relative(OUT, f), p = "/" + r.replace(/index\.html$/, "");
  for (const [re, what] of [
    [new RegExp(`<html lang="${langOf(p)}">`), "html lang"],
    [/hreflang="x-default"/, "hreflang alternates"], [/<title>[^<]{5,}<\/title>/, "title"],
    [/<meta name="description" content="[^"]{40,}"/, "description (40+ chars)"],
    [/<link rel="canonical" href="https:\/\/[^"]+"/, "canonical"],
    [/application\/ld\+json/, "schema.org JSON-LD"], [/<h1>/, "h1"],
  ]) if (!re.test(t)) err(`${r}: missing ${what}`);
  if (!listed.has(p)) err(`${r}: not in sitemap`);
  for (const m of t.matchAll(/href="(\/[^"?#]*)/g)) {
    const h = m[1];
    if (/\.(css|svg|js|xml|txt|png|ico|webmanifest|json|ics)$/.test(h)) { if (!files.includes(join(OUT, h))) err(`${r}: missing file ${h}`); continue; }
    if (!paths.has(h)) err(`${r}: broken link ${h}`);
  }
  // a page in another language links to pages in its own language (or to the language switch)
  const lp = langOf(p);
  if (lp !== "en") for (const m of t.matchAll(/<a [^>]*href="(\/[^"?#]*)"[^>]*>/g)) {
    if (/\.[a-z]{2,12}$/.test(m[1]) || /hreflang="[a-z]{2}"/.test(m[0])) continue;
    if (!m[1].startsWith(`/${lp}/`)) err(`${r}: link to a page in another language ${m[1]}`);
  }
  const ld = t.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  if (ld) { try { JSON.parse(ld[1]); } catch { err(`${r}: invalid JSON-LD`); } }
}
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log(`ok: ${html.length} pages, ${files.length} files`);
