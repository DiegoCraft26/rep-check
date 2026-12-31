import { dec, parseAmount } from '../engine/decimal';
import { arr, attr, findComplemento, parseRelaciones, validFecha } from '../engine/parser';
import { aCentavos, impuestosCero, sumaCentavos } from './dinero';
import type { Cfdi, Concepto, DoctoPagado, Impuestos, Nomina, Pago } from './tipos';

const UUID_RE = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;

/** Renglón de impuesto ya leído, sin importar si viene del CFDI, del concepto o del pago. */
interface Renglon {
  impuesto: string;
  factor: string;
  tasa: string;
  base: string;
  importe: string;
}

function renglones(nodo: any, grupo: string, hijo: string, sfx: string): Renglon[] {
  const out: Renglon[] = [];
  for (const g of arr(nodo?.[grupo + sfx])) {
    for (const it of arr(g?.[hijo + sfx])) {
      out.push({
        impuesto: attr(it, `Impuesto${sfx}`),
        factor: attr(it, `TipoFactor${sfx}`),
        tasa: attr(it, `TasaOCuota${sfx}`),
        base: attr(it, `Base${sfx}`),
        importe: attr(it, `Importe${sfx}`),
      });
    }
  }
  return out;
}

const traslados = (nodo: any, sfx = '') => renglones(nodo, 'Traslados', 'Traslado', sfx);
const retenciones = (nodo: any, sfx = '') => renglones(nodo, 'Retenciones', 'Retencion', sfx);

/** Clasifica un traslado de IVA por su tasa. */
function claseIva(r: Renglon): '16%' | '8%' | '0%' | 'Exento' | 'Otra' {
  if (r.factor === 'Exento') return 'Exento';
  const t = Number(r.tasa);
  if (t === 0.16) return '16%';
  if (t === 0.08) return '8%';
  return t === 0 ? '0%' : 'Otra';
}

function sumarImpuestos(tras: Renglon[], ret: Renglon[], tc: string): Impuestos {
  const out = impuestosCero();
  const iva = tras.filter((r) => r.impuesto === '002');
  const de = (clase: string) => iva.filter((r) => claseIva(r) === clase);
  const suma = (rs: Renglon[], campo: 'base' | 'importe') => sumaCentavos(rs.map((r) => r[campo]), tc);
  out.baseIva16 = suma(de('16%'), 'base');
  out.iva16 = suma(de('16%'), 'importe');
  out.baseIva8 = suma(de('8%'), 'base');
  out.iva8 = suma(de('8%'), 'importe');
  out.baseIva0 = suma(de('0%'), 'base');
  out.baseExento = suma(de('Exento'), 'base');
  out.ivaOtro = suma(de('Otra'), 'importe');
  out.ieps = suma(tras.filter((r) => r.impuesto === '003'), 'importe');
  out.retIsr = suma(ret.filter((r) => r.impuesto === '001'), 'importe');
  out.retIva = suma(ret.filter((r) => r.impuesto === '002'), 'importe');
  out.retIeps = suma(ret.filter((r) => r.impuesto === '003'), 'importe');
  return out;
}

function leerConceptos(root: any, tc: string): { conceptos: Concepto[]; tras: Renglon[] } {
  const conceptos: Concepto[] = [];
  const todos: Renglon[] = [];
  for (const cs of arr(root.Conceptos)) {
    for (const c of arr(cs?.Concepto)) {
      if (!c || typeof c !== 'object') continue;
      const nodos = arr(c.Impuestos);
      const tras = nodos.flatMap((n) => traslados(n));
      const imp = sumarImpuestos(tras, nodos.flatMap((n) => retenciones(n)), tc);
      todos.push(...tras);
      conceptos.push({
        clave: attr(c, 'ClaveProdServ'),
        noId: attr(c, 'NoIdentificacion'),
        cantidad: attr(c, 'Cantidad'),
        claveUnidad: attr(c, 'ClaveUnidad'),
        unidad: attr(c, 'Unidad'),
        descripcion: attr(c, 'Descripcion').replace(/\s+/g, ' '),
        objetoImp: attr(c, 'ObjetoImp'),
        valorUnitario: attr(c, 'ValorUnitario'),
        importe: aCentavos(attr(c, 'Importe'), tc) ?? 0,
        descuento: aCentavos(attr(c, 'Descuento') || '0', tc) ?? 0,
        tasaIva: [...new Set(tras.filter((t) => t.impuesto === '002').map((t) => claseIva(t)))].join(' y '),
        iva: imp.iva16 + imp.iva8 + imp.ivaOtro,
        ieps: imp.ieps,
        retIva: imp.retIva,
        retIsr: imp.retIsr,
      });
    }
  }
  return { conceptos, tras: todos };
}

