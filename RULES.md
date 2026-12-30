# Reglas de conciliación — rep-check

`rep-check` aplica **12 reglas deterministas** (sin IA, sin red) para conciliar facturas
CFDI 4.0 con método de pago **PPD** contra Complementos de Pago (REP) **Pagos 2.0**.
Cada alerta lleva el identificador de regla (`R01`–`R12`), un código estable
(p. ej. `R06:SALDO_INSOLUTO`), severidad (`error` / `warn`), archivo y mensaje.

- **Versión de reglas:** `1.1.0` (constante `RULES_VERSION` en `src/engine/rules.ts`).
- **Verificación de fuentes:** 2026-12-30, documentación oficial del SAT consultada y
descargada (ver “Fuentes oficiales verificadas” al final de este documento).
- **Tolerancia de redondeo:** `0.01` (un centavo) en comparaciones de importes. Es una
  tolerancia **absoluta**: una diferencia de ≤ 0.01 se tolera y > 0.01 se reporta
  (verificado en `tests/tolerance.test.ts` para R06, R07, R08 y R10).
- **Aritmética:** `decimal.js` con precisión de 28 dígitos y redondeo comercial
  (`ROUND_HALF_UP`); nunca se comparan ni suman montos con punto flotante.
- **Sin ajuste silencioso:** el motor reporta; no modifica XML ni saldos de forma
  automática. Las notas de crédito solo se marcan para revisión.

## Fundamento normativo

Las reglas se basan en la documentación pública del SAT y en el Código Fiscal de la
Federación (CFF):

- **Anexo 20, Guía de llenado de los comprobantes fiscales digitales por Internet
  (CFDI) versión 4.0** (SAT, 123 páginas): atributos obligatorios del
  `cfdi:Comprobante`, `Version="4.0"`, `MetodoPago`, `FormaPago`, `Moneda`,
  `TipoCambio`, `TipoDeComprobante`, `Exportacion`, `CfdiRelacionados` y
  `TimbreFiscalDigital (UUID)`. La guía indica que `FormaPago` y `MetodoPago` no
  existen para `TipoDeComprobante` `T` o `P`, y que `MetodoPago` usa el catálogo
  `c_MetodoPago` (`PUE` / `PPD`).
- **Guía de llenado del comprobante al que se le incorpore el complemento para
  recepción de pagos** (SAT, 111 páginas, “Aplica para la versión 4.0 del CFDI”): el
  complemento `pago20:Pagos Version="2.0"` con `Totales.MontoTotalPagos`, nodos `Pago`
  (`FechaPago`, `FormaDePagoP`, `MonedaP`, `TipoCambioP`, `Monto`) y
  `DoctoRelacionado` (`IdDocumento`, `MonedaDR`, `EquivalenciaDR`,
  `NumParcialidad`, `ImpSaldoAnt`, `ImpPagado`, `ImpSaldoInsoluto`).
- **CFF y RMF citados en la guía oficial:** artículo 29, segundo párrafo, fracción VI
  y artículo 29-A, primer párrafo, fracción VII, inciso b del CFF (facturación de
  operaciones pagadas en parcialidades o diferidas); Reglas 2.7.1.29 y 2.7.1.32 de la
  Resolución Miscelánea Fiscal vigente (emisión del CFDI con complemento para recepción
  de pagos / REP).

> Nota de alcance: esta documentación es de apoyo técnico y no sustituye la normativa
> vigente ni la asesoría de un contador. La versión de reglas y el fundamento se
> resumen aquí; los textos oficiales deben consultarse directamente en `sat.gob.mx`.

---

## R01 — Estructura CFDI 4.0 y timbre fiscal

- **Severidad:** error (los avisos de duplicado son `warn`).
- **Fuente:** Anexo 20 Guía de llenado CFDI 4.0 (SAT); CFF Art. 29-A.
- **Descripción:** el archivo debe ser XML bien formado, con raíz
  `cfdi:Comprobante`, `Version="4.0"`, campos obligatorios (Fecha, Moneda, SubTotal,
  Total, Emisor.Rfc/Nombre, Receptor.Rfc/Nombre, MetodoPago en I/E), con `Fecha`
  (y `FechaPago` en Pagos) en formato `AAAA-MM-DDThh:mm:ss` y fecha de calendario
  real (se rechazan `2026-02-30`, horas 25, etc.), y `TimbreFiscalDigital` con `UUID`
  con formato válido.
