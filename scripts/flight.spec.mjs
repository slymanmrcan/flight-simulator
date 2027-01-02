import { test, expect } from '@playwright/test';

// Read the dev-only telemetry, never write simulation state. All pilot commands
// come from browser input events at real time, including throttle changes.
const state = (page) => page.evaluate(() => window.__ALTITUDE__.sim.getPhysicsState());

test('C172 — pistten kalkış, tırmanış, iniş, fren ve yeniden başlatma', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url()]);
  });
  page.on('requestfailed', (r) => errors.push([r.failure()?.errorText, r.url()]));
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.activeFdm.name === 'jsbsim-wasm');
  const keys = page.keyboard;
  await expect(page.locator('#rpm')).toHaveText(/^[6-8]\d{2}$/);
  await expect(page.locator('#ias')).toHaveText('0');
  await page.screenshot({ path: 'screenshots/step-1.10.png' });
  await keys.press('F3');
  await expect(page.locator('.debug-overlay')).toContainText('jsbsim-wasm');
  await keys.press('F3');
  await keys.press('h');
  await expect(page.locator('#guide')).toBeVisible();
  await page.getByRole('button', { name: 'Devam et' }).click();
  await keys.press('t');
  await expect(page.locator('#mode')).toHaveText('Gerçekçi');
  await keys.press('t');
  await expect(page.locator('#mode')).toHaveText('Yardımlı');

  await keys.down('w');
  await expect(page.locator('#throttle')).toHaveText('100', { timeout: 10000 });
  await keys.up('w');
  await page.waitForFunction(() => Number(document.querySelector('#ias').textContent) >= 55, null, {
    timeout: 45000,
  });
  const roll = await state(page);
  expect(roll.onGround).toBe(true);
  expect(roll.ias * 1.94384).toBeGreaterThan(54);
  await keys.down('ArrowDown');
  await page.waitForFunction(() => window.__ALTITUDE__.sim.getPhysicsState().altitudeAGL > 3.5);
  await keys.up('ArrowDown');
  await page.waitForFunction(() => window.__ALTITUDE__.sim.getPhysicsState().altitudeAGL >= 17);
  const climb = await state(page);
  expect(climb.onGround).toBe(false);
  expect(climb.verticalSpeed).toBeGreaterThan(0);
  expect(Number(await page.locator('#alt').innerText())).toBeGreaterThan(50);
  await page.screenshot({ path: 'screenshots/step-1.10-flight.png' });

  await keys.down('s');
  await expect(page.locator('#throttle')).toHaveText('0', { timeout: 10000 });
  await keys.up('s');
  await page.waitForFunction(() => window.__ALTITUDE__.sim.getPhysicsState().onGround);
  const touchdown = await state(page);
  expect(touchdown.groundSurface).toBe('asphalt');
  expect(touchdown.hardLanding).toBe(false);
  expect(touchdown.ias * 1.94384).toBeGreaterThan(40);
  await keys.down('b');
  await expect(page.locator('#ias')).toHaveText('0', { timeout: 18000 });
  await keys.up('b');
  const stop = await state(page);
  expect(stop.crashed).toBe(false);
  expect(stop.onGround).toBe(true);
  expect(stop.groundSurface).toBe('asphalt');
  expect(-stop.position.z).toBeLessThan(1500);
  expect(-stop.position.z).toBeGreaterThan(-touchdown.position.z);
  console.log(
    'Hızlanma / tırmanış / temas / duruş',
    [roll, climb, touchdown, stop].map((s) => ({
      kt: Math.round(s.ias * 1.94384),
      ft: Math.round(s.altitudeMSL * 3.28084),
      m: Math.round(-s.position.z),
    })),
  );
  await keys.press('p');
  await expect(page.locator('#panel-title')).toHaveText('Uçuş duraklatıldı');
  await keys.press('r');
  await expect(page.getByRole('dialog')).toBeHidden();
  const fresh = await state(page);
  expect(fresh.throttle).toBe(0);
  expect(fresh.position.z).toBeCloseTo(-25, 0);
  expect(errors).toEqual([]);
});

test('Kamera, flap, duraklatma ve tam gazdan sıfırlama', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 680 });
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.activeFdm.name === 'jsbsim-wasm');
  const keys = page.keyboard;
  const canvas = page.locator('#app canvas');
  const cameraX = () => page.evaluate(() => window.__ALTITUDE__.engine.camera.position.x);
  await expect.poll(cameraX).toBeLessThan(-5);
  await canvas.hover();
  await page.mouse.down();
  await page.mouse.move(375, 340, { steps: 4 });
  await page.mouse.up();
  await expect.poll(cameraX).toBeGreaterThan(1);
  await keys.press('f');
  await expect(page.locator('#flaps')).toHaveText('10');
  await page.getByRole('button', { name: 'Duraklat' }).click();
  const frozen = await state(page);
  await keys.press('i');
  await keys.press('v');
  expect(await state(page)).toEqual(frozen);
  await keys.press('p');
  await keys.down('w');
  await expect(page.locator('#throttle')).toHaveText('100', { timeout: 10000 });
  await expect.poll(cameraX).toBeCloseTo(0, 0);
  await expect(page.locator('#flaps')).toHaveText('10');
  expect((await state(page)).engineRunning).toBe(true);
  await keys.press('r');
  await keys.up('w');
  await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 0.5);
  await expect(page.locator('#throttle')).toHaveText('0');
  await expect(page.locator('#flaps')).toHaveText('0');
  await expect.poll(cameraX).toBeLessThan(-5);
  await keys.press('u');
  await expect(page.locator('#ias')).toBeHidden();
  await keys.press('u');
  await expect(page.locator('#ias')).toBeVisible();
});

