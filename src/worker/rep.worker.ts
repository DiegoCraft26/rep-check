import { decodeXmlBytes } from '../engine/decode';
import { isXmlFileName } from '../engine/parser';
import { processXmlFiles } from '../engine/reconcile';
import type { InputFile } from '../engine/types';
import { expandZip } from '../engine/zip';
import type { WorkerRequest, WorkerResponse } from './protocol';

const ctx = self as unknown as {
  postMessage(message: WorkerResponse): void;
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
};

function post(msg: WorkerResponse) {
  ctx.postMessage(msg);
}

ctx.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  if (!msg || msg.type !== 'process') return;
  const { runId, entries } = msg;
  const started = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  try {
    const inputs: InputFile[] = [];
    const total = entries.length;
    let processed = 0;
    let lastReported = 0;
    for (const entry of entries) {
      processed += 1;
      const lowerName = entry.name.toLowerCase();
      if (isXmlFileName(entry.name)) {
        let bytes = new Uint8Array(0);
        try {
          bytes = new Uint8Array(await entry.file.arrayBuffer());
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
        // Expande el ZIP en memoria (con límites anti zip-bomb) y añade solo sus XML.
        try {
          const bytes = new Uint8Array(await entry.file.arrayBuffer());
          inputs.push(...expandZip(entry.name, bytes));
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
        // Los archivos que no son .xml ni .zip se omiten sin leer su contenido.
        inputs.push({ name: entry.name, text: '' });
      }
      if (processed - lastReported >= 250 || processed === total) {
        lastReported = processed;
        post({ type: 'progress', runId, processed, total });
        // Ceder el hilo para que el mensaje de progreso se entregue.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    const result = processXmlFiles(inputs);
    const finished = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    post({ type: 'result', runId, result, readMs: Math.max(0, finished - started) });
  } catch (err: any) {
    post({
      type: 'error',
      runId,
      message: err?.message ? String(err.message) : 'Error desconocido al procesar los XML.',
    });
  }
};
