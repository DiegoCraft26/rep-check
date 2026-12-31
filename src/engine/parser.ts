import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { parseAmount } from './decimal';
import type {
  CfdiRelacion,
  DoctoRelacionado,
  FileError,
  ImpuestoItem,
  Invoice,
  PagoItem,
  PaymentDoc,
  RuleId,
  Severity,
} from './types';

export const MAX_FILE_BYTES = 5_000_000;

const UUID_RE = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  parseAttributeValue: false,
  parseTagValue: false,
  trimValues: true,
  processEntities: true,
  ignoreDeclaration: true,
  ignorePiTags: true,
});

export type FileErrorDetail = FileError & { severity: Severity };

export type ParseResult =
  | { kind: 'invoice'; invoice: Invoice }
  | { kind: 'payment'; payment: PaymentDoc }
  | { kind: 'error'; error: FileErrorDetail };

export function arr<T = any>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

export function attr(node: any, key: string): string {
  if (!node || typeof node !== 'object') return '';
  const v = node[`@_${key}`];
  if (v === undefined || v === null) return '';
  // El parser no resuelve referencias numéricas (&#209; = Ñ), válidas en RFC y nombres.
  return String(v)
    .replace(/&#(?:x([0-9a-f]{1,6})|(\d{1,7}));/gi, (todo, hex, dec) => {
      const cp = hex ? parseInt(hex, 16) : Number(dec);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : todo;
    })
    .trim();
}

export function validFecha(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(raw)) return false;
  const [datePart, timePart] = raw.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm, ss] = timePart.split(':').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31 || hh > 23 || mm > 59 || ss > 59) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function errorResult(
  file: string,
  ruleId: RuleId,
  code: string,
  message: string,
  severity: Severity = 'error',
): ParseResult {
  return {
    kind: 'error',
    error: { file, ruleId, code: `${ruleId}:${code}`, message, severity },
  };
}

export function findComplemento(root: any): { timbres: any[]; pagos: any[] } {
  const timbres: any[] = [];
  const pagos: any[] = [];
  for (const comp of arr(root.Complemento)) {
    if (!comp || typeof comp !== 'object') continue;
    timbres.push(...arr(comp.TimbreFiscalDigital).filter(Boolean));
    pagos.push(...arr(comp.Pagos).filter(Boolean));
  }
  return { timbres, pagos };
}

function checkTimbre(
  file: string,
  timbres: any[],
): { uuid: string } | ParseResult {
  const timbre = timbres[0];
  if (!timbre) {
    return errorResult(
      file,
      'R01',
      'SIN_TIMBRE',
      'El comprobante no contiene TimbreFiscalDigital; no se puede obtener el UUID.',
    );
  }
  const uuid = attr(timbre, 'UUID');
  if (!UUID_RE.test(uuid)) {
    return errorResult(
      file,
      'R01',
      'UUID_INVALIDO',
      'El TimbreFiscalDigital no tiene un atributo UUID con formato válido.',
    );
  }
  if (timbres.some((t) => attr(t, 'UUID').toUpperCase() !== uuid.toUpperCase())) {
    return errorResult(
      file,
      'R01',
      'UUID_INVALIDO',
      'El comprobante trae más de un TimbreFiscalDigital con UUID distinto; no se sabe cuál es el folio fiscal.',
    );
  }
  return { uuid: uuid.toUpperCase() };
}

export function parseRelaciones(root: any): CfdiRelacion[] {
  const out: CfdiRelacion[] = [];
  for (const rel of arr(root.CfdiRelacionados)) {
    if (!rel || typeof rel !== 'object') continue;
    const uuids = arr(rel.CfdiRelacionado)
      .map((item) => attr(item, 'UUID').toUpperCase())
      .filter(Boolean);
    if (uuids.length > 0) out.push({ tipo: attr(rel, 'TipoRelacion'), uuids });
  }
  return out;
}

/**
 * Lee impuestos de `cfdi:Impuestos` (sufijo '') o de `pago20:ImpuestosDR` (sufijo 'DR').
 * Solo los que tienen importe: los exentos no lo llevan.
 */
