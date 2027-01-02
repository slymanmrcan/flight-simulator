import { expect, test } from '@playwright/test';

const state = (page) => page.evaluate(() => window.__ALTITUDE__.sim.getPhysicsState());
const plane = (page, registration) =>
  page.evaluate((r) => !!window.__ALTITUDE__.engine.scene.getObjectByName(r), registration);

test('Ana menü canlı aprondan başlar, uçağı değiştirir ve uçuştan geri dönülür', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  const menu = page.getByRole('dialog', { name: 'Nereden başlayalım?' });
  await expect(menu).toBeVisible();
  await expect(page.locator('#ias')).toBeHidden();
  await expect(page.locator('#minimap')).toBeHidden();
  // The picture moves while the parked flight stands still.
  const view = () => page.evaluate(() => window.__ALTITUDE__.engine.camera.position.toArray());
  const first = await view();
  await expect.poll(view).not.toEqual(first);
  expect((await state(page)).rpm).toBe(0);
  // Flight keys must not start anything behind the menu.
  for (const key of ['w', 'i', 'p', 'r', 't', 'Escape']) await page.keyboard.press(key);
  await expect(menu).toBeVisible();

  // Only the last of several quick choices may end up on the apron.
  await page.getByRole('button', { name: /Poyraz S/ }).click();
  await page.getByRole('button', { name: /Toros ST/ }).click();
  await expect.poll(() => plane(page, 'TC-TOR')).toBe(true);
  await page.waitForTimeout(700);
  expect(await plane(page, 'TC-TOR')).toBe(true);
  expect(await plane(page, 'TC-POY')).toBe(false);

  await menu.getByRole('button', { name: 'Kontroller' }).click();
  await expect(page.locator('#panel-title')).toHaveText('Kontroller');
  await page.keyboard.press('Escape');
  await expect(menu).toBeVisible();

  await page.getByRole('button', { name: 'Pistten başla' }).click();
  await expect(menu).toBeHidden();
  await expect(page.locator('#registration')).toHaveText('TC-TOR');
  await expect(page.locator('#rpm')).toHaveText(/^[6-8]\d{2}$/);
  expect((await state(page)).groundSurface).toBe('asphalt');
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Ana menü' }).click();
  await expect(menu).toBeVisible();
  // Choose and leave at once, before the new aircraft is ready.
  await page.getByRole('button', { name: /Şimşek X/ }).click();
  await page.getByRole('button', { name: /Kıyı turu/ }).click();
  await expect(page.locator('#registration')).toHaveText('TC-SMX');
  await expect(page.locator('#alt')).toHaveText(/^2\d{3}$/);
  expect(await plane(page, 'TC-TOR')).toBe(false);
  expect(errors).toEqual([]);
});

test('Ayarlar uygulanır ve sayfa yenilenince korunur', async ({ page }) => {
  await page.goto('/#pist');
  await expect(page.locator('#cue')).toContainText('Tam gaz');
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Ayarlar' }).click();
  const toggle = (name) => page.getByRole('switch', { name });
  for (const name of ['Yardımlı uçuş', 'Mini harita', 'Uçuş ipuçları', 'Tasarruf modu'])
    await toggle(name).click();
  // Power saving overrides the chosen level, but does not forget it.
  const quality = page.locator('#quality');
  await expect(quality).toBeDisabled();
  await toggle('Tasarruf modu').click();
  await quality.selectOption('high');
  await toggle('Tasarruf modu').click();
  await page.locator('#fov').fill('58');
  await page.locator('#sound-volume').fill('20');
  // Back to the pause screen first, then to the flight.
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel-title')).toHaveText('Uçuş duraklatıldı');
  await page.getByRole('button', { name: 'Devam et' }).click();
  const applied = async () => {
    await expect(page.locator('#mode')).toHaveText('Gerçekçi');
    await expect(page.locator('#minimap')).toBeHidden();
    await expect(page.locator('#cue')).toBeHidden();
    await expect.poll(() => page.evaluate(() => window.__ALTITUDE__.engine.camera.fov)).toBe(58);
  };
  await applied();
  await page.reload();
  await applied();
  await page.keyboard.press('p');
  await expect(toggle('Tasarruf modu')).toBeChecked();
  await expect(page.locator('#sound-volume')).toHaveValue('20');
  await expect(quality).toHaveValue('high');
  // Warnings stay on even without hints.
  await page.keyboard.press('p');
  await page.keyboard.press('i');
  await expect(page.locator('#cue')).toContainText('Motor durdu');
});

