# -*- coding: utf-8 -*-
# Higher-detail Blender GLB upgrades + cute visitors & 2027 Goat zodiac statue
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_models import (
    clean_scene, make_empty, sphere, box, cyl, cone, torus, tube, export_glb, link_obj
)

def build_panda_hq():
    e = make_empty('Root')
    # Plump sitting panda hugging a bamboo stalk, facing -Y (front -> Three.js +Z)
    sphere('body', 0.75, (0, 0.05, 0.78), 'white', scale=(1.0, 0.92, 1.12), parent=e, nu=28, nv=20)
    sphere('belly_patch', 0.52, (0, -0.52, 0.76), 'cream', scale=(0.85, 0.4, 0.95), parent=e, nu=18, nv=12)
    sphere('shoulder_saddle', 0.69, (0, -0.02, 1.08), 'black', scale=(1.03, 0.95, 0.52), parent=e, nu=24, nv=16)
    sphere('head', 0.54, (0, -0.10, 1.76), 'pure_white', scale=(1.1, 0.98, 0.96), parent=e, nu=28, nv=20)
    for sx in (-1, 1):
        # round ears + inner
        sphere('ear', 0.195, (sx * 0.37, -0.03, 2.18), 'black', scale=(1, 0.7, 1), parent=e, nu=16, nv=12)
        # eye patches tilted teardrops
        sphere('eye_patch', 0.155, (sx * 0.24, -0.59, 1.80), 'black', scale=(0.82, 0.42, 1.25), rot=(0, sx * 0.42, 0), parent=e, nu=16, nv=12)
        sphere('eye', 0.052, (sx * 0.24, -0.65, 1.82), 'dark_brown', parent=e, nu=12, nv=8)
        sphere('eye_glint', 0.02, (sx * 0.24 + 0.015, -0.695, 1.84), 'pure_white', parent=e, nu=8, nv=6)
        # pink blush cheeks
        sphere('blush', 0.09, (sx * 0.37, -0.53, 1.64), 'pink', scale=(1.2, 0.35, 0.7), parent=e, nu=12, nv=8)
        # arms hugging forward & chubby legs with paw pads
        sphere('arm', 0.26, (sx * 0.66, -0.30, 1.05), 'black', scale=(0.9, 0.9, 1.55), rot=(-0.55, -sx * 0.28, 0), parent=e, nu=16, nv=12)
        sphere('leg', 0.30, (sx * 0.50, -0.45, 0.30), 'black', scale=(1, 1.25, 0.85), parent=e, nu=16, nv=12)
        sphere('paw_pad', 0.13, (sx * 0.50, -0.78, 0.32), 'dark_grey', scale=(1, 0.4, 1), parent=e, nu=10, nv=8)
    # white muzzle & nose & smile line
    sphere('muzzle', 0.20, (0, -0.58, 1.66), 'cream', scale=(1.25, 0.85, 0.85), parent=e, nu=16, nv=12)
    sphere('nose', 0.075, (0, -0.74, 1.71), 'black', scale=(1.35, 0.75, 0.8), parent=e, nu=12, nv=8)
    # bamboo stick with leaves held in paws
    cyl('bamboo', 0.048, 0.042, 1.5, (0.05, -0.68, 0.92), 'green', rot=(0.35, 0.15, -0.2), parent=e, n=10)
    for (bx, bz, ang) in [(-0.18, 1.45, -0.6), (0.22, 1.35, 0.7), (-0.12, 1.2, -0.4)]:
        sphere('bamboo_leaf', 0.18, (bx, -0.78, bz), 'leaf', scale=(1.5, 0.2, 0.45), rot=(0, ang, 0), parent=e, nu=10, nv=8)
    sphere('tail', 0.15, (0, 0.78, 0.45), 'pure_white', parent=e, nu=12, nv=10)
    export_glb('panda.glb')

