/**
 * Genera CFDI ficticios, sin sello ni validez, para la demo y las pruebas.
 * Los importes se escriben en centavos para que los totales cuadren exactos.
 */
export interface ConceptoFicticio {
  clave?: string;
  descripcion?: string;
  importe: number;
  descuento?: number;
  /** Tasa de IVA: 0.16 por omisión; null = exento; 'no' = no objeto de impuesto. */
  iva?: number | null | 'no';
}

export interface CfdiFicticio {
  uuid: string;
  tipo?: 'I' | 'E' | 'T';
  version?: '4.0' | '3.3';
  serie?: string;
  folio?: string;
  fecha: string;
  emisor: [rfc: string, nombre: string, regimen: string];
  receptor: [rfc: string, nombre: string, regimen: string];
  uso?: string;
  metodo?: string;
  forma?: string;
  moneda?: string;
  tipoCambio?: string;
  conceptos: ConceptoFicticio[];
  /** Tasas de retención sobre la base (subtotal menos descuento). */
  retIsr?: number;
  retIva?: number;
  relaciones?: { tipo: string; uuids: string[] }[];
  global?: { periodicidad: string; meses: string; anio: string };
}

export interface RepFicticio {
  uuid: string;
  folio?: string;
  fecha: string;
  emisor: CfdiFicticio['emisor'];
  receptor: CfdiFicticio['receptor'];
  sustituye?: string;
  pagos: {
    fecha: string;
    forma?: string;
    doctos: {
      uuid: string;
      serie?: string;
      folio?: string;
      parcialidad?: number;
      saldoAnterior: number;
      pagado: number;
      /** Tasa de IVA del documento (0.16 por omisión). */
      iva?: number;
      retIsr?: number;
      retIva?: number;
    }[];
  }[];
}

export interface NominaFicticia {
  uuid: string;
  folio?: string;
  fecha: string;
  fechaPago: string;
  emisor: CfdiFicticio['emisor'];
  receptor: [rfc: string, nombre: string];
  percepciones: number;
  isr: number;
  otrasDeducciones: number;
}

const p = (centavos: number) => (centavos / 100).toFixed(2);
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const TIMBRE = (uuid: string, fecha: string) =>
  `<tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="1.1" UUID="${uuid}" FechaTimbrado="${fecha}" RfcProvCertif="XXX010101XX1" SelloCFD="FICTICIO" NoCertificadoSAT="00000000000000000000" SelloSAT="FICTICIO"/>`;
const RELACIONES = (rs: { tipo: string; uuids: string[] }[]) =>
  rs
    .map(
      (r) =>
        `<cfdi:CfdiRelacionados TipoRelacion="${r.tipo}">${r.uuids.map((u) => `<cfdi:CfdiRelacionado UUID="${u}"/>`).join('')}</cfdi:CfdiRelacionados>`,
    )
    .join('');
const CABEZA = '<?xml version="1.0" encoding="UTF-8"?>\n';
const redondear = (n: number) => Math.round(n + 1e-7);
const tasa6 = (t: number) => t.toFixed(6);

export function totalFicticio(s: CfdiFicticio): number {
  const base = s.conceptos.reduce((a, c) => a + c.importe - (c.descuento ?? 0), 0);
  const iva = s.conceptos.reduce(
    (a, c) => a + (typeof c.iva === 'string' || c.iva === null ? 0 : redondear((c.importe - (c.descuento ?? 0)) * (c.iva ?? 0.16))),
    0,
  );
  return base + iva - redondear(base * (s.retIsr ?? 0)) - redondear(base * (s.retIva ?? 0));
}

