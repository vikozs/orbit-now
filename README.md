# Orbit Now

A live 3D model of the Solar System at [orbitnow.space](https://orbitnow.space): the Sun, the planets, Pluto and
the Moon where they are right now, with satellites, space weather, spacecraft, launches and the sky above you tonight.

Positions are computed in the browser with [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT), good to
about one arcminute, for this moment or any other date. Distances and sizes are compressed so that everything fits in
one view; the site also has a to-scale page.

For everyone: curious visitors, learners and classrooms, and amateur astronomers (chosen on the first visit).
In English, Slovenian, German, French, Spanish and Italian. Free, no ads.

## Quick start
```
npm install
npm run build    # builds dist/ (static pages in all languages + JS bundle)
npm run dev      # build + local Worker (wrangler dev) on :8787
npm run check    # checks dist/: SEO tags, sitemap, internal links, Cloudflare limits
```
GitHub Actions (`.github/workflows/ci.yml`) builds and checks on every push.

## Deploy
Cloudflare Workers Builds (connect this repository; build command `npm run build`, deploy `npx wrangler deploy`).
Domain: https://orbitnow.space (custom domain in `wrangler.jsonc`); www and workers.dev redirect there.
Version in `package.json`, changes in `content/changelog.json` (newest first); bump both on every release.

## Layout
| Path | Content |
|---|---|
| `scripts/build.mjs` | all HTML pages (title, description, canonical, schema.org), sitemap, robots, llms.txt, esbuild bundle |
| `scripts/i18n.mjs`, `scripts/i18n/` | translates the built pages; templates for pages made from patterns |
| `scripts/check.mjs` | checks of the built site, also run in CI |
| `content/*.json` | facts and texts: worlds (three levels each: short, learning, fan), moons, stars, spacecraft, tours, quiz, changelog |
| `content/i18n/<lang>/` | translations, keyed by the English text |
| `web/app.js` | 3D model (three.js), time control, mode chooser, info panel |
| `web/*.js` | the other layers: satellites, sky map, space weather, launches and news, spacecraft and comets, tours, reading aloud |
| `worker/index.js` | Cloudflare Worker: static files, `/api/*` and the scheduled snapshots |

## Live sources
Visitors' browsers never call the live sources. A cron in the Worker runs every 15 minutes, fetches each source that is
due once, and keeps a snapshot in Workers KV. `/api/health` shows the age of every snapshot.

| Data | Source | Refreshed at most every |
|---|---|---|
| Satellites | CelesTrak | 2 hours |
| Kp index, aurora oval | NOAA SWPC | 30 minutes |
| Solar flares | NOAA SWPC (GOES X-ray) | 1 hour |
| Space weather notices | NASA DONKI | 3 hours |
| Launches | Launch Library 2, RocketLaunch.Live as backup | 20 minutes |
| People in space | Launch Library 2, Open Notify as backup | 6 hours |
| Spaceflight headlines | Spaceflight News API | 1 hour |
| Close approaches, fireballs | NASA JPL | 6 hours |
| Spacecraft positions, comet orbits | NASA JPL | 1 day |
| Exoplanet count | NASA Exoplanet Archive | 1 day |

Two sources skip the cron and go through the Worker's edge cache instead: the latest image of the Sun (NASA SDO,
30 minutes) and the cloud forecast for the visitor's area (Open-Meteo, 1 hour).

The NASA key is a Worker secret `NASA_API_KEY`, never in the repository. Credits and licences of all sources are on
[orbitnow.space/sources](https://orbitnow.space/sources/).

Orbit Now is not affiliated with NASA, ESA or any data provider.

## Licence
[MIT](LICENSE) for the code and texts in this repository. Libraries, data and images from other sources keep their own
licences, listed on [orbitnow.space/sources](https://orbitnow.space/sources/).
