
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  const res = await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.startTour('metro', false); a.weather.setTimeHour(11); a.ui.closeAllModals();
    a.player.update(0.016);
    a.renderer.render(a.scene, a.camera);
    const base = a.renderer.info.render.calls;
    const known = new Map([
      [a.modelLib.group, 'modelLib'], [a.coasterBuilder.group, 'coaster'], [a.dynamics.group, 'dynamics'],
      [a.interiors.group, 'interiors'], [a.perimeter.group, 'perimeter'], [a.touristCrowd.group, 'tourists'],
      [a.animalCrowd.group, 'animals'], [a.springFest.group, 'springFest']
    ]);
    const out = [];
    for (const ch of a.scene.children) {
      let m = 0; ch.traverse(o => { if (o.isMesh) m++; });
      if (!m) continue;
      const isInst = ch.isInstancedMesh;
      if (ch.isMesh) continue;
      ch.visible = false; a.renderer.info.reset(); a.renderer.render(a.scene, a.camera);
      const sample = ch.children.slice(0, 4).map(c => { let mm=0; c.traverse(o=>{if(o.isMesh)mm++;}); return c.type + ':' + mm + ':' + (c.isMesh ? c.geometry.type : ''); });
      out.push({ label: known.get(ch) || 'UNIDENTIFIED_idx' + a.scene.children.indexOf(ch), totalMeshes: m, directChildren: ch.children.length, sample, deltaCalls: base - a.renderer.info.render.calls });
      ch.visible = true;
    }
    // Also non-group meshes in scene root
    let rootMeshDelta = 0;
    const rootMeshes = a.scene.children.filter(c => c.isMesh);
    rootMeshes.forEach(c => c.visible = false); a.renderer.info.reset(); a.renderer.render(a.scene, a.camera);
    rootMeshDelta = base - a.renderer.info.render.calls;
    rootMeshes.forEach(c => c.visible = true);
    a.renderer.render(a.scene, a.camera);
    return { base, rootMeshDelta, rootMeshCount: rootMeshes.length, groups: out.sort((x, y) => y.deltaCalls - x.deltaCalls).slice(0, 8) };
  });
  console.log(JSON.stringify(res, null, 1));
} finally { await browser.close(); }
