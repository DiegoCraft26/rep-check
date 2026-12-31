/**
 * Contraste con la guía de llenado del complemento de pagos (SAT, revisión 4, 16-ene-2026) y la
 * matriz de errores CRP v2.0 revisión B. Casi todos buscan un falso "todo bien".
 */
import { describe, expect, it } from 'vitest';
import { processXmlFiles } from '../src/engine/reconcile';
import type { InputFile, ReconcileResult } from '../src/engine/types';
import {
  CLIENTE,
  EMISOR,
  egresoId,
  facturaId,
  facturaXml,
  lote,
  repId,
  repXml,
  type DoctoSpec,
  type FacturaSpec,
  type RepSpec,
} from './cfdiBuilder';

const F1 = facturaId(1);
const F2 = facturaId(2);
const R1 = repId(1);
const R2 = repId(2);

const factura = (s: Partial<FacturaSpec> = {}) => facturaXml({ id: F1, total: '1000.00', ...s });
/** REP en MXN por un solo docto; por omisión liquida F1. */
const rep = (docto: Partial<DoctoSpec> = {}, s: Partial<RepSpec> = {}, pago = {}) => {
  const x = { id: F1, ant: '1000.00', pagado: '1000.00', insoluto: '0.00', ...docto };
  return repXml({ id: R1, totalMxn: x.pagado, pagos: [{ monto: x.pagado, doctos: [x], ...pago }], ...s });
};
const run = (...xml: string[]) => processXmlFiles(lote(...xml));
const codes = (r: ReconcileResult) => [...new Set(r.alerts.map((a) => a.code))].sort();
const estado = (r: ReconcileResult, id = F1) => r.invoices.find((i) => i.uuid === id)?.status;

describe('R04: quién emite el REP (guía pág. 20)', () => {
  it('el REP lo emite el emisor de la factura a nombre del cliente', () => {
    const r = run(factura(), rep());
    expect(codes(r)).toEqual([]);
    expect(estado(r)).toBe('PAGADA');
  });

  it('un REP con los RFC invertidos no pasa', () => {
    const r = run(factura(), rep({}, { emisor: CLIENTE, receptor: EMISOR }));
    expect(codes(r)).toEqual(['R04:RFC_MISMATCH']);
    expect(r.alerts[0].message).toContain('invertidos');
    expect(estado(r)).toBe('REVISAR');
  });

  it('factoraje (apéndice 9): los dos REP legítimos del mismo saldo quedan a revisión, nunca PAGADA', () => {
    const factor = 'FAC010101FAC';
    const alDeudor = run(factura(), rep({}, { emisor: factor }));
    expect(estado(alDeudor)).toBe('REVISAR');
    expect(alDeudor.alerts[0].message).toContain('factoraje');
    const ambos = run(factura(), rep({}, { emisor: factor }), rep({}, { id: R2, receptor: factor }));
    expect(codes(ambos)).toContain('R04:RFC_MISMATCH');
    expect(estado(ambos)).toBe('EXCEDIDA');
  });
});

