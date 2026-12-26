import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function makeGlowSpriteTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

function makeBannerTexture(text, subText = '') {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const ctx = c.getContext('2d');
  // Rich red festive backdrop with gold double border
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#b91c1c');
  grad.addColorStop(0.5, '#dc2626');
  grad.addColorStop(1, '#991b1b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 996, 228);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, 968, 200);
  // Corner golden coins/flowers
  ctx.fillStyle = '#fde047';
  for (const [cx, cy] of [[50, 50], [974, 50], [50, 206], [974, 206]]) {
    ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fef08a';
  ctx.shadowColor = 'rgba(80, 0, 0, 0.55)';
  ctx.shadowBlur = 8;
  ctx.font = '900 108px "STKaiti", "KaiTi", "PingFang SC", sans-serif';
  ctx.fillText(text, 512, subText ? 108 : 132);
  if (subText) {
    ctx.font = '700 38px "PingFang SC", sans-serif';
    ctx.fillStyle = '#fff7cc';
    ctx.fillText(subText, 512, 204);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildLanternGeo() {
  // Vertex-colored merged Chinese red lantern facing centered at origin (body center y=0)
  const parts = [];
  const colPart = (geo, hex) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const c = new THREE.Color(hex);
    const arr = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (!g.attributes.normal) g.computeVertexNormals();
    parts.push(g);
  };
  const body = new THREE.SphereGeometry(0.65, 16, 12);
  body.scale(1, 0.82, 1);
  colPart(body, 0xe11d48);
  // red ribs (thin golden-red horizontal rings)
  for (const y of [-0.25, 0, 0.25]) {
    const ring = new THREE.TorusGeometry(0.62 * Math.sqrt(1 - (y / 0.55) ** 2), 0.025, 6, 20);
    ring.rotateX(Math.PI / 2); ring.translate(0, y, 0);
    colPart(ring, 0xfbbf24);
  }
  const capT = new THREE.CylinderGeometry(0.28, 0.3, 0.16, 12); capT.translate(0, 0.56, 0);
  colPart(capT, 0xf59e0b);
  const capB = new THREE.CylinderGeometry(0.3, 0.28, 0.16, 12); capB.translate(0, -0.56, 0);
  colPart(capB, 0xf59e0b);
  const tassel = new THREE.CylinderGeometry(0.06, 0.12, 0.55, 8); tassel.translate(0, -0.9, 0);
  colPart(tassel, 0xfbbf24);
  return mergeGeometries(parts, false);
}

export class SpringFestival {
  constructor(scene, modelLib, mapData, camera, onBoomSound) {
    this.scene = scene;
    this.modelLib = modelLib;
    this.mapData = mapData;
    this.camera = camera;
    this.onBoomSound = onBoomSound || (() => {});

    this.group = new THREE.Group();
    this.group.visible = false;
    this.scene.add(this.group);

    this.enabled = false;
    this.showTime = 0;
    this.fireworksActive = 0;
    this.launchTimer = 0;
    this.sparks = [];
    this.maxSparks = 4200;

    this._buildFestivalDecor();
    this._initFireworks();
  }

  _buildFestivalDecor() {
    // 1. Lantern strings across roads/paths inside Paradise, near Circus plaza, Safari North Gate
    const lanterns = [];
    const poleGeos = [];
    const stringPts = [];

    const addString = (x1, z1, x2, z2, h = 7.2, count = 7) => {
      for (const [px, pz] of [[x1, z1], [x2, z2]]) {
        const cg = new THREE.CylinderGeometry(0.12, 0.16, h + 0.8, 8);
        cg.translate(px, (h + 0.8) / 2, pz);
        poleGeos.push(cg);
        const ball = new THREE.SphereGeometry(0.24, 8, 6);
        ball.translate(px, h + 0.85, pz);
        poleGeos.push(ball);
      }
      let prev = null;
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const x = x1 + (x2 - x1) * t;
        const z = z1 + (z2 - z1) * t;
        const sag = Math.sin(t * Math.PI) * 1.15;
        const y = h - sag;
        if (prev) stringPts.push(prev.x, prev.y, prev.z, x, y, z);
        prev = { x, y, z };
        if (i > 0 && i < count) lanterns.push([x, y - 0.7, z]);
      }
    };

    const pip = (x, z, ring) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
        if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-12) + xi)) inside = !inside;
      }
      return inside;
    };
    const paraPoly = this.mapData.parks.paradise.p;
    for (const r of this.mapData.roads) {
      if (r.k < 2 || r.p.length < 2) continue;
      for (let i = 0; i < r.p.length - 1; i++) {
        const a = r.p[i], b = r.p[i + 1];
        const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
        if (!pip(mx, mz, paraPoly)) continue;
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 25) continue;
        // place lantern string every ~55m along roads
        if ((i * 17 + Math.round(mx)) % 3 !== 0) continue;
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len, nz = dx / len;
        const halfSpan = (r.w || 6) / 2 + 2.6;
        addString(mx - nx * halfSpan, mz - nz * halfSpan, mx + nx * halfSpan, mz + nz * halfSpan, 7.4, 7);
        if (lanterns.length > 420) break;
      }
      if (lanterns.length > 420) break;
    }

    if (lanterns.length) {
      const lGeo = buildLanternGeo();
      const lMat = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.5, emissive: 0xff3b1f, emissiveIntensity: 0.32
      });
      this.lanternMat = lMat;
      const inst = new THREE.InstancedMesh(lGeo, lMat, lanterns.length);
      const dummy = new THREE.Object3D();
      lanterns.forEach(([x, y, z], idx) => {
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, (idx * 1.7) % 6.28, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      this.group.add(inst);
    }
    if (poleGeos.length) {
      const poleMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55 });
      const poles = new THREE.Mesh(mergeGeometries(poleGeos.map(g => g.index ? g.toNonIndexed() : g).map(g => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; }), false), poleMat);
      this.group.add(poles);
    }
    if (stringPts.length) {
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(stringPts, 3));
      this.group.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ color: 0x991b1b })));
    }

    // 2. 2027 Zodiac Goat festive statues + red carpets + festive banners at 4 landmark plazas
    const spots = [
      { poiId: 'p_gate_south', dx: 22, dz: 12, title: '羊年大吉', sub: '2027 丁未羊年 · 新春快乐' },
      { poiId: 'p_central_stage', dx: 0, dz: 0, title: '恭贺新禧', sub: '长隆新春游园会' },
      { poiId: 's_gate_south', dx: 0, dz: 0, title: '萌兽迎春', sub: '长隆野生动物世界新春快乐' },
      { poiId: 'c_main_hall', dx: 0, dz: 0, title: '福满马戏', sub: '新春大吉 · 阖家欢乐' }
    ];
    const findPoi = (id) => {
      // use mapData heroExclusions or compute from map? Look up via window global app POIs if available later; store lat/lon fallback
      return (window.__chimelongPOIMap && window.__chimelongPOIMap.get(id)) || null;
    };
    this.goatStatues = [];
    for (const sp of spots) {
      const poi = findPoi(sp.poiId);
      if (!poi) continue;
      const gx = poi.x + (sp.dx || 0), gz = poi.z + (sp.dz || 0);
      const g = this.modelLib.placeInstance('zodiac_goat', gx, gz, { yaw: 0.3, scale: 1.25, parent: this.group });
      if (g) this.goatStatues.push(g);
      // Red carpet disc under statue
      const carpet = new THREE.Mesh(new THREE.CircleGeometry(7.5, 32), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.85 }));
      carpet.rotation.x = -Math.PI / 2; carpet.position.set(gx, 0.22, gz);
      this.group.add(carpet);
      // Red festive banner arch behind/beside statue facing spawn
      const tex = makeBannerTexture(sp.title, sp.sub);
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 3.5),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
      );
      const bx = gx - 10, bz = gz - 8;
      board.position.set(bx, 9.5, bz);
      board.lookAt(poi.x, 9.5, poi.z);
      this.group.add(board);
      // Gold frame border box behind banner + two red pillars
      for (const s of [-6.6, 6.6]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 11, 12), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }));
        const off = new THREE.Vector3(s, -1.7, 0).applyQuaternion(board.quaternion);
        p.position.set(bx + off.x, 5.5, bz + off.z);
        this.group.add(p);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.4, roughness: 0.35 }));
        cap.position.set(bx + off.x, 11.2, bz + off.z);
        this.group.add(cap);
      }
    }

    // 3. Twinkling warm festive star lights on lanterns (subtle sparkle Points)
    if (lanterns.length) {
      const pos = new Float32Array(lanterns.length * 3);
      lanterns.forEach(([x, y, z], i) => { pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; });
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.lanternHaloMat = new THREE.PointsMaterial({
        size: 3.6, map: makeGlowSpriteTexture(), color: 0xff6b2b, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55
      });
      this.lanternHalos = new THREE.Points(pg, this.lanternHaloMat);
      this.group.add(this.lanternHalos);
    }
  }

  setEnabled(v) {
    this.enabled = v;
    this.group.visible = v;
  }

  _initFireworks() {
    this.fwGeo = new THREE.BufferGeometry();
    this.posArr = new Float32Array(this.maxSparks * 3);
    this.colArr = new Float32Array(this.maxSparks * 3);
    for (let i = 0; i < this.maxSparks; i++) { this.posArr[i * 3 + 1] = -2000; }
    this.fwGeo.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3).setUsage(THREE.DynamicDrawUsage));
    this.fwGeo.setAttribute('color', new THREE.BufferAttribute(this.colArr, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({
      size: 2.7, map: makeGlowSpriteTexture(), vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.fwPoints = new THREE.Points(this.fwGeo, mat);
    this.fwPoints.frustumCulled = false;
    this.scene.add(this.fwPoints);
  }

  startFireworks(durationSec = 30) {
    this.fireworksActive = Math.max(this.fireworksActive, durationSec);
    this.launchTimer = 0;
  }

  _spawnBurst(x, y, z, palette) {
    const palettes = [
      [[1.0, 0.25, 0.2], [1.0, 0.82, 0.25]],  // 红金
      [[1.0, 0.4, 0.7], [1.0, 0.88, 0.4]],    // 粉金
      [[0.25, 0.85, 1.0], [0.7, 0.4, 1.0]],   // 冰蓝紫
      [[0.3, 1.0, 0.45], [1.0, 0.9, 0.2]],    // 翠绿金
      [[1.0, 0.3, 0.2], [0.3, 0.7, 1.0], [1.0, 0.85, 0.2]] // 五彩牡丹
    ];
    const cols = palettes[Math.floor(Math.random() * palettes.length)];
    const count = 170 + Math.floor(Math.random() * 70);
    const ringStyle = Math.random() < 0.3; // 30% chance chrysanthemum ring shell
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= this.maxSparks) break;
      let vx, vy, vz;
      if (ringStyle) {
        // spherical shell burst uniform distribution
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - u * u), sp = 22 + Math.random() * 10;
        vx = r * Math.cos(th) * sp; vy = u * sp; vz = r * Math.sin(th) * sp;
      } else {
        vx = (Math.random() - 0.5) * 56; vy = (Math.random() - 0.3) * 56; vz = (Math.random() - 0.5) * 56;
      }
      const col = cols[i % cols.length];
      this.sparks.push({
        x, y, z, vx, vy, vz,
        life: 0, maxLife: 2.0 + Math.random() * 1.4,
        r: col[0], g: col[1], b: col[2],
        twinkle: Math.random() * 10
      });
    }
    this.onBoomSound();
  }

  _launchOne() {
    // Spawn in front of camera direction at visible sky area
    const camP = this.camera.position;
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 0.01) forward.set(0, 0, -1);
    forward.normalize();
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const lateral = (Math.random() - 0.5) * 170;
    const dist = 95 + Math.random() * 90;
    const bx = camP.x + forward.x * dist + right.x * lateral;
    const bz = camP.z + forward.z * dist + right.z * lateral;
    const by = 95 + Math.random() * 65 + (this.camera.position.y > 80 ? this.camera.position.y * 0.4 : 0);
    this._spawnBurst(bx, by, bz);
  }

  update(dt, elapsed, nightFactor = 0) {
    if (this.enabled && this.lanternMat) {
      this.lanternMat.emissiveIntensity = 0.25 + nightFactor * 0.85 + Math.sin(elapsed * 3) * 0.06;
      this.lanternHaloMat.opacity = nightFactor * (0.5 + Math.sin(elapsed * 4) * 0.08);
      this.lanternHalos.visible = nightFactor > 0.15;
    }

    // Fireworks show scheduling
    if (this.fireworksActive > 0) {
      this.fireworksActive -= dt;
      this.launchTimer -= dt;
      if (this.launchTimer <= 0) {
        const n = this.fireworksActive < 3 ? 6 : (2 + Math.floor(Math.random() * 2));
        for (let i = 0; i < n; i++) setTimeout(() => this._launchOne(), i * 140);
        this.launchTimer = this.fireworksActive < 3 ? 0.35 : (0.45 + Math.random() * 0.45);
      }
    }

    // Update particle pool
    const pos = this.posArr, col = this.colArr;
    let idx = 0;
    const drag = Math.pow(0.52, dt);
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dt;
      if (s.life >= s.maxLife) { this.sparks.splice(i, 1); continue; }
      s.vx *= drag; s.vy = s.vy * drag - 9.5 * dt; s.vz *= drag;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    }
    for (const s of this.sparks) {
      if (idx >= this.maxSparks) break;
      const u = s.life / s.maxLife;
      const fade = Math.pow(1 - u, 1.4) * (u > 0.6 ? (0.65 + 0.35 * Math.sin(s.life * 45 + s.twinkle)) : 1);
      pos[idx * 3] = s.x; pos[idx * 3 + 1] = s.y; pos[idx * 3 + 2] = s.z;
      col[idx * 3] = s.r * fade * 1.5; col[idx * 3 + 1] = s.g * fade * 1.5; col[idx * 3 + 2] = s.b * fade * 1.5;
      idx++;
    }
    for (let i = idx; i < this.maxSparks; i++) {
      col[i * 3] = 0; col[i * 3 + 1] = 0; col[i * 3 + 2] = 0;
    }
    this.fwGeo.attributes.position.needsUpdate = true;
    this.fwGeo.attributes.color.needsUpdate = true;
  }
}
