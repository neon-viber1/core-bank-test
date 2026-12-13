import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
    include: ['src/**/*.test.{ts,tsx}', 'tests/*.test.ts'],
    exclude: ['src/features/transfers/*.test.ts', 'e2e/**', 'tests/e2e/**', 'node_modules/**', 'dist/**', 'dist-activity/**'],
  },
});
