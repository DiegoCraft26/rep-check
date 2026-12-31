import type { CfdiVista, Listas, Revision } from '../worker/protocol';
import { esMoral, textoForma, textoRegimen, textoUso, TIPOS } from './catalogos';
import { ivaTrasladado, pesos } from './dinero';
import { textoPeriodo } from './excel';
import { normalizar } from './listas';
import {
  GRAVEDAD_TEXTO,
  LIMITES_DE_LA_REVISION,
  REGLA_POR_CODIGO,
  REGLAS_REVISOR,
  REGLAS_REVISOR_VERSION,
  URL_69B,
} from './reglas';
import type { Alerta, Analisis, ClienteAnalisis, Direccion, Gravedad, OpcionesAnalisis, Totales } from './tipos';

const FILAS = 200;
const FILAS_ALERTA = 50;
const FILAS_REPORTE = 15;
const GRAVEDADES: Gravedad[] = ['alta', 'media', 'baja'];
const URL_METADATA =
  'https://wwwmat.sat.gob.mx/consultas/42968/consulta-y-recuperacion-de-comprobantes-%28nuevo%29';

type Hijo = Node | string | null | false | undefined;
type Props = Record<string, string | boolean | ((ev: any) => void) | undefined>;

/** Crea un elemento; el texto siempre entra como nodo de texto, nunca como HTML. */
export function h(tag: string, props: Props = {}, ...hijos: Hijo[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const x of hijos) if (x !== null && x !== undefined && x !== false) el.append(x);
  return el;
}

const boton = (texto: string, testid: string, onclick: () => void, clase = 'btn') =>
  h('button', { type: 'button', class: clase, 'data-testid': testid, onclick }, texto);

export interface ColumnaTabla<T> {
  titulo: string;
  num?: boolean;
  celda: (x: T) => Hijo;
}

function tabla<T>(titulo: string, cols: ColumnaTabla<T>[], filas: T[], pie?: Hijo[], testid?: string): HTMLElement {
  return h(
    'div',
    { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': `${titulo} (desplazable)` },
    h(
      'table',
      { class: 'data', 'data-testid': testid },
      h('caption', { class: 'sr-only' }, titulo),
      h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', { scope: 'col', class: c.num ? 'num' : undefined }, c.titulo)))),
      h(
        'tbody',
        {},
        ...filas.map((x) => h('tr', {}, ...cols.map((c) => h('td', { class: c.num ? 'num' : undefined }, c.celda(x))))),
      ),
      pie && h('tfoot', {}, h('tr', {}, ...pie.map((x, i) => h('td', { class: cols[i].num ? 'num' : undefined }, x)))),
    ),
  );
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const mesLargo = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1] ?? m.slice(5)}\u00a0${m.slice(0, 4)}`;
export const fechaCorta = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;
const folio = (c: CfdiVista) => [c.serie, c.folio].filter(Boolean).join('-') || c.uuid.slice(0, 8);
const cuantos = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-MX')} ${n === 1 ? uno : varios}`;

export interface GrupoAlertas {
  codigo: string;
  direccion: Direccion;
  gravedad: Gravedad;
  alertas: Alerta[];
  monto: number;
}

/** Junta las alertas por regla y dirección, con la gravedad más alta del grupo primero. */
export function agrupar(alertas: Alerta[]): GrupoAlertas[] {
  const m = new Map<string, GrupoAlertas>();
  for (const a of alertas) {
    const k = `${a.codigo}|${a.direccion}`;
    let g = m.get(k);
    if (!g) m.set(k, (g = { codigo: a.codigo, direccion: a.direccion, gravedad: a.gravedad, alertas: [], monto: 0 }));
    if (GRAVEDADES.indexOf(a.gravedad) < GRAVEDADES.indexOf(g.gravedad)) g.gravedad = a.gravedad;
    g.alertas.push(a);
    g.monto += a.monto;
  }
  return [...m.values()].sort(
    (a, b) => GRAVEDADES.indexOf(a.gravedad) - GRAVEDADES.indexOf(b.gravedad) || (a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0),
  );
}

/** Lista en texto plano por contraparte, para pegar en un correo o mensaje. */
export function textoParaCopiar(g: GrupoAlertas, cliente: ClienteAnalisis, cfdis: CfdiVista[]): string {
  const por = new Map<string, Alerta[]>();
  for (const a of g.alertas) {
    const k = a.contraparteRfc ? `${a.contraparteNombre || a.contraparteRfc} (${a.contraparteRfc})` : '';
    por.set(k, [...(por.get(k) ?? []), a]);
  }
  const lineas = [`${REGLA_POR_CODIGO.get(g.codigo)!.titulo}. ${cliente.nombre} (${cliente.rfc}), ${g.direccion}.`];
  for (const [quien, as] of por) {
    lineas.push('', ...(quien ? [quien] : []));
    for (const a of as) {
      if (a.ids.length === 0) lineas.push(`- ${a.mensaje}`);
      for (const id of a.ids) {
        const c = cfdis[id];
        lineas.push(`- ${folio(c)} del ${fechaCorta(c.fecha)} por ${pesos(c.total)}. Folio fiscal ${c.uuid}`);
      }
    }
  }
  return lineas.join('\n');
}

// ---------- Tablas de totales, compartidas por la pantalla y el reporte ----------

