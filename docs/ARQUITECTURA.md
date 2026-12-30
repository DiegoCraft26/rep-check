# Arquitectura — rep-check

Documento técnico de la arquitectura del conciliador local de CFDI 4.0 PPD contra
Complementos de Pago (REP / Pagos 2.0).

## Principios de diseño

1. **Local-first:** todo ocurre en el navegador; no hay servidor, cuentas ni subida de
   archivos. El sitio es estático (GitHub Pages).
2. **Determinista y sin IA en runtime:** mismas entradas → mismas salidas. No hay
   reloj, red ni aleatoriedad en la lógica de negocio (`elapsedMs` es solo métrica).
3. **Dinero exacto:** `decimal.js` (28 dígitos, `ROUND_HALF_UP`), tolerancia de
   comparación de 0.01; nunca `parseFloat` para importes.
4. **Reportar sin modificar:** el motor no altera XML ni saldos automáticamente (las
   notas de crédito solo se marcan para revisión).
5. **Fallo aislado:** un XML roto o inválido genera una alerta y no interrumpe el lote.
6. **Privacidad verificable:** cero peticiones de red al procesar y CSP estricta con
   `connect-src 'none'` en producción.

## Diagrama de componentes

```
┌─────────────────────────────────────────────────────────────────────┐
│ Navegador (pestaña local)                                           │
│                                                                     │
│  index.html + src/main.ts (UI)                                      │
│   ├─ Dropzone / inputs archivo y carpeta / demo local               │
│   ├─ Tabla Facturas (filtros, orden, detalle)                       │
│   ├─ Tabla Pagos / Tabla Alertas + resumen por regla R01–R12        │
│   ├─ Tarjetas resumen, exportación Excel, impresión                 │
│   └─ Web Worker (src/worker/rep.worker.ts)                          │
│         │ postMessage({entries: File[]})                            │
│         │ postMessage(progress)                                     │
│         ▼                                                           │
│      src/engine/ (módulos puros, sin DOM ni red)                    │
│        parser.ts ──► reconcile.ts ──► result (ReconcileResult)      │
│        rules.ts     details.ts                                      │
│        decimal.ts   sort.ts                                         │
│        alertSummary.ts  exportExcel.ts + xlsxWriter.ts (fflate)     │
└─────────────────────────────────────────────────────────────────────┘
             │ descarga local (Blob)
             ▼
       rep-check-conciliacion-YYYYMMDD-HHmm.xlsx (3 hojas)

Flujo de fixtures/tests:
fixtures/generate.py ──► fixtures/xml/<30 casos> + manifest.json
                                  │
              tests/*.test.ts (Vitest) y e2e/app.spec.ts (Playwright)
```

## Flujo de datos

1. **Entrada:** el usuario arrastra una carpeta/archivos, selecciona archivos o carpeta
   (`webkitdirectory`), o pulsa “Cargar demo” (65 XML sintéticos empaquetados con
   `import.meta.glob`, sin red). Se crea una lista `{name, File}`.
2. **Worker:** el Web Worker lee cada archivo con `File.text()` (si termina en
   `.xml`), expande los `.zip` en memoria con `expandZip` (`src/engine/zip.ts`, solo
   entradas XML y límites anti zip-bomb), reporta progreso cada 250 archivos y llama
   a `processXmlFiles`.
3. **Parseo (`parser.ts`):** valida XML, exige `Version=4.0`, `TimbreFiscalDigital`
   con UUID, campos obligatorios y estructura Pagos 2.0. Devuelve `invoice` (I/E),
   `payment` (P) o `error` con código de regla.
4. **Deduplicación y cruce (`reconcile.ts`):** ordena archivos por nombre, conserva el
   primer UUID visto (aviso `R01:UUID_DUPLICADO`), cruza `DoctoRelacionado.IdDocumento`
   contra facturas de ingreso y aplica R02–R12.
