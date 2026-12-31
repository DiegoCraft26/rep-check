import { describe, expect, it } from 'vitest';
import { leerLista69B } from '../../src/revisor/listas';
import { REGLA_POR_CODIGO, tablaResico } from '../../src/revisor/reglas';
import { limiteRep } from '../../src/revisor/analisis';
import { totalFicticio, xmlRep, type CfdiFicticio } from '../../src/revisor/xmlFicticio';
import { alertas, base, cliente, codigos, factura, FISICA, id, lote, meta, MORAL, OTRA, PUBLICO, RESICO } from './ayuda';

/** REP de OTRA a MORAL que paga la factura id(1). */
const rep = (o: { uuid?: string; fecha?: string; pago?: string; forma?: string; pagado?: number; sustituye?: string } = {}) =>
  xmlRep({
    uuid: o.uuid ?? id(50), fecha: o.fecha ?? '2026-12-20T10:00:00', emisor: OTRA, receptor: MORAL, sustituye: o.sustituye,
    pagos: [{ fecha: o.pago ?? '2026-12-18T12:00:00', forma: o.forma, doctos: [{ uuid: id(1), saldoAnterior: o.pagado ?? 116_000, pagado: o.pagado ?? 116_000 }] }],
  });
const PPD = { metodo: 'PPD' } as const;

/** Cada prueba lleva en su nombre la regla y la fuente que la respalda. */
const regla = (codigo: string, fuente: RegExp, pruebas: () => void) =>
  describe(`${codigo} ${REGLA_POR_CODIGO.get(codigo)!.titulo}`, () => {
    it(`cita su fuente (${fuente.source})`, () => {
      expect(REGLA_POR_CODIGO.get(codigo)!.fuentes.some((f) => fuente.test(f.texto))).toBe(true);
    });
    pruebas();
  });

it('una factura normal no genera alertas para nadie', () => {
  expect(codigos([factura()])).toEqual([]);
  expect(codigos([factura()], OTRA[0])).toEqual([]);
});

regla('A01', /29-A/, () => {
  it('copia idéntica: informa y suma una vez', () => {
    const l = lote([factura(), factura()]);
    const c = cliente(l, MORAL[0]);
    expect(c.alertas.map((a) => `${a.codigo} ${a.gravedad}`)).toEqual(['A01 baja']);
    expect(c.totRecibidas.total).toBe(116_000);
  });
  it('mismo folio fiscal con otro total: urge', () => {
    expect(codigos([factura(), factura({ conceptos: [{ importe: 90_000 }] })])).toEqual(['A01 alta']);
  });
});

regla('A02', /motivo 02/, () => {
  it('mismo día, total y conceptos con otro folio fiscal', () => {
    const a = alertas([factura(), factura({ uuid: id(2), folio: '2', fecha: '2026-12-10T18:00:00' })]);
    expect(a.map((x) => x.codigo)).toEqual(['A02']);
    expect(a[0].ids).toEqual([0, 1]);
  });
  it('misma serie y folio aunque cambie el total', () => {
    expect(codigos([factura(), factura({ uuid: id(2), conceptos: [{ importe: 5_000 }] })])).toEqual(['A02 media']);
  });
  it('no marca otro día, otro concepto, ni la que ya está sustituida', () => {
    expect(codigos([factura(), factura({ uuid: id(2), folio: '2', fecha: '2026-12-11T10:00:00' })])).toEqual([]);
    expect(codigos([factura(), factura({ uuid: id(2), folio: '2', conceptos: [{ importe: 100_000, descripcion: 'Otro' }] })])).toEqual([]);
    expect(codigos([factura(), factura({ uuid: id(2), folio: '2', relaciones: [{ tipo: '04', uuids: [id(1)] }] })])).toEqual(['A12 media']);
  });
  it('las ventas iguales al público en general no son duplicadas', () => {
    const global: Partial<CfdiFicticio> = {
      receptor: PUBLICO, uso: 'S01', global: { periodicidad: '01', meses: '12', anio: '2026' },
      conceptos: [{ clave: '01010101', descripcion: 'Venta', importe: 100_000 }],
    };
    expect(codigos([factura(global), factura({ ...global, uuid: id(2), folio: '2' })], OTRA[0])).toEqual([]);
  });
});

