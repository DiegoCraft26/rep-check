# Seguridad — rep-check

`rep-check` es una aplicación estática que procesa XML **localmente en el navegador**.
Este documento resume el modelo de amenazas, los controles implementados, la
verificación y los riesgos residuales.

## Reportar una vulnerabilidad

Abre un issue en https://github.com/DiegoCraft26/rep-check/issues describiendo el
impacto y los pasos de reproducción **sin adjuntar XML reales, datos fiscales,
credenciales ni secretos**. Si el reporte requiere discreción, indica solo la
naturaleza del problema y un canal de contacto.

Versiones soportadas: la rama `main` y el sitio publicado en
https://diegocraft26.github.io/rep-check/ (versión `1.0.x`, reglas `1.2.0`).

## Modelo de amenazas y límites de confianza

| Elemento | Confianza | Notas |
|---|---|---|
| XML de entrada (contenido y nombres de archivo) | **No confiable** | Puede venir de terceros, estar mal formado, ser enorme, contener texto con fórmulas o intentar XXE/XSS. |
| Navegador del usuario | Confiable | Todo el procesamiento y el parseo ocurren aquí. |
| Código estático servido por GitHub Pages | Confiable (mismo origen) | Build de Vite con assets locales; sin CDN, fuentes externas ni analítica. |
| Servidor | **No existe** | No hay backend, cuentas, base de datos ni subida de archivos. |
| Excel generado | Salida | Se descarga localmente; las celdas de texto se sanean. |
| Dependencias npm | Cadena de suministro | Versiones fijadas por `package-lock.json`; `npm audit` en 0. |

## Controles implementados

### 1. Cero red y CSP estricta

- No hay `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, cookies,
  `localStorage` ni `IndexedDB` en el código de la aplicación.
- El build de producción inyecta (plugin `rep-check-production-csp` en
  `vite.config.ts`, solo `apply: 'build'`) una `Content-Security-Policy`:
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:; font-src 'self'; worker-src 'self'; connect-src 'none';
  object-src 'none'; base-uri 'self'; form-action 'none'`.
- `connect-src 'none'` bloquea en el navegador cualquier intento de conexión de red.
- Prueba e2e `privacidad: cero peticiones de red al procesar XML y exportar Excel`:
  1) escucha todos los eventos `request` durante la carga de XML y la exportación y
     exige lista vacía; 2) verifica la meta CSP; 3) comprueba que un `fetch()` externo
     es rechazado por el navegador; 4) verifica que la carga inicial solo pide recursos
     del propio origen; 5) comprueba que no hay `localStorage`/`sessionStorage`/cookies y
     que un script inline insertado dinámicamente es bloqueado por la CSP.

### 2. Parseo de XML no confiable

- `fast-xml-parser` 5.12.2 (con `XMLValidator`) + límite de **5,000,000 de
  caracteres** por archivo (`R01:ARCHIVO_GRANDE`).
- XML mal formado, raíz distinta de `cfdi:Comprobante`, versión no soportada, campos
  faltantes o complementos incompletos se reportan como alerta sin lanzar excepción y
  sin abortar el lote (`src/engine/parser.ts`).
- **XXE / entidades externas:** el parser no resuelve DTD ni entidades externas; la
  prueba `DOCTYPE con entidad externa no expande archivos locales` verifica que el
  contenido de `file:///etc/passwd` no aparece en el resultado.
- Los `.txt` y `.csv` se leen para saber si son la metadata del SAT o la lista 69-B; si no lo son, se
  ignoran. Los demás archivos se ignoran sin leerlos y solo se cuentan.
- **ZIP no confiable (`src/engine/zip.ts`):** se expande en memoria con `fflate` y solo
  se extraen entradas `.xml`, `.txt` y `.csv`; límites anti zip-bomb: 120,000,000 bytes comprimidos,
  300,000,000 bytes descomprimidos totales, 5,000,000 bytes por archivo y 20,000
  entradas. Las entradas omitidas emiten `R01:ZIP_LIMITE` (aviso); ZIP corrupto
  `R01:ZIP_INVALIDO`, ZIP sin XML `R01:ZIP_SIN_XML`, ZIP grande `R01:ZIP_GRANDE`. No
  se escriben archivos al sistema: los nombres internos solo se muestran como texto
  con `textContent`; no hay recursión de ZIP dentro de ZIP ni soporte de cifrado.
- Los importes se validan con una expresión estricta (`^-?\d+(\.\d+)?$`) y se operan
  con `decimal.js` (precisión 28, `ROUND_HALF_UP`), sin `parseFloat` para dinero.
- `fast-xml-parser` se actualizó a `5.12.2` para cubrir avisos de DoS (ReDoS/tiempo
  cuadrático en `XMLValidator` y escaneo de etiquetas).

