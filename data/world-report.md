# world.json — informe de verificación

Generado por `tools/build_world.py` (determinista). Datos (c) OpenStreetMap contributors, ODbL.

## Conteos

- buildings: 963
- buildings_with_code: 110
- buildings_estimated: 1
- buildings_named: 208
- official_codes_in_list: 82
- official_codes_with_footprint: 79
- modern_codes: 28
- modern_codes_with_footprint: 28
- roads: 854
- green: 108
- plazas: 11
- gates: 8
- huellas de data/buildings.json: 552 (sin unir a su elemento OSM crudo: 0)
- huellas descartadas por estar a más de 200 m del polígono del campus (sin código): 201
- tamaño de data/world.json: 334 KB

## Origen y proyección

- Origen: centroide (de área) del polígono peatonal OSM "Plaza Santander" en data/roads.json: lat 4.6354528, lon -74.0827461.
- Dentro del polígono del campus: True. Distancia al centroide del polígono del campus: 518.1 m. Distancia al centroide de los 8 landmarks: 137.9 m. El polígono de prep_data.py incluye manzanas al este de la Av. Carrera 30 y al norte de la Calle 53, por eso su centroide queda al noreste; el origen queda a 137.9 m del centro de los landmarks, así que se usa la Plaza Santander.
- Proyección equirectangular (la misma va en `src/`):

```js
const LAT0 = 4.6354528, LON0 = -74.0827461;
const KX = 111320 * Math.cos(LAT0 * Math.PI / 180);  // m por grado de longitud
const KZ = 110574;                                    // m por grado de latitud
function proj(lat, lon) { return [(lon - LON0) * KX, -(lat - LAT0) * KZ]; } // +x este, +z sur
function unproj(x, z) { return [LAT0 - z / KZ, LON0 + x / KX]; }
// world.json guarda [x, z] como enteros en decímetros: metros = v / 10
```

- KX = 110955.8793, KZ = 110574.
- Bounds: S 4.632074, W -74.091724, N 4.647609, E -74.073697 (local x -996..1004 m, z -1344..374 m; 2000 x 1718 m). Regla: bbox del polígono de prep_data.py + 200 m, ampliado para cubrir todo edificio con código oficial (+20 m). Edificios: centroide a ≤ 200 m del polígono, o con código oficial. Vías y zonas verdes recortadas al bbox.

## Terreno

- `h(x,z) = A1*sin(2*PI*x/L1)*cos(2*PI*z/L2) + A2*sin(2*PI*(DX*x + DZ*z)/L3)`
- Parámetros: `{"A1": 0.9, "L1": 760.0, "L2": 620.0, "A2": 0.6, "L3": 1100.0, "DX": 0.6, "DZ": 0.8}`
- GLSL: `float h = A1*sin(6.283185307*x/L1)*cos(6.283185307*z/L2) + A2*sin(6.283185307*(DX*x + DZ*z)/L3);`
- h(0,0) = 0 (Plaza Central). |h| ≤ 1.5 m. Pendiente máx ≈ 2π·(0.9/620 + 0.6/1100) ≈ 1.3 %.
- `pad` = mediana de h en el contorno muestreado cada ≤ 2 m. Rango de pad: -1.33 .. 1.46 m.
- Relieve sintético: no hay DEM en el paquete (pendiente).

## Los 8 landmarks

| código | nombre en world.json | id OSM | dist. media de vértices vs. coordenada esperada | ok |
|---|---|---|---|---|
| 102 | Biblioteca Central Gabriel García Márquez | w24265855 | 0.06 m | sí |
| 104 | Auditorio León de Greiff | w24265854 | 0.01 m | sí |
| 310 | Facultad de Ciencias Económicas | w24265884 | 0.02 m | sí |
| 317 | Museo de Arte | w24265872 | 0.04 m | sí |
| 401 | Ingeniería Julio Garavito | w175662047 | 0.02 m | sí |
| 413 | Observatorio Astronómico | w24410565 | 0.02 m | sí |
| 761 | Concha Acústica | w24410551 | 0.01 m | sí |
| 103 | Centro Polideportivo | w24265868 | 0.02 m | sí |

(`c` en world.json es el centroide de área; la comparación usa la media de vértices, que es lo que guarda data/buildings.json.)

## Códigos oficiales emparejados con huella

