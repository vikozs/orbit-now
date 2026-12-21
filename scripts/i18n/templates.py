# Generates content/i18n/<lang>/templates.json for German, French, Spanish and Italian: the texts of pages made from one
# English template per kind (meteor showers, oppositions, eclipses, star pages, planet pages), with the right articles.
# Slovenian has its own generator (sl-templates.py) because of its grammatical cases.
# Run: python3 scripts/i18n/templates.py   (after editing the words below or content/stars.json)
import json, os, re
HERE = os.path.dirname(__file__)
ROOT = os.path.join(HERE, "..", "..")
SUF = " | Orbit Now"
SHOWERS = ["Quadrantids", "Lyrids", "Eta Aquariids", "Southern Delta Aquariids", "Perseids", "Draconids", "Orionids", "Leonids", "Geminids", "Ursids"]
PARENT = {"Quadrantids": ("asteroid", "{0} EH{1}"), "Lyrids": ("comet", "Thatcher"), "Eta Aquariids": ("comet", "Halley"),
  "Southern Delta Aquariids": ("comet", "{0}P/Machholz"), "Perseids": ("comet", "Swift–Tuttle"), "Draconids": ("comet", "Giacobini–Zinner"),
  "Orionids": ("comet", "Halley"), "Leonids": ("comet", "Tempel–Tuttle"), "Geminids": ("asteroid", "{0} Phaethon"), "Ursids": ("comet", "{0}P/Tuttle")}
SHOWER_CON = {"Quadrantids": "Boötes", "Lyrids": "Lyra", "Eta Aquariids": "Aquarius", "Southern Delta Aquariids": "Aquarius", "Perseids": "Perseus",
  "Draconids": "Draco", "Orionids": "Orion", "Leonids": "Leo", "Geminids": "Gemini", "Ursids": "Ursa Minor"}
STAR_CON = {"Sirius": "Canis Major", "Canopus": "Carina", "Rigil Kentaurus": "Centaurus", "Arcturus": "Boötes", "Vega": "Lyra", "Capella": "Auriga",
  "Rigel": "Orion", "Procyon": "Canis Minor", "Achernar": "Eridanus", "Betelgeuse": "Orion", "Hadar": "Centaurus", "Altair": "Aquila", "Acrux": "Crux",
  "Aldebaran": "Taurus", "Antares": "Scorpius", "Spica": "Virgo", "Pollux": "Gemini", "Fomalhaut": "Piscis Austrinus", "Deneb": "Cygnus",
  "Regulus": "Leo", "Castor": "Gemini", "Polaris": "Ursa Minor"}
