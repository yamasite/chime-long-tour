import { assetUrl, esc } from '../utils.js';

export const BADGES = [
  { id: 'b_train', poiId: 's_train_station', icon: '🚂', title: '小火车小司机', hint: '去北门坐森林小火车' },
  { id: 'b_panda', poiId: 's_panda_land', icon: '🐼', title: '熊猫观察员', hint: '去熊猫乐园看滚滚' },
  { id: 'b_koala', poiId: 's_koala', icon: '🐨', title: '考拉抱抱星', hint: '去考拉园找树上萌宝' },
  { id: 'b_tiger', poiId: 's_tiger_hill', icon: '🐯', title: '百虎小勇士', hint: '去百虎山看白虎跳水' },
  { id: 'b_giraffe', poiId: 's_giraffe', icon: '🦒', title: '长颈鹿好朋友', hint: '去长颈鹿广场打招呼' },
  { id: 'b_swan', poiId: 's_swan_lake', icon: '🦢', title: '天鹅湖小诗人', hint: '去天鹅湖数天鹅' },
  { id: 'b_rocket', poiId: 'p_rocket', icon: '🚀', title: '火箭小勇士', hint: '去看看火箭过山车' },
  { id: 'b_horse', poiId: 'p_carousel', icon: '🎠', title: '童话小骑士', hint: '去坐梦幻转马' },
  { id: 'b_wheel', poiId: 'p_ferris', icon: '🎡', title: '云端飞行员', hint: '去欢乐摩天轮看风景' },
  { id: 'b_circus_c', poiId: 'p_circus_coaster', icon: '🌈', title: '彩虹过山车星', hint: '去奇幻马戏村找马戏过山车' },
  { id: 'b_circus', poiId: 'c_main_hall', icon: '🎪', title: '马戏小明星', hint: '去白色穹顶大马戏' },
  { id: 'b_bird', poiId: 'b_flying_show', icon: '🦩', title: '飞鸟守护神', hint: '去飞鸟乐园看百鸟飞歌' }
];

export const POI_TO_KID_KEY = {
  s_panda_land: 'kid_panda',
  s_koala: 'kid_koala',
  s_tiger_hill: 'kid_tiger',
  s_giraffe: 'kid_giraffe',
  s_train_station: 'kid_train',
  s_cable_loop: 'kid_cable',
  s_cable_swan_st: 'kid_cable',
  s_cable_savanna_st: 'kid_cable',
  p_rocket: 'kid_rocket',
  p_carousel: 'kid_carousel',
  p_ferris: 'kid_carousel',
  c_main_hall: 'kid_circus',
  b_flying_show: 'kid_birds',
  b_flamingo_island: 'kid_birds',
  b_gate: 'kid_birds',
  s_swan_lake: 'kid_swan',
  p_gate_south: 'kid_welcome',
  t_metro_e: 'kid_welcome'
};

const STORAGE_KEY = 'chimelong_badges_v1';
const NAME_KEY = 'chimelong_kid_name';

export class KidsFestUI {
  constructor(ctx, springFest, kidNarrData) {
    this.ctx = ctx;
    this.springFest = springFest;
    this.unlocked = new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'));
    this.kidName = localStorage.getItem(NAME_KEY) || '';
    this.modalOpen = false;

    // Register kid narration with AudioManager (mapping POI id -> kid clip data)
    const byPoi = {};
    for (const [poiId, key] of Object.entries(POI_TO_KID_KEY)) {
      if (kidNarrData[key]) byPoi[poiId] = kidNarrData[key];
    }
    ctx.audio.setKidNarration(byPoi, kidNarrData);

    this._injectButtonAndModal();
    this._lastBadgeCheck = 0;
  }