function parseImpuestos(node: any, sufijo: '' | 'DR'): ImpuestoItem[] {
  const out: ImpuestoItem[] = [];
  const read = (clase: 'T' | 'R', grupo: string, hijo: string) => {
    for (const g of arr(node?.[`${grupo}${sufijo}`])) {
      for (const it of arr(g?.[`${hijo}${sufijo}`])) {
        const importe = attr(it, `Importe${sufijo}`);
        if (parseAmount(importe) === null) continue;
        out.push({
          clase,
          impuesto: attr(it, `Impuesto${sufijo}`),
          tipoFactor: attr(it, `TipoFactor${sufijo}`),
          tasa: attr(it, `TasaOCuota${sufijo}`),
          importe,
        });
      }
    }
  };
  read('T', 'Traslados', 'Traslado');
  read('R', 'Retenciones', 'Retencion');
  return out;
}

function parseInvoice(file: string, root: any, timbreInfo: { uuid: string }): ParseResult {
  // Version y TipoDeComprobante ya se validaron en parseXmlFile.
  const version = attr(root, 'Version');
  const tipo = attr(root, 'TipoDeComprobante');
  const emisor = arr(root.Emisor)[0] ?? {};
  const receptor = arr(root.Receptor)[0] ?? {};
  const fecha = attr(root, 'Fecha');
  const moneda = attr(root, 'Moneda').toUpperCase();
  const subtotal = attr(root, 'SubTotal');
  const total = attr(root, 'Total');
  const metodoPago = attr(root, 'MetodoPago').toUpperCase();
  const impuestos = arr(root.Impuestos)[0] ?? {};
  let iva = attr(impuestos, 'TotalImpuestosTrasladados');

  const missing: string[] = [];
  if (!version) missing.push('Version');
  if (!fecha) missing.push('Fecha');
  else if (!validFecha(fecha)) missing.push('Fecha(formato AAAA-MM-DDThh:mm:ss)');
  if (!moneda) missing.push('Moneda');
  if (!subtotal) missing.push('SubTotal');
  if (!total) missing.push('Total');
  const emisorRfc = attr(emisor, 'Rfc');
  const emisorNombre = attr(emisor, 'Nombre');
  const receptorRfc = attr(receptor, 'Rfc');
  const receptorNombre = attr(receptor, 'Nombre');
  if (!emisorRfc) missing.push('Emisor.Rfc');
  if (!emisorNombre) missing.push('Emisor.Nombre');
  if (!receptorRfc) missing.push('Receptor.Rfc');
  if (!receptorNombre) missing.push('Receptor.Nombre');
  if (!metodoPago) missing.push('MetodoPago');
  else if (metodoPago !== 'PPD' && metodoPago !== 'PUE') missing.push('MetodoPago(PPD o PUE)');
  if (parseAmount(subtotal) === null) missing.push('SubTotal(numérico)');
  if (parseAmount(total) === null) missing.push('Total(numérico)');
  else if (parseAmount(total)!.lt(0)) missing.push('Total(>= 0)');
  if (iva && parseAmount(iva) === null) missing.push('Impuestos.TotalImpuestosTrasladados(numérico)');
  const tipoCambioRaw = attr(root, 'TipoCambio');
  if (tipoCambioRaw && parseAmount(tipoCambioRaw) === null) missing.push('TipoCambio(numérico)');

  if (missing.length > 0) {
    return errorResult(
      file,
      'R01',
      'CAMPOS_FALTANTES',
      `Faltan o son inválidos campos obligatorios: ${missing.join(', ')}.`,
    );
  }

  if (!iva) iva = '0.00';

  const relaciones = parseRelaciones(root);
  const invoice: Invoice = {
    file,
    uuid: timbreInfo.uuid,
    version,
    tipo,
    metodoPago,
    formaPago: attr(root, 'FormaPago'),
    moneda,
    tipoCambio: tipoCambioRaw,
    subtotal,
    total,
    iva,
    fecha,
    emisorRfc,
    emisorNombre,
    receptorRfc,
    receptorNombre,
    serie: attr(root, 'Serie'),
    folio: attr(root, 'Folio'),
    relatedUuids: relaciones.flatMap((r) => r.uuids),
    relaciones,
    impuestos: parseImpuestos(impuestos, ''),
  };
  return { kind: 'invoice', invoice };
}

