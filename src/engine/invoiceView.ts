import type { InvoiceResult } from './types';

export interface InvoiceFilters {
  query?: string;
  status?: string;
  currency?: string;
  alerts?: string;
  /** Fecha mínima inclusive YYYY-MM-DD (parte de fecha de la factura). */
  from?: string;
  /** Fecha máxima inclusive YYYY-MM-DD. */
  to?: string;
}

/** Filtra una factura por texto, estado, moneda, alertas/regla y rango de fechas. */
export function invoiceMatches(inv: InvoiceResult, filters: InvoiceFilters): boolean {
  if (filters.status && inv.status !== filters.status) return false;
  if (filters.currency === '__OTRAS__') {
    if (inv.moneda === 'MXN') return false;
  } else if (filters.currency && inv.moneda !== filters.currency) {
    return false;
  }
  const alerts = filters.alerts ?? '';
  if (alerts === '__CON__' && inv.alertCodes.length === 0) return false;
  if (alerts === '__SIN__' && inv.alertCodes.length > 0) return false;
  if (alerts && alerts.startsWith('R') && !inv.alertCodes.some((c) => c.startsWith(`${alerts}:`))) {
    return false;
  }
  const fecha = (inv.fecha || '').slice(0, 10);
  if (filters.from && fecha && fecha < filters.from) return false;
  if (filters.to && fecha && fecha > filters.to) return false;
  const q = (filters.query ?? '').trim().toLowerCase();
  if (q) {
    const hay = [
      inv.uuid,
      inv.serie,
      inv.folio,
      inv.emisorRfc,
      inv.emisorNombre,
      inv.receptorRfc,
      inv.receptorNombre,
      inv.file,
      inv.status,
      inv.moneda,
      inv.metodoPago,
      ...inv.alertCodes,
    ]
      .join(' ')
      .toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}
