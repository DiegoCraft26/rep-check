import { sanitizeCellText } from '../engine/exportExcel';
import {
  buildXlsx,
  colRef,
  type XlsxCell,
  type XlsxCellInput,
  type XlsxSheet,
  type XlsxStyle,
} from '../engine/xlsxWriter';
import { folioDe } from './analisis';
import { textoForma, textoRegimen, textoUso, TIPOS } from './catalogos';
import { aPesos, ivaTrasladado } from './dinero';
import { montoMetadata } from './listas';
import { GRAVEDAD_TEXTO, LIMITES_DE_LA_REVISION, REGLA_POR_CODIGO, REGLAS_REVISOR, REGLAS_REVISOR_VERSION } from './reglas';
import type { Analisis, Centavos, Cfdi, ClienteAnalisis, Direccion, Lote } from './tipos';

/** Excel admite 1,048,576 renglones por hoja; se deja margen para títulos. */
export const MAX_RENGLONES = 1_048_000;

const t = (v: unknown, style?: XlsxStyle): XlsxCellInput =>
  style ? { value: sanitizeCellText(v), style } : sanitizeCellText(v);
const m = (c: Centavos): XlsxCell => ({ value: aPesos(c), style: 'money' });
const num = (s: string): XlsxCellInput => {
  const n = Number(s);
  return s.trim() !== '' && Number.isFinite(n) ? n : t(s);
};

/** Fecha AAAA-MM-DD como número de serie de Excel, para poder filtrar y agrupar por fecha. */
export function serialExcel(fecha: string): number | null {
  const r = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha);
  if (!r) return null;
  return Math.round(Date.UTC(Number(r[1]), Number(r[2]) - 1, Number(r[3])) / 86_400_000) + 25_569;
}
const f = (fecha: string): XlsxCellInput => {
  const n = serialExcel(fecha);
  return n === null ? t(fecha) : { value: n, style: 'date' };
};

export interface Columna<T> {
  titulo: string;
  ancho: number;
  celda: (x: T) => XlsxCellInput;
  /** Suma visible arriba del encabezado; recibe el importe en centavos de cada renglón. */
  suma?: (x: T) => Centavos;
}

/** Hoja de datos: título, nota, renglón de sumas (con filtro), encabezado y renglones. */
export function hojaDatos<T>(nombre: string, titulo: string, nota: string, cols: Columna<T>[], datos: T[]): XlsxSheet {
  const visibles = datos.length > MAX_RENGLONES ? datos.slice(0, MAX_RENGLONES) : datos;
  const recorte = visibles.length < datos.length
    ? ` ATENCIÓN: faltan ${datos.length - visibles.length} renglones porque Excel no admite más por hoja; exporta por cliente o por periodo.`
    : '';
  const primera = 5;
  const ultima = primera + visibles.length - 1;
  const haySumas = cols.some((c) => c.suma) && visibles.length > 0;
  const sumas: XlsxCellInput[] = haySumas
    ? cols.map((c, i) => {
        if (!c.suma) return i === 0 ? { value: 'Suma de lo visible', style: 'total' } : null;
        const letra = colRef(i);
        let total = 0;
        for (const x of visibles) total += c.suma(x);
        return {
          value: aPesos(total),
          style: 'moneyTotal',
          formula: `SUBTOTAL(109,${letra}${primera}:${letra}${ultima})`,
        };
      })
    : [];
  return {
    name: nombre,
    columns: cols.map((c) => c.ancho),
    freezeRows: 4,
    landscape: true,
    autoFilter: visibles.length > 0
      ? { fromRow: 4, fromCol: 1, toRow: ultima, toCol: cols.length }
      : undefined,
    rows: [
      [{ value: titulo, style: 'title' }],
      [{ value: nota + recorte, style: 'note' }],
      sumas,
      cols.map((c) => ({ value: c.titulo, style: 'header' as const })),
      ...visibles.map((x) => cols.map((c) => c.celda(x))),
    ],
  };
}

const dinero = <T>(titulo: string, de: (x: T) => Centavos, ancho = 14): Columna<T> => ({
  titulo,
  ancho,
  celda: (x) => m(de(x)),
  suma: de,
});

