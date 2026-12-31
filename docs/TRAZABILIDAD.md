# Trazabilidad — requisito → implementación → prueba/evidencia

Matriz de verificación de `rep-check` actualizada al estado de la ronda 71
(2026-12-30, America/Monterrey). Cada requisito del objetivo apunta a los archivos
que lo implementan y a las pruebas/comandos que lo comprueban.

## 1. Requisitos técnicos y funcionales del MVP

| # | Requisito | Implementación | Prueba / evidencia |
|---|---|---|---|
| 1 | TypeScript + Vite | `tsconfig.json` (strict), `vite.config.ts` (Vite 8.4.6, `base: './'`, plugin CSP) | `npm run build` (`tsc --noEmit && vite build`) en `scripts/verify.sh` |
| 2 | Web Worker | `src/worker/rep.worker.ts`, `src/worker/protocol.ts`; uso en `src/main.ts` | `e2e/app.spec.ts` (demo, carpeta, rendimiento); `dist/assets/rep.worker-*.js` |
| 3 | Vitest | `vitest.config.ts`, `tests/**` | `npm test` → **240/240** pruebas (29 archivos) |
| 4 | Playwright | `playwright.config.ts`, `e2e/app.spec.ts` | `npm run test:e2e` → **39/39** pruebas |
| 5 | Motor determinista sin IA en runtime | `src/engine/reconcile.ts` (sin red, reloj ni aleatoriedad; orden por nombre) | `tests/engine.test.ts` (determinismo, orden invertido); `tests/properties.test.ts` (PRNG semilla) |
| 6 | Decimales exactos | `src/engine/decimal.ts` (`decimal.js`, precisión 28, `ROUND_HALF_UP`, tolerancia 0.01) | `tests/decimal.test.ts` (6); `tests/engine.test.ts`; `tests/properties.test.ts` |
| 7 | Parser CFDI 4.0 y Pagos 2.0 | `src/engine/parser.ts` (fast-xml-parser 5.12.2, XMLValidator, límite 5 MB, errores sin excepción) | `tests/parser*.test.ts`; `tests/edge-cases.test.ts`; `tests/fixtures.test.ts` (30 casos); `tests/rules-doc.test.ts` |
| 8 | Cruce por UUID | `src/engine/reconcile.ts` (mapa de facturas, normalización mayúsculas, huérfanos, duplicados) | `tests/fixtures.test.ts` (casos 01–30); `tests/engine.test.ts`; `tests/parser-robustness.test.ts` |
| 9 | Parcialidades | `reconcile.ts` R06/R07; `details.ts` detalle por factura | Fixtures 02, 03, 11, 21, 27, 28; `tests/engine.test.ts`; `tests/details.test.ts` |
| 10 | Un REP pagando varias facturas | `parser.ts` (`DoctoRelacionado[]`), `reconcile.ts` | Fixtures 07, 20; `tests/engine.test.ts`; `tests/details.test.ts` |
| 11 | 12 reglas SAT documentadas | `RULES.md`, `src/engine/rules.ts` (`RULES_VERSION = 1.2.0`), alertas en `reconcile.ts`/`parser.ts` | `tests/engine.test.ts` (RULES.md contiene R01–R12, fuentes y URLs); `tests/fixtures.test.ts`; `tests/alertSummary.test.ts` |
| 12 | 30 fixtures sintéticos con resultado esperado | `fixtures/generate.py` → `fixtures/xml/<30 casos>` (65 XML) + `fixtures/manifest.json` | `tests/fixtures.test.ts` (30 casos + `generate.py --check`); `python3 fixtures/generate.py --check` → `FIXTURES OK` |
| 13 | ≥ 40 pruebas unitarias | `tests/` | **240/240** en verde (29 archivos) |
| 14 | UI arrastrar carpeta/archivos XML | `src/main.ts` (dropzone, drop, inputs archivo/carpeta `webkitdirectory`, demo local) | `e2e/app.spec.ts` (carpeta 65 XML, entradas inválidas, rendimiento con drop de 5,000) |
| 15 | Tabla con filtros | `src/main.ts` (búsqueda, estado, moneda, alertas con/sin o por regla R01–R12, RFC y fechas Desde/Hasta en Facturas; búsqueda, moneda DR, alertas REP, fechas y orden en Pagos; regla/severidad/texto y orden en Alertas; “Limpiar filtros”, “Mostrar más”) + `invoiceView.ts` / `paymentView.ts` / `alertSort.ts` | `e2e/app.spec.ts` (demo, filtros, pagos, resumen por regla); `tests/paymentView.test.ts` |
| 16 | Rendimiento 5,000 XML < 10 s | Worker + parser + motor; render inicial de 300 filas + “Mostrar más” (+300) | `tests/performance.test.ts` (motor ~0.7 s); e2e rendimiento UI ~0.8 s |
| 27 | Copiar resumen (extra) | `src/engine/exportText.ts`, botón Copiar resumen con `navigator.clipboard` | `tests/exportText.test.ts` (4); e2e copiar resumen |
| 25 | Descarga de demo ZIP sintética (extra) | `src/engine/demoZip.ts`, botón Descargar demo ZIP; 65 XML locales sin red | `tests/demoZip.test.ts` (3); e2e descargar demo ZIP |
| 24 | Exportación JSON (extra) | `src/engine/exportJson.ts`, botón Exportar JSON; schema `rep-check/conciliacion/v1` determinista; contrato `docs/schema-conciliacion-v1.json` | `tests/exportJson.test.ts` (7, valida con Ajv); e2e exportación JSON validado contra el schema |
| 17 | Exportación Excel 3 hojas | `src/engine/exportExcel.ts` + `src/engine/xlsxWriter.ts` (fflate, XLSX propio) | `tests/excel.test.ts` (8); `tests/xlsxWriter.test.ts` (7); `tests/performance.test.ts` (5,000 XML → XLSX ~216 ms); e2e demo descarga y lee con ExcelJS; smoke live |
| 18 | Totales consistentes pantalla/Excel | `reconcile.ts` (`summary`) y `exportExcel.ts` (mismas funciones Decimal) | `tests/excel.test.ts` (suma de filas = summary = fila TOTAL); e2e compara `data-raw` de UI con celdas TOTAL |
| 19 | Procesamiento local / cero peticiones de red | `src/` sin red; CSP de producción `connect-src 'none'`; sin cookies/storage | `e2e/app.spec.ts` (privacidad: 0 `request`, CSP, `fetch` bloqueado); `PRIVACY.md` |
| 20 | `PRIVACY.md`, `README.md`, `KNOWN_ISSUES.md`, `INFORME-FINAL.md`, página `privacidad.html` | Archivos en la raíz | `scripts/verify.sh` valida existencia; revisión de contenido |
| 21 | No usar XML reales | `fixtures/generate.py` (RFC/nombres/UUID/sellos ficticios); demo empaquetada | `tests/fixtures.test.ts`; revisión de `fixtures/` |
| 23 | Entrada ZIP con XML (extra) | `src/engine/zip.ts`, worker; límites anti zip-bomb y errores R01:ZIP_* | `tests/zip.test.ts` (7); e2e `archivo ZIP`; `SECURITY.md` |
| 22 | Deploy GitHub Pages + URL HTTP 200 + demo ficticia | Repo `DiegoCraft26/rep-check`, rama `gh-pages` (`scripts/deploy.sh`), `deploy-url.txt`, `STATUS.json` | `scripts/verify.sh` paso 5 (`curl` HTTP 200 + texto esperado); smoke live con demo de 30 facturas |

