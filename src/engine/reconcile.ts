import { Decimal } from 'decimal.js';
import { TOL, ZERO, formatMoney, parseAmount, withinTol } from './decimal';
import { diferenciasImpuestos } from './impuestos';
import { montoAplicado, totalPagosMxn } from './montoPago';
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

const UUID_EN_TEXTO_RE = /[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}/g;

/** Archivos que no se abren pero que pueden contener CFDI. */
const CONTENEDOR_NO_LEIDO_RE = /\.(rar|7z|tar|gz|tgz|xml\.[a-z0-9]+)$/i;

/** Contenido del comprobante sin el nombre de archivo, para distinguir copia de conflicto. */
function mismoContenido(a: Invoice | PaymentDoc, b: Invoice | PaymentDoc): boolean {
  return JSON.stringify({ ...a, file: '' }) === JSON.stringify({ ...b, file: '' });
}

function facturasDe(doc: Invoice | PaymentDoc): string[] {
  if ('pagos' in doc) return doc.pagos.flatMap((p) => p.doctos.map((x) => x.idDocumento));
  return doc.tipo === 'E' ? doc.relatedUuids : [doc.uuid];
}

/**
 * Compara los RFC del REP con los de la factura. El REP lo emite quien recibe el pago
 * (guía de llenado del complemento de pagos, pág. 20), es decir el emisor de la factura, y lo
 * recibe el cliente. En factoraje o cobranza de terceros uno de los dos lados cambia
 * (nota 5 de la pág. 55 y apéndice 9): sigue siendo revisión manual, no un pago aplicable sin más.
 */
function problemaRfc(pay: PaymentDoc, inv: Invoice): string | null {
  const emisor = pay.emisorRfc === inv.emisorRfc;
  const receptor = pay.receptorRfc === inv.receptorRfc;
  if (emisor && receptor) return null;
  const base = `RFC del REP (${pay.emisorRfc} → ${pay.receptorRfc}) no coincide con la factura ${inv.uuid} (${inv.emisorRfc} → ${inv.receptorRfc})`;
  if (emisor || receptor) {
    return `${base}; si hubo factoraje o cobro por un tercero puede ser correcto y el mismo saldo puede venir en dos REP: revísalo a mano.`;
  }
  if (pay.emisorRfc === inv.receptorRfc && pay.receptorRfc === inv.emisorRfc) {
    return `${base}: están invertidos; el REP lo emite quien cobra, no quien paga.`;
  }
  return `${base}.`;
}

export interface ProcessOptions {
  /** Marca de tiempo para elapsedMs (inyectable en pruebas). */
  now?: () => number;
  /**
   * Se llama una vez por archivo con el documento ya interpretado (null si no se pudo leer) y
   * el motivo por el que la conciliación lo rechaza, si lo hay. Devolver true indica que otro
   * módulo ya lo atiende (nómina, traslado, acuse): entonces no se reporta como error aquí.
   */
  onArchivo?: (archivo: string, doc: any | null, error: string | null) => boolean | void;
}

/**
 * Motor determinista: parsea CFDI 4.0 / REP Pagos 2.0, cruza por UUID y aplica las 12 reglas.
 * No usa red, IA, reloj ni aleatoriedad en la lógica de negocio.
 */
