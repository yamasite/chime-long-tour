import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../utils.js';

function bakeVertexColoredGeometry(root) {
  const geos = [];
  root.updateMatrixWorld(true);
  root.traverse((m) => {
    if (!m.isMesh) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const c = m.material.color || new THREE.Color(0xffffff);
    const cnt = g.attributes.position.count;
    const cols = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geos.push(g);
  });
  return geos.length ? mergeGeometries(geos, false) : null;
}

function bakeBodyOnlyCarGeometry() {
  // White-tinted body shapes (tinted per-instance via setColorAt) separate from dark glass/wheels
  const bodyParts = [];
  const bodyBox = new THREE.BoxGeometry(1.85, 0.62, 4.3);
  bodyBox.translate(0, 0.58, 0);
  bodyParts.push(bodyBox.toNonIndexed());
  const hood = new THREE.BoxGeometry(1.78, 0.2, 1.2);
  hood.translate(0, 0.9, 1.35);
  bodyParts.push(hood.toNonIndexed());
  const trunk = new THREE.BoxGeometry(1.78, 0.18, 0.9);
  trunk.translate(0, 0.9, -1.5);
  bodyParts.push(trunk.toNonIndexed());
  for (const g of bodyParts) {
    const cols = new Float32Array(g.attributes.position.count * 3).fill(1);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }

  const darkParts = [];
  const cabin = new THREE.BoxGeometry(1.55, 0.52, 2.0);
  cabin.translate(0, 1.12, -0.1);
  darkParts.push(cabin.toNonIndexed());
  for (const sx of [-0.9, 0.9]) {
    for (const sz of [-1.35, 1.35]) {
      const w = new THREE.BoxGeometry(0.26, 0.52, 0.62);
      w.translate(sx, 0.28, sz);
      darkParts.push(w.toNonIndexed());
    }
  }
  const bumper = new THREE.BoxGeometry(1.88, 0.18, 4.36);
  bumper.translate(0, 0.34, 0);
  darkParts.push(bumper.toNonIndexed());
  for (const g of darkParts) {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.deleteAttribute('color');
  }
  // merge bodyParts (has color & normal) separately from darkParts (normal only, no color)
  for (const g of darkParts) {
    // keep only position/normal
  }
  return { bodyGeo: mergeGeometries(bodyParts, false), darkGeo: mergeGeometries(darkParts, false) };
}

export class AmbientLife {
  constructor(scene, modelLib, mapData) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.mapData = mapData;
    this.cars = [];
    this.walkers = [];

