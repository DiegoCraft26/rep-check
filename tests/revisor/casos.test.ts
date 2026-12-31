import { describe, expect, it } from 'vitest';
import { leerLista69B } from '../../src/revisor/listas';
import { totalFicticio, xmlRep, type CfdiFicticio } from '../../src/revisor/xmlFicticio';
import { alertas, base, cliente, factura, FISICA, id, lote, meta, MORAL, OTRA, RESICO } from './ayuda';

/** Casos menos comunes que cambian importes: salieron de quitar código a propósito y ver qué no fallaba. */
const pago = (o: { emisor?: CfdiFicticio['emisor']; receptor?: CfdiFicticio['receptor']; fecha?: string; forma?: string; pagado: number; uuid?: string; retIsr?: number }) =>
  xmlRep({
    uuid: o.uuid ?? id(50), fecha: o.fecha ?? '2026-12-20T10:00:00', emisor: o.emisor ?? OTRA, receptor: o.receptor ?? MORAL,
    pagos: [{ fecha: o.fecha ?? '2026-12-20T10:00:00', forma: o.forma, doctos: [{ uuid: id(1), saldoAnterior: o.pagado, pagado: o.pagado, retIsr: o.retIsr }] }],
  });

describe('RESICO que cobra con REP', () => {
  const f = base({ emisor: RESICO, metodo: 'PPD', retIsr: 0.0125, conceptos: [{ importe: 1_000_000 }] });
  const t = totalFicticio(f);
  it('cuenta el ingreso sin IVA en el mes del pago, no en el de la factura', () => {
    const l = lote([factura(f), pago({ emisor: RESICO, fecha: '2027-01-03T10:00:00', pagado: t, retIsr: 0.0125 })]);
    expect(cliente(l, RESICO[0]).resico!.map((m) => [m.mes, m.ingresos, m.retenido])).toEqual([['2027-01', 1_000_000, 12_500]]);
  });
  it('una venta cancelada no cuenta para la tasa ni para el tope', () => {
    const l = lote([factura({ emisor: RESICO, receptor: FISICA, conceptos: [{ importe: 400_000_000 }] })], { metadata: [meta({ emisorRfc: RESICO[0], cancelado: true })] });
    const c = cliente(l, RESICO[0]);
    expect([c.resico, c.alertas.map((a) => a.codigo)]).toEqual([[], ['A13']]);
  });
  it('una nota de crédito resta y el límite de cada tramo es inclusivo', () => {
    const l = lote([
      factura({ emisor: RESICO, receptor: FISICA, conceptos: [{ importe: 3_000_000 }] }),
      factura({ uuid: id(2), folio: '2', tipo: 'E', uso: 'G02', emisor: RESICO, receptor: FISICA, conceptos: [{ importe: 500_000 }] }),
    ]);
    expect(cliente(l, RESICO[0]).resico!.map((m) => [m.ingresos, m.tasa])).toEqual([[2_500_000, 0.01]]);
  });
  it('el aviso del tope solo sale en los años del periodo elegido', () => {
    const l = lote([
      factura({ emisor: RESICO, receptor: FISICA, fecha: '2026-06-10T10:00:00', conceptos: [{ importe: 340_000_000 }] }),
      factura({ uuid: id(2), folio: '2', emisor: RESICO, receptor: FISICA, fecha: '2027-01-10T10:00:00' }),
    ]);
    const cods = (desde: string) => cliente(l, RESICO[0], { desde }).alertas.map((a) => a.codigo);
    expect([cods('2026-06'), cods('2027-01')]).toEqual([['A19'], []]);
  });
});

describe('IVA por flujo con REP', () => {
  const ppd = base({ metodo: 'PPD', conceptos: [{ importe: 1_000_000 }] });
  it('el periodo filtra por fecha de pago', () => {
    const l = lote([factura(ppd), pago({ pagado: 580_000 }), pago({ uuid: id(51), pagado: 580_000, fecha: '2027-01-04T10:00:00' })]);
    expect(cliente(l, MORAL[0], { hasta: '2026-12' }).flujo.map((m) => [m.mes, m.ivaPagado, m.pagadoRep])).toEqual([['2026-12', 80_000, 580_000]]);
  });
  it('pagar una factura personal con REP no da IVA acreditable', () => {
    const l = lote([factura({ metodo: 'PPD', receptor: FISICA, uso: 'D01' }), pago({ receptor: FISICA, pagado: 116_000, forma: '01' })]);
    const c = cliente(l, FISICA[0]);
    expect(c.flujo).toEqual([]);
    expect(c.personales).toEqual([{ uso: 'D01', n: 1, total: 116_000, formaNoValida: 116_000 }]);
  });
  it('marca el IVA de combustible en efectivo y de un proveedor definitivo, no el de un presunto', () => {
    const riesgo = (xml: string, situacion?: string) => cliente(lote([xml], {
      lista: situacion ? leerLista69B(`RFC,Situación del contribuyente\n${OTRA[0]},${situacion}\n`, 'l')! : undefined,
    }), MORAL[0]).flujo[0].ivaEnRiesgo;
    expect(riesgo(factura({ forma: '01', conceptos: [{ clave: '15101514', importe: 50_000 }] }))).toBe(8_000);
    expect([riesgo(factura(), 'Definitivo'), riesgo(factura(), 'Presunto'), riesgo(factura())]).toEqual([16_000, 0, 0]);
  });
});

