import type { Gravedad } from './tipos';

export const REGLAS_REVISOR_VERSION = '1.0.0';

export interface Fuente {
  texto: string;
  url: string;
}

export interface ReglaRevisor {
  codigo: string;
  titulo: string;
  /** Gravedad máxima con la que puede aparecer. */
  gravedad: Gravedad;
  /** Qué detecta y con qué límite, en una o dos frases. */
  detecta: string;
  queHacer: string;
  fuentes: Fuente[];
  /** Verdadero cuando el SAT no define la revisión: es criterio de esta herramienta. */
  criterioPropio: boolean;
}

const LISR = 'https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf';
const LIVA = 'https://www.diputados.gob.mx/LeyesBiblio/pdf/LIVA.pdf';
const CFF = 'https://www.diputados.gob.mx/LeyesBiblio/pdf/CFF.pdf';
const RMF26 =
  'https://sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/rmf/RMF_2026-DOF-28122025.pdf';
const RMF27 = 'https://www.dof.gob.mx/nota_detalle.php?codigo=5809324&fecha=29/12/2026';
const RMF23 = 'https://www.dof.gob.mx/nota_detalle.php?codigo=5675764&fecha=27/12/2022';
const LISR27 = 'https://www.dof.gob.mx/nota_detalle.php?codigo=5803758&fecha=13/11/2026';
const ANEXO20 =
  'http://omawww.sat.gob.mx/tramitesyservicios/Paginas/documentos/Anexo_20_Guia_de_llenado_CFDI.pdf';
const GUIAS = 'https://www.sat.gob.mx/minisitio/Factura/emite_materialdeayudaparafactura.htm';
const CANCELACION = 'https://www.sat.gob.mx/minisitio/Factura/documentos/EsquemaCancelacionCFDI.pdf';
export const URL_69B = 'https://www.sat.gob.mx/minisitio/DatosAbiertos/contribuyentes_publicados.html';