test('Kokpit — gerçek uçuş verisi, kumandalar ve kamera geçişleri', async ({ page }) => {
  const keys = page.keyboard;
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
  const mounted = () =>
    page.evaluate(
      () => window.__ALTITUDE__.engine.scene.getObjectByName('Cockpit')?.visible ?? false,
    );
  const read = () =>
    page.evaluate(() => {
      const { engine, sim } = window.__ALTITUDE__;
      const cockpit = engine.scene.getObjectByName('Cockpit');
      const part = (name) => cockpit.getObjectByName(name);
      const angle = (name) => part(name).rotation.z;
      const s = sim.getInterpolatedState();
      const degrees = 180 / Math.PI;
      return {
        s,
        kt: (150 - angle('Airspeed') * degrees) / 1.5,
        ft: (-angle('Thousands') * degrees * 10000) / 360,
        longRange: (-angle('Ten thousands') * degrees * 100000) / 360,
        hundreds: (-angle('Hundreds') * degrees * 1000) / 360,
        fpm: ((90 - angle('Vertical speed') * degrees) * 2000) / 150,
        rpm: (150 - angle('RPM') * degrees) * 10,
        fuel: (120 - angle('Fuel') * degrees) / 240,
        bank: angle('Attitude'),
        pitch: ((part('Attitude').material.map.offset.y - 0.25) * 160) / degrees,
        heading: angle('Heading'),
        yoke: angle('Yoke'),
        lever: part('Throttle').position.z,
        flaps: part('Flap lever').position.y,
        lcd: part('Flight data').material.map.version,
        textures: engine.renderer.info.memory.textures,
        fov: engine.camera.fov,
      };
    });
  expect(await mounted()).toBe(false);
  await keys.press('c');
  await expect.poll(mounted).toBe(true);
  await expect(page.locator('#ias')).toBeHidden();
  const idle = await read();
  expect(idle.kt).toBeCloseTo((idle.s.ias * 3600) / 1852);
  await keys.press('f');
  await expect.poll(async () => (await read()).flaps).toBeLessThan(idle.flaps);
  await page.mouse.move(800, 450);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await read()).fov).toBeLessThan(idle.fov);
  await page.mouse.dblclick(800, 450);
  await expect.poll(async () => (await read()).fov).toBe(idle.fov);
  await keys.press('p');
  await page.locator('[data-action=bay]').click();
  await keys.down('ArrowRight');
  await page.waitForFunction(() => window.__ALTITUDE__.sim.getInterpolatedState().roll > 0.24);
  const flight = await read();
  await keys.up('ArrowRight');
  const { s } = flight;
  expect(flight.kt).toBeCloseTo((s.ias * 3600) / 1852);
  expect(flight.ft).toBeCloseTo(s.altitudeMSL / 0.3048);
  expect(flight.longRange).toBeCloseTo(flight.ft);
  expect(flight.hundreds).toBeCloseTo(flight.ft % 1000);
  expect(flight.fpm).toBeCloseTo((s.verticalSpeed * 60) / 0.3048);
  expect(flight.rpm).toBeCloseTo(s.rpm);
  expect(flight.fuel).toBeCloseTo(s.fuel);
  expect(flight.heading).toBeCloseTo(s.heading);
  expect(flight.pitch).toBeCloseTo(s.pitch);
  expect(flight.bank).toBeCloseTo(s.roll);
  expect(flight.lever).toBeLessThan(idle.lever);
  expect(flight.yoke).toBeLessThan(0);
  expect(flight.lcd).toBeGreaterThan(idle.lcd);
  expect(flight.fov).toBe(idle.fov);
  await keys.press('p');
  const frozen = await read();
  await page.waitForTimeout(240);
  expect(await read()).toEqual(frozen);
  await keys.press('p');
  await keys.press('c');
  await expect.poll(mounted).toBe(false);
  await expect(page.locator('#ias')).toBeVisible();
  await keys.press('Shift+c');
  await expect.poll(mounted).toBe(true);
  expect((await read()).textures).toBe(flight.textures);
});

