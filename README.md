# Pale Keeper

A single-file toon action RPG built on Three.js.

- `public/index.html`: the playable offline build, and the only file that gets deployed.
- `src/pale-keeper.html`: the readable source. The build in `public/` has Three.js and the fonts inlined; the build script is not part of this repository.

Deploy: `npx wrangler deploy` (settings in `wrangler.jsonc`).
