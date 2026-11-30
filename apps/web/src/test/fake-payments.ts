import {
  computeSessionExpected,
  paymentRuleMessage,
  type CashSession,
  type PaymentMethod,
  type PaymentRule,
} from '@tus-antojos/shared';
import type { CashSessionLive, CashSessionsReader } from '@/features/payments/reader';
import { toBoliviaDate } from '@/features/pos/format';
import { ApiError } from '@/lib/api-client';
import { NOT_HANDLED } from './fake-catalog';
import { TEST_USERS } from './fake-auth';
import type { FakeOrders } from './fake-orders';

export interface FakeSale {
  orderId?: string;
  method: PaymentMethod;
  amountCents: number;
  cancelled: boolean;
  shortfallCents: number;
}

export interface FakeSession extends CashSession {
  sales: FakeSale[];
}

export function paymentRule(
  code: PaymentRule,
  status: number,
  extra: Record<string, unknown> = {},
) {
  const apiCode = status === 409 ? 'CONFLICT' : status === 403 ? 'FORBIDDEN' : 'BUSINESS_RULE';
  return new ApiError(
    status,
    apiCode,
    paymentRuleMessage(code) ?? code,
    { reason: code, ...extra },
    'r',
  );
}

const nameOf = (id: string | null) =>
  Object.values(TEST_USERS).find((u) => u.id === id)?.fullName ?? null;

function live(session: FakeSession): CashSessionLive {
  const { sales, ...rest } = session;
  const expected = computeSessionExpected(session.openingCashCents, sales);
  return {
    ...structuredClone(rest),
    closedByName: nameOf(session.closedBy),
    totals: {
      cashCount: expected.efectivo.count,
      cashTotalCents: expected.efectivo.totalCents,
      qrCount: expected.qr.count,
      qrTotalCents: expected.qr.totalCents,
      cancelledCount: expected.anulados.count,
      cancelledTotalCents: expected.anulados.totalCents,
      shortfallCents: expected.shortfallCents,
      expectedCashCents: expected.expectedCashCents,
      postCloseCount: 0,
      postCloseTotalCents: 0,
    },
  };
}

/**
 * Turnos en memoria, con el mismo contrato que la API (/cash-sessions) y la vista
 * `cash_session_totals`. Por defecto el cajero y el admin de prueba tienen un turno
 * abierto hace 2 h, como en el seed. La API falsa no sabe quién llama: actúa como el último
 * usuario cuyo turno se leyó (la pantalla siempre lee el propio antes de escribir).
 */
export function createFakePayments({ cashierHasOpenSession = true } = {}) {
  const sessions: FakeSession[] = [];
  let actingUserId: string = TEST_USERS.cajero.id;
  let orders: FakeOrders | undefined;

  function openFor(cashierId: string, openingCashCents: number, note = '', openedAt?: string) {
    const name = Object.values(TEST_USERS).find((u) => u.id === cashierId)?.fullName ?? null;
    const session: FakeSession = {
      id: crypto.randomUUID(),
      cashierId,
      cashierName: name,
      openedAt: openedAt ?? new Date().toISOString(),
      openingCashCents,
      openingNote: note,
      closedAt: null,
      closedBy: null,
      countedCashCents: null,
      expectedCashCents: null,
      differenceCents: null,
      closingNote: '',
      summary: null,
      sales: [],
    };
    sessions.push(session);
    return session;
  }

  if (cashierHasOpenSession) {
    const twoHoursAgo = new Date(Date.now() - 2 * 3_600_000).toISOString();
    openFor(TEST_USERS.cajero.id, 10_000, 'Turno de prueba', twoHoursAgo);
    openFor(TEST_USERS.admin.id, 0, 'Turno del admin', twoHoursAgo);
  }

  const openOf = (cashierId: string) =>
    sessions.find((s) => s.cashierId === cashierId && s.closedAt === null);

  const ordersWhere = (match: (cashSessionId: string | null | undefined) => boolean) =>
    structuredClone(
      (orders?.data ?? []).filter((o) => o.payment && match(o.payment.cashSessionId)),
    );

  const reader: CashSessionsReader = {
    async openSession(cashierId) {
      actingUserId = cashierId;
      const session = openOf(cashierId);
      return session ? live(session) : null;
    },
    async sessions({ closedOn }) {
      return sessions
        .filter((s) => s.closedAt === null || toBoliviaDate(s.closedAt) === closedOn)
        .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
        .map(live);
    },
    async session(id) {
      const session = sessions.find((s) => s.id === id);
      return session ? live(session) : null;
    },
    async sessionOrders(sessionId) {
      return ordersWhere((id) => id === sessionId);
    },
    async ordersWithoutSession(businessDate) {
      return ordersWhere((id) => id === null).filter((o) => o.businessDate === businessDate);
    },
  };

  function handle(method: string, path: string, body?: unknown): unknown {
    if (method === 'POST' && path === '/cash-sessions') {
      if (openOf(actingUserId)) throw paymentRule('SESSION_ALREADY_OPEN', 409);
      const input = body as { openingCashCents: number; note?: string };
      const { sales: _sales, ...session } = openFor(
        actingUserId,
        input.openingCashCents,
        input.note ?? '',
      );
      return structuredClone(session);
    }
    const close = path.match(/^\/cash-sessions\/(.+)\/close$/);
    if (method === 'POST' && close) {
      const session = sessions.find((s) => s.id === close[1]);
      if (!session) throw paymentRule('SESSION_NOT_FOUND', 404);
      if (session.closedAt) throw paymentRule('SESSION_ALREADY_CLOSED', 409);
      const input = body as { countedCashCents: number; note?: string };
      const expected = computeSessionExpected(session.openingCashCents, session.sales);
      const note = (input.note ?? '').trim();
      if (input.countedCashCents !== expected.expectedCashCents && !note) {
        throw paymentRule('CLOSING_NOTE_REQUIRED', 422, {
          expectedCashCents: expected.expectedCashCents,
        });
      }
      Object.assign(session, {
        closedAt: new Date().toISOString(),
        closedBy: actingUserId,
        countedCashCents: input.countedCashCents,
        expectedCashCents: expected.expectedCashCents,
        differenceCents: input.countedCashCents - expected.expectedCashCents,
        closingNote: note,
        summary: {
          efectivo: expected.efectivo,
          qr: expected.qr,
          anulados: expected.anulados,
          postClose: { count: 0, totalCents: 0 },
          shortfallCents: expected.shortfallCents,
        },
      });
      const { sales: _sales, ...closed } = session;
      return structuredClone(closed);
    }
    return NOT_HANDLED;
  }

  return {
    reader,
    handle,
    data: { sessions },
    /** La API falsa actúa como este usuario (p. ej. el admin que cierra un turno ajeno). */
    actAs(userId: string) {
      actingUserId = userId;
    },
    /** Para leer los pedidos de cada turno. */
    linkOrders(o: FakeOrders) {
      orders = o;
    },
    /** Turno abierto de un cajero (para agregarle ventas en la prueba). */
    openOf,
    /** Al anular un pedido, su venta pasa a anulados en el turno. */
    markCancelled(orderId: string) {
      for (const s of sessions) {
        const sale = s.sales.find((x) => x.orderId === orderId);
        if (sale) sale.cancelled = true;
      }
    },
    openFor,
  };
}

export type FakePayments = ReturnType<typeof createFakePayments>;