| código | nombre oficial | huella(s) | nombre OSM | cómo |
|---|---|---|---|---|
| 101 | Torre de Enfermería | w24265870 | Torre de Enfermería | osm-ref |
| 102 | Biblioteca Central Gabriel García Márquez | w24265855 | Biblioteca Central - Gabriel García Márquez | osm-ref |
| 103 | Centro Polideportivo | w24265868 | Centro Polideportivo | osm-ref |
| 104 | Auditorio León de Greiff | w24265854 | Auditorio Leon de Greiff | osm-ref |
| 201 | Derecho | w24265857 | Derecho y Ciencias Políticas | osm-ref |
| 205 | Sociología (Ciencias Humanas) | w24265859 | Sociología | osm-ref |
| 207 | Museo de Arquitectura Leopoldo Rother | w24265862 | Museo de Arquitectura Leopoldo Rother | osm-ref |
| 210 | Odontología | w24265840 | Odontología (210) | osm-ref |
| 212 | Aulas de Ciencias Humanas | w252078995 | Aulas de Ciencias Humanas | osm-ref |
| 214 | Antonio Nariño | w24265866 | Edificio Antonio Nariño | osm-ref |
| 217 | Diseño Gráfico | w24265864 | Edificio Francisco de Paula Santander | osm-ref |
| 224 | Edificio Manuel Ancízar | r3005342 | Edificio Manuel Ancizar (224) | osm-ref |
| 225 | Posgrados de Ciencias Humanas | r10980726 | Edificio Rogelio Salmona - Posgrados en Ciencias Humanas (225) | osm-ref |
| 228 | Nuevo Edificio de Enfermería | w281956476 | Facultad de Enfermería (228) | osm-ref |
| 229-231 | Lenguas Extranjeras | w24265888 (229), w190156141 (230), w226186165 (231) | Banco Popular; Departamento de Lenguas Extranjeras (229); Departamento de Lenguas Extranjeras (231) | osm-ref |
| 238 | Contaduría | w190156140 | Contaduría (238) | osm-ref |
| 239 | Filosofía | w589303809 | Filosofía (239) | osm-ref |
| 251 | Capilla | w24265886 | Capilla (251) | osm-ref |
| 301 | Bellas Artes | w24265851 | Bellas Artes | osm-ref |
| 305 | Conservatorio de Música | w24265874 | Conservatorio de Musica | osm-ref |
| 309 | Talleres y aulas de construcción | w226186156 | Talleres y aulas | osm-ref |
| 310 | Facultad de Ciencias Económicas | w24265884 | Economía | osm-ref |
| 311 | Facultad de Ciencias Económicas Bloque II | w190156516 | Ciencias Económicas II (311) | osm-ref |
| 314 | SINDU | w24265885 | Construcciones SINDU | osm-ref |
| 317 | Museo de Arte | w24265872 | Museo de Arte de la Universidad Nacional de Colombia | osm-ref |
| 401 | Ingeniería Julio Garavito | w175662047 | Ingenieria | osm-ref |
| 404 | Matemáticas y Física Yu Takeuchi | w24265878 | Yu Takeuchi (404) | osm-ref |
| 405 | Posgrados en Matemáticas y Física | w190139945 | Posgrados en Matematicas y Fisica (405) | osm-ref |
| 406 | Laboratorios de Ensayos de Materiales | w24265879 | Instituto de Extension e Investigacion | osm-ref |
| 407 | Posgrado en Materiales | w190139943 | Posgrados en Materiales y Procesos de Manofactura | osm-ref |
| 408 | Laboratorio de Ensayos Hidráulicos | w24265883 | Laboratorio de Hidráulica | osm-ref |
| 409 | Laboratorio de Hidráulica | w131891642 | Laboratorio de Ensayos Hidráulicos | osm-ref |
| 411 | Laboratorios Ingeniería Eléctrica y Mecánica | w24265881 | Laboratorios de ingeniería | osm-ref |
| 412 | Laboratorios Ingeniería Química | w183519873 | Laboratorio de Ingeniería Química | osm-ref |
| 413 | Observatorio Astronómico | w24410565 | Observatorio Astronómico (413) | osm-ref |
| 421 | Biología | w24265907 | Biología | osm-ref |
| 425 | Instituto de Ciencias Naturales | w24265909 | Instituto de Ciencias Naturales | osm-ref |
| 426 | Instituto de Genética | r3005343 | Instituto de Genética | osm-ref |
| 433 | Almacén general e Imprenta | w24265911 | Taller de Imprenta | osm-ref |
| 434 | IPARM | r3006262 | IPARM | osm-ref |
| 435 | Talleres de mantenimiento | w191327610 | Talleres de Mantenimiento | osm-ref |
| 436 | Transportes | w226318951 | Parque Automotor | osm-ref |
| 437 | Centro de acopio de residuos sólidos | w183679947 | Centro de Acopio de Residuos Sólidos (437) | osm-ref |
| 438 | Talleres y vestieres de mantenimiento | w191327609 | Talleres y Vestieres de Mantenimiento (438) | osm-ref |
| 450 | Farmacia | w24410566 | Farmacia | osm-ref |
| 451 | Química | w24265846 | Química | osm-ref |
| 452 | Posgrados Bioquímica y Carbones | w190150027 | Posgrado de Química y Carbones | osm-ref |
| 453 | Aulas de Ingeniería | w24265897 | Aulas de Ingeniería | osm-ref |
| 454 | Edificio de Ciencia y Tecnología | w190135211 | Edificio de Ciencia y Tecnología | osm-ref |
| 471 | Medicina | w190152165 | Medicina (471) | osm-ref |
| 473 | Casa de animales | w190155258 | Perrera (473) | osm-ref |
| 474 | Cafetería de Medicina | w226186158 | Cafeteria de Medicina (474) | osm-ref |
| 476 | Facultad de Ciencias | w24265896 | Ciencias | osm-ref |
| 477 | DNSAV (Aulas de Informática) | w183670013 | Aulas de Informática (477) | osm-ref |
| 480 | CEMU | w226186150 | CEMU (480) | osm-ref |
| 481 | Facultad de Veterinaria | r3008988 | Veterinaria - Decanatura, laboratorio y aulas (481) | osm-ref |
| 500 | Ciencias Agrarias | w24265827 | Facultad de Agronomía | osm-ref |
| 501 | Cirugía y clínica grandes animales | w24265892 | Cirugía y Clínica de Grandes Animales (501) | osm-ref |
| 502 | Aulas de histopatología e inseminación | w24265891 | Aulas y Laboratorio de Histopatología e Inceminación Artificial (502) | osm-ref |
| 503 | Auditorio, anfiteatro y microbiología | w24265889 | Auditorios, Anfiteatros y Microbiología (503) | osm-ref |
| 504 | Patología aviar y URRAS | w24265890 | Unidad de Apoyo y Rescate a Animales Salvages (504) | osm-ref |
| 505 | Laboratorio de inseminación y corral | w24265893 | Laboratorio Inceminación y Corral Equinos (505) | osm-ref |
| 506 | Laboratorio patología y corral | w24265894 | Laboratorio Patología Clínica y corral bovinos (506) | osm-ref |
| 507 | Clínica de pequeños animales | w190155854 | Clínica de Pequeños Animales | osm-ref |
| 508 | Oficinas Facultad de Veterinaria | w226023129 | Oficinas docentes (508) | osm-ref |
| 510 | Aulas y oficinas Facultad de Veterinaria | w190155859 | Farmacia y Oficinas (510) | osm-ref |
| 561 | Bloque Posgrados de Veterinaria | w24265820 | Departamento de Ciencias de Producción Animal (561) | osm-ref |
| 561A | Oficinas producción animal | w226186154 | Oficina de Producción Animal (561A) | osm-ref |
| 561C | Bioterio y establos | w24265822 | Bioterio y Establos de Producción (561C) | osm-ref |
| 571 | Hemeroteca Nacional | w24265818 | Hemeroteca Nacional | name-match |
| 606 | IICA | w24265898 | Instituto Interamericano de Cooperación para la Agricultura | osm-ref |
| 608 | Centro de Cómputo | w24265899 | Centro de Cómputo (608) | osm-ref |
| 610 | IGAC | w24265900 | Facultad de Derecho, Ciencias Políticas y Sociales | osm-ref |
| 615 | Laboratorio de Química (Agustín Codazzi) | w24265905 | Laboratorio de Química Ingeominas (615) | osm-ref |
| 701 | Cine y Televisión | w28640079 | Cine y Televisión (701) | osm-ref |
| 731 | Estadio Alfonso López | w841443294, w841443295 | Estadio Alfonso López | inside OSM w24410567 leisure=stadium ref=731 |
| 761 | Concha Acústica | w24410551 | Concha Acústica (761) | osm-ref |
| 862 | Unidad Camilo Torres (A, B, C) | w24410560 | Unidad Camilo Torres UN | name-match |
| 905 | Jardín Infantil | w183671727 | Jardin - UN (905) | osm-ref |

