import { describe, expect, it } from 'vitest';
import { MAX_REPORT_RANGE_DAYS, reportRangeDays, reportRangeSchema } from './range.schema';

describe('reportRangeSchema', () => {
  it('acepta un solo día', () => {
    expect(reportRangeSchema.parse({ from: '2026-11-30', to: '2026-11-30' })).toEqual({
      from: '2026-11-30',
      to: '2026-11-30',
    });
  });

  it('acepta exactamente 366 días (año bisiesto incluido)', () => {
    expect(reportRangeDays('2028-01-01', '2028-12-31')).toBe(MAX_REPORT_RANGE_DAYS);
    expect(reportRangeSchema.safeParse({ from: '2028-01-01', to: '2028-12-31' }).success).toBe(
      true,
    );
  });

  it('rechaza 367 días', () => {
    const result = reportRangeSchema.safeParse({ from: '2026-01-01', to: '2027-01-03' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('El rango no puede pasar de 366 días');
  });

  it('rechaza desde posterior a hasta', () => {
    const result = reportRangeSchema.safeParse({ from: '2026-11-30', to: '2026-11-29' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      'La fecha "desde" no puede ser posterior a "hasta"',
    );
  });

  it('rechaza formatos y fechas inexistentes', () => {
    for (const bad of ['30-11-2026', '2026-02-30', '', '2026-11-30T00:00:00Z']) {
      expect(reportRangeSchema.safeParse({ from: bad, to: '2026-12-01' }).success).toBe(false);
    }
  });
});