test('Kanat ve serbest kamera, yakınlaştırma ve görüş açısı', async ({ page }) => {
  const keys = page.keyboard;
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
  const lens = () =>
    page.evaluate(() => {
      const { camera } = window.__ALTITUDE__.engine;
      const { position } = window.__ALTITUDE__.sim.getInterpolatedState();
      return { fov: camera.fov, distance: camera.position.distanceTo(position) };
    });
  await keys.press('p');
  await page.locator('[data-action=bay]').click();
  await keys.press('Shift+c');
  await expect(page.locator('#view-name')).toHaveText('Serbest');
  // The first frame after the departure still shows the runway camera.
  await expect.poll(async () => (await lens()).distance).toBeLessThan(20);
  const start = await lens();
  await keys.down('x');
  await expect.poll(async () => (await lens()).distance).toBeGreaterThan(start.distance * 1.6);
  await keys.up('x');
  await keys.press('Shift+c');
  await expect(page.locator('#view-name')).toHaveText('Kanat');
  await expect.poll(async () => (await lens()).distance).toBeLessThan(6);
  // The menu redraws the paused flight for both settings.
  await keys.press('p');
  await page.getByRole('button', { name: 'Ayarlar' }).click();
  await expect(page.locator('#camera-view')).toHaveValue('wing');
  await page.locator('#camera-view').selectOption('chase');
  const narrow = await lens();
  expect(narrow.distance).toBeGreaterThan(10);
  await page.locator('#fov').fill('60');
  await expect(page.locator('#fov-value')).toHaveText('60°');
  expect((await lens()).fov).toBe(60);
  await page.getByRole('button', { name: 'Geri' }).click();
  await keys.press('p');
  await keys.press('r');
  await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 0.3);
  expect((await lens()).fov).toBe(60);
});

test('Mini harita uçağı izler, tam harita uçuşu duraklatır ve gezilebilir', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const keys = page.keyboard;
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
  const image = (selector) => page.locator(selector).evaluate((canvas) => canvas.toDataURL());
  const parked = await image('#minimap canvas');
  await keys.press('p');
  await page.locator('[data-action=bay]').click();
  await expect.poll(() => image('#minimap canvas')).not.toBe(parked);
  const earlier = await image('#minimap canvas');
  await expect.poll(() => image('#minimap canvas')).not.toBe(earlier);

  await keys.press('m');
  const map = page.getByRole('dialog', { name: 'Harita' });
  await expect(map).toBeVisible();
  await expect(page.locator('.veil')).toBeHidden();
  await expect(page.locator('#chart-runway')).toContainText('Ana Havalimanı');
  const frozen = await state(page);
  await keys.press('f');
  const opened = await image('#chart canvas');
  await page.mouse.move(700, 450);
  await page.mouse.wheel(0, -400);
  await expect.poll(() => image('#chart canvas')).not.toBe(opened);
  const zoomed = await image('#chart canvas');
  await page.mouse.down();
  await page.mouse.move(500, 300, { steps: 3 });
  await page.mouse.up();
  expect(await image('#chart canvas')).not.toBe(zoomed);
  expect(await state(page)).toEqual(frozen);

  await keys.press('Escape');
  await expect(map).toBeHidden();
  await expect.poll(async () => (await state(page)).position.z).not.toBe(frozen.position.z);
  await page.locator('#minimap').click();
  await expect(map).toBeVisible();
  await page.getByRole('button', { name: 'Uçuşa dön' }).click();
  await expect(map).toBeHidden();
  expect(errors).toEqual([]);
});

test('İniş takımı ve pervane motor devrini, teması ve sıkışmayı izler', async ({ page }) => {
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.8);
  const read = () =>
    page.evaluate(() => {
      const { engine, sim } = window.__ALTITUDE__;
      const s = sim.getInterpolatedState();
      const find = (name) => engine.scene.getObjectByName(name);
      const tire = find('Left wheel');
      const leg = find('Left leg');
      const disk = find('Propeller disk');
      return {
        rpm: s.rpm,
        disk: disk.visible,
        blur: disk.material.uniforms.strength.value,
        blades: find('Propeller blades').visible,
        angle: find('Propeller blades').parent.rotation.z,
        rolling: tire.rotation.x,
        axle: tire.parent.position.y,
        extension: leg.scale.y,
        compression: s.gearCompression[1],
        steer: find('Nose wheel').parent.rotation.y,
        requested: s.noseSteerRad,
      };
    });
  const keys = page.keyboard;
  const idle = await read();
  expect(idle.disk).toBe(true);
  expect(idle.blur).toBeGreaterThan(0.85);
  expect(idle.extension).toBeLessThan(1);
  await keys.press('i');
  await expect.poll(async () => (await read()).rpm, { timeout: 15000 }).toBeLessThan(1);
  const stopped = await read();
  expect(stopped.blades).toBe(true);
  expect(stopped.disk).toBe(false);
  expect(stopped.blur).toBe(0);
  await keys.press('r');
  await keys.down('w');
  await page.waitForFunction(() => window.__ALTITUDE__.sim.getPhysicsState().tas > 3);
  await keys.up('w');
  await keys.down('d');
  await expect.poll(async () => Math.abs((await read()).steer)).toBeGreaterThan(0.01);
  const taxi = await read();
  await keys.up('d');
  expect(taxi.steer).toBeCloseTo(-taxi.requested, 5);
  expect(taxi.blades).toBe(false);
  expect(Math.abs(taxi.rolling)).toBeGreaterThan(0.01);
  await keys.press('p');
  const frozen = await read();
  await page.waitForTimeout(180);
  expect(await read()).toEqual(frozen);
  await page.locator('[data-action=bay]').click();
  // Reset changes the altitude immediately. The visual follows on the next frame.
  await page.waitForFunction(() => {
    const { sim } = window.__ALTITUDE__;
    return sim.stats.stepsTotal > 0 && sim.getInterpolatedState().altitudeAGL > 100;
  });
  const air = await read();
  expect(air.compression).toBe(0);
  expect(air.rolling).toBe(0);
  expect(air.extension).toBeCloseTo(1);
  expect(idle.axle - air.axle).toBeCloseTo(idle.compression * 0.65 * 0.3048, 5);
});

