// Measure download size and time to the main menu on slower connections and processors.
// Serve the production build with the compression of the real server first:
// docker build -t altitude-bench . && docker run --rm -p 127.0.0.1:8099:8080 altitude-bench
// node scripts/startup-bench.mjs [--runs=5] [url]
import { chromium } from '@playwright/test';
import config from '../playwright.config.mjs';

const args = process.argv.slice(2);
const url = args.find((arg) => !arg.startsWith('--')) ?? 'http://127.0.0.1:8099/';
const runs = Number(args.find((arg) => arg.startsWith('--runs='))?.split('=')[1] ?? 5);
// Megabits per second, round trip in milliseconds, processor slowdown.
const profiles = [
  { name: 'Sınırsız', cpu: 1 },
  { name: 'Ev interneti', mbps: 20, rtt: 30, cpu: 1 },
  { name: 'Telefon 4G', mbps: 9, rtt: 60, cpu: 4 },
  { name: 'Yavaş 4G', mbps: 1.6, rtt: 150, cpu: 4 },
];
const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function open(browser, profile) {
  // A new context has an empty cache. The service worker downloads only after the menu opens.
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  if (profile.mbps) {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: profile.rtt,
      downloadThroughput: (profile.mbps * 1e6) / 8,
      uploadThroughput: (profile.mbps * 1e6) / 8,
    });
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
  const names = new Map();
  const files = new Map();
  cdp.on('Network.responseReceived', (e) =>
    names.set(e.requestId, new URL(e.response.url).pathname),
  );
  cdp.on('Network.loadingFinished', (e) => {
    const name = names.get(e.requestId);
    if (name) files.set(name, (files.get(name) ?? 0) + e.encodedDataLength);
  });
  await page.addInitScript(() => {
    window.stages = {};
    const mark = (name) => (window.stages[name] ??= Math.round(performance.now()));
    addEventListener('DOMContentLoaded', () => {
      const startup = document.getElementById('startup');
      new MutationObserver(() => {
        if (startup.hidden) mark('Menü');
        else mark(startup.querySelector('p').textContent);
      }).observe(startup, { attributes: true, childList: true, subtree: true });
    });
  });
  await page.goto(url);
  await page.waitForFunction(() => window.stages['Menü'], null, { timeout: 120_000 });
  const stages = await page.evaluate(() => ({
    'İlk görüntü': Math.round(performance.getEntriesByName('first-contentful-paint')[0].startTime),
    ...window.stages,
  }));
  await context.close();
  return { stages, files };
}

const browser = await chromium.launch(config.use.launchOptions);
try {
  await open(browser, profiles[0]); // Warm up the browser's own start.
  for (const profile of profiles) {
    const samples = [];
    for (let i = 0; i < runs; i++) samples.push(await open(browser, profile));
    if (profile === profiles[0]) {
      const files = [...samples[0].files].sort((a, b) => b[1] - a[1]);
      console.log('Açılışta indirilen (sıkıştırılmış bayt)');
      for (const [name, size] of files) console.log(String(size).padStart(9), name);
      console.log(String(files.reduce((sum, [, size]) => sum + size, 0)).padStart(9), 'TOPLAM');
    }
    console.log(`\n${profile.name}, ${runs} açılışın ortancası (ms)`);
    for (const stage of Object.keys(samples[0].stages)) {
      const values = samples.map((s) => s.stages[stage]).filter((v) => v !== undefined);
      console.log(String(median(values)).padStart(9), stage);
    }
  }
} finally {
  await browser.close();
}