function tablaMeses(c: ClienteAnalisis, dir: Direccion): HTMLElement | null {
  const meses = c.meses.filter((m) => m.direccion === dir);
  if (meses.length === 0) return null;
  const t: Totales = dir === 'emitidas' ? c.totEmitidas : c.totRecibidas;
  const hay = (f: (x: Totales) => number) => meses.some((m) => f(m) !== 0);
  type Col = { titulo: string; de: (x: Totales) => number; siempre?: boolean };
  // Las columnas en ceros se omiten para que la tabla quepa en una laptop.
  const cols: Col[] = [
    { titulo: 'Subtotal', de: (x) => x.subtotal, siempre: true },
    { titulo: 'Descuento', de: (x) => x.descuento },
    { titulo: 'IVA 16%', de: (x) => x.iva16, siempre: true },
    { titulo: 'IVA 8%', de: (x) => x.iva8 },
    { titulo: 'IVA otra tasa', de: (x) => x.ivaOtro },
    { titulo: 'Base 0%', de: (x) => x.baseIva0 },
    { titulo: 'Base exenta', de: (x) => x.baseExento },
    { titulo: 'IEPS', de: (x) => x.ieps },
    { titulo: 'IVA retenido', de: (x) => x.retIva },
    { titulo: 'ISR retenido', de: (x) => x.retIsr },
    { titulo: 'Imp. locales', de: (x) => x.locTraslado - x.locRetenido },
    { titulo: 'Total', de: (x) => x.total, siempre: true },
  ];
  const usadas = cols.filter((x) => x.siempre || hay(x.de));
  return tabla(
    `Totales por mes de las ${dir}`,
    [
      { titulo: 'Mes', celda: (m) => mesLargo(m.mes) },
      { titulo: 'CFDI', num: true, celda: (m) => String(m.n) },
      ...usadas.map((x) => ({ titulo: x.titulo, num: true, celda: (m: (typeof meses)[number]) => pesos(x.de(m)) })),
    ],
    meses,
    ['Total', String(t.n), ...usadas.map((x) => pesos(x.de(t)))],
    `rv-meses-${dir}`,
  );
}

function tablaFlujo(c: ClienteAnalisis): HTMLElement | null {
  if (c.flujo.length === 0) return null;
  const cols: { titulo: string; de: (m: ClienteAnalisis['flujo'][number]) => number }[] = [
    { titulo: 'IVA cobrado', de: (m) => m.ivaCobrado },
    { titulo: 'IVA que te retuvieron', de: (m) => m.ivaTeRetuvieron },
    { titulo: 'IVA pagado', de: (m) => m.ivaPagado },
    { titulo: 'IVA que retuviste', de: (m) => m.ivaRetuviste },
    { titulo: 'Diferencia', de: (m) => m.diferencia },
    { titulo: 'IVA pagado con alerta', de: (m) => m.ivaEnRiesgo },
  ];
  return tabla(
    'IVA por flujo',
    [
      { titulo: 'Mes', celda: (m) => mesLargo(m.mes) },
      ...cols.map((x) => ({ titulo: x.titulo, num: true, celda: (m: (typeof c.flujo)[number]) => pesos(x.de(m)) })),
    ],
    c.flujo,
    ['Total', ...cols.map((x) => pesos(c.flujo.reduce((a, m) => a + x.de(m), 0)))],
    'rv-flujo',
  );
}

function notaFlujo(c: ClienteAnalisis): HTMLElement {
  const partes = [
    'Estimación con estos XML: las PUE cuentan en el mes de su fecha y las PPD en el mes de pago de su REP.',
    'Diferencia es IVA cobrado menos el que te retuvieron, menos el pagado neto del que retuviste.',
    'El IVA que retuviste se acredita hasta que lo enteras (LIVA, art. 5, fr. IV).',
  ];
  if (c.totEmitidas.baseExento > 0) {
    partes.push('Este cliente tiene ingresos exentos: parte del IVA de sus gastos puede no ser acreditable (LIVA, art. 5, fr. V).');
  }
  if (c.pagosSinImpuestos > 0) {
    partes.push(`${cuantos(c.pagosSinImpuestos, 'pago viene', 'pagos vienen')} en un complemento anterior a la versión 2.0, sin IVA desglosado: súmalos a mano.`);
  }
  return h('p', { class: 'muted rv-nota' }, partes.join(' '));
}

function tablaResico(c: ClienteAnalisis): HTMLElement | null {
  if (!c.resico || c.resico.length === 0) return null;
  return tabla(
    'RESICO: ISR mensual estimado',
    [
      { titulo: 'Mes', celda: (m) => mesLargo(m.mes) },
      { titulo: 'Ingresos cobrados sin IVA', num: true, celda: (m) => pesos(m.ingresos) },
      { titulo: 'Tasa', num: true, celda: (m) => (m.tasa === null ? 'Sin tabla' : `${(m.tasa * 100).toFixed(2)}%`) },
      { titulo: 'ISR del mes', num: true, celda: (m) => (m.isr === null ? '' : pesos(m.isr)) },
      { titulo: 'ISR que le retuvieron', num: true, celda: (m) => pesos(m.retenido) },
      { titulo: 'Acumulado del año', num: true, celda: (m) => pesos(m.acumulado) },
    ],
    c.resico,
    undefined,
    'rv-resico',
  );
}

function tablaNomina(c: ClienteAnalisis): HTMLElement | null {
  if (c.nomina.length === 0) return null;
  return tabla(
    'Nómina por mes de pago',
    [
      { titulo: 'Mes', celda: (m) => mesLargo(m.mes) },
      { titulo: 'Recibos', num: true, celda: (m) => String(m.n) },
      { titulo: 'Percepciones', num: true, celda: (m) => pesos(m.percepciones) },
      { titulo: 'Deducciones', num: true, celda: (m) => pesos(m.deducciones) },
      { titulo: 'ISR retenido', num: true, celda: (m) => pesos(m.isr) },
      { titulo: 'Neto', num: true, celda: (m) => pesos(m.neto) },
    ],
    c.nomina,
  );
}

function tablaPersonales(c: ClienteAnalisis): HTMLElement | null {
  if (c.personales.length === 0) return null;
  return tabla(
    'Facturas para deducciones personales',
    [
      { titulo: 'Uso', celda: (u) => textoUso(u.uso) },
      { titulo: 'Facturas', num: true, celda: (u) => String(u.n) },
      { titulo: 'Total facturado', num: true, celda: (u) => pesos(u.total) },
      { titulo: 'Con forma de pago no válida', num: true, celda: (u) => (u.uso === 'D01' ? pesos(u.formaNoValida) : 'No se revisa') },
    ],
    c.personales,
  );
}

const bloque = (titulo: string, ...contenido: Hijo[]) =>
  contenido.some(Boolean) ? h('section', { class: 'rv-bloque' }, h('h4', {}, titulo), ...contenido) : null;

