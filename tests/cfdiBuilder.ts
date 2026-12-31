/** CFDI sintéticos con impuestos, relaciones y varias monedas (datos ficticios). */
import type { InputFile } from '../src/engine/types';

export const EMISOR = 'AAA010101AAA';
export const CLIENTE = 'BBB010101BBB';

export const facturaId = (n: number) => `1A000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const repId = (n: number) => `2A000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const egresoId = (n: number) => `3A000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export interface Impuesto {
  clase: 'T' | 'R';
  impuesto: string;
  tasa: string;
  importe: string;
}

export interface FacturaSpec {
  id: string;
  total: string;
  tipo?: 'I' | 'E';
  metodo?: string;
  forma?: string;
  moneda?: string;
  tipoCambio?: string;
  fecha?: string;
  emisor?: string;
  receptor?: string;
  relaciones?: { tipo: string; uuids: string[] }[];
  impuestos?: Impuesto[];
}

export interface DoctoSpec {
  id: string;
  num?: number;
  ant: string;
  pagado: string;
  insoluto: string;
  moneda?: string;
  eq?: string;
  impuestos?: Impuesto[];
}

export interface PagoSpec {
  fecha?: string;
  moneda?: string;
  tc?: string;
  monto: string;
  doctos: DoctoSpec[];
}

export interface RepSpec {
  id: string;
  fecha?: string;
  totalMxn: string;
  emisor?: string;
  receptor?: string;
  sustituye?: string[];
  pagos: PagoSpec[];
}

function nodosImpuestos(items: Impuesto[], sfx: '' | 'DR'): string {
  const p = sfx ? 'pago20' : 'cfdi';
  const nodo = (clase: 'T' | 'R', grupo: string, hijo: string) => {
    const hijos = items
      .filter((i) => i.clase === clase)
      .map((i) =>
        clase === 'R' && !sfx
          ? `<${p}:${hijo} Impuesto="${i.impuesto}" Importe="${i.importe}"/>`
          : `<${p}:${hijo}${sfx} Base${sfx}="1" Impuesto${sfx}="${i.impuesto}" TipoFactor${sfx}="Tasa" TasaOCuota${sfx}="${i.tasa}" Importe${sfx}="${i.importe}"/>`,
      )
      .join('');
    return hijos ? `<${p}:${grupo}${sfx}>${hijos}</${p}:${grupo}${sfx}>` : '';
  };
  const cuerpo = nodo('R', 'Retenciones', 'Retencion') + nodo('T', 'Traslados', 'Traslado');
  return cuerpo ? `<${p}:Impuestos${sfx}>${cuerpo}</${p}:Impuestos${sfx}>` : '';
}

const timbre = (id: string) =>
  `<tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="1.1" UUID="${id}" SelloCFD="x" SelloSAT="x"/>`;

const relacionados = (rels: { tipo: string; uuids: string[] }[]) =>
  rels
    .map(
      (r) =>
        `<cfdi:CfdiRelacionados TipoRelacion="${r.tipo}">${r.uuids.map((u) => `<cfdi:CfdiRelacionado UUID="${u}"/>`).join('')}</cfdi:CfdiRelacionados>`,
    )
    .join('');

export function facturaXml(s: FacturaSpec): string {
  const metodo = s.metodo ?? 'PPD';
  const tc = s.tipoCambio ? ` TipoCambio="${s.tipoCambio}"` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Serie="A" Folio="1" Fecha="${s.fecha ?? '2026-10-01T10:00:00'}" SubTotal="${s.total}" Moneda="${s.moneda ?? 'MXN'}"${tc} Total="${s.total}" TipoDeComprobante="${s.tipo ?? 'I'}" MetodoPago="${metodo}" FormaPago="${s.forma ?? (metodo === 'PPD' ? '99' : '03')}">${relacionados(s.relaciones ?? [])}<cfdi:Emisor Rfc="${s.emisor ?? EMISOR}" Nombre="EMISORA FICTICIA"/><cfdi:Receptor Rfc="${s.receptor ?? CLIENTE}" Nombre="CLIENTE FICTICIO"/>${nodosImpuestos(s.impuestos ?? [], '')}<cfdi:Complemento>${timbre(s.id)}</cfdi:Complemento></cfdi:Comprobante>`;
}

export function repXml(s: RepSpec): string {
  const pagos = s.pagos
    .map((p) => {
      const doctos = p.doctos
        .map(
          (x) =>
            `<pago20:DoctoRelacionado IdDocumento="${x.id}" MonedaDR="${x.moneda ?? 'MXN'}" EquivalenciaDR="${x.eq ?? '1'}" NumParcialidad="${x.num ?? 1}" ImpSaldoAnt="${x.ant}" ImpPagado="${x.pagado}" ImpSaldoInsoluto="${x.insoluto}" ObjetoImpDR="${x.impuestos ? '02' : '01'}">${nodosImpuestos(x.impuestos ?? [], 'DR')}</pago20:DoctoRelacionado>`,
        )
        .join('');
      return `<pago20:Pago FechaPago="${p.fecha ?? '2026-10-15T12:00:00'}" FormaDePagoP="03" MonedaP="${p.moneda ?? 'MXN'}" TipoCambioP="${p.tc ?? '1'}" Monto="${p.monto}">${doctos}</pago20:Pago>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Serie="P" Folio="1" Fecha="${s.fecha ?? '2026-12-01T10:00:00'}" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P">${relacionados(s.sustituye ? [{ tipo: '04', uuids: s.sustituye }] : [])}<cfdi:Emisor Rfc="${s.emisor ?? EMISOR}" Nombre="EMISORA FICTICIA"/><cfdi:Receptor Rfc="${s.receptor ?? CLIENTE}" Nombre="CLIENTE FICTICIO"/><cfdi:Complemento><pago20:Pagos xmlns:pago20="http://www.sat.gob.mx/Pagos20" Version="2.0"><pago20:Totales MontoTotalPagos="${s.totalMxn}"/>${pagos}</pago20:Pagos>${timbre(s.id)}</cfdi:Complemento></cfdi:Comprobante>`;
}

export const lote = (...xml: string[]): InputFile[] =>
  xml.map((text, i) => ({ name: `${String(i + 1).padStart(3, '0')}.xml`, text }));
