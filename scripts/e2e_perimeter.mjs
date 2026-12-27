
import { chromium } from 'playwright-core';
import fs from 'fs';
const OUT = 'research/screenshots_perimeter';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization']
});
const report = { errors: [] };
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  page.on('pageerror', e => { report.errors.push(e.message); console.log('PAGEERR:', e.message); });
  page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text()); });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && window.__chimelongApp.perimeter && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  await page.evaluate(() => { const a = window.__chimelongApp; a.startTour('metro', false); a.weather.setTimeHour(10.8); a.ui.closeAllModals(); });
  await page.waitForTimeout(800);

  report.perimeter = await page.evaluate(() => {
    const a = window.__chimelongApp;
    // Find a boundary collider within 120m of south gate that is NOT near a road crossing
    const g = a.poiMap.get('p_gate_south');
    const p = a.player;
    const sample = a.interiors; // noop ref
    // perimeter colliders were appended after interiors (~20 colliders)
    const perimColliders = p.boxColliders.slice(20);
    // pick one collider and try crossing it perpendicular to its long axis (local Z direction in world = (sin? use local basis: local X=(cos,-sin), local Z=(sin,cos)))
    let crossedBlocked = false;
    for (const b of perimColliders) {
      if (Math.hypot(b.x - g.mx, b.z - g.mz) > 220) continue;
      const nx = b.sin, nz = b.cos; // local Z axis in world (from local->world: wz = lx*sin + lz*cos? verify: earlier wz = -lx*sin + lz*cos -> local Z=(sin? ) )
      // Derive empirically: step along candidate normal from b center; pick direction perpendicular to long edge via two probes
      const ux = b.cos, uz = -b.sin; // local X in world
      const wx = -uz, wz = ux;      // perpendicular to local X
      // place 1.6m on negative side
      const sx = b.x - wx * 1.8, sz = b.z - wz * 1.8;
      if (!p._canMoveTo(sx, sz)) continue;
      p.position.set(sx, 0, sz);
      for (let i = 0; i < 40; i++) p._moveHorizontal(wx * 0.15, wz * 0.15);
      const distAlong = (p.position.x - b.x) * wx + (p.position.z - b.z) * wz;
      crossedBlocked = distAlong < 0; // never crossed the wall plane!
      break;
    }
    // Test walking into paradise through south gate along approach direction (from spawn p.x,p.z toward gate center mx,mz and beyond)
    p.position.set(g.x, 0, g.z);
    let tx = g.mx - g.x, tz = g.mz - g.z;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    let moved = 0;
    for (let i = 0; i < 100; i++) { if (p._moveHorizontal(tx * 0.25, tz * 0.25)) moved += 0.25; }
    return { stats: a.perimeter.stats, childMeshes: a.perimeter.group.children.length, colliderCount: p.boxColliders.length, crossedBlocked, gateWalkMeters: +moved.toFixed(1) };
  });
  console.log('PERIMETER:', JSON.stringify(report.perimeter));

  // Screenshots near south gate looking along wall wing & gate
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    const g = a.poiMap.get('p_gate_south');
    // stand 32m outward from gate center, slightly to side, look back at gate
    const fx = g.x - g.mx, fz = g.z - g.mz, fl = Math.hypot(fx, fz) || 1;
    const cx = g.mx + fx / fl * 36 + fz / fl * 18, cz = g.mz + fz / fl * 36 - fx / fl * 18;
    a.player.teleport(cx, cz, g.mx, g.mz, { pitch: 0.06 });
    a.ui.closeAllModals();
  });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/south_gate_walls.png` });

  // Along boundary fence + wing view from outside the park boundary
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    const g = a.poiMap.get('p_gate_south');
    const fx = g.x - g.mx, fz = g.z - g.mz, fl = Math.hypot(fx, fz) || 1;
    const cx = g.mx + fx / fl * 26 + fz / fl * 34, cz = g.mz + fz / fl * 26 - fx / fl * 34;
    const tx = g.mx + fz / fl * 14, tz = g.mz - fx / fl * 14;
    a.player.teleport(cx, cz, tx, tz, { pitch: 0.04 });
    a.ui.closeAllModals();
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/wall_closeup.png` });

  const fps = await page.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n / ((performance.now() - t0) / 1000)); };
    requestAnimationFrame(tick);
  }));
  report.fps = Math.round(fps * 10) / 10;
  console.log('FPS:', report.fps, 'ERRORS:', report.errors.length);
} finally { await browser.close(); }
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
