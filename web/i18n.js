// Languages. English is the source: every text is written in English and translated through a dictionary
// (content/i18n/<lang>/*.json, merged into /i18n/<lang>.json), keyed by the English text with numbers as {0}, {1} ...
// The same functions translate the pages at build time (scripts/i18n.mjs) and the live app in the browser.
export const LANGS = [
  { code: "en", name: "English", locale: "en-GB" },
  { code: "sl", name: "Slovenščina", locale: "sl-SI" },
  { code: "de", name: "Deutsch", locale: "de-DE" },
  { code: "fr", name: "Français", locale: "fr-FR" },
  { code: "es", name: "Español", locale: "es-ES" },
  { code: "it", name: "Italiano", locale: "it-IT" },
];

// numbers (1,234.5 or 0.9.0) become placeholders, so one entry covers every value
const NUM = /\d+(?:[.,]\d+)*/g;
const LEAD = /^[\s·•:;,()\[\]|/–—›‹-]+/;
const TRAIL = /[\s·•:;,.!?()\[\]|/…–—›‹-]+$/;

// Splits text into lead + key + trail and the values of the placeholders. conv(token) may rewrite a value.
export function norm(s, conv) {
  const lead = (s.match(LEAD) || [""])[0];
  let core = s.slice(lead.length);
  const trail = (core.match(TRAIL) || [""])[0];
  core = core.slice(0, core.length - trail.length).replace(/\s+/g, " ");
  const vals = [];
  const key = core.replace(conv?.re || NUM, (m) => { vals.push(conv ? conv.fn(m) : m); return `{${vals.length - 1}}`; });
  return { lead, key, trail, vals };
}
export const fill = (s, vals) => s.replace(/\{(\d+)\}/g, (m, i) => (vals[i] ?? m));
// A key is worth translating only if it has letters outside the placeholders.
export const wordy = (k) => /\p{L}{2,}/u.test(k.replace(/\{\d+\}/g, ""));

// Translates one piece of plain text; returns null when the dictionary has no entry.
export function trText(dict, s, conv, miss) {
  if (!s || (!conv && !/\p{L}/u.test(s)) || !/[\p{L}\d]/u.test(s)) return null;
  const n = norm(s, conv);
  if (!n.key) return null;
  if (!wordy(n.key)) { const out = n.lead + fill(n.key, n.vals) + n.trail; return conv && out !== s ? out : null; }
  const v = dict[n.key];
  if (v == null) { if (miss) miss(n.key); return null; }
  return n.lead + fill(v, n.vals) + n.trail;
}

// ---- browser ----
const isBrowser = typeof document !== "undefined";
const htmlLang = isBrowser ? (document.documentElement.lang || "en").slice(0, 2) : "en";
export const LANG = LANGS.some((l) => l.code === htmlLang) ? htmlLang : "en";
export const LOCALE = LANGS.find((l) => l.code === LANG).locale;
export const PREFIX = LANG === "en" ? "" : "/" + LANG;
const VERSION = typeof __VERSION__ !== "undefined" ? __VERSION__ : "";

export const DICT = LANG === "en" || !isBrowser ? {} :
  await fetch(`/i18n/${LANG}.json?v=${VERSION}`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));

// texts the dictionary does not have yet (for the translator: open the console and look at __i18nMiss)
const MISS = isBrowser ? (window.__i18nMiss = new Map()) : new Map();
const miss = (k) => MISS.set(k, (MISS.get(k) || 0) + 1);

/** t("Distance from the Sun") -> the text in the visitor's language (or the English text if there is none) */
export function t(s) {
  if (LANG === "en" || s == null) return s;
  return trText(DICT, String(s), null, miss) ?? s;
}

/** tw("NE") -> a short word or abbreviation exactly as the dictionary has it */
export const tw = (s) => (LANG !== "en" && DICT[s] != null ? DICT[s] : s);

/** tf("For {0}, approximate", place) -> the sentence in the visitor's language, with the parts put in */
export function tf(tpl, ...args) {
  const v = LANG !== "en" && DICT[tpl] != null ? DICT[tpl] : (LANG !== "en" && miss(tpl), tpl);
  return v.replace(/\{(\d+)\}/g, (m, i) => (args[i] ?? m));
}

// Adds the language prefix to an internal link: /solar-system/ -> /sl/solar-system/
export function localHref(h) {
  if (!PREFIX || !h || h[0] !== "/" || h[1] === "/") return h;
  if (h === PREFIX || h.startsWith(PREFIX + "/") || /^\/(api|data|i18n)\//.test(h) || /\.[a-z0-9]{2,5}([?#]|$)/i.test(h.split("?")[0])) return h;
  return PREFIX + h;
}

// Translates the page as the app writes it: text nodes, a few attributes and internal links.
// Translated nodes are remembered, so a node is translated again only when the app changes it.
const ATTRS = ["title", "aria-label", "placeholder", "alt", "data-title"];
const SKIP = new Set(["SCRIPT", "STYLE", "CODE", "TEXTAREA", "NOSCRIPT"]);
const done = new WeakMap();
function trNode(n) {
  if (done.get(n) === n.nodeValue) return;
  const p = n.parentNode;
  if (!p || SKIP.has(p.nodeName) || p.closest?.("[translate=no]")) return;
  const v = trText(DICT, n.nodeValue, null, miss);
  if (v != null && v !== n.nodeValue) n.nodeValue = v;
  done.set(n, n.nodeValue);
}
function trEl(el) {
  if (el.closest("[translate=no]")) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v && el.dataset["i18n_" + a.replace(/-/g, "")] !== v) {
      const tv = trText(DICT, v, null, miss);
      if (tv != null) el.setAttribute(a, tv);
      el.dataset["i18n_" + a.replace(/-/g, "")] = tv ?? v;
    }
  }
  if (el.tagName === "A") { const h = el.getAttribute("href"), lh = localHref(h); if (lh !== h) el.setAttribute("href", lh); }
}
function walk(root) {
  if (root.nodeType === 3) return trNode(root);
  if (root.nodeType !== 1 || SKIP.has(root.nodeName)) return;
  trEl(root);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) {
    if (n.nodeType === 3) trNode(n); else if (!SKIP.has(n.nodeName)) trEl(n);
  }
}
export function translateDom(root = document.body) {
  if (LANG === "en" || !isBrowser) return;
  walk(root);
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === "characterData") trNode(m.target);
      else if (m.type === "attributes") trEl(m.target);
      else m.addedNodes.forEach(walk);
    }
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS, "href"] });
}
