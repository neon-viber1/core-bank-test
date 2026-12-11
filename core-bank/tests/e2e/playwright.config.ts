import { defineConfig, devices } from '@playwright/test';
import { resolve } from 'node:path';

const artifactDirectory = resolve(process.env.ARTIFACT_DIR ?? 'test-results');

export default defineConfig({
  testDir: './test',
  outputDir: resolve(artifactDirectory, 'results'),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: resolve(artifactDirectory, 'playwright-report'), open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'pnpm start',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
