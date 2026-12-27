import * as THREE from 'three';
import { clamp } from '../utils.js';

export class PlayerController {
  constructor(camera, canvas, nav) {
    this.camera = camera;
    this.canvas = canvas;
    this.nav = nav;

    this.position = new THREE.Vector3(-130, 0, 850); // feet position
    this.velocityY = 0;
    this.eyeHeight = 1.85;
    this.groundHeightAt = null;
    this.flight = null;
    this._stepDist = 0;
    this.onStep = null;
    this.yaw = 0; // 0 = facing -Z (North)
    this.pitch = -0.04;
    this.roll = 0;

    this.baseSpeed = 10; // m/s virtual tour speed
    this.runMultiplier = 2.4;
    this.flySpeed = 42;
    this.flyMode = false;

    this.keys = {};
    this.enabled = false; // input active when touring & no modal open
    this.pointerLocked = false;
    this.dragging = false;
    this.dragMoved = false;
    this.lastPointer = { x: 0, y: 0 };
    this.sensitivity = 0.0022;

    this.colliders = []; // {x, z, r}
    this.boxColliders = [];
    this.autoPath = [];
    this.autoPathIndex = 0;
    this.autoWalking = false;
    this.onAutoWalkDone = null;

    // Touch joystick state
    this.touchMove = { x: 0, y: 0 };
    this.touchRun = false;
    this.touchJump = false;
    this.touchLookId = null;
    this.touchLookLast = { x: 0, y: 0 };

    this._bindEvents();
    this.syncCamera(0);
  }