5. **Resultado (`ReconcileResult`):** facturas con estado/pagado/saldo/alertas,
   egresos, pagos, alertas ordenadas, errores de archivo, huérfanos, resumen y tiempos.
6. **UI (`main.ts`):** renderiza resumen, píldoras de estado, tablas filtrables,
   detalle por factura, resumen por regla y exportación/impresión.
7. **Excel (`exportExcel.ts` + `xlsxWriter.ts`):** libro de 3 hojas con totales
   calculados con las mismas funciones exactas que el resumen; el escritor OOXML propio
   con `fflate` genera el ZIP en el navegador (sin ExcelJS en runtime) y se descarga
   vía Blob sin servidor.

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
facturas referenciadas, y R05 (huérfano) no altera facturas existentes.

## Reglas (resumen)

| Regla | Tema | Implementación |
|---|---|---|
| R01 | Estructura CFDI 4.0, timbre, XML roto, duplicados | `parser.ts`, `reconcile.ts` |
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

## Módulos del motor

| Archivo | Responsabilidad | Pruebas |
|---|---|---|
| `decimal.ts` | Configuración Decimal, tolerancia, parseo y formato | `decimal.test.ts` |
| `types.ts` | Contratos de dominio (factura, pago, alerta, resultado) | (tipos) |
| `rules.ts` | Metadatos de las 12 reglas y versión | `engine.test.ts` |
| `parser.ts` | Parseo y validación CFDI/REP | `parser.test.ts`, `edge-cases.test.ts` |
| `zip.ts` | Expansión segura de `.zip` en memoria (solo XML, límites, errores R01:ZIP_*) | `zip.test.ts` |
| `demoZip.ts` | Generación local del ZIP con los 65 XML sintéticos de la demo | `demoZip.test.ts` |
| `reconcile.ts` | Cruce, reglas, estados y resumen | `fixtures.test.ts`, `engine.test.ts`, `properties.test.ts`, `performance.test.ts` |
| `details.ts` | Detalle puro por factura (pagos, alertas, NC con importes) | `details.test.ts` |
| `sort.ts` | Ordenamiento estable con Decimal | `sort.test.ts` |
| `paymentView.ts` | Aplanado, filtros (texto/moneda/alertas REP/fechas) y orden de Pagos | `paymentView.test.ts` |
| `invoiceView.ts` | Filtros puros de Facturas (texto/estado/moneda/alertas/regla/fechas) | `invoiceView.test.ts` |
| `alertSummary.ts` | Conteo de alertas por regla R01–R12 | `alertSummary.test.ts` |
| `alertSort.ts` | Ordenamiento estable de Alertas (regla/código/severidad/archivo) | `alertSort.test.ts` |
| `exportExcel.ts` | Libro XLSX de 3 hojas y saneo de celdas | `excel.test.ts` |
| `exportJson.ts` | Serialización JSON determinista (schema v1) | `exportJson.test.ts` (Ajv + `docs/schema-conciliacion-v1.json`) |
| `exportText.ts` | Resumen en texto plano determinista (portapapeles) | `exportText.test.ts` |
| `xlsxWriter.ts` | Escritor OOXML/ZIP determinista con fflate (estilos, freeze, autofiltro) | `xlsxWriter.test.ts` |

## Web Worker y protocolo

- `src/worker/protocol.ts` define `WorkerRequest` (`{type:'process', runId, entries}`)
  y `WorkerResponse` (`progress | result | error`).
- Cada ejecución tiene un `runId`; la UI ignora mensajes de ejecuciones anteriores.
- El worker cede el hilo cada 250 archivos (`setTimeout(0)`) para entregar progreso.
- Se leen archivos secuencialmente con `File.text()`; para 5,000 XML sintéticos el
  motor tarda ~0.6 s y la UI completa ~0.7–0.8 s.

## Excel de 3 hojas

