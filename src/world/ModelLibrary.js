import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assetUrl } from '../utils.js';

const GLB_FILES = [
  'panda', 'koala', 'giraffe', 'elephant', 'tiger_orange', 'tiger_white', 'zebra', 'flamingo',
  'swan_white', 'swan_black', 'dino_trex', 'antelope',
  'coaster_car', 'train_loco', 'train_car', 'cable_car', 'flume_boat',
  'carousel', 'ferris_wheel', 'drop_tower', 'pendulum', 'swing_chair', 'pirate_ship',
  'circus_dome', 'panda_hotel', 'chimelong_hotel', 'hotel_generic', 'gate_arch', 'safari_gate',
  'metro_entrance', 'rail_station', 'bus_stop_shelter', 'service_kiosk', 'restaurant', 'theatre',
  'haunted_house', 'amphitheatre', 'panda_pavilion', 'koala_pavilion', 'tiger_mountain', 'savanna_shelter',
  'elephant_habitat', 'jurassic_gate', 'reptile_house', 'cable_station', 'train_station_safari',
  'water_funnel', 'boat_dock', 'boat', 'bird_canopy', 'hippo_pool', 'plaza_fountain', 'circus_stage',
  'flat_ride_building', 'ufo_building', 'visitor_family', 'zodiac_goat', 'bridge_arch', 'guide_tiger',
  'panda_parts', 'giraffe_parts', 'koala_parts', 'elephant_parts', 'tiger_orange_parts', 'tiger_white_parts', 'flamingo_parts', 'zebra_parts', 'antelope_parts'
];


const PROTECTED_NAMES = new Set(['Spinner', 'Wheel', 'Car', 'Arm', 'Rotor', 'Ship', 'PartBody', 'PartHead']);
function isProtectedNode(name) {
  return PROTECTED_NAMES.has(name) || /^Cabin_\d+$/.test(name || '');
}

// Merge static descendant meshes per material relative to node, preserving named animated pivots
const SHARED_VC_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.05 });
const SHARED_VC_GLOSS_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.12 });

