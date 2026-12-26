# -*- coding: utf-8 -*-
# Blender 5.x headless procedural GLB generator for Chimelong 3D Tour Guide
# Run: /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P build_models.py
import bpy, math, os, sys

OUT_DIR = '/Users/wanglu/chimelong-3d-guide/public/assets/models'
os.makedirs(OUT_DIR, exist_ok=True)

MAT_CACHE = {}
MAT_COLORS = {
    'white': (0.95, 0.95, 0.93), 'pure_white': (1, 1, 1), 'cream': (0.98, 0.93, 0.80), 'sand': (0.86, 0.76, 0.55),
    'tan': (0.86, 0.67, 0.32), 'brown': (0.42, 0.26, 0.14), 'dark_brown': (0.24, 0.14, 0.08), 'wood': (0.56, 0.36, 0.19),
    'black': (0.08, 0.08, 0.09), 'dark_grey': (0.26, 0.28, 0.30), 'grey': (0.56, 0.58, 0.60), 'light_grey': (0.78, 0.80, 0.82),
    'stone': (0.62, 0.60, 0.56), 'rock': (0.48, 0.47, 0.44), 'rock_light': (0.66, 0.64, 0.60),
    'red': (0.88, 0.16, 0.16), 'crimson': (0.72, 0.10, 0.18), 'orange': (0.98, 0.45, 0.10), 'yellow': (0.99, 0.80, 0.12),
    'gold': (0.92, 0.70, 0.20), 'green': (0.20, 0.62, 0.24), 'jungle': (0.10, 0.40, 0.18), 'leaf': (0.28, 0.66, 0.24),
    'lime': (0.60, 0.80, 0.20), 'teal': (0.08, 0.62, 0.58), 'cyan': (0.15, 0.75, 0.85), 'sky_blue': (0.32, 0.68, 0.95),
    'blue': (0.14, 0.36, 0.85), 'navy': (0.10, 0.20, 0.48), 'purple': (0.48, 0.22, 0.72), 'magenta': (0.86, 0.22, 0.56),
    'pink': (0.98, 0.52, 0.68), 'flamingo': (0.99, 0.40, 0.52), 'coral': (0.96, 0.42, 0.34),
    'glass': (0.38, 0.72, 0.88), 'glass_dark': (0.16, 0.34, 0.48), 'steel': (0.70, 0.74, 0.78), 'copper': (0.76, 0.45, 0.22),
    'terra': (0.80, 0.38, 0.24), 'brick': (0.64, 0.25, 0.20), 'lavender': (0.72, 0.58, 0.92),
}

def get_mat(key, rough=0.72, metal=0.0, emit=0.0):
    ck = (key, rough, metal, emit)
    if ck in MAT_CACHE:
        return MAT_CACHE[ck]
    m = bpy.data.materials.get('M_' + key + f'_{int(rough*100)}_{int(metal*100)}_{int(emit*100)}')
    if m is None:
        m = bpy.data.materials.new('M_' + key)
        m.use_nodes = True
        col = MAT_COLORS.get(key, (0.8, 0.8, 0.8))
        m.diffuse_color = (col[0], col[1], col[2], 1.0)
        bsdf = m.node_tree.nodes.get('Principled BSDF')
        if bsdf:
            bsdf.inputs['Base Color'].default_value = (col[0], col[1], col[2], 1.0)
            bsdf.inputs['Roughness'].default_value = rough
            bsdf.inputs['Metallic'].default_value = metal
            if emit > 0:
                ename = 'Emission Color' if 'Emission Color' in bsdf.inputs else 'Emission'
                if ename in bsdf.inputs:
                    bsdf.inputs[ename].default_value = (col[0], col[1], col[2], 1.0)
                if 'Emission Strength' in bsdf.inputs:
                    bsdf.inputs['Emission Strength'].default_value = emit
    MAT_CACHE[ck] = m
    return m

def clean_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)

def link_obj(name, verts, faces, color='white', loc=(0,0,0), rot=(0,0,0), parent=None, smooth=False, rough=0.72, metal=0.0, emit=0.0):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    if color is not None:
        obj.data.materials.append(get_mat(color, rough, metal, emit))
    if parent is not None:
        obj.parent = parent
    return obj

