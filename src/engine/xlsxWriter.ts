import { strToU8, zipSync } from 'fflate';

export type XlsxStyle = 'default' | 'header' | 'title' | 'total' | 'money' | 'moneyTotal';

export type XlsxCellValue = string | number | null | undefined;

export interface XlsxCell {
  value: XlsxCellValue;
  style?: XlsxStyle;
}

export type XlsxCellInput = XlsxCellValue | XlsxCell;

export interface XlsxAutoFilter {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
}

export interface XlsxSheet {
  name: string;
  /** Anchos de columna (en caracteres) por índice 0-based. */
  columns: number[];
  /** Número de filas superiores congeladas (0 = sin congelar). */
  freezeRows?: number;
  autoFilter?: XlsxAutoFilter;
  rows: XlsxCellInput[][];
}

export interface XlsxWorkbookSpec {
  sheets: XlsxSheet[];
  creator?: string;
  title?: string;
  description?: string;
}

const STYLE_INDEX: Record<XlsxStyle, number> = {
  default: 0,
  header: 1,
  title: 2,
  total: 3,
  money: 4,
  moneyTotal: 5,
};

const STYLE_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="4">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="14"/><color rgb="FF1E3A5F"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><name val="Calibri"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF5"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFC9D5E3"/></left><right style="thin"><color rgb="FFC9D5E3"/></right><top style="thin"><color rgb="FFC9D5E3"/></top><bottom style="thin"><color rgb="FFC9D5E3"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="4" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="4" fontId="3" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Escapa texto para XML y elimina caracteres de control inválidos en XML 1.0. */
export function escapeXmlText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function colRef(colIndex: number): string {
  let n = colIndex + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function cellXml(ref: string, input: XlsxCellInput): string {
  const cell: XlsxCell =
    input !== null && typeof input === 'object' ? input : { value: input };
  const value = cell.value;
  if (value === null || value === undefined) return '';
  const style = STYLE_INDEX[cell.style ?? 'default'] ?? 0;
  const styleAttr = style ? ` s="${style}"` : '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    return `<c r="${ref}"${styleAttr}><v>${value}</v></c>`;
  }
  return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXmlText(
    String(value),
  )}</t></is></c>`;
}

function sheetXml(sheet: XlsxSheet): string {
  const rows = sheet.rows;
  const maxCols = Math.max(
    sheet.columns.length,
    ...rows.map((r) => r.length),
    1,
  );
  const lastRow = Math.max(rows.length, 1);
  const dimension = `A1:${colRef(maxCols - 1)}${lastRow}`;

  const colsXml = sheet.columns
    .map(
      (w, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${Math.max(1, Number(w) || 10)}" customWidth="1"/>`,
    )
    .join('');
  const colsBlock = colsXml ? `<cols>${colsXml}</cols>` : '';

  const rowXml = rows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = cells
        .map((cell, cIdx) => cellXml(`${colRef(cIdx)}${rowNum}`, cell))
        .join('');
      if (!cellsXml) return '';
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  const freezeRows = sheet.freezeRows ?? 0;
  const paneXml =
    freezeRows > 0
      ? `<pane ySplit="${freezeRows}" topLeftCell="A${freezeRows + 1}" activePane="bottomLeft" state="frozen"/>`
      : '';
  const viewsXml = `<sheetViews><sheetView workbookViewId="0">${paneXml}</sheetView></sheetViews>`;

  let filterXml = '';
  if (sheet.autoFilter) {
    const f = sheet.autoFilter;
    filterXml = `<autoFilter ref="${colRef(f.fromCol - 1)}${f.fromRow}:${colRef(f.toCol - 1)}${f.toRow}"/>`;
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="${dimension}"/>${viewsXml}<sheetFormatPr defaultRowHeight="15"/>${colsBlock}<sheetData>${rowXml}</sheetData>${filterXml}</worksheet>`;
}

function workbookXml(sheets: XlsxSheet[]): string {
  const sheetTags = sheets
    .map(
      (s, i) =>
        `<sheet name="${escapeXmlText(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetTags}</sheets></workbook>`;
}

function contentTypesXml(sheetCount: number): string {
  const sheetOverrides = Array.from({ length: sheetCount }, (_, i) => {
    const n = i + 1;
    return `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheetOverrides}</Types>`;
}

function rootRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
}

function workbookRelsXml(sheetCount: number): string {
  const sheetRels = Array.from({ length: sheetCount }, (_, i) => {
    const n = i + 1;
    return `<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetRels}<Relationship Id="rId${sheetCount + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
}

/**
 * Generador XLSX mínimo y determinista (OOXML) con celdas inline string,
 * números, 6 estilos, anchos de columna, paneles congelados y autofiltro.
 * Sin dependencias de Node: usa fflate para comprimir el ZIP.
 */
export function buildXlsx(spec: XlsxWorkbookSpec): Uint8Array {
  const sheets = spec.sheets;
  if (sheets.length === 0) throw new Error('El libro debe tener al menos una hoja');
  const seenNames = new Set<string>();
  for (const sheet of sheets) {
    if (!sheet.name || sheet.name.length > 31) {
      throw new Error('Nombre de hoja inválido: debe tener entre 1 y 31 caracteres');
    }
    if (/[\[\]:*?/\\]/.test(sheet.name)) {
      throw new Error(`Nombre de hoja inválido (caracteres prohibidos): ${sheet.name}`);
    }
    const key = sheet.name.toLocaleLowerCase('es');
    if (seenNames.has(key)) {
      throw new Error(`Nombre de hoja duplicado: ${sheet.name}`);
    }
    seenNames.add(key);
  }
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(contentTypesXml(sheets.length)),
    '_rels/.rels': strToU8(rootRelsXml()),
    'xl/workbook.xml': strToU8(workbookXml(sheets)),
    'xl/_rels/workbook.xml.rels': strToU8(workbookRelsXml(sheets.length)),
    'xl/styles.xml': strToU8(STYLE_XML),
  };
  sheets.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sheet));
  });
  // mtime fijo: el ZIP debe ser byte-a-byte determinista entre ejecuciones/segundos.
  return zipSync(files, { level: 6, mtime: new Date(2000, 0, 1, 0, 0, 0) });
}
