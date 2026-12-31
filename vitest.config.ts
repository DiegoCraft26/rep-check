import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
    reporters: ['default'],
    coverage: {
      provider: 'v8',
      include: ['src/engine/**/*.ts', 'src/revisor/**/*.ts'],
      // ui.ts dibuja en el navegador: la cubre e2e/revisor.spec.ts.
      exclude: ['src/engine/types.ts', 'src/revisor/tipos.ts', 'src/revisor/ui.ts'],
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
      thresholds: {
        statements: 95,
        branches: 90,
        functions: 95,
        lines: 95,
      },
    },
  },
});