function optimizeSubtree(node) {
  node.updateMatrixWorld(true);
  const meshes = [];
  const protectedKids = [];
  const walk = (obj, isRoot) => {
    if (!isRoot && isProtectedNode(obj.name)) { protectedKids.push(obj); return; }
    if (obj.isMesh) { meshes.push(obj); return; }
    for (const c of [...obj.children]) walk(c, false);
  };
  walk(node, true);

  // Group meshes: emissive/glowing materials kept separate; regular opaque meshes merged via vertex colors into 1-2 draw calls
  const groups = new Map();
  const invNode = new THREE.Matrix4().copy(node.matrixWorld).invert();
  for (const m of meshes) {
    const mat = m.material;
    const e = mat && mat.emissive ? (mat.emissive.r + mat.emissive.g + mat.emissive.b) : 0;
    const hasGlow = e > 0.05 || (mat && mat.emissiveIntensity > 1.2);
    const isGloss = !hasGlow && mat && (mat.roughness ?? 0.7) < 0.3;
    const key = hasGlow ? 'EMIT_' + mat.uuid + '_' + (m.castShadow ? '1' : '0') : 'VC_ALL';
    if (!groups.has(key)) {
      groups.set(key, { mat: hasGlow ? mat : SHARED_VC_MAT, isVC: !hasGlow, cast: hasGlow ? m.castShadow : false, geos: [], name: m.name });
    }
    const rel = new THREE.Matrix4().multiplyMatrices(invNode, m.matrixWorld);
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(rel);
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!hasGlow) {
      // Bake material diffuse color into vertex colors
      const c = (mat && mat.color) ? mat.color : new THREE.Color(0xffffff);
      const cnt = g.attributes.position.count;
      const cols = new Float32Array(cnt * 3);
      for (let i = 0; i < cnt; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    }
    groups.get(key).geos.push(g);
    if (m.parent) m.parent.remove(m);
  }
  for (const { mat, isVC, cast, geos, name } of groups.values()) {
    if (!geos.length) continue;
    // Ensure attribute sets match (glow groups all have uv, vc groups all have color & no uv)
    for (const g of geos) {
      if (!isVC) {
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      } else if (g.attributes.uv) {
        g.deleteAttribute('uv');
      }
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.name = isVC ? 'MergedVC' : name;
    node.add(mesh);
  }
  for (const pk of protectedKids) optimizeSubtree(pk);
}

export class ModelLibrary {
  constructor(scene) {
    this.scene = scene;
    this.templates = new Map();
    this.animations = []; // { update(dt, t) }
    this.poiModels = new Map(); // poiId -> Object3D
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.colliders = [];
    this.staticFlag = false;
  }

  async loadAll(onProgress) {
    const loader = new GLTFLoader();
    let done = 0;
    const tasks = GLB_FILES.map(async (name) => {
      try {
        const gltf = await loader.loadAsync(assetUrl(`assets/models/${name}.glb`));
        const root = gltf.scene;
        root.updateMatrixWorld(true);
        optimizeSubtree(root);
        root.updateMatrixWorld(true);
        root.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            // Ensure materials aren't overly metallic without env (scene.environment handles, plus keep roughness decent)
            if (obj.material && obj.material.isMeshStandardMaterial) {
              if (obj.material.metalness > 0.5) obj.material.metalness = 0.35;
            }
          }
        });
        this.templates.set(name, root);
      } catch (e) {
        console.warn('GLB load failed', name, e);
      } finally {
        done++;
        if (onProgress) onProgress(done / GLB_FILES.length);
      }
    });
    await Promise.all(tasks);
  }

  instantiate(name) {
    const tpl = this.templates.get(name);
    if (!tpl) return null;
    const inst = tpl.clone(true);
    if (name === 'cable_car' || name === 'coaster_car') {
      inst.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    }
    return inst;
  }

  // Generic wrapper placed at (x, z) with yaw facing target (tx, tz)
  placeInstance(name, x, z, opts = {}) {
    const inst = this.instantiate(name);
    if (!inst) return null;
    // Static placed instances cast shadows from their main merged body meshes
    for (const ch of inst.children) {
      if (ch.isMesh && ch.name === 'MergedVC') { ch.castShadow = true; ch.receiveShadow = true; }
    }
    const s = opts.scale ?? 1;
    inst.scale.setScalar(s);
    if (opts.rx !== undefined) inst.rotation.x = opts.rx;
    if (opts.yaw !== undefined) inst.rotation.y = opts.yaw;
    else if (opts.tx !== undefined && opts.tz !== undefined) {
      inst.rotation.y = Math.atan2(opts.tx - x, opts.tz - z);
    }
    inst.position.set(x, opts.y ?? 0, z);
    (opts.parent || this.group).add(inst);
    return inst;
  }

  populatePOIModels(pois) {
    for (const p of pois) {
      const m = p.model;
      if (!m || !m.type) continue;
      const type = m.type;
      // Types handled by dedicated builders (coasters, water coaster, etc.)
      if (['launch_coaster', 'circus_coaster', 'rocket_coaster', 'family_coaster', 'log_flume', 'vertical_coaster_wip', 'water_coaster'].includes(type)) {
        continue; // CoasterBuilder handles
      }
      const x = p.mx, z = p.mz;
      // Default facing: building front (+Z local) toward POI spawn point (sx,sz)
      const yaw = Math.atan2(p.x - x, p.z - z);

      switch (type) {
        case 'gate': {
          const inst = this.placeInstance('gate_arch', x, z, { yaw, scale: (m.w || 24) / 28 });
          if (m.color && inst) {
            this._tintMaterialsMatching(inst, 0x880000, m.color, 0.6);
          }
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'safari_gate': case 'safari_gate_small': {
          const inst = this.placeInstance('safari_gate', x, z, { yaw, scale: type === 'safari_gate_small' ? 0.78 : 1.0 });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'pirate_ship': {
          const inst = this.placeInstance('pirate_ship', x, z, { yaw: yaw + Math.PI / 2 });
          this._registerPirate(inst, false);
          this._addCollider(x, z, 9);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'swing_chair': {
          const inst = this.placeInstance('swing_chair', x, z, { scale: 1.05 });
          this._registerSwingChair(inst, 0.85);
          this._addCollider(x, z, 5);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'pendulum': {
          const inst = this.placeInstance('pendulum', x, z, { scale: m.scale || 1.0, yaw: 0 });
          const isPaused = p.status === 'paused_today';
          this._registerPendulum(inst, isPaused, m.scale || 1);
          this._addCollider(x, z, 8);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'drop_tower': {
          const inst = this.placeInstance('drop_tower', x, z, { scale: 1.0 });
          this._registerDropTower(inst, 1.0);
          this._addCollider(x, z, 5.5);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'drop_small': {
          const inst = this.placeInstance('drop_tower', x, z, { scale: 0.42 });
          this._registerDropTower(inst, 0.55);
          this._addCollider(x, z, 3.2);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'carousel': {
          const inst = this.placeInstance('carousel', x, z, { yaw: 0 });
          this._registerCarousel(inst, 0.55);
          this._addCollider(x, z, 9.2);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'ferris_wheel': {
          const inst = this.placeInstance('ferris_wheel', x, z, { yaw: yaw });
          this._registerFerrisWheel(inst, 0.22);
          this._addCollider(x, z, 5.5);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'circus_dome': {
          const inst = this.placeInstance('circus_dome', x, z, { yaw });
          this._addCollider(x, z, 48);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'panda_hotel': {
          const inst = this.placeInstance('panda_hotel', x, z, { yaw });
          this._addCollider(x, z, 34);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'chimelong_hotel': {
          const inst = this.placeInstance('chimelong_hotel', x, z, { yaw });
          this._addCollider(x, z, 58);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'hotel_generic': {
          const inst = this.placeInstance('hotel_generic', x, z, { yaw });
          this._addCollider(x, z, 22);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'theatre': case 'flat_ride_building': {
          let name = 'theatre';
          if (type === 'flat_ride_building') name = (m.roof === '科幻飞碟') ? 'ufo_building' : 'flat_ride_building';
          const inst = this.placeInstance(name, x, z, { yaw });
          if (inst && m.color && type === 'theatre') this._tintAccent(inst, m.color);
          if (inst && m.color && type === 'flat_ride_building' && name !== 'ufo_building') this._tintAccent(inst, m.color);
          this._addCollider(x, z, name === 'theatre' ? 15 : 11);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'restaurant': {
          const inst = this.placeInstance('restaurant', x, z, { yaw });
          if (m.color) this._tintAccent(inst, m.color);
          this._addCollider(x, z, 10);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'haunted_house': {
          const inst = this.placeInstance('haunted_house', x, z, { yaw });
          this._addCollider(x, z, 11);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'amphitheatre': {
          const inst = this.placeInstance('amphitheatre', x, z, { yaw: yaw + Math.PI });
          // amphitheatre seating faces +Y in blender (stage at +Y north) -> orient stage away from spawn so audience faces stage from spawn side
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'panda_pavilion': case 'closed_pavilion': {
          const inst = this.placeInstance('panda_pavilion', x, z, { yaw });
          if (type === 'closed_pavilion') this.addConstructionHoarding(x, z, 17, '展区升级改造 · 暂停开放');
          else this._addCollider(x, z, 12);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'koala_pavilion': {
          const inst = this.placeInstance('koala_pavilion', x, z, { yaw });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'tiger_mountain': {
          const inst = this.placeInstance('tiger_mountain', x, z, { yaw });
          this._addCollider(x, z, 16);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'savanna_shelter': {
          const inst = this.placeInstance('savanna_shelter', x, z, { yaw: yaw + Math.PI });
          this._addCollider(x, z, 8);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'elephant_habitat': {
          const inst = this.placeInstance('elephant_habitat', x, z, { yaw });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'jurassic_gate': {
          const inst = this.placeInstance('jurassic_gate', x, z, { yaw });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'jungle_boardwalk': {
          const inst = this.placeInstance('bird_canopy', x, z, { yaw });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'swan_lake_deck': case 'flamingo_pond': {
          const inst = this.placeInstance('boat_dock', x, z, { yaw });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'reptile_house': {
          const inst = this.placeInstance('reptile_house', x, z, { yaw });
          this._addCollider(x, z, 12);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'train_station': {
          // Orient platform parallel to track tangent (set later by Dynamics or default yaw)
          const inst = this.placeInstance('train_station_safari', x, z, { yaw: 0 });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'cable_station_main': case 'cable_station': {
          // Placed & oriented by Dynamics (cable loop builder) via poiModels
          break;
        }
        case 'circus_stage': {
          const inst = this.placeInstance('circus_stage', x, z, { yaw });
          this._addCollider(x, z, 13);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'plaza_decor': case 'circus_carnival': {
          const inst = this.placeInstance('plaza_fountain', x, z, { yaw });
          this._addCollider(x, z, 7.5);
          if (type === 'circus_carnival') {
            // Add colorful circus tents around plaza
            this._placeCircusTents(x, z);
          }
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'kiddie_ride': {
          const inst = this.makeKiddieRide(m.color || 0x38bdf8);
          inst.position.set(x, 0, z);
          this.group.add(inst);
          this.poiModels.set(p.id, inst);
          this._addCollider(x, z, 4.5);
          break;
        }
        case 'balloon_ride': {
          const inst = this.makeBalloonRide();
          inst.position.set(x, 0, z);
          this.group.add(inst);
          this.poiModels.set(p.id, inst);
          this.poiModels.set(p.id, inst);
          this._addCollider(x, z, 5);
          break;
        }
        case 'metro_entrance': {
          const inst = this.placeInstance('metro_entrance', x, z, { yaw: 0 });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'rail_station': {
          const inst = this.placeInstance('rail_station', x, z, { yaw: 0 });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'bus_stop_shelter': {
          const inst = this.placeInstance('bus_stop_shelter', x, z, { yaw });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'service_kiosk': {
          const inst = this.placeInstance('service_kiosk', x, z, { yaw });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'water_funnel': {
          const inst = this.placeInstance('water_funnel', x, z, { yaw });
          if (p.id === 'w_funnels') {
            // twin funnels: place second one beside
            const second = this.placeInstance('water_funnel', x + 34, z + 8, { yaw });
            if (second) second.rotation.y = yaw + 0.3;
          }
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'water_pool_feature': {
          const inst = this.makeWaterParkFeature(p.id, x, z, yaw);
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'bird_canopy': {
          const inst = this.placeInstance('bird_canopy', x, z, { yaw });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'boat_dock': {
          const inst = this.placeInstance('boat_dock', x, z, { yaw });
          this.poiModels.set(p.id, inst);
          break;
        }
        case 'hippo_pool': {
          const inst = this.placeInstance('hippo_pool', x, z, { yaw });
          this.poiModels.set(p.id, inst);
          break;
        }
        default:
          break;
      }
    }
  }


  // Merge non-animated POI models into spatial static batches (huge draw-call reduction, preserves baked vertex colors & emissive)
  consolidateStaticPOIModels(staticAllowedIds) {
    const allowed = staticAllowedIds instanceof Set ? staticAllowedIds : new Set(staticAllowedIds || []);
    const buckets = new Map(); // key: tileX_tileZ_matType -> geos
    const tmpV = new THREE.Color();
    const toRemove = [];
    for (const [pid, inst] of this.poiModels.entries()) {
      if (!inst || !allowed.has(pid)) continue;
      // Skip root groups that have children with named animatable pivots (safety)
      inst.updateMatrixWorld(true);
      inst.traverse((m) => {
        if (!m.isMesh) return;
        const mat = m.material;
        const hasTex = !!mat.map;
        const hasGlow = (mat.emissive && (mat.emissive.r + mat.emissive.g + mat.emissive.b) > 0.08);
        const wx = inst.position.x, wz = inst.position.z;
        const tx = Math.floor(wx / 350), tz = Math.floor(wz / 350);
        const key = `${tx}_${tz}_` + (hasTex ? 'T_' + mat.uuid : (hasGlow ? 'G_' + mat.uuid : 'VC'));
        if (!buckets.has(key)) buckets.set(key, { mat: (hasTex || hasGlow) ? mat : SHARED_VC_MAT, geos: [] });
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrixWorld);
        for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!hasTex && !hasGlow) {
          // Ensure color attribute (use existing color if present, else white*mat.color)
          const cnt = g.attributes.position.count;
          if (!g.attributes.color) {
            const cols = new Float32Array(cnt * 3);
            const c = mat.color || new THREE.Color(0xffffff);
            for (let i = 0; i < cnt; i++) { cols[i*3] = c.r; cols[i*3+1] = c.g; cols[i*3+2] = c.b; }
            g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
          }
        } else if (hasTex) {
          if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        }
        // Check attribute set compatibility within VC bucket (all have pos/normal/color only)
        buckets.get(key).geos.push(g);
      });
      toRemove.push(inst);
    }
    for (const inst of toRemove) if (inst.parent) inst.parent.remove(inst);
    let mergedMeshes = 0;
    for (const { mat, geos } of buckets.values()) {
      try {
        const merged = mergeGeometries(geos, false);
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.name = 'StaticBatch';
        this.group.add(mesh);
        mergedMeshes++;
      } catch (_) {}
    }
    console.log('[StaticBatch] batched', toRemove.length, 'static models into', mergedMeshes, 'meshes');
  }

  _addCollider(x, z, r) {
    this.colliders.push({ x, z, r });
  }

  _tintAccent(root, hex) {
    if (!root) return;
    root.traverse((obj) => {
      if (obj.isMesh && /^Accent/.test(obj.name)) {
        obj.material = obj.material.clone();
        obj.material.color.setHex(hex);
      }
    });
  }

  _tintMaterialsMatching(root, matchHex, toHex, tolerance) {
    if (!root) return;
    const target = new THREE.Color(matchHex);
    root.traverse((obj) => {
      if (obj.isMesh && obj.material && obj.material.color) {
        const c = obj.material.color;
        const diff = Math.abs(c.r - target.r) + Math.abs(c.g - target.g) + Math.abs(c.b - target.b);
        if (diff < tolerance * 3) {
          obj.material = obj.material.clone();
          obj.material.color.setHex(toHex);
        }
      }
    });
  }

  _registerCarousel(inst, speed = 0.55) {
    if (!inst) return;
    const spinner = inst.getObjectByName('Spinner');
    const horses = [];
    inst.traverse((o) => {
      if (o.name && o.name.startsWith('Horse_')) horses.push({ o, baseY: o.position.y });
    });
    if (spinner) {
      this.animations.push({
        update: (dt, t) => {
          spinner.rotation.y += dt * speed;
          for (let i = 0; i < horses.length; i++) {
            const h = horses[i];
            h.o.position.y = h.baseY + Math.sin(t * 2.2 + i * 0.9) * 0.26;
          }
        }
      });
    }
  }

  _registerFerrisWheel(inst, speed = 0.2) {
    if (!inst) return;
    const wheel = inst.getObjectByName('Wheel');
    const cabins = [];
    inst.traverse((o) => {
      if (o.name && /^Cabin_\d+$/.test(o.name)) cabins.push(o);
    });
    if (wheel) {
      this.animations.push({
        update: (dt) => {
          wheel.rotation.z += dt * speed;
          for (const cab of cabins) cab.rotation.z = -wheel.rotation.z;
        }
      });
    }
  }

  _registerDropTower(inst, rate = 1.0) {
    if (!inst) return;
    const car = inst.getObjectByName('Car');
    if (!car) return;
    const phaseOffset = Math.random() * 20;
    this.animations.push({
      update: (dt, t) => {
        const T = ((t * rate + phaseOffset) % 22);
        let y = 3.0;
        if (T < 5.5) {
          const u = T / 5.5;
          y = 3.0 + 42.0 * (u * u * (3 - 2 * u)); // smooth rise to 45
        } else if (T < 9.2) {
          y = 45.0 + Math.sin(T * 9) * 0.12;
        } else if (T < 10.3) {
          const u = (T - 9.2) / 1.1;
          y = 45.0 - 41.5 * (u * u); // free-fall acceleration
        } else if (T < 12.5) {
          y = 3.5 + Math.abs(Math.sin((T - 10.3) * 5)) * 2.2 * (1 - (T - 10.3) / 2.2);
        }
        car.position.y = y;
      }
    });
  }

  _registerPendulum(inst, paused = false, scale = 1) {
    if (!inst) return;
    const arm = inst.getObjectByName('Arm');
    if (!arm) return;
    const phase = Math.random() * 5;
    this.animations.push({
      update: (dt, t) => {
        if (paused) {
          arm.rotation.z = 0; // standing idle today
        } else {
          arm.rotation.z = Math.sin((t + phase) * 0.95) * 1.08;
        }
      }
    });
  }

  _registerPirate(inst, paused = false) {
    if (!inst) return;
    const ship = inst.getObjectByName('Ship');
    if (!ship) return;
    const phase = Math.random() * 3;
    this.animations.push({
      update: (dt, t) => {
        ship.rotation.z = paused ? 0 : Math.sin((t + phase) * 1.15) * 0.78;
      }
    });
  }

  _registerSwingChair(inst, speed = 0.8) {
    if (!inst) return;
    const rotor = inst.getObjectByName('Rotor');
    if (!rotor) return;
    this.animations.push({
      update: (dt) => { rotor.rotation.y += dt * speed; }
    });
  }


  _mergeStaticGroupByColor(group) {
    // Merge direct child meshes of group sharing same material color into 1 geometry per color
    const buckets = new Map();
    const toRemove = [];
    group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
    for (const child of group.children) {
      if (!child.isMesh || child.geometry.attributes.position.count > 800) continue;
      const hex = child.material.color ? child.material.color.getHex() : 0xffffff;
      if (!buckets.has(hex)) buckets.set(hex, []);
      const g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
      const rel = new THREE.Matrix4().multiplyMatrices(inv, child.matrixWorld);
      g.applyMatrix4(rel);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      buckets.get(hex).push(g);
      toRemove.push(child);
    }
    for (const c of toRemove) group.remove(c);
    for (const [hex, geos] of buckets.entries()) {
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const m = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.6 }));
      m.castShadow = true;
      group.add(m);
    }
  }

  makeKiddieRide(color = 0x38bdf8) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.4, 0.35, 24), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 }));
    base.position.y = 0.17;
    g.add(base);
    const rotor = new THREE.Group();
    rotor.position.y = 0.35;
    g.add(rotor);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.8, 4.6, 12), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    pole.position.y = 2.3; pole.castShadow = true;
    rotor.add(pole);
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.2, 16), new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
    canopy.position.y = 5.1; canopy.castShadow = true;
    rotor.add(canopy);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.25, roughness: 0.45 });
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8;
      const x = Math.cos(a) * 3.8, z = Math.sin(a) * 3.8;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 3.2), ringMat);
      arm.position.set(x * 0.55, 3.9, z * 0.55);
      arm.lookAt(0, 3.9, 0);
      rotor.add(arm);
      const seat = new THREE.Mesh(new THREE.SphereGeometry(0.72, 10, 8), new THREE.MeshStandardMaterial({ color: [0xf43f5e, 0xfacc15, 0x38bdf8, 0x4ade80][i % 4], roughness: 0.6 }));
      seat.scale.set(1, 0.8, 1.2);
      seat.position.set(x, 1.2, z);
      seat.castShadow = true;
      rotor.add(seat);
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.7, 4), ringMat);
      chain.position.set(x, 2.7, z);
      rotor.add(chain);
    }
    this._mergeStaticGroupByColor(rotor);
    const phase = Math.random() * 6;
    this.animations.push({
      update: (dt, t) => {
        rotor.rotation.y += dt * 0.85;
        rotor.position.y = 0.35 + Math.sin(t * 2 + phase) * 0.08;
      }
    });
    return g;
  }

  makeBalloonRide() {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(7, 7.5, 0.4, 24), new THREE.MeshStandardMaterial({ color: 0xd6d3d1 }));
    base.position.y = 0.2; g.add(base);
    const rotor = new THREE.Group();
    rotor.position.y = 0.4;
    g.add(rotor);
    const center = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.2, 8, 14), new THREE.MeshStandardMaterial({ color: 0xf59e0b }));
    center.position.y = 4; rotor.add(center);
    const balloonCols = [0xf43f5e, 0x38bdf8, 0xa855f7, 0xf59e0b, 0x10b981, 0xec4899];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6;
      const x = Math.cos(a) * 5.4, z = Math.sin(a) * 5.4;
      const balloon = new THREE.Mesh(new THREE.SphereGeometry(1.6, 14, 10), new THREE.MeshStandardMaterial({ color: balloonCols[i], roughness: 0.55 }));
      balloon.scale.set(1, 1.2, 1);
      balloon.position.set(x, 5.4, z);
      balloon.castShadow = true;
      rotor.add(balloon);
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.55, 0.9, 10), new THREE.MeshStandardMaterial({ color: 0x92400e }));
      basket.position.set(x, 2.9, z);
      rotor.add(basket);
    }
    this._mergeStaticGroupByColor(rotor);
    this.animations.push({ update: (dt, t) => { rotor.rotation.y += dt * 0.42; } });
    return g;
  }

  makeWaterParkFeature(id, x, z, yaw) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    if (id === 'w_wave_pool') {
      // Big wave pool with sandy beach
      const sand = new THREE.Mesh(new THREE.CircleGeometry(34, 40), new THREE.MeshStandardMaterial({ color: 0xebd9a7, roughness: 0.9 }));
      sand.rotation.x = -Math.PI / 2; sand.position.y = 0.16;
      g.add(sand);
      const water = new THREE.Mesh(new THREE.CircleGeometry(27, 40), new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, roughness: 0.15, clearcoat: 0.8 }));
      water.rotation.x = -Math.PI / 2; water.position.set(0, 0.24, -3);
      g.add(water);
      // wave machine building at north edge
      const waveHouse = new THREE.Mesh(new THREE.BoxGeometry(34, 9, 10), new THREE.MeshStandardMaterial({ color: 0x0e7490 }));
      waveHouse.position.set(0, 4.5, -28); waveHouse.castShadow = true;
      g.add(waveHouse);
    } else if (id === 'w_lazy_river') {
      // Lazy river ring
      const torus = new THREE.Mesh(new THREE.TorusGeometry(24, 3.8, 12, 48), new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.18 }));
      torus.rotation.x = Math.PI / 2; torus.position.y = 0.35;
      g.add(torus);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(28.2, 0.6, 8, 48), new THREE.MeshStandardMaterial({ color: 0xfde68a }));
      rim.rotation.x = Math.PI / 2; rim.position.y = 0.4;
      g.add(rim);
      // floating tubes in river
      const tubeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
      const tubes = [];
      for (let i = 0; i < 10; i++) {
        const tm = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.35, 8, 16), tubeMat);
        tm.rotation.x = Math.PI / 2;
        g.add(tm);
        tubes.push({ m: tm, phase: i / 10 });
      }
      this.animations.push({
        update: (dt, t) => {
          for (const tb of tubes) {
            const a = ((t * 0.02 + tb.phase) % 1) * Math.PI * 2;
            tb.m.position.set(Math.cos(a) * 24, 0.85, Math.sin(a) * 24);
          }
        }
      });
    } else {
      // Colorful slide complex (compact tower + 2 spiral/colored tubes into splash pool)
      const cols = [0xf43f5e, 0xf59e0b, 0x10b981, 0x3b82f6];
      const tower = new THREE.Mesh(new THREE.BoxGeometry(6, 16, 6), new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }));
      tower.position.set(0, 8, 10); tower.castShadow = true; g.add(tower);
      for (let s = 0; s < 2; s++) {
        const pts = [];
        for (let i = 0; i <= 30; i++) {
          const u = i / 30;
          const a = u * Math.PI * 3 + s * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * (8 - u * 4) + (s - 0.5) * 4, 15 * (1 - u) + 0.6, 10 - u * 18 + Math.sin(a) * (6 - u * 3)));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 1.05, 10, false), new THREE.MeshStandardMaterial({ color: cols[s + (id.length % 2)], roughness: 0.4 }));
        tube.castShadow = true;
        g.add(tube);
      }
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 0.5, 28), new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.15 }));
      pool.position.set(0, 0.25, -9);
      g.add(pool);
    }
    this.group.add(g);
    return g;
  }

  addConstructionHoarding(cx, cz, radius, labelText) {
    // Blue/orange construction fence panels around circle with gaps for viewing, plus a yellow crane silhouette
    const group = new THREE.Group();
    group.position.set(cx, 0, cz);
    const panelMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.65 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65 });
    const n = Math.max(12, Math.round(radius * 0.9));
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n;
      const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
      const p = new THREE.Mesh(new THREE.BoxGeometry((2 * Math.PI * radius) / n - 0.15, 2.6, 0.18), i % 4 === 0 ? stripeMat : panelMat);
      p.position.set(x, 1.3, z);
      p.rotation.y = -a + Math.PI / 2;
      p.castShadow = true;
      group.add(p);
    }
    // Yellow tower crane next to construction site
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
    const mast = new THREE.Mesh(new THREE.BoxGeometry(1.8, 48, 1.8), craneMat);
    mast.position.set(-radius * 0.6, 24, -radius * 0.5); mast.castShadow = true;
    group.add(mast);
    const jib = new THREE.Mesh(new THREE.BoxGeometry(36, 1.4, 1.4), craneMat);
    jib.position.set(-radius * 0.6 + 10, 47, -radius * 0.5);
    group.add(jib);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 18, 4), new THREE.MeshBasicMaterial({ color: 0x1f2937 }));
    cable.position.set(-radius * 0.6 + 24, 37, -radius * 0.5);
    group.add(cable);
    this.group.add(group);
    return group;
  }

  _placeCircusTents(cx, cz) {
    const colors = [0xe11d48, 0x7c3aed, 0x0ea5e9];
    for (let i = 0; i < 3; i++) {
      const a = (Math.PI * 2 * i) / 3;
      const x = cx + Math.cos(a) * 26, z = cz + Math.sin(a) * 26;
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 6, 16), new THREE.MeshStandardMaterial({ color: 0xfffbeb }));
      base.position.y = 3; base.castShadow = true;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(8, 7, 16), new THREE.MeshStandardMaterial({ color: colors[i] }));
      roof.position.y = 9.5; roof.castShadow = true;
      g.add(base, roof);
      g.position.set(x, 0, z);
      this.group.add(g);
    }
  }

  update(dt, t) {
    for (let i = 0; i < this.animations.length; i++) {
      this.animations[i].update(dt, t);
    }
  }
}
