import { Decimal } from 'decimal.js';
import { ZERO, formatMoney, parseAmount } from './decimal';
import type { DoctoRelacionado, ImpuestoItem, Invoice } from './types';

/** Tolerancia propia (no del SAT): cada emisor redondea base e impuesto en distinto punto. */
export const TOL_IMPUESTOS = new Decimal('0.10');

const NOMBRE: Record<string, string> = { '001': 'ISR', '002': 'IVA', '003': 'IEPS' };

function clave(it: ImpuestoItem): string {
  // Las retenciones de la factura no traen tasa a nivel comprobante: se comparan por impuesto.
  if (it.clase === 'R') return `R|${it.impuesto}`;
  const tasa = parseAmount(it.tasa);
  return `T|${it.impuesto}|${it.tipoFactor}|${tasa === null ? '' : tasa.toFixed(6)}`;
}

function etiqueta(k: string): string {
  const [clase, impuesto, , tasa] = k.split('|');
  const nombre = NOMBRE[impuesto] ?? (impuesto || 'impuesto sin clave');
  return clase === 'R' ? `${nombre} retenido` : `${nombre} trasladado ${tasa}`.trim();
}

function agrupar(items: ImpuestoItem[]): Map<string, Decimal> {
  const out = new Map<string, Decimal>();
  for (const it of items) {
    const k = clave(it);
    out.set(k, (out.get(k) ?? ZERO).plus(it.importe));
  }
  return out;
}

/**
 * Compara los impuestos del DoctoRelacionado con la parte proporcional de los de la factura
 * (ImpPagado / Total). La guía del SAT indica que "el monto del pago se aplicará proporcionalmente
 * a los conceptos integrados en el comprobante" (pág. 4; RMF 2.7.1.32).
 * El PAC no puede hacer este cruce porque no ve la factura. Devuelve las diferencias en texto.
 */
export function diferenciasImpuestos(inv: Invoice, docto: DoctoRelacionado): string[] {
  const total = new Decimal(inv.total);
  if (total.lte(0)) return [];
  const proporcion = new Decimal(docto.impPagado).dividedBy(total);
  const factura = agrupar(inv.impuestos);
  const rep = agrupar(docto.impuestosDR);
  const out: string[] = [];
  for (const k of [...new Set([...factura.keys(), ...rep.keys()])].sort()) {
    const esperado = (factura.get(k) ?? ZERO).times(proporcion);
    const registrado = rep.get(k) ?? ZERO;
    if (esperado.minus(registrado).abs().gt(TOL_IMPUESTOS)) {
      out.push(
        `${etiqueta(k)}: el REP registra ${formatMoney(registrado)} y le corresponden ${formatMoney(esperado)}`,
      );
    }
  }
  return out;
}
