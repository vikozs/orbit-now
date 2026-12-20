// Compacts the d3-celestial star catalogue (BSD-3-Clause, Olaf Frohn; stars from the Hipparcos/XHIP catalogue)
// into one small file for the sky map: stars to magnitude 5.8, proper names, constellation lines and labels.
import { readFileSync } from "node:fs";

const dir = new URL("../node_modules/d3-celestial/data/", import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, dir), "utf8"));
const r2 = (x) => Math.round(x * 100) / 100;
const ra = (x) => r2(x < 0 ? x + 360 : x);

export function skyData(maxMag = 5.8) {
  const names = read("starnames.json");
  const stars = [], named = [];
  for (const f of read("stars.6.json").features) {
    const { mag, bv } = f.properties;
    if (mag > maxMag) continue;
    const [x, y] = f.geometry.coordinates;
    stars.push(ra(x), r2(y), Math.round(mag * 10) / 10, Math.round((Number(bv) || 0.6) * 10) / 10);
    const n = names[f.id];
    if (n?.name && mag < 2.6) named.push([ra(x), r2(y), n.name, Math.round(mag * 10) / 10]);
  }
  const con = {};
  for (const f of read("constellations.json").features) {
    const [x, y] = f.geometry.coordinates;
    con[f.id] = { n: f.properties.en || f.properties.name, r: Number(f.properties.rank) || 3, p: [ra(x), r2(y)] };
  }
  const lines = read("constellations.lines.json").features.map((f) => [f.id, f.geometry.coordinates.map((l) => l.map(([x, y]) => [ra(x), r2(y)]))]);
  return {
    credit: "Star and constellation data: d3-celestial by Olaf Frohn (BSD-3-Clause), from the Hipparcos/XHIP catalogue.",
    stars, named, con, lines,
  };
}
