# Simulador UNAL Bogotá — DESIGN.md (aprobado por Camilo)

Fecha de aprobación: 2026-12-02. Camilo aprobó la propuesta
(`DISENO-PROPUESTO.md`) con tres modificaciones que dio por chat el
2026-12-02 09:14, en sus palabras: "Use también soporte para celular
(joystick virtual y botones) que la hora del juego sea la hora real en el
campus busque mapas del campus en pdf para poner todos los edificios que
tiene la sede, el Uriel no".

Ya decidido por Camilo desde el inicio: campus UNAL sede Bogotá, en Vercel,
solo un jugador, sin multijugador (sin chat, sin tag, sin contador de
jugadores en vivo). Construcción con Kiro CLI Opus 5.5.

## 1. Edificios y lugares reconocibles, en orden (8 landmarks)

Verificados en `data/buildings.json` (coordenadas reales OSM):

1. Biblioteca Central – Gabriel García Márquez (102)
2. Auditorio León de Greiff (104)
3. Economía (310) — facultad de Camilo, Sala de Informática 1
4. Museo de Arte de la Universidad Nacional (317)
5. Ingeniería (401) — Julio Garavito
6. Observatorio Astronómico (413)
7. Concha Acústica (761)
8. Centro Polideportivo (103)

Segunda capa (plazas y zonas verdes con nombre): Plaza Santander (Plaza
Central / Che), Plaza de la Esfera, Plaza Lenin, Plaza de Ingeniería,
Plaza CyT, La Playita, Jardín de Freud, El Jaguar, Humboldt, Parque
Rafael Núñez, Comedor Central.

**TODOS los edificios de la sede:** la lista completa y oficial está en
`edificios-oficiales.md` (mapa "SOMOS CAMPUS", ~80 edificios numerados),
MÁS los edificios modernos de `edificios-modernos.md` (revisión de
fuentes modernas, Camilo 2026-12-02 13:23): 303 NEA (Bloques A, B, C),
564 Gloria Galeano Garcés, 614 Central Telefónica, 632 Galpón de
Biología, sub-edificios 561D/F/G/H/I y 500A/C/D/E/F/G/H/J/K/M, con su
nombre y código. Verificar los 4 pendientes sin código (Instituto de
Extensión e Investigación, Museo de Suelos, Centro de Salud Oral,
Conservatorio de Música Contemporánea) y el uso actual del 500B.
Cada huella de `data/buildings.json` lleva su nombre y código oficial.
**Exclusión: el Edificio Uriel Gutiérrez (861) NO se incluye** — ni
modelado a detalle ni con nombre.

## 2. Cómo se ve y se siente

Estilo Genshin / Breath of the Wild, como el Stanford: color plano,
siluetas nítidas, sin fototexturas. Paleta UNAL en vez de la de Stanford
(arenisca + teja roja): ladrillo rojo y teja de los edificios UNAL, verde
del campus, gris bogotano, y los Cerros Orientales como fondo/horizonte.
Portada con PLAY, personalizar personaje y vista aérea del campus.
Reloj y clima arriba, como en Stanford.

**Modelos 3D bonitos como los de Stanford (Camilo, 2026-12-02 09:17):**
los 8 landmarks se modelan a mano desde fotos reales, con el estilo
Genshin / BotW del Stanford — masas, arcadas, techos, materiales,
colores y aberturas como los edificios reales, no cajas extruidas.
Los edificios comunes usan la fachada procedural compartida con tabla
de estilos por arquetipo (muro, techo, molduras, vidrio), también con
el mismo estilo pintado y limpio. Nada de cajas planas sin detalle.

**Todos desde fotos reales (Camilo, 2026-12-02 09:17):** cada edificio
con nombre oficial tiene una foto real de referencia antes de modelarse
(Wikimedia Commons, sitio de la UNAL, Mapillary, Google Earth visto en
navegador — solo referencia, nunca importar fotos ni modelos de
terceros). Los 8 landmarks se modelan a mano desde su foto; los demás
edificios oficiales sacan su aspecto de su foto real (color de muro y
techo, forma del techo, pisos, ventanas, planta baja). Nunca inventar
colores ni formas: si de un edificio no se encuentra foto, se reporta
cuál falta en vez de inventarlo.

**Color por defecto blanco (Camilo, 2026-12-02 10:00):** si de un
edificio no hay imagen, su color por defecto es blanco — pero siempre
se usan imágenes reales siempre que se pueda. La foto real es la
primera opción; el blanco solo es el último recurso cuando no hay foto.

**Piso color ladrillo, edificios blancos, pasto sigue pasto (Camilo,
2026-12-02 11:38):** el color por defecto del PISO (suelo
pavimentado, plazas, andenes) sí es ladrillo. Los EDIFICIOS siguen
con blanco por defecto. Lo que ahorita es pasto se deja como pasto
(las zonas verdes no cambian).

**Todo con Kiro CLI todo lo que se pueda (Camilo, 2026-12-02 11:17):**
todo el trabajo pasa por Kiro CLI siempre que se pueda — incluida la
instalación de Blender, el modelado en Blender (scripts bpy) y el
resto de la construcción. Kiro no tiene navegador ni Gmail: lo que
necesite web o cuentas lo hace Muse aparte.