- **Códigos:** `R01:XML_INVALIDO`, `R01:VERSION_NO_SOPORTADA`,
  `R01:TIPO_NO_SOPORTADO`, `R01:SIN_TIMBRE`, `R01:UUID_INVALIDO`,
  `R01:CAMPOS_FALTANTES`, `R01:ARCHIVO_GRANDE`, `R01:UUID_DUPLICADO` (aviso),
  `R01:ZIP_INVALIDO`, `R01:ZIP_GRANDE`, `R01:ZIP_SIN_XML` (aviso),
  `R01:ZIP_LIMITE` (aviso).
- **ZIP:** los archivos `.zip` se expanden en memoria; solo se procesan sus entradas
  `.xml` y los errores/avisos del contenedor se reportan con los códigos `R01:ZIP_*`
  sin abortar el resto del lote (ver `SECURITY.md` y `KNOWN_ISSUES.md` para límites).
- **Comportamiento:** un archivo inválido se reporta en la pestaña Alertas y en la
  hoja Excel de Alertas, y **no aborta** el resto del lote. Los XML mayores a
  5,000,000 de caracteres se rechazan. Un UUID duplicado conserva el primer archivo
  (orden alfabético) y avisa.
- **Fixture:** `16-xml-roto`, `17-sin-timbre`, `18-version-3-3`,
  `22-uuid-duplicado`, `24-campos-faltantes`, `30-xml-invalido`.

## R02 — Factura PPD requiere REP; PUE es informativa

- **Severidad:** warn.
- **Fuente:** CFF Art. 29-A; Guía de llenado Complemento de Pago 2.0 (SAT).
- **Descripción:** una factura de ingreso (`TipoDeComprobante="I"`) con
  `MetodoPago="PPD"` se concilia contra complementos de pago. Si no hay ningún
  `DoctoRelacionado` que la referencie en el lote, se marca `SIN_REP` con el aviso
  `R02:SIN_REP`: **“sin REP en estos archivos”**, que no equivale a incumplimiento
  (el complemento pudo no incluirse en la carpeta o la factura puede estar pendiente).
  Las facturas `PUE` se muestran como `NO_PPD` y no requieren REP. Si un REP
  referencia una factura PUE se emite `R02:DOCTO_A_NO_PPD`.
- **Fixture:** `05-sin-rep`, `06-pue`, `23-rep-version-1`.

## R03 — Estructura del Complemento de Pago Pagos 2.0

- **Severidad:** error.
- **Fuente:** Anexo 20 Guía de llenado Complemento de Pago 2.0 (SAT).
- **Descripción:** el CFDI tipo `P` debe incluir `Complemento/Pagos` con
  `Version="2.0"`, nodo `Totales` con `MontoTotalPagos` numérico, al menos un nodo
  `Pago` con `FechaPago`, `FormaDePagoP`, `MonedaP`, `Monto` y al menos un
  `DoctoRelacionado` con `IdDocumento` (UUID válido), `MonedaDR`, `EquivalenciaDR`
  numérica **mayor que cero**, `NumParcialidad` entero ≥ 1, `ImpSaldoAnt`, `ImpPagado`
  e `ImpSaldoInsoluto` numéricos.
- **Códigos:** `R03:SIN_COMPLEMENTO_PAGOS`, `R03:VERSION_PAGOS`,
  `R03:REP_INCOMPLETO`.
- **Comportamiento:** un REP inválido no aporta pagos al cruce; las facturas que
  solo dependían de él quedan como `SIN_REP`.
- **Fixture:** `23-rep-version-1`.

## R04 — Coincidencia de RFC emisor y receptor

- **Severidad:** error.
- **Fuente:** Anexo 20 CFDI 4.0; Guía de llenado Complemento de Pago 2.0 (SAT).
- **Descripción:** el REP debe ser emitido por el receptor de la factura
  (`REP.Emisor.Rfc == Factura.Receptor.Rfc`) y recibido por el emisor de la factura
  (`REP.Receptor.Rfc == Factura.Emisor.Rfc`). La comparación es por cadena exacta en
  mayúsculas tal como aparece en el XML.
- **Código:** `R04:RFC_MISMATCH` (una alerta por REP y factura afectada).
- **Efecto:** la factura pasa a estado `REVISAR`; sus montos pagados se conservan para
  no ocultar el cálculo.
- **Fixture:** `09-rfc-mismatch`.

## R05 — UUID relacionado existente (sin UUID huérfanos)

