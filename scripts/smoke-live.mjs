#!/usr/bin/env node
/**
 * Smoke suite completo contra el sitio publicado (o REP_CHECK_URL).
 * Uso: npm run smoke:live
 * Verifica demo, filtros, pestañas, detalle, enlaces, portapapeles, Excel/JSON/ZIP,
 * privacidad (0 peticiones), CSP, manifest, privacidad.html y móvil 390x844.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { unzipSync, strFromU8 } from 'fflate';
import ExcelJS from 'exceljs';
import Ajv from 'ajv';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL = process.env.REP_CHECK_URL || 'https://diegocraft26.github.io/rep-check/';
/** Sección de la conciliación PPD contra REP. */
const REP = `${URL}#rep`;
const schema = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs', 'schema-conciliacion-v1.json'), 'utf-8'),
);
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail: String(detail).slice(0, 200) });
  if (!ok) throw new Error(`FALLO ${name}${detail ? ': ' + detail : ''}`);
}

async function demo(page) {
  await page.goto(REP, { waitUntil: 'load', timeout: 60_000 });
  await page.getByTestId('status').waitFor();
  await page.getByTestId('demo-btn').click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="status"]')?.textContent?.includes('Listo:'),
    null,
    { timeout: 30_000 },
  );
  await page.getByTestId('status').waitFor();
}

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') pageErrors.push(m.text());
  });

  await page.goto(REP, { waitUntil: 'load', timeout: 60_000 });
  check('título', (await page.title()).includes('rep-check'));
  check('CSP connect-src none', ((await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')) || '').includes("connect-src 'none'"));
  check('manifest local', (await page.locator('link[rel="manifest"]').getAttribute('href')) === './manifest.webmanifest');
  check('manifest HTTP 200', (await page.request.get(new globalThis.URL('./manifest.webmanifest', URL).href)).status() === 200);
  check('icono HTTP 200', (await page.request.get(new globalThis.URL('./icon.svg', URL).href)).status() === 200);
  check('noscript presente', (await (await page.request.get(URL)).text()).includes('<noscript>'));

  await page.getByTestId('demo-btn').click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="status"]')?.textContent?.includes('Listo:'),
    null,
    { timeout: 30_000 },
  );
  check('demo 30 facturas', (await page.getByTestId('invoice-row').count()) === 30);
  check('resumen 8 tarjetas', (await page.locator('[data-testid="summary"] .stat').count()) === 8);
  check('alertas 24', (await page.locator('[data-testid="summary"] .stat .value').nth(4).getAttribute('data-raw')) === '24');

  // Filtros y limpiar
  await page.getByTestId('invoice-status').selectOption('SIN_REP');
  const sinRep = await page.getByTestId('invoice-row').count();
  check('filtro SIN_REP', sinRep === 2, sinRep);
  await page.getByTestId('invoice-clear-filters').click();
  check('limpiar filtros restaura 30', (await page.getByTestId('invoice-row').count()) === 30);
  await page.getByTestId('invoice-alerts').selectOption('R08');
  check('filtro regla R08 = 2', (await page.getByTestId('invoice-row').count()) === 2);
  await page.getByTestId('invoice-clear-filters').click();

  // Detalle
  await page.getByTestId('invoice-toggle').first().click();
  check('detalle visible', await page.getByTestId('invoice-detail').isVisible());
  await page.getByTestId('invoice-toggle').first().click();

  // Alerta -> factura
  await page.getByTestId('tab-alerts').click();
  await page.getByTestId('alert-rule').selectOption('R08');
  check('alertas R08 = 3', (await page.getByTestId('alert-row').count()) === 3);
  await page.getByTestId('alert-open-invoice').first().click();
  check('enlace alerta abre factura', (await page.getByTestId('invoice-row').count()) === 1 && (await page.getByTestId('invoice-detail').isVisible()));
  await page.getByTestId('invoice-clear-filters').click();

  // Pagos
  await page.getByTestId('tab-payments').click();
  await page.getByTestId('payment-search').fill('13-rep-totales-mal');
  check('pago R10 localizado', (await page.getByTestId('payment-row').count()) === 1 && (await page.getByTestId('payment-alerts-cell').first().textContent()).includes('R10:TOTALES_INCONSISTENTES'));
  await page.getByTestId('payment-clear-filters').click();
  check('pagos restaurados', (await page.getByTestId('payment-row').count()) === 30);

  // Copiar resumen (portapapeles local)
  await page.getByTestId('tab-invoices').click();
  await page.getByTestId('invoice-toggle').first().click();
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new globalThis.URL(URL).origin });
  await page.getByTestId('copy-summary-btn').click();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check('copiar resumen', clip.includes('rep-check — Conciliación CFDI 4.0 PPD') && clip.includes('Facturado (MXN): $324800.00') && clip.includes('- R05'));
  await page.getByTestId('invoice-toggle').first().click();

  // Excel
  const [xlsxDl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-btn').click()]);
  const xlsxBuf = fs.readFileSync(await xlsxDl.path());
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlsxBuf);
  check('XLSX 3 hojas', wb.worksheets.map((w) => w.name).join('|') === 'Resumen y Facturas|Pagos|Alertas', wb.worksheets.map((w) => w.name).join('|'));
  check('XLSX tamaño', xlsxBuf.length > 10_000, xlsxBuf.length);

  // JSON
  const [jsonDl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-json-btn').click()]);
  const data = JSON.parse(fs.readFileSync(await jsonDl.path(), 'utf-8'));
  check('JSON schema v1', validate(data), JSON.stringify(validate.errors));
  check('JSON totales', data.summary.facturadoMxn === '324800.00' && data.summary.pagadoMxn === '261400.00' && data.summary.saldoMxn === '51800.00');
  check('JSON 30 facturas/24 alertas/1 huérfano', data.invoices.length === 30 && data.alerts.length === 24 && data.orphans.length === 1);

  // Demo ZIP
  const [zipDl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('demo-zip-btn').click()]);
  const zipEntries = unzipSync(new Uint8Array(fs.readFileSync(await zipDl.path())));
  check('ZIP demo 65 XML', Object.keys(zipEntries).length === 65 && Object.keys(zipEntries).includes('01-pagada-total/factura.xml'));
  check('sin errores de página', pageErrors.length === 0, pageErrors.join('; '));

  // Privacidad: 0 peticiones al procesar/exportar
  const p2 = await context.newPage();
  await p2.goto(REP, { waitUntil: 'load', timeout: 60_000 });
  await p2.getByTestId('status').waitFor();
  const reqs = [];
  p2.on('request', (r) => reqs.push(r.url()));
  await p2.getByTestId('demo-btn').click();
  await p2.waitForFunction(
    () => document.querySelector('[data-testid="status"]')?.textContent?.includes('Listo:'),
    null,
    { timeout: 30_000 },
  );
  await Promise.all([p2.waitForEvent('download'), p2.getByTestId('export-json-btn').click()]);
  check('0 peticiones al procesar/exportar', reqs.length === 0, reqs.join('; '));
  const extBlocked = await p2.evaluate(async () => {
    try {
      await fetch('https://example.com/');
      return false;
    } catch {
      return true;
    }
  });
  check('fetch externo bloqueado por CSP', extBlocked);
  await p2.close();

  // Privacidad.html
  const p3 = await context.newPage();
  const reqs3 = [];
  p3.on('request', (r) => reqs3.push(r.url()));
  await p3.goto(new globalThis.URL('./privacidad.html', URL).href, { waitUntil: 'load', timeout: 60_000 });
  check('privacidad.html título', (await p3.locator('h1').textContent()).includes('Privacidad'));
  check('privacidad.html CSP', ((await p3.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')) || '').includes("connect-src 'none'"));
  check('privacidad.html sin peticiones extra', reqs3.length === 1 && reqs3[0].endsWith('/privacidad.html'), reqs3.join('; '));
  await p3.close();

  // Móvil 390
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pm = await mctx.newPage();
  await demo(pm);
  const overflow = async () => pm.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('móvil sin overflow', (await overflow()) <= 1);
  await pm.getByTestId('invoice-toggle').first().click();
  check('móvil detalle sin overflow', (await pm.getByTestId('invoice-detail').isVisible()) && (await overflow()) <= 1);
  await mctx.close();

  // 320 px con espaciado de texto WCAG 1.4.12 y reglas abiertas
  const tctx = await browser.newContext({ viewport: { width: 320, height: 640 } });
  const pt = await tctx.newPage();
  await pt.goto(REP, { waitUntil: 'load', timeout: 60_000 });
  await pt.getByTestId('status').waitFor();
  await pt.addStyleTag({
    content:
      '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }',
  });
  await pt.locator('details.rules summary').click();
  const overflow320 = await pt.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('320 text-spacing + reglas sin overflow', overflow320 <= 1, overflow320);
  await tctx.close();

  // Lote mixto: archivos no XML se ignoran y se informan
  const fxctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const pf = await fxctx.newPage();
  await pf.goto(REP, { waitUntil: 'load', timeout: 60_000 });
  await pf.getByTestId('status').waitFor();
  const factura = fs.readFileSync(path.join(ROOT, 'fixtures/xml/01-pagada-total/factura.xml'), 'utf-8');
  const rep = fs.readFileSync(path.join(ROOT, 'fixtures/xml/01-pagada-total/rep.xml'), 'utf-8');
  await pf.evaluate(
    ([f, r]) => {
      const dt = new DataTransfer();
      dt.items.add(new File([f], 'factura.xml', { type: 'application/xml' }));
      dt.items.add(new File([r], 'rep.xml', { type: 'application/xml' }));
      dt.items.add(new File(['notas'], 'notas.txt', { type: 'text/plain' }));
      dt.items.add(new File(['%PDF-1.4'], 'comprobante.pdf', { type: 'application/pdf' }));
      document.querySelector('[data-testid="dropzone"]').dispatchEvent(
        new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }),
      );
    },
    [factura, rep],
  );
  await pf.waitForFunction(
    () => document.querySelector('[data-testid="status"]')?.textContent?.includes('Listo:'),
    null,
    { timeout: 30_000 },
  );
  check('lote mixto 1 PAGADA', (await pf.getByTestId('invoice-row').count()) === 1 && (await pf.getByTestId('invoice-row').getAttribute('data-status')) === 'PAGADA');
  check('lote mixto 2 no-XML ignorados', ((await pf.getByTestId('process-time').textContent()) || '').includes('2 archivo(s) no XML ignorados'));
  await fxctx.close();

  console.log(JSON.stringify({ url: URL, checks: results.length, passed: results.filter((r) => r.ok).length, details: results }, null, 2));
} finally {
  await browser.close();
}