function parseDocto(node: any): DoctoRelacionado | string {
  if (!node || typeof node !== 'object') return 'DoctoRelacionado vacío';
  const idDocumento = attr(node, 'IdDocumento');
  const monedaDR = attr(node, 'MonedaDR').toUpperCase();
  const equivalenciaDR = attr(node, 'EquivalenciaDR');
  const numRaw = attr(node, 'NumParcialidad');
  const saldoAnt = attr(node, 'ImpSaldoAnt');
  const pagado = attr(node, 'ImpPagado');
  const insoluto = attr(node, 'ImpSaldoInsoluto');
  const missing: string[] = [];
  if (!idDocumento) missing.push('IdDocumento');
  else if (!UUID_RE.test(idDocumento)) missing.push('IdDocumento(UUID inválido)');
  if (!monedaDR) missing.push('MonedaDR');
  else if (monedaDR === 'XXX') missing.push('MonedaDR(distinta de XXX)');
  if (!equivalenciaDR) missing.push('EquivalenciaDR');
  if (!numRaw) missing.push('NumParcialidad');
  if (!saldoAnt) missing.push('ImpSaldoAnt');
  if (!pagado) missing.push('ImpPagado');
  if (!insoluto) missing.push('ImpSaldoInsoluto');
  if (saldoAnt && parseAmount(saldoAnt) === null) missing.push('ImpSaldoAnt(numérico)');
  else if (saldoAnt && parseAmount(saldoAnt)!.lte(0)) missing.push('ImpSaldoAnt(> 0)');
  if (pagado && parseAmount(pagado) === null) missing.push('ImpPagado(numérico)');
  else if (pagado && parseAmount(pagado)!.lte(0)) missing.push('ImpPagado(> 0)');
  if (insoluto && parseAmount(insoluto) === null) missing.push('ImpSaldoInsoluto(numérico)');
  if (equivalenciaDR && parseAmount(equivalenciaDR) === null) missing.push('EquivalenciaDR(numérico)');
  else if (equivalenciaDR && parseAmount(equivalenciaDR)!.lte(0)) {
    missing.push('EquivalenciaDR(> 0)');
  }
  const numParcialidad = Number(numRaw);
  if (numRaw && (!Number.isInteger(numParcialidad) || numParcialidad < 1)) {
    missing.push('NumParcialidad(entero >= 1)');
  }
  if (missing.length > 0) return `DoctoRelacionado inválido: ${missing.join(', ')}`;
  return {
    idDocumento: idDocumento.toUpperCase(),
    folio: attr(node, 'Folio'),
    monedaDR,
    equivalenciaDR,
    numParcialidad,
    impSaldoAnt: saldoAnt,
    impPagado: pagado,
    impSaldoInsoluto: insoluto,
    objetoImpDR: attr(node, 'ObjetoImpDR'),
    impuestosDR: arr(node.ImpuestosDR).flatMap((n) => parseImpuestos(n, 'DR')),
  };
}

function parsePago(node: any): PagoItem | string {
  if (!node || typeof node !== 'object') return 'Pago vacío';
  const fechaPago = attr(node, 'FechaPago');
  const formaDePago = attr(node, 'FormaDePagoP');
  const monedaP = attr(node, 'MonedaP').toUpperCase();
  const monto = attr(node, 'Monto');
  let tipoCambioP = attr(node, 'TipoCambioP');
  const missing: string[] = [];
  if (!fechaPago) missing.push('FechaPago');
  else if (!validFecha(fechaPago)) missing.push('FechaPago(formato AAAA-MM-DDThh:mm:ss)');
  if (!formaDePago) missing.push('FormaDePagoP');
  if (!monedaP) missing.push('MonedaP');
  else if (monedaP === 'XXX') missing.push('MonedaP(distinta de XXX)');
  if (!monto) missing.push('Monto');
  if (monto && parseAmount(monto) === null) missing.push('Monto(numérico)');
  else if (monto && parseAmount(monto)!.lte(0)) missing.push('Monto(> 0)');
  if (tipoCambioP && parseAmount(tipoCambioP) === null) missing.push('TipoCambioP(numérico)');
  if (!tipoCambioP) tipoCambioP = '';
  const doctosRaw = arr(node.DoctoRelacionado);
  if (doctosRaw.length === 0) missing.push('DoctoRelacionado');
  const doctos: DoctoRelacionado[] = [];
  for (const d of doctosRaw) {
    const parsed = parseDocto(d);
    if (typeof parsed === 'string') missing.push(parsed);
    else doctos.push(parsed);
  }
  if (missing.length > 0) return `Pago inválido: ${missing.join('; ')}`;
  return {
    fechaPago,
    formaDePago,
    monedaP,
    tipoCambioP,
    monto,
    doctos,
  };
}

