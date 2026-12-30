import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['stress/**/*.test.ts'],
    testTimeout: 120000,
    hookTimeout: 30000,
    reporters: ['default'],
  },
});
