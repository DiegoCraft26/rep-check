#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== 1) Unit tests =="
npm test

echo "== 2) Build =="
npm run build
test -f dist/index.html

echo "== 3) E2E =="
npm run test:e2e

echo "== 4) Consistencia documental =="
python3 scripts/check-docs.py

echo "== 5) STATUS / metrics / deploy =="
python3 - <<'PY'
import json, pathlib, sys
root = pathlib.Path(".")
status = json.loads((root / "STATUS.json").read_text(encoding="utf-8"))
assert status.get("features_done", 0) >= 8, f"features_done={status.get('features_done')}"
assert status.get("tests_passed", 0) >= 40, f"tests_passed={status.get('tests_passed')}"
assert status.get("build_ok") is True, "build_ok no es true"
assert status.get("e2e_ok") is True, "e2e_ok no es true"
url = status.get("deploy_url") or ""
assert url.startswith("http"), f"deploy_url vacío/inválido: {url!r}"
lines = [l for l in (root / "metrics.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
assert len(lines) >= 3, f"metrics.jsonl tiene {len(lines)} líneas; se esperan >=3 checkpoints"
for required in ("README.md", "RULES.md", "PRIVACY.md", "KNOWN_ISSUES.md", "INFORME-FINAL.md"):
    assert (root / required).exists(), f"falta {required}"
(root / "deploy-url.txt").write_text(url + "\n", encoding="utf-8")
print("STATUS OK:", status.get("fase"), "features:", status.get("features_done"), "tests:", status.get("tests_passed"), "url:", url)
PY

URL="$(cat deploy-url.txt)"
echo "== 6) Deploy HTTP check: $URL =="
HTTP_CODE="$(curl -fsS -L --max-time 25 -o /tmp/rep-check-live.html -w '%{http_code}' "$URL" || true)"
if [ "$HTTP_CODE" != "200" ]; then
  echo "ERROR: deploy URL devolvió HTTP $HTTP_CODE"
  exit 1
fi
if ! grep -Eiq 'CFDI|rep-check|conciliador|Complemento' /tmp/rep-check-live.html; then
  echo "ERROR: página publicada no contiene texto esperado"
  exit 1
fi
echo "VERIFY OK"
