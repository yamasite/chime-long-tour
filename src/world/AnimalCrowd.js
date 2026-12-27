import * as THREE from 'three';

// Articulated instanced animal herds: body + head InstancedMesh per species
export class AnimalCrowd {
  constructor(scene, modelLib, nav, poiMap) {
    this.scene = scene;
    this.nav = nav;
    this.species = []; // { key, kind, bodyInst, headInst, animals, headOffset }
    this.group = new THREE.Group();
    scene.add(this.group);

    this.dummyRoot = new THREE.Object3D();
    this.dummyHead = new THREE.Object3D();
    this.dummyRoot.add(this.dummyHead);

    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.0 });
    const get = (id) => poiMap.get(id);
    const pSav = get('s_train_station');
    const savX = pSav ? pSav.mx - 90 : -850, savZ = pSav ? pSav.mz + 90 : -120;
    const pPanda = get('s_panda_land') || { mx: -582, mz: 131 };
    const pKoala = get('s_koala') || { mx: -640, mz: 90 };
    const pGir = get('s_giraffe') || { mx: savX, mz: savZ };
    const pEle = get('s_elephant') || { mx: savX + 120, mz: savZ };
    const pTiger = get('s_tiger_hill') || { mx: -700, mz: 60 };
    const pFlam = get('s_flamingo') || { mx: -900, mz: 350 };
    const bFlam = get('b_flamingo_island') || pFlam;

    const configs = [
      { key: 'giraffe', kind: 'giraffe', file: 'giraffe_parts', centers: [[savX - 40, savZ - 40, 200], [pGir.mx, pGir.mz, 38]], count: 28, speed: 0.78, scale: [0.85, 1.12], grazePitch: 1.68, roam: 24 },
      { key: 'zebra', kind: 'zebra', file: 'zebra_parts', centers: [[savX + 20, savZ - 60, 215]], count: 32, speed: 0.9, scale: [0.95, 1.15], grazePitch: 1.28, roam: 22 },
      { key: 'antelope', kind: 'antelope', file: 'antelope_parts', centers: [[savX, savZ, 230]], count: 36, speed: 1.08, scale: [0.92, 1.18], grazePitch: 1.32, roam: 22 },
      { key: 'elephant', kind: 'elephant', file: 'elephant_parts', centers: [[pEle.mx, pEle.mz, 36], [savX + 150, savZ + 40, 90]], count: 14, speed: 0.48, scale: [0.85, 1.12], grazePitch: 0.14, roam: 16 },
      { key: 'tiger_white', kind: 'tiger', file: 'tiger_white_parts', centers: [[pTiger.mx, pTiger.mz - 4, 30]], count: 8, speed: 0.82, scale: [0.98, 1.15], grazePitch: 0.42, roam: 18 },
      { key: 'tiger_orange', kind: 'tiger', file: 'tiger_orange_parts', centers: [[pTiger.mx, pTiger.mz - 4, 32]], count: 10, speed: 0.86, scale: [0.98, 1.15], grazePitch: 0.42, roam: 18 },
      { key: 'panda', kind: 'panda', file: 'panda_parts', centers: [[pPanda.mx, pPanda.mz + 14, 30]], count: 15, speed: 0.5, scale: [0.9, 1.08], grazePitch: 0.52, roam: 16 },
      { key: 'koala', kind: 'koala', file: 'koala_parts', centers: [[pKoala.mx, pKoala.mz, 26]], count: 8, speed: 0, scale: [1.12, 1.3], grazePitch: 0.1, roam: 0 },
      { key: 'flamingo', kind: 'flamingo', file: 'flamingo_parts', centers: [[pFlam.mx, pFlam.mz, 30], [bFlam.mx, bFlam.mz, 30]], count: 84, speed: 0.32, scale: [0.88, 1.12], grazePitch: 1.38, roam: 14, wade: true }
    ];

    let seed = 202701;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    for (const cfg of configs) {
      const tpl = modelLib.templates.get(cfg.file);
      if (!tpl) continue;
      const pb = tpl.getObjectByName('PartBody');
      const ph = tpl.getObjectByName('PartHead');
      if (!pb || !ph) continue;
      const bodyMesh = pb.children.find(c => c.name === 'MergedVC') || pb.children.find(c => c.isMesh);
      const headMesh = ph.children.find(c => c.name === 'MergedVC') || ph.children.find(c => c.isMesh);
      if (!bodyMesh || !headMesh) continue;

      const bodyInst = new THREE.InstancedMesh(bodyMesh.geometry, mat, cfg.count);
      const headInst = new THREE.InstancedMesh(headMesh.geometry, mat, cfg.count);
      bodyInst.castShadow = true; bodyInst.receiveShadow = true;
      headInst.castShadow = true; headInst.receiveShadow = true;
      bodyInst.frustumCulled = false; headInst.frustumCulled = false;

      const animals = [];
      let tries = 0;
      while (animals.length < cfg.count && tries < cfg.count * 60) {
        tries++;
        const c = cfg.centers[animals.length % cfg.centers.length];
        const a = rand() * Math.PI * 2;
        const r = 4 + Math.sqrt(rand()) * c[2];
        const x = c[0] + Math.cos(a) * r, z = c[1] + Math.sin(a) * r;
        if (!cfg.wade && !nav.isWalkable(x, z, 0)) continue;
        if (animals.some(o => Math.hypot(o.x - x, o.z - z) < 3.0)) continue;
        animals.push({
          x, z, homeX: c[0], homeZ: c[1], roam: cfg.roam || c[2],
          yaw: rand() * Math.PI * 2, tx: x, tz: z,
          state: 'idle', timer: 1 + rand() * 5,
          phase: rand() * 10, walkPhase: rand() * 6,
          scale: cfg.scale[0] + rand() * (cfg.scale[1] - cfg.scale[0]),
          headPitch: 0, headYaw: 0, headRoll: 0
        });
      }
      this.group.add(bodyInst, headInst);
      this.species.push({ cfg, bodyInst, headInst, animals, headOffset: ph.position.clone(), used: animals.length });
    }
  }

  update(dt, t) {
    const dR = this.dummyRoot, dH = this.dummyHead;
    for (const sp of this.species) {
      const { cfg, bodyInst, headInst, animals, headOffset } = sp;
      for (let i = 0; i < sp.used; i++) {
        const a = animals[i];
        a.timer -= dt;
        let bobY = 0, roll = 0, targetPitch = 0, targetYaw = 0, targetRoll = 0;

        if (a.timer <= 0) {
          const r = Math.random();
          if (cfg.kind === 'koala') {
            a.state = 'idle'; a.timer = 3 + Math.random() * 4;
          } else if (r < 0.58) {
            a.state = 'walk'; a.timer = 4 + Math.random() * 7;
            const ang = Math.random() * Math.PI * 2;
            const rr = 4 + Math.random() * Math.min(a.roam, 18);
            a.tx = a.homeX + Math.cos(ang) * rr;
            a.tz = a.homeZ + Math.sin(ang) * rr;
          } else if (r < 0.85) {
            a.state = 'graze'; a.timer = 4 + Math.random() * 6;
          } else {
            a.state = 'idle'; a.timer = 2.5 + Math.random() * 4;
          }
        }

        if (a.state === 'walk' && cfg.kind !== 'koala') {
          const dx = a.tx - a.x, dz = a.tz - a.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 1.4) { a.state = 'idle'; a.timer = 2 + Math.random() * 3; }
          else {
            const wantYaw = Math.atan2(dx, dz);
            let dy = wantYaw - a.yaw;
            while (dy > Math.PI) dy -= Math.PI * 2;
            while (dy < -Math.PI) dy += Math.PI * 2;
            a.yaw += dy * Math.min(1, dt * 2.2);
            const step = cfg.speed * dt;
            const nx = a.x + (dx / dist) * step, nz = a.z + (dz / dist) * step;
            const ok = cfg.wade
              ? (Math.hypot(nx - a.homeX, nz - a.homeZ) < Math.min(a.roam + 12, 34))
              : this.nav.isWalkable(nx, nz, 0);
            if (ok) {
              a.x = nx; a.z = nz;
              a.walkPhase += dt * (cfg.speed * 4.2 + 2.5);
              bobY = Math.abs(Math.sin(a.walkPhase)) * (cfg.kind === 'panda' ? 0.07 : 0.09);
              roll = Math.sin(a.walkPhase) * (cfg.kind === 'panda' ? 0.12 : 0.045);
            } else {
              a.tx = a.homeX + (Math.random() - 0.5) * a.roam * 1.4;
              a.tz = a.homeZ + (Math.random() - 0.5) * a.roam * 1.4;
              a.timer = Math.min(a.timer, 2.2);
            }
          }
        }

        if (cfg.kind === 'koala') {
          targetYaw = Math.sin(t * 0.55 + a.phase) * 0.58;
          targetPitch = 0.05 + Math.sin(t * 0.8 + a.phase) * 0.12;
          targetRoll = Math.sin(t * 1.7 + a.phase) * 0.07;
        } else if (a.state === 'graze') {
          targetPitch = cfg.grazePitch + Math.sin(t * 6.5 + a.phase) * 0.05;
          targetYaw = Math.sin(t * 0.9 + a.phase) * 0.14;
        } else if (a.state === 'idle') {
          targetYaw = Math.sin(t * 0.75 + a.phase) * 0.42;
          targetPitch = Math.sin(t * 1.2 + a.phase) * 0.06;
        } else {
          targetPitch = 0.04 + Math.sin(a.walkPhase * 2) * 0.03;
        }

        if (cfg.kind === 'elephant') {
          targetRoll = Math.sin(t * 1.35 + a.phase) * 0.17;
          targetPitch += 0.08 + Math.sin(t * 0.95 + a.phase) * 0.13;
          targetYaw *= 0.4;
        }

        a.headPitch += (targetPitch - a.headPitch) * Math.min(1, dt * 2.8);
        a.headYaw += (targetYaw - a.headYaw) * Math.min(1, dt * 2.8);
        a.headRoll += (targetRoll - a.headRoll) * Math.min(1, dt * 3.5);

        dR.position.set(a.x, bobY, a.z);
        dR.rotation.set(0, a.yaw, roll);
        dR.scale.setScalar(a.scale);
        dH.position.copy(headOffset);
        dH.rotation.set(a.headPitch, a.headYaw, a.headRoll);
        dR.updateMatrixWorld(true);
        bodyInst.setMatrixAt(i, dR.matrixWorld);
        headInst.setMatrixAt(i, dH.matrixWorld);
      }
      bodyInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;
    }
  }
}
