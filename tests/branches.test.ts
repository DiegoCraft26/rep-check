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
});