/** Bloques de totales en el orden en que se revisa un cierre. */
function bloquesTotales(c: ClienteAnalisis): Hijo[] {
  const flujo = tablaFlujo(c);
  const resico = tablaResico(c);
  const personales = tablaPersonales(c);
  return [
    bloque('Emitidas por mes', tablaMeses(c, 'emitidas')),
    bloque('Recibidas por mes', tablaMeses(c, 'recibidas')),
    flujo && bloque('IVA cobrado y pagado (estimado)', flujo, notaFlujo(c)),
    resico &&
      bloque(
        'RESICO: ISR mensual estimado',
        resico,
        h('p', { class: 'muted rv-nota' }, 'Tasa del art. 113-E de la LISR sobre lo cobrado sin IVA. El acumulado suma todo el año cargado, aunque filtres el periodo.'),
      ),
    bloque('Nómina por mes de pago', tablaNomina(c)),
    personales &&
      bloque(
        'Facturas para deducciones personales',
        personales,
        h('p', { class: 'muted rv-nota' }, 'Suma lo facturado por uso, sin aplicar topes. Las colegiaturas y otros usos tienen requisitos que aquí no se revisan.'),
      ),
  ];
}

export interface DatosReporte {
  despacho: string;
  preparo: string;
  notas: string;
  fecha: Date;
}

/** Reporte de un cliente, listo para imprimir o guardar como PDF. */
export function reporteCliente(
  c: ClienteAnalisis,
  cfdis: CfdiVista[],
  opciones: OpcionesAnalisis,
  listas: Listas,
  d: DatosReporte,
): HTMLElement {
  const grupos = agrupar(c.alertas).filter((g) => g.gravedad !== 'baja');
  const informativas = c.alertas.filter((a) => a.gravedad === 'baja').length;
  const fecha = d.fecha.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
  const lista = (g: GrupoAlertas) =>
    h(
      'ul',
      {},
      ...g.alertas.slice(0, FILAS_REPORTE).map((a) => {
        const docs = a.ids.length === 1 ? `${folio(cfdis[a.ids[0]])}, ${fechaCorta(a.fecha)}` : '';
        const quien = a.contraparteNombre || a.contraparteRfc;
        return h('li', {}, [docs, quien].filter(Boolean).join(', '), docs || quien ? ': ' : '', a.mensaje);
      }),
      g.alertas.length > FILAS_REPORTE &&
        h('li', {}, `Y ${g.alertas.length - FILAS_REPORTE} más, en la hoja «Alertas» del Excel.`),
    );
  return h(
    'article',
    { class: 'rv-reporte', 'data-testid': 'rv-reporte' },
    h(
      'header',
      {},
      h('div', { class: 'rv-despacho' }, d.despacho || 'Revisión de CFDI'),
      h('h2', {}, c.nombre || c.rfc),
      h(
        'p',
        {},
        `RFC ${c.rfc}`,
        c.regimen ? ` · Régimen ${textoRegimen(c.regimen)}` : '',
        ` · Periodo: ${textoPeriodo(opciones)} · ${fecha}`,
      ),
    ),
    h(
      'p',
      {},
      `Se revisaron ${cuantos(c.emitidas.length, 'comprobante emitido', 'comprobantes emitidos')} y ${cuantos(c.recibidas.length, 'recibido', 'recibidos')}.`,
      c.fuera.length > 0 ? ` ${cuantos(c.fuera.length, 'no se sumó', 'no se sumaron')} porque la metadata los marca cancelados, otro CFDI los sustituye o no traen tipo de cambio.` : '',
    ),
    h('h3', {}, 'Puntos por atender'),
    grupos.length === 0
      ? h('p', {}, 'No se encontraron puntos por atender en estos archivos. Esto no confirma la vigencia de los CFDI en el SAT ni que estén todos.')
      : h(
          'ol',
          { class: 'rv-puntos' },
          ...grupos.map((g) => {
            const r = REGLA_POR_CODIGO.get(g.codigo)!;
            return h(
              'li',
              {},
              h('strong', {}, `${r.titulo} (${g.direccion}): ${g.alertas.length}`),
              h('div', {}, r.queHacer),
              lista(g),
            );
          }),
        ),
    informativas > 0 && h('p', {}, `Hay además ${cuantos(informativas, 'aviso informativo', 'avisos informativos')} en el Excel.`),
    h('h3', {}, 'Totales'),
    ...bloquesTotales(c),
    d.notas.trim() && h('section', {}, h('h3', {}, 'Notas'), ...d.notas.trim().split(/\n+/).map((x) => h('p', {}, x))),
    h(
      'footer',
      {},
      h('p', {}, h('strong', {}, 'Alcance. '), 'Revisión de apoyo hecha con los XML entregados. No es dictamen ni asesoría fiscal.'),
      h('ul', {}, ...LIMITES_DE_LA_REVISION.map((x) => h('li', {}, x))),
      listas.lista69B
        ? h('p', {}, `Se comparó con la lista 69-B${listas.lista69B.corte ? ` con corte al ${listas.lista69B.corte}` : ` del archivo ${listas.lista69B.archivo}`}.`)
        : h('p', {}, 'No se comparó con la lista 69-B del SAT.'),
      d.preparo && h('p', { class: 'rv-firma' }, `Preparó: ${d.preparo}`),
    ),
  );
}

// ---------- Vista ----------

export interface Acciones {
  analizar: (o: OpcionesAnalisis) => void;
  excel: (o: OpcionesAnalisis, despacho: string, nombre: string) => void;
  elegirArchivos: () => void;
  limpiar: () => void;
  irARep: () => void;
}

type Pestana = 'alertas' | 'totales' | 'comprobantes' | 'reporte';
const PESTANAS: [Pestana, string][] = [
  ['alertas', 'Alertas'],
  ['totales', 'Totales e IVA'],
  ['comprobantes', 'Comprobantes'],
  ['reporte', 'Reporte para el cliente'],
];