1. **Resumen y Facturas:** resumen de conteos/totales MXN + tabla de facturas con fila
   `TOTAL (MXN)`. Total/Pagado/Saldo de la fila de totales salen de las mismas sumas
   exactas que el resumen (`summary.facturadoMxn`, etc.).
2. **Pagos:** una fila por nodo `Pago` (con total MXN) y debajo el detalle de cada
   `DoctoRelacionado`.
3. **Alertas:** una fila por alerta, total consistente con `summary.alertasTotales` y
   sección “Resumen por regla (R01–R12)” con total/errores/avisos/códigos por regla.

Las celdas de texto pasan por `sanitizeCellText` (apóstrofo inicial ante `= + - @ tab CR`
y truncado a 32,767 caracteres). El paquete OOXML usa celdas `inlineStr`, 6 estilos
(encabezado, título, total, money, moneyTotal), `numFmtId=4` (`#,##0.00`), anchos de
columna, paneles congelados y autofiltro; ExcelJS queda en `devDependencies` como
lector independiente en las pruebas.

## Fixtures y generación

- `fixtures/generate.py` es determinista y solo usa datos sintéticos (RFC genéricos,
  nombres “SIN DATOS REALES”, UUID sintéticos, sellos `c2VsbG8tc2ludGV0aWNv`).
- Genera 30 casos (65 XML) con UUID únicos por caso (remapeo determinista) para que la
  demo y las pruebas agregadas no colisionen, y `fixtures/manifest.json` con el
  resultado esperado de cada caso.
- `python3 fixtures/generate.py --check` valida sincronización; una prueba unitaria lo
  ejecuta.

## Pruebas y verificación

- **Unitarias (Vitest, 131):** decimales, parser, fixtures (30), reglas/agregados,
  casos límite, propiedades con PRNG semilla, detalles, ordenamiento, resumen de
  alertas, Excel/XLSX y rendimiento del motor (5,000 XML < 10 s).
- **E2E (Playwright, 11):** demo+filtros+Excel, ordenamiento, entradas inválidas,
  resumen por regla/impresión, detalle por factura, privacidad/CSP, carpeta
  `webkitdirectory`, archivo ZIP, filtros/orden de Pagos, exportación JSON,
  página de privacidad, accesibilidad desktop/móvil y modo oscuro (axe-core WCAG
  2 A/AA) y rendimiento UI (5,000 XML < 10 s; XLSX del mismo lote en ~216 ms).
- **Cobertura (V8):** 98.72% sentencias / 92.86% ramas / 99.18% funciones / 99.37%
  líneas en `src/engine/`, con umbrales mínimos en `vitest.config.ts` (95/90/95/95);
  el código de UI y worker se ejerce vía e2e.
- **Accesibilidad:** axe-core sin violaciones WCAG 2 A/AA en inicio, resultados, detalle,
  pagos y alertas, en modo claro y oscuro y en móvil; regiones desplazables enfocables,
  contraste >= 4.5:1, foco visible y nombres accesibles. Impresión siempre en paleta clara. Matriz de requisitos en `docs/TRAZABILIDAD.md`.
- **Verificador:** `scripts/verify.sh` ejecuta tests, build, e2e, valida `STATUS.json`,
  `metrics.jsonl` y documentos, y comprueba HTTP 200 del sitio publicado.
- **Operación:** runbook en `docs/OPERACION.md`; capturas reproducibles con
  `scripts/screenshots.mjs` (`npm run screenshots`).
- **CI:** `.github/workflows/ci.yml` ejecuta `npm ci`, `npm test`, `npm run build` y
  `npm run test:e2e` (con Chromium instalado).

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
- **Límite de render:** 300 filas por tabla en pantalla; filtros y exportación incluyen
  todo el lote.
- **Tolerancia fija 0.01** para comparaciones de importes.
- **Cancelaciones:** el XML no las refleja; se advierte en pantalla y en KNOWN_ISSUES.
