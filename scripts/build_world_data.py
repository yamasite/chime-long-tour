# -*- coding: utf-8 -*-
import json, math, os, random, base64, re, html, urllib.request, subprocess, concurrent.futures, hashlib

RES = '/Users/wanglu/chimelong-3d-guide/research'
OUT_DATA = '/Users/wanglu/chimelong-3d-guide/public/data'
OUT_PHOTOS = '/Users/wanglu/chimelong-3d-guide/public/assets/photos'
OUT_MAPS = '/Users/wanglu/chimelong-3d-guide/public/assets/maps'
os.makedirs(OUT_DATA, exist_ok=True)
os.makedirs(OUT_PHOTOS, exist_ok=True)
os.makedirs(OUT_MAPS, exist_ok=True)
os.chdir(RES)

LAT0, LON0 = 23.004, 113.318
M_LAT = 111132.0
M_LON = 111320.0 * math.cos(math.radians(LAT0))

def to_m(lon, lat):
    return [(round((lon - LON0) * M_LON, 1)), round((LAT0 - lat) * M_LAT, 1)]

def to_ll(x, z):
    return (round(LON0 + x / M_LON, 6), round(LAT0 - z / M_LAT, 6))

# Load OSM
nodes, ways = {}, {}
for f in ['osm_west.json', 'osm_east.json', 'osm_birds_ways.json']:
    for e in json.load(open(f))['elements']:
        if e['type'] == 'node': nodes[e['id']] = e
        elif e['type'] == 'way': ways[e['id']] = e
for e in json.load(open('osm_pois.json'))['elements']:
    if e['type'] == 'node': nodes[e['id']] = e

named_centers = {}
named_elems = json.load(open('all_named_resort.json'))['elements']
for e in named_elems:
    n = e.get('tags', {}).get('name')
    if not n: continue
    lat = e.get('lat', e.get('center', {}).get('lat'))
    lon = e.get('lon', e.get('center', {}).get('lon'))
    if lat and lon:
        named_centers.setdefault(n, []).append((lat, lon, e.get('tags', {}), e['type'], e['id']))

def osm_latlon(name, nth=0):
    arr = named_centers.get(name, [])
    if not arr: raise KeyError('OSM missing ' + name)
    return arr[nth][0], arr[nth][1]

# OSM park polygons (lon/lat & meters)
park_way_ids = {'paradise': 292110019, 'water': 297262698, 'safari': 297264709, 'birds': 440314443, 'circus': 560924902}
park_ll = {}
park_m = {}
for k, wid in park_way_ids.items():
    w = ways[wid]
    ll = [(nodes[n]['lon'], nodes[n]['lat']) for n in w['nodes'] if n in nodes]
    if ll[0] == ll[-1]: ll = ll[:-1]
    park_ll[k] = ll
    park_m[k] = [to_m(lon, lat) for lon, lat in ll]

def pip_xy(x, y, poly):
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]; xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside

def ring_area_m(pts):
    a = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]; x2, y2 = pts[(i+1)%n]
        a += x1*y2 - x2*y1
    return abs(a) * 0.5

def dist_to_seg(px, py, x1, y1, x2, y2):
    dx, dy = x2-x1, y2-y1
    l2 = dx*dx + dy*dy
    if l2 < 1e-9: return math.hypot(px-x1, py-y1)
    t = max(0.0, min(1.0, ((px-x1)*dx + (py-y1)*dy) / l2))
    return math.hypot(px - (x1 + t*dx), py - (y1 + t*dy))

def simplify_pts(pts, tol=0.8):
    # Douglas-Peucker
    if len(pts) < 3: return pts
    def dp(p):
        if len(p) <= 2: return p
        x1, y1 = p[0]; x2, y2 = p[-1]
        dmax, idx = 0, 0
        for i in range(1, len(p)-1):
            d = dist_to_seg(p[i][0], p[i][1], x1, y1, x2, y2)
            if d > dmax: dmax, idx = d, i
        if dmax > tol:
            return dp(p[:idx+1])[:-1] + dp(p[idx:])
        return [p[0], p[-1]]
    closed = (pts[0] == pts[-1])
    if closed:
        # simple subsample for closed rings if small
        out = []
        last = None
        for p in pts:
            if last is None or math.hypot(p[0]-last[0], p[1]-last[1]) >= tol:
                out.append(p); last = p
        if len(out) > 3: return out
        return pts[:-1]
    return dp(pts)

