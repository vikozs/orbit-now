// Guided tours: a short series of stops, each one selecting a world and setting the clock.
import TOURS from "../content/tours.json";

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
  let tour = null, i = 0;

  function show() {
    const s = tour.steps[i], m = mode() || "curious";
    if (s.t) setTime(new Date(s.t));
    if (s.speed !== undefined) setSpeed(s.speed);
    select(s.focus);
    card.innerHTML = `<p class="tt"></p><p class="tx"></p>
<div class="tn"><button type="button" class="pv">◀ Back</button><span>${i + 1} / ${tour.steps.length}</span><button type="button" class="nx"></button><button type="button" class="ex" aria-label="End tour">×</button></div>`;
    card.querySelector(".tt").textContent = tour.title;
    card.querySelector(".tx").textContent = s[m];
    card.querySelector(".pv").disabled = i === 0;
    card.querySelector(".nx").textContent = i === tour.steps.length - 1 ? "Finish" : "Next ▶";
    card.querySelector(".pv").addEventListener("click", () => { i--; show(); });
    card.querySelector(".nx").addEventListener("click", () => { if (i === tour.steps.length - 1) end(); else { i++; show(); } });
    card.querySelector(".ex").addEventListener("click", end);
    card.hidden = false;
  }
  function start(id) {
    tour = TOURS.tours.find((t) => t.id === id);
    if (!tour) return;
    i = 0;
    show();
  }
  function end() { card.hidden = true; tour = null; onEnd?.(); }
  function listHtml() {
    return `<ul class="tourlist">${TOURS.tours.map((t) => `<li><button type="button" data-tour="${t.id}"><b>${t.title}</b><span>${t.intro} · about ${t.minutes} min</span></button></li>`).join("")}</ul>`;
  }
  return { start, end, listHtml, tours: TOURS.tours, active: () => !!tour };
}
