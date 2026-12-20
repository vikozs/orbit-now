// Orbit Now: live 3D model of the Solar System. Positions are computed in the browser with
// Astronomy Engine (MIT) for the displayed moment; nothing is fetched from external sources.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import * as A from "astronomy-engine";
import DATA from "../content/bodies.json";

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
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
stage.appendChild(renderer.domElement);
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

// Faint background dust (decorative; real stars arrive with the night-sky layer)
{
  const g = new THREE.BufferGeometry(), n = 1500, p = new Float32Array(n * 3);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, r = 1500;
    p.set([r * Math.sqrt(1 - u * u) * Math.cos(t), r * u, r * Math.sqrt(1 - u * u) * Math.sin(t)], i * 3);
  }
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x8890a8, size: 1.2, sizeAttenuation: false })));
}

const meshes = {};
for (const b of bodies) {
  const geo = new THREE.SphereGeometry(sizeOf(b), 48, 24);
  const mat = b.slug === "sun"
    ? new THREE.MeshBasicMaterial({ color: b.color })
    : new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.9, metalness: 0 });
  const m = new THREE.Mesh(geo, mat);
  m.userData.slug = b.slug;
  if (b.rings) {
    const r0 = sizeOf(b) * 1.25, r1 = sizeOf(b) * 2.3;
    const ring = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 96), new THREE.MeshBasicMaterial({ color: 0xcdbb8a, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }));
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

// Orbits: sampled once per scale over one full period
const orbitGroup = new THREE.Group();
scene.add(orbitGroup);
function buildOrbits(at) {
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
const labels = {};
for (const b of bodies) {
  const el = document.createElement("button");
  el.className = "label";
  el.type = "button";
  el.textContent = b.name;
  el.addEventListener("click", () => select(b.slug));
  labelLayer.appendChild(el);
  labels[b.slug] = el;
}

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
  <div class="speed" id="t-speed"></div>
</div>
<div class="scalebar">
  <button type="button" id="scale">Distances: compressed</button>
  <button type="button" id="mode-btn"></button>
</div>
<aside class="panel" id="panel" hidden aria-live="polite"></aside>
<p class="note">Sizes and distances are not to scale. Positions are computed for the time shown.</p>`;
stage.appendChild(ui);
const $ = (id) => document.getElementById(id);

function fmtLocal(d) {
  return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
function fmtUtc(d) {
  return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}
function updateTimeUi() {
  $("t-local").textContent = fmtLocal(simTime) + (live ? " · live" : "");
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
});

// ---- Mode chooser ----
const dlg = document.createElement("dialog");
dlg.className = "modes";
dlg.innerHTML = `<form method="dialog"><h2>What brings you here?</h2><p>Pick how much detail you want. You can change it any time.</p>
<div class="mode-list">${Object.entries(MODES).map(([k, m]) => `<button value="${k}"><span class="mi">${m.icon}</span><b>${m.label}</b><span>${m.text}</span></button>`).join("")}</div></form>`;
document.body.appendChild(dlg);
dlg.addEventListener("close", () => {
  if (MODES[dlg.returnValue]) { mode = dlg.returnValue; store.set("on-mode", mode); }
  if (!mode) mode = "curious";
  $("mode-btn").textContent = `${MODES[mode].icon} ${MODES[mode].label}`;
  if (selected) renderPanel();
});
$("mode-btn").addEventListener("click", () => dlg.showModal());
$("mode-btn").textContent = mode ? `${MODES[mode].icon} ${MODES[mode].label}` : "Choose mode";

// ---- Selection and info panel ----
let selected = null;
let follow = false;
function select(slug) {
  selected = slug;
  follow = true;
  const url = new URL(location.href);
  url.searchParams.set("focus", slug);
  history.replaceState(null, "", url);
  renderPanel();
  $("panel").hidden = false;
}
const n0 = (x, d = 0) => x.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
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
    const c = A.Constellation(eq.ra, eq.dec);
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
  const b = bySlug[selected];
  if (!b) return;
  const text = mode === "learn" ? b.school : mode === "fan" ? b.fan : b.short;
  const p = $("panel");
  p.innerHTML = `<button type="button" class="x" aria-label="Close">×</button>
<h2><span class="dot" style="background:${b.color}"></span>${b.name}</h2>
<p class="kind">${b.kind}</p>
<p>${text}</p>
<dl>${liveFacts(b).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
<a href="/solar-system/${b.slug}/">More about ${b.name} →</a>`;
  p.querySelector(".x").addEventListener("click", () => { p.hidden = true; selected = null; follow = false; });
}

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
  if (o) select(o.userData.slug);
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
  meshes.moon.position.copy(meshes.earth.position).addScaledVector(dir, sizeOf(bySlug.earth) + 0.9);
  // Spin (cosmetic): one turn per Earth day, slowed down for readability
  meshes.earth.rotation.y = ((simTime.getTime() / 864e5) % 1) * Math.PI * 2;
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
function placeLabels() {
  const w = stage.clientWidth, h = stage.clientHeight;
  for (const b of bodies) {
    v.copy(meshes[b.slug].position).project(camera);
    const el = labels[b.slug];
    const show = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    el.style.display = show ? "" : "none";
    if (!show) continue;
    // keep the label just right of the body's disc, however close the camera is
    const dist = camera.position.distanceTo(meshes[b.slug].position);
    const px = (sizeOf(b) / (dist * Math.tan((camera.fov * Math.PI) / 360))) * (h / 2);
    el.style.transform = `translate(${((v.x + 1) / 2) * w + Math.min(px, w / 3)}px, ${((1 - v.y) / 2) * h}px)`;
    el.classList.toggle("sel", b.slug === selected);
  }
}

let prev = performance.now(), lastPanel = 0, lastOrbit = simTime.getTime();
function frame(now) {
  const dt = Math.min(0.25, (now - prev) / 1000);
  prev = now;
  if (live) simTime = new Date();
  else simTime = new Date(simTime.getTime() + SPEEDS[speedIdx] * dt * 1000);
  // Orbits drift slowly (Pluto, precession); refresh them after a long jump in time
  if (Math.abs(simTime.getTime() - lastOrbit) > 3650 * 864e5) { buildOrbits(simTime); lastOrbit = simTime.getTime(); }
  place();
  if (follow && selected) {
    const target = meshes[selected].position;
    const delta = target.clone().sub(controls.target);
    controls.target.add(delta.multiplyScalar(0.12));
    camera.position.add(delta);
    const want = Math.max(6, sizeOf(bySlug[selected]) * 16) * (stage.clientWidth < 640 ? 1.6 : 1);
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
      if (dl) dl.innerHTML = liveFacts(bySlug[selected]).map(([k, val]) => `<dt>${k}</dt><dd>${val}</dd>`).join("");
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
