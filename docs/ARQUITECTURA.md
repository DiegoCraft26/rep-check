# Arquitectura — rep-check

Documento técnico de la arquitectura del conciliador local de CFDI 4.0 PPD contra
Complementos de Pago (REP / Pagos 2.0). Para uso paso a paso ver
[GUIA-RAPIDA.md](GUIA-RAPIDA.md); para operación y despliegue,
[OPERACION.md](OPERACION.md).

## Principios de diseño

1. **Local-first:** todo ocurre en el navegador; no hay servidor, cuentas ni subida de
   archivos. El sitio es estático (GitHub Pages).
2. **Determinista y sin IA en runtime:** mismas entradas → mismas salidas. No hay
   reloj, red ni aleatoriedad en la lógica de negocio (`elapsedMs` es solo métrica y
   queda fuera de JSON/texto).
3. **Dinero exacto:** `decimal.js` (28 dígitos, `ROUND_HALF_UP`), tolerancia de
   comparación de 0.01; nunca `parseFloat` para importes.
4. **Reportar sin modificar:** el motor no altera XML ni saldos automáticamente (las
   notas de crédito solo se marcan para revisión).
5. **Fallo aislado:** un XML roto o inválido genera una alerta y no interrumpe el lote.
6. **Privacidad verificable:** cero peticiones de red al procesar/exportar y CSP
   estricta con `connect-src 'none'` en producción.

## Diagrama de componentes

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ Navegador (pestaña local)                                                   │
│                                                                             │
│  index.html + src/main.ts (UI)                                              │
│   ├─ Dropzone / inputs archivo y carpeta / demo local / demo ZIP            │
│   ├─ Resumen (8 tarjetas), píldoras de estado, pestañas Facturas/Pagos/Alertas │
│   ├─ Filtros, fechas, orden, detalle, enlaces Alerta/Pago→Factura,           │
│   │   paginación incremental (“Mostrar más”, +300), “Limpiar filtros”       │
│   ├─ Exportar Excel (.xlsx), Exportar JSON, Copiar resumen, Imprimir/PDF    │
│   └─ Web Worker (src/worker/rep.worker.ts)                                  │
│         │ postMessage({type:'process', runId, entries: File[]})             │
│         │ postMessage(progress) / result / error                            │
│         ▼                                                                   │
│      src/engine/ (módulos puros, sin DOM ni red)                            │
│        parser.ts ──► reconcile.ts ──► result (ReconcileResult)              │
│        rules.ts     details.ts        exportJson.ts / exportText.ts         │
│        decimal.ts   alertSummary.ts   exportExcel.ts + xlsxWriter.ts        │
│        zip.ts       demoZip.ts        sort.ts / invoiceView.ts / paymentView│
│        alertSort.ts                                                                     │
└─────────────────────────────────────────────────────────────────────────────┘
             │ descargas locales (Blob)
             ▼
  rep-check-conciliacion-YYYYMMDD-HHmm.xlsx / .json
  rep-check-demo-sintetica.zip

