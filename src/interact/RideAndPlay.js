import * as THREE from 'three';
import { assetUrl, esc } from '../utils.js';

const FEED_SPOTS = {
  s_giraffe: { color: 0x4ade80, name: '长颈鹿树叶（模拟）', tip: '现实中长颈鹿广场投喂需购买园区专用树叶（参考价以现场牌示为准），请把树枝举高，小心它的长舌头哦！' },
  s_elephant: { color: 0xfacc15, name: '大象香蕉（模拟）', tip: '亚洲象园曾以香蕉投喂互动闻名（如开放请以现场饲料售卖与饲养员指引为准），切勿外带食物私自投喂！' },
  s_swan_lake: { color: 0xfde68a, name: '天鹅饲料（模拟）', tip: '看！天鹅们游过来了！现实中为了保护水禽健康，请不要向天鹅湖私自投喂面包或自带零食哦。' },
  s_flamingo: { color: 0xfb7185, name: '火烈鸟虾粮（模拟）', tip: '火烈鸟食物中富含虾青素，让羽毛呈现漂亮的粉红色！野外与园区动物均不宜随意投喂人类零食。' },
  b_boat: { color: 0xf59e0b, name: '飞鸟谷物（模拟）', tip: '飞鸟乐园「乘船探索秘境」途中有专业导游讲解湿地鸟类习性，投喂需遵守园区工作人员指引。' }
};

// ==================== RIDE MANAGER ====================
export class RideManager {
  constructor(ctx) {
    // ctx: { scene, camera, player, pois, poiMap, modelLib, coasterBuilder, dynamics, audio, onStateChange }
    this.ctx = ctx;
    this.active = false;
    this.current = null; // { kind, label, poi, ... }
    this.t = 0;
    this.u = 0.02;
    this.laps = 0;
    this.savedPos = new THREE.Vector3();
    this.savedYaw = 0;
    this.savedPitch = 0;
    this.fovBase = 66;
    this._tmpV = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._m4 = new THREE.Matrix4();

    this.lookYaw = 0;
    this.lookPitch = 0;
    this._lookPointer = null;
    this._lastTapTime = 0;
    const canvas = this.ctx.player.canvas;
    if (canvas) {
      canvas.style.touchAction = 'none';
      canvas.addEventListener('pointerdown', (e) => {
        if (!this.active) return;
        if (e.pointerType !== 'mouse' && e.isPrimary === false) return;
        this._lookPointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
        const now = performance.now();
        if (now - this._lastTapTime < 300) { this.lookYaw = 0; this.lookPitch = 0; }
        this._lastTapTime = now;
      });
      window.addEventListener('pointermove', (e) => {
        if (!this.active || !this._lookPointer || e.pointerId !== this._lookPointer.id) return;
        const dx = e.clientX - this._lookPointer.x, dy = e.clientY - this._lookPointer.y;
        this._lookPointer.x = e.clientX; this._lookPointer.y = e.clientY;
        this.lookYaw = Math.max(-2.5, Math.min(2.5, this.lookYaw - dx * 0.0045));
        this.lookPitch = Math.max(-0.85, Math.min(0.85, this.lookPitch - dy * 0.0038));
      });
      const clearPtr = (e) => { if (this._lookPointer && e.pointerId === this._lookPointer.id) this._lookPointer = null; };
      window.addEventListener('pointerup', clearPtr);
      window.addEventListener('pointercancel', clearPtr);
    }

    window.addEventListener('keydown', (e) => {
      if (this.active && e.code === 'Escape') {
        e.preventDefault();
        this.stopRide();
      } else if (this.active && e.code === 'KeyR') {
        e.preventDefault();
        this.stopRide();
      }
    });
  }

