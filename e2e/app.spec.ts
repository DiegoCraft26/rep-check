import { expect, test } from '@playwright/test';
import ExcelJS from 'exceljs';
import AxeBuilder from '@axe-core/playwright';
import Ajv from 'ajv';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const jsonSchema = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs', 'schema-conciliacion-v1.json'), 'utf8'),
);
/** La conciliación PPD contra REP es una sección del sitio desde la versión 2.0. */
const REP = '/#rep';
const FIXTURES_XML = path.join(ROOT, 'fixtures', 'xml');

function fixtureFile(...parts: string[]): string {
  return path.join(FIXTURES_XML, ...parts);
}

async function readDownload(downloadPath: string): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(fs.readFileSync(downloadPath) as any);
  return wb;
}

function findRowNumber(sheet: ExcelJS.Worksheet, predicate: (row: ExcelJS.Row) => boolean): number {
  let found = -1;
  sheet.eachRow((row, n) => {
    if (found < 0 && predicate(row)) found = n;
  });
  return found;
}

test('demo: carga 30 casos ficticios, filtra tabla y exporta Excel con totales consistentes', async ({
  page,
}) => {
  await page.goto(REP);
  await expect(page.getByRole('heading', { name: 'rep-check' })).toBeVisible();
  await expect(page.getByTestId('dropzone')).toContainText('Arrastra tu carpeta o archivos XML');
  await expect(page.locator('.privacy-note')).toContainText('Privacidad');
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');

  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('status')).toContainText('65 XML procesados');

  // 30 facturas de los 30 casos sintéticos
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);
  await expect(page.getByTestId('invoice-count')).toContainText('30 factura');

  const values = page.locator('[data-testid="summary"] .stat .value');
  const facturadoUi = await values.nth(1).getAttribute('data-raw');
  const pagadoUi = await values.nth(2).getAttribute('data-raw');
  const saldoUi = await values.nth(3).getAttribute('data-raw');
  const alertasUi = await values.nth(4).getAttribute('data-raw');
  expect(facturadoUi).toBeTruthy();
  await expect(values).toHaveCount(8);
  await expect(values.nth(6)).toHaveText('2');
  await expect(values.nth(6).locator('xpath=..')).toContainText('Fuera de los totales MXN');
  await expect(values.nth(7)).toHaveText('2');
  await expect(values.nth(7).locator('xpath=..')).toContainText('con relación');

  // Filtro por estado
  await page.getByTestId('invoice-status').selectOption('SIN_REP');
  const rowsSinRep = page.getByTestId('invoice-row');
  const countSinRep = await rowsSinRep.count();
  expect(countSinRep).toBeGreaterThan(0);
  for (let i = 0; i < countSinRep; i++) {
    await expect(rowsSinRep.nth(i)).toHaveAttribute('data-status', 'SIN_REP');
  }
  await page.getByTestId('invoice-status').selectOption('');

  // Búsqueda por UUID
  await page.getByTestId('invoice-search').fill('10001000-0000-4000-8000-000000000001');
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  await expect(page.getByTestId('invoice-row').first()).toHaveAttribute('data-status', 'PAGADA');
  await page.getByTestId('invoice-search').fill('');

  // Filtro de moneda extranjera
  await page.getByTestId('invoice-currency').selectOption('__OTRAS__');
  await expect(page.getByTestId('invoice-row')).toHaveCount(2);
  await page.getByTestId('invoice-currency').selectOption('');

  // Filtro por regla específica (R08 afecta a los fixtures 04 y 27)
  await page.getByTestId('invoice-alerts').selectOption('R08');
  await expect(page.getByTestId('invoice-row')).toHaveCount(2);
  const r08Rows = await page.$$eval('[data-testid="invoice-row"]', (rows) =>
    rows.map((r) => ({ status: (r as HTMLElement).dataset.status, text: r.textContent ?? '' })),
  );
  expect(r08Rows.every((r) => r.text.includes('R08'))).toBe(true);
  expect(r08Rows.map((r) => r.status).sort()).toEqual(['EXCEDIDA', 'REVISAR']);
  await page.getByTestId('invoice-alerts').selectOption('R11');
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  await expect(page.getByTestId('invoice-row').first()).toHaveAttribute('data-status', 'REVISAR');
  await page.getByTestId('invoice-alerts').selectOption('');
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);

  // Fixture 25 (USD pagada en MXN con EquivalenciaDR, regla SAT de división)
  await page.getByTestId('invoice-search').fill('10025000-0000-4000-8000-000000000001');
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  await expect(page.getByTestId('invoice-row').first()).toHaveAttribute('data-status', 'PAGADA');
  await page.getByTestId('invoice-toggle').first().click();
  const detailUsd = page.getByTestId('invoice-detail');
  await expect(detailUsd).toContainText('Pagos aplicados (1)');
  await expect(detailUsd).toContainText('USD');
  await expect(detailUsd).toContainText('$17,500.00');
  await expect(detailUsd).toContainText('Sin alertas para esta factura.');
  await page.getByTestId('invoice-toggle').first().click();
  await page.getByTestId('invoice-search').fill('');
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);

  // Pestaña de alertas y filtro por regla
  await page.getByTestId('tab-alerts').click();
  await expect(page.getByTestId('panel-alerts')).toBeVisible();
  const alertCount = await page.getByTestId('alert-row').count();
  expect(alertCount).toBeGreaterThan(10);
  await page.getByTestId('alert-rule').selectOption('R05');
  await expect(page.getByTestId('alert-row')).toHaveCount(1);
  await expect(page.getByTestId('alert-row').first()).toContainText('R05:UUID_HUERFANO');
  await page.getByTestId('alert-rule').selectOption('');
  await page.getByTestId('alert-severity').selectOption('error');
  const errorRows = await page.getByTestId('alert-row').count();
  expect(errorRows).toBeGreaterThan(0);
  await page.getByTestId('alert-severity').selectOption('');

  // Pestaña de pagos
  await page.getByTestId('tab-payments').click();
  await expect(page.getByTestId('panel-payments')).toBeVisible();
  expect(await page.getByTestId('payment-row').count()).toBeGreaterThan(10);

  // Exportación Excel
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    page.getByTestId('export-btn').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^rep-check-conciliacion-\d{8}-\d{4}\.xlsx$/);
  const dlPath = await download.path();
  expect(dlPath).toBeTruthy();
  const wb = await readDownload(dlPath!);
  expect(wb.worksheets.map((w) => w.name)).toEqual([
    'Resumen y Facturas',
    'Pagos',
    'Alertas',
  ]);

  const sheet = wb.getWorksheet('Resumen y Facturas')!;
  const headerRow = findRowNumber(
    sheet,
    (r) => r.getCell(1).value === 'Estado' && r.getCell(2).value === 'UUID',
  );
  const headers: string[] = [];
  sheet.getRow(headerRow).eachCell((c, col) => {
    headers[col] = String(c.value);
  });
  const totalRowNum = findRowNumber(sheet, (r) => r.getCell(1).value === 'TOTAL (MXN)');
  const totalRow = sheet.getRow(totalRowNum);
  expect(totalRow.getCell(headers.indexOf('Total')).value).toBe(Number(facturadoUi));
  expect(totalRow.getCell(headers.indexOf('Pagado')).value).toBe(Number(pagadoUi));
  expect(totalRow.getCell(headers.indexOf('Saldo')).value).toBe(Number(saldoUi));

  // Resumen de alertas coherente con la UI
  const summaryAlertRow = findRowNumber(
    sheet,
    (r) => r.getCell(1).value === 'Alertas' && typeof r.getCell(2).value === 'number',
  );
  expect(sheet.getRow(summaryAlertRow).getCell(2).value).toBe(Number(alertasUi));

  // Hoja Alertas coincide en número de filas
  const alertSheet = wb.getWorksheet('Alertas')!;
  const alertHeader = findRowNumber(
    alertSheet,
    (r) => r.getCell(1).value === 'Regla' && r.getCell(2).value === 'Código',
  );
  let alertRows = 0;
  alertSheet.eachRow((row, n) => {
    const code = row.getCell(2).value;
    if (n > alertHeader && typeof code === 'string' && code.includes(':')) {
      alertRows += 1;
    }
  });
  expect(alertRows).toBe(Number(alertasUi));
});

test('ordenamiento de facturas: Total y Estado con aria-sort, orden exacto y reinicio', async ({
  page,
}) => {
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });

  const totalTh = page.locator('th[data-sort-key="total"]');
  const totalBtn = page.locator('button[data-sort="total"]');
  await expect(totalTh).toHaveAttribute('aria-sort', 'none');
  await totalBtn.click();
  await expect(totalTh).toHaveAttribute('aria-sort', 'ascending');
  const readTotals = () =>
    page.$$eval('[data-testid="invoice-row"]', (rows) =>
      rows.map((r) => Number((r.querySelector('td.num[data-raw]') as HTMLElement).dataset.raw)),
    );
  const ascTotals = await readTotals();
  expect(ascTotals).toHaveLength(30);
  expect(ascTotals).toEqual([...ascTotals].sort((a, b) => a - b));

  await totalBtn.click();
  await expect(totalTh).toHaveAttribute('aria-sort', 'descending');
  const descTotals = await readTotals();
  expect(descTotals).toEqual([...descTotals].sort((a, b) => b - a));
  expect(descTotals[0]).toBe(23200);
  expect(descTotals[descTotals.length - 1]).toBe(1000);

  const statusBtn = page.locator('button[data-sort="status"]');
  await statusBtn.click();
  await expect(page.locator('th[data-sort-key="status"]')).toHaveAttribute('aria-sort', 'ascending');
  const statuses = await page.$$eval('[data-testid="invoice-row"]', (rows) =>
    rows.map((r) => r.querySelector('.badge')?.textContent ?? ''),
  );
  expect(statuses).toEqual([...statuses].sort((a, b) => a.localeCompare(b, 'es')));
  expect(statuses[0]).toBe('EXCEDIDA');
  expect(statuses[statuses.length - 1]).toBe('SIN_REP');

  // Saldo ascendente: el saldo negativo (-400.00) queda primero
  await page.locator('button[data-sort="saldo"]').click();
  const firstRow = page.getByTestId('invoice-row').first();
  await expect(firstRow).toHaveAttribute('data-status', 'EXCEDIDA');
  const firstSaldo = await firstRow
    .locator('td.num[data-raw]')
    .nth(2)
    .getAttribute('data-raw');
  expect(firstSaldo).toBe('-400.00');

  // Reiniciar limpia filtros y orden
  await page.getByTestId('reset-btn').click();
  await expect(page.getByTestId('results')).toBeHidden();
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.locator('th[data-sort-key="total"]')).toHaveAttribute('aria-sort', 'none');
  await expect(page.getByTestId('invoice-row').first()).toHaveAttribute(
    'data-uuid',
    '10001000-0000-4000-8000-000000000001',
  );
});

