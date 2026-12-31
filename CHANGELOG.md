# Changelog — rep-check

## 2.0.0 — Revisor de CFDI por lote (2026-12-31)

- **Nuevo revisor**, que es la página principal: separa por cliente y en emitidas y recibidas, 20 alertas con
  qué hacer y fuente, totales por mes, IVA por flujo, RESICO, nómina y deducciones personales.
- **Cruce con la lista 69-B y la metadata del SAT** que cargue la persona. El sitio no las incluye.
- **Excel profesional** de hasta 14 hojas y **reporte imprimible** por cliente con el nombre del despacho.
- **Demo nueva** de tres clientes inventados y página `presentacion.html`.
- **La conciliación PPD contra REP** no cambia sus reglas (1.2.0) y pasa a la sección `#rep`. Cada XML se
  lee una sola vez para las dos secciones. La nómina, el traslado y los acuses ya no cuentan como error ahí.
- **ZIP:** los límites suben a 120 MB comprimidos y 300 MB descomprimidos.
- **Pendiente:** correr las pruebas e2e (48) en un equipo con Chromium y rehacer las capturas.

## Reglas 1.2.0 — Auditoría contra la guía y la matriz del SAT (2026-12-31)

- **R04 estaba invertida:** exigía que el REP lo emitiera el cliente. Lo emite quien cobra.
- **R10:** `MontoTotalPagos` se compara en MXN; se usan los límites de la guía entre divisas;
  el monto sin aplicar se avisa aparte y se cruzan los impuestos del REP con la factura.
- **Falsos “todo bien” cerrados:** importes negativos, equivalencia 1.009, UUID repetido con
  otro contenido, REP y facturas sustituidos, anticipos, dos complementos Pagos,
  `MetodoPago` inválido, PPD con forma de pago distinta de 99, divisa con tipo de cambio 1,
  archivos rechazados que mencionan una factura, comprimidos sin
  abrir y XML que no están en UTF-8.
- **Excel:** `EquivalenciaDR` y `TipoCambioP` se exportan completos (antes a 2 decimales).
- **Fixtures:** RFC, impuestos y totales corregidos según la guía; mismos resultados esperados.
- **Pendiente:** e2e y cifras de `STATUS.json`/`METRICS.md` no se actualizaron en esta ronda.

## Ronda 117 — Cierre final (2026-12-30, >=18:25 CST)

- **Estado:** objetivo cumplido y verificado; MVP completo desplegado en GitHub
  Pages y segunda pasada de calidad cerrada.
- **Verificación final:** clon limpio del commit final `58fcdb7` (`clean-clone-verify-final.log`):
  `FIXTURES OK`, `npm ci`, `npm audit` 0, `npm test` 240/240, cobertura 98.84% /
  94.73% / 100% / 99.51%, `npm run stress` 4/4, build JS 315.23 kB / 68.87 kB gzip,
  `npm run test:e2e` 39/39 y `bash scripts/verify.sh` → `VERIFY OK`.
- **Estabilidad final:** e2e `--repeat-each=22` → **858/858** en 10.8 min
  (`e2e-repeat22-final.log`).
- **Evidencia:** `INFORME-FINAL.md`, `STATUS.json`, `METRICS.md`, `metrics.jsonl`,
  `clean-clone-verify-final.log`, `verify-final.log` y `e2e-repeat22-final.log`.

## Ronda 116 (2026-12-30, e2e 22× 858/858 y CI 52865687646)

- **Estabilidad:** `--repeat-each=22` → **858/858** en 10.8 min
  (`e2e-repeat22-ronda116.log`). **Smoke live:** 35/35 (`live-suite-ronda116.log`).
- **CI:** run `52865687646` del commit `f7f6383` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 115 (2026-12-30, clon limpio 8d94add y e2e 22× 858/858)

- **Clon limpio del repo público (commit `8d94add`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.73% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda115.log`). Temporal eliminado.
- **Estabilidad:** `--repeat-each=22` → **858/858** en 10.9 min
  (`e2e-repeat22-ronda115.log`). **Smoke live:** 35/35 (`live-suite-ronda115.log`).
- **CI:** run `52863576033` del commit `8d94add` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 114 (2026-12-30, clon limpio 3a9c5ff y e2e 16× 624/624)

- **Clon limpio del repo público (commit `3a9c5ff`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.73% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda114.log`). Temporal eliminado.
- **Estabilidad:** `--repeat-each=16` → **624/624** en 7.9 min
  (`e2e-repeat16-ronda114.log`). **Smoke live:** 35/35 (`live-suite-ronda114.log`).
- **CI:** run `52861906442` del commit `3a9c5ff` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 113 (2026-12-30, CI 52859421686 consolidado y estabilidad e2e)

- **CI:** run `52859421686` del commit `25c3262` → **success**; documentado en
  `INFORME-FINAL.md` junto a los runs previos.
- **Estabilidad:** e2e `--repeat-each=16` → **624/624** en 7.9 min sin fallos
  intermitentes (`e2e-repeat16-ronda113.log`). **Smoke live:** 35/35 (`live-suite-ronda113.log`).
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 112 (2026-12-30, clon limpio 121a0c7 y CI 52856704604 consolidados)

- **Evidencia consolidada:** `INFORME-FINAL.md` documenta el clon limpio ronda 111
  (`121a0c7`; 240/240, cobertura 98.84% / 94.73% / 100% / 99.51%, stress 4/4, build
  315.23 kB / 68.87 kB gzip, 39/39 e2e) y los runs CI `52856704604` (`121a0c7`) y
  `52859131149` (`750df0a`) → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y
  **39/39** e2e.

## Ronda 111 (2026-12-30, clon limpio 121a0c7 y e2e 14× 546/546)

- **Clon limpio del repo público (commit `121a0c7`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.73% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda111.log`). Temporal eliminado.
- **Estabilidad:** `--repeat-each=14` → **546/546** en 6.9 min
  (`e2e-repeat14-ronda111.log`). **Smoke live:** 35/35 (`live-suite-ronda111.log`).
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 110 (2026-12-30, clon limpio ab7545b y e2e 14× 546/546)

- **Clon limpio del repo público (commit `ab7545b`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.73% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda110.log`). Temporal eliminado.
- **Estabilidad:** `--repeat-each=14` → **546/546** en 6.9 min
  (`e2e-repeat14-ronda110.log`). **Smoke live:** 35/35 (`live-suite-ronda110.log`).
- **CI:** run `52854397207` del commit `ab7545b` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 109 (2026-12-30, clon limpio fa36a88 y CI 52853078350)

- **Clon limpio del repo público (commit `fa36a88`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.73% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda108.log`). Temporal eliminado.
- **Smoke live:** 35/35 (`live-suite-ronda108.log`).
- **CI:** run `52853078350` del commit `fa36a88` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 108 (2026-12-30, clon limpio 19d38a3 y CI 52852716883 consolidados)

- **Evidencia consolidada:** `INFORME-FINAL.md` documenta el clon limpio ronda 107
  (`19d38a3`; 240/240, cobertura 98.84% / 94.73% / 100% / 99.51%, stress 4/4, build
  315.23 kB / 68.87 kB gzip, 39/39 e2e) y el run CI `52852716883` (`12985a2`) →
  **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y
  **39/39** e2e.

## Ronda 107 (2026-12-30, clon limpio 19d38a3, e2e 12× 468/468 y CI 52850410955)

- **Clon limpio del repo público (commit `19d38a3`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.73% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda107.log`). Temporal eliminado.
- **Estabilidad:** `--repeat-each=12` → **468/468** en 5.9 min
  (`e2e-repeat12-ronda107.log`). **Smoke live:** 35/35 (`live-suite-ronda107.log`).
- **CI:** run `52850410955` del commit `19d38a3` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 106 (2026-12-30, CI 52850130730 y consolidación de evidencia)

- **CI:** run `52850130730` del commit `c524bc9` → **success**; documentado en
  `INFORME-FINAL.md` junto al clon limpio `c01b10c` (240/240, cobertura 98.84% /
  94.73% / 100% / 99.51%, stress 4/4, build 315.23 kB / 68.87 kB gzip, 39/39 e2e).
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y
  **39/39** e2e.

## Ronda 105 (2026-12-30, clon limpio c01b10c y e2e 12× 468/468)

- **Clon limpio del repo público (commit `c01b10c`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.73% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda105.log`). Temporal eliminado.
- **Estabilidad:** `--repeat-each=12` → **468/468** en 6.0 min
  (`e2e-repeat12-ronda105.log`). **Smoke live:** 35/35 (`live-suite-ronda105.log`).
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 104 (2026-12-30, clon limpio 5d8bd9f y CI 52846543159)

- **Clon limpio del repo público (commit `5d8bd9f`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.73% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda103.log`). Temporal eliminado.
- **Smoke live:** 35/35 (`live-suite-ronda103.log`).
- **CI:** run `52846543159` del commit `5d8bd9f` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 103 (2026-12-30, clon limpio 2cdab0a con cobertura 94.73% y CI 52846141662)

- **Clon limpio del repo público (commit `2cdab0a`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.73% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda102.log`). Temporal eliminado.
- **Smoke live:** 35/35 (`live-suite-ronda102.log`).
- **CI:** run `52846141662` del commit `2cdab0a` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 102 (2026-12-30, ramas extra cubiertas y e2e 12× 468/468)

- **Cobertura de ramas ampliada:** aserciones añadidas a pruebas existentes para
  severidad desconocida (`alertSort`), orden por fecha sin `sortDir` (`paymentView`),
  nombre vacío (`demoZip`) y hoja sin columnas (`xlsxWriter`); cobertura motor
  **98.84% stmts / 94.73% ramas / 100% funcs / 99.51% líneas**; **240/240**
  unitarias y **39/39** e2e.
- **Estabilidad:** `npx playwright test --repeat-each=12` → **468/468** en 5.9 min
  (`e2e-repeat12-ronda102.log`).
- **Docs:** README, INFORME, KNOWN_ISSUES, ARQUITECTURA, TRAZABILIDAD, OPERACION,
  DEPENDENCIAS, SECURITY, PLAN, CHANGELOG, METRICS y STATUS.

## Ronda 101 (2026-12-30, e2e 12× repetido 468/468, smoke 35/35 y clon limpio 92d57b2)

- **Estabilidad e2e:** `npx playwright test --repeat-each=12` → **468/468** (39×12)
  en 5.9 min, sin fallos intermitentes (`e2e-repeat12-ronda101.log`).
- **Clon limpio del repo público (commit `92d57b2`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.29% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda101.log`). Temporal eliminado.
- **Smoke live:** 35/35 (`live-suite-ronda101.log`).
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 100 (2026-12-30, e2e 10× repetido 390/390, smoke 35/35 y clon limpio c550b54)

- **Estabilidad e2e:** `npx playwright test --repeat-each=10` → **390/390** (39×10)
  en 5.0 min, sin fallos intermitentes (`e2e-repeat10-ronda100.log`).
- **Clon limpio del repo público (commit `c550b54`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.29% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda100.log`). Temporal eliminado.
- **Smoke live:** 35/35 (`live-suite-ronda100.log`).
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 99 (2026-12-30, e2e 8× repetido 312/312, smoke 35/35 y clon limpio 93d0174)

- **Estabilidad e2e:** `npx playwright test --repeat-each=8` → **312/312** (39×8)
  en 3.9 min, sin fallos intermitentes (`e2e-repeat8-ronda99.log`).
- **Clon limpio del repo público (commit `93d0174`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.29% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda99.log`). Temporal eliminado.
- **Smoke live:** 35/35 (`live-suite-ronda99.log`).
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 98 (2026-12-30, e2e 6× repetido 234/234, smoke 35/35 y clon limpio 1a58750)

- **Estabilidad e2e:** `npx playwright test --repeat-each=6` → **234/234** (39×6)
  en 3.1 min, sin fallos intermitentes (`e2e-repeat6-ronda98.log`).
- **Clon limpio del repo público (commit `1a58750`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.29% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda98.log`). Temporal eliminado.
- **Smoke live:** 35/35 (`live-suite-ronda98.log`).
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 97 (2026-12-30, e2e 4× repetido 156/156, smoke 35/35 y clon limpio 0f978c9)

- **Estabilidad e2e:** `npx playwright test --repeat-each=4` → **156/156** (39×4)
  en 2.0 min, sin fallos intermitentes (`e2e-repeat4-ronda97.log`).
- **Clon limpio del repo público (commit `0f978c9`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.29% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda97.log`). Temporal eliminado.
- **Smoke live:** 35/35 (`live-suite-ronda97.log`).
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 96 (2026-12-30, clon limpio 240/39, smoke 35/35 y e2e 2×)

