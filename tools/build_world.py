#!/usr/bin/env python3
"""Build data/world.json (local metres) for the UNAL Bogota simulator.

Deterministic and re-runnable:  python3 tools/build_world.py

Inputs (read only):
  data/buildings.json, data/roads.json, data/green.json   (prep_data.py output)
  osm-campus-buildings.json        raw OSM: tags (ref, name...) + the 9 relations
                                   that prep_data.py skipped
  data/osm-extra-buildings.json    OSM buildings missing from the original
                                   extract (tools/fetch_osm_extra.py)
  edificios-oficiales.md           official numbered list ("SOMOS CAMPUS" map)
  data/osm-modernos.json           modern buildings missing from that list (303 NEA, 564,
                                   614, 632, 561D-I, 500A-P), tools/fetch_osm_modernos.py

Outputs:
  data/world.json, data/world-report.md

Projection (same function must be used in src/ JS):
  KX = 111320 * cos(lat0 in radians), KZ = 110574
  x = (lon - lon0) * KX        (+x east)
  z = -(lat - lat0) * KZ       (+z south)
  Stored as integer decimetres: round(v * 10).

Map data (c) OpenStreetMap contributors, ODbL.
"""
import json
import math
import os
import re
import statistics
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def P(*a):
    return os.path.join(ROOT, *a)


# --------------------------------------------------------------------------
# constants shared with prep_data.py (copied, prep_data.py runs on import)
# --------------------------------------------------------------------------
CAMPUS = [(-74.0875, 4.6458), (-74.0760, 4.6452), (-74.0755, 4.6400), (-74.0770, 4.6348),
          (-74.0830, 4.6340), (-74.0885, 4.6360), (-74.0890, 4.6410)]
BUFFER_M = 200.0


def height_for(tags):
    """Same rule as prep_data.py (used for buildings that are not in data/buildings.json)."""
    if 'height' in tags:
        try:
            return float(str(tags['height']).replace('m', ''))
        except ValueError:
            pass
    if 'building:levels' in tags:
        try:
            return float(tags['building:levels']) * 3.2
        except ValueError:
            pass
    b = tags.get('building')
    if b == 'university':
        return 12.0
    if b in ('apartments', 'residential', 'house'):
        return 15.0
    if b in ('church', 'stadium'):
        return 18.0
    if b == 'greenhouse':
        return 5.0
    if b == 'warehouse':
        return 7.0
    if b == 'roof':
        return 4.0
    return 9.0


# 8 landmarks of DESIGN.md: code -> expected OSM centroid [lon, lat]
LANDMARKS = {
    '102': (-74.083261, 4.635342), '104': (-74.082265, 4.635742),
    '310': (-74.080869, 4.63734), '317': (-74.0809, 4.634667),
    '401': (-74.082891, 4.637212), '413': (-74.083355, 4.639718),
    '761': (-74.087066, 4.638882), '103': (-74.082837, 4.634586),
}

EXCLUDED_CODE = '861'
EXCLUDED = [{'code': '861', 'name': 'Edificio Uriel Gutiérrez',
             'reason': 'Excluido por decisión de Camilo (2026-12-02)'}]

# Porterías. Six of them are OSM gate nodes whose UNAL ref / name / position
# match the map label; Hemeroteca and ICA come from the map georeference
# (see MAP_PIX) snapped to the nearest OSM barrier=gate node.
GATES = [
    {'name': 'Portería Calle 53', 'lat': 4.6435132, 'lon': -74.0832997,
     'source': 'nodo OSM 1862274823 (barrier=gate, ref=901)', 'confidence': 'high'},
    {'name': 'Portería Carrera 45', 'lat': 4.6392804, 'lon': -74.0887775,
     'source': 'nodo OSM 1862274815 (barrier=lift_gate, ref=700)', 'confidence': 'high'},
    {'name': 'Portería Carrera 30', 'lat': 4.6349028, 'lon': -74.0802424,
     'source': 'nodo OSM 1862274813 "Portería Calle 45 (603)"; el mapa la llama Portería Carrera 30', 'confidence': 'high'},
    {'name': 'Portería Capilla', 'lat': 4.6334692, 'lon': -74.0806982,
     'source': 'nodo OSM 469478123 (barrier=gate, ref=253, vehicular); etiqueta "Portería Capilla" superior del mapa',
     'confidence': 'high'},
    {'name': 'Portería Capilla (peatonal)', 'lat': 4.6326835, 'lon': -74.0824172,
     'source': 'nodo OSM 1862274812 (barrier=gate, ref=252); etiqueta "Portería Capilla" inferior del mapa',
     'confidence': 'medium'},
    {'name': 'Portería Calle 26', 'lat': 4.6324770, 'lon': -74.0839447,
     'source': 'nodo OSM 1862259652 (barrier=gate, entrance=main, ref=235) junto a "Portería Peatonal Calle 26" (way 746412965)',
     'confidence': 'high'},
    {'name': 'Portería Hemeroteca', 'lat': 4.6360606, 'lon': -74.0913998,
     'source': 'georreferencia del mapa (4.63594, -74.09084), ajustada ~63 m al nodo OSM 2477225562 (barrier=gate) más cercano',
     'confidence': 'low'},
    {'name': 'Portería ICA', 'lat': 4.6344155, 'lon': -74.0882992,
     'source': 'georreferencia del mapa (4.63440, -74.08828), ajustada ~3 m al nodo OSM 2477213172 (barrier=gate)',
     'confidence': 'medium'},
]