export function xmlCfdi(s: CfdiFicticio): string {
  const v4 = (s.version ?? '4.0') === '4.0';
  const ns = `http://www.sat.gob.mx/cfd/${v4 ? 4 : 3}`;
  const subtotal = s.conceptos.reduce((a, c) => a + c.importe, 0);
  const descuento = s.conceptos.reduce((a, c) => a + (c.descuento ?? 0), 0);
  const base = subtotal - descuento;
  const isr = redondear(base * (s.retIsr ?? 0));
  const rIva = redondear(base * (s.retIva ?? 0));
  const grupos = new Map<string, { base: number; importe: number; tasa: number | null }>();
  const conceptos = s.conceptos
    .map((c) => {
      const b = c.importe - (c.descuento ?? 0);
      const tasa = c.iva === undefined ? 0.16 : c.iva;
      let tras = '';
      if (tasa === null) {
        tras = `<cfdi:Traslado Base="${p(b)}" Impuesto="002" TipoFactor="Exento"/>`;
      } else if (tasa !== 'no') {
        tras = `<cfdi:Traslado Base="${p(b)}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="${tasa6(tasa)}" Importe="${p(redondear(b * tasa))}"/>`;
      }
      if (tasa !== 'no') {
        const g = grupos.get(String(tasa)) ?? { base: 0, importe: 0, tasa };
        g.base += b;
        g.importe += tasa === null ? 0 : redondear(b * tasa);
        grupos.set(String(tasa), g);
      }
      const ret =
        (s.retIsr ? `<cfdi:Retencion Base="${p(b)}" Impuesto="001" TipoFactor="Tasa" TasaOCuota="${tasa6(s.retIsr)}" Importe="${p(redondear(b * s.retIsr))}"/>` : '') +
        (s.retIva ? `<cfdi:Retencion Base="${p(b)}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="${tasa6(s.retIva)}" Importe="${p(redondear(b * s.retIva))}"/>` : '');
      const imp =
        tras || ret
          ? `<cfdi:Impuestos>${tras && `<cfdi:Traslados>${tras}</cfdi:Traslados>`}${ret && `<cfdi:Retenciones>${ret}</cfdi:Retenciones>`}</cfdi:Impuestos>`
          : '';
      return `<cfdi:Concepto ClaveProdServ="${c.clave ?? '84111500'}" Cantidad="1" ClaveUnidad="E48" Unidad="Servicio" Descripcion="${esc(c.descripcion ?? 'Servicio ficticio')}" ValorUnitario="${p(c.importe)}" Importe="${p(c.importe)}"${c.descuento ? ` Descuento="${p(c.descuento)}"` : ''}${v4 ? ` ObjetoImp="${tasa === 'no' ? '01' : '02'}"` : ''}>${imp}</cfdi:Concepto>`;
    })
    .join('');
  const totalTras = [...grupos.values()].reduce((a, g) => a + g.importe, 0);
  const tras = [...grupos.values()]
    .map((g) =>
      g.tasa === null
        ? v4 ? `<cfdi:Traslado Base="${p(g.base)}" Impuesto="002" TipoFactor="Exento"/>` : ''
        : `<cfdi:Traslado${v4 ? ` Base="${p(g.base)}"` : ''} Impuesto="002" TipoFactor="Tasa" TasaOCuota="${tasa6(g.tasa)}" Importe="${p(g.importe)}"/>`,
    )
    .join('');
  const ret =
    (isr ? `<cfdi:Retencion Impuesto="001" Importe="${p(isr)}"/>` : '') +
    (rIva ? `<cfdi:Retencion Impuesto="002" Importe="${p(rIva)}"/>` : '');
  const impuestos =
    tras || ret
      ? `<cfdi:Impuestos${ret ? ` TotalImpuestosRetenidos="${p(isr + rIva)}"` : ''}${tras ? ` TotalImpuestosTrasladados="${p(totalTras)}"` : ''}>${ret && `<cfdi:Retenciones>${ret}</cfdi:Retenciones>`}${tras && `<cfdi:Traslados>${tras}</cfdi:Traslados>`}</cfdi:Impuestos>`
      : '';
  const metodo = s.metodo ?? 'PUE';
  const [re, ne, ge] = s.emisor;
  const [rr, nr, gr] = s.receptor;
  const global = s.global
    ? `<cfdi:InformacionGlobal Periodicidad="${s.global.periodicidad}" Meses="${s.global.meses}" Año="${s.global.anio}"/>`
    : '';
  return `${CABEZA}<cfdi:Comprobante xmlns:cfdi="${ns}" Version="${v4 ? '4.0' : '3.3'}"${s.serie ? ` Serie="${s.serie}"` : ''}${s.folio ? ` Folio="${s.folio}"` : ''} Fecha="${s.fecha}" SubTotal="${p(subtotal)}"${descuento ? ` Descuento="${p(descuento)}"` : ''} Moneda="${s.moneda ?? 'MXN'}"${s.tipoCambio ? ` TipoCambio="${s.tipoCambio}"` : ''} Total="${p(base + totalTras - isr - rIva)}" TipoDeComprobante="${s.tipo ?? 'I'}"${v4 ? ' Exportacion="01"' : ''}${s.tipo === 'T' ? '' : ` MetodoPago="${metodo}" FormaPago="${s.forma ?? (metodo === 'PPD' ? '99' : '03')}"`} LugarExpedicion="64000">${global}${RELACIONES(s.relaciones ?? [])}<cfdi:Emisor Rfc="${esc(re)}" Nombre="${esc(ne)}" RegimenFiscal="${ge}"/><cfdi:Receptor Rfc="${esc(rr)}" Nombre="${esc(nr)}"${v4 ? ` DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="${gr}"` : ''} UsoCFDI="${s.uso ?? 'G03'}"/><cfdi:Conceptos>${conceptos}</cfdi:Conceptos>${impuestos}<cfdi:Complemento>${TIMBRE(s.uuid, s.fecha)}</cfdi:Complemento></cfdi:Comprobante>\n`;
}