  _injectButtonAndModal() {
    const wrap = document.querySelector('.hud-center-btns');
    if (wrap) {
      const b = document.createElement('button');
      b.className = 'nav-chip kid-chip';
      b.textContent = '🧒 儿童新春';
      b.style.cssText = 'background:linear-gradient(135deg,#ff4d79,#ff9636);color:#fff;border-color:transparent;font-weight:900;';
      b.addEventListener('click', () => this.toggleModal());
      wrap.appendChild(b);
    }

    // Small floating badge progress pill under top-left location (below quick travel)
    const pill = document.createElement('button');
    pill.id = 'badge-progress-pill';
    pill.style.cssText = 'position:fixed;bottom:76px;left:16px;z-index:41;background:rgba(255,247,237,0.95);border:2px solid #fbbf24;border-radius:20px;padding:6px 12px;font-size:12px;font-weight:800;color:#9a3412;box-shadow:0 6px 20px rgba(0,0,0,0.14);cursor:pointer;';
    this.badgePill = pill;
    this._syncPill();
    document.getElementById('app').appendChild(pill);
    pill.classList.add('hidden');
    pill.addEventListener('click', () => this.openModal('badges'));

    const modal = document.createElement('div');
    modal.id = 'kids-modal';
    modal.className = 'modal narrow-modal hidden';
    modal.style.cssText = 'background:#fff8f0;';
    modal.innerHTML = `
      <div class="modal-head" style="background:linear-gradient(90deg,#fff1f2,#ffedd5);">
        <div class="modal-title-group">
          <h2 style="color:#be123c;">🧒 儿童新春乐园 · 和爸爸妈妈一起玩</h2>
          <span class="modal-sub">小隆姐姐讲故事 · 新春灯会烟花 · 集齐徽章拿奖状</span>
        </div>
        <button class="close-btn" id="kids-close">✕</button>
      </div>
      <div class="sub-tabs" style="background:#fff8f0;" id="kids-tabs">
        <button class="stab active" data-ktab="story">🎙️ 童趣讲解</button>
        <button class="stab" data-ktab="fest">🧨 新春庙会烟花</button>
        <button class="stab" data-ktab="badges">🎖️ 我的徽章</button>
      </div>
      <div class="info-body" id="kids-body" style="background:#fff8f0;"></div>
    `;
    document.getElementById('app').appendChild(modal);
    modal.querySelector('#kids-close').addEventListener('click', () => this.closeModal());
    modal.querySelectorAll('#kids-tabs .stab').forEach(tab => {
      tab.addEventListener('click', () => this.openTab(tab.dataset.ktab));
    });

    // Add CNY 2027 tab into main 攻略锦囊 info-modal tabs
    const infoTabs = document.getElementById('info-subtabs');
    if (infoTabs && !infoTabs.querySelector('[data-istab="cny2027"]')) {
      const b = document.createElement('button');
      b.className = 'stab';
      b.dataset.istab = 'cny2027';
      b.textContent = '🧧 2027春节';
      infoTabs.insertBefore(b, infoTabs.firstChild);
    }
  }

  _syncPill() {
    if (!this.badgePill) return;
    this.badgePill.textContent = `🎖️ 我的探险徽章 ${this.unlocked.size}/${BADGES.length}`;
  }

  syncVisibility() {
    if (this.badgePill) this.badgePill.classList.toggle('hidden', !this.ctx.ui.tourStarted);
  }