test('entradas inválidas: archivos no XML, drop vacío, XML roto y archivo vacío', async ({
  page,
}) => {
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');

  // Archivo que no es XML
  await page.setInputFiles('[data-testid="file-input"]', {
    name: 'notas.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('esto no es xml'),
  });
  await expect(page.getByTestId('status')).toContainText('No se encontraron archivos .xml');
  await expect(page.getByTestId('results')).toBeHidden();

  // Drop vacío
  await page.evaluate(() => {
    const dt = new DataTransfer();
    document.querySelector('[data-testid="dropzone"]')!.dispatchEvent(
      new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }),
    );
  });
  await expect(page.getByTestId('status')).toContainText(
    'No se encontraron archivos en la selección',
  );
  await expect(page.getByTestId('results')).toBeHidden();

  // Solo un XML roto: se muestra en Alertas sin tronar
  await page.setInputFiles('[data-testid="file-input"]', fixtureFile('16-xml-roto', 'roto.xml'));
  await expect(page.getByTestId('status')).toContainText('Listo: 0 factura(s)', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('status')).toContainText('1 alerta(s)');
  await expect(page.getByTestId('invoice-row')).toHaveCount(0);
  await expect(page.getByTestId('invoice-count')).toContainText('0 factura');
  await page.getByTestId('tab-alerts').click();
  await expect(page.getByTestId('alert-row')).toHaveCount(1);
  await expect(page.getByTestId('alert-row').first()).toContainText('R01:XML_INVALIDO');
  await expect(page.getByTestId('alert-row').first()).toContainText('error');

  // Archivo XML vacío
  await page.getByTestId('reset-btn').click();
  await page.setInputFiles('[data-testid="file-input"]', {
    name: 'vacio.xml',
    mimeType: 'application/xml',
    buffer: Buffer.alloc(0),
  });
  await expect(page.getByTestId('status')).toContainText('Listo: 0 factura(s)', {
    timeout: 30_000,
  });
  await page.getByTestId('tab-alerts').click();
  await expect(page.getByTestId('alert-row')).toHaveCount(1);
  await expect(page.getByTestId('alert-row').first()).toContainText('R01:XML_INVALIDO');
});

test('resumen por regla en Alertas, filtro rápido y estilos/impresión', async ({ page }) => {
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await page.getByTestId('tab-alerts').click();
  await expect(page.getByTestId('rule-summary')).toBeVisible();
  await expect(page.getByTestId('rule-chip')).toHaveCount(12);

  const chipR05 = page.locator('[data-testid="rule-chip"][data-rule="R05"]');
  await expect(chipR05).toContainText('R05');
  await expect(chipR05).toContainText('1');
  await expect(chipR05).toHaveAttribute('aria-pressed', 'false');
  await chipR05.click();
  await expect(page.getByTestId('alert-rule')).toHaveValue('R05');
  await expect(page.getByTestId('rule-chip').filter({ hasText: 'R05' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('[data-testid="rule-chip"][data-rule="R05"]')).toBeFocused();
  await expect(page.getByTestId('alert-row')).toHaveCount(1);
  await expect(page.getByTestId('alert-row').first()).toContainText('R05:UUID_HUERFANO');

  // Segundo clic en el chip quita el filtro
  await chipR05.click();
  await expect(page.getByTestId('alert-rule')).toHaveValue('');
  await expect(chipR05).toHaveAttribute('aria-pressed', 'false');
  expect(await page.getByTestId('alert-row').count()).toBeGreaterThan(10);

  // El select sincroniza el estado del chip y el conteo de R10 (2 alertas)
  await page.getByTestId('alert-rule').selectOption('R10');
  await expect(page.locator('[data-testid="rule-chip"][data-rule="R10"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByTestId('alert-row')).toHaveCount(2);
  await page.getByTestId('alert-rule').selectOption('');

  // Botón Imprimir / PDF llama a window.print()
  await page.evaluate(() => {
    (window as any).__printed = false;
    window.print = () => {
      (window as any).__printed = true;
    };
  });
  await page.getByTestId('print-btn').click();
  expect(await page.evaluate(() => (window as any).__printed)).toBe(true);

  // En media print se ocultan controles y se muestran las tres vistas con encabezados
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('header.top')).toBeHidden();
  await expect(page.getByTestId('tab-invoices')).toBeHidden();
  await expect(page.getByTestId('print-btn')).toBeHidden();
  await expect(page.getByTestId('alerts-table')).toBeVisible();
  await expect(page.getByTestId('invoices-table')).toBeVisible();
  await expect(page.getByTestId('payments-table')).toBeVisible();
  const printHeadings = page.locator('.print-heading');
  await expect(printHeadings).toHaveCount(3);
  await expect(printHeadings.nth(0)).toBeVisible();
  await expect(printHeadings.nth(0)).toContainText('1. Facturas del lote (30)');
  await expect(printHeadings.nth(1)).toContainText('2. Pagos y documentos relacionados');
  await expect(printHeadings.nth(2)).toContainText('3. Alertas de conciliación (24)');
  // Generación real de PDF con el navegador en media print
  const pdf = await page.pdf({ format: 'A4', printBackground: true });
  expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(pdf.length).toBeGreaterThan(10_000);
  await page.emulateMedia({ media: 'screen' });
  await expect(page.getByTestId('panel-invoices')).toBeHidden();
  await expect(page.getByTestId('panel-alerts')).toBeVisible();
  await expect(printHeadings.first()).toBeHidden();

  // Ordenamiento de la tabla de Alertas por Severidad y Archivo con aria-sort
  const sevBtn = page.locator('button[data-alert-sort="severity"]');
  const sevTh = page.locator('th[data-alert-sort-key="severity"]');
  await sevBtn.click();
  await expect(sevTh).toHaveAttribute('aria-sort', 'ascending');
  const rank: Record<string, number> = { error: 0, warn: 1, info: 2 };
  const readSevs = () =>
    page.$$eval('[data-testid="alert-row"]', (rows) =>
      rows.map((r) => (r as HTMLElement).dataset.severity ?? ''),
    );
  const sevsAsc = await readSevs();
  expect(sevsAsc).toEqual([...sevsAsc].sort((a, b) => rank[a] - rank[b]));
  expect(sevsAsc[0]).toBe('error');
  await sevBtn.click();
  await expect(sevTh).toHaveAttribute('aria-sort', 'descending');
  const sevsDesc = await readSevs();
  expect(sevsDesc).toEqual([...sevsDesc].sort((a, b) => rank[b] - rank[a]));
  await page.locator('button[data-alert-sort="file"]').click();
  const files = await page.$$eval('[data-testid="alert-row"]', (rows) =>
    rows.map((r) => (r as HTMLElement).dataset.file ?? ''),
  );
  expect(files).toEqual([...files].sort((a, b) => a.localeCompare(b, 'es')));
  await page.getByTestId('reset-btn').click();
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await page.getByTestId('tab-alerts').click();
  await expect(page.locator('th[data-alert-sort-key="file"]')).toHaveAttribute('aria-sort', 'none');
  await expect(page.locator('header.top')).toBeVisible();
});

test('pagos: filtros por moneda y alertas REP, orden por fecha/monto/archivo y reinicio', async ({
  page,
}) => {
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await page.getByTestId('tab-payments').click();
  await expect(page.getByTestId('panel-payments')).toBeVisible();

  const rowsLoc = page.getByTestId('payment-row');
  const totalRows = await rowsLoc.count();
  expect(totalRows).toBeGreaterThan(10);

  // Filtro por moneda DR
  await page.getByTestId('payment-currency').selectOption('MXN');
  const mxnCount = await rowsLoc.count();
  expect(mxnCount).toBeGreaterThan(0);
  expect(mxnCount).toBeLessThan(totalRows);
  const monedasMxn = await rowsLoc.evaluateAll((rows) =>
    rows.map((r) => (r as HTMLElement).dataset.monedaDR),
  );
  expect(monedasMxn.every((m) => m === 'MXN')).toBe(true);
  await expect(page.getByTestId('payment-count')).toContainText(
    `${mxnCount} de ${totalRows} documento(s) relacionado(s)`,
  );

  await page.getByTestId('payment-currency').selectOption('__OTRAS__');
  const otrasCount = totalRows - mxnCount;
  await expect(rowsLoc).toHaveCount(otrasCount);
  const monedasOtras = await rowsLoc.evaluateAll((rows) =>
    rows.map((r) => (r as HTMLElement).dataset.monedaDR),
  );
  expect(monedasOtras.every((m) => m !== 'MXN')).toBe(true);
  expect(monedasOtras).toContain('USD');
  await page.getByTestId('payment-currency').selectOption('');
  await expect(rowsLoc).toHaveCount(totalRows);

  // Filtro por alertas del REP
  await page.getByTestId('payment-alerts').selectOption('__CON__');
  const conAlertas = await rowsLoc.count();
  expect(conAlertas).toBeGreaterThan(0);
  const flagsCon = await rowsLoc.evaluateAll((rows) =>
    rows.map((r) => (r as HTMLElement).dataset.repAlerts),
  );
  expect(flagsCon.every((f) => f === '1')).toBe(true);
  // La columna visible Alertas REP muestra los códigos del archivo REP
  const alertTexts = await page.$$eval('[data-testid="payment-alerts-cell"]', (cells) =>
    cells.map((c) => c.textContent ?? ''),
  );
  expect(alertTexts.every((t) => t.includes('R'))).toBe(true);
  await page.getByTestId('payment-search').fill('13-rep-totales-mal');
  await expect(rowsLoc).toHaveCount(1);
  await expect(rowsLoc.first().getByTestId('payment-alerts-cell')).toContainText(
    'R10:TOTALES_INCONSISTENTES',
  );
  await page.getByTestId('payment-search').fill('');
  await page.getByTestId('payment-alerts').selectOption('__SIN__');
  const sinAlertas = await rowsLoc.count();
  expect(sinAlertas).toBeGreaterThan(0);
  expect(conAlertas + sinAlertas).toBe(totalRows);
  await page.getByTestId('payment-alerts').selectOption('');

  // Orden por monto descendente y fecha descendente
  const readRowData = (key: string) =>
    rowsLoc.evaluateAll(
      (rows, k) => rows.map((r) => (r as HTMLElement).dataset[k] ?? ''),
      key,
    );
  await page.getByTestId('payment-sort').selectOption('monto:desc');
  const montos = (await readRowData('monto')).map(Number);
  expect(montos).toEqual([...montos].sort((a, b) => b - a));
  expect(montos[0]).toBe(40600);

  await page.getByTestId('payment-sort').selectOption('fecha:desc');
  const fechas = await readRowData('fecha');
  expect(fechas).toEqual([...fechas].sort((a, b) => b.localeCompare(a)));

  await page.getByTestId('payment-sort').selectOption('archivo:asc');
  const archivosVisibles = await page.$$eval('[data-testid="payment-row"]', (rows) =>
    rows.map((r) => (r.querySelector('td')?.textContent ?? '')),
  );
  expect(archivosVisibles).toEqual(
    [...archivosVisibles].sort((a, b) => a.localeCompare(b, 'es')),
  );

  // Búsqueda combinada con filtro de moneda
  await page.getByTestId('payment-sort').selectOption('');
  await page.getByTestId('payment-search').fill('10025000-0000-4000-8000-000000000001');
  await expect(rowsLoc).toHaveCount(1);
  await expect(rowsLoc.first()).toContainText('25-moneda-usd-pago-mxn');
  await expect(rowsLoc.first()).toContainText('USD');

  // Reinicio limpia controles y filtros
  await page.getByTestId('reset-btn').click();
  await expect(page.getByTestId('results')).toBeHidden();
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await page.getByTestId('tab-payments').click();
  await expect(page.getByTestId('payment-search')).toHaveValue('');
  await expect(page.getByTestId('payment-currency')).toHaveValue('');
  await expect(page.getByTestId('payment-alerts')).toHaveValue('');
  await expect(page.getByTestId('payment-sort')).toHaveValue('');
  await expect(page.getByTestId('payment-row')).toHaveCount(totalRows);
});

test('exportación JSON: descarga resultados locales íntegros, deterministas y sin red', async ({
  page,
}) => {
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    page.getByTestId('export-json-btn').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^rep-check-conciliacion-\d{8}-\d{4}\.json$/);
  const jsonText = fs.readFileSync((await download.path())!, 'utf8');
  const data = JSON.parse(jsonText);
  expect(data.schema).toBe('rep-check/conciliacion/v1');
  expect(data.rulesVersion).toBe('1.2.0');
  expect(data.summary.facturadoMxn).toBe('324800.00');
  expect(data.invoices).toHaveLength(30);
  expect(data.payments).toHaveLength(26);
  expect(data.alerts).toHaveLength(24);
  expect(data.fileErrors).toHaveLength(6);
  expect(data.orphans).toHaveLength(1);
  const validateJson = new Ajv({ allErrors: true, strict: false }).compile(jsonSchema);
  expect(validateJson(data), JSON.stringify(validateJson.errors)).toBe(true);

  // Segunda descarga: mismo contenido (determinista)
  const [download2] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    page.getByTestId('export-json-btn').click(),
  ]);
  const jsonText2 = fs.readFileSync((await download2.path())!, 'utf8');
  expect(jsonText2).toBe(jsonText);
});

