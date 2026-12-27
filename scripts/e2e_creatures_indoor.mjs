
import { chromium } from 'playwright-core';
import fs from 'fs';

const OUT = 'research/screenshots_indoor';
fs.mkdirSync(OUT, { recursive: true });
const report = { errors: [], checks: {}, rooms: [] };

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
  await page.waitForFunction(() => window.__chimelongApp && window.__chimelongApp.animalCrowd && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  await page.evaluate(() => { window.__chimelongApp.startTour('metro', false); window.__chimelongApp.audio.stopNarration(); window.__chimelongApp.ui.closeAllModals(); });
  await page.waitForTimeout(1000);

  // 1. Animal & tourist motion over 2s
  const snapA = await page.evaluate(() => {
    const a = window.__chimelongApp;
    const sample = [];
    for (const sp of a.animalCrowd.species) {
      const first = sp.animals[0];
      sample.push({ key: sp.cfg.key, x: first.x, z: first.z, hp: first.headPitch, used: sp.used });
    }
    const walkers = a.touristCrowd.lists.flat().filter(p => p.mode === 'walk');
    return { species: sample, touristTotal: a.touristCrowd.total, walkerSample: walkers.slice(0, 12).map(w => ({ x: w.x, z: w.z })) };
  });
  await page.waitForTimeout(2200);
  const motionRes = await page.evaluate((prev) => {
    const a = window.__chimelongApp;
    let movedSpecies = 0, grazePitchChanged = 0;
    for (const s of prev.species) {
      const sp = a.animalCrowd.species.find(x => x.cfg.key === s.key);
      if (!sp) continue;
      let anyMoved = false;
      for (let i = 0; i < Math.min(sp.used, 8); i++) {
        const an = sp.animals[i];
        if (Math.hypot(an.x - s.x, an.z - s.z) > 0.01 || Math.abs(an.headPitch - s.hp) > 0.005) anyMoved = true;
      }
      if (anyMoved) movedSpecies++;
    }
    const walkers = a.touristCrowd.lists.flat().filter(p => p.mode === 'walk');
    let walkMoved = 0;
    prev.walkerSample.forEach((w0, idx) => {
      if (Math.hypot(walkers[idx].x - w0.x, walkers[idx].z - w0.z) > 0.05) walkMoved++;
    });
    const koalaSp = a.animalCrowd.species.find(s => s.cfg.key === 'koala');
    const girSp = a.animalCrowd.species.find(s => s.cfg.key === 'giraffe');
    return {
      movedSpecies, totalSpecies: prev.species.length, walkMoved, touristTotal: prev.touristTotal,
      koalaUsed: koalaSp ? koalaSp.used : 0, giraffeCount: girSp ? girSp.used : 0
    };
  }, snapA);
  report.checks.motion = motionRes;
  console.log('MOTION:', JSON.stringify(motionRes));

  // 2. Interiors checks: room positions, walk-in door test & wall collision test
  const indoorRes = await page.evaluate(() => {
    const a = window.__chimelongApp;
    const out = [];
    for (const r of a.interiors.rooms) {
      const [ox, oz] = r.localToWorld(0, 13.2);
      const cos = Math.cos(r.yaw), sin = Math.sin(r.yaw);
      a.player.setFlyMode(false);
      a.player.position.set(ox, 0, oz);
      // step inward along local -Z direction: world (-sin(yaw), -cos(yaw))
      let stepsIn = 0;
      for (let i = 0; i < 120; i++) {
        a.player._moveHorizontal(-sin * 0.25, -cos * 0.25);
        stepsIn++;
        if (a.interiors.findRoomAt(a.player.position.x, a.player.position.z)) break;
      }
      const entered = !!a.interiors.findRoomAt(a.player.position.x, a.player.position.z);
      // Test side wall from interior near left wall
      const [wx0, wz0] = r.localToWorld(-7, 0);
      a.player.position.set(wx0, 0, wz0);
      for (let i = 0; i < 80; i++) a.player._moveHorizontal(-cos * 0.25, sin * 0.25);
      const dx = a.player.position.x - r.x, dz = a.player.position.z - r.z;
      const localXAfter = dx * cos - dz * sin;
      out.push({
        id: r.id, key: r.key, x: +r.x.toFixed(1), z: +r.z.toFixed(1),
        poiX: +r.poi.x.toFixed(1), poiZ: +r.poi.z.toFixed(1),
        centerWalkable: a.nav.isWalkable(r.x, r.z, 0), entered, localXAfterWall: +localXAfter.toFixed(2),
        stepsIn, indoorTourists: a.touristCrowd.lists.flat().length
      });
    }
    return out;
  });
  report.rooms = indoorRes;
  console.log('ROOMS:', JSON.stringify(indoorRes, null, 1));

  // 3. Capture interior screenshots via actual UI button flow (POI card -> click enter)
  for (const r of report.rooms) {
    await page.evaluate((pid) => {
      const a = window.__chimelongApp;
      a.ui.showPoiCard(pid);
    }, r.id);
    await page.waitForTimeout(300);
    await page.click('#btn-poi-enter');
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/${r.key}_doorview.png` });
    // second angle looking straight at central exhibit / screen
    await page.evaluate((key) => {
      const a = window.__chimelongApp;
      const room = a.interiors.rooms.find(x => x.key === key);
      const [sx, sz] = room.localToWorld(key === 'dino_museum' ? 4.5 : 0, key === 'dino_museum' ? 8.6 : 6.8);
      const [tx, tz] = room.localToWorld(0, key === 'dino_museum' ? -1.5 : -6);
      a.player.teleport(sx, sz, tx, tz, { pitch: key === 'dino_museum' ? 0.08 : -0.02 });
    }, r.key);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/${r.key}_closeup.png` });
  }

  // 4. Exterior animal & visitor shot (panda land)
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.teleportPoi('s_panda_land', false);
  });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/panda_exterior.png` });

  // FPS check during daytime outdoors
  await page.evaluate(() => { const a = window.__chimelongApp; a.weather.setTimeHour(12); a.teleportPoi('p_carousel', false); });
  await page.waitForTimeout(500);
  const fps = await page.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(n / ((performance.now() - t0) / 1000)); };
    requestAnimationFrame(tick);
  }));
  report.checks.dayFps = Math.round(fps * 10) / 10;
  console.log('DAY FPS:', report.checks.dayFps, 'ERRORS:', report.errors.length);
} finally {
  await browser.close();
}
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
