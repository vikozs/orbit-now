// Orbit Now: live 3D model of the Solar System. Positions are computed in the browser with
// Astronomy Engine (MIT) for the displayed moment; nothing is fetched from external sources.
import { LANG, LOCALE, PREFIX, t as tx, tf, tw, translateDom } from "./i18n.js";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import * as A from "astronomy-engine";
import DATA from "../content/bodies.json";
import { createSatellites, CATS, passes } from "./sats.js";
import { createSpaceWeather, kpLevel } from "./spaceweather.js";
import { createToday } from "./today.js";
import { createSky } from "./sky.js";
import { orrery2d } from "./orrery2d.js";
import { watchContext } from "./gl-lost.js";
import { createBeyond } from "./beyond.js";
import { createTours, TOUR_TEXT } from "./tours.js";
import { worldTexture, moonTexture, ringTexture, SPIN_H, LOCAL_TO_ECEF } from "./worlds.js";
import { earthFrame } from "./sats.js";

// other languages: everything the app writes into the page is translated as it appears (web/i18n.js)
translateDom();

const AU_KM = 149597870.7;
const BODY = { sun: A.Body.Sun, mercury: A.Body.Mercury, venus: A.Body.Venus, earth: A.Body.Earth, moon: A.Body.Moon, mars: A.Body.Mars, jupiter: A.Body.Jupiter, saturn: A.Body.Saturn, uranus: A.Body.Uranus, neptune: A.Body.Neptune, pluto: A.Body.Pluto };
const bodies = DATA.bodies;
const bySlug = Object.fromEntries(bodies.map((b) => [b.slug, b]));
const EARTH_R = bySlug.earth.radius_km;

// ---- Visitor modes: chosen on the first visit, changeable at any time ----
const MODES = {
  curious: { label: "Just curious", icon: "✦", text: "A quick look at where everything is right now, with short notes." },
  learn: { label: "Learning", icon: "✎", text: "Simple explanations and comparisons with Earth. Good for school and families." },
  fan: { label: "Astronomy fan", icon: "◎", text: "Distances, magnitudes, coordinates and constellations for every world." },
};
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
let mode = MODES[store.get("on-mode")] ? store.get("on-mode") : null;
// ?embed=1: the model alone, for an <iframe> on another site (no menus; a link opens the full site)
const EMBED = new URLSearchParams(location.search).get("embed") === "1";
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (EMBED) { document.documentElement.classList.add("embed"); if (!mode) mode = "curious"; }

// ---- Scale: distances and sizes are compressed so that everything is visible ----
let linear = false;
const distScale = (au) => (linear ? 2.2 * au : 12 * Math.sqrt(au));
const sizeOf = (b) => (b.slug === "sun" ? 2.9 : 0.4 * Math.pow(b.radius_km / 2439.7, 0.35));
const ROT = A.Rotation_EQJ_ECL();
// ecliptic (x, y, z) -> three.js (x, z up, -y)
function toScene(v) {
  const e = A.RotateVector(ROT, v);
  const r = Math.hypot(e.x, e.y, e.z);
  if (r === 0) return new THREE.Vector3();
  const k = distScale(r) / r;
  return new THREE.Vector3(e.x * k, e.z * k, -e.y * k);
}

// ---- Scene ----
const stage = document.getElementById("stage");
// without WebGL: a flat view from above instead of the 3D model; the rest of the model does not start
// (err.js does not report this message, because the visitor gets the flat view and a button to try again)
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch (cause) { orrery2d(stage); throw new Error("WebGL is not available: showing the flat view", { cause }); }
renderer.domElement.setAttribute("role", "img");
renderer.domElement.setAttribute("aria-label", tx("Live 3D model of the Solar System. Choose a world with its label or with Find"));
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
stage.appendChild(renderer.domElement);
watchContext(renderer, stage, tx("The 3D view stopped because your device took back its graphics memory."), tx("Load again"));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070d);
const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 5000);
camera.position.set(0, 55, 95);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 1.5;
controls.maxDistance = 600;
scene.add(new THREE.AmbientLight(0xffffff, 0.12));
const sunLight = new THREE.PointLight(0xffffff, 3, 0, 0);
scene.add(sunLight);

// Faint background dust until the real stars have loaded
let dust;
{
  const g = new THREE.BufferGeometry(), n = 1500, p = new Float32Array(n * 3);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, r = 1500;
    p.set([r * Math.sqrt(1 - u * u) * Math.cos(t), r * u, r * Math.sqrt(1 - u * u) * Math.sin(t)], i * 3);
  }
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x8890a8, size: 1.2, sizeAttenuation: false }));
  scene.add(dust);
}

const meshes = {};
const extras = {}; // moons, spacecraft, comets: key -> { pos(), near, html(mode, date) }
for (const b of bodies) {
  const geo = new THREE.SphereGeometry(sizeOf(b), 48, 24);
  const mat = b.slug === "sun"
    ? new THREE.MeshBasicMaterial({ color: b.color })
    : new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.9, metalness: 0 });
  const m = new THREE.Mesh(geo, mat);
  m.userData.slug = b.slug;
  if (b.rings) {
    const r0 = sizeOf(b) * 1.25, r1 = sizeOf(b) * 2.3;
    const ring = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 128), new THREE.MeshBasicMaterial({ map: ringTexture(r0, r1), side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2 + 0.47; // Saturn's tilt to its orbit, about 27°
    m.add(ring);
  }
  if (b.slug === "sun") {
    const glow = new THREE.Mesh(new THREE.SphereGeometry(sizeOf(b) * 1.35, 32, 16), new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.18 }));
    m.add(glow);
  }
  scene.add(m);
  meshes[b.slug] = m;
}

// Surfaces: painted in the browser when it is idle, one world at a time; Earth waits for its coastlines
{
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 30));
  const apply = (slug, land) => {
    const t = worldTexture(slug, land);
    if (!t) return;
    t.wrapS = THREE.RepeatWrapping;
    const m = meshes[slug].material;
    m.map = t; m.color.set(0xffffff); m.needsUpdate = true;
  };
  const queue = ["sun", "jupiter", "saturn", "mars", "moon", "venus", "mercury", "uranus", "neptune", "pluto"].filter((s) => meshes[s]);
  const next = () => { const s = queue.shift(); if (s) { apply(s); idle(next); } };
  idle(next);
  fetch("/data/land.json").then((r) => r.json()).then((land) => idle(() => apply("earth", land))).catch(() => idle(() => apply("earth", null)));
  meshes.earth.matrixAutoUpdate = false;
}

