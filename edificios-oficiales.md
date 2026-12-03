# Edificios oficiales del campus UNAL Bogotá — lista para el simulador

Fuente: "MAPA UNAL – SOMOS CAMPUS" (PDF oficial de la sede, listado de edificios
y sitios de interés). Texto extraído 2026-12-02 de
https://es.scribd.com/document/742073841/MAPA-UNAL-SOMOS-CAMPUS-2
(copia del mapa oficial en Scribd).

Regla de Camilo (2026-12-02 09:14): poner TODOS los edificios que tiene la
sede según este mapa. **El Uriel Gutiérrez (861) NO va** — excluido.

## Lista numerada (código — nombre)

- 101 — Torre de Enfermería
- 102 — Biblioteca Central Gabriel García Márquez
- 103 — Centro Polideportivo
- 104 — Auditorio León de Greiff
- 201 — Derecho
- 205 — Sociología (Ciencias Humanas)
- 207 — Museo de Arquitectura Leopoldo Rother
- 210 — Odontología
- 212 — Aulas de Ciencias Humanas
- 214 — Antonio Nariño
- 217 — Diseño Gráfico
- 224 — Edificio Manuel Ancízar
- 225 — Posgrados de Ciencias Humanas
- 228 — Nuevo Edificio de Enfermería
- 229-231 — Lenguas Extranjeras
- 238 — Contaduría
- 239 — Filosofía
- 251 — Capilla
- 301 — Bellas Artes
- 305 — Conservatorio de Música
- 309 — Talleres y aulas de construcción
- 310 — Facultad de Ciencias Económicas
- 311 — Facultad de Ciencias Económicas Bloque II
- 314 — SINDU
- 317 — Museo de Arte
- 401 — Ingeniería Julio Garavito
- 404 — Matemáticas y Física Yu Takeuchi
- 405 — Posgrados en Matemáticas y Física
- 406 — Laboratorios de Ensayos de Materiales
- 407 — Posgrado en Materiales
- 408 — Laboratorio de Ensayos Hidráulicos
- 409 — Laboratorio de Hidráulica
- 411 — Laboratorios Ingeniería Eléctrica y Mecánica
- 412 — Laboratorios Ingeniería Química
- 413 — Observatorio Astronómico
- 421 — Biología
- 425 — Instituto de Ciencias Naturales
- 426 — Instituto de Genética
- 431 — IPARM (antiguo IDAP)
- 433 — Almacén general e Imprenta
- 434 — IPARM
- 435 — Talleres de mantenimiento
- 436 — Transportes
- 437 — Centro de acopio de residuos sólidos
- 438 — Talleres y vestieres de mantenimiento
- 450 — Farmacia
- 451 — Química
- 452 — Posgrados Bioquímica y Carbones
- 453 — Aulas de Ingeniería
- 454 — Edificio de Ciencia y Tecnología
- 471 — Medicina
- 473 — Casa de animales
- 474 — Cafetería de Medicina
- 476 — Facultad de Ciencias
- 477 — DNSAV (Aulas de Informática)
- 480 — CEMU
- 481 — Facultad de Veterinaria
- 500 — Ciencias Agrarias
- 501 — Cirugía y clínica grandes animales
- 502 — Aulas de histopatología e inseminación
- 503 — Auditorio, anfiteatro y microbiología
- 504 — Patología aviar y URRAS
- 505 — Laboratorio de inseminación y corral
- 506 — Laboratorio patología y corral
- 507 — Clínica de pequeños animales
- 508 — Oficinas Facultad de Veterinaria
- 510 — Aulas y oficinas Facultad de Veterinaria
- 561 — Bloque Posgrados de Veterinaria
- 561A — Oficinas producción animal
- 561B — Posgrado reproducción animal
- 561C — Bioterio y establos
- 571 — Hemeroteca Nacional
- 606 — IICA
- 608 — Centro de Cómputo
- 610 — IGAC
- 615 — Laboratorio de Química (Agustín Codazzi)
- 701 — Cine y Televisión
- 731 — Estadio Alfonso López
- 761 — Concha Acústica
- 862 — Unidad Camilo Torres (A, B, C)
- 905 — Jardín Infantil
- 921-928 — Hospital Universitario Nacional

## Excluidos por decisión de Camilo

- **861 — Edificio Uriel Gutiérrez: NO se incluye** (2026-12-02 09:14, "el Uriel no").

## Otros elementos del mapa (sin número, para el terreno)

- Porterías: Calle 53, Carrera 45, Carrera 30, Capilla, Hemeroteca, ICA, Calle 26
- Canchas 1–8, BicirrUN, paraderos Ruta UN
- Museo de Historia Natural (junto a 425/426)
- 500B FCE, Vicerrectoría de Sede
- Plazas: Plaza Central (Santander/Che), Plaza de la Esfera, Plaza Lenin,
  Plaza de Ingeniería, Plaza CyT, La Playita, Jardín de Freud, El Jaguar,
  Humboldt, Parque Rafael Núñez

## Cómo usar esta lista en la construcción

- Cada huella de `data/buildings.json` (552 edificios, 461 dentro del campus)
  debe llevar el nombre y código oficial de esta lista cuando el mapa lo da.
  El código (p. ej. 310) es el identificador canónico; el nombre OSM solo
  complementa.
- Los 8 landmarks de DESIGN.md se modelan a detalle; el resto se extruye
  con la fachada procedural compartida, con su nombre y código visibles en
  el mapa/minimapa.
- El 861 no se modela ni se nombra: su huella se trata como edificio
  genérico sin nombre o se deja fuera del campus jugable (decisión del
  constructor; lo importante es que no aparezca como "Uriel Gutiérrez").
