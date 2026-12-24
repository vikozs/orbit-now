// Guided tours: a short series of stops, each one selecting a world and setting the clock.
import TOURS from "../content/tours.json";
import { canSpeak, speak, stopSpeaking } from "./voice.js";
import { t } from "./i18n.js";

export const TOUR_TEXT = {
  curious: "Sit back and let the model show you around.",
  learn: "Each stop explains one idea. Good for a lesson or for exploring with children.",
  fan: "Each stop adds a few numbers and dates.",
};

export function createTours({ select, setTime, setSpeed, mode, onEnd }) {
  const card = document.createElement("section");
  card.className = "tourcard";
  card.hidden = true;
  card.setAttribute("aria-live", "polite");
  document.body.appendChild(card);
  let tour = null, i = 0, voiceOn = false, auto = false, timer = null;
  // voice: read each stop aloud; auto: go on to the next stop by itself (after the voice, or after a pause)
  function next() { if (!tour) return; if (i < tour.steps.length - 1) { i++; show(); } else end(); }
  // the bar under the text shows how far the voice (or the pause before the next stop) has got
  function bar(frac, ms = 0) {
    const b = card.querySelector(".tbar i");
    if (!b) return;
    b.style.transition = "none"; b.style.width = `${frac * 100}%`;
    if (ms) { void b.offsetWidth; b.style.transition = `width ${ms}ms linear`; b.style.width = "100%"; }
  }
  function schedule(text) {
    clearTimeout(timer);
    const quiet = () => { const ms = Math.max(5000, text.length * 70); bar(0, auto ? ms : 0); if (auto) timer = setTimeout(next, ms); };
    if (voiceOn) speak(`${i === 0 ? t(tour.title) + ". " : ""}${t(text)}`,
      () => { bar(1); if (auto) timer = setTimeout(next, 1500); },
      () => { voiceOn = false; const n = card.querySelector(".vnote"); if (n) n.hidden = false; card.querySelector(".vo")?.setAttribute("aria-pressed", "false"); quiet(); },
      (k, n) => bar(k / n));
    else quiet();
  }

  function show() {
    const s = tour.steps[i], m = mode() || "curious";
    if (s.t) setTime(new Date(s.t));
    if (s.speed !== undefined) setSpeed(s.speed);
    select(s.focus);
    card.innerHTML = `<p class="tt"></p><p class="tx"></p><div class="tbar" aria-hidden="true"><i></i></div><p class="vnote small" hidden>This device could not read aloud, so the text moves on by itself.</p>
<div class="tn"><button type="button" class="pv">◀ Back</button><span>${i + 1} / ${tour.steps.length}</span><button type="button" class="nx"></button><button type="button" class="ex" aria-label="End tour">×</button></div>
<div class="tn tv">${canSpeak() ? `<button type="button" class="vo" aria-pressed="${voiceOn}">🔊 Read aloud</button>` : ""}<button type="button" class="au" aria-pressed="${auto}">▶ Play by itself</button></div>`;
    card.querySelector(".tt").textContent = tour.title;
    card.querySelector(".tx").textContent = s[m];
    card.querySelector(".pv").disabled = i === 0;
    card.querySelector(".nx").textContent = i === tour.steps.length - 1 ? "Finish" : "Next ▶";
    card.querySelector(".pv").addEventListener("click", () => { i--; show(); });
    card.querySelector(".nx").addEventListener("click", () => { if (i === tour.steps.length - 1) end(); else { i++; show(); } });
    card.querySelector(".ex").addEventListener("click", end);
    card.querySelector(".vo")?.addEventListener("click", (e) => { voiceOn = !voiceOn; e.target.setAttribute("aria-pressed", voiceOn); if (voiceOn) schedule(s[m]); else { stopSpeaking(); schedule(s[m]); } });
    card.querySelector(".au").addEventListener("click", (e) => { auto = !auto; e.target.setAttribute("aria-pressed", auto); if (!auto) clearTimeout(timer); else schedule(s[m]); });
    card.hidden = false;
    schedule(s[m]);
  }
  function start(id, opts = {}) {
    tour = TOURS.tours.find((t) => t.id === id);
    if (opts.voice != null) voiceOn = opts.voice && canSpeak();
    if (opts.auto != null) auto = opts.auto;
    if (!tour) return;
    i = 0;
    show();
  }
  function end() { clearTimeout(timer); stopSpeaking(); card.hidden = true; tour = null; onEnd?.(); }
  function listHtml() {
    return `${canSpeak() ? `<p><label><input type="checkbox" class="tvoice" checked> Read the tour aloud and play it by itself</label></p>` : ""}<ul class="tourlist">${TOURS.tours.map((t) => `<li><button type="button" data-tour="${t.id}"><b>${t.title}</b><span>${t.intro} · about ${t.minutes} min</span></button></li>`).join("")}</ul>`;
  }
  return { start, end, listHtml, tours: TOURS.tours, active: () => !!tour };
}
