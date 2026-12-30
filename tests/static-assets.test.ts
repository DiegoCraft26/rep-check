import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './helpers';

const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

describe('activos estáticos y accesibilidad del documento', () => {
  it('index.html declara lang=es, manifest, icono y fallback noscript', () => {
    const html = read('index.html');
    expect(html).toContain('<html lang="es">');
    expect(html).toContain('rel="manifest" href="./manifest.webmanifest"');
    expect(html).toContain('rel="icon" href="./icon.svg"');
    expect(html).toContain('rel="canonical" href="https://diegocraft26.github.io/rep-check/"');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:url" content="https://diegocraft26.github.io/rep-check/"');
    expect(html).toContain('<noscript>');
    expect(html).toContain('rep-check requiere JavaScript');
    expect(html).not.toMatch(/<script[^>]+src="https?:/);
  });

  it('manifest.webmanifest es JSON válido con iconos existentes', () => {
    const manifest = JSON.parse(read('public/manifest.webmanifest'));
    expect(manifest.name).toContain('rep-check');
    expect(manifest.short_name).toBe('rep-check');
    expect(manifest.lang).toBe('es');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const icon of manifest.icons) {
      const file = path.join(ROOT, 'public', icon.src.replace(/^\.\//, ''));
      expect(fs.existsSync(file), icon.src).toBe(true);
      expect(icon.type).toBe('image/svg+xml');
    }
  });

  it('icon.svg es un SVG válido con viewBox', () => {
    const svg = read('public/icon.svg');
    expect(svg).toContain('<svg');
    expect(svg).toContain('viewBox="0 0 512 512"');
    expect(svg).toContain('</svg>');
    expect(svg).not.toContain('<script');
  });

  it('privacidad.html es estática, sin scripts y con CSP connect-src none', () => {
    const html = read('public/privacidad.html');
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain("script-src 'self'");
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain('Privacidad — rep-check');
    expect(html).toContain('rel="canonical" href="https://diegocraft26.github.io/rep-check/privacidad.html"');
    expect(html).toContain('rel="icon" href="./icon.svg"');
  });
});
