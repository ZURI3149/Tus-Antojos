import type { OrderLineDbRow, ReportRange } from '@tus-antojos/shared';
import type { OrderLinesCursor, OrderLinesSource } from './order-lines';

/**
 * Lee `report_order_lines` directo de PostgREST con `fetch` (SPEC-reports-worker RW-D6): el
 * worker no tiene el cliente de Supabase. Ante un 401 (token vencido en una exportación
 * larga) pide un token nuevo una sola vez y repite.
 */

export const DETAIL_EXPORT_ERROR = 'No se pudo exportar el detalle. Intenta de nuevo.';

export type PostgrestConfig = { supabaseUrl: string; anonKey: string };

/** Pide un token nuevo; `null` si ya no hay sesión. */
export type RefreshToken = () => Promise<string | null>;

export function postgrestOrderLines(
  config: PostgrestConfig,
  accessToken: string,
  refreshToken: RefreshToken,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): OrderLinesSource {
  let token = accessToken;
  let refreshed = false;

  const send = (fn: string, body: unknown) =>
    fetchImpl(`${config.supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal,
    });

  async function call<T>(fn: string, body: unknown): Promise<T> {
    try {
      let response = await send(fn, body);
      if (response.status === 401 && !refreshed) {
        refreshed = true;
        const next = await refreshToken();
        if (!next) throw new Error('sin sesión');
        token = next;
        response = await send(fn, body);
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as T;
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      throw new Error(DETAIL_EXPORT_ERROR, { cause: error });
    }
  }

  const range = (r: ReportRange) => ({ p_from: r.from, p_to: r.to });

  return {
    async fetchCount(r) {
      return Number(await call<number | string>('report_order_lines_count', range(r)));
    },
    fetchPage(r, after: OrderLinesCursor | null, limit) {
      return call<OrderLineDbRow[]>('report_order_lines', {
        ...range(r),
        p_after_order_id: after?.orderId ?? null,
        p_after_line_no: after?.lineNo ?? null,
        p_limit: limit,
      });
    },
  };
}
