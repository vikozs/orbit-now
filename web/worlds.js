// Surfaces of the worlds, painted in the browser (no image downloads). They are artistic impressions in the
// right colours, except Earth, whose continents come from Natural Earth land outlines.
import * as THREE from "three";

const W = 512, H = 256;

// small seeded value noise, good enough for clouds, bands and dust
function noise2(seed) {
  const P = new Uint8Array(512);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 256; i++) P[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [P[i], P[j]] = [P[j], P[i]]; }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const v = (x, y) => P[(P[x & 255] + y) & 511] / 255;
  const sm = (t) => t * t * (3 - 2 * t);
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi);
    const a = v(xi, yi), b = v(xi + 1, yi), c = v(xi, yi + 1), d = v(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
  // fractal noise that wraps around in longitude (period px)
  return (x, y, oct = 4, period = 8) => {
    let t = 0, amp = 0.5, f = 1;
    for (let o = 0; o < oct; o++) {
      const p = period * f, u = (x / W) * p, w = (y / H) * p * 0.5;
      const a = n(u, w), b = n(u - p, w), k = x / W; // blend with a shifted copy so the seam disappears
      t += amp * (a * (1 - k) + b * k);
      amp *= 0.5; f *= 2;
    }
    return t;
  };
}

const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function paint(fn, w = W, h = H) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, gg, b] = fn(x, y);
    const i = (y * w + x) * 4;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

function banded(seed, colors, opts = {}) {
  const N = noise2(seed), cs = colors.map(hex);
  return paint((x, y) => {
    const lat = y / H;
    const wob = N(x, y, 3, 6) * (opts.wobble ?? 0.06);
    const t = (Math.sin((lat + wob) * Math.PI * (opts.bands ?? 14)) + 1) / 2;
    const k = Math.floor(((lat + wob) * cs.length * 0.999 + cs.length) % cs.length);
    let col = mix(cs[k], cs[(k + 1) % cs.length], t * 0.6);
    if (opts.spot) {
      const dx = (x - opts.spot[0] * W) / 30, dy = (y - opts.spot[1] * H) / 13;
      const d = dx * dx + dy * dy;
      if (d < 1) col = mix(col, hex(opts.spotColor), (1 - d) * 0.85);
    }
    const shade = 0.9 + N(x, y, 4, 24) * 0.2;
    return col.map((v) => Math.min(255, v * shade));
  });
}

function rocky(seed, base, dark, opts = {}) {
  const N = noise2(seed), b = hex(base), d = hex(dark);
  return paint((x, y) => {
    const n = N(x, y, 5, opts.scale ?? 10);
    let col = mix(b, d, Math.max(0, Math.min(1, (n - 0.35) * (opts.contrast ?? 2.2))));
    // craters: small dark rings from a second noise layer
    const c = N(x, y, 2, 60);
    if (opts.craters && c > 0.62) col = mix(col, d, (c - 0.62) * 2);
    const lat = Math.abs(y / H - 0.5) * 2;
    if (opts.caps && lat > 0.88) col = mix(col, [240, 240, 245], Math.min(1, (lat - 0.88) * 14));
    return col;
  });
}

