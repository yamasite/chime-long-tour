
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  const res = await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.startTour('metro', false); a.weather.setTimeHour(11); a.ui.closeAllModals();
    // hook renderer.renderBufferDirect? Easier: override WebGLRenderer drawElements? Use scene.onAfterRender? Instead traverse and compute frustum intersects
    a.player.update(0.016);
    a.camera.updateMatrixWorld(true);
    a.renderer.render(a.scene, a.camera);
    // Count meshes by parent root with frustum test
    const THREEFrustum = a.camera.projectionMatrix.clone();
    // Use renderer info per hidden group test — most reliable: toggle visibility of top-level groups and render
    const groups = a.scene.children.filter(o => o.type === 'Group' || o.type === 'Object3D');
    const base = a.renderer.info.render.calls;
    const rows = [];
    for (const g of groups) {
      let m = 0; g.traverse(o => { if (o.isMesh) m++; });
      if (!m) continue;
      g.visible = false;
      a.renderer.info.reset();
      a.renderer.render(a.scene, a.camera);
      rows.push({ name: g.name || (g.children[0] && g.children[0].name) || 'unnamed', totalMeshes: m, deltaCalls: base - a.renderer.info.render.calls });
      g.visible = true;
    }
    a.renderer.render(a.scene, a.camera);
    rows.sort((x, y) => y.deltaCalls - x.deltaCalls);
    return { baseCalls: base, topGroups: rows.slice(0, 16) };
  });
  console.log(JSON.stringify(res, null, 1));
} finally { await browser.close(); }
