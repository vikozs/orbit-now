// A flat, top-down view of the planets for devices without WebGL (or with it switched off): positions are
// computed the same way as in the 3D model, drawn on a 2D canvas and refreshed once a minute.
import * as A from "astronomy-engine";
import { t as tx, LOCALE } from "./i18n.js";

const PLANETS = [["mercury", "Mercury", "#b5a999"], ["venus", "Venus", "#e8c27a"], ["earth", "Earth", "#4f8bdc"], ["mars", "Mars", "#d0613c"],
  ["jupiter", "Jupiter", "#d8b48a"], ["saturn", "Saturn", "#e3cf98"], ["uranus", "Uranus", "#9bd7de"], ["neptune", "Neptune", "#4d6fdc"]];

const ECL = A.Rotation_EQJ_ECL();

export function orrery2d(stage) {
  stage.classList.add("flat");
  const c = document.createElement("canvas");
  c.setAttribute("role", "img");
  stage.appendChild(c);
  const note = document.createElement("p");
  note.className = "flatnote";
  note.textContent = tx("Your browser cannot show the 3D model, so this is a flat view from above. Distances are compressed.");
  // a phone that is only short of graphics memory can often show the 3D model on the next try
  const again = document.createElement("button");
  again.type = "button"; again.textContent = tx("Load again"); again.onclick = () => location.reload();
  note.append(" ", again);
  stage.appendChild(note);
  function draw() {
    const w = stage.clientWidth, h = stage.clientHeight, k = Math.min(devicePixelRatio || 1, 2);
    c.width = w * k; c.height = h * k; c.style.width = w + "px"; c.style.height = h + "px";
    const g = c.getContext("2d"), now = new Date(), cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 30;
    const sc = (au) => (Math.sqrt(au) / Math.sqrt(30.1)) * R;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = "#05070d"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#ffcf5a"; g.beginPath(); g.arc(cx, cy, 8, 0, 7); g.fill();
    g.font = "13px system-ui, sans-serif"; g.textBaseline = "middle";
    const names = [];
    for (const [slug, name, col] of PLANETS) {
      const v = A.RotateVector(ECL, A.HelioVector(A.Body[name], now)), au = Math.hypot(v.x, v.y, v.z), r = sc(au);
      g.strokeStyle = "rgba(127,178,255,.18)"; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
      const th = Math.atan2(v.y, v.x), x = cx + Math.cos(th) * r, y = cy - Math.sin(th) * r;
      g.fillStyle = col; g.beginPath(); g.arc(x, y, slug === "jupiter" || slug === "saturn" ? 6 : 4, 0, 7); g.fill();
      g.fillStyle = "#c9d2e4"; g.fillText(tx(name), x + 9, y);
      names.push(tx(name));
    }
    g.fillStyle = "#9aa4ba"; g.fillText(now.toLocaleString(LOCALE, { dateStyle: "medium", timeStyle: "short" }), 12, h - 16);
    c.setAttribute("aria-label", tx("Positions of the planets around the Sun right now, seen from above") + ": " + names.join(", "));
  }
  draw();
  addEventListener("resize", draw);
  setInterval(draw, 60000);
}