**Refuerzo (Camilo, 2026-12-02 11:19): TODO en Kiro CLI** — instalación
de Blender, modelado en Blender, fotos, integración y verificación:
todo pasa por Kiro CLI siempre que se pueda. Nada fuera de Kiro salvo
lo que Kiro no puede hacer (navegador, cuentas), que hace Muse aparte.
Las fotos por Kiro se buscan desde la terminal (curl, API de Wikimedia
Commons); lo que exija navegador visual (Google Earth, Mapillary) lo
hace Muse aparte.

**Blender para todos los edificios que se pueda (Camilo, 2026-12-02
10:40):** modelar en Blender headless (scripts bpy → exportar GLB →
cargar en Three.js) todos los edificios que se pueda, aunque sean más
de 8 y aunque se demore. Prioridad: primero los 8 landmarks, luego el
resto de edificios oficiales por prominencia/visibilidad. Los que no
alcancen a hacerse en Blender quedan con Three.js procedural como va
(fachada detallada desde foto, blanco por defecto sin foto). Blender no
está instalado en la VM: hay que instalarlo (tarball oficial) como
parte del trabajo.

**Modelos 3D más detallados (Camilo, 2026-12-02 10:24):** más detalle
geométrico en los modelos — no solo caja con ventanas: molduras,
zócalos, cornisas, retranqueos, volúmenes, cubiertas con su forma real
(a dos aguas, hip, cúpulas), entradas y escalinatas donde la foto las
muestre.

**Siempre buscar fotos reales en internet (Camilo, 2026-12-02 10:24):**
antes de modelar cada edificio, buscar en internet fotos reales para
saber cómo es el edificio en sí (Wikimedia Commons, sitio UNAL,
Mapillary, Google Earth, noticias). La foto manda en color, techo,
pisos, ventanas y detalles.

**Tamaño y ubicación desde los mapas (Camilo, 2026-12-02 09:18):** el
tamaño y la ubicación de cada edificio se estiman a partir de los mapas
— la huella real de OpenStreetMap cuando existe, y el mapa PDF "SOMOS
CAMPUS" para ubicar y dimensionar los edificios que no tienen huella en
OSM (posición relativa a las vías, plazas y edificios vecinos, y tamaño
aproximado según el mapa). La foto manda en el aspecto; el mapa manda en
dónde va y qué tan grande es.

**Sin interiores por ahora (Camilo, 2026-12-02 09:19):** solo
exteriores — no se modela el interior de ningún edificio ni se entra
a ellos; el jugador recorre el campus por fuera. Todos los edificios,
eso sí, hechos a partir de fotos reales (ver regla anterior).

## 3. Qué puede hacer el jugador

Tercera persona con avatar; WASD caminar, Shift correr, Space saltar,
E montar bicicleta, F volar, V primera persona, M mapa con
teletransporte, minimapa circular con el nombre de la zona. Sin buscador
de lugares ni etiquetas sobre edificios (el nombre solo sale en minimapa
y mapa, como en Stanford). Reto cronometrado adaptado: visitar las 5
plazas en vez de las fuentes de Stanford. Nada de multijugador.

**Hora real del campus:** el reloj del juego es la hora real de Bogotá
(America/Bogota, UTC-5), como el Stanford sigue la hora real de Stanford.
El día/noche y la luz siguen esa hora en vivo.

**Celular (joystick virtual y botones):** soporte táctil completo —
joystick virtual para moverse y botones en pantalla para correr, saltar,
bici, volar, cámara y mapa. La plantilla de Stanford ya trae `touch.js`
y el bloque móvil de `hud.css`; se adapta, no se inventa desde cero.

## 4. Algo que solo tenga la UNAL

El **Anillo Vial** como circuito principal para caminar / montar bici, la
estación de TransMilenio **Universidad Nacional** (Av. Carrera 30) como
borde y punto de entrada, y las plazas + La Playita / Jardín de Freud
como lugares de encuentro. Sin tradición o chiste interno concreto por
ahora; si Camilo pide uno, se añade en una línea.

## 5. Teléfonos: sí

Ver punto 3: joystick virtual + botones. El juego debe ser jugable
completo en teléfono, no solo una vista.

## 6. Dónde vive

Vercel, como pidió Camilo. Dominio/proyecto por definir al desplegar.
Una vez en vivo, se le puede proponer enviarlo al mapa mundial de
campus (https://stanfordsimulator.com/world) — solo con su sí y con su
nombre/handle, nunca sin preguntar.

## 7. Reglas de construcción

- Guía: `stanford-ref/skill/campus-simulator/SKILL.md` y sus referencias
  (`references/landmarks.md`, `look.md`, `data-pipeline.md`,
  `performance.md`, `checklist.md`). Seguir el plan por fases.
- **No copiar** el código, shaders, assets, datos, nombre, logo ni UI de
  Stanford: construir desde cero con las técnicas. Nombre propio del
  proyecto (no "Stanford Simulator").
- Datos ya listos: `data/buildings.json` (552), `data/roads.json` (854),
  `data/green.json` (106). Geometría real; alturas estimadas en
  `prep_data.py`.
- Crédito "(c) OpenStreetMap contributors" visible, como en Stanford.
- Rendimiento: ~10 ms/frame en la vista inicial, presets Bajo/Medio/Alto
  + Auto.
- No crear Space (regla de Camilo): esto es código en repo + Vercel.
- Commits directos a main; PRs solo cuando toque.
