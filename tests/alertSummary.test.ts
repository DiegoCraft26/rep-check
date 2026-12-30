import { describe, expect, it } from 'vitest';
import { summarizeAlertsByRule } from '../src/engine/alertSummary';
import { processXmlFiles } from '../src/engine/reconcile';
import { RULES } from '../src/engine/rules';
import { readAllFixtureXml } from './helpers';

const allResult = processXmlFiles(readAllFixtureXml());

describe('resumen de alertas por regla', () => {
  it('siempre devuelve las 12 reglas en orden con su título', () => {
    const summary = summarizeAlertsByRule([]);
    expect(summary).toHaveLength(12);
    expect(summary.map((s) => s.ruleId)).toEqual(RULES.map((r) => r.id));
    expect(summary.map((s) => s.title)).toEqual(RULES.map((r) => r.title));
    expect(summary.every((s) => s.total === 0)).toBe(true);
  });

  it('con todos los fixtures, los conteos por regla suman el total de alertas', () => {
    const summary = summarizeAlertsByRule(allResult.alerts);
    const total = summary.reduce((acc, s) => acc + s.total, 0);
    expect(total).toBe(allResult.alerts.length);
    expect(total).toBe(allResult.summary.alertasTotal);
    expect(summary.reduce((acc, s) => acc + s.errors, 0)).toBe(allResult.summary.errores);
    expect(summary.reduce((acc, s) => acc + s.warns, 0)).toBe(allResult.summary.avisos);
    expect(summary.reduce((acc, s) => acc + s.infos, 0)).toBe(0);
    for (let i = 0; i < summary.length; i++) {
      expect(summary[i].errors + summary[i].warns + summary[i].infos).toBe(summary[i].total);
    }
  });

  it('los conteos esperados por regla en los 30 fixtures son exactos', () => {
    const summary = summarizeAlertsByRule(allResult.alerts);
    const totals = Object.fromEntries(summary.map((s) => [s.ruleId, s.total]));
    expect(totals).toEqual({
      R01: 6,
      R02: 2,
      R03: 1,
      R04: 1,
      R05: 1,
      R06: 1,
      R07: 3,
      R08: 3,
      R09: 1,
      R10: 2,
      R11: 1,
      R12: 2,
    });
  });

  it('separa severidades y códigos únicos por regla', () => {
    const summary = summarizeAlertsByRule(allResult.alerts);
    const r08 = summary.find((s) => s.ruleId === 'R08')!;
    expect(r08.total).toBe(3);
    expect(r08.errors).toBe(3);
    expect(r08.warns).toBe(0);
    expect(r08.codes).toEqual(['R08:PAGO_EXCEDE_SALDO', 'R08:SOBREPAGO']);

    const r02 = summary.find((s) => s.ruleId === 'R02')!;
    expect(r02.warns).toBe(2);
    expect(r02.errors).toBe(0);
    expect(r02.codes).toEqual(['R02:SIN_REP']);
  });

  it('ignora alertas con severidad info en errores/avisos pero las cuenta en total', () => {
    const summary = summarizeAlertsByRule([
      {
        ruleId: 'R01',
        code: 'R01:INFORMATIVA',
        severity: 'info',
        file: 'x.xml',
        message: 'mensaje informativo de prueba',
      },
    ]);
    const r01 = summary.find((s) => s.ruleId === 'R01')!;
    expect(r01.total).toBe(1);
    expect(r01.infos).toBe(1);
    expect(r01.errors).toBe(0);
    expect(r01.warns).toBe(0);
  });
});
