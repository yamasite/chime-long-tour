import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function makeDestinationBoardTexture(text) {
  const c = document.createElement('canvas');
  c.width = 768; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#fbbf24'; ctx.font = 'bold 54px "PingFang SC", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, c.height / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildShuttleBus() {
  const bus = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32, metalness: 0.12 });
  const darkGlassMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.12, metalness: 0.45, transparent: true, opacity: 0.72 });
  const glasses = [];
  const box = (sx, sy, sz, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.set(x, y, z); m.castShadow = true; bus.add(m);
    return m;
  };
  // Lower body, roof & skirt (front = local +Z)
  box(2.5, 0.95, 10.6, 0, 0.98, 0, whiteMat);
  box(2.5, 0.22, 10.7, 0, 2.98, 0, whiteMat);
  box(2.48, 0.35, 10.4, 0, 2.75, 0, whiteMat);
  // Front & rear caps
  box(2.5, 1.55, 0.22, 0, 2.05, -5.2, whiteMat);
  // Side window glass panels + pillars + colorful Chimelong wave stripes
  const stripeCols = [0xe53935, 0x00acc1, 0xfdd835];
  for (const side of [-1, 1]) {
    glasses.push(box(0.04, 1.25, 9.9, side * 1.24, 2.05, 0, darkGlassMat));
    // Pillars between windows
    for (let z = -4.4; z <= 4.5; z += 1.65) {
      const p = box(0.07, 1.3, 0.12, side * 1.245, 2.05, z, whiteMat);
      p.castShadow = false;
    }
    stripeCols.forEach((col, idx) => {
      const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 });
      box(0.05, 0.13, 10.2, side * 1.255, 1.28 - idx * 0.16, 0, m);
    });
    // Livery text panel "CHIMELONG"
    const logoPlane = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.62), new THREE.MeshBasicMaterial({ map: makeDestinationBoardTexture('长隆度假区 CHIMELONG') }));
    logoPlane.position.set(side * 1.27, 0.92, -0.6);
    logoPlane.rotation.y = side * Math.PI / 2;
    bus.add(logoPlane);
  }
  // Windshield (front, slight tilt) & destination board above windshield
  const ws = box(2.36, 1.48, 0.08, 0, 2.05, 5.22, darkGlassMat);
  ws.rotation.x = -0.12;
  glasses.push(ws);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.35), new THREE.MeshBasicMaterial({ map: makeDestinationBoardTexture('免费穿梭巴士 SHUTTLE') }));
  board.position.set(0, 2.78, 5.34);
  bus.add(board);

  // Interior dashboard & passenger seat backs (visible from cabin POV)
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.7 });
  box(2.3, 0.32, 0.8, 0, 1.45, 4.75, dashMat);
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.8 });
  const seatGeos = [];
  for (let z = -4.2; z <= 3.4; z += 1.35) {
    for (const sx of [-0.72, 0.72]) {
      const s1 = new THREE.BoxGeometry(0.78, 0.85, 0.14); s1.translate(sx, 1.45, z);
      seatGeos.push(s1.toNonIndexed());
    }
  }
  const seats = new THREE.Mesh(mergeGeometries(seatGeos, false), seatMat);
  bus.add(seats);

  // Wheels with hubcaps
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.6, roughness: 0.3 });
  const wheels = [];
  for (const sx of [-1.16, 1.16]) {
    for (const wz of [-3.3, 3.2]) {
      const wg = new THREE.Group();
      wg.position.set(sx, 0.52, wz);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.32, 20), tireMat);
      tire.rotation.z = Math.PI / 2;
      wg.add(tire);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.34, 14), hubMat);
      hub.rotation.z = Math.PI / 2;
      wg.add(hub);
      bus.add(wg);
      wheels.push(wg);
    }
  }
  // Headlights & taillights
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  for (const sx of [-0.85, 0.85]) {
    box(0.38, 0.18, 0.08, sx, 0.82, 5.32, hlMat);
    box(0.32, 0.22, 0.08, sx, 0.86, -5.32, tlMat);
  }
  return { bus, wheels, glasses };
}

