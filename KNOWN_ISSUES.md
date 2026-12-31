# Fallas y limitaciones conocidas — rep-check

Documento vivo. Se actualiza en cada ronda de mejora.

## Funcionales / alcance

1. **Cancelaciones desconocidas.** El XML no contiene el estatus posterior de cancelación
   de una factura o complemento. Una factura cancelada puede aparecer `PAGADA`,
   `PARCIAL` o `SIN_REP`. La herramienta lo advierte en pantalla y no consulta al SAT.
2. **Notas de crédito no ajustan saldo automáticamente.** Los CFDI de egreso (`E`) con
   `CfdiRelacionados` se detectan y marcan la factura como `REVISAR` (`R12`), conservando
   el UUID de la nota en el resultado. El motor no resta el importe de la nota de crédito
   porque puede existir una sustitución, devolución parcial o pago previo. Ver RULES.md.
3. **Solo CFDI 4.0 y Pagos 2.0.** Facturas CFDI 3.3, complementos Pagos 1.0, nómina,
   traslados, retenciones, comercio exterior u otros tipos se reportan como no soportados
   (`R01:VERSION_NO_SOPORTADA`, `R01:TIPO_NO_SOPORTADO`, `R03:VERSION_PAGOS`) y no se
   concilian. No se soportan pagos en especie ni compensaciones especiales.
4. **Facturas PUE no se concilian.** Se muestran como `NO_PPD` con pagado y saldo `0.00`.
   Si un REP las referencia se emite `R02:DOCTO_A_NO_PPD`.
5. **Monedas mezcladas en totales.** Los totales agregados de pantalla y Excel suman solo
   facturas `MXN`. Las facturas en moneda extranjera se muestran por separado y se cuenta
   cuántas hay; no se convierten a MXN entre sí. El tipo de cambio de la factura solo se
   valida como presente y positivo, no se usa para convertir el total de la factura.
6. **Regla R10 y pagos con moneda distinta a `MonedaDR`.** Conforme a la guía oficial
   del SAT, si `MonedaDR == MonedaP` se usa factor 1 (y `EquivalenciaDR` debe ser 1),
   y si difieren se **divide `ImpPagado / EquivalenciaDR`** (con hasta 10 decimales en
   `EquivalenciaDR`). La comparación contra `Pago.Monto` usa los
   límites inferior y superior de la guía SAT (pág. 33). Los decimales por moneda salen de
   una lista corta (JPY 0, KWD 3…); las que no están en ella se tratan con 2.
7. **Comparación de RFC y fechas.** Los RFC se comparan como texto exacto en mayúsculas
   tal como aparecen en el XML (sin validar dígito verificador ni régimen fiscal). Las
   fechas se comparan por la parte `YYYY-MM-DD` de `FechaPago` contra la fecha de la
   factura; no se valida zona horaria ni hora.
8. **Duplicados.** Si el mismo UUID aparece en varios archivos se conserva el primero en
   orden alfabético y se emite aviso `R01:UUID_DUPLICADO`. Si el lote contiene dos
   versiones distintas del mismo comprobante se usa la primera y se emite el error
   `R01:UUID_CONFLICTO`, que deja las facturas afectadas en `REVISAR`.
9. **UUID huérfanos.** Un REP que referencia una factura fuera del lote se reporta como
   `R05:UUID_HUERFANO`; no se intenta adivinar ni emparejar por folio o importe.
10. **Tolerancia de redondeo fija de 0.01.** No es configurable desde la interfaz.
11. **Un REP con varios pagos y varias monedas.** `Totales.MontoTotalPagos` se compara
    en MXN contra la suma de `Pago.Monto × TipoCambioP`. No se verifica que el tipo de
    cambio sea el publicado en el DOF.
12. **Parcialidades fuera de orden.** Se ordenan por `FechaPago`,
    `NumParcialidad` y archivo. Un `NumParcialidad` que inicia en 2 sin la
    parcialidad 1 en el lote se marca `R07:PARCIALIDAD_ORDEN`.
