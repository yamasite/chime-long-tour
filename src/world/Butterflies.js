import * as THREE from 'three';

// Lightweight instanced butterflies that flutter around gardens near the visitor (2 draw calls)
export class Butterflies {
  constructor(scene, nav) {
    this.nav = nav;
    this.count = 48;
    this.anchorCount = 12;
    const wingGeoR = new THREE.PlaneGeometry(0.3, 0.24);
    wingGeoR.rotateX(-Math.PI / 2);
    wingGeoR.translate(0.15, 0, 0);
    const wingGeoL = new THREE.PlaneGeometry(0.3, 0.24);
    wingGeoL.rotateX(-Math.PI / 2);
    wingGeoL.translate(-0.15, 0, 0);

    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, side: THREE.DoubleSide, emissive: 0x222222 });
    this.wingR = new THREE.InstancedMesh(wingGeoR, mat, this.count);
    this.wingL = new THREE.InstancedMesh(wingGeoL, mat, this.count);
    this.wingR.frustumCulled = false; this.wingL.frustumCulled = false;
    scene.add(this.wingR, this.wingL);

    const colors = [0xffa500, 0xffd700, 0xff6fae, 0x7ce7ff, 0xffffff, 0xff8c42, 0xc4b5fd];
    const c = new THREE.Color();
    this.bugs = [];
    this.anchors = [];
    for (let i = 0; i < this.anchorCount; i++) this.anchors.push({ x: 0, z: 0, valid: false });
    for (let i = 0; i < this.count; i++) {
      const anchorIdx = i % this.anchorCount;
      c.setHex(colors[i % colors.length]);
      this.wingR.setColorAt(i, c);
      this.wingL.setColorAt(i, c);
      this.bugs.push({ anchorIdx, phase: i * 1.37, r: 1.2 + (i % 5) * 0.55, h: 0.8 + (i % 4) * 0.32, speed: 0.7 + (i % 3) * 0.25 });
    }
    this.dummy = new THREE.Object3D();
    this.wL = new THREE.Object3D(); this.wR = new THREE.Object3D();
    this.dummy.add(this.wL, this.wR);
    this._relocTimer = 0;
    this._time = 0;
  }

  _seedAnchors(px, pz) {
    for (const a of this.anchors) {
      for (let t = 0; t < 30; t++) {
        const ang = Math.random() * Math.PI * 2, r = 6 + Math.random() * 24;
        const x = px + Math.cos(ang) * r, z = pz + Math.sin(ang) * r;
        if (this.nav.isWalkable(x, z, 0)) { a.x = x; a.z = z; a.valid = true; break; }
      }
    }
  }

  update(dt, t, playerPos) {
    this._time = t;
    if (!this.anchors[0].valid) this._seedAnchors(playerPos.x, playerPos.z);
    this._relocTimer -= dt;
    if (this._relocTimer <= 0) {
      this._relocTimer = 1.2;
      for (const a of this.anchors) {
        if (!a.valid || Math.hypot(a.x - playerPos.x, a.z - playerPos.z) > 52) {
          a.valid = false;
          for (let k = 0; k < 16; k++) {
            const ang = Math.random() * Math.PI * 2, r = 10 + Math.random() * 26;
            const x = playerPos.x + Math.cos(ang) * r, z = playerPos.z + Math.sin(ang) * r;
            if (this.nav.isWalkable(x, z, 0)) { a.x = x; a.z = z; a.valid = true; break; }
          }
        }
      }
    }
    for (let i = 0; i < this.count; i++) {
      const b = this.bugs[i], a = this.anchors[b.anchorIdx];
      if (!a.valid) { this.dummy.scale.setScalar(0); } else { this.dummy.scale.setScalar(1); }
      const u = t * b.speed + b.phase;
      const x = a.x + Math.cos(u) * b.r + Math.sin(u * 2.3) * 0.6;
      const z = a.z + Math.sin(u) * b.r + Math.cos(u * 1.9) * 0.6;
      const y = b.h + Math.sin(u * 2.1) * 0.35;
      const nx = a.x + Math.cos(u + 0.08) * b.r, nz = a.z + Math.sin(u + 0.08) * b.r;
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0.12, Math.atan2(nx - x, nz - z), 0);
      const flap = Math.sin(t * 17 + b.phase) * 0.95;
      this.wR.rotation.set(0, 0, flap);
      this.wL.rotation.set(0, 0, -flap);
      this.dummy.updateMatrixWorld(true);
      this.wingR.setMatrixAt(i, this.wR.matrixWorld);
      this.wingL.setMatrixAt(i, this.wL.matrixWorld);
    }
    this.wingR.instanceMatrix.needsUpdate = true;
    this.wingL.instanceMatrix.needsUpdate = true;
  }
}
