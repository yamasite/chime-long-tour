
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && window.__chimelongApp.worldBuilder, null, { timeout: 120000 });
  const r = await page.evaluate(() => {
    const a = window.__chimelongApp, wb = a.worldBuilder;
    const g10 = a.scene.children[10];
    return { wbIdx: a.scene.children.indexOf(wb.group), wbChildCount: wb.group.children.length, sameAs10: wb.group === g10, wbTypes: wb.group.children.reduce((m, c) => { const k = c.type + ':' + (c.name || ''); m[k] = (m[k] || 0) + 1; return m; }, {}), g10Types: g10.children.reduce((m, c) => { const k = c.type + ':' + (c.name || ''); m[k] = (m[k] || 0) + 1; return m; }, {}) };
  });
  console.log(JSON.stringify(r, null, 1));
} finally { await browser.close(); }
