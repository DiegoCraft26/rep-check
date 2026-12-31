import { describe, expect, it } from 'vitest';
import { processXmlFiles } from '../src/engine/reconcile';
import { readFixtureFile } from './helpers';

const factura01 = () => readFixtureFile('01-pagada-total', 'factura.xml');
const rep01 = () => readFixtureFile('01-pagada-total', 'rep.xml');

describe('frontera de la tolerancia de redondeo (0.01)', () => {
  it('R06: diferencia de 0.01 en ImpSaldoInsoluto se tolera; 0.02 se reporta', () => {
    const okRep = rep01().replace('ImpSaldoInsoluto="0.00"', 'ImpSaldoInsoluto="0.01"');
    const ok = processXmlFiles([
      { name: 'factura.xml', text: factura01() },
      { name: 'rep.xml', text: okRep },
    ]);
    expect(ok.alerts).toHaveLength(0);
    expect(ok.invoices[0].status).toBe('PAGADA');

    const badRep = rep01().replace('ImpSaldoInsoluto="0.00"', 'ImpSaldoInsoluto="0.02"');
    const bad = processXmlFiles([
      { name: 'factura.xml', text: factura01() },
      { name: 'rep.xml', text: badRep },
    ]);
    expect(bad.alerts.map((a) => a.code)).toEqual(['R06:SALDO_INSOLUTO']);
    expect(bad.invoices[0].status).toBe('REVISAR');
  });

  it('R07: diferencia de 0.01 en ImpSaldoAnt de la 2ª parcialidad se tolera; 0.02 se reporta', () => {
    const rep2 = readFixtureFile('03-parcialidades-completas', 'rep_2.xml');
    const factura = readFixtureFile('03-parcialidades-completas', 'factura.xml');
    const rep1 = readFixtureFile('03-parcialidades-completas', 'rep_1.xml');
    const withSaldo = (saldo: string, insoluto = '0.00') =>
      rep2
        .replace('ImpSaldoAnt="6600.00"', `ImpSaldoAnt="${saldo}"`)
        .replace('ImpSaldoInsoluto="0.00"', `ImpSaldoInsoluto="${insoluto}"`);

    const ok = processXmlFiles([
      { name: 'factura.xml', text: factura },
      { name: 'rep_1.xml', text: rep1 },
      { name: 'rep_2.xml', text: withSaldo('6600.01') },
    ]);
    expect(ok.alerts).toHaveLength(0);
    expect(ok.invoices[0].status).toBe('PAGADA');

    const bad = processXmlFiles([
      { name: 'factura.xml', text: factura },
      { name: 'rep_1.xml', text: rep1 },
      { name: 'rep_2.xml', text: withSaldo('6600.02', '0.02') },
    ]);
    expect(bad.alerts.map((a) => a.code)).toEqual(['R07:PARCIALIDAD_ORDEN']);
    expect(bad.invoices[0].status).toBe('REVISAR');
  });

  it('R08: sobrepago de 0.01 se tolera como PAGADA con saldo -0.01; 0.02 es EXCEDIDA', () => {
    const makeRep = (extra: string, insoluto: string) =>
      rep01()
        .replace('ImpPagado="11600.00"', `ImpPagado="1160${extra}"`)
        .replace('ImpSaldoInsoluto="0.00"', `ImpSaldoInsoluto="${insoluto}"`)
        .replace('Monto="11600.00"', `Monto="1160${extra}"`)
        .replace('MontoTotalPagos="11600.00"', `MontoTotalPagos="1160${extra}"`);

    const ok = processXmlFiles([
      { name: 'factura.xml', text: factura01() },
      { name: 'rep.xml', text: makeRep('0.01', '-0.01') },
    ]);
    expect(ok.alerts).toHaveLength(0);
    expect(ok.invoices[0].status).toBe('PAGADA');
    expect(ok.invoices[0].pagado).toBe('11600.01');
    expect(ok.invoices[0].saldo).toBe('-0.01');

    const bad = processXmlFiles([
      { name: 'factura.xml', text: factura01() },
      { name: 'rep.xml', text: makeRep('0.02', '-0.02') },
    ]);
    expect(bad.invoices[0].status).toBe('EXCEDIDA');
    expect(bad.invoices[0].saldo).toBe('-0.02');
    expect(bad.alerts.map((a) => a.code).sort()).toEqual([
      'R08:PAGO_EXCEDE_SALDO',
      'R08:SOBREPAGO',
    ]);
  });

  it('R10: Pago.Monto dentro del margen de variación del SAT se acepta; fuera se reporta', () => {
    const factura = readFixtureFile('25-moneda-usd-pago-mxn', 'factura.xml');
    const baseRep = readFixtureFile('25-moneda-usd-pago-mxn', 'rep.xml');
    const withMonto = (monto: string) =>
      baseRep
        .replace('Monto="17500.00"', `Monto="${monto}"`)
        .replace('MontoTotalPagos="17500.00"', `MontoTotalPagos="${monto}"`);

    const run = (monto: string) =>
      processXmlFiles([
        { name: 'factura.xml', text: factura },
        { name: 'rep.xml', text: withMonto(monto) },
      ]);

    // ImpPagado 1000.00 y EquivalenciaDR 0.0571428571: límites 17499.91 y 17500.10.
    for (const monto of ['17499.91', '17500.01', '17500.10']) {
      const ok = run(monto);
      expect(ok.alerts, monto).toHaveLength(0);
      expect(ok.invoices[0].status).toBe('PAGADA');
    }
    const menor = run('17499.90');
    expect(menor.alerts.map((a) => a.code)).toEqual(['R10:TOTALES_INCONSISTENTES']);
    expect(menor.invoices[0].status).toBe('REVISAR');
    const mayor = run('17500.12');
    expect(mayor.alerts.map((a) => a.code)).toEqual(['R10:MONTO_SIN_APLICAR']);
    expect(mayor.invoices[0].status).toBe('REVISAR');
  });

  it('un pago 0.01 menor que el total se tolera como PAGADA con saldo 0.01', () => {
    const rep = rep01();
    const r = processXmlFiles([
      { name: 'factura.xml', text: factura01() },
      { name: 'rep.xml', text: rep.replace('ImpPagado="11600.00"', 'ImpPagado="11599.99"').replace('ImpSaldoInsoluto="0.00"', 'ImpSaldoInsoluto="0.01"').replace('Monto="11600.00"', 'Monto="11599.99"').replace('MontoTotalPagos="11600.00"', 'MontoTotalPagos="11599.99"') },
    ]);
    // Pagó 0.01 menos: PARCIAL con saldo 0.01, sin alertas de sobrepago.
    expect(r.alerts).toHaveLength(0);
    expect(r.invoices[0].status).toBe('PAGADA');
    expect(r.invoices[0].saldo).toBe('0.01');
  });
});