# Bboxes in meters to limit scope
# Main: lon 113.303..113.332, lat 22.992..23.017 ; Birds: lon 113.266..113.277, lat 23.024..23.034
MAIN_B = (*to_m(113.302, 23.017), *to_m(113.332, 22.992))
def in_scope_m(x, z, margin=0):
    x0, z0, x1, z1 = MAIN_B[0], MAIN_B[1], MAIN_B[2], MAIN_B[3]
    # note to_m returns x, z where z decreases with lat -> first lat higher gives smaller z
    zmin, zmax = min(z0, z1), max(z0, z1)
    xmin, xmax = min(x0, x1), max(x0, x1)
    if (xmin-margin <= x <= xmax+margin) and (zmin-margin <= z <= zmax+margin):
        return True
    bx0, bz0 = to_m(113.2655, 23.0345)
    bx1, bz1 = to_m(113.2775, 23.0240)
    return (min(bx0,bx1)-margin <= x <= max(bx0,bx1)+margin and min(bz0,bz1)-margin <= z <= max(bz0,bz1)+margin)

# 1. Roads & paths
roads = []
walk_way_polylines = []  # meters, for snapping & tree avoidance
for wid, w in ways.items():
    t = w.get('tags', {})
    hw = t.get('highway')
    if not hw: continue
    pts_raw = [nodes[n] for n in w.get('nodes', []) if n in nodes]
    if len(pts_raw) < 2: continue
    pts = [to_m(p['lon'], p['lat']) for p in pts_raw]
    if not any(in_scope_m(x, z, 120) for x, z in pts): continue
    if t.get('tunnel') == 'yes' and hw in ('motorway','trunk','primary','subway'):
        continue  # don't draw underground expressways/subways on surface
    if hw in ('motorway', 'motorway_link', 'trunk'):
        kind, width = 0, 16
    elif hw in ('primary', 'primary_link', 'secondary', 'secondary_link', 'trunk_link'):
        kind, width = 1, 12
    elif hw in ('tertiary', 'tertiary_link'):
        kind, width = 1, 9
    elif hw in ('residential', 'unclassified', 'living_street', 'service'):
        kind, width = 2, 6
    else:
        kind, width = 3, 3.5
    pts_s = simplify_pts(pts, 1.2)
    r = {'p': [[round(x), round(z)] for x, z in pts_s], 'k': kind, 'w': width}
    nm = t.get('name')
    if nm and kind <= 1 and not nm.startswith('广州地铁'):
        r['n'] = nm
    roads.append(r)
    if kind >= 2:
        walk_way_polylines.append(pts)

# Add interior park service/unclassified ways into walk polylines (only walkable kinds)
for w in ways.values():
    t = w.get('tags', {})
    if t.get('highway') in ('footway','pedestrian','path','service','residential','unclassified') and t.get('area') != 'yes':
        pts = [to_m(nodes[n]['lon'], nodes[n]['lat']) for n in w.get('nodes', []) if n in nodes]
        if len(pts) >= 2:
            walk_way_polylines.append(pts)

# 2. Waters & pools
waters = []
water_polys_m = []
for wid, w in ways.items():
    t = w.get('tags', {})
    is_water = (t.get('natural') == 'water' or ('water' in t and t.get('waterway') is None) or t.get('leisure') == 'swimming_pool')
    if not is_water or 'highway' in t: continue
    nids = w.get('nodes', [])
    if len(nids) < 4 or nids[0] != nids[-1]: continue
    pts = [to_m(nodes[n]['lon'], nodes[n]['lat']) for n in nids[:-1] if n in nodes]
    if len(pts) < 3: continue
    cx = sum(p[0] for p in pts)/len(pts); cz = sum(p[1] for p in pts)/len(pts)
    if not in_scope_m(cx, cz, 100): continue
    area = ring_area_m(pts)
    if area < 25: continue
    pts_s = simplify_pts(pts + [pts[0]], 0.8)[:-1]
    r = {'p': [[round(x,1), round(z,1)] for x, z in pts_s]}
    if t.get('name'): r['n'] = t['name']
    if t.get('leisure') == 'swimming_pool': r['pool'] = 1
    waters.append(r)
    water_polys_m.append(pts)

