import type { ReconcileResult } from '../engine/types';

export interface WorkerFileEntry {
  name: string;
  file: File;
}

export type WorkerRequest = {
  type: 'process';
  runId: number;
  entries: WorkerFileEntry[];
};

export type WorkerResponse =
  | { type: 'progress'; runId: number; processed: number; total: number }
  | { type: 'result'; runId: number; result: ReconcileResult; readMs: number }
  | { type: 'error'; runId: number; message: string };
