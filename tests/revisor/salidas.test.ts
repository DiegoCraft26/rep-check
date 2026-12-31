import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analizar } from '../../src/revisor/analisis';
import { FORMAS_PAGO, REGIMENES, USOS_CFDI } from '../../src/revisor/catalogos';
import { sugerirClientes } from '../../src/revisor/clientes';
import { archivosDemo } from '../../src/revisor/demo';
import { excelRevisor, hojaDatos, MAX_RENGLONES, serialExcel, textoPeriodo } from '../../src/revisor/excel';
import { leerLista69B } from '../../src/revisor/listas';
import { cargarLote } from '../../src/revisor/lote';
import { LIMITES_DE_LA_REVISION, REGLAS_REVISOR, REGLAS_REVISOR_VERSION } from '../../src/revisor/reglas';
import { agrupar, textoParaCopiar } from '../../src/revisor/ui';
import { ROOT } from '../helpers';
import { factura, lote, MORAL } from './ayuda';

const demo = archivosDemo();
const { lote: L } = cargarLote(demo.filter((a) => a.nombre.endsWith('.xml')).map((a) => ({ name: a.nombre, text: a.texto })), {
  lista: leerLista69B(demo.find((a) => a.nombre.endsWith('.csv'))!.texto, 'demo.csv'),
});
const A = analizar(L, { clientes: sugerirClientes(L.cfdis), desde: '', hasta: '' });
const abrir = async (bytes: Uint8Array) => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as any);
  return wb;
};
const columna = (ws: ExcelJS.Worksheet, titulo: string) => {
  const fila = ws.getRow(4);
  for (let i = 1; i <= ws.columnCount; i++) if (fila.getCell(i).value === titulo) return i;
  throw new Error(`Sin columna ${titulo} en ${ws.name}`);
};
const valor = (c: ExcelJS.Cell): any => (typeof c.value === 'object' && c.value && 'result' in c.value ? c.value.result : c.value);

describe('Excel del revisor', () => {
  it('trae las hojas esperadas, con las columnas que pide un contador', async () => {
    const wb = await abrir(excelRevisor(L, A, 'Despacho de prueba'));
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Resumen', 'Alertas', 'Por mes', 'IVA por flujo', 'RESICO', 'Comprobantes', 'Conceptos', 'Pagos (REP)', 'Nómina',
      'Deducciones personales', 'No se sumaron', 'Reglas y alcance',
    ]);
    expect(valor(wb.getWorksheet('Resumen')!.getCell('A1'))).toBe('Despacho de prueba');
    for (const t of ['RFC emisor', 'RFC receptor', 'Régimen emisor', 'Régimen receptor', 'Uso CFDI', 'Método', 'Forma de pago', 'IVA 16%', 'IVA retenido', 'ISR retenido', 'Total MXN', 'Folio fiscal (UUID)']) {
      columna(wb.getWorksheet('Comprobantes')!, t);
    }
  });
  it('los renglones suman lo mismo que el análisis y que la fórmula guardada', async () => {
    const wb = await abrir(excelRevisor(L, A));
    const ws = wb.getWorksheet('Comprobantes')!;
    const col = columna(ws, 'Total MXN');
    let suma = 0;
    for (let r = 5; r <= ws.rowCount; r++) suma += Math.round(valor(ws.getRow(r).getCell(col)) * 100);
    const esperado = A.clientes.reduce((a, c) => a + c.totEmitidas.total + c.totRecibidas.total, 0);
    expect(suma).toBe(esperado);
    const total: any = ws.getRow(3).getCell(col).value;
    expect(total.formula).toMatch(/^SUBTOTAL\(109,[A-Z]+5:[A-Z]+\d+\)$/);
    expect(Math.round(total.result * 100)).toBe(esperado);
  });
  it('un solo cliente no repite su RFC en cada hoja y las fechas son fechas', async () => {
    const wb = await abrir(excelRevisor(L, { ...A, clientes: [A.clientes[0]] }));
    const ws = wb.getWorksheet('Comprobantes')!;
    expect(() => columna(ws, 'Cliente')).toThrow();
    expect(ws.getRow(5).getCell(columna(ws, 'Fecha')).value).toBeInstanceOf(Date);
    expect(serialExcel('2026-12-31')).toBe(46_387);
    expect(serialExcel('x')).toBe(null);
  });
  it('un texto que empieza como fórmula no se ejecuta', async () => {
    const l = lote([factura({ emisor: ['XBB010101AB1', '=HYPERLINK("http://x")', '601'] })]);
    const wb = await abrir(excelRevisor(l, analizar(l, { clientes: [MORAL[0]], desde: '', hasta: '' }), '=1+1'));
    wb.eachSheet((ws) => ws.eachRow((r) => r.eachCell((c) => {
      if (c.formula) expect(c.formula).toMatch(/^SUBTOTAL\(109,/);
      if (typeof c.value === 'string') expect(c.value).not.toMatch(/^=/);
    })));
  });
  it('si no cabe en una hoja lo dice', () => {
    const datos = new Array(MAX_RENGLONES + 3).fill(0);
    const h = hojaDatos<number>('X', 'X', 'Nota.', [{ titulo: 'a', ancho: 5, celda: (x) => x }], datos);
    expect((h.rows[1][0] as any).value).toContain('faltan 3 renglones');
  });
  it('nombra el periodo', () => {
    const t = (desde: string, hasta: string) => textoPeriodo({ desde, hasta });
    expect([t('', ''), t('2026-12', '2026-12'), t('', '2026-12'), t('2026-10', ''), t('2026-10', '2026-12')])
      .toEqual(['todo lo cargado', '2026-12', 'hasta 2026-12', 'desde 2026-10', '2026-10 a 2026-12']);
  });
});

