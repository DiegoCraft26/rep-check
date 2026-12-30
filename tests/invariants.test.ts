import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import Ajv from 'ajv';
import { Decimal } from 'decimal.js';
import { buildJsonExport } from '../src/engine/exportJson';
import { processXmlFiles } from '../src/engine/reconcile';
import { RULES_VERSION } from '../src/engine/rules';
import type { InputFile, ReconcileResult } from '../src/engine/types';
import { ROOT, readAllFixtureXml } from './helpers';

const schema = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs', 'schema-conciliacion-v1.json'), 'utf-8'),
);
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);

const allFixtures = readAllFixtureXml();

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffledLot(seed: number): InputFile[] {
  const rng = mulberry32(seed);
  const pool = [...allFixtures];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const count = 3 + Math.floor(rng() * Math.min(20, pool.length - 2));
  return pool.slice(0, count).map((f) => ({ name: f.name, text: f.text }));
}

function checkInvariants(result: ReconcileResult) {
  const s = result.summary;
  expect(result.rulesVersion).toBe(RULES_VERSION);

  // Conteos base y consistencia de sumas MXN
  expect(s.facturasTotal).toBe(result.invoices.length);
  expect(s.facturasMxn + s.facturasMonedaExtranjera).toBe(s.facturasTotal);
  expect(s.pagosDocs).toBe(result.payments.length);
  expect(s.pagosNodos).toBe(result.payments.reduce((n, p) => n + p.pagos.length, 0));
  expect(s.alertasTotal).toBe(result.alerts.length);
  expect(s.errores + s.avisos + result.alerts.filter((a) => a.severity === 'info').length).toBe(
    s.alertasTotal,
  );
  expect(s.fileErrors).toBe(result.fileErrors.length);
  const statusTotal = Object.values(s.statusCounts).reduce((a, b) => a + b, 0);
  expect(statusTotal).toBe(s.facturasTotal);

  const mxn = result.invoices.filter((i) => i.moneda === 'MXN');
  expect(s.facturasMxn).toBe(mxn.length);
  let facturado = new Decimal(0);
  let pagado = new Decimal(0);
  let saldo = new Decimal(0);
  for (const inv of mxn) {
    facturado = facturado.plus(inv.total);
    pagado = pagado.plus(inv.pagado);
    saldo = saldo.plus(inv.saldo);
  }
  expect(facturado.toFixed(2)).toBe(s.facturadoMxn);
  expect(pagado.toFixed(2)).toBe(s.pagadoMxn);
  expect(saldo.toFixed(2)).toBe(s.saldoMxn);

  // Invariante saldo = total - pagado (NO_PPD se reporta con pagado/saldo 0)
  for (const inv of mxn) {
    if (inv.status === 'NO_PPD') {
      expect(inv.metodoPago).not.toBe('PPD');
      expect(inv.pagado).toBe('0.00');
      expect(inv.saldo).toBe('0.00');
      continue;
    }
    expect(new Decimal(inv.pagado).plus(inv.saldo).toFixed(2)).toBe(
      new Decimal(inv.total).toFixed(2),
    );
    if (inv.status === 'PAGADA') expect(new Decimal(inv.saldo).abs().lte('0.01')).toBe(true);
    if (inv.status === 'PARCIAL') expect(new Decimal(inv.saldo).gt('0.01')).toBe(true);
    if (inv.status === 'EXCEDIDA') expect(new Decimal(inv.saldo).lt('-0.01')).toBe(true);
    if (inv.status === 'SIN_REP') expect(new Decimal(inv.pagado).abs().lte('0.01')).toBe(true);
  }

  // Alertas bien formadas
  const ruleIds = new Set(Array.from({ length: 12 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`));
  for (const a of result.alerts) {
    expect(ruleIds.has(a.ruleId)).toBe(true);
    expect(a.code.startsWith(`${a.ruleId}:`)).toBe(true);
    expect(['error', 'warn', 'info']).toContain(a.severity);
    expect(a.file.length).toBeGreaterThan(0);
    expect(a.message.length).toBeGreaterThan(0);
  }

  // Contrato JSON válido para el resultado
  expect(validate(JSON.parse(buildJsonExport(result))), JSON.stringify(validate.errors)).toBe(true);
}

describe('invariantes del motor sobre lotes aleatorios de fixtures', () => {
  it('20 subconjuntos aleatorios cumplen invariantes, esquema JSON y determinismo', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const lot = shuffledLot(seed);
      const result = processXmlFiles(lot);
      checkInvariants(result);
      const again = processXmlFiles(lot);
      expect(buildJsonExport(again)).toBe(buildJsonExport(result));
    }
  });

  it('el resultado es independiente del orden de entrada de archivos', () => {
    const lot = shuffledLot(77);
    const forward = processXmlFiles(lot);
    const reversed = processXmlFiles([...lot].reverse());
    expect(buildJsonExport(reversed)).toBe(buildJsonExport(forward));
  });

  it('el lote completo de 30 fixtures también cumple las invariantes', () => {
    const result = processXmlFiles(readAllFixtureXml());
    checkInvariants(result);
    expect(result.invoices).toHaveLength(30);
    expect(result.alerts).toHaveLength(24);
  });
});