// Orbits: sampled once per scale over one full period
const orbitGroup = new THREE.Group();
scene.add(orbitGroup);
function buildOrbits(at) {
  for (const o of orbitGroup.children) { o.geometry.dispose(); o.material.dispose(); }
  orbitGroup.clear();
  for (const b of bodies) {
    if (!b.period_days) continue;
    const pts = [], N = 256;
    for (let i = 0; i <= N; i++) {
      const t = new Date(at.getTime() + (i / N) * b.period_days * 864e5);
      pts.push(toScene(A.HelioVector(BODY[b.slug], t)));
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x3a4a6a, transparent: true, opacity: 0.7 }));
    orbitGroup.add(line);
  }
}

// ---- Labels (HTML, so they stay sharp and are clickable) ----
const labelLayer = document.createElement("div");
labelLayer.className = "labels";
stage.appendChild(labelLayer);
// every label: key (selection id), element, current position and on-screen size
const labelList = [];
function addLabel(key, text, pos, size, cls = "", maxDist = Infinity, vis = null) {
  const el = document.createElement("button");
  el.className = "label " + cls;
  el.type = "button";
  el.textContent = text;
  el.addEventListener("click", () => select(key));
  labelLayer.appendChild(el);
  // priority when labels collide: planets first, then moons, spacecraft and comets, satellites last
  const prio = /\bsat\b/.test(cls) ? 4 : /probe|comet/.test(cls) ? 3 : /small/.test(cls) ? 2 : 0;
  labelList.push({ key, el, pos, size, maxDist, vis, text, cls, prio, w: 0 });
}
// the Moon's label only shows near Earth; in the overview it sits on top of Earth's
for (const b of bodies) addLabel(b.slug, b.name, () => meshes[b.slug].position, () => sizeOf(b), "", b.slug === "moon" ? 30 : Infinity);

// ---- Time ----
const params = new URLSearchParams(location.search);
let simTime = params.get("t") && !isNaN(Date.parse(params.get("t"))) ? new Date(params.get("t")) : new Date();
let live = !params.get("t");
const SPEEDS = [-2592000, -604800, -86400, -3600, 0, 1, 3600, 86400, 604800, 2592000];
const SPEED_LABEL = { "-2592000": "−30 days/s", "-604800": "−1 week/s", "-86400": "−1 day/s", "-3600": "−1 hour/s", 0: "Paused", 1: "Real time", 3600: "1 hour/s", 86400: "1 day/s", 604800: "1 week/s", 2592000: "30 days/s" };
let speedIdx = 5;

// ---- UI ----
const ui = document.createElement("div");
ui.className = "ui";
ui.innerHTML = `
<div class="timebar" role="group" aria-label="Time control">
  <div class="when"><b id="t-local"></b><span id="t-utc"></span></div>
  <div class="tbtns">
    <button type="button" id="t-slower" aria-label="Slower or backwards">◀</button>
    <button type="button" id="t-pause" aria-label="Pause or play"></button>
    <button type="button" id="t-faster" aria-label="Faster">▶</button>
    <button type="button" id="t-now" class="now">Now</button>
    <label class="jump">Date <input type="date" id="t-date" min="1700-01-01" max="2200-12-31"></label>
  </div>
  <div class="tbtns tstep" role="group" aria-label="Jump in time">
    <button type="button" id="t-back" aria-label="Jump back">−</button>
    <select id="t-unit" aria-label="Jump size"><option value="h">1 hour</option><option value="d" selected>1 day</option><option value="w">1 week</option><option value="m">1 month</option><option value="y">1 year</option></select>
    <button type="button" id="t-fwd" aria-label="Jump forward">+</button>
  </div>
  <div class="speed" id="t-speed"></div>
</div>
<div class="scalebar">
  <button type="button" id="find-btn" aria-haspopup="true" title="Find">🔍 Find</button>
  <button type="button" id="sat-btn" aria-pressed="true">Satellites</button>
  <button type="button" id="pass-btn">Spot the ISS</button>
  <button type="button" id="sw-btn">Space weather</button>
  <button type="button" id="today-btn">Space today</button>
  <button type="button" id="sky-btn">Sky tonight</button>
  <button type="button" id="tour-btn">Tours</button>
  <button type="button" id="craft-btn" aria-pressed="true" title="Spacecraft and comets">Spacecraft</button>
  <button type="button" id="scale">Distances: compressed</button>
  <button type="button" id="share-btn">Share</button>
  <button type="button" id="mode-btn"></button>
</div>
<div class="findbox" id="findbox" hidden role="dialog" aria-label="Find">
  <input type="search" id="find-q" placeholder="Planet, moon, spacecraft, comet …" autocomplete="off" aria-label="Find a planet, moon, spacecraft or comet">
  <ul id="find-res" role="listbox"></ul>
</div>
<aside class="panel" id="panel" hidden aria-live="polite"></aside>
<div class="legend" id="legend" hidden></div>
<p class="note">Sizes and distances are not to scale. Positions are computed for the time shown.</p>`;
stage.appendChild(ui);
const $ = (id) => document.getElementById(id);

function fmtLocal(d) {
  return d.toLocaleString(LOCALE, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
function fmtUtc(d) {
  return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}
function updateTimeUi() {
  $("t-local").textContent = fmtLocal(simTime) + (live ? " · " + tx("live") : "");
  $("t-utc").textContent = `${fmtUtc(simTime)} · your time zone: ${Intl.DateTimeFormat().resolvedOptions().timeZone || "local"}`;
  $("t-speed").textContent = SPEED_LABEL[SPEEDS[speedIdx]];
  $("t-pause").textContent = SPEEDS[speedIdx] === 0 ? "▶ Play" : "❚❚";
  $("t-now").disabled = live;
}
$("t-slower").addEventListener("click", () => { speedIdx = Math.max(0, speedIdx - 1); live = false; updateTimeUi(); });
$("t-faster").addEventListener("click", () => { speedIdx = Math.min(SPEEDS.length - 1, speedIdx + 1); live = false; updateTimeUi(); });
let lastSpeed = 5;
$("t-pause").addEventListener("click", () => {
  if (SPEEDS[speedIdx] === 0) speedIdx = lastSpeed === 4 ? 5 : lastSpeed;
  else { lastSpeed = speedIdx; speedIdx = 4; }
  live = false; updateTimeUi();
});
$("t-now").addEventListener("click", () => { simTime = new Date(); live = true; speedIdx = 5; buildOrbits(simTime); updateTimeUi(); });
// jump by a calendar step: months and years keep the day and time of day
function jump(dir) {
  const d = new Date(simTime), u = $("t-unit").value;
  if (u === "h") d.setTime(d.getTime() + dir * 3600e3);
  else if (u === "d") d.setDate(d.getDate() + dir);
  else if (u === "w") d.setDate(d.getDate() + 7 * dir);
  else {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + dir * (u === "m" ? 1 : 12));
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); // 31 January + 1 month = 28 February
  }
  if (d.getFullYear() < 1700 || d.getFullYear() > 2200) return;
  simTime = d; live = false; if (SPEEDS[speedIdx] !== 0) { lastSpeed = speedIdx; speedIdx = 4; }
  buildOrbits(simTime); updateTimeUi();
}
$("t-back").addEventListener("click", () => jump(-1));
$("t-fwd").addEventListener("click", () => jump(1));
$("t-date").addEventListener("change", (e) => {
  const v = e.target.value;
  if (!v) return;
  const d = new Date(`${v}T${simTime.toTimeString().slice(0, 5)}`);
  if (isNaN(d)) return;
  simTime = d; live = false; speedIdx = 4; buildOrbits(simTime); updateTimeUi();
});
$("scale").addEventListener("click", () => {
  linear = !linear;
  $("scale").textContent = linear ? "Distances: true ratios" : "Distances: compressed";
  buildOrbits(simTime);
  beyond.rebuildOrbits();
});

