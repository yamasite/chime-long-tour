
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.log('STACK:', e.stack));
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && window.__chimelongApp.shuttleTour && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  await page.evaluate(() => { const a = window.__chimelongApp; a.startTour('metro', false); a.ui.closeAllModals(); });
  await page.click('#btn-shuttle-demo');
  await page.waitForTimeout(500);
  await page.evaluate(() => { const st = window.__chimelongApp.shuttleTour; st.timeScale = 2; for (let i = 0; i < 400; i++) st.update(0.05, 50 + i*0.05); });
  await page.waitForTimeout(300);
  await page.click('#shuttle-cam');
  await page.waitForTimeout(500);
  await page.click('#shuttle-next');
  await page.waitForTimeout(300);
  await page.click('#shuttle-exit');
  await page.waitForTimeout(800);
} finally { await browser.close(); }
