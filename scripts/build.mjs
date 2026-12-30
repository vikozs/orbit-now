// Builds the static site in dist/: SEO pages, sitemap, robots, llms.txt and the 3D app bundle.
// Run: npm run build   (SITE_URL may be set; default https://orbitnow.space)
import { mkdir, writeFile, readFile, rm, cp } from "node:fs/promises";
import { dirname, join } from "node:path";
import { build as esbuild } from "esbuild";
import { skyData } from "./sky-data.mjs";
import { landData } from "./land-data.mjs";
import { skyEvents } from "../web/events.js";
import { translateSite } from "./i18n.mjs";

const SITE = (process.env.SITE_URL || "https://orbitnow.space").replace(/\/$/, "");
const OUT = "dist";
const TODAY = new Date().toISOString().slice(0, 10);
const PKG = JSON.parse(await readFile("package.json", "utf8"));
const V = PKG.version;
const { bodies } = JSON.parse(await readFile("content/bodies.json", "utf8"));
const { entries: changelog } = JSON.parse(await readFile("content/changelog.json", "utf8"));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const wikiUrl = (t) => `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, "_"))}`;
const fmt = (n) => Number(n).toLocaleString("en-US");
const pages = []; // { path, priority }
const the = (b) => (b.slug === "sun" || b.slug === "moon" ? `the ${b.name}` : b.name);

// "Listen": reads the page's headings and paragraphs aloud with the browser's own voice (nothing is sent anywhere)
const READER = (await readFile(new URL("../web/reader.js", import.meta.url), "utf8")).replace(/^\s*\/\/.*\n/gm, "").replace(/^export /m, "");
const LISTEN_JS = `(function(){if(!("speechSynthesis"in window))return;${READER}
var m=document.querySelector("main"),h=m&&m.querySelector("h1");if(!h)return;
var dbg=null;if(/speechdebug/.test(location.search)){dbg=document.createElement("pre");dbg.style.cssText="white-space:pre-wrap;font-size:12px;color:#9aa4ba"}
var R=makeReader((document.documentElement.lang||"en").slice(0,2),dbg&&function(t){dbg.textContent+=t+"\\n"}),on=false,LBL="🔊 Listen to this page";
var b=document.createElement("button");b.type="button";b.className="listen";b.textContent=LBL;h.after(b);if(dbg){b.after(dbg);[["Test 1: plain",function(){speechSynthesis.speak(new SpeechSynthesisUtterance("Hello, this is a test."))}],["Test 2: cancel first",function(){speechSynthesis.cancel();var u=new SpeechSynthesisUtterance("Hello, this is a test.");u.lang="en-US";speechSynthesis.speak(u)}],["Test 3: resume",function(){speechSynthesis.resume();var u=new SpeechSynthesisUtterance("Hello, this is a test.");speechSynthesis.speak(u);speechSynthesis.resume()}]].forEach(function(x){var t=document.createElement("button");t.type="button";t.className="listen";t.textContent=x[0];t.onclick=function(){var t0=Date.now(),U=window.SpeechSynthesisUtterance,orig=speechSynthesis.speak;speechSynthesis.speak=function(u){["start","end","error"].forEach(function(k){u.addEventListener(k,function(e){dbg.textContent+=x[0]+": "+k+(e.error?" "+e.error:"")+" after "+(Date.now()-t0)+" ms\\n"})});orig.call(speechSynthesis,u)};try{x[1]()}finally{speechSynthesis.speak=orig}};b.before(t)})}
function chk(){if(!on)b.hidden=!R.available()}chk();speechSynthesis.addEventListener&&speechSynthesis.addEventListener("voiceschanged",chk);
function stop(){R.stop();on=false;b.textContent=LBL}
b.onclick=function(){if(on){stop();return}
var parts=[].slice.call(m.querySelectorAll("h1,h2,h3,p,li,th,td")).filter(function(e){return!e.closest(".share,.crumbs,noscript,script")&&e!==b&&e.offsetParent!==null}).map(function(e){return e.textContent.trim()}).filter(Boolean);
on=true;b.textContent="■ Stop reading";
R.speak(parts,stop,function(){on=false;b.textContent="🔇 Your browser could not read aloud. Try another browser, or add a voice for this language in your system settings."})};
addEventListener("pagehide",function(){R.stop()})})()`;

// Share buttons: plain links to each network's own share page (no scripts or trackers from them),
// plus the phone's own share sheet and Copy link where the browser supports them.
const SHARE_JS = `document.querySelectorAll(".share").forEach(function(b){var u=b.dataset.url,t=b.dataset.title,n=b.querySelector(".sh-native"),c=b.querySelector(".sh-copy");if(navigator.share){n.hidden=false;n.addEventListener("click",function(){navigator.share({title:t,url:u}).catch(function(){})})}if(navigator.clipboard){c.hidden=false;c.addEventListener("click",function(){navigator.clipboard.writeText(u).then(function(){c.textContent="Link copied"})})}})`;
export function shareLinks(url, title) {
  const u = encodeURIComponent(url), t = encodeURIComponent(title);
  return [
    ["X", `https://x.com/intent/post?url=${u}&text=${t}`],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ["LinkedIn", `https://www.linkedin.com/sharing/share-offsite/?url=${u}`],
    ["Bluesky", `https://bsky.app/intent/compose?text=${encodeURIComponent(title + " " + url)}`],
    ["Reddit", `https://www.reddit.com/submit?url=${u}&title=${t}`],
    ["WhatsApp", `https://wa.me/?text=${encodeURIComponent(title + " " + url)}`],
  ];
}
function shareRow(url, title) {
  return `<aside class="share" aria-label="Share this page" data-url="${esc(url)}" data-title="${esc(title)}"><span>Share:</span>
<button type="button" class="sh-native" hidden>Share…</button>${shareLinks(url, title).map(([n, h]) => `<a href="${esc(h)}" translate="no">${n}</a>`).join("")}<a href="mailto:?subject=${encodeURIComponent(title)}&amp;body=${encodeURIComponent(url)}">Email</a><button type="button" class="sh-copy" hidden>Copy link</button></aside>`;
}

