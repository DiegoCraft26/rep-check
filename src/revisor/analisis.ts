import {
  CLAVES_COMBUSTIBLE,
  esGenerico,
  esMoral,
  RFC_PUBLICO,
  textoForma,
  textoRegimen,
  textoUso,
  USOS_CFDI,
} from './catalogos';
import { ivaTrasladado, pesos, totalesCero } from './dinero';
import { claseSituacion, montoMetadata, normalizar } from './listas';
import { tablaResico } from './reglas';
import type {
  Alerta,
  Analisis,
  Centavos,
  Cfdi,
  ClienteAnalisis,
  Direccion,
  Gravedad,
  Impuestos,
  ItemMetadata,
  Lote,
  MesFlujo,
  MesNomina,
  MesResico,
  MesTotales,
  MotivoFuera,
  OpcionesAnalisis,
  Pago,
  Totales,
  UsoPersonal,
} from './tipos';

const EFECTIVO = '01';
const TOPE_EFECTIVO: Centavos = 200_000;
/** LISR 151-I: cheque nominativo, transferencia y tarjeta de crédito, débito o servicios. */
const FORMAS_GASTO_MEDICO = ['02', '03', '04', '28', '29'];
const FIN_CFDI_33 = '2023-03-31';
const TASA_RESICO_RETENCION = 0.0125;
/** Regímenes que no deducen gastos de una actividad: A04 y A08 no aplican. */
const SIN_ACTIVIDAD = ['605', '616'];

const mesDe = (fecha: string) => fecha.slice(0, 7);
const dia = (fecha: string) => fecha.slice(0, 10);
/** Fecha como se lee en México: dd/mm/aaaa. */
const ddmm = (fecha: string) => `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}/${fecha.slice(0, 4)}`;
export const folioDe = (c: Cfdi) => [c.serie, c.folio].filter(Boolean).join('-') || c.uuid.slice(0, 8);

const CAMPOS: (keyof Impuestos)[] = [
  'baseIva16', 'iva16', 'baseIva8', 'iva8', 'baseIva0', 'baseExento', 'ivaOtro',
  'ieps', 'retIva', 'retIsr', 'retIeps', 'locTraslado', 'locRetenido',
];

export function acumular(t: Totales, c: Cfdi): void {
  const signo = c.tipo === 'E' ? -1 : 1;
  t.n += 1;
  t.subtotal += signo * c.subtotal;
  t.descuento += signo * c.descuento;
  t.total += signo * c.total;
  for (const k of CAMPOS) t[k] += signo * c.impuestos[k];
}

const esIngresoOEgreso = (c: Cfdi) => c.tipo === 'I' || c.tipo === 'E';

/** Quinto día natural del mes siguiente al pago (AAAA-MM-DD). */
export function limiteRep(fechaPago: string): string {
  const [a, m] = fechaPago.split('-').map(Number);
  return `${m === 12 ? a + 1 : a}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-05`;
}

/** Datos que dependen del lote completo y no de un cliente ni de un periodo. */
export interface Indices {
  porUuid: Map<string, Cfdi>;
  /** CFDI que no se suman y por qué. */
  fuera: Map<number, MotivoFuera>;
  /** id del sustituido -> id de quien lo sustituye. */
  sustituidoPor: Map<number, number>;
  /** UUID de factura -> pagos vigentes que la mencionan. */
  pagosDe: Map<string, { rep: Cfdi; pago: Pago }[]>;
}

export function indexar(lote: Lote): Indices {
  const porUuid = new Map(lote.cfdis.map((c) => [c.uuid, c]));
  const fuera = new Map<number, MotivoFuera>();
  const sustituidoPor = new Map<number, number>();
  for (const c of lote.cfdis) if (c.sinTipoCambio) fuera.set(c.id, 'sin tipo de cambio');
  for (const c of lote.cfdis) if (lote.metadata.get(c.uuid)?.cancelado) fuera.set(c.id, 'cancelada');
  for (const c of lote.cfdis) {
    // Un sustituto que a su vez está cancelado no reemplaza a nadie.
    if (fuera.get(c.id) === 'cancelada') continue;
    for (const rel of c.relaciones) {
      if (rel.tipo !== '04') continue;
      for (const u of rel.uuids) {
        const previo = porUuid.get(u);
        if (!previo || previo.id === c.id || previo.emisorRfc !== c.emisorRfc) continue;
        // Dos CFDI que dicen sustituirse entre sí: se conserva el más reciente.
        if (sustituidoPor.get(c.id) === previo.id) continue;
        sustituidoPor.set(previo.id, c.id);
        if (fuera.get(previo.id) !== 'cancelada') fuera.set(previo.id, 'sustituida');
      }
    }
  }
  const pagosDe = new Map<string, { rep: Cfdi; pago: Pago }[]>();
  for (const rep of lote.cfdis) {
    if (rep.tipo !== 'P' || fuera.has(rep.id)) continue;
    for (const pago of rep.pagos) {
      for (const d of pago.doctos) {
        const lista = pagosDe.get(d.uuid);
        if (lista) lista.push({ rep, pago });
        else pagosDe.set(d.uuid, [{ rep, pago }]);
      }
    }
  }
  return { porUuid, fuera, sustituidoPor, pagosDe };
}

