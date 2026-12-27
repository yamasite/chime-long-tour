# -*- coding: utf-8 -*-
# Export body/head split animal GLBs for articulated InstancedMesh crowd animation
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from build_models import clean_scene, make_empty, sphere, cyl, cone, tube, export_glb
import upgrade_models as uq


def build_walking_panda_hq():
    e = make_empty('Root')
    sphere('p_torso', 0.68, (0, 0.08, 0.96), 'white', scale=(0.98, 1.42, 1.0), parent=e, nu=24, nv=16)
    sphere('p_saddle', 0.66, (0, -0.22, 1.08), 'black', scale=(1.02, 0.85, 0.82), parent=e, nu=20, nv=14)
    for sx in (-0.34, 0.34):
        for sy in (-0.5, 0.56):
            cyl('p_leg', 0.21, 0.24, 0.72, (sx, sy, 0.36), 'black', parent=e, n=12)
            sphere('p_paw', 0.23, (sx, sy - 0.06, 0.12), 'black', scale=(1, 1.2, 0.6), parent=e, nu=12, nv=8)
    sphere('p_head', 0.46, (0, -0.98, 1.32), 'white', scale=(1.1, 0.98, 0.96), parent=e, nu=24, nv=16)
    for sx in (-1, 1):
        sphere('p_ear', 0.16, (sx * 0.31, -0.94, 1.7), 'black', scale=(1, 0.7, 1), parent=e, nu=12, nv=10)
        sphere('p_patch', 0.13, (sx * 0.2, -1.38, 1.36), 'black', scale=(0.85, 0.45, 1.2), rot=(0, sx * 0.35, 0), parent=e, nu=12, nv=8)
        sphere('p_eye', 0.04, (sx * 0.2, -1.44, 1.37), 'dark_brown', parent=e, nu=8, nv=6)
        sphere('p_blush', 0.07, (sx * 0.31, -1.28, 1.23), 'pink', scale=(1.2, 0.4, 0.8), parent=e, nu=10, nv=6)
    sphere('p_muzzle', 0.17, (0, -1.39, 1.22), 'cream', scale=(1.25, 0.9, 0.85), parent=e, nu=14, nv=10)
    sphere('p_nose', 0.06, (0, -1.53, 1.28), 'black', scale=(1.3, 0.8, 0.8), parent=e, nu=10, nv=8)
    sphere('p_tail', 0.14, (0, 1.02, 0.95), 'pure_white', parent=e, nu=10, nv=8)
    return e


SPECS = [
    ('panda_parts', build_walking_panda_hq, (0, -0.72, 1.18), lambda n: n.startswith('p_head') or n.startswith('p_ear') or n.startswith('p_patch') or n.startswith('p_eye') or n.startswith('p_blush') or n.startswith('p_muzzle') or n.startswith('p_nose')),
    ('giraffe_parts', uq.build_giraffe_hq, (0, -0.75, 2.85), lambda n: n.startswith(('gneck', 'ghead', 'snout', 'ossicone', 'ossball', 'gir_ear', 'gir_eye', 'mane', 'nspot'))),
    ('koala_parts', uq.build_koala_hq, (0, -0.36, 1.72), lambda n: n.startswith(('khead', 'kear', 'keye', 'knose'))),
    ('elephant_parts', None, (0, -1.05, 2.2), lambda n: n.startswith(('ehead', 'eear', 'eeye', 'etrunk', 'tusk'))),
    ('tiger_orange_parts', lambda: uq.build_tiger_hq('orange'), (0, -0.82, 1.0), lambda n: n.startswith(('thead', 'cheek', 'tear', 'teye', 'tnose'))),
    ('tiger_white_parts', lambda: uq.build_tiger_hq('white'), (0, -0.82, 1.0), lambda n: n.startswith(('thead', 'cheek', 'tear', 'teye', 'tnose'))),
    ('flamingo_parts', None, (0, -0.32, 1.02), lambda n: n.startswith(('fneck', 'fhead', 'fbeak'))),
    ('zebra_parts', None, (0, -0.55, 1.45), lambda n: n.startswith(('zneck', 'zhead', 'zmuzzle', 'zear', 'zmane'))),
    ('antelope_parts', None, (0, -0.48, 1.18), lambda n: n.startswith(('aneck', 'ahead', 'ahorn'))),
]

import build_models as bm
SPECS[3] = ('elephant_parts', bm.build_elephant, SPECS[3][2], SPECS[3][3])
SPECS[6] = ('flamingo_parts', bm.build_flamingo, SPECS[6][2], SPECS[6][3])
SPECS[7] = ('zebra_parts', bm.build_zebra, SPECS[7][2], SPECS[7][3])
SPECS[8] = ('antelope_parts', bm.build_antelope, SPECS[8][2], SPECS[8][3])


def export_split(name, builder, pivot, is_head):
    clean_scene()
    builder()
    e = bpy.data.objects.get('Root')
    part_body = make_empty('PartBody', (0, 0, 0))
    part_head = make_empty('PartHead', pivot)
    bpy.context.view_layer.update()
    head_inv = part_head.matrix_world.inverted()
    body_inv = part_body.matrix_world.inverted()
    for obj in list(e.children):
        if obj.type != 'MESH':
            continue
        mw = obj.matrix_world.copy()
        target = part_head if is_head(obj.name) else part_body
        inv = head_inv if target is part_head else body_inv
        obj.parent = target
        obj.matrix_parent_inverse.identity()
        obj.matrix_basis = inv @ mw
    bpy.data.objects.remove(e, do_unlink=True)
    bpy.context.view_layer.update()
    os.chmod('/dev/null', 0o666) if False else None
    export_glb(name + '.glb')
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'assets', 'models', name + '.glb')
    if os.path.exists(path):
        os.chmod(path, 0o644)


if __name__ == '__main__':
    for name, b, pv, fn in SPECS:
        export_split(name, b, pv, fn)
    print('PARTS MODELS COMPLETE')
