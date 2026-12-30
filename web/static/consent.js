// Microsoft Clarity records a visit only after the visitor allows it. Before that nothing is requested from Microsoft.
// Never in embeds, on quiz and school pages, or for visitors who chose Learning (children).
(function () {
  var ID = "100scu5k85y", KEY = "recordings", YEAR = 365 * 864e5, bar = null;
  var TXT = {
      "en": {
          "name": "Cookies",
          "bar": "May Microsoft Clarity record clicks and scrolling on this site, so that we can fix what is unclear? It uses cookies. What you type is not recorded.",
          "yes": "Allow",
          "no": "No, thanks",
          "link": "Microsoft’s privacy statement"
      },
      "sl": {
          "name": "Piškotki",
          "bar": "Ali sme Microsoft Clarity na tej strani beležiti klike in pomikanje, da popravimo, kar ni jasno? Uporablja piškotke. Kar vpišeš, se ne beleži.",
          "yes": "Dovolim",
          "no": "Ne, hvala",
          "link": "Microsoftova izjava o zasebnosti"
      },
      "de": {
          "name": "Cookies",
          "bar": "Darf Microsoft Clarity auf dieser Website Klicks und Scrollen aufzeichnen, damit wir Unklares verbessern können? Es verwendet Cookies. Was du eintippst, wird nicht aufgezeichnet.",
          "yes": "Erlauben",
          "no": "Nein, danke",
          "link": "Datenschutzerklärung von Microsoft"
      },
      "fr": {
          "name": "Cookies",
          "bar": "Microsoft Clarity peut-il enregistrer les clics et le défilement sur ce site, pour que nous corrigions ce qui n’est pas clair ? Il utilise des cookies. Ce que vous écrivez n’est pas enregistré.",
          "yes": "Autoriser",
          "no": "Non, merci",
          "link": "Déclaration de confidentialité de Microsoft"
      },
      "es": {
          "name": "Cookies",
          "bar": "¿Puede Microsoft Clarity registrar los clics y el desplazamiento en esta web para que mejoremos lo que no se entiende? Usa cookies. Lo que escribes no se registra.",
          "yes": "Permitir",
          "no": "No, gracias",
          "link": "Declaración de privacidad de Microsoft"
      },
      "it": {
          "name": "Cookie",
          "bar": "Microsoft Clarity può registrare clic e scorrimento su questo sito, così sistemiamo ciò che non è chiaro? Usa cookie. Quello che scrivi non viene registrato.",
          "yes": "Consenti",
          "no": "No, grazie",
          "link": "Informativa sulla privacy di Microsoft"
      }
  };
  var X = TXT[document.documentElement.lang] || TXT.en;
  var ls = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var child = function () { return ls("on-mode") === "learn"; };
  var off = /[?&]embed=1/.test(location.search) || /^\/([a-z]{2}\/)?(quiz|teachers)\//.test(location.pathname);
  function saved() { var p = (ls(KEY) || "").split(" "); return Date.now() - p[1] < YEAR ? p[0] : ""; }
  function record() {
    if (window.clarity || off || child()) return;
    // on the live model the visitor may still choose Learning: wait for the choice
    if (document.getElementById("stage") && !ls("on-mode")) return void setTimeout(record, 1000);
    window.clarity = function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
    window.clarity("consentv2", { ad_Storage: "denied", analytics_Storage: "granted" });
    var s = document.createElement("script");
    s.async = true; s.src = "https://www.clarity.ms/tag/" + ID;
    document.head.appendChild(s);
  }
  function choose(v) {
    try { localStorage.setItem(KEY, v + " " + Date.now()); } catch (e) { v = "no"; }
    bar.remove(); bar = null;
    if (v === "yes") return record();
    stop();
  }
  function stop() {
    var running = !!window.clarity;
    if (running) window.clarity("consent", false);
    ["_clck", "_clsk"].forEach(function (n) {
      ["", "; domain=" + location.hostname, "; domain=." + location.hostname].forEach(function (d) { document.cookie = n + "=; path=/; max-age=0" + d; });
    });
    if (running) location.reload(); // the recording script leaves the page only this way
  }
  addEventListener("on-mode", function () { if (child() && window.clarity) stop(); }); // sent by the live model
  function ask(focus) {
    if (!bar) {
      bar = document.createElement("section");
      bar.className = "cookies"; bar.setAttribute("aria-label", X.name); bar.translate = false;
      var p = document.createElement("p"), a = document.createElement("a"), d = document.createElement("div");
      a.href = "https://privacy.microsoft.com/privacystatement"; a.target = "_blank"; a.rel = "nofollow noopener"; a.textContent = X.link;
      p.append(X.bar + " ", a);
      [["no", X.no], ["yes", X.yes]].forEach(function (b) {
        var el = document.createElement("button");
        el.type = "button"; el.value = b[0]; el.textContent = b[1];
        el.addEventListener("click", function () { choose(b[0]); });
        d.append(el);
      });
      bar.append(p, d);
      document.body.append(bar);
    }
    if (focus) bar.querySelector("button").focus();
  }
  document.querySelectorAll("[data-cookies]").forEach(function (b) {
    b.textContent = X.name;
    b.addEventListener("click", function () { ask(true); });
  });
  var v = saved();
  if (v === "yes") return record();
  if (v === "no" || off || navigator.globalPrivacyControl || navigator.doNotTrack === "1") return;
  try { localStorage.setItem(KEY + "-t", "1"); localStorage.removeItem(KEY + "-t"); } catch (e) { return; } // a refusal could not be remembered
  // The first visit starts with the welcome window: one question at a time.
  setTimeout(function wait() {
    if (saved() || bar) return;
    if (document.querySelector("dialog[open], .welcome")) return void setTimeout(wait, 1000);
    if (!child()) ask();
  }, 2500);
})();
