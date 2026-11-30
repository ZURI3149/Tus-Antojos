import { reportRangeSchema, type ReportRange } from '@tus-antojos/shared';
import { toBoliviaDate } from '@/features/pos/format';

/** Suma días a una fecha `YYYY-MM-DD` (sin zona horaria: es aritmética de calendario). */
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const RANGE_PRESETS = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'ayer', label: 'Ayer' },
  { id: '7dias', label: 'Últimos 7 días' },
  { id: 'mes', label: 'Este mes' },
] as const;

export type RangePreset = (typeof RANGE_PRESETS)[number]['id'];

/** Rango de un atajo, contado desde `today` (fecha de Bolivia). */
export function presetRange(preset: RangePreset, today = toBoliviaDate()): ReportRange {
  switch (preset) {
    case 'hoy':
      return { from: today, to: today };
    case 'ayer': {
      const yesterday = addDays(today, -1);
      return { from: yesterday, to: yesterday };
    }
    case '7dias':
      return { from: addDays(today, -6), to: today };
    case 'mes':
      return { from: `${today.slice(0, 8)}01`, to: today };
  }
}

export type RangeFromUrl =
  { ok: true; range: ReportRange } | { ok: false; range: ReportRange; message: string };

/**
 * Rango de `?desde=&hasta=`. Sin parámetros: hoy. Si no son válidos se informa
 * el mensaje y se usa hoy, para que la página siga mostrando algo.
 */
export function rangeFromParams(params: URLSearchParams, today = toBoliviaDate()): RangeFromUrl {
  const from = params.get('desde');
  const to = params.get('hasta');
  const fallback = { from: today, to: today };
  if (from === null && to === null) return { ok: true, range: fallback };
  const parsed = reportRangeSchema.safeParse({ from: from ?? to, to: to ?? from });
  if (parsed.success) return { ok: true, range: parsed.data };
  return {
    ok: false,
    range: fallback,
    message: parsed.error.issues[0]?.message ?? 'Rango inválido',
  };
}
