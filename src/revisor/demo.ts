import {
  totalFicticio,
  xmlCfdi,
  xmlNomina,
  xmlRep,
  type CfdiFicticio,
  type RepFicticio,
} from './xmlFicticio';

export interface ArchivoDemo {
  nombre: string;
  texto: string;
}

type Persona = [string, string, string];
const TALLER: Persona = ['XTF010101AA1', 'TALLER FICTICIO DEL NORTE', '601'];
const DISENO: Persona = ['XXDI010101AA2', 'DIANA DISEÑO FICTICIA', '626'];
const DENTISTA: Persona = ['XXDE010101AA3', 'DEMETRIO DENTAL FICTICIO', '612'];
const ACEROS: Persona = ['XAC010101AB1', 'ACEROS DE EJEMPLO', '601'];
const PAPELERA: Persona = ['XPA010101AB2', 'PAPELERA DE EJEMPLO', '601'];
const GASOLINERA: Persona = ['XGA010101AB3', 'GASOLINERA DE EJEMPLO', '601'];
const ASESORES: Persona = ['XAS010101AB4', 'ASESORES INVENTADOS', '601'];
const CLIENTE_A: Persona = ['XCA010101AC1', 'CONSTRUCTORA DE EJEMPLO', '601'];
const CLIENTE_B: Persona = ['XCB010101AC2', 'HOTEL DE EJEMPLO', '601'];
const CLINICA: Persona = ['XCL010101AC3', 'CLINICA DE EJEMPLO', '601'];
const PUBLICO: Persona = ['XAXX010101000', 'PUBLICO EN GENERAL', '616'];

