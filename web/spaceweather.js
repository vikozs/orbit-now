// Space weather: Kp index and forecast, aurora oval, solar flares, NASA notifications and the latest Sun image.
// All live data comes from our Worker's snapshots (/api/kp, /api/aurora, /api/flares, /api/donki, /api/sun.jpg).
import { LOCALE, t as tx, tf } from "./i18n.js";
import * as THREE from "three";
import { earthFrame } from "./sats.js";

const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))));
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const utc = (t) => new Date(/Z$/.test(t) ? t : t + "Z");

export const G_TEXT = ["Quiet", "Quiet", "Quiet", "Unsettled", "Active", "Minor storm (G1)", "Moderate storm (G2)", "Strong storm (G3)", "Severe storm (G4)", "Extreme storm (G5)"];
// NOAA counts Kp in thirds: 4.67 is "5 minus", which is already level 5 (G1)
export const kpLevel = (k) => Math.min(9, Math.floor(k + 0.34));
const kpColor = (k) => (kpLevel(k) >= 5 ? "#ff6b6b" : kpLevel(k) >= 4 ? "#ffd34d" : "#6fe3a1");

// geomagnetic latitude from a centred dipole (north geomagnetic pole near 80.8° N, 72.8° W in 2025)
export function magLat(lat, lon) {
  const r = Math.PI / 180, pLat = 80.8 * r, pLon = -72.8 * r;
  return Math.asin(Math.sin(lat * r) * Math.sin(pLat) + Math.cos(lat * r) * Math.cos(pLat) * Math.cos(lon * r - pLon)) / r;
}
// rough rule of thumb: the aurora can be seen down to about this geomagnetic latitude for a given Kp
export const auroraEdge = (kp) => 66.5 - 2.5 * kp;