    this._initRoadTraffic();
    // walking visitors are now handled by TouristCrowd
  }

  _initRoadTraffic() {
    const parks = Object.values(this.mapData.parks || {}).map(o => o.p);
    const pip = (x, z, ring) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
        if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-12) + xi)) inside = !inside;
      }
      return inside;
    };
    const roadCandidates = [];
    for (const r of this.mapData.roads) {
      if (r.k > 1 || r.p.length < 4) continue;
      // compute polyline length & check sample points NOT inside theme parks (real public arterial roads only)
      let len = 0;
      const cum = [0];
      for (let i = 1; i < r.p.length; i++) {
        len += Math.hypot(r.p[i][0] - r.p[i - 1][0], r.p[i][1] - r.p[i - 1][1]);
        cum.push(len);
      }
      if (len < 180 || len > 2600) continue;
      let inPark = false;
      for (let s = 0; s <= 8; s++) {
        const idx = Math.floor((r.p.length - 1) * (s / 8));
        const [x, z] = r.p[idx];
        for (const poly of parks) if (pip(x, z, poly)) { inPark = true; break; }
        if (inPark) break;
      }
      if (!inPark) roadCandidates.push({ pts: r.p, cum, len });
    }

    // Pick spread roads (prefer roads near metro / 汉溪大道 / 番禺大道)
    const chosen = [];
    for (const c of roadCandidates) {
      if (chosen.some(o => Math.abs(o.pts[0][0] - c.pts[0][0]) < 60 && Math.abs(o.pts[0][1] - c.pts[0][1]) < 60)) continue;
      chosen.push(c);
      if (chosen.length >= 22) break;
    }

    const carCount = Math.min(84, chosen.length * 4);
    if (!carCount) return;
    const { bodyGeo, darkGeo } = bakeBodyOnlyCarGeometry();
    const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25 });
    this.carBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, carCount);
    this.carDarks = new THREE.InstancedMesh(darkGeo, new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.5 }), carCount);

    // Headlight & taillight bars (local matrices relative to car center)
    const hlGeo = new THREE.BoxGeometry(1.5, 0.13, 0.08);
    const tlGeo = new THREE.BoxGeometry(1.5, 0.12, 0.08);
    this.headLights = new THREE.InstancedMesh(hlGeo, new THREE.MeshBasicMaterial({ color: 0xfff3c4 }), carCount);
    this.tailLights = new THREE.InstancedMesh(tlGeo, new THREE.MeshBasicMaterial({ color: 0xff2b2b }), carCount);
    this.hlOffset = new THREE.Matrix4().makeTranslation(0, 0.62, 2.16);
    this.tlOffset = new THREE.Matrix4().makeTranslation(0, 0.66, -2.16);

    const colors = [0xe2e8f0, 0xffffff, 0x1e293b, 0xdc2626, 0x2563eb, 0x64748b, 0x94a3b8, 0xfacc15, 0x475569];
    const rng = mulberry32(701);
    const cCol = new THREE.Color();
    let idx = 0;
    for (const road of chosen) {
      const nOnRoad = Math.min(5, Math.max(2, Math.round(carCount / chosen.length)));
      for (let k = 0; k < nOnRoad && idx < carCount; k++) {
        this.cars.push({
          road, s: rng() * road.len, dir: rng() < 0.5 ? 1 : -1,
          speed: 11 + rng() * 9, lane: (2.4 + rng() * 0.4)
        });
        cCol.setHex(colors[Math.floor(rng() * colors.length)]);
        this.carBodies.setColorAt(idx, cCol);
        idx++;
      }
    }
    this.carBodies.count = this.cars.length;
    this.carDarks.count = this.cars.length;
    this.headLights.count = this.cars.length;
    this.tailLights.count = this.cars.length;
    this.carBodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.carDarks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.headLights.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tailLights.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.carBodies.frustumCulled = false;
    this.carDarks.frustumCulled = false;
    this.headLights.frustumCulled = false;
    this.tailLights.frustumCulled = false;
    this.group.add(this.carBodies, this.carDarks, this.headLights, this.tailLights);
  }

  _initWalkingVisitors(modelLib) {
    const tpl = modelLib.instantiate('visitor_family');
    if (!tpl) return;
    const geo = bakeVertexColoredGeometry(tpl);
    if (!geo) return;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
    const paths = [];
    for (const r of this.mapData.roads) {
      if (r.k !== 3 || r.p.length < 3) continue;
      let len = 0;
      const cum = [0];
      for (let i = 1; i < r.p.length; i++) {
        len += Math.hypot(r.p[i][0] - r.p[i - 1][0], r.p[i][1] - r.p[i - 1][1]);
        cum.push(len);
      }
      if (len > 55) paths.push({ pts: r.p, cum, len });
      if (paths.length >= 28) break;
    }
    if (!paths.length) return;
    const count = Math.min(30, paths.length);
    this.walkInst = new THREE.InstancedMesh(geo, mat, count);
    this.walkInst.castShadow = true;
    this.walkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.walkInst.frustumCulled = false;
    const rng = mulberry32(2028);
    for (let i = 0; i < count; i++) {
      const p = paths[i % paths.length];
      this.walkers.push({ path: p, s: rng() * p.len, dir: rng() < 0.5 ? 1 : -1, speed: 1.05 + rng() * 0.45, phase: rng() * 6 });
    }
    this.group.add(this.walkInst);
  }

  _samplePolyline(road, s) {
    const { pts, cum, len } = road;
    s = Math.max(0, Math.min(len, s));
    let lo = 0, hi = cum.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid; else hi = mid;
    }
    const s0 = cum[lo], s1 = cum[hi];
    const u = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
    const x = pts[lo][0] + (pts[hi][0] - pts[lo][0]) * u;
    const z = pts[lo][1] + (pts[hi][1] - pts[lo][1]) * u;
    const dx = pts[hi][0] - pts[lo][0], dz = pts[hi][1] - pts[lo][1];
    const dl = Math.hypot(dx, dz) || 1;
    return [x, z, dx / dl, dz / dl];
  }

  update(dt, t, nightFactor = 0) {
    const dummy = new THREE.Object3D();
    const mTmp = new THREE.Matrix4();

    // Cars on arterial roads
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      c.s += c.dir * c.speed * dt;
      if (c.s > c.road.len - 4) { c.s = c.road.len - 4; c.dir = -1; }
      else if (c.s < 4) { c.s = 4; c.dir = 1; }
      const [x, z, tx0, tz0] = this._samplePolyline(c.road, c.s);
      const tx = tx0 * c.dir, tz = tz0 * c.dir;
      // right-hand lane offset: right vector = (-tz, tx)
      const px = x - tz * c.lane, pz = z + tx * c.lane;
      dummy.position.set(px, 0.08, pz);
      dummy.lookAt(px + tx, 0.08, pz + tz);
      dummy.updateMatrix();
      this.carBodies.setMatrixAt(i, dummy.matrix);
      this.carDarks.setMatrixAt(i, dummy.matrix);
      mTmp.copy(dummy.matrix).multiply(this.hlOffset);
      this.headLights.setMatrixAt(i, mTmp);
      mTmp.copy(dummy.matrix).multiply(this.tlOffset);
      this.tailLights.setMatrixAt(i, mTmp);
    }
    this.carBodies.instanceMatrix.needsUpdate = true;
    this.carDarks.instanceMatrix.needsUpdate = true;
    this.headLights.instanceMatrix.needsUpdate = true;
    this.tailLights.instanceMatrix.needsUpdate = true;
    const lightsOn = nightFactor > 0.28;
    this.headLights.visible = lightsOn;
    this.tailLights.visible = lightsOn;

    // Strolling families on park paths
    if (this.walkInst) {
      for (let i = 0; i < this.walkers.length; i++) {
        const w = this.walkers[i];
        w.s += w.dir * w.speed * dt;
        if (w.s > w.path.len - 1) { w.s = w.path.len - 1; w.dir = -1; }
        else if (w.s < 1) { w.s = 1; w.dir = 1; }
        const [x, z, tx0, tz0] = this._samplePolyline(w.path, w.s);
        const tx = tx0 * w.dir, tz = tz0 * w.dir;
        dummy.position.set(x, Math.abs(Math.sin(t * 6 + w.phase)) * 0.045, z);
        dummy.rotation.set(0, Math.atan2(tx, tz), Math.sin(t * 6 + w.phase) * 0.025);
        dummy.scale.setScalar(1.25);
        dummy.updateMatrix();
        this.walkInst.setMatrixAt(i, dummy.matrix);
      }
      this.walkInst.instanceMatrix.needsUpdate = true;
    }
  }
}