13. **XML mal formado o sin timbre.** Se reporta como error de archivo y no se incluye en
    la conciliación. Un XML con BOM o espacios iniciales se limpia; entidades externas
    (XXE) no se resuelven (se usa `fast-xml-parser` sin DTD/entidades externas).
14. **Archivos que no son `.xml`** se ignoran y se cuentan como “archivos no XML
    ignorados”; los `.rar`, `.7z` y similares además generan `R01:ARCHIVO_NO_LEIDO`.

## Rendimiento y navegador

15. **Límite por archivo:** 5,000,000 de caracteres; los archivos mayores se rechazan con
    `R01:ARCHIVO_GRANDE` para evitar bloquear la pestaña.
16. **Lotes muy grandes:** las tablas renderizan inicialmente 300 filas por vista y
    ofrecen **Mostrar más** (+300 por clic); el resto puede acotarse con filtros. El
    resumen, el Excel y el JSON incluyen todas las facturas. La impresión/PDF imprime
    las filas actualmente renderizadas (las ampliadas con “Mostrar más”) y las tres
    vistas; para lotes mayores conviene exportar el Excel/JSON.
    La exportación XLSX de un lote muy grande (decenas de miles de filas) puede tardar
    varios segundos y consumir memoria; se recomienda filtrar o dividir el lote.
17. **Navegadores:** requiere navegador moderno con ES2022, Web Worker tipo módulo,
    `File`/`Blob` y `DataTransfer`. Probado en Chromium (Playwright 1.66). No se probó en
    Safari antiguo ni en navegadores móviles integrados.
18. **Worker:** se leen los archivos secuencialmente con `File.text()`; 5,000 XML
    sintéticos toman ~0.7–0.8 s en UI y ~0.6–0.8 s en el motor, dentro de la meta de <10 s.
    No hay cancelación explícita de un procesamiento en curso (solo se ignora el
    resultado de una ejecución anterior).

## Revisor de CFDI

- **Vigencia:** no consulta al SAT. Una factura cancelada se ve vigente si no cargas la metadata.
- **Formatos sin comparar con un archivo real del SAT:** la metadata (`.txt`), el acuse de cancelación y
  el CSV de la lista 69-B. Se leen por el nombre de sus columnas; si el SAT los cambia, el archivo puede
  no reconocerse y el sitio lo dice.
- **Clientes propuestos:** si las carpetas no traen el RFC, se elige el que más se repite. Un proveedor muy
  frecuente puede salir propuesto: se corrige en «Elegir clientes».
- **Cada carga reemplaza a la anterior.** Para juntar meses o clientes, arrastra todo en la misma carga.
- **IVA por flujo e ISR de RESICO:** estimaciones. Una PUE pagada en otro mes queda en el mes de su fecha.
- **Impuestos locales, IEPS retenido y complementos distintos de pagos, nómina e impuestos locales:** se
  suman o se ignoran, pero no se revisan.
- **Navegador:** las pruebas e2e del revisor (`e2e/revisor.spec.ts`) no se corrieron en la máquina donde se
  escribieron, porque no se pudo descargar Chromium. Falta correrlas antes de publicar.

## Privacidad / seguridad

19. **GitHub Pages** registra las peticiones estáticas de carga inicial (HTML/JS/CSS,
    manifest e ícono), como cualquier sitio web. No recibe los XML, que nunca salen del
    navegador. Ver PRIVACY.md.
20. **Bundle:** el JS principal pesa ~315 kB (~68 kB gzip) y el CSS ~15 kB (~4 kB gzip)
    gracias al escritor XLSX propio con `fflate`; el Web Worker pesa ~127 kB. ExcelJS ya
    no se incluye en el runtime (solo se usa como lector independiente en pruebas). Todo
    es código local del mismo origen.
21. **Enlaces externos** en el pie de página apuntan a GitHub (código, reglas,
    privacidad). Solo se abren si el usuario hace clic; no se solicitan al cargar.