/** ImpPagado / EquivalenciaDR x TipoCambioP, en centavos MXN (guía de pagos, cálculo de Monto). */
function pagadoMxn(pagado: string, equivalencia: string, tc: string): number {
  const p = parseAmount(pagado);
  const e = parseAmount(equivalencia || '1');
  const t = parseAmount(tc);
  if (!p || !e || e.lte(0) || !t) return 0;
  return p.div(e).times(t).times(100).round().toNumber();
}

function leerPagos(nodos: any[]): Pago[] {
  const out: Pago[] = [];
  for (const nodo of nodos) {
    const v2 = attr(nodo, 'Version') === '2.0';
    for (const p of arr(nodo?.Pago)) {
      if (!p || typeof p !== 'object') continue;
      const moneda = attr(p, 'MonedaP').toUpperCase();
      const tc = moneda === 'MXN' ? '1' : attr(p, 'TipoCambioP') || '1';
      const doctos: DoctoPagado[] = [];
      const trasDr: Renglon[] = [];
      const retDr: Renglon[] = [];
      for (const d of arr(p.DoctoRelacionado)) {
        const eq = v2 ? attr(d, 'EquivalenciaDR') || '1' : '1';
        doctos.push({
          uuid: attr(d, 'IdDocumento').toUpperCase(),
          serie: attr(d, 'Serie'),
          folio: attr(d, 'Folio'),
          parcialidad: attr(d, 'NumParcialidad'),
          moneda: attr(d, 'MonedaDR').toUpperCase(),
          pagado: pagadoMxn(attr(d, 'ImpPagado'), eq, tc),
          insoluto: attr(d, 'ImpSaldoInsoluto'),
        });
        const e = parseAmount(eq);
        const enPago = (rs: Renglon[]) =>
          rs.map((r) => {
            const conv = (x: string) => {
              const n = parseAmount(x);
              return n && e && e.gt(0) ? n.div(e).toFixed() : '';
            };
            return { ...r, base: conv(r.base), importe: conv(r.importe) };
          });
        for (const i of arr(d?.ImpuestosDR)) {
          trasDr.push(...enPago(traslados(i, 'DR')));
          retDr.push(...enPago(retenciones(i, 'DR')));
        }
      }
      // ImpuestosP es el resumen del pago; si falta, se usa el detalle por documento.
      const resumen = arr(p.ImpuestosP).filter((n) => n && typeof n === 'object');
      const tras = resumen.length ? resumen.flatMap((n) => traslados(n, 'P')) : trasDr;
      const ret = resumen.length ? resumen.flatMap((n) => retenciones(n, 'P')) : retDr;
      out.push({
        fecha: attr(p, 'FechaPago'),
        forma: attr(p, 'FormaDePagoP'),
        moneda,
        monto: aCentavos(attr(p, 'Monto'), tc) ?? 0,
        impuestos: sumarImpuestos(tras, ret, tc),
        conImpuestos: v2,
        doctos,
      });
    }
  }
  return out;
}