- **Clon limpio del repo público (commit `15542f1`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.29% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB / 68.87 kB gzip, CSS 15.14 kB,
  worker 126.90 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda96.log`). Temporal eliminado.
- **Smoke live:** 35/35 (`live-suite-ronda96.log`). **Estabilidad:** 2× e2e 39/39
  (~29.9 s, UI 781–789 ms; `stability-e2e-ronda96.log`).
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 95 (2026-12-30, aceptación en vivo del sitio publicado y capturas)

- **Aceptación live (Playwright contra GitHub Pages):** título, demo (30 facturas,
  26 REP, 24 alertas, 65 XML en 0.02 s), totales del resumen ($324,800 / $261,400 /
  $51,800), descarga Excel válida (15,161 bytes, ZIP `PK`), JSON con esquema
  `rep-check/conciliacion/v1` (30 facturas, 69,829 bytes), filtro RFC (30 filas),
  24 alertas, **0 peticiones externas**, zoom 200% sin overflow y 0 errores de
  consola (`live-acceptance-ronda95.log`).
- **Capturas:** 6 capturas regeneradas con el build actual.
- **Docs:** CHANGELOG, INFORME, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 94 (2026-12-30, clon limpio e8b8141 con validación de fechas y XLSX determinista)

- **Clon limpio del repo público (commit `e8b8141`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 240/240; cobertura → 98.84% / 94.29% / 100% / 99.51%;
  `npm run stress` → 4/4; build OK (JS 315.23 kB, CSS 15.14 kB, worker 126.90 kB);
  `npm run test:e2e` → 39/39; `bash scripts/verify.sh` → `VERIFY OK`
  (`clean-clone-verify-ronda93.log`). Temporal eliminado.
- **Smoke live:** 35/35 (`live-suite-ronda93.log`).
- **CI:** run `52835624073` del commit `e8b8141` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **240/240** unitarias y **39/39** e2e.

## Ronda 93 (2026-12-30, determinismo real del XLSX: mtime fijo en el ZIP)

- **Bug real detectado por el test de determinismo durante `verify.sh`:** `buildXlsx`
  usaba la hora actual como `mtime` del ZIP; dos exportaciones en segundos distintos
  diferían en 1 byte (cabecera MS-DOS). Se fija `mtime: new Date(2000, 0, 1)` en
  `fflate.zipSync`; el test ahora verifica también la cabecera (fecha 0x2821, hora 0)
  además de comparar bytes. **Exportación XLSX byte-a-byte determinista.**
- **Pruebas/cobertura:** **240/240** unitarias y **39/39** e2e; cobertura 98.84% stmts /
  94.29% ramas / 100% funcs / 99.51% líneas.
- **Build:** JS 315.23 kB (68.87 kB gzip), worker 126.90 kB, CSS 15.14 kB.
- **Docs:** CHANGELOG, INFORME, METRICS y STATUS.

## Ronda 92 (2026-12-30, validación de fechas CFDI/Pagos)

- **Endurecimiento del parser:** `Fecha` (factura y comprobante P) y `FechaPago`
  (Pago) exigen `AAAA-MM-DDThh:mm:ss` y fecha de calendario real; se rechazan
  formatos como `10/01/2026`, días inexistentes (`2026-02-30`), horas 25, etc. con
  `R01:CAMPOS_FALTANTES` / `R03:REP_INCOMPLETO`. Año bisiesto y `23:59:59` válidos.
  Documentado en `RULES.md`; +1 unitaria (5 casos) → **240/240** unitarias y
  **39/39** e2e.
- **Cobertura motor:** 98.84% stmts / 94.29% ramas / 100% funcs / 99.51% líneas.
  Build: JS 315.20 kB (68.85 kB gzip), worker 126.91 kB, CSS 15.14 kB.
- **Docs:** RULES, README, INFORME, KNOWN_ISSUES, ARQUITECTURA, TRAZABILIDAD,
  OPERACION, DEPENDENCIAS, SECURITY, PLAN, CHANGELOG, METRICS y STATUS.

## Ronda 91 (2026-12-30, clon limpio 239/39, smoke 35/35 y e2e 2×)

- **Clon limpio del repo público (commit `dfd6ff0`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 239/239; cobertura → 98.83% / 94.12% / 100% / 99.50%;
  `npm run stress` → 4/4; build OK (JS 314.72 kB / 68.64 kB gzip, CSS 15.14 kB,
  worker 126.42 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda91.log`). Temporal eliminado.
- **Smoke live:** 35/35 (`live-suite-ronda91.log`). **Estabilidad:** 2× e2e 39/39
  (~30.5 s, rendimiento UI 800–810 ms; `stability-e2e-ronda91.log`).
- **Docs:** CHANGELOG, INFORME, METRICS y STATUS. **239/239** unitarias y **39/39** e2e.

## Ronda 90 (2026-12-30, auditoría de higiene del repo y smoke live)

- **Higiene del repo:** 163 archivos versionados; 6 capturas (máx. 148 kB) y
  `package-lock.json` (104 kB) son los mayores; sin nombres sospechosos
  (`.env`, `.pem`, `.key`, secretos, tokens); 30 casos/65 XML sintéticos con
  `synthetic_only=true` y marcadores sintéticos (`SIN DATOS REALES`, RFC genéricos,
  sello `c2VsbG8tc2ludGV0aWNv`); `git status` limpio (`repo-hygiene-ronda90.log`).
- **Auditoría repetida:** `fixtures --check` → `FIXTURES OK`; `npm audit` 0;
  `npm run stress` → 4/4; `npm run smoke:live` → **35/35** (`live-suite-ronda90.log`,
  `full-audit-ronda90.log`).
- **Docs:** CHANGELOG, INFORME, METRICS y STATUS. **239/239** unitarias y **39/39** e2e.

## Ronda 89 (2026-12-30, clon limpio 239/39, smoke 35/35 y CI 52832792403)

