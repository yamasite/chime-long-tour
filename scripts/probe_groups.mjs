
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  const res = await page.evaluate(() => {
    const a = window.__chimelongApp;
    return a.scene.children.filter(g => g.isGroup).map((g, i) => {
      const kids = g.children.slice(0, 6).map(ch => { let m = 0, tubes = 0, mvc = 0; ch.traverse(o => { if (o.isMesh) { m++; if (o.geometry.type === 'TubeGeometry') tubes++; if (o.name === 'MergedVC') mvc++; } }); return `${ch.type}(m:${m},t:${tubes},mvc:${mvc})`; });
      return { totalMesh: (() => { let m = 0; g.traverse(o => { if (o.isMesh) m++; }); return m; })(), directMesh: g.children.filter(c => c.isMesh).length, directGroup: g.children.filter(c => c.isGroup || c.type === 'Scene').length, sampleKids: kids };
    }).filter(x => x.totalMesh > 60);
  });
  console.log(JSON.stringify(res, null, 1));
} finally { await browser.close(); }