  rideConfig(poi) {
    if (!poi) return null;
    const id = poi.id;
    if (this.ctx.coasterBuilder.curvesByPoiId && this.ctx.coasterBuilder.curvesByPoiId[id]) {
      return { kind: 'coaster', curve: this.ctx.coasterBuilder.curvesByPoiId[id], label: poi.name, sub: '第一人称前排座舱视角 · 沿真实轨道俯冲翻转' };
    }
    const modelTypes = poi.model ? poi.model.type : '';
    if (modelTypes === 'carousel' || id === 'p_carousel') {
      return { kind: 'carousel', inst: this.ctx.modelLib.poiModels.get(id), label: poi.name, sub: '骑上小木马 · 伴随八音盒旋律旋转起伏' };
    }
    if (modelTypes === 'ferris_wheel' || id === 'p_ferris') {
      return { kind: 'ferris', inst: this.ctx.modelLib.poiModels.get(id), label: poi.name, sub: '升入高空轿厢 · 俯瞰长隆园区全景' };
    }
    if (modelTypes === 'pendulum' || id === 'p_swing_pendulum' || id === 'p_magic_swing') {
      return { kind: 'pendulum', inst: this.ctx.modelLib.poiModels.get(id), simulate: id === 'p_swing_pendulum', label: poi.name, sub: id === 'p_swing_pendulum' ? '虚拟模拟乘坐演示（现实中今日暂停开放）' : '高空秋千第一人称摇摆视角' };
    }
    if (modelTypes === 'pirate_ship' || id === 'p_pirate') {
      return { kind: 'pirate', inst: this.ctx.modelLib.poiModels.get(id), label: poi.name, sub: '甲板船头视角 · 巨浪翻涌摆向天际' };
    }
    if (id === 's_train_station') {
      return { kind: 'train', label: '森林小火车游览', sub: '坐进开放式观光车厢 · 穿越动物大草原' };
    }
    if (id === 's_cable_loop' || id === 's_cable_swan_st' || id === 's_cable_savanna_st') {
      return { kind: 'cable', poi, label: '空中缆车环园观光', sub: '乘缆车吊厢飞越天鹅湖与非洲草原' };
    }
    return null;
  }

  canRide(poi) { return this.rideConfig(poi); }

  startRide(poi) {
    const cfg = this.rideConfig(poi);
    if (!cfg) return false;
    this.stopRide();
    const p = this.ctx.player;
    this.savedPos.copy(p.position);
    this.savedYaw = p.yaw;
    this.savedPitch = p.pitch;

    this.current = cfg;
    this.active = true;
    this.lookYaw = 0; this.lookPitch = 0; this._lookPointer = null;
    this.t = 0;
    this.u = 0.04;
    this.laps = 1;
    p.rideLock = true;
    p.enabled = false;
    p.exitLock();
    p.stopAutoWalk();

    // Pick specific ride vehicle references
    if (cfg.kind === 'carousel' && cfg.inst) {
      this.horseNode = cfg.inst.getObjectByName('Horse_0') || cfg.inst;
    } else if (cfg.kind === 'ferris' && cfg.inst) {
      this.cabinNode = cfg.inst.getObjectByName('Cabin_0') || cfg.inst;
    } else if ((cfg.kind === 'pendulum' || cfg.kind === 'pirate') && cfg.inst) {
      this.armNode = cfg.inst.getObjectByName(cfg.kind === 'pendulum' ? 'Arm' : 'Ship') || cfg.inst;
      this.instNode = cfg.inst;
    } else if (cfg.kind === 'train') {
      const tr = this.ctx.dynamics.trains && this.ctx.dynamics.trains[0];
      if (tr && tr.units.length > 2) this.trainUnit = tr.units[2];
    } else if (cfg.kind === 'cable') {
      // choose cable car nearest to POI so it feels like boarding at station
      let bestIdx = 0, bestD = Infinity;
      const cars = this.ctx.dynamics.cableCars || [];
      cars.forEach((c, idx) => {
        const d = Math.hypot(c.mesh.position.x - poi.mx, c.mesh.position.z - poi.mz);
        if (d < bestD) { bestD = d; bestIdx = idx; }
      });
      this.cableIdx = bestIdx;
    }

    this.ctx.audio.startRideAmbience(cfg.kind);
    if (this.onStateChange) this.onStateChange({ active: true, name: cfg.label, sub: cfg.sub, kind: cfg.kind });
    this.update(0.016, this.t);
    return true;
  }

