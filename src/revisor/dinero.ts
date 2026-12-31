import { dec, parseAmount } from '../engine/decimal';
import type { Centavos, Impuestos, Totales } from './tipos';

const SIMPLE_RE = /^(\d{1,12})(?:\.(\d{1,2}))?$/;

/** Convierte un importe del XML a centavos MXN; null si no es numérico. */
export function aCentavos(raw: string, factor = '1'): Centavos | null {
  const s = raw.trim();
  if (factor === '1') {
    const m = SIMPLE_RE.exec(s);
    if (m) return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  }
  const n = parseAmount(s);
  const f = parseAmount(factor);
  if (!n || !f) return null;
  return n.times(f).times(100).round().toNumber();
}

/** Suma exacta en la moneda original y un solo redondeo al convertir a centavos MXN. */
export function sumaCentavos(raws: string[], factor = '1'): Centavos {
  if (raws.length === 0) return 0;
  if (raws.length === 1) return aCentavos(raws[0], factor) ?? 0;
  let total = dec(0);
  for (const r of raws) {
    const n = parseAmount(r);
    if (n) total = total.plus(n);
  }
  return total.times(parseAmount(factor) ?? 1).times(100).round().toNumber();
}

export const aPesos = (c: Centavos): number => c / 100;

const nf = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function pesos(c: Centavos): string {
  return `${c < 0 ? '-' : ''}$${nf.format(Math.abs(c) / 100)}`;
}

export function impuestosCero(): Impuestos {
  return {
    baseIva16: 0,
    iva16: 0,
    baseIva8: 0,
    iva8: 0,
    baseIva0: 0,
    baseExento: 0,
    ivaOtro: 0,
    ieps: 0,
    retIva: 0,
    retIsr: 0,
    retIeps: 0,
    locTraslado: 0,
    locRetenido: 0,
  };
}

export const totalesCero = (): Totales => ({
  ...impuestosCero(),
  n: 0,
  subtotal: 0,
  descuento: 0,
  total: 0,
});

export const ivaTrasladado = (i: Impuestos): Centavos => i.iva16 + i.iva8 + i.ivaOtro;
