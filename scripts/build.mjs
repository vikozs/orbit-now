// Builds the static site in dist/: SEO pages, sitemap, robots, llms.txt and the 3D app bundle.
// Run: npm run build   (SITE_URL may be set; default https://orbitnow.space)
import { mkdir, writeFile, readFile, rm, cp } from "node:fs/promises";
import { dirname, join } from "node:path";
import { build as esbuild } from "esbuild";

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
    <a href="/satellites/">Satellites</a>
    <a href="/space-weather/">Space weather</a>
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
// the author is named on the About page and in schema.org only, not in the footer (same as Mariborček)
const AUTHOR = { "@type": "Person", name: "Vid Košir", url: "https://kosir.pro", jobTitle: "Senior OpenShift and Kubernetes Platform Engineer",
  knowsAbout: ["OpenShift", "Kubernetes", "GitOps", "Argo CD", "Linux"], sameAs: ["https://www.linkedin.com/in/vidkosir/", "https://kosir.info", "https://github.com/vikozs"] };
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
  ld: [{ "@context": "https://schema.org", "@type": "WebApplication", name: "Orbit Now", url: SITE + "/", applicationCategory: "EducationalApplication", operatingSystem: "Any (web browser)", offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" }, description: "A live 3D model of the Solar System computed for the current moment.", softwareVersion: V, publisher: ORG, author: AUTHOR, creator: AUTHOR }],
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
  ["Satellites (orbital elements of all active satellites)", "CelesTrak GP data", "https://celestrak.org/", "Free to use; credit CelesTrak", "Live: read by our server at most every 2 hours, positions computed in your browser"],
  ["Satellite positions and station passes", "satellite.js (SGP4)", "https://github.com/shashwatak/satellite-js", "MIT licence", "Computed in your browser"],
  ["Your approximate location (for passes)", "Cloudflare, from your connection", "https://developers.cloudflare.com/workers/runtime-apis/request/#incomingrequestcfproperties", "Not stored", "Live, city level; or your device's location if you allow it"],
  ["Kp index and 3-day forecast", "NOAA Space Weather Prediction Center", "https://www.swpc.noaa.gov/products/planetary-k-index", "Public domain (U.S. Government work)", "Live: read every 30 minutes"],
  ["Aurora oval (30-minute forecast)", "NOAA SWPC OVATION Prime", "https://www.swpc.noaa.gov/products/aurora-30-minute-forecast", "Public domain (U.S. Government work)", "Live: read every 30 minutes"],
  ["Solar flares", "NOAA SWPC, GOES X-ray sensors", "https://www.swpc.noaa.gov/products/goes-x-ray-flux", "Public domain (U.S. Government work)", "Live: read every hour"],
  ["Space weather notices", "NASA DONKI", "https://kauai.ccmc.gsfc.nasa.gov/DONKI/", "Public domain (NASA)", "Live: read every 3 hours"],
  ["Latest image of the Sun", "NASA Solar Dynamics Observatory (AIA 193 Å)", "https://sdo.gsfc.nasa.gov/", "Public domain (NASA)", "Live: refreshed every 30 minutes"],
  ["Upcoming launches and people in space", "The Space Devs, Launch Library 2", "https://thespacedevs.com/llapi", "Free API; credit The Space Devs", "Live: launches every 20 minutes, people in space every 6 hours"],
  ["Close approaches of asteroids and comets", "NASA JPL Small-Body Database", "https://ssd-api.jpl.nasa.gov/doc/cad.html", "Public domain (NASA/JPL)", "Live: read every 6 hours"],
  ["Fireballs", "NASA JPL CNEOS, data from U.S. Government sensors", "https://cneos.jpl.nasa.gov/fireballs/", "Public domain (NASA/JPL)", "Live: read every 6 hours"],
  ["Space news headlines", "Spaceflight News API", "https://www.spaceflightnewsapi.net/", "Free API; links to the original articles", "Live: read every hour"],
  ["Aurora where you are", "Orbit Now, rule of thumb from Kp and a dipole field model", "/space-weather/", "Original", "Computed in your browser (rough estimate)"],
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
<h2>Independent and free</h2>
<p>Orbit Now has no ads, no subscriptions and no tracking cookies. It is not affiliated with NASA, ESA or any data provider. See <a href="/sources/">Data sources</a> for credits and licences.</p>
<h2>Who made it</h2>
<section class="author">
<div class="author-head"><span class="avatar" aria-hidden="true">VK</span><div><p class="author-name">Vid Košir</p><p class="muted">Senior OpenShift and Kubernetes platform engineer, Slovenia</p></div></div>
<p>Vid Košir builds and runs OpenShift and Kubernetes platforms in regulated EU financial services: cluster architecture, GitOps with Argo CD, identity and access, storage and secrets, capacity planning and Linux fleet security.</p>
<p>Outside work, Vid writes open-source tools for Kubernetes and Linux and builds live models from open data: Mariborček and Ptujček for two Slovenian towns, and now Orbit Now for the sky above all of us.</p>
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
<p>Times are the NET (no earlier than) from Launch Library 2 by The Space Devs, refreshed every 20 minutes, with the provider, launch site, target orbit and status. Webcast links appear when the provider publishes one.</p>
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
