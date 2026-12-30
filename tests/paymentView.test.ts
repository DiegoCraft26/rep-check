import { describe, expect, it } from 'vitest';
import { filterAndSortPagos, flattenPagos, isPagosSortKey, pagoMatchesFilters } from '../src/engine/paymentView';
import { processXmlFiles } from '../src/engine/reconcile';
import { readAllFixtureXml, readCaseInputs } from './helpers';

const allResult = processXmlFiles(readAllFixtureXml());
const allRows = flattenPagos(allResult);

describe('vista de pagos (paymentView)', () => {
  it('aplana un renglón por DoctoRelacionado con alertas del REP y búsqueda', () => {
    let doctos = 0;
    for (const pay of allResult.payments) {
      for (const pago of pay.pagos) doctos += pago.doctos.length;
    }
    expect(allRows).toHaveLength(doctos);
    const row = allRows.find((r) => r.facturaUuid === '10025000-0000-4000-8000-000000000001')!;
    expect(row.monedaDR).toBe('USD');
    expect(row.montoPago).toBe('17500.00');
    expect(row.pagado).toBe('1000.00');
    expect(row.insoluto).toBe('0.00');
    expect(row.parcialidad).toBe(1);
    expect(row.search).toContain('10025000-0000-4000-8000-000000000001');
    expect(row.search).toContain('25-moneda-usd-pago-mxn/rep.xml');
  });

  it('adjunta las alertas del archivo REP a sus renglones', () => {
    const r13 = flattenPagos(processXmlFiles(readCaseInputs('13-rep-totales-mal')));
    expect(r13).toHaveLength(1);
    expect(r13[0].alertCodes).toContain('R10:TOTALES_INCONSISTENTES');
    const r01 = flattenPagos(processXmlFiles(readCaseInputs('01-pagada-total')));
    expect(r01[0].alertCodes).toEqual([]);
  });

  it('filtra por texto, moneda DR y alertas del REP', () => {
    expect(filterAndSortPagos(allRows, {})).toHaveLength(allRows.length);
    const sinDir = filterAndSortPagos(allRows, { sortKey: 'fecha' });
    const fechas = sinDir.map((r) => r.fechaPago);
    expect(fechas).toEqual([...fechas].sort((a, b) => a.localeCompare(b)));
    const q = filterAndSortPagos(allRows, { query: '10014000-0000-4000-8000-000000000001' });
    expect(q).toHaveLength(1);
    expect(q[0].file).toContain('14-fecha-pago-anterior');
    const qUpper = filterAndSortPagos(allRows, { query: 'R11:FECHA_PAGO_ANTERIOR' });
    expect(qUpper.length).toBeGreaterThan(0);

    const usd = filterAndSortPagos(allRows, { moneda: 'USD' });
    expect(usd.length).toBeGreaterThanOrEqual(2);
    expect(usd.every((r) => r.monedaDR === 'USD')).toBe(true);
    const otras = filterAndSortPagos(allRows, { moneda: '__OTRAS__' });
    expect(otras.every((r) => r.monedaDR !== 'MXN')).toBe(true);
    expect(otras).toHaveLength(usd.length);

    const con = filterAndSortPagos(allRows, { alertas: '__CON__' });
    expect(con.length).toBeGreaterThan(0);
    expect(con.every((r) => r.alertCodes.length > 0)).toBe(true);
    const sin = filterAndSortPagos(allRows, { alertas: '__SIN__' });
    expect(sin.every((r) => r.alertCodes.length === 0)).toBe(true);
    expect(con.length + sin.length).toBe(allRows.length);

    const combinado = filterAndSortPagos(allRows, { moneda: 'USD', alertas: '__SIN__' });
    expect(combinado).toHaveLength(2);
    expect(pagoMatchesFilters(combinado[0], { moneda: 'USD', alertas: '__SIN__' })).toBe(true);
    expect(pagoMatchesFilters(combinado[0], { moneda: 'MXN' })).toBe(false);
  });

  it('ordena por fecha, monto, pagado y archivo en ambos sentidos con estabilidad', () => {
    const fechaDesc = filterAndSortPagos(allRows, { sortKey: 'fecha', sortDir: 'desc' });
    const fechas = fechaDesc.map((r) => r.fechaPago);
    expect(fechas).toEqual([...fechas].sort((a, b) => b.localeCompare(a)));

    const montoAsc = filterAndSortPagos(allRows, { sortKey: 'monto', sortDir: 'asc' });
    const montos = montoAsc.map((r) => Number(r.montoPago));
    expect(montos).toEqual([...montos].sort((a, b) => a - b));
    const montoDesc = filterAndSortPagos(allRows, { sortKey: 'monto', sortDir: 'desc' });
    expect(Number(montoDesc[0].montoPago)).toBe(Math.max(...montos));

    const pagadoDesc = filterAndSortPagos(allRows, { sortKey: 'pagado', sortDir: 'desc' });
    const pagados = pagadoDesc.map((r) => Number(r.pagado));
    expect(pagados).toEqual([...pagados].sort((a, b) => b - a));

    const archivoAsc = filterAndSortPagos(allRows, { sortKey: 'archivo', sortDir: 'asc' });
    const archivos = archivoAsc.map((r) => r.file);
    expect(archivos).toEqual([...archivos].sort((a, b) => a.localeCompare(b, 'es') || 0));

    // Estabilidad: empates conservan el orden original
    const empate = filterAndSortPagos(
      [
        { ...allRows[0], file: 'a.xml', montoPago: '10.00' },
        { ...allRows[0], file: 'b.xml', montoPago: '10.00' },
      ],
      { sortKey: 'monto', sortDir: 'desc' },
    );
    expect(empate.map((r) => r.file)).toEqual(['a.xml', 'b.xml']);
  });

  it('no muta la entrada y valida claves de ordenamiento', () => {
    const copy = [...allRows];
    filterAndSortPagos(copy, { sortKey: 'monto', sortDir: 'desc' });
    expect(copy).toEqual(allRows);
    expect(isPagosSortKey('fecha')).toBe(true);
    expect(isPagosSortKey('monto')).toBe(true);
    expect(isPagosSortKey('otro')).toBe(false);
  });

  it('filtra por rango de fechas de pago inclusivo y combinado con moneda', () => {
    const sample = allRows[0];
    const day = sample.fechaPago.slice(0, 10);
    expect(pagoMatchesFilters(sample, { from: day, to: day })).toBe(true);
    expect(pagoMatchesFilters(sample, { from: '2099-01-01' })).toBe(false);
    expect(pagoMatchesFilters(sample, { to: '2000-01-01' })).toBe(false);
    const esperadoFeb = allRows.filter((r) => r.fechaPago.slice(0, 7) === '2026-02');
    const feb = filterAndSortPagos(allRows, { from: '2026-02-01', to: '2026-02-28' });
    expect(feb.map((r) => r.facturaUuid).sort()).toEqual(esperadoFeb.map((r) => r.facturaUuid).sort());
    expect(feb.length).toBeGreaterThan(0);
    expect(feb.every((r) => r.fechaPago.slice(0, 7) === '2026-02')).toBe(true);
    const usdFeb = filterAndSortPagos(allRows, { from: '2026-02-01', to: '2026-02-28', moneda: 'USD' });
    expect(usdFeb.every((r) => r.monedaDR === 'USD')).toBe(true);
  });

  it('maneja montos inválidos al ordenar y fechas vacías', () => {
    const base = { ...allRows[0], montoPago: 'n/a' };
    const rows = [base, { ...allRows[0], file: 'b.xml', montoPago: '10.00' }];
    const sorted = filterAndSortPagos(rows, { sortKey: 'monto', sortDir: 'asc' });
    expect(sorted[0].montoPago).toBe('n/a');
    const sinFecha = { ...allRows[0], fechaPago: '' };
    expect(pagoMatchesFilters(sinFecha, { from: '2026-01-01', to: '2026-12-31' })).toBe(true);
  });
});