regla('A03', /2\.7\.1\.32/, () => {
  it('PPD sin REP en el lote, y se quita al cargar el REP', () => {
    expect(codigos([factura(PPD)])).toEqual(['A03 media']);
    expect(codigos([factura(PPD)], OTRA[0])).toEqual(['A03 media']);
    expect(codigos([factura(PPD), rep()])).toEqual([]);
  });
  it('un REP cancelado en la metadata no cuenta', () => {
    const c = codigos([factura(PPD), rep()], MORAL[0], { metadata: [meta({ uuid: id(50), cancelado: true })] });
    expect(c).toEqual(['A13 alta', 'A03 media']);
  });
});

regla('A04', /27, fr\. III/, () => {
  it('el tope es de $2,000.00: se marca desde $2,000.01', () => {
    const por = (centavos: number) => codigos([factura({ forma: '01', conceptos: [{ importe: centavos, iva: 'no' }] })]);
    expect(por(200_000)).toEqual([]);
    expect(por(200_001)).toEqual(['A04 alta']);
  });
  it('aplica a persona física con actividad y no a sueldos ni a quien vende', () => {
    const g = (receptor: CfdiFicticio['receptor'], uso = 'G03') => factura({ receptor, uso, forma: '01', conceptos: [{ importe: 500_000 }] });
    expect(codigos([g(FISICA)], FISICA[0])).toEqual(['A04 alta']);
    expect(codigos([g([FISICA[0], FISICA[1], '605'], 'S01')], FISICA[0])).toEqual([]);
    expect(codigos([g(MORAL)], OTRA[0])).toEqual([]);
  });
  it('también lee la forma de pago del REP', () => {
    expect(codigos([factura({ ...PPD, conceptos: [{ importe: 500_000 }] }), rep({ forma: '01', pagado: 580_000 })])).toEqual(['A04 alta']);
    expect(codigos([factura(PPD), rep({ forma: '01' })])).toEqual([]);
  });
});

regla('A05', /151, fr\. I/, () => {
  const medico = (forma: string, extra: Partial<CfdiFicticio> = {}) =>
    codigos([factura({ receptor: FISICA, uso: 'D01', forma, conceptos: [{ importe: 50_000, iva: null }], ...extra })], FISICA[0]);
  it('efectivo a cualquier monto', () => expect(medico('01')).toEqual(['A05 alta']));
  it('admite cheque, transferencia y tarjetas de crédito, débito y servicios', () => {
    for (const f of ['02', '03', '04', '28', '29']) expect(medico(f), f).toEqual([]);
  });
  it('otras formas quedan por revisar', () => expect(medico('05')).toEqual(['A05 media']));
  it('una PPD se juzga por la forma de su REP', () => {
    const f = factura({ ...PPD, receptor: FISICA, uso: 'D01', conceptos: [{ importe: 50_000, iva: null }] });
    const pago = (forma: string) => xmlRep({
      uuid: id(50), fecha: '2026-12-20T10:00:00', emisor: OTRA, receptor: FISICA,
      pagos: [{ fecha: '2026-12-18T12:00:00', forma, doctos: [{ uuid: id(1), saldoAnterior: 50_000, pagado: 50_000, iva: 0 }] }],
    });
    expect(codigos([f, pago('01')], FISICA[0])).toEqual(['A05 alta']);
    expect(codigos([f, pago('03')], FISICA[0])).toEqual([]);
  });
});

regla('A06', /27, fr\. III, segundo párrafo/, () => {
  const gasolina = (receptor: CfdiFicticio['receptor'], forma: string, clave = '15101514') =>
    codigos([factura({ receptor, forma, conceptos: [{ clave, importe: 50_000 }] })], receptor[0]);
  it('persona moral: sin el margen de $2,000', () => {
    for (const k of ['15101505', '15101514', '15101515']) expect(gasolina(MORAL, '01', k), k).toEqual(['A06 alta']);
    expect(gasolina(MORAL, '04')).toEqual([]);
  });
  it('no se aplica a personas físicas ni a otros productos', () => {
    expect(gasolina(FISICA, '01')).toEqual([]);
    expect(gasolina(MORAL, '01', '15101800')).toEqual([]);
  });
});

regla('A07', /2\.7\.1\.29/, () => {
  const uso = (u: string, receptor = MORAL) => codigos([factura({ uso: u, receptor })], receptor[0]);
  it('clave inexistente, persona equivocada o régimen no permitido', () => {
    expect(uso('P01')).toEqual(['A07 media']);
    expect(uso('D03')).toEqual(['A07 media']);
    expect(uso('G03', [FISICA[0], FISICA[1], '605'])).toEqual(['A07 media']);
    expect(uso('D03', RESICO)).toEqual(['A07 media']);
  });
  it('combinaciones permitidas', () => {
    for (const u of ['G01', 'G02', 'G03', 'I01', 'I08']) expect(uso(u), u).toEqual([]);
    for (const u of ['D03', 'D10', 'G03']) expect(uso(u, FISICA), u).toEqual([]);
  });
  it('no aplica el catálogo 4.0 a un CFDI 3.3', () => {
    expect(codigos([factura({ version: '3.3', fecha: '2022-05-01T10:00:00', uso: 'P01' })])).toEqual(['A11 baja']);
  });
});

