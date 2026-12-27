import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// All static geometry has white base vertex color (multiplied by per-instance shirt/pants/bag colors)
function coloredGeo(geo, rgbFn) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const p = g.attributes.position;
  const cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const c = rgbFn(p.getX(i), p.getY(i), p.getZ(i));
    cols[i * 3] = c[0]; cols[i * 3 + 1] = c[1]; cols[i * 3 + 2] = c[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

function buildHeadGeo(skin) {
  const head = new THREE.SphereGeometry(0.165, 12, 10);
  const hair = new THREE.SphereGeometry(0.172, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
  hair.rotateX(-0.22);
  hair.translate(0, 0.03, -0.018);
  const eyeL = new THREE.SphereGeometry(0.018, 6, 4); eyeL.translate(-0.058, 0.018, 0.153);
  const eyeR = new THREE.SphereGeometry(0.018, 6, 4); eyeR.translate(0.058, 0.018, 0.153);
  const parts = [
    coloredGeo(head, () => skin),
    coloredGeo(hair, () => [0.14, 0.10, 0.08]),
    coloredGeo(eyeL, () => [0.08, 0.08, 0.1]),
    coloredGeo(eyeR, () => [0.08, 0.08, 0.1])
  ];
  return mergeGeometries(parts, false);
}

export class TouristCrowd {
  constructor(scene, mapData, nav, poiMap, interiors = []) {
    this.scene = scene;
    this.nav = nav;
    this.poiMap = poiMap;
    this.interiors = interiors;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.people = [];
    this._avoidTimer = 0;
    this._pathQueue = [];

    const shirtColors = [0xe53935, 0x1e88e5, 0xec407a, 0xfdd835, 0x43a047, 0x8e24aa, 0x00acc1, 0xfb8c00, 0xffffff, 0x5e35b1, 0xd81b60, 0x00897b];
    const pantsColors = [0x2c3e50, 0x37474f, 0x5d4037, 0x1a237e, 0x455a64, 0x263238, 0x6d4c41];
    const bagColors = [0xfbc02d, 0xd32f2f, 0x1976d2, 0x7b1fa2, 0x388e3c, 0xef6c00];

    // 7 draw calls total for the whole crowd; limbs pivot at hip/shoulder joints
    const stdMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
    const torsoGeo = coloredGeo(new THREE.BoxGeometry(0.38, 0.54, 0.23), () => [1, 1, 1]);
    const legGeo = coloredGeo(new THREE.BoxGeometry(0.135, 0.78, 0.15).translate(0, -0.37, 0), (x, y) => y < -0.26 ? [0.25, 0.25, 0.27] : [1, 1, 1]);
    const armGeo = coloredGeo(new THREE.BoxGeometry(0.105, 0.54, 0.115).translate(0, -0.24, 0), () => [1, 1, 1]);
    const bagGeo = new THREE.BoxGeometry(0.3, 0.38, 0.14);
    const headGeo = buildHeadGeo([0.95, 0.77, 0.63]);

    const mkInst = (geo, mat, colored) => {
      const m = new THREE.InstancedMesh(geo, mat, 340);
      m.count = 0;
      m.castShadow = true; m.receiveShadow = true;
      m.frustumCulled = false;
      if (colored) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(340 * 3).fill(1), 3); }
      this.group.add(m);
      return m;
    };
    this.inst = {
      torso: mkInst(torsoGeo, stdMat(), true),
      legL: mkInst(legGeo, stdMat(), true),
      legR: mkInst(legGeo, stdMat(), true),
      armL: mkInst(armGeo, stdMat(), true),
      armR: mkInst(armGeo, stdMat(), true),
      bag: mkInst(bagGeo, stdMat(), true),
      head: mkInst(headGeo, stdMat(), false)
    };

    // Rig nodes reused per person each frame (parented under dRoot)
    this.rigRoot = new THREE.Object3D();
    this.rigTorso = new THREE.Object3D(); this.rigTorso.position.set(0, 1.07, 0); this.rigRoot.add(this.rigTorso);
    this.rigBag = new THREE.Object3D(); this.rigBag.position.set(0, -0.01, -0.18); this.rigTorso.add(this.rigBag);
    this.rigArmL = new THREE.Object3D(); this.rigArmL.position.set(-0.252, 0.24, 0); this.rigTorso.add(this.rigArmL);
    this.rigArmR = new THREE.Object3D(); this.rigArmR.position.set(0.252, 0.24, 0); this.rigTorso.add(this.rigArmR);
    this.rigHead = new THREE.Object3D(); this.rigHead.position.set(0, 0.44, 0); this.rigTorso.add(this.rigHead);
    this.rigLegL = new THREE.Object3D(); this.rigLegL.position.set(-0.105, 0.8, 0); this.rigRoot.add(this.rigLegL);
    this.rigLegR = new THREE.Object3D(); this.rigLegR.position.set(0.105, 0.8, 0); this.rigRoot.add(this.rigLegR);

    let seed = 77021;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    this._rand = rand;

    // Curated destination POIs across parks (plus interior museums so visitors walk through doors!)
    const destPool = [];
    for (const p of poiMap.values()) {
      if (['gate', 'animal', 'ride', 'dining', 'show'].includes(p.category) && p.status !== 'closed' && p.x !== undefined) {
        destPool.push(p);
      }
    }
    this.destPool = destPool;

    const cTmp = new THREE.Color();
    const addPerson = (props) => {
      if (this.people.length >= 330) return;
      const i = this.people.length;
      const isKid = rand() < 0.2;
      const p = {
        x: 0, z: 0, yaw: rand() * Math.PI * 2, mode: 'stand', timer: 5 + rand() * 15,
        baseSpeed: isKid ? 0.95 + rand() * 0.3 : 1.05 + rand() * 0.5, speedNow: 0,
        isKid, scale: isKid ? 0.70 + rand() * 0.08 : 0.96 + rand() * 0.1,
        hasBag: isKid || rand() < 0.48, bagCol: bagColors[Math.floor(rand() * bagColors.length)],
        shirt: shirtColors[Math.floor(rand() * shirtColors.length)], pants: pantsColors[Math.floor(rand() * pantsColors.length)],
        phase: rand() * 10, walkPhase: rand() * 6, goalPoi: null, path: [], wpIdx: 0,
        pathFails: 0, avoidX: 0, avoidZ: 0, crowdSlow: 1, lookYaw: 0,
        ...props
      };
      this.people.push(p);
      cTmp.setHex(p.shirt);
      for (const k of ['torso', 'armL', 'armR']) this.inst[k].setColorAt(i, cTmp);
      cTmp.setHex(p.pants);
      for (const k of ['legL', 'legR']) this.inst[k].setColorAt(i, cTmp);
      cTmp.setHex(p.bagCol);
      this.inst.bag.setColorAt(i, cTmp);
    };

    // 1) 160 autonomous destination-seeking pedestrians starting across park footways
    const footRoads = (mapData.roads || []).filter(r => r.k === 3 && r.p && r.p.length > 2);
    let placedWalkers = 0;
    for (let t = 0; t < 3000 && placedWalkers < 160; t++) {
      const r = footRoads[Math.floor(rand() * footRoads.length)];
      if (!r) break;
      const pt = r.p[Math.floor(rand() * r.p.length)];
      if (!nav.isWalkable(pt[0], pt[1], 0)) continue;
      addPerson({ x: pt[0], z: pt[1], mode: 'wander', goalPoi: null });
      placedWalkers++;
    }

    // 2) Stationary onlookers forming arcs around animal habitats & landmarks (occasionally raising phone to take photos)
    const focusIds = ['s_panda_land', 's_giraffe', 's_koala', 's_tiger_hill', 'p_carousel', 'p_rocket', 's_elephant', 's_flamingo', 's_train_station'];
    for (const id of focusIds) {
      const p = poiMap.get(id);
      if (!p) continue;
      let cnt = 0;
      for (let t = 0; t < 140 && cnt < 6; t++) {
        const a = rand() * Math.PI * 2, r = 13 + rand() * 15;
        const x = p.mx + Math.cos(a) * r, z = p.mz + Math.sin(a) * r;
        if (!nav.isWalkable(x, z, 0)) continue;
        if (this.people.some(o => Math.hypot(o.x - x, o.z - z) < 2.2)) continue;
        addPerson({ x, z, yaw: Math.atan2(p.mx - x, p.mz - z), mode: 'stand', fixedStand: true, faceX: p.mx, faceZ: p.mz, timer: rand() * 12 });
        cnt++;
      }
    }

    // 3) A few visitors inside each museum browsing exhibits
    for (const it of interiors) {
      for (let k = 0; k < 5; k++) {
        const lx = (k % 2 ? 1 : -1) * (3.8 + rand() * 4.0), lz = -5.5 + rand() * 11;
        const [x, z] = it.localToWorld(lx, lz);
        const [tx, tz] = it.localToWorld(k % 2 ? 10 : -10, lz);
        addPerson({ x, z, yaw: Math.atan2(tx - x, tz - z), mode: 'stand', fixedStand: true, faceX: tx, faceZ: tz, timer: rand() * 10 });
      }
    }

    for (const m of Object.values(this.inst)) {
      m.count = this.people.length;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    // Kick off initial destinations staggered
    for (const p of this.people) if (p.mode === 'wander') this._pathQueue.push(p);
  }

  _pickGoal(p) {
    const pool = this.destPool;
    if (!pool.length) return;
    for (let attempt = 0; attempt < 4; attempt++) {
      const g = pool[Math.floor(Math.random() * pool.length)];
      if (p.goalPoi && g.id === p.goalPoi.id) continue;
      const d = Math.hypot(g.x - p.x, g.z - p.z);
      if (d < 28 || d > 1400) continue;
      p.goalPoi = g;
      return;
    }
  }

  _requestPath(p) {
    this._pickGoal(p);
    if (!p.goalPoi) { p.mode = 'stand'; p.timer = 6; return; }
    let tx = p.goalPoi.x, tz = p.goalPoi.z;
    // Visitors heading to our indoor museums walk straight in through the front door
    const room = this.interiors.find(r => r.id === (p.goalPoi && p.goalPoi.id));
    if (room) {
      const [ix, iz] = room.localToWorld((Math.random() - 0.5) * 9, -4 + Math.random() * 9);
      tx = ix; tz = iz;
    }
    const path = this.nav.findPath(p.x, p.z, tx, tz, 18000);
    if (path && path.length) {
      p.path = path; p.wpIdx = 0; p.pathFails = 0; p.mode = 'walk';
    } else {
      p.pathFails++;
      // Fallback: stroll toward a nearby visible point so nobody ever gets stuck in one spot
      for (let k = 0; k < 8; k++) {
        const a = Math.random() * Math.PI * 2, r = 14 + Math.random() * 30;
        const nx = p.x + Math.cos(a) * r, nz = p.z + Math.sin(a) * r;
        if (this.nav.isWalkable(nx, nz, 0) && this.nav.hasLineOfSight(p.x, p.z, nx, nz)) {
          p.path = [[nx, nz]]; p.wpIdx = 0; p.mode = 'walk';
          return;
        }
      }
      p.goalPoi = null;
      p.mode = 'stand'; p.timer = 4 + Math.random() * 5;
    }
  }

  _rebuildAvoidance() {
    const arr = this.people, n = arr.length;
    for (let i = 0; i < n; i++) { arr[i].avoidX = 0; arr[i].avoidZ = 0; arr[i].crowdSlow = 1; }
    // Borrowed from RVO/ORCA idea: reciprocal push-apart & slowing for people directly ahead
    for (let i = 0; i < n; i++) {
      const a = arr[i];
      for (let j = i + 1; j < n; j++) {
        const b = arr[j];
        const dx = b.x - a.x, dz = b.z - a.z;
        if (Math.abs(dx) > 2.6 || Math.abs(dz) > 2.6) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 > 6.76 || d2 < 0.0001) continue;
        const d = Math.sqrt(d2);
        const push = (2.6 - d) / 2.6 * 0.85;
        const ux = dx / d, uz = dz / d;
        a.avoidX -= ux * push; a.avoidZ -= uz * push;
        b.avoidX += ux * push; b.avoidZ += uz * push;
        if (d < 1.25) {
          const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
          if (ux * fx + uz * fz > 0.5) a.crowdSlow = Math.min(a.crowdSlow, 0.35);
          const fbx = Math.sin(b.yaw), fbz = Math.cos(b.yaw);
          if (-ux * fbx - uz * fbz > 0.5) b.crowdSlow = Math.min(b.crowdSlow, 0.35);
        }
      }
    }
  }

  update(dt, t) {
    dt = Math.min(dt, 0.08);
    this._avoidTimer -= dt;
    if (this._avoidTimer <= 0) { this._avoidTimer = 0.25; this._rebuildAvoidance(); }

    // Budgeted A* pathfinding: at most 2 new routes computed per frame to keep frame times smooth
    let budget = 2;
    // Initial wanderers needing a goal plus re-planners
    for (let i = 0; i < this.people.length && budget > 0; i++) {
      const p = this.people[i];
      if (p.mode === 'wander' && (!p.goalPoi || p.wantRepath)) {
        this._requestPath(p);
        p.wantRepath = false;
        budget--;
      }
    }

    const player = window.__chimelongApp ? window.__chimelongApp.player.position : null;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      let moveFactor = 0, photoArms = false;

      if (p.mode === 'walk') {
        let wp = p.path[p.wpIdx];
        while (wp && Math.hypot(wp[0] - p.x, wp[1] - p.z) < 2.1) {
          p.wpIdx++;
          wp = p.path[p.wpIdx];
        }
        if (!wp) {
          // Reached destination -> browse/observe for a while
          p.mode = p.goalPoi ? 'observe' : 'stand';
          p.timer = p.goalPoi ? 9 + Math.random() * 18 : 5 + Math.random() * 8;
          p.speedNow = 0;
          if (p.goalPoi) {
            p.faceX = p.goalPoi.mx !== undefined ? p.goalPoi.mx : p.goalPoi.x;
            p.faceZ = p.goalPoi.mz !== undefined ? p.goalPoi.mz : p.goalPoi.z;
          } else { p.faceX = p.x + Math.sin(p.yaw) * 10; p.faceZ = p.z + Math.cos(p.yaw) * 10; }
        } else {
          let dx = wp[0] - p.x, dz = wp[1] - p.z;
          const len = Math.hypot(dx, dz) || 1;
          dx /= len; dz /= len;
          let vx = dx + p.avoidX * 0.9, vz = dz + p.avoidZ * 0.9;
          // Polite avoidance of the human player
          if (player) {
            const pdx = p.x - player.x, pdz = p.z - player.z, pd = Math.hypot(pdx, pdz);
            if (pd < 2.2 && pd > 0.05) { vx += (pdx / pd) * (2.2 - pd) * 0.9; vz += (pdz / pd) * (2.2 - pd) * 0.9; }
          }
          const vl = Math.hypot(vx, vz) || 1;
          vx /= vl; vz /= vl;
          const wantYaw = Math.atan2(vx, vz);
          let dy = wantYaw - p.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          const turn = Math.max(-3.6 * dt, Math.min(3.6 * dt, dy));
          p.yaw += turn;
          const spd = p.baseSpeed * p.crowdSlow * Math.max(0.25, 1 - Math.abs(dy) * 0.6);
          p.speedNow += (spd - p.speedNow) * Math.min(1, dt * 6);
          const step = p.speedNow * dt;
          const nx = p.x + vx * step, nz = p.z + vz * step;
          if (this.nav.isWalkable(nx, nz, 0)) {
            p.x = nx; p.z = nz; moveFactor = Math.min(1, p.speedNow / 1.1);
          } else {
            // Strafe probe along obstacle boundary, then re-route if stuck
            const tx1 = p.x + dz * step, tz1 = p.z - dx * step;
            const tx2 = p.x - dz * step, tz2 = p.z + dx * step;
            if (this.nav.isWalkable(tx1, tz1, 0)) { p.x = tx1; p.z = tz1; moveFactor = 0.5; }
            else if (this.nav.isWalkable(tx2, tz2, 0)) { p.x = tx2; p.z = tz2; moveFactor = 0.5; }
            else { p.stuckTime = (p.stuckTime || 0) + dt; if (p.stuckTime > 1.2) { p.stuckTime = 0; p.wantRepath = true; p.mode = 'wander'; } }
          }
          p.walkPhase += dt * (4.2 + p.speedNow * 2.1);
        }
      } else {
        p.speedNow *= 0.85;
        p.timer -= dt;
        if (p.faceX !== undefined) {
          const wy = Math.atan2(p.faceX - p.x, p.faceZ - p.z) + Math.sin(t * 0.5 + p.phase) * 0.22;
          let dy = wy - p.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          p.yaw += dy * Math.min(1, dt * 2.5);
        }
        // Photo taking gesture cycle for onlookers & arrived visitors
        const cyc = (t + p.phase * 3.1) % 15;
        if (cyc < 3.2) { photoArms = true; p.faceX = p.faceX; }
        if (p.timer <= 0) {
          if (p.fixedStand) { p.timer = 12 + Math.random() * 12; }
          else { p.mode = 'wander'; p.goalPoi = null; p.wantRepath = true; }
        }
      }

      this._writeMatrices(i, p, t, moveFactor, photoArms);
    }

    for (const m of Object.values(this.inst)) m.instanceMatrix.needsUpdate = true;
  }

  _writeMatrices(i, p, t, moveFactor, photoArms) {
    const legAmp = 0.5 * moveFactor;
    const legSwing = Math.sin(p.walkPhase) * legAmp;
    const bob = Math.abs(Math.cos(p.walkPhase)) * 0.038 * moveFactor + Math.sin(t * 1.6 + p.phase) * 0.006;
    const sway = Math.sin(p.walkPhase) * 0.032 * moveFactor;

    this.rigRoot.position.set(p.x, bob, p.z);
    this.rigRoot.rotation.set(0, p.yaw, sway * 0.5);
    this.rigRoot.scale.setScalar(p.scale);

    this.rigTorso.rotation.set(0.04 * moveFactor, 0, sway);
    this.rigHead.rotation.set(photoArms ? 0.08 : Math.sin(t * 0.9 + p.phase) * 0.05, photoArms ? 0 : Math.sin(t * 0.6 + p.phase) * 0.14, 0);
    this.rigLegL.rotation.set(legSwing, 0, 0);
    this.rigLegR.rotation.set(-legSwing, 0, 0);
    if (photoArms) {
      this.rigArmL.rotation.set(-1.32 + Math.sin(t * 2 + p.phase) * 0.03, 0, 0.22);
      this.rigArmR.rotation.set(-1.32 + Math.sin(t * 2 + p.phase) * 0.03, 0, -0.22);
    } else {
      this.rigArmL.rotation.set(-legSwing * 0.72, 0, 0.09);
      this.rigArmR.rotation.set(legSwing * 0.72, 0, -0.09);
    }
    this.rigBag.scale.setScalar(p.hasBag ? 1 : 0.0001);
    this.rigRoot.updateMatrixWorld(true);

    this.inst.torso.setMatrixAt(i, this.rigTorso.matrixWorld);
    this.inst.bag.setMatrixAt(i, this.rigBag.matrixWorld);
    this.inst.armL.setMatrixAt(i, this.rigArmL.matrixWorld);
    this.inst.armR.setMatrixAt(i, this.rigArmR.matrixWorld);
    this.inst.head.setMatrixAt(i, this.rigHead.matrixWorld);
    this.inst.legL.setMatrixAt(i, this.rigLegL.matrixWorld);
    this.inst.legR.setMatrixAt(i, this.rigLegR.matrixWorld);
  }
}
