
import { chromium } from 'playwright-core';
import fs from 'fs';

const OUT = 'research/screenshots_interact';
fs.mkdirSync(OUT, { recursive: true });
const report = { errors: [], checks: [] };

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required']
});

try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  page.on('pageerror', e => { report.errors.push(e.message); console.log('PAGEERR:', e.message); });
  page.on('console', m => { if (m.type() === 'error') { report.errors.push(m.text()); console.log('CONSOLE ERR:', m.text()); } });

  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__chimelongApp && window.__chimelongApp.rideManager && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  await page.evaluate(() => { window.__chimelongApp.startTour('metro', false); window.__chimelongApp.audio.stopNarration(); });
  await page.waitForTimeout(1200);

  // 1. Coaster first-person POV + inversion check (simulate track motion deterministically)
  const coasterRes = await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.ui.ctx.onRidePoi(a.poiMap.get('p_rocket'));
    let minUpY = 2, maxUpY = -2, maxH = 0;
    let simT = 10;
    for (let i = 0; i < 700; i++) {
      simT += 0.05;
      a.rideManager.update(0.05, simT);
      const q = a.camera.quaternion;
      const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
      minUpY = Math.min(minUpY, upY); maxUpY = Math.max(maxUpY, upY);
      maxH = Math.max(maxH, a.camera.position.y);
    }
    return { active: a.rideManager.active, rideLock: a.player.rideLock, minUpY: +minUpY.toFixed(2), maxUpY: +maxUpY.toFixed(2), maxH: +maxH.toFixed(1), hud: !document.querySelector('.ride-hud-bar').classList.contains('hidden') };
  });
  report.checks.push({ name: 'coaster_pov_loop_inversion', pass: coasterRes.active && coasterRes.rideLock && coasterRes.minUpY < -0.5 && coasterRes.maxUpY > 0.5 && coasterRes.hud, detail: coasterRes });
  // Reset to a nice dramatic coaster view for screenshot: advance until height mid-high
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    let simT = 10;
    for (let i = 0; i < 70; i++) { simT += 0.05; a.rideManager.update(0.05, simT); }
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/01_coaster_pov_riding.png` });
  await page.evaluate(() => window.__chimelongApp.rideManager.stopRide());
  const afterStop = await page.evaluate(() => ({ active: window.__chimelongApp.rideManager.active, lock: window.__chimelongApp.player.rideLock }));
  report.checks.push({ name: 'ride_exit_restores_player', pass: !afterStop.active && !afterStop.lock, detail: afterStop });

  // 2. Safari train open-air POV
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.weather.setMode('sunny_day');
    a.ui.ctx.onRidePoi(a.poiMap.get('s_train_station'));
  });
  await page.waitForTimeout(1500);
  const trainMove = await page.evaluate(async () => {
    const a = window.__chimelongApp;
    const p0 = [a.camera.position.x, a.camera.position.z];
    await new Promise(r => setTimeout(r, 1500));
    const p1 = [a.camera.position.x, a.camera.position.z];
    return { moved: +Math.hypot(p1[0] - p0[0], p1[1] - p0[1]).toFixed(1), camY: +a.camera.position.y.toFixed(2) };
  });
  report.checks.push({ name: 'safari_train_pov_moving', pass: trainMove.moved > 3 && trainMove.camY > 1, detail: trainMove });
  await page.screenshot({ path: `${OUT}/02_safari_train_pov.png` });
  await page.evaluate(() => window.__chimelongApp.rideManager.stopRide());

  // 3. Ferris wheel POV high up
  const ferrisInfo = await page.evaluate(async () => {
    const a = window.__chimelongApp;
    a.ui.ctx.onRidePoi(a.poiMap.get('p_ferris'));
    let maxY = 0;
    for (let i = 0; i < 200; i++) { a.rideManager.update(0.1, i * 0.1); maxY = Math.max(maxY, a.camera.position.y); }
    return { maxY: +maxY.toFixed(1), kind: a.rideManager.current.kind };
  });
  report.checks.push({ name: 'ferris_pov_high_altitude', pass: ferrisInfo.kind === 'ferris' && ferrisInfo.maxY > 30, detail: ferrisInfo });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/03_ferris_cabin_pov.png` });
  await page.evaluate(() => window.__chimelongApp.rideManager.stopRide());

  // 4. Cable car POV
  await page.evaluate(() => { window.__chimelongApp.ui.ctx.onRidePoi(window.__chimelongApp.poiMap.get('s_cable_loop')); });
  await page.waitForTimeout(300);
  const cableInfo = await page.evaluate(async () => {
    const a = window.__chimelongApp;
    const p0 = [a.camera.position.x, a.camera.position.z];
    await new Promise(r => setTimeout(r, 1700));
    const p1 = [a.camera.position.x, a.camera.position.z];
    const r = { y: +a.camera.position.y.toFixed(1), moved: +Math.hypot(p1[0]-p0[0], p1[1]-p0[1]).toFixed(1) };
    a.rideManager.stopRide();
    return r;
  });
  report.checks.push({ name: 'cable_car_pov_aerial', pass: cableInfo.y > 18 && cableInfo.moved > 5, detail: cableInfo });

  // 5. Feeding & swans swim toward food
  const feedRes = await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.weather.setMode('partly');
    a.player.setFlyMode(false);
    a.teleportPoi('s_swan_lake', false);
    const swanPoi = a.poiMap.get('s_swan_lake');
    // face toward swan lake center (lat 23.00743 lon 113.311187)
    const o = a.mapData.origin;
    const lx = (113.311187 - o.lon) * o.mLon, lz = (o.lat - 23.00743) * o.mLat;
    a.player.yaw = Math.atan2(-(lx - a.player.position.x), -(lz - a.player.position.z));
    a.player.pitch = -0.12;
    a.feedingManager.throwFood(swanPoi);
    // simulate 1.4s
    for (let i = 0; i < 30; i++) a.feedingManager.update(0.05);
    const landedCount = a.feedingManager.items.filter(x => x.landed).length;
    const swansTargeted = a.dynamics.swans.filter(s => s.feedTarget).length;
    return { items: a.feedingManager.items.length, landedCount, hearts: a.feedingManager.hearts.length, swansTargeted };
  });
  report.checks.push({ name: 'feeding_works_and_attracts_swans', pass: feedRes.landedCount > 5 && feedRes.swansTargeted > 5, detail: feedRes });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/04_feeding_swans_hearts.png` });

  // 6. Mascot companion follow & photo pose
  const compRes = await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.weather.setMode('sunny_day');
    a.companion.setEnabled(true);
    for (let i = 0; i < 40; i++) a.companion.update(0.05, i * 0.05);
    a.companion.poseForPhoto();
    a.companion.update(0.05, 3);
    const cam = a.camera, inst = a.companion.inst;
    // camera forward from quaternion
    const q = cam.quaternion, x = q.x, y = q.y, z = q.z, w = q.w;
    const fx = -2*(x*z + w*y), fz = -(1 - 2*(x*x + y*y));
    const dx = inst.position.x - cam.position.x, dz = inst.position.z - cam.position.z;
    const dl = Math.hypot(dx, dz) || 1;
    const dot = (dx/dl) * (fx/Math.hypot(fx,fz)) + (dz/dl) * (fz/Math.hypot(fx,fz));
    return { visible: inst.visible, inFrontDot: +dot.toFixed(3), dist: +dl.toFixed(2) };
  });
  report.checks.push({ name: 'mascot_companion_photo_pose', pass: compRes.visible && compRes.inFrontDot > 0.9, detail: compRes });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/05_mascot_companion_photo.png` });
  await page.evaluate(() => window.__chimelongApp.companion.setEnabled(false));

  // 7. Ambient life traffic & walkers actually move
  const ambRes = await page.evaluate(async () => {
    const a = window.__chimelongApp.ambientLife;
    const c0 = a.cars.slice(0, 5).map(c => c.s);
    const w0 = a.walkers.slice(0, 5).map(w => w.s);
    await new Promise(r => setTimeout(r, 1300));
    const dc = a.cars.slice(0, 5).map((c, i) => Math.abs(c.s - c0[i]));
    const dw = a.walkers.slice(0, 5).map((w, i) => Math.abs(w.s - w0[i]));
    return { carCount: a.cars.length, walkerCount: a.walkers.length, carMovedSum: +dc.reduce((s,x)=>s+x,0).toFixed(1), walkerMovedSum: +dw.reduce((s,x)=>s+x,0).toFixed(2) };
  });
  report.checks.push({ name: 'ambient_traffic_and_walkers_moving', pass: ambRes.carCount >= 30 && ambRes.walkerCount >= 15 && ambRes.carMovedSum > 15 && ambRes.walkerMovedSum > 2, detail: ambRes });

  // 8. Park interior huts & street realism screenshot inside Paradise
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.player.setFlyMode(false);
    a.ui.closePoiDrawer(); a.ui.closeAllModals();
    a.player.teleport(680, 300, 760, 200);
    a.player.pitch = 0.06;
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/06_park_huts_and_realism.png` });

  report.checks.push({ name: 'zero_errors_total', pass: report.errors.length === 0, detail: report.errors });
} catch (e) {
  try { const st = await page.evaluate(() => document.getElementById('load-status-text')?.textContent); console.log('LOAD STATUS:', st); } catch (_) {}
  report.fatal = e.message;
  console.log('FATAL:', e.message);
} finally {
  fs.writeFileSync('research/interact_report.json', JSON.stringify(report, null, 2));
  await browser.close().catch(() => {});
}
console.log('=== INTERACT & REALISM E2E ===');
report.checks.forEach(c => console.log(c.pass ? 'PASS' : 'FAIL', c.name, JSON.stringify(c.detail)));
process.exit(!report.fatal && report.checks.length > 0 && report.checks.every(c => c.pass) ? 0 : 2);
