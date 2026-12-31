# Guía rápida de uso — rep-check

Para empezar en menos de un minuto con `rep-check` (conciliador local de facturas
CFDI 4.0 PPD contra Complementos de Pago / REP). Guía completa de reglas en
[RULES.md](../RULES.md); arquitectura en [ARQUITECTURA.md](ARQUITECTURA.md).

## 1. Abrir la aplicación

- En línea: **https://diegocraft26.github.io/rep-check/**
- En local: `npm ci && npm run dev` o `npm run build && npm run preview`.

No necesitas cuenta, instalar nada ni subir archivos: todo el procesamiento ocurre en
tu navegador.

El sitio abre en **Revisor de CFDI**; sus pasos están en el
[README](../README.md#revisor-de-cfdi) y en la página «Qué es y cómo se usa». Lo que sigue es para la sección
**Conciliación PPD y REP**.

## 2. Cargar tus comprobantes

Tienes cuatro formas de cargar información:

1. **Arrastra una carpeta** (o varios archivos) sobre la zona de carga.
2. **Seleccionar archivos XML** (acepta `.xml` y `.zip`).
3. **Seleccionar carpeta** (incluye subcarpetas).
4. **Cargar demo (30 casos ficticios)** para explorar la herramienta sin datos reales;
   **Descargar demo ZIP** guarda un ZIP de prueba con los 65 XML sintéticos.

Se procesan facturas CFDI 4.0 (Ingreso/Egreso, incluidas notas de crédito) y
Complementos de Pago Pagos 2.0. Los archivos que no son `.xml` se ignoran y se
informan en la línea de tiempo. Un ZIP se expande en memoria (solo `.xml`, con límites
anti zip-bomb).

![Vista principal](screenshots/light.jpg)

## 3. Revisar los resultados

La parte superior muestra **8 tarjetas**: Facturas, Facturado MXN, Pagado MXN, Saldo
insoluto MXN, Alertas, Complementos de pago, Moneda extranjera y Notas de crédito
(egresos). Debajo, las píldoras de estado resumen cuántas facturas hay en cada estado.

### Pestaña Facturas

- Filtra por texto (UUID, RFC, folio, archivo, alertas), estado, moneda, alertas o una
  **regla específica R01–R12**, **RFC** de emisor/receptor y por rango de fechas
  **Desde/Hasta**.
- Ordena con un clic en Estado, UUID, Fecha, Total, Pagado, Saldo o Parcialidades
  (`aria-sort`).
- Pulsa **Ver** en una fila para abrir el detalle: pagos aplicados, alertas de la
  factura y notas de crédito relacionadas (sin ajustar el saldo automáticamente).
- **Limpiar filtros** restablece solo esa vista.

### Pestaña Pagos

- Una fila por documento relacionado de cada complemento: archivo REP, UUID, fecha,
  factura, folio, moneda DR, parcialidad, saldos, monto y columna **Alertas REP**.
- Filtra por texto, moneda DR, alertas REP, fechas y orden (fecha, monto, pagado,
  archivo). El UUID de la factura abre su detalle en la pestaña Facturas.

### Pestaña Alertas

- Resumen clicable por regla (R01–R12), filtros por regla, severidad y texto.
- Ordena por Regla, Código, Severidad o Archivo.
- Los UUID con factura en el lote abren su detalle en Facturas; los huérfanos se
  muestran como texto.

![Alertas y resumen por regla](screenshots/alerts.jpg)

## 4. Entender los estados

| Estado | Significado |
|---|---|
| `PAGADA` | El total de la factura quedó cubierto por los REP del lote. |
| `PARCIAL` | Hay pagos aplicados, pero queda saldo insoluto. |
| `SIN_REP` | No hay REP de esta factura en estos archivos. **No es incumplimiento**; puede faltar el complemento en el lote. |
| `NO_PPD` | La factura no es PPD (no requiere REP); pagado y saldo se muestran en 0. |
| `EXCEDIDA` | Los pagos registrados superan el total de la factura. |
| `REVISAR` | La factura tiene al menos una alerta o una nota de crédito relacionada. |

La tolerancia de comparación de importes es **0.01 absoluta**. Los totales agregados
MXN excluyen facturas en moneda extranjera (se informa cuántas hay).

## 5. Exportar y compartir

- **Exportar Excel (.xlsx):** 3 hojas — *Resumen y Facturas*, *Pagos*, *Alertas* — con
  totales exactos iguales a pantalla; los textos con prefijos de fórmula se neutralizan.
- **Exportar JSON:** resultado completo con schema `rep-check/conciliacion/v1`
  (contrato en [schema-conciliacion-v1.json](schema-conciliacion-v1.json)).
- **Copiar resumen:** texto plano con totales, estados y alertas por regla (va al
  portapapeles de tu equipo).
- **Imprimir / PDF:** las tres vistas con estilos de impresión claros (aunque estés en
  modo oscuro).

![Detalle por factura con nota de crédito](screenshots/invoice-detail-nc.jpg)

## 6. Privacidad y atajos

- Tus XML **nunca salen del navegador**; al procesar y exportar hay **0 peticiones de
  red** (CSP `connect-src 'none'`). No se usa `localStorage`, cookies ni analítica.
- Puedes cambiar entre pestañas con `←` / `→`, `Home` / `End` cuando el foco está en
  las pestañas; `Enter` o `Espacio` en la zona de carga abren el selector de archivos.
- Atajos de búsqueda: `/` enfoca la búsqueda de Facturas (y cambia a esa pestaña);
  `Escape` limpia la búsqueda de Facturas, Pagos o Alertas.
- El enlace **Saltar al contenido principal** aparece al tabular desde el inicio.
- La interfaz respeta `prefers-color-scheme` (claro/oscuro) y
  `prefers-reduced-motion`.

![Modo oscuro](screenshots/dark.jpg)

## 7. Problemas comunes

- **“No hay facturas que coincidan”:** revisa filtros activos; usa **Limpiar filtros**
  de esa pestaña.
- **`R05:UUID_HUERFANO`:** el REP referencia una factura que no está en el lote; agrega
  la factura faltante o revisa el archivo.
- **`R01:XML_INVALIDO`:** XML mal formado; el archivo se reporta pero no detiene el
  lote. Revisa el mensaje en Alertas.
- **`R10:TOTALES_INCONSISTENTES`:** revisa `Pago.Monto` vs. la suma convertida de
  doctos y `Totales.MontoTotalPagos`; ver RULES.md.
- **No se detectan cancelaciones:** el XML no trae el estatus de cancelación del SAT;
  consulta el estatus oficial por separado.
- **Lotes muy grandes:** las tablas muestran 300 filas iniciales y **Mostrar más**
  agrega 300 por clic; el resumen, Excel y JSON incluyen todo. Para imprimir lotes
  grandes conviene exportar a Excel/JSON.

Más detalles y limitaciones en [KNOWN_ISSUES.md](../KNOWN_ISSUES.md) y
[OPERACION.md](OPERACION.md).