function leerNomina(nodo: any): Nomina | null {
  if (!nodo || typeof nodo !== 'object') return null;
  const c = (v: string) => aCentavos(v || '0') ?? 0;
  const ded = arr(nodo.Deducciones)[0];
  return {
    fechaPago: attr(nodo, 'FechaPago'),
    dias: attr(nodo, 'NumDiasPagados'),
    percepciones: c(attr(nodo, 'TotalPercepciones')),
    deducciones: c(attr(nodo, 'TotalDeducciones')),
    otrosPagos: c(attr(nodo, 'TotalOtrosPagos')),
    isr: c(attr(ded, 'TotalImpuestosRetenidos')),
  };
}

export type Lectura =
  | { clase: 'cfdi'; cfdi: Cfdi }
  | { clase: 'acuse'; uuids: string[]; fecha: string }
  | { clase: 'problema'; mensaje: string };

/** Acuse de cancelación: Folios con UUID y EstatusUUID 201 (recibida) o 202 (ya cancelada). */
function leerAcuse(doc: any): Lectura | null {
  const acuse = arr(doc.Acuse)[0] ?? arr(arr(doc.CancelaCFDResponse)[0]?.CancelaCFDResult)[0];
  if (!acuse || typeof acuse !== 'object') return null;
  const uuids: string[] = [];
  for (const f of arr(acuse.Folios)) {
    const u = String(arr(f?.UUID)[0] ?? '').trim().toUpperCase();
    const estatus = String(arr(f?.EstatusUUID)[0] ?? '').trim();
    if (UUID_RE.test(u) && (estatus === '201' || estatus === '202')) uuids.push(u);
  }
  return uuids.length ? { clase: 'acuse', uuids, fecha: attr(acuse, 'Fecha') } : null;
}

const COMPLEMENTO_IGNORADO = 'El archivo no es un CFDI (no trae el nodo Comprobante).';

