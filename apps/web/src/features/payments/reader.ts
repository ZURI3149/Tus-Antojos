import type { SupabaseClient } from '@supabase/supabase-js';
import type { CashSession, CashSessionSummary, Database, Order } from '@tus-antojos/shared';
import { createContext, useContext } from 'react';
import { ORDER_SELECT, toOrder } from '@/features/pos/reader';

type Tables = Database['public']['Tables'];
type SessionRow = Tables['cash_sessions']['Row'] & {
  cashier: { full_name: string } | null;
  closer?: { full_name: string } | null;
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
  /** Quién cerró el turno (puede ser el admin, PA-D3). */
  closedByName: string | null;
  totals: SessionTotals;
}

/** Lecturas de turnos (Supabase + RLS: el cajero ve los suyos, el admin todos). */
export interface CashSessionsReader {
  /** El turno abierto del cajero, con sus totales en vivo; null si no tiene. */
  openSession(cashierId: string): Promise<CashSessionLive | null>;
  /** Admin: los turnos abiertos y los cerrados ese día de negocio, recientes primero. */
  sessions(filter: { closedOn: string }): Promise<CashSessionLive[]>;
  session(id: string): Promise<CashSessionLive | null>;
  /** Pedidos cuyo pago quedó en el turno. */
  sessionOrders(sessionId: string): Promise<Order[]>;
  /** Pedidos de ese día cuyo pago quedó sin turno (PA-D8). */
  ordersWithoutSession(businessDate: string): Promise<Order[]>;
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

export const SESSION_SELECT =
  '*, cashier:profiles!cash_sessions_cashier_id_fkey(full_name), closer:profiles!cash_sessions_closed_by_fkey(full_name)';

/** Pedidos con su pago obligatorio (para filtrar por el turno del pago). */
export const ORDER_WITH_PAYMENT_SELECT = ORDER_SELECT.replace(
  'payment:payments(*)',
  'payment:payments!inner(*)',
);

/** Medianoche de un día `YYYY-MM-DD` en Bolivia (−04:00 todo el año). */
export function boliviaDayStart(day: string): string {
  return `${day}T00:00:00-04:00`;
}

function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function fail(what: string, cause: unknown): never {
  throw new Error(`No se pudo cargar ${what}`, { cause });
}

export function createSupabaseCashSessionsReader(db: SupabaseClient<Database>): CashSessionsReader {
  /** Agrega a cada turno sus totales en vivo, con una sola consulta. */
  async function withTotals(rows: SessionRow[]): Promise<CashSessionLive[]> {
    if (rows.length === 0) return [];
    const totals = await db
      .from('cash_session_totals')
      .select('*')
      .in(
        'cash_session_id',
        rows.map((r) => r.id),
      );
    if (totals.error) fail('los totales del turno', totals.error);
    const byId = new Map(totals.data.map((t) => [t.cash_session_id, t]));
    return rows.map((row) => {
      const t = byId.get(row.id);
      if (!t) fail('los totales del turno', row.id);
      return {
        ...toCashSession(row),
        closedByName: row.closer?.full_name ?? null,
        totals: toSessionTotals(t),
      };
    });
  }

  function toOrders(data: unknown): Order[] {
    return (data as Parameters<typeof toOrder>[0][]).map(toOrder);
  }

  return {
    async openSession(cashierId) {
      const session = await db
        .from('cash_sessions')
        .select(SESSION_SELECT)
        .eq('cashier_id', cashierId)
        .is('closed_at', null)
        .maybeSingle();
      if (session.error) fail('el turno', session.error);
      if (!session.data) return null;
      const [live] = await withTotals([session.data as unknown as SessionRow]);
      return live ?? null;
    },

    async sessions({ closedOn }) {
      const [open, closed] = await Promise.all([
        db.from('cash_sessions').select(SESSION_SELECT).is('closed_at', null),
        db
          .from('cash_sessions')
          .select(SESSION_SELECT)
          .gte('closed_at', boliviaDayStart(closedOn))
          .lt('closed_at', boliviaDayStart(nextDay(closedOn))),
      ]);
      if (open.error) fail('los turnos', open.error);
      if (closed.error) fail('los turnos', closed.error);
      const rows = [...open.data, ...closed.data] as unknown as SessionRow[];
      rows.sort((a, b) => b.opened_at.localeCompare(a.opened_at));
      return withTotals(rows);
    },

    async session(id) {
      const session = await db
        .from('cash_sessions')
        .select(SESSION_SELECT)
        .eq('id', id)
        .maybeSingle();
      if (session.error) fail('el turno', session.error);
      if (!session.data) return null;
      const [live] = await withTotals([session.data as unknown as SessionRow]);
      return live ?? null;
    },

    async sessionOrders(sessionId) {
      const result = await db
        .from('orders')
        .select(ORDER_WITH_PAYMENT_SELECT)
        .eq('payment.cash_session_id', sessionId)
        .order('created_at', { ascending: true });
      if (result.error) fail('los pedidos del turno', result.error);
      return toOrders(result.data);
    },

    async ordersWithoutSession(businessDate) {
      const result = await db
        .from('orders')
        .select(ORDER_WITH_PAYMENT_SELECT)
        .eq('business_date', businessDate)
        .is('payment.cash_session_id', null)
        .order('order_number', { ascending: true });
      if (result.error) fail('las ventas sin turno', result.error);
      return toOrders(result.data);
    },
  };
}

export const CashSessionsReaderContext = createContext<CashSessionsReader | null>(null);

export function useCashSessionsReader(): CashSessionsReader {
  const reader = useContext(CashSessionsReaderContext);
  if (!reader) throw new Error('useCashSessionsReader() debe usarse dentro de <AppProviders>');
  return reader;
}
