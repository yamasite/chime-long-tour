
import { chromium } from 'playwright-core';
import fs from 'fs';
const OUT = 'research/screenshots_indoor';
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization']
});
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on('pageerror', e => { errors.push(e.message); console.log('PAGEERR:', e.message); });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && window.__chimelongApp.rideManager && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.startTour('metro', false);
    a.weather.setTimeHour(12);
    a.ui.closeAllModals();
    const p = a.poiMap.get('p_rocket');
    a.player.teleport(p.x, p.z, p.mx, p.mz);
  });
  await page.waitForTimeout(1500);
  const qrVisible = await page.evaluate(() => !document.getElementById('touch-quick-ride').classList.contains('hidden'));
  const tipHtml = await page.evaluate(() => document.getElementById('interaction-tip').innerText);
  console.log('QUICK RIDE VISIBLE:', qrVisible, 'TIP:', tipHtml);
  await page.screenshot({ path: `${OUT}/ipad_near_coaster.png` });

  await page.tap('#touch-quick-ride');
  await page.waitForTimeout(600);
  const riding1 = await page.evaluate(() => ({
    active: window.__chimelongApp.rideManager.active,
    kind: window.__chimelongApp.rideManager.current?.kind,
    ridingClass: document.getElementById('touch-controls').classList.contains('riding'),
    exitText: document.getElementById('ride-hud-exit').textContent,
    quickHidden: document.getElementById('touch-quick-ride').classList.contains('hidden')
  }));
  console.log('AFTER TAP QUICK RIDE:', JSON.stringify(riding1));

  // Drag finger horizontally on canvas
  const lookRes = await page.evaluate(() => new Promise(res => {
    const a = window.__chimelongApp;
    const c = a.player.canvas;
    const before = a.camera.quaternion.clone();
    c.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX: 500, clientY: 380, pointerType: 'touch', isPrimary: true, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: 360, clientY: 380, pointerType: 'touch', isPrimary: true, bubbles: true }));
    setTimeout(() => {
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, bubbles: true }));
      res({ lookYaw: a.rideManager.lookYaw, quatDiff: Math.abs(a.camera.quaternion.w - before.w) + Math.abs(a.camera.quaternion.x - before.x) });
    }, 250);
  }));
  console.log('DRAG LOOK:', JSON.stringify(lookRes));
  await page.screenshot({ path: `${OUT}/ipad_on_coaster.png` });

  await page.tap('#ride-hud-exit');
  await page.waitForTimeout(500);
  const afterExit = await page.evaluate(() => ({
    active: window.__chimelongApp.rideManager.active,
    ridingClass: document.getElementById('touch-controls').classList.contains('riding')
  }));
  console.log('AFTER EXIT TAP:', JSON.stringify(afterExit));

  // Card flow: tap interaction tip -> POI card -> purple ride button
  await page.waitForTimeout(600);
  await page.tap('#interaction-tip');
  await page.waitForTimeout(400);
  const drawerOpen = await page.evaluate(() => !document.getElementById('poi-drawer').classList.contains('hidden'));
  await page.tap('#btn-poi-ride');
  await page.waitForTimeout(400);
  const cardRideActive = await page.evaluate(() => window.__chimelongApp.rideManager.active);
  console.log('CARD FLOW drawerOpen:', drawerOpen, 'cardRideActive:', cardRideActive, 'ERRORS:', errors.length);
} finally {
  await browser.close();
}
