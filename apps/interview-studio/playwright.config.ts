import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  timeout: 30_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5183',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  expect: { timeout: 10_000 },
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:5183',
    reuseExistingServer: true,
    timeout: 15_000,
  },
});
