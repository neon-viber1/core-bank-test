import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/features/**/*.test.{ts,tsx}', 'src/mocks/accounts/**/*.test.ts'],
    setupFiles: ['src/features/account-overview/test-setup.ts'],
  },
});