# 3. Green areas
green = []
green_polys_m = []
for wid, w in ways.items():
    t = w.get('tags', {})
    gkind = None
    if t.get('natural') in ('wood', 'scrub'): gkind = 'forest'
    elif t.get('landuse') in ('forest', 'meadow', 'grass'): gkind = 'grass'
    elif t.get('leisure') in ('park', 'garden'): gkind = 'park'
    if not gkind: continue
    nids = w.get('nodes', [])
    if len(nids) < 4 or nids[0] != nids[-1]: continue
    pts = [to_m(nodes[n]['lon'], nodes[n]['lat']) for n in nids[:-1] if n in nodes]
    if len(pts) < 3: continue
    cx = sum(p[0] for p in pts)/len(pts); cz = sum(p[1] for p in pts)/len(pts)
    if not in_scope_m(cx, cz, 100): continue
    area = ring_area_m(pts)
    if area < 80: continue
    pts_s = simplify_pts(pts + [pts[0]], 1.0)[:-1]
    r = {'p': [[round(x,1), round(z,1)] for x, z in pts_s], 'g': gkind}
    if t.get('name'): r['n'] = t['name']
    green.append(r)
    green_polys_m.append((pts, gkind))

# 4. Parking
parking = []
parking_polys_m = []
for wid, w in ways.items():
    t = w.get('tags', {})
    if t.get('amenity') != 'parking': continue
    nids = w.get('nodes', [])
    if len(nids) < 4 or nids[0] != nids[-1]: continue
    pts = [to_m(nodes[n]['lon'], nodes[n]['lat']) for n in nids[:-1] if n in nodes]
    if len(pts) < 3: continue
    cx = sum(p[0] for p in pts)/len(pts); cz = sum(p[1] for p in pts)/len(pts)
    if not in_scope_m(cx, cz, 150): continue
    # exclude parking inside safari small train (amenity parking near 小火车停车场 is outside gate fine)
    parking.append({'p': [[round(x), round(z)] for x, z in simplify_pts(pts, 1.0)], 'n': t.get('name', '')})
    parking_polys_m.append((pts, t.get('name', '')))

# 5. Coaster & cable & rail polylines
coaster_osm, cable_osm, rail_osm, safari_drive_osm = [], [], [], []
for wid, w in ways.items():
    t = w.get('tags', {})
    pts = [to_m(nodes[n]['lon'], nodes[n]['lat']) for n in w.get('nodes', []) if n in nodes]
    if len(pts) < 2: continue
    cx = sum(p[0] for p in pts)/len(pts); cz = sum(p[1] for p in pts)/len(pts)
    if t.get('attraction') == 'roller_coaster' or t.get('roller_coaster') == 'track':
        coaster_osm.append({'p': [[round(x,1), round(z,1)] for x, z in pts], 'n': t.get('name', ''), 'id': wid})
    if t.get('aerialway'):
        cable_osm.append([[round(x,1), round(z,1)] for x, z in pts])
    if t.get('railway') and t.get('railway') not in ('platform', 'station', 'subway'):
        if in_scope_m(cx, cz, 200):
            rail_osm.append([[round(x,1), round(z,1)] for x, z in pts])
    if w.get('id') in (265153425, 265153420, 717928265, 1023934255) or t.get('name') in ('小火车', '野生动物世界自驾车'):
        safari_drive_osm.append({'id': wid, 'p': [[round(x,1), round(z,1)] for x, z in pts], 'n': t.get('name','')})

# Hero landmark exclusion circles (in meters) so generic extruded buildings don't overlap our custom Blender GLBs
def llm(lat, lon): return to_m(lon, lat)
hero_exclusions = []
def add_excl(lat, lon, r):
    x, z = llm(lat, lon)
    hero_exclusions.append((x, z, r))

