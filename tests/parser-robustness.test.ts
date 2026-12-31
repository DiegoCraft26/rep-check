import { describe, expect, it } from 'vitest';
import { parseXmlFile } from '../src/engine/parser';
import { processXmlFiles } from '../src/engine/reconcile';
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
    const xml = repXml().replace(/<pago20:DoctoRelacionado[\s\S]*?<\/pago20:DoctoRelacionado>/, '');
    expectError(xml, 'R03:REP_INCOMPLETO', 'DoctoRelacionado');
  });

  it('DoctoRelacionado con campos ausentes los enumera', () => {
    const xml = repXml().replace(/<pago20:DoctoRelacionado[\s\S]*?<\/pago20:DoctoRelacionado>/, '<pago20:DoctoRelacionado Folio="1"/>');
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

describe('robustez del parser: codificación, espacios de nombres y validaciones', () => {
  const stripDecl = (xml: string) => xml.replace(/^<\?xml[^>]*\?>\s*/, '');

  it('acepta BOM y saltos CRLF con declaración XML', () => {
    const xml =
      '\uFEFF<?xml version="1.0" encoding="UTF-8"?>\r\n' +
      stripDecl(invoiceXml()).replace(/\n/g, '\r\n');
    const res = parseXmlFile('bom-crlf.xml', xml);
    expect(res.kind).toBe('invoice');
    if (res.kind !== 'invoice') return;
    expect(res.invoice.uuid).toBe('10001000-0000-4000-8000-000000000001');
  });

  it('acepta namespace por defecto (sin prefijo cfdi/tfd) y prefijos alternos', () => {
    const defaultNs = invoiceXml()
      .replace(/cfdi:/g, '')
      .replace('xmlns:cfdi="http://www.sat.gob.mx/cfd/4"', 'xmlns="http://www.sat.gob.mx/cfd/4"')
      .replace(/tfd:/g, '')
      .replace(/\sxmlns:tfd="[^"]*"/g, '');
    const resDefault = parseXmlFile('default-ns.xml', defaultNs);
    expect(resDefault.kind).toBe('invoice');
    if (resDefault.kind === 'invoice') {
      expect(resDefault.invoice.total).toBe('11600.00');
      expect(resDefault.invoice.metodoPago).toBe('PPD');
    }

    const custom = invoiceXml()
      .replace(/cfdi:/g, 'x:')
      .replace('xmlns:cfdi=', 'xmlns:x=')
      .replace(/tfd:/g, 'q:')
      .replace('xmlns:tfd=', 'xmlns:q=');
    const resCustom = parseXmlFile('custom-prefix.xml', custom);
    expect(resCustom.kind).toBe('invoice');
    if (resCustom.kind === 'invoice') {
      expect(resCustom.invoice.emisorRfc).toBe('AAA010101AAA');
      expect(resCustom.invoice.uuid).toBe('10001000-0000-4000-8000-000000000001');
    }
  });

  it('normaliza UUID en minúsculas del timbre a mayúsculas', () => {
    const withLower = invoiceXml().replace(
      /UUID="([0-9A-F-]+)"/,
      (_m, u) => `UUID="${String(u).toLowerCase()}"`,
    );
    const res = parseXmlFile('uuid-lower.xml', withLower);
    expect(res.kind).toBe('invoice');
    if (res.kind === 'invoice') {
      expect(res.invoice.uuid).toBe('10001000-0000-4000-8000-000000000001');
    }
  });

  it('reporta UUID de timbre inválido como R01:UUID_INVALIDO', () => {
    const xml = invoiceXml().replace(
      'UUID="10001000-0000-4000-8000-000000000001"',
      'UUID="no-es-un-uuid"',
    );
    expectError(xml, 'R01:UUID_INVALIDO', 'UUID');
  });

  it('reporta TipoDeComprobante no soportado (T, N) sin abortar', () => {
    expectError(
      invoiceXml().replace('TipoDeComprobante="I"', 'TipoDeComprobante="T"'),
      'R01:TIPO_NO_SOPORTADO',
      'T',
    );
    expectError(
      invoiceXml().replace('TipoDeComprobante="I"', 'TipoDeComprobante="N"'),
      'R01:TIPO_NO_SOPORTADO',
      'N',
    );
  });

  it('parsea Pagos 2.0 con prefijos alternos y CRLF', () => {
    const customRep = ('\uFEFF<?xml version="1.0" encoding="UTF-8"?>\r\n' +
      stripDecl(repXml()).replace(/\n/g, '\r\n'))
      .replace(/cfdi:/g, 'fx:')
      .replace('xmlns:cfdi=', 'xmlns:fx=')
      .replace(/pago20:/g, 'pg:')
      .replace('xmlns:pago20=', 'xmlns:pg=')
      .replace(/tfd:/g, 'tf:')
      .replace('xmlns:tfd=', 'xmlns:tf=');
    const res = parseXmlFile('rep-alt-prefix.xml', customRep);
    expect(res.kind).toBe('payment');
    if (res.kind !== 'payment') return;
    expect(res.payment.pagos).toHaveLength(1);
    expect(res.payment.pagos[0].doctos[0].idDocumento).toBe(
      '10001000-0000-4000-8000-000000000001',
    );
    expect(res.payment.pagos[0].monto).toBe('11600.00');
  });

  it('rechaza archivos mayores al límite de 5 MB con R01:ARCHIVO_GRANDE', () => {
    const big = 'x'.repeat(5_000_001);
    const res = parseXmlFile('grande.xml', big);
    expect(res.kind).toBe('error');
    if (res.kind === 'error') {
      expect(res.error.code).toBe('R01:ARCHIVO_GRANDE');
      expect(res.error.ruleId).toBe('R01');
    }
    const r = processXmlFiles([{ name: 'grande.xml', text: big }]);
    expect(r.invoices).toHaveLength(0);
    expect(r.fileErrors).toHaveLength(1);
    expect(r.fileErrors[0].code).toBe('R01:ARCHIVO_GRANDE');
    expect(r.summary.errores).toBe(1);
  });

  it('rechaza fechas con formato inválido o fecha de calendario inexistente', () => {
    expectError(
      invoiceXml().replace('Fecha="2026-01-10T10:00:00"', 'Fecha="2026-02-30T10:00:00"'),
      'R01:CAMPOS_FALTANTES',
      'Fecha(formato AAAA-MM-DDThh:mm:ss)',
    );
    expectError(
      invoiceXml().replace('Fecha="2026-01-10T10:00:00"', 'Fecha="10/01/2026"'),
      'R01:CAMPOS_FALTANTES',
      'Fecha(formato AAAA-MM-DDThh:mm:ss)',
    );
    expectError(
      invoiceXml().replace('Fecha="2026-01-10T10:00:00"', 'Fecha="2026-01-10T25:00:00"'),
      'R01:CAMPOS_FALTANTES',
      'Fecha(formato AAAA-MM-DDThh:mm:ss)',
    );
    expectError(
      repXml().replace('FechaPago="2026-01-15T12:00:00"', 'FechaPago="2026-13-01T12:00:00"'),
      'R03:REP_INCOMPLETO',
      'FechaPago(formato AAAA-MM-DDThh:mm:ss)',
    );
    expectError(
      repXml().replace(' Fecha="2026-01-15T12:05:00"', ' Fecha="2026-01-15"'),
      'R01:CAMPOS_FALTANTES',
      'Fecha(formato AAAA-MM-DDThh:mm:ss)',
    );
    // Fecha válida con año bisiesto y fin de año se acepta
    expect(
      parseXmlFile('ok.xml', invoiceXml().replace('Fecha="2026-01-10T10:00:00"', 'Fecha="2024-02-29T23:59:59"')).kind,
    ).toBe('invoice');
  });
});