export function processXmlFiles(files: InputFile[], options: ProcessOptions = {}): ReconcileResult {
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
  /** Archivos rechazados, para avisar en las facturas que mencionan. */
  const rechazados: { alert: Alert; text: string }[] = [];
  const vistos = new Map<string, { doc: Invoice | PaymentDoc; clase: string }>();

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
      options.onArchivo?.(f.name, null, f.error.message);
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
      if (CONTENEDOR_NO_LEIDO_RE.test(f.name)) {
        pushAlert({
          ruleId: 'R01',
          code: 'R01:ARCHIVO_NO_LEIDO',
          severity: 'warn',
          file: f.name,
          message: `${f.name} no se abrió: solo se leen .xml y .zip. Si trae CFDI, extráelos y vuelve a cargar; la conciliación no los incluye.`,
        });
      }
      continue;
    }
    filesProcessed += 1;
    let documento: any = null;
    const parsed = parseXmlFile(f.name, f.text, (doc) => {
      documento = doc;
    });
    const atendido = options.onArchivo?.(
      f.name,
      documento,
      parsed.kind === 'error' ? parsed.error.message : null,
    );
    if (parsed.kind === 'error') {
      if (atendido === true) continue;
      const err = parsed.error;
      const fileError: FileError = {
        file: err.file,
        ruleId: err.ruleId,
        code: err.code,
        message: err.message,
      };
      fileErrors.push(fileError);
      const alert: Alert = {
        ruleId: err.ruleId,
        code: err.code,
        severity: err.severity,
        file: err.file,
        message: err.message,
      };
      pushAlert(alert);
      // Traslados, nómina, etc. mencionan facturas sin afectar su cobro.
      if (err.code !== 'R01:TIPO_NO_SOPORTADO') rechazados.push({ alert, text: f.text });
      continue;
    }
    // Mismo folio fiscal con contenido u origen distinto: no hay forma de saber cuál es el bueno.
    const doc = parsed.kind === 'invoice' ? parsed.invoice : parsed.payment;
    const clase = parsed.kind === 'payment' ? 'REP' : parsed.invoice.tipo === 'E' ? 'egreso' : 'factura';
    const previo = vistos.get(doc.uuid);
    if (previo && !mismoContenido(previo.doc, doc)) {
      pushAlert({
        ruleId: 'R01',
        code: 'R01:UUID_CONFLICTO',
        severity: 'error',
        file: doc.file,
        uuid: doc.uuid,
        invoiceUuids: [...new Set([...facturasDe(previo.doc), ...facturasDe(doc)])],
        message: `El UUID ${doc.uuid} aparece con contenido distinto en ${previo.doc.file} (${previo.clase}) y ${doc.file} (${clase}); se usó el primero. Verifica cuál es el timbrado antes de confiar en el saldo.`,
      });
      continue;
    }
    if (!previo) vistos.set(doc.uuid, { doc, clase });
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

  for (const { alert, text } of rechazados) {
    const menciones = new Set((text.match(UUID_EN_TEXTO_RE) ?? []).map((u) => u.toUpperCase()));
    const afectadas = [...menciones].filter((u) => invoiceMap.has(u));
    if (afectadas.length > 0) alert.invoiceUuids = afectadas;
  }

  // R05: un REP con TipoRelacion 04 sustituye a otro; sus importes no se suman dos veces.
  const sustituidos = new Set<string>();
  for (const pay of payments) {
    for (const rel of pay.relaciones) {
      if (rel.tipo !== '04') continue;
      for (const u of rel.uuids) {
        const previo = paymentMap.get(u);
        if (!previo || u === pay.uuid || sustituidos.has(u)) continue;
        sustituidos.add(u);
        pushAlert({
          ruleId: 'R05',
          code: 'R05:REP_SUSTITUIDO',
          severity: 'warn',
          file: previo.file,
          uuid: u,
          invoiceUuids: [...new Set([...facturasDe(previo), ...facturasDe(pay)])],
          message: `El REP ${u} fue sustituido (TipoRelacion 04) por ${pay.uuid} (${pay.file}); no se sumó su importe. Confirma en el SAT que el sustituido esté cancelado.`,
        });
      }
    }
  }
  const vigentes = payments.filter((p) => !sustituidos.has(p.uuid));

  for (const inv of invoices) {
    for (const rel of inv.relaciones) {
      if (rel.tipo === '04') {
        for (const u of rel.uuids) {
          if (u === inv.uuid || !invoiceMap.has(u)) continue;
          pushAlert({
            ruleId: 'R05',
            code: 'R05:FACTURA_SUSTITUIDA',
            severity: 'warn',
            file: invoiceMap.get(u)!.file,
            uuid: u,
            invoiceUuids: [u],
            message: `La factura ${u} fue sustituida (TipoRelacion 04) por ${inv.uuid} (${inv.file}); si está cancelada no debe contarse en el saldo. Confirma su estatus en el SAT.`,
          });
        }
      } else if (rel.tipo === '07' && inv.metodoPago === 'PPD') {
        pushAlert({
          ruleId: 'R12',
          code: 'R12:ANTICIPO_RELACIONADO',
          severity: 'warn',
          file: inv.file,
          uuid: inv.uuid,
          invoiceUuids: [inv.uuid],
          message: `La factura ${inv.uuid} aplica un anticipo (TipoRelacion 07: ${rel.uuids.join(', ')}); revisa si falta el CFDI de egreso y cuánto quedaba realmente por cobrar.`,
        });
      }
    }
    if (inv.metodoPago === 'PPD' && inv.formaPago && inv.formaPago !== '99') {
      pushAlert({
        ruleId: 'R02',
        code: 'R02:PPD_FORMA_PAGO',
        severity: 'warn',
        file: inv.file,
        uuid: inv.uuid,
        invoiceUuids: [inv.uuid],
        message: `La factura ${inv.uuid} es PPD con FormaPago ${inv.formaPago}; la guía del Anexo 20 pide 99 (por definir) en PPD. Revisa si en realidad se pagó al emitirla (PUE).`,
      });
    }
    if (inv.metodoPago === 'PUE' && inv.formaPago === '99') {
      pushAlert({
        ruleId: 'R02',
        code: 'R02:PUE_POR_DEFINIR',
        severity: 'warn',
        file: inv.file,
        uuid: inv.uuid,
        invoiceUuids: [inv.uuid],
        message: `La factura ${inv.uuid} es PUE con FormaPago 99 (por definir), clave que la guía del Anexo 20 reserva a operaciones PPD; revisa si debía ser PPD y llevar REP.`,
      });
    }
  }
  const egresos = [...egresoMap.values()];

  const pagadoMap = new Map<string, Decimal>();
  const doctosMap = new Map<string, DoctoRef[]>();
  const ncMap = new Map<string, string[]>();
  const orphans: OrphanDocto[] = [];
  const alertKeys = new Set<string>();
  const conSaldoMalo = new Set<string>();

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
  for (const pay of vigentes) {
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
        const rfc = problemaRfc(pay, inv);
        if (rfc !== null) {
          addInvoiceAlert(
            {
              ruleId: 'R04',
              code: 'R04:RFC_MISMATCH',
              severity: 'error',
              file: pay.file,
              uuid: inv.uuid,
              invoiceUuids: [inv.uuid],
              message: rfc,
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
          if (!eq.eq(1)) {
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

        if (datePart(pago.fechaPago) > datePart(pay.fecha)) {
          addInvoiceAlert(
            {
              ruleId: 'R11',
              code: 'R11:FECHA_PAGO_FUTURA',
              severity: 'warn',
              file: pay.file,
              uuid: inv.uuid,
              invoiceUuids: [inv.uuid],
              message: `FechaPago ${datePart(pago.fechaPago)} es posterior a la emisión del REP ${datePart(pay.fecha)} (factura ${inv.uuid}); el SAT no permite REP por pagos futuros.`,
            },
            ['R11:FECHA_PAGO_FUTURA', pay.file, inv.uuid],
          );
        }

        // R10 impuestos del documento relacionado contra los de la factura
        if (docto.monedaDR === inv.moneda) {
          const difs = diferenciasImpuestos(inv, docto);
          if (difs.length > 0) {
            addInvoiceAlert(
              {
                ruleId: 'R10',
                code: 'R10:IMPUESTOS_DR',
                severity: 'warn',
                file: pay.file,
                uuid: inv.uuid,
                invoiceUuids: [inv.uuid],
                message: `Impuestos del REP distintos de la parte proporcional de la factura ${inv.uuid} (parcialidad ${docto.numParcialidad}): ${difs.join('; ')}.`,
              },
              ['R10:IMPUESTOS_DR', pay.file, inv.uuid, String(pagoIndex), String(docto.numParcialidad)],
            );
          }
        }

        const saldoAnt = d(docto.impSaldoAnt);
        const pagado = d(docto.impPagado);
        const insoluto = d(docto.impSaldoInsoluto);

        // R06
        if (!withinTol(insoluto, saldoAnt.minus(pagado), TOL)) {
          conSaldoMalo.add(inv.uuid);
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
        a.docto.numParcialidad - b.docto.numParcialidad ||
        a.payment.file.localeCompare(b.payment.file) ||
        a.docto.idDocumento.localeCompare(b.docto.idDocumento),
    );

    if (sortedRefs.length > 0) {
      let expectedNum = 1;
      let expectedSaldoAnt: Decimal = total;
      let orderReported = false;
      // Un egreso se aplica directo a la factura (guía de pagos, nota 4), así que el saldo anterior
      // puede venir ya disminuido, como en el ejemplo del apéndice 8.
      let notas = (ncMap.get(inv.uuid) ?? [])
        .map((u) => egresoMap.get(u)!)
        .filter((e) => e.moneda === inv.moneda && e.relatedUuids.length === 1)
        .map((e) => d(e.total));
      let notasAplicadas: Decimal = ZERO;
      for (const ref of sortedRefs) {
        const saldoAnt = d(ref.docto.impSaldoAnt);
        const numOk = ref.docto.numParcialidad === expectedNum;
        let saldoOk = withinTol(saldoAnt, expectedSaldoAnt, TOL);
        if (!saldoOk && notas.length > 0) {
          const todas = notas.reduce((acc, n) => acc.plus(n), ZERO);
          const falta = expectedSaldoAnt.minus(saldoAnt);
          const una = notas.findIndex((n) => withinTol(n, falta, TOL));
          if (withinTol(todas, falta, TOL) || una >= 0) {
            saldoOk = true;
            notasAplicadas = notasAplicadas.plus(falta);
            notas = una >= 0 ? notas.filter((_, i) => i !== una) : [];
          }
        }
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
      // Cada paso tolera un centavo; al final no deben haberse acumulado.
      const saldoReal = total.minus(notasAplicadas).minus(pagado);
      if (!orderReported && !conSaldoMalo.has(inv.uuid) && !withinTol(expectedSaldoAnt, saldoReal, TOL)) {
        const ultimo = sortedRefs[sortedRefs.length - 1];
        addInvoiceAlert(
          {
            ruleId: 'R07',
            code: 'R07:SALDO_ACUMULADO',
            severity: 'error',
            file: ultimo.payment.file,
            uuid: inv.uuid,
            invoiceUuids: [inv.uuid],
            message: `El último ImpSaldoInsoluto (${ultimo.docto.impSaldoInsoluto}) no coincide con el total menos lo pagado (${formatMoney(saldoReal)}) en la factura ${inv.uuid}: se acumularon diferencias de centavos.`,
          },
          ['R07:SALDO_ACUMULADO', inv.uuid],
        );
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
  for (const pay of vigentes) {
    const referenced = new Set<string>();
    for (const pago of pay.pagos) {
      for (const docto of pago.doctos) {
        if (invoiceMap.has(docto.idDocumento)) referenced.add(docto.idDocumento);
      }
    }
    const problems: string[] = [];
    for (const pago of pay.pagos) {
      const monto = d(pago.monto);
      const { suma, inferior, superior } = montoAplicado(pago);
      if (suma.minus(monto).gt(TOL) && (monto.lt(inferior) || monto.gt(superior))) {
        problems.push(
          `Pago ${pago.fechaPago}: Monto ${pago.monto} es menor que la suma convertida de doctos ${formatMoney(suma)}`,
        );
      } else if (monto.minus(Decimal.max(suma, superior)).gt(TOL)) {
        pushAlert({
          ruleId: 'R10',
          code: 'R10:MONTO_SIN_APLICAR',
          severity: 'warn',
          file: pay.file,
          uuid: pay.uuid,
          invoiceUuids: [...referenced],
          message: `Pago ${pago.fechaPago} de ${pay.file}: se recibieron ${pago.monto} ${pago.monedaP} y solo se aplicaron ${formatMoney(suma)} a facturas. El SAT lo permite, pero falta explicar ${formatMoney(monto.minus(suma))} (¿falta un documento relacionado o la equivalencia está invertida?).`,
        });
      }
      if (pago.monedaP === 'MXN') {
        const tc = parseAmount(pago.tipoCambioP);
        if (tc === null || !tc.eq(1)) {
          pushAlert({
            ruleId: 'R09',
            code: 'R09:TIPOCAMBIO_INVALIDO',
            severity: 'error',
            file: pay.file,
            uuid: pay.uuid,
            invoiceUuids: [...referenced],
            message: `El pago del REP ${pay.file} es en MXN y su TipoCambioP es ${pago.tipoCambioP || '(vacío)'}; debe ser 1.`,
          });
        }
      } else {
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
        } else if (tc.eq(1)) {
          pushAlert({
            ruleId: 'R09',
            code: 'R09:TIPOCAMBIO_UNO',
            severity: 'warn',
            file: pay.file,
            uuid: pay.uuid,
            invoiceUuids: [...referenced],
            message: `El pago del REP ${pay.file} está en ${pago.monedaP} con TipoCambioP 1, como si valiera un peso; el total en MXN quedaría mal. Compáralo con el tipo de cambio del DOF.`,
          });
        }
      }
    }
    const totalMxn = totalPagosMxn(pay.pagos);
    if (!pay.hasTotales) {
      problems.push('falta el nodo Totales');
    } else if (totalMxn && !withinTol(totalMxn.total, d(pay.montoTotalPagos), totalMxn.tolerancia)) {
      problems.push(
        `Totales.MontoTotalPagos ${pay.montoTotalPagos} ≠ suma de Pago.Monto × TipoCambioP en MXN ${formatMoney(totalMxn.total)}`,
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
