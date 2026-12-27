// Walkability grid decode + collision + A* pathfinding with string-pull smoothing
export class GridNav {
  constructor(gridInfo) {
    this.minX = gridInfo.minX;
    this.minZ = gridInfo.minZ;
    this.cell = gridInfo.cell;
    this.nx = gridInfo.nx;
    this.nz = gridInfo.nz;
    const bin = atob(gridInfo.b64);
    this.bits = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) this.bits[i] = bin.charCodeAt(i);
    const total = this.nx * this.nz;
    this._g = new Float32Array(total);
    this._came = new Int32Array(total);
    this._stampArr = new Uint32Array(total);
    this._closedArr = new Uint32Array(total);
    this._stamp = 0;
    this.clearZones = [];
  }

  addClearZone(r) { this.clearZones.push(r); }

  isWalkableCell(gx, gz) {
    if (gx < 0 || gz < 0 || gx >= this.nx || gz >= this.nz) return false;
    const i = gz * this.nx + gx;
    return (this.bits[i >> 3] & (1 << (i & 7))) !== 0;
  }

  _inClearZone(x, z) {
    for (let i = 0; i < this.clearZones.length; i++) {
      const zc = this.clearZones[i];
      const dx = x - zc.x, dz = z - zc.z;
      if (Math.abs(dx) > zc.hw + zc.hd || Math.abs(dz) > zc.hw + zc.hd) continue;
      const lx = dx * zc.cos - dz * zc.sin, lz = dx * zc.sin + dz * zc.cos;
      if (Math.abs(lx) < zc.hw && Math.abs(lz) < zc.hd) return true;
    }
    return false;
  }

  _cellWalkable(gx, gz) {
    if (this.isWalkableCell(gx, gz)) return true;
    if (gx < 0 || gz < 0 || gx >= this.nx || gz >= this.nz) return false;
    const [wx, wz] = this.toWorld(gx, gz);
    return this._inClearZone(wx, wz);
  }

  isWalkable(x, z, radius = 0.8) {
    if (this._inClearZone(x, z)) return true;
    const c = this.cell;
    const gx0 = Math.floor((x - this.minX) / c);
    const gz0 = Math.floor((z - this.minZ) / c);
    if (!this.isWalkableCell(gx0, gz0)) return false;
    if (radius > 0) {
      const r = Math.floor(radius / c);
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dz * dz > (r + 0.5) * (r + 0.5)) continue;
          if (!this.isWalkableCell(gx0 + dx, gz0 + dz)) return false;
        }
      }
    }
    return true;
  }

  // World -> cell
  toCell(x, z) {
    return [
      Math.max(0, Math.min(this.nx - 1, Math.floor((x - this.minX) / this.cell))),
      Math.max(0, Math.min(this.nz - 1, Math.floor((z - this.minZ) / this.cell)))
    ];
  }

  toWorld(gx, gz) {
    return [this.minX + (gx + 0.5) * this.cell, this.minZ + (gz + 0.5) * this.cell];
  }

  findNearestWalkable(x, z, maxCells = 16) {
    const [gx, gz] = this.toCell(x, z);
    if (this.isWalkableCell(gx, gz)) return [x, z];
    for (let r = 1; r <= maxCells; r++) {
      let best = null;
      let bestD = Infinity;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const cx = gx + dx, cz = gz + dz;
          if (this.isWalkableCell(cx, cz)) {
            const [wx, wz] = this.toWorld(cx, cz);
            const d = (wx - x) ** 2 + (wz - z) ** 2;
            if (d < bestD) { bestD = d; best = [wx, wz]; }
          }
        }
      }
      if (best) return best;
    }
    return [x, z];
  }

  // Check straight-line walkability (Bresenham-ish sampling every cell/2)
  hasLineOfSight(x0, z0, x1, z1) {
    const dist = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.ceil(dist / (this.cell * 0.5));
    if (steps <= 1) return true;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      if (!this.isWalkable(x, z, 0)) return false;
    }
    return true;
  }

  // A* on 8-connected grid; returns array of [x,z] world waypoints (excluding start, including goal)
  findPath(sx, sz, tx, tz, maxIterations = 45000) {
    const [sgx, sgz] = this.toCell(sx, sz);
    const [tgx0, tgz0] = this.toCell(tx, tz);
    const tStart = this.toWorld(sgx, sgz);
    let tgx = tgx0, tgz = tgz0;
    if (!this._cellWalkable(tgx, tgz)) {
      const near = this.findNearestWalkable(tx, tz, 14);
      [tgx, tgz] = this.toCell(near[0], near[1]);
    }
    if (!this._cellWalkable(sgx, sgz) || !this._cellWalkable(tgx, tgz)) return [];
    if (this.hasLineOfSight(sx, sz, tx, tz)) return [[tx, tz]];

    const nx = this.nx;
    this._stamp = (this._stamp + 1) >>> 0 || 1;
    const ST = this._stamp;
    const stampArr = this._stampArr, closedArr = this._closedArr;
    const gScore = this._g, cameFrom = this._came;
    const heapF = [], heapI = [];
    const pushHeap = (f, idx) => {
      let i = heapF.length;
      heapF.push(f); heapI.push(idx);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= f) break;
        heapF[i] = heapF[p]; heapI[i] = heapI[p];
        i = p;
      }
      heapF[i] = f; heapI[i] = idx;
    };
    const popHeap = () => {
      const topI = heapI[0];
      const lastF = heapF.pop(), lastI = heapI.pop();
      if (heapF.length > 0) {
        let i = 0;
        while (true) {
          const l = i * 2 + 1, r = l + 1;
          if (l >= heapF.length) break;
          let m = l;
          if (r < heapF.length && heapF[r] < heapF[l]) m = r;
          if (heapF[m] >= lastF) break;
          heapF[i] = heapF[m]; heapI[i] = heapI[m];
          i = m;
        }
        heapF[i] = lastF; heapI[i] = lastI;
      }
      return topI;
    };
    const sIdx = sgz * nx + sgx;
    const tIdx = tgz * nx + tgx;
    gScore[sIdx] = 0; stampArr[sIdx] = ST; cameFrom[sIdx] = -1;
    pushHeap(Math.hypot(tgx - sgx, tgz - sgz), sIdx);
    const dirs = [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,1.4142],[1,-1,1.4142],[-1,1,1.4142],[-1,-1,1.4142]];
    let found = false;
    let iter = 0;
    while (heapF.length > 0 && iter < maxIterations) {
      iter++;
      const cur = popHeap();
      if (cur === tIdx) { found = true; break; }
      if (closedArr[cur] === ST) continue;
      closedArr[cur] = ST;
      const cx = cur % nx, cz = (cur / nx) | 0;
      for (let k = 0; k < 8; k++) {
        const [dx, dz, cost] = dirs[k];
        const nx2 = cx + dx, nz2 = cz + dz;
        if (!this._cellWalkable(nx2, nz2)) continue;
        if (dx !== 0 && dz !== 0 && (!this._cellWalkable(cx + dx, cz) || !this._cellWalkable(cx, cz + dz))) continue;
        const ni = nz2 * nx + nx2;
        if (closedArr[ni] === ST) continue;
        const ng = gScore[cur] + cost;
        if (stampArr[ni] !== ST || ng < gScore[ni]) {
          stampArr[ni] = ST;
          gScore[ni] = ng;
          cameFrom[ni] = cur;
          pushHeap(ng + Math.hypot(tgx - nx2, tgz - nz2) * 1.05, ni);
        }
      }
    }
    if (!found) return [];
    const cells = [];
    let cur = tIdx;
    while (cur !== -1 && cur !== sIdx) {
      cells.push(cur);
      cur = cameFrom[cur];
      if (cells.length > 30000) break;
    }
    cells.reverse();
    const pts = cells.map(idx => this.toWorld(idx % nx, (idx / nx) | 0));
    // string-pull smoothing
    const smooth = [];
    let anchor = [sx, sz];
    let i = 0;
    while (i < pts.length) {
      let far = i;
      for (let j = Math.min(pts.length - 1, i + 45); j > i; j--) {
        if (this.hasLineOfSight(anchor[0], anchor[1], pts[j][0], pts[j][1])) {
          far = j;
          break;
        }
      }
      smooth.push(pts[far]);
      anchor = pts[far];
      i = far + 1;
    }
    if (this.hasLineOfSight(smooth.length ? smooth[smooth.length - 1][0] : sx, smooth.length ? smooth[smooth.length - 1][1] : sz, tx, tz)) {
      smooth.push([tx, tz]);
    }
    return smooth;
  }
}
