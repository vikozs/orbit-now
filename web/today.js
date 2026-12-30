// "Space today": next launches, people in space, close asteroids, fireballs and news.
// Everything comes from our Worker's snapshots; texts from these sources are escaped before use.
import { LOCALE } from "./i18n.js";
import * as THREE from "three";
import { earthFrame } from "./sats.js";

const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))));
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const safeUrl = (u) => (typeof u === "string" && /^https:\/\//.test(u) ? esc(u) : null);
// "2026-Dec-20 12:34" (JPL) as a Date in UTC; NaN date when it is anything else. Not left to Date(): what it
// accepts besides ISO differs between browsers, and Chrome refuses this form.
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function cadDate(s) {
  const m = /^(\d{4})-([A-Z][a-z]{2})-(\d{2}) (\d{2}):(\d{2})/.exec(s || ""), i = m ? MON.indexOf(m[2]) : -1;
  return new Date(i < 0 ? NaN : Date.UTC(+m[1], i, +m[3], +m[4], +m[5]));
}
const LD_KM = 384400, AU_KM = 149597870.7;
const n0 = (x, d = 0) => Number(x).toLocaleString(LOCALE, { maximumFractionDigits: d, minimumFractionDigits: d });
const when = (d) => new Date(d).toLocaleString(LOCALE, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

function countdown(ms) {
  const neg = ms < 0, s = Math.abs(Math.round(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return `${neg ? "T+" : "T−"} ${d ? d + "d " : ""}${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`;
}
// diameter range from absolute magnitude H, for albedo 0.25 (bright) to 0.05 (dark)
const sizeFromH = (h) => [1329 / Math.sqrt(0.25) * 10 ** (-h / 5) * 1000, 1329 / Math.sqrt(0.05) * 10 ** (-h / 5) * 1000];
const metres = (m) => (m >= 1000 ? `${n0(m / 1000, 1)} km` : `${n0(m)} m`);
function sizeWords(m) {
  if (m < 10) return "a car"; if (m < 30) return "a bus"; if (m < 60) return "a house";
  if (m < 120) return "a football pitch"; if (m < 400) return "a stadium"; if (m < 1500) return "a small town";
  return "a city";
}

export function createToday({ scene, earth, earthSize }) {
  const t = { launches: null, astronauts: null, cad: null, fireballs: null, news: null, errors: {} };
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  scene.add(group);

  t.load = async () => {
    await Promise.all(["launches", "astronauts", "cad", "fireballs", "news"].map((k) => get(`/api/${k}`).then((j) => { t[k] = j; }).catch((e) => { t.errors[k] = String(e.message || e); })));
    // markers on the globe: launch pads (yellow) and recent fireballs (red), in Earth-fixed coordinates
    const pts = [], col = [];
    const add = (lat, lon, c) => {
      const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180, R = 1.01;
      pts.push(R * Math.cos(la) * Math.cos(lo), R * Math.cos(la) * Math.sin(lo), R * Math.sin(la));
      col.push(...c);
    };
    for (const l of t.launches?.results || []) if (l.pad?.latitude != null) add(Number(l.pad.latitude), Number(l.pad.longitude), [1, 0.83, 0.3]);
    for (const f of t.fireballRows()) if (f.lat != null) add(f.lat, f.lon, [1, 0.42, 0.42]);
    if (pts.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 5, sizeAttenuation: false, vertexColors: true }));
      p.frustumCulled = false;
      group.add(p);
    }
    return t;
  };
  t.update = (date) => { earthFrame(date, earth.position, earthSize, group.matrix); };

  t.fireballRows = () => {
    const f = t.fireballs;
    if (!f?.fields || !f.data) return [];
    const i = Object.fromEntries(f.fields.map((k, n) => [k, n]));
    return f.data.map((r) => ({
      date: r[i.date], energy: Number(r[i["impact-e"]]),
      lat: r[i.lat] != null ? Number(r[i.lat]) * (r[i["lat-dir"]] === "S" ? -1 : 1) : null,
      lon: r[i.lon] != null ? Number(r[i.lon]) * (r[i["lon-dir"]] === "W" ? -1 : 1) : null,
      alt: r[i.alt] != null ? Number(r[i.alt]) : null, vel: r[i.vel] != null ? Number(r[i.vel]) : null,
    }));
  };
  t.cadRows = () => {
    const c = t.cad;
    if (!c?.fields || !c.data) return [];
    const i = Object.fromEntries(c.fields.map((k, n) => [k, n]));
    return c.data.map((r) => ({
      name: (r[i.fullname] || r[i.des]).trim(), des: r[i.des], date: cadDate(r[i.cd]), distKm: Number(r[i.dist]) * AU_KM,
      v: Number(r[i.v_rel]), h: Number(r[i.h]), diam: r[i.diameter] ? Number(r[i.diameter]) * 1000 : null,
    }));
  };
  t.nextLaunch = () => (t.launches?.results || []).find((l) => new Date(l.net) > Date.now() - 3600e3) || null;

  t.html = (mode) => {
    let h = "";
    // launches
    const ls = t.launches?.results || [];
    const next = t.nextLaunch();
    h += `<h3>Next launch</h3>`;
    if (!next) h += `<p>Launch data is not available right now.</p>`;
    else {
      const vid = safeUrl((next.vid_urls || next.mission?.vid_urls || [])[0]?.url);
      h += `<p class="cd" data-net="${esc(next.net)}">${countdown(new Date(next.net) - Date.now())}</p>
<p><b>${esc(next.name)}</b><br>${esc(next.launch_service_provider?.name)} · ${esc(next.pad?.location?.name || next.pad?.name)}<br>${when(next.net)} · ${esc(next.status?.name)}${vid ? ` · <a href="${vid}" target="_blank" rel="nofollow noopener">watch</a>` : ""}</p>`;
      h += {
        curious: "",
        learn: `<p>A rocket must reach about 28,000 km/h to stay in orbit. The time can still change: the launch happens only when the weather and every system are ready.</p>`,
        fan: next.mission?.description ? `<p>${esc(next.mission.description)}</p>` : "",
      }[mode];
      const rest = ls.filter((l) => l !== next).slice(0, mode === "curious" ? 4 : 10);
      if (rest.length) h += `<table class="facts"><thead><tr><th>When</th><th>Rocket and mission</th>${mode === "fan" ? "<th>Orbit</th>" : ""}</tr></thead><tbody>${rest.map((l) => `<tr><td>${when(l.net)}</td><td>${esc(l.name)}<br><small>${esc(l.pad?.location?.name || "")}</small></td>${mode === "fan" ? `<td>${esc(l.mission?.orbit?.abbrev || "")}</td>` : ""}</tr>`).join("")}</tbody></table>`;
      if (ls.some((l) => l.pad?.latitude != null)) h += `<p class="src">Yellow dots on the globe are the launch pads.</p>`;
    }
    // people in space
    const ppl = t.astronauts?.results || [];
    if (ppl.length) {
      h += `<h3>${ppl.length} people in space right now</h3>`;
      h += `<p class="people">${ppl.map((a) => `${esc(a.name)}${a.agency?.abbrev ? ` <small>(${esc(a.agency.abbrev)})</small>` : ""}`).join(", ")}</p>`;
      if (mode === "learn") h += `<p>They live on the International Space Station or on China's Tiangong station, usually for about six months.</p>`;
    }
    // close approaches
    const cad = t.cadRows();
    const now = Date.now();
    const soon = cad.filter((c) => c.date > now - 864e5);
    h += `<h3>Asteroids passing close to Earth</h3>`;
    if (!cad.length) h += `<p>Asteroid data is not available right now.</p>`;
    else {
      h += {
        curious: `<p>${soon.length} known asteroids pass closer than 20 times the Moon's distance in the next 60 days. These are close passes, not impacts.</p>`,
        learn: `<p>Asteroids are rocks left over from when the planets formed. Astronomers track every one that comes near. A lunar distance (LD) is the distance to the Moon, about 384,400 km.</p>`,
        fan: `<p>Approaches within 0.05 au, from now to 60 days ahead (JPL SBDB). Size from H for albedo 0.05 to 0.25 unless measured.</p>`,
      }[mode];
      const rows = soon.slice(0, { curious: 5, learn: 12, fan: 40 }[mode]);
      h += `<table class="facts"><thead><tr><th>When</th><th>Name</th><th>Closest</th><th>Size</th></tr></thead><tbody>${rows.map((c) => {
        const [a, b] = sizeFromH(c.h);
        const size = c.diam ? metres(c.diam) : `${metres(a)} to ${metres(b)}`;
        return `<tr><td>${when(c.date)}</td><td>${esc(c.name)}</td><td>${n0(c.distKm / LD_KM, 1)} LD<br><small>${n0(c.distKm / 1e6, 2)} million km</small></td><td>${size}${mode !== "fan" ? `<br><small>like ${sizeWords(c.diam || (a + b) / 2)}</small>` : ""}${mode === "fan" ? `<br><small>H ${c.h}, ${n0(c.v, 1)} km/s</small>` : ""}</td></tr>`;
      }).join("")}</tbody></table>`;
    }
    // fireballs
    const fb = t.fireballRows().slice(0, mode === "fan" ? 10 : 4);
    if (fb.length) {
      h += `<h3>Recent fireballs</h3>`;
      h += mode === "learn" ? `<p>A fireball is a small space rock that burns up high in the air and shines brighter than any planet. Most are smaller than a metre.</p>` : "";
      h += `<table class="facts"><thead><tr><th>When</th><th>Where</th><th>Energy</th></tr></thead><tbody>${fb.map((f) => `<tr><td>${when(f.date.replace(" ", "T") + "Z")}</td><td>${f.lat != null ? `${Math.abs(f.lat).toFixed(1)}° ${f.lat >= 0 ? "N" : "S"}, ${Math.abs(f.lon).toFixed(1)}° ${f.lon >= 0 ? "E" : "W"}` : "unknown"}${mode === "fan" && f.alt ? `<br><small>${n0(f.alt, 1)} km up</small>` : ""}</td><td>${n0(f.energy, 2)} kt</td></tr>`).join("")}</tbody></table><p class="src">Red dots on the globe. Energy in kilotons of TNT.</p>`;
    }
    // news
    const news = t.news?.results || [];
    if (news.length) {
      h += `<h3>Latest space news</h3><ul class="news">${news.slice(0, 6).map((a) => { const u = safeUrl(a.url); return `<li>${u ? `<a href="${u}" target="_blank" rel="nofollow noopener">${esc(a.title)}</a>` : esc(a.title)} <small>${esc(a.news_site)}</small></li>`; }).join("")}</ul>`;
    }
    h += `<p class="src">Data: ${[t.launches?.source || "The Space Devs (Launch Library 2)", t.astronauts?.source && t.astronauts.source !== t.launches?.source ? t.astronauts.source : ""].filter(Boolean).map(esc).join(", ")}, NASA JPL, Spaceflight News API. <a href="/launches/">Launches</a> · <a href="/asteroids/">Asteroids</a></p>`;
    return h;
  };
  t.tick = (root) => {
    const el = root.querySelector(".cd");
    if (el) el.textContent = countdown(new Date(el.dataset.net) - Date.now());
  };
  return t;
}
