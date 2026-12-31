import { summarizeAlertsByRule } from './alertSummary';
import { formatMoney, parseAmount, dec } from './decimal';
import { RULES_BY_ID } from './rules';
import type { Alert, ReconcileResult } from './types';
import {
  buildXlsx,
  type XlsxCell,
  type XlsxCellInput,
  type XlsxSheet,
  type XlsxStyle,
} from './xlsxWriter';

export const SHEET_NAMES = ['Resumen y Facturas', 'Pagos', 'Alertas'] as const;

/** Neutraliza inyección de fórmulas y trunca al máximo de una celda de Excel. */
export function sanitizeCellText(value: unknown): string {
  if (value === undefined || value === null) return '';
  let s = String(value);
  if (/^[=+\-@\t\r\n]/.test(s)) s = `'${s}`;
  if (s.length > 32767) s = s.slice(0, 32767);
  return s;
}

function text(value: unknown, style?: XlsxStyle): XlsxCell {
  return { value: sanitizeCellText(value), style };
}

function moneyNumber(value: string | number): number {
  const textValue = typeof value === 'number' ? value.toFixed(2) : value;
  const parsed = parseAmount(textValue);
  return parsed ? Number(parsed.toFixed(2)) : 0;
}

function moneyCell(value: string | number, style: XlsxStyle = 'money'): XlsxCell {
  return { value: moneyNumber(value), style };
}

function sumMoney(values: string[]): string {
  let total = dec(0);
  for (const v of values) {
    const p = parseAmount(v);
    if (p) total = total.plus(p);
  }
  return formatMoney(total);
}

/**
 * Construye las 3 hojas del libro con totales calculados con Decimal
 * exactamente iguales a los mostrados en pantalla (mismas funciones de resumen).
 */