  openTab(key) {
    this.currentTab = key;
    document.querySelectorAll('#kids-tabs .stab').forEach(t => t.classList.toggle('active', t.dataset.ktab === key));
    const body = document.getElementById('kids-body');
    if (key === 'story') {
      const isKid = this.ctx.audio.kidMode;
      body.innerHTML = `
        <div class="card-block" style="background:linear-gradient(135deg,#fff1f2,#fef3c7);border-color:#fecdd3;">
          <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
            <img src="${assetUrl('assets/jimeng/img/mascot.jpg')}" style="width:78px;height:78px;border-radius:50%;object-fit:cover;" />
            <div style="flex:1;min-width:220px;">
              <h3 style="margin:0 0 5px;">🎙️ 小隆姐姐的童趣故事讲解</h3>
              <p style="margin:0;font-size:13px;">用小朋友喜欢的方式讲动物冷知识（如“火烈鸟为什么是粉色的”“考拉为什么抱树睡觉”）！已配好 <b>12 段童趣专属配音</b>，去景点详情页点「语音讲解」也会自动播放儿童版哦。</p>
            </div>
          </div>
          <div class="btn-row" style="margin-top:14px;">
            <button id="btn-toggle-kidmode" class="btn-act ${isKid ? 'green' : 'primary'}" style="font-size:14px;padding:10px 18px;">
              ${isKid ? '✅ 童趣讲解已开启（点击切回成人导游版）' : '🔊 开启童趣讲解模式'}
            </button>
            <button id="btn-play-kid-welcome" class="btn-act blue">▶ 试听小隆姐姐打招呼</button><button id="btn-kid-companion" class="btn-act" style="background:#fef3c7;color:#92400e;">🐯 开启小隆陪伴</button><button id="btn-kid-pose" class="btn-act" style="background:#fce7f3;color:#9d174d;">📸 与小隆摆姿势合影</button>
          </div>
        </div>
        <div class="card-block">
          <h3>🐾 小朋友们最爱的明星点位（一键传送）</h3>
          <div class="preset-grid" style="grid-template-columns:repeat(3,1fr);">
            ${[
              ['🐼 去看大熊猫三胞胎', 's_panda_land'], ['🐨 抱树睡觉的考拉', 's_koala'], ['🚂 森林小火车', 's_train_station'],
              ['🎠 梦幻旋转木马', 'p_carousel'], ['🦒 喂长颈鹿树叶', 's_giraffe'], ['🦩 粉色火烈鸟', 'b_flamingo_island']
            ].map(([label, pid]) => `<button class="preset-btn kid-jump" data-pid="${pid}">${label}</button>`).join('')}
          </div>
        </div>
      `;
      body.querySelector('#btn-toggle-kidmode').addEventListener('click', () => {
        const on = this.ctx.audio.toggleKidMode();
        this.ctx.ui.toast(on ? '🎙️ 童趣讲解模式已开启！点景点详情的「语音讲解」试试' : '已切回标准成人导游讲解');
        this.openTab('story');
      });
      body.querySelector('#btn-play-kid-welcome').addEventListener('click', () => {
        const clip = this.ctx.audio.kidAllClips['kid_welcome'];
        if (clip) this.ctx.audio.playNarration({ id: '_kid_welcome', name: '小隆姐姐欢迎词', narrationAudio: clip.audio, narrationText: clip.text });
      });
      body.querySelector('#btn-kid-companion').addEventListener('click', () => {
        const uic = this.ctx.ui.ctx;
        if (uic && uic.onToggleCompanion) {
          const on = uic.onToggleCompanion();
          body.querySelector('#btn-kid-companion').textContent = on ? '✅ 小隆正在陪伴你（点击关闭）' : '🐯 开启小隆陪伴';
        }
      });
      body.querySelector('#btn-kid-pose').addEventListener('click', () => {
        this.closeModal();
        const uic = this.ctx.ui.ctx;
        if (uic && uic.onPosePhoto) uic.onPosePhoto();
      });
      body.querySelectorAll('.kid-jump').forEach(b => b.addEventListener('click', () => {
        const poi = this.ctx.poiMap.get(b.dataset.pid);
        this.closeModal();
        if (poi) this.ctx.actions.onTeleportPoi(poi, true);
      }));
    } else if (key === 'fest') {
      const on = this.springFest.enabled;
      body.innerHTML = `
        <div class="card-block" style="background:linear-gradient(135deg,#dc2626,#b91c1c);color:#fff;border:none;">
          <h3 style="color:#fef08a;">🏮 2027 羊年新春庙会模式</h3>
          <p style="color:#fff7ed;">开启后，欢乐世界大街小巷会挂起红彤彤的灯笼串，广场上立起可爱的金色卷角小羊生肖雕塑和「羊年大吉」红金牌坊！<b>建议搭配夜晚灯光模式，灯笼亮起来最好看！</b></p>
          <div class="btn-row" style="margin-top:12px;">
            <button id="btn-fest-toggle" class="btn-act" style="background:#fde047;color:#991b1b;font-size:14px;padding:10px 18px;">
              ${on ? '✅ 新春庙会已开启（点击关闭）' : '🏮 开启新春庙会装饰'}
            </button>
            <button id="btn-fest-night" class="btn-act" style="background:#fff;color:#991b1b;font-size:13px;">🌙 切到夜晚看灯</button>
          </div>
        </div>
        <div class="card-block" style="text-align:center;padding:26px 18px;background:linear-gradient(180deg,#1e1b4b,#4c1d95);color:#fff;border:none;">
          <div style="font-size:48px;margin-bottom:6px;">🎆</div>
          <h3 style="color:#fde047;justify-content:center;">新春夜空烟花秀</h3>
          <p style="color:#e0e7ff;font-size:13px;">在你眼前的天空绽放红金牡丹、冰蓝星火、五彩花雨，持续 30 秒并配有礼炮音效！</p>
          <button id="btn-start-fw" class="btn-act" style="background:linear-gradient(135deg,#f43f5e,#f59e0b);color:#fff;font-size:17px;padding:13px 30px;border-radius:40px;margin-top:8px;">🎆 放一场新春烟花！</button>
        </div>
        <div class="card-block">
          <h3>🧧 想知道 2027 春节带娃怎么玩最省心？</h3>
          <p>我们整理了春节专属攻略：2027 年 2 月 6 日大年初一（羊年），正好赶上儿童票<b>只按年龄、不看身高</b>的新政！还有禁牵引绳规定下的防走失妙招和行前准备勾选清单。</p>
          <button id="btn-open-cny-guide" class="btn-act primary">📖 打开 2027 春节带娃攻略</button>
        </div>
      `;
      body.querySelector('#btn-fest-toggle').addEventListener('click', () => {
        this.springFest.setEnabled(!this.springFest.enabled);
        this.ctx.ui.toast(this.springFest.enabled ? '🏮 新春庙会已开启！去欢乐世界广场或动物园看看小羊雕塑和红灯笼吧' : '已收起新春装饰');
        this.openTab('fest');
      });
      body.querySelector('#btn-fest-night').addEventListener('click', () => {
        this.ctx.weather.setTimeHour(20.4);
        this.ctx.ui.toast('已切到夜晚灯光，快看红灯笼和夜景！');
      });
      body.querySelector('#btn-start-fw').addEventListener('click', () => {
        this.closeModal();
        this.springFest.startFireworks(30);
        this.ctx.ui.toast('🎆 新春烟花秀开始啦！快抬头看眼前的天空（持续约 30 秒）', 5000);
      });
      body.querySelector('#btn-open-cny-guide').addEventListener('click', () => {
        this.closeModal();
        this.ctx.ui.openModal('info-modal');
        this.ctx.ui._renderInfoTab('cny2027');
        document.querySelectorAll('#info-subtabs .stab').forEach(x => x.classList.toggle('active', x.dataset.istab === 'cny2027'));
      });
    } else {
      this._renderBadgesTab(body);
    }
  }