add_excl(23.005993, 113.325804, 72)   # 大马戏 dome
add_excl(23.004072, 113.322259, 85)   # 长隆酒店
add_excl(23.008529, 113.326349, 70)   # 熊猫酒店
add_excl(23.012052, 113.305343, 45)   # 香江酒店
add_excl(23.00195, 113.3261, 40)      # 火箭过山车
add_excl(23.003756, 113.326958, 40)   # 马戏过山车
add_excl(23.002926, 113.323958, 35)   # 弹射过山车
add_excl(23.001116, 113.323655, 32)   # 超级激流
add_excl(23.000559, 113.32386, 24)    # 大摆锤
add_excl(23.000842, 113.325144, 22)   # 自由落体
add_excl(23.002571, 113.324157, 22)   # 超级海盗船
add_excl(23.0005, 113.3224, 45)       # 垂直过山车区域
add_excl(23.00165, 113.32475, 20)     # 梦幻转马
add_excl(23.00125, 113.32495, 18)     # 摩天轮

# 6. Buildings extrusion data
buildings = []
building_polys_for_block = []
COLOR_KIND_MAP = {
    'hotel': 1, 'apartments': 2, 'residential': 2, 'commercial': 3, 'mall': 3, 'retail': 3,
    'theatre': 4, 'cinema': 4, 'restaurant': 5, 'cafe': 5, 'fast_food': 5, 'public': 6,
    'train_station': 7, 'station': 7, 'school': 8, 'kindergarten': 8, 'church': 9
}
for wid, w in ways.items():
    t = w.get('tags', {})
    b = t.get('building')
    if not b or b == 'construction' or b == 'no': continue
    nids = w.get('nodes', [])
    if len(nids) < 4 or nids[0] != nids[-1]: continue
    pts = [to_m(nodes[n]['lon'], nodes[n]['lat']) for n in nids[:-1] if n in nodes]
    if len(pts) < 3: continue
    area = ring_area_m(pts)
    if area < 24: continue
    cx = sum(p[0] for p in pts)/len(pts); cz = sum(p[1] for p in pts)/len(pts)
    if not in_scope_m(cx, cz, 50): continue
    # skip overlaps with hero landmarks
    skip = False
    for ex, ez, er in hero_exclusions:
        if math.hypot(cx - ex, cz - ez) < er:
            skip = True; break
    if skip: continue
    nm = t.get('name', '')
    # height
    h = None
    try:
        if 'height' in t: h = float(str(t['height']).replace('m','').strip())
    except Exception: pass
    if h is None:
        try:
            lv = float(t.get('building:levels', 0))
            if lv > 0: h = lv * 3.1
        except Exception: pass
    amen = t.get('amenity', '')
    tour = t.get('tourism', '')
    shop = t.get('shop', '')
    if h is None:
        if tour == 'hotel' or b == 'hotel': h = 36.0
        elif amen in ('cinema','theatre'): h = 11.0
        elif amen in ('restaurant','fast_food','cafe') or shop: h = 7.5
        elif b in ('mall','commercial','retail','department_store'): h = 18.0
        elif b in ('apartments','residential','dormitory'): h = 26.0
        elif amen == 'train_station' or b == 'train_station': h = 15.0
        else:
            # deterministic pseudo-random 6..13
            h = 6.0 + (wid % 7) * 1.1
    h = min(max(h, 4.0), 120.0)
    kind = 0
    for key, kval in COLOR_KIND_MAP.items():
        if b == key or amen == key or tour == key or shop == key:
            kind = kval; break
    if tour == 'hotel': kind = 1
    pts_s = simplify_pts(pts + [pts[0]], 0.6)[:-1]
    if len(pts_s) < 3: continue
    bd = {'p': [[round(x,1), round(z,1)] for x, z in pts_s], 'h': round(h, 1), 'c': kind}
    if nm: bd['n'] = nm
    buildings.append(bd)
    if area >= 70:
        building_polys_for_block.append(pts)