OPP = ["Mars", "Jupiter", "Saturn", "Uranus", "Neptune"]
ECL = ["Annular solar eclipse", "Total solar eclipse", "Partial solar eclipse", "Total lunar eclipse", "Partial lunar eclipse", "Penumbral lunar eclipse"]
BODIES = ["sun", "mercury", "venus", "earth", "moon", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"]
BODY_EN = {"sun": "Sun", "mercury": "Mercury", "venus": "Venus", "earth": "Earth", "moon": "Moon", "mars": "Mars", "jupiter": "Jupiter",
  "saturn": "Saturn", "uranus": "Uranus", "neptune": "Neptune", "pluto": "Pluto"}
BODY_SHORT_EN = {k: v[0] for k, v in json.load(open(os.path.join(HERE, "sl-body-short.json"))).items()}
LANGDATA = json.load(open(os.path.join(HERE, "templates-data.json")))

def renum(s, start):
    return re.sub(r"\{(\d+)\}", lambda m: "{%d}" % (int(m.group(1)) + start), s)
def norm(s):
    s = s.strip().rstrip(".")
    i = [-1]
    def r(m):
        i[0] += 1; return "{%d}" % i[0]
    return re.sub(r"\d+(?:[.,]\d+)*", r, s)

stars = json.load(open(os.path.join(ROOT, "content", "stars.json")))["stars"]
for lang, L in LANGDATA.items():
    T = {}
    P = L["phrases"]
    f = lambda key, **kw: P[key].format(**kw)
    con = L["constellations"]  # English -> [name, "in the constellation" phrase, "from the constellation" phrase]
    for en in SHOWERS:
        n = L["showers"][en]
        pk, pname = PARENT[en]
        c = con[SHOWER_CON[en]]
        peak = f"{en} meteor shower peak"
        T[f"{peak} {{0}}: date, time and how to see it{SUF}"] = f("shower_title", n=n) + SUF
        T[f"{peak} {{0}}: date, time and how to see it"] = f("shower_title", n=n)
        T[f"{peak} on {{0}}. Up to {{1}} shooting stars an hour from a dark place, fewer near towns. Best after midnight"] = f("shower_desc", n=n)
        T[f"{peak} {{0}}"] = f("shower_peak_year", n=n)
        T[peak] = f("shower_peak", n=n)
        T[f"{peak}, {{0}}-{{1}}-{{2}}"] = f("shower_peak", n=n) + ", {0}-{1}-{2}"
        why_en = f"Earth passes through dust left by {pk} {pname}. The grains burn up high in the air as shooting stars, which seem to come from {SHOWER_CON[en]}"
        why = f("shower_why", by=P["by_" + pk], p=pname, frm=c[2])
        T[why_en] = why
        cnt = pname.count("{")
        T[f"<b><a>{peak}</a></b><br>{why_en}"] = f"<b><a>{f('shower_peak', n=n)}</a></b><br>{why}"
        T[f"{en}: ZHR about {{0}}, radiant in {SHOWER_CON[en]}, parent {pk} {renum(pname, 1)}. Peak date approximate (±{{{cnt + 1}}} day"] = \
            f("shower_fan", n=n, inc=c[1], pk=P[pk], p=renum(pname, 1), k="{%d}" % (cnt + 1))
        T[en] = n
    for en in OPP:
        n = L["planets"][en.lower()]
        bright = en in ("Mars", "Jupiter", "Saturn")
        desc_en = f"{en} is at its brightest and is up all night. Look for it rising in the east at sunset" if bright else \
                  f"{en} is as close as it gets this year, but you still need a telescope to see it"
        desc = f("opp_bright" if bright else "opp_dim", n=n)
        T[f"{en} at opposition {{0}}: date, time and how to see it{SUF}"] = f("opp_title", n=n) + SUF
        T[f"{en} at opposition {{0}}: date, time and how to see it"] = f("opp_title", n=n)
        T[f"{en} at opposition on {{0}}. {desc_en}"] = f("opp_on", n=n) + " " + desc
        T[f"{en} at opposition {{0}}"] = f("opp", n=n) + " {0}"
        T[f"{en} at opposition"] = f("opp", n=n)
        T[f"{en} at opposition, {{0}}-{{1}}-{{2}}"] = f("opp", n=n) + ", {0}-{1}-{2}"
        T[desc_en] = desc
        why_en = f"Earth passes between the Sun and {en}. {en} is opposite the Sun in our sky, so it rises at sunset, is highest at midnight and is closest to us"
        why = f("opp_why", n=n)
        T[why_en] = why
        T[f"<b><a>{en} at opposition</a></b><br>{why_en}"] = f"<b><a>{f('opp', n=n)}</a></b><br>{why}"
        of = L.get("of_vowel", "") if n[0] in "AEIOUÁÉÍÓÚ" and L.get("of_vowel") else P["of"]
        T[f"{en} opposition (heliocentric longitudes equal), {{0}}-{{1}}-{{2}} {{3}}:{{4}} UTC"] = f("opp_fan", of=of, n=n)
    E = L["eclipse_text"]
    SOLAR_DESC_EN = "The Moon covers the Sun, but only along a narrow path on Earth. Never look at the Sun without proper eclipse glasses"
    LUNAR_TOTAL_EN = "The Moon turns a coppery red as it moves into Earth's shadow. Anyone who can see the Moon then can watch it"
    LUNAR_PART_EN = "The Moon moves into Earth's shadow and part of it darkens. You can see it wherever the Moon is up"
    LUNAR_WHY_EN = "Earth lies exactly between the Sun and the Moon, so Earth's shadow falls on the Moon. A total eclipse looks red because Earth's atmosphere bends red sunlight into the shadow"
    WHY_EN = {"Annular solar eclipse": "The Moon is a little too far from Earth to cover the Sun, so a bright ring stays around it. Eye protection is needed the whole time",
              "Total solar eclipse": "The Moon covers the whole Sun and the day turns dark for a few minutes along a narrow path. Use eclipse glasses for every partial phase",
              "Partial solar eclipse": "The Moon covers only part of the Sun. Eye protection is needed the whole time"}
    for en in ECL:
        n = L["eclipses"][en]
        if "solar" in en: d_en, d, why_en, why = SOLAR_DESC_EN, E["solar_desc"], WHY_EN[en], E[en]
        else:
            d_en, d = (LUNAR_TOTAL_EN, E["lunar_total"]) if en.startswith("Total") else (LUNAR_PART_EN, E["lunar_part"])
            why_en, why = LUNAR_WHY_EN, E["lunar_why"]
        T[f"{en} {{0}}: date, time and how to see it{SUF}"] = f("ecl_title", n=n) + SUF
        T[f"{en} {{0}}: date, time and how to see it"] = f("ecl_title", n=n)
        T[f"{en} on {{0}}. {d_en}"] = f("ecl_on", n=n) + " " + d
        T[f"{en} {{0}}"] = n + " {0}"
        T[en] = n
        T[f"{en}, {{0}}-{{1}}-{{2}}"] = n + ", {0}-{1}-{2}"
        T[d_en] = d
        T[why_en] = why
        T[f"<b><a>{en}</a></b><br>{why_en}"] = f"<b><a>{n}</a></b><br>{why}"
        if "lunar" in en:
            T[f"{en}, greatest at {{0}}-{{1}}-{{2}} {{3}}:{{4}} UTC. Partial phase {{5}} min"] = f("ecl_lunar_fan", n=n)
            T[f"{en}, greatest at {{0}}-{{1}}-{{2}} {{3}}:{{4}} UTC. Partial phase {{5}} min, totality {{6}} min"] = f("ecl_lunar_fan", n=n) + P["totality"]
        else:
            for ns in ("N", "S"):
                for ew in ("E", "W"):
                    T[f"{en}, {{0}}-{{1}}-{{2}} {{3}}:{{4}} UTC. Greatest eclipse at {{5}}°{ns}, {{6}}°{ew}"] = \
                        f("ecl_solar_fan", n=n, ns=L["compass"][ns], ew=L["compass"][ew])
    KIND, ABOUT = L["star_kinds"], L["star_about"]
    for st in stars:
        en = st["name"]; n = L["stars"][en]; c = con[STAR_CON[en]]
        T[f"{en}: distance, size and facts{SUF}"] = f("star_title", n=n) + SUF
        T[f"{en}: distance, size and facts"] = f("star_title", n=n)
        about_en = norm(st["about"]); about = ABOUT[about_en]
        kind = st["kind"]
        T[f"{en} is a {kind} in {STAR_CON[en]}, {{0}} light years away. {renum(about_en, 1)}"] = f("star_desc", n=n, kind=KIND[kind], inc=c[1]) + " " + renum(about, 1)
        T[about_en] = about
        T[norm(kind)] = KIND[kind]
        spec = norm(st["spec"]); k = spec.count("{")
        neg = "-" if st["mag"] < 0 else ""
        T[f"Spectral type {spec}, apparent magnitude {neg}{{{k}}}, radius about {{{k+1}}} times the Sun's, distance {{{k+2}}} light years ({{{k+3}}} parsecs). In the constellation {STAR_CON[en]}"] = \
            f("star_fan", spec=spec, mag=neg + "{%d}" % k, r="{%d}" % (k + 1), ly="{%d}" % (k + 2), pc="{%d}" % (k + 3), inc=c[1][0].upper() + c[1][1:])
        T[f"<a>{en}</a><br><small>{STAR_CON[en]}</small>"] = f"<a>{n}</a><br><small>{c[0]}</small>"
    for slug in BODIES:
        en = BODY_EN[slug]; b = L["bodies"][slug]  # [the (subject), The (start of a sentence), object]
        the = f"the {en}" if slug in ("sun", "moon") else en
        T[f"Where is {the} right now? Live {{0}}D position{SUF}"] = f("where", the=b[0]) + SUF
        T[f"Where is {the} right now? Live {{0}}D position"] = f("where", the=b[0])
        T[f"{en} in the live Solar System"] = f("in_live", The=b[1])
        T[f"See {the} where it is right now"] = f("see_now", the=b[0])
        T[f"<a>See {the} where it is right now</a>"] = f"<a>{f('see_now', the=b[0])}</a>"
        s_en, s = BODY_SHORT_EN[slug], L["body_short"][slug]
        k = s_en.count("{")
        if slug == "sun":
            T[f"{s_en}. See the Sun and the planets around it in a live {{{k}}}D model of the Solar System, with key facts and explanations"] = s + ". " + f("see_sun", k="{%d}" % k)
        else:
            T[f"{s_en}. See {the} in a live {{{k}}}D model of the Solar System, with key facts and explanations"] = s + ". " + f("see_body", obj=b[2], k="{%d}" % k)
        T[s_en] = s
    out = os.path.join(ROOT, "content", "i18n", lang, "templates.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    json.dump(T, open(out, "w"), ensure_ascii=False, indent=0, sort_keys=True)
    print(lang, len(T), "entries")