test('descargar demo ZIP: genera localmente los 65 XML sintéticos sin peticiones de red', async ({
  page,
}) => {
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  const requests: string[] = [];
  page.on('request', (req) => requests.push(req.url()));
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    page.getByTestId('demo-zip-btn').click(),
  ]);
  expect(download.suggestedFilename()).toBe('rep-check-demo-sintetica.zip');
  const buf = fs.readFileSync((await download.path())!);
  const entries = unzipSync(new Uint8Array(buf));
  const names = Object.keys(entries).sort();
  expect(names).toHaveLength(65);
  expect(names).toContain('01-pagada-total/factura.xml');
  expect(names).toContain('16-xml-roto/roto.xml');
  expect(strFromU8(entries['01-pagada-total/factura.xml'])).toContain('cfdi:Comprobante');
  expect(requests).toEqual([]);
});

test('filtros por rango de fechas en Facturas y Pagos, con reinicio de controles', async ({
  page,
}) => {
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });

  // Facturas: todas las del demo tienen fecha 2026-01-10
  await page.getByTestId('invoice-from').fill('2026-01-10');
  await page.getByTestId('invoice-to').fill('2026-01-10');
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);
  await page.getByTestId('invoice-from').fill('2026-02-01');
  await expect(page.getByTestId('invoice-row')).toHaveCount(0);
  await expect(page.locator('#invoices-body')).toContainText('No hay facturas que coincidan');
  await expect(page.getByTestId('invoice-count')).toContainText('0 de 30');
  await page.getByTestId('invoice-from').fill('');
  await page.getByTestId('invoice-to').fill('');
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);

  // Pagos: filtrar febrero 2026 y verificar que todas las filas estén en el rango
  await page.getByTestId('tab-payments').click();
  const fechasAntes = await page.$$eval('[data-testid="payment-row"]', (rows) =>
    rows.map((r) => (r as HTMLElement).dataset.fecha ?? ''),
  );
  const esperadasFeb = fechasAntes.filter((f) => f.startsWith('2026-02')).length;
  expect(esperadasFeb).toBeGreaterThan(0);
  await page.getByTestId('payment-from').fill('2026-02-01');
  await page.getByTestId('payment-to').fill('2026-02-28');
  await expect(page.getByTestId('payment-row')).toHaveCount(esperadasFeb);
  const fechasFeb = await page.$$eval('[data-testid="payment-row"]', (rows) =>
    rows.map((r) => (r as HTMLElement).dataset.fecha ?? ''),
  );
  expect(fechasFeb.every((f) => f.startsWith('2026-02'))).toBe(true);
  await expect(page.getByTestId('payment-count')).toContainText(
    `${esperadasFeb} de ${fechasAntes.length} documento(s)`,
  );
  // Rango sin pagos
  await page.getByTestId('payment-from').fill('2027-01-01');
  await expect(page.getByTestId('payment-row')).toHaveCount(0);
  await expect(page.locator('#payments-body')).toContainText('No hay pagos que coincidan');

  // Limpiar reinicia los campos de fecha
  await page.getByTestId('reset-btn').click();
  await expect(page.getByTestId('results')).toBeHidden();
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('invoice-from')).toHaveValue('');
  await expect(page.getByTestId('invoice-to')).toHaveValue('');
  await page.getByTestId('tab-payments').click();
  await expect(page.getByTestId('payment-from')).toHaveValue('');
  await expect(page.getByTestId('payment-to')).toHaveValue('');
  await expect(page.getByTestId('payment-row')).toHaveCount(fechasAntes.length);
});

test('copiar resumen: texto plano con totales, estados y reglas en el portapapeles', async ({
  page,
}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(REP);
  await expect(page.getByTestId('copy-summary-btn')).toBeDisabled();
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('copy-summary-btn')).toBeEnabled();
  await page.getByTestId('copy-summary-btn').click();
  await expect(page.getByTestId('copy-summary-btn')).toContainText('Resumen copiado ✓');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain('rep-check — Conciliación CFDI 4.0 PPD vs Complementos de Pago (reglas v1.2.0)');
  expect(clip).toContain('Facturas: 30 (28 MXN, 2 moneda extranjera)');
  expect(clip).toContain('Facturado (MXN): $324800.00');
  expect(clip).toContain('Pagado (MXN): $261400.00');
  expect(clip).toContain('Saldo insoluto (MXN): $51800.00');
  expect(clip).toContain('Estados: PAGADA=14 PARCIAL=2 SIN_REP=2 NO_PPD=1 EXCEDIDA=1 REVISAR=10');
  expect(clip).toContain('- R05 UUID relacionado existente (sin UUID huérfanos): 1');
  expect(clip).toContain('Procesamiento local; no sustituye asesoría fiscal.');
  await page.getByTestId('reset-btn').click();
  await expect(page.getByTestId('results')).toBeHidden();
});

test('copiar resumen sin portapapeles: muestra error y conserva la etiqueta', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { get: () => undefined, configurable: true });
  });
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  const btn = page.getByTestId('copy-summary-btn');
  await expect(btn).toBeEnabled();
  await btn.click();
  await expect(page.getByTestId('status')).toContainText('No se pudo copiar el resumen');
  await expect(btn).toHaveText('Copiar resumen');
  await expect(btn).toBeEnabled();
});