const uuid = (n: number) => `DE300000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Lista con el mismo formato que la del SAT, solo con RFC inventados. */
const LISTA_69B = `Listado inventado para la demo de rep-check. Información actualizada al 30 de noviembre de 2026,,,
No,RFC,Nombre del Contribuyente,Situación del contribuyente,Publicación DOF presuntos,Publicación DOF definitivos
1,XAS010101AB4,"ASESORES INVENTADOS, S.C.",Definitivo,02/03/2026,14/08/2026
2,XZZ010101AB9,OTRA EMPRESA INVENTADA,Presunto,03/11/2026,
`;

/**
 * Tres clientes inventados de un despacho, de octubre a diciembre de 2026, con los errores
 * que más tiempo quitan en un cierre. Siempre produce los mismos archivos.
 */
export function archivosDemo(): ArchivoDemo[] {
  const out: ArchivoDemo[] = [];
  let n = 0;
  const poner = (cliente: Persona, dir: string, id: string, texto: string) =>
    out.push({ nombre: `${cliente[0]} ${cliente[1]}/${dir}/${id}.xml`, texto });
  const factura = (cliente: Persona, dir: 'Emitidas' | 'Recibidas', s: Omit<CfdiFicticio, 'uuid'>) => {
    const completo = { ...s, uuid: uuid(++n) };
    poner(cliente, dir, completo.uuid, xmlCfdi(completo));
    return { uuid: completo.uuid, total: totalFicticio(completo), serie: s.serie, folio: s.folio };
  };
  const rep = (cliente: Persona, dir: 'Emitidas' | 'Recibidas', s: Omit<RepFicticio, 'uuid'>) => {
    const id = uuid(++n);
    poner(cliente, dir, id, xmlRep({ ...s, uuid: id }));
    return id;
  };
  const servicio = (descripcion: string, importe: number, clave = '81101700') => ({ descripcion, importe, clave });

  // ---------- Persona moral, régimen general ----------
  let folio = 100;
  const venta = (fecha: string, a: Persona, importe: number, extra: Partial<CfdiFicticio> = {}) =>
    factura(TALLER, 'Emitidas', {
      serie: 'A', folio: String(++folio), fecha, emisor: TALLER, receptor: a,
      conceptos: [servicio('Maquinado de piezas', importe, '73161500')], ...extra,
    });
  const compra = (fecha: string, de: Persona, descripcion: string, importe: number, extra: Partial<CfdiFicticio> = {}) =>
    factura(TALLER, 'Recibidas', {
      serie: 'F', folio: String(++folio), fecha, emisor: de, receptor: TALLER,
      conceptos: [servicio(descripcion, importe, '31160000')], ...extra,
    });

  venta('2026-10-05T10:15:00', CLIENTE_A, 8_500_000);
  venta('2026-11-06T11:20:00', CLIENTE_A, 9_250_000);
  venta('2026-12-04T09:40:00', CLIENTE_A, 7_800_000);
  const v1 = venta('2026-10-12T12:00:00', CLIENTE_B, 12_000_000, { metodo: 'PPD' });
  rep(TALLER, 'Emitidas', {
    folio: '1', fecha: '2026-11-03T10:00:00', emisor: TALLER, receptor: CLIENTE_B,
    pagos: [{ fecha: '2026-10-30T12:00:00', doctos: [{ ...v1, saldoAnterior: v1.total, pagado: v1.total }] }],
  });
  const v2 = venta('2026-10-20T12:00:00', CLIENTE_B, 6_400_000, { metodo: 'PPD' });
  // REP tardío: pago de octubre, complemento del 18 de noviembre.
  rep(TALLER, 'Emitidas', {
    folio: '2', fecha: '2026-11-18T10:00:00', emisor: TALLER, receptor: CLIENTE_B,
    pagos: [{ fecha: '2026-10-28T12:00:00', doctos: [{ ...v2, saldoAnterior: v2.total, pagado: v2.total }] }],
  });
  venta('2026-11-24T12:00:00', CLIENTE_B, 5_150_000, { metodo: 'PPD' });
  venta('2026-12-10T12:00:00', CLIENTE_A, 14_000_000, { metodo: 'PPD' });
  const equivocada = venta('2026-12-15T16:00:00', CLIENTE_A, 3_300_000);
  venta('2026-12-16T09:00:00', CLIENTE_A, 3_000_000, { relaciones: [{ tipo: '04', uuids: [equivocada.uuid] }] });
  venta('2026-12-18T09:00:00', CLIENTE_B, 450_000, { metodo: 'PUE', forma: '99' });

  compra('2026-10-07T09:00:00', ACEROS, 'Lámina de acero', 3_200_000);
  const c1 = compra('2026-11-09T09:00:00', ACEROS, 'Barra de acero', 4_100_000, { metodo: 'PPD' });
  rep(TALLER, 'Recibidas', {
    folio: '71', fecha: '2026-12-02T10:00:00', emisor: ACEROS, receptor: TALLER,
    pagos: [{ fecha: '2026-11-27T12:00:00', doctos: [{ ...c1, saldoAnterior: c1.total, pagado: c1.total }] }],
  });
  compra('2026-12-03T09:00:00', ACEROS, 'Placa de acero', 5_600_000, { metodo: 'PPD' });
  compra('2026-11-13T13:00:00', PAPELERA, 'Papelería y tóner', 385_000, { forma: '01' });
  compra('2026-12-08T13:00:00', PAPELERA, 'Papelería', 96_000, { forma: '01' });
  compra('2026-12-11T08:10:00', GASOLINERA, 'Gasolina', 86_207, {
    forma: '01', conceptos: [{ clave: '15101514', descripcion: 'Gasolina regular', importe: 86_207 }],
  });
  compra('2026-10-22T10:00:00', ASESORES, 'Asesoría administrativa', 9_500_000);
  compra('2026-11-19T10:00:00', ASESORES, 'Asesoría administrativa', 9_500_000);
  const doble = { conceptos: [servicio('Afilado de herramienta', 740_000, '73121600')] };
  compra('2026-12-09T10:00:00', ACEROS, '', 0, doble);
  compra('2026-12-09T10:05:00', ACEROS, '', 0, doble);
  compra('2026-12-17T10:00:00', PAPELERA, 'Sillas de oficina', 1_250_000, { uso: 'P01' });
  // La diseñadora RESICO le factura al taller: una con retención y otra sin ella.
  compra('2026-11-20T10:00:00', DISENO, 'Diseño de catálogo', 1_800_000, { retIsr: 0.0125 });
  compra('2026-12-14T10:00:00', DISENO, 'Diseño de empaque', 2_200_000);
  for (const [mes, dia] of [['10', '15'], ['10', '30'], ['11', '13'], ['11', '30'], ['12', '15'], ['12', '30']]) {
    const id = uuid(++n);
    poner(TALLER, 'Emitidas', id, xmlNomina({
      uuid: id, folio: String(n), fecha: `2026-${mes}-${dia}T14:00:00`, fechaPago: `2026-${mes}-${dia}`,
      emisor: TALLER, receptor: ['XXEM010101AD1', 'EMPLEADA FICTICIA'],
      percepciones: 900_000, isr: 78_000, otrasDeducciones: 24_500,
    }));
  }

  // ---------- Persona física RESICO ----------
  let fd = 0;
  const disena = (fecha: string, a: Persona, importe: number, extra: Partial<CfdiFicticio> = {}) =>
    factura(DISENO, 'Emitidas', {
      serie: 'D', folio: String(++fd), fecha, emisor: DISENO, receptor: a,
      conceptos: [servicio('Diseño gráfico', importe, '82141500')], ...extra,
    });
  disena('2026-10-09T10:00:00', CLIENTE_A, 2_400_000, { retIsr: 0.0125 });
  disena('2026-11-10T10:00:00', CLIENTE_A, 3_100_000, { retIsr: 0.0125 });
  disena('2026-12-10T10:00:00', CLIENTE_A, 4_800_000, { retIsr: 0.0125 });
  disena('2026-12-01T18:00:00', PUBLICO, 640_000, {
    uso: 'S01', forma: '04', global: { periodicidad: '04', meses: '11', anio: '2026' },
    conceptos: [{ clave: '78111804', descripcion: 'Venta', importe: 640_000 }],
  });
  factura(DISENO, 'Recibidas', {
    serie: 'F', folio: '900', fecha: '2026-11-05T10:00:00', emisor: PAPELERA, receptor: DISENO,
    uso: 'D01', conceptos: [servicio('Impresión de lonas', 210_000, '82121500')],
  });
  factura(DISENO, 'Recibidas', {
    serie: 'F', folio: '901', fecha: '2026-12-05T10:00:00', emisor: PAPELERA, receptor: DISENO,
    conceptos: [servicio('Papel fotográfico', 180_000, '14111500')],
  });

  // ---------- Persona física con honorarios y deducciones personales ----------
  let fh = 0;
  const consulta = (fecha: string, a: Persona, importe: number, extra: Partial<CfdiFicticio> = {}) =>
    factura(DENTISTA, 'Emitidas', {
      serie: 'H', folio: String(++fh), fecha, emisor: DENTISTA, receptor: a,
      conceptos: [{ clave: '85122000', descripcion: 'Servicios dentales', importe, iva: null }], ...extra,
    });
  consulta('2026-10-31T18:00:00', PUBLICO, 4_200_000, {
    uso: 'S01', forma: '04', global: { periodicidad: '04', meses: '10', anio: '2026' },
    conceptos: [{ clave: '01010101', descripcion: 'Venta', importe: 4_200_000, iva: null }],
  });
  consulta('2026-11-16T10:00:00', CLINICA, 2_500_000, { retIsr: 0.1 });
  consulta('2026-12-16T10:00:00', CLINICA, 2_500_000, { retIsr: 0.1 });
  const personal = (fecha: string, descripcion: string, importe: number, extra: Partial<CfdiFicticio>) =>
    factura(DENTISTA, 'Recibidas', {
      serie: 'M', folio: String(++fh), fecha, emisor: CLINICA, receptor: DENTISTA, uso: 'D01',
      conceptos: [{ clave: '85121600', descripcion, importe, iva: null }], ...extra,
    });
  personal('2026-10-14T10:00:00', 'Consulta de especialidad', 120_000, { forma: '01' });
  personal('2026-11-21T10:00:00', 'Hospitalización', 3_850_000, { forma: '04' });
  personal('2026-12-02T10:00:00', 'Seguro de gastos médicos', 1_640_000, { uso: 'D07' });
  factura(DENTISTA, 'Recibidas', {
    serie: 'F', folio: '955', fecha: '2026-12-07T10:00:00', emisor: PAPELERA, receptor: DENTISTA,
    forma: '01', conceptos: [servicio('Material de curación', 415_000, '42311500')],
  });

  out.push({ nombre: 'Lista 69-B inventada para la demo.csv', texto: LISTA_69B });
  return out;
}
