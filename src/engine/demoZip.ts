import { strToU8, zipSync } from 'fflate';

export const DEMO_ZIP_FILENAME = 'rep-check-demo-sintetica.zip';

/** Convierte una ruta de import.meta.glob a una ruta relativa dentro del ZIP demo. */
export function cleanFixtureName(path: string): string {
  const idx = path.indexOf('/xml/');
  if (idx >= 0) return path.slice(idx + 5);
  const parts = path.split('/');
  return parts[parts.length - 1] || path;
}

/**
 * Genera en memoria un ZIP con los XML sintéticos de la demo (sin red ni disco).
 * Las entradas se ordenan por nombre para un ZIP determinista.
 */
export function buildDemoZip(fixtureModules: Record<string, string>): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  for (const [path, text] of Object.entries(fixtureModules).sort(([a], [b]) => a.localeCompare(b))) {
    files[cleanFixtureName(path)] = strToU8(text);
  }
  // mtime fijo (1980-01-01) para que el ZIP sea determinista y no revele la hora de generación.
  return zipSync(files, { level: 6, mtime: new Date(Date.UTC(1980, 0, 1, 12, 0, 0)) });
}