test('limpiar filtros por pestaña conserva resultados y los filtros de las otras vistas', async ({
  page,
}) => {
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await page.getByTestId('tab-payments').click();
  const totalPagoRows = await page.getByTestId('payment-row').count();
  await page.getByTestId('tab-invoices').click();

  // Sin filtros, el botón está deshabilitado en cada pestaña
  await expect(page.getByTestId('invoice-clear-filters')).toBeDisabled();
  await page.getByTestId('invoice-search').fill('zzz-sin-coincidencias');
  await page.getByTestId('invoice-status').selectOption('PAGADA');
  await page.getByTestId('invoice-alerts').selectOption('R08');
  await expect(page.getByTestId('invoice-row')).toHaveCount(0);
  await expect(page.getByTestId('invoice-clear-filters')).toBeEnabled();

  await page.getByTestId('tab-payments').click();
  await expect(page.getByTestId('payment-clear-filters')).toBeDisabled();
  await page.getByTestId('payment-search').fill('13-rep-totales-mal');
  await page.getByTestId('payment-alerts').selectOption('__CON__');
  await expect(page.getByTestId('payment-row')).toHaveCount(1);
  await expect(page.getByTestId('payment-clear-filters')).toBeEnabled();

  await page.getByTestId('tab-alerts').click();
  await expect(page.getByTestId('alert-clear-filters')).toBeDisabled();
  await page.getByTestId('alert-rule').selectOption('R08');
  await expect(page.getByTestId('alert-row')).toHaveCount(3);
  await expect(page.getByTestId('alert-clear-filters')).toBeEnabled();

  // Limpiar solo Alertas: conserva filtros de Facturas y Pagos
  await page.getByTestId('alert-clear-filters').click();
  await expect(page.getByTestId('alert-row')).toHaveCount(24);
  await expect(page.getByTestId('alert-clear-filters')).toBeDisabled();
  await expect(page.getByTestId('alert-rule')).toHaveValue('');
  await expect(page.getByTestId('alert-search')).toBeFocused();

  await page.getByTestId('tab-payments').click();
  await expect(page.getByTestId('payment-row')).toHaveCount(1);
  await page.getByTestId('payment-clear-filters').click();
  await expect(page.getByTestId('payment-row')).toHaveCount(totalPagoRows);
  await expect(page.getByTestId('payment-search')).toHaveValue('');
  await expect(page.getByTestId('payment-clear-filters')).toBeDisabled();
  await expect(page.getByTestId('payment-search')).toBeFocused();

  await page.getByTestId('tab-invoices').click();
  await expect(page.getByTestId('invoice-row')).toHaveCount(0);
  await page.getByTestId('invoice-clear-filters').click();
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);
  await expect(page.getByTestId('invoice-search')).toHaveValue('');
  await expect(page.getByTestId('invoice-status')).toHaveValue('');
  await expect(page.getByTestId('invoice-alerts')).toHaveValue('');
  await expect(page.getByTestId('invoice-clear-filters')).toBeDisabled();
  await expect(page.getByTestId('invoice-search')).toBeFocused();
});

test('roundtrip demo ZIP: descargar la demo y volver a cargarla reproduce los 30 casos', async ({
  page,
}) => {
  await page.goto(REP);
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    page.getByTestId('demo-zip-btn').click(),
  ]);
  const buf = fs.readFileSync((await download.path())!);
  await page.getByTestId('file-input').setInputFiles({
    name: 'demo-descargada.zip',
    mimeType: 'application/zip',
    buffer: buf,
  });
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('status')).toContainText('30 factura(s), 26 REP, 24 alerta(s)');
  await expect(page.getByTestId('status')).toContainText('65 XML procesados');
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);
  const values = page.locator('[data-testid="summary"] .stat .value');
  await expect(values.nth(1)).toHaveAttribute('data-raw', '324800.00');
  await expect(values.nth(4)).toHaveAttribute('data-raw', '24');
});

test('archivo ZIP: expande XML en el worker, concilia y reporta ZIP corrupto', async ({ page }) => {
  await page.goto(REP);
  const zip = zipSync({
    'facturas/factura.xml': strToU8(fs.readFileSync(fixtureFile('01-pagada-total', 'factura.xml'), 'utf8')),
    'reps/rep.xml': strToU8(fs.readFileSync(fixtureFile('01-pagada-total', 'rep.xml'), 'utf8')),
    'leeme.txt': strToU8('archivo no XML dentro del ZIP'),
  });
  await page.setInputFiles('[data-testid="file-input"]', {
    name: 'lote-zip.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zip),
  });
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('status')).toContainText('2 XML procesados');
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  await expect(page.getByTestId('invoice-row').first()).toHaveAttribute('data-status', 'PAGADA');

  // ZIP corrupto: se reporta en Alertas sin tronar
  await page.getByTestId('reset-btn').click();
  await page.setInputFiles('[data-testid="file-input"]', {
    name: 'roto.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('esto no es un zip'),
  });
  await expect(page.getByTestId('status')).toContainText('Listo: 0 factura(s)', {
    timeout: 30_000,
  });
  await page.getByTestId('tab-alerts').click();
  await expect(page.getByTestId('alert-row')).toHaveCount(1);
  await expect(page.getByTestId('alert-row').first()).toContainText('R01:ZIP_INVALIDO');
});

test('detalle por factura: muestra parcialidades y alertas, conserva foco y se limpia al reiniciar', async ({
  page,
}) => {
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });

  // Factura con dos parcialidades válidas
  await page.getByTestId('invoice-search').fill('10003000-0000-4000-8000-000000000001');
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  const toggle = page.getByTestId('invoice-toggle').first();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toBeFocused();
  const detail = page.getByTestId('invoice-detail');
  await expect(detail).toBeVisible();
  await expect(detail).toContainText('Pagos aplicados (2)');
  await expect(detail).toContainText('Sin alertas para esta factura.');
  await expect(detail.locator('tbody tr')).toHaveCount(2);
  await toggle.click();
  await expect(page.getByTestId('invoice-detail')).toHaveCount(0);

  // Factura con alerta R11 y un pago
  await page.getByTestId('invoice-search').fill('10014000-0000-4000-8000-000000000001');
  await page.getByTestId('invoice-toggle').first().click();
  const detail2 = page.getByTestId('invoice-detail');
  await expect(detail2).toContainText('Pagos aplicados (1)');
  await expect(detail2).toContainText('R11:FECHA_PAGO_ANTERIOR');
  await expect(detail2).toContainText('$11,600.00');

  // Factura SIN_REP muestra aviso R02 y sin pagos
  await page.getByTestId('invoice-search').fill('10005000-0000-4000-8000-000000000001');
  await page.getByTestId('invoice-toggle').first().click();
  const detail3 = page.getByTestId('invoice-detail');
  await expect(detail3).toContainText('Sin pagos aplicados en estos archivos.');
  await expect(detail3).toContainText('R02:SIN_REP');

  // Factura con nota de crédito relacionada muestra tabla de NC (sin ajustar saldo)
  await page.getByTestId('invoice-search').fill('10015000-0000-4000-8000-000000000001');
  await page.getByTestId('invoice-toggle').first().click();
  const detailNc = page.getByTestId('invoice-detail');
  await expect(detailNc).toContainText('Notas de crédito relacionadas (1)');
  await expect(detailNc).toContainText('NC-501');
  await expect(detailNc).toContainText('$1,160.00');
  await expect(detailNc).toContainText('30015000-0000-4000-8000-000000000001');
  await expect(detailNc).toContainText('no lo ajusta automáticamente');
  await expect(detailNc).toContainText('R12:NOTA_CREDITO_RELACIONADA');

  await page.getByTestId('reset-btn').click();
  await expect(page.getByTestId('results')).toBeHidden();
});

test('privacidad: cero peticiones de red al procesar XML y exportar Excel', async ({ page }) => {
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');

  const requestsDuringProcessing: string[] = [];
  page.on('request', (req) => {
    requestsDuringProcessing.push(`${req.method()} ${req.url()}`);
  });

  await page.setInputFiles('[data-testid="file-input"]', [
    fixtureFile('01-pagada-total', 'factura.xml'),
    fixtureFile('01-pagada-total', 'rep.xml'),
    fixtureFile('15-nota-credito', 'nota_credito.xml'),
    fixtureFile('16-xml-roto', 'roto.xml'),
  ]);
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    page.getByTestId('export-btn').click(),
  ]);
  expect(await download.path()).toBeTruthy();
  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    page.getByTestId('export-json-btn').click(),
  ]);
  expect(await jsonDownload.path()).toBeTruthy();
  await page.waitForTimeout(400);

  expect(requestsDuringProcessing).toEqual([]);

  // CSP estricta del build de producción: bloquea conexiones de red y evalúa
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(csp).toBeTruthy();
  expect(csp).toContain("connect-src 'none'");
  expect(csp).toContain("worker-src 'self'");
  expect(csp).toContain("script-src 'self'");
  const fetchResult = await page.evaluate(async () => {
    try {
      await fetch('https://example.com/rep-check-csp-test');
      return 'allowed';
    } catch {
      return 'blocked';
    }
  });
  expect(fetchResult).toBe('blocked');
});

test('carpeta: seleccionar carpeta con webkitdirectory procesa los 65 XML y muestra resultados', async ({
  page,
}) => {
  await page.goto(REP);
  await page.setInputFiles('[data-testid="folder-input"]', FIXTURES_XML);
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('status')).toContainText('65 XML procesados');
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);
  await expect(page.getByTestId('process-time')).toContainText('0 archivo(s) no XML ignorados');
  // Resumen con alertas y estados
  const statusPills = page.getByTestId('status-pills');
  await expect(statusPills).toContainText('PAGADA');
  await expect(statusPills).toContainText('SIN_REP');
  // Reiniciar limpia resultados
  await page.getByTestId('reset-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  await expect(page.getByTestId('results')).toBeHidden();
  await expect(page.getByTestId('dropzone')).toBeFocused();
});

