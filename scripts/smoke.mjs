import { chromium } from '@playwright/test';

// Quick render smoke check: node scripts/smoke.mjs [url] [outPng]
const url = (process.argv[2] ?? 'http://localhost:5173/') + '#pist'; // Skip the main menu.
const out = process.argv[3] ?? 'screenshots/smoke.png';

const browser = await chromium.launch({
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
page.on('requestfailed', (r) => logs.push(`[requestfailed] ${r.url()}`));
page.on('response', (r) => r.status() >= 400 && logs.push(`[http ${r.status()}] ${r.url()}`));

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(2000);
await page.keyboard.press('F3');
await page.waitForTimeout(1200);
const overlay = await page.locator('.debug-overlay').textContent();
const gl = await page.evaluate(() => {
  const c = document.createElement('canvas').getContext('webgl2');
  const ext = c?.getExtension('WEBGL_debug_renderer_info');
  return ext ? c.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
});
await page.screenshot({ path: out });
await browser.close();

console.log('GPU:', gl);
console.log('--- overlay ---\n' + overlay);
console.log('--- console ---\n' + (logs.join('\n') || '(none)'));
