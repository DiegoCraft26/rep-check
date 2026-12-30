import { describe, expect, it } from 'vitest';
import { parseXmlFile } from '../src/engine/parser';
import { readFixtureFile } from './helpers';

const invoiceXml = () => readFixtureFile('01-pagada-total', 'factura.xml');
const repXml = () => readFixtureFile('01-pagada-total', 'rep.xml');

function expectError(xml: string, code: string, messagePart?: string) {
  const res = parseXmlFile('test.xml', xml);
  expect(res.kind, `se esperaba error ${code}`).toBe('error');
  if (res.kind !== 'error') return;
  expect(res.error.code).toBe(code);
  expect(res.error.ruleId).toBe(code.split(':')[0]);
  if (messagePart) expect(res.error.message).toContain(messagePart);
}

describe('robustez del parser: campos ausentes e inválidos', () => {
  it('entrada no string o solo BOM/espacios se reporta sin lanzar', () => {
    const resNull = parseXmlFile('x.xml', null as any);
    expect(resNull.kind).toBe('error');
    if (resNull.kind === 'error') expect(resNull.error.code).toBe('R01:XML_INVALIDO');
    expectError('\uFEFF   \n\t', 'R01:XML_INVALIDO', 'Archivo vacío');
  });

  it('factura sin atributo Version en Comprobante', () => {
    const xml = invoiceXml().replace(' Version="4.0"', '');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'Version');
  });

  it('factura sin atributo TipoDeComprobante', () => {
    const xml = invoiceXml().replace(' TipoDeComprobante="I"', '');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'TipoDeComprobante');
  });

  it('factura con campos obligatorios ausentes los enumera todos', () => {
    let xml = invoiceXml();
    xml = xml.replace(' Fecha="2026-01-10T10:00:00"', '');
    xml = xml.replace(' Moneda="MXN"', '');
    xml = xml.replace(' SubTotal="10000.00"', '');
    xml = xml.replace(' Total="11600.00"', '');
    xml = xml.replace(' MetodoPago="PPD"', '');
    xml = xml.replace(' Rfc="AAA010101AAA" Nombre="EMPRESA EMISORA SIN DATOS REALES SA DE CV"', '');
    xml = xml.replace(' Rfc="BBB010101BBB" Nombre="CLIENTE RECEPTOR SIN DATOS REALES SA DE CV"', '');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'Fecha');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'Moneda');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'SubTotal');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'Total');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'Emisor.Rfc');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'Emisor.Nombre');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'Receptor.Rfc');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'Receptor.Nombre');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'MetodoPago');
  });

  it('factura con SubTotal, Total, IVA o TipoCambio no numéricos', () => {
    expectError(
      invoiceXml().replace(' SubTotal="10000.00"', ' SubTotal="mil"'),
      'R01:CAMPOS_FALTANTES',
      'SubTotal(numérico)',
    );
    expectError(
      invoiceXml().replace(' Total="11600.00"', ' Total="mucho"'),
      'R01:CAMPOS_FALTANTES',
      'Total(numérico)',
    );
    expectError(
      invoiceXml().replace(' TotalImpuestosTrasladados="1600.00"', ' TotalImpuestosTrasladados="x"'),
      'R01:CAMPOS_FALTANTES',
      'TotalImpuestosTrasladados(numérico)',
    );
    expectError(
      invoiceXml().replace(' Moneda="MXN"', ' Moneda="USD" TipoCambio="abc"'),
      'R01:CAMPOS_FALTANTES',
      'TipoCambio(numérico)',
    );
  });

  it('factura con entidades XML, CDATA y comentarios se interpreta bien', () => {
    const xml = invoiceXml()
      .replace('EMPRESA EMISORA SIN DATOS REALES SA DE CV', 'EMPRESA &amp; CIA &lt;SA&gt;')
      .replace('<cfdi:Conceptos>', '<!-- comentario --><cfdi:Conceptos><cfdi:Concepto ClaveProdServ="01010101" Cantidad="1" ClaveUnidad="E48" Descripcion=""><![CDATA[texto <raro> & libre]]></cfdi:Concepto>');
    const res = parseXmlFile('entidades.xml', xml);
    expect(res.kind).toBe('invoice');
    if (res.kind !== 'invoice') return;
    expect(res.invoice.emisorNombre).toBe('EMPRESA & CIA <SA>');
  });

  it('XML con atributo duplicado o documento con texto plano se reporta como inválido', () => {
    expectError(
      invoiceXml().replace('<cfdi:Emisor ', '<cfdi:Emisor Rfc="XXX" '),
      'R01:XML_INVALIDO',
    );
    expectError('esto no es xml', 'R01:XML_INVALIDO');
    expectError('<?xml version="1.0"?><foo>bar</foo>', 'R01:XML_INVALIDO');
  });

  it('Relacionados múltiples: conserva UUID válidos en mayúsculas y omite vacíos', () => {
    const bloques =
      '<cfdi:CfdiRelacionados TipoRelacion="01"><cfdi:CfdiRelacionado UUID="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"/><cfdi:CfdiRelacionado/></cfdi:CfdiRelacionados>' +
      '<cfdi:CfdiRelacionados TipoRelacion="04"><cfdi:CfdiRelacionado UUID="11111111-2222-4333-8444-555555555555"/></cfdi:CfdiRelacionados>';
    const xml = invoiceXml().replace(
      '<cfdi:Emisor ',
      bloques + '<cfdi:Emisor ',
    );
    const res = parseXmlFile('rel.xml', xml);
    expect(res.kind).toBe('invoice');
    if (res.kind !== 'invoice') return;
    expect(res.invoice.relatedUuids).toEqual([
      'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE',
      '11111111-2222-4333-8444-555555555555',
    ]);
  });
});