describe('R10: Monto y MontoTotalPagos (CRP20211 y CRP20217)', () => {
  it('ejemplo A del apéndice 8: factura MXN pagada en USD', () => {
    const r = run(
      factura({ total: '348000.00' }),
      repXml({
        id: R1,
        totalMxn: '348000.00',
        pagos: [
          {
            moneda: 'USD', tc: '17.7331', monto: '19624.32',
            doctos: [{ id: F1, eq: '17.7331', ant: '348000.00', pagado: '348000.00', insoluto: '0.00' }],
          },
        ],
      }),
    );
    expect(codes(r)).toEqual([]);
    expect(estado(r)).toBe('PAGADA');
  });

  it('ejemplo B del apéndice 8: factura USD pagada en MXN', () => {
    const r = run(
      factura({ total: '348000.00', moneda: 'USD', tipoCambio: '17.7331' }),
      repXml({
        id: R1,
        totalMxn: '6171118.80',
        pagos: [
          {
            tc: '1.000000', monto: '6171118.80',
            doctos: [{ id: F1, moneda: 'USD', eq: '0.0563917194', ant: '348000.00', pagado: '348000.00', insoluto: '0.00' }],
          },
        ],
      }),
    );
    expect(codes(r)).toEqual([]);
    expect(estado(r)).toBe('PAGADA');
  });

  const usd = (totalMxn: string) =>
    run(
      factura({ moneda: 'USD', tipoCambio: '17.5' }),
      rep({ moneda: 'USD' }, { totalMxn }, { moneda: 'USD', tc: '18.00' }),
    );

  it('MontoTotalPagos va en MXN: registrarlo en USD es error y en MXN no', () => {
    expect(codes(usd('18000.00'))).toEqual([]);
    expect(codes(usd('1000.00'))).toEqual(['R10:TOTALES_INCONSISTENTES']);
    expect(estado(usd('1000.00'))).toBe('REVISAR');
  });

  it('un mismo pago en USD liquida una factura MXN y otra USD', () => {
    const r = run(
      factura({ total: '1800.00' }),
      facturaXml({ id: F2, total: '50.00', moneda: 'USD', tipoCambio: '17.5' }),
      repXml({
        id: R1,
        totalMxn: '2700.00',
        pagos: [
          {
            moneda: 'USD', tc: '18.00', monto: '150.00',
            doctos: [
              { id: F1, eq: '18.0000000000', ant: '1800.00', pagado: '1800.00', insoluto: '0.00' },
              { id: F2, moneda: 'USD', ant: '50.00', pagado: '50.00', insoluto: '0.00' },
            ],
          },
        ],
      }),
    );
    expect(codes(r)).toEqual([]);
    expect(r.invoices.map((i) => i.status)).toEqual(['PAGADA', 'PAGADA']);
  });

  it('con equivalencia de pocos decimales aplica los límites de la guía (pág. 33)', () => {
    // 348000 / 17.73 = 19627.75 rebasa el Monto, pero el límite inferior es 19622.21.
    const con = (monto: string, totalMxn: string) =>
      run(
        factura({ total: '348000.00' }),
        rep({ eq: '17.73', ant: '348000.00', pagado: '348000.00' }, { totalMxn }, { moneda: 'USD', tc: '17.73', monto }),
      );
    expect(codes(con('19624.32', '347939.19'))).toEqual([]);
    expect(codes(con('19620.00', '347862.60'))).toEqual(['R10:TOTALES_INCONSISTENTES']);
  });

  it('recibir más de lo aplicado se distingue de un error, pero no pasa en silencio', () => {
    const r = run(factura(), rep({}, { totalMxn: '1200.00' }, { monto: '1200.00' }));
    expect(codes(r)).toEqual(['R10:MONTO_SIN_APLICAR']);
    expect(r.alerts[0].severity).toBe('warn');
    expect(estado(r)).toBe('REVISAR');
  });
});

describe('R09: equivalencia y tipo de cambio', () => {
  it('con la misma moneda EquivalenciaDR es exactamente 1 (CRP20238)', () => {
    expect(codes(run(factura(), rep({ eq: '1.0000000000' })))).toEqual([]);
    const r = run(factura(), rep({ eq: '1.009' }));
    expect(codes(r)).toEqual(['R09:EQUIVALENCIA_INVALIDA']);
    expect(estado(r)).toBe('REVISAR');
  });

  it('un pago en MXN lleva TipoCambioP 1 (CRP20215)', () => {
    const r = run(factura(), rep({}, { totalMxn: '17500.00' }, { tc: '17.5' }));
    expect(codes(r)).toContain('R09:TIPOCAMBIO_INVALIDO');
    expect(estado(r)).toBe('REVISAR');
  });

  it('un pago en USD con TipoCambioP 1 se avisa aunque todo sume', () => {
    const r = run(
      factura({ moneda: 'USD', tipoCambio: '17.5' }),
      rep({ moneda: 'USD' }, { totalMxn: '1000.00' }, { moneda: 'USD', tc: '1' }),
    );
    expect(codes(r)).toEqual(['R09:TIPOCAMBIO_UNO']);
    expect(estado(r)).toBe('REVISAR');
  });
});