Flujo de fixtures/tests:
fixtures/generate.py ──► fixtures/xml/<30 casos, 65 XML> + manifest.json
                                  │
  tests/*.test.ts (Vitest) + stress/ (npm run stress) + e2e/app.spec.ts (Playwright)
```

## Revisor de CFDI (`src/revisor/`)

| Archivo | Qué hace |
| --- | --- |
| `lote.ts` | Lee cada XML una vez y alimenta la conciliación (`src/engine/`) y el revisor. |
| `lector.ts` | Convierte el documento en un registro con importes en centavos de peso. |
| `clientes.ts` | Propone qué RFC son clientes del despacho. |
| `listas.ts` | Lee el CSV del 69-B y la metadata del SAT. |
| `analisis.ts` | Alertas A01 a A20, totales por mes, IVA por flujo, RESICO y nómina por cliente. |
| `reglas.ts`, `catalogos.ts` | Texto, fuente y límites de cada regla; catálogos del SAT. |
| `excel.ts` | Hojas del Excel, con el mismo escritor de `src/engine/xlsxWriter.ts`. |
| `ui.ts` | Pantalla y reporte imprimible. Todo dato entra como nodo de texto. |
| `demo.ts`, `xmlFicticio.ts` | Demo de tres clientes inventados y generador de XML para pruebas. |

El worker conserva el lote en memoria. Cambiar de periodo, de clientes o cargar una lista solo repite el
análisis, no la lectura.

## Flujo de datos

1. **Entrada:** el usuario arrastra una carpeta/archivos, selecciona archivos o carpeta
   (`webkitdirectory`), carga un `.zip`, o pulsa “Cargar demo” (65 XML sintéticos
   empaquetados con `import.meta.glob`, sin red). Se crea una lista `{name, File}`.
   “Descargar demo ZIP” genera localmente `rep-check-demo-sintetica.zip` con `fflate`.
2. **Worker:** el Web Worker lee cada archivo con `File.text()`, expande los `.zip` en
   memoria con `expandZip` (`src/engine/zip.ts`, solo entradas XML y límites anti
   zip-bomb), reporta progreso cada 250 archivos y llama a `processXmlFiles`.
3. **Parseo (`parser.ts`):** valida XML, exige `Version=4.0`, `TimbreFiscalDigital`
   con UUID, campos obligatorios y estructura Pagos 2.0; acepta BOM/CRLF y prefijos de
   namespace alternos (`removeNSPrefix`). Devuelve `invoice` (I/E), `payment` (P) o
   `error` con código de regla.
4. **Deduplicación y cruce (`reconcile.ts`):** ordena archivos por nombre, conserva el
   primer UUID visto (aviso `R01:UUID_DUPLICADO`), cruza `DoctoRelacionado.IdDocumento`
   contra facturas de ingreso y aplica R02–R12.
5. **Resultado (`ReconcileResult`):** facturas con estado/pagado/saldo/alertas,
   egresos, pagos, alertas, errores de archivo, huérfanos, resumen y tiempos.
6. **UI (`main.ts` + `style.css`):** renderiza resumen de 8 tarjetas, píldoras de
   estado, tablas filtrables/ordenables (con `aria-sort`, `aria-live` en contadores),
   detalle por factura (pagos, alertas y tabla de notas de crédito), resumen por regla,
   enlaces a detalle desde Alertas/Pagos y exportaciones/impresión locales.
7. **Exportaciones:** Excel de 3 hojas (`exportExcel.ts` + `xlsxWriter.ts`), JSON
   determinista validado contra `docs/schema-conciliacion-v1.json` (`exportJson.ts`),
   texto plano para portapapeles (`exportText.ts`) y PDF/impresión del navegador.

## Máquina de estados de una factura

```
                  ┌─ metodoPago != PPD ──────────────► NO_PPD
                  │
tipo I + PPD ─────┼─ egreso relacionado (R12) ──────► REVISAR
                  ├─ sin doctos aplicables (R02) ───► SIN_REP
                  ├─ pagado > total + 0.01 (R08) ──► EXCEDIDA
                  ├─ alerta error/warn adjunta ────► REVISAR
                  ├─ |pagado − total| ≤ 0.01 ──────► PAGADA
                  └─ 0 < pagado < total ───────────► PARCIAL
```

Las alertas se adjuntan por `invoiceUuids`; las alertas de REP (R10/R03) marcan las
facturas referenciadas, y R05 (huérfano) no altera facturas existentes. `NO_PPD` se
reporta con pagado y saldo `0.00`; los totales agregados MXN excluyen moneda extranjera.

## Reglas (resumen)

| Regla | Tema | Implementación |
|---|---|---|
| R01 | Estructura CFDI 4.0, timbre, XML roto, duplicados, ZIP | `parser.ts`, `reconcile.ts`, `zip.ts` |
| R02 | PPD requiere REP; PUE informativa | `reconcile.ts` |
| R03 | Estructura Pagos 2.0 | `parser.ts` |
| R04 | RFC emisor/receptor | `reconcile.ts` |
| R05 | UUID huérfano | `reconcile.ts` |
| R06 | `ImpSaldoInsoluto = ImpSaldoAnt − ImpPagado` | `reconcile.ts` |
| R07 | Secuencia de parcialidades | `reconcile.ts` |
| R08 | Sin sobrepagos | `reconcile.ts` |
| R09 | Moneda y tipo de cambio | `reconcile.ts` |
| R10 | Totales del REP | `reconcile.ts` |
| R11 | Fecha de pago ≥ fecha factura | `reconcile.ts` |
| R12 | Notas de crédito para revisión | `reconcile.ts` |

Detalle, fundamento SAT/CFF, códigos y comportamiento en [../RULES.md](../RULES.md).
`tests/rules-doc.test.ts` verifica que todo código emitido esté documentado y que las
12 reglas, títulos y versión coincidan; `tests/rules-coverage.test.ts` que las 12
reglas tengan casos esperados en el manifest.

## Módulos del motor (`src/engine/`)

| Archivo | Responsabilidad | Pruebas |
|---|---|---|
| `decimal.ts` | Configuración Decimal, tolerancia, parseo y formato | `decimal.test.ts` |
| `types.ts` | Contratos de dominio (factura, pago, alerta, resultado) | (tipos) |
| `rules.ts` | Metadatos de las 12 reglas y versión 1.2.0 | `engine.test.ts`, `rules-doc.test.ts` |
| `parser.ts` | Parseo y validación CFDI/REP | `parser.test.ts`, `parser-robustness.test.ts`, `edge-cases.test.ts`, `fuzz.test.ts` |
| `zip.ts` | Expansión segura de `.zip` en memoria (solo XML, límites, `R01:ZIP_*`) | `zip.test.ts` |
| `demoZip.ts` | ZIP determinista con los 65 XML sintéticos de la demo | `demoZip.test.ts` |
| `reconcile.ts` | Cruce, reglas, estados y resumen | `fixtures.test.ts`, `engine.test.ts`, `properties.test.ts`, `invariants.test.ts`, `tolerance.test.ts`, `performance.test.ts` |
| `details.ts` | Detalle puro por factura (pagos, alertas, NC) | `details.test.ts` |
| `sort.ts` | Ordenamiento estable de Facturas con Decimal | `sort.test.ts` |
| `paymentView.ts` | Aplanado, filtros (texto/moneda/alertas REP/fechas) y orden de Pagos | `paymentView.test.ts` |
| `invoiceView.ts` | Filtros puros de Facturas (texto/estado/moneda/alertas/regla/fechas) | `invoiceView.test.ts` |
| `alertSummary.ts` | Conteo de alertas por regla R01–R12 | `alertSummary.test.ts` |
| `alertSort.ts` | Orden estable de Alertas (regla/código/severidad/archivo) | `alertSort.test.ts` |
| `exportExcel.ts` | Libro XLSX de 3 hojas, totales exactos y saneo de celdas | `excel.test.ts`, `edge-cases.test.ts`, `fuzz.test.ts`, `branches.test.ts` |
| `xlsxWriter.ts` | Escritor OOXML/ZIP determinista con `fflate` | `xlsxWriter.test.ts` |
| `exportJson.ts` | Serialización JSON determinista (schema v1) | `exportJson.test.ts` (Ajv + `docs/schema-conciliacion-v1.json`) |
| `exportText.ts` | Resumen en texto plano determinista (portapapeles) | `exportText.test.ts` |

## Web Worker y protocolo

- `src/worker/protocol.ts` define `WorkerRequest` (`{type:'process', runId, entries}`)
  y `WorkerResponse` (`progress | result | error`).
- Cada ejecución tiene un `runId`; la UI ignora mensajes de ejecuciones anteriores.
- El worker cede el hilo cada 250 archivos (`setTimeout(0)`) para entregar progreso.
- Se leen archivos secuencialmente con `File.text()`; para 5,000 XML sintéticos el
  motor tarda ~0.6–0.8 s y la UI completa ~0.77–0.81 s (medido en e2e).
- La UI muestra `role="progressbar"` con `aria-valuenow` actualizado, `aria-busy` en
  resultados y estado `role="status"`.

## UI, vistas y accesibilidad

- **Resumen:** 8 tarjetas (Facturas, Facturado MXN, Pagado MXN, Saldo insoluto MXN,
  Alertas, Complementos de pago, Moneda extranjera, Notas de crédito/egresos) y
  píldoras por estado.
- **Facturas:** filtros texto/estado/moneda/alertas/regla R01–R12, rango de fechas,
  orden por columnas (`aria-sort`), detalle expandible con pagos, alertas y NC.
- **Pagos:** filas por documento relacionado con columna **Alertas REP**, filtros,
  fechas, orden y enlace a Facturas solo si la factura existe en el lote.
- **Alertas:** chips resumen por regla, filtros, orden, enlace a Factura para alertas
  con factura presente y texto plano para huérfanas.
- **Tablas:** encabezado `position: sticky`, contenedores `tabindex=0 role=region`,
  render inicial de 300 filas con **Mostrar más** (+300), contadores `aria-live`.
- **Teclado y preferencias:** skip link, pestañas con flechas/Home/End, Enter/Space en
  dropzone, Enter en orden/detalle/enlaces, `/` enfoca la búsqueda de Facturas y
  `Escape` limpia búsquedas; `prefers-color-scheme` (claro/oscuro),
  `prefers-reduced-motion` y espaciado de texto WCAG 1.4.12 verificados.
- **Privacidad de UI:** todo el texto de XML/archivos se inserta con `textContent`/
  `createElement` (probado contra payloads XSS); único `innerHTML` es la plantilla
  estática inicial de la app.
- **PWA ligera:** `manifest.webmanifest` + `icon.svg` + `<noscript>`; sin service
  worker.

## Excel de 3 hojas

1. **Resumen y Facturas:** resumen de conteos/totales MXN + tabla de facturas con fila
   `TOTAL (MXN)`; los totales salen de las mismas sumas exactas que el resumen.
2. **Pagos:** una fila por nodo `Pago` (con total MXN) y debajo el detalle de cada
   `DoctoRelacionado`.
3. **Alertas:** una fila por alerta, total consistente con `summary.alertasTotal` y
   sección “Resumen por regla (R01–R12)” con total/errores/avisos/códigos por regla.

Las celdas de texto pasan por `sanitizeCellText` (apóstrofo inicial ante
`= + - @ tab CR LF` y truncado a 32,767 caracteres). El paquete OOXML usa celdas
`inlineStr`, estilos (encabezado, título, total, money, moneyTotal),
`numFmtId=4` (`#,##0.00`), anchos de columna, paneles congelados y autofiltro;
ExcelJS queda en `devDependencies` como lector independiente en las pruebas.

## Fixtures y generación

- `fixtures/generate.py` es determinista y solo usa datos sintéticos (RFC genéricos,
  nombres “SIN DATOS REALES”, UUID sintéticos, sellos `c2VsbG8tc2ludGV0aWNv`).
- Genera 30 casos (65 XML) con UUID únicos por caso y `fixtures/manifest.json` con el
  resultado esperado de cada caso.
- `python3 fixtures/generate.py --check` valida sincronización; `fixtures.test.ts`,
  `rules-coverage.test.ts` y `demoZip.test.ts` lo cubren.

## Pruebas y verificación

- **Unitarias (Vitest, 240 en 29 archivos):** decimales, parser/robustez/fuzz,
  fixtures (30), cobertura de reglas, reglas/agregados, casos límite, propiedades con
  PRNG semilla, invariantes, tolerancia, detalles, ordenamiento, filtros de
  Facturas/Pagos, resumen/orden de alertas, Excel/XLSX, JSON/texto, ZIP/demo ZIP,
  estáticos, cadena de suministro, configuración CI, reglas vs documentación y
  rendimiento (5,000 XML < 10 s; XLSX ~216 ms).
- **Cobertura (V8):** 98.84% sentencias / 94.73% ramas / 100% funciones / 99.51%
  líneas en `src/engine/`, con umbrales 95/90/95/95 en `vitest.config.ts`.
- **Estrés (`npm run stress`, separado):** 4,000 XML mutados, 200 lotes aleatorios,
  8,000 facturas válidas (~0.6 s) y 300 mutaciones de REP.
- **E2E (Playwright, 39):** demo/filtros/fechas/limpiar, Excel/JSON/ZIP y roundtrip
  demo ZIP, ordenamiento, entradas inválidas, resumen por regla e impresión/PDF,
  detalle/NC, privacidad (0 peticiones, CSP, storage 0), carpeta `webkitdirectory`,
  enlaces Alertas/Pagos→Factura, límite >5 MB, XSS de renderizado, paginación
  incremental, teclado, `prefers-reduced-motion`, WCAG 1.4.12 a 320/1280, axe-core
  WCAG 2 A/AA (inicio, demo, detalle, alertas, pagos, móvil 390×844, 320×640, modo
  oscuro, página de privacidad), página `privacidad.html` y rendimiento UI 5,000 XML.
- **Accesibilidad:** 0 violaciones axe-core en los estados cubiertos; regiones
  desplazables enfocables, contraste ≥ 4.5:1, foco visible y nombres accesibles.
  Impresión siempre en paleta clara.
- **Verificador:** `scripts/verify.sh` ejecuta tests, build, e2e, `docs:check`
  (70 comprobaciones documentales), valida `STATUS.json`/`metrics.jsonl` y comprueba
  HTTP 200 del sitio publicado.
- **Smoke en vivo:** `npm run smoke:live` (`scripts/smoke-live.mjs`) ejecuta 35
  comprobaciones contra GitHub Pages.
- **Operación:** runbook en [OPERACION.md](OPERACION.md); capturas reproducibles con
  `npm run screenshots` (6 capturas); guía en [GUIA-RAPIDA.md](GUIA-RAPIDA.md).
- **CI:** `.github/workflows/ci.yml` (push/PR a `main`, Node 22,
  `actions/checkout@v7`, `actions/setup-node@v7`) ejecuta fixtures `--check`,
  `npm ci`, `test:coverage`, `stress`, `build`, Chromium y `test:e2e`.

## Build y despliegue

- Vite con `base: './'` (assets relativos, compatible con GitHub Pages en subruta).
- Plugin `productionCspPlugin` (`apply: 'build'`) inyecta la meta CSP; en desarrollo no
  aplica para no romper HMR.
- `scripts/deploy.sh`: `npm run build`, copia `dist/` a una rama huérfana `gh-pages`
  con `.nojekyll` y hace push forzado. GitHub Pages sirve desde `gh-pages`.
- URL: https://diegocraft26.github.io/rep-check/ (ver `deploy-url.txt`); página de
  privacidad estática en `./privacidad.html` (`public/privacidad.html`).

## Decisiones y compromisos

- **Moneda:** totales agregados solo MXN; moneda extranjera se muestra por factura
  (sin convertir entre monedas). Las comparaciones de pagos usan la moneda del
  documento y `EquivalenciaDR` cuando difiere de la moneda del pago.
- **Sin ajuste por notas de crédito:** se marca `REVISAR` con `R12` para evitar
  supuestos contables.
- **Render incremental:** 300 filas iniciales por tabla y “Mostrar más” (+300); los
  filtros, el resumen, Excel, JSON y texto incluyen todo el lote.
- **Tolerancia fija 0.01** para comparaciones de importes.
- **Cancelaciones:** el XML no las refleja; se advierte en pantalla y en KNOWN_ISSUES.
