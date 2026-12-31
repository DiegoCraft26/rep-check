import { describe, expect, it } from 'vitest';
import { analizar, limiteRep } from '../../src/revisor/analisis';
import { sugerirClientes, candidatos } from '../../src/revisor/clientes';
import { archivosDemo } from '../../src/revisor/demo';
import { aCentavos, pesos, sumaCentavos } from '../../src/revisor/dinero';
import { cargarLote } from '../../src/revisor/lote';
import { totalFicticio, xmlNomina, xmlRep } from '../../src/revisor/xmlFicticio';
import { base, cliente, factura, FISICA, id, lote, MORAL, OTRA, RESICO } from './ayuda';

describe('importes en centavos', () => {
  it('convierte sin errores de punto flotante', () => {
    expect([aCentavos('0.29'), aCentavos('1.1'), aCentavos('1000'), aCentavos('1.005')]).toEqual([29, 110, 100_000, 101]);
    expect(aCentavos('10.00', '18.5012')).toBe(18_501);
    expect([aCentavos(''), aCentavos('abc'), aCentavos('1,000.00')]).toEqual([null, null, null]);
    expect(sumaCentavos(['0.004', '0.004', '0.004'])).toBe(1);
    expect(pesos(-123_456)).toBe('-$1,234.56');
  });
});

describe('totales por mes', () => {
  it('separa tasas y retenciones, resta egresos y no mezcla meses', () => {
    const l = lote([
      factura({ fecha: '2026-11-30T23:59:59', conceptos: [{ importe: 100_000 }, { importe: 50_000, iva: 0 }, { importe: 30_000, iva: null }, { importe: 20_000, iva: 0.08 }], retIsr: 0.1, retIva: 0.05 }),
      factura({ uuid: id(2), folio: '2', fecha: '2026-12-01T00:00:00', conceptos: [{ importe: 40_000, descuento: 10_000 }] }),
      factura({ uuid: id(3), folio: '3', tipo: 'E', fecha: '2026-12-02T00:00:00', uso: 'G02', conceptos: [{ importe: 5_000 }], relaciones: [{ tipo: '01', uuids: [id(2)] }] }),
    ]);
    const c = cliente(l, MORAL[0]);
    const [nov, dic] = c.meses;
    expect([nov.mes, nov.direccion, nov.n, nov.subtotal]).toEqual(['2026-11', 'recibidas', 1, 200_000]);
    expect([nov.baseIva16, nov.iva16, nov.baseIva8, nov.iva8, nov.baseIva0, nov.baseExento]).toEqual([100_000, 16_000, 20_000, 1_600, 50_000, 30_000]);
    expect([nov.retIsr, nov.retIva, nov.total]).toEqual([20_000, 10_000, 187_600]);
    expect([dic.mes, dic.n, dic.subtotal, dic.descuento, dic.iva16, dic.total]).toEqual(['2026-12', 2, 35_000, 10_000, 4_000, 29_000]);
    expect(c.totRecibidas.total).toBe(nov.total + dic.total);
    expect(cliente(l, OTRA[0]).totEmitidas.total).toBe(c.totRecibidas.total);
  });
  it('en 3.3 toma las bases de los conceptos', () => {
    const c = cliente(lote([factura({ version: '3.3', fecha: '2022-01-05T10:00:00', conceptos: [{ importe: 100_000 }, { importe: 7_000, iva: null }] })]), MORAL[0]);
    expect([c.totRecibidas.baseIva16, c.totRecibidas.iva16, c.totRecibidas.baseExento]).toEqual([100_000, 16_000, 7_000]);
  });
  it('el periodo es inclusivo y no toca lo demás', () => {
    const l = lote([1, 2, 3].map((n) => factura({ uuid: id(n), folio: String(n), fecha: `2026-${9 + n}-15T10:00:00` })));
    const n = (desde: string, hasta: string) => cliente(l, MORAL[0], { desde, hasta }).recibidas.length;
    expect([n('', ''), n('2026-11', ''), n('', '2026-11'), n('2026-11', '2026-11'), n('2027-01', '')]).toEqual([3, 2, 2, 1, 0]);
  });
  it('nómina por mes de pago, aparte de los ingresos', () => {
    const l = lote([xmlNomina({ uuid: id(9), fecha: '2026-12-31T10:00:00', fechaPago: '2027-01-02', emisor: MORAL, receptor: ['XXEM010101AD1', 'EMPLEADA'], percepciones: 900_000, isr: 78_000, otrasDeducciones: 24_500 })]);
    const c = cliente(l, MORAL[0]);
    expect(c.nomina).toEqual([{ mes: '2027-01', n: 1, percepciones: 900_000, deducciones: 102_500, isr: 78_000, neto: 797_500 }]);
    expect(c.totEmitidas.total).toBe(0);
  });
});

