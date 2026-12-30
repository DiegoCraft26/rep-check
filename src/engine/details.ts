import type { Alert, ReconcileResult } from './types';

export interface InvoicePagoDetail {
  file: string;
  repUuid: string;
  fechaPago: string;
  formaPago: string;
  monedaP: string;
  montoPago: string;
  numParcialidad: number;
  monedaDR: string;
  equivalenciaDR: string;
  saldoAnt: string;
  pagado: string;
  insoluto: string;
}

export interface InvoiceDetails {
  uuid: string;
  pagos: InvoicePagoDetail[];
  alerts: Alert[];
  ncUuids: string[];
}

/**
 * Devuelve el detalle de una factura a partir del resultado de conciliación:
 * pagos aplicados (en orden de fecha/archivo/parcialidad), alertas que la afectan
 * y notas de crédito relacionadas. Función pura y determinista.
 */
export function getInvoiceDetails(result: ReconcileResult, uuid: string): InvoiceDetails {
  const pagos: InvoicePagoDetail[] = [];
  for (const pay of result.payments) {
    for (const pago of pay.pagos) {
      for (const d of pago.doctos) {
        if (d.idDocumento !== uuid) continue;
        pagos.push({
          file: pay.file,
          repUuid: pay.uuid,
          fechaPago: pago.fechaPago,
          formaPago: pago.formaDePago,
          monedaP: pago.monedaP,
          montoPago: pago.monto,
          numParcialidad: d.numParcialidad,
          monedaDR: d.monedaDR,
          equivalenciaDR: d.equivalenciaDR,
          saldoAnt: d.impSaldoAnt,
          pagado: d.impPagado,
          insoluto: d.impSaldoInsoluto,
        });
      }
    }
  }
  pagos.sort(
    (a, b) =>
      a.fechaPago.localeCompare(b.fechaPago) ||
      a.file.localeCompare(b.file) ||
      a.numParcialidad - b.numParcialidad ||
      a.repUuid.localeCompare(b.repUuid),
  );
  const alerts = result.alerts.filter(
    (a) => (a.invoiceUuids ?? []).includes(uuid) || a.uuid === uuid,
  );
  const invoice = result.invoices.find((i) => i.uuid === uuid);
  return {
    uuid,
    pagos,
    alerts,
    ncUuids: invoice ? [...invoice.ncUuids] : [],
  };
}
