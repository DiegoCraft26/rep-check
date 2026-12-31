#!/usr/bin/env python3
"""Comprobaciones de consistencia documental y de artefactos de rep-check."""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
errors: list[str] = []
checks = 0


def check(cond: bool, msg: str) -> None:
    global checks
    checks += 1
    if not cond:
        errors.append(msg)


# 1. Archivos requeridos
required = [
    "README.md", "RULES.md", "PRIVACY.md", "SECURITY.md", "KNOWN_ISSUES.md",
    "CHANGELOG.md", "INFORME-FINAL.md", "METRICS.md", "metrics.jsonl",
    "STATUS.json", "deploy-url.txt", "PLAN.md",
    "docs/ARQUITECTURA.md", "docs/TRAZABILIDAD.md", "docs/OPERACION.md",
    "docs/DEPENDENCIAS.md", "docs/GUIA-RAPIDA.md", "docs/schema-conciliacion-v1.json",
    "fixtures/generate.py", "fixtures/manifest.json",
    "REGLAS-REVISOR.md", "public/presentacion.html",
    "public/privacidad.html", "public/manifest.webmanifest", "public/icon.svg",
    "scripts/verify.sh", "scripts/deploy.sh", "scripts/screenshots.mjs",
    "scripts/smoke-live.mjs", ".github/workflows/ci.yml",
]
for rel in required:
    check((ROOT / rel).exists(), f"falta archivo requerido: {rel}")