function earthTexture(land) {
  const c = document.createElement("canvas");
  c.width = W * 4; c.height = H * 4;
  const g = c.getContext("2d");
  const sx = c.width / 360, sy = c.height / 180;
  const grd = g.createLinearGradient(0, 0, 0, c.height);
  grd.addColorStop(0, "#1b3f6e"); grd.addColorStop(0.5, "#1d5b93"); grd.addColorStop(1, "#1b3f6e");
  g.fillStyle = grd; g.fillRect(0, 0, c.width, c.height);
  if (land) {
    g.fillStyle = "#5a7d3a";
    g.beginPath();
    for (const r of land.rings) {
      for (let i = 0; i < r.length; i += 2) {
        const x = (r[i] + 180) * sx, y = (90 - r[i + 1]) * sy;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
    }
    g.fill("evenodd");
    // deserts and ice, roughly by latitude
    g.globalCompositeOperation = "source-atop";
    const band = (lat0, lat1, col) => { g.fillStyle = col; g.fillRect(0, (90 - lat1) * sy, c.width, (lat1 - lat0) * sy); };
    band(15, 33, "rgba(196,170,110,0.55)"); band(-32, -18, "rgba(196,170,110,0.45)");
    band(60, 90, "rgba(120,130,110,0.5)");
    band(-90, -62, "rgba(245,248,252,0.95)"); band(72, 90, "rgba(245,248,252,0.9)");
    g.globalCompositeOperation = "source-over";
  }
  // a thin veil of clouds
  const N = noise2(42);
  const cl = paint((x, y) => { const v = N(x, y, 5, 10); const a = Math.max(0, v - 0.55) * 2.4; return [255 * a, 255 * a, 255 * a]; }, W, H);
  g.globalCompositeOperation = "screen"; g.globalAlpha = 0.55;
  g.drawImage(cl, 0, 0, c.width, c.height);
  g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  return c;
}

function sunTexture() {
  const N = noise2(7);
  return paint((x, y) => { const n = N(x, y, 5, 40); return mix([255, 196, 70], [255, 240, 170], n); }, 512, 256);
}

const RECIPES = {
  sun: () => sunTexture(),
  mercury: () => rocky(11, "#a59d94", "#5d5853", { craters: true, scale: 14 }),
  venus: () => banded(12, ["#e9d6a8", "#d9bd85", "#efdfb8"], { bands: 6, wobble: 0.15 }),
  moon: () => rocky(13, "#b9b7b2", "#5f5e5b", { craters: true, scale: 6, contrast: 2.6 }),
  mars: () => rocky(14, "#c1663b", "#6e3420", { caps: true, scale: 7 }),
  jupiter: () => banded(15, ["#d9b98f", "#f1e4cc", "#b98a5e", "#efe0c6", "#a8784e"], { bands: 18, spot: [0.62, 0.64], spotColor: "#c0573a" }),
  saturn: () => banded(16, ["#e6d3a3", "#d3b97d", "#efe1b9", "#c9ab6e"], { bands: 16, wobble: 0.03 }),
  uranus: () => banded(17, ["#a9e3e8", "#9bd8de", "#b6ecef"], { bands: 6, wobble: 0.02 }),
  neptune: () => banded(18, ["#4b70dd", "#3f61c9", "#5a80ea"], { bands: 8, spot: [0.3, 0.62], spotColor: "#22357f" }),
  pluto: () => rocky(19, "#d8c3a6", "#7a5a42", { scale: 5 }),
};

// returns a texture for a body, or null; Earth waits for the land outlines
export function worldTexture(slug, land) {
  const make = slug === "earth" ? () => earthTexture(land) : RECIPES[slug];
  if (!make) return null;
  const t = new THREE.CanvasTexture(make());
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// rotation periods in hours (negative = turns backwards), for the cosmetic spin of each world
export const SPIN_H = { sun: 609.1, mercury: 1407.6, venus: -5832.5, mars: 24.62, jupiter: 9.93, saturn: 10.66, uranus: -17.24, neptune: 16.11, pluto: -153.3 };

// sphere geometry local frame -> Earth-fixed frame (x: lon 0, y: lon 90°E, z: north)
export const LOCAL_TO_ECEF = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1);

// a plain rocky or icy surface in the given colour, for the smaller moons
export function moonTexture(color, seed) {
  const b = hex(color), d = b.map((v) => Math.round(v * 0.5));
  const toHex = (c) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
  const t = new THREE.CanvasTexture(rocky(Math.round(seed) || 1, color, toHex(d), { craters: true, scale: 8 }));
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Saturn's rings as concentric bands (RingGeometry maps its UVs flat, so a square picture of rings fits);
// r0/r1 are the inner and outer radii of the ring mesh, the Cassini division sits at about 85% out
export function ringTexture(r0, r1) {
  const S = 512, c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d"), N = noise2(23);
  for (let i = 0; i < 400; i++) {
    const f = i / 399, r = (r0 + (r1 - r0) * f) / r1 * (S / 2);
    let a = 0.35 + 0.5 * N(i * 2, 3, 3, 40);
    if (f > 0.25 && f < 0.6) a += 0.25;            // bright B ring
    if (f > 0.6 && f < 0.66) a *= 0.12;            // Cassini division
    if (f < 0.12) a *= 0.4;                        // faint C ring
    g.strokeStyle = `rgba(${Math.round(205 + 30 * f)},${Math.round(185 + 20 * f)},${Math.round(140 + 25 * f)},${Math.min(1, a)})`;
    g.lineWidth = 1.4;
    g.beginPath(); g.arc(S / 2, S / 2, r, 0, 2 * Math.PI); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