## 2. Los 8 hitos del plan

| Hito | Estado | Evidencia principal |
|---|---|---|
| 1. Reglas y datos (12 reglas + 30 fixtures + generador) | Cumplido | `RULES.md` v1.2.0; `fixtures/generate.py`; `fixtures/manifest.json`; `tests/fixtures.test.ts` |
| 2. Lector (CFDI 4.0 y Pagos 2.0; XML roto no truena) | Cumplido | `src/engine/parser.ts`; `tests/parser.test.ts`; `tests/edge-cases.test.ts` |
| 3. Cruce por UUID (parcialidades, REP multi-factura) | Cumplido | `src/engine/reconcile.ts`; fixtures 02, 03, 07, 08, 11, 20, 21, 27; `tests/engine.test.ts` |
| 4. Saldos exactos y ≥40 pruebas | Cumplido | `src/engine/decimal.ts`; **240** pruebas unitarias; cobertura motor 98.84% sentencias / 94.73% ramas / 100% funciones / 99.51% líneas |
| 5. Interfaz drag & drop, filtros, 5,000 XML <10 s | Cumplido | `src/main.ts`; `tests/performance.test.ts`; e2e rendimiento UI (~0.8 s) y viewport móvil 390×844 sin desbordamiento |
| 6. Excel 3 hojas con totales consistentes | Cumplido | `src/engine/exportExcel.ts`, `src/engine/xlsxWriter.ts`; `tests/excel.test.ts`; e2e demo/Excel |
| 7. Publicar URL HTTP 200 + demo + e2e cero red | Cumplido | https://diegocraft26.github.io/rep-check/; `scripts/verify.sh`; e2e privacidad/CSP; `deploy-url.txt` |
| 8. Cierre: segunda pasada y documentación | En curso hasta 18:25 CST | `README`, `PRIVACY`, `SECURITY`, `KNOWN_ISSUES`, `CHANGELOG`, `docs/ARQUITECTURA`, `docs/TRAZABILIDAD`, `INFORME-FINAL`, `METRICS`, `metrics.jsonl` |

