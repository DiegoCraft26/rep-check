import { describe, expect, it } from 'vitest';
import { isInvoiceSortKey, sortInvoices } from '../src/engine/sort';
import type { InvoiceResult } from '../src/engine/types';

function makeInv(over: Partial<InvoiceResult> & { uuid: string }): InvoiceResult {
  const base: InvoiceResult = {
    file: 'f.xml',
    uuid: '',
    version: '4.0',
    tipo: 'I',
    metodoPago: 'PPD',
    formaPago: '99',
    moneda: 'MXN',
    tipoCambio: '',
    subtotal: '100.00',
    total: '116.00',
    iva: '16.00',
    fecha: '2026-01-10T10:00:00',
    emisorRfc: 'AAA010101AAA',
    emisorNombre: 'EMISORA',
    receptorRfc: 'BBB010101BBB',
    receptorNombre: 'RECEPTOR',
    serie: 'A',
    folio: '1',
    relatedUuids: [],
    relaciones: [],
    impuestos: [],
    status: 'PAGADA',
    pagado: '116.00',
    saldo: '0.00',
    totalPagos: 1,
    parcialidades: 1,
    ultimaParcialidad: 1,
    ncUuids: [],
    alertCodes: [],
  };
  return { ...base, ...over };
}

const sample: InvoiceResult[] = [
  makeInv({ uuid: 'u3', status: 'PARCIAL', total: '5800.00', pagado: '5000.00', saldo: '800.00', fecha: '2026-02-01T10:00:00', parcialidades: 1 }),
  makeInv({ uuid: 'u1', status: 'PAGADA', total: '11600.00', pagado: '11600.00', saldo: '0.00', fecha: '2026-01-10T10:00:00', parcialidades: 2 }),
  makeInv({ uuid: 'u2', status: 'EXCEDIDA', total: '11600.00', pagado: '12000.00', saldo: '-400.00', fecha: '2026-01-15T10:00:00', parcialidades: 1 }),
  makeInv({ uuid: 'u4', status: 'REVISAR', total: '1160.00', pagado: '0.00', saldo: '1160.00', fecha: '2026-03-01T10:00:00', parcialidades: 0 }),
];

describe('ordenamiento de facturas (sortInvoices)', () => {
  it('key null devuelve una copia en orden original sin mutar', () => {
    const out = sortInvoices(sample, null);
    expect(out.map((i) => i.uuid)).toEqual(['u3', 'u1', 'u2', 'u4']);
    expect(out).not.toBe(sample);
  });

  it('ordena por total ascendente y descendente con Decimal', () => {
    expect(sortInvoices(sample, 'total', 'asc').map((i) => i.total)).toEqual([
      '1160.00',
      '5800.00',
      '11600.00',
      '11600.00',
    ]);
    expect(sortInvoices(sample, 'total', 'desc').map((i) => i.uuid)).toEqual([
      'u1',
      'u2',
      'u3',
      'u4',
    ]);
  });

  it('empates conservan el orden original en asc y desc', () => {
    const asc = sortInvoices(sample, 'total', 'asc');
    expect(asc.slice(2).map((i) => i.uuid)).toEqual(['u1', 'u2']);
    const desc = sortInvoices(sample, 'total', 'desc');
    expect(desc.slice(0, 2).map((i) => i.uuid)).toEqual(['u1', 'u2']);
  });

  it('ordena saldo incluyendo negativos', () => {
    expect(sortInvoices(sample, 'saldo', 'asc').map((i) => i.saldo)).toEqual([
      '-400.00',
      '0.00',
      '800.00',
      '1160.00',
    ]);
  });

  it('ordena por estado, UUID, fecha y parcialidades', () => {
    expect(sortInvoices(sample, 'status', 'asc').map((i) => i.status)).toEqual([
      'EXCEDIDA',
      'PAGADA',
      'PARCIAL',
      'REVISAR',
    ]);
    expect(sortInvoices(sample, 'uuid', 'asc').map((i) => i.uuid)).toEqual([
      'u1',
      'u2',
      'u3',
      'u4',
    ]);
    expect(sortInvoices(sample, 'fecha', 'desc').map((i) => i.uuid)).toEqual([
      'u4',
      'u3',
      'u2',
      'u1',
    ]);
    expect(sortInvoices(sample, 'parcialidades', 'desc').map((i) => i.parcialidades)).toEqual([
      2, 1, 1, 0,
    ]);
  });

  it('no muta el arreglo original', () => {
    const before = sample.map((i) => i.uuid);
    sortInvoices(sample, 'total', 'desc');
    expect(sample.map((i) => i.uuid)).toEqual(before);
  });

  it('valida las claves de ordenamiento permitidas', () => {
    expect(isInvoiceSortKey('total')).toBe(true);
    expect(isInvoiceSortKey('saldo')).toBe(true);
    expect(isInvoiceSortKey('status')).toBe(true);
    expect(isInvoiceSortKey('otra')).toBe(false);
    expect(isInvoiceSortKey('')).toBe(false);
  });

  it('maneja arreglo vacío y montos inválidos sin lanzar error', () => {
    expect(sortInvoices([], 'total', 'asc')).toEqual([]);
    const weird = [makeInv({ uuid: 'x', total: 'n/a' }), makeInv({ uuid: 'y', total: '10.00' })];
    expect(sortInvoices(weird, 'total', 'asc').map((i) => i.uuid)).toEqual(['x', 'y']);
  });

  it('clave de texto desconocida cae a comparación vacía estable', () => {
    const out = sortInvoices(sample, 'otro' as any, 'asc');
    expect(out.map((i) => i.uuid)).toEqual(['u3', 'u1', 'u2', 'u4']);
  });
});
