import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../utils.js';
const poisSafe = (p) => p || [];

export class Dynamics {
  constructor(scene, modelLib, nav, mapData, pois, poiMap) {
    this.scene = scene;
    this.modelLib = modelLib;
    this.nav = nav;
    this.mapData = mapData;
    this.pois = pois;
    this.poiMap = poiMap;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.trains = [];
    this.cableCars = [];
    this.swans = [];
    this.birds = [];
    this.boats = [];

    const o = mapData.origin;
    this.llToWorld = (lon, lat) => [(lon - o.lon) * o.mLon, (o.lat - lat) * o.mLat];

    this._buildSafariTrainLoop();
    this._buildCableCarSystem();
    this._populateAnimals();
    this._populateSwansAndBirdsAndBoats();
    this._populateVisitors();
    this._placeScenicBridges();
  }

  _placeStaticMerged(name, placements) {
    // placements: [{x, z, y?, scale?, yaw}] -> merged by material for minimal draw calls
    const byMat = new Map();
    for (const pl of placements) {
      const inst = this.modelLib.instantiate(name);
      if (!inst) continue;
      inst.position.set(pl.x, pl.y ?? 0, pl.z);
      inst.rotation.set(0, pl.yaw ?? 0, 0);
      inst.scale.setScalar(pl.scale ?? 1);
      inst.updateMatrixWorld(true);
      inst.traverse((child) => {
        if (!child.isMesh) return;
        let g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
        g.applyMatrix4(child.matrixWorld);
        // keep only position & normal (all materials solid color, no texture maps)
        for (const key of Object.keys(g.attributes)) {
          if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
        }
        if (!g.attributes.normal) g.computeVertexNormals();
        const key = child.material.uuid;
        if (!byMat.has(key)) byMat.set(key, { mat: child.material, geos: [] });
        byMat.get(key).geos.push(g);
      });
    }
    for (const { mat, geos } of byMat.values()) {
      try {
        const merged = mergeGeometries(geos, false);
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
      } catch (e) {
        console.warn('merge animal failed', e);
      }
    }
  }

