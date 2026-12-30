import { describe, expect, it } from 'vitest';
import { Decimal } from 'decimal.js';
import { TOL, dec, formatMoney, parseAmount, withinTol } from '../src/engine/decimal';

describe('decimales exactos', () => {
  it('0.1 + 0.2 es exactamente 0.3 (sin error de coma flotante)', () => {
    const result = dec('0.1').plus(dec('0.2'));
    expect(result.toString()).toBe('0.3');
    expect(result.equals(new Decimal('0.3'))).toBe(true);
  });

  it('suma miles de centavos sin deriva', () => {
    let total = dec(0);
    for (let i = 0; i < 10000; i++) total = total.plus('0.01');
    expect(formatMoney(total)).toBe('100.00');
  });

  it('soporta montos grandes con precisión de centavos', () => {
    const a = dec('99999999999999.99');
    const b = dec('0.01');
    expect(formatMoney(a.plus(b))).toBe('100000000000000.00');
    expect(formatMoney(a.minus('0.02'))).toBe('99999999999999.97');
  });

  it('formatMoney siempre usa dos decimales y redondeo comercial', () => {
    expect(formatMoney('11600')).toBe('11600.00');
    expect(formatMoney('-400')).toBe('-400.00');
    expect(formatMoney(dec('1.005'))).toBe('1.01');
  });

  it('parseAmount rechaza valores inválidos y acepta negativos', () => {
    expect(parseAmount('11600.00')?.toString()).toBe('11600');
    expect(parseAmount('-400.00')?.toString()).toBe('-400');
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('1e5')).toBeNull();
    expect(parseAmount('')).toBeNull();
    expect(parseAmount(undefined)).toBeNull();
    expect(parseAmount('12.34.56')).toBeNull();
    expect(parseAmount(12.34)?.toString()).toBe('12.34');
    expect(parseAmount(Number.NaN)).toBeNull();
    expect(parseAmount(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('tolerancia de 0.01 funciona en ambos sentidos', () => {
    expect(withinTol(dec('11600.00'), dec('11600.01'), TOL)).toBe(true);
    expect(withinTol(dec('11600.00'), dec('11600.02'), TOL)).toBe(false);
    expect(withinTol(dec('0.00'), dec('-0.01'), TOL)).toBe(true);
  });
});
