# rep-check — Conciliador CFDI 4.0 PPD vs Complementos de Pago (REP)

**Fecha de inicio:** 2026-12-30 ~11:00 America/Monterrey
**Objetivo:** construir y desplegar una herramienta web 100% local (sin servidor, sin cuenta, sin subir XML) que cruce facturas PPD (CFDI 4.0) contra Complementos de Pago (Pagos 2.0) y reporte faltantes, saldos y UUID huérfanos, exportando a Excel.

## Alcance (MVP)
- **Entrada:** carpeta/archivos XML CFDI 4.0 (Ingreso, PPD) y Complementos de Pago (Pagos 2.0 / REP).
- **Salida:** tabla de resultados con filtros + exportación Excel (3 hojas: Resumen/Facturas, Pagos, Alertas).
- **Reglas:** 12 reglas con fundamento SAT, documentadas en `RULES.md`.
- **Tecnología:** TypeScript, Vite, Web Worker, Vitest, Playwright, Decimal exacto (`decimal.js` o equivalente), generación Excel en cliente.
- **Privacidad:** procesamiento cliente; idealmente **cero peticiones de red** al procesar XML; no incluir XML reales en el repo (solo fixtures sintéticos).
- **Despliegue:** sitio estático en GitHub Pages (repo público `DiegoCraft26/rep-check`) con URL que responda HTTP 200 y demo con datos ficticios.

## Fuera de alcance
Descarga del SAT, CFDI 3.3, nómina, consulta de cancelados, backend, cuentas, cobro.

## 8 hitos con métricas verificables
1. **Reglas y datos:** 12 reglas escritas con fuente SAT + 30 casos sintéticos con resultado esperado (`fixtures/generate.py`).
2. **Lector:** CFDI 4.0 y Pagos 2.0; 30/30 casos leídos; XML rotos se reportan sin tronar.
3. **Cruce por UUID:** 100% de los casos esperados; soporta parcialidades y un REP pagando varias facturas.
4. **Saldos:** saldo anterior − pagado = insoluto; orden de parcialidades y moneda; **≥40 pruebas unitarias en verde**.
5. **Interfaz:** arrastrar carpeta, tabla con filtros; 5,000 XML en <10 segundos (meta).
6. **Exportar:** Excel con 3 hojas y totales idénticos a pantalla, comprobado por prueba.
7. **Publicar:** URL HTTP 200, demo con datos ficticios, prueba e2e que confirma **cero peticiones de red** al procesar.
8. **Cierre:** segunda pasada, README de uso, página de privacidad, lista de fallas conocidas, métricas finales.

## Reglas de diseño / riesgos
- **Falsos "falta REP":** una factura PPD puede estar sin cobrar; mostrar **"sin REP en estos archivos"**, nunca "incumplimiento".
- **Cancelados:** el XML no dice si se canceló después; avisarlo en pantalla.
- **Notas de crédito:** también bajan saldo; detectar CFDI de egreso relacionados y marcarlos para revisión.
- **Dinero:** decimales exactos (no float); definir tolerancia de redondeo con guía SAT.
- **XML ajeno:** limitar tamaño y escapar texto; al exportar neutralizar celdas que empiecen con `=`, `+`, `-`, `@`.
- **Privacidad:** nunca meter XML reales en el repo ni en modelos de IA; solo datos sintéticos.
- **Motor determinista, sin IA** en tiempo de ejecución.

## Entregables finales
- Código en `~/Desktop/Chat/rep-check/` con `package.json`, `tests/`, `fixtures/`, `RULES.md`, `README.md`, `PRIVACY.md`, `KNOWN_ISSUES.md`.
- Repo público en GitHub y sitio desplegado; URL en `deploy-url.txt` y `STATUS.json`.
- `METRICS.md` y `metrics.jsonl` con línea base y checkpoints por hora/ronda.
- `INFORME-FINAL.md` con métricas del día, evidencia de verificación y pendientes.