export const REGLAS_REVISOR: ReglaRevisor[] = [
  {
    codigo: 'A01',
    titulo: 'Folio fiscal repetido',
    gravedad: 'alta',
    detecta:
      'Dos archivos con el mismo folio fiscal (UUID). Si son iguales, se cuenta una sola vez y solo se avisa. Si traen datos distintos, uno de los dos no es el timbrado.',
    queHacer: 'Si el contenido es distinto, baja de nuevo ese CFDI del portal del SAT y descarta el otro.',
    fuentes: [{ texto: 'CFF, art. 29-A (folio fiscal del comprobante)', url: CFF }],
    criterioPropio: true,
  },
  {
    codigo: 'A02',
    titulo: 'Posible factura duplicada',
    gravedad: 'media',
    detecta:
      'Facturas con folio fiscal distinto pero mismo emisor, receptor, día, total y conceptos, o misma serie y folio del mismo emisor. No se marcan las que ya vienen canceladas o sustituidas.',
    queHacer:
      'Confirma con quien la emitió si son dos operaciones. Si es la misma, que cancele una con motivo 02 para no sumarla dos veces.',
    fuentes: [{ texto: 'SAT, esquema de cancelación de CFDI (motivo 02)', url: CANCELACION }],
    criterioPropio: true,
  },
  {
    codigo: 'A03',
    titulo: 'PPD sin complemento de pago',
    gravedad: 'media',
    detecta:
      'Factura con método PPD sin ningún complemento de pago (REP) en estos archivos. Puede estar sin cobrar, o el REP puede faltar en la carpeta.',
    queHacer:
      'Emitidas: si ya te pagaron, emite el REP. Recibidas: si ya pagaste, pide el REP al proveedor; sin él no hay comprobante del pago.',
    fuentes: [
      { texto: 'RMF 2026, regla 2.7.1.32 (en la RMF 2027 es la 2.7.1.31)', url: RMF26 },
      { texto: 'LIVA, art. 5, fr. III: el IVA debe estar efectivamente pagado en el mes', url: LIVA },
    ],
    criterioPropio: false,
  },
  {
    codigo: 'A04',
    titulo: 'Efectivo por más de $2,000',
    gravedad: 'alta',
    detecta:
      'Gasto recibido, o pago en un REP, con forma de pago 01 Efectivo y monto mayor a $2,000.00 MXN. La ley pide transferencia, cheque nominativo, tarjeta o monedero autorizado para que sea deducible.',
    queHacer:
      'Revisa cómo se pagó de verdad. Si fue por banco, pide que cancelen y vuelvan a facturar con la forma correcta. Si fue en efectivo, sepáralo como no deducible.',
    fuentes: [
      { texto: 'LISR, art. 27, fr. III (personas morales)', url: LISR },
      { texto: 'LISR, art. 147, fr. IV (personas físicas)', url: LISR },
      { texto: 'LIVA, art. 5, fr. I: el IVA se acredita si el gasto es deducible', url: LIVA },
    ],
    criterioPropio: false,
  },
  {
    codigo: 'A05',
    titulo: 'Gasto médico con forma de pago no válida',
    gravedad: 'alta',
    detecta:
      'Factura recibida con uso D01 cuya forma de pago no es cheque nominativo, transferencia ni tarjeta de crédito, débito o servicios. Aplica a cualquier monto.',
    queHacer:
      'Si se pagó por banco, pide corregir la factura antes de la declaración anual. Si fue en efectivo, no la consideres como deducción personal.',
    fuentes: [{ texto: 'LISR, art. 151, fr. I', url: LISR }],
    criterioPropio: false,
  },
  {
    codigo: 'A06',
    titulo: 'Combustible en efectivo',
    gravedad: 'alta',
    detecta:
      'Persona moral con factura de gasolina o diésel (claves 15101505, 15101514 y 15101515) pagada en efectivo. En combustibles la ley no da el margen de $2,000.',
    queHacer: 'Sepárala como no deducible, o pide corregirla si en realidad se pagó con tarjeta o monedero.',
    fuentes: [{ texto: 'LISR, art. 27, fr. III, segundo párrafo', url: LISR }],
    criterioPropio: false,
  },
  {
    codigo: 'A07',
    titulo: 'Uso de CFDI que no corresponde',
    gravedad: 'media',
    detecta:
      'El uso del CFDI 4.0 no existe en el catálogo del SAT, o el catálogo no lo permite para ese tipo de persona o para el régimen del receptor.',
    queHacer: 'Pide que la corrijan y manda al emisor la constancia de situación fiscal del cliente.',
    fuentes: [
      { texto: 'RMF 2026, regla 2.7.1.29, fr. III', url: RMF26 },
      { texto: 'Anexo 20, guía de llenado CFDI 4.0, campo UsoCFDI', url: ANEXO20 },
    ],
    criterioPropio: false,
  },
  {
    codigo: 'A08',
    titulo: 'Recibida con uso S01 Sin efectos fiscales',
    gravedad: 'baja',
    detecta: 'Factura recibida que declara el uso S01 Sin efectos fiscales.',
    queHacer:
      'Si es un gasto del negocio, pide el uso correcto (por ejemplo G03) desde la siguiente factura y decide si vale la pena corregir esta.',
    fuentes: [{ texto: 'Anexo 20, catálogo c_UsoCFDI, clave S01', url: ANEXO20 }],
    criterioPropio: true,
  },
  {
    codigo: 'A09',
    titulo: 'Factura a RFC genérico con nombre',
    gravedad: 'baja',
    detecta:
      'Factura emitida al RFC genérico XAXX010101000 con el nombre de un cliente. El genérico es para cuando no se tiene el RFC.',
    queHacer: 'Si el cliente la va a deducir, pide su constancia y vuelve a facturar con su RFC.',
    fuentes: [{ texto: 'RMF 2026, regla 2.7.1.23', url: RMF26 }],
    criterioPropio: false,
  },
  {
    codigo: 'A10',
    titulo: 'Factura global mal llenada',
    gravedad: 'media',
    detecta:
      'Factura a PUBLICO EN GENERAL sin el nodo InformacionGlobal, o global cuya clave de producto no es 01010101, cuyo método no es PUE, cuyo uso no es S01 o cuyo régimen de receptor no es 616.',
    queHacer:
      'Revisa la configuración del sistema de facturación y sustituye la global si todavía se puede cancelar.',
    fuentes: [
      { texto: 'RMF 2026, regla 2.7.1.21', url: RMF26 },
      { texto: 'SAT, guía de llenado del CFDI global 4.0, págs. 10, 11 y 15', url: GUIAS },
    ],
    criterioPropio: false,
  },
  {
    codigo: 'A11',
    titulo: 'CFDI versión 3.3',
    gravedad: 'alta',
    detecta:
      'Comprobante en versión 3.3. Con fecha hasta el 31 de marzo de 2023 es normal y solo se informa; desde el 1 de abril de 2023 ya no se podía emitir así.',
    queHacer: 'Si es posterior a marzo de 2023, verifica el folio en el portal del SAT antes de usarla.',
    fuentes: [{ texto: 'RMF 2023, transitorios (DOF 27-dic-2022): uso de 3.3 hasta el 31-mar-2023', url: RMF23 }],
    criterioPropio: false,
  },
  {
    codigo: 'A12',
    titulo: 'Factura sustituida',
    gravedad: 'media',
    detecta:
      'Otro CFDI del lote la sustituye (relación 04). La sustituida no se suma en los totales. También avisa si la sustituida no está en estos archivos.',
    queHacer: 'Confirma en el SAT que la original esté cancelada con motivo 01.',
    fuentes: [
      { texto: 'RMF 2026, regla 2.7.1.34 (cancelación y nuevo CFDI relacionado)', url: RMF26 },
      { texto: 'SAT, esquema de cancelación de CFDI (motivo 01)', url: CANCELACION },
    ],
    criterioPropio: false,
  },
  {
    codigo: 'A13',
    titulo: 'CFDI cancelado',
    gravedad: 'alta',
    detecta:
      'La metadata del SAT que cargaste lo marca como cancelado (no se suma), o hay un acuse de solicitud de cancelación en los archivos (se suma, porque la solicitud pudo ser rechazada).',
    queHacer: 'No lo consideres en la declaración. Si la operación existió, pide el CFDI que lo reemplaza.',
    fuentes: [{ texto: 'CFF, art. 29-A, párrafos sobre cancelación', url: CFF }],
    criterioPropio: false,
  },
  {
    codigo: 'A14',
    titulo: 'Faltan XML',
    gravedad: 'media',
    detecta: 'La metadata del SAT lista comprobantes vigentes del cliente que no están en los archivos cargados.',
    queHacer: 'Descarga esos XML. La lista completa va en la hoja «XML que faltan» del Excel.',
    fuentes: [
      {
        texto: 'Comparación contra la metadata que descargas del SAT',
        url: 'https://wwwmat.sat.gob.mx/consultas/42968/consulta-y-recuperacion-de-comprobantes-%28nuevo%29',
      },
    ],
    criterioPropio: true,
  },
  {
    codigo: 'A15',
    titulo: 'RFC en la lista 69-B',
    gravedad: 'alta',
    detecta:
      'El RFC de un proveedor, de un cliente o del propio contribuyente está en la lista del artículo 69-B que cargaste. La gravedad depende de su situación.',
    queHacer:
      'Definitivo: el receptor tiene 30 días desde la publicación en el DOF para acreditar la operación o corregirse. Presunto: junta contrato, entregables y pagos. Consulta la lista vigente antes de decidir.',
    fuentes: [
      { texto: 'CFF, art. 69-B', url: CFF },
      { texto: 'SAT, contribuyentes publicados', url: URL_69B },
    ],
    criterioPropio: false,
  },
  {
    codigo: 'A16',
    titulo: 'Complemento de pago emitido tarde',
    gravedad: 'media',
    detecta:
      'REP emitido después del quinto día natural del mes siguiente al pago. No se marcan los REP que sustituyen a otro.',
    queHacer: 'Déjalo documentado y ajusta el proceso: los pagos de diciembre vencen el 5 de enero.',
    fuentes: [
      { texto: 'RMF 2026, regla 2.7.1.32, último párrafo', url: RMF26 },
      { texto: 'RMF 2027, regla 2.7.1.31', url: RMF27 },
    ],
    criterioPropio: false,
  },
  {
    codigo: 'A17',
    titulo: 'RESICO sin retención de 1.25%',
    gravedad: 'media',
    detecta:
      'Persona física en RESICO (régimen 626) factura a una persona moral sin ISR retenido, o con un importe distinto de 1.25% del subtotal menos descuento. Se respeta la leyenda de exención agropecuaria.',
    queHacer:
      'Revisa si la persona moral retuvo y enteró. El CFDI debe mostrar la retención para usarlo como constancia.',
    fuentes: [
      { texto: 'LISR, art. 113-J', url: LISR },
      { texto: 'RMF 2026, reglas 3.13.13 y 3.13.26', url: RMF26 },
    ],
    criterioPropio: false,
  },
  {
    codigo: 'A18',
    titulo: 'Método y forma de pago que no cuadran',
    gravedad: 'media',
    detecta: 'Factura PUE con forma 99 Por definir, o factura PPD con una forma distinta de 99.',
    queHacer:
      'PUE exige señalar cómo se pagó. Si no se pagó en el mes, debe sustituirse por una PPD con forma 99 y emitir REP.',
    fuentes: [{ texto: 'RMF 2026, reglas 2.7.1.29, fr. II, y 2.7.1.39', url: RMF26 }],
    criterioPropio: false,
  },
  {
    codigo: 'A19',
    titulo: 'Ingresos RESICO cerca o arriba del tope',
    gravedad: 'alta',
    detecta:
      'Ingresos cobrados en el año, según estos XML, por arriba del tope de RESICO personas físicas: $3,500,000 hasta 2026 y $5,000,000 desde 2027. Avisa desde 80% del tope, que es margen de esta herramienta.',
    queHacer:
      'Compara contra las declaraciones del cliente. Al rebasar el tope se sale del régimen desde el mes siguiente.',
    fuentes: [
      { texto: 'LISR, art. 113-E (texto 2026)', url: LISR },
      { texto: 'Reforma a la LISR, DOF 13-nov-2026, art. 113-E', url: LISR27 },
    ],
    criterioPropio: false,
  },
  {
    codigo: 'A20',
    titulo: 'Moneda extranjera sin tipo de cambio',
    gravedad: 'media',
    detecta: 'Comprobante en otra moneda sin TipoCambio válido. No se puede convertir y queda fuera de los totales.',
    queHacer: 'Regístralo a mano con el tipo de cambio que corresponda y pide la corrección.',
    fuentes: [{ texto: 'Anexo 20, guía de llenado CFDI 4.0, campo TipoCambio', url: ANEXO20 }],
    criterioPropio: false,
  },
];

