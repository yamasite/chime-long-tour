import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Merge direct child static meshes sharing material into spatial batches (keeps shared materials/animations intact)
export function mergeDirectMeshes(group, { cellSize = 600, namePrefix = 'StaticChunk' } = {}) {
  group.updateMatrixWorld(true);
  const buckets = new Map();
  let before = 0;
  for (const obj of [...group.children]) {
    if (!obj.isMesh || obj.isInstancedMesh || obj.userData.dynamic || obj.userData.noMerge) continue;
    if (!obj.geometry || !obj.geometry.attributes.position || obj.geometry.morphAttributes?.position) continue;
    before++;
    const mat = Array.isArray(obj.material) ? null : obj.material;
    if (!mat) continue;
    // World center for spatial bucketing so frustum culling still works
    obj.geometry.computeBoundingBox();
    const bb = obj.geometry.boundingBox;
    const cx0 = (bb.min.x + bb.max.x) * 0.5, cz0 = (bb.min.z + bb.max.z) * 0.5;
    const c = new THREE.Vector3(cx0, 0, cz0).applyMatrix4(obj.matrixWorld);
    const ck = cellSize > 0 ? `${Math.floor(c.x / cellSize)},${Math.floor(c.z / cellSize)}` : 'all';
    const sig = JSON.stringify({ t: mat.type, c: mat.color ? mat.color.getHex() : 0, r: mat.roughness ?? -1, m: mat.metalness ?? -1, map: mat.map ? mat.map.uuid : 0, em: mat.emissive ? mat.emissive.getHex() : 0, ei: mat.emissiveIntensity ?? 1, tr: !!mat.transparent, op: mat.opacity ?? 1, vc: !!mat.vertexColors });
    const key = `${sig}_${ck}_${obj.castShadow ? 1 : 0}_${obj.receiveShadow ? 1 : 0}`;
    if (!buckets.has(key)) buckets.set(key, { mat, cast: obj.castShadow, recv: obj.receiveShadow, items: [] });
    buckets.get(key).items.push(obj);
  }

  let after = 0;
  for (const b of buckets.values()) {
    if (b.items.length < 2) { after += b.items.length; continue; }
    const geos = [];
    for (const m of b.items) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!b.mat.vertexColors && g.attributes.color) g.deleteAttribute('color');
      if (b.mat.vertexColors && !g.attributes.color) {
        const n = g.attributes.position.count;
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      }
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    if (merged) {
      const mesh = new THREE.Mesh(merged, b.mat);
      mesh.castShadow = b.cast; mesh.receiveShadow = b.recv;
      mesh.name = namePrefix;
      group.add(mesh);
      after++;
      for (const m of b.items) group.remove(m);
    } else {
      after += b.items.length;
    }
  }
  return { before, after };
}


// Merge all static meshes inside a subtree (across nested groups), excluding moving roots in excludeSet
export function mergeSubtreeStatic(root, excludeSet = new Set(), cellSize = 260) {
  root.updateMatrixWorld(true);
  const meshes = [];
  const walk = (node) => {
    if (node !== root && excludeSet.has(node)) return;
    if (node.isMesh) {
      if (!node.isInstancedMesh && !node.userData.dynamic && node.geometry && node.geometry.attributes.position && !node.geometry.morphAttributes?.position && !Array.isArray(node.material)) meshes.push(node);
      return;
    }
    if (node.isLight || node.isPoints || node.isLine) return;
    for (const c of [...node.children]) walk(c);
  };
  walk(root);

  const buckets = new Map();
  const tmpC = new THREE.Vector3();
  for (const m of meshes) {
    const mat = m.material;
    m.geometry.computeBoundingBox();
    const bb = m.geometry.boundingBox;
    tmpC.set((bb.min.x + bb.max.x) * 0.5, 0, (bb.min.z + bb.max.z) * 0.5).applyMatrix4(m.matrixWorld);
    const ck = cellSize > 0 ? `${Math.floor(tmpC.x / cellSize)},${Math.floor(tmpC.z / cellSize)}` : 'all';
    const sig = JSON.stringify({ t: mat.type, c: mat.color ? mat.color.getHex() : 0, r: mat.roughness ?? -1, m: mat.metalness ?? -1, map: mat.map ? mat.map.uuid : 0, em: mat.emissive ? mat.emissive.getHex() : 0, ei: mat.emissiveIntensity ?? 1, tr: !!mat.transparent, op: mat.opacity ?? 1, vc: !!mat.vertexColors });
    const key = `${sig}_${ck}_${m.castShadow ? 1 : 0}_${m.receiveShadow ? 1 : 0}`;
    if (!buckets.has(key)) buckets.set(key, { mat, cast: m.castShadow, recv: m.receiveShadow, items: [] });
    buckets.get(key).items.push(m);
  }

  const container = new THREE.Group();
  container.name = 'MergedSubtreeStatic';
  root.add(container);
  let mergedCount = 0;
  for (const b of buckets.values()) {
    if (b.items.length < 2) continue;
    const geos = [];
    for (const m of b.items) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!b.mat.vertexColors && g.attributes.color) g.deleteAttribute('color');
      if (b.mat.vertexColors && !g.attributes.color) {
        const n = g.attributes.position.count;
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      }
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast; mesh.receiveShadow = b.recv;
    mesh.name = 'SubBatch';
    container.add(mesh);
    mergedCount++;
    for (const m of b.items) if (m.parent) m.parent.remove(m);
  }
  // Prune empty groups (except container and moving roots)
  const prune = (node) => {
    for (const c of [...node.children]) prune(c);
    if (node !== root && node !== container && (node.isGroup || node.type === 'Object3D' || node.type === 'Scene') && node.children.length === 0 && !excludeSet.has(node)) {
      if (node.parent) node.parent.remove(node);
    }
  };
  prune(root);
  return { candidates: meshes.length, mergedMeshes: mergedCount };
}
