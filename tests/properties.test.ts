import { describe, expect, it } from 'vitest';
import { processXmlFiles } from '../src/engine/reconcile';
import type { InputFile } from '../src/engine/types';
import { makeInvoiceXml, makeRepXml, moneyFromCents } from './xmlBuilders';

/** PRNG determinista (mulberry32) para propiedades reproducibles. */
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

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function uuid(kind: '1' | '2', n: number): string {
  return `${kind}5000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

function dayPlus(baseDay: number, offset: number): string {
  const d = new Date(Date.UTC(2026, 0, 1 + baseDay + offset));
  return `${d.toISOString().slice(0, 10)}T12:00:00`;
}

interface GeneratedInvoice {
  uuid: string;
  totalCents: number;
  pagadoCents: number;
  remainingCents: number;
  pagos: number;
}

interface GeneratedLot {
  files: InputFile[];
  invoices: GeneratedInvoice[];
}

/** Genera un lote aleatorio de facturas PPD con 0..4 parcialidades válidas. */
function generateValidLot(seed: number, invoiceCount?: number): GeneratedLot {
  const rng = mulberry32(seed);
  const n = invoiceCount ?? randInt(rng, 4, 10);
  const files: InputFile[] = [];
  const invoices: GeneratedInvoice[] = [];
  let repSeq = 0;

  for (let i = 1; i <= n; i++) {
    const invUuid = uuid('1', seed * 1000 + i);
    const totalCents = randInt(rng, 100_000, 5_000_000);
    const partialCount = randInt(rng, 0, 4);
    invoices.push({
      uuid: invUuid,
      totalCents,
      pagadoCents: 0,
      remainingCents: totalCents,
      pagos: partialCount,
    });
    files.push({
      name: `facturas/f_${String(i).padStart(4, '0')}.xml`,
      text: makeInvoiceXml({ uuid: invUuid, totalCents, folio: String(i) }),
    });
    let remaining = totalCents;
    for (let j = 1; j <= partialCount; j++) {
      repSeq += 1;
      let pay: number;
      const isLast = j === partialCount;
      // A veces la última parcialidad queda pendiente (saldo > 0 legítimo).
      const leavePending = isLast && rng() < 0.35 && remaining > 200;
      if (leavePending) {
        pay = randInt(rng, 1, remaining - 1);
      } else if (isLast) {
        pay = remaining;
      } else {
        pay = randInt(rng, 1, Math.max(1, Math.floor(remaining / 2)));
      }
      const insoluto = remaining - pay;
      const pagoUuid = uuid('2', seed * 100000 + repSeq);
      files.push({
        name: `reps/r_${String(seed).padStart(3, '0')}_${String(repSeq).padStart(4, '0')}.xml`,
        text: makeRepXml({
          uuid: pagoUuid,
          folio: String(repSeq),
          fecha: dayPlus(20, j + randInt(rng, 0, 0)),
          pagos: [
            {
              fechaPago: dayPlus(20, j),
              doctos: [
                {
                  idDocumento: invUuid,
                  folio: String(i),
                  numParcialidad: j,
                  saldoAntCents: remaining,
                  pagadoCents: pay,
                  insolutoCents: insoluto,
                },
              ],
            },
          ],
        }),
      });
      remaining = insoluto;
      invoices[invoices.length - 1].pagadoCents += pay;
      invoices[invoices.length - 1].remainingCents = insoluto;
    }
    if (rng() < 0.5) {
      // Mezcla de nombres para probar ordenamiento por fecha, no por archivo.
      const last = files.pop()!;
      files.unshift(last);
    }
  }
  return { files, invoices };
}

describe('pruebas de propiedades con PRNG determinista', () => {
  it('lotes aleatorios de parcialidades válidas conservan saldos, estados y totales exactos', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const lot = generateValidLot(seed);
      const result = processXmlFiles(lot.files);
      const sinRepCount = lot.invoices.filter((i) => i.pagos === 0).length;
      const unexpectedAlerts = result.alerts.filter((a) => a.code !== 'R02:SIN_REP');
      expect(unexpectedAlerts, `seed ${seed}`).toHaveLength(0);
      expect(
        result.alerts.filter((a) => a.code === 'R02:SIN_REP'),
        `seed ${seed}`,
      ).toHaveLength(sinRepCount);
      expect(result.invoices).toHaveLength(lot.invoices.length);

      let facturado = 0;
      let pagado = 0;
      let saldo = 0;
      for (const expected of lot.invoices) {
        const actual = result.invoices.find((i) => i.uuid === expected.uuid);
        expect(actual, `seed ${seed} uuid ${expected.uuid}`).toBeTruthy();
        const esperadoStatus =
          expected.pagos === 0
            ? 'SIN_REP'
            : expected.remainingCents === 0
              ? 'PAGADA'
              : 'PARCIAL';
        expect(actual!.status, `seed ${seed} uuid ${expected.uuid}`).toBe(esperadoStatus);
        expect(actual!.pagado).toBe(moneyFromCents(expected.pagadoCents));
        expect(actual!.saldo).toBe(moneyFromCents(expected.remainingCents));
        expect(actual!.parcialidades).toBe(expected.pagos);
        // Invariante contable: total = pagado + saldo
        expect(actual!.total).toBe(moneyFromCents(expected.totalCents));
        expect(Number(actual!.pagado) + Number(actual!.saldo)).toBeCloseTo(
          Number(actual!.total),
          2,
        );
        facturado += expected.totalCents;
        pagado += expected.pagadoCents;
        saldo += expected.remainingCents;
      }
      expect(result.summary.facturadoMxn).toBe(moneyFromCents(facturado));
      expect(result.summary.pagadoMxn).toBe(moneyFromCents(pagado));
      expect(result.summary.saldoMxn).toBe(moneyFromCents(saldo));
      expect(facturado).toBe(pagado + saldo);
    }
  });

  it('lotes aleatorios con sobrepago marcan EXCEDIDA y saldo negativo exacto', () => {
    for (let seed = 100; seed <= 115; seed++) {
      const rng = mulberry32(seed);
      const totalCents = randInt(rng, 100_000, 2_000_000);
      const extraCents = randInt(rng, 1, 50_000);
      const invUuid = uuid('1', seed);
      const repUuid = uuid('2', seed);
      const overCents = totalCents + extraCents;
      const files: InputFile[] = [
        {
          name: 'factura.xml',
          text: makeInvoiceXml({ uuid: invUuid, totalCents }),
        },
        {
          name: 'rep.xml',
          text: makeRepXml({
            uuid: repUuid,
            pagos: [
              {
                fechaPago: '2026-01-15T12:00:00',
                doctos: [
                  {
                    idDocumento: invUuid,
                    numParcialidad: 1,
                    saldoAntCents: totalCents,
                    pagadoCents: overCents,
                    insolutoCents: totalCents - overCents,
                  },
                ],
              },
            ],
          }),
        },
      ];
      const r = processXmlFiles(files);
      expect(r.invoices[0].status).toBe('EXCEDIDA');
      expect(r.invoices[0].pagado).toBe(moneyFromCents(overCents));
      expect(r.invoices[0].saldo).toBe(moneyFromCents(-extraCents));
      expect(r.summary.saldoMxn).toBe(moneyFromCents(-extraCents));
      const codes = r.alerts.map((a) => a.code);
      expect(codes).toContain('R08:SOBREPAGO');
      expect(codes).toContain('R08:PAGO_EXCEDE_SALDO');
    }
  });

  it('un REP pagando N facturas aleatorias liquida todas sin alertas', () => {
    for (let seed = 200; seed <= 210; seed++) {
      const rng = mulberry32(seed);
      const n = randInt(rng, 2, 8);
      const files: InputFile[] = [];
      const doctos = [];
      let total = 0;
      for (let i = 1; i <= n; i++) {
        const invUuid = uuid('1', seed * 100 + i);
        const totalCents = randInt(rng, 10_000, 1_000_000);
        total += totalCents;
        files.push({
          name: `facturas/f_${i}.xml`,
          text: makeInvoiceXml({ uuid: invUuid, totalCents, folio: String(i) }),
        });
        doctos.push({
          idDocumento: invUuid,
          folio: String(i),
          numParcialidad: 1,
          saldoAntCents: totalCents,
          pagadoCents: totalCents,
          insolutoCents: 0,
        });
      }
      files.push({
        name: 'rep.xml',
        text: makeRepXml({
          uuid: uuid('2', seed),
          pagos: [{ fechaPago: '2026-01-20T12:00:00', doctos }],
        }),
      });
      const r = processXmlFiles(files);
      expect(r.alerts, `seed ${seed}`).toHaveLength(0);
      expect(r.invoices).toHaveLength(n);
      expect(r.invoices.every((i) => i.status === 'PAGADA')).toBe(true);
      expect(r.summary.pagadoMxn).toBe(moneyFromCents(total));
      expect(r.summary.saldoMxn).toBe('0.00');
      expect(r.payments[0].pagos[0].doctos).toHaveLength(n);
    }
  });

  it('el orden de entrada de archivos no altera el resultado (determinismo)', () => {
    const lot = generateValidLot(777);
    const base = processXmlFiles(lot.files);
    const shuffled = [...lot.files].reverse();
    const other = processXmlFiles(shuffled);
    const strip = (r: typeof base) => ({ ...r, elapsedMs: 0 });
    expect(strip(other)).toEqual(strip(base));
  });

  it('lotes mixtos con PUE: facturado = pagado + saldo + total NO_PPD', () => {
    for (let seed = 300; seed <= 310; seed++) {
      const rng = mulberry32(seed);
      const lot = generateValidLot(seed, randInt(rng, 3, 7));
      const files = [...lot.files];
      const pueCount = randInt(rng, 1, 3);
      let pueTotal = 0;
      for (let i = 1; i <= pueCount; i++) {
        const totalCents = randInt(rng, 5_000, 500_000);
        pueTotal += totalCents;
        files.push({
          name: `facturas/pue_${i}.xml`,
          text: makeInvoiceXml({
            uuid: uuid('1', seed * 500 + i),
            totalCents,
            metodoPago: 'PUE',
            folio: `P${i}`,
          }),
        });
      }
      const r = processXmlFiles(files);
      const pueInvoices = r.invoices.filter((i) => i.status === 'NO_PPD');
      expect(pueInvoices).toHaveLength(pueCount);
      expect(pueInvoices.every((i) => i.pagado === '0.00' && i.saldo === '0.00')).toBe(true);
      expect(pueInvoices.map((i) => i.total).sort()).toEqual(
        files
          .slice(lot.files.length)
          .map((f) => /Total="([^"]+)"/.exec(f.text)![1])
          .sort(),
      );
      const facturado = Number(r.summary.facturadoMxn);
      const pagado = Number(r.summary.pagadoMxn);
      const saldo = Number(r.summary.saldoMxn);
      expect(facturado).toBeCloseTo(pagado + saldo + pueTotal / 100, 2);
      const counts = r.summary.statusCounts;
      expect(
        counts.PAGADA +
          counts.PARCIAL +
          counts.SIN_REP +
          counts.NO_PPD +
          counts.EXCEDIDA +
          counts.REVISAR,
      ).toBe(r.invoices.length);
    }
  });
});
