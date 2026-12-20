// Satellites around Earth: CelesTrak GP elements (snapshot served by our Worker at /api/sats, refreshed every 2 h),
// propagated in the browser with satellite.js (SGP4, MIT). Altitudes are exaggerated so the shells are visible.
import * as THREE from "three";
// deep imports: the package root also pulls in a WebAssembly build meant for Node
import { json2satrec } from "../node_modules/satellite.js/dist/io.js";
import { propagate, gstime } from "../node_modules/satellite.js/dist/propagation.js";
import { eciToEcf, ecfToLookAngles, degreesToRadians } from "../node_modules/satellite.js/dist/transforms.js";
import * as A from "astronomy-engine";

const R_E = 6371;
const EPS = degreesToRadians(23.4393);
const CE = Math.cos(EPS), SE = Math.sin(EPS);

export const CATS = {
  station: { label: "Space stations", color: "#ffd34d",
    curious: "A space station with people living on board.",
    learn: "A space station is a home and laboratory in orbit. Astronauts live there for months and do experiments in weightlessness.",
    fan: "Crewed station in low Earth orbit, reboosted regularly to counter atmospheric drag." },
  starlink: { label: "Starlink", color: "#7fb2ff",
    curious: "One of thousands of SpaceX Starlink satellites that bring internet from space.",
    learn: "Starlink satellites fly low, about 550 km up, so many of them are needed to cover the whole Earth with internet.",
    fan: "SpaceX broadband constellation, mostly in shells near 340 to 570 km at several inclinations." },
  oneweb: { label: "OneWeb", color: "#c39bff",
    curious: "A OneWeb internet satellite.",
    learn: "OneWeb satellites also bring internet from space, but fly higher than Starlink, about 1,200 km up.",
    fan: "Eutelsat OneWeb constellation, near-polar orbits at about 1,200 km." },
  nav: { label: "Navigation (GPS, Galileo ...)", color: "#6fe3a1",
    curious: "A navigation satellite: your phone uses signals from satellites like this to know where you are.",
    learn: "Navigation satellites send exact time signals. Your phone listens to at least four of them and works out its position from the tiny delays.",
    fan: "GNSS satellite in medium Earth orbit (about 19,000 to 23,000 km) or, for some systems, geosynchronous orbit." },
  weather: { label: "Weather", color: "#ff9a5c",
    curious: "A weather satellite that watches clouds and storms.",
    learn: "Weather satellites photograph clouds and measure temperatures. Forecasters use their pictures every day.",
    fan: "Meteorological satellite, either polar sun-synchronous (~800 km) or geostationary (35,786 km)." },
  other: { label: "Other satellites", color: "#c9cfdc",
    curious: "An active satellite: for communication, Earth observation, science or defence.",
    learn: "Satellites do many jobs: TV and phone links, photos of Earth, science and more. This is one of them.",
    fan: "Active payload from the CelesTrak catalogue." },
};
const STATIONS = { 25544: "ISS", 48274: "Tiangong" };

function category(name, id) {
  if (STATIONS[id]) return "station";
  if (/^STARLINK/.test(name)) return "starlink";
  if (/^ONEWEB/.test(name)) return "oneweb";
  if (/^(NAVSTAR|GPS |GSAT0|GALILEO|BEIDOU|IRNSS|QZS|GLONASS)/.test(name) || /GLONASS/.test(name)) return "nav";
  if (/^(NOAA|GOES|METEOSAT|METOP|HIMAWARI|FENGYUN|FY-|ELEKTRO-L|DMSP|SUOMI|JPSS|GOMS|ARKTIKA-M)/.test(name)) return "weather";
  return "other";
}

// minimal CSV parser for CelesTrak (no quoted commas in GP CSV except rare names, handled)
function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const head = lines.shift().split(",");
  const out = [];
  for (const line of lines) {
    const cells = [];
    let cur = "", q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === "," && !q) { cells.push(cur); cur = ""; } else cur += ch;
    }
    cells.push(cur);
    const o = {};
    head.forEach((h, i) => { o[h] = cells[i]; });
    out.push(o);
  }
  return out;
}

// TEME (≈ equatorial) km -> ecliptic, as in app.js toScene: (x, z up, -y)
function eclScene(p, v) {
  const y = p.y * CE + p.z * SE, z = -p.y * SE + p.z * CE;
  return v.set(p.x, z, -y);
}
export const altScale = (alt) => 1 + (3 * alt) / (alt + 20000);

