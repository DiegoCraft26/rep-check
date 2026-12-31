export type Severity = 'error' | 'warn' | 'info';

export type RuleId =
  | 'R01'
  | 'R02'
  | 'R03'
  | 'R04'
  | 'R05'
  | 'R06'
  | 'R07'
  | 'R08'
  | 'R09'
  | 'R10'
  | 'R11'
  | 'R12';

export type InvoiceStatus =
  | 'PAGADA'
  | 'PARCIAL'
  | 'SIN_REP'
  | 'NO_PPD'
  | 'EXCEDIDA'
  | 'REVISAR';

/** Bloque CfdiRelacionados: tipo de relación (c_TipoRelacion) y UUID en mayúsculas. */
export interface CfdiRelacion {
  tipo: string;
  uuids: string[];
}

/** Impuesto trasladado ('T') o retenido ('R') de la factura o de un DoctoRelacionado. */
export interface ImpuestoItem {
  clase: 'T' | 'R';
  impuesto: string;
  tipoFactor: string;
  tasa: string;
  importe: string;
}

export interface Invoice {
  file: string;
  uuid: string;
  version: string;
  tipo: string;
  metodoPago: string;
  formaPago: string;
  moneda: string;
  tipoCambio: string;
  subtotal: string;
  total: string;
  iva: string;
  fecha: string;
  emisorRfc: string;
  emisorNombre: string;
  receptorRfc: string;
  receptorNombre: string;
  serie: string;
  folio: string;
  relatedUuids: string[];
  relaciones: CfdiRelacion[];
  impuestos: ImpuestoItem[];
}

export interface DoctoRelacionado {
  idDocumento: string;
  folio: string;
  monedaDR: string;
  equivalenciaDR: string;
  numParcialidad: number;
  impSaldoAnt: string;
  impPagado: string;
  impSaldoInsoluto: string;
  objetoImpDR: string;
  impuestosDR: ImpuestoItem[];
}

export interface PagoItem {
  fechaPago: string;
  formaDePago: string;
  monedaP: string;
  tipoCambioP: string;
  monto: string;
  doctos: DoctoRelacionado[];
}

export interface PaymentDoc {
  file: string;
  uuid: string;
  version: string;
  fecha: string;
  emisorRfc: string;
  emisorNombre: string;
  receptorRfc: string;
  receptorNombre: string;
  serie: string;
  folio: string;
  montoTotalPagos: string;
  hasTotales: boolean;
  relaciones: CfdiRelacion[];
  pagos: PagoItem[];
}

export interface FileError {
  file: string;
  ruleId: RuleId;
  code: string;
  message: string;
}

export interface Alert {
  ruleId: RuleId;
  code: string;
  severity: Severity;
  file: string;
  /** UUID de documento relacionado (factura o REP) cuando aplica. */
  uuid?: string;
  /** Facturas afectadas por la alerta (para marcarlas REVISAR). */
  invoiceUuids?: string[];
  message: string;
}

export interface InvoiceResult extends Invoice {
  status: InvoiceStatus;
  pagado: string;
  saldo: string;
  totalPagos: number;
  parcialidades: number;
  ultimaParcialidad: number;
  ncUuids: string[];
  alertCodes: string[];
}

export interface OrphanDocto {
  file: string;
  uuid: string;
  folio: string;
  pagoFecha: string;
  impPagado: string;
}

export interface StatusCounts {
  PAGADA: number;
  PARCIAL: number;
  SIN_REP: number;
  NO_PPD: number;
  EXCEDIDA: number;
  REVISAR: number;
}

export interface Summary {
  facturasTotal: number;
  facturadoMxn: string;
  pagadoMxn: string;
  saldoMxn: string;
  facturasMxn: number;
  facturasMonedaExtranjera: number;
  pagosDocs: number;
  pagosNodos: number;
  alertasTotal: number;
  errores: number;
  avisos: number;
  fileErrors: number;
  statusCounts: StatusCounts;
}

export interface ReconcileResult {
  invoices: InvoiceResult[];
  egresos: Invoice[];
  payments: PaymentDoc[];
  alerts: Alert[];
  fileErrors: FileError[];
  orphans: OrphanDocto[];
  summary: Summary;
  rulesVersion: string;
  elapsedMs: number;
  filesProcessed: number;
  filesIgnored: number;
}

export interface InputFile {
  name: string;
  text: string;
  /** Error conocido antes del parseo (p. ej. ZIP inválido o demasiado grande). */
  error?: {
    ruleId: RuleId;
    code: string;
    message: string;
    severity?: Severity;
  };
}

export interface RuleInfo {
  id: RuleId;
  title: string;
  severity: Severity;
  source: string;
  description: string;
}
