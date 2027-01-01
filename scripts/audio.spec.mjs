import { expect, test } from '@playwright/test';

test('Uçuş sesi ilk etkileşimde başlar, duraklatma ve sessize alma işlemeyi durdurur', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.25);
  const status = () => page.evaluate(() => window.__ALTITUDE__.audio.context?.state);
  const toggle = page.locator('#sound-toggle');
  expect(await status()).toBeUndefined();
  await page.keyboard.press('c');
  await expect.poll(status).toBe('running');
  await page.evaluate(() => {
    const { audio } = window.__ALTITUDE__;
    const analyser = audio.context.createAnalyser();
    audio.mix.output.connect(analyser);
    window.rms = () => {
      const pcm = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(pcm);
      return Math.sqrt(pcm.reduce((sum, x) => sum + x * x, 0) / pcm.length);
    };
  });
  const level = () => page.evaluate(() => window.rms());
  await expect.poll(level).toBeGreaterThan(0.01);
  await page.keyboard.press('p');
  await expect.poll(status).toBe('suspended');
  await page.locator('#sound-volume').fill('29');
  await expect(page.locator('#sound-level')).toHaveText('%29');
  expect(await status()).toBe('suspended');
  await page.locator('[data-action=resume]').click();
  await expect.poll(status).toBe('running');
  await expect.poll(level).toBeGreaterThan(0.005);
  await toggle.click();
  await expect.poll(status).toBe('suspended');
  await page.keyboard.press('r');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(await status()).toBe('suspended');
  await page.keyboard.press('k');
  await expect.poll(status).toBe('running');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sound-volume')).toHaveValue('29');
  await page.keyboard.press('p');
  await page.locator('#sound-volume').fill('0');
  await page.locator('[data-action=bay]').click();
  await expect.poll(status).toBe('suspended');
  await page.keyboard.press('k');
  await expect.poll(level).toBeGreaterThan(0.01);
  expect(errors).toEqual([]);
});

test('Web Audio çıktısı motor, pervane, rüzgâr, kokpit, stall ve tekerlek temasını izler', async ({
  page,
}) => {
  await page.goto('/#pist');
  const levels = await page.evaluate(async () => {
    const { createFlightMix } = await import('/src/audio/FlightAudio.ts');
    const { createEmptyFlightState } = await import('/src/physics/FlightDynamics.ts');
    const rate = 24000;
    const ctx = new OfflineAudioContext(2, 12 * rate, rate);
    const mix = createFlightMix(ctx);
    mix.output.gain.value = 1;
    const s = createEmptyFlightState();
    s.engineRunning = false;
    mix.update(s, false, 0);
    s.engineRunning = true;
    mix.update(s, false, 1);
    s.rpm = 900;
    mix.update(s, false, 2);
    s.rpm = 2400;
    s.throttle = 1;
    mix.update(s, false, 3);
    mix.update(s, true, 4);
    s.engineRunning = false;
    s.altitudeAGL = 350;
    s.onGround = false;
    mix.update(s, false, 5);
    s.rpm = 0;
    mix.update(s, false, 6);
    s.tas = 55;
    mix.update(s, false, 7);
    s.stalling = true;
    mix.update(s, true, 8);
    s.stalling = false;
    s.verticalSpeed = -2;
    s.tas = 0;
    mix.update(s, false, 9);
    s.onGround = true;
    mix.update(s, false, 10);
    s.velocity.z = -20;
    mix.update(s, false, 11);
    const data = (await ctx.startRendering()).getChannelData(0);
    function rms(t, length = 0.25) {
      let sum = 0;
      for (let i = Math.round(rate * t); i < Math.round(rate * (t + length)); i++)
        sum += data[i] * data[i];
      return Math.sqrt(sum / (rate * length));
    }
    return {
      ambient: rms(0.6),
      starter: rms(1.02),
      idle: rms(2.6),
      full: rms(3.6),
      cabin: rms(4.6),
      prop: rms(5.6),
      silent: rms(6.6),
      wind: rms(7.6),
      stall: rms(8.6),
      touchdown: rms(10, 0.08),
      stopped: rms(10.6),
      rolling: rms(11.6),
      peak: data.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0),
    };
  });
  console.log('Uçuş sesleri, RMS ve tepe', levels);
  expect(levels.silent).toBeLessThan(0.0001);
  expect(levels.ambient).toBeGreaterThan(0.001);
  expect(levels.starter).toBeGreaterThan(levels.ambient * 2);
  expect(levels.idle).toBeGreaterThan(levels.ambient * 2);
  expect(levels.full).toBeGreaterThan(levels.idle * 1.3);
  expect(levels.cabin).toBeLessThan(levels.full * 0.8);
  expect(levels.prop).toBeGreaterThan(0.01);
  expect(levels.wind).toBeGreaterThan(0.01);
  expect(levels.stall).toBeGreaterThan(levels.wind * 1.2);
  expect(levels.touchdown).toBeGreaterThan(0.03);
  expect(levels.stopped).toBeLessThan(0.0001);
  expect(levels.rolling).toBeGreaterThan(0.01);
  expect(levels.peak).toBeLessThan(1);
});

