import { unzipSync } from 'fflate';
import { decodeXmlBytes } from './decode';
import { isXmlFileName, MAX_FILE_BYTES } from './parser';
import type { InputFile, RuleId, Severity } from './types';

export interface ZipLimits {
  maxCompressedBytes: number;
  maxTotalUncompressedBytes: number;
  maxEntries: number;
  maxFileBytes: number;
}

export const DEFAULT_ZIP_LIMITS: ZipLimits = {
  maxCompressedBytes: 120_000_000,
  maxTotalUncompressedBytes: 300_000_000,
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
  let anidados = 0;
  let extracted: Record<string, Uint8Array>;
  try {
    extracted = unzipSync(data, {
      filter: (file) => {
        totalEntries += 1;
        const lower = file.name.toLowerCase();
        // Metadatos de macOS (__MACOSX/._x.xml): no son CFDI.
        if (lower.startsWith('__macosx/')) return false;
        if (/\.(zip|rar|7z)$/.test(lower)) anidados += 1;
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
    const decoded = decodeXmlBytes(extracted[name]);
    out.push(
      decoded.ok
        ? { name: `${zipName}/${name}`, text: decoded.text }
        : zipError(`${zipName}/${name}`, 'CODIFICACION', decoded.message),
    );
  }
  // unzipSync indexa por nombre: dos entradas con la misma ruta dejan solo la última.
  if (names.length < xmlEntries) {
    out.push(
      zipError(
        zipName,
        'ZIP_REPETIDOS',
        `El ZIP ${zipName} trae ${xmlEntries - names.length} XML con la misma ruta que otro y solo se leyó uno; descomprímelo en carpetas distintas y vuelve a cargar.`,
      ),
    );
  }
  if (anidados > 0) {
    out.push(
      zipError(
        zipName,
        'ZIP_ANIDADO',
        `El ZIP ${zipName} contiene ${anidados} archivo(s) comprimido(s) adentro que no se abrieron; extráelos y vuelve a cargar.`,
      ),
    );
  }
  if (skipped > 0) {
    out.push(
      zipError(
        zipName,
        'ZIP_LIMITE',
        `El ZIP ${zipName} contiene ${skipped} entrada(s) XML omitida(s) por exceder los límites (${lim.maxEntries} archivos, ${lim.maxFileBytes} bytes por archivo o ${lim.maxTotalUncompressedBytes} bytes en total). La conciliación está incompleta: divide el ZIP.`,
      ),
    );
  } else if (xmlEntries === 0 && anidados === 0) {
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

/** Extrae de un ZIP los .txt y .csv (metadata del SAT, lista 69-B) con los mismos límites. */
export function extraerAuxiliares(
  zipName: string,
  data: Uint8Array,
  limits: Partial<ZipLimits> = {},
): { nombre: string; bytes: Uint8Array }[] {
  const lim: ZipLimits = { ...DEFAULT_ZIP_LIMITS, ...limits };
  if (data.byteLength > lim.maxCompressedBytes) return [];
  let total = 0;
  try {
    const archivos = unzipSync(data, {
      filter: (f) => {
        const n = f.name.toLowerCase();
        if (n.startsWith('__macosx/') || !/\.(txt|csv)$/.test(n)) return false;
        total += f.originalSize;
        return total <= lim.maxTotalUncompressedBytes;
      },
    });
    return Object.entries(archivos).map(([n, bytes]) => ({ nombre: `${zipName}/${n}`, bytes }));
  } catch {
    // expandZip ya reporta el ZIP ilegible.
    return [];
  }
}
