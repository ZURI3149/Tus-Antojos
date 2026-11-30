import type { CashSession } from '@tus-antojos/shared';
import type { SessionSummaryData } from '@/lib/escpos/session-summary';

/** Un turno abierto más de esto se marca para que lo cierren (SPEC-payments §8). */
export const LONG_SESSION_HOURS = 16;

export const OPENING_SHORTCUTS_BS = [0, 50, 100, 200];

/** "2 h 15 min" desde `iso` hasta `now`. */
export function elapsedLabel(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

/** Datos del resumen impreso a partir del turno cerrado que devolvió la API. */
export function summaryFromSession(session: CashSession): SessionSummaryData | null {
  const { summary } = session;
  if (!summary || !session.closedAt) return null;
  return {
    cashierName: session.cashierName,
    closedByName: null,
    openedAt: session.openedAt,
    closedAt: session.closedAt,
    openingCashCents: session.openingCashCents,
    efectivo: summary.efectivo,
    qr: summary.qr,
    anulados: summary.anulados,
    shortfallCents: summary.shortfallCents,
    expectedCashCents: session.expectedCashCents ?? 0,
    countedCashCents: session.countedCashCents ?? 0,
    differenceCents: session.differenceCents ?? 0,
    closingNote: session.closingNote,
  };
}

/** Color de la diferencia del arqueo: verde si cuadra, ámbar si sobra, rojo si falta. */
export function differenceClass(cents: number): string {
  if (cents === 0) return 'text-emerald-700 dark:text-emerald-400';
  return cents > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-destructive';
}