test('Yağmur, cama vuran damlalar, yer rüzgârı ve türbülans ayrı ayrı duyulur', async ({
  page,
}) => {
  await page.goto('/#pist');
  const levels = await page.evaluate(async () => {
    const { createFlightMix } = await import('/src/audio/FlightAudio.ts');
    const { createEmptyFlightState } = await import('/src/physics/FlightDynamics.ts');
    const rate = 24000;
    const ctx = new OfflineAudioContext(2, 8 * rate, rate);
    const mix = createFlightMix(ctx);
    mix.output.gain.value = 1;
    const s = createEmptyFlightState();
    s.engineRunning = false;
    const weather = { wind: { x: 0, y: 0, z: 0 }, rain: 0, turbulence: 0 };
    mix.update(s, false, 0, weather);
    weather.wind.x = 9;
    mix.update(s, false, 1, weather);
    weather.wind.x = 0;
    weather.rain = 1;
    mix.update(s, false, 2, weather);
    mix.update(s, true, 3, weather);
    weather.rain = 0;
    s.onGround = false;
    s.altitudeAGL = 400;
    mix.update(s, true, 4, weather);
    s.tas = 42;
    weather.wind.x = 9;
    mix.update(s, true, 5, weather);
    weather.turbulence = 0.9;
    mix.update(s, true, 6, weather);
    s.engineRunning = true;
    s.rpm = 2500;
    s.throttle = 1;
    weather.rain = 1;
    mix.update(s, false, 7, weather);

    const data = await ctx.startRendering();
    const left = data.getChannelData(0);
    const right = data.getChannelData(1);
    // Common glass impacts cancel when subtracting the left and right channels.
    function rms(second, difference = false) {
      let sum = 0;
      for (let i = rate * second + rate / 2; i < rate * (second + 1); i++) {
        const sample = difference ? left[i] - right[i] : left[i];
        sum += sample * sample;
      }
      return Math.sqrt((2 * sum) / rate);
    }
    return {
      calm: rms(0),
      windy: rms(1),
      rain: rms(2),
      outsideStereo: rms(2, true),
      glass: rms(3),
      insideStereo: rms(3, true),
      dry: rms(4),
      steady: rms(5),
      gust: rms(6),
      peak: left.reduce((p, x, i) => Math.max(p, Math.abs(x), Math.abs(right[i])), 0),
    };
  });
  console.log('Hava sesleri, RMS ve tepe', levels);
  expect(levels.windy).toBeGreaterThan(2 * levels.calm);
  expect(levels.rain).toBeGreaterThan(2 * levels.calm);
  expect(levels.outsideStereo).toBeGreaterThan(levels.rain);
  expect(levels.glass).toBeGreaterThan(levels.insideStereo);
  expect(levels.glass).toBeGreaterThan(0.01);
  expect(levels.dry).toBeLessThan(0.0001);
  expect(levels.gust).toBeGreaterThan(1.5 * levels.steady);
  expect(levels.peak).toBeLessThan(1);
});
