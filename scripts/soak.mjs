// Long flight with aircraft, route, weather and quality changes. Watches for growing memory.
// Requires the Vite development server: node scripts/soak.mjs [minutes] [url]
import { chromium } from '@playwright/test';
import config from '../playwright.config.mjs';

const minutes = Number(process.argv[2] ?? 10);
const url = process.argv[3] ?? config.use.baseURL + '/';
const browser = await chromium.launch(config.use.launchOptions);
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  // Count WebGL objects and their bytes at the source. Three.js only counts what it still knows
  // about, so a buffer that it forgot without deleting would stay invisible in its own numbers.
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const live = (window.glLive = new Map());
    const bound = new Map();
    const texel = (format) => {
      const size = { [gl.R8]: 1, [gl.R16F]: 2, [gl.RG8]: 2, [gl.RGBA16F]: 8, [gl.RGBA32F]: 16 };
      return size[format] ?? 4;
    };
    const wrap = (name, after) => {
      const original = gl[name];
      gl[name] = function (...args) {
        const result = original.apply(this, args);
        after(args, result);
        return result;
      };
    };
    for (const kind of ['Buffer', 'Texture', 'Renderbuffer', 'Framebuffer', 'VertexArray']) {
      wrap('create' + kind, (_, object) => live.set(object, { kind, bytes: 0, levels: {} }));
      wrap('delete' + kind, ([object]) => live.delete(object));
    }
    for (const kind of ['Buffer', 'Texture', 'Renderbuffer'])
      wrap('bind' + kind, ([target, object]) => bound.set(kind + target, object));
    const face = (target) =>
      target >= gl.TEXTURE_CUBE_MAP_POSITIVE_X && target <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z
        ? gl.TEXTURE_CUBE_MAP
        : target;
    const store = (kind, target, bytes, level = 0) => {
      const entry = live.get(bound.get(kind + target));
      if (!entry) return;
      entry.levels[level] = bytes;
      entry.bytes = Object.values(entry.levels).reduce((sum, n) => sum + n, 0);
    };
    wrap('bufferData', ([target, data]) =>
      store('Buffer', target, typeof data === 'number' ? data : (data?.byteLength ?? 0)),
    );
    wrap('renderbufferStorage', ([target, format, w, h]) =>
      store('Renderbuffer', target, w * h * texel(format)),
    );
    wrap('renderbufferStorageMultisample', ([target, samples, format, w, h]) =>
      store('Renderbuffer', target, w * h * texel(format) * Math.max(1, samples)),
    );
    wrap('texStorage2D', ([target, levels, format, w, h]) =>
      store('Texture', target, w * h * texel(format) * (levels > 1 ? 4 / 3 : 1)),
    );
    wrap('texStorage3D', ([target, levels, format, w, h, d]) =>
      store('Texture', target, w * h * d * texel(format) * (levels > 1 ? 4 / 3 : 1)),
    );
    wrap('texImage2D', ([target, level, format, w, h]) => {
      if (typeof h === 'number' && w > 4)
        store('Texture', face(target), w * h * texel(format), target + '/' + level);
    });
  });
  await page.goto(url + '#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 1);

  const fly = async (seconds) => {
    await page.evaluate(() => {
      window.frames = 0;
      if (!window.counting) window.__ALTITUDE__.engine.onPostRender(() => window.frames++);
      window.counting = true;
      window.since = performance.now();
    });
    await page.waitForTimeout(seconds * 1000);
    return page.evaluate(() => (window.frames * 1000) / (performance.now() - window.since));
  };
  const depart = async (id, aircraft, weather) => {
    await page.keyboard.press('p');
    if (weather) await page.locator('#weather').selectOption(weather);
    if (aircraft) await page.locator(`[data-aircraft=${aircraft}]`).click();
    await page.locator(`[data-action=${id}]`).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
  };
  // Always compare the same parked view, so that scenery in sight does not count as a leak.
  const sample = async () => {
    await depart('main', 'c172', 'scattered');
    await page.waitForTimeout(1500);
    await cdp.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(300);
    await cdp.send('HeapProfiler.collectGarbage');
    // Every aircraft runs its own JSBSim instance. Count those still alive after collection.
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: 'WebAssembly.Memory.prototype',
    });
    const { objects } = await cdp.send('Runtime.queryObjects', {
      prototypeObjectId: result.objectId,
    });
    const live = await cdp.send('Runtime.callFunctionOn', {
      objectId: objects.objectId,
      functionDeclaration:
        'function () { return { count: this.length, bytes: this.reduce((n, m) => n + m.buffer.byteLength, 0) }; }',
      returnByValue: true,
    });
    await cdp.send('Runtime.releaseObject', { objectId: objects.objectId });
    const { metrics } = await cdp.send('Performance.getMetrics');
    const metric = (name) => metrics.find((m) => m.name === name).value;
    const gpu = await page.evaluate(() => {
      const { info } = window.__ALTITUDE__.engine.renderer;
      return {
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        programs: info.programs.length,
        glObjects: window.glLive.size,
        gpuMB: [...window.glLive.values()].reduce((sum, { bytes }) => sum + bytes, 0) / 2 ** 20,
      };
    });
    return {
      heapMB: metric('JSHeapUsedSize') / 2 ** 20,
      wasm: live.result.value.count,
      wasmMB: live.result.value.bytes / 2 ** 20,
      nodes: metric('Nodes'),
      listeners: metric('JSEventListeners'),
      ...gpu,
    };
  };

  // The C172 flies in every sample, newly built each time.
  const planes = ['poyraz', 'toros', 'simsek'];
  const skies = ['rain', 'mountain', 'clear', 'overcast'];
  const rows = [];
  const end = Date.now() + minutes * 60_000;
  for (let lap = 0; lap === 0 || Date.now() < end; lap++) {
    const plane = planes[lap % planes.length];
    const began = Date.now();
    await depart('bay', plane, skies[lap % skies.length]);
    const fps = await fly(14);
    await page.keyboard.press('m');
    await page.waitForTimeout(400);
    await page.keyboard.press('m');
    // Visit all five cameras. The cockpit model is only built when it is first seen.
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('c');
      await page.waitForTimeout(300);
    }
    await depart('ridge');
    await fly(10);
    await depart('slalom');
    await fly(10);
    // Switching the quality releases and rebuilds the render targets, also in flight.
    await page.evaluate((steps) => {
      const { adaptive, engine } = window.__ALTITUDE__;
      if (!window.visited) engine.onPostRender(() => window.walking());
      // Report a slow frame rate until the automatic quality has visited every step.
      const { sample } = adaptive;
      adaptive.sample = (_, fps) => sample.call(adaptive, 1 / 20, fps);
      window.visited = new Set();
      window.walking = () => {
        window.visited.add(adaptive.step);
        if (window.visited.size > steps) delete adaptive.sample;
      };
    }, 4);
    await page.waitForFunction(() => window.visited.size > 4, null, { timeout: 60_000 });
    await page.keyboard.press('p');
    await page.locator('.actions [data-action=settings]').click();
    for (const quality of ['ultra', 'low', 'high', 'medium', 'auto'])
      await page.locator('#quality').selectOption(quality);
    await page.keyboard.press('Escape');
    await page.locator('#power-mode').click();
    await page.locator('#power-mode').click();
    await page.getByRole('button', { name: 'Ana menü' }).click();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Pistten başla' }).click();
    const row = { lap, plane, seconds: 0, fps, ...(await sample()) };
    row.seconds = Math.round((Date.now() - began) / 1000);
    for (const key of ['fps', 'heapMB', 'wasmMB', 'gpuMB']) row[key] = Number(row[key].toFixed(1));
    rows.push(row);
    console.log(JSON.stringify(row));
  }
  console.table(rows);

  // The first laps fill caches for every aircraft and weather. Compare laps after that.
  const settled = rows.slice(skies.length);
  if (settled.length >= 4) {
    const half = Math.floor(settled.length / 2);
    const mean = (list, key) => list.reduce((sum, row) => sum + row[key], 0) / list.length;
    const problems = [];
    for (const [key, allowed] of [
      ['heapMB', 3],
      ['wasmMB', 1],
      ['nodes', 30],
      ['listeners', 2],
      ['geometries', 2],
      ['textures', 1],
      ['programs', 1],
      ['glObjects', 6],
      ['gpuMB', 3],
    ]) {
      const growth = mean(settled.slice(-half), key) - mean(settled.slice(0, half), key);
      console.log(key, 'artış', growth.toFixed(2));
      if (growth > allowed) problems.push(`${key} +${growth.toFixed(1)}`);
    }
    if (problems.length) errors.push('Büyüyen kaynaklar: ' + problems.join(', '));
  } else console.log('Artış karşılaştırması için en az 8 tur (yaklaşık 7 dakika) gerekir.');
} finally {
  await browser.close();
}
if (errors.length) {
  console.error(errors);
  process.exitCode = 1;
} else console.log('Uzun uçuş tamamlandı, hata yok.');
