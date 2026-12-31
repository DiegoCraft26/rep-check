import { aCentavos } from './dinero';
import type { Centavos, ItemMetadata, Lista69B, Registro69B } from './tipos';

/** Lee CSV con comillas y saltos de línea dentro de celdas. */
export function leerCsv(texto: string, sep: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = '';
  let comillas = false;
  const cerrarFila = () => {
    fila.push(celda);
    filas.push(fila);
    fila = [];
    celda = '';
  };
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          celda += '"';
          i += 1;
        } else comillas = false;
      } else celda += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) {
      fila.push(celda);
      celda = '';
    } else if (c === '\n') cerrarFila();
    else if (c !== '\r') celda += c;
  }
  if (celda !== '' || fila.length > 0) cerrarFila();
  return filas;
}

export const normalizar = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();

const RFC_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;

/** Situación de la lista sin variantes de escritura: 'Definitivos' y 'Definitivo' son lo mismo. */
export function claseSituacion(s: string): 'definitivo' | 'presunto' | 'desvirtuado' | 'sentencia' | 'otra' {
  const n = normalizar(s);
  if (n.startsWith('DEFINITIVO')) return 'definitivo';
  if (n.startsWith('PRESUNTO')) return 'presunto';
  if (n.startsWith('DESVIRTUADO')) return 'desvirtuado';
  if (n.startsWith('SENTENCIA')) return 'sentencia';
  return 'otra';
}

const COLUMNA_FECHA: Record<string, RegExp> = {
  definitivo: /DOF.*DEFINITIVO/,
  presunto: /DOF.*PRESUNTO/,
  desvirtuado: /DOF.*DESVIRTUADO/,
  sentencia: /DOF.*SENTENCIA/,
};

/**
 * Lee el "Listado completo" del art. 69-B que publica el SAT. Busca los encabezados por nombre
 * (RFC y Situación del contribuyente), así que tolera renglones de título y otro separador.
 * Devuelve null si el archivo no es esa lista.
 */
export function leerLista69B(texto: string, archivo: string): Lista69B | null {
  const inicio = texto.slice(0, 20_000);
  if (!/RFC/i.test(inicio) || !/situaci/i.test(inicio)) return null;
  const linea = inicio.split(/\r?\n/).find((l) => /RFC/i.test(l) && /situaci/i.test(l)) ?? '';
  const cuenta = (c: string) => linea.split(c).length;
  const sep = [',', ';', '\t'].sort((a, b) => cuenta(b) - cuenta(a))[0];
  const filas = leerCsv(texto, sep);
  const iEnc = filas.findIndex((f) => {
    const n = f.map(normalizar);
    return n.includes('RFC') && n.some((c) => c.startsWith('SITUACION'));
  });
  if (iEnc < 0) return null;
  const enc = filas[iEnc].map(normalizar);
  const cRfc = enc.indexOf('RFC');
  const cSit = enc.findIndex((c) => c.startsWith('SITUACION'));
  const cNom = enc.findIndex((c) => c.startsWith('NOMBRE'));
  const cFecha = Object.fromEntries(
    Object.entries(COLUMNA_FECHA).map(([k, re]) => [k, enc.findIndex((c) => re.test(c))]),
  );
  const titulo = filas
    .slice(0, iEnc)
    .map((f) => f.join(' ').trim())
    .join(' ');
  const corte = /al\s+(\d{1,2}\s+de\s+\p{L}+\s+(?:de|del)\s+\d{4})/iu.exec(titulo)?.[1] ?? '';
  const registros = new Map<string, Registro69B>();
  let total = 0;
  for (const f of filas.slice(iEnc + 1)) {
    const rfc = (f[cRfc] ?? '').trim().toUpperCase();
    const situacion = (f[cSit] ?? '').trim();
    if (!situacion) continue;
    total += 1;
    // La lista oculta algunos RFC con X; no se pueden cruzar.
    if (!RFC_RE.test(rfc)) continue;
    const col = cFecha[claseSituacion(situacion)] ?? -1;
    registros.set(rfc, {
      rfc,
      nombre: cNom >= 0 ? (f[cNom] ?? '').trim() : '',
      situacion,
      fecha: col >= 0 ? (f[col] ?? '').trim() : '',
    });
  }
  return total > 0 ? { archivo, corte, total, registros } : null;
}

/**
 * Lee la metadata en .txt que entrega la descarga masiva del SAT: columnas separadas por ~ con
 * encabezado Uuid~RfcEmisor~...~Estatus~FechaCancelacion. Devuelve null si no es ese archivo.
 */
export function leerMetadata(texto: string): ItemMetadata[] | null {
  const lineas = texto.replace(/^\uFEFF/, '').split(/\r?\n/);
  const enc = (lineas[0] ?? '').split('~').map((c) => normalizar(c));
  const col = (n: string) => enc.indexOf(n);
  const cUuid = col('UUID');
  const cEst = col('ESTATUS');
  if (cUuid < 0 || cEst < 0 || col('RFCEMISOR') < 0) return null;
  const out: ItemMetadata[] = [];
  for (const l of lineas.slice(1)) {
    if (!l.trim()) continue;
    const f = l.split('~');
    const v = (n: string) => (f[col(n)] ?? '').trim();
    const uuid = (f[cUuid] ?? '').trim().toUpperCase();
    // Un nombre con salto de línea parte el renglón: sin folio fiscal no se puede cruzar.
    if (!/^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/.test(uuid)) continue;
    const estatus = normalizar(f[cEst] ?? '');
    out.push({
      uuid,
      emisorRfc: v('RFCEMISOR').toUpperCase(),
      emisorNombre: v('NOMBREEMISOR'),
      receptorRfc: v('RFCRECEPTOR').toUpperCase(),
      receptorNombre: v('NOMBRERECEPTOR'),
      fecha: v('FECHAEMISION').replace(' ', 'T'),
      monto: v('MONTO'),
      tipo: v('EFECTOCOMPROBANTE').slice(0, 1).toUpperCase(),
      cancelado: estatus === '0' || estatus.startsWith('CANCELAD'),
      fechaCancelacion: v('FECHACANCELACION'),
    });
  }
  return out;
}

export const montoMetadata = (m: ItemMetadata): Centavos => aCentavos(m.monto.replace(/[$,]/g, '')) ?? 0;
