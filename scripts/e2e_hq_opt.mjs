
import { chromium } from 'playwright-core';
import fs from 'fs';
const OUT = 'research/screenshots_hq_opt';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required']
});
const report = { errors: [], logs: [] };
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  page.on('pageerror', e => { report.errors.push(e.message); console.log('PAGEERR:', e.message, e.stack); });
  page.on('console', m => {
    if (m.type() === 'error') { report.errors.push(m.text()); console.log('ERR:', m.text()); }
    if (m.text().includes('[StaticMerge]')) { report.logs.push(m.text()); console.log(m.text()); }
  });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && window.__chimelongApp.guidedTour && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  await page.evaluate(() => { const a = window.__chimelongApp; a.startTour('metro', false); a.weather.setTimeHour(11); a.ui.closeAllModals(); });
  await page.waitForTimeout(1000);

  // 1. Draw call & triangle measurements after merge
  report.renderPerf = await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.renderer.info.autoReset = true;
    a.teleportPoi('t_metro_e', false);
    a.player.pitch = 0;
    a.player.yaw = -2.5;
    a.player.syncCamera(0);
    a.renderer.render(a.scene, a.camera);
    const out = { metroCalls: a.renderer.info.render.calls, metroTris: a.renderer.info.render.triangles };
    out.rooms = a.interiors.rooms.map(r => {
      const [x, z] = r.localToWorld(0, 6);
      a.player.position.set(x, 0, z);
      const [tx, tz] = r.localToWorld(0, -8);
      a.player.yaw = Math.atan2(-(tx - x), -(tz - z)); a.player.pitch = 0; a.player.syncCamera(0);
      a.renderer.render(a.scene, a.camera);
      return { key: r.key, calls: a.renderer.info.render.calls };
    });
    return out;
  });
  console.log('RENDER PERF:', JSON.stringify(report.renderPerf));

  // 2. Smooth flight arc test via UI action
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.teleportPoi('t_metro_e', false);
    a.ui.ctx.onTeleportPoi(a.poiMap.get('p_rocket'), false); // non-instant -> smooth flight
  });
  await page.waitForTimeout(700);
  const midFlight = await page.evaluate(() => {
    const a = window.__chimelongApp;
    return { flying: !!a.player.flight, heightY: +a.player.position.y.toFixed(1), pitch: +a.player.pitch.toFixed(2) };
  });
  await page.screenshot({ path: `${OUT}/mid_flight_arc.png` });
  await page.waitForTimeout(3600);
  const afterFlight = await page.evaluate(() => {
    const a = window.__chimelongApp, p = a.poiMap.get('p_rocket');
    return { flying: !!a.player.flight, distToTarget: +Math.hypot(a.player.position.x - p.x, a.player.position.z - p.z).toFixed(2) };
  });
  report.smoothFlight = { midFlight, afterFlight };
  console.log('SMOOTH FLIGHT:', JSON.stringify(report.smoothFlight));

  // 3. Butterflies & footsteps deterministic checks
  report.natureAndAudio = await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.ui.closePoiDrawer();
    const m0 = Array.from(a.butterflies.wingR.instanceMatrix.array.slice(0, 16));
    a.butterflies.update(0.016, 50, a.player.position);
    const m1 = Array.from(a.butterflies.wingR.instanceMatrix.array.slice(0, 16));
    let butterflyDelta = 0; for (let i = 0; i < 16; i++) butterflyDelta += Math.abs(m1[i] - m0[i]);
    // footsteps
    let steps = 0;
    const orig = a.audio.playFootstep.bind(a.audio);
    a.audio.playFootstep = () => { steps++; };
    a.player.flight = null; a.player.enabled = true; a.player.rideLock = false; a.player.setFlyMode(false);
    const x0 = a.player.position.x, z0 = a.player.position.z;
    a.player.keys['KeyW'] = true;
    for (let i = 0; i < 300; i++) a.player.update(1 / 60);
    a.player.keys['KeyW'] = false;
    a.audio.playFootstep = orig;
    return { butterflyMatrixDelta: +butterflyDelta.toFixed(3), footstepsIn5SecWalk: steps, walkDistMeters: +Math.hypot(a.player.position.x - x0, a.player.position.z - z0).toFixed(1) };
  });
  console.log('NATURE & FOOTSTEPS:', JSON.stringify(report.natureAndAudio));

  // 4. Guided tour via real button click
  await page.click('#btn-guided-tour');
  await page.waitForTimeout(200);
  report.guided = await page.evaluate(() => {
    const a = window.__chimelongApp, gt = a.guidedTour;
    const out = { active: gt.active, stopsCount: gt.stops.length, stopNames: gt.stops.map(s => s.poi.name) };
    // Simulate 6 seconds -> should finish flight & start narration
    let simT = 100;
    for (let i = 0; i < 120; i++) { simT += 0.05; a.player.update(0.05); gt.update(0.05, simT); }
    out.after6sPhase = gt.phase;
    out.titleText = document.getElementById('guided-title').textContent;
    out.statusText = document.getElementById('guided-status').textContent;
    return out;
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/guided_tour_stop1.png` });
  await page.click('#guided-next');
  await page.waitForTimeout(200);
  await page.click('#guided-pause');
  const pausedOk = await page.evaluate(() => window.__chimelongApp.guidedTour.paused);
  await page.click('#guided-pause');
  await page.click('#guided-exit');
  await page.waitForTimeout(200);
  report.guided.pausedToggleWorked = pausedOk;
  report.guided.exitClean = await page.evaluate(() => {
    const a = window.__chimelongApp;
    return !a.guidedTour.active && a.player.enabled && document.getElementById('guided-title') && a.guidedTour.bar.classList.contains('hidden');
  });
  console.log('GUIDED:', JSON.stringify(report.guided, null, 1));

  const fps = await page.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n / ((performance.now() - t0) / 1000)); };
    requestAnimationFrame(tick);
  }));
  report.fps = Math.round(fps * 10) / 10;
  console.log('FPS:', report.fps, 'ERRORS:', report.errors.length);
} finally { await browser.close(); }
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
