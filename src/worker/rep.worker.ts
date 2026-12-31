import { decodeXmlBytes } from '../engine/decode';
import { isXmlFileName } from '../engine/parser';
import type { InputFile } from '../engine/types';
import { expandZip, extraerAuxiliares } from '../engine/zip';
import { analizar, indexar, type Indices } from '../revisor/analisis';
import { candidatos, sugerirClientes } from '../revisor/clientes';
import { excelRevisor } from '../revisor/excel';
import { leerLista69B, leerMetadata } from '../revisor/listas';
import { cargarLote } from '../revisor/lote';
import type { ItemMetadata, Lista69B, Lote, OpcionesAnalisis } from '../revisor/tipos';
import type { Listas, Revision, WorkerFileEntry, WorkerRequest, WorkerResponse } from './protocol';

const ctx = self as unknown as {
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
};

const ahora = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// Lo cargado vive solo en la memoria de esta pestaña.
let lote: Lote | null = null;
let indices: Indices | null = null;
let opciones: OpcionesAnalisis = { clientes: [], desde: '', hasta: '' };
let lista: Lista69B | null = null;
let metadata = new Map<string, ItemMetadata>();

const listas = (): Listas => ({
  lista69B: lista && { archivo: lista.archivo, corte: lista.corte, total: lista.total },
  metadata: metadata.size,
});

/** Reconoce la lista 69-B o la metadata por su contenido, no por el nombre del archivo. */
function leerAuxiliar(nombre: string, bytes: Uint8Array): boolean {
  const d = decodeXmlBytes(bytes);
  if (!d.ok) return false;
  const items = leerMetadata(d.text);
  if (items) {
    for (const m of items) {
      const previo = metadata.get(m.uuid);
      // Dos descargas del mismo folio: una cancelación nunca se pierde.
      if (!previo || !previo.cancelado) metadata.set(m.uuid, m);
    }
    return true;
  }
  const l = leerLista69B(d.text, nombre);
  if (!l) return false;
  lista = l;
  return true;
}

function reindexar() {
  if (!lote) return;
  lote.lista = lista;
  lote.metadata = metadata;
  indices = indexar(lote);
}

async function leerBytes(entry: WorkerFileEntry): Promise<Uint8Array> {
  return new Uint8Array(await entry.file.arrayBuffer());
}

async function procesar(runId: number, entries: WorkerFileEntry[]) {
  const started = ahora();
  const inputs: InputFile[] = [];
  const reconocidos: string[] = [];
  const total = entries.length;
  let processed = 0;
  let lastReported = 0;
  for (const entry of entries) {
    processed += 1;
    const lowerName = entry.name.toLowerCase();
    if (isXmlFileName(entry.name)) {
      let bytes: Uint8Array = new Uint8Array(0);
      try {
        bytes = await leerBytes(entry);
      } catch {
        // Queda vacío y el motor lo reporta como ilegible.
      }
      const decoded = decodeXmlBytes(bytes);
      inputs.push(
        decoded.ok
          ? { name: entry.name, text: decoded.text }
          : {
              name: entry.name,
              text: '',
              error: { ruleId: 'R01', code: 'R01:CODIFICACION', message: decoded.message },
            },
      );
    } else if (lowerName.endsWith('.zip')) {
      // Expande el ZIP en memoria (con límites anti zip-bomb) y añade sus XML y listas.
      try {
        const bytes = await leerBytes(entry);
        const aux = extraerAuxiliares(entry.name, bytes).filter((a) => leerAuxiliar(a.nombre, a.bytes));
        reconocidos.push(...aux.map((a) => a.nombre));
        const xml = expandZip(entry.name, bytes);
        // Un ZIP que solo trae metadata no es un ZIP sin contenido útil.
        inputs.push(...xml.filter((x) => !(aux.length > 0 && x.error?.code === 'R01:ZIP_SIN_XML')));
      } catch (err: any) {
        inputs.push({
          name: entry.name,
          text: '',
          error: {
            ruleId: 'R01',
            code: 'R01:ZIP_INVALIDO',
            message: `No se pudo leer el ZIP ${entry.name}: ${err?.message ?? 'error'}.`,
            severity: 'error',
          },
        });
      }
    } else {
      let util = false;
      if (/\.(txt|csv)$/.test(lowerName)) {
        try {
          util = leerAuxiliar(entry.name, await leerBytes(entry));
        } catch {
          // Se trata como cualquier otro archivo que no es CFDI.
        }
      }
      if (util) reconocidos.push(entry.name);
      // Los demás archivos se omiten sin leer su contenido.
      else inputs.push({ name: entry.name, text: '' });
    }
    if (processed - lastReported >= 250 || processed === total) {
      lastReported = processed;
      ctx.postMessage({ type: 'progress', runId, processed, total });
      // Ceder el hilo para que el mensaje de progreso se entregue.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  if (!inputs.some((i) => i.error || isXmlFileName(i.name))) {
    if (reconocidos.length > 0) reindexar();
    ctx.postMessage({
      type: 'auxiliares',
      runId,
      reconocidos,
      listas: listas(),
      analisis: lote && indices && reconocidos.length > 0 ? analizar(lote, opciones, indices) : null,
    });
    return;
  }

  const cargado = cargarLote(inputs, { metadata, lista });
  lote = cargado.lote;
  indices = indexar(lote);
  opciones = { clientes: sugerirClientes(lote.cfdis), desde: '', hasta: '' };
  const revision: Revision = {
    cfdis: lote.cfdis.map(({ conceptos: _, ...c }) => c),
    problemas: lote.problemas,
    candidatos: candidatos(lote.cfdis),
    meses: [...new Set(lote.cfdis.map((c) => c.fecha.slice(0, 7)))].sort(),
    analisis: analizar(lote, opciones, indices),
    listas: listas(),
  };
  ctx.postMessage({
    type: 'result',
    runId,
    result: cargado.conciliacion,
    readMs: Math.max(0, ahora() - started),
    revision,
  });
}

ctx.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  if (!msg) return;
  if (msg.type === 'limpiar') {
    lote = null;
    indices = null;
    lista = null;
    metadata = new Map();
    return;
  }
  const { runId } = msg;
  try {
    if (msg.type === 'process') {
      await procesar(runId, msg.entries);
    } else if (lote && indices) {
      if (msg.type === 'analizar') {
        opciones = msg.opciones;
        ctx.postMessage({ type: 'analisis', runId, analisis: analizar(lote, opciones, indices) });
      } else if (msg.type === 'excel') {
        const bytes = excelRevisor(lote, analizar(lote, msg.opciones, indices), msg.despacho);
        ctx.postMessage({ type: 'excel', runId, bytes }, [bytes.buffer]);
      }
    }
  } catch (err: any) {
    ctx.postMessage({
      type: 'error',
      runId,
      message: err?.message ? String(err.message) : 'Error desconocido al procesar los XML.',
    });
  }
};
