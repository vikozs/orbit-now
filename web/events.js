// Sky events computed with astronomy-engine (no live source): Moon phases, eclipses, oppositions,
// greatest elongations, seasons, Earth's perihelion, plus the yearly meteor shower peaks (approximate dates).
// Used in the browser (sky map dialog) and at build time (the /events/ page).
import * as A from "astronomy-engine";

const DAY = 864e5;
const QUARTERS = ["New Moon", "First quarter Moon", "Full Moon", "Last quarter Moon"];

// Peak dates move by a day or so from year to year; ZHR = meteors per hour under a perfect dark sky.
export const SHOWERS = [
  { name: "Quadrantids", m: 1, d: 3, zhr: 110, radiant: "Boötes", parent: "asteroid 2003 EH1" },
  { name: "Lyrids", m: 4, d: 22, zhr: 18, radiant: "Lyra", parent: "comet Thatcher" },
  { name: "Eta Aquariids", m: 5, d: 6, zhr: 50, radiant: "Aquarius", parent: "comet Halley" },
  { name: "Southern Delta Aquariids", m: 7, d: 30, zhr: 25, radiant: "Aquarius", parent: "comet 96P/Machholz" },
  { name: "Perseids", m: 8, d: 12, zhr: 100, radiant: "Perseus", parent: "comet Swift–Tuttle" },
  { name: "Draconids", m: 10, d: 8, zhr: 10, radiant: "Draco", parent: "comet Giacobini–Zinner" },
  { name: "Orionids", m: 10, d: 21, zhr: 20, radiant: "Orion", parent: "comet Halley" },
  { name: "Leonids", m: 11, d: 17, zhr: 15, radiant: "Leo", parent: "comet Tempel–Tuttle" },
  { name: "Geminids", m: 12, d: 14, zhr: 150, radiant: "Gemini", parent: "asteroid 3200 Phaethon" },
  { name: "Ursids", m: 12, d: 22, zhr: 10, radiant: "Ursa Minor", parent: "comet 8P/Tuttle" },
];

const OUTER = ["Mars", "Jupiter", "Saturn", "Uranus", "Neptune"];
const NAKED = new Set(["Mars", "Jupiter", "Saturn"]);

