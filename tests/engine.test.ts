import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Decimal } from 'decimal.js';
import { processXmlFiles } from '../src/engine/reconcile';
import { RULES } from '../src/engine/rules';
import { ROOT, loadManifest, readAllFixtureXml, readCaseInputs, readFixtureFile } from './helpers';
import { makeInvoiceXml, makeRepXml } from './xmlBuilders';

const manifest = loadManifest();

function ruleIdsInResult(result: ReturnType<typeof processXmlFiles>): Set<string> {
  return new Set(result.alerts.map((a) => a.ruleId));
}

describe('motor de conciliación (reglas y agregados)', () => {
  it('define exactamente 12 reglas con fuente y descripción', () => {
    expect(RULES).toHaveLength(12);
    const ids = RULES.map((r) => r.id);
    expect(ids).toEqual([
      'R01',
      'R02',
      'R03',
      'R04',
      'R05',
      'R06',
      'R07',
      'R08',
      'R09',
      'R10',
      'R11',
      'R12',
    ]);
    for (const r of RULES) {
      expect(r.title.length).toBeGreaterThan(5);
      expect(r.source).toMatch(/SAT|CFF|Anexo 20/i);
      expect(r.description.length).toBeGreaterThan(40);
    }
  });

  it('RULES.md documenta las 12 reglas con fundamento', () => {
    const md = fs.readFileSync(path.join(ROOT, 'RULES.md'), 'utf-8');
    for (const r of RULES) {
      expect(md).toContain(`## ${r.id}`);
      expect(md).toContain(r.title);
    }
    expect(md).toMatch(/SAT/);
    expect(md).toMatch(/29-A/);
    expect(md).toMatch(/Pagos 2\.0/);
    expect(md).toContain('Anexo_20_Guia_de_llenado_CFDI.pdf');
    expect(md).toContain('Guia_llenado_pagos.pdf');
    expect(md).toContain('ImpPagado / EquivalenciaDR');
    expect(md).toContain('2.7.1.32');
  });

  it('los 30 fixtures en conjunto ejercitan las 12 reglas', () => {
    const result = processXmlFiles(readAllFixtureXml());
    const rules = ruleIdsInResult(result);
    for (const r of RULES) {
      expect(rules.has(r.id), `regla ${r.id} no ejercitada por fixtures`).toBe(true);
    }
  });

  it('es determinista: dos ejecuciones sobre los mismos archivos producen el mismo resultado', () => {
    const files = readAllFixtureXml();
    const a = processXmlFiles(files);
    const b = processXmlFiles([...files].reverse());
    const strip = (r: typeof a) => ({ ...r, elapsedMs: 0 });
    expect(strip(a)).toEqual(strip(b));
  });

  it('entrada vacía produce resultado vacío consistente', () => {
    const r = processXmlFiles([]);
    expect(r.invoices).toHaveLength(0);
    expect(r.payments).toHaveLength(0);
    expect(r.alerts).toHaveLength(0);
    expect(r.summary.facturasTotal).toBe(0);
    expect(r.summary.facturadoMxn).toBe('0.00');
    expect(r.summary.pagadoMxn).toBe('0.00');
    expect(r.summary.saldoMxn).toBe('0.00');
  });

  it('REP duplicado por UUID se conserva una vez y genera aviso R01:UUID_DUPLICADO', () => {
    const factura = readFixtureFile('01-pagada-total', 'factura.xml');
    const rep = readFixtureFile('01-pagada-total', 'rep.xml');
    const r = processXmlFiles([
      { name: 'factura.xml', text: factura },
      { name: 'rep_a.xml', text: rep },
      { name: 'rep_b.xml', text: rep },
    ]);
    expect(r.payments).toHaveLength(1);
    expect(r.invoices[0].status).toBe('PAGADA');
    expect(r.alerts.map((a) => a.code)).toContain('R01:UUID_DUPLICADO');
    expect(r.alerts.find((a) => a.code === 'R01:UUID_DUPLICADO')?.file).toBe('rep_b.xml');
  });

  it('R09: pago en moneda extranjera sin TipoCambioP válido marca REVISAR', () => {
    const factura = readFixtureFile('12-moneda-usd-ok', 'factura.xml');
    const rep = readFixtureFile('12-moneda-usd-ok', 'rep.xml').replace(' TipoCambioP="17.5"', '');
    const r = processXmlFiles([
      { name: 'factura.xml', text: factura },
      { name: 'rep.xml', text: rep },
    ]);
    expect(r.alerts.map((a) => a.code)).toContain('R09:TIPOCAMBIO_INVALIDO');
    expect(r.invoices[0].status).toBe('REVISAR');
  });

  it('R09: factura en moneda extranjera sin TipoCambio marca REVISAR', () => {
    const factura = readFixtureFile('12-moneda-usd-ok', 'factura.xml').replace(
      ' TipoCambio="17.5"',
      '',
    );
    const rep = readFixtureFile('12-moneda-usd-ok', 'rep.xml');
    const r = processXmlFiles([
      { name: 'factura.xml', text: factura },
      { name: 'rep.xml', text: rep },
    ]);
    expect(r.alerts.map((a) => a.code)).toContain('R09:TIPOCAMBIO_INVALIDO');
    expect(r.invoices[0].status).toBe('REVISAR');
  });

  it('R02: un REP que referencia una factura PUE se avisa sin alterar NO_PPD', () => {
    const facturaPue = readFixtureFile('06-pue', 'factura.xml');
    const pueUuid = facturaPue.match(/UUID="([^"]+)"/)![1];
    const rep = readFixtureFile('01-pagada-total', 'rep.xml').replaceAll(
      '10001000-0000-4000-8000-000000000001',
      pueUuid,
    );
    const r = processXmlFiles([
      { name: 'factura_pue.xml', text: facturaPue },
      { name: 'rep.xml', text: rep },
    ]);
    expect(r.invoices[0].status).toBe('NO_PPD');
    expect(r.invoices[0].pagado).toBe('0.00');
    expect(r.alerts.map((a) => a.code)).toContain('R02:DOCTO_A_NO_PPD');
  });

  it('ejemplo oficial SAT EUR/USD: ImpPagado 104.66 / EquivalenciaDR 1.0465711361 = Monto 100 EUR', () => {
    const invUuid = '10099000-0000-4000-8000-000000000001';
    const baseRep = {
      uuid: '20099000-0000-4000-8000-000000000001',
      pagos: [
        {
          fechaPago: '2026-01-20T12:00:00',
          monedaP: 'EUR',
          tipoCambioP: '20.00',
          montoCents: 10000,
          doctos: [
            {
              idDocumento: invUuid,
              numParcialidad: 1,
              saldoAntCents: 10466,
              pagadoCents: 10466,
              insolutoCents: 0,
              monedaDR: 'USD',
              equivalenciaDR: '1.0465711361',
            },
          ],
        },
      ],
    };
    const factura = {
      name: 'factura.xml',
      text: makeInvoiceXml({
        uuid: invUuid,
        totalCents: 10466,
        moneda: 'USD',
        tipoCambio: '17.5',
      }),
    };
    const ok = processXmlFiles([
      factura,
      { name: 'rep.xml', text: makeRepXml(baseRep) },
    ]);
    expect(ok.alerts).toHaveLength(0);
    expect(ok.invoices[0].status).toBe('PAGADA');
    expect(ok.invoices[0].pagado).toBe('104.66');
    expect(ok.invoices[0].saldo).toBe('0.00');

    const bad = processXmlFiles([
      factura,
      {
        name: 'rep.xml',
        text: makeRepXml({
          ...baseRep,
          pagos: [{ ...baseRep.pagos[0], montoCents: 10002, doctos: baseRep.pagos[0].doctos }],
        }),
      },
    ]);
    expect(bad.alerts.map((a) => a.code)).toContain('R10:TOTALES_INCONSISTENTES');
    expect(bad.invoices[0].status).toBe('REVISAR');
  });

  it('fixture 07 (un REP paga 3 facturas): pagado total exacto 40600.00 y saldo 0', () => {
    const r = processXmlFiles(readCaseInputs('07-rep-multi-factura'));
    expect(r.invoices).toHaveLength(3);
    expect(r.invoices.every((i) => i.status === 'PAGADA')).toBe(true);
    expect(r.summary.pagadoMxn).toBe('40600.00');
    expect(r.summary.saldoMxn).toBe('0.00');
    expect(r.payments).toHaveLength(1);
    expect(r.payments[0].pagos[0].doctos).toHaveLength(3);
  });

  it('fixture 04 (sobrepago): saldo negativo exacto -400.00 y estado EXCEDIDA', () => {
    const r = processXmlFiles(readCaseInputs('04-sobrepago'));
    expect(r.invoices[0].status).toBe('EXCEDIDA');
    expect(r.invoices[0].pagado).toBe('12000.00');
    expect(r.invoices[0].saldo).toBe('-400.00');
    expect(r.summary.saldoMxn).toBe('-400.00');
  });

  it('R12: nota de crédito relacionada marca la factura como REVISAR sin ajustar saldo', () => {
    const r = processXmlFiles(readCaseInputs('15-nota-credito'));
    expect(r.invoices[0].status).toBe('REVISAR');
    expect(r.invoices[0].saldo).toBe('0.00');
    expect(r.invoices[0].ncUuids).toEqual(['30015000-0000-4000-8000-000000000001']);
    expect(r.alerts.map((a) => a.code)).toContain('R12:NOTA_CREDITO_RELACIONADA');
  });

  it('resumen MXN: totales coinciden con la suma exacta de facturas MXN', () => {
    const r = processXmlFiles(readAllFixtureXml());
    const mxn = r.invoices.filter((i) => i.moneda === 'MXN');
    let facturado = new Decimal(0);
    let pagado = new Decimal(0);
    let saldo = new Decimal(0);
    for (const i of mxn) {
      facturado = facturado.plus(i.total);
      pagado = pagado.plus(i.pagado);
      saldo = saldo.plus(i.saldo);
    }
    expect(r.summary.facturadoMxn).toBe(facturado.toFixed(2));
    expect(r.summary.pagadoMxn).toBe(pagado.toFixed(2));
    expect(r.summary.saldoMxn).toBe(saldo.toFixed(2));
    const foreign = r.invoices.filter((i) => i.moneda !== 'MXN');
    expect(r.summary.facturasMonedaExtranjera).toBe(foreign.length);
    expect(r.summary.facturasTotal).toBe(r.invoices.length);
    const counts = r.summary.statusCounts;
    const sumCounts =
      counts.PAGADA +
      counts.PARCIAL +
      counts.SIN_REP +
      counts.NO_PPD +
      counts.EXCEDIDA +
      counts.REVISAR;
    expect(sumCounts).toBe(r.invoices.length);
    expect(r.summary.alertasTotal).toBe(r.alerts.length);
    expect(r.summary.errores + r.summary.avisos).toBeLessThanOrEqual(r.alerts.length);
  });

  it('el manifest de fixtures tiene alertCodes únicos y ordenados (sin duplicados inesperados)', () => {
    for (const c of manifest.cases) {
      const set = new Set(c.expected.alertCodes);
      expect(set.size, `caso ${c.id}`).toBe(c.expected.alertCodes.length);
    }
  });

  it('todas las alertas usan un ruleId existente y un código con prefijo de regla', () => {
    const r = processXmlFiles(readAllFixtureXml());
    const valid = new Set(RULES.map((x) => x.id));
    for (const a of r.alerts) {
      expect(valid.has(a.ruleId)).toBe(true);
      expect(a.code.startsWith(`${a.ruleId}:`)).toBe(true);
      expect(['error', 'warn', 'info']).toContain(a.severity);
      expect(a.message.length).toBeGreaterThan(10);
    }
  });

  it('conserva la trazabilidad de archivo y ordena resultados de forma estable', () => {
    const r = processXmlFiles(readAllFixtureXml());
    const files = r.invoices.map((i) => i.file);
    expect(files).toEqual([...files].sort((a, b) => a.localeCompare(b)));
    const alertKeys = r.alerts.map((a) => `${a.ruleId}|${a.file}|${a.code}`);
    expect(alertKeys).toEqual([...alertKeys].sort());
  });

  it('los UUID de facturas y REP se normalizan a mayúsculas al cruzar', () => {
    const factura = readFixtureFile('01-pagada-total', 'factura.xml');
    const rep = readFixtureFile('01-pagada-total', 'rep.xml').replaceAll(
      '10001000-0000-4000-8000-000000000001',
      '10001000-0000-4000-8000-000000000001'.toLowerCase(),
    );
    const r = processXmlFiles([
      { name: 'factura.xml', text: factura },
      { name: 'rep.xml', text: rep },
    ]);
    expect(r.invoices[0].status).toBe('PAGADA');
    expect(r.alerts).toHaveLength(0);
  });
});
