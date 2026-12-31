/**
 * Lotes aleatorios (semilla fija) con reglas de redondeo del SAT: varias monedas, retenciones,
 * parcialidades y nombres de archivo sin orden. Dos propiedades: un lote correcto no genera
 * alertas, y cualquier alteración de un dato que cruza deja la factura fuera de PAGADA/PARCIAL.
 */
import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { processXmlFiles } from '../src/engine/reconcile';
import type { InputFile } from '../src/engine/types';
import {
  facturaId,
  facturaXml,
  repId,
  repXml,
  type DoctoSpec,
  type FacturaSpec,
  type Impuesto,
  type RepSpec,
} from './cfdiBuilder';

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TC: Record<string, string> = { MXN: '1', USD: '17.7331', EUR: '20.4162', JPY: '0.118734' };
const DEC: Record<string, number> = { MXN: 2, USD: 2, EUR: 2, JPY: 0 };

interface Lote {
  facturas: FacturaSpec[];
  reps: RepSpec[];
}

function generar(seed: number): Lote {
  const rng = mulberry32(seed);
  const pick = <T,>(xs: T[]): T => xs[Math.floor(rng() * xs.length)];
  const facturas: FacturaSpec[] = [];
  const reps: RepSpec[] = [];
  const n = 1 + Math.floor(rng() * 5);
  for (let i = 1; i <= n; i++) {
    const moneda = pick(['MXN', 'MXN', 'USD', 'EUR', 'JPY']);
    const dec = DEC[moneda];
    const f = (x: Decimal) => x.toFixed(dec);
    const sub = new Decimal(1000 + Math.floor(rng() * 5_000_000)).div(dec === 0 ? 1 : 100);
    const conRet = rng() < 0.4;
    const imp = (clase: 'T' | 'R', impuesto: string, tasa: string): Impuesto => ({
      clase, impuesto, tasa, importe: f(sub.times(tasa)),
    });
    const impuestos = [imp('T', '002', '0.160000')];
    if (conRet) impuestos.push(imp('R', '001', '0.100000'), imp('R', '002', '0.106667'));
    const total = impuestos.reduce(
      (acc, x) => (x.clase === 'T' ? acc.plus(x.importe) : acc.minus(x.importe)),
      new Decimal(f(sub)),
    );
    const id = facturaId(seed * 100 + i);
    facturas.push({
      id, total: f(total), moneda, tipoCambio: moneda === 'MXN' ? undefined : TC[moneda], impuestos,
    });
    const partes = 1 + Math.floor(rng() * 5);
    const liquida = rng() < 0.6;
    let saldo = total;
    for (let p = 1; p <= partes; p++) {
      const pagado =
        p === partes && liquida ? saldo : new Decimal(f(total.div(partes + 1).times(0.5 + rng() / 2)));
      if (pagado.lte(0)) break;
      const insoluto = saldo.minus(pagado);
      const monedaP = pick(['MXN', moneda, 'USD']);
      const mismo = monedaP === moneda;
      const eq = mismo ? '1' : new Decimal(TC[monedaP]).div(TC[moneda]).toDecimalPlaces(10).toFixed();
      const monto = pagado.div(eq).toDecimalPlaces(DEC[monedaP]);
      const prop = pagado.div(total);
      const docto: DoctoSpec = {
        id, num: p, moneda, eq, ant: f(saldo), pagado: f(pagado), insoluto: f(insoluto),
        impuestos: impuestos.map((x) => ({ ...x, importe: new Decimal(x.importe).times(prop).toFixed(6) })),
      };
      reps.push({
        id: repId(seed * 1000 + reps.length + 1),
        totalMxn: monto.times(TC[monedaP]).toFixed(2),
        pagos: [{
          fecha: `2026-10-${String(10 + Math.floor((p - 1) / 2)).padStart(2, '0')}T12:00:00`,
          moneda: monedaP, tc: TC[monedaP], monto: monto.toFixed(DEC[monedaP]), doctos: [docto],
        }],
      });
      saldo = insoluto;
    }
  }
  return { facturas, reps };
}

