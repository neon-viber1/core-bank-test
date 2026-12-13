import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
    include: ['src/**/*.test.{ts,tsx}', 'tests/*.test.ts'],
    // transfer-page.test.ts launches Chromium; run it with `pnpm test:transfer-page`.
    exclude: [...(process.env.TRANSFER_PAGE_TESTS ? [] : ['src/features/transfers/transfer-page.test.ts']), 'e2e/**', '**/harness/e2e/**', 'tests/e2e/**', 'src/**/*.browser.test.mjs', 'node_modules/**', 'dist/**', 'dist-activity/**'],
  },
});