# 2. Enlaces locales e imágenes en Markdown
md_files = [
    p for p in ROOT.rglob("*.md")
    if not any(part in {"node_modules", "dist", "coverage", ".git", "test-results"} for part in p.parts)
]
link_re = re.compile(r"!?\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
link_count = 0
for md in md_files:
    text = md.read_text(encoding="utf-8")
    for m in link_re.finditer(text):
        target = m.group(1).strip()
        if target.startswith(("http://", "https://", "mailto:", "#")):
            continue
        link_count += 1
        file_part = target.split("#", 1)[0]
        if file_part and not (md.parent / file_part).resolve().exists():
            errors.append(f"enlace roto en {md.relative_to(ROOT)}: {target}")

# 3. Referencias locales de index.html / privacidad.html (los assets públicos se copian a la raíz)
for rel in ["index.html", "public/privacidad.html", "public/presentacion.html"]:
    html = (ROOT / rel).read_text(encoding="utf-8")
    for m in re.finditer(r'(?:href|src)="(\./[^"]+)"', html):
        ref = m.group(1)[2:]
        candidates = [ROOT / ref, ROOT / "public" / ref]
        check(any(c.exists() for c in candidates), f"recurso local roto en {rel}: ./{ref}")

# 4. Manifiesto y fixtures sintéticos
manifest = json.loads((ROOT / "fixtures/manifest.json").read_text(encoding="utf-8"))
check(manifest.get("synthetic_only") is True, "manifest synthetic_only no es true")
check(len(manifest.get("cases", [])) == 30, "manifest no tiene 30 casos")
xml_files = list((ROOT / "fixtures/xml").rglob("*.xml"))
check(len(xml_files) == 65, f"se esperaban 65 XML de fixtures, hay {len(xml_files)}")

# 5. STATUS, metrics y METRICS
status = json.loads((ROOT / "STATUS.json").read_text(encoding="utf-8"))
url = status.get("deploy_url", "")
check(isinstance(url, str) and url.startswith("https://"), "STATUS deploy_url inválida")
check((ROOT / "deploy-url.txt").read_text(encoding="utf-8").strip() == url,
      "deploy-url.txt no coincide con STATUS.deploy_url")
check(status.get("tests_passed") == status.get("tests_total"), "STATUS tests_passed != tests_total")
check(status.get("e2e_passed") == status.get("e2e_total"), "STATUS e2e_passed != e2e_total")
check(status.get("tests_passed", 0) >= 40, "STATUS tests_passed < 40")
check(status.get("features_done", 0) == 8, "STATUS features_done != 8")
lines = [l for l in (ROOT / "metrics.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
check(len(lines) >= 50, f"metrics.jsonl solo tiene {len(lines)} líneas")
last_round = 0
for i, line in enumerate(lines, 1):
    try:
        obj = json.loads(line)
    except Exception as exc:
        errors.append(f"metrics.jsonl línea {i} JSON inválido: {exc}")
        continue
    for key in ("ts", "round", "fase", "tests_passed", "tests_total", "features_done", "build_ok", "deploy_ok", "nota"):
        if key not in obj:
            errors.append(f"metrics.jsonl línea {i} sin campo {key}")
    if obj.get("round", 0) < last_round:
        errors.append(f"metrics.jsonl ronda no monótona en línea {i}: {obj.get('round')} < {last_round}")
    last_round = obj.get("round", last_round)
    if obj.get("tests_passed") != obj.get("tests_total"):
        errors.append(f"metrics.jsonl línea {i} tests inconsistentes")
check(last_round == status.get("last_round", last_round), "STATUS.last_round no coincide con metrics.jsonl")
metrics_md = (ROOT / "METRICS.md").read_text(encoding="utf-8")
check(f"| {last_round} |" in metrics_md or f" {last_round} |" in metrics_md,
      f"METRICS.md no contiene la última ronda {last_round}")

# 6. Documentación clave enlazada desde README
readme = (ROOT / "README.md").read_text(encoding="utf-8")
for target in [
    "RULES.md", "REGLAS-REVISOR.md", "PRIVACY.md", "SECURITY.md", "KNOWN_ISSUES.md", "CHANGELOG.md",
    "INFORME-FINAL.md", "docs/ARQUITECTURA.md", "docs/TRAZABILIDAD.md",
    "docs/OPERACION.md", "docs/DEPENDENCIAS.md", "docs/GUIA-RAPIDA.md",
    "docs/schema-conciliacion-v1.json",
]:
    check(target in readme, f"README no enlaza {target}")

# 7. Sin secretos evidentes en archivos versionados de texto
secret_patterns = [
    re.compile(r"ghp_[A-Za-z0-9]{20,}"),
    re.compile(r"github_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    re.compile(r"AKIA[0-9A-Z]{16}"),
]
tracked_dirs = [ROOT / d for d in ("src", "tests", "e2e", "scripts", "docs", "public", "fixtures")]
tracked_files = [ROOT / f for f in ("README.md", "RULES.md", "PRIVACY.md", "SECURITY.md",
                  "KNOWN_ISSUES.md", "CHANGELOG.md", "INFORME-FINAL.md", "STATUS.json")]
for d in tracked_dirs:
    if d.exists():
        tracked_files += [p for p in d.rglob("*") if p.is_file() and p.suffix in {".ts", ".js", ".mjs", ".py", ".md", ".html", ".css", ".json", ".yml", ".yaml", ".sh"}]
for f in tracked_files:
    try:
        text = f.read_text(encoding="utf-8", errors="ignore")
    except Exception:
        continue
    for pat in secret_patterns:
        if pat.search(text):
            errors.append(f"posible secreto en {f.relative_to(ROOT)}: patrón {pat.pattern[:30]}")

# 8. Cifras clave actuales mencionadas en la documentación principal
for doc in (
    "README.md",
    "INFORME-FINAL.md",
    "KNOWN_ISSUES.md",
    "docs/TRAZABILIDAD.md",
    "docs/OPERACION.md",
    "docs/DEPENDENCIAS.md",
    "docs/ARQUITECTURA.md",
):
    text = (ROOT / doc).read_text(encoding="utf-8")
    check(str(status.get("tests_passed")) in text, f"{doc} no menciona tests_passed={status.get('tests_passed')}")
    check(str(status.get("e2e_passed")) in text, f"{doc} no menciona e2e_passed={status.get('e2e_passed')}")

if errors:
    print(f"DOCS CHECK FAILED ({len(errors)} errores, {checks} comprobaciones):")
    for e in errors:
        print(" -", e)
    sys.exit(1)
print(f"DOCS OK: {checks} comprobaciones · {len(md_files)} Markdown · {link_count} enlaces locales · {len(xml_files)} XML sintéticos · ronda {last_round}")
