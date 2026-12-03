#!/usr/bin/env python3
"""Fetch the OSM buildings that are missing from osm-campus-buildings.json.

The original extract (osm-campus-buildings.json, bbox S=4.6340) leaves out the
southern strip of the campus (Calle 26: 207, 212, 214, 217, 224, 225, 229-231,
238, 239, 251...), the western strip (Hemeroteca 571, Camilo Torres 862) and
some buildings inside the campus (e.g. the grandstands of the Estadio Alfonso
Lopez 731). This script downloads the same area from the OSM API 0.6 `/map`
endpoint, keeps ONLY building=* and leisure=stadium elements that are NOT
already in osm-campus-buildings.json, and writes data/osm-extra-buildings.json
in the same Overpass-like layout (`geometry` lists of {lat, lon}).

The raw responses are cached in tools/.osm-cache/ so re-running is offline and
deterministic. Delete that folder to refresh from OSM.

Data (c) OpenStreetMap contributors, ODbL.
"""
import glob
import json
import os
import time
import urllib.request
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'tools', '.osm-cache')
OUT = os.path.join(ROOT, 'data', 'osm-extra-buildings.json')
UA = 'unal-simulator-build/0.1 (offline bake, one-off)'

# (west, south, east, north). Main box = campus polygon of prep_data.py + ~200 m.
MAIN = (-74.0908, 4.6322, -74.0737, 4.6476)
TILES = [
    (-74.0908, 4.6322, -74.0822, 4.6399),
    (-74.0822, 4.6322, -74.0737, 4.6399),
    (-74.0908, 4.6399, -74.0822, 4.6476),
    (-74.0822, 4.6399, -74.0737, 4.6476),
    # strips just outside MAIN, so named campus buildings on the edge
    # (Hemeroteca 571, Unidad Camilo Torres 862, Uriel Gutierrez 861) are known
    (-74.0925, 4.6310, -74.0785, 4.6342),
    (-74.0925, 4.6340, -74.0893, 4.6440),
]


def fetch():
    os.makedirs(CACHE, exist_ok=True)
    for i, (w, s, e, n) in enumerate(TILES):
        path = os.path.join(CACHE, f'tile{i}.xml')
        if os.path.exists(path):
            continue
        url = f'https://api.openstreetmap.org/api/0.6/map?bbox={w},{s},{e},{n}'
        req = urllib.request.Request(url, headers={'User-Agent': UA})
        with urllib.request.urlopen(req, timeout=180) as r, open(path, 'wb') as f:
            f.write(r.read())
        time.sleep(2)


def main():
    fetch()
    have = {(e['type'], e['id']) for e in
            json.load(open(os.path.join(ROOT, 'osm-campus-buildings.json')))['elements']}
    nodes, ways, rels = {}, {}, {}
    for f in sorted(glob.glob(os.path.join(CACHE, 'tile*.xml'))):
        r = ET.parse(f).getroot()
        for n in r.findall('node'):
            nodes[n.get('id')] = (float(n.get('lat')), float(n.get('lon')))
        for w in r.findall('way'):
            ways[int(w.get('id'))] = ([nd.get('ref') for nd in w.findall('nd')],
                                      {t.get('k'): t.get('v') for t in w.findall('tag')})
        for rl in r.findall('relation'):
            rels[int(rl.get('id'))] = ([(m.get('type'), int(m.get('ref')), m.get('role'))
                                        for m in rl.findall('member')],
                                       {t.get('k'): t.get('v') for t in rl.findall('tag')})

    def wanted(t):
        return 'building' in t or t.get('leisure') == 'stadium'

    def keep(g, t):
        la = sum(p['lat'] for p in g) / len(g)
        lo = sum(p['lon'] for p in g) / len(g)
        inside = MAIN[1] <= la <= MAIN[3] and MAIN[0] <= lo <= MAIN[2]
        return inside or bool(t.get('name') or t.get('ref'))

    def geom(nds):
        return [{'lat': nodes[n][0], 'lon': nodes[n][1]} for n in nds]

    out = []
    for wid, (nds, t) in ways.items():
        if not wanted(t) or ('way', wid) in have or any(n not in nodes for n in nds):
            continue
        g = geom(nds)
        if keep(g, t):
            out.append({'type': 'way', 'id': wid, 'tags': t, 'geometry': g})
    for rid, (mem, t) in rels.items():
        if not wanted(t) or ('relation', rid) in have:
            continue
        ms = [{'type': 'way', 'ref': ref, 'role': role, 'geometry': geom(ways[ref][0])}
              for ty, ref, role in mem
              if ty == 'way' and ref in ways and all(n in nodes for n in ways[ref][0])]
        if ms and keep([p for m in ms for p in m['geometry']], t):
            out.append({'type': 'relation', 'id': rid, 'tags': t, 'members': ms})
    out.sort(key=lambda e: (e['type'], e['id']))
    json.dump({
        'source': 'OpenStreetMap API 0.6 /map, tiles ' + '; '.join(','.join(map(str, b)) for b in TILES)
                  + '. Downloaded 2026-12-02. Only building=* and leisure=stadium elements not in '
                    'osm-campus-buildings.json; centroid inside the main box, or named/ref-tagged.',
        'copyright': '(c) OpenStreetMap contributors, ODbL',
        'elements': out,
    }, open(OUT, 'w'), ensure_ascii=False)
    print('extra elements:', len(out))


if __name__ == '__main__':
    main()
