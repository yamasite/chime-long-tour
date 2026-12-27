import { chromium } from 'playwright-core';
import fs from 'fs';

const OUT = 'research/screenshots_v3';
fs.mkdirSync(OUT, { recursive: true });
const errors = [];
const warnings = [];

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required']
});

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => { errors.push(e.message); console.log('PAGEERR:', e.message); });
  page.on('console', m => {
    if (m.type() === 'error') { errors.push(m.text()); console.log('CONSOLE ERR:', m.text()); }
    if (m.type() === 'warning' && /webgl|shader|framebuffer|gl_/i.test(m.text())) { warnings.push(m.text()); console.log('WEBGL WARN:', m.text()); }
  });

  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), { timeout: 90000 });
  await page.evaluate(() => { window.__chimelongApp.startTour('metro', false); window.__chimelongApp.audio.stopNarration(); });
  await page.waitForTimeout(1500);

  const measureFPS = async (label) => {
    const fps = await page.evaluate(async () => {
      let n = 0; const t0 = performance.now();
      await new Promise(r => { const s = () => { n++; if (performance.now() - t0 < 1800) requestAnimationFrame(s); else r(); }; requestAnimationFrame(s); });
      return Math.round(n / ((performance.now() - t0) / 1000));
    });
    const calls = await page.evaluate(() => window.__chimelongApp.renderer.info.render.calls);
    console.log(`FPS [${label}]: ${fps} fps, calls=${calls}`);
    return { fps, calls };
  };

  // 1. Ground view of coaster with 4096 shadows, sky reflections, organic trees
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.weather.setMode('sunny_day');
    a.player.setFlyMode(false);
    const poi = a.poiMap.get('p_rocket');
    // Stand on safe walkable spot SW of rocket looking at track
    a.player.teleport(poi.x - 35, poi.z + 40, poi.mx, poi.mz);
    a.player.pitch = 0.12;
  });
  await page.waitForTimeout(3800);
  await page.screenshot({ path: `${OUT}/01_day_coaster_lighting_shadows.png` });
  const fpsDay = await measureFPS('day');

  // 2. Swan lake water reflections from walkable shore
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.weather.setMode('partly');
    const o = a.mapData.origin;
    const lx = (113.311187 - o.lon) * o.mLon, lz = (o.lat - 23.00743) * o.mLat;
    // find walkable shore point near lake edge (try several directions until near water edge)
    const [sx, sz] = a.nav.findNearestWalkable(lx - 95, lz + 20, 30);
    a.player.setFlyMode(false);
    a.player.teleport(sx, sz, lx, lz);
    a.player.pitch = -0.05;
  });
  await page.waitForTimeout(3800);
  await page.screenshot({ path: `${OUT}/02_swan_lake_reflections.png` });

  // 3. Golden sunset with long shadows & directional sun halo
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.weather.setMode('sunset');
    // sunset sun direction: progress ~0.96 -> sunDir x negative (west = -X). Stand east facing west (-X)
    a.player.setFlyMode(false);
    a.player.teleport(820, 220, 400, 260);
    // yaw for facing -X: forward = (-sin yaw, -cos yaw) = (-1, 0) -> sin yaw = 1 -> yaw = PI/2
    a.player.yaw = Math.PI / 2 + 0.15;
    a.player.pitch = 0.13;
  });
  await page.waitForTimeout(3800);
  await page.screenshot({ path: `${OUT}/03_golden_sunset_glow.png` });

  // 4. Night scene with new lighting & bloom & MSAA
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.weather.setMode('night');
    a.springFest.setEnabled(true);
    a.player.setFlyMode(false);
    const poi = a.poiMap.get('p_central_stage');
    a.player.teleport(poi.x, poi.z + 10, poi.x, poi.z - 50);
    a.player.pitch = 0.06;
  });
  await page.waitForTimeout(3800);
  await page.screenshot({ path: `${OUT}/04_night_bloom_msaa.png` });
  const fpsNight = await measureFPS('night_bloom');

  fs.writeFileSync('research/visual_v3_report.json', JSON.stringify({ errors, warnings, fpsDay, fpsNight }, null, 2));
  console.log('ERRORS:', errors.length, 'WARNINGS:', warnings.length);
} finally {
  await browser.close().catch(() => {});
}
