import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './helpers';

const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const lockPkgs: Record<string, any> = lock.packages ?? {};

function srcFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (full.endsWith('.ts') || full.endsWith('.css')) out.push(full);
    }
  };
  walk(path.join(ROOT, 'src'));
  return out;
}

describe('cadena de suministro y superficie de confianza', () => {
  it('solo las 3 dependencias runtime esperadas y sin scripts de instalación propios', () => {
    expect(Object.keys(pkg.dependencies).sort()).toEqual(['decimal.js', 'fast-xml-parser', 'fflate']);
    for (const hook of ['preinstall', 'install', 'postinstall', 'prepare', 'prepublish']) {
      expect(pkg.scripts[hook], hook).toBeUndefined();
    }
    expect(pkg.private).toBe(true);
    expect(pkg.overrides).toEqual({ unzipper: '0.12.5', uuid: '^11.1.1' });
  });

  it('package-lock v3 fija versiones directas desde registry y solo fsevents tiene install script', () => {
    expect(lock.lockfileVersion).toBe(3);
    const direct = [...Object.keys(pkg.dependencies), ...Object.keys(pkg.devDependencies)];
    for (const name of direct) {
      const meta = lockPkgs[`node_modules/${name}`];
      expect(meta, name).toBeTruthy();
      expect(meta.resolved.startsWith('https://registry.npmjs.org/'), name).toBe(true);
      expect(meta.integrity, name).toMatch(/^sha512-/);
    }
    const installScripts = Object.entries(lockPkgs)
      .filter(([, meta]) => meta && meta.hasInstallScript)
      .map(([name]) => name);
    expect(installScripts).toEqual(['node_modules/fsevents']);
    expect(lockPkgs['node_modules/fsevents'].optional).toBe(true);
    expect(['MIT', 'Apache-2.0', 'MPL-2.0']).toContain(
      lockPkgs['node_modules/decimal.js'].license,
    );
  });

  it('el código fuente solo importa las dependencias runtime permitidas y no usa red/almacenamiento/eval', () => {
    const files = srcFiles();
    const src = files.map((f) => fs.readFileSync(f, 'utf-8')).join('\n');
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)]
      .map((m) => m[1])
      .filter((spec) => !spec.startsWith('.') && !spec.startsWith('/'));
    expect([...new Set(imports)].sort()).toEqual(['decimal.js', 'fast-xml-parser', 'fflate']);
    for (const pattern of [
      /\bfetch\s*\(/,
      /XMLHttpRequest/,
      /WebSocket/,
      /sendBeacon/,
      /\blocalStorage\b/,
      /\bsessionStorage\b/,
      /\bindexedDB\b/,
      /document\.cookie/,
      /\beval\s*\(/,
      /new\s+Function\s*\(/,
      /document\.write\s*\(/,
      /insertAdjacentHTML/,
      /outerHTML/,
    ]) {
      expect(pattern.test(src), String(pattern)).toBe(false);
    }
    const inner = [...src.matchAll(/\.innerHTML\s*=/g)];
    expect(inner).toHaveLength(1);
    expect(src).toContain('app.innerHTML = `');
  });

  it('HTML/CSS públicos no cargan recursos externos al abrir la página', () => {
    for (const rel of ['index.html', 'public/privacidad.html', 'src/style.css']) {
      const text = read(rel);
      expect(text, rel).not.toMatch(/<script[^>]+src=["']https?:/i);
      expect(text, rel).not.toMatch(/<link[^>]+href=["']https?:[^"']+["'][^>]*rel=["']stylesheet/i);
      expect(text, rel).not.toMatch(/@import\s+(url\()?["']?https?:/i);
      expect(text, rel).not.toMatch(/url\(\s*["']?https?:/i);
    }
    const manifest = JSON.parse(read('public/manifest.webmanifest'));
    for (const icon of manifest.icons) expect(icon.src.startsWith('./')).toBe(true);
  });
});
