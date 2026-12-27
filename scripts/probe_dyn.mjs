
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  const res = await page.evaluate(() => {
    const d = window.__chimelongApp.dynamics;
    const cnt = o => { let m = 0; o && o.traverse(x => { if (x.isMesh) m++; }); return m; };
    return {
      groupChildren: d.group.children.length,
      groupDirectMeshes: d.group.children.filter(o => o.isMesh).length,
      cableCarsCount: (d.cableCars || []).length, cableFirstMeshes: d.cableCars?.[0] ? cnt(d.cableCars[0].mesh) : 0,
      cableCarsMeshIsGroup: d.cableCars?.[0] ? d.cableCars[0].mesh.type : null,
      trains: (d.trains || []).map(t => ({ units: (t.units || []).length, firstUnitMeshes: cnt(t.units?.[0]) })),
      swans: (d.swans || []).length, swanFirstMeshes: d.swans?.[0] ? cnt(d.swans[0].mesh || d.swans[0].obj || d.swans[0]) : 0,
      otherKeys: Object.keys(d).filter(k => Array.isArray(d[k]) && d[k].length > 0).map(k => `${k}:${d[k].length}`)
    };
  });
  console.log(JSON.stringify(res, null, 1));
} finally { await browser.close(); }
