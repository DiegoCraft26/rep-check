import { Decimal } from 'decimal.js';
import { TOL, ZERO, parseAmount } from './decimal';
import type { PagoItem } from './types';

/** Monedas de c_Moneda que no usan 2 decimales (las habituales; el resto se trata con 2). */
const DECIMALES: Record<string, number> = {
  JPY: 0, KRW: 0, CLP: 0, PYG: 0, VND: 0, ISK: 0, UGX: 0, XAF: 0, XOF: 0, XPF: 0,
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, LYD: 3, OMR: 3, TND: 3,
};

export function decimalesMoneda(moneda: string): number {
  return DECIMALES[moneda] ?? 2;
}

function decimales(raw: string): number {
  const i = raw.indexOf('.');
  return i < 0 ? 0 : raw.length - i - 1;
}

const EPS = new Decimal('1e-16');

export interface MontoAplicado {
  /** Suma de ImpPagado convertida a MonedaP y truncada a sus decimales. */
  suma: Decimal;
  /** Margen de la guía SAT; igual a `suma` cuando todas las monedas coinciden. */
  inferior: Decimal;
  superior: Decimal;
}

/**
 * Suma los ImpPagado de un Pago en MonedaP con el margen de variación de la guía de llenado del
 * complemento de pagos (campo Monto, incisos i a vi, págs. 31 a 34; CRP20217):
 *
 *   inferior = (ImpPagado − 10^-dImp/2) / (EquivalenciaDR + 10^-dEq/2 − 1e-16)   (se trunca)
 *   superior = (ImpPagado + 10^-dImp/2 − 1e-16) / (EquivalenciaDR − 10^-dEq/2)   (se redondea)
 */
export function montoAplicado(pago: PagoItem): MontoAplicado {
  const dec = decimalesMoneda(pago.monedaP);
  let suma = ZERO;
  let inferior = ZERO;
  let superior = ZERO;
  const mismaMoneda = pago.doctos.every((x) => x.monedaDR === pago.monedaP);
  for (const docto of pago.doctos) {
    const imp = new Decimal(docto.impPagado);
    if (mismaMoneda) {
      suma = suma.plus(imp);
      continue;
    }
    const igual = docto.monedaDR === pago.monedaP;
    const eq = igual ? new Decimal(1) : new Decimal(docto.equivalenciaDR);
    const dEq = igual ? 10 : decimales(docto.equivalenciaDR);
    const dImp = Math.max(decimales(docto.impPagado), decimalesMoneda(docto.monedaDR));
    const mImp = new Decimal(10).pow(-dImp).dividedBy(2);
    const mEq = new Decimal(10).pow(-dEq).dividedBy(2);
    suma = suma.plus(imp.dividedBy(eq));
    inferior = inferior.plus(
      imp.minus(mImp).dividedBy(eq.plus(mEq).minus(EPS)).toDecimalPlaces(dec, Decimal.ROUND_DOWN),
    );
    const den = eq.minus(mEq);
    superior = superior.plus(
      den.gt(0)
        ? imp.plus(mImp).minus(EPS).dividedBy(den).toDecimalPlaces(dec, Decimal.ROUND_HALF_UP)
        : imp.dividedBy(eq),
    );
  }
  if (mismaMoneda) return { suma, inferior: suma, superior: suma };
  return { suma: suma.toDecimalPlaces(dec, Decimal.ROUND_DOWN), inferior, superior };
}

export interface TotalMxn {
  total: Decimal;
  /** 0.01 más lo que mueve el redondeo de cada Monto al multiplicarlo por su tipo de cambio. */
  tolerancia: Decimal;
}

/**
 * Σ Monto × TipoCambioP en MXN (CRP20211). null si falta un tipo de cambio: no se puede verificar.
 * La tolerancia por redondeo existe porque el propio ejemplo del SAT (guía, pág. 77) registra
 * 348,000.00 para 19,624.32 USD × 17.7331 = 348,000.03.
 */
export function totalPagosMxn(pagos: PagoItem[]): TotalMxn | null {
  let total = ZERO;
  let tolerancia: Decimal = TOL;
  for (const pago of pagos) {
    const monto = new Decimal(pago.monto);
    if (pago.monedaP === 'MXN') {
      total = total.plus(monto);
      continue;
    }
    const tc = parseAmount(pago.tipoCambioP);
    if (tc === null || tc.lte(0)) return null;
    total = total.plus(monto.times(tc));
    const medio = new Decimal(10).pow(-decimalesMoneda(pago.monedaP)).dividedBy(2);
    tolerancia = tolerancia.plus(medio.times(tc));
  }
  return { total, tolerancia };
}