## Códigos oficiales sin huella OSM

### Estimados desde el mapa (estimated: true)

- Ninguno. El único candidato (561B) cae sobre huellas OSM existentes; ver pendientes.

### Pendientes (no están en world.json)

- **561B Posgrado reproducción animal**: La huella estimada desde el mapa (52 x 14 m en [-511, -234]) se superpone con huellas OSM existentes: w24265822 Bioterio y Establos de Producción (561C), w24265820 Departamento de Ciencias de Producción Animal (561), w226186154 Oficina de Producción Animal (561A). En el mapa la "B" parece ser parte de esa barra de edificios; no se crea una caja encima.
- **431 IPARM (antiguo IDAP)**: El mapa pone la etiqueta 431 sobre la huella que OSM etiqueta ref=434 "IPARM" (relación 3006262, a 2 m de la posición georreferenciada del 431); OSM no tiene otra huella. No se puede separar 431/434 con confianza: la huella queda como 434 y el 431 queda pendiente.
- **921-928 Hospital Universitario Nacional**: Hospital Universitario Nacional: está en el recuadro "Campus Santa Rosa" del mapa, fuera de la Ciudad Universitaria. No se modela en este mundo.

## Edificios modernos (Fase 1c, edificios-modernos.md)

Huellas de `data/osm-modernos.json` (tools/fetch_osm_modernos.py, Overpass). Código y nombre por id de way OSM (`codeSource: osm-modernos`). "UNAL" = dentro de la relación OSM 10307846 (campus real); "prep" = dentro del polígono de prep_data.py.