# 7. Walkability grid (cell = 6m)
CELL = 6.0
GX0, GZ0 = -6300.0, -3700.0
GX1, GZ1 = 1800.0, 2000.0
NX = int((GX1 - GX0) / CELL)
NZ = int((GZ1 - GZ0) / CELL)
grid = bytearray([1]) * 0  # placeholder
walk_arr = [1] * (NX * NZ)  # 1 = walkable, 0 = blocked

# spatial hash for building & water polys
def bbox_of(poly):
    xs = [p[0] for p in poly]; zs = [p[1] for p in poly]
    return min(xs), min(zs), max(xs), max(zs)

block_polys = []
for pts in water_polys_m:
    block_polys.append((pts, bbox_of(pts)))
for pts in building_polys_for_block:
    if ring_area_m(pts) >= 45:
        block_polys.append((pts, bbox_of(pts)))

# bucket index by 60m tiles
BUCKET = 60.0
buckets = {}
for idx, (poly, bb) in enumerate(block_polys):
    x0, z0, x1, z1 = bb
    for bx in range(int(math.floor((x0-GX0)/BUCKET)), int(math.floor((x1-GX0)/BUCKET))+1):
        for bz in range(int(math.floor((z0-GZ0)/BUCKET)), int(math.floor((z1-GZ0)/BUCKET))+1):
            buckets.setdefault((bx, bz), []).append(idx)

for gz in range(NZ):
    cz = GZ0 + (gz + 0.5) * CELL
    for gx in range(NX):
        cx = GX0 + (gx + 0.5) * CELL
        bkey = (int(math.floor((cx-GX0)/BUCKET)), int(math.floor((cz-GZ0)/BUCKET)))
        cand = buckets.get(bkey)
        if not cand: continue
        for idx in cand:
            poly, bb = block_polys[idx]
            if cx < bb[0] or cx > bb[2] or cz < bb[1] or cz > bb[3]: continue
            if pip_xy(cx, cz, poly):
                walk_arr[gz * NX + gx] = 0
                break

