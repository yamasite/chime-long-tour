import * as THREE from 'three';

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
  }
  return inside;
}

// Rolling terrain heightfield that automatically flattens near roads, parks, lakes, buildings and POIs
export class TerrainField {
  constructor(scene, mapData, pois, baseGrassMat) {
    this.mapData = mapData;
    this.extraFlat = []; // { x, z, r } for interiors placed after terrain

    // Spatial hash (cell 48m) for fast nearest-road / nearest-POI / building-bbox queries
    const cellSize = 48;
    const grid = new Map();
    const put = (cx, cz, item) => {
      const k = cx + ',' + cz;
      if (!grid.has(k)) grid.set(k, { roads: [], pois: [], bboxes: [], bounds: [] });
      grid.get(k)[item.kind].push(item.ref);
    };
    this.roadSegs = [];
    for (const r of (mapData.roads || [])) {
      if (!r.p || r.p.length < 2) continue;
      const hw = (r.w || (r.k === 3 ? 4.5 : 8)) * 0.5;
      for (let i = 1; i < r.p.length; i++) {
        const [x1, z1] = r.p[i - 1], [x2, z2] = r.p[i];
        const seg = { x1, z1, x2, z2, hw };
        this.roadSegs.push(seg);
        const pad = hw + 58;
        for (let cx = Math.floor((Math.min(x1, x2) - pad) / cellSize); cx <= Math.floor((Math.max(x1, x2) + pad) / cellSize); cx++)
          for (let cz = Math.floor((Math.min(z1, z2) - pad) / cellSize); cz <= Math.floor((Math.max(z1, z2) + pad) / cellSize); cz++)
            put(cx, cz, { kind: 'roads', ref: seg });
      }
    }
    const poisFlat = [];
    for (const p of pois) {
      for (const [px, pz] of [[p.x, p.z], [p.mx, p.mz]]) {
        if (px === undefined || pz === undefined) continue;
        const item = { x: px, z: pz };
        poisFlat.push(item);
        const r = 68;
        for (let cx = Math.floor((px - r) / cellSize); cx <= Math.floor((px + r) / cellSize); cx++)
          for (let cz = Math.floor((pz - r) / cellSize); cz <= Math.floor((pz + r) / cellSize); cz++)
            put(cx, cz, { kind: 'pois', ref: item });
      }
    }
    for (const b of (mapData.buildings || [])) {
      if (!b.p || b.p.length < 3) continue;
      const xs = b.p.map(pt => pt[0]), zs = b.p.map(pt => pt[1]);
      const bb = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
      const pad = 32;
      for (let cx = Math.floor((bb.minX - pad) / cellSize); cx <= Math.floor((bb.maxX + pad) / cellSize); cx++)
        for (let cz = Math.floor((bb.minZ - pad) / cellSize); cz <= Math.floor((bb.maxZ + pad) / cellSize); cz++)
          put(cx, cz, { kind: 'bboxes', ref: bb });
    }
    this.grid = grid;
    this.cellSize = cellSize;

    this.parkPolys = [];
    for (const pk of Object.values(mapData.parks || {})) {
      if (!pk || !pk.p || pk.p.length < 3) continue;
      const xs = pk.p.map(pt => pt[0]), zs = pk.p.map(pt => pt[1]);
      this.parkPolys.push({ p: pk.p, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) });
    }
    // Park boundary line segments indexed for keeping perimeter fence line flat
    for (const pk of this.parkPolys) {
      const poly = pk.p;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const el = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const pieces = Math.max(1, Math.ceil(el / 35));
        for (let k = 0; k < pieces; k++) {
          const t0 = k / pieces, t1 = (k + 1) / pieces;
          const x1 = a[0] + (b[0] - a[0]) * t0, z1 = a[1] + (b[1] - a[1]) * t0;
          const x2 = a[0] + (b[0] - a[0]) * t1, z2 = a[1] + (b[1] - a[1]) * t1;
          const seg = { x1, z1, x2, z2 };
          const pad = 52;
          for (let cx = Math.floor((Math.min(x1, x2) - pad) / cellSize); cx <= Math.floor((Math.max(x1, x2) + pad) / cellSize); cx++)
            for (let cz = Math.floor((Math.min(z1, z2) - pad) / cellSize); cz <= Math.floor((Math.max(z1, z2) + pad) / cellSize); cz++)
              put(cx, cz, { kind: 'bounds', ref: seg });
        }
      }
    }
    this.waterPolys = [];
    for (const w of (mapData.waters || [])) {
      if (!w.p || w.p.length < 3) continue;
      const xs = w.p.map(pt => pt[0]), zs = w.p.map(pt => pt[1]);
      this.waterPolys.push({ p: w.p, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) });
    }

    // Scenic gentle hills placed in open greenbelts & outer wooded areas (masked away from all infra)
    this.hills = [
      { x: 1150, z: -520, h: 7.5, r: 135 }, { x: 1260, z: -220, h: 5.5, r: 110 },
      { x: 1080, z: 220, h: 4.2, r: 95 }, { x: -1250, z: -820, h: 9.5, r: 170 },
      { x: -1380, z: -560, h: 7.0, r: 130 }, { x: -1180, z: -1080, h: 6.5, r: 140 },
      { x: -420, z: -980, h: 5.2, r: 125 }, { x: -80, z: -1020, h: 6.2, r: 140 },
      { x: -560, z: -1180, h: 7.8, r: 155 }, { x: 240, z: -1080, h: 5.8, r: 130 },
      { x: -1280, z: 220, h: 4.8, r: 115 }, { x: -1320, z: 560, h: 5.5, r: 130 },
      { x: -1050, z: 1050, h: 4.5, r: 120 }, { x: -520, z: 1080, h: 3.8, r: 115 },
      { x: 880, z: 1120, h: 3.6, r: 115 }, { x: 1420, z: 760, h: 4.6, r: 120 },
      { x: -260, z: 1180, h: 3.2, r: 105 }, { x: 560, z: -760, h: 4.4, r: 105 }
    ];

    // Detailed terrain patch over the main resort core (10m grid, single draw call, vertex-color meadows)
    this.minX = -1860; this.maxX = 1660;
    this.minZ = -1560; this.maxZ = 1360;
    this.step = 10;
    this.nx = Math.round((this.maxX - this.minX) / this.step) + 1;
    this.nz = Math.round((this.maxZ - this.minZ) / this.step) + 1;
    const count = this.nx * this.nz;
    const positions = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const colors = new Float32Array(count * 3);
    const indices = [];
    for (let iz = 0; iz < this.nz; iz++) {
      for (let ix = 0; ix < this.nx; ix++) {
        const i = iz * this.nx + ix;
        const x = this.minX + ix * this.step, z = this.minZ + iz * this.step;
        positions[i * 3] = x; positions[i * 3 + 1] = 0; positions[i * 3 + 2] = z;
        uvs[i * 2] = x / 6.5; uvs[i * 2 + 1] = z / 6.5;
      }
    }
    for (let iz = 0; iz < this.nz - 1; iz++) {
      for (let ix = 0; ix < this.nx - 1; ix++) {
        const a = iz * this.nx + ix, b = a + 1, c = a + this.nx, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, baseGrassMat);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    scene.add(this.mesh);
    this.refreshHeights();
  }

  _maskAt(x, z) {
    // Park interiors & perimeter strips stay flat
    for (const pk of this.parkPolys) {
      if (x >= pk.minX && x <= pk.maxX && z >= pk.minZ && z <= pk.maxZ) {
        if (pointInPoly(x, z, pk.p)) return 0;
      }
    }
    for (const w of this.waterPolys) {
      if (x >= w.minX - 14 && x <= w.maxX + 14 && z >= w.minZ - 14 && z <= w.maxZ + 14) {
        if (pointInPoly(x, z, w.p)) return 0;
      }
    }
    const cx = Math.floor(x / this.cellSize), cz = Math.floor(z / this.cellSize);
    const cell = this.grid.get(cx + ',' + cz);
    let m = 1;
    if (cell) {
      for (let i = 0; i < cell.roads.length; i++) {
        const s = cell.roads[i];
        const dx = s.x2 - s.x1, dz = s.z2 - s.z1, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (z - s.z1) * dz) / l2));
        const d = Math.hypot(x - (s.x1 + dx * t), z - (s.z1 + dz * t)) - s.hw;
        m = Math.min(m, smoothstep(13, 42, d));
        if (m <= 0) return 0;
      }
      for (let i = 0; i < cell.pois.length; i++) {
        const p = cell.pois[i];
        m = Math.min(m, smoothstep(32, 56, Math.hypot(x - p.x, z - p.z)));
        if (m <= 0) return 0;
      }
      for (let i = 0; i < cell.bboxes.length; i++) {
        const b = cell.bboxes[i];
        const ddx = Math.max(b.minX - x, 0, x - b.maxX), ddz = Math.max(b.minZ - z, 0, z - b.maxZ);
        m = Math.min(m, smoothstep(12, 30, Math.hypot(ddx, ddz)));
        if (m <= 0) return 0;
      }
      for (let i = 0; i < cell.bounds.length; i++) {
        const s = cell.bounds[i];
        const dx = s.x2 - s.x1, dz = s.z2 - s.z1, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (z - s.z1) * dz) / l2));
        const d = Math.hypot(x - (s.x1 + dx * t), z - (s.z1 + dz * t));
        m = Math.min(m, smoothstep(15, 40, d));
        if (m <= 0) return 0;
      }
    }
    for (const f of this.extraFlat) {
      m = Math.min(m, smoothstep(f.r, f.r + 26, Math.hypot(x - f.x, z - f.z)));
    }
    // Smooth taper at detailed patch boundary so it meets the flat outer ground cleanly
    const edgeD = Math.min(x - this.minX, this.maxX - x, z - this.minZ, this.maxZ - z);
    m *= smoothstep(0, 90, edgeD);
    return m;
  }

  getHeight(x, z) {
    // Fast out-of-bounds flat return
    if (x <= this.minX + 2 || x >= this.maxX - 2 || z <= this.minZ + 2 || z >= this.maxZ - 2) return 0;
    const m = this._maskAt(x, z);
    if (m <= 0.0005) return 0;
    let h = Math.sin(x * 0.0125) * Math.cos(z * 0.0108) * 1.35 + Math.sin(x * 0.027 + z * 0.019) * 0.55;
    for (let i = 0; i < this.hills.length; i++) {
      const hl = this.hills[i];
      const d2 = ((x - hl.x) ** 2 + (z - hl.z) ** 2) / (hl.r * hl.r);
      if (d2 < 6) h += hl.h * Math.exp(-d2 * 1.65);
    }
    return h * m;
  }

  flattenExtra(spots) {
    for (const s of spots) this.extraFlat.push({ x: s.x, z: s.z, r: s.r || 34 });
    this.refreshHeights();
  }

  refreshHeights() {
    const pos = this.geo.attributes.position;
    const col = this.geo.attributes.color;
    const cA = new THREE.Color(0x91be6a), cB = new THREE.Color(0xa5c87c), cC = new THREE.Color(0x7cad5a), cD = new THREE.Color(0xb3b27d);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = this.getHeight(x, z);
      pos.setY(i, y);
      // Macro meadow color variation from smooth low-frequency field
      const n = 0.5 + 0.28 * Math.sin(x * 0.009 + z * 0.006) + 0.22 * Math.cos(x * 0.021 - z * 0.017);
      tmp.copy(cA).lerp(cB, Math.max(0, Math.min(1, n)));
      if (n < 0.42) tmp.lerp(cC, (0.42 - n) * 1.4);
      if (y > 3.2) tmp.lerp(cD, Math.min(0.55, (y - 3.2) * 0.1));
      col.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.geo.computeBoundingSphere();
  }
}
