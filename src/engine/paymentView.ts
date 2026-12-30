import { Decimal } from 'decimal.js';
import type { ReconcileResult } from './types';
import type { SortDir } from './sort';

export interface PagosRow {
  file: string;
  payUuid: string;
  fechaPago: string;
  formaPago: string;
  monedaP: string;
  montoPago: string;
  facturaUuid: string;
  folio: string;
  monedaDR: string;
  equivalenciaDR: string;
  parcialidad: number;
  saldoAnt: string;
  pagado: string;
  insoluto: string;
  alertCodes: string[];
  search: string;
}

export type PagosSortKey = 'fecha' | 'monto' | 'archivo' | 'pagado';

export interface PagosFilters {
  query?: string;
  moneda?: string;
  alertas?: string;
  /** Fecha mínima inclusive YYYY-MM-DD (parte de fecha de pago). */
  from?: string;
  /** Fecha máxima inclusive YYYY-MM-DD. */
  to?: string;
  sortKey?: PagosSortKey | null;
  sortDir?: SortDir;
}

/**
 * Aplana los documentos relacionados de los REP (un renglón por DoctoRelacionado)
 * en un orden determinista (archivo, UUID REP, pago, docto) y adjunta las alertas
 * emitidas para el archivo del REP.
 */
export function flattenPagos(result: ReconcileResult): PagosRow[] {
  const alertsByFile = new Map<string, string[]>();
  for (const a of result.alerts) {
    if (!alertsByFile.has(a.file)) alertsByFile.set(a.file, []);
    alertsByFile.get(a.file)!.push(a.code);
  }
  const rows: PagosRow[] = [];
  for (const pay of result.payments) {
    const alertCodes = [...new Set(alertsByFile.get(pay.file) ?? [])].sort();
    for (const pago of pay.pagos) {
      for (const d of pago.doctos) {
        const row: PagosRow = {
          file: pay.file,
          payUuid: pay.uuid,
          fechaPago: pago.fechaPago,
          formaPago: pago.formaDePago,
          monedaP: pago.monedaP,
          montoPago: pago.monto,
          facturaUuid: d.idDocumento,
          folio: d.folio,
          monedaDR: d.monedaDR,
          equivalenciaDR: d.equivalenciaDR,
          parcialidad: d.numParcialidad,
          saldoAnt: d.impSaldoAnt,
          pagado: d.impPagado,
          insoluto: d.impSaldoInsoluto,
          alertCodes,
          search: '',
        };
        row.search = [
          row.file,
          row.payUuid,
          row.fechaPago,
          row.formaPago,
          row.monedaP,
          row.montoPago,
          row.facturaUuid,
          row.folio,
          row.monedaDR,
          row.equivalenciaDR,
          row.pagado,
          ...alertCodes,
        ]
          .join(' ')
          .toLowerCase();
        rows.push(row);
      }
    }
  }
  return rows;
}

export function pagoMatchesFilters(row: PagosRow, filters: PagosFilters): boolean {
  const q = (filters.query ?? '').trim().toLowerCase();
  if (q && !row.search.includes(q)) return false;
  const moneda = filters.moneda ?? '';
  if (moneda === '__OTRAS__') {
    if (row.monedaDR === 'MXN') return false;
  } else if (moneda && row.monedaDR !== moneda) {
    return false;
  }
  const alertas = filters.alertas ?? '';
  if (alertas === '__CON__' && row.alertCodes.length === 0) return false;
  if (alertas === '__SIN__' && row.alertCodes.length > 0) return false;
  const fecha = (row.fechaPago || '').slice(0, 10);
  if (filters.from && fecha && fecha < filters.from) return false;
  if (filters.to && fecha && fecha > filters.to) return false;
  return true;
}

function toDecimal(value: string): Decimal {
  try {
    return new Decimal(value);
  } catch {
    return new Decimal(0);
  }
}

/** Filtra y ordena una copia de los renglones de Pagos sin mutar la entrada. */
export function filterAndSortPagos(rows: PagosRow[], filters: PagosFilters = {}): PagosRow[] {
  const filtered = rows.filter((r) => pagoMatchesFilters(r, filters));
  const key = filters.sortKey ?? null;
  if (!key) return filtered;
  const dir = filters.sortDir ?? 'asc';
  const factor = dir === 'asc' ? 1 : -1;
  const decorated = filtered.map((row, idx) => ({ row, idx }));
  decorated.sort((a, b) => {
    let cmp: number;
    if (key === 'fecha') {
      cmp = a.row.fechaPago.localeCompare(b.row.fechaPago);
    } else if (key === 'archivo') {
      cmp = a.row.file.localeCompare(b.row.file, 'es') || a.row.payUuid.localeCompare(b.row.payUuid);
    } else if (key === 'monto') {
      cmp = toDecimal(a.row.montoPago).comparedTo(toDecimal(b.row.montoPago));
    } else {
      cmp = toDecimal(a.row.pagado).comparedTo(toDecimal(b.row.pagado));
    }
    if (cmp !== 0) return cmp * factor;
    return a.idx - b.idx;
  });
  return decorated.map((d) => d.row);
}

export function isPagosSortKey(value: string): value is PagosSortKey {
  return ['fecha', 'monto', 'archivo', 'pagado'].includes(value);
}
