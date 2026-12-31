import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { decodeXmlBytes } from '../src/engine/decode';
import { processXmlFiles } from '../src/engine/reconcile';
import { expandZip } from '../src/engine/zip';
import { facturaId, facturaXml, repId, repXml } from './cfdiBuilder';

const ENIE = 'ÑAÑ010101AAA';
const factura = facturaXml({ id: facturaId(1), total: '1000.00', emisor: ENIE });
const rep = repXml({
  id: repId(1), emisor: ENIE, totalMxn: '1000.00',
  pagos: [{ monto: '1000.00', doctos: [{ id: facturaId(1), ant: '1000.00', pagado: '1000.00', insoluto: '0.00' }] }],
});

const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const utf16 = (s: string, be: boolean, bom: boolean) => {
  const out: number[] = bom ? (be ? [0xfe, 0xff] : [0xff, 0xfe]) : [];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    out.push(...(be ? [c >> 8, c & 255] : [c & 255, c >> 8]));
  }
  return Uint8Array.from(out);
};
const decl = (enc: string) => rep.replace('encoding="UTF-8"', `encoding="${enc}"`);

describe('codificación de los XML', () => {
  it.each([
    ['ISO-8859-1 declarado', latin1(decl('ISO-8859-1'))],
    ['Windows-1252 declarado', latin1(decl('windows-1252'))],
    ['bytes latinos con declaración UTF-8 falsa', latin1(rep)],
    ['UTF-8 con BOM', new Uint8Array([0xef, 0xbb, 0xbf, ...strToU8(rep)])],
    ['UTF-8 que dice ser UTF-16', strToU8(decl('utf-16'))],
    ['UTF-16 LE con BOM', utf16(decl('UTF-16'), false, true)],
    ['UTF-16 BE con BOM', utf16(decl('UTF-16'), true, true)],
    ['UTF-16 LE sin BOM', utf16(decl('UTF-16'), false, false)],
  ])('%s: la Ñ del RFC cruza con la factura en UTF-8', (_n, bytes) => {
    const d = decodeXmlBytes(bytes);
    expect(d.ok).toBe(true);
    if (!d.ok) return;
    const r = processXmlFiles([{ name: 'f.xml', text: factura }, { name: 'r.xml', text: d.text }]);
    expect(r.alerts).toEqual([]);
    expect(r.invoices[0].status).toBe('PAGADA');
  });

  it('la Ñ como referencia numérica (&#209; o &#xD1;) es la misma letra', () => {
    for (const ref of ['&#209;', '&#xD1;']) {
      const r = processXmlFiles([
        { name: 'f.xml', text: factura },
        { name: 'r.xml', text: rep.replaceAll('Ñ', ref) },
      ]);
      expect(r.alerts).toEqual([]);
    }
  });

  it('una codificación desconocida se reporta', () => {
    expect(decodeXmlBytes(strToU8(decl('x-inventada'))).ok).toBe(false);
    const out = expandZip('z.zip', zipSync({ 'r.xml': strToU8(decl('x-inventada')) }));
    expect(processXmlFiles(out).alerts.map((a) => a.code)).toEqual(['R01:CODIFICACION']);
  });
});

describe('ZIP: contenido que no se leyó', () => {
  it('avisa de comprimidos dentro del ZIP', () => {
    const interno = zipSync({ 'r.xml': strToU8(rep) });
    const r = processXmlFiles(expandZip('mes.zip', zipSync({ 'f.xml': strToU8(factura), 'reps.zip': interno })));
    expect(r.alerts.map((a) => a.code)).toContain('R01:ZIP_ANIDADO');
  });

  it('avisa de dos entradas con la misma ruta', () => {
    // Se renombra b.xml a a.xml directamente en los bytes del ZIP.
    const zip = zipSync({ 'a.xml': strToU8(factura), 'b.xml': strToU8(rep) }, { level: 0 });
    for (let i = 0; i < zip.length - 5; i++) {
      if (zip[i] === 0x62 && String.fromCharCode(...zip.subarray(i + 1, i + 5)) === '.xml') zip[i] = 0x61;
    }
    const out = expandZip('rep.zip', zip);
    expect(out.map((f) => f.error?.code).filter(Boolean)).toEqual(['R01:ZIP_REPETIDOS']);
  });

  it('ignora los metadatos __MACOSX', () => {
    const out = expandZip('mac.zip', zipSync({ 'f.xml': strToU8(factura), '__MACOSX/._f.xml': new Uint8Array([0, 5, 22, 7]) }));
    expect(out.map((f) => f.name)).toEqual(['mac.zip/f.xml']);
  });
});