function page({ path, title, description, body, ld, app = false, priority = 0.6, share = true }) {
  const url = SITE + path;
  pages.push({ path, priority });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="Orbit Now">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#05070d">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/style.css?v=${V}">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
</head>
<body class="${app ? "app" : "doc"}">
<header class="top">
  <a class="brand" href="/" translate="no">Orbit <b>Now</b></a>
  <!--langs-->
  <button type="button" class="menu-btn" aria-expanded="false" aria-controls="mainnav" onclick="var o=this.parentNode.classList.toggle('open');this.setAttribute('aria-expanded',o)">☰ Menu</button>
  <nav id="mainnav">
    <a href="/">Live model</a>
    <a href="/solar-system/">Solar System</a>
    <a href="/satellites/">Satellites</a>
    <a href="/space-weather/">Space weather</a>
    <a href="/sky-tonight/">Sky tonight</a>
    <a href="/spacecraft/">Spacecraft</a>
    <a href="/stars/">Stars</a>
    <a href="/sources/">Sources</a>
    <a href="/about/">About</a>
  </nav>
</header>
${body}
${!app && share ? `<div class="doc-share">${shareRow(url, title.split(" | ")[0])}</div><script>${SHARE_JS}</script><script>${LISTEN_JS}</script>` : ""}
<script src="/err.js?v=${V}" defer></script>
${app ? `<script type="module" src="/app.js?v=${V}"></script>` : `<footer class="foot">Orbit Now ${V} · <a href="/tours/">Tours</a> · <a href="/quiz/">Quiz</a> · <a href="/scale/">Solar System to scale</a> · <a href="/teachers/">For teachers</a> · <a href="/events/">Sky events</a> · <a href="/changelog/">Changelog</a> · <a href="/sources/">Data sources</a> · Positions are computed for the moment you open the page.<br><button type="button" data-cookies translate="no">Cookies</button></footer>`}
<script src="/consent.js?v=${V}" defer></script>
<script>if("serviceWorker"in navigator)addEventListener("load",function(){navigator.serviceWorker.register("/sw.js").catch(function(){})})</script>
</body>
</html>
`;
}

// External links open in a new tab with nofollow (Vid, 20. 12., same as Mariborček and Ptujček)
const OWN = new URL(SITE).host;
function extLinks(html) {
  return html.replace(/<a\b[^>]*>/g, (tag) => {
    const m = tag.match(/\shref="(https?:\/\/[^"]*)"/i);
    if (!m) return tag;
    let host; try { host = new URL(m[1].replace(/&amp;/g, "&")).host; } catch { return tag; }
    if (host === OWN || host === "www." + OWN) return tag;
    const rel = new Set(((tag.match(/\srel="([^"]*)"/i) || [])[1] || "").split(/\s+/).filter(Boolean));
    rel.add("nofollow"); rel.add("noopener");
    return tag.replace(/\s(?:rel|target)="[^"]*"/gi, "").replace(/^<a\b/, `<a target="_blank" rel="${[...rel].join(" ")}"`);
  });
}

async function emit(path, html) {
  const file = join(OUT, path.endsWith("/") ? path + "index.html" : path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, extLinks(html));
}

const ORG = { "@type": "Organization", name: "Orbit Now", url: SITE + "/" };
// the author is named on the About page and in schema.org only, not in the footer (same as Mariborček)
const AUTHOR = { "@type": "Person", name: "Vid Košir", url: "https://kosir.pro", jobTitle: "Senior OpenShift and Kubernetes Platform Engineer",
  knowsAbout: ["OpenShift", "Kubernetes", "GitOps", "Argo CD", "Linux"], sameAs: ["https://www.linkedin.com/in/vidkosir/", "https://kosir.info", "https://github.com/vikozs"] };
const crumbs = (items) => ({ "@type": "BreadcrumbList", itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + path })) });

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp("web/static", OUT, { recursive: true });
await cp("web/style.css", join(OUT, "style.css"));
await esbuild({
  entryPoints: ["web/app.js", "web/i18n-rt.js"], bundle: true, minify: true, format: "esm", target: "es2022",
  outdir: OUT, define: { __VERSION__: JSON.stringify(V) }, legalComments: "none",
});

// Home: the 3D app, with real text for search engines and screen readers below it.
const bodyLinks = bodies.map((b) => `<li><a href="/solar-system/${b.slug}/">${esc(b.name)}</a>: ${esc(b.short)}</li>`).join("\n");
await emit("/", page({
  path: "/", priority: 1.0, app: true,
  title: "Orbit Now: the Solar System right now, in live 3D",
  description: "See where the Sun, the planets, Pluto and the Moon are at this moment, in an interactive 3D model. Speed up time, jump to any date and learn about each world.",
  ld: [{ "@context": "https://schema.org", "@type": "WebApplication", name: "Orbit Now", url: SITE + "/", applicationCategory: "EducationalApplication", operatingSystem: "Any (web browser)", offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" }, description: "A live 3D model of the Solar System computed for the current moment.", softwareVersion: V, publisher: ORG, author: AUTHOR, creator: AUTHOR }],
  body: `<main id="stage" aria-label="3D model of the Solar System"></main>
<section class="seo" id="about-model">
  <h1>The Solar System, right now</h1>
  <p>Orbit Now shows where the Sun, the eight planets, the dwarf planet Pluto and our Moon are at this very moment. Every position is calculated in your browser from the laws of planetary motion, accurate to about one arcminute, so the model is always live and never a recording.</p>
  <p>Drag to turn the view, scroll or pinch to zoom, and tap a world to learn about it. Use the time control to speed time up, run it backwards or jump to any date, from your birthday to the next century.</p>
  <h2>Worlds in the model</h2>
  <ul>${bodyLinks}</ul>
  <noscript><p>The 3D model needs JavaScript. The pages about each world above work without it.</p></noscript>
  <p><button type="button" data-cookies translate="no">Cookies</button></p>
</section>`,
}));

// One page per body
for (const b of bodies) {
  const rows = [];
  rows.push(["Type", b.kind[0].toUpperCase() + b.kind.slice(1)]);
  rows.push(["Mean radius", `${fmt(b.radius_km)} km`]);
  if (b.a_au) rows.push(["Average distance from the Sun", `${b.a_au} AU (${fmt(Math.round(b.a_au * 149.598))} million km)`]);
  if (b.period_days) rows.push(["One orbit around the Sun", b.period_days > 1000 ? `${(b.period_days / 365.25).toFixed(1)} Earth years` : `${b.period_days} Earth days`]);
  if (b.day) rows.push(["Length of a day", b.day]);
  if (b.moons) rows.push(["Known moons", b.moons]);
  for (const [k, v] of Object.entries(b.facts || {})) rows.push([k, v]);
  const others = bodies.filter((o) => o.slug !== b.slug).map((o) => `<a href="/solar-system/${o.slug}/">${esc(o.name)}</a>`).join(" · ");
  await emit(`/solar-system/${b.slug}/`, page({
    path: `/solar-system/${b.slug}/`, priority: 0.8,
    title: `Where is ${the(b)} right now? Live 3D position | Orbit Now`,
    description: `${b.short} See ${b.slug === "sun" ? "the Sun and the planets around it" : the(b)} in a live 3D model of the Solar System, with key facts and explanations.`,
    ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: `${b.name} in the live Solar System`, url: `${SITE}/solar-system/${b.slug}/`, about: { "@type": "Thing", name: b.name, sameAs: wikiUrl(b.wiki) }, publisher: ORG }, { "@context": "https://schema.org", ...crumbs([["Orbit Now", "/"], ["Solar System", "/solar-system/"], [b.name, `/solar-system/${b.slug}/`]]) }],
    body: `<main class="doc-main">
<nav class="crumbs"><a href="/">Orbit Now</a> › <a href="/solar-system/">Solar System</a> › ${esc(b.name)}</nav>
<h1>${esc(b.name)}</h1>
<p class="lead">${esc(b.short)}</p>
<p><a class="btn" href="/?focus=${b.slug}">See ${esc(the(b))} where it is right now</a></p>
<h2>Key facts</h2>
<table class="facts">${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>
<h2>In simple words</h2>
<p>${esc(b.school)}</p>
<h2>For sky watchers</h2>
<p>${esc(b.fan)}</p>
<p class="src">Physical data: <a href="https://nssdc.gsfc.nasa.gov/planetary/factsheet/" rel="nofollow noopener" target="_blank">NASA Planetary Fact Sheet</a>. More on <a href="${wikiUrl(b.wiki)}" rel="nofollow noopener" target="_blank">Wikipedia</a>.</p>
<h2>Other worlds</h2>
<p>${others}</p>
</main>`,
  }));
}

await emit("/solar-system/", page({
  path: "/solar-system/", priority: 0.9,
  title: "The Sun, the planets, Pluto and the Moon | Orbit Now",
  description: "Every world in the Orbit Now live model: the Sun, the eight planets, the dwarf planet Pluto and the Moon, with key facts, simple explanations and notes for sky watchers.",
  ld: [{ "@context": "https://schema.org", "@type": "CollectionPage", name: "Solar System", url: `${SITE}/solar-system/`, publisher: ORG }],
  body: `<main class="doc-main"><h1>Solar System</h1>
<p class="lead">Eleven worlds are in the live model today. Each page has key facts, an explanation in simple words and notes for sky watchers.</p>
<ul class="cards">${bodies.map((b) => `<li><a href="/solar-system/${b.slug}/"><span class="dot" style="background:${b.color}"></span><b>${esc(b.name)}</b><span>${esc(b.short)}</span></a></li>`).join("")}</ul></main>`,
}));

// Sources: every layer with its source, licence and how it is obtained.
const SOURCES = [
  ["Positions of the Sun, Moon, planets and Pluto", "Astronomy Engine by Don Cross", "https://github.com/cosinekitty/astronomy", "MIT licence", "Computed in your browser for the current moment (accuracy about 1 arcminute)"],
  ["Physical data (size, orbit, day length, moons)", "NASA Planetary Fact Sheet", "https://nssdc.gsfc.nasa.gov/planetary/factsheet/", "Public domain (U.S. Government work)", "Recorded at build time"],
  ["Descriptions", "Orbit Now, written for this site", "/about/", "Original text", "Written by hand"],
  ["Translations (Slovenian, German, French, Spanish, Italian)", "Orbit Now, translated for this site", "/about/", "Original text", "Written by hand; the browser's own voice reads pages aloud in the page's language"],
  ["Satellites (orbital elements of all active satellites)", "CelesTrak GP data", "https://celestrak.org/", "Free to use; credit CelesTrak", "Live: read by our server at most every 2 hours, positions computed in your browser"],
  ["Satellite positions and station passes", "satellite.js (SGP4)", "https://github.com/shashwatak/satellite-js", "MIT licence", "Computed in your browser"],
  ["Your approximate location (for passes)", "Cloudflare, from your connection", "https://developers.cloudflare.com/workers/runtime-apis/request/#incomingrequestcfproperties", "Not stored", "Live, city level; or your device's location if you allow it"],
  ["Kp index and 3-day forecast", "NOAA Space Weather Prediction Center", "https://www.swpc.noaa.gov/products/planetary-k-index", "Public domain (U.S. Government work)", "Live: read every 30 minutes"],
  ["Aurora oval (30-minute forecast)", "NOAA SWPC OVATION Prime", "https://www.swpc.noaa.gov/products/aurora-30-minute-forecast", "Public domain (U.S. Government work)", "Live: read every 30 minutes"],
  ["Solar flares", "NOAA SWPC, GOES X-ray sensors", "https://www.swpc.noaa.gov/products/goes-x-ray-flux", "Public domain (U.S. Government work)", "Live: read every hour"],
  ["Space weather notices", "NASA DONKI", "https://kauai.ccmc.gsfc.nasa.gov/DONKI/", "Public domain (NASA)", "Live: read every 3 hours"],
  ["Latest image of the Sun", "NASA Solar Dynamics Observatory (AIA 193 Å)", "https://sdo.gsfc.nasa.gov/", "Public domain (NASA)", "Live: refreshed every 30 minutes"],
  ["Upcoming launches and people in space", "The Space Devs, Launch Library 2", "https://thespacedevs.com/llapi", "Free API; credit The Space Devs", "Live: launches every 15 minutes, people in space every 6 hours"],
  ["Upcoming launches (backup)", "RocketLaunch.Live free API, next 5 launches", "https://www.rocketlaunch.live/", "Free API; credit RocketLaunch.Live", "Live: used when Launch Library 2 is busy"],
  ["People in space (backup)", "Open Notify", "http://open-notify.org/", "Free API", "Live: used when Launch Library 2 is busy; updated by hand, may lag"],
  ["Close approaches of asteroids and comets", "NASA JPL Small-Body Database", "https://ssd-api.jpl.nasa.gov/doc/cad.html", "Public domain (NASA/JPL)", "Live: read every 6 hours"],
  ["Fireballs", "NASA JPL CNEOS, data from U.S. Government sensors", "https://cneos.jpl.nasa.gov/fireballs/", "Public domain (NASA/JPL)", "Live: read every 6 hours"],
  ["Space news headlines", "Spaceflight News API", "https://www.spaceflightnewsapi.net/", "Free API; links to the original articles", "Live: read every hour"],
  ["Aurora where you are", "Orbit Now, rule of thumb from Kp and a dipole field model", "/space-weather/", "Original", "Computed in your browser (rough estimate)"],
  ["Star map: stars to magnitude 5.8, star names, constellation lines", "d3-celestial by Olaf Frohn, from the Hipparcos/XHIP catalogue", "https://github.com/ofrohn/d3-celestial", "BSD-3-Clause licence", "Recorded at build time; positions for your sky computed in your browser"],
  ["Cloud cover forecast", "Open-Meteo.com (national weather services' models)", "https://open-meteo.com/", "CC BY 4.0, free for non-commercial use", "Live: our server asks for your area (about 50 km) at most once an hour"],
  ["Rise and set times, twilight, Moon phase, eclipses, oppositions, seasons", "Astronomy Engine by Don Cross", "https://github.com/cosinekitty/astronomy", "MIT licence", "Computed in your browser (and at build time for the events page)"],
  ["Meteor shower peaks", "Orbit Now, from the International Meteor Organization's yearly calendar", "https://www.imo.net/", "Facts (dates and rates)", "Recorded; peak dates approximate (±1 day)"],
  ["Moons (Io, Europa, Ganymede, Callisto positions)", "Astronomy Engine by Don Cross", "https://github.com/cosinekitty/astronomy", "MIT licence", "Computed in your browser; other moons on illustrative circular orbits with real periods"],
  ["Spacecraft positions", "NASA JPL Horizons", "https://ssd.jpl.nasa.gov/horizons/", "Public domain (NASA/JPL)", "Live: read once a day for ±60 days, interpolated in your browser"],
  ["Comet orbits", "NASA JPL Small-Body Database", "https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html", "Public domain (NASA/JPL)", "Live: elements read once a day, positions computed in your browser"],
  ["Bright stars: distance, size, type", "Orbit Now, from published catalogue values (Hipparcos and Gaia parallaxes, interferometric sizes)", "/stars/", "Facts; original text", "Recorded (rounded values)"],
  ["Number of known exoplanets", "NASA Exoplanet Archive", "https://exoplanetarchive.ipac.caltech.edu/", "Free to use; credit NASA Exoplanet Archive", "Live: read once a day"],
  ["Surfaces of the planets and moons", "Orbit Now, painted in your browser", "/about/", "Original", "Artistic impressions in the right colours, not photographs"],
  ["Earth's coastlines", "Natural Earth via world-atlas", "https://www.naturalearthdata.com/", "Public domain (world-atlas: ISC licence)", "Recorded at build time"],
  ["Background stars in the 3D model", "d3-celestial by Olaf Frohn (Hipparcos/XHIP)", "https://github.com/ofrohn/d3-celestial", "BSD-3-Clause licence", "Recorded at build time"],
  ["3D graphics", "three.js", "https://threejs.org/", "MIT licence", "Library"],
];
await emit("/sources/", page({
  path: "/sources/", priority: 0.5,
  title: "Data sources and licences | Orbit Now",
  description: "Where every layer of Orbit Now comes from, under which licence, and whether it is live, computed in your browser or recorded at build time.",
  ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Data sources", url: `${SITE}/sources/`, publisher: ORG }],
  body: `<main class="doc-main"><h1>Data sources</h1>
<p class="lead">Each layer lists its source, its licence and how it reaches you: <b>live</b> (read from the source every few minutes), <b>computed</b> (calculated in your browser) or <b>recorded</b> (saved when the site is built).</p>
<table class="facts sources"><thead><tr><th>Layer</th><th>Source</th><th>Licence</th><th>How</th></tr></thead><tbody>
${SOURCES.map(([l, s, u, lic, how]) => `<tr><td>${esc(l)}</td><td><a href="${u}"${u.startsWith("http") ? ' rel="nofollow noopener" target="_blank"' : ""}>${esc(s)}</a></td><td>${esc(lic)}</td><td>${esc(how)}</td></tr>`).join("\n")}
</tbody></table>
<p>The current state of every live source is on the <a href="/status/">status page</a>.</p></main>`,
}));

await emit("/about/", page({
  path: "/about/", priority: 0.4,
  title: "About Orbit Now",
  description: "Orbit Now is an independent, free and ad-free live 3D model of the Solar System for curious people, classrooms and amateur astronomers, made by Vid Košir.",
  ld: [{ "@context": "https://schema.org", "@type": "AboutPage", name: "About Orbit Now", url: `${SITE}/about/`, publisher: ORG, author: AUTHOR, mainEntity: AUTHOR }],
  body: `<main class="doc-main"><h1>About Orbit Now</h1>
<p class="lead">Orbit Now is a live 3D model of the Solar System. It shows the sky as it is at this moment, computed from open data and open-source code.</p>
<h2>For whom</h2>
<p>It is made for three kinds of visitors, and you choose on your first visit: <b>curious</b> people who want a quick look, <b>learners</b> and classrooms who want things explained simply, and <b>astronomy fans</b> who want numbers such as distances, magnitudes and coordinates. You can switch at any time with the button at the top right of the model.</p>
<h2>How it works</h2>
<p>Positions are not downloaded: your browser calculates them with Astronomy Engine, so the model works for any date and keeps running offline once loaded. Distances and sizes are not to scale, or the planets would be invisible dots; the model uses a compressed scale and says so.</p>
<p>Every release compares these calculations with reference positions from NASA JPL Horizons for several dates and stops if any planet is off by more than one arcminute.</p>
<h2>Independent and free</h2>
<p>Orbit Now has no ads and no subscriptions. Visits are counted with Cloudflare Web Analytics, which uses no cookies and stores no personal data. It is not affiliated with NASA, ESA or any data provider. See <a href="/sources/">Data sources</a> for credits and licences.</p>
<h2 id="cookies">Recordings of visits, only if you allow them</h2>
<p>If you choose Allow in the notice about cookies, Microsoft Clarity records clicks, scrolling and movements on this site. They show us where a page is unclear. Clarity sets the cookies _clck (a year) and _clsk (a day), receives your IP address and data about your browser, and Microsoft may process them in the USA too. What you type is hidden. The legal basis is your consent. Without it, Clarity does not load at all. You can change your choice at any time under Cookies at the bottom of every page. It never runs in the quiz and on the page for teachers, or if you chose Learning on your first visit.</p>
<p><a href="https://privacy.microsoft.com/privacystatement">Microsoft’s privacy statement</a></p>
<p><button type="button" class="about-cookies" data-cookies translate="no">Cookies</button></p>
<p>If something on a page breaks, your browser sends us the error, the file and line, the path of the page and the kind of browser and device. This works without cookies, we do not store your IP address, and we delete the records after three months.</p>
<h2>Who made it</h2>
<section class="author">
<div class="author-head"><span class="avatar" aria-hidden="true">VK</span><div><p class="author-name">Vid Košir</p><p class="muted">Senior OpenShift and Kubernetes platform engineer, Slovenia</p></div></div>
<p>Vid Košir builds and runs OpenShift and Kubernetes platforms in regulated EU financial services: cluster architecture, GitOps with Argo CD, identity and access, storage and secrets, capacity planning and Linux fleet security.</p>
<p>Outside work, Vid writes open-source tools for Kubernetes and Linux and builds live models from open data: <a href="https://mariborcek.si/en/">Mariborček</a>, a live 3D model of Maribor, and <a href="https://ptujcek.si/en/">Ptujček</a>, the same for Ptuj, Slovenia's oldest town. Orbit Now is the third, for the sky above all of us.</p>
<ul class="author-links">
<li><a href="https://kosir.pro" target="_blank" rel="me noopener"><strong>kosir.pro</strong><span>Professional profile, projects and writing</span></a></li>
<li><a href="https://www.linkedin.com/in/vidkosir/" target="_blank" rel="me noopener"><strong>LinkedIn</strong><span>Career and contact</span></a></li>
</ul>
</section>
<h2>Suggestions and corrections</h2>
<p>Spotted a mistake or know a good open data source? Get in touch via <a href="https://www.linkedin.com/in/vidkosir/" target="_blank" rel="me noopener">LinkedIn</a> or <a href="https://kosir.pro" target="_blank" rel="me noopener">kosir.pro</a>.</p></main>`,
}));

await emit("/changelog/", page({
  path: "/changelog/", priority: 0.3,
  title: "Changelog | Orbit Now",
  description: "What changed in each version of Orbit Now, the live 3D model of the Solar System, newest first.",
  ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Changelog", url: `${SITE}/changelog/`, publisher: ORG }],
  body: `<main class="doc-main"><h1>Changelog</h1>
${changelog.map((e) => `<h2>${esc(e.version)} <small>${esc(e.date)}</small></h2><p>${esc(e.text)}</p>`).join("\n")}</main>`,
}));

await emit("/satellites/", page({
  path: "/satellites/", priority: 0.9,
  title: "Every active satellite around Earth, live in 3D | Orbit Now",
  description: "See thousands of active satellites around Earth right now: Starlink, OneWeb, GPS and Galileo, weather satellites and the space stations, positioned live in 3D.",
  ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Satellites around Earth", url: `${SITE}/satellites/`, publisher: ORG }],
  body: `<main class="doc-main"><h1>Satellites around Earth</h1>
<p class="lead">More than ten thousand working satellites circle Earth. Orbit Now shows every active one, coloured by what it does, in the position it has right now.</p>
<p><a class="btn" href="/?focus=earth">See the satellites live</a></p>
<h2>What you are looking at</h2>
<table class="facts"><thead><tr><th>Group</th><th>Typical height</th><th>What it does</th></tr></thead><tbody>
<tr><td>Space stations (ISS, Tiangong)</td><td>about 400 km</td><td>Homes and laboratories with astronauts on board</td></tr>
<tr><td>Starlink</td><td>about 340 to 570 km</td><td>Internet from space, thousands of satellites</td></tr>
<tr><td>OneWeb</td><td>about 1,200 km</td><td>Internet from space, in near-polar orbits</td></tr>
<tr><td>Navigation (GPS, Galileo, GLONASS, BeiDou)</td><td>about 19,000 to 23,000 km</td><td>Time signals that let your phone find its position</td></tr>
<tr><td>Weather</td><td>about 800 km or 35,786 km</td><td>Pictures of clouds and storms</td></tr>
<tr><td>Other</td><td>from 300 km to 36,000 km and more</td><td>TV, phone links, Earth photos, science, defence</td></tr>
</tbody></table>
<h2>In simple words</h2>
<p>The lower a satellite flies, the faster it must go to stay up. The space station circles Earth in about 90 minutes, while satellites 35,786 km up take exactly one day, so they seem to hang still above one spot. That is why satellite dishes can point in one fixed direction.</p>
<h2>For sky watchers</h2>
<p>Positions come from the latest CelesTrak general perturbations elements, propagated with SGP4 in your browser. Elements are refreshed every two hours. Heights in the model are exaggerated near Earth so the shells can be told apart; the numbers in the info panel are true values.</p>
<p class="src">Data: <a href="https://celestrak.org/" rel="nofollow noopener" target="_blank">CelesTrak</a>. See also <a href="/iss/">when you can see the space station</a>.</p></main>`,
}));

await emit("/iss/", page({
  path: "/iss/", priority: 0.9,
  title: "When can I see the ISS? Visible passes over you | Orbit Now",
  description: "Find out when the International Space Station and China's Tiangong station pass over you and can be seen with the naked eye, worked out for your location.",
  ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Visible passes of the space stations", url: `${SITE}/iss/`, about: { "@type": "Thing", name: "International Space Station", sameAs: "https://en.wikipedia.org/wiki/International_Space_Station" }, publisher: ORG }],
  body: `<main class="doc-main"><h1>When can I see the ISS?</h1>
<p class="lead">The International Space Station is often the brightest moving thing in the night sky. Orbit Now works out when it passes over you in the next three days, and which passes you can actually see.</p>
<p><a class="btn" href="/?passes=1">Show passes for my location</a></p>
<h2>How to spot it</h2>
<p>Look for a bright, steady light that glides across the sky in a few minutes without blinking. Planes blink and make noise; the station does neither. It fades when it moves into Earth's shadow.</p>
<h2>Why only at dusk and dawn</h2>
<p>The station shines because the Sun lights it. We can see it only when our sky is already dark but the station, 400 km up, is still in sunlight. That happens in the hours after sunset and before sunrise.</p>
<h2>How the times are worked out</h2>
<p>Your browser takes the latest orbital elements from CelesTrak and runs the SGP4 model for the next 72 hours. A pass counts when the station rises more than 10° above the horizon; it is marked visible when the station is sunlit and the Sun is more than 6° below your horizon. Your location is taken from your connection (city level) unless you choose to share your exact position; it is not stored.</p></main>`,
}));

await emit("/space-weather/", page({
  path: "/space-weather/", priority: 0.9,
  title: "Space weather now: Kp index, aurora forecast and solar flares | Orbit Now",
  description: "Live space weather in plain words: the Kp index and 3-day forecast, the aurora oval on a 3D globe, the latest solar flares and an image of the Sun from today.",
  ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Space weather", url: `${SITE}/space-weather/`, about: { "@type": "Thing", name: "Space weather", sameAs: "https://en.wikipedia.org/wiki/Space_weather" }, publisher: ORG }],
  body: `<main class="doc-main"><h1>Space weather</h1>
<p class="lead">The Sun does not only shine. It also blows a wind of charged particles and sometimes throws huge clouds of them into space. When they reach Earth, they shake its magnetic field and light up the sky with aurora.</p>
<p><a class="btn" href="/?focus=earth&amp;sw=1">See space weather now</a></p>
<h2>The Kp index</h2>
<table class="facts"><thead><tr><th>Kp</th><th>Meaning</th><th>Aurora reaches about</th></tr></thead><tbody>
<tr><td>0 to 2</td><td>Quiet</td><td>Arctic and Antarctic regions only</td></tr>
<tr><td>3 to 4</td><td>Unsettled to active</td><td>Northern Scandinavia, Iceland, Alaska, northern Canada</td></tr>
<tr><td>5 (G1)</td><td>Minor storm</td><td>Southern Scandinavia, Scotland, northern US states</td></tr>
<tr><td>6 to 7 (G2 to G3)</td><td>Moderate to strong storm</td><td>Northern Germany, Poland, England, central US</td></tr>
<tr><td>8 to 9 (G4 to G5)</td><td>Severe to extreme storm</td><td>Central and southern Europe, southern US, occasionally further</td></tr>
</tbody></table>
<p>The reach also depends on where you are relative to Earth's magnetic pole, which lies towards Canada, so North America sees aurora at lower latitudes than Europe or Asia.</p>
<h2>In simple words</h2>
<p>Kp goes from 0 to 9 and tells how strongly the Sun is shaking Earth's magnetic field over three hours. The bigger the number, the farther from the poles you can see the northern and southern lights.</p>
<h2>For sky watchers</h2>
<p>Orbit Now shows the planetary Kp (observed, estimated and NOAA's 3-day forecast), the OVATION Prime 30-minute aurora forecast on the globe, GOES X-ray flares of the last seven days and NASA DONKI notifications. The local aurora estimate uses a centred dipole and a simple rule (edge near 66.5° − 2.5 × Kp geomagnetic latitude); treat it as a hint.</p>
<p class="src">Data: <a href="https://www.swpc.noaa.gov/" rel="nofollow noopener" target="_blank">NOAA SWPC</a>, <a href="https://kauai.ccmc.gsfc.nasa.gov/DONKI/" rel="nofollow noopener" target="_blank">NASA DONKI</a>, <a href="https://sdo.gsfc.nasa.gov/" rel="nofollow noopener" target="_blank">NASA SDO</a>.</p></main>`,
}));

await emit("/launches/", page({
  path: "/launches/", priority: 0.9,
  title: "Next rocket launch: countdown and upcoming launches worldwide | Orbit Now",
  description: "A live countdown to the next rocket launch anywhere in the world, the list of upcoming launches with rocket, mission and launch site, and who is in space right now.",
  ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Upcoming rocket launches", url: `${SITE}/launches/`, publisher: ORG }],
  body: `<main class="doc-main"><h1>Upcoming rocket launches</h1>
<p class="lead">Rockets lift off somewhere in the world every few days. Orbit Now counts down to the next one and shows the launch sites as yellow dots on the globe.</p>
<p><a class="btn" href="/?focus=earth&amp;today=1">Show the countdown</a></p>
<h2>In simple words</h2>
<p>To stay in orbit, a rocket has to reach about 28,000 km/h sideways, not just go up. Launch times are a plan, not a promise: weather, technical checks or a boat in the danger zone can delay a launch by minutes or days.</p>
<h2>For sky watchers</h2>
<p>Times are the NET (no earlier than) from Launch Library 2 by The Space Devs, refreshed every 15 minutes, with the provider, launch site, target orbit and status. Webcast links appear when the provider publishes one.</p>
<h2>People in space</h2>
<p>The same source lists everyone who is in space right now, usually on the International Space Station and China's Tiangong station.</p>
<p class="src">Data: <a href="https://thespacedevs.com/" rel="nofollow noopener" target="_blank">The Space Devs</a>.</p></main>`,
}));

await emit("/asteroids/", page({
  path: "/asteroids/", priority: 0.9,
  title: "Asteroids passing close to Earth this month | Orbit Now",
  description: "Which asteroids pass close to Earth in the next 60 days, how close in Moon distances, how big they are, and the latest fireballs seen in Earth's atmosphere.",
  ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Close approaches of asteroids", url: `${SITE}/asteroids/`, about: { "@type": "Thing", name: "Near-Earth object", sameAs: "https://en.wikipedia.org/wiki/Near-Earth_object" }, publisher: ORG }],
  body: `<main class="doc-main"><h1>Asteroids close to Earth</h1>
<p class="lead">Every week some small asteroids pass between Earth and the Moon or a little farther out. Astronomers find and track them, and Orbit Now lists every known pass closer than about 20 Moon distances in the next 60 days.</p>
<p><a class="btn" href="/?today=1">Show close approaches</a></p>
<h2>In simple words</h2>
<p>A lunar distance (LD) is how far the Moon is, about 384,400 km. An asteroid passing at 5 LD is five times farther than the Moon. Most of these rocks are the size of a bus or a house; a close pass is not a danger.</p>
<h2>For sky watchers</h2>
<p>Close approaches come from the JPL Small-Body Database (0.05 au limit). When no measured diameter exists, the size range is estimated from the absolute magnitude H for albedos between 0.05 and 0.25. Fireballs are bright meteors detected by U.S. Government sensors, reported by CNEOS with their location, height and energy.</p>
<p class="src">Data: <a href="https://ssd-api.jpl.nasa.gov/" rel="nofollow noopener" target="_blank">NASA JPL SSD/CNEOS</a>.</p></main>`,
}));

await emit("/status/", page({
  path: "/status/", priority: 0.2,
  title: "Status of live data sources | Orbit Now",
  description: "Whether each live data source of Orbit Now is up to date: when it was last read, how old the data is and the last error, if any.",
  ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Status", url: `${SITE}/status/`, publisher: ORG }],
  body: `<main class="doc-main"><h1>Status of live sources</h1>
<p class="lead">Our server reads each live source on a schedule and keeps a copy, so the sources are never overloaded. This page shows how fresh each copy is.</p>
<table class="facts"><thead><tr><th>Source</th><th>Last read</th><th>State</th></tr></thead><tbody id="st"><tr><td colspan="3">Loading…</td></tr></tbody></table>
<script>
fetch("/api/health").then(function (r) { return r.json(); }).then(function (j) {
  var tb = document.getElementById("st"); tb.textContent = "";
  j.sources.forEach(function (s) {
    var tr = document.createElement("tr");
    [s.name + " (" + s.source + ")", s.at ? new Date(s.at).toLocaleString() + " (" + s.ageMin + " min ago)" : "not yet", s.ok ? "OK" : (s.lastError ? "Error " + s.lastError.status : "Waiting")].forEach(function (t) { var td = document.createElement("td"); td.textContent = t; tr.appendChild(td); });
    tb.appendChild(tr);
  });
}).catch(function () { document.getElementById("st").textContent = "Status is not available."; });
</script></main>`,
}));

// ---- 0.6: moons, spacecraft and comets, nearby stars ----
{
  const { moons, note } = JSON.parse(await readFile("content/moons.json", "utf8"));
  const craft = JSON.parse(await readFile("content/spacecraft.json", "utf8"));
  const planetName = (slug) => bodies.find((b) => b.slug === slug)?.name || slug;
  await emit("/solar-system/moons/", page({
    path: "/solar-system/moons/", priority: 0.7,
    title: "Moons of the Solar System: Io, Europa, Titan and more | Orbit Now",
    description: "Ten remarkable moons beyond our own: Jupiter's volcanic Io and ocean world Europa, Saturn's Titan and Enceladus, Mars's tiny Phobos and Deimos, Neptune's Triton and Pluto's Charon.",
    ld: [{ "@context": "https://schema.org", "@type": "CollectionPage", name: "Moons of the Solar System", url: `${SITE}/solar-system/moons/`, publisher: ORG,
      hasPart: moons.map((m) => ({ "@type": "Thing", name: m.name, sameAs: wikiUrl(m.wiki) })) }],
    body: `<main class="doc-main"><h1>Moons of the Solar System</h1>
<p class="lead">More than 400 moons circle the planets and dwarf planets. Some are bigger than Mercury, some hide oceans under their ice, and one has lakes of liquid methane. Zoom in on a planet in the <a href="/">live model</a> to see its moons move.</p>
<p class="muted">${esc(note)}</p>
${moons.map((m) => `<section id="${m.slug}"><h2><span class="dot" style="background:${m.color}"></span>${esc(m.name)} <small>moon of ${esc(planetName(m.planet))}</small></h2>
<p><b>${esc(m.short)}</b></p><p>${esc(m.school)}</p><p class="muted">${esc(m.fan)}</p>
<table class="facts"><tbody><tr><th>Width</th><td>${fmt(Math.round(m.radius_km * 2))} km</td></tr><tr><th>Distance from ${esc(planetName(m.planet))}</th><td>${fmt(m.a_km)} km</td></tr><tr><th>Once around</th><td>${Math.abs(m.period_days)} days${m.period_days < 0 ? " (backwards)" : ""}</td></tr></tbody></table>
<p><a href="/?focus=moon:${m.slug}">See ${esc(m.name)} in the live model</a></p></section>`).join("\n")}</main>`,
  }));

  await emit("/spacecraft/", page({
    path: "/spacecraft/", priority: 0.8,
    title: "Where are Voyager 1, New Horizons and other spacecraft now? | Orbit Now",
    description: "Live positions of 13 spacecraft exploring the Solar System, from Parker Solar Probe near the Sun to Voyager 1 in interstellar space, plus famous comets on their orbits.",
    ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Spacecraft and comets", url: `${SITE}/spacecraft/`, publisher: ORG }],
    body: `<main class="doc-main"><h1>Spacecraft and comets</h1>
<p class="lead">Robots built on Earth are spread across the whole Solar System. Some fly close to the Sun, some orbit Jupiter, and the two Voyagers have left the Sun's bubble altogether. Open the <a href="/">live model</a> to see where each one is today and how far its radio signals travel.</p>
<p><a class="btn" href="/?focus=craft:-31">Find Voyager 1 now</a></p>
<h2>Spacecraft in the model</h2>
<table class="facts"><thead><tr><th>Spacecraft</th><th>Launched</th><th>What it does</th></tr></thead><tbody>
${craft.probes.map((p) => `<tr><td><a href="/?focus=craft:${p.id}">${esc(p.name)}</a></td><td>${esc(p.launched)} · ${esc(p.agency)}</td><td>${esc(p.about)}</td></tr>`).join("")}
</tbody></table>
<p class="muted">Positions come from NASA JPL Horizons once a day, for two months back and two months ahead. Outside that window a spacecraft is hidden.</p>
<h2 id="comets">Comets</h2>
<p>Comets are icy leftovers from the birth of the planets. Their long, stretched orbits bring them close to the Sun, where the ice turns to gas and blows out a tail that always points away from the Sun.</p>
<table class="facts"><thead><tr><th>Comet</th><th>Why it is famous</th></tr></thead><tbody>
${craft.comets.map((c) => `<tr><td><a href="/?focus=comet:${c.des}">${esc(c.name)}</a></td><td>${esc(c.about)}</td></tr>`).join("")}
</tbody></table>
<p class="muted">Orbits from the JPL Small-Body Database, refreshed daily. The model moves each comet along a simple two-body orbit, so dates far from today are approximate.</p></main>`,
  }));

  // nearest stars (distances in light years, rounded; well-established values)
  const STARS = [
    ["Proxima Centauri", 4.24, "Red dwarf", "The closest star to the Sun. It has at least two known planets, one of them in the zone where water could be liquid."],
    ["Alpha Centauri A and B", 4.37, "Sun-like pair", "Two stars a lot like our Sun, orbiting each other. Together with Proxima they form the nearest star system."],
    ["Barnard's Star", 5.96, "Red dwarf", "Moves across our sky faster than any other star. Several small planets have been found around it."],
    ["Wolf 359", 7.86, "Red dwarf", "A faint, small star, far too dim to see without a telescope."],
    ["Lalande 21185", 8.31, "Red dwarf", "The brightest red dwarf in the northern sky, but still invisible to the naked eye."],
    ["Sirius A and B", 8.6, "White star and white dwarf", "Sirius A is the brightest star in the night sky. Its companion is a white dwarf, the leftover core of a dead star."],
    ["Epsilon Eridani", 10.5, "Orange dwarf", "A young star with a dusty disc and at least one giant planet."],
    ["Tau Ceti", 11.9, "Sun-like star", "One of the nearest stars like our Sun that you can see without a telescope."],
  ];
  await emit("/nearby-stars/", page({
    path: "/nearby-stars/", priority: 0.7,
    title: "Our nearest stars and how many exoplanets we know | Orbit Now",
    description: "The stars closest to the Sun, from Proxima Centauri at 4.24 light years to Tau Ceti, and the live count of planets found around other stars.",
    ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Nearby stars and exoplanets", url: `${SITE}/nearby-stars/`, publisher: ORG }],
    body: `<main class="doc-main"><h1>Our nearest stars</h1>
<p class="lead">The Sun is one star among hundreds of billions in our galaxy. Even the closest of the others is so far away that its light takes more than four years to reach us. Voyager 1, our fastest-travelling far probe, would need about 75,000 years to get there.</p>
<p class="big" id="exo">Planets known around other stars: <b>loading…</b></p>
<table class="facts"><thead><tr><th>Star</th><th>Distance</th><th>Kind</th><th>Good to know</th></tr></thead><tbody>
${STARS.map(([n, d, k, t]) => `<tr><td>${esc(n)}</td><td>${d} light years</td><td>${esc(k)}</td><td>${esc(t)}</td></tr>`).join("")}
</tbody></table>
<h2>What is a light year?</h2>
<p>A light year is how far light travels in one year: about 9.46 trillion kilometres. Light from the Sun reaches Earth in about 8 minutes and Voyager 1 in under a day, but it needs 4.24 years to get to Proxima Centauri.</p>
<h2>How we find planets around other stars</h2>
<p>Most exoplanets are too faint to see directly. We find them because they dim their star a tiny bit when they pass in front of it, or because they make their star wobble. The count above comes from the NASA Exoplanet Archive and is updated daily.</p>
<script>fetch("/api/exoplanets").then(function(r){return r.json()}).then(function(j){var n=j&&j[0]&&j[0].n;if(n)document.querySelector("#exo b").textContent=Number(n).toLocaleString(document.documentElement.lang)}).catch(function(){document.querySelector("#exo b").textContent="more than 6,000"})</script></main>`,
  }));
}

// ---- bright stars ----
{
  const { stars, note } = JSON.parse(await readFile("content/stars.json", "utf8"));
  const slug = (n) => n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const year = new Date().getUTCFullYear();
  const left = (ly) => (ly < 50 ? `${year - Math.round(ly)}` : `around ${Math.round((year - ly) / 10) * 10 < 0 ? `${-Math.round((year - ly) / 10) * 10} BC` : `the year ${Math.round((year - ly) / 10) * 10}`}`);
  const fanLine = (s) => `Spectral type ${s.spec}, apparent magnitude ${s.mag}, radius about ${fmt(s.r)} times the Sun's, distance ${fmt(s.ly)} light years (${fmt(Math.round(s.ly / 3.2616 * 10) / 10)} parsecs). In the constellation ${s.con}.`;
  await emit("/stars/", page({
    path: "/stars/", priority: 0.8,
    title: "The brightest stars in the night sky | Orbit Now",
    description: "Sirius, Vega, Betelgeuse, Polaris and the other brightest stars: how far away they are, how big, what kind of star each one is and when their light left them.",
    ld: [{ "@context": "https://schema.org", "@type": "CollectionPage", name: "The brightest stars", url: `${SITE}/stars/`, publisher: ORG }],
    body: `<main class="doc-main"><h1>The brightest stars</h1>
<p class="lead">Every star you see is a sun, many of them far bigger than ours. Some are so close that their light left them only a few years ago; others shine across thousands of years. Tap a star on the <a href="/?sky=1">sky map</a> to find out which one it is.</p>
<table class="facts"><thead><tr><th>Star</th><th>Distance</th><th>What it is</th><th>Size (Sun = 1)</th></tr></thead><tbody>
${stars.map((s) => `<tr><td><a href="/stars/${slug(s.name)}/">${esc(s.name)}</a><br><small>${esc(s.con)}</small></td><td>${fmt(s.ly)} light years</td><td>${esc(s.kind)}</td><td>${fmt(s.r)}</td></tr>`).join("")}
</tbody></table>
<p class="muted">${esc(note)} See also <a href="/nearby-stars/">our nearest stars</a>.</p></main>`,
  }));
  for (const s of stars) {
    const sl = slug(s.name);
    await emit(`/stars/${sl}/`, page({
      path: `/stars/${sl}/`, priority: 0.6,
      title: `${s.name}: distance, size and facts | Orbit Now`,
      description: `${s.name} is a ${s.kind} in ${s.con}, ${fmt(s.ly)} light years away. ${s.about}`.slice(0, 300),
      ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: s.name, url: `${SITE}/stars/${sl}/`, about: { "@type": "Thing", name: s.name }, publisher: ORG },
        { "@context": "https://schema.org", ...crumbs([["Orbit Now", "/"], ["Stars", "/stars/"], [s.name, `/stars/${sl}/`]]) }],
      body: `<main class="doc-main"><p class="crumbs"><a href="/stars/">Stars</a> ›</p><h1>${esc(s.name)}</h1>
<p class="lead">${esc(s.about)}</p>
<p>${esc(s.school)}</p>
<table class="facts"><tbody>
<tr><th>What it is</th><td>${esc(s.kind)}</td></tr>
<tr><th>Constellation</th><td>${esc(s.con)}</td></tr>
<tr><th>Distance</th><td>${fmt(s.ly)} light years</td></tr>
<tr><th>The light you see tonight left it</th><td>${left(s.ly)}</td></tr>
<tr><th>Size</th><td>about ${fmt(s.r)} times as wide as the Sun</td></tr>
<tr><th>Brightness (magnitude)</th><td>${s.mag}</td></tr>
</tbody></table>
<p class="muted">${esc(fanLine(s))}</p>
<p><a class="btn" href="/?sky=1">Find it on tonight's sky map</a></p></main>`,
    }));
  }
}