it('agrupa alertas por regla y dirección, y arma la lista para copiar por proveedor', () => {
  const c = A.clientes[0];
  const g = agrupar(c.alertas);
  expect(g.reduce((a, x) => a + x.alertas.length, 0)).toBe(c.alertas.length);
  expect(g.map((x) => x.gravedad)).toEqual([...g.map((x) => x.gravedad)].sort((a, b) => ['alta', 'media', 'baja'].indexOf(a) - ['alta', 'media', 'baja'].indexOf(b)));
  const ppd = g.find((x) => x.codigo === 'A03' && x.direccion === 'recibidas')!;
  const texto = textoParaCopiar(ppd, c, L.cfdis);
  expect(texto).toContain('ACEROS DE EJEMPLO (XAC010101AB1)');
  expect(texto).toMatch(/- F-\d+ del 03\/12\/2026 por \$64,960\.00\. Folio fiscal DE300000-/);
});

describe('reglas documentadas y con prueba', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'REGLAS-REVISOR.md'), 'utf-8');
  const pruebas = fs.readFileSync(path.join(ROOT, 'tests/revisor/reglas.test.ts'), 'utf-8');
  const codigo = fs.readFileSync(path.join(ROOT, 'src/revisor/analisis.ts'), 'utf-8');
  it('A01 a A20, cada una con fuente, prueba y renglón en la documentación', () => {
    expect(REGLAS_REVISOR.map((r) => r.codigo)).toEqual(Array.from({ length: 20 }, (_, i) => `A${String(i + 1).padStart(2, '0')}`));
    for (const r of REGLAS_REVISOR) {
      expect(r.fuentes.length, r.codigo).toBeGreaterThan(0);
      for (const f of r.fuentes) {
        expect(new URL(f.url).hostname, f.url).toMatch(/(^|\.)(sat\.gob\.mx|dof\.gob\.mx|diputados\.gob\.mx)$/);
        expect(doc, `${r.codigo} ${f.texto}`).toContain(f.texto);
      }
      expect(doc).toContain(`## ${r.codigo} ${r.titulo}`);
      expect(doc).toContain(r.detecta);
      expect(pruebas).toContain(`regla('${r.codigo}'`);
      expect(codigo).toContain(`'${r.codigo}'`);
    }
    expect(doc).toContain(`Versión de reglas: ${REGLAS_REVISOR_VERSION}`);
  });
  it('el analizador no emite códigos sin documentar', () => {
    const usados = new Set([...codigo.matchAll(/'(A\d\d)'/g)].map((m) => m[1]));
    expect([...usados].sort()).toEqual(REGLAS_REVISOR.map((r) => r.codigo));
  });
  it('la documentación repite los límites', () => {
    for (const l of LIMITES_DE_LA_REVISION) expect(doc).toContain(l);
  });
});

it('catálogos: tamaños y claves clave', () => {
  expect([Object.keys(FORMAS_PAGO).length, Object.keys(REGIMENES).length, Object.keys(USOS_CFDI).length]).toEqual([22, 19, 24]);
  for (const u of Object.values(USOS_CFDI)) for (const r of u.regimenes) expect(REGIMENES).toHaveProperty(r);
});

it('presentacion.html es estática, sin scripts, y no promete vigencia', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/presentacion.html'), 'utf-8');
  expect(html).toContain("connect-src 'none'");
  expect(html).not.toMatch(/<script/i);
  expect(html).toContain('No es dictamen ni asesoría fiscal');
  expect(html).toContain('Si un CFDI sigue vigente hoy en el SAT');
  expect(html).toContain('rel="canonical" href="https://diegocraft26.github.io/rep-check/presentacion.html"');
});
