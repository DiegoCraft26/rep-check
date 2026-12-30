import { Decimal } from 'decimal.js';
import type { InvoiceResult } from './types';

export type InvoiceSortKey =
  | 'status'
  | 'uuid'
  | 'fecha'
  | 'total'
  | 'pagado'
  | 'saldo'
  | 'parcialidades';

export type SortDir = 'asc' | 'desc';

const NUMERIC_KEYS: InvoiceSortKey[] = ['total', 'pagado', 'saldo', 'parcialidades'];

function numericValue(inv: InvoiceResult, key: InvoiceSortKey): Decimal {
  if (key === 'parcialidades') return new Decimal(inv.parcialidades);
  const raw = inv[key as 'total' | 'pagado' | 'saldo'];
  try {
    return new Decimal(raw);
  } catch {
    return new Decimal(0);
  }
}

function stringValue(inv: InvoiceResult, key: InvoiceSortKey): string {
  if (key === 'status') return inv.status;
  if (key === 'uuid') return inv.uuid;
  if (key === 'fecha') return inv.fecha;
  return '';
}

/**
 * Ordena una copia del arreglo de facturas por la columna indicada.
 * - Importes y parcialidades se comparan con Decimal exacto (no float).
 * - Empates conservan el orden original (orden estable y determinista).
 * - key null devuelve una copia en el orden original.
 */
export function sortInvoices(
  invoices: InvoiceResult[],
  key: InvoiceSortKey | null,
  dir: SortDir = 'asc',
): InvoiceResult[] {
  if (!key) return [...invoices];
  const factor = dir === 'asc' ? 1 : -1;
  const numeric = NUMERIC_KEYS.includes(key);
  const decorated = invoices.map((inv, idx) => ({ inv, idx }));
  decorated.sort((a, b) => {
    let cmp: number;
    if (numeric) {
      cmp = numericValue(a.inv, key).comparedTo(numericValue(b.inv, key));
    } else {
      cmp = stringValue(a.inv, key).localeCompare(stringValue(b.inv, key), 'es');
    }
    if (cmp !== 0) return cmp * factor;
    return a.idx - b.idx;
  });
  return decorated.map((d) => d.inv);
}

export function isInvoiceSortKey(value: string): value is InvoiceSortKey {
  return [
    'status',
    'uuid',
    'fecha',
    'total',
    'pagado',
    'saldo',
    'parcialidades',
  ].includes(value);
}
