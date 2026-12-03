# كون — Kawn website (draft 1)

The first four sections of the home page, built as one continuous camera journey through a bright spaceship:

| # | Section (copy.docx) | Where you are in the ship |
|---|---|---|
| 01 | الرئيسية (Hero) | **Bridge**: panoramic window, the brand's point of light out in space |
| 02 | معنى كون (About) | **Corridor**: you turn past the كون insignia and walk the ribbed corridor |
| 03 | الكواكب الثمانية (Services) | **Holo-chamber**: doors open, the solar-system hologram powers up, then the camera flies to each planet (Neptune → Mercury, toward the sun). Each planet turns from hologram into the real planet as you arrive |
| 04 | ليش كون؟ (Why Kawn) | Camera rises above the whole system: all planets in colour, linked to the sun ("one gravity") |

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

## Where things live

```
src/content.js        all service + "why" copy (edit text here)
index.html            hero / about / services intro / why copy
src/timeline.js       scroll timing (1 unit ≈ one screen of scrolling)
src/shots.js          camera keyframes, i.e. the path through the ship
src/scene/bridge.js   deck 01 geometry
src/scene/corridor.js deck 02 geometry + sliding doors
src/scene/chamber.js  deck 03 room + projector
src/scene/hologram.js solar system, planet hologram shader, orbits
src/hud.js            text panels, side rail, planet navigator
src/styles.css        brand styles (navy #0D1133, coral #DF4C4B)
```

## Baked lighting (Blender)

The ship's lighting is baked in Blender (Cycles) into one lightmap per room: soft area lights,
bounce light and contact shadows, with OpenImageDenoise cleanup. The site loads `public/assets/bake/`
automatically; add `?raw` to the URL to compare with the old real-time lighting.

Re-bake after changing the ship geometry or the lights:

1. `npm run dev`, then open **http://localhost:5173/?bake-export**. This writes `bake/in/ship-export.glb`.
2. `npm run bake`. This runs Blender in the background, bakes all rooms and writes `public/assets/bake/`.
   - Takes about 20 min at full quality on a GTX 1650 + i7-4770. Quick preview: `npm run bake -- --size 1024 --samples 16`
   - Light positions/strengths live in `bake/bake.py`; per-room brightness in `src/bake/apply.js` (`EXPOSURE`)
   - Blender path: set `BLENDER=...` if it isn't in the default install location

Moving parts stay real-time: the hologram (with its blue light on the floor), the sliding doors (baked closed, then animated),
and the reflection probes, which are captured from the baked rooms at load.

Assets: the logo and the 8 planet renders come from the Figma file's **Backup Draft** page
(originals in `design-source/figma-backup-draft/`). `npm run assets` regenerates the web versions in `public/assets/`.

Review tip: in the browser console, `kawn.go(6)` jumps straight to any point of the journey (0 → `kawn.U_TOTAL`).
