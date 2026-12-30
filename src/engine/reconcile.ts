import { Decimal } from 'decimal.js';
import { TOL, ZERO, formatMoney, parseAmount, withinTol } from './decimal';
import { isXmlFileName, parseXmlFile } from './parser';
import { RULES_VERSION } from './rules';
import type {
  Alert,
  DoctoRelacionado,
  FileError,
  InputFile,
  Invoice,
  InvoiceResult,
  InvoiceStatus,
  OrphanDocto,
  PagoItem,
  PaymentDoc,
  ReconcileResult,
  Severity,
  StatusCounts,
} from './types';

interface DoctoRef {
  payment: PaymentDoc;
  pago: PagoItem;
  docto: DoctoRelacionado;
  pagoIndex: number;
}

function d(value: string): Decimal {
  const parsed = parseAmount(value);
  if (parsed === null) throw new Error(`Monto inválido: ${value}`);
  return parsed;
}

function datePart(value: string): string {
  return (value || '').slice(0, 10);
}

export interface ProcessOptions {
  /** Marca de tiempo para elapsedMs (inyectable en pruebas). */
  now?: () => number;
}

/**
 * Motor determinista: parsea CFDI 4.0 / REP Pagos 2.0, cruza por UUID y aplica las 12 reglas.
 * No usa red, IA, reloj ni aleatoriedad en la lógica de negocio.
 */
