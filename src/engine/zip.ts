import { strFromU8, unzipSync } from 'fflate';
import { isXmlFileName, MAX_FILE_BYTES } from './parser';
import type { InputFile, RuleId, Severity } from './types';

export interface ZipLimits {
  maxCompressedBytes: number;
  maxTotalUncompressedBytes: number;
  maxEntries: number;
  maxFileBytes: number;
}

export const DEFAULT_ZIP_LIMITS: ZipLimits = {
  maxCompressedBytes: 50_000_000,
  maxTotalUncompressedBytes: 100_000_000,
  maxEntries: 20_000,
  maxFileBytes: MAX_FILE_BYTES,
};

function zipError(
  zipName: string,
  code: string,
  message: string,
  severity: Severity = 'error',
): InputFile {
  const ruleId: RuleId = 'R01';
  return {
    name: zipName,
    text: '',
    error: { ruleId, code: `${ruleId}:${code}`, message, severity },
  };
}

/**
 * Expande un archivo ZIP en memoria y devuelve únicamente sus entradas .xml
 * como InputFile (nunca escribe en disco). Aplica límites anti zip-bomb:
 * tamaño comprimido, total descomprimido, tamaño por archivo y número de entradas.
 * Los errores del ZIP se representan como InputFile.error (alerta R01) para que el
 * motor los reporte sin abortar el resto del lote.
 */
export function expandZip(
  zipName: string,
  data: Uint8Array,
  limits: Partial<ZipLimits> = {},
): InputFile[] {
  const lim: ZipLimits = { ...DEFAULT_ZIP_LIMITS, ...limits };
  if (data.byteLength > lim.maxCompressedBytes) {
    return [
      zipError(
        zipName,
        'ZIP_GRANDE',
        `El ZIP ${zipName} excede el límite de ${lim.maxCompressedBytes} bytes comprimidos y no se procesó.`,
      ),
    ];
  }

  let xmlEntries = 0;
  let skipped = 0;
  let totalUncompressed = 0;
  let totalEntries = 0;
  let extracted: Record<string, Uint8Array>;
  try {
    extracted = unzipSync(data, {
      filter: (file) => {
        totalEntries += 1;
        const lower = file.name.toLowerCase();
        if (lower.endsWith('/') || !isXmlFileName(lower)) return false;
        if (totalEntries > lim.maxEntries || xmlEntries >= lim.maxEntries) {
          skipped += 1;
          return false;
        }
        if (
          file.originalSize > lim.maxFileBytes ||
          totalUncompressed + file.originalSize > lim.maxTotalUncompressedBytes
        ) {
          skipped += 1;
          return false;
        }
        totalUncompressed += file.originalSize;
        xmlEntries += 1;
        return true;
      },
    });
  } catch (err: any) {
    return [
      zipError(
        zipName,
        'ZIP_INVALIDO',
        `No se pudo leer el ZIP ${zipName}: ${err?.message ? String(err.message) : 'archivo inválido'}.`,
      ),
    ];
  }

  const out: InputFile[] = [];
  const names = Object.keys(extracted).sort((a, b) => a.localeCompare(b));
  for (const name of names) {
    try {
      const text = strFromU8(extracted[name]);
      out.push({ name: `${zipName}/${name}`, text });
    } catch (err: any) {
      out.push(
        zipError(
          `${zipName}/${name}`,
          'ZIP_INVALIDO',
          `No se pudo decodificar ${name} dentro de ${zipName}: ${err?.message ?? 'error'}.`,
        ),
      );
    }
  }
  if (skipped > 0) {
    out.push(
      zipError(
        zipName,
        'ZIP_LIMITE',
        `El ZIP ${zipName} contiene ${skipped} entrada(s) XML omitida(s) por exceder los límites (${lim.maxEntries} archivos, ${lim.maxFileBytes} bytes por archivo o ${lim.maxTotalUncompressedBytes} bytes en total).`,
        'warn',
      ),
    );
  } else if (xmlEntries === 0) {
    out.push(
      zipError(
        zipName,
        'ZIP_SIN_XML',
        `El ZIP ${zipName} no contiene archivos .xml procesables.`,
        'warn',
      ),
    );
  }
  return out;
}
