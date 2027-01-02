// Show where each frame spends its time and memory. Requires the Vite development server:
// node scripts/profile.mjs [--mobile] [--quality=high] [url]
import { chromium } from '@playwright/test';
import config from '../playwright.config.mjs';

const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1];
const mobile = args.includes('--mobile');
const url = args.find((arg) => !arg.startsWith('--')) ?? config.use.baseURL + '/';
const seconds = Number(option('seconds') ?? 8);
const routes = {
  coast: { position: { x: -1300, y: 640, z: 1200 }, heading: 0.53 },
  forest: { position: { x: 10200, y: 690, z: -3600 }, heading: 0 },
  ridge: { position: { x: 2500, y: 1750, z: -3800 }, heading: 0.29 },
};

/** Total a tree of samples by function and by source file. */
function tally(entries) {
  const totals = new Map();
  for (const [key, value] of entries) totals.set(key, (totals.get(key) ?? 0) + value);
  return [...totals].sort((a, b) => b[1] - a[1]);
}
const place = ({ functionName, url: source, lineNumber }) => {
  const file = source.split('?')[0].split('/').pop() || 'tarayıcı';
  return `${functionName || '(adsız)'} · ${file}:${lineNumber + 1}`;
};

const browser = await chromium.launch(config.use.launchOptions);
try {
  const page = await browser.newPage({
    viewport: mobile ? { width: 844, height: 390 } : { width: 1440, height: 900 },
    deviceScaleFactor: mobile ? 3 : 2,
    isMobile: mobile,
    hasTouch: mobile,
  });
  page.on('pageerror', (error) => {
    console.error(error);
    process.exitCode = 1;
  });
  // Time the animation callbacks themselves, which excludes waiting for the display.
  await page.addInitScript(
    (quality) => {
      localStorage.setItem('altitude-settings', JSON.stringify({ quality, powerSaving: false }));
      window.work = [];
      const request = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) =>
        request((time) => {
          const start = performance.now();
          callback(time);
          window.work.push(performance.now() - start);
        });
    },
    option('quality') ?? 'medium',
  );
  const cdp = await page.context().newCDPSession(page);
  await page.goto(url + '#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 1);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });

  const rows = [];
  for (const [name, route] of Object.entries(routes)) {
    for (const cockpit of name === 'coast' ? [false, true] : [false]) {
      if (cockpit) await page.keyboard.press('c');
      await page.evaluate(
        (route) =>
          window.__ALTITUDE__.sim.reset({
            ...route,
            airspeed: 51,
            throttle: 0.75,
            engineRunning: true,
            onGround: false,
          }),
        route,
      );
      await page.waitForTimeout(1500);
      await cdp.send('HeapProfiler.startSampling', {
        samplingInterval: 4096,
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true,
      });
      await page.evaluate(() => (window.work = []));
      await cdp.send('Profiler.start');
      await page.waitForTimeout(seconds * 1000);
      const { profile } = await cdp.send('Profiler.stop');
      const work = await page.evaluate(() => window.work);
      const heap = await cdp.send('HeapProfiler.stopSampling');
      if (await page.evaluate(() => window.__ALTITUDE__.sim.getPhysicsState().crashed))
        throw new Error(name + ': kaza');

      const frames = work.length;
      work.sort((a, b) => a - b);
      const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
      const samples = profile.samples.map((id, i) => [
        place(nodes.get(id).callFrame),
        profile.timeDeltas[i] / 1000 / frames,
      ]);
      const idle = /^\((idle|program|root)\)/;
      const busy = tally(samples.filter(([key]) => !idle.test(key)));
      const allocations = [];
      const walk = (node) => {
        allocations.push([place(node.callFrame), node.selfSize / 1024 / frames]);
        node.children.forEach(walk);
      };
      walk(heap.profile.head);
      const allocated = tally(allocations);
      const sum = (list) => list.reduce((total, [, value]) => total + value, 0);
      const label = name + (cockpit ? ' (kokpit)' : '');
      rows.push({
        rota: label,
        'kare/sn': +(frames / seconds).toFixed(1),
        'JS ms (ort.)': +(sum(work.map((ms) => [0, ms])) / frames).toFixed(2),
        'JS ms (p95)': +work[Math.floor(frames * 0.95)].toFixed(2),
        'JS ms (en uzun)': +work.at(-1).toFixed(2),
        'çöp toplama ms/kare': +(
          busy.find(([key]) => key.startsWith('(garbage'))?.[1] ?? 0
        ).toFixed(3),
        'ayrılan KB/kare': +sum(allocated).toFixed(1),
      });
      console.log(`\n${label}: kare başına en çok süren işlevler (ms)`);
      for (const [key, ms] of busy.slice(0, 14)) console.log(ms.toFixed(3).padStart(8), key);
      console.log(`${label}: kare başına en çok bellek ayıranlar (KB)`);
      for (const [key, kb] of allocated.slice(0, 8)) console.log(kb.toFixed(2).padStart(8), key);
      if (cockpit) await page.keyboard.press('Shift+c');
    }
  }
  console.table(rows);
} finally {
  await browser.close();
}