describe('robustez del parser: pagos y doctos', () => {
  it('REP sin campos del Comprobante se reporta con CAMPOS_FALTANTES', () => {
    let xml = repXml();
    xml = xml.replace(' Fecha="2026-01-15T12:05:00"', '');
    xml = xml.replace(' Moneda="XXX"', '');
    xml = xml.replace(' Total="0"', '');
    xml = xml.replace(' Rfc="BBB010101BBB" Nombre="CLIENTE RECEPTOR SIN DATOS REALES SA DE CV"', '');
    xml = xml.replace(' Rfc="AAA010101AAA" Nombre="EMPRESA EMISORA SIN DATOS REALES SA DE CV"', '');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'Fecha');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'Total');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'Emisor.Rfc');
    expectError(xml, 'R01:CAMPOS_FALTANTES', 'Receptor.Rfc');
    expectError(
      repXml().replace(' SubTotal="0"', ' SubTotal="abc"'),
      'R01:CAMPOS_FALTANTES',
      'SubTotal(numérico)',
    );
    expectError(
      repXml().replace(' Total="0"', ' Total="abc"'),
      'R01:CAMPOS_FALTANTES',
      'Total(numérico)',
    );
  });

  it('complemento Pagos sin Version o con Totales vacío/numérico inválido', () => {
    expectError(
      repXml().replace(' Version="2.0"', ''),
      'R03:VERSION_PAGOS',
      '(vacía)',
    );
    expectError(
      repXml().replace('MontoTotalPagos="11600.00"', ''),
      'R03:REP_INCOMPLETO',
      'Totales.MontoTotalPagos vacío',
    );
    expectError(
      repXml().replace('MontoTotalPagos="11600.00"', 'MontoTotalPagos="abc"'),
      'R03:REP_INCOMPLETO',
      'Totales.MontoTotalPagos(numérico)',
    );
  });

  it('complemento Pagos sin nodos Pago se reporta como REP_INCOMPLETO', () => {
    const xml = repXml().replace(
      /<pago20:Pago\s[\s\S]*?<\/pago20:Pago>/,
      '',
    );
    expectError(xml, 'R03:REP_INCOMPLETO', 'sin nodos Pago');
  });

  it.each([
    [' FechaPago="2026-01-15T12:00:00"', '', 'FechaPago'],
    [' FormaDePagoP="03"', '', 'FormaDePagoP'],
    [' MonedaP="MXN"', '', 'MonedaP'],
    [' Monto="11600.00"', '', 'Monto'],
    [' Monto="11600.00"', ' Monto="abc"', 'Monto(numérico)'],
    [' TipoCambioP="1"', ' TipoCambioP="abc"', 'TipoCambioP(numérico)'],
  ])('nodo Pago con atributo inválido/ausente (%s → %s)', (from, to, expected) => {
    const xml = repXml().replace(from, to);
    expectError(xml, 'R03:REP_INCOMPLETO', expected);
  });

  it('Pago sin DoctoRelacionado se reporta como REP_INCOMPLETO', () => {
    const xml = repXml().replace(/<pago20:DoctoRelacionado[\s\S]*?\/>/, '');
    expectError(xml, 'R03:REP_INCOMPLETO', 'DoctoRelacionado');
  });

  it('DoctoRelacionado con campos ausentes los enumera', () => {
    const xml = repXml().replace(/<pago20:DoctoRelacionado[\s\S]*?\/>/, '<pago20:DoctoRelacionado Folio="1"/>');
    const res = parseXmlFile('rep.xml', xml);
    expect(res.kind).toBe('error');
    if (res.kind !== 'error') return;
    expect(res.error.code).toBe('R03:REP_INCOMPLETO');
    for (const part of [
      'IdDocumento',
      'MonedaDR',
      'EquivalenciaDR',
      'NumParcialidad',
      'ImpSaldoAnt',
      'ImpPagado',
      'ImpSaldoInsoluto',
    ]) {
      expect(res.error.message).toContain(part);
    }
  });

  it('DoctoRelacionado con IdDocumento no UUID, numéricos inválidos o parcialidad inválida', () => {
    expectError(
      repXml().replace(/IdDocumento="[^"]+"/, 'IdDocumento="no-uuid"'),
      'R03:REP_INCOMPLETO',
      'IdDocumento(UUID inválido)',
    );
    expectError(
      repXml().replace('ImpSaldoAnt="11600.00"', 'ImpSaldoAnt="x"'),
      'R03:REP_INCOMPLETO',
      'ImpSaldoAnt(numérico)',
    );
    expectError(
      repXml().replace('ImpPagado="11600.00"', 'ImpPagado="x"'),
      'R03:REP_INCOMPLETO',
      'ImpPagado(numérico)',
    );
    expectError(
      repXml().replace('ImpSaldoInsoluto="0.00"', 'ImpSaldoInsoluto="x"'),
      'R03:REP_INCOMPLETO',
      'ImpSaldoInsoluto(numérico)',
    );
    expectError(
      repXml().replace('EquivalenciaDR="1"', 'EquivalenciaDR="x"'),
      'R03:REP_INCOMPLETO',
      'EquivalenciaDR(numérico)',
    );
    expectError(
      repXml().replace('NumParcialidad="1"', 'NumParcialidad="1.5"'),
      'R03:REP_INCOMPLETO',
      'NumParcialidad(entero >= 1)',
    );
  });

  it('nodo Pago vacío se reporta sin lanzar', () => {
    const xml = repXml().replace(/<pago20:Pago\s[\s\S]*?<\/pago20:Pago>/, '<pago20:Pago/>');
    expectError(xml, 'R03:REP_INCOMPLETO', 'Pago vacío');
  });

  it('varios nodos Complemento: encuentra Timbre y Pagos en complementos separados', () => {
    const rep = repXml();
    const timbreMatch = rep.match(/<tfd:TimbreFiscalDigital[\s\S]*?\/>/);
    expect(timbreMatch).not.toBeNull();
    const sinTimbre = rep.replace(timbreMatch![0], '');
    const separado = sinTimbre.replace(
      '</cfdi:Complemento>',
      `</cfdi:Complemento><cfdi:Complemento>${timbreMatch![0]}</cfdi:Complemento>`,
    );
    const res = parseXmlFile('rep_dos_complementos.xml', separado);
    expect(res.kind).toBe('payment');
  });
});