22. **No hay autenticación ni multiusuario:** cualquiera con la URL puede usar la
    herramienta con sus propios archivos locales; no se almacena nada.

## Pruebas / documentación

23. **Fixtures sintéticos:** 30 casos (65 XML) cubren todas las reglas, pero no
    sustituyen una validación con CFDIs timbrados reales contra el SAT. No se incluyen
    XML reales por privacidad.
24. **Fundamento SAT:** las 12 reglas se documentan con referencia al Anexo 20
    (CFDI 4.0) y a la Guía de llenado del complemento para recepción de pagos versión
    4.0, ambas verificadas en el sitio oficial del SAT el 2026-12-30 (URLs y extractos
    en `RULES.md`), más CFF art. 29/29-A y RMF reglas 2.7.1.29/2.7.1.32. No sustituye
    asesoría fiscal ni la validación de sellos/cancelaciones del SAT.
25. **Verificación de URL publicada:** `scripts/verify.sh` descarga la URL y exige HTTP
    200; GitHub Pages puede tardar algunos segundos/minutos en propagar un despliegue
    nuevo (se reintenta durante el despliegue).

## Entrada ZIP y capacidad offline

26. **Archivos `.zip`:** solo se procesan entradas con extensión `.xml` (sin distinguir
    mayúsculas); los demás archivos del ZIP se ignoran. No hay ZIP recursivo ni ZIP
    cifrados (se reportan como `R01:ZIP_INVALIDO`). Límites: 120 MB comprimidos, 300 MB
    descomprimidos totales, 5 MB por archivo y 20,000 entradas; lo que exceda el límite
    se omite con el error `R01:ZIP_LIMITE`. Un comprimido dentro del ZIP no se abre
    (`R01:ZIP_ANIDADO`). Solo se soportan métodos de compresión
    estándar de `fflate` (almacenar/deflate). Los nombres internos (incluidos `../`)
    se conservan solo como etiqueta de texto en memoria; nunca se escriben en disco.
27. **Sin service worker:** el manifest y el ícono son metadatos locales; la app no
    registra service worker ni caché offline persistente. Una vez cargada la página, el
    procesamiento y las exportaciones funcionan sin red; para abrir la app de nuevo se
    necesita el sitio o servir `dist/` localmente.

## CI, cobertura y auditoría

28. **CI (GitHub Actions):** `.github/workflows/ci.yml` ejecuta en push/PR a `main`:
    fixtures `--check`, `npm ci`, `test:coverage` (umbrales 95/90/95/95), `stress`,
    `build`, Chromium y `test:e2e` (Node 22). Usa `actions/checkout@v7` y
    `actions/setup-node@v7` (sin aviso de deprecación de Node 20). La publicación en
    GitHub Pages se hace con `scripts/deploy.sh` (rama `gh-pages`) y no depende de la CI.
29. **Cobertura y estrés:** la suite normal son 240 pruebas unitarias (cobertura motor
    98.84% stmts / 94.73% ramas / 100% funcs / 99.51% líneas, con umbrales) y 39 e2e.
    `npm run stress` (separado) añade 4,000 XML mutados, 200 lotes aleatorios, 8,000
    facturas válidas (~0.6 s) y 300 mutaciones de REP; no sustituye una validación con
    CFDIs reales timbrados.
30. **Verificación documental:** `npm run docs:check` (70 comprobaciones) y
    `scripts/verify.sh` validan enlaces, artefactos, `STATUS.json`/`metrics.jsonl`,
    fixtures sintéticos, cifras clave y ausencia de secretos evidentes; no es un
    escáner de seguridad completo (ver `SECURITY.md` y `docs/DEPENDENCIAS.md`).
31. **Accesibilidad automatizada:** axe-core WCAG 2 A/AA se ejecuta en escritorio
    (claro/oscuro), móvil 390×844, 320×640 con estados filtrados, página de privacidad y
    con `prefers-reduced-motion` y espaciado de texto WCAG 1.4.12; no sustituye una
    auditoría manual con lectores de pantalla reales.
