import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { exportWorkbookBuffer } from '../src/engine/exportExcel';
import { processXmlFiles } from '../src/engine/reconcile';
import type { InputFile } from '../src/engine/types';

function pad12(n: number): string {
  return String(n).padStart(12, '0');
}

function syntheticPair(i: number): [InputFile, InputFile] {
  const invUuid = `10000000-0000-4000-8000-${pad12(i)}`;
  const repUuid = `20000000-0000-4000-8000-${pad12(i)}`;
  const invoice = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Serie="A" Folio="${i}" Fecha="2026-01-10T10:00:00" SubTotal="100.00" Moneda="MXN" Total="116.00" TipoDeComprobante="I" Exportacion="01" MetodoPago="PPD" FormaPago="99" LugarExpedicion="64000">
<cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMISORA PRUEBA" RegimenFiscal="601"/>
<cfdi:Receptor Rfc="BBB010101BBB" Nombre="RECEPTOR PRUEBA" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="603" UsoCFDI="G03"/>
<cfdi:Conceptos><cfdi:Concepto ClaveProdServ="01010101" Cantidad="1" ClaveUnidad="E48" Descripcion="Servicio" ValorUnitario="100.00" Importe="100.00" ObjetoImp="02"/></cfdi:Conceptos>
<cfdi:Impuestos TotalImpuestosTrasladados="16.00"><cfdi:Traslados><cfdi:Traslado Base="100.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="16.00"/></cfdi:Traslados></cfdi:Impuestos>
<cfdi:Complemento><tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="1.1" UUID="${invUuid}" FechaTimbrado="2026-01-10T10:01:00" RfcProvCertif="SAT970701NN3" SelloCFD="x" NoCertificadoSAT="00001000000500000000" SelloSAT="x"/></cfdi:Complemento>
</cfdi:Comprobante>`;
  const rep = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Serie="P" Folio="${i}" Fecha="2026-01-15T12:05:00" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" Exportacion="01" LugarExpedicion="64000">
<cfdi:Emisor Rfc="AAA010101AAA" Nombre="EMISORA PRUEBA" RegimenFiscal="601"/>
<cfdi:Receptor Rfc="BBB010101BBB" Nombre="RECEPTOR PRUEBA" DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="603" UsoCFDI="CP01"/>
<cfdi:Conceptos/>
<cfdi:Complemento>
<pago20:Pagos xmlns:pago20="http://www.sat.gob.mx/Pagos20" Version="2.0">
<pago20:Totales MontoTotalPagos="116.00"/>
<pago20:Pago FechaPago="2026-01-15T12:00:00" FormaDePagoP="03" MonedaP="MXN" TipoCambioP="1" Monto="116.00">
<pago20:DoctoRelacionado IdDocumento="${invUuid}" Serie="A" Folio="${i}" MonedaDR="MXN" EquivalenciaDR="1" NumParcialidad="1" ImpSaldoAnt="116.00" ImpPagado="116.00" ImpSaldoInsoluto="0.00" ObjetoImpDR="02"><pago20:ImpuestosDR><pago20:TrasladosDR><pago20:TrasladoDR BaseDR="100.000000" ImpuestoDR="002" TipoFactorDR="Tasa" TasaOCuotaDR="0.160000" ImporteDR="16.000000"/></pago20:TrasladosDR></pago20:ImpuestosDR></pago20:DoctoRelacionado>
</pago20:Pago>
</pago20:Pagos>
<tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="1.1" UUID="${repUuid}" FechaTimbrado="2026-01-15T12:06:00" RfcProvCertif="SAT970701NN3" SelloCFD="x" NoCertificadoSAT="00001000000500000000" SelloSAT="x"/>
</cfdi:Complemento>
</cfdi:Comprobante>`;
  return [
    { name: `facturas/factura_${i}.xml`, text: invoice },
    { name: `reps/rep_${i}.xml`, text: rep },
  ];
}

describe('rendimiento del motor', () => {
  it('procesa 5,000 XML sintéticos en menos de 10 segundos con resultado correcto', () => {
    const files: InputFile[] = [];
    for (let i = 1; i <= 2500; i++) {
      files.push(...syntheticPair(i));
    }
    expect(files).toHaveLength(5000);
    const t0 = performance.now();
    const result = processXmlFiles(files);
    const elapsed = performance.now() - t0;

    expect(result.filesProcessed).toBe(5000);
    expect(result.invoices).toHaveLength(2500);
    expect(result.payments).toHaveLength(2500);
    expect(result.alerts).toHaveLength(0);
    expect(result.summary.statusCounts.PAGADA).toBe(2500);
    expect(result.summary.pagadoMxn).toBe('290000.00');
    expect(result.summary.saldoMxn).toBe('0.00');
    expect(elapsed).toBeLessThan(10_000);
    // Diagnóstico en la salida de pruebas
    console.log(`[perf] 5,000 XML procesados en ${elapsed.toFixed(0)} ms`);
  }, 30000);

  it('exporta a XLSX un lote de 5,000 XML en menos de 5 segundos', async () => {
    const files: InputFile[] = [];
    for (let i = 1; i <= 2500; i++) files.push(...syntheticPair(i));
    const result = processXmlFiles(files);
    const t0 = performance.now();
    const bytes = await exportWorkbookBuffer(result);
    const elapsed = performance.now() - t0;
    const filesMap = unzipSync(bytes);
    expect(Object.keys(filesMap)).toHaveLength(8);
    const sheet1 = strFromU8(filesMap['xl/worksheets/sheet1.xml']);
    expect(sheet1).toContain('TOTAL (MXN)');
    expect(sheet1).toContain('10000000-0000-4000-8000-000000000001');
    expect(sheet1).toContain('10000000-0000-4000-8000-000000002500');
    expect(bytes.length).toBeLessThan(3_000_000);
    expect(elapsed).toBeLessThan(5000);
    console.log(`[perf] XLSX de 5,000 XML generado en ${elapsed.toFixed(0)} ms (${bytes.length} bytes)`);
  }, 30000);
});
