
import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist']
});
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), null, { timeout: 120000 });
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.startTour('metro', false);
    a.weather.setTimeHour(10.5);
    a.ui.closeAllModals();
    if (window.__kidsFestUI) window.__kidsFestUI._badgeQueue = [];
    // Find a dense cluster of walking tourists along a footway and stand ahead of them looking at them
    const walkers = a.touristCrowd.people.filter(p => p.mode === 'walk' || p.mode === 'wander');
    let best = walkers[0];
    for (const w of walkers) {
      const near = walkers.filter(o => Math.hypot(o.x - w.x, o.z - w.z) < 12).length;
      if (near > 4) { best = w; break; }
    }
    // place camera slightly ahead in walking direction, facing the oncoming group
    const cx = best.x + Math.sin(best.yaw) * 11, cz = best.z + Math.cos(best.yaw) * 11;
    a.player.teleport(cx, cz, best.x, best.z, { pitch: -0.05 });
    a.ui.closeAllModals();
    document.querySelectorAll('.badge-toast, .modal-overlay').forEach(e => { if (e.id !== 'poi-drawer') e.classList.add('hidden'); });
  });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: 'research/screenshots_render_nav/crowd_closeup.png' });
} finally { await browser.close(); }
