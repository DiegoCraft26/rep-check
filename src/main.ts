import './style.css';
import { isAlertSortKey, sortAlerts, type AlertSortKey } from './engine/alertSort';
import { buildDemoZip, cleanFixtureName, DEMO_ZIP_FILENAME } from './engine/demoZip';
import { buildJsonExport } from './engine/exportJson';
import { buildSummaryText } from './engine/exportText';
import { exportWorkbookBuffer, SHEET_NAMES } from './engine/exportExcel';
import { summarizeAlertsByRule } from './engine/alertSummary';
import { getInvoiceDetails } from './engine/details';
import { invoiceMatches } from './engine/invoiceView';
import { isInvoiceSortKey, sortInvoices, type InvoiceSortKey, type SortDir } from './engine/sort';
import {
  filterAndSortPagos,
  flattenPagos,
  isPagosSortKey,
  type PagosSortKey,
} from './engine/paymentView';
import { processXmlFiles } from './engine/reconcile';
import { RULES, RULES_VERSION } from './engine/rules';
import type { Alert, InvoiceResult, ReconcileResult, StatusCounts } from './engine/types';
import { archivosDemo } from './revisor/demo';
import { VistaRevisor } from './revisor/ui';
import type { WorkerFileEntry, WorkerRequest, WorkerResponse } from './worker/protocol';

