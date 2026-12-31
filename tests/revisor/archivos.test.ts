import { strToU8, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extraerAuxiliares } from '../../src/engine/zip';
import { claseSituacion, leerCsv, leerLista69B, leerMetadata } from '../../src/revisor/listas';
import type { WorkerRequest, WorkerResponse } from '../../src/worker/protocol';
import { factura, id, lote, MORAL, OTRA } from './ayuda';

const LISTA = `Información actualizada al 30 de noviembre de 2026,,,
"Listado completo de contribuyentes (Artículo 69-B del CFF)",,,
No,RFC,Nombre del Contribuyente,Situación del contribuyente,Publicación página SAT presuntos,Publicación DOF presuntos,Publicación DOF desvirtuados,Publicación DOF definitivos
1,XBB010101AB1,"OTRA ""MORAL"", S.A.
DE C.V.",Definitivo,01/02/2026,05/02/2026,,14/08/2026
2,XXXXXXXXXXXX,OCULTO,Definitivo,,,,
3,XCC010101AC1,TERCERA,Presunto,01/11/2026,03/11/2026,,
`;
const META = `Uuid~RfcEmisor~NombreEmisor~RfcReceptor~NombreReceptor~RfcPac~FechaEmision~FechaCertificacionSat~Monto~EfectoComprobante~Estatus~FechaCancelacion
${id(1).toLowerCase()}~${OTRA[0]}~OTRA~${MORAL[0]}~MORAL~XXX010101XX1~2026-12-10 10:00:00~2026-12-10 10:01:00~1160.00~I~0~2026-12-12 09:00:00
${id(2)}~${OTRA[0]}~OTRA~${MORAL[0]}~MORAL~XXX010101XX1~2026-12-11 10:00:00~2026-12-11 10:01:00~$2,320.00~I~1~
`;

describe('lista 69-B', () => {
  it('salta los títulos, lee celdas con comas, comillas y saltos, y toma la fecha del DOF de su situación', () => {
    const l = leerLista69B(LISTA, 'Listado.csv')!;
    expect([l.corte, l.total, l.registros.size]).toEqual(['30 de noviembre de 2026', 3, 2]);
    expect(l.registros.get('XBB010101AB1')).toMatchObject({ situacion: 'Definitivo', fecha: '14/08/2026', nombre: 'OTRA "MORAL", S.A.\nDE C.V.' });
    expect(l.registros.get('XCC010101AC1')!.fecha).toBe('03/11/2026');
  });
  it('acepta punto y coma o tabulador, y rechaza otros CSV', () => {
    for (const s of [';', '\t']) {
      expect(leerLista69B(`RFC${s}Situación del contribuyente\nXBB010101AB1${s}Presunto\n`, 'x')!.registros.size, s).toBe(1);
    }
    expect(leerLista69B('RFC,Total\nXBB010101AB1,5\n', 'x')).toBe(null);
    expect(leerLista69B('', 'x')).toBe(null);
  });
  it('reconoce las situaciones aunque cambie la escritura', () => {
    expect(['Definitivos', 'PRESUNTO', 'Desvirtuado', 'Sentencia favorable', 'Nueva'].map(claseSituacion))
      .toEqual(['definitivo', 'presunto', 'desvirtuado', 'sentencia', 'otra']);
  });
  it('CSV sin salto final o con comilla sin cerrar no se pierde ni truena', () => {
    expect(leerCsv('a,b\r\n1,2', ',')).toEqual([['a', 'b'], ['1', '2']]);
    expect(leerCsv('"a,b\n1,2', ',')).toEqual([['a,b\n1,2']]);
  });
});

it('metadata: estatus, fechas y montos; ignora renglones partidos', () => {
  const m = leerMetadata(`\uFEFF${META}renglón partido~x\n`)!;
  expect(m.map((x) => [x.uuid, x.cancelado, x.fecha])).toEqual([[id(1), true, '2026-12-10T10:00:00'], [id(2), false, '2026-12-11T10:00:00']]);
  expect(leerMetadata('hola')).toBe(null);
});

it('lector: dice qué le falta a cada archivo que no puede usar', () => {
  const l = lote([
    factura().replace(/UUID="[^"]+"/, 'UUID="mal"'),
    factura({ uuid: id(2) }).replace('Version="4.0"', 'Version="3.2"'),
    factura({ uuid: id(3) }).replace(/ Total="[^"]+"/, ' Total="x"'),
    '<otra/>', '<roto',
  ]);
  expect(l.cfdis).toEqual([]);
  expect(l.problemas.map((p) => p.mensaje.slice(0, 60)).slice(0, 4)).toEqual([
    expect.stringContaining('folio fiscal válido'), expect.stringContaining('3.2'), expect.stringContaining('total numérico'), expect.stringContaining('no es un CFDI'),
  ]);
  expect(l.problemas).toHaveLength(5);
});