  _renderBadgesTab(body) {
    const n = this.unlocked.size;
    body.innerHTML = `
      <div class="card-block" style="background:linear-gradient(135deg,#fef3c7,#fff7ed);border-color:#fcd34d;">
        <h3>🎖️ 长隆探险集章大挑战（已点亮 ${n}/${BADGES.length}）</h3>
        <p>在 3D 园区里走到对应景点附近，就会自动获得徽章！（屏幕右上小地图会帮你找路；春节去现场也可以照着这张清单带娃打卡哦！）</p>
        <div class="preset-grid" style="grid-template-columns:repeat(4,1fr);margin-top:12px;">
          ${BADGES.map(b => {
            const got = this.unlocked.has(b.id);
            const poi = this.ctx.poiMap.get(b.poiId);
            return `<div style="background:${got ? 'linear-gradient(135deg,#fef08a,#fde68a)' : '#f1f5f9'};border:2px solid ${got ? '#f59e0b' : '#cbd5e1'};border-radius:14px;padding:10px 6px;text-align:center;">
              <div style="font-size:34px;filter:${got ? 'none' : 'grayscale(1) opacity(0.4)'};">${b.icon}</div>
              <div style="font-size:12px;font-weight:800;margin-top:4px;color:${got ? '#92400e' : '#64748b'};">${esc(b.title)}</div>
              <div style="font-size:10px;color:#64748b;margin-top:4px;line-height:1.35;">${got ? '🎉 已获得' : esc(b.hint)}</div>
              ${poi ? `<button class="btn-act kid-badge-go" data-pid="${poi.id}" style="margin-top:6px;padding:3px 8px;font-size:10px;">${got ? '再去看看' : '传送看看'}</button>` : ''}
            </div>`;
          }).join('')}
        </div>
      </div>
      <div class="card-block" style="background:linear-gradient(135deg,#fef2f2,#fffbeb);border-color:#fca5a5;">
        <h3>🏆 生成专属「长隆小小旅行家」奖状</h3>
        <p>输入小朋友的昵称，生成一张精美的电子奖状图片（含小隆吉祥物和已获得的徽章），可以保存下来打印张贴！</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
          <input id="kid-name-input" type="text" maxlength="12" placeholder="输入小朋友名字/昵称（如：乐乐）" value="${esc(this.kidName)}" style="flex:1;min-width:180px;padding:10px 14px;border:1.5px solid #fda4af;border-radius:12px;font-size:15px;background:#fff;color:#13233d;" />
          <button id="btn-gen-cert" class="btn-act primary" style="font-size:15px;padding:10px 18px;">🏆 生成并下载奖状</button>
        </div>
        <div class="btn-row" style="margin-top:10px;">
          <button id="btn-tp-next-badge" class="btn-act blue">📍 传送去找下一个徽章</button>
          <button id="btn-reset-badges" class="btn-act" style="background:#e2e8f0;">重置徽章进度（重新玩）</button>
        </div>
      </div>
    `;
    body.querySelectorAll('.kid-badge-go').forEach(b => b.addEventListener('click', () => {
      const poi = this.ctx.poiMap.get(b.dataset.pid);
      this.closeModal();
      if (poi) this.ctx.actions.onTeleportPoi(poi, true);
    }));
    body.querySelector('#kid-name-input').addEventListener('input', (e) => {
      this.kidName = e.target.value.trim();
      localStorage.setItem(NAME_KEY, this.kidName);
    });
    body.querySelector('#btn-gen-cert').addEventListener('click', () => this.generateCertificate());
    body.querySelector('#btn-tp-next-badge').addEventListener('click', () => {
      const nextB = BADGES.find(b => !this.unlocked.has(b.id)) || BADGES[0];
      const poi = this.ctx.poiMap.get(nextB.poiId);
      this.closeModal();
      if (poi) { this.ctx.actions.onTeleportPoi(poi, false); this.ctx.ui.toast(`去寻找徽章「${nextB.title}」：${nextB.hint}`, 5000); }
    });
    body.querySelector('#btn-reset-badges').addEventListener('click', () => {
      this.unlocked.clear();
      localStorage.setItem(STORAGE_KEY, '[]');
      this._syncPill();
      this._renderBadgesTab(body);
      this.ctx.ui.toast('徽章进度已重置，可以重新开始集章啦！');
    });
  }