  _bindEvents() {
    const c = this.canvas;

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === c;
      if (this.onPointerLockChange) this.onPointerLockChange(this.pointerLocked);
    });
    document.addEventListener('pointerlockerror', () => {
      this.pointerLocked = false;
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.pointerLocked) {
        this.yaw -= e.movementX * this.sensitivity;
        this.pitch = clamp(this.pitch - e.movementY * this.sensitivity, -1.42, 1.42);
      } else if (this.dragging) {
        const dx = e.clientX - this.lastPointer.x;
        const dy = e.clientY - this.lastPointer.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) this.dragMoved = true;
        this.yaw -= dx * this.sensitivity * 1.35;
        this.pitch = clamp(this.pitch - dy * this.sensitivity * 1.35, -1.42, 1.42);
        this.lastPointer = { x: e.clientX, y: e.clientY };
      }
    });

    c.addEventListener('mousedown', (e) => {
      if (!this.enabled || e.button !== 0) return;
      this.dragging = true;
      this.dragMoved = false;
      this.lastPointer = { x: e.clientX, y: e.clientY };
    });

    window.addEventListener('mouseup', () => {
      if (!this.dragging) return;
      const wasClick = !this.dragMoved;
      this.dragging = false;
      if (wasClick && this.enabled && !this.pointerLocked && !this._isTouchDevice()) {
        try {
          const p = c.requestPointerLock();
          if (p && p.catch) p.catch(() => {});
        } catch (_) {}
      }
    });

    // Mouse wheel adjusts speed multiplier
    c.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      this.baseSpeed = clamp(this.baseSpeed * factor, 3, 45);
      if (this.onSpeedChange) this.onSpeedChange(this.baseSpeed);
    }, { passive: true });

    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      this.keys[e.code] = true;
      if (this.enabled) {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
        if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
          // manual movement cancels auto-walk
          this.stopAutoWalk();
        }
        if (e.code === 'Space' && !this.flyMode) {
          if (this.position.y <= (this.groundHeightAt ? this.groundHeightAt(this.position.x, this.position.z) : 0) + 0.05) this.velocityY = 7.2;
        }
      }
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; });

    // Touch right-half screen look
    c.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        if (this.touchLookId === null) {
          this.touchLookId = t.identifier;
          this.touchLookLast = { x: t.clientX, y: t.clientY };
        }
      }
    }, { passive: true });
    c.addEventListener('touchmove', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        if (t.identifier === this.touchLookId) {
          const dx = t.clientX - this.touchLookLast.x;
          const dy = t.clientY - this.touchLookLast.y;
          this.yaw -= dx * 0.0042;
          this.pitch = clamp(this.pitch - dy * 0.0042, -1.42, 1.42);
          this.touchLookLast = { x: t.clientX, y: t.clientY };
        }
      }
    }, { passive: true });
    const endTouch = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.touchLookId) this.touchLookId = null;
      }
    };
    c.addEventListener('touchend', endTouch);
    c.addEventListener('touchcancel', endTouch);
  }

  _isTouchDevice() {
    return ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  }

  requestLock() {
    if (this._isTouchDevice()) return;
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (_) {}
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  setColliders(list) { this.colliders = list; }

  addBoxCollider(b) {
    b.ex = b.hw * Math.abs(b.cos) + b.hd * Math.abs(b.sin);
    b.ez = b.hw * Math.abs(b.sin) + b.hd * Math.abs(b.cos);
    this.boxColliders.push(b);
  }

  setFlyMode(v) {
    this.flyMode = v;
    this.velocityY = 0;
    if (v) {
      this.position.y = Math.max(this.position.y + this.eyeHeight + 55, 65);
      if (this.pitch > 0.3) this.pitch = -0.35;
      this.eyeHeight = 0;
    } else {
      this.position.y = this.groundHeightAt ? this.groundHeightAt(this.position.x, this.position.z) : 0;
      this.eyeHeight = 1.85;
      this.pitch = Math.max(-0.4, Math.min(0.2, this.pitch));
    }
  }

  // Teleport player to (x, z) on ground (or given y in fly mode), facing target (tx, tz) if provided
  findSafeSpot(x, z, maxR = 90) {
    if (this._canMoveTo(x, z)) return [x, z];
    for (let r = 4; r <= maxR; r += 3.5) {
      for (let deg = 0; deg < 360; deg += 12) {
        const rad = (deg * Math.PI) / 180;
        const nx = x + Math.cos(rad) * r, nz = z + Math.sin(rad) * r;
        if (this._canMoveTo(nx, nz)) return [nx, nz];
      }
    }
    return [x, z];
  }

  teleport(x, z, tx = null, tz = null, opts = {}) {
    this.flight = null;
    this.stopAutoWalk();
    if (!this.flyMode) {
      const safe = this.findSafeSpot(x, z);
      x = safe[0]; z = safe[1];
    }
    const gy = (!this.flyMode && this.groundHeightAt) ? this.groundHeightAt(x, z) : 0;
    this.position.set(x, this.flyMode ? Math.max(opts.flyY || 55, 10) : gy, z);
    this.velocityY = 0;
    if (tx !== null && tz !== null) {
      const dx = tx - x, dz = tz - z;
      if (Math.abs(dx) + Math.abs(dz) > 0.5) {
        this.yaw = Math.atan2(-dx, -dz);
      }
    }
    if (opts.pitch !== undefined) this.pitch = opts.pitch;
    else this.pitch = this.flyMode ? -0.32 : -0.03;
    this.syncCamera(0);
  }

  startAutoWalk(points, onDone = null) {
    if (!points || points.length === 0) return;
    // Filter out points already far behind / unreachable skip handled by path
    this.autoPath = points.slice();
    this.autoPathIndex = 0;
    this.autoWalking = true;
    this.onAutoWalkDone = onDone;
  }

  stopAutoWalk() {
    if (!this.autoWalking) return;
    this.autoWalking = false;
    this.autoPath = [];
    this.autoPathIndex = 0;
    if (this.onAutoWalkInterrupted) this.onAutoWalkInterrupted();
  }

  _canMoveTo(x, z) {
    if (!this.flyMode && !this.nav.isWalkable(x, z, 0.6)) return false;
    // World bounds
    if (x < -6150 || x > 1740 || z < -3620 || z > 1930) return false;
    // Circular colliders
    const pr = 0.8;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const dx = x - c.x, dz = z - c.z;
      if (Math.abs(dx) > c.r + pr + 1 || Math.abs(dz) > c.r + pr + 1) continue;
      if (dx * dx + dz * dz < (c.r + pr) * (c.r + pr)) return false;
    }
    if (!this.flyMode) {
      for (let i = 0; i < this.boxColliders.length; i++) {
        const b = this.boxColliders[i];
        const dx = x - b.x, dz = z - b.z;
        if (Math.abs(dx) > b.ex + pr || Math.abs(dz) > b.ez + pr) continue;
        const lx = dx * b.cos - dz * b.sin, lz = dx * b.sin + dz * b.cos;
        if (Math.abs(lx) < b.hw + pr && Math.abs(lz) < b.hd + pr) return false;
      }
    }
    return true;
  }

  _moveHorizontal(dx, dz) {
    const nx = this.position.x + dx;
    const nz = this.position.z + dz;
    if (this._canMoveTo(nx, nz)) {
      this.position.x = nx; this.position.z = nz;
      return true;
    }
    if (this._canMoveTo(nx, this.position.z)) {
      this.position.x = nx;
      return true;
    }
    if (this._canMoveTo(this.position.x, nz)) {
      this.position.z = nz;
      return true;
    }
    return false;
  }

  startFlightTo(x, z, tx = null, tz = null, opts = {}) {
    if (this.rideLock) { this.teleport(x, z, tx, tz); return; }
    if (this.flyMode) this.setFlyMode(false);
    const sx = this.position.x, sz = this.position.z;
    const dist = Math.hypot(x - sx, z - sz);
    if (dist < 5) {
      this.teleport(x, z, tx, tz);
      if (opts.onDone) opts.onDone();
      return;
    }
    const targetYaw = (tx !== null && tx !== undefined) ? Math.atan2(-(tx - x), -(tz - z)) : this.yaw;
    let dy = targetYaw - this.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const groundY = this.groundHeightAt ? this.groundHeightAt(x, z) : 0;
    this.flight = {
      sx, sz, x, z, startY: this.position.y, groundY, t: 0,
      dur: opts.duration || Math.min(4.0, 2.0 + dist / 210),
      peak: opts.peak || Math.min(92, Math.max(15, 13 + dist * 0.065)),
      yaw0: this.yaw, dyaw: dy, pitch0: this.pitch, pitch1: opts.pitch ?? -0.04,
      paused: false, onDone: opts.onDone || null
    };
  }

  update(dt) {
    if (this.rideLock) return;
    if (this.flight) {
      const f = this.flight;
      const cancelKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
      if (!f.paused && this.enabled && cancelKeys.some(k => this.keys[k])) {
        this.flight = null;
      } else {
        if (!f.paused) f.t += dt;
        const u = Math.min(1, f.t / f.dur);
        const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        const nx = f.sx + (f.x - f.sx) * e, nz = f.sz + (f.z - f.sz) * e;
        const groundNow = this.groundHeightAt ? this.groundHeightAt(nx, nz) : 0;
        const arc = Math.pow(Math.sin(Math.PI * u), 0.85) * f.peak;
        const y = (f.startY + (f.groundY - f.startY) * e) + arc;
        this.position.set(nx, Math.max(groundNow, y), nz);
        this.yaw = f.yaw0 + f.dyaw * e;
        this.pitch = f.pitch0 + (f.pitch1 - f.pitch0) * e - Math.sin(Math.PI * u) * 0.2;
        this.syncCamera(0);
        if (u >= 1 && !f.paused) {
          const cb = f.onDone;
          this.flight = null;
          this.position.set(f.x, f.groundY, f.z);
          this.yaw = f.yaw0 + f.dyaw; this.pitch = f.pitch1;
          if (cb) cb();
        }
        return;
      }
    }
    if (!this.enabled) {
      this.syncCamera(0);
      return;
    }
    let fwd = 0, strafe = 0, upDown = 0;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) fwd += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) fwd -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) strafe += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) strafe -= 1;

    // Touch joystick (y negative = up = forward)
    fwd += -this.touchMove.y;
    strafe += this.touchMove.x;
    if (this.touchJump && !this.flyMode && this.position.y <= (this.groundHeightAt ? this.groundHeightAt(this.position.x, this.position.z) : 0) + 0.05) this.velocityY = 7.2;
    if (this.flyMode) {
      if (this.keys['KeyE'] || this.touchJump) upDown += 1;
      if (this.keys['KeyQ']) upDown -= 1;
    }

    const sprint = this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.touchRun;
    const mag = Math.hypot(fwd, strafe);
    if (mag > 1) { fwd /= mag; strafe /= mag; }

    const speed = this.flyMode
      ? this.flySpeed * (sprint ? 2.6 : 1)
      : this.baseSpeed * (sprint ? this.runMultiplier : 1);

    const pxBefore = this.position.x, pzBefore = this.position.z;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);

    if (mag > 0.05) {
      const mx = (fx * fwd + rx * strafe) * speed * dt;
      const mz = (fz * fwd + rz * strafe) * speed * dt;
      if (this.flyMode) {
        this.position.x = clamp(this.position.x + mx, -6150, 1740);
        this.position.z = clamp(this.position.z + mz, -3620, 1930);
      } else {
        this._moveHorizontal(mx, mz);
      }
    }

    if (this.flyMode) {
      this.position.y = clamp(this.position.y + upDown * speed * 0.7 * dt, 8, 650);
    } else {
      // Gravity & jump
      const gy = this.groundHeightAt ? this.groundHeightAt(this.position.x, this.position.z) : 0;
      this.velocityY -= 20 * dt;
      this.position.y += this.velocityY * dt;
      if (this.position.y < gy || (this.velocityY <= 0 && this.position.y - gy < 0.45)) { this.position.y = gy; this.velocityY = 0; }
    }

    // Auto-walk along path
    if (this.autoWalking && this.autoPath.length > 0) {
      let target = this.autoPath[this.autoPathIndex];
      while (target && Math.hypot(target[0] - this.position.x, target[1] - this.position.z) < 3.2) {
        this.autoPathIndex++;
        if (this.autoPathIndex >= this.autoPath.length) {
          const cb = this.onAutoWalkDone;
          this.autoWalking = false;
          this.autoPath = [];
          this.autoPathIndex = 0;
          this.onAutoWalkDone = null;
          if (cb) cb();
          break;
        }
        target = this.autoPath[this.autoPathIndex];
      }
      if (this.autoWalking && target) {
        const dx = target[0] - this.position.x;
        const dz = target[1] - this.position.z;
        const desiredYaw = Math.atan2(-dx, -dz);
        let diff = desiredYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 5.5);
        // Look slightly toward target direction (soft pitch toward 0)
        this.pitch += (-0.04 - this.pitch) * Math.min(1, dt * 2);
        const wSpeed = (sprint ? 18 : 12.5) * dt;
        const mx = (dx / Math.hypot(dx, dz)) * wSpeed;
        const mz = (dz / Math.hypot(dx, dz)) * wSpeed;
        if (!this._moveHorizontal(mx, mz)) {
          // Stuck on obstacle not in path — advance index or stop
          this.autoPathIndex++;
          if (this.autoPathIndex >= this.autoPath.length) {
            this.autoWalking = false;
          }
        }
      }
    }

    const stepMoved = Math.hypot(this.position.x - pxBefore, this.position.z - pzBefore);
    if (!this.flyMode && stepMoved > 0.001 && stepMoved < 3) {
      this._stepDist += stepMoved;
      if (this._stepDist >= 3.1) { this._stepDist = 0; if (this.onStep) this.onStep(); }
    }
    this.syncCamera(dt);
  }

  syncCamera() {
    this.camera.position.set(this.position.x, this.position.y + this.eyeHeight, this.position.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = 0;
  }

  getForwardXZ() {
    return [-Math.sin(this.yaw), -Math.cos(this.yaw)];
  }
}
