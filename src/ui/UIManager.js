import * as THREE from 'three';
import { assetUrl, CATEGORY_META, STATUS_META, PARK_NAMES, formatDist, esc, clamp } from '../utils.js';
import { WEATHER_PRESETS } from '../weather/WeatherManager.js';

const OFFICIAL_MAPS = [
  { name: '广州长隆度假区总图', src: 'assets/maps/resort_map.jpg' },
  { name: '长隆欢乐世界地图', src: 'assets/maps/paradise_map.jpg' },
  { name: '长隆野生动物世界地图', src: 'assets/maps/safari_map.jpg' },
  { name: '长隆水上乐园地图', src: 'assets/maps/waterpark_map.jpg' },
  { name: '长隆飞鸟乐园地图', src: 'assets/maps/birdspark_map.jpg' }
];

export class UIManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.tourStarted = false;
    this.modalOpen = null; // current modal id
    this.currentPoi = null;
    this.photoIdx = 0;
    this.activeMapTab = 'live';
    this.officialMapIdx = 0;
    this.officialScale = 1;
    this.officialOffset = { x: 0, y: 0 };
    this.poiSearch = '';
    this.poiParkFilter = 'all';
    this.heightVal = 1.2;
    this.heightOnlyOpen = true;
    this.activeRoute = null; // { route, stepIdx }
    this.currentNavTarget = null;
    this.currentNavPath = [];
    this.labelsVisible = true;
    this.lastLabelUpdate = 0;
    this.lastMinimapUpdate = 0;
    this.nearbyPoi = null;
    this.showBodyHeightOpen = true;

    this.$ = (id) => document.getElementById(id);
    this._init3DOverlays();
    this._bindBasicEvents();
    this._bindMapEvents();
    this._buildWelcome();
    this._buildQuickTravel();
    this._buildFiltersAndLegend();
    this._buildRoutes();
    this._renderShowsTab('shows');
    this._renderInfoTab('tickets');
    this._renderWeatherModal();
    this._syncWeatherChip(ctx.weather.getInfo());
    this._bindTouchControls();

    ctx.audio.onNarrationState = (st) => this._onNarrationState(st);
    ctx.weather.onChange = (info) => {
      this._syncWeatherChip(info);
      this._renderWeatherModal();
      const wp = this.$('welcome-weather');
      if (wp) {
        wp.textContent = `${info.icon} 广州当地实时：${info.kindLabel} ${info.temp}°C（体感 ${info.feelsLike}°C · 风 ${Math.round(info.windKmph)}km/h）`;
      }
    };
  }

  // ================= 3D Labels & Nav Line =================
  _init3DOverlays() {
    const { scene } = this.ctx;
    this.labelGroup = new THREE.Group();
    scene.add(this.labelGroup);
    this.labelPool = [];
    for (let i = 0; i < 16; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 384; canvas.height = 88;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, opacity: 0.95 });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      sp.renderOrder = 999;
      this.labelGroup.add(sp);
      this.labelPool.push({ sprite: sp, canvas, tex, poiId: null, lastText: '' });
    }

    // 3D route line & destination beacon
    this.routeLineGroup = new THREE.Group();
    scene.add(this.routeLineGroup);
    this.navBeaconGroup = new THREE.Group();
    const beamGeo = new THREE.CylinderGeometry(2.2, 3.6, 110, 24, 1, true);
    beamGeo.translate(0, 55, 0);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    this.beaconBeam = new THREE.Mesh(beamGeo, beamMat);
    const ringGeo = new THREE.TorusGeometry(6, 0.5, 10, 40);
    ringGeo.rotateX(Math.PI / 2);
    this.beaconRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }));
    this.beaconRing.position.y = 0.6;
    this.navBeaconGroup.add(this.beaconBeam, this.beaconRing);
    this.navBeaconGroup.visible = false;
    scene.add(this.navBeaconGroup);

    // moving chevron dots along route
    const dotGeo = new THREE.ConeGeometry(0.85, 2.2, 8);
    dotGeo.rotateX(Math.PI / 2);
    this.flowDots = new THREE.InstancedMesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }), 36);
    this.flowDots.frustumCulled = false;
    this.flowDots.count = 0;
    scene.add(this.flowDots);
  }

  _drawLabelCanvas(canvas, poi, distText) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    // shadow pill
    ctx.fillStyle = poi.id === this.currentNavTarget ? 'rgba(14, 116, 144, 0.94)' : 'rgba(15, 27, 48, 0.86)';
    const r = 26;
    ctx.beginPath();
    ctx.moveTo(r, 4);
    ctx.lineTo(W - r, 4);
    ctx.quadraticCurveTo(W - 4, 4, W - 4, r);
    ctx.lineTo(W - 4, H - r);
    ctx.quadraticCurveTo(W - 4, H - 4, W - r, H - 4);
    ctx.lineTo(W / 2 + 14, H - 4);
    ctx.lineTo(W / 2, H - 22);
    ctx.lineTo(W / 2 - 14, H - 4);
    ctx.lineTo(r, H - 4);
    ctx.quadraticCurveTo(4, H - 4, 4, H - r);
    ctx.lineTo(4, r);
    ctx.quadraticCurveTo(4, 4, r, 4);
    ctx.fill();

    const meta = CATEGORY_META[poi.category] || CATEGORY_META.ride;
    // color bar on left
    ctx.fillStyle = meta.color;
    ctx.beginPath();
    ctx.arc(32, 42, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '24px "Apple Color Emoji", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(meta.icon, 32, 44);

    ctx.textAlign = 'left';
    ctx.font = '700 30px "PingFang SC", sans-serif';
    ctx.fillStyle = '#ffffff';
    let name = poi.name.length > 11 ? poi.name.slice(0, 11) + '…' : poi.name;
    ctx.fillText(name, 60, 36);
    ctx.font = '600 22px "PingFang SC", sans-serif';
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText(distText, 60, 67);
  }

  _updateLabels(playerPos) {
    if (!this.tourStarted || !this.labelsVisible) {
      for (const l of this.labelPool) l.sprite.visible = false;
      return;
    }
    // pick nearest POIs with priority for big categories
    const weightMap = { ride: 0, animal: 0, gate: -40, show: -20, hotel: -40, transport: -40, dining: 30, service: 60, landmark: 0 };
    const cands = [];
    for (const p of this.ctx.pois) {
      const d = Math.hypot(p.x - playerPos.x, p.z - playerPos.z);
      if (d > 900) continue;
      const score = d + (weightMap[p.category] || 0);
      cands.push({ p, d, score });
    }
    cands.sort((a, b) => a.score - b.score);
    const chosen = cands.slice(0, this.labelPool.length);
    const now = performance.now();

    for (let i = 0; i < this.labelPool.length; i++) {
      const slot = this.labelPool[i];
      if (i >= chosen.length) { slot.sprite.visible = false; continue; }
      const { p, d } = chosen[i];
      // avoid placing label too close to camera (blocks view) or very far overlapping cluster: keep distance >= 26m
      if (d < 24) { slot.sprite.visible = false; continue; }
      // label height above POI anchor (model at mx,mz or marker at x,z: place above model when tall ride)
      const ly = (p.model && ['circus_dome', 'panda_hotel', 'chimelong_hotel', 'hotel_generic', 'ferris_wheel', 'drop_tower', 'pendulum'].includes(p.model.type))
        ? 54 : (p.model && p.model.type && p.model.type.includes('coaster') ? 52 : 15);
      // blend between model pos and marker pos for label x,z
      const lx = p.mx * 0.65 + p.x * 0.35;
      const lz = p.mz * 0.65 + p.z * 0.35;
      slot.sprite.position.set(lx, ly, lz);
      const w = clamp(d * 0.085, 9, 46);
      slot.sprite.scale.set(w, w * (88 / 384), 1);
      const txt = d > 1000 ? `${(d / 1000).toFixed(1)}km` : `${Math.round(d)}m`;
      const key = `${p.id}_${txt}_${p.status}`;
      if (slot.lastText !== key || now - this.lastLabelUpdate > 700) {
        this._drawLabelCanvas(slot.canvas, p, txt);
        slot.tex.needsUpdate = true;
        slot.lastText = key;
      }
      slot.sprite.visible = true;
    }
    this.lastLabelUpdate = now;
  }

  _drawNav3DLine(points) {
    // Clear previous line & flow path points
    if (this.currentLineMesh) {
      this.routeLineGroup.remove(this.currentLineMesh);
      this.currentLineMesh.geometry.dispose();
      this.currentLineMesh = null;
    }
    this.navPolyline = points || [];
    if (points && points.length >= 2) {
      const pts3 = [];
      // include player current position at start
      const pp = this.ctx.player.position;
      pts3.push(new THREE.Vector3(pp.x, 0.7, pp.z));
      for (const [x, z] of points) pts3.push(new THREE.Vector3(x, 0.7, z));
      const geo = new THREE.BufferGeometry().setFromPoints(pts3);
      const mat = new THREE.LineBasicMaterial({ color: 0x0ea5e9, linewidth: 4, transparent: true, opacity: 0.95 });
      this.currentLineMesh = new THREE.Line(geo, mat);
      this.currentLineMesh.renderOrder = 10;
      this.routeLineGroup.add(this.currentLineMesh);
      // precompute polyline cumulative lengths for flow dots
      this._polySegs = [];
      let total = 0;
      for (let i = 0; i < pts3.length - 1; i++) {
        const a = pts3[i], b = pts3[i + 1];
        const l = Math.hypot(b.x - a.x, b.z - a.z);
        if (l < 0.01) continue;
        this._polySegs.push({ a, b, l, start: total });
        total += l;
      }
      this._polyTotal = total;
    } else {
      this.flowDots.count = 0;
    }
  }

  _updateNavFlow(t) {
    if (!this.navPolyline || !this.navPolyline.length || !this._polySegs || !this._polySegs.length) {
      this.flowDots.count = 0;
      return;
    }
    const spacing = 9;
    const nDots = Math.min(36, Math.floor(this._polyTotal / spacing));
    const dummy = new THREE.Object3D();
    const speed = 14; // m/s flowing forward along route
    for (let i = 0; i < nDots; i++) {
      const dist = ((i * spacing + t * speed) % this._polyTotal);
      // find segment
      let seg = this._polySegs[this._polySegs.length - 1];
      for (const s of this._polySegs) {
        if (dist >= s.start && dist <= s.start + s.l) { seg = s; break; }
      }
      const u = (dist - seg.start) / seg.l;
      const x = seg.a.x + (seg.b.x - seg.a.x) * u;
      const z = seg.a.z + (seg.b.z - seg.a.z) * u;
      dummy.position.set(x, 1.05 + Math.sin(t * 5 + i * 0.6) * 0.15, z);
      dummy.rotation.set(0, Math.atan2(seg.b.x - seg.a.x, seg.b.z - seg.a.z), 0);
      dummy.updateMatrix();
      this.flowDots.setMatrixAt(i, dummy.matrix);
    }
    this.flowDots.count = nDots;
    this.flowDots.instanceMatrix.needsUpdate = true;
  }

  // ================= Basic Bindings =================
  _bindBasicEvents() {
    const ctx = this.ctx;

    this.$('btn-start-tour').addEventListener('click', () => this.startTour('metro', false));
    this.$('btn-start-aerial').addEventListener('click', () => this.startTour('metro', true));
    this.$('welcome-screen').style.display = '';

    document.querySelectorAll('.close-btn[data-close]').forEach(btn => {
      btn.addEventListener('click', () => this.closeModal(btn.dataset.close));
    });
    this.$('panel-backdrop').addEventListener('click', () => {
      // If poi drawer open only, close drawer; else close modal
      if (this.modalOpen) this.closeAllModals();
    });

    document.querySelectorAll('.nav-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.panel;
        const mapFor = { map: 'map-modal', pois: 'map-modal', routes: 'routes-modal', shows: 'shows-modal', info: 'info-modal' };
        const id = mapFor[p];
        if (this.modalOpen === id) this.closeAllModals();
        else {
          if (p === 'pois') { this.openModal('map-modal'); this.switchMapTab('live'); }
          else this.openModal(id);
          if (p === 'pois') this.$('poi-search-input').focus();
        }
      });
    });

    this.$('poi-drawer-close').addEventListener('click', () => this.closePoiDrawer());
    this.$('poi-photo-main').addEventListener('click', () => {
      if (!this.currentPoi || !this.currentPoi.photos.length) return;
      const ph = this.currentPoi.photos[this.photoIdx] || this.currentPoi.photos[0];
      this.$('lightbox-img').src = assetUrl(ph.src);
      this.$('lightbox').classList.remove('hidden');
    });
    this.$('lightbox-close').addEventListener('click', () => this.$('lightbox').classList.add('hidden'));
    this.$('lightbox').addEventListener('click', (e) => { if (e.target.id === 'lightbox') e.target.classList.add('hidden'); });
    this.$('poi-photo-prev').addEventListener('click', () => this.stepPhoto(-1));
    this.$('poi-photo-next').addEventListener('click', () => this.stepPhoto(1));

    this.$('btn-poi-narrate').addEventListener('click', () => {
      if (!this.currentPoi) return;
      if (ctx.audio.currentNarratingPoiId === this.currentPoi.id && (ctx.audio.narrationAudio || ctx.audio.isSpeakingFallback)) {
        ctx.audio.stopNarration();
      } else {
        ctx.audio.playNarration(this.currentPoi);
      }
    });
    this.$('btn-narration-stop').addEventListener('click', () => ctx.audio.stopNarration());

    this.$('btn-poi-navigate').addEventListener('click', () => {
      if (!this.currentPoi) return;
      const poi = this.currentPoi;
      this.closePoiDrawer();
      this.closeAllModals();
      this.ctx.onNavigateToPoi(poi);
    });
    this.$('btn-poi-ride').addEventListener('click', () => {
      if (this.currentPoi && this.ctx.onRidePoi) this.ctx.onRidePoi(this.currentPoi);
    });
    this.$('btn-poi-feed').addEventListener('click', () => {
      if (this.currentPoi && this.ctx.onFeedPoi) this.ctx.onFeedPoi(this.currentPoi);
    });
    this.$('btn-poi-enter').addEventListener('click', () => {
      if (this.currentPoi && this.ctx.onEnterIndoor) this.ctx.onEnterIndoor(this.currentPoi.id);
    });
    this.$('btn-companion-toggle').addEventListener('click', (e) => {
      if (this.ctx.onToggleCompanion) e.currentTarget.classList.toggle('active', this.ctx.onToggleCompanion());
    });
    this.$('btn-feed-action').addEventListener('click', () => {
      if (this.ctx.onFeedNearby) this.ctx.onFeedNearby();
    });
    this.$('btn-poi-teleport').addEventListener('click', () => {
      if (!this.currentPoi) return;
      const poi = this.currentPoi;
      this.closePoiDrawer();
      this.closeAllModals();
      this.ctx.onTeleportPoi(poi, true);
    });

    // Minimap controls
    this.$('btn-minimap-north').addEventListener('click', (e) => {
      e.stopPropagation();
      ctx.mapRenderer.mmRotate = !ctx.mapRenderer.mmRotate;
      this.$('btn-minimap-north').textContent = ctx.mapRenderer.mmRotate ? '向↑' : '北↑';
    });
    this.$('btn-minimap-zoom').addEventListener('click', (e) => {
      e.stopPropagation();
      ctx.mapRenderer.mmScaleIndex = (ctx.mapRenderer.mmScaleIndex + 1) % 3;
    });
    this.$('btn-minimap-expand').addEventListener('click', () => this.openModal('map-modal'));
    this.$('minimap-canvas').addEventListener('click', () => this.openModal('map-modal'));

    // Map modal tabs
    document.querySelectorAll('.mtab').forEach(btn => {
      btn.addEventListener('click', () => this.switchMapTab(btn.dataset.mtab));
    });

    // POI search & status filters
    this.$('poi-search-input').addEventListener('input', (e) => {
      this.poiSearch = e.target.value.trim();
      this.refreshPoiList();
    });
    this.$('poi-status-filter').addEventListener('change', (e) => {
      ctx.mapRenderer.statusFilter = e.target.value;
      this.refreshPoiList();
    });

    // Sub tabs
    document.querySelectorAll('#shows-subtabs .stab').forEach(b => {
      b.addEventListener('click', () => {
        document.querySelectorAll('#shows-subtabs .stab').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        this._renderShowsTab(b.dataset.stab);
      });
    });
    document.querySelectorAll('#info-subtabs .stab').forEach(b => {
      b.addEventListener('click', () => {
        document.querySelectorAll('#info-subtabs .stab').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        this._renderInfoTab(b.dataset.istab);
      });
    });

    // Bottom tools
    this.$('btn-view-mode').addEventListener('click', () => this.ctx.onToggleFly());
    this.$('btn-day-night').addEventListener('click', () => this.ctx.onToggleDayNight());
    this.$('btn-labels-toggle').addEventListener('click', (e) => {
      this.labelsVisible = !this.labelsVisible;
      e.currentTarget.classList.toggle('active', this.labelsVisible);
    });
    this.$('btn-park-overview').addEventListener('click', () => {
      this._showParkOverviewModal();
    });
    this.$('btn-capture-photo').addEventListener('click', () => this.ctx.onPhotoCapture());
    this.$('hud-clock').addEventListener('click', () => {
      this.openModal('weather-modal');
      this._renderWeatherModal();
    });
    this.$('weather-chip').addEventListener('click', () => {
      this.openModal('weather-modal');
      this._renderWeatherModal();
    });
    this.$('btn-audio-toggle').addEventListener('click', (e) => {
      const on = this.ctx.audio.toggleBgm();
      e.currentTarget.textContent = on ? '🔊' : '🔇';
      this.toast(on ? '背景音乐与环境音效已开启' : '背景音乐与环境音效已静音（语音讲解仍可用）');
    });
    this.$('btn-help').addEventListener('click', () => this.showHelpToast());

    // Nav bar buttons
    this.$('btn-autowalk').addEventListener('click', () => this.ctx.onStartAutoWalk());
    this.$('btn-stop-nav').addEventListener('click', () => this.ctx.onClearNavigation());
    this.$('btn-next-stop').addEventListener('click', () => {
      if (this.activeRoute) {
        const nextIdx = this.activeRoute.stepIdx + 1;
        if (nextIdx < this.activeRoute.route.steps.length) {
          this.activeRoute.stepIdx = nextIdx;
          const step = this.activeRoute.route.steps[nextIdx];
          const poi = this.ctx.poiMap.get(step.poiId);
          if (poi) {
            this.ctx.onNavigateToPoi(poi, false);
            this.toast(`下一站：${poi.name}（${step.time}）`);
          }
          this._syncRoutesHighlight();
        } else {
          this.toast('恭喜！已走完这条精选路线的全部站点 🎉');
          this.activeRoute = null;
          ctx.onClearNavigation();
        }
      }
    });

    this.$('interaction-tip').addEventListener('click', () => {
      if (this.nearbyPoi) this.showPoiCard(this.nearbyPoi.id);
    });

    // Keyboard shortcuts (global UI)
    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        if (e.code === 'Escape') e.target.blur();
        return;
      }
      if (!this.tourStarted) return;
      if (e.code === 'KeyM') {
        if (this.modalOpen === 'map-modal') this.closeAllModals();
        else this.openModal('map-modal');
      } else if (e.code === 'KeyP') {
        if (this.modalOpen === 'map-modal') this.closeAllModals();
        else { this.openModal('map-modal'); this.switchMapTab('live'); setTimeout(() => this.$('poi-search-input').focus(), 60); }
      } else if (e.code === 'KeyE') {
        if (this.nearbyPoi && !this.modalOpen) this.showPoiCard(this.nearbyPoi.id);
      } else if (e.code === 'KeyF') {
        if (!this.modalOpen) this.ctx.onToggleFly();
      } else if (e.code === 'KeyH') {
        this.showHelpToast();
      } else if (e.code === 'KeyR' && !this.modalOpen && !(window.__rideMgrActive && window.__rideMgrActive())) {
        if (this.ctx.onQuickRideKey) this.ctx.onQuickRideKey();
      } else if (e.code === 'KeyT' && !this.modalOpen) {
        if (this.ctx.onFeedNearby) this.ctx.onFeedNearby();
      } else if (e.code === 'KeyC' && !this.modalOpen) {
        if (this.ctx.onPosePhoto) this.ctx.onPosePhoto();
      } else if (e.code === 'Escape') {
        if (window.__kidsFestUI && window.__kidsFestUI.modalOpen) { window.__kidsFestUI.closeModal(); return; }
        if (this.modalOpen) this.closeAllModals();
        else if (!this.$('poi-drawer').classList.contains('hidden')) this.closePoiDrawer();
      }
    });
  }

  startTour(poiOrMode, aerial = false) {
    const ctx = this.ctx;
    this.tourStarted = true;
    this.$('welcome-screen').classList.add('hidden');
    this.$('loading-overlay').classList.add('hidden');
    ['hud-top', 'minimap-card', 'quick-travel-bar', 'hud-bottom', 'crosshair'].forEach(id => this.$(id).classList.remove('hidden'));
    if (this._isTouch()) this.$('touch-controls').classList.remove('hidden');
    ctx.audio.initOnUserGesture();

    // Set player position based on chosen start
    if (poiOrMode && typeof poiOrMode === 'string' && ctx.poiMap.get(poiOrMode)) {
      const poi = ctx.poiMap.get(poiOrMode);
      ctx.onTeleportPoi(poi, true, aerial);
    } else {
      // Start near 地铁汉溪长隆 E出口 facing Paradise South Gate
      const metro = ctx.poiMap.get('t_metro_e');
      const gate = ctx.poiMap.get('p_gate_south');
      if (metro && gate) {
        ctx.player.teleport(metro.x, metro.z + 8, gate.x, gate.z);
      } else {
        ctx.player.teleport(-70, 800, 610, 420);
      }
      ctx.player.flyMode = false;
      if (aerial) {
        // Aerial view above metro plaza looking toward resort center
        ctx.onTeleportPoi(metro, false, true);
      }
    }
    if (aerial) ctx.onSetFlyMode(true);
    else ctx.onSetFlyMode(false);

    // Enable controller (pointer lock not auto unless desktop click)
    ctx.player.enabled = true;
    this.toast('欢迎开始长隆 3D 导览！点击画面可锁定鼠标环顾，也可直接按住拖动视角', 5200);
    if (ctx.audio && !this._welcomeNarrated) {
      this._welcomeNarrated = true;
      const fakePoi = {
        id: '_welcome',
        narrationAudio: assetUrl ? 'assets/jimeng/narration/welcome.mp3' : '',
        narrationText: ''
      };
      // welcome text from parkInfo? Load simple welcome via AudioManager using existing welcome clip
      setTimeout(() => {
        // Only auto-play welcome if user hasn't already opened something else
        ctx.audio.playNarration({ id: '_welcome', name: '欢迎词', narrationAudio: 'assets/jimeng/narration/welcome.mp3', narrationText: '欢迎来到广州长隆旅游度假区！我是您的专属导游小隆。' });
      }, 450);
    }
  }

  _isTouch() {
    return ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  }

  showHelpToast() {
    this.toast('操作指南：WASD/方向键移动，Shift奔跑，空格跳跃，鼠标点击画面锁定视角（或按住鼠标拖动环顾），滚轮调速，F俯瞰飞行，M地图，P找景点，E查看附近景点，Esc关闭弹窗。', 8500);
  }

  toast(msg, duration = 3200) {
    const container = this.$('toast-container');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity 0.35s';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 380);
    }, duration);
    // cap to 3 toasts
    while (container.children.length > 3) container.firstChild.remove();
  }

  // ================= Welcome & Quick Travel =================
  _buildWelcome() {
    const { parkInfo, weather, ctx } = this.ctx;
    const heroPanel = document.querySelector('.welcome-hero-panel');
    heroPanel.style.backgroundImage = `url(${assetUrl('assets/jimeng/img/hero_cover.jpg')})`;
    this.$('loading-hero').style.backgroundImage = `url(${assetUrl('assets/jimeng/img/hero_cover.jpg')})`;
    this.$('mascot-avatar-welcome').src = assetUrl('assets/jimeng/img/mascot.jpg');
    this.$('narration-avatar').src = assetUrl('assets/jimeng/img/mascot.jpg');
    this.$('welcome-poi-count').textContent = `${this.ctx.pois.length}`;

    const wz = this.$('welcome-zones');
    wz.innerHTML = '';
    const jumpPoiFor = {
      paradise: 'p_gate_south', safari: 's_gate_north', water: 'w_gate_main', circus: 'c_main_hall', birds: 'b_gate'
    };
    for (const p of parkInfo.parks) {
      const card = document.createElement('div');
      card.className = 'wz-card';
      card.innerHTML = `
        <div class="wz-cover" style="background-image:url(${assetUrl(p.cover)})"></div>
        <div class="wz-body">
          <div class="wz-name">${esc(p.name)}</div>
          <div class="wz-hours">${esc(p.todayHours.slice(0, 22))}</div>
          <div class="wz-go">直达此园区 →</div>
        </div>`;
      card.addEventListener('click', () => {
        const pid = jumpPoiFor[p.id];
        if (pid) this.startTour(pid, false);
      });
      wz.appendChild(card);
    }

    const w = weather.getInfo();
    this.$('welcome-weather').textContent = `${w.icon} 广州当地实时：${w.kindLabel} ${w.temp}°C（体感 ${w.feelsLike}°C · 风 ${Math.round(w.windKmph)}km/h）`;
  }

  _buildQuickTravel() {
    const list = [
      ['地铁E口', 't_metro_e'],
      ['欢乐南门', 'p_gate_south'],
      ['奇幻马戏村', 'p_circus_stage'],
      ['火箭过山车', 'p_rocket'],
      ['动物北门', 's_gate_north'],
      ['小火车站', 's_train_station'],
      ['熊猫乐园', 's_panda_land'],
      ['考拉园', 's_koala'],
      ['长隆酒店', 'h_chimelong'],
      ['大马戏', 'c_main_hall'],
      ['水上乐园', 'w_gate_main'],
      ['飞鸟乐园', 'b_gate'],
      ['熊猫酒店', 'h_panda']
    ];
    const wrap = this.$('qt-buttons');
    wrap.innerHTML = '';
    for (const [label, id] of list) {
      const b = document.createElement('button');
      b.className = 'qt-btn';
      b.textContent = label;
      b.addEventListener('click', () => {
        const poi = this.ctx.poiMap.get(id);
        if (poi) this.ctx.onTeleportPoi(poi, true);
      });
      wrap.appendChild(b);
    }
  }

  // ================= Map & POI List =================
  _buildFiltersAndLegend() {
    const wrap = this.$('map-filter-bar');
    wrap.innerHTML = '';
    for (const [key, meta] of Object.entries(CATEGORY_META)) {
      const chip = document.createElement('button');
      chip.className = 'filter-chip active';
      chip.innerHTML = `<span class="dot" style="background:${meta.minimapColor}"></span>${meta.icon} ${meta.label}`;
      chip.addEventListener('click', () => {
        const set = this.ctx.mapRenderer.filters;
        if (set.has(key)) set.delete(key); else set.add(key);
        chip.classList.toggle('active', set.has(key));
        this.refreshPoiList();
      });
      wrap.appendChild(chip);
    }
    // Park quick filter separator & chips
    const sep = document.createElement('span');
    sep.style.cssText = 'width:1px;height:20px;background:#d8e0ee;margin:0 4px;';
    wrap.appendChild(sep);
    const parkFilters = [['all', '全园区'], ['paradise', '欢乐世界'], ['safari', '动物世界'], ['water', '水上乐园'], ['circus', '大马戏'], ['birds', '飞鸟乐园'], ['hotel', '酒店'], ['transit', '交通']];
    this.parkFilterBtns = [];
    for (const [pk, label] of parkFilters) {
      const chip = document.createElement('button');
      chip.className = 'filter-chip' + (pk === 'all' ? ' active' : '');
      chip.textContent = label;
      chip.addEventListener('click', () => {
        this.poiParkFilter = pk;
        this.ctx.mapRenderer.parkFilter = pk;
        this.parkFilterBtns.forEach(b => b.classList.remove('active'));
        chip.classList.add('active');
        this.refreshPoiList();
      });
      this.parkFilterBtns.push(chip);
      wrap.appendChild(chip);
    }

    this.$('bigmap-legend').innerHTML = Object.values(CATEGORY_META)
      .map(m => `<span class="legend-item"><span class="legend-dot" style="background:${m.minimapColor}"></span>${m.label}</span>`).join('');

    // Official maps selector
    const sel = this.$('official-map-selector');
    OFFICIAL_MAPS.forEach((om, idx) => {
      const b = document.createElement('button');
      b.className = 'filter-chip' + (idx === 0 ? ' active' : '');
      b.textContent = om.name;
      b.addEventListener('click', () => {
        this.officialMapIdx = idx;
        this.officialScale = 1; this.officialOffset = { x: 0, y: 0 };
        sel.querySelectorAll('button').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        this._syncOfficialImg();
      });
      sel.appendChild(b);
    });
    this._syncOfficialImg();
  }

  switchMapTab(tab) {
    this.activeMapTab = tab;
    document.querySelectorAll('.mtab').forEach(b => b.classList.toggle('active', b.dataset.mtab === tab));
    this.$('mtab-live').classList.toggle('hidden', tab !== 'live');
    this.$('mtab-official').classList.toggle('hidden', tab !== 'official');
    if (tab === 'live') setTimeout(() => this._resizeBigCanvas(), 20);
  }

  _syncOfficialImg() {
    const om = OFFICIAL_MAPS[this.officialMapIdx];
    const img = this.$('official-map-big-img');
    img.src = assetUrl(om.src);
    img.style.transform = `translate(${this.officialOffset.x}px, ${this.officialOffset.y}px) scale(${this.officialScale})`;
  }

  _bindMapEvents() {
    const canvas = this.$('bigmap-canvas');
    const mr = this.ctx.mapRenderer;
    let drag = null;

    const syncSize = () => {
      const r = canvas.getBoundingClientRect();
      if (r.width > 10 && r.height > 10) {
        canvas.width = Math.round(r.width);
        canvas.height = Math.round(r.height);
      }
    };
    this._resizeBigCanvas = syncSize;
    window.addEventListener('resize', syncSize);

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      drag = { sx: e.clientX, sy: e.clientY, cx: mr.bmCenter.x, cz: mr.bmCenter.z, moved: false };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (drag) {
        const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
        if (Math.hypot(dx, dy) > 5) drag.moved = true;
        const rect = canvas.getBoundingClientRect();
        mr.bmCenter.x = drag.cx - dx / mr.bmScale * (canvas.width / rect.width);
        mr.bmCenter.z = drag.cz - dy / mr.bmScale * (canvas.height / rect.height);
      } else {
        const res = mr.hitTestBigMap(canvas, e.clientX, e.clientY, mr.visiblePois());
        mr.hoverPoiId = res.poi ? res.poi.id : null;
        canvas.style.cursor = res.poi ? 'pointer' : 'grab';
      }
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!drag) return;
      const wasMoved = drag.moved;
      drag = null;
      if (!wasMoved && e.button === 0) {
        const res = mr.hitTestBigMap(canvas, e.clientX, e.clientY, mr.visiblePois());
        if (res.poi) {
          this.showPoiCard(res.poi.id);
        } else {
          this._showBigMapContextMenu(e.clientX, e.clientY, res.worldX, res.worldZ);
        }
      }
    });
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const res = mr.hitTestBigMap(canvas, e.clientX, e.clientY, mr.visiblePois());
      this._mapTeleportWorld(res.worldX, res.worldZ);
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = (e.clientX - rect.left) * (canvas.width / rect.width);
      const sy = (e.clientY - rect.top) * (canvas.height / rect.height);
      const wxBefore = mr.bmCenter.x + (sx - canvas.width / 2) / mr.bmScale;
      const wzBefore = mr.bmCenter.z + (sy - canvas.height / 2) / mr.bmScale;
      const factor = e.deltaY < 0 ? 1.18 : 0.85;
      mr.bmScale = clamp(mr.bmScale * factor, 0.035, 1.6);
      mr.bmCenter.x = wxBefore - (sx - canvas.width / 2) / mr.bmScale;
      mr.bmCenter.z = wzBefore - (sy - canvas.height / 2) / mr.bmScale;
    }, { passive: false });

    this.$('bm-zoom-in').addEventListener('click', () => { mr.bmScale = clamp(mr.bmScale * 1.35, 0.035, 1.6); });
    this.$('bm-zoom-out').addEventListener('click', () => { mr.bmScale = clamp(mr.bmScale / 1.35, 0.035, 1.6); });
    this.$('bm-center-player').addEventListener('click', () => {
      const p = this.ctx.player.position;
      mr.bmCenter.x = p.x; mr.bmCenter.z = p.z;
      mr.bmScale = Math.max(mr.bmScale, 0.22);
    });
    this.$('bm-fit-main').addEventListener('click', () => this.fitBigMapMain());
    this.$('bm-fit-birds').addEventListener('click', () => {
      mr.bmCenter.x = -4800; mr.bmCenter.z = -2850; mr.bmScale = 0.2;
    });

    // Official map wheel & drag zoom
    const viewer = document.querySelector('.official-map-viewer');
    viewer.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.officialScale = clamp(this.officialScale * (e.deltaY < 0 ? 1.15 : 0.87), 1, 5);
      if (this.officialScale === 1) this.officialOffset = { x: 0, y: 0 };
      this._syncOfficialImg();
    }, { passive: false });
    let oDrag = null;
    viewer.addEventListener('pointerdown', (e) => {
      oDrag = { sx: e.clientX, sy: e.clientY, ox: this.officialOffset.x, oy: this.officialOffset.y };
    });
    window.addEventListener('pointermove', (e) => {
      if (!oDrag) return;
      this.officialOffset.x = clamp(oDrag.ox + (e.clientX - oDrag.sx), -600 * this.officialScale, 600 * this.officialScale);
      this.officialOffset.y = clamp(oDrag.oy + (e.clientY - oDrag.sy), -400 * this.officialScale, 400 * this.officialScale);
      this._syncOfficialImg();
    });
    window.addEventListener('pointerup', () => { oDrag = null; });
  }

  fitBigMapMain() {
    const mr = this.ctx.mapRenderer;
    mr.bmCenter.x = -180; mr.bmCenter.z = 120; mr.bmScale = 0.17;
  }

  _showBigMapContextMenu(clientX, clientY, wx, wz) {
    document.querySelectorAll('.bigmap-ctx').forEach(el => el.remove());
    const wrap = document.querySelector('.big-map-canvas-wrap');
    const rect = wrap.getBoundingClientRect();
    const menu = document.createElement('div');
    menu.className = 'bigmap-ctx';
    menu.style.cssText = `position:absolute;left:${clamp(clientX - rect.left, 10, rect.width - 230)}px;top:${clamp(clientY - rect.top, 10, rect.height - 90)}px;background:#fff;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,0.22);padding:8px;z-index:20;display:flex;flex-direction:column;gap:5px;`;
    menu.innerHTML = `<div style="font-size:11px;color:#64748b;padding:2px 6px;">所选位置</div>
      <div style="display:flex;gap:6px;">
        <button class="btn-act" data-a="nav">🧭 导航</button>
        <button class="btn-act primary" data-a="tp">⚡ 传送</button>
      </div>`;
    wrap.appendChild(menu);
    menu.querySelector('[data-a="tp"]').addEventListener('click', () => {
      menu.remove(); this._mapTeleportWorld(wx, wz);
    });
    menu.querySelector('[data-a="nav"]').addEventListener('click', () => {
      menu.remove();
      this.closeAllModals();
      this.ctx.onNavigateToCoords(wx, wz, '地图自选点');
    });
    setTimeout(() => {
      const closer = (ev) => { if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('pointerdown', closer); } };
      document.addEventListener('pointerdown', closer);
    }, 50);
  }

  _mapTeleportWorld(wx, wz) {
    this.closeAllModals();
    const { nav, player } = this.ctx;
    const [nx, nz] = nav.findNearestWalkable(wx, wz, 18);
    player.teleport(nx, nz, null, null);
    if (player.flyMode) player.setFlyMode(false);
    this.toast('已传送至地图所选位置附近');
  }

  refreshPoiList() {
    const mr = this.ctx.mapRenderer;
    const all = mr.visiblePois();
    const q = this.poiSearch.toLowerCase();
    const list = all.filter(p => {
      if (!q) return true;
      const hay = `${p.name} ${p.zone} ${p.description || ''} ${(p.tags || []).join(' ')} ${p.height || ''}`.toLowerCase();
      // Support height queries like "1.2" or "1.2米" or "熊猫" keywords
      return hay.includes(q);
    });
    list.sort((a, b) => {
      if (a.park !== b.park) return a.park.localeCompare(b.park);
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    this.$('poi-list-count').textContent = `共 ${list.length} 个地点`;
    const box = this.$('poi-list-scroll');
    box.innerHTML = '';
    // cap DOM nodes at 160 for responsiveness (still plenty with search)
    const showList = list.slice(0, 180);
    for (const p of showList) {
      const meta = CATEGORY_META[p.category] || CATEGORY_META.ride;
      const st = STATUS_META[p.status] || STATUS_META.open;
      const thumbSrc = p.photos && p.photos[0] ? assetUrl(p.photos[0].src) : assetUrl('assets/jimeng/img/hero_cover.jpg');
      const item = document.createElement('div');
      item.className = 'poi-list-item';
      item.innerHTML = `
        <img class="pl-thumb" src="${thumbSrc}" loading="lazy" alt="" />
        <div class="pl-main">
          <div class="pl-name-row">
            <span class="pl-name">${meta.icon} ${esc(p.name)}</span>
            <span class="pl-status ${st.cls}">${st.label}</span>
          </div>
          <div class="pl-meta">${esc(PARK_NAMES[p.park] || p.park)} · ${esc(p.zone)}${p.height ? ' · ' + esc(p.height.slice(0, 22)) : ''}</div>
          <div class="pl-actions">
            <button class="pl-mini-btn act-info">详情</button>
            <button class="pl-mini-btn act-nav">🧭 导航</button>
            <button class="pl-mini-btn tp act-tp">⚡ 传送</button>
          </div>
        </div>`;
      item.querySelector('.act-info').addEventListener('click', (e) => { e.stopPropagation(); this.showPoiCard(p.id); });
      item.addEventListener('click', () => this.showPoiCard(p.id));
      item.querySelector('.act-nav').addEventListener('click', (e) => {
        e.stopPropagation(); this.closeAllModals(); this.ctx.onNavigateToPoi(p);
      });
      item.querySelector('.act-tp').addEventListener('click', (e) => {
        e.stopPropagation(); this.closeAllModals(); this.ctx.onTeleportPoi(p, true);
      });
      box.appendChild(item);
    }
  }

  // ================= POI Drawer =================
  showPoiCard(poiId) {
    const poi = this.ctx.poiMap.get(poiId);
    if (!poi) return;
    this.currentPoi = poi;
    this.photoIdx = 0;
    this.$('poi-drawer').classList.remove('hidden');
    this.ctx.mapRenderer.selectedPoiId = poiId;
    this._renderPoiCardContent();
  }

  closePoiDrawer() {
    this.$('poi-drawer').classList.add('hidden');
    this.ctx.mapRenderer.selectedPoiId = null;
  }

  _clearNarrBtn() {
    const btn = this.$('btn-poi-narrate');
    if (btn) { btn.classList.remove('playing'); btn.textContent = '🔊 语音讲解'; }
  }

  stepPhoto(delta) {
    if (!this.currentPoi || !this.currentPoi.photos.length) return;
    const n = this.currentPoi.photos.length;
    this.photoIdx = (this.photoIdx + delta + n) % n;
    this._syncPoiPhoto();
  }

  _syncPoiPhoto() {
    const p = this.currentPoi;
    if (!p || !p.photos.length) return;
    const ph = p.photos[this.photoIdx] || p.photos[0];
    this.$('poi-photo-main').src = assetUrl(ph.src);
    this.$('poi-photo-kind').textContent = `${ph.kind || p.photoKind || '景区照片'}${p.photos.length > 1 ? ` · ${this.photoIdx + 1}/${p.photos.length}` : ''}`;
    const dots = this.$('poi-photo-dots');
    dots.innerHTML = '';
    p.photos.forEach((_, i) => {
      const d = document.createElement('div');
      d.className = 'pdot' + (i === this.photoIdx ? ' active' : '');
      d.addEventListener('click', (e) => { e.stopPropagation(); this.photoIdx = i; this._syncPoiPhoto(); });
      dots.appendChild(d);
    });
    // hide prev/next if only 1 photo
    this.$('poi-photo-prev').style.display = p.photos.length > 1 ? '' : 'none';
    this.$('poi-photo-next').style.display = p.photos.length > 1 ? '' : 'none';
  }

  _renderPoiCardContent() {
    const p = this.currentPoi;
    const meta = CATEGORY_META[p.category] || CATEGORY_META.ride;
    const st = STATUS_META[p.status] || STATUS_META.open;
    this._syncPoiPhoto();

    const badges = [];
    badges.push(`<span class="info-badge ${st.cls}">${st.label}</span>`);
    if (p.openHours) badges.push(`<span class="info-badge">🕒 ${esc(p.openHours)}</span>`);
    if (p.height) badges.push(`<span class="info-badge">📏 ${esc(p.height)}</span>`);
    if (p.priorityPass) badges.push(`<span class="info-badge warn">⚡ 支持优先通行/快趣达</span>`);
    if (p.thrill) badges.push(`<span class="info-badge">刺激度 <span class="thrill-stars">${'★'.repeat(p.thrill)}${'☆'.repeat(5 - p.thrill)}</span></span>`);
    if (p.duration) badges.push(`<span class="info-badge">⏱ ${esc(p.duration)}</span>`);
    if (p.indoor) badges.push(`<span class="info-badge" style="background:#dcfce7;color:#166534">🏠 可步行进入室内参观</span>`);

    const showTimesHtml = (p.showTimes && p.showTimes.length)
      ? `<div class="poi-section"><h4>🎭 演出 / 场次安排</h4><div>${p.showTimes.map(t => `<span class="time-chip" style="display:inline-block;margin:3px 4px 0 0;">${esc(t)}</span>`).join('')}</div></div>`
      : '';
    const tipsHtml = (p.tips && p.tips.length)
      ? `<div class="poi-section"><h4>💡 实用贴士</h4><ul class="poi-tips">${p.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`
      : '';
    const approxHtml = p.approx
      ? `<div class="approx-note">📌 提示：该点位为按官方导览图与园区步道吸附落位的片区示意坐标（已确保在可步行区域），准确门址请以现场路标为准。</div>` : '';
    const tagsHtml = (p.tags && p.tags.length)
      ? `<div style="margin-top:6px;">${p.tags.map(t => `<span class="tag-pill">${esc(t)}</span>`).join('')}</div>` : '';

    this.$('poi-content').innerHTML = `
      <div class="poi-cat-row">
        <span class="cat-badge" style="background:${meta.color}">${meta.icon} ${meta.label}</span>
        <span class="zone-text">${esc(PARK_NAMES[p.park] || p.park)} · ${esc(p.zone)}</span>
      </div>
      <h3 class="poi-title">${esc(p.name)}</h3>
      <div class="badge-grid">${badges.join('')}</div>
      <div class="poi-section"><h4>📖 景点导览</h4><p>${esc(p.description || '欢迎来到长隆旅游度假区，更多精彩等你来探索！')}</p></div>
      ${showTimesHtml}
      ${tipsHtml}
      ${approxHtml}
      ${tagsHtml}
      ${p.url ? `<a class="poi-ext-link" href="${esc(p.url)}" target="_blank" rel="noopener">🔗 查看长隆官网详情页 ↗</a>` : ''}
    `;

    // Contextual interactive ride & feed buttons
    const rc = this.ctx.canRidePoi ? this.ctx.canRidePoi(p) : null;
    const fc = this.ctx.canFeedPoi ? this.ctx.canFeedPoi(p) : null;
    const extraBox = this.$('poi-extra-actions');
    const eBtn = this.$('btn-poi-enter');
    if (eBtn) eBtn.style.display = p.indoor ? '' : 'none';
    if (extraBox) extraBox.classList.toggle('hidden', !rc && !fc && !p.indoor);
    const rBtn = this.$('btn-poi-ride');
    if (rBtn) {
      rBtn.style.display = rc ? '' : 'none';
      rBtn.textContent = rc ? (rc.kind === 'cable' || rc.kind === 'train' ? '🚡 乘坐观光（第一人称）' : '🎢 乘坐体验（第一人称）') : '';
    }
    const fBtn = this.$('btn-poi-feed');
    if (fBtn) { fBtn.style.display = fc ? '' : 'none'; }

    // Update narrate button state
    const playing = this.ctx.audio.currentNarratingPoiId === p.id && (this.ctx.audio.narrationAudio || this.ctx.audio.isSpeakingFallback);
    const btn = this.$('btn-poi-narrate');
    btn.classList.toggle('playing', !!playing);
    btn.textContent = playing ? '⏹ 停止讲解' : '🔊 语音讲解';
  }

  _onNarrationState(st) {
    const bar = this.$('narration-bar');
    if (st.hideBar) {
      bar.classList.add('hidden');
      this._clearNarrBtn();
      return;
    }
    if (st.statusText && st.text) {
      bar.classList.remove('hidden');
      this.$('narration-text').textContent = st.text;
    } else if (!st.playing && !st.statusText) {
      bar.classList.add('hidden');
    }
    if (st.text) this.$('narration-text').textContent = st.text;
    this.$('narration-status').textContent = st.statusText || (st.playing ? '正在播放' : '讲解结束');
    if (!st.playing && st.statusText && st.statusText.includes('完毕')) {
      setTimeout(() => { if (!this.ctx.audio.currentNarratingPoiId) bar.classList.add('hidden'); }, 12000);
    }
    const btn = this.$('btn-poi-narrate');
    if (btn && this.currentPoi) {
      const playingSame = st.playing && st.poiId === this.currentPoi.id;
      btn.classList.toggle('playing', !!playingSame);
      btn.textContent = playingSame ? '⏹ 停止讲解' : '🔊 语音讲解';
    }
  }

  // ================= Modals =================
  openModal(id) {
    if (this.modalOpen && this.modalOpen !== id) {
      this.$(this.modalOpen).classList.add('hidden');
    }
    this.closePoiDrawer();
    this.modalOpen = id;
    this.$(id).classList.remove('hidden');
    this.$('panel-backdrop').classList.remove('hidden');
    this.ctx.player.exitLock();
    this.ctx.player.enabled = false;

    document.querySelectorAll('.nav-chip').forEach(c => c.classList.remove('active'));
    if (id === 'map-modal') {
      this.$('mtab-live').classList.remove('hidden');
      if (this.activeMapTab === 'live') setTimeout(() => { this._resizeBigCanvas(); this.refreshPoiList(); }, 20);
      else setTimeout(() => this._resizeBigCanvas(), 20);
      this.refreshPoiList();
    } else if (id === 'routes-modal') {
      this.$('routes-body').scrollTop = 0;
    }
  }

  closeModal(id) {
    if (!id) return;
    this.$(id).classList.add('hidden');
    if (this.modalOpen === id) {
      this.modalOpen = null;
      this.$('panel-backdrop').classList.add('hidden');
      document.querySelectorAll('.nav-chip').forEach(c => c.classList.remove('active'));
      if (this.tourStarted) this.ctx.player.enabled = true;
    }
  }

  closeAllModals() {
    ['map-modal', 'routes-modal', 'shows-modal', 'info-modal', 'weather-modal', 'overview-modal'].forEach(id => {
      const el = this.$(id);
      if (el) el.classList.add('hidden');
    });
    this.modalOpen = null;
    this.$('panel-backdrop').classList.add('hidden');
    document.querySelectorAll('.nav-chip').forEach(c => c.classList.remove('active'));
    if (this.tourStarted) this.ctx.player.enabled = true;
  }

  // ================= Routes =================
  _buildRoutes() {
    const body = this.$('routes-body');
    body.innerHTML = '';
    this._routeCards = new Map();
    for (const r of this.ctx.routes) {
      const card = document.createElement('div');
      card.className = 'route-card';
      const stepsHtml = r.steps.map((s, i) => {
        const poi = this.ctx.poiMap.get(s.poiId);
        const nm = poi ? poi.name : s.poiId;
        return `<li class="route-step" data-idx="${i}" data-rid="${r.id}">
          <span class="route-time">${esc(s.time)}</span><span class="route-poi-name" data-pid="${esc(s.poiId)}">${esc(nm)}</span>
          <span class="route-note">${esc(s.note)}</span>
        </li>`;
      }).join('');
      card.innerHTML = `
        <div class="route-banner" style="background-image:url(${assetUrl(r.cover)})">
          <div class="route-banner-text"><h3>${esc(r.title)}</h3><p>${esc(r.subtitle)}</p></div>
        </div>
        <div class="route-body">
          <div class="route-meta">
            <span class="tag-pill">⏱ ${esc(r.duration)}</span>
            <span class="tag-pill">👨‍👩‍👧 ${esc(r.bestFor)}</span>
            <span class="tag-pill">${esc(r.difficulty)}</span>
          </div>
          <p style="font-size:13px;color:#475569;line-height:1.65;margin:6px 0;">${esc(r.summary)}</p>
          <div style="font-size:12px;color:#b45309;background:#fffbeb;padding:8px 10px;border-radius:10px;margin:8px 0;">
            ${r.tips.map(t => '• ' + esc(t)).join('<br/>')}
          </div>
          <details open>
            <summary style="cursor:pointer;font-weight:700;font-size:13px;color:#334155;">查看详细站点安排（点击站名可看详情）</summary>
            <ul class="route-step-list">${stepsHtml}</ul>
          </details>
          <div class="btn-row">
            <button class="btn-act primary" data-act="start">🚩 从第一站开始带路</button>
            <button class="btn-act blue" data-act="map">🗺️ 在地图上预览全程</button>
          </div>
        </div>`;
      body.appendChild(card);
      this._routeCards.set(r.id, card);

      card.querySelectorAll('.route-poi-name').forEach(span => {
        span.style.color = '#1585e5'; span.style.fontWeight = '700'; span.style.cursor = 'pointer';
        span.addEventListener('click', (e) => { e.stopPropagation(); this.showPoiCard(span.dataset.pid); });
      });
      card.querySelectorAll('.route-step').forEach(li => {
        li.addEventListener('click', () => {
          const idx = Number(li.dataset.idx);
          const st = r.steps[idx];
          const poi = this.ctx.poiMap.get(st.poiId);
          if (poi) { this.closeModal('routes-modal'); this.ctx.onTeleportPoi(poi, true); }
        });
      });
      card.querySelector('[data-act="start"]').addEventListener('click', () => {
        const firstStep = r.steps[0];
        const firstPoi = this.ctx.poiMap.get(firstStep.poiId);
        this.activeRoute = { route: r, stepIdx: 0 };
        this.closeAllModals();
        if (firstPoi) {
          this.ctx.onTeleportPoi(firstPoi, false);
          // Navigate to SECOND stop if route has >1 so first navigation is meaningful, or first poi then next?
          // Better: teleport to first POI and start navigation toward 2nd stop with route highlighted!
          if (r.steps.length > 1) {
            const nextPoi = this.ctx.poiMap.get(r.steps[1].poiId);
            if (nextPoi) {
              this.activeRoute.stepIdx = 1;
              this.ctx.onNavigateToPoi(nextPoi, false);
              this.toast(`已到达起点 ${firstPoi.name}，正为你带路前往下一站：${nextPoi.name}`, 5000);
            }
          }
        }
        this._syncRoutesHighlight();
      });
      card.querySelector('[data-act="map"]').addEventListener('click', () => {
        // Connect route waypoints into route preview on bigmap (straight visual preview or A* segments simplified)
        const pts = [];
        for (const s of r.steps) {
          const poi = this.ctx.poiMap.get(s.poiId);
          if (poi) pts.push([poi.x, poi.z]);
        }
        this.ctx.onPreviewRouteMap(pts);
        this.closeAllModals();
        this.openModal('map-modal');
      });
    }
  }

  _syncRoutesHighlight() {
    for (const [rid, card] of this._routeCards.entries()) {
      const active = this.activeRoute && this.activeRoute.route.id === rid;
      card.querySelectorAll('.route-step').forEach(li => {
        const idx = Number(li.dataset.idx);
        li.classList.toggle('current', !!(active && idx === this.activeRoute.stepIdx));
        li.classList.toggle('done', !!(active && idx < this.activeRoute.stepIdx));
      });
    }
  }

  // ================= Shows / Alerts / Height =================
  _renderShowsTab(tab) {
    const info = this.ctx.parkInfo;
    const body = this.$('shows-body');
    if (tab === 'shows') {
      const s = info.todayShows;
      const section = (title, arr, accent) => `
        <div class="card-block" style="padding-bottom:10px;">
          <h3><span style="color:${accent}">${esc(title)}</span></h3>
          ${arr.map(it => `
            <div class="show-row" data-pid="${it.poiId}">
              <div><div class="show-name">${esc(it.name)}</div><div class="show-venue">📍 ${esc(it.venue)}</div></div>
              <div class="show-times">${it.times.map(t => `<span class="time-chip">${esc(t)}</span>`).join('')}</div>
            </div>`).join('')}
        </div>`;
      body.innerHTML = `
        <p style="font-size:12px;color:#64748b;margin-top:0;">📅 以下场次整理自长隆官网 <b>${esc(s.date)}</b> 发布的营运时间公告海报；场次与天气变动请以园区当日现场广播与告示为准。</p>
        ${section('🎢 长隆欢乐世界（10:00–21:00）', s.paradise, '#e11d48')}
        ${section('🐼 长隆野生动物世界（9:30–18:00）', s.safari, '#16a34a')}
        ${section('🎪 长隆国际大马戏', s.circus, '#9333ea')}
        <div class="card-block"><h3>🦩 长隆飞鸟乐园</h3><p>${esc(s.birdsNote)}</p></div>
      `;
      body.querySelectorAll('.show-row').forEach(row => {
        row.addEventListener('click', () => { this.closeAllModals(); this.showPoiCard(row.dataset.pid); });
      });
    } else if (tab === 'alerts') {
      body.innerHTML = info.alerts.map(a => `
        <div class="card-block alert-item ${esc(a.level)}">
          <h3>${esc(a.title)}</h3>
          <p>${esc(a.text)}</p>
        </div>`).join('');
    } else {
      // Height checker
      body.innerHTML = `
        <div class="height-box">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div>
              <div style="font-size:13px;color:#9a3412;font-weight:700;">输入/拖动孩子或家人的身高</div>
              <div class="height-val" id="height-val-display">${this.heightVal.toFixed(2)} 米</div>
            </div>
            <label style="font-size:12px;color:#7c2d12;display:flex;align-items:center;gap:5px;">
              <input type="checkbox" id="height-only-open" ${this.heightOnlyOpen ? 'checked' : ''} /> 只显示当前可参玩项目
            </label>
          </div>
          <input type="range" id="height-range" min="0.65" max="1.95" step="0.01" value="${this.heightVal}" />
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${[0.9, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5].map(h => `<button class="btn-act h-quick" data-h="${h}">${h.toFixed(1)}m</button>`).join('')}
          </div>
          <p style="font-size:12px;color:#7c2d12;margin:10px 0 0;">说明：仅按官方公布的身高区间做快速初筛，未含体重、年龄、健康状况与「手抱婴儿除外」等额外限制；参玩请以现场工作人员测量与安全告示为准。</p>
        </div>
        <div id="height-results"></div>
      `;
      const renderResults = () => {
        const h = this.heightVal;
        this.$('height-val-display').textContent = `${h.toFixed(2)} 米`;
        const rides = this.ctx.pois.filter(p => p.category === 'ride' && p.minH !== undefined && p.minH !== null);
        const ok = [], no = [];
        for (const r of rides) {
          const maxH = r.maxH && r.maxH < 90 ? r.maxH : 99;
          const minH = r.minH || 0;
          const statusOk = r.status === 'open' || r.status === 'partial';
          if (this.heightOnlyOpen && !statusOk) continue;
          const fits = h >= minH - 1e-6 && h <= maxH + 1e-6;
          if (fits) ok.push(r); else no.push({ r, reason: !statusOk ? r.statusLabel : (h < minH ? `需 ≥${minH}米` : `超${maxH}米`) });
        }
        ok.sort((a, b) => (b.thrill || 1) - (a.thrill || 1));
        const fmtItem = (p, reason) => `<div class="hm-item" data-pid="${p.id}">
            <div><div style="font-weight:700;">${esc(p.name)}</div><div style="color:#64748b;font-size:11px;margin-top:2px;">${esc(p.zone)} · ${reason || (p.thrill ? '刺激 ' + '★'.repeat(p.thrill) : '')}</div></div>
            <span style="font-size:11px;color:#0284c7;font-weight:700;">查看 →</span>
          </div>`;
        this.$('height-results').innerHTML = `
          <div class="hm-grid">
            <div class="hm-col"><h4 style="color:#15803d;">✅ 身高符合（${ok.length} 项）</h4>${ok.map(p => fmtItem(p, '')).join('') || '<p style="font-size:12px;color:#64748b;">暂无符合项目</p>'}</div>
            <div class="hm-col"><h4 style="color:#dc2626;">⚠️ 暂不可玩 / 不符合（${no.length} 项）</h4>${no.slice(0, 45).map(({ r, reason }) => fmtItem(r, reason)).join('')}</div>
          </div>`;
        this.$('height-results').querySelectorAll('.hm-item').forEach(el => {
          el.addEventListener('click', () => { this.closeAllModals(); this.showPoiCard(el.dataset.pid); });
        });
      };
      renderResults();
      this.$('height-range').addEventListener('input', (e) => { this.heightVal = Number(e.target.value); renderResults(); });
      this.$('height-only-open').addEventListener('change', (e) => { this.heightOnlyOpen = e.target.checked; renderResults(); });
      body.querySelectorAll('.h-quick').forEach(b => {
        b.addEventListener('click', () => {
          this.heightVal = Number(b.dataset.h);
          this.$('height-range').value = this.heightVal;
          renderResults();
        });
      });
    }
  }

  // ================= Info Tabs =================
  _renderInfoTab(tab) {
    const info = this.ctx.parkInfo;
    const body = this.$('info-body');
    if (tab === 'cny2027') {
      const items = [
        ['🪪 带上孩子身份证原件（没办身份证就带户口簿原件！）', '2027年1月4日起新政：儿童票/免票按年龄核验，须核验证件'],
        ['🎂 按孩子2027春节当天周岁核对票种', '未满3岁免、满3未满12岁买儿童票、满12未满18岁买青少年票（马戏无免票！）'],
        ['🎫 在官方渠道提前买好春节票与场次', '春节属特定日票价档；马戏一人一票务必提前订场次'],
        ['⚡ 预算快趣达优先通行', '春节热门项目常排1–2小时，快趣达限量售完即止'],
        ['🍼 准备婴儿食品与水（动物世界/飞鸟园禁外带其他食物）', '自热锅、泡面、榴莲严禁带入；可带空水杯或适量饮用水'],
        ['🔋 儿童手表充满电 + 充电宝', '园区内禁用自拍杆和人群密集处的牵引绳'],
        ['🧥 薄毛衣/卫衣 + 防风外套 + 舒适运动鞋', '广州2月上旬约12–20°C，偶有冷空气阴雨，洋葱式穿衣'],
        ['📸 约法三章防走失', '禁牵引绳！改用手环/口袋联系卡 + 走散原地不动找制服员工']
      ];
      let saved = [];
      try { saved = JSON.parse(localStorage.getItem('cny_checklist_v1') || '[]'); } catch (_) {}
      body.innerHTML = `
        <div class="card-block" style="background:linear-gradient(135deg,#dc2626,#b91c1c);color:#fff;border:none;">
          <h3 style="color:#fde047;">🧧 2027 羊年春节带娃攻略</h3>
          <p style="color:#fff7ed;font-size:14px;">2027 年春节（大年初一）是 <b>2027 年 2 月 6 日</b>，生肖属羊（丁未羊年），距现在约一个半月。法定放假具体日期以国务院通知为准。广州春节温暖湿润，非常适合带孩子来长隆看动物、坐小火车、看马戏！</p>
        </div>
        <div class="card-block alert-item important">
          <h3>⚠️ 2027 年春节带娃最重要的变化：票务新政已生效！</h3>
          <p>根据长隆官方公告，<b>2027 年 1 月 4 日（含）起购买的门票</b>执行新购票标准：儿童票（游园当日已满3周岁未满12周岁）、青少年票（已满12周岁未满18周岁）和免票（未满3周岁）<b>只按年龄核验，不再按身高判断</b>。（2027年1月4日前购买的票仍沿用原年龄或身高标准——按您的实际购票日期确认！）</p>
          <p>新政还要求购票时填写使用人<b>本人有效身份证件信息</b>（一人一证，提交后不可修改）。未申领身份证的内地儿童，购票证件类型选“内地居民身份证”、填写户口簿上的身份证号，<b>入园时必须出示户口簿原件或身份证原件</b>！</p>
        </div>
        <div class="card-block">
          <h3>🎟️ 春节票价、排队与省时技巧</h3>
          <p>• 春节属于长隆定义的「特定日」票价档期（动物世界特定日参考：标准¥350、优待¥245、青少年¥280，春节具体预售套餐以「长隆旅游」APP/小程序实时页为准）。</p>
          <p>• 春节亲子客流大，热门项目排队常达 1–2 小时：建议开园前 30–45 分钟到门口（动物世界北门早进先坐免费小火车），并把「快趣达」纳入预算（现场限量发售）。</p>
          <p>• 大马戏一人一票无免票，未满3岁或1米以下婴幼儿不建议入场；普通座先到先得，验票开始就去占中间排视野好。</p>
        </div>
        <div class="card-block alert-item warn">
          <h3>🎒 园内禁止“儿童牵引绳”，春节人多怎么防走失？</h3>
          <p>长隆明文禁止使用“儿童安全绳/防走失牵引绳”（过闸机易缠绕绊倒）。带娃春节防走失更聪明的做法：</p>
          <p>1. 进园先给孩子拍一张<b>当天全身穿搭照</b>，万一走散给工作人员看照片最快；<br/>2. 衣服内袋放写有家长手机号的卡片/戴姓名牌（不要挂在脖子上防勒伤）；<br/>3. 提前和孩子约定：<b>走散了就站在原地不动</b>，只找穿长隆制服的员工或去游客中心广播；<br/>4. 定一个具体汇合地标（如“北门游客中心门口”“南门红色售票亭”），儿童手表开启定位。</p>
        </div>
        <div class="card-block">
          <h3>🌦️ 广州春节天气与 3D 实时天气联动</h3>
          <p>2月上旬广州平均气温大致 <b>12–20°C</b>（强冷空气来时可能降至 7–10°C，偶有阴雨）。穿卫衣/薄毛衣+防风外套，运动鞋要软底防滑。春节临近时你可以点右上角<b>天气卡</b>查看当时的实时天气与预报，3D 场景也会同步变换成真实天气！</p>
        </div>
        <div class="card-block" style="background:#fffbeb;border-color:#fcd34d;">
          <h3>✅ 春节行前准备互动勾选清单（自动保存进度）</h3>
          ${items.map((it, i) => `<label style="display:flex;gap:10px;align-items:flex-start;padding:8px 6px;border-bottom:1px dashed #fde68a;cursor:pointer;">
            <input type="checkbox" class="cny-chk" data-i="${i}" ${saved.includes(i) ? 'checked' : ''} style="margin-top:4px;width:17px;height:17px;accent-color:#dc2626;" />
            <span><b style="font-size:13px;color:#7c2d12;">${esc(it[0])}</b><br/><span style="font-size:12px;color:#92400e;">${esc(it[1])}</span></span>
          </label>`).join('')}
        </div>
      `;
      body.querySelectorAll('.cny-chk').forEach(chk => {
        chk.addEventListener('change', () => {
          const idx = Number(chk.dataset.i);
          let cur = [];
          try { cur = JSON.parse(localStorage.getItem('cny_checklist_v1') || '[]'); } catch (_) {}
          cur = chk.checked ? [...new Set([...cur, idx])] : cur.filter(x => x !== idx);
          localStorage.setItem('cny_checklist_v1', JSON.stringify(cur));
        });
      });
      return;
    }

    if (tab === 'tickets') {
      const t = info.tickets;
      body.innerHTML = `
        <div class="card-block"><h3>🪪 实名入园与核验</h3><p>${esc(t.realName)}</p><p>${esc(info.alerts.find(a => a.level === 'important')?.text || '')}</p></div>
        <div class="card-block"><h3>📅 平日与特定日定义</h3><p>${esc(t.dateType)}</p><p>${esc(t.freeChildRule)}</p></div>
        <div class="card-block"><h3>🎁 会员生日 5 折礼遇</h3><p>${esc(t.birthday)}</p></div>
        <div class="card-block"><h3>⚡ 快趣达 / 优先通行</h3><p>${esc(t.fastPass)}</p></div>
        <div class="card-block"><h3>🎫 热门联票参考（以官方预订页实时价为准）</h3>
          ${t.packages.map(p => `<div class="show-row" style="cursor:default;"><div class="show-name">${esc(p.name)}</div><div class="show-times"><span class="time-chip">${esc(p.price)}</span></div></div>`).join('')}
        </div>
        <div class="card-block"><h3>🏨 住宿预订贴士</h3><p>下载「长隆旅游」APP 或关注微信小程序「长隆旅游」，可查“酒店+乐园”2天1晚/3天2晚套票（常含一票多园、马戏或自助早餐权益）。客服热线：${esc(info.meta.hotline)}。</p></div>`;
    } else if (tab === 'transport') {
      const tr = info.transport;
      body.innerHTML = `
        <div class="card-block"><h3>🚇 地铁（首选推荐）</h3>${tr.metro.map(m => `<p>• ${esc(m)}</p>`).join('')}</div>
        <div class="card-block"><h3>🚄 广东城际（广州长隆站）</h3><p>${esc(tr.intercity)}</p></div>
        <div class="card-block"><h3>🚌 公交巴士</h3><p>${esc(tr.bus)}</p></div>
        <div class="card-block"><h3>🔄 度假区免费穿梭巴士</h3><p>${esc(tr.shuttle)}</p></div>
        <div class="card-block"><h3>🚗 自驾与停车</h3><p>${esc(tr.car)}</p></div>`;
    } else if (tab === 'rules') {
      const r = info.rules;
      body.innerHTML = `
        <div class="card-block alert-item warn"><h3>🍔 食物与饮料携带规定（各园不同！）</h3>${r.food.map(f => `<p>• ${esc(f)}</p>`).join('')}</div>
        <div class="card-block alert-item important"><h3>🚫 安检禁带物品清单</h3>${r.prohibited.map(f => `<p>• ${esc(f)}</p>`).join('')}</div>
        <div class="card-block"><h3>❤️ 健康与安全提示</h3><p>${esc(r.health)}</p></div>
        <div class="card-block"><h3>⛈️ 暴雨台风天气预案</h3><p>${esc(r.weatherPolicy)}</p></div>`;
    } else if (tab === 'faq') {
      body.innerHTML = info.faq.map(f => `<div class="card-block"><h3>Q：${esc(f.q)}</h3><p>A：${esc(f.a)}</p></div>`).join('');
    } else {
      const m = info.meta;
      body.innerHTML = `
        <div class="card-block"><h3>${esc(m.title)}</h3><p>${esc(m.disclaimer)}</p>
          <p>官方客服热线：<b>${esc(m.hotline)}</b>（乐园/演艺/卡类 9:00–18:00） · 大马戏咨询：${esc(m.circusPhone)}</p></div>
        <div class="card-block"><h3>📚 资料与素材来源说明</h3>
          <p>• 园区地理边界、道路、水系、建筑轮廓、真实游乐设施坐标：OpenStreetMap 贡献者（ODbL 许可）真实经纬度投影构建。</p>
          <p>• 景点介绍、设施身高限制、今日开放与演出时间、停运公告、门票与安检政策：整理自长隆集团官网（chimelong.com）2026年12月公开页面与官方时间表海报。</p>
          <p>• 景点实拍照片与官方手绘导览图：来自长隆官网公开图片资源，仅作导览参考，版权归原权利人所有。</p>
          <p>• 主视觉海报、吉祥物小隆、天空与主题插画、25 段中文导游配音与 2 首背景音乐：使用即梦 AI（dreamina-canvas）在本项目专属画布生成。剩余景点语音采用浏览器本地语音合成（TTS）朗读。</p>
          <p>• 3D 地标、过山车、游乐设施与动物模型：由本机 Blender 5.0 程序化建模生成 GLB 模型（非官方测绘级数字孪生）。</p>
          <p>• 实时天气与预报：Open-Meteo API（主用）与 wttr.in（备用），对应经纬度约 23.00°N, 113.32°E（广州番禺长隆）。</p>
        </div>`;
    }
  }

  _showParkOverviewModal() {
    // Reuse weather modal? Better create modal element on the fly inside body
    let m = this.$('overview-modal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'overview-modal';
      m.className = 'modal narrow-modal hidden';
      document.getElementById('app').appendChild(m);
    }
    m.innerHTML = `
      <div class="modal-head"><h2>🏰 广州长隆五大园区速览</h2><button class="close-btn" id="ov-close">✕</button></div>
      <div class="info-body" style="flex:1;overflow-y:auto;padding:18px 22px;">
        ${this.ctx.parkInfo.parks.map(p => `
          <div class="card-block">
            <h3><span>${esc(p.name)}</span><span class="time-chip">${esc(p.todayHours)}</span></h3>
            <img src="${assetUrl(p.cover)}" style="width:100%;max-height:150px;object-fit:cover;border-radius:10px;margin-bottom:8px;" />
            <p style="font-size:12px;color:#475569;"><b>常规时间：</b>${esc(p.hours)}</p>
            <p style="font-size:12px;color:#475569;"><b>门票参考：</b>${esc(p.ticket)}</p>
            <p>${esc(p.desc)}</p>
            <div class="btn-row">
              <button class="btn-act primary ov-tp" data-pid="${p.poiId}">⚡ 传送到园区入口</button>
              <a class="btn-act" href="${esc(p.url)}" target="_blank" rel="noopener" style="text-decoration:none;">官网页面 ↗</a>
            </div>
          </div>`).join('')}
      </div>`;
    this.closeAllModals();
    m.classList.remove('hidden');
    this.modalOpen = 'overview-modal';
    this.$('panel-backdrop').classList.remove('hidden');
    this.ctx.player.enabled = false;
    m.querySelector('#ov-close').addEventListener('click', () => this.closeModal('overview-modal'));
    m.querySelectorAll('.ov-tp').forEach(b => b.addEventListener('click', () => {
      const poi = this.ctx.poiMap.get(b.dataset.pid);
      this.closeAllModals();
      if (poi) this.ctx.onTeleportPoi(poi, true);
    }));
  }

  // ================= Weather Modal =================
  _renderWeatherModal() {
    const w = this.ctx.weather.getInfo();
    this._syncWeatherChip(w);
    const body = this.$('weather-modal-body');
    if (!body) return;
    const curMode = w.mode;
    const hourlyHtml = (w.hourly && w.hourly.length)
      ? `<div class="card-block"><h3>⏳ 未来数小时预报</h3><div style="display:grid;grid-template-columns:repeat(${Math.min(4, w.hourly.length)},1fr);gap:6px;">${w.hourly.map(h => `<div style="background:#f1f5f9;border-radius:10px;padding:7px 4px;text-align:center;font-size:12px;"><div style="color:#64748b;">${esc(h.time)}</div><div style="font-weight:800;font-size:15px;margin:3px 0;">${Math.round(h.temp)}°C</div><div style="font-size:10px;color:#0284c7;">降水概率 ${h.pop != null ? h.pop + '%' : '--'}</div></div>`).join('')}</div></div>`
      : '';
    const hSliderVal = (w.simHour).toFixed(2);
    body.innerHTML = `
      <div class="w-live-card" style="background:linear-gradient(135deg, ${w.kind === 'rain' || w.kind === 'heavy_rain' || w.kind === 'thunderstorm' ? '#475569, #1e293b' : (w.isDay ? '#0ea5e9, #2563eb' : '#1e3a8a, #312e81')});">
        <div class="w-live-top">
          <div>
            <div style="font-size:14px;opacity:0.92;">${w.isLive ? '📡 长隆当地实时天气' : '🎬 3D 天气演示模式'} · 广州番禺</div>
            <div class="w-big-temp" style="margin-top:6px;">${w.isLive ? w.temp + '°C' : w.kindLabel}</div>
            <div style="margin-top:6px;font-size:15px;font-weight:700;">${w.icon} ${esc(w.kindLabel)}</div>
          </div>
          <div style="text-align:right;font-size:12px;line-height:1.8;opacity:0.94;">
            <div>今日 ${w.low != null ? Math.round(w.low) : '--'}°C ~ ${w.high != null ? Math.round(w.high) : '--'}°C</div>
            <div>日出 ${esc(w.sunriseStr)} · 日落 ${esc(w.sunsetStr)}</div>
            <div>景区模拟时刻：<b>${esc(w.simHourText)}</b></div>
          </div>
        </div>
        <div class="w-meta-grid">
          <div class="w-meta-item">体感温度<b>${w.feelsLike}°C</b></div>
          <div class="w-meta-item">相对湿度<b>${Math.round(w.humidity)}%</b></div>
          <div class="w-meta-item">风速<b>${Math.round(w.windKmph)} km/h</b></div>
          <div class="w-meta-item">云量<b>${Math.round((w.cloudCover || 0) * 100)}%</b></div>
          <div class="w-meta-item">能见度<b>${w.visibilityKm} km</b></div>
          <div class="w-meta-item">降水量<b>${w.precip} mm</b></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;font-size:11px;opacity:0.88;">
          <span>数据源：${esc(w.source)} · 更新时间 ${esc(w.updatedAt)}</span>
          <button id="btn-refresh-weather" class="btn-act" style="padding:4px 9px;font-size:11px;">🔄 刷新实时</button>
        </div>
      </div>
      ${hourlyHtml}
      <div class="card-block">
        <h3>🌈 3D 天气效果切换</h3>
        <p style="margin-top:0;font-size:12px;color:#64748b;">选择「跟随实时天气」将自动根据广州番禺当前气象码与昼夜时间呈现晴天、雨雪、雷雨闪电、云雾、风摇与夜间灯光效果。也可随时选下方预设演示其他天气：</p>
        <div class="preset-grid">
          ${WEATHER_PRESETS.map(p => `<button class="preset-btn ${curMode === p.key ? 'active' : ''}" data-wmode="${p.key}" title="${esc(p.desc)}">${p.label}</button>`).join('')}
        </div>
      </div>
      <div class="card-block">
        <h3>🕒 景区时段光线模拟（搭配天气效果）</h3>
        <div style="display:flex;align-items:center;gap:12px;">
          <input type="range" id="time-of-day-range" min="0" max="23.95" step="0.05" value="${hSliderVal}" style="flex:1;accent-color:var(--brand);" />
          <span id="time-of-day-label" style="font-weight:800;width:52px;text-align:right;">${esc(w.simHourText)}</span>
        </div>
        <div class="btn-row">
          <button class="btn-act tod-btn" data-h="7.4">🌅 清晨日出</button>
          <button class="btn-act tod-btn" data-h="12.5">☀️ 正午阳光</button>
          <button class="btn-act tod-btn" data-h="17.45">🌇 金色黄昏</button>
          <button class="btn-act tod-btn" data-h="20.6">🌃 夜景灯光</button>
        </div>
      </div>
    `;
    body.querySelectorAll('[data-wmode]').forEach(b => {
      b.addEventListener('click', () => {
        this.ctx.weather.setMode(b.dataset.wmode);
        this.toast('天气模式已切换：' + (WEATHER_PRESETS.find(p => p.key === b.dataset.wmode)?.label || ''));
      });
    });
    body.querySelector('#btn-refresh-weather').addEventListener('click', async () => {
      this.toast('正在重新获取广州实时天气…');
      await this.ctx.weather.fetchLiveWeather();
      this._renderWeatherModal();
    });
    const slider = body.querySelector('#time-of-day-range');
    slider.addEventListener('input', (e) => {
      const h = Number(e.target.value);
      this.ctx.weather.setTimeHour(h);
      body.querySelector('#time-of-day-label').textContent = this.ctx.weather.getInfo().simHourText;
    });
    body.querySelectorAll('.tod-btn').forEach(b => {
      b.addEventListener('click', () => {
        this.ctx.weather.setTimeHour(Number(b.dataset.h));
        this._renderWeatherModal();
      });
    });
  }

  _syncWeatherChip(w) {
    this.$('weather-icon').textContent = w.icon;
    this.$('weather-temp').textContent = `${w.temp}°C`;
    this.$('weather-kind').textContent = w.isLive ? `实时·${w.kindLabel}` : `演示·${w.kindLabel}`;
    const btn = this.$('btn-day-night');
    if (btn) {
      btn.textContent = w.isDay ? '🌙 切换夜景' : '☀️ 切换白天';
    }
  }

  // ================= Navigation & Nearby Prompts =================
  setNavigationUI(poiName, distM, hasRoute) {
    if (!poiName) {
      this.$('nav-status-bar').classList.add('hidden');
      return;
    }
    this.$('nav-status-bar').classList.remove('hidden');
    this.$('nav-target-name').textContent = '🎯 ' + poiName + (this.activeRoute ? ` · 第 ${this.activeRoute.stepIdx + 1}/${this.activeRoute.route.steps.length} 站` : '');
    this._setTextCached(this.$('nav-target-dist'), distM !== undefined ? `步行路径距离约 ${formatDist(distM)}${hasRoute ? ' · 跟随蓝色路线前往' : ''}` : '');
    const nextBtn = this.$('btn-next-stop');
    if (this.activeRoute) nextBtn.classList.remove('hidden');
    else nextBtn.classList.add('hidden');
  }

  setAutoWalkButton(active) {
    if (this._autoBtnState === active) return;
    this._autoBtnState = active;
    const b = this.$('btn-autowalk');
    b.textContent = active ? '🚶 自动带路中（点击暂停）' : '🚶 自动带路';
    b.classList.toggle('active', !!active);
  }

  _setTextCached(el, val) {
    if (!el) return;
    if (el.__lastVal !== val) { el.textContent = val; el.__lastVal = val; }
  }

  updateHUD(playerPos, yaw, currentPark, currentZoneLabel, dt, elapsed) {
    // Dirty-checked DOM writes only (no per-frame layout thrashing)
    this._setTextCached(this.$('hud-current-park'), PARK_NAMES[currentPark] || '广州长隆旅游度假区');
    this._setTextCached(this.$('hud-current-zone'), currentZoneLabel || '');
    const qrBtn = this.$('touch-quick-ride');
    if (qrBtn) {
      const rideOpen = !!(this.ctx.rideManager && this.ctx.rideManager.active);
      const showQr = !!(this._isTouch() && this.nearbyRidePoi && !rideOpen && this.$('poi-drawer').classList.contains('hidden') && !this.modalOpen);
      qrBtn.classList.toggle('hidden', !showQr);
      if (showQr) {
        const nm = this.nearbyRidePoi.name;
        qrBtn.textContent = '🎢 乘坐「' + (nm.length > 7 ? nm.slice(0, 7) : nm) + '」';
      }
    }
    const w = this.ctx.weather.getInfo();
    this._setTextCached(this.$('hud-clock'), `🕒 ${w.simHourText}${w.timeOverridden ? '·模拟' : ''}`);

    if (elapsed - this.lastMinimapUpdate > 0.06) {
      const mBar = this.ctx.mapRenderer.drawMinimap(this.$('minimap-canvas'), playerPos, yaw, this.currentNavPath, this.currentNavTarget, this.ctx.pois);
      this._setTextCached(this.$('minimap-scale'), `${mBar}m`);
      this.lastMinimapUpdate = elapsed;
      this._updateLabels(playerPos);
      if (this.modalOpen === 'map-modal' && this.activeMapTab === 'live') {
        this.ctx.mapRenderer.renderBigMap(this.$('bigmap-canvas'), playerPos, yaw, this.currentNavPath, this.currentNavTarget, this.ctx.mapRenderer.visiblePois());
      }
    }

    this._updateNavFlow(elapsed);
    if (this.navBeaconGroup.visible) {
      const pulse = 1 + Math.sin(elapsed * 4) * 0.18;
      this.beaconRing.scale.setScalar(pulse);
    }

    if (window.__rideMgrActive && window.__rideMgrActive()) {
      const tip = this.$('interaction-tip');
      if (!tip.classList.contains('hidden')) tip.classList.add('hidden');
      tip.__lastKey = '';
      this.nearbyRidePoi = null;
    } else if (this.tourStarted && !this.modalOpen) {
      // Only search nearest POI every 0.2s instead of scanning 122 POIs every frame
      if (!this._lastNearCheck || elapsed - this._lastNearCheck > 0.2) {
        this._lastNearCheck = elapsed;
        let best = null, bestD = 42;
        for (const p of this.ctx.pois) {
          const d = Math.hypot(p.x - playerPos.x, p.z - playerPos.z);
          if (d < bestD) { bestD = d; best = p; }
        }
        this.nearbyPoi = best;
        this._nearbyDistRounded = Math.round(bestD);
        const tip = this.$('interaction-tip');
        const drawerHidden = this.$('poi-drawer').classList.contains('hidden');
        const key = best && drawerHidden ? `${best.id}_${this._nearbyDistRounded}_${this.ctx.canRidePoi ? 1 : 0}` : '';
        if (tip.__lastKey !== key) {
          tip.__lastKey = key;
          if (best && drawerHidden) {
            const rideable = this.ctx.canRidePoi && this.ctx.canRidePoi(best) && this._nearbyDistRounded < 38;
            const touchMode = this._isTouch();
            this.nearbyRidePoi = rideable ? best : null;
            const rideHint = rideable ? (touchMode ? ' · 点下方紫色「🎢 乘坐」或右侧「🎢 乘坐」按钮' : ' · <kbd>R</kbd> 乘坐体验') : '';
            tip.innerHTML = touchMode
              ? `👆 轻点查看「${esc(best.name)}」详情${rideable ? '并乘坐' : ''} · 距你 ${this._nearbyDistRounded}m`
              : `<kbd>E</kbd> 查看「${esc(best.name)}」详情与讲解 · 距你 ${this._nearbyDistRounded}m${rideHint}`;
            tip.classList.remove('hidden');
          } else {
            tip.classList.add('hidden');
          }
        }
      }
    } else {
      const tip = this.$('interaction-tip');
      if (!tip.classList.contains('hidden')) { tip.classList.add('hidden'); tip.__lastKey = ''; }
    }
  }

  showBeaconAt(x, z, visible = true) {
    this.navBeaconGroup.position.set(x, 0, z);
    this.navBeaconGroup.visible = visible;
  }

  // Touch controls
  _bindTouchControls() {
    const p = this.ctx.player;
    const zone = this.$('joystick-zone');
    const knob = this.$('joystick-knob');
    let joyId = null, origin = { x: 0, y: 0 };
    const maxR = 44;
    zone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      joyId = t.identifier;
      const rect = zone.getBoundingClientRect();
      origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }, { passive: false });
    zone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) {
          let dx = t.clientX - origin.x, dy = t.clientY - origin.y;
          const len = Math.hypot(dx, dy);
          if (len > maxR) { dx = dx / len * maxR; dy = dy / len * maxR; }
          knob.style.transform = `translate(${dx}px, ${dy}px)`;
          p.touchMove = { x: dx / maxR, y: dy / maxR };
        }
      }
    }, { passive: false });
    const endJoy = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) {
          joyId = null;
          knob.style.transform = '';
          p.touchMove = { x: 0, y: 0 };
        }
      }
    };
    zone.addEventListener('touchend', endJoy);
    zone.addEventListener('touchcancel', endJoy);

    const bindHold = (id, key) => {
      const el = this.$(id);
      el.addEventListener('touchstart', (e) => { e.preventDefault(); if (key === 'run') p.touchRun = true; else if (key === 'jump') p.touchJump = true; }, { passive: false });
      el.addEventListener('touchend', () => { if (key === 'run') p.touchRun = false; else if (key === 'jump') p.touchJump = false; });
    };
    bindHold('touch-run', 'run');
    bindHold('touch-jump', 'jump');
    this.$('touch-interact').addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.nearbyPoi) this.showPoiCard(this.nearbyPoi.id);
    }, { passive: false });
    const qr = this.$('touch-quick-ride');
    if (qr) qr.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const target = this.nearbyRidePoi || this.nearbyPoi;
      if (target && this.ctx.onRidePoi) this.ctx.onRidePoi(target);
    });
    const tipEl = this.$('interaction-tip');
    if (tipEl) tipEl.addEventListener('click', () => {
      if (this._isTouch() && this.nearbyPoi && !this.ctx.rideManager?.active) this.showPoiCard(this.nearbyPoi.id);
    });
  }
}

