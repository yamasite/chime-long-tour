import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { assetUrl, PARK_NAMES, formatDist, clamp } from './utils.js';
import { GridNav } from './world/GridNav.js';
import { PlayerController } from './controls/PlayerController.js';
import { WorldBuilder } from './world/WorldBuilder.js';
import { ModelLibrary } from './world/ModelLibrary.js';
import { CoasterBuilder } from './world/CoasterBuilder.js';
import { Dynamics } from './world/Dynamics.js';
import { WeatherManager } from './weather/WeatherManager.js';
import { AudioManager } from './audio/AudioManager.js';
import { MapRenderer } from './ui/MapRenderer.js';
import { UIManager } from './ui/UIManager.js';
import { SpringFestival } from './world/SpringFestival.js';
import { KidsFestUI } from './ui/KidsFestUI.js';
import { RideManager, FeedingManager, MascotCompanion } from './interact/RideAndPlay.js';
import { AmbientLife } from './world/AmbientLife.js';
import { Interiors } from './world/Interiors.js';
import { AnimalCrowd } from './world/AnimalCrowd.js';
import { TouristCrowd } from './world/TouristCrowd.js';
import { Perimeter } from './world/Perimeter.js';
import { TerrainField } from './world/TerrainField.js';
import { ShuttleTour } from './interact/ShuttleTour.js';
import { GuidedTour } from './interact/GuidedTour.js';
import { Butterflies } from './world/Butterflies.js';
import { mergeDirectMeshes, mergeSubtreeStatic } from './utils/StaticMerger.js';

function pipXY(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-12) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

async function loadJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Fetch failed: ' + url + ' HTTP ' + r.status);
  return r.json();
}

function setProgress(pct, text) {
  const bar = document.getElementById('load-progress-bar');
  const st = document.getElementById('load-status-text');
  if (bar) bar.style.width = `${Math.round(pct)}%`;
  if (st && text) st.textContent = text;
}

