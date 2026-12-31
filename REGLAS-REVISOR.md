# Reglas del revisor de CFDI

Versión de reglas: 1.0.0. Verificadas el 31 de diciembre de 2026. Las reglas de la conciliación PPD contra REP (R01 a R12) están en [RULES.md](RULES.md).

El revisor es apoyo para revisar: no es dictamen ni asesoría fiscal. Cada regla tiene su prueba en `tests/revisor/reglas.test.ts`, en el bloque que lleva su clave.

## Qué no puede saber

- No consulta al SAT: no sabe si un CFDI está vigente o cancelado hoy. Solo usa la metadata o los acuses que tú cargues.
- No sabe si faltan facturas, salvo que cargues la metadata del SAT para comparar.
- No verifica el sello ni la autenticidad del timbre.
- No ve el banco: no comprueba que el dinero salió o entró, ni que las facturas PUE se pagaron en su mes.
- No decide si un gasto es estrictamente indispensable ni deducible; señala lo que puede impedirlo.
- El IVA y el ISR de RESICO son estimaciones con los XML cargados. No consideran saldos a favor, proporción de acreditamiento, operaciones sin CFDI ni ajustes del contador.
- La lista 69-B vale a la fecha del archivo que descargaste.

## Cómo se verificaron las fuentes

- El texto de LISR, LIVA, CFF y RMF 2026 se leyó en las copias del repositorio público soyisraelcastro/leyes-mx, porque los sitios del SAT y del DOF no respondieron desde la máquina donde se hizo la revisión. Los enlaces de abajo son los oficiales.
- El número de regla de la RMF 2027 (2.7.1.31) y la fecha límite de la versión 3.3 se tomaron de páginas que reproducen el DOF, no del DOF mismo.
- El catálogo de usos, regímenes y formas de pago viene de phpcfdi/resources-sat-catalogs, que convierte el Excel del SAT.
- El formato de la metadata y el del acuse de cancelación no se compararon con un archivo real del SAT.

## A01 Folio fiscal repetido