interface Fila {
  cliente: ClienteAnalisis;
  dir: Direccion;
  c: Cfdi;
}

const DIR: Record<Direccion, string> = { emitidas: 'Emitida', recibidas: 'Recibida' };
const signo = (c: Cfdi) => (c.tipo === 'E' ? -1 : 1);
/** Evita el -0 que Excel muestra como "-0.00". */
const con = (c: Cfdi, v: Centavos) => (v === 0 ? 0 : signo(c) * v);

const columnasBase = (varios: boolean): Columna<Fila>[] => [
  ...(varios ? [{ titulo: 'Cliente', ancho: 16, celda: (x: Fila) => t(x.cliente.rfc) }] : []),
  { titulo: 'Emitida o recibida', ancho: 11, celda: (x) => DIR[x.dir] },
  { titulo: 'Tipo', ancho: 9, celda: (x) => TIPOS[x.c.tipo] },
  { titulo: 'Fecha', ancho: 11, celda: (x) => f(x.c.fecha) },
  { titulo: 'Serie y folio', ancho: 14, celda: (x) => t([x.c.serie, x.c.folio].filter(Boolean).join('-')) },
  { titulo: 'RFC emisor', ancho: 15, celda: (x) => t(x.c.emisorRfc) },
  { titulo: 'Emisor', ancho: 32, celda: (x) => t(x.c.emisorNombre) },
  { titulo: 'RFC receptor', ancho: 15, celda: (x) => t(x.c.receptorRfc) },
  { titulo: 'Receptor', ancho: 32, celda: (x) => t(x.c.receptorNombre) },
];

function hojaComprobantes(filas: Fila[], alertas: Map<string, string>, varios: boolean): XlsxSheet {
  const imp = (titulo: string, de: (x: Fila) => Centavos) => dinero<Fila>(titulo, (x) => con(x.c, de(x)));
  return hojaDatos('Comprobantes', 'Comprobantes de ingreso y egreso', 'Importes en pesos. Los egresos (notas de crédito) van en negativo. Las canceladas y sustituidas están en «No se sumaron». La suma de arriba junta emitidas y recibidas: filtra una de las dos.', [
    ...columnasBase(varios),
    { titulo: 'Régimen emisor', ancho: 24, celda: (x) => t(textoRegimen(x.c.emisorRegimen)) },
    { titulo: 'Régimen receptor', ancho: 24, celda: (x) => t(textoRegimen(x.c.receptorRegimen)) },
    { titulo: 'Uso CFDI', ancho: 24, celda: (x) => t(textoUso(x.c.uso)) },
    { titulo: 'Método', ancho: 8, celda: (x) => t(x.c.metodo) },
    { titulo: 'Forma de pago', ancho: 22, celda: (x) => t(textoForma(x.c.forma)) },
    { titulo: 'Concepto', ancho: 34, celda: (x) => t(x.c.detalle) },
    imp('Subtotal', (x) => x.c.subtotal),
    imp('Descuento', (x) => x.c.descuento),
    imp('Base IVA 16%', (x) => x.c.impuestos.baseIva16),
    imp('IVA 16%', (x) => x.c.impuestos.iva16),
    imp('Base IVA 8%', (x) => x.c.impuestos.baseIva8),
    imp('IVA 8%', (x) => x.c.impuestos.iva8),
    imp('Base IVA 0%', (x) => x.c.impuestos.baseIva0),
    imp('Base exenta', (x) => x.c.impuestos.baseExento),
    imp('IVA otra tasa', (x) => x.c.impuestos.ivaOtro),
    imp('IEPS', (x) => x.c.impuestos.ieps),
    imp('IVA retenido', (x) => x.c.impuestos.retIva),
    imp('ISR retenido', (x) => x.c.impuestos.retIsr),
    imp('IEPS retenido', (x) => x.c.impuestos.retIeps),
    imp('Imp. locales trasladados', (x) => x.c.impuestos.locTraslado),
    imp('Imp. locales retenidos', (x) => x.c.impuestos.locRetenido),
    imp('Total MXN', (x) => x.c.total),
    { titulo: 'Moneda', ancho: 8, celda: (x) => t(x.c.moneda) },
    { titulo: 'Tipo de cambio', ancho: 11, celda: (x) => num(x.c.tipoCambio) },
    { titulo: 'Total en su moneda', ancho: 14, celda: (x) => ({ value: signo(x.c) * Number(x.c.totalOriginal), style: 'money' }) },
    { titulo: 'Alertas', ancho: 18, celda: (x) => t(alertas.get(`${x.cliente.rfc}|${x.c.id}`) ?? '') },
    { titulo: 'Versión', ancho: 8, celda: (x) => t(x.c.version) },
    { titulo: 'Folio fiscal (UUID)', ancho: 38, celda: (x) => t(x.c.uuid) },
    { titulo: 'CFDI relacionados', ancho: 40, celda: (x) => t(x.c.relaciones.map((r) => `${r.tipo}: ${r.uuids.join(' ')}`).join('; ')) },
    { titulo: 'Archivo', ancho: 40, celda: (x) => t(x.c.archivo) },
  ], filas);
}

