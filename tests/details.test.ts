import { describe, expect, it } from 'vitest';
import { getInvoiceDetails } from '../src/engine/details';
import { processXmlFiles } from '../src/engine/reconcile';
import { readCaseInputs } from './helpers';

const UUID_CASE03 = '10003000-0000-4000-8000-000000000001';
const UUID_CASE05 = '10005000-0000-4000-8000-000000000001';
const UUID_CASE14 = '10014000-0000-4000-8000-000000000001';
const UUID_CASE15 = '10015000-0000-4000-8000-000000000001';

describe('detalle por factura (getInvoiceDetails)', () => {
  it('factura con dos parcialidades: devuelve los dos pagos en orden y sin alertas', () => {
    const result = processXmlFiles(readCaseInputs('03-parcialidades-completas'));
    const detail = getInvoiceDetails(result, UUID_CASE03);
    expect(detail.pagos).toHaveLength(2);
    expect(detail.pagos.map((p) => p.numParcialidad)).toEqual([1, 2]);
    expect(detail.pagos[0].pagado).toBe('5000.00');
    expect(detail.pagos[1].pagado).toBe('6600.00');
    expect(detail.alerts).toHaveLength(0);
    expect(detail.ncUuids).toHaveLength(0);
  });

  it('factura SIN_REP: sin pagos y con alerta R02:SIN_REP', () => {
    const result = processXmlFiles(readCaseInputs('05-sin-rep'));
    const detail = getInvoiceDetails(result, UUID_CASE05);
    expect(detail.pagos).toHaveLength(0);
    expect(detail.alerts.map((a) => a.code)).toEqual(['R02:SIN_REP']);
  });

  it('factura con fecha de pago anterior: incluye la alerta R11', () => {
    const result = processXmlFiles(readCaseInputs('14-fecha-pago-anterior'));
    const detail = getInvoiceDetails(result, UUID_CASE14);
    expect(detail.pagos).toHaveLength(1);
    expect(detail.alerts.map((a) => a.code)).toContain('R11:FECHA_PAGO_ANTERIOR');
  });

  it('factura con nota de crédito: incluye ncUuids y alerta R12', () => {
    const result = processXmlFiles(readCaseInputs('15-nota-credito'));
    const detail = getInvoiceDetails(result, UUID_CASE15);
    expect(detail.ncUuids).toEqual(['30015000-0000-4000-8000-000000000001']);
    expect(detail.alerts.map((a) => a.code)).toContain('R12:NOTA_CREDITO_RELACIONADA');
  });

  it('factura con nota de crédito incluye notasCredito con serie, folio, total, moneda y UUID', () => {
    const result = processXmlFiles(readCaseInputs('15-nota-credito'));
    const detail = getInvoiceDetails(result, UUID_CASE15);
    expect(detail.notasCredito).toHaveLength(1);
    const nc = detail.notasCredito[0];
    expect(nc.serie).toBe('NC');
    expect(nc.folio).toBe('501');
    expect(nc.fecha).toBe('2026-01-10T10:00:00');
    expect(nc.total).toBe('1160.00');
    expect(nc.moneda).toBe('MXN');
    expect(nc.uuid).toBe('30015000-0000-4000-8000-000000000001');
    expect(nc.emisorRfc).toBe('AAA010101AAA');
    expect(nc.receptorRfc).toBe('BBB010101BBB');
    expect(nc.file).toContain('nota_credito');
  });

  it('un egreso sin relación no aparece como nota de crédito de la factura', () => {
    const result = processXmlFiles(readCaseInputs('29-egreso-sin-relacion'));
    const detail = getInvoiceDetails(result, '10029000-0000-4000-8000-000000000001');
    expect(detail.notasCredito).toEqual([]);
    expect(detail.ncUuids).toEqual([]);
    expect(detail.alerts.some((a) => a.code === 'R12:NOTA_CREDITO_SIN_RELACION')).toBe(false);
  });

  it('varias notas de crédito relacionadas se ordenan por fecha y archivo', () => {
    const result = processXmlFiles(readCaseInputs('15-nota-credito'));
    const baseNc = result.egresos[0];
    const result2 = {
      ...result,
      egresos: [
        ...result.egresos,
        { ...baseNc, uuid: '30015998-0000-4000-8000-000000000001', folio: '502', fecha: '2026-01-05T10:00:00', file: 'nota_credito_2.xml' },
        { ...baseNc, uuid: '30015999-0000-4000-8000-000000000001', folio: '503', fecha: '2026-01-15T10:00:00', file: 'nota_credito_3.xml' },
      ],
      invoices: result.invoices.map((inv) => ({
        ...inv,
        ncUuids: [
          ...inv.ncUuids,
          '30015998-0000-4000-8000-000000000001',
          '30015999-0000-4000-8000-000000000001',
        ],
      })),
    };
    const detail = getInvoiceDetails(result2, UUID_CASE15);
    expect(detail.notasCredito.map((n) => n.folio)).toEqual(['502', '501', '503']);
  });

  it('UUID inexistente devuelve detalle vacío sin lanzar error', () => {
    const result = processXmlFiles(readCaseInputs('01-pagada-total'));
    const detail = getInvoiceDetails(result, 'ffffffff-ffff-4fff-8fff-ffffffffffff');
    expect(detail.pagos).toEqual([]);
    expect(detail.alerts).toEqual([]);
    expect(detail.ncUuids).toEqual([]);
  });

  it('REP que paga varias facturas reparte los pagos solo en la factura correspondiente', () => {
    const result = processXmlFiles(readCaseInputs('07-rep-multi-factura'));
    const d1 = getInvoiceDetails(result, '10007000-0000-4000-8000-000000000001');
    const d2 = getInvoiceDetails(result, '10007000-0000-4000-8000-000000000002');
    expect(d1.pagos).toHaveLength(1);
    expect(d1.pagos[0].pagado).toBe('11600.00');
    expect(d2.pagos).toHaveLength(1);
    expect(d2.pagos[0].pagado).toBe('5800.00');
    expect(d2.pagos[0].montoPago).toBe('40600.00');
  });
});