- **Severidad:** error.
- **Fuente:** Guía de llenado Complemento de Pago 2.0 (SAT), `DoctoRelacionado.IdDocumento`.
- **Descripción:** cada `IdDocumento` debe corresponder al UUID de una factura de
  ingreso incluida en el lote. Si no existe, se reporta un UUID huérfano en Alertas
  (y en el contador de huérfanos) sin afectar a otras facturas. Los UUID se normalizan
  a mayúsculas al cruzar.
- **Código:** `R05:UUID_HUERFANO`.
- **Fixture:** `08-uuid-huerfano`.

## R06 — Consistencia del saldo insoluto

- **Severidad:** error.
- **Fuente:** Guía de llenado Complemento de Pago 2.0 (SAT), `ImpSaldoAnt`,
  `ImpPagado`, `ImpSaldoInsoluto`.
- **Descripción:** por cada documento relacionado,
  `ImpSaldoInsoluto = ImpSaldoAnt − ImpPagado` con tolerancia de 0.01.
- **Código:** `R06:SALDO_INSOLUTO`.
- **Efecto:** la factura afectada pasa a `REVISAR`.
- **Fixture:** `10-saldo-insoluto-malo`.

## R07 — Orden y secuencia de parcialidades

- **Severidad:** error.
- **Fuente:** Guía de llenado Complemento de Pago 2.0 (SAT), `NumParcialidad`,
  `ImpSaldoAnt`.
- **Descripción:** las parcialidades de una factura se ordenan por `FechaPago`, nombre
  de archivo y `NumParcialidad`. La primera debe tener `NumParcialidad = 1` e
  `ImpSaldoAnt` igual al total de la factura; cada siguiente debe incrementar
  `NumParcialidad` en 1 y usar como `ImpSaldoAnt` el `ImpSaldoInsoluto` anterior
  (tolerancia 0.01). Se emite una alerta por factura con la primera inconsistencia.
- **Código:** `R07:PARCIALIDAD_ORDEN`.
- **Fixture:** `11-parcialidad-desordenada`,
  `21-parcialidad-saldo-anterior-malo`, `27-imp-pagado-excede-saldo-ant`.

## R08 — Sin sobrepagos

- **Severidad:** error.
- **Fuente:** Guía de llenado Complemento de Pago 2.0 (SAT); CFF Art. 29-A.
- **Descripción:** `ImpPagado` no debe exceder `ImpSaldoAnt`
  (`R08:PAGO_EXCEDE_SALDO`), y la suma de todos los `ImpPagado` aplicados a una
  factura no debe exceder su `Total` (`R08:SOBREPAGO`), con tolerancia 0.01. Si el
  exceso es sobre el total, el estado es `EXCEDIDA` y el saldo puede ser negativo; si
  solo excede el saldo anterior del docto, el estado es `REVISAR`.
- **Fixture:** `04-sobrepago`, `27-imp-pagado-excede-saldo-ant`.

## R09 — Moneda y tipo de cambio consistentes

- **Severidad:** error.
- **Fuente:** Anexo 20 CFDI 4.0; Guía de llenado Complemento de Pago 2.0 (SAT),
  `MonedaDR`, `EquivalenciaDR`, `TipoCambio`, `TipoCambioP`.
- **Descripción (verificada contra la guía SAT):**
  - `MonedaDR` debe coincidir con la moneda de la factura de ingreso relacionada
    (`R09:MONEDA_MISMATCH`).
  - Si la moneda de la factura no es `MXN`, su `TipoCambio` debe existir y ser > 0.
  - Si `MonedaP` del pago no es `MXN`, `TipoCambioP` debe existir y ser > 0
    (`R09:TIPOCAMBIO_INVALIDO`).
  - Si `MonedaDR == MonedaP`, la guía exige `EquivalenciaDR = 1`
    (`R09:EQUIVALENCIA_INVALIDA`).
  - Si `MonedaDR != MonedaP`, `EquivalenciaDR` son las unidades de `MonedaDR` que
    equivalen a una unidad de `MonedaP` (la guía pide registrarla hasta 10 decimales)
    y R10 convierte **dividiendo** `ImpPagado / EquivalenciaDR`.
- **Efecto:** alerta adjunta a la factura; estado `REVISAR`.
- **Fixture:** `12-moneda-usd-ok`, `19-moneda-dr-mismatch`,
  `25-moneda-usd-pago-mxn`.

## R10 — Totales del REP consistentes

- **Severidad:** error.
- **Fuente:** Guía de llenado Complemento de Pago 2.0 (SAT),
  `Totales.MontoTotalPagos`, `Pago.Monto`.