function hojaConceptos(filas: Fila[], varios: boolean): XlsxSheet {
  type R = Fila & { k: Cfdi['conceptos'][number] };
  const datos: R[] = filas.flatMap((x) => x.c.conceptos.map((k) => ({ ...x, k })));
  const imp = (titulo: string, de: (x: R) => Centavos) => dinero<R>(titulo, (x) => con(x.c, de(x)));
  return hojaDatos('Conceptos', 'Conceptos de cada comprobante', 'Un renglón por concepto. Importes en pesos, excepto el valor unitario, que va en la moneda del comprobante. La suma de arriba junta emitidas y recibidas: filtra una de las dos.', [
    ...(columnasBase(varios) as Columna<R>[]),
    { titulo: 'Clave SAT', ancho: 11, celda: (x) => t(x.k.clave) },
    { titulo: 'No. identificación', ancho: 15, celda: (x) => t(x.k.noId) },
    { titulo: 'Descripción', ancho: 48, celda: (x) => t(x.k.descripcion) },
    { titulo: 'Cantidad', ancho: 10, celda: (x) => num(x.k.cantidad) },
    { titulo: 'Clave unidad', ancho: 9, celda: (x) => t(x.k.claveUnidad) },
    { titulo: 'Unidad', ancho: 11, celda: (x) => t(x.k.unidad) },
    { titulo: 'Valor unitario', ancho: 13, celda: (x) => num(x.k.valorUnitario) },
    imp('Importe', (x) => x.k.importe),
    imp('Descuento', (x) => x.k.descuento),
    { titulo: 'Tasa IVA', ancho: 10, celda: (x) => t(x.k.tasaIva) },
    imp('IVA', (x) => x.k.iva),
    imp('IEPS', (x) => x.k.ieps),
    imp('IVA retenido', (x) => x.k.retIva),
    imp('ISR retenido', (x) => x.k.retIsr),
    { titulo: 'Objeto de impuesto', ancho: 9, celda: (x) => t(x.k.objetoImp) },
    { titulo: 'Folio fiscal (UUID)', ancho: 38, celda: (x) => t(x.c.uuid) },
  ], datos);
}

