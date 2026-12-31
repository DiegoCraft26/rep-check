import { analizar } from '../../src/revisor/analisis';
import { cargarLote } from '../../src/revisor/lote';
import type { Alerta, ClienteAnalisis, ItemMetadata, Lista69B, Lote, OpcionesAnalisis } from '../../src/revisor/tipos';
import { xmlCfdi, type CfdiFicticio } from '../../src/revisor/xmlFicticio';

export type Persona = CfdiFicticio['emisor'];
/** Persona moral, RESICO persona física y persona física con actividad: todos inventados. */
export const MORAL: Persona = ['XAA010101AA1', 'MORAL FICTICIA', '601'];
export const RESICO: Persona = ['XXRE010101AA2', 'RESICO FICTICIA', '626'];
export const FISICA: Persona = ['XXFI010101AA3', 'FISICA FICTICIA', '612'];
export const OTRA: Persona = ['XBB010101AB1', 'OTRA MORAL FICTICIA', '601'];
export const PUBLICO: Persona = ['XAXX010101000', 'PUBLICO EN GENERAL', '616'];

export const id = (n: number) => `F1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Factura sin nada que marcar: OTRA le vende a MORAL $1,000 más IVA por transferencia. */
export const base = (cambios: Partial<CfdiFicticio> = {}): CfdiFicticio => ({
  uuid: id(1), serie: 'A', folio: '1', fecha: '2026-12-10T10:00:00',
  emisor: OTRA, receptor: MORAL, conceptos: [{ importe: 100_000 }], ...cambios,
});
export const factura = (cambios: Partial<CfdiFicticio> = {}) => xmlCfdi(base(cambios));

export function lote(xmls: (string | [string, string])[], extra: { metadata?: ItemMetadata[]; lista?: Lista69B } = {}): Lote {
  const archivos = xmls.map((x, i) => (typeof x === 'string' ? { name: `${i + 1}.xml`, text: x } : { name: x[0], text: x[1] }));
  return cargarLote(archivos, {
    metadata: new Map((extra.metadata ?? []).map((m) => [m.uuid, m])),
    lista: extra.lista ?? null,
  }).lote;
}

export function cliente(l: Lote, rfc: string, op: Partial<OpcionesAnalisis> = {}): ClienteAnalisis {
  return analizar(l, { clientes: [rfc], desde: '', hasta: '', ...op }).clientes[0];
}

/** Alertas que ve el receptor por omisión (MORAL). */
export const alertas = (xmls: (string | [string, string])[], rfc = MORAL[0], extra = {}): Alerta[] =>
  cliente(lote(xmls, extra), rfc).alertas;
export const codigos = (xmls: (string | [string, string])[], rfc = MORAL[0], extra = {}): string[] =>
  alertas(xmls, rfc, extra).map((a) => `${a.codigo} ${a.gravedad}`);

export const meta = (cambios: Partial<ItemMetadata>): ItemMetadata => ({
  uuid: id(1), emisorRfc: OTRA[0], emisorNombre: OTRA[1], receptorRfc: MORAL[0], receptorNombre: MORAL[1],
  fecha: '2026-12-10T10:00:00', monto: '1160', tipo: 'I', cancelado: false, fechaCancelacion: '', ...cambios,
});
