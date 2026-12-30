# Dependencias, licencias y cadena de suministro — rep-check

Auditoría del árbol de dependencias y de la superficie de confianza del código que se
publica en `https://diegocraft26.github.io/rep-check/`. Complementa
[SECURITY.md](../SECURITY.md) y [PRIVACY.md](../PRIVACY.md).

## Resumen

- **Runtime (se despliega al navegador):** solo 3 bibliotecas, todas MIT:
  `decimal.js`, `fast-xml-parser` y `fflate`. No hay framework de UI ni runtime de
  servidor. El bundle principal pesa ~313 kB (~68 kB gzip) y el worker ~126 kB.
- **Desarrollo/pruebas:** 9 dependencias directas (no se publican en el sitio); el
  lockfile fija 209 paquetes en total con `lockfileVersion: 3`.
- **`npm audit`:** 0 vulnerabilidades en el árbol instalado (`package-lock.json`).
- **Scripts de instalación:** `package.json` no define `preinstall`, `install`,
  `postinstall`, `prepare` ni `prepublish`. En el lockfile el único paquete con
  `hasInstallScript` es `fsevents` (opcional, plataforma macOS; no es dependencia de
  runtime ni se usa en Linux/CI).
- **Overrides de seguridad:** `unzipper` fijado a `0.12.5` y `uuid` a `^11.1.1`
  (dependencias transitivas de `exceljs`, usado solo en pruebas; `unzipper` no se usa
  en runtime porque `exceljs` es devDependency).
- **Verificación automatizada:** `tests/supply-chain.test.ts` (4 pruebas) comprueba el
  whitelist de dependencias runtime, la ausencia de hooks de instalación propios, la
  integridad/registry del lockfile, las licencias directas, que el código fuente solo
  importe esas 3 dependencias y que no use red, almacenamiento, `eval`/`new Function`,
  `innerHTML` dinámico ni recursos externos en HTML/CSS.

## Dependencias de runtime

| Paquete | Versión fijada | Licencia | Uso en `rep-check` |
|---|---:|---|---|
| `decimal.js` | 10.6.0 | MIT | Aritmética decimal exacta (`src/engine/decimal.ts`, `reconcile.ts`, `sort.ts`, `paymentView.ts`). |
| `fast-xml-parser` | 5.12.2 | MIT | Validación y parseo XML de CFDI 4.0 y Pagos 2.0 (`src/engine/parser.ts`), sin resolver entidades externas. |
| `fflate` | 0.8.4 | MIT | Expansión y generación de ZIP/XLSX en memoria (`zip.ts`, `xlsxWriter.ts`, `demoZip.ts`); sin escritura a disco. |

Ninguna biblioteca de runtime realiza peticiones de red, telemetría ni acceso a
almacenamiento. La CSP de producción (`connect-src 'none'`) bloquea cualquier intento
de conexión.

## Dependencias de desarrollo/pruebas (no se publican)

| Paquete | Versión | Licencia | Uso |
|---|---:|---|---|
| `typescript` | 7.1.2 | Apache-2.0 | Chequeo de tipos (`tsc --noEmit`). |
| `vite` | 8.4.6 | MIT | Build/bundling y servidor de preview local. |
| `vitest` | 5.1.2 | MIT | 238 pruebas unitarias (29 archivos). |
| `@vitest/coverage-v8` | 5.1.2 | MIT | Cobertura V8 con umbrales 95/90/95/95. |
| `@playwright/test` | 1.66.1 | Apache-2.0 | 36 pruebas e2e en Chromium (incluye axe-core y rendimiento). |
| `@axe-core/playwright` | 4.14.1 | MPL-2.0 | Auditoría WCAG 2 A/AA automatizada. |
| `exceljs` | 4.4.0 | MIT | Lector independiente para verificar el XLSX generado; **no** entra en el bundle. |
| `ajv` | 8.21.0 | MIT | Validación contra el JSON Schema `docs/schema-conciliacion-v1.json`. |
| `@types/node` | 26.6.12 | MIT | Tipos de Node para scripts/pruebas. |

## Árbol transitivo y licencias

Según `package-lock.json` (209 paquetes, lockfile v3), las licencias presentes en el
árbol son MIT, Apache-2.0, MPL-2.0 (axe-core/Playwright), BSD-3-Clause, ISC,
BlueOak-1.0.0 y combinaciones duales MIT/Zlib o MIT/GPL-3.0 (estas últimas en
dependencias de herramientas de desarrollo, no en runtime). El inventario exacto por
paquete puede consultarse con:

```bash
npm ls --depth=0
node -e "const l=require('./package-lock.json'); for (const [n,m] of Object.entries(l.packages)) if(n && !n.includes('node_modules/', n.length+1)) console.log(n, m.version, m.license)"
```

> Nota: esta lista es informativa y no constituye asesoría legal. Antes de redistribuir
> el repo, revisa las licencias de las dependencias de desarrollo que uses.

## Superficie de confianza del código propio

Verificado en `tests/supply-chain.test.ts` y por revisión manual:

- `src/` solo importa `decimal.js`, `fast-xml-parser` y `fflate`; el resto son módulos
  locales.
- No hay `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `localStorage`,
  `sessionStorage`, `indexedDB`, cookies, `eval`, `new Function`, `document.write`,
  `outerHTML` ni `insertAdjacentHTML` en `src/`.
- Hay un único `innerHTML` (`app.innerHTML = \`…\``) que asigna la **plantilla estática**
  de la aplicación al arrancar, sin datos de usuario; todo XML/nombre de archivo/mensaje
  se inserta con `textContent`/`createElement` (probado en e2e con payloads XSS).
- `index.html`, `privacidad.html` y `style.css` no cargan scripts, estilos ni imágenes
  externas; el manifest e ícono apuntan a rutas locales (`./`).
- Los XML nunca salen del navegador: el worker lee `File`/`Blob` locales y el e2e de
  privacidad exige 0 peticiones de red al procesar/exportar.

## Cómo actualizar una dependencia

1. `npm outdated` para detectar versiones nuevas.
2. Actualizar con `npm install <paquete>@<versión>` (o `npm install -D ...`) y revisar
   el diff de `package.json`/`package-lock.json`.
3. `npm audit` debe quedar en 0; si un aviso transitivo lo requiere, añadir un
   `override` justificado en `package.json` y documentarlo aquí.
4. Ejecutar `npm test`, `npm run test:coverage`, `npm run build`,
   `npm run test:e2e` y `bash scripts/verify.sh` (o `npm run verify`).
5. Para dependencias de runtime, revisar que no introduzcan red/almacenamiento/telemetría
   y que la CSP (`connect-src 'none'`) siga siendo válida; `tests/supply-chain.test.ts`
   fallará si se añade una importación runtime no permitida.
6. Actualizar este documento, `SECURITY.md`, `CHANGELOG.md`, `STATUS.json`,
   `metrics.jsonl`, `METRICS.md` e `INFORME-FINAL.md`.

## Evidencia

- `npm audit` → `found 0 vulnerabilities` (`agente/evidencia/npm-audit-ronda53.log`).
- `npm ls --depth=0` → 12 dependencias directas (3 runtime + 9 desarrollo).
- `tests/supply-chain.test.ts` → 4 pruebas en verde.
- `package-lock.json` con `lockfileVersion: 3`, `resolved` en `https://registry.npmjs.org/`
  e `integrity` sha512 en todas las dependencias directas.