const fixtureModules = import.meta.glob('../fixtures/xml/*/*.xml', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const APP_VERSION = '2.0.0';
const MAX_RENDER_ROWS = 300;
const STATUS_ORDER: (keyof StatusCounts)[] = [
  'PAGADA',
  'PARCIAL',
  'SIN_REP',
  'NO_PPD',
  'EXCEDIDA',
  'REVISAR',
];

const STATUS_LABEL: Record<string, string> = {
  PAGADA: 'Pagada',
  PARCIAL: 'Parcial',
  SIN_REP: 'Sin REP *',
  NO_PPD: 'No PPD',
  EXCEDIDA: 'Excedida',
  REVISAR: 'Revisar',
};

const app = document.getElementById('app')!;

app.innerHTML = `
  <a class="skip-link" href="#main-content">Saltar al contenido principal</a>
  <header class="top">
    <div class="wrap top-inner">
      <div class="brand">
        <div class="logo" aria-hidden="true">RC</div>
        <div>
          <h1>rep-check</h1>
          <div class="sub">Revisor de CFDI por lote para despachos contables</div>
        </div>
      </div>
      <div class="privacy-pill" title="Todo el procesamiento ocurre en tu navegador; no se envía ningún XML a ningún servidor.">
        <span class="dot" aria-hidden="true"></span> 100% local · cero red al procesar
      </div>
    </div>
  </header>

  <div class="wrap">
    <nav class="vistas no-print" aria-label="Secciones">
      <a href="#revisor" id="nav-revisor" data-testid="nav-revisor">Revisor de CFDI</a>
      <a href="#rep" id="nav-rep" data-testid="nav-rep">Conciliación PPD y REP</a>
      <a href="./presentacion.html" data-testid="nav-presentacion">Qué es y cómo se usa</a>
    </nav>
    <main id="main-content" tabindex="-1">
      <section class="card" aria-labelledby="drop-title">
        <div id="dropzone" class="dropzone" role="button" tabindex="0" data-testid="dropzone" aria-describedby="drop-help drop-privacy">
          <h2 id="drop-title">Arrastra tu carpeta o archivos XML aquí</h2>
          <p id="drop-help">Facturas, notas de crédito, complementos de pago (REP) y nómina, en XML sueltos, carpetas o ZIP. También la lista 69-B (CSV) y la metadata del SAT (TXT).</p>
          <span class="sr-only">Presiona Enter o Espacio para seleccionar archivos.</span>
        </div>
        <div class="actions" role="group" aria-label="Acciones de carga de archivos">
          <button type="button" class="btn btn-primary" id="pick-files" data-testid="pick-files">Seleccionar archivos XML</button>
          <button type="button" class="btn" id="pick-folder" data-testid="pick-folder">Seleccionar carpeta</button>
          <button type="button" class="btn btn-accent" id="demo-revisor-btn" data-testid="demo-revisor-btn" data-solo="revisor">Ver demo con datos ficticios</button>
          <button type="button" class="btn btn-accent" id="demo-btn" data-testid="demo-btn" data-solo="rep">Cargar demo (30 casos ficticios)</button>
          <button type="button" class="btn" id="demo-zip-btn" data-testid="demo-zip-btn" data-solo="rep">Descargar demo ZIP</button>
        </div>
        <input id="file-input" type="file" accept=".xml,.zip,.csv,.txt,text/xml,application/xml,application/zip,text/csv,text/plain" multiple hidden data-testid="file-input" />
        <input id="folder-input" type="file" webkitdirectory multiple hidden data-testid="folder-input" />
        <p class="privacy-note" id="drop-privacy"><strong>Privacidad:</strong> tus XML se procesan localmente en un Web Worker de este navegador. No se suben a ningún servidor y no se hace ninguna petición de red al procesar.</p>

        <div id="status-bar" class="status-bar" role="status" aria-live="polite" data-testid="status-bar">
          <span id="status-text" data-testid="status">Listo para procesar. Arrastra XML o usa la demo.</span>
          <span id="process-time" class="muted" data-testid="process-time"></span>
          <div id="progress" class="progress" role="progressbar" aria-label="Progreso de lectura y procesamiento de XML" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden data-testid="progress"><span id="progress-fill"></span></div>
        </div>
      </section>

      <div id="vista-rep" class="vista" data-testid="vista-rep">
      <section id="results" hidden aria-label="Resultados de la conciliación" data-testid="results">
        <div class="card">
          <div class="results-head">
            <h2>Resultados de la conciliación</h2>
            <div class="actions" style="margin-top:0">
              <button type="button" class="btn btn-primary" id="export-btn" data-testid="export-btn" disabled>Exportar Excel (.xlsx)</button>
              <button type="button" class="btn no-print" id="export-json-btn" data-testid="export-json-btn" disabled>Exportar JSON</button>
              <button type="button" class="btn no-print" id="copy-summary-btn" data-testid="copy-summary-btn" disabled>Copiar resumen</button>
              <button type="button" class="btn no-print" id="print-btn" data-testid="print-btn">Imprimir / PDF</button>
              <button type="button" class="btn" id="reset-btn" data-testid="reset-btn">Limpiar</button>
            </div>
          </div>
          <div id="summary-grid" class="summary-grid" style="margin-top:14px" data-testid="summary"></div>
          <div id="status-pills" class="status-pills" data-testid="status-pills"></div>
          <div id="foreign-notice" class="notice" style="margin-top:12px" hidden></div>
        </div>

        <div class="card" style="margin-top:20px">
          <div class="tabs" role="tablist" aria-label="Vistas de resultados">
            <button type="button" class="tab" role="tab" id="tab-invoices" data-testid="tab-invoices" aria-selected="true" aria-controls="panel-invoices">Facturas <span class="count" id="count-invoices">0</span></button>
            <button type="button" class="tab" role="tab" id="tab-payments" data-testid="tab-payments" aria-selected="false" aria-controls="panel-payments" tabindex="-1">Pagos <span class="count" id="count-payments">0</span></button>
            <button type="button" class="tab" role="tab" id="tab-alerts" data-testid="tab-alerts" aria-selected="false" aria-controls="panel-alerts" tabindex="-1">Alertas <span class="count" id="count-alerts">0</span></button>
          </div>

          <div id="panel-invoices" role="tabpanel" aria-labelledby="tab-invoices" data-testid="panel-invoices">
            <h3 class="print-only print-heading" id="print-title-invoices">1. Facturas del lote</h3>
            <div class="toolbar">
              <label class="field">Buscar
                <input id="invoice-search" type="search" placeholder="UUID, RFC, folio, archivo, nombre…" data-testid="invoice-search" />
              </label>
              <label class="field">Estado
                <select id="invoice-status" data-testid="invoice-status">
                  <option value="">Todos</option>
                  <option value="PAGADA">PAGADA</option>
                  <option value="PARCIAL">PARCIAL</option>
                  <option value="SIN_REP">SIN_REP</option>
                  <option value="NO_PPD">NO_PPD</option>
                  <option value="EXCEDIDA">EXCEDIDA</option>
                  <option value="REVISAR">REVISAR</option>
                </select>
              </label>
              <label class="field">Moneda
                <select id="invoice-currency" data-testid="invoice-currency">
                  <option value="">Todas</option>
                  <option value="MXN">MXN</option>
                  <option value="__OTRAS__">Otra moneda</option>
                </select>
              </label>
              <label class="field">Alertas
                <select id="invoice-alerts" data-testid="invoice-alerts">
                  <option value="">Todas</option>
                  <option value="__CON__">Con alertas</option>
                  <option value="__SIN__">Sin alertas</option>
                  <optgroup label="Por regla">
                    ${RULES.map((r) => `<option value="${r.id}">${r.id} — ${r.title}</option>`).join('')}
                  </optgroup>
                </select>
              </label>
              <label class="field">RFC
                <select id="invoice-rfc" data-testid="invoice-rfc">
                  <option value="">Todos</option>
                </select>
              </label>
              <label class="field">Desde
                <input id="invoice-from" type="date" data-testid="invoice-from" />
              </label>
              <label class="field">Hasta
                <input id="invoice-to" type="date" data-testid="invoice-to" />
              </label>
              <button type="button" class="btn btn-mini" id="invoice-clear-filters" data-testid="invoice-clear-filters">Limpiar filtros</button>
              <span class="table-meta" id="invoice-count" data-testid="invoice-count" aria-live="polite" aria-atomic="true">0 facturas</span>
            </div>
            <div class="table-wrap" tabindex="0" role="region" aria-label="Tabla de facturas (desplazable)">
              <table class="data" id="invoices-table" data-testid="invoices-table">
                <caption class="sr-only">Facturas del lote con estado de conciliación, pagos y saldo</caption>
                <thead>
                  <tr>
                    <th scope="col" data-sort-key="status" aria-sort="none"><button type="button" class="th-sort" data-sort="status">Estado <span class="sort-icon" aria-hidden="true">↕</span></button></th>
                    <th scope="col" data-sort-key="uuid" aria-sort="none"><button type="button" class="th-sort" data-sort="uuid">UUID <span class="sort-icon" aria-hidden="true">↕</span></button></th>
                    <th scope="col">Serie-Folio</th>
                    <th scope="col" data-sort-key="fecha" aria-sort="none"><button type="button" class="th-sort" data-sort="fecha">Fecha <span class="sort-icon" aria-hidden="true">↕</span></button></th>
                    <th scope="col">Emisor RFC</th>
                    <th scope="col">Receptor RFC</th>
                    <th scope="col">Moneda</th>
                    <th scope="col" class="num" data-sort-key="total" aria-sort="none"><button type="button" class="th-sort" data-sort="total">Total <span class="sort-icon" aria-hidden="true">↕</span></button></th>
                    <th scope="col" class="num" data-sort-key="pagado" aria-sort="none"><button type="button" class="th-sort" data-sort="pagado">Pagado <span class="sort-icon" aria-hidden="true">↕</span></button></th>
                    <th scope="col" class="num" data-sort-key="saldo" aria-sort="none"><button type="button" class="th-sort" data-sort="saldo">Saldo <span class="sort-icon" aria-hidden="true">↕</span></button></th>
                    <th scope="col" class="num" data-sort-key="parcialidades" aria-sort="none"><button type="button" class="th-sort" data-sort="parcialidades">Parc. <span class="sort-icon" aria-hidden="true">↕</span></button></th>
                    <th scope="col">Alertas</th>
                    <th scope="col">Archivo</th>
                    <th scope="col">Detalle</th>
                  </tr>
                </thead>
                <tbody id="invoices-body"></tbody>
              </table>
            </div>
          </div>

          <div id="panel-payments" role="tabpanel" aria-labelledby="tab-payments" hidden data-testid="panel-payments">
            <h3 class="print-only print-heading" id="print-title-payments">2. Pagos y documentos relacionados</h3>
            <div class="toolbar">
              <label class="field">Buscar
                <input id="payment-search" type="search" placeholder="UUID, archivo, folio, monto…" data-testid="payment-search" />
              </label>
              <label class="field">Moneda DR
                <select id="payment-currency" data-testid="payment-currency">
                  <option value="">Todas</option>
                  <option value="MXN">MXN</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="__OTRAS__">Otra moneda</option>
                </select>
              </label>
              <label class="field">Alertas REP
                <select id="payment-alerts" data-testid="payment-alerts">
                  <option value="">Todas</option>
                  <option value="__CON__">Con alertas</option>
                  <option value="__SIN__">Sin alertas</option>
                </select>
              </label>
              <label class="field">Orden
                <select id="payment-sort" data-testid="payment-sort">
                  <option value="">Original (archivo)</option>
                  <option value="fecha:desc">Fecha pago ↓</option>
                  <option value="fecha:asc">Fecha pago ↑</option>
                  <option value="monto:desc">Monto pago ↓</option>
                  <option value="monto:asc">Monto pago ↑</option>
                  <option value="pagado:desc">Imp. pagado ↓</option>
                  <option value="archivo:asc">Archivo A-Z</option>
                </select>
              </label>
              <label class="field">Desde
                <input id="payment-from" type="date" data-testid="payment-from" />
              </label>
              <label class="field">Hasta
                <input id="payment-to" type="date" data-testid="payment-to" />
              </label>
              <button type="button" class="btn btn-mini" id="payment-clear-filters" data-testid="payment-clear-filters">Limpiar filtros</button>
              <span class="table-meta" id="payment-count" data-testid="payment-count" aria-live="polite" aria-atomic="true">0 pagos</span>
            </div>
            <div class="table-wrap" tabindex="0" role="region" aria-label="Tabla de pagos (desplazable)">
              <table class="data" id="payments-table" data-testid="payments-table">
                <caption class="sr-only">Documentos relacionados en los complementos de pago</caption>
                <thead>
                  <tr>
                    <th scope="col">Archivo REP</th>
                    <th scope="col">UUID REP</th>
                    <th scope="col">Fecha pago</th>
                    <th scope="col">UUID factura</th>
                    <th scope="col">Folio</th>
                    <th scope="col">Moneda DR</th>
                    <th scope="col" class="num">Parc.</th>
                    <th scope="col" class="num">Saldo ant.</th>
                    <th scope="col" class="num">Imp. pagado</th>
                    <th scope="col" class="num">Insoluto</th>
                    <th scope="col" class="num">Monto pago</th>
                    <th scope="col">Alertas REP</th>
                  </tr>
                </thead>
                <tbody id="payments-body"></tbody>
              </table>
            </div>
          </div>

          <div id="panel-alerts" role="tabpanel" aria-labelledby="tab-alerts" hidden data-testid="panel-alerts">
            <h3 class="print-only print-heading" id="print-title-alerts">3. Alertas de conciliación</h3>
            <div id="rule-summary" class="rule-summary" aria-label="Resumen de alertas por regla" data-testid="rule-summary"></div>
            <div class="toolbar">
              <label class="field">Buscar
                <input id="alert-search" type="search" placeholder="Código, archivo, mensaje…" data-testid="alert-search" />
              </label>
              <label class="field">Regla
                <select id="alert-rule" data-testid="alert-rule">
                  <option value="">Todas</option>
                  ${RULES.map((r) => `<option value="${r.id}">${r.id} — ${r.title}</option>`).join('')}
                </select>
              </label>
              <label class="field">Severidad
                <select id="alert-severity" data-testid="alert-severity">
                  <option value="">Todas</option>
                  <option value="error">error</option>
                  <option value="warn">warn</option>
                  <option value="info">info</option>
                </select>
              </label>
              <button type="button" class="btn btn-mini" id="alert-clear-filters" data-testid="alert-clear-filters">Limpiar filtros</button>
              <span class="table-meta" id="alert-count" data-testid="alert-count" aria-live="polite" aria-atomic="true">0 alertas</span>
            </div>
            <div class="table-wrap" tabindex="0" role="region" aria-label="Tabla de alertas (desplazable)">
              <table class="data" id="alerts-table" data-testid="alerts-table">
                <caption class="sr-only">Alertas de conciliación por regla SAT</caption>
                <thead>
                  <tr>
                    <th scope="col" data-alert-sort-key="ruleId" aria-sort="none"><button type="button" class="th-sort" data-alert-sort="ruleId">Regla <span class="sort-icon" aria-hidden="true">↕</span></button></th>
                    <th scope="col" data-alert-sort-key="code" aria-sort="none"><button type="button" class="th-sort" data-alert-sort="code">Código <span class="sort-icon" aria-hidden="true">↕</span></button></th>
                    <th scope="col" data-alert-sort-key="severity" aria-sort="none"><button type="button" class="th-sort" data-alert-sort="severity">Severidad <span class="sort-icon" aria-hidden="true">↕</span></button></th>
                    <th scope="col" data-alert-sort-key="file" aria-sort="none"><button type="button" class="th-sort" data-alert-sort="file">Archivo <span class="sort-icon" aria-hidden="true">↕</span></button></th>
                    <th scope="col">UUID / Facturas</th>
                    <th scope="col">Mensaje</th>
                  </tr>
                </thead>
                <tbody id="alerts-body"></tbody>
              </table>
            </div>
          </div>
        </div>

      </section>

      <section class="card" aria-labelledby="rules-title">
        <details class="rules">
          <summary id="rules-title">Reglas SAT aplicadas (${RULES.length}) y notas de alcance</summary>
          <div class="rules-list">
            ${RULES.map(
              (r) => `
              <div class="rule-item">
                <div><code>${r.id}</code> <strong>${r.title}</strong></div>
                <div style="margin-top:4px">${r.description}</div>
                <div class="rule-source">Fuente: ${r.source}</div>
              </div>`,
            ).join('')}
          </div>
        </details>
        <p class="notice" style="margin-top:12px">
          <strong>Alcance:</strong> “Sin REP” significa que no se encontró complemento de pago en estos archivos, no un incumplimiento.
          El XML no indica si una factura fue cancelada después de emitirse ni sustituye la consulta en el SAT. Esta herramienta no constituye asesoría fiscal.
        </p>
      </section>
      </div>

      <div id="vista-revisor" class="vista" data-testid="vista-revisor"></div>

      <footer class="foot">
        <div>rep-check v${APP_VERSION} · reglas v${RULES_VERSION} · Motor determinista sin IA · Excel de la conciliación: ${SHEET_NAMES.length} hojas (${SHEET_NAMES.join(' / ')})</div>
        <div class="links">
          <a href="./presentacion.html">Qué es y cómo se usa</a>
          <a href="./privacidad.html">Privacidad del sitio</a>
          <a href="https://github.com/DiegoCraft26/rep-check" rel="noopener noreferrer">Código en GitHub</a>
          <a href="https://github.com/DiegoCraft26/rep-check/blob/main/PRIVACY.md" rel="noopener noreferrer">Privacidad (PRIVACY.md)</a>
          <a href="https://github.com/DiegoCraft26/rep-check/blob/main/RULES.md" rel="noopener noreferrer">Reglas (RULES.md)</a>
        </div>
      </footer>
    </main>
  </div>
  <div id="impresion" class="impresion"></div>
`;

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento no encontrado: #${id}`);
  return el;
}

