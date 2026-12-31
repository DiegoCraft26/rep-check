/** Builders deterministas de XML sintéticos para pruebas de propiedades. */

export function moneyFromCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(cents));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export interface InvoiceSpec {
  uuid: string;
  totalCents: number;
  fecha?: string;
  serie?: string;
  folio?: string;
  metodoPago?: 'PPD' | 'PUE';
  moneda?: string;
  tipoCambio?: string;
}

export function makeInvoiceXml(spec: InvoiceSpec): string {
  const fecha = spec.fecha ?? '2026-01-10T10:00:00';
  const metodo = spec.metodoPago ?? 'PPD';
  const moneda = spec.moneda ?? 'MXN';
  const tipoCambio = spec.tipoCambio ? ` TipoCambio="${spec.tipoCambio}"` : '';
  const total = moneyFromCents(spec.totalCents);
  const forma = metodo === 'PUE' ? '03' : '99';
  const serie = spec.serie ?? 'A';
  const folio = spec.folio ?? '1';
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Serie="${serie}" Folio="${folio}" Fecha="${fecha}" SubTotal="${total}" Moneda="${moneda}"${tipoCambio} Total="${total}" TipoDeComprobante="I" Exportacion="01" MetodoPago="${metodo}" FormaPago="${forma}" LugarExpedicion="64000">
<cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMISORA PRUEBA" RegimenFiscal="601"/>
<cfdi:Receptor Rfc="BBB010101BBB" Nombre="RECEPTOR PRUEBA" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="603" UsoCFDI="G03"/>
<cfdi:Conceptos/>
<cfdi:Complemento><tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="1.1" UUID="${spec.uuid}" FechaTimbrado="${fecha.slice(0, 10)}T10:01:00" RfcProvCertif="SAT970701NN3" SelloCFD="x" NoCertificadoSAT="00001000000500000000" SelloSAT="x"/></cfdi:Complemento>
</cfdi:Comprobante>`;
}

export interface DoctoSpec {
  idDocumento: string;
  folio?: string;
  numParcialidad: number;
  saldoAntCents: number;
  pagadoCents: number;
  insolutoCents: number;
  monedaDR?: string;
  equivalenciaDR?: string;
}

export interface PagoSpec {
  fechaPago: string;
  doctos: DoctoSpec[];
  monedaP?: string;
  tipoCambioP?: string;
  montoCents?: number;
}

export interface RepSpec {
  uuid: string;
  fecha?: string;
  pagos: PagoSpec[];
  montoTotalCents?: number;
  serie?: string;
  folio?: string;
}

export function makeRepXml(spec: RepSpec): string {
  // El REP no puede emitirse antes que el último pago que ampara.
  const ultimoPago = spec.pagos.map((p) => p.fechaPago).sort().at(-1) ?? '';
  const fecha = spec.fecha ?? (ultimoPago > '2026-01-15T12:05:00' ? ultimoPago : '2026-01-15T12:05:00');
  const pagosXml = spec.pagos
    .map((pago) => {
      const monto =
        pago.montoCents !== undefined
          ? pago.montoCents
          : pago.doctos.reduce((acc, d) => acc + d.pagadoCents, 0);
      const doctos = pago.doctos
        .map(
          (d) =>
            `<pago20:DoctoRelacionado IdDocumento="${d.idDocumento}" Serie="A" Folio="${d.folio ?? '1'}" MonedaDR="${d.monedaDR ?? 'MXN'}" EquivalenciaDR="${d.equivalenciaDR ?? '1'}" NumParcialidad="${d.numParcialidad}" ImpSaldoAnt="${moneyFromCents(d.saldoAntCents)}" ImpPagado="${moneyFromCents(d.pagadoCents)}" ImpSaldoInsoluto="${moneyFromCents(d.insolutoCents)}" ObjetoImpDR="02"/>`,
        )
        .join('');
      return `<pago20:Pago FechaPago="${pago.fechaPago}" FormaDePagoP="03" MonedaP="${pago.monedaP ?? 'MXN'}" TipoCambioP="${pago.tipoCambioP ?? '1'}" Monto="${moneyFromCents(monto)}">${doctos}</pago20:Pago>`;
    })
    .join('');
  const totalPagos =
    spec.montoTotalCents !== undefined
      ? spec.montoTotalCents
      : spec.pagos.reduce(
          (acc, p) =>
            acc +
            // MontoTotalPagos va en MXN: Monto × TipoCambioP.
            Math.round(
              Number(p.tipoCambioP ?? '1') *
                (p.montoCents !== undefined
                  ? p.montoCents
                  : p.doctos.reduce((a, d) => a + d.pagadoCents, 0)),
            ),
          0,
        );
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Serie="${spec.serie ?? 'P'}" Folio="${spec.folio ?? '1'}" Fecha="${fecha}" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" Exportacion="01" LugarExpedicion="64000">
<cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMISORA PRUEBA" RegimenFiscal="601"/>
<cfdi:Receptor Rfc="BBB010101BBB" Nombre="RECEPTOR PRUEBA" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="603" UsoCFDI="CP01"/>
<cfdi:Conceptos/>
<cfdi:Complemento>
<pago20:Pagos xmlns:pago20="http://www.sat.gob.mx/Pagos20" Version="2.0">
<pago20:Totales MontoTotalPagos="${moneyFromCents(totalPagos)}"/>
${pagosXml}
</pago20:Pagos>
<tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="1.1" UUID="${spec.uuid}" FechaTimbrado="${fecha.slice(0, 10)}T12:06:00" RfcProvCertif="SAT970701NN3" SelloCFD="x" NoCertificadoSAT="00001000000500000000" SelloSAT="x"/>
</cfdi:Complemento>
</cfdi:Comprobante>`;
}
