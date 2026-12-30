import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { processXmlFiles } from '../src/engine/reconcile';
import { FIXTURES_DIR, loadManifest, readCaseInputs } from './helpers';
import fs from 'node:fs';
import path from 'node:path';

const manifest = loadManifest();

describe('30 fixtures sintéticos con resultado esperado', () => {
  it('el manifest declara exactamente 30 casos y solo datos sintéticos', () => {
    expect(manifest.cases).toHaveLength(30);
    expect(manifest.synthetic_only).toBe(true);
    const ids = new Set(manifest.cases.map((c) => c.id));
    expect(ids.size).toBe(30);
  });

  it('el generador fixtures/generate.py está sincronizado con los XML y el manifest', () => {
    const out = execFileSync('python3', [path.join(FIXTURES_DIR, 'generate.py'), '--check'], {
      encoding: 'utf-8',
    });
    expect(out).toContain('FIXTURES OK');
  });

  it('cada caso tiene archivos XML presentes y no contiene datos reales', () => {
    for (const c of manifest.cases) {
      expect(c.files.length).toBeGreaterThan(0);
      for (const rel of c.files) {
        const full = path.join(FIXTURES_DIR, 'xml', rel);
        expect(fs.existsSync(full)).toBe(true);
        const text = fs.readFileSync(full, 'utf-8');
        if (text.includes('Nombre="')) {
          expect(text).toContain('SIN DATOS REALES');
        }
      }
    }
  });

  it.each(manifest.cases.map((c) => [c.id, c] as const))(
    'caso %s cumple el resultado esperado',
    (_id, fixture) => {
      const result = processXmlFiles(readCaseInputs(fixture.id));
      const expected = fixture.expected;

      const actualInvoices = result.invoices
        .map((i) => ({
          uuid: i.uuid,
          status: i.status,
          pagado: i.pagado,
          saldo: i.saldo,
          moneda: i.moneda,
        }))
        .sort((a, b) => a.uuid.localeCompare(b.uuid));
      const expectedInvoices = [...expected.invoices].sort((a, b) =>
        a.uuid.localeCompare(b.uuid),
      );
      expect(actualInvoices).toEqual(expectedInvoices);

      const alertCodes = [...new Set(result.alerts.map((a) => a.code))].sort();
      expect(alertCodes).toEqual([...expected.alertCodes].sort());

      const fileErrors = result.fileErrors.map((e) => e.file).sort();
      expect(fileErrors).toEqual([...expected.fileErrors].sort());

      const orphanUuids = result.orphans.map((o) => o.uuid).sort();
      expect(orphanUuids).toEqual([...expected.orphanUuids].sort());

      expect(result.payments).toHaveLength(expected.paymentDocs);
      expect(result.rulesVersion).toBe('1.1.0');
      expect(result.filesProcessed).toBe(fixture.files.length);
    },
  );
});
