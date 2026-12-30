// Moons of the other planets, spacecraft, comets and the real stars behind the Solar System.
import { LOCALE, t as tx } from "./i18n.js";
import * as THREE from "three";
import * as A from "astronomy-engine";
import MOONS from "../content/moons.json";
import CRAFT from "../content/spacecraft.json";

const ROT = A.Rotation_EQJ_ECL();
const AU_KM = 149597870.7;
const C_KMS = 299792.458;
const K = 0.01720209895; // Gauss gravitational constant, rad/day
const jdOf = (d) => d.getTime() / 864e5 + 2440587.5;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const n0 = (x, d = 0) => x.toLocaleString(LOCALE, { maximumFractionDigits: d, minimumFractionDigits: d });
const kmWords = (km) => (km >= 1e9 ? `${n0(km / 1e9, 2)} billion km` : km >= 1e6 ? `${n0(km / 1e6, 1)} million km` : `${n0(km)} km`);
function lightWords(km) {
  const s = km / C_KMS;
  return s < 120 ? `${n0(s, 1)} seconds` : s < 7200 ? `${n0(s / 60, 1)} minutes` : `${n0(s / 3600, 1)} hours`;
}
// EQJ direction -> scene direction (ecliptic x, z up, -y)
function eqjDir(v) {
  const e = A.RotateVector(ROT, v);
  return new THREE.Vector3(e.x, e.z, -e.y).normalize();
}

export const LAYER_TEXT = {
  probes: {
    curious: "Robots we sent into space. Some are still working, billions of kilometres away.",
    learn: "Spacecraft travel for years to reach other worlds. Radio messages from the farthest ones take almost a day to reach us, even at the speed of light.",
    fan: "Positions from JPL Horizons (heliocentric, ecliptic J2000), sampled every 2 days for ±60 days and interpolated.",
  },
  comets: {
    curious: "Icy visitors that grow bright tails when they come close to the Sun.",
    learn: "A comet is a lump of ice and dust a few kilometres wide. Near the Sun the ice turns to gas and pushes out a tail that always points away from the Sun.",
    fan: "Two-body Kepler orbits from current osculating elements (JPL SBDB). Planetary perturbations are ignored, so positions far from the epoch are approximate.",
  },
};

// Kepler orbit -> heliocentric ecliptic position (AU)
export function keplerPos(c, jd) {
  const e = c.e, q = c.q, D = Math.PI / 180;
  let xp, yp;
  if (e < 0.9999) {
    const a = q / (1 - e), n = K / Math.pow(a, 1.5);
    let M = (n * (jd - c.tp)) % (2 * Math.PI);
    let E = e < 0.8 ? M : Math.PI * Math.sign(M || 1);
    for (let i = 0; i < 60; i++) { const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= dE; if (Math.abs(dE) < 1e-10) break; }
    xp = a * (Math.cos(E) - e); yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  } else {
    const ee = Math.max(e, 1.0001), a = q / (ee - 1), n = K / Math.pow(a, 1.5);
    const M = n * (jd - c.tp);
    let H = Math.asinh(M / ee);
    for (let i = 0; i < 60; i++) { const dH = (ee * Math.sinh(H) - H - M) / (ee * Math.cosh(H) - 1); H -= dH; if (Math.abs(dH) < 1e-10) break; }
    xp = a * (ee - Math.cosh(H)); yp = a * Math.sqrt(ee * ee - 1) * Math.sinh(H);
  }
  const O = c.om * D, w = c.w * D, i = c.i * D;
  const cO = Math.cos(O), sO = Math.sin(O), cw = Math.cos(w), sw = Math.sin(w), ci = Math.cos(i), si = Math.sin(i);
  return {
    x: (cO * cw - sO * sw * ci) * xp + (-cO * sw - sO * cw * ci) * yp,
    y: (sO * cw + cO * sw * ci) * xp + (-sO * sw + cO * cw * ci) * yp,
    z: sw * si * xp + cw * si * yp,
  };
}
export function periodYears(c) { return c.e < 1 ? Math.pow(c.q / (1 - c.e), 1.5) : null; }

