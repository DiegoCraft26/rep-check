# Privacidad — rep-check

> Página estática publicada en el sitio: **https://diegocraft26.github.io/rep-check/privacidad.html**
> (enlazada desde el pie de la aplicación; sin scripts ni peticiones de red, con su
> propia Content-Security-Policy). Este documento `PRIVACY.md` es la versión fuente.

**Resumen:** `rep-check` procesa tus XML **100% dentro de tu navegador**. Tus archivos no
se suben, no se envían a ningún servidor y no se comparten con terceros. Al procesar XML
o generar el Excel **no se realiza ninguna petición de red**.

## Qué datos procesa

- Los archivos XML que tú arrastras o seleccionas (facturas CFDI 4.0 y complementos de
  pago Pagos 2.0), leídos localmente mediante la API `File`/`Blob` del navegador.
- La lista 69-B (`.csv`) y la metadata del SAT (`.txt`) que decidas cargar. Se quedan en la memoria
  de la pestaña hasta que presionas **Limpiar** o la cierras.
- Los archivos `.zip` se expanden **en memoria** dentro del Web Worker con `fflate`;
  solo se leen sus entradas `.xml`, `.txt` y `.csv`, nunca se escriben en disco ni se envían a red.
- El contenido se procesa en memoria en un **Web Worker** local (`src/worker/rep.worker.ts`)
  usando el motor determinista (`src/engine/`). No interviene IA ni servicio externo.
- Los resultados (tablas, resumen y alertas) viven solo en la memoria de la pestaña.
  No se guardan en `localStorage`, `sessionStorage`, IndexedDB ni cookies. Tampoco el nombre del
  despacho ni las notas del reporte.

## Qué datos se transmiten

- **Ninguno.** La aplicación no incluye analítica, fuentes externas, CDN, publicidad ni
  llamadas `fetch`/`XMLHttpRequest`/`WebSocket`/`sendBeacon` hacia servidores.
- Además, el build de producción publica una **Content-Security-Policy** que impone
  `connect-src 'none'`, `script-src 'self'`, `worker-src 'self'`, `object-src 'none'` y
  `form-action 'none'`: el propio navegador bloquea cualquier intento de conexión de
  red o script externo. La prueba e2e de privacidad verifica la meta CSP y que un
  `fetch()` a un dominio externo es rechazado.
- Todos los recursos de la aplicación (HTML, CSS, JavaScript, Web Worker, ícono y los
  30 fixtures sintéticos de la demo) están empaquetados en el propio sitio estático.
- La demo “Cargar demo (30 casos ficticios)” usa datos **sintéticos** incluidos en el
  paquete JavaScript; no descarga archivos ni consulta al SAT.
- Las exportaciones (Excel con escritor OOXML propio + `fflate`, JSON, resumen de texto
  para portapapeles y PDF vía impresión del navegador) se generan localmente; ninguna
  se sube a un servicio externo.

## Hospedaje en GitHub Pages

El sitio se publica como páginas estáticas en GitHub Pages
(`https://diegocraft26.github.io/rep-check/`). Como cualquier sitio web, el servidor de
GitHub Pages registra las peticiones iniciales de los archivos estáticos (HTML/JS/CSS)
necesarias para cargar la página y puede registrar la IP y el agente de usuario según
la política de privacidad de GitHub. Esa carga inicial **no incluye ningún XML tuyo**:
los XML solo existen en tu equipo y se leen localmente después de la carga. Si deseas
evitar incluso esa carga, descarga el repositorio y usa `npm run preview` en local sin
tráfico externo.

## Cómo se verifica

La prueba end-to-end `e2e/app.spec.ts` (“privacidad: cero peticiones de red al procesar
XML y exportar Excel”):

1. Carga la página.
2. Empieza a escuchar todos los eventos `request` de Playwright.
3. Carga XML (factura, REP, nota de crédito y un XML roto) mediante el input de archivos.
4. Espera el resultado y exporta el Excel.
5. Exige que la lista de peticiones de red registradas durante todo el procesamiento y
   la exportación sea **vacía**.
6. Comprueba que la meta `Content-Security-Policy` contiene `connect-src 'none'` y
   `worker-src 'self'`, y que un `fetch()` externo es bloqueado por el navegador.

También la prueba “accesibilidad y alcance...” verifica que los recursos solicitados al
cargar la página son únicamente los del propio sitio local, sin dominios externos.

## Seguridad de los datos mostrados

- La interfaz inserta texto con `textContent`/DOM APIs (sin `innerHTML` con datos del
  usuario), evitando ejecución de scripts provenientes de nombres de archivo o XML.
- La exportación neutraliza celdas de texto que comienzan con `=`, `+`, `-`, `@`,
  tabulador, retorno de carro o salto de línea (inyección de fórmulas) anteponiendo
  un apóstrofo.
- Los XML se limitan a 5,000,000 de caracteres por archivo; los archivos que no son
  `.xml` se ignoran.
- El repositorio y los fixtures contienen exclusivamente datos sintéticos; no hay XML
  reales.

## Retención y borrado

No hay almacenamiento persistente: al cerrar o recargar la pestaña se descarta todo lo
procesado. El archivo Excel descargado queda en tu equipo bajo tu control.

## Contacto

Para reportar una duda de privacidad o seguridad, abre un issue en
https://github.com/DiegoCraft26/rep-check/issues sin adjuntar XML reales ni datos
fiscales sensibles.
