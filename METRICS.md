# Métricas — rep-check

Línea base al inicio del proyecto (2026-12-30 10:55 CST). El agente debe agregar una línea nueva a `metrics.jsonl` y actualizar `STATUS.json` al final de **cada ronda o checkpoint (máx. cada 60 min)**.

| Fecha/hora | Ronda | Fase | Pruebas | Features | Build | Deploy | Nota |
|---|---:|---|---:|---:|---|---|---|
| 2026-12-30 10:55 | 0 | 0-baseline | 0/0 | 0/8 | no | no | Inicio, sin código |

## Campos de `metrics.jsonl`
`ts` (ISO con zona), `round` (int), `fase` (string), `tests_passed`, `tests_total`, `features_done`, `features_total=8`, `build_ok` (bool), `deploy_ok` (bool), `nota` (string breve).

## Hitos (0–8)
1. Reglas + 30 fixtures sintéticos con esperado.
2. Parser CFDI 4.0 + Pagos 2.0 (30/30, XML roto no truena).
3. Cruce UUID con parcialidades y REP multi-factura (100%).
4. Saldos con decimal exacto y ≥40 pruebas.
5. UI drag/drop + tabla con filtros; 5000 XML <10s.
6. Exportación Excel 3 hojas con totales consistentes.
7. Deploy URL 200 + e2e sin peticiones de red al procesar.
8. Cierre: README, privacidad, fallas conocidas, informe.
| 2026-12-30 11:09 | 1 | 8-cierre-mvp | 80/80 | 8/8 | sí | no | MVP implementado y probado: 80 unitarias + 5 e2e; 5000 XML en 0.72 s UI; falta publicar |
| 2026-12-30 11:13 | 1 | 8-cierre-mvp | 80/80 | 8/8 | sí | sí | GitHub Pages publicado (HTTP 200, assets 200); URL en deploy-url.txt/STATUS.json; demo ficticia incluida |
| 2026-12-30 11:18 | 2 | 9-segunda-pasada | 96/96 | 8/8 | sí | sí | +16 pruebas de casos límite; accesibilidad (skip link, sin botones anidados, teclado); fix truncado Excel; 5/5 e2e |
| 2026-12-30 11:24 | 3 | 9-segunda-pasada | 102/102 | 8/8 | sí | sí | Detalle expandible por factura (pagos aplicados, alertas, NC) con pruebas unitarias y e2e; 6/6 e2e |
| 2026-12-30 11:26 | 4 | 9-segunda-pasada | 110/110 | 8/8 | sí | sí | Ordenamiento de facturas con aria-sort y pruebas de entradas inválidas; 8/8 e2e; deploy actualizado |
| 2026-12-30 11:29 | 5 | 9-segunda-pasada | 115/115 | 8/8 | sí | sí | Pruebas de propiedades con PRNG + CSP estricta en producción (connect-src none) verificada en e2e |
| 2026-12-30 11:31 | 6 | 9-segunda-pasada | 120/120 | 8/8 | sí | sí | Resumen por regla clicable en Alertas e impresión/PDF con @media print; 9/9 e2e |
| 2026-12-30 11:34 | 7 | 9-segunda-pasada | 120/120 | 8/8 | sí | sí | Auditoría: npm audit 0 vulns (upgrades+overrides); cobertura motor ~90% stmts/~96% líneas; SECURITY.md y ARQUITECTURA |
| 2026-12-30 11:37 | 8 | 9-segunda-pasada | 127/127 | 8/8 | sí | sí | Escritor XLSX propio (fflate); bundle 1.21 MB→294 kB (64 kB gzip); +7 tests; cobertura 91.1%/97.0%; audit 0 |
| 2026-12-30 11:42 | 9 | 9-segunda-pasada | 131/131 | 8/8 | sí | sí | SAT verificado: corrección R10 (división ImpPagado/EquivalenciaDR), R09 equivalencia, reglas v1.1.0; resumen por regla en Excel; 131/131 |
| 2026-12-30 11:44 | 10 | 9-segunda-pasada | 132/132 | 8/8 | sí | sí | Ejemplo oficial SAT EUR/USD y e2e fixture 25; foco accesible en chips/reset; 132/132 y 9/9 e2e |
| 2026-12-30 11:48 | 11 | 9-segunda-pasada | 132/132 | 8/8 | sí | sí | Auditoría axe-core WCAG 2 A/AA sin violaciones; fixes contraste/dropzone/tablas desplazables/chips; 10/10 e2e |
| 2026-12-30 11:47 | 12 | 9-segunda-pasada | 132/132 | 8/8 | sí | sí | docs/TRAZABILIDAD.md, script npm run verify, cobertura 91.36%/97.07%/97.91%; 10/10 e2e; audit 0 |
| 2026-12-30 11:50 | 13 | 9-segunda-pasada | 133/133 | 8/8 | sí | sí | XLSX 5,000 XML ~216 ms; viewport móvil 390x844 con axe-core sin violaciones; fix overflow grid; 11/11 e2e |
| 2026-12-30 11:51 | 14 | 9-segunda-pasada | 155/155 | 8/8 | sí | sí | +22 pruebas robustez parser; fix `<Totales/>` vacío; cobertura 98.10%/99.21%/98.94%; 11/11 e2e |
| 2026-12-30 11:54 | 15 | 9-segunda-pasada | 155/155 | 8/8 | sí | sí | Modo oscuro automático con axe WCAG 2 A/AA escritorio/móvil e impresión clara; 12/12 e2e |
| 2026-12-30 11:58 | 16 | 9-segunda-pasada | 155/155 | 8/8 | sí | sí | Impresión/PDF de las 3 vistas con encabezados solo-impresión y conteos; e2e clara/oscura; 12/12 e2e |
| 2026-12-30 11:58 | 17 | 9-segunda-pasada | 160/160 | 8/8 | sí | sí | Fuzz determinista (1,000 mutaciones parser, lotes hostiles, cadenas y XLSX) + validación de hojas; cobertura 98.26%/99.22%; 12/12 e2e |
| 2026-12-30 12:02 | 18 | 9-segunda-pasada | 167/167 | 8/8 | sí | sí | Soporte de archivos ZIP en memoria (solo XML, límites anti zip-bomb, errores R01:ZIP_*); 13/13 e2e; cobertura 98.23%/99.12% |
| 2026-12-30 12:06 | 19 | 9-segunda-pasada | 172/172 | 8/8 | sí | sí | Pagos: filtros moneda DR/alertas REP y orden fecha/monto/pagado/archivo; 14/14 e2e; cobertura 98.23%/99.04% |
| 2026-12-30 12:10 | 20 | 9-segunda-pasada | 172/172 | 8/8 | sí | sí | 4 capturas reales en docs/screenshots + sección README; homepage/topics GitHub configurados; 14/14 e2e |
| 2026-12-30 12:09 | 21 | 9-segunda-pasada | 177/177 | 8/8 | sí | sí | Exportación JSON determinista (schema v1) con botón y pruebas; 15/15 e2e; cobertura 98.23%/99.05% |
| 2026-12-30 12:13 | 22 | 9-segunda-pasada | 177/177 | 8/8 | sí | sí | Página privacidad.html en el sitio (CSP, axe) + enlace pie; CI con e2e Playwright; 16/16 e2e |
| 2026-12-30 12:17 | 23 | 9-segunda-pasada | 180/180 | 8/8 | sí | sí | Tabla de notas de crédito relacionadas en el detalle por factura; 16/16 e2e; cobertura 98.25%/99.06% |
| 2026-12-30 12:21 | 24 | 9-segunda-pasada | 180/180 | 8/8 | sí | sí | Filtro por regla R01–R12 en Facturas; capturas actualizadas + detalle NC; 16/16 e2e |
| 2026-12-30 12:25 | 25 | 9-segunda-pasada | 183/183 | 8/8 | sí | sí | Botón Descargar demo ZIP (65 XML sintéticos, sin red) + try/catch render; 17/17 e2e; cobertura 98.27%/99.07% |
| 2026-12-30 12:29 | 26 | 9-segunda-pasada | 188/188 | 8/8 | sí | sí | Frontera tolerancia 0.01 (R06/R07/R08/R10), privacidad solo local y PDF real >10 kB; 17/17 e2e |
| 2026-12-30 12:33 | 27 | 9-segunda-pasada | 193/193 | 8/8 | sí | sí | Filtros de rango de fechas en Facturas y Pagos + invoiceView.ts; 18/18 e2e; cobertura 98.33%/99.09% |
| 2026-12-30 12:37 | 28 | 9-segunda-pasada | 193/193 | 8/8 | sí | sí | Script npm run screenshots reproducible + runbook docs/OPERACION.md; capturas regeneradas |
| 2026-12-30 12:41 | 29 | 9-segunda-pasada | 193/193 | 8/8 | sí | sí | Columna Alertas REP visible en Pagos + contadores aria-live; 18/18 e2e |
| 2026-12-30 12:45 | 30 | 9-segunda-pasada | 193/193 | 8/8 | sí | sí | Clon limpio verificado (npm ci, 193/193, build, 18/18 e2e, verify OK); INFORME-FINAL actualizado |
| 2026-12-30 12:48 | 31 | 9-segunda-pasada | 197/197 | 8/8 | sí | sí | Ordenamiento de Alertas (aria-sort) + fix determinismo demo ZIP; 18/18 e2e; cobertura 98.36%/99.11% |
| 2026-12-30 12:52 | 32 | 9-segunda-pasada | 199/199 | 8/8 | sí | sí | Contrato JSON Schema v1 validado con Ajv en unitarias/e2e; 18/18 e2e; audit 0 |
| 2026-12-30 12:56 | 33 | 9-segunda-pasada | 199/199 | 8/8 | sí | sí | Paginación incremental Mostrar más (+300) en 3 tablas; e2e 305 alertas y 5000 XML 300→600; 19/19 e2e |
| 2026-12-30 13:00 | 34 | 9-segunda-pasada | 203/203 | 8/8 | sí | sí | Botón Copiar resumen (exportText.ts) + e2e portapapeles; 20/20 e2e; cobertura 98.40%/99.13% |
| 2026-12-30 13:04 | 35 | 9-segunda-pasada | 210/210 | 8/8 | sí | sí | Umbrales cobertura 95/90/95/95 + 11 tests de ramas; cobertura 98.72%/92.86%/99.37%; 20/20 e2e |
| 2026-12-30 13:08 | 36 | 9-segunda-pasada | 214/214 | 8/8 | sí | sí | Manifest web + icono SVG, fallback noscript y progressbar accesible; 20/20 e2e |
| 2026-12-30 13:12 | 37 | 9-segunda-pasada | 214/214 | 8/8 | sí | sí | Botón Limpiar filtros por pestaña (disabled/foco) + e2e; 21/21 e2e |
| 2026-12-30 13:16 | 38 | 9-segunda-pasada | 214/214 | 8/8 | sí | sí | Ayudas contextuales (badges/dropzone) + FAQ README; e2e accesibilidad ampliado; 21/21 e2e |
| 2026-12-30 13:20 | 39 | 9-segunda-pasada | 217/217 | 8/8 | sí | sí | Invariantes en 20 lotes aleatorios + e2e móvil ampliado; cobertura 98.82%/93.47%/100%/99.50% |
| 2026-12-30 13:24 | 40 | 9-segunda-pasada | 223/223 | 8/8 | sí | sí | +6 tests parser: BOM/CRLF, namespaces/prefijos alternos, UUID inválido, tipo no soportado; 21/21 e2e |
| 2026-12-30 13:28 | 41 | 9-segunda-pasada | 223/223 | 8/8 | sí | sí | Enlace desde Alertas al detalle de la factura (filtro+foco); 22/22 e2e |
| 2026-12-30 13:32 | 42 | 9-segunda-pasada | 223/223 | 8/8 | sí | sí | Enlace Pagos→Factura al detalle y caso huérfano sin enlace; 23/23 e2e |
| 2026-12-30 13:36 | 43 | 9-segunda-pasada | 223/223 | 8/8 | sí | sí | Resumen 8 tarjetas (moneda extranjera, notas de crédito) + capturas regeneradas; 23/23 e2e |
| 2026-12-30 13:40 | 44 | 9-segunda-pasada | 223/223 | 8/8 | sí | sí | Auditoría documental: cifras actuales (223/23, cobertura 98.82/93.47/100/99.50, bundle 313 kB) |
| 2026-12-30 13:44 | 45 | 9-segunda-pasada | 223/223 | 8/8 | sí | sí | Metadatos sociales/canonical + privacidad oscuro/móvil axe (fix overflow 52px); 23/23 e2e |
| 2026-12-30 13:48 | 46 | 9-segunda-pasada | 224/224 | 8/8 | sí | sí | E2E XSS renderizado + límite >5MB + sticky header; 24/24 e2e; 25 archivos unitarios |
| 2026-12-30 13:52 | 47 | 9-segunda-pasada | 224/224 | 8/8 | sí | sí | Privacidad/CSP endurecida (storage 0, inline script bloqueado) + límite >5MB en UI; 25/25 e2e |
| 2026-12-30 13:56 | 48 | 9-segunda-pasada | 224/224 | 8/8 | sí | sí | Enlaces Markdown 25/0 rotos + e2e fallback portapapeles; 26/26 e2e |
| 2026-12-30 14:00 | 49 | 9-segunda-pasada | 224/224 | 8/8 | sí | sí | Sanitización CR/LF en XLSX + e2e Space en dropzone; 26/26 e2e |
| 2026-12-30 14:04 | 50 | 9-segunda-pasada | 224/224 | 8/8 | sí | sí | Clon limpio commit 3c1aabd: npm ci 162, audit 0, 224/224, cobertura 98.82/93.47/100/99.50, 26/26 e2e, verify OK |
| 2026-12-30 14:08 | 51 | 9-segunda-pasada | 227/227 | 8/8 | sí | sí | +3 tests rules-doc: códigos emitidos documentados en RULES.md y 12 reglas; 26/26 e2e |
| 2026-12-30 14:12 | 52 | 9-segunda-pasada | 227/227 | 8/8 | sí | sí | Axe 320px en estados filtrados/vacío/pagos/alertas; 27/27 e2e |
| 2026-12-30 14:16 | 53 | 9-segunda-pasada | 231/231 | 8/8 | sí | sí | docs/DEPENDENCIAS.md + 4 tests supply-chain; 27 archivos unitarios; audit 0; 27/27 e2e |
| 2026-12-30 14:20 | 54 | 9-segunda-pasada | 231/231 | 8/8 | sí | sí | Suite smoke:live de 32 checks contra GitHub Pages (32/32 OK); 27/27 e2e |
| 2026-12-30 14:24 | 55 | 9-segunda-pasada | 231/231 | 8/8 | sí | sí | E2E prefers-reduced-motion + README Contenido; 28/28 e2e |
| 2026-12-30 14:30 | 56 | 9-segunda-pasada | 231/231 | 8/8 | sí | sí | WCAG 1.4.12 (fix overflow pill/reglas), lote mixto no-XML y GUIA-RAPIDA.md; 30/30 e2e |
| 2026-12-30 14:34 | 57 | 9-segunda-pasada | 231/231 | 8/8 | sí | sí | Smoke-live 35/35 checks (text spacing 320 + reglas, lote mixto); 30/30 e2e |
| 2026-12-30 14:38 | 58 | 9-segunda-pasada | 231/231 | 8/8 | sí | sí | Suite stress/fuzz npm run stress 4/4: 4,000 mutados, 8,000 facturas ~0.6s; 30/30 e2e |
| 2026-12-30 14:42 | 59 | 9-segunda-pasada | 233/233 | 8/8 | sí | sí | CI con fixtures/coverage/stress/build/e2e + tests ci-config; 233/233 unitarias y 30/30 e2e |
| 2026-12-30 14:46 | 60 | 9-segunda-pasada | 233/233 | 8/8 | sí | sí | docs:check (60 checks) en verify.sh + CI run documentado; 233/233 y 30/30 e2e |
| 2026-12-30 14:50 | 61 | 9-segunda-pasada | 233/233 | 8/8 | sí | sí | Detalles colapsados en nuevo lote/openInvoiceDetail + e2e; CI 52822912464 success; 31/31 e2e |
| 2026-12-30 14:58 | 63 | 9-segunda-pasada | 233/233 | 8/8 | sí | sí | Clon limpio commit 775dec6 (233/233, coverage, stress 4/4, 31/31 e2e) y CI 52823470691 success |
| 2026-12-30 15:02 | 64 | 9-segunda-pasada | 235/235 | 8/8 | sí | sí | +2 tests cobertura 12 reglas en manifest + fixtures/stress/audit OK; 29 archivos; 31/31 e2e |
| 2026-12-30 15:06 | 65 | 9-segunda-pasada | 235/235 | 8/8 | sí | sí | E2E flujo completo con teclado + CI 52824074192 success; 32/32 e2e |
| 2026-12-30 15:10 | 66 | 9-segunda-pasada | 236/236 | 8/8 | sí | sí | Roundtrip ZIP demo (expandZip + e2e descargar/recargar); 33/33 e2e |
| 2026-12-30 15:14 | 67 | 9-segunda-pasada | 236/236 | 8/8 | sí | sí | Estabilidad 2× unitarias 236/236 y 2× e2e 33/33; CI 52824557910 success |
| 2026-12-30 15:18 | 68 | 9-segunda-pasada | 236/236 | 8/8 | sí | sí | CI actions a v7 (sin warning Node 20), run 52825100363 success; 33/33 e2e |
| 2026-12-30 15:22 | 69 | 9-segunda-pasada | 236/236 | 8/8 | sí | sí | 6 capturas con payments.jpg (Pagos+alertas REP) y docs actualizadas; 33/33 e2e |
| 2026-12-30 15:26 | 70 | 9-segunda-pasada | 236/236 | 8/8 | sí | sí | ARQUITECTURA reescrita + repo 12 topics/Pages built HTTPS verificados; 33/33 e2e |
| 2026-12-30 15:30 | 71 | 9-segunda-pasada | 236/236 | 8/8 | sí | sí | Consistencia TRAZABILIDAD/KNOWN_ISSUES/DEPENDENCIAS/INFORME; 29 archivos; 33/33 e2e |
| 2026-12-30 15:34 | 72 | 9-segunda-pasada | 236/236 | 8/8 | sí | sí | docs:check ampliado a 70 checks (cifras tests/e2e en 7 docs); 33/33 e2e |
| 2026-12-30 15:38 | 73 | 9-segunda-pasada | 236/236 | 8/8 | sí | sí | Auditoría completa (fixtures, audit 0, stress 4/4, smoke 35/35) + CI 52826332069 success |
| 2026-12-30 15:42 | 74 | 9-segunda-pasada | 236/236 | 8/8 | sí | sí | Clon limpio commit 843f793 (236/236, stress 4/4, 33/33 e2e) y CI 52826669441 success |
| 2026-12-30 15:46 | 75 | 9-segunda-pasada | 236/236 | 8/8 | sí | sí | Axe oscuro con reglas abiertas y Pagos filtrados; payments.jpg 1600×1000; 34/34 e2e |
| 2026-12-30 15:50 | 76 | 9-segunda-pasada | 236/236 | 8/8 | sí | sí | PLAN con estado de cumplimiento 8 hitos; CI 52827251346 success; 34/34 e2e |
| 2026-12-30 15:54 | 77 | 9-segunda-pasada | 236/236 | 8/8 | sí | sí | E2E recuperación tras selección sin XML + demo posterior OK; 35/35 e2e |
| 2026-12-30 15:58 | 78 | 9-segunda-pasada | 237/237 | 8/8 | sí | sí | +1 test xlsxWriter (ramas 93.77%); 237/237 unitarias y 35/35 e2e |
| 2026-12-30 16:02 | 79 | 9-segunda-pasada | 237/237 | 8/8 | sí | sí | Clon limpio commit 317f171 (237/237, 35/35 e2e) y CI 52828015363 success |
| 2026-12-30 16:06 | 80 | 9-segunda-pasada | 237/237 | 8/8 | sí | sí | E2E lote mixto ZIP+XML+no-XML en una sola carga; 36/36 e2e |
| 2026-12-30 16:10 | 81 | 9-segunda-pasada | 238/238 | 8/8 | sí | sí | +1 test branches exportExcel (100%); ramas 94.08%; 238/238 unitarias y 36/36 e2e |
| 2026-12-30 16:14 | 82 | 9-segunda-pasada | 238/238 | 8/8 | sí | sí | Clon limpio commit 51a2540 (238/238, 36/36 e2e) y CI 52829202700 success |
| 2026-12-30 16:18 | 83 | 9-segunda-pasada | 239/239 | 8/8 | sí | sí | Filtro por RFC emisor/receptor en Facturas + unit/e2e; 37/37 e2e; cobertura 98.83%/94.12% |
| 2026-12-30 16:22 | 84 | 9-segunda-pasada | 239/239 | 8/8 | sí | sí | Clon limpio commit 0bbd3f2 (239/239, 37/37 e2e), smoke live 35/35, CI 52830231487 success |
| 2026-12-30 16:26 | 85 | 9-segunda-pasada | 239/239 | 8/8 | sí | sí | SECURITY.md actualizado (reglas 1.1.0, privacidad storage/inline, CI v7); 37/37 e2e |
| 2026-12-30 16:30 | 86 | 9-segunda-pasada | 239/239 | 8/8 | sí | sí | E2E zoom texto 200% a 1280 sin overflow; 38/38 e2e |
| 2026-12-30 16:34 | 87 | 9-segunda-pasada | 239/239 | 8/8 | sí | sí | Fix real reflow zoom 200% (grid/min-width/overflow-wrap); CI 52832024978 success; 38/38 e2e |
| 2026-12-30 16:38 | 88 | 9-segunda-pasada | 239/239 | 8/8 | sí | sí | Atajos / y Escape en búsquedas + e2e; 39/39 e2e; JS 314.72 kB |
| 2026-12-30 16:42 | 89 | 9-segunda-pasada | 239/239 | 8/8 | sí | sí | Clon limpio commit 45dd9d3 (239/239, 39/39 e2e), smoke live 35/35, CI 52832792403 success |
| 2026-12-30 16:46 | 90 | 9-segunda-pasada | 239/239 | 8/8 | sí | sí | Higiene repo (163 archivos, sin secretos) + smoke 35/35 + audit 0 + stress 4/4; 39/39 e2e |
| 2026-12-30 16:50 | 91 | 9-segunda-pasada | 239/239 | 8/8 | sí | sí | Clon limpio commit dfd6ff0 (239/239, 39/39 e2e), smoke 35/35 y e2e 2× estable |
| 2026-12-30 16:54 | 92 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Validación fechas CFDI/Pagos (formato/calendario) + RULES; 240/240 y 39/39 e2e; cobertura 98.84/94.29 |
| 2026-12-30 16:58 | 93 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Fix real determinismo XLSX (mtime fijo ZIP) + test cabecera; 240/240 y 39/39 e2e |
| 2026-12-30 17:02 | 94 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | INFORME con clon limpio e8b8141 (240/240, 39/39 e2e), smoke 35/35 y CI 52835624073 success |
| 2026-12-30 17:06 | 95 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Aceptación live completa (demo, XLSX, JSON, RFC, 0 red, zoom 200%) + capturas; 39/39 e2e |
| 2026-12-30 17:10 | 96 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Clon limpio commit 15542f1 (240/240, 39/39 e2e), smoke 35/35 y e2e 2× estable; CI 52836895672 success |
| 2026-12-30 17:14 | 97 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | E2E 4× repetido 156/156, smoke 35/35 y clon limpio 0f978c9 (240/240, verify OK) |
| 2026-12-30 17:18 | 98 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | E2E 6× repetido 234/234, smoke 35/35 y clon limpio 1a58750 (240/240, verify OK) |
| 2026-12-30 17:22 | 99 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | E2E 8× repetido 312/312, smoke 35/35 y clon limpio 93d0174 (240/240, verify OK) |
| 2026-12-30 17:26 | 100 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | E2E 10× repetido 390/390, smoke 35/35 y clon limpio c550b54 (240/240, verify OK) |
| 2026-12-30 17:34 | 101 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | E2E 12× repetido 468/468, smoke 35/35 y clon limpio 92d57b2 (240/240, verify OK) |
| 2026-12-30 17:38 | 102 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Ramas extra cubiertas (94.73% ramas); e2e 12× 468/468; 240/240 y 39/39 e2e |
| 2026-12-30 17:42 | 103 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | INFORME con clon limpio 2cdab0a (ramas 94.73%), smoke 35/35 y CI 52846141662 success |
| 2026-12-30 17:58 | 104 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | INFORME con clon limpio 5d8bd9f, smoke 35/35 y CI 52846543159 success |
| 2026-12-30 18:06 | 105 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Clon limpio c01b10c (240/240, 39/39 e2e), e2e 12× 468/468 y smoke 35/35 |
| 2026-12-30 18:10 | 106 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Evidencia clon limpio c01b10c y CI 52850130730 success consolidada en INFORME |
| 2026-12-30 18:18 | 107 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Clon limpio 19d38a3 (240/240, 39/39 e2e), e2e 12× 468/468, smoke 35/35 y CI 52850410955 success |
| 2026-12-30 18:30 | 108 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Evidencia clon limpio 19d38a3 y CI 52852716883 success consolidada en INFORME |
| 2026-12-30 18:36 | 109 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | INFORME con clon limpio fa36a88, smoke 35/35 y CI 52853078350 success |
| 2026-12-30 18:46 | 110 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Clon limpio ab7545b (240/240, 39/39 e2e), e2e 14× 546/546, smoke 35/35 y CI 52854397207 success |
| 2026-12-30 18:58 | 111 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Clon limpio 121a0c7 (240/240, 39/39 e2e), e2e 14× 546/546 y smoke 35/35 |
| 2026-12-30 19:14 | 112 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Evidencia clon limpio 121a0c7 y CI 52856704604/52859131149 success consolidada en INFORME |
| 2026-12-30 19:22 | 113 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | CI 52859421686 success consolidado; e2e 16× 624/624 (7.9 min); 240/240 y 39/39 e2e |
| 2026-12-30 19:40 | 114 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Clon limpio 3a9c5ff (240/240, 39/39 e2e), e2e 16× 624/624, smoke 35/35 y CI 52861906442 success |
| 2026-12-30 19:56 | 115 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | Clon limpio 8d94add (240/240, 39/39 e2e), e2e 22× 858/858, smoke 35/35 y CI 52863576033 success |
| 2026-12-30 20:10 | 116 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | E2E 22× 858/858, smoke 35/35 y CI 52865687646 success |
| 2026-12-30 18:25 | 117 | 9-segunda-pasada | 240/240 | 8/8 | sí | sí | CIERRE FINAL: clon limpio 58fcdb7 OK, e2e 22× 858/858, verify OK |