// ---- Mode chooser ----
const dlg = document.createElement("dialog");
dlg.className = "modes";
dlg.innerHTML = `<form method="dialog"><h2>What brings you here?</h2><p>Pick how much detail you want. You can change it any time.</p>
<div class="mode-list">${Object.entries(MODES).map(([k, m]) => `<button value="${k}"><span class="mi">${m.icon}</span><b>${m.label}</b><span>${m.text}</span></button>`).join("")}</div></form>`;
document.body.appendChild(dlg);
// deep links (?passes=1, ?sw=1, ?today=1) wait until the visitor has picked a mode
const afterMode = [];
const whenMode = (fn) => (mode && !dlg.open ? fn() : afterMode.push(fn));
dlg.addEventListener("close", () => {
  setTimeout(() => afterMode.splice(0).forEach((fn) => fn()), 0);
  if (MODES[dlg.returnValue]) { mode = dlg.returnValue; store.set("on-mode", mode); dispatchEvent(new Event("on-mode")); }
  if (!mode) mode = "curious";
  $("mode-btn").textContent = `${MODES[mode].icon} ${MODES[mode].label}`;
  if (selected) renderPanel();
});
$("mode-btn").addEventListener("click", () => dlg.showModal());
$("mode-btn").textContent = mode ? `${MODES[mode].icon} ${MODES[mode].label}` : tx("Choose mode");

// ---- Selection and info panel ----
let selected = null;
let follow = false;
function select(slug) {
  if (!bySlug[slug] && !satOf(slug) && !extras[slug]) return;
  selected = slug;
  follow = true;
  const url = new URL(location.href);
  url.searchParams.set("focus", slug);
  history.replaceState(null, "", url);
  renderPanel();
  $("panel").hidden = false;
}
const n0 = (x, d = 0) => x.toLocaleString(LOCALE, { maximumFractionDigits: d, minimumFractionDigits: d });
const kmWords = (km) => (km >= 1e9 ? `${n0(km / 1e9, 2)} billion km` : km >= 1e6 ? `${n0(km / 1e6, 1)} million km` : `${n0(km)} km`);
function lightTime(km) {
  const s = km / 299792.458;
  if (s < 60) return `${n0(s, 1)} seconds`;
  if (s < 3600) return `${n0(s / 60, 1)} minutes`;
  return `${n0(s / 3600, 1)} hours`;
}
const PHASES = ["New Moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full Moon", "Waning gibbous", "Last quarter", "Waning crescent"];
function liveFacts(b) {
  const out = [];
  const t = simTime;
  if (b.slug !== "sun") {
    const g = A.GeoVector(BODY[b.slug], t, true);
    const dKm = Math.hypot(g.x, g.y, g.z) * AU_KM;
    out.push(["From Earth", b.slug === "earth" ? "You are here" : kmWords(dKm)]);
    if (b.slug !== "earth") out.push(["Light takes", lightTime(dKm)]);
  } else {
    const g = A.GeoVector(A.Body.Sun, t, true);
    out.push(["From Earth", kmWords(Math.hypot(g.x, g.y, g.z) * AU_KM)]);
  }
  if (b.slug !== "sun" && b.slug !== "moon") {
    const h = A.HelioVector(BODY[b.slug], t);
    const au = Math.hypot(h.x, h.y, h.z);
    out.push(["From the Sun", mode === "fan" ? `${n0(au, 3)} AU` : kmWords(au * AU_KM)]);
  }
  if (b.slug === "moon") {
    const ph = A.MoonPhase(t);
    const ill = A.Illumination(A.Body.Moon, t);
    out.push(["Phase", `${PHASES[Math.round(ph / 45) % 8]}, ${n0(ill.phase_fraction * 100)}% lit`]);
  }
  if (mode === "fan" && b.slug !== "earth") {
    const eq = A.Equator(BODY[b.slug], t, new A.Observer(0, 0, 0), true, true);
    const j2000 = A.Equator(BODY[b.slug], t, new A.Observer(0, 0, 0), false, true); // the constellation borders are in J2000
    const c = A.Constellation(j2000.ra, j2000.dec);
    const ra = `${Math.floor(eq.ra)}h ${n0((eq.ra % 1) * 60, 1)}m`;
    const dec = `${eq.dec >= 0 ? "+" : "−"}${n0(Math.abs(eq.dec), 2)}°`;
    out.push(["In the constellation", c.name]);
    out.push(["RA / Dec (of date)", `${ra} / ${dec}`]);
    if (b.slug !== "sun") {
      const il = A.Illumination(BODY[b.slug], t);
      out.push(["Magnitude", n0(il.mag, 1)]);
      if (b.slug !== "moon") out.push(["Angle from the Sun", `${n0(A.AngleFromSun(BODY[b.slug], t), 1)}°`]);
    }
  }
  if (mode === "learn" && b.slug !== "earth") {
    const ratio = b.radius_km / EARTH_R;
    out.push(["Size", ratio >= 1 ? `${n0(ratio, 1)} times as wide as Earth` : `${n0(ratio * 100)}% of Earth's width`]);
    if (b.period_days && b.slug !== "earth") out.push(["Its year", b.period_days > 1000 ? `${n0(b.period_days / 365.25, 1)} Earth years` : `${n0(b.period_days)} Earth days`]);
  }
  return out;
}
function renderPanel() {
  if (satOf(selected)) return renderSatPanel(satOf(selected));
  if (extras[selected]) {
    const p = $("panel");
    const src = selected.startsWith("craft:") ? "Trajectory from NASA JPL Horizons" : selected.startsWith("comet:") ? "Orbit from the JPL Small-Body Database, position computed" : "Position computed with Astronomy Engine";
    p.innerHTML = `<button type="button" class="x" aria-label="Close">×</button>${extras[selected].html(mode || "curious", simTime)}${srcLine(src)}`;
    p.querySelector(".x").addEventListener("click", closePanel);
    return;
  }
  const b = bySlug[selected];
  if (!b) return;
  const text = mode === "learn" ? b.school : mode === "fan" ? b.fan : b.short;
  const p = $("panel");
  p.innerHTML = `<button type="button" class="x" aria-label="Close">×</button>
<h2><span class="dot" style="background:${b.color}"></span>${b.name}</h2>
<p class="kind">${b.kind}</p>
<p>${text}</p>
<dl>${liveFacts(b).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
<a href="/solar-system/${b.slug}/">More about ${b.name} →</a>${srcLine("Position computed with Astronomy Engine (accurate to about an arcminute)")}`;
  p.querySelector(".x").addEventListener("click", closePanel);
}
function closePanel() { $("panel").hidden = true; selected = null; follow = false; }
function srcLine(what) { return `<p class="src">${tx(what)} · <a href="${LANG === "en" ? "" : "/" + LANG}/sources/">${tx("All sources")}</a></p>`; }