test('İniş farları gece pisti aydınlatır ve duraklatmada da açılıp kapanır', async ({ page }) => {
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.6);
  const keys = page.keyboard;
  await keys.press('c');
  await page.waitForFunction(
    () => window.__ALTITUDE__.engine.scene.getObjectByName('Cockpit')?.visible,
  );
  await keys.press('p');
  await page.locator('#solar-time').fill('1350');
  const button = page.locator('#landing-lights');
  const sample = () =>
    page.evaluate(() => {
      const { engine, sim } = window.__ALTITUDE__;
      engine.draw();
      const { renderer, scene, camera } = engine;
      const gl = renderer.getContext();
      const pixels = new Uint8Array(128 * 4);
      // Project the same strip of asphalt 22 m ahead for any pilot eye height or FOV.
      const s = sim.getInterpolatedState();
      const asphalt = camera.position.clone().copy(s.position);
      asphalt.y -= s.altitudeAGL;
      asphalt.z -= 22;
      asphalt.project(camera);
      gl.readPixels(
        gl.drawingBufferWidth * (1 + asphalt.x) * 0.5 - 64,
        gl.drawingBufferHeight * (1 + asphalt.y) * 0.5,
        128,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      );
      let light = 0;
      for (let i = 0; i < pixels.length; i += 4) light += pixels[i] / 128;
      const lamps = scene.getObjectByName('Aircraft lamps');
      return {
        light,
        enabled: lamps.material.uniforms.landingLights.value,
        count: lamps.geometry.attributes.position.count,
        calls: renderer.info.render.calls,
        textures: renderer.info.memory.textures,
        error: gl.getError(),
      };
    });
  const lit = await sample();
  await button.click();
  const dark = await sample();
  expect(lit.error).toBe(0);
  expect(lit.count).toBe(8);
  expect(lit.enabled).toBe(true);
  expect(dark.enabled).toBe(false);
  expect(lit.light).toBeGreaterThan(dark.light + 15);
  expect(dark.textures).toBe(lit.textures);
  expect(dark.calls).toBe(lit.calls);
  await keys.press('l');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await keys.press('p');
  await keys.press('l');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  expect((await sample()).enabled).toBe(true);
});

