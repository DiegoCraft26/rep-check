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

export interface NotaCreditoDetail {
  uuid: string;
  serie: string;
  folio: string;
  fecha: string;
  total: string;
  moneda: string;
  emisorRfc: string;
  receptorRfc: string;
  file: string;
}

export interface InvoiceDetails {
  uuid: string;
  pagos: InvoicePagoDetail[];
  alerts: Alert[];
  ncUuids: string[];
  /** CFDI de egreso relacionados con la factura (para revisión, no ajustan saldo). */
  notasCredito: NotaCreditoDetail[];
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
  const ncUuids = invoice ? [...invoice.ncUuids] : [];
  const notasCredito: NotaCreditoDetail[] = [];
  for (const eg of result.egresos) {
    const related =
      eg.relatedUuids.includes(uuid) ||
      (eg.uuid ? ncUuids.includes(eg.uuid) : false);
    if (!related) continue;
    notasCredito.push({
      uuid: eg.uuid,
      serie: eg.serie,
      folio: eg.folio,
      fecha: eg.fecha,
      total: eg.total,
      moneda: eg.moneda,
      emisorRfc: eg.emisorRfc,
      receptorRfc: eg.receptorRfc,
      file: eg.file,
    });
  }
  notasCredito.sort(
    (a, b) =>
      a.fecha.localeCompare(b.fecha) ||
      a.file.localeCompare(b.file) ||
      a.uuid.localeCompare(b.uuid),
  );
  return {
    uuid,
    pagos,
    alerts,
    ncUuids,
    notasCredito,
  };
}
