import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../utils.js';

function makeGrassTexture() {
  // Brighter, higher-detail neutral grass blade sheet designed to multiply with meadow vertex colors
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#eef5e6';
  ctx.fillRect(0, 0, 512, 512);
  const rng = mulberry32(77);
  for (let i = 0; i < 9000; i++) {
    const x = rng() * 512, y = rng() * 512, r = 1 + rng() * 5;
    const v = 195 + Math.floor(rng() * 45);
    ctx.fillStyle = `rgba(${v - 14}, ${v}, ${v - 26}, 0.22)`;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // Fine grass blade strokes (visible from ground level, mip-averaged cleanly from air)
  for (let i = 0; i < 9000; i++) {
    const x = rng() * 512, y = rng() * 512, len = 3 + rng() * 6;
    ctx.strokeStyle = rng() < 0.5 ? 'rgba(150, 175, 130, 0.28)' : 'rgba(255, 255, 245, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rng() - 0.5) * 3, y - len); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2200, 2200);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeAsphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6b737e'; ctx.fillRect(0, 0, 256, 256);
  const rng = mulberry32(321);
  for (let i = 0; i < 7000; i++) {
    const v = 86 + Math.floor(rng() * 56);
    ctx.fillStyle = `rgba(${v},${v + 3},${v + 8},0.42)`;
    ctx.fillRect(rng() * 256, rng() * 256, 1.4, 1.4);
  }
  // Subtle tire-polished tracks
  for (const ux of [62, 194]) {
    const g = ctx.createLinearGradient(ux - 22, 0, ux + 22, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.06)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(ux - 22, 0, 44, 256);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makePaverTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#b9a688'; ctx.fillRect(0, 0, 256, 256);
  const rng = mulberry32(654);
  const pal = ['#eadbc2', '#e5d2b6', '#efe1ca', '#e2ceb0', '#ebdcc4'];
  const bw = 64, bh = 32;
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * (bw / 2);
    for (let col = -1; col < 5; col++) {
      const x = col * bw + off, y = row * bh;
      ctx.fillStyle = pal[Math.floor(rng() * pal.length)];
      ctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      ctx.fillStyle = 'rgba(120,100,75,0.08)';
      ctx.fillRect(x + 2, y + bh - 6, bw - 4, 4);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSlabTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9aa1ab'; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#7c838e'; ctx.lineWidth = 3;
  ctx.strokeRect(1, 1, 126, 126); ctx.strokeRect(129, 1, 126, 126);
  ctx.strokeRect(1, 129, 126, 126); ctx.strokeRect(129, 129, 126, 126);
  const rng = mulberry32(99);
  for (let i = 0; i < 3500; i++) {
    ctx.fillStyle = `rgba(60,70,80,${0.05 + rng() * 0.08})`;
    ctx.fillRect(rng() * 256, rng() * 256, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeGrassBumpTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 256, 256);
  const rng = mulberry32(4242);
  for (let i = 0; i < 9000; i++) {
    const g = Math.floor(90 + rng() * 90);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(rng() * 256, rng() * 256, 1.2, 2 + rng() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2200, 2200);
  return t;
}

function makeWaterNormalTexture() {
  const S = 256;
  const h = (x, y) => {
    const a = (x / S) * Math.PI * 2, b = (y / S) * Math.PI * 2;
    return Math.sin(a * 6 + Math.sin(b * 3) * 1.4) * 0.45 + Math.cos(b * 8 + Math.sin(a * 5)) * 0.32 + Math.sin((a + b) * 11) * 0.16;
  };
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * 2.2;
      const dy = (h(x, y + 1) - h(x, y - 1)) * 2.2;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * S + x) * 4;
      img.data[i] = Math.round((-dx / len * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((-dy / len * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.06, 0.06);
  return t;
}

function makeWindowTextures() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 256);
  // subtle wall shading & windows
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = '#8fa4b8';
      ctx.fillRect(x * 64 + 14, y * 64 + 16, 34, 38);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(x * 64 + 14, y * 64 + 16, 34, 5);
    }
  }
  const mapTex = new THREE.CanvasTexture(c);
  mapTex.wrapS = mapTex.wrapT = THREE.RepeatWrapping;
  mapTex.repeat.set(0.16, 0.16);
  mapTex.colorSpace = THREE.SRGBColorSpace;
  mapTex.anisotropy = 4;

  const e = document.createElement('canvas');
  e.width = 256; e.height = 256;
  const ec = e.getContext('2d');
  ec.fillStyle = '#000000';
  ec.fillRect(0, 0, 256, 256);
  const rng = mulberry32(9);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const lit = rng() < 0.55;
      if (lit) {
        ec.fillStyle = rng() < 0.7 ? '#ffd88a' : '#cfe8ff';
        ec.fillRect(x * 64 + 15, y * 64 + 17, 32, 36);
      }
    }
  }
  const emTex = new THREE.CanvasTexture(e);
  emTex.wrapS = emTex.wrapT = THREE.RepeatWrapping;
  emTex.repeat.set(0.16, 0.16);
  emTex.colorSpace = THREE.SRGBColorSpace;
  return { mapTex, emTex };
}

function makeWaterTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#58b7d8';
  ctx.fillRect(0, 0, 256, 256);
  const rng = mulberry32(123);
  for (let i = 0; i < 220; i++) {
    ctx.strokeStyle = `rgba(205, 245, 255, ${0.08 + rng() * 0.18})`;
    ctx.lineWidth = 1 + rng() * 2;
    ctx.beginPath();
    const x = rng() * 256, y = rng() * 256;
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 12, y - 6, x + 26, y + 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.045, 0.045);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function shapeFromRing(pts) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
  shape.closePath();
  return shape;
}

function flatPolygonGeo(pts, y = 0) {
  const shape = shapeFromRing(pts);
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y, 0);
  const uv = geo.attributes.uv;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 6.5, uv.getY(i) / 6.5);
  return geo;
}

