import Decimal from 'decimal.js';

// Precisión alta y redondeo comercial (medio hacia arriba) para dinero.
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export const TOL = new Decimal('0.01');
export const ZERO = new Decimal(0);

const AMOUNT_RE = /^-?\d+(\.\d+)?$/;

export function dec(value: string | number | Decimal): Decimal {
  return new Decimal(value);
}

/** Convierte un atributo numérico del XML a Decimal; null si es inválido. */
export function parseAmount(raw: unknown): Decimal | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return new Decimal(raw);
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!AMOUNT_RE.test(s)) return null;
  try {
    const d = new Decimal(s);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

export function formatMoney(value: Decimal | string | number): string {
  return new Decimal(value).toFixed(2);
}

export function absDiff(a: Decimal, b: Decimal): Decimal {
  return a.minus(b).abs();
}

export function withinTol(a: Decimal, b: Decimal, tol: Decimal = TOL): boolean {
  return absDiff(a, b).lte(tol);
}
