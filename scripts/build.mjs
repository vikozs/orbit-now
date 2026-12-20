// Builds the static site in dist/: SEO pages, sitemap, robots, llms.txt and the 3D app bundle.
// Run: npm run build   (SITE_URL may be set; default https://orbit-now.vid-b52.workers.dev)
import { mkdir, writeFile, readFile, rm, cp } from "node:fs/promises";
import { dirname, join } from "node:path";
import { build as esbuild } from "esbuild";

const SITE = (process.env.SITE_URL || "https://orbit-now.vid-b52.workers.dev").replace(/\/$/, "");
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

function page({ path, title, description, body, ld, app = false, priority = 0.6 }) {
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
<meta name="theme-color" content="#05070d">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css?v=${V}">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
</head>
<body class="${app ? "app" : "doc"}">
<header class="top">
  <a class="brand" href="/">Orbit <b>Now</b></a>
  <nav>
    <a href="/">Live model</a>
    <a href="/solar-system/">Solar System</a>
    <a href="/sources/">Sources</a>
    <a href="/about/">About</a>
  </nav>
</header>
${body}
${app ? `<script type="module" src="/app.js?v=${V}"></script>` : `<footer class="foot">Orbit Now ${V} · <a href="/changelog/">Changelog</a> · <a href="/sources/">Data sources</a> · Positions are computed for the moment you open the page.</footer>`}
</body>
</html>
`;
}

async function emit(path, html) {
  const file = join(OUT, path.endsWith("/") ? path + "index.html" : path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
}

const ORG = { "@type": "Organization", name: "Orbit Now", url: SITE + "/" };
const crumbs = (items) => ({ "@type": "BreadcrumbList", itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + path })) });

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp("web/static", OUT, { recursive: true });
await cp("web/style.css", join(OUT, "style.css"));
await esbuild({
  entryPoints: ["web/app.js"], bundle: true, minify: true, format: "esm", target: "es2020",
  outfile: join(OUT, "app.js"), define: { __VERSION__: JSON.stringify(V) }, legalComments: "none",
});

// Home: the 3D app, with real text for search engines and screen readers below it.
const bodyLinks = bodies.map((b) => `<li><a href="/solar-system/${b.slug}/">${esc(b.name)}</a>: ${esc(b.short)}</li>`).join("\n");
await emit("/", page({
  path: "/", priority: 1.0, app: true,
  title: "Orbit Now: the Solar System right now, in live 3D",
  description: "See where the Sun, the planets, Pluto and the Moon are at this moment, in an interactive 3D model. Speed up time, jump to any date and learn about each world.",
  ld: [{ "@context": "https://schema.org", "@type": "WebApplication", name: "Orbit Now", url: SITE + "/", applicationCategory: "EducationalApplication", operatingSystem: "Any (web browser)", offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" }, description: "A live 3D model of the Solar System computed for the current moment.", softwareVersion: V, publisher: ORG }],
  body: `<main id="stage" aria-label="3D model of the Solar System"></main>
<section class="seo" id="about-model">
  <h1>The Solar System, right now</h1>
  <p>Orbit Now shows where the Sun, the eight planets, the dwarf planet Pluto and our Moon are at this very moment. Every position is calculated in your browser from the laws of planetary motion, accurate to about one arcminute, so the model is always live and never a recording.</p>
  <p>Drag to turn the view, scroll or pinch to zoom, and tap a world to learn about it. Use the time control to speed time up, run it backwards or jump to any date, from your birthday to the next century.</p>
  <h2>Worlds in the model</h2>
  <ul>${bodyLinks}</ul>
  <noscript><p>The 3D model needs JavaScript. The pages about each world above work without it.</p></noscript>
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
<p class="lead">Ten worlds are in the live model today. Each page has key facts, an explanation in simple words and notes for sky watchers.</p>
<ul class="cards">${bodies.map((b) => `<li><a href="/solar-system/${b.slug}/"><span class="dot" style="background:${b.color}"></span><b>${esc(b.name)}</b><span>${esc(b.short)}</span></a></li>`).join("")}</ul></main>`,
}));

// Sources: every layer with its source, licence and how it is obtained.
const SOURCES = [
  ["Positions of the Sun, Moon, planets and Pluto", "Astronomy Engine by Don Cross", "https://github.com/cosinekitty/astronomy", "MIT licence", "Computed in your browser for the current moment (accuracy about 1 arcminute)"],
  ["Physical data (size, orbit, day length, moons)", "NASA Planetary Fact Sheet", "https://nssdc.gsfc.nasa.gov/planetary/factsheet/", "Public domain (U.S. Government work)", "Recorded at build time"],
  ["Descriptions", "Orbit Now, written for this site", "/about/", "Original text", "Written by hand"],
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
<p>Coming next: satellites from CelesTrak, space weather from NOAA, close asteroids from NASA JPL and upcoming launches from The Space Devs. Each will be listed here when it goes live.</p></main>`,
}));

