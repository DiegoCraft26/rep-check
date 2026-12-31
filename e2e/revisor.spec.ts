import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import fs from 'node:fs';

const ETIQUETAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const PESTANAS = ['alertas', 'totales', 'comprobantes', 'reporte'];

async function demo(page: Page) {
  await page.goto('/');
  await page.getByTestId('demo-revisor-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo: 45 CFDI', { timeout: 30_000 });
}
async function sinFallasDeAccesibilidad(page: Page, donde: string) {
  const r = await new AxeBuilder({ page }).withTags(ETIQUETAS).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`), donde).toEqual([]);
}
const sobra = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('revisor: la demo separa tres clientes y muestra alertas con qué hacer y fuente', async ({ page }) => {
  await demo(page);
  await expect(page.getByTestId('rv-cliente')).toHaveCount(3);
  await expect(page.getByTestId('vista-rep')).toBeHidden();
  const grupos = page.getByTestId('rv-grupo');
  await expect(grupos.first()).toContainText('Efectivo por más de $2,000');
  await expect(grupos.first()).toContainText('Qué hacer:');
  await expect(grupos.first()).toContainText('LISR, art. 27, fr. III');
  const lista = page.locator('[data-codigo="A15"]');
  await lista.locator('summary').click();
  await expect(lista).toContainText('aparece como «Definitivo»');

  await page.locator('[data-rfc="XXDI010101AA2"]').click();
  await expect(page.locator('#rv-titulo-cliente')).toHaveText('DIANA DISEÑO FICTICIA');
  await page.getByTestId('rv-tab-totales').click();
  await expect(page.getByTestId('rv-resico')).toContainText('1.50%');
});

test('revisor: periodo, filtros y elegir clientes', async ({ page }) => {
  await demo(page);
  await page.getByTestId('rv-desde').selectOption('2026-12');
  await expect(page.getByTestId('rv-lote')).toContainText('Periodo: desde 2026-12');
  await page.getByTestId('rv-hasta').selectOption('2026-11');
  await expect(page.getByTestId('rv-lote')).toContainText('Periodo: 2026-11');
  await page.getByTestId('rv-desde').selectOption('');
  await page.getByTestId('rv-hasta').selectOption('');
  await expect(page.getByTestId('rv-lote')).toContainText('Periodo: todo lo cargado');

  await page.getByTestId('rv-tab-comprobantes').click();
  await page.getByTestId('rv-f-q').fill('acero');
  await expect(page.getByTestId('rv-conteo')).toHaveText('6 comprobantes.');

  await page.getByTestId('rv-elegir').click();
  await page.getByTestId('rv-candidatos').getByRole('checkbox', { name: /DEMETRIO/ }).uncheck();
  await page.getByTestId('rv-aplicar-clientes').click();
  await expect(page.getByTestId('rv-cliente')).toHaveCount(2);
  await expect(page.getByTestId('rv-sin-cliente')).toContainText('7 CFDI no son');
});

test('revisor: Excel de todos y de un cliente, sin peticiones de red', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  const pedidos: string[] = [];
  page.on('request', (r) => pedidos.push(r.url()));
  await page.getByTestId('demo-revisor-btn').click();
  await expect(page.getByTestId('status')).toContainText('Listo:', { timeout: 30_000 });
  for (const [boton, hojas] of [['rv-excel-todos', 12], ['rv-excel-cliente', 10]] as const) {
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), page.getByTestId(boton).click()]);
    expect(d.suggestedFilename()).toMatch(/^revision-cfdi-.+\.xlsx$/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(fs.readFileSync((await d.path())!) as any);
    expect(wb.worksheets.length, boton).toBe(hojas);
    await expect(page.getByTestId(boton)).toBeEnabled();
  }
  expect(pedidos.filter((u) => !u.startsWith('blob:'))).toEqual([]);
});

test('revisor: reporte imprimible con el nombre del despacho, solo del cliente abierto', async ({ page }) => {
  await demo(page);
  await page.getByTestId('rv-tab-reporte').click();
  await page.getByTestId('rv-despacho').fill('Despacho <b>de prueba</b>');
  await page.getByTestId('rv-notas').fill('Falta el estado de cuenta.');
  await expect(page.getByTestId('rv-reporte')).toContainText('Despacho <b>de prueba</b>');
  await page.evaluate(() => {
    window.print = () => {
      window.dispatchEvent(new Event('beforeprint'));
      (window as any).__clase = document.body.className;
      (window as any).__reportes = document.querySelectorAll('#impresion [data-testid="rv-reporte"]').length;
    };
  });
  await page.getByTestId('rv-imprimir').click();
  expect(await page.evaluate(() => [(window as any).__clase, (window as any).__reportes])).toEqual(['imprime-reporte', 1]);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#impresion')).toBeVisible();
  await expect(page.locator('#impresion')).toContainText('No es dictamen ni asesoría fiscal');
  await expect(page.getByTestId('rv-lote')).toBeHidden();
  await expect(page.locator('header.top')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('#impresion')).toBeEmpty();
  await page.getByTestId('rv-imprimir-todos').click();
  expect(await page.evaluate(() => (window as any).__reportes)).toBe(3);
});

test('revisor: la lista 69-B y la metadata se cargan antes o después de los XML', async ({ page }) => {
  await page.goto('/');
  const factura = fs.readFileSync('fixtures/xml/01-pagada-total/factura.xml', 'utf8');
  const emisor = /<cfdi:Emisor[^>]* Rfc="([^"]+)"/.exec(factura)![1];
  await page.getByTestId('file-input').setInputFiles({
    name: 'lista.csv', mimeType: 'text/csv',
    buffer: Buffer.from(`No,RFC,Nombre,Situación del contribuyente\n1,${emisor},X,Presunto\n`, 'latin1'),
  });
  await expect(page.getByTestId('status')).toContainText('Cargada: lista 69-B con 1 registros');
  await page.getByTestId('file-input').setInputFiles('fixtures/xml/01-pagada-total/factura.xml');
  await expect(page.getByTestId('status')).toContainText('Listo: 1 CFDI', { timeout: 30_000 });
  await expect(page.locator('[data-codigo="A15"]').first()).toBeVisible();
});

test('revisor: secciones, enlace para saltar y botón atrás conservan el lote', async ({ page }) => {
  await demo(page);
  await page.getByTestId('nav-rep').click();
  await expect(page.getByTestId('invoice-row')).toHaveCount(36);
  await expect(page.getByTestId('vista-revisor')).toBeHidden();
  await page.goBack();
  await expect(page.getByTestId('rv-lote')).toBeVisible();
  await expect(page.getByTestId('nav-revisor')).toHaveAttribute('aria-current', 'page');
  await page.getByTestId('rv-limpiar').click();
  await expect(page.getByTestId('rv-inicio')).toBeVisible();
});

for (const esquema of ['light', 'dark'] as const) {
  test(`revisor: accesibilidad y ancho en laptop, móvil y 320 px (${esquema})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: esquema });
    await page.goto('/');
    await sinFallasDeAccesibilidad(page, 'inicio');
    await demo(page);
    for (const width of [1366, 390, 320]) {
      await page.setViewportSize({ width, height: 768 });
      for (const p of PESTANAS) {
        await page.getByTestId(`rv-tab-${p}`).click();
        expect(await sobra(page), `${p} a ${width}`).toBeLessThanOrEqual(1);
        await sinFallasDeAccesibilidad(page, `${p} a ${width}`);
      }
    }
    await page.goto('/presentacion.html');
    expect(await sobra(page)).toBeLessThanOrEqual(1);
    await sinFallasDeAccesibilidad(page, 'presentación');
    await page.getByRole('link', { name: 'Abrir el revisor' }).first().click();
    await expect(page.getByTestId('rv-inicio')).toBeVisible();
  });
}

test('revisor: 10,000 XML arrastrados quedan listos en menos de 30 segundos', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await expect(page.getByTestId('status')).toContainText('Listo para procesar');
  const plantilla = fs.readFileSync('fixtures/xml/01-pagada-total/factura.xml', 'utf8');
  const tiempo = await page.evaluate(async (xml) => {
    const uuid = /UUID="([^"]+)"/.exec(xml)![1];
    const dt = new DataTransfer();
    for (let i = 1; i <= 10_000; i++) {
      const u = `F3000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
      dt.items.add(new File([xml.replace(uuid, u).replace(/ Folio="[^"]*"/, ` Folio="${i}"`)], `${i}.xml`, { type: 'application/xml' }));
    }
    const t = performance.now();
    document.querySelector('[data-testid="dropzone"]')!.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    while (!document.querySelector('[data-testid="status"]')!.textContent!.startsWith('Listo: ')) await new Promise((r) => setTimeout(r, 50));
    return performance.now() - t;
  }, plantilla);
  console.log(`[e2e-perf] 10,000 XML en el revisor: ${tiempo.toFixed(0)} ms`);
  await expect(page.getByTestId('status')).toContainText('10000 CFDI');
  expect(tiempo).toBeLessThan(30_000);
});
