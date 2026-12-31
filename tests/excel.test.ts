import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  SHEET_NAMES,
  buildSheets,
  exportWorkbookBuffer,
  sanitizeCellText,
} from '../src/engine/exportExcel';
import { processXmlFiles } from '../src/engine/reconcile';
import type { ReconcileResult } from '../src/engine/types';
import { readAllFixtureXml } from './helpers';

const allResult = processXmlFiles(readAllFixtureXml());

async function readBuffer(result: ReconcileResult): Promise<ExcelJS.Workbook> {
  const bytes = await exportWorkbookBuffer(result);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as any);
  return wb;
}

function findRowNumber(sheet: ExcelJS.Worksheet, predicate: (row: ExcelJS.Row) => boolean): number {
  let found = -1;
  sheet.eachRow((row, n) => {
    if (found < 0 && predicate(row)) found = n;
  });
  return found;
}

function rowValues(row: ExcelJS.Row): any[] {
  const out: any[] = [];
  const last = row.cellCount;
  for (let i = 1; i <= last; i++) out.push(row.getCell(i).value);
  return out;
}

describe('exportación Excel de 3 hojas', () => {
  it('EquivalenciaDR conserva sus 10 decimales y no se redondea como dinero', () => {
    const celdas = buildSheets(allResult)[1].rows.flat().map((c) => (c && typeof c === 'object' ? c.value : c));
    expect(celdas).toContain('0.0571428571');
    expect(celdas).not.toContain(0.06);
  });

  it('genera un XLSX válido con exactamente 3 hojas', async () => {
    const bytes = await exportWorkbookBuffer(allResult);
    expect(bytes.length).toBeGreaterThan(1000);
    expect(bytes.length).toBeLessThan(200_000);
    // Firma ZIP (PK\x03\x04)
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    const wb = await readBuffer(allResult);
    expect(wb.worksheets.map((w) => w.name)).toEqual([...SHEET_NAMES]);
    expect(wb.worksheets).toHaveLength(3);
  });

  it('hoja Resumen y Facturas: totales coinciden con summary y con la suma de filas', async () => {
    const wb = await readBuffer(allResult);
    const sheet = wb.getWorksheet(SHEET_NAMES[0])!;

    const summaryRows = new Map<string, number>();
    sheet.eachRow((row) => {
      const a = row.getCell(1).value;
      const b = row.getCell(2).value;
      if (typeof a === 'string' && typeof b === 'number') summaryRows.set(a, b);
    });
    expect(summaryRows.get('Facturas (todas)')).toBe(allResult.summary.facturasTotal);
    expect(summaryRows.get('Total facturado (MXN)')).toBe(Number(allResult.summary.facturadoMxn));
    expect(summaryRows.get('Total pagado (MXN)')).toBe(Number(allResult.summary.pagadoMxn));
    expect(summaryRows.get('Saldo insoluto (MXN)')).toBe(Number(allResult.summary.saldoMxn));
    expect(summaryRows.get('Alertas')).toBe(allResult.summary.alertasTotal);
    expect(summaryRows.get('Errores')).toBe(allResult.summary.errores);
    expect(summaryRows.get('Avisos')).toBe(allResult.summary.avisos);

    const headerRow = findRowNumber(
      sheet,
      (r) => r.getCell(1).value === 'Estado' && r.getCell(2).value === 'UUID',
    );
    expect(headerRow).toBeGreaterThan(0);
    const headers = rowValues(sheet.getRow(headerRow)).map(String);
    const idxTotal = headers.indexOf('Total') + 1;
    const idxPagado = headers.indexOf('Pagado') + 1;
    const idxSaldo = headers.indexOf('Saldo') + 1;
    const idxEstado = headers.indexOf('Estado') + 1;
    expect(idxTotal).toBeGreaterThan(0);
    expect(idxPagado).toBeGreaterThan(0);
    expect(idxSaldo).toBeGreaterThan(0);

    let rows = 0;
    let sumTotal = 0;
    let sumPagado = 0;
    let sumSaldo = 0;
    for (let r = headerRow + 1; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const estado = row.getCell(idxEstado).value;
      if (typeof estado !== 'string' || estado === 'TOTAL (MXN)') continue;
      rows += 1;
      const moneda = String(row.getCell(headers.indexOf('Moneda') + 1).value);
      if (moneda === 'MXN') {
        sumTotal += Number(row.getCell(idxTotal).value);
        sumPagado += Number(row.getCell(idxPagado).value);
        sumSaldo += Number(row.getCell(idxSaldo).value);
      }
    }
    expect(rows).toBe(allResult.invoices.length);
    expect(sumTotal).toBeCloseTo(Number(allResult.summary.facturadoMxn), 2);
    expect(sumPagado).toBeCloseTo(Number(allResult.summary.pagadoMxn), 2);
    expect(sumSaldo).toBeCloseTo(Number(allResult.summary.saldoMxn), 2);

    const totalRowNum = findRowNumber(sheet, (r) => r.getCell(1).value === 'TOTAL (MXN)');
    expect(totalRowNum).toBeGreaterThan(0);
    const totalRow = sheet.getRow(totalRowNum);
    expect(totalRow.getCell(idxTotal).value).toBe(Number(allResult.summary.facturadoMxn));
    expect(totalRow.getCell(idxPagado).value).toBe(Number(allResult.summary.pagadoMxn));
    expect(totalRow.getCell(idxSaldo).value).toBe(Number(allResult.summary.saldoMxn));
  });

  it('hoja Pagos: incluye nodos Pago, detalle de doctos y total MXN', async () => {
    const wb = await readBuffer(allResult);
    const sheet = wb.getWorksheet(SHEET_NAMES[1])!;
    const payHeader = findRowNumber(
      sheet,
      (r) => r.getCell(1).value === 'Archivo REP' && r.getCell(4).value === 'Fecha Pago',
    );
    expect(payHeader).toBeGreaterThan(0);
    let pagoRows = 0;
    for (let r = payHeader + 1; r <= sheet.rowCount; r++) {
      const a = sheet.getRow(r).getCell(1).value;
      if (a === 'TOTAL PAGOS (MXN)') break;
      if (typeof a === 'string' && a.length > 0) pagoRows += 1;
    }
    expect(pagoRows).toBe(allResult.summary.pagosNodos);

    let expectedMxn = 0;
    let doctos = 0;
    for (const p of allResult.payments) {
      for (const pago of p.pagos) {
        doctos += pago.doctos.length;
        if (pago.monedaP === 'MXN') expectedMxn += Number(pago.monto);
      }
    }
    const totalRowNum = findRowNumber(sheet, (r) => r.getCell(1).value === 'TOTAL PAGOS (MXN)');
    expect(totalRowNum).toBeGreaterThan(0);
    expect(sheet.getRow(totalRowNum).getCell(8).value).toBeCloseTo(expectedMxn, 2);

    const detHeader = findRowNumber(
      sheet,
      (r) => r.getCell(1).value === 'Archivo REP' && r.getCell(4).value === 'UUID Factura',
    );
    expect(detHeader).toBeGreaterThan(0);
    let detRows = 0;
    for (let r = detHeader + 1; r <= sheet.rowCount; r++) {
      if (String(sheet.getRow(r).getCell(1).value ?? '').length > 0) detRows += 1;
    }
    expect(detRows).toBe(doctos);
  });

  it('hoja Alertas: una fila por alerta y total consistente con el resumen', async () => {
    const wb = await readBuffer(allResult);
    const sheet = wb.getWorksheet(SHEET_NAMES[2])!;
    const header = findRowNumber(
      sheet,
      (r) => r.getCell(1).value === 'Regla' && r.getCell(2).value === 'Código',
    );
    expect(header).toBeGreaterThan(0);
    let alertRows = 0;
    for (let r = header + 1; r <= sheet.rowCount; r++) {
      const code = sheet.getRow(r).getCell(2).value;
      if (typeof code === 'string' && code.includes(':')) alertRows += 1;
    }
    expect(alertRows).toBe(allResult.alerts.length);
    const totalRowNum = findRowNumber(sheet, (r) => r.getCell(1).value === 'TOTAL ALERTAS');
    expect(totalRowNum).toBeGreaterThan(0);
    expect(String(sheet.getRow(totalRowNum).getCell(7).value)).toContain(
      `${allResult.alerts.length} alerta(s)`,
    );
  });

  it('hoja Alertas incluye resumen por regla R01–R12 con totales consistentes', async () => {
    const wb = await readBuffer(allResult);
    const sheet = wb.getWorksheet(SHEET_NAMES[2])!;
    const ruleHeader = findRowNumber(
      sheet,
      (r) => r.getCell(1).value === 'Regla' && r.getCell(2).value === 'Título',
    );
    expect(ruleHeader).toBeGreaterThan(0);
    const rules: Record<string, number> = {};
    let totalRow = 0;
    let r = ruleHeader + 1;
    for (; r <= sheet.rowCount; r++) {
      const id = sheet.getRow(r).getCell(1).value;
      if (id === 'TOTAL') {
        totalRow = r;
        break;
      }
      if (typeof id === 'string' && /^R\d\d$/.test(id)) {
        rules[id] = Number(sheet.getRow(r).getCell(3).value);
      }
    }
    expect(Object.keys(rules)).toHaveLength(12);
    expect(rules.R05).toBe(1);
    expect(rules.R01).toBe(6);
    const sum = Object.values(rules).reduce((a, b) => a + b, 0);
    expect(sum).toBe(allResult.alerts.length);
    expect(totalRow).toBeGreaterThan(0);
    expect(sheet.getRow(totalRow).getCell(3).value).toBe(sum);
    expect(sheet.getRow(totalRow).getCell(4).value).toBe(allResult.summary.errores);
    expect(sheet.getRow(totalRow).getCell(5).value).toBe(allResult.summary.avisos);
  });

  it('neutraliza inyección de fórmulas en celdas de texto', () => {
    expect(sanitizeCellText('=1+1')).toBe("'=1+1");
    expect(sanitizeCellText('+SUM(A1)')).toBe("'+SUM(A1)");
    expect(sanitizeCellText('-2+3')).toBe("'-2+3");
    expect(sanitizeCellText('@cmd')).toBe("'@cmd");
    expect(sanitizeCellText('\t=1')).toBe("'\t=1");
    expect(sanitizeCellText('\r=1')).toBe("'\r=1");
    expect(sanitizeCellText('\n=1')).toBe("'\n=1");
    expect(sanitizeCellText('\r\n+SUM(A1)')).toBe("'\r\n+SUM(A1)");
    expect(sanitizeCellText('  =1')).toBe('  =1');
    expect(sanitizeCellText('texto normal')).toBe('texto normal');
    expect(sanitizeCellText(null)).toBe('');
  });

  it('un nombre de archivo malicioso se exporta como texto, no como fórmula', async () => {
    const malicious: ReconcileResult = {
      ...allResult,
      invoices: allResult.invoices.map((inv, idx) =>
        idx === 0
          ? { ...inv, file: '=HYPERLINK("http://x","click")', emisorNombre: '+SUM(1,1)' }
          : inv,
      ),
    };
    const wb = await readBuffer(malicious);
    const sheet = wb.getWorksheet(SHEET_NAMES[0])!;
    let foundFile = '';
    let foundEmisor = '';
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        if (typeof cell.value === 'string' && cell.value === "'=HYPERLINK(\"http://x\",\"click\")") {
          foundFile = cell.value;
        }
        if (typeof cell.value === 'string' && cell.value === "'+SUM(1,1)") {
          foundEmisor = cell.value;
        }
      });
    });
    expect(foundFile).toContain("'=HYPERLINK");
    expect(foundEmisor).toBe("'+SUM(1,1)");
  });

  it('buildSheets produce 3 hojas con nombres, filas, paneles congelados y autofiltro', () => {
    const sheets = buildSheets(allResult);
    expect(sheets.map((s) => s.name)).toEqual([...SHEET_NAMES]);
    expect(sheets.every((s) => s.rows.length > 0)).toBe(true);
    expect(sheets.every((s) => (s.freezeRows ?? 0) > 0)).toBe(true);
    expect(sheets.every((s) => s.autoFilter)).toBe(true);
  });
});
