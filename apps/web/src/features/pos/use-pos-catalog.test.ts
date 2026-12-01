import { describe, expect, it } from 'vitest';
import { formatSnapshotDate } from './use-pos-catalog';

describe('formatSnapshotDate', () => {
  it('siempre usa dos dígitos en día, mes, hora y minuto (dd/mm hh:mm, hora de Bolivia)', () => {
    // 1 de diciembre, 08:07 en Bolivia (−04:00).
    expect(formatSnapshotDate('2026-12-01T12:07:00.000Z')).toBe('01/12 08:07');
    expect(formatSnapshotDate('2026-03-09T04:05:00.000Z')).toBe('09/03 00:05');
  });
});