# Pixel position of the number labels on page 1 of the "SOMOS CAMPUS" map
# (Scribd document 742073841, page image 904x1297 px, read by eye on zoomed
# crops). Used only to (a) check that every OSM-coded building sits where the
# map puts its number and (b) place codes that have no OSM footprint.
MAP_PIX = {
    '426': (483, 167), '425': (560, 186), '438': (455, 222), '436': (458, 243), '434': (500, 247),
    '435': (461, 262), '433': (475, 287), '431': (500, 302), '437': (428, 286), '421': (590, 251),
    '615': (662, 350), '413': (509, 383), '407': (607, 390), '411': (568, 412), '409': (637, 413),
    '412': (546, 442), '406': (593, 443), '408': (681, 438), '610': (773, 440), '453': (512, 467),
    '405': (664, 474), '404': (619, 489), '310': (726, 483), '608': (782, 466), '606': (814, 516),
    '454': (449, 523), '451': (527, 525), '401': (591, 535), '476': (426, 585), '471': (522, 626),
    '452': (490, 562), '450': (532, 562), '301': (653, 591), '314': (777, 572), '305': (737, 617),
    '104': (667, 629), '102': (614, 674), '101': (669, 668), '317': (793, 683), '201': (577, 690),
    '228': (500, 709), '103': (660, 714), '205': (591, 735), '207': (641, 755), '217': (659, 803),
    '251': (796, 801), '212': (537, 791), '214': (600, 801), '225': (416, 829), '224': (495, 845),
    '210': (482, 769), '503': (459, 741), '481': (456, 665), '480': (463, 644), '473': (462, 625),
    '477': (443, 613), '507': (387, 641), '501': (415, 671), '238': (675, 849), '239': (672, 867),
    '229': (576, 852), '230': (563, 868), '231': (581, 868), '701': (345, 379), '731': (290, 400),
    '761': (272, 517), '862': (66, 471), '561': (245, 595), '561B': (266, 606), '571': (71, 762),
    '500': (331, 716), '905': (369, 78),
    # lettered sub-buildings (OSM refs, not in the official list): extra control points
    '500B': (248, 784), '500A': (285, 728), '500D': (311, 764), '500C': (300, 746), '500H': (232, 687),
    '561A': (266, 621), '561C': (248, 615), '561D': (254, 636), '561G': (275, 640), '561E': (245, 653),
    '561F': (265, 652), '561H': (283, 659), '561I': (227, 663),
}
# Pixel rectangles (x0, y0, x1, y1) of codes WITHOUT OSM footprint, as drawn on the map.
MAP_RECT = {
    '561B': (256, 603, 280, 612),
}
# Codes that cannot be placed from the map with confidence (no footprint created).
PENDING_NOTES = {
    '431': 'El mapa pone la etiqueta 431 sobre la huella que OSM etiqueta ref=434 "IPARM" '
           '(relación 3006262, a 2 m de la posición georreferenciada del 431); OSM no tiene otra huella. '
           'No se puede separar 431/434 con confianza: la huella queda como 434 y el 431 queda pendiente.',
    '921-928': 'Hospital Universitario Nacional: está en el recuadro "Campus Santa Rosa" del mapa, '
               'fuera de la Ciudad Universitaria. No se modela en este mundo.',
}


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
def strip_accents(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')


def norm(s):
    s = strip_accents(s or '').lower()
    s = re.sub(r'\([^)]*\)', ' ', s)                       # "(413)", "(A, B, C)", "(Ciencias Humanas)"
    s = re.sub(r'[-–,.:]', ' ', s)
    for w in ('nuevo edificio de', 'facultad de', 'edificio', 'universidad nacional de colombia'):
        s = s.replace(w, ' ')
    s = re.sub(r'\bun\b', ' ', s)
    return ' '.join(s.split())


def parse_official():
    out = []
    for line in open(P('edificios-oficiales.md'), encoding='utf-8'):
        m = re.match(r'- (\d{3}[A-C]?(?:-\d{3})?) — (.+)$', line.strip())
        if m:
            out.append((m.group(1), m.group(2).strip()))
    return out


def expand(code):
    if '-' in code:
        a, b = code.split('-')
        return [str(i) for i in range(int(a), int(b) + 1)]
    return [code]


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


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


def poly_dist(x, y, poly):
    if point_in_poly(x, y, poly):
        return 0.0
    return min(seg_dist(x, y, *poly[i], *poly[(i + 1) % len(poly)]) for i in range(len(poly)))


def signed_area(r):
    return sum(r[i][0] * r[(i + 1) % len(r)][1] - r[(i + 1) % len(r)][0] * r[i][1] for i in range(len(r))) / 2


def area_centroid(r):
    a = signed_area(r)
    if abs(a) < 1e-9:
        return (sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r))
    cx = cy = 0.0
    for i in range(len(r)):
        x0, y0 = r[i]
        x1, y1 = r[(i + 1) % len(r)]
        f = x0 * y1 - x1 * y0
        cx += (x0 + x1) * f
        cy += (y0 + y1) * f
    return (cx / (6 * a), cy / (6 * a))


def stitch(ways):
    """Join open member ways (lists of (lon,lat)) into closed rings."""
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
                elif w[-1] == cur[0]:
                    cur = w[:-1] + cur
                elif w[0] == cur[0]:
                    cur = w[::-1][:-1] + cur
                else:
                    continue
                ways.pop(i)
                changed = True
                break
        if cur[0] == cur[-1]:
            cur = cur[:-1]
        if len(cur) >= 3:
            rings.append(cur)
    return rings


# --------------------------------------------------------------------------
# terrain: one analytic function, identical on CPU and GPU
# --------------------------------------------------------------------------
TERRAIN = {
    'kind': 'analytic',
    'formula': 'h(x,z) = A1*sin(2*PI*x/L1)*cos(2*PI*z/L2) + A2*sin(2*PI*(DX*x + DZ*z)/L3)',
    'glsl': 'float h = A1*sin(6.283185307*x/L1)*cos(6.283185307*z/L2) + A2*sin(6.283185307*(DX*x + DZ*z)/L3);',
    'params': {'A1': 0.9, 'L1': 760.0, 'L2': 620.0, 'A2': 0.6, 'L3': 1100.0, 'DX': 0.6, 'DZ': 0.8},
    'units': 'x, z, h in metres (local frame). h(0,0) = 0 at the origin (Plaza Central). |h| <= A1 + A2 = 1.5 m.',
    'note': 'Synthetic gentle relief (no DEM used). The real campus is nearly flat; replace with a DEM grid later.',
}


def terrain_h(x, z, p=TERRAIN['params']):
    t = 2 * math.pi
    return (p['A1'] * math.sin(t * x / p['L1']) * math.cos(t * z / p['L2'])
            + p['A2'] * math.sin(t * (p['DX'] * x + p['DZ'] * z) / p['L3']))