export class ShuttleTour {
  constructor(scene, nav, poiMap, player, ui, audio) {
    this.scene = scene; this.nav = nav; this.poiMap = poiMap;
    this.player = player; this.ui = ui; this.audio = audio;
    this.active = false;
    this.timeScale = 1;
    this.cameraMode = 'cabin'; // 'cabin' | 'chase'
    this.lookYaw = 0; this.lookPitch = 0;
    this.orbitYaw = 0;
    this._lookPtr = null;
    this.savedPos = new THREE.Vector3();
    this.savedYaw = 0;
    this.camPos = new THREE.Vector3();
    this._v1 = new THREE.Vector3(); this._v2 = new THREE.Vector3();

    const built = buildShuttleBus();
    this.bus = built.bus; this.wheels = built.wheels; this.glasses = built.glasses;
    this.bus.visible = false;
    scene.add(this.bus);

    const stopDefs = [
      { id: 't_shuttle_hub', label: '地铁广场穿梭巴士站', note: '从汉溪长隆站 D/E 口出站即到地铁广场，换乘免费穿梭巴士最省力' },
      { id: 'p_gate_south', label: '欢乐世界南门', note: '欢乐世界南门到了，想先玩过山车的朋友从这里入园最近' },
      { id: 'w_gate_main', label: '水上乐园正门', note: '水上乐园正门到了，夏天玩水记得带泳衣和防水手机袋' },
      { id: 's_gate_south', label: '野生动物世界南门', note: '动物世界南门到了，进去可以看火烈鸟、熊猫乐园和考拉园' }
    ];
    this.stops = stopDefs.map(s => {
      const p = poiMap.get(s.id);
      return { ...s, poi: p, x: p ? p.x : 0, z: p ? p.z : 0 };
    }).filter(s => s.poi);

    this.routeLine = null;
    this._buildRoute();

    // Touch / mouse drag to look around or orbit
    const canvas = player.canvas;
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      this._lookPtr = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.active || !this._lookPtr || e.pointerId !== this._lookPtr.id) return;
      const dx = e.clientX - this._lookPtr.x, dy = e.clientY - this._lookPtr.y;
      this._lookPtr.x = e.clientX; this._lookPtr.y = e.clientY;
      if (this.cameraMode === 'cabin') {
        this.lookYaw = Math.max(-2.6, Math.min(2.6, this.lookYaw - dx * 0.0045));
        this.lookPitch = Math.max(-0.6, Math.min(0.6, this.lookPitch - dy * 0.0035));
      } else {
        this.orbitYaw -= dx * 0.005;
      }
    });
    const up = (e) => { if (this._lookPtr && e.pointerId === this._lookPtr.id) this._lookPtr = null; };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);

    // HUD bar
    const hud = document.createElement('div');
    hud.className = 'ride-hud-bar shuttle-hud hidden';
    hud.innerHTML = `
      <div class="shuttle-info">
        <div class="ride-hud-title" id="shuttle-title">🚌 长隆免费穿梭巴士</div>
        <div class="ride-hud-status" id="shuttle-status">正在前往下一站</div>
      </div>
      <div class="shuttle-btns">
        <button class="shuttle-btn" id="shuttle-cam">🎥 换车外跟拍</button>
        <button class="shuttle-btn" id="shuttle-speed">⏩ 1×</button>
        <button class="shuttle-btn" id="shuttle-next">⏭ 下一站</button>
        <button class="ride-hud-exit" id="shuttle-exit">🚪 结束下车</button>
      </div>`;
    document.getElementById('app').appendChild(hud);
    this.hud = hud;
    hud.querySelector('#shuttle-cam').addEventListener('click', () => this.setCameraMode(this.cameraMode === 'cabin' ? 'chase' : 'cabin'));
    hud.querySelector('#shuttle-speed').addEventListener('click', () => {
      const seq = [1, 2, 3];
      this.timeScale = seq[(seq.indexOf(this.timeScale) + 1) % seq.length];
      hud.querySelector('#shuttle-speed').textContent = `⏩ ${this.timeScale}×`;
    });
    hud.querySelector('#shuttle-next').addEventListener('click', () => this.skipToNextStop());
    hud.querySelector('#shuttle-exit').addEventListener('click', () => this.stop());
  }

  _buildRoute() {
    const pts = [];
    const n = this.stops.length;
    for (let i = 0; i < n; i++) {
      const a = this.stops[i], b = this.stops[(i + 1) % n];
      const path = this.nav.findPath(a.x, a.z, b.x, b.z, 60000);
      const raw = path.length ? path : [[b.x, b.z]];
      for (let k = 0; k < raw.length; k++) {
        const prev = k > 0 ? raw[k - 1] : [a.x, a.z];
        if (Math.hypot(raw[k][0] - prev[0], raw[k][1] - prev[1]) > 0.8) pts.push(new THREE.Vector3(raw[k][0], 0, raw[k][1]));
      }
      // Ensure straight segment link point at stop is included cleanly
    }
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.35);
    this.length = this.curve.getLength();
    // Arc-length s positions of each stop along loop
    const samples = 1400;
    this.stops.forEach((st, idx) => {
      let bestS = 0, bestD = Infinity;
      for (let k = 0; k < samples; k++) {
        const s = (k / samples) * this.length;
        const p = this.curve.getPointAt((s / this.length) % 1);
        const d = Math.hypot(p.x - st.x, p.z - st.z);
        if (d < bestD) { bestD = d; bestS = s; }
      }
      st.s = bestS;
    });
    // Draw subtle route preview ribbon along ground for visual context
    const lpts = this.curve.getSpacedPoints(420);
    const lp = lpts.map(p => new THREE.Vector3(p.x, 0.26, p.z));
    const geo = new THREE.BufferGeometry().setFromPoints(lp);
    this.routeLine = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.7 }));
    this.routeLine.visible = false;
    this.scene.add(this.routeLine);
  }

  start() {
    if (this.active) return;
    if (window.__chimelongApp && window.__chimelongApp.rideManager?.active) window.__chimelongApp.rideManager.stopRide();
    this.active = true;
    this.timeScale = 1;
    this.s = this.stops[0].s || 0;
    this.nextStopIdx = 1 % this.stops.length;
    this.dwellTimer = 2.5;
    this.dwellAnnounced = true;
    this.lookYaw = 0; this.lookPitch = 0; this.orbitYaw = 0;
    this.savedPos.copy(this.player.position);
    this.savedYaw = this.player.yaw;
    this.player.rideLock = true;
    this.player.enabled = false;
    this.player.exitLock();
    this.player.stopAutoWalk();

    this.bus.visible = true;
    this.routeLine.visible = true;
    for (const g of this.glasses) g.visible = this.cameraMode !== 'cabin';
    document.getElementById('touch-controls').classList.add('riding');
    document.getElementById('crosshair').classList.add('hidden');
    if (this.ui) { this.ui.closePoiDrawer(); this.ui.closeAllModals(); }
    this.hud.classList.remove('hidden');
    this.hud.querySelector('#shuttle-speed').textContent = '⏩ 1×';
    this.hud.querySelector('#shuttle-cam').textContent = this.cameraMode === 'cabin' ? '🎥 换车外跟拍' : '🚌 换车内视角';
    const pos = this.curve.getPointAt((this.s / this.length) % 1);
    this.camPos.set(pos.x, 10, pos.z - 20);
    this._updateBusTransform(0);
    this.updateCamera(0.5, 0);
    this.ui.toast('🚌 穿梭巴士从地铁广场巴士站发车啦！拖动画面可看窗外风景，点右上角可切换车外跟拍视角', 6500);
    this._speak('欢迎乘坐长隆度假区免费穿梭巴士。本车从汉溪长隆地铁广场出发，循环前往欢乐世界、水上乐园和野生动物世界，带孩子坐车观光最轻松啦。');
  }

  _speak(text) {
    if (this.audio && typeof this.audio._speakFallback === 'function') {
      try { this.audio._speakFallback(text); } catch (_) {}
    }
  }

  setCameraMode(m) {
    this.cameraMode = m;
    for (const g of this.glasses) g.visible = m !== 'cabin';
    this.hud.querySelector('#shuttle-cam').textContent = m === 'cabin' ? '🎥 换车外跟拍' : '🚌 换车内视角';
    if (m === 'chase') this.camPos.copy(this.player.camera.position);
  }

  skipToNextStop() {
    if (!this.active) return;
    this.s = this.stops[this.nextStopIdx].s;
    this.dwellTimer = 4.5;
    this._arriveAtCurrentStop();
  }

  _arriveAtCurrentStop() {
    const st = this.stops[this.nextStopIdx];
    this.dwellAnnounced = true;
    this.ui.toast(`🚌 到站：${st.label} · ${st.note}`, 4200);
    this._speak(st.note);
    this.nextStopIdx = (this.nextStopIdx + 1) % this.stops.length;
  }

  _updateBusTransform(dt) {
    const u = ((this.s % this.length) + this.length) % this.length / this.length;
    const pos = this.curve.getPointAt(u);
    const tan = this.curve.getTangentAt(u);
    const yaw = Math.atan2(tan.x, tan.z);
    this.bus.position.set(pos.x, 0.14, pos.z);
    this.bus.rotation.set(0, yaw, 0);
    if (dt > 0) {
      for (const w of this.wheels) w.rotation.x += (this._lastSpeed || 0) * dt / 0.52;
    }
  }

  update(dt, t) {
    if (!this.active) return;
    dt = Math.min(dt, 0.08);
    const st = this.stops[this.nextStopIdx];
    // Forward distance along loop to next stop
    const curS = ((this.s % this.length) + this.length) % this.length;
    let distToStop = st.s - curS;
    if (distToStop < 0) distToStop += this.length;

    let speed = 13.5; // m/s (~48 km/h)
    if (this.dwellTimer > 0) {
      this.dwellTimer -= dt;
      speed = 0;
      if (this.dwellTimer <= 0) { this.dwellTimer = 0; this.s += 1.5; }
    } else {
      if (distToStop < 28) speed = 2.2 + (distToStop / 28) * 10.5;
      if (distToStop < 0.9 || distToStop > this.length - 4) {
        this.s = st.s;
        this.dwellTimer = 5.0;
        this._arriveAtCurrentStop();
      }
    }
    const realSpeed = speed * this.timeScale;
    this._lastSpeed = speed;
    this.s += realSpeed * dt;
    this._updateBusTransform(dt * this.timeScale);

    const curStop = this.stops[(this.nextStopIdx - 1 + this.stops.length) % this.stops.length];
    const titleEl = document.getElementById('shuttle-title');
    const statusEl = document.getElementById('shuttle-status');
    if (titleEl) titleEl.textContent = this.dwellTimer > 0 ? `🚌 停靠中：${curStop.label}` : `🚌 前往：${st.label}`;
    if (statusEl && Math.floor(t * 2) !== this._lastHudTick) {
      this._lastHudTick = Math.floor(t * 2);
      statusEl.textContent = this.dwellTimer > 0
        ? `旅客上下车中 · 约 ${Math.ceil(this.dwellTimer)} 秒后发车`
        : `车速 ${Math.round(realSpeed * 3.6)} km/h · 距下一站约 ${Math.round(distToStop)} m · 拖动画面看风景`;
    }
    this.updateCamera(dt, t);
  }

  updateCamera(dt, t) {
    const cam = this.player.camera;
    const busPos = this.bus.position;
    const yaw = this.bus.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    if (this.cameraMode === 'cabin') {
      // Front-right passenger window seat view (with slight curve banking feel)
      const lx = 0.62, ly = 2.36, lz = 3.3;
      const wx = busPos.x + lx * Math.cos(yaw) + lz * fx;
      const wz = busPos.z - lx * Math.sin(yaw) + lz * fz;
      cam.position.set(wx, busPos.y + ly + Math.sin(t * 14) * 0.008, wz);
      const cy = yaw + this.lookYaw;
      const look = new THREE.Vector3(wx + Math.sin(cy) * Math.cos(this.lookPitch) * 12, cam.position.y + Math.sin(this.lookPitch) * 12 - 0.3, wz + Math.cos(cy) * Math.cos(this.lookPitch) * 12);
      cam.up.set(0, 1, 0);
      cam.lookAt(look);
      cam.fov = 68;
    } else {
      const ang = yaw + Math.PI + this.orbitYaw;
      const desired = new THREE.Vector3(busPos.x + Math.sin(ang) * 21, busPos.y + 11, busPos.z + Math.cos(ang) * 21);
      this.camPos.lerp(desired, dt > 0 ? Math.min(1, dt * 4) : 1);
      cam.position.copy(this.camPos);
      cam.up.set(0, 1, 0);
      cam.lookAt(busPos.x, busPos.y + 1.7, busPos.z);
      cam.fov = 62;
    }
    cam.updateProjectionMatrix();
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.bus.visible = false;
    this.routeLine.visible = false;
    this.hud.classList.add('hidden');
    document.getElementById('touch-controls').classList.remove('riding');
    document.getElementById('crosshair').classList.remove('hidden');
    // Drop guest off at nearest walkable spot near current stop / bus
    const busPos = this.bus.position;
    const safe = this.nav.findNearestWalkable(busPos.x, busPos.z, 30);
    this.player.rideLock = false;
    this.player.setFlyMode(false);
    this.player.teleport(safe[0], safe[1], null, null, { pitch: -0.03 });
    this.player.enabled = true;
    this.player.camera.fov = 66;
    this.player.camera.updateProjectionMatrix();
    this.ui.toast('🚌 已下车！现在就在附近站点旁，可以自由步行游览啦');
  }
}