test('accesibilidad y alcance: 12 reglas, aviso de privacidad y sin recursos externos al cargar', async ({
  page,
}) => {
  const loadedRequests: string[] = [];
  page.on('request', (req) => loadedRequests.push(req.url()));
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  expect(loadedRequests.length).toBeGreaterThan(0);
  for (const url of loadedRequests) {
    if (url.startsWith('data:') || url.startsWith('blob:')) continue;
    expect(url.startsWith('http://127.0.0.1:4173/')).toBe(true);
  }
  await expect(page.locator('.privacy-pill')).toContainText('100% local');
  await page.locator('details.rules summary').click();
  await expect(page.locator('.rule-item')).toHaveCount(12);
  await expect(page.locator('details.rules')).toContainText('R01');
  await expect(page.locator('details.rules')).toContainText('R12');
  await expect(page.locator('footer.foot')).toContainText('reglas v1.2.0');
  await expect(page.locator('section[aria-labelledby="rules-title"] .notice')).toContainText('no constituye asesoría fiscal');
  await expect(page.getByTestId('dropzone')).toHaveAttribute('role', 'button');
  await expect(page.getByTestId('dropzone')).toHaveAttribute('tabindex', '0');
  await expect(page.getByTestId('dropzone')).toHaveAttribute(
    'aria-describedby',
    'drop-help drop-privacy',
  );
  await expect(page.locator('#drop-help')).toBeVisible();
  await expect(page.locator('#drop-privacy')).toContainText('Privacidad');
  // Progreso accesible y manifest web local
  const progressEl = page.getByTestId('progress');
  await expect(progressEl).toHaveAttribute('role', 'progressbar');
  await expect(progressEl).toHaveAttribute('aria-valuemin', '0');
  await expect(progressEl).toHaveAttribute('aria-valuemax', '100');
  await expect(progressEl).toHaveAttribute('aria-valuenow', '0');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', './manifest.webmanifest');
  const manifestRes = await page.request.get('/manifest.webmanifest');
  expect(manifestRes.status()).toBe(200);
  const manifest = await manifestRes.json();
  expect(manifest.short_name).toBe('rep-check');
  const homeHtml = await (await page.request.get('/')).text();
  expect(homeHtml).toContain('<noscript>');
  expect(homeHtml).toContain('manifest.webmanifest');
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  // Ayudas contextuales en badges de estado y severidad
  const sinRep = page.locator('[data-testid="invoice-row"][data-status="SIN_REP"] .badge').first();
  await expect(sinRep).toHaveAttribute('title', /No hay REP de esta factura/);
  const ppd = page.locator('[data-testid="invoice-row"][data-status="NO_PPD"] .badge').first();
  await expect(ppd).toHaveAttribute('title', /no requiere REP/);
  await page.getByTestId('tab-alerts').click();
  await expect(page.getByTestId('alert-row').first().locator('.badge')).toHaveAttribute(
    'title',
    /Alerta/,
  );
  await page.getByTestId('tab-invoices').click();
  for (const id of ['invoice-count', 'payment-count', 'alert-count']) {
    await expect(page.getByTestId(id)).toHaveAttribute('aria-live', 'polite');
  }
  // Sin controles interactivos anidados dentro de la zona de drop
  await expect(page.getByTestId('dropzone').locator('button, input, a')).toHaveCount(0);
  // Enlace de salto al contenido principal
  const skip = page.locator('a.skip-link');
  await expect(skip).toHaveAttribute('href', '#main-content');
  await expect(page.locator('#main-content')).toHaveCount(1);
  // Teclado: Enter en la zona abre el selector de archivos
  await page.getByTestId('dropzone').focus();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('Enter'),
  ]);
  expect(chooser.isMultiple()).toBe(true);
  // Teclado: Space también abre el selector de archivos
  await page.getByTestId('dropzone').focus();
  const [chooserSpace] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('Space'),
  ]);
  expect(chooserSpace.isMultiple()).toBe(true);

  // Teclado en pestañas: flecha derecha cambia de panel (tras cargar demo)
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await page.getByTestId('tab-invoices').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('tab-payments')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('panel-payments')).toBeVisible();
  await page.keyboard.press('End');
  await expect(page.getByTestId('tab-alerts')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(page.getByTestId('tab-invoices')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('results')).toHaveAttribute('aria-busy', 'false');
});

test('accesibilidad WCAG 2 A/AA automatizada con axe-core (inicio, demo, detalle y alertas)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
  const format = (violations: any[]) =>
    violations
      .map(
        (v) =>
          `${v.id} [${v.impact}] ${v.help}: ${v.nodes
            .map((n: any) => n.target.join(' '))
            .join(' | ')}`,
      )
      .join('\n');

  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  const initial = await new AxeBuilder({ page }).withTags(tags).analyze();
  if (initial.violations.length) throw new Error('AXE initial:\n' + format(initial.violations));
  expect(initial.violations).toEqual([]);

  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  if (results.violations.length) throw new Error('AXE results:\n' + format(results.violations));
  expect(results.violations).toEqual([]);

  // Detalle de factura abierto
  await page.getByTestId('invoice-toggle').first().click();
  await expect(page.getByTestId('invoice-detail')).toBeVisible();
  const detail = await new AxeBuilder({ page }).withTags(tags).analyze();
  if (detail.violations.length) throw new Error('AXE detail:\n' + format(detail.violations));
  expect(detail.violations).toEqual([]);

  // Pestaña de pagos y de alertas con filtros
  await page.getByTestId('tab-payments').click();
  await expect(page.getByTestId('panel-payments')).toBeVisible();
  const payments = await new AxeBuilder({ page }).withTags(tags).analyze();
  if (payments.violations.length) throw new Error('AXE payments:\n' + format(payments.violations));
  expect(payments.violations).toEqual([]);

  await page.getByTestId('tab-alerts').click();
  await expect(page.getByTestId('rule-summary')).toBeVisible();
  const alerts = await new AxeBuilder({ page }).withTags(tags).analyze();
  if (alerts.violations.length) throw new Error('AXE alerts:\n' + format(alerts.violations));
  expect(alerts.violations).toEqual([]);
});

test('móvil 390x844: sin desbordamiento horizontal, demo usable y axe-core WCAG 2 A/AA', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
  const format = (violations: any[]) =>
    violations
      .map(
        (v) =>
          `${v.id} [${v.impact}] ${v.help}: ${v.nodes
            .map((n: any) => n.target.join(' '))
            .join(' | ')}`,
      )
      .join('\n');
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  expect(await overflow()).toBeLessThanOrEqual(1);
  const initial = await new AxeBuilder({ page }).withTags(tags).analyze();
  if (initial.violations.length) throw new Error('AXE mobile initial:\n' + format(initial.violations));
  expect(initial.violations).toEqual([]);

  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  expect(await overflow()).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('invoice-row').first()).toBeVisible();
  const wrap = page.locator('[data-testid="panel-invoices"] .table-wrap');
  const scrollInfo = await wrap.evaluate((el) => ({
    overflowX: getComputedStyle(el).overflowX,
    scrollable: el.scrollWidth > el.clientWidth,
    tabIndex: (el as HTMLElement).tabIndex,
    stickyHeader: getComputedStyle(el.querySelector('thead th')!).position,
  }));
  expect(scrollInfo.overflowX).toBe('auto');
  expect(scrollInfo.scrollable).toBe(true);
  expect(scrollInfo.tabIndex).toBe(0);
  expect(scrollInfo.stickyHeader).toBe('sticky');

  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  if (results.violations.length) throw new Error('AXE mobile results:\n' + format(results.violations));
  expect(results.violations).toEqual([]);

  // Filtros, limpiar y detalle en móvil sin desbordamiento horizontal
  await page.getByTestId('invoice-search').fill('zzz-sin-coincidencias');
  await expect(page.getByTestId('invoice-row')).toHaveCount(0);
  expect(await overflow()).toBeLessThanOrEqual(1);
  await page.getByTestId('invoice-clear-filters').click();
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);
  expect(await overflow()).toBeLessThanOrEqual(1);
  await page.getByTestId('invoice-toggle').first().click();
  await expect(page.getByTestId('invoice-detail')).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(1);
  await page.getByTestId('invoice-toggle').first().click();

  await page.getByTestId('tab-payments').click();
  await expect(page.getByTestId('payment-row').first()).toBeVisible();
  await page.getByTestId('payment-search').fill('13-rep-totales-mal');
  await expect(page.getByTestId('payment-row')).toHaveCount(1);
  await expect(page.getByTestId('payment-alerts-cell').first()).toContainText(
    'R10:TOTALES_INCONSISTENTES',
  );
  expect(await overflow()).toBeLessThanOrEqual(1);
  await page.getByTestId('payment-clear-filters').click();

  await page.getByTestId('tab-alerts').click();
  await expect(page.getByTestId('rule-summary')).toBeVisible();
  await page.getByTestId('alert-rule').selectOption('R08');
  await expect(page.getByTestId('alert-row')).toHaveCount(3);
  expect(await overflow()).toBeLessThanOrEqual(1);
  const alerts = await new AxeBuilder({ page }).withTags(tags).analyze();
  if (alerts.violations.length) throw new Error('AXE mobile alerts:\n' + format(alerts.violations));
  expect(alerts.violations).toEqual([]);
});