// ---- Find: jump to any planet, moon, spacecraft, comet or labelled satellite ----
const KIND = (L) => (/\bsat\b/.test(L.cls) ? "Satellite" : /probe/.test(L.cls) ? "Space probe" : /comet/.test(L.cls) ? "Comet" : /small/.test(L.cls) ? "Moon" : L.key === "sun" ? "Star" : L.key === "moon" ? "Moon" : "Planet");
const fold = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// ready-made views; ?view=top|inner|whole
const VIEWS = [["whole", "Whole Solar System"], ["top", "Top-down view"], ["inner", "Inner planets"]];
function setView(v) {
  const R = v === "inner" ? meshes.mars.position.length() * 1.5 : meshes.neptune.position.length() * 1.45;
  closePanel();
  controls.target.set(0, 0, 0);
  if (v === "top") camera.position.set(0, R * 1.6, 0.01);
  else camera.position.set(0, R * 0.55, R);
  controls.update();
}
function findResults(q) {
  const f = fold(q.trim()), seen = new Set(), out = [];
  for (const L of labelList) {
    if (seen.has(L.key)) continue;
    const names = [L.el.textContent, L.text].map(fold);
    const at = f ? Math.min(...names.map((n) => { const i = n.indexOf(f); return i < 0 ? 99 : i === 0 ? 0 : 1; })) : L.prio;
    if (at === 99) continue;
    seen.add(L.key); out.push([at, L.prio, L]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 8).map((x) => x[2]);
}
function renderFind() {
  const q = $("find-q").value.trim(), res = findResults(q);
  const views = q ? "" : VIEWS.map(([v, n]) => `<li><button type="button" data-v="${v}">${tx(n)}<span>${tx("View")}</span></button></li>`).join("");
  $("find-res").innerHTML = views + (res.length ? res.map((L, i) => `<li><button type="button" data-k="${L.key}"${i === 0 ? ' class="first"' : ""}>${L.el.textContent}<span>${tx(KIND(L))}</span></button></li>`).join("") : `<li class="none">${tx("Nothing found")}</li>`);
}
function openFind() { $("findbox").hidden = false; $("find-q").value = ""; renderFind(); $("find-q").focus(); }
function closeFind() { $("findbox").hidden = true; }
$("find-btn").addEventListener("click", () => ($("findbox").hidden ? openFind() : closeFind()));
$("find-q").addEventListener("input", renderFind);
$("find-q").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { const b = $("find-res").querySelector("button"); if (b) { b.click(); } }
  if (e.key === "Escape") closeFind();
});
$("find-res").addEventListener("click", (e) => {
  const v = e.target.closest("button[data-v]"); if (v) { setView(v.dataset.v); closeFind(); return; }
  const b = e.target.closest("button[data-k]"); if (b) { select(b.dataset.k); closeFind(); }
});

// ---- Keyboard: / find, space pause, , and . slower and faster, N now, S share, Esc close ----
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable || document.querySelector("dialog[open]")) return;
  const k = e.key;
  if (k === "/" || k === "f") { e.preventDefault(); openFind(); }
  else if (k === " ") {
    if (e.target.closest?.("button, a, summary")) return; // the space bar presses the focused button
    e.preventDefault(); $("t-pause").click(); }
  else if (k === "," || k === "<") $("t-slower").click();
  else if (k === "." || k === ">") $("t-faster").click();
  else if (k === "n") $("t-now").click();
  else if (k === "[" || k === "-") jump(-1);
  else if (k === "]" || k === "+" || k === "=") jump(1);
  else if (k === "s") $("share-btn").click();
  else if (k === "Escape") { if (!$("findbox").hidden) closeFind(); else closePanel(); }
});