test.describe('Çizim yükü', () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  test('Uzak ağaçlar boyları değişmeden kademeli görünür', async ({ page }) => {
    await page.goto('/#pist');
    await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
    await page.keyboard.press('p');
    const samples = await page.evaluate(() => {
      const { engine, world } = window.__ALTITUDE__;
      const { renderer, camera } = engine;
      const gl = renderer.getContext();
      // Isolate a single tree. Vary the draw distance with the camera fixed
      // so perspective cannot change the height of the projected crown.
      const tile = world.forests.children.find((m) => m.visible);
      const tree = tile.geometry.attributes.tree;
      tile.geometry.instanceCount = 1;
      tile.geometry.setDrawRange(0, 6);
      const height = Math.abs(tree.getW(0));
      camera.position.set(tree.getX(0), tree.getY(0) + height / 2, tree.getZ(0) + 2 * height);
      camera.quaternion.identity();
      camera.aspect = 1;
      camera.updateProjectionMatrix();
      renderer.setDrawingBufferSize(256, 256, 1);
      const distance = Math.hypot(height / 2, 2 * height);
      function sample(fraction) {
        tile.material[0].uniforms.range.value = distance / fraction;
        renderer.render(tile, camera);
        const pixels = new Uint8Array(256 * 256 * 4);
        gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let count = 0;
        let top = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (!pixels[i + 1]) continue;
          count++;
          top = Math.floor(i / (256 * 4));
        }
        return { count, top };
      }
      return { near: sample(0.5), fading: sample(0.82), far: sample(1.1), error: gl.getError() };
    });
    expect(samples.error).toBe(0);
    expect(samples.far.count).toBe(0);
    expect(samples.fading.count).toBeGreaterThan(0);
    expect(samples.fading.count).toBeLessThan(samples.near.count);
    expect(Math.abs(samples.near.top - samples.fading.top)).toBeLessThan(5);
  });

  test('Alçakta dalgalar yüzeyi değiştirir, sabit güneşte ilerler ve duraklatmada durur', async ({
    page,
  }) => {
    await page.goto('/#pist');
    await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
    await page.keyboard.press('p');
    await page.locator('#sun-speed').selectOption('0');
    const samples = await page.evaluate(() => {
      const { engine, world, QUALITY } = window.__ALTITUDE__;
      const { camera, renderer } = engine;
      const gl = renderer.getContext();
      // Hold the view over open water. Only advance the environment, leaving the pilot paused.
      camera.position.set(-1400, 20, 200);
      camera.lookAt(-1440, 0, 200);
      const pixelsAtSea = () => {
        engine.draw();
        const pixels = new Uint8Array(128 * 64 * 4);
        gl.readPixels(
          gl.drawingBufferWidth / 2 - 64,
          gl.drawingBufferHeight / 2 - 32,
          128,
          64,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels,
        );
        return pixels;
      };
      const ocean = world.water.getObjectByName('Ocean');
      world.follow(camera.position, camera, QUALITY.low, 0);
      const flat = ocean.geometry;
      world.follow(camera.position, camera, QUALITY.medium, 0);
      const start = pixelsAtSea();
      world.follow(camera.position, camera, QUALITY.medium, 0);
      const still = pixelsAtSea();
      // Keep the shader, lighting and simulation time identical. Only swap the grid.
      ocean.geometry = flat;
      const level = pixelsAtSea();
      world.follow(camera.position, camera, QUALITY.medium, 0.5);
      const moved = pixelsAtSea();
      return {
        displaced: start.some((value, i) => Math.abs(value - level[i]) > 2),
        paused: start.every((value, i) => value === still[i]),
        moving: start.some((value, i) => Math.abs(value - moved[i]) > 2),
        error: gl.getError(),
      };
    });
    expect(samples).toEqual({ displaced: true, paused: true, moving: true, error: 0 });
  });

  test('Bulutlar katmanın altından ve üstünden görünür, duraklatmada sabit kalır', async ({
    page,
  }) => {
    await page.goto('/#pist');
    await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
    await page.keyboard.press('p');
    test.skip(
      !(await page.evaluate(() => window.__ALTITUDE__.engine.hdrActive)),
      '3B bulutlar HDR gerektirir',
    );
    const samples = await page.evaluate(() => {
      const { engine, world, QUALITY } = window.__ALTITUDE__;
      const { camera, renderer } = engine;
      const gl = renderer.getContext();
      const { mesh } = world.clouds;
      function pixels() {
        engine.draw();
        const data = new Uint8Array(384 * 192 * 4);
        gl.readPixels(
          gl.drawingBufferWidth / 2 - 192,
          gl.drawingBufferHeight / 2 - 96,
          384,
          192,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          data,
        );
        return data;
      }
      function sample(y, slope) {
        camera.position.set(-1300, y, 1200);
        camera.lookAt(-800, y + slope, 350);
        world.follow(camera.position, camera, QUALITY.medium, 0);
        const cloud = pixels();
        const paused = pixels();
        mesh.layers.disable(0);
        const clear = pixels();
        mesh.layers.enable(0);
        return {
          stable: cloud.every((v, i) => v === paused[i]),
          visible: cloud.some((v, i) => Math.abs(v - clear[i]) > 12),
        };
      }
      return {
        below: sample(640, 300),
        above: sample(3420, -350),
        sky: sample(3420, 300),
        error: gl.getError(),
      };
    });
    expect(samples).toEqual({
      below: { stable: true, visible: true },
      above: { stable: true, visible: true },
      sky: { stable: true, visible: false },
      error: 0,
    });
  });

  test('HDR ve bloom tamponları boyut değişimini ve tasarruf modunu izler', async ({ page }) => {
    await page.goto('/#pist');
    await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
    const output = () =>
      page.evaluate(() => {
        const { engine, world } = window.__ALTITUDE__;
        const { renderer } = engine;
        const { shadow } = world.time.sun;
        return {
          hdr: engine.hdrActive,
          effects: engine.effects,
          clouds: world.clouds.mesh.visible,
          atlas: [shadow.map.width, shadow.map.height],
          cascades: shadow.getViewportCount(),
          textures: renderer.info.memory.textures,
          canvas: renderer.getRenderTarget() === null,
          error: renderer.getContext().getError(),
        };
      });
    const supported = await page.evaluate(() =>
      window.__ALTITUDE__.engine.renderer.extensions.has('EXT_color_buffer_float'),
    );
    await page.keyboard.press('p');
    const initial = await output();
    const smaa = initial.effects.includes('SMAA');
    expect(initial).toMatchObject({
      hdr: supported,
      effects: supported ? expect.stringMatching(/^(MSAA [24]×|SMAA) · Bloom · Renk$/) : 'Doğrudan',
      clouds: supported,
      canvas: true,
      error: 0,
      cascades: 2,
      atlas: [4096, 2048],
    });
    await page.setViewportSize({ width: 600, height: 375 });
    await expect.poll(() => page.locator('#app canvas').evaluate((c) => c.width)).toBe(1200);
    expect(await output()).toEqual(initial);
    const power = page.getByRole('switch', { name: 'Tasarruf modu' });
    for (let i = 0; i < 3; i++) {
      await power.click();
      expect(await output()).toEqual({
        ...initial,
        hdr: false,
        effects: 'Doğrudan',
        clouds: false,
        atlas: [1536, 768],
        // HDR, two bloom targets, three cloud textures and (when needed) three SMAA targets.
        textures: initial.textures - (supported ? 6 : 0) - (smaa ? 3 : 0),
      });
      await power.click();
      expect(await output()).toEqual(initial);
    }
    // Higher levels enlarge the same buffers. Returning must not leave any behind.
    await page.getByRole('button', { name: 'Ayarlar' }).click();
    for (const [level, atlas] of [
      ['ultra', [6144, 3072]],
      ['high', [5120, 2560]],
      ['medium', initial.atlas],
    ]) {
      await page.locator('#quality').selectOption(level);
      expect(await output()).toEqual({ ...initial, atlas });
    }
  });

  test('MSAA yokken SMAA çalışır ve yalnız parlak ışık çevreye yayılır', async ({ page }) => {
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const query = gl.getInternalformatParameter;
      gl.getInternalformatParameter = function (target, format, parameter) {
        if (format === this.R11F_G11F_B10F && parameter === this.SAMPLES) return new Int32Array();
        return query.call(this, target, format, parameter);
      };
    });
    await page.goto('/#pist');
    await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
    await page.keyboard.press('p');
    test.skip(!(await page.evaluate(() => window.__ALTITUDE__.engine.hdrActive)), 'HDR gerektirir');
    // Switching back while paused must not wait for SMAA lookup textures to reload.
    const textures = () =>
      page.evaluate(() => window.__ALTITUDE__.engine.renderer.info.memory.textures);
    const initial = await textures();
    const power = page.getByRole('switch', { name: 'Tasarruf modu' });
    await power.click();
    expect(await textures()).toBe(initial - 9);
    await power.click();
    expect(await textures()).toBe(initial);
    const samples = await page.evaluate(() => {
      const { engine } = window.__ALTITUDE__;
      const { renderer, scene, camera } = engine;
      const gl = renderer.getContext();
      const x = gl.drawingBufferWidth / 2;
      const y = gl.drawingBufferHeight / 2;
      // Isolate a small lamp in the linear scene, with no terrain or sky behind it.
      camera.layers.disableAll();
      renderer.autoClear = false;
      function lamp(power) {
        scene.onBeforeRender = () => {
          gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 1]);
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(x - 8, y - 8, 16, 16);
          gl.clearBufferfv(gl.COLOR, 0, [power, power, power, 1]);
          gl.disable(gl.SCISSOR_TEST);
        };
        engine.draw();
        const row = new Uint8Array(64 * 4);
        gl.readPixels(x, y, 64, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
        return { center: row[0], near: row[13 * 4], far: row[60 * 4] };
      }
      return { effects: engine.effects, dim: lamp(0.2), bright: lamp(4), error: gl.getError() };
    });
    expect(samples.effects).toContain('SMAA');
    expect(samples.error).toBe(0);
    expect(samples.dim.center).toBeGreaterThan(samples.dim.near);
    expect(samples.dim.near).toBe(samples.dim.far);
    expect(samples.bright.center).toBeGreaterThan(samples.bright.near);
    expect(samples.bright.near).toBeGreaterThan(samples.bright.far + 15);
    expect(samples.bright.far).toBe(samples.dim.far);
  });

  test('HDR desteği yoksa sahne doğrudan ACES ile çizilir', async ({ page }) => {
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const getExtension = gl.getExtension;
      gl.getExtension = function (name) {
        return name === 'EXT_color_buffer_float' ? null : getExtension.call(this, name);
      };
    });
    await page.goto('/#pist');
    await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
    await page.keyboard.press('F3');
    const overlay = page.locator('.debug-overlay');
    await expect(overlay).toContainText('ACES · sRGB');
    await expect(overlay).toContainText('Doğrudan');
    await expect(overlay).not.toContainText('Bloom');
    await expect(overlay).not.toContainText('HDR');
    await expect(overlay).toContainText('Hafif');
    const { calls, error } = await page.evaluate(() => {
      const { renderer } = window.__ALTITUDE__.engine;
      return { calls: renderer.info.render.calls, error: renderer.getContext().getError() };
    });
    expect(calls).toBeGreaterThan(0);
    expect(error).toBe(0);
  });

  test('Duraklatmada çizim durur, tasarruf modunda fizik aynı hızda sürer', async ({ page }) => {
    await page.goto('/#pist');
    await page.waitForFunction(() => window.__ALTITUDE__?.sim.activeFdm.name === 'jsbsim-wasm');
    const pixels = () => page.locator('#app canvas').evaluate((c) => c.width * c.height);
    const counts = () =>
      page.evaluate(() => {
        const { sim, engine } = window.__ALTITUDE__;
        return { frames: engine.renderer.info.render.frame, ticks: sim.stats.stepsTotal };
      });
    expect(await pixels()).toBe(1920 * 1200);
    await page.keyboard.press('p');
    const frozen = await counts();
    // Give the browser several refreshes while the game is paused.
    await page.evaluate(async () => {
      for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
    });
    expect(await counts()).toEqual(frozen);
    const power = page.getByRole('switch', { name: 'Tasarruf modu' });
    await power.click();
    await expect(power).toBeChecked();
    expect(await pixels()).toBe(1280 * 800);
    await page.keyboard.press('p');
    await page.keyboard.down('w');
    await expect(page.locator('#throttle')).toHaveText('100', { timeout: 10000 });
    await page.keyboard.up('w');
    const running = await counts();
    const steps = running.ticks - frozen.ticks;
    expect(steps).toBeGreaterThanOrEqual(358);
    expect(running.frames - frozen.frames).toBeLessThanOrEqual(steps / 4 + 3);
    await page.keyboard.press('p');
    await power.click();
    await expect(power).not.toBeChecked();
    expect(await pixels()).toBe(1920 * 1200);
  });
});

