import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RULES, RULES_VERSION } from '../src/engine/rules';
import { ROOT } from './helpers';

function engineSource(): string {
  const dir = path.join(ROOT, 'src', 'engine');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => fs.readFileSync(path.join(dir, f), 'utf-8'))
    .join('\n');
}

function emittedCodes(src: string): Set<string> {
  const codes = new Set<string>();
  for (const m of src.matchAll(/R\d{2}:[A-Z0-9_]+/g)) codes.add(m[0]);
  for (const m of src.matchAll(/errorResult\(\s*[^,]+,\s*'(R\d{2})'\s*,\s*'([A-Z0-9_]+)'/g)) {
    codes.add(`${m[1]}:${m[2]}`);
  }
  for (const m of src.matchAll(/zipError\(\s*[^,]+,\s*'([A-Z0-9_]+)'/g)) {
    codes.add(`R01:${m[1]}`);
  }
  for (const m of src.matchAll(/ruleId:\s*'(R\d{2})'\s*,\s*code:\s*'([A-Z0-9_:]+)'/g)) {
    codes.add(m[2].includes(':') ? m[2] : `${m[1]}:${m[2]}`);
  }
  return codes;
}

describe('consistencia de reglas y RULES.md', () => {
  const rulesMd = fs.readFileSync(path.join(ROOT, 'RULES.md'), 'utf-8');
  const src = engineSource();
  const emitted = emittedCodes(src);
  const docCodes = new Set(rulesMd.match(/R\d{2}:[A-Z0-9_]+/g) ?? []);

  it('cada código emitido por el motor está documentado en RULES.md', () => {
    expect(emitted.size).toBeGreaterThanOrEqual(25);
    const missing = [...emitted].filter(
      (code) => !docCodes.has(code) && ![...docCodes].some((d) => d.endsWith('_') && code.startsWith(d)),
    );
    expect(missing, `Códigos sin documentar: ${missing.join(', ')}`).toEqual([]);
  });

  it('documenta exactamente las 12 reglas y la versión vigente', () => {
    expect(RULES).toHaveLength(12);
    expect(RULES.map((r) => r.id)).toEqual(
      Array.from({ length: 12 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`),
    );
    for (const rule of RULES) {
      expect(rulesMd).toContain(`## ${rule.id} — ${rule.title}`);
    }
    expect(rulesMd).toContain(`**Versión de reglas:** \`${RULES_VERSION}\``);
  });

  it('todos los códigos documentados usan una regla existente y formato válido', () => {
    const ids = new Set<string>(RULES.map((r) => r.id));
    for (const code of docCodes) {
      expect(code, code).toMatch(/^R\d{2}:[A-Z0-9_]+$/);
      expect(ids.has(code.slice(0, 3)), code).toBe(true);
    }
    // La tabla de referencia rápida lista todas las reglas
    const quick = rulesMd.slice(rulesMd.indexOf('## Códigos de alerta'));
    for (const rule of RULES) expect(quick).toContain(`| ${rule.id} |`);
  });
});
