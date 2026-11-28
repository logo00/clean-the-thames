# Clean the Thames — plan

A browser game: walk the Thames foreshore between **Putney Bridge and Tower Bridge**, pick up trash, fill your bag, and occasionally turn up historic finds (clay pipes, pottery, Elizabethan and Roman objects).

## Decisions

| Topic | Decision |
|---|---|
| Tech | Three.js (WebGL polygons), plain JavaScript, Vite for dev/build. Static site. |
| Look | Low-poly, flat-shaded. **Every solid surface has a simple texture plus a gentle colour gradient.** Textures are generated in code (no image assets). |
| Water | Custom shader: slightly pixelated (quantised grid + limited palette), slow drift, waves lapping up the bank. |
| Bank | Vertical river wall, sloped foreshore with small undulations; mud / gravel / sand / chalk patches. |
| Extent | Putney Bridge → Tower Bridge, both banks. |
| Scale | **1:1** (~16–17 km of river). Jump points at river stairs to travel between stretches. |
| River shape | OpenStreetMap bank outlines + bridge positions, fetched once by a script, projected to metres, committed as JSON. Credit "© OpenStreetMap contributors". To refresh: `node scripts/fetch-osm.mjs` then `node scripts/build-river.mjs` → `src/data/river.json`. |
| Travel | Map (M) shows the real river, all 20 bridges and 13 river stairs; pick a stair to travel there. Progress and position are saved. |
| Bridges | All 20 modelled to resemble their real counterparts (span count, arch/suspension/truss form, colours). Shared generators + per-bridge config in `src/bridges.js` (`CONFIGS`), pier positions from OSM, custom Tower Bridge. |
| Movement | WASD / arrow keys on desktop; virtual control stick on mobile. Third-person follow camera. |
| Targeting | Desktop: mouse aims a reticle, click picks up within reach. Mobile: auto-lock nearest item + "Pick up" button. |
| Loot | Trash fills the bag; empty at bins by river stairs. Chance of a special find rises with total trash collected. Tiers: uncommon (pipe stems, Victorian sherds) → rare (pipe bowls, Delftware) → very rare Elizabethan → extremely rare Roman. Roman finds weighted towards London Bridge, Elizabethan towards Bankside. |
| Finds cabinet | Collection screen with descriptions; progress saved in the browser. |
| Tide | Compressed 24-minute cycle (`src/tide.js`), every session starts on a falling tide. Low water exposes the muddy lower foreshore (better finds); the rising tide washes away trash and pushes you up the beach. |
| Sound | Synthesised with Web Audio (`src/audio.js`): lapping water, city hum, gulls, footsteps, pickups, finds, bin. Mute in settings. |
| Quality | Auto / High / Low (`src/settings.js`); Auto picks Low on touch devices and ≤4-core machines. |
| Hosting | Static site on GitHub Pages, deployed by `.github/workflows/deploy.yml` on every push to `main`. No database: progress is saved in the player's browser. |

## Milestones

1. **Foundation** — Vite + Three.js, one straight test stretch of textured, sloped, bumpy foreshore, pixelated lapping water, walking character, follow camera, keyboard + touch stick.
2. **Core loop** — trash spawning, targeting, bag, HUD, finds rarity system, finds cabinet, save.
3. **Real river** — OSM fetch script, foreshore along the real curves, both banks, chunk streaming, jump points.
4. **Bridges** — generators + per-bridge configs for all bridges Putney → Tower.
5. **Polish** — falling tide, sound, landmarks, mobile performance.
6. **Buildings** — done: OSM buildings + building parts (real heights where mapped, pyramid/dome roofs), parks and street trees within ~350 m of the walls, streamed as tiles from `public/data/city/` (refresh: `node scripts/fetch-buildings.mjs` then `node scripts/build-city.mjs`). Hand-built London Eye in `src/landmarks.js`. Possible later: Environment Agency LiDAR for heights of unmapped buildings and real foreshore terrain; tapering shapes for towers like the Shard.