function hojaPagos(filas: Fila[], varios: boolean, porUuid: Map<string, Cfdi>): XlsxSheet {
  type R = Fila & { pago: Cfdi['pagos'][number]; d: Cfdi['pagos'][number]['doctos'][number]; primero: boolean };
  const datos: R[] = filas.flatMap((x) =>
    x.c.pagos.flatMap((pago) => pago.doctos.map((d, i) => ({ ...x, pago, d, primero: i === 0 }))),
  );
  // El monto y los impuestos son del pago completo: solo van en su primer renglón para no repetirlos.
  const una = (titulo: string, de: (x: R) => Centavos): Columna<R> => ({
    titulo,
    ancho: 14,
    celda: (x) => (x.primero ? m(de(x)) : null),
    suma: (x) => (x.primero ? de(x) : 0),
  });
  return hojaDatos('Pagos (REP)', 'Complementos de pago', 'Un renglón por factura pagada. El monto y los impuestos del pago aparecen solo en el primer renglón de cada pago. La suma de arriba junta emitidas y recibidas: filtra una de las dos.', [
    ...(columnasBase(varios) as Columna<R>[]),
    { titulo: 'Fecha de pago', ancho: 11, celda: (x) => f(x.pago.fecha) },
    { titulo: 'Forma de pago', ancho: 22, celda: (x) => t(textoForma(x.pago.forma)) },
    una('Monto del pago', (x) => x.pago.monto),
    una('IVA del pago', (x) => ivaTrasladado(x.pago.impuestos)),
    una('IVA retenido', (x) => x.pago.impuestos.retIva),
    una('ISR retenido', (x) => x.pago.impuestos.retIsr),
    { titulo: 'Factura pagada', ancho: 14, celda: (x) => t([x.d.serie, x.d.folio].filter(Boolean).join('-')) },
    { titulo: 'Parcialidad', ancho: 10, celda: (x) => num(x.d.parcialidad) },
    dinero<R>('Pagado a la factura', (x) => x.d.pagado, 16),
    { titulo: 'Saldo que queda', ancho: 13, celda: (x) => num(x.d.insoluto) },
    { titulo: 'Moneda factura', ancho: 9, celda: (x) => t(x.d.moneda) },
    { titulo: '¿Factura en el lote?', ancho: 11, celda: (x) => (porUuid.has(x.d.uuid) ? 'Sí' : 'No') },
    { titulo: 'UUID de la factura', ancho: 38, celda: (x) => t(x.d.uuid) },
    { titulo: 'UUID del REP', ancho: 38, celda: (x) => t(x.c.uuid) },
  ], datos);
}

function hojaNomina(filas: Fila[], varios: boolean): XlsxSheet {
  const n = (titulo: string, de: (x: Fila) => Centavos) => dinero<Fila>(titulo, de);
  return hojaDatos('Nómina', 'Recibos de nómina', 'Totales del complemento de nómina de cada recibo.', [
    ...columnasBase(varios),
    { titulo: 'Fecha de pago', ancho: 11, celda: (x) => f(x.c.nomina?.fechaPago ?? '') },
    { titulo: 'Días pagados', ancho: 9, celda: (x) => num(x.c.nomina?.dias ?? '') },
    n('Percepciones', (x) => x.c.nomina?.percepciones ?? 0),
    n('Otros pagos', (x) => x.c.nomina?.otrosPagos ?? 0),
    n('Deducciones', (x) => x.c.nomina?.deducciones ?? 0),
    n('ISR retenido', (x) => x.c.nomina?.isr ?? 0),
    n('Neto', (x) => x.c.total),
    { titulo: 'Folio fiscal (UUID)', ancho: 38, celda: (x) => t(x.c.uuid) },
  ], filas);
}

function hojaResumen(a: Analisis, despacho: string, periodo: string): XlsxSheet {
  const cab = [
    'RFC', 'Cliente', 'Régimen', 'Facturas emitidas', 'Ingresos sin IVA', 'IVA trasladado', 'Total emitido',
    'Facturas recibidas', 'Gastos sin IVA', 'IVA de gastos', 'Total recibido',
    'IVA cobrado (flujo)', 'IVA pagado (flujo)', 'Diferencia de IVA',
    'Atender primero', 'Revisar', 'Para saber',
  ];
  const cuenta = (c: ClienteAnalisis, g: string) => c.alertas.filter((x) => x.gravedad === g).length;
  const filas = a.clientes.map((c): XlsxCellInput[] => {
    const s = (k: 'ivaCobrado' | 'ivaPagado' | 'diferencia') => c.flujo.reduce((x, y) => x + y[k], 0);
    return [
      t(c.rfc), t(c.nombre), t(textoRegimen(c.regimen)),
      c.totEmitidas.n, m(c.totEmitidas.subtotal - c.totEmitidas.descuento), m(ivaTrasladado(c.totEmitidas)), m(c.totEmitidas.total),
      c.totRecibidas.n, m(c.totRecibidas.subtotal - c.totRecibidas.descuento), m(ivaTrasladado(c.totRecibidas)), m(c.totRecibidas.total),
      m(s('ivaCobrado')), m(s('ivaPagado')), m(s('diferencia')),
      cuenta(c, 'alta'), cuenta(c, 'media'), cuenta(c, 'baja'),
    ];
  });
  return {
    name: 'Resumen',
    columns: [16, 34, 28, 10, 15, 14, 15, 10, 15, 14, 15, 14, 14, 14, 10, 10, 10],
    freezeRows: 5,
    landscape: true,
    rows: [
      [{ value: despacho ? sanitizeCellText(despacho) : 'Revisión de CFDI', style: 'title' }],
      [{ value: `Revisión de CFDI por lote. Periodo: ${periodo}. Hecha con rep-check, reglas ${REGLAS_REVISOR_VERSION}.`, style: 'note' }],
      [{ value: 'Apoyo de revisión: no es dictamen ni asesoría fiscal. No consulta la vigencia de los CFDI en el SAT.', style: 'note' }],
      [],
      cab.map((x) => ({ value: x, style: 'header' as const })),
      ...filas,
    ],
  };
}

