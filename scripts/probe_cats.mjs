
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && window.__chimelongApp.worldBuilder, null, { timeout: 120000 });
  const r = await page.evaluate(() => {
    const wb = window.__chimelongApp.worldBuilder;
    const g = wb.group;
    const cats = {};
    for (const c of g.children) {
      if (!c.isMesh) continue;
      const k = (c.isInstancedMesh ? 'INST' : 'REG') + '_' + c.geometry.type + '_vc' + (c.material.vertexColors ? 1 : 0) + '_map' + (c.material.map ? 1 : 0);
      cats[k] = (cats[k] || 0) + 1;
    }
    const nonInst = g.children.filter(c => c.isMesh && !c.isInstancedMesh).slice(0, 8).map(c => { c.geometry.computeBoundingBox(); const b = c.geometry.boundingBox; return { geo: c.geometry.type, verts: c.geometry.attributes.position.count, min: b.min.toArray().map(v=>Math.round(v)), max: b.max.toArray().map(v=>Math.round(v)), pos: c.position.toArray().map(v=>Math.round(v)), scale: c.scale.toArray(), matColor: c.material.color?.getHexString() }; });
    return { cats, nonInst };
  });
  console.log(JSON.stringify(r, null, 1));
} finally { await browser.close(); }
