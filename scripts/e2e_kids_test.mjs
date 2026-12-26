import { chromium } from 'playwright-core';
import fs from 'fs';

const OUT = 'research/screenshots_kids';
fs.mkdirSync(OUT, { recursive: true });
const report = { errors: [], checks: [] };

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required']
});

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', e => { report.errors.push('PAGEERROR: ' + e.message); console.log('PAGEERR', e.message); });
  page.on('console', m => { if (m.type() === 'error') { report.errors.push('CONSOLE: ' + m.text()); console.log('CONSOLE ERR', m.text()); } });

  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__chimelongApp && window.__chimelongApp.kidsFestUI && !document.getElementById('welcome-screen').classList.contains('hidden'), { timeout: 90000 });
  await page.evaluate(() => { localStorage.removeItem('chimelong_badges_v1'); window.__chimelongApp.kidsFestUI.unlocked.clear(); window.__chimelongApp.startTour('metro', false); });
  await page.waitForTimeout(1200);

  // 1. HQ Panda close-up
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.weather.setMode('sunny_day');
    const p = a.poiMap.get('s_panda_land');
    a.player.setFlyMode(true);
    a.player.position.set(p.mx + 2, 5.0, p.mz + 1);
    a.player.yaw = Math.PI;
    a.player.pitch = -0.18;
    a.ui.closeAllModals(); a.audio.stopNarration();
  });
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${OUT}/01_hq_panda_closeup.png` });

  // 2. Coaster station signboard & riders aerial
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.weather.setMode('sunny_day');
    const p = a.poiMap.get('p_rocket');
    a.player.setFlyMode(true);
    a.player.position.set(p.mx - 65, 30, p.mz + 85);
    a.player.yaw = Math.atan2(65, -85);
    a.player.pitch = -0.2;
  });
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${OUT}/02_coaster_station_riders.png` });

  // 3. Giraffe detail
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    const p = a.poiMap.get('s_giraffe');
    a.player.setFlyMode(true);
    a.player.position.set(p.mx - 4, 4.5, p.mz + 12);
    a.player.yaw = Math.PI + 0.25;
    a.player.pitch = 0.06;
  });
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${OUT}/03_giraffe_savanna_detail.png` });

  // 4. Ground view: smooth trees + pavers + visitors
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.weather.setMode('sunny_day');
    a.player.setFlyMode(false);
    a.player.teleport(690, 240, 750, 180);
    a.player.pitch = 0.05;
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/04_visitors_smooth_trees_pavers.png` });

  // 5. CNY lanterns & zodiac goat at night + Bloom
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.springFest.setEnabled(true);
    a.weather.setTimeHour(20.4);
    const g = a.springFest.goatStatues[1] || a.springFest.goatStatues[0];
    if (g) {
      const gp = g.position;
      a.player.setFlyMode(true);
      a.player.position.set(gp.x + 16, 8, gp.z + 24);
      a.player.yaw = Math.atan2(-(gp.x - a.player.position.x), -(gp.z - a.player.position.z));
      a.player.pitch = 0.05;
    }
  });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${OUT}/05_cny_goat_lanterns_night.png` });
  const festOn = await page.evaluate(() => window.__chimelongApp.springFest.enabled && window.__chimelongApp.springFest.group.visible);
  report.checks.push({ name: 'cny_decor_enabled', pass: festOn, detail: festOn });

  // 6. Fireworks show
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.player.pitch = 0.42;
    a.springFest.startFireworks(18);
  });
  await page.waitForTimeout(3200);
  const fwCount = await page.evaluate(() => window.__chimelongApp.springFest.sparks.length);
  report.checks.push({ name: 'fireworks_particles_active', pass: fwCount > 150, detail: fwCount });
  await page.screenshot({ path: `${OUT}/06_cny_fireworks.png` });

  // 7. Kid mode narration plays kid MP3
  await page.evaluate(() => {
    const a = window.__chimelongApp;
    a.audio.toggleKidMode(true);
    const poi = a.poiMap.get('s_panda_land');
    a.ui.showPoiCard(poi.id);
    a.audio.playNarration(poi);
  });
  await page.waitForTimeout(1500);
  const kidPlay = await page.evaluate(() => {
    const au = window.__chimelongApp.audio;
    return { kidMode: au.kidMode, src: au.narrationAudio ? au.narrationAudio.src : '', playing: au.narrationAudio ? !au.narrationAudio.paused : false };
  });
  report.checks.push({ name: 'kid_tts_plays_kid_mp3', pass: kidPlay.kidMode && kidPlay.src.includes('kid_panda.mp3') && kidPlay.playing, detail: kidPlay });

  await page.evaluate(() => { window.__chimelongApp.kidsFestUI.openModal('story'); window.__chimelongApp.audio.stopNarration(); });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/07_kids_story_modal.png` });

  // 8. Badge unlock & certificate download
  await page.evaluate(() => { window.__chimelongApp.kidsFestUI.closeModal(); window.__chimelongApp.player.setFlyMode(false); window.__chimelongApp.teleportPoi('s_train_station', false); });
  await page.waitForTimeout(1200);
  const unlockedCount = await page.evaluate(() => window.__chimelongApp.kidsFestUI.unlocked.size);
  report.checks.push({ name: 'badge_auto_unlocked_near_poi', pass: unlockedCount >= 1, detail: unlockedCount });

  await page.evaluate(() => {
    const k = window.__chimelongApp.kidsFestUI;
    k.unlocked.add('b_panda'); k.unlocked.add('b_horse');
    k.kidName = '乐乐';
    k.openModal('badges');
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/08_badges_grid.png` });
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.click('#btn-gen-cert')
  ]);
  const dlPath = `${OUT}/cert_test.png`;
  await download.saveAs(dlPath);
  const certSize = fs.statSync(dlPath).size;
  report.checks.push({ name: 'certificate_png_downloaded', pass: certSize > 40000, detail: { file: download.suggestedFilename(), sizeKB: Math.round(certSize / 1024) } });

  // 9. CNY 2027 guide tab & checklist persistence
  await page.evaluate(() => { window.__chimelongApp.kidsFestUI.closeModal(); window.__chimelongApp.ui.openModal('info-modal'); window.__chimelongApp.ui._renderInfoTab('cny2027'); });
  await page.waitForTimeout(500);
  await page.locator('.cny-chk').nth(0).check();
  const chkSaved = await page.evaluate(() => JSON.parse(localStorage.getItem('cny_checklist_v1') || '[]'));
  report.checks.push({ name: 'cny_checklist_saved', pass: chkSaved.includes(0), detail: chkSaved });
  await page.screenshot({ path: `${OUT}/09_cny_2027_guide.png` });

  // 10. Night bloom FPS test
  await page.evaluate(() => { window.__chimelongApp.ui.closeAllModals(); window.__chimelongApp.weather.setMode('night'); window.__chimelongApp.springFest.startFireworks(3); });
  await page.waitForTimeout(1500);
  const fpsNight = await page.evaluate(async () => {
    let n = 0; const t0 = performance.now();
    await new Promise(r => { const s = () => { n++; if (performance.now() - t0 < 1800) requestAnimationFrame(s); else r(); }; requestAnimationFrame(s); });
    return Math.round(n / ((performance.now() - t0) / 1000));
  });
  report.checks.push({ name: 'night_bloom_fps_smooth', pass: fpsNight >= 30, detail: fpsNight });
  report.checks.push({ name: 'zero_console_or_page_errors', pass: report.errors.length === 0, detail: report.errors.slice(0, 5) });
} catch (e) {
  report.fatal = e.message;
  console.log('FATAL:', e.message);
} finally {
  fs.writeFileSync('research/e2e_kids_report.json', JSON.stringify(report, null, 2));
  await browser.close().catch(() => {});
}
console.log('=== KIDS UPGRADE E2E SUMMARY ===');
report.checks.forEach(c => console.log(c.pass ? 'PASS' : 'FAIL', c.name, JSON.stringify(c.detail)));
process.exit(!report.fatal && report.checks.length > 0 && report.checks.every(c => c.pass) ? 0 : 2);
