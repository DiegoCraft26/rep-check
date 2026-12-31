import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { expandZip } from '../src/engine/zip';
import { processXmlFiles } from '../src/engine/reconcile';
import { readFixtureFile } from './helpers';

const factura = () => readFixtureFile('01-pagada-total', 'factura.xml');
const rep = () => readFixtureFile('01-pagada-total', 'rep.xml');

function makeZip(entries: Record<string, string | Uint8Array>): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  for (const [name, content] of Object.entries(entries)) {
    files[name] = typeof content === 'string' ? strToU8(content) : content;
  }
  return zipSync(files);
}

describe('soporte de archivos ZIP', () => {
  it('expande solo los XML del ZIP y el lote concilia la factura pagada', () => {
    const zip = makeZip({
      'facturas/factura.xml': factura(),
      'reps/rep.xml': rep(),
      'leeme.txt': 'no es xml',
      'carpeta/': new Uint8Array(0),
    });
    const expanded = expandZip('lote.zip', zip);
    expect(expanded.map((f) => f.name)).toEqual([
      'lote.zip/facturas/factura.xml',
      'lote.zip/reps/rep.xml',
    ]);
    expect(expanded.every((f) => !f.error)).toBe(true);
    const r = processXmlFiles(expanded);
    expect(r.alerts).toHaveLength(0);
    expect(r.invoices).toHaveLength(1);
    expect(r.invoices[0].status).toBe('PAGADA');
    expect(r.filesProcessed).toBe(2);
  });

  it('reconoce extensiones .XML en mayúsculas y rutas anidadas o con ../', () => {
    const zip = makeZip({
      'A/X.XML': factura(),
      '../B/rep.xml': rep(),
    });
    const expanded = expandZip('sub.zip', zip);
    expect(expanded.map((f) => f.name)).toEqual(['sub.zip/../B/rep.xml', 'sub.zip/A/X.XML']);
    const r = processXmlFiles(expanded);
    expect(r.alerts).toHaveLength(0);
    expect(r.invoices[0].status).toBe('PAGADA');
  });

  it('ZIP corrupto devuelve error R01:ZIP_INVALIDO y el motor lo reporta sin tronar', () => {
    const out = expandZip('roto.zip', strToU8('esto no es un zip'));
    expect(out).toHaveLength(1);
    expect(out[0].error?.code).toBe('R01:ZIP_INVALIDO');
    const r = processXmlFiles(out);
    expect(r.alerts.map((a) => a.code)).toEqual(['R01:ZIP_INVALIDO']);
    expect(r.fileErrors).toHaveLength(1);
    expect(r.summary.errores).toBe(1);
  });

  it('ZIP sin XML devuelve aviso R01:ZIP_SIN_XML', () => {
    const zip = makeZip({ 'a.txt': 'hola', 'b.pdf': new Uint8Array([1, 2, 3]) });
    const out = expandZip('solo-docs.zip', zip);
    expect(out).toHaveLength(1);
    expect(out[0].error?.code).toBe('R01:ZIP_SIN_XML');
    expect(out[0].error?.severity).toBe('warn');
  });

  it('limita tamaño comprimido, tamaño por archivo, total descomprimido y número de entradas', () => {
    const zip = makeZip({ 'a.xml': factura(), 'b.xml': rep() });
    expect(expandZip('z.zip', zip, { maxCompressedBytes: 10 })[0].error?.code).toBe(
      'R01:ZIP_GRANDE',
    );

    const big = makeZip({ 'grande.xml': factura(), 'chico.xml': '<x/>' });
    const porArchivo = expandZip('z.zip', big, { maxFileBytes: 10 });
    const limite = porArchivo.find((f) => f.error);
    expect(limite?.error?.code).toBe('R01:ZIP_LIMITE');
    expect(limite?.error?.severity).toBe('error');
    expect(porArchivo.some((f) => f.name === 'z.zip/chico.xml')).toBe(true);
    expect(porArchivo.some((f) => f.name === 'z.zip/grande.xml')).toBe(false);

    const dos = makeZip({ 'a.xml': '<a/>'.repeat(20), 'b.xml': '<b/>'.repeat(20) });
    const total = expandZip('z.zip', dos, { maxTotalUncompressedBytes: 100 });
    expect(total.some((f) => f.error?.code === 'R01:ZIP_LIMITE')).toBe(true);
    expect(total.some((f) => f.name === 'z.zip/a.xml')).toBe(true);

    const entradas = expandZip('z.zip', dos, { maxEntries: 1 });
    expect(entradas.filter((f) => !f.error)).toHaveLength(1);
    expect(entradas.some((f) => f.error?.code === 'R01:ZIP_LIMITE')).toBe(true);
  });

  it('ZIP con dos versiones del mismo UUID dispara aviso de duplicado', () => {
    const zip = makeZip({
      'a/factura.xml': factura(),
      'b/factura_copia.xml': factura(),
      'rep.xml': rep(),
    });
    const r = processXmlFiles(expandZip('dup.zip', zip));
    expect(r.invoices).toHaveLength(1);
    expect(r.alerts.map((a) => a.code)).toContain('R01:UUID_DUPLICADO');
  });

  it('InputFile con error preexistente es reportado por el motor como alerta y fileError', () => {
    const r = processXmlFiles([
      {
        name: 'x.zip',
        text: '',
        error: {
          ruleId: 'R01',
          code: 'R01:ZIP_GRANDE',
          message: 'zip demasiado grande de prueba',
          severity: 'warn',
        },
      },
    ]);
    expect(r.alerts).toHaveLength(1);
    expect(r.alerts[0].severity).toBe('warn');
    expect(r.fileErrors).toHaveLength(1);
    expect(r.summary.avisos).toBe(1);
  });
});