describe('importes imposibles', () => {
  it.each([
    ['ImpPagado negativo (CRP20241)', { pagado: '-100.00', insoluto: '1100.00' }],
    ['ImpPagado cero (CRP20241)', { pagado: '0.00', insoluto: '1000.00' }],
    ['ImpSaldoAnt cero (CRP20239)', { ant: '0.00' }],
    ['MonedaDR XXX (CRP20236)', { moneda: 'XXX' }],
    ['Monto cero (CRP20218)', {}, { monto: '0.00' }],
    ['MonedaP XXX (CRP20213)', {}, { moneda: 'XXX' }],
  ] as [string, Partial<DoctoSpec>, object?][])('%s se rechaza y la factura lo indica', (_n, docto, pago = {}) => {
    const r = run(factura(), rep(docto, { totalMxn: '100.00' }, { monto: '100.00', ...pago }));
    expect(codes(r)).toContain('R03:REP_INCOMPLETO');
    expect(r.invoices[0].alertCodes).toContain('R03:REP_INCOMPLETO');
    expect(estado(r)).toBe('SIN_REP');
  });

  it('una factura con Total negativo o con dos folios fiscales distintos se rechaza', () => {
    expect(codes(run(factura({ total: '-1000.00' })))).toEqual(['R01:CAMPOS_FALTANTES']);
    const dos = factura().replace('</cfdi:Complemento>', `<tfd:TimbreFiscalDigital UUID="${F2}"/></cfdi:Complemento>`);
    expect(codes(run(dos))).toEqual(['R01:UUID_INVALIDO']);
  });

  it('un pago negativo no se compensa con otro de más', () => {
    const r = run(
      factura(),
      rep({ pagado: '-100.00', insoluto: '1100.00' }, {}, { fecha: '2026-10-10T12:00:00' }),
      rep({ num: 2, ant: '1100.00', pagado: '1100.00' }, { id: R2 }),
    );
    expect(estado(r)).not.toBe('PAGADA');
  });
});

describe('archivos que no entran a la conciliación', () => {
  const parcial1 = () => rep({ pagado: '400.00', insoluto: '600.00' });

  it.each([
    ['XML truncado', (x: string) => x.slice(0, x.indexOf('</pago20:Pagos>'))],
    ['Pagos 1.0', (x: string) => x.replace('Version="2.0"', 'Version="1.0"')],
    ['sin timbre', (x: string) => x.replace(/<tfd:.*?\/>/, '')],
  ])('un REP ilegible (%s) marca la factura que menciona', (_n, romper) => {
    const segundo = rep({ num: 2, ant: '600.00', pagado: '600.00' }, { id: R2 });
    const r = run(factura(), parcial1(), romper(segundo));
    expect(r.fileErrors).toHaveLength(1);
    expect(estado(r)).toBe('REVISAR');
  });

  it('dos complementos Pagos en un CFDI se rechazan en vez de leer solo uno', () => {
    const uno = parcial1();
    const nodo = /<pago20:Pagos[\s\S]*<\/pago20:Pagos>/.exec(uno)![0];
    const r = run(factura(), uno.replace(nodo, nodo + nodo));
    expect(codes(r)).toContain('R03:REP_INCOMPLETO');
  });

  it('un .rar o .7z sin abrir se avisa', () => {
    const r = processXmlFiles([...lote(factura(), rep()), { name: 'reps-noviembre.rar', text: '' }]);
    expect(codes(r)).toEqual(['R01:ARCHIVO_NO_LEIDO']);
    expect(r.filesIgnored).toBe(1);
  });
});