describe('worker', () => {
  afterEach(() => vi.unstubAllGlobals());
  async function worker() {
    const out: WorkerResponse[] = [];
    const ctx: any = { postMessage: (m: WorkerResponse) => out.push(structuredClone(m)) };
    vi.stubGlobal('self', ctx);
    vi.resetModules();
    await import('../../src/worker/rep.worker');
    return {
      async pedir(msg: WorkerRequest): Promise<any> {
        out.length = 0;
        await ctx.onmessage({ data: msg });
        return out.filter((m) => m.type !== 'progress').at(-1);
      },
    };
  }
  const archivo = (name: string, x: string | Uint8Array) => ({ name, file: new File([x as any], name.split('/').pop()!) });

  it('un ZIP con XML y otro con metadata en la misma carga', async () => {
    const w = await worker();
    const r = await w.pedir({ type: 'process', runId: 1, entries: [
      archivo('meta.zip', zipSync({ 'a.txt': strToU8(META) })),
      archivo('xml.zip', zipSync({ [`${MORAL[0]}/1.xml`]: strToU8(factura()) })),
    ] });
    expect(r.type).toBe('result');
    expect(r.revision.analisis.opciones.clientes).toEqual([MORAL[0]]);
    expect(r.revision.listas.metadata).toBe(2);
    expect(r.revision.analisis.clientes[0].alertas.map((a: any) => a.codigo)).toEqual(['A13', 'A14']);
    expect(r.revision.problemas).toEqual([]);
    expect(r.revision.cfdis[0]).not.toHaveProperty('conceptos');
  });
  it('la lista cargada después actualiza las alertas sin volver a leer los XML, también en Windows-1252', async () => {
    const w = await worker();
    await w.pedir({ type: 'process', runId: 1, entries: [archivo('1.xml', factura()), archivo('2.xml', factura({ uuid: id(2), folio: '2', receptor: MORAL }))] });
    await w.pedir({ type: 'analizar', runId: 1, opciones: { clientes: [MORAL[0]], desde: '2026-12', hasta: '' } });
    const latin = Uint8Array.from([...LISTA].map((c) => c.charCodeAt(0)));
    const r = await w.pedir({ type: 'process', runId: 2, entries: [archivo('lista.csv', latin)] });
    expect(r.type).toBe('auxiliares');
    expect(r.listas.lista69B).toMatchObject({ total: 3, corte: '30 de noviembre de 2026' });
    expect(r.analisis.opciones.desde).toBe('2026-12');
    expect(r.analisis.clientes[0].alertas.some((a: any) => a.codigo === 'A15')).toBe(true);
  });
  it('un TXT cualquiera no se reconoce y limpiar borra todo', async () => {
    const w = await worker();
    expect(await w.pedir({ type: 'process', runId: 1, entries: [archivo('notas.txt', 'hola')] })).toMatchObject({ type: 'auxiliares', reconocidos: [] });
    await w.pedir({ type: 'process', runId: 2, entries: [archivo('m.txt', META)] });
    await w.pedir({ type: 'limpiar' });
    const r = await w.pedir({ type: 'process', runId: 3, entries: [archivo('1.xml', factura())] });
    expect(r.revision.listas).toEqual({ lista69B: null, metadata: 0 });
  });
  it('una cancelación nunca se pierde al cargar otra metadata más vieja', async () => {
    const w = await worker();
    await w.pedir({ type: 'process', runId: 1, entries: [archivo('m.txt', META)] });
    await w.pedir({ type: 'process', runId: 2, entries: [archivo('v.txt', META.replace('~0~2026-12-12 09:00:00', '~1~'))] });
    const r = await w.pedir({ type: 'process', runId: 3, entries: [archivo('1.xml', factura())] });
    expect(r.revision.analisis.clientes.flatMap((c: any) => c.alertas.map((a: any) => a.codigo))).toContain('A13');
  });
  it('entrega el Excel', async () => {
    const w = await worker();
    await w.pedir({ type: 'process', runId: 1, entries: [archivo('1.xml', factura())] });
    const r = await w.pedir({ type: 'excel', runId: 1, opciones: { clientes: [MORAL[0]], desde: '', hasta: '' }, despacho: 'Prueba' });
    expect(new TextDecoder().decode(r.bytes.slice(0, 2))).toBe('PK');
  });
});

it('extraerAuxiliares respeta los límites y solo toma .txt y .csv', () => {
  const zip = zipSync({ 'a/x.TXT': strToU8('uno'), 'b.csv': strToU8('dos'), 'c.xml': strToU8('<a/>'), 'd.pdf': strToU8('no') });
  expect(extraerAuxiliares('z.zip', zip).map((a) => a.nombre).sort()).toEqual(['z.zip/a/x.TXT', 'z.zip/b.csv']);
  expect(extraerAuxiliares('z.zip', strToU8('no es zip'))).toEqual([]);
});