interface Contexto {
  rfc: string;
  lote: Lote;
  ix: Indices;
}

type Emitir = (
  codigo: string,
  gravedad: Gravedad,
  c: Cfdi,
  mensaje: string,
  extra?: { ids?: number[]; monto?: Centavos },
) => void;

/** Alertas de un solo comprobante visto desde un cliente. */
function revisarCfdi(c: Cfdi, dir: Direccion, cx: Contexto, emitir: Emitir): void {
  const { ix, lote } = cx;
  const recibida = dir === 'recibidas';
  const fuera = ix.fuera.get(c.id);

  if (c.version === '3.3') {
    if (dia(c.fecha) > FIN_CFDI_33) {
      emitir('A11', 'alta', c, `Está en versión 3.3 con fecha ${ddmm(c.fecha)}. Esa versión solo se podía emitir hasta el 31 de marzo de 2023.`);
    } else {
      emitir('A11', 'baja', c, 'Está en versión 3.3, que era válida en su fecha de emisión.');
    }
  }

  const meta = lote.metadata.get(c.uuid);
  if (meta?.cancelado) {
    const cuando = meta.fechaCancelacion ? ` el ${ddmm(meta.fechaCancelacion)}` : '';
    emitir('A13', recibida ? 'alta' : 'media', c, `La metadata del SAT dice que se canceló${cuando}. No se sumó.`);
  } else if (lote.acuses.has(c.uuid)) {
    emitir('A13', 'media', c, 'Hay un acuse de solicitud de cancelación en tus archivos. Sí se sumó: confirma en el SAT si la cancelación procedió.');
  }

  const sustituto = ix.sustituidoPor.get(c.id);
  if (sustituto !== undefined) {
    const s = lote.cfdis[sustituto];
    emitir('A12', 'media', c, `La sustituye ${folioDe(s)} del ${ddmm(s.fecha)}. No se sumó: confirma que esté cancelada.`);
  }
  for (const rel of c.relaciones) {
    if (rel.tipo !== '04') continue;
    const ausentes = rel.uuids.filter((u) => u !== c.uuid && !ix.porUuid.has(u));
    if (ausentes.length > 0) {
      emitir('A12', 'baja', c, `Sustituye a ${ausentes.join(', ')}, que no está en estos archivos. Confirma que esté cancelado y que no lo hayas registrado.`);
    }
  }

  if (fuera === 'sin tipo de cambio') {
    emitir('A20', 'media', c, `Está en ${c.moneda} por ${c.totalOriginal} sin tipo de cambio. No se sumó.`, { monto: 0 });
  }
  // Lo que ya no cuenta no necesita más revisiones.
  if (fuera) return;

  if (c.tipo === 'P') {
    const sustituye = c.relaciones.some((r) => r.tipo === '04');
    for (const p of c.pagos) {
      if (!sustituye && dia(c.fecha) > limiteRep(p.fecha)) {
        emitir('A16', recibida ? 'baja' : 'media', c, `El pago es del ${ddmm(p.fecha)} y el REP se emitió el ${ddmm(c.fecha)}. El límite era el ${ddmm(limiteRep(p.fecha))}.`, { monto: p.monto });
      }
      if (!recibida || p.forma !== EFECTIVO) continue;
      const facturas = p.doctos.map((d) => ix.porUuid.get(d.uuid)).filter((x): x is Cfdi => !!x);
      const medicas = facturas.filter((x) => x.uso === 'D01');
      if (medicas.length > 0) {
        emitir('A05', 'alta', c, `El REP dice que se pagó en efectivo el gasto médico ${medicas.map(folioDe).join(', ')}.`, { monto: p.monto });
      } else if (p.monto > TOPE_EFECTIVO) {
        emitir('A04', 'alta', c, `El REP reporta un pago de ${pesos(p.monto)} en efectivo el ${ddmm(p.fecha)}.`, { monto: p.monto });
      }
    }
    return;
  }
  if (!esIngresoOEgreso(c)) return;

  revisarUso(c, recibida, emitir);
  if (c.tipo !== 'I') return;

  if (c.metodo === 'PPD' && !ix.pagosDe.has(c.uuid)) {
    emitir('A03', 'media', c, recibida
      ? `PPD por ${pesos(c.total)} sin REP en estos archivos. Si ya se pagó, pide el complemento.`
      : `PPD por ${pesos(c.total)} sin REP en estos archivos. Si ya la cobraste, falta emitirlo.`);
  }
  if (c.metodo === 'PUE' && c.forma === '99') {
    emitir('A18', 'media', c, 'Es PUE con forma 99 Por definir. Una PUE debe señalar la forma en que se paga.');
  } else if (c.metodo === 'PPD' && c.forma !== '99') {
    emitir('A18', 'media', c, `Es PPD con forma ${textoForma(c.forma) || '(vacía)'}. Una PPD lleva 99 Por definir y la forma real va en el REP.`);
  }

  if (recibida) revisarFormaDePago(c, emitir);
  else revisarGenerico(c, emitir);

  if (c.emisorRegimen === '626' && c.emisorRfc.length === 13 && esMoral(c.receptorRfc) && !c.exentoRetencion) {
    const base = c.subtotal - c.descuento;
    const esperado = Math.round(base * TASA_RESICO_RETENCION);
    const ret = c.impuestos.retIsr;
    if (esperado > 0 && ret === 0) {
      emitir('A17', 'media', c, `RESICO a persona moral sin ISR retenido. 1.25% de ${pesos(base)} son ${pesos(esperado)}.`, { monto: esperado });
    } else if (Math.abs(ret - esperado) > Math.max(100, esperado * 0.01)) {
      emitir('A17', 'baja', c, `ISR retenido de ${pesos(ret)}; 1.25% de ${pesos(base)} son ${pesos(esperado)}.`, { monto: Math.abs(ret - esperado) });
    }
  }
}

