import type { ReconcileResult } from '../engine/types';
import type { Analisis, CandidatoCliente, Cfdi, OpcionesAnalisis, Problema } from '../revisor/tipos';

export interface WorkerFileEntry {
  name: string;
  file: File;
}

/** El CFDI sin sus conceptos: esos se quedan en el worker hasta que se pide el Excel. */
export type CfdiVista = Omit<Cfdi, 'conceptos'>;

export interface Listas {
  lista69B: { archivo: string; corte: string; total: number } | null;
  /** Comprobantes listados en la metadata del SAT ya cargada. */
  metadata: number;
}

export interface Revision {
  cfdis: CfdiVista[];
  problemas: Problema[];
  candidatos: CandidatoCliente[];
  meses: string[];
  analisis: Analisis;
  listas: Listas;
}

export type WorkerRequest =
  | { type: 'process'; runId: number; entries: WorkerFileEntry[] }
  | { type: 'analizar'; runId: number; opciones: OpcionesAnalisis }
  | { type: 'excel'; runId: number; opciones: OpcionesAnalisis; despacho: string }
  | { type: 'limpiar' };

export type WorkerResponse =
  | { type: 'progress'; runId: number; processed: number; total: number }
  | { type: 'result'; runId: number; result: ReconcileResult; readMs: number; revision: Revision }
  | {
      /** La carga solo traía listas o metadata: el lote anterior sigue igual. */
      type: 'auxiliares';
      runId: number;
      reconocidos: string[];
      listas: Listas;
      analisis: Analisis | null;
    }
  | { type: 'analisis'; runId: number; analisis: Analisis }
  | { type: 'excel'; runId: number; bytes: Uint8Array }
  | { type: 'error'; runId: number; message: string };
