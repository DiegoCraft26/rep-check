import { processXmlFiles } from '../engine/reconcile';
import type { InputFile, ReconcileResult } from '../engine/types';
import { leerDocumento } from './lector';
import type { Cfdi, Copia, ItemMetadata, Lista69B, Lote, Problema } from './tipos';

/** Campos que deben coincidir para tratar dos archivos con el mismo folio como copias. */
const huella = (c: Cfdi) =>
  [c.tipo, c.fecha, c.emisorRfc, c.receptorRfc, c.subtotal, c.totalOriginal, c.moneda, c.metodo, c.forma, c.uso,
    c.conceptos.length, c.pagos.map((p) => `${p.fecha}/${p.monto}/${p.doctos.map((d) => d.uuid + d.pagado).join()}`).join(';')].join('|');

/**
 * Lee cada XML una sola vez y alimenta con él la conciliación de REP y el revisor.
 */
export function cargarLote(
  archivos: InputFile[],
  extra: { metadata?: Map<string, ItemMetadata>; lista?: Lista69B | null } = {},
): { lote: Lote; conciliacion: ReconcileResult } {
  const cfdis: Cfdi[] = [];
  const problemas: Problema[] = [];
  const copias: Copia[] = [];
  const acuses = new Map<string, string>();
  const porUuid = new Map<string, number>();

  const conciliacion = processXmlFiles(archivos, {
    onArchivo: (archivo, doc, error) => {
      if (!doc) {
        problemas.push({ archivo, mensaje: error ?? 'No se pudo leer.' });
        return false;
      }
      const l = leerDocumento(doc, archivo, cfdis.length);
      if (l.clase === 'acuse') {
        for (const u of l.uuids) acuses.set(u, l.fecha);
        return true;
      }
      if (l.clase === 'problema') {
        problemas.push({ archivo, mensaje: l.mensaje });
        return false;
      }
      const c = l.cfdi;
      const previo = porUuid.get(c.uuid);
      if (previo !== undefined) {
        copias.push({ id: previo, archivo, distinta: huella(cfdis[previo]) !== huella(c) });
      } else {
        porUuid.set(c.uuid, c.id);
        cfdis.push(c);
      }
      // Nómina y traslado no participan en la conciliación de REP.
      return c.tipo === 'N' || c.tipo === 'T';
    },
  });
  return {
    lote: {
      cfdis,
      problemas,
      copias,
      acuses,
      metadata: extra.metadata ?? new Map(),
      lista: extra.lista ?? null,
    },
    conciliacion,
  };
}
