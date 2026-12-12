import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: 'pnpm build && node tools/serve.mjs',
    url: 'http://127.0.0.1:4173/activity',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
