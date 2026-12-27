
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  const res = await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.startTour('metro', false); a.weather.setTimeHour(11); a.ui.closeAllModals();
    a.renderer.info.autoReset = false;
    a.renderer.info.reset();
    a.renderer.render(a.scene, a.camera);
    const total = { calls: a.renderer.info.render.calls, tris: a.renderer.info.render.triangles };
    // Count shadow pass only vs main pass via shadowMap.enabled toggle
    a.renderer.shadowMap.enabled = false;
    a.renderer.info.reset();
    a.renderer.render(a.scene, a.camera);
    const noShadowCalls = a.renderer.info.render.calls;
    a.renderer.shadowMap.enabled = true;
    a.renderer.info.autoReset = true;
    // Tally mesh counts by top-level parent names
    let instanced = 0, normalMesh = 0;
    const byRoot = {};
    a.scene.traverse(o => { if (o.isMesh || o.isPoints) { o.isInstancedMesh ? instanced++ : normalMesh++; } });
    let mlKids = a.modelLib.group.children.length;
    let instCount = 0, staticBatchCount = 0, poiInstMeshSum = 0;
    for (const ch of a.modelLib.group.children) {
      let n = 0; ch.traverse(o => { if (o.isMesh) n++; });
      if (ch.name === 'StaticBatch') staticBatchCount++; else { instCount++; poiInstMeshSum += n; }
    }
    // Tree group children
    let treeMeshes = 0, treeInst = [];
    a.scene.traverse(o => { if (o.isInstancedMesh && o.count > 0) treeInst.push(o.count); });
    return { total, noShadowCalls, sceneMeshObjects: instanced + normalMesh, instancedMeshes: instanced, normalMeshes: normalMesh, mlGroupChildren: mlKids, staticBatchCount, unbatchedGroupChildren: instCount, avgMeshesPerUnbatched: +(poiInstMeshSum / Math.max(1, instCount)).toFixed(1) };
  });
  console.log(JSON.stringify(res, null, 1));
} finally { await browser.close(); }
