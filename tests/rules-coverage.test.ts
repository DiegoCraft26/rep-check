import { describe, expect, it } from 'vitest';
import { RULES } from '../src/engine/rules';
import { loadManifest } from './helpers';

const manifest = loadManifest();

describe('cobertura de reglas en los 30 fixtures sintéticos', () => {
  it('las 12 reglas R01–R12 tienen al menos un caso esperado en el manifest', () => {
    expect(manifest.cases).toHaveLength(30);
    expect(manifest.synthetic_only).toBe(true);
    const ruleIds = RULES.map((r) => r.id);
    expect(ruleIds).toHaveLength(12);
    const byRule = new Map<string, Set<string>>(ruleIds.map((id) => [id, new Set<string>()]));
    const allCodes = new Set<string>();
    for (const c of manifest.cases) {
      for (const code of c.expected.alertCodes) {
        allCodes.add(code);
        const rule = code.slice(0, 3);
        expect(byRule.has(rule), `${c.id}: ${code}`).toBe(true);
        expect(code).toMatch(/^R\d{2}:[A-Z0-9_]+$/);
        byRule.get(rule)!.add(c.id);
      }
    }
    for (const rule of ruleIds) {
      expect(byRule.get(rule)!.size, `regla sin fixture: ${rule}`).toBeGreaterThanOrEqual(1);
    }
    expect(allCodes.size).toBeGreaterThanOrEqual(18);
    // Casos característicos de reglas clave
    expect(byRule.get('R08')!.size).toBeGreaterThanOrEqual(2); // sobrepago y excedida
    expect(byRule.get('R07')!.size).toBeGreaterThanOrEqual(3); // orden, saldo anterior, parcialidades
    expect(byRule.get('R12')!.size).toBeGreaterThanOrEqual(2); // relacionada y sin relación
  });

  it('los 30 casos tienen archivos existentes, expected completo y sin UUID repetido entre casos', () => {
    expect(manifest.generated_by).toContain('fixtures/generate.py');
    expect(manifest.tolerance).toBe(0.01);
    const caseIds = new Set<string>();
    const uuids = new Set<string>();
    let fileCount = 0;
    for (const c of manifest.cases) {
      expect(caseIds.has(c.id), c.id).toBe(false);
      caseIds.add(c.id);
      expect(c.files.length).toBeGreaterThan(0);
      for (const f of c.files) fileCount++;
      expect(c.expected).toHaveProperty('invoices');
      expect(c.expected).toHaveProperty('alertCodes');
      expect(c.expected).toHaveProperty('fileErrors');
      expect(c.expected).toHaveProperty('orphanUuids');
      expect(typeof c.expected.paymentDocs).toBe('number');
      for (const inv of c.expected.invoices) {
        expect(inv.uuid).toMatch(/^[0-9A-F-]{36}$/);
        expect(uuids.has(inv.uuid), `UUID repetido ${inv.uuid}`).toBe(false);
        uuids.add(inv.uuid);
        expect(['PAGADA', 'PARCIAL', 'SIN_REP', 'NO_PPD', 'EXCEDIDA', 'REVISAR']).toContain(inv.status);
        expect(inv.pagado).toMatch(/^-?\d+\.\d{2}$/);
        expect(inv.saldo).toMatch(/^-?\d+\.\d{2}$/);
      }
    }
    expect(caseIds.size).toBe(30);
    expect(fileCount).toBe(65);
    expect(uuids.size).toBe(30);
  });
});
