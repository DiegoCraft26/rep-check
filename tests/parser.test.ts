import { describe, expect, it } from 'vitest';
import { parseXmlFile } from '../src/engine/parser';
import { processXmlFiles } from '../src/engine/reconcile';
import { readFixtureFile } from './helpers';

describe('parser CFDI 4.0 y Pagos 2.0', () => {
  it('lee una factura CFDI 4.0 PPD completa', () => {
    const res = parseXmlFile(
      'factura.xml',
      readFixtureFile('01-pagada-total', 'factura.xml'),
    );
    expect(res.kind).toBe('invoice');
    if (res.kind !== 'invoice') return;
    expect(res.invoice.version).toBe('4.0');
    expect(res.invoice.tipo).toBe('I');
    expect(res.invoice.metodoPago).toBe('PPD');
    expect(res.invoice.uuid).toBe('10001000-0000-4000-8000-000000000001');
    expect(res.invoice.total).toBe('11600.00');
    expect(res.invoice.moneda).toBe('MXN');
    expect(res.invoice.emisorRfc).toBe('AAA010101AAA');
    expect(res.invoice.receptorRfc).toBe('BBB010101BBB');
  });

  it('lee un Complemento de Pago Pagos 2.0 con su docto relacionado', () => {
    const res = parseXmlFile('rep.xml', readFixtureFile('01-pagada-total', 'rep.xml'));
    expect(res.kind).toBe('payment');
    if (res.kind !== 'payment') return;
    expect(res.payment.pagos).toHaveLength(1);
    expect(res.payment.montoTotalPagos).toBe('11600.00');
    const docto = res.payment.pagos[0].doctos[0];
    expect(docto.idDocumento).toBe('10001000-0000-4000-8000-000000000001');
    expect(docto.numParcialidad).toBe(1);
    expect(docto.impPagado).toBe('11600.00');
  });

  it('lee un REP con dos nodos Pago (multi-pago)', () => {
    const res = parseXmlFile(
      'rep.xml',
      readFixtureFile('20-rep-multi-pago', 'rep.xml'),
    );
    expect(res.kind).toBe('payment');
    if (res.kind !== 'payment') return;
    expect(res.payment.pagos).toHaveLength(2);
    expect(res.payment.montoTotalPagos).toBe('17400.00');
    expect(res.payment.pagos[0].doctos[0].idDocumento).toContain('000000000001');
    expect(res.payment.pagos[1].doctos[0].idDocumento).toContain('000000000002');
  });

  it('XML mal formado devuelve error R01:XML_INVALIDO sin lanzar excepción', () => {
    const res = parseXmlFile('roto.xml', readFixtureFile('16-xml-roto', 'roto.xml'));
    expect(res.kind).toBe('error');
    if (res.kind !== 'error') return;
    expect(res.error.code).toBe('R01:XML_INVALIDO');
    expect(res.error.ruleId).toBe('R01');
  });

  it('CFDI versión 3.3 se rechaza con R01:VERSION_NO_SOPORTADA', () => {
    const res = parseXmlFile(
      'factura.xml',
      readFixtureFile('18-version-3-3', 'factura.xml'),
    );
    expect(res.kind).toBe('error');
    if (res.kind !== 'error') return;
    expect(res.error.code).toBe('R01:VERSION_NO_SOPORTADA');
  });

  it('factura sin TimbreFiscalDigital se reporta con R01:SIN_TIMBRE', () => {
    const res = parseXmlFile(
      'factura.xml',
      readFixtureFile('17-sin-timbre', 'factura.xml'),
    );
    expect(res.kind).toBe('error');
    if (res.kind !== 'error') return;
    expect(res.error.code).toBe('R01:SIN_TIMBRE');
  });

  it('factura sin campos obligatorios se reporta con R01:CAMPOS_FALTANTES', () => {
    const res = parseXmlFile(
      'factura.xml',
      readFixtureFile('24-campos-faltantes', 'factura.xml'),
    );
    expect(res.kind).toBe('error');
    if (res.kind !== 'error') return;
    expect(res.error.code).toBe('R01:CAMPOS_FALTANTES');
    expect(res.error.message).toContain('Receptor.Rfc');
    expect(res.error.message).toContain('Total');
  });

  it('XML con raíz que no es Comprobante se reporta con R01:XML_INVALIDO', () => {
    const res = parseXmlFile('invalido.xml', readFixtureFile('30-xml-invalido', 'invalido.xml'));
    expect(res.kind).toBe('error');
    if (res.kind !== 'error') return;
    expect(res.error.code).toBe('R01:XML_INVALIDO');
  });

  it('REP con complemento Pagos 1.0 se rechaza con R03:VERSION_PAGOS', () => {
    const res = parseXmlFile('rep.xml', readFixtureFile('23-rep-version-1', 'rep.xml'));
    expect(res.kind).toBe('error');
    if (res.kind !== 'error') return;
    expect(res.error.code).toBe('R03:VERSION_PAGOS');
  });

  it('CFDI tipo P sin complemento Pagos se reporta con R03:SIN_COMPLEMENTO_PAGOS', () => {
    const xml = readFixtureFile('01-pagada-total', 'rep.xml').replace(
      /<pago20:Pagos[\s\S]*?<\/pago20:Pagos>/,
      '',
    );
    const res = parseXmlFile('rep_sin_pagos.xml', xml);
    expect(res.kind).toBe('error');
    if (res.kind !== 'error') return;
    expect(res.error.code).toBe('R03:SIN_COMPLEMENTO_PAGOS');
  });

  it('REP sin DoctoRelacionado se reporta con R03:REP_INCOMPLETO', () => {
    const xml = readFixtureFile('01-pagada-total', 'rep.xml').replace(
      /<pago20:DoctoRelacionado[\s\S]*?<\/pago20:DoctoRelacionado>/,
      '',
    );
    const res = parseXmlFile('rep_incompleto.xml', xml);
    expect(res.kind).toBe('error');
    if (res.kind !== 'error') return;
    expect(res.error.code).toBe('R03:REP_INCOMPLETO');
  });

  it('lee UUID relacionados de un CFDI Egreso (nota de crédito)', () => {
    const res = parseXmlFile(
      'nota_credito.xml',
      readFixtureFile('15-nota-credito', 'nota_credito.xml'),
    );
    expect(res.kind).toBe('invoice');
    if (res.kind !== 'invoice') return;
    expect(res.invoice.tipo).toBe('E');
    expect(res.invoice.relatedUuids).toEqual(['10015000-0000-4000-8000-000000000001']);
  });

  it('archivo vacío se reporta como R01:XML_INVALIDO', () => {
    const res = parseXmlFile('vacio.xml', '   ');
    expect(res.kind).toBe('error');
    if (res.kind !== 'error') return;
    expect(res.error.code).toBe('R01:XML_INVALIDO');
  });

  it('archivo mayor al límite se reporta como R01:ARCHIVO_GRANDE', () => {
    const res = parseXmlFile('grande.xml', 'x'.repeat(5_000_001));
    expect(res.kind).toBe('error');
    if (res.kind !== 'error') return;
    expect(res.error.code).toBe('R01:ARCHIVO_GRANDE');
  });

  it('tolera prefijos de espacio de nombres arbitrarios', () => {
    const xml = readFixtureFile('01-pagada-total', 'factura.xml')
      .replaceAll('cfdi:', 'x:')
      .replace('xmlns:cfdi=', 'xmlns:x=');
    const res = parseXmlFile('factura_prefijo.xml', xml);
    expect(res.kind).toBe('invoice');
    if (res.kind !== 'invoice') return;
    expect(res.invoice.uuid).toBe('10001000-0000-4000-8000-000000000001');
  });

  it('ignora archivos que no son .xml sin generar ruido', () => {
    const result = processXmlFiles([
      { name: 'leeme.txt', text: 'no es xml' },
      { name: 'factura.xml', text: readFixtureFile('01-pagada-total', 'factura.xml') },
      { name: 'rep.xml', text: readFixtureFile('01-pagada-total', 'rep.xml') },
    ]);
    expect(result.filesProcessed).toBe(2);
    expect(result.filesIgnored).toBe(1);
    expect(result.invoices).toHaveLength(1);
    expect(result.alerts).toHaveLength(0);
  });
});