function revisarUso(c: Cfdi, recibida: boolean, emitir: Emitir): void {
  if (c.version !== '4.0' || esGenerico(c.receptorRfc)) return;
  const uso = USOS_CFDI[c.uso];
  if (!uso) {
    emitir('A07', 'media', c, `El uso «${c.uso || 'vacío'}» no existe en el catálogo de CFDI 4.0.`);
    return;
  }
  const moral = esMoral(c.receptorRfc);
  if (moral ? !uso.moral : !uso.fisica) {
    emitir('A07', 'media', c, `El uso ${textoUso(c.uso)} no aplica a personas ${moral ? 'morales' : 'físicas'}.`);
  } else if (c.receptorRegimen && !uso.regimenes.includes(c.receptorRegimen)) {
    emitir('A07', 'media', c, `El uso ${textoUso(c.uso)} no está permitido para el régimen ${textoRegimen(c.receptorRegimen)}.`);
  } else if (recibida && c.tipo === 'I' && c.uso === 'S01' && !SIN_ACTIVIDAD.includes(c.receptorRegimen)) {
    emitir('A08', 'baja', c, 'Viene con uso S01 Sin efectos fiscales.');
  }
}

function revisarFormaDePago(c: Cfdi, emitir: Emitir): void {
  if (c.uso === 'D01') {
    // 99 en una PPD se aclara en el REP.
    if (c.forma === EFECTIVO) {
      emitir('A05', 'alta', c, `Gasto médico de ${pesos(c.total)} pagado en efectivo.`);
    } else if (c.forma !== '99' && !FORMAS_GASTO_MEDICO.includes(c.forma)) {
      emitir('A05', 'media', c, `Gasto médico con forma ${textoForma(c.forma) || '(vacía)'}, que no está entre las que pide la ley.`);
    }
    return;
  }
  if (c.forma !== EFECTIVO || c.uso.startsWith('D') || SIN_ACTIVIDAD.includes(c.receptorRegimen)) return;
  if (esMoral(c.receptorRfc) && c.claves.some((k) => CLAVES_COMBUSTIBLE.includes(k))) {
    emitir('A06', 'alta', c, `Combustible por ${pesos(c.total)} pagado en efectivo.`);
  } else if (c.total > TOPE_EFECTIVO) {
    emitir('A04', 'alta', c, `Gasto de ${pesos(c.total)} pagado en efectivo.`);
  }
}