- **Clon limpio del repo público (commit `45dd9d3`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 239/239; cobertura → 98.83% / 94.12% / 100% / 99.50%;
  `npm run stress` → 4/4; build OK (JS 314.72 kB / 68.64 kB gzip, CSS 15.14 kB,
  worker 126.42 kB); `npm run test:e2e` → 39/39; `bash scripts/verify.sh` →
  `VERIFY OK` (`clean-clone-verify-ronda89.log`). Temporal eliminado.
- **Smoke live:** `npm run smoke:live` → **35/35** (`live-suite-ronda89.log`).
- **CI:** run `52832792403` del commit `45dd9d3` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **239/239** unitarias y **39/39** e2e.

## Ronda 88 (2026-12-30, atajos / y Escape para búsquedas)

- **Atajos de teclado:** `/` (fuera de campos editables, con resultados cargados y sin
  modificadores) cambia a Facturas y enfoca su búsqueda; `Escape` limpia la búsqueda de
  Facturas, Pagos o Alertas conservando el foco. El placeholder de búsqueda indica `/`.
  Nuevo e2e (39/39): `/` desde Alertas, escritura, `Escape`, `/` literal dentro del
  campo y `Escape` en Pagos; **239/239** unitarias.
- **Build:** JS 314.72 kB (68.64 kB gzip), CSS 15.14 kB. Cobertura 98.83% / 94.12% /
  100% / 99.50%.
- **Docs:** README, GUIA-RAPIDA, ARQUITECTURA, TRAZABILIDAD, OPERACION, DEPENDENCIAS,
  KNOWN_ISSUES, PLAN, INFORME, SECURITY, CHANGELOG, METRICS y STATUS.

## Ronda 87 (2026-12-30, fix de reflow 200% detectado por CI)

- **Fix real de accesibilidad (WCAG 1.4.4/1.4.10):** la nueva prueba de zoom de
  texto 200% falló en CI (overflow 25 px con fuentes de Ubuntu); se corrigió CSS:
  `.summary-grid` usa `minmax(min(165px, 100%), 1fr)`, y `.stat`, `.status-bar` y
  `.pill` añaden `min-width: 0` / `overflow-wrap: anywhere` / `max-width: 100%`.
  Verificado local e en CI → **38/38** e2e; **239/239** unitarias.
- **CI:** run `52832024978` del commit `bc536c9` → **success**.
- **Deploy:** CSS 15.14 kB / JS 314.02 kB en GitHub Pages; smoke live del fix de zoom
  y suite 35/35 OK.
- **Docs:** CHANGELOG, INFORME, METRICS y STATUS.

## Ronda 86 (2026-12-30, zoom de texto 200% sin desbordamiento)

- **Nuevo e2e:** con `html { font-size: 200% }` a 1280 px verifica que no hay
  desbordamiento horizontal en inicio, demo, Facturas, Pagos y Alertas, y que la UI
  sigue usable → **38/38** e2e; **239/239** unitarias.
- **Docs:** README, CHANGELOG, ARQUITECTURA, TRAZABILIDAD, OPERACION, DEPENDENCIAS,
  KNOWN_ISSUES, PLAN, INFORME, SECURITY, METRICS y STATUS.

## Ronda 85 (2026-12-30, actualización de SECURITY.md)

- **`SECURITY.md` al día:** versión de reglas `1.1.0`; descripción de la e2e de
  privacidad ampliada (0 red, CSP, `fetch` externo bloqueado, storage 0 y script
  inline bloqueado); versión de auditoría de dependencias (revisada en cada ronda);
  CI actual con fixtures, cobertura, estrés, build, Playwright, e2e y actions v7;
  lockfile v3 con 209 paquetes.
- **Docs:** SECURITY, CHANGELOG, METRICS y STATUS. **239/239** unitarias y
  **37/37** e2e.

## Ronda 84 (2026-12-30, clon limpio 239/37, smoke 35/35 y CI 52830231487)

- **Clon limpio del repo público (commit `0bbd3f2`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 239/239; cobertura → 98.83% / 94.12% / 100% / 99.50%;
  `npm run stress` → 4/4; build OK (JS 314.02 kB, CSS 15.02 kB, worker 126.42 kB);
  `npm run test:e2e` → 37/37; `bash scripts/verify.sh` → `VERIFY OK`
  (`clean-clone-verify-ronda84.log`). Temporal eliminado.
- **Smoke live:** `npm run smoke:live` → **35/35** comprobaciones OK
  (`live-suite-ronda84.log`).
- **CI:** run `52830231487` del commit `0bbd3f2` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **239/239** unitarias y **37/37** e2e.

## Ronda 83 (2026-12-30, filtro por RFC de emisor o receptor)

- **Nuevo filtro RFC en Facturas:** `invoiceMatches` acepta `rfc` (coincidencia exacta
  con emisor o receptor); la barra añade `<select id="invoice-rfc">` con los RFC del
  lote (ordenados), se limpia con “Limpiar filtros” y en navegación/reset; +1 unitaria
  (`invoiceView.test.ts`) y +1 e2e (opciones, filtrado AAA/BBB, combinación con
  búsqueda y limpieza) → **239/239** unitarias y **37/37** e2e.
- **Cobertura motor:** 98.83% stmts / 94.12% ramas / 100% funcs / 99.50% líneas;
  `invoiceView.ts` 100% en todas las métricas.
- **Docs:** README, GUIA-RAPIDA, ARQUITECTURA, TRAZABILIDAD, OPERACION, DEPENDENCIAS,
  KNOWN_ISSUES, PLAN, INFORME, SECURITY, METRICS y STATUS.

## Ronda 82 (2026-12-30, clon limpio 238/36 y CI 52829202700)

- **Clon limpio del repo público (commit `51a2540`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 238/238; cobertura → 98.82% / 94.08% / 100% / 99.50%;
  `npm run stress` → 4/4; build OK (JS 313.12 kB, CSS 15.02 kB, worker 126.42 kB);
  `npm run test:e2e` → 36/36; `bash scripts/verify.sh` → `VERIFY OK`
  (`clean-clone-verify-ronda82.log`). Temporal eliminado.
- **CI:** run `52829202700` del commit `51a2540` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **238/238** unitarias y **36/36** e2e.

## Ronda 81 (2026-12-30, ramas de exportExcel y cobertura 94.08% ramas)

- **Nueva prueba en `tests/branches.test.ts`:** exportExcel con pago sin `doctos`, sin
  `tipoCambioP`, archivo sin alertas y alerta con regla desconocida/sin UUID → sin
  errores, hojas generadas; `exportExcel.ts` alcanza **100% stmts/branches/funcs/lines**
  y cobertura motor **98.82% stmts / 94.08% ramas / 100% funcs / 99.50% líneas** →
  **238/238** unitarias; **36/36** e2e.
- **Docs:** README, INFORME, KNOWN_ISSUES, ARQUITECTURA, TRAZABILIDAD, OPERACION,
  DEPENDENCIAS, SECURITY, CHANGELOG, METRICS y STATUS.

## Ronda 80 (2026-12-30, lote mixto ZIP+XML+no-XML en una carga)

- **Nuevo e2e:** una sola selección con `parcial.zip` (factura + REP dentro), un XML
  suelto (`sin-rep.xml`) y `nota.txt`; verifica `2 factura(s), 1 REP`, “1 archivo(s) no
  XML ignorados”, 2 filas y estados `PARCIAL`+`SIN_REP` → **36/36** e2e;
  **237/237** unitarias.
- **Docs:** README, CHANGELOG, ARQUITECTURA, TRAZABILIDAD, OPERACION, DEPENDENCIAS,
  KNOWN_ISSUES, PLAN, INFORME, SECURITY, METRICS y STATUS.

## Ronda 79 (2026-12-30, clon limpio 237/35 y CI 52828015363)

- **Clon limpio del repo público (commit `317f171`):** `FIXTURES OK`; `npm ci`;
  `npm audit` 0; `npm test` → 237/237; cobertura → 98.82% / 93.77% / 100% / 99.50%;
  `npm run stress` → 4/4; build OK (JS 313.12 kB, CSS 15.02 kB, worker 126.42 kB);
  `npm run test:e2e` → 35/35; `bash scripts/verify.sh` → `VERIFY OK`
  (`clean-clone-verify-ronda79.log`). Temporal eliminado.
- **CI:** run `52828015363` del commit `317f171` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **237/237** unitarias y **35/35** e2e.

## Ronda 78 (2026-12-30, ramas de xlsxWriter y cobertura 93.77% ramas)

- **Nueva prueba `tests/xlsxWriter.test.ts`:** cubre estilos desconocidos, celdas con
  `NaN`/`Infinity` omitidas, valores 0/negativos, celdas nulas y anchos de columna
  inválidos (0, negativos, NaN) con validación XML posterior → **237/237** unitarias;
  cobertura motor **98.82% stmts / 93.77% ramas / 100% funcs / 99.50% líneas**.
- **Docs:** README, INFORME, KNOWN_ISSUES, ARQUITECTURA, TRAZABILIDAD, OPERACION,
  DEPENDENCIAS, SECURITY, CHANGELOG, METRICS y STATUS. **35/35** e2e.

## Ronda 77 (2026-12-30, recuperación tras selección sin XML)

- **Nuevo e2e:** seleccionar solo un `.txt` muestra estado de error “No se encontraron
  archivos .xml” con `status-bar.error`, resultados ocultos; la demo siguiente se
  procesa normal y vuelve a `status-bar.done` con 30 facturas → **35/35** e2e;
  **236/236** unitarias.
- **Docs:** README, CHANGELOG, ARQUITECTURA, TRAZABILIDAD, OPERACION, DEPENDENCIAS,
  KNOWN_ISSUES, INFORME, SECURITY, METRICS y STATUS.

## Ronda 76 (2026-12-30, estado de cumplimiento en PLAN y CI 52827251346)

- **`PLAN.md`:** añadida sección “Estado de cumplimiento — 2026-12-30 (ronda 76)” con
  los 8 hitos cumplidos y su evidencia principal actualizada (236 unitarias, 34 e2e,
  smoke 35/35, cobertura, Pages y CI).
- **CI:** run `52827251346` del commit `4fe38be` → **success**.
- **Docs:** PLAN, CHANGELOG, INFORME, METRICS y STATUS. **236/236** unitarias y
  **34/34** e2e.

## Ronda 75 (2026-12-30, axe en reglas abiertas/Pagos oscuro y captura Pagos)

- **E2E de accesibilidad ampliado:** nuevo test axe-core (WCAG 2 A/AA) en modo oscuro
  con el detalle de reglas abierto y con Pagos filtrados por “Con alertas REP” →
  **34/34** e2e; **236/236** unitarias.
- **Captura `payments.jpg` mejorada:** generada a 1600×1000 con la barra de pestañas y
  la tabla completa (incluida la columna Alertas REP) visibles; 6 capturas
  regeneradas.
- **Docs:** README, CHANGELOG, ARQUITECTURA, TRAZABILIDAD, OPERACION, INFORME,
  SECURITY, METRICS y STATUS.

## Ronda 74 (2026-12-30, clon limpio final y CI 52826669441)

- **Clon limpio del repo público (commit `843f793`):** `FIXTURES OK`; `npm ci`
  (162 paquetes); `npm audit` 0; `npm test` → 236/236; cobertura → 98.82% / 93.47% /
  100% / 99.50%; `npm run stress` → 4/4; `npm run build` → JS 313.12 kB
  (68.29 kB gzip), CSS 15.02 kB, worker 126.42 kB; `npm run test:e2e` → 33/33;
  `bash scripts/verify.sh` → `VERIFY OK` (`clean-clone-verify-ronda74.log`).
  Temporal eliminado.
- **CI:** run `52826669441` del commit `843f793` → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **236/236** unitarias y **33/33** e2e.

## Ronda 73 (2026-12-30, auditoría completa y CI 52826332069)

- **Auditoría completa repetida:** `fixtures --check` → `FIXTURES OK`; `npm audit` →
  0; `npm run stress` → 4/4 (8,000 facturas ~0.79 s); `npm run smoke:live` →
  **35/35** comprobaciones OK contra GitHub Pages (`live-suite-ronda73.log`,
  `full-audit-ronda73.log`).
- **CI:** run `52826332069` del commit `030e59d` (docs:check 70) → **success**.
- **Docs:** INFORME, CHANGELOG, METRICS y STATUS. **236/236** unitarias y **33/33** e2e.

## Ronda 72 (2026-12-30, docs:check ampliado a 70 comprobaciones)

- **`scripts/check-docs.py` ampliado:** además de README e INFORME, exige que
  `KNOWN_ISSUES.md`, `docs/TRAZABILIDAD.md`, `docs/OPERACION.md`,
  `docs/DEPENDENCIAS.md` y `docs/ARQUITECTURA.md` mencionen las cifras vigentes de
  tests unitarios y e2e → **70 comprobaciones** (`DOCS OK: 70 comprobaciones · 14
  Markdown · 43 enlaces locales · 65 XML sintéticos`).
- **Docs:** referencias actualizadas a 70 comprobaciones en INFORME, KNOWN_ISSUES,
  ARQUITECTURA y TRAZABILIDAD; CHANGELOG, METRICS y STATUS. **236/236** unitarias y
  **33/33** e2e.

## Ronda 71 (2026-12-30, auditoría de consistencia de TRAZABILIDAD y cifras)

- **`docs/TRAZABILIDAD.md` actualizada:** cabecera al estado de la ronda 71, fila de
  filtros con `invoiceView`/`paymentView`/`alertSort`, parser con
  `parser-robustness`/`rules-doc`, render 300+“Mostrar más”, 236 pruebas, fila R01 con
  `ZIP_*`, CSP/privacidad con storage 0 y script inline bloqueado, neutralización
  CR/LF y XSS, bundle 313 kB/68 kB gzip + CSS 15 kB + worker 126 kB, accesibilidad
  WCAG 1.4.12/reduced-motion, CI actions v7 y comandos de verificación actuales.
- **Otras correcciones:** `KNOWN_ISSUES` (#29: 33 e2e), `docs/DEPENDENCIAS.md`
  (236 unitarias / 33 e2e), `INFORME-FINAL.md` (bloque CI sin duplicado, clon limpio
  histórico aclarado, 6 capturas, docs listados).
- **Docs:** TRAZABILIDAD, KNOWN_ISSUES, DEPENDENCIAS, INFORME, CHANGELOG, METRICS y
  STATUS. **236/236** unitarias y **33/33** e2e.

## Ronda 70 (2026-12-30, arquitectura actualizada y metadatos de GitHub verificados)

- **`docs/ARQUITECTURA.md` actualizada por completo:** diagrama y flujo actuales,
  módulos del motor (incluye `invoiceView`, `alertSort`, `zip`, `demoZip`,
  `exportJson`, `exportText`), 236 unitarias / 33 e2e, estrés, smoke en vivo,
  `docs:check`, CI con actions v7, paginación “Mostrar más”, accesibilidad (WCAG
  1.4.12, reduced-motion, 320/390 px), seguridad de renderizado y límites >5 MB.
- **Repositorio/Pages verificados:** repo público con homepage correcta, 12 topics
  (`cfdi`, `rep`, `sat`, `pagos-2-0`, `github-pages`, `web-worker`, `playwright`,
  `privacy`, etc.), Pages `status=built`, rama `gh-pages`, HTTPS forzado
  (`github-repo-pages-ronda70.log`).
- **Docs:** ARQUITECTURA, CHANGELOG, INFORME, METRICS y STATUS. **236/236** unitarias
  y **33/33** e2e.

## Ronda 69 (2026-12-30, captura de Pagos y capturas regeneradas)

- **Script de capturas:** `scripts/screenshots.mjs` genera ahora **6 capturas**,
  añadiendo `payments.jpg` (pestaña Pagos con filtro “Con alertas REP” mostrando la
  columna de alertas); README incluye la nueva captura y OPERACION actualiza el
  recuento.
- **Capturas regeneradas** con `npm run screenshots` sobre el build actual
  (light, dark, payments, alerts, mobile, invoice-detail-nc). Sin cambios de `src`.
- **Docs:** README, OPERACION, CHANGELOG, INFORME, METRICS y STATUS. **236/236**
  unitarias y **33/33** e2e.

## Ronda 68 (2026-12-30, acciones de CI actualizadas a v7)

- **CI:** `.github/workflows/ci.yml` actualiza `actions/checkout@v4` →
  `actions/checkout@v7` y `actions/setup-node@v4` → `actions/setup-node@v7` para
  eliminar el aviso de deprecación de Node 20 en los runners; se mantiene Node 22 para
  el proyecto. `tests/ci-config.test.ts` y `KNOWN_ISSUES.md` actualizados.
- **Docs:** CHANGELOG, KNOWN_ISSUES, METRICS y STATUS. **236/236** unitarias y
  **33/33** e2e.

## Ronda 67 (2026-12-30, auditoría de estabilidad y CI 52824557910)

- **Estabilidad:** dos ejecuciones consecutivas de la suite unitaria (236/236 cada
  una, ~2.1 s) y dos de la suite e2e (33/33 cada una, ~26.6 s; rendimiento UI 5,000
  XML 772–810 ms), sin fallos intermitentes (`stability-ronda67.log`).
- **CI:** run `52824557910` del commit `c958345` → **success**.
- **Docs:** INFORME (evidencia de estabilidad y CI), CHANGELOG, METRICS y STATUS.
  Sin cambios de `src`/`dist`.

## Ronda 66 (2026-12-30, roundtrip del ZIP de demo)

- **Prueba unitaria (+1 en `tests/demoZip.test.ts`):** `buildDemoZip` → `expandZip`
  expande 65 XML sin errores y concilia el mismo lote (30 facturas, 24 alertas,
  facturado 324800.00, 6 errores de archivo).
- **Nuevo e2e:** descarga **Descargar demo ZIP** y lo vuelve a cargar como
  `demo-descargada.zip`; verifica estado `30 factura(s), 26 REP, 24 alerta(s)`,
  65 XML procesados, 30 filas y tarjetas de resumen → **33/33** e2e;
  **236/236** unitarias.
- **Docs:** README, CHANGELOG, ARQUITECTURA, TRAZABILIDAD, OPERACION, INFORME,
  SECURITY, METRICS y STATUS.

## Ronda 65 (2026-12-30, flujo completo con teclado y CI 52824074192)

- **Nuevo e2e de teclado:** skip link (Tab + Enter mueve foco a `#main-content`),
  cargar demo con Enter, ordenar por Total con Enter (asc/desc), abrir/cerrar detalle
  con Enter (`aria-expanded`), filtro de regla y **Limpiar filtros** con Enter
  (foco a búsqueda), navegación de pestañas con End y enlace Alerta→Factura con Enter
  → **32/32** e2e; **235/235** unitarias.
- **CI:** run `52824074192` del commit `f994e4a` → **success**.
- **Docs:** README (32 e2e), CHANGELOG, ARQUITECTURA, TRAZABILIDAD, OPERACION,
  INFORME, SECURITY, METRICS y STATUS.

## Ronda 64 (2026-12-30, cobertura de las 12 reglas en fixtures)

- **Nuevas pruebas `tests/rules-coverage.test.ts` (+2 unitarias):** verifican que
  cada regla R01–R12 tiene al menos un caso esperado en `fixtures/manifest.json`
  (≥18 códigos distintos; R08 ≥2, R07 ≥3, R12 ≥2), que los 30 casos tienen archivos
  declarados (65 XML), `expected` completo, UUID de factura únicos entre casos y
  valores de estado/importes con formato válido; `generate.py --check` →
  `FIXTURES OK`, `npm run stress` 4/4 y `npm audit` 0.
- **Docs:** README, CHANGELOG, ARQUITECTURA, TRAZABILIDAD, OPERACION, INFORME,
  SECURITY, METRICS y STATUS. **235/235** unitarias (29 archivos) y **31/31** e2e.

## Ronda 63 (2026-12-30, clon limpio y CI del estado actual)

- **Clon limpio del repo público (commit `775dec6`):** `python3 fixtures/generate.py
  --check` → `FIXTURES OK`; `npm ci` (162 paquetes); `npm audit` → 0; `npm test` →
  233/233; `npm run test:coverage` → 98.82% / 93.47% / 100% / 99.50%; `npm run stress`
  → 4/4; `npm run build` → JS 313.12 kB (68.29 kB gzip), CSS 15.02 kB, worker
  126.42 kB; `npm run test:e2e` → 31/31; `bash scripts/verify.sh` → `VERIFY OK`
  (`clean-clone-verify-ronda62.log`). Temporal eliminado.
- **CI:** run `52823470691` del commit `775dec6` → **success**
  (`github-ci-ronda62.log`).
- **Docs:** INFORME-FINAL (reproducibilidad y CI actualizadas), CHANGELOG, METRICS y
  STATUS. **233/233** unitarias y **31/31** e2e.

## Ronda 61 (2026-12-30, colapso de detalles al cargar nuevo lote y CI 52822912464)

- **UI:** al iniciar el procesamiento de un lote nuevo se limpian los detalles
  expandidos (`expandedInvoices.clear()`), y `openInvoiceDetail` (Alertas/Pagos→Facturas)
  colapsa los demás detalles dejando solo el de la factura destino. E2E nuevo:
  demo con detalle abierto → cargar de nuevo la misma factura → 1 fila y detalle
  colapsado → **31/31** e2e; **233/233** unitarias.
- **CI:** run `52822912464` del commit `9a8415e` → **success** en 1m20s, con
  `check-docs` ya integrado en `verify.sh`.
- **Docs:** README (31 e2e), CHANGELOG, ARQUITECTURA, TRAZABILIDAD, OPERACION,
  INFORME, SECURITY, METRICS y STATUS.

## Ronda 60 (2026-12-30, verificador de consistencia documental)

- **Nuevo `scripts/check-docs.py` (`npm run docs:check`), integrado en
  `scripts/verify.sh`:** 60 comprobaciones de archivos requeridos, enlaces/imágenes
  locales de Markdown y HTML, 30 casos/65 XML sintéticos, `STATUS.json`/`metrics.jsonl`
  (JSON, campos, rounds monótonos, coherencia con `METRICS.md`), enlaces clave del
  README, ausencia de secretos evidentes y cifras clave de tests/e2e en README e
  INFORME.
- **README:** menciona 233 pruebas unitarias y 30 e2e; añade `npm run docs:check`.
- **docs/OPERACION y tests/ci-config:** documentan y verifican el nuevo paso del
  verificador. **233/233** unitarias y **30/30** e2e.

## Ronda 59 (2026-12-30, CI completa con cobertura, estrés y fixtures)

- **`.github/workflows/ci.yml` actualizado:** en push/PR a `main` ejecuta
  `python3 fixtures/generate.py --check`, `npm ci`, `npm run test:coverage` (con
  umbrales 95/90/95/95), `npm run stress`, `npm run build`,
  `npx playwright install --with-deps chromium` y `npm run test:e2e`; Node 22.
- **Nuevas pruebas `tests/ci-config.test.ts` (+2 unitarias):** validan los pasos del
  workflow, eventos/versión de Node y que existan los scripts/configs referenciados
  (`stress`, `smoke:live`, `screenshots`, `test:coverage`, etc.) →
  **233/233** unitarias (28 archivos) y **30/30** e2e.
- **Docs:** CHANGELOG, README, ARQUITECTURA, TRAZABILIDAD, OPERACION, INFORME,
  SECURITY, METRICS y STATUS.

## Ronda 58 (2026-12-30, suite de estrés/fuzz determinista)

- **Nuevo `npm run stress`** (`stress/stress.test.ts` + `vitest.stress.config.ts`,
  separado de la suite normal): 4,000 XML mutados (sin excepciones; 3613 rechazados,
  lote resultante serializable), 200 lotes aleatorios de fixtures en ida y vuelta
  (invariantes y JSON determinista), lote grande de **8,000 facturas válidas** en
  ~0.6 s (facturado 92,800,000.00) y 300 mutaciones sobre un REP real con contrato de
  alertas íntegro → **4/4** en verde en ~1.8 s (`stress-ronda58.log`).
- **Docs:** README (comando/estructura), OPERACION (comando), INFORME (evidencia),
  METRICS y STATUS. **231/231** unitarias y **30/30** e2e.

## Ronda 57 (2026-12-30, smoke live ampliado a 35 comprobaciones)

- **`scripts/smoke-live.mjs` ampliado:** suma comprobaciones en vivo de WCAG 1.4.12
  a 320 px con el detalle de reglas abierto (sin overflow) y de un lote mixto
  factura + REP + `.txt` + `.pdf` (1 factura `PAGADA` y “2 archivo(s) no XML
  ignorados”) → **35/35** comprobaciones OK contra GitHub Pages
  (`live-suite-ronda57.log`).
- **Docs:** README (35 comprobaciones), OPERACION, INFORME, CHANGELOG, METRICS y STATUS.
  **231/231** unitarias y **30/30** e2e.

## Ronda 56 (2026-12-30, WCAG 1.4.12, lote mixto y guía rápida)

- **Auditoría WCAG 1.4.12 (espaciado de texto) a 1280 y 320 px:** nuevo e2e con
  line-height 1.5, letter-spacing 0.12em, word-spacing 0.16em y margen de párrafo 2em;
  detectó y corrigió desbordamientos en `.privacy-pill` (ahora permite salto de línea)
  y `.rules-list`/`.rule-item` (`minmax(min(260px, 100%), 1fr)` y
  `overflow-wrap:anywhere`), probando también el detalle de reglas abierto.
- **E2E lote mixto:** arrastra factura + REP + `.txt` + `.pdf`; verifica 1 factura
  PAGADA y “2 archivo(s) no XML ignorados”.
- **Nueva guía `docs/GUIA-RAPIDA.md`:** inicio rápido, carga, pestañas, estados,
  exportaciones, privacidad/atajos, problemas comunes y capturas; enlazada desde el
  README (Contenido y estructura).
- **Docs:** README, CHANGELOG, ARQUITECTURA, TRAZABILIDAD, OPERACION, INFORME,
  SECURITY, METRICS y STATUS. **231/231** unitarias y **30/30** e2e.

## Ronda 55 (2026-12-30, prefers-reduced-motion y contenido del README)

- **E2E de `prefers-reduced-motion`:** con movimiento reducido verifica que las
  transiciones de `.dropzone`/`.btn` son ≤ 1 ms, que `scroll-behavior` es `auto` y que
  la demo sigue funcionando (30 facturas) → **28/28** e2e.
- **README:** nueva sección **Contenido** con enlaces a Uso, Preguntas frecuentes,
  Capturas, Privacidad, Desarrollo y Licencia.
- **Docs:** README, CHANGELOG, ARQUITECTURA, TRAZABILIDAD, OPERACION, INFORME, SECURITY,
  METRICS y STATUS. **231/231** unitarias.

## Ronda 54 (2026-12-30, suite de smoke en vivo reutilizable)

- **Nuevo `scripts/smoke-live.mjs` (`npm run smoke:live`):** 32 comprobaciones contra
  el sitio publicado (o `REP_CHECK_URL`): título, CSP, manifest/icono HTTP 200,
  `<noscript>`, demo 30 facturas/8 tarjetas/24 alertas, filtros SIN_REP/R08 y limpiar,
  detalle, enlace Alerta→Factura, filtro de pagos R10, copiar resumen, Excel de 3
  hojas, JSON válido contra el schema, demo ZIP de 65 XML, 0 errores de página,
  0 peticiones al procesar/exportar, `fetch` externo bloqueado, `privacidad.html`
  (CSP y una sola petición) y móvil 390×844 sin overflow con detalle abierto.
- **Resultado:** **32/32** comprobaciones OK en el sitio publicado
  (`live-suite-ronda54.log`).
- **Docs:** README (comando y estructura), OPERACION (comando), INFORME (evidencia),
  METRICS y STATUS. 231/231 unitarias y 27/27 e2e.

## Ronda 53 (2026-12-30, auditoría de dependencias, licencias y cadena de suministro)

- **Nuevo `docs/DEPENDENCIAS.md`:** inventario de 3 dependencias runtime y 9 de
  desarrollo con versiones fijadas, licencias y uso; notas de `overrides`
  (`unzipper` 0.12.5, `uuid` ^11.1.1), lockfile v3 (209 paquetes), único script de
  instalación transitivo (`fsevents`, opcional macOS), política de actualización y
  superficie de confianza del código propio.
- **Nuevas pruebas `tests/supply-chain.test.ts` (+4 unitarias):** whitelist de
  dependencias runtime y ausencia de hooks de instalación propios; integridad/registry
  del lockfile y licencias directas; imports de `src/` limitados a las 3 runtime, sin
  red/almacenamiento/`eval`/`new Function`/`innerHTML` dinámico; HTML/CSS sin recursos
  externos y manifest con iconos locales.
- **Docs:** README (estructura y docs), SECURITY (enlace), ARQUITECTURA, TRAZABILIDAD,
  OPERACION, INFORME, METRICS y STATUS. **231/231** unitarias (27 archivos) y
  **27/27** e2e; `npm audit` = 0.

## Ronda 52 (2026-12-30, auditoría axe a 320 px y estados filtrados)

- **Nuevo e2e de accesibilidad a 320×640:** recorre inicio, demo, Facturas filtradas
  por estado con detalle expandido, estado vacío de filtros, Pagos filtrados con
  alertas REP y Alertas filtradas/ordenadas; exige axe-core WCAG 2 A/AA sin
  violaciones y sin desbordamiento horizontal en cada estado → **27/27** e2e;
  **227/227** unitarias.
- **Docs:** README, INFORME, ARQUITECTURA, TRAZABILIDAD, OPERACION, SECURITY, METRICS
  y STATUS. Sin cambios de `src`/`dist`.

## Ronda 51 (2026-12-30, consistencia entre códigos del motor y RULES.md)

- **Nuevas pruebas `tests/rules-doc.test.ts` (+3 unitarias):** extraen los códigos de
  alerta emitidos por `src/engine/` (`errorResult`, `zipError`, `pushAlert` y literales)
  y verifican que todos estén documentados en `RULES.md` (con prefijo `R01:ZIP_` para
  los códigos ZIP); comprueban las 12 reglas, sus títulos, la versión `RULES_VERSION`
  y que la tabla rápida de códigos liste todas las reglas.
- **Docs:** ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, OPERACION, METRICS y STATUS.
  **227/227** unitarias (26 archivos) y **26/26** e2e.

## Ronda 50 (2026-12-30, clon limpio del estado actual)

- **Clon limpio del repo público** (commit `3c1aabd`): `generate.py --check` →
  `FIXTURES OK`; `npm ci` (162 paquetes); `npm audit` → 0 vulnerabilidades;
  `npm test` → 224/224; `npm run test:coverage` → 98.82% stmts / 93.47% ramas /
  100% funcs / 99.50% líneas; `npm run build` → JS 313.10 kB (68.29 kB gzip), CSS
  14.95 kB, worker 126.42 kB; `npm run test:e2e` → 26/26; `bash scripts/verify.sh` →
  `VERIFY OK`. Evidencia `clean-clone-verify-ronda50.log`; temporal eliminado.
- **Docs:** INFORME-FINAL (reproducibilidad actualizada), CHANGELOG, METRICS y STATUS.

## Ronda 49 (2026-12-30, sanitización CR/LF y teclado Space)

- **Neutralización de fórmulas ampliada:** `sanitizeCellText` antepone apóstrofo
  también a textos que inician con CR/LF (`\r`, `\n`) además de `=`, `+`, `-`, `@` y
  tabulador; pruebas de Excel actualizadas (CR, LF, CRLF y espacios iniciales).
- **Teclado:** e2e de accesibilidad verifica que **Space** en la dropzone abre el
  selector múltiple de archivos, igual que Enter.
- **Docs:** README, PRIVACY, SECURITY, INFORME, METRICS y STATUS.
  **224/224** unitarias y **26/26** e2e.

## Ronda 48 (2026-12-30, enlaces de documentación y fallback de portapapeles)

- **Auditoría de enlaces:** los 12 archivos Markdown tienen 25 enlaces locales y
  **0 rotos**; se verificaron también las referencias locales del HTML (manifest e
  ícono se sirven desde `public/`).
- **E2E del fallback de portapapeles:** con `navigator.clipboard` ausente, el botón
  **Copiar resumen** muestra “No se pudo copiar el resumen”, conserva la etiqueta
  original y vuelve a quedar habilitado → **26/26** e2e; **224/224** unitarias.
- **Docs:** README, INFORME, SECURITY, TRAZABILIDAD, OPERACION, METRICS y STATUS.

## Ronda 47 (2026-12-30, privacidad/CSP endurecida y límite de archivo en UI)

- **E2E de privacidad ampliado:** verifica ausencia de `localStorage`, `sessionStorage`
  y cookies, y que la CSP bloquea un `<script>` inline insertado dinámicamente
  (`script-src 'self'`), además de las comprobaciones existentes de 0 peticiones de red
  y `fetch` externo bloqueado.
- **E2E de límite de archivo en UI:** sube un XML de 5,000,001 bytes y comprueba que
  se reporta como `R01:ARCHIVO_GRANDE`, 0 facturas y alerta con el nombre del archivo.
- **Docs:** README, INFORME, SECURITY, TRAZABILIDAD, OPERACION, METRICS y STATUS.
  **224/224** unitarias y **25/25** e2e.

## Ronda 46 (2026-12-30, pruebas de seguridad de renderizado y límites)

- **E2E de seguridad de renderizado:** carga un XML con nombre de archivo
  `<img src=x onerror="window.__xss=1">.xml` y `Folio` con HTML escapado; verifica que
  ambos se muestran como texto literal, que no se crean elementos `<img>`, que no hay
  scripts inline y que no se ejecuta ningún handler (`__xss`/`__xss2` nulos).
- **Límite de archivo:** prueba unitaria de XML >5,000,000 caracteres →
  `R01:ARCHIVO_GRANDE` en parser y motor; **+1 e2e** y **+1 unitaria** →
  **224/224** unitarias (25 archivos) y **24/24** e2e.
- **Sticky header:** el e2e móvil verifica `position: sticky` en el encabezado de la
  tabla de facturas (ya implementado en CSS).
- **Docs:** README, INFORME, SECURITY, TRAZABILIDAD, OPERACION, METRICS y STATUS.

## Ronda 45 (2026-12-30, metadatos sociales y privacidad en oscuro/móvil)

- **Metadatos:** `index.html` y `privacidad.html` añaden `canonical`, Open Graph
  (`og:title/description/url/type/locale`) y Twitter card; se elimina el favicon data
  duplicado y se usa `./icon.svg`. Pruebas de estáticos ampliadas.
- **Auditoría de la página de privacidad:** el e2e ahora valida `privacidad.html`
  también en modo oscuro y viewport 390×844 con axe-core WCAG 2 A/AA; se detectó y
  corrigió un desbordamiento horizontal de 52 px causado por URLs largas
  (`overflow-wrap: anywhere` en body/code/a).
- **Docs:** README, CHANGELOG, INFORME, METRICS y STATUS. 223/223 unitarias y 23/23 e2e.

## Ronda 44 (2026-12-30, auditoría de consistencia documental)

- **Auditoría de documentación:** corregidas cifras obsoletas en README, SECURITY,
  KNOWN_ISSUES, PRIVACY, INFORME-FINAL y docs/OPERACION: 223 unitarias / 26 archivos,
  23 e2e, cobertura 98.82% stmts / 93.47% ramas / 100% funcs / 99.50% líneas, bundle
  ~313 kB (~68 kB gzip), CSS ~15 kB, worker ~126 kB, umbrales 95/90/95/95.
- **PRIVACY:** se aclara que las exportaciones usan el escritor XLSX propio + `fflate`,
  JSON y texto local (sin ExcelJS en runtime) y que el navegador solicita los activos
  estáticos locales (HTML/JS/CSS, manifest, ícono) al cargar.
- **KNOWN_ISSUES:** actualizadas notas de rendimiento de exportación, bundle, peticiones
  estáticas (manifest/ícono) y añadida nota de ausencia de service worker.
- **INFORME-FINAL:** aclarado que la verificación de clon limpio de la ronda 30 fue
  sobre el commit `f2dc1f8` (193/193 y 18/18) y que se repetirá al cierre.
- **Docs:** README, PRIVACY, SECURITY, KNOWN_ISSUES, INFORME-FINAL, docs/OPERACION,
  CHANGELOG, METRICS y STATUS. Sin cambios de `src`/`dist`; 223/223 y 23/23 en verde.

## Ronda 43 (2026-12-30, tarjetas de moneda extranjera y notas de crédito)

- **Resumen ampliado a 8 tarjetas:** se añaden **Moneda extranjera** (cuántas facturas
  quedan fuera de los totales MXN) y **Notas de crédito (egresos)** (total y cuántas
  tienen relación en el lote); e2e de demo verifica las 8 tarjetas y sus valores.
- **Capturas actualizadas** con `npm run screenshots` tras los últimos cambios de UI
  (limpiar filtros, enlaces Alerta/Pago→Factura, 8 tarjetas).
- **Docs:** README, CHANGELOG, INFORME, METRICS y STATUS. 223/223 unitarias y 23/23 e2e.

## Ronda 42 (2026-12-30, navegación de Pagos al detalle de la factura)

- **Enlace desde Pagos a Facturas:** en la tabla de Pagos, el UUID de la factura se
  muestra como botón (`data-testid="payment-open-invoice"`) cuando la factura existe
  en el lote; al pulsarlo se abre la pestaña **Facturas** con esa factura filtrada,
  su detalle expandido y el foco en Ver/Ocultar. Si el REP referencia una factura
  ausente (p. ej. cargando un REP aislado), se conserva el texto plano sin enlace.
- **Código:** `openInvoiceFromAlert` generalizado a `openInvoiceDetail(uuid)`,
  reutilizado por Alertas y Pagos.
- **E2E:** nueva prueba de enlace desde Pagos + caso huérfano → **23/23** e2e;
  **223/223** unitarias.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 41 (2026-12-30, navegación de Alertas al detalle de la factura)

- **Enlace desde Alertas a Facturas:** cuando una alerta tiene una factura relacionada
  presente en el lote, su UUID es un botón (`data-testid="alert-open-invoice"`) que
  abre la pestaña **Facturas**, filtra esa factura, limpia filtros previos de esa
  vista, expande su **detalle** y enfoca el botón Ver/Ocultar. Las alertas sin factura
  (p. ej. UUID huérfano R05) mantienen el texto plano.
- **Estilo y accesibilidad:** botón de enlace `.link-btn` con foco visible y área de
  clic; e2e nuevo verifica apertura, filtro, detalle, foco y caso sin enlace →
  **22/22** e2e; **223/223** unitarias.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 40 (2026-12-30, robustez del parser ante codificación y espacios de nombres)

- **+6 pruebas de parser** (`tests/parser-robustness.test.ts`): BOM + CRLF con
  declaración XML; namespace por defecto (sin prefijos `cfdi`/`tfd`) y prefijos
  alternos (`x:`/`q:`); normalización de UUID en minúsculas del timbre a mayúsculas;
  UUID inválido → `R01:UUID_INVALIDO`; `TipoDeComprobante` no soportado (`T`, `N`) →
  `R01:TIPO_NO_SOPORTADO`; y Pagos 2.0 con prefijos alternos + CRLF → **223/223**
  unitarias.
- **Cobertura motor:** 98.82% stmts / 93.47% ramas / 100% funcs / 99.50% líneas
  (sin cambios; umbrales 95/90/95/95).
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 39 (2026-12-30, invariantes sobre lotes aleatorios y móvil ampliado)

- **Pruebas de invariantes (`tests/invariants.test.ts`, +3 unitarias):** 20
  subconjuntos aleatorios de fixtures + lote completo verifican: determinismo del JSON
  exportado, independencia del orden de entrada, sumas MXN exactas
  (`facturado = Σ total`, `pagado = Σ pagado`, `saldo = Σ saldo`), `saldo = total −
  pagado` (con `NO_PPD` en 0), coherencia estado/saldo, alertas bien formadas
  (`R01`–`R12`, prefijo de código, severidad, mensaje) y validez contra el JSON Schema
  con Ajv.
- **E2E móvil ampliado (390×844):** filtros de facturas, limpiar filtros, detalle de
  factura, filtro de pagos con columna Alertas REP, filtro de alertas R08 y axe-core,
  verificando ausencia de desbordamiento horizontal en cada paso → **217/217**
  unitarias y **21/21** e2e.
- **Cobertura motor:** **98.82% stmts / 93.47% ramas / 100% funcs / 99.50% líneas**.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 38 (2026-12-30, ayudas contextuales y preguntas frecuentes)

- **Ayudas contextuales accesibles:** los badges de estado (`PAGADA`, `PARCIAL`,
  `SIN_REP`, `NO_PPD`, `EXCEDIDA`, `REVISAR`) y de severidad de alertas incluyen
  `title` explicativo; la zona de carga usa `aria-describedby="drop-help drop-privacy"`
  con ids en las ayudas y aviso de privacidad (se conserva el nombre accesible desde
  su contenido para no romper `label-content-name-mismatch` de axe).
- **README:** nueva sección **Preguntas frecuentes** (privacidad, estados, cálculo de
  saldos, `REVISAR`, cancelaciones, comprobantes soportados, ZIP, exportaciones,
  funcionamiento sin conexión y alcance).
- **E2E:** la prueba de accesibilidad verifica descripciones de la dropzone, `title` de
  badges de estado y severidad → **214/214** unitarias y **21/21** e2e.
- **Docs:** README, CHANGELOG, INFORME, METRICS y STATUS.

## Ronda 37 (2026-12-30, “Limpiar filtros” por pestaña)

- **Botón “Limpiar filtros” en Facturas, Pagos y Alertas:** restablece solo los filtros,
  orden y límite de filas de esa vista (conserva resultados y los filtros de las otras
  pestañas); queda deshabilitado cuando no hay filtros activos y, al limpiar, el foco
  pasa al campo de búsqueda de la vista.
- **E2E:** nueva prueba de limpieza por pestaña verificando estado deshabilitado/habilitado,
  conservación de filtros en las otras vistas, conteos restaurados y foco en búsqueda →
  **21/21** e2e; **214/214** unitarias.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 36 (2026-12-30, manifest web, noscript y progreso accesible)

- **Manifest web e ícono:** `public/manifest.webmanifest` + `public/icon.svg`
  (name/short_name/lang/display/theme_color/icono SVG) enlazados desde `index.html`
  (sin service worker ni red: solo metadatos locales).
- **Fallback `<noscript>`:** mensaje visible sin JavaScript explicando que el
  procesamiento es local y requiere JS.
- **Progreso accesible:** el indicador de carga ahora es `role="progressbar"` con
  `aria-label`, `aria-valuemin/max` y `aria-valuenow` actualizado durante la lectura;
  e2e de accesibilidad verifica atributos, manifest (HTTP 200 y JSON) y `<noscript>`
  en el HTML servido.
- **Pruebas:** +4 unitarias (`tests/static-assets.test.ts`: HTML, manifest, icono,
  privacidad estática) → **214/214** unitarias y **20/20** e2e; cobertura motor sin
  cambios (98.72% stmts / 92.86% ramas / 99.18% funcs / 99.37% líneas).
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 35 (2026-12-30, umbrales de cobertura y pruebas de ramas)

- **Umbrales de cobertura en `vitest.config.ts`:** `npm run test:coverage` ahora falla
  si el motor baja de 95% sentencias, 90% ramas, 95% funciones o 95% líneas.
- **Pruebas de ramas faltantes:** +11 unitarias repartidas en `decimal.test.ts`
  (parseAmount numérico/NaN/Infinity), `alertSort.test.ts` (severidad desconocida),
  `sort.test.ts` (clave no válida), `paymentView.test.ts` (monto inválido y fecha
  vacía), `invoiceView.test.ts` (fecha vacía y filtro de alerta no-R),
  `details.test.ts` (desempates de pagos/NC, alerta solo por uuid, NC solo por
  `ncUuids`) y `tests/branches.test.ts` (importes numéricos/inválidos en Excel y lote
  sin REP) → **210/210** unitarias.
- **Cobertura motor:** **98.72% stmts / 92.86% ramas / 99.18% funcs / 99.37% líneas**.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 34 (2026-12-30, copiar resumen al portapapeles)

- **Botón “Copiar resumen”** en la barra de resultados: copia al portapapeles
  (`navigator.clipboard.writeText`) un resumen en texto plano con reglas/versión,
  archivos procesados, facturas, totales MXN, REP, estados, alertas y desglose por
  regla; deshabilitado sin resultados o durante el proceso; feedback “Resumen copiado ✓”
  y error de estado si el portapapeles no está disponible.
- **Módulo puro `src/engine/exportText.ts`** (`buildSummaryText`, determinista) con
  4 pruebas unitarias (`tests/exportText.test.ts`) y +1 e2e (permisos de portapapeles,
  contenido verificado, reinicio) → **203/203** unitarias y **20/20** e2e; cobertura
  motor **98.40% stmts / 90.89% ramas / 99.18% funcs / 99.13% líneas**.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 33 (2026-12-30, paginación incremental “Mostrar más”)

- **“Mostrar más” en Facturas, Pagos y Alertas:** cada tabla renderiza inicialmente
  300 filas (tope de rendimiento) y añade un botón `Mostrar N más` (+300 por clic,
  o el resto si son menos) con contador “Mostrando X de Y …”; al llegar al final el
  botón desaparece. Conserva el foco en el botón tras cada ampliación; “Limpiar” y
  cada nuevo resultado reinician los límites a 300.
- **E2E:** +1 prueba de 305 alertas (300 → 305 y desaparición del botón) y
  ampliación de la prueba de rendimiento con 5,000 XML (300 → 600 facturas y
  300 → 600 pagos) → **19/19** e2e; 199/199 unitarias.
- **Docs:** README, KNOWN_ISSUES, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY,
  METRICS y STATUS.

## Ronda 32 (2026-12-30, contrato JSON Schema validado con Ajv)

- **Contrato `docs/schema-conciliacion-v1.json`** (JSON Schema draft-07) para el archivo
  de **Exportar JSON** (`rep-check/conciliacion/v1`): top-level, resumen con totales
  MXN y `statusCounts`, facturas, egresos, pagos/doctos, alertas (regla R01–R12,
  severidad y patrón de código), errores de archivo y huérfanos; `additionalProperties:
  false` en la raíz.
- **Validación con Ajv** (`devDependency`): +2 pruebas unitarias en
  `tests/exportJson.test.ts` (lote completo y vacío válidos; documentos inválidos
  rechazados) y validación del JSON descargado en el e2e de exportación JSON →
  **199/199** unitarias y **18/18** e2e; `npm audit` = 0.
- **Docs:** README (sección Contrato JSON), ARQUITECTURA, TRAZABILIDAD, INFORME,
  SECURITY, METRICS y STATUS.

## Ronda 31 (2026-12-30, ordenamiento de Alertas y ZIP demo determinista)

- **Ordenamiento de la tabla de Alertas:** encabezados clicables con `aria-sort` para
  Regla, Código, Severidad (rango error < warn < info) y Archivo; módulo puro
  `src/engine/alertSort.ts` (`sortAlerts`, `isAlertSortKey`) con 4 pruebas unitarias
  nuevas; “Limpiar” restablece el orden. E2E ampliado en la prueba de resumen por
  regla/impresión (severidad asc/desc, archivo asc, `aria-sort`, reinicio) → **197/197**
  unitarias y **18/18** e2e.
- **Fix de determinismo en `demoZip`:** `zipSync` usaba la hora actual como `mtime`
  (la prueba de igualdad de bytes podía fallar según el milisegundo); ahora usa
  `mtime` fijo `1980-01-01T12:00Z`, haciendo el ZIP reproducible y sin revelar la
  hora de generación.
- **Cobertura motor:** **98.36% stmts / 90.86% ramas / 99.16% funcs / 99.11% líneas**.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 30 (2026-12-30, reproducibilidad en clon limpio e informe final)

- **Verificación desde clon limpio** del repo público en directorio temporal dentro
  de `agente/` (`git clone`, commit `f2dc1f8`): `python3 fixtures/generate.py --check`
  → `FIXTURES OK`; `npm ci` (157 paquetes); `npm test` → 193/193; `npm run build` OK;
  `npm run test:e2e` → 18/18; `bash scripts/verify.sh` → `VERIFY OK`.
  Evidencia: `clean-clone-verify-ronda30.log`. Directorio temporal eliminado tras
  verificar la ruta.
- **`INFORME-FINAL.md` actualizado y completo:** métricas verificadas vigentes,
  matriz de requisitos, evidencia, arquitectura, privacidad/seguridad, funcionalidades
  extra, documentación, limitaciones y reproducibilidad.
- **Docs:** CHANGELOG, INFORME, METRICS y STATUS. Sin cambios de `src`/`dist`.

## Ronda 29 (2026-12-30, columna Alertas REP en Pagos y contadores aria-live)

- **Tabla de Pagos:** nueva columna visible **Alertas REP** con los códigos de alerta
  del archivo REP por documento relacionado (o “—”); `data-testid="payment-alerts-cell"`
  y título con el detalle. E2E verifica que al filtrar “Con alertas” todas las celdas
  muestran códigos y que el REP del fixture 13 muestra `R10:TOTALES_INCONSISTENTES`.
- **Accesibilidad:** contadores `invoice-count`, `payment-count` y `alert-count` con
  `aria-live="polite"` y `aria-atomic="true"` para anunciar cambios de filtros;
  e2e de accesibilidad verifica los atributos.
- **Docs:** README, CHANGELOG, INFORME, METRICS y STATUS. 193/193 unitarias y 18/18
  e2e; sin cambios en cobertura.

## Ronda 28 (2026-12-30, capturas reproducibles y runbook de operación)

- **Script reproducible `npm run screenshots`** (`scripts/screenshots.mjs`): ejecuta el
  build, levanta `vite preview` local, genera con Playwright las 5 capturas de
  `docs/screenshots/` (clara, oscura, alertas, móvil y detalle NC) y detiene el
  servidor; sin red externa. Capturas regeneradas y verificadas.
- **Runbook `docs/OPERACION.md`:** requisitos, comandos, flujo de trabajo, fixtures,
  build/deploy a GitHub Pages, propagación/CDN, CI, solución de problemas, seguridad
  operativa, rollback y checklist de release.
- **Docs:** README (comandos y enlaces), CHANGELOG, INFORME, METRICS y STATUS.

## Ronda 27 (2026-12-30, filtros por rango de fechas en Facturas y Pagos)

- **Nuevo módulo puro `src/engine/invoiceView.ts`:** `invoiceMatches` con filtros de
  texto, estado, moneda, alertas/regla y rango de fechas inclusivo `from`/`to`
  (YYYY-MM-DD sobre la parte de fecha); la UI de Facturas lo usa y se elimina lógica
  duplicada de `main.ts`.
- **Rango de fechas en ambas tablas:** inputs `Desde`/`Hasta` (`type="date"`) en
  Facturas y Pagos; `PagosFilters` añade `from`/`to`; “Limpiar” restablece los campos.
- **Pruebas:** +4 unitarias (`tests/invoiceView.test.ts`) y +1 en `paymentView.test.ts`;
  e2e de rango de fechas en Facturas (30/0/30) y Pagos (febrero 2026, rango vacío y
  reinicio) → **193/193** unitarias y **18/18** e2e; cobertura motor **98.33% stmts /
  90.99% ramas / 99.13% funcs / 99.09% líneas**.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 26 (2026-12-30, frontera de tolerancia, PDF real y privacidad local)

- **Pruebas de frontera de tolerancia 0.01** (`tests/tolerance.test.ts`): R06
  (insoluto ±0.01 tolerado vs 0.02 reportado), R07 (saldo anterior de parcialidad),
  R08 (sobrepago 0.01 → PAGADA saldo -0.01; 0.02 → EXCEDIDA con ambos códigos),
  R10 (Monto ±0.01 contra conversión divisoria) y pago 0.01 menor tolerado como
  PAGADA saldo 0.01 → **188/188** unitarias.
- **E2E privacidad:** la página `privacidad.html` solo solicita su propio documento
  local (ninguna petición externa ni de assets adicionales).
- **E2E impresión:** generación real de PDF con `page.pdf` en media print; se verifica
  cabecera `%PDF-` y tamaño > 10 kB además de las 3 vistas y encabezados.
- **Docs:** RULES (nota de tolerancia absoluta), CHANGELOG, INFORME, METRICS y STATUS.

## Ronda 25 (2026-12-30, descarga del ZIP de demo sintética)

- **Botón “Descargar demo ZIP”:** genera localmente con `fflate` un ZIP
  (`rep-check-demo-sintetica.zip`) con los 65 XML sintéticos (30 casos) y lo descarga
  vía Blob; cero peticiones de red. Nuevo módulo `src/engine/demoZip.ts`
  (`buildDemoZip`, `cleanFixtureName`, `DEMO_ZIP_FILENAME`) reutilizado por la demo.
- **Robustez UI:** `renderResult` dentro de `try/catch` en el manejador del worker;
  si fallara el render se muestra error de estado en lugar de dejar la app colgada.
- **Pruebas:** +3 unitarias (`tests/demoZip.test.ts`: 65 entradas, lote conciliado
  30/26/24 y facturado 324800, determinismo, limpieza de nombres) y +1 e2e
  (`descargar demo ZIP`, 65 XML y 0 peticiones) → **183/183** unitarias y **17/17**
  e2e; cobertura motor **98.27% stmts / 90.45% ramas / 99.11% funcs / 99.07% líneas**.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 24 (2026-12-30, filtro por regla en Facturas y capturas actualizadas)

- **Filtro por regla específica en Facturas:** el selector “Alertas” añade un grupo
  “Por regla” con R01–R12; al elegir una regla se muestran solo facturas con códigos
  de esa regla (reutilizando `invoiceMatches`). E2E ampliado: R08 → 2 filas
  (`EXCEDIDA`, `REVISAR`), R11 → 1 fila `REVISAR`, y regreso a 30 filas.
- **Capturas actualizadas** en `docs/screenshots/`: `light.jpg`, `dark.jpg`,
  `alerts.jpg`, `mobile.jpg` regeneradas con el botón “Exportar JSON” y se añade
  `invoice-detail-nc.jpg` (detalle de factura con tabla de nota de crédito) al README.
- **Docs:** README, CHANGELOG, TRAZABILIDAD, INFORME, METRICS y STATUS.

## Ronda 23 (2026-12-30, notas de crédito en el detalle por factura)

- **Detalle por factura enriquecido:** `getInvoiceDetails` (`src/engine/details.ts`)
  ahora devuelve `notasCredito` con `uuid`, `serie`, `folio`, `fecha`, `total`,
  `moneda`, `emisorRfc`, `receptorRfc` y `file` de los CFDI de egreso relacionados
  (ordenados por fecha/archivo/UUID), además de `ncUuids`.
- **UI:** el detalle expandible muestra la tabla “Notas de crédito relacionadas (N)”
  (Serie-Folio, Fecha, Total, Moneda, UUID) y el aviso de que el motor no ajusta el
  saldo automáticamente.
- **Pruebas:** +3 unitarias en `tests/details.test.ts` (campos de la NC, egreso sin
  relación no aparece, varias NC ordenadas) y e2e de detalle ampliado para la factura
  con nota de crédito → **180/180** unitarias y **16/16** e2e; cobertura motor
  **98.25% stmts / 90.56% ramas / 99.09% funcs / 99.06% líneas**.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 22 (2026-12-30, página de privacidad en el sitio y e2e en CI)

- **Página estática de privacidad desplegada:** `public/privacidad.html` → servida en
  `https://diegocraft26.github.io/rep-check/privacidad.html`; HTML/CSS sin scripts, con
  su propia CSP (`connect-src 'none'`, `script-src 'self'`), soporte claro/oscuro,
  resumen de datos procesados, ZIP en memoria, ausencia de red, GitHub Pages,
  verificación, seguridad y contacto. Enlace “Privacidad del sitio” en el pie de la app.
- **E2E:** nueva prueba que navega desde el pie a la página de privacidad, verifica
  título, texto, CSP, **axe-core WCAG 2 A/AA sin violaciones**, enlace de regreso y
  funcionamiento local → **16/16** e2e; 177/177 unitarias.
- **CI:** `.github/workflows/ci.yml` ahora instala Chromium y ejecuta
  `npm run test:e2e` además de `npm test` y `npm run build`.
- **Docs:** README, PRIVACY, SECURITY, ARQUITECTURA, TRAZABILIDAD, INFORME, METRICS y
  STATUS.

## Ronda 21 (2026-12-30, exportación JSON de resultados)

- **Módulo `src/engine/exportJson.ts`:** `buildJsonExport(result)` serializa de forma
  determinista (sin `generatedAt` ni `elapsedMs`) el esquema
  `rep-check/conciliacion/v1` con `rulesVersion`, archivos procesados/ignorados,
  resumen, facturas, egresos, pagos, alertas, errores de archivo y huérfanos.
- **UI:** botón **Exportar JSON** junto a Excel/Imprimir; descarga local vía Blob
  (`rep-check-conciliacion-YYYYMMDD-HHmm.json`), deshabilitado sin resultados o
  durante el procesamiento, y se limpia con “Limpiar”.
- **Pruebas:** +5 unitarias (`tests/exportJson.test.ts`) y +1 e2e de exportación JSON
  (integridad, determinismo, sin red; la prueba de privacidad ahora exporta Excel y
  JSON con 0 peticiones) → **177/177** unitarias y **15/15** e2e; cobertura motor
  **98.23% stmts / 90.59% ramas / 99.08% funcs / 99.05% líneas** (`exportJson.ts` 100%).
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 20 (2026-12-30, capturas y metadatos del repositorio)

- **Capturas reales de la UI** en `docs/screenshots/`: `light.jpg` (vista clara),
  `dark.jpg` (modo oscuro automático), `alerts.jpg` (alertas + resumen por regla) y
  `mobile.jpg` (390×844), generadas con Playwright sobre el build de producción con
  la demo sintética. Nueva sección **Capturas** en el README.
- **Metadatos del repositorio GitHub:** homepage
  `https://diegocraft26.github.io/rep-check/` y topics (`cfdi`, `sat`, `rep`,
  `pagos-2-0`, `privacidad`, `typescript`, `vite`).
- **Docs:** README, CHANGELOG, METRICS y STATUS.

## Ronda 19 (2026-12-30, filtros y orden en la pestaña Pagos)

- **Módulo puro `src/engine/paymentView.ts`:** `flattenPagos`, `pagoMatchesFilters`,
  `filterAndSortPagos`, `isPagosSortKey`; cada renglón incluye alertas del REP y texto
  de búsqueda; ordenamiento numérico con `Decimal` (fecha, monto, pagado, archivo) con
  estabilidad en empates.
- **UI pestaña Pagos:** filtros por **Moneda DR** (Todas/MXN/USD/EUR/Otra moneda),
  **Alertas REP** (Todas/Con/Sin), **Orden** (fecha ↓/↑, monto ↓/↑, imp. pagado ↓,
  archivo A-Z, original), además de la búsqueda; contador “X de Y documentos” y
  `data-*` en filas para pruebas. “Limpiar” restablece controles.
- **Pruebas:** +5 unitarias (`tests/paymentView.test.ts`) y +1 e2e de pagos → **172/172**
  unitarias y **14/14** e2e; cobertura motor **98.23% stmts / 90.59% ramas / 99.07%
  funcs / 99.04% líneas**.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 18 (2026-12-30, soporte de archivos ZIP)

- **Entrada ZIP en el navegador:** el worker expande `.zip` en memoria con `fflate`,
  añade solo sus entradas `.xml` (incluidas mayúsculas `.XML`, subcarpetas y rutas
  anidadas) y las concilia junto al resto del lote; no escribe en disco ni usa red.
  La zona de carga acepta `.zip` además de XML y del selector de carpeta.
- **Límites anti zip-bomb (`src/engine/zip.ts`):** 50 MB comprimidos, 100 MB
  descomprimidos totales, 5 MB por archivo, 20,000 entradas; entradas omitidas generan
  aviso `R01:ZIP_LIMITE`. ZIP corrupto → `R01:ZIP_INVALIDO`; ZIP sin XML →
  `R01:ZIP_SIN_XML`; ZIP demasiado grande → `R01:ZIP_GRANDE`. El motor acepta
  `InputFile.error` para reportar errores previos al parseo sin abortar el lote.
- **Pruebas:** `tests/zip.test.ts` (7 pruebas) y e2e `archivo ZIP` (ZIP válido
  concilia y ZIP corrupto se reporta en Alertas) → **167/167** unitarias y **13/13**
  e2e; cobertura motor **98.23% stmts / 89.90% ramas / 98.98% funcs / 99.12% líneas**.
- **Docs:** RULES, README, PRIVACY, SECURITY, KNOWN_ISSUES, ARQUITECTURA,
  TRAZABILIDAD, INFORME, METRICS y STATUS.

## Ronda 17 (2026-12-30, fuzz determinista y validación de hojas XLSX)

- **Fuzz determinista** (`tests/fuzz.test.ts`, PRNG mulberry32 con semillas fijas):
  - Parser: 1,000 mutaciones (truncados, borrados, caracteres de control/Unicode,
    fragmentos XML rotos, atributos basura, duplicados) sin excepciones y con códigos
    R01/R03 válidos o documentos bien formados.
  - Motor: lotes con XML mutados, nombres raros (`../raro & <seed>.xml`), archivos sin
    extensión, `.txt`, duplicados y orden invertido mantienen invariantes de resumen,
    UUID, montos con 2 decimales y determinismo.
  - `sanitizeCellText`: 1,000 cadenas aleatorias con prefijos de fórmula conservan la
    neutralización y el límite de 32,767 caracteres.
  - `xlsxWriter`: 12 libros con celdas aleatorias (NaN/Infinity/Unicode/control) generan
    OOXML bien formado y legible por ExcelJS.
- **Validación de nombres de hoja en `buildXlsx`:** 1–31 caracteres, sin
  `[]:*?/\` y sin duplicados (comparación sin distinguir mayúsculas) → **160/160**
  unitarias; cobertura motor **98.26% stmts / 90.30% ramas / 98.94% funcs / 99.22%
  líneas**; `xlsxWriter.ts` 100% stmts/funcs/lines.
- **Docs:** README, SECURITY, ARQUITECTURA, TRAZABILIDAD, INFORME, METRICS y STATUS.

## Ronda 16 (2026-12-30, impresión completa de las tres vistas)

- **Impresión / PDF de las tres vistas:** en `@media print` se muestran siempre los
  paneles de Facturas, Pagos y Alertas (aunque en pantalla solo esté activa una
  pestaña), con encabezados solo-impresión numerados y conteos:
  “1. Facturas del lote (N)”, “2. Pagos y documentos relacionados (N REP · M pagos)”,
  “3. Alertas de conciliación (N)”; en pantalla esos encabezados permanecen ocultos
  y las pestañas conservan su comportamiento normal.
- **E2E:** ampliadas las pruebas de impresión (clara y oscura) para verificar las tres
  tablas visibles, los 3 encabezados y que en pantalla vuelven a ocultarse → 12/12 e2e;
  155/155 unitarias.
- **Docs:** CHANGELOG, README, KNOWN_ISSUES, INFORME, METRICS y STATUS.

## Ronda 15 (2026-12-30, modo oscuro automático)

- **Modo oscuro automático** con `@media (prefers-color-scheme: dark)` y variables CSS
  (fondo `#0c141f`, superficies `#132031/#182a3e`, texto `#e8eff8`, colores de estado
  y badges ajustados para contraste); `meta color-scheme="light dark"` y `theme-color`
  claro/oscuro por preferencia.
- **Impresión siempre en paleta clara:** bloque `@media print` final que restablece
  variables a blanco/negro y fondos transparentes aunque el sistema esté en oscuro.
- **Nueva prueba e2e:** verifica fondo oscuro, **axe-core WCAG 2 A/AA sin violaciones**
  en inicio/resultados/alertas en escritorio y resultados en móvil 390×844, ausencia de
  desbordamiento y colores de impresión claros (`rgb(255,255,255)` / `rgb(0,0,0)`) →
  **12/12** e2e; 155/155 unitarias.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, METRICS y STATUS.

## Ronda 14 (2026-12-30, robustez del parser y cobertura)

- **22 pruebas nuevas de robustez del parser** (`tests/parser-robustness.test.ts`):
  entrada no-string/BOM, Version/TipoDeComprobante ausentes, todos los campos
  obligatorios ausentes, numéricos inválidos (SubTotal/Total/IVA/TipoCambioP),
  entidades XML/CDATA/comentarios, atributo duplicado, texto plano, múltiples
  `CfdiRelacionados`, REP sin campos del comprobante, Pagos sin Version, Totales
  vacío/numérico inválido, sin nodos Pago, cada atributo de Pago ausente/inválido,
  DoctoRelacionado sin campos/enumera faltantes, IdDocumento no UUID, numéricos y
  parcialidad inválidos, Pago vacío y complementos separados → **155/155** unitarias.
- **Corrección real:** un nodo `<pago20:Totales/>` vacío ahora se detecta como
  presente y reporta `Totales.MontoTotalPagos vacío` (`R03:REP_INCOMPLETO`) en lugar
  de tratarse como ausente.
- **Limpieza:** eliminado código muerto (`textOf`, validaciones duplicadas de
  Version/TipoDeComprobante dentro de parseInvoice/parsePayment).
- **Cobertura V8 del motor:** **98.10% sentencias / 89.73% ramas / 98.94% funciones /
  99.21% líneas**; `parser.ts` 97.32% stmts / 93.85% branches.
- **Docs:** README, SECURITY, ARQUITECTURA, TRAZABILIDAD, INFORME, METRICS y STATUS.

## Ronda 13 (2026-12-30, rendimiento XLSX y viewport móvil)

- **Rendimiento de exportación XLSX:** nueva prueba con 5,000 XML sintéticos
  (2,500 facturas + 2,500 REP): el libro de 3 hojas se genera en ~216 ms (< 5 s) y
  pesa ~429 kB; se valida el ZIP (8 partes) y el contenido de la hoja de facturas →
  **133/133** unitarias.
- **Viewport móvil 390×844:** nueva prueba e2e que verifica ausencia de desbordamiento
  horizontal, scroll horizontal accesible de la tabla (`overflow-x:auto`,
  `tabindex=0`), demo usable y **axe-core WCAG 2 A/AA sin violaciones** en inicio,
  resultados y alertas → **11/11** e2e.
- **Corrección de layout móvil:** `main` con `grid-template-columns: minmax(0, 1fr)` y
  `min-width: 0` en hijos/cards/`#results` + `max-width: 100%` en `.table-wrap`; antes
  la tabla forzaba 1,148 px de desbordamiento horizontal en 390 px.
- **Docs:** README, ARQUITECTURA, TRAZABILIDAD, INFORME, SECURITY, METRICS y STATUS.

## Ronda 12 (2026-12-30, trazabilidad, script verify y cobertura final)

- **`docs/TRAZABILIDAD.md`:** matriz requisito → implementación → prueba/evidencia
  (22 requisitos del MVP, 8 hitos, 12 reglas con códigos/fixtures/pruebas, calidad de
  segunda pasada, comandos y evidencia de la run).
- **Script `npm run verify`:** alias de `bash scripts/verify.sh`.
- **Cobertura final V8 del motor:** 91.36% sentencias, 77.47% ramas, 97.91% funciones,
  97.07% líneas (`agente/evidencia/coverage-ronda12.log`).
- **Docs:** README, INFORME, STATUS, METRICS actualizados; `npm audit` = 0.

## Ronda 11 (2026-12-30, auditoría automatizada de accesibilidad axe-core)

- **Nueva prueba e2e con `@axe-core/playwright`** (WCAG 2 A/AA: wcag2a, wcag2aa,
  wcag21a, wcag21aa) sobre pantalla inicial, resultados demo, detalle de factura
  abierto, pestaña Pagos y pestaña Alertas → **10/10 e2e**; 0 violaciones.
- **Correcciones de accesibilidad encontradas por axe:**
  - Contraste del botón “Cargar demo” (`--accent` de `#0f8f78` a `#0a6b5a`).
  - Zona de drop: nombre accesible derivado de su contenido visible + texto `sr-only`
    con la instrucción de teclado (antes `aria-label` no contenía el texto visible).
  - Regiones desplazables de tablas con `tabindex="0"`, `role="region"` y
    `aria-label` (Facturas, Pagos, Alertas).
  - Chips de regla: nombre accesible a partir del texto visible “R01 6” más
    descripción `sr-only` (título, errores, avisos y acción).
- **Dependencias:** `@axe-core/playwright` 4.14.1 en devDependencies; `npm audit` = 0.
- **Docs:** README, SECURITY, ARQUITECTURA, INFORME, METRICS y STATUS actualizados.

## Ronda 10 (2026-12-30, ejemplo oficial SAT y foco accesible)

- **Prueba con el ejemplo oficial SAT EUR/USD** (`tests/engine.test.ts`):
  factura USD 104.66, pago 100 EUR con `EquivalenciaDR=1.0465711361` e
  `ImpPagado=104.66`; el motor divide `ImpPagado / EquivalenciaDR` y valida sin
  alertas; con `Monto=100.02` detecta `R10:TOTALES_INCONSISTENTES` → **132/132**.
- **E2E:** verificación de la factura USD/MXN del fixture 25 en la demo (estado
  `PAGADA`, detalle con `USD`, monto `$17,500.00` y sin alertas), pie de página con
  `reglas v1.1.0` y foco en la zona de carga tras “Limpiar”.
- **Accesibilidad/UX:** al pulsar un chip de regla, el foco se conserva en el chip
  reconstruido; tras “Limpiar” el foco vuelve a la dropzone. 9/9 e2e.
- **Docs:** INFORME, SECURITY, ARQUITECTURA, METRICS y STATUS actualizados.

## Ronda 9 (2026-12-30, verificación SAT y corrección R10/R09)

- **Documentación oficial del SAT verificada** (pestaña propia de browse MCP + PDFs
  oficiales HTTP 200, con extracción de texto): Anexo 20 Guía de llenado CFDI versión
  4.0 (123 pp.) y Guía de llenado del comprobante con complemento para recepción de
  pagos versión 4.0 (111 pp.). `RULES.md` ahora cita URLs verificadas, CFF art. 29 /
  29-A y RMF reglas 2.7.1.29 y 2.7.1.32.
- **Corrección de semántica SAT en R10:** la conversión de `ImpPagado` a la moneda del
  pago cuando las monedas difieren se hace **dividiendo `ImpPagado / EquivalenciaDR`**
  (antes se multiplicaba). El fixture 25 se corrigió a `EquivalenciaDR=0.0571428571`
  (USD por MXN, 10 decimales); la guía indica que con `MonedaDR == MonedaP`,
  `EquivalenciaDR` debe ser `1`.
- **R09 ampliada:** nueva alerta `R09:EQUIVALENCIA_INVALIDA` si `EquivalenciaDR != 1`
  con misma moneda; el parser rechaza `EquivalenciaDR <= 0` (`R03:REP_INCOMPLETO`).
  Versión de reglas **1.1.0** (`RULES_VERSION` usada directamente en el resultado).
- **Excel hoja Alertas:** nueva sección “Resumen por regla (R01–R12)” con totales,
  errores, avisos y códigos por regla, más fila TOTAL.
- **Pruebas:** +4 unitarias (división R10, tolerancia, R09 equivalencia, parser
  EquivalenciaDR<=0) y prueba de resumen por regla en Excel → **131/131** unitarias;
  9/9 e2e.
- **Docs:** RULES, README, KNOWN_ISSUES, SECURITY, ARQUITECTURA, INFORME, METRICS y
  STATUS actualizados; evidencia en `sat-verification-ronda9.txt`.

## Ronda 8 (2026-12-30, escritor XLSX propio y bundle ligero)

- **Escritor XLSX propio (`src/engine/xlsxWriter.ts`)** con `fflate`: paquete OOXML
  mínimo y determinista (3 hojas, celdas inline string, números, 6 estilos con
  encabezados/totales/numFmt `#,##0.00`, anchos, paneles congelados y autofiltro),
  sin ExcelJS en runtime. `exportExcel.ts` ahora arma las 3 hojas y delega el ZIP.
- **Bundle principal reducido de ~1.21 MB (314 kB gzip) a ~294 kB (64 kB gzip)**;
  ExcelJS pasó a `devDependencies` y se usa solo como lector independiente en pruebas.
- **Pruebas:** +7 pruebas en `tests/xlsxWriter.test.ts` (partes OOXML, lectura con
  ExcelJS, estilos/numFmt, escape XML/caracteres de control, referencias de columna,
  libros vacíos, determinismo y validación XML de todas las partes) → **127/127**.
  Cobertura motor: **91.13% sentencias / 96.97% líneas / 97.89% funciones**.
- **Auditoría:** `npm audit` sigue en **0 vulnerabilidades**; dependencias runtime:
  `decimal.js`, `fast-xml-parser`, `fflate`.
- **Docs:** README, KNOWN_ISSUES, SECURITY, docs/ARQUITECTURA, INFORME, METRICS y
  STATUS actualizados.

## Ronda 7 (2026-12-30, seguridad, dependencias y arquitectura)

- **Auditoría de dependencias:** `npm audit` pasó de 10 avisos (incluyendo 2 high y 3
  critical) a **0 vulnerabilidades**: `fast-xml-parser` 5.12.2, Vite 8.4.6,
  Vitest 5.1.2, coverage V8 5.1.2, TypeScript 7.1.2, `@types/node` 26.6.12,
  `@playwright/test` 1.66.1 y `overrides` para `unzipper` 0.12.5 y `uuid` 11.1.1.
- **Cobertura:** script `npm run test:coverage` (V8) sobre `src/engine/`:
  ~89.7% sentencias, ~95.9% líneas, 95.2% funciones; `coverage/` ignorado por git.
- **Documentación de seguridad y arquitectura:** `SECURITY.md` (modelo de amenazas,
  controles XXE/XSS/fórmulas/CSP, cadena de suministro, riesgos residuales,
  verificación) y `docs/ARQUITECTURA.md` (componentes, flujo de datos, estados,
  módulos, worker, Excel, fixtures, pruebas y despliegue).
- **Scripts:** `npm run audit`, `npm run test:coverage`.
- **Verificación:** 120/120 unitarias, 9/9 e2e, build y deploy bajo Vite 8 y
  `fast-xml-parser` 5.12.2; `npm audit` = 0.

## Ronda 6 (2026-12-30, resumen por regla e impresión)

- **Resumen por regla en Alertas:** 12 chips clicables (R01–R12) con conteo de
  alertas, severidad visual (errores/avisos/cero) y filtro rápido sincronizado con el
  selector de regla; `aria-pressed` y etiquetas accesibles. Módulo puro
  `src/engine/alertSummary.ts` con 5 pruebas unitarias nuevas → **120/120**.
- **Impresión / PDF:** botón “Imprimir / PDF” (`window.print()`) y hoja `@media print`
  que oculta cabecera, controles, pestañas y pie, expande tablas sin scroll y evita
  cortar filas.
- **E2E:** nueva prueba de resumen por regla, sincronización chip/selector y estilos
  de impresión → **9/9 e2e**.
- **Docs:** README, INFORME-FINAL, METRICS y STATUS actualizados.

## Ronda 5 (2026-12-30, propiedades aleatorias y CSP estricta)

- **Pruebas de propiedades deterministas:** `tests/properties.test.ts` con PRNG
  mulberry32 (semillas fijas) y builders `tests/xmlBuilders.ts`: lotes aleatorios de
  parcialidades válidas verifican `total = pagado + saldo`, estados, parcialidades y
  totales exactos; lotes con sobrepago verifican `EXCEDIDA` y saldo negativo exacto;
  un REP pagando N facturas aleatorias; determinismo con archivos invertidos; y lotes
  mixtos con PUE verifican `facturado = pagado + saldo + total NO_PPD`. **115/115**
  pruebas unitarias.
- **CSP estricta en producción:** plugin de Vite `apply: 'build'` inyecta
  `Content-Security-Policy` con `default-src 'self'`, `script-src 'self'`,
  `connect-src 'none'`, `worker-src 'self'`, `object-src 'none'`, `base-uri 'self'`,
  `form-action 'none'`. No afecta a `vite dev`. La prueba e2e de privacidad verifica
  la meta CSP y que `fetch()` a un dominio externo queda bloqueado por el navegador.
- **Docs:** README, PRIVACY, INFORME-FINAL, METRICS y STATUS actualizados.

## Ronda 4 (2026-12-30, ordenamiento y entradas inválidas)

- **Ordenamiento de facturas:** encabezados clicables con `aria-sort` e indicador
  visual (Estado, UUID, Fecha, Total, Pagado, Saldo, Parcialidades), orden estable con
  `Decimal` exacto para importes, empates en orden original y reinicio a orden base al
  pulsar “Limpiar”. Módulo puro `src/engine/sort.ts` con 8 pruebas unitarias nuevas.
- **E2E:** nueva prueba de ordenamiento (Total asc/desc, Estado, Saldo negativo,
  `aria-sort`, reinicio) y nueva prueba de entradas inválidas (archivo no XML, drop
  vacío, XML roto mostrado en Alertas y archivo XML vacío) → **8/8 e2e**.
- **Docs:** README, INFORME-FINAL, METRICS y STATUS actualizados.

## Ronda 3 (2026-12-30, detalle por factura)

- **Detalle expandible por factura:** botón “Ver/Ocultar” con `aria-expanded` y
  conservación de foco; muestra tabla de pagos aplicados (archivo REP, fecha, parcialidad,
  moneda, saldo anterior, importe pagado, insoluto, monto del pago) en orden, alertas que
  afectan a la factura y notas de crédito relacionadas. El filtrado conserva el detalle
  de las facturas visibles y “Limpiar” restablece el estado.
- **Módulo puro:** `src/engine/details.ts` (`getInvoiceDetails`) con 6 pruebas unitarias
  nuevas → **102/102 pruebas unitarias**.
- **E2E:** nueva prueba de detalle por factura (parcialidades, alerta R11, SIN_REP y
  limpieza) → **6/6 pruebas e2e**.
- **Docs:** README, INFORME-FINAL, METRICS y STATUS actualizados.

## Ronda 2 (2026-12-30, segunda pasada de calidad)

- **Pruebas:** 16 pruebas nuevas de casos límite (`tests/edge-cases.test.ts`):
  REP sin `Totales`, REP sin `FormaDePagoP`, `NumParcialidad=0`, `ImpPagado` no
  numérico, UUID de timbre inválido, XML con BOM/espacios, XML solo con declaración,
  DOCTYPE con entidad externa (no expande archivos locales), `TipoCambioP=0`, salto de
  parcialidades, dos notas de crédito relacionadas, egreso duplicado, tipo de
  comprobante no soportado, exportación vacía y con solo PUE, truncado seguro de celdas.
  Total: **96/96 pruebas unitarias**.
- **Accesibilidad de la UI:** enlace “Saltar al contenido principal”, zona de drop sin
  controles interactivos anidados (botones movidos a un grupo de acciones hermano),
  `aria-busy` en resultados, navegación de pestañas con flechas/Home/End, foco visible,
  `prefers-reduced-motion`, `theme-color`.
- **Corrección:** `sanitizeCellText` ahora antepone el apóstrofo antes de truncar a
  32,767 caracteres, garantizando el límite de Excel.
- **Pruebas e2e:** la prueba de accesibilidad verifica ausencia de controles anidados,
  enlace de salto, apertura del selector con Enter y navegación por teclado de pestañas.
- **Docs:** README/INFORME/METRICS actualizados y este changelog.

## Ronda 1 (2026-12-30, MVP)

- Implementación completa de `rep-check`: motor determinista con Decimal exacto,
  parser CFDI 4.0/Pagos 2.0, 12 reglas SAT, 30 fixtures sintéticos, UI con drag & drop
  y filtros, exportación Excel de 3 hojas, privacidad local verificada, 80 pruebas
  unitarias, 5 e2e, despliegue en GitHub Pages y documentación base.