// each event: { at: Date, kind, title, text: { curious, learn, fan } }
export function skyEvents(from = new Date(), days = 60) {
  const end = new Date(+from + days * DAY);
  const out = [];
  const add = (at, kind, title, curious, learn, fan) => { if (at >= from && at <= end) out.push({ at, kind, title, text: { curious, learn, fan } }); };

  for (let q = A.SearchMoonQuarter(from); q.time.date <= end; q = A.NextMoonQuarter(q)) {
    const name = QUARTERS[q.quarter];
    add(q.time.date, "moon", name,
      [
        "The Moon is between us and the Sun, so we cannot see it. Dark skies for stars!",
        "Half of the Moon is lit. Best seen in the evening.",
        "The whole face of the Moon is lit. It rises at sunset and shines all night.",
        "Half of the Moon is lit. Look for it in the morning sky.",
      ][q.quarter],
      [
        "New Moon: the Moon passes between Earth and the Sun. Its lit side faces away from us.",
        "First quarter: the Moon has gone a quarter of the way around Earth since New Moon, so we see half of its day side.",
        "Full Moon: Earth is between the Sun and the Moon, so we see all of its day side.",
        "Last quarter: three quarters of the way around. The Moon now rises around midnight.",
      ][q.quarter],
      `${name}, ecliptic elongation ${[0, 90, 180, 270][q.quarter]}°.`);
  }
  for (let e = A.SearchLunarEclipse(from); e.peak.date <= end; e = A.NextLunarEclipse(e.peak)) {
    const k = e.kind;
    add(e.peak.date, "eclipse", `${cap(k)} lunar eclipse`,
      k === "total" ? "The Moon turns a coppery red as it moves into Earth's shadow. Anyone who can see the Moon then can watch it."
        : k === "penumbral" ? "The Moon passes through the pale outer part of Earth's shadow and dims so little that you may not notice. You can see it wherever the Moon is up." : "The Moon moves into Earth's shadow and part of it darkens. You can see it wherever the Moon is up.",
      "Earth lies exactly between the Sun and the Moon, so Earth's shadow falls on the Moon. A total eclipse looks red because Earth's atmosphere bends red sunlight into the shadow.",
      `${cap(k)} lunar eclipse, greatest at ${iso(e.peak.date)}. Partial phase ${Math.round(e.sd_partial * 2)} min${e.sd_total ? `, totality ${Math.round(e.sd_total * 2)} min` : ""}.`);
  }
  for (let e = A.SearchGlobalSolarEclipse(from); e.peak.date <= end; e = A.NextGlobalSolarEclipse(e.peak)) {
    const k = e.kind;
    const where = e.latitude != null ? ` Greatest eclipse at ${lat(e.latitude)}, ${lon(e.longitude)}.` : "";
    add(e.peak.date, "eclipse", `${cap(k)} solar eclipse`,
      k === "partial" ? "The Moon covers part of the Sun, seen only from some places on Earth. Never look at the Sun without proper eclipse glasses."
        : "The Moon covers the Sun, but only along a narrow path on Earth. Never look at the Sun without proper eclipse glasses.",
      k === "total" ? "The Moon covers the whole Sun and the day turns dark for a few minutes along a narrow path. Use eclipse glasses for every partial phase." : k === "annular" ? "The Moon is a little too far from Earth to cover the Sun, so a bright ring stays around it. Eye protection is needed the whole time." : "The Moon covers part of the Sun as seen from some places on Earth. Eye protection is needed the whole time.",
      `${cap(k)} solar eclipse, ${iso(e.peak.date)}.${where}`);
  }
  for (const body of OUTER) {
    let t = from;
    for (let i = 0; i < 3; i++) {
      const o = A.SearchRelativeLongitude(body, 0, t);
      if (!o || o.date > end) break;
      const naked = NAKED.has(body);
      add(o.date, "planet", `${body} at opposition`,
        naked ? `${body} is at its brightest and is up all night. Look for it rising in the east at sunset.` : `${body} is as close as it gets this year, but you still need a telescope to see it.`,
        `Earth passes between the Sun and ${body}. ${body} is opposite the Sun in our sky, so it rises at sunset, is highest at midnight and is closest to us.`,
        `${body} opposition (heliocentric longitudes equal), ${iso(o.date)}.`);
      t = new Date(+o.date + 10 * DAY);
    }
  }
  for (const body of ["Mercury", "Venus"]) {
    let t = from;
    for (let i = 0; i < 6; i++) {
      const m = A.SearchMaxElongation(body, t);
      if (!m || m.time.date > end) break;
      const sky = m.visibility === "morning" ? "morning sky before sunrise, in the east" : "evening sky after sunset, in the west";
      add(m.time.date, "planet", `${body} farthest from the Sun (${m.visibility})`,
        `A good time to spot ${body} in the ${sky}.`,
        `${body} orbits closer to the Sun than Earth, so it never strays far from the Sun in our sky. Today it is as far from the Sun as it gets: ${Math.round(m.elongation)}°.`,
        `Greatest ${m.visibility === "morning" ? "western" : "eastern"} elongation of ${body}: ${m.elongation.toFixed(1)}°.`);
      t = new Date(+m.time.date + 10 * DAY);
    }
  }
  for (let y = from.getUTCFullYear(); y <= end.getUTCFullYear(); y++) {
    const s = A.Seasons(y);
    const north = { mar_equinox: "spring", jun_solstice: "summer", sep_equinox: "autumn", dec_solstice: "winter" };
    const south = { mar_equinox: "autumn", jun_solstice: "winter", sep_equinox: "spring", dec_solstice: "summer" };
    for (const k of Object.keys(north)) {
      const isEq = k.includes("equinox");
      const name = isEq ? `${k.startsWith("mar") ? "March" : "September"} equinox` : `${k.startsWith("jun") ? "June" : "December"} solstice`;
      add(s[k].date, "season", name,
        `Start of ${north[k]} in the north and ${south[k]} in the south.`,
        isEq ? "Day and night are about equally long everywhere, because the Sun is right above the equator." : `The Sun is as far ${k.startsWith("jun") ? "north" : "south"} as it gets. This is the longest day on one half of Earth and the shortest on the other. Seasons come from Earth's tilted axis, not from its distance to the Sun.`,
        `${name}: apparent solar longitude ${{ mar_equinox: 0, jun_solstice: 90, sep_equinox: 180, dec_solstice: 270 }[k]}°.`);
    }
    for (const sh of SHOWERS) {
      add(new Date(Date.UTC(y, sh.m - 1, sh.d, 12)), "meteors", `${sh.name} meteor shower peak`,
        `Up to ${sh.zhr} shooting stars an hour from a dark place, fewer near towns. Best after midnight.`,
        `Earth passes through dust left by ${sh.parent}. The grains burn up high in the air as shooting stars, which seem to come from ${sh.radiant}.`,
        `${sh.name}: ZHR about ${sh.zhr}, radiant in ${sh.radiant}, parent ${sh.parent}. Peak date approximate (±1 day).`);
    }
  }
  let ap = A.SearchPlanetApsis("Earth", from);
  for (let i = 0; i < 4 && ap.time.date <= end; i++, ap = A.NextPlanetApsis("Earth", ap)) {
    const peri = ap.kind === 0;
    add(ap.time.date, "season", peri ? "Earth closest to the Sun" : "Earth farthest from the Sun",
      peri ? "Earth is at its closest to the Sun this year. Surprised it is winter in the north? Seasons come from Earth's tilt." : "Earth is at its farthest from the Sun this year.",
      `Earth's orbit is a slightly stretched circle. Today we are ${(ap.dist_au * 149.598).toFixed(1)} million km from the Sun.`,
      `Earth at ${peri ? "perihelion" : "aphelion"}: ${ap.dist_au.toFixed(5)} AU.`);
  }
  return out.sort((a, b) => a.at - b.at);
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const iso = (d) => d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
const lat = (x) => `${Math.abs(x).toFixed(0)}°${x < 0 ? "S" : "N"}`;
const lon = (x) => `${Math.abs(x).toFixed(0)}°${x < 0 ? "W" : "E"}`;
