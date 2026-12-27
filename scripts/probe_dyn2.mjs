
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  const res = await page.evaluate(() => {
    const a = window.__chimelongApp;
    const dynKids = a.dynamics.group.children.filter(o => !o.isMesh).map(o => o.name || (o.children[0] && (o.children[0].name || o.children[0].geometry?.type)) || o.type);
    const counts = {}; for (const k of dynKids) counts[k] = (counts[k] || 0) + 1;
    // find 207 mesh group (worldBuilder)
    const wbGroup = a.scene.children.find(g => g.isGroup && g.children.filter(c => c.isMesh).length > 150);
    const wbTypes = {};
    for (const m of wbGroup.children.filter(c => c.isMesh)) {
      const k = (m.geometry.type || 'G') + '_' + (m.material && m.material.color ? m.material.color.getHexString() : '?');
      wbTypes[k] = (wbTypes[k] || 0) + 1;
    }
    const topWb = Object.entries(wbTypes).sort((x, y) => y[1] - x[1]).slice(0, 12);
    return { dynNonMeshChildPatterns: counts, wb207Top: topWb };
  });
  console.log(JSON.stringify(res, null, 1));
} finally { await browser.close(); }