- **Descripción (verificada contra la guía SAT):**
  - `Totales.MontoTotalPagos` debe igualar la suma de `Pago.Monto` (tolerancia 0.01).
  - Cada `Pago.Monto` debe igualar la suma convertida de `ImpPagado` de sus
    `DoctoRelacionado`: factor 1 si `MonedaDR == MonedaP`; y **división**
    `ImpPagado / EquivalenciaDR` si las monedas difieren (la guía SAT indica
    literalmente “convertir los importes pagados (dividiendo ImpPagado/EquivalenciaDR)
    de cada Documento Relacionado a la moneda de pago”; tolerancia 0.01 para absorber
    el truncado/redondeo a los decimales de la moneda de pago).
  - Debe existir el nodo `Totales`.
- **Código:** `R10:TOTALES_INCONSISTENTES` (una alerta por REP).
- **Efecto:** las facturas referenciadas por ese REP pasan a `REVISAR`.
- **Fixture:** `13-rep-totales-mal`, `26-pago-monto-mismatch`.

## R11 — Fecha de pago no anterior a la factura

- **Severidad:** error.
- **Fuente:** Anexo 20 CFDI 4.0; Guía de llenado Complemento de Pago 2.0 (SAT),
  `FechaPago`.
- **Descripción:** la parte de fecha (YYYY-MM-DD) de `Pago.FechaPago` no puede ser
  anterior a la fecha de emisión de la factura relacionada.
- **Código:** `R11:FECHA_PAGO_ANTERIOR`.
- **Fixture:** `14-fecha-pago-anterior`.

## R12 — Notas de crédito (CFDI Egreso) para revisión

- **Severidad:** warn.
- **Fuente:** Anexo 20 CFDI 4.0 (`TipoDeComprobante="E"`,
  `CfdiRelacionados/CfdiRelacionado UUID`, `TipoRelacion="01"`).
- **Descripción:** un CFDI de egreso relacionado con una factura del lote puede
  disminuir el saldo cobrable; se marca la factura como `REVISAR` y se conserva el
  UUID de la nota de crédito (`R12:NOTA_CREDITO_RELACIONADA`). El motor **no ajusta**
  automáticamente el saldo ni el estado de pago. Un egreso sin relación con facturas
  del lote genera `R12:NOTA_CREDITO_SIN_RELACION`.
- **Fixture:** `15-nota-credito`, `29-egreso-sin-relacion`.

---

## Estados de factura

| Estado | Significado |
|---|---|
| `PAGADA` | Factura PPD cuyo pagado aplicado iguala el total (tolerancia 0.01) sin alertas que obliguen revisión. |
| `PARCIAL` | Factura PPD con al menos un pago aplicado y saldo insoluto mayor a la tolerancia; sin alertas. |
| `SIN_REP` | Factura PPD sin ningún REP que la referencie en el lote. **No implica incumplimiento.** |
| `NO_PPD` | Factura con método distinto de PPD (p. ej. PUE); no requiere REP. |
| `EXCEDIDA` | Los pagos aplicados exceden el total de la factura (saldo negativo). |
| `REVISAR` | Factura con alertas de reglas que requieren intervención humana (RFC, saldo insoluto, parcialidades, moneda, fechas, totales del REP o nota de crédito). |

## Totales y moneda

- Los totales de la pantalla y de la hoja **Resumen y Facturas** suman únicamente
  facturas con `Moneda="MXN"` para no mezclar monedas. Las facturas en moneda
  extranjera se listan individualmente y se cuenta cuántas hay.
- Para facturas `NO_PPD` el pagado aplicado y el saldo son `0.00`; su total sí se
  incluye en “Facturado (MXN)”, por lo que la identidad
  `Facturado − Pagado = Saldo` aplica a facturas conciliables PPD, no al total bruto.
- Los importes de un mismo lote en moneda extranjera no se convierten a MXN entre sí;
  cada factura conserva su moneda y sus pagos se comparan en esa moneda.

## Códigos de alerta (referencia rápida)