// ---- 0.7: tours, quiz, scale model, teachers ----
{
  const { tours } = JSON.parse(await readFile("content/tours.json", "utf8"));
  const quiz = JSON.parse(await readFile("content/quiz.json", "utf8"));
  await emit("/tours/", page({
    path: "/tours/", priority: 0.7,
    title: "Guided tours of the Solar System | Orbit Now",
    description: "Short guided tours in the live 3D model: the planets one by one, the dance of Jupiter's moons, a year in 30 seconds, our spacecraft and the great eclipse of 2027.",
    ld: [{ "@context": "https://schema.org", "@type": "ItemList", name: "Guided tours", url: `${SITE}/tours/`, itemListElement: tours.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.title, url: `${SITE}/?tour=${t.id}` })) }],
    body: `<main class="doc-main"><h1>Guided tours</h1>
<p class="lead">Let the model show you around. Each tour is a few short stops; the text matches the level you chose (quick look, learning or astronomy fan). With voice, your device reads every stop aloud and the tour plays by itself, like a short lesson.</p>
${tours.map((t) => `<section id="${t.id}"><h2>${esc(t.title)}</h2><p>${esc(t.intro)} About ${t.minutes} minutes, ${t.steps.length} stops.</p>
<ol>${t.steps.map((st) => `<li>${esc(st.learn)}</li>`).join("")}</ol>
<p><a class="btn" href="/?tour=${t.id}&amp;voice=1">Start with voice</a> <a class="btn ghost" href="/?tour=${t.id}">Start without voice</a></p></section>`).join("\n")}</main>`,
  }));

  await emit("/quiz/", page({
    path: "/quiz/", priority: 0.7,
    title: "Space quiz: how well do you know the Solar System? | Orbit Now",
    description: "A free space quiz in three levels: easy for everyone, medium for school and hard for astronomy fans. Ten questions about planets, moons, stars, eclipses and spacecraft.",
    ld: [{ "@context": "https://schema.org", "@type": "Quiz", name: "Space quiz", url: `${SITE}/quiz/`, educationalLevel: Object.values(quiz.levels), about: { "@type": "Thing", name: "Solar System" }, publisher: ORG }],
    body: `<main class="doc-main"><h1>Space quiz</h1>
<p class="lead">Ten questions about planets, moons, stars and spacecraft. Pick a level and see how far you get. Every answer comes with a short explanation.</p>
<div class="seg quizlv">${Object.entries(quiz.levels).map(([k, v], i) => `<button type="button" data-l="${k}" aria-pressed="${i === 0}">${esc(v)}</button>`).join("")}</div>
<div id="quiz"><noscript><p>The quiz needs JavaScript. Here is the first question of each level:</p></noscript></div>
${Object.keys(quiz.levels).map((l) => { const q = quiz.questions.find((x) => x.l === l); return `<noscript><p><b>${esc(q.q)}</b> ${esc(q.e)}</p></noscript>`; }).join("")}
<script>
var Q=${JSON.stringify(quiz.questions).replace(/</g, "\\u003c")};
var box=document.getElementById("quiz"),lv="easy",set=[],n=0,score=0;
function shuf(a){a=a.slice();for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=a[i];a[i]=a[j];a[j]=t}return a}
function start(){set=shuf(Q.filter(function(q){return q.l===lv})).slice(0,10);n=0;score=0;show()}
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function show(){box.textContent="";if(n>=set.length){var p=el("p","big","You scored "+score+" out of "+set.length+"!");box.appendChild(p);box.appendChild(el("p",null,score>=8?"Brilliant, you know your way around space.":score>=5?"Well done. Try the guided tours to learn even more.":"Every astronaut starts somewhere. Explore the live model and try again."));var b=el("button","btn","Play again");b.type="button";b.onclick=start;box.appendChild(b);return}
var q=set[n];box.appendChild(el("p","muted","Question "+(n+1)+" of "+set.length));box.appendChild(el("h2",null,q.q));var ul=el("div","qopts");
q.o.forEach(function(o,i){var b=el("button",null,o);b.type="button";b.onclick=function(){if(ul.dataset.done)return;ul.dataset.done=1;if(i===q.a){score++;b.className="ok"}else{b.className="no";ul.children[q.a].className="ok"}box.appendChild(el("p",null,(i===q.a?"Correct! ":"Not quite. ")+q.e));var nx=el("button","btn",n===set.length-1?"See my score":"Next question");nx.type="button";nx.onclick=function(){n++;show()};box.appendChild(nx);nx.focus()};ul.appendChild(b)});box.appendChild(ul)}
document.querySelectorAll(".quizlv button").forEach(function(b){b.onclick=function(){document.querySelectorAll(".quizlv button").forEach(function(x){x.setAttribute("aria-pressed",x===b)});lv=b.dataset.l;start()}});
start();
</script></main>`,
  }));

  // true-scale model: diameters and distances of the planets if the Sun were a ball of a given size
  const SUN_D = 1392700, AU = 149597870.7;
  const planets = bodies.filter((b) => b.slug !== "sun" && b.slug !== "moon");
  const mm = (x) => (x < 10 ? `${(Math.round(x * 10) / 10).toLocaleString("en-US")} mm` : x < 1000 ? `${(Math.round(x / 10 * 10) / 10).toLocaleString("en-US")} cm` : `${(Math.round(x / 1000 * 100) / 100).toLocaleString("en-US")} m`);
  const mtr = (x) => (x < 1000 ? `${Math.round(x).toLocaleString("en-US")} m` : `${(Math.round(x / 100) / 10).toLocaleString("en-US")} km`);
  const scaleRows = (sunMm) => planets.map((b) => { const k = sunMm / SUN_D; return [b.name, mm(b.radius_km * 2 * k), mtr((b.a_au * AU * k) / 1000)]; });
  await emit("/scale/", page({
    path: "/scale/", priority: 0.7,
    title: "The Solar System to scale: if the Sun were a football | Orbit Now",
    description: "How big and how far apart the planets really are: if the Sun were a 22 cm football, Earth would be a 2 mm peppercorn 24 metres away and Neptune would be 700 metres away.",
    ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "The Solar System to scale", url: `${SITE}/scale/`, publisher: ORG, educationalUse: "demonstration" }],
    body: `<main class="doc-main"><h1>The Solar System to scale</h1>
<p class="lead">Pictures of the Solar System, including our live model, squeeze the distances so that everything fits on a screen. In reality space is mostly empty. Choose how big the Sun should be and see where everything else would go.</p>
<p><label>Make the Sun as big as <select id="sun"><option value="220">a football (22 cm)</option><option value="120">a grapefruit (12 cm)</option><option value="600">a beach ball (60 cm)</option><option value="1750">a grown-up (1.75 m tall)</option></select></label></p>
<table class="facts"><thead><tr><th>Planet</th><th>Size</th><th>Distance from the Sun</th></tr></thead><tbody id="rows">
${scaleRows(220).map(([n, d, a]) => `<tr><td>${n}</td><td>${d}</td><td>${a}</td></tr>`).join("")}
</tbody></table>
<p id="star">On this scale the nearest star, Proxima Centauri, would be about ${mtr(4.24 * 9.4607e12 * (220 / SUN_D) / 1000)} away.</p>
<h2>Try it outside</h2>
<p>Take a football and a few grains of rice and pepper to a long street or a park. Put the ball down, walk out the distances in the table and drop the 'planets'. By Earth, the ball already looks small; by Neptune you will need to be told which way to look.</p>
<p>In the <a href="/">live model</a>, switch <b>Distances</b> to <i>true ratios</i> to see the orbits with real proportions (the worlds themselves stay enlarged).</p>
<script>
var P=${JSON.stringify(planets.map((b) => [b.name, b.radius_km * 2, b.a_au]))},S=${SUN_D},A=${AU};
function mm(x){return x<10?(Math.round(x*10)/10).toLocaleString(document.documentElement.lang)+" mm":x<1000?(Math.round(x)/10).toLocaleString(document.documentElement.lang)+" cm":(Math.round(x/10)/100).toLocaleString(document.documentElement.lang)+" m"}
function mt(x){return x<1000?Math.round(x).toLocaleString(document.documentElement.lang)+" m":(Math.round(x/100)/10).toLocaleString(document.documentElement.lang)+" km"}
document.getElementById("sun").onchange=function(){var s=Number(this.value),k=s/S,tb=document.getElementById("rows");tb.textContent="";P.forEach(function(p){var tr=document.createElement("tr");[p[0],mm(p[1]*k),mt(p[2]*A*k/1000)].forEach(function(t){var td=document.createElement("td");td.textContent=t;tr.appendChild(td)});tb.appendChild(tr)});document.getElementById("star").textContent="On this scale the nearest star, Proxima Centauri, would be about "+mt(4.24*9.4607e12*k/1000)+" away."};
</script></main>`,
  }));

  await emit("/teachers/", page({
    path: "/teachers/", priority: 0.7,
    title: "Orbit Now for teachers: free live Solar System for the classroom | Orbit Now",
    description: "How to use Orbit Now in class: lesson ideas for ages 7 to 18 with direct links into the live 3D model, sky map, quiz and scale model. Free, no sign-up, no ads.",
    ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Orbit Now for teachers", url: `${SITE}/teachers/`, audience: { "@type": "EducationalAudience", educationalRole: "teacher" }, publisher: ORG }],
    body: `<main class="doc-main"><h1>Orbit Now for teachers</h1>
<p class="lead">Orbit Now is free, has no ads and needs no accounts, so it works on a classroom projector, on school tablets and at home. Choose <b>Learning</b> when the model asks what brings you here: every explanation is then written for pupils.</p>
<h2>Lesson ideas</h2>
<h3>Ages 7 to 11: our place in space</h3>
<ul><li>Take the <a href="/?tour=planets&amp;voice=1">grand tour of the planets</a> together and let pupils guess each planet's size before you get there.</li>
<li>Build the <a href="/scale/">Solar System to scale</a> in the playground with a football and some peppercorns.</li>
<li>Try the <a href="/quiz/">easy quiz</a> in teams.</li></ul>
<h3>Ages 11 to 14: day, year and seasons</h3>
<ul><li>Run <a href="/?tour=earth-year&amp;voice=1">a year in 30 seconds</a> and ask why Mercury laps Earth.</li>
<li>Open <a href="/?focus=earth">Earth</a>, set the speed to one hour per second and watch day and night move across the continents.</li>
<li>Use the <a href="/events/">sky events calendar</a> to explain the phases of the Moon and the seasons.</li></ul>
<h3>Ages 14 to 18: gravity, orbits and real data</h3>
<ul><li>Compare orbital periods and distances on the <a href="/solar-system/">planet pages</a> and test Kepler's third law.</li>
<li>Follow <a href="/spacecraft/">spacecraft</a> and work out radio delay times from their distance.</li>
<li>Read the live <a href="/space-weather/">Kp index</a> and predict where aurora could be seen tonight.</li>
<li>Watch <a href="/?tour=jupiter-moons&amp;voice=1">Jupiter's moons</a> and discover the 1:2:4 resonance.</li></ul>
<h2>Lessons with voice</h2>
<p>Every guided tour can read itself aloud and move on by itself, so it works as a short narrated lesson on the projector: open <a href="/tours/">Tours</a> and choose <b>Start with voice</b>. Every page on this site also has a <b>Listen</b> button that reads it aloud, which helps younger pupils and anyone who prefers listening. The voice comes from the pupil's own device, so nothing is recorded or sent anywhere.</p>
<h2>Homework that looks up</h2>
<p>Send pupils to the <a href="/sky-tonight/">sky tonight</a> page: it shows what is above their own home this evening, whether it will be cloudy and where to find the planets. Ask them to find one planet and one named star.</p>
<h2>Good to know</h2>
<ul><li>Every view can be shared: use the Share button to send pupils a link that opens the model at the same object and time.</li>
<li>To put the live model on your class or school website, open Share and choose <b>Embed on your website</b>.</li>
<li>All data sources and licences are listed on the <a href="/sources/">sources page</a>; positions are computed, never made up.</li>
<li>The model shows sizes and distances enlarged so everything is visible. Talk about this with the <a href="/scale/">scale model</a>.</li></ul></main>`,
  }));
}

