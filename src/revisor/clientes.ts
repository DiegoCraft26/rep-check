import { esGenerico } from './catalogos';
import type { CandidatoCliente, Cfdi } from './tipos';

const RFC_EN_TEXTO = /(?:^|[^A-Z0-9Ñ&])([A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3})(?![A-Z0-9])/g;

/** RFC escritos en las carpetas (o el ZIP) que contienen el archivo, sin contar su propio nombre. */
function rfcEnCarpetas(archivo: string): string[] {
  const carpetas = archivo.toUpperCase().split('/').slice(0, -1).join('/');
  return carpetas ? [...carpetas.matchAll(RFC_EN_TEXTO)].map((m) => m[1]) : [];
}

/** Todos los RFC del lote con cuántos comprobantes emitieron y recibieron, de más a menos. */
export function candidatos(cfdis: Cfdi[]): CandidatoCliente[] {
  const mapa = new Map<string, CandidatoCliente>();
  const de = (rfc: string, nombre: string) => {
    let c = mapa.get(rfc);
    if (!c) mapa.set(rfc, (c = { rfc, nombre, emitidas: 0, recibidas: 0 }));
    if (!c.nombre) c.nombre = nombre;
    return c;
  };
  for (const c of cfdis) {
    if (!esGenerico(c.emisorRfc)) de(c.emisorRfc, c.emisorNombre).emitidas += 1;
    if (!esGenerico(c.receptorRfc)) de(c.receptorRfc, c.receptorNombre).recibidas += 1;
  }
  return [...mapa.values()].sort(
    (a, b) => b.emitidas + b.recibidas - (a.emitidas + a.recibidas) || (a.rfc < b.rfc ? -1 : 1),
  );
}

/**
 * Propone qué RFC son clientes del despacho. Primero los que dan nombre a una carpeta; después,
 * el RFC que aparece en más comprobantes sin cubrir, hasta que lo restante sea marginal.
 * Es una propuesta: la persona la confirma o la cambia en pantalla.
 */
export function sugerirClientes(cfdis: Cfdi[]): string[] {
  const elegidos = new Set<string>();
  for (const c of cfdis) {
    for (const rfc of rfcEnCarpetas(c.archivo)) {
      if (rfc === c.emisorRfc || rfc === c.receptorRfc) elegidos.add(rfc);
    }
  }
  let resto = cfdis.filter((c) => !elegidos.has(c.emisorRfc) && !elegidos.has(c.receptorRfc));
  const minimo = Math.max(3, Math.ceil(cfdis.length * 0.02));
  while (resto.length > 0) {
    const lista = candidatos(resto);
    const mejor = lista[0];
    if (!mejor) break;
    const n = mejor.emitidas + mejor.recibidas;
    if (n < minimo && elegidos.size > 0) break;
    // Empate: gana quien emite y recibe; si persiste, se proponen todos y la persona decide.
    const empate = lista.filter((x) => x.emitidas + x.recibidas === n);
    const ambos = empate.filter((x) => x.emitidas > 0 && x.recibidas > 0);
    const ganadores = ambos.length > 0 ? ambos.slice(0, 1) : empate.length <= 2 ? empate : empate.slice(0, 1);
    for (const g of ganadores) elegidos.add(g.rfc);
    resto = resto.filter((c) => !elegidos.has(c.emisorRfc) && !elegidos.has(c.receptorRfc));
  }
  return candidatos(cfdis)
    .map((c) => c.rfc)
    .filter((r) => elegidos.has(r));
}
