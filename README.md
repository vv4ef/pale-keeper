# Pale Keeper

A single-file toon action RPG built on Three.js.

- `public/index.html`: the playable offline build. It is deployed with the home-screen icons and `manifest.webmanifest` beside it; after copying in a new build, run `python3 src/add_icons.py`.
- `src/pale-keeper.html`: the readable source. The build in `public/` has Three.js and the fonts inlined; the build script is not part of this repository.

Deploy: `npx wrangler deploy` (settings in `wrangler.jsonc`).
