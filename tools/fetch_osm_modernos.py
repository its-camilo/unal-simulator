#!/usr/bin/env python3
"""Footprints of the modern buildings of edificios-modernos.md -> data/osm-modernos.json.

Phase 1c. Reads OSM through Overpass (same bbox as the campus) and keeps, for
each building of edificios-modernos.md, its OSM way with geometry, version and
timestamp, plus whether it falls inside the campus:

  - insideUnal:   inside the OSM multipolygon relation 10307846
                  "Universidad Nacional de Colombia" (amenity=university), the
                  real fenced campus.
  - insidePrep:   inside the coarse CAMPUS polygon of prep_data.py /
                  tools/build_world.py (used for the world bounds).

The raw Overpass answers are cached in tools/.osm-cache/ (overpass-*.json), so
re-running is offline and deterministic. Delete those files to refresh.
tools/build_world.py reads data/osm-modernos.json and gives these footprints
their official code and name (they are already in the world as unnamed /
OSM-named buildings, except 303 Bloque A).

Data (c) OpenStreetMap contributors, ODbL.
"""
import json
import math
import os
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'tools', '.osm-cache')
OUT = os.path.join(ROOT, 'data', 'osm-modernos.json')
UA = 'unal-simulator-build/0.1 (offline bake, one-off)'
ENDPOINT = 'https://overpass-api.de/api/interpreter'

QUERIES = {
    # every building of the campus area + the university polygons
    'overpass-modernos.json': """[out:json][timeout:120];
(
  way["building"](4.6330,-74.0905,4.6445,-74.0755);
  relation["building"](4.6330,-74.0905,4.6445,-74.0755);
  way["amenity"="university"](4.6300,-74.0950,4.6500,-74.0700);
  relation["amenity"="university"](4.6300,-74.0950,4.6500,-74.0700);
);
out meta geom;""",
    # NEA site: Bloque A is mapped as landuse=construction, not as building
    'overpass-nea-detail.json': """[out:json][timeout:90];
(way(id:1328681703,1091740602,1163748705,1163748706,746412972,746420192);relation(id:18133741,20273984););
out meta geom;""",
}

CAMPUS_PREP = [(-74.0875, 4.6458), (-74.0760, 4.6452), (-74.0755, 4.6400), (-74.0770, 4.6348),
               (-74.0830, 4.6340), (-74.0885, 4.6360), (-74.0890, 4.6410)]
UNAL_REL = 10307846

# code -> (OSM way id, official name, group, note). Names: edificios-modernos.md,
# checked against UNAL sources (see runs/phase1c-log.md).
MODERNOS = [
    ('303A', 1328681703, 'Nuevos Espacios para las Artes (NEA) – Bloque A', '303',
     'OSM solo tiene el contorno de obra (landuse=construction "303 Bloque A"), no la huella del edificio: estimada.'),
    ('303B', 1163748705, 'Nuevos Espacios para las Artes (NEA) – Bloque B', '303', ''),
    ('303C', 1163748706, 'Nuevos Espacios para las Artes (NEA) – Bloque C · Cine y Televisión', '303', ''),
    ('564', 746412972, 'Gloria Amparo Galeano Garcés – Aulas de Ciencias', '564', ''),
    ('614', 191327783, 'Central Telefónica', '6xx',
     'Nombre solo de OSM; el número 614 está en el mapa oficial 2014 (sin nombre).'),
    ('632', 190507508, 'Galpón de Biología', '6xx',
     'Nombre y número solo de OSM (el tag ref=562 contradice el "(632)" del nombre; 632 cuadra con la zona 6xx).'),
    ('561D', 24265825, 'Comportamiento Animal', '561', ''),
    ('561E', 226186153, 'Investigaciones Avícolas', '561',
     'OSM name repite "(561C)" por error; ref=561E es el que vale (runs/refs/modernos/verificaciones-osm.md §2).'),
    ('561F', 226186149, 'Bioterio de investigación', '561', ''),
    ('561G', 226186157, 'Unibiblos', '561', ''),
    ('561H', 226186148, 'Aulas y depósitos Unibiblos', '561', ''),
    ('561I', 226023131, 'Horno Crematorio', '561', ''),
    ('500A', 24410547, 'Planta de Leches y Vegetales', '500', ''),
    ('500B', 226186152, 'Archivo Central e Histórico', '500',
     'Uso actual verificado: Gestión Documental UNAL, "Av. El Dorado 42-42, Edificio 500B".'),
    ('500C', 175169773, 'Laboratorio de Control de Calidad', '500', 'El mapa 2014 rotula "ICTA" en esta huella.'),
    ('500D', 190289312, 'Supermercado', '500', ''),
    ('500E', 190289317, 'Caseta de Máquinas', '500', ''),
    ('500F', 190289315, 'Invernadero de Control', '500', ''),
    ('500G', 190289316, 'Caseta de Servicios', '500', ''),
    ('500H', 24410546, 'Invernadero de Programación', '500', ''),
    ('500J', 24410541, 'Invernadero de Crecimiento', '500', ''),
    ('500K', 24410544, 'Invernadero de Crecimiento', '500', ''),
    ('500M', 226023121, 'Invernadero de Crecimiento', '500', ''),
    # same series in OSM, not named in edificios-modernos.md (added: inside the campus, ref in OSM)
    ('500I', 24410539, 'Invernadero de Crecimiento', '500', 'Extra: ref OSM, no estaba en edificios-modernos.md.'),
    ('500L', 24410538, 'Centro de Compostaje', '500', 'Extra: ref OSM, no estaba en edificios-modernos.md.'),
    ('500N', 226023122, 'Invernadero de Crecimiento', '500', 'Extra: ref OSM, no estaba en edificios-modernos.md.'),
    ('500O', 24410540, 'Invernadero de Crecimiento', '500', 'Extra: ref OSM, no estaba en edificios-modernos.md.'),
    ('500P', 226023123, 'Invernadero de Crecimiento', '500', 'Extra: ref OSM, no estaba en edificios-modernos.md.'),
]
ESTIMATED = {'303A'}