export class VistaRevisor {
  private rev: Revision | null = null;
  private activo = '';
  private pestana: Pestana = 'alertas';
  private filas = FILAS;
  private filtro = { q: '', dir: '', tipo: '', alertas: '' };
  private datos = { despacho: '', preparo: '', notas: '' };
  private listas: Listas = { lista69B: null, metadata: 0 };
  private pendiente = true;
  private ocupado = false;
  /** Lo último que pidió la persona: dos cambios seguidos no deben pisarse mientras llega el análisis. */
  private opciones: OpcionesAnalisis = { clientes: [], desde: '', hasta: '' };

  constructor(
    private readonly raiz: HTMLElement,
    private readonly impresion: HTMLElement,
    private readonly acciones: Acciones,
  ) {}

  get hayLote(): boolean {
    return this.rev !== null;
  }

  mostrar(rev: Revision) {
    this.rev = rev;
    this.listas = rev.listas;
    this.opciones = rev.analisis.opciones;
    this.activo = rev.analisis.clientes[0]?.rfc ?? '';
    this.pestana = 'alertas';
    this.reiniciarFiltro();
    this.datos.notas = '';
    this.ocupado = false;
    this.marcar();
  }

  actualizar(analisis: Analisis | null, listas?: Listas) {
    if (listas) this.listas = listas;
    if (this.rev && analisis) {
      this.rev = { ...this.rev, analisis, listas: this.listas };
      if (!analisis.clientes.some((c) => c.rfc === this.activo)) this.activo = analisis.clientes[0]?.rfc ?? '';
    }
    this.ocupado = false;
    this.marcar();
  }

  limpiar() {
    this.rev = null;
    this.listas = { lista69B: null, metadata: 0 };
    this.ocupado = false;
    this.marcar();
  }

  setOcupado(v: boolean) {
    this.ocupado = v;
    for (const b of this.raiz.querySelectorAll<HTMLButtonElement>('[data-excel]')) b.disabled = v;
  }

  /** Pinta solo si la vista está visible y algo cambió. */
  pintar() {
    if (!this.pendiente || this.raiz.hidden) return;
    this.pendiente = false;
    const foco = (document.activeElement as HTMLElement | null)?.dataset?.testid;
    this.raiz.replaceChildren(...(this.rev ? this.resultado(this.rev) : [this.inicio()]), this.reglas());
    if (foco) this.raiz.querySelector<HTMLElement>(`[data-testid="${foco}"]`)?.focus();
    this.setOcupado(this.ocupado);
  }

  private marcar() {
    this.pendiente = true;
    this.pintar();
  }

  private reiniciarFiltro() {
    this.filas = FILAS;
    this.filtro = { q: '', dir: '', tipo: '', alertas: '' };
  }

  // ---------- Antes de cargar ----------
  private inicio(): HTMLElement {
    return h(
      'section',
      { class: 'card', 'aria-labelledby': 'rv-inicio', 'data-testid': 'rv-inicio' },
      h('h2', { id: 'rv-inicio' }, 'Revisa las facturas de tus clientes en tres pasos'),
      h(
        'ol',
        { class: 'rv-pasos' },
        h('li', {}, h('strong', {}, 'Arrastra los XML. '), 'Puede ser una carpeta o varios ZIP, de uno o de muchos clientes. Se separan por RFC, en emitidas y recibidas.'),
        h('li', {}, h('strong', {}, 'Atiende las alertas. '), 'PPD sin complemento, pagos en efectivo que no se deducen, duplicadas, sustituidas y más, con qué hacer en cada caso.'),
        h('li', {}, h('strong', {}, 'Entrega. '), 'Baja el Excel con todo el detalle e imprime un reporte por cliente con el nombre de tu despacho.'),
      ),
      this.panelListas(),
    );
  }