export function createSpaceWeather({ scene, earth, earthSize }) {
  const sw = { kp: null, flares: null, donki: null, aurora: null, errors: {} };
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  scene.add(group);
  let points = null;

  sw.load = async () => {
    const jobs = [
      ["kp", "/api/kp"], ["flares", "/api/flares"], ["donki", "/api/donki"], ["aurora", "/api/aurora"],
    ];
    await Promise.all(jobs.map(([k, u]) => get(u).then((j) => { sw[k] = j; }).catch((e) => { sw.errors[k] = String(e.message || e); })));
    if (points) { group.remove(points); points.geometry.dispose(); points.material.dispose(); points = null; }
    if (sw.aurora?.coordinates) {
      const pos = [], col = [], c = new THREE.Color();
      for (const [lon, lat, v] of sw.aurora.coordinates) {
        if (v < 3) continue;
        const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180, R = 1.02;
        pos.push(R * Math.cos(la) * Math.cos(lo), R * Math.cos(la) * Math.sin(lo), R * Math.sin(la));
        c.setHSL(0.36 - Math.min(v, 60) / 400, 1, 0.35 + Math.min(v, 50) / 160);
        col.push(c.r, c.g, c.b);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      points = new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
      points.frustumCulled = false;
      group.add(points);
    }
    return sw;
  };
  // the oval is a forecast for now: shown only when the model shows (about) the present
  sw.update = (date) => {
    // (an old one, from the offline copy or a page left open, is not shown)
    const at = Date.parse(sw.aurora?.["Forecast Time"] || "");
    const now = Math.abs(date - Date.now()) < 3 * 3600e3 && !(Date.now() - at > 3 * 3600e3);
    group.visible = now && !!points;
    if (group.visible) earthFrame(date, earth.position, earthSize, group.matrix);
  };

  sw.kpNow = () => {
    if (!Array.isArray(sw.kp)) return null;
    const past = sw.kp.filter((e) => utc(e.time_tag) <= new Date());
    return past.length ? past[past.length - 1] : null;
  };
  sw.kpMaxNext = (hours = 24) => {
    if (!Array.isArray(sw.kp)) return null;
    const now = Date.now();
    const next = sw.kp.filter((e) => { const t = utc(e.time_tag).getTime(); return t > now - 3 * 3600e3 && t < now + hours * 3600e3; });
    return next.length ? next.reduce((a, b) => (b.kp > a.kp ? b : a)) : null;
  };

  sw.html = (mode, where) => {
    const now = sw.kpNow(), next = sw.kpMaxNext(24);
    const k = now ? now.kp : null;
    let h = "";
    if (k == null) h += `<p>Space weather data is not available right now.</p>`;
    else {
      h += `<p class="swhead"><span class="kpbig" style="color:${kpColor(k)}">Kp ${k.toFixed(1)}</span> <b>${G_TEXT[kpLevel(k)]}</b></p>`;
      if (next && kpLevel(next.kp) >= 5 && next !== now) h += `<p class="warn">${esc(tf("A geomagnetic storm ({0}) is forecast around {1}", next.noaa_scale || "G" + (kpLevel(next.kp) - 4), utc(next.time_tag).toLocaleString(LOCALE, { weekday: "short", hour: "2-digit", minute: "2-digit" })))}.</p>`;
      h += {
        curious: `<p>Kp measures how much the Sun is shaking Earth's magnetic field, from 0 (calm) to 9 (extreme). The higher it is, the farther from the poles you can see the northern and southern lights.</p>`,
        learn: `<p>The Sun blows a wind of charged particles. When a gust hits Earth's magnetic field, the particles slide down towards the poles and make the air glow: that is the aurora. Kp goes from 0 to 9 and tells how strong the shaking is. The green glow on the globe is where the aurora is expected in the next half hour.</p>`,
        fan: `<p>Planetary Kp (3-hour) observed, estimated and NOAA forecast. Green oval on the globe: OVATION Prime 30-minute forecast, shown when the model time is near the present.</p>`,
      }[mode];
      // bar chart: last days and the forecast, one bar per 3 hours
      const rows = sw.kp.slice(-48);
      const W = 560, H = 120, bw = W / rows.length;
      const nowX = rows.findIndex((e) => utc(e.time_tag) > new Date());
      h += `<svg class="kpchart" viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="Kp index for the last days and the forecast">` +
        [5, 7].map((g) => `<line x1="0" x2="${W}" y1="${H - (g / 9) * H}" y2="${H - (g / 9) * H}" stroke="#2a3550" stroke-dasharray="3 3"/><text x="${W - 2}" y="${H - (g / 9) * H - 3}" fill="#9aa4ba" font-size="10" text-anchor="end">G${g - 4}</text>`).join("") +
        rows.map((e, i) => `<rect x="${i * bw + 0.5}" y="${H - (e.kp / 9) * H}" width="${bw - 1}" height="${(e.kp / 9) * H}" fill="${kpColor(e.kp)}" opacity="${e.observed === "predicted" ? 0.45 : 0.9}"><title>${utc(e.time_tag).toLocaleString(LOCALE)} Kp ${e.kp} (${tx(e.observed)})</title></rect>`).join("") +
        (nowX > 0 ? `<line x1="${nowX * bw}" x2="${nowX * bw}" y1="0" y2="${H}" stroke="#e8ecf5"/><text x="${nowX * bw + 3}" y="10" fill="#e8ecf5" font-size="10">now</text>` : "") +
        `<text x="0" y="${H + 14}" fill="#9aa4ba" font-size="10">${utc(rows[0].time_tag).toLocaleDateString(LOCALE)}</text><text x="${W}" y="${H + 14}" fill="#9aa4ba" font-size="10" text-anchor="end">forecast (faded)</text></svg>`;
    }
    // aurora for the visitor
    if (where && next) {
      const ml = magLat(where.lat, where.lon), edge = auroraEdge(next.kp);
      const near = Math.abs(ml) >= edge;
      h += `<h3>Aurora where you are</h3><p>${esc(tf(near ? "Possible in the next {0} hours for {1}" : "Unlikely in the next {0} hours for {1}", 24, where.label))}${mode === "fan" ? ` (${esc(tf("geomagnetic latitude {0}°, aurora edge about {1}° at Kp {2}", Math.abs(ml).toFixed(1), edge.toFixed(0), next.kp.toFixed(1)))})` : ""}. ${tx(near ? (ml > 0 ? "Look towards the north from a dark place, away from city lights." : "Look towards the south from a dark place, away from city lights.") : "It needs a stronger storm to reach your latitude.")} <small>${tx("Rough rule of thumb, not a guarantee.")}</small></p>`;
    }
    // the Sun and its flares
    h += `<h3>The Sun right now</h3><img class="sunimg" src="/api/sun.jpg" alt="The Sun in extreme ultraviolet light, latest image from NASA's Solar Dynamics Observatory" width="256" height="256" loading="lazy" onerror="this.remove()">`;
    if (Array.isArray(sw.flares)) {
      const big = sw.flares.filter((f) => /^[MX]/.test(f.max_class || "")).slice(-8).reverse();
      const all = sw.flares.length;
      h += mode === "learn"
        ? `<p>The picture shows the Sun in ultraviolet light. Bright patches are active regions where flares start. A flare is a sudden flash; the strongest are class X, then M, C and B.</p>`
        : `<p>${all} flares in the last 7 days, ${big.length ? big.length + " of them strong (M or X)" : "none of them strong (M or X)"}.</p>`;
      if (mode === "fan" && big.length) h += `<table class="facts"><thead><tr><th>Peak</th><th>Class</th></tr></thead><tbody>${big.map((f) => `<tr><td>${utc(f.max_time.replace("Z", "")).toLocaleString(LOCALE)}</td><td>${esc(f.max_class)}</td></tr>`).join("")}</tbody></table>`;
    }
    if (mode === "fan" && Array.isArray(sw.donki) && sw.donki.length) {
      h += `<h3>NASA space weather notices (7 days)</h3><ul class="donki">${sw.donki.slice(-6).reverse().map((d) => `<li><b>${esc(d.messageType)}</b> ${esc(new Date(d.messageIssueTime).toLocaleString(LOCALE))}${/^https:\/\//.test(d.messageURL || "") ? ` · <a href="${esc(d.messageURL)}" target="_blank" rel="nofollow noopener">read</a>` : ""}</li>`).join("")}</ul>`;
    }
    h += `<p class="src">Data: NOAA Space Weather Prediction Center, NASA DONKI and SDO. <a href="/space-weather/">About space weather</a></p>`;
    return h;
  };
  return sw;
}
