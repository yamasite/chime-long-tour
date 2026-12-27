
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  const res = await page.evaluate(() => {
    const a = window.__chimelongApp;
    const out = [];
    a.scene.children.forEach((g, idx) => {
      let m = 0; const sampleNames = new Set(), matColors = new Set();
      g.traverse(o => { if (o.isMesh) { m++; if (sampleNames.size < 8) sampleNames.add(o.name || o.geometry.type); if (o.material && o.material.color && matColors.size < 5) matColors.add('#'+o.material.color.getHexString()); } });
      if (m > 20) out.push({ idx, type: g.type, name: g.name, meshCount: m, childrenCount: g.children.length, firstChildren: g.children.slice(0,5).map(c => c.name || c.type), sampleNames: [...sampleNames], matColors: [...matColors], pos: g.position.toArray().map(v=>Math.round(v)) });
    });
    return out;
  });
  console.log(JSON.stringify(res, null, 1));
} finally { await browser.close(); }