  openModal(tab = 'story') {
    this.ctx.ui.closeAllModals();
    document.getElementById('kids-modal').classList.remove('hidden');
    this.modalOpen = true;
    this.ctx.player.enabled = false;
    this.ctx.player.exitLock();
    this.openTab(tab);
  }

  closeModal() {
    document.getElementById('kids-modal').classList.add('hidden');
    this.modalOpen = false;
    if (this.ctx.ui.tourStarted && !this.ctx.ui.modalOpen) this.ctx.player.enabled = true;
  }

  toggleModal() {
    if (this.modalOpen) this.closeModal(); else this.openModal('story');
  }

  unlockBadge(b) {
    if (this.unlocked.has(b.id)) return;
    this.unlocked.add(b.id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.unlocked]));
    this._syncPill();
    this.ctx.audio.playChime();
    // Show celebratory floating badge toast
    const el = document.createElement('div');
    el.className = 'badge-unlock-pop';
    el.style.cssText = 'position:fixed;top:126px;left:50%;transform:translateX(-50%);z-index:280;background:linear-gradient(135deg,#fef08a,#fde047);border:3px solid #f59e0b;border-radius:20px;padding:12px 22px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,0.4);animation:toastIn 0.35s ease;pointer-events:none;';
    el.innerHTML = `<div style="font-size:64px;">${b.icon}</div><div style="font-size:22px;font-weight:900;color:#92400e;margin-top:6px;">🎉 获得新徽章：${esc(b.title)}！</div><div style="font-size:14px;color:#78350f;margin-top:4px;">已收集 ${this.unlocked.size}/${BADGES.length} 枚 · 在「🧒 儿童新春」里查看</div>`;
    document.body.appendChild(el);
    setTimeout(() => { el.style.transition = 'opacity 0.5s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 520); }, 3400);
    if (this.modalOpen && this.currentTab === 'badges') this.openTab('badges');
  }

  update(elapsed) {
    this.syncVisibility();
    // Badge proximity check every 0.5s when touring
    if (window.__photoPoseActive) return;
    if (!this.ctx.ui.tourStarted || elapsed - this._lastBadgeCheck < 0.5) return;
    this._lastBadgeCheck = elapsed;
    const p = this.ctx.player.position;
    for (const b of BADGES) {
      if (this.unlocked.has(b.id)) continue;
      const poi = this.ctx.poiMap.get(b.poiId);
      if (!poi) continue;
      if (Math.hypot(poi.x - p.x, poi.z - p.z) < 26) {
        this.unlockBadge(b);
      }
    }
  }

  generateCertificate() {
    const name = this.kidName || '小朋友';
    const c = document.createElement('canvas');
    c.width = 1400; c.height = 1000;
    const ctx = c.getContext('2d');
    // Warm cream paper & red/gold double frame
    const bg = ctx.createLinearGradient(0, 0, 1400, 1000);
    bg.addColorStop(0, '#fffbeb'); bg.addColorStop(0.5, '#fff7ed'); bg.addColorStop(1, '#fef3c7');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1400, 1000);
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 18; ctx.strokeRect(28, 28, 1344, 944);
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 6; ctx.strokeRect(52, 52, 1296, 896);
    // Corner floral rosettes
    for (const [x, y] of [[80, 80], [1320, 80], [80, 920], [1320, 920]]) {
      ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#b91c1c';
    ctx.font = '900 74px "STKaiti", "KaiTi", "PingFang SC", sans-serif';
    ctx.fillText('长隆小小旅行家 · 荣誉证书', 700, 165);
    ctx.font = '700 28px "PingFang SC", sans-serif';
    ctx.fillStyle = '#92400e';
    ctx.fillText('CHIMELONG LITTLE EXPLORER CERTIFICATE', 700, 215);

    ctx.font = '900 72px "PingFang SC", sans-serif';
    ctx.fillStyle = '#1e3a8a';
    ctx.fillText(name, 700, 330);

    const n = this.unlocked.size;
    ctx.font = '500 32px "PingFang SC", sans-serif';
    ctx.fillStyle = '#334155';
    const line = n === BADGES.length
      ? '恭喜你点亮了全部 12 枚长隆探险徽章，荣获「金牌小小旅行家」称号！'
      : `你在 3D 长隆乐园完成了探险任务，点亮了 ${n} / ${BADGES.length} 枚旅行徽章！`;
    ctx.fillText(line, 700, 405);

    // Draw earned badge emojis in a neat grid (2 rows x 6 or 1 row of unlocked)
    const list = BADGES.filter(b => this.unlocked.has(b.id));
    const showList = list.length ? list : BADGES.slice(0, 6);
    const cols = Math.min(6, showList.length);
    const startX = 700 - (cols - 1) * 95;
    showList.forEach((b, i) => {
      const row = Math.floor(i / 6), col = i % 6;
      const x = (list.length <= 6 ? startX : 700 - (Math.min(6, showList.length - row * 6) - 1) * 95) + col * 190;
      const y = 535 + row * 135;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(x, y - 12, 48, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 5; ctx.stroke();
      ctx.font = '52px "Apple Color Emoji", sans-serif';
      ctx.fillText(b.icon, x, y + 8);
      ctx.font = '700 21px "PingFang SC", sans-serif';
      ctx.fillStyle = '#92400e';
      ctx.fillText(b.title, x, y + 62);
    });

    // Signature & date
    ctx.textAlign = 'left';
    ctx.font = '700 30px "PingFang SC", sans-serif';
    ctx.fillStyle = '#b91c1c';
    ctx.fillText('导游小隆 & 爸爸妈妈  赠', 120, 875);
    ctx.textAlign = 'right';
    ctx.fillText(new Date().toLocaleDateString('zh-CN'), 1280, 875);
    ctx.font = '600 20px "PingFang SC", sans-serif';
    ctx.fillStyle = '#a16207';
    ctx.fillText('2027 新春游园纪念', 1280, 915);

    // Draw mascot image in top-right circle before download
    const img = new Image();
    img.onload = () => {
      ctx.save();
      ctx.beginPath(); ctx.arc(1230, 155, 58, 0, Math.PI * 2); ctx.closePath();
      ctx.fillStyle = '#f7efe6'; ctx.fill();
      ctx.clip();
      ctx.drawImage(img, 1172, 97, 116, 116);
      ctx.restore();
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(1230, 155, 60, 0, Math.PI * 2); ctx.stroke();
      this._downloadCanvas(c, name);
    };
    img.onerror = () => this._downloadCanvas(c, name);
    img.src = assetUrl('assets/jimeng/img/mascot.jpg');
  }

  _downloadCanvas(c, name) {
    const a = document.createElement('a');
    a.download = `长隆小小旅行家奖状_${name}.png`;
    a.href = c.toDataURL('image/png');
    a.click();
    this.ctx.ui.toast('🏆 奖状已生成并下载！可以在相册里查看或打印出来哦', 5000);
  }
}