| código | nombre | id | lon, lat (centro) | vértices | UNAL | prep | huella | estimado | h (m) |
|---|---|---|---|---|---|---|---|---|---|
| 303A | Nuevos Espacios para las Artes (NEA) – Bloque A | est-303A | -74.0819549, 4.6366771 | 5 | sí | sí | OSM landuse=construction (contorno de obra) | sí | 12.8 |
| 303B | Nuevos Espacios para las Artes (NEA) – Bloque B | w1163748705 | -74.0812734, 4.6366609 | 20 | sí | sí | OSM building=yes | no | 9.0 |
| 303C | Nuevos Espacios para las Artes (NEA) – Bloque C · Cine y Televisión | w1163748706 | -74.0814654, 4.637269 | 14 | sí | sí | OSM building=college | no | 9.0 |
| 564 | Gloria Amparo Galeano Garcés – Aulas de Ciencias | w746412972 | -74.0869459, 4.6364699 | 128 | sí | sí | OSM building=university | no | 12.0 |
| 614 | Central Telefónica | w191327783 | -74.081828, 4.6394783 | 5 | sí | sí | OSM building=yes | no | 9.0 |
| 632 | Galpón de Biología | w190507508 | -74.0808026, 4.6404339 | 4 | sí | sí | OSM building=university | no | 12.0 |
| 561D | Comportamiento Animal | w24265825 | -74.0880553, 4.6374202 | 8 | sí | sí | OSM building=university | no | 12.0 |
| 561E | Investigaciones Avícolas | w226186153 | -74.0880768, 4.6371353 | 5 | sí | sí | OSM building=university | no | 12.0 |
| 561F | Bioterio de investigación | w226186149 | -74.0878449, 4.6370486 | 8 | sí | sí | OSM building=university | no | 12.0 |
| 561G | Unibiblos | w226186157 | -74.087508, 4.6372037 | 12 | sí | sí | OSM building=university | no | 12.0 |
| 561H | Aulas y depósitos Unibiblos | w226186148 | -74.0876416, 4.6369098 | 4 | sí | sí | OSM building=warehouse | no | 7.0 |
| 561I | Horno Crematorio | w226023131 | -74.0884208, 4.6371467 | 9 | sí | sí | OSM building=university | no | 12.0 |
| 500A | Planta de Leches y Vegetales | w24410547 | -74.0879524, 4.6359667 | 11 | sí | sí | OSM building=university | no | 12.0 |
| 500B | Archivo Central e Histórico | w226186152 | -74.0885101, 4.6354627 | 8 | sí | no | OSM building=university | no | 12.0 |
| 500C | Laboratorio de Control de Calidad | w175169773 | -74.0877454, 4.6356707 | 4 | sí | no | OSM building=university | no | 12.0 |
| 500D | Supermercado | w190289312 | -74.087659, 4.6354742 | 6 | sí | no | OSM building=university | no | 12.0 |
| 500E | Caseta de Máquinas | w190289317 | -74.0879825, 4.6366563 | 4 | sí | sí | OSM building=university | no | 12.0 |
| 500F | Invernadero de Control | w190289315 | -74.0887768, 4.6366102 | 4 | sí | no | OSM building=greenhouse | no | 5.0 |
| 500G | Caseta de Servicios | w190289316 | -74.0881627, 4.6364863 | 5 | sí | sí | OSM building=university | no | 12.0 |
| 500H | Invernadero de Programación | w24410546 | -74.0884396, 4.6367638 | 5 | sí | sí | OSM building=greenhouse | no | 5.0 |
| 500J | Invernadero de Crecimiento | w24410541 | -74.0891165, 4.6362941 | 4 | sí | no | OSM building=greenhouse | no | 5.0 |
| 500K | Invernadero de Crecimiento | w24410544 | -74.0887655, 4.6359815 | 4 | sí | no | OSM building=greenhouse | no | 5.0 |
| 500M | Invernadero de Crecimiento | w226023121 | -74.089132, 4.6355595 | 4 | sí | no | OSM building=greenhouse | no | 5.0 |
| 500I | Invernadero de Crecimiento | w24410539 | -74.0894691, 4.6366078 | 4 | sí | no | OSM building=greenhouse | no | 5.0 |
| 500L | Centro de Compostaje | w24410538 | -74.0898404, 4.636198 | 4 | sí | no | OSM building=greenhouse | no | 5.0 |
| 500N | Invernadero de Crecimiento | w226023122 | -74.0902149, 4.6357964 | 4 | sí | no | OSM building=greenhouse | no | 5.0 |
| 500O | Invernadero de Crecimiento | w24410540 | -74.089856, 4.6354824 | 4 | sí | no | OSM building=greenhouse | no | 5.0 |
| 500P | Invernadero de Crecimiento | w226023123 | -74.0895034, 4.6351579 | 4 | sí | no | OSM building=greenhouse | no | 5.0 |

