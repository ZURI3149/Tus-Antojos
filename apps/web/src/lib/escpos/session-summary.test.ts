import { describe, expect, it } from 'vitest';
import { layoutSessionSummary, type SessionSummaryData } from './session-summary';
import { DEFAULT_TICKET_CONFIG, opsToText } from './ticket';

const data: SessionSummaryData = {
  cashierName: 'Cajero de Prueba',
  closedByName: null,
  openedAt: '2026-11-30T12:00:00.000Z', // 08:00 en Bolivia
  closedAt: '2026-11-30T22:30:00.000Z', // 18:30
  openingCashCents: 10_000,
  efectivo: { count: 2, totalCents: 6_500 },
  qr: { count: 1, totalCents: 3_000 },
  anulados: { count: 1, totalCents: 1_500 },
  shortfallCents: 500,
  expectedCashCents: 16_500,
  countedCashCents: 16_000,
  differenceCents: -500,
  closingNote: 'Faltó cambio',
};

const text = (d: SessionSummaryData, columns: 48 | 32 = 48) =>
  opsToText(layoutSessionSummary(d, { ...DEFAULT_TICKET_CONFIG, columns }), columns).join('\n');

describe('layoutSessionSummary', () => {
  it('imprime apertura, ventas por método, esperado, contado y diferencia', () => {
    const out = text(data);
    expect(out).toContain('CIERRE DE CAJA');
    expect(out).toContain('Cajero: Cajero de Prueba');
    expect(out).toMatch(/Apertura\s+30\/11\/2026 08:00/);
    expect(out).toMatch(/Cierre\s+30\/11\/2026 18:30/);
    expect(out).toMatch(/Efectivo inicial\s+Bs 100,00/);
    expect(out).toMatch(/Efectivo \(2\)\s+Bs 65,00/);
    expect(out).toMatch(/QR \(1\)\s+Bs 30,00/);
    expect(out).toMatch(/Anulados \(1\)\s+Bs 15,00/);
    expect(out).toMatch(/Faltantes offline\s+Bs 5,00/);
    expect(out).toMatch(/Esperado en efectivo\s+Bs 165,00/);
    expect(out).toMatch(/Contado\s+Bs 160,00/);
    expect(out).toMatch(/DIFERENCIA\s+-Bs 5,00/);
    expect(out).toContain('Nota: Faltó cambio');
  });

  it('sin diferencia ni faltantes no imprime esas líneas de más', () => {
    const out = text({
      ...data,
      shortfallCents: 0,
      countedCashCents: 16_500,
      differenceCents: 0,
      closingNote: '',
    });
    expect(out).not.toContain('Faltantes');
    expect(out).not.toContain('Nota:');
    expect(out).toMatch(/DIFERENCIA\s+Bs 0,00/);
  });

  it('dice quién cerró si no fue el cajero, y entra en 58 mm', () => {
    const out = text({ ...data, closedByName: 'Admin de Prueba' }, 32);
    expect(out).toContain('Cerrado por: Admin de Prueba');
    for (const line of out.split('\n')) expect(line.length).toBeLessThanOrEqual(32);
  });
});
