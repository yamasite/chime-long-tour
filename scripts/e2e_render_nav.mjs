
import { chromium } from 'playwright-core';
import fs from 'fs';
const OUT = 'research/screenshots_render_nav';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization']
});
const report = { errors: [] };
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => { report.errors.push(e.message); console.log('PAGEERR:', e.message); });
  page.on('console', m => { if (m.type() === 'error') { report.errors.push(m.text()); console.log('ERR:', m.text()); } });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && window.__chimelongApp.touristCrowd && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.startTour('metro', false);
    a.weather.setTimeHour(11.5);
    a.ui.closeAllModals();
    // pause other dynamics during pixel test for pure geometry depth comparison
    a.player.setFlyMode(true);
    a.player.position.set(340, 390, 740);
    a.player.yaw = -0.05; a.player.pitch = -0.72;
    a.player.syncCamera(0);
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/aerial_390m.png` });

  // Micro-jitter pixel stability test directly on WebGL canvas pixels
  report.stability = await page.evaluate(() => {
    const a = window.__chimelongApp;
    const glCanvas = a.renderer.domElement;
    const W = 800, H = 500;
    const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
    const ctx = c2.getContext('2d');
    const grab = () => { ctx.drawImage(glCanvas, Math.floor(glCanvas.width * 0.12), Math.floor(glCanvas.height * 0.22), Math.floor(glCanvas.width * 0.72), Math.floor(glCanvas.height * 0.62), 0, 0, W, H); return ctx.getImageData(0, 0, W, H).data; };
    a.renderer.render(a.scene, a.camera);
    const p1 = grab();
    a.renderer.render(a.scene, a.camera);
    const p2 = grab();
    // tiny camera nudge (typical of breathing/hand or slow orbit) — z-fighting flips patches here
    const oldY = a.player.position.y, oldX = a.player.position.x;
    a.player.position.y += 0.06; a.player.position.x += 0.04;
    a.player.syncCamera(0);
    a.camera.updateMatrixWorld(true);
    a.renderer.render(a.scene, a.camera);
    const p3 = grab();
    const diffPct = (A, B) => { let n = 0, tot = 0; for (let i = 0; i < A.length; i += 16) { tot++; if (Math.abs(A[i] - B[i]) + Math.abs(A[i+1] - B[i+1]) + Math.abs(A[i+2] - B[i+2]) > 70) n++; } return +(100 * n / tot).toFixed(3); };
    const stillDiff = diffPct(p1, p2);
    const nudgeDiff = diffPct(p1, p3);
    a.player.position.y = oldY; a.player.position.x = oldX;
    return { stillDiffPct: stillDiff, microNudgeDiffPct: nudgeDiff };
  });
  console.log('GROUND STABILITY:', JSON.stringify(report.stability));

  // Pedestrian limb + autonomous travel simulation (40 simulated seconds)
  report.pedestrians = await page.evaluate(() => {
    const a = window.__chimelongApp;
    const tc = a.touristCrowd;
    const sampleIdx = [];
    for (let i = 0; i < tc.people.length && sampleIdx.length < 50; i++) if (tc.people[i].mode === 'wander' || tc.people[i].mode === 'walk') sampleIdx.push(i);
    const start = sampleIdx.map(i => ({ x: tc.people[i].x, z: tc.people[i].z }));
    const legMat0 = [];
    tc.inst.legL.getMatrixAt(sampleIdx[0], a.modelLib.group.matrixWorld.clone().identity());
    const m0 = Array.from(tc.inst.legL.instanceMatrix.array.slice(sampleIdx[0] * 16, sampleIdx[0] * 16 + 16));
    let simT = 100, obsCount = 0, maxLegDelta = 0;
    for (let step = 0; step < 800; step++) {
      simT += 0.05;
      tc.update(0.05, simT);
      if (step % 40 === 0) {
        const arr = tc.inst.legL.instanceMatrix.array;
        let d = 0;
        for (let k = 0; k < 16; k++) d += Math.abs(arr[sampleIdx[0] * 16 + k] - m0[k]);
        if (d > maxLegDelta) maxLegDelta = d;
      }
    }
    obsCount = sampleIdx.filter(i => tc.people[i].mode === 'observe').length;
    const dists = sampleIdx.map((idx, k) => Math.hypot(tc.people[idx].x - start[k].x, tc.people[idx].z - start[k].z)).sort((x, y) => x - y);
    let insideRooms = 0;
    for (const p of tc.people) if (a.interiors.findRoomAt(p.x, p.z)) insideRooms++;
    const modes = {};
    for (const p of tc.people) modes[p.mode] = (modes[p.mode] || 0) + 1;
    // Also check A* path directly into all 4 indoor museums through doors
    const indoorPaths = a.interiors.rooms.map(r => {
      const [dx, dz] = r.localToWorld(0, 16);
      const path = a.nav.findPath(dx, dz, r.x, r.z);
      return { key: r.key, pts: path.length, endInside: path.length ? !!a.interiors.findRoomAt(path[path.length - 1][0], path[path.length - 1][1]) : false };
    });
    return {
      totalPeople: tc.people.length, drawCallsForCrowd: Object.keys(tc.inst).length,
      medianWalkDist: +dists[Math.floor(dists.length / 2)].toFixed(1), avgWalkDist: +(dists.reduce((s, v) => s + v, 0) / dists.length).toFixed(1),
      currentlyObservingOfSample: obsCount, maxLegMatrixDelta: +maxLegDelta.toFixed(3),
      peopleInsideMuseumsNow: insideRooms, modes, indoorPaths
    };
  });
  console.log('PEDESTRIANS:', JSON.stringify(report.pedestrians, null, 1));

  // Visual screenshot of crowd on a park avenue near Paradise carousel
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.player.setFlyMode(false);
    a.teleportPoi('p_carousel', false);
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/crowd_street.png` });

  // Day FPS check
  const fps = await page.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n / ((performance.now() - t0) / 1000)); };
    requestAnimationFrame(tick);
  }));
  report.fps = Math.round(fps * 10) / 10;
  console.log('FPS:', report.fps, 'ERRORS:', report.errors.length);
} finally {
  await browser.close();
}
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
