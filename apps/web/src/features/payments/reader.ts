import type { SupabaseClient } from '@supabase/supabase-js';
import type { CashSession, CashSessionSummary, Database } from '@tus-antojos/shared';
import { createContext, useContext } from 'react';

type Tables = Database['public']['Tables'];
type SessionRow = Tables['cash_sessions']['Row'] & {
  cashier: { full_name: string } | null;
};
type TotalsRow = Database['public']['Views']['cash_session_totals']['Row'];

/** Totales en vivo de un turno (vista `cash_session_totals`). */
export interface SessionTotals {
  cashCount: number;
  cashTotalCents: number;
  qrCount: number;
  qrTotalCents: number;
  cancelledCount: number;
  cancelledTotalCents: number;
  shortfallCents: number;
  expectedCashCents: number;
  postCloseCount: number;
  postCloseTotalCents: number;
}

export interface CashSessionLive extends CashSession {
  totals: SessionTotals;
}

/** Lecturas de turnos (Supabase + RLS: el cajero ve los suyos, el admin todos). */
export interface CashSessionsReader {
  /** El turno abierto del cajero, con sus totales en vivo; null si no tiene. */
  openSession(cashierId: string): Promise<CashSessionLive | null>;
}

export function toSessionTotals(row: TotalsRow): SessionTotals {
  return {
    cashCount: row.cash_count ?? 0,
    cashTotalCents: row.cash_total_cents ?? 0,
    qrCount: row.qr_count ?? 0,
    qrTotalCents: row.qr_total_cents ?? 0,
    cancelledCount: row.cancelled_count ?? 0,
    cancelledTotalCents: row.cancelled_total_cents ?? 0,
    shortfallCents: row.shortfall_cents ?? 0,
    expectedCashCents: row.expected_cash_cents ?? 0,
    postCloseCount: row.post_close_count ?? 0,
    postCloseTotalCents: row.post_close_total_cents ?? 0,
  };
}

export function toCashSession(row: SessionRow): CashSession {
  return {
    id: row.id,
    cashierId: row.cashier_id,
    cashierName: row.cashier?.full_name ?? null,
    openedAt: row.opened_at,
    openingCashCents: row.opening_cash_cents,
    openingNote: row.opening_note,
    closedAt: row.closed_at,
    closedBy: row.closed_by,
    countedCashCents: row.counted_cash_cents,
    expectedCashCents: row.expected_cash_cents,
    differenceCents:
      row.counted_cash_cents !== null && row.expected_cash_cents !== null
        ? row.counted_cash_cents - row.expected_cash_cents
        : null,
    closingNote: row.closing_note,
    summary: row.summary as unknown as CashSessionSummary | null,
  };
}

export const SESSION_SELECT = '*, cashier:profiles!cash_sessions_cashier_id_fkey(full_name)';

export function createSupabaseCashSessionsReader(db: SupabaseClient<Database>): CashSessionsReader {
  return {
    async openSession(cashierId) {
      const session = await db
        .from('cash_sessions')
        .select(SESSION_SELECT)
        .eq('cashier_id', cashierId)
        .is('closed_at', null)
        .maybeSingle();
      if (session.error) throw new Error('No se pudo cargar el turno', { cause: session.error });
      if (!session.data) return null;

      const totals = await db
        .from('cash_session_totals')
        .select('*')
        .eq('cash_session_id', session.data.id)
        .single();
      if (totals.error) throw new Error('No se pudo cargar el turno', { cause: totals.error });
      return {
        ...toCashSession(session.data as unknown as SessionRow),
        totals: toSessionTotals(totals.data),
      };
    },
  };
}

export const CashSessionsReaderContext = createContext<CashSessionsReader | null>(null);

export function useCashSessionsReader(): CashSessionsReader {
  const reader = useContext(CashSessionsReaderContext);
  if (!reader) throw new Error('useCashSessionsReader() debe usarse dentro de <AppProviders>');
  return reader;
}