function hojaMeses(a: Analisis): XlsxSheet {
  type R = { c: ClienteAnalisis; m: ClienteAnalisis['meses'][number] };
  const datos: R[] = a.clientes.flatMap((c) => c.meses.map((x) => ({ c, m: x })));
  const d = (titulo: string, de: (x: R['m']) => Centavos) => dinero<R>(titulo, (x) => de(x.m));
  return hojaDatos('Por mes', 'Totales por mes de emisión', 'Ingresos menos egresos, por fecha de la factura. No incluye canceladas, sustituidas, pagos ni nómina. La suma de arriba junta emitidas y recibidas: filtra una de las dos.', [
    { titulo: 'Cliente', ancho: 16, celda: (x) => t(x.c.rfc) },
    { titulo: 'Nombre', ancho: 30, celda: (x) => t(x.c.nombre) },
    { titulo: 'Mes', ancho: 10, celda: (x) => t(x.m.mes) },
    { titulo: 'Emitidas o recibidas', ancho: 12, celda: (x) => (x.m.direccion === 'emitidas' ? 'Emitidas' : 'Recibidas') },
    { titulo: 'Comprobantes', ancho: 12, celda: (x) => x.m.n },
    d('Subtotal', (x) => x.subtotal),
    d('Descuento', (x) => x.descuento),
    d('Base IVA 16%', (x) => x.baseIva16),
    d('IVA 16%', (x) => x.iva16),
    d('Base IVA 8%', (x) => x.baseIva8),
    d('IVA 8%', (x) => x.iva8),
    d('Base IVA 0%', (x) => x.baseIva0),
    d('Base exenta', (x) => x.baseExento),
    d('IVA otra tasa', (x) => x.ivaOtro),
    d('IEPS', (x) => x.ieps),
    d('IVA retenido', (x) => x.retIva),
    d('ISR retenido', (x) => x.retIsr),
    d('Imp. locales trasladados', (x) => x.locTraslado),
    d('Imp. locales retenidos', (x) => x.locRetenido),
    d('Total', (x) => x.total),
  ], datos);
}

function hojaFlujo(a: Analisis): XlsxSheet {
  type R = { c: ClienteAnalisis; m: ClienteAnalisis['flujo'][number] };
  const datos: R[] = a.clientes.flatMap((c) => c.flujo.map((x) => ({ c, m: x })));
  const d = (titulo: string, de: (x: R['m']) => Centavos) => dinero<R>(titulo, (x) => de(x.m), 15);
  return hojaDatos('IVA por flujo', 'IVA cobrado y pagado por mes', 'Estimación: las PUE cuentan en el mes de su fecha y las PPD en el mes de pago de su REP. Diferencia = IVA cobrado - IVA que te retuvieron - (IVA pagado - IVA que retuviste). Sin deducciones personales.', [
    { titulo: 'Cliente', ancho: 16, celda: (x) => t(x.c.rfc) },
    { titulo: 'Nombre', ancho: 30, celda: (x) => t(x.c.nombre) },
    { titulo: 'Mes', ancho: 10, celda: (x) => t(x.m.mes) },
    d('Cobrado con PUE', (x) => x.cobradoPue),
    d('Cobrado con REP', (x) => x.cobradoRep),
    d('IVA cobrado', (x) => x.ivaCobrado),
    d('IVA que te retuvieron', (x) => x.ivaTeRetuvieron),
    d('Pagado con PUE', (x) => x.pagadoPue),
    d('Pagado con REP', (x) => x.pagadoRep),
    d('IVA pagado', (x) => x.ivaPagado),
    d('IVA que retuviste', (x) => x.ivaRetuviste),
    d('ISR que retuviste', (x) => x.isrRetuviste),
    d('IVA pagado con alerta', (x) => x.ivaEnRiesgo),
    d('Diferencia', (x) => x.diferencia),
  ], datos);
}

