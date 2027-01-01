import { expect, test } from '@playwright/test';

test('Hava seçimi rüzgârı, yağmuru ve ışığı değiştirir, duraklatma yağmuru dondurur', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.4);
  const select = page.getByLabel('Hava durumu');
  const snapshot = () =>
    page.evaluate(() => {
      const { world, sim, airfieldEnv } = window.__ALTITUDE__;
      const { weather, rain, time } = world;
      const s = sim.getPhysicsState();
      return {
        preset: weather.preset,
        wind: weather.wind,
        applied: airfieldEnv.windAt(s.position),
        turbulence: weather.turbulence,
        rain: rain.root.visible,
        beads: rain.root.children[1].visible,
        drift: rain.root.children[0].material.uniforms.drift.value.toArray(),
        fog: time.fog.density,
        sun: time.sun.intensity,
        simTime: sim.stats.simTime,
        crashed: s.crashed,
      };
    });
  const press = (key) => page.keyboard.press(key);
  await press('p');
  await expect(select).toHaveValue('scattered');
  await select.selectOption('clear');
  const clear = await snapshot();
  await select.selectOption('overcast');
  const grey = await snapshot();
  expect(grey.sun).toBeLessThan(clear.sun);
  expect(grey.fog).toBeGreaterThan(clear.fog);
  expect(grey.rain).toBe(false);
  await select.selectOption('rain');
  await page.locator('[data-action=bay]').click();
  await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 1);
  const exterior = await snapshot();
  expect(exterior.rain).toBe(true);
  expect(exterior.beads).toBe(false);
  expect(exterior.wind).toEqual(exterior.applied);
  expect(exterior.turbulence).toBeGreaterThan(0);
  await expect(page.locator('#wind-reading')).toHaveText(/3\d\d° · \d+ kt/);
  await press('c');
  await expect.poll(async () => (await snapshot()).beads).toBe(true);
  await press('p');
  const paused = await snapshot();
  expect(paused.drift).not.toEqual(exterior.drift);
  await page.waitForTimeout(200);
  expect(await snapshot()).toEqual(paused);
  await expect(select).toHaveValue('rain');
  // Native typeahead for “Rüzgârlı dağ” must not trigger the runway reset shortcut.
  await select.press('r');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(select).toHaveValue('mountain');
  expect(await snapshot()).toMatchObject({ preset: 'mountain', simTime: paused.simTime });
  await page.locator('[data-action=ridge]').click();
  await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 1);
  const windy = await snapshot();
  expect(windy.rain).toBe(false);
  expect(windy.wind.x).toBeGreaterThan(4);
  expect(windy.wind).toEqual(windy.applied);
  expect(windy.crashed).toBe(false);
  await press('r');
  await press('p');
  await expect(select).toHaveValue('mountain');
  await select.selectOption('scattered');
  await page.locator('[data-action=resume]').click();
  await expect(page.locator('#wind')).toBeHidden();
  expect((await snapshot()).applied).toEqual({ x: 0, y: 0, z: 0 });
  expect(errors).toEqual([]);
});