it('REP en dólares: convierte el pago con TipoCambioP y el documento con EquivalenciaDR', () => {
  const xml = pago({ pagado: 116_000 })
    .replace('MonedaP="MXN" TipoCambioP="1"', 'MonedaP="USD" TipoCambioP="18.50"')
    .replace('MonedaDR="MXN" EquivalenciaDR="1"', 'MonedaDR="MXN" EquivalenciaDR="18.50"')
    .replace('Monto="1160.00">', 'Monto="62.70">');
  const p = lote([xml]).cfdis[0].pagos[0];
  expect(p.monto).toBe(Math.round(6_270 * 18.5));
  expect(p.doctos[0].pagado).toBe(116_000);
});

it('impuestos locales: suman y restan en el total del mes', () => {
  const xml = factura().replace('<cfdi:Complemento>', '<cfdi:Complemento><implocal:ImpuestosLocales xmlns:implocal="http://www.sat.gob.mx/implocal" version="1.0" TotaldeTraslados="30.00" TotaldeRetenciones="5.00"/>').replace('Total="1160.00"', 'Total="1185.00"');
  const t = cliente(lote([xml]), MORAL[0]).totRecibidas;
  expect([t.locTraslado, t.locRetenido, t.total]).toEqual([3_000, 500, 118_500]);
});

it('IEPS y sus retenciones van en su propia columna', () => {
  const xml = factura().replace('<cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="002"', '<cfdi:Traslados><cfdi:Traslado Base="1000.00" Impuesto="003" TipoFactor="Tasa" TasaOCuota="0.080000" Importe="80.00"/><cfdi:Traslado Base="1000.00" Impuesto="002"');
  // El primer reemplazo cae en el concepto; el resumen es el que manda.
  expect(cliente(lote([xml]), MORAL[0]).totRecibidas.ieps).toBe(0);
  const i = xml.lastIndexOf('<cfdi:Traslados>') + '<cfdi:Traslados>'.length;
  const completo = `${xml.slice(0, i)}<cfdi:Traslado Base="1000.00" Impuesto="003" TipoFactor="Tasa" TasaOCuota="0.080000" Importe="80.00"/>${xml.slice(i)}`;
  const t = cliente(lote([completo]), MORAL[0]).totRecibidas;
  expect([t.ieps, t.iva16]).toEqual([8_000, 16_000]);
});

it('un cliente que solo recibe toma nombre y régimen de sus facturas', () => {
  const c = cliente(lote([factura({ receptor: RESICO })]), RESICO[0]);
  expect([c.nombre, c.regimen]).toEqual([RESICO[1], '626']);
});

it('las copias, los traslados y las notas de crédito no se cuelan donde no van', () => {
  const l = lote([factura({ receptor: FISICA }), factura({ receptor: FISICA })]);
  expect(cliente(l, RESICO[0]).alertas).toEqual([]);
  const nc = (n: number) => factura({ uuid: id(n), tipo: 'E', uso: 'G02' });
  expect(alertas([nc(1), nc(2)])).toEqual([]);
  const lista = leerLista69B(`RFC,Situación del contribuyente\n${OTRA[0]},Definitivo\n`, 'l')!;
  expect(alertas([factura({ tipo: 'T', uso: 'S01' })], MORAL[0], { lista })).toEqual([]);
});

it('lo cancelado o sustituido no genera más alertas', () => {
  const mala = factura({ metodo: 'PPD', forma: '01', uso: 'P01', conceptos: [{ importe: 900_000 }] });
  expect(alertas([mala]).length).toBeGreaterThan(2);
  expect(alertas([mala], MORAL[0], { metadata: [meta({ cancelado: true })] }).map((a) => a.codigo)).toEqual(['A13']);
});

it('los XML que faltan se separan en emitidas y recibidas', () => {
  const metadata = [meta({ uuid: id(7) }), meta({ uuid: id(8), emisorRfc: MORAL[0], receptorRfc: OTRA[0], monto: '10' })];
  expect(alertas([factura()], MORAL[0], { metadata }).map((a) => [a.codigo, a.direccion, a.monto])).toEqual([['A14', 'emitidas', 1_000], ['A14', 'recibidas', 116_000]]);
});

it('ISR que el cliente retuvo, por mes de pago', () => {
  const c = cliente(lote([factura({ emisor: RESICO, retIsr: 0.0125 })]), MORAL[0]);
  expect(c.flujo[0].isrRetuviste).toBe(1_250);
});
