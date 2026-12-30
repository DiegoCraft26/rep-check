import { summarizeAlertsByRule } from './alertSummary';
import { formatMoney } from './decimal';
import type { ReconcileResult } from './types';

/**
 * Genera un resumen en texto plano y determinista de la conciliación para copiar
 * al portapapeles: totales MXN, estados, REP y alertas por regla.
 */
export function buildSummaryText(result: ReconcileResult): string {
  const s = result.summary;
  const lines: string[] = [];
  lines.push(`rep-check — Conciliación CFDI 4.0 PPD vs Complementos de Pago (reglas v${result.rulesVersion})`);
  lines.push(
    `Archivos: ${result.filesProcessed} XML procesados (${result.filesIgnored} no XML ignorados)`,
  );
  lines.push(
    `Facturas: ${s.facturasTotal} (${s.facturasMxn} MXN, ${s.facturasMonedaExtranjera} moneda extranjera)`,
  );
  lines.push(`Facturado (MXN): $${formatMoney(s.facturadoMxn)}`);
  lines.push(`Pagado (MXN): $${formatMoney(s.pagadoMxn)}`);
  lines.push(`Saldo insoluto (MXN): $${formatMoney(s.saldoMxn)}`);
  lines.push(
    `REP: ${s.pagosDocs} complementos, ${s.pagosNodos} pagos, ${result.orphans.length} UUID huérfanos`,
  );
  lines.push(
    `Estados: PAGADA=${s.statusCounts.PAGADA} PARCIAL=${s.statusCounts.PARCIAL} SIN_REP=${s.statusCounts.SIN_REP} NO_PPD=${s.statusCounts.NO_PPD} EXCEDIDA=${s.statusCounts.EXCEDIDA} REVISAR=${s.statusCounts.REVISAR}`,
  );
  lines.push(`Alertas: ${s.alertasTotal} (${s.errores} errores, ${s.avisos} avisos)`);
  const rules = summarizeAlertsByRule(result.alerts).filter((r) => r.total > 0);
  if (rules.length === 0) {
    lines.push('Sin alertas.');
  } else {
    lines.push('Alertas por regla:');
    for (const r of rules) {
      lines.push(
        `- ${r.ruleId} ${r.title}: ${r.total} (${r.errors} error(es), ${r.warns} aviso(s))`,
      );
    }
  }
  lines.push(
    'Nota: "SIN_REP" significa sin REP en estos archivos, no incumplimiento. Procesamiento local; no sustituye asesoría fiscal.',
  );
  return lines.join('\n') + '\n';
}