  stopRide() {
    if (!this.active) return;
    this.active = false;
    const p = this.ctx.player;
    p.rideLock = false;
    p.eyeHeight = 1.85;
    p.teleport(this.savedPos.x, this.savedPos.z, null, null);
    p.yaw = this.savedYaw;
    p.pitch = this.savedPitch;
    p.syncCamera();
    this.ctx.camera.fov = this.fovBase;
    this.ctx.camera.updateProjectionMatrix();
    this.ctx.audio.stopRideAmbience();
    if (this.onStateChange) this.onStateChange({ active: false });
    // Re-enable player unless a modal is open
    if (!this.ctx.ui.modalOpen) p.enabled = true;
  }

  _orientAlongTrack(pos, up, tan, pitchDown = -0.12) {
    // Camera forward = -Z; set -Z along tan
    const zAxis = tan.clone().negate().normalize();
    const xAxis = new THREE.Vector3().crossVectors(tan, up).normalize();
    const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
    this._m4.makeBasis(xAxis, yAxis, zAxis);
    const cam = this.ctx.camera;
    cam.quaternion.setFromRotationMatrix(this._m4);
    if (pitchDown) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchDown);
      cam.quaternion.multiply(q);
    }
  }

  update(dt, elapsed) {
    if (!this.active || !this.current) return;
    this.t += dt;
    const cam = this.ctx.camera;
    const c = this.current;
    let targetFov = this.fovBase;
    let speedNorm = 0.3;

    if (c.kind === 'coaster') {
      const curve = c.curve;
      const p = this._tmpV, up = this._tmpV2, tan = new THREE.Vector3();
      curve.sample(this.u, p, up, tan);
      const hFrac = Math.min(1, Math.max(0, p.y / 45));
      const speed = 24.5 * (1.3 - hFrac * 0.75);
      const prevU = this.u;
      this.u = (this.u + (speed * dt) / curve.length) % 1;
      if (this.u < prevU) this.laps++;
      curve.sample(this.u, p, up, tan);
      // Seat eye slightly above rails
      cam.position.set(p.x + up.x * 1.85, p.y + up.y * 1.85, p.z + up.z * 1.85);
      this._orientAlongTrack(p, up, tan, -0.1);
      speedNorm = speed / 34;
      targetFov = this.fovBase + speedNorm * 12;
      this.ctx.audio.updateRideAmbience(speedNorm, speed);
    } else if (c.kind === 'carousel') {
      if (this.horseNode) {
        const pos = new THREE.Vector3();
        this.horseNode.getWorldPosition(pos);
        // eye above saddle, look outward over carousel rim
        cam.position.set(pos.x, pos.y + 1.75 + Math.sin(elapsed * 3.5) * 0.16, pos.z);
        const instPos = c.inst.position;
        const outX = pos.x - instPos.x, outZ = pos.z - instPos.z;
        const ol = Math.hypot(outX, outZ) || 1;
        // look forward-outward tangentially
        const look = new THREE.Vector3(pos.x + (outX / ol) * 10 + 5, cam.position.y - 0.4, pos.z + (outZ / ol) * 10);
        cam.lookAt(look);
      }
      targetFov = 70;
      this.ctx.audio.updateRideAmbience(0.12, 5);
    } else if (c.kind === 'ferris') {
      if (this.cabinNode) {
        const pos = this.cabinNode.localToWorld(new THREE.Vector3(0, -1.65, 0.85));
        cam.position.copy(pos);
        // slowly rotate view around horizon for sightseeing (never nauseating, cabin stays upright)
        const panAngle = elapsed * 0.22;
        cam.position.y = pos.y + 0.15;
        const look = new THREE.Vector3(pos.x + Math.sin(panAngle) * 40, pos.y - 15 + Math.sin(elapsed * 0.15) * 5, pos.z + Math.cos(panAngle) * 40);
        cam.lookAt(look);
      }
      targetFov = 68;
      this.ctx.audio.updateRideAmbience(0.05, 2);
    } else if (c.kind === 'pendulum' || c.kind === 'pirate') {
      const node = this.armNode;
      if (node) {
        const offsetY = c.kind === 'pendulum' ? -22.4 : -11.0;
        if (c.simulate) {
          // Virtual simulation for temporarily closed Giant Pendulum: compute pivot from inst world pos + local offset rotated by angle
          const instPos = new THREE.Vector3();
          node.parent.getWorldPosition(instPos);
          const H = c.kind === 'pendulum' ? 28.0 * (node.parent.scale.y || 1) : 17.0;
          const angle = Math.sin(this.t * 1.08) * 1.08;
          // Swing in local X of parent -> transform offset rotated around local Z by angle
          const off = new THREE.Vector3(0, H, 0).add(new THREE.Vector3(0, offsetY * (node.parent.scale.y || 1), 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), angle));
          const wp = node.parent.localToWorld(off);
          cam.position.copy(wp);
          // Rider looks along swing tangent with tilted horizon
          const yaw = (node.parent.rotation.y || 0);
          const eul = new THREE.Euler(-0.25, yaw + Math.PI / 2, angle * 0.95, 'YXZ');
          cam.quaternion.setFromEuler(eul);
        } else {
          node.updateMatrixWorld(true);
          const wp = node.localToWorld(new THREE.Vector3(0, offsetY, 0));
          cam.position.copy(wp);
          const q = node.getWorldQuaternion(new THREE.Quaternion());
          const lookOffset = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.25, Math.PI / 2, 0));
          cam.quaternion.copy(q).multiply(lookOffset);
        }
        const amp = c.kind === 'pendulum' ? Math.abs(Math.sin(this.t * (c.simulate ? 1.08 : 0.95))) : Math.abs(Math.sin(this.t * 1.15));
        speedNorm = amp;
        this.ctx.audio.updateRideAmbience(0.15 + amp * 0.65, amp * 25);
      }
      targetFov = 74;
    } else if (c.kind === 'train') {
      const uObj = this.trainUnit;
      if (uObj) {
        uObj.updateMatrixWorld(true);
        const wp = uObj.localToWorld(new THREE.Vector3(0.45, 1.85, 0));
        cam.position.copy(wp);
        const q = uObj.getWorldQuaternion(new THREE.Quaternion());
        // Sit sideways-ish looking out of open carriage with gentle head turn toward animals
        const yawLook = Math.PI / 2 + Math.sin(this.t * 0.28) * 0.7;
        const lookQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, yawLook, 0, 'YXZ'));
        cam.quaternion.copy(q).multiply(lookQ);
      }
      this.ctx.audio.updateRideAmbience(0.14, 6);
    } else if (c.kind === 'cable') {
      const cars = this.ctx.dynamics.cableCars || [];
      const cc = cars[this.cableIdx] || cars[0];
      if (cc) {
        const pos = cc.mesh.position;
        cam.position.set(pos.x, pos.y + 2.05, pos.z);
        // Smooth panoramic view looking slightly downward out the panoramic cabin windows
        const yaw = cc.mesh.rotation.y + Math.PI * 0.35 + Math.sin(this.t * 0.16) * 0.65;
        cam.quaternion.setFromEuler(new THREE.Euler(-0.28, yaw, 0, 'YXZ'));
      }
      this.ctx.audio.updateRideAmbience(0.1, 4);
    }

    if (this.lookYaw || this.lookPitch) {
      cam.rotateY(this.lookYaw);
      cam.rotateX(this.lookPitch);
    }
    if (Math.abs(cam.fov - targetFov) > 0.1) {
      cam.fov += (targetFov - cam.fov) * Math.min(1, dt * 5);
      cam.updateProjectionMatrix();
    }
  }
}

