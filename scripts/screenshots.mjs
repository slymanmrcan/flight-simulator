// Takes the seven required screenshots from docs/TEST_PLAN.md, section C.
// Requires the Vite development server.
// node scripts/screenshots.mjs [outDir] [--only=name,name] [--no-hud]
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import config from '../playwright.config.mjs';

const args = process.argv.slice(2);
const out = args.find((arg) => !arg.startsWith('--')) ?? 'screenshots/required';
const only = args
  .find((arg) => arg.startsWith('--only='))
  ?.slice(7)
  .split(',');

// Flight state is set through the dev-only hook, then the aircraft flies on by itself.
const shots = [
  { name: '1-pist', minutes: 1050, settle: 2500 },
  {
    name: '2-kiyi',
    minutes: 1050,
    spawn: { position: { x: -420, y: 75, z: 900 }, heading: 0.1, airspeed: 51, throttle: 0.75 },
  },
  {
    name: '3-vadi',
    minutes: 1000,
    spawn: {
      position: { x: 4400, y: 560, z: 4350 },
      heading: Math.PI / 2,
      airspeed: 51,
      throttle: 0.75,
    },
  },
  {
    name: '4-bulut',
    minutes: 1020,
    spawn: {
      position: { x: 2500, y: 2950, z: -3800 },
      heading: 0.29,
      airspeed: 55,
      throttle: 0.85,
    },
  },
  {
    name: '5-gun-batimi',
    minutes: 1140,
    spawn: {
      position: { x: 300, y: 190, z: 900 },
      heading: -0.95,
      airspeed: 51,
      throttle: 0.75,
    },
  },
  {
    name: '6-kokpit',
    minutes: 1020,
    cockpit: true,
    spawn: {
      position: { x: -1350, y: 420, z: 1100 },
      heading: 0.44,
      airspeed: 51,
      throttle: 0.75,
    },
  },
  {
    name: '7-yaklasma',
    minutes: 1050,
    flaps: 2,
    spawn: { position: { x: 0, y: 78, z: 620 }, heading: 0, airspeed: 36, throttle: 0.45 },
  },
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch(config.use.launchOptions);
const page = await browser.newPage({
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: 1,
});
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('response', (r) => r.status() >= 400 && errors.push(r.status() + ' ' + r.url()));
try {
  await page.goto(config.use.baseURL + '/#pist');
  await page.waitForFunction(() => window.__ALTITUDE__?.sim.stats.simTime > 0.5);
  if (args.includes('--no-hud')) await page.keyboard.press('u');
  let cockpit = false;
  for (const shot of shots) {
    if (only && !only.includes(shot.name)) continue;
    await page.keyboard.press('r');
    await page.waitForFunction(() => window.__ALTITUDE__.sim.stats.simTime > 0.2);
    await page.evaluate(({ minutes, spawn }) => {
      const { sim, world } = window.__ALTITUDE__;
      world.time.rate = 0;
      world.time.setTime(minutes);
      if (spawn) sim.reset({ ...spawn, onGround: false, engineRunning: true });
    }, shot);
    if (!!shot.cockpit !== cockpit) {
      await page.keyboard.press(shot.cockpit ? 'c' : 'Shift+C');
      cockpit = !!shot.cockpit;
    }
    for (let i = 0; i < (shot.flaps ?? 0); i++) await page.keyboard.press('f');
    if (shot.spawn) {
      // The pilot's lever is still at idle and pulls the engine back after a moment.
      // Wait for that, then open the throttle with the real key.
      await page.waitForFunction(() => window.__ALTITUDE__.sim.getPhysicsState().throttle < 0.1);
      await page.keyboard.down('w');
      await page.waitForFunction(
        (throttle) => window.__ALTITUDE__.sim.getPhysicsState().throttle >= throttle,
        shot.spawn.throttle,
      );
      await page.keyboard.up('w');
    }
    await page.waitForTimeout(shot.settle ?? 5000);
    const path = `${out}/${shot.name}.png`;
    await page.screenshot({ path });
    const info = await page.evaluate(() => {
      const s = window.__ALTITUDE__.sim.getPhysicsState();
      const { x, y, z } = s.position;
      return {
        at: [x, y, z].map(Math.round).join(', '),
        agl: Math.round(s.altitudeAGL),
        kt: Math.round(s.ias * 1.94384),
        crashed: s.crashed,
      };
    });
    console.log(path, info);
    if (info.crashed) throw new Error(shot.name + ': the aircraft crashed');
  }
} finally {
  await browser.close();
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
}