await emit("/about/", page({
  path: "/about/", priority: 0.4,
  title: "About Orbit Now",
  description: "Orbit Now is an independent, free and ad-free live 3D model of the Solar System, made for curious people, classrooms and amateur astronomers.",
  ld: [{ "@context": "https://schema.org", "@type": "AboutPage", name: "About Orbit Now", url: `${SITE}/about/`, publisher: ORG }],
  body: `<main class="doc-main"><h1>About Orbit Now</h1>
<p class="lead">Orbit Now is a live 3D model of the Solar System. It shows the sky as it is at this moment, computed from open data and open-source code.</p>
<h2>For whom</h2>
<p>It is made for three kinds of visitors, and you choose on your first visit: <b>curious</b> people who want a quick look, <b>learners</b> and classrooms who want things explained simply, and <b>astronomy fans</b> who want numbers such as distances, magnitudes and coordinates. You can switch at any time with the button at the top right of the model.</p>
<h2>How it works</h2>
<p>Positions are not downloaded: your browser calculates them with Astronomy Engine, so the model works for any date and keeps running offline once loaded. Distances and sizes are not to scale, or the planets would be invisible dots; the model uses a compressed scale and says so.</p>
<h2>Independent and free</h2>
<p>Orbit Now has no ads, no subscriptions and no tracking cookies. It is not affiliated with NASA, ESA or any data provider. See <a href="/sources/">Data sources</a> for credits and licences.</p></main>`,
}));

await emit("/changelog/", page({
  path: "/changelog/", priority: 0.3,
  title: "Changelog | Orbit Now",
  description: "What changed in each version of Orbit Now, the live 3D model of the Solar System, newest first.",
  ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Changelog", url: `${SITE}/changelog/`, publisher: ORG }],
  body: `<main class="doc-main"><h1>Changelog</h1>
${changelog.map((e) => `<h2>${esc(e.version)} <small>${esc(e.date)}</small></h2><p>${esc(e.text)}</p>`).join("\n")}</main>`,
}));

await writeFile(join(OUT, "404.html"), page({
  path: "/404", title: "Page not found | Orbit Now", description: "This page drifted out of orbit. Go back to the live 3D model of the Solar System.",
  ld: [{ "@context": "https://schema.org", "@type": "WebPage", name: "Not found" }],
  body: `<main class="doc-main"><h1>Lost in space</h1><p>This page does not exist. <a href="/">Back to the live model</a>.</p></main>`,
}));
pages.pop(); // 404 is not in the sitemap

await writeFile(join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `<url><loc>${SITE}${p.path}</loc><lastmod>${TODAY}</lastmod><priority>${p.priority.toFixed(1)}</priority></url>`).join("\n")}
</urlset>
`);
await writeFile(join(OUT, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
await writeFile(join(OUT, "llms.txt"), `# Orbit Now\n\n> A free live 3D model of the Solar System. Positions of the Sun, planets, Pluto and the Moon are computed in the browser for the current moment.\n\n## Pages\n${pages.map((p) => `- ${SITE}${p.path}`).join("\n")}\n`);
console.log(`built ${pages.length} pages, version ${V}`);