test('Üç meydan, havada başlama ve son seçilen piste dönüş', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.activeFdm.name === 'jsbsim-wasm');
  for (const [id, altitude] of [
    ['island', 26],
    ['mountain', 630],
    ['main', 8],
    ['bay', 640],
    ['valley', 680],
    ['ridge', 1930],
  ]) {
    await page.keyboard.press('p');
    await page.locator('[data-action=' + id + ']').click();
    await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 0.65);
    const s = await state(page);
    expect(s.crashed).toBe(false);
    const contact = await page.evaluate(
      () => window.__ALTITUDE__.engine.scene.getObjectByName('C172 contact').visible,
    );
    expect(contact).toBe(s.onGround);
    if (['island', 'mountain', 'main'].includes(id)) {
      expect(s.onGround).toBe(true);
      expect(s.groundSurface).toBe('asphalt');
      expect(s.altitudeMSL - s.altitudeAGL).toBeCloseTo(altitude, 2);
    } else {
      expect(s.onGround).toBe(false);
      expect(s.altitudeAGL).toBeGreaterThan(100);
      expect(Math.abs(s.altitudeMSL - altitude)).toBeLessThan(10);
      expect(s.throttle).toBeCloseTo(0.75);
    }
    await page.screenshot({ path: 'screenshots/world-' + id + '.jpg', type: 'jpeg', quality: 92 });
    await page.keyboard.press('r');
    await expect.poll(async () => (await state(page)).onGround).toBe(true);
    expect((await state(page)).groundSurface).toBe('asphalt');
  }
  expect(errors).toEqual([]);
});

