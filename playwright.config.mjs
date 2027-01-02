import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5173';
export default defineConfig({
  testDir: './scripts',
  testMatch: '**/*.spec.mjs',
  timeout: 120_000,
  use: {
    baseURL,
    viewport: { width: 1600, height: 900 },
    // Other programs on this computer must not change the picture halfway through a test.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: baseURL,
          localStorage: [{ name: 'altitude-settings', value: '{"quality":"medium"}' }],
        },
      ],
    },
    launchOptions:
      process.platform === 'darwin'
        ? { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }
        : {},
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort',
    url: baseURL,
    reuseExistingServer: true,
  },
});
