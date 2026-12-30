import { RULES } from './rules';
import type { Alert, RuleId } from './types';

export interface RuleAlertSummary {
  ruleId: RuleId;
  title: string;
  total: number;
  errors: number;
  warns: number;
  infos: number;
  codes: string[];
}

/**
 * Resumen determinista de alertas por regla (siempre las 12 reglas R01–R12,
 * en orden, incluso con conteo cero).
 */
export function summarizeAlertsByRule(alerts: Alert[]): RuleAlertSummary[] {
  return RULES.map((rule) => {
    const matching = alerts.filter((a) => a.ruleId === rule.id);
    const codes = [...new Set(matching.map((a) => a.code))].sort();
    return {
      ruleId: rule.id,
      title: rule.title,
      total: matching.length,
      errors: matching.filter((a) => a.severity === 'error').length,
      warns: matching.filter((a) => a.severity === 'warn').length,
      infos: matching.filter((a) => a.severity === 'info').length,
      codes,
    };
  });
}