// ==================== FEEDING MANAGER ====================
export class FeedingManager {
  constructor(ctx) {
    // ctx: { scene, camera, player, pois, poiMap, dynamics, audio }
    this.ctx = ctx;
    this.items = []; // falling food { mesh, vx, vy, vz, landed, life, color }
    this.hearts = [];
    this.feedGroup = new THREE.Group();
    this.ctx.scene.add(this.feedGroup);

    // Heart texture
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    g.font = '52px sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('❤️', 32, 34);
    this.heartTex = new THREE.CanvasTexture(c);
    this.heartMat = new THREE.SpriteMaterial({ map: this.heartTex, transparent: true, depthWrite: false });
  }

  nearestFeedSpot(maxDist = 42) {
    const p = this.ctx.player.position;
    let best = null, bestD = maxDist;
    for (const id of Object.keys(FEED_SPOTS)) {
      const poi = this.ctx.poiMap.get(id);
      if (!poi) continue;
      const d = Math.hypot(poi.x - p.x, poi.z - p.z);
      if (d < bestD) { bestD = d; best = poi; }
    }
    return best;
  }

  canFeedPoi(poi) {
    return poi && FEED_SPOTS[poi.id] ? FEED_SPOTS[poi.id] : null;
  }

  throwFood(poi) {
    const spec = this.canFeedPoi(poi) || FEED_SPOTS.s_swan_lake;
    const cam = this.ctx.camera;
    const start = cam.position.clone();
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    dir.y = 0;
    if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
    dir.normalize();

    const foodMat = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.6 });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.14 + Math.random() * 0.08, 8, 6), foodMat);
      m.position.copy(start).add(new THREE.Vector3(0.35, -0.35, 0));
      const dist = 3.2 + Math.random() * 4.5;
      const targetX = start.x + dir.x * dist + (Math.random() - 0.5) * 5;
      const targetZ = start.z + dir.z * dist + (Math.random() - 0.5) * 5;
      const flightTime = 0.85 + Math.random() * 0.25;
      const y0 = m.position.y, yEnd = 0.25;
      this.feedGroup.add(m);
      this.items.push({
        mesh: m, t: -i * 0.05, duration: flightTime, y0, yEnd,
        x0: m.position.x, z0: m.position.z, x1: targetX, z1: targetZ,
        landed: false, life: 0
      });
    }
    // If Swan Lake: steer swans to arrive toward food landing area!
    if (poi.id === 's_swan_lake' || poi.id === 'b_swan_lake') {
      const cx = start.x + dir.x * 10, cz = start.z + dir.z * 10;
      const nowT = performance.now() / 1000;
      (this.ctx.dynamics.swans || []).forEach((s, idx) => {
        if (idx % 2 === 0) {
          s.feedTarget = { x: cx + (idx % 3 - 1) * 5, z: cz + ((idx * 7) % 5 - 2) * 2, until: nowT + 16 };
        }
      });
    }
    this.ctx.audio.playFeedSound();
    this.ctx.ui.toast(`🥕 投出了「${spec.name}」！${spec.tip}`, 6500);
  }

  update(dt) {
    // Update food projectiles
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      if (it.t < 0) { it.mesh.visible = false; continue; }
      it.mesh.visible = true;
      if (!it.landed) {
        const u = Math.min(1, it.t / it.duration);
        const x = it.x0 + (it.x1 - it.x0) * u;
        const z = it.z0 + (it.z1 - it.z0) * u;
        const arcH = 3.2 * u * (1 - u) * 4;
        const y = it.y0 + (it.yEnd - it.y0) * u + arcH * 0.45;
        it.mesh.position.set(x, y, z);
        it.mesh.rotation.x += dt * 6;
        if (u >= 1) {
          it.landed = true;
          this._spawnHearts(x, 1.0, z, 6);
        }
      } else {
        it.life += dt;
        if (it.life > 6) {
          this.feedGroup.remove(it.mesh);
          it.mesh.geometry.dispose();
          this.items.splice(i, 1);
        }
      }
    }
    // Update floating hearts
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const h = this.hearts[i];
      h.life += dt;
      h.sprite.position.y += dt * 1.8;
      h.sprite.position.x += Math.sin(h.life * 5 + h.phase) * dt * 0.8;
      h.sprite.material.opacity = Math.max(0, 1 - h.life / 2.2);
      if (h.life > 2.2) {
        this.feedGroup.remove(h.sprite);
        this.hearts.splice(i, 1);
      }
    }
  }

  _spawnHearts(x, y, z, n) {
    for (let i = 0; i < n; i++) {
      const m = this.heartMat.clone();
      const sp = new THREE.Sprite(m);
      sp.position.set(x + (Math.random() - 0.5) * 3, y + Math.random() * 0.8, z + (Math.random() - 0.5) * 3);
      sp.scale.set(1.2, 1.2, 1.2);
      this.feedGroup.add(sp);
      this.hearts.push({ sprite: sp, life: -i * 0.15, phase: Math.random() * 6 });
    }
  }
}

