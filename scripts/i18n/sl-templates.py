# Generates content/i18n/sl/templates.json: the Slovenian texts of pages made from one English template per kind
# (meteor showers, oppositions, eclipses, star pages, planet pages), with the names in the right grammatical case.
# Run: python3 scripts/i18n/sl-templates.py   (after editing the names below)
import json, os
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "content", "i18n", "sl", "templates.json")
T = {}
SUF = " | Orbit Now"

# ---- meteor showers: English name -> (Slovenian name, constellation in genitive, parent body)
SHOWERS = {
  "Quadrantids": ("Kvadrantidi", "Volarja", ("asteroid", "{0} EH{1}")),
  "Lyrids": ("Liridi", "Lire", ("comet", "Thatcher")),
  "Eta Aquariids": ("Eta Akvaridi", "Vodnarja", ("comet", "Halley")),
  "Southern Delta Aquariids": ("Južni delta Akvaridi", "Vodnarja", ("comet", "{0}P/Machholz")),
  "Perseids": ("Perzeidi", "Perzeja", ("comet", "Swift–Tuttle")),
  "Draconids": ("Drakonidi", "Zmaja", ("comet", "Giacobini–Zinner")),
  "Orionids": ("Orionidi", "Oriona", ("comet", "Halley")),
  "Leonids": ("Leonidi", "Leva", ("comet", "Tempel–Tuttle")),
  "Geminids": ("Geminidi", "Dvojčkov", ("asteroid", "{0} Phaethon")),
  "Ursids": ("Ursidi", "Malega medveda", ("comet", "{0}P/Tuttle")),
}
CON_EN = {"Quadrantids": "Boötes", "Lyrids": "Lyra", "Eta Aquariids": "Aquarius", "Southern Delta Aquariids": "Aquarius", "Perseids": "Perseus",
          "Draconids": "Draco", "Orionids": "Orion", "Leonids": "Leo", "Geminids": "Gemini", "Ursids": "Ursa Minor"}
def renum(s, start):
    # shift placeholders {0},{1} in a name by `start`
    import re
    return re.sub(r"\{(\d+)\}", lambda m: "{%d}" % (int(m.group(1)) + start), s)
for en, (sl, gen, (pk, pname)) in SHOWERS.items():
    pk_sl = "komet" if pk == "comet" else "asteroid"
    peak = f"{en} meteor shower peak"
    T[f"{peak} {{0}}: date, time and how to see it{SUF}"] = f"{sl}: vrhunec meteorskega roja {{0}}, datum, ura in kako ga videti{SUF}"
    T[f"{peak} {{0}}: date, time and how to see it"] = f"{sl}: vrhunec meteorskega roja {{0}}, datum, ura in kako ga videti"
    T[f"{peak} on {{0}}. Up to {{1}} shooting stars an hour from a dark place, fewer near towns. Best after midnight"] = \
        f"{sl}: vrhunec meteorskega roja {{0}}. Do {{1}} utrinkov na uro s temnega kraja, blizu mest manj. Najbolje po polnoči"
    T[f"{peak} {{0}}"] = f"{sl}: vrhunec meteorskega roja {{0}}"
    T[peak] = f"{sl}: vrhunec meteorskega roja"
    T[f"{peak}, {{0}}-{{1}}-{{2}}"] = f"{sl}: vrhunec meteorskega roja, {{0}}-{{1}}-{{2}}"
    why_en = f"Earth passes through dust left by {pk} {pname}. The grains burn up high in the air as shooting stars, which seem to come from {CON_EN[en]}"
    why_sl = f"Zemlja potuje skozi prah, ki ga je za sabo pustil {pk_sl} {pname}. Zrnca zgorijo visoko v zraku kot utrinki, ki kot da prihajajo iz ozvezdja {gen}"
    T[why_en] = why_sl
    n = pname.count("{")
    T[f"<b><a>{peak}</a></b><br>{why_en}"] = f"<b><a>{sl}: vrhunec meteorskega roja</a></b><br>{why_sl}"
    T[f"{en}: ZHR about {{0}}, radiant in {CON_EN[en]}, parent {pk} {renum(pname, 1)}. Peak date approximate (±{{{n + 1}}} day"] = \
        f"{sl}: ZHR okoli {{0}}, radiant v ozvezdju {gen}, matični {pk_sl} {renum(pname, 1)}. Datum vrhunca je približen (±{{{n + 1}}} dan"
    T[en] = sl

# ---- planets at opposition: name -> (Slovenian, instrumental, genitive)
OPP = {"Mars": ("Mars", "Marsom", "Marsa"), "Jupiter": ("Jupiter", "Jupitrom", "Jupitra"), "Saturn": ("Saturn", "Saturnom", "Saturna"),
       "Uranus": ("Uran", "Uranom", "Urana"), "Neptune": ("Neptun", "Neptunom", "Neptuna")}