await mkdir(join(OUT, "data"), { recursive: true });
await writeFile(join(OUT, "data", "sky.json"), JSON.stringify(skyData()));
await writeFile(join(OUT, "data", "land.json"), JSON.stringify(landData()));

await emit("/sky-tonight/", page({
  path: "/sky-tonight/", priority: 0.9,
  title: "Sky tonight: star map, planets and clouds for your location | Orbit Now",
  description: "What is in your sky tonight: a live star map for where you are, which planets are up, Moon phase, darkness times, the cloud forecast and the next sky events.",
  ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Sky tonight", url: `${SITE}/sky-tonight/`, about: { "@type": "Thing", name: "Night sky", sameAs: "https://en.wikipedia.org/wiki/Night_sky" }, publisher: ORG }],
  body: `<main class="doc-main"><h1>Sky tonight</h1>
<p class="lead">Step outside, look up and know what you are seeing. Orbit Now draws the sky above your location for any hour tonight: the bright stars and their constellations, the planets, the Moon and its phase.</p>
<p><a class="btn" href="/?sky=1">Open my sky map</a></p>
<h2>What you get</h2>
<ul><li><b>A star map</b> of the whole sky above you. The centre is straight up and the edge is the horizon. Tap a dot to see its name.</li>
<li><b>Clouds</b>: the cloud cover forecast for the next 12 hours, so you know if it is worth going out.</li>
<li><b>Tonight</b>: sunset, when the sky becomes fully dark, sunrise, and when the Moon rises and sets.</li>
<li><b>Planets</b>: which planets are up now, where to look and when they rise and set.</li>
<li><b>Coming up</b>: Moon phases, eclipses, meteor showers and other <a href="/events/">sky events</a>.</li></ul>
<h2>Tips for stargazing</h2>
<p>Go somewhere away from street lights and give your eyes 15 to 20 minutes to get used to the dark. Use a red light instead of a white one. A bright Moon hides faint stars, so the nights around New Moon are the best. Planets do not twinkle as much as stars and stay close to the line the Sun and Moon follow across the sky.</p>
<h2>How the map is made</h2>
<p>Star positions come from the Hipparcos satellite catalogue, prepared by the open-source d3-celestial project. Your browser turns them into directions in your sky for the time you choose, correcting for the slow wobble of Earth's axis. The Sun, Moon and planets are computed with Astronomy Engine, including the bending of light near the horizon. Your location comes from your connection (city level) unless you choose to share your exact position, and it is not stored.</p></main>`,
}));

