// Read aloud with the browser's own speech voices (nothing is sent anywhere; works offline on most devices).
const synth = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
export const canSpeak = !!synth;
let voice = null;
function pickVoice() {
  const vs = synth?.getVoices() || [];
  voice = vs.find((v) => /^en(-|_)(GB|US)/i.test(v.lang) && /natural|neural|google|premium|enhanced/i.test(v.name))
    || vs.find((v) => /^en(-|_)(GB|US)/i.test(v.lang)) || vs.find((v) => /^en/i.test(v.lang)) || null;
}
if (synth) { pickVoice(); synth.addEventListener?.("voiceschanged", pickVoice); }
export function speak(text, done) {
  if (!synth) { done?.(); return; }
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = voice?.lang || "en-GB";
  if (voice) u.voice = voice;
  u.rate = 0.95;
  u.onend = () => done?.();
  u.onerror = () => {};
  synth.speak(u);
}
export function stopSpeaking() { synth?.cancel(); }