function hojaResico(a: Analisis): XlsxSheet {
  type R = { c: ClienteAnalisis; m: NonNullable<ClienteAnalisis['resico']>[number] };
  const datos: R[] = a.clientes.flatMap((c) => (c.resico ?? []).map((x) => ({ c, m: x })));
  return hojaDatos('RESICO', 'RESICO personas físicas: ISR mensual estimado', 'Ingresos cobrados sin IVA por la tasa del art. 113-E de la LISR. El acumulado es del año con los XML cargados, aunque filtres el periodo.', [
    { titulo: 'Cliente', ancho: 16, celda: (x) => t(x.c.rfc) },
    { titulo: 'Nombre', ancho: 30, celda: (x) => t(x.c.nombre) },
    { titulo: 'Mes', ancho: 10, celda: (x) => t(x.m.mes) },
    dinero<R>('Ingresos cobrados', (x) => x.m.ingresos, 16),
    { titulo: 'Tasa', ancho: 9, celda: (x) => (x.m.tasa === null ? 'Sin tabla' : { value: x.m.tasa, style: 'percent' }) },
    { titulo: 'ISR del mes', ancho: 14, celda: (x) => (x.m.isr === null ? null : m(x.m.isr)), suma: (x) => x.m.isr ?? 0 },
    dinero<R>('ISR que le retuvieron', (x) => x.m.retenido, 16),
    { titulo: 'Acumulado del año', ancho: 16, celda: (x) => m(x.m.acumulado) },
  ], datos);
}

function hojaAlertas(a: Analisis, lote: Lote, varios: boolean): XlsxSheet {
  type R = { c: ClienteAnalisis; x: ClienteAnalisis['alertas'][number] };
  const datos: R[] = a.clientes.flatMap((c) => c.alertas.map((x) => ({ c, x })));
  const deIds = (r: R, g: (c: Cfdi) => string) => r.x.ids.slice(0, 40).map((i) => g(lote.cfdis[i])).join(', ');
  return hojaDatos('Alertas', 'Alertas por revisar', 'Filtra por gravedad o por alerta. Cada una se explica, con su fuente, en la hoja «Reglas y alcance».', [
    ...(varios ? [{ titulo: 'Cliente', ancho: 16, celda: (r: R) => t(r.c.rfc) }] : []),
    { titulo: 'Gravedad', ancho: 15, celda: (r) => ({ value: GRAVEDAD_TEXTO[r.x.gravedad], style: r.x.gravedad }) },
    { titulo: 'Alerta', ancho: 34, celda: (r) => t(`${r.x.codigo} ${REGLA_POR_CODIGO.get(r.x.codigo)!.titulo}`) },
    { titulo: 'Emitida o recibida', ancho: 11, celda: (r) => DIR[r.x.direccion] },
    { titulo: 'Fecha', ancho: 11, celda: (r) => f(r.x.fecha) },
    { titulo: 'Serie y folio', ancho: 18, celda: (r) => t(deIds(r, folioDe)) },
    { titulo: 'RFC contraparte', ancho: 16, celda: (r) => t(r.x.contraparteRfc) },
    { titulo: 'Contraparte', ancho: 32, celda: (r) => t(r.x.contraparteNombre) },
    { titulo: 'Monto', ancho: 14, celda: (r) => m(r.x.monto) },
    { titulo: 'Qué pasa', ancho: 70, celda: (r) => t(r.x.mensaje, 'wrap') },
    { titulo: 'Qué hacer', ancho: 60, celda: (r) => t(REGLA_POR_CODIGO.get(r.x.codigo)!.queHacer, 'wrap') },
    { titulo: 'Folio fiscal (UUID)', ancho: 38, celda: (r) => t(deIds(r, (c) => c.uuid)) },
  ], datos);
}