{
  const from = new Date(), ev = skyEvents(from, 366);
  const byMonth = new Map();
  for (const e of ev) {
    const k = e.at.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
    if (!byMonth.has(k)) byMonth.set(k, []);
    byMonth.get(k).push(e);
  }
  const when = (e) => e.at.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) + (e.kind === "meteors" ? "" : " " + e.at.toISOString().slice(11, 16) + " UTC");
  const big = ev.filter((e) => e.kind === "eclipse" || e.kind === "meteors" || (e.kind === "planet" && /opposition/.test(e.title)));
  const evSlug = (e) => `${e.at.toISOString().slice(0, 10)}-${e.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  const evPath = (e) => `/events/${evSlug(e)}/`;
  // one page per highlight: searchable ("Perseids 2027", "solar eclipse August 2027") with a live countdown;
  // pages stay for a year after the event so shared links keep working
  const isBig = (e) => e.kind === "eclipse" || e.kind === "meteors" || (e.kind === "planet" && /opposition/.test(e.title));
  const pageEv = skyEvents(new Date(+from - 365 * 864e5), 365).filter(isBig).concat(big);
  for (const e of pageEv) {
    const y = e.at.getUTCFullYear();
    const dateTxt = e.at.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    const focus = e.kind === "eclipse" ? (/lunar/.test(e.title) ? "moon" : "earth") : e.kind === "planet" ? e.title.split(" ")[0].toLowerCase() : "earth";
    const tips = e.kind === "meteors"
      ? "<p>Go somewhere dark after midnight, let your eyes adjust for 20 minutes and look about halfway up the sky in any direction. No telescope needed; a reclining chair helps. A bright Moon will hide the fainter meteors.</p>"
      : /solar eclipse/i.test(e.title) && !/^total/i.test(e.title) ? "<p><b>Never look at the Sun without certified eclipse glasses</b> (ISO 12312-2) at any moment of this eclipse. The Sun is never fully covered, so there is no safe moment to look without them. Ordinary sunglasses are not safe.</p>"
      : /solar eclipse/i.test(e.title) ? "<p><b>Never look at the Sun without certified eclipse glasses</b> (ISO 12312-2), not even when most of it is covered. Ordinary sunglasses are not safe. Only during the few minutes of totality, if you are on the path, is it safe to look without them.</p>"
      : /lunar eclipse/i.test(e.title) ? "<p>A lunar eclipse is completely safe to watch with your eyes, binoculars or a telescope. You can see it from anywhere the Moon is above the horizon at the time.</p>"
      : "<p>Look towards the east at sunset and follow the planet as it climbs higher during the night. Binoculars or a small telescope show more detail.</p>";
    // calendar file: meteor showers as an all-day entry on the peak night, the rest at their moment (two hours)
    const icsTxt = (t) => String(t).replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\n/g, "\\n");
    const icsAt = (d) => d.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
    const day = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");
    const when2 = e.kind === "meteors"
      ? [`DTSTART;VALUE=DATE:${day(e.at)}`, `DTEND;VALUE=DATE:${day(new Date(+e.at + 864e5))}`]
      : [`DTSTART:${icsAt(e.at)}`, `DTEND:${icsAt(new Date(+e.at + 2 * 3600e3))}`];
    await mkdir(join(OUT, evPath(e).slice(1)), { recursive: true });
    await writeFile(join(OUT, evPath(e).slice(1), "event.ics"), ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Orbit Now//Sky events//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
      `UID:${evSlug(e)}@orbitnow.space`, `DTSTAMP:${icsAt(from)}`, ...when2, `SUMMARY:${icsTxt(e.title + " " + y)}`,
      `DESCRIPTION:${icsTxt(e.text.curious + "\n\n" + SITE + evPath(e))}`, `URL:${SITE}${evPath(e)}`, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n"));
    await emit(evPath(e), page({
      path: evPath(e), priority: 0.6,
      title: `${e.title} ${y}: date, time and how to see it | Orbit Now`,
      description: `${e.title} on ${dateTxt}. ${e.text.curious}`.slice(0, 300),
      ld: [{ "@context": "https://schema.org", "@type": "Event", name: `${e.title} ${y}`, startDate: e.at.toISOString(), eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
        eventStatus: "https://schema.org/EventScheduled", location: { "@type": "Place", name: "The sky, worldwide", address: "Worldwide" }, description: e.text.learn, organizer: ORG, isAccessibleForFree: true },
        { "@context": "https://schema.org", ...crumbs([["Orbit Now", "/"], ["Sky events", "/events/"], [e.title, evPath(e)]]) }],
      body: `<main class="doc-main"><p class="crumbs"><a href="/events/">Sky events</a> ›</p><h1>${esc(e.title)} ${y}</h1>