// ---- Satellites ----
const sats = createSatellites({ scene, earth: meshes.earth, earthSize: sizeOf(bySlug.earth) });
const satOf = (key) => (typeof key === "string" && key.startsWith("sat:") ? sats.find(Number(key.slice(4))) : null);
const satPos = (s) => sats.positionOf(s, simTime, new THREE.Vector3());
function satFacts(s) {
  const d = sats.details(s, simTime);
  if (!d) return [["Status", "No valid position for this time"]];
  const f = [["Height above Earth", `${n0(d.alt)} km`]];
  if (d.speed) f.push(["Speed", mode === "learn" ? `${n0(d.speed * 3600)} km/h` : `${n0(d.speed, 2)} km/s`]);
  if (d.period) f.push(["Once around Earth", d.period < 200 ? `${n0(d.period)} minutes` : `${n0(d.period / 60, 1)} hours`]);
  if (d.launched && /^\d{4}$/.test(d.launched)) f.push(["Launched", d.launched]);
  if (mode === "fan") {
    f.push(["NORAD ID", String(s.id)], ["Inclination", `${n0(d.inc, 2)}°`], ["Eccentricity", d.ecc.toFixed(5)], ["Elements from", d.epoch.replace("T", " ").slice(0, 16) + " UTC"]);
  }
  // how old the orbit data (TLE) is: the older, the less exact the position
  const ageH = (Date.now() - Date.parse(d.epoch.endsWith("Z") ? d.epoch : d.epoch + "Z")) / 3600e3;
  if (isFinite(ageH)) f.push(["Orbit data age", (ageH < 48 ? tf("{0} hours", n0(Math.max(0, ageH))) : tf("{0} days", n0(ageH / 24, 1))) + (ageH > 72 ? " · " + tx("position may be off by tens of km") : "")]);
  return f;
}
function renderSatPanel(s) {
  const c = CATS[s.cat], p = $("panel");
  const name = { 25544: "International Space Station (ISS)", 48274: "Tiangong space station" }[s.id] || s.name;
  p.innerHTML = `<button type="button" class="x" aria-label="Close">×</button>
<h2><span class="dot" style="background:${c.color}"></span></h2>
<p class="kind"></p><p></p><dl>${satFacts(s).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
${s.cat === "station" ? '<button type="button" class="linkbtn" id="pp-pass">When can I see it?</button>' : ""}${srcLine("Orbital elements from CelesTrak, position computed with satellite.js")}`;
  // names come from an external catalogue: set as text, never as HTML
  p.querySelector("h2").append(name);
  p.querySelector(".kind").textContent = c.label;
  p.querySelectorAll("p")[1].textContent = c[mode || "curious"];
  p.querySelector(".x").addEventListener("click", closePanel);
  p.querySelector("#pp-pass")?.addEventListener("click", () => openPasses(s.id));
}
function renderLegend() {
  const l = $("legend");
  l.hidden = !sats.visible || !sats.ready;
  if (l.hidden) return;
  const counts = {};
  for (const s of sats.sats) counts[s.cat] = (counts[s.cat] || 0) + 1;
  l.innerHTML = Object.entries(CATS).map(([k, c]) => `<span><i style="background:${c.color}"></i>${c.label} <b>${n0(counts[k] || 0)}</b></span>`).join("") +
    `<small>Elements from CelesTrak${sats.at ? `, ${fmtLocal(new Date(sats.at))}` : ""}. Heights not to scale.</small>`;
}
$("sat-btn").addEventListener("click", () => {
  sats.setVisible(!sats.visible);
  $("sat-btn").setAttribute("aria-pressed", String(sats.visible));
  if (sats.visible) sats.update(simTime, true);
  renderLegend();
});
sats.load().then(() => {
  if (sats.error) { $("sat-btn").title = tf("Satellites unavailable: {0}", sats.error); $("sat-btn").disabled = true; return; }
  for (const [id, nm] of [[25544, "ISS"], [48274, "Tiangong"]]) {
    const s = sats.find(id);
    if (s) addLabel(`sat:${id}`, nm, () => satPos(s), () => 0.05, "sat", 12);
  }
  renderLegend();
  if (params.get("focus")?.startsWith("sat:")) select(params.get("focus"));
  if (passDlg.open) openPasses(25544);
  if (params.get("passes")) whenMode(() => openPasses(25544));
});

// ---- Visible passes of the space stations ----
const passDlg = document.createElement("dialog");
passDlg.className = "modes passes";
passDlg.dataset.clarityMask = "true"; // shows where the visitor is
document.body.appendChild(passDlg);
let where = null;
async function locate() {
  if (where) return where;
  try {
    const r = await fetch("/api/where");
    const j = await r.json();
    if (j.lat != null) where = { lat: j.lat, lon: j.lon, label: [j.city, j.country].filter(Boolean).join(", ") || "your area", approx: true };
  } catch { /* no location */ }
  return where;
}
const PASS_TEXT = {
  curious: "Look for a bright star that glides across the sky without blinking. It takes a few minutes and then fades away.",
  learn: "The station circles Earth about every 90 minutes at about 28,000 km/h. We can see it only when it is lit by the Sun while our sky is already dark, so just after sunset or before sunrise.",
  fan: "Passes above 10° elevation in the next 3 days, from SGP4 with the current CelesTrak elements. Visible = station sunlit and Sun below −6° at the observer.",
};
async function openPasses(id = 25544) {
  passDlg.innerHTML = '<form method="dialog"><h2>Spot a space station</h2><p>Finding your location…</p><button value="x">Close</button></form>';
  if (!passDlg.open) passDlg.showModal();
  const loc = await locate();
  renderPasses(id, loc);
}
function renderPasses(id, loc) {
  const f = document.createElement("form");
  f.method = "dialog";
  const stations = [[25544, "ISS"], [48274, "Tiangong"]].filter(([i]) => sats.find(i));
  f.innerHTML = `<h2 tabindex="-1" autofocus>Spot a space station</h2><p class="pt"></p>
<div class="seg">${stations.map(([i, nm]) => `<button type="button" data-id="${i}" aria-pressed="${i === id}">${nm}</button>`).join("")}</div>
<p class="loc"></p><div class="plist"></div>
<p><button type="button" id="geo">Use my exact location</button> <button value="x">Close</button></p>`;
  f.querySelector(".pt").textContent = PASS_TEXT[mode || "curious"];
  f.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => renderPasses(Number(b.dataset.id), loc)));
  f.querySelector("#geo").addEventListener("click", () => {
    navigator.geolocation?.getCurrentPosition((g) => { where = { lat: g.coords.latitude, lon: g.coords.longitude, label: "your location", approx: false }; renderPasses(id, where); },
      () => { f.querySelector(".loc").textContent = "Location permission was not given."; }, { timeout: 10000 });
  });
  const list = f.querySelector(".plist"), s = sats.find(id);
  if (!s) list.textContent = "Satellite data is not available right now.";
  else if (!loc) list.textContent = "We could not tell where you are. Use your exact location.";
  else {
    f.querySelector(".loc").textContent = tf(loc.approx ? "For {0} ({1}°, {2}°), approximate. Times in your time zone" : "For {0} ({1}°, {2}°). Times in your time zone", loc.label, loc.lat.toFixed(2), loc.lon.toFixed(2)) + ".";
    const ps = passes(s, loc.lat, loc.lon, new Date(), 72);
    const vis = ps.filter((x) => x.visible);
    const show = mode === "fan" ? ps : vis;
    if (!show.length) list.textContent = ps.length ? "It passes over you in the next 3 days, but only in daylight or in Earth's shadow, so you cannot see it." : "It does not pass over you in the next 3 days.";
    else {
      const t = document.createElement("table");
      t.className = "facts";
      t.innerHTML = `<thead><tr><th>When</th><th>Look</th><th>Highest</th>${mode === "fan" ? "<th>Visible</th>" : ""}</tr></thead>`;
      const tb = document.createElement("tbody");
      for (const x of show.slice(0, 8)) {
        const tr = document.createElement("tr");
        const when = x.start.toLocaleString(LOCALE, { weekday: "short", hour: "2-digit", minute: "2-digit" });
        tr.innerHTML = `<td>${when}<br><small>${x.minutes} min</small></td><td>${tf("from {0} to {1}", tw(x.startDir), tw(x.endDir))}</td><td>${n0(x.maxEl)}° ${x.maxEl > 60 ? "(almost overhead)" : ""}</td>${mode === "fan" ? `<td>${x.visible ? "yes" : "no"}</td>` : ""}`;
        tb.appendChild(tr);
      }
      t.appendChild(tb);
      list.appendChild(t);
    }
  }
  passDlg.replaceChildren(f);
}
$("pass-btn").addEventListener("click", () => openPasses(25544));