export const REGLA_POR_CODIGO = new Map(REGLAS_REVISOR.map((r) => [r.codigo, r]));

export const GRAVEDAD_TEXTO: Record<Gravedad, string> = {
  alta: 'Atender primero',
  media: 'Revisar',
  baja: 'Para saber',
};

/** Tope anual y tabla mensual de RESICO personas físicas (LISR 113-E). Límites en centavos. */
export interface TablaResico {
  tope: number;
  tramos: { hasta: number; tasa: number }[];
}

const TRAMOS_BASE = [
  { hasta: 2_500_000, tasa: 0.01 },
  { hasta: 5_000_000, tasa: 0.011 },
  { hasta: 8_333_333, tasa: 0.015 },
  { hasta: 20_833_333, tasa: 0.02 },
];

/** El artículo existe desde 2022; la reforma del DOF 13-nov-2026 rige desde 2027. */
export function tablaResico(anio: number): TablaResico | null {
  if (anio >= 2022 && anio <= 2026) {
    return { tope: 350_000_000, tramos: [...TRAMOS_BASE, { hasta: 350_000_000, tasa: 0.025 }] };
  }
  if (anio === 2027) {
    return { tope: 500_000_000, tramos: [...TRAMOS_BASE, { hasta: 500_000_000, tasa: 0.025 }] };
  }
  return null;
}

export const LIMITES_DE_LA_REVISION = [
  'No consulta al SAT: no sabe si un CFDI está vigente o cancelado hoy. Solo usa la metadata o los acuses que tú cargues.',
  'No sabe si faltan facturas, salvo que cargues la metadata del SAT para comparar.',
  'No verifica el sello ni la autenticidad del timbre.',
  'No ve el banco: no comprueba que el dinero salió o entró, ni que las facturas PUE se pagaron en su mes.',
  'No decide si un gasto es estrictamente indispensable ni deducible; señala lo que puede impedirlo.',
  'El IVA y el ISR de RESICO son estimaciones con los XML cargados. No consideran saldos a favor, proporción de acreditamiento, operaciones sin CFDI ni ajustes del contador.',
  'La lista 69-B vale a la fecha del archivo que descargaste.',
];
