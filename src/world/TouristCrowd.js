import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function partGeo(geo, colorHex, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
  g.applyMatrix4(m);
  const c = new THREE.Color(colorHex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function buildPersonPrototype(p) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const sph = new THREE.SphereGeometry(1, 10, 8);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 10);
  const cone = new THREE.ConeGeometry(1, 1, 10);
  const s = p.kid ? 0.74 : 1.0;
  const parts = [
    // legs & shoes
    partGeo(cyl, p.pants, -0.1, 0.42 * s, 0, 0.08, 0.78 * s, 0.08),
    partGeo(cyl, p.pants, 0.1, 0.42 * s, 0, 0.08, 0.78 * s, 0.08),
    partGeo(box, 0x222222, -0.1, 0.05, 0.04, 0.16, 0.1, 0.27),
    partGeo(box, 0x222222, 0.1, 0.05, 0.04, 0.16, 0.1, 0.27),
    // torso shirt & arms
    partGeo(box, p.shirt, 0, 1.06 * s, 0, 0.44, 0.56 * s, 0.26),
    partGeo(cyl, p.shirt, -0.28, 1.04 * s, 0, 0.065, 0.52 * s, 0.065, 0, 0.12),
    partGeo(cyl, p.shirt, 0.28, 1.04 * s, 0, 0.065, 0.52 * s, 0.065, 0, -0.12),
    // head, hair, face
    partGeo(sph, 0xf5c9a4, 0, 1.52 * s, 0, 0.17, 0.19, 0.17),
    partGeo(sph, p.hair || 0x2b2118, 0, 1.6 * s, -0.025, 0.175, 0.15, 0.17),
    partGeo(sph, 0x222222, -0.06, 1.54 * s, 0.155, 0.018, 0.022, 0.018),
    partGeo(sph, 0x222222, 0.06, 1.54 * s, 0.155, 0.018, 0.022, 0.018)
  ];
  if (p.hat) {
    parts.push(partGeo(cyl, p.hat, 0, 1.68 * s, 0, 0.27, 0.03, 0.27));
    parts.push(partGeo(cyl, p.hat, 0, 1.74 * s, 0, 0.17, 0.12, 0.17));
  }
  if (p.backpack) {
    parts.push(partGeo(box, p.backpack, 0, 1.08 * s, -0.19, 0.32, 0.4, 0.15));
  }
  if (p.skirt) {
    parts.push(partGeo(cone, p.shirt, 0, 0.72 * s, 0, 0.3, 0.38, 0.24, Math.PI, 0));
  }
  if (p.balloon) {
    parts.push(partGeo(cyl, 0xeeeeee, 0.34, 1.42 * s, 0.05, 0.008, 0.85, 0.008, 0, -0.1));
    parts.push(partGeo(sph, p.balloon, 0.42, 1.95 * s, 0.05, 0.19, 0.23, 0.19));
  }
  return mergeGeometries(parts, false);
}