<p class="lead">${esc(dateTxt)}${e.kind === "meteors" ? " (peak, ±1 day)" : `, ${e.at.toISOString().slice(11, 16)} UTC`}. <span id="cd" data-at="${e.at.toISOString()}"></span></p>
<p>${esc(e.text.curious)}</p>
<h2>What is happening</h2><p>${esc(e.text.learn)}</p>
<h2>How to watch</h2>${tips}
<p class="muted">${esc(e.text.fan)}</p>
<p><a class="btn" href="/?t=${e.at.toISOString().slice(0, 16)}Z&amp;focus=${focus}">See it in the live model</a> <a class="btn ghost" href="/?sky=1">My sky tonight</a> <a class="btn ghost" href="${evPath(e)}event.ics" download>📅 Add to calendar</a></p>
<script>(function(){var el=document.getElementById("cd"),t=Date.parse(el.dataset.at);function f(){var d=t-Date.now();if(d<-864e5){el.textContent="This has already happened.";return}if(d<0){el.textContent="Happening now!";return}var dd=Math.floor(d/864e5),h=Math.floor(d/36e5)%24,m=Math.floor(d/6e4)%60;el.textContent="In "+dd+" days, "+h+" hours and "+m+" minutes. Your local time: "+new Date(t).toLocaleString()+"."}f();setInterval(f,30000)})()</script></main>`,
    }));
  }
  await emit("/events/", page({
    path: "/events/", priority: 0.8,
    title: `Sky events ${from.getUTCFullYear()}–${from.getUTCFullYear() + 1}: eclipses, meteor showers, Moon phases | Orbit Now`,
    description: "Calendar of sky events for the next 12 months: eclipses of the Sun and Moon, meteor shower peaks, Full and New Moons, planets at opposition, equinoxes and solstices.",
    ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Sky events calendar", url: `${SITE}/events/`, publisher: ORG },
      { "@context": "https://schema.org", "@type": "ItemList", name: "Highlights", itemListElement: big.slice(0, 30).map((e, i) => ({ "@type": "ListItem", position: i + 1, name: `${e.title}, ${e.at.toISOString().slice(0, 10)}` })) }],
    body: `<main class="doc-main"><h1>Sky events calendar</h1>
