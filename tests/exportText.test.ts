import { describe, expect, it } from 'vitest';
import { buildSummaryText } from '../src/engine/exportText';
import { processXmlFiles } from '../src/engine/reconcile';
import { readAllFixtureXml } from './helpers';

const allResult = processXmlFiles(readAllFixtureXml());

describe('resumen en texto plano (exportText)', () => {
  it('incluye cabecera, archivos, totales MXN exactos, REP y estados', () => {
    const text = buildSummaryText(allResult);
    expect(text).toContain('rep-check — Conciliación CFDI 4.0 PPD vs Complementos de Pago (reglas v1.2.0)');
    expect(text).toContain('Archivos: 65 XML procesados (0 no XML ignorados)');
    expect(text).toContain('Facturas: 30 (28 MXN, 2 moneda extranjera)');
    expect(text).toContain('Facturado (MXN): $324800.00');
    expect(text).toContain('Pagado (MXN): $261400.00');
    expect(text).toContain('Saldo insoluto (MXN): $51800.00');
    expect(text).toContain('REP: 26 complementos, 27 pagos, 1 UUID huérfanos');
    expect(text).toContain('Estados: PAGADA=14 PARCIAL=2 SIN_REP=2 NO_PPD=1 EXCEDIDA=1 REVISAR=10');
  });

  it('lista solo reglas con alertas y sus conteos', () => {
    const text = buildSummaryText(allResult);
    expect(text).toContain('Alertas: 24 (19 errores, 5 avisos)');
    expect(text).toContain('- R01 Estructura CFDI 4.0 y timbre fiscal: 6 (5 error(es), 1 aviso(s))');
    expect(text).toContain('- R05 UUID relacionado existente (sin UUID huérfanos): 1 (1 error(es), 0 aviso(s))');
    expect(text).toContain('- R08 Sin sobrepagos: 3 (3 error(es), 0 aviso(s))');
    expect(text).toContain('- R12 Notas de crédito (CFDI Egreso) para revisión: 2 (0 error(es), 2 aviso(s))');
    expect(text).not.toContain('- R99');
  });

  it('lote vacío produce ceros y "Sin alertas."', () => {
    const text = buildSummaryText(processXmlFiles([]));
    expect(text).toContain('Facturas: 0 (0 MXN, 0 moneda extranjera)');
    expect(text).toContain('Facturado (MXN): $0.00');
    expect(text).toContain('Alertas: 0 (0 errores, 0 avisos)');
    expect(text).toContain('Sin alertas.');
    expect(text).not.toContain('Alertas por regla:');
  });

  it('es determinista, termina en nota y en salto de línea', () => {
    const a = buildSummaryText(allResult);
    const b = buildSummaryText(processXmlFiles(readAllFixtureXml()));
    expect(a).toBe(b);
    expect(a.endsWith('\n')).toBe(true);
    expect(a).toContain('no sustituye asesoría fiscal.');
    expect(a).not.toContain('elapsedMs');
  });
});
