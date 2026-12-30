// Reads text aloud with the browser's own voices (nothing is sent anywhere by us). A voice that does not start
// (for example an online voice blocked by a firewall, or a browser without working speech) is skipped and the next
// voice for the language is tried; when none works, failed() is called so the page can say so.
// Shared by the live model (web/voice.js) and the Listen button on every page (inlined by scripts/build.mjs),
// so it is written in plain ES5 without imports.
export function makeReader(lang, log) {
  log = log || function () {};
  var S = typeof speechSynthesis !== "undefined" ? speechSynthesis : null, bad = [], run = 0, keep = null;
  var re = new RegExp("^" + lang + "([-_]|$)", "i"), nice = /natural|neural|google|premium|enhanced/i;
  // voices on the device first (they work offline and behind firewalls), then the nicer online ones;
  // last of all no chosen voice, only the language, which leaves the choice to the browser (needed on some phones)
  function score(v) { return (v.localService ? 4 : 0) + (nice.test(v.name) ? 2 : 0) + (/^en[-_](GB|US)/i.test(v.lang) ? 1 : 0); }
  function voices() {
    var vs = S ? S.getVoices().filter(function (v) { return re.test(v.lang) && bad.indexOf(v.voiceURI + "|" + v.name) < 0; }) : [];
    vs.sort(function (a, b) { return score(b) - score(a); });
    if (bad.indexOf("default") < 0) vs.push(null);
    return vs;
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
    available: function () { return !!S && (S.getVoices().some(function (v) { return re.test(v.lang); }) || (lang === "en" && !S.getVoices().length)); },
    stop: function () { run++; if (S) S.cancel(); },
    speak: function (texts, done, failed, progress) {
      if (!voices().length) bad.length = 0; // everything failed before: a new tap may try again
      var my = ++run, parts = chunks([].concat(texts)), i = 0;
      if (!S) { if (failed) failed(); return; }
      log(navigator.userAgent + " | voices for " + lang + ": " + S.getVoices().filter(function (v) { return re.test(v.lang); }).length + " of " + S.getVoices().length);
      if (S.speaking || S.pending) S.cancel();
      function next() {
        if (my !== run) return;
        if (i >= parts.length) { if (done) done(); return; }
        var vs = voices();
        if (!vs.length) { run++; if (failed) failed(); return; }
        if (progress) progress(i, parts.length);
        var vo = vs[0];
        var u = new SpeechSynthesisUtterance(parts[i]), started = false, over = false, t0 = Date.now();
        keep = u; // a reference, so the browser does not drop the utterance and its events
        // language as a standard tag (Android lists voices as en_GB) and normal speed: some phones refuse anything else
        u.lang = vo ? vo.lang.replace("_", "-") : (lang === "en" ? "en-GB" : lang); if (vo) u.voice = vo; u.rate = 1;
        log("speak " + (i + 1) + "/" + parts.length + " voice=" + (vo ? vo.name + " " + vo.lang + (vo.localService ? " local" : " online") : "browser default " + u.lang));
        function miss(why) {
          if (over || my !== run) return;
          log("failed: " + why);
          over = true; clearTimeout(tm); S.cancel();
          bad.push(vo ? vo.voiceURI + "|" + vo.name : "default");
          setTimeout(next, 120);
        }
        function ok() { if (over || my !== run) return; over = true; clearTimeout(tm); i++; next(); }
        var tm = setTimeout(function () { if (!started && !S.speaking) miss("no start after 6 s"); }, 6000);
        u.onstart = function () { started = true; clearTimeout(tm); log("start after " + (Date.now() - t0) + " ms"); };
        // ending at once without starting usually means the voice did not speak; but some phones report the end early
        // while they are still speaking, so look again: if the browser still speaks, wait until it is quiet
        u.onend = function () {
          log("end after " + (Date.now() - t0) + " ms, started=" + started + ", speaking=" + S.speaking);
          if (started || Date.now() - t0 > 400) { ok(); return; }
          setTimeout(function () {
            if (!S.speaking && !S.pending) { miss("ended at once"); return; }
            log("still speaking, waiting");
            var w = setInterval(function () { if (my !== run || over) { clearInterval(w); return; } if (!S.speaking && !S.pending) { clearInterval(w); ok(); } }, 300);
          }, 300);
        };
        u.onerror = function (e) {
          log("error " + e.error + " after " + (Date.now() - t0) + " ms");
          if (e.error === "interrupted" || e.error === "canceled") return; if (started) { ok(); return; }
          // the browser waits for a tap; that says nothing about the voice
          if (e.error === "not-allowed") { if (over || my !== run) return; over = true; clearTimeout(tm); run++; if (failed) failed(); return; }
          miss("error " + e.error);
        };
        S.speak(u);
      }
      next(); // at once, inside the click: some browsers only start speaking from a tap
    },
  };
}