describe('UUID repetidos', () => {
  it('copia idéntica: aviso y la factura sigue PAGADA, aunque cambien mayúsculas del UUID', () => {
    const r = run(factura(), factura({ id: F1.toLowerCase() }), rep({ id: F1.toLowerCase() }));
    expect(codes(r)).toEqual(['R01:UUID_DUPLICADO']);
    expect(estado(r)).toBe('PAGADA');
  });

  it('misma factura con otro total: conflicto y REVISAR', () => {
    const r = run(factura(), factura({ total: '9000.00' }), rep());
    expect(codes(r)).toEqual(['R01:UUID_CONFLICTO']);
    expect(estado(r)).toBe('REVISAR');
  });

  it('mismo REP con otros importes: conflicto en las facturas de las dos versiones', () => {
    const r = run(factura(), facturaXml({ id: F2, total: '1000.00' }), rep(), rep({ id: F2 }));
    expect(codes(r)).toContain('R01:UUID_CONFLICTO');
    expect(estado(r)).toBe('REVISAR');
    expect(r.invoices.find((i) => i.uuid === F2)!.alertCodes).toContain('R01:UUID_CONFLICTO');
  });

  it('una factura y un REP con el mismo UUID', () => {
    const r = run(factura(), rep({}, { id: F1 }));
    expect(codes(r)).toContain('R01:UUID_CONFLICTO');
  });
});

describe('sustituciones y anticipos', () => {
  it('el REP sustituido (04) no se suma y la factura queda a revisión', () => {
    const r = run(
      factura(),
      rep({ pagado: '600.00', insoluto: '400.00' }),
      rep({ pagado: '500.00', insoluto: '500.00' }, { id: R2, sustituye: [R1] }),
    );
    expect(codes(r)).toEqual(['R05:REP_SUSTITUIDO']);
    expect(r.invoices[0].pagado).toBe('500.00');
    expect(estado(r)).toBe('REVISAR');
  });

  it('una factura sustituida (04) por otra del lote queda a revisión', () => {
    const r = run(
      factura(),
      facturaXml({ id: F2, total: '1000.00', relaciones: [{ tipo: '04', uuids: [F1] }] }),
      rep(),
    );
    expect(codes(r)).toContain('R05:FACTURA_SUSTITUIDA');
    expect(estado(r)).toBe('REVISAR');
  });

  it('una factura que aplica anticipo (07) no queda PAGADA sin aviso', () => {
    const r = run(factura({ relaciones: [{ tipo: '07', uuids: [facturaId(9)] }] }), rep());
    expect(codes(r)).toEqual(['R12:ANTICIPO_RELACIONADO']);
    expect(estado(r)).toBe('REVISAR');
  });

  it('nota de crédito ya descontada del saldo (apéndice 8): REVISAR sin acusar parcialidad mala', () => {
    const nc = facturaXml({
      id: egresoId(1), tipo: 'E', metodo: 'PUE', total: '200.00', relaciones: [{ tipo: '01', uuids: [F1] }],
    });
    const r = run(factura(), nc, rep({ ant: '800.00', pagado: '800.00' }));
    expect(codes(r)).toEqual(['R12:NOTA_CREDITO_RELACIONADA']);
    expect(estado(r)).toBe('REVISAR');
    // Sin la nota en el lote, el salto de saldo sí es una inconsistencia.
    expect(codes(run(factura(), rep({ ant: '800.00', pagado: '800.00' })))).toEqual(['R07:PARCIALIDAD_ORDEN']);
  });
});

describe('MetodoPago', () => {
  it('un método que no es PPD ni PUE es error, no "no requiere REP"', () => {
    const r = run(factura({ metodo: 'PPDX' }));
    expect(codes(r)).toEqual(['R01:CAMPOS_FALTANTES']);
  });

  it('PPD con una FormaPago distinta de 99 se avisa', () => {
    expect(codes(run(factura({ metodo: 'PPD', forma: '03' })))).toContain('R02:PPD_FORMA_PAGO');
    expect(codes(run(factura({ metodo: 'PPD', forma: '99' })))).not.toContain('R02:PPD_FORMA_PAGO');
  });

  it('PUE con FormaPago 99 se avisa', () => {
    expect(codes(run(factura({ metodo: 'PUE', forma: '99' })))).toEqual(['R02:PUE_POR_DEFINIR']);
    expect(codes(run(factura({ metodo: 'PUE' })))).toEqual([]);
  });
});