def build_giraffe_hq():
    e = make_empty('Root')
    for sx in (-0.38, 0.38):
        for sy in (-0.68, 0.68):
            cyl('gleg', 0.115, 0.085, 2.2, (sx, sy, 1.1), 'tan', parent=e, n=12)
            cyl('gfoot', 0.11, 0.125, 0.2, (sx, sy, 0.1), 'dark_brown', parent=e, n=10)
    sphere('gtorso', 0.63, (0, 0, 2.5), 'tan', scale=(0.85, 1.65, 1.0), rot=(0.14, 0, 0), parent=e, nu=24, nv=16)
    for sx, sy, sz in [(-0.51,-0.4,2.6), (-0.52,0.3,2.4), (0.52,-0.2,2.65), (0.52,0.45,2.5), (0,0.2,3.1), (-0.3,0.7,2.9), (0.3,-0.6,2.9), (-0.45,-0.1,2.2), (0.48,0.1,2.3)]:
        sphere('gspot', 0.21, (sx, sy, sz), 'brown', scale=(0.32, 1.0, 0.85), parent=e, nu=10, nv=8)
    neck_pts = [(0, -0.75, 2.9), (0, -0.98, 3.6), (0, -1.15, 4.3), (0, -1.32, 5.0), (0, -1.42, 5.55)]
    tube('gneck', neck_pts, 0.22, 'tan', parent=e, segs=14, taper=(0.29, 0.17))
    # neck spots
    for i, (x, y, z) in enumerate(neck_pts[1:-1]):
        for side in (-1, 1):
            sphere('nspot', 0.10, (x + side*0.2, y, z), 'brown', scale=(0.3, 1.2, 1.2), parent=e, nu=8, nv=6)
    for i, (x, y, z) in enumerate(neck_pts[1:]):
        box('mane', 0.07, 0.16, 0.28, (x, y + 0.19, z), 'brown', parent=e)
    sphere('ghead', 0.29, (0, -1.52, 5.62), 'tan', scale=(0.85, 1.4, 0.95), parent=e, nu=20, nv=14)
    sphere('snout', 0.2, (0, -1.84, 5.53), 'sand', scale=(0.95, 1.1, 0.85), parent=e, nu=16, nv=12)
    for sx in (-0.13, 0.13):
        cyl('ossicone', 0.035, 0.03, 0.35, (sx, -1.42, 5.98), 'tan', parent=e, n=8)
        sphere('ossball', 0.065, (sx, -1.42, 6.16), 'dark_brown', parent=e, nu=10, nv=8)
        sphere('gir_ear', 0.14, (sx * 2.7, -1.40, 5.78), 'tan', scale=(1.5, 0.45, 0.65), rot=(0, sx*0.5, 0), parent=e, nu=12, nv=8)
        sphere('gir_eye', 0.05, (sx * 1.5, -1.70, 5.73), 'black', parent=e, nu=10, nv=8)
    tube('gtail', [(0, 0.95, 2.7), (0, 1.25, 2.3), (0, 1.32, 1.85)], 0.045, 'tan', parent=e, segs=8)
    sphere('gtailtuft', 0.12, (0, 1.33, 1.78), 'dark_brown', scale=(0.8, 0.8, 1.5), parent=e, nu=10, nv=8)
    export_glb('giraffe.glb')

