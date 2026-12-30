import { describe, expect, it } from 'vitest';
import { parseXmlFile } from '../src/engine/parser';
import { processXmlFiles } from '../src/engine/reconcile';
import { buildJsonExport } from '../src/engine/exportJson';
import { RULES_VERSION } from '../src/engine/rules';
import { makeInvoiceXml } from '../tests/xmlBuilders';
import { readAllFixtureXml, readFixtureFile } from '../tests/helpers';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T,>(rng: () => number, list: T[]): T => list[Math.floor(rng() * list.length)];
const randInt = (rng: () => number, min: number, max: number) =>
  min + Math.floor(rng() * (max - min + 1));

const CHARS = ['<', '>', '&', '"', "'", '\u0000', '\u001f', 'é', 'ñ', '\n', '\t', '=', '/', '?', ' '];
const SNIPPETS = [
  '<',
  '</cfdi:Comprobante>',
  '<!-- roto',
  '<![CDATA[x]]>',
  '&amp;',
  '&#x0;',
  '=""',
  'Version="3.3"',
  'TipoDeComprobante="X"',
  'UUID="zz"',
  'MonedaP="USD"',
  '<foo>',
  ']]>',
];

function mutate(rng: () => number, source: string): string {
  let s = source;
  const ops = randInt(rng, 1, 5);
  for (let i = 0; i < ops; i++) {
    if (!s.length) {
      s = pick(rng, CHARS);
      continue;
    }
    const op = randInt(rng, 0, 5);
    if (op === 0) s = s.slice(0, randInt(rng, 0, s.length - 1));
    else if (op === 1) {
      const a = randInt(rng, 0, s.length - 1);
      s = s.slice(0, a) + s.slice(Math.min(s.length, a + randInt(rng, 1, 50)));
    } else if (op === 2) {
      const pos = randInt(rng, 0, s.length);
      s = s.slice(0, pos) + pick(rng, CHARS) + s.slice(pos);
    } else if (op === 3) {
      const pos = randInt(rng, 0, s.length);
      s = s.slice(0, pos) + pick(rng, SNIPPETS) + s.slice(pos);
    } else if (op === 4) {
      s = s.replace(/="[^"]*"/, `="${pick(rng, CHARS)}${pick(rng, CHARS)}"`);
    } else {
      const a = randInt(rng, 0, Math.max(0, s.length - 1));
      const b = Math.min(s.length, a + randInt(rng, 1, 80));
      s = s.slice(0, a) + s.slice(a, b) + s.slice(a, b) + s.slice(b);
    }
  }
  return s;
}

function checkResultShape(result: ReturnType<typeof processXmlFiles>) {
  expect(result.rulesVersion).toBe(RULES_VERSION);
  expect(result.invoices.length).toBe(result.summary.facturasTotal);
  expect(result.alerts.length).toBe(result.summary.alertasTotal);
  expect(result.payments.length).toBe(result.summary.pagosDocs);
  expect(Object.values(result.summary.statusCounts).reduce((a, b) => a + b, 0)).toBe(
    result.summary.facturasTotal,
  );
  for (const a of result.alerts) {
    expect(['error', 'warn', 'info']).toContain(a.severity);
    expect(a.code.startsWith(`${a.ruleId}:`)).toBe(true);
    expect(a.message.length).toBeGreaterThan(0);
  }
  expect(() => JSON.stringify(result)).not.toThrow();
  expect(buildJsonExport(result).length).toBeGreaterThan(0);
}

describe('estrés determinista de robustez', () => {
  it('4,000 XML mutados no lanzan excepciones y el lote produce resultado serializable', () => {
    const started = performance.now();
    const fixtures = readAllFixtureXml();
    const sources = fixtures.map((f) => f.text);
    let errors = 0;
    const mutated: { name: string; text: string }[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      const rng = mulberry32(seed * 9176);
      for (let i = 0; i < 100; i++) {
        const base = pick(rng, sources);
        const text = mutate(rng, base);
        const res = parseXmlFile(`stress/f${seed}_${i}.xml`, text);
        if (res.kind === 'error') errors++;
        mutated.push({ name: `stress/f${seed}_${i}.xml`, text });
      }
    }
    const batch = processXmlFiles(mutated);
    checkResultShape(batch);
    expect(errors).toBeGreaterThan(100);
    expect(batch.filesProcessed).toBe(4000);
    const ms = performance.now() - started;
    console.log(`[stress] 4,000 XML mutados: ${Math.round(ms)} ms · ${errors} rechazados, ${batch.invoices.length} facturas, ${batch.payments.length} REP, ${batch.alerts.length} alertas`);
    expect(ms).toBeLessThan(60_000);
  });

  it('200 lotes aleatorios de fixtures cumplen invariantes y JSON determinista', () => {
    const started = performance.now();
    const fixtures = readAllFixtureXml();
    for (let seed = 1; seed <= 200; seed++) {
      const rng = mulberry32(seed * 31337);
      const pool = [...fixtures];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const lot = pool.slice(0, 1 + Math.floor(rng() * Math.min(15, pool.length))).map((f) => ({ ...f }));
      const r1 = processXmlFiles(lot);
      checkResultShape(r1);
      const r2 = processXmlFiles([...lot].reverse());
      expect(buildJsonExport(r2)).toBe(buildJsonExport(r1));
    }
    const ms = performance.now() - started;
    console.log(`[stress] 200 lotes aleatorios (ida y vuelta): ${Math.round(ms)} ms`);
    expect(ms).toBeLessThan(30_000);
  });

  it('lote grande de 8,000 facturas válidas se procesa en menos de 20 s', () => {
    const files = [];
    for (let i = 1; i <= 8000; i++) {
      files.push({
        name: `lote/f_${String(i).padStart(5, '0')}.xml`,
        text: makeInvoiceXml({
          uuid: `15000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          totalCents: 1160000,
          folio: String(i),
          metodoPago: 'PPD',
        }),
      });
    }
    const started = performance.now();
    const r = processXmlFiles(files);
    const ms = performance.now() - started;
    checkResultShape(r);
    expect(r.invoices).toHaveLength(8000);
    expect(r.summary.facturadoMxn).toBe('92800000.00');
    expect(r.summary.statusCounts.SIN_REP).toBe(8000);
    console.log(`[stress] 8,000 facturas válidas: ${Math.round(ms)} ms · facturado ${r.summary.facturadoMxn}`);
    expect(ms).toBeLessThan(20_000);
  });

  it('mutación sobre un REP real mantiene el contrato de alertas', () => {
    const rep = readFixtureFile('01-pagada-total', 'rep.xml');
    let processed = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const rng = mulberry32(seed * 7919);
      const text = mutate(rng, rep);
      const r = processXmlFiles([{ name: `rep_${seed}.xml`, text }]);
      checkResultShape(r);
      processed++;
    }
    expect(processed).toBe(300);
  });
});
