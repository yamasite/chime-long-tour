# -*- coding: utf-8 -*-
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_models import clean_scene, make_empty, sphere, box, cyl, cone, tube, export_glb

clean_scene()
e = make_empty('Root')
# Arched wooden pedestrian bridge: length 24m along Y (so crossing along local Z in Three.js), width 4.6m
# Deck arch curve y from -12 to +12, z = arch_height * sin(pi * (y+12)/24)
L = 24.0
N = 28
for i in range(N):
    y0 = -L/2 + L * i / N
    y1 = -L/2 + L * (i + 1) / N
    ym = (y0 + y1) / 2
    z0 = 0.45 + 2.6 * math.sin(math.pi * (y0 + L/2) / L)
    z1 = 0.45 + 2.6 * math.sin(math.pi * (y1 + L/2) / L)
    zm = (z0 + z1) / 2
    slope = math.atan2(z1 - z0, y1 - y0)
    seg_len = math.hypot(y1 - y0, z1 - z0) + 0.06
    box(f'deck_{i}', 4.6, seg_len, 0.16, (0, ym, zm), 'wood' if i % 2 == 0 else 'brown', rot=(slope, 0, 0), parent=e)
    # support posts under deck arch ribs
    if i % 4 == 0:
        for sx in (-1.8, 1.8):
            cyl(f'pier_{i}', 0.22, 0.26, max(0.5, zm - 0.1), (sx, ym, (zm - 0.1)/2), 'dark_brown', parent=e, n=10)

# Curved handrails & balusters on both sides (x = ±2.2)
for sx in (-2.2, 2.2):
    top_pts = []
    mid_pts = []
    for i in range(25):
        y = -L/2 + L * i / 24.0
        z = 0.45 + 2.6 * math.sin(math.pi * (y + L/2) / L)
        top_pts.append((sx, y, z + 1.15))
        mid_pts.append((sx, y, z + 0.62))
        cyl(f'baluster_{sx}_{i}', 0.055, 0.055, 1.12, (sx, y, z + 0.58), 'dark_brown', parent=e, n=8)
        if i % 4 == 0:
            cyl(f'post_{sx}_{i}', 0.11, 0.1, 1.4, (sx, y, z + 0.72), 'wood', parent=e, n=10)
            sphere(f'post_cap_{sx}_{i}', 0.15, (sx, y, z + 1.46), 'gold', parent=e, nu=10, nv=8)
            # lantern post mini lanterns at every 4th post
            if i in (4, 12, 20):
                sphere(f'lamp_glow_{sx}_{i}', 0.26, (sx, y, z + 1.85), 'yellow', parent=e, nu=10, nv=8, emit=2.2)
                cone(f'lamp_cap_{sx}_{i}', 0.34, 0.28, (sx, y, z + 2.06), 'dark_grey', parent=e, n=8)
                cyl(f'lamp_stem_{sx}_{i}', 0.03, 0.03, 0.35, (sx, y, z + 1.6), 'dark_grey', parent=e, n=6)
    tube(f'top_rail_{sx}', top_pts, 0.09, 'wood', parent=e, segs=8)
    tube(f'mid_rail_{sx}', mid_pts, 0.055, 'wood', parent=e, segs=6)

# Stone abutments at both ends
for sy in (-11.6, 11.6):
    box('abutment', 5.8, 3.2, 0.9, (0, sy, 0.45), 'stone', parent=e)
export_glb('bridge_arch.glb')
print('BRIDGE EXPORTED OK')
