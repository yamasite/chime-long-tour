import { chromium } from 'playwright-core';
import fs from 'fs';

const URL = process.env.TEST_URL || 'http://127.0.0.1:4173/';
const OUT = 'research/screenshots_v2';
fs.mkdirSync(OUT, { recursive: true });
const report = { errors: [], checks: [], perf: {} };

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required', '--window-size=1440,900']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (err) => { report.errors.push('PAGEERROR: ' + err.message); console.log('PAGEERROR:', err.message); });
page.on('console', (msg) => { if (msg.type() === 'error') { report.errors.push('CONSOLE: ' + msg.text()); console.log('CONSOLE ERR:', msg.text()); } });

try {
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__chimelongApp && !document.getElementById('welcome-screen').classList.contains('hidden'), { timeout: 120000 });
await page.waitForTimeout(2000);
await page.screenshot({ path: `${OUT}/01_welcome.png` });

const liveWeather = await page.evaluate(() => {
  const d = window.__chimelongApp.weather.liveData;
  return d ? { temp: d.temp, kind: d.kind, wind: Math.round(d.windKmph), source: window.__chimelongApp.weather.dataSource } : null;
});
report.checks.push({ name: 'live_weather_fetched', pass: !!liveWeather, detail: liveWeather });

// Ground start tour
await page.click('#btn-start-tour');
await page.waitForTimeout(1200);
await page.evaluate(() => { window.__chimelongApp.weather.setMode('sunny_day'); window.__chimelongApp.audio.stopNarration(); });
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/02_metro_fps_day.png` });

async function shotGround(poiId, filename, weatherMode, pitch = 0.06) {
  await page.evaluate(({ poiId, pitch }) => {
    const app = window.__chimelongApp;
    app.ui.closeAllModals(); app.ui.closePoiDrawer();
    app.audio.stopNarration();
    app.teleportPoi(poiId, false);
    app.player.pitch = pitch;
    if (app.player.flyMode) app.player.setFlyMode(false);
  }, { poiId, pitch });
  if (weatherMode) await page.evaluate((w) => window.__chimelongApp.setWeather(w), weatherMode);
  await page.waitForTimeout(2200);
  const st = await page.evaluate(() => {
    const a = window.__chimelongApp; const r = a.renderer.info.render;
    return { calls: r.calls, tris: r.triangles, pos: [Math.round(a.player.position.x), Math.round(a.player.position.z)] };
  });
  report.perf[filename] = st;
  await page.screenshot({ path: `${OUT}/${filename}` });
  console.log(filename, JSON.stringify(st));
}

async function shotAerial(poiId, filename, weatherMode, dist = 105, camH = 48, lookH = 12) {
  await page.evaluate(({ poiId, dist, camH, lookH }) => {
    const app = window.__chimelongApp;
    app.ui.closeAllModals(); app.ui.closePoiDrawer();
    app.audio.stopNarration();
    const poi = app.poiMap.get(poiId);
    let dx = poi.x - poi.mx, dz = poi.z - poi.mz;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    app.player.setFlyMode(true);
    app.player.position.set(poi.mx + dx * dist, camH, poi.mz + dz * dist);
    app.player.yaw = Math.atan2(-(poi.mx - app.player.position.x), -(poi.mz - app.player.position.z));
    const horiz = Math.hypot(poi.mx - app.player.position.x, poi.mz - app.player.position.z);
    app.player.pitch = Math.atan2(lookH - camH, horiz);
  }, { poiId, dist, camH, lookH });
  if (weatherMode) await page.evaluate((w) => window.__chimelongApp.setWeather(w), weatherMode);
  await page.waitForTimeout(2200);
  const st = await page.evaluate(() => {
    const a = window.__chimelongApp; const r = a.renderer.info.render;
    return { calls: r.calls, tris: r.triangles };
  });
  report.perf[filename] = st;
  await page.screenshot({ path: `${OUT}/${filename}` });
  console.log(filename, 'aerial calls=', st.calls, 'tris=', st.tris);
}

await shotAerial('p_rocket', '03_rocket_aerial.png', 'sunny_day', 105, 42, 14);
await shotGround('p_rocket', '04_rocket_ground.png', 'sunny_day', 0.12);
await shotAerial('p_circus_coaster', '05_circus_coaster_aerial.png', 'sunny_day', 115, 46, 14);
await shotAerial('p_launch', '06_launch_coaster_aerial.png', 'partly', 95, 40, 12);
await shotAerial('c_main_hall', '07_circus_dome_aerial.png', 'partly', 120, 44, 20);
await shotGround('c_main_hall', '08_circus_dome_ground.png', 'partly', 0.14);
await shotAerial('h_panda', '09_panda_hotel_aerial.png', 'sunny_day', 135, 52, 26);
await shotAerial('h_chimelong', '10_chimelong_hotel_aerial.png', 'sunny_day', 155, 65, 15);
await shotAerial('s_train_station', '11_safari_train_aerial.png', 'sunny_day', 110, 58, 4);
await shotGround('s_train_station', '12_safari_train_ground.png', 'sunny_day', 0.06);
await shotAerial('s_tiger_hill', '13_tiger_mountain.png', 'sunny_day', 70, 38, 5);
await shotGround('s_panda_land', '14_panda_ground.png', 'sunny_day', 0.02);
await shotAerial('b_gate', '15_birds_gate.png', 'sunny_day', 90, 50, 8);
await shotAerial('b_flying_show', '16_birds_flying.png', 'sunny_day', 110, 55, 14);
await shotAerial('w_funnels', '17_water_funnels.png', 'partly', 125, 48, 12);

// Aerial panorama overview from S of main resort
await page.evaluate(() => {
  const a = window.__chimelongApp;
  a.player.setFlyMode(true);
  a.player.position.set(120, 430, 1450);
  a.player.yaw = 0.04;
  a.player.pitch = -0.46;
  a.setWeather('partly');
});
await page.waitForTimeout(2400);
await page.screenshot({ path: `${OUT}/18_resort_panorama.png` });

// Weather effects daytime
await shotAerial('p_carousel', '19_storm_daytime.png', 'storm', 55, 24, 6);
const rainState = await page.evaluate(() => { const w = window.__chimelongApp.weather; return { kind: w.getEffectiveKind(), curRain: +w.curRain.toFixed(2), visible: w.rainLines.visible }; });
report.checks.push({ name: 'storm_rain_daytime', pass: rainState.visible && rainState.curRain > 0.5, detail: rainState });

await shotAerial('p_carousel', '20_snow_daytime.png', 'snow', 55, 24, 6);
const snowState = await page.evaluate(() => ({ visible: window.__chimelongApp.weather.snowPoints.visible, curSnow: +window.__chimelongApp.weather.curSnow.toFixed(2) }));
report.checks.push({ name: 'snow_visible', pass: snowState.visible && snowState.curSnow > 0.3, detail: snowState });

await shotGround('p_carousel', '21_fog_ground.png', 'fog', 0.05);
const fogDensity = await page.evaluate(() => window.__chimelongApp.weather.scene.fog.density);
report.checks.push({ name: 'fog_density_high', pass: fogDensity > 0.002, detail: fogDensity });

await shotAerial('p_rocket', '22_sunset_rocket.png', 'sunset', 120, 50, 14);
await shotGround('p_carousel', '23_night_carousel.png', 'night', 0.08);

// Reset to live weather
await page.evaluate(() => window.__chimelongApp.weather.setMode('live'));
await page.waitForTimeout(2000);
await shotGround('c_main_hall', '24_live_weather_circus.png', 'live', 0.12);

// UI: Map modal & list click -> drawer clickable ABOVE map modal (z-index fix)
await page.click('.nav-chip[data-panel="map"]');
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/25_map_modal.png` });
const listCount = await page.locator('#poi-list-scroll .poi-list-item').count();
report.checks.push({ name: 'poi_list_count', pass: listCount > 40, detail: listCount });