def make_empty(name, loc=(0,0,0), parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = 'PLAIN_AXES'
    obj.empty_display_size = 1.0
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    if parent is not None:
        obj.parent = parent
    return obj

# Geometry builders (right-handed, outward normals)
def box_vf(sx, sy, sz, center=(0,0,0)):
    hx, hy, hz = sx/2, sy/2, sz/2
    cx, cy, cz = center
    v = [
        (cx-hx, cy-hy, cz-hz), (cx+hx, cy-hy, cz-hz), (cx+hx, cy+hy, cz-hz), (cx-hx, cy+hy, cz-hz),
        (cx-hx, cy-hy, cz+hz), (cx+hx, cy-hy, cz+hz), (cx+hx, cy+hy, cz+hz), (cx-hx, cy+hy, cz+hz)
    ]
    f = [
        (0, 3, 2, 1), (4, 5, 6, 7),
        (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)
    ]
    return v, f

def box(name, sx, sy, sz, loc=(0,0,0), color='white', rot=(0,0,0), parent=None, rough=0.72, metal=0.0, emit=0.0):
    v, f = box_vf(sx, sy, sz)
    return link_obj(name, v, f, color, loc, rot, parent, False, rough, metal, emit)

def cyl_vf(r1, r2, h, n=20, z0=0.0, cap=True):
    v = []
    for i in range(n):
        a = 2*math.pi*i/n
        v.append((r1*math.cos(a), r1*math.sin(a), z0))
    for i in range(n):
        a = 2*math.pi*i/n
        v.append((r2*math.cos(a), r2*math.sin(a), z0+h))
    f = []
    for i in range(n):
        j = (i+1) % n
        f.append((i, j, n+j, n+i))
    if cap:
        if abs(r1) > 1e-5:
            f.append(tuple(reversed(range(n))))
        if abs(r2) > 1e-5:
            f.append(tuple(range(n, 2*n)))
    return v, f

def cyl(name, r1, r2, h, loc=(0,0,0), color='white', rot=(0,0,0), parent=None, n=20, smooth=True, rough=0.72, metal=0.0, emit=0.0, z0_center=True):
    # loc is center of cylinder by default
    zoff = -h/2 if z0_center else 0.0
    v, f = cyl_vf(r1, r2, h, n, z0=zoff, cap=True)
    # caps flat shading handled fine
    return link_obj(name, v, f, color, loc, rot, parent, smooth, rough, metal, emit)

def cone(name, r, h, loc=(0,0,0), color='white', rot=(0,0,0), parent=None, n=24, emit=0.0):
    # base at loc.z (center at loc.z + h/2)
    v, f = cyl_vf(r, 0.0, h, n, z0=0.0, cap=True)
    return link_obj(name, v, f, color, loc, rot, parent, True)

def sphere_vf(r, nu=18, nv=12, scale=(1,1,1)):
    v = []
    # bottom pole
    v.append((0, 0, -r*scale[2]))
    for j in range(1, nv):
        phi = -math.pi/2 + math.pi*j/nv
        z = r*math.sin(phi)
        rr = r*math.cos(phi)
        for i in range(nu):
            a = 2*math.pi*i/nu
            v.append((rr*math.cos(a)*scale[0], rr*math.sin(a)*scale[1], z*scale[2]))
    v.append((0, 0, r*scale[2]))
    top_idx = len(v) - 1
    f = []
    # bottom fan: from bottom pole (0) to ring1 -> outward normal downward
    for i in range(nu):
        j = (i+1) % nu
        f.append((0, 1+j, 1+i))
    # middle quads: ring r0 index = 1+(j-1)*nu
    for j in range(nv - 2):
        b0 = 1 + j*nu
        b1 = 1 + (j+1)*nu
        for i in range(nu):
            i2 = (i+1) % nu
            f.append((b0+i, b0+i2, b1+i2, b1+i))
    # top fan
    base = 1 + (nv-2)*nu
    for i in range(nu):
        i2 = (i+1) % nu
        f.append((base+i, base+i2, top_idx))
    return v, f

def sphere(name, r, loc=(0,0,0), color='white', scale=(1,1,1), rot=(0,0,0), parent=None, nu=18, nv=12, rough=0.7, metal=0.0, emit=0.0):
    v, f = sphere_vf(r, nu, nv, scale)
    return link_obj(name, v, f, color, loc, rot, parent, True, rough, metal, emit)

def lathe_vf(profile, n=32, angle_span=2*math.pi):
    # profile: list of (r, z). Full revolution if angle_span == 2pi
    closed = abs(angle_span - 2*math.pi) < 1e-6
    rings = n if closed else n + 1
    v = []
    for j, (r, z) in enumerate(profile):
        for i in range(rings):
            a = angle_span * i / n
            v.append((r*math.cos(a), r*math.sin(a), z))
    f = []
    lim = n if closed else n
    for j in range(len(profile)-1):
        for i in range(n):
            i2 = (i+1) % rings
            b0, b1 = j*rings, (j+1)*rings
            f.append((b0+i, b0+i2, b1+i2, b1+i))
    return v, f

def lathe(name, profile, loc=(0,0,0), color='white', rot=(0,0,0), parent=None, n=32, smooth=True):
    v, f = lathe_vf(profile, n)
    return link_obj(name, v, f, color, loc, rot, parent, smooth)

def torus(name, R, r, loc=(0,0,0), color='red', rot=(0,0,0), parent=None, n=40, m=10):
    v, f = [], []
    for i in range(n):
        a = 2*math.pi*i/n
        ca, sa = math.cos(a), math.sin(a)
        for j in range(m):
            b = 2*math.pi*j/m
            rr = R + r*math.cos(b)
            v.append((rr*ca, rr*sa, r*math.sin(b)))
    for i in range(n):
        i2 = (i+1) % n
        for j in range(m):
            j2 = (j+1) % m
            f.append((i*m+j, i2*m+j, i2*m+j2, i*m+j2))
    # check normal orientation: at a=0, b=0 -> p=(R+r,0,0). tangent_a = (0, R+r, 0); tangent_b = (0,0,r)
    # face (i,j) -> (i2,j) gives +a dir; -> (i2,j2) gives +b dir; cross(+a, +b) = (Y)x(Z) = +X outward! correct
    return link_obj(name, v, f, color, loc, rot, parent, True)

def tube(name, pts, r, color='brown', parent=None, segs=8, closed=False, taper=None):
    # tube along pts (list of (x,y,z)); taper optional list of radii per point or (r_start, r_end)
    npts = len(pts)
    if npts < 2: return None
    v, f = [], []
    # parallel transport frame
    prev_n = None
    for i in range(npts):
        p = pts[i]
        if closed:
            p_prev = pts[(i-1) % npts]; p_next = pts[(i+1) % npts]
        else:
            p_prev = pts[max(0, i-1)]; p_next = pts[min(npts-1, i+1)]
        tx, ty, tz = p_next[0]-p_prev[0], p_next[1]-p_prev[1], p_next[2]-p_prev[2]
        tl = math.sqrt(tx*tx + ty*ty + tz*tz) or 1.0
        tx, ty, tz = tx/tl, ty/tl, tz/tl
        if prev_n is None:
            # choose normal not parallel to tangent
            ax, ay, az = (0,0,1) if abs(tz) < 0.9 else (1,0,0)
            # n = t x a
            nx, ny, nz = ty*az - tz*ay, tz*ax - tx*az, tx*ay - ty*ax
            nl = math.sqrt(nx*nx+ny*ny+nz*nz) or 1.0
            nx, ny, nz = nx/nl, ny/nl, nz/nl
        else:
            # project prev_n perpendicular to t
            dot = prev_n[0]*tx + prev_n[1]*ty + prev_n[2]*tz
            nx, ny, nz = prev_n[0]-dot*tx, prev_n[1]-dot*ty, prev_n[2]-dot*tz
            nl = math.sqrt(nx*nx+ny*ny+nz*nz) or 1.0
            nx, ny, nz = nx/nl, ny/nl, nz/nl
        prev_n = (nx, ny, nz)
        # b = t x n
        bx, by, bz = ty*nz - tz*ny, tz*nx - tx*nz, tx*ny - ty*nx
        rad = r
        if taper is not None:
            t0, t1 = taper
            k = i / max(1, npts-1)
            rad = t0 + (t1-t0)*k
        for s in range(segs):
            a = 2*math.pi*s/segs
            ca, sa = math.cos(a), math.sin(a)
            v.append((p[0] + rad*(ca*nx + sa*bx), p[1] + rad*(ca*ny + sa*by), p[2] + rad*(ca*nz + sa*bz)))
    rings = npts if closed else npts - 1
    for i in range(rings):
        i2 = (i+1) % npts
        for s in range(segs):
            s2 = (s+1) % segs
            f.append((i*segs+s, i*segs+s2, i2*segs+s2, i2*segs+s))
    if not closed:
        f.append(tuple(reversed(range(segs))))
        f.append(tuple(range((npts-1)*segs, npts*segs)))
    # winding check: ring i point s at angle a -> tangent_ring is direction increasing a; tangent_along is i+1 - i
    # cross(b - a, next_ring - a): let's check simple straight tube along Z (t=(0,0,1), n=(1,0,0), b=(0,1,0)): point(s) = (cos a, sin a, z)
    # edge1 = p(s2)-p(s) ~ (-sin a, cos a, 0), edge2 = p_next_ring - p(s) ~ (0,0,dz)
    # cross(edge1, edge2) = (cos a * dz, sin a * dz, 0) -> outward! Because face (i*segs+s, i*segs+s2, i2*segs+s2, i2*segs+s) goes s->s2 then i->i2: cross(s2-s, next-s) = outward! Yes!
    return link_obj(name, v, f, color, parent=parent, smooth=True)

def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB')
    print('EXPORTED', filename, round(os.path.getsize(path)/1024, 1), 'KB', flush=True)

# Helpers for compound shapes
def add_tree_canopy(parent, x, y, z, scale=1.0, col='leaf'):
    cyl(f'trunk_{x:.1f}_{y:.1f}', 0.22*scale, 0.15*scale, 2.2*scale, (x, y, z+1.1*scale), 'brown', parent=parent, n=8)
    sphere(f'canopy_{x:.1f}_{y:.1f}', 1.6*scale, (x, y, z+2.8*scale), col, scale=(1,1,0.85), parent=parent, nu=12, nv=8)
    sphere(f'canopy2_{x:.1f}_{y:.1f}', 1.1*scale, (x+0.9*scale, y+0.5*scale, z+3.4*scale), col, parent=parent, nu=10, nv=8)

def add_flag(parent, x, y, z, h=6.0, col='red'):
    cyl(f'pole_{x}_{y}', 0.06, 0.05, h, (x, y, z+h/2), 'steel', parent=parent, n=8)
    # flag waving along +X
    v = [(0,0,0), (1.6,0,-0.1), (1.5,0,-0.8), (0,0,-1.0)]
    v = [(px+x, py+y, pz+z+h-0.2) for (px,py,pz) in v]
    f = [(0,1,2,3)]
    # double-sided small box for flag
    box('flag_cloth', 1.5, 0.04, 0.9, (x+0.75, y, z+h-0.65), col, parent=parent)

def add_bench(parent, x, y, z, rot=0.0):
    e = make_empty(f'bench_{x:.1f}_{y:.1f}', (x,y,z), parent)
    e.rotation_euler = (0, 0, rot)
    box('seat', 2.2, 0.55, 0.08, (0,0,0.48), 'wood', parent=e)
    box('back', 2.2, 0.08, 0.5, (0,0.24,0.76), 'wood', parent=e)
    for sx in (-0.9, 0.9):
        box('leg', 0.08, 0.5, 0.48, (sx,0,0.24), 'black', parent=e)
        box('leg', 0.08, 0.5, 0.48, (sx,0.22,0.5), 'black', parent=e)

def add_lamp_post(parent, x, y, z=0.0, h=5.0):
    cyl('lp_pole', 0.09, 0.06, h, (x,y,z+h/2), 'dark_grey', parent=parent, n=8)
    sphere('lp_glow', 0.28, (x,y,z+h+0.1), 'yellow', parent=parent, nu=10, nv=8, emit=2.5)

# ===================== ANIMALS =====================
# Convention for quadrupeds: length along Y (head toward -Y = front in Blender -> Three.js +Z? Wait: Blender -Y maps to Three.js +Z! So head at -Y means facing +Z in Three.js, consistent with lookAt!)
def build_panda():
    e = make_empty('Root')
    # sitting chubby panda, facing -Y (front)
    sphere('body', 0.72, (0, 0, 0.72), 'white', scale=(1.0, 0.92, 1.12), parent=e)
    # black belly band / shoulder band
    sphere('shoulder_band', 0.68, (0, -0.04, 1.02), 'black', scale=(1.02, 0.94, 0.52), parent=e)
    sphere('head', 0.52, (0, -0.08, 1.68), 'white', scale=(1.08, 0.98, 0.95), parent=e)
    for sx in (-0.34, 0.34):
        sphere('ear', 0.18, (sx, -0.02, 2.08), 'black', parent=e, nu=12, nv=8)
        sphere('eye_patch', 0.14, (sx*0.58, -0.53, 1.74), 'black', scale=(0.85, 0.45, 1.2), rot=(0, sx*0.8, 0), parent=e)
        sphere('eye', 0.045, (sx*0.58, -0.60, 1.75), 'white', parent=e, nu=8, nv=6)
        sphere('arm', 0.25, (sx*1.85, -0.28, 1.0), 'black', scale=(0.85, 0.85, 1.6), rot=(-0.4, -sx*0.35, 0), parent=e)
        sphere('leg', 0.28, (sx*1.55, -0.42, 0.28), 'black', scale=(0.9, 1.25, 0.8), parent=e)
    sphere('nose', 0.08, (0, -0.60, 1.62), 'black', scale=(1.3, 0.8, 0.8), parent=e, nu=10, nv=8)
    sphere('tail', 0.14, (0, 0.68, 0.42), 'white', parent=e, nu=10, nv=8)
    # bamboo stick
    cyl('bamboo', 0.045, 0.045, 1.1, (0.35, -0.68, 0.85), 'green', rot=(0.5, 0.4, 0), parent=e, n=8)
    export_glb('panda.glb')

def build_koala():
    e = make_empty('Root')
    # tree trunk
    cyl('trunk', 0.28, 0.20, 3.2, (0, 0.25, 1.6), 'brown', parent=e, n=12)
    cyl('branch', 0.10, 0.04, 1.4, (0.5, 0.25, 2.3), 'brown', rot=(0, 1.0, 0), parent=e, n=8)
    sphere('gum_leaf1', 0.65, (0.9, 0.25, 2.8), 'leaf', scale=(1, 0.8, 0.45), parent=e, nu=12, nv=8)
    sphere('gum_leaf2', 0.6, (-0.5, 0.3, 3.0), 'leaf', scale=(1, 0.8, 0.45), parent=e, nu=12, nv=8)
    # koala clinging to front of trunk (-Y side)
    sphere('kbody', 0.42, (0, -0.32, 1.25), 'grey', scale=(0.95, 0.85, 1.35), parent=e)
    sphere('kbelly', 0.32, (0, -0.46, 1.2), 'light_grey', scale=(0.85, 0.6, 1.1), parent=e)
    sphere('khead', 0.36, (0, -0.38, 1.98), 'grey', scale=(1.1, 0.95, 1.0), parent=e)
    for sx in (-0.36, 0.36):
        sphere('kear', 0.20, (sx, -0.34, 2.12), 'grey', scale=(1.0, 0.5, 1.05), parent=e, nu=12, nv=8)
        sphere('kear_in', 0.13, (sx, -0.43, 2.12), 'pure_white', scale=(1.0, 0.35, 1.0), parent=e, nu=10, nv=8)
        sphere('karm', 0.13, (sx*0.85, -0.05, 1.48), 'dark_grey', scale=(1, 1.4, 1.6), parent=e)
        sphere('kleg', 0.14, (sx*0.8, -0.15, 0.85), 'dark_grey', parent=e)
        sphere('keye', 0.035, (sx*0.42, -0.70, 2.05), 'black', parent=e, nu=8, nv=6)
    sphere('knose', 0.11, (0, -0.73, 1.95), 'black', scale=(0.85, 0.7, 1.25), parent=e, nu=10, nv=8)
    export_glb('koala.glb')

def build_giraffe():
    e = make_empty('Root')
    # legs (height 2.2)
    for sx in (-0.38, 0.38):
        for sy in (-0.68, 0.68):
            cyl('gleg', 0.11, 0.085, 2.2, (sx, sy, 1.1), 'tan', parent=e, n=10)
            cyl('gfoot', 0.11, 0.12, 0.18, (sx, sy, 0.09), 'dark_brown', parent=e, n=10)
    # torso along Y
    sphere('gtorso', 0.62, (0, 0, 2.5), 'tan', scale=(0.85, 1.65, 1.0), rot=(0.14, 0, 0), parent=e)
    # spots on torso (flattened darker spheres)
    for i, (sx, sy, sz) in enumerate([(-0.51,-0.4,2.6), (-0.52,0.3,2.4), (0.52,-0.2,2.65), (0.52,0.45,2.5), (0,0.2,3.1), (-0.3,0.7,2.9), (0.3,-0.6,2.9)]):
        sphere(f'gspot{i}', 0.2, (sx, sy, sz), 'brown', scale=(0.35, 1.0, 0.85), parent=e, nu=8, nv=6)
    # neck rising forward (-Y) and up
    neck_pts = [(0, -0.75, 2.9), (0, -0.98, 3.6), (0, -1.15, 4.3), (0, -1.32, 5.0), (0, -1.42, 5.55)]
    tube('gneck', neck_pts, 0.22, 'tan', parent=e, segs=10, taper=(0.28, 0.18))
    # mane along back of neck
    for i, (x,y,z) in enumerate(neck_pts[1:]):
        box('mane', 0.08, 0.18, 0.32, (x, y+0.19, z), 'brown', parent=e)
    # head
    sphere('ghead', 0.28, (0, -1.5, 5.62), 'tan', scale=(0.85, 1.35, 0.95), parent=e)
    sphere('snout', 0.2, (0, -1.82, 5.55), 'tan', scale=(0.9, 1.1, 0.85), parent=e)
    for sx in (-0.13, 0.13):
        cyl('ossicone', 0.035, 0.03, 0.35, (sx, -1.42, 5.98), 'brown', parent=e, n=6)
        sphere('ossball', 0.06, (sx, -1.42, 6.15), 'dark_brown', parent=e, nu=8, nv=6)
        sphere('gir_ear', 0.14, (sx*2.6, -1.42, 5.75), 'tan', scale=(1.4, 0.5, 0.6), parent=e, nu=10, nv=6)
        sphere('gir_eye', 0.04, (sx*1.5, -1.68, 5.72), 'black', parent=e, nu=8, nv=6)
    # tail
    tube('gtail', [(0, 0.95, 2.7), (0, 1.25, 2.3), (0, 1.3, 1.85)], 0.045, 'tan', parent=e, segs=6)
    sphere('gtailtuft', 0.11, (0, 1.3, 1.8), 'dark_brown', scale=(0.8, 0.8, 1.4), parent=e, nu=8, nv=6)
    export_glb('giraffe.glb')

def build_elephant():
    e = make_empty('Root')
    for sx in (-0.62, 0.62):
        for sy in (-0.75, 0.75):
            cyl('eleg', 0.27, 0.32, 1.55, (sx, sy, 0.775), 'grey', parent=e, n=14)
            cyl('etoenail', 0.33, 0.33, 0.14, (sx, sy-0.03, 0.07), 'cream', parent=e, n=12)
    sphere('ebody', 1.15, (0, 0.1, 2.05), 'grey', scale=(0.95, 1.3, 1.0), parent=e, nu=20, nv=14)
    sphere('ehead', 0.85, (0, -1.32, 2.35), 'grey', scale=(0.95, 1.0, 1.05), parent=e, nu=18, nv=12)
    # big ears
    for sx in (-0.88, 0.88):
        sphere('eear', 0.62, (sx, -1.1, 2.4), 'grey', scale=(0.22, 1.0, 1.15), rot=(0, sx*0.18, 0), parent=e, nu=14, nv=10)
        sphere('eeye', 0.055, (sx*0.46, -1.95, 2.55), 'black', parent=e, nu=8, nv=6)
    # trunk curving down and slightly forward
    tube('etrunk', [(0, -2.0, 2.15), (0, -2.28, 1.7), (0, -2.32, 1.1), (0, -2.26, 0.6), (0, -2.45, 0.38), (0, -2.65, 0.55)], 0.22, 'grey', parent=e, segs=10, taper=(0.26, 0.10))
    # tusks
    for sx in (-0.3, 0.3):
        tube('tusk', [(sx, -2.0, 1.85), (sx*1.2, -2.45, 1.55), (sx*1.4, -2.85, 1.72)], 0.07, 'cream', parent=e, segs=8, taper=(0.075, 0.02))
    tube('etail', [(0, 1.48, 2.35), (0, 1.68, 1.9), (0, 1.66, 1.4)], 0.05, 'grey', parent=e, segs=6)
    export_glb('elephant.glb')

def build_tiger(variant='orange'):
    e = make_empty('Root')
    body_c = 'orange' if variant == 'orange' else 'white'
    stripe_c = 'black' if variant == 'orange' else 'dark_grey'
    sphere('tbody', 0.55, (0, 0, 0.85), body_c, scale=(0.82, 1.95, 0.92), parent=e)
    sphere('tbelly', 0.42, (0, 0, 0.7), 'cream' if variant=='orange' else 'pure_white', scale=(0.85, 1.7, 0.7), parent=e)
    for sx in (-0.28, 0.28):
        for sy in (-0.62, 0.62):
            cyl('tleg', 0.14, 0.11, 0.72, (sx, sy, 0.36), body_c, parent=e, n=10)
            sphere('tpaw', 0.14, (sx, sy-0.06, 0.08), body_c, scale=(1,1.2,0.6), parent=e, nu=10, nv=6)
    sphere('thead', 0.38, (0, -1.05, 1.12), body_c, scale=(1.05, 1.0, 0.95), parent=e)
    sphere('tmuzzle', 0.22, (0, -1.36, 1.02), 'cream', scale=(1.2, 0.85, 0.8), parent=e)
    sphere('tnose', 0.06, (0, -1.53, 1.08), 'pink', parent=e, nu=8, nv=6)
    for sx in (-0.22, 0.22):
        sphere('tear', 0.12, (sx, -0.98, 1.46), stripe_c, parent=e, nu=10, nv=6)
        sphere('teye', 0.04, (sx*0.65, -1.36, 1.2), 'yellow', parent=e, nu=8, nv=6)
    # stripes along body
    for i, sy in enumerate([-0.7, -0.42, -0.14, 0.14, 0.42, 0.7]):
        torus(f'tstripe{i}', 0.47, 0.045, (0, sy, 0.86), stripe_c, rot=(math.pi/2, 0, 0), parent=e, n=20, m=6)
    # tail
    tube('ttail', [(0, 1.05, 0.95), (0, 1.45, 1.1), (0, 1.75, 1.35), (0, 1.9, 1.55)], 0.055, stripe_c, parent=e, segs=6)
    export_glb(f'tiger_{variant}.glb')

def build_zebra():
    e = make_empty('Root')
    sphere('zbody', 0.5, (0, 0, 1.25), 'white', scale=(0.8, 1.7, 0.9), parent=e)
    for sx in (-0.24, 0.24):
        for sy in (-0.52, 0.52):
            cyl('zleg', 0.085, 0.065, 1.15, (sx, sy, 0.58), 'white', parent=e, n=10)
            cyl('zhoof', 0.08, 0.09, 0.12, (sx, sy, 0.06), 'black', parent=e, n=8)
    tube('zneck', [(0, -0.62, 1.45), (0, -0.88, 1.95), (0, -1.0, 2.3)], 0.2, 'white', parent=e, segs=10, taper=(0.26, 0.18))
    sphere('zhead', 0.2, (0, -1.18, 2.32), 'white', scale=(0.85, 1.6, 0.9), rot=(0.4, 0, 0), parent=e)
    sphere('zmuzzle', 0.13, (0, -1.46, 2.18), 'dark_grey', scale=(0.9, 1, 0.9), parent=e, nu=10, nv=6)
    for sx in (-0.1, 0.1):
        cone('zear', 0.06, 0.22, (sx, -1.02, 2.48), 'white', parent=e, n=8)
    for sy in [-0.65, -0.42, -0.18, 0.06, 0.3, 0.55, 0.75]:
        torus('zstripe', 0.43, 0.035, (0, sy, 1.26), 'black', rot=(math.pi/2, 0, 0), parent=e, n=18, m=5)
    box('zmane', 0.08, 0.5, 0.42, (0, -0.78, 2.02), 'black', rot=(-0.45, 0, 0), parent=e)
    tube('ztail', [(0, 0.85, 1.35), (0, 1.08, 0.95)], 0.04, 'black', parent=e, segs=6)
    export_glb('zebra.glb')

def build_flamingo():
    e = make_empty('Root')
    sphere('fbody', 0.32, (0, 0, 0.95), 'flamingo', scale=(0.85, 1.35, 0.9), parent=e)
    sphere('fwing', 0.26, (0, 0.06, 0.98), 'coral', scale=(0.92, 1.15, 0.65), parent=e, nu=12, nv=8)
    # S neck
    tube('fneck', [(0, -0.32, 1.05), (0, -0.48, 1.35), (0, -0.42, 1.65), (0, -0.32, 1.85)], 0.055, 'flamingo', parent=e, segs=8)
    sphere('fhead', 0.09, (0, -0.36, 1.88), 'flamingo', parent=e, nu=10, nv=8)
    tube('fbeak', [(0, -0.44, 1.88), (0, -0.62, 1.85), (0, -0.68, 1.76)], 0.04, 'black', parent=e, segs=6, taper=(0.05, 0.02))
    for sx in (-0.09, 0.09):
        cyl('fleg', 0.018, 0.015, 0.85, (sx, 0, 0.42), 'pink', parent=e, n=6)
        box('ffoot', 0.1, 0.14, 0.02, (sx, -0.03, 0.01), 'pink', parent=e)
    export_glb('flamingo.glb')

def build_swan(variant='white'):
    e = make_empty('Root')
    bc = 'white' if variant == 'white' else 'black'
    bc_body = 'pure_white' if variant == 'white' else 'dark_grey'
    sphere('sbody', 0.45, (0, 0, 0.22), bc_body, scale=(0.85, 1.35, 0.72), parent=e)
    for sx in (-0.25, 0.25):
        sphere('swing', 0.32, (sx, 0.08, 0.32), bc_body, scale=(0.55, 1.2, 0.7), rot=(0, sx*0.9, 0), parent=e)
    tube('sneck', [(0, -0.42, 0.3), (0, -0.62, 0.55), (0, -0.58, 0.85), (0, -0.46, 1.05)], 0.075, bc_body, parent=e, segs=8)
    sphere('shead', 0.11, (0, -0.5, 1.08), bc_body, scale=(1, 1.2, 1), parent=e, nu=10, nv=8)
    cone('sbeak', 0.055, 0.24, (0, -0.58, 1.02), 'orange' if variant=='white' else 'red', rot=(math.pi/2 + 0.4, 0, 0), parent=e, n=8)
    export_glb(f'swan_{variant}.glb')

def build_dino():
    e = make_empty('Root')
    # T-rex facing -Y
    for sx in (-0.68, 0.68):
        sphere('dthigh', 0.62, (sx, 0.35, 1.85), 'jungle', scale=(0.72, 1.0, 1.35), parent=e)
        cyl('dshin', 0.3, 0.22, 1.3, (sx, 0.2, 0.8), 'jungle', parent=e, n=12)
        sphere('dfoot', 0.36, (sx, -0.05, 0.18), 'dark_brown', scale=(1.0, 1.5, 0.5), parent=e)
    sphere('dbody', 1.25, (0, 0.5, 2.9), 'jungle', scale=(0.85, 1.5, 0.95), rot=(0.35, 0, 0), parent=e)
    # tail
    tube('dtail', [(0, 1.8, 2.7), (0, 3.2, 2.35), (0, 4.6, 1.95), (0, 6.0, 1.75)], 0.7, 'jungle', parent=e, segs=12, taper=(0.75, 0.08))
    # neck & huge head
    tube('dneck', [(0, -0.6, 3.2), (0, -1.4, 3.8), (0, -2.1, 4.2)], 0.65, 'jungle', parent=e, segs=12, taper=(0.7, 0.5))
    sphere('dhead', 0.95, (0, -2.7, 4.35), 'jungle', scale=(0.82, 1.45, 0.78), parent=e)
    # lower jaw
    box('djaw', 1.15, 1.9, 0.32, (0, -2.85, 3.85), 'jungle', rot=(-0.18, 0, 0), parent=e)
    box('dmouth', 1.0, 1.6, 0.12, (0, -2.85, 4.02), 'crimson', parent=e)
    for i in range(6):
        for sx in (-0.46, 0.46):
            cone('dtooth', 0.06, 0.2, (sx, -2.15 - i*0.26, 4.05), 'cream', rot=(math.pi, 0, 0), parent=e, n=6)
    for sx in (-0.62, 0.62):
        sphere('deye', 0.14, (sx, -2.75, 4.62), 'yellow', parent=e, nu=10, nv=8)
        sphere('dpupil', 0.07, (sx*1.12, -2.8, 4.62), 'black', parent=e, nu=8, nv=6)
        # tiny arms
        tube('darm', [(sx*1.5, -1.1, 2.95), (sx*1.9, -1.6, 2.65), (sx*1.85, -1.95, 2.8)], 0.12, 'jungle', parent=e, segs=6)
    export_glb('dino_trex.glb')

def build_antelope():
    e = make_empty('Root')
    sphere('abody', 0.42, (0, 0, 1.05), 'sand', scale=(0.8, 1.6, 0.85), parent=e)
    sphere('abelly', 0.32, (0, 0, 0.95), 'cream', scale=(0.85, 1.5, 0.65), parent=e)
    for sx in (-0.2, 0.2):
        for sy in (-0.42, 0.42):
            cyl('aleg', 0.06, 0.045, 1.0, (sx, sy, 0.5), 'tan', parent=e, n=8)
    tube('aneck', [(0, -0.5, 1.2), (0, -0.68, 1.75)], 0.15, 'sand', parent=e, segs=8)
    sphere('ahead', 0.16, (0, -0.85, 1.82), 'sand', scale=(0.85, 1.4, 0.9), parent=e)
    for sx in (-0.09, 0.09):
        tube('ahorn', [(sx, -0.8, 1.96), (sx*1.5, -0.68, 2.35), (sx*0.9, -0.78, 2.65)], 0.03, 'black', parent=e, segs=6, taper=(0.035, 0.01))
    export_glb('antelope.glb')

# ===================== VEHICLES =====================
# Forward direction: Blender -Y -> glTF/Three.js +Z (matches Object3D.lookAt target direction!)
def build_coaster_car():
    e = make_empty('Root')
    # sleek body 2.1m wide, 3.2m long
    box('chassis', 1.9, 2.8, 0.35, (0, 0, 0.55), 'dark_grey', parent=e)
    # nose wedge tapered via sphere scaled + box
    sphere('nose_shell', 1.0, (0, -0.5, 0.88), 'red', scale=(0.95, 1.65, 0.38), parent=e)
    box('body_back', 1.85, 1.8, 0.55, (0, 0.45, 0.9), 'red', parent=e)
    box('stripe_trim', 1.92, 2.0, 0.12, (0, 0.1, 1.05), 'yellow', parent=e)
    box('windshield', 1.5, 0.12, 0.45, (0, -1.05, 1.25), 'glass_dark', rot=(0.45, 0, 0), parent=e, rough=0.25)
    # 2 rows of seats + harness
    for row_y in (-0.35, 0.65):
        for sx in (-0.42, 0.42):
            box('seat_pad', 0.68, 0.62, 0.16, (sx, row_y, 1.12), 'navy', parent=e)
            box('seat_back', 0.68, 0.16, 0.68, (sx, row_y+0.28, 1.48), 'navy', parent=e)
            # OTSR restraint bar
            tube('harness', [(sx-0.24, row_y+0.2, 1.78), (sx-0.24, row_y-0.22, 1.68), (sx+0.24, row_y-0.22, 1.68), (sx+0.24, row_y+0.2, 1.78)], 0.035, 'yellow', parent=e, segs=6)
    # headlights
    for sx in (-0.6, 0.6):
        sphere('headlight', 0.11, (sx, -1.55, 0.85), 'yellow', parent=e, nu=8, nv=6, emit=2.0)
    # wheel bogies
    for sy in (-0.85, 0.85):
        box('bogie', 1.6, 0.5, 0.22, (0, sy, 0.3), 'steel', parent=e)
    export_glb('coaster_car.glb')

def build_train_loco():
    e = make_empty('Root')
    # length ~6m along Y (front at -Y)
    box('frame', 2.2, 6.0, 0.35, (0, 0, 0.65), 'dark_grey', parent=e)
    # boiler horizontal along Y
    cyl('boiler', 0.95, 0.95, 3.4, (0, -1.1, 1.65), 'jungle', rot=(math.pi/2, 0, 0), parent=e, n=20)
    cyl('smokebox_front', 0.98, 0.98, 0.25, (0, -2.85, 1.65), 'black', rot=(math.pi/2, 0, 0), parent=e, n=20)
    sphere('lamp_front', 0.22, (0, -3.02, 2.05), 'yellow', parent=e, emit=3.0)
    # chimney stack
    cyl('chimney', 0.3, 0.42, 1.2, (0, -2.0, 2.85), 'black', parent=e, n=12)
    # brass steam dome
    sphere('dome', 0.42, (0, -0.9, 2.6), 'gold', scale=(1, 1, 0.8), parent=e, metal=0.4, rough=0.35)
    # cab
    box('cab_body', 2.3, 2.2, 1.8, (0, 1.6, 1.75), 'red', parent=e)
    box('cab_roof', 2.6, 2.6, 0.22, (0, 1.6, 2.85), 'jungle', parent=e)
    box('cab_window_l', 0.06, 1.0, 0.7, (-1.16, 1.6, 2.15), 'glass', parent=e)
    box('cab_window_r', 0.06, 1.0, 0.7, (1.16, 1.6, 2.15), 'glass', parent=e)
    # cowcatcher wedge
    for i in range(5):
        x = -0.9 + i*0.45
        box('catcher_bar', 0.08, 0.9, 0.5, (x, -3.15, 0.45), 'red', rot=(0.55, 0, 0), parent=e)
    # wheels (6 big + small)
    for sy, r in [(-1.8, 0.48), (-0.5, 0.55), (0.9, 0.55), (2.0, 0.48)]:
        for sx in (-1.12, 1.12):
            cyl('wheel', r, r, 0.18, (sx, sy, r), 'dark_grey', rot=(0, math.pi/2, 0), parent=e, n=14)
            cyl('hub', r*0.45, r*0.45, 0.22, (sx*1.03, sy, r), 'red', rot=(0, math.pi/2, 0), parent=e, n=10)
    export_glb('train_loco.glb')

def build_train_car():
    e = make_empty('Root')
    # length ~5.4m
    box('car_floor', 2.2, 5.4, 0.25, (0, 0, 0.75), 'wood', parent=e)
    box('car_side_l', 0.1, 5.3, 0.65, (-1.05, 0, 1.2), 'jungle', parent=e)
    box('car_side_r', 0.1, 5.3, 0.65, (1.05, 0, 1.2), 'jungle', parent=e)
    box('car_end_a', 2.2, 0.1, 0.85, (0, 2.65, 1.3), 'jungle', parent=e)
    # canopy posts + curved roof
    for sx in (-1.0, 1.0):
        for sy in (-2.4, -0.8, 0.8, 2.4):
            cyl('canopy_post', 0.045, 0.045, 1.7, (sx, sy, 2.1), 'steel', parent=e, n=6)
    box('canopy_roof', 2.5, 5.8, 0.16, (0, 0, 2.98), 'yellow', parent=e)
    box('canopy_ridge', 1.3, 5.8, 0.14, (0, 0, 3.08), 'orange', parent=e)
    # 4 rows of open bench seats
    for sy in (-1.9, -0.65, 0.65, 1.9):
        box('bench_seat', 1.9, 0.5, 0.12, (0, sy, 1.18), 'wood', parent=e)
        box('bench_back', 1.9, 0.1, 0.45, (0, sy+0.22, 1.42), 'wood', parent=e)
    for sy in (-1.6, 1.6):
        for sx in (-1.1, 1.1):
            cyl('cwheel', 0.36, 0.36, 0.2, (sx, sy, 0.36), 'dark_grey', rot=(0, math.pi/2, 0), parent=e, n=12)
    export_glb('train_car.glb')

def build_cable_car():
    e = make_empty('Root')
    # hanger arm from cable (z ~ 4.2) down to cabin roof (z ~ 2.7)
    cyl('hanger_rod', 0.09, 0.09, 1.8, (0, 0, 3.55), 'dark_grey', parent=e, n=10)
    box('hanger_grip', 0.5, 0.9, 0.28, (0, 0, 4.42), 'dark_grey', parent=e)
    box('arm_brace', 1.5, 0.12, 0.12, (0, 0, 2.85), 'steel', parent=e)
    # cabin body (length 3.8 along Y, width 2.3)
    box('cabin_lower', 2.25, 3.7, 1.05, (0, 0, 1.3), 'yellow', parent=e)
    # panoramic windows band
    box('cabin_glass', 2.15, 3.6, 1.0, (0, 0, 2.25), 'glass', parent=e, rough=0.2)
    box('cabin_roof', 2.4, 3.95, 0.26, (0, 0, 2.85), 'orange', parent=e)
    box('cabin_belt', 2.3, 3.75, 0.14, (0, 0, 1.82), 'orange', parent=e)
    # window mullions
    for sy in (-1.2, -0.4, 0.4, 1.2):
        for sx in (-1.09, 1.09):
            box('mullion', 0.06, 0.08, 1.0, (sx, sy, 2.25), 'yellow', parent=e)
    export_glb('cable_car.glb')

def build_flume_boat():
    e = make_empty('Root')
    # 6-seat round-ish water coaster boat, nose at -Y
    sphere('hull', 1.1, (0, 0, 0.45), 'sky_blue', scale=(0.95, 1.9, 0.42), parent=e)
    box('inner_floor', 1.5, 2.8, 0.12, (0, 0, 0.62), 'blue', parent=e)
    for sy in (-0.85, 0.0, 0.85):
        box('seat_back', 1.55, 0.14, 0.45, (0, sy+0.2, 0.92), 'yellow', parent=e)
        # 2 riders torso+head
        for sx in (-0.38, 0.38):
            sphere('rider_body', 0.22, (sx, sy, 0.95), 'orange' if sx<0 else 'red', scale=(0.9, 0.8, 1.3), parent=e, nu=10, nv=8)
            sphere('rider_head', 0.16, (sx, sy, 1.36), 'cream', parent=e, nu=10, nv=8)
            sphere('life_vest', 0.23, (sx, sy-0.04, 0.98), 'orange', scale=(0.95, 0.8, 0.85), parent=e, nu=10, nv=8)
    export_glb('flume_boat.glb')

# ===================== ANIMATED RIDES =====================
def make_horse(parent, x, y, z, angle, body_col, idx):
    # horse positioned in local coords around carousel circle, parented to Spinner
    he = make_empty(f'Horse_{idx}', (x, y, z), parent)
    he.rotation_euler = (0, 0, angle)
    # horse faces tangentially (+X local)
    sphere('h_body', 0.45, (0, 0, 1.55), body_col, scale=(1.45, 0.62, 0.85), parent=he)
    tube('h_neck', [(0.48, 0, 1.7), (0.78, 0, 2.15)], 0.18, body_col, parent=he, segs=8)
    sphere('h_head', 0.2, (0.95, 0, 2.22), body_col, scale=(1.35, 0.75, 0.85), rot=(0, 0.4, 0), parent=he)
    box('h_mane', 0.4, 0.08, 0.35, (0.68, 0, 2.05), 'gold', rot=(0, -0.5, 0), parent=he)
    for lx, ly in [(-0.38, -0.16), (-0.38, 0.16), (0.38, -0.16), (0.38, 0.16)]:
        box('h_leg', 0.1, 0.1, 0.85, (lx + (0.12 if lx>0 else -0.1), ly, 0.98), body_col, rot=(0, 0.25 if lx>0 else -0.3, 0), parent=he)
    # saddle
    box('h_saddle', 0.42, 0.55, 0.16, (-0.05, 0, 1.88), 'crimson', parent=he)
    # pole through horse
    cyl('h_pole', 0.045, 0.045, 4.6, (0, 0, 2.3), 'gold', parent=he, n=8, metal=0.3, rough=0.4)
    return he

def build_carousel():
    e = make_empty('Root')
    # static base steps
    cyl('base_step1', 10.5, 10.5, 0.35, (0, 0, 0.175), 'stone', parent=e, n=48)
    cyl('base_step2', 9.6, 9.6, 0.3, (0, 0, 0.5), 'cream', parent=e, n=48)
    spinner = make_empty('Spinner', (0, 0, 0.65), parent=e)
    cyl('deck', 8.8, 8.8, 0.22, (0, 0, 0.11), 'wood', parent=spinner, n=48)
    cyl('trim_ring', 8.95, 8.95, 0.25, (0, 0, 0.12), 'gold', parent=spinner, n=48)
    # center drum (mirrors / panels)
    cyl('center_core', 2.6, 2.6, 4.8, (0, 0, 2.4), 'crimson', parent=spinner, n=24)
    for i in range(10):
        a = 2*math.pi*i/10
        # mirror panels
        box(f'mirror_{i}', 1.3, 0.08, 2.4, (2.6*math.cos(a), 2.6*math.sin(a), 2.5), 'glass', rot=(0, 0, a+math.pi/2), parent=spinner, rough=0.15)
    # outer poles & canopy rim
    R_horse = 6.4
    for i in range(12):
        a = 2*math.pi*i/12
        x, y = R_horse*math.cos(a), R_horse*math.sin(a)
        if i % 2 == 0:
            colors = ['pure_white', 'pink', 'cream', 'sky_blue', 'lavender', 'yellow']
            make_horse(spinner, x, y, 0.2, a + math.pi/2, colors[i//2], i)
        else:
            cyl(f'pole_only_{i}', 0.05, 0.05, 5.2, (x, y, 2.6), 'gold', parent=spinner, n=8)
    # ornate canopy (cone roof + scalloped fascia)
    cyl('canopy_fascia', 9.6, 9.6, 0.9, (0, 0, 5.6), 'red', parent=spinner, n=48)
    torus('fascia_gold_top', 9.65, 0.12, (0, 0, 6.05), 'gold', parent=spinner, n=48, m=8)
    torus('fascia_gold_bot', 9.65, 0.12, (0, 0, 5.15), 'gold', parent=spinner, n=48, m=8)
    cone('canopy_cone', 9.6, 4.2, (0, 0, 6.05), 'crimson', parent=spinner, n=48)
    cone('canopy_inner_stripe', 6.2, 2.72, (0, 0, 6.06), 'cream', parent=spinner, n=48)
    cone('top_finial', 0.55, 1.4, (0, 0, 10.2), 'gold', parent=spinner, n=16)
    # pennant flags around rim
    for i in range(16):
        a = 2*math.pi*i/16
        cyl(f'pen_pole{i}', 0.035, 0.03, 1.2, (9.4*math.cos(a), 9.4*math.sin(a), 6.5), 'gold', parent=spinner, n=6)
        sphere(f'bulb{i}', 0.18, (9.5*math.cos(a), 9.5*math.sin(a), 5.65), 'yellow', parent=spinner, nu=8, nv=6, emit=3.0)
    export_glb('carousel.glb')

def build_ferris_wheel():
    e = make_empty('Root')
    H = 22.0
    R = 18.0
    # boarding platform
    box('fw_platform', 18, 12, 0.5, (0, 0, 0.25), 'stone', parent=e)
    box('fw_stage', 8, 5, 0.4, (0, -4.5, 0.7), 'wood', parent=e)
    # A-frame supports on Y = ±4.5 (Blender Y -> glTF Z) so wheel spins in Blender XZ plane (glTF XY)
    for sy in (-4.5, 4.5):
        for sx in (-9, 9):
            tube('support_leg', [(sx, sy*1.4, 0.5), (0, sy, H)], 0.45, 'pure_white', parent=e, segs=10)
        box('cross_tie', 10, 0.3, 0.3, (0, sy*1.2, 7.0), 'light_grey', parent=e)
    # hub axle along Blender Y
    cyl('hub_axle', 0.7, 0.7, 11.0, (0, 0, H), 'yellow', rot=(math.pi/2, 0, 0), parent=e, n=16)
    wheel = make_empty('Wheel', (0, 0, H), parent=e)
    # 2 rims in Blender XZ plane -> torus default in XY plane rotated around X by 90deg -> lies in XZ plane!
    for sy in (-1.6, 1.6):
        torus(f'rim_{sy}', R, 0.28, (0, sy, 0), 'red', rot=(math.pi/2, 0, 0), parent=wheel, n=64, m=8)
        torus(f'rim_inner_{sy}', R*0.65, 0.16, (0, sy, 0), 'white', rot=(math.pi/2, 0, 0), parent=wheel, n=48, m=6)
    # spokes
    NC = 12
    cabin_colors = ['red', 'orange', 'yellow', 'green', 'sky_blue', 'purple']
    for i in range(NC):
        a = 2*math.pi*i/NC
        ca, sa = math.cos(a), math.sin(a)
        for sy in (-1.6, 1.6):
            tube(f'spoke_{i}_{sy}', [(0, sy, 0), (R*ca, sy, R*sa)], 0.09, 'pure_white', parent=wheel, segs=6)
            # rim lights bulbs
            sphere(f'w_bulb_{i}_{sy}', 0.16, (R*ca*0.88, sy, R*sa*0.88), 'yellow', parent=wheel, nu=6, nv=4, emit=2.5)
        # Cabin pivot Empty at rim position (local to Wheel)
        cab = make_empty(f'Cabin_{i}', (R*ca, 0, R*sa), parent=wheel)
        col = cabin_colors[i % len(cabin_colors)]
        # cabin hangs slightly below pivot (local z = -0.8)
        cyl(f'c_hanger{i}', 0.07, 0.07, 1.4, (0, 0, -0.7), 'steel', parent=cab, n=6)
        box(f'c_box{i}', 2.5, 2.4, 1.5, (0, 0, -1.75), col, parent=cab)
        box(f'c_glass{i}', 2.3, 2.3, 0.75, (0, 0, -0.95), 'glass', parent=cab, rough=0.2)
        box(f'c_roof{i}', 2.65, 2.55, 0.2, (0, 0, -0.55), 'cream', parent=cab)
    export_glb('ferris_wheel.glb')

def build_drop_tower():
    e = make_empty('Root')
    H = 52.0
    # lattice tower 4 columns at x,y = ±1.8
    box('dt_pad', 12, 12, 0.4, (0, 0, 0.2), 'stone', parent=e)
    for sx in (-1.8, 1.8):
        for sy in (-1.8, 1.8):
            cyl('col', 0.24, 0.18, H, (sx, sy, H/2), 'red', parent=e, n=10)
    for z in range(4, int(H), 4):
        # horizontal ring bars + diagonals
        for s in (-1.8, 1.8):
            box('hbar_x', 3.6, 0.12, 0.12, (0, s, z), 'yellow', parent=e)
            box('hbar_y', 0.12, 3.6, 0.12, (s, 0, z), 'yellow', parent=e)
        box('diag', 4.4, 0.08, 0.08, (0, -1.8, z-2), 'steel', rot=(0, 0.72, 0), parent=e)
    # top crown
    cyl('crown_ring', 3.4, 3.4, 1.2, (0, 0, H+0.6), 'yellow', parent=e, n=20)
    cone('crown_spire', 2.0, 3.5, (0, 0, H+1.2), 'red', parent=e, n=16)
    sphere('beacon', 0.5, (0, 0, H+4.8), 'red', parent=e, emit=4.0)
    # Car gondola (named Car, starts at local z = 3)
    car = make_empty('Car', (0, 0, 3.0), parent=e)
    box('car_ring', 7.2, 7.2, 0.45, (0, 0, 0), 'yellow', parent=car)
    cyl('car_hub', 2.2, 2.2, 1.4, (0, 0, 0.4), 'dark_grey', parent=car, n=16)
    # seats around ring
    for i in range(12):
        a = 2*math.pi*i/12
        se = make_empty(f'DSeat_{i}', (3.4*math.cos(a), 3.4*math.sin(a), 0), car)
        se.rotation_euler = (0, 0, a)
        box('seat', 0.9, 0.7, 0.15, (0,0,0.2), 'blue', parent=se)
        box('backrest', 0.14, 0.7, 1.0, (-0.35,0,0.65), 'navy', parent=se)
        box('restraint', 0.06, 0.65, 0.06, (0.15,0,1.1), 'red', parent=se)
    export_glb('drop_tower.glb')

def build_pendulum():
    e = make_empty('Root')
    H = 28.0
    # 4 legs: axle along Blender Y (Three.js Z), supports at y = ±11
    box('pen_pad', 22, 28, 0.3, (0, 0, 0.15), 'stone', parent=e)
    for sy in (-11.0, 11.0):
        for sx in (-6.5, 6.5):
            tube('pen_leg', [(sx, sy, 0.3), (0, sy, H)], 0.48, 'yellow', parent=e, segs=12)
        box('pen_cross_tie', 9, 0.3, 0.3, (0, sy, 11), 'blue', parent=e)
        # motor housing at axle end
        cyl('motor', 1.8, 1.8, 1.4, (0, sy*1.06, H), 'blue', rot=(math.pi/2,0,0), parent=e, n=16)
    # axle along Y
    cyl('pen_axle', 0.65, 0.65, 24.0, (0, 0, H), 'steel', rot=(math.pi/2,0,0), parent=e, n=16)
    arm = make_empty('Arm', (0, 0, H), parent=e)
    # arm beam goes down along -Z
    box('arm_beam', 1.2, 1.6, 23.0, (0, 0, -11.5), 'red', parent=arm)
    box('arm_stripe', 1.3, 1.7, 18.0, (0, 0, -11.0), 'orange', parent=arm)
    # gondola disc at bottom (z = -23)
    gz = -23.0
    cyl('gondola_disc', 6.8, 6.8, 0.5, (0, 0, gz), 'yellow', parent=arm, n=32)
    torus('gondola_rim', 6.8, 0.25, (0, 0, gz+0.4), 'red', parent=arm, n=32, m=8)
    # outward facing seats around disc
    for i in range(20):
        a = 2*math.pi*i/20
        se = make_empty(f'PSeat_{i}', (6.2*math.cos(a), 6.2*math.sin(a), gz+0.3), arm)
        se.rotation_euler = (0, 0, a)
        box('ps_seat', 0.75, 0.9, 0.18, (0.2,0,0.1), 'navy', parent=se)
        box('ps_back', 0.16, 0.9, 1.05, (-0.15,0,0.6), 'blue', parent=se)
    sphere('pen_badge', 1.8, (0, 0, gz+1.4), 'red', parent=arm, nu=14, nv=10)
    export_glb('pendulum.glb')

def build_swing_chair():
    e = make_empty('Root')
    cyl('sc_pad', 13, 13, 0.25, (0, 0, 0.125), 'stone', parent=e, n=40)
    cyl('sc_tower', 2.0, 1.4, 16.0, (0, 0, 8.25), 'teal', parent=e, n=24)
    for z in (3, 6, 9, 12):
        torus(f'tower_ring_{z}', 1.9 - z*0.03, 0.08, (0, 0, z), 'yellow', parent=e, n=24, m=6)
    rotor = make_empty('Rotor', (0, 0, 15.5), parent=e)
    cone('sc_roof', 10.5, 4.2, (0, 0, -0.4), 'crimson', parent=rotor, n=40)
    cyl('sc_fascia', 10.5, 10.5, 0.7, (0, 0, -0.3), 'gold', parent=rotor, n=40)
    sphere('sc_top_ball', 0.8, (0, 0, 4.0), 'gold', parent=rotor)
    for i in range(12):
        a = 2*math.pi*i/12
        ca, sa = math.cos(a), math.sin(a)
        # seats slightly swung out: top at r=9.2, seat at r=11.2 (centrifugal flare) and rotated by tangent
        x0, y0 = 9.2*ca, 9.2*sa
        x1, y1 = 11.4*ca, 11.4*sa
        for off in (-0.38, 0.38):
            ox, oy = -sa*off, ca*off
            tube(f'chain_{i}', [(x0+ox, y0+oy, -0.5), (x1+ox, y1+oy, -6.8)], 0.022, 'steel', parent=rotor, segs=5)
        se = make_empty(f'Seat_{i}', (x1, y1, -7.1), rotor)
        se.rotation_euler = (0, 0, a+math.pi/2)
        box('sc_seat', 0.95, 0.85, 0.14, (0,0,0), 'yellow', parent=se)
        box('sc_back', 0.95, 0.1, 0.8, (0,0.38,0.4), 'red', parent=se)
        sphere(f'sc_bulb_{i}', 0.15, (9.8*ca, 9.8*sa, -0.65), 'yellow', parent=rotor, nu=6, nv=4, emit=3.0)
    export_glb('swing_chair.glb')

def build_pirate_ship():
    e = make_empty('Root')
    # supports at Blender y = ±9 (glTF z = ∓9), boat swings along Blender X (glTF X), rotate Ship around local Z in Three.js
    box('ps_pad', 26, 22, 0.3, (0, 0, 0.15), 'stone', parent=e)
    H = 17.0
    for sy in (-9.5, 9.5):
        for sx in (-6.0, 6.0):
            tube('ps_leg', [(sx, sy, 0.3), (0, sy, H)], 0.42, 'blue', parent=e, segs=10)
        cyl('ps_bearing', 1.3, 1.3, 1.2, (0, sy, H), 'yellow', rot=(math.pi/2,0,0), parent=e, n=14)
    cyl('ps_axle', 0.45, 0.45, 21.0, (0, 0, H), 'steel', rot=(math.pi/2,0,0), parent=e, n=12)
    ship = make_empty('Ship', (0, 0, H), parent=e)
    # suspension arms down to hull at z=-12
    for sx in (-4.5, 4.5):
        for sy in (-1.4, 1.4):
            tube('susp_arm', [(0, sy*1.5, 0), (sx, sy, -11.5)], 0.14, 'steel', parent=ship, segs=8)
    # curved hull along X: build from scaled spheres/boxes
    # hull bottom curve
    hull_pts = []
    for i in range(13):
        t = (i - 6) / 6.0  # -1..1
        hull_pts.append((t*10.5, 0, -12.0 + (t*t)*3.2))
    # hull cross sections via tube with larger radius? Build hull as series of rounded cross-section blocks
    for i in range(16):
        t = (i/15.0)*2 - 1
        x = t*11.0
        z = -12.4 + (t*t)*3.4
        wscale = max(0.3, (1 - t*t*0.78))
        sphere(f'hull_seg_{i}', 1.0, (x, 0, z), 'brown' if i%2==0 else 'dark_brown', scale=(0.85, 2.6*wscale + 0.3, 1.5*wscale + 0.25), parent=ship, nu=12, nv=8)
    # deck
    for i in range(15):
        t = (i/14.0)*2 - 1
        x = t*10.8
        z = -10.9 + (t*t)*3.1
        box(f'deck_plank_{i}', 1.6, 4.2*max(0.35, 1-t*t*0.75), 0.2, (x, 0, z), 'wood', parent=ship)
    # dragon / pirate prow ornament
    tube('prow_neck', [(10.5, 0, -7.6), (12.2, 0, -5.8), (12.8, 0, -4.2)], 0.35, 'gold', parent=ship, segs=8)
    sphere('prow_head', 0.65, (13.0, 0, -3.9), 'red', scale=(1.2, 0.8, 0.9), parent=ship)
    # stern flag pole
    cyl('stern_pole', 0.08, 0.06, 4.5, (-11.5, 0, -4.5), 'wood', parent=ship, n=8)
    box('skull_flag', 1.8, 0.06, 1.2, (-10.6, 0, -3.2), 'black', parent=ship)
    # seats rows inside hull
    for sx in (-7, -4.5, -2, 0.5, 3, 5.5, 8):
        zz = -10.8 + ((sx/11)**2)*3.1
        box('ps_seat', 1.0, 3.2, 0.5, (sx, 0, zz+0.3), 'red', parent=ship)
    export_glb('pirate_ship.glb')

# ===================== LANDMARKS & ARCHITECTURE =====================
def build_circus_dome():
    e = make_empty('Root')
    # big white dome diameter ~96m (r=48), front faces South in Three.js (+Z) = Blender -Y
    cyl('dome_base_ring', 49, 49, 4.0, (0, 0, 2.0), 'crimson', parent=e, n=64)
    cyl('dome_gold_band', 49.4, 49.4, 0.8, (0, 0, 4.1), 'gold', parent=e, n=64)
    # white dome hemisphere via lathe profile
    prof = []
    for j in range(17):
        t = j/16.0 * (math.pi/2 * 0.98)
        r = 48.5*math.cos(t)
        z = 4.5 + 31.0*math.sin(t)
        prof.append((max(r, 0.5), z))
    lathe('white_dome_shell', prof, (0, 0, 0), 'pure_white', parent=e, n=64)
    # red rib stripes radiating on dome
    for i in range(16):
        a = 2*math.pi*i/16
        pts = []
        for j in range(12):
            t = j/11.0 * (math.pi/2 * 0.92)
            r = 48.7*math.cos(t)
            z = 4.6 + 31.15*math.sin(t)
            pts.append((r*math.cos(a), r*math.sin(a), z))
        tube(f'dome_rib_{i}', pts, 0.38, 'crimson', parent=e, segs=6)
    # top lantern spire
    cyl('dome_crown_base', 8, 8, 2.5, (0, 0, 36.0), 'gold', parent=e, n=32)
    cone('dome_spire_roof', 7.5, 10.0, (0, 0, 37.2), 'crimson', parent=e, n=32)
    cyl('spire_flagpole', 0.25, 0.15, 9.0, (0, 0, 51.5), 'gold', parent=e, n=10)
    box('spire_flag', 4.5, 0.08, 2.6, (2.3, 0, 53.5), 'red', parent=e)
    # perimeter colorful side turrets & pennants
    turret_cols = ['red', 'sky_blue', 'yellow', 'teal', 'magenta', 'orange']
    for i in range(12):
        a = 2*math.pi*i/12 + 0.13
        tx, ty = 52*math.cos(a), 52*math.sin(a)
        cyl(f'turret_{i}', 3.2, 3.0, 10, (tx, ty, 5), 'cream', parent=e, n=16)
        cone(f'turret_roof_{i}', 4.0, 8.0, (tx, ty, 10), turret_cols[i % len(turret_cols)], parent=e, n=16)
    # Grand entrance facade on Blender -Y (south)
    fy = -53.0
    box('entrance_hall', 34, 12, 14, (0, fy+4, 7), 'cream', parent=e)
    box('entrance_roof', 37, 14, 1.4, (0, fy+4, 14.5), 'crimson', parent=e)
    # arch opening dark recessed + glowing marquee
    box('arch_dark', 18, 1.0, 10, (0, fy-2.05, 5.0), 'dark_grey', parent=e)
    for cx in (-13, -6.5, 6.5, 13):
        cyl('col_ent', 1.0, 0.9, 12, (cx, fy-2, 6), 'pure_white', parent=e, n=16)
    # marquee medallion circle with star emblem
    cyl('medallion', 6.0, 6.0, 0.8, (0, fy-2.4, 19.5), 'gold', rot=(math.pi/2,0,0), parent=e, n=32)
    cyl('medallion_in', 4.8, 4.8, 0.9, (0, fy-2.55, 19.5), 'red', rot=(math.pi/2,0,0), parent=e, n=32)
    sphere('star_glow', 2.2, (0, fy-3.1, 19.5), 'yellow', scale=(1, 0.35, 1), parent=e, emit=2.0)
    # festoon lights around medallion
    for i in range(16):
        a = 2*math.pi*i/16
        sphere('marquee_bulb', 0.28, (5.4*math.cos(a), fy-3.0, 19.5+5.4*math.sin(a)), 'yellow', parent=e, nu=8, nv=6, emit=4.0)
    # bunting string across front
    for i in range(18):
        bx = -28 + i*3.3
        cone('pennant', 0.9, 1.6, (bx, fy-3, 12.0 - 1.5*math.cos(bx*0.06)), turret_cols[i%6], rot=(math.pi, 0, 0), parent=e, n=3)
    # surrounding plaza tiles & lamp posts
    cyl('circus_plaza', 70, 70, 0.16, (0, 0, 0.08), 'stone', parent=e, n=64)
    for i in range(12):
        a = 2*math.pi*i/12
        add_lamp_post(e, 63*math.cos(a), 63*math.sin(a), 0, 6.5)
    export_glb('circus_dome.glb')

def build_panda_hotel():
    e = make_empty('Root')
    # fairytale pastel castle ~85m wide, ~55m tall; front entrance on Blender -Y (south, toward 大马戏)
    box('ph_ground', 110, 100, 0.4, (0, 0, 0.2), 'green', parent=e)
    box('ph_main_hall', 56, 40, 26, (0, 0, 13), 'cream', parent=e)
    box('ph_upper_keep', 34, 30, 16, (0, 2, 34), 'pink', parent=e)
    box('ph_roof_eave1', 58, 42, 1.5, (0, 0, 26.5), 'magenta', parent=e)
    # windows grid on front and back
    for fy in (-20.2, 20.2):
        for row_z in (6, 12, 18):
            for wx in range(-24, 25, 6):
                box('win', 2.8, 0.2, 3.6, (wx, fy, row_z), 'glass_dark', parent=e)
                box('win_frame', 3.2, 0.18, 4.0, (wx, fy*0.995, row_z), 'pure_white', parent=e)
    # colorful corner towers with conical roofs
    towers = [
        (-30, -20, 7.5, 38, 'pink', 'purple'), (30, -20, 7.5, 38, 'sky_blue', 'blue'),
        (-30, 20, 7.5, 40, 'yellow', 'orange'), (30, 20, 7.5, 40, 'coral', 'red'),
    ]
    for i, (tx, ty, r, h, wall_c, roof_c) in enumerate(towers):
        cyl(f'ph_tower_{i}', r, r*0.95, h, (tx, ty, h/2), wall_c, parent=e, n=24)
        cone(f'ph_troof_{i}', r*1.22, 18.0, (tx, ty, h), roof_c, parent=e, n=24)
        sphere(f'ph_finial_{i}', 0.9, (tx, ty, h+18.4), 'gold', parent=e)
        for row_z in (9, 17, 25):
            for a in (0, math.pi/2, math.pi, 3*math.pi/2):
                bx, by = (r+0.05)*math.cos(a), (r+0.05)*math.sin(a)
                box('t_win', 2.0, 0.25, 3.0, (tx+bx, ty+by, row_z), 'glass_dark', rot=(0, 0, a+math.pi/2), parent=e)
    # central high spire on keep
    cone('ph_center_roof', 21.0, 24.0, (0, 2, 42), 'sky_blue', parent=e, n=32)
    sphere('ph_top_gold', 1.3, (0, 2, 66.5), 'gold', parent=e)
    # PANDA EMBLEM on front facade (geometric 3D panda face badge!)
    for ex, ez, s in [(0, 33, 1.0), (-15, 21, 0.55), (15, 21, 0.55)]:
        ey = -20.9 if s > 0.8 else -20.9
        # white face disc
        cyl('panda_face', 6.2*s, 6.2*s, 0.8, (ex, ey, ez), 'pure_white', rot=(math.pi/2, 0, 0), parent=e, n=32)
        for sx in (-4.2, 4.2):
            sphere('panda_ear', 2.3*s, (ex+sx*s, ey-0.2, ez+5.2*s), 'black', parent=e)
        for sx in (-2.4, 2.4):
            sphere('panda_eye', 1.25*s, (ex+sx*s, ey-0.5, ez+1.2*s), 'black', scale=(1, 0.4, 1.25), parent=e)
        sphere('panda_nose', 0.95*s, (ex, ey-0.6, ez-1.6*s), 'black', scale=(1.3, 0.4, 0.8), parent=e)
    # grand entrance canopy & steps
    box('ph_ent_canopy', 24, 10, 1.2, (0, -25, 7.5), 'gold', parent=e)
    for sx in (-10, -4, 4, 10):
        cyl('ph_ent_col', 0.6, 0.6, 7.5, (sx, -29, 3.75), 'pure_white', parent=e, n=12)
    box('ph_door_glass', 16, 0.4, 6.5, (0, -20.3, 3.25), 'glass_dark', parent=e)
    export_glb('panda_hotel.glb')

def build_chimelong_hotel():
    e = make_empty('Root')
    # Ecological curved resort hotel wings around central atrium (白虎自助餐厅 dome) & pool; front toward +Z South (Blender -Y)
    box('ch_lawn', 140, 120, 0.3, (0, 0, 0.15), 'green', parent=e)
    # Two curved wings built from arc segments around center (0, 18)
    for wing_ang0, wing_ang1, col in [(math.radians(15), math.radians(165), 'cream'), (math.radians(195), math.radians(345), 'sand')]:
        segs = 14
        for i in range(segs):
            a = wing_ang0 + (wing_ang1 - wing_ang0)*(i+0.5)/segs
            r = 52.0
            cx, cy = r*math.cos(a), 20 + r*math.sin(a)
            # segments oriented tangentially
            h = 36
            box('wing_seg', 12.6, 20, h, (cx, cy, h/2), col, rot=(0, 0, a+math.pi/2), parent=e)
            # window balcony strips on inner & outer face
            for row_z in (6, 11, 16, 21, 26, 31):
                for off in (-7.5, 7.5):
                    bx = cx + off*math.cos(a)
                    by = cy + off*math.sin(a)
                    box('balcony', 11.2, 0.35, 1.4, (bx, by, row_z), 'glass_dark', rot=(0, 0, a+math.pi/2), parent=e)
            # roof parapet
            box('roof_trim', 13.2, 21, 1.0, (cx, cy, h+0.5), 'terra', rot=(0, 0, a+math.pi/2), parent=e)
    # Central glass dome atrium (白虎餐厅穹顶)
    cyl('atrium_base', 22, 22, 10, (0, 0, 5), 'cream', parent=e, n=40)
    lathe('atrium_dome', [(22*math.cos(j/12*math.pi/2), 10 + 12*math.sin(j/12*math.pi/2)) for j in range(13)], (0,0,0), 'glass', parent=e, n=40)
    cyl('atrium_crown', 3, 3, 2, (0, 0, 22.5), 'gold', parent=e, n=20)
    # courtyard pool & palm trees
    cyl('ch_pool', 14, 14, 0.3, (0, -28, 0.3), 'cyan', parent=e, n=32)
    for px, py in [(-24,-26), (24,-26), (-20,-40), (20,-40), (-36, -12), (36, -12)]:
        add_tree_canopy(e, px, py, 0, 2.0, 'leaf')
    # Entrance porte-cochere at south
    box('ch_porte', 26, 14, 1.6, (0, -50, 8.0), 'terra', parent=e)
    for sx in (-11, -4, 4, 11):
        cyl('ch_col', 0.7, 0.7, 8, (sx, -55, 4), 'cream', parent=e, n=12)
    export_glb('chimelong_hotel.glb')

def build_hotel_generic():
    e = make_empty('Root')
    box('hg_body', 46, 32, 26, (0, 0, 13), 'cream', parent=e)
    box('hg_wing', 24, 42, 20, (-18, 4, 10), 'sand', parent=e)
    # Lingnan style pitched roofs (dark grey with upturned eaves)
    box('hg_roof1', 50, 36, 1.8, (0, 0, 26.5), 'dark_grey', parent=e)
    cone('hg_roof_pyramid', 23, 7, (0, 0, 27.4), 'dark_grey', parent=e, n=4)
    box('hg_roof2', 26, 44, 1.5, (-18, 4, 20.5), 'dark_grey', parent=e)
    for z in (4, 9, 14, 19):
        for x in range(-18, 21, 5):
            box('hg_win', 2.6, 0.3, 2.6, (x, -16.15, z), 'glass_dark', parent=e)
    box('hg_lobby_canopy', 18, 8, 1.0, (0, -19, 4.5), 'terra', parent=e)
    export_glb('hotel_generic.glb')

def build_gate_arch():
    # Generic grand gate, default width ~28m, height ~12m, passage open along Blender Y (so walking along Y passes through!)
    # In Three.js: passage along local Z axis. Root at center.
    e = make_empty('Root')
    box('gate_plaza', 38, 22, 0.2, (0, 0, 0.1), 'stone', parent=e)
    # 4 pillars on x = ±7.5 and ±15 (leaving central 14m wide clear passage!)
    for sx in (-15, -7.5, 7.5, 15):
        w = 3.0 if abs(sx) > 10 else 2.4
        box('gate_pillar', w, 4.5, 10.5, (sx, 0, 5.25), 'crimson', parent=e)
        box('pillar_base', w+0.6, 5.1, 0.8, (sx, 0, 0.4), 'gold', parent=e)
        box('pillar_cap', w+0.5, 5.0, 0.7, (sx, 0, 10.6), 'gold', parent=e)
    # overhead arch beam + decorative roof
    box('arch_beam', 34, 5.0, 2.4, (0, 0, 11.8), 'crimson', parent=e)
    box('arch_trim_gold', 34.5, 5.2, 0.4, (0, 0, 11.0), 'gold', parent=e)
    box('arch_roof_slab', 36, 6.5, 0.9, (0, 0, 13.3), 'navy', parent=e)
    # central pediment arch crest
    cone('gate_crest_roof', 11, 4.5, (0, 0, 13.6), 'crimson', parent=e, n=4, rot=(0,0,math.pi/4))
    # fix crest shape as wide rounded arch instead: use scaled sphere top
    sphere('crest_dome', 6.5, (0, 0, 14.0), 'gold', scale=(1.4, 0.55, 0.55), parent=e)
    # emblem circle on front & back
    for sy in (-3.4, 3.4):
        cyl('gate_badge', 2.6, 2.6, 0.4, (0, sy*0.85, 15.2), 'yellow', rot=(math.pi/2,0,0), parent=e, n=24, emit=0.8)
        cyl('gate_badge_in', 1.8, 1.8, 0.5, (0, sy*0.88, 15.2), 'red', rot=(math.pi/2,0,0), parent=e, n=24, emit=0.8)
    # side ticket pavilions
    for sx in (-20, 20):
        box('ticket_box', 6, 7, 5, (sx, 0, 2.5), 'cream', parent=e)
        box('ticket_roof', 7, 8, 0.8, (sx, 0, 5.4), 'navy', parent=e)
        box('ticket_win', 4.5, 0.2, 1.8, (sx, -3.55, 2.6), 'glass', parent=e)
    # flags on top
    add_flag(e, -15, 0, 13, 6, 'yellow')
    add_flag(e, 15, 0, 13, 6, 'red')
    # turnstile gates flanking central passage (visual, non-blocking center 8m)
    for sx in (-5.8, 5.8):
        box('turnstile', 0.6, 2.0, 1.0, (sx, 2.2, 0.5), 'steel', parent=e)
    export_glb('gate_arch.glb')

def build_safari_gate():
    e = make_empty('Root')
    box('sg_ground', 40, 26, 0.2, (0, 0, 0.1), 'sand', parent=e)
    # safari stone & timber towers at x=±11
    for sx in (-11, 11):
        box('sg_tower_base', 7, 8, 7, (sx, 0, 3.5), 'stone', parent=e)
        box('sg_tower_up', 6, 7, 4, (sx, 0, 9), 'wood', parent=e)
        cone('sg_thatch_roof', 6.5, 5.0, (sx, 0, 11), 'sand', parent=e, n=4, rot=(0,0,math.pi/4))
    # timber overhead bridge beam
    box('sg_beam1', 30, 1.2, 1.2, (0, -2.2, 10.5), 'dark_brown', parent=e)
    box('sg_beam2', 30, 1.2, 1.2, (0, 2.2, 10.5), 'dark_brown', parent=e)
    box('sg_roof', 30, 7, 0.5, (0, 0, 13.2), 'sand', parent=e)
    box('sg_roof_peak', 24, 4, 1.4, (0, 0, 14.0), 'wood', parent=e)
    # paw emblem medallion center
    sphere('sg_emblem', 1.8, (0, -3.2, 11.8), 'gold', scale=(1, 0.3, 1), parent=e)
    # side log fences
    for side in (-1, 1):
        for i in range(5):
            fx = side * (16 + i*2.5)
            cyl('sg_fence_post', 0.18, 0.15, 2.2, (fx, 0, 1.1), 'wood', parent=e, n=8)
        box('sg_fence_rail', 12, 0.12, 0.15, (side*21, 0, 1.6), 'dark_brown', parent=e)
    export_glb('safari_gate.glb')

def build_metro_entrance():
    e = make_empty('Root')
    box('m_pad', 18, 20, 0.2, (0, 0, 0.1), 'stone', parent=e)
    # glass & steel canopy (open passage along Y)
    for sx in (-4.5, 4.5):
        for sy in (-6, 6):
            box('m_col', 0.35, 0.35, 5.5, (sx, sy, 2.75), 'steel', parent=e, metal=0.3)
    box('m_roof_glass', 11, 15, 0.25, (0, 0, 5.6), 'glass', parent=e, rough=0.2)
    box('m_roof_edge_l', 0.4, 15.4, 0.4, (-5.5, 0, 5.6), 'steel', parent=e)
    box('m_roof_edge_r', 0.4, 15.4, 0.4, (5.5, 0, 5.6), 'steel', parent=e)
    # stairs descending hint (dark ramp box below)
    box('m_stair_well', 7.5, 12, 0.3, (0, 0, 0.25), 'dark_grey', parent=e)
    # red/yellow metro-like emblem pillar on side
    cyl('m_sign_post', 0.25, 0.25, 6.5, (7.2, -7, 3.25), 'steel', parent=e, n=10)
    box('m_sign_box', 2.6, 0.4, 2.6, (7.2, -7, 6.6), 'pure_white', parent=e)
    # stylized M / Yangcheng goat horn curve geometry in red & yellow
    torus('m_logo_arc1', 0.75, 0.2, (6.8, -7.24, 6.6), 'red', rot=(math.pi/2,0,0), parent=e, n=16, m=6)
    torus('m_logo_arc2', 0.75, 0.2, (7.6, -7.24, 6.6), 'yellow', rot=(math.pi/2,0,0), parent=e, n=16, m=6)
    export_glb('metro_entrance.glb')

def build_rail_station():
    e = make_empty('Root')
    box('rs_hall', 60, 40, 16, (0, 0, 8), 'glass', parent=e, rough=0.25)
    box('rs_base', 62, 42, 2, (0, 0, 1), 'stone', parent=e)
    # curved roof via lathe arc (half-cylinder segment)
    prof = [(32*math.cos(j/20*math.pi), 20 + 12*math.sin(j/20*math.pi)) for j in range(21)]
    v, f = lathe_vf(prof, 30)
    # revolve around Z gives dome ring; for barrel vault we can instead build curved slab via tube? Simpler: stack of sloped slabs
    clean_scene()  # reset scratch
    # rebuild rail station cleanly with curved roof strips
    e = make_empty('Root')
    box('rs_base', 64, 44, 1.5, (0, 0, 0.75), 'stone', parent=e)
    for i in range(16):
        x = -30 + i*4
        z = 18 + 6*math.cos((x/32)*math.pi/2)
        box(f'rs_roof_strip_{i}', 4.1, 46, 0.8, (x, 0, z), 'light_grey', parent=e, metal=0.25, rough=0.45)
    # glass side walls under curved roof
    for sx in (-30, 30):
        box('rs_wall_glass', 0.6, 40, 16, (sx, 0, 8), 'glass', parent=e)
        for sy in range(-18, 19, 6):
            box('rs_mullion', 0.9, 0.3, 17, (sx, sy, 8.5), 'steel', parent=e)
    box('rs_back_wall', 60, 0.6, 16, (0, 20, 8), 'glass', parent=e)
    box('rs_front_canopy', 56, 10, 0.8, (0, -24, 11), 'steel', parent=e)
    for sx in (-24, -12, 0, 12, 24):
        cyl('rs_col', 0.45, 0.45, 11, (sx, -28, 5.5), 'steel', parent=e, n=10)
    export_glb('rail_station.glb')

def build_bus_shelter():
    e = make_empty('Root')
    box('bs_pad', 12, 5, 0.15, (0, 0, 0.075), 'stone', parent=e)
    for sx in (-5, 0, 5):
        cyl('bs_post', 0.12, 0.12, 3.2, (sx, 1.5, 1.6), 'steel', parent=e, n=8)
    box('bs_roof', 11.5, 3.6, 0.22, (0, 0.4, 3.25), 'green', parent=e)
    box('bs_glass_back', 10.5, 0.08, 2.2, (0, 1.5, 1.5), 'glass', parent=e)
    add_bench(e, -2.5, 1.0, 0.15)
    add_bench(e, 2.5, 1.0, 0.15)
    # sign totem
    box('bs_totem', 0.8, 0.4, 3.6, (-6.2, 0, 1.8), 'green', parent=e)
    box('bs_totem_top', 1.0, 0.5, 0.9, (-6.2, 0, 3.4), 'yellow', parent=e)
    export_glb('bus_stop_shelter.glb')

def build_service_kiosk():
    e = make_empty('Root')
    box('k_body', 7, 4.5, 3.6, (0, 0, 1.8), 'pure_white', parent=e)
    box('k_roof', 8, 5.5, 0.4, (0, -0.3, 3.8), 'teal', parent=e)
    box('k_awning', 7.6, 1.6, 0.18, (0, -2.8, 3.3), 'sky_blue', rot=(-0.25,0,0), parent=e)
    box('k_window', 4.2, 0.12, 1.3, (-0.8, -2.26, 2.2), 'glass_dark', parent=e)
    # cross emblem (medical/service)
    box('k_cross1', 1.2, 0.1, 0.35, (2.4, -2.28, 2.6), 'red', parent=e)
    box('k_cross2', 0.35, 0.1, 1.2, (2.4, -2.28, 2.6), 'red', parent=e)
    # locker bank on side
    for r in range(4):
        for c in range(3):
            box('locker', 0.65, 0.5, 0.65, (3.7, -1.3 + c*0.95, 0.5 + r*0.7), 'orange' if (r+c)%2==0 else 'yellow', parent=e)
    export_glb('service_kiosk.glb')

def build_restaurant():
    e = make_empty('Root')
    box('r_floor', 26, 22, 0.2, (0, 0, 0.1), 'stone', parent=e)
    box('r_hall', 18, 13, 6.5, (0, 2, 3.25), 'cream', parent=e)
    # pitched roof (prism via two sloped slabs + gable triangles)
    box('r_roof_l', 11.5, 15.5, 0.5, (-4.6, 2, 8.4), 'terra', rot=(0, -0.52, 0), parent=e)
    box('r_roof_r', 11.5, 15.5, 0.5, (4.6, 2, 8.4), 'terra', rot=(0, 0.52, 0), parent=e)
    box('r_ridge', 0.8, 16, 0.6, (0, 2, 10.9), 'crimson', parent=e)
    # large glass windows on front & sides
    box('r_win_front', 14, 0.2, 3.2, (0, -4.55, 2.6), 'glass', parent=e, rough=0.2)
    # Accent material signboard (tinted by Three.js)
    box('Accent', 12, 0.3, 1.1, (0, -4.7, 5.3), 'red', parent=e)
    # outdoor terrace umbrellas & tables
    for tx in (-8, -2.5, 3, 8.5):
        for ty in (-8.5, -12.5):
            cyl('t_table', 1.0, 1.0, 0.1, (tx, ty, 0.85), 'pure_white', parent=e, n=16)
            cyl('t_leg', 0.08, 0.08, 0.8, (tx, ty, 0.4), 'steel', parent=e, n=8)
            cyl('u_pole', 0.04, 0.04, 2.6, (tx, ty, 1.3), 'wood', parent=e, n=6)
            cone('u_top', 1.7, 0.9, (tx, ty, 2.3), 'yellow' if (int(abs(tx)+abs(ty)))%2==0 else 'red', parent=e, n=12)
    # planter boxes
    for px in (-12, 12):
        box('planter', 1.2, 18, 0.7, (px, -2, 0.35), 'wood', parent=e)
        box('hedge', 1.1, 17.5, 0.9, (px, -2, 1.1), 'leaf', parent=e)
    export_glb('restaurant.glb')

def build_theatre():
    e = make_empty('Root')
    # Modern geometric theme park theater / cinema hall
    box('t_pad', 36, 32, 0.3, (0, 0, 0.15), 'stone', parent=e)
    box('t_main', 28, 24, 12, (0, 2, 6), 'cream', parent=e)
    # sloped angular roof
    box('t_roof', 29.5, 25.5, 1.2, (0, 2, 12.6), 'dark_grey', rot=(0.08, 0, 0), parent=e)
    # Accent geometric side fins & facade band (tintable)
    for i, x in enumerate(range(-12, 13, 4)):
        box(f'Accent_{i}', 1.6, 0.6, 11.5, (x, -10.2, 5.8), 'blue', parent=e)
    box('t_glass_entry', 16, 0.4, 4.5, (0, -10.4, 2.4), 'glass_dark', parent=e)
    box('t_marquee', 22, 5, 1.0, (0, -13, 5.6), 'yellow', parent=e)
    # top medallion ring
    cyl('t_top_ring', 3.5, 3.5, 0.8, (0, -10.6, 10), 'yellow', rot=(math.pi/2,0,0), parent=e, n=24, emit=1.2)
    export_glb('theatre.glb')

def build_haunted_house():
    e = make_empty('Root')
    box('hh_body', 20, 16, 9, (0, 0, 4.5), 'navy', parent=e)
    box('hh_tower', 7, 7, 15, (-6, -4, 7.5), 'dark_grey', parent=e)
    cone('hh_tower_roof', 5.5, 6, (-6, -4, 15), 'purple', parent=e, n=4, rot=(0,0,math.pi/4))
    box('hh_roof_l', 12, 18, 0.6, (-4.5, 0, 11.2), 'black', rot=(0, -0.65, 0), parent=e)
    box('hh_roof_r', 12, 18, 0.6, (4.5, 0, 11.2), 'black', rot=(0, 0.65, 0), parent=e)
    box('hh_door', 3.2, 0.4, 5, (2, -8.1, 2.5), 'black', parent=e)
    for wx in (-6, 6):
        box('hh_win_glow', 2.0, 0.2, 2.2, (wx, -8.1, 6.5), 'orange', parent=e, emit=1.5)
    for lx in (-3, 5):
        sphere('hh_lantern', 0.45, (lx, -8.5, 4.2), 'red', scale=(1,1,1.3), parent=e, emit=2.0)
    export_glb('haunted_house.glb')

def build_amphitheatre():
    e = make_empty('Root')
    # Outdoor amphitheatre: stage at north (+Y in Blender -> -Z north in Three.js), audience seating arcs to south (-Y)
    box('am_stage', 24, 10, 1.2, (0, 8, 0.6), 'wood', parent=e)
    box('am_backdrop', 24, 1.2, 10, (0, 13, 5.5), 'jungle', parent=e)
    # stage arch decor & canopy
    box('am_canopy', 27, 14, 0.8, (0, 7, 12.0), 'green', parent=e)
    for sx in (-12, 12):
        for sy in (1, 12):
            cyl('am_col', 0.35, 0.35, 12, (sx, sy, 6), 'wood', parent=e, n=10)
    # decorative trees/mural spheres on backdrop
    for bx in (-8, -3, 3, 8):
        sphere('am_deco', 2.2, (bx, 12.2, 6.5), 'leaf', scale=(1, 0.4, 1), parent=e)
    # curved seating tiers facing stage (+Y)
    for tier in range(5):
        rad = 16 + tier*2.6
        z = 0.45 + tier*0.65
        for k in range(14):
            a = math.pi*1.08 + (math.pi*0.84)*k/13  # angles from ~194deg to ~345deg -> negative Y half (south side)
            x, y = rad*math.cos(a), rad*math.sin(a)
            box(f'tier_{tier}_{k}', 2.4, 1.6, 0.55, (x, y, z), 'stone', rot=(0, 0, a+math.pi/2), parent=e)
            box(f'seat_row_{tier}_{k}', 2.2, 0.55, 0.12, (x, y+0.2, z+0.35), 'sky_blue' if tier%2==0 else 'yellow', rot=(0, 0, a+math.pi/2), parent=e)
    export_glb('amphitheatre.glb')

def build_panda_pavilion():
    e = make_empty('Root')
    box('pp_pad', 34, 28, 0.3, (0, 0, 0.15), 'sand', parent=e)
    box('pp_hall', 24, 16, 7, (0, 3, 3.5), 'wood', parent=e)
    # curved green roof canopy
    lathe('pp_roof', [(0.5, 10.5), (6, 10.0), (11, 8.8), (15, 7.0)], (0, 3, 0), 'jungle', parent=e, n=32)
    # viewing glass wall on south
    box('pp_glass', 20, 0.3, 4.5, (0, -5.1, 2.5), 'glass', parent=e, rough=0.2)
    # bamboo stalks flanking building
    for bx in (-13, -11.5, 11.5, 13):
        for i in range(3):
            by = -4 + i*3.5
            cyl('bamboo_stalk', 0.18, 0.15, 11, (bx+rng_jit(i), by, 5.5), 'green', parent=e, n=8)
            sphere('bamboo_leaf_top', 1.4, (bx, by, 11.2), 'leaf', scale=(1,1,0.6), parent=e, nu=8, nv=6)
    # rockery in outdoor yard on south side
    for rx, ry, s in [(-7, -11, 1.6), (-4, -12, 1.1), (6, -10, 1.8), (8.5, -12, 1.2)]:
        sphere('p_rock', s, (rx, ry, s*0.5), 'rock', scale=(1.2, 1, 0.8), parent=e)
    export_glb('panda_pavilion.glb')

def rng_jit(i):
    return ((i*37) % 7 - 3)*0.15

def build_koala_pavilion():
    e = make_empty('Root')
    box('kp_deck', 28, 22, 0.3, (0, 0, 0.15), 'wood', parent=e)
    # open-sided eucalyptus shaded pavilion
    for sx in (-10, 0, 10):
        for sy in (-8, 8):
            cyl('kp_post', 0.35, 0.35, 7, (sx, sy, 3.5), 'brown', parent=e, n=10)
    box('kp_roof', 26, 20, 0.8, (0, 0, 7.4), 'leaf', parent=e)
    box('kp_roof_ridge', 12, 20.5, 0.5, (0, 0, 8.0), 'jungle', parent=e)
    # gum trees with koalas on them inside pavilion
    for tx, ty in [(-6, -2), (0, 2), (6, -3), (-3, 4), (5, 5)]:
        cyl('gum_t', 0.35, 0.25, 6.5, (tx, ty, 3.25), 'light_grey', parent=e, n=10)
        sphere('gum_c', 2.5, (tx, ty, 6.5), 'leaf', scale=(1,1,0.75), parent=e)
        # koala on trunk
        sphere('k_body', 0.42, (tx+0.42, ty, 2.6), 'grey', scale=(0.85, 0.85, 1.25), parent=e)
        sphere('k_head', 0.32, (tx+0.45, ty, 3.22), 'grey', parent=e)
        sphere('k_ear1', 0.17, (tx+0.45, ty-0.3, 3.4), 'light_grey', parent=e)
        sphere('k_ear2', 0.17, (tx+0.45, ty+0.3, 3.4), 'light_grey', parent=e)
        sphere('k_nose', 0.08, (tx+0.75, ty, 3.2), 'black', parent=e, nu=8, nv=6)
    export_glb('koala_pavilion.glb')

def build_tiger_mountain():
    e = make_empty('Root')
    # Rocky mountain hill + diving pool + viewing glass & deck
    box('tm_ground', 56, 46, 0.3, (0, 0, 0.15), 'sand', parent=e)
    # pool on south side (y=-12)
    box('tm_pool_basin', 26, 14, 0.8, (0, -12, 0.4), 'stone', parent=e)
    box('tm_pool_water', 24, 12, 0.3, (0, -12, 0.85), 'cyan', parent=e, rough=0.15)
    # rocky mountain cluster (perturbed icospheres -> use scaled spheres)
    rocks = [(-14, 6, 6, 9), (-4, 9, 8, 11), (7, 8, 7, 10), (16, 5, 5, 8), (-10, 0, 5, 7), (2, 2, 5.5, 8), (12, -1, 4, 6), (0, -5, 3.2, 4.5)]
    for i, (rx, ry, rz, s) in enumerate(rocks):
        sphere(f'rock_{i}', s*0.75, (rx, ry, rz*0.45), 'rock' if i%2==0 else 'rock_light', scale=(1.25, 1.05, 0.82), parent=e, nu=10, nv=8)
        sphere(f'grass_cap_{i}', s*0.55, (rx, ry, rz*0.85), 'jungle', scale=(1.2, 1.0, 0.35), parent=e, nu=10, nv=6)
    # diving rock ledge above pool (白虎跳水 jump platform)
    box('dive_ledge', 7, 5, 0.8, (0, -5.5, 6.5), 'rock', parent=e)
    # viewing glass wall on south edge of pool
    box('tm_glass_wall', 26, 0.25, 3.2, (0, -19.2, 1.8), 'glass', parent=e, rough=0.15)
    box('tm_glass_frame', 27, 0.4, 0.25, (0, -19.2, 3.4), 'dark_grey', parent=e)
    # spectator deck canopy behind glass
    box('tm_view_deck', 30, 8, 0.3, (0, -23, 0.2), 'wood', parent=e)
    for sx in (-12, -4, 4, 12):
        cyl('tm_canopy_post', 0.16, 0.16, 5.5, (sx, -25, 2.75), 'brown', parent=e, n=8)
    box('tm_canopy_roof', 31, 8.5, 0.4, (0, -23.5, 5.6), 'wood', parent=e)
    export_glb('tiger_mountain.glb')

def build_savanna_shelter():
    e = make_empty('Root')
    # Elevated giraffe feeding platform (deck at 2.6m so guests feed giraffes at head height)
    box('sv_ground', 34, 28, 0.25, (0, 0, 0.125), 'sand', parent=e)
    box('sv_deck', 18, 10, 0.35, (0, -4, 2.6), 'wood', parent=e)
    for sx in (-8, -3, 3, 8):
        for sy in (-8.5, 0.5):
            cyl('sv_post', 0.22, 0.22, 2.6, (sx, sy, 1.3), 'dark_brown', parent=e, n=8)
    # stairs up to platform (front south -Y)
    for s in range(8):
        box(f'step_{s}', 3.5, 0.8, 0.32, (0, -16 + s*0.85, 0.16 + s*0.32), 'wood', parent=e)
    # railings (leave viewing gap center)
    for sx in (-8.8, 8.8):
        box('sv_rail_side', 0.15, 10, 1.1, (sx, -4, 3.3), 'wood', parent=e)
    # shade canopy roof
    box('sv_roof', 20, 12, 0.4, (0, -4, 7.2), 'sand', parent=e)
    for sx in (-8.5, 8.5):
        for sy in (-9, 1):
            cyl('sv_roof_post', 0.16, 0.16, 4.4, (sx, sy, 5.0), 'wood', parent=e, n=8)
    export_glb('savanna_shelter.glb')

def build_elephant_habitat():
    e = make_empty('Root')
    box('el_ground', 44, 36, 0.3, (0, 0, 0.15), 'sand', parent=e)
    # mud pool
    cyl('el_pool_rim', 9, 9, 0.5, (8, -6, 0.25), 'brown', parent=e, n=28)
    cyl('el_pool_water', 8, 8, 0.55, (8, -6, 0.28), 'cyan', parent=e, n=28, rough=0.2)
    # large timber thatch shelter
    for sx in (-14, -5):
        for sy in (2, 13):
            cyl('el_post', 0.4, 0.35, 7, (sx, sy, 3.5), 'dark_brown', parent=e, n=10)
    cone('el_thatch_roof', 13.5, 5.5, (-9.5, 7.5, 7), 'sand', parent=e, n=4, rot=(0,0,math.pi/4))
    # rock feeding towers
    for rx, ry in [(-8, -8), (2, -12)]:
        cyl('el_hay_tower', 1.2, 0.8, 4.5, (rx, ry, 2.25), 'wood', parent=e, n=10)
        sphere('hay_bale', 1.2, (rx, ry, 4.8), 'yellow', parent=e)
    export_glb('elephant_habitat.glb')

def build_jurassic_gate():
    e = make_empty('Root')
    # Prehistoric stone & bone arch entrance along Y passage
    for sx in (-8, 8):
        sphere('j_megalith', 3.2, (sx, 0, 3.2), 'rock', scale=(0.85, 1.2, 1.6), parent=e, nu=10, nv=8)
        # giant rib bones curving up
        tube('j_rib', [(sx, -3, 1), (sx*0.9, -1, 8), (sx*0.45, 0, 13)], 0.45, 'cream', parent=e, segs=8, taper=(0.5, 0.2))
        tube('j_rib2', [(sx, 3, 1), (sx*0.9, 1, 8), (sx*0.45, 0, 13)], 0.45, 'cream', parent=e, segs=8, taper=(0.5, 0.2))
    box('j_top_slab', 18, 5, 2.2, (0, 0, 12.8), 'dark_brown', parent=e)
    sphere('j_skull_badge', 2.2, (0, -2.4, 13.0), 'cream', scale=(1.3, 0.9, 0.8), parent=e)
    # fern clusters at base
    for fx in (-11, -6, 6, 11):
        for k in range(5):
            a = 2*math.pi*k/5
            box('fern_leaf', 0.5, 3.5, 0.12, (fx + math.cos(a)*1.3, math.sin(a)*1.3, 1.2), 'leaf', rot=(0.5*math.sin(a), 0.5*math.cos(a), a), parent=e)
    export_glb('jurassic_gate.glb')

def build_reptile_house():
    e = make_empty('Root')
    cyl('rh_base', 14, 14, 3.5, (0, 0, 1.75), 'stone', parent=e, n=8)
    lathe('rh_glass_dome', [(14.2*math.cos(j/10*math.pi/2), 3.5 + 11*math.sin(j/10*math.pi/2)) for j in range(11)], (0,0,0), 'glass', parent=e, n=16)
    box('rh_entrance', 6, 5, 4, (0, -13, 2), 'stone', parent=e)
    export_glb('reptile_house.glb')

def build_cable_station():
    e = make_empty('Root')
    # Cable line runs along Blender Y axis (Three.js -Z local? cable stations we orient toward next station in Three.js!)
    # Keep cable direction along local Y in Blender (= local Z in Three.js): openings on -Y and +Y faces!
    box('cs_pad', 22, 32, 0.4, (0, 0, 0.2), 'stone', parent=e)
    # station hall side walls (leaving center corridor along Y open for cable & cabins)
    for sx in (-8.5, 8.5):
        box('cs_wall', 4.5, 26, 11, (sx, 0, 5.5), 'cream', parent=e)
        box('cs_win_band', 0.2, 22, 2.5, (sx*1.26, 0, 6.5), 'glass', parent=e)
    box('cs_floor', 21, 28, 0.5, (0, 0, 2.2), 'wood', parent=e)
    box('cs_roof', 24, 30, 1.2, (0, 0, 12), 'red', parent=e)
    box('cs_roof_upper', 16, 22, 1.0, (0, 0, 13.0), 'crimson', parent=e)
    # tall support mast beside station (x = +13) rising to h=32 with cross arm along Y? Arm along X so sheaves support cable along Y
    cyl('cs_mast', 0.8, 0.55, 32, (14, 0, 16), 'steel', parent=e, n=12)
    box('cs_crossarm', 6.5, 1.0, 0.8, (14, 0, 31.5), 'yellow', parent=e)
    cyl('cs_bullwheel', 2.2, 2.2, 0.5, (0, 0, 29.5), 'dark_grey', parent=e, n=20)
    cyl('cs_bull_pole', 0.35, 0.35, 17, (0, 0, 20.5), 'steel', parent=e, n=8)
    export_glb('cable_station.glb')

def build_train_station_safari():
    e = make_empty('Root')
    # Long boarding platform along X (track along X on y=-4, platform at y=0)
    box('ts_platform', 46, 7, 1.1, (0, 1.0, 0.55), 'wood', parent=e)
    box('ts_yellow_line', 45, 0.25, 0.04, (0, -2.3, 1.12), 'yellow', parent=e)
    # pitched roof over platform
    for sx in range(-20, 21, 5):
        cyl('ts_post', 0.2, 0.2, 5.2, (sx, 1.0, 3.3), 'wood', parent=e, n=8)
    box('ts_roof_a', 48, 6, 0.4, (0, -0.6, 6.4), 'jungle', rot=(0.25, 0, 0), parent=e)
    box('ts_roof_b', 48, 6, 0.4, (0, 2.6, 6.4), 'jungle', rot=(-0.25, 0, 0), parent=e)
    # clock/signal tower on platform end
    box('ts_clock_tower', 4, 4, 11, (23, 2, 5.5), 'wood', parent=e)
    cone('ts_clock_roof', 3.2, 4, (23, 2, 11), 'red', parent=e, n=4, rot=(0,0,math.pi/4))
    cyl('ts_clock_face', 1.1, 1.1, 0.2, (23, -0.05, 9.2), 'cream', rot=(math.pi/2,0,0), parent=e, n=16)
    # straight track segment along X at y = -4
    box('ts_gravel_bed', 64, 3.6, 0.25, (0, -4, 0.125), 'grey', parent=e)
    for x in range(-30, 31, 1):
        box(f'sleeper_{x}', 0.22, 2.4, 0.14, (x, -4, 0.32), 'dark_brown', parent=e)
    for ry in (-4.85, -3.15):
        box('ts_rail', 64, 0.12, 0.18, (0, ry, 0.46), 'steel', parent=e, metal=0.4, rough=0.4)
    export_glb('train_station_safari.glb')

def build_water_funnel():
    e = make_empty('Root')
    # Giant water park funnel slide: launch tower at north (y=+22), steep tube down to funnel center (0,0), big tilted funnel mouth facing south-west, splash exit pool on south (-Y)
    # Launch tower height 30m
    box('wf_tower_core', 6, 6, 30, (0, 22, 15), 'teal', parent=e)
    for sx in (-3.5, 3.5):
        for sy in (18.5, 25.5):
            cyl('wf_tleg', 0.3, 0.3, 30, (sx, sy, 15), 'steel', parent=e, n=10)
    for z in range(5, 30, 5):
        box(f'wf_plat_{z}', 7.5, 7.5, 0.4, (0, 22, z), 'sky_blue', parent=e)
    # Enclosed launch tube descending steeply from (0,20,29) to (0,4,9)
    tube('wf_drop_pipe', [(0, 20, 29), (0, 15, 27), (0, 9, 20), (0, 4.5, 11), (0, 2.5, 8.5)], 1.35, 'yellow', parent=e, segs=16)
    # Funnel body: tilted lathe trumpet!
    # Build funnel as separate Empty at throat (0, 2.5, 8.5), tilted around X so wide mouth faces downward/outward toward -Y
    fn = make_empty('Funnel', (0, 2.5, 8.5), parent=e)
    fn.rotation_euler = (-1.05, 0, 0)  # tilt local +Z axis forward/down toward -Y
    # lathe profile along local +Z from throat r=1.3 at z=0 to mouth r=12 at z=15
    prof = []
    for j in range(14):
        t = j/13.0
        r = 1.35 + (12.0 - 1.35)*(t**1.55)
        z = 15.0*t
        prof.append((r, z))
    # outer colorful striped shell & inner smooth water-blue shell
    lathe('funnel_outer', prof, (0,0,0), 'sky_blue', parent=fn, n=40)
    prof_in = [(max(0.5, r-0.35), z+0.05) for (r, z) in reversed(prof)]
    lathe('funnel_inner', list(reversed(prof_in)), (0,0,0), 'cyan', parent=fn, n=40, smooth=True)
    # colorful rim rings along outside
    for idx, (r, z) in enumerate([(4.5, 6.2), (8.0, 10.6), (11.5, 14.4)]):
        torus(f'funnel_band_{idx}', r, 0.28, (0, 0, z), 'red' if idx%2==0 else 'orange', parent=fn, n=40, m=8)
    # rim lip
    torus('funnel_lip', 12.1, 0.4, (0, 0, 15.0), 'yellow', parent=fn, n=48, m=10)
    # support columns under funnel rim & pool basin
    for sx in (-10, 10):
        cyl('f_sup_col', 0.4, 0.4, 10, (sx, -8, 5), 'steel', parent=e, n=10)
    box('f_runout_pool', 22, 24, 0.8, (0, -16, 0.4), 'white', parent=e)
    box('f_runout_water', 20, 22, 0.4, (0, -16, 0.85), 'cyan', parent=e, rough=0.12)
    export_glb('water_funnel.glb')

def build_boat_dock():
    e = make_empty('Root')
    box('bd_pier', 22, 5, 0.3, (0, 0, 0.35), 'wood', parent=e)
    for sx in range(-10, 11, 4):
        for sy in (-2.2, 2.2):
            cyl('bd_pile', 0.18, 0.18, 1.5, (sx, sy, -0.2), 'dark_brown', parent=e, n=8)
    # shelter on dock
    for sx in (-8, -2):
        for sy in (-2, 2):
            cyl('bd_post', 0.12, 0.12, 3.2, (sx, sy, 1.9), 'wood', parent=e, n=8)
    box('bd_roof', 8, 5.6, 0.3, (-5, 0, 3.6), 'terra', parent=e)
    # life ring buoys
    for lx in (-7, -3):
        torus('lifebuoy', 0.45, 0.12, (lx, -2.6, 2.2), 'orange', rot=(math.pi/2,0,0), parent=e, n=16, m=8)
    export_glb('boat_dock.glb')

def build_boat():
    e = make_empty('Root')
    # open wetland tour boat (bow at -Y)
    sphere('bt_hull', 1.4, (0, 0, 0.25), 'wood', scale=(1.2, 3.4, 0.45), parent=e)
    box('bt_deck', 2.6, 7.2, 0.15, (0, 0, 0.5), 'cream', parent=e)
    box('bt_cabin_glass', 2.4, 5.5, 1.3, (0, 0.4, 1.25), 'glass', parent=e, rough=0.2)
    box('bt_canopy_roof', 2.9, 6.4, 0.2, (0, 0.4, 2.05), 'green', parent=e)
    box('bt_bow_trim', 1.2, 1.2, 0.4, (0, -3.5, 0.62), 'red', parent=e)
    export_glb('boat.glb')

def build_bird_canopy():
    e = make_empty('Root')
    # Wetland viewing pavilion / aviary pergola
    box('bc_deck', 16, 14, 0.3, (0, 0, 0.2), 'wood', parent=e)
    for sx in (-6, 0, 6):
        for sy in (-5, 5):
            cyl('bc_post', 0.2, 0.2, 5.5, (sx, sy, 2.9), 'wood', parent=e, n=8)
    # arched roof ribs
    for sx in (-6, -3, 0, 3, 6):
        pts = [(sx, -6*math.cos(j/8*math.pi), 5.4 + 2.5*math.sin(j/8*math.pi)) for j in range(9)]
        tube(f'bc_arch_{sx}', pts, 0.12, 'wood', parent=e, segs=6)
    box('bc_roof_cover', 14.5, 11, 0.25, (0, 0, 7.8), 'leaf', parent=e)
    # bird perch stands & feeders
    for px, py in [(-4, 0), (3, -2), (4, 3)]:
        cyl('perch_pole', 0.08, 0.08, 3.5, (px, py, 1.8), 'wood', parent=e, n=6)
        box('perch_bar', 1.8, 0.08, 0.08, (px, py, 3.4), 'wood', parent=e)
        sphere('perch_bird1', 0.28, (px-0.4, py, 3.65), 'red', parent=e, nu=8, nv=6)
        sphere('perch_bird2', 0.25, (px+0.45, py, 3.62), 'yellow', parent=e, nu=8, nv=6)
    export_glb('bird_canopy.glb')

def build_hippo_pool():
    e = make_empty('Root')
    cyl('hp_rim', 15, 15, 0.8, (0, 0, 0.4), 'stone', parent=e, n=28)
    cyl('hp_water', 14, 14, 0.4, (0, 0, 0.7), 'cyan', parent=e, n=28, rough=0.15)
    # hippo bodies partially submerged (grey rounded humps + ears + eyes)
    for hx, hy in [(-4, 2), (3, -3), (5, 4)]:
        sphere('hippo_back', 2.2, (hx, hy, 0.9), 'grey', scale=(1.3, 1.7, 0.65), parent=e)
        sphere('hippo_head', 1.3, (hx, hy-3.0, 0.95), 'grey', scale=(1.1, 1.2, 0.8), parent=e)
        for sx in (-0.6, 0.6):
            sphere('hippo_eye', 0.2, (hx+sx, hy-2.5, 1.75), 'black', parent=e, nu=8, nv=6)
            sphere('hippo_ear', 0.22, (hx+sx*1.3, hy-1.6, 1.85), 'grey', parent=e, nu=8, nv=6)
    # viewing boardwalk with railings on south (-Y)
    box('hp_boardwalk', 26, 5, 0.35, (0, -16, 0.6), 'wood', parent=e)
    box('hp_railing', 26, 0.15, 1.0, (0, -18.3, 1.2), 'wood', parent=e)
    export_glb('hippo_pool.glb')

def build_plaza_fountain():
    e = make_empty('Root')
    cyl('pf_plaza', 18, 18, 0.2, (0, 0, 0.1), 'stone', parent=e, n=48)
    cyl('pf_basin1', 7.5, 7.5, 0.9, (0, 0, 0.45), 'cream', parent=e, n=40)
    cyl('pf_water1', 7.0, 7.0, 0.95, (0, 0, 0.48), 'cyan', parent=e, n=40, rough=0.15)
    cyl('pf_col1', 1.2, 0.9, 2.6, (0, 0, 1.3), 'cream', parent=e, n=20)
    cyl('pf_basin2', 4.0, 4.0, 0.5, (0, 0, 2.6), 'cream', parent=e, n=32)
    cyl('pf_water2', 3.7, 3.7, 0.55, (0, 0, 2.62), 'cyan', parent=e, n=32, rough=0.15)
    cone('pf_spire', 0.8, 3.0, (0, 0, 2.85), 'gold', parent=e, n=16)
    sphere('pf_top_glow', 0.55, (0, 0, 6.0), 'yellow', parent=e, emit=3.0)
    # surrounding flower rings & lamp posts
    for i in range(8):
        a = 2*math.pi*i/8
        x, y = 12.5*math.cos(a), 12.5*math.sin(a)
        cyl(f'fplanter{i}', 1.4, 1.5, 0.7, (x, y, 0.35), 'terra', parent=e, n=14)
        sphere(f'fbush{i}', 1.3, (x, y, 1.2), 'leaf', scale=(1,1,0.7), parent=e, nu=10, nv=8)
        sphere(f'flower_{i}', 0.6, (x, y, 1.8), 'red' if i%2==0 else 'yellow', parent=e, nu=8, nv=6)
    for i in range(4):
        a = 2*math.pi*i/4 + math.pi/4
        add_lamp_post(e, 16*math.cos(a), 16*math.sin(a), 0, 5.5)
    export_glb('plaza_fountain.glb')

def build_circus_stage():
    e = make_empty('Root')
    # Outdoor circus festival stage: performance deck + grand circus canopy roof on trusses + LED wall + speakers
    box('cs_stage_floor', 26, 16, 1.4, (0, 0, 0.7), 'dark_grey', parent=e)
    # LED backdrop (emissive colorful gradient-ish panel)
    box('cs_led_wall', 22, 0.6, 10, (0, 7.2, 6.4), 'navy', parent=e)
    for k, col in enumerate(['magenta', 'purple', 'blue', 'cyan', 'yellow', 'red']):
        box(f'led_bar_{k}', 3.2, 0.15, 8.5, (-8.5 + k*3.4, 6.85, 6.4), col, parent=e, emit=1.5)
    # canopy trusses
    for sx in (-12, 12):
        for sy in (-7, 7):
            cyl('cs_truss', 0.3, 0.3, 14, (sx, sy, 7), 'steel', parent=e, n=8)
    # big circus striped canopy roof (cone segments alternating colors -> use two overlapping cones scaled? Use torus + multi-color pennants + crimson roof)
    cone('cs_canopy_main', 17.5, 6.5, (0, 0, 14.0), 'crimson', parent=e, n=24)
    cyl('cs_canopy_fascia', 17.5, 17.5, 1.0, (0, 0, 14.2), 'gold', parent=e, n=24)
    cone('cs_canopy_top_tent', 8.0, 5.0, (0, 0, 20.2), 'yellow', parent=e, n=24)
    add_flag(e, 0, 0, 24.8, 5, 'red')
    # speaker stacks & stage lights
    for sx in (-13.5, 13.5):
        box('speaker_stack', 2.0, 2.0, 6.0, (sx, 5.5, 3.0), 'black', parent=e)
    for i in range(8):
        lx = -10 + i*2.85
        sphere(f'stage_light_{i}', 0.45, (lx, -6.8, 13.5), 'yellow' if i%2==0 else 'magenta', parent=e, emit=4.0, nu=8, nv=6)
    export_glb('circus_stage.glb')

def build_theatre_flat_ride(name='flat_ride_building.glb', sciFi=False):
    e = make_empty('Root')
    cyl('fr_pad', 14, 14, 0.3, (0, 0, 0.15), 'stone', parent=e, n=32)
    if sciFi:
        # sci-fi flying saucer dome ride (星际战舰)
        cyl('ufo_base', 10, 12, 2.0, (0, 0, 1.0), 'dark_grey', parent=e, n=32)
        sphere('ufo_dome', 9.0, (0, 0, 3.0), 'steel', scale=(1, 1, 0.42), parent=e, metal=0.3, rough=0.4)
        torus('ufo_ring_glow', 9.5, 0.35, (0, 0, 2.5), 'cyan', parent=e, n=40, m=8)
        sphere('ufo_beacon', 1.5, (0, 0, 6.8), 'sky_blue', parent=e, emit=2.0)
    else:
        box('fr_bldg', 16, 14, 8, (0, 0, 4), 'cream', parent=e)
        box('Accent', 16.4, 14.4, 1.2, (0, 0, 8.3), 'teal', parent=e)
        box('fr_roof', 15, 13, 2.2, (0, 0, 10.0), 'teal', parent=e)
        # gear or round decorative top
        torus('fr_gear_ring', 4.2, 0.45, (0, 0, 11.5), 'copper', parent=e, n=24, m=8)
        for i in range(8):
            a = 2*math.pi*i/8
            box(f'gear_tooth_{i}', 0.8, 0.8, 0.6, (4.5*math.cos(a), 4.5*math.sin(a), 11.5), 'copper', parent=e)
        box('fr_door', 4, 0.3, 4, (0, -7.1, 2), 'glass_dark', parent=e)
    export_glb(name)

# RUN ALL
builders = [
    build_panda, build_koala, build_giraffe, build_elephant,
    lambda: build_tiger('orange'), lambda: build_tiger('white'),
    build_zebra, build_flamingo, lambda: build_swan('white'), lambda: build_swan('black'),
    build_dino, build_antelope,
    build_coaster_car, build_train_loco, build_train_car, build_cable_car, build_flume_boat,
    build_carousel, build_ferris_wheel, build_drop_tower, build_pendulum, build_swing_chair, build_pirate_ship,
    build_circus_dome, build_panda_hotel, build_chimelong_hotel, build_hotel_generic,
    build_gate_arch, build_safari_gate, build_metro_entrance, build_rail_station, build_bus_shelter, build_service_kiosk,
    build_restaurant, build_theatre, build_haunted_house, build_amphitheatre,
    build_panda_pavilion, build_koala_pavilion, build_tiger_mountain, build_savanna_shelter, build_elephant_habitat,
    build_jurassic_gate, build_reptile_house, build_cable_station, build_train_station_safari,
    build_water_funnel, build_boat_dock, build_boat, build_bird_canopy, build_hippo_pool, build_plaza_fountain, build_circus_stage,
    lambda: build_theatre_flat_ride('flat_ride_building.glb', False),
    lambda: build_theatre_flat_ride('ufo_building.glb', True),
]

if __name__ == '__main__':
    clean_scene()
    for b in builders:
        try:
            clean_scene()
            b()
        except Exception as ex:
            import traceback
            print('MODEL ERROR in', getattr(b, '__name__', str(b)), ':', ex, flush=True)
            traceback.print_exc()

    print('ALL BLENDER MODELS FINISHED. Total GLBs:', len([f for f in os.listdir(OUT_DIR) if f.endswith('.glb')]), flush=True)