def build_koala_hq():
    e = make_empty('Root')
    cyl('trunk', 0.28, 0.19, 3.4, (0, 0.25, 1.7), 'brown', parent=e, n=14)
    cyl('branch', 0.11, 0.04, 1.5, (0.5, 0.25, 2.4), 'brown', rot=(0, 1.0, 0), parent=e, n=10)
    for (lx, ly, lz, s) in [(0.95, 0.25, 2.9, 0.65), (-0.5, 0.3, 3.1, 0.62), (0.3, 0.2, 3.35, 0.55), (0.75, 0.2, 3.2, 0.5)]:
        sphere('gum_leaf', s, (lx, ly, lz), 'leaf', scale=(1, 0.75, 0.42), parent=e, nu=14, nv=10)
    sphere('kbody', 0.44, (0, -0.32, 1.28), 'grey', scale=(0.96, 0.86, 1.35), parent=e, nu=22, nv=16)
    sphere('kbelly', 0.34, (0, -0.48, 1.22), 'pure_white', scale=(0.85, 0.55, 1.1), parent=e, nu=16, nv=12)
    sphere('khead', 0.38, (0, -0.40, 2.04), 'grey', scale=(1.12, 0.96, 1.0), parent=e, nu=24, nv=16)
    for sx in (-1, 1):
        sphere('kear_out', 0.22, (sx*0.40, -0.36, 2.18), 'light_grey', scale=(1.05, 0.5, 1.05), parent=e, nu=14, nv=10)
        sphere('kear_in', 0.15, (sx*0.40, -0.47, 2.18), 'pink', scale=(1.0, 0.35, 1.0), parent=e, nu=12, nv=8)
        sphere('karm', 0.13, (sx*0.32, -0.06, 1.52), 'dark_grey', scale=(1, 1.5, 1.7), parent=e, nu=12, nv=10)
        sphere('kleg', 0.15, (sx*0.30, -0.16, 0.86), 'dark_grey', parent=e, nu=12, nv=10)
        sphere('keye', 0.036, (sx*0.15, -0.75, 2.10), 'black', parent=e, nu=10, nv=8)
    sphere('knose', 0.115, (0, -0.78, 2.0), 'black', scale=(0.88, 0.72, 1.25), parent=e, nu=14, nv=10)
    export_glb('koala.glb')

def build_tiger_hq(variant):
    e = make_empty('Root')
    body_c = 'orange' if variant == 'orange' else 'white'
    stripe_c = 'black' if variant == 'orange' else 'dark_grey'
    sphere('tbody', 0.56, (0, 0, 0.86), body_c, scale=(0.84, 1.95, 0.92), parent=e, nu=24, nv=16)
    sphere('tbelly', 0.44, (0, -0.02, 0.72), 'cream', scale=(0.85, 1.7, 0.7), parent=e, nu=16, nv=12)
    for sx in (-0.28, 0.28):
        for sy in (-0.62, 0.62):
            cyl('tleg', 0.14, 0.11, 0.74, (sx, sy, 0.37), body_c, parent=e, n=12)
            sphere('tpaw', 0.15, (sx, sy - 0.06, 0.09), 'cream', scale=(1, 1.25, 0.6), parent=e, nu=12, nv=8)
    sphere('thead', 0.39, (0, -1.05, 1.13), body_c, scale=(1.06, 1.0, 0.95), parent=e, nu=22, nv=16)
    for sx in (-1, 1):
        sphere('cheek_w', 0.15, (sx*0.16, -1.36, 1.03), 'cream', scale=(1, 0.85, 0.85), parent=e, nu=12, nv=10)
        sphere('tear', 0.13, (sx*0.23, -0.97, 1.48), stripe_c, scale=(1, 0.7, 1), parent=e, nu=12, nv=8)
        sphere('tear_in', 0.08, (sx*0.23, -1.04, 1.48), 'pink', parent=e, nu=10, nv=6)
        sphere('teye', 0.05, (sx*0.15, -1.38, 1.22), 'yellow', parent=e, nu=10, nv=8)
        sphere('teye_b', 0.025, (sx*0.15, -1.42, 1.22), 'black', parent=e, nu=8, nv=6)
    sphere('tnose', 0.065, (0, -1.53, 1.10), 'pink', scale=(1.2, 0.8, 0.9), parent=e, nu=10, nv=8)
    for i, sy in enumerate([-0.72, -0.46, -0.2, 0.06, 0.32, 0.58, 0.8]):
        torus(f'tstripe{i}', 0.48, 0.048, (0, sy, 0.88), stripe_c, rot=(math.pi/2, 0, 0), parent=e, n=24, m=8)
    tube('ttail', [(0, 1.05, 0.95), (0, 1.45, 1.12), (0, 1.75, 1.38), (0, 1.92, 1.6)], 0.06, stripe_c, parent=e, segs=8)
    export_glb(f'tiger_{variant}.glb')

