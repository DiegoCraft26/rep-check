import { describe, expect, it } from 'vitest';
import { isAlertSortKey, sortAlerts } from '../src/engine/alertSort';
import { processXmlFiles } from '../src/engine/reconcile';
import type { Alert } from '../src/engine/types';
import { readAllFixtureXml } from './helpers';

const allResult = processXmlFiles(readAllFixtureXml());
const alerts = allResult.alerts;

describe('ordenamiento de alertas (alertSort)', () => {
  it('key null devuelve copia en orden original sin mutar', () => {
    const out = sortAlerts(alerts, null);
    expect(out).toEqual(alerts);
    expect(out).not.toBe(alerts);
  });

  it('ordena por regla, código y archivo en asc/desc con empates estables', () => {
    const rulesAsc = sortAlerts(alerts, 'ruleId', 'asc');
    expect(rulesAsc.map((a) => a.ruleId)).toEqual(
      [...rulesAsc.map((a) => a.ruleId)].sort((a, b) => a.localeCompare(b, 'es')),
    );
    expect(rulesAsc[0].ruleId).toBe('R01');
    const rulesDesc = sortAlerts(alerts, 'ruleId', 'desc');
    expect(rulesDesc[0].ruleId).toBe('R12');

    const codes = sortAlerts(alerts, 'code', 'asc').map((a) => a.code);
    expect(codes).toEqual([...codes].sort((a, b) => a.localeCompare(b, 'es')));

    const files = sortAlerts(alerts, 'file', 'asc').map((a) => a.file);
    expect(files).toEqual([...files].sort((a, b) => a.localeCompare(b, 'es')));

    // Empates: todas las R08 de fixture 04/27 conservan orden relativo original
    const r08 = sortAlerts(alerts, 'ruleId', 'asc').filter((a) => a.ruleId === 'R08');
    const r08Original = alerts.filter((a) => a.ruleId === 'R08');
    expect(r08).toEqual(r08Original);
  });

  it('ordena severidad con rango error < warn < info en ambos sentidos', () => {
    const sample: Alert[] = [
      { ruleId: 'R01', code: 'R01:C', severity: 'warn', file: 'c.xml', message: 'warn c' },
      { ruleId: 'R01', code: 'R01:D', severity: 'info', file: 'd.xml', message: 'info d' },
      { ruleId: 'R02', code: 'R02:A', severity: 'error', file: 'a.xml', message: 'error a' },
      { ruleId: 'R02', code: 'R02:B', severity: 'warn', file: 'b.xml', message: 'warn b' },
    ];
    const asc = sortAlerts(sample, 'severity', 'asc');
    expect(asc.map((a) => a.severity)).toEqual(['error', 'warn', 'warn', 'info']);
    expect(asc.map((a) => a.file)).toEqual(['a.xml', 'c.xml', 'b.xml', 'd.xml']);
    const desc = sortAlerts(sample, 'severity', 'desc');
    expect(desc.map((a) => a.severity)).toEqual(['info', 'warn', 'warn', 'error']);
    // Empate warn conserva el orden original (c antes que b)
    expect(desc.map((a) => a.file)).toEqual(['d.xml', 'c.xml', 'b.xml', 'a.xml']);
  });

  it('no muta el arreglo, maneja vacío y valida claves', () => {
    const copy = [...alerts];
    sortAlerts(alerts, 'file', 'desc');
    expect(alerts).toEqual(copy);
    expect(sortAlerts([], 'ruleId', 'asc')).toEqual([]);
    const conRara = { ...alerts[0], severity: 'rara' as any };
    expect(sortAlerts([conRara, ...alerts], 'severity', 'asc').at(-1)).toBe(conRara);
    expect(isAlertSortKey('ruleId')).toBe(true);
    expect(isAlertSortKey('severity')).toBe(true);
    expect(isAlertSortKey('mensaje')).toBe(false);
  });

  it('severidad desconocida usa rango de respaldo al final', () => {
    const sample = [
      { ruleId: 'R01', code: 'R01:X', severity: 'raro', file: 'x.xml', message: 'raro' },
      { ruleId: 'R01', code: 'R01:Y', severity: 'info', file: 'y.xml', message: 'info' },
      { ruleId: 'R01', code: 'R01:Z', severity: 'error', file: 'z.xml', message: 'error' },
    ] as unknown as Alert[];
    const asc = sortAlerts(sample, 'severity', 'asc');
    expect(asc.map((a) => a.file)).toEqual(['z.xml', 'y.xml', 'x.xml']);
    const desc = sortAlerts(sample, 'severity', 'desc');
    expect(desc.map((a) => a.file)).toEqual(['x.xml', 'y.xml', 'z.xml']);
  });
});
