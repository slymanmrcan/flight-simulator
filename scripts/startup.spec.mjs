import { expect, test } from '@playwright/test';

test('WebGL 2 yoksa açılışta açıklama ve yeniden deneme bağlantısı görünür', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : getContext.call(this, type, ...args);
    };
  });
  await page.goto('/');
  await expect(page.locator('#startup')).toContainText('WebGL 2');
  await expect(page.getByRole('link', { name: 'Tekrar dene' })).toBeVisible();
  await expect(page.getByRole('progressbar')).toBeHidden();
  await expect(page.locator('.hud')).toBeHidden();
  expect(errors).toEqual([]);
});

test('Arazi yüklenemezse yeniden deneme piste ve uçuş seçimine ulaştırır', async ({ page }) => {
  await page.route('**/terrain.worker.ts*', (route) => route.abort(), { times: 1 });
  await page.goto('/');
  await expect(page.locator('#startup')).toContainText('Uçuş yüklenemedi');
  await page.getByRole('link', { name: 'Tekrar dene' }).click();
  await expect(page.locator('#panel-title')).toHaveText('Nereden başlayalım?');
  await expect(page.locator('#startup')).toBeHidden();
  await page.getByRole('button', { name: /Toros ST/ }).click();
  await page.getByRole('button', { name: /Kıyı turu/ }).click();
  await expect(page.locator('#registration')).toHaveText('TC-TOR');
  await expect(page.locator('#alt')).toHaveText(/^2\d{3}$/);
  await expect(page.locator('#quick-flight')).toBeHidden();
});

test('Görüntü geri gelene kadar uçuş ve ses durur, pilot onayıyla devam eder', async ({ page }) => {
  await page.goto('/#pist');
  await page.getByRole('button', { name: 'Uçak ve rota' }).click();
  await page.getByRole('button', { name: /Kıyı turu/ }).click();
  await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 0.5);
  const lost = await page.evaluate(() => {
    const gl = window.__ALTITUDE__.engine.renderer.getContext();
    const ext = gl.getExtension('WEBGL_lose_context');
    if (!ext) return false;
    window.restoreGraphics = () => ext.restoreContext();
    ext.loseContext();
    return true;
  });
  test.skip(!lost, 'WEBGL_lose_context gerektirir');
  await expect(page.locator('#startup')).toContainText('Görüntü kesildi');
  const elapsed = () => page.evaluate(() => window.__ALTITUDE__.sim.stats.simTime);
  const frozen = await elapsed();
  await page.keyboard.press('p');
  await expect
    .poll(() => page.evaluate(() => window.__ALTITUDE__.audio.context?.state))
    .toBe('suspended');
  await page.evaluate(() => window.restoreGraphics());
  await expect(page.locator('#startup')).toBeHidden();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await elapsed()).toBe(frozen);
  await page.getByRole('button', { name: 'Devam et' }).click();
  await expect.poll(elapsed).toBeGreaterThan(frozen);
  await expect(page.locator('#alt')).toHaveText(/^2\d{3}$/);
  expect(
    await page.evaluate(() => window.__ALTITUDE__.engine.renderer.info.render.calls),
  ).toBeGreaterThan(0);
});