const dropzone = $('dropzone');
const fileInput = $('file-input') as HTMLInputElement;
const folderInput = $('folder-input') as HTMLInputElement;
const statusBar = $('status-bar');
const statusText = $('status-text');
const processTime = $('process-time');
const progress = $('progress');
const progressFill = $('progress-fill');
const resultsSection = $('results');
const summaryGrid = $('summary-grid');
const statusPills = $('status-pills');
const foreignNotice = $('foreign-notice');
const exportBtn = $('export-btn') as HTMLButtonElement;
const exportJsonBtn = $('export-json-btn') as HTMLButtonElement;
const copySummaryBtn = $('copy-summary-btn') as HTMLButtonElement;
const invoiceClearBtn = $('invoice-clear-filters') as HTMLButtonElement;
const paymentClearBtn = $('payment-clear-filters') as HTMLButtonElement;
const alertClearBtn = $('alert-clear-filters') as HTMLButtonElement;
const resetBtn = $('reset-btn') as HTMLButtonElement;

const worker = new Worker(new URL('./worker/rep.worker.ts', import.meta.url), {
  type: 'module',
});

function enviar(req: WorkerRequest) {
  worker.postMessage(req);
}

// ---------- Secciones: revisor (inicio) y conciliación REP ----------
type Vista = 'revisor' | 'rep';
/** Otros enlaces internos, como el de saltar al contenido, no cambian de sección. */
const vistaDeHash = (actual: Vista): Vista => {
  if (location.hash === '#rep') return 'rep';
  return location.hash === '' || location.hash === '#revisor' ? 'revisor' : actual;
};
let vista: Vista = vistaDeHash('revisor');
/** Mensaje final de cada sección para la misma carga. */
let mensajes: Record<Vista, string> | null = null;
let nombreExcel = '';

const revisor = new VistaRevisor($('vista-revisor'), $('impresion'), {
  analizar: (opciones) => enviar({ type: 'analizar', runId: activeRun, opciones }),
  excel: (opciones, despacho, nombre) => {
    if (busy) return;
    nombreExcel = nombre;
    revisor.setOcupado(true);
    setStatus('busy', 'Generando Excel…');
    enviar({ type: 'excel', runId: activeRun, opciones, despacho });
  },
  elegirArchivos: () => fileInput.click(),
  limpiar: () => resetBtn.click(),
  irARep: () => {
    location.hash = '#rep';
  },
});

function mostrarVista() {
  vista = vistaDeHash(vista);
  document.body.dataset.vista = vista;
  $('vista-rep').hidden = vista !== 'rep';
  $('vista-revisor').hidden = vista !== 'revisor';
  for (const el of document.querySelectorAll<HTMLElement>('[data-solo]')) {
    el.hidden = el.dataset.solo !== vista;
  }
  for (const v of ['revisor', 'rep'] as Vista[]) {
    if (v === vista) $(`nav-${v}`).setAttribute('aria-current', 'page');
    else $(`nav-${v}`).removeAttribute('aria-current');
  }
  processTime.hidden = vista !== 'rep';
  if (mensajes && !busy) setStatus('done', mensajes[vista]);
  revisor.pintar();
}
window.addEventListener('hashchange', mostrarVista);
window.addEventListener('beforeprint', () => {
  // Con Ctrl+P sale el reporte del cliente abierto, no la pantalla.
  if (vista === 'revisor' && revisor.hayLote && !$('impresion').hasChildNodes()) revisor.prepararImpresion();
  document.body.classList.toggle('imprime-reporte', vista === 'revisor' && $('impresion').hasChildNodes());
});
window.addEventListener('afterprint', () => {
  document.body.classList.remove('imprime-reporte');
  $('impresion').replaceChildren();
});

