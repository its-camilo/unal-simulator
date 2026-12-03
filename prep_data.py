import json

# Campus polygon (lon, lat) - Ciudad Universitaria, Bogota (approximate)
CAMPUS = [(-74.0875,4.6458),(-74.0760,4.6452),(-74.0755,4.6400),(-74.0770,4.6348),
          (-74.0830,4.6340),(-74.0885,4.6360),(-74.0890,4.6410)]

def inside(lon, lat, poly=CAMPUS):
    x, y = lon, lat
    n = len(poly); j = n - 1; c = False
    for i in range(n):
        xi, yi = poly[i]; xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi) + xi):
            c = not c
        j = i
    return c

def centroid(geom):
    pts = [(g['lon'], g['lat']) for g in geom]
    if pts[0] == pts[-1]: pts = pts[:-1]
    return (sum(p[0] for p in pts)/len(pts), sum(p[1] for p in pts)/len(pts))

def height_for(tags):
    if 'height' in tags:
        try: return float(str(tags['height']).replace('m',''))
        except: pass
    if 'building:levels' in tags:
        try: return float(tags['building:levels']) * 3.2
        except: pass
    b = tags.get('building')
    if b == 'university': return 12.0
    if b in ('apartments','residential','house'): return 15.0
    if b in ('church','stadium'): return 18.0
    if b == 'greenhouse': return 5.0
    if b == 'warehouse': return 7.0
    if b == 'roof': return 4.0
    return 9.0

# --- buildings ---
src = json.load(open('osm-campus-buildings.json'))
blds = []
for e in src['elements']:
    g = e.get('geometry')
    if not g or len(g) < 4: continue
    t = e.get('tags', {})
    cx, cy = centroid(g)
    pts = [[round(p['lon'],6), round(p['lat'],6)] for p in g]
    if pts[0] == pts[-1]: pts = pts[:-1]
    blds.append({
        'name': t.get('name'),
        'type': t.get('building'),
        'height': round(height_for(t),1),
        'levels': int(t['building:levels']) if t.get('building:levels','').isdigit() else None,
        'inside': inside(cx, cy),
        'c': [round(cx,6), round(cy,6)],
        'pts': pts,
    })
blds.sort(key=lambda b: (not b['inside'], b['name'] or ''))
json.dump(blds, open('data/buildings.json','w'))
print('buildings:', len(blds), '| inside campus:', sum(1 for b in blds if b['inside']),
      '| named inside:', sum(1 for b in blds if b['inside'] and b['name']))

# --- roads ---
src = json.load(open('osm-roads.json'))
roads = []
for e in src['elements']:
    g = e.get('geometry')
    if not g or len(g) < 2: continue
    t = e.get('tags', {})
    roads.append({'name': t.get('name'), 'hw': t.get('highway'),
                  'pts': [[round(p['lon'],6), round(p['lat'],6)] for p in g]})
json.dump(roads, open('data/roads.json','w'))
print('roads:', len(roads))

# --- green ---
src = json.load(open('osm-campus-green.json'))
green = []
for e in src['elements']:
    g = e.get('geometry')
    if not g or len(g) < 4: continue
    t = e.get('tags', {})
    pts = [[round(p['lon'],6), round(p['lat'],6)] for p in g]
    if pts[0] == pts[-1]: pts = pts[:-1]
    green.append({'name': t.get('name'), 'kind': t.get('leisure') or t.get('landuse') or t.get('natural'),
                  'pts': pts})
json.dump(green, open('data/green.json','w'))
print('green:', len(green))
import os
for f in ('data/buildings.json','data/roads.json','data/green.json'):
    print(f, os.path.getsize(f)//1024, 'KB')
