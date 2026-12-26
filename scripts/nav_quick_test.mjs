import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required']
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', e => console.log('ERR', e.message));
await page.goto('http://127.0.0.1:4173/');
await page.waitForFunction(() => window.__chimelongApp, { timeout: 120000 });
await page.evaluate(() => window.__chimelongApp.startTour('metro', false));

const res = await page.evaluate(() => {
  const app = window.__chimelongApp;
  const { nav, pois, poiMap, player } = app;
  // Test from 3 hubs to POIs within same park (<1500m)
  const hubs = [['p_gate_south', 'paradise'], ['s_gate_north', 'safari'], ['b_gate', 'birds'], ['w_gate_main', 'water']];
  const summary = {};
  for (const [hid, pk] of hubs) {
    const h = poiMap.get(hid);
    const targets = pois.filter(p => p.park === pk && Math.hypot(p.x - h.x, p.z - h.z) < 1500);
    let ok = 0, failIds = [];
    for (const t of targets) {
      const path = nav.findPath(h.x, h.z, t.x, t.z, 120000);
      if (path && path.length) ok++; else failIds.push(t.id);
    }
    summary[pk] = { total: targets.length, ok, failIds: failIds.slice(0, 12) };
  }
  // Auto-walk test from paradise gate to carousel
  app.teleportPoi('p_gate_south', false);
  const p0 = { x: player.position.x, z: player.position.z };
  app.navigatePoi('p_carousel');
  const pathLenBefore = app.ui.currentNavPath.length;
  if (pathLenBefore) {
    app.ui.ctx.onStartAutoWalk();
  }
  return { summary, p0, pathLenBefore };
});
console.log('A* coverage:', JSON.stringify(res.summary, null, 1));
console.log('Auto walk started with path length:', res.pathLenBefore, 'start:', res.p0);
await page.waitForTimeout(4000);
const after = await page.evaluate(() => ({ x: window.__chimelongApp.player.position.x, z: window.__chimelongApp.player.position.z, auto: window.__chimelongApp.player.autoWalking }));
console.log('After 4s auto-walk position:', after, 'moved m:', Math.hypot(after.x - res.p0.x, after.z - res.p0.z).toFixed(1));

// Draw calls from wide aerial viewpoints over main resort
for (const cam of [[0, 260, 900, 0, -0.5], [700, 120, 400, 0.3, -0.3], [-600, 150, 300, -0.6, -0.25]]) {
  const calls = await page.evaluate(async (cam) => {
    const a = window.__chimelongApp;
    a.weather.setMode('sunny_day');
    a.player.setFlyMode(true);
    a.player.position.set(cam[0], cam[1], cam[2]);
    a.player.yaw = cam[3]; a.player.pitch = cam[4];
    await new Promise(r => setTimeout(r, 900));
    return a.renderer.info.render.calls;
  }, cam);
  console.log('Wide aerial cam', cam.slice(0,3), 'draw calls:', calls);
}
await browser.close();
