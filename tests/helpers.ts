import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { InputFile } from '../src/engine/types';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FIXTURES_DIR = path.join(ROOT, 'fixtures');
export const XML_DIR = path.join(FIXTURES_DIR, 'xml');

export interface ExpectedInvoice {
  uuid: string;
  status: string;
  pagado: string;
  saldo: string;
  moneda: string;
}

export interface FixtureExpected {
  invoices: ExpectedInvoice[];
  alertCodes: string[];
  fileErrors: string[];
  orphanUuids: string[];
  paymentDocs: number;
}

export interface FixtureCase {
  id: string;
  description: string;
  files: string[];
  expected: FixtureExpected;
}

export interface FixtureManifest {
  generated_by: string;
  synthetic_only: boolean;
  tolerance: number;
  cases: FixtureCase[];
}

let cachedManifest: FixtureManifest | null = null;

export function loadManifest(): FixtureManifest {
  if (!cachedManifest) {
    cachedManifest = JSON.parse(
      fs.readFileSync(path.join(FIXTURES_DIR, 'manifest.json'), 'utf-8'),
    ) as FixtureManifest;
  }
  return cachedManifest;
}

export function readCaseInputs(caseId: string): InputFile[] {
  const dir = path.join(XML_DIR, caseId);
  return fs
    .readdirSync(dir)
    .filter((n) => n.endsWith('.xml'))
    .sort()
    .map((name) => ({ name, text: fs.readFileSync(path.join(dir, name), 'utf-8') }));
}

export function readAllFixtureXml(): InputFile[] {
  const manifest = loadManifest();
  const files: InputFile[] = [];
  for (const c of manifest.cases) {
    for (const rel of c.files) {
      const [caseId, name] = rel.split('/');
      files.push({
        name: rel,
        text: fs.readFileSync(path.join(XML_DIR, caseId, name), 'utf-8'),
      });
    }
  }
  return files;
}

export function readFixtureFile(caseId: string, name: string): string {
  return fs.readFileSync(path.join(XML_DIR, caseId, name), 'utf-8');
}