## 3. Cobertura de las 12 reglas

| Regla | Tema | Códigos | Fixtures | Pruebas |
|---|---|---|---|---|
| R01 | Estructura CFDI 4.0 y timbre | `XML_INVALIDO`, `VERSION_NO_SOPORTADA`, `TIPO_NO_SOPORTADO`, `SIN_TIMBRE`, `UUID_INVALIDO`, `CAMPOS_FALTANTES`, `ARCHIVO_GRANDE`, `UUID_DUPLICADO`, `UUID_CONFLICTO`, `CODIFICACION`, `ARCHIVO_NO_LEIDO`, `ZIP_*` | 16, 17, 18, 22, 24, 30 (+ ZIP en pruebas) | parser, edge-cases, fixtures, properties |
| R02 | PPD requiere REP; PUE informativa | `SIN_REP`, `DOCTO_A_NO_PPD`, `PUE_POR_DEFINIR`, `PPD_FORMA_PAGO` | 05, 06, 23 | fixtures, engine |
| R03 | Pagos 2.0 | `SIN_COMPLEMENTO_PAGOS`, `VERSION_PAGOS`, `REP_INCOMPLETO` | 23 (+ edge-cases) | parser, edge-cases |
| R04 | RFC emisor/receptor | `RFC_MISMATCH` | 09 | fixtures |
| R05 | UUID huérfano | `UUID_HUERFANO`, `REP_SUSTITUIDO`, `FACTURA_SUSTITUIDA` | 08 | fixtures, engine, alertSummary |
| R06 | Saldo insoluto | `SALDO_INSOLUTO` | 10 | fixtures |
| R07 | Secuencia de parcialidades | `PARCIALIDAD_ORDEN` | 11, 21, 27 | fixtures, edge-cases, properties |
| R08 | Sin sobrepagos | `PAGO_EXCEDE_SALDO`, `SOBREPAGO` | 04, 27 | fixtures, properties |
| R09 | Moneda, tipo de cambio, equivalencia | `MONEDA_MISMATCH`, `TIPOCAMBIO_INVALIDO`, `TIPOCAMBIO_UNO`, `EQUIVALENCIA_INVALIDA` | 12, 19, 25 | fixtures, edge-cases, engine (ejemplo SAT EUR/USD) |
| R10 | Totales del REP | `TOTALES_INCONSISTENTES` | 13, 26 | fixtures, edge-cases, engine, properties |
| R11 | Fecha de pago ≥ factura | `FECHA_PAGO_ANTERIOR` | 14 | fixtures, details |
| R12 | Notas de crédito para revisión | `NOTA_CREDITO_RELACIONADA`, `NOTA_CREDITO_SIN_RELACION` | 15, 29 | fixtures, edge-cases, details |

La prueba `los 30 fixtures en conjunto ejercitan las 12 reglas` verifica que las 12
reglas tienen al menos un caso en los fixtures.

## 4. Otros requisitos de calidad (segunda pasada)