test('WCAG 1.4.12 espaciado de texto: sin pérdida de contenido ni overflow a 1280/320 px', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const spacing =
    '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  for (const viewport of [
    { width: 1280, height: 900 },
    { width: 320, height: 640 },
  ]) {
    await page.setViewportSize(viewport);
    // Volver a la misma dirección con # no recarga la página.
    await page.goto('about:blank');
    await page.goto(REP);
    await page.addStyleTag({ content: spacing });
    expect(await overflow()).toBeLessThanOrEqual(1);
    await expect(page.getByTestId('dropzone')).toBeVisible();
    await expect(page.getByTestId('pick-files')).toBeVisible();
    // También con el detalle de reglas abierto
    await page.locator('details.rules summary').click();
    expect(await overflow()).toBeLessThanOrEqual(1);
    await page.locator('details.rules summary').click();
    await page.getByTestId('demo-btn').click();
    await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
    await page.addStyleTag({ content: spacing });
    expect(await overflow()).toBeLessThanOrEqual(1);
    await expect(page.getByTestId('summary')).toBeVisible();
    await expect(page.getByTestId('invoice-row').first()).toBeVisible();
    await page.getByTestId('tab-payments').click();
    expect(await overflow()).toBeLessThanOrEqual(1);
    await page.getByTestId('tab-alerts').click();
    await expect(page.getByTestId('rule-summary')).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(1);
  }
});

test('lote mixto: archivos no XML se ignoran y se informan sin afectar la conciliación', async ({
  page,
}) => {
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  const factura = fs.readFileSync('fixtures/xml/01-pagada-total/factura.xml', 'utf8');
  const rep = fs.readFileSync('fixtures/xml/01-pagada-total/rep.xml', 'utf8');
  await page.evaluate(
    ([f, r]) => {
      const dt = new DataTransfer();
      dt.items.add(new File([f], 'factura.xml', { type: 'application/xml' }));
      dt.items.add(new File([r], 'rep.xml', { type: 'application/xml' }));
      dt.items.add(new File(['notas'], 'notas.txt', { type: 'text/plain' }));
      dt.items.add(new File(['%PDF-1.4'], 'comprobante.pdf', { type: 'application/pdf' }));
      document.querySelector('[data-testid="dropzone"]')!.dispatchEvent(
        new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }),
      );
    },
    [factura, rep],
  );
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('status')).toContainText('1 factura(s)');
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  await expect(page.getByTestId('invoice-row')).toHaveAttribute('data-status', 'PAGADA');
  await expect(page.getByTestId('process-time')).toContainText('2 archivo(s) no XML ignorados');
});

test('un nuevo lote colapsa detalles expandidos y conserva la factura filtrada actualizada', async ({
  page,
}) => {
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  const firstRow = page.getByTestId('invoice-row').first();
  const uuid = await firstRow.getAttribute('data-uuid');
  await page.getByTestId('invoice-toggle').first().click();
  await expect(page.getByTestId('invoice-detail')).toBeVisible();
  await page.getByTestId('file-input').setInputFiles('fixtures/xml/01-pagada-total/factura.xml');
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  await expect(page.getByTestId('invoice-row')).toHaveAttribute('data-uuid', uuid!);
  await expect(page.getByTestId('invoice-detail')).toHaveCount(0);
});

test('teclado: skip link, orden, filtros, detalle y enlaces se operan sin ratón', async ({
  page,
}) => {
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');

  // Skip link visible al tabular y mueve el foco al contenido principal
  await page.keyboard.press('Tab');
  const skip = page.locator('a.skip-link');
  await expect(skip).toBeFocused();
  await skip.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
  // Saltar al contenido no cambia de sección
  await expect(page.getByTestId('vista-rep')).toBeVisible();

  // Cargar demo con Enter desde el botón enfocado
  await page.getByTestId('demo-btn').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);

  // Ordenar por Total con Enter alterna asc/desc
  const totalSort = page.locator('button[data-sort="total"]').first();
  await totalSort.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('th[data-sort-key="total"]')).toHaveAttribute('aria-sort', 'ascending');
  await page.keyboard.press('Enter');
  await expect(page.locator('th[data-sort-key="total"]')).toHaveAttribute('aria-sort', 'descending');

  // Abrir y cerrar detalle con Enter
  const firstToggle = page.getByTestId('invoice-toggle').first();
  await firstToggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('invoice-toggle').first()).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('invoice-detail')).toBeVisible();
  await page.getByTestId('invoice-toggle').first().press('Enter');
  await expect(page.getByTestId('invoice-toggle').first()).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('invoice-detail')).toHaveCount(0);

  // Filtro de regla y limpiar filtros con Enter; el foco pasa a la búsqueda
  await page.getByTestId('invoice-alerts').selectOption('R08');
  await expect(page.getByTestId('invoice-row')).toHaveCount(2);
  const clearBtn = page.getByTestId('invoice-clear-filters');
  await clearBtn.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);
  await expect(page.getByTestId('invoice-search')).toBeFocused();

  // Pestañas con teclado (End) y enlace de alerta con Enter
  await page.getByTestId('tab-invoices').focus();
  await page.keyboard.press('End');
  await expect(page.getByTestId('tab-alerts')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('alert-rule').selectOption('R08');
  const alertLink = page.getByTestId('alert-open-invoice').first();
  await alertLink.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('tab-invoices')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  await expect(page.getByTestId('invoice-detail')).toBeVisible();
  await expect(page.getByTestId('invoice-toggle')).toBeFocused();
});

test('axe-core con reglas abiertas y Pagos filtrados en modo oscuro', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await page.locator('details.rules summary').click();
  await expect(page.locator('.rules-list')).toBeVisible();
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
  const checkAxe = async (label: string) => {
    const res = await new AxeBuilder({ page }).withTags(tags).analyze();
    if (res.violations.length) {
      throw new Error(
        `AXE ${label}:\n` +
          res.violations.map((v) => `${v.id} [${v.impact}] ${v.help}`).join('\n'),
      );
    }
    expect(res.violations).toEqual([]);
  };
  await checkAxe('reglas abiertas en oscuro');
  await page.getByTestId('tab-payments').click();
  await page.getByTestId('payment-alerts').selectOption('__CON__');
  await expect(page.getByTestId('payment-row').first()).toBeVisible();
  await checkAxe('pagos filtrados en oscuro');
});

test('recuperación tras selección sin XML: error claro y la demo siguiente funciona', async ({
  page,
}) => {
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  await page.getByTestId('file-input').setInputFiles({
    name: 'solo-notas.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('no es un xml', 'utf8'),
  });
  await expect(page.getByTestId('status')).toContainText('No se encontraron archivos .xml');
  await expect(page.getByTestId('status-bar')).toHaveClass(/error/);
  await expect(page.getByTestId('results')).toBeHidden();
  // La demo posterior se procesa normalmente y limpia el estado de error
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('status-bar')).toHaveClass(/done/);
  await expect(page.getByTestId('results')).toBeVisible();
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);
});

test('lote mixto en una sola carga: ZIP con XML + XML suelto + archivo no XML', async ({
  page,
}) => {
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  const f02 = fs.readFileSync('fixtures/xml/02-parcialidad-1de2/factura.xml', 'utf8');
  const r02 = fs.readFileSync('fixtures/xml/02-parcialidad-1de2/rep.xml', 'utf8');
  const f05 = fs.readFileSync('fixtures/xml/05-sin-rep/factura.xml', 'utf8');
  const zip = zipSync({
    'parcial/factura.xml': strToU8(f02),
    'parcial/rep.xml': strToU8(r02),
  });
  await page.getByTestId('file-input').setInputFiles([
    { name: 'parcial.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) },
    { name: 'sin-rep.xml', mimeType: 'application/xml', buffer: Buffer.from(f05, 'utf8') },
    { name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('no xml', 'utf8') },
  ]);
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('status')).toContainText('2 factura(s), 1 REP');
  await expect(page.getByTestId('process-time')).toContainText('1 archivo(s) no XML ignorados');
  await expect(page.getByTestId('invoice-row')).toHaveCount(2);
  const statuses = await page.$$eval('[data-testid="invoice-row"]', (rows) =>
    rows.map((r) => (r as HTMLElement).dataset.status).sort(),
  );
  expect(statuses).toEqual(['PARCIAL', 'SIN_REP']);
});

test('filtro por RFC de emisor o receptor y limpieza de filtros', async ({ page }) => {
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  const rfcSel = page.getByTestId('invoice-rfc');
  const options = await rfcSel.locator('option').allTextContents();
  expect(options).toContain('AAA010101AAA');
  expect(options).toContain('BBB010101BBB');
  await rfcSel.selectOption('AAA010101AAA');
  const rowsAaa = page.getByTestId('invoice-row');
  const countAaa = await rowsAaa.count();
  expect(countAaa).toBeGreaterThan(0);
  expect((await rowsAaa.allInnerTexts()).every((t) => t.includes('AAA010101AAA'))).toBe(true);
  await rfcSel.selectOption('BBB010101BBB');
  const textsBbb = await page.getByTestId('invoice-row').allInnerTexts();
  expect(textsBbb.length).toBeGreaterThan(0);
  expect(textsBbb.every((t) => t.includes('BBB010101BBB'))).toBe(true);
  await page.getByTestId('invoice-search').fill('10001000');
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  await page.getByTestId('invoice-clear-filters').click();
  await expect(page.getByTestId('invoice-rfc')).toHaveValue('');
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);
});

test('zoom de texto 200% a 1280 px: sin desbordamiento horizontal y UI usable', async ({
  page,
}) => {
  await page.goto(REP);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('dropzone')).toBeVisible();
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  expect(await overflow()).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('summary')).toBeVisible();
  await expect(page.getByTestId('invoice-row').first()).toBeVisible();
  await page.getByTestId('tab-payments').click();
  expect(await overflow()).toBeLessThanOrEqual(1);
  await page.getByTestId('tab-alerts').click();
  expect(await overflow()).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('rule-summary')).toBeVisible();
});