describe('IVA por flujo', () => {
  const ppd = base({ metodo: 'PPD', retIva: 0.06, conceptos: [{ importe: 1_000_000 }] });
  const total = totalFicticio(ppd);
  const pago = (uuid: string, fecha: string, pagado: number) => xmlRep({
    uuid, fecha, emisor: OTRA, receptor: MORAL,
    pagos: [{ fecha, doctos: [{ uuid: id(1), saldoAnterior: total, pagado, retIva: 0.06 }] }],
  });
  it('la PUE cuenta en su mes y la PPD en el mes de cada pago', () => {
    const l = lote([
      factura(ppd), pago(id(50), '2026-12-20T10:00:00', total / 2), pago(id(51), '2027-01-04T10:00:00', total / 2),
      factura({ uuid: id(2), folio: '2' }),
    ]);
    const f = cliente(l, MORAL[0]).flujo;
    expect(f.map((m) => [m.mes, m.ivaPagado, m.ivaRetuviste, m.diferencia])).toEqual([
      ['2026-12', 80_000 + 16_000, 30_000, -66_000],
      ['2027-01', 80_000, 30_000, -50_000],
    ]);
    const e = cliente(l, OTRA[0]).flujo;
    expect(e.map((m) => [m.ivaCobrado, m.ivaTeRetuvieron, m.diferencia])).toEqual([[96_000, 30_000, 66_000], [80_000, 30_000, 50_000]]);
  });
  it('aparta el IVA de gastos con efectivo o de un listado definitivo', () => {
    const c = cliente(lote([factura({ forma: '01', conceptos: [{ importe: 500_000 }] }), factura({ uuid: id(2), folio: '2' })]), MORAL[0]);
    expect([c.flujo[0].ivaPagado, c.flujo[0].ivaEnRiesgo]).toEqual([96_000, 80_000]);
  });
  it('las deducciones personales no suman IVA acreditable', () => {
    const c = cliente(lote([factura({ receptor: FISICA, uso: 'D01' })]), FISICA[0]);
    expect(c.flujo).toEqual([]);
    expect(c.personales).toEqual([{ uso: 'D01', n: 1, total: 116_000, formaNoValida: 0 }]);
  });
  it('un pago 1.0 sin impuestos se avisa', () => {
    const xml = pago(id(50), '2022-12-20T10:00:00', total).replace(/pago20/g, 'pago10').replace('Pagos20', 'Pagos').replace('Version="2.0"', 'Version="1.0"');
    expect(cliente(lote([xml]), MORAL[0]).pagosSinImpuestos).toBe(1);
  });
});

it('RESICO: tasa por mes sobre lo cobrado sin IVA y acumulado anual', () => {
  const v = (n: number, fecha: string, importe: number) => factura({ uuid: id(n), folio: String(n), emisor: RESICO, fecha, conceptos: [{ importe }], retIsr: 0.0125 });
  const c = cliente(lote([v(1, '2026-11-10T10:00:00', 2_500_000), v(2, '2026-12-10T10:00:00', 6_000_000), v(3, '2027-01-10T10:00:00', 1_000_000)]), RESICO[0], { desde: '2026-12' });
  expect(c.resico!.map((m) => [m.mes, m.ingresos, m.tasa, m.isr, m.retenido, m.acumulado])).toEqual([
    ['2026-12', 6_000_000, 0.015, 90_000, 75_000, 8_500_000],
    ['2027-01', 1_000_000, 0.01, 10_000, 12_500, 1_000_000],
  ]);
  expect(cliente(lote([factura()]), OTRA[0]).resico).toBe(null);
});