function ribbonGeo(pts, width, y, tileLen = 10) {
  if (pts.length < 2) return null;
  const verts = [];
  const uvs = [];
  const indices = [];
  const hw = width / 2;
  let cumLen = 0;
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[Math.min(pts.length - 1, i + 1)];
    let dx = p1[0] - p0[0], dz = p1[1] - p0[1];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    // perpendicular in XZ: (-dz, dx)
    const px = -dz, pz = dx;
    const x = pts[i][0], z = pts[i][1];
    verts.push(x - px * hw, y, z - pz * hw);
    verts.push(x + px * hw, y, z + pz * hw);
    const prevPt = pts[Math.max(0, i - 1)];
    const cumD = i === 0 ? 0 : Math.hypot(x - prevPt[0], z - prevPt[1]);
    cumLen += cumD;
    uvs.push(0, cumLen / tileLen, 1, cumLen / tileLen);
    if (i < pts.length - 1) {
      const b = i * 2;
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  // Ensure normals point UP (+Y): check first normal
  const ny = g.attributes.normal.getY(0);
  if (ny < 0) {
    // flip triangle winding
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t;
    }
    g.computeVertexNormals();
  }
  return g;
}

function addVertexColor(geo, hexColor, topDarkerHex = null, heightTop = null) {
  const col = new THREE.Color(hexColor);
  const topCol = topDarkerHex !== null ? new THREE.Color(topDarkerHex) : col;
  const pos = geo.attributes.position;
  const arr = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    if (heightTop !== null && pos.getY(i) >= heightTop - 0.2) c.copy(topCol);
    else c.copy(col);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

export class WorldBuilder {
  constructor(scene, mapData, weather) {
    this.scene = scene;
    this.mapData = mapData;
    this.weather = weather;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.windUniforms = { uTime: { value: 0 }, uWind: { value: 0.6 } };
    this.waterTextures = [];

    this._buildTerrain();
    this._buildWaters();
    this._buildRoads();
    this._buildBuildings();
    this._buildTrees();
    this._buildLamps();
    this._buildParkFencesAndDecor();
    this._buildThemeParkDensity();
    this._buildShrubsFurnitureAndHills();
    this._buildParkHutsCrosswalksAndMounds();
  }

  _toShapeMeters(pts) { return pts; }

  _buildTerrain() {
    const grassTex = makeGrassTexture();
    const metricGrassTex = grassTex.clone(); metricGrassTex.repeat.set(1, 1); metricGrassTex.needsUpdate = true;
    const grassBump = makeGrassBumpTexture();
    const metricBumpTex = grassBump.clone(); metricBumpTex.repeat.set(1, 1); metricBumpTex.needsUpdate = true;
    this._metricGrassTex = metricGrassTex;
    this.grassBump = grassBump;
    const groundMat = new THREE.MeshStandardMaterial({ color: 0xa5c98b, map: grassTex, roughness: 0.95, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
    this.weather.registerMaterial('ground', groundMat);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(24000, 24000), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.14;
    ground.receiveShadow = true;
    this.group.add(ground);

    const terrainTex = grassTex.clone();
    terrainTex.needsUpdate = true;
    terrainTex.repeat.set(1, 1);
    this.terrainGrassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: terrainTex, bumpMap: grassBump, bumpScale: 0.16, vertexColors: true, roughness: 0.94, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
    this.weather.registerMaterial('ground', this.terrainGrassMat);
    // Park zone ground tints
    const parkTint = {
      paradise: 0xb5cc90,
      safari: 0x9bc284,
      water: 0x92c9d8,
      birds: 0x94c486,
      circus: 0xd0c9bf
    };
    let yi = 0.07;
    // Theme park pavement texture for Paradise avenues
    const pc = document.createElement('canvas');
    pc.width = 128; pc.height = 128;
    const pctx = pc.getContext('2d');
    pctx.fillStyle = '#efe7d5'; pctx.fillRect(0, 0, 128, 128);
    pctx.strokeStyle = '#d6c9b0'; pctx.lineWidth = 2;
    pctx.strokeRect(1, 1, 62, 62); pctx.strokeRect(65, 1, 62, 62);
    pctx.strokeRect(1, 65, 62, 62); pctx.strokeRect(65, 65, 62, 62);
    const paverTex = new THREE.CanvasTexture(pc);
    paverTex.wrapS = paverTex.wrapT = THREE.RepeatWrapping;
    paverTex.repeat.set(0.16, 0.16);
    paverTex.colorSpace = THREE.SRGBColorSpace;
    const parkTint2 = { ...parkTint, paradise: 0xf2ead8 };
    for (const [k, obj] of Object.entries(this.mapData.parks)) {
      if (!obj || !obj.p) continue;
      const col = parkTint2[k] || 0xa4c48c;
      const mat = new THREE.MeshStandardMaterial({ color: col, map: k === 'paradise' ? paverTex : metricGrassTex, bumpMap: metricBumpTex, bumpScale: k === 'paradise' ? 0.08 : 0.2, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 });
      this.weather.registerMaterial('ground', mat);
      const geo = flatPolygonGeo(obj.p, yi);
      yi += 0.01;
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true;
      this.group.add(m);
    }

    // Green patches merged
    const greenGeos = [];
    for (const g of this.mapData.green) {
      try {
        const geo = flatPolygonGeo(g.p, 0.11);
        addVertexColor(geo, g.g === 'forest' ? 0x6ea256 : 0x8ab96b);
        greenGeos.push(geo);
      } catch (_) {}
    }
    if (greenGeos.length) {
      const merged = mergeGeometries(greenGeos, false);
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, map: metricGrassTex, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -12 });
      this.weather.registerMaterial('ground', mat);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    // Parking asphalt lots
    const lotGeos = [];
    for (const pl of this.mapData.parking || []) {
      try { lotGeos.push(flatPolygonGeo(pl.p, 0.04)); } catch (_) {}
    }
    if (lotGeos.length) {
      const merged = mergeGeometries(lotGeos, false);
      const mat = new THREE.MeshStandardMaterial({ color: 0x737b85, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
      this.weather.registerMaterial('ground', mat);
      this.group.add(new THREE.Mesh(merged, mat));
    }
  }

  _buildWaters() {
    const tex = makeWaterTexture();
    this.waterTextures.push(tex);
    const geos = [];
    for (const w of this.mapData.waters) {
      try { geos.push(flatPolygonGeo(w.p, 0.13)); } catch (_) {}
    }
    if (geos.length) {
      const merged = mergeGeometries(geos, false);
      const normalTex = makeWaterNormalTexture();
      this.waterNormalTex = normalTex;
      this.waterMat = new THREE.MeshPhysicalMaterial({
        color: 0x289cc9, normalMap: normalTex, normalScale: new THREE.Vector2(0.65, 0.65),
        roughness: 0.08, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.08,
        reflectivity: 0.65, envMapIntensity: 1.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -16
      });
      const mesh = new THREE.Mesh(merged, this.waterMat);
      this.group.add(mesh);
    }
  }

  _buildRoads() {
    const groups = [[], [], [], []];
    const lineGeos = [];
    for (const r of this.mapData.roads) {
      const tileLen = r.k === 3 ? 4.2 : (r.k === 2 ? 6 : 12);
      const g = ribbonGeo(r.p, r.w, 0.14 + r.k * 0.02, tileLen);
      if (g) groups[r.k].push(g);
      if (r.k <= 1) {
        // dashed center lines
        const pts = r.p;
        for (let i = 0; i < pts.length - 1; i++) {
          const x0 = pts[i][0], z0 = pts[i][1], x1 = pts[i + 1][0], z1 = pts[i + 1][1];
          const segL = Math.hypot(x1 - x0, z1 - z0);
          for (let s = 2; s < segL - 3; s += 10) {
            const t0 = s / segL, t1 = (s + 4) / segL;
            const ax = x0 + (x1 - x0) * t0, az = z0 + (z1 - z0) * t0;
            const bx = x0 + (x1 - x0) * t1, bz = z0 + (z1 - z0) * t1;
            const lg = ribbonGeo([[ax, az], [bx, bz]], 0.28, 0.23 + r.k * 0.01);
            if (lg) lineGeos.push(lg);
          }
        }
      }
    }
    const colors = [0x535d6b, 0x67717f, 0x9aa2ac, 0xe4d6ba];
    groups.forEach((arr, k) => {
      if (!arr.length) return;
      const merged = mergeGeometries(arr, false);
      if (!this._roadTexs) this._roadTexs = { asphalt: makeAsphaltTexture(), paver: makePaverTexture(), slab: makeSlabTexture() };
      const rt = this._roadTexs;
      const map = k === 3 ? rt.paver : (k === 2 ? rt.slab : rt.asphalt);
      const tint = k === 0 ? 0xd2d8e0 : (k === 1 ? 0xe2e6ec : 0xffffff);
      const mat = new THREE.MeshStandardMaterial({ color: tint, map, roughness: k === 3 ? 0.88 : 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -(20 + k * 4) });
      this.weather.registerMaterial('ground', mat);
      const m = new THREE.Mesh(merged, mat);
      m.receiveShadow = true;
      this.group.add(m);
    });
    if (lineGeos.length) {
      const lm = new THREE.Mesh(mergeGeometries(lineGeos, false), new THREE.MeshBasicMaterial({ color: 0xf8fafc, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -40 }));
      this.group.add(lm);
    }
  }

  _buildBuildings() {
    const palette = [0xe9e3d8, 0xe7c79d, 0xd8dce4, 0xe5eff7, 0xe6d5e5, 0xe2b090, 0xe3d9c8, 0xc3d6e3, 0xdfad96, 0xd8c7b0];
    const roofPalette = [0xcfc6b8, 0xb5644a, 0xa8b2c2, 0x7aa2c8, 0xb891b4, 0xb86e4a, 0xbfb29d, 0x7f9fb8, 0xb58270, 0xa5947d];
    const geos = [];
    for (const b of this.mapData.buildings) {
      if (b.p.length < 3) continue;
      try {
        const geo = new THREE.ExtrudeGeometry(shapeFromRing(b.p), { depth: b.h, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        geo.computeVertexNormals();
        const ck = b.c || 0;
        addVertexColor(geo, palette[ck % palette.length], roofPalette[ck % roofPalette.length], b.h);
        // ExtrudeGeometry has non-indexed positions & uv; keep attributes consistent
        geos.push(geo);
      } catch (_) {}
    }
    const { mapTex, emTex } = makeWindowTextures();
    this.buildingMat = new THREE.MeshStandardMaterial({
      vertexColors: true, map: mapTex, emissive: 0xffcf7d, emissiveMap: emTex, emissiveIntensity: 0.0,
      roughness: 0.78, metalness: 0.04
    });
    this.weather.registerMaterial('buildings', this.buildingMat);
    if (geos.length) {
      const merged = mergeGeometries(geos, false);
      const mesh = new THREE.Mesh(merged, this.buildingMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  _makeTreeVariant(type) {
    const parts = [];
    if (type === 0) {
      // Graceful tropical palm with curved trunk and drooping V-ribbon fronds
      const trunkPts = [[0, 0], [0.12, 2.5], [0.32, 5.2], [0.5, 7.6]];
      const tGeos = [];
      for (let i = 0; i < trunkPts.length - 1; i++) {
        const a = trunkPts[i], b = trunkPts[i + 1];
        const h = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const seg = new THREE.CylinderGeometry(0.24 - i * 0.03, 0.27 - i * 0.03, h, 7);
        seg.translate(0, h / 2, 0);
        seg.rotateZ(-Math.atan2(b[0] - a[0], b[1] - a[1]));
        seg.translate(a[0], a[1], 0);
        addVertexColor(seg, 0x7d5c3e);
        tGeos.push(seg.toNonIndexed());
      }
      parts.push(...tGeos);
      for (let f = 0; f < 8; f++) {
        const ang = (Math.PI * 2 * f) / 8 + (f % 2) * 0.15;
        const dirX = Math.cos(ang), dirZ = Math.sin(ang);
        const px = -dirZ, pz = dirX; // width axis
        const segsN = 6;
        const verts = [], idx = [];
        for (let i = 0; i <= segsN; i++) {
          const t = i / segsN;
          const out = t * 4.3;
          const yy = 7.6 + 1.7 * Math.sin(t * Math.PI * 0.72) - 3.0 * t * t;
          const w = 0.68 * Math.sin(Math.PI * (t * 0.86 + 0.08)) * (1 - t * 0.55);
          verts.push(0.5 + dirX * out + px * w, yy, dirZ * out + pz * w);
          verts.push(0.5 + dirX * out - px * w, yy, dirZ * out - pz * w);
          if (i < segsN) {
            const b = i * 2;
            idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
          }
        }
        const fg = new THREE.BufferGeometry();
        fg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        fg.setIndex(idx);
        fg.computeVertexNormals();
        addVertexColor(fg, f % 2 ? 0x3d9238 : 0x4ea944);
        parts.push(fg.toNonIndexed());
      }
    } else {
      // Smooth lush multi-sphere canopy (high-segment spheres -> soft organic silhouette)
      const trunkH = type === 1 ? 4.4 : 3.4;
      const trunk = new THREE.CylinderGeometry(0.24, 0.38, trunkH, 8);
      trunk.translate(0, trunkH / 2, 0);
      addVertexColor(trunk, 0x6f4f34);
      parts.push(trunk.toNonIndexed());
      const puffs = type === 1
        ? [[0, 6.2, 0, 3.3, 0x468f3c], [1.9, 5.5, 1.1, 2.5, 0x59a449], [-1.8, 5.8, -0.9, 2.6, 0x3f8636], [0.4, 7.4, -0.6, 2.2, 0x65b053]]
        : [[0, 5.0, 0, 3.3, 0x4c9940], [1.5, 5.9, 0.8, 2.3, 0x5fae4c], [-1.4, 5.4, -0.8, 2.3, 0x438c3a]];
      for (const [x, y, z, r, colHex] of puffs) {
        const s = new THREE.SphereGeometry(r, 8, 5);
        const pos = s.attributes.position;
        for (let vi = 0; vi < pos.count; vi++) {
          const vx = pos.getX(vi), vy = pos.getY(vi), vz = pos.getZ(vi);
          const n = Math.sin(vx * 1.6 + vy * 1.2) * 0.5 + Math.cos(vz * 1.9 - vx * 1.3) * 0.5;
          const disp = 1 + n * 0.16;
          pos.setXYZ(vi, vx * disp * 1.04, vy * disp * 0.9, vz * disp * 1.04);
        }
        s.computeVertexNormals();
        s.translate(x, y, z);
        // Top-lit / base-shadowed vertex gradient for depth
        const cols = new Float32Array(pos.count * 3);
        const baseC = new THREE.Color(colHex);
        const cc = new THREE.Color();
        for (let vi = 0; vi < pos.count; vi++) {
          const k = Math.min(1, Math.max(0, (pos.getY(vi) - (y - r)) / (r * 2)));
          cc.copy(baseC).multiplyScalar(0.72 + k * 0.48);
          cols[vi * 3] = cc.r; cols[vi * 3 + 1] = cc.g; cols[vi * 3 + 2] = cc.b;
        }
        s.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        parts.push(s.toNonIndexed());
      }
    }
    for (const p of parts) {
      if (!p.attributes.uv) p.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.attributes.position.count * 2), 2));
      p.deleteAttribute('normal');
      p.computeVertexNormals();
    }
    return mergeGeometries(parts, false);
  }

  _buildTrees() {
    const trees = this.mapData.trees || [];
    // Spatial chunked instancing (250m tiles) so frustum culling works per tile for camera AND shadow map
    const CHUNK = 400;
    const chunkMap = new Map(); // key `${type}_${gx}_${gz}` -> array of tree records
    for (const t of trees) {
      const type = t[2] % 3;
      const gx = Math.floor(t[0] / CHUNK), gz = Math.floor(t[1] / CHUNK);
      const key = type * 100000 + (gx + 50) * 500 + (gz + 50);
      if (!chunkMap.has(key)) chunkMap.set(key, { type, list: [] });
      chunkMap.get(key).list.push(t);
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.0, side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.windUniforms.uTime;
      shader.uniforms.uWind = this.windUniforms.uWind;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float wx = instanceMatrix[3].x;
            float wz = instanceMatrix[3].z;
            float swayFactor = pow(max(position.y, 0.0) / 9.0, 1.6);
            transformed.x += sin(uTime * 1.7 + wx * 0.09 + wz * 0.11) * swayFactor * uWind * 0.55;
            transformed.z += cos(uTime * 1.3 + wx * 0.07) * swayFactor * uWind * 0.35;
          #endif
        `);
    };
    this.treeMaterial = mat;
    const variantGeos = [this._makeTreeVariant(0), this._makeTreeVariant(1), this._makeTreeVariant(2)];
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    this.treeChunks = [];
    for (const { type, list } of chunkMap.values()) {
      const inst = new THREE.InstancedMesh(variantGeos[type], mat, list.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      for (let i = 0; i < list.length; i++) {
        const [x, z, , s] = list[i];
        dummy.position.set(x, 0, z);
        dummy.rotation.set(0, (x * 13.37 + z * 7.77) % 6.28, 0);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        const tint = 0.84 + ((Math.abs(x * 31 + z * 17) % 100) / 100) * 0.3;
        col.setRGB(tint, tint, tint * 0.96);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      this.group.add(inst);
      this.treeChunks.push(inst);
    }
  }

  _buildLamps() {
    // Place street lamps along pedestrian & local roads inside parks
    const positions = [];
    for (const r of this.mapData.roads) {
      if (r.k < 2) continue;
      const pts = r.p;
      for (let i = 0; i < pts.length - 1; i++) {
        const x0 = pts[i][0], z0 = pts[i][1], x1 = pts[i + 1][0], z1 = pts[i + 1][1];
        const segL = Math.hypot(x1 - x0, z1 - z0);
        if (segL < 20) continue;
        for (let s = 10; s < segL - 8; s += 42) {
          const t = s / segL;
          const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
          const dx = (x1 - x0) / segL, dz = (z1 - z0) / segL;
          // offset beside path by 3m
          const lx = x - dz * 3.4, lz = z + dx * 3.4;
          // don't put lamps inside lakes/waters: check nav? approximate using simple check via mapData.grid not accessible here; fine visually
          positions.push([lx, lz]);
        }
      }
    }
    if (!positions.length) return;
    const capped = positions.slice(0, 1800);
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.1, 4.8, 6);
    poleGeo.translate(0, 2.4, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.6, metalness: 0.4 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, capped.length);

    const bulbGeo = new THREE.SphereGeometry(0.28, 8, 6);
    bulbGeo.translate(0, 4.95, 0);
    this.lampBulbMat = new THREE.MeshStandardMaterial({ color: 0xfff2c2, emissive: 0xffd266, emissiveIntensity: 0.2 });
    this.weather.registerMaterial('lamps', this.lampBulbMat);
    const bulbs = new THREE.InstancedMesh(bulbGeo, this.lampBulbMat, capped.length);

    // warm ground light pool discs at night
    const discGeo = new THREE.CircleGeometry(6.5, 20);
    discGeo.rotateX(-Math.PI / 2);
    discGeo.translate(0, 0.24, 0);
    this.lightPoolMat = new THREE.MeshBasicMaterial({ color: 0xffd88a, transparent: true, opacity: 0, depthWrite: false });
    const pools = new THREE.InstancedMesh(discGeo, this.lightPoolMat, capped.length);

    const dummy = new THREE.Object3D();
    capped.forEach(([x, z], i) => {
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      bulbs.setMatrixAt(i, dummy.matrix);
      pools.setMatrixAt(i, dummy.matrix);
    });
    this.group.add(poles, bulbs, pools);
  }

  _buildParkFencesAndDecor() {
    // Decorative festive bunting arches near Paradise main plaza & colored low planters (merged, 1 draw call)
    const geos = [];
    const addBox = (x, y, z, sx, sy, sz, color, rotY = 0) => {
      const g = new THREE.BoxGeometry(sx, sy, sz);
      g.rotateY(rotY);
      g.translate(x, y, z);
      addVertexColor(g, color);
      geos.push(g);
    };
    // Planters & colorful accent blocks near key plazas (Paradise central axis)
    const rng = mulberry32(555);
    const plazas = [
      [610, 470], [690, 360], [720, 240], [770, 140], [820, 60], [640, 210], [880, 120]
    ];
    // place generic cheerful flower planters along ring near Paradise center (cx ~ 650, cz ~ 260 in meters? compute from paradise center dynamically)
    const pParadise = this.mapData.parks.paradise.p;
    const cx = pParadise.reduce((s, p) => s + p[0], 0) / pParadise.length;
    const cz = pParadise.reduce((s, p) => s + p[1], 0) / pParadise.length;
    const pColors = [0xe11d48, 0xf59e0b, 0x0ea5e9, 0x10b981, 0x8b5cf6];
    for (let i = 0; i < 90; i++) {
      const a = rng() * Math.PI * 2;
      const r = 80 + rng() * 380;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r * 0.85;
      addBox(x, 0.45, z, 2.4, 0.8, 2.4, 0xd97706);
      addBox(x, 1.15, z, 2.2, 0.8, 2.2, 0x3f9a3a);
      addBox(x, 1.65, z, 1.6, 0.3, 1.6, pColors[i % pColors.length]);
    }
    if (geos.length) {
      const merged = mergeGeometries(geos, false);
      const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
      this.group.add(mesh);
    }
  }

  _buildThemeParkDensity() {
    // Scatter cheerful themed circus tents, steampunk domes & candy booths inside Paradise polygon away from roads/waters/POIs
    const poly = this.mapData.parks.paradise ? this.mapData.parks.paradise.p : null;
    if (!poly) return;
    const rng = mulberry32(2026);
    const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const pip = (x, z, ring) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
        if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-12) + xi)) inside = !inside;
      }
      return inside;
    };
    const segDist = (px, pz, x1, z1, x2, z2) => {
      const dx = x2 - x1, dz = z2 - z1;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / l2)) : 0;
      return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
    };
    const nearRoad = (x, z, minD) => {
      for (const r of this.mapData.roads) {
        for (let i = 0; i < r.p.length - 1; i++) {
          const a = r.p[i], b = r.p[i + 1];
          if (Math.abs(a[0] - x) > minD + 40 && Math.abs(b[0] - x) > minD + 40) continue;
          if (segDist(x, z, a[0], a[1], b[0], b[1]) < minD) return true;
        }
      }
      return false;
    };
    const addColBox = (geos, sx, sy, sz, x, y, z, color, ry = 0) => {
      const g = new THREE.BoxGeometry(sx, sy, sz);
      if (ry) g.rotateY(ry);
      g.translate(x, y, z);
      addVertexColor(g, color);
      geos.push(g.index ? g.toNonIndexed() : g);
    };
    const addColCone = (geos, r, h, x, y, z, color, n = 12) => {
      const g = new THREE.ConeGeometry(r, h, n);
      g.translate(x, y + h / 2, z);
      addVertexColor(g, color);
      geos.push(g.index ? g.toNonIndexed() : g);
    };
    const addColCyl = (geos, r1, r2, h, x, y, z, color, n = 12) => {
      const g = new THREE.CylinderGeometry(r1, r2, h, n);
      g.translate(x, y + h / 2, z);
      addVertexColor(g, color);
      geos.push(g.index ? g.toNonIndexed() : g);
    };

    const tents = [];
    let tries = 0;
    while (tents.length < 46 && tries < 3500) {
      tries++;
      const x = minX + rng() * (maxX - minX);
      const z = minZ + rng() * (maxZ - minZ);
      if (!pip(x, z, poly)) continue;
      if (nearRoad(x, z, 9)) continue;
      let bad = false;
      for (const w of this.mapData.waters) {
        if (w.p.length > 2 && pip(x, z, w.p)) { bad = true; break; }
      }
      if (bad) continue;
      // avoid within 26m of any building or 24m of existing tent (poi anchors passed separately via window? pass exclusions set on instance)
      for (const b of this.mapData.buildings) {
        const bx = b.p[0][0], bz = b.p[0][1];
        if (Math.hypot(bx - x, bz - z) < 22) { bad = true; break; }
      }
      if (bad) continue;
      for (const t of tents) if (t && Math.hypot(t[0] - x, t[1] - z) < 30) { bad = true; break; }
      const spots = window.__chimelongExcludeSpots || [];
      for (const sp of spots) {
        if (Math.hypot(sp[0] - x, sp[1] - z) < sp[2]) { bad = true; break; }
      }
      if (bad) continue;
      tents.push([x, z, Math.floor(rng() * 3)]);
    }
    const geos = [];
    const pal = [[0xe11d48, 0xfde68a], [0x0ea5e9, 0xffffff], [0x8b5cf6, 0xfbbf24], [0xf97316, 0xfff7ed]];
    for (const t of tents) {
      const [x, z, kind] = t;
      const c = pal[kind % pal.length];
      if (kind === 0) {
        // Striped circus tent: base cream cylinder + alternating colored cones
        addColCyl(geos, 7.5, 7.5, 5.5, x, 0, z, 0xfffbeb, 18);
        addColCone(geos, 8.5, 7.5, x, 5.5, z, c[0], 18);
        addColCone(geos, 4.4, 7.7, x, 5.55, z, c[1], 12);
        addColCyl(geos, 0.12, 0.1, 4, x, 13, z, 0xf59e0b, 6);
        addColBox(geos, 1.8, 1.0, 0.06, x + 0.9, 15.5, z, 0xe11d48);
      } else if (kind === 1) {
        // Steampunk brass-domed pavilion
        addColCyl(geos, 6.5, 6.5, 6.5, x, 0, z, 0xb45309, 16);
        addColCyl(geos, 6.7, 6.7, 0.6, x, 6.5, z, 0x14b8a6, 16);
        const dome = new THREE.SphereGeometry(6.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
        dome.translate(x, 6.8, z);
        addVertexColor(dome, 0x14b8a6);
        geos.push(dome.index ? dome.toNonIndexed() : dome);
      } else {
        // Candy-colored kiosk cluster with awnings
        for (const [ox, oz] of [[-6, 0], [6, 2]]) {
          addColBox(geos, 5.5, 4.5, 5, x + ox, 2.25, z + oz, 0xffffff);
          addColCone(geos, 4.8, 3.5, x + ox, 4.5, z + oz, c[0], 4);
          addColBox(geos, 5.8, 0.3, 1.4, x + ox, 3.5, z + oz - 3.1, c[1]);
        }
      }
    }
    if (geos.length) {
      const merged = mergeGeometries(geos, false);
      const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  _buildShrubsFurnitureAndHills() {
    const rng = mulberry32(3188);
    const pip = (x, z, ring) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
        if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-12) + xi)) inside = !inside;
      }
      return inside;
    };
    const segDist = (px, pz, x1, z1, x2, z2) => {
      const dx = x2 - x1, dz = z2 - z1, l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / l2)) : 0;
      return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
    };
    const roadNear = (x, z, d0) => {
      for (const r of this.mapData.roads) {
        for (let i = 0; i < r.p.length - 1; i++) {
          const a = r.p[i], b = r.p[i + 1];
          if (Math.abs(a[0] - x) > d0 + 30 && Math.abs(b[0] - x) > d0 + 30) continue;
          if (segDist(x, z, a[0], a[1], b[0], b[1]) < d0) return true;
        }
      }
      return false;
    };
    const waterNear = (x, z) => {
      for (const w of this.mapData.waters) if (w.p.length > 2 && pip(x, z, w.p)) return true;
      return false;
    };
    const spotsAvoid = window.__chimelongExcludeSpots || [];
    const nearPoiModel = (x, z, margin = 6) => {
      for (const sp of spotsAvoid) if (Math.hypot(sp[0] - x, sp[1] - z) < (margin + 8)) return true;
      return false;
    };

    // Shrubs & flower beds along park borders / green margins
    const shrubGeos = [], flowerGeos = [];
    const addBlob = (arr, x, y, z, r, colHex) => {
      const g = new THREE.SphereGeometry(r, 8, 6);
      g.scale(1.1, 0.78, 1.0);
      g.translate(x, y, z);
      addVertexColor(g, colHex);
      arr.push(g.index ? g.toNonIndexed() : g);
    };
    const parks = ['safari', 'paradise', 'birds'];
    for (const pk of parks) {
      const poly = this.mapData.parks[pk] && this.mapData.parks[pk].p;
      if (!poly) continue;
      const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      let placed = 0, tries = 0;
      while (placed < 260 && tries < 4000) {
        tries++;
        const x = x0 + rng() * (x1 - x0), z = z0 + rng() * (z1 - z0);
        if (!pip(x, z, poly) || waterNear(x, z) || nearPoiModel(x, z, 8)) continue;
        if (roadNear(x, z, 6.5)) continue;
        // small cluster of 2-3 bushes + flower dot patch
        addBlob(shrubGeos, x, 0.65, z, 1.25 + rng() * 0.5, rng() < 0.5 ? 0x3e8a3b : 0x55a347);
        if (rng() < 0.65) addBlob(shrubGeos, x + 1.3, 0.5, z + 0.5, 0.95, 0x4c9a41);
        if (pk !== 'safari' || rng() < 0.35) {
          const fc = [0xf43f5e, 0xf59e0b, 0xf472b6, 0xfacc15, 0xa855f7][Math.floor(rng() * 5)];
          addBlob(flowerGeos, x - 0.5, 0.55, z - 0.9, 0.45, fc);
          addBlob(flowerGeos, x + 0.9, 0.5, z - 0.7, 0.38, fc);
        }
        placed++;
      }
    }
    if (shrubGeos.length) {
      const m = new THREE.Mesh(mergeGeometries(shrubGeos, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
      m.receiveShadow = true; m.castShadow = false;
      this.group.add(m);
    }
    if (flowerGeos.length) {
      this.group.add(new THREE.Mesh(mergeGeometries(flowerGeos, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })));
    }

    // Benches & directional signposts beside park footpaths (non-blocking, placed beside path)
    const propGeos = [];
    const addBoxC = (sx, sy, sz, x, y, z, colHex, ry = 0) => {
      const g = new THREE.BoxGeometry(sx, sy, sz);
      if (ry) g.rotateY(ry);
      g.translate(x, y, z);
      addVertexColor(g, colHex);
      propGeos.push(g.index ? g.toNonIndexed() : g);
    };
    let propCount = 0;
    for (const r of this.mapData.roads) {
      if (r.k !== 3 || propCount > 220) continue;
      const pts = r.p;
      for (let i = 0; i < pts.length - 1 && propCount < 220; i++) {
        const a = pts[i], b = pts[i + 1];
        const segL = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (segL < 30) continue;
        const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
        if (waterNear(mx, mz)) continue;
        const dx = (b[0] - a[0]) / segL, dz = (b[1] - a[1]) / segL;
        const side = (propCount % 2 === 0) ? 1 : -1;
        const bx = mx - dz * side * 3.6, bz = mz + dx * side * 3.6;
        if (nearPoiModel(bx, bz, 5)) continue;
        const yaw = Math.atan2(dx, dz);
        // Bench seat & backrest & legs rotated yaw
        const localBox = (ox, oy, oz, sx, sy, sz, colHex) => {
          const wx = bx + Math.cos(yaw) * ox + Math.sin(yaw) * oz;
          const wz = bz - Math.sin(yaw) * ox + Math.cos(yaw) * oz;
          addBoxC(sx, sy, sz, wx, oy, wz, colHex, yaw);
        };
        localBox(0, 0.48, 0, 1.9, 0.08, 0.5, 0x8b5a2b);
        localBox(0, 0.8, -0.24, 1.9, 0.42, 0.07, 0xa66a33);
        localBox(-0.78, 0.24, 0, 0.09, 0.48, 0.48, 0x1f2937);
        localBox(0.78, 0.24, 0, 0.09, 0.48, 0.48, 0x1f2937);
        // Trash bin beside bench
        localBox(1.45, 0.4, 0, 0.42, 0.8, 0.42, 0x15803d);
        localBox(1.45, 0.82, 0, 0.46, 0.08, 0.46, 0x111827);
        // Cute directional signpost a few meters away
        if (propCount % 2 === 0) {
          const sx = bx - Math.cos(yaw) * 3.2, sz = bz + Math.sin(yaw) * 3.2;
          addBoxC(0.09, 2.8, 0.09, sx, 1.4, sz, 0x0f766e);
          addBoxC(1.5, 0.32, 0.06, sx + 0.6, 2.45, sz, 0xf59e0b, yaw);
          addBoxC(1.4, 0.3, 0.06, sx - 0.55, 2.0, sz, 0x0ea5e9, yaw);
          addBoxC(1.2, 0.28, 0.06, sx + 0.45, 1.58, sz, 0xffffff, yaw);
        }
        propCount++;
      }
    }
    if (propGeos.length) {
      const pm = new THREE.Mesh(mergeGeometries(propGeos, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
      pm.castShadow = true; pm.receiveShadow = true;
      this.group.add(pm);
    }

    // Distant misty mountain ring around horizon (fog-blended atmospheric perspective)
    const R = 4100, segs = 160;
    const verts = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const a = (Math.PI * 2 * i) / segs;
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      const h = 210 + 95 * Math.sin(a * 3 + 0.7) + 60 * Math.cos(a * 7.3) + 32 * Math.sin(a * 17);
      verts.push(x, -30, z, x, h, z);
      if (i < segs) {
        const b = i * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    hg.setIndex(idx); hg.computeVertexNormals();
    const hills = new THREE.Mesh(hg, new THREE.MeshBasicMaterial({ color: 0x6e93a6, side: THREE.DoubleSide, fog: true }));
    this.group.add(hills);
  }

  _buildParkHutsCrosswalksAndMounds() {
    const addVC = (geos, g, hex, matrix) => {
      if (matrix) g.applyMatrix4(matrix);
      const col = new THREE.Color(hex);
      const cnt = g.attributes.position.count;
      const cols = new Float32Array(cnt * 3);
      for (let i = 0; i < cnt; i++) { cols[i*3] = col.r; cols[i*3+1] = col.g; cols[i*3+2] = col.b; }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const ng = g.index ? g.toNonIndexed() : g;
      for (const k of Object.keys(ng.attributes)) if (!['position','normal','color'].includes(k)) ng.deleteAttribute(k);
      geos.push(ng);
    };

    // Themed pitched-roof shops replacing generic urban boxes inside parks
    const spots = window.__parkHutSpots || [];
    const hutGeos = [];
    const roofPal = [0xd9483b, 0x2a9d8f, 0x3b82f6, 0xf59e0b, 0x8b5cf6, 0xec4899];
    const wallPal = [0xfff7e6, 0xfef3c7, 0xe0f2fe, 0xffe4e6, 0xf3e8ff];
    spots.forEach((sp, idx) => {
      const w = Math.min(16, Math.max(8, sp.w || 11)), d = Math.min(13, Math.max(7, sp.d || 9));
      const h = Math.min(5.2, Math.max(3.4, (sp.h || 6) * 0.55));
      const dummy = new THREE.Object3D();
      dummy.position.set(sp.x, 0, sp.z);
      dummy.rotation.y = sp.yaw || (idx * 0.7) % 6.28;
      dummy.updateMatrix();
      const m = dummy.matrix;
      const body = new THREE.BoxGeometry(w, h, d); body.translate(0, h / 2, 0);
      addVC(hutGeos, body, wallPal[idx % wallPal.length], m);
      // pitched roof two slabs
      const rl = new THREE.BoxGeometry(w * 0.62, 0.28, d + 1.2);
      rl.rotateZ(0.46); rl.translate(-w * 0.24, h + w * 0.13, 0);
      const rr = new THREE.BoxGeometry(w * 0.62, 0.28, d + 1.2);
      rr.rotateZ(-0.46); rr.translate(w * 0.24, h + w * 0.13, 0);
      const rc = roofPal[idx % roofPal.length];
      addVC(hutGeos, rl, rc, m); addVC(hutGeos, rr, rc, m);
      // ridge beam
      const ridge = new THREE.BoxGeometry(0.35, 0.32, d + 1.3); ridge.translate(0, h + w * 0.265, 0);
      addVC(hutGeos, ridge, 0xfffbeb, m);
      // entrance awning & window strip on front (-Z local)
      const aw = new THREE.BoxGeometry(w * 0.78, 0.18, 1.8); aw.rotateX(-0.18); aw.translate(0, h * 0.74, -d / 2 - 0.8);
      addVC(hutGeos, aw, rc, m);
      const win = new THREE.BoxGeometry(w * 0.72, h * 0.38, 0.12); win.translate(0, h * 0.44, -d / 2 - 0.06);
      addVC(hutGeos, win, 0x2f5d78, m);
    });
    if (hutGeos.length) {
      const hm = new THREE.Mesh(mergeGeometries(hutGeos, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
      hm.castShadow = true; hm.receiveShadow = true;
      this.group.add(hm);
    }

    // Zebra crosswalks on public major roads outside park boundaries
    const parks = Object.values(this.mapData.parks).map(o => o.p);
    const pip = (x, z, ring) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
        if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-12) + xi)) inside = !inside;
      }
      return inside;
    };
    const crossGeos = [];
    for (const r of this.mapData.roads) {
      if (r.k > 1 || r.p.length < 4) continue;
      for (let i = 1; i < r.p.length - 1; i += 3) {
        const [x, z] = r.p[i];
        let inP = false;
        for (const poly of parks) if (pip(x, z, poly)) { inP = true; break; }
        if (inP) continue;
        const [x2, z2] = r.p[i + 1];
        const dx = x2 - x, dz = z2 - z, l = Math.hypot(dx, dz) || 1;
        const nx = -dz / l, nz = dx / l;
        const w = r.w || 10;
        for (let s = -w / 2 + 0.6; s < w / 2 - 0.5; s += 1.4) {
          const g = new THREE.PlaneGeometry(0.65, 3.4);
          g.rotateX(-Math.PI / 2);
          // orient stripe across road direction: plane local Z along dir
          g.rotateY(Math.atan2(dx, dz));
          g.translate(x + nx * s, 0.24, z + nz * s);
          crossGeos.push(g.toNonIndexed());
        }
      }
    }
    if (crossGeos.length) {
      this.group.add(new THREE.Mesh(mergeGeometries(crossGeos, false), new THREE.MeshBasicMaterial({ color: 0xf8fafc })));
    }

    // Gentle rolling grassy mounds (wooded 青龙山 & outer green zones) with soft edge blending
    const moundGeos = [];
    const mounds = [
      { x: -960, z: -430, rx: 95, rz: 80, h: 11 },
      { x: -1030, z: -290, rx: 85, rz: 70, h: 9 },
      { x: -920, z: -520, rx: 80, rz: 65, h: 13 },
      { x: -1180, z: -120, rx: 110, rz: 90, h: 10 },
      { x: -1080, z: 380, rx: 90, rz: 70, h: 7 },
      { x: -520, z: -40, rx: 75, rz: 60, h: 6 }
    ];
    for (const md of mounds) {
      const g = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
      const pos = g.attributes.position;
      for (let vi = 0; vi < pos.count; vi++) {
        const vx = pos.getX(vi), vy = pos.getY(vi), vz = pos.getZ(vi);
        const ripple = 1 + 0.12 * Math.sin(vx * 5 + vz * 3) * (1 - vy);
        pos.setXYZ(vi, vx * md.rx * ripple, vy * md.h, vz * md.rz * ripple);
      }
      g.computeVertexNormals();
      g.translate(md.x, -0.35, md.z);
      const cols = new Float32Array(pos.count * 3);
      const c1 = new THREE.Color(0x5d9a4d), c2 = new THREE.Color(0x84b86a);
      for (let vi = 0; vi < pos.count; vi++) {
        const k = Math.min(1, Math.max(0, pos.getY(vi) / md.h));
        const cc = c1.clone().lerp(c2, k);
        cols[vi*3] = cc.r; cols[vi*3+1] = cc.g; cols[vi*3+2] = cc.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const ng = g.toNonIndexed();
      for (const k of Object.keys(ng.attributes)) if (!['position','normal','color'].includes(k)) ng.deleteAttribute(k);
      moundGeos.push(ng);
    }
    if (moundGeos.length) {
      const mm = new THREE.Mesh(mergeGeometries(moundGeos, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
      mm.receiveShadow = true;
      this.group.add(mm);
    }
  }

  update(dt, elapsed, weather) {
    this.windUniforms.uTime.value = elapsed;
    this.windUniforms.uWind.value = weather.windStrength ?? 0.6;
    for (const t of this.waterTextures) {
      t.offset.x = (elapsed * 0.014) % 1;
      t.offset.y = (elapsed * 0.009) % 1;
    }
    if (this.waterNormalTex) {
      this.waterNormalTex.offset.x = (elapsed * 0.018) % 1;
      this.waterNormalTex.offset.y = (elapsed * 0.011) % 1;
    }
    if (this.lightPoolMat) {
      this.lightPoolMat.opacity = clampNum((weather.nightFactor ?? 0) * 0.24, 0, 0.26);
    }
  }
}

function clampNum(v, a, b) { return Math.max(a, Math.min(b, v)); }
