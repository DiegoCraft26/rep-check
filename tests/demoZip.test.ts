import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { buildDemoZip, cleanFixtureName, DEMO_ZIP_FILENAME } from '../src/engine/demoZip';
import { processXmlFiles } from '../src/engine/reconcile';
import { expandZip } from '../src/engine/zip';
import { readAllFixtureXml } from './helpers';

function fixtureMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of readAllFixtureXml()) map[`../fixtures/xml/${f.name}`] = f.text;
  return map;
}

describe('ZIP de la demo sintética (demoZip)', () => {
  it('empaqueta los 65 XML y el lote expandido concilia igual que los fixtures', () => {
    const bytes = buildDemoZip(fixtureMap());
    const entries = unzipSync(bytes);
    expect(Object.keys(entries)).toHaveLength(65);
    expect(entries['01-pagada-total/factura.xml']).toBeInstanceOf(Uint8Array);
    expect(strFromU8(entries['01-pagada-total/factura.xml'])).toContain('cfdi:Comprobante');
    const inputs = Object.entries(entries).map(([name, data]) => ({
      name: `demo.zip/${name}`,
      text: strFromU8(data),
    }));
    const r = processXmlFiles(inputs);
    expect(r.invoices).toHaveLength(30);
    expect(r.payments).toHaveLength(26);
    expect(r.alerts).toHaveLength(24);
    expect(r.summary.facturadoMxn).toBe('324800.00');
  });

  it('es determinista para el mismo mapa de fixtures', () => {
    const a = buildDemoZip(fixtureMap());
    const b = buildDemoZip(fixtureMap());
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('limpia nombres de import.meta.glob y define el nombre de descarga', () => {
    expect(cleanFixtureName('../fixtures/xml/01-pagada-total/factura.xml')).toBe(
      '01-pagada-total/factura.xml',
    );
    expect(cleanFixtureName('fixtures/xml/01-pagada-total/factura.xml')).toBe(
      '01-pagada-total/factura.xml',
    );
    expect(cleanFixtureName('carpeta/suelto.xml')).toBe('suelto.xml');
    expect(cleanFixtureName('sin-extension')).toBe('sin-extension');
    expect(cleanFixtureName('')).toBe('');
    expect(DEMO_ZIP_FILENAME).toBe('rep-check-demo-sintetica.zip');
  });

  it('el ZIP generado se puede expandir con expandZip y concilia el mismo lote', () => {
    const bytes = buildDemoZip(fixtureMap());
    const expanded = expandZip('demo.zip', bytes);
    expect(expanded).toHaveLength(65);
    expect(expanded.every((f) => !f.error)).toBe(true);
    expect(expanded.some((f) => f.name === 'demo.zip/15-nota-credito/nota_credito.xml')).toBe(true);
    const r = processXmlFiles(expanded);
    expect(r.invoices).toHaveLength(30);
    expect(r.alerts).toHaveLength(24);
    expect(r.summary.facturadoMxn).toBe('324800.00');
    expect(r.summary.fileErrors).toBe(6);
  });
});
