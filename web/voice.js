// Read aloud with the browser's own speech voices (nothing is sent anywhere; works offline on most devices).
// The voice speaks the page's language; without a voice for it the read-aloud buttons are not shown.
import { LANG, t } from "./i18n.js";
import { makeReader } from "./reader.js";
const R = typeof window !== "undefined" ? makeReader(LANG) : null;
export const canSpeak = () => !!R && R.available();
// done() is also called when no voice works, so a tour that plays by itself goes on
export function speak(text, done) { if (!R) { done?.(); return; } R.speak([t(text)], done, () => done?.()); }
export function stopSpeaking() { R?.stop(); }