- 303A: OSM solo tiene el contorno de obra (landuse=construction "303 Bloque A"), no la huella del edificio: estimada.
- 614: Nombre solo de OSM; el número 614 está en el mapa oficial 2014 (sin nombre).
- 632: Nombre y número solo de OSM (el tag ref=562 contradice el "(632)" del nombre; 632 cuadra con la zona 6xx).
- 561E: OSM name repite "(561C)" por error; ref=561E es el que vale (runs/refs/modernos/verificaciones-osm.md §2).
- 500B: Uso actual verificado: Gestión Documental UNAL, "Av. El Dorado 42-42, Edificio 500B".
- 500C: El mapa 2014 rotula "ICTA" en esta huella.
- 500I: Extra: ref OSM, no estaba en edificios-modernos.md.
- 500L: Extra: ref OSM, no estaba en edificios-modernos.md.
- 500N: Extra: ref OSM, no estaba en edificios-modernos.md.
- 500O: Extra: ref OSM, no estaba en edificios-modernos.md.
- 500P: Extra: ref OSM, no estaba en edificios-modernos.md.

### Por verificar (de edificios-modernos.md): resultado

- **Instituto de Extensión e Investigación** (way 24265879) — resuelto: es el 406. La huella OSM (way 24265879, centro -74.0825617, 4.6383476) tiene ref=406, short_name=IEI y alt_name "Laboratorio de ensayo de materiales (406)". Ya está en world.json como 406 "Laboratorios de Ensayos de Materiales" (osmName "Instituto de Extension e Investigacion"). No se añade otro edificio. Dentro del polígono UNAL: sí.
- **Museo de Suelos de Colombia** (way 556459770) — fuera del campus: es del IGAC. El Museo Nacional de Suelos es del Instituto Geográfico Agustín Codazzi, Av. Carrera 30 No. 48-51 (igac.gov.co). La huella queda fuera del polígono OSM de la UNAL. No es edificio UNAL; sigue en world.json como edificio con nombre OSM, sin código. Dentro del polígono UNAL: no (52.7 m fuera).
- **Centro de Salud Oral** (way 533683644) — fuera del campus. OSM: amenity=dentist, addr:street "Carrera 27A", source "Kaart Ground Survey 2017". Está al oriente de la Av. Carrera 30 (barrio Galerías), fuera del polígono OSM de la UNAL. No es edificio de la sede; sin código. Dentro del polígono UNAL: no (433.1 m fuera).
- **Conservatorio Escuela de Música Contemporánea** (way 533405111) — fuera del campus. OSM: amenity=music_school, addr:street "Carrera 28", source "Kaart Ground Survey 2017". Al oriente de la Av. Carrera 30, fuera del polígono OSM de la UNAL. No es el Conservatorio de Música UNAL (305). Sin código. Dentro del polígono UNAL: no (408.2 m fuera).
- **Investigaciones Avícolas (561C)** (way 226186153) — resuelto: es el 561E. OSM tiene ref=561E pero el nombre dice "(561C)"; el 561C oficial (Bioterio y establos) ya está en otra huella (way 24265822). Confirmado en runs/refs/modernos/verificaciones-osm.md §2: el ref es el que vale. Asignado 561E en MODERNOS (2026-12-02). Dentro del polígono UNAL: sí.

## Nombre OSM distinto del nombre oficial (se usa el oficial; el OSM queda en `osmName`)

Revisar con Camilo los casos marcados ⚠ (el número OSM/mapa y el nombre de la lista no coinciden):

