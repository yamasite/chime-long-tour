import { assetUrl, PARK_NAMES } from '../utils.js';

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.bgmMuted = false;
    this.currentBgmKey = 'bgm_happy';
    this.bgmTracks = {};
    this.ambientGain = null;
    this.noiseBuffer = null;
    this.narrationAudio = null;
    this.isSpeakingFallback = false;
    this.currentNarratingPoiId = null;
    this.onNarrationState = null; // callback({playing, poiId, statusText, timeText})

    this.soundSources = []; // {x, z, type}
    this.ambientTimers = { bird: 1.5, whoosh: 4, water: 0 };
    this.playerZone = 'transit';
    this.kidMode = false;
    this.kidByPoi = {};
    this.kidAllClips = {};
  }

  initOnUserGesture() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    this.started = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = this.bgmMuted ? 0 : 0.7;
      this.ambientGain.connect(this.ctx.destination);
      this._makeNoiseBuffer();

      // Create 2 BGM players from jimeng
      const specs = [
        { key: 'bgm_happy', src: 'assets/jimeng/bgm/bgm_happy.mp3', target: 0.32 },
        { key: 'bgm_jungle', src: 'assets/jimeng/bgm/bgm_jungle.mp3', target: 0.30 }
      ];
      for (const s of specs) {
        const a = new Audio(assetUrl(s.src));
        a.loop = true;
        a.volume = s.key === this.currentBgmKey ? s.target : 0;
        if (!this.bgmMuted) {
          a.play().catch(() => {});
        }
        this.bgmTracks[s.key] = { audio: a, target: s.target, curVol: a.volume };
      }
    } catch (e) {
      console.warn('AudioContext init failed', e);
    }
  }

  _makeNoiseBuffer() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 4;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // brown-ish noise
      d[i] = last * 3.2;
    }
    this.noiseBuffer = buf;
  }

  setSoundSources(list) { this.soundSources = list; }

  toggleBgm() {
    this.bgmMuted = !this.bgmMuted;
    if (this.bgmMuted) {
      Object.values(this.bgmTracks).forEach(t => { t.audio.volume = 0; });
      if (this.ambientGain) this.ambientGain.gain.value = 0;
    } else {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      Object.entries(this.bgmTracks).forEach(([k, t]) => {
        t.audio.play().catch(() => {});
      });
      if (this.ambientGain) this.ambientGain.gain.value = 0.7;
    }
    return !this.bgmMuted;
  }

  setActivePark(parkKey) {
    const wantBgm = (parkKey === 'safari' || parkKey === 'birds') ? 'bgm_jungle' : 'bgm_happy';
    if (wantBgm !== this.currentBgmKey) {
      this.currentBgmKey = wantBgm;
      const tr = this.bgmTracks[wantBgm];
      if (tr && this.bgmTracks[wantBgm] && tr.audio.paused && !this.bgmMuted) tr.audio.play().catch(() => {});
    }
    this.playerZone = parkKey;
  }


  setKidNarration(byPoi, allClips) {
    this.kidByPoi = byPoi || {};
    this.kidAllClips = allClips || {};
  }

  toggleKidMode(force) {
    this.kidMode = force !== undefined ? force : !this.kidMode;
    this.stopNarration();
    return this.kidMode;
  }

  playChime() {
    if (!this.ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    const now = this.ctx.currentTime;
    notes.forEach((f, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      const t0 = now + i * 0.11;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
      o.connect(g);
      g.connect(this.ambientGain && this.bgmMuted ? this.ctx.destination : (this.ambientGain || this.ctx.destination));
      o.start(t0); o.stop(t0 + 0.6);
    });
  }

  playFireworkBoom() {
    if (!this.ctx || this.bgmMuted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(320, now);
    lp.frequency.exponentialRampToValueAtTime(60, now + 0.8);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.55, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    src.connect(lp); lp.connect(g); g.connect(this.ambientGain);
    src.start(now); src.stop(now + 1.2);
  }


  startRideAmbience(kind = 'coaster') {
    this.stopRideAmbience();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.rideKind = kind;
    this.rideLastNote = 0;
    this.rideNoteIdx = 0;
    if (kind === 'coaster' || kind === 'pendulum' || kind === 'pirate' || kind === 'cable' || kind === 'train') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 0.9;
      bp.frequency.value = 400;
      const g = this.ctx.createGain();
      g.gain.value = 0.05;
      src.connect(bp); bp.connect(g); g.connect(this.ctx.destination);
      src.start();
      this.rideWindSrc = src;
      this.rideWindFilter = bp;
      this.rideWindGain = g;
    }
  }

  updateRideAmbience(windLevel = 0.3, speed = 10) {
    if (!this.ctx) return;
    if (this.rideWindGain) {
      this.rideWindGain.gain.setTargetAtTime(Math.min(0.4, 0.03 + windLevel * 0.3), this.ctx.currentTime, 0.12);
      this.rideWindFilter.frequency.setTargetAtTime(260 + windLevel * 1600, this.ctx.currentTime, 0.12);
    }
    const nowMs = performance.now();
    if (this.rideKind === 'carousel' && nowMs - this.rideLastNote > 290) {
      // gentle music-box melody
      const melody = [523.25, 659.25, 783.99, 1046.5, 987.77, 783.99, 659.25, 587.33];
      const f = melody[this.rideNoteIdx % melody.length];
      this.rideNoteIdx++;
      this.rideLastNote = nowMs;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      const t0 = this.ctx.currentTime;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.09, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(t0); o.stop(t0 + 0.6);
    } else if (this.rideKind === 'train' && nowMs - this.rideLastNote > Math.max(220, 460 - speed * 18)) {
      // soft rhythmic chug
      this.rideLastNote = nowMs;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(90, this.ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(45, this.ctx.currentTime + 0.09);
      g.gain.setValueAtTime(0.001, this.ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.12, this.ctx.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.12);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(); o.stop(this.ctx.currentTime + 0.14);
    } else if (this.rideKind === 'coaster' && nowMs - this.rideLastNote > Math.max(65, 240 - windLevel * 170)) {
      // subtle coaster wheel track clack
      this.rideLastNote = nowMs;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'square'; o.frequency.value = 180;
      g.gain.setValueAtTime(0.018, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.025);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(); o.stop(this.ctx.currentTime + 0.03);
    }
  }

  stopRideAmbience() {
    if (this.rideWindSrc) {
      try { this.rideWindSrc.stop(); } catch (_) {}
      this.rideWindSrc = null;
      this.rideWindGain = null;
    }
    this.rideKind = null;
  }

  playFeedSound() {
    if (!this.ctx) return;
    [659.25, 880, 1174.66].forEach((f, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      const t0 = this.ctx.currentTime + i * 0.09;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.12, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(t0); o.stop(t0 + 0.32);
    });
  }

  playFootstep() {
    if (!this.ctx || !this.noiseBuffer || this.bgmMuted || this.ctx.state !== 'running') return;
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 520 + Math.random() * 320;
    filt.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.038 + Math.random() * 0.012, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.085);
    src.connect(filt); filt.connect(g); g.connect(this.ctx.destination);
    src.start(t0, Math.random() * 0.8, 0.1);
  }

  playNarration(poi) {
    if (!poi) return;
    if (this.kidMode) {
      if (this.kidByPoi[poi.id]) {
        const clip = this.kidByPoi[poi.id];
        poi = { ...poi, narrationAudio: clip.audio, narrationText: clip.text };
      } else if (poi.id === '_welcome' && this.kidAllClips['kid_welcome']) {
        const clip = this.kidAllClips['kid_welcome'];
        poi = { ...poi, narrationAudio: clip.audio, narrationText: clip.text };
      } else if (!poi.narrationAudio) {
        const kidPrefix = `小朋友快看！这里是${poi.name}！`;
        poi = { ...poi, narrationText: kidPrefix + (poi.description || poi.narrationText || '').slice(0, 130) };
      }
    }
    this.stopNarration();
    this.currentNarratingPoiId = poi.id;
    if (this.bgmMuted) {
      // Even if BGM muted, allow voice narration but show notice? Keep narration independent & audible
      this._notifyNarration(true, '正在播放讲解（背景音乐静音中）');
    }

    const text = poi.narrationText || poi.description || poi.name;
    if (poi.narrationAudio) {
      const a = new Audio(assetUrl(poi.narrationAudio));
      this.narrationAudio = a;
      a.volume = 0.95;
      a.addEventListener('loadedmetadata', () => {
        if (this.narrationAudio !== a) return;
        const dur = isFinite(a.duration) ? Math.round(a.duration) : null;
        this._notifyNarration(true, dur ? `正在播放 · 全长 ${dur} 秒` : '正在播放语音讲解');
      });
      a.addEventListener('timeupdate', () => {
        if (this.narrationAudio !== a || !isFinite(a.duration)) return;
        const s = Math.floor(a.currentTime), e = Math.floor(a.duration);
        this._notifyNarration(true, `正在播放 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} / ${Math.floor(e / 60)}:${String(e % 60).padStart(2, '0')}`, text);
      });
      a.addEventListener('ended', () => {
        if (this.narrationAudio !== a) return;
        this.narrationAudio = null;
        this.currentNarratingPoiId = null;
        this._notifyNarration(false, '讲解完毕', text);
      });
      a.addEventListener('error', () => {
        if (this.narrationAudio !== a) return;
        this.narrationAudio = null;
        this._speakFallback(text);
      });
      a.play().then(() => {
        this._notifyNarration(true, '正在播放导游小隆讲解', text);
      }).catch(() => {
        this.narrationAudio = null;
        this._speakFallback(text);
      });
    } else {
      this._speakFallback(text);
    }
  }

  _speakFallback(text) {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = this.kidMode ? 1.13 : 1.08;
      u.pitch = this.kidMode ? 1.18 : 1.04;
      const voices = window.speechSynthesis.getVoices();
      const zhVoice = voices.find(v => /zh[-_]CN/i.test(v.lang) && /Tingting|Meijia|Yunxi|Xiaoxiao|Sin-ji|Google/i.test(v.name)) || voices.find(v => /^zh/i.test(v.lang));
      if (zhVoice) u.voice = zhVoice;
      this.isSpeakingFallback = true;
      u.onstart = () => this._notifyNarration(true, '智能语音朗读中', text);
      u.onend = () => {
        this.isSpeakingFallback = false;
        this.currentNarratingPoiId = null;
        this._notifyNarration(false, '讲解完毕', text);
      };
      u.onerror = () => {
        this.isSpeakingFallback = false;
        this._notifyNarration(false, '字幕展示中（当前浏览器不支持语音朗读）', text);
      };
      this._notifyNarration(true, '正在准备语音朗读…', text);
      window.speechSynthesis.speak(u);
    } else {
      this._notifyNarration(true, '阅读文字讲解（当前环境无语音合成）', text);
    }
  }

  stopNarration() {
    if (this.narrationAudio) {
      try { this.narrationAudio.pause(); } catch (_) {}
      this.narrationAudio = null;
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    this.isSpeakingFallback = false;
    const had = !!this.currentNarratingPoiId;
    this.currentNarratingPoiId = null;
    this._notifyNarration(false, had ? '已停止讲解' : '字幕已关闭');
    if (this.onNarrationState) this.onNarrationState({ playing: false, poiId: null, statusText: '已停止讲解', hideBar: true });
  }

  _notifyNarration(playing, statusText, textOverride) {
    if (this.onNarrationState) {
      this.onNarrationState({ playing, poiId: this.currentNarratingPoiId, statusText, text: textOverride || '' });
    }
  }

  playThunder() {
    if (!this.ctx || this.bgmMuted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Crack
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);
    lp.frequency.exponentialRampToValueAtTime(85, now + 2.6);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(1.3, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.35, now + 0.8);
    g.gain.exponentialRampToValueAtTime(0.001, now + 3.4);
    src.connect(lp); lp.connect(g); g.connect(this.ambientGain);
    src.start(now);
    src.stop(now + 3.5);
  }

  _playBirdChirp() {
    if (!this.ctx || this.bgmMuted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const baseF = 2200 + Math.random() * 1800;
    o.type = 'sine';
    o.frequency.setValueAtTime(baseF, now);
    o.frequency.exponentialRampToValueAtTime(baseF * 1.45, now + 0.07);
    o.frequency.exponentialRampToValueAtTime(baseF * 0.92, now + 0.14);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.05, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    o.connect(g); g.connect(this.ambientGain);
    o.start(now); o.stop(now + 0.18);
    // second quick note
    if (Math.random() < 0.6) {
      const o2 = this.ctx.createOscillator(), g2 = this.ctx.createGain();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(baseF * 1.1, now + 0.2);
      o2.frequency.exponentialRampToValueAtTime(baseF * 1.5, now + 0.28);
      g2.gain.setValueAtTime(0.001, now + 0.2);
      g2.gain.linearRampToValueAtTime(0.04, now + 0.22);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.31);
      o2.connect(g2); g2.connect(this.ambientGain);
      o2.start(now + 0.2); o2.stop(now + 0.33);
    }
  }

  _playCoasterWhoosh(gainAmt = 0.2) {
    if (!this.ctx || this.bgmMuted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(350, now);
    bp.frequency.exponentialRampToValueAtTime(1400, now + 0.7);
    bp.frequency.exponentialRampToValueAtTime(300, now + 2.0);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainAmt * 0.25, now + 0.65);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
    src.connect(bp); bp.connect(g); g.connect(this.ambientGain);
    src.start(now); src.stop(now + 2.2);
  }

  update(dt, playerPos, currentPark) {
    // BGM crossfade volumes
    if (!this.bgmMuted) {
      for (const [k, t] of Object.entries(this.bgmTracks)) {
        const targetV = k === this.currentBgmKey ? t.target : 0;
        t.curVol += (targetV - t.curVol) * Math.min(1, dt * 0.8);
        if (t.curVol < 0.005 && targetV === 0 && !t.audio.paused) t.audio.pause();
        if (t.curVol > 0.01 && t.audio.paused) t.audio.play().catch(() => {});
        t.audio.volume = Math.max(0, Math.min(1, t.curVol));
      }
    }

    if (!this.ctx || this.bgmMuted) return;
    if (this.ctx.state === 'suspended') return;

    // Compute proximity weights for ambient sound sources
    let dCoaster = Infinity, dWater = Infinity, dCircus = Infinity;
    for (const s of this.soundSources) {
      const d = Math.hypot(playerPos.x - s.x, playerPos.z - s.z);
      if (s.type === 'coaster' && d < dCoaster) dCoaster = d;
      if (s.type === 'water' && d < dWater) dWater = d;
    }

    const inNature = currentPark === 'safari' || currentPark === 'birds';
    this.ambientTimers.bird -= dt;
    if (this.ambientTimers.bird <= 0) {
      if (inNature || Math.random() < 0.55) this._playBirdChirp();
      this.ambientTimers.bird = inNature ? (0.9 + Math.random() * 2.2) : (4 + Math.random() * 6);
    }

    this.ambientTimers.whoosh -= dt;
    if (this.ambientTimers.whoosh <= 0) {
      if (dCoaster < 180) {
        const amt = 1 - dCoaster / 180;
        this._playCoasterWhoosh(amt);
      }
      this.ambientTimers.whoosh = 3.5 + Math.random() * 5;
    }
  }
}
