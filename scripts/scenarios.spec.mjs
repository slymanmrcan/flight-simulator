import { expect, test } from '@playwright/test';
import { createCircuitPilot } from './circuitPilot.mjs';

// Like flight.spec.mjs: read the dev-only telemetry, fly with real keyboard events only.
const KT = 1.9438444924406;
const DEG = 180 / Math.PI;
const state = (page) => page.evaluate(() => window.__ALTITUDE__.sim.getPhysicsState());
const until = (page, condition, timeout = 30000) =>
  page.waitForFunction(
    (source) => new Function('s', 'return ' + source)(window.__ALTITUDE__.sim.getPhysicsState()),
    condition,
    { timeout },
  );

let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && errors.push([r.status(), r.url()]));
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.3);
});
test.afterEach(() => expect(errors).toEqual([]));

async function tour(page, id) {
  await page.keyboard.press('p');
  await page.locator(`[data-action=${id}]`).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 0.5);
}

test('Tam meydan turu — kalkış, dört dönüş, son yaklaşma, iniş ve duruş', async ({ page }) => {
  test.setTimeout(420_000);
  const pilot = createCircuitPilot();
  const legs = [];
  const warnings = new Set();
  let held = [];
  let s;
  for (;;) {
    const now = await page.evaluate(() => {
      const { sim } = window.__ALTITUDE__;
      const cue = document.querySelector('#cue');
      return {
        s: sim.getPhysicsState(),
        time: sim.stats.simTime,
        warning: !cue.hidden && /danger|caution/.test(cue.className) ? cue.textContent : '',
      };
    });
    s = now.s;
    if (now.warning) warnings.add(now.warning);
    const next = pilot(s, now.time);
    if (legs.at(-1)?.name !== next.name) legs.push({ name: next.name, time: Math.round(now.time) });
    for (const key of held) if (!next.held.includes(key)) await page.keyboard.up(key);
    for (const key of next.held) if (!held.includes(key)) await page.keyboard.down(key);
    held = next.held;
    if (s.crashed || now.time > 360 || (next.name === 'landed' && s.ias < 0.3)) break;
    await page.waitForTimeout(40);
  }
  for (const key of held) await page.keyboard.up(key);
  console.log('Meydan turu', legs, {
    x: Math.round(s.position.x),
    z: Math.round(s.position.z),
  });
  expect(legs.map(({ name }) => name)).toEqual([
    'takeoff',
    'crosswind',
    'downwind',
    'base',
    'final',
    'landed',
  ]);
  expect(s.crashReason).toBeNull();
  expect(s.hardLanding).toBe(false);
  expect(s.onGround).toBe(true);
  expect(s.groundSurface).toBe('asphalt');
  expect(Math.abs(s.position.x)).toBeLessThan(10);
  expect(s.position.z).toBeGreaterThan(-1500);
  // A normal circuit must not raise a single warning, low altitude on final included.
  expect([...warnings]).toEqual([]);
});

test('Sola ve sağa dönüş, bırakınca düz uçuş', async ({ page }) => {
  await tour(page, 'bay');
  const keys = page.keyboard;
  for (const [key, side] of [
    ['ArrowLeft', -1],
    ['ArrowRight', 1],
  ]) {
    const before = await state(page);
    await keys.down(key);
    await until(page, `s.roll * ${side} > 0.5`);
    await page.waitForTimeout(3000);
    await keys.up(key);
    await until(page, 'Math.abs(s.roll) < 0.035');
    const after = await state(page);
    const turned = Math.sin(after.heading - before.heading) * side;
    expect(turned).toBeGreaterThan(0.3);
    expect(Math.abs(after.altitudeMSL - before.altitudeMSL)).toBeLessThan(40);
    expect(after.stalling).toBe(false);
  }
});

test('Göstergeler tırmanışta, dönüşte ve alçalışta uçuş verisini gösterir', async ({ page }) => {
  await tour(page, 'bay');
  const keys = page.keyboard;
  const check = async (name) => {
    const { s, hud } = await page.evaluate(() => {
      const read = (id) => document.getElementById(id).textContent;
      const ids = ['ias', 'alt', 'vs', 'hdg', 'throttle', 'rpm', 'flaps', 'fuel'];
      return {
        s: window.__ALTITUDE__.sim.getPhysicsState(),
        hud: Object.fromEntries(ids.map((id) => [id, parseFloat(read(id))])),
      };
    });
    // The display may trail the physics by two or three frames.
    const near = (id, value, tolerance) =>
      expect(Math.abs(hud[id] - value), `${name} · ${id} ${hud[id]} / ${value}`).toBeLessThan(
        tolerance,
      );
    near('ias', s.ias * KT, 1.5);
    near('alt', s.altitudeMSL * 3.28084, 6);
    near('vs', s.verticalSpeed * 196.85, 90);
    const turn = (hud.hdg - s.heading * DEG) / DEG;
    expect(Math.abs(Math.sin(turn)) * DEG, name + ' · hdg').toBeLessThan(2.5);
    near('throttle', s.throttle * 100, 3);
    near('rpm', s.rpm, 40);
    near('flaps', s.flaps * 30, 2);
    near('fuel', s.fuel * 100, 0.6);
    return { s, hud };
  };
  await keys.down('w');
  await until(page, 's.verticalSpeed > 2');
  await check('tırmanış');
  await keys.up('w');
  await keys.press('f');
  await keys.down('ArrowRight');
  await until(page, 's.roll > 0.4 && s.flaps > 0.3');
  await check('dönüş');
  await keys.up('ArrowRight');
  await keys.down('s');
  await until(page, 's.verticalSpeed < -2 && s.throttle === 0');
  const { hud } = await check('alçalış');
  await keys.up('s');
  expect(hud.vs).toBeLessThan(0);
  expect(hud.flaps).toBe(10);
});

