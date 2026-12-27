import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function makeSignTexture(title, subtitle, bg = '#162447', fg = '#ffd166') {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = fg; ctx.lineWidth = 10; ctx.strokeRect(14, 14, c.width - 28, c.height - 28);
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 76px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(title, c.width / 2, 98);
  ctx.fillStyle = '#ffffff'; ctx.font = '36px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(subtitle, c.width / 2, 188);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBoardTexture(title, lines, accent = '#16a34a') {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 640;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, 1024, 640);
  ctx.fillStyle = accent; ctx.fillRect(0, 0, 1024, 132);
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 58px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(title, 512, 68);
  ctx.fillStyle = '#1e293b'; ctx.textAlign = 'left';
  ctx.font = '40px "PingFang SC", "Microsoft YaHei", sans-serif';
  lines.forEach((ln, i) => ctx.fillText(ln, 54, 212 + i * 76));
  ctx.fillStyle = accent; ctx.fillRect(54, 590, 916, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addMergedBoxes(group, specs, colorHex, opts = {}) {
  const geos = specs.map(([x, y, z, sx, sy, sz]) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    g.translate(x, y, z);
    return g.toNonIndexed();
  });
  const m = new THREE.Mesh(mergeGeometries(geos, false), new THREE.MeshStandardMaterial({ color: colorHex, roughness: opts.roughness ?? 0.7, metalness: opts.metalness ?? 0 }));
  m.castShadow = opts.cast ?? false;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

export class Interiors {
  constructor(scene, nav, modelLib, pois, poiMap, player) {
    this.scene = scene;
    this.nav = nav;
    this.modelLib = modelLib;
    this.rooms = [];
    this.indoorPois = [];
    this.group = new THREE.Group();
    scene.add(this.group);
    this._activePandaMeshes = [];
    this._time = 0;
    this._lastScreenDraw = -1;

    this.defs = [
      {
        key: 'cinema4d', id: 'in_4d_cinema_hall', name: '星际 4D 影院体验馆', icon: '🚀',
        park: 'paradise', category: 'landmark', color: '#38bdf8',
        title: '星际 4D 影院', subtitle: 'STAR INTERSTELLAR 4D CINEMA · 太空历险正在热映',
        bg: '#0f172a', fg: '#38bdf8',
        anchors: [['p_4d_cinema', 0, 55], ['p_stellar_war', 45, -30]],
        description: '可步行进入的星际主题 4D 影院体验馆！室内有超宽动态太空银幕、两排红色动感座椅与蓝色星空顶灯带。带孩子坐下来看火箭穿越星际，了解 4D 影院的风、水雾与座椅动感原理。',
        narration: '欢迎走进星际四维影院体验馆！抬头看头顶的星空顶灯，正前方的大银幕上火箭正在星际间穿梭。长隆的 4D 影院会通过立体眼镜、环境风和水雾特效，让观众仿佛真的飞在宇宙里。'
      },
      {
        key: 'scitech', id: 'in_stellar_tech_hall', name: '星际探索科技馆', icon: '🛸',
        park: 'paradise', category: 'landmark', color: '#a855f7',
        title: '星际探索科技馆', subtitle: 'HOLOGRAPHIC PLANET & SPACE LAB · 全息星球互动展厅',
        bg: '#1e1b4b', fg: '#c084fc',
        anchors: [['p_stellar_war', -40, 40], ['p_4d_cinema', 50, 40]],
        description: '可自由走进来的太空科技馆：中央全息控制台上方悬浮着一颗缓缓自转的全息地球与行星环，四周有发光控制按钮、宇航服展台与太空知识展板。适合给小朋友讲太阳系和失重小知识。',
        narration: '这里是星际探索科技馆。展厅中央的全息投影台上悬浮着一颗蓝色星球，按下控制台旁边的彩色发光按钮，就能想象宇航员是如何在太空站里工作的。地球自转一圈大约是二十四小时哦！'
      },
      {
        key: 'panda_museum', id: 'in_panda_museum_hall', name: '熊猫科普文化馆', icon: '🐼',
        park: 'safari', category: 'animal', color: '#22c55e',
        title: '熊猫科普文化馆', subtitle: 'GIANT PANDA SCIENCE MUSEUM · 萌帅酷三胞胎的家',
        bg: '#14532d', fg: '#86efac',
        anchors: [['s_panda_land', 38, 32], ['s_panda_land', -35, 40]],
        description: '走进室内看活宝大熊猫！馆内有室内竹林庭院、几只慢慢散步打滚的圆润大熊猫、玻璃竹笋展柜和三块趣味科普展板——告诉孩子全球闻名的熊猫三胞胎「萌帅酷」就出生在长隆。',
        narration: '欢迎来到熊猫科普文化馆！全球唯一的大熊猫三胞胎萌帅酷，是在 2014 年 7 月 29 日出生在长隆的。大熊猫宝宝刚出生的时候只有一百多克，还是粉粉的颜色，长大以后每天要吃掉二三十公斤竹子呢！'
      },
      {
        key: 'dino_museum', id: 'in_dino_fossil_hall', name: '恐龙化石博物馆', icon: '🦕',
        park: 'safari', category: 'landmark', color: '#d97706',
        title: '恐龙化石博物馆', subtitle: 'JURASSIC FOSSIL EXHIBITION · 重返侏罗纪',
        bg: '#3f2a14', fg: '#fcd34d',
        anchors: [['s_jurassic', 55, 48], ['s_jurassic', -45, 60]],
        description: '可步入的侏罗纪化石展厅：中央高台陈列一具拼装复原的巨型兽脚类恐龙骨架（弯曲脊椎、一排肋骨、头骨利齿与长尾），四周玻璃罩内展示发光恐龙蛋与古生物化石，配射灯与恐龙科普展板。',
        narration: '看，展厅正中央是一具巨大的恐龙骨架复原模型！别看恐龙个头大，它们生活的中生代距离今天已经有六千五百万年以上了。旁边玻璃柜里圆圆的是恐龙蛋化石模型，一起找找看有几颗吧。'
      }
    ];

    this._locateAll(modelLib, player);
  }

  localToWorldFor(room, lx, lz) {
    const cos = Math.cos(room.yaw), sin = Math.sin(room.yaw);
    return [room.x + lx * cos + lz * sin, room.z - lx * sin + lz * cos];
  }

  _locateAll(modelLib, player) {
    const placed = [];
    for (const def of this.defs) {
      let found = null;
      found = null;
      anchorLoop:
      for (const [poiId, ox, oz] of def.anchors) {
        const poi = this._findPoi(poiId);
        if (!poi) continue;
        const ax = poi.mx + ox, az = poi.mz + oz;
        for (let r = 0; r <= 170; r += 10) {
          const steps = r === 0 ? 1 : Math.max(8, Math.round(r * 0.5));
          for (let s = 0; s < steps; s++) {
            const a = (s / steps) * Math.PI * 2 + r * 0.13;
            for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.4, -0.4]) {
              const cx = ax + Math.cos(a) * r, cz = az + Math.sin(a) * r;
              if (placed.some(o => Math.hypot(o.x - cx, o.z - cz) < 65)) continue;
              if (!this._rectAreaClear(cx, cz, yaw)) continue;
              found = { x: cx, z: cz, yaw };
              break anchorLoop;
            }
          }
        }
      }
      if (!found) found = { x: this.defs.indexOf(def) * 80 + 250, z: 520, yaw: 0 };
      const room = { ...def, x: found.x, z: found.z, yaw: found.yaw };
      room.localToWorld = (lx, lz) => this.localToWorldFor(room, lx, lz);
      placed.push(room);
      this.rooms.push(room);
    }

    // Register clear zones AFTER searching all footprints on the raw nav grid
    for (const room of this.rooms) {
      const addZone = (lx, lz, hw, hd) => {
        const [wx, wz] = room.localToWorld(lx, lz);
        this.nav.addClearZone({ x: wx, z: wz, hw, hd, cos: Math.cos(room.yaw), sin: Math.sin(room.yaw) });
      };
      addZone(0, 0, 10.5, 10.1);
      addZone(0, 10.5, 2.35, 1.6);

      // Wall box colliders (local centers)
      const walls = [
        [-10.8, 0, 0.2, 10.5],
        [10.8, 0, 0.2, 10.5],
        [0, -10.3, 11.1, 0.2],
        [-6.75, 10.3, 4.25, 0.2],
        [6.75, 10.3, 4.25, 0.2]
      ];
      for (const [lx, lz, hw, hd] of walls) {
        const [wx, wz] = room.localToWorld(lx, lz);
        player.addBoxCollider({ x: wx, z: wz, hw, hd, cos: Math.cos(room.yaw), sin: Math.sin(room.yaw) });
      }
    }
  }

  _findPoi(id) {
    // assigned by init hook before _locateAll? fallback via scene userData or global map
    if (this._poiMapRef) return this._poiMapRef.get(id);
    if (typeof window !== 'undefined' && window.__chimelongPOIMap) return window.__chimelongPOIMap.get(id);
    return null;
  }

  _rectAreaClear(cx, cz, yaw) {
    // Room half extents + margin, local coords to world
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    for (let lx = -12; lx <= 12; lx += 4) {
      for (let lz = -11; lz <= 11; lz += 4.4) {
        const wx = cx + lx * cos + lz * sin, wz = cz - lx * sin + lz * cos;
        if (!this.nav.isWalkable(wx, wz, 0)) return false;
      }
    }
    // Door approach outside (z = 13, 16)
    for (const lz of [12, 15, 18]) {
      const wx = cx + lz * sin, wz = cz + lz * cos;
      if (!this.nav.isWalkable(wx, wz, 0)) return false;
    }
    for (const c of this.modelLib.colliders) {
      const dx = c.x - cx, dz = c.z - cz;
      if (dx * dx + dz * dz < (c.r + 17.5) * (c.r + 17.5)) return false;
    }
    return true;
  }

  build(modelLib, pois, poiMap) {
    this._poiMapRef = poiMap;
    for (const room of this.rooms) {
      const g = new THREE.Group();
      g.position.set(room.x, 0, room.z);
      g.rotation.y = room.yaw;
      this.group.add(g);
      room.group = g;

      // Shell: floor, ceiling (no shadow cast), walls with 5m front doorway
      const floor = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.16, 21.2), new THREE.MeshStandardMaterial({ color: room.key === 'panda_museum' ? 0xd9b382 : 0x334155, roughness: 0.65 }));
      floor.position.set(0, 0.06, 0);
      floor.receiveShadow = true;
      g.add(floor);

      const ceil = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.25, 21.2), new THREE.MeshStandardMaterial({ color: room.key === 'panda_museum' ? 0xf1f5f9 : 0x0f172a, roughness: 0.9 }));
      ceil.position.set(0, 7.6, 0);
      g.add(ceil);

      const wallColor = room.key === 'panda_museum' ? 0xe2e8f0 : (room.key === 'dino_museum' ? 0x4a3525 : 0x1e293b);
      addMergedBoxes(g, [
        [-10.8, 3.75, 0, 0.4, 7.5, 21],
        [10.8, 3.75, 0, 0.4, 7.5, 21],
        [0, 3.75, -10.3, 22, 7.5, 0.4],
        [-6.75, 3.75, 10.3, 8.5, 7.5, 0.4],
        [6.75, 3.75, 10.3, 8.5, 7.5, 0.4],
        [0, 6.05, 10.3, 5.0, 2.9, 0.4]
      ], wallColor, { cast: false });

      // Door frame accent & exterior + interior signboards
      const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture(room.title, room.subtitle, room.bg, room.fg) });
      const signFront = new THREE.Mesh(new THREE.PlaneGeometry(11, 2.75), signMat);
      signFront.position.set(0, 6.05, 10.55);
      g.add(signFront);
      const signIn = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), signMat);
      signIn.position.set(0, 6.05, 10.08);
      signIn.rotation.y = Math.PI;
      g.add(signIn);

      // Blue/warm entrance trim lights
      const trimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(room.color) });
      for (const sx of [-2.6, 2.6]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.6, 0.18), trimMat);
        strip.position.set(sx, 2.3, 10.52);
        g.add(strip);
      }
      // Welcome mat at doorway
      const mat = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.04, 3.0), new THREE.MeshStandardMaterial({ color: room.color, roughness: 0.9 }));
      mat.position.set(0, 0.15, 10.4);
      g.add(mat);

      // Interior warm lighting (ceiling lights)
      const pl = new THREE.PointLight(0xfff1d6, 175, 38, 1.45);
      pl.position.set(0, 6.3, 1.5);
      g.add(pl);
      const pl2 = new THREE.PointLight(new THREE.Color(room.color), 90, 30, 1.6);
      pl2.position.set(0, 6.2, -6);
      g.add(pl2);

      // Ceiling light panels
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
      const lamps = [];
      for (const lx of [-6, 0, 6]) for (const lz of [-5, 2, 7]) lamps.push([lx, 7.44, lz, 2.2, 0.05, 0.9]);
      addMergedBoxes(g, lamps, 0xffffff, { cast: false }).material = lampMat;

      if (room.key === 'cinema4d') this._buildCinema(room, g);
      else if (room.key === 'scitech') this._buildScitech(room, g);
      else if (room.key === 'panda_museum') this._buildPandaMuseum(room, g, modelLib);
      else if (room.key === 'dino_museum') this._buildDinoMuseum(room, g);

      // Create POI at doorway approach (outside door, facing room)
      const [px, pz] = room.localToWorld(0, 14.5);
      const [tx, tz] = room.localToWorld(0, 0);
      const poi = {
        id: room.id, name: room.name, category: room.category, park: room.park,
        zone: room.title, x: px, z: pz, mx: tx, mz: tz,
        spawn: [px, pz], status: 'open', statusLabel: '开放中 · 可入馆',
        approx: false, indoor: true, indoorKey: room.key,
        openHours: '10:00–20:00（室内全天开放体验）',
        heightLimit: '无身高限制（室内展馆自由参观）',
        description: room.description,
        tips: ['点击「走进室内参观」可直接进入馆内自由走动', '也可以在大地图上点选该馆，沿步道走到大门再推门而入', '从房间正前方 5 米宽大门洞随时走回室外'],
        tags: ['室内展馆', '雨天备选', '亲子科普', '可进入'],
        photos: [{ src: `assets/photos/interior_${room.key}.jpg`, kind: '馆内实拍照' }],
        photoKind: '馆内实拍照',
        narrationText: room.narration,
        url: ''
      };
      pois.push(poi);
      poiMap.set(poi.id, poi);
      this.indoorPois.push(poi);
      room.poi = poi;
    }
  }

  _buildCinema(room, g) {
    // Big curved-look cinema screen on canvas (animated in update)
    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 1024; this.screenCanvas.height = 448;
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(17.5, 5.9), new THREE.MeshBasicMaterial({ map: this.screenTex }));
    screen.position.set(0, 4.35, -9.6);
    g.add(screen);
    // Screen frame
    addMergedBoxes(g, [[0, 7.34, -9.65, 18.2, 0.24, 0.3], [0, 1.36, -9.65, 18.2, 0.22, 0.3]], 0x111827);

    // Two curved arcs of red cinema seats facing -Z (toward screen)
    const seats = [], bases = [];
    for (const rz of [-1.2, 2.2, 5.4]) {
      for (let lx = -7.5; lx <= 7.5; lx += 1.5) {
        if (Math.abs(lx) < 1.1) continue; // center aisle
        seats.push([lx, 0.95, rz, 1.1, 1.1, 0.25]);
        bases.push([lx, 0.42, rz + 0.42, 1.1, 0.3, 1.05]);
      }
    }
    addMergedBoxes(g, bases, 0xb91c1c, { roughness: 0.85 });
    addMergedBoxes(g, seats, 0x991b1b, { roughness: 0.85 });
    // Blue neon aisle strips & star ceiling dots
    const stripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    for (const lx of [-1.15, 1.15, -9.8, 9.8]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 16), stripMat);
      s.position.set(lx, 0.17, -0.5);
      g.add(s);
    }
    const starGeo = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < 140; i++) pts.push((Math.random() - 0.5) * 20, 7.44, (Math.random() - 0.5) * 19);
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xe0f2fe, size: 0.12 })));
    // Side poster boards
    const posterMat = new THREE.MeshBasicMaterial({ map: makeBoardTexture('4D 特效揭秘', ['立体眼镜：双画面合成三维景深', '环境风：飞机掠过时的迎面气流', '水雾喷洒：瀑布与浪花扑面而来', '动感座椅：上下俯仰与震动反馈'], '#0284c7') });
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3.25), posterMat);
      b.position.set(sx * 10.55, 3.4, -2);
      b.rotation.y = -sx * Math.PI / 2;
      g.add(b);
    }
  }

  _drawCinemaScreen(t) {
    const ctx = this.screenCanvas.getContext('2d');
    const W = 1024, H = 448;
    const grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#050816'); grd.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
    // stars scrolling
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 110; i++) {
      const sx = ((i * 97.3 - t * (60 + (i % 5) * 35)) % W + W) % W;
      const sy = (i * 53.7) % (H - 50);
      const r = 1 + (i % 3);
      ctx.fillRect(sx, sy, r * 2, r);
    }
    // Ringed planet
    const px = 780 + Math.sin(t * 0.25) * 30, py = 130;
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath(); ctx.arc(px, py, 58, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.ellipse(px, py, 105, 24, -0.35, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath(); ctx.arc(px, py, 58, 0, Math.PI); ctx.fill();
    // Spaceship flying across
    const rx = ((t * 230) % (W + 360)) - 180;
    const ry = 235 + Math.sin(t * 3.2) * 26;
    ctx.save();
    ctx.translate(rx, ry);
    // flame
    ctx.fillStyle = Math.sin(t * 40) > 0 ? '#fb923c' : '#fde047';
    ctx.beginPath(); ctx.moveTo(-55, -12); ctx.lineTo(-135 - Math.random() * 30, 0); ctx.lineTo(-55, 12); ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.moveTo(70, 0); ctx.quadraticCurveTo(10, -38, -60, -22); ctx.lineTo(-60, 22); ctx.quadraticCurveTo(10, 38, 70, 0); ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.moveTo(-25, -22); ctx.lineTo(-58, -52); ctx.lineTo(-60, -18); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-25, 22); ctx.lineTo(-58, 52); ctx.lineTo(-60, 18); ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath(); ctx.arc(22, -4, 14, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Subtitle bar
    ctx.fillStyle = 'rgba(15,23,42,0.85)'; ctx.fillRect(0, H - 52, W, 52);
    ctx.fillStyle = '#7dd3fc'; ctx.textAlign = 'center'; ctx.font = 'bold 30px "PingFang SC", sans-serif';
    ctx.fillText('🚀 长隆星际穿越 · 4D 动感影院正在上映', W / 2, H - 18);
    this.screenTex.needsUpdate = true;
  }

  _buildScitech(room, g) {
    // Central console + glowing buttons
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 1.25, 24), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.3 }));
    base.position.set(0, 0.7, -1);
    g.add(base);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.62, 0.09, 8, 40), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
    ring.rotation.x = Math.PI / 2; ring.position.set(0, 1.35, -1);
    g.add(ring);
    const btnColors = [0xef4444, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7];
    const btns = new THREE.Group();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.28), new THREE.MeshBasicMaterial({ color: btnColors[i % btnColors.length] }));
      b.position.set(Math.cos(a) * 2.95, 1.28, -1 + Math.sin(a) * 2.95);
      btns.add(b);
    }
    g.add(btns);

    // Floating holographic planet + orbits
    this.holoGroup = new THREE.Group();
    this.holoGroup.position.set(0, 3.7, -1);
    const earth = new THREE.Mesh(new THREE.SphereGeometry(1.55, 32, 24), new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x0ea5e9, emissiveIntensity: 0.55, roughness: 0.35 }));
    this.holoGroup.add(earth);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const land = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x16a34a, emissiveIntensity: 0.4 }));
      land.position.set(Math.cos(a) * 1.42, Math.sin(i * 2.1) * 0.95, Math.sin(a) * 1.42);
      land.scale.set(1, 0.7, 0.45);
      land.lookAt(0, 0, 0);
      earth.add(land);
    }
    for (const [r, col, tilt] of [[2.35, 0x67e8f9, 0.4], [3.05, 0xc084fc, -0.5], [3.8, 0xf0abfc, 0.9]]) {
      const tor = new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 8, 64), new THREE.MeshBasicMaterial({ color: col }));
      tor.rotation.x = Math.PI / 2 + tilt;
      this.holoGroup.add(tor);
    }
    g.add(this.holoGroup);

    // Astronaut display pods around sides
    for (const sx of [-8.2, 8.2]) {
      for (const sz of [-6, -0.5, 5]) {
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.2, 0.9, 16), new THREE.MeshStandardMaterial({ color: 0x334155 }));
        ped.position.set(sx, 0.55, sz); g.add(ped);
        const torso = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.2, 0.65), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));
        torso.position.set(sx, 1.6, sz); g.add(torso);
        const helm = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.3, roughness: 0.2 }));
        helm.position.set(sx, 2.55, sz); g.add(helm);
        const visor = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 10), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, metalness: 0.85, roughness: 0.1, emissive: 0x0369a1, emissiveIntensity: 0.35 }));
        visor.position.set(sx * 0.955, 2.55, sz); g.add(visor);
      }
    }
    const boardMat = new THREE.MeshBasicMaterial({ map: makeBoardTexture('太空探索小课堂', ['地球自转：约 24 小时一圈', '月球距离地球约 38.4 万公里', '太空失重时，水滴会飘成圆球', '宇航员在舱外靠无线电通话'], '#7c3aed') });
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.4), boardMat);
      b.position.set(sx * 10.55, 3.5, -3);
      b.rotation.y = -sx * Math.PI / 2;
      g.add(b);
    }
  }

  _buildPandaMuseum(room, g, modelLib) {
    // Indoor bamboo garden corner + wooden fence
    const soil = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.2, 9), new THREE.MeshStandardMaterial({ color: 0x5c432c, roughness: 1 }));
    soil.position.set(-6.4, 0.18, -4.5); g.add(soil);
    const stalks = [];
    for (let i = 0; i < 22; i++) {
      const bx = -9.2 + (i % 5) * 1.35 + (Math.random() - 0.5) * 0.4;
      const bz = -8.4 + Math.floor(i / 5) * 1.9 + (Math.random() - 0.5) * 0.4;
      const h = 4.2 + (i % 4) * 0.55;
      stalks.push([bx, h / 2 + 0.2, bz, 0.13, h, 0.13]);
    }
    addMergedBoxes(g, stalks, 0x65a30d, { roughness: 0.6 });
    // Leaf clusters
    const leafGeos = [];
    for (let i = 0; i < 26; i++) {
      const s = new THREE.SphereGeometry(0.85, 8, 6);
      s.scale(1.3, 0.45, 1.1);
      s.translate(-8.8 + (i % 5) * 1.3, 3.6 + (i % 3) * 0.8, -8 + Math.floor(i / 5) * 1.5);
      leafGeos.push(s.toNonIndexed());
    }
    g.add(new THREE.Mesh(mergeGeometries(leafGeos, false), new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.8 })));
    addMergedBoxes(g, [[-6.4, 0.6, 0.05, 7.6, 0.12, 0.12], [-2.65, 0.6, -4.5, 0.12, 0.12, 9.1]], 0x92400e);

    // 3 living pandas strolling inside the hall
    this._pandaWalkers = [];
    for (let i = 0; i < 3; i++) {
      const inst = modelLib.instantiate('panda');
      if (!inst) continue;
      inst.scale.setScalar(0.92);
      g.add(inst);
      this._pandaWalkers.push({ obj: inst, phase: i * 2.1, cx: 2.5, cz: -3.5, rx: 4.2 - i * 0.7, rz: 4.8 - i * 0.6 });
    }

    // Glass display cases with bamboo shoots
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.28, roughness: 0.1 });
    for (const [cx, cz] of [[7.5, -5.5], [7.5, 0.5]]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.95, 2.2), new THREE.MeshStandardMaterial({ color: 0x78350f }));
      base.position.set(cx, 0.55, cz); g.add(base);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.5, 2.1), glassMat);
      glass.position.set(cx, 1.75, cz); g.add(glass);
      for (let k = 0; k < 4; k++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.85, 10), new THREE.MeshStandardMaterial({ color: k % 2 ? 0xa16207 : 0x84cc16 }));
        cone.position.set(cx - 0.5 + (k % 2) * 1, 1.42, cz - 0.5 + Math.floor(k / 2) * 1);
        g.add(cone);
      }
    }

    // 3 knowledge boards on walls
    const boards = [
      ['大熊猫冷知识', ['每天要吃 12–38 公斤竹子', '最爱箭竹、方竹和竹笋', '一天要睡 10–16 个小时', '性格温和，消化竹子靠肠道菌群'], '#16a34a', [-10.55, 3.5, 3.5], Math.PI / 2],
      ['萌帅酷三胞胎', ['2014 年 7 月 29 日出生于长隆', '全球唯一存活大熊猫三胞胎', '大哥萌萌、二哥帅帅、弟弟酷酷', '宝宝刚出生时只有约 100 克'], '#ea580c', [10.55, 3.5, -3], -Math.PI / 2],
      ['保护大熊猫', ['野生大熊猫主要生活在四川陕西甘肃', '黑白色有助于在竹林里隐蔽', '大熊猫属于熊科，不是猫科哦', '爱护动物，不投喂自带食物'], '#0284c7', [10.55, 3.5, 4.5], -Math.PI / 2]
    ];
    for (const [title, lines, accent, pos, ry] of boards) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.38), new THREE.MeshBasicMaterial({ map: makeBoardTexture(title, lines, accent) }));
      b.position.set(...pos); b.rotation.y = ry;
      g.add(b);
    }
  }

  _buildDinoMuseum(room, g) {
    // Central platform
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.6, 0.65, 36), new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.7 }));
    plat.scale.set(1, 1, 1.28);
    plat.position.set(0, 0.45, -1.2);
    g.add(plat);

    // Bone-white T-rex skeleton from tubes/boxes merged
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.55 });
    const geos = [];
    const pushGeo = (geo) => geos.push(geo.index ? geo.toNonIndexed() : geo);
    const boneSeg = (a, b, r1, r2) => {
      const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
      const len = va.distanceTo(vb);
      const cg = new THREE.CylinderGeometry(r2, r1, len, 8);
      const mid = va.clone().add(vb).multiplyScalar(0.5);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
      cg.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
      pushGeo(cg);
    };
    // Spine curve from tail tip (z=+8) through hips (z=0) to neck (z=-4.5) & skull
    const spinePts = [
      [0, 1.5, 8.5], [0, 2.4, 6.5], [0, 3.3, 4.5], [0, 4.0, 2.3], [0, 4.3, 0.2], [0, 4.45, -1.8], [0, 4.9, -3.4], [0, 5.35, -4.4]
    ];
    for (let i = 1; i < spinePts.length; i++) boneSeg(spinePts[i - 1], spinePts[i], 0.11 + i * 0.012, 0.12 + i * 0.012);
    // Ribs
    for (let i = 0; i < 8; i++) {
      const z = 0.9 - i * 0.52, yTop = 4.25 + i * 0.04, w = 1.15 - Math.abs(i - 3) * 0.1;
      const tor = new THREE.TorusGeometry(w, 0.06, 6, 14, Math.PI * 1.15);
      tor.rotateZ(Math.PI * 0.925);
      tor.rotateY(Math.PI / 2);
      tor.translate(0, yTop - w * 0.72, z);
      pushGeo(tor);
    }
    // Skull + jaw + teeth
    const skull = new THREE.BoxGeometry(0.95, 0.85, 1.55);
    skull.translate(0, 5.42, -5.15); pushGeo(skull);
    const snout = new THREE.BoxGeometry(0.68, 0.52, 1.1);
    snout.translate(0, 5.26, -6.2); pushGeo(snout);
    const jaw = new THREE.BoxGeometry(0.62, 0.2, 1.9);
    jaw.rotateX(0.22); jaw.translate(0, 4.8, -5.7); pushGeo(jaw);
    for (let i = 0; i < 8; i++) {
      for (const sx of [-0.28, 0.28]) {
        const tooth = new THREE.ConeGeometry(0.05, 0.22, 5);
        tooth.rotateX(Math.PI);
        tooth.translate(sx, 5.02, -5.2 - i * 0.2);
        pushGeo(tooth);
      }
    }
    // Legs & arms & support pole
    for (const sx of [-0.85, 0.85]) {
      boneSeg([sx * 0.8, 4.1, 0.4], [sx * 1.25, 2.3, 1.0], 0.18, 0.14);
      boneSeg([sx * 1.25, 2.3, 1.0], [sx * 1.15, 0.85, 0.2], 0.13, 0.1);
      boneSeg([sx * 1.15, 0.85, 0.2], [sx * 1.15, 0.85, -0.65], 0.1, 0.08);
      boneSeg([sx * 0.6, 4.3, -2.5], [sx * 0.95, 3.45, -3.0], 0.06, 0.045);
      boneSeg([sx * 0.95, 3.45, -3.0], [sx * 0.85, 3.05, -3.35], 0.045, 0.03);
    }
    boneSeg([0, 0.8, 0.5], [0, 4.1, 0.3], 0.07, 0.07);
    const skel = new THREE.Mesh(mergeGeometries(geos, false), boneMat);
    skel.position.set(0, -0.05, -1.2);
    skel.castShadow = true;
    g.add(skel);

    // 4 glass display cases with glowing dinosaur eggs
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.25, roughness: 0.08 });
    for (const [cx, cz] of [[-7.8, -6.2], [7.8, -6.2], [-7.8, 4.5], [7.8, 4.5]]) {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.95, 2.3), new THREE.MeshStandardMaterial({ color: 0x57534e }));
      ped.position.set(cx, 0.55, cz); g.add(ped);
      const gl = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.6, 2.15), glassMat);
      gl.position.set(cx, 1.8, cz); g.add(gl);
      for (let e = 0; e < 3; e++) {
        const egg = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.3, roughness: 0.5 }));
        egg.scale.set(1, 1.28, 1);
        egg.position.set(cx - 0.55 + e * 0.55, 1.38, cz + (e % 2 ? 0.25 : -0.2));
        g.add(egg);
      }
    }
    const boardMat = new THREE.MeshBasicMaterial({ map: makeBoardTexture('重返侏罗纪', ['霸王龙：白垩纪顶级掠食者', '身长可达 12 米，咬合力惊人', '恐龙骨骼化石在地层中形成', '鸟类是兽脚类恐龙的近亲'], '#b45309') });
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.38), boardMat);
      b.position.set(sx * 10.55, 3.5, -0.5);
      b.rotation.y = -sx * Math.PI / 2;
      g.add(b);
    }
  }

  findRoomAt(x, z) {
    for (const r of this.rooms) {
      const dx = x - r.x, dz = z - r.z;
      const cos = Math.cos(r.yaw), sin = Math.sin(r.yaw);
      const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
      if (Math.abs(lx) < 10.5 && Math.abs(lz) < 10.1) return r;
    }
    return null;
  }

  update(dt, t) {
    if (this.screenCanvas && t - this._lastScreenDraw > 0.09) {
      this._lastScreenDraw = t;
      this._drawCinemaScreen(t);
    }
    if (this.holoGroup) {
      this.holoGroup.rotation.y = t * 0.32;
      this.holoGroup.position.y = 3.7 + Math.sin(t * 1.2) * 0.16;
    }
    if (this._pandaWalkers) {
      for (const pw of this._pandaWalkers) {
        const u = t * 0.22 + pw.phase;
        const lx = pw.cx + Math.cos(u) * pw.rx, lz = pw.cz + Math.sin(u) * pw.rz;
        const dx = -Math.sin(u) * pw.rx, dz = Math.cos(u) * pw.rz;
        pw.obj.position.set(lx, 0.1, lz);
        pw.obj.rotation.y = Math.atan2(dx, dz);
      }
    }
  }
}
