import * as THREE from 'three';

// Google Earth Voyager / curated museum tour style auto-guided family experience
export class GuidedTour {
  constructor(scene, player, audio, ui, poiMap) {
    this.player = player; this.audio = audio; this.ui = ui; this.poiMap = poiMap;
    this.active = false; this.paused = false;
    this.idx = 0; this.phase = 'fly'; this.watchTime = 0;
    this.stops = this._buildStops();

    const bar = document.createElement('div');
    bar.className = 'ride-hud-bar guided-hud hidden';
    bar.innerHTML = `
      <div class="shuttle-info">
        <div class="ride-hud-title" id="guided-title">🎬 小隆姐姐带你游</div>
        <div class="ride-hud-status" id="guided-status">正在飞往第 1 站…</div>
      </div>
      <div class="shuttle-btns">
        <button class="shuttle-btn" id="guided-pause">⏸ 暂停</button>
        <button class="shuttle-btn" id="guided-next">⏭ 下一站</button>
        <button class="ride-hud-exit" id="guided-exit">🚪 结束巡游</button>
      </div>`;
    document.getElementById('app').appendChild(bar);
    this.bar = bar;
    bar.querySelector('#guided-pause').addEventListener('click', () => this.togglePause());
    bar.querySelector('#guided-next').addEventListener('click', () => { if (this.active) this._goToStop(this.idx + 1); });
    bar.querySelector('#guided-exit').addEventListener('click', () => this.stop());

    this._hudTimer = 0;
  }

  _buildStops() {
    const order = [
      'p_gate_south', 's_panda_land', 's_koala', 's_giraffe', 's_tiger_hill',
      's_flamingo', 's_swan_lake', 's_train_station', 'p_ferris', 'p_carousel', 'p_rocket'
    ];
    const out = [];
    for (const id of order) {
      const poi = this.poiMap.get(id);
      if (!poi) continue;
      let clip = this.audio.kidByPoi && this.audio.kidByPoi[id];
      if (id === 'p_gate_south' && !clip && this.audio.kidAllClips?.kid_welcome) clip = this.audio.kidAllClips.kid_welcome;
      if (id !== 'p_gate_south' && (!clip || !clip.audio)) continue;
      if (!clip) clip = { audio: null, text: poi.description || poi.name };
      out.push({ poi, clip });
    }
    return out;
  }

  start() {
    if (this.active) return;
    if (this.stops.length < 3) this.stops = this._buildStops();
    if (window.__chimelongApp?.rideManager?.active) window.__chimelongApp.rideManager.stopRide();
    if (window.__chimelongApp?.shuttleTour?.active) window.__chimelongApp.shuttleTour.stop();
    this.active = true; this.paused = false;
    window.__photoPoseActive = true;
    this.player.setFlyMode(false);
    this.player.enabled = false;
    this.player.rideLock = false;
    this.ui.closePoiDrawer(); this.ui.closeAllModals();
    document.getElementById('touch-controls').classList.add('riding');
    document.getElementById('crosshair').classList.add('hidden');
    this.bar.classList.remove('hidden');
    this.bar.querySelector('#guided-pause').textContent = '⏸ 暂停';
    this._goToStop(0);
  }

  _goToStop(index) {
    if (index >= this.stops.length) {
      this.ui.toast('🎬 恭喜完成长隆亲子精华巡游！全部精彩景点都看过啦', 7000);
      this.stop();
      return;
    }
    this.idx = index;
    const { poi } = this.stops[index];
    this.phase = 'fly'; this.watchTime = 0;
    const lx = poi.x - poi.mx, lz = poi.z - poi.mz, ll = Math.hypot(lx, lz) || 1;
    let vx = poi.x, vz = poi.z;
    for (const extra of [14, 9, 4, 0]) {
      const cx = poi.x + (lx / ll) * extra, cz = poi.z + (lz / ll) * extra;
      if (this.player._canMoveTo(cx, cz)) { vx = cx; vz = cz; break; }
    }
    const dist = Math.hypot(vx - this.player.position.x, vz - this.player.position.z);
    this.player.startFlightTo(vx, vz, poi.mx, poi.mz, { duration: Math.min(4.5, 2.4 + dist / 420), pitch: -0.04 });
    this._refreshTitles('🛫 飞行途中');
  }

  togglePause() {
    if (!this.active) return;
    this.paused = !this.paused;
    this.bar.querySelector('#guided-pause').textContent = this.paused ? '▶ 继续' : '⏸ 暂停';
    if (this.player.flight) this.player.flight.paused = this.paused;
    const a = this.audio.narrationAudio;
    if (a) { if (this.paused) a.pause(); else a.play().catch(() => {}); }
  }

  _refreshTitles(phaseText) {
    const { poi } = this.stops[this.idx] || {};
    const t = document.getElementById('guided-title');
    const s = document.getElementById('guided-status');
    if (t) t.textContent = `🎬 小隆姐姐亲子巡游 · 第 ${this.idx + 1}/${this.stops.length} 站`;
    if (s) s.textContent = phaseText || (poi ? poi.name : '');
  }

  update(dt, t) {
    if (!this.active) return;
    if (this.paused) return;
    if (this.phase === 'fly') {
      this._refreshTitles(`🛫 飞越乐园上空，即将抵达「${this.stops[this.idx].poi.name}」`);
      if (!this.player.flight) {
        // Arrived: start pre-recorded kid narration (with fallback text)
        this.phase = 'watch'; this.watchTime = 0;
        const { poi, clip } = this.stops[this.idx];
        this.audio.playNarration({ id: poi.id, name: poi.name, narrationAudio: clip.audio || null, narrationText: clip.text });
        this._refreshTitles(`🎧 ${poi.name} · 小隆姐姐讲解中（或拖动/按键自由欣赏）`);
      }
    } else {
      this.watchTime += dt;
      this._hudTimer -= dt;
      if (this._hudTimer <= 0) {
        this._hudTimer = 0.5;
        this._refreshTitles(`🎧 正在参观：${this.stops[this.idx].poi.name} · 讲完自动飞往下一站`);
      }
      const audioBusy = !!(this.audio.narrationAudio || this.audio.isSpeakingFallback);
      if ((this.watchTime > 4 && !audioBusy) || this.watchTime > 42) this._goToStop(this.idx + 1);
    }
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.player.flight = null;
    this.audio.stopNarration();
    window.__photoPoseActive = false;
    this.player.enabled = true;
    this.player.rideLock = false;
    this.bar.classList.add('hidden');
    document.getElementById('touch-controls').classList.remove('riding');
    document.getElementById('crosshair').classList.remove('hidden');
    this.ui.toast('🎬 已退出自动巡游，现在可以自由探索啦');
  }
}
