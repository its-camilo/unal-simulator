[Español](README.es.md)

# UNAL Bogotá Simulator

Explore the Ciudad Universitaria of the Universidad Nacional de Colombia, Bogotá campus, in the browser: third person, bike, flight, a map with teleporting, a minimap showing the zone name, and a timed challenge across the 5 plazas. Time of day and lighting follow the real time in Bogotá (UTC−5). It is played with keyboard and mouse, or on a phone (virtual joystick and buttons). Single player, exteriors only.

**Unofficial project**, made by students. It carries no seal or crest, has no endorsement from the Universidad Nacional de Colombia, and does not use its registered visual identity elements.

## Run locally

Requirements: Python 3 (development server) and Node 18+ (build and check).

```sh
python3 tools/serve.py          # http://127.0.0.1:8000/  (no cache, serves the repo root)
```

URL parameters: `?quality=low|medium|high|auto` forces the quality level without saving it.
The browser console exposes `window.unal` (no on-screen panels): `unal.bench(120)`,
`unal.time.set(18)`, `unal.go(lat, lon)`, `unal.layers.trees.visible = false`, `unal.qualityCtl.describe()`.

## Build and check

```sh
npm install                     # esbuild + puppeteer-core (development only)
node tools/build.mjs            # → dist/ (minified hashed bundle, data, GLB, vercel.json)
node tools/check.mjs            # headless check on the repo: console errors, getError, screenshot, bench
node tools/check.mjs --dist     # same on dist/ (run before every deploy)
```

`check.mjs` uses the Chromium cached by Playwright (`~/.cache/ms-playwright/`, or `CHROME=/path`) with WebGL via SwiftShader. Options: `--shot name --pos x,z --look yaw,pitch --hour H --width W --height H --dpr N --frames N --quality Q --title`. It exits with a non-zero code on errors. With SwiftShader the ms/frame figures are CPU-bound; draw calls and triangle counts are the real ones.

`build.mjs` fails if `labs/`, `tools/`, `runs/` or other development tooling ends up in `dist/`.

## Controls

| Action | Keyboard / mouse | Phone |
|---|---|---|
| Move | WASD or arrow keys | joystick (left half) |
| Run | Shift | push past the joystick edge or CORRER |
| Jump | Space | SALTAR |
| Look | mouse (click captures the pointer) | drag on the right half |
| Camera zoom | wheel | pinch |
| Bike | E | BICI |
| Fly / land | F (Space goes up, Shift or Ctrl go down) | VOLAR (SALTAR goes up, CORRER goes down) |
| 1st / 3rd person camera | V | CÁMARA |
| Map (teleport) | M | MAPA |
| 5-plazas challenge | H | button 5 |
| Wave | Q | — |
| Settings / pause | Esc | gear button |

Keys can be remapped in Settings (with "Restablecer teclas" to reset). Settings also has quality (Bajo/Medio/Alto/Auto), volume (the game has no sound yet), camera sensitivity, invert Y and joystick size. The character (name, skin, build, height, hair and clothes, with the UNAL institutional green) is edited in PERSONALIZAR PERSONAJE. Everything is saved in the browser's `localStorage`. (The in-game UI labels are in Spanish.)

## Deploy on Vercel

The site is static: the `dist/` folder is deployed, and it already includes its `vercel.json` with cache headers (hashed assets: 1 year `immutable`; data and vendor: revalidate; `index.html`: `no-cache`).

```sh
node tools/build.mjs && node tools/check.mjs --dist
npx vercel deploy dist            # preview
npx vercel deploy dist --prod     # production
```

From the Vercel dashboard: framework "Other", build command `node tools/build.mjs`, output directory `dist` (in that case copy `dist/vercel.json` to the repo root, because Vercel reads configuration from the project root). To roll back: "Promote" a previous deployment, or revert the commit and deploy again.

## Credits

- **Map**: data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/). Footprints, roads, green areas and names come from OSM; the credit is visible in the game.
- **Building list**: the "SOMOS CAMPUS" map of the Bogotá campus (only for names, codes and approximate location of buildings without an OSM footprint).
- **Terrain**: synthetic (no DEM is used). No Copernicus or LiDAR data is used; if a Copernicus GLO-30 DEM is added, the credit "© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA" is required.
- **3D models**: the 8 landmarks were modeled in Blender (own bpy scripts) from reference photos; no third-party model, photo or texture was imported.
- **Institutional colors** of the character: official palette published at identidad.unal.edu.co (green Pantone 376 C, RGB 148 180 59). Color only; no crest, logo or Ancízar typeface is used.
- **Animation**: procedural (own code); there are no third-party animation clips.
- **Font**: the system font (`system-ui`); no font is distributed.
- **Engine**: [three.js](https://threejs.org/) r160 (MIT, `vendor/three-LICENSE`), with `GLTFLoader` and `BufferGeometryUtils` from its examples (MIT).
- Techniques inspired by the public Stanford Simulator guide; the code, shaders, UI and data of this project are original.
