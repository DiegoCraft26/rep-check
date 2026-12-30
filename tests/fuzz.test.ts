import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { XMLValidator } from 'fast-xml-parser';
import ExcelJS from 'exceljs';
import { parseXmlFile } from '../src/engine/parser';
import { processXmlFiles } from '../src/engine/reconcile';
import { sanitizeCellText } from '../src/engine/exportExcel';
import { buildXlsx, type XlsxCellInput, type XlsxWorkbookSpec } from '../src/engine/xlsxWriter';
import { makeInvoiceXml, makeRepXml } from './xmlBuilders';
import { readFixtureFile } from './helpers';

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

function pick<T>(rng: () => number, list: T[]): T {
  return list[Math.floor(rng() * list.length)];
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

const WEIRD_CHARS = ['<', '>', '&', '"', "'", '\u0000', '\u0001', '\u0007', '\u001f', 'é', 'ñ', '💥', '\n', '\t', '='];
const WEIRD_SNIPPETS = [
  '<',
  '>',
  '</cfdi:Comprobante>',
  '<!-- roto',
  '<![CDATA[abc]]>',
  '&amp;',
  '&#x0;',
  '<?xml version="1.0"?>',
  '=""',
  'NumParcialidad="abc"',
  '<foo>',
  '</foo>',
  ']]>',
  '\u0000',
];

function mutate(rng: () => number, source: string): string {
  let s = source;
  const ops = randInt(rng, 1, 4);
  for (let i = 0; i < ops; i++) {
    const op = randInt(rng, 0, 5);
    if (s.length === 0) {
      s = pick(rng, WEIRD_CHARS);
      continue;
    }
    if (op === 0) {
      // truncar
      s = s.slice(0, randInt(rng, 0, s.length - 1));
    } else if (op === 1) {
      // borrar segmento
      const a = randInt(rng, 0, s.length - 1);
      const b = Math.min(s.length, a + randInt(rng, 1, 40));
      s = s.slice(0, a) + s.slice(b);
    } else if (op === 2) {
      // insertar caracteres raros
      const pos = randInt(rng, 0, s.length);
      s = s.slice(0, pos) + pick(rng, WEIRD_CHARS) + s.slice(pos);
    } else if (op === 3) {
      // insertar fragmento XML roto
      const pos = randInt(rng, 0, s.length);
      s = s.slice(0, pos) + pick(rng, WEIRD_SNIPPETS) + s.slice(pos);
    } else if (op === 4) {
      // reemplazar un valor de atributo por basura
      s = s.replace(
        /="[^"]*"/,
        `="${pick(rng, WEIRD_CHARS)}${pick(rng, WEIRD_CHARS)}"`,
      );
    } else {
      // duplicar un trozo
      const a = randInt(rng, 0, Math.max(0, s.length - 1));
      const b = Math.min(s.length, a + randInt(rng, 1, 60));
      s = s.slice(0, a) + s.slice(a, b) + s.slice(a, b) + s.slice(b);
    }
  }
  return s;
}