def level_pad(ring):
    """Median terrain height along the outline, sampled every <= 2 m."""
    hs = []
    for i in range(len(ring)):
        (x0, z0), (x1, z1) = ring[i], ring[(i + 1) % len(ring)]
        n = max(1, int(math.ceil(math.hypot(x1 - x0, z1 - z0) / 2.0)))
        for k in range(n):
            t = k / n
            hs.append(terrain_h(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t))
    return statistics.median(hs)


# --------------------------------------------------------------------------
def main():
    buildings_prep = json.load(open(P('data', 'buildings.json'), encoding='utf-8'))
    roads = json.load(open(P('data', 'roads.json'), encoding='utf-8'))
    green = json.load(open(P('data', 'green.json'), encoding='utf-8'))
    raw = json.load(open(P('osm-campus-buildings.json'), encoding='utf-8'))['elements']
    extra_path = P('data', 'osm-extra-buildings.json')
    extra = json.load(open(extra_path, encoding='utf-8'))['elements'] if os.path.exists(extra_path) else []
    official = parse_official()
    off_name = dict(official)
    alias = {}                                  # '230' -> '229-231'
    for c, _ in official:
        for x in expand(c):
            alias[x] = c
    # Phase 1c: modern buildings (edificios-modernos.md). Matched by OSM way id, not by ref.
    mod_path = P('data', 'osm-modernos.json')
    modernos = json.load(open(mod_path, encoding='utf-8')) if os.path.exists(mod_path) else {'elements': [], 'pending': []}
    mod_by_id = {}
    for e in modernos['elements']:
        u = e['unal']
        assert u['code'] not in alias, u['code']
        off_name[u['code']] = u['name']
        alias[u['code']] = u['code']
        mod_by_id[f"w{e['id']}"] = e

    # ---------------- origin ----------------
    plaza = next(r for r in roads if r['name'] == 'Plaza Santander')
    pts = plaza['pts'][:-1] if plaza['pts'][0] == plaza['pts'][-1] else plaza['pts']
    lon0, lat0 = area_centroid([tuple(p) for p in pts])
    KX = 111320 * math.cos(math.radians(lat0))
    KZ = 110574

    def proj(lon, lat):
        return ((lon - lon0) * KX, -(lat - lat0) * KZ)

    def unproj(x, z):
        return (lon0 + x / KX, lat0 - z / KZ)

    def dm(v):
        return int(round(v * 10))

    campus_xy = [proj(*p) for p in CAMPUS]
    origin_checks = {
        'inside_campus_polygon': point_in_poly(0, 0, campus_xy),
        'dist_to_campus_polygon_centroid_m': round(math.hypot(*area_centroid(campus_xy)), 1),
        'dist_to_landmark_centroid_m': round(math.hypot(
            *[sum(v) / 8 for v in zip(*[proj(*c) for c in LANDMARKS.values()])]), 1),
    }

    def in_buffer(x, z):
        return poly_dist(x, z, campus_xy) <= BUFFER_M

    # ---------------- collect footprints ----------------
    raw_by_key = {}
    for e in raw:
        if e['type'] != 'way' or not e.get('geometry'):
            continue
        g = [[round(p['lon'], 6), round(p['lat'], 6)] for p in e['geometry']]
        if g[0] == g[-1]:
            g = g[:-1]
        raw_by_key[json.dumps(g)] = e

    cand = []   # dicts: id, tags, outer [(lon,lat)], holes, h, src

    for b in buildings_prep:
        e = raw_by_key.get(json.dumps(b['pts']))
        tags = e.get('tags', {}) if e else {'name': b['name'], 'building': b['type']}
        cand.append({'id': f"w{e['id']}" if e else None, 'tags': tags,
                     'outer': [tuple(p) for p in b['pts']], 'holes': [], 'h': b['height'],
                     'src': 'data/buildings.json'})
    unjoined = sum(1 for c in cand if c['id'] is None)

    def add_relation(e, src):
        outer = stitch([[(p['lon'], p['lat']) for p in m['geometry']]
                        for m in e['members'] if m.get('role') == 'outer' and m.get('geometry')])
        inner = stitch([[(p['lon'], p['lat']) for p in m['geometry']]
                        for m in e['members'] if m.get('role') == 'inner' and m.get('geometry')])
        for k, ring in enumerate(outer):
            holes = [h for h in inner if point_in_poly(*h[0], ring)]
            cand.append({'id': f"r{e['id']}" + (f'-{k}' if len(outer) > 1 else ''),
                         'tags': e.get('tags', {}), 'outer': ring, 'holes': holes,
                         'h': round(height_for(e.get('tags', {})), 1), 'src': src})

    for e in raw:
        if e['type'] == 'relation':
            add_relation(e, 'osm-campus-buildings.json (relation)')
    stadium_areas = []
    for e in extra:
        t = e.get('tags', {})
        if e['type'] == 'relation':
            add_relation(e, 'data/osm-extra-buildings.json')
            continue
        ring = [(p['lon'], p['lat']) for p in e['geometry']]
        if ring[0] == ring[-1]:
            ring = ring[:-1]
        if 'building' not in t:
            if t.get('leisure') == 'stadium':
                stadium_areas.append({'id': f"w{e['id']}", 'tags': t, 'outer': ring})
            continue
        cand.append({'id': f"w{e['id']}", 'tags': t, 'outer': ring, 'holes': [],
                     'h': round(height_for(t), 1), 'src': 'data/osm-extra-buildings.json'})

    # 303 Bloque A: OSM only has the construction outline (landuse=construction), so it is
    # added as an estimated footprint. Height from the photos (4 floors x 3.2 m).
    have_ids = {c['id'] for c in cand}
    for wid, e in sorted(mod_by_id.items()):
        if e['unal']['estimated'] and wid not in have_ids:
            ring = [(p['lon'], p['lat']) for p in e['geometry']]
            if ring[0] == ring[-1]:
                ring = ring[:-1]
            cand.append({'id': f"est-{e['unal']['code']}", 'osmWay': wid, 'tags': {'building': 'university'},
                         'outer': ring, 'holes': [], 'h': 12.8, 'src': 'data/osm-modernos.json (estimated)',
                         'estimated': True})

    for c in cand:
        c['xy'] = [proj(*p) for p in c['outer']]
        c['cxy'] = area_centroid(c['xy'])

    # ---------------- 861 exclusion (by tag and by location) ----------------
    uriel_rings = [c['xy'] for c in cand
                   if c['tags'].get('ref') == EXCLUDED_CODE or 'uriel' in norm(c['tags'].get('name'))]
    excluded_log = []
    keep = []
    for c in cand:
        t = c['tags']
        by_tag = t.get('ref') == EXCLUDED_CODE or 'uriel' in norm(t.get('name')) \
            or '(861)' in (t.get('name') or '')
        by_loc = any(point_in_poly(*c['cxy'], r) or
                     sum(point_in_poly(x, z, r) for x, z in c['xy']) > len(c['xy']) / 2
                     for r in uriel_rings)
        if by_tag or by_loc:
            excluded_log.append({'id': c['id'], 'src': c['src'], 'why': 'tag' if by_tag else 'location',
                                 'c': [round(v, 1) for v in c['cxy']]})
            continue
        keep.append(c)
    cand = keep
    uriel_in_prep = [b for b in buildings_prep if 'uriel' in norm(b['name'])]

    # ---------------- codes ----------------
    for c in cand:
        t = c['tags']
        c['code'] = None
        c['codeSource'] = None
        ref = t.get('ref')
        m = re.search(r'\((\d{3}[A-Z]?)\)', t.get('name') or '')
        if ref in alias:
            c['code'], c['codeSource'] = ref, 'osm-ref'
        elif not ref and m and m.group(1) in alias:
            c['code'], c['codeSource'] = m.group(1), 'osm-name-number'
    taken = {c['code'] for c in cand if c['code']}
    taken_groups = {alias[x] for x in taken}
    name_collisions = []
    official_norm = {}
    for code, name in official:
        official_norm.setdefault(norm(name), code)
    for c in cand:
        if c['code']:
            continue
        t = c['tags']
        for key in ('name', 'official_name', 'alt_name'):
            n = norm(t.get(key))
            if n and n in official_norm:
                code = official_norm[n]
                if code in taken_groups:
                    name_collisions.append((c['id'], t.get('name'), code))
                    break
                c['code'], c['codeSource'] = code, 'name-match'
                taken_groups.add(code)
                break
    # Estadio Alfonso Lopez (731): OSM has the stadium as leisure=stadium ref=731;
    # its grandstands are building=stadium ways inside it, without ref.
    for s in stadium_areas:
        if s['tags'].get('ref') == '731':
            sxy = [proj(*p) for p in s['outer']]
            for c in cand:
                if not c['code'] and c['tags'].get('building') == 'stadium' and point_in_poly(*c['cxy'], sxy):
                    c['code'], c['codeSource'] = '731', f"inside OSM {s['id']} leisure=stadium ref=731"

    # Phase 1c: modern codes, by OSM way id (data/osm-modernos.json).
    mod_assigned = []
    for c in cand:
        e = mod_by_id.get(c.get('osmWay') or c['id'])
        if e and not c['code']:
            c['code'], c['codeSource'] = e['unal']['code'], 'osm-modernos'
            mod_assigned.append(c['code'])
    taken |= set(mod_assigned)

    # ---------------- map georeference (QA + estimates) ----------------
    ctrl = {}
    for c in cand:
        r = c['tags'].get('ref')
        if r in MAP_PIX:
            ctrl.setdefault(r, []).append(c['cxy'])
    for c in cand:
        if c['code'] in ('571', '862') and c['code'] not in ctrl:
            ctrl[c['code']] = [c['cxy']]
    ctrl = {k: v[0] for k, v in ctrl.items() if len(v) == 1 and k in MAP_PIX}

    def solve3(rows, vals):
        # least squares for v = a*px + b*py + c (normal equations, 3x3)
        S = [[0.0] * 3 for _ in range(3)]
        R = [0.0] * 3
        for r, v in zip(rows, vals):
            for i in range(3):
                R[i] += r[i] * v
                for j in range(3):
                    S[i][j] += r[i] * r[j]
        # Gaussian elimination
        M = [S[i] + [R[i]] for i in range(3)]
        for i in range(3):
            piv = max(range(i, 3), key=lambda k: abs(M[k][i]))
            M[i], M[piv] = M[piv], M[i]
            for k in range(3):
                if k != i:
                    f = M[k][i] / M[i][i]
                    M[k] = [a - f * b for a, b in zip(M[k], M[i])]
        return [M[i][3] / M[i][i] for i in range(3)]

    def fit(keys):
        rows = [(MAP_PIX[k][0], MAP_PIX[k][1], 1.0) for k in keys]
        ax = solve3(rows, [ctrl[k][0] for k in keys])
        az = solve3(rows, [ctrl[k][1] for k in keys])
        return lambda px, py: (ax[0] * px + ax[1] * py + ax[2], az[0] * px + az[1] * py + az[2])

    ctrl_keys = sorted(ctrl)
    global_fit = fit(ctrl_keys)

    def local_fit(px, py, exclude=None, k=8):
        ks = sorted((q for q in ctrl_keys if q != exclude),
                    key=lambda q: (math.hypot(MAP_PIX[q][0] - px, MAP_PIX[q][1] - py), q))[:k]
        return fit(ks)

    georef_resid = []
    for k in ctrl_keys:
        gx, gz = global_fit(*MAP_PIX[k])
        lx, lz = local_fit(*MAP_PIX[k], exclude=k)(*MAP_PIX[k])
        georef_resid.append((k, math.hypot(gx - ctrl[k][0], gz - ctrl[k][1]),
                             math.hypot(lx - ctrl[k][0], lz - ctrl[k][1])))

    estimated_log = []
    pending = []
    for code, rect in MAP_RECT.items():
        if code in taken or alias.get(code, code) in taken_groups:
            continue
        f = local_fit(*MAP_PIX[code])
        x0, y0, x1, y1 = rect
        ring = [f(x0, y0), f(x1, y0), f(x1, y1), f(x0, y1)]
        cx, cz = area_centroid(ring)
        hits = [c for c in cand if point_in_poly(cx, cz, c['xy'])
                or any(point_in_poly(x, z, c['xy']) for x, z in ring)
                or any(point_in_poly(x, z, ring) for x, z in c['xy'])]
        if hits:
            pending.append((code, off_name.get(code, ''),
                            'La huella estimada desde el mapa (%.0f x %.0f m en [%.0f, %.0f]) se superpone con '
                            'huellas OSM existentes: %s. En el mapa la "%s" parece ser parte de esa barra de '
                            'edificios; no se crea una caja encima.' % (
                                math.dist(ring[0], ring[1]), math.dist(ring[1], ring[2]), cx, cz,
                                ', '.join(f"{h['id']} {h['tags'].get('name') or ''}".strip() for h in hits),
                                code[-1])))
            continue
        cand.append({'id': f'est-{code}', 'tags': {'building': 'university'}, 'outer': None, 'holes': [],
                     'xy': ring, 'cxy': (cx, cz), 'h': 9.0, 'src': 'map estimate',
                     'code': code, 'codeSource': 'map-position', 'estimated': True})
        estimated_log.append((code, off_name.get(code, ''), ring))

    # ---------------- assemble buildings ----------------
    out_b = []
    dropped_outside = 0
    for c in cand:
        x, z = c['cxy']
        if not (in_buffer(x, z) or c['code']):
            dropped_outside += 1
            continue
        t = c['tags']
        code = c['code']
        osm_name = t.get('name')
        if code:
            name = off_name[alias[code]]
        else:
            name = osm_name
        if c['id'].startswith('r13419386'):
            name = 'Estación Universidad Nacional (TransMilenio)'
        ring = list(c['xy'])
        if signed_area(ring) < 0:
            ring.reverse()                      # outer rings: positive signed area in (x, z)
        rec = {'id': c['id'], 'code': code, 'name': name, 'h': c['h'],
               'estimated': bool(c.get('estimated')),
               'c': [dm(x), dm(z)], 'pts': [[dm(px), dm(pz)] for px, pz in ring],
               'pad': round(level_pad(ring), 2), 'type': t.get('building')}
        if osm_name and osm_name != name:
            rec['osmName'] = osm_name
        if t.get('ref') and t.get('ref') != code:
            rec['osmRef'] = t['ref']
        if code:
            rec['codeSource'] = c['codeSource']
        if c.get('osmWay'):
            rec['osmWay'] = c['osmWay']
        if c['holes']:
            hs = []
            for h in c['holes']:
                hxy = [proj(*p) for p in h]
                if signed_area(hxy) > 0:
                    hxy.reverse()
                hs.append([[dm(px), dm(pz)] for px, pz in hxy])
            rec['holes'] = hs
        out_b.append(rec)
    out_b.sort(key=lambda b: (b['code'] is None, b['code'] or '', b['name'] or '\uffff', b['id']))

    # ---------------- bounds ----------------
    bx = [p[0] for p in campus_xy]
    bz = [p[1] for p in campus_xy]
    minx, maxx = min(bx) - BUFFER_M, max(bx) + BUFFER_M
    minz, maxz = min(bz) - BUFFER_M, max(bz) + BUFFER_M
    for b in out_b:
        if b['code']:
            for px, pz in b['pts']:
                minx, maxx = min(minx, px / 10 - 20), max(maxx, px / 10 + 20)
                minz, maxz = min(minz, pz / 10 - 20), max(maxz, pz / 10 + 20)
    wlon, nlat = unproj(minx, minz)
    elon, slat = unproj(maxx, maxz)

    def inb(x, z):
        return minx <= x <= maxx and minz <= z <= maxz

    # ---------------- roads (clipped to bounds) ----------------
    out_r = []
    for r in roads:
        xy = [proj(*p) for p in r['pts']]
        run = []
        for i, p in enumerate(xy):
            if inb(*p) or (i + 1 < len(xy) and inb(*xy[i + 1])) or (i > 0 and inb(*xy[i - 1])):
                run.append(p)
            else:
                if len(run) >= 2:
                    out_r.append({'name': r['name'], 'hw': r['hw'], 'pts': [[dm(a), dm(b)] for a, b in run]})
                run = []
        if len(run) >= 2:
            out_r.append({'name': r['name'], 'hw': r['hw'], 'pts': [[dm(a), dm(b)] for a, b in run]})

    # ---------------- green (+ stadium area) ----------------
    out_g = []
    for g in green:
        xy = [proj(*p) for p in g['pts']]
        if any(inb(*p) for p in xy):
            if signed_area(xy) < 0:
                xy.reverse()
            out_g.append({'name': g['name'], 'kind': g['kind'], 'pts': [[dm(a), dm(b)] for a, b in xy]})
    for s in stadium_areas:
        xy = [proj(*p) for p in s['outer']]
        if any(inb(*p) for p in xy):
            if signed_area(xy) < 0:
                xy.reverse()
            nm = 'Estadio Alfonso López' if s['tags'].get('ref') == '731' else s['tags'].get('name')
            rec = {'name': nm, 'kind': 'stadium', 'pts': [[dm(a), dm(b)] for a, b in xy]}
            if s['tags'].get('ref') in alias:
                rec['code'] = s['tags']['ref']
            out_g.append(rec)

    # ---------------- plazas ----------------
    plazas = []
    for nm in ('Plaza Santander', 'Plaza de la Esfera', 'Plaza Lenin', 'Plaza de Ingeniería', 'Plaza CyT'):
        r = next(r for r in roads if r['name'] == nm)
        xy = [proj(*p) for p in r['pts']]
        if xy[0] == xy[-1]:
            xy = xy[:-1]
        cx, cz = area_centroid(xy)
        rec = {'name': nm, 'c': [dm(cx), dm(cz)], 'kind': 'plaza', 'challenge': True,
               'source': 'OSM highway=pedestrian area (data/roads.json)'}
        if nm == 'Plaza Santander':
            rec['aka'] = ['Plaza Central', 'Plaza Che']
        plazas.append(rec)
    for nm in ('La Playita', 'Jardín de Freud', 'El Jaguar', 'Humboldt', 'Parque Rafael Nuñez'):
        g = next(g for g in green if g['name'] == nm)
        cx, cz = area_centroid([proj(*p) for p in g['pts']])
        plazas.append({'name': 'Parque Rafael Núñez' if nm == 'Parque Rafael Nuñez' else nm,
                       'c': [dm(cx), dm(cz)], 'kind': 'green', 'challenge': False,
                       'source': f'OSM {g["kind"]} (data/green.json)'})
    com = next(b for b in out_b if b['name'] == 'Comedor Central')
    plazas.append({'name': 'Comedor Central', 'c': com['c'], 'kind': 'building', 'challenge': False,
                   'source': f'OSM building {com["id"]}'})

    # ---------------- gates, transmilenio, anillo ----------------
    gates = []
    for g in GATES:
        x, z = proj(g['lon'], g['lat'])
        gates.append({'name': g['name'], 'c': [dm(x), dm(z)], 'source': g['source'],
                      'confidence': g['confidence']})
    tx = [p for c in cand if c['id'].startswith('r13419386') for p in c['xy']]
    tmc = (sum(p[0] for p in tx) / len(tx), sum(p[1] for p in tx) / len(tx))
    transmilenio = {'name': 'Universidad Nacional', 'line': 'Troncal NQS (Av. Carrera 30)',
                    'c': [dm(tmc[0]), dm(tmc[1])], 'source': 'OSM relation 13419386 (amenity=bus_station)'}
    segs = [[tuple(p) for p in r['pts']] for r in roads if r['name'] == 'Anillo Vial']
    ring = segs.pop(0)
    while segs:
        for i, s in enumerate(segs):
            if s[0] == ring[-1]:
                ring += s[1:]
            elif s[-1] == ring[-1]:
                ring += s[::-1][1:]
            else:
                continue
            segs.pop(i)
            break
        else:
            break
    closed = ring[0] == ring[-1]
    axy = [proj(*p) for p in ring]
    anillo = {'name': 'Anillo Vial', 'closed': closed,
              'length_m': round(sum(math.dist(axy[i], axy[i + 1]) for i in range(len(axy) - 1)), 1),
              'pts': [[dm(a), dm(b)] for a, b in axy], 'source': '3 OSM ways named "Anillo Vial" (data/roads.json)'}

    # ---------------- landmark verification ----------------
    lm_check = []
    for code, (lon, lat) in LANDMARKS.items():
        bs = [b for b in out_b if b['code'] == code]
        prep = [b for b in buildings_prep if b['c'] == [lon, lat]]
        ok = len(bs) == 1 and len(prep) == 1
        d = None
        if ok:
            ex, ez = proj(lon, lat)
            vp = bs[0]['pts']     # data/buildings.json 'c' is the vertex mean of the outline
            d = math.hypot(sum(q[0] for q in vp) / len(vp) / 10 - ex, sum(q[1] for q in vp) / len(vp) / 10 - ez)
            ok = d < 0.5
        lm_check.append((code, bs[0]['name'] if bs else None, bs[0]['id'] if bs else None, d, ok))

    # ---------------- world.json ----------------
    mod_by_codes = {e['unal']['code'] for e in modernos['elements']}
    counts = {
        'buildings': len(out_b),
        'buildings_with_code': sum(1 for b in out_b if b['code']),
        'buildings_estimated': sum(1 for b in out_b if b['estimated']),
        'buildings_named': sum(1 for b in out_b if b['name']),
        'official_codes_in_list': len(official),
        'official_codes_with_footprint': len({alias[b['code']] for b in out_b if b['code'] and b['code'] not in mod_by_codes}),
        'modern_codes': len(mod_by_codes),
        'modern_codes_with_footprint': len({b['code'] for b in out_b if b['code'] in mod_by_codes}),
        'roads': len(out_r), 'green': len(out_g), 'plazas': len(plazas), 'gates': len(gates),
    }
    world = {
        'meta': {
            'origin': {'lat': round(lat0, 7), 'lon': round(lon0, 7)},
            'originName': 'Plaza Santander (Plaza Central / Plaza Che)',
            'projection': {'kind': 'equirectangular', 'KX': round(KX, 4), 'KZ': KZ,
                           'x': '(lon - lon0) * KX', 'z': '-(lat - lat0) * KZ',
                           'axes': '+x east, +z south, +y up'},
            'units': 'c, pts, holes and all [x,z] points: integer decimetres (metres*10). h, pad: metres.',
            'bounds': {'south': round(slat, 6), 'west': round(wlon, 6), 'north': round(nlat, 6),
                       'east': round(elon, 6), 'minX': dm(minx), 'maxX': dm(maxx),
                       'minZ': dm(minz), 'maxZ': dm(maxz),
                       'rule': 'bbox of prep_data.py campus polygon + 200 m, grown to cover every '
                               'building with an official code (+20 m)'},
            'campusPolygon': [[dm(x), dm(z)] for x, z in campus_xy],
            'generatedBy': 'tools/build_world.py',
            'sources': ['data/buildings.json', 'data/roads.json', 'data/green.json',
                        'osm-campus-buildings.json', 'data/osm-extra-buildings.json', 'edificios-oficiales.md',
                        'data/osm-modernos.json', 'edificios-modernos.md'],
            'attribution': '(c) OpenStreetMap contributors, ODbL — https://www.openstreetmap.org/copyright',
            'counts': counts,
            'heights': 'h is estimated (prep_data.py rule: OSM height, levels*3.2, or by building type)',
        },
        'buildings': out_b,
        'roads': out_r,
        'green': out_g,
        'plazas': plazas,
        'gates': gates,
        'transmilenio': transmilenio,
        'anillo': anillo,
        'terrain': TERRAIN,
        'excluded': EXCLUDED,
    }
    with open(P('data', 'world.json'), 'w', encoding='utf-8') as f:
        json.dump(world, f, ensure_ascii=False, separators=(',', ':'))

    # ---------------- report ----------------
    L = []
    w = L.append
    w('# world.json — informe de verificación\n')
    w('Generado por `tools/build_world.py` (determinista). Datos (c) OpenStreetMap contributors, ODbL.\n')
    w('## Conteos\n')
    for k, v in counts.items():
        w(f'- {k}: {v}')
    w(f'- huellas de data/buildings.json: {len(buildings_prep)} (sin unir a su elemento OSM crudo: {unjoined})')
    w(f'- huellas descartadas por estar a más de {BUFFER_M:.0f} m del polígono del campus (sin código): {dropped_outside}')
    w(f'- tamaño de data/world.json: {os.path.getsize(P("data", "world.json")) // 1024} KB\n')

    w('## Origen y proyección\n')
    w(f'- Origen: centroide (de área) del polígono peatonal OSM "Plaza Santander" en data/roads.json: '
      f'lat {lat0:.7f}, lon {lon0:.7f}.')
    w(f'- Dentro del polígono del campus: {origin_checks["inside_campus_polygon"]}. Distancia al centroide '
      f'del polígono del campus: {origin_checks["dist_to_campus_polygon_centroid_m"]} m. Distancia al '
      f'centroide de los 8 landmarks: {origin_checks["dist_to_landmark_centroid_m"]} m. El polígono de '
      f'prep_data.py incluye manzanas al este de la Av. Carrera 30 y al norte de la Calle 53, por eso su '
      f'centroide queda al noreste; el origen queda a {origin_checks["dist_to_landmark_centroid_m"]} m del '
      f'centro de los landmarks, así que se usa la Plaza Santander.')
    w('- Proyección equirectangular (la misma va en `src/`):\n')
    w('```js')
    w(f'const LAT0 = {lat0:.7f}, LON0 = {lon0:.7f};')
    w('const KX = 111320 * Math.cos(LAT0 * Math.PI / 180);  // m por grado de longitud')
    w('const KZ = 110574;                                    // m por grado de latitud')
    w('function proj(lat, lon) { return [(lon - LON0) * KX, -(lat - LAT0) * KZ]; } // +x este, +z sur')
    w('function unproj(x, z) { return [LAT0 - z / KZ, LON0 + x / KX]; }')
    w('// world.json guarda [x, z] como enteros en decímetros: metros = v / 10')
    w('```\n')
    w(f'- KX = {KX:.4f}, KZ = {KZ}.')
    w(f'- Bounds: S {slat:.6f}, W {wlon:.6f}, N {nlat:.6f}, E {elon:.6f} '
      f'(local x {minx:.0f}..{maxx:.0f} m, z {minz:.0f}..{maxz:.0f} m; '
      f'{maxx - minx:.0f} x {maxz - minz:.0f} m). Regla: bbox del polígono de prep_data.py + 200 m, '
      f'ampliado para cubrir todo edificio con código oficial (+20 m). Edificios: centroide a ≤ 200 m del '
      f'polígono, o con código oficial. Vías y zonas verdes recortadas al bbox.\n')

    w('## Terreno\n')
    w(f'- `{TERRAIN["formula"]}`')
    w(f'- Parámetros: `{json.dumps(TERRAIN["params"])}`')
    w(f'- GLSL: `{TERRAIN["glsl"]}`')
    w('- h(0,0) = 0 (Plaza Central). |h| ≤ 1.5 m. Pendiente máx ≈ 2π·(0.9/620 + 0.6/1100) ≈ 1.3 %.')
    hs = [b['pad'] for b in out_b]
    w(f'- `pad` = mediana de h en el contorno muestreado cada ≤ 2 m. Rango de pad: {min(hs):.2f} .. {max(hs):.2f} m.')
    w('- Relieve sintético: no hay DEM en el paquete (pendiente).\n')

    w('## Los 8 landmarks\n')
    w('| código | nombre en world.json | id OSM | dist. media de vértices vs. coordenada esperada | ok |')
    w('|---|---|---|---|---|')
    for code, name, bid, d, ok in lm_check:
        w(f'| {code} | {name} | {bid} | {"" if d is None else f"{d:.2f} m"} | {"sí" if ok else "NO"} |')
    w('\n(`c` en world.json es el centroide de área; la comparación usa la media de vértices, que es lo que guarda data/buildings.json.)\n')

    w('## Códigos oficiales emparejados con huella\n')
    w('| código | nombre oficial | huella(s) | nombre OSM | cómo |')
    w('|---|---|---|---|---|')
    by_code = {}
    for b in out_b:
        if b['code']:
            by_code.setdefault(alias[b['code']], []).append(b)
    for code, name in official:
        if code in by_code:
            bs = by_code[code]
            w(f'| {code} | {name} | {", ".join(b["id"] + ("" if b["code"] == code else f" ({b["code"]})") for b in bs)} | '
              f'{"; ".join(sorted({b.get("osmName") or b["name"] for b in bs}))} | '
              f'{", ".join(sorted({b["codeSource"] for b in bs}))} |')
    w('')
    w('## Códigos oficiales sin huella OSM\n')
    w('### Estimados desde el mapa (estimated: true)\n')
    if estimated_log:
        for code, name, ring in estimated_log:
            w(f'- {code} {name}: rectángulo {math.dist(ring[0], ring[1]):.0f} x {math.dist(ring[1], ring[2]):.0f} m '
              f'en [{area_centroid(ring)[0]:.0f}, {area_centroid(ring)[1]:.0f}]')
    else:
        w('- Ninguno. El único candidato (561B) cae sobre huellas OSM existentes; ver pendientes.')
    w('\n### Pendientes (no están en world.json)\n')
    pend_codes = set()
    for code, name, why in pending:
        w(f'- **{code} {name}**: {why}')
        pend_codes.add(code)
    for code, name in official:
        if code in by_code or code in pend_codes or code == EXCLUDED_CODE:
            continue
        why = PENDING_NOTES.get(code, 'Sin huella OSM y sin posición fiable en el mapa.')
        w(f'- **{code} {name}**: {why}')
    w('')
    w('## Edificios modernos (Fase 1c, edificios-modernos.md)\n')
    w('Huellas de `data/osm-modernos.json` (tools/fetch_osm_modernos.py, Overpass). Código y nombre por id '
      'de way OSM (`codeSource: osm-modernos`). "UNAL" = dentro de la relación OSM 10307846 (campus real); '
      '"prep" = dentro del polígono de prep_data.py.\n')
    w('| código | nombre | id | lon, lat (centro) | vértices | UNAL | prep | huella | estimado | h (m) |')
    w('|---|---|---|---|---|---|---|---|---|---|')
    out_by_code = {b['code']: b for b in out_b if b['code']}
    for e in modernos['elements']:
        u = e['unal']
        b = out_by_code.get(u['code'])
        w(f"| {u['code']} | {u['name']} | {b['id'] if b else '—'} | {u['center'][0]}, {u['center'][1]} | "
          f"{u['vertices']} | {'sí' if u['insideUnal'] else 'no'} | {'sí' if u['insidePrep'] else 'no'} | "
          f"{u['footprintSource']} | {'sí' if u['estimated'] else 'no'} | {b['h'] if b else '—'} |")
    notes = [(e['unal']['code'], e['unal']['note']) for e in modernos['elements'] if e['unal']['note']]
    w('')
    for code, note in notes:
        w(f'- {code}: {note}')
    w('\n### Por verificar (de edificios-modernos.md): resultado\n')
    for p in modernos.get('pending', []):
        loc = (f" Dentro del polígono UNAL: {'sí' if p.get('insideUnal') else 'no'}"
               + ('' if p.get('insideUnal') else f" ({p.get('distUnal_m')} m fuera)") + '.') if 'insideUnal' in p else ''
        w(f"- **{p['name']}** (way {p['osmId']}) — {p['status']}. {p['finding']}{loc}")
    w('')
    w('## Nombre OSM distinto del nombre oficial (se usa el oficial; el OSM queda en `osmName`)\n')
    w('Revisar con Camilo los casos marcados ⚠ (el número OSM/mapa y el nombre de la lista no coinciden):\n')
    warn = {'217', '230', '408', '409', '610'}
    for b in out_b:
        if b['code'] and b.get('osmName'):
            flag = ' ⚠' if b['code'] in warn else ''
            w(f'- {b["code"]}{flag}: "{b["osmName"]}" → "{b["name"]}"')
    w('\nNotas ⚠: 408/409 — OSM tiene "Laboratorio de Hidráulica" con ref 408 y "Laboratorio de Ensayos '
      'Hidráulicos" con ref 409, al revés que la lista; las posiciones del mapa coinciden con los ref de OSM, '
      'así que manda el ref. 610 — el mapa pone 610 donde OSM tiene "Facultad de Derecho, Ciencias Políticas y '
      'Sociales" (ref 610), pero la lista dice IGAC (el IGAC de OSM tiene ref 621). 217 — OSM "Edificio '
      'Francisco de Paula Santander", lista "Diseño Gráfico". 230 — OSM "Banco Popular" con ref 230 (bloque '
      '229-231 Lenguas Extranjeras).\n')
    if name_collisions:
        w('## Nombre que coincide con un código ya asignado (queda sin código)\n')
        for bid, nm, code in name_collisions:
            w(f'- {bid} "{nm}" ≈ {code} {off_name[code]} — el {code} ya tiene huella por ref OSM')
        w('')
    w('## Edificios OSM con nombre sin código oficial (code: null, nombre OSM)\n')
    nocode = [b for b in out_b if not b['code'] and b['name']]
    w(f'{len(nocode)} edificios. Los que tienen ref OSM (subcódigos de la sede que no están en la lista) '
      f'van primero.\n')
    for b in sorted(nocode, key=lambda b: (not b.get('osmRef'), b['name'])):
        w(f'- {b["name"]}' + (f' (ref OSM {b["osmRef"]})' if b.get('osmRef') else '') + f' — {b["id"]}')
    w('')
    w('## Estado del 861 (Edificio Uriel Gutiérrez)\n')
    w(f'- En data/buildings.json: {"NO está" if not uriel_in_prep else "SÍ está (" + str(len(uriel_in_prep)) + ")"}.')
    w(f'- Huellas OSM del 861 identificadas (por ref=861 / nombre) y excluidas: '
      + ', '.join(f'{e["id"]} ({e["why"]}, [{e["c"][0]:.0f}, {e["c"][1]:.0f}] m)' for e in excluded_log)
      + '. Ambas vienen de data/osm-extra-buildings.json (way 24265938 = edificio, way 1068011193 = cubierta).')
    w('- Búsqueda por ubicación: ninguna otra huella tiene su centroide o la mayoría de sus vértices dentro '
      'de esas dos huellas.' if all(e['why'] == 'tag' for e in excluded_log)
      else '- Búsqueda por ubicación: ver lista arriba (why=location).')
    w('- En world.json el 861 solo aparece en `excluded`. Verificación grep al final de la bitácora.\n')
    w('## Georreferencia del mapa SOMOS CAMPUS (control de calidad)\n')
    gr = sorted(georef_resid, key=lambda r: -r[2])
    loo = sorted(r[2] for r in georef_resid)
    w(f'- {len(ctrl_keys)} puntos de control (etiquetas numeradas del mapa con huella OSM de ese código). '
      f'Ajuste afín global: RMS {math.sqrt(sum(r[1] ** 2 for r in georef_resid) / len(georef_resid)):.1f} m. '
      f'Ajuste local (8 vecinos, dejando fuera el punto): mediana {statistics.median(loo):.1f} m, '
      f'p90 {loo[int(len(loo) * 0.9)]:.1f} m.')
    w('- Códigos cuya huella OSM está a > 60 m de donde el mapa pone su número (en el borde del mapa la georreferencia extrapola; la huella OSM manda): '
      + (', '.join(f'{k} ({d:.0f} m)' for k, _, d in gr if d > 60) or 'ninguno') + '.')
    w('- El mapa es esquemático: las estimaciones desde él tienen error típico de 10–30 m.\n')
    w('## Porterías\n')
    for g in GATES:
        w(f'- {g["name"]}: lat {g["lat"]}, lon {g["lon"]} — {g["source"]} (confianza: {g["confidence"]})')
    w('')
    w('## Otros\n')
    w(f'- TransMilenio Universidad Nacional: {transmilenio["source"]}, c = {transmilenio["c"]} dm.')
    w(f'- Anillo Vial: cerrado = {closed}, {anillo["length_m"]} m, {len(axy)} puntos.')
    w('- Estadio Alfonso López (731): área leisure=stadium en `green` (kind "stadium"); sus dos graderías '
      '(building=stadium) llevan code 731.')
    with open(P('data', 'world-report.md'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(L) + '\n')

    print(json.dumps(counts))
    print('origin', lat0, lon0, origin_checks)
    print('landmarks ok:', all(r[4] for r in lm_check), [(r[0], r[1], r[3] and round(r[3], 2)) for r in lm_check])
    print('excluded 861:', excluded_log)
    print('pending:', [p[0] for p in pending])
    print('modernos coded:', len(mod_assigned), sorted(mod_assigned))


if __name__ == '__main__':
    main()