  private panelListas(): HTMLElement {
    const l = this.listas;
    const enlace = (href: string, texto: string) =>
      h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, texto);
    return h(
      'div',
      { class: 'rv-listas' },
      h(
        'div',
        { 'data-testid': 'rv-lista69b' },
        h('strong', {}, 'Lista 69-B: '),
        l.lista69B
          ? `cargada, ${l.lista69B.total.toLocaleString('es-MX')} registros${l.lista69B.corte ? `, corte al ${l.lista69B.corte}` : ', sin fecha de corte en el archivo'}.`
          : 'sin cargar. Es opcional y sirve para saber si un proveedor está señalado por facturar operaciones inexistentes.',
        h(
          'details',
          {},
          h('summary', {}, 'De dónde se baja'),
          h(
            'p',
            {},
            'Abre la página ',
            enlace(URL_69B, 'Contribuyentes publicados del SAT'),
            ', busca el artículo 69-B y descarga el listado completo en CSV. Después arrástralo aquí, sin abrirlo ni cambiarlo. Revisa la fecha del archivo: el SAT lo actualiza por cortes.',
          ),
        ),
      ),
      h(
        'div',
        { 'data-testid': 'rv-metadata' },
        h('strong', {}, 'Metadata del SAT: '),
        l.metadata > 0
          ? `cargada, ${cuantos(l.metadata, 'comprobante', 'comprobantes')}.`
          : 'sin cargar. Es opcional y sirve para saber qué CFDI están cancelados y qué XML te faltan.',
        h(
          'details',
          {},
          h('summary', {}, 'De dónde se baja'),
          h(
            'p',
            {},
            'En ',
            enlace(URL_METADATA, 'Consulta y recuperación de comprobantes'),
            ' pide la descarga de metadata en lugar de los XML. Llega un ZIP con un archivo .txt: arrastra el ZIP como viene.',
          ),
        ),
      ),
      boton('Agregar lista o metadata', 'rv-agregar', this.acciones.elegirArchivos, 'btn btn-mini'),
    );
  }

  // ---------- Con un lote ----------
  private resultado(rev: Revision): HTMLElement[] {
    const a = rev.analisis;
    const cliente = a.clientes.find((c) => c.rfc === this.activo);
    return [this.tarjetaLote(rev), ...(cliente ? [this.tarjetaCliente(rev, cliente)] : [])];
  }

  private pedir(cambio: Partial<OpcionesAnalisis>) {
    if (!this.rev) return;
    this.opciones = { ...this.opciones, ...cambio };
    this.acciones.analizar(this.opciones);
  }

  private pedirExcel(clientes: string[], nombre: string) {
    if (!this.rev) return;
    this.acciones.excel({ ...this.opciones, clientes }, this.datos.despacho, nombre);
  }

  private tarjetaLote(rev: Revision): HTMLElement {
    const a = rev.analisis;
    const o = a.opciones;
    const cuenta = (c: ClienteAnalisis, g: Gravedad) => c.alertas.filter((x) => x.gravedad === g).length;
    const selectorMes = (id: 'desde' | 'hasta', etiqueta: string, todos: string) => {
      const s = h(
        'select',
        {
          'data-testid': `rv-${id}`,
          onchange: (ev: Event) => {
            const v = (ev.target as HTMLSelectElement).value;
            const otro = id === 'desde' ? this.opciones.hasta : this.opciones.desde;
            // Un periodo al revés no tiene resultados: el otro extremo se ajusta al mismo mes.
            const cruzado = v !== '' && otro !== '' && (id === 'desde' ? v > otro : v < otro);
            this.pedir(cruzado ? { desde: v, hasta: v } : { [id]: v });
          },
        },
        h('option', { value: '' }, todos),
        ...rev.meses.map((m) => h('option', { value: m, selected: o[id] === m }, mesLargo(m))),
      );
      return h('label', { class: 'field' }, etiqueta, s);
    };
    const avisos: Hijo[] = [];
    if (rev.problemas.length > 0) {
      avisos.push(
        h(
          'details',
          { class: 'notice', 'data-testid': 'rv-problemas' },
          h('summary', {}, `${cuantos(rev.problemas.length, 'archivo no entró', 'archivos no entraron')} en la revisión. Sus importes no están en ningún total.`),
          h(
            'ul',
            {},
            ...rev.problemas.slice(0, 100).map((p) => h('li', {}, `${p.archivo}: ${p.mensaje}`)),
            rev.problemas.length > 100 && h('li', {}, `Y ${rev.problemas.length - 100} más, en la hoja «Archivos no leídos» del Excel.`),
          ),
        ),
      );
    }
    if (a.sinCliente.length > 0) {
      avisos.push(
        h(
          'p',
          { class: 'notice', 'data-testid': 'rv-sin-cliente' },
          `${cuantos(a.sinCliente.length, 'CFDI no es', 'CFDI no son')} de ninguno de los clientes de la tabla. Agrega el RFC que falta en «Elegir clientes».`,
        ),
      );
    }
    return h(
      'section',
      { class: 'card', 'aria-labelledby': 'rv-titulo-lote', 'data-testid': 'rv-lote' },
      h(
        'div',
        { class: 'results-head' },
        h('h2', { id: 'rv-titulo-lote' }, `${cuantos(rev.cfdis.length, 'CFDI', 'CFDI')} de ${cuantos(a.clientes.length, 'cliente', 'clientes')}`),
        h(
          'div',
          { class: 'actions rv-acciones' },
          h('button', {
            type: 'button', class: 'btn btn-primary', 'data-testid': 'rv-excel-todos', 'data-excel': true,
            onclick: () => this.pedirExcel(a.clientes.map((c) => c.rfc), 'todos'),
          }, a.clientes.length === 1 ? 'Descargar Excel' : 'Excel de todos los clientes'),
          boton('Limpiar', 'rv-limpiar', this.acciones.limpiar),
        ),
      ),
      h(
        'div',
        { class: 'toolbar' },
        selectorMes('desde', 'Desde', 'El primer mes'),
        selectorMes('hasta', 'Hasta', 'El último mes'),
        h('span', { class: 'table-meta' }, `Periodo: ${textoPeriodo(o)}`),
      ),
      ...avisos,
      a.clientes.length === 0
        ? h('p', { class: 'empty' }, 'Elige al menos un cliente para ver su revisión.')
        : tabla<ClienteAnalisis>(
            'Clientes del lote',
            [
              {
                titulo: 'Cliente',
                celda: (c) =>
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'link-btn',
                      'data-testid': 'rv-cliente',
                      'data-rfc': c.rfc,
                      'aria-current': c.rfc === this.activo ? 'true' : undefined,
                      onclick: () => {
                        this.activo = c.rfc;
                        this.reiniciarFiltro();
                        this.datos.notas = '';
                        this.marcar();
                        document.getElementById('rv-titulo-cliente')?.scrollIntoView({ block: 'start' });
                      },
                    },
                    h('strong', {}, c.nombre || c.rfc),
                    h('span', { class: 'rv-rfc' }, c.rfc),
                  ),
              },
              { titulo: 'Emitidas', num: true, celda: (c) => String(c.emitidas.length) },
              { titulo: 'Total emitido', num: true, celda: (c) => pesos(c.totEmitidas.total) },
              { titulo: 'Recibidas', num: true, celda: (c) => String(c.recibidas.length) },
              { titulo: 'Total recibido', num: true, celda: (c) => pesos(c.totRecibidas.total) },
              ...GRAVEDADES.map((g) => ({
                titulo: GRAVEDAD_TEXTO[g],
                num: true,
                celda: (c: ClienteAnalisis) => {
                  const n = cuenta(c, g);
                  return n > 0 ? h('span', { class: `badge rv-${g}` }, String(n)) : '0';
                },
              })),
            ],
            a.clientes,
            undefined,
            'rv-clientes',
          ),
      this.selectorClientes(rev),
      h('p', { class: 'muted rv-nota' }, 'Para sumar más XML, arrastra todo junto otra vez: cada carga reemplaza a la anterior. La lista 69-B y la metadata sí se agregan a lo que ya está.'),
      this.panelListas(),
    );
  }

  private selectorClientes(rev: Revision): HTMLElement {
    const elegidos = new Set(rev.analisis.opciones.clientes);
    const cont = h('div', { class: 'rv-candidatos', 'data-testid': 'rv-candidatos' });
    const pintar = (q: string) => {
      const n = normalizar(q);
      const lista = rev.candidatos.filter((c) => !n || c.rfc.includes(n) || normalizar(c.nombre).includes(n));
      // Los ya elegidos siempre se ven, aunque no estén entre los primeros.
      const visibles = [...lista.filter((c) => elegidos.has(c.rfc)), ...lista.filter((c) => !elegidos.has(c.rfc))].slice(0, 60);
      cont.replaceChildren(
        ...visibles.map((c) => {
          const caja = h('input', {
            type: 'checkbox',
            checked: elegidos.has(c.rfc),
            value: c.rfc,
            onchange: (ev: Event) => {
              if ((ev.target as HTMLInputElement).checked) elegidos.add(c.rfc);
              else elegidos.delete(c.rfc);
            },
          });
          return h('label', {}, caja, ` ${c.nombre || c.rfc} `, h('span', { class: 'muted' }, `${c.rfc} · emitió ${c.emitidas}, recibió ${c.recibidas}`));
        }),
        lista.length > visibles.length ? h('p', { class: 'muted' }, `Hay ${lista.length - visibles.length} RFC más: búscalos por nombre o RFC.`) : '',
      );
    };
    pintar('');
    return h(
      'details',
      { class: 'rv-elegir' },
      h('summary', { 'data-testid': 'rv-elegir' }, 'Elegir clientes'),
      h('p', { class: 'muted' }, 'Los clientes se proponen por el nombre de la carpeta o por ser el RFC que más se repite. Corrígelos si hace falta.'),
      h('label', { class: 'field' }, 'Buscar', h('input', { type: 'search', 'data-testid': 'rv-buscar-cliente', oninput: (ev: Event) => pintar((ev.target as HTMLInputElement).value) })),
      cont,
      boton('Aplicar', 'rv-aplicar-clientes', () => {
        const orden = rev.candidatos.map((c) => c.rfc).filter((r) => elegidos.has(r));
        this.pedir({ clientes: orden });
      }, 'btn btn-primary btn-mini'),
    );
  }

  private tarjetaCliente(rev: Revision, c: ClienteAnalisis): HTMLElement {
    const panel = h('div', { id: 'rv-panel', class: 'rv-panel', 'data-testid': 'rv-panel' });
    const contenido: Record<Pestana, () => Hijo[]> = {
      alertas: () => this.panelAlertas(rev, c),
      totales: () => bloquesTotales(c),
      comprobantes: () => this.panelComprobantes(rev, c),
      reporte: () => this.panelReporte(rev, c),
    };
    const hijos = contenido[this.pestana]();
    panel.append(...hijos.filter((x): x is Node | string => !!x));
    if (!panel.hasChildNodes()) panel.append(h('p', { class: 'empty' }, 'No hay comprobantes de este cliente en el periodo.'));
    return h(
      'section',
      { class: 'card', 'aria-labelledby': 'rv-titulo-cliente', 'data-testid': 'rv-tarjeta-cliente' },
      h(
        'div',
        { class: 'results-head' },
        h(
          'div',
          {},
          h('h2', { id: 'rv-titulo-cliente' }, c.nombre || c.rfc),
          h('p', { class: 'muted rv-sub' }, [c.rfc, esMoral(c.rfc) ? 'persona moral' : 'persona física', c.regimen && `régimen ${textoRegimen(c.regimen)}`].filter(Boolean).join(' · ')),
        ),
        h('button', {
          type: 'button', class: 'btn', 'data-testid': 'rv-excel-cliente', 'data-excel': true,
          onclick: () => this.pedirExcel([c.rfc], c.rfc),
        }, 'Excel de este cliente'),
      ),
      h(
        'div',
        { class: 'tabs', role: 'group', 'aria-label': 'Secciones del cliente' },
        ...PESTANAS.map(([id, texto]) =>
          h(
            'button',
            {
              type: 'button',
              class: 'tab',
              'data-testid': `rv-tab-${id}`,
              'aria-pressed': String(this.pestana === id),
              onclick: () => {
                this.pestana = id;
                this.marcar();
              },
            },
            texto,
            id === 'alertas' && h('span', { class: 'count' }, String(c.alertas.length)),
            id === 'comprobantes' && h('span', { class: 'count' }, String(c.emitidas.length + c.recibidas.length)),
          ),
        ),
      ),
      panel,
    );
  }

  private panelAlertas(rev: Revision, c: ClienteAnalisis): Hijo[] {
    const grupos = agrupar(c.alertas);
    if (grupos.length === 0) {
      return [h('p', { class: 'empty' }, 'Sin alertas en estos archivos. No confirma la vigencia en el SAT ni que estén todos los XML.')];
    }
    return grupos.map((g, i) => {
      const r = REGLA_POR_CODIGO.get(g.codigo)!;
      const cont = h('div', { class: 'rv-grupo-cuerpo' });
      let visibles = FILAS_ALERTA;
      const pintar = () => {
        const copiar = boton('Copiar lista', 'rv-copiar', () => {
          const texto = textoParaCopiar(g, c, rev.cfdis);
          const fin = (t: string) => {
            copiar.textContent = t;
            setTimeout(() => (copiar.textContent = 'Copiar lista'), 2500);
          };
          if (!navigator.clipboard) fin('Tu navegador no permite copiar');
          else navigator.clipboard.writeText(texto).then(() => fin('Lista copiada ✓'), () => fin('No se pudo copiar'));
        }, 'btn btn-mini');
        cont.replaceChildren(
          h('p', {}, h('strong', {}, 'Qué hacer: '), r.queHacer),
          h(
            'div',
            { class: 'rv-grupo-acciones' },
            copiar,
            (g.codigo === 'A03' || g.codigo === 'A16') && boton('Ver la conciliación con REP', 'rv-ir-rep', this.acciones.irARep, 'btn btn-mini'),
          ),
          tabla<Alerta>(
            r.titulo,
            [
              { titulo: 'Fecha', celda: (a) => fechaCorta(a.fecha) },
              { titulo: 'Folio', celda: (a) => a.ids.slice(0, 5).map((id) => folio(rev.cfdis[id])).join(', ') + (a.ids.length > 5 ? ` y ${a.ids.length - 5} más` : '') },
              { titulo: g.direccion === 'recibidas' ? 'Proveedor' : 'Receptor', celda: (a) => h('span', {}, a.contraparteNombre, h('span', { class: 'rv-rfc' }, a.contraparteRfc)) },
              { titulo: 'Monto', num: true, celda: (a) => pesos(a.monto) },
              { titulo: 'Qué pasa', celda: (a) => a.mensaje },
            ],
            g.alertas.slice(0, visibles),
          ),
          g.alertas.length > visibles
            ? h('p', { class: 'muted' }, `Se ven ${visibles} de ${g.alertas.length}. `, boton('Mostrar más', 'rv-mas-alertas', () => {
                visibles += FILAS;
                pintar();
              }, 'btn btn-mini'))
            : '',
          h('p', { class: 'muted rv-nota' }, r.criterioPropio ? 'Criterio de esta herramienta. ' : '', 'Fuente: ', ...r.fuentes.flatMap((f, j): Hijo[] => [j > 0 && '; ', h('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer' }, f.texto)]), '.'),
        );
      };
      const d = h(
        'details',
        {
          class: `rv-grupo rv-borde-${g.gravedad}`,
          'data-testid': 'rv-grupo',
          'data-codigo': g.codigo,
          'data-direccion': g.direccion,
          open: i === 0,
          // Cada grupo se dibuja al abrirlo: con miles de alertas la página sigue ágil.
          ontoggle: (ev: Event) => {
            if ((ev.target as HTMLDetailsElement).open && !cont.hasChildNodes()) pintar();
          },
        },
        h(
          'summary',
          {},
          h('span', { class: `badge rv-${g.gravedad}` }, GRAVEDAD_TEXTO[g.gravedad]),
          h('span', { class: 'rv-grupo-titulo' }, `${r.titulo} (${g.direccion})`),
          h('span', { class: 'rv-grupo-n' }, `${cuantos(g.alertas.length, 'caso', 'casos')} · ${pesos(g.monto)}`),
        ),
        cont,
      );
      if (i === 0) pintar();
      return d;
    });
  }

  private panelComprobantes(rev: Revision, c: ClienteAnalisis): Hijo[] {
    const f = this.filtro;
    const conAlerta = new Map<number, Set<string>>();
    for (const a of c.alertas) {
      for (const id of a.ids) conAlerta.set(id, (conAlerta.get(id) ?? new Set()).add(a.codigo));
    }
    const fuera = new Map(c.fuera.map((x) => [x.id, x.motivo]));
    const todos = [
      ...c.emitidas.map((id) => ({ dir: 'emitidas' as Direccion, x: rev.cfdis[id] })),
      ...c.recibidas.map((id) => ({ dir: 'recibidas' as Direccion, x: rev.cfdis[id] })),
    ].sort((a, b) => (a.x.fecha < b.x.fecha ? 1 : a.x.fecha > b.x.fecha ? -1 : a.x.id - b.x.id));
    const cont = h('div');
    const pintar = () => {
      const q = normalizar(f.q);
      const lista = todos.filter(({ dir, x }) =>
        (!f.dir || dir === f.dir) &&
        (!f.tipo || x.tipo === f.tipo) &&
        (!f.alertas || conAlerta.has(x.id) === (f.alertas === 'con')) &&
        (!q || normalizar([x.emisorRfc, x.emisorNombre, x.receptorRfc, x.receptorNombre, x.serie, x.folio, folio(x), x.uuid, x.detalle, x.totalOriginal].join(' ')).includes(q)),
      );
      const vis = lista.slice(0, this.filas);
      cont.replaceChildren(
        h('p', { class: 'muted rv-nota', 'data-testid': 'rv-conteo', 'aria-live': 'polite' },
          `${cuantos(lista.length, 'comprobante', 'comprobantes')}${vis.length < lista.length ? `, se ven ${vis.length}` : ''}.`),
        lista.length === 0
          ? h('p', { class: 'empty' }, 'Ningún comprobante coincide con los filtros.')
          : tabla(
              'Comprobantes del cliente',
              [
                { titulo: 'Fecha', celda: ({ x }) => fechaCorta(x.fecha) },
                { titulo: 'Tipo', celda: ({ dir, x }) => `${TIPOS[x.tipo]} ${dir === 'emitidas' ? 'emitido' : 'recibido'}` },
                { titulo: 'Folio', celda: ({ x }) => h('span', { title: x.uuid }, folio(x)) },
                { titulo: 'Contraparte', celda: ({ dir, x }) => dir === 'emitidas'
                    ? h('span', {}, x.receptorNombre, h('span', { class: 'rv-rfc' }, x.receptorRfc))
                    : h('span', {}, x.emisorNombre, h('span', { class: 'rv-rfc' }, x.emisorRfc)) },
                { titulo: 'Concepto', celda: ({ x }) => (x.tipo === 'P' ? `Pago de ${cuantos(new Set(x.pagos.flatMap((p) => p.doctos.map((d) => d.uuid))).size, 'factura', 'facturas')}` : x.detalle) },
                { titulo: 'Método y forma', celda: ({ x }) => (x.tipo === 'P' ? [...new Set(x.pagos.map((p) => textoForma(p.forma)))].join(', ') : [x.metodo, textoForma(x.forma)].filter(Boolean).join(', ')) },
                { titulo: 'Subtotal', num: true, celda: ({ x }) => pesos(x.subtotal - x.descuento) },
                { titulo: 'IVA', num: true, celda: ({ x }) => pesos(x.tipo === 'P' ? x.pagos.reduce((a, p) => a + ivaTrasladado(p.impuestos), 0) : ivaTrasladado(x.impuestos)) },
                { titulo: 'Total', num: true, celda: ({ x }) => (x.sinTipoCambio ? `${x.moneda} ${x.totalOriginal}` : pesos(x.tipo === 'P' ? x.pagos.reduce((a, p) => a + p.monto, 0) : x.total)) },
                { titulo: 'Alertas', celda: ({ x }) => {
                    const cods = [...(conAlerta.get(x.id) ?? [])];
                    const no = fuera.get(x.id);
                    return h('span', { title: cods.map((k) => REGLA_POR_CODIGO.get(k)!.titulo).join('; ') }, [cods.join(', '), no && `no se suma: ${no}`].filter(Boolean).join(' · '));
                  } },
              ],
              vis,
              undefined,
              'rv-comprobantes',
            ),
        lista.length > vis.length
          ? h('p', {}, boton(`Mostrar ${Math.min(FILAS, lista.length - vis.length)} más`, 'rv-mas', () => {
              this.filas += FILAS;
              pintar();
            }, 'btn btn-mini'))
          : '',
      );
    };
    const cambiar = (k: keyof typeof f) => (ev: Event) => {
      f[k] = (ev.target as HTMLInputElement).value;
      this.filas = FILAS;
      pintar();
    };
    const sel = (k: 'dir' | 'tipo' | 'alertas', etiqueta: string, ops: [string, string][]) =>
      h('label', { class: 'field' }, etiqueta, h('select', { 'data-testid': `rv-f-${k}`, onchange: cambiar(k) }, ...ops.map(([v, t]) => h('option', { value: v, selected: f[k] === v }, t))));
    pintar();
    return [
      h(
        'div',
        { class: 'toolbar' },
        h('label', { class: 'field' }, 'Buscar', h('input', { type: 'search', placeholder: 'Nombre, RFC, folio, concepto o total', value: f.q, 'data-testid': 'rv-f-q', oninput: cambiar('q') })),
        sel('dir', 'Mostrar', [['', 'Emitidas y recibidas'], ['emitidas', 'Emitidas'], ['recibidas', 'Recibidas']]),
        sel('tipo', 'Tipo', [['', 'Todos'], ...Object.entries(TIPOS)]),
        sel('alertas', 'Alertas', [['', 'Todos'], ['con', 'Con alertas'], ['sin', 'Sin alertas']]),
      ),
      cont,
    ];
  }

  private panelReporte(rev: Revision, c: ClienteAnalisis): Hijo[] {
    const previa = h('div', { class: 'rv-previa' });
    const pintar = () => previa.replaceChildren(this.reporte(rev, c, true));
    const campo = (k: 'despacho' | 'preparo', etiqueta: string, auto: string) =>
      h('label', { class: 'field' }, etiqueta, h('input', {
        type: 'text', value: this.datos[k], maxlength: '120', name: k, autocomplete: auto, 'data-testid': `rv-${k}`,
        oninput: (ev: Event) => {
          this.datos[k] = (ev.target as HTMLInputElement).value;
          pintar();
        },
      }));
    const notas = h('textarea', {
      rows: '3', maxlength: '4000', 'data-testid': 'rv-notas',
      oninput: (ev: Event) => {
        this.datos.notas = (ev.target as HTMLTextAreaElement).value;
        pintar();
      },
    }, this.datos.notas);
    pintar();
    return [
      h('div', { class: 'toolbar' }, campo('despacho', 'Nombre del despacho', 'organization'), campo('preparo', 'Quién lo preparó', 'name')),
      h('label', { class: 'field rv-notas' }, 'Notas para este cliente (opcional)', notas),
      h(
        'div',
        { class: 'actions rv-acciones' },
        boton('Imprimir o guardar en PDF', 'rv-imprimir', () => this.imprimir([c]), 'btn btn-primary'),
        rev.analisis.clientes.length > 1 && boton('Imprimir el de todos los clientes', 'rv-imprimir-todos', () => this.imprimir(rev.analisis.clientes)),
      ),
      h('p', { class: 'muted rv-nota' }, 'Estos datos no se guardan: si recargas la página tendrás que escribirlos otra vez.'),
      previa,
    ];
  }

  private reporte(rev: Revision, c: ClienteAnalisis, conNotas: boolean): HTMLElement {
    return reporteCliente(c, rev.cfdis, rev.analisis.opciones, this.listas, {
      ...this.datos,
      notas: conNotas ? this.datos.notas : '',
      fecha: new Date(),
    });
  }

  private imprimir(clientes: ClienteAnalisis[]) {
    this.prepararImpresion(clientes);
    window.print();
  }

  /** Llena el área de impresión; las notas son del cliente abierto y no van en los demás. */
  prepararImpresion(clientes?: ClienteAnalisis[]) {
    const rev = this.rev;
    if (!rev) return;
    const cs = clientes ?? rev.analisis.clientes.filter((c) => c.rfc === this.activo);
    this.impresion.replaceChildren(...cs.map((c) => this.reporte(rev, c, c.rfc === this.activo)));
  }

  private reglas(): HTMLElement {
    return h(
      'section',
      { class: 'card' },
      h(
        'details',
        { class: 'rv-reglas', 'data-testid': 'rv-reglas' },
        h('summary', {}, `Qué revisa (${REGLAS_REVISOR.length} alertas) y de dónde sale cada regla`),
        h(
          'div',
          { class: 'rules-list' },
          ...REGLAS_REVISOR.map((r) =>
            h(
              'div',
              { class: 'rv-regla' },
              h('strong', {}, `${r.codigo} ${r.titulo}`),
              h('p', {}, r.detecta),
              h('p', { class: 'muted' }, r.criterioPropio ? 'Criterio de esta herramienta. ' : '', 'Fuente: ', r.fuentes.map((f) => f.texto).join('; '), '.'),
            ),
          ),
        ),
        h('p', { class: 'muted' }, `Reglas del revisor, versión ${REGLAS_REVISOR_VERSION}. Verificadas el 31 de diciembre de 2026.`),
      ),
      h(
        'details',
        { class: 'rv-reglas' },
        h('summary', {}, 'Qué no puede saber'),
        h('ul', {}, ...LIMITES_DE_LA_REVISION.map((x) => h('li', {}, x))),
      ),
      h('p', { class: 'notice' }, h('strong', {}, 'Alcance: '), 'es apoyo para revisar, no dictamen ni asesoría fiscal. La decisión es del contador.'),
    );
  }
}