for en, (sl, ins, gen) in OPP.items():
    bright = en in ("Mars", "Jupiter", "Saturn")
    desc_en = f"{en} is at its brightest and is up all night. Look for it rising in the east at sunset" if bright else \
              f"{en} is as close as it gets this year, but you still need a telescope to see it"
    desc_sl = f"{sl} je najsvetlejši in na nebu vso noč. Poišči ga nizko na vzhodu ob sončnem zahodu" if bright else \
              f"{sl} je letos najbližje, kar je lahko, a za ogled še vedno potrebuješ teleskop"
    T[f"{en} at opposition {{0}}: date, time and how to see it{SUF}"] = f"{sl} v opoziciji {{0}}: datum, ura in kako ga videti{SUF}"
    T[f"{en} at opposition {{0}}: date, time and how to see it"] = f"{sl} v opoziciji {{0}}: datum, ura in kako ga videti"
    T[f"{en} at opposition on {{0}}. {desc_en}"] = f"{sl} v opoziciji {{0}}. {desc_sl}"
    T[f"{en} at opposition {{0}}"] = f"{sl} v opoziciji {{0}}"
    T[f"{en} at opposition"] = f"{sl} v opoziciji"
    T[f"{en} at opposition, {{0}}-{{1}}-{{2}}"] = f"{sl} v opoziciji, {{0}}-{{1}}-{{2}}"
    T[desc_en] = desc_sl
    why_en = f"Earth passes between the Sun and {en}. {en} is opposite the Sun in our sky, so it rises at sunset, is highest at midnight and is closest to us"
    why_sl = f"Zemlja gre med Soncem in {ins}. {sl} je na našem nebu nasproti Sonca, zato vzide ob sončnem zahodu, opolnoči je najvišje in nam je najbližje"
    T[why_en] = why_sl
    T[f"<b><a>{en} at opposition</a></b><br>{why_en}"] = f"<b><a>{sl} v opoziciji</a></b><br>{why_sl}"
    T[f"{en} opposition (heliocentric longitudes equal), {{0}}-{{1}}-{{2}} {{3}}:{{4}} UTC"] = f"Opozicija {gen} (enaki heliocentrični dolžini), {{0}}-{{1}}-{{2}} {{3}}:{{4}} UTC"

# ---- eclipses
SOLAR_DESC = ("The Moon covers the Sun, but only along a narrow path on Earth. Never look at the Sun without proper eclipse glasses",
              "Luna prekrije Sonce, a le vzdolž ozkega pasu na Zemlji. Nikoli ne glej v Sonce brez pravih očal za mrk")
LUNAR_TOTAL = ("The Moon turns a coppery red as it moves into Earth's shadow. Anyone who can see the Moon then can watch it",
               "Luna se obarva bakreno rdeče, ko vstopi v Zemljino senco. Vidi ga vsak, ki takrat vidi Luno")
LUNAR_PART = ("The Moon moves into Earth's shadow and part of it darkens. You can see it wherever the Moon is up",
              "Luna vstopi v Zemljino senco in del nje potemni. Vidiš ga povsod, kjer je Luna nad obzorjem")
ECL = {
  "Annular solar eclipse": ("Kolobarjasti sončni mrk", SOLAR_DESC, ("The Moon is a little too far from Earth to cover the Sun, so a bright ring stays around it. Eye protection is needed the whole time",
        "Luna je malo predaleč od Zemlje, da bi prekrila vse Sonce, zato okoli nje ostane svetel kolobar. Zaščita za oči je potrebna ves čas")),
  "Total solar eclipse": ("Popolni sončni mrk", SOLAR_DESC, ("The Moon covers the whole Sun and the day turns dark for a few minutes along a narrow path. Use eclipse glasses for every partial phase",
        "Luna prekrije vse Sonce in dan se za nekaj minut stemni vzdolž ozkega pasu. Med vsemi delnimi fazami uporabljaj očala za mrk")),
  "Partial solar eclipse": ("Delni sončni mrk", SOLAR_DESC, ("The Moon covers only part of the Sun. Eye protection is needed the whole time",
        "Luna prekrije le del Sonca. Zaščita za oči je potrebna ves čas")),
  "Total lunar eclipse": ("Popolni lunin mrk", LUNAR_TOTAL, None),
  "Partial lunar eclipse": ("Delni lunin mrk", LUNAR_PART, None),
  "Penumbral lunar eclipse": ("Polsenčni lunin mrk", LUNAR_PART, None),
}
LUNAR_WHY = ("Earth lies exactly between the Sun and the Moon, so Earth's shadow falls on the Moon. A total eclipse looks red because Earth's atmosphere bends red sunlight into the shadow",
             "Zemlja leži natanko med Soncem in Luno, zato Zemljina senca pade na Luno. Popolni mrk je rdeč, ker Zemljino ozračje upogne rdečo sončno svetlobo v senco")
