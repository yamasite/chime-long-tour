# -*- coding: utf-8 -*-
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_models import clean_scene, make_empty, sphere, box, cyl, cone, torus, tube, export_glb

def build_guide_tiger():
    clean_scene()
    e = make_empty('Root')
    # 3D mascot Xiaolong: chibi tiger guide facing -Y (front -> Three.js +Z)
    # Plump orange body + cream belly
    sphere('t_body', 0.52, (0, 0, 0.78), 'orange', scale=(1.0, 0.86, 1.15), parent=e, nu=24, nv=18)
    sphere('t_belly', 0.4, (0, -0.36, 0.78), 'cream', scale=(0.85, 0.5, 1.0), parent=e, nu=18, nv=12)
    # legs & feet
    for sx in (-0.26, 0.26):
        sphere('t_leg', 0.19, (sx, -0.04, 0.26), 'orange', scale=(1, 1, 1.4), parent=e, nu=14, nv=10)
        sphere('t_foot', 0.18, (sx, -0.16, 0.1), 'cream', scale=(1.1, 1.4, 0.65), parent=e, nu=14, nv=10)
    # blue backpack on back (+Y)
    box('bp_main', 0.62, 0.34, 0.62, (0, 0.52, 0.86), 'blue', parent=e)
    sphere('bp_round', 0.32, (0, 0.5, 1.16), 'blue', scale=(0.98, 0.55, 0.6), parent=e, nu=14, nv=10)
    box('bp_pocket', 0.38, 0.12, 0.3, (0, 0.7, 0.76), 'sky_blue', parent=e)
    # head big cute
    sphere('t_head', 0.64, (0, -0.06, 1.62), 'orange', scale=(1.1, 0.98, 0.95), parent=e, nu=28, nv=20)
    # ears
    for sx in (-1, 1):
        sphere('ear', 0.21, (sx * 0.46, -0.03, 2.12), 'orange', scale=(1, 0.7, 1), parent=e, nu=16, nv=12)
        sphere('ear_in', 0.13, (sx * 0.46, -0.12, 2.12), 'pink', scale=(1, 0.45, 1), parent=e, nu=12, nv=8)
        # big shiny eyes
        sphere('eye', 0.105, (sx * 0.23, -0.65, 1.68), 'black', scale=(0.85, 0.6, 1.25), parent=e, nu=14, nv=10)
        sphere('eye_glint1', 0.038, (sx * 0.23 + 0.025, -0.71, 1.72), 'pure_white', parent=e, nu=10, nv=8)
        sphere('eye_glint2', 0.018, (sx * 0.23 - 0.025, -0.71, 1.64), 'pure_white', parent=e, nu=8, nv=6)
        # pink cheeks
        sphere('cheek', 0.12, (sx * 0.42, -0.56, 1.46), 'pink', scale=(1.25, 0.4, 0.75), parent=e, nu=12, nv=8)
        # arm: left waves down, right raises flag high
        if sx < 0:
            sphere('arm_L', 0.18, (-0.58, -0.08, 0.95), 'orange', scale=(0.8, 0.8, 1.6), rot=(-0.3, -0.45, 0), parent=e, nu=14, nv=10)
            sphere('paw_L', 0.15, (-0.74, -0.15, 0.7), 'cream', parent=e, nu=12, nv=8)
        else:
            sphere('arm_R', 0.17, (0.58, -0.12, 1.3), 'orange', scale=(0.8, 0.8, 1.8), rot=(-0.35, 0.65, 0), parent=e, nu=14, nv=10)
            sphere('paw_R', 0.15, (0.78, -0.2, 1.58), 'cream', parent=e, nu=12, nv=8)
    # muzzle & nose & stripes
    sphere('muzzle_L', 0.21, (-0.13, -0.62, 1.47), 'cream', scale=(1, 0.75, 0.85), parent=e, nu=16, nv=12)
    sphere('muzzle_R', 0.21, (0.13, -0.62, 1.47), 'cream', scale=(1, 0.75, 0.85), parent=e, nu=16, nv=12)
    sphere('nose', 0.075, (0, -0.77, 1.55), 'dark_brown', scale=(1.25, 0.8, 0.8), parent=e, nu=12, nv=8)
    # forehead 3 stripes & cheek stripes
    for i, x in enumerate([-0.12, 0, 0.12]):
        box(f'forehead_stripe_{i}', 0.06, 0.06, 0.22 if i != 1 else 0.3, (x, -0.64, 1.92), 'brown', rot=(0.2, 0, 0), parent=e)
    for sx in (-1, 1):
        for j in range(2):
            box('cheek_stripe', 0.2, 0.06, 0.05, (sx * 0.58, -0.44, 1.62 + j * 0.12), 'brown', rot=(0, sx * 0.35, 0), parent=e)
    # tail with stripes curving up back
    tube('tail', [(0, 0.5, 0.5), (0.25, 0.85, 0.65), (0.38, 0.95, 1.05), (0.3, 0.88, 1.25)], 0.09, 'orange', parent=e, segs=10)
    sphere('tail_tip', 0.11, (0.3, 0.88, 1.26), 'brown', parent=e, nu=10, nv=8)
    # safari explorer hat (brim + crown + khaki band + brown buckle)
    cyl('hat_brim', 0.88, 0.88, 0.08, (0, -0.04, 2.18), 'sand', parent=e, n=32)
    cyl('hat_crown', 0.56, 0.46, 0.38, (0, -0.03, 2.4), 'sand', parent=e, n=24)
    cyl('hat_band', 0.57, 0.55, 0.09, (0, -0.03, 2.25), 'dark_brown', parent=e, n=24)
    box('hat_buckle', 0.18, 0.06, 0.14, (0, -0.61, 2.25), 'gold', parent=e)
    # yellow guide pennant flag held in right hand
    cyl('flag_pole', 0.03, 0.025, 1.5, (0.78, -0.2, 2.25), 'dark_brown', parent=e, n=8)
    # triangular yellow pennant custom vertices facing front
    v = [(0.8, -0.2, 2.98), (1.65, -0.2, 2.72), (0.8, -0.2, 2.5)]
    # build via box rotated / simple triangle from bmesh via link_obj? Use small rotated yellow box & cone flag
    cone('flag_tri', 0.45, 0.85, (1.05, -0.2, 2.4), 'yellow', rot=(0, math.pi / 2, -0.3), parent=e, n=3)
    sphere('flag_tip_ball', 0.06, (0.78, -0.2, 3.0), 'gold', parent=e, nu=8, nv=6)
    export_glb('guide_tiger.glb')
    print('GUIDE TIGER EXPORTED')

if __name__ == '__main__':
    build_guide_tiger()
