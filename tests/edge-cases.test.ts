import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { parseXmlFile } from '../src/engine/parser';
import { processXmlFiles } from '../src/engine/reconcile';
import {
  SHEET_NAMES,
  buildSheets,
  exportWorkbookBuffer,
  sanitizeCellText,
} from '../src/engine/exportExcel';
import { readCaseInputs, readFixtureFile } from './helpers';

const factura01 = () => readFixtureFile('01-pagada-total', 'factura.xml');
const rep01 = () => readFixtureFile('01-pagada-total', 'rep.xml');

describe('casos límite del parser y del motor', () => {
  it('REP sin nodo Totales se procesa y marca R10:TOTALES_INCONSISTENTES', () => {
    const rep = rep01().replace(/<pago20:Totales[^>]*\/>/, '');
    const parsed = parseXmlFile('rep.xml', rep);
    expect(parsed.kind).toBe('payment');
    const r = processXmlFiles([
      { name: 'factura.xml', text: factura01() },
      { name: 'rep.xml', text: rep },
    ]);
    expect(r.alerts.map((a) => a.code)).toContain('R10:TOTALES_INCONSISTENTES');
    expect(r.invoices[0].status).toBe('REVISAR');
  });

  it('REP sin FormaDePagoP se reporta como R03:REP_INCOMPLETO', () => {
    const rep = rep01().replace(' FormaDePagoP="03"', '');
    const parsed = parseXmlFile('rep.xml', rep);
    expect(parsed.kind).toBe('error');
    if (parsed.kind !== 'error') return;
    expect(parsed.error.code).toBe('R03:REP_INCOMPLETO');
    const r = processXmlFiles([
      { name: 'factura.xml', text: factura01() },
      { name: 'rep.xml', text: rep },
    ]);
    expect(r.invoices[0].status).toBe('SIN_REP');
    expect(r.alerts.map((a) => a.code)).toContain('R03:REP_INCOMPLETO');
  });

  it('REP con NumParcialidad=0 se reporta como R03:REP_INCOMPLETO', () => {
    const rep = rep01().replace('NumParcialidad="1"', 'NumParcialidad="0"');
    const parsed = parseXmlFile('rep.xml', rep);
    expect(parsed.kind).toBe('error');
    if (parsed.kind !== 'error') return;
    expect(parsed.error.code).toBe('R03:REP_INCOMPLETO');
    expect(parsed.error.message).toContain('NumParcialidad');
  });

  it('REP con ImpPagado no numérico se reporta como R03:REP_INCOMPLETO', () => {
    const rep = rep01().replace('ImpPagado="11600.00"', 'ImpPagado="abc"');
    const parsed = parseXmlFile('rep.xml', rep);
    expect(parsed.kind).toBe('error');
    if (parsed.kind !== 'error') return;
    expect(parsed.error.code).toBe('R03:REP_INCOMPLETO');
    expect(parsed.error.message).toContain('ImpPagado(numérico)');
  });

  it('Timbre con UUID inválido se reporta como R01:UUID_INVALIDO', () => {
    const xml = factura01().replace(/UUID="[^"]+"/, 'UUID="no-es-un-uuid"');
    const parsed = parseXmlFile('factura.xml', xml);
    expect(parsed.kind).toBe('error');
    if (parsed.kind !== 'error') return;
    expect(parsed.error.code).toBe('R01:UUID_INVALIDO');
  });

  it('XML con BOM y espacios iniciales se procesa correctamente', () => {
    const xml = `\uFEFF  \n\t${factura01()}`;
    const parsed = parseXmlFile('factura.xml', xml);
    expect(parsed.kind).toBe('invoice');
  });

  it('XML con solo declaración se reporta como R01:XML_INVALIDO', () => {
    const parsed = parseXmlFile('declaracion.xml', '<?xml version="1.0" encoding="UTF-8"?>');
    expect(parsed.kind).toBe('error');
    if (parsed.kind !== 'error') return;
    expect(parsed.error.code).toBe('R01:XML_INVALIDO');
  });

  it('DOCTYPE con entidad externa no expande archivos locales', () => {
    const xml = `<?xml version="1.0"?>
<!DOCTYPE cfdi:Comprobante [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
${factura01()
      .replace(/^<\?xml[^>]*\?>\s*/, '')
      .replace(EMISOR_NOMBRE_RE, 'Nombre="&xxe;"')}`;
    const parsed = parseXmlFile('factura_xxe.xml', xml);
    const serialized = JSON.stringify(parsed);
    expect(serialized).not.toContain('root:x:0:0');
    expect(serialized).not.toContain('/bin/bash');
  });

  it('R10: la conversión SAT divide ImpPagado / EquivalenciaDR cuando las monedas difieren', () => {
    const factura = readFixtureFile('25-moneda-usd-pago-mxn', 'factura.xml');
    const repOk = readFixtureFile('25-moneda-usd-pago-mxn', 'rep.xml');
    const ok = processXmlFiles([
      { name: 'factura.xml', text: factura },
      { name: 'rep.xml', text: repOk },
    ]);
    expect(ok.alerts).toHaveLength(0);
    expect(ok.invoices[0].status).toBe('PAGADA');

    // Con la dirección equivocada (multiplicar 17.5) el REP queda inconsistente.
    const repMal = repOk.replace('EquivalenciaDR="0.0571428571"', 'EquivalenciaDR="17.5"');
    const mal = processXmlFiles([
      { name: 'factura.xml', text: factura },
      { name: 'rep.xml', text: repMal },
    ]);
    expect(mal.alerts.map((a) => a.code)).toContain('R10:MONTO_SIN_APLICAR');
    expect(mal.invoices[0].status).toBe('REVISAR');

    // Un Monto por debajo del límite inferior de la guía SAT (17499.91) también se detecta.
    const repTol = repOk.replace('Monto="17500.00"', 'Monto="17499.80"');
    const tol = processXmlFiles([
      { name: 'factura.xml', text: factura },
      { name: 'rep.xml', text: repTol },
    ]);
    expect(tol.alerts.map((a) => a.code)).toContain('R10:TOTALES_INCONSISTENTES');
  });

  it('R09: EquivalenciaDR distinta de 1 con MonedaDR = MonedaP marca EQUIVALENCIA_INVALIDA', () => {
    const rep = rep01().replace('EquivalenciaDR="1"', 'EquivalenciaDR="17.5"');
    const r = processXmlFiles([
      { name: 'factura.xml', text: factura01() },
      { name: 'rep.xml', text: rep },
    ]);
    expect(r.alerts.map((a) => a.code)).toContain('R09:EQUIVALENCIA_INVALIDA');
    expect(r.invoices[0].status).toBe('REVISAR');
  });

  it('EquivalenciaDR cero o negativa se rechaza como R03:REP_INCOMPLETO', () => {
    for (const valor of ['0', '-1']) {
      const rep = rep01().replace('EquivalenciaDR="1"', `EquivalenciaDR="${valor}"`);
      const parsed = parseXmlFile('rep.xml', rep);
      expect(parsed.kind).toBe('error');
      if (parsed.kind !== 'error') continue;
      expect(parsed.error.code).toBe('R03:REP_INCOMPLETO');
      expect(parsed.error.message).toContain('EquivalenciaDR(> 0)');
    }
  });

  it('R09: TipoCambioP cero en pago extranjero marca TIPOCAMBIO_INVALIDO', () => {
    const factura = readFixtureFile('12-moneda-usd-ok', 'factura.xml');
    const rep = readFixtureFile('12-moneda-usd-ok', 'rep.xml').replace(
      'TipoCambioP="17.5"',
      'TipoCambioP="0"',
    );
    const r = processXmlFiles([
      { name: 'factura.xml', text: factura },
      { name: 'rep.xml', text: rep },
    ]);
    expect(r.alerts.map((a) => a.code)).toContain('R09:TIPOCAMBIO_INVALIDO');
    expect(r.invoices[0].status).toBe('REVISAR');
  });

  it('R07: NumParcialidad que salta de 1 a 3 se reporta como PARCIALIDAD_ORDEN', () => {
    const inputs = readCaseInputs('03-parcialidades-completas').map((f) => ({ ...f }));
    const rep2 = inputs.find((f) => f.name === 'rep_2.xml')!;
    rep2.text = rep2.text.replace('NumParcialidad="2"', 'NumParcialidad="3"');
    const r = processXmlFiles(inputs);
    expect(r.alerts.map((a) => a.code)).toContain('R07:PARCIALIDAD_ORDEN');
    expect(r.invoices[0].status).toBe('REVISAR');
  });

  it('R12: dos notas de crédito relacionadas conservan ambos UUID y generan dos avisos', () => {
    const inputs = readCaseInputs('15-nota-credito').map((f) => ({ ...f }));
    const nc = inputs.find((f) => f.name === 'nota_credito.xml')!;
    const secondNc = nc.text.replace(
      /UUID="30015000-0000-4000-8000-000000000001"/,
      'UUID="30015999-0000-4000-8000-000000000001"',
    );
    inputs.push({ name: 'nota_credito_2.xml', text: secondNc });
    const r = processXmlFiles(inputs);
    expect(r.invoices[0].ncUuids).toHaveLength(2);
    const r12 = r.alerts.filter((a) => a.code === 'R12:NOTA_CREDITO_RELACIONADA');
    expect(r12).toHaveLength(2);
    expect(r.invoices[0].status).toBe('REVISAR');
  });

  it('CFDI Egreso duplicado conserva uno y emite aviso R01:UUID_DUPLICADO', () => {
    const inputs = readCaseInputs('15-nota-credito');
    const nc = inputs.find((f) => f.name === 'nota_credito.xml')!;
    const r = processXmlFiles([...inputs, { name: 'nota_credito_copia.xml', text: nc.text }]);
    expect(r.egresos).toHaveLength(1);
    expect(r.alerts.map((a) => a.code)).toContain('R01:UUID_DUPLICADO');
  });

  it('parsea tipo de comprobante distinto de I/E/P como error no soportado', () => {
    const xml = factura01().replace('TipoDeComprobante="I"', 'TipoDeComprobante="N"');
    const parsed = parseXmlFile('nomina.xml', xml);
    expect(parsed.kind).toBe('error');
    if (parsed.kind !== 'error') return;
    expect(parsed.error.code).toBe('R01:TIPO_NO_SOPORTADO');
  });

  it('exportación con lote vacío genera 3 hojas con ceros sin fallar', async () => {
    const empty = processXmlFiles([]);
    const bytes = await exportWorkbookBuffer(empty);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes as any);
    expect(wb.worksheets.map((w) => w.name)).toEqual([...SHEET_NAMES]);
    const sheet = wb.getWorksheet(SHEET_NAMES[0])!;
    let foundTotal = false;
    sheet.eachRow((row) => {
      if (row.getCell(1).value === 'TOTAL (MXN)') {
        foundTotal = true;
        expect(row.getCell(10).value).toBe(0);
        expect(row.getCell(11).value).toBe(0);
        expect(row.getCell(12).value).toBe(0);
      }
    });
    expect(foundTotal).toBe(true);
    const alertsSheet = wb.getWorksheet(SHEET_NAMES[2])!;
    let totalText = '';
    alertsSheet.eachRow((row) => {
      if (row.getCell(1).value === 'TOTAL ALERTAS') totalText = String(row.getCell(7).value);
    });
    expect(totalText).toContain('0 alerta(s)');
  });

  it('exportación con solo factura PUE (sin REP) mantiene totales consistentes', async () => {
    const result = processXmlFiles(readCaseInputs('06-pue'));
    const sheets = buildSheets(result);
    expect(sheets.map((s) => s.name)).toEqual([...SHEET_NAMES]);
    const bytes = await exportWorkbookBuffer(result);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes as any);
    const sheet = wb.getWorksheet(SHEET_NAMES[0])!;
    let totalRow: ExcelJS.Row | null = null;
    let facturadoResumen = 0;
    sheet.eachRow((row) => {
      if (row.getCell(1).value === 'TOTAL (MXN)') totalRow = row;
      if (row.getCell(1).value === 'Total facturado (MXN)') {
        facturadoResumen = Number(row.getCell(2).value);
      }
    });
    expect(totalRow).not.toBeNull();
    expect((totalRow as any).getCell(10).value).toBe(facturadoResumen);
    expect(facturadoResumen).toBe(Number(result.summary.facturadoMxn));
    expect((totalRow as any).getCell(11).value).toBe(0);
    expect((totalRow as any).getCell(12).value).toBe(0);
  });

  it('sanitizeCellText trunca textos mayores a 32767 caracteres', () => {
    const long = 'a'.repeat(40000);
    const out = sanitizeCellText(long);
    expect(out.length).toBe(32767);
    expect(sanitizeCellText('=' + 'x'.repeat(40000)).length).toBe(32767);
    expect(sanitizeCellText('=' + 'x'.repeat(40000)).startsWith("'=")).toBe(true);
  });
});

const EMISOR_NOMBRE_RE = /Nombre="[^"]*"/;
