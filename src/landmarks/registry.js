// Registro de landmarks (Fase 3). Cada builder reemplaza la extrusión genérica de su huella.
//
//   registerLandmark({
//     code: '102',                 // código oficial (o null)
//     osmId: 'w24265855',          // id de la huella en world.json (una de las dos claves basta)
//     name: 'Biblioteca Central Gabriel García Márquez',
//     photo: 'runs/refs/biblioteca-central.md',
//     build(ctx) { return object3D; } // ctx: { THREE, U, COMMON, SHADOW_VERT, SHADOW_FRAG, OUTPUT,
//                                     //        heightAt, padFor, footprint, world }
//   });
//
// El objeto que devuelve build() se agrega al grupo `landmarks`; los meshes con userData.castShadow
// proyectan sombra. Presupuesto por landmark: <= 20k triángulos, <= 3 draw calls (performance.md §1).
export const LANDMARKS = [];

export function registerLandmark(builder) {
  if (!builder || typeof builder.build !== 'function') throw new Error('registerLandmark: falta build()');
  if (!builder.code && !builder.osmId) throw new Error('registerLandmark: falta code u osmId');
  LANDMARKS.push(builder);
  return builder;
}

// Claves (ids OSM y códigos) cuya extrusión genérica se omite.
export function replacedKeys() {
  const s = new Set();
  for (const l of LANDMARKS) {
    if (l.osmId) s.add(l.osmId);
    if (l.code) s.add(l.code);
    // Huellas OSM extra que el modelo ya cubre (p. ej. el Comedor Central bajo la cubierta del 103).
    for (const k of l.replaces || []) s.add(k);
  }
  return s;
}