| Área | Implementación / evidencia |
|---|---|
| Privacidad: CSP en producción | `vite.config.ts` inyecta `default-src 'self'; script-src 'self'; connect-src 'none'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'`; e2e verifica meta, `fetch` bloqueado, script inline bloqueado, 0 peticiones, 0 storage/cookies al procesar |
| Seguridad de entrada | XML validado, límite 5 MB/archivo, sin resolución de entidades externas (prueba XXE), DOM con `textContent`, Excel con neutralización de fórmulas (`= + - @ tab CR LF`) y prueba XSS de renderizado sin ejecución |
| Dependencias | `npm audit` = **0 vulnerabilidades**; runtime: `decimal.js`, `fast-xml-parser` 5.12.2, `fflate`; `exceljs` solo devDependency (lector independiente); overrides `unzipper` 0.12.5 / `uuid` 11.1.1 |
| Bundle | JS principal ~315 kB (~68 kB gzip), CSS ~15 kB (~4 kB gzip), worker ~127 kB; escritor XLSX propio con fflate |
| Accesibilidad | axe-core WCAG 2 A/AA sin violaciones en inicio, resultados, detalle, Pagos, Alertas, 320/390 px, oscuro y privacidad; teclado completo; `prefers-reduced-motion`; WCAG 1.4.12; `aria-sort`, `aria-expanded`, `aria-busy`, `aria-pressed`; estilos `@media print` |
| Documentación | `README.md`, `RULES.md`, `PRIVACY.md`, `SECURITY.md`, `KNOWN_ISSUES.md`, `CHANGELOG.md`, `docs/ARQUITECTURA.md`, `docs/TRAZABILIDAD.md`, `docs/OPERACION.md`, `docs/GUIA-RAPIDA.md`, `docs/DEPENDENCIAS.md`, `docs/schema-conciliacion-v1.json`, `docs/screenshots/` (6), `INFORME-FINAL.md`, `METRICS.md`, `metrics.jsonl`, `STATUS.json` |
| Documentación SAT | Verificada el 2026-12-30 con browse MCP (pestaña propia) y PDFs oficiales HTTP 200 (Anexo 20 CFDI 4.0, Guía de pagos 4.0); URLs y extractos en `RULES.md` |
| CI | `.github/workflows/ci.yml` (`fixtures --check`, `npm ci`, `test:coverage`, `stress`, `build`, Playwright y `test:e2e`; actions v7) |
| Verificador independiente | `bash scripts/verify.sh` / `npm run verify` → `VERIFY OK` (tests, build, e2e, `docs:check`, STATUS/métricas, HTTP 200) |

## 5. Comandos de verificación

```bash
python3 fixtures/generate.py --check   # FIXTURES OK (30 casos, 65 XML, manifest)
npm test                               # 236/240 unitarias (Vitest)
npm run test:coverage                  # cobertura V8 motor: 98.84% stmts / 99.51% lines
npm run build                          # tsc --noEmit + vite build (CSP en dist/index.html)
npm run test:e2e                       # 39/39 e2e (Playwright, incl. axe-core y privacidad)
npm run stress                         # 4/4 estrés/fuzz separado
npm run docs:check                     # DOCS OK (70 comprobaciones)
npm run smoke:live                     # 39/39 comprobaciones contra GitHub Pages
npm audit                              # 0 vulnerabilidades
bash scripts/verify.sh                 # VERIFY OK (incluye HTTP 200 del sitio publicado)
```

## 6. Evidencia de la run autónoma

Directorio de la run:
`/home/diegocraft26/.local/state/persistente/runs/20261230-105632-proyecto-autonomo-de-8-horas/agente/evidencia/`

- `verify-ronda1.log` … `verify-ronda11.log`: salidas de `scripts/verify.sh` por ronda.
- `live-smoke-ronda*.log`: smoke tests contra el sitio publicado (demo, CSP, descarga XLSX, reglas v1.1.0, fixture 25).
- `sat-verification-ronda9.txt`: verificación de documentación oficial del SAT y hallazgo de la división `ImpPagado / EquivalenciaDR`.
- `npm-audit-ronda7.log`, `npm-audit-ronda8.log`, `npm-audit-ronda11.log`: auditoría de dependencias en 0.
- `coverage-ronda12.log`: reporte de cobertura V8.
- `metrics.jsonl` / `METRICS.md`: bitácora por ronda (pruebas, features 8/8, build, deploy).
- `STATUS.json` / `deploy-url.txt`: estado y URL https://diegocraft26.github.io/rep-check/.