function revisarGenerico(c: Cfdi, emitir: Emitir): void {
  if (c.receptorRfc !== RFC_PUBLICO || c.version !== '4.0') return;
  const publico = normalizar(c.receptorNombre) === 'PUBLICO EN GENERAL';
  if (!c.global && !publico) {
    emitir('A09', 'baja', c, `Va al RFC genérico a nombre de «${c.receptorNombre}».`);
    return;
  }
  const fallas: string[] = [];
  if (!c.global) fallas.push('no trae el nodo InformacionGlobal');
  const claves = c.claves.filter((k) => k !== '01010101');
  if (claves.length > 0) fallas.push(`usa la clave de producto ${claves.slice(0, 3).join(', ')} en lugar de 01010101`);
  if (c.metodo !== 'PUE') fallas.push(`el método es ${c.metodo || 'vacío'} y debe ser PUE`);
  if (c.uso !== 'S01') fallas.push(`el uso es ${c.uso || 'vacío'} y debe ser S01`);
  if (c.receptorRegimen !== '616') fallas.push(`el régimen del receptor es ${c.receptorRegimen || 'vacío'} y debe ser 616`);
  if (fallas.length > 0) emitir('A10', 'media', c, `Factura global: ${fallas.join('; ')}.`);
}

/** Grupos de posibles duplicados entre facturas de ingreso que sí cuentan. */
function gruposDuplicados(cfdis: Cfdi[]): { ids: number[]; motivo: string }[] {
  const porContenido = new Map<string, Cfdi[]>();
  const porFolio = new Map<string, Cfdi[]>();
  const meter = (m: Map<string, Cfdi[]>, k: string, c: Cfdi) => {
    const l = m.get(k);
    if (l) l.push(c);
    else m.set(k, [c]);
  };
  for (const c of cfdis) {
    if (c.tipo !== 'I') continue;
    if (!esGenerico(c.receptorRfc)) {
      meter(porContenido, [c.emisorRfc, c.receptorRfc, dia(c.fecha), c.moneda, c.total, c.claves.join(), c.detalle].join('|'), c);
    }
    if (c.folio) meter(porFolio, [c.emisorRfc, c.serie, c.folio, c.fecha.slice(0, 4)].join('|'), c);
  }
  const out: { ids: number[]; motivo: string }[] = [];
  const vistos = new Set<string>();
  const agregar = (m: Map<string, Cfdi[]>, motivo: string) => {
    for (const g of m.values()) {
      if (g.length < 2) continue;
      const ids = g.map((c) => c.id);
      const clave = [...ids].sort((a, b) => a - b).join();
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      out.push({ ids, motivo });
    }
  };
  agregar(porContenido, 'mismo día, total y conceptos');
  agregar(porFolio, 'misma serie y folio del mismo emisor');
  return out;
}

const GRAVEDAD_69B: Record<string, Gravedad> = {
  definitivo: 'alta',
  presunto: 'alta',
  desvirtuado: 'baja',
  sentencia: 'baja',
  otra: 'media',
};