// ==================== MASCOT COMPANION ====================
export class MascotCompanion {
  constructor(ctx) {
    this.ctx = ctx; // { scene, camera, player, modelLib, audio }
    this.inst = ctx.modelLib.instantiate('guide_tiger');
    this.enabled = false;
    this.photoHold = 0;
    if (this.inst) {
      this.inst.scale.setScalar(0.78);
      this.inst.traverse((m) => {
        if (m.isMesh && m.material && m.material.color) {
          const c = m.material.color;
          if (c.r > 0.8 && c.g > 0.2 && c.g < 0.65 && c.b < 0.2) {
            m.material = m.material.clone();
            m.material.color.setHex(0xd95314); // richer tiger orange under bright IBL
          }
        }
      });
      this.inst.visible = false;
      this.ctx.scene.add(this.inst);
    }
  }

  setEnabled(v) {
    if (!this.inst) return false;
    this.enabled = v;
    this.inst.visible = v;
    return this.enabled;
  }

  toggle() { return this.setEnabled(!this.enabled); }

  poseForPhoto() {
    if (!this.inst) return;
    document.querySelectorAll('.badge-unlock-pop').forEach(e => e.remove());
    if (this.ctx.audio && this.ctx.audio.stopNarration) this.ctx.audio.stopNarration();
    if (!this.enabled) this.setEnabled(true);
    this.photoHold = 12.0;
    window.__photoPoseActive = true;
    const cam = this.ctx.camera;
    const fwd = new THREE.Vector3();
    cam.getWorldDirection(fwd);
    fwd.y = 0; fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const target = cam.position.clone().addScaledVector(fwd, 3.6).addScaledVector(right, -0.9);
    target.y = this.ctx.player.flyMode ? this.ctx.player.position.y - 1.5 : 0;
    this.inst.position.copy(target);
    this.inst.lookAt(cam.position.x, this.inst.position.y + 1.2, cam.position.z);
  }

