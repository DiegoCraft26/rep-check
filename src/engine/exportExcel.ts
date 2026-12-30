import ExcelJS from 'exceljs';
import { formatMoney, parseAmount, dec } from './decimal';
import { RULES_BY_ID } from './rules';
import type { Alert, InvoiceResult, ReconcileResult } from './types';

export const SHEET_NAMES = ['Resumen y Facturas', 'Pagos', 'Alertas'] as const;

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1E3A5F' },
};
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' } };
const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE8EEF5' },
};

/** Neutraliza inyección de fórmulas en celdas de texto (OWASP CSV/Excel injection). */
export function sanitizeCellText(value: unknown): string {
  if (value === undefined || value === null) return '';
  let s = String(value);
  if (s.length > 32767) s = s.slice(0, 32767);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return s;
}

function moneyCell(value: string | number): number {
  const text = typeof value === 'number' ? value.toFixed(2) : value;
  const parsed = parseAmount(text);
  return parsed ? Number(parsed.toFixed(2)) : 0;
}

function sumMoney(values: string[]): string {
  let total = dec(0);
  for (const v of values) {
    const p = parseAmount(v);
    if (p) total = total.plus(p);
  }
  return formatMoney(total);
}

function setupSheet(sheet: ExcelJS.Worksheet, widths: number[]) {
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  widths.forEach((w, i) => {
    sheet.getColumn(i + 1).width = w;
  });
}

function styleHeader(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  row.height = 22;
}

function addHeader(sheet: ExcelJS.Worksheet, headers: string[]): ExcelJS.Row {
  const row = sheet.addRow(headers.map(sanitizeCellText));
  styleHeader(row);
  return row;
}

function title(sheet: ExcelJS.Worksheet, text: string, span = 8) {
  const row = sheet.addRow([sanitizeCellText(text)]);
  row.font = { bold: true, size: 14, color: { argb: 'FF1E3A5F' } };
  if (span > 1) sheet.mergeCells(row.number, 1, row.number, span);
}

function moneyCols(row: ExcelJS.Row, cols: number[]) {
  for (const c of cols) {
    const cell = row.getCell(c);
    if (typeof cell.value === 'number') cell.numFmt = '#,##0.00';
  }
}

/**
 * Construye el libro Excel de 3 hojas con totales calculados con Decimal
 * exactamente iguales a los mostrados en pantalla (mismas funciones de resumen).
 */
