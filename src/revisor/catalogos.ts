/**
 * Catálogos del SAT para CFDI 4.0 (Anexo 20): formas de pago, regímenes y usos.
 * Copiados de phpcfdi/resources-sat-catalogs, que convierte el Excel oficial catCFDI
 * (consulta: 2026-12-31). El Excel del SAT no se pudo descargar ese día.
 */
export const FORMAS_PAGO: Record<string, string> = {
  '01': 'Efectivo',
  '02': 'Cheque nominativo',
  '03': 'Transferencia electrónica',
  '04': 'Tarjeta de crédito',
  '05': 'Monedero electrónico',
  '06': 'Dinero electrónico',
  '08': 'Vales de despensa',
  '12': 'Dación en pago',
  '13': 'Pago por subrogación',
  '14': 'Pago por consignación',
  '15': 'Condonación',
  '17': 'Compensación',
  '23': 'Novación',
  '24': 'Confusión',
  '25': 'Remisión de deuda',
  '26': 'Prescripción o caducidad',
  '27': 'A satisfacción del acreedor',
  '28': 'Tarjeta de débito',
  '29': 'Tarjeta de servicios',
  '30': 'Aplicación de anticipos',
  '31': 'Intermediario pagos',
  '99': 'Por definir',
};

export const REGIMENES: Record<string, string> = {
  '601': 'General de Ley Personas Morales',
  '603': 'Personas Morales con Fines no Lucrativos',
  '605': 'Sueldos y Salarios',
  '606': 'Arrendamiento',
  '607': 'Enajenación o Adquisición de Bienes',
  '608': 'Demás ingresos',
  '610': 'Residentes en el Extranjero sin EP',
  '611': 'Ingresos por Dividendos',
  '612': 'Actividades Empresariales y Profesionales',
  '614': 'Ingresos por intereses',
  '615': 'Obtención de premios',
  '616': 'Sin obligaciones fiscales',
  '620': 'Sociedades Cooperativas de Producción',
  '621': 'Incorporación Fiscal',
  '622': 'Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras',
  '623': 'Opcional para Grupos de Sociedades',
  '624': 'Coordinados',
  '625': 'Plataformas Tecnológicas',
  '626': 'Régimen Simplificado de Confianza (RESICO)',
};

export interface UsoCfdi {
  texto: string;
  fisica: boolean;
  moral: boolean;
  regimenes: string[];
}

const EMPRESA = ['601', '603', '606', '612', '620', '621', '622', '623', '624', '625', '626'];
const PERSONALES = ['605', '606', '608', '611', '612', '614', '607', '615', '625'];
const TODOS = [
  '601', '603', '605', '606', '608', '610', '611', '612', '614', '616',
  '620', '621', '622', '623', '624', '607', '615', '625', '626',
];
const negocio = (texto: string, regimenes = EMPRESA): UsoCfdi => ({ texto, fisica: true, moral: true, regimenes });
const personal = (texto: string): UsoCfdi => ({ texto, fisica: true, moral: false, regimenes: PERSONALES });

export const USOS_CFDI: Record<string, UsoCfdi> = {
  G01: negocio('Adquisición de mercancías'),
  G02: negocio('Devoluciones, descuentos o bonificaciones', [...EMPRESA, '616']),
  G03: negocio('Gastos en general'),
  I01: negocio('Construcciones'),
  I02: negocio('Mobiliario y equipo de oficina por inversiones'),
  I03: negocio('Equipo de transporte'),
  I04: negocio('Equipo de cómputo y accesorios'),
  I05: negocio('Dados, troqueles, moldes, matrices y herramental'),
  I06: negocio('Comunicaciones telefónicas'),
  I07: negocio('Comunicaciones satelitales'),
  I08: negocio('Otra maquinaria y equipo'),
  D01: personal('Honorarios médicos, dentales y gastos hospitalarios'),
  D02: personal('Gastos médicos por incapacidad o discapacidad'),
  D03: personal('Gastos funerales'),
  D04: personal('Donativos'),
  D05: personal('Intereses reales por créditos hipotecarios'),
  D06: personal('Aportaciones voluntarias al SAR'),
  D07: personal('Primas por seguros de gastos médicos'),
  D08: personal('Transportación escolar obligatoria'),
  D09: personal('Cuentas para el ahorro y planes de pensiones'),
  D10: personal('Servicios educativos (colegiaturas)'),
  S01: negocio('Sin efectos fiscales', TODOS),
  CP01: negocio('Pagos', TODOS),
  CN01: { texto: 'Nómina', fisica: true, moral: false, regimenes: ['605'] },
};

export const TIPOS: Record<string, string> = {
  I: 'Ingreso',
  E: 'Egreso',
  P: 'Pago',
  N: 'Nómina',
  T: 'Traslado',
};

export const RFC_PUBLICO = 'XAXX010101000';
export const RFC_EXTRANJERO = 'XEXX010101000';
export const esGenerico = (rfc: string): boolean => rfc === RFC_PUBLICO || rfc === RFC_EXTRANJERO;
/** El RFC de una persona moral tiene 12 posiciones y el de una física, 13. */
export const esMoral = (rfc: string): boolean => rfc.length === 12;

/** Diésel, gasolina menor a 91 octanos y gasolina de 91 o más (RMF 2026, regla 2.7.1.34). */
export const CLAVES_COMBUSTIBLE = ['15101505', '15101514', '15101515'];

const conTexto = (clave: string, texto: string | undefined) => (texto ? `${clave} ${texto}` : clave);
export const textoForma = (c: string) => conTexto(c, FORMAS_PAGO[c]);
export const textoRegimen = (c: string) => conTexto(c, REGIMENES[c]);
export const textoUso = (c: string) => conTexto(c, USOS_CFDI[c]?.texto);