export function xmlRep(s: RepFicticio): string {
  const [re, ne, ge] = s.emisor;
  const [rr, nr, gr] = s.receptor;
  let montoTotal = 0;
  const pagos = s.pagos
    .map((pg) => {
      const sumas = new Map<number, { base: number; iva: number }>();
      let isr = 0;
      let rIva = 0;
      let monto = 0;
      const doctos = pg.doctos
        .map((d) => {
          const tasa = d.iva ?? 0.16;
          const base = d.pagado / (1 + tasa - (d.retIsr ?? 0) - (d.retIva ?? 0));
          monto += d.pagado;
          isr += base * (d.retIsr ?? 0);
          rIva += base * (d.retIva ?? 0);
          const g = sumas.get(tasa) ?? { base: 0, iva: 0 };
          g.base += base;
          g.iva += base * tasa;
          sumas.set(tasa, g);
          const f = (n: number) => (n / 100).toFixed(6);
          const ret =
            (d.retIsr ? `<pago20:RetencionDR BaseDR="${f(base)}" ImpuestoDR="001" TipoFactorDR="Tasa" TasaOCuotaDR="${tasa6(d.retIsr)}" ImporteDR="${f(base * d.retIsr)}"/>` : '') +
            (d.retIva ? `<pago20:RetencionDR BaseDR="${f(base)}" ImpuestoDR="002" TipoFactorDR="Tasa" TasaOCuotaDR="${tasa6(d.retIva)}" ImporteDR="${f(base * d.retIva)}"/>` : '');
          return `<pago20:DoctoRelacionado IdDocumento="${d.uuid}" Serie="${d.serie ?? 'A'}" Folio="${d.folio ?? '1'}" MonedaDR="MXN" EquivalenciaDR="1" NumParcialidad="${d.parcialidad ?? 1}" ImpSaldoAnt="${p(d.saldoAnterior)}" ImpPagado="${p(d.pagado)}" ImpSaldoInsoluto="${p(d.saldoAnterior - d.pagado)}" ObjetoImpDR="02"><pago20:ImpuestosDR>${ret && `<pago20:RetencionesDR>${ret}</pago20:RetencionesDR>`}<pago20:TrasladosDR><pago20:TrasladoDR BaseDR="${f(base)}" ImpuestoDR="002" TipoFactorDR="Tasa" TasaOCuotaDR="${tasa6(tasa)}" ImporteDR="${f(base * tasa)}"/></pago20:TrasladosDR></pago20:ImpuestosDR></pago20:DoctoRelacionado>`;
        })
        .join('');
      montoTotal += monto;
      const ret =
        (isr ? `<pago20:RetencionP ImpuestoP="001" ImporteP="${p(redondear(isr))}"/>` : '') +
        (rIva ? `<pago20:RetencionP ImpuestoP="002" ImporteP="${p(redondear(rIva))}"/>` : '');
      const tras = [...sumas]
        .map(([t, g]) => `<pago20:TrasladoP BaseP="${p(redondear(g.base))}" ImpuestoP="002" TipoFactorP="Tasa" TasaOCuotaP="${tasa6(t)}" ImporteP="${p(redondear(g.iva))}"/>`)
        .join('');
      return `<pago20:Pago FechaPago="${pg.fecha}" FormaDePagoP="${pg.forma ?? '03'}" MonedaP="MXN" TipoCambioP="1" Monto="${p(monto)}">${doctos}<pago20:ImpuestosP>${ret && `<pago20:RetencionesP>${ret}</pago20:RetencionesP>`}<pago20:TrasladosP>${tras}</pago20:TrasladosP></pago20:ImpuestosP></pago20:Pago>`;
    })
    .join('');
  return `${CABEZA}<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Serie="P" Folio="${s.folio ?? '1'}" Fecha="${s.fecha}" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" Exportacion="01" LugarExpedicion="64000">${RELACIONES(s.sustituye ? [{ tipo: '04', uuids: [s.sustituye] }] : [])}<cfdi:Emisor Rfc="${esc(re)}" Nombre="${esc(ne)}" RegimenFiscal="${ge}"/><cfdi:Receptor Rfc="${esc(rr)}" Nombre="${esc(nr)}" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="${gr}" UsoCFDI="CP01"/><cfdi:Conceptos><cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" Descripcion="Pago" ValorUnitario="0" Importe="0" ObjetoImp="01"/></cfdi:Conceptos><cfdi:Complemento><pago20:Pagos xmlns:pago20="http://www.sat.gob.mx/Pagos20" Version="2.0"><pago20:Totales MontoTotalPagos="${p(montoTotal)}"/>${pagos}</pago20:Pagos>${TIMBRE(s.uuid, s.fecha)}</cfdi:Complemento></cfdi:Comprobante>\n`;
}