- 102: "Biblioteca Central - Gabriel García Márquez" → "Biblioteca Central Gabriel García Márquez"
- 104: "Auditorio Leon de Greiff" → "Auditorio León de Greiff"
- 201: "Derecho y Ciencias Políticas" → "Derecho"
- 205: "Sociología" → "Sociología (Ciencias Humanas)"
- 210: "Odontología (210)" → "Odontología"
- 214: "Edificio Antonio Nariño" → "Antonio Nariño"
- 217 ⚠: "Edificio Francisco de Paula Santander" → "Diseño Gráfico"
- 224: "Edificio Manuel Ancizar (224)" → "Edificio Manuel Ancízar"
- 225: "Edificio Rogelio Salmona - Posgrados en Ciencias Humanas (225)" → "Posgrados de Ciencias Humanas"
- 228: "Facultad de Enfermería (228)" → "Nuevo Edificio de Enfermería"
- 229: "Departamento de Lenguas Extranjeras (229)" → "Lenguas Extranjeras"
- 230 ⚠: "Banco Popular" → "Lenguas Extranjeras"
- 231: "Departamento de Lenguas Extranjeras (231)" → "Lenguas Extranjeras"
- 238: "Contaduría (238)" → "Contaduría"
- 239: "Filosofía (239)" → "Filosofía"
- 251: "Capilla (251)" → "Capilla"
- 303B: "303  Bloque B" → "Nuevos Espacios para las Artes (NEA) – Bloque B"
- 303C: "303C - Escuela de Cine y Television" → "Nuevos Espacios para las Artes (NEA) – Bloque C · Cine y Televisión"
- 305: "Conservatorio de Musica" → "Conservatorio de Música"
- 309: "Talleres y aulas" → "Talleres y aulas de construcción"
- 310: "Economía" → "Facultad de Ciencias Económicas"
- 311: "Ciencias Económicas II (311)" → "Facultad de Ciencias Económicas Bloque II"
- 314: "Construcciones SINDU" → "SINDU"
- 317: "Museo de Arte de la Universidad Nacional de Colombia" → "Museo de Arte"
- 401: "Ingenieria" → "Ingeniería Julio Garavito"
- 404: "Yu Takeuchi (404)" → "Matemáticas y Física Yu Takeuchi"
- 405: "Posgrados en Matematicas y Fisica (405)" → "Posgrados en Matemáticas y Física"
- 406: "Instituto de Extension e Investigacion" → "Laboratorios de Ensayos de Materiales"
- 407: "Posgrados en Materiales y Procesos de Manofactura" → "Posgrado en Materiales"
- 408 ⚠: "Laboratorio de Hidráulica" → "Laboratorio de Ensayos Hidráulicos"
- 409 ⚠: "Laboratorio de Ensayos Hidráulicos" → "Laboratorio de Hidráulica"
- 411: "Laboratorios de ingeniería" → "Laboratorios Ingeniería Eléctrica y Mecánica"
- 412: "Laboratorio de Ingeniería Química" → "Laboratorios Ingeniería Química"
- 413: "Observatorio Astronómico (413)" → "Observatorio Astronómico"
- 433: "Taller de Imprenta" → "Almacén general e Imprenta"
- 435: "Talleres de Mantenimiento" → "Talleres de mantenimiento"
- 436: "Parque Automotor" → "Transportes"
- 437: "Centro de Acopio de Residuos Sólidos (437)" → "Centro de acopio de residuos sólidos"
- 438: "Talleres y Vestieres de Mantenimiento (438)" → "Talleres y vestieres de mantenimiento"
- 452: "Posgrado de Química y Carbones" → "Posgrados Bioquímica y Carbones"
- 471: "Medicina (471)" → "Medicina"
- 473: "Perrera (473)" → "Casa de animales"
- 474: "Cafeteria de Medicina (474)" → "Cafetería de Medicina"
- 476: "Ciencias" → "Facultad de Ciencias"
- 477: "Aulas de Informática (477)" → "DNSAV (Aulas de Informática)"
- 480: "CEMU (480)" → "CEMU"
- 481: "Veterinaria - Decanatura, laboratorio y aulas (481)" → "Facultad de Veterinaria"
- 500: "Facultad de Agronomía" → "Ciencias Agrarias"
- 500A: "Planta de Leches y Vegetales (500A)" → "Planta de Leches y Vegetales"
- 500B: "Archivo Central Histórico (500B)" → "Archivo Central e Histórico"
- 500C: "Laboratorio de Control de Calidad (500C)" → "Laboratorio de Control de Calidad"
- 500D: "Supermercado (500D)" → "Supermercado"
- 500E: "Caseta de Máquinas (500E)" → "Caseta de Máquinas"
- 500F: "Invernadero de Control (500F)" → "Invernadero de Control"
- 500G: "Caseta de Servicios (500G)" → "Caseta de Servicios"
- 500H: "Invernadero de Programación (500H)" → "Invernadero de Programación"
- 500I: "Invernadero de Crecimiento (500I)" → "Invernadero de Crecimiento"
- 500J: "Invernadero de Crecimiento (500J)" → "Invernadero de Crecimiento"
- 500K: "Invernadero de Crecimiento (500K)" → "Invernadero de Crecimiento"
- 500L: "Centro de Compostaje (500L)" → "Centro de Compostaje"
- 500M: "Invernadero de Crecimiento (500M)" → "Invernadero de Crecimiento"
- 500N: "Invernadero de Crecimiento (500N)" → "Invernadero de Crecimiento"
- 500O: "Invernadero de Crecimiento (500O)" → "Invernadero de Crecimiento"
- 500P: "Invernadero de Crecimiento (500P)" → "Invernadero de Crecimiento"
- 501: "Cirugía y Clínica de Grandes Animales (501)" → "Cirugía y clínica grandes animales"
- 502: "Aulas y Laboratorio de Histopatología e Inceminación Artificial (502)" → "Aulas de histopatología e inseminación"
- 503: "Auditorios, Anfiteatros y Microbiología (503)" → "Auditorio, anfiteatro y microbiología"
- 504: "Unidad de Apoyo y Rescate a Animales Salvages (504)" → "Patología aviar y URRAS"
- 505: "Laboratorio Inceminación y Corral Equinos (505)" → "Laboratorio de inseminación y corral"
- 506: "Laboratorio Patología Clínica y corral bovinos (506)" → "Laboratorio patología y corral"
- 507: "Clínica de Pequeños Animales" → "Clínica de pequeños animales"
- 508: "Oficinas docentes (508)" → "Oficinas Facultad de Veterinaria"
- 510: "Farmacia y Oficinas (510)" → "Aulas y oficinas Facultad de Veterinaria"
- 561: "Departamento de Ciencias de Producción Animal (561)" → "Bloque Posgrados de Veterinaria"
- 561A: "Oficina de Producción Animal (561A)" → "Oficinas producción animal"
- 561C: "Bioterio y Establos de Producción (561C)" → "Bioterio y establos"
- 561D: "Comportamiento Animal (561D)" → "Comportamiento Animal"
- 561E: "Investigaciones Avícolas (561C)" → "Investigaciones Avícolas"
- 561F: "Bioterio de investigación (561F)" → "Bioterio de investigación"
- 561G: "Unibiblos (561G)" → "Unibiblos"
- 561H: "Aulas y depócitos Unibiblos (561H)" → "Aulas y depósitos Unibiblos"
- 561I: "Horno Crematorio (561I)" → "Horno Crematorio"
- 564: "Gloria Amparo Galeano Garcés (564)" → "Gloria Amparo Galeano Garcés – Aulas de Ciencias"
- 606: "Instituto Interamericano de Cooperación para la Agricultura" → "IICA"
- 608: "Centro de Cómputo (608)" → "Centro de Cómputo"
- 610 ⚠: "Facultad de Derecho, Ciencias Políticas y Sociales" → "IGAC"
- 614: "Central Telefónica (614)" → "Central Telefónica"
- 615: "Laboratorio de Química Ingeominas (615)" → "Laboratorio de Química (Agustín Codazzi)"
- 632: "Galpón de Biología (632)" → "Galpón de Biología"
- 701: "Cine y Televisión (701)" → "Cine y Televisión"
- 761: "Concha Acústica (761)" → "Concha Acústica"
- 862: "Unidad Camilo Torres UN" → "Unidad Camilo Torres (A, B, C)"
- 905: "Jardin - UN (905)" → "Jardín Infantil"