# pack bits (1=walkable) -> base64
bits = bytearray((NX * NZ + 7) // 8)
for i, v in enumerate(walk_arr):
    if v:
        bits[i >> 3] |= (1 << (i & 7))
grid_b64 = base64.b64encode(bytes(bits)).decode('ascii')

def is_walkable_xy(x, z):
    gx = int((x - GX0) / CELL)
    gz = int((z - GZ0) / CELL)
    if gx < 0 or gz < 0 or gx >= NX or gz >= NZ: return False
    return walk_arr[gz * NX + gx] == 1

def nearest_walkable(x, z, max_r=90):
    if is_walkable_xy(x, z): return (round(x,1), round(z,1))
    for r in range(6, max_r+1, 4):
        for ang in range(0, 360, 20):
            rad = math.radians(ang)
            nx, nz = x + r*math.cos(rad), z + r*math.sin(rad)
            if is_walkable_xy(nx, nz):
                return (round(nx,1), round(nz,1))
    return (round(x,1), round(z,1))

# Helper: nearest point on walk polylines (for placing approximate POIs on real paths)
walk_segments = []
for poly in walk_way_polylines:
    for i in range(len(poly)-1):
        x1, z1 = poly[i]; x2, z2 = poly[i+1]
        cx, cz = (x1+x2)/2, (z1+z2)/2
        walk_segments.append((x1, z1, x2, z2, cx, cz))

def snap_to_walk(lat, lon, max_dist=60):
    x, z = to_m(lon, lat)
    best = None; bestd = max_dist
    for x1, z1, x2, z2, cx, cz in walk_segments:
        if abs(cx - x) > max_dist + 20 or abs(cz - z) > max_dist + 20: continue
        dx, dz = x2-x1, z2-z1
        l2 = dx*dx + dz*dz
        t = max(0.0, min(1.0, ((x-x1)*dx + (z-z1)*dz)/l2)) if l2 > 0 else 0.0
        px, pz = x1 + t*dx, z1 + t*dz
        d = math.hypot(px - x, pz - z)
        if d < bestd and is_walkable_xy(px, pz):
            bestd = d; best = (px, pz)
    if best:
        return round(best[0],1), round(best[1],1)
    return nearest_walkable(x, z, 50)

# POI positioning helper -> returns (x, z, spawnX, spawnZ, approxFlag)
poi_pos_records = {}
def place_poi(pid, lat, lon, mode='exact'):
    if mode == 'snap':
        x, z = snap_to_walk(lat, lon, 65)
        approx = True
    else:
        x, z = to_m(lon, lat)
        approx = (mode == 'approx')
    # spawn: find walkable point at 14..28m away toward a walk path/open space
    best_spawn = nearest_walkable(x + 14, z + 14, 45)
    # try several directions and pick one that is walkable and gives nice viewing distance 18-30m
    best_score = -1e9
    cand_sx, cand_sz = best_spawn
    for r in (18, 24, 30):
        for deg in range(0, 360, 15):
            rad = math.radians(deg)
            sx, sz = x + r*math.cos(rad), z + r*math.sin(rad)
            if not is_walkable_xy(sx, sz): continue
            # prefer near walk segments
            near_p = 1e9
            for x1, z1, x2, z2, cx, cz in walk_segments:
                if abs(cx - sx) > 30 or abs(cz - sz) > 30: continue
                d = dist_to_seg(sx, sz, x1, z1, x2, z2)
                if d < near_p: near_p = d
            score = (50 - min(near_p, 50)) - abs(r - 22)*0.5
            if score > best_score:
                best_score = score; cand_sx, cand_sz = sx, sz
    sx, sz = cand_sx, cand_sz
    # store POI anchor at spawn-safe viewing position OR model anchor?
    # For POI marker/navigation we want target to be walkable so navigation ends cleanly!
    # Keep model placement separate (poi['modelAt']) and marker at walkable spot near entrance.
    poi_pos_records[pid] = (round(x,1), round(z,1), round(sx,1), round(sz,1), approx)
    return (round(sx,1), round(sz,1))

# Trees precompute (spatial hash for road distance & buildings & waters)
seg_buckets = {}
def add_seg_buckets(x1, z1, x2, z2):
    minx, maxx = min(x1, x2)-6, max(x1, x2)+6
    minz, maxz = min(z1, z2)-6, max(z1, z2)+6
    for bx in range(int(minx//50), int(maxx//50)+1):
        for bz in range(int(minz//50), int(maxz//50)+1):
            seg_buckets.setdefault((bx, bz), []).append((x1, z1, x2, z2))

for r in roads:
    pts = r['p']
    for i in range(len(pts)-1):
        add_seg_buckets(pts[i][0], pts[i][1], pts[i+1][0], pts[i+1][1])

rng = random.Random(20261226)
trees = []
park_polys_for_trees = [(park_m['safari'], 'safari'), (park_m['paradise'], 'paradise'), (park_m['birds'], 'birds'), (park_m['water'], 'water')]

def in_any_park(x, z):
    for poly, k in park_polys_for_trees:
        if pip_xy(x, z, poly): return k
    return None

def is_clear_for_tree(x, z):
    if not is_walkable_xy(x, z): return False
    # avoid roads
    for dx1, dz1 in [(0,0),(-4,0),(4,0),(0,-4),(0,4)]:
        for seg in seg_buckets.get((int((x+dx1)//50), int((z+dz1)//50)), []):
            if dist_to_seg(x, z, *seg) < 5.5: return False
    # avoid parking lots
    for pts, _pname in parking_polys_m:
        bb = bbox_of(pts)
        if x >= bb[0]-2 and x <= bb[2]+2 and z >= bb[1]-2 and z <= bb[3]+2:
            if pip_xy(x, z, pts): return False
    # avoid POI landmark centers (radius 12)
    for _, (px, pz, _, _, _) in poi_pos_records.items():
        if abs(px - x) < 14 and abs(pz - z) < 14 and math.hypot(px-x, pz-z) < 13:
            return False
    return True

# Scatter in Safari & Birds (lush subtropical) and parks green edges
# Deterministic grid + jitter inside polygons for performance
def scatter_poly(poly, spacing, prob, height_scale=1.0):
    xs = [p[0] for p in poly]; zs = [p[1] for p in poly]
    x0, x1 = min(xs), max(xs); z0, z1 = min(zs), max(zs)
    gx = x0
    while gx < x1:
        gz = z0
        while gz < z1:
            x = gx + rng.uniform(0, spacing)
            z = gz + rng.uniform(0, spacing)
            if pip_xy(x, z, poly) and rng.random() < prob and is_clear_for_tree(x, z):
                ttype = rng.choices([0, 1, 2], weights=[5, 3, 2])[0]  # 0 palm, 1 broadleaf, 2 round lush
                s = round(rng.uniform(0.8, 1.35) * height_scale, 2)
                trees.append([int(x), int(z), ttype, s])
            gz += spacing
        gx += spacing

# Forest green polygons
for pts, gkind in green_polys_m:
    sp = 14 if gkind == 'forest' else 22
    scatter_poly(pts, sp, 0.65 if gkind == 'forest' else 0.35, 1.1 if gkind=='forest' else 0.95)

# Park overlays (sparse inside theme parks, denser in safari/birds)
scatter_poly(park_m['safari'], 18, 0.32, 1.05)
scatter_poly(park_m['paradise'], 30, 0.12, 0.85)
scatter_poly(park_m['water'], 36, 0.10, 0.85)
scatter_poly(park_m['birds'], 17, 0.35, 0.95)

# Surrounding neighborhood trees along streets (outside parks, near main scope)
for r in roads:
    if r['k'] not in (0, 1): continue
    pts = r['p']
    for i in range(len(pts)-1):
        x1, z1 = pts[i]; x2, z2 = pts[i+1]
        seglen = math.hypot(x2-x1, z2-z1)
        if seglen < 8: continue
        steps = int(seglen // 22)
        for s in range(steps):
            t = (s + 0.5) / max(steps, 1)
            x = x1 + (x2-x1)*t; z = z1 + (z2-z1)*t
            dx, dz = (x2-x1)/seglen, (z2-z1)/seglen
            for side in (-1, 1):
                tx, tz = x - dz*side*13, z + dx*side*13
                if not in_scope_m(tx, tz): continue
                if in_any_park(tx, tz): continue
                if rng.random() < 0.5 and is_clear_for_tree(tx, tz):
                    trees.append([int(tx), int(tz), rng.choice([1, 2]), round(rng.uniform(0.85, 1.2), 2)])

print('Trees count:', len(trees), 'Buildings:', len(buildings), 'Roads:', len(roads), 'Waters:', len(waters), 'Green:', len(green))

map_data = {
    'origin': {'lat': LAT0, 'lon': LON0, 'mLat': M_LAT, 'mLon': round(M_LON, 2)},
    'parks': {k: {'p': [[round(x,1), round(z,1)] for x, z in v]} for k, v in park_m.items()},
    'roads': roads,
    'waters': waters,
    'buildings': buildings,
    'green': green,
    'parking': parking,
    'coasterOsm': coaster_osm,
    'cables': cable_osm,
    'rails': rail_osm,
    'safariDrive': safari_drive_osm,
    'trees': trees,
    'grid': {'minX': GX0, 'minZ': GZ0, 'cell': CELL, 'nx': NX, 'nz': NZ, 'b64': grid_b64},
    'heroExclusions': [[round(x,1), round(z,1), r] for x, z, r in hero_exclusions],
}
json.dump(map_data, open(os.path.join(OUT_DATA, 'mapData.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print('mapData.json size KB:', os.path.getsize(os.path.join(OUT_DATA, 'mapData.json'))//1024)

# Save helper context for POI builder (pickle positions functions not possible -> run POI builder inside same script via import/exec or save records)
json.dump({'poiPos': poi_pos_records}, open('poi_pos_debug.json', 'w'), ensure_ascii=False)

# Save a reusable module-level state into a python file? Instead, continue in a second script that loads mapData and re-uses grid + walk segments via lightweight rebuild.
# Write pure helper file for POI builder with precomputed lookup structures:
state = {
    'poiPos': poi_pos_records,
    'walkPolys': [[[round(x,1), round(z,1)] for x, z in poly] for poly in walk_way_polylines],
    'park_ll': park_ll,
}
json.dump(state, open('poi_build_state.json', 'w'), ensure_ascii=False)