function parsePayment(file: string, root: any, timbreInfo: { uuid: string }): ParseResult {
  // Version y TipoDeComprobante ya se validaron en parseXmlFile.
  const version = attr(root, 'Version');
  const emisor = arr(root.Emisor)[0] ?? {};
  const receptor = arr(root.Receptor)[0] ?? {};
  const fecha = attr(root, 'Fecha');
  const moneda = attr(root, 'Moneda').toUpperCase();
  const subtotal = attr(root, 'SubTotal');
  const total = attr(root, 'Total');
  const missing: string[] = [];
  if (!fecha) missing.push('Fecha');
  else if (!validFecha(fecha)) missing.push('Fecha(formato AAAA-MM-DDThh:mm:ss)');
  if (!moneda) missing.push('Moneda');
  if (!subtotal) missing.push('SubTotal');
  if (!total) missing.push('Total');
  const emisorRfc = attr(emisor, 'Rfc');
  const receptorRfc = attr(receptor, 'Rfc');
  if (!emisorRfc) missing.push('Emisor.Rfc');
  if (!receptorRfc) missing.push('Receptor.Rfc');
  if (subtotal && parseAmount(subtotal) === null) missing.push('SubTotal(numérico)');
  if (total && parseAmount(total) === null) missing.push('Total(numérico)');
  if (missing.length > 0) {
    return errorResult(
      file,
      'R01',
      'CAMPOS_FALTANTES',
      `Faltan o son inválidos campos del complemento: ${missing.join(', ')}.`,
    );
  }

  const { pagos: pagosNodes } = findComplemento(root);
  const pagosNode = pagosNodes[0];
  if (!pagosNode) {
    return errorResult(
      file,
      'R03',
      'SIN_COMPLEMENTO_PAGOS',
      'El CFDI tipo P no contiene el complemento Pagos 2.0.',
    );
  }
  if (pagosNodes.length > 1) {
    return errorResult(
      file,
      'R03',
      'REP_INCOMPLETO',
      `El CFDI trae ${pagosNodes.length} complementos Pagos y la guía del SAT solo permite uno; no se sabe cuál aplicar.`,
    );
  }
  const pagosVersion = attr(pagosNode, 'Version');
  if (pagosVersion !== '2.0') {
    return errorResult(
      file,
      'R03',
      'VERSION_PAGOS',
      `Versión del complemento Pagos ${pagosVersion || '(vacía)'} no soportada; se requiere 2.0.`,
    );
  }

  const totalesNode = arr(pagosNode.Totales)[0];
  // Un nodo <Totales/> vacío llega como cadena ''; sigue existiendo para R03.
  const hasTotales = totalesNode !== undefined && totalesNode !== null;
  const montoTotalPagos = hasTotales ? attr(totalesNode, 'MontoTotalPagos') : '';
  const pagos: PagoItem[] = [];
  const problemas: string[] = [];
  if (hasTotales && !montoTotalPagos) problemas.push('Totales.MontoTotalPagos vacío');
  else if (hasTotales && parseAmount(montoTotalPagos) === null) {
    problemas.push('Totales.MontoTotalPagos(numérico)');
  }
  const pagosRaw = arr(pagosNode.Pago);
  if (pagosRaw.length === 0) problemas.push('sin nodos Pago');
  for (const p of pagosRaw) {
    const parsed = parsePago(p);
    if (typeof parsed === 'string') problemas.push(parsed);
    else pagos.push(parsed);
  }
  if (problemas.length > 0) {
    return errorResult(
      file,
      'R03',
      'REP_INCOMPLETO',
      `Complemento de pago incompleto: ${problemas.join('; ')}.`,
    );
  }

  const payment: PaymentDoc = {
    file,
    uuid: timbreInfo.uuid,
    version,
    fecha,
    emisorRfc,
    emisorNombre: attr(emisor, 'Nombre'),
    receptorRfc,
    receptorNombre: attr(receptor, 'Nombre'),
    serie: attr(root, 'Serie'),
    folio: attr(root, 'Folio'),
    montoTotalPagos,
    hasTotales,
    relaciones: parseRelaciones(root),
    pagos,
  };
  return { kind: 'payment', payment };
}