test('C172 — Gerçekçi modda Kıyı turu dengeli başlar ve trim pilota kalır', async ({ page }) => {
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.activeFdm.name === 'jsbsim-wasm');
  await page.keyboard.press('t');
  await page.keyboard.press('p');
  await page.locator('[data-action=bay]').click();
  await expect(page.locator('#mode')).toHaveText('Gerçekçi');
  const trim = page.locator('#trim');
  await expect(trim).toHaveText('-6%');
  await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime >= 10);
  const s = await state(page);
  expect(Math.abs(s.altitudeMSL - 640)).toBeLessThan(5);
  expect(Math.abs(s.roll)).toBeLessThan(Math.PI / 180);
  expect(Math.abs(s.verticalSpeed)).toBeLessThan(1);
  await page.keyboard.down('.');
  await expect(trim).toHaveText(/^[1-9]\d*%$/);
  await page.keyboard.up('.');
});

test('Kıyı slalomu — hızlı başlangıç, ilk halka, uçak değişimi ve serbest uçuş', async ({
  page,
}) => {
  await page.goto('/#pist');
  await page.locator('#quick-slalom').click();
  await expect(page.locator('#gate-number')).toHaveText('Halka 1/8');
  await expect(page.locator('#gate-progress .hit')).toHaveCount(1, { timeout: 15000 });
  await expect(page.locator('#gate-guide')).toContainText('Sağa');
  await page.keyboard.press('p');
  await page.locator('[data-aircraft=simsek]').click();
  await page.locator('[data-action=slalom]').click();
  await expect(page.locator('#gate-progress .hit')).toHaveCount(0);
  await expect(page.locator('#registration')).toHaveText('TC-SMX');
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 1);
  await page.keyboard.up('ArrowRight');
  expect((await state(page)).roll).toBeGreaterThan(0.3);
  await page.keyboard.press('p');
  await page.locator('[data-action=bay]').click();
  await expect(page.locator('#course')).toBeHidden();
  await expect(page.locator('#cue')).toContainText('Basılı tut');
});

test('Gün döngüsü — duraklatılmış uçuşta saat seçimi ve bağımsız zaman hızı', async ({ page }) => {
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
  const readTime = () => page.evaluate(() => window.__ALTITUDE__.world.time.minutes);
  await page.keyboard.press('p');
  const paused = await state(page);
  await page.locator('#solar-time').fill('1138');
  await expect(page.locator('#clock')).toHaveText('18:58');
  await page.locator('#sun-speed').selectOption('0');
  expect(await state(page)).toEqual(paused);
  await page.locator('[data-action=resume]').click();
  await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 1);
  expect(await readTime()).toBe(1138);
  await page.keyboard.press('p');
  await page.locator('#sun-speed').selectOption('600');
  await page.locator('[data-action=resume]').click();
  await expect.poll(readTime).toBeGreaterThan(1142);
  await page.keyboard.press('h');
  await expect(page.locator('#sun-settings')).toBeHidden();
});