function analizarCliente(rfc: string, lote: Lote, ix: Indices, op: OpcionesAnalisis): ClienteAnalisis {
  const enPeriodo = (fecha: string) =>
    (!op.desde || mesDe(fecha) >= op.desde) && (!op.hasta || mesDe(fecha) <= op.hasta);
  const propios = { emitidas: [] as Cfdi[], recibidas: [] as Cfdi[] };
  for (const c of lote.cfdis) {
    if (c.emisorRfc === rfc) propios.emitidas.push(c);
    // Un CFDI a sí mismo (traslado, por ejemplo) se muestra solo como emitido.
    else if (c.receptorRfc === rfc) propios.recibidas.push(c);
  }

  const alertas: Alerta[] = [];
  const emisorDe = (dir: Direccion): Emitir => (codigo, gravedad, c, mensaje, extra) => {
    const recibida = dir === 'recibidas';
    alertas.push({
      codigo,
      gravedad,
      direccion: dir,
      ids: extra?.ids ?? [c.id],
      fecha: c.fecha,
      contraparteRfc: recibida ? c.emisorRfc : c.receptorRfc,
      contraparteNombre: recibida ? c.emisorNombre : c.receptorNombre,
      monto: extra?.monto ?? c.total,
      mensaje,
    });
  };

  const nombres = new Map<string, number>();
  const regimenes = new Map<string, number>();
  const contar = (m: Map<string, number>, k: string) => {
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  };
  const comun = (m: Map<string, number>) =>
    [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? '';
  for (const c of propios.emitidas) {
    contar(nombres, c.emisorNombre);
    contar(regimenes, c.emisorRegimen);
  }
  // Lo que el cliente declara al emitir pesa más que lo que capturan sus proveedores.
  if (nombres.size === 0) for (const c of propios.recibidas) contar(nombres, c.receptorNombre);
  if (regimenes.size === 0) for (const c of propios.recibidas) contar(regimenes, c.receptorRegimen);
  const regimen = comun(regimenes);

  const tot = { emitidas: totalesCero(), recibidas: totalesCero() };
  const meses = new Map<string, MesTotales>();
  const nomina = new Map<string, MesNomina>();
  const personales = new Map<string, UsoPersonal>();
  const fuera: ClienteAnalisis['fuera'] = [];
  const visibles = { emitidas: [] as number[], recibidas: [] as number[] };

  for (const dir of ['emitidas', 'recibidas'] as Direccion[]) {
    const emitir = emisorDe(dir);
    const delPeriodo = propios[dir].filter((c) => enPeriodo(c.fecha));
    for (const c of delPeriodo) {
      visibles[dir].push(c.id);
      const motivo = ix.fuera.get(c.id);
      if (motivo) fuera.push({ id: c.id, motivo, direccion: dir });
      revisarCfdi(c, dir, { rfc, lote, ix }, emitir);
      if (motivo) continue;
      if (esIngresoOEgreso(c)) {
        const mes = mesDe(c.fecha);
        const k = `${mes}|${dir}`;
        let m = meses.get(k);
        if (!m) meses.set(k, (m = { ...totalesCero(), mes, direccion: dir }));
        acumular(m, c);
        acumular(tot[dir], c);
        if (dir === 'recibidas' && c.tipo === 'I' && /^D\d\d$/.test(c.uso) && !esMoral(rfc)) {
          let u = personales.get(c.uso);
          if (!u) personales.set(c.uso, (u = { uso: c.uso, n: 0, total: 0, formaNoValida: 0 }));
          u.n += 1;
          u.total += c.total;
          const pagos = ix.pagosDe.get(c.uuid) ?? [];
          const mala = c.forma === '99'
            ? pagos.some((p) => !FORMAS_GASTO_MEDICO.includes(p.pago.forma))
            : !FORMAS_GASTO_MEDICO.includes(c.forma);
          if (c.uso === 'D01' && mala) u.formaNoValida += c.total;
        }
      } else if (c.tipo === 'N' && c.nomina && dir === 'emitidas') {
        const mes = mesDe(c.nomina.fechaPago || c.fecha);
        let m = nomina.get(mes);
        if (!m) nomina.set(mes, (m = { mes, n: 0, percepciones: 0, deducciones: 0, isr: 0, neto: 0 }));
        m.n += 1;
        m.percepciones += c.nomina.percepciones + c.nomina.otrosPagos;
        m.deducciones += c.nomina.deducciones;
        m.isr += c.nomina.isr;
        m.neto += c.total;
      }
    }
    const cuentan = delPeriodo.filter((c) => !ix.fuera.has(c.id));
    for (const g of gruposDuplicados(cuentan)) {
      const c = lote.cfdis[g.ids[g.ids.length - 1]];
      emitir('A02', 'media', c, `${g.ids.length} facturas con ${g.motivo}: ${g.ids.map((i) => folioDe(lote.cfdis[i])).join(', ')}.`, { ids: g.ids });
    }
    alertas69B(dir, cuentan, rfc, lote, emitir);
  }

  const propiosIds = new Set([...visibles.emitidas, ...visibles.recibidas]);
  for (const cp of lote.copias) {
    if (!propiosIds.has(cp.id)) continue;
    const c = lote.cfdis[cp.id];
    emisorDe(c.emisorRfc === rfc ? 'emitidas' : 'recibidas')(
      'A01',
      cp.distinta ? 'alta' : 'baja',
      c,
      cp.distinta
        ? `${cp.archivo} trae el mismo folio fiscal que ${c.archivo} pero con otros datos. Se usó el segundo.`
        : `${cp.archivo} es copia de ${c.archivo}. Se contó una vez.`,
    );
  }

  const faltantes = buscarFaltantes(rfc, lote, ix, enPeriodo);
  for (const dir of ['emitidas', 'recibidas'] as Direccion[]) {
    const f = faltantes.filter((m) => (m.emisorRfc === rfc) === (dir === 'emitidas'));
    if (f.length === 0) continue;
    alertas.push({
      codigo: 'A14',
      gravedad: 'media',
      direccion: dir,
      ids: [],
      fecha: f[0].fecha,
      contraparteRfc: '',
      contraparteNombre: '',
      monto: f.reduce((a, m) => a + montoMetadata(m), 0),
      mensaje: `La metadata del SAT lista ${f.length} comprobante(s) vigente(s) como ${dir} que no están en estos archivos.`,
    });
  }

  const { flujo, pagosSinImpuestos } = calcularFlujo(rfc, propios, lote, ix, alertas, enPeriodo);
  const resico = regimen === '626' && rfc.length === 13 ? calcularResico(propios.emitidas, ix) : null;
  if (resico) alertarTope(resico, propios.emitidas, ix, enPeriodo, emisorDe('emitidas'));

  const orden: Record<Gravedad, number> = { alta: 0, media: 1, baja: 2 };
  alertas.sort(
    (a, b) =>
      orden[a.gravedad] - orden[b.gravedad] ||
      (a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0) ||
      (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0) ||
      (a.ids[0] ?? -1) - (b.ids[0] ?? -1),
  );
  const porMes = <T extends { mes: string }>(m: Iterable<T>) => [...m].sort((a, b) => (a.mes < b.mes ? -1 : a.mes > b.mes ? 1 : 0));

  return {
    rfc,
    nombre: comun(nombres),
    regimen,
    emitidas: visibles.emitidas,
    recibidas: visibles.recibidas,
    fuera,
    totEmitidas: tot.emitidas,
    totRecibidas: tot.recibidas,
    meses: porMes(meses.values()),
    flujo,
    pagosSinImpuestos,
    resico: resico && resico.filter((m) => enPeriodo(m.mes)),
    nomina: porMes(nomina.values()),
    personales: [...personales.values()].sort((a, b) => (a.uso < b.uso ? -1 : 1)),
    faltantes,
    alertas,
  };
}

/** Una alerta por RFC listado, con todas sus facturas, para no repetir renglones. */
function alertas69B(dir: Direccion, cfdis: Cfdi[], rfc: string, lote: Lote, emitir: Emitir): void {
  if (!lote.lista) return;
  const recibida = dir === 'recibidas';
  const porRfc = new Map<string, Cfdi[]>();
  for (const c of cfdis) {
    if (c.tipo === 'N' || c.tipo === 'T') continue;
    const otro = recibida ? c.emisorRfc : c.receptorRfc;
    if (!lote.lista.registros.has(otro) || otro === rfc) continue;
    const l = porRfc.get(otro);
    if (l) l.push(c);
    else porRfc.set(otro, [c]);
  }
  for (const [otro, docs] of porRfc) {
    const r = lote.lista.registros.get(otro)!;
    const base = GRAVEDAD_69B[claseSituacion(r.situacion)];
    // Venderle a alguien listado no quita la deducción: se informa, no urge.
    const gravedad: Gravedad = recibida ? base : 'baja';
    const cuando = r.fecha ? ` (DOF: ${r.fecha})` : '';
    const monto = docs.reduce((a, c) => a + (c.tipo === 'E' ? -c.total : c.tipo === 'P' ? 0 : c.total), 0);
    emitir('A15', gravedad, docs[0], `${otro} aparece como «${r.situacion}»${cuando}. ${docs.length} comprobante(s) en el periodo.`, { ids: docs.map((c) => c.id), monto });
  }
  const propio = lote.lista.registros.get(rfc);
  if (propio && !recibida && cfdis.length > 0) {
    emitir('A15', GRAVEDAD_69B[claseSituacion(propio.situacion)], cfdis[0], `El propio contribuyente ${rfc} aparece como «${propio.situacion}».`, { ids: [], monto: 0 });
  }
}

function buscarFaltantes(
  rfc: string,
  lote: Lote,
  ix: Indices,
  enPeriodo: (f: string) => boolean,
): ItemMetadata[] {
  const out: ItemMetadata[] = [];
  for (const m of lote.metadata.values()) {
    if (m.cancelado || ix.porUuid.has(m.uuid)) continue;
    if (m.emisorRfc !== rfc && m.receptorRfc !== rfc) continue;
    if (enPeriodo(m.fecha)) out.push(m);
  }
  return out.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.uuid < b.uuid ? -1 : 1));
}