regla('A08', /S01/, () => {
  it('avisa al negocio que la recibe y no a quien no tiene actividad', () => {
    expect(codigos([factura({ uso: 'S01' })])).toEqual(['A08 baja']);
    expect(codigos([factura({ uso: 'S01' })], OTRA[0])).toEqual([]);
    expect(codigos([factura({ uso: 'S01', receptor: [FISICA[0], FISICA[1], '616'] })], FISICA[0])).toEqual([]);
  });
});

regla('A09', /2\.7\.1\.23/, () => {
  it('genérico con nombre de cliente', () => {
    expect(codigos([factura({ receptor: ['XAXX010101000', 'JUANA FICTICIA', '616'], uso: 'S01' })], OTRA[0])).toEqual(['A09 baja']);
  });
  it('el genérico extranjero no se marca', () => {
    expect(codigos([factura({ receptor: ['XEXX010101000', 'FOREIGN FICTION', '616'], uso: 'S01' })], OTRA[0])).toEqual([]);
  });
});

regla('A10', /2\.7\.1\.21/, () => {
  const global = (o: Partial<CfdiFicticio> = {}) => alertas([factura({
    receptor: PUBLICO, uso: 'S01', global: { periodicidad: '04', meses: '12', anio: '2026' },
    conceptos: [{ clave: '01010101', descripcion: 'Venta', importe: 100_000 }], ...o,
  })], OTRA[0]);
  it('bien llenada no se marca', () => expect(global()).toEqual([]));
  it('dice cada falla', () => {
    expect(global({ conceptos: [{ clave: '78111804', importe: 100_000 }] })[0].mensaje).toContain('78111804 en lugar de 01010101');
    expect(global({ global: undefined })[0].mensaje).toContain('InformacionGlobal');
    expect(global(PPD).find((a) => a.codigo === 'A10')!.mensaje).toContain('debe ser PUE');
    expect(global({ uso: 'G03' })[0].mensaje).toContain('debe ser S01');
    expect(global({ receptor: ['XAXX010101000', 'PÚBLICO EN GENERAL', '612'] })[0].mensaje).toContain('debe ser 616');
  });
});

regla('A11', /31-mar-2023/, () => {
  it('el último día válido es el 31 de marzo de 2023', () => {
    const v33 = (fecha: string) => codigos([factura({ version: '3.3', fecha })]);
    expect(v33('2023-03-31T23:59:59')).toEqual(['A11 baja']);
    expect(v33('2023-04-01T00:00:00')).toEqual(['A11 alta']);
  });
});

regla('A12', /2\.7\.1\.34/, () => {
  const nueva = (o: Partial<CfdiFicticio> = {}) => factura({ uuid: id(2), folio: '2', conceptos: [{ importe: 80_000 }], relaciones: [{ tipo: '04', uuids: [id(1)] }], ...o });
  it('la sustituida no se suma, sin importar el orden de los archivos', () => {
    for (const xmls of [[factura(), nueva()], [nueva(), factura()]]) {
      const c = cliente(lote(xmls), MORAL[0]);
      expect(c.alertas.map((a) => `${a.codigo} ${a.gravedad}`)).toEqual(['A12 media']);
      expect(c.totRecibidas.total).toBe(92_800);
    }
  });
  it('avisa si la original no está en los archivos', () => expect(codigos([nueva()])).toEqual(['A12 baja']));
  it('otra relación no sustituye, ni la de un emisor distinto', () => {
    expect(codigos([factura(), nueva({ relaciones: [{ tipo: '07', uuids: [id(1)] }] })])).toEqual([]);
    expect(cliente(lote([factura(), nueva({ emisor: ['XCC010101AC1', 'TERCERA', '601'] })]), MORAL[0]).fuera).toEqual([]);
  });
  it('un sustituto cancelado no quita a la original', () => {
    const c = cliente(lote([factura(), nueva()], { metadata: [meta({ uuid: id(2), cancelado: true })] }), MORAL[0]);
    expect(c.fuera.map((f) => f.motivo)).toEqual(['cancelada']);
    expect(c.totRecibidas.total).toBe(116_000);
  });
  it('dos que dicen sustituirse entre sí: queda una', () => {
    const l = lote([factura({ relaciones: [{ tipo: '04', uuids: [id(2)] }] }), nueva()]);
    expect(cliente(l, MORAL[0]).fuera).toHaveLength(1);
  });
});