for en, (sl, (d_en, d_sl), why) in ECL.items():
    why = why or LUNAR_WHY
    T[f"{en} {{0}}: date, time and how to see it{SUF}"] = f"{sl} {{0}}: datum, ura in kako ga videti{SUF}"
    T[f"{en} {{0}}: date, time and how to see it"] = f"{sl} {{0}}: datum, ura in kako ga videti"
    T[f"{en} on {{0}}. {d_en}"] = f"{sl} {{0}}. {d_sl}"
    T[f"{en} {{0}}"] = f"{sl} {{0}}"
    T[en] = sl
    T[f"{en}, {{0}}-{{1}}-{{2}}"] = f"{sl}, {{0}}-{{1}}-{{2}}"
    T[d_en] = d_sl
    T[why[0]] = why[1]
    T[f"<b><a>{en}</a></b><br>{why[0]}"] = f"<b><a>{sl}</a></b><br>{why[1]}"
    if "lunar" in en:
        T[f"{en}, greatest at {{0}}-{{1}}-{{2}} {{3}}:{{4}} UTC. Partial phase {{5}} min"] = f"{sl}, največji ob {{0}}-{{1}}-{{2}} {{3}}:{{4}} UTC. Delna faza {{5}} min"
        T[f"{en}, greatest at {{0}}-{{1}}-{{2}} {{3}}:{{4}} UTC. Partial phase {{5}} min, totality {{6}} min"] = f"{sl}, največji ob {{0}}-{{1}}-{{2}} {{3}}:{{4}} UTC. Delna faza {{5}} min, popolna faza {{6}} min"
    else:
        for ns in ("N", "S"):
            for ew in ("E", "W"):
                T[f"{en}, {{0}}-{{1}}-{{2}} {{3}}:{{4}} UTC. Greatest eclipse at {{5}}°{ns}, {{6}}°{ew}"] = \
                    f"{sl}, {{0}}-{{1}}-{{2}} {{3}}:{{4}} UTC. Največji mrk pri {{5}}° {'s. g. š.' if ns == 'N' else 'j. g. š.'}, {{6}}° {'v. g. d.' if ew == 'E' else 'z. g. d.'}"

# ---- star pages: English name -> (Slovenian, constellation in genitive)
STARS = {"Sirius": ("Sirij", "Veliki pes", "Velikega psa"), "Canopus": ("Kanopus", "Gredelj", "Gredlja"), "Rigil Kentaurus": ("Rigil Kentaurus", "Kentaver", "Kentavra"),
  "Arcturus": ("Arktur", "Volar", "Volarja"), "Vega": ("Vega", "Lira", "Lire"), "Capella": ("Kapela", "Voznik", "Voznika"), "Rigel": ("Rigel", "Orion", "Oriona"),
  "Procyon": ("Prokion", "Mali pes", "Malega psa"), "Achernar": ("Ahernar", "Eridan", "Eridana"), "Betelgeuse": ("Betelgeza", "Orion", "Oriona"),
  "Hadar": ("Hadar", "Kentaver", "Kentavra"), "Altair": ("Altair", "Orel", "Orla"), "Acrux": ("Akruks", "Južni križ", "Južnega križa"),
  "Aldebaran": ("Aldebaran", "Bik", "Bika"), "Antares": ("Antares", "Škorpijon", "Škorpijona"), "Spica": ("Spika", "Devica", "Device"),
  "Pollux": ("Poluks", "Dvojčka", "Dvojčkov"), "Fomalhaut": ("Fomalhaut", "Južna riba", "Južne ribe"), "Deneb": ("Deneb", "Labod", "Laboda"),
  "Regulus": ("Regul", "Lev", "Leva"), "Castor": ("Kastor", "Dvojčka", "Dvojčkov"), "Polaris": ("Severnica", "Mali medved", "Malega medveda")}
CON = {"Sirius": "Canis Major", "Canopus": "Carina", "Rigil Kentaurus": "Centaurus", "Arcturus": "Boötes", "Vega": "Lyra", "Capella": "Auriga", "Rigel": "Orion",
  "Procyon": "Canis Minor", "Achernar": "Eridanus", "Betelgeuse": "Orion", "Hadar": "Centaurus", "Altair": "Aquila", "Acrux": "Crux", "Aldebaran": "Taurus",
  "Antares": "Scorpius", "Spica": "Virgo", "Pollux": "Gemini", "Fomalhaut": "Piscis Austrinus", "Deneb": "Cygnus", "Regulus": "Leo", "Castor": "Gemini", "Polaris": "Ursa Minor"}