export function xmlNomina(s: NominaFicticia): string {
  const [re, ne, ge] = s.emisor;
  const ded = s.isr + s.otrasDeducciones;
  return `${CABEZA}<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Serie="N" Folio="${s.folio ?? '1'}" Fecha="${s.fecha}" SubTotal="${p(s.percepciones)}" Descuento="${p(ded)}" Moneda="MXN" Total="${p(s.percepciones - ded)}" TipoDeComprobante="N" Exportacion="01" MetodoPago="PUE" LugarExpedicion="64000"><cfdi:Emisor Rfc="${re}" Nombre="${esc(ne)}" RegimenFiscal="${ge}"/><cfdi:Receptor Rfc="${s.receptor[0]}" Nombre="${esc(s.receptor[1])}" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="605" UsoCFDI="CN01"/><cfdi:Conceptos><cfdi:Concepto ClaveProdServ="84111505" Cantidad="1" ClaveUnidad="ACT" Descripcion="Pago de nómina" ValorUnitario="${p(s.percepciones)}" Importe="${p(s.percepciones)}" Descuento="${p(ded)}" ObjetoImp="01"/></cfdi:Conceptos><cfdi:Complemento><nomina12:Nomina xmlns:nomina12="http://www.sat.gob.mx/nomina12" Version="1.2" TipoNomina="O" FechaPago="${s.fechaPago}" FechaInicialPago="${s.fechaPago}" FechaFinalPago="${s.fechaPago}" NumDiasPagados="15" TotalPercepciones="${p(s.percepciones)}" TotalDeducciones="${p(ded)}"><nomina12:Percepciones TotalSueldos="${p(s.percepciones)}" TotalGravado="${p(s.percepciones)}" TotalExento="0.00"/><nomina12:Deducciones TotalOtrasDeducciones="${p(s.otrasDeducciones)}" TotalImpuestosRetenidos="${p(s.isr)}"/></nomina12:Nomina>${TIMBRE(s.uuid, s.fecha)}</cfdi:Complemento></cfdi:Comprobante>\n`;
}
