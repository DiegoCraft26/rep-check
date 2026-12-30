import { describe, expect, it } from 'vitest';
import { buildSheets } from '../src/engine/exportExcel';
import { processXmlFiles } from '../src/engine/reconcile';
import { readCaseInputs } from './helpers';

describe('ramas defensivas de exportExcel y motor', () => {
  it('moneyNumber/sumMoney toleran importes numéricos y valores inválidos', () => {
    const base = processXmlFiles(readCaseInputs('01-pagada-total'));
    const weird = {
      ...base,
      invoices: [
        { ...base.invoices[0], uuid: 'A', total: 123.45 as any, pagado: 123.45 as any, saldo: 0 as any },
        { ...base.invoices[0], uuid: 'B', total: 'abc', pagado: 'abc', saldo: 'abc' },
      ],
    } as any;
    const sheets = buildSheets(weird);
    expect(sheets).toHaveLength(3);
    const rows = sheets[0].rows;
    // No lanza y las celdas numéricas de total/pagado/saldo siguen existiendo
    expect(rows.length).toBeGreaterThan(20);
  });

  it('lote con egreso y alertas vacías produce detalles y resumen válidos', () => {
    const r = processXmlFiles(readCaseInputs('05-sin-rep'));
    expect(r.summary.saldoMxn).toBe('11600.00');
    expect(r.payments).toHaveLength(0);
  });

  it('exportExcel tolera pagos sin doctos/moneda, alertas sin UUID o regla desconocida', () => {
    const base = processXmlFiles(readCaseInputs('01-pagada-total'));
    const pagoBase = base.payments[0].pagos[0];
    const weird = {
      ...base,
      alerts: [
        { ruleId: 'R99', code: 'R99:DESCONOCIDA', severity: 'warn', file: 'raro.xml', message: 'alerta rara' },
      ],
      payments: [
        {
          ...base.payments[0],
          file: 'nuevo-pago.xml',
          pagos: [
            {
              ...pagoBase,
              tipoCambioP: undefined as any,
              monto: '10.00',
              doctos: [],
            },
          ],
        },
      ],
    } as any;
    const sheets = buildSheets(weird);
    expect(sheets).toHaveLength(3);
    const cellValue = (c: unknown) =>
      c && typeof c === 'object' && 'value' in (c as Record<string, unknown>)
        ? (c as { value: unknown }).value
        : c;
    const pagosRows = sheets[1].rows;
    expect(pagosRows.some((r) => String(cellValue(r[0]) ?? '') === 'nuevo-pago.xml')).toBe(true);
    const alertasRows = sheets[2].rows;
    expect(alertasRows.some((r) => String(cellValue(r[0]) ?? '') === 'R99')).toBe(true);
  });
});
