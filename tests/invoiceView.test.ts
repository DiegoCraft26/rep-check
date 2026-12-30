import { describe, expect, it } from 'vitest';
import { invoiceMatches } from '../src/engine/invoiceView';
import { processXmlFiles } from '../src/engine/reconcile';
import { readAllFixtureXml } from './helpers';

const allResult = processXmlFiles(readAllFixtureXml());
const invoices = allResult.invoices;

describe('vista de facturas (invoiceView)', () => {
  it('sin filtros acepta todas las facturas y con query busca en varios campos', () => {
    expect(invoices.filter((i) => invoiceMatches(i, {})).length).toBe(invoices.length);
    const first = invoices[0];
    expect(invoiceMatches(first, { query: first.uuid.toLowerCase() })).toBe(true);
    expect(invoiceMatches(first, { query: `  ${first.emisorRfc}  ` })).toBe(true);
    expect(invoiceMatches(first, { query: first.file })).toBe(true);
    expect(invoiceMatches(first, { query: 'no-existe-xyz' })).toBe(false);
  });

  it('filtra por estado, moneda y alertas con/sin o por regla', () => {
    expect(invoices.filter((i) => invoiceMatches(i, { status: 'PAGADA' })).length).toBe(14);
    expect(invoices.filter((i) => invoiceMatches(i, { currency: 'MXN' })).length).toBe(28);
    expect(invoices.filter((i) => invoiceMatches(i, { currency: '__OTRAS__' })).length).toBe(2);
    expect(invoices.filter((i) => invoiceMatches(i, { currency: 'USD' })).length).toBe(2);
    const r08 = invoices.filter((i) => invoiceMatches(i, { alerts: 'R08' }));
    expect(r08).toHaveLength(2);
    expect(r08.every((i) => i.alertCodes.some((c) => c.startsWith('R08:')))).toBe(true);
    const con = invoices.filter((i) => invoiceMatches(i, { alerts: '__CON__' }));
    const sin = invoices.filter((i) => invoiceMatches(i, { alerts: '__SIN__' }));
    expect(con.length + sin.length).toBe(invoices.length);
    expect(con.every((i) => i.alertCodes.length > 0)).toBe(true);
  });

  it('filtra por rango de fechas inclusivo sobre la parte YYYY-MM-DD', () => {
    const base = invoices[0];
    expect(invoiceMatches({ ...base, fecha: '2026-01-10T10:00:00' }, { from: '2026-01-10', to: '2026-01-10' })).toBe(true);
    expect(invoiceMatches({ ...base, fecha: '2026-01-10T23:59:59' }, { from: '2026-01-11' })).toBe(false);
    expect(invoiceMatches({ ...base, fecha: '2026-01-09T23:59:59' }, { to: '2026-01-09' })).toBe(true);
    expect(invoiceMatches({ ...base, fecha: '2026-02-05T10:00:00' }, { from: '2026-01-01', to: '2026-01-31' })).toBe(false);
    expect(invoiceMatches({ ...base, fecha: '2026-02-05T10:00:00' }, { from: '2026-02-05', to: '2026-02-05' })).toBe(true);
    expect(invoiceMatches(base, { from: '', to: '' })).toBe(true);
  });

  it('combina filtros de fecha con estado, moneda, alertas y texto', () => {
    const target = invoices.find((i) => i.status === 'EXCEDIDA')!;
    expect(
      invoiceMatches(target, {
        status: 'EXCEDIDA',
        alerts: 'R08',
        currency: 'MXN',
        from: '2026-01-10',
        to: '2026-01-10',
        query: target.uuid,
      }),
    ).toBe(true);
    expect(invoiceMatches(target, { status: 'EXCEDIDA', from: '2026-01-11' })).toBe(false);
    expect(invoiceMatches(target, { alerts: 'R11' })).toBe(false);
  });

  it('fecha vacía no se excluye por rango y filtro de alerta no-R se ignora', () => {
    const base = invoices[0];
    expect(invoiceMatches({ ...base, fecha: '' }, { from: '2026-01-01', to: '2026-12-31' })).toBe(true);
    expect(invoiceMatches(base, { alerts: 'ZZ' })).toBe(true);
  });

  it('filtra por RFC exacto de emisor o receptor', () => {
    const inv = invoices[0];
    expect(invoiceMatches(inv, { rfc: inv.emisorRfc })).toBe(true);
    expect(invoiceMatches(inv, { rfc: inv.receptorRfc })).toBe(true);
    expect(invoiceMatches(inv, { rfc: 'XAXX010101000' })).toBe(false);
    expect(invoiceMatches(inv, { rfc: 'AAA010101AAA', status: 'PAGADA' })).toBe(
      inv.status === 'PAGADA',
    );
    const byAaa = invoices.filter((i) => invoiceMatches(i, { rfc: 'AAA010101AAA' }));
    expect(byAaa.length).toBeGreaterThan(0);
    expect(
      byAaa.every((i) => i.emisorRfc === 'AAA010101AAA' || i.receptorRfc === 'AAA010101AAA'),
    ).toBe(true);
  });
});