# The 4 "por verificar" of edificios-modernos.md (+ 561E found on the way). Not given a code.
PENDING = [
    {'osmId': 24265879, 'name': 'Instituto de Extensión e Investigación',
     'status': 'resuelto: es el 406',
     'finding': 'La huella OSM (way 24265879, centro -74.0825617, 4.6383476) tiene ref=406, short_name=IEI y '
                'alt_name "Laboratorio de ensayo de materiales (406)". Ya está en world.json como 406 '
                '"Laboratorios de Ensayos de Materiales" (osmName "Instituto de Extension e Investigacion"). '
                'No se añade otro edificio.'},
    {'osmId': 556459770, 'name': 'Museo de Suelos de Colombia',
     'status': 'fuera del campus: es del IGAC',
     'finding': 'El Museo Nacional de Suelos es del Instituto Geográfico Agustín Codazzi, Av. Carrera 30 '
                'No. 48-51 (igac.gov.co). La huella queda fuera del polígono OSM de la UNAL. No es edificio UNAL; '
                'sigue en world.json como edificio con nombre OSM, sin código.'},
    {'osmId': 533683644, 'name': 'Centro de Salud Oral',
     'status': 'fuera del campus',
     'finding': 'OSM: amenity=dentist, addr:street "Carrera 27A", source "Kaart Ground Survey 2017". Está al '
                'oriente de la Av. Carrera 30 (barrio Galerías), fuera del polígono OSM de la UNAL. No es '
                'edificio de la sede; sin código.'},
    {'osmId': 533405111, 'name': 'Conservatorio Escuela de Música Contemporánea',
     'status': 'fuera del campus',
     'finding': 'OSM: amenity=music_school, addr:street "Carrera 28", source "Kaart Ground Survey 2017". Al '
                'oriente de la Av. Carrera 30, fuera del polígono OSM de la UNAL. No es el Conservatorio de '
                'Música UNAL (305). Sin código.'},
    {'osmId': 226186153, 'name': 'Investigaciones Avícolas (561C)',
     'status': 'resuelto: es el 561E',
     'finding': 'OSM tiene ref=561E pero el nombre dice "(561C)"; el 561C oficial (Bioterio y establos) ya está '
                'en otra huella (way 24265822). Confirmado en runs/refs/modernos/verificaciones-osm.md §2: '
                'el ref es el que vale. Asignado 561E en MODERNOS (2026-12-02).'},
]


def fetch():
    os.makedirs(CACHE, exist_ok=True)
    for fn, q in QUERIES.items():
        path = os.path.join(CACHE, fn)
        if os.path.exists(path):
            continue
        body = urllib.parse.urlencode({'data': q}).encode()
        for attempt in range(8):           # overpass-api.de answers 502 when busy
            try:
                req = urllib.request.Request(ENDPOINT, data=body, headers={'User-Agent': UA})
                with urllib.request.urlopen(req, timeout=180) as r:
                    data = r.read()
                json.loads(data)
                open(path, 'wb').write(data)
                break
            except Exception as e:          # noqa: BLE001
                print('overpass', fn, 'attempt', attempt + 1, e)
                time.sleep(20)
        else:
            raise SystemExit('Overpass no respondió para ' + fn)


def point_in_poly(x, y, poly):
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi) + xi):
            c = not c
        j = i
    return c