/**
 * Parsea un XML CFDI 4.0 (factura I/E) o Complemento de Pago (P).
 * Nunca lanza excepción por XML mal formado: devuelve kind:'error'.
 */
export function parseXmlFile(
  file: string,
  xml: string,
  /** Recibe el documento ya interpretado, para no leer dos veces el mismo XML. */
  onDocumento?: (doc: any) => void,
): ParseResult {
  if (typeof xml !== 'string' || xml.length === 0) {
    return errorResult(file, 'R01', 'XML_INVALIDO', 'Archivo vacío o ilegible.');
  }
  if (xml.length > MAX_FILE_BYTES) {
    return errorResult(
      file,
      'R01',
      'ARCHIVO_GRANDE',
      `El archivo excede el límite de ${MAX_FILE_BYTES} caracteres y no se procesó.`,
    );
  }
  const clean = xml.replace(/^\uFEFF/, '').trim();
  if (!clean) {
    return errorResult(file, 'R01', 'XML_INVALIDO', 'Archivo vacío.');
  }
  let validation: any;
  try {
    validation = XMLValidator.validate(clean);
  } catch (e: any) {
    return errorResult(file, 'R01', 'XML_INVALIDO', `XML mal formado: ${e?.message ?? 'error'}`);
  }
  if (validation !== true) {
    const err = validation?.err;
    const detail = err ? `${err.msg ?? 'error'} (línea ${err.line ?? '?'})` : 'estructura inválida';
    return errorResult(file, 'R01', 'XML_INVALIDO', `XML mal formado: ${detail}.`);
  }
  let doc: any;
  try {
    doc = parser.parse(clean);
  } catch (e: any) {
    return errorResult(file, 'R01', 'XML_INVALIDO', `No se pudo interpretar el XML: ${e?.message ?? 'error'}`);
  }
  if (!doc || typeof doc !== 'object') {
    return errorResult(file, 'R01', 'XML_INVALIDO', 'El XML no contiene un documento reconocible.');
  }
  onDocumento?.(doc);
  const root = arr(doc.Comprobante)[0];
  if (!root || typeof root !== 'object') {
    return errorResult(
      file,
      'R01',
      'XML_INVALIDO',
      'La raíz del XML no es cfdi:Comprobante; no es un CFDI.',
    );
  }
  const version = attr(root, 'Version');
  if (version && version !== '4.0') {
    return errorResult(
      file,
      'R01',
      'VERSION_NO_SOPORTADA',
      `Versión de CFDI ${version} no soportada; solo se procesa CFDI 4.0.`,
    );
  }
  if (!version) {
    return errorResult(file, 'R01', 'CAMPOS_FALTANTES', 'Falta el atributo Version del Comprobante.');
  }
  const tipo = attr(root, 'TipoDeComprobante');
  if (!tipo) {
    return errorResult(file, 'R01', 'CAMPOS_FALTANTES', 'Falta el atributo TipoDeComprobante.');
  }

  const { timbres } = findComplemento(root);
  const timbreInfo = checkTimbre(file, timbres);
  if ('kind' in timbreInfo) return timbreInfo;

  if (tipo === 'I' || tipo === 'E') return parseInvoice(file, root, timbreInfo);
  if (tipo === 'P') return parsePayment(file, root, timbreInfo);
  return errorResult(
    file,
    'R01',
    'TIPO_NO_SOPORTADO',
    `TipoDeComprobante ${tipo} no soportado; solo I, E y P.`,
  );
}

/** Ignora archivos que no son .xml (el usuario pudo arrastrar una carpeta con otros archivos). */
export function isXmlFileName(name: string): boolean {
  return name.toLowerCase().endsWith('.xml');
}
