// Read aloud with the browser's own speech voices (nothing is sent anywhere; works offline on most devices).
// The voice speaks the page's language; without a voice for it the read-aloud buttons are not shown.
import { LANG, t } from "./i18n.js";
const synth = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
let voice = null;
const RE = LANG === "en" ? /^en(-|_)(GB|US)/i : new RegExp(`^${LANG}([-_]|$)`, "i");
function pickVoice() {
  const vs = synth?.getVoices() || [];
  voice = vs.find((v) => RE.test(v.lang) && /natural|neural|google|premium|enhanced/i.test(v.name))
    || vs.find((v) => RE.test(v.lang)) || (LANG === "en" ? vs.find((v) => /^en/i.test(v.lang)) : null) || null;
}
if (synth) { pickVoice(); synth.addEventListener?.("voiceschanged", pickVoice); }
// English works with the default voice even before the list of voices arrives
export const canSpeak = () => !!synth && (LANG === "en" || !!voice);
export function speak(text, done) {
  if (!synth) { done?.(); return; }
  synth.cancel();
  const u = new SpeechSynthesisUtterance(t(text));
  u.lang = voice?.lang || (LANG === "en" ? "en-GB" : LANG);
  if (voice) u.voice = voice;
  u.rate = 0.95;
  u.onend = () => done?.();
  u.onerror = () => {};
  synth.speak(u);
}
export function stopSpeaking() { synth?.cancel(); }