test('atajos de teclado: / enfoca búsqueda de Facturas y Escape la limpia', async ({ page }) => {
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await page.getByTestId('tab-alerts').click();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('/');
  await expect(page.getByTestId('tab-invoices')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('invoice-search')).toBeFocused();
  await page.keyboard.type('10001000-0000-4000-8000-000000000001');
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('invoice-search')).toHaveValue('');
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);
  await expect(page.getByTestId('invoice-search')).toBeFocused();
  // Escribir '/' dentro de un campo no dispara el atajo
  await page.keyboard.type('/');
  await expect(page.getByTestId('invoice-search')).toHaveValue('/');
  // Escape en búsqueda de Pagos también limpia
  await page.getByTestId('tab-payments').click();
  await page.getByTestId('payment-search').fill('13-rep-totales-mal');
  await expect(page.getByTestId('payment-row')).toHaveCount(1);
  await page.getByTestId('payment-search').press('Escape');
  await expect(page.getByTestId('payment-search')).toHaveValue('');
  await expect(page.getByTestId('payment-row')).toHaveCount(30);
});

test('prefers-reduced-motion: transiciones/animaciones reducidas y scroll automático', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  const res = await page.evaluate(() => {
    const dur = (sel: string) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      return getComputedStyle(el).transitionDuration;
    };
    const peak = (value: string | null) =>
      Math.max(
        ...(value ?? '0s')
          .split(',')
          .map((v) => (v.trim().endsWith('ms') ? parseFloat(v) / 1000 : parseFloat(v) || 0)),
      );
    return {
      drop: peak(dur('.dropzone')),
      btn: peak(dur('.btn')),
      scroll: getComputedStyle(document.documentElement).scrollBehavior,
    };
  });
  expect(res.drop).toBeLessThanOrEqual(0.001);
  expect(res.btn).toBeLessThanOrEqual(0.001);
  expect(res.scroll).toBe('auto');
  // La funcionalidad sigue intacta con movimiento reducido
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('invoice-row')).toHaveCount(30);
});

test('accesibilidad 320px y estados filtrados: sin desbordamiento y axe WCAG 2 A/AA', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 320, height: 640 });
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
  const assertAxe = async (label: string) => {
    const res = await new AxeBuilder({ page }).withTags(tags).analyze();
    if (res.violations.length) {
      throw new Error(
        `AXE 320 ${label}:\n` +
          res.violations.map((v) => `${v.id} [${v.impact}] ${v.help}`).join('\n'),
      );
    }
    expect(res.violations).toEqual([]);
  };
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  await page.goto(REP);
  expect(await overflow()).toBeLessThanOrEqual(1);
  await assertAxe('inicio');

  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  expect(await overflow()).toBeLessThanOrEqual(1);
  await assertAxe('demo');

  // Facturas filtradas por estado + detalle expandido
  await page.getByTestId('invoice-status').selectOption('REVISAR');
  await expect(page.getByTestId('invoice-row').first()).toBeVisible();
  await page.getByTestId('invoice-toggle').first().click();
  await expect(page.getByTestId('invoice-detail')).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(1);
  await assertAxe('facturas filtradas y detalle');

  // Estado vacío de filtros
  await page.getByTestId('invoice-search').fill('zzz-sin-resultados');
  await expect(page.getByTestId('invoice-row')).toHaveCount(0);
  expect(await overflow()).toBeLessThanOrEqual(1);
  await assertAxe('estado vacío');

  // Pagos filtrados con alertas REP
  await page.getByTestId('tab-payments').click();
  await page.getByTestId('payment-alerts').selectOption('__CON__');
  await expect(page.getByTestId('payment-row').first()).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(1);
  await assertAxe('pagos filtrados');

  // Alertas filtradas por regla y ordenadas
  await page.getByTestId('tab-alerts').click();
  await page.getByTestId('alert-rule').selectOption('R08');
  await page.locator('button[data-alert-sort="severity"]').click();
  await expect(page.getByTestId('alert-row')).toHaveCount(3);
  expect(await overflow()).toBeLessThanOrEqual(1);
  await assertAxe('alertas filtradas y ordenadas');
});

test('modo oscuro automático: paleta oscura, axe WCAG 2 A/AA en escritorio/móvil e impresión clara', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
  const format = (violations: any[]) =>
    violations
      .map(
        (v) =>
          `${v.id} [${v.impact}] ${v.help}: ${v.nodes
            .map((n: any) => n.target.join(' '))
            .join(' | ')}`,
      )
      .join('\n');
  const assertAxe = async (label: string) => {
    const res = await new AxeBuilder({ page }).withTags(tags).analyze();
    if (res.violations.length) throw new Error(`AXE dark ${label}:\n` + format(res.violations));
    expect(res.violations).toEqual([]);
  };

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  const bg = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  expect(bg).toBe('rgb(12, 20, 31)');
  await assertAxe('initial');

  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await assertAxe('results');

  await page.getByTestId('tab-alerts').click();
  await expect(page.getByTestId('rule-summary')).toBeVisible();
  await assertAxe('alerts');

  // Móvil en modo oscuro
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('tab-invoices').click();
  await expect(page.getByTestId('panel-invoices')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await assertAxe('mobile results');

  // Impresión: debe usar paleta clara aunque el sistema esté en oscuro
  await page.emulateMedia({ media: 'print' });
  const printColors = await page.evaluate(() => ({
    bg: getComputedStyle(document.body).backgroundColor,
    color: getComputedStyle(document.body).color,
    thColor: getComputedStyle(document.querySelector('table.data th')!).color,
    thBg: getComputedStyle(document.querySelector('table.data th')!).backgroundColor,
  }));
  expect(printColors.bg).toBe('rgb(255, 255, 255)');
  expect(printColors.color).toBe('rgb(0, 0, 0)');
  expect(printColors.thColor).toBe('rgb(0, 0, 0)');
  await expect(page.locator('.print-heading')).toHaveCount(3);
  await expect(page.locator('.print-heading').first()).toBeVisible();
  await page.emulateMedia({ media: 'screen', colorScheme: 'dark' });
});

test('página de privacidad estática: navegación local, CSP, axe-core y sin red', async ({ page }) => {
  await page.goto(REP);
  // Sin almacenamiento persistente ni cookies
  const storage = await page.evaluate(() => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookie: document.cookie,
  }));
  expect(storage).toEqual({ local: 0, session: 0, cookie: '' });
  // La CSP bloquea scripts inline insertados dinámicamente
  const inlineBlocked = await page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const s = document.createElement('script');
        s.textContent = 'window.__inlineRan = true;';
        document.head.appendChild(s);
        setTimeout(() => {
          const ran = Boolean((window as any).__inlineRan);
          s.remove();
          resolve(!ran);
        }, 50);
      }),
  );
  expect(inlineBlocked).toBe(true);
  const privacyLink = page.locator('footer.foot a', { hasText: 'Privacidad del sitio' });
  await expect(privacyLink).toHaveAttribute('href', './privacidad.html');
  const privacyRequests: string[] = [];
  page.on('request', (req) => privacyRequests.push(req.url()));
  await privacyLink.click();
  await expect(page).toHaveURL(/\/privacidad\.html$/);
  await expect(page.locator('h1')).toContainText('Privacidad — rep-check');
  await expect(page.locator('main')).toContainText(/ninguna\s+petición\s+de\s+red/);
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(csp).toContain("connect-src 'none'");
  expect(csp).toContain("script-src 'self'");
  // La página de privacidad solo solicita su propio documento local (sin assets externos)
  expect(privacyRequests.every((url) => url.startsWith('http://127.0.0.1:4173/'))).toBe(true);
  expect(privacyRequests.filter((url) => !url.endsWith('/privacidad.html'))).toEqual([]);
  await expect(page.locator('main')).toBeVisible();
  const res = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  if (res.violations.length) {
    throw new Error(
      'AXE privacidad:\n' +
        res.violations
          .map((v) => `${v.id} [${v.impact}] ${v.help}`)
          .join('\n'),
    );
  }
  expect(res.violations).toEqual([]);

  // La página de privacidad también pasa axe y no desborda en modo oscuro/móvil
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 390, height: 844 });
  const darkRes = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  if (darkRes.violations.length) {
    throw new Error(
      'AXE privacidad oscuro/móvil:\n' +
        darkRes.violations
          .map((v) => `${v.id} [${v.impact}] ${v.help}`)
          .join('\n'),
    );
  }
  expect(darkRes.violations).toEqual([]);
  const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(darkBg).not.toBe('rgb(242, 245, 250)');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByRole('link', { name: 'Volver a rep-check' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('dropzone')).toBeVisible();
});

test('desde Alertas se abre el detalle de la factura relacionada en Facturas', async ({
  page,
}) => {
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await page.getByTestId('tab-alerts').click();
  await page.getByTestId('alert-rule').selectOption('R08');
  await expect(page.getByTestId('alert-row')).toHaveCount(3);
  const openBtn = page.getByTestId('alert-open-invoice').first();
  const targetUuid = await openBtn.getAttribute('data-uuid');
  expect(targetUuid).toMatch(/^[0-9A-F-]{36}$/);
  await openBtn.click();
  await expect(page.getByTestId('tab-invoices')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('panel-invoices')).toBeVisible();
  await expect(page.getByTestId('invoice-search')).toHaveValue(targetUuid!);
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  await expect(page.getByTestId('invoice-row')).toHaveAttribute('data-uuid', targetUuid!);
  await expect(page.getByTestId('invoice-detail')).toBeVisible();
  await expect(page.getByTestId('invoice-detail')).toContainText(targetUuid!);
  await expect(page.getByTestId('invoice-toggle')).toBeFocused();

  // Alertas sin factura relacionada (UUID huérfano) no ofrecen enlace
  await page.getByTestId('tab-alerts').click();
  await page.getByTestId('alert-rule').selectOption('R05');
  await expect(page.getByTestId('alert-row')).toHaveCount(1);
  await expect(page.getByTestId('alert-open-invoice')).toHaveCount(0);
  await expect(page.getByTestId('alert-row')).toContainText('UUID_HUERFANO');
});