function hojaFuera(a: Analisis, lote: Lote, varios: boolean): XlsxSheet {
  type R = Fila & { motivo: string };
  const datos: R[] = a.clientes.flatMap((cliente) =>
    cliente.fuera.map((x) => ({ cliente, dir: x.direccion, c: lote.cfdis[x.id], motivo: x.motivo })),
  );
  return hojaDatos('No se sumaron', 'Comprobantes que no entraron en los totales', 'Canceladas según tu metadata, sustituidas por otro CFDI del lote o en otra moneda sin tipo de cambio.', [
    ...(columnasBase(varios) as Columna<R>[]),
    { titulo: 'Motivo', ancho: 20, celda: (x) => t(x.motivo) },
    { titulo: 'Moneda', ancho: 8, celda: (x) => t(x.c.moneda) },
    { titulo: 'Total en su moneda', ancho: 15, celda: (x) => ({ value: Number(x.c.totalOriginal), style: 'money' }) },
    { titulo: 'Folio fiscal (UUID)', ancho: 38, celda: (x) => t(x.c.uuid) },
    { titulo: 'Archivo', ancho: 40, celda: (x) => t(x.c.archivo) },
  ], datos);
}

function hojaPersonales(a: Analisis): XlsxSheet {
  type R = { c: ClienteAnalisis; x: ClienteAnalisis['personales'][number] };
  const datos: R[] = a.clientes.flatMap((c) => c.personales.map((x) => ({ c, x })));
  return hojaDatos('Deducciones personales', 'Facturas con uso D01 a D10', 'Suma de lo facturado por uso, para preparar la declaración anual. No aplica el tope global ni los topes de cada deducción.', [
    { titulo: 'Cliente', ancho: 16, celda: (r) => t(r.c.rfc) },
    { titulo: 'Nombre', ancho: 30, celda: (r) => t(r.c.nombre) },
    { titulo: 'Uso', ancho: 52, celda: (r) => t(textoUso(r.x.uso)) },
    { titulo: 'Facturas', ancho: 10, celda: (r) => r.x.n },
    dinero<R>('Total facturado', (r) => r.x.total, 16),
    dinero<R>('D01 con forma de pago no válida', (r) => r.x.formaNoValida, 18),
  ], datos);
}

function hojaFaltantes(a: Analisis): XlsxSheet {
  type R = { c: ClienteAnalisis; x: ClienteAnalisis['faltantes'][number] };
  const datos: R[] = a.clientes.flatMap((c) => c.faltantes.map((x) => ({ c, x })));
  return hojaDatos('XML que faltan', 'Vigentes en la metadata del SAT y sin XML', 'Descarga estos comprobantes y vuelve a cargar el lote completo.', [
    { titulo: 'Cliente', ancho: 16, celda: (r) => t(r.c.rfc) },
    { titulo: 'Fecha', ancho: 11, celda: (r) => f(r.x.fecha) },
    { titulo: 'Tipo', ancho: 9, celda: (r) => t(TIPOS[r.x.tipo] ?? r.x.tipo) },
    { titulo: 'RFC emisor', ancho: 15, celda: (r) => t(r.x.emisorRfc) },
    { titulo: 'Emisor', ancho: 34, celda: (r) => t(r.x.emisorNombre) },
    { titulo: 'RFC receptor', ancho: 15, celda: (r) => t(r.x.receptorRfc) },
    { titulo: 'Receptor', ancho: 34, celda: (r) => t(r.x.receptorNombre) },
    dinero<R>('Monto', (r) => montoMetadata(r.x)),
    { titulo: 'Folio fiscal (UUID)', ancho: 38, celda: (r) => t(r.x.uuid) },
  ], datos);
}

function hojaReglas(lote: Lote): XlsxSheet {
  const h = (x: string): XlsxCell => ({ value: x, style: 'header' });
  const w = (x: string): XlsxCellInput => t(x, 'wrap');
  return {
    name: 'Reglas y alcance',
    columns: [8, 34, 62, 56, 62, 14],
    landscape: true,
    rows: [
      [{ value: 'Qué no puede saber esta revisión', style: 'title' }],
      ...LIMITES_DE_LA_REVISION.map((x): XlsxCellInput[] => [t(x)]),
      ...(lote.lista ? [[t(`Lista 69-B usada: ${lote.lista.archivo}${lote.lista.corte ? `, con corte al ${lote.lista.corte}` : ''}.`)]] : []),
      [],
      [{ value: 'Reglas aplicadas', style: 'title' }],
      ['Clave', 'Alerta', 'Qué detecta', 'Qué hacer', 'Fuente', 'Origen'].map(h),
      ...REGLAS_REVISOR.map((r) => [
        w(r.codigo), w(r.titulo), w(r.detecta), w(r.queHacer),
        w(r.fuentes.map((x) => `${x.texto}: ${x.url}`).join('\n')),
        w(r.criterioPropio ? 'Criterio propio' : 'Norma o SAT'),
      ]),
    ],
  };
}