test('Otomatik kalite yavaşlayan uçuşta çözünürlüğü düşürür, seçilen düzey sabit kalır', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
  const choose = async (level) => {
    await page.keyboard.press('p');
    await page.getByRole('button', { name: 'Ayarlar' }).click();
    await page.locator('#quality').selectOption(level);
    const text = await page.locator('#quality-now').textContent();
    await page.keyboard.press('Escape');
    await page.keyboard.press('p');
    return text;
  };
  const width = () => page.locator('#app canvas').evaluate((c) => c.width);
  await page.keyboard.press('p');
  await page.locator('[data-action=bay]').click();
  expect(await choose('auto')).toBe('Şu an Orta');
  const full = await width();
  // Hold every frame back until the picture is two steps smaller, like a slow graphics card.
  await page.evaluate(() => {
    const { engine, adaptive } = window.__ALTITUDE__;
    window.slow = () => adaptive.step < 2;
    engine.onUpdate(() => {
      const end = performance.now() + 30;
      while (window.slow() && performance.now() < end);
    });
  });
  await expect.poll(width, { timeout: 15_000 }).toBeLessThan(full * 0.72);
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Ayarlar' }).click();
  await expect(page.locator('#quality-now')).toHaveText('Şu an Orta · %70 çözünürlük');
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  // A level picked by hand does not move, however slow the flight gets.
  await page.evaluate(() => (window.slow = () => true));
  expect(await choose('medium')).toBe('');
  await page.waitForTimeout(6000);
  expect(await width()).toBe(full);
  expect(errors).toEqual([]);
});

test('Gamepad menüde gezer, uçağı kaldırır ve kopunca uçuşu duraklatır', async ({ page }) => {
  await page.addInitScript(() => {
    const pad = {
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    window.pad = pad;
    window.press = (i, value = 1) => {
      pad.buttons[i].pressed = value > 0;
      pad.buttons[i].value = value;
    };
    navigator.getGamepads = () => (pad.connected ? [pad] : []);
  });
  const tap = async (button) => {
    await page.evaluate((i) => window.press(i), button);
    await page.waitForTimeout(60);
    await page.evaluate((i) => window.press(i, 0), button);
    await page.waitForTimeout(60);
  };
  await page.goto('/');
  await expect(page.locator('#panel-title')).toHaveText('Nereden başlayalım?');
  const focus = () => page.evaluate(() => document.activeElement.textContent.trim());
  await tap(13);
  expect(await focus()).toBe('Pistten başla');
  // Up to the aircraft, one to the right, choose it, and back down to the start button.
  for (let i = 0; i < 8 && !(await focus()).startsWith('C172'); i++) await tap(12);
  await tap(15);
  expect(await focus()).toMatch(/^Poyraz S/);
  await tap(0);
  await expect.poll(() => plane(page, 'TC-POY')).toBe(true);
  for (let i = 0; i < 8 && (await focus()) !== 'Pistten başla'; i++) await tap(13);
  expect(await focus()).toBe('Pistten başla');
  await page.evaluate(() => window.press(0));
  await expect(page.locator('#panel-title')).toBeHidden();
  // A is still down from the menu and must not hold the brake.
  await page.waitForTimeout(400);
  expect((await state(page)).brakes).toBeLessThan(0.05);
  await page.evaluate(() => window.press(0, 0));
  await expect(page.locator('#cue')).toContainText('RT');

  await page.evaluate(() => window.press(7));
  await expect(page.locator('#throttle')).toHaveText('100', { timeout: 10000 });
  await page.evaluate(() => window.press(7, 0));
  await page.waitForFunction(() => Number(document.querySelector('#ias').textContent) >= 56, null, {
    timeout: 45000,
  });
  await page.evaluate(() => (window.pad.axes[1] = 1));
  await page.waitForFunction(() => window.__ALTITUDE__.sim.getPhysicsState().altitudeAGL > 8);
  await page.evaluate(() => (window.pad.axes[1] = 0));
  await page.evaluate(() => (window.pad.axes[0] = 1));
  await page.waitForFunction(() => window.__ALTITUDE__.sim.getPhysicsState().roll > 0.1);
  await page.evaluate(() => (window.pad.axes[0] = 0));

  await tap(8);
  await expect(page.locator('#chart')).toBeVisible();
  await tap(1);
  await expect(page.locator('#chart')).toBeHidden();
  await page.evaluate(() => (window.pad.connected = false));
  await expect(page.locator('#panel-title')).toHaveText('Uçuş duraklatıldı');
});