stars = json.load(open(os.path.join(os.path.dirname(__file__), "..", "..", "content", "stars.json")))["stars"]
KIND = json.load(open(os.path.join(os.path.dirname(__file__), "sl-star-kinds.json")))
ABOUT = json.load(open(os.path.join(os.path.dirname(__file__), "sl-star-about.json")))
import re
def norm(s):
    s = s.strip().rstrip(".")
    i = [-1]
    def r(m):
        i[0] += 1; return "{%d}" % i[0]
    return re.sub(r"\d+(?:[.,]\d+)*", r, s)
for st in stars:
    en = st["name"]; sl, con_sl, gen = STARS[en]; con_en = CON[en]
    T[f"{en}: distance, size and facts{SUF}"] = f"{sl}: razdalja, velikost in zanimivosti{SUF}"
    T[f"{en}: distance, size and facts"] = f"{sl}: razdalja, velikost in zanimivosti"
    about_en = norm(st["about"]); about_sl = ABOUT[about_en]
    kind = st["kind"]
    T[f"{en} is a {kind} in {con_en}, {{0}} light years away. {renum(about_en, 1)}"] = f"{sl}: {KIND[kind]} v ozvezdju {gen}, {{0}} svetlobnih let od nas. {renum(about_sl, 1)}"
    T[about_en] = about_sl
    T[norm(kind)] = KIND[kind]
    spec = norm(st["spec"]); k = spec.count("{")
    neg = "-" if st["mag"] < 0 else ""
    T[f"Spectral type {spec}, apparent magnitude {neg}{{{k}}}, radius about {{{k+1}}} times the Sun's, distance {{{k+2}}} light years ({{{k+3}}} parsecs). In the constellation {con_en}"] = \
      f"Spektralni razred {spec}, navidezni sij {neg}{{{k}}}, polmer okoli {{{k+1}}}-krat večji od Sončevega, razdalja {{{k+2}}} svetlobnih let ({{{k+3}}} parsekov). V ozvezdju {gen}"
    T[f"<a>{en}</a><br><small>{con_en}</small>"] = f"<a>{sl}</a><br><small>{con_sl}</small>"

# ---- planet pages
BODY = {"sun": ("Sun", "Sonce", "Sonce"), "mercury": ("Mercury", "Merkur", "Merkur"), "venus": ("Venus", "Venera", "Venero"), "earth": ("Earth", "Zemlja", "Zemljo"),
  "moon": ("Moon", "Luna", "Luno"), "mars": ("Mars", "Mars", "Mars"), "jupiter": ("Jupiter", "Jupiter", "Jupiter"), "saturn": ("Saturn", "Saturn", "Saturn"),
  "uranus": ("Uranus", "Uran", "Uran"), "neptune": ("Neptune", "Neptun", "Neptun"), "pluto": ("Pluto", "Pluton", "Pluton")}
SHORT = json.load(open(os.path.join(os.path.dirname(__file__), "sl-body-short.json")))
for slug, (en, sl, acc) in BODY.items():
    the = f"the {en}" if slug in ("sun", "moon") else en
    T[f"Where is {the} right now? Live {{0}}D position{SUF}"] = f"Kje je {sl} zdaj? Položaj v živo v {{0}}D{SUF}"
    T[f"Where is {the} right now? Live {{0}}D position"] = f"Kje je {sl} zdaj? Položaj v živo v {{0}}D"
    T[f"{en} in the live Solar System"] = f"{sl} v živem Osončju"
    T[f"See {the} where it is right now"] = f"Poglej, kje je {sl} zdaj"
    T[f"<a>See {the} where it is right now</a>"] = f"<a>Poglej, kje je {sl} zdaj</a>"
    s_en, s_sl = SHORT[slug]
    k = s_en.count("{")
    if slug == "sun":
        T[f"{s_en}. See the Sun and the planets around it in a live {{{k}}}D model of the Solar System, with key facts and explanations"] = f"{s_sl}. Oglej si Sonce in planete okoli njega v živem {{{k}}}D modelu Osončja, s ključnimi podatki in razlagami"
    else:
        T[f"{s_en}. See {the} in a live {{{k}}}D model of the Solar System, with key facts and explanations"] = f"{s_sl}. Oglej si {acc} v živem {{{k}}}D modelu Osončja, s ključnimi podatki in razlagami"
    T[s_en] = s_sl
json.dump(T, open(OUT, "w"), ensure_ascii=False, indent=0, sort_keys=True)
print(len(T), "entries")