def build_coaster_car_hq():
    e = make_empty('Root')
    box('chassis', 1.95, 2.9, 0.35, (0, 0, 0.55), 'dark_grey', parent=e)
    sphere('nose_shell', 1.02, (0, -0.52, 0.88), 'red', scale=(0.95, 1.65, 0.38), parent=e, nu=24, nv=16)
    box('body_back', 1.88, 1.85, 0.55, (0, 0.45, 0.9), 'red', parent=e)
    box('stripe_trim', 1.95, 2.05, 0.12, (0, 0.1, 1.06), 'yellow', parent=e)
    # curved sport fairing wings on sides
    for sx in (-0.96, 0.96):
        sphere('side_pod', 0.22, (sx, -0.5, 1.05), 'yellow', scale=(0.35, 3.5, 1.1), parent=e, nu=12, nv=8)
    box('windshield', 1.52, 0.1, 0.42, (0, -1.08, 1.26), 'glass', rot=(0.45, 0, 0), parent=e, rough=0.2)
    for sx in (-0.62, 0.62):
        sphere('headlight', 0.11, (sx, -1.6, 0.88), 'yellow', parent=e, nu=10, nv=8, emit=2.5)

    # 2 rows of seats WITH cute cartoon passengers holding harness
    shirt_cols = [('yellow', 'black'), ('sky_blue', 'brown'), ('pink', 'dark_brown'), ('green', 'black')]
    k = 0
    for row_y in (-0.35, 0.65):
        for sx in (-0.42, 0.42):
            sc, hc = shirt_cols[k % 4]; k += 1
            box('seat_pad', 0.7, 0.64, 0.16, (sx, row_y, 1.1), 'navy', parent=e)
            box('seat_back', 0.7, 0.16, 0.72, (sx, row_y + 0.28, 1.46), 'navy', parent=e)
            # rider torso, head, hair, arms up in excitement!
            sphere('rider_torso', 0.24, (sx, row_y, 1.38), sc, scale=(1, 0.85, 1.25), parent=e, nu=14, nv=10)
            sphere('rider_head', 0.18, (sx, row_y - 0.02, 1.78), 'cream', parent=e, nu=16, nv=12)
            sphere('rider_hair', 0.185, (sx, row_y + 0.02, 1.85), hc, scale=(1.02, 1.0, 0.78), parent=e, nu=14, nv=10)
            # happy eyes
            for ex in (-0.06, 0.06):
                sphere('r_eye', 0.02, (sx + ex, row_y - 0.19, 1.80), 'black', parent=e, nu=6, nv=4)
            # raised cheering arms
            tube('arm_L', [(sx - 0.18, row_y, 1.5), (sx - 0.32, row_y - 0.05, 1.95)], 0.055, sc, parent=e, segs=6)
            tube('arm_R', [(sx + 0.18, row_y, 1.5), (sx + 0.32, row_y - 0.05, 1.95)], 0.055, sc, parent=e, segs=6)
            sphere('hand_L', 0.065, (sx - 0.32, row_y - 0.05, 1.98), 'cream', parent=e, nu=8, nv=6)
            sphere('hand_R', 0.065, (sx + 0.32, row_y - 0.05, 1.98), 'cream', parent=e, nu=8, nv=6)
            # over-shoulder yellow harness bar (behind raised arms lower part)
            tube('harness', [(sx - 0.25, row_y + 0.22, 1.72), (sx - 0.22, row_y - 0.12, 1.56), (sx + 0.22, row_y - 0.12, 1.56), (sx + 0.25, row_y + 0.22, 1.72)], 0.03, 'yellow', parent=e, segs=6)
    for sy in (-0.85, 0.85):
        box('bogie', 1.6, 0.5, 0.22, (0, sy, 0.3), 'steel', parent=e)
    export_glb('coaster_car.glb')

