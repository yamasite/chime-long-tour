import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Sampled track with arc-length parameterization & rotation-minimizing (parallel transport) frames
class TrackFrames {
  constructor(points, closed = true) {
    this.closed = closed;
    this.pts = points;
    const n = points.length;
    // tangents
    this.tans = [];
    for (let i = 0; i < n; i++) {
      const pPrev = closed ? points[(i - 1 + n) % n] : points[Math.max(0, i - 1)];
      const pNext = closed ? points[(i + 1) % n] : points[Math.min(n - 1, i + 1)];
      this.tans.push(new THREE.Vector3().subVectors(pNext, pPrev).normalize());
    }
    // initial up perpendicular to tangent
    const t0 = this.tans[0];
    let up0 = new THREE.Vector3(0, 1, 0);
    if (Math.abs(up0.dot(t0)) > 0.92) up0 = new THREE.Vector3(1, 0, 0);
    up0.addScaledVector(t0, -up0.dot(t0)).normalize();
    this.ups = [up0];
    for (let i = 1; i < n; i++) {
      const t = this.tans[i];
      const u = this.ups[i - 1].clone();
      u.addScaledVector(t, -u.dot(t)).normalize();
      this.ups.push(u);
    }
    if (closed) {
      // closure correction: transport last up to first tangent
      const tF = this.tans[0];
      const uEnd = this.ups[n - 1].clone();
      uEnd.addScaledVector(tF, -uEnd.dot(tF)).normalize();
      const cross = new THREE.Vector3().crossVectors(uEnd, this.ups[0]);
      const sinA = cross.dot(tF);
      const cosA = Math.max(-1, Math.min(1, uEnd.dot(this.ups[0])));
      const angleErr = Math.atan2(sinA, cosA); // rotation from uEnd to ups[0]
      // Distribute -angleErr? Apply rotation that makes uEnd match ups[0]: angle = angleErr around tF applied gradually from 0..n-1
      const corrected = [];
      const q = new THREE.Quaternion();
      for (let i = 0; i < n; i++) {
        const frac = i / n;
        q.setFromAxisAngle(this.tans[i], angleErr * frac);
        corrected.push(this.ups[i].clone().applyQuaternion(q).normalize());
      }
      this.ups = corrected;
    }
    this.rights = this.ups.map((u, i) => new THREE.Vector3().crossVectors(u, this.tans[i]).normalize());

    // arc length table
    this.cum = [0];
    for (let i = 1; i < (closed ? n + 1 : n); i++) {
      const a = points[i % n], b = points[i - 1];
      this.cum.push(this.cum[i - 1] + a.distanceTo(b));
    }
    this.length = this.cum[this.cum.length - 1];

    // Build uniform arc-length lookup table
    this.M = 2400;
    this.lutP = [];
    this.lutU = [];
    this.lutT = [];
    let seg = 0;
    for (let k = 0; k <= this.M; k++) {
      const targetS = (this.length * k) / this.M;
      while (seg < this.cum.length - 2 && this.cum[seg + 1] < targetS) seg++;
      const s0 = this.cum[seg], s1 = this.cum[seg + 1];
      const f = s1 > s0 ? Math.min(1, Math.max(0, (targetS - s0) / (s1 - s0))) : 0;
      const i0 = seg % n, i1 = (seg + 1) % n;
      const p = new THREE.Vector3().lerpVectors(points[i0], points[i1], f);
      const u = new THREE.Vector3().lerpVectors(this.ups[i0], this.ups[i1], f).normalize();
      const t = new THREE.Vector3().lerpVectors(this.tans[i0], this.tans[i1], f).normalize();
      this.lutP.push(p); this.lutU.push(u); this.lutT.push(t);
    }
  }

  sample(u, outPos, outUp, outTan) {
    u = ((u % 1) + 1) % 1;
    const fIdx = u * this.M;
    const i0 = Math.floor(fIdx) % this.M;
    const i1 = (i0 + 1) % this.M;
    const f = fIdx - Math.floor(fIdx);
    outPos.lerpVectors(this.lutP[i0], this.lutP[i1], f);
    outUp.lerpVectors(this.lutU[i0], this.lutU[i1], f).normalize();
    outTan.lerpVectors(this.lutT[i0], this.lutT[i1], f).normalize();
  }
}

// Parametric curve builder utilities (2D local coords x,z + height y)
function linePts(a, b, step = 1.0) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  const n = Math.max(2, Math.ceil(len / step));
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    out.push(new THREE.Vector3(a[0] + dx * t, a[1] + dy * t, a[2] + dz * t));
  }
  return out;
}

function bezierPts(p0, p1, p2, p3, step = 1.0) {
  // approximate arc steps count
  const approx = Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]) * 1.35;
  const n = Math.max(8, Math.ceil(approx / step));
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const mt = 1 - t;
    const x = mt * mt * mt * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t * t * t * p3[0];
    const y = mt * mt * mt * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t * t * t * p3[1];
    const z = mt * mt * mt * p0[2] + 3 * mt * mt * t * p1[2] + 3 * mt * t * t * p2[2] + t * t * t * p3[2];
    out.push(new THREE.Vector3(x, y, z));
  }
  return out;
}