await page.evaluate(() => window.__chimelongApp.ui.showPoiCard('p_rocket'));
await page.waitForTimeout(700);
const cardZ = await page.evaluate(() => {
  const drawer = document.getElementById('poi-drawer');
  const dz = Number(getComputedStyle(drawer).zIndex);
  const mz = Number(getComputedStyle(document.getElementById('map-modal')).zIndex);
  const img = document.getElementById('poi-photo-main');
  return { dz, mz, photoOk: img.complete && img.naturalWidth > 0 };
});
report.checks.push({ name: 'drawer_above_map_and_photo', pass: cardZ.dz > cardZ.mz && cardZ.photoOk, detail: cardZ });
await page.screenshot({ path: `${OUT}/26_poi_card_above_map.png` });

// Click narrate button directly (must not be intercepted)
await page.click('#btn-poi-narrate', { timeout: 10000 });
await page.waitForTimeout(1600);
const narr = await page.evaluate(() => {
  const a = window.__chimelongApp.audio;
  return { has: !!a.narrationAudio, playing: a.narrationAudio ? !a.narrationAudio.paused : false, t: a.narrationAudio ? a.narrationAudio.currentTime : 0, bar: !document.getElementById('narration-bar').classList.contains('hidden') };
});
report.checks.push({ name: 'narration_plays_audio', pass: narr.has && narr.playing && narr.bar, detail: narr });
await page.screenshot({ path: `${OUT}/27_narration_playing.png` });
await page.click('#btn-narration-stop');
await page.waitForTimeout(400);
const barHiddenAfterStop = await page.evaluate(() => document.getElementById('narration-bar').classList.contains('hidden'));
report.checks.push({ name: 'narration_stop_hides_bar', pass: barHiddenAfterStop, detail: barHiddenAfterStop });
await page.click('#poi-drawer-close');
await page.click('[data-close="map-modal"]');

