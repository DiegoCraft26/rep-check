# Changelog — rep-check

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