export function buildWorkbook(result: ReconcileResult): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'rep-check';
  wb.title = 'Conciliación CFDI 4.0 PPD vs REP';
  wb.description = 'Generado localmente en el navegador; datos del lote procesado.';
  wb.created = new Date();

  const summary = result.summary;

  // ---------- Hoja 1: Resumen y Facturas ----------
  const s1 = wb.addWorksheet(SHEET_NAMES[0], {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  setupSheet(s1, [16, 40, 14, 21, 15, 30, 15, 30, 10, 14, 14, 14, 13, 16, 12, 34, 34]);
  title(s1, 'rep-check — Conciliación CFDI 4.0 PPD vs Complementos de Pago (REP)', 6);
  s1.addRow(['Procesamiento 100% local en el navegador · Sin servidor ni envío de XML']);
  s1.addRow([`Reglas: ${result.rulesVersion} · Archivos procesados: ${result.filesProcessed} · Ignorados (no XML): ${result.filesIgnored}`]);
  s1.addRow([]);

  const summaryStart = s1.rowCount + 1;
  const sumHeader = s1.addRow(['Resumen', 'Valor']);
  styleHeader(sumHeader);
  const summaryRows: [string, string | number][] = [
    ['Facturas (todas)', summary.facturasTotal],
    ['Facturas MXN', summary.facturasMxn],
    ['Facturas moneda extranjera', summary.facturasMonedaExtranjera],
    ['Total facturado (MXN)', moneyCell(summary.facturadoMxn)],
    ['Total pagado (MXN)', moneyCell(summary.pagadoMxn)],
    ['Saldo insoluto (MXN)', moneyCell(summary.saldoMxn)],
    ['Complementos de pago (REP)', summary.pagosDocs],
    ['Nodos Pago', summary.pagosNodos],
    ['Alertas', summary.alertasTotal],
    ['Errores', summary.errores],
    ['Avisos', summary.avisos],
    ['Archivos con error', summary.fileErrors],
    ['Facturas PAGADA', summary.statusCounts.PAGADA],
    ['Facturas PARCIAL', summary.statusCounts.PARCIAL],
    ['Facturas SIN_REP', summary.statusCounts.SIN_REP],
    ['Facturas NO_PPD', summary.statusCounts.NO_PPD],
    ['Facturas EXCEDIDA', summary.statusCounts.EXCEDIDA],
    ['Facturas REVISAR', summary.statusCounts.REVISAR],
  ];
  for (let i = 0; i < summaryRows.length; i++) {
    const [label, value] = summaryRows[i];
    s1.addRow([label, value]);
    if ([3, 4, 5].includes(i)) {
      s1.getCell(s1.rowCount, 2).numFmt = '#,##0.00';
    }
  }
  s1.addRow([]);
  s1.addRow([]);

  const invTitleRow = s1.addRow(['Facturas del lote']);
  invTitleRow.font = { bold: true, size: 12 };
  const invHeader = addHeader(s1, [
    'Estado',
    'UUID',
    'Serie-Folio',
    'Fecha',
    'Emisor RFC',
    'Emisor',
    'Receptor RFC',
    'Receptor',
    'Moneda',
    'Total',
    'Pagado',
    'Saldo',
    'Parcialidades',
    'Última parcialidad',
    'Método pago',
    'Archivo',
    'Alertas',
  ]);
  const tableStart = invHeader.number + 1;
  for (const inv of result.invoices) {
    const row = s1.addRow([
      inv.status,
      inv.uuid,
      sanitizeCellText(`${inv.serie}-${inv.folio}`),
      inv.fecha,
      sanitizeCellText(inv.emisorRfc),
      sanitizeCellText(inv.emisorNombre),
      sanitizeCellText(inv.receptorRfc),
      sanitizeCellText(inv.receptorNombre),
      inv.moneda,
      moneyCell(inv.total),
      moneyCell(inv.pagado),
      moneyCell(inv.saldo),
      inv.parcialidades,
      inv.ultimaParcialidad,
      inv.metodoPago,
      sanitizeCellText(inv.file),
      sanitizeCellText(inv.alertCodes.join('; ')),
    ]);
    moneyCols(row, [10, 11, 12]);
  }
  const mxnInvoices = result.invoices.filter((i) => i.moneda === 'MXN');
  const totalRow = s1.addRow([
    'TOTAL (MXN)',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    'MXN',
    moneyCell(sumMoney(mxnInvoices.map((i) => i.total))),
    moneyCell(sumMoney(mxnInvoices.map((i) => i.pagado))),
    moneyCell(sumMoney(mxnInvoices.map((i) => i.saldo))),
    '',
    '',
    '',
    '',
    '',
  ]);
  moneyCols(totalRow, [10, 11, 12]);
  totalRow.font = { bold: true };
  totalRow.eachCell((cell) => {
    cell.fill = TOTAL_FILL;
  });
  s1.autoFilter = {
    from: { row: invHeader.number, column: 1 },
    to: { row: invHeader.number + result.invoices.length, column: 17 },
  };
  // Ajuste de vistas: congelar encabezado de tabla y resumen
  s1.views = [{ state: 'frozen', ySplit: invHeader.number }];
  void summaryStart;
  void tableStart;

  // ---------- Hoja 2: Pagos ----------
  const s2 = wb.addWorksheet(SHEET_NAMES[1]);
  setupSheet(s2, [34, 40, 21, 21, 12, 12, 11, 14, 9, 40, 15, 28]);
  title(s2, 'Pagos recibidos (Complementos de Pago Pagos 2.0)', 8);
  s2.addRow([]);
  const payTitle = s2.addRow(['Pagos por nodo Pago']);
  payTitle.font = { bold: true, size: 12 };
  const payHeader = addHeader(s2, [
    'Archivo REP',
    'UUID REP',
    'Fecha REP',
    'Fecha Pago',
    'Forma Pago',
    'Moneda Pago',
    'Tipo Cambio',
    'Monto Pago',
    'Doctos',
    'UUID Facturas',
    'Imp Pagado (suma)',
    'Alertas REP',
  ]);
  const alertsByFile = new Map<string, string[]>();
  for (const a of result.alerts) {
    if (!alertsByFile.has(a.file)) alertsByFile.set(a.file, []);
    alertsByFile.get(a.file)!.push(a.code);
  }
  const pagoRows: { moneda: string; monto: string }[] = [];
  for (const pay of result.payments) {
    const repCodes = [...new Set(alertsByFile.get(pay.file) ?? [])].sort();
    for (const pago of pay.pagos) {
      const impSum = sumMoney(pago.doctos.map((d) => d.impPagado));
      pagoRows.push({ moneda: pago.monedaP, monto: pago.monto });
      const row = s2.addRow([
        sanitizeCellText(pay.file),
        pay.uuid,
        pay.fecha,
        pago.fechaPago,
        sanitizeCellText(pago.formaDePago),
        pago.monedaP,
        moneyCell(pago.tipoCambioP || '0'),
        moneyCell(pago.monto),
        pago.doctos.length,
        sanitizeCellText(pago.doctos.map((d) => d.idDocumento).join('; ')),
        moneyCell(impSum),
        sanitizeCellText(repCodes.join('; ')),
      ]);
      moneyCols(row, [8, 11]);
    }
  }
  const payTotal = s2.addRow([
    'TOTAL PAGOS (MXN)',
    '',
    '',
    '',
    '',
    'MXN',
    '',
    moneyCell(sumMoney(pagoRows.filter((p) => p.moneda === 'MXN').map((p) => p.monto))),
    '',
    '',
    '',
    '',
  ]);
  moneyCols(payTotal, [8]);
  payTotal.font = { bold: true };
  payTotal.eachCell((c) => {
    c.fill = TOTAL_FILL;
  });

  s2.addRow([]);
  s2.addRow([]);
  const detTitle = s2.addRow(['Detalle de documentos relacionados (DoctoRelacionado)']);
  detTitle.font = { bold: true, size: 12 };
  const detHeader = addHeader(s2, [
    'Archivo REP',
    'UUID REP',
    'Fecha Pago',
    'UUID Factura',
    'Folio',
    'Moneda DR',
    'Equivalencia DR',
    'Num Parcialidad',
    'Imp Saldo Ant',
    'Imp Pagado',
    'Imp Saldo Insoluto',
  ]);
  // Ajustar anchos de la segunda tabla (columnas 13+ se crean en la misma hoja)
  const detStartCol = 1;
  for (const pay of result.payments) {
    for (const pago of pay.pagos) {
      for (const d of pago.doctos) {
        const row = s2.addRow([
          sanitizeCellText(pay.file),
          pay.uuid,
          pago.fechaPago,
          d.idDocumento,
          sanitizeCellText(d.folio),
          d.monedaDR,
          moneyCell(d.equivalenciaDR),
          d.numParcialidad,
          moneyCell(d.impSaldoAnt),
          moneyCell(d.impPagado),
          moneyCell(d.impSaldoInsoluto),
        ]);
        moneyCols(row, [7, 9, 10, 11]);
      }
    }
  }
  s2.autoFilter = {
    from: { row: payHeader.number, column: 1 },
    to: { row: payHeader.number + pagoRows.length, column: 12 },
  };
  s2.views = [{ state: 'frozen', ySplit: payHeader.number }];
  void detHeader;
  void detStartCol;

  // ---------- Hoja 3: Alertas ----------
  const s3 = wb.addWorksheet(SHEET_NAMES[2]);
  setupSheet(s3, [8, 30, 10, 34, 40, 40, 90]);
  title(s3, 'Alertas de conciliación', 7);
  s3.addRow([
    `Total alertas: ${summary.alertasTotal} · Errores: ${summary.errores} · Avisos: ${summary.avisos} · Archivos con error: ${summary.fileErrors}`,
  ]);
  s3.addRow([]);
  const alertHeader = addHeader(s3, [
    'Regla',
    'Código',
    'Severidad',
    'Archivo',
    'UUID',
    'Facturas afectadas',
    'Mensaje',
  ]);
  const alertRows: Alert[] = result.alerts;
  for (const a of alertRows) {
    const rule = RULES_BY_ID[a.ruleId];
    s3.addRow([
      sanitizeCellText(rule ? `${a.ruleId} — ${rule.title}` : a.ruleId),
      sanitizeCellText(a.code),
      a.severity,
      sanitizeCellText(a.file),
      sanitizeCellText(a.uuid ?? ''),
      sanitizeCellText((a.invoiceUuids ?? []).join('; ')),
      sanitizeCellText(a.message),
    ]);
  }
  const alertTotalRow = s3.addRow([
    `TOTAL ALERTAS`,
    '',
    '',
    '',
    '',
    '',
    `${alertRows.length} alerta(s): ${summary.errores} error(es), ${summary.avisos} aviso(s)`,
  ]);
  alertTotalRow.font = { bold: true };
  alertTotalRow.eachCell((c) => {
    c.fill = TOTAL_FILL;
  });
  s3.autoFilter = {
    from: { row: alertHeader.number, column: 1 },
    to: { row: alertHeader.number + alertRows.length, column: 7 },
  };
  s3.views = [{ state: 'frozen', ySplit: alertHeader.number }];

  return wb;
}

/** Serializa el libro a bytes XLSX (compatible con navegador y Node). */
export async function exportWorkbookBuffer(result: ReconcileResult): Promise<Uint8Array> {
  const wb = buildWorkbook(result);
  const data = await wb.xlsx.writeBuffer();
  return new Uint8Array(data as ArrayBuffer);
}

/** Celda de texto normalizada para comparaciones de pruebas. */
export function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    const v: any = value;
    if ('result' in v) return String(v.result ?? '');
    if ('text' in v) return String(v.text ?? '');
    if ('richText' in v) return v.richText.map((r: any) => r.text).join('');
  }
  return String(value);
}