/**
 * IVA con base en flujo: las PUE cuentan en el mes de su fecha (RMF 2.7.1.39 supone que se pagan
 * en ese mes), las PPD cuentan por sus REP en el mes del pago, y los egresos restan en su mes.
 */
function calcularFlujo(
  rfc: string,
  propios: Record<Direccion, Cfdi[]>,
  lote: Lote,
  ix: Indices,
  alertas: Alerta[],
  enPeriodo: (f: string) => boolean,
): { flujo: MesFlujo[]; pagosSinImpuestos: number } {
  const mapa = new Map<string, MesFlujo>();
  const de = (mes: string): MesFlujo => {
    let m = mapa.get(mes);
    if (!m) {
      m = {
        mes, cobradoPue: 0, cobradoRep: 0, ivaCobrado: 0, ivaTeRetuvieron: 0,
        pagadoPue: 0, pagadoRep: 0, ivaPagado: 0, ivaRetuviste: 0, isrRetuviste: 0,
        ivaEnRiesgo: 0, diferencia: 0,
      };
      mapa.set(mes, m);
    }
    return m;
  };
  /** Facturas y REP con una alerta que puede impedir acreditar su IVA. */
  const riesgo = new Set<number>();
  for (const a of alertas) {
    const definitivo69B =
      a.codigo === 'A15' &&
      claseSituacion(lote.lista?.registros.get(a.contraparteRfc)?.situacion ?? '') === 'definitivo';
    if (a.direccion === 'recibidas' && (a.codigo === 'A04' || a.codigo === 'A06' || definitivo69B)) {
      a.ids.forEach((i) => riesgo.add(i));
    }
  }
  let pagosSinImpuestos = 0;
  for (const dir of ['emitidas', 'recibidas'] as Direccion[]) {
    const cobro = dir === 'emitidas';
    const sumar = (mes: string, monto: Centavos, i: Impuestos, porRep: boolean, id: number) => {
      const m = de(mes);
      const iva = ivaTrasladado(i);
      if (cobro) {
        if (porRep) m.cobradoRep += monto;
        else m.cobradoPue += monto;
        m.ivaCobrado += iva;
        m.ivaTeRetuvieron += i.retIva;
      } else {
        if (porRep) m.pagadoRep += monto;
        else m.pagadoPue += monto;
        m.ivaPagado += iva;
        m.ivaRetuviste += i.retIva;
        m.isrRetuviste += i.retIsr;
        if (riesgo.has(id)) m.ivaEnRiesgo += iva;
      }
    };
    for (const c of propios[dir]) {
      if (ix.fuera.has(c.id)) continue;
      // Las deducciones personales (D01 a D10) no son gasto de la actividad: su IVA no se acredita.
      if (!cobro && /^D\d\d$/.test(c.uso)) continue;
      if (c.tipo === 'P') {
        for (const p of c.pagos) {
          if (!enPeriodo(p.fecha)) continue;
          const personal = !cobro && p.doctos.length > 0 &&
            p.doctos.every((d) => /^D\d\d$/.test(ix.porUuid.get(d.uuid)?.uso ?? ''));
          if (personal) continue;
          if (!p.conImpuestos) pagosSinImpuestos += 1;
          sumar(mesDe(p.fecha), p.monto, p.impuestos, true, c.id);
        }
      } else if (enPeriodo(c.fecha) && (c.tipo === 'E' || (c.tipo === 'I' && c.metodo !== 'PPD'))) {
        const signo = c.tipo === 'E' ? -1 : 1;
        const i = { ...c.impuestos };
        for (const k of CAMPOS) i[k] *= signo;
        sumar(mesDe(c.fecha), signo * c.total, i, false, c.id);
      }
    }
  }
  const flujo = [...mapa.values()].sort((a, b) => (a.mes < b.mes ? -1 : 1));
  for (const m of flujo) m.diferencia = m.ivaCobrado - m.ivaTeRetuvieron - (m.ivaPagado - m.ivaRetuviste);
  return { flujo, pagosSinImpuestos };
}