describe('fuzz determinista: entradas hostiles nunca lanzan excepciones', () => {
  it('parser XML: 1,000 mutaciones aleatorias no lanzan y devuelven resultados consistentes', () => {
    const bases = [
      readFixtureFile('01-pagada-total', 'factura.xml'),
      readFixtureFile('01-pagada-total', 'rep.xml'),
      readFixtureFile('15-nota-credito', 'nota_credito.xml'),
    ];
    let okCount = 0;
    let errCount = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const rng = mulberry32(seed * 7919);
      for (let i = 0; i < 50; i++) {
        const source = pick(rng, bases);
        const text = i % 4 === 0 ? mutate(rng, source) : source.slice(0, randInt(rng, 0, source.length));
        let res: ReturnType<typeof parseXmlFile>;
        expect(() => {
          res = parseXmlFile(`fuzz_${seed}_${i}.xml`, text);
        }).not.toThrow();
        if (res!.kind === 'error') {
          errCount += 1;
          expect(res!.error.code).toMatch(/^R0[13]:/);
          expect(res!.error.message.length).toBeGreaterThan(5);
          expect(res!.error.severity).toBe('error');
        } else if (res!.kind === 'invoice') {
          okCount += 1;
          expect(res!.invoice.uuid).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/);
          expect(res!.invoice.version).toBe('4.0');
          expect(['I', 'E']).toContain(res!.invoice.tipo);
        } else {
          okCount += 1;
          expect(res!.payment.pagos.length).toBeGreaterThan(0);
          expect(res!.payment.version).toBe('4.0');
        }
      }
    }
    expect(okCount + errCount).toBe(1000);
    expect(errCount).toBeGreaterThan(0);
  });

  it('motor: lotes con XML mutados, nombres raros y no-XML mantienen invariantes y no lanzan', () => {
    const validInvoice = readFixtureFile('01-pagada-total', 'factura.xml');
    const validRep = readFixtureFile('01-pagada-total', 'rep.xml');
    for (let seed = 1; seed <= 15; seed++) {
      const rng = mulberry32(seed * 104729);
      const files = [
        { name: 'facturas/ok.xml', text: validInvoice },
        { name: 'reps/ok.xml', text: validRep },
        { name: 'sin-extension', text: 'hola' },
        { name: 'notas.txt', text: '<xml>' },
        { name: `../raro & <${seed}>.xml`, text: mutate(rng, validRep) },
        { name: `facturas/mut_${seed}.xml`, text: mutate(rng, validInvoice) },
      ];
      // Archivos duplicados exactos
      files.push({ name: 'facturas/copia.xml', text: validInvoice });
      let result: ReturnType<typeof processXmlFiles>;
      expect(() => {
        result = processXmlFiles(files);
      }).not.toThrow();
      const r = result!;
      const counts = r.summary.statusCounts;
      const sumCounts =
        counts.PAGADA +
        counts.PARCIAL +
        counts.SIN_REP +
        counts.NO_PPD +
        counts.EXCEDIDA +
        counts.REVISAR;
      expect(sumCounts).toBe(r.invoices.length);
      expect(r.summary.alertasTotal).toBe(r.alerts.length);
      expect(r.summary.errores + r.summary.avisos).toBeLessThanOrEqual(r.alerts.length);
      for (const inv of r.invoices) {
        expect(inv.uuid).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/);
        expect(inv.total).toMatch(/^-?\d+\.\d{2}$/);
        expect(inv.pagado).toMatch(/^-?\d+\.\d{2}$/);
        expect(inv.saldo).toMatch(/^-?\d+\.\d{2}$/);
      }
      for (const a of r.alerts) {
        expect(a.code).toMatch(/^R(0[1-9]|1[0-2]):/);
        expect(a.file.length).toBeGreaterThan(0);
      }
      // Determinismo: mismo lote en orden invertido produce el mismo resultado.
      const again = processXmlFiles([...files].reverse());
      expect({ ...again, elapsedMs: 0 }).toEqual({ ...r, elapsedMs: 0 });
    }
  });

  it('sanitizeCellText y escapeXmlText resisten cadenas aleatorias con prefijos de fórmula', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const rng = mulberry32(seed * 31337);
      for (let i = 0; i < 100; i++) {
        const len = randInt(rng, 0, 60);
        let raw = '';
        for (let j = 0; j < len; j++) raw += pick(rng, WEIRD_CHARS);
        if (i % 3 === 0) raw = pick(rng, ['=', '+', '-', '@', '\t', '\r', '\n']) + raw;
        const clean = sanitizeCellText(raw);
        expect(clean.length).toBeLessThanOrEqual(32767);
        if (/^[=+\-@\t\r\n]/.test(raw)) {
          expect(clean.startsWith("'")).toBe(true);
        } else {
          expect(clean).toBe(raw.length > 32767 ? raw.slice(0, 32767) : raw);
        }
      }
    }
  });

  it('escritor XLSX: celdas aleatorias con Unicode/control generan OOXML válido y legible por ExcelJS', async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const rng = mulberry32(seed * 65537);
      const rows: XlsxCellInput[][] = [];
      for (let r = 0; r < randInt(rng, 1, 15); r++) {
        const row: XlsxCellInput[] = [];
        for (let c = 0; c < randInt(rng, 1, 8); c++) {
          const kind = randInt(rng, 0, 5);
          if (kind === 0) row.push(null);
          else if (kind === 1) row.push({ value: randInt(rng, -100000, 100000) / 100, style: 'money' });
          else if (kind === 2) row.push({ value: Number.NaN });
          else if (kind === 3) row.push({ value: Number.POSITIVE_INFINITY });
          else {
            let str = '';
            for (let k = 0; k < randInt(rng, 0, 30); k++) str += pick(rng, WEIRD_CHARS);
            row.push({ value: sanitizeCellText(str), style: pick(rng, ['default', 'header', 'title', 'total'] as const) });
          }
        }
        rows.push(row);
      }
      const spec: XlsxWorkbookSpec = {
        sheets: [
          {
            name: `Hoja ${seed} & <test>`,
            columns: [randInt(rng, 1, 60), randInt(rng, 1, 60)],
            freezeRows: randInt(rng, 0, 4),
            autoFilter: { fromRow: 1, fromCol: 1, toRow: 1, toCol: 2 },
            rows,
          },
        ],
      };
      let bytes: Uint8Array;
      expect(() => {
        bytes = buildXlsx(spec);
      }).not.toThrow();
      const parts = unzipSync(bytes!);
      for (const [name, data] of Object.entries(parts)) {
        if (name.endsWith('.xml') || name.endsWith('.rels')) {
          expect(XMLValidator.validate(strFromU8(data)), `${name} seed ${seed}`).toBe(true);
        }
      }
      if (seed <= 4) {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(bytes! as any);
        expect(wb.worksheets[0].name).toBe(`Hoja ${seed} & <test>`);
      }
    }
  });
});
