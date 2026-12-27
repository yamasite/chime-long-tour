import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function makeIronFenceTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 192);
  ctx.fillStyle = '#2d4237';
  ctx.strokeStyle = '#2d4237';
  // Horizontal rails
  ctx.fillRect(0, 22, 256, 9);
  ctx.fillRect(0, 158, 256, 9);
  ctx.fillRect(0, 174, 256, 7);
  // Vertical bars with spear finials
  for (let x = 16; x < 256; x += 32) {
    ctx.fillRect(x - 3, 16, 6, 160);
    ctx.beginPath();
    ctx.moveTo(x - 7, 18); ctx.lineTo(x, 3); ctx.lineTo(x + 7, 18); ctx.closePath();
    ctx.fill();
  }
  // Decorative center ring
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(128, 96, 20, 0, Math.PI * 2); ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  return tex;
}

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
  }
  return inside;
}

export class Perimeter {
  constructor(scene, mapData, pois, player) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.stats = { boundarySegs: 0, wingSegs: 0 };

    // Flatten road segments with bounding boxes for fast gap queries
    const roadSegs = [];
    for (const r of (mapData.roads || [])) {
      if (!r.p || r.p.length < 2) continue;
      const hw = (r.w || (r.k === 3 ? 4.5 : 8)) * 0.5;
      for (let i = 1; i < r.p.length; i++) {
        const [x1, z1] = r.p[i - 1], [x2, z2] = r.p[i];
        roadSegs.push({ x1, z1, x2, z2, hw, minX: Math.min(x1, x2), maxX: Math.max(x1, x2), minZ: Math.min(z1, z2), maxZ: Math.max(z1, z2) });
      }
    }
    const nearRoad = (x, z, pad) => {
      for (let i = 0; i < roadSegs.length; i++) {
        const s = roadSegs[i];
        if (x < s.minX - s.hw - pad || x > s.maxX + s.hw + pad || z < s.minZ - s.hw - pad || z > s.maxZ + s.hw + pad) continue;
        const dx = s.x2 - s.x1, dz = s.z2 - s.z1, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (z - s.z1) * dz) / l2));
        if (Math.hypot(x - (s.x1 + dx * t), z - (s.z1 + dz * t)) < s.hw + pad) return true;
      }
      return false;
    };
    const waters = (mapData.waters || []).map(w => {
      const xs = w.p.map(pt => pt[0]), zs = w.p.map(pt => pt[1]);
      return { p: w.p, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
    });
    const inWater = (x, z) => {
      for (const w of waters) {
        if (x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ) continue;
        if (pointInPoly(x, z, w.p)) return true;
      }
      return false;
    };
    const gates = pois.filter(p => p.category === 'gate' && p.mx !== undefined);

    const plinthGeos = [];
    const railGeos = [];
    const baseCol = new THREE.Color(0xe8dcc6);
    const pillarCol = new THREE.Color(0xf4ebda);
    const capCol = new THREE.Color(0x9a8e7c);

    const addBox = (x, y, z, sx, sy, sz, ry, col) => {
      const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed();
      g.rotateY(ry);
      g.translate(x, y, z);
      const n = g.attributes.position.count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      plinthGeos.push(g);
    };

    const addFenceSeg = (x1, z1, x2, z2, withPillar, addCollision = true) => {
      const dx = x2 - x1, dz = z2 - z1;
      const L = Math.hypot(dx, dz);
      if (L < 0.5) return;
      const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
      // ry chosen so local +X maps to segment direction (dx/L, dz/L)
      const ry = Math.atan2(-dz, dx);
      // Low stone plinth + darker coping strip + square pillar post
      addBox(mx, 0.44, mz, L + 0.04, 0.88, 0.32, ry, baseCol);
      addBox(mx, 0.92, mz, L + 0.06, 0.09, 0.38, ry, capCol);
      if (withPillar) {
        addBox(x1, 1.3, z1, 0.5, 2.6, 0.5, ry, pillarCol);
        addBox(x1, 2.66, z1, 0.62, 0.14, 0.62, ry, capCol);
      }
      // Iron railing quad panel above plinth
      const yBot = 0.96, yTop = 2.55;
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute([
        x1, yBot, z1, x2, yBot, z2, x2, yTop, z2, x1, yTop, z1
      ], 3));
      q.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(4).fill([0, 1, 0]).flat(), 3));
      const uMax = Math.max(1, Math.round(L / 2.4));
      q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, uMax, 0, uMax, 1, 0, 1], 2));
      q.setIndex([0, 2, 1, 0, 3, 2]);
      railGeos.push(q.toNonIndexed());

      if (addCollision && player) {
        player.addBoxCollider({ x: mx, z: mz, hw: L * 0.5 + 0.05, hd: 0.2, cos: Math.cos(ry), sin: Math.sin(ry) });
      }
    };

    // 1) Continuous perimeter fences along the 5 real park boundary polygons
    const stepLen = 7.5;
    let segCounter = 0;
    for (const pk of Object.values(mapData.parks || {})) {
      const poly = pk && pk.p;
      if (!poly || poly.length < 3) continue;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const nSeg = Math.max(1, Math.round(edgeLen / stepLen));
        for (let s = 0; s < nSeg; s++) {
          const t0 = s / nSeg, t1 = (s + 1) / nSeg, tm = (t0 + t1) * 0.5;
          const x1 = a[0] + (b[0] - a[0]) * t0, z1 = a[1] + (b[1] - a[1]) * t0;
          const x2 = a[0] + (b[0] - a[0]) * t1, z2 = a[1] + (b[1] - a[1]) * t1;
          const mx = a[0] + (b[0] - a[0]) * tm, mz = a[1] + (b[1] - a[1]) * tm;
          segCounter++;
          // Openings where roads / footways / gates cross the boundary, plus lake crossings
          if (nearRoad(mx, mz, 5.0)) continue;
          if (nearRoad(x1, z1, 2.5) || nearRoad(x2, z2, 2.5)) continue;
          if (inWater(mx, mz)) continue;
          if (gates.some(g => Math.hypot(g.mx - mx, g.mz - mz) < 19 || Math.hypot(g.x - mx, g.z - mz) < 14)) continue;
          addFenceSeg(x1, z1, x2, z2, segCounter % 2 === 0);
          this.stats.boundarySegs++;
        }
      }
    }

    // 2) Wing walls flanking every entrance gate so gates connect directly into walls
    for (const g of gates) {
      let fx = g.x - g.mx, fz = g.z - g.mz;
      const fl = Math.hypot(fx, fz) || 1;
      fx /= fl; fz /= fl;
      const px = -fz, pz = fx; // perpendicular wing direction
      for (const side of [-1, 1]) {
        const sx = px * side, sz = pz * side;
        const wingSegs = 6, segW = 4.8;
        for (let k = 0; k < wingSegs; k++) {
          const d0 = 11.8 + k * segW, d1 = d0 + segW;
          const x1 = g.mx + sx * d0, z1 = g.mz + sz * d0;
          const x2 = g.mx + sx * d1, z2 = g.mz + sz * d1;
          const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
          if (nearRoad(mx, mz, 2.2) || inWater(mx, mz)) continue;
          if (gates.some(o => o.id !== g.id && Math.hypot(o.mx - mx, o.mz - mz) < 16)) continue;
          addFenceSeg(x1, z1, x2, z2, k === 0 || k === wingSegs - 1);
          this.stats.wingSegs++;
        }
      }
    }

    if (plinthGeos.length) {
      const plinth = new THREE.Mesh(mergeGeometries(plinthGeos, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
      plinth.castShadow = true; plinth.receiveShadow = true;
      this.group.add(plinth);
    }
    if (railGeos.length) {
      const railMat = new THREE.MeshStandardMaterial({ map: makeIronFenceTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.25 });
      const rails = new THREE.Mesh(mergeGeometries(railGeos, false), railMat);
      rails.castShadow = false; rails.receiveShadow = false;
      this.group.add(rails);
    }
    console.log('[Perimeter]', JSON.stringify(this.stats), 'colliders total:', player ? player.boxColliders.length : 0);
  }
}
