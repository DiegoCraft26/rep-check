# rep-check

[![CI](https://github.com/DiegoCraft26/rep-check/actions/workflows/ci.yml/badge.svg)](https://github.com/DiegoCraft26/rep-check/actions/workflows/ci.yml)
[![GitHub Pages](https://img.shields.io/badge/Pages-online-0f7a52)](https://diegocraft26.github.io/rep-check/)

**Revisor de CFDI por lote para despachos contables, 100% local en el navegador. Incluye la conciliación de facturas PPD contra Complementos de Pago (REP / Pagos 2.0).**

- **Revisor de CFDI:** separa los XML por cliente y en emitidas y recibidas, revisa 20 puntos
  ([REGLAS-REVISOR.md](REGLAS-REVISOR.md)), cruza la lista 69-B y la metadata que tú cargues, y entrega
  un Excel y un reporte imprimible por cliente con el nombre del despacho.
- **Conciliación PPD y REP:** la herramienta original, ahora en su propia sección (`#rep`).

- Sin servidor, sin cuentas y sin subir archivos: los XML se procesan en un **Web Worker** de tu navegador.
- Motor **determinista**, sin IA en tiempo de ejecución, con aritmética decimal exacta (`decimal.js`); **240 pruebas unitarias** y **39 e2e** en verde.
- **12 reglas SAT** documentadas en [RULES.md](RULES.md).
- Exportación a **Excel de 3 hojas** (Resumen y Facturas / Pagos / Alertas) con totales idénticos a pantalla.
- Demo con **30 casos sintéticos** incluidos en la aplicación (sin descargar nada de la red).
- Sitio publicado: **https://diegocraft26.github.io/rep-check/** (ver `deploy-url.txt`).

> No subas XML reales a este repositorio ni a sus issues: todos los fixtures son sintéticos
> (`fixtures/generate.py`) y las dos demos usan datos inventados.

## Contenido

- [Guía rápida](docs/GUIA-RAPIDA.md)
- [Revisor de CFDI](#revisor-de-cfdi)
- [Uso de la conciliación](#uso-de-la-conciliación)
- [Preguntas frecuentes](#preguntas-frecuentes)
- [Capturas](#capturas)
- [Privacidad](#privacidad)
- [Desarrollo](#desarrollo)
- [Licencia / uso](#licencia--uso)

## Revisor de CFDI

1. Abre el sitio y arrastra carpetas o ZIP con los XML de uno o varios clientes. Lee CFDI 4.0 y 3.3 de
   ingreso, egreso, pago, nómina y traslado, y acuses de cancelación. Cada carga reemplaza a la anterior.
2. Confirma los clientes en **Elegir clientes**. Se proponen por el RFC en el nombre de la carpeta o,
   si no lo hay, por el que más se repite.
3. Elige el periodo y atiende las alertas. Cada una dice qué pasa, qué hacer y su fuente. **Copiar
   lista** arma el texto para pedir a cada proveedor lo que falta.
4. Opcional: arrastra el CSV de la lista 69-B o la metadata (.txt) que descargas del SAT. El sitio no
   incluye la lista ni consulta al SAT.
5. En **Reporte para el cliente** escribe el nombre del despacho e imprime o guarda en PDF.
6. **Excel de todos los clientes** baja encabezados, conceptos, impuestos, pagos, nómina, totales por mes,
   IVA por flujo, alertas y reglas, con filtros y sumas.

Es apoyo para revisar: no es dictamen ni asesoría fiscal. Lo que no puede saber está en
[REGLAS-REVISOR.md](REGLAS-REVISOR.md#qué-no-puede-saber).

## Uso de la conciliación

1. Abre **https://diegocraft26.github.io/rep-check/#rep** (o `npm run dev` en local).
2. Arrastra una **carpeta**, **archivos XML** o un **archivo ZIP con XML** CFDI 4.0
   (facturas Ingreso/Egreso) y Complementos de Pago (Pagos 2.0), o presiona
   **“Cargar demo (30 casos ficticios)”**. El botón **Descargar demo ZIP** genera
   localmente un ZIP con los 65 XML sintéticos para probar la carga ZIP; el ZIP se
   expande en memoria y solo se procesan sus entradas `.xml` (límites anti zip-bomb
   documentados en `SECURITY.md`).
3. Revisa el resumen y las tres pestañas:
   - **Facturas**: estado (`PAGADA`, `PARCIAL`, `SIN_REP`, `NO_PPD`, `EXCEDIDA`, `REVISAR`),
     total, pagado, saldo, parcialidades, alertas y archivo; filtros por texto, estado,
     moneda, alertas (con/sin o por regla específica R01–R12), **RFC** de emisor o
     receptor y rango de fechas Desde/Hasta, con botón **Limpiar filtros** propio de la
     vista. Atajos: `/` enfoca la búsqueda de Facturas y `Escape` limpia la búsqueda activa. El botón
     **Ver/Ocultar** de cada fila despliega el detalle de la
     factura: pagos aplicados en orden, alertas que la afectan y la tabla de notas de
     crédito relacionadas (serie-folio, fecha, total, moneda y UUID). Las columnas Estado, UUID, Fecha, Total, Pagado, Saldo y Parc. se
     pueden ordenar con un clic (indicador `aria-sort`).
   - **Pagos**: documentos relacionados de cada REP (UUID factura, moneda, parcialidad,
     saldo anterior, importe pagado, insoluto, monto del pago y columna **Alertas REP**
     con los códigos del archivo) con búsqueda, filtros por moneda DR, alertas del REP y
     rango de fechas Desde/Hasta, y ordenamiento por fecha, monto, importe pagado o
     archivo.
   - **Alertas**: regla, código, severidad, archivo, UUID/facturas y mensaje; filtros por
     regla, severidad y texto, con **Limpiar filtros** propio; columnas Regla, Código,
     Severidad y Archivo ordenables con un clic (`aria-sort`). Los UUID con factura
     relacionada son enlaces que abren su detalle en la pestaña Facturas. Arriba se muestra un resumen clicable por regla (R01–R12)
     con el conteo de alertas para filtrar con un clic. El botón **Imprimir / PDF** abre
     la impresión del navegador con estilos `@media print` que ocultan los controles e
     imprimen las tres vistas (Facturas, Pagos y Alertas) con encabezados de sección.
4. Pulsa **Exportar Excel (.xlsx)** para descargar el libro de 3 hojas, **Exportar JSON**
   para obtener el resultado completo en `rep-check/conciliacion/v1`, **Copiar resumen**
   para copiar un resumen en texto plano o **Imprimir / PDF** para imprimir las tres
   vistas.

### Qué significa “SIN_REP”

Una factura PPD sin complemento de pago en los archivos cargados se marca
**SIN REP en estos archivos**. **No es un incumplimiento**: el REP pudo no incluirse en la
carpeta o la factura puede estar pendiente de cobro. El XML tampoco indica si una factura
o un complemento fueron cancelados después de emitirse; esta herramienta no sustituye la
consulta de estatus en el SAT ni constituye asesoría fiscal.

### Alcance

- **Sí:** CFDI 4.0 factura Ingreso (`I`) y Egreso (`E`, notas de crédito para revisión);
  Complemento de Pago Pagos 2.0 (`P`), cruce por UUID, parcialidades secuenciales, un REP
  con varios pagos o pagando varias facturas, moneda MXN y extranjera con tipo de cambio.
- **No:** CFDI 3.3, Pagos 1.0 y nómina (el revisor sí los lee), descarga del SAT, consulta de
  cancelados, backend, cuentas, cobro o envío de datos.

## Preguntas frecuentes

**¿Mis XML se suben a algún servidor?** No. Todo el parseo, cruce y exportación corre
en tu navegador (Web Worker). La CSP de producción fija `connect-src 'none'` y la e2e
de privacidad verifica cero peticiones de red al procesar y exportar.

**¿Qué significa cada estado?** `PAGADA` (pagada por completo), `PARCIAL` (con saldo),
`SIN_REP` (no hay REP de esa factura en estos archivos; no es incumplimiento), `NO_PPD`
(no requiere REP), `EXCEDIDA` (pagos mayores al total) y `REVISAR` (tiene alertas).
Pasa el cursor o el foco por el badge para ver la ayuda contextual.

**¿Cómo calcula los saldos?** Con `Decimal` exacto: `pagado = Σ ImpPagado` (convertido
a MXN con `EquivalenciaDR` en moneda extranjera) y `saldo = total − pagado`; tolerancia
absoluta de 0.01 para diferencias de redondeo.

**¿Qué hago si una factura queda en `REVISAR`?** Abre **Ver** en la fila para ver pagos
aplicados, alertas y notas de crédito; revisa la pestaña **Alertas** y consulta el
fundamento de cada regla en [`RULES.md`](RULES.md).

**¿Por qué no detecta facturas canceladas?** El XML no incluye el estatus de
cancelación vigente en el SAT; la herramienta concilia los comprobantes que cargas.
Ver [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

**¿Qué comprobantes soporta?** CFDI 4.0 Ingreso/Egreso (facturas y notas de crédito)
y Complemento de Pago Pagos 2.0 (REP). CFDI 3.3 / Pagos 1.0 se reportan como no
soportados.

**¿Puedo cargar una carpeta o un ZIP?** Sí: arrastra una carpeta, usa “Seleccionar
carpeta” o carga un `.zip` (se expande en memoria, solo entradas `.xml`, con límites
anti zip-bomb). **Descargar demo ZIP** genera un ZIP de prueba local de 65 XML.

**¿Cómo exporto resultados?** **Exportar Excel** genera 3 hojas (Resumen y Facturas,
Pagos, Alertas) con totales consistentes; **Exportar JSON** sigue el contrato
[`docs/schema-conciliacion-v1.json`](docs/schema-conciliacion-v1.json); **Copiar
resumen** copia texto plano; **Imprimir / PDF** imprime las tres vistas.

**¿Funciona sin conexión?** Una vez cargada la página, todo el procesamiento es local.
No hay service worker: para abrir la app necesitas cargar el sitio o servir `dist/`
en local; las exportaciones tampoco requieren red.

**¿Sustituye una revisión fiscal?** No. Es una herramienta de apoyo determinista;
no sustituye asesoría fiscal ni la consulta de estatus en el SAT.

## Capturas

Datos de la demo sintética (30 casos ficticios, 65 XML). Capturas generadas con
Playwright sobre el build de producción.

| Vista clara | Vista oscura automática |
|---|---|
| ![Vista clara](docs/screenshots/light.jpg) | ![Vista oscura](docs/screenshots/dark.jpg) |

| Alertas y resumen por regla | Móvil (390 × 844) |
|---|---|
| ![Alertas y reglas](docs/screenshots/alerts.jpg) | ![Vista móvil](docs/screenshots/mobile.jpg) |

| Pagos con filtro de alertas REP | |
|---|---|
| ![Pagos con alertas REP](docs/screenshots/payments.jpg) | |

| Detalle por factura (pagos y nota de crédito) |
|---|
| ![Detalle por factura](docs/screenshots/invoice-detail-nc.jpg) |

## Privacidad

Reglas en versión **1.2.0** (verificadas contra la documentación oficial del SAT; ver
`RULES.md`). El procesamiento es local y **cero peticiones de red al procesar o exportar**. El build de
producción incluye una **Content-Security-Policy** estricta con `connect-src 'none'`,
`script-src 'self'` y `worker-src 'self'` (inyectada por un plugin de Vite solo en build;
no afecta al servidor de desarrollo). Consulta [PRIVACY.md](PRIVACY.md). La prueba e2e
`privacidad: cero peticiones de red...` lo verifica escuchando todos los eventos
`request` de Playwright durante la carga de XML y la exportación, comprobando la meta
CSP y que un `fetch()` externo queda bloqueado.

## Desarrollo

Requisitos: Node 20+ (probado con Node 24), npm y Python 3 (solo para regenerar fixtures).

```bash
npm install
npm run dev            # servidor local Vite
npm test               # 240 pruebas unitarias (Vitest)
npm run build          # TypeScript + build de producción a dist/
npm run test:e2e       # Playwright contra dist/ (requiere build previo)
npm run test:coverage  # cobertura V8 del motor con umbrales 95/90/95/95
npm run stress         # estrés/fuzz determinista (4,000 XML mutados + 8,000 facturas)
npm run audit          # npm audit (0 vulnerabilidades)
npm run docs:check     # consistencia de enlaces, métricas, STATUS y artefactos
npm run verify         # verificación completa (equivale a bash scripts/verify.sh)
npm run smoke:live     # suite de 35 comprobaciones contra el sitio publicado
npm run fixtures       # regenera los 30 fixtures sintéticos y manifest.json
npm run screenshots    # regenera docs/screenshots con Playwright y la demo sintética
npm run deploy         # publica dist/ en la rama gh-pages (GitHub Pages)
```

### Estructura

```
src/engine/
  decimal.ts        Decimal exacto, tolerancia 0.01 y parseo estricto de montos
  types.ts          Tipos del dominio y del resultado de conciliación
  rules.ts          Metadatos de las 12 reglas (R01–R12)
  parser.ts         Parser CFDI 4.0 y Pagos 2.0 con fast-xml-parser; nunca lanza por XML roto
  zip.ts            Expansión segura de .zip en memoria (solo XML, límites anti zip-bomb)
  demoZip.ts        Generación local del ZIP con los 65 XML sintéticos de la demo
  reconcile.ts      Motor determinista: cruce por UUID, parcialidades, totales y resumen
  details.ts        Detalle puro por factura: pagos aplicados, alertas y notas de crédito
  sort.ts           Ordenamiento estable de facturas con Decimal y claves validadas
  paymentView.ts    Aplanado, filtros y orden de los documentos de Pagos
  invoiceView.ts    Filtros puros de Facturas (texto, estado, moneda, alertas, fechas)
  alertSummary.ts   Resumen determinista de alertas por regla (R01–R12)
  alertSort.ts      Ordenamiento estable de alertas (regla, código, severidad, archivo)
  exportExcel.ts    Libro Excel de 3 hojas (datos, estilos y neutralización de fórmulas)
  exportJson.ts     Exportación JSON determinista del resultado (schema v1)
  exportText.ts     Resumen en texto plano determinista para copiar al portapapeles
  xlsxWriter.ts     Escritor OOXML/ZIP propio con fflate (sin ExcelJS en runtime)
src/worker/
  rep.worker.ts     Web Worker: lee archivos, reporta progreso y ejecuta el motor
  protocol.ts       Tipos de mensajes del worker
src/main.ts         UI accesible: drag & drop de carpeta, inputs, demo, tablas y filtros
src/style.css       Estilos responsivos sin recursos externos
fixtures/
  generate.py       Generador determinista de 30 casos sintéticos
  manifest.json     Resultado esperado por caso
  xml/<caso>/*.xml  65 XML sintéticos
stress/             Suite de estrés/fuzz separada (npm run stress): XML mutados, lotes aleatorios y 8,000 facturas
tests/              Pruebas unitarias (Vitest): decimales, parser, reglas, fixtures, Excel,
                    ordenamiento, detalles, propiedades aleatorias, invariantes, ZIP, fuzz,
                    tolerancia, estáticos y rendimiento
e2e/                Pruebas Playwright: demo, filtros/fechas/limpiar, Excel/JSON/ZIP,
                    detalle y enlaces, privacidad/CSP, paginación, rendimiento y
                    accesibilidad WCAG 2 A/AA con axe-core
public/privacidad.html Página estática de privacidad publicada en el sitio
scripts/verify.sh   Verificador independiente del proyecto
scripts/deploy.sh   Build + publicación de dist/ en gh-pages
RULES.md            Las 12 reglas SAT con fundamento, códigos y comportamiento
PRIVACY.md          Política de privacidad y método de verificación
SECURITY.md         Modelo de amenazas, controles de seguridad y cadena de suministro
KNOWN_ISSUES.md     Limitaciones y fallas conocidas
CHANGELOG.md        Bitácora de rondas de mejora
docs/ARQUITECTURA.md Arquitectura técnica, flujo de datos y decisiones
docs/TRAZABILIDAD.md Matriz requisito→implementación→prueba/evidencia
docs/GUIA-RAPIDA.md  Guía de uso paso a paso con estados, exportaciones y problemas comunes
docs/OPERACION.md   Runbook: desarrollo, pruebas, deploy, troubleshooting y release
docs/DEPENDENCIAS.md Dependencias runtime/dev, licencias y cadena de suministro
docs/schema-conciliacion-v1.json Contrato JSON Schema (draft-07) validado con Ajv
public/manifest.webmanifest + public/icon.svg  Metadatos e ícono local de la app
scripts/screenshots.mjs Generador reproducible de capturas de la UI
scripts/smoke-live.mjs  Smoke suite de 35 comprobaciones contra el sitio publicado
METRICS.md          Bitácora de métricas por ronda
metrics.jsonl       Métricas en JSON por línea
STATUS.json         Estado actual del proyecto y URL desplegada
INFORME-FINAL.md    Informe final con métricas y evidencia
```

### Motor de conciliación

1. Ordena los archivos por nombre y procesa solo `.xml` (los demás se ignoran).
2. Parsea cada archivo con `fast-xml-parser` (`removeNSPrefix`, validación XML previa).
   XML roto, versión distinta de 4.0, timbre ausente, campos faltantes o REP inválido se
   reportan como error de archivo sin abortar el lote.
3. Deduplica UUID conservando el primer archivo (orden alfabético) y emite aviso.
4. Cruza cada `DoctoRelacionado.IdDocumento` contra el UUID de las facturas de ingreso.
5. Aplica R02–R12 (RFC, saldo insoluto, secuencia de parcialidades, sobrepagos, moneda y
   tipo de cambio, totales del REP, fecha de pago y notas de crédito) y calcula
   `pagado` y `saldo = total − pagado` con `Decimal`.
6. Asigna estado (`PAGADA`, `PARCIAL`, `SIN_REP`, `NO_PPD`, `EXCEDIDA`, `REVISAR`) y
   construye el resumen (solo montos MXN en totales agregados para no mezclar monedas).
7. La UI renderiza inicialmente 300 filas por tabla con botón “Mostrar más” (+300)
   para mantener el navegador ágil en lotes grandes.

### Rendimiento

Medición de referencia en este equipo (2026-12-30):

| Prueba | Resultado |
|---|---|
| Motor (`processXmlFiles`) con 5,000 XML sintéticos | ~0.56 s (< 10 s) |
| UI completa (drop de 5,000 XML, Web Worker, tabla y resumen) | ~0.8 s (< 10 s) |
| Exportación XLSX del lote de 5,000 XML (3 hojas) | ~216 ms (< 5 s) |

Ambas métricas se verifican automáticamente:
`tests/performance.test.ts` y `e2e/app.spec.ts` (prueba “rendimiento UI”).

### Excel exportado

Libro `.xlsx` con exactamente 3 hojas:

1. **Resumen y Facturas** — resumen de conteos y totales MXN + tabla de facturas con
   fila `TOTAL (MXN)`. Los totales usan la misma función exacta que el resumen en pantalla.
2. **Pagos** — una fila por nodo `Pago` (monto, monedas, doctos, alertas del REP) con
   total MXN, seguida del detalle de cada `DoctoRelacionado`.
3. **Alertas** — una fila por alerta (regla, código, severidad, archivo, UUID/facturas,
   mensaje) y total de alertas.

### Contrato JSON

El archivo que descarga **Exportar JSON** sigue el contrato
[`docs/schema-conciliacion-v1.json`](docs/schema-conciliacion-v1.json) (JSON Schema
draft-07, schema `rep-check/conciliacion/v1`). Se valida con Ajv en las pruebas
unitarias y en la e2e de exportación JSON.

Las celdas de texto provenientes de XML o nombres de archivo que empiezan con `=`, `+`,
`-`, `@`, tabulador, CR o LF se neutralizan anteponiendo un apóstrofo para evitar
inyección de fórmulas. El XLSX se genera con un escritor OOXML propio sobre `fflate` (celdas
`inlineStr`, estilos, anchos, paneles congelados y autofiltro), por lo que el bundle
principal queda en ~315 kB (~68 kB gzip). ExcelJS se usa solo como lector independiente
en las pruebas.

### Fixtures sintéticos

`fixtures/generate.py` es determinista y **no** usa datos reales: RFC genéricos
(`AAA010101AAA`, `BBB010101BBB`), nombres con “SIN DATOS REALES”, UUID sintéticos y
sellos `c2VsbG8tc2ludGV0aWNv` (“hello sintetico”). Cada caso tiene su resultado esperado
en `fixtures/manifest.json`; `python3 fixtures/generate.py --check` verifica
sincronización y una prueba unitaria lo comprueba. Cubren las 12 reglas, XML roto,
versión 3.3, Pagos 1.0, campos faltantes, UUID duplicado, UUID huérfano, sobrepago,
parcialidades, moneda extranjera, REP multi-pago, REP multi-factura y nota de crédito.

### Verificación

`npm audit` reporta **0 vulnerabilidades**. La cobertura V8 del motor (`src/engine/`)
es **98.84% de sentencias, 94.73% de ramas, 100% de funciones y 99.51% de líneas**
(con umbrales mínimos en `vitest.config.ts`: 95% stmts/funcs/lines, 90% ramas).
La accesibilidad se verifica con `@axe-core/playwright` (WCAG 2 A/AA) sobre la pantalla
inicial, resultados, detalle, pagos y alertas. `bash scripts/verify.sh` ejecuta, en orden:

1. `npm test` (Vitest)
2. `npm run build` y comprueba `dist/index.html`
3. `npm run test:e2e` (Playwright)
4. Valida `STATUS.json`, `metrics.jsonl` (≥3 líneas), documentos requeridos y URL de deploy
5. Descarga la URL publicada y exige HTTP 200 con texto esperado

La verificación completa se ejecuta con `npm run build` antes de e2e.

## Licencia / uso

Proyecto personal de DiegoCraft26 con fines de conciliación técnica. Ver
[KNOWN_ISSUES.md](KNOWN_ISSUES.md) y [PRIVACY.md](PRIVACY.md). No sustituye asesoría
fiscal.