regla('A13', /29-A/, () => {
  const ACUSE = `<?xml version="1.0"?><Acuse xmlns="http://cancelacfd.sat.gob.mx" RfcEmisor="${OTRA[0]}" Fecha="2026-12-12T10:00:00"><Folios><UUID>${id(1).toLowerCase()}</UUID><EstatusUUID>201</EstatusUUID></Folios></Acuse>`;
  it('cancelada en la metadata: no se suma', () => {
    const c = cliente(lote([factura()], { metadata: [meta({ cancelado: true, fechaCancelacion: '2026-12-12 10:00:00' })] }), MORAL[0]);
    expect(c.alertas.map((a) => `${a.codigo} ${a.gravedad}`)).toEqual(['A13 alta']);
    expect(c.alertas[0].mensaje).toContain('el 12/12/2026');
    expect(c.totRecibidas.n).toBe(0);
  });
  it('con acuse se avisa pero se suma, porque la solicitud pudo rechazarse', () => {
    const c = cliente(lote([factura(), ACUSE]), MORAL[0]);
    expect(c.alertas.map((a) => `${a.codigo} ${a.gravedad}`)).toEqual(['A13 media']);
    expect(c.totRecibidas.n).toBe(1);
  });
  it('un acuse de solicitud rechazada no cuenta', () => {
    expect(codigos([factura(), ACUSE.replace('>201<', '>205<')])).toEqual([]);
  });
});

regla('A14', /metadata/, () => {
  it('cuenta los vigentes sin XML del periodo y de ese cliente', () => {
    const metadata = [meta({}), meta({ uuid: id(2) }), meta({ uuid: id(3), cancelado: true }), meta({ uuid: id(4), receptorRfc: FISICA[0] }), meta({ uuid: id(5), fecha: '2026-11-01T00:00:00' })];
    const c = cliente(lote([factura()], { metadata }), MORAL[0], { desde: '2026-12' });
    expect(c.faltantes.map((f) => f.uuid)).toEqual([id(2)]);
    expect(c.alertas.map((a) => [a.codigo, a.monto])).toEqual([['A14', 116_000]]);
  });
});

regla('A15', /69-B/, () => {
  const lista = (situacion: string, rfc = OTRA[0]) => leerLista69B(`No,RFC,Nombre,Situación del contribuyente\n1,${rfc},X,${situacion}\n`, 'l.csv')!;
  it('la gravedad depende de la situación', () => {
    const g = (s: string) => codigos([factura()], MORAL[0], { lista: lista(s) });
    expect(g('Definitivo')).toEqual(['A15 alta']);
    expect(g('Presunto')).toEqual(['A15 alta']);
    expect(g('Desvirtuado')).toEqual(['A15 baja']);
    expect(g('Sentencia Favorable')).toEqual(['A15 baja']);
  });
  it('una alerta por proveedor, no por factura', () => {
    const a = alertas([factura(), factura({ uuid: id(2), folio: '2', fecha: '2026-12-11T10:00:00' })], MORAL[0], { lista: lista('Definitivo') });
    expect(a.map((x) => [x.codigo, x.ids, x.monto])).toEqual([['A15', [0, 1], 232_000]]);
  });
  it('también avisa si el listado es un cliente o el propio contribuyente', () => {
    expect(codigos([factura()], OTRA[0], { lista: lista('Definitivo', MORAL[0]) })).toEqual(['A15 baja']);
    expect(codigos([factura()], OTRA[0], { lista: lista('Definitivo') })).toEqual(['A15 alta']);
  });
  it('sin lista no hay alerta', () => expect(codigos([factura()])).toEqual([]));
});