def stitch(ways):
    ways = [list(w) for w in ways if len(w) >= 2]
    rings = []
    while ways:
        cur = ways.pop(0)
        changed = True
        while cur[0] != cur[-1] and changed:
            changed = False
            for i, w in enumerate(ways):
                if w[0] == cur[-1]:
                    cur += w[1:]
                elif w[-1] == cur[-1]:
                    cur += w[::-1][1:]
                else:
                    continue
                ways.pop(i)
                changed = True
                break
        rings.append(cur[:-1] if cur[0] == cur[-1] else cur)
    return rings


def main():
    fetch()
    els = {}
    for fn in sorted(QUERIES):
        for e in json.load(open(os.path.join(CACHE, fn), encoding='utf-8'))['elements']:
            els[(e['type'], e['id'])] = e
    stamp = json.load(open(os.path.join(CACHE, 'overpass-modernos.json')))['osm3s']['timestamp_osm_base']

    rel = els[('relation', UNAL_REL)]
    unal_rings = stitch([[(p['lon'], p['lat']) for p in m['geometry']]
                         for m in rel['members'] if m['role'] == 'outer' and m.get('geometry')])
    lat0 = 4.6354528
    kx, kz = 111320 * math.cos(math.radians(lat0)), 110574

    def dist_m(lon, lat, ring):
        if point_in_poly(lon, lat, ring):
            return 0.0
        best = 1e18
        for i in range(len(ring)):
            (ax, ay), (bx, by) = ring[i], ring[(i + 1) % len(ring)]
            ax, bx, px = ax * kx, bx * kx, lon * kx
            ay, by, py = ay * kz, by * kz, lat * kz
            dx, dy = bx - ax, by - ay
            t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy or 1)))
            best = min(best, math.hypot(px - ax - t * dx, py - ay - t * dy))
        return best

    def where(lon, lat):
        return {'insideUnal': any(point_in_poly(lon, lat, r) for r in unal_rings),
                'distUnal_m': round(min(dist_m(lon, lat, r) for r in unal_rings), 1),
                'insidePrep': point_in_poly(lon, lat, CAMPUS_PREP)}

    def centroid(g):
        return (round(sum(p['lon'] for p in g) / len(g), 7), round(sum(p['lat'] for p in g) / len(g), 7))

    out = []
    for code, wid, name, group, note in MODERNOS:
        e = els[('way', wid)]
        g = e['geometry']
        lon, lat = centroid(g[:-1] if g[0] == g[-1] else g)
        est = code in ESTIMATED
        out.append({
            'type': 'way', 'id': wid, 'version': e['version'], 'timestamp': e['timestamp'],
            'tags': e.get('tags', {}), 'geometry': [{'lat': p['lat'], 'lon': p['lon']} for p in g],
            'unal': {'code': code, 'name': name, 'group': group, 'estimated': est,
                     'footprintSource': ('OSM landuse=construction (contorno de obra)' if est
                                         else 'OSM building=' + e['tags'].get('building', '?')),
                     'vertices': len(g) - (1 if g[0] == g[-1] else 0),
                     'center': [lon, lat], **where(lon, lat), 'note': note},
        })
    pend = []
    for p in PENDING:
        e = els.get(('way', p['osmId']))
        rec = dict(p)
        if e:
            g = e['geometry']
            lon, lat = centroid(g[:-1] if g[0] == g[-1] else g)
            rec.update({'center': [lon, lat], 'tags': e.get('tags', {}), **where(lon, lat)})
        pend.append(rec)

    json.dump({
        'source': 'Overpass API (overpass-api.de), OSM base ' + stamp + '. Cache: tools/.osm-cache/'
                  + ', '.join(sorted(QUERIES)) + '.',
        'copyright': '(c) OpenStreetMap contributors, ODbL',
        'campusPolygon': {'osm': f'relation {UNAL_REL} "{rel["tags"].get("name")}" (amenity=university)',
                          'rings_lonlat': [[[round(a, 7), round(b, 7)] for a, b in r] for r in unal_rings]},
        'elements': out,
        'pending': pend,
    }, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('modernos:', len(out), 'pending:', len(pend), '->', os.path.relpath(OUT, ROOT))
    for e in out:
        u = e['unal']
        print(f"  {u['code']:5s} w{e['id']:<11d} v{u['vertices']:<4d} unal={u['insideUnal']!s:5s} "
              f"prep={u['insidePrep']!s:5s} est={u['estimated']!s:5s} {u['name']}")
    for p in pend:
        print(f"  PEND {p['name']}: unal={p.get('insideUnal')} d={p.get('distUnal_m')} m — {p['status']}")


if __name__ == '__main__':
    main()
