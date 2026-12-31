import type { RuleInfo } from './types';

export const RULES_VERSION = '1.2.0';

/**
 * Las 12 reglas SAT que aplica el motor determinista.
 * El fundamento completo está en RULES.md.
 */
export const RULES: RuleInfo[] = [
  {
    id: 'R01',
    title: 'Estructura CFDI 4.0 y timbre fiscal',
    severity: 'error',
    source: 'Anexo 20 Guía de llenado CFDI 4.0 (SAT); CFF Art. 29-A',
    description:
      'El archivo debe ser XML bien formado, con raíz Comprobante Version 4.0, campos obligatorios y TimbreFiscalDigital con UUID válido. XML roto, versión 3.3, timbre ausente o campos faltantes se reportan sin abortar el lote.',
  },
  {
    id: 'R02',
    title: 'Factura PPD requiere REP; PUE es informativa',
    severity: 'warn',
    source: 'CFF Art. 29-A; Guía de llenado Complemento de Pago 2.0 (SAT)',
    description:
      'Una factura de ingreso con MetodoPago PPD se concilia contra complementos de pago. Si no hay REP en el lote se marca SIN REP EN ESTOS ARCHIVOS (no es un incumplimiento). Las facturas PUE se muestran como NO PPD.',
  },
  {
    id: 'R03',
    title: 'Estructura del Complemento de Pago Pagos 2.0',
    severity: 'error',
    source: 'Anexo 20 Guía de llenado Complemento de Pago 2.0 (SAT)',
    description:
      'El CFDI tipo P debe incluir el complemento Pagos Version 2.0 con Totales, al menos un nodo Pago con FechaPago, FormaDePagoP, MonedaP, Monto y al menos un DoctoRelacionado con sus atributos completos y numéricos.',
  },
  {
    id: 'R04',
    title: 'Coincidencia de RFC emisor y receptor',
    severity: 'error',
    source: 'Anexo 20 CFDI 4.0; Guía de llenado Complemento de Pago 2.0',
    description:
      'El REP lo emite quien recibe el pago: Emisor.Rfc y Receptor.Rfc del REP deben ser los mismos que los de la factura. Si uno cambia puede ser factoraje o cobro por un tercero: se marca para revisión.',
  },
  {
    id: 'R05',
    title: 'UUID relacionado existente (sin UUID huérfanos)',
    severity: 'error',
    source: 'Guía de llenado Complemento de Pago 2.0 (SAT), DoctoRelacionado IdDocumento',
    description:
      'Todo DoctoRelacionado.IdDocumento debe corresponder al UUID de una factura incluida en el lote. Si no existe, se reporta como UUID huérfano y no se altera ninguna factura.',
  },
  {
    id: 'R06',
    title: 'Consistencia del saldo insoluto',
    severity: 'error',
    source: 'Guía de llenado Complemento de Pago 2.0 (SAT), ImpSaldoAnt, ImpPagado, ImpSaldoInsoluto',
    description:
      'Para cada documento relacionado, ImpSaldoInsoluto debe ser igual a ImpSaldoAnt menos ImpPagado, con tolerancia de redondeo de 0.01.',
  },
  {
    id: 'R07',
    title: 'Orden y secuencia de parcialidades',
    severity: 'error',
    source: 'Guía de llenado Complemento de Pago 2.0 (SAT), NumParcialidad, ImpSaldoAnt',
    description:
      'Las parcialidades de una factura, ordenadas por fecha de pago y archivo, deben iniciar en NumParcialidad 1 con ImpSaldoAnt igual al total de la factura, y cada siguiente debe incrementar en 1 y usar como ImpSaldoAnt el ImpSaldoInsoluto anterior.',
  },
  {
    id: 'R08',
    title: 'Sin sobrepagos',
    severity: 'error',
    source: 'Guía de llenado Complemento de Pago 2.0; CFF Art. 29-A',
    description:
      'ImpPagado no debe exceder ImpSaldoAnt, y la suma de pagos de una factura no debe exceder su total (tolerancia 0.01). Un exceso se marca EXCEDIDA o REVISAR.',
  },
  {
    id: 'R09',
    title: 'Moneda y tipo de cambio consistentes',
    severity: 'error',
    source: 'Anexo 20 CFDI 4.0; Guía de llenado Complemento de Pago 2.0 (MonedaDR, EquivalenciaDR, TipoCambio)',
    description:
      'MonedaDR debe coincidir con la moneda de la factura. Si la moneda del pago o de la factura no es MXN, el tipo de cambio debe existir y ser mayor que cero. La conversión de ImpPagado a la moneda del pago usa EquivalenciaDR cuando las monedas difieren.',
  },
  {
    id: 'R10',
    title: 'Totales del REP consistentes',
    severity: 'error',
    source: 'Guía de llenado del complemento para recepción de pagos 2.0 (SAT), Totales.MontoTotalPagos, Pago.Monto, DoctoRelacionado.ImpPagado/EquivalenciaDR',
    description:
      'Totales.MontoTotalPagos (en MXN) debe igualar la suma de Pago.Monto por TipoCambioP. La suma de ImpPagado, dividida entre EquivalenciaDR si la moneda difiere, no debe exceder Pago.Monto con los límites de la guía; si sobra monto sin aplicar se avisa. Los impuestos del documento relacionado se comparan con la parte proporcional de los de la factura.',
  },
  {
    id: 'R11',
    title: 'Fecha de pago no anterior a la factura',
    severity: 'error',
    source: 'Anexo 20 CFDI 4.0; Guía de llenado Complemento de Pago 2.0 (FechaPago)',
    description:
      'La fecha del pago (FechaPago) no puede ser anterior a la fecha de emisión de la factura relacionada.',
  },
  {
    id: 'R12',
    title: 'Notas de crédito (CFDI Egreso) para revisión',
    severity: 'warn',
    source: 'Anexo 20 CFDI 4.0 (TipoDeComprobante E, CfdiRelacionados TipoRelacion 01)',
    description:
      'Los CFDI de egreso con CfdiRelacionados que apunten a una factura del lote se marcan para revisión porque pueden disminuir el saldo cobrable. Un egreso sin relación también se avisa. El motor no ajusta automáticamente el saldo.',
  },
];

export const RULES_BY_ID: Record<string, RuleInfo> = Object.fromEntries(
  RULES.map((r) => [r.id, r]),
);
