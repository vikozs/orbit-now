// Read aloud with the browser's own speech voices (nothing is sent anywhere; works offline on most devices).
// The voice speaks the page's language; without a voice for it the read-aloud buttons are not shown.
import { LANG, t } from "./i18n.js";
import { makeReader } from "./reader.js";
const R = typeof window !== "undefined" ? makeReader(LANG) : null;
export const canSpeak = () => !!R && R.available();
// failed() is called when no voice works (without it, done() is called, so a tour that plays by itself goes on);
// progress(i, n) before each spoken piece
export function speak(text, done, failed, progress) { if (!R) { (failed || done)?.(); return; } R.speak([t(text)], done, () => (failed || done)?.(), progress); }
export function stopSpeaking() { R?.stop(); }
