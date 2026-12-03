# Simulador UNAL Bogotá — diseño propuesto (para aprobar en una línea)

Fecha: 2026-12-02. Estado: propuesta lista para el sí de Camilo; la construcción
con Kiro CLI Opus 5.5 + Vercel arranca cuando la apruebe o la corrija.
Ya decidido por Camilo: campus UNAL sede Bogotá, en Vercel, solo un jugador,
sin multijugador (sin chat, sin tag, sin contador de jugadores en vivo).
Guía que lo exige: Matthew Yu / Stanford Simulator (`stanford-ref/START.md` y
`stanford-ref/AGENTS.md`): preguntar el diseño antes de escribir código.

## Respuestas propuestas a las 5 preguntas

### 1. Edificios y lugares reconocibles, en orden (8)
Todos verificados en `data/buildings.json` (461 dentro del campus, 136 con nombre;
coordenadas reales OSM en el archivo):

1. **Biblioteca Central – Gabriel García Márquez (102)** — `[-74.083261, 4.635342]`
2. **Auditorio León de Greiff (104)** — `[-74.082265, 4.635742]`
3. **Economía (310)** — `[-74.080869, 4.63734]` — facultad de Camilo, Sala de Informática 1
4. **Museo de Arte de la Universidad Nacional** — `[-74.0809, 4.634667]`
5. **Ingeniería (401)** — `[-74.082891, 4.637212]`
6. **Observatorio Astronómico (413)** — `[-74.083355, 4.639718]`
7. **Concha Acústica (761)** — `[-74.087066, 4.638882]`
8. **Centro Polideportivo (103)** — `[-74.082837, 4.634586]`

Segunda capa (también en los datos, sin modelado a detalle en v1):
plazas — Plaza Santander, Plaza de la Esfera, Plaza Lenin, Plaza de
Ingeniería, Plaza CyT (en `data/roads.json`, tipo `pedestrian`); zonas verdes
con nombre — La Playita, Jardín de Freud, El Jaguar, Humboldt, Parque Rafael
Núñez (en `data/green.json`); Comedor Central `[-74.082737, 4.634514]`.

No incluidos como verificados: Uriel Gutiérrez (861) y Capilla (251) aparecen
en el OSM crudo (`osm-named-buildings.json`) pero no en el extracto
dentro-del-campus, así que hay que verificarlos antes de modelarlos.
La Plaza Che tampoco aparece en el extracto OSM — si Camilo la quiere, se
añade a mano.

### 2. Cómo se ve y se siente
Mismo estilo del Stanford: Genshin / Breath of the Wild, color plano,
siluetas nítidas, sin fototexturas (`stanford-ref/AGENTS.md`, "Art direction").
Paleta UNAL en vez de la de Stanford (arenisca + teja roja): ladrillo rojo y
teja de los edificios UNAL, verde del campus, gris bogotano, y los Cerros
Orientales como fondo/horizonte. Portada con PLAY, personalizar personaje y
vista aérea nocturna del campus, como en Stanford. Reloj y clima arriba.

### 3. Qué puede hacer el jugador (copia lo verificado en Stanford)
Tercera persona con avatar; WASD caminar, Shift correr, Space saltar,
E montar bicicleta, F volar, V primera persona, M mapa con teletransporte,
minimapa circular con el nombre de la zona. Sin buscador de lugares ni
etiquetas sobre edificios (el nombre solo sale en minimapa y mapa, como en
Stanford). Reto cronometrado adaptado: visitar las 5 plazas en vez de las
fuentes de Stanford. Nada de multijugador.

### 4. Algo que solo tenga la UNAL
El **Anillo Vial** como circuito principal para caminar / montar bici, la
estación de TransMilenio **Universidad Nacional** (Av. Carrera 30) como borde
y punto de entrada, y las plazas + La Playita / Jardín de Freud como lugares
de encuentro. Si Camilo quiere una tradición o chiste interno concreto
(p. ej. algo del León de Greiff o del Comedor), se añade en una línea.

### 5. ¿También en teléfonos? Sí
La plantilla de Stanford ya trae `src/touch.js` y el bloque móvil de
`hud.css`; se reutiliza, no se inventa control táctil nuevo.

## Para construir (cuando Camilo diga sí)
- Base: clonar la plantilla de Matthew Yu según `stanford-ref/START.md`
  (`npm install`, `python3 tools/serve.py`, `npm run check` antes de subir).
- Datos ya listos: `data/buildings.json` (552), `data/roads.json` (854),
  `data/green.json` (106). Geometría real; alturas estimadas en
  `prep_data.py` (12 m por defecto en universidad, sin LiDAR como Stanford).
- Regla del repo: no crear Space; esto es código en repo + Vercel, como pidió.
- Lo que falta por decidir solo si él lo cambia: el orden de arriba, el
  chiste/tradición del punto 4, y si Uriel Gutiérrez / Capilla / Plaza Che
  entran en v1.
