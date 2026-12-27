
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => console.log('PAGEERR:', e.message));
  page.on('console', m => { if (m.text().includes('[StaticMerge]')) console.log(m.text()); });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  const r = await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.startTour('metro', false); a.weather.setTimeHour(11); a.ui.closeAllModals();
    a.player.update(0.016);
    a.renderer.render(a.scene, a.camera);
    const metroDefault = { calls: a.renderer.info.render.calls, tris: a.renderer.info.render.triangles };
    // Verify moving coaster trains still move
    const car0 = a.coasterBuilder.trains[0].cars[0];
    const p0 = car0.position.clone();
    for (let i = 0; i < 20; i++) a.coasterBuilder.update(0.05);
    const carMoved = p0.distanceTo(car0.position);
    const sw0 = a.dynamics.swans[0].mesh.position.clone(); for (let i=0;i<10;i++) a.dynamics.update(0.1, 10+i*0.1, 0.5); const swanMoved = sw0.distanceTo(a.dynamics.swans[0].mesh.position); return { metroDefault, carMovedMeters: +carMoved.toFixed(2), swanMovedMeters: +swanMoved.toFixed(2), merges: { wb: a.wbMerge, dyn: a.dynMerge, cb: a.cbMerge } };
  });
  console.log('SAME POSE RESULT (baseline was 1098 calls / 3.88M tris):', JSON.stringify(r));
  await page.screenshot({ path: 'research/screenshots_hq_opt/metro_same_pose.png' });
} finally { await browser.close(); }