describe('separación por cliente', () => {
  const cfdis = (nombres: (n: number) => string) => {
    const l: [string, string][] = [];
    for (let n = 1; n <= 8; n++) {
      l.push([nombres(n), factura({ uuid: id(n), folio: String(n), receptor: MORAL, emisor: [`XP${n}010101AA${n}`.replace(/^XP(\d)/, 'XPA'), 'PROVEEDOR', '601'] })]);
    }
    return lote(l).cfdis;
  };
  it('usa el RFC de la carpeta y, si no hay, el que más se repite', () => {
    expect(sugerirClientes(cfdis((n) => `${n}.xml`))).toEqual([MORAL[0]]);
    expect(sugerirClientes(cfdis((n) => `${MORAL[0]} Moral/${n}.xml`))).toEqual([MORAL[0]]);
  });
  it('un RFC en el nombre del archivo no convierte al proveedor en cliente', () => {
    expect(sugerirClientes(cfdis((n) => `XPA010101AA${n}_${n}.xml`))).toEqual([MORAL[0]]);
  });
  it('el genérico nunca es candidato', () => {
    const l = lote([factura({ receptor: ['XAXX010101000', 'PUBLICO EN GENERAL', '616'], uso: 'S01' })]);
    expect(candidatos(l.cfdis).map((c) => c.rfc)).toEqual([OTRA[0]]);
  });
  it('lo que no es de ningún cliente elegido se cuenta aparte', () => {
    const l = lote([factura(), factura({ uuid: id(2), folio: '2', receptor: FISICA })]);
    expect(analizar(l, { clientes: [FISICA[0]], desde: '', hasta: '' }).sinCliente).toEqual([0]);
  });
});

describe('demo', () => {
  const archivos = archivosDemo();
  const xml = archivos.filter((a) => a.nombre.endsWith('.xml')).map((a) => ({ name: a.nombre, text: a.texto }));
  it('45 CFDI legibles de tres clientes, siempre los mismos', () => {
    const { lote: l, conciliacion } = cargarLote(xml);
    expect([l.cfdis.length, l.problemas.length]).toEqual([45, 0]);
    expect(conciliacion.alerts.filter((a) => a.severity === 'error')).toEqual([]);
    expect(sugerirClientes(l.cfdis)).toEqual(['XTF010101AA1', 'XXDI010101AA2', 'XXDE010101AA3']);
    expect(archivosDemo()).toEqual(archivos);
  });
  it('solo usa RFC inventados', () => {
    // Empiezan con X, con fecha 010101 repetida: no son de nadie.
    const rfcs = new Set(xml.flatMap((x) => [...x.text.matchAll(/ Rfc="([^"]+)"/g)].map((m) => m[1])));
    for (const r of rfcs) expect(r).toMatch(/^X[A-Z]{2,3}010101[A-Z0-9]{3}$/);
  });
});

it('invariante: emitidas y recibidas cubren cada CFDI una vez y los meses suman el total', () => {
  const { lote: l } = cargarLote(archivosDemo().map((a) => ({ name: a.nombre, text: a.texto })));
  for (const rfc of sugerirClientes(l.cfdis)) {
    const c = cliente(l, rfc);
    const ids = [...c.emitidas, ...c.recibidas];
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(l.cfdis.filter((x) => x.emisorRfc === rfc || x.receptorRfc === rfc).length);
    for (const [dir, t] of [['emitidas', c.totEmitidas], ['recibidas', c.totRecibidas]] as const) {
      const ms = c.meses.filter((m) => m.direccion === dir);
      expect(ms.reduce((a, m) => a + m.total, 0)).toBe(t.total);
      // Total = subtotal - descuento + traslados - retenciones
      expect(t.subtotal - t.descuento + t.iva16 + t.iva8 + t.ivaOtro + t.ieps - t.retIva - t.retIsr - t.retIeps + t.locTraslado - t.locRetenido).toBe(t.total);
    }
  }
  expect(limiteRep('2026-12-01')).toBe('2027-01-05');
});
