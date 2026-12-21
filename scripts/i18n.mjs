// Builds the other languages from the English site in dist/: /sl/... next to /...
// Every page is translated through content/i18n/<lang>/*.json (keys = English text, numbers as {0}).
// Block elements with links or bold text inside are translated as a whole (tags without attributes in the key,
// e.g. "Data from <a>CelesTrak</a>, every {0} hours"), everything else text by text, like the app in the browser.
// Texts with no translation stay in English and are listed in /tmp/i18n-miss-<lang>.json.
import { readFile, writeFile, readdir, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { parse } from "node-html-parser";
import { LANGS, norm, fill, trText, wordy } from "../web/i18n.js";

const BLOCK = new Set(["p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "td", "th", "dt", "dd", "figcaption", "caption", "summary", "label", "button", "option", "legend", "blockquote"]);
const VOID = new Set(["br", "img", "wbr", "hr", "input"]);
const SKIP = new Set(["script", "style", "code", "textarea", "noscript", "svg"]);
const ATTRS = ["title", "aria-label", "alt", "placeholder"]; // data-title of the share row is set with the translated title
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const M_RE = "(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\\b\\.?";
const W_RE = "(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\\b\\.?";
const DATE_RE = `(?:${W_RE},? )?\\d{1,2} ${M_RE}(?: \\d{4})?|${M_RE} \\d{4}`;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escA = (s) => esc(s).replace(/"/g, "&quot;");

// English dates and numbers in the built pages, rewritten for the language
function converter(locale, year) {
  const re = new RegExp(`${DATE_RE}|\\d+(?:[.,]\\d+)*`, "g");
  const num = (m) => {
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(m)) return Number(m.replace(/,/g, "")).toLocaleString(locale, { maximumFractionDigits: 10 });
    if (/^\d+\.\d+$/.test(m)) return m.replace(".", (1.5).toLocaleString(locale)[1]);
    return m;
  };
  const date = (m) => {
    const mi = MONTHS.findIndex((x) => m.includes(x.slice(0, 3)) && new RegExp(`\\b${x.slice(0, 3)}`).test(m));
    const dm = m.match(/(?:^|\D)(\d{1,2}) /), ym = m.match(/\d{4}/), wm = m.match(new RegExp(W_RE));
    const long = MONTHS.some((x) => m.includes(x) && x.length > 4) || /\bMay\b/.test(m) && !/\bMay\./.test(m);
    const opts = { timeZone: "UTC", month: long ? "long" : "short" };
    if (!dm) { opts.year = "numeric"; return new Date(Date.UTC(Number(ym[0]), mi, 1)).toLocaleDateString(locale, opts); }
    const d = Number(dm[1]);
    let y = ym ? Number(ym[0]) : year;
    if (!ym && wm) { const wi = WD.findIndex((x) => wm[0].startsWith(x.slice(0, 3))); for (const c of [year, year + 1, year - 1]) if (new Date(Date.UTC(c, mi, d)).getUTCDay() === wi) { y = c; break; } }
    opts.day = "numeric";
    if (ym) opts.year = "numeric";
    if (wm) opts.weekday = /day/.test(wm[0]) ? "long" : "short";
    return new Date(Date.UTC(y, mi, d)).toLocaleDateString(locale, opts);
  };
  return { re, fn: (m) => (/\d{1,2} \p{L}|\p{L} \d{4}/u.test(m) && /[A-Z]/.test(m) ? date(m) : num(m)) };
}

export async function loadDict(lang) {
  const dir = join("content", "i18n", lang);
  const dict = {};
  let files = [];
  try { files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort(); } catch { return dict; }
  for (const f of files) {
    const part = JSON.parse(await readFile(join(dir, f), "utf8"));
    for (const [k, v] of Object.entries(part)) if (typeof v === "string" && v) dict[k] = v;
  }
  return dict;
}

async function htmlFiles(dir, base = "") {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const rel = base + "/" + e.name;
    if (e.isDirectory()) { if (!LANGS.some((l) => "/" + l.code === rel)) out.push(...(await htmlFiles(join(dir, e.name), rel))); }
    else if (e.name.endsWith(".html") && rel !== "/404.html") out.push(rel);
  }
  return out;
}
const pathOf = (file) => file.replace(/index\.html$/, "");

// /about/ -> /sl/about/ ; links to files and /api stay as they are
export function prefixHref(h, pre) {
  if (!pre || !h || h[0] !== "/" || h[1] === "/") return h;
  if (h === pre || h.startsWith(pre + "/") || /^\/(api|data|i18n)\//.test(h) || /\.[a-z0-9]{2,5}$/i.test(h.split(/[?#]/)[0])) return h;
  return pre + h;
}

export async function translateSite({ OUT, SITE, V, shareRow }) {
  const files = await htmlFiles(OUT);
  const year = new Date().getUTCFullYear();
  const others = LANGS.filter((l) => l.code !== "en");
  const report = {};
  const dicts = {};
  for (const L of others) {
    dicts[L.code] = await loadDict(L.code);
    // the browser gets the texts it can meet at run time (no block keys with tags)
    const rt = Object.fromEntries(Object.entries(dicts[L.code]).filter(([k]) => !k.includes("<")));
    await mkdir(join(OUT, "i18n"), { recursive: true });
    await writeFile(join(OUT, "i18n", L.code + ".json"), JSON.stringify(rt));
  }
  const altLinks = (path) => LANGS.map((l) => `<link rel="alternate" hreflang="${l.code}" href="${SITE}${l.code === "en" ? "" : "/" + l.code}${path}">`).join("") +
    `<link rel="alternate" hreflang="x-default" href="${SITE}${path}">`;
  const langNav = (path, cur) => `<nav class="langs" translate="no" aria-label="Language">${LANGS.map((l) =>
    `<a href="${l.code === "en" ? "" : "/" + l.code}${path}" hreflang="${l.code}" lang="${l.code}"${l.code === cur ? ' aria-current="true"' : ""}>${l.code.toUpperCase()}</a>`).join("")}</nav>`;

  for (const file of files) {
    const path = pathOf(file);
    const src = await readFile(join(OUT, file), "utf8");
    // English page: language links and alternates only
    await writeFile(join(OUT, file), src.replace("<!--langs-->", langNav(path, "en")).replace("</head>", altLinks(path) + "</head>"));
    for (const L of others) {
      const dict = dicts[L.code], pre = "/" + L.code, conv = converter(L.locale, year);
      const miss = (report[L.code] ||= new Map());
      const note = (k) => { if (wordy(k) && !miss.has(k)) miss.set(k, path); };
      const tr = (s) => trText(dict, s, conv, note);
      const root = parse(src.replace("<!--langs-->", langNav(path, L.code)), { comment: true, blockTextElements: { script: true, style: true, noscript: true } });
      root.querySelector("html").setAttribute("lang", L.code);

      const opaque = (el) => SKIP.has(el.rawTagName?.toLowerCase()) || el.getAttribute?.("translate") === "no";
      const textNode = (n) => { const v = tr(n.text); if (v != null) n.rawText = esc(v); };
      // key of a block with inline tags: "Data from <a>CelesTrak</a>"
      function blockKey(el) {
        let s = "";
        for (const c of el.childNodes) {
          if (c.nodeType === 3) s += c.text.replace(/[<>]/g, " ");
          else if (c.nodeType === 1) {
            const tag = (c.rawTagName || "").toLowerCase();
            if (opaque(c) || BLOCK.has(tag)) return null;
            if (VOID.has(tag)) { s += `<${tag}>`; continue; }
            const inner = blockKey(c);
            if (inner == null) return null;
            s += `<${tag}>${inner}</${tag}>`;
          }
        }
        return s;
      }
      function rebuild(el, value) {
        const attrs = {};
        (function collect(e) { for (const c of e.childNodes) if (c.nodeType === 1) { const tg = (c.rawTagName || "").toLowerCase(); (attrs[tg] ||= []).push(c.rawAttrs ? " " + c.rawAttrs : ""); collect(c); } })(el);
        const used = {};
        el.set_content(value.split(/(<\/?[a-z]+>)/).map((part) => {
          const m = part.match(/^<(\/?)([a-z]+)>$/);
          if (!m) return esc(part);
          if (m[1]) return `</${m[2]}>`;
          const i = (used[m[2]] = (used[m[2]] ?? -1) + 1);
          return `<${m[2]}${attrs[m[2]]?.[i] ?? ""}>`;
        }).join(""));
      }
      function visit(el) {
        for (const c of [...el.childNodes]) {
          if (c.nodeType === 3) { textNode(c); continue; }
          if (c.nodeType === 1 && c.rawTagName?.toLowerCase() === "a" && !c.getAttribute("hreflang")) { const h = c.getAttribute("href"); if (h) c.setAttribute("href", prefixHref(h, pre)); }
          if (c.nodeType !== 1 || opaque(c)) continue;
          for (const a of ATTRS) { const v = c.getAttribute(a); if (v) { const tv = tr(v); if (tv != null) c.setAttribute(a, tv); } }
          if ((c.rawTagName || "").toLowerCase() === "a") { const h = c.getAttribute("href"); if (h) c.setAttribute("href", prefixHref(h, pre)); }
          const tag = (c.rawTagName || "").toLowerCase();
          if (BLOCK.has(tag) && c.childNodes.some((x) => x.nodeType === 1 && !VOID.has(x.rawTagName.toLowerCase()))) {
            const raw = blockKey(c);
            if (raw != null && /\p{L}/u.test(raw)) {
              const n = norm(raw, conv);
              const v = dict[n.key];
              if (v != null) {
                // links inside keep their attributes; fix the internal ones
                rebuild(c, n.lead + fill(v, n.vals) + n.trail);
                c.querySelectorAll("a").forEach((a) => { const h = a.getAttribute("href"); if (h) a.setAttribute("href", prefixHref(h, pre)); });
                continue;
              }
              // fall back to text by text; if anything is missing, ask for the whole block
              const quiet = new Map();
              visitWith(c, (k) => quiet.set(k, 1));
              if (quiet.size) note(n.key);
              continue;
            }
          }
          visit(c);
        }
      }
      function visitWith(el, noteFn) {
        const tr2 = (s) => trText(dict, s, conv, noteFn);
        (function v2(e) {
          for (const c of [...e.childNodes]) {
            if (c.nodeType === 3) { const t = tr2(c.text); if (t != null) c.rawText = esc(t); continue; }
            if (c.nodeType !== 1 || opaque(c)) continue;
            for (const a of ATTRS) { const x = c.getAttribute(a); if (x) { const tv = tr2(x); if (tv != null) c.setAttribute(a, tv); } }
            if ((c.rawTagName || "").toLowerCase() === "a") { const h = c.getAttribute("href"); if (h) c.setAttribute("href", prefixHref(h, pre)); }
            v2(c);
          }
        })(el);
      }

      // head
      const head = root.querySelector("head");
      const title = head.querySelector("title");
      const tTitle = tr(title.text) ?? title.text;
      title.set_content(esc(tTitle));
      for (const m of head.querySelectorAll("meta")) {
        const k = m.getAttribute("name") || m.getAttribute("property");
        if (["description", "og:title", "og:description"].includes(k)) { const v = tr(m.getAttribute("content")); if (v != null) m.setAttribute("content", v); }
        if (k === "og:url") m.setAttribute("content", SITE + pre + path);
      }
      head.querySelector('link[rel="canonical"]').setAttribute("href", SITE + pre + path);
      for (const s of head.querySelectorAll('script[type="application/ld+json"]')) {
        const ld = JSON.parse(s.rawText);
        const fix = (o) => {
          if (Array.isArray(o)) return o.map(fix);
          if (!o || typeof o !== "object") return o;
          for (const [k, v] of Object.entries(o)) {
            if (typeof v === "string") {
              if (["name", "description", "headline", "text", "alternateName"].includes(k) && k !== "@type") o[k] = tr(v) ?? v;
              else if (["url", "item", "@id", "mainEntityOfPage"].includes(k) && v.startsWith(SITE + "/")) o[k] = SITE + prefixHref(v.slice(SITE.length), pre);
            } else o[k] = fix(v);
          }
          if (o["@context"]) o.inLanguage = L.code;
          return o;
        };
        s.set_content(JSON.stringify(fix(ld)).replace(/</g, "\\u003c"));
      }
      head.insertAdjacentHTML("beforeend", altLinks(path) + `<meta property="og:locale" content="${L.locale.replace("-", "_")}">`);

      // body
      const body = root.querySelector("body");
      for (const sh of body.querySelectorAll(".share")) {
        const t = tr(sh.getAttribute("data-title")) ?? sh.getAttribute("data-title");
        sh.insertAdjacentHTML("afterend", shareRow(SITE + pre + path, t)); sh.remove();
      }
      visit(body);
      const isApp = body.getAttribute("class") === "app";
      if (!isApp) body.insertAdjacentHTML("beforeend", `<script type="module" src="/i18n-rt.js?v=${V}"></script>`);
      const outFile = join(OUT, L.code, file);
      await mkdir(dirname(outFile), { recursive: true });
      await writeFile(outFile, root.toString());
    }
  }

  // sitemap with every language and its alternates
  const sm = await readFile(join(OUT, "sitemap.xml"), "utf8");
  const urls = [...sm.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><priority>([^<]+)<\/priority><\/url>/g)];
  const alts = (p) => LANGS.map((l) => `<xhtml:link rel="alternate" hreflang="${l.code}" href="${SITE}${l.code === "en" ? "" : "/" + l.code}${p}"/>`).join("") +
    `<xhtml:link rel="alternate" hreflang="x-default" href="${SITE}${p}"/>`;
  await writeFile(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.flatMap(([, loc, mod, pri]) => { const p = loc.slice(SITE.length); return LANGS.map((l) => `<url><loc>${SITE}${l.code === "en" ? "" : "/" + l.code}${p}</loc><lastmod>${mod}</lastmod><priority>${pri}</priority>${alts(p)}</url>`); }).join("\n")}
</urlset>
`);
  for (const L of others) {
    const list = [...(report[L.code] || new Map())].map(([k, p]) => ({ k, p }));
    await writeFile(`/tmp/i18n-miss-${L.code}.json`, JSON.stringify(list, null, 1));
    console.log(`${L.code}: ${files.length} pages, ${Object.keys(dicts[L.code]).length} translations, ${list.length} texts still in English (/tmp/i18n-miss-${L.code}.json)`);
  }
  return files.length * LANGS.length;
}