export function createSatellites({ scene, earth, earthSize }) {
  const state = { sats: [], ready: false, error: null, at: null, visible: true, group: new THREE.Group() };
  scene.add(state.group);
  let points = null, positions = null, cursor = 0;
  const tmp = new THREE.Vector3();

  function posOf(s, date, out) {
    const pv = propagate(s.rec, date);
    if (!pv || !pv.position || typeof pv.position === "boolean") return null;
    const p = pv.position;
    const r = Math.hypot(p.x, p.y, p.z);
    eclScene(p, out).multiplyScalar((earthSize * altScale(r - R_E)) / r);
    return { r, v: pv.velocity ? Math.hypot(pv.velocity.x, pv.velocity.y, pv.velocity.z) : null };
  }

  state.load = async () => {
    try {
      const res = await fetch("/api/sats");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.at = res.headers.get("x-snapshot-at");
      const rows = parseCsv(await res.text());
      for (const o of rows) {
        const id = Number(o.NORAD_CAT_ID);
        let rec;
        try { rec = json2satrec({ ...o, NORAD_CAT_ID: id }); } catch { continue; }
        if (!rec || rec.error) continue;
        state.sats.push({ name: o.OBJECT_NAME, id, intl: o.OBJECT_ID, cat: category(o.OBJECT_NAME || "", id), rec, o });
      }
      // stations last so they draw on top
      state.sats.sort((a, b) => (a.cat === "station") - (b.cat === "station"));
      const n = state.sats.length;
      positions = new Float32Array(n * 3);
      const colors = new Float32Array(n * 3), c = new THREE.Color();
      state.sats.forEach((s, i) => { c.set(CATS[s.cat].color); colors.set([c.r, c.g, c.b], i * 3); });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      points = new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
      points.frustumCulled = false;
      state.group.add(points);
      state.update(new Date(), true);
      state.ready = true;
    } catch (e) {
      state.error = String(e.message || e);
    }
    return state;
  };

  // all at once on load or after a jump in time, otherwise a slice per frame (thousands of satellites)
  state.update = (date, all = false) => {
    state.group.position.copy(earth.position);
    if (!points || !state.visible) return;
    const n = state.sats.length;
    const count = all ? n : Math.ceil(n / 6);
    for (let k = 0; k < count; k++) {
      const i = (cursor + k) % n;
      if (posOf(state.sats[i], date, tmp)) positions.set([tmp.x, tmp.y, tmp.z], i * 3);
      else positions.set([0, 0, 0], i * 3);
    }
    cursor = (cursor + count) % n;
    points.geometry.attributes.position.needsUpdate = true;
  };
  state.setVisible = (v) => { state.visible = v; state.group.visible = v; };
  state.find = (id) => state.sats.find((s) => s.id === id);
  state.indexOf = (s) => state.sats.indexOf(s);
  state.positionOf = (s, date, out) => { posOf(s, date, out); return out.add(earth.position); };
  state.details = (s, date) => {
    const pv = propagate(s.rec, date);
    if (!pv || !pv.position) return null;
    const p = pv.position, v = pv.velocity;
    const r = Math.hypot(p.x, p.y, p.z);
    const mm = Number(s.o.MEAN_MOTION);
    return { alt: r - R_E, speed: v ? Math.hypot(v.x, v.y, v.z) : null, period: mm ? 1440 / mm : null,
      inc: Number(s.o.INCLINATION), ecc: Number(s.o.ECCENTRICITY), epoch: s.o.EPOCH, launched: (s.intl || "").slice(0, 4) };
  };
  state.pick = (raycaster) => {
    if (!points || !state.visible) return null;
    raycaster.params.Points.threshold = 0.04;
    const hit = raycaster.intersectObject(points)[0];
    return hit ? state.sats[hit.index] : null;
  };
  return state;
}

// ---- Visible passes over an observer (lat, lon in degrees) ----
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const compass = (az) => COMPASS[Math.round(((az * 180) / Math.PI) / 45) % 8];
function sunlit(p, date) {
  const s = A.GeoVector(A.Body.Sun, date, true);
  const sl = Math.hypot(s.x, s.y, s.z);
  const sx = s.x / sl, sy = s.y / sl, sz = s.z / sl;
  const d = p.x * sx + p.y * sy + p.z * sz;
  if (d > 0) return true;
  return Math.hypot(p.x - d * sx, p.y - d * sy, p.z - d * sz) > R_E;
}
export function passes(sat, lat, lon, from = new Date(), hours = 72) {
  const obs = { latitude: degreesToRadians(lat), longitude: degreesToRadians(lon), height: 0.2 };
  const observer = new A.Observer(lat, lon, 200);
  const out = [];
  let cur = null;
  const step = 20 * 1000;
  for (let t = from.getTime(); t < from.getTime() + hours * 3600e3; t += step) {
    const d = new Date(t);
    const pv = propagate(sat.rec, d);
    if (!pv || !pv.position || typeof pv.position === "boolean") continue;
    const look = ecfToLookAngles(obs, eciToEcf(pv.position, gstime(d)));
    const el = (look.elevation * 180) / Math.PI;
    if (el > 10) {
      if (!cur) cur = { start: d, startAz: look.azimuth, maxEl: el, maxAt: d, maxAz: look.azimuth, visible: false };
      if (el > cur.maxEl) Object.assign(cur, { maxEl: el, maxAt: d, maxAz: look.azimuth });
      cur.end = d; cur.endAz = look.azimuth;
      // visible to the eye: the satellite is in sunlight while the observer's sky is dark
      if (!cur.visible && sunlit(pv.position, d)) {
        const sun = A.Horizon(d, observer, ...(() => { const e = A.Equator(A.Body.Sun, d, observer, true, true); return [e.ra, e.dec]; })(), "normal");
        if (sun.altitude < -6) cur.visible = true;
      }
    } else if (cur) {
      out.push({ ...cur, startDir: compass(cur.startAz), maxDir: compass(cur.maxAz), endDir: compass(cur.endAz), minutes: Math.max(1, Math.round((cur.end - cur.start) / 60000)) });
      cur = null;
    }
  }
  return out;
}

// Matrix that takes Earth-fixed coordinates (ECEF, unit = Earth radius in km scaled by `scale`) into the scene,
// for the given time: rotate by sidereal time, tilt into the ecliptic, then the app's axis mapping.
export function earthFrame(date, position, scale, out = new THREE.Matrix4()) {
  const g = gstime(date), c = Math.cos(g), s = Math.sin(g);
  const spin = new THREE.Matrix4().set(c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  const tilt = new THREE.Matrix4().set(1, 0, 0, 0, 0, CE, SE, 0, 0, -SE, CE, 0, 0, 0, 0, 1);
  const map = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
  return out.makeTranslation(position.x, position.y, position.z).multiply(map).multiply(tilt).multiply(spin).multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
}
