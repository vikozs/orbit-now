// Reads text aloud with the browser's own voices (nothing is sent anywhere by us). A voice that does not start
// (for example an online voice blocked by a firewall, or a browser without working speech) is skipped and the next
// voice for the language is tried; when none works, failed() is called so the page can say so.
// Shared by the live model (web/voice.js) and the Listen button on every page (inlined by scripts/build.mjs),
// so it is written in plain ES5 without imports.
export function makeReader(lang) {
  var S = typeof speechSynthesis !== "undefined" ? speechSynthesis : null, bad = [], run = 0, keep = null;
  var re = new RegExp("^" + lang + "([-_]|$)", "i"), nice = /natural|neural|google|premium|enhanced/i;
  function score(v) { return (nice.test(v.name) ? 4 : 0) + (/^en[-_](GB|US)/i.test(v.lang) ? 2 : 0) + (v.localService ? 1 : 0); }
  function voices() {
    var vs = S ? S.getVoices().filter(function (v) { return re.test(v.lang) && bad.indexOf(v.voiceURI + "|" + v.name) < 0; }) : [];
    return vs.sort(function (a, b) { return score(b) - score(a); });
  }
  // short pieces: some browsers stop a single utterance after about 15 seconds
  function chunks(texts) {
    var out = [];
    texts.forEach(function (t) {
      var cur = "";
      (String(t).replace(/\s+/g, " ").match(/.+?(?:[.!?]+(?=\s)|$)/g) || []).forEach(function (s) {
        s = s.trim(); if (!s) return;
        if (cur && (cur + " " + s).length > 180) { out.push(cur); cur = s; } else cur = cur ? cur + " " + s : s;
      });
      if (cur) out.push(cur);
    });
    return out;
  }
  return {
    // English can use the default voice before the list of voices has arrived
    available: function () { return !!S && (voices().length > 0 || (lang === "en" && !bad.length && !S.getVoices().length)); },
    stop: function () { run++; if (S) S.cancel(); },
    speak: function (texts, done, failed) {
      var my = ++run, parts = chunks([].concat(texts)), i = 0;
      if (!S) { if (failed) failed(); return; }
      S.cancel();
      function next() {
        if (my !== run) return;
        if (i >= parts.length) { if (done) done(); return; }
        var vo = voices()[0] || null;
        if (!vo && (bad.length || lang !== "en")) { run++; if (failed) failed(); return; }
        var u = new SpeechSynthesisUtterance(parts[i]), started = false, over = false, t0 = Date.now();
        keep = u; // a reference, so the browser does not drop the utterance and its events
        u.lang = vo ? vo.lang : "en-GB"; if (vo) u.voice = vo; u.rate = 0.95;
        function miss() {
          if (over || my !== run) return;
          over = true; clearTimeout(tm); S.cancel();
          bad.push(vo ? vo.voiceURI + "|" + vo.name : "default");
          setTimeout(next, 120);
        }
        function ok() { if (over || my !== run) return; over = true; clearTimeout(tm); i++; next(); }
        var tm = setTimeout(function () { if (!started && !S.speaking) miss(); }, 6000);
        u.onstart = function () { started = true; clearTimeout(tm); };
        // ending at once without starting means the voice did not speak
        u.onend = function () { if (started || Date.now() - t0 > 400) ok(); else miss(); };
        u.onerror = function (e) { if (e.error === "interrupted" || e.error === "canceled") return; if (started) ok(); else miss(); };
        S.speak(u);
      }
      setTimeout(next, 60);
    },
  };
}