test('Motor havada durunca süzülür, uyarı verir ve yeniden çalışır', async ({ page }) => {
  await tour(page, 'bay');
  const cue = page.locator('#cue');
  const before = await state(page);
  await page.keyboard.press('i');
  await expect(cue).toContainText('MOTOR DURDU');
  await expect(cue).toHaveClass('caution');
  await page.waitForTimeout(15000);
  const glide = await state(page);
  expect(glide.engineRunning).toBe(false);
  expect(glide.forces.thrust).toBeLessThan(50);
  expect(glide.stalling).toBe(false);
  expect(glide.ias * KT).toBeGreaterThan(58);
  const lost = before.altitudeMSL - glide.altitudeMSL;
  expect(lost).toBeGreaterThan(20);
  // Better than 5:1, so the far side of the bay stays within reach.
  const flown = Math.hypot(
    glide.position.x - before.position.x,
    glide.position.z - before.position.z,
  );
  expect(flown / lost).toBeGreaterThan(5);
  await page.keyboard.press('i');
  await until(page, 's.engineRunning && s.rpm > 1800 && s.forces.thrust > 200');
  await expect(cue).not.toContainText('MOTOR DURDU');
  await until(page, 's.verticalSpeed > -0.5');
});

test('Gerçekçi modda stall uyarısı çıkar, burnu indirip gaz verince uçak toparlar', async ({
  page,
}) => {
  const keys = page.keyboard;
  const cue = page.locator('#cue');
  await keys.press('t');
  await tour(page, 'bay');
  await expect(page.locator('#mode')).toHaveText('Gerçekçi');
  await keys.down('s');
  await until(page, 's.throttle === 0');
  await keys.up('s');
  // Hold the height with short pulls while the speed decays. A sudden full pull would
  // stall the wing at a much higher speed.
  await expect
    .poll(
      async () => {
        const s = await state(page);
        await (s.verticalSpeed < 0 ? keys.down('ArrowDown') : keys.up('ArrowDown'));
        return s.ias * KT;
      },
      { timeout: 60000, intervals: [120] },
    )
    .toBeLessThan(56);
  await keys.down('ArrowDown');
  await until(page, 's.stalling', 40000);
  await expect(cue).toContainText('STALL');
  await expect(cue).toHaveClass('danger');
  const stall = await state(page);
  expect(stall.ias * KT).toBeLessThan(60);
  await keys.up('ArrowDown');
  await keys.down('w');
  await keys.down('ArrowUp');
  await until(page, 's.ias > 28 && !s.stalling');
  await keys.up('ArrowUp');
  // Ease out of the dive with short pulls, as the cue and the guide ask for.
  for (let i = 0; i < 40 && (await state(page)).verticalSpeed < 0; i++) {
    await keys.down('ArrowDown');
    await page.waitForTimeout(200);
    await keys.up('ArrowDown');
    await page.waitForTimeout(150);
  }
  await keys.up('w');
  const level = await state(page);
  expect(level.throttle).toBe(1);
  expect(level.verticalSpeed).toBeGreaterThanOrEqual(0);
  expect(level.stalling).toBe(false);
  expect(level.crashReason).toBeNull();
  expect(stall.altitudeMSL - level.altitudeMSL).toBeLessThan(200);
  await expect(cue).not.toContainText('STALL');
});

test('Kaza nedeni açıklanır, uçuş donar, R piste ve Ana menü aprona döndürür', async ({ page }) => {
  const keys = page.keyboard;
  const dialog = page.getByRole('dialog', { name: 'Kaza' });
  const reasons = {
    ground: 'Yere çok sert',
    water: 'Suya çarptın',
    obstacle: 'Kanat bir ağaca',
    overload: 'aşırı G',
    overspeed: 'aşırı hızdan',
  };
  const dive = async (id) => {
    await tour(page, id);
    await keys.down('ArrowUp');
    await expect(dialog).toBeVisible({ timeout: 60000 });
    await keys.up('ArrowUp');
    const s = await state(page);
    expect(s.crashed).toBe(true);
    await expect(page.locator('#crash-reason')).toContainText(reasons[s.crashReason]);
    return s;
  };
  await keys.press('t');
  const wreck = await dive('bay');
  // None of the flight keys may close the dialog or move the wreck.
  for (const key of ['Escape', 'p', 'm', 'h', 'i', 'w']) await keys.press(key);
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(300);
  expect((await state(page)).position).toEqual(wreck.position);

  await keys.press('r');
  await expect(dialog).toBeHidden();
  await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 0.3);
  const fresh = await state(page);
  expect(fresh.crashed).toBe(false);
  expect(fresh.onGround).toBe(true);
  expect(fresh.groundSurface).toBe('asphalt');
  expect(fresh.engineRunning).toBe(true);
  // The warning of the last dive must not follow the pilot to the runway.
  await expect(page.locator('#cue')).toHaveClass('hint');
  await keys.down('w');
  await until(page, 's.ias > 5');
  await keys.up('w');

  await dive('valley');
  await page.getByRole('button', { name: 'Ana menü' }).click();
  await expect(page.locator('#panel-title')).toHaveText('Nereden başlayalım?');
  expect((await state(page)).crashed).toBe(false);
});
