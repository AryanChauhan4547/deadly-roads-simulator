import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.mjs', 'tests/integration/**/*.test.ts'],
    globals: false,
    testTimeout: 15000,
  },
});