// ---- Space weather ----
const sw = createSpaceWeather({ scene, earth: meshes.earth, earthSize: sizeOf(bySlug.earth) });
const swDlg = document.createElement("dialog");
swDlg.className = "modes swdlg";
document.body.appendChild(swDlg);
async function openSpaceWeather() {
  const loc = await locate();
  swDlg.innerHTML = `<form method="dialog"><h2 tabindex="-1" autofocus>Space weather</h2>${sw.html(mode || "curious", loc)}<p><button value="x">Close</button></p></form>`;
  if (!swDlg.open) swDlg.showModal();
}
$("sw-btn").addEventListener("click", openSpaceWeather);
// ---- Space today: launches, people in space, asteroids, fireballs, news ----
const today = createToday({ scene, earth: meshes.earth, earthSize: sizeOf(bySlug.earth) });
const tdDlg = document.createElement("dialog");
tdDlg.className = "modes swdlg";
document.body.appendChild(tdDlg);
let tdTimer = null;
function openToday() {
  tdDlg.innerHTML = `<form method="dialog"><h2 tabindex="-1" autofocus>Space today</h2>${today.html(mode || "curious")}<p><button value="x">Close</button></p></form>`;
  if (!tdDlg.open) tdDlg.showModal();
  clearInterval(tdTimer);
  tdTimer = setInterval(() => today.tick(tdDlg), 1000);
}
tdDlg.addEventListener("close", () => clearInterval(tdTimer));
$("today-btn").addEventListener("click", openToday);
today.load().then(() => { if (tdDlg.open) openToday(); if (params.get("today")) whenMode(openToday); });

// ---- Sky tonight: star map for the visitor's place, clouds, planets, events ----
const sky = createSky();
const toSceneEcl = (e) => { const r = Math.hypot(e.x, e.y, e.z); if (!r) return new THREE.Vector3(); const k = distScale(r) / r; return new THREE.Vector3(e.x * k, e.z * k, -e.y * k); };
const beyond = createBeyond({ scene, addLabel, extras, toSceneEcl, meshes, sizeOf, bySlug, moonTexture });
const beyondReady = beyond.load();
beyondReady.then(() => { const f = params.get("focus"); if (f && extras[f]) whenMode(() => select(f)); });
sky.load().then((d) => beyond.setStars(d, dust)).catch(() => {});
// ---- Guided tours ----
const tours = createTours({
  select: (k) => { if (bySlug[k] || extras[k] || satOf(k)) select(k); },
  setTime: (d) => { simTime = d; live = false; buildOrbits(simTime); updateTimeUi(); },
  setSpeed: (sec) => { const k = SPEEDS.indexOf(sec); if (k >= 0) { speedIdx = k; live = false; updateTimeUi(); } },
  mode: () => mode,
});
const tourDlg = document.createElement("dialog");
tourDlg.className = "modes";
document.body.appendChild(tourDlg);
function openTours() {
  tourDlg.innerHTML = `<form method="dialog"><h2 tabindex="-1" autofocus>Guided tours</h2><p class="pt"></p>${tours.listHtml()}<p><button value="x">Close</button></p></form>`;
  tourDlg.querySelector(".pt").textContent = TOUR_TEXT[mode || "curious"];
  tourDlg.querySelectorAll("[data-tour]").forEach((b) => b.addEventListener("click", () => {
    const v = tourDlg.querySelector(".tvoice")?.checked ?? false;
    tourDlg.close(); tours.start(b.dataset.tour, { voice: v, auto: v });
  }));
  tourDlg.showModal();
}
$("tour-btn").addEventListener("click", openTours);
// ?tour=id starts a tour; &voice=1 reads it aloud and plays it by itself (browsers allow speech only after a tap,
// which the mode choice or the tap on a lesson link provides)
if (params.get("tour")) whenMode(() => beyondReady.then(() => tours.start(params.get("tour"), params.get("voice") ? { voice: true, auto: true } : {})));

