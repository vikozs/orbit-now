// Land outlines for the Earth texture: Natural Earth 1:50m land (public domain) via world-atlas (ISC),
// rounded to 0.2° and flattened to rings of [lon, lat] pairs.
import { readFileSync } from "node:fs";
import { feature } from "topojson-client";

export function landData() {
  const topo = JSON.parse(readFileSync(new URL("../node_modules/world-atlas/land-50m.json", import.meta.url), "utf8"));
  const land = feature(topo, topo.objects.land);
  const rings = [];
  const q = (x) => Math.round(x * 5) / 5;
  for (const f of land.features ?? [land]) {
    const g = f.geometry;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    for (const poly of polys) for (const ring of poly) {
      const out = [];
      for (const [x, y] of ring) {
        const a = q(x), b = q(y);
        if (out.length && out[out.length - 2] === a && out[out.length - 1] === b) continue;
        out.push(a, b);
      }
      let x0 = 999, x1 = -999, y0 = 999, y1 = -999;
      for (let i = 0; i < out.length; i += 2) { x0 = Math.min(x0, out[i]); x1 = Math.max(x1, out[i]); y0 = Math.min(y0, out[i + 1]); y1 = Math.max(y1, out[i + 1]); }
      if (out.length >= 8 && (x1 - x0) + (y1 - y0) > 1) rings.push(out); // small islands are invisible at this size
    }
  }
  return { credit: "Land: Natural Earth (public domain) via world-atlas", rings };
}
