import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './helpers';

const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

describe('configuración de integración continua', () => {
  const ci = read('.github/workflows/ci.yml');
  const pkg = JSON.parse(read('package.json'));

  it('el workflow ejecuta fixtures, cobertura, estrés, build y e2e en push/PR a main', () => {
    expect(ci).toContain('push:');
    expect(ci).toContain('branches: [main]');
    expect(ci).toContain('pull_request:');
    expect(ci).toContain('node-version: 22');
    expect(ci).toContain('python3 fixtures/generate.py --check');
    expect(ci).toContain('npm ci');
    expect(ci).toContain('npm run test:coverage');
    expect(ci).toContain('npm run stress');
    expect(ci).toContain('npm run build');
    expect(ci).toContain('npx playwright install --with-deps chromium');
    expect(ci).toContain('npm run test:e2e');
    expect(ci).toContain('actions/checkout@v7');
    expect(ci).toContain('actions/setup-node@v7');
  });

  it('los scripts locales referenciados por CI y la documentación existen', () => {
    for (const script of [
      'build',
      'preview',
      'test',
      'test:coverage',
      'test:e2e',
      'fixtures',
      'verify',
      'screenshots',
      'smoke:live',
      'stress',
      'deploy',
      'audit',
    ]) {
      expect(pkg.scripts[script], script).toBeTruthy();
    }
    expect(pkg.scripts['test:coverage']).toBe('vitest run --coverage');
    expect(pkg.scripts.stress).toBe('vitest run --config vitest.stress.config.ts');
    expect(fs.existsSync(path.join(ROOT, 'vitest.stress.config.ts'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'stress', 'stress.test.ts'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'scripts', 'smoke-live.mjs'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'scripts', 'check-docs.py'))).toBe(true);
    expect(read('scripts/verify.sh')).toContain('python3 scripts/check-docs.py');
    expect(fs.existsSync(path.join(ROOT, 'scripts', 'screenshots.mjs'))).toBe(true);
  });
});
