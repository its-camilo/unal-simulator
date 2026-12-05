# Simulador UNAL Bogotá

Recorre la Ciudad Universitaria de la Universidad Nacional de Colombia, sede Bogotá, en el navegador: tercera
persona, bici, vuelo, mapa con teletransporte, minimapa con el nombre de la zona y un reto cronometrado por
las 5 plazas. La hora y la luz siguen la hora real de Bogotá (UTC−5). Se juega con teclado y mouse o en el
celular (joystick virtual y botones). Un solo jugador, solo exteriores.

**Proyecto no oficial**, hecho por estudiantes. No tiene sello, escudo ni aval de la Universidad Nacional de
Colombia y no usa sus elementos de identidad visual registrados.

## Correrlo en local

Requisitos: Python 3 (servidor de desarrollo) y Node 18+ (build y check).

```sh
python3 tools/serve.py          # http://127.0.0.1:8000/  (sin caché, sirve la raíz del repo)
```

Parámetros de URL: `?quality=low|medium|high|auto` fuerza la calidad sin guardarla.
En la consola del navegador queda `window.unal` (sin paneles en pantalla): `unal.bench(120)`,
`unal.time.set(18)`, `unal.go(lat, lon)`, `unal.layers.trees.visible = false`, `unal.qualityCtl.describe()`.

## Build y check

```sh
npm install                     # esbuild + puppeteer-core (solo desarrollo)
node tools/build.mjs            # → dist/ (bundle minificado con hash, datos, GLB, vercel.json)
node tools/check.mjs            # check headless sobre el repo: errores de consola, getError, screenshot, bench
node tools/check.mjs --dist     # lo mismo sobre dist/ (correr antes de cada despliegue)
```

`check.mjs` usa el Chromium en caché de Playwright (`~/.cache/ms-playwright/`, o `CHROME=/ruta`) con WebGL por
SwiftShader. Opciones: `--shot nombre --pos x,z --look yaw,pitch --hour H --width W --height H --dpr N
--frames N --quality Q --title`. Sale con código ≠ 0 si hay errores. Con SwiftShader los ms/frame son de CPU;
draw calls y triángulos sí son los reales.

`build.mjs` falla si `labs/`, `tools/`, `runs/` u otras herramientas de desarrollo llegan a `dist/`.

## Controles

| Acción | Teclado / mouse | Celular |
|---|---|---|
| Moverse | WASD o flechas | joystick (mitad izquierda) |
| Correr | Shift | pasar el borde del joystick o CORRER |
| Saltar | Espacio | SALTAR |
| Mirar | mouse (clic captura el puntero) | arrastrar en la mitad derecha |
| Zoom de cámara | rueda | pellizcar |
| Bici | E | BICI |
| Volar / aterrizar | F (Espacio sube, Shift o Ctrl bajan) | VOLAR (SALTAR sube, CORRER baja) |
| Cámara 1ª / 3ª persona | V | CÁMARA |
| Mapa (teletransporte) | M | MAPA |
| Reto 5 plazas | H | botón 5 |
| Saludar | Q | — |
| Ajustes / pausa | Esc | botón de engranaje |

Las teclas se reasignan en Ajustes (con "Restablecer teclas"). Ajustes también tiene calidad
(Bajo/Medio/Alto/Auto), volumen (el juego aún no tiene sonido), sensibilidad de cámara, invertir Y y tamaño
del joystick. El personaje (nombre, piel, complexión, estatura, pelo y ropa, con el verde institucional UNAL)
se edita en PERSONALIZAR PERSONAJE. Todo se guarda en `localStorage` del navegador.

## Desplegar en Vercel

El sitio es estático: se despliega la carpeta `dist/`, que ya trae su `vercel.json` con los headers de caché
(assets con hash: 1 año `immutable`; datos y vendor: revalidar; `index.html`: `no-cache`).

```sh
node tools/build.mjs && node tools/check.mjs --dist
npx vercel deploy dist            # vista previa
npx vercel deploy dist --prod     # producción
```

Desde el panel de Vercel: framework "Other", build command `node tools/build.mjs`, output directory `dist`
(en ese caso copia `dist/vercel.json` a la raíz del repo, porque Vercel lee la configuración de la raíz del
proyecto). Para volver atrás: "Promote" en un despliegue anterior, o revertir el commit y desplegar de nuevo.

## Créditos

- **Mapa**: datos © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), bajo la
  [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/). Huellas, vías, zonas verdes y
  nombres vienen de OSM; el crédito está visible en el juego.
- **Lista de edificios**: mapa "SOMOS CAMPUS" de la sede Bogotá (solo para nombres, códigos y ubicación
  aproximada de edificios sin huella en OSM).
- **Relieve**: sintético (no se usa DEM). No se usan datos de Copernicus ni LiDAR; si se añade un DEM
  Copernicus GLO-30, hay que acreditar "© DLR e.V. 2010-2014 y © Airbus Defence and Space GmbH 2014-2018,
  provisto bajo COPERNICUS por la Unión Europea y la ESA".
- **Modelos 3D**: los 8 landmarks se modelaron en Blender (scripts bpy propios) a partir de fotos de
  referencia; no se importó ningún modelo, foto ni textura de terceros.
- **Colores institucionales** del personaje: paleta oficial publicada en identidad.unal.edu.co (verde
  Pantone 376 C, RGB 148 180 59). Solo el color; no se usan escudo, logo ni tipografía Ancízar.
- **Animación**: procedural (código propio); no hay clips de animación de terceros.
- **Fuente**: la del sistema (`system-ui`); no se distribuye ninguna fuente.
- **Motor**: [three.js](https://threejs.org/) r160 (MIT, `vendor/three-LICENSE`), con `GLTFLoader` y
  `BufferGeometryUtils` de sus ejemplos (MIT).
- Técnicas inspiradas en la guía pública de Stanford Simulator; el código, los shaders, la UI y los datos de
  este proyecto son propios.