export function createBeyond({ scene, addLabel, extras, toSceneEcl, meshes, sizeOf, bySlug, moonTexture }) {
  const api = {};
  // ---- moons ----
  const moonGroup = new THREE.Group();
  scene.add(moonGroup);
  const maxA = {};
  for (const m of MOONS.moons) maxA[m.planet] = Math.max(maxA[m.planet] || 0, m.a_km);
  const moonObjs = MOONS.moons.map((m, k) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.035, 0.7 * sizeOf(m)), 24, 12),
      new THREE.MeshStandardMaterial({ color: m.color, roughness: 0.95 }));
    moonGroup.add(mesh);
    const o = { m, mesh, phase: k * 2.399 };
    const near = () => sizeOf(bySlug[m.planet]) * 16;
    addLabel(`moon:${m.slug}`, m.name, () => mesh.position, () => mesh.geometry.parameters.radius, "small", near() * 1.8);
    extras[`moon:${m.slug}`] = {
      pos: () => mesh.position,
      near: Math.max(1.2, near() * 0.35),
      html: (mode) => {
        const planet = bySlug[m.planet].name;
        const text = mode === "learn" ? m.school : mode === "fan" ? m.fan : m.short;
        const facts = [["Width", `${n0(m.radius_km * 2)} km`], ["Once around " + planet, `${n0(Math.abs(m.period_days), 1)} days${m.period_days < 0 ? " (backwards)" : ""}`]];
        if (mode !== "curious") facts.push([`Distance from ${planet}`, `${n0(m.a_km)} km`]);
        if (mode === "fan") facts.push(["Position", m.exact ? "computed (Astronomy Engine)" : "illustrative place on a circular orbit"]);
        return `<h2><span class="dot" style="background:${m.color}"></span>${esc(m.name)}</h2><p class="kind">moon of ${esc(planet)}</p><p>${esc(text)}</p>
<dl>${facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl><a href="/solar-system/moons/#${m.slug}">All the moons →</a>`;
      },
    };
    return o;
  });
  const tex = () => { for (const o of moonObjs) { const t = moonTexture?.(o.m.color, 50 + o.phase * 7); if (t) { o.mesh.material.map = t; o.mesh.material.color.set(0xffffff); o.mesh.material.needsUpdate = true; } } };
  (window.requestIdleCallback || setTimeout)(tex);

  function placeMoons(date) {
    const t = A.MakeTime(date), jm = A.JupiterMoons(t), jd = jdOf(date);
    for (const o of moonObjs) {
      const m = o.m, pm = meshes[m.planet];
      const ps = sizeOf(bySlug[m.planet]);
      const r = ps * (1.5 + 2.6 * Math.sqrt(m.a_km / maxA[m.planet]));
      let dir;
      if (m.exact) dir = eqjDir(jm[m.slug]);
      else {
        const th = (2 * Math.PI * (jd - 2451545)) / m.period_days + o.phase;
        const c = Math.cos(th), s = Math.sin(th);
        dir = m.planet === "saturn" ? new THREE.Vector3(c, 0.453 * s, -0.892 * s) : m.planet === "uranus" ? new THREE.Vector3(c, s, 0) : new THREE.Vector3(c, 0, -s);
      }
      o.mesh.position.copy(pm.position).addScaledVector(dir, r);
    }
  }

  // ---- spacecraft ----
  const probeGroup = new THREE.Group();
  scene.add(probeGroup);
  const probeGeo = new THREE.OctahedronGeometry(0.09);
  const probes = [];
  const about = Object.fromEntries(CRAFT.probes.map((p) => [p.id, p]));
  function addProbes(list) {
    for (const p of list) {
      const info = about[p.id] || { name: p.name, about: "" };
      const mesh = new THREE.Mesh(probeGeo, new THREE.MeshBasicMaterial({ color: 0x9fe3ff }));
      probeGroup.add(mesh);
      const o = { p, info, mesh, helio: null, vel: 0 };
      probes.push(o);
      const inner = Math.hypot(...p.pts[0]) < 2;
      addLabel(`craft:${p.id}`, info.name, () => mesh.position, () => 0.09, "small probe", inner ? 40 : Infinity, () => mesh.visible && probeGroup.visible);
      extras[`craft:${p.id}`] = {
        pos: () => mesh.position, near: 4,
        html: (mode, date) => {
          if (!o.helio) return `<h2>${esc(info.name)}</h2><p>We do not have its position for this date. Go back to today with the Now button.</p>`;
          const h = o.helio, rS = Math.hypot(h.x, h.y, h.z) * AU_KM;
          const ea = A.HelioVector(A.Body.Earth, date), ee = A.RotateVector(ROT, ea);
          const rE = Math.hypot(h.x - ee.x, h.y - ee.y, h.z - ee.z) * AU_KM;
          const facts = [["From the Sun", kmWords(rS)], ["From Earth", kmWords(rE)]];
          if (mode !== "curious") facts.push(["A radio message takes", lightWords(rE)]);
          if (o.vel) facts.push(["Speed around the Sun", `${n0(o.vel, 1)} km/s (${n0(o.vel * 3600)} km/h)`]);
          if (mode === "fan") facts.push(["Distance from Sun", `${n0(rS / AU_KM, 3)} AU`], ["Launched", `${esc(info.launched || "")} · ${esc(info.agency || "")}`]);
          const extra = mode === "learn" ? ` ${tx(LAYER_TEXT.probes.learn)}` : "";
          return `<h2><span class="dot" style="background:#9fe3ff"></span>${esc(info.name)}</h2><p class="kind">spacecraft</p><p>${esc(tx(info.about) + extra)}</p>
<dl>${facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl><a href="/spacecraft/">All spacecraft →</a>`;
        },
      };
    }
  }
  function placeProbes(date) {
    const jd = jdOf(date);
    for (const o of probes) {
      const { jd0, step, pts } = o.p;
      const f = (jd - jd0) / step;
      if (f < 0 || f > pts.length - 1) { o.mesh.visible = false; o.helio = null; continue; }
      const i = Math.min(pts.length - 2, Math.floor(f)), u = f - i, a = pts[i], b = pts[i + 1];
      o.helio = { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, z: a[2] + (b[2] - a[2]) * u };
      o.vel = (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * AU_KM) / (step * 86400);
      o.mesh.visible = true;
      o.mesh.position.copy(toSceneEcl(o.helio));
      o.mesh.rotation.y += 0.01;
    }
  }

  // ---- comets ----
  const cometGroup = new THREE.Group();
  scene.add(cometGroup);
  const comets = [];
  const cAbout = Object.fromEntries(CRAFT.comets.map((c) => [c.des, c]));
  // orbit drawn by true anomaly, only the part within 40 AU of the Sun (smooth for open and very long orbits)
  function orbitLine(c) {
    const pts = [], D = Math.PI / 180, e = c.e, p = c.q * (1 + e), rMax = 40;
    let nuMax = Math.PI;
    if (e >= 1 || p / (1 - e) > rMax) { const cosv = (p / rMax - 1) / e; nuMax = Math.acos(Math.max(-1, Math.min(1, cosv))); }
    const O = c.om * D, w = c.w * D, i = c.i * D;
    const cO = Math.cos(O), sO = Math.sin(O), cw = Math.cos(w), sw = Math.sin(w), ci = Math.cos(i), si = Math.sin(i);
    for (let k = 0; k <= 256; k++) {
      const nu = -nuMax + (2 * nuMax * k) / 256, r = p / (1 + e * Math.cos(nu));
      const xp = r * Math.cos(nu), yp = r * Math.sin(nu);
      pts.push(toSceneEcl({ x: (cO * cw - sO * sw * ci) * xp + (-cO * sw - sO * cw * ci) * yp, y: (sO * cw + cO * sw * ci) * xp + (-sO * sw + cO * cw * ci) * yp, z: sw * si * xp + cw * si * yp }));
    }
    return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x5fa88a, transparent: true, opacity: 0.45 }));
  }
  function addComets(list) {
    for (const c of list) {
      const info = cAbout[c.des] || { name: c.name, about: "" };
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: 0xc8fff0 }));
      const tail = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
        new THREE.LineBasicMaterial({ color: 0x9ff5da, transparent: true, opacity: 0.8 }));
      const o = { c, info, head, tail, line: orbitLine(c), helio: null };
      cometGroup.add(head, tail, o.line);
      comets.push(o);
      addLabel(`comet:${c.des}`, info.name, () => head.position, () => 0.07, "small comet", Infinity, () => head.visible && cometGroup.visible);
      extras[`comet:${c.des}`] = {
        pos: () => head.position, near: 4,
        html: (mode, date) => {
          const h = o.helio || keplerPos(c, jdOf(date)), rS = Math.hypot(h.x, h.y, h.z);
          const ea = A.RotateVector(ROT, A.HelioVector(A.Body.Earth, date));
          const rE = Math.hypot(h.x - ea.x, h.y - ea.y, h.z - ea.z) * AU_KM;
          const P = periodYears(c);
          // nearest perihelion to the shown date
          let tp = c.tp;
          if (P) tp += Math.round((jdOf(date) - c.tp) / (P * 365.25)) * P * 365.25;
          const peri = new Date((tp - 2440587.5) * 864e5);
          const facts = [["From the Sun", kmWords(rS * AU_KM)], ["From Earth", kmWords(rE)],
            [jdOf(date) < tp ? "Closest to the Sun" : "Was closest to the Sun", peri.toLocaleDateString(LOCALE, { year: "numeric", month: "short", day: "numeric" })]];
          if (mode !== "curious") facts.push(["Once around the Sun", P && P < 1e4 ? `${n0(P, 1)} years` : "never comes back"]);
          if (mode === "fan") facts.push(["Perihelion distance", `${n0(c.q, 3)} AU`], ["Eccentricity", n0(c.e, 4)], ["Inclination", `${n0(c.i, 1)}°`]);
          const tailTxt = rS < 3 ? " " + tx("It is close enough to the Sun to have a tail.") : "";
          const extra = mode === "learn" ? ` ${tx(LAYER_TEXT.comets.learn)}` : "";
          return `<h2><span class="dot" style="background:#9ff5da"></span>${esc(info.name)}</h2><p class="kind">comet</p><p>${esc(tx(info.about) + tailTxt + extra)}</p>
<dl>${facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl><a href="/spacecraft/#comets">All comets →</a>`;
        },
      };
    }
  }
  function placeComets(date) {
    const jd = jdOf(date);
    for (const o of comets) {
      const h = keplerPos(o.c, jd);
      o.helio = h;
      const r = Math.hypot(h.x, h.y, h.z);
      const p = toSceneEcl(h);
      o.head.position.copy(p);
      const show = r < 60;
      o.head.visible = show;
      // tail points away from the Sun; longer when closer
      const len = r < 4 ? Math.min(6, 2.2 / (r * r)) : 0;
      o.tail.visible = show && len > 0.05;
      if (o.tail.visible) {
        const a = o.tail.geometry.attributes.position;
        const d = p.clone().normalize().multiplyScalar(len).add(p);
        a.setXYZ(0, p.x, p.y, p.z); a.setXYZ(1, d.x, d.y, d.z); a.needsUpdate = true;
      }
    }
  }
  api.rebuildOrbits = () => { for (const o of comets) { cometGroup.remove(o.line); o.line.geometry.dispose(); o.line.material.dispose(); o.line = orbitLine(o.c); cometGroup.add(o.line); } };

  // ---- real stars behind everything ----
  api.setStars = (sky, dust) => {
    const groups = [[-2, 1.5, 3.2], [1.5, 3.5, 2.2], [3.5, 9, 1.3]];
    for (const [m0, m1, size] of groups) {
      const pos = [], col = [];
      const s = sky.stars;
      for (let i = 0; i < s.length; i += 4) {
        const mag = s[i + 2];
        if (mag < m0 || mag >= m1) continue;
        const ra = (s[i] * Math.PI) / 180, de = (s[i + 1] * Math.PI) / 180;
        const d = eqjDir({ x: Math.cos(de) * Math.cos(ra), y: Math.cos(de) * Math.sin(ra), z: Math.sin(de), t: null }).multiplyScalar(1500);
        pos.push(d.x, d.y, d.z);
        const bv = s[i + 3], b = Math.min(1, 0.35 + (6 - mag) * 0.13);
        const c = bv < 0 ? [0.7, 0.78, 1] : bv < 0.6 ? [0.95, 0.96, 1] : bv < 1.2 ? [1, 0.93, 0.82] : [1, 0.8, 0.6];
        col.push(c[0] * b, c[1] * b, c[2] * b);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true })));
    }
    if (dust) dust.visible = false;
  };

  api.load = async () => {
    const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [p, c] = await Promise.all([get("/api/probes"), get("/api/comets")]);
    if (p?.probes) addProbes(p.probes);
    if (c?.comets) addComets(c.comets);
  };
  api.update = (date) => { placeMoons(date); placeProbes(date); placeComets(date); };
  api.setVisible = (on) => { probeGroup.visible = on; cometGroup.visible = on; };
  return api;
}