/** Ingresos cobrados sin IVA por mes, tasa del art. 113-E y acumulado del año. */
export function calcularResico(emitidas: Cfdi[], ix: Indices): MesResico[] {
  const mapa = new Map<string, { ingresos: Centavos; retenido: Centavos }>();
  const sumar = (mes: string, ingresos: Centavos, retenido: Centavos) => {
    const m = mapa.get(mes) ?? { ingresos: 0, retenido: 0 };
    m.ingresos += ingresos;
    m.retenido += retenido;
    mapa.set(mes, m);
  };
  for (const c of emitidas) {
    if (ix.fuera.has(c.id)) continue;
    if (c.tipo === 'P') {
      for (const p of c.pagos) {
        const i = p.impuestos;
        // Monto = base + traslados - retenciones; se despeja la base.
        const base = p.monto - ivaTrasladado(i) - i.ieps + i.retIva + i.retIsr + i.retIeps;
        sumar(mesDe(p.fecha), base, i.retIsr);
      }
    } else if (c.tipo === 'E' || (c.tipo === 'I' && c.metodo !== 'PPD')) {
      const s = c.tipo === 'E' ? -1 : 1;
      sumar(mesDe(c.fecha), s * (c.subtotal - c.descuento), s * c.impuestos.retIsr);
    }
  }
  const out: MesResico[] = [];
  let acumulado = 0;
  let anio = '';
  for (const mes of [...mapa.keys()].sort()) {
    const m = mapa.get(mes)!;
    if (mes.slice(0, 4) !== anio) {
      anio = mes.slice(0, 4);
      acumulado = 0;
    }
    acumulado += m.ingresos;
    const tramo = tablaResico(Number(anio))?.tramos.find((t) => m.ingresos <= t.hasta) ?? null;
    out.push({
      mes,
      ingresos: m.ingresos,
      acumulado,
      tasa: tramo ? tramo.tasa : null,
      isr: tramo ? Math.round(Math.max(0, m.ingresos) * tramo.tasa) : null,
      retenido: m.retenido,
    });
  }
  return out;
}