async function main() {
  const canvas = document.getElementById('scene-canvas');
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.45, 18000);

  // Environment reflections for GLB PBR materials
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  scene.environmentIntensity = 0.45;

  // Night bloom post-processing composer (daytime uses native canvas MSAA directly for free hardware AA & 60fps)
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.38, 0.55, 1.08);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * 0.72);
  const renderState = { useComposer: false };
  const renderFrame = () => {
    if (renderState.useComposer) composer.render();
    else renderer.render(scene, camera);
  };
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    setFxaaRes();
  });

  setProgress(6, '正在加载园区真实地理坐标与景点数据库…');
  const [mapData, pois, routes, parkInfo, kidNarrData] = await Promise.all([
    loadJSON(assetUrl('data/mapData.json')),
    loadJSON(assetUrl('data/pois.json')),
    loadJSON(assetUrl('data/routes.json')),
    loadJSON(assetUrl('data/parkInfo.json')),
    loadJSON(assetUrl('data/kidNarration.json')).catch(() => ({}))
  ]);
  const poiMap = new Map(pois.map(p => [p.id, p]));
  window.__chimelongPOIMap = poiMap;

  const nav = new GridNav(mapData.grid);
  const player = new PlayerController(camera, canvas, nav);
  // Scenic initial camera before tour starts
  player.teleport(-120, 820, 760, -40, { pitch: -0.18 });

  const audio = new AudioManager();
  let ui = null;

  setProgress(18, '正在接入广州长隆实时天气与天空引擎…');
  const weather = new WeatherManager({
    scene, camera, renderer,
    onChange: (info) => { if (ui) ui._syncWeatherChip(info); },
    onThunder: () => audio.playThunder()
  });

  setProgress(28, '正在铺设 OSM 道路、水系、建筑与亚热带植被…');
  await new Promise(r => setTimeout(r, 30));
  // Clean tree overhang around every POI teleport/spawn point and keep view corridor to model clear of generic blocks
  const segDistM = (px, pz, x1, z1, x2, z2) => {
    const dx = x2 - x1, dz = z2 - z1;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / l2)) : 0;
    return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
  };
  mapData.trees = (mapData.trees || []).filter((tr) => {
    for (const p of pois) {
      const rTree = (p.category === 'hotel' || (p.model && p.model.type === 'circus_dome')) ? 26 : 10.5;
      if (Math.abs(tr[0] - p.x) < rTree && Math.abs(tr[1] - p.z) < rTree && Math.hypot(tr[0] - p.x, tr[1] - p.z) < rTree) return false;
    }
    return true;
  });
  // Remove generic extruded buildings sitting in the viewing corridor between POI spawn and its landmark model
  const parkHutList = [];
  mapData.buildings = (mapData.buildings || []).filter((b) => {
    let bx = 0, bz = 0;
    for (const pt of b.p) { bx += pt[0]; bz += pt[1]; }
    bx /= b.p.length; bz /= b.p.length;
    // Inside theme parks replace plain grey city-box buildings with themed pitched-roof shops/huts at real centroids
    const inParadise = pipXY(bx, bz, mapData.parks.paradise.p);
    const inSafari = pipXY(bx, bz, mapData.parks.safari.p);
    const inBirds = pipXY(bx, bz, mapData.parks.birds.p);
    if (inParadise || inSafari || inBirds) {
      const xs = b.p.map(pt => pt[0]), zs = b.p.map(pt => pt[1]);
      const spanX = Math.max(...xs) - Math.min(...xs), spanZ = Math.max(...zs) - Math.min(...zs);
      parkHutList.push({ x: bx, z: bz, w: Math.min(14, Math.max(8, spanX * 0.65)), d: Math.min(12, Math.max(7, spanZ * 0.65)), h: b.h });
      return false;
    }
    for (const p of pois) {
      if (!p.model || !p.model.type) continue;
      const segLen = Math.hypot(p.mx - p.x, p.mz - p.z);
      if (segLen > 85) continue;
      if (segDistM(bx, bz, p.x, p.z, p.mx, p.mz) < 11 && Math.hypot(bx - p.mx, bz - p.mz) < 55) return false;
    }
    return true;
  });
  window.__parkHutSpots = parkHutList;
  window.__chimelongExcludeSpots = pois.map(p => [p.mx, p.mz, p.model && p.model.type ? 24 : 8]);
  const worldBuilder = new WorldBuilder(scene, mapData, weather);
  const terrainField = new TerrainField(scene, mapData, pois, worldBuilder.terrainGrassMat);
  const wbMerge = mergeSubtreeStatic(worldBuilder.group, new Set(), 500);
  player.groundHeightAt = (x, z) => terrainField.getHeight(x, z);

  setProgress(44, '正在加载 Blender 精建模型的 55 组地标、游乐设施与动物…');
  const modelLib = new ModelLibrary(scene);
  await modelLib.loadAll((f) => {
    setProgress(44 + f * 34, `正在加载 Blender GLB 模型… ${Math.round(f * 100)}%`);
  });

  setProgress(80, '正在组装地标建筑与动态游乐设施…');
  await new Promise(r => setTimeout(r, 20));
  modelLib.populatePOIModels(pois);
  // Static batching for non-animated models (big draw-call win)
  const ANIM_TYPES = new Set(['carousel', 'ferris_wheel', 'pendulum', 'drop_tower', 'drop_small', 'pirate_ship', 'swing_chair', 'kiddie_ride', 'balloon_ride', 'water_pool_feature', 'launch_coaster', 'circus_coaster', 'rocket_coaster', 'family_coaster', 'log_flume', 'vertical_coaster_wip', 'water_coaster']);
  const staticIds = new Set(pois.filter(p => p.model && p.model.type && !ANIM_TYPES.has(p.model.type)).map(p => p.id));
  modelLib.consolidateStaticPOIModels(staticIds);

  setProgress(85, '正在铺设过山车轨道、缆车索道与森林小火车…');
  const coasterBuilder = new CoasterBuilder(scene, modelLib);
  coasterBuilder.buildAll(pois, mapData);
  const movingCoasterObjs = new Set();
  for (const tr of (coasterBuilder.trains || [])) for (const car of (tr.cars || [])) movingCoasterObjs.add(car);
  const cbMerge = mergeSubtreeStatic(coasterBuilder.group, movingCoasterObjs, 260);
  console.log('[StaticMerge]', JSON.stringify({ worldBuilder: wbMerge, coaster: cbMerge }));
  await new Promise(r => setTimeout(r, 20));

  setProgress(92, '正在放养动物种群、放飞鸟群与启动实时缆车…');
  const poiMapForDyn = poiMap;
  const dynamics = new Dynamics(scene, modelLib, nav, mapData, pois, poiMapForDyn);
  const dynMoving = new Set();
  for (const s of (dynamics.swans || [])) dynMoving.add(s.mesh);
  for (const bt of (dynamics.boats || [])) dynMoving.add(bt.mesh);
  for (const t of (dynamics.trains || [])) for (const u of (t.units || [])) dynMoving.add(u);
  for (const c of (dynamics.cableCars || [])) dynMoving.add(c.mesh);
  const dynMerge = mergeSubtreeStatic(dynamics.group, dynMoving, 320);
  const ambientLife = new AmbientLife(scene, modelLib, mapData);
  player.setColliders(modelLib.colliders);
  const interiors = new Interiors(scene, nav, modelLib, pois, poiMap, player);
  interiors.build(modelLib, pois, poiMap);
  terrainField.flattenExtra(interiors.rooms.map(r => ({ x: r.x, z: r.z, r: 32 })));
  for (const r of interiors.rooms) mergeDirectMeshes(r.group, { cellSize: 0, namePrefix: 'Room_Batch' });
  const butterflies = new Butterflies(scene, nav);
  const animalCrowd = new AnimalCrowd(scene, modelLib, nav, poiMap);
  const touristCrowd = new TouristCrowd(scene, mapData, nav, poiMap, interiors.rooms);
  const perimeter = new Perimeter(scene, mapData, pois, player);

  // Sound sources for proximity whoosh
  const soundSources = [];
  for (const p of pois) {
    const mt = p.model && p.model.type;
    if (mt && (mt.includes('coaster') || mt === 'pendulum') && p.status === 'open') {
      soundSources.push({ x: p.mx, z: p.mz, type: 'coaster' });
    }
  }
  audio.setSoundSources(soundSources);

  const mapRenderer = new MapRenderer(mapData, pois);

  // Navigation state
  let activeNavTarget = null;
  let activeNavPath = [];
  let routePreviewPoints = null;

  function pathRemainingDistance(pts, fromPos) {
    if (!pts || !pts.length) return fromPos && activeNavTarget ? Math.hypot(activeNavTarget.x - fromPos.x, activeNavTarget.z - fromPos.z) : 0;
    let total = 0;
    let prevX = fromPos.x, prevZ = fromPos.z;
    for (const [x, z] of pts) {
      total += Math.hypot(x - prevX, z - prevZ);
      prevX = x; prevZ = z;
    }
    return total;
  }

  const actions = {
    onTeleportPoi(poi, openCard = false, aerial = false, instant = false) {
      actions.onClearNavigation();
      // Ensure ground mode first so teleport computes proper y
      player.setFlyMode(false);
      const fromX = player.position.x, fromZ = player.position.z;
      const smooth = !instant && ui && ui.tourStarted && !aerial;
      if (!smooth) player.teleport(poi.x, poi.z, poi.mx, poi.mz);
      else {
        player.teleport(poi.x, poi.z, poi.mx, poi.mz);
        player.position.set(fromX, player.groundHeightAt ? player.groundHeightAt(fromX, fromZ) : 0, fromZ);
        player.startFlightTo(poi.x, poi.z, poi.mx, poi.mz, {
          pitch: -0.05,
          onDone: () => { if (ui && !ui.modalOpen) { if (openCard) ui.showPoiCard(poi.id); else ui.toast(`📍 已抵达「${poi.name}」`); } }
        });
      }
      if (aerial) {
        player.setFlyMode(true);
        player.pitch = -0.38;
      }
      if (ui) {
        ui.closeAllModals();
        if (ui.tourStarted) player.enabled = true;
        if (!smooth) { if (openCard) ui.showPoiCard(poi.id); else ui.toast(`📍 已抵达「${poi.name}」`); }
      }
    },
    onNavigateToPoi(poi, announce = true) {
      const distStraight = Math.hypot(poi.x - player.position.x, poi.z - player.position.z);
      // Cross-park long distance (e.g. Birds Park 5km away): guide teleport directly with clear explanation
      if (distStraight > 3200) {
        actions.onTeleportPoi(poi, false);
        ui.toast(`「${poi.name}」距当前位置约 ${(distStraight / 1000).toFixed(1)} 公里，已为您一键直达（实际公共交通可查阅攻略锦囊）`, 5600);
        return;
      }
      // If in fly mode switch back to ground for walking navigation
      if (player.flyMode) player.setFlyMode(false);
      const path = nav.findPath(player.position.x, player.position.z, poi.x, poi.z, 110000);
      if (!path || !path.length) {
        // fallback straight simple path or teleport
        ui.toast('当前位置与目的地间未找到连续步行路径，为您一键传送直达', 4200);
        actions.onTeleportPoi(poi, false);
        return;
      }
      activeNavTarget = { ...poi, virtual: false };
      activeNavPath = path;
      ui.currentNavTarget = poi.id;
      ui.currentNavPath = path;
      ui._drawNav3DLine(path);
      ui.showBeaconAt(poi.x, poi.z, true);
      routePreviewPoints = null;
      const dist = pathRemainingDistance(path, player.position);
      ui.setNavigationUI(poi.name, dist, true);
      if (announce) ui.toast(`🧭 已生成前往「${poi.name}」的步行路线（约 ${formatDist(dist)}），点击「自动带路」或按 W 出发！`, 5000);
    },
    onNavigateToCoords(wx, wz, label = '自选目标点') {
      const [nx, nz] = nav.findNearestWalkable(wx, wz, 18);
      const distStraight = Math.hypot(nx - player.position.x, nz - player.position.z);
      if (distStraight > 3200) {
        actions.onClearNavigation();
        player.setFlyMode(false);
        player.teleport(nx, nz, null, null);
        ui.toast(`目的地距离较远，已直接传送至所选位置附近`, 4200);
        return;
      }
      if (player.flyMode) player.setFlyMode(false);
      const path = nav.findPath(player.position.x, player.position.z, nx, nz, 100000);
      if (!path || !path.length) {
        player.teleport(nx, nz, null, null);
        ui.toast('已为您传送至所选位置附近');
        return;
      }
      activeNavTarget = { id: '_custom_nav', x: nx, z: nz, name: label, virtual: true };
      activeNavPath = path;
      ui.currentNavTarget = activeNavTarget.id;
      ui.currentNavPath = path;
      ui._drawNav3DLine(path);
      ui.showBeaconAt(nx, nz, true);
      ui.setNavigationUI(label, pathRemainingDistance(path, player.position), true);
      ui.toast('已规划前往地图所选点的步行路线');
    },
    onClearNavigation() {
      activeNavTarget = null;
      activeNavPath = [];
      player.stopAutoWalk();
      ui.currentNavTarget = null;
      ui.currentNavPath = [];
      ui._drawNav3DLine([]);
      ui.showBeaconAt(0, 0, false);
      ui.setNavigationUI(null);
      ui.setAutoWalkButton(false);
    },
    onStartAutoWalk() {
      if (player.autoWalking) {
        player.stopAutoWalk();
        ui.setAutoWalkButton(false);
        return;
      }
      if (!activeNavPath || !activeNavPath.length) {
        ui.toast('请先选择一个景点并点击「带我去」生成路线');
        return;
      }
      // Build remaining path from current position to first far waypoint
      const remaining = activeNavPath.slice();
      player.startAutoWalk(remaining, () => {
        ui.setAutoWalkButton(false);
      });
      ui.setAutoWalkButton(true);
      ui.toast('正在沿路线自动带路（按 WASD 可随时接管手动行走）');
    },
    onPreviewRouteMap(pts) {
      routePreviewPoints = pts;
      if (pts.length) {
        // Fit bigmap to bounding box of route
        const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
        mapRenderer.bmCenter.x = (Math.min(...xs) + Math.max(...xs)) / 2;
        mapRenderer.bmCenter.z = (Math.min(...zs) + Math.max(...zs)) / 2;
        mapRenderer.bmScale = 0.16;
      }
    },
    onToggleFly(forceState) {
      const next = forceState !== undefined ? forceState : !player.flyMode;
      player.setFlyMode(next);
      document.getElementById('btn-view-mode').textContent = next ? '🚶 地面漫游' : '🦅 俯瞰模式';
      document.getElementById('btn-view-mode').classList.toggle('active', next);
      if (next) ui.toast('已进入空中俯瞰模式：WASD 平移飞行，Q/E 或 Shift 升降（E上升/Q下降），Space空格 也可微调，再按 F 返回地面');
      else ui.toast('已回到地面第一人称漫游');
    },
    onSetFlyMode(state) {
      player.setFlyMode(state);
      document.getElementById('btn-view-mode').textContent = state ? '🚶 地面漫游' : '🦅 俯瞰模式';
      document.getElementById('btn-view-mode').classList.toggle('active', state);
    },
    onToggleDayNight() {
      const info = weather.getInfo();
      if (info.isDay) {
        weather.setTimeHour(20.4);
        ui.toast('已切换至夜景灯光模式（点击右上角天气卡可恢复实时昼夜或选其他天气）');
      } else {
        weather.setTimeHour(12.5);
        ui.toast('已切换至明亮白天光线（模拟时段，不影响实时天气数据）');
      }
      ui._syncWeatherChip(weather.getInfo());
    },
    onPhotoCapture() {
      renderFrame();
      const srcCanvas = renderer.domElement;
      const out = document.createElement('canvas');
      out.width = 1200;
      out.height = Math.round(1200 * srcCanvas.height / srcCanvas.width) + 110;
      const c2 = out.getContext('2d');
      c2.fillStyle = '#ffffff';
      c2.fillRect(0, 0, out.width, out.height);
      c2.drawImage(srcCanvas, 0, 0, out.width, out.height - 110);
      c2.fillStyle = '#13233d';
      c2.font = 'bold 30px "PingFang SC", sans-serif';
      const pName = document.getElementById('hud-current-park').textContent;
      c2.fillText(`广州长隆旅游度假区 · ${pName} 3D 打卡纪念`, 34, out.height - 58);
      c2.font = '18px "PingFang SC", sans-serif';
      c2.fillStyle = '#64748b';
      const w = weather.getInfo();
      c2.fillText(`模拟导览时间 ${w.simHourText} · 天气 ${w.kindLabel} · 生成于 3D 长隆旅游导览`, 34, out.height - 24);
      const link = document.createElement('a');
      link.download = `长隆3D导览明信片_${Date.now()}.png`;
      link.href = out.toDataURL('image/png');
      link.click();
      ui.toast('📸 已保存你的长隆 3D 导览明信片！');
    }
  };

  ui = new UIManager({
    pois, poiMap, routes, parkInfo, mapData,
    nav, mapRenderer, weather, audio, player, scene, camera,
    ...actions
  });
  // In case weather data arrived before UI init, push now
  if (weather.liveData) ui.ctx.weather.onChange(weather.getInfo());

  const springFest = new SpringFestival(scene, modelLib, mapData, camera, () => audio.playFireworkBoom());
  const kidsFestUI = new KidsFestUI({ audio, player, weather, ui, poiMap, actions }, springFest, kidNarrData);
  window.__kidsFestUI = kidsFestUI;
  if (window.__chimelongApp) { window.__chimelongApp.kidsFestUI = kidsFestUI; window.__chimelongApp.rideManager = rideManager; window.__chimelongApp.ambientLife = ambientLife; window.__chimelongApp.feedingManager = feedingManager; window.__chimelongApp.companion = companion; }

  // Ride HUD element
  const rideHud = document.createElement('div');
  rideHud.className = 'ride-hud-bar hidden';
  rideHud.innerHTML = '<div><div class="ride-hud-title" id="ride-hud-title">乘坐中</div><div class="ride-hud-status" id="ride-hud-status"></div></div><button class="ride-hud-exit" id="ride-hud-exit">下车（Esc / R）</button>';
  document.getElementById('app').appendChild(rideHud);

  const rideManager = new RideManager({ scene, camera, player, pois, poiMap, modelLib, coasterBuilder, dynamics, audio, ui });
  const feedingManager = new FeedingManager({ scene, camera, player, pois, poiMap, dynamics, audio, ui });
  const companion = new MascotCompanion({ scene, camera, player, modelLib, audio });
  window.__rideMgrActive = () => rideManager.active;
  document.getElementById('ride-hud-exit').addEventListener('click', () => rideManager.stopRide());
  ui.ctx.rideManager = rideManager;
  const shuttleTour = new ShuttleTour(scene, nav, poiMap, player, ui, audio);
  const guidedTour = new GuidedTour(scene, player, audio, ui, poiMap);
  document.getElementById('btn-guided-tour').addEventListener('click', () => guidedTour.start());
  player.onStep = () => audio.playFootstep();
  document.getElementById('btn-shuttle-demo').addEventListener('click', () => shuttleTour.start());
  const isTouchUi = () => ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  document.getElementById('ride-hud-exit').textContent = isTouchUi() ? '🚪 下车' : '下车（Esc / R）';
  rideManager.onStateChange = (st) => {
    rideHud.classList.toggle('hidden', !st.active);
    document.getElementById('crosshair').classList.toggle('hidden', st.active);
    document.getElementById('touch-controls').classList.toggle('riding', st.active);
    document.getElementById('ride-hud-exit').textContent = isTouchUi() ? '🚪 下车' : '下车（Esc / R）';
    if (st.active) {
      document.getElementById('ride-hud-title').textContent = (st.kind === 'coaster' ? '🎢 正在乘坐：' : '🎡 正在体验：') + st.name;
      document.getElementById('ride-hud-status').textContent = st.sub || '';
      if (isTouchUi()) ui.toast('🎢 已发车！手指按住画面左右拖动可以转头看风景（双击复位），点顶部红色「🚪 下车」结束', 6500);
    }
  };
  ui.ctx.canRidePoi = (p) => rideManager.canRide(p);
  ui.ctx.canFeedPoi = (p) => feedingManager.canFeedPoi(p);
  ui.ctx.onRidePoi = (p) => {
    audio.stopNarration();
    ui.closePoiDrawer(); ui.closeAllModals();
    actions.onClearNavigation();
    rideManager.startRide(p);
  };
  ui.ctx.onFeedPoi = (p) => { feedingManager.throwFood(p); };
  ui.ctx.onToggleCompanion = () => {
    const on = companion.toggle();
    ui.toast(on ? '🐯 小隆吉祥物来陪你啦！它会跟在你身旁走，按 C 让它摆好姿势合影' : '小隆先回去休息啦（已关闭陪伴）');
    return on;
  };
  ui.ctx.onPosePhoto = () => {
    companion.poseForPhoto();
    ui.toast('📸 小隆已经在镜头前摆好姿势啦！快点击底部「📸 拍明信片」保存合影（12秒内有效）', 6500);
  };
  ui.ctx.onFeedNearby = () => {
    const spot = feedingManager.nearestFeedSpot(45);
    if (spot) feedingManager.throwFood(spot);
    else ui.toast('请走近天鹅湖、长颈鹿广场、亚洲象园或火烈鸟岛等投喂点附近（40米内）再投喂哦');
  };
  ui.ctx.onQuickRideKey = () => {
    if (rideManager.active) { rideManager.stopRide(); return; }
    // find nearest rideable POI within 35m
    let best = null, bestD = 38;
    for (const p of pois) {
      if (!rideManager.canRide(p)) continue;
      const d = Math.hypot(p.x - player.position.x, p.z - player.position.z);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best) ui.ctx.onRidePoi(best);
    else ui.toast('附近 35 米内暂无可乘坐设施（去火箭过山车、转马、摩天轮或缆车/小火车站试试）');
  };

  // Park & zone detection
  function detectLocation(x, z) {
    const parks = mapData.parks;
    const order = ['circus', 'paradise', 'water', 'safari', 'birds'];
    const parkKeyMap = { circus: 'circus', paradise: 'paradise', water: 'water', safari: 'safari', birds: 'birds' };
    for (const k of order) {
      if (parks[k] && pipXY(x, z, parks[k].p)) return { parkKey: parkKeyMap[k], parkLabel: PARK_NAMES[parkKeyMap[k]] };
    }
    // near hotel or transit?
    let bestPoi = null, bestD = 150;
    for (const p of pois) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) { bestD = d; bestPoi = p; }
    }
    if (bestPoi && bestPoi.park === 'hotel') return { parkKey: 'hotel', parkLabel: '长隆主题酒店片区' };
    const metro = poiMap.get('t_metro_e');
    if (metro && Math.hypot(metro.x - x, metro.z - z) < 650) return { parkKey: 'transit', parkLabel: '汉溪长隆地铁广场片区' };
    return { parkKey: 'transit', parkLabel: '广州长隆度假区周边' };
  }

  // Auto-route step advancement when arriving at route waypoint (optional toast)
  let lastZoneCheck = 0;
  let currentParkKey = 'transit';
  let lastHudUpdate = 0;

  // Expose debug handle for automated tests
  window.__chimelongApp = {
    scene, camera, renderer, player, weather, audio, ui, nav, pois, poiMap, mapData, modelLib, coasterBuilder, dynamics, springFest, kidsFestUI, rideManager, ambientLife,
    teleportPoi: (id, openCard = false) => actions.onTeleportPoi(poiMap.get(id), openCard, false, true),
    navigatePoi: (id) => actions.onNavigateToPoi(poiMap.get(id)),
    setWeather: (mode) => weather.setMode(mode),
    startTour: (startMode = 'metro', aerial = false) => ui.startTour(startMode, aerial)
  };
  Object.assign(window.__chimelongApp, { rideManager, ambientLife, feedingManager, companion, interiors, animalCrowd, touristCrowd, perimeter, terrainField, shuttleTour, guidedTour, butterflies, wbMerge, cbMerge, dynMerge, worldBuilder });
  ui.ctx.onEnterIndoor = (pid) => {
    const poi = poiMap.get(pid);
    if (!poi) return;
    const room = interiors.rooms.find(r => r.id === pid);
    if (!room) return;
    if (rideManager.active) rideManager.stopRide();
    ui.closePoiDrawer();
    ui.closeAllModals();
    if (player.flyMode) player.setFlyMode(false);
    const [sx, sz] = room.localToWorld(0, 6.2);
    const [tx, tz] = room.localToWorld(0, -5);
    player.teleport(sx, sz, tx, tz, { pitch: -0.02 });
    ui.toast(`🏠 已进入${room.name}，自由走动参观，从正前方大门可返回室外`);
  };

  // Initial render warm-up
  renderer.render(scene, camera);
  setProgress(100, '一切就绪！欢迎入园。');
  document.getElementById('loading-overlay').classList.add('hidden');
  document.getElementById('welcome-screen').classList.remove('hidden');

  // Main loop
  const clock = new THREE.Clock();
  let elapsed = 0;
  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.1);
    elapsed += dt;

    player.update(dt);
    weather.update(dt, elapsed);
    worldBuilder.update(dt, elapsed, weather);
    modelLib.update(dt, elapsed);
    coasterBuilder.update(dt);
    dynamics.update(dt, elapsed, weather.windStrength || 0.6);

    // Navigation arrival & distance update
    if (activeNavTarget) {
      const dx = activeNavTarget.x - player.position.x;
      const dz = activeNavTarget.z - player.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 8.5) {
        const arrivedName = activeNavTarget.name;
        const poiId = activeNavTarget.virtual ? null : activeNavTarget.id;
        actions.onClearNavigation();
        ui.toast(`🎉 已到达「${arrivedName}」附近！`);
        if (poiId && !ui.modalOpen) setTimeout(() => ui.showPoiCard(poiId), 700);
      } else if (elapsed - lastHudUpdate > 0.5) {
        ui.setNavigationUI(activeNavTarget.name, dist, true);
      }
    }
    // UI auto-walk button updates internally only when state changes
    ui.setAutoWalkButton(player.autoWalking);

    if (elapsed - lastZoneCheck > 0.4) {
      lastZoneCheck = elapsed;
      const info = rideManager.active ? detectLocation(camera.position.x, camera.position.z) : detectLocation(player.position.x, player.position.z);
      currentParkKey = info.parkKey;
      audio.setActivePark(currentParkKey);
      let zoneText = info.parkLabel;
      // find nearest POI for zone context
      let bestD = 140, bestP = null;
      for (const p of pois) {
        const d = Math.hypot(p.x - player.position.x, p.z - player.position.z);
        if (d < bestD) { bestD = d; bestP = p; }
      }
      if (bestP) zoneText = `${bestP.zone} · 近「${bestP.name.length > 8 ? bestP.name.slice(0, 8) + '…' : bestP.name}」(${Math.round(bestD)}m)`;
      const inRoom = interiors.findRoomAt(player.position.x, player.position.z);
      if (inRoom) zoneText = `🏠 ${inRoom.title}（室内参观中）`;
      window.__chimelongZoneLabel = zoneText;
    }

    audio.update(dt, player.position, currentParkKey);
    if (ui.tourStarted) {
      ui.updateHUD(player.position, player.yaw, currentParkKey, window.__chimelongZoneLabel || PARK_NAMES[currentParkKey] || '', dt, elapsed);
    }

    springFest.update(dt, elapsed, weather.nightFactor || 0);
    ambientLife.update(dt, elapsed, weather.nightFactor || 0);
    interiors.update(dt, elapsed);
    animalCrowd.update(dt, elapsed);
    shuttleTour.update(dt, elapsed);
    guidedTour.update(dt, elapsed);
    butterflies.update(dt, elapsed, player.position);
    touristCrowd.update(dt, elapsed);
    if (rideManager.active) {
      rideManager.update(dt, elapsed);
      if (Math.random() < 0.12) {
        const statusEl = document.getElementById('ride-hud-status');
        if (statusEl && rideManager.current) {
          if (rideManager.current.kind === 'coaster') statusEl.textContent = `第 ${rideManager.laps} 圈 · 速度 ${Math.round(65 + Math.sin(elapsed * 3) * 18)} km/h · ${isTouchUi() ? '点上方「下车」结束' : '按 Esc 下车'}`;
          else if (rideManager.current.kind === 'ferris') statusEl.textContent = `正在升至高空观景 · 当前高度约 ${Math.round(camera.position.y)}m`;
          else statusEl.textContent = (rideManager.current.sub || '享受沿途风景') + (isTouchUi() ? ' · 点上方「下车」结束' : ' · 按 Esc 下车');
        }
      }
    }
    feedingManager.update(dt);
    companion.update(dt, elapsed);
    kidsFestUI.update(elapsed);
    const nightF = weather.nightFactor || 0;
    renderState.useComposer = nightF > 0.3;
    if (renderState.useComposer) bloomPass.strength = 0.32 * nightF;
    renderFrame();
  }
  animate();
}

main().catch((err) => {
  console.error('FATAL init error:', err);
  setProgress(100, '初始化遇到问题：' + err.message + '（请刷新重试）');
});
