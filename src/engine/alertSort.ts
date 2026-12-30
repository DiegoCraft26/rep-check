import type { Alert, Severity } from './types';
import type { SortDir } from './sort';

export type AlertSortKey = 'ruleId' | 'code' | 'severity' | 'file';

const SEVERITY_RANK: Record<Severity, number> = { error: 0, warn: 1, info: 2 };

/**
 * Ordena una copia de las alertas por la columna indicada.
 * - Severidad ascendente: error → warn → info.
 * - Empates conservan el orden original (estable y determinista).
 */
export function sortAlerts(
  alerts: Alert[],
  key: AlertSortKey | null,
  dir: SortDir = 'asc',
): Alert[] {
  if (!key) return [...alerts];
  const factor = dir === 'asc' ? 1 : -1;
  const decorated = alerts.map((alert, idx) => ({ alert, idx }));
  decorated.sort((a, b) => {
    let cmp: number;
    if (key === 'severity') {
      cmp = (SEVERITY_RANK[a.alert.severity] ?? 9) - (SEVERITY_RANK[b.alert.severity] ?? 9);
    } else {
      cmp = a.alert[key].localeCompare(b.alert[key], 'es');
    }
    if (cmp !== 0) return cmp * factor;
    return a.idx - b.idx;
  });
  return decorated.map((d) => d.alert);
}

export function isAlertSortKey(value: string): value is AlertSortKey {
  return ['ruleId', 'code', 'severity', 'file'].includes(value);
}
