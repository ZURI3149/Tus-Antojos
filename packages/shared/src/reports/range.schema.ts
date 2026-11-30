import { z } from 'zod';
import { isIsoDate } from '../inventory/inventory.schema';

/**
 * Rango de fechas de negocio de los reportes (SPEC-reports RE-D2): inclusivo en ambos
 * extremos, fechas de Bolivia en `YYYY-MM-DD`, hasta 366 días. La BD repite la regla
 * (`INVALID_DATE_RANGE`).
 */
export const MAX_REPORT_RANGE_DAYS = 366;

const DAY_MS = 86_400_000;

/** Días del rango, contando ambos extremos: ('2026-11-30', '2026-11-30') → 1. */
export function reportRangeDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
}

const isoDate = z.string().refine(isIsoDate, { error: 'Fecha inválida (formato YYYY-MM-DD)' });

export const reportRangeSchema = z
  .object({ from: isoDate, to: isoDate })
  .refine((r) => r.from <= r.to, {
    error: 'La fecha "desde" no puede ser posterior a "hasta"',
    path: ['from'],
  })
  .refine((r) => r.from > r.to || reportRangeDays(r.from, r.to) <= MAX_REPORT_RANGE_DAYS, {
    error: `El rango no puede pasar de ${MAX_REPORT_RANGE_DAYS} días`,
    path: ['to'],
  });

export type ReportRange = z.infer<typeof reportRangeSchema>;