function hojaProblemas(lote: Lote): XlsxSheet {
  return hojaDatos('Archivos no leídos', 'Archivos que no entraron en la revisión', 'Revísalos: sus importes no están en ningún total.', [
    { titulo: 'Archivo', ancho: 70, celda: (x) => t(x.archivo) },
    { titulo: 'Motivo', ancho: 90, celda: (x) => t(x.mensaje) },
  ], lote.problemas);
}

export function textoPeriodo(o: { desde: string; hasta: string }): string {
  if (!o.desde && !o.hasta) return 'todo lo cargado';
  if (o.desde === o.hasta) return o.desde;
  if (!o.desde) return `hasta ${o.hasta}`;
  return o.hasta ? `${o.desde} a ${o.hasta}` : `desde ${o.desde}`;
}

/** Libro del revisor. Las hojas sin datos se omiten, salvo las de resumen, alertas y reglas. */
export function hojasRevisor(lote: Lote, a: Analisis, despacho = ''): XlsxSheet[] {
  const varios = a.clientes.length > 1;
  const porUuid = new Map(lote.cfdis.map((c) => [c.uuid, c]));
  const filas: Fila[] = [];
  const codigos = new Map<string, string>();
  for (const cliente of a.clientes) {
    const fuera = new Set(cliente.fuera.map((x) => x.id));
    for (const dir of ['emitidas', 'recibidas'] as Direccion[]) {
      for (const id of cliente[dir]) if (!fuera.has(id)) filas.push({ cliente, dir, c: lote.cfdis[id] });
    }
    const porId = new Map<number, Set<string>>();
    for (const x of cliente.alertas) {
      for (const id of x.ids) {
        const s = porId.get(id);
        if (s) s.add(x.codigo);
        else porId.set(id, new Set([x.codigo]));
      }
    }
    for (const [id, s] of porId) codigos.set(`${cliente.rfc}|${id}`, [...s].join(', '));
  }
  filas.sort((x, y) =>
    x.cliente === y.cliente && x.dir === y.dir ? (x.c.fecha < y.c.fecha ? -1 : x.c.fecha > y.c.fecha ? 1 : 0) : 0,
  );
  const ie = filas.filter((x) => x.c.tipo === 'I' || x.c.tipo === 'E' || x.c.tipo === 'T');
  const p = filas.filter((x) => x.c.tipo === 'P');
  const n = filas.filter((x) => x.c.tipo === 'N');
  return [
    hojaResumen(a, despacho, textoPeriodo(a.opciones)),
    hojaAlertas(a, lote, varios),
    hojaMeses(a),
    hojaFlujo(a),
    ...(a.clientes.some((c) => c.resico?.length) ? [hojaResico(a)] : []),
    hojaComprobantes(ie, codigos, varios),
    hojaConceptos(ie, varios),
    ...(p.length ? [hojaPagos(p, varios, porUuid)] : []),
    ...(n.length ? [hojaNomina(n, varios)] : []),
    ...(a.clientes.some((c) => c.personales.length) ? [hojaPersonales(a)] : []),
    ...(a.clientes.some((c) => c.fuera.length) ? [hojaFuera(a, lote, varios)] : []),
    ...(a.clientes.some((c) => c.faltantes.length) ? [hojaFaltantes(a)] : []),
    ...(lote.problemas.length ? [hojaProblemas(lote)] : []),
    hojaReglas(lote),
  ];
}

export function excelRevisor(lote: Lote, a: Analisis, despacho = ''): Uint8Array {
  return buildXlsx({ sheets: hojasRevisor(lote, a, despacho) });
}
