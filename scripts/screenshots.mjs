#!/usr/bin/env node
/**
 * Regenera las capturas de docs/screenshots con el build de producción y la demo
 * sintética. Uso: npm run screenshots (equivale a node scripts/screenshots.mjs).
 * No usa red externa: solo habla con el servidor local de `vite preview`.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs', 'screenshots');
const URL = 'http://127.0.0.1:4173/';
const PREVIEW_PORT = 4173;

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(' ')} salió con ${code}`)),
    );
  });
}

async function waitForPreview(timeoutMs = 30_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(URL);
      if (res.ok) return;
    } catch {
      // aún arrancando
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite preview no respondió en ${URL}`);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  await run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build']);

  const preview = spawn(
    process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ['run', 'preview', '--', '--port', String(PREVIEW_PORT), '--strictPort'],
    { cwd: ROOT, stdio: 'ignore' },
  );
  let browser;
  try {
    await waitForPreview();
    browser = await chromium.launch({ headless: true });

    async function loadPage({ viewport, colorScheme = 'light' }) {
      const page = await browser.newPage({ viewport, colorScheme, deviceScaleFactor: 1 });
      await page.goto(`${URL}#rep`, { waitUntil: 'load' });
      await page.getByTestId('demo-btn').click();
      await page.waitForFunction(
        () => document.querySelector('[data-testid="status"]')?.textContent?.includes('Listo:'),
        null,
        { timeout: 30_000 },
      );
      return page;
    }

    async function save(page, name) {
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(OUT, name), type: 'jpeg', quality: 82 });
      console.log(`captura: docs/screenshots/${name}`);
      await page.close();
    }

    let page = await loadPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    await save(page, 'light.jpg');

    page = await loadPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
    await save(page, 'dark.jpg');

    page = await loadPage({ viewport: { width: 1600, height: 1000 }, colorScheme: 'light' });
    await page.getByTestId('tab-payments').click();
    await page.getByTestId('payment-alerts').selectOption('__CON__');
    await page.getByTestId('tab-payments').scrollIntoViewIfNeeded();
    await save(page, 'payments.jpg');

    page = await loadPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    await page.getByTestId('tab-alerts').click();
    await page.locator('#results').scrollIntoViewIfNeeded();
    await save(page, 'alerts.jpg');

    page = await loadPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
    await page.locator('#results').scrollIntoViewIfNeeded();
    await save(page, 'mobile.jpg');

    page = await loadPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    await page.getByTestId('invoice-search').fill('10015000-0000-4000-8000-000000000001');
    await page.getByTestId('invoice-toggle').first().click();
    await page.getByTestId('invoice-detail').scrollIntoViewIfNeeded();
    await save(page, 'invoice-detail-nc.jpg');
  } finally {
    if (browser) await browser.close();
    preview.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