describe('R07 y R11', () => {
  const p1 = () => rep({ pagado: '400.00', insoluto: '600.00' });
  const p2 = () => rep({ num: 2, ant: '600.00', pagado: '600.00' }, { id: R2 });

  it('dos parcialidades del mismo día no dependen del nombre del archivo', () => {
    for (const [a, b] of [['a.xml', 'b.xml'], ['b.xml', 'a.xml']]) {
      const files: InputFile[] = [
        { name: 'f.xml', text: factura() },
        { name: a, text: p1() },
        { name: b, text: p2() },
      ];
      const r = processXmlFiles(files);
      expect(codes(r)).toEqual([]);
      expect(estado(r)).toBe('PAGADA');
    }
  });

  it('falta la parcialidad 1: a revisión', () => {
    const r = run(factura(), p2());
    expect(codes(r)).toEqual(['R07:PARCIALIDAD_ORDEN']);
  });

  it('un centavo tolerado por parcialidad no se acumula en silencio', () => {
    const reps: string[] = [];
    let saldo = 100_000;
    for (let n = 1; n <= 20; n++) {
      const nuevo = saldo - 1000 - 1; // 0.01 de más en cada resta
      const m = (c: number) => (c / 100).toFixed(2);
      reps.push(
        rep(
          { num: n, ant: m(saldo), pagado: '10.00', insoluto: m(nuevo) },
          { id: repId(n) },
          { fecha: `2026-10-${String(n + 1).padStart(2, '0')}T12:00:00` },
        ),
      );
      saldo = nuevo;
    }
    const r = run(factura(), ...reps);
    expect(codes(r)).toEqual(['R07:SALDO_ACUMULADO']);
    expect(estado(r)).toBe('REVISAR');
  });

  it('FechaPago posterior a la emisión del REP (pregunta 11 de la guía)', () => {
    const r = run(factura(), rep({}, { fecha: '2026-10-14T10:00:00' }));
    expect(codes(r)).toEqual(['R11:FECHA_PAGO_FUTURA']);
    expect(estado(r)).toBe('REVISAR');
  });
});

describe('impuestos del documento relacionado contra la factura', () => {
  const iva = (importe: string, tasa = '0.160000') =>
    ({ clase: 'T', impuesto: '002', tasa, importe }) as const;
  const ret = (impuesto: string, importe: string) =>
    ({ clase: 'R', impuesto, tasa: '0.106667', importe }) as const;
  // Honorarios: 1000 + 160 IVA − 100 ISR − 106.67 IVA retenido = 953.33
  const honorarios = () =>
    factura({ total: '953.33', impuestos: [iva('160.00'), ret('001', '100.00'), ret('002', '106.67')] });
  const pago = (impuestos?: DoctoSpec['impuestos']) =>
    rep({ ant: '953.33', pagado: '476.67', insoluto: '476.66', impuestos });

  it('mitad del pago con mitad de cada impuesto: sin alertas', () => {
    const r = run(honorarios(), pago([iva('80.000000'), ret('001', '50.000000'), ret('002', '53.335000')]));
    expect(codes(r)).toEqual([]);
    expect(estado(r)).toBe('PARCIAL');
  });

  it.each([
    ['sin desglose', undefined],
    ['falta la retención de ISR', [iva('80.00'), ret('002', '53.34')]],
    ['IVA completo en un pago parcial', [iva('160.00'), ret('001', '50.00'), ret('002', '53.34')]],
    ['tasa 8% en lugar de 16%', [iva('80.00', '0.080000'), ret('001', '50.00'), ret('002', '53.34')]],
  ])('%s: a revisión', (_n, impuestos) => {
    const r = run(honorarios(), pago(impuestos as DoctoSpec['impuestos']));
    expect(codes(r)).toEqual(['R10:IMPUESTOS_DR']);
    expect(estado(r)).toBe('REVISAR');
  });
});
