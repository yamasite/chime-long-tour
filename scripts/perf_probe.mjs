import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:4173/');
await page.waitForFunction(() => window.__chimelongApp, { timeout: 120000 });
const info = await page.evaluate(async () => {
  const a = window.__chimelongApp;
  a.startTour('metro', false);
  a.weather.setMode('sunny_day');
  const poi = a.poiMap.get('p_circus_coaster');
  let dx = poi.x - poi.mx, dz = poi.z - poi.mz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  a.player.setFlyMode(true);
  a.player.position.set(poi.mx + dx * 115, 46, poi.mz + dz * 115);
  a.player.yaw = Math.atan2(-(poi.mx - a.player.position.x), -(poi.mz - a.player.position.z));
  a.player.pitch = Math.atan2(14 - 46, 115);
  await new Promise(r => setTimeout(r, 1200));
  const withShadow = a.renderer.info.render.calls;
  // Count meshes by parent root chain
  const counts = [];
  let totalMeshes = 0, visibleMeshes = 0;
  a.scene.traverse(o => {
    if (o.isMesh || o.isSprite || o.isLine || o.isPoints) {
      totalMeshes++;
      let vis = true, p = o;
      while (p) { if (!p.visible) { vis = false; break; } p = p.parent; }
      if (vis) {
        visibleMeshes++;
        // find top ancestor under scene
        let top = o; while (top.parent && top.parent !== a.scene) top = top.parent;
        const tname = top.name || top.type + '_' + (top.children.length);
        const found = counts.find(c => c.name === tname);
        if (found) found.n++; else counts.push({ name: tname, n: 1 });
      }
    }
  });
  a.renderer.shadowMap.enabled = false;
  a.renderer.info.reset();
  await new Promise(r => setTimeout(r, 800));
  const noShadow = a.renderer.info.render.calls;
  a.renderer.shadowMap.enabled = true;
  counts.sort((x, y) => y.n - x.n);
  return { withShadow, noShadow, totalMeshes, visibleMeshes, topSources: counts.slice(0, 15) };
});
console.log(JSON.stringify(info, null, 2));
await browser.close();