// ---- A picture of this moment: the 3D view, the visible labels and the date, as a PNG ----
function snapshot(title) {
  renderer.render(scene, camera);
  const src = renderer.domElement, w = src.width, h = src.height, k = w / stage.clientWidth;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.drawImage(src, 0, 0);
  g.font = `${12 * k}px system-ui, sans-serif`; g.textBaseline = "middle";
  for (const L of labelList) {
    if (L.el.style.display === "none") continue;
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(L.el.style.transform);
    if (!m) continue;
    g.fillStyle = getComputedStyle(L.el).color;
    g.fillText(L.el.textContent, Number(m[1]) * k + 4 * k, Number(m[2]) * k);
  }
  g.fillStyle = "rgba(5,7,13,0.75)"; g.fillRect(0, h - 64 * k, w, 64 * k);
  g.fillStyle = "#e8ecf5"; g.font = `bold ${20 * k}px system-ui, sans-serif`;
  g.fillText(title, 16 * k, h - 42 * k);
  g.fillStyle = "#9aa4ba"; g.font = `${13 * k}px system-ui, sans-serif`;
  g.fillText(`${fmtLocal(simTime)} · ${fmtUtc(simTime)} · orbitnow.space`, 16 * k, h - 18 * k);
  c.toBlob((blob) => {
    if (!blob) return;
    const name = `orbit-now-${simTime.toISOString().slice(0, 16).replace(":", "")}.png`;
    const file = new File([blob], name, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) {
      navigator.share({ files: [file], title }).catch(() => {});
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, "image/png");
}

// ---- Share this view: the link keeps what is selected and, when time is not live, the moment shown ----
const shareDlg = document.createElement("dialog");
shareDlg.className = "modes";
document.body.appendChild(shareDlg);
function shareUrl() {
  const u = new URL(location.origin + PREFIX + "/");
  if (selected) u.searchParams.set("focus", selected);
  if (!live) u.searchParams.set("t", simTime.toISOString().slice(0, 16) + "Z");
  return u.toString();
}
function shareTitle() {
  const what = selected ? (bySlug[selected]?.name || labelList.find((l) => l.key === selected)?.el.textContent || "") : "";
  return what ? `${what} right now in Orbit Now` : "The Solar System right now, live in 3D";
}
$("share-btn").addEventListener("click", () => {
  const url = shareUrl(), title = shareTitle();
  if (navigator.share && matchMedia("(pointer: coarse)").matches) { navigator.share({ title, url }).catch(() => {}); return; }
  const e = encodeURIComponent, links = [
    ["X", `https://x.com/intent/post?url=${e(url)}&text=${e(title)}`],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${e(url)}`],
    ["LinkedIn", `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}`],
    ["Bluesky", `https://bsky.app/intent/compose?text=${e(title + " " + url)}`],
    ["Reddit", `https://www.reddit.com/submit?url=${e(url)}&title=${e(title)}`],
    ["WhatsApp", `https://wa.me/?text=${e(title + " " + url)}`],
    ["Email", `mailto:?subject=${e(title)}&body=${e(url)}`],
  ];
  shareDlg.innerHTML = `<form method="dialog"><h2 tabindex="-1" autofocus>Share this view</h2><p class="pt"></p>
<p><input class="shurl" readonly aria-label="Link to this view"></p>
<div class="share">${links.map(([n, h]) => `<a href="${h}">${n}</a>`).join("")}<button type="button" class="sh-copy">Copy link</button>${navigator.share ? '<button type="button" class="sh-native">More…</button>' : ""}</div>
<p><button type="button" class="sh-png">Save a picture of this moment</button></p>
<details class="sh-embed"><summary>Embed on your website</summary><p class="small">Copy this code into your page. The model runs live inside it, without the menus.</p><textarea class="emb" readonly rows="3" aria-label="Embed code"></textarea><button type="button" class="sh-embcopy">Copy code</button></details>
<p><button value="x">Close</button></p></form>`;
  shareDlg.querySelector(".pt").textContent = selected || !live ? "The link opens the model at this object" + (live ? "." : " and at the moment shown.") : "The link opens the live model.";
  shareDlg.querySelector(".shurl").value = url;
  const eu = new URL(url); eu.searchParams.set("embed", "1");
  const code = `<iframe src="${eu}" width="800" height="500" style="border:0;max-width:100%" title="Orbit Now: the Solar System right now" loading="lazy" allowfullscreen></iframe>`;
  shareDlg.querySelector(".emb").value = code;
  shareDlg.querySelector(".sh-embcopy").addEventListener("click", (ev) => { navigator.clipboard?.writeText(code).then(() => { ev.target.textContent = "Code copied"; }).catch(() => shareDlg.querySelector(".emb").select()); });
  shareDlg.querySelector(".sh-copy").addEventListener("click", (ev) => {
    navigator.clipboard?.writeText(url).then(() => { ev.target.textContent = "Link copied"; }).catch(() => { shareDlg.querySelector(".shurl").select(); });
  });
  shareDlg.querySelector(".sh-native")?.addEventListener("click", () => navigator.share({ title, url }).catch(() => {}));
  shareDlg.querySelector(".sh-png").addEventListener("click", () => snapshot(title));
  shareDlg.showModal();
});

$("craft-btn").addEventListener("click", () => {
  const on = $("craft-btn").getAttribute("aria-pressed") !== "true";
  $("craft-btn").setAttribute("aria-pressed", String(on));
  beyond.setVisible(on);
});
// links to other sites (news, sources) open in a new tab with nofollow, like the static pages
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href]");
  if (a && /^https?:/.test(a.href) && a.host !== location.host) { a.target = "_blank"; a.rel = "nofollow noopener"; }
}, true);
const skyDlg = document.createElement("dialog");
skyDlg.className = "modes swdlg skydlg";
skyDlg.dataset.clarityMask = "true"; // shows where the visitor is
document.body.appendChild(skyDlg);
function openSky() {
  sky.open(skyDlg, { mode: () => mode, locate, setLoc: (l) => { where = l; }, date: live ? null : simTime })
    .catch((e) => { console.log("sky", e); });
}
$("sky-btn").addEventListener("click", openSky);
if (params.get("sky")) whenMode(openSky);

const kpButton = () => { const k = sw.kpNow(); if (k) $("sw-btn").textContent = `Space weather · Kp ${kpLevel(k.kp)}`; };
setInterval(() => { if (document.visibilityState === "visible") sw.load().then(kpButton); }, 30 * 60e3); // a page left open
sw.load().then(() => {
  kpButton();
  if (swDlg.open) openSpaceWeather();
  if (params.get("sw")) whenMode(openSpaceWeather);
});

// Click on a body in 3D
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  const r = renderer.domElement.getBoundingClientRect();
  mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObjects(Object.values(meshes), true)[0];
  let o = hit?.object;
  while (o && !o.userData.slug) o = o.parent;
  if (o) return select(o.userData.slug);
  const s = sats.pick(ray);
  if (s) select(`sat:${s.id}`);
});
controls.addEventListener("start", () => { follow = false; });

// ---- Positions ----
function place() {
  for (const b of bodies) {
    if (b.slug === "sun" || b.slug === "moon") continue;
    meshes[b.slug].position.copy(toScene(A.HelioVector(BODY[b.slug], simTime)));
  }
  // The Moon: true direction from Earth, distance enlarged so it is visible next to Earth
  const g = A.GeoMoon(simTime);
  const dir = toScene(g).normalize();
  meshes.moon.position.copy(meshes.earth.position).addScaledVector(dir, sizeOf(bySlug.earth) * 4);
  // Earth turns for real (continents match the aurora, launch sites and satellites); the Moon shows Earth one face
  earthFrame(simTime, meshes.earth.position, 1, meshes.earth.matrix).multiply(LOCAL_TO_ECEF);
  meshes.moon.lookAt(meshes.earth.position);
  meshes.moon.rotateY(-Math.PI / 2);
  // other worlds: the surface pattern turns at the real rate (the globe itself keeps its tilt and rings)
  const hours = (simTime.getTime() - 946728000000) / 3600e3;
  for (const slug in SPIN_H) { const t = meshes[slug]?.material.map; if (t) t.offset.x = -((hours / SPIN_H[slug]) % 1); }
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.userData.shift = undefined; // re-apply the phone view offset for the new size
  camera.clearViewOffset();
}
addEventListener("resize", resize);