function alertarTope(
  resico: MesResico[],
  emitidas: Cfdi[],
  ix: Indices,
  enPeriodo: (f: string) => boolean,
  emitir: Emitir,
): void {
  const anios = new Map<string, MesResico[]>();
  for (const m of resico) {
    const a = m.mes.slice(0, 4);
    anios.set(a, [...(anios.get(a) ?? []), m]);
  }
  for (const [anio, ms] of anios) {
    const tope = tablaResico(Number(anio))?.tope;
    if (!tope || !ms.some((m) => enPeriodo(m.mes))) continue;
    const pasa = ms.find((m) => m.acumulado > tope);
    const ultimo = ms[ms.length - 1];
    if (!pasa && ultimo.acumulado < tope * 0.8) continue;
    const mes = pasa ? pasa.mes : ultimo.mes;
    const ref = emitidas.find((c) => !ix.fuera.has(c.id) && mesDe(c.fecha) <= mes) ?? emitidas[0];
    emitir(
      'A19',
      pasa ? 'alta' : 'media',
      { ...ref, fecha: `${mes}-01T00:00:00`, receptorRfc: '', receptorNombre: '' },
      pasa
        ? `Los cobros de ${anio} llegaron a ${pesos(pasa.acumulado)} en ${mes} y rebasaron el tope de ${pesos(tope)}.`
        : `Los cobros de ${anio} suman ${pesos(ultimo.acumulado)}, ${Math.floor((ultimo.acumulado / tope) * 100)}% del tope de ${pesos(tope)}.`,
      { ids: [], monto: (pasa ?? ultimo).acumulado },
    );
  }
}

export function analizar(lote: Lote, opciones: OpcionesAnalisis, ix: Indices = indexar(lote)): Analisis {
  const set = new Set(opciones.clientes);
  return {
    clientes: opciones.clientes.map((rfc) => analizarCliente(rfc, lote, ix, opciones)),
    sinCliente: lote.cfdis.filter((c) => !set.has(c.emisorRfc) && !set.has(c.receptorRfc)).map((c) => c.id),
    opciones,
  };
}
