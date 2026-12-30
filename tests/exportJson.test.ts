import { describe, expect, it } from 'vitest';
import { Decimal } from 'decimal.js';
import { buildJsonExport, JSON_SCHEMA } from '../src/engine/exportJson';
import { processXmlFiles } from '../src/engine/reconcile';
import { readAllFixtureXml, readCaseInputs } from './helpers';

const allResult = processXmlFiles(readAllFixtureXml());

describe('exportación JSON de resultados', () => {
  it('incluye schema, versión de reglas, resumen y colecciones completas', () => {
    const parsed = JSON.parse(buildJsonExport(allResult));
    expect(parsed.schema).toBe(JSON_SCHEMA);
    expect(parsed.app).toBe('rep-check');
    expect(parsed.rulesVersion).toBe('1.1.0');
    expect(parsed.filesProcessed).toBe(65);
    expect(parsed.summary).toEqual(allResult.summary);
    expect(parsed.invoices).toHaveLength(30);
    expect(parsed.payments).toHaveLength(26);
    expect(parsed.alerts).toHaveLength(24);
    expect(parsed.fileErrors).toHaveLength(6);
    expect(parsed.egresos).toHaveLength(2);
    expect(parsed.orphans).toHaveLength(1);
    expect(parsed.invoices.find((i: any) => i.uuid === '10025000-0000-4000-8000-000000000001').pagado).toBe('1000.00');
  });

  it('es determinista y no incluye tiempos de ejecución ni marcas de tiempo', () => {
    const a = buildJsonExport(allResult);
    const b = buildJsonExport(processXmlFiles(readAllFixtureXml()));
    expect(a).toBe(b);
    expect(a).not.toContain('elapsedMs');
    expect(a).not.toContain('generatedAt');
    expect(a.endsWith('\n')).toBe(true);
  });

  it('los totales del JSON coinciden con la suma exacta de facturas MXN', () => {
    const parsed = JSON.parse(buildJsonExport(allResult));
    let facturado = new Decimal(0);
    let pagado = new Decimal(0);
    let saldo = new Decimal(0);
    for (const inv of parsed.invoices) {
      if (inv.moneda === 'MXN') {
        facturado = facturado.plus(inv.total);
        pagado = pagado.plus(inv.pagado);
        saldo = saldo.plus(inv.saldo);
      }
    }
    expect(parsed.summary.facturadoMxn).toBe(facturado.toFixed(2));
    expect(parsed.summary.pagadoMxn).toBe(pagado.toFixed(2));
    expect(parsed.summary.saldoMxn).toBe(saldo.toFixed(2));
    expect(parsed.alerts).toHaveLength(parsed.summary.alertasTotal);
  });

  it('lote vacío produce JSON válido con ceros y arreglos vacíos', () => {
    const parsed = JSON.parse(buildJsonExport(processXmlFiles([])));
    expect(parsed.schema).toBe(JSON_SCHEMA);
    expect(parsed.invoices).toEqual([]);
    expect(parsed.payments).toEqual([]);
    expect(parsed.alerts).toEqual([]);
    expect(parsed.summary.facturasTotal).toBe(0);
    expect(parsed.summary.facturadoMxn).toBe('0.00');
  });

  it('escapa correctamente nombres con comillas, saltos de línea y Unicode', () => {
    const inputs = readCaseInputs('01-pagada-total').map((f) => ({
      ...f,
      name: f.name === 'factura.xml' ? 'fac"tura\n<&>.xml' : f.name,
    }));
    const parsed = JSON.parse(buildJsonExport(processXmlFiles(inputs)));
    expect(parsed.invoices[0].file).toBe('fac"tura\n<&>.xml');
  });
});
