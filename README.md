# Orbit Now

A live 3D model of the Solar System: the Sun, the planets, Pluto and the Moon where they are right now.
Positions are computed in the browser with [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT).
English only, for everyone: curious visitors, learners and classrooms, and amateur astronomers
(chosen on the first visit). Free, no ads.

## Quick start
```
npm install
npm run build    # builds dist/ (static SEO pages + JS bundle)
npm run dev      # build + local Worker (wrangler dev) on :8787
npm run check    # checks dist/: SEO tags, sitemap, internal links, Cloudflare limits
```
GitHub Actions (`.github/workflows/ci.yml`) builds and checks on every push.

## Deploy
Cloudflare Workers Builds (connect this repository; build command `npm run build`, deploy `npx wrangler deploy`).
The default address is `orbit-now.<account>.workers.dev`; set `SITE_URL` for the build once a domain is chosen.
Version in `package.json`, changes in `content/changelog.json` (newest first); bump both on every release.

## Layout
| Path | Content |
|---|---|
| `scripts/build.mjs` | all HTML pages (title, description, canonical, schema.org), sitemap, robots, llms.txt, esbuild bundle |
| `content/bodies.json` | facts and three levels of text per body (short, learning, fan) |
| `web/app.js` | 3D model (three.js), time control, mode chooser, info panel |
| `worker/index.js` | Cloudflare Worker: static files and `/api/*` (live sources from 0.2) |

## Live sources (planned)
Live sources are never called from visitors' browsers. A cron in the Worker fetches each one once and keeps a
snapshot: CelesTrak at most every 2 hours, Launch Library 2 at most 15 requests an hour, NOAA SWPC every few minutes.
The NASA key is a Worker secret `NASA_API_KEY`, never in the repository.
