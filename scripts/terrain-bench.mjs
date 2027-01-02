// Repeat the same short flight at each detail level. Requires the Vite development server.
import { chromium } from '@playwright/test';
import config from '../playwright.config.mjs';

const browser = await chromium.launch(config.use.launchOptions);
try {
  const args = process.argv.slice(2);
  const mobile = args.includes('--mobile');
  const weather = args.includes('--weather');
  const audio = weather || args.includes('--audio');
  const aircraft = args.find((arg) => arg.startsWith('--aircraft='))?.split('=')[1];
  if (aircraft && !['c172', 'poyraz', 'toros', 'simsek'].includes(aircraft))
    throw new Error('Unknown aircraft');
  const page = await browser.newPage({
    viewport: mobile ? { width: 844, height: 390 } : { width: 1440, height: 900 },
    deviceScaleFactor: mobile ? 3 : 2,
    isMobile: mobile,
    hasTouch: mobile,
  });
  // Hold one level, so that automatic quality cannot hide a slow scene. On phones the
  // first flights still run in power saving mode.
  const quality = args.find((arg) => arg.startsWith('--quality='))?.split('=')[1] ?? 'medium';
  await page.addInitScript(
    (quality) => localStorage.setItem('altitude-settings', JSON.stringify({ quality })),
    quality,
  );
  page.on('pageerror', (e) => {
    console.error(e);
    process.exitCode = 1;
  });
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text());
      process.exitCode = 1;
    }
  });
  let cdp, contextId;
  if (audio) {
    cdp = await page
      .context()
      .newCDPSession(page)
      .catch(() => null);
    cdp?.on('WebAudio.contextCreated', ({ context }) => {
      if (context.contextType === 'realtime') contextId = context.contextId;
    });
    await cdp?.send('WebAudio.enable').catch(() => {});
  }
  await page.goto((args.find((arg) => !arg.startsWith('--')) || config.use.baseURL) + '#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.activeFdm.name === 'jsbsim-wasm');
  if (aircraft) {
    await page.keyboard.press('p');
    await page.locator('[data-aircraft=' + aircraft + ']').click();
    await page.locator('[data-action=main]').click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    console.log('Aircraft', aircraft, await page.locator('#registration').textContent());
  }
  const details = await page.evaluate(() => {
    const { engine, world } = window.__ALTITUDE__;
    const gl = engine.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      gpu: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
      readyMs: Math.round(performance.now()),
      stagesMs: world?.timings,
    };
  });
  console.log(details);
  const rows = [];
  async function measure(name, position, heading = 0, layers = 3, audioState, preset) {
    if (position) {
      // Clear the course, camera and HUD clocks before resetting flight time.
      await page.keyboard.press('r');
      await page.evaluate(
        ({ position, heading, layers, preset }) => {
          const { sim, world } = window.__ALTITUDE__;
          if (preset) {
            // Hold solar time fixed. Spawn velocity already includes the ambient wind.
            world.time.rate = 0;
            world.setWeather(preset);
          }
          if (world) {
            world.water.visible = layers >= 1;
            world.settlements.visible = layers >= 2;
            world.forests.visible = layers >= 3;
          }
          sim.reset({
            position,
            heading,
            airspeed: 48,
            engineRunning: true,
            throttle: 0,
            onGround: false,
          });
        },
        { position, heading, layers, preset },
      );
    }
    await page.waitForTimeout(1250);
    if (audioState) {
      const actual = await page.evaluate(() => window.__ALTITUDE__.audio.context?.state);
      if (actual !== audioState) throw new Error(name + ': audio after reset is ' + actual);
    }
    const row = await page.evaluate(
      (profileGpu) =>
        new Promise((resolve, reject) => {
          const timeout = setTimeout(
            () => reject(new Error('No frames. Check pause or crash state.')),
            8000,
          );
          const { engine, sim, world } = window.__ALTITUDE__;
          const gl = engine.renderer.getContext();
          const timer = profileGpu && gl.getExtension('EXT_disjoint_timer_query_webgl2');
          const queries = [];
          const gaps = [];
          const start = performance.now();
          const ticks = sim.stats.stepsTotal;
          let last = start,
            done = false;
          // Sample the full render (including postprocessing) every third frame.
          // Defer readback so waiting for the GPU cannot inflate the measured gaps.
          if (timer) {
            gl.getParameter(timer.GPU_DISJOINT_EXT);
            engine.onUpdate(() => {
              if (done || gaps.length % 3) return;
              const query = gl.createQuery();
              gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
              queries.push(query);
            });
          }
          engine.onPostRender(() => {
            if (done) return;
            if (timer && gaps.length % 3 === 0) gl.endQuery(timer.TIME_ELAPSED_EXT);
            const now = performance.now();
            gaps.push(now - last);
            last = now;
            if (now - start < 3000) return;
            done = true;
            clearTimeout(timeout);
            gaps.sort((a, b) => a - b);
            const { calls, triangles } = engine.renderer.info.render;
            const gpu = [];
            if (timer && !gl.getParameter(timer.GPU_DISJOINT_EXT)) {
              for (const query of queries) {
                if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
                  gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
                }
              }
              gpu.sort((a, b) => a - b);
            }
            for (const query of queries) gl.deleteQuery(query);
            resolve({
              fps: +((gaps.length * 1000) / (now - start)).toFixed(1),
              p95ms: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1),
              ...(profileGpu && {
                gpuMedianMs: gpu.length ? +gpu[Math.floor(gpu.length / 2)].toFixed(2) : null,
                gpuSamples: gpu.length,
              }),
              hdr: engine.hdrActive,
              buffer: gl.drawingBufferWidth + '×' + gl.drawingBufferHeight,
              physicsHz: Math.round(((sim.stats.stepsTotal - ticks) * 1000) / (now - start)),
              calls,
              triangles,
              tiles: world?.terrain.count,
              crash: sim.getPhysicsState().crashed,
            });
          });
        }),
      args.includes('--gpu'),
    );
    if (preset) {
      const sample = await page.evaluate(() => {
        const { preset, wind, rain } = window.__ALTITUDE__.world.weather;
        return { preset, wind: Math.hypot(wind.x, wind.z), rain };
      });
      const wet = sample.rain > 0;
      const windy = sample.wind > 0;
      if (
        sample.preset !== preset ||
        wet !== (preset === 'rain') ||
        ((wet || preset === 'mountain') && !windy)
      )
        throw new Error(name + ': unexpected weather ' + JSON.stringify(sample));
      row.windMps = +sample.wind.toFixed(1);
      row.rain = +sample.rain.toFixed(2);
    }
    if (audioState) {
      // Sample Web Audio's render budget once at the end of each active run.
      row.renderCapacity = null;
      if (audioState === 'running' && contextId) {
        const data = await cdp.send('WebAudio.getRealtimeData', { contextId }).catch(() => null);
        const capacity = data?.realtimeData?.renderCapacity;
        if (Number.isFinite(capacity)) row.renderCapacity = +capacity.toFixed(4);
      }
    }
    rows.push({ name, ...row });
    if (row.crash) throw new Error('Crash during ' + name);
    if (layers === 3)
      await page.screenshot({
        path:
          'screenshots/' +
          (aircraft ? 'aircraft/' + aircraft + '-' : '') +
          (mobile ? 'mobile-' : '') +
          'bench-' +
          name +
          '.jpg',
        type: 'jpeg',
        quality: 91,
        scale: 'css',
      });
  }
  const coast = { x: -1300, y: 640, z: 1200 };
  if (audio) {
    const waitForAudio = (state) =>
      page.waitForFunction((s) => window.__ALTITUDE__.audio.context?.state === s, state);
    // Unlock audio with a real gesture before comparing the same two views.
    await page.keyboard.press('r');
    await waitForAudio('running');
    for (const view of ['coast', 'seat-coast']) {
      if (view === 'seat-coast') {
        await page.keyboard.press('c');
        await page.waitForFunction(
          () => window.__ALTITUDE__.engine.scene.getObjectByName('Cockpit')?.visible,
        );
      }
      if (weather) {
        for (const preset of ['scattered', 'clear', 'overcast', 'rain', 'mountain']) {
          await measure(view + '-' + preset, coast, 0.53, 3, 'running', preset);
        }
        continue;
      }
      for (const state of ['suspended', 'running']) {
        await page.keyboard.press('k');
        await waitForAudio(state);
        await measure(view + '-' + state, coast, 0.53, 3, state);
      }
    }
  } else {
    await measure('park');
    await page.locator('#quick-slalom').click();
    await page.locator('#course').waitFor();
    await measure('slalom');
    const forest = { x: 10200, y: 690, z: -3600 };
    const sea = { x: -1700, y: 45, z: 550 };
    async function cockpitFlights(eco) {
      if (!args.includes('--cockpit')) return;
      const prefix = eco ? 'eco-seat-' : 'seat-';
      await page.keyboard.press('c');
      await page.waitForFunction(
        () => window.__ALTITUDE__.engine.scene.getObjectByName('Cockpit')?.visible,
      );
      await measure(prefix + 'coast', coast, 0.53);
      await measure(prefix + 'forest', forest);
      await page.keyboard.press('Shift+c');
    }
    if (mobile) {
      await measure('eco', coast, 0.53);
      await measure('eco-forest', forest);
      if (args.includes('--sea')) await measure('eco-sea', sea, -1.35);
      await cockpitFlights(true);
      await page.keyboard.press('p');
      await page.getByRole('switch').tap();
      await page.keyboard.press('p');
    } else if (details.stagesMs) {
      await measure('terrain', coast, 0.53, 0);
      await measure('+water', coast, 0.53, 1);
      await measure('+towns', coast, 0.53, 2);
    }
    await measure('coast', coast, 0.53);
    await measure('lake', { x: 6200, y: 1100, z: 5600 }, 0.65);
    await measure('ridge', { x: 2500, y: 1750, z: -3800 }, 0.29);
    await measure('forest', forest);
    await cockpitFlights(false);
    if (args.includes('--lights')) {
      const approach = { x: 0, y: 35, z: -30 };
      const minutes = await page.evaluate(() => {
        const { time } = window.__ALTITUDE__.world;
        const previous = time.minutes;
        time.setTime(1350);
        return previous;
      });
      await measure('night-landing', approach);
      await page.keyboard.press('l');
      await measure('night-off', approach);
      await page.keyboard.press('l');
      await page.evaluate((t) => window.__ALTITUDE__.world.time.setTime(t), minutes);
    }
    if (args.includes('--sea')) {
      await measure('sea', sea, -1.35);
      await measure('surf', { x: -535, y: 85, z: 980 }, 0.18);
    }
    if (args.includes('--clouds')) {
      await measure('in-cloud', { x: 1450, y: 2040, z: -3500 });
      await measure('above-cloud', { ...coast, y: 3420 }, 0.53);
    }
    if (!mobile) {
      await page.keyboard.press('p');
      await page.getByRole('switch').click();
      await page.keyboard.press('p');
      await measure('eco-forest', forest);
      await measure('eco', coast, 0.53);
      if (args.includes('--sea')) await measure('eco-sea', sea, -1.35);
      await cockpitFlights(true);
    }
  }
  console.log('Quality', quality);
  console.table(rows);
} finally {
  await browser.close();
}
