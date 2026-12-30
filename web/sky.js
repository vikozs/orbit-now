// Sky tonight: a map of the sky above the visitor (stars, constellations, planets, Moon), the cloud forecast,
// rise and set times and upcoming sky events. Everything except the clouds is computed in the browser.
import { LOCALE, t as tx, tf } from "./i18n.js";
import * as A from "astronomy-engine";
import { skyEvents } from "./events.js";
import STARS from "../content/stars.json";

const STAR = Object.fromEntries(STARS.stars.map((x) => [x.name, x]));
const starSlug = (n) => n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const D = Math.PI / 180;
const PLANETS = ["Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"];
const PCOL = { Sun: "#ffd75e", Moon: "#f2f2f2", Mercury: "#b5a99a", Venus: "#f3e3b5", Mars: "#ff7a50", Jupiter: "#f0d3a8", Saturn: "#e7cf8a", Uranus: "#9fe3ea", Neptune: "#7aa2ff" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const POINTS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
export const compass = (az) => POINTS[Math.round((((az % 360) + 360) % 360) / 45) % 8];
const hm = (d) => d.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
const dayHm = (d, ref) => (Math.abs(d - ref) > 20 * 3600e3 || d.getDate() !== ref.getDate() ? d.toLocaleDateString(LOCALE, { weekday: "short" }) + " " : "") + hm(d);

export const SKY_TEXT = {
  curious: "This is the sky above you. The middle of the circle is straight up, the edge is the horizon. Hold the map over your head with north pointing north. Tap a dot to see what it is.",
  learn: "The circle is the whole sky you can see: the centre is the point right above your head (the zenith) and the edge is the horizon. East and west look swapped because you are looking up, not down at a map. Lines join the bright stars of each constellation.",
  fan: "Azimuthal equidistant projection centred on the zenith, north up, east left. Stars to magnitude 5.8 (Hipparcos, precessed to date), planets with refraction. Grid circles at 30° and 60° altitude.",
};
function cloudWord(c) { return c < 20 ? "clear" : c < 50 ? "partly cloudy" : c < 80 ? "mostly cloudy" : "overcast"; }
function moonName(a) {
  return a < 10 || a > 350 ? "New Moon" : a < 80 ? "Waxing crescent" : a < 100 ? "First quarter" : a < 170 ? "Waxing gibbous" : a < 190 ? "Full Moon" : a < 260 ? "Waning gibbous" : a < 280 ? "Last quarter" : "Waning crescent";
}
function starColor(bv) { return bv < 0 ? "#aabfff" : bv < 0.3 ? "#cad7ff" : bv < 0.6 ? "#f8f7ff" : bv < 1 ? "#fff4e8" : bv < 1.4 ? "#ffddb4" : "#ffbd6f"; }
function skyColor(sunAlt) { return sunAlt > 0 ? "#2b4f80" : sunAlt > -6 ? "#1d2f55" : sunAlt > -12 ? "#121d3a" : sunAlt > -18 ? "#0b1328" : "#05070f"; }

export function createSky() {
  let data = null, vecs = null;
  const cloudCache = new Map();

  async function load() {
    if (data) return data;
    data = await (await fetch("/data/sky.json")).json();
    // unit vectors of the stars in J2000 equatorial coordinates, rotated to the horizon at draw time
    const s = data.stars;
    vecs = new Float32Array((s.length / 4) * 3);
    for (let i = 0, j = 0; i < s.length; i += 4, j += 3) {
      const ra = s[i] * D, de = s[i + 1] * D;
      vecs[j] = Math.cos(de) * Math.cos(ra); vecs[j + 1] = Math.cos(de) * Math.sin(ra); vecs[j + 2] = Math.sin(de);
    }
    return data;
  }

  async function clouds(loc) {
    const k = `${(Math.round(loc.lat * 2) / 2).toFixed(1)},${(Math.round(loc.lon * 2) / 2).toFixed(1)}`;
    if (!cloudCache.has(k)) {
      cloudCache.set(k, fetch(`/api/clouds?lat=${k.replace(",", "&lon=")}`) // the 0.5° cell is all the forecast needs
        .then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => { if (!j) cloudCache.delete(k); return j; }));
    }
    return cloudCache.get(k);
  }

  // rotation J2000 equatorial -> horizontal (x north, y west, z up) for one moment and place
  function horRot(time, obs) { return A.Rotation_EQJ_HOR(time, obs).rot; }
  function toAltAz(m, x, y, z) {
    const h0 = m[0][0] * x + m[1][0] * y + m[2][0] * z;
    const h1 = m[0][1] * x + m[1][1] * y + m[2][1] * z;
    const h2 = m[0][2] * x + m[1][2] * y + m[2][2] * z;
    return [Math.asin(Math.max(-1, Math.min(1, h2))) / D, Math.atan2(-h1, h0) / D];
  }
  function raDecVec(raDeg, deDeg) {
    const ra = raDeg * D, de = deDeg * D;
    return [Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)];
  }

  function bodies(date, obs) {
    const t = A.MakeTime(date), out = [];
    for (const b of ["Sun", "Moon", ...PLANETS]) {
      const eq = A.Equator(b, t, obs, true, true);
      const h = A.Horizon(t, obs, eq.ra, eq.dec, "normal");
      const mag = b === "Sun" ? -26.7 : A.Illumination(b, t).mag;
      out.push({ name: b, alt: h.altitude, az: h.azimuth, mag, ra: eq.ra, dec: eq.dec });
    }
    return out;
  }

  // draws the map; returns tap targets
  function draw(canvas, loc, date, mode) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const css = canvas.clientWidth || 360;
    canvas.width = css * dpr; canvas.height = css * dpr;
    const g = canvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = css / 2, R = c - 20;
    const obs = new A.Observer(loc.lat, loc.lon, 0);
    const time = A.MakeTime(date);
    const m = horRot(time, obs);
    const P = (alt, az) => { const r = (R * (90 - alt)) / 90; return [c - r * Math.sin(az * D), c - r * Math.cos(az * D)]; };
    const bs = bodies(date, obs);
    const sun = bs[0];
    const targets = [];

    g.clearRect(0, 0, css, css);
    g.save();
    g.beginPath(); g.arc(c, c, R, 0, 2 * Math.PI);
    g.fillStyle = skyColor(sun.alt); g.fill();
    g.clip();
    const fade = sun.alt > -6 ? 0.35 : 1;
    // grid
    g.strokeStyle = "rgba(127,178,255,0.18)"; g.lineWidth = 1;
    if (mode === "fan") for (const a of [30, 60]) { g.beginPath(); g.arc(c, c, (R * (90 - a)) / 90, 0, 2 * Math.PI); g.stroke(); }
    // constellation lines
    g.strokeStyle = `rgba(127,178,255,${mode === "curious" ? 0.35 : 0.45})`;
    for (const [, ls] of data.lines) {
      for (const l of ls) {
        let prev = null;
        for (const [ra, de] of l) {
          const [alt, az] = toAltAz(m, ...raDecVec(ra, de));
          const p = alt > -2 ? P(alt, az) : null;
          if (p && prev) { g.beginPath(); g.moveTo(prev[0], prev[1]); g.lineTo(p[0], p[1]); g.stroke(); }
          prev = p;
        }
      }
    }
    // stars
    const s = data.stars;
    for (let i = 0, j = 0; i < s.length; i += 4, j += 3) {
      const [alt, az] = toAltAz(m, vecs[j], vecs[j + 1], vecs[j + 2]);
      if (alt < 0) continue;
      const [x, y] = P(alt, az);
      const r = Math.max(0.6, 3.4 - 0.55 * s[i + 2]) * (css < 420 ? 0.85 : 1);
      g.globalAlpha = fade * Math.min(1, 0.45 + (6 - s[i + 2]) * 0.15);
      g.fillStyle = starColor(s[i + 3]);
      g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill();
    }
    g.globalAlpha = 1;
    // constellation names
    g.font = "11px system-ui, sans-serif"; g.textAlign = "center";
    const maxRank = mode === "curious" ? 1 : mode === "learn" ? 2 : 3;
    g.fillStyle = "rgba(160,190,240,0.75)";
    for (const k in data.con) {
      const cn = data.con[k];
      if (cn.r > maxRank) continue;
      const [alt, az] = toAltAz(m, ...raDecVec(cn.p[0], cn.p[1]));
      if (alt < 3) continue;
      const [x, y] = P(alt, az);
      g.fillText(tx(cn.n).toUpperCase(), x, y);
    }
    // named stars
    for (const [ra, de, name, mag] of data.named) {
      const [alt, az] = toAltAz(m, ...raDecVec(ra, de));
      if (alt < 0) continue;
      const [x, y] = P(alt, az);
      targets.push({ x, y, name, kind: "star", alt, az, mag });
      if (mode !== "curious" && mag < (mode === "fan" ? 2.6 : 1.5)) { g.fillStyle = "rgba(230,236,250,0.8)"; g.textAlign = "left"; g.fillText(tx(name), x + 5, y - 4); }
    }
    // Sun, Moon, planets
    g.textAlign = "left"; g.font = "bold 12px system-ui, sans-serif";
    for (const b of bs) {
      if (b.alt < -0.5 || (mode === "curious" && (b.name === "Uranus" || b.name === "Neptune"))) continue;
      const [x, y] = P(b.alt, b.az);
      const r = b.name === "Sun" ? 9 : b.name === "Moon" ? 8 : Math.max(2.5, 4.6 - 0.5 * b.mag);
      g.fillStyle = PCOL[b.name];
      g.shadowColor = PCOL[b.name]; g.shadowBlur = 8;
      g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill();
      g.shadowBlur = 0;
      if (b.name === "Moon") {
        // shade the dark part of the Moon (phase angle from the illumination)
        const f = A.Illumination("Moon", time).phase_fraction;
        g.fillStyle = "rgba(10,14,28,0.75)";
        const waxing = A.MoonPhase(time) < 180;
        g.beginPath();
        g.arc(x, y, r, -Math.PI / 2, Math.PI / 2, waxing);
        g.ellipse(x, y, r * Math.abs(1 - 2 * f), r, 0, Math.PI / 2, -Math.PI / 2, (f < 0.5) === waxing);
        g.fill();
      }
      g.fillStyle = "#fff";
      const right = x > c + R * 0.5;
      g.textAlign = right ? "right" : "left";
      g.fillText(tx(b.name), right ? x - r - 4 : x + r + 4, y + 4);
      targets.push({ x, y, name: b.name, kind: "body", alt: b.alt, az: b.az, mag: b.mag, ra: b.ra, dec: b.dec, big: true });
    }
    g.restore();
    // horizon ring and compass points
    g.strokeStyle = "#7fb2ff"; g.lineWidth = 1.5;
    g.beginPath(); g.arc(c, c, R, 0, 2 * Math.PI); g.stroke();
    g.fillStyle = "#e8ecf5"; g.font = "bold 13px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    for (const [l, az] of [["N", 0], ["E", 90], ["S", 180], ["W", 270]]) g.fillText(tx(l === "N" ? "north" : l === "E" ? "east" : l === "S" ? "south" : "west")[0].toUpperCase(), c - (R + 11) * Math.sin(az * D), c - (R + 11) * Math.cos(az * D));
    g.textBaseline = "alphabetic";
    return { targets, sun };
  }

  function describe(t, mode, loc, date) {
    const where = `${Math.round(t.alt)}° up in the ${compass(t.az)}`;
    if (t.kind === "star") {
      const i = STAR[t.name];
      if (i) {
        const y = new Date().getFullYear() - i.ly;
        const leftTxt = i.ly < 50 ? `in ${Math.round(y)}` : y > 0 ? `around the year ${Math.round(y / 10) * 10}` : `around ${Math.round(-y / 10) * 10} BC`;
        if (mode === "curious") return { text: `${t.name}, ${where}. ${i.about}`, link: `/stars/${starSlug(t.name)}/` };
        if (mode === "learn") return { text: `${t.name} is a ${i.kind}, ${i.ly} light years away and about ${i.r} times as wide as the Sun. The light you see now left it ${leftTxt}. It is ${where}.`, link: `/stars/${starSlug(t.name)}/` };
        return { text: `${t.name} (${i.spec}): mag ${i.mag}, ${i.ly} ly, R ≈ ${i.r} R☉; alt ${t.alt.toFixed(1)}°, az ${t.az.toFixed(1)}°.`, link: `/stars/${starSlug(t.name)}/` };
      }
      if (mode === "curious") return `${t.name}: a bright star, ${where}.`;
      if (mode === "learn") return `${t.name} is a star, a sun far away. It is ${where}.`;
      return `${t.name}: mag ${t.mag.toFixed(1)}, alt ${t.alt.toFixed(1)}°, az ${t.az.toFixed(1)}°.`;
    }
    const obs = new A.Observer(loc.lat, loc.lon, 0);
    const j2000 = A.Equator(t.name, A.MakeTime(date), obs, false, true); // the constellation borders are in J2000
    const con = A.Constellation(j2000.ra, j2000.dec).name;
    const set = A.SearchRiseSet(t.name, obs, -1, A.MakeTime(date), 1);
    const setTxt = set ? `, sets at ${dayHm(set.date, date)}` : "";
    if (mode === "curious") return `${t.name}, ${where}${setTxt}.${t.name === "Sun" ? " Never look straight at the Sun." : ""}`;
    if (mode === "learn") return `${t.name} is ${where}, in front of the stars of ${con}${setTxt}.${t.name === "Sun" ? " Never look straight at the Sun." : ""}`;
    return `${t.name}: mag ${t.mag.toFixed(1)}, alt ${t.alt.toFixed(1)}°, az ${t.az.toFixed(1)}°, in ${con}${setTxt}.`;
  }

  // rise, set and darkness for the night that contains (or follows) the given moment
  function night(loc, date) {
    const obs = new A.Observer(loc.lat, loc.lon, 0), t = A.MakeTime(date);
    const eq = A.Equator("Sun", t, obs, true, true), up = A.Horizon(t, obs, eq.ra, eq.dec, "normal").altitude > -0.3;
    const sunset = A.SearchRiseSet("Sun", obs, -1, t, up ? 2 : -2);
    const from = sunset ? sunset : t;
    const sunrise = A.SearchRiseSet("Sun", obs, +1, from, 2);
    const dark = A.SearchAltitude("Sun", obs, -1, from, 2, -18);
    const dawn = dark ? A.SearchAltitude("Sun", obs, +1, dark, 2, -18) : null;
    const moonrise = A.SearchRiseSet("Moon", obs, +1, from, 1.5);
    const moonset = A.SearchRiseSet("Moon", obs, -1, from, 1.5);
    const phase = A.MoonPhase(A.MakeTime(date)), frac = A.Illumination("Moon", A.MakeTime(date)).phase_fraction;
    return { sunset: sunset?.date, sunrise: sunrise?.date, dark: dark?.date, dawn: dawn?.date, moonrise: moonrise?.date, moonset: moonset?.date, phase, frac };
  }

  function planetRows(loc, date) {
    const obs = new A.Observer(loc.lat, loc.lon, 0), t = A.MakeTime(date);
    return bodies(date, obs).filter((b) => PLANETS.includes(b.name)).map((b) => {
      const rise = A.SearchRiseSet(b.name, obs, +1, t, 1), set = A.SearchRiseSet(b.name, obs, -1, t, 1);
      return { ...b, rise: rise?.date, set: set?.date, naked: b.name !== "Uranus" && b.name !== "Neptune" };
    });
  }

  function cloudHtml(cl, date, mode) {
    if (!cl?.hourly?.time) return "<p class=\"muted\">The cloud forecast is not available right now.</p>";
    const h = cl.hourly, now = +date / 1000;
    let i = h.time.findIndex((x) => x >= now - 1800);
    if (i < 0 || now < h.time[0] - 1800) return "<p class=\"muted\">The cloud forecast does not reach this date.</p>";
    const cc = h.cloud_cover[i];
    const head = mode === "curious"
      ? (cc < 30 ? `Clear sky expected (${cc}% cloud). A good time to look up!` : cc < 70 ? `Some clouds expected (${cc}%). You may see the brightest stars and planets.` : `Cloudy (${cc}%). Probably not a night for stargazing.`)
      : `Cloud cover at ${hm(new Date(h.time[i] * 1000))}: ${cc}%, ${cloudWord(cc)}.`;
    const cells = [];
    for (let k = i; k < Math.min(h.time.length, i + 12); k++) {
      const v = h.cloud_cover[k];
      const tip = mode === "fan" ? ` (low ${h.cloud_cover_low[k]}%, mid ${h.cloud_cover_mid[k]}%, high ${h.cloud_cover_high[k]}%)` : "";
      cells.push(`<span style="--c:${(100 - v) / 100}" title="${esc(`${hm(new Date(h.time[k] * 1000))}: ${v}%${tip}`)}"><b>${new Date(h.time[k] * 1000).getHours()}</b></span>`);
    }
    return `<p>${esc(head)}</p><div class="cloudstrip" aria-label="Cloud cover in the next 12 hours, brighter means clearer">${cells.join("")}</div>
<p class="muted small">Next 12 hours, brighter = clearer. Weather data by <a href="https://open-meteo.com/" rel="noopener">Open-Meteo.com</a>.</p>`;
  }

  function nightHtml(n, date, mode) {
    const f = (d) => (d ? dayHm(d, date) : "–");
    const moon = `${moonName(n.phase)}, ${Math.round(n.frac * 100)}% lit`;
    if (mode === "curious") {
      return `<p>${esc(tf(n.frac > 0.7 ? "Sunset {0}, properly dark from {1}. The Moon: {2}, bright enough to hide faint stars" : "Sunset {0}, properly dark from {1}. The Moon: {2}", f(n.sunset), f(n.dark), tx(moon)))}.</p>`;
    }
    return `<table class="facts"><tbody>
<tr><th>Sunset</th><td>${f(n.sunset)}</td></tr>
<tr><th>${mode === "fan" ? "Astronomical darkness" : "Fully dark"}</th><td>${n.dark ? tf("{0} to {1}", f(n.dark), f(n.dawn)) : "not tonight (the Sun stays too close below the horizon)"}</td></tr>
<tr><th>Sunrise</th><td>${f(n.sunrise)}</td></tr>
<tr><th>Moon</th><td>${esc(tx(moon))}${mode === "fan" ? ` (${tx("elongation")} ${n.phase.toFixed(0)}°)` : ""}; ${tf("rises {0}, sets {1}", f(n.moonrise), f(n.moonset))}</td></tr>
</tbody></table>${mode === "learn" ? "<p class=\"small\">Darkness starts when the Sun is 18° below the horizon. Before that, sunlight scattered in the air still brightens the sky.</p>" : ""}`;
  }

  function planetsHtml(rows, date, mode) {
    const f = (d) => (d ? dayHm(d, date) : "–");
    const show = mode === "fan" ? rows : rows.filter((r) => r.naked);
    if (mode === "curious") {
      const up = show.filter((r) => r.alt > 5);
      if (!up.length) return "<p>No bright planets are up at this time. Try a later hour.</p>";
      return `<ul class="tonight">${up.map((r) => `<li><b>${r.name}</b> is ${Math.round(r.alt)}° up in the ${compass(r.az)}${r.name === "Venus" || r.name === "Jupiter" ? ". It is brighter than any star" : ""}.</li>`).join("")}</ul>`;
    }
    return `<table class="facts"><thead><tr><th>Planet</th><th>Now</th><th>Rises</th><th>Sets</th>${mode === "fan" ? "<th>Mag</th>" : ""}</tr></thead><tbody>${show.map((r) =>
      `<tr><td>${r.name}</td><td>${r.alt > 0 ? `${Math.round(r.alt)}° ${compass(r.az)}` : "below horizon"}</td><td>${f(r.rise)}</td><td>${f(r.set)}</td>${mode === "fan" ? `<td>${r.mag.toFixed(1)}</td>` : ""}</tr>`).join("")}</tbody></table>`;
  }

  function eventsHtml(date, mode) {
    const ev = skyEvents(date, 45).slice(0, mode === "curious" ? 5 : 10);
    if (!ev.length) return "";
    return `<ul class="events">${ev.map((e) => `<li><time datetime="${e.at.toISOString()}">${e.at.toLocaleDateString(LOCALE, { weekday: "short", month: "short", day: "numeric" })}${e.kind === "meteors" || e.kind === "season" ? "" : ", " + hm(e.at)}</time> <b>${esc(e.title)}</b><br><span>${esc(e.text[mode])}</span></li>`).join("")}</ul>
<p class="small"><a href="/events/">All sky events this year</a></p>`;
  }

  // fills a dialog with the whole Sky tonight view
  async function open(dlg, ctx) {
    await load();
    let date = ctx.date ? new Date(ctx.date) : new Date();
    let loc = await ctx.locate();
    const mode = () => ctx.mode() || "curious";
    dlg.innerHTML = `<form method="dialog"><h2 tabindex="-1" autofocus>Sky tonight</h2><p class="pt"></p>
<p class="loc"></p>
<div class="seg skyt"><button type="button" data-h="-1">−1 h</button><button type="button" data-h="now">Now</button><button type="button" data-h="+1">+1 h</button><button type="button" data-h="tonight">Tonight 22:00</button><button type="button" class="redbtn" aria-pressed="false" title="Turns the screen dim red, so your eyes stay used to the dark">🔴 Night vision</button></div>
<p class="skytime"></p>
<div class="skywrap"><canvas class="skymap" role="img" aria-label="Map of the sky above you"></canvas></div>
<p class="skypick" aria-live="polite"></p>
<h3>Clouds</h3><div class="skyclouds"><p class="muted">Loading the cloud forecast…</p></div>
<h3>Tonight</h3><div class="skynight"></div>
<h3>Planets</h3><div class="skyplanets"></div>
<h3>Coming up in the sky</h3><div class="skyevents"></div>
<p class="small muted">${esc(data.credit)}</p>
<p><button type="button" class="geo">Use my exact location</button> <button value="x">Close</button></p></form>`;
    // red light: dims the whole page to red, which keeps night vision when you are outside
    const red = dlg.querySelector(".redbtn"), setRed = (on) => { document.documentElement.classList.toggle("redlight", on); red.setAttribute("aria-pressed", String(on)); try { localStorage.setItem("redlight", on ? "1" : ""); } catch {} };
    let wasRed = false; try { wasRed = localStorage.getItem("redlight") === "1"; } catch {}
    setRed(wasRed);
    red.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); setRed(!document.documentElement.classList.contains("redlight")); });
    dlg.addEventListener("close", () => document.documentElement.classList.remove("redlight"), { once: true });
    if (!dlg.open) dlg.showModal();
    const q = (s) => dlg.querySelector(s);
    q(".pt").textContent = SKY_TEXT[mode()];
    const canvas = q(".skymap");
    let targets = [];
    function render() {
      if (!loc) {
        q(".loc").textContent = "We could not tell where you are. Use your exact location to see your sky.";
        return;
      }
      q(".loc").textContent = tf(loc.approx ? "For {0} ({1}°, {2}°), approximate. Times in your time zone" : "For {0} ({1}°, {2}°). Times in your time zone", loc.label, loc.lat.toFixed(2), loc.lon.toFixed(2)) + ".";
      q(".skytime").textContent = date.toLocaleString(LOCALE, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
      const r = draw(canvas, loc, date, mode());
      targets = r.targets;
      q(".skypick").textContent = r.sun.alt > -6 ? "The Sun is up or the sky is still bright, so most stars are hidden. The map shows them anyway, faintly." : "Tap a bright dot to see what it is.";
      q(".skynight").innerHTML = nightHtml(night(loc, date), date, mode());
      q(".skyplanets").innerHTML = planetsHtml(planetRows(loc, date), date, mode());
      q(".skyevents").innerHTML = eventsHtml(date, mode());
      clouds(loc).then((cl) => { q(".skyclouds").innerHTML = cloudHtml(cl, date, mode()); });
    }
    dlg.querySelectorAll(".skyt button[data-h]").forEach((b) => b.addEventListener("click", () => {
      const h = b.dataset.h;
      if (h === "now") date = new Date();
      else if (h === "tonight") { const d = new Date(); if (d.getHours() >= 4 && d.getHours() < 22) d.setHours(22, 0, 0, 0); date = d; }
      else date = new Date(+date + Number(h) * 3600e3);
      render();
    }));
    q(".geo").addEventListener("click", () => {
      navigator.geolocation?.getCurrentPosition((g) => { loc = { lat: g.coords.latitude, lon: g.coords.longitude, label: "your location", approx: false }; ctx.setLoc?.(loc); render(); },
        () => { q(".loc").textContent = "Location permission was not given."; }, { timeout: 10000 });
    });
    canvas.addEventListener("click", (e) => {
      if (!loc) return;
      const rc = canvas.getBoundingClientRect(), x = e.clientX - rc.left, y = e.clientY - rc.top;
      let best = null, bd = 18;
      for (const t of targets) { const d = Math.hypot(t.x - x, t.y - y) - (t.big ? 4 : 0); if (d < bd) { bd = d; best = t; } }
      const d = best ? describe(best, mode(), loc, date) : "Nothing bright there. Tap closer to a star or planet.";
      const pick = q(".skypick");
      pick.textContent = typeof d === "string" ? d : d.text;
      if (typeof d === "object") { const a = document.createElement("a"); a.href = d.link; a.textContent = " More about this star →"; pick.appendChild(a); }
    });
    const ro = new ResizeObserver(() => { if (loc && dlg.open) targets = draw(canvas, loc, date, mode()).targets; });
    ro.observe(canvas);
    dlg.addEventListener("close", () => ro.disconnect(), { once: true });
    render();
  }

  return { load, open, draw, night, planetRows };
}
