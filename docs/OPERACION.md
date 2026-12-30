# Runbook de operación — rep-check

Guía práctica para desarrollar, probar, regenerar artefactos, publicar y resolver
problemas de `rep-check`. Para arquitectura ver [ARQUITECTURA.md](ARQUITECTURA.md);
para requisitos y pruebas, [TRAZABILIDAD.md](TRAZABILIDAD.md).

## 1. Requisitos

- Node.js 20+ (probado con Node 24) y npm.
- Python 3 (solo para regenerar/verificar los fixtures sintéticos).
- Navegador Chromium de Playwright: `npx playwright install chromium`.
- `gh` autenticado como `DiegoCraft26` (solo para publicar en GitHub Pages).
- No se requieren variables de entorno, claves ni servicios externos en runtime.

## 2. Instalación y desarrollo local

```bash
npm ci                 # instala dependencias fijadas por package-lock.json
npm run dev            # Vite dev en http://127.0.0.1:5173 (sin CSP de producción)
npm run preview        # sirve dist/ en http://127.0.0.1:4173 (con CSP)
```

La CSP estricta se inyecta solo en build de producción (`npm run build`), por lo que
`npm run dev` conserva HMR sin bloqueos. Para probar privacidad/CSP usa `preview` o
el sitio publicado.

## 3. Comandos principales

| Comando | Qué hace |
|---|---|
| `npm test` | 236 pruebas unitarias Vitest (motor, parser, Excel/JSON/texto, ZIP, fuzz, tolerancia, invariantes, estáticos, rendimiento, vistas). |
| `npm run test:coverage` | Cobertura V8 de `src/engine/` (98.82% sentencias / 93.47% ramas / 100% funciones / 99.50% líneas; umbrales 95/90/95/95); genera `coverage/` (ignorado por git). |
| `npm run test:e2e` | 33 pruebas Playwright contra `dist/` (requiere build previo; `verify.sh` lo hace). Incluye privacidad/CSP, axe-core WCAG 2 A/AA (claro/oscuro/móvil), ZIP, exportaciones, impresión/PDF, paginación, enlaces Alerta/Pago→Factura y rendimiento 5,000 XML. |
| `npm run build` | `tsc --noEmit && vite build` → `dist/` con CSP, worker y página de privacidad. |
| `npm run audit` | `npm audit` (debe reportar 0 vulnerabilidades). |
| `npm run docs:check` | Consistencia documental: archivos requeridos, enlaces locales, referencias HTML, fixtures sintéticos, STATUS/metrics/METRICS, sin secretos evidentes y cifras clave (también corre dentro de `verify.sh`). |
| `npm run stress` | Suite de estrés/fuzz separada: 4,000 XML mutados, 200 lotes aleatorios, 8,000 facturas válidas (~2 s). |
| `npm run fixtures` | Regenera `fixtures/xml/` (30 casos, 65 XML) y `fixtures/manifest.json` desde `fixtures/generate.py`. |
| `python3 fixtures/generate.py --check` | Verifica que fixtures y manifest están sincronizados (`FIXTURES OK`). |
| `npm run screenshots` | Build + preview local + 6 capturas en `docs/screenshots/` con Playwright. |
| `npm run verify` | Ejecuta `bash scripts/verify.sh` (tests, build, e2e, STATUS/métricas/docs y HTTP 200 de la URL publicada). |
| `npm run smoke:live` | Suite de 35 comprobaciones funcionales contra el sitio publicado (o `REP_CHECK_URL`): demo, filtros, detalle, enlaces, portapapeles, Excel/JSON/ZIP, privacidad, `privacidad.html` y móvil. |
| `npm run deploy` | Build y publicación de `dist/` en la rama `gh-pages` (push forzado). |

## 4. Flujo de trabajo recomendado

1. Edita código/documentación en `src/`, `tests/`, `e2e/`, docs o fixtures.
2. Corre `npm test` y `npm run test:e2e` (o `bash scripts/verify.sh` si ya construiste).
3. Si cambian fixtures: `python3 fixtures/generate.py && python3 fixtures/generate.py --check`.
4. Si cambia la UI: `npm run screenshots` y revisa las imágenes de `docs/screenshots/`.
5. Actualiza `CHANGELOG.md`, `STATUS.json`, `metrics.jsonl`, `METRICS.md` y la
   documentación afectada (`RULES.md`, `README.md`, `KNOWN_ISSUES.md`, etc.).
6. `bash scripts/verify.sh` debe terminar con `VERIFY OK`.
7. Publica: `npm run deploy` (y espera a que GitHub Pages sirva el build nuevo; ver §6).

## 5. Fixtures sintéticos

- `fixtures/generate.py` es la fuente de verdad; es determinista y no contiene datos
  reales. Genera 30 casos (`01-...` a `30-...`) con UUID únicos por caso y
  `fixtures/manifest.json` con `invoices`, `alertCodes`, `fileErrors`, `orphanUuids` y
  `paymentDocs` esperados.
- `tests/fixtures.test.ts` recorre los 30 casos contra el manifest y ejecuta
  `generate.py --check`.
- **Nunca** agregues XML reales al repo ni a los fixtures. Si necesitas un caso nuevo,
  agrégalo al generador con datos ficticios y actualiza el manifest (el número de
  fixtures del objetivo es 30; mantenerlo si se valida ese requisito).

