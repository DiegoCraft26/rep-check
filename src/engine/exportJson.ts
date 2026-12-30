import type { ReconcileResult } from './types';

export const JSON_SCHEMA = 'rep-check/conciliacion/v1';

/**
 * Serializa el resultado de conciliación a JSON determinista (sin marcas de tiempo
 * ni tiempos de ejecución). Incluye resumen, facturas, egresos, pagos, alertas,
 * errores de archivo y UUID huérfanos; el texto proviene del lote y se codifica con
 * JSON.stringify (escape estándar).
 */
export function buildJsonExport(result: ReconcileResult): string {
  const payload = {
    schema: JSON_SCHEMA,
    app: 'rep-check',
    rulesVersion: result.rulesVersion,
    filesProcessed: result.filesProcessed,
    filesIgnored: result.filesIgnored,
    summary: result.summary,
    invoices: result.invoices,
    egresos: result.egresos,
    payments: result.payments,
    alerts: result.alerts,
    fileErrors: result.fileErrors,
    orphans: result.orphans,
  };
  return JSON.stringify(payload, null, 2) + '\n';
}