/** Convierte el documento ya interpretado por el parser del motor en un registro del revisor. */
export function leerDocumento(doc: any, archivo: string, id: number): Lectura {
  const root = arr(doc?.Comprobante)[0];
  if (!root || typeof root !== 'object') {
    return leerAcuse(doc ?? {}) ?? { clase: 'problema', mensaje: COMPLEMENTO_IGNORADO };
  }
  const version = attr(root, 'Version') || attr(root, 'version');
  if (version !== '4.0' && version !== '3.3') {
    return {
      clase: 'problema',
      mensaje: `Versión de CFDI ${version || '(sin dato)'}: solo se leen 4.0 y 3.3.`,
    };
  }
  const { timbres, pagos } = findComplemento(root);
  const uuids = new Set(timbres.map((t) => attr(t, 'UUID').toUpperCase()));
  const uuid = [...uuids][0] ?? '';
  const emisor = arr(root.Emisor)[0] ?? {};
  const receptor = arr(root.Receptor)[0] ?? {};
  const tipo = attr(root, 'TipoDeComprobante').toUpperCase();
  const fecha = attr(root, 'Fecha');
  const emisorRfc = attr(emisor, 'Rfc').toUpperCase();
  const receptorRfc = attr(receptor, 'Rfc').toUpperCase();
  const faltan: string[] = [];
  if (uuids.size !== 1 || !UUID_RE.test(uuid)) faltan.push('timbre con un folio fiscal válido');
  if (!/^[IEPNT]$/.test(tipo)) faltan.push('tipo de comprobante');
  if (!validFecha(fecha)) faltan.push('fecha válida');
  if (!emisorRfc) faltan.push('RFC del emisor');
  if (!receptorRfc) faltan.push('RFC del receptor');
  const subtotalRaw = attr(root, 'SubTotal');
  const totalRaw = attr(root, 'Total');
  if (parseAmount(subtotalRaw) === null) faltan.push('subtotal numérico');
  if (parseAmount(totalRaw) === null) faltan.push('total numérico');
  if (faltan.length > 0) {
    return { clase: 'problema', mensaje: `No se pudo usar: le falta ${faltan.join(', ')}.` };
  }

  const moneda = attr(root, 'Moneda').toUpperCase();
  const tcRaw = attr(root, 'TipoCambio');
  const extranjera = moneda !== 'MXN' && moneda !== 'XXX' && moneda !== '';
  const tcValido = parseAmount(tcRaw)?.gt(0) ?? false;
  const sinTipoCambio = extranjera && !tcValido;
  const tc = extranjera && tcValido ? dec(tcRaw).toFixed() : '1';

  const { conceptos, tras: trasConceptos } = leerConceptos(root, tc);
  const nodosImp = arr(root.Impuestos).filter((n) => n && typeof n === 'object');
  const trasRaiz = nodosImp.flatMap((n) => traslados(n));
  // En 3.3 el resumen no trae Base ni exentos: se toman de los conceptos.
  const raizCompleta = trasRaiz.length > 0 && trasRaiz.every((t) => t.base !== '');
  const impuestos = sumarImpuestos(
    trasRaiz.length > 0 ? trasRaiz : trasConceptos,
    nodosImp.flatMap((n) => retenciones(n)),
    tc,
  );
  if (!raizCompleta && trasRaiz.length > 0) {
    const deConceptos = sumarImpuestos(trasConceptos, [], tc);
    impuestos.baseIva16 = deConceptos.baseIva16;
    impuestos.baseIva8 = deConceptos.baseIva8;
    impuestos.baseIva0 = deConceptos.baseIva0;
    impuestos.baseExento = deConceptos.baseExento;
  }
  const complementos = arr(root.Complemento).filter((c) => c && typeof c === 'object');
  for (const c of complementos) {
    for (const l of arr(c.ImpuestosLocales)) {
      impuestos.locTraslado += aCentavos(attr(l, 'TotaldeTraslados') || '0', tc) ?? 0;
      impuestos.locRetenido += aCentavos(attr(l, 'TotaldeRetenciones') || '0', tc) ?? 0;
    }
  }
  const g = arr(root.InformacionGlobal)[0];

  return {
    clase: 'cfdi',
    cfdi: {
      id,
      archivo,
      version,
      tipo,
      uuid,
      serie: attr(root, 'Serie'),
      folio: attr(root, 'Folio'),
      fecha,
      emisorRfc,
      emisorNombre: attr(emisor, 'Nombre'),
      emisorRegimen: attr(emisor, 'RegimenFiscal'),
      receptorRfc,
      receptorNombre: attr(receptor, 'Nombre'),
      receptorRegimen: attr(receptor, 'RegimenFiscalReceptor'),
      uso: attr(receptor, 'UsoCFDI'),
      lugar: attr(root, 'LugarExpedicion'),
      metodo: attr(root, 'MetodoPago').toUpperCase(),
      forma: attr(root, 'FormaPago'),
      moneda,
      tipoCambio: extranjera ? tcRaw : '',
      sinTipoCambio,
      totalOriginal: totalRaw,
      subtotal: aCentavos(subtotalRaw, tc) ?? 0,
      descuento: aCentavos(attr(root, 'Descuento') || '0', tc) ?? 0,
      impuestos,
      total: aCentavos(totalRaw, tc) ?? 0,
      relaciones: parseRelaciones(root),
      global:
        g && typeof g === 'object'
          ? { periodicidad: attr(g, 'Periodicidad'), meses: attr(g, 'Meses'), anio: attr(g, 'Año') }
          : null,
      detalle: conceptos[0]
        ? conceptos[0].descripcion.slice(0, 120) + (conceptos.length > 1 ? ` (+${conceptos.length - 1})` : '')
        : '',
      claves: [...new Set(conceptos.map((c) => c.clave))],
      exentoRetencion: conceptos.some((c) => /113-E,?\s+noveno\s+p[aá]rrafo/i.test(c.descripcion)),
      conceptos,
      pagos: tipo === 'P' ? leerPagos(pagos) : [],
      nomina: tipo === 'N' ? leerNomina(complementos.flatMap((c) => arr(c.Nomina))[0]) : null,
    },
  };
}
