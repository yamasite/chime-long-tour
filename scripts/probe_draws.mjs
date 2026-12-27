
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  const stats = await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.startTour('metro', false); a.weather.setTimeHour(11); a.ui.closeAllModals();
    a.renderer.render(a.scene, a.camera);
    const outdoors = a.renderer.info.render.calls;
    const rooms = a.interiors.rooms.map(r => {
      const [x, z] = r.localToWorld(0, 6);
      a.player.setFlyMode(false); a.player.position.set(x, 0, z);
      const [tx, tz] = r.localToWorld(0, -8);
      a.player.yaw = Math.atan2(-(tx-x), -(tz-z)); a.player.pitch = 0; a.player.syncCamera(0);
      a.renderer.render(a.scene, a.camera);
      let meshCount = 0; r.group.traverse(o => { if (o.isMesh) meshCount++; });
      return { key: r.key, callsInsideRoom: a.renderer.info.render.calls, roomMeshCount: meshCount };
    });
    return { outdoorsCalls: outdoors, rooms };
  });
  console.log(JSON.stringify(stats, null, 1));
} finally { await browser.close(); }
