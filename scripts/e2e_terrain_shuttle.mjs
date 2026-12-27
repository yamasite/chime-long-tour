
import { chromium } from 'playwright-core';
import fs from 'fs';
const OUT = 'research/screenshots_terrain_shuttle';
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
  page.on('console', m => { if (m.type() === 'error') { report.errors.push(m.text()); console.log('ERR:', m.text()); } });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && window.__chimelongApp.shuttleTour && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  await page.evaluate(() => { const a = window.__chimelongApp; a.startTour('metro', false); a.weather.setTimeHour(10.5); a.ui.closeAllModals(); });
  await page.waitForTimeout(1000);

  report.terrain = await page.evaluate(() => {
    const a = window.__chimelongApp;
    const tf = a.terrainField;
    // scan grid for max terrain height & find a nice hill point walkable by player
    let maxH = 0, hx = 0, hz = 0;
    for (let x = -1400; x <= 1300; x += 12) for (let z = -1300; z <= 1100; z += 12) {
      const h = tf.getHeight(x, z);
      if (h > maxH && a.player._canMoveTo(x, z)) { maxH = h; hx = x; hz = z; }
    }
    // check interior room centers & perimeter fence collider heights
    const roomHs = a.interiors.rooms.map(r => +tf.getHeight(r.x, r.z).toFixed(3));
    let maxFenceH = 0;
    for (const b of a.player.boxColliders.slice(20)) {
      const h = Math.abs(tf.getHeight(b.x, b.z));
      if (h > maxFenceH) maxFenceH = h;
    }
    // player ground following on hill
    a.player.setFlyMode(false);
    a.player.teleport(hx, hz, null, null);
    for (let i = 0; i < 20; i++) a.player.update(0.05);
    const py1 = a.player.position.y, camRel = a.camera.position.y - a.player.position.y;
    return { maxHillH: +maxH.toFixed(2), hillPos: [hx, hz], roomHs, maxFenceH: +maxFenceH.toFixed(3), playerYOnHill: +py1.toFixed(2), camAboveFeet: +camRel.toFixed(2) };
  });
  console.log('TERRAIN:', JSON.stringify(report.terrain));

  // Screenshot from hilltop overlooking resort & park roads texture closeup
  await page.evaluate((pos) => {
    const a = window.__chimelongApp;
    a.player.teleport(pos[0], pos[1], -200, -200, { pitch: -0.12 });
  }, report.terrain.hillPos);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/hill_view.png` });

  // Footway & asphalt closeup near Paradise south road
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    const g = a.poiMap.get('p_gate_south');
    a.player.teleport(g.x, g.z + 26, g.mx, g.mz, { pitch: -0.42 });
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/road_pavers.png` });

  // Shuttle tour start via button click
  await page.click('#btn-shuttle-demo');
  await page.waitForTimeout(400);
  report.shuttleStart = await page.evaluate(() => {
    const a = window.__chimelongApp;
    return { active: a.shuttleTour.active, routeKm: +(a.shuttleTour.length / 1000).toFixed(2), stops: a.shuttleTour.stops.map(s => s.label), busVisible: a.shuttleTour.bus.visible };
  });
  await page.screenshot({ path: `${OUT}/shuttle_cabin.png` });

  // Simulate 100s of driving in fast-forward to test stops, arrivals & route
  report.shuttleSim = await page.evaluate(() => {
    const a = window.__chimelongApp;
    const st = a.shuttleTour;
    const startPos = st.bus.position.clone();
    let simT = 50, minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let i = 0; i < 2000; i++) {
      simT += 0.05;
      st.timeScale = 2;
      st.update(0.05, simT);
      const p = st.bus.position;
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    return { movedMeters: +startPos.distanceTo(st.bus.position).toFixed(1), spanX: +(maxX - minX).toFixed(0), spanZ: +(maxZ - minZ).toFixed(0), title: document.getElementById('shuttle-title').textContent };
  });
  // Switch to chase camera view
  await page.click('#shuttle-cam');
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/shuttle_chase.png` });

  // Skip to next stop button then exit
  await page.click('#shuttle-next');
  await page.waitForTimeout(200);
  await page.click('#shuttle-exit');
  await page.waitForTimeout(400);
  report.shuttleExit = await page.evaluate(() => {
    const a = window.__chimelongApp;
    return { active: a.shuttleTour.active, busHidden: !a.shuttleTour.bus.visible, lockFree: !a.player.rideLock && a.player.enabled, feetY: +a.player.position.y.toFixed(2) };
  });

  const fps = await page.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n / ((performance.now() - t0) / 1000)); };
    requestAnimationFrame(tick);
  }));
  report.fps = Math.round(fps * 10) / 10;
  console.log('SHUTTLE:', JSON.stringify({ ...report.shuttleStart, ...report.shuttleSim, exit: report.shuttleExit }, null, 1));
  console.log('FPS:', report.fps, 'ERRORS:', report.errors.length);
} finally { await browser.close(); }
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