# Helper to make a cute chibi person facing -Y (Three.js +Z)
def make_person(parent, x, z, shirt, pants, h_scale=1.0, backpack=None, hair_col='black'):
    p = make_empty(f'p_{x}_{z}', (x, z, 0), parent)
    p.rotation_euler = (0, 0, 0)
    s = h_scale
    # legs & shoes
    for sx in (-0.11, 0.11):
        cyl('leg', 0.065*s, 0.055*s, 0.42*s, (sx*s, 0, 0.25*s), pants, parent=p, n=10)
        sphere('shoe', 0.07*s, (sx*s, -0.03*s, 0.05*s), 'dark_grey', scale=(1, 1.4, 0.7), parent=p, nu=10, nv=8)
    # torso rounded shirt
    sphere('torso', 0.22*s, (0, 0, 0.68*s), shirt, scale=(1.05, 0.8, 1.25), parent=p, nu=16, nv=12)
    # arms slightly out (holding hands look)
    for sx in (-1, 1):
        cyl('arm', 0.05*s, 0.045*s, 0.36*s, (sx*0.24*s, -0.01, 0.7*s), shirt, rot=(0, sx*0.28, 0), parent=p, n=8)
        sphere('hand', 0.05*s, (sx*0.29*s, -0.02, 0.5*s), 'cream', parent=p, nu=10, nv=8)
    # head + hair cap + eyes
    sphere('head', 0.16*s, (0, -0.01, 1.03*s), 'cream', parent=p, nu=18, nv=14)
    sphere('hair', 0.165*s, (0, 0.01, 1.08*s), hair_col, scale=(1.04, 1.0, 0.82), parent=p, nu=16, nv=12)
    for sx in (-0.055, 0.055):
        sphere('eye', 0.018*s, (sx*s, -0.165*s, 1.03*s), 'black', parent=p, nu=8, nv=6)
        sphere('blush', 0.024*s, (sx*1.65*s, -0.145*s, 0.99*s), 'pink', scale=(1.2, 0.4, 0.8), parent=p, nu=8, nv=6)
    if backpack:
        box('backpack', 0.26*s, 0.16*s, 0.32*s, (0, 0.17*s, 0.68*s), backpack, parent=p)
        sphere('bp_pocket', 0.1*s, (0, 0.25*s, 0.62*s), 'yellow', parent=p)
    return p

def build_visitor_family():
    # Parent anchor Empty at feet center; group holds 3 people standing side by side along X facing -Y
    e = make_empty('Root')
    make_person(e, -0.52, 0.05, 'sky_blue', 'navy', 1.0, hair_col='black')          # dad ~1.19m scaled below -> scale overall 1.35 when placed so dad ~1.65m
    make_person(e, 0.50, 0.05, 'pink', 'dark_grey', 0.93, hair_col='dark_brown')     # mom
    kid = make_person(e, -0.02, -0.18, 'yellow', 'blue', 0.64, backpack='red', hair_col='black') # child between them slightly forward
    # Balloon on a string held by kid's hand
    tube('balloon_string', [(-0.19, -0.2, 0.35), (-0.32, -0.25, 1.55)], 0.008, 'white', parent=e, segs=4)
    sphere('red_balloon', 0.22, (-0.32, -0.25, 1.72), 'red', scale=(1, 1, 1.15), parent=e, nu=16, nv=12)
    export_glb('visitor_family.glb')