Notas ⚠: 408/409 — OSM tiene "Laboratorio de Hidráulica" con ref 408 y "Laboratorio de Ensayos Hidráulicos" con ref 409, al revés que la lista; las posiciones del mapa coinciden con los ref de OSM, así que manda el ref. 610 — el mapa pone 610 donde OSM tiene "Facultad de Derecho, Ciencias Políticas y Sociales" (ref 610), pero la lista dice IGAC (el IGAC de OSM tiene ref 621). 217 — OSM "Edificio Francisco de Paula Santander", lista "Diseño Gráfico". 230 — OSM "Banco Popular" con ref 230 (bloque 229-231 Lenguas Extranjeras).

## Nombre que coincide con un código ya asignado (queda sin código)

- w190507510 "Facultad de Odontología Universidad Nacional de Colombia" ≈ 210 Odontología — el 210 ya tiene huella por ref OSM

## Edificios OSM con nombre sin código oficial (code: null, nombre OSM)

98 edificios. Los que tienen ref OSM (subcódigos de la sede que no están en la lista) van primero.

- Cafetería Campus (213) (ref OSM 213) — w190156139
- Cafetería Odontología (211) (ref OSM 211) — w190156137
- Instituto Geográfico Agustín Codazzi (ref OSM 621) — w24410562
- Playa de Modelos (ref OSM 410) — w24265882
- Portería Peatonal Calle 26 (ref OSM 235) — w746412965
- Servicio Geológico Colombiano (ref OSM 631) — w24265906
- Afrikan Club Bogota — w533272604
- Alsacia — w533438841
- Arroz Paisa — w533683648
- Arte y Belleza — w1450149983
- Asociación Plenitud — w185218968
- Banco AV Villas — w533259857
- Banco Popular — w533392701
- Biciclópolis — w533208119
- Boulevard 50 — w533823946
- CADE Ingeniería — w158522750
- CC Galerias — w24313862
- Cafe - Licor Donde WIlly — w1572484746
- Cajas Automaticas — w533670943
- Cali Mio — w533391242
- Carbon y Pez — w531978084
- Carmelitas Misioneras — w1010406176
- Carulla — w24313863
- Centro Servicios Claro — w280966400
- Centro de Expresion Artistica Mafalda — w535613920
- Centro de Salud Oral — w533683644
- Comedor Central — w408468013
- Conjunto Residencial La Esmeralda — w117528581
- Conservatorio Escuela de Musica Contemporanea — w533405111
- Corsanemos — w533884601
- Cubo Colsubsidio — r4819200
- D1 — w540853873
- Delis — w533680520
- Dinautos — w1573144735
- Dog Kat Vet — w1101372054
- D´lujo — w335042939
- Edificio Asle — w533426033
- Edificio Belalcazar Norte — w1564955871
- Edificio Capillana — w533893070
- Edificio Flamingo — w1105076065
- Edificio Gross — w1024962582
- Edificio Guibesa — w428833675
- Edificio Mandy — w533426034
- Edificio Mora — w428833851
- Edificio Portal de Federmán — w1025070818
- Edificio Santa Mónica — w491165333
- El Arbolito — w226318949
- El Campín — r13489920-0
- El Campín — r13489920-1
- El Conquistador — w533884600
- El Corral — w533642498
- El Corral — w533893075
- Estación Universidad Nacional (TransMilenio) — r13419386-0
- Estación Universidad Nacional (TransMilenio) — r13419386-1
- Estación Universidad Nacional (TransMilenio) — r13419386-2
- Estadio Nemesio Camacho El Campín — r9105790
- Estética IPS — w335042938
- Exámenes Médicos Para el Pase — w533683652
- Facol — w533272603
- Facultad de Odontología Universidad Nacional de Colombia — w190507510
- Fisby — w533267942
- Flord el Campo — w533208108
- JJ Gym — w533666829
- Jardín Infantil Genios — w533208113
- Junta Regional de Calificación de Invalidez de Bogotá y Cundinamarca — w533670937
- Junta Regional de Calificación de Invalidez de Bogotá y Cundinamarca — w533670941
- La Firma — w533267948
- La Tranpa Gold — w533272605
- Lavanderia Multiexito — w533680524
- Loft Clara Isabel — w1572484749
- Los Comuneros — w1025045576
- Los Pastorcitos — w533836242
- Lotería de Cundinamarca — w1458573260
- Madre del Salvador — w533884602
- McDonald's — w533396634
- Mitré 49 — w1307361320
- Montallantas — w531719733
- Museo de suelos de colombia — w556459770
- ONLY — w533267953
- Panadería-Pastelería La fina — w497004647
- Penelope — w533683645
- Pintura electrostatica — w533629014
- Plaza De Carristos — w541127754
- Primax — w531563744
- Productos alimenticios Romanello — w1572484747
- Puentes que Unen — w1450149985
- Rafael Nuñez — w682123439
- Reserva 49 — w1307361322
- Restaurante veterinaria — w190155855
- Rozalez — w541136558
- Sala de Sistemas — w183679637
- Shilaoo — w533267950
- Siboney — w533267945
- Sie7e — w1307361321
- Teatro Bernardo Romero Lozano — w428833674
- Texaco — w531719729
- Veloo — w1450149984
- laboratorio maquinas — w190139939