| Regla | Códigos |
|---|---|
| R01 | `XML_INVALIDO`, `VERSION_NO_SOPORTADA`, `TIPO_NO_SOPORTADO`, `SIN_TIMBRE`, `UUID_INVALIDO`, `CAMPOS_FALTANTES`, `ARCHIVO_GRANDE`, `UUID_DUPLICADO`, `ZIP_INVALIDO`, `ZIP_GRANDE`, `ZIP_SIN_XML`, `ZIP_LIMITE` |
| R02 | `SIN_REP`, `DOCTO_A_NO_PPD` |
| R03 | `SIN_COMPLEMENTO_PAGOS`, `VERSION_PAGOS`, `REP_INCOMPLETO` |
| R04 | `RFC_MISMATCH` |
| R05 | `UUID_HUERFANO` |
| R06 | `SALDO_INSOLUTO` |
| R07 | `PARCIALIDAD_ORDEN` |
| R08 | `PAGO_EXCEDE_SALDO`, `SOBREPAGO` |
| R09 | `MONEDA_MISMATCH`, `TIPOCAMBIO_INVALIDO`, `EQUIVALENCIA_INVALIDA` |
| R10 | `TOTALES_INCONSISTENTES` |
| R11 | `FECHA_PAGO_ANTERIOR` |
| R12 | `NOTA_CREDITO_RELACIONADA`, `NOTA_CREDITO_SIN_RELACION` |

---

## Fuentes oficiales verificadas (2026-12-30)

Consultadas con el navegador (pestaña propia) y descargadas desde el sitio oficial
del SAT; los PDF respondieron HTTP 200 y se extrajo su texto para comprobar los
campos y reglas citados:

1. **Páginas del SAT (guías de llenado CFDI 4.0):**
   - <https://www.sat.gob.mx/minisitio/Factura/emite_materialdeayudaparafactura.htm>
     (sección “Guías de llenado para la versión 4.0 del CFDI”: Factura (Anexo 20),
     Complemento de pagos, entre otras).
   - <https://www.sat.gob.mx/minisitio/Factura/emite_complementosdefactura.htm>
   - <https://www.sat.gob.mx/portal/public/tramites/complemento-recepcion-de-pagos>
2. **Anexo 20 — Guía de llenado de los comprobantes fiscales digitales por Internet**
   (PDF, 123 páginas, 1,503,078 bytes):
   <http://omawww.sat.gob.mx/tramitesyservicios/Paginas/documentos/Anexo_20_Guia_de_llenado_CFDI.pdf>
   (incluye el Apéndice 7 “Preguntas y respuestas sobre el Anexo 20 versión 4.0”).
3. **Guía de llenado del comprobante al que se le incorpore el complemento para
   recepción de pagos** (PDF, 111 páginas, 1,962,569 bytes; portada: “Aplica para la
   versión 4.0 del CFDI”):
   <http://omawww.sat.gob.mx/tramitesyservicios/Paginas/documentos/Guia_llenado_pagos.pdf>

Extractos relevantes comprobados en la guía de pagos:

- Fundamento: CFF artículo 29, segundo párrafo, fracción VI y artículo 29-A, primer
  párrafo, fracción VII, inciso b; RMF reglas 2.7.1.29 y 2.7.1.32.
- `MonedaDR`: “Los importes registrados en los campos ImpSaldoAnt, ImpPagado e
  ImpSaldoInsoluto de esta sección deben corresponder a esta moneda”.
- `EquivalenciaDR`: “Se debe registrar el número de unidades de la moneda señalada en
  el documento relacionado que equivalen a una unidad de la moneda del pago”;
  “Si el valor de este campo y el campo MonedaP contienen la misma moneda se debe
  registrar el valor ‘1’ en el campo EquivalenciaDR”; se registra hasta 10 decimales.
- `Monto`: la suma de `ImpPagado` convertidos a la moneda del pago se obtiene
  “dividiendo ImpPagado/EquivalenciaDR”, y debe ser menor o igual al `Monto`.
- `ImpSaldoAnt`: “monto del saldo insoluto de la parcialidad anterior. En el caso de
  que sea la primer parcialidad este campo debe contener el importe total del documento
  relacionado”.
- `ImpSaldoInsoluto`: “Debe ser mayor o igual a 0 y debe calcularse de los campos:
  ImpSaldoAnt menos el ImpPagado”.
- `ImpPagado`: “debe ser mayor a 0” y corresponder a `MonedaDR`.
- `TipoCambioP`: obligatorio y > 0 cuando `MonedaP` es diferente de MXN.

> La corrección derivada de esta verificación (división por `EquivalenciaDR` en R10 y
> validación de `EquivalenciaDR = 1` en R09) se aplicó en la versión de reglas
> `1.1.0` y en el fixture sintético `25-moneda-usd-pago-mxn` (EquivalenciaDR
> `0.0571428571` USD/MXN, 10 decimales).