  update(dt, t) {
    if (!this.inst || !this.enabled) return;
    if (this.photoHold > 0) {
      this.photoHold -= dt;
      if (this.photoHold <= 0) window.__photoPoseActive = false;
      // stay facing camera during photo pose with slight friendly bob
      const cam = this.ctx.camera;
      this.inst.position.y += Math.sin(t * 3) * 0.002;
      this.inst.lookAt(cam.position.x, this.inst.position.y + 1.2, cam.position.z);
      return;
    }
    const cam = this.ctx.camera;
    const p = this.ctx.player.position;
    const fwd = new THREE.Vector3(-Math.sin(this.ctx.player.yaw), 0, -Math.cos(this.ctx.player.yaw));
    const right = new THREE.Vector3(Math.cos(this.ctx.player.yaw), 0, -Math.sin(this.ctx.player.yaw));
    const desired = new THREE.Vector3(
      p.x + fwd.x * 3.2 + right.x * 2.1,
      this.ctx.player.flyMode ? p.y - 1.2 : 0,
      p.z + fwd.z * 3.2 + right.z * 2.1
    );
    desired.y += 0.12 + Math.abs(Math.sin(t * 3.2)) * 0.12;
    if (this.inst.position.distanceTo(desired) > 40) this.inst.position.copy(desired);
    else this.inst.position.lerp(desired, Math.min(1, dt * 4.2));
    this.inst.lookAt(cam.position.x, this.inst.position.y + 1.2, cam.position.z);
    this.inst.rotation.z = Math.sin(t * 2.8) * 0.04;
  }
}
