import { describe, expect, it } from 'vitest';
import { analizar, indexar } from '../src/revisor/analisis';
import { sugerirClientes } from '../src/revisor/clientes';
import { archivosDemo } from '../src/revisor/demo';
import { excelRevisor } from '../src/revisor/excel';
import { leerLista69B, leerMetadata } from '../src/revisor/listas';
import { cargarLote } from '../src/revisor/lote';
import { totalFicticio, xmlCfdi, xmlRep, type CfdiFicticio } from '../src/revisor/xmlFicticio';

function azar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const id = (n: number) => `F2000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Lote de n CFDI: facturas PUE y PPD, y un REP por cada PPD, de ocho clientes en carpetas. */
function loteGrande(n: number) {
  const r = azar(7);
  const out: { name: string; text: string }[] = [];
  for (let i = 1; out.length < n; i++) {
    const k = i % 8;
    const cliente: CfdiFicticio['emisor'] = [`XC${'ABCDEFGH'[k]}010101AA${k}`, `CLIENTE ${k}`, '601'];
    const otro: CfdiFicticio['emisor'] = [`XP${'ABCDEFGHIJ'[i % 10]}010101AB${i % 10}`, `CONTRAPARTE ${i % 10}`, '601'];
    const emite = i % 3 === 0;
    const ppd = i % 4 === 0;
    const fecha = `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}T10:00:00`;
    const f: CfdiFicticio = {
      uuid: id(i), serie: 'A', folio: String(i), fecha, emisor: emite ? cliente : otro, receptor: emite ? otro : cliente,
      metodo: ppd ? 'PPD' : 'PUE', forma: ppd ? '99' : i % 11 === 0 ? '01' : '03',
      conceptos: Array.from({ length: 1 + (i % 4) }, (_, j) => ({ descripcion: `Concepto ${j}`, importe: 10_000 + Math.floor(r() * 900_000) })),
    };
    out.push({ name: `${cliente[0]}/${i}.xml`, text: xmlCfdi(f) });
    if (ppd && out.length < n) {
      const t = totalFicticio(f);
      out.push({
        name: `${cliente[0]}/rep-${i}.xml`,
        text: xmlRep({ uuid: id(1_000_000 + i), fecha, emisor: f.emisor, receptor: f.receptor, pagos: [{ fecha, doctos: [{ uuid: f.uuid, saldoAnterior: t, pagado: t }] }] }),
      });
    }
  }
  return out;
}

describe('revisor bajo carga', () => {
  it('10,000 XML: lectura en menos de 40 s, análisis en menos de 2 s y Excel en menos de 40 s', () => {
    const archivos = loteGrande(10_000);
    const t0 = performance.now();
    const { lote, conciliacion } = cargarLote(archivos);
    const t1 = performance.now();
    const clientes = sugerirClientes(lote.cfdis);
    const a = analizar(lote, { clientes, desde: '', hasta: '' }, indexar(lote));
    const t2 = performance.now();
    const bytes = excelRevisor(lote, a, 'Prueba');
    const t3 = performance.now();
    console.log(`[stress] revisor 10,000 XML: lectura ${(t1 - t0).toFixed(0)} ms, análisis ${(t2 - t1).toFixed(0)} ms, Excel ${(t3 - t2).toFixed(0)} ms (${(bytes.length / 1e6).toFixed(1)} MB)`);
    expect(lote.cfdis).toHaveLength(10_000);
    expect(lote.problemas).toEqual([]);
    expect(conciliacion.filesProcessed).toBe(10_000);
    expect(clientes).toHaveLength(8);
    expect(a.sinCliente).toEqual([]);
    expect(a.clientes.reduce((s, c) => s + c.emitidas.length + c.recibidas.length, 0)).toBe(10_000);
    expect(a.clientes.flatMap((c) => c.alertas).filter((x) => x.codigo === 'A03')).toHaveLength(lote.cfdis.at(-1)!.metodo === 'PPD' ? 1 : 0);
    expect(t1 - t0).toBeLessThan(40_000);
    expect(t2 - t1).toBeLessThan(2_000);
    expect(t3 - t2).toBeLessThan(40_000);
  });

  it('4,000 XML mutados de la demo: ni truena ni produce importes que no sean enteros', () => {
    const r = azar(20261231);
    const base = archivosDemo();
    const xml = base.filter((a) => a.nombre.endsWith('.xml'));
    const TROZOS = ['<', '"', '&', '-', 'NaN', '1e9', '', '99999999999999', '</cfdi:Comprobante>', 'Version="3.3"', 'Ñ', '\u0000', ' Total="-5"'];
    const mutar = (s: string) => {
      for (let k = 1 + Math.floor(r() * 4); k > 0; k--) {
        const i = Math.floor(r() * s.length);
        s = s.slice(0, i) + TROZOS[Math.floor(r() * TROZOS.length)] + s.slice(i + Math.floor(r() * 12));
      }
      return s;
    };
    const cambiarValor = (s: string) => {
      const vs = [...s.matchAll(/="([^"]*)"/g)];
      const v = vs[Math.floor(r() * vs.length)];
      return s.slice(0, v.index + 2) + TROZOS[Math.floor(r() * TROZOS.length)].replace(/["<&]/g, '') + s.slice(v.index + 2 + v[1].length);
    };
    const sano = (x: unknown, ruta: string): void => {
      if (typeof x === 'number') {
        if (!Number.isFinite(x) || (!/tasa/.test(ruta) && !Number.isInteger(x))) throw new Error(`${ruta} = ${x}`);
      } else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) sano(v, `${ruta}.${k}`);
    };
    for (let b = 0; b < 40; b++) {
      const archivos = Array.from({ length: 100 }, (_, i) => {
        const a = xml[Math.floor(r() * xml.length)];
        return { name: `${b}/${i}.xml`, text: r() < 0.5 ? mutar(a.texto) : cambiarValor(a.texto) };
      });
      const lista = leerLista69B(mutar(base.at(-1)!.texto), 'x.csv');
      const { lote } = cargarLote(archivos, { lista });
      expect(lote.cfdis.length + lote.problemas.length + lote.copias.length).toBe(100);
      const a = analizar(lote, { clientes: sugerirClientes(lote.cfdis), desde: '', hasta: '' });
      sano(a, 'a');
      if (b % 8 === 0) expect(excelRevisor(lote, a).length).toBeGreaterThan(1_000);
    }
  });

  it('listas grandes: 15,000 renglones del 69-B y 50,000 de metadata en menos de 5 s', () => {
    const csv = 'No,RFC,Nombre,Situación del contribuyente\n' + Array.from({ length: 15_000 }, (_, i) => `${i},XAA${String(i).padStart(6, '0')}AA1,"EMPRESA ${i}, S.A.",Definitivo`).join('\n');
    const meta = 'Uuid~RfcEmisor~FechaEmision~Monto~Estatus~FechaCancelacion\n' + Array.from({ length: 50_000 }, (_, i) => `${id(i)}~XAA010101AA1~2026-12-01 10:00:00~10.00~1~`).join('\n');
    const t = performance.now();
    expect(leerLista69B(csv, 'x')!.registros.size).toBe(15_000);
    expect(leerMetadata(meta)).toHaveLength(50_000);
    expect(performance.now() - t).toBeLessThan(5_000);
  });
});