export function buildSheets(result: ReconcileResult): XlsxSheet[] {
  const summary = result.summary;

  // ---------- Hoja 1: Resumen y Facturas ----------
  const rows1: XlsxCellInput[][] = [];
  rows1.push([text('rep-check — Conciliación CFDI 4.0 PPD vs Complementos de Pago (REP)', 'title')]);
  rows1.push([text('Procesamiento 100% local en el navegador · Sin servidor ni envío de XML')]);
  rows1.push([
    text(
      `Reglas: ${result.rulesVersion} · Archivos procesados: ${result.filesProcessed} · Ignorados (no XML): ${result.filesIgnored}`,
    ),
  ]);
  rows1.push([]);
  rows1.push([text('Resumen', 'header'), text('Valor', 'header')]);
  const summaryRows: [string, string | number, XlsxStyle?][] = [
    ['Facturas (todas)', summary.facturasTotal],
    ['Facturas MXN', summary.facturasMxn],
    ['Facturas moneda extranjera', summary.facturasMonedaExtranjera],
    ['Total facturado (MXN)', moneyNumber(summary.facturadoMxn), 'money'],
    ['Total pagado (MXN)', moneyNumber(summary.pagadoMxn), 'money'],
    ['Saldo insoluto (MXN)', moneyNumber(summary.saldoMxn), 'money'],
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
  for (const [label, value, style] of summaryRows) {
    rows1.push([text(label), { value, style }]);
  }
  rows1.push([]);
  rows1.push([]);
  rows1.push([text('Facturas del lote', 'title')]);
  const invHeaderIndex = rows1.length; // 0-based; header row number = +1
  const invHeaders = [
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
  ];
  rows1.push(invHeaders.map((h) => text(h, 'header')));
  for (const inv of result.invoices) {
    rows1.push([
      text(inv.status),
      text(inv.uuid),
      text(`${inv.serie}-${inv.folio}`),
      text(inv.fecha),
      text(inv.emisorRfc),
      text(inv.emisorNombre),
      text(inv.receptorRfc),
      text(inv.receptorNombre),
      text(inv.moneda),
      moneyCell(inv.total),
      moneyCell(inv.pagado),
      moneyCell(inv.saldo),
      { value: inv.parcialidades },
      { value: inv.ultimaParcialidad },
      text(inv.metodoPago),
      text(inv.file),
      text(inv.alertCodes.join('; ')),
    ]);
  }
  const mxnInvoices = result.invoices.filter((i) => i.moneda === 'MXN');
  rows1.push([
    text('TOTAL (MXN)', 'total'),
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    text('MXN', 'total'),
    moneyCell(sumMoney(mxnInvoices.map((i) => i.total)), 'moneyTotal'),
    moneyCell(sumMoney(mxnInvoices.map((i) => i.pagado)), 'moneyTotal'),
    moneyCell(sumMoney(mxnInvoices.map((i) => i.saldo)), 'moneyTotal'),
    null,
    null,
    null,
    null,
    null,
  ]);

  const sheet1: XlsxSheet = {
    name: SHEET_NAMES[0],
    columns: [16, 40, 14, 21, 15, 30, 15, 30, 10, 14, 14, 14, 13, 16, 12, 34, 34],
    freezeRows: invHeaderIndex + 1,
    autoFilter: {
      fromRow: invHeaderIndex + 1,
      fromCol: 1,
      toRow: invHeaderIndex + 1 + result.invoices.length,
      toCol: 17,
    },
    rows: rows1,
  };

  // ---------- Hoja 2: Pagos ----------
  const rows2: XlsxCellInput[][] = [];
  rows2.push([text('Pagos recibidos (Complementos de Pago Pagos 2.0)', 'title')]);
  rows2.push([]);
  rows2.push([text('Pagos por nodo Pago', 'title')]);
  const payHeaderIndex = rows2.length;
  const payHeaders = [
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
  ];
  rows2.push(payHeaders.map((h) => text(h, 'header')));
  const alertsByFile = new Map<string, string[]>();
  for (const a of result.alerts) {
    if (!alertsByFile.has(a.file)) alertsByFile.set(a.file, []);
    alertsByFile.get(a.file)!.push(a.code);
  }
  const pagoRows: { moneda: string; monto: string }[] = [];
  for (const pay of result.payments) {
    const repCodes = [...new Set(alertsByFile.get(pay.file) ?? [])].sort();
    for (const pago of pay.pagos) {
      // ImpPagado va en MonedaDR: no se suman monedas distintas.
      const unaMoneda = new Set(pago.doctos.map((d) => d.monedaDR)).size === 1;
      pagoRows.push({ moneda: pago.monedaP, monto: pago.monto });
      rows2.push([
        text(pay.file),
        text(pay.uuid),
        text(pay.fecha),
        text(pago.fechaPago),
        text(pago.formaDePago),
        text(pago.monedaP),
        text(pago.tipoCambioP),
        moneyCell(pago.monto),
        { value: pago.doctos.length },
        text(pago.doctos.map((d) => d.idDocumento).join('; ')),
        unaMoneda
          ? moneyCell(sumMoney(pago.doctos.map((d) => d.impPagado)))
          : text('varias monedas'),
        text(repCodes.join('; ')),
      ]);
    }
  }
  rows2.push([
    text('TOTAL PAGOS (MXN)', 'total'),
    null,
    null,
    null,
    null,
    text('MXN', 'total'),
    null,
    moneyCell(
      sumMoney(pagoRows.filter((p) => p.moneda === 'MXN').map((p) => p.monto)),
      'moneyTotal',
    ),
    null,
    null,
    null,
    null,
  ]);
  rows2.push([]);
  rows2.push([]);
  rows2.push([text('Detalle de documentos relacionados (DoctoRelacionado)', 'title')]);
  rows2.push(
    [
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
    ].map((h) => text(h, 'header')),
  );
  for (const pay of result.payments) {
    for (const pago of pay.pagos) {
      for (const d of pago.doctos) {
        rows2.push([
          text(pay.file),
          text(pay.uuid),
          text(pago.fechaPago),
          text(d.idDocumento),
          text(d.folio),
          text(d.monedaDR),
          text(d.equivalenciaDR),
          { value: d.numParcialidad },
          moneyCell(d.impSaldoAnt),
          moneyCell(d.impPagado),
          moneyCell(d.impSaldoInsoluto),
        ]);
      }
    }
  }
  const sheet2: XlsxSheet = {
    name: SHEET_NAMES[1],
    columns: [34, 40, 21, 21, 12, 12, 11, 14, 9, 40, 15, 28],
    freezeRows: payHeaderIndex + 1,
    autoFilter: {
      fromRow: payHeaderIndex + 1,
      fromCol: 1,
      toRow: payHeaderIndex + 1 + pagoRows.length,
      toCol: 12,
    },
    rows: rows2,
  };

  // ---------- Hoja 3: Alertas ----------
  const rows3: XlsxCellInput[][] = [];
  rows3.push([text('Alertas de conciliación', 'title')]);
  rows3.push([
    text(
      `Total alertas: ${summary.alertasTotal} · Errores: ${summary.errores} · Avisos: ${summary.avisos} · Archivos con error: ${summary.fileErrors}`,
    ),
  ]);
  rows3.push([]);
  const alertHeaderIndex = rows3.length;
  rows3.push(
    ['Regla', 'Código', 'Severidad', 'Archivo', 'UUID', 'Facturas afectadas', 'Mensaje'].map(
      (h) => text(h, 'header'),
    ),
  );
  const alertRows: Alert[] = result.alerts;
  for (const a of alertRows) {
    const rule = RULES_BY_ID[a.ruleId];
    rows3.push([
      text(rule ? `${a.ruleId} — ${rule.title}` : a.ruleId),
      text(a.code),
      text(a.severity),
      text(a.file),
      text(a.uuid ?? ''),
      text((a.invoiceUuids ?? []).join('; ')),
      text(a.message),
    ]);
  }
  rows3.push([
    text('TOTAL ALERTAS', 'total'),
    null,
    null,
    null,
    null,
    null,
    text(
      `${alertRows.length} alerta(s): ${summary.errores} error(es), ${summary.avisos} aviso(s)`,
      'total',
    ),
  ]);
  // Resumen por regla R01–R12 debajo de la tabla de alertas
  rows3.push([]);
  rows3.push([text('Resumen por regla (R01–R12)', 'title')]);
  rows3.push(
    ['Regla', 'Título', 'Total', 'Errores', 'Avisos', 'Códigos'].map((h) => text(h, 'header')),
  );
  const ruleSummary = summarizeAlertsByRule(result.alerts);
  let reglaTotal = 0;
  let reglaErrores = 0;
  let reglaAvisos = 0;
  for (const r of ruleSummary) {
    reglaTotal += r.total;
    reglaErrores += r.errors;
    reglaAvisos += r.warns;
    rows3.push([
      text(r.ruleId),
      text(r.title),
      { value: r.total },
      { value: r.errors },
      { value: r.warns },
      text(r.codes.join('; ')),
    ]);
  }
  rows3.push([
    text('TOTAL', 'total'),
    null,
    { value: reglaTotal, style: 'total' },
    { value: reglaErrores, style: 'total' },
    { value: reglaAvisos, style: 'total' },
    null,
  ]);
  const sheet3: XlsxSheet = {
    name: SHEET_NAMES[2],
    columns: [8, 30, 10, 34, 40, 40, 90],
    freezeRows: alertHeaderIndex + 1,
    autoFilter: {
      fromRow: alertHeaderIndex + 1,
      fromCol: 1,
      toRow: alertHeaderIndex + 1 + alertRows.length,
      toCol: 7,
    },
    rows: rows3,
  };

  return [sheet1, sheet2, sheet3];
}

/** Serializa el libro a bytes XLSX (compatible con navegador y Node). */
export async function exportWorkbookBuffer(result: ReconcileResult): Promise<Uint8Array> {
  return buildXlsx({
    sheets: buildSheets(result),
    creator: 'rep-check',
    title: 'Conciliación CFDI 4.0 PPD vs REP',
    description: 'Generado localmente en el navegador; datos del lote procesado.',
  });
}