<p class="lead">Everything worth looking up for in the next 12 months, computed from the laws of planetary motion. Times are in UTC; the <a href="/?sky=1">sky map</a> shows them in your own time zone.</p>
<p class="muted">Calculated on ${TODAY}. Meteor shower peaks are approximate (±1 day). Whether you can see an eclipse depends on where you are.</p>
${[...byMonth].map(([m, list]) => `<h2>${esc(m)}</h2>
<table class="facts"><tbody>${list.map((e) => `<tr><td><time datetime="${e.at.toISOString()}">${esc(when(e))}</time></td><td><b>${big.includes(e) ? `<a href="${evPath(e)}">${esc(e.title)}</a>` : esc(e.title)}</b><br>${esc(e.text.learn)}</td></tr>`).join("")}</tbody></table>`).join("\n")}
</main>`,
  }));
}

await writeFile(join(OUT, "404.html"), page({
  path: "/404", share: false, title: "Page not found | Orbit Now", description: "This page drifted out of orbit. Go back to the live 3D model of the Solar System.",
  ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Not found" }],
  body: `<main class="doc-main"><h1>Lost in space</h1><p>This page does not exist. <a href="/">Back to the live model</a>.</p></main>`,
}));
pages.pop(); // 404 is not in the sitemap

await writeFile(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `<url><loc>${SITE}${p.path}</loc><lastmod>${TODAY}</lastmod><priority>${p.priority.toFixed(1)}</priority></url>`).join("\n")}
</urlset>
`);
// Home-screen icon and offline copy. display "browser" like Mariborček and Ptujček (a nice icon, not a separate app).
await writeFile(join(OUT, "manifest.webmanifest"), JSON.stringify({
  name: "Orbit Now", short_name: "Orbit Now", description: "The Solar System right now, live in 3D.",
  start_url: "/", scope: "/", display: "browser", background_color: "#05070d", theme_color: "#05070d",
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
}, null, 1));
await writeFile(join(OUT, "sw.js"), `// Orbit Now ${V}: pages network-first, files stale-while-revalidate, live data network-first with the last copy offline.
const C = "on-${V}";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(["/", "/style.css?v=${V}", "/app.js?v=${V}", "/data/sky.json", "/data/land.json"]).then(() => own(c))).then(() => self.skipWaiting())); });
// the first visit does not pass through this worker: keep the model in the visitor's language too
const home = (u) => { const m = /^\\/([a-z]{2})\\//.exec(new URL(u).pathname); return m ? "/" + m[1] + "/" : "/"; };
const own = (c) => self.clients.matchAll({ includeUncontrolled: true, type: "window" }).then((ws) => Promise.all([...new Set(ws.map((w) => home(w.url)))].filter((h) => h !== "/")
  .map((h) => c.addAll([h, "/i18n" + h.slice(0, -1) + ".json?v=${V}"]).catch(() => {}))));
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname === "/api/where" || u.pathname === "/api/clouds") return; // the last two say where the visitor is
  const net = () => fetch(r).then((res) => { if (res.ok) { const cp = res.clone(); caches.open(C).then((c) => c.put(r, cp)); } return res; });
  if (r.mode === "navigate" || u.pathname.startsWith("/api/")) {
    e.respondWith(net().catch(() => caches.match(r).then((m) => m || (r.mode === "navigate" ? caches.match(home(r.url)).then((h) => h || caches.match("/")) : Response.error()))));
    return;
  }
  e.respondWith(caches.match(r).then((m) => { const f = net().catch(() => m); return m || f; }));
});
`);
await writeFile(join(OUT, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
await writeFile(join(OUT, "llms.txt"), `# Orbit Now\n\n> A free live 3D model of the Solar System. Positions of the Sun, planets, Pluto and the Moon are computed in the browser for the current moment.\n\n## Pages\n${pages.map((p) => `- ${SITE}${p.path}`).join("\n")}\n`);
const total = await translateSite({ OUT, SITE, V, shareRow: (u, t) => extLinks(shareRow(u, t)) });
console.log(`built ${pages.length} pages in English, ${total} in all languages, version ${V}`);