/** Nombres sin relación con el orden de las parcialidades, como en la descarga masiva. */
function archivos(l: Lote): InputFile[] {
  const nombre = (id: string) => `${(parseInt(id.slice(-6), 10) * 7919) % 100003}-${id}.xml`;
  return [
    ...l.facturas.map((s) => ({ name: nombre(s.id), text: facturaXml(s) })),
    ...l.reps.map((s) => ({ name: nombre(s.id), text: repXml(s) })),
  ];
}

const mas = (v: string, delta: number) => new Decimal(v).plus(delta).toFixed(2);

const MUTACIONES: Record<string, (r: RepSpec) => void> = {
  ImpSaldoAnt: (r) => { const d = r.pagos[0].doctos[0]; d.ant = mas(d.ant, 5); },
  ImpPagado: (r) => { const d = r.pagos[0].doctos[0]; d.pagado = mas(d.pagado, 5); },
  ImpSaldoInsoluto: (r) => { const d = r.pagos[0].doctos[0]; d.insoluto = mas(d.insoluto, 5); },
  NumParcialidad: (r) => { r.pagos[0].doctos[0].num! += 1; },
  MonedaDR: (r) => { r.pagos[0].doctos[0].moneda = 'CAD'; },
  'equivalencia invertida': (r) => {
    const d = r.pagos[0].doctos[0];
    d.eq = d.eq === '1' ? '1.005' : new Decimal(1).div(d.eq!).toDecimalPlaces(10).toFixed();
  },
  MontoTotalPagos: (r) => { r.totalMxn = mas(r.totalMxn, 5); },
  TipoCambioP: (r) => { const p = r.pagos[0]; p.tc = new Decimal(p.tc!).times('1.5').toFixed(); },
  'RFC del emisor': (r) => { r.emisor = 'CCC010101CCC'; },
  'RFC del receptor': (r) => { r.receptor = 'CCC010101CCC'; },
  'fecha anterior a la factura': (r) => { r.pagos[0].fecha = '2026-09-30T12:00:00'; },
  'impuesto de más': (r) => {
    const x = r.pagos[0].doctos[0].impuestos![0];
    x.importe = new Decimal(x.importe).plus(5).toFixed(6);
  },
  'sin impuestos': (r) => { r.pagos[0].doctos[0].impuestos = undefined; },
};

describe('lotes aleatorios con reglas de redondeo del SAT', () => {
  it('400 lotes correctos: cero alertas, estado y saldo exactos', () => {
    let facturas = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const l = generar(seed);
      const r = processXmlFiles(archivos(l));
      expect(r.alerts.map((a) => a.message), `semilla ${seed}`).toEqual([]);
      for (const f of l.facturas) {
        const pagado = l.reps
          .flatMap((x) => x.pagos[0].doctos)
          .filter((d) => d.id === f.id)
          .reduce((acc, d) => acc.plus(d.pagado), new Decimal(0));
        const inv = r.invoices.find((x) => x.uuid === f.id)!;
        expect(inv.saldo, `semilla ${seed}`).toBe(new Decimal(f.total).minus(pagado).toFixed(2));
        expect(inv.status).toBe(pagado.eq(f.total) ? 'PAGADA' : 'PARCIAL');
        facturas += 1;
      }
    }
    expect(facturas).toBeGreaterThan(800);
  });

  it.each(Object.keys(MUTACIONES))('alterar %s nunca deja la factura en PAGADA o PARCIAL', (nombre) => {
    for (let seed = 1; seed <= 150; seed++) {
      const l = generar(seed);
      const rep = l.reps[seed % l.reps.length];
      MUTACIONES[nombre](rep);
      const r = processXmlFiles(archivos(l));
      const inv = r.invoices.find((x) => x.uuid === rep.pagos[0].doctos[0].id)!;
      expect(['PAGADA', 'PARCIAL'], `semilla ${seed}`).not.toContain(inv.status);
    }
  });

  it('quitar un REP que no es el último se detecta', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const l = generar(seed);
      const i = l.reps.findIndex(
        (x, k) => l.reps[k + 1]?.pagos[0].doctos[0].id === x.pagos[0].doctos[0].id,
      );
      if (i < 0) continue;
      const [quitado] = l.reps.splice(i, 1);
      const r = processXmlFiles(archivos(l));
      const inv = r.invoices.find((x) => x.uuid === quitado.pagos[0].doctos[0].id)!;
      expect(['PAGADA', 'PARCIAL'], `semilla ${seed}`).not.toContain(inv.status);
    }
  });
});