test('desde Pagos se abre el detalle de la factura relacionada y las huérfanas no enlazan', async ({
  page,
}) => {
  await page.goto(REP);
  await page.getByTestId('demo-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await page.getByTestId('tab-payments').click();
  const link = page.getByTestId('payment-open-invoice').first();
  await expect(link).toBeVisible();
  const targetUuid = await link.getAttribute('data-uuid');
  expect(targetUuid).toMatch(/^[0-9A-F-]{36}$/);
  await link.click();
  await expect(page.getByTestId('tab-invoices')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('panel-invoices')).toBeVisible();
  await expect(page.getByTestId('invoice-search')).toHaveValue(targetUuid!);
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  await expect(page.getByTestId('invoice-row')).toHaveAttribute('data-uuid', targetUuid!);
  await expect(page.getByTestId('invoice-detail')).toBeVisible();
  await expect(page.getByTestId('invoice-toggle')).toBeFocused();

  // REP aislado: su factura no está en el lote, no debe ofrecer enlace
  await page.getByTestId('file-input').setInputFiles('fixtures/xml/11-parcialidad-desordenada/rep.xml');
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await page.getByTestId('tab-payments').click();
  await expect(page.getByTestId('payment-row')).toHaveCount(1);
  await expect(page.getByTestId('payment-open-invoice')).toHaveCount(0);
  await expect(page.getByTestId('payment-row')).toContainText(
    '10011000-0000-4000-8000-000000000001',
  );
});

test('límite de archivo en UI: un XML mayor a 5 MB se reporta como R01:ARCHIVO_GRANDE', async ({
  page,
}) => {
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  await page.getByTestId('file-input').setInputFiles({
    name: 'enorme.xml',
    mimeType: 'application/xml',
    buffer: Buffer.alloc(5_000_001, 'x'),
  });
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('status')).toContainText('0 factura(s)');
  await expect(page.getByTestId('invoice-row')).toHaveCount(0);
  await page.getByTestId('tab-alerts').click();
  await expect(page.getByTestId('alert-row')).toHaveCount(1);
  await expect(page.getByTestId('alert-row')).toContainText('R01:ARCHIVO_GRANDE');
  await expect(page.getByTestId('alert-row')).toContainText('enorme.xml');
});

test('seguridad de renderizado: nombres y datos maliciosos se muestran como texto sin XSS', async ({
  page,
}) => {
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  const factura = fs.readFileSync('fixtures/xml/01-pagada-total/factura.xml', 'utf8');
  const conHtml = factura.replace(
    'Folio="1001"',
    'Folio="&lt;img src=x onerror=&quot;window.__xss2=1&quot;&gt;"',
  );
  await page.getByTestId('file-input').setInputFiles({
    name: '<img src=x onerror="window.__xss=1">.xml',
    mimeType: 'application/xml',
    buffer: Buffer.from(conHtml, 'utf8'),
  });
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('invoice-row')).toHaveCount(1);
  const row = page.getByTestId('invoice-row').first();
  await expect(row).toContainText('<img src=x onerror="window.__xss=1">.xml');
  await expect(row).toContainText('<img src=x onerror="window.__xss2=1">');
  expect(await page.locator('[data-testid="invoice-row"] img').count()).toBe(0);
  const xss = await page.evaluate(() => ({
    one: (window as any).__xss ?? null,
    two: (window as any).__xss2 ?? null,
  }));
  expect(xss).toEqual({ one: null, two: null });
  const inlineScripts = await page.evaluate(
    () => document.querySelectorAll('script:not([src])').length,
  );
  expect(inlineScripts).toBe(0);
});

test('paginación incremental en Alertas: 305 alertas muestran 300 y luego 305', async ({
  page,
}) => {
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  await page.evaluate(() => {
    const dt = new DataTransfer();
    for (let i = 1; i <= 305; i++) {
      dt.items.add(new File(['<'], `roto_${i}.xml`, { type: 'application/xml' }));
    }
    document.querySelector('[data-testid="dropzone"]')!.dispatchEvent(
      new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }),
    );
  });
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  await expect(page.getByTestId('status')).toContainText('305 alerta(s)');
  await page.getByTestId('tab-alerts').click();
  await expect(page.getByTestId('alert-row')).toHaveCount(300);
  await expect(page.getByTestId('alert-count')).toContainText('mostrando 300');
  await expect(page.getByTestId('alert-more')).toContainText('Mostrar 5 más');
  await page.getByTestId('alert-more').click();
  await expect(page.getByTestId('alert-row')).toHaveCount(305);
  await expect(page.getByTestId('alert-more')).toHaveCount(0);
  await expect(page.getByTestId('alert-count')).not.toContainText('mostrando');
});

test('rendimiento UI: 5,000 XML arrastrados se procesan en menos de 10 segundos', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto(REP);
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');

  await page.evaluate(() => {
    const pad12 = (n: number) => String(n).padStart(12, '0');
    const dt = new DataTransfer();
    const makeFile = (name: string, text: string) =>
      new File([text], name, { type: 'application/xml' });
    for (let i = 1; i <= 2500; i++) {
      const invUuid = `11000000-0000-4000-8000-${pad12(i)}`;
      const repUuid = `21000000-0000-4000-8000-${pad12(i)}`;
      const invoice = `<?xml version="1.0" encoding="UTF-8"?><cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Serie="A" Folio="${i}" Fecha="2026-01-10T10:00:00" SubTotal="100.00" Moneda="MXN" Total="116.00" TipoDeComprobante="I" Exportacion="01" MetodoPago="PPD" FormaPago="99" LugarExpedicion="64000"><cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMISORA PRUEBA" RegimenFiscal="601"/><cfdi:Receptor Rfc="BBB010101BBB" Nombre="RECEPTOR PRUEBA" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="603" UsoCFDI="G03"/><cfdi:Conceptos/><cfdi:Complemento><tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="1.1" UUID="${invUuid}" FechaTimbrado="2026-01-10T10:01:00" RfcProvCertif="SAT970701NN3" SelloCFD="x" NoCertificadoSAT="00001000000500000000" SelloSAT="x"/></cfdi:Complemento></cfdi:Comprobante>`;
      const rep = `<?xml version="1.0" encoding="UTF-8"?><cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Serie="P" Folio="${i}" Fecha="2026-01-15T12:05:00" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" Exportacion="01" LugarExpedicion="64000"><cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMISORA PRUEBA" RegimenFiscal="601"/><cfdi:Receptor Rfc="BBB010101BBB" Nombre="RECEPTOR PRUEBA" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="603" UsoCFDI="CP01"/><cfdi:Conceptos/><cfdi:Complemento><pago20:Pagos xmlns:pago20="http://www.sat.gob.mx/Pagos20" Version="2.0"><pago20:Totales MontoTotalPagos="116.00"/><pago20:Pago FechaPago="2026-01-15T12:00:00" FormaDePagoP="03" MonedaP="MXN" TipoCambioP="1" Monto="116.00"><pago20:DoctoRelacionado IdDocumento="${invUuid}" Serie="A" Folio="${i}" MonedaDR="MXN" EquivalenciaDR="1" NumParcialidad="1" ImpSaldoAnt="116.00" ImpPagado="116.00" ImpSaldoInsoluto="0.00" ObjetoImpDR="02"/></pago20:Pago></pago20:Pagos><tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="1.1" UUID="${repUuid}" FechaTimbrado="2026-01-15T12:06:00" RfcProvCertif="SAT970701NN3" SelloCFD="x" NoCertificadoSAT="00001000000500000000" SelloSAT="x"/></cfdi:Complemento></cfdi:Comprobante>`;
      dt.items.add(makeFile(`facturas/factura_${i}.xml`, invoice));
      dt.items.add(makeFile(`reps/rep_${i}.xml`, rep));
    }
    const dropzone = document.querySelector('[data-testid="dropzone"]')!;
    (window as any).__dropStart = performance.now();
    dropzone.dispatchEvent(
      new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }),
    );
  });

  await page.waitForFunction(
    () => document.querySelector('[data-testid="status"]')?.textContent?.includes('Listo:'),
    null,
    { timeout: 30_000 },
  );
  const elapsed = await page.evaluate(
    () => performance.now() - ((window as any).__dropStart as number),
  );
  console.log(`[e2e-perf] 5,000 XML en UI: ${elapsed.toFixed(0)} ms`);
  await expect(page.getByTestId('status')).toContainText('2500 factura(s)');
  await expect(page.getByTestId('status')).toContainText('5000 XML procesados');
  expect(elapsed).toBeLessThan(10_000);
  const facturasValue = page.locator('[data-testid="summary"] .stat .value').first();
  await expect(facturasValue).toHaveAttribute('data-raw', '2500');

  // Paginación incremental: 300 filas iniciales y +300 con "Mostrar más"
  await expect(page.getByTestId('invoice-row')).toHaveCount(300);
  await expect(page.getByTestId('invoice-count')).toContainText('mostrando 300');
  await page.getByTestId('invoice-more').click();
  await expect(page.getByTestId('invoice-row')).toHaveCount(600);
  await expect(page.getByTestId('invoice-count')).toContainText('mostrando 600');
  await expect(page.getByTestId('invoice-more')).toContainText('Mostrar 300 más');

  await page.getByTestId('tab-payments').click();
  await expect(page.getByTestId('payment-row')).toHaveCount(300);
  await page.getByTestId('payment-more').click();
  await expect(page.getByTestId('payment-row')).toHaveCount(600);
});
