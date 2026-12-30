// Napake na strani sporoči zbiralniku napake.kosir.info: vrsta napake, datoteka in vrstica, pot strani.
// Brez piškotkov in shranjevanja v brskalniku. Napake razširitev brskalnika se ne štejejo.
(() => {
  const seen = new Set(), send = (m, s) => {
    m = String(m || "").slice(0, 300); s = String(s || "").replace(/[?#].*?(?=(?::\d+){1,2}$|$)/, "");
    if (!m || /^Script error\.?$|WebGL is not available/.test(m) || /(?:extension|webkit-masked-url):/.test(s) || seen.size > 2 || seen.has(m + s)) return;
    seen.add(m + s);
    try { navigator.sendBeacon("https://napake.kosir.info/", JSON.stringify({ m, s: s.slice(0, 300), p: location.pathname })); } catch {}
  };
  const at = (e) => (/(?:https?|[a-z-]+-extension):\/\/[^\s)]+/.exec(e?.stack || "") || [""])[0];
  addEventListener("error", (e) => {
    if (e.target?.tagName === "SCRIPT") { if (new URL(e.target.src, location).origin === location.origin) send("Skripta se ni naložila", e.target.src.split("?")[0]); }
    else if (e.message) send(e.message.replace(/^Uncaught /, ""), e.filename ? `${e.filename.split("?")[0]}:${e.lineno}:${e.colno}` : at(e.error));
  }, true);
  addEventListener("unhandledrejection", (e) => { const r = e.reason; if (r?.name !== "AbortError" && r instanceof Error) send(`${r.name}: ${r.message}`, at(r)); });
})();
