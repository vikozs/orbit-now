# Orbit Now – pravila
- Vid piše slovensko; stran je samo v angleščini (globalna, brez /en/ in brez hreflang SL).
- Za vse tri skupine: splošna javnost, šole in otroci, ljubitelji astronomije. Ob prvem obisku obiskovalec izbere,
  kaj ga zanima (web/app.js, MODES); izbira nastavi plasti in raven razlag. Vsaka nova plast mora imeti besedilo za vse tri.
- Izvirno delo: ne kopiraj imen, besedil ali dizajna drugih strani (Eyes on the Solar System, Stellarium Web, Heavens-Above ...).
- Prijazno iskalnikom: vsaka stran ima pravo besedilo v HTML, title, description, canonical, schema.org;
  nove strani se samodejno dodajo v sitemap (scripts/build.mjs). `npm run check` mora uspeti.
- Ostani znotraj brezplačnega Cloudflare paketa (brez KV zapisov na minuto; datoteke < 25 MiB, < 20.000 datotek).
- Živih virov nikoli ne kliči iz brskalnika obiskovalca: bere jih Worker (cron) enkrat in servira posnetek.
  CelesTrak: največ enkrat na 2 h, CSV, ob ne-200 ustavi. Launch Library 2: 15 zahtevkov na uro.
  Izjema: podatki za kraj obiskovalca (oblaki Open-Meteo, /api/clouds) gredo prek Workerja z edge cache (celica 0,5°, 1 h).
- Zunanje povezave: nov zavihek + rel nofollow noopener (extLinks v build.mjs, klik-handler v app.js).
- Na /sources/ pri vsaki plasti navedi vir, licenco in ali je v živo / izračunano / posneto.
- Časovni pas: obiskovalec vidi svoj lokalni čas in UTC; nikoli fiksnega pasu.
- Brez oglasov in naročnin (Open-Meteo in podobni so brezplačni samo nekomercialno).
- NASA ključ: Worker secret NASA_API_KEY (Vid ga vpiše sam), nikoli v repozitorij.
- Ob vsaki objavi zvišaj verzijo v package.json in dodaj vnos v content/changelog.json.
- Različica 1.0 (in višje) samo z Vidovim izrecnim OK; do takrat objavljaj 0.x.
