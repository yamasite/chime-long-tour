import { CATEGORY_META, STATUS_META, formatDist } from '../utils.js';

export class MapRenderer {
  constructor(mapData, pois) {
    this.mapData = mapData;
    this.pois = pois;
    this.poiMap = new Map(pois.map(p => [p.id, p]));

    // Big map view state
    this.bmCenter = { x: -180, z: 60 };
    this.bmScale = 0.2; // px per meter
    this.filters = new Set(Object.keys(CATEGORY_META)); // all categories active
    this.showLabels = true;
    this.hoverPoiId = null;
    this.selectedPoiId = null;
    this.parkFilter = 'all';
    this.statusFilter = 'all';

    // Minimap state
    this.mmRotate = false; // false = north-up, true = heading-up
    this.mmScaleIndex = 0;
    this.mmScales = [0.26, 0.13, 0.5];
  }

  visiblePois() {
    return this.pois.filter(p => {
      if (!this.filters.has(p.category)) return false;
      if (this.parkFilter !== 'all' && p.park !== this.parkFilter) return false;
      if (this.statusFilter === 'open' && p.status !== 'open') return false;
      if (this.statusFilter === 'open_today' && (p.status === 'closed_long' || p.status === 'season_closed')) return false;
      return true;
    });
  }

  _drawBase(ctx, toScreen, scale, drawLabels) {
    const md = this.mapData;

    // Park polygons subtle fill
    const parkFill = {
      paradise: 'rgba(244, 114, 182, 0.13)',
      safari: 'rgba(34, 197, 94, 0.18)',
      water: 'rgba(56, 189, 248, 0.22)',
      birds: 'rgba(45, 212, 191, 0.2)',
      circus: 'rgba(167, 139, 250, 0.2)'
    };
    const parkStroke = {
      paradise: 'rgba(225, 29, 72, 0.5)',
      safari: 'rgba(22, 163, 74, 0.5)',
      water: 'rgba(2, 132, 199, 0.5)',
      birds: 'rgba(13, 148, 136, 0.5)',
      circus: 'rgba(124, 58, 237, 0.5)'
    };
    for (const [k, obj] of Object.entries(md.parks)) {
      if (!obj || !obj.p) continue;
      ctx.beginPath();
      obj.p.forEach(([x, z], i) => {
        const [sx, sy] = toScreen(x, z);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fillStyle = parkFill[k] || 'rgba(100,180,100,0.15)';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = parkStroke[k] || '#6aa36a';
      ctx.stroke();
    }

    // Water polygons
    ctx.fillStyle = '#8fd3f4';
    ctx.strokeStyle = '#60b8e6';
    ctx.lineWidth = 0.8;
    for (const w of md.waters) {
      if (w.p.length < 3) continue;
      ctx.beginPath();
      w.p.forEach(([x, z], i) => {
        const [sx, sy] = toScreen(x, z);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Buildings (light grey footprints)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
    for (const b of md.buildings) {
      ctx.beginPath();
      b.p.forEach(([x, z], i) => {
        const [sx, sy] = toScreen(x, z);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fill();
    }

    // Roads by type (3->1->0 draw wider first)
    const drawRoadGroup = (kinds, color, mult, minW) => {
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (const r of md.roads) {
        if (!kinds.includes(r.k)) continue;
        for (let i = 0; i < r.p.length - 1; i++) {
          const [x0, y0] = toScreen(r.p[i][0], r.p[i][1]);
          const [x1, y1] = toScreen(r.p[i + 1][0], r.p[i + 1][1]);
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
        }
      }
      ctx.lineWidth = Math.max(minW, mult * scale);
      ctx.stroke();
    };
    drawRoadGroup([0, 1], '#ffffff', 16, 3.5);
    drawRoadGroup([2], '#ffffff', 8, 2.2);
    drawRoadGroup([3], '#e7dcc6', 4.5, 1.6);

    // Major road name labels on bigmap
    if (drawLabels && scale > 0.08) {
      ctx.font = '600 11px "PingFang SC", sans-serif';
      ctx.fillStyle = 'rgba(90, 108, 135, 0.85)';
      ctx.textAlign = 'center';
      const drawn = new Set();
      for (const r of md.roads) {
        if (!r.n || drawn.has(r.n)) continue;
        const mid = r.p[Math.floor(r.p.length / 2)];
        const [sx, sy] = toScreen(mid[0], mid[1]);
        if (sx < 40 || sy < 20 || sx > ctx.canvas.width - 40 || sy > ctx.canvas.height - 20) continue;
        drawn.add(r.n);
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3;
        ctx.strokeText(r.n, sx, sy);
        ctx.fillText(r.n, sx, sy);
        ctx.restore();
      }
    }
  }

  _drawRouteAndTarget(ctx, toScreen, routePoints, navTarget) {
    if (routePoints && routePoints.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.setLineDash([]);
      ctx.beginPath();
      routePoints.forEach(([x, z], i) => {
        const [sx, sy] = toScreen(x, z);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      ctx.restore();
    }
    if (navTarget) {
      const [sx, sy] = toScreen(navTarget.x, navTarget.z);
      ctx.save();
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(37, 99, 235, 0.25)';
      ctx.fill();
      ctx.restore();
    }
  }

  drawMinimap(canvas, player, yaw, routePoints, navTarget, pois) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const cx = W / 2, cy = H / 2;
    const scale = this.mmScales[this.mmScaleIndex];

    ctx.clearRect(0, 0, W, H);
    // Map background (light parkland tone)
    ctx.fillStyle = '#ddecd6';
    ctx.fillRect(0, 0, W, H);

    // Circular clip for nice radar look? Keep rectangular clean map with rounded card.
    ctx.save();
    const cosY = this.mmRotate ? Math.cos(yaw) : 1;
    const sinY = this.mmRotate ? Math.sin(yaw) : 0;
    const toScreen = (x, z) => {
      const dx = (x - player.x) * scale;
      const dy = (z - player.z) * scale;
      if (this.mmRotate) return [cx + dx * cosY - dy * sinY, cy + dx * sinY + dy * cosY];
      return [cx + dx, cy + dy];
    };

    this._drawBase(ctx, toScreen, scale, scale < 0.2);

    // POIs on minimap: show open & key POIs within radius, draw icon dots
    for (const p of pois) {
      if (!this.filters.has(p.category)) continue;
      const [sx, sy] = toScreen(p.x, p.z);
      if (sx < -15 || sy < -15 || sx > W + 15 || sy > H + 15) continue;
      const meta = CATEGORY_META[p.category] || CATEGORY_META.ride;
      const st = STATUS_META[p.status] || STATUS_META.open;
      const r = (p.category === 'gate' || p.category === 'animal' || p.id.includes('coaster') || p.id === 'c_main_hall') ? 4.6 : 3.2;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = p.status === 'open' ? meta.minimapColor : st.color;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }

    this._drawRouteAndTarget(ctx, toScreen, routePoints, navTarget);

    // Player arrow at center pointing UP (heading-up) or rotated by yaw (north-up)
    ctx.save();
    ctx.translate(cx, cy);
    if (!this.mmRotate) {
      // player forward (-sin yaw, -cos yaw): angle from screen up (0,-1)
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const angle = Math.atan2(fx, -fz); // angle clockwise from up
      ctx.rotate(angle);
    }
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4.5);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fillStyle = '#e8453c';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    // Scale bar text
    const barPx = 50;
    const meters = Math.round(barPx / scale);
    return meters;
  }

  renderBigMap(canvas, player, yaw, routePoints, navTarget, filteredPois) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#e6f0e2';
    ctx.fillRect(0, 0, W, H);

    const scale = this.bmScale;
    const toScreen = (x, z) => [
      W / 2 + (x - this.bmCenter.x) * scale,
      H / 2 + (z - this.bmCenter.z) * scale
    ];
    const toWorld = (sx, sy) => [
      this.bmCenter.x + (sx - W / 2) / scale,
      this.bmCenter.z + (sy - H / 2) / scale
    ];

    this._drawBase(ctx, toScreen, scale, true);

    // POI markers
    const fontSize = scale < 0.1 ? 12 : scale < 0.22 ? 13 : 15;
    ctx.font = `${fontSize}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of filteredPois) {
      const [sx, sy] = toScreen(p.x, p.z);
      if (sx < -40 || sy < -40 || sx > W + 40 || sy > H + 40) continue;
      const meta = CATEGORY_META[p.category] || CATEGORY_META.ride;
      const st = STATUS_META[p.status] || STATUS_META.open;
      const isHover = p.id === this.hoverPoiId || p.id === this.selectedPoiId;
      const r = isHover ? 12 : (p.category === 'gate' || p.category === 'hotel' || p.category === 'transport' ? 10 : 9);
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = isHover ? 3 : 2.2;
      ctx.strokeStyle = p.status === 'open' ? meta.minimapColor : st.color;
      ctx.stroke();
      ctx.font = `${fontSize - 1}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.fillText(meta.icon, sx, sy + 0.5);

      // Labels when zoomed or major/hover
      const showName = isHover || this.hoverPoiId === p.id || scale > 0.2 || p.category === 'gate' || p.category === 'hotel' || p.id === 'c_main_hall';
      if (showName) {
        ctx.font = `${isHover ? 700 : 600} 11px "PingFang SC", sans-serif`;
        const ty = sy + r + 10;
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 3;
        ctx.strokeText(p.name, sx, ty);
        ctx.fillStyle = '#13233d';
        ctx.fillText(p.name, sx, ty);
      }
    }

    this._drawRouteAndTarget(ctx, toScreen, routePoints, navTarget);

    // Player position & heading sector
    const [px, py] = toScreen(player.x, player.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.beginPath();
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const baseA = Math.atan2(fz, fx);
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 24, baseA - 0.42, baseA + 0.42);
    ctx.closePath();
    ctx.fillStyle = 'rgba(232, 69, 60, 0.22)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#e8453c';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();

    return { toScreen, toWorld };
  }

  hitTestBigMap(canvas, clientX, clientY, filteredPois) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width, scaleY = canvas.height / rect.height;
    const sx = (clientX - rect.left) * scaleX;
    const sy = (clientY - rect.top) * scaleY;
    const wx = this.bmCenter.x + (sx - canvas.width / 2) / this.bmScale;
    const wz = this.bmCenter.z + (sy - canvas.height / 2) / this.bmScale;
    let best = null, bestPx = 18;
    for (const p of filteredPois) {
      const px = canvas.width / 2 + (p.x - this.bmCenter.x) * this.bmScale;
      const py = canvas.height / 2 + (p.z - this.bmCenter.z) * this.bmScale;
      const d = Math.hypot(px - sx, py - sy);
      if (d < bestPx) { bestPx = d; best = p; }
    }
    return { poi: best, worldX: wx, worldZ: wz };
  }
}