### 3. XSS y manejo seguro del DOM

- La plantilla estática se inserta una sola vez; todos los datos provenientes de XML
  o nombres de archivo se insertan con `textContent`, `createElement` o
  `document.createTextNode` (nunca `innerHTML` con datos del usuario).
- La CSP de producción prohíbe scripts inline y scripts de terceros
  (`script-src 'self'`).
- Los mensajes de error del parser/worker se muestran como texto.

### 4. Inyección de fórmulas en Excel

- `sanitizeCellText` (`src/engine/exportExcel.ts`) antepone un apóstrofo a cualquier
  celda de texto que comience con `=`, `+`, `-`, `@`, tabulador, CR o LF, y
  trunca a 32,767 caracteres después de sanear.
- Se aplica a nombres de archivo, RFC, nombres, folios, mensajes y demás texto
  proveniente del lote. Las celdas numéricas se escriben como números controlados.
- Pruebas: `neutraliza inyección de fórmulas...`,
  `un nombre de archivo malicioso se exporta como texto, no como fórmula` y
  `sanitizeCellText trunca textos...`.

### 5. Dependencias y cadena de suministro

- `npm audit` → **0 vulnerabilidades** (revisado en cada ronda; último `npm-audit-ronda53.log`), tras:
  - `fast-xml-parser` 5.12.2 (corrige avisos de DoS),
  - `vite` 8.4.6, `vitest` 5.1.2, `@vitest/coverage-v8` 5.1.2, `typescript` 7.1.2,
    `@types/node` 26.6.12, `@playwright/test` 1.66.1, `@axe-core/playwright` 4.14.1, `ajv` (validador JSON Schema en pruebas),
  - `overrides` para `unzipper` 0.12.5 y `uuid` 11.1.1 (dependencias transitivas de
    `exceljs` 4.4.0; corrigen Zip Slip y falta de comprobación de límites en `uuid`).
    `exceljs` está ahora solo en `devDependencies` como lector independiente de los
    XLSX en pruebas; el runtime usa el escritor propio `src/engine/xlsxWriter.ts` con
    `fflate` (dependencias runtime: `decimal.js`, `fast-xml-parser`, `fflate`).
- El `package-lock.json` fija el árbol completo; CI (`.github/workflows/ci.yml`)
  ejecuta `npm ci`, `npm test` y `npm run build` en cada push/PR a `main`.
- `npm audit` puede ejecutarse localmente con `npm run audit`.

### 6. Entorno de desarrollo

- `vite.config.ts` fija `server.host = '127.0.0.1'`, por lo que el servidor de
  desarrollo no queda expuesto a la red local.
- La CSP se inyecta solo en build de producción para no romper el HMR de desarrollo;
  las pruebas de seguridad corren contra el build de producción servido por
  `vite preview`.

### 7. Privacidad

- Sin telemetría, sin cuentas, sin cookies, sin persistencia local.
- Ver [PRIVACY.md](PRIVACY.md) para el detalle y la verificación.

Inventario de dependencias, licencias y cadena de suministro en
[docs/DEPENDENCIAS.md](docs/DEPENDENCIAS.md).

## Riesgos residuales y limitaciones aceptadas

- **GitHub Pages** registra las peticiones estáticas de carga inicial (IP, agente de
  usuario) como cualquier sitio; no recibe los XML.
- **Disponibilidad del navegador:** un lote enorme de XML válidos puede consumir
  memoria/CPU; se limita el tamaño por archivo, no el número total de archivos. Las
  tablas renderizan inicialmente 300 filas por vista con botón “Mostrar más” (+300).
- **Dependencias en el bundle:** el JS principal pesa ~315 kB (~68 kB gzip) y el
  Web Worker ~127 kB; es código local del mismo origen. No se ejecuta código remoto.
- **Dependencias de desarrollo:** las herramientas de build/pruebas no se despliegan
  al sitio; los avisos actuales están en 0 con las versiones fijadas.
- **Criptografía/firma:** no se valida el sello digital ni el certificado del SAT; el
  motor verifica estructura, UUID, importes y reglas de conciliación documentadas.
- **No sustituye validación fiscal oficial:** ver KNOWN_ISSUES.md y RULES.md.

## Verificación rápida

```bash
npm audit                  # 0 vulnerabilidades
npm test                   # 240 pruebas unitarias, incluidas XXE, fórmula maliciosa, XLSX, JSON Schema, ZIP, fuzz, tolerancia, invariantes, parser y propiedades
npm run build && npm run test:e2e   # incluye privacidad (0 red), CSP y fetch bloqueado
bash scripts/verify.sh     # verificación completa del proyecto
```
