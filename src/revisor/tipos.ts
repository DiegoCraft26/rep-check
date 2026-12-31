import type { CfdiRelacion } from '../engine/types';

/** Todos los importes de este módulo son enteros en centavos de peso (MXN). */
export type Centavos = number;

export type Direccion = 'emitidas' | 'recibidas';
export type Gravedad = 'alta' | 'media' | 'baja';

export interface Impuestos {
  baseIva16: Centavos;
  iva16: Centavos;
  baseIva8: Centavos;
  iva8: Centavos;
  baseIva0: Centavos;
  baseExento: Centavos;
  /** IVA a tasas que ya no son 16, 8 ni 0. */
  ivaOtro: Centavos;
  ieps: Centavos;
  retIva: Centavos;
  retIsr: Centavos;
  retIeps: Centavos;
  locTraslado: Centavos;
  locRetenido: Centavos;
}

export interface Concepto {
  clave: string;
  noId: string;
  cantidad: string;
  claveUnidad: string;
  unidad: string;
  descripcion: string;
  objetoImp: string;
  /** Con hasta 6 decimales, en la moneda del comprobante. */
  valorUnitario: string;
  importe: Centavos;
  descuento: Centavos;
  /** '16%', '8%', '0%', 'Exento' o ''. */
  tasaIva: string;
  iva: Centavos;
  ieps: Centavos;
  retIva: Centavos;
  retIsr: Centavos;
}

export interface DoctoPagado {
  uuid: string;
  serie: string;
  folio: string;
  parcialidad: string;
  moneda: string;
  pagado: Centavos;
  /** Saldo insoluto como viene en el REP, en la moneda del documento. */
  insoluto: string;
}

export interface Pago {
  fecha: string;
  forma: string;
  moneda: string;
  monto: Centavos;
  impuestos: Impuestos;
  /** Falso en Pagos 1.0: ese complemento no desglosa impuestos de forma utilizable. */
  conImpuestos: boolean;
  doctos: DoctoPagado[];
}

export interface Nomina {
  fechaPago: string;
  dias: string;
  percepciones: Centavos;
  deducciones: Centavos;
  otrosPagos: Centavos;
  isr: Centavos;
}

export interface Cfdi {
  id: number;
  archivo: string;
  version: string;
  tipo: string;
  uuid: string;
  serie: string;
  folio: string;
  fecha: string;
  emisorRfc: string;
  emisorNombre: string;
  emisorRegimen: string;
  receptorRfc: string;
  receptorNombre: string;
  receptorRegimen: string;
  uso: string;
  lugar: string;
  metodo: string;
  forma: string;
  moneda: string;
  tipoCambio: string;
  /** Falta el tipo de cambio de una moneda distinta de MXN: no se puede sumar. */
  sinTipoCambio: boolean;
  totalOriginal: string;
  subtotal: Centavos;
  descuento: Centavos;
  impuestos: Impuestos;
  total: Centavos;
  relaciones: CfdiRelacion[];
  global: { periodicidad: string; meses: string; anio: string } | null;
  /** Primer concepto, para reconocer el comprobante sin abrirlo. */
  detalle: string;
  /** Claves de producto o servicio distintas, en orden de aparición. */
  claves: string[];
  /** El emisor declaró la exención agropecuaria que quita la retención de 1.25%. */
  exentoRetencion: boolean;
  conceptos: Concepto[];
  pagos: Pago[];
  nomina: Nomina | null;
}

export interface Problema {
  archivo: string;
  mensaje: string;
}

export interface Copia {
  id: number;
  archivo: string;
  /** El mismo folio fiscal trae otros datos: uno de los dos no es el timbrado. */
  distinta: boolean;
}

export interface Registro69B {
  rfc: string;
  nombre: string;
  situacion: string;
  /** Publicación en el DOF que corresponde a la situación, como viene en la lista. */
  fecha: string;
}

export interface Lista69B {
  archivo: string;
  corte: string;
  total: number;
  registros: Map<string, Registro69B>;
}

export interface ItemMetadata {
  uuid: string;
  emisorRfc: string;
  emisorNombre: string;
  receptorRfc: string;
  receptorNombre: string;
  fecha: string;
  monto: string;
  tipo: string;
  cancelado: boolean;
  fechaCancelacion: string;
}

export interface Alerta {
  codigo: string;
  gravedad: Gravedad;
  direccion: Direccion;
  ids: number[];
  fecha: string;
  contraparteRfc: string;
  contraparteNombre: string;
  monto: Centavos;
  mensaje: string;
}

export interface Totales extends Impuestos {
  n: number;
  subtotal: Centavos;
  descuento: Centavos;
  total: Centavos;
}

export interface MesTotales extends Totales {
  mes: string;
  direccion: Direccion;
}

export interface MesFlujo {
  mes: string;
  cobradoPue: Centavos;
  cobradoRep: Centavos;
  ivaCobrado: Centavos;
  ivaTeRetuvieron: Centavos;
  pagadoPue: Centavos;
  pagadoRep: Centavos;
  ivaPagado: Centavos;
  ivaRetuviste: Centavos;
  isrRetuviste: Centavos;
  /** Parte de ivaPagado que está en facturas con alerta que puede impedir acreditarlo. */
  ivaEnRiesgo: Centavos;
  /** ivaCobrado - ivaTeRetuvieron - (ivaPagado - ivaRetuviste) */
  diferencia: Centavos;
}

export interface MesResico {
  mes: string;
  ingresos: Centavos;
  acumulado: Centavos;
  tasa: number | null;
  isr: Centavos | null;
  retenido: Centavos;
}

export interface MesNomina {
  mes: string;
  n: number;
  percepciones: Centavos;
  deducciones: Centavos;
  isr: Centavos;
  neto: Centavos;
}

export interface UsoPersonal {
  uso: string;
  n: number;
  total: Centavos;
  /** Facturas D01 cuya forma de pago no es de las que admite el art. 151, fr. I. */
  formaNoValida: Centavos;
}

export type MotivoFuera = 'cancelada' | 'sustituida' | 'sin tipo de cambio';

export interface ClienteAnalisis {
  rfc: string;
  nombre: string;
  regimen: string;
  emitidas: number[];
  recibidas: number[];
  fuera: { id: number; motivo: MotivoFuera; direccion: Direccion }[];
  totEmitidas: Totales;
  totRecibidas: Totales;
  meses: MesTotales[];
  flujo: MesFlujo[];
  /** Pagos sin desglose de impuestos (Pagos 1.0): el flujo de IVA queda corto. */
  pagosSinImpuestos: number;
  resico: MesResico[] | null;
  nomina: MesNomina[];
  personales: UsoPersonal[];
  faltantes: ItemMetadata[];
  alertas: Alerta[];
}

export interface CandidatoCliente {
  rfc: string;
  nombre: string;
  emitidas: number;
  recibidas: number;
}

export interface OpcionesAnalisis {
  clientes: string[];
  /** AAAA-MM, inclusive; '' = sin límite. */
  desde: string;
  hasta: string;
}

export interface Analisis {
  clientes: ClienteAnalisis[];
  sinCliente: number[];
  opciones: OpcionesAnalisis;
}

export interface Lote {
  cfdis: Cfdi[];
  problemas: Problema[];
  copias: Copia[];
  acuses: Map<string, string>;
  metadata: Map<string, ItemMetadata>;
  lista: Lista69B | null;
}