function arcPts(cx, cz, radius, a0, a1, y, step = 1.0) {
  const arcL = Math.abs(a1 - a0) * radius;
  const n = Math.max(8, Math.ceil(arcL / step));
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (a1 - a0) * (i / n);
    out.push(new THREE.Vector3(cx + Math.cos(a) * radius, y, cz + Math.sin(a) * radius));
  }
  return out;
}

// Vertical loop in plane along direction (dirX, dirZ), center bottom at (cx, yBase, cz), radius R
function verticalLoopPts(cx, yBase, cz, dirX, dirZ, R, step = 0.9) {
  const len = 2 * Math.PI * R;
  const n = Math.ceil(len / step);
  const out = [];
  const perpX = -dirZ, perpZ = dirX;
  for (let i = 0; i < n; i++) {
    const th = (2 * Math.PI * i) / n;
    // moves forward along +dir through bottom
    const along = R * Math.sin(th) * 1.0;
    const y = yBase + R - R * Math.cos(th);
    // slight teardrop taper (widen bottom, narrower top)
    const teardrop = along * (1.0 - 0.28 * Math.sin(th * 0.5) ** 2);
    out.push(new THREE.Vector3(cx + dirX * teardrop + perpX * 0, y, cz + dirZ * teardrop));
  }
  return out;
}

// Helix corkscrew along axis dir from start point (sx, sy, sz) length L radius R
function corkscrewPts(sx, sy, sz, dirX, dirZ, L, R, step = 0.9) {
  const approx = Math.hypot(L, 2 * Math.PI * R);
  const n = Math.max(24, Math.ceil(approx / step));
  const out = [];
  const perpX = -dirZ, perpZ = dirX;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const a = u * Math.PI * 2; // full 360 roll
    const along = u * L;
    // at u=0 offset z local 0 -> point = axis + (0, yOffset, r*sin(a))
    const yOff = -R + R * Math.cos(a); // starts at 0 above axis? Let's make start match entry y: y = sy + R*(1 - cos(a)) - R? Simpler:
    // Use y = sy - R*Math.sin(a) and zLocal = R*(Math.cos(a)-1) so at a=0 pos=(along, sy, 0)!
    const y = sy - R * Math.sin(a);
    const lat = R * (Math.cos(a) - 1) * 0.0 + R * Math.sin(a); // lateral wave
    const x = sx + dirX * along + perpX * (R * (1 - Math.cos(a)) * 0.85);
    const z = sz + dirZ * along + perpZ * (R * (1 - Math.cos(a)) * 0.85);
    out.push(new THREE.Vector3(x, sy - R * Math.sin(a) * 0.9, z));
  }
  return out;
}

function joinSegs(segs) {
  const out = [];
  for (const s of segs) {
    for (const p of s) {
      if (out.length) {
        const last = out[out.length - 1];
        if (last.distanceTo(p) < 0.35) continue;
      }
      out.push(p);
    }
  }
  return out;
}

export class CoasterBuilder {
  constructor(scene, modelLib) {
    this.scene = scene;
    this.modelLib = modelLib;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.trains = [];
    this.curvesByPoiId = {};
    this._lastCurve = null;
  }

  buildAll(pois, mapData) {
    for (const p of pois) {
      const t = p.model && p.model.type;
      if (!t) continue;
      if (t === 'rocket_coaster') { this._buildRocket(p); this.curvesByPoiId[p.id] = this._lastCurve; }
      else if (t === 'circus_coaster') { this._buildCircusCoaster(p); this.curvesByPoiId[p.id] = this._lastCurve; }
      else if (t === 'launch_coaster') { this._buildLaunchCoaster(p); this.curvesByPoiId[p.id] = this._lastCurve; }
      else if (t === 'family_coaster') { this._buildFamilyCoaster(p); this.curvesByPoiId[p.id] = this._lastCurve; }
      else if (t === 'log_flume') this._buildLogFlume(p);
      else if (t === 'vertical_coaster_wip') this._buildVerticalWIP(p);
      else if (t === 'water_coaster') this._buildWaterCoaster(p);
    }
  }

  _worldPoints(localPts, mx, mz, yaw) {
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    return localPts.map(p => new THREE.Vector3(mx + p.x * cosY + p.z * sinY, p.y, mz - p.x * sinY + p.z * cosY));
  }