// Navigation test near Paradise
await page.evaluate(() => { window.__chimelongApp.teleportPoi('p_gate_south', false); });
await page.evaluate(() => window.__chimelongApp.ui.showPoiCard('p_carousel'));
await page.click('#btn-poi-navigate');
await page.waitForTimeout(1600);
const nav = await page.evaluate(() => ({ target: window.__chimelongApp.ui.currentNavTarget, len: window.__chimelongApp.ui.currentNavPath.length, bar: !document.getElementById('nav-status-bar').classList.contains('hidden') }));
report.checks.push({ name: 'nav_route_generated', pass: !!nav.target && nav.len > 0 && nav.bar, detail: nav });
await page.screenshot({ path: `${OUT}/28_navigation_3d.png` });

// Height checker
await page.click('.nav-chip[data-panel="shows"]');
await page.waitForTimeout(400);
await page.click('#shows-subtabs [data-stab="height"]');
await page.waitForTimeout(300);
const cntAt = async (h) => {
  await page.evaluate((h) => { const s = document.getElementById('height-range'); s.value = h; s.dispatchEvent(new Event('input')); }, h);
  await page.waitForTimeout(150);
  return page.locator('#height-results .hm-col').first().locator('.hm-item').count();
};
const c09 = await cntAt(0.9), c14 = await cntAt(1.4);
report.checks.push({ name: 'height_filter_counts', pass: c09 > 3 && c14 > c09, detail: { c09, c14 } });
await page.screenshot({ path: `${OUT}/29_height_checker.png` });
await page.click('[data-close="shows-modal"]');

// Weather modal & live fetch UI check
await page.click('#weather-chip');
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}/30_weather_modal.png` });
await page.click('[data-close="weather-modal"]');

// Routes modal start
await page.click('.nav-chip[data-panel="routes"]');
await page.waitForTimeout(400);
await page.locator('.route-card [data-act="start"]').first().click();
await page.waitForTimeout(1400);
const rnav = await page.evaluate(() => ({ target: window.__chimelongApp.ui.currentNavTarget, pos: [Math.round(window.__chimelongApp.player.position.x), Math.round(window.__chimelongApp.player.position.z)] }));
report.checks.push({ name: 'route_start_teleports_and_navigates', pass: !!rnav.target, detail: rnav });
await page.screenshot({ path: `${OUT}/31_route_started.png` });

// Performance draw call summary & FPS
const maxCalls = Math.max(...Object.values(report.perf).map(x => x.calls));
report.checks.push({ name: 'draw_calls_reasonable', pass: maxCalls < 2000, detail: { maxCalls } });
const fpsInfo = await page.evaluate(async () => {
  let f = 0; const t0 = performance.now();
  await new Promise((res) => { const s = () => { f++; if (performance.now() - t0 < 2000) requestAnimationFrame(s); else res(); }; requestAnimationFrame(s); });
  return { fps: Math.round(f / ((performance.now() - t0) / 1000)) };
});
report.perf.fpsHeadless = fpsInfo;
report.checks.push({ name: 'fps_smooth', pass: fpsInfo.fps >= 30, detail: fpsInfo });

} catch (e) {
  report.fatalError = e.message;
  console.log('E2E EXCEPTION:', e.message);
}
const maxCalls = Math.max(...Object.values(report.perf).map(x => (x && x.calls) || 0));
fs.writeFileSync('research/e2e_report_v2.json', JSON.stringify(report, null, 2));
console.log('=== SUMMARY ===');
if (report.fatalError) console.log('Fatal:', report.fatalError);
console.log('Console/Page errors:', report.errors.length, report.errors.slice(0, 6));
report.checks.forEach(c => console.log(c.pass ? 'PASS' : 'FAIL', c.name, JSON.stringify(c.detail)));
console.log('Max draw calls:', maxCalls, 'Headless FPS:', report.perf.fpsHeadless);
await browser.close();
process.exit(!report.fatalError && report.errors.length === 0 && report.checks.every(c => c.pass) ? 0 : 2);