  _buildSafariTrainLoop() {
    // Closed loop through northern safari (乘车游览区), passing near 小火车上车点 (23.009673, 113.309187) and avoiding 天鹅湖 (lon~113.3112)
    const llControl = [
      [113.3093, 23.0096],
      [113.3102, 23.0090],
      [113.3103, 23.0079],
      [113.3098, 23.0064],
      [113.3086, 23.0054],
      [113.3069, 23.0053],
      [113.3058, 23.0061],
      [113.3054, 23.0074],
      [113.3057, 23.0087],
      [113.3068, 23.0095],
      [113.3082, 23.0097]
    ];
    const pts = llControl.map(([lon, lat]) => {
      const [x, z] = this.llToWorld(lon, lat);
      return new THREE.Vector3(x, 0, z);
    });
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
    const length = curve.getLength();
    this.trainCurve = curve;

    // Build track rails & sleepers
    const nSamples = Math.ceil(length / 2);
    const railL = [], railR = [];
    for (let i = 0; i <= nSamples; i++) {
      const u = i / nSamples;
      const p = curve.getPointAt(u);
      const t = curve.getTangentAt(u);
      const rx = t.z, rz = -t.x; // perpendicular horizontal
      railL.push(new THREE.Vector3(p.x + rx * 0.72, 0.42, p.z + rz * 0.72));
      railR.push(new THREE.Vector3(p.x - rx * 0.72, 0.42, p.z - rz * 0.72));
    }
    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.6 });
    for (const rp of [railL.slice(0, -1), railR.slice(0, -1)]) {
      const c = new THREE.CatmullRomCurve3(rp, true);
      this.group.add(new THREE.Mesh(new THREE.TubeGeometry(c, nSamples, 0.07, 5, true), railMat));
    }
    // sleepers instanced
    const nSleep = Math.floor(length / 1.3);
    const sleepGeo = new THREE.BoxGeometry(2.0, 0.12, 0.22);
    const sleepMesh = new THREE.InstancedMesh(sleepGeo, new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.9 }), nSleep);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < nSleep; i++) {
      const u = i / nSleep;
      const p = curve.getPointAt(u), t = curve.getTangentAt(u);
      dummy.position.set(p.x, 0.24, p.z);
      dummy.rotation.set(0, Math.atan2(t.x, t.z), 0);
      dummy.updateMatrix();
      sleepMesh.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(sleepMesh);

    // Orient train station platform next to north control point so track runs along platform edge
    const stationPOI = this.poiMap.get('s_train_station');
    if (stationPOI) {
      // Find u on curve closest to POI model pos
      let bestU = 0, bestD = Infinity;
      for (let i = 0; i < 200; i++) {
        const u = i / 200;
        const p = curve.getPointAt(u);
        const d = Math.hypot(p.x - stationPOI.mx, p.z - stationPOI.mz);
        if (d < bestD) { bestD = d; bestU = u; }
      }
      const sp = curve.getPointAt(bestU), st = curve.getTangentAt(bestU);
      // Offset platform 4.5m to left/right of track so train runs beside platform
      const px = sp.x + st.z * 4.6, pz = sp.z - st.x * 4.6;
      const stInst = this.modelLib.placeInstance('train_station_safari', px, pz, { y: 0, parent: this.group });
      if (stInst) {
        // platform length axis is local X -> align local X with track tangent (tx, tz): rotation.y = atan2(-tz, tx)? local X rotated by yaw: (cos yaw, 0, -sin yaw)
        const yaw = Math.atan2(-st.z, st.x);
        stInst.rotation.y = yaw;
      }
    }

    // 2 trains: 1 loco + 4 carriages each
    const spacing = 6.4;
    for (let k = 0; k < 2; k++) {
      const units = [];
      for (let i = 0; i < 5; i++) {
        const name = i === 0 ? 'train_loco' : 'train_car';
        const inst = this.modelLib.instantiate(name);
        if (!inst) continue;
        inst.scale.setScalar(1.0);
        this.group.add(inst);
        units.push(inst);
      }
      this.trains.push({ curve, length, units, spacing, u: k * 0.5, speed: 5.6 });
    }
  }

  _buildCableCarSystem() {
    // 3 real OSM stations: 熊猫乐园站 -> 非洲草原站 -> 天鹅湖站 -> 环园回熊猫乐园站
    const stations = [
      { ll: [113.312968, 23.002905], poiId: 's_cable_loop', yawHint: 0 },
      { ll: [113.305844, 23.003394], poiId: 's_cable_savanna_st', yawHint: 0 },
      { ll: [113.308678, 23.010299], poiId: 's_cable_swan_st', yawHint: 0 }
    ];
    const stPts = stations.map(s => {
      const [x, z] = this.llToWorld(s.ll[0], s.ll[1]);
      return new THREE.Vector3(x, 29.5, z); // bullwheel height ~29.5m
    });

    // Control points per leg with pylons & mid-span cable sag
    const ctrl = [];
    const pylons = [];
    for (let leg = 0; leg < 3; leg++) {
      const a = stPts[leg], b = stPts[(leg + 1) % 3];
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      const spans = Math.max(2, Math.round(dist / 105));
      for (let s = 0; s < spans; s++) {
        const t0 = s / spans, t1 = (s + 1) / spans;
        const pA = new THREE.Vector3().lerpVectors(a, b, t0);
        const pB = new THREE.Vector3().lerpVectors(a, b, t1);
        if (s > 0) {
          // intermediate pylon support point at cable height 31.2 (pylon slightly higher)
          pA.y = 31.2;
          ctrl.push(pA.clone());
          pylons.push([pA.x, pA.z]);
        }
        // mid-span sag point (cable hangs lower between supports)
        const mid = new THREE.Vector3().lerpVectors(pA, pB, 0.5);
        mid.y = 27.2;
        ctrl.push(mid);
      }
      // station node itself at 29.5 (only push if not duplicate of previous start)
      ctrl.push(b.clone());
    }
    const curve = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal', 0.35);
    const length = curve.getLength();
    this.cableCurve = curve;

    // Cable tubes: 2 parallel strands slightly offset for double-cable look? Keep 1 main closed tube plus return loop cable offset 6m? Use 1 crisp loop tube (continuous circulation)
    const cableMesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 900, 0.075, 4, true),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.5 })
    );
    this.group.add(cableMesh);

    // Pylon towers from ground to cable height
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.5, metalness: 0.35 });
    for (const [x, z] of pylons) {
      // find cable height above this xy by sampling curve (approx 31)
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 31.5, 8), pylonMat);
      mast.position.set(x, 15.75, z); mast.castShadow = true;
      this.group.add(mast);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.5, 0.7), new THREE.MeshStandardMaterial({ color: 0xfacc15 }));
      arm.position.set(x, 31.4, z);
      // orient cross arm perpendicular to cable direction
      this.group.add(arm);
    }

    // Place the 3 station buildings (oriented along cable direction at station)
    stations.forEach((st, idx) => {
      const p = stPts[idx];
      const prev = stPts[(idx + 2) % 3], next = stPts[(idx + 1) % 3];
      const dx = next.x - prev.x, dz = next.z - prev.z;
      const yaw = Math.atan2(dx, dz);
      const inst = this.modelLib.placeInstance('cable_station', p.x, p.z, { yaw, parent: this.group });
      if (inst && st.poiId) {
        // Update POI marker anchor to match station entrance? Keep original OSM marker (close by).
      }
    });

    // Cabins: 30 cabins circulating on loop
    const count = 26;
    for (let i = 0; i < count; i++) {
      const inst = this.modelLib.instantiate('cable_car');
      if (!inst) continue;
      inst.scale.setScalar(1.05);
      this.group.add(inst);
      this.cableCars.push({ mesh: inst, u: i / count });
    }
  }



  _placeScenicBridges() {
    // Graceful wooden arch bridges placed across scenic lake narrows (visual landmarks beside walkways)
    const bridgeDefs = [
      // Near 天鹅湖 western shore (spanning across a bay)
      { x: -760, z: -355, yaw: 0.9, scale: 1.05 },
      // Near Birds Park boat lake / Swan lake edge
      { x: -4780, z: -3050, yaw: -0.4, scale: 1.0 }
    ];
    for (const b of bridgeDefs) {
      // Lift bridge ends to ground level (bridge ends at y~0.45 local -> place at y=-0.3 so deck approaches ground)
      const inst = this.modelLib.placeInstance('bridge_arch', b.x, b.z, { y: -0.35, yaw: b.yaw, scale: b.scale, parent: this.group });
    }
  }

  _populateVisitors() {
    const rng = mulberry32(20270206);
    const targets = poisSafe(this.pois).filter(p => ['gate', 'animal', 'ride', 'show'].includes(p.category));
    const spots = [];
    let tries = 0;
    while (spots.length < 52 && tries < 1200) {
      tries++;
      const p = targets[Math.floor(rng() * targets.length)];
      if (!p) continue;
      const a = rng() * Math.PI * 2;
      const r = 4 + rng() * 18;
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      if (!this.nav.isWalkable(x, z, 0)) continue;
      // keep clear of POI center markers slightly
      if (Math.hypot(x - p.x, z - p.z) < 3.2) continue;
      if (spots.some(s => Math.hypot(s.x - x, s.z - z) < 7)) continue;
      spots.push({ x, z, scale: 1.28 + rng() * 0.12, yaw: rng() * Math.PI * 2 });
    }
    this._placeStaticMerged('visitor_family', spots);
  }

  _populateAnimals() {
    const rng = mulberry32(8888);
    const randomSpot = (cx, cz, rMin, rMax, n, scaleRange = [0.9, 1.15], avoidWater = true) => {
      const out = [];
      let tries = 0;
      while (out.length < n && tries < n * 12) {
        tries++;
        const a = rng() * Math.PI * 2;
        const r = rMin + Math.sqrt(rng()) * (rMax - rMin);
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (avoidWater && !this.nav.isWalkable(x, z, 0)) continue;
        if (out.some(p => Math.hypot(p.x - x, p.z - z) < 3.5)) continue;
        out.push({ x, z, scale: scaleRange[0] + rng() * (scaleRange[1] - scaleRange[0]), yaw: rng() * Math.PI * 2 });
      }
      return out;
    };

    const pSafari = this.poiMap.get('s_train_station');
    const savX = pSafari ? pSafari.mx - 90 : -850, savZ = pSafari ? pSafari.mz + 90 : -120;
    this._placeStaticMerged('giraffe', randomSpot(savX - 40, savZ - 40, 20, 210, 20, [0.85, 1.15]));
    this._placeStaticMerged('zebra', randomSpot(savX + 20, savZ - 60, 25, 230, 26, [0.95, 1.15]));
    this._placeStaticMerged('antelope', randomSpot(savX, savZ, 30, 250, 34, [0.9, 1.2]));

    const pG = this.poiMap.get('s_giraffe');
    if (pG) this._placeStaticMerged('giraffe', randomSpot(pG.mx, pG.mz, 16, 38, 7, [0.85, 1.05]));

    const pE = this.poiMap.get('s_elephant');
    if (pE) this._placeStaticMerged('elephant', randomSpot(pE.mx, pE.mz, 12, 34, 6, [0.85, 1.1]));

    const pT = this.poiMap.get('s_tiger_hill');
    if (pT) {
      this._placeStaticMerged('tiger_white', randomSpot(pT.mx, pT.mz - 4, 8, 28, 4, [0.95, 1.15]));
      this._placeStaticMerged('tiger_orange', randomSpot(pT.mx, pT.mz - 4, 12, 32, 5, [0.95, 1.15]));
    }

    const pP = this.poiMap.get('s_panda_land');
    if (pP) {
      this._placeStaticMerged('panda', [
        { x: pP.mx - 6, z: pP.mz + 10, scale: 0.95, yaw: 0.4 },
        { x: pP.mx + 5, z: pP.mz + 12, scale: 0.9, yaw: -0.5 },
        { x: pP.mx - 11, z: pP.mz + 15, scale: 0.85, yaw: 1.2 },
        { x: pP.mx + 11, z: pP.mz + 7, scale: 1.0, yaw: -1.1 },
        ...randomSpot(pP.mx, pP.mz + 16, 8, 26, 4, [0.85, 1.05])
      ]);
    }

    const pK = this.poiMap.get('s_koala');
    if (pK) this._placeStaticMerged('koala', randomSpot(pK.mx, pK.mz, 14, 24, 4, [0.9, 1.1]));

    const pJ = this.poiMap.get('s_jurassic');
    if (pJ) {
      this._placeStaticMerged('dino_trex', [
        { x: pJ.mx - 14, z: pJ.mz + 8, scale: 1.05, yaw: 0.5 },
        { x: pJ.mx + 15, z: pJ.mz + 12, scale: 0.9, yaw: -0.7 },
        { x: pJ.mx - 22, z: pJ.mz - 10, scale: 1.1, yaw: 1.8 },
        { x: pJ.mx + 24, z: pJ.mz - 18, scale: 0.85, yaw: -1.9 }
      ]);
    }

    // Flamingo flocks (Safari south + Birds Park flamingo island)
    const pF = this.poiMap.get('s_flamingo');
    if (pF) this._placeStaticMerged('flamingo', randomSpot(pF.mx, pF.mz, 4, 30, 55, [0.85, 1.1], false));
    const bF = this.poiMap.get('b_flamingo_island');
    if (bF) this._placeStaticMerged('flamingo', randomSpot(bF.mx, bF.mz, 4, 32, 48, [0.85, 1.1], false));
  }

  _populateSwansAndBirdsAndBoats() {
    // Swans gliding on 天鹅湖 (center 113.311187, 23.00743) and 飞鸟天鹅湖
    const makeSwanSet = (cx, cz, radius, count) => {
      for (let i = 0; i < count; i++) {
        const name = i % 3 === 0 ? 'swan_black' : 'swan_white';
        const inst = this.modelLib.instantiate(name);
        if (!inst) continue;
        inst.scale.setScalar(1.05);
        this.group.add(inst);
        this.swans.push({ mesh: inst, cx, cz, r: radius * (0.35 + (i / count) * 0.6), phase: (i / count) * Math.PI * 2, speed: (0.05 + (i % 3) * 0.012) * (i % 2 ? 1 : -1), angleOff: i * 1.7 });
      }
    };
    const [swx, swz] = this.llToWorld(113.311187, 23.00743);
    makeSwanSet(swx, swz, 48, 18);
    const bSwan = this.poiMap.get('b_swan_lake');
    if (bSwan) makeSwanSet(bSwan.mx, bSwan.mz - 30, 35, 14);

    // Procedural flying bird flocks (鹈鹕飞翔 & 百鸟飞歌)
    const makeBird = (colorHex, scale = 1) => {
      const g = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.6 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), bodyMat);
      body.scale.set(0.6, 0.55, 1.6); // nose along +Z
      g.add(body);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.6, 5), new THREE.MeshStandardMaterial({ color: 0xf59e0b }));
      beak.rotation.x = Math.PI / 2; beak.position.z = 0.9;
      g.add(beak);
      const wingGeo = new THREE.BufferGeometry();
      // triangle wing extending +X
      wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 1.9, 0, -0.2, 0, 0, -0.45], 3));
      wingGeo.computeVertexNormals();
      const wingMat = new THREE.MeshStandardMaterial({ color: colorHex, side: THREE.DoubleSide, roughness: 0.7 });
      const wl = new THREE.Mesh(wingGeo, wingMat);
      const wr = new THREE.Mesh(wingGeo, wingMat);
      wr.scale.x = -1;
      g.add(wl, wr);
      g.scale.setScalar(scale);
      return { g, wl, wr };
    };

    const makeFlock = (cx, cz, count, radius, baseY, colorHex, scale, speed) => {
      for (let i = 0; i < count; i++) {
        const b = makeBird(colorHex, scale);
        this.group.add(b.g);
        this.birds.push({
          ...b, cx, cz, radius: radius * (0.85 + (i % 5) * 0.06),
          angle: (i / count) * Math.PI * 2 + (i % 3) * 0.08,
          height: baseY + (i % 6) * 1.6,
          speed: speed * (0.95 + (i % 3) * 0.03),
          phase: Math.random() * 10,
          rowOffset: (i % 4 - 1.5) * 3.2
        });
      }
    };

    const bFly = this.poiMap.get('b_flying_show');
    if (bFly) {
      makeFlock(bFly.mx, bFly.mz, 16, 58, 34, 0xffffff, 1.35, 0.22);
      makeFlock(bFly.mx + 40, bFly.mz - 30, 12, 72, 48, 0xff9eb5, 1.25, 0.19);
    }
    makeFlock(swx, swz, 15, 85, 32, 0xffffff, 1.45, 0.2); // 鹈鹕飞翔 over 天鹅湖
    makeFlock(swx + 20, swz + 40, 8, 65, 44, 0xfef3c7, 1.2, 0.17);

    // Tour boats on Birds Park boat lake and 天鹅湖
    const bBoat = this.poiMap.get('b_boat');
    const boatCenters = [];
    if (bBoat) boatCenters.push([bBoat.mx, bBoat.mz - 20, 38, 22]);
    boatCenters.push([swx, swz, 34, 18]);
    for (const [cx, cz, rx, rz] of boatCenters) {
      const boat = this.modelLib.instantiate('boat');
      if (!boat) continue;
      this.group.add(boat);
      this.boats.push({ mesh: boat, cx, cz, rx, rz, phase: Math.random() * 6, speed: 0.06 });
    }
  }

  update(dt, t, windStrength = 0.6) {
    // Safari trains
    const spacingFracUnit = 1; // computed below
    for (const tr of this.trains) {
      tr.u = (tr.u + (tr.speed * dt) / tr.length) % 1;
      const df = tr.spacing / tr.length;
      for (let i = 0; i < tr.units.length; i++) {
        let u = tr.u - i * df;
        u = ((u % 1) + 1) % 1;
        const uAhead = (u + 0.0025) % 1;
        const p = tr.curve.getPointAt(u);
        const pAhead = tr.curve.getPointAt(uAhead);
        tr.units[i].position.set(p.x, 0.38, p.z);
        tr.units[i].lookAt(pAhead.x, 0.38, pAhead.z);
      }
    }

    // Cable cars (grip at local y=4.42 * scale)
    for (let i = 0; i < this.cableCars.length; i++) {
      const cc = this.cableCars[i];
      cc.u = (cc.u + (3.6 * dt) / this.cableCurve.getLength()) % 1;
      const p = this.cableCurve.getPointAt(cc.u);
      const tan = this.cableCurve.getTangentAt(cc.u);
      cc.mesh.position.set(p.x, p.y - 4.42 * 1.05, p.z);
      cc.mesh.rotation.set(Math.sin(t * 1.3 + i) * 0.015 * windStrength, Math.atan2(tan.x, tan.z), Math.sin(t * 1.7 + i * 0.7) * 0.025 * windStrength, 'YXZ');
    }

    // Swans gliding
    const nowSec = performance.now() / 1000;
    for (const s of this.swans) {
      const a = s.angleOff + t * s.speed;
      const baseX = s.cx + Math.cos(a) * s.r;
      const baseZ = s.cz + Math.sin(a) * s.r;
      if (s._curX === undefined) { s._curX = baseX; s._curZ = baseZ; }
      let dx, dz;
      if (s.feedTarget && s.feedTarget.until > nowSec) {
        // Swim smoothly toward feeding spot and linger in small circle there
        const tx = s.feedTarget.x + Math.cos(t * 0.35 + s.phase || t) * 3.5;
        const tz = s.feedTarget.z + Math.sin(t * 0.35 + s.phase || t) * 3.5;
        const ddx = tx - s._curX, ddz = tz - s._curZ;
        const dist = Math.hypot(ddx, ddz) || 1;
        const step = Math.min(dist, dt * (dist > 12 ? 5.2 : 2.0));
        s._curX += ddx / dist * step; s._curZ += ddz / dist * step;
        dx = ddx; dz = ddz;
      } else {
        s._curX += (baseX - s._curX) * Math.min(1, dt * 0.8);
        s._curZ += (baseZ - s._curZ) * Math.min(1, dt * 0.8);
        dx = -Math.sin(a) * Math.sign(s.speed); dz = Math.cos(a) * Math.sign(s.speed);
      }
      s.mesh.position.set(s._curX, 0.06, s._curZ);
      s.mesh.rotation.y = Math.atan2(dx, dz);
    }

    // Birds flying + wing flap
    for (const b of this.birds) {
      b.angle += b.speed * dt * 0.55;
      const a = b.angle;
      const x = b.cx + Math.cos(a) * b.radius;
      const z = b.cz + Math.sin(a) * b.radius * 0.78;
      const y = b.height + Math.sin(t * 1.4 + b.phase) * 2.2;
      const nextX = b.cx + Math.cos(a + 0.05) * b.radius;
      const nextZ = b.cz + Math.sin(a + 0.05) * b.radius * 0.78;
      b.g.position.set(x, y, z);
      b.g.lookAt(nextX, y, nextZ);
      b.g.rotation.z = 0.28; // gentle bank into turn
      const flap = Math.sin(t * 8.5 + b.phase) * 0.65;
      b.wl.rotation.z = flap;
      b.wr.rotation.z = -flap;
    }

    // Boats on lakes
    for (const bt of this.boats) {
      bt.phase += bt.speed * dt;
      const x = bt.cx + Math.cos(bt.phase) * bt.rx;
      const z = bt.cz + Math.sin(bt.phase) * bt.rz;
      const nx = bt.cx + Math.cos(bt.phase + 0.05) * bt.rx;
      const nz = bt.cz + Math.sin(bt.phase + 0.05) * bt.rz;
      bt.mesh.position.set(x, 0.14 + Math.sin(t * 2 + bt.phase) * 0.05, z);
      bt.mesh.lookAt(nx, bt.mesh.position.y, nz);
    }
  }
}
