import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: ['e2e/*.spec.ts', 'tests/*.spec.ts'],
  testIgnore: ['src/features/audit/harness/**'],
  fullyParallel: false,
  reporter: 'list',
  use: {
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : {},
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
  },
  projects: [
    { name: 'portal', testMatch: 'portal.spec.ts', use: { baseURL: 'http://127.0.0.1:4173' } },
    { name: 'auth', testMatch: 'auth.spec.ts', use: { baseURL: 'http://127.0.0.1:4173' } },
    { name: 'portal-auth', testMatch: 'portal-auth.spec.ts', use: { baseURL: 'http://127.0.0.1:4175' } },
    { name: 'authorization', testMatch: 'authorization.spec.ts', use: { baseURL: 'http://127.0.0.1:4173' } },
    { name: 'beneficiaries', testMatch: 'beneficiaries.spec.ts', use: { baseURL: 'http://127.0.0.1:4173' } },
    { name: 'demo-controls', testMatch: 'demo-controls.spec.ts', use: { baseURL: 'http://127.0.0.1:4173' } },
    { name: 'spending', testMatch: 'spending.spec.ts', use: { baseURL: 'http://127.0.0.1:4173' } },
    ...['savings-goals', 'subscriptions', 'card-controls', 'monthly-statement', 'portal-pages', 'journeys'].map((name) => (
      { name, testMatch: `${name}.spec.ts`, use: { baseURL: 'http://127.0.0.1:4173' } }
    )),
    // The same four pages served from the production build.
    { name: 'built-app', testMatch: 'built-app.spec.ts', use: { baseURL: 'http://127.0.0.1:4175' } },
    { name: 'activity', testMatch: 'activity.spec.ts', use: { baseURL: 'http://127.0.0.1:4174' } },
  ],
  webServer: [
    {
      command: 'pnpm dev --host 127.0.0.1 --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: 'pnpm build:activity && PORT=4174 node tools/serve.mjs',
      url: 'http://127.0.0.1:4174/activity',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'pnpm build && pnpm preview --host 127.0.0.1 --port 4175 --strictPort',
      url: 'http://127.0.0.1:4175',
      reuseExistingServer: !process.env.CI,
      timeout: 90_000,
    },
  ],
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? './test-results',
});