function descargar(partes: BlobPart, tipo: string, nombre: string) {
  const url = URL.createObjectURL(new Blob([partes], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

let currentResult: ReconcileResult | null = null;
let runSeq = 0;
let activeRun = -1;
let runStartedAt = 0;
let busy = false;

type TabId = 'invoices' | 'payments' | 'alerts';
let activeTab: TabId = 'invoices';
let invoiceSortKey: InvoiceSortKey | null = null;
let invoiceSortDir: SortDir = 'asc';
let alertSortKey: AlertSortKey | null = null;
let alertSortDir: SortDir = 'asc';
let invoiceRenderLimit = MAX_RENDER_ROWS;
let paymentRenderLimit = MAX_RENDER_ROWS;
let alertRenderLimit = MAX_RENDER_ROWS;
const expandedInvoices = new Set<string>();

const nf = new Intl.NumberFormat('es-MX', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function moneyText(raw: string): string {
  const n = Number(raw);
  return Number.isFinite(n) ? `$${nf.format(n)}` : raw;
}

function setStatus(kind: 'idle' | 'busy' | 'done' | 'error', text: string) {
  statusBar.classList.remove('busy', 'done', 'error');
  if (kind !== 'idle') statusBar.classList.add(kind);
  statusText.textContent = text;
}

function setBusy(value: boolean, text?: string) {
  busy = value;
  progress.hidden = !value;
  resetBtn.disabled = value;
  exportBtn.disabled = value || !currentResult;
  exportJsonBtn.disabled = value || !currentResult;
  copySummaryBtn.disabled = value || !currentResult;
  resultsSection.setAttribute('aria-busy', String(value));
  if (value) {
    setStatus('busy', text ?? 'Procesando…');
    processTime.textContent = '';
    progressFill.style.width = '0%';
    progress.setAttribute('aria-valuenow', '0');
  }
}

function makeCell(text: string, className?: string): HTMLTableCellElement {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

const STATUS_HELP: Record<string, string> = {
  PAGADA: 'Factura pagada en su totalidad según los complementos del lote.',
  PARCIAL: 'Factura con pagos parciales; conserva saldo insoluto.',
  SIN_REP: 'No hay REP de esta factura en estos archivos (no es incumplimiento).',
  NO_PPD: 'Método de pago distinto de PPD; no requiere REP.',
  EXCEDIDA: 'Los pagos registrados exceden el total de la factura.',
  REVISAR: 'La factura tiene una o más alertas; abre su detalle para revisarlas.',
};
const SEVERITY_HELP: Record<string, string> = {
  error: 'Alerta que requiere corrección o revisión prioritaria.',
  warn: 'Aviso para revisar; puede ser una diferencia tolerada o informativa.',
  info: 'Alerta informativa.',
};

function statusHelp(status: string): string {
  return STATUS_HELP[status] ?? status;
}

function makeBadge(text: string, className: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = `badge ${className}`;
  span.textContent = text;
  return span;
}

function appendMoreRow(
  tbody: HTMLElement,
  colSpan: number,
  shownLen: number,
  totalLen: number,
  testId: string,
  noun: string,
  onMore: () => void,
) {
  const tr = document.createElement('tr');
  const td = document.createElement('td');
  td.colSpan = colSpan;
  td.className = 'empty';
  const span = document.createElement('span');
  span.textContent = `Mostrando ${shownLen} de ${totalLen} ${noun}. `;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-mini';
  btn.dataset.testid = testId;
  btn.textContent = `Mostrar ${Math.min(MAX_RENDER_ROWS, totalLen - shownLen)} más`;
  btn.addEventListener('click', () => {
    onMore();
    const next = document.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`);
    if (next) next.focus();
  });
  td.append(span, btn);
  tr.append(td);
  tbody.append(tr);
}

function demoEntries(): WorkerFileEntry[] {
  return Object.entries(fixtureModules)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, text]) => {
      const name = cleanFixtureName(path);
      const base = name.split('/').pop() || name;
      const file = new File([text], base, { type: 'application/xml' });
      return { name, file };
    });
}

function collectFromDataTransfer(dt: DataTransfer): {
  roots: FileSystemEntry[];
  loose: WorkerFileEntry[];
} {
  const roots: FileSystemEntry[] = [];
  const loose: WorkerFileEntry[] = [];
  const items = dt.items ? Array.from(dt.items) : [];
  for (const item of items) {
    if (item.kind !== 'file') continue;
    const anyItem = item as any;
    let entry: FileSystemEntry | null = null;
    if (typeof anyItem.webkitGetAsEntry === 'function') {
      try {
        entry = anyItem.webkitGetAsEntry();
      } catch {
        entry = null;
      }
    }
    if (entry) {
      roots.push(entry);
    } else {
      const f = item.getAsFile();
      if (f) loose.push({ name: f.name, file: f });
    }
  }
  if (roots.length === 0 && loose.length === 0 && dt.files) {
    for (const f of Array.from(dt.files)) {
      const rel = (f as any).webkitRelativePath;
      loose.push({ name: rel || f.name, file: f });
    }
  }
  return { roots, loose };
}

async function walkEntry(
  entry: FileSystemEntry,
  prefix: string,
  out: WorkerFileEntry[],
): Promise<void> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => fileEntry.file(resolve, reject));
    out.push({ name: prefix + entry.name, file });
    return;
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
        reader.readEntries(resolve, reject),
      );
      if (batch.length === 0) break;
      for (const child of batch) {
        await walkEntry(child, `${prefix}${entry.name}/`, out);
      }
    }
  }
}

async function entriesFromDrop(dt: DataTransfer): Promise<WorkerFileEntry[]> {
  // webkitGetAsEntry debe llamarse de forma síncrona durante el evento drop.
  const { roots, loose } = collectFromDataTransfer(dt);
  const out: WorkerFileEntry[] = [...loose];
  for (const root of roots) {
    await walkEntry(root, '', out);
  }
  return out;
}

/** Mensaje si la carga no trae CFDI ni una lista reconocible. */
let sinXml = '';

function startProcessing(entries: WorkerFileEntry[], originLabel: string) {
  const processable = entries.filter((e) => /\.(xml|zip)$/i.test(e.name));
  const listas = entries.filter((e) => /\.(csv|txt)$/i.test(e.name));
  if (entries.length === 0) {
    setStatus('error', 'No se encontraron archivos en la selección. Arrastra una carpeta, archivos XML o un ZIP.');
    return;
  }
  sinXml = `No se encontraron archivos .xml (${entries.length} archivo(s) recibidos) en ${originLabel}.`;
  if (processable.length === 0 && listas.length === 0) {
    setStatus('error', sinXml);
    return;
  }
  expandedInvoices.clear();
  const runId = ++runSeq;
  activeRun = runId;
  runStartedAt = performance.now();
  setBusy(
    true,
    processable.length > 0
      ? `Procesando ${processable.length} archivo(s) XML/ZIP de ${originLabel}…`
      : `Leyendo ${listas.length} archivo(s) de ${originLabel}…`,
  );
  enviar({ type: 'process', runId, entries });
}

worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
  const msg = ev.data;
  if (!msg || msg.runId !== activeRun) return;
  if (msg.type === 'progress') {
    const pct = msg.total > 0 ? Math.round((msg.processed / msg.total) * 100) : 0;
    progressFill.style.width = `${pct}%`;
    progress.setAttribute('aria-valuenow', String(pct));
    statusText.textContent = `Leyendo XML: ${msg.processed} / ${msg.total} (${pct}%)`;
    return;
  }
  if (msg.type === 'analisis') {
    revisor.actualizar(msg.analisis);
    return;
  }
  if (msg.type === 'excel') {
    revisor.setOcupado(false);
    descargar(
      msg.bytes as Uint8Array<ArrayBuffer>,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      `revision-cfdi-${nombreExcel.replace(/[^A-Z0-9Ñ&]/gi, '')}-${timestampForFile(new Date())}.xlsx`,
    );
    setStatus('done', 'Excel generado. Búscalo en tus descargas.');
    return;
  }
  if (msg.type === 'auxiliares') {
    setBusy(false);
    if (msg.reconocidos.length === 0) {
      setStatus('error', sinXml);
      return;
    }
    revisor.actualizar(msg.analisis, msg.listas);
    const l = msg.listas;
    const partes = [
      l.lista69B && `lista 69-B con ${l.lista69B.total} registros${l.lista69B.corte ? ` al ${l.lista69B.corte}` : ''}`,
      l.metadata > 0 && `metadata de ${l.metadata} comprobantes`,
    ].filter(Boolean);
    setStatus('done', `Cargada: ${partes.join(' y ')}.${revisor.hayLote ? ' Las alertas ya se actualizaron.' : ' Ahora arrastra los XML.'}`);
    return;
  }
  if (msg.type === 'error') {
    revisor.setOcupado(false);
    setBusy(false);
    setStatus('error', `Error al procesar: ${msg.message}`);
    return;
  }
  if (msg.type === 'result') {
    const elapsed = (performance.now() - runStartedAt) / 1000;
    currentResult = msg.result;
    try {
      setBusy(false);
      exportBtn.disabled = false;
      exportJsonBtn.disabled = false;
      renderResult(msg.result, elapsed);
      const s = msg.result;
      const rv = msg.revision;
      const urgentes = rv.analisis.clientes.reduce(
        (n, c) => n + c.alertas.filter((x) => x.gravedad === 'alta').length,
        0,
      );
      mensajes = {
        revisor: `Listo: ${rv.cfdis.length} CFDI leídos en ${elapsed.toFixed(2)} s · ${rv.analisis.clientes.length} cliente(s) · ${urgentes} alerta(s) por atender primero${
          rv.problemas.length > 0 ? ` · ATENCIÓN: ${rv.problemas.length} archivo(s) no entraron` : ''
        }`,
        rep: `Listo: ${s.summary.facturasTotal} factura(s), ${s.summary.pagosDocs} REP, ${s.summary.alertasTotal} alerta(s) · ${s.filesProcessed} XML procesados en ${elapsed.toFixed(2)} s${
          s.summary.fileErrors > 0
            ? ` · ATENCIÓN: ${s.summary.fileErrors} archivo(s) no entraron a la conciliación (ver Alertas)`
            : ''
        }`,
      };
      setStatus('done', mensajes[vista]);
      revisor.mostrar(rv);
      processTime.textContent = `Motor: ${(msg.result.elapsedMs / 1000).toFixed(2)} s · Lectura: ${(msg.readMs / 1000).toFixed(2)} s · ${s.filesIgnored} archivo(s) no XML ignorados`;
    } catch (err: any) {
      setBusy(false);
      setStatus('error', `No se pudieron mostrar los resultados: ${err?.message ?? 'error'}`);
    }
  }
};

worker.onerror = (ev) => {
  setBusy(false);
  setStatus('error', `Error del Web Worker: ${ev.message || 'desconocido'}`);
};

// ---------- Eventos de entrada ----------
dropzone.addEventListener('click', (ev) => {
  const target = ev.target as HTMLElement;
  if (target.closest('button')) return;
  fileInput.click();
});

dropzone.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' || ev.key === ' ') {
    if ((ev.target as HTMLElement).closest('button')) return;
    ev.preventDefault();
    fileInput.click();
  }
});

$('pick-files').addEventListener('click', (ev) => {
  ev.stopPropagation();
  fileInput.click();
});

$('pick-folder').addEventListener('click', (ev) => {
  ev.stopPropagation();
  folderInput.click();
});

fileInput.addEventListener('change', () => {
  const files = fileInput.files;
  if (!files || files.length === 0) return;
  const entries: WorkerFileEntry[] = Array.from(files).map((f) => ({
    name: f.name,
    file: f,
  }));
  startProcessing(entries, 'archivos seleccionados');
  fileInput.value = '';
});

folderInput.addEventListener('change', () => {
  const files = folderInput.files;
  if (!files || files.length === 0) return;
  const entries: WorkerFileEntry[] = Array.from(files).map((f) => ({
    name: (f as any).webkitRelativePath || f.name,
    file: f,
  }));
  startProcessing(entries, 'carpeta seleccionada');
  folderInput.value = '';
});

$('demo-btn').addEventListener('click', (ev) => {
  ev.stopPropagation();
  const entries = demoEntries();
  if (entries.length === 0) {
    setStatus('error', 'No hay fixtures de demo incluidos en esta compilación.');
    return;
  }
  startProcessing(entries, 'demo sintética');
});

$('demo-revisor-btn').addEventListener('click', (ev) => {
  ev.stopPropagation();
  startProcessing(
    archivosDemo().map(({ nombre, texto }) => ({ name: nombre, file: new File([texto], nombre.split('/').pop()!) })),
    'demo ficticia',
  );
});

$('demo-zip-btn').addEventListener('click', (ev) => {
  ev.stopPropagation();
  const bytes = buildDemoZip(fixtureModules);
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const blob = new Blob([buffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = DEMO_ZIP_FILENAME;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
});

let dragDepth = 0;
dropzone.addEventListener('dragenter', (ev) => {
  ev.preventDefault();
  dragDepth += 1;
  dropzone.classList.add('dragover');
});
dropzone.addEventListener('dragover', (ev) => {
  ev.preventDefault();
  if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
});
dropzone.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropzone.classList.remove('dragover');
});
dropzone.addEventListener('drop', async (ev) => {
  ev.preventDefault();
  dragDepth = 0;
  dropzone.classList.remove('dragover');
  if (!ev.dataTransfer) return;
  const dt = ev.dataTransfer;
  // Recolectar sincrónicamente antes de que el DataTransfer se invalide.
  const { roots, loose } = collectFromDataTransfer(dt);
  const entries: WorkerFileEntry[] = [...loose];
  try {
    for (const root of roots) {
      await walkEntry(root, '', entries);
    }
  } catch (err: any) {
    setStatus('error', `No se pudo leer la carpeta arrastrada: ${err?.message ?? 'error'}`);
    return;
  }
  startProcessing(entries, 'archivos arrastrados');
});

// Prevenir que el navegador abra el XML si se suelta fuera de la zona.
window.addEventListener('dragover', (ev) => ev.preventDefault());
window.addEventListener('drop', (ev) => ev.preventDefault());

// ---------- Render ----------
function statCard(label: string, value: string, raw?: string, hint?: string, cls = ''): HTMLElement {
  const div = document.createElement('div');
  div.className = `stat ${cls}`.trim();
  const l = document.createElement('div');
  l.className = 'label';
  l.textContent = label;
  const v = document.createElement('div');
  v.className = 'value';
  v.textContent = value;
  if (raw !== undefined) v.dataset.raw = raw;
  div.append(l, v);
  if (hint) {
    const h = document.createElement('div');
    h.className = 'hint';
    h.textContent = hint;
    div.append(h);
  }
  return div;
}

function renderResult(result: ReconcileResult, elapsedSec: number) {
  resultsSection.hidden = false;
  invoiceRenderLimit = MAX_RENDER_ROWS;
  paymentRenderLimit = MAX_RENDER_ROWS;
  alertRenderLimit = MAX_RENDER_ROWS;
  const s = result.summary;

  summaryGrid.replaceChildren(
    statCard(
      'Facturas',
      String(s.facturasTotal),
      String(s.facturasTotal),
      `${s.facturasMxn} MXN · ${s.facturasMonedaExtranjera} moneda extranjera`,
    ),
    statCard('Facturado (MXN)', moneyText(s.facturadoMxn), s.facturadoMxn, 'Solo facturas en MXN'),
    statCard('Pagado (MXN)', moneyText(s.pagadoMxn), s.pagadoMxn, 'Aplicado por REP', 'ok'),
    statCard(
      'Saldo insoluto (MXN)',
      moneyText(s.saldoMxn),
      s.saldoMxn,
      'Total − pagado',
      Number(s.saldoMxn) > 0 ? 'warn' : '',
    ),
    statCard(
      'Alertas',
      String(s.alertasTotal),
      String(s.alertasTotal),
      `${s.errores} error(es) · ${s.avisos} aviso(s)`,
      s.errores > 0 ? 'err' : s.avisos > 0 ? 'warn' : '',
    ),
    statCard(
      'Complementos de pago',
      String(s.pagosDocs),
      String(s.pagosDocs),
      `${s.pagosNodos} nodo(s) Pago · ${result.orphans.length} UUID huérfano(s)`,
    ),
    statCard(
      'Moneda extranjera',
      String(s.facturasMonedaExtranjera),
      String(s.facturasMonedaExtranjera),
      'Fuera de los totales MXN',
      s.facturasMonedaExtranjera > 0 ? 'info' : '',
    ),
    statCard(
      'Notas de crédito (egresos)',
      String(result.egresos.length),
      String(result.egresos.length),
      `${result.egresos.filter((e) => e.relatedUuids.length > 0).length} con relación · ${
        result.egresos.filter((e) => e.relatedUuids.length === 0).length
      } sin relación`,
    ),
  );

  populateInvoiceRfcOptions(result);

  statusPills.replaceChildren(
    ...STATUS_ORDER.map((status) => {
      const pill = document.createElement('span');
      pill.className = 'pill';
      pill.dataset.status = status;
      pill.textContent = `${STATUS_LABEL[status]} (${status}): ${s.statusCounts[status]}`;
      return pill;
    }),
    (() => {
      const pill = document.createElement('span');
      pill.className = 'pill';
      pill.textContent = `Procesado en ${elapsedSec.toFixed(2)} s`;
      return pill;
    })(),
  );

  if (s.facturasMonedaExtranjera > 0) {
    foreignNotice.hidden = false;
    foreignNotice.textContent = `Hay ${s.facturasMonedaExtranjera} factura(s) en moneda extranjera. Sus montos se muestran por factura, pero los totales MXN solo suman facturas en MXN para no mezclar monedas.`;
  } else {
    foreignNotice.hidden = true;
  }

  $('count-invoices').textContent = String(result.invoices.length);
  $('count-payments').textContent = String(result.payments.length);
  $('count-alerts').textContent = String(result.alerts.length);
  $('print-title-invoices').textContent = `1. Facturas del lote (${result.invoices.length})`;
  $('print-title-payments').textContent = `2. Pagos y documentos relacionados (${result.payments.length} REP · ${result.summary.pagosNodos} pagos)`;
  $('print-title-alerts').textContent = `3. Alertas de conciliación (${result.alerts.length})`;

  renderInvoices();
  renderPayments();
  renderAlerts();
  renderActiveTab();
}

function renderActiveTab() {
  const map: Record<TabId, { tab: string; panel: string }> = {
    invoices: { tab: 'tab-invoices', panel: 'panel-invoices' },
    payments: { tab: 'tab-payments', panel: 'panel-payments' },
    alerts: { tab: 'tab-alerts', panel: 'panel-alerts' },
  };
  for (const key of Object.keys(map) as TabId[]) {
    const isActive = key === activeTab;
    const tab = $(map[key].tab);
    tab.setAttribute('aria-selected', String(isActive));
    tab.tabIndex = isActive ? 0 : -1;
    $(map[key].panel).hidden = !isActive;
  }
}

for (const tabId of ['invoices', 'payments', 'alerts'] as TabId[]) {
  $(`tab-${tabId}`).addEventListener('click', () => {
    activeTab = tabId;
    renderActiveTab();
  });
}

const tabsEl = document.querySelector('.tabs')!;
tabsEl.addEventListener('keydown', (ev) => {
  const e = ev as KeyboardEvent;
  const order: TabId[] = ['invoices', 'payments', 'alerts'];
  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const idx = order.indexOf(activeTab);
  let next: TabId;
  if (e.key === 'Home') next = order[0];
  else if (e.key === 'End') next = order[order.length - 1];
  else next = order[(idx + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
  activeTab = next;
  renderActiveTab();
  $(`tab-${next}`).focus();
});

function openInvoiceDetail(uuid: string) {
  activeTab = 'invoices';
  renderActiveTab();
  ($('invoice-search') as HTMLInputElement).value = uuid;
  ($('invoice-status') as HTMLSelectElement).value = '';
  ($('invoice-currency') as HTMLSelectElement).value = '';
  ($('invoice-alerts') as HTMLSelectElement).value = '';
  ($('invoice-rfc') as HTMLSelectElement).value = '';
  ($('invoice-from') as HTMLInputElement).value = '';
  ($('invoice-to') as HTMLInputElement).value = '';
  invoiceSortKey = null;
  invoiceSortDir = 'asc';
  invoiceRenderLimit = MAX_RENDER_ROWS;
  expandedInvoices.clear();
  expandedInvoices.add(uuid);
  renderInvoices(uuid);
}

function toggleInvoiceDetail(uuid: string) {
  if (expandedInvoices.has(uuid)) expandedInvoices.delete(uuid);
  else expandedInvoices.add(uuid);
  renderInvoices(uuid);
}

function buildInvoiceDetailRow(result: ReconcileResult, inv: InvoiceResult): HTMLTableRowElement {
  const details = getInvoiceDetails(result, inv.uuid);
  const tr = document.createElement('tr');
  tr.className = 'detail-row';
  tr.dataset.testid = 'invoice-detail';
  tr.dataset.uuid = inv.uuid;
  const td = document.createElement('td');
  td.colSpan = 14;
  const wrap = document.createElement('div');
  wrap.className = 'invoice-detail';

  const pagosTitle = document.createElement('h4');
  pagosTitle.textContent = `Pagos aplicados (${details.pagos.length})`;
  wrap.append(pagosTitle);
  if (details.pagos.length === 0) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'Sin pagos aplicados en estos archivos.';
    wrap.append(p);
  } else {
    const table = document.createElement('table');
    table.className = 'data detail-table';
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    for (const label of [
      'Archivo REP',
      'Fecha pago',
      'Parc.',
      'Moneda',
      'Saldo ant.',
      'Imp. pagado',
      'Insoluto',
      'Monto pago',
    ]) {
      const th = document.createElement('th');
      th.scope = 'col';
      if (['Parc.', 'Saldo ant.', 'Imp. pagado', 'Insoluto', 'Monto pago'].includes(label)) {
        th.className = 'num';
      }
      th.textContent = label;
      hr.append(th);
    }
    thead.append(hr);
    const tbody = document.createElement('tbody');
    for (const p of details.pagos) {
      const row = document.createElement('tr');
      row.append(
        makeCell(p.file, 'mono'),
        makeCell(p.fechaPago.slice(0, 10)),
        makeCell(String(p.numParcialidad), 'num'),
        makeCell(p.monedaDR),
        makeCell(`$${nf.format(Number(p.saldoAnt))}`, 'num'),
        makeCell(`$${nf.format(Number(p.pagado))}`, 'num'),
        makeCell(`$${nf.format(Number(p.insoluto))}`, 'num'),
        makeCell(`$${nf.format(Number(p.montoPago))}`, 'num'),
      );
      tbody.append(row);
    }
    table.append(thead, tbody);
    wrap.append(table);
  }

  const alertTitle = document.createElement('h4');
  alertTitle.textContent = `Alertas de la factura (${details.alerts.length})`;
  wrap.append(alertTitle);
  if (details.alerts.length === 0) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'Sin alertas para esta factura.';
    wrap.append(p);
  } else {
    const ul = document.createElement('ul');
    ul.className = 'detail-alerts';
    for (const a of details.alerts) {
      const li = document.createElement('li');
      const code = document.createElement('span');
      code.className = `badge sev-${a.severity}`;
      code.textContent = a.code;
      li.append(code, document.createTextNode(` ${a.message} (archivo: ${a.file})`));
      ul.append(li);
    }
    wrap.append(ul);
  }
  if (details.notasCredito.length > 0) {
    const ncTitle = document.createElement('h4');
    ncTitle.textContent = `Notas de crédito relacionadas (${details.notasCredito.length})`;
    wrap.append(ncTitle);
    const table = document.createElement('table');
    table.className = 'data detail-table';
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    for (const label of ['Serie-Folio', 'Fecha', 'Total', 'Moneda', 'UUID']) {
      const th = document.createElement('th');
      th.scope = 'col';
      if (label === 'Total') th.className = 'num';
      th.textContent = label;
      hr.append(th);
    }
    thead.append(hr);
    const tbody = document.createElement('tbody');
    for (const nc of details.notasCredito) {
      const row = document.createElement('tr');
      row.append(
        makeCell(`${nc.serie}-${nc.folio}`),
        makeCell(nc.fecha.slice(0, 10)),
        makeCell(`$${nf.format(Number(nc.total))}`, 'num'),
        makeCell(nc.moneda),
        makeCell(nc.uuid, 'mono uuid'),
      );
      tbody.append(row);
    }
    table.append(thead, tbody);
    wrap.append(table);
    const nc = document.createElement('p');
    nc.className = 'notice';
    nc.textContent =
      'Revisa si la nota de crédito disminuye el saldo de la factura; el motor no lo ajusta automáticamente.';
    wrap.append(nc);
  }
  td.append(wrap);
  tr.append(td);
  return tr;
}

function updateSortHeaders() {
  document.querySelectorAll<HTMLButtonElement>('button[data-sort]').forEach((btn) => {
    const key = btn.dataset.sort ?? '';
    const th = btn.closest('th');
    if (!th) return;
    const active = invoiceSortKey === key;
    th.setAttribute(
      'aria-sort',
      active ? (invoiceSortDir === 'asc' ? 'ascending' : 'descending') : 'none',
    );
    const icon = btn.querySelector('.sort-icon');
    if (icon) {
      icon.textContent = active ? (invoiceSortDir === 'asc' ? '↑' : '↓') : '↕';
    }
  });
}

function populateInvoiceRfcOptions(result: ReconcileResult) {
  const sel = $('invoice-rfc') as HTMLSelectElement;
  const current = sel.value;
  const rfcs = new Set<string>();
  for (const inv of result.invoices) {
    if (inv.emisorRfc) rfcs.add(inv.emisorRfc);
    if (inv.receptorRfc) rfcs.add(inv.receptorRfc);
  }
  const sorted = [...rfcs].sort((a, b) => a.localeCompare(b, 'es'));
  const frag = document.createDocumentFragment();
  const all = document.createElement('option');
  all.value = '';
  all.textContent = 'Todos';
  frag.append(all);
  for (const rfc of sorted) {
    const opt = document.createElement('option');
    opt.value = rfc;
    opt.textContent = rfc;
    frag.append(opt);
  }
  sel.replaceChildren(frag);
  sel.value = sorted.includes(current) ? current : '';
}

function renderInvoices(focusUuid?: string) {
  const tbody = $('invoices-body');
  const result = currentResult;
  if (!result) return;
  const q = ($('invoice-search') as HTMLInputElement).value;
  const status = ($('invoice-status') as HTMLSelectElement).value;
  const currency = ($('invoice-currency') as HTMLSelectElement).value;
  const alerts = ($('invoice-alerts') as HTMLSelectElement).value;
  const rfc = ($('invoice-rfc') as HTMLSelectElement).value;
  const from = ($('invoice-from') as HTMLInputElement).value;
  const to = ($('invoice-to') as HTMLInputElement).value;
  const filtered = result.invoices.filter((inv) =>
    invoiceMatches(inv, { query: q, status, currency, alerts, rfc, from, to }),
  );
  const sorted = sortInvoices(filtered, invoiceSortKey, invoiceSortDir);
  const shown = sorted.slice(0, invoiceRenderLimit);
  const frag = document.createDocumentFragment();
  for (const inv of shown) {
    const tr = document.createElement('tr');
    tr.dataset.testid = 'invoice-row';
    tr.dataset.uuid = inv.uuid;
    tr.dataset.status = inv.status;
    const tdStatus = document.createElement('td');
    const badgeStatus = makeBadge(inv.status, inv.status);
    badgeStatus.title = statusHelp(inv.status);
    tdStatus.append(badgeStatus);
    tr.append(tdStatus);
    tr.append(makeCell(inv.uuid, 'mono uuid'));
    tr.append(makeCell(`${inv.serie}-${inv.folio}`));
    tr.append(makeCell(inv.fecha.slice(0, 10)));
    tr.append(makeCell(inv.emisorRfc, 'mono'));
    tr.append(makeCell(inv.receptorRfc, 'mono'));
    tr.append(makeCell(inv.moneda));
    const tdTotal = makeCell(`$${nf.format(Number(inv.total))}`, 'num');
    tdTotal.dataset.raw = inv.total;
    const tdPagado = makeCell(`$${nf.format(Number(inv.pagado))}`, 'num');
    tdPagado.dataset.raw = inv.pagado;
    const tdSaldo = makeCell(`$${nf.format(Number(inv.saldo))}`, 'num');
    tdSaldo.dataset.raw = inv.saldo;
    tr.append(tdTotal, tdPagado, tdSaldo);
    tr.append(makeCell(String(inv.parcialidades), 'num'));
    const tdAlerts = makeCell(inv.alertCodes.join(', ') || '—');
    if (inv.alertCodes.length > 0) tdAlerts.className = 'mono';
    tr.append(tdAlerts);
    tr.append(makeCell(inv.file, 'mono'));
    const expanded = expandedInvoices.has(inv.uuid);
    const tdToggle = document.createElement('td');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-mini';
    btn.textContent = expanded ? 'Ocultar' : 'Ver';
    btn.dataset.testid = 'invoice-toggle';
    btn.dataset.uuid = inv.uuid;
    btn.setAttribute('aria-expanded', String(expanded));
    btn.setAttribute('aria-label', `${expanded ? 'Ocultar' : 'Ver'} detalle de la factura ${inv.uuid}`);
    btn.addEventListener('click', () => toggleInvoiceDetail(inv.uuid));
    tdToggle.append(btn);
    tr.append(tdToggle);
    frag.append(tr);
    if (expanded) frag.append(buildInvoiceDetailRow(result, inv));
  }
  tbody.replaceChildren(frag);
  if (filtered.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 14;
    td.className = 'empty';
    td.textContent = 'No hay facturas que coincidan con los filtros.';
    tr.append(td);
    tbody.append(tr);
  } else if (filtered.length > shown.length) {
    appendMoreRow(tbody, 14, shown.length, filtered.length, 'invoice-more', 'facturas', () => {
      invoiceRenderLimit += MAX_RENDER_ROWS;
      renderInvoices();
    });
  }
  const countEl = $('invoice-count');
  countEl.textContent =
    filtered.length === result.invoices.length
      ? `${filtered.length} factura(s)`
      : `${filtered.length} de ${result.invoices.length} factura(s)`;
  if (shown.length < filtered.length) {
    countEl.textContent += ` · mostrando ${shown.length}`;
  }
  if (focusUuid) {
    const buttons = tbody.querySelectorAll<HTMLButtonElement>('[data-testid="invoice-toggle"]');
    for (const b of buttons) {
      if (b.dataset.uuid === focusUuid) {
        b.focus();
        break;
      }
    }
  }
  invoiceClearBtn.disabled = !(
    ($('invoice-search') as HTMLInputElement).value ||
    ($('invoice-status') as HTMLSelectElement).value ||
    ($('invoice-currency') as HTMLSelectElement).value ||
    ($('invoice-alerts') as HTMLSelectElement).value ||
    ($('invoice-rfc') as HTMLSelectElement).value ||
    ($('invoice-from') as HTMLInputElement).value ||
    ($('invoice-to') as HTMLInputElement).value ||
    invoiceSortKey !== null
  );
  updateSortHeaders();
}

document.querySelectorAll<HTMLButtonElement>('button[data-sort]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.sort ?? '';
    if (!isInvoiceSortKey(key)) return;
    if (invoiceSortKey === key) {
      invoiceSortDir = invoiceSortDir === 'asc' ? 'desc' : 'asc';
    } else {
      invoiceSortKey = key;
      invoiceSortDir = 'asc';
    }
    renderInvoices();
  });
});

($('invoice-search') as HTMLInputElement).addEventListener('input', () => renderInvoices());
($('invoice-search') as HTMLInputElement).addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    const input = ev.currentTarget as HTMLInputElement;
    if (input.value) {
      input.value = '';
      renderInvoices();
      ev.preventDefault();
    }
  }
});
($('payment-search') as HTMLInputElement).addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    const input = ev.currentTarget as HTMLInputElement;
    if (input.value) {
      input.value = '';
      renderPayments();
      ev.preventDefault();
    }
  }
});
($('alert-search') as HTMLInputElement).addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    const input = ev.currentTarget as HTMLInputElement;
    if (input.value) {
      input.value = '';
      renderAlerts();
      ev.preventDefault();
    }
  }
});
document.addEventListener('keydown', (ev) => {
  const target = ev.target as HTMLElement | null;
  const editable =
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable);
  if (ev.key === '/' && !editable && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    if (currentResult && !busy && vista === 'rep') {
      ev.preventDefault();
      activeTab = 'invoices';
      renderActiveTab();
      ($('invoice-search') as HTMLInputElement).focus();
    }
  }
});
($('invoice-status') as HTMLSelectElement).addEventListener('change', () => renderInvoices());
($('invoice-currency') as HTMLSelectElement).addEventListener('change', () => renderInvoices());
($('invoice-alerts') as HTMLSelectElement).addEventListener('change', () => renderInvoices());
($('invoice-rfc') as HTMLSelectElement).addEventListener('change', () => renderInvoices());
($('invoice-from') as HTMLInputElement).addEventListener('change', () => renderInvoices());
($('invoice-to') as HTMLInputElement).addEventListener('change', () => renderInvoices());

function renderPayments() {
  const result = currentResult;
  if (!result) return;
  const allRows = flattenPagos(result);
  const knownInvoices = new Set(result.invoices.map((i) => i.uuid));
  const sortRaw = ($('payment-sort') as HTMLSelectElement).value;
  let sortKey: PagosSortKey | null = null;
  let sortDir: SortDir = 'asc';
  if (sortRaw) {
    const [k, d] = sortRaw.split(':');
    if (isPagosSortKey(k)) {
      sortKey = k;
      sortDir = d === 'desc' ? 'desc' : 'asc';
    }
  }
  const rows = filterAndSortPagos(allRows, {
    query: ($('payment-search') as HTMLInputElement).value,
    moneda: ($('payment-currency') as HTMLSelectElement).value,
    alertas: ($('payment-alerts') as HTMLSelectElement).value,
    from: ($('payment-from') as HTMLInputElement).value,
    to: ($('payment-to') as HTMLInputElement).value,
    sortKey,
    sortDir,
  });
  const shown = rows.slice(0, paymentRenderLimit);
  const frag = document.createDocumentFragment();
  for (const r of shown) {
    const tr = document.createElement('tr');
    tr.dataset.testid = 'payment-row';
    tr.dataset.monedaDR = r.monedaDR;
    tr.dataset.fecha = r.fechaPago;
    tr.dataset.monto = r.montoPago;
    tr.dataset.pagado = r.pagado;
    tr.dataset.repAlerts = r.alertCodes.length > 0 ? '1' : '0';
    if (r.alertCodes.length > 0) tr.title = `Alertas REP: ${r.alertCodes.join(', ')}`;
    const tdFactura = document.createElement('td');
    if (knownInvoices.has(r.facturaUuid)) {
      tdFactura.className = 'uuid';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'link-btn mono';
      btn.dataset.testid = 'payment-open-invoice';
      btn.dataset.uuid = r.facturaUuid;
      btn.textContent = r.facturaUuid;
      btn.title = 'Abrir el detalle de esta factura en la pestaña Facturas';
      btn.addEventListener('click', () => openInvoiceDetail(r.facturaUuid));
      tdFactura.append(btn);
    } else {
      tdFactura.className = 'mono uuid';
      tdFactura.textContent = r.facturaUuid;
    }
    tr.append(
      makeCell(r.file, 'mono'),
      makeCell(r.payUuid, 'mono uuid'),
      makeCell(r.fechaPago.slice(0, 10)),
      tdFactura,
      makeCell(r.folio),
      makeCell(r.monedaDR),
      makeCell(String(r.parcialidad), 'num'),
    );
    const saldoAnt = makeCell(`$${nf.format(Number(r.saldoAnt))}`, 'num');
    saldoAnt.dataset.raw = r.saldoAnt;
    const pagado = makeCell(`$${nf.format(Number(r.pagado))}`, 'num');
    pagado.dataset.raw = r.pagado;
    const insoluto = makeCell(`$${nf.format(Number(r.insoluto))}`, 'num');
    insoluto.dataset.raw = r.insoluto;
    const monto = makeCell(`$${nf.format(Number(r.montoPago))}`, 'num');
    monto.dataset.raw = r.montoPago;
    tr.append(saldoAnt, pagado, insoluto, monto);
    const tdAlertas = makeCell(r.alertCodes.join(', ') || '—', r.alertCodes.length ? 'mono' : 'muted');
    tdAlertas.dataset.testid = 'payment-alerts-cell';
    tr.append(tdAlertas);
    frag.append(tr);
  }
  const tbody = $('payments-body');
  tbody.replaceChildren(frag);
  if (rows.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 12;
    td.className = 'empty';
    td.textContent =
      result.payments.length === 0
        ? 'No se encontraron complementos de pago (REP) en el lote.'
        : 'No hay pagos que coincidan con los filtros.';
    tr.append(td);
    tbody.append(tr);
  } else if (rows.length > shown.length) {
    appendMoreRow(tbody, 12, shown.length, rows.length, 'payment-more', 'documentos relacionados', () => {
      paymentRenderLimit += MAX_RENDER_ROWS;
      renderPayments();
    });
  }
  const countEl = $('payment-count');
  const totalRows = allRows.length;
  countEl.textContent =
    rows.length === totalRows
      ? `${rows.length} documento(s) relacionado(s) en ${result.summary.pagosNodos} pago(s)`
      : `${rows.length} de ${totalRows} documento(s) relacionado(s) en ${result.summary.pagosNodos} pago(s)`;
  if (shown.length < rows.length) countEl.textContent += ` · mostrando ${shown.length}`;
  paymentClearBtn.disabled = !(
    ($('payment-search') as HTMLInputElement).value ||
    ($('payment-currency') as HTMLSelectElement).value ||
    ($('payment-alerts') as HTMLSelectElement).value ||
    ($('payment-from') as HTMLInputElement).value ||
    ($('payment-to') as HTMLInputElement).value ||
    sortKey !== null ||
    ($('payment-sort') as HTMLSelectElement).value !== ''
  );
}

($('payment-search') as HTMLInputElement).addEventListener('input', () => renderPayments());
($('payment-currency') as HTMLSelectElement).addEventListener('change', () => renderPayments());
($('payment-alerts') as HTMLSelectElement).addEventListener('change', () => renderPayments());
($('payment-sort') as HTMLSelectElement).addEventListener('change', () => renderPayments());
($('payment-from') as HTMLInputElement).addEventListener('change', () => renderPayments());
($('payment-to') as HTMLInputElement).addEventListener('change', () => renderPayments());

function alertMatches(a: Alert, q: string, rule: string, severity: string): boolean {
  if (rule && a.ruleId !== rule) return false;
  if (severity && a.severity !== severity) return false;
  if (q) {
    const hay = [a.ruleId, a.code, a.severity, a.file, a.uuid ?? '', ...(a.invoiceUuids ?? []), a.message]
      .join(' ')
      .toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

function renderRuleSummary() {
  const container = $('rule-summary');
  const result = currentResult;
  if (!result) {
    container.replaceChildren();
    return;
  }
  const summary = summarizeAlertsByRule(result.alerts);
  const currentRule = ($('alert-rule') as HTMLSelectElement).value;
  const frag = document.createDocumentFragment();
  for (const r of summary) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = [
      'rule-chip',
      currentRule === r.ruleId ? 'active' : '',
      r.total === 0 ? 'zero' : '',
      r.errors > 0 ? 'has-errors' : r.warns > 0 ? 'has-warns' : '',
    ]
      .filter(Boolean)
      .join(' ');
    btn.dataset.testid = 'rule-chip';
    btn.dataset.rule = r.ruleId;
    btn.setAttribute('aria-pressed', String(currentRule === r.ruleId));
    btn.title = `${r.ruleId} — ${r.title}`;
    const id = document.createElement('strong');
    id.textContent = r.ruleId;
    const count = document.createElement('span');
    count.className = 'rule-count';
    count.textContent = String(r.total);
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = ` — ${r.title}: ${r.errors} error(es), ${r.warns} aviso(s). ${
      currentRule === r.ruleId ? 'Quitar filtro' : 'Filtrar alertas'
    }`;
    btn.append(id, count, sr);
    btn.addEventListener('click', () => {
      const select = $('alert-rule') as HTMLSelectElement;
      select.value = select.value === r.ruleId ? '' : r.ruleId;
      renderAlerts();
      // renderRuleSummary reconstruye los chips; conservar el foco en el chip pulsado.
      const again = container.querySelector<HTMLButtonElement>(
        `[data-testid="rule-chip"][data-rule="${r.ruleId}"]`,
      );
      if (again) again.focus();
    });
    frag.append(btn);
  }
  container.replaceChildren(frag);
}

function updateAlertSortHeaders() {
  document.querySelectorAll<HTMLButtonElement>('button[data-alert-sort]').forEach((btn) => {
    const key = btn.dataset.alertSort ?? '';
    const th = btn.closest('th');
    if (!th) return;
    const active = alertSortKey === key;
    th.setAttribute(
      'aria-sort',
      active ? (alertSortDir === 'asc' ? 'ascending' : 'descending') : 'none',
    );
    const icon = btn.querySelector('.sort-icon');
    if (icon) icon.textContent = active ? (alertSortDir === 'asc' ? '↑' : '↓') : '↕';
  });
}

function renderAlerts() {
  const result = currentResult;
  if (!result) return;
  const q = ($('alert-search') as HTMLInputElement).value.trim().toLowerCase();
  const rule = ($('alert-rule') as HTMLSelectElement).value;
  const severity = ($('alert-severity') as HTMLSelectElement).value;
  const filtered = result.alerts.filter((a) => alertMatches(a, q, rule, severity));
  const sorted = sortAlerts(filtered, alertSortKey, alertSortDir);
  const shown = sorted.slice(0, alertRenderLimit);
  const frag = document.createDocumentFragment();
  for (const a of shown) {
    const tr = document.createElement('tr');
    tr.dataset.testid = 'alert-row';
    tr.dataset.rule = a.ruleId;
    tr.dataset.severity = a.severity;
    tr.dataset.file = a.file;
    tr.append(makeCell(a.ruleId, 'mono'));
    tr.append(makeCell(a.code, 'mono'));
    const tdSev = document.createElement('td');
    const sevBadge = makeBadge(a.severity, `sev-${a.severity}`);
    sevBadge.title = SEVERITY_HELP[a.severity] ?? a.severity;
    tdSev.append(sevBadge);
    tr.append(tdSev);
    tr.append(makeCell(a.file, 'mono'));
    const knownInvoices = new Set(result.invoices.map((i) => i.uuid));
    const targetUuid =
      (a.invoiceUuids ?? []).find((u) => knownInvoices.has(u)) ??
      (a.uuid && knownInvoices.has(a.uuid) ? a.uuid : null);
    const tdUuid = document.createElement('td');
    if (targetUuid) {
      tdUuid.className = 'uuid';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'link-btn mono';
      btn.dataset.testid = 'alert-open-invoice';
      btn.dataset.uuid = targetUuid;
      btn.textContent = targetUuid;
      btn.title = 'Abrir el detalle de esta factura en la pestaña Facturas';
      btn.addEventListener('click', () => openInvoiceDetail(targetUuid));
      tdUuid.append(btn);
    } else {
      tdUuid.className = 'mono uuid';
      tdUuid.textContent = [a.uuid ?? '', ...(a.invoiceUuids ?? [])].filter(Boolean).join(' · ') || '—';
    }
    tr.append(tdUuid);
    tr.append(makeCell(a.message));
    frag.append(tr);
  }
  const tbody = $('alerts-body');
  tbody.replaceChildren(frag);
  if (filtered.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.className = 'empty';
    td.textContent =
      result.alerts.length === 0
        ? 'Sin alertas en estos archivos. No confirma cancelaciones, sellos ni que el lote esté completo: eso se revisa en el SAT.'
        : 'No hay alertas que coincidan con los filtros.';
    tr.append(td);
    tbody.append(tr);
  } else if (filtered.length > shown.length) {
    appendMoreRow(tbody, 6, shown.length, filtered.length, 'alert-more', 'alertas', () => {
      alertRenderLimit += MAX_RENDER_ROWS;
      renderAlerts();
    });
  }
  const countEl = $('alert-count');
  countEl.textContent =
    filtered.length === result.alerts.length
      ? `${filtered.length} alerta(s)`
      : `${filtered.length} de ${result.alerts.length} alerta(s)`;
  if (shown.length < filtered.length) countEl.textContent += ` · mostrando ${shown.length}`;
  alertClearBtn.disabled = !(
    ($('alert-search') as HTMLInputElement).value ||
    ($('alert-rule') as HTMLSelectElement).value ||
    ($('alert-severity') as HTMLSelectElement).value ||
    alertSortKey !== null
  );
  renderRuleSummary();
  updateAlertSortHeaders();
}

document.querySelectorAll<HTMLButtonElement>('button[data-alert-sort]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.alertSort ?? '';
    if (!isAlertSortKey(key)) return;
    if (alertSortKey === key) {
      alertSortDir = alertSortDir === 'asc' ? 'desc' : 'asc';
    } else {
      alertSortKey = key;
      alertSortDir = 'asc';
    }
    renderAlerts();
  });
});

($('alert-search') as HTMLInputElement).addEventListener('input', renderAlerts);
($('alert-rule') as HTMLSelectElement).addEventListener('change', renderAlerts);
($('alert-severity') as HTMLSelectElement).addEventListener('change', renderAlerts);

// ---------- Exportación ----------
function timestampForFile(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
}

let exporting = false;
exportBtn.addEventListener('click', async () => {
  if (!currentResult || exporting) return;
  exporting = true;
  exportBtn.disabled = true;
  const previousText = exportBtn.textContent;
  exportBtn.textContent = 'Generando Excel…';
  try {
    const bytes = await exportWorkbookBuffer(currentResult);
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rep-check-conciliacion-${timestampForFile(new Date())}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setStatus(
      'done',
      statusText.textContent || 'Excel generado.',
    );
  } catch (err: any) {
    setStatus('error', `No se pudo generar el Excel: ${err?.message ?? 'error'}`);
  } finally {
    exporting = false;
    exportBtn.textContent = previousText || 'Exportar Excel (.xlsx)';
    exportBtn.disabled = !currentResult || busy;
  }
});

let exportingJson = false;
exportJsonBtn.addEventListener('click', () => {
  if (!currentResult || exportingJson) return;
  exportingJson = true;
  exportJsonBtn.disabled = true;
  try {
    const json = buildJsonExport(currentResult);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rep-check-conciliacion-${timestampForFile(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (err: any) {
    setStatus('error', `No se pudo generar el JSON: ${err?.message ?? 'error'}`);
  } finally {
    exportingJson = false;
    exportJsonBtn.disabled = !currentResult || busy;
  }
});

invoiceClearBtn.addEventListener('click', () => {
  ($('invoice-search') as HTMLInputElement).value = '';
  ($('invoice-status') as HTMLSelectElement).value = '';
  ($('invoice-currency') as HTMLSelectElement).value = '';
  ($('invoice-alerts') as HTMLSelectElement).value = '';
  ($('invoice-rfc') as HTMLSelectElement).value = '';
  ($('invoice-from') as HTMLInputElement).value = '';
  ($('invoice-to') as HTMLInputElement).value = '';
  invoiceSortKey = null;
  invoiceSortDir = 'asc';
  invoiceRenderLimit = MAX_RENDER_ROWS;
  renderInvoices();
  ($('invoice-search') as HTMLInputElement).focus();
});

paymentClearBtn.addEventListener('click', () => {
  ($('payment-search') as HTMLInputElement).value = '';
  ($('payment-currency') as HTMLSelectElement).value = '';
  ($('payment-alerts') as HTMLSelectElement).value = '';
  ($('payment-from') as HTMLInputElement).value = '';
  ($('payment-to') as HTMLInputElement).value = '';
  ($('payment-sort') as HTMLSelectElement).value = '';
  paymentRenderLimit = MAX_RENDER_ROWS;
  renderPayments();
  ($('payment-search') as HTMLInputElement).focus();
});

alertClearBtn.addEventListener('click', () => {
  ($('alert-search') as HTMLInputElement).value = '';
  ($('alert-rule') as HTMLSelectElement).value = '';
  ($('alert-severity') as HTMLSelectElement).value = '';
  alertSortKey = null;
  alertSortDir = 'asc';
  alertRenderLimit = MAX_RENDER_ROWS;
  renderAlerts();
  ($('alert-search') as HTMLInputElement).focus();
});

let copyingSummary = false;
copySummaryBtn.addEventListener('click', async () => {
  if (!currentResult || copyingSummary) return;
  copyingSummary = true;
  copySummaryBtn.disabled = true;
  const label = copySummaryBtn.textContent || 'Copiar resumen';
  try {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
      throw new Error('portapapeles no disponible en este navegador');
    }
    await navigator.clipboard.writeText(buildSummaryText(currentResult));
    copySummaryBtn.textContent = 'Resumen copiado ✓';
    setTimeout(() => {
      if (copySummaryBtn.textContent === 'Resumen copiado ✓') copySummaryBtn.textContent = label;
    }, 2000);
  } catch (err: any) {
    copySummaryBtn.textContent = label;
    setStatus('error', `No se pudo copiar el resumen: ${err?.message ?? 'error'}`);
  } finally {
    copyingSummary = false;
    copySummaryBtn.disabled = !currentResult || busy;
  }
});

resetBtn.addEventListener('click', (ev) => {
  ev.stopPropagation();
  if (busy) return;
  currentResult = null;
  activeRun = -1;
  mensajes = null;
  enviar({ type: 'limpiar' });
  revisor.limpiar();
  expandedInvoices.clear();
  invoiceSortKey = null;
  invoiceSortDir = 'asc';
  alertSortKey = null;
  alertSortDir = 'asc';
  invoiceRenderLimit = MAX_RENDER_ROWS;
  paymentRenderLimit = MAX_RENDER_ROWS;
  alertRenderLimit = MAX_RENDER_ROWS;
  updateSortHeaders();
  updateAlertSortHeaders();
  resultsSection.hidden = true;
  resultsSection.setAttribute('aria-busy', 'false');
  exportBtn.disabled = true;
  exportJsonBtn.disabled = true;
  copySummaryBtn.disabled = true;
  processTime.textContent = '';
  fileInput.value = '';
  folderInput.value = '';
  setStatus('idle', 'Listo para procesar. Arrastra XML o usa la demo.');
  ($('invoice-search') as HTMLInputElement).value = '';
  ($('invoice-status') as HTMLSelectElement).value = '';
  ($('invoice-currency') as HTMLSelectElement).value = '';
  ($('invoice-alerts') as HTMLSelectElement).value = '';
  ($('invoice-rfc') as HTMLSelectElement).value = '';
  ($('invoice-from') as HTMLInputElement).value = '';
  ($('invoice-to') as HTMLInputElement).value = '';
  ($('payment-search') as HTMLInputElement).value = '';
  ($('payment-from') as HTMLInputElement).value = '';
  ($('payment-to') as HTMLInputElement).value = '';
  ($('payment-currency') as HTMLSelectElement).value = '';
  ($('payment-alerts') as HTMLSelectElement).value = '';
  ($('payment-sort') as HTMLSelectElement).value = '';
  ($('alert-search') as HTMLInputElement).value = '';
  ($('alert-rule') as HTMLSelectElement).value = '';
  ($('alert-severity') as HTMLSelectElement).value = '';
  $('rule-summary').replaceChildren();
  dropzone.focus();
});

$('print-btn').addEventListener('click', () => {
  window.print();
});

mostrarVista();

// Compatibilidad para pruebas de rendimiento sin UI: API mínima de solo lectura.
declare global {
  interface Window {
    __repCheck?: {
      version: string;
      processXmlFiles: typeof processXmlFiles;
      fixturesCount: number;
    };
  }
}
window.__repCheck = {
  version: APP_VERSION,
  processXmlFiles,
  fixturesCount: Object.keys(fixtureModules).length,
};
