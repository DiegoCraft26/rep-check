import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { XMLValidator } from 'fast-xml-parser';
import ExcelJS from 'exceljs';
import {
  buildXlsx,
  colRef,
  escapeXmlText,
  type XlsxWorkbookSpec,
} from '../src/engine/xlsxWriter';

function basicSpec(): XlsxWorkbookSpec {
  return {
    sheets: [
      {
        name: 'Hoja & <1>',
        columns: [12, 18, 14],
        freezeRows: 1,
        autoFilter: { fromRow: 1, fromCol: 1, toRow: 3, toCol: 3 },
        rows: [
          [
            { value: 'Nombre', style: 'header' },
            { value: 'Monto', style: 'header' },
            { value: 'Nota', style: 'header' },
          ],
          ['A & B <C> "D" \'E\'', { value: 1234.5, style: 'money' }, '=1+1'],
          [{ value: 'TOTAL', style: 'total' }, { value: 1234.5, style: 'moneyTotal' }, null],
        ],
      },
      {
        name: 'Datos',
        columns: [10],
        rows: [[{ value: 'Solo título', style: 'title' }], ['linea\nnueva']],
      },
    ],
  };
}

describe('escritor XLSX propio (fflate)', () => {
  it('genera un ZIP con las partes OOXML esperadas', () => {
    const bytes = buildXlsx(basicSpec());
    expect(bytes).toBeInstanceOf(Uint8Array);
    const files = unzipSync(bytes);
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ]);
    const sheet1 = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(sheet1).toContain('<pane ySplit="1" topLeftCell="A2"');
    expect(sheet1).toContain('<autoFilter ref="A1:C3"/>');
    expect(sheet1).toContain('t="inlineStr"');
    expect(sheet1).toContain('<v>1234.5</v>');
    const styles = strFromU8(files['xl/styles.xml']);
    expect(styles).toContain('numFmtId="4"');
    const workbook = strFromU8(files['xl/workbook.xml']);
    expect(workbook).toContain('name="Hoja &amp; &lt;1&gt;"');
  });

  it('ExcelJS puede leer el libro generado y conserva valores, hojas y estilos numéricos', async () => {
    const bytes = buildXlsx(basicSpec());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes as any);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Hoja & <1>', 'Datos']);
    const s1 = wb.getWorksheet('Hoja & <1>')!;
    expect(s1.getCell('A1').value).toBe('Nombre');
    expect(s1.getCell('A2').value).toBe('A & B <C> "D" \'E\'');
    expect(s1.getCell('B2').value).toBe(1234.5);
    expect(s1.getCell('C2').value).toBe('=1+1');
    expect(s1.getCell('A3').value).toBe('TOTAL');
    expect(s1.getRow(2).getCell(2).numFmt).toBe('#,##0.00');
    expect(s1.getCell('A1').font?.bold).toBe(true);
    const s2 = wb.getWorksheet('Datos')!;
    expect(s2.getCell('A2').value).toBe('linea\nnueva');
  });

  it('escapa XML y elimina caracteres de control inválidos', () => {
    expect(escapeXmlText(`<&>"'\u0000\u0007\u001F`)).toBe('&lt;&amp;&gt;&quot;&apos;');
    expect(escapeXmlText('normal\t\n')).toBe('normal\t\n');
    const spec: XlsxWorkbookSpec = {
      sheets: [{ name: 'S', columns: [10], rows: [['a\u0001b<c>&d']] }],
    };
    const files = unzipSync(buildXlsx(spec));
    const xml = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(xml).toContain('ab&lt;c&gt;&amp;d');
    expect(xml).not.toContain('\u0001');
  });

  it('calcula referencias de columna más allá de Z', () => {
    expect(colRef(0)).toBe('A');
    expect(colRef(25)).toBe('Z');
    expect(colRef(26)).toBe('AA');
    expect(colRef(51)).toBe('AZ');
    expect(colRef(52)).toBe('BA');
    expect(colRef(701)).toBe('ZZ');
    expect(colRef(702)).toBe('AAA');
  });

  it('lanza error si el libro no tiene hojas y omite celdas vacías', () => {
    expect(() => buildXlsx({ sheets: [] })).toThrow(/al menos una hoja/);
    const files = unzipSync(
      buildXlsx({ sheets: [{ name: 'V', columns: [10], rows: [[null, undefined, '']] }] }),
    );
    const xml = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(xml).toContain('<dimension ref="A1:C1"/>');
    expect(xml).not.toContain('<c r="A1"');
    expect(xml).toContain('<c r="C1"');
    const vacio = unzipSync(
      buildXlsx({ sheets: [{ name: 'SinColumnas', columns: [], rows: [['x']] }] }),
    );
    const xmlVacio = strFromU8(vacio['xl/worksheets/sheet1.xml']);
    expect(xmlVacio).not.toContain('<cols>');
    expect(xmlVacio).toContain('inlineStr');
  });

  it('genera bytes deterministas para la misma especificación', () => {
    const a = buildXlsx(basicSpec());
    const b = buildXlsx(basicSpec());
    expect(Array.from(a)).toEqual(Array.from(b));
    // Cabecera ZIP: fecha MS-DOS fija (2000-01-01 => 0x2821) y hora 0.
    expect(a[10] | (a[11] << 8)).toBe(0);
    expect(a[12] | (a[13] << 8)).toBe(0x2821);
  });

  it('todas las partes XML son bien formadas y las relaciones apuntan a partes existentes', () => {
    const files = unzipSync(buildXlsx(basicSpec()));
    const names = new Set(Object.keys(files));
    for (const [name, data] of Object.entries(files)) {
      if (name.endsWith('.xml') || name.endsWith('.rels')) {
        expect(XMLValidator.validate(strFromU8(data)), name).toBe(true);
      }
    }
    const rels = strFromU8(files['xl/_rels/workbook.xml.rels']);
    expect(rels).toContain('Target="worksheets/sheet1.xml"');
    expect(rels).toContain('Target="worksheets/sheet2.xml"');
    expect(rels).toContain('Target="styles.xml"');
    expect(names.has('xl/styles.xml')).toBe(true);
    const contentTypes = strFromU8(files['[Content_Types].xml']);
    expect(contentTypes).toContain('/xl/worksheets/sheet1.xml');
    expect(contentTypes).toContain('/xl/worksheets/sheet2.xml');
    expect(contentTypes).toContain('/xl/workbook.xml');
  });

  it('rechaza nombres de hoja inválidos, demasiado largos o duplicados', () => {
    const mk = (names: string[]) => ({ sheets: names.map((name) => ({ name, columns: [10], rows: [['x']] })) });
    expect(() => buildXlsx(mk(['']))).toThrow(/1 y 31/);
    expect(() => buildXlsx(mk(['a'.repeat(32)]))).toThrow(/1 y 31/);
    expect(() => buildXlsx(mk(['a/b']))).toThrow(/prohibidos/);
    expect(() => buildXlsx(mk(['a[1]']))).toThrow(/prohibidos/);
    expect(() => buildXlsx(mk(['Hoja', 'hoja']))).toThrow(/duplicado/);
    expect(buildXlsx(mk(['a'.repeat(31), 'Hoja 2']))).toBeInstanceOf(Uint8Array);
  });

  it('tolera estilos desconocidos, números no finitos y anchos de columna inválidos', () => {
    const spec: XlsxWorkbookSpec = {
      sheets: [
        {
          name: 'Edge',
          columns: [0, -5, Number.NaN as any, 2],
          rows: [
            [
              { value: 42, style: 'noExiste' as any },
              Number.NaN as any,
              Number.POSITIVE_INFINITY as any,
              '',
            ],
            [null, undefined, 0, -7.5],
          ],
        },
      ],
    };
    const files = unzipSync(buildXlsx(spec));
    const xml = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(XMLValidator.validate(xml)).toBe(true);
    expect(xml).toContain('<v>42</v>');
    expect(xml).not.toContain('NaN');
    expect(xml).not.toContain('Infinity');
    expect(xml).toContain('<v>0</v>');
    expect(xml).toContain('<v>-7.5</v>');
    expect(xml).toContain('width="10"');
    expect(xml).toContain('width="1"');
    expect(xml).toContain('width="2"');
  });
});
