# Orbit Now – pravila
- Vid piše slovensko. Stran je globalna: angleščina je izvorni jezik v korenu (/), drugi jeziki pod /<jezik>/ (zdaj sl, de, fr, es, it; seznam LANGS v web/i18n.js; Vid 20.-21. 12.).
  Nagovor: sl tikanje, de du, fr vous, es tú, it tu.
  Besedila se pišejo v angleščini, prevodi so v content/i18n/<jezik>/*.json (ključ = angleško besedilo, številke kot {0}).
  Strani prevede scripts/i18n.mjs ob gradnji, živi model pa web/i18n.js v brskalniku (translateDom, t, tf, tw).
  Vsako novo besedilo dobi prevod: `npm run build` izpiše, koliko besedil manjka (/tmp/i18n-miss-<jezik>.json), cilj je 0;
  manjkajoča besedila v modelu so v brskalniku v `__i18nMiss`. Strani iz predlog (dogodki, zvezde, planeti) ustvari
  scripts/i18n/sl-templates.py (skloni imen) za sl in scripts/i18n/templates.py + templates-data.json za de/fr/es/it. Stavki z vstavljenimi besedami ali datumi gredo prek tf("... {0} ...").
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
- `npm run check` najprej zažene scripts/validate.mjs: lege planetov (astronomy-engine) proti NASA JPL Horizons (scripts/jpl-reference.json, prenos 24. 12. 2026); meja 1 ločna minuta.
- Ključi v slovarjih: norm() vsako številko zamenja z {0}, {1} ("3D" -> "{0}D"); v besedilih spremenov se izogibaj številkam ali ključ zapiši s {0}.
- Microsoft Clarity (Vid, 29. 12. 2026) šele po privolitvi, nikoli v vdelanem modelu, v kvizu, na /teachers/ ali pri izbiri Learning (web/static/consent.js). Ob novem jeziku dodaj besedila tudi tja. Okna z lokacijo obiskovalca imajo data-clarity-mask.
- Zbiranje napak (Vid, 30. 12. 2026): web/static/err.js ob napaki v skripti pošlje na napake.kosir.info vrsto in besedilo napake, datoteko z vrstico in pot strani, brez piškotkov in naslova IP. Zapis se izbriše 90 dni po zadnji pojavitvi. Ne odstrani skripte in stavka o zasebnosti; nov jezik potrebuje prevod tega stavka. Koda zbiralnika ni v tem repozitoriju.