## Estado del 861 (Edificio Uriel Gutiérrez)

- En data/buildings.json: NO está.
- Huellas OSM del 861 identificadas (por ref=861 / nombre) y excluidas: w24265938 (tag, [-825, -477] m), w1068011193 (tag, [-797, -479] m). Ambas vienen de data/osm-extra-buildings.json (way 24265938 = edificio, way 1068011193 = cubierta).
- Búsqueda por ubicación: ninguna otra huella tiene su centroide o la mayoría de sus vértices dentro de esas dos huellas.
- En world.json el 861 solo aparece en `excluded`. Verificación grep al final de la bitácora.

## Georreferencia del mapa SOMOS CAMPUS (control de calidad)

- 82 puntos de control (etiquetas numeradas del mapa con huella OSM de ese código). Ajuste afín global: RMS 21.3 m. Ajuste local (8 vecinos, dejando fuera el punto): mediana 13.3 m, p90 30.0 m.
- Códigos cuya huella OSM está a > 60 m de donde el mapa pone su número (en el borde del mapa la georreferencia extrapola; la huella OSM manda): 905 (144 m), 862 (101 m), 761 (90 m), 434 (66 m).
- El mapa es esquemático: las estimaciones desde él tienen error típico de 10–30 m.

## Porterías

- Portería Calle 53: lat 4.6435132, lon -74.0832997 — nodo OSM 1862274823 (barrier=gate, ref=901) (confianza: high)
- Portería Carrera 45: lat 4.6392804, lon -74.0887775 — nodo OSM 1862274815 (barrier=lift_gate, ref=700) (confianza: high)
- Portería Carrera 30: lat 4.6349028, lon -74.0802424 — nodo OSM 1862274813 "Portería Calle 45 (603)"; el mapa la llama Portería Carrera 30 (confianza: high)
- Portería Capilla: lat 4.6334692, lon -74.0806982 — nodo OSM 469478123 (barrier=gate, ref=253, vehicular); etiqueta "Portería Capilla" superior del mapa (confianza: high)
- Portería Capilla (peatonal): lat 4.6326835, lon -74.0824172 — nodo OSM 1862274812 (barrier=gate, ref=252); etiqueta "Portería Capilla" inferior del mapa (confianza: medium)
- Portería Calle 26: lat 4.632477, lon -74.0839447 — nodo OSM 1862259652 (barrier=gate, entrance=main, ref=235) junto a "Portería Peatonal Calle 26" (way 746412965) (confianza: high)
- Portería Hemeroteca: lat 4.6360606, lon -74.0913998 — georreferencia del mapa (4.63594, -74.09084), ajustada ~63 m al nodo OSM 2477225562 (barrier=gate) más cercano (confianza: low)
- Portería ICA: lat 4.6344155, lon -74.0882992 — georreferencia del mapa (4.63440, -74.08828), ajustada ~3 m al nodo OSM 2477213172 (barrier=gate) (confianza: medium)

## Otros

- TransMilenio Universidad Nacional: OSM relation 13419386 (amenity=bus_station), c = [3777, -1749] dm.
- Anillo Vial: cerrado = True, 2328.9 m, 114 puntos.
- Estadio Alfonso López (731): área leisure=stadium en `green` (kind "stadium"); sus dos graderías (building=stadium) llevan code 731.