export class TouristCrowd {
  constructor(scene, mapData, nav, poiMap, interiors = []) {
    this.scene = scene;
    this.nav = nav;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.dummy = new THREE.Object3D();

    const presets = [
      { shirt: 0xe53935, pants: 0x2c3e50, backpack: 0xfbc02d, hair: 0x1f1a17 },
      { shirt: 0x1e88e5, pants: 0x37474f, hat: 0xf5f5f5, hair: 0x3e2723 },
      { shirt: 0xec407a, pants: 0xad1457, skirt: true, hair: 0x1b1512 },
      { shirt: 0xfdd835, pants: 0x3949ab, backpack: 0xe53935, balloon: 0xff5252, kid: true },
      { shirt: 0x43a047, pants: 0x5d4037, backpack: 0x6d4c41, hair: 0x2c221e },
      { shirt: 0x8e24aa, pants: 0x283593, balloon: 0xffd740, kid: true }
    ];
    this.meshes = presets.map(p => {
      const geo = buildPersonPrototype(p);
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), 80);
      m.count = 0;
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    });
    this.lists = presets.map(() => []);

    // Paths along park footways
    const paths = [];
    for (const r of (mapData.roads || [])) {
      if (r.k !== 3 || !r.p || r.p.length < 3) continue;
      let len = 0;
      const segs = [];
      for (let i = 1; i < r.p.length; i++) {
        const dx = r.p[i][0] - r.p[i - 1][0], dz = r.p[i][1] - r.p[i - 1][1];
        const l = Math.hypot(dx, dz);
        if (l > 0.1) { segs.push({ x0: r.p[i - 1][0], z0: r.p[i - 1][1], dx, dz, l, start: len }); len += l; }
      }
      if (len >= 32) paths.push({ segs, len });
    }

    let seed = 777123;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const addPerson = (obj) => {
      const k = Math.floor(rand() * this.meshes.length);
      if (this.lists[k].length < 80) { obj.kindIdx = k; this.lists[k].push(obj); }
    };

    for (let i = 0; i < 132 && paths.length; i++) {
      const path = paths[Math.floor(rand() * paths.length)];
      addPerson({
        mode: 'walk', path, s: rand() * path.len, dir: rand() < 0.5 ? 1 : -1,
        speed: 0.85 + rand() * 0.65, lat: (rand() - 0.5) * 2.2,
        timer: 3 + rand() * 14, paused: false, phase: rand() * 10,
        x: path.segs[0].x0, z: path.segs[0].z0, yaw: rand() * 6.28
      });
    }

    // Standers admiring animal exhibits & landmark rides in loose arcs
    const focusIds = ['s_panda_land', 's_giraffe', 's_koala', 's_tiger_hill', 'p_carousel', 'p_rocket', 's_elephant', 's_flamingo'];
    for (const id of focusIds) {
      const p = poiMap.get(id);
      if (!p) continue;
      const cx = p.mx, cz = p.mz;
      let placed = 0;
      for (let t = 0; t < 160 && placed < 9; t++) {
        const a = rand() * Math.PI * 2;
        const r = 14 + rand() * 16;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (!nav.isWalkable(x, z, 0)) continue;
        addPerson({ mode: 'stand', x, z, yaw: Math.atan2(cx - x, cz - z) + (rand() - 0.5) * 0.4, phase: rand() * 10 });
        placed++;
      }
    }

    // Indoor museum visitors looking at exhibits
    for (const it of interiors) {
      for (let k = 0; k < 7; k++) {
        const lx = (k % 2 ? 1 : -1) * (3.6 + rand() * 4.8), lz = -6.5 + rand() * 12;
        const [x, z] = it.localToWorld(lx, lz);
        const [tx, tz] = it.localToWorld(0, -4);
        addPerson({ mode: 'stand', x, z, yaw: Math.atan2(tx - x, tz - z), phase: rand() * 10, indoorScale: 1.0 });
      }
    }

    for (let k = 0; k < this.meshes.length; k++) this.meshes[k].count = this.lists[k].length;
    this.total = this.lists.reduce((s, l) => s + l.length, 0);
  }

  _sample(path, s) {
    for (const sg of path.segs) {
      if (s <= sg.start + sg.l) {
        const u = Math.max(0, Math.min(1, (s - sg.start) / sg.l));
        return [sg.x0 + sg.dx * u, sg.z0 + sg.dz * u, sg.dx / sg.l, sg.dz / sg.l];
      }
    }
    const last = path.segs[path.segs.length - 1];
    return [last.x0 + last.dx, last.z0 + last.dz, last.dx / last.l, last.dz / last.l];
  }

  update(dt, t) {
    const d = this.dummy;
    for (let k = 0; k < this.meshes.length; k++) {
      const list = this.lists[k], inst = this.meshes[k];
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        let bob = 0, sway = 0;
        if (p.mode === 'walk') {
          p.timer -= dt;
          if (p.timer <= 0) { p.paused = !p.paused; p.timer = p.paused ? 4 + Math.random() * 5 : 12 + Math.random() * 16; }
          if (!p.paused) {
            const ds = p.dir * p.speed * dt;
            p.s += ds;
            if (p.s >= p.path.len - 0.5) { p.s = p.path.len - 0.5; p.dir = -1; }
            else if (p.s <= 0.5) { p.s = 0.5; p.dir = 1; }
          }
          const [px, pz, tx0, tz0] = this._sample(p.path, p.s);
          const tx = tx0 * p.dir, tz = tz0 * p.dir;
          let x = px - tz * p.lat, z = pz + tx * p.lat;
          if (!this.nav.isWalkable(x, z, 0)) { x = px; z = pz; }
          p.x = x; p.z = z;
          p.yaw = Math.atan2(tx, tz);
          if (!p.paused) { bob = Math.abs(Math.sin(t * 7.5 + p.phase)) * 0.05; sway = Math.sin(t * 7.5 + p.phase) * 0.035; }
          else p.yaw += Math.sin(t * 0.8 + p.phase) * 0.25;
        } else {
          sway = Math.sin(t * 1.4 + p.phase) * 0.02;
        }
        d.position.set(p.x, bob, p.z);
        d.rotation.set(0, p.yaw, sway);
        d.scale.setScalar(1.12);
        d.updateMatrix();
        inst.setMatrixAt(i, d.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
    }
  }
}
