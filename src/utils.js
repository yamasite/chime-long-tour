export const BASE_URL = import.meta.env.BASE_URL || './';

export function assetUrl(path) {
  if (!path) return '';
  if (/^https?:\/\//.test(path)) return path;
  const clean = path.replace(/^\.?\//, '');
  return BASE_URL.endsWith('/') ? BASE_URL + clean : BASE_URL + '/' + clean;
}

export const CATEGORY_META = {
  ride: { label: '游乐设施', icon: '🎢', color: '#e11d48', minimapColor: '#f43f5e' },
  animal: { label: '动物展区', icon: '🐼', color: '#16a34a', minimapColor: '#22c55e' },
  show: { label: '剧场演出', icon: '🎪', color: '#9333ea', minimapColor: '#a855f7' },
  dining: { label: '餐饮美食', icon: '🍽️', color: '#ea580c', minimapColor: '#f97316' },
  hotel: { label: '度假酒店', icon: '🏨', color: '#7c3aed', minimapColor: '#8b5cf6' },
  gate: { label: '园区出入口', icon: '🚪', color: '#0f766e', minimapColor: '#14b8a6' },
  transport: { label: '交通接驳', icon: '🚇', color: '#0284c7', minimapColor: '#0ea5e9' },
  service: { label: '游客服务', icon: '🧳', color: '#475569', minimapColor: '#64748b' },
  landmark: { label: '地标景观', icon: '📸', color: '#ca8a04', minimapColor: '#eab308' }
};

export const STATUS_META = {
  open: { label: '开放中', cls: 'st-open', color: '#16a34a' },
  partial: { label: '部分时段', cls: 'st-partial', color: '#d97706' },
  paused_today: { label: '今日暂停', cls: 'st-paused', color: '#dc2626' },
  renovation: { label: '升级改造中', cls: 'st-renov', color: '#b45309' },
  closed_long: { label: '已停运', cls: 'st-closed', color: '#64748b' },
  season_closed: { label: '季节闭园', cls: 'st-season', color: '#0284c7' }
};

export const PARK_NAMES = {
  paradise: '长隆欢乐世界',
  safari: '长隆野生动物世界',
  water: '长隆水上乐园',
  circus: '长隆国际大马戏',
  birds: '长隆飞鸟乐园',
  hotel: '主题度假酒店',
  transit: '交通与地铁广场'
};

export const PARK_COLORS = {
  paradise: '#e11d48',
  safari: '#16a34a',
  water: '#0284c7',
  circus: '#7c3aed',
  birds: '#0d9488',
  hotel: '#d97706',
  transit: '#334155'
};

export function formatDist(m) {
  if (m < 1000) return Math.round(m) + ' 米';
  return (m / 1000).toFixed(2) + ' 公里';
}

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Seeded pseudo-random helper
export function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