const v = new THREE.Vector3();
function placeLabels(now = performance.now()) {
  const w = stage.clientWidth, h = stage.clientHeight, shown = [];
  for (const L of labelList) {
    const P = L.pos();
    v.copy(P).project(camera);
    const el = L.el;
    // station labels only when the camera is near Earth, otherwise they cover the planet labels
    const show = (!L.vis || L.vis()) && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && (L.maxDist === Infinity || camera.position.distanceTo(P) < L.maxDist || L.key === selected);
    el.style.display = show ? "" : "none";
    if (!show) continue;
    // keep the label just right of the body's disc, however close the camera is
    const dist = camera.position.distanceTo(P);
    const px = (L.size() / (dist * Math.tan((camera.fov * Math.PI) / 360))) * (h / 2);
    L.x = ((v.x + 1) / 2) * w + Math.min(px, w / 3); L.y = ((1 - v.y) / 2) * h;
    el.style.transform = `translate(${L.x}px, ${L.y}px)`;
    el.classList.toggle("sel", L.key === selected);
    shown.push(L);
  }
  // labels that would overlap one with a higher priority are hidden (the selected one always wins)
  if (now - lastMeasure > 2000) { lastMeasure = now; for (const L of shown) { L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; } }
  shown.sort((a, b) => (b.key === selected) - (a.key === selected) || a.prio - b.prio || RANK(a.key) - RANK(b.key));
  const kept = [];
  for (const L of shown) {
    if (!L.w) { L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; }
    // try the spot itself, then one line below or above; only if all three are taken, hide the label
    const free = (y) => !kept.some((K) => L.x < K.x + K.w && K.x < L.x + L.w && Math.abs(y - K.y) < (L.h + K.h) / 2);
    const y = [L.y, L.y + L.h, L.y - L.h].find(free);
    if (y == null) { L.el.style.display = "none"; continue; }
    if (y !== L.y) { L.y = y; L.el.style.transform = `translate(${L.x}px, ${y}px)`; }
    kept.push(L);
  }
}
let lastMeasure = 0;
const ORDER = ["sun", "earth", "jupiter", "saturn", "mars", "venus", "mercury", "uranus", "neptune", "pluto", "moon"];
const RANK = (k) => { const i = ORDER.indexOf(k); return i < 0 ? 99 : i; };

let prev = performance.now(), lastPanel = 0, lastOrbit = simTime.getTime(), lastSat = simTime.getTime();
let lowRes = false, slowT = 0, slowN = 0;
function frame(now) {
  const dt = Math.min(0.25, (now - prev) / 1000);
  prev = now;
  // slow device: after a few seconds below about 24 frames per second, draw fewer pixels
  if (!lowRes && document.visibilityState === "visible") {
    slowT += dt; slowN++;
    if (slowT > 4) { if (slowN / slowT < 24 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); resize(); lowRes = true; } slowT = 0; slowN = 0; }
  }
  if (live) simTime = new Date();
  else simTime = new Date(simTime.getTime() + SPEEDS[speedIdx] * dt * 1000);
  // Orbits drift slowly (Pluto, precession); refresh them after a long jump in time
  if (Math.abs(simTime.getTime() - lastOrbit) > 3650 * 864e5) { buildOrbits(simTime); lastOrbit = simTime.getTime(); }
  place();
  sats.update(simTime, Math.abs(simTime - lastSat) > 6 * 3600e3);
  sw.update(simTime);
  today.update(simTime);
  beyond.update(simTime);
  lastSat = simTime.getTime();
  if (follow && selected) {
    const so = satOf(selected);
    const ex = extras[selected];
    const target = so ? satPos(so) : ex ? ex.pos() : meshes[selected].position;
    const delta = target.clone().sub(controls.target);
    controls.target.add(delta.multiplyScalar(REDUCED ? 1 : 0.12));
    camera.position.add(delta);
    const want = (so ? 3.5 : ex ? ex.near : Math.max(6, sizeOf(bySlug[selected]) * 16)) * (stage.clientWidth < 640 ? 1.6 : 1);
    const off = camera.position.clone().sub(controls.target);
    if (off.length() > want * 1.02) camera.position.copy(controls.target).add(off.multiplyScalar(0.94));
  }
  // On phones the info panel covers the top: shift the picture down so the selected body stays visible
  const w = stage.clientWidth, h = stage.clientHeight, shift = w < 640 && selected && !$("panel").hidden;
  if (shift !== camera.userData.shift) {
    camera.userData.shift = shift;
    if (shift) camera.setViewOffset(w, h, 0, -0.17 * h, w, h); else camera.clearViewOffset();
  }
  controls.update();
  renderer.render(scene, camera);
  placeLabels();
  if (now - lastPanel > 500) {
    lastPanel = now;
    updateTimeUi();
    if (selected && !$("panel").hidden) {
      const dl = $("panel").querySelector("dl");
      if (dl && extras[selected]) {
        const tmp = document.createElement("div");
        tmp.innerHTML = extras[selected].html(mode || "curious", simTime);
        const nd = tmp.querySelector("dl");
        if (nd) dl.innerHTML = nd.innerHTML;
      } else if (dl && (satOf(selected) || bySlug[selected])) dl.innerHTML = (satOf(selected) ? satFacts(satOf(selected)) : liveFacts(bySlug[selected])).map(([k, val]) => `<dt>${k}</dt><dd>${val}</dd>`).join("");
    }
  }
  requestAnimationFrame(frame);
}

resize();
buildOrbits(simTime);
place();
updateTimeUi();
if (params.get("focus") && bySlug[params.get("focus")]) select(params.get("focus"));
if (!mode) dlg.showModal();
requestAnimationFrame(frame);

// after the first frames, so the planets are in place and the opening camera does not override the view
if (params.get("view") && VIEWS.some(([v]) => v === params.get("view"))) setTimeout(() => setView(params.get("view")), 400);
if (EMBED) {
  const a = document.createElement("a");
  const full = new URL(location.href); full.searchParams.delete("embed");
  a.className = "embed-link"; a.href = full.href; a.target = "_blank"; a.rel = "noopener"; a.textContent = "Orbit Now ↗";
  stage.appendChild(a);
}