## 6. Build y publicación en GitHub Pages

```bash
npm run build
npm run deploy   # build + rama huérfana gh-pages con .nojekyll + push forzado
```

- Repo: `https://github.com/DiegoCraft26/rep-check` (público).
- Sitio: `https://diegocraft26.github.io/rep-check/` (ver `deploy-url.txt`,
  `STATUS.json`). Página de privacidad: `.../rep-check/privacidad.html`.
- Pages sirve desde la rama `gh-pages`, ruta `/`.
- **Propagación:** el build de Pages puede tardar ~1–3 min y el CDN cachea HTML con
  `cache-control: max-age=600`. Para verificar el build nuevo, compara el hash
  `assets/index-*.js` publicado con `ls dist/assets/index-*.js`; si sigue el viejo,
  espera o consulta `gh api repos/DiegoCraft26/rep-check/pages/builds`.
- `scripts/verify.sh` comprueba HTTP 200 del sitio y texto esperado; puede pasar con
  el build anterior mientras el nuevo propaga. Un smoke test con Playwright sobre la
  URL publicada confirma el comportamiento real (demo, `data-testid`, CSP).
- `scripts/deploy.sh` valida que el directorio temporal sea `/tmp/tmp.*` antes de
  borrarlo y limpia con `trap` al salir.

## 7. CI

`.github/workflows/ci.yml` en cada push/PR a `main`:

1. `python3 fixtures/generate.py --check`
2. `npm ci`
3. `npm run test:coverage` (umbrales 95/90/95/95)
4. `npm run stress`
5. `npm run build`
6. `npx playwright install --with-deps chromium`
7. `npm run test:e2e`

## 8. Solución de problemas

| Síntoma | Causa probable / solución |
|---|---|
| `npm run test:e2e` falla al iniciar `webServer` | Puerto 4173 ocupado por otro preview. Cierra el proceso (`fuser -k 4173/tcp` o `pkill -f "vite preview"`) y reintenta. |
| Playwright: `Executable doesn't exist` | Falta el navegador: `npx playwright install chromium`. |
| `scripts/verify.sh`: deploy HTTP != 200 | Espera la propagación de Pages (~1–3 min) o revisa que la rama `gh-pages` tenga `index.html` y `.nojekyll`. |
| El sitio muestra el build anterior | Caché CDN de Pages (`max-age=600`) o build en cola; espera y compara el hash del asset. |
| Error de CSP en consola por recurso externo | Es el comportamiento esperado: `connect-src 'none'`, `script-src 'self'`. La app no debe cargar recursos externos. |
| ZIP reportado como `R01:ZIP_INVALIDO` | ZIP corrupto, cifrado o método no soportado; solo se extraen `.xml` con deflate/store. |
| Factura en `SIN_REP` | No hay REP en el lote para esa factura; no es incumplimiento. Revisa que el REP esté en la carpeta/ZIP. |
| Factura en `REVISAR` | Tiene alertas (RFC, saldo insoluto, parcialidades, moneda, totales, fecha o NC). Abre su detalle y la pestaña Alertas. |
| `npm run screenshots` falla por puerto | Cierra cualquier `npm run preview` previo; el script usa `--strictPort` en 4173. |
| `npm audit` reporta avisos nuevos | Revisa `package.json` (`overrides` de `unzipper`/`uuid`), actualiza la dependencia y vuelve a correr `npm test`/`build`/`test:e2e`. |

## 9. Seguridad y privacidad operativas

- No hay secretos en el repo ni en el runtime; no agregues tokens, `.env` ni claves.
- No proceses XML reales en pruebas ni los subas al repo; usa `fixtures/generate.py`.
- Antes de publicar: `npm run audit` = 0, `bash scripts/verify.sh` = `VERIFY OK`, y
  confirma que no hay `XML`/datos personales en `git status`.
- Detalles de controles en [SECURITY.md](../SECURITY.md) y [PRIVACY.md](../PRIVACY.md).

## 10. Rollback

- Código: `git revert <commit>` (o `git reset --hard <commit>` si es local) y push a
  `main`.
- Sitio: `npm run deploy` desde el commit correcto fuerza `gh-pages` al build deseado.
  GitHub Pages tarda lo mismo en propagar (~1–3 min + caché).

## 11. Checklist de release

- [ ] `python3 fixtures/generate.py --check` → `FIXTURES OK`
- [ ] `npm test` → 236/236
- [ ] `npm run test:coverage` → 98.82% sentencias / 93.47% ramas / 100% funciones / 99.50% líneas en `src/engine/` (umbrales 95/90/95/95)
- [ ] `npm run build` → `dist/index.html`, `dist/privacidad.html`, `manifest.webmanifest`, `icon.svg`, worker y CSP
- [ ] `npm run test:e2e` → 33/33 (incluye axe-core y 5,000 XML < 10 s)
- [ ] `npm run audit` → 0 vulnerabilidades
- [ ] `npm run screenshots` (si cambió la UI)
- [ ] `CHANGELOG.md`, `STATUS.json`, `metrics.jsonl`, `METRICS.md` actualizados
- [ ] `bash scripts/verify.sh` → `VERIFY OK`
- [ ] `npm run deploy` (si cambió el build) y smoke test de la URL publicada
