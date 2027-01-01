// Run after npm run build and npm run preview -- --host 127.0.0.1
import { chromium, expect } from '@playwright/test';
import config from '../playwright.config.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const browser = await chromium.launch(config.use.launchOptions);
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
  });
  const errors = [];
  context.on('weberror', (e) => errors.push(e.error().message));
  context.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const first = await context.newPage();
  await first.goto(url + '#pist');
  await expect(first.locator('#rotate')).toBeVisible();
  await first.screenshot({ path: 'screenshots/phone-portrait.png', scale: 'css' });
  await first.setViewportSize({ width: 844, height: 390 });
  await expect(first.locator('#rpm')).toHaveText(/^[6-8]\d{2}$/);
  await first.locator('[data-action=pause]').tap();
  await expect(first.locator('#offline')).toHaveText('Çevrimdışı uçuş hazır');
  const files = await first.evaluate(async () => {
    const key = (await caches.keys()).find((name) => name.startsWith('altitude-static-'));
    return (await (await caches.open(key)).keys()).map((r) => new URL(r.url).pathname);
  });
  console.log('Önbellek', files);
  expect(files.some((p) => p.endsWith('.wasm'))).toBe(true);
  expect(files.some((p) => p.includes('terrain.worker'))).toBe(true);
  expect(files.some((p) => /\/coast-.*\.webp$/.test(p))).toBe(true);
  expect(files.some((p) => p.endsWith('.map'))).toBe(false);
  for (const id of ['c172', 'poyraz', 'toros', 'simsek']) {
    expect(files.some((p) => p.endsWith('/aircraft/' + id + '.webp'))).toBe(true);
  }
  await first.close();
  await context.setOffline(true);
  const page = await context.newPage();
  await page.setViewportSize({ width: 844, height: 390 });
  const offline = [];
  page.on('response', (r) => offline.push([r.url(), r.fromServiceWorker()]));
  await page.goto(url + '#pist');
  await expect(page.locator('#rpm')).toHaveText(/^[6-8]\d{2}$/);
  await expect(page.locator('#stick')).toBeVisible();
  await page.waitForTimeout(1250);
  await page.screenshot({ path: 'screenshots/phone-runway.png', scale: 'css' });
  await page.getByRole('button', { name: 'Uçak ve rota' }).tap();
  await expect(page.locator('#hangar')).toBeVisible();
  await page.getByRole('button', { name: 'Devam et' }).tap();
  const sound = page.locator('#sound-toggle');
  await sound.tap();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.tap();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#camera').tap();
  await expect(page.locator('.hud.cockpit #stick')).toBeVisible();
  await expect(page.locator('#ias')).toBeVisible();
  await page.screenshot({ path: 'screenshots/phone-cockpit.png', scale: 'css' });
  for (let i = 0; i < 4; i++) await page.locator('#camera').tap();
  await expect(page.locator('.hud.cockpit')).toHaveCount(0);
  await page.locator('#quick-slalom').tap();
  await expect(page.locator('#gate-number')).toHaveText('Halka 1/8');
  await expect(page.locator('#lever')).toHaveValue('75');
  await page.screenshot({ path: 'screenshots/phone-slalom.png', scale: 'css' });
  await expect(page.locator('#gate-progress .hit')).toHaveCount(1, { timeout: 15000 });
  await page.locator('[data-action=pause]').tap();
  await expect(page.getByRole('switch')).toBeChecked();
  const volume = await page.locator('#sound-volume').boundingBox();
  await page.touchscreen.tap(volume.x + volume.width / 2, volume.y + volume.height / 2);
  await expect(page.locator('#sound-level')).toHaveText(/%5[01]|%49/);
  await page.locator('#weather').selectOption('rain');
  const lamps = page.locator('#landing-lights');
  await lamps.tap();
  await expect(lamps).toHaveAttribute('aria-pressed', 'false');
  await lamps.tap();
  await expect(lamps).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#offline')).toHaveText('Çevrimdışı uçuş hazır');
  await expect(page.locator('#recent-fps')).toHaveText(/Son ölçüm \d+ FPS/);
  await page.screenshot({ path: 'screenshots/phone-menu.png', scale: 'css' });
  await page.locator('[data-aircraft=poyraz]').tap();
  await page.locator('[data-action=bay]').tap();
  await expect(page.locator('#course')).toBeHidden();
  await expect(page.locator('#registration')).toHaveText('TC-POY');
  await expect(page.locator('#wind-reading')).toHaveText(/3\d\d° · \d+ kt/);
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#alt')).toHaveText(/^2\d{3}$/);
  await expect(page.locator('#lever')).toHaveValue('75');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'screenshots/phone-coast.png', scale: 'css' });
  await page.setViewportSize({ width: 568, height: 320 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: 'screenshots/phone-small.png', scale: 'css' });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#rotate')).toBeVisible();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('#weather')).toHaveValue('rain');
  await page.locator('#weather').selectOption('scattered');
  await page.locator('[data-aircraft=simsek]').tap();
  await page.locator('[data-action=bay]').tap();
  await expect(page.locator('#registration')).toHaveText('TC-SMX');
  await expect(page.locator('#lever')).toHaveValue('100');
  const cdp = await context.newCDPSession(page);
  const acroStick = await page.locator('#stick').boundingBox();
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: acroStick.x + acroStick.width * 0.9, y: acroStick.y + acroStick.height / 2, id: 1 },
    ],
  });
  await expect(page.locator('#cue')).toContainText('Sağ tono');
  await page.waitForTimeout(650);
  await page.screenshot({ path: 'screenshots/phone-simsek.png', scale: 'css' });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('#cue')).toContainText('Kolu tut');
  await page.locator('[data-action=pause]').tap();
  await page.locator('[data-aircraft=toros]').tap();
  await page.locator('[data-action=reset]').tap();
  await expect(page.locator('#registration')).toHaveText('TC-TOR');
  await expect(page.locator('#cue')).toContainText('50 kt');
  await expect(page.locator('#ias')).toHaveText('0');
  await page.locator('#flap-down').tap();
  await expect(page.locator('#flaps')).toHaveText('10');
  await page.locator('#flap-up').tap();
  await expect(page.locator('#flaps')).toHaveText('0');
  const lever = await page.locator('#lever').boundingBox();
  await page.touchscreen.tap(lever.x + lever.width / 2, lever.y + 2);
  await expect(page.locator('#throttle')).toHaveText('100');
  await expect
    .poll(async () => Number(await page.locator('#ias').textContent()), { timeout: 8000 })
    .toBeGreaterThan(2);
  const stick = await page.locator('#stick').boundingBox();
  await page.waitForFunction(() => Number(document.querySelector('#ias').textContent) >= 50, null, {
    timeout: 40000,
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: stick.x + stick.width / 2, y: stick.y + stick.height * 0.9, id: 1 }],
  });
  const altitude = async () => Number(await page.locator('#alt').textContent());
  const ground = await altitude();
  await expect.poll(altitude, { timeout: 12000 }).toBeGreaterThan(ground + 12);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(altitude, { timeout: 12000 }).toBeGreaterThan(ground + 55);
  await page.screenshot({ path: 'screenshots/phone-climb.png', scale: 'css' });
  console.log(
    'Çevrimdışı açılış ve dokunmatik kalkış geçti.',
    ground,
    '→',
    await altitude(),
    'ft',
    offline,
  );
  expect(offline.some(([u, sw]) => sw && u.endsWith('.wasm'))).toBe(true);
  expect(offline.every(([, sw]) => sw)).toBe(true);
  expect(errors).toEqual([]);
} finally {
  await browser.close();
}