  _createTrackMesh(points, closed, opts) {
    const curve = new TrackFrames(points, closed);
    const g = new THREE.Group();

    // Rails: offset curves -> TubeGeometry
    const nSamples = Math.min(420, Math.max(180, Math.round(curve.length / 2.2)));
    const leftPts = [], rightPts = [], spinePts = [];
    for (let i = 0; i <= nSamples; i++) {
      const u = i / nSamples;
      const p = curve.lutP[Math.round(u * curve.M) % curve.M];
      const up = curve.lutU[Math.round(u * curve.M) % curve.M];
      const tan = curve.lutT[Math.round(u * curve.M) % curve.M];
      const right = new THREE.Vector3().crossVectors(up, tan).normalize();
      leftPts.push(p.clone().addScaledVector(right, -0.78));
      rightPts.push(p.clone().addScaledVector(right, 0.78));
      spinePts.push(p.clone().addScaledVector(up, -0.62));
    }
    const makeTube = (ptsArr, radius, colorOrRainbow, rough = 0.35, metal = 0.45, radialSegs = 7) => {
      const closedArr = closed ? ptsArr.slice(0, -1) : ptsArr;
      const c3 = new THREE.CatmullRomCurve3(closedArr, closed);
      const tube = new THREE.TubeGeometry(c3, nSamples, radius, Math.min(radialSegs, 6), closed);
      if (colorOrRainbow === 'rainbow') {
        const uvAttr = tube.attributes.uv;
        const cols = new Float32Array(uvAttr.count * 3);
        const col = new THREE.Color();
        for (let i = 0; i < uvAttr.count; i++) {
          const u = uvAttr.getX(i);
          col.setHSL((u * 2.2) % 1, 1.0, 0.47);
          cols[i * 3] = col.r; cols[i * 3 + 1] = col.g; cols[i * 3 + 2] = col.b;
        }
        tube.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        return new THREE.Mesh(tube, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.35 }));
      }
      return new THREE.Mesh(tube, new THREE.MeshStandardMaterial({ color: colorOrRainbow, roughness: rough, metalness: metal }));
    };

    g.add(makeTube(leftPts, opts.railRadius || 0.30, opts.rainbow ? 'rainbow' : (opts.railColor || 0xe11d48)));
    g.add(makeTube(rightPts, opts.railRadius || 0.31, opts.rainbow ? 'rainbow' : (opts.railColor || 0xe11d48)));
    if (opts.spine !== false) {
      g.add(makeTube(spinePts, 0.58, opts.spineColor || 0x1e3a8a, 0.42, 0.4, 4));
    }

    // Cross ties (instanced boxes oriented by frame)
    const tieCount = Math.floor(curve.length / 1.6);
    const tieGeo = new THREE.BoxGeometry(1.85, 0.13, 0.26);
    const tieMat = new THREE.MeshStandardMaterial({ color: opts.tieColor || 0xd1d5db, roughness: 0.6, metalness: 0.3 });
    const ties = new THREE.InstancedMesh(tieGeo, tieMat, tieCount);
    const dummy = new THREE.Object3D();
    const m4 = new THREE.Matrix4();
    const right = new THREE.Vector3();
    const p = new THREE.Vector3(), up = new THREE.Vector3(), tan = new THREE.Vector3();
    for (let i = 0; i < tieCount; i++) {
      curve.sample(i / tieCount, p, up, tan);
      right.crossVectors(up, tan).normalize();
      m4.makeBasis(right, up, tan);
      m4.setPosition(p.x - up.x * 0.12, p.y - up.y * 0.12, p.z - up.z * 0.12);
      ties.setMatrixAt(i, m4);
    }
    g.add(ties);

    // Support columns (merged cylinders for 1 draw call) + footings
    const colGeos = [];
    const supportStep = opts.supportStep || 11;
    const nSup = Math.floor(curve.length / supportStep);
    const upVec = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < nSup; i++) {
      curve.sample(i / nSup, p, up, tan);
      // skip supports where ground already close or inside loop clearance (keep general)
      if (p.y < 3.2) continue;
      const h = p.y - 0.7;
      if (h < 2.5) continue;
      const cg = new THREE.CylinderGeometry(0.3, 0.42, h, 6);
      cg.translate(p.x, h / 2, p.z);
      colGeos.push(cg);
      const foot = new THREE.BoxGeometry(2.0, 0.5, 2.0);
      foot.translate(p.x, 0.25, p.z);
      colGeos.push(foot);
    }
    if (colGeos.length) {
      // ensure consistent attributes (cylinders & boxes both indexed with position/normal/uv)
      const merged = mergeGeometries(colGeos, false);
      const supMesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ color: opts.supportColor || 0x2563eb, roughness: 0.55, metalness: 0.3 }));
      supMesh.castShadow = true;
      supMesh.receiveShadow = true;
      g.add(supMesh);
    }

    this.group.add(g);
    this._lastCurve = curve;
    return curve;
  }

  _spawnTrain(curve, carCount, spacing, modelName, colorTint, baseSpeed, phase = 0) {
    const cars = [];
    for (let i = 0; i < carCount; i++) {
      const inst = this.modelLib.instantiate(modelName) || new THREE.Mesh(new THREE.BoxGeometry(2, 1.4, 3), new THREE.MeshStandardMaterial({ color: 0xe11d48 }));
      inst.scale.setScalar(1.15);
      if (colorTint) {
        // Tint dominant body color lightly by setting userData? Keep original vibrant models except optional
      }
      this.group.add(inst);
      cars.push(inst);
    }
    this.trains.push({ curve, cars, speed: baseSpeed, spacing, offset: phase, kind: modelName === 'flume_boat' ? 'flume' : 'coaster', s: phase * curve.length });
  }

  _buildRocket(p) {
    // 火箭过山车: 垂直跌落 + 竖直回环 + 高速回旋麻花 (footprint ~130m)
    const cx = p.mx, cz = p.mz;
    const segs = [];
    // station near (0, 1.5, 35) heading -Z
    segs.push(linePts([0, 1.5, 45], [0, 1.5, 10]));
    // booster straight accel to (0,2,-10)
    segs.push(linePts([0, 1.5, 10], [0, 3.0, -12]));
    // climb up to 42m dive edge then vertical drop
    segs.push(bezierPts([0, 3.0, -12], [0, 42, -22], [0, 43, -38], [0, 2.4, -44], 0.9));
    // bottom run to vertical loop entry
    segs.push(linePts([0, 2.4, -44], [0, 2.4, -68]));
    // vertical loop radius 14.5 at (0, yBase=2.4, z=-82) heading -Z
    segs.push(verticalLoopPts(0, 2.4, -82, 0, -1, 14.5, 0.85));
    // exit heading -Z around z=-82, curve left turn heading -X
    segs.push(bezierPts([0, 2.4, -82], [0, 2.4, -112], [-22, 5, -118], [-34, 6, -92], 0.9));
    segs.push(bezierPts([-34, 6, -92], [-42, 8, -68], [-44, 8, -40], [-32, 8, -22], 0.9));
    // Airtime hill up to y=22 then corkscrew along -Z? Continue heading toward station: turn back toward +X/+Z
    segs.push(bezierPts([-32, 8, -22], [-20, 26, -4], [8, 28, 6], [22, 8, 20], 0.9));
    segs.push(bezierPts([22, 8, 20], [30, 4, 34], [16, 1.6, 46], [0, 1.5, 45], 0.9));
    const local = joinSegs(segs);
    // close loop explicitly by ensuring last -> first short link
    const yaw = -0.25;
    const world = this._worldPoints(local, cx, cz, yaw);
    const curve = this._createTrackMesh(world, true, {
      railColor: 0xe3262e, spineColor: 0x1d4ed8, supportColor: 0x1d4ed8, tieColor: 0xf8fafc, supportStep: 13
    });
    this._buildStationDecor(world, p, 0xdc2626, '火箭过山车');
    this._spawnTrain(curve, 4, 3.7, 'coaster_car', null, 21, 0.05);
    this._spawnTrain(curve, 4, 3.7, 'coaster_car', null, 21, 0.58);
  }

  _buildCircusCoaster(p) {
    // 马戏过山车: 彩虹轨道 + 高坡俯冲 + 回环 + 螺旋翻滚
    const cx = p.mx, cz = p.mz;
    const segs = [];
    // start station at (0, 2, 40) heading -Z, lift hill climbs to y=40 at z=-10
    segs.push(linePts([0, 2.0, 48], [0, 2.0, 24]));
    segs.push(bezierPts([0, 2.0, 24], [0, 6, 10], [0, 38, -2], [0, 40, -14], 0.9));
    // steep drop to ground
    segs.push(bezierPts([0, 40, -14], [0, 40, -28], [0, 3, -34], [0, 2.6, -50], 0.9));
    // rainbow vertical loop at (0, 2.6, -64)
    segs.push(linePts([0, 2.6, -50], [0, 2.6, -58]));
    segs.push(verticalLoopPts(0, 2.6, -70, 0, -1, 13.5, 0.85));
    // turn out west & climb airtime hill
    segs.push(bezierPts([0, 2.6, -70], [0, 3, -98], [-28, 4, -104], [-42, 10, -80], 0.9));
    segs.push(bezierPts([-42, 10, -80], [-50, 20, -56], [-46, 22, -28], [-34, 8, -10], 0.9));
    // barrel roll / corkscrew back toward station on +X/+Z
    segs.push(corkscrewPts(-34, 9, -10, 0.78, 0.62, 42, 5.8, 0.9));
    // curve home to (0,2,48)
    const endPrev = segs[segs.length - 1][segs[segs.length - 1].length - 1];
    segs.push(bezierPts([endPrev.x, endPrev.y, endPrev.z], [endPrev.x + 12, 4, endPrev.z + 26], [12, 2.2, 62], [0, 2.0, 48], 0.9));
    const local = joinSegs(segs);
    const world = this._worldPoints(local, cx, cz, 0.85);
    const curve = this._createTrackMesh(world, true, {
      rainbow: true, spineColor: 0xffffff, supportColor: 0xbe123c, tieColor: 0xffffff, supportStep: 12
    });
    this._buildStationDecor(world, p, 0xe11d48, '马戏过山车');
    this._spawnTrain(curve, 5, 3.7, 'coaster_car', null, 19.5, 0.12);
  }

  _buildLaunchCoaster(p) {
    // 弹射过山车: 强加速直线 + 高顶帽(Top Hat)垂直上下 + 外倾弯道 (footprint ~110x85)
    const cx = p.mx, cz = p.mz;
    const segs = [];
    // launch straight along +X from (-42,2,18) to (18,2,18)
    segs.push(linePts([-45, 2.0, 22], [8, 2.0, 22], 0.8));
    // top hat tall arch peaking y=42 around x=22 then vertical-ish descent heading +Z
    segs.push(bezierPts([8, 2.0, 22], [32, 2.0, 22], [22, 42, 16], [24, 41, -2], 0.8));
    segs.push(bezierPts([24, 41, -2], [25, 40, -18], [38, 4, -18], [34, 2.5, -34], 0.9));
    // high-speed banked oval return
    segs.push(bezierPts([34, 2.5, -34], [28, 4, -52], [-18, 8, -56], [-34, 14, -34], 0.9));
    segs.push(bezierPts([-34, 14, -34], [-52, 18, -10], [-52, 4, 26], [-45, 2.0, 22], 0.9));
    const local = joinSegs(segs);
    const world = this._worldPoints(local, cx, cz, 2.5);
    const curve = this._createTrackMesh(world, true, {
      railColor: 0xf59e0b, spineColor: 0x334155, supportColor: 0x94a3b8, tieColor: 0x1e293b, supportStep: 11
    });
    const tr = { curve, cars: [], speed: 24, spacing: 3.7, offset: 0, kind: 'launch', s: 0 };
    for (let i = 0; i < 4; i++) {
      const inst = this.modelLib.instantiate('coaster_car');
      if (inst) { inst.scale.setScalar(1.15); this.group.add(inst); tr.cars.push(inst); }
    }
    this._buildStationDecor(world, p, 0xd97706, '弹射过山车');
    this.trains.push(tr);
  }

  _buildFamilyCoaster(p) {
    // 飞马家庭过山车: 温和绿野起伏轨道 (footprint ~85x60)
    const cx = p.mx, cz = p.mz;
    const segs = [];
    segs.push(linePts([-22, 1.5, 24], [10, 1.5, 24]));
    segs.push(bezierPts([10, 1.5, 24], [34, 3, 24], [38, 20, 6], [30, 21, -6], 1.0));
    segs.push(bezierPts([30, 21, -6], [22, 20, -20], [14, 4, -26], [-4, 6, -24], 1.0));
    segs.push(bezierPts([-4, 6, -24], [-26, 8, -22], [-38, 3, -4], [-34, 2.5, 12], 1.0));
    segs.push(bezierPts([-34, 2.5, 12], [-32, 2.0, 20], [-28, 1.5, 24], [-22, 1.5, 24], 1.0));
    const local = joinSegs(segs);
    const world = this._worldPoints(local, cx, cz, -0.4);
    const curve = this._createTrackMesh(world, true, {
      railColor: 0xf97316, spineColor: 0x16a34a, supportColor: 0x2f6f3e, tieColor: 0xfef3c7, supportStep: 12
    });
    this._buildStationDecor(world, p, 0x16a34a, '飞马家庭过山车');
    this._spawnTrain(curve, 3, 3.5, 'coaster_car', null, 11.5, 0.3);
  }

  _buildLogFlume(p) {
    // 超级激流: 高塔提升 + 陡降大水花池 (open-air flume channel instead of closed loop: loop track with boats circulating)
    const cx = p.mx, cz = p.mz;
    const segs = [];
    // station (0,1.5,28) -> climb tower to (0,26,2) -> steep plunge to pool (0,1.4,-18)
    segs.push(linePts([0, 1.6, 32], [0, 1.6, 18], 0.9));
    segs.push(bezierPts([0, 1.6, 18], [0, 2, 8], [0, 26, 10], [0, 26, -2], 0.9));
    segs.push(bezierPts([0, 26, -2], [0, 26, -12], [0, 2, -14], [0, 1.4, -28], 0.85));
    segs.push(linePts([0, 1.4, -28], [0, 1.4, -36], 0.9));
    // turnaround loop curving back to station
    segs.push(bezierPts([0, 1.4, -36], [0, 1.4, -50], [22, 1.6, -48], [26, 1.6, -28], 1.0));
    segs.push(bezierPts([26, 1.6, -28], [30, 1.6, -4], [24, 1.6, 26], [0, 1.6, 32], 1.0));
    const local = joinSegs(segs);
    const world = this._worldPoints(local, cx, cz, -0.55);
    // For water flume draw wide concrete trough & blue water bed using ribbon-like geometry from curve frames
    const curve = new TrackFrames(world, true);
    const troughGroup = this._buildWaterTrough(curve, 3.4);
    this.group.add(troughGroup);

    // Animated boats (4 boats spaced along loop)
    this._spawnTrain(curve, 4, 12, 'flume_boat', null, 13, 0.2);
    this.trains[this.trains.length - 1].kind = 'flume';
  }

  _buildWaterTrough(curve, width) {
    const g = new THREE.Group();
    const samples = 300;
    // Concrete outer bed slightly below water + water strip + side walls
    const geos = [];
    const buildStrip = (w, yOff, color, offsetX = 0) => {
      const verts = [], idx = [];
      const p = new THREE.Vector3(), up = new THREE.Vector3(), tan = new THREE.Vector3(), right = new THREE.Vector3();
      for (let i = 0; i <= samples; i++) {
        curve.sample(i / samples, p, up, tan);
        right.crossVectors(up, tan).normalize();
        const cx = p.x + right.x * offsetX, cy = p.y + yOff, cz = p.z + right.z * offsetX;
        verts.push(cx - right.x * w / 2, cy, cz - right.z * w / 2);
        verts.push(cx + right.x * w / 2, cy, cz + right.z * w / 2);
        if (i < samples) {
          const b = i * 2;
          idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      // flip normals if pointing down on flat parts? Compute double-sided material instead so always visible
      return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.35, side: THREE.DoubleSide }));
    };
    g.add(buildStrip(width + 0.7, -0.25, 0xe2e8f0));
    g.add(buildStrip(width, -0.08, 0x38bdf8));
    g.add(buildStrip(0.35, 0.35, 0xf59e0b, -width / 2 - 0.2));
    g.add(buildStrip(0.35, 0.35, 0xf59e0b, width / 2 + 0.2));

    // support columns under flume
    const cols = [];
    const nSup = Math.floor(curve.length / 14);
    for (let i = 0; i < nSup; i++) {
      const p = curve.lutP[Math.floor((i / nSup) * curve.M) % curve.M];
      if (p.y < 3) continue;
      const h = p.y - 0.6;
      const cg = new THREE.CylinderGeometry(0.4, 0.5, h, 8);
      cg.translate(p.x, h / 2, p.z);
      cols.push(cg);
    }
    if (cols.length) {
      g.add(new THREE.Mesh(mergeGeometries(cols, false), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 })));
    }
    // Splash pool basin at bottom point of track (lowest y near front)
    let lowP = curve.lutP[0];
    for (const pt of curve.lutP) if (pt.y < lowP.y) lowP = pt;
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 0.5, 32), new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, roughness: 0.12, clearcoat: 0.8 }));
    pool.position.set(lowP.x, 0.35, lowP.z);
    g.add(pool);
    return g;
  }

  _buildWaterCoaster(p) {
    // 磁力炮水上过山车: 440m长、21m高、6段磁流体爬升的缤纷水上滑管 (开放多峰蛇形，末端大水池)
    const cx = p.mx, cz = p.mz;
    const segs = [];
    // zigzag multi-hump line heading +Z / -Z
    segs.push(linePts([0, 2.0, 80], [0, 2.0, 64], 1.2));
    const zs = [64, 40, 16, -8, -32, -56, -80];
    for (let k = 0; k < zs.length - 1; k++) {
      const z0 = zs[k], z1 = zs[k + 1];
      const peakH = k % 2 === 0 ? 21 : 14;
      segs.push(bezierPts([0, 2.0, z0], [0, peakH * 1.5, z0 - 6], [0, peakH * 1.4, z1 + 8], [0, 2.0, z1], 1.1));
    }
    // return loop curve wide around x=+28 back to station
    segs.push(bezierPts([0, 2.0, -80], [0, 2.0, -102], [28, 2.0, -102], [28, 2.0, -78], 1.1));
    segs.push(linePts([28, 2.0, -78], [28, 2.0, 70], 1.3));
    segs.push(bezierPts([28, 2.0, 70], [28, 2.0, 92], [0, 2.0, 94], [0, 2.0, 80], 1.1));
    const local = joinSegs(segs);
    const world = this._worldPoints(local, cx, cz, 1.15);
    const curve = new TrackFrames(world, true);
    // Colorful enclosed/half-open tube track via TubeGeometry
    const pts = [];
    for (let i = 0; i <= 400; i++) {
      const p = curve.lutP[Math.floor((i / 400) * curve.M) % curve.M];
      pts.push(p.clone());
    }
    const c3 = new THREE.CatmullRomCurve3(pts, true);
    const tubeGeo = new THREE.TubeGeometry(c3, 520, 1.45, 10, true);
    const uvAttr = tubeGeo.attributes.uv;
    const cols = new Float32Array(uvAttr.count * 3);
    const col = new THREE.Color();
    const palette = [0xf43f5e, 0xf59e0b, 0x38bdf8, 0x10b981, 0xa855f7];
    for (let i = 0; i < uvAttr.count; i++) {
      const segIdx = Math.floor(uvAttr.getX(i) * 14) % palette.length;
      col.setHex(palette[segIdx]);
      cols[i * 3] = col.r; cols[i * 3 + 1] = col.g; cols[i * 3 + 2] = col.b;
    }
    tubeGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mesh = new THREE.Mesh(tubeGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }));
    mesh.castShadow = true;
    this.group.add(mesh);
    // support columns
    const colGeos = [];
    const nSup = Math.floor(curve.length / 16);
    for (let i = 0; i < nSup; i++) {
      const p = curve.lutP[Math.floor((i / nSup) * curve.M) % curve.M];
      if (p.y < 3.5) continue;
      const cg = new THREE.CylinderGeometry(0.35, 0.45, p.y, 8);
      cg.translate(p.x, p.y / 2 - 0.5, p.z);
      colGeos.push(cg);
    }
    if (colGeos.length) this.group.add(new THREE.Mesh(mergeGeometries(colGeos, false), new THREE.MeshStandardMaterial({ color: 0xe2e8f0 })));
    // pool at low point
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 0.4, 32), new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, roughness: 0.12 }));
    pool.position.set(world[0].x + 14, 0.25, world[0].z - 20);
    this.group.add(pool);
  }

  _buildVerticalWIP(p) {
    // 垂直过山车（升级改造中）: 保留经典60m垂直俯冲轨道轮廓，地面设围挡与塔吊，无运行列车
    const cx = p.mx, cz = p.mz;
    const segs = [];
    // Station low -> steep lift hill to 62m -> 87-degree vertical drop -> vertical loop -> hill back
    segs.push(linePts([0, 2.0, 55], [0, 2.0, 30]));
    segs.push(linePts([0, 2.0, 30], [0, 62, -18], 1.0));
    segs.push(bezierPts([0, 62, -18], [0, 63, -28], [0, 56, -31], [0, 2.0, -33], 0.8));
    segs.push(linePts([0, 2.0, -33], [0, 2.0, -52]));
    segs.push(verticalLoopPts(0, 2.0, -68, 0, -1, 16.5, 0.9));
    segs.push(bezierPts([0, 2.0, -68], [0, 2.0, -96], [-34, 3, -98], [-38, 4, -68], 1.1));
    segs.push(bezierPts([-38, 4, -68], [-42, 18, -30], [-26, 6, 42], [0, 2.0, 55], 1.1));
    const local = joinSegs(segs);
    const world = this._worldPoints(local, cx, cz, 0.35);
    this._createTrackMesh(world, true, {
      railColor: 0xeab308, spineColor: 0x475569, supportColor: 0x64748b, tieColor: 0x94a3b8, supportStep: 12
    });
    // Construction hoarding + crane from ModelLibrary
    this.modelLib.addConstructionHoarding(cx, cz, 62, '升级改造施工区域');
  }


  _mergeUntexturedMeshes(rootGroup) {
    const buckets = new Map();
    rootGroup.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();
    const meshes = [];
    rootGroup.traverse(o => { if (o.isMesh && !o.material.map) meshes.push(o); });
    for (const m of meshes) {
      if (!buckets.has('VC')) buckets.set('VC', []);
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      const rel = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
      g.applyMatrix4(rel);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      const c = m.material.color || new THREE.Color(0xffffff);
      const cnt = g.attributes.position.count;
      const cols = new Float32Array(cnt * 3);
      for (let i = 0; i < cnt; i++) { cols[i*3] = c.r; cols[i*3+1] = c.g; cols[i*3+2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      buckets.get('VC').push(g);
    }
    // Remove only untextured meshes from their old parents
    const toRemove = [];
    rootGroup.traverse(o => { if (o.isMesh && !o.material.map) toRemove.push(o); });
    for (const m of toRemove) if (m.parent) m.parent.remove(m);
    for (const geos of buckets.values()) {
      if (!geos.length) continue;
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 }));
      mesh.castShadow = true; mesh.receiveShadow = true;
      rootGroup.add(mesh);
    }
  }

  _makeSignBoardTexture(text, bgHex) {
    const c = document.createElement('canvas');
    c.width = 640; c.height = 160;
    const ctx = c.getContext('2d');
    const col = '#' + new THREE.Color(bgHex).getHexString();
    ctx.fillStyle = col; ctx.fillRect(0, 0, 640, 160);
    ctx.strokeStyle = '#fde047'; ctx.lineWidth = 10; ctx.strokeRect(8, 8, 624, 144);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 64px "PingFang SC", sans-serif';
    ctx.fillText(text, 320, 72);
    ctx.font = '700 26px "PingFang SC", sans-serif';
    ctx.fillStyle = '#fef08a';
    ctx.fillText('CHIMELONG PARADISE · 欢乐世界', 320, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _buildStationDecor(worldPts, poi, accentHex, label) {
    // Find low-altitude point on track closest to POI marker for station canopy placement
    let best = worldPts[0], bestScore = Infinity;
    for (const pt of worldPts) {
      if (pt.y > 6.5) continue;
      const d = Math.hypot(pt.x - poi.x, pt.z - poi.z) + Math.abs(pt.y - 2) * 4;
      if (d < bestScore) { bestScore = d; best = pt; }
    }
    const i = worldPts.indexOf(best);
    const next = worldPts[(i + 4) % worldPts.length];
    const prev = worldPts[(i - 4 + worldPts.length) % worldPts.length];
    const tx = next.x - prev.x, tz = next.z - prev.z;
    const yaw = Math.atan2(tx, tz);

    const st = new THREE.Group();
    st.position.set(best.x, 0, best.z);
    st.rotation.y = yaw;
    const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.5 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.35 });
    const plat = new THREE.Mesh(new THREE.BoxGeometry(7, 0.5, 26), new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.85 }));
    plat.position.set(0, 0.25, 0); plat.receiveShadow = true;
    st.add(plat);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.55, 27), accentMat);
    roof.position.set(0, 7.4, 0); roof.castShadow = true;
    st.add(roof);
    const roofTop = new THREE.Mesh(new THREE.ConeGeometry(7.8, 2.4, 4), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
    roofTop.rotation.y = Math.PI / 4; roofTop.scale.set(0.95, 1, 2.4);
    roofTop.position.set(0, 8.8, 0); roofTop.castShadow = true;
    st.add(roofTop);
    for (const sx of [-4.5, 4.5]) {
      for (const zz of [-12, -6, 0, 6, 12]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 7.4, 8), steelMat);
        col.position.set(sx, 3.7, zz);
        st.add(col);
      }
    }
    // Queue switchback railings along side of station
    const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.4, roughness: 0.4 });
    for (let lane = 0; lane < 4; lane++) {
      const lx = 7.2 + lane * 1.6;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 16), railMat);
      bar.position.set(lx, 1.0, 0);
      st.add(bar);
      for (let pz = -8; pz <= 8; pz += 4) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.0, 6), railMat);
        post.position.set(lx, 0.5, pz);
        st.add(post);
      }
    }
    this._mergeUntexturedMeshes(st);
    this.group.add(st);

    // Grand entrance arch sign facing POI marker (placed 16m toward spawn from station canopy)
    const dx = poi.x - best.x, dz = poi.z - best.z;
    const dl = Math.hypot(dx, dz) || 1;
    const ax = best.x + dx / dl * 16, az = best.z + dz / dl * 16;
    const arch = new THREE.Group();
    arch.position.set(ax, 0, az);
    arch.rotation.y = Math.atan2(poi.x - ax, poi.z - az);
    const colMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.5 });
    for (const sx of [-4.8, 4.8]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.6, 0.9), colMat);
      pillar.position.set(sx, 3.8, 0); pillar.castShadow = true;
      arch.add(pillar);
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.65, 14, 10), new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.3, roughness: 0.4 }));
      fin.position.set(sx, 7.9, 0);
      arch.add(fin);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.6, 1.1), new THREE.MeshStandardMaterial({ color: 0xfbbf24 }));
    beam.position.set(0, 7.3, 0);
    arch.add(beam);
    const boardTex = this._makeSignBoardTexture(label, accentHex);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), new THREE.MeshBasicMaterial({ map: boardTex, side: THREE.DoubleSide }));
    board.position.set(0, 5.85, 0.58);
    const boardBack = board.clone();
    boardBack.position.set(0, 5.85, -0.58);
    boardBack.rotation.y = Math.PI;
    arch.add(board, boardBack);
    this._mergeUntexturedMeshes(arch);
    this.group.add(arch);
  }

  update(dt) {
    const p = new THREE.Vector3(), up = new THREE.Vector3(), tan = new THREE.Vector3(), right = new THREE.Vector3();
    const m4 = new THREE.Matrix4();
    for (const tr of this.trains) {
      // coaster speed modulated by track height at head (faster low, slower high)
      tr.curve.sample(tr.s / tr.curve.length, p, up, tan);
      let v = tr.speed;
      if (tr.kind === 'launch') {
        // launch cycles: periodic burst acceleration
        const cyc = (tr.s % 140) / 140;
        v = cyc < 0.25 ? 38 : 20;
      } else if (tr.kind === 'coaster') {
        const hFrac = Math.min(1, Math.max(0, p.y / 45));
        v = tr.speed * (1.28 - hFrac * 0.75);
      } else {
        v = tr.speed * (p.y > 8 ? 0.7 : 1.15); // slow on flume climb, splash faster down
      }
      tr.s = (tr.s + v * dt) % tr.curve.length;
      for (let i = 0; i < tr.cars.length; i++) {
        const sDist = tr.s - i * tr.spacing;
        const u = (sDist / tr.curve.length % 1 + 1) % 1;
        tr.curve.sample(u, p, up, tan);
        right.crossVectors(up, tan).normalize();
        m4.makeBasis(right, up, tan);
        const car = tr.cars[i];
        // lift slightly above rail so wheels touch track
        car.position.set(p.x + up.x * 0.32, p.y + up.y * 0.32, p.z + up.z * 0.32);
        car.quaternion.setFromRotationMatrix(m4);
      }
    }
  }
}
