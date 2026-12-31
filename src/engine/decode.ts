/**
 * Decodificación de los bytes de un XML respetando BOM y la codificación declarada.
 *
 * El navegador decodifica siempre como UTF-8 con `File.text()`: un CFDI en ISO-8859-1 pierde
 * la Ñ o los acentos (cambia RFC y nombres) y uno en UTF-16 queda ilegible.
 */
export type DecodeResult = { ok: true; text: string } | { ok: false; message: string };

function startsWith(bytes: Uint8Array, ...sig: number[]): boolean {
  return bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b);
}

/** Lee `encoding="..."` de la declaración XML; '' si no hay. */
function declaredEncoding(bytes: Uint8Array): string {
  let head = '';
  const n = Math.min(bytes.length, 256);
  for (let i = 0; i < n; i++) head += String.fromCharCode(bytes[i]);
  const m = /^\s*(?:\u00EF\u00BB\u00BF)?\s*<\?xml[^>]*?encoding\s*=\s*["']([A-Za-z0-9._:-]+)["']/.exec(head);
  return m ? m[1].toLowerCase() : '';
}

function decodeAs(bytes: Uint8Array, label: string, fatal: boolean): string | null {
  try {
    return new TextDecoder(label, { fatal }).decode(bytes);
  } catch {
    return null;
  }
}

export function decodeXmlBytes(bytes: Uint8Array): DecodeResult {
  let label = '';
  if (startsWith(bytes, 0xff, 0xfe) || startsWith(bytes, 0x3c, 0x00)) label = 'utf-16le';
  else if (startsWith(bytes, 0xfe, 0xff) || startsWith(bytes, 0x00, 0x3c)) label = 'utf-16be';
  else if (startsWith(bytes, 0xef, 0xbb, 0xbf)) label = 'utf-8';
  else {
    label = declaredEncoding(bytes) || 'utf-8';
    // Si la declaración se pudo leer byte a byte, el archivo no está en UTF-16 aunque lo diga.
    if (label.startsWith('utf-16') || label === 'ucs-2') label = 'utf-8';
  }
  const text = decodeAs(bytes, label, true);
  if (text !== null) return { ok: true, text };
  // Declarado (o supuesto) UTF-8 con bytes que no lo son: en la práctica es Windows-1252.
  if (label === 'utf-8') {
    const latin = decodeAs(bytes, 'windows-1252', false);
    if (latin !== null) return { ok: true, text: latin };
  }
  return {
    ok: false,
    message: `No se pudo leer el archivo con la codificación declarada (${label}); guárdalo en UTF-8 y vuelve a cargarlo.`,
  };
}
