import { describe, expect, it } from 'vitest';
import { closeCashSessionSchema, openCashSessionSchema } from './payments.schema';

describe('openCashSessionSchema', () => {
  it('acepta un monto inicial entero entre 0 y 100 000 000 y recorta la nota', () => {
    expect(openCashSessionSchema.parse({ openingCashCents: 0 })).toEqual({
      openingCashCents: 0,
      note: '',
    });
    expect(
      openCashSessionSchema.parse({ openingCashCents: 100_000_000, note: '  caja 1  ' }),
    ).toEqual({ openingCashCents: 100_000_000, note: 'caja 1' });
  });

  it.each([-1, 100_000_001, 10.5])('rechaza el monto %s', (openingCashCents) => {
    expect(openCashSessionSchema.safeParse({ openingCashCents }).success).toBe(false);
  });

  it('rechaza una nota de más de 200 caracteres', () => {
    expect(
      openCashSessionSchema.safeParse({ openingCashCents: 0, note: 'x'.repeat(201) }).success,
    ).toBe(false);
  });
});

describe('closeCashSessionSchema', () => {
  it('acepta el efectivo contado y una nota de hasta 500 caracteres', () => {
    expect(
      closeCashSessionSchema.parse({ countedCashCents: 12_550, note: 'x'.repeat(500) }).note,
    ).toHaveLength(500);
  });

  it.each([-1, 100_000_001, 0.1])('rechaza el contado %s', (countedCashCents) => {
    expect(closeCashSessionSchema.safeParse({ countedCashCents }).success).toBe(false);
  });

  it('rechaza una nota de más de 500 caracteres', () => {
    expect(
      closeCashSessionSchema.safeParse({ countedCashCents: 0, note: 'x'.repeat(501) }).success,
    ).toBe(false);
  });
});
