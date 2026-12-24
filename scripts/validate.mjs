// Checks our planet positions (astronomy-engine, the same library the browser uses)
// against reference positions from NASA JPL Horizons (scripts/jpl-reference.json).
// Fails when a planet is off by more than the tolerance. Run: node scripts/validate.mjs
import { readFile } from "node:fs/promises";
import * as A from "astronomy-engine";

const ref = JSON.parse(await readFile(new URL("./jpl-reference.json", import.meta.url), "utf8"));
const MAX_ARCMIN = 1;      // direction seen from the Sun
const MAX_REL_DIST = 1e-4; // distance from the Sun
let worst = 0, fails = 0, n = 0;
for (const [name, rows] of Object.entries(ref.bodies)) {
  for (const r of rows) {
    const t = A.AstroTime.FromTerrestrialTime(r.jd_tt - 2451545.0);
    const v = A.HelioVector(A.Body[name], t);
    const a = [v.x, v.y, v.z], b = [r.x, r.y, r.z];
    const la = Math.hypot(...a), lb = Math.hypot(...b);
    const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb);
    const arcmin = (Math.acos(Math.min(1, cos)) * 180 / Math.PI) * 60;
    const rel = Math.abs(la - lb) / lb;
    n++; worst = Math.max(worst, arcmin);
    if (arcmin > MAX_ARCMIN || rel > MAX_REL_DIST) {
      fails++;
      console.error(`off: ${name} JD ${r.jd_tt}: ${arcmin.toFixed(3)}′, distance ${(rel * 100).toFixed(4)} %`);
    }
  }
}
if (fails) { console.error(`validate: ${fails} of ${n} positions differ from JPL Horizons`); process.exit(1); }
console.log(`validate: ${n} positions match JPL Horizons (worst ${worst.toFixed(3)}′)`);