def build_zodiac_goat():
    e = make_empty('Root')
    # Festive red & gold round pedestal
    cyl('pedestal_low', 3.6, 3.8, 0.45, (0, 0, 0.225), 'crimson', parent=e, n=36)
    torus('pedestal_gold_rim', 3.65, 0.1, (0, 0, 0.45), 'gold', parent=e, n=36, m=8)
    cyl('pedestal_high', 2.7, 2.9, 0.45, (0, 0, 0.68), 'red', parent=e, n=32)
    torus('pedestal_gold_rim2', 2.8, 0.08, (0, 0, 0.9), 'gold', parent=e, n=32, m=8)
    # Cute chubby white lamb body facing -Y (south front)
    sphere('wool_body', 1.15, (0, 0.2, 2.05), 'cream', scale=(1.05, 1.3, 1.0), parent=e, nu=24, nv=18)
    # fluffy wool puff balls around body for curly sheep texture
    for i in range(16):
        a = 2 * math.pi * i / 16
        sphere('wool_puff', 0.48, (math.cos(a)*1.0, 0.2 + math.sin(a)*1.3, 2.25 + (i % 3)*0.18), 'pure_white', parent=e, nu=12, nv=10)
    # legs (4 sturdy cute legs on pedestal)
    for sx in (-0.55, 0.55):
        for sy in (-0.55, 0.85):
            cyl('goat_leg', 0.2, 0.17, 1.0, (sx, sy, 1.35), 'cream', parent=e, n=12)
            cyl('goat_hoof', 0.21, 0.22, 0.22, (sx, sy, 0.99), 'dark_brown', parent=e, n=12)
    # red festive scarf collar + hanging red ribbon
    torus('scarf_collar', 0.62, 0.16, (0, -0.88, 2.55), 'crimson', rot=(math.pi/2 - 0.3, 0, 0), parent=e, n=24, m=10)
    box('scarf_tail', 0.32, 0.12, 0.9, (0.35, -1.3, 2.1), 'red', rot=(0.15, 0, 0.2), parent=e)
    # head + cute cheeks & muzzle
    sphere('goat_head', 0.85, (0, -1.05, 3.25), 'pure_white', scale=(1.05, 0.95, 1.0), parent=e, nu=24, nv=18)
    sphere('wool_cap', 0.65, (0, -1.0, 3.75), 'cream', scale=(1.1, 1.0, 0.55), parent=e, nu=16, nv=12)
    sphere('goat_muzzle', 0.42, (0, -1.8, 3.1), 'sand', scale=(1.15, 0.8, 0.85), parent=e, nu=16, nv=12)
    sphere('goat_nose', 0.1, (0, -2.15, 3.22), 'pink', parent=e, nu=10, nv=8)
    for sx in (-1, 1):
        sphere('blush_g', 0.16, (sx*0.58, -1.75, 3.05), 'pink', scale=(1.2, 0.4, 0.75), parent=e, nu=10, nv=8)
        sphere('goat_eye', 0.09, (sx*0.34, -1.86, 3.35), 'black', parent=e, nu=12, nv=8)
        sphere('goat_glint', 0.03, (sx*0.34 + 0.03, -1.93, 3.38), 'pure_white', parent=e, nu=8, nv=6)
        # drooping cute ears
        sphere('goat_ear', 0.34, (sx*0.9, -0.98, 3.35), 'cream', scale=(1.3, 0.5, 0.6), rot=(0, sx*0.3, 0), parent=e, nu=14, nv=10)
        # GOLD CURLED HORNS (large spiral tube!)
        horn_pts = []
        for k in range(18):
            t = k / 17.0
            a = -0.5 + t * (math.pi * 1.85)
            rr = 0.62 * (1 - t * 0.62)
            hx = sx * (0.52 + math.sin(a) * rr * 0.75 + t*0.25)
            hz = 3.95 + math.cos(a) * rr + t*0.2
            hy = -0.92 + math.sin(t * math.pi) * 0.2
            horn_pts.append((hx, hy, hz))
        tube('gold_horn', horn_pts, 0.16, 'gold', parent=e, segs=12, taper=(0.18, 0.06))
    export_glb('zodiac_goat.glb')

builders_hq = [build_panda_hq, build_giraffe_hq, build_koala_hq,
               lambda: build_tiger_hq('orange'), lambda: build_tiger_hq('white'),
               build_coaster_car_hq, build_visitor_family, build_zodiac_goat]

if __name__ == '__main__':
    for b in builders_hq:
        try:
            clean_scene()
            b()
        except Exception as ex:
            import traceback
            print('HQ ERROR', getattr(b, '__name__', b), ex, flush=True)
            traceback.print_exc()
    print('HQ UPGRADE MODELS COMPLETE')