test('Uçak seçimi, devam, pist dönüşü ve tekrarlı model değişimi', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
  const dialog = page.getByRole('dialog');
  const pick = (id) => page.locator('[data-aircraft=' + id + ']');
  const registration = page.locator('#registration');
  await page.getByRole('button', { name: 'Uçak seç' }).click();
  await expect(pick('c172')).toHaveAttribute('aria-pressed', 'true');
  await pick('poyraz').click();
  await page.screenshot({ path: 'screenshots/aircraft/menu.jpg', quality: 95 });
  await page.getByRole('button', { name: 'Devam et' }).click();
  await expect(registration).toHaveText('TC-ALT');
  const resources = new Map();
  // Check the original exterior-only path, then repeat with a mounted cabin.
  for (let cycle = 0; cycle < 5; cycle++) {
    if (cycle === 3) await page.keyboard.press('c');
    for (const [id, code, kt] of [
      ['poyraz', 'TC-POY', 55],
      ['toros', 'TC-TOR', 50],
      ['simsek', 'TC-SMX', 55],
      ['c172', 'TC-ALT', 55],
    ]) {
      await page.keyboard.press('p');
      await pick(id).click();
      await expect(pick(id)).toHaveAttribute('aria-pressed', 'true');
      await page.locator('[data-action=main]').click();
      await expect(dialog).toBeHidden();
      await expect(registration).toHaveText(code);
      await expect(page.locator('#cue')).toContainText(kt + ' kt');
      await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 0.5);
      const stats = await page.evaluate(() => {
        const { renderer, scene } = window.__ALTITUDE__.engine;
        return {
          planes: scene.children.filter((obj) => obj.name.startsWith('TC-')).map((obj) => obj.name),
          seat: scene.getObjectByName('Cockpit')?.parent.name ?? null,
          ...renderer.info.memory,
          error: renderer.getContext().getError(),
        };
      });
      expect(stats.planes).toEqual([code]);
      expect(stats.seat).toBe(cycle >= 3 ? code : null);
      expect(stats.error).toBe(0);
      const view = cycle >= 3 ? id + '-cockpit' : id;
      if (!resources.has(view)) resources.set(view, stats);
      else expect(stats).toEqual(resources.get(view));
    }
  }
  console.log('Uçak başına etkin sahne kaynakları', Object.fromEntries(resources));
  await page.keyboard.press('p');
  await pick('toros').click();
  await page.locator('[data-action=island]').click();
  await expect(registration).toHaveText('TC-TOR');
  await page.keyboard.press('p');
  await pick('poyraz').click();
  await page.locator('[data-action=bay]').click();
  await expect(registration).toHaveText('TC-POY');
  await expect(page.locator('#throttle')).toHaveText('75');
  expect((await state(page)).altitudeAGL).toBeGreaterThan(100);
  await page.keyboard.press('r');
  await expect.poll(async () => (await state(page)).onGround).toBe(true);
  const s = await state(page);
  expect(s.altitudeMSL - s.altitudeAGL).toBeCloseTo(26, 2);
  await expect(registration).toHaveText('TC-POY');
  expect(errors).toEqual([]);
});

test('Şimşek X — okları basılı tutarak takla ve iki yönlü tono, bırakınca toparlama', async ({
  page,
}) => {
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
  const cue = page.locator('#cue');
  const keys = page.keyboard;
  await keys.press('p');
  await page.locator('[data-aircraft=simsek]').click();
  await page.locator('[data-action=bay]').click();
  await expect(cue).toContainText('Basılı tut');
  await expect(page.locator('#throttle')).toHaveText('100');
  await page.screenshot({ path: 'screenshots/aircraft/simsek-bay.jpg', quality: 95 });
  await keys.press('Space');
  await keys.press('q');
  await keys.press('e');
  await keys.press('ArrowDown');
  await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 0.8);
  await expect(cue).toContainText('Basılı tut');
  await keys.down('ArrowDown');
  await expect(cue).toContainText('Takla · Toparlamak için bırak');
  await page.waitForFunction(() => window.__ALTITUDE__.engine.camera.up.y < -0.95);
  await page.screenshot({ path: 'screenshots/aircraft/simsek-loop.jpg', quality: 95 });
  await page.waitForFunction(() => {
    const s = window.__ALTITUDE__.sim.getPhysicsState();
    return s.pitch > -0.08 && Math.abs(s.roll) < 0.2 && s.verticalSpeed < 0;
  });
  await keys.up('ArrowDown');
  await expect(cue).toContainText('Basılı tut');
  for (const [key, sign] of [
    ['ArrowLeft', -1],
    ['ArrowRight', 1],
  ]) {
    await keys.down(key);
    await expect(cue).toContainText('tono · Toparlamak için bırak');
    await page.waitForFunction(
      (dir) => window.__ALTITUDE__.sim.getPhysicsState().roll * dir > 1,
      sign,
    );
    await page.waitForFunction(() => Math.abs(window.__ALTITUDE__.sim.getPhysicsState().roll) > 3);
    expect(await page.evaluate(() => window.__ALTITUDE__.engine.camera.up.y)).toBeCloseTo(1);
    await page.waitForFunction(
      () => Math.abs(window.__ALTITUDE__.sim.getPhysicsState().roll) < 0.2,
    );
    await keys.up(key);
    await expect(cue).toContainText('Basılı tut');
  }
  await keys.down('ArrowRight');
  await expect(cue).toContainText('Sağ tono');
  await keys.press('p');
  const paused = await state(page);
  await keys.up('ArrowRight');
  expect(await state(page)).toEqual(paused);
  await keys.press('p');
  await expect(cue).toContainText('Basılı tut');
  expect((await state(page)).crashed).toBe(false);
  await keys.press('t');
  await expect(cue).toBeHidden();
  await keys.press('t');
  await expect(cue).toContainText('Basılı tut');
  await keys.press('r');
  await expect(cue).toContainText('Kalkış');
  await expect(page.locator('#registration')).toHaveText('TC-SMX');
});
