# Pale Keeper

A single-file toon action RPG built on Three.js.

- `public/index.html`: the playable offline build, deployed with the home-screen icons and `manifest.webmanifest`. It is generated; don't edit it.
- `src/shell.html`, `src/styles.css`, `src/game.js`: the source.
- `src/vendor/`: Three.js 0.180.0 (bundled) and the Fredoka font, with their licences.

Build: `python3 src/build.py` (Python 3 only) writes `public/index.html`.

Test: `cd tests && npm install && npx playwright install chromium`, then `npm test`. The tests build from `src/` into a temporary file, play it in a headless browser with drawing switched off, and check onboarding, settings, the day clock, every quest, the Fernhollow supper, Rook's stances, the Bud Warden, the four pale lanterns, painted surfaces, the sky and lake, townsfolk routes, saves and screen layout. `public/` is not touched.

Deploy: `npx wrangler deploy` (settings in `wrangler.jsonc`).
