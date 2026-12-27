
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  const res = await page.evaluate(() => {
    const a = window.__chimelongApp;
    const wbGroup = a.scene.children.find(g => g.isGroup && g.children.filter(c => c.isMesh).length > 150);
    return {
      isModelLib: wbGroup === a.modelLib.group, isCoaster: wbGroup === a.coasterBuilder.group, isDyn: wbGroup === a.dynamics.group,
      sceneIndex: a.scene.children.indexOf(wbGroup),
      childNames: wbGroup.children.slice(0, 10).map(c => c.name),
      batchNames: wbGroup.children.reduce((acc, c) => { acc[c.name] = (acc[c.name] || 0) + 1; return acc; }, {}),
      samplePos: wbGroup.children.slice(0, 6).map(c => { c.geometry.computeBoundingBox(); const b = c.geometry.boundingBox; return { min: b.min.toArray().map(Math.round), max: b.max.toArray().map(Math.round), matVertexColors: c.material.vertexColors, matColor: c.material.color?.getHexString() }; })
    };
  });
  console.log(JSON.stringify(res, null, 1));
} finally { await browser.close(); }