regla('A16', /2\.7\.1\.32/, () => {
  it('el límite es el día 5 del mes siguiente al pago, también en diciembre', () => {
    expect(limiteRep('2026-12-18T12:00:00')).toBe('2027-01-05');
    expect(limiteRep('2026-01-31T12:00:00')).toBe('2026-02-05');
    const c = (fecha: string, extra = {}) => codigos([factura(PPD), rep({ fecha, ...extra })], OTRA[0]);
    expect(c('2027-01-05T23:59:59')).toEqual([]);
    expect(c('2027-01-06T00:00:00')).toEqual(['A16 media']);
    expect(codigos([factura(PPD), rep({ fecha: '2027-01-06T00:00:00' })])).toEqual(['A16 baja']);
  });
  it('un REP que sustituye a otro no se marca tarde', () => {
    const c = codigos([factura(PPD), rep({ fecha: '2027-02-06T00:00:00', sustituye: id(60) })], OTRA[0]);
    expect(c).toEqual(['A12 baja']);
  });
});

regla('A17', /113-J/, () => {
  const r = (o: Partial<CfdiFicticio>) => codigos([factura({ emisor: RESICO, ...o })], RESICO[0]);
  it('RESICO a persona moral: exige 1.25%', () => {
    expect(r({})).toEqual(['A17 media']);
    expect(r({ retIsr: 0.0125 })).toEqual([]);
    expect(r({ retIsr: 0.1 })).toEqual(['A17 baja']);
  });
  it('no aplica a persona física, al público ni a la exención agropecuaria', () => {
    expect(r({ receptor: FISICA })).toEqual([]);
    expect(r({ conceptos: [{ importe: 100_000, descripcion: 'Maíz. Los ingresos que ampara este comprobante se encuentran en el supuesto de exención a que se refiere el artículo 113-E, noveno párrafo de la Ley del ISR' }] })).toEqual([]);
  });
  it('una persona moral en régimen 626 no lleva esta retención', () => {
    expect(codigos([factura({ emisor: [OTRA[0], OTRA[1], '626'] })])).toEqual([]);
  });
  it('la base es el subtotal menos el descuento', () => {
    expect(r({ conceptos: [{ importe: 100_000, descuento: 20_000 }], retIsr: 0.0125 })).toEqual([]);
  });
});

regla('A18', /2\.7\.1\.39/, () => {
  it('PUE con 99, o PPD con otra forma', () => {
    expect(codigos([factura({ forma: '99' })])).toEqual(['A18 media']);
    expect(codigos([factura({ ...PPD, forma: '03' }), rep()])).toEqual(['A18 media']);
  });
});

regla('A19', /113-E/, () => {
  const ventas = (anio: number, importe: number) =>
    codigos([factura({ emisor: RESICO, receptor: FISICA, fecha: `${anio}-06-10T10:00:00`, conceptos: [{ importe }] })], RESICO[0]);
  it('avisa desde 80% y urge al rebasar $3.5 millones en 2026', () => {
    expect(ventas(2026, 279_999_900)).toEqual([]);
    expect(ventas(2026, 280_000_000)).toEqual(['A19 media']);
    expect(ventas(2026, 350_000_000)).toEqual(['A19 media']);
    expect(ventas(2026, 350_000_100)).toEqual(['A19 alta']);
  });
  it('desde 2027 el tope es de $5 millones', () => {
    expect(ventas(2027, 380_000_000)).toEqual([]);
    expect(ventas(2027, 500_000_100)).toEqual(['A19 alta']);
  });
  it('tabla mensual del 113-E y años sin tabla verificada', () => {
    const tasa = (anio: number, pesos: number) => tablaResico(anio)?.tramos.find((t) => pesos * 100 <= t.hasta)?.tasa ?? null;
    for (const anio of [2026, 2027]) {
      expect([25_000, 25_000.01, 50_000, 50_000.01, 83_333.33, 83_333.34, 208_333.33, 208_333.34].map((p) => tasa(anio, p)))
        .toEqual([0.01, 0.011, 0.011, 0.015, 0.015, 0.02, 0.02, 0.025]);
    }
    expect(tasa(2026, 4_000_000)).toBe(null);
    expect(tasa(2027, 4_000_000)).toBe(0.025);
    expect(tablaResico(2021)).toBe(null);
    expect(tablaResico(2028)).toBe(null);
  });
});

regla('A20', /TipoCambio/, () => {
  it('sin tipo de cambio no se suma; con él se convierte', () => {
    const c = cliente(lote([factura({ moneda: 'USD' })]), MORAL[0]);
    expect(c.alertas.map((a) => a.codigo)).toEqual(['A20']);
    expect(c.totRecibidas.n).toBe(0);
    const usd = base({ moneda: 'USD', tipoCambio: '18.5012' });
    expect(cliente(lote([factura({ moneda: 'USD', tipoCambio: '18.5012' })]), MORAL[0]).totRecibidas.total)
      .toBe(Math.round(totalFicticio(usd) * 18.5012));
  });
});