export function processXmlFiles(files: InputFile[], _options: ProcessOptions = {}): ReconcileResult {
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name));

  const alerts: Alert[] = [];
  const fileErrors: FileError[] = [];
  const invoiceMap = new Map<string, Invoice>();
  const paymentMap = new Map<string, PaymentDoc>();
  const egresoMap = new Map<string, Invoice>();
  const parseInvoiceOrder: Invoice[] = [];
  let filesProcessed = 0;
  let filesIgnored = 0;

  const pushAlert = (alert: Alert) => alerts.push(alert);

  for (const f of sorted) {
    if (f.error) {
      filesProcessed += 1;
      const code = f.error.code.startsWith(`${f.error.ruleId}:`)
        ? f.error.code
        : `${f.error.ruleId}:${f.error.code}`;
      const fileError: FileError = {
        file: f.name,
        ruleId: f.error.ruleId,
        code,
        message: f.error.message,
      };
      fileErrors.push(fileError);
      pushAlert({
        ruleId: f.error.ruleId,
        code,
        severity: f.error.severity ?? 'error',
        file: f.name,
        message: f.error.message,
      });
      continue;
    }
    if (!isXmlFileName(f.name)) {
      filesIgnored += 1;
      continue;
    }
    filesProcessed += 1;
    const parsed = parseXmlFile(f.name, f.text);
    if (parsed.kind === 'error') {
      const err = parsed.error;
      const fileError: FileError = {
        file: err.file,
        ruleId: err.ruleId,
        code: err.code,
        message: err.message,
      };
      fileErrors.push(fileError);
      pushAlert({
        ruleId: err.ruleId,
        code: err.code,
        severity: err.severity,
        file: err.file,
        message: err.message,
      });
      continue;
    }
    if (parsed.kind === 'invoice') {
      const inv = parsed.invoice;
      if (inv.tipo === 'E') {
        if (egresoMap.has(inv.uuid)) {
          pushAlert({
            ruleId: 'R01',
            code: 'R01:UUID_DUPLICADO',
            severity: 'warn',
            file: inv.file,
            uuid: inv.uuid,
            message: `UUID de egreso duplicado (${inv.uuid}); se conserva el primer archivo (${egresoMap.get(inv.uuid)!.file}).`,
          });
          continue;
        }
        egresoMap.set(inv.uuid, inv);
        continue;
      }
      if (invoiceMap.has(inv.uuid)) {
        pushAlert({
          ruleId: 'R01',
          code: 'R01:UUID_DUPLICADO',
          severity: 'warn',
          file: inv.file,
          uuid: inv.uuid,
          message: `UUID de factura duplicado (${inv.uuid}); se conserva el primer archivo (${invoiceMap.get(inv.uuid)!.file}).`,
        });
        continue;
      }
      invoiceMap.set(inv.uuid, inv);
      parseInvoiceOrder.push(inv);
      continue;
    }
    if (parsed.kind === 'payment') {
      const pay = parsed.payment;
      if (paymentMap.has(pay.uuid)) {
        pushAlert({
          ruleId: 'R01',
          code: 'R01:UUID_DUPLICADO',
          severity: 'warn',
          file: pay.file,
          uuid: pay.uuid,
          message: `UUID de REP duplicado (${pay.uuid}); se conserva el primer archivo (${paymentMap.get(pay.uuid)!.file}).`,
        });
        continue;
      }
      paymentMap.set(pay.uuid, pay);
    }
  }

  const invoices = [...invoiceMap.values()];
  const payments = [...paymentMap.values()];
  const egresos = [...egresoMap.values()];

  const pagadoMap = new Map<string, Decimal>();
  const doctosMap = new Map<string, DoctoRef[]>();
  const ncMap = new Map<string, string[]>();
  const orphans: OrphanDocto[] = [];
  const alertKeys = new Set<string>();

  const addInvoiceAlert = (
    alert: Alert,
    keyParts: string[],
  ) => {
    const key = keyParts.join('|');
    if (alertKeys.has(key)) return;
    alertKeys.add(key);
    alerts.push(alert);
  };

  // R12: notas de crédito / CFDI de egreso
  for (const eg of egresos) {
    const related = eg.relatedUuids.filter((u) => invoiceMap.has(u.toUpperCase()));
    if (related.length === 0) {
      pushAlert({
        ruleId: 'R12',
        code: 'R12:NOTA_CREDITO_SIN_RELACION',
        severity: 'warn',
        file: eg.file,
        uuid: eg.uuid,
        message:
          'CFDI de egreso (nota de crédito) sin relación con una factura del lote; revísalo manualmente.',
      });
      continue;
    }
    for (const rel of related) {
      const invUuid = rel.toUpperCase();
      const inv = invoiceMap.get(invUuid)!;
      if (!ncMap.has(invUuid)) ncMap.set(invUuid, []);
      ncMap.get(invUuid)!.push(eg.uuid);
      pushAlert({
        ruleId: 'R12',
        code: 'R12:NOTA_CREDITO_RELACIONADA',
        severity: 'warn',
        file: eg.file,
        uuid: eg.uuid,
        invoiceUuids: [invUuid],
        message: `Nota de crédito ${eg.serie}-${eg.folio} (${eg.uuid}) relacionada con la factura ${inv.serie}-${inv.folio} (${invUuid}); revisa si disminuye el saldo.`,
      });
    }
  }

  // Cruce docto por docto
  for (const pay of payments) {
    pay.pagos.forEach((pago, pagoIndex) => {
      for (const docto of pago.doctos) {
        const inv = invoiceMap.get(docto.idDocumento);
        if (!inv) {
          orphans.push({
            file: pay.file,
            uuid: docto.idDocumento,
            folio: docto.folio,
            pagoFecha: pago.fechaPago,
            impPagado: docto.impPagado,
          });
          pushAlert({
            ruleId: 'R05',
            code: 'R05:UUID_HUERFANO',
            severity: 'error',
            file: pay.file,
            uuid: docto.idDocumento,
            message: `El REP referencia la factura ${docto.idDocumento} que no está en el lote (UUID huérfano).`,
          });
          continue;
        }

        if (inv.metodoPago !== 'PPD') {
          addInvoiceAlert(
            {
              ruleId: 'R02',
              code: 'R02:DOCTO_A_NO_PPD',
              severity: 'warn',
              file: pay.file,
              uuid: docto.idDocumento,
              invoiceUuids: [inv.uuid],
              message: `El REP relaciona la factura ${inv.uuid}, que tiene MetodoPago ${inv.metodoPago || '(vacío)'} y no PPD.`,
            },
            ['R02:DOCTO_A_NO_PPD', pay.file, inv.uuid],
          );
          continue;
        }

        // R04 RFC
        if (pay.emisorRfc !== inv.receptorRfc || pay.receptorRfc !== inv.emisorRfc) {
          addInvoiceAlert(
            {
              ruleId: 'R04',
              code: 'R04:RFC_MISMATCH',
              severity: 'error',
              file: pay.file,
              uuid: inv.uuid,
              invoiceUuids: [inv.uuid],
              message: `RFC del REP (${pay.emisorRfc} → ${pay.receptorRfc}) no coincide con la factura ${inv.uuid} (${inv.emisorRfc} → ${inv.receptorRfc}).`,
            },
            ['R04:RFC_MISMATCH', pay.file, inv.uuid],
          );
        }

        // R09 moneda del documento relacionado
        if (docto.monedaDR !== inv.moneda) {
          addInvoiceAlert(
            {
              ruleId: 'R09',
              code: 'R09:MONEDA_MISMATCH',
              severity: 'error',
              file: pay.file,
              uuid: inv.uuid,
              invoiceUuids: [inv.uuid],
              message: `MonedaDR ${docto.monedaDR} no coincide con la moneda ${inv.moneda} de la factura ${inv.uuid}.`,
            },
            ['R09:MONEDA_MISMATCH', pay.file, inv.uuid],
          );
        }

        // R09: EquivalenciaDR debe ser 1 cuando MonedaDR == MonedaP
        if (docto.monedaDR === pago.monedaP) {
          const eq = d(docto.equivalenciaDR);
          if (!withinTol(eq, new Decimal(1), TOL)) {
            addInvoiceAlert(
              {
                ruleId: 'R09',
                code: 'R09:EQUIVALENCIA_INVALIDA',
                severity: 'error',
                file: pay.file,
                uuid: inv.uuid,
                invoiceUuids: [inv.uuid],
                message: `EquivalenciaDR ${docto.equivalenciaDR} debe ser 1 cuando MonedaDR ${docto.monedaDR} coincide con MonedaP ${pago.monedaP} (factura ${inv.uuid}).`,
              },
              [
                'R09:EQUIVALENCIA_INVALIDA',
                pay.file,
                inv.uuid,
                String(pagoIndex),
                docto.idDocumento,
              ],
            );
          }
        }

        // R11 fecha de pago anterior a la factura
        if (datePart(pago.fechaPago) < datePart(inv.fecha)) {
          addInvoiceAlert(
            {
              ruleId: 'R11',
              code: 'R11:FECHA_PAGO_ANTERIOR',
              severity: 'error',
              file: pay.file,
              uuid: inv.uuid,
              invoiceUuids: [inv.uuid],
              message: `FechaPago ${datePart(pago.fechaPago)} es anterior a la fecha de la factura ${datePart(inv.fecha)} (${inv.uuid}).`,
            },
            ['R11:FECHA_PAGO_ANTERIOR', pay.file, inv.uuid],
          );
        }

        const saldoAnt = d(docto.impSaldoAnt);
        const pagado = d(docto.impPagado);
        const insoluto = d(docto.impSaldoInsoluto);

        // R06
        if (!withinTol(insoluto, saldoAnt.minus(pagado), TOL)) {
          addInvoiceAlert(
            {
              ruleId: 'R06',
              code: 'R06:SALDO_INSOLUTO',
              severity: 'error',
              file: pay.file,
              uuid: inv.uuid,
              invoiceUuids: [inv.uuid],
              message: `ImpSaldoInsoluto ${docto.impSaldoInsoluto} ≠ ImpSaldoAnt ${docto.impSaldoAnt} − ImpPagado ${docto.impPagado} (factura ${inv.uuid}).`,
            },
            ['R06:SALDO_INSOLUTO', pay.file, inv.uuid, String(pagoIndex), docto.idDocumento],
          );
        }

        // R08 por docto
        if (pagado.minus(saldoAnt).gt(TOL)) {
          addInvoiceAlert(
            {
              ruleId: 'R08',
              code: 'R08:PAGO_EXCEDE_SALDO',
              severity: 'error',
              file: pay.file,
              uuid: inv.uuid,
              invoiceUuids: [inv.uuid],
              message: `ImpPagado ${docto.impPagado} excede ImpSaldoAnt ${docto.impSaldoAnt} en la factura ${inv.uuid}.`,
            },
            ['R08:PAGO_EXCEDE_SALDO', pay.file, inv.uuid, String(pagoIndex), docto.idDocumento],
          );
        }

        const current = pagadoMap.get(inv.uuid) ?? ZERO;
        pagadoMap.set(inv.uuid, current.plus(pagado));
        if (!doctosMap.has(inv.uuid)) doctosMap.set(inv.uuid, []);
        doctosMap.get(inv.uuid)!.push({ payment: pay, pago, docto, pagoIndex });
      }
    });
  }

  // R02 sin REP, R07 orden de parcialidades, R08 sobrepago, R09 TC factura
  for (const inv of invoices) {
    if (inv.metodoPago !== 'PPD') continue;
    const refs = doctosMap.get(inv.uuid) ?? [];
    const total = d(inv.total);
    const pagado = pagadoMap.get(inv.uuid) ?? ZERO;

    if (refs.length === 0) {
      addInvoiceAlert(
        {
          ruleId: 'R02',
          code: 'R02:SIN_REP',
          severity: 'warn',
          file: inv.file,
          uuid: inv.uuid,
          invoiceUuids: [inv.uuid],
          message: `Factura PPD ${inv.uuid} sin REP en estos archivos; puede estar pendiente de cobro o el complemento no está en el lote.`,
        },
        ['R02:SIN_REP', inv.uuid],
      );
    }

    if (inv.moneda !== 'MXN') {
      const tc = parseAmount(inv.tipoCambio);
      if (tc === null || tc.lte(0)) {
        addInvoiceAlert(
          {
            ruleId: 'R09',
            code: 'R09:TIPOCAMBIO_INVALIDO',
            severity: 'error',
            file: inv.file,
            uuid: inv.uuid,
            invoiceUuids: [inv.uuid],
            message: `La factura ${inv.uuid} está en moneda ${inv.moneda} y no tiene TipoCambio válido.`,
          },
          ['R09:TIPOCAMBIO_INVALIDO', inv.uuid],
        );
      }
    }

    const sortedRefs = [...refs].sort(
      (a, b) =>
        a.pago.fechaPago.localeCompare(b.pago.fechaPago) ||
        a.payment.file.localeCompare(b.payment.file) ||
        a.docto.numParcialidad - b.docto.numParcialidad ||
        a.docto.idDocumento.localeCompare(b.docto.idDocumento),
    );

    if (sortedRefs.length > 0) {
      let expectedNum = 1;
      let expectedSaldoAnt: Decimal = total;
      let orderReported = false;
      for (const ref of sortedRefs) {
        const saldoAnt = d(ref.docto.impSaldoAnt);
        const numOk = ref.docto.numParcialidad === expectedNum;
        const saldoOk = withinTol(saldoAnt, expectedSaldoAnt, TOL);
        if ((!numOk || !saldoOk) && !orderReported) {
          orderReported = true;
          addInvoiceAlert(
            {
              ruleId: 'R07',
              code: 'R07:PARCIALIDAD_ORDEN',
              severity: 'error',
              file: ref.payment.file,
              uuid: inv.uuid,
              invoiceUuids: [inv.uuid],
              message: `Parcialidad inconsistente para ${inv.uuid}: se esperaba NumParcialidad ${expectedNum} con ImpSaldoAnt ${formatMoney(expectedSaldoAnt)}, pero llega NumParcialidad ${ref.docto.numParcialidad} con ImpSaldoAnt ${ref.docto.impSaldoAnt}.`,
            },
            ['R07:PARCIALIDAD_ORDEN', inv.uuid],
          );
        }
        expectedNum = ref.docto.numParcialidad + 1;
        expectedSaldoAnt = d(ref.docto.impSaldoInsoluto);
      }
    }

    if (pagado.minus(total).gt(TOL)) {
      addInvoiceAlert(
        {
          ruleId: 'R08',
          code: 'R08:SOBREPAGO',
          severity: 'error',
          file: inv.file,
          uuid: inv.uuid,
          invoiceUuids: [inv.uuid],
          message: `Los pagos (${formatMoney(pagado)}) exceden el total de la factura ${inv.uuid} (${inv.total}).`,
        },
        ['R08:SOBREPAGO', inv.uuid],
      );
    }
  }

  // R10 totales del REP y R09 tipo de cambio del pago
  for (const pay of payments) {
    const referenced = new Set<string>();
    for (const pago of pay.pagos) {
      for (const docto of pago.doctos) {
        if (invoiceMap.has(docto.idDocumento)) referenced.add(docto.idDocumento);
      }
    }
    const problems: string[] = [];
    let sumPagos = ZERO;
    for (const pago of pay.pagos) {
      const monto = d(pago.monto);
      sumPagos = sumPagos.plus(monto);
      let converted = ZERO;
      for (const docto of pago.doctos) {
        // Guía SAT Pagos 2.0: con monedas distintas se divide ImpPagado / EquivalenciaDR
        // (EquivalenciaDR = unidades de MonedaDR por una unidad de MonedaP).
        const convertedDocto =
          docto.monedaDR === pago.monedaP
            ? d(docto.impPagado)
            : d(docto.impPagado).dividedBy(d(docto.equivalenciaDR));
        converted = converted.plus(convertedDocto);
      }
      if (!withinTol(converted, monto, TOL)) {
        problems.push(
          `Pago ${pago.fechaPago}: Monto ${pago.monto} ≠ suma convertida de doctos ${formatMoney(converted)}`,
        );
      }
      if (pago.monedaP !== 'MXN') {
        const tc = parseAmount(pago.tipoCambioP);
        if (tc === null || tc.lte(0)) {
          pushAlert({
            ruleId: 'R09',
            code: 'R09:TIPOCAMBIO_INVALIDO',
            severity: 'error',
            file: pay.file,
            uuid: pay.uuid,
            invoiceUuids: [...referenced],
            message: `El pago del REP ${pay.file} está en moneda ${pago.monedaP} y no tiene TipoCambioP válido.`,
          });
        }
      }
    }
    if (!pay.hasTotales) {
      problems.push('falta el nodo Totales');
    } else if (!withinTol(sumPagos, d(pay.montoTotalPagos), TOL)) {
      problems.push(
        `Totales.MontoTotalPagos ${pay.montoTotalPagos} ≠ suma de Pago.Monto ${formatMoney(sumPagos)}`,
      );
    }
    if (problems.length > 0) {
      pushAlert({
        ruleId: 'R10',
        code: 'R10:TOTALES_INCONSISTENTES',
        severity: 'error',
        file: pay.file,
        uuid: pay.uuid,
        invoiceUuids: [...referenced],
        message: `Totales del REP inconsistentes (${pay.file}): ${problems.join('; ')}.`,
      });
    }
  }

  // Alertas adjuntas por factura
  const alertsByInvoice = new Map<string, Alert[]>();
  for (const a of alerts) {
    for (const invUuid of a.invoiceUuids ?? []) {
      if (!alertsByInvoice.has(invUuid)) alertsByInvoice.set(invUuid, []);
      alertsByInvoice.get(invUuid)!.push(a);
    }
  }

  const results: InvoiceResult[] = parseInvoiceOrder
    .map((inv) => {
      const attached = alertsByInvoice.get(inv.uuid) ?? [];
      const alertCodes = [...new Set(attached.map((a) => a.code))].sort();
      const refs = doctosMap.get(inv.uuid) ?? [];
      const pagado = pagadoMap.get(inv.uuid) ?? ZERO;
      const total = d(inv.total);
      const saldo = total.minus(pagado);
      const ncUuids = ncMap.get(inv.uuid) ?? [];
      const blocked = attached.some((a) => a.severity === 'error' || a.severity === 'warn');

      let status: InvoiceStatus;
      if (inv.metodoPago !== 'PPD') {
        status = 'NO_PPD';
      } else if (ncUuids.length > 0) {
        status = 'REVISAR';
      } else if (refs.length === 0) {
        status = 'SIN_REP';
      } else if (pagado.minus(total).gt(TOL)) {
        status = 'EXCEDIDA';
      } else if (blocked) {
        status = 'REVISAR';
      } else if (withinTol(pagado, total, TOL)) {
        status = 'PAGADA';
      } else {
        status = 'PARCIAL';
      }

      if (inv.metodoPago !== 'PPD') {
        return {
          ...inv,
          status,
          pagado: '0.00',
          saldo: '0.00',
          totalPagos: 0,
          parcialidades: 0,
          ultimaParcialidad: 0,
          ncUuids,
          alertCodes,
        };
      }

      const parcialidades = refs.length;
      const ultimaParcialidad = refs.reduce(
        (max, r) => Math.max(max, r.docto.numParcialidad),
        0,
      );
      return {
        ...inv,
        status,
        pagado: formatMoney(pagado),
        saldo: formatMoney(saldo),
        totalPagos: refs.length,
        parcialidades,
        ultimaParcialidad,
        ncUuids,
        alertCodes,
      };
    })
    .sort((a, b) => a.file.localeCompare(b.file) || a.uuid.localeCompare(b.uuid));

  const statusCounts: StatusCounts = {
    PAGADA: 0,
    PARCIAL: 0,
    SIN_REP: 0,
    NO_PPD: 0,
    EXCEDIDA: 0,
    REVISAR: 0,
  };
  let facturadoMxn = ZERO;
  let pagadoMxn = ZERO;
  let saldoMxn = ZERO;
  let facturasMxn = 0;
  let facturasMonedaExtranjera = 0;
  for (const inv of results) {
    statusCounts[inv.status] += 1;
    if (inv.moneda === 'MXN') {
      facturasMxn += 1;
      facturadoMxn = facturadoMxn.plus(d(inv.total));
      pagadoMxn = pagadoMxn.plus(d(inv.pagado));
      saldoMxn = saldoMxn.plus(d(inv.saldo));
    } else {
      facturasMonedaExtranjera += 1;
    }
  }

  const sortedAlerts = [...alerts].sort(
    (a, b) =>
      a.ruleId.localeCompare(b.ruleId) ||
      a.file.localeCompare(b.file) ||
      a.code.localeCompare(b.code) ||
      a.message.localeCompare(b.message),
  );

  const finished = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    invoices: results,
    egresos: [...egresos].sort((a, b) => a.file.localeCompare(b.file)),
    payments: [...payments].sort(
      (a, b) => a.file.localeCompare(b.file) || a.uuid.localeCompare(b.uuid),
    ),
    alerts: sortedAlerts,
    fileErrors: [...fileErrors].sort(
      (a, b) => a.file.localeCompare(b.file) || a.code.localeCompare(b.code),
    ),
    orphans: [...orphans].sort(
      (a, b) => a.file.localeCompare(b.file) || a.uuid.localeCompare(b.uuid),
    ),
    summary: {
      facturasTotal: results.length,
      facturadoMxn: formatMoney(facturadoMxn),
      pagadoMxn: formatMoney(pagadoMxn),
      saldoMxn: formatMoney(saldoMxn),
      facturasMxn,
      facturasMonedaExtranjera,
      pagosDocs: payments.length,
      pagosNodos: payments.reduce((acc, p) => acc + p.pagos.length, 0),
      alertasTotal: alerts.length,
      errores: alerts.filter((a) => a.severity === 'error').length,
      avisos: alerts.filter((a) => a.severity === 'warn').length,
      fileErrors: fileErrors.length,
      statusCounts,
    },
    rulesVersion: RULES_VERSION,
    elapsedMs: Math.max(0, finished - started),
    filesProcessed,
    filesIgnored,
  };
}

export type { Severity };
