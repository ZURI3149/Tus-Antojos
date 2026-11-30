import { describe, expect, it } from 'vitest';
import { computeChange, computeSessionExpected, type SessionPayment } from './session';

describe('computeChange', () => {
  it('devuelve el cambio cuando lo recibido alcanza', () => {
    expect(computeChange(3_750, 5_000)).toEqual({ changeCents: 1_250, shortfallCents: 0 });
    expect(computeChange(3_750, 3_750)).toEqual({ changeCents: 0, shortfallCents: 0 });
  });

  it('devuelve el faltante cuando lo recibido no alcanza (venta offline, PA-D7)', () => {
    expect(computeChange(3_750, 3_000)).toEqual({ changeCents: 0, shortfallCents: 750 });
  });
});

describe('computeSessionExpected', () => {
  const sale = (
    method: SessionPayment['method'],
    amountCents: number,
    extra: Partial<SessionPayment> = {},
  ): SessionPayment => ({ method, amountCents, cancelled: false, shortfallCents: 0, ...extra });

  it('esperado = inicial + efectivo no anulado; QR y anulados van aparte (PA-D4)', () => {
    const summary = computeSessionExpected(10_000, [
      sale('efectivo', 2_500),
      sale('efectivo', 4_000),
      sale('qr', 3_000),
      sale('efectivo', 1_500, { cancelled: true }),
      sale('qr', 2_000, { cancelled: true }),
    ]);
    expect(summary).toEqual({
      expectedCashCents: 16_500,
      efectivo: { count: 2, totalCents: 6_500 },
      qr: { count: 1, totalCents: 3_000 },
      anulados: { count: 2, totalCents: 3_500 },
      shortfallCents: 0,
    });
  });

  it('suma los faltantes de ventas offline, pero el esperado usa el total del pedido', () => {
    const summary = computeSessionExpected(0, [
      sale('efectivo', 3_000, { shortfallCents: 500 }),
      sale('efectivo', 1_000, { shortfallCents: 200, cancelled: true }),
    ]);
    expect(summary.expectedCashCents).toBe(3_000);
    expect(summary.shortfallCents).toBe(500);
  });

  it('sin ventas, el esperado es el monto inicial', () => {
    expect(computeSessionExpected(5_000, [])).toMatchObject({
      expectedCashCents: 5_000,
      efectivo: { count: 0, totalCents: 0 },
      qr: { count: 0, totalCents: 0 },
      anulados: { count: 0, totalCents: 0 },
    });
  });
});