- **Gravedad máxima:** Atender primero.
- **Detecta:** Dos archivos con el mismo folio fiscal (UUID). Si son iguales, se cuenta una sola vez y solo se avisa. Si traen datos distintos, uno de los dos no es el timbrado.
- **Qué hacer:** Si el contenido es distinto, baja de nuevo ese CFDI del portal del SAT y descarta el otro.
- **Origen:** criterio de esta herramienta; la fuente da el contexto.
- **Fuente:** [CFF, art. 29-A (folio fiscal del comprobante)](https://www.diputados.gob.mx/LeyesBiblio/pdf/CFF.pdf).

## A02 Posible factura duplicada

- **Gravedad máxima:** Revisar.
- **Detecta:** Facturas con folio fiscal distinto pero mismo emisor, receptor, día, total y conceptos, o misma serie y folio del mismo emisor. No se marcan las que ya vienen canceladas o sustituidas.
- **Qué hacer:** Confirma con quien la emitió si son dos operaciones. Si es la misma, que cancele una con motivo 02 para no sumarla dos veces.
- **Origen:** criterio de esta herramienta; la fuente da el contexto.
- **Fuente:** [SAT, esquema de cancelación de CFDI (motivo 02)](https://www.sat.gob.mx/minisitio/Factura/documentos/EsquemaCancelacionCFDI.pdf).

## A03 PPD sin complemento de pago

- **Gravedad máxima:** Revisar.
- **Detecta:** Factura con método PPD sin ningún complemento de pago (REP) en estos archivos. Puede estar sin cobrar, o el REP puede faltar en la carpeta.
- **Qué hacer:** Emitidas: si ya te pagaron, emite el REP. Recibidas: si ya pagaste, pide el REP al proveedor; sin él no hay comprobante del pago.
- **Origen:** norma o guía del SAT.
- **Fuente:** [RMF 2026, regla 2.7.1.32 (en la RMF 2027 es la 2.7.1.31)](https://sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/rmf/RMF_2026-DOF-28122025.pdf); [LIVA, art. 5, fr. III: el IVA debe estar efectivamente pagado en el mes](https://www.diputados.gob.mx/LeyesBiblio/pdf/LIVA.pdf).

## A04 Efectivo por más de $2,000

- **Gravedad máxima:** Atender primero.
- **Detecta:** Gasto recibido, o pago en un REP, con forma de pago 01 Efectivo y monto mayor a $2,000.00 MXN. La ley pide transferencia, cheque nominativo, tarjeta o monedero autorizado para que sea deducible.
- **Qué hacer:** Revisa cómo se pagó de verdad. Si fue por banco, pide que cancelen y vuelvan a facturar con la forma correcta. Si fue en efectivo, sepáralo como no deducible.
- **Origen:** norma o guía del SAT.
- **Fuente:** [LISR, art. 27, fr. III (personas morales)](https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf); [LISR, art. 147, fr. IV (personas físicas)](https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf); [LIVA, art. 5, fr. I: el IVA se acredita si el gasto es deducible](https://www.diputados.gob.mx/LeyesBiblio/pdf/LIVA.pdf).

## A05 Gasto médico con forma de pago no válida

- **Gravedad máxima:** Atender primero.
- **Detecta:** Factura recibida con uso D01 cuya forma de pago no es cheque nominativo, transferencia ni tarjeta de crédito, débito o servicios. Aplica a cualquier monto.
- **Qué hacer:** Si se pagó por banco, pide corregir la factura antes de la declaración anual. Si fue en efectivo, no la consideres como deducción personal.
- **Origen:** norma o guía del SAT.
- **Fuente:** [LISR, art. 151, fr. I](https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf).

## A06 Combustible en efectivo

- **Gravedad máxima:** Atender primero.
- **Detecta:** Persona moral con factura de gasolina o diésel (claves 15101505, 15101514 y 15101515) pagada en efectivo. En combustibles la ley no da el margen de $2,000.
- **Qué hacer:** Sepárala como no deducible, o pide corregirla si en realidad se pagó con tarjeta o monedero.
- **Origen:** norma o guía del SAT.
- **Fuente:** [LISR, art. 27, fr. III, segundo párrafo](https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf).

## A07 Uso de CFDI que no corresponde

- **Gravedad máxima:** Revisar.
- **Detecta:** El uso del CFDI 4.0 no existe en el catálogo del SAT, o el catálogo no lo permite para ese tipo de persona o para el régimen del receptor.
- **Qué hacer:** Pide que la corrijan y manda al emisor la constancia de situación fiscal del cliente.
- **Origen:** norma o guía del SAT.
- **Fuente:** [RMF 2026, regla 2.7.1.29, fr. III](https://sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/rmf/RMF_2026-DOF-28122025.pdf); [Anexo 20, guía de llenado CFDI 4.0, campo UsoCFDI](http://omawww.sat.gob.mx/tramitesyservicios/Paginas/documentos/Anexo_20_Guia_de_llenado_CFDI.pdf).

## A08 Recibida con uso S01 Sin efectos fiscales

- **Gravedad máxima:** Para saber.
- **Detecta:** Factura recibida que declara el uso S01 Sin efectos fiscales.
- **Qué hacer:** Si es un gasto del negocio, pide el uso correcto (por ejemplo G03) desde la siguiente factura y decide si vale la pena corregir esta.
- **Origen:** criterio de esta herramienta; la fuente da el contexto.
- **Fuente:** [Anexo 20, catálogo c_UsoCFDI, clave S01](http://omawww.sat.gob.mx/tramitesyservicios/Paginas/documentos/Anexo_20_Guia_de_llenado_CFDI.pdf).

## A09 Factura a RFC genérico con nombre

- **Gravedad máxima:** Para saber.
- **Detecta:** Factura emitida al RFC genérico XAXX010101000 con el nombre de un cliente. El genérico es para cuando no se tiene el RFC.
- **Qué hacer:** Si el cliente la va a deducir, pide su constancia y vuelve a facturar con su RFC.
- **Origen:** norma o guía del SAT.
- **Fuente:** [RMF 2026, regla 2.7.1.23](https://sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/rmf/RMF_2026-DOF-28122025.pdf).

## A10 Factura global mal llenada

- **Gravedad máxima:** Revisar.
- **Detecta:** Factura a PUBLICO EN GENERAL sin el nodo InformacionGlobal, o global cuya clave de producto no es 01010101, cuyo método no es PUE, cuyo uso no es S01 o cuyo régimen de receptor no es 616.
- **Qué hacer:** Revisa la configuración del sistema de facturación y sustituye la global si todavía se puede cancelar.
- **Origen:** norma o guía del SAT.
- **Fuente:** [RMF 2026, regla 2.7.1.21](https://sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/rmf/RMF_2026-DOF-28122025.pdf); [SAT, guía de llenado del CFDI global 4.0, págs. 10, 11 y 15](https://www.sat.gob.mx/minisitio/Factura/emite_materialdeayudaparafactura.htm).

## A11 CFDI versión 3.3

- **Gravedad máxima:** Atender primero.
- **Detecta:** Comprobante en versión 3.3. Con fecha hasta el 31 de marzo de 2023 es normal y solo se informa; desde el 1 de abril de 2023 ya no se podía emitir así.
- **Qué hacer:** Si es posterior a marzo de 2023, verifica el folio en el portal del SAT antes de usarla.
- **Origen:** norma o guía del SAT.
- **Fuente:** [RMF 2023, transitorios (DOF 27-dic-2022): uso de 3.3 hasta el 31-mar-2023](https://www.dof.gob.mx/nota_detalle.php?codigo=5675764&fecha=27/12/2022).

## A12 Factura sustituida

- **Gravedad máxima:** Revisar.
- **Detecta:** Otro CFDI del lote la sustituye (relación 04). La sustituida no se suma en los totales. También avisa si la sustituida no está en estos archivos.
- **Qué hacer:** Confirma en el SAT que la original esté cancelada con motivo 01.
- **Origen:** norma o guía del SAT.
- **Fuente:** [RMF 2026, regla 2.7.1.34 (cancelación y nuevo CFDI relacionado)](https://sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/rmf/RMF_2026-DOF-28122025.pdf); [SAT, esquema de cancelación de CFDI (motivo 01)](https://www.sat.gob.mx/minisitio/Factura/documentos/EsquemaCancelacionCFDI.pdf).

## A13 CFDI cancelado

- **Gravedad máxima:** Atender primero.
- **Detecta:** La metadata del SAT que cargaste lo marca como cancelado (no se suma), o hay un acuse de solicitud de cancelación en los archivos (se suma, porque la solicitud pudo ser rechazada).
- **Qué hacer:** No lo consideres en la declaración. Si la operación existió, pide el CFDI que lo reemplaza.
- **Origen:** norma o guía del SAT.
- **Fuente:** [CFF, art. 29-A, párrafos sobre cancelación](https://www.diputados.gob.mx/LeyesBiblio/pdf/CFF.pdf).

## A14 Faltan XML

- **Gravedad máxima:** Revisar.
- **Detecta:** La metadata del SAT lista comprobantes vigentes del cliente que no están en los archivos cargados.
- **Qué hacer:** Descarga esos XML. La lista completa va en la hoja «XML que faltan» del Excel.
- **Origen:** criterio de esta herramienta; la fuente da el contexto.
- **Fuente:** [Comparación contra la metadata que descargas del SAT](https://wwwmat.sat.gob.mx/consultas/42968/consulta-y-recuperacion-de-comprobantes-%28nuevo%29).

## A15 RFC en la lista 69-B

- **Gravedad máxima:** Atender primero.
- **Detecta:** El RFC de un proveedor, de un cliente o del propio contribuyente está en la lista del artículo 69-B que cargaste. La gravedad depende de su situación.
- **Qué hacer:** Definitivo: el receptor tiene 30 días desde la publicación en el DOF para acreditar la operación o corregirse. Presunto: junta contrato, entregables y pagos. Consulta la lista vigente antes de decidir.
- **Origen:** norma o guía del SAT.
- **Fuente:** [CFF, art. 69-B](https://www.diputados.gob.mx/LeyesBiblio/pdf/CFF.pdf); [SAT, contribuyentes publicados](https://www.sat.gob.mx/minisitio/DatosAbiertos/contribuyentes_publicados.html).

## A16 Complemento de pago emitido tarde

- **Gravedad máxima:** Revisar.
- **Detecta:** REP emitido después del quinto día natural del mes siguiente al pago. No se marcan los REP que sustituyen a otro.
- **Qué hacer:** Déjalo documentado y ajusta el proceso: los pagos de diciembre vencen el 5 de enero.
- **Origen:** norma o guía del SAT.
- **Fuente:** [RMF 2026, regla 2.7.1.32, último párrafo](https://sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/rmf/RMF_2026-DOF-28122025.pdf); [RMF 2027, regla 2.7.1.31](https://www.dof.gob.mx/nota_detalle.php?codigo=5809324&fecha=29/12/2026).

## A17 RESICO sin retención de 1.25%

- **Gravedad máxima:** Revisar.
- **Detecta:** Persona física en RESICO (régimen 626) factura a una persona moral sin ISR retenido, o con un importe distinto de 1.25% del subtotal menos descuento. Se respeta la leyenda de exención agropecuaria.
- **Qué hacer:** Revisa si la persona moral retuvo y enteró. El CFDI debe mostrar la retención para usarlo como constancia.
- **Origen:** norma o guía del SAT.
- **Fuente:** [LISR, art. 113-J](https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf); [RMF 2026, reglas 3.13.13 y 3.13.26](https://sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/rmf/RMF_2026-DOF-28122025.pdf).

## A18 Método y forma de pago que no cuadran

- **Gravedad máxima:** Revisar.
- **Detecta:** Factura PUE con forma 99 Por definir, o factura PPD con una forma distinta de 99.
- **Qué hacer:** PUE exige señalar cómo se pagó. Si no se pagó en el mes, debe sustituirse por una PPD con forma 99 y emitir REP.
- **Origen:** norma o guía del SAT.
- **Fuente:** [RMF 2026, reglas 2.7.1.29, fr. II, y 2.7.1.39](https://sat.gob.mx/minisitio/NormatividadRMFyRGCE/documentos2026/rmf/rmf/RMF_2026-DOF-28122025.pdf).

## A19 Ingresos RESICO cerca o arriba del tope

- **Gravedad máxima:** Atender primero.
- **Detecta:** Ingresos cobrados en el año, según estos XML, por arriba del tope de RESICO personas físicas: $3,500,000 hasta 2026 y $5,000,000 desde 2027. Avisa desde 80% del tope, que es margen de esta herramienta.
- **Qué hacer:** Compara contra las declaraciones del cliente. Al rebasar el tope se sale del régimen desde el mes siguiente.
- **Origen:** norma o guía del SAT.
- **Fuente:** [LISR, art. 113-E (texto 2026)](https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf); [Reforma a la LISR, DOF 13-nov-2026, art. 113-E](https://www.dof.gob.mx/nota_detalle.php?codigo=5803758&fecha=13/11/2026).

## A20 Moneda extranjera sin tipo de cambio

- **Gravedad máxima:** Revisar.
- **Detecta:** Comprobante en otra moneda sin TipoCambio válido. No se puede convertir y queda fuera de los totales.
- **Qué hacer:** Regístralo a mano con el tipo de cambio que corresponda y pide la corrección.
- **Origen:** norma o guía del SAT.
- **Fuente:** [Anexo 20, guía de llenado CFDI 4.0, campo TipoCambio](http://omawww.sat.gob.mx/tramitesyservicios/Paginas/documentos/Anexo_20_Guia_de_llenado_CFDI.pdf).

## Decisiones de cálculo

- **Emitidas y recibidas:** por el RFC del cliente. Un CFDI a sí mismo se muestra solo como emitido.
- **Lo que no se suma:** canceladas según la metadata, sustituidas por otro CFDI del mismo emisor en el lote (relación 04) y moneda extranjera sin tipo de cambio.
- **Egresos:** restan en el mes de su fecha.
- **IVA por flujo:** las facturas PUE cuentan en el mes de su fecha (RMF 2026, regla 2.7.1.39) y las PPD en el mes de pago de cada REP. No se acredita IVA de facturas con uso D01 a D10.
- **RESICO:** la tasa mensual del art. 113-E se aplica a lo cobrado sin IVA. Hay tabla para 2022 a 2027; en otros años dice «Sin tabla».
- **Combustible en efectivo:** solo se marca a personas morales, porque el art. 147 de la LISR se leyó sin un párrafo equivalente.
- **Zonas rurales:** la LISR permite al SAT liberar de pagar por medios electrónicos donde no hay servicios financieros. El XML no lo dice, así que la alerta aparece igual.
