import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import Ajv from 'ajv';
import { Decimal } from 'decimal.js';
import { buildJsonExport, JSON_SCHEMA } from '../src/engine/exportJson';
import { processXmlFiles } from '../src/engine/reconcile';
import { ROOT, readAllFixtureXml, readCaseInputs } from './helpers';

const allResult = processXmlFiles(readAllFixtureXml());
const schema = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs', 'schema-conciliacion-v1.json'), 'utf-8'),
);
const ajv = new Ajv({ allErrors: true, strict: false });
const validate = ajv.compile(schema);

describe('exportación JSON de resultados', () => {
  it('incluye schema, versión de reglas, resumen y colecciones completas', () => {
    const parsed = JSON.parse(buildJsonExport(allResult));
    expect(parsed.schema).toBe(JSON_SCHEMA);
    expect(parsed.app).toBe('rep-check');
    expect(parsed.rulesVersion).toBe('1.2.0');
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

  it('el JSON exportado cumple el JSON Schema docs/schema-conciliacion-v1.json', () => {
    const full = JSON.parse(buildJsonExport(allResult));
    expect(validate(full), JSON.stringify(validate.errors)).toBe(true);
    const empty = JSON.parse(buildJsonExport(processXmlFiles([])));
    expect(validate(empty), JSON.stringify(validate.errors)).toBe(true);
  });

  it('el JSON Schema rechaza documentos inválidos (schema, estado y severidad)', () => {
    const badSchema = { ...JSON.parse(buildJsonExport(allResult)), schema: 'otro/v9' };
    expect(validate(badSchema)).toBe(false);
    const badStatus = JSON.parse(buildJsonExport(allResult));
    badStatus.invoices[0].status = 'VOLADORA';
    expect(validate(badStatus)).toBe(false);
    const badAlert = JSON.parse(buildJsonExport(allResult));
    badAlert.alerts[0].severity = 'fatal';
    expect(validate(badAlert)).toBe(false);
    expect(validate({ schema: 'rep-check/conciliacion/v1' })).toBe(false);
  });
});
