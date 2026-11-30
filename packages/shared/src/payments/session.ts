import type { PaymentMethod } from '../orders/orders.schema';
import type { MethodTotal } from './payments.schema';

/**
 * Reglas de dinero del turno. La BD aplica las mismas al crear el pago y al cerrar;
 * aquí sirven para la vista previa en la caja (SPEC-payments PA-D4, PA-D7).
 */

/** Cambio de un pago en efectivo, o el faltante si lo recibido no alcanza. */
export function computeChange(
  totalCents: number,
  receivedCents: number,
): { changeCents: number; shortfallCents: number } {
  const diff = receivedCents - totalCents;
  return { changeCents: Math.max(0, diff), shortfallCents: Math.max(0, -diff) };
}

export interface SessionPayment {
  method: PaymentMethod;
  amountCents: number;
  cancelled: boolean;
  shortfallCents: number;
}

export interface SessionExpected {
  /** Inicial + Σ pedidos en efectivo no anulados. */
  expectedCashCents: number;
  efectivo: MethodTotal;
  qr: MethodTotal;
  anulados: MethodTotal;
  /** Faltantes de ventas offline no anuladas: se muestran para explicar la diferencia. */
  shortfallCents: number;
}

export function computeSessionExpected(
  openingCashCents: number,
  payments: readonly SessionPayment[],
): SessionExpected {
  const efectivo = { count: 0, totalCents: 0 };
  const qr = { count: 0, totalCents: 0 };
  const anulados = { count: 0, totalCents: 0 };
  let shortfallCents = 0;

  for (const p of payments) {
    const bucket = p.cancelled ? anulados : p.method === 'efectivo' ? efectivo : qr;
    bucket.count += 1;
    bucket.totalCents += p.amountCents;
    if (!p.cancelled) shortfallCents += p.shortfallCents;
  }

  return {
    expectedCashCents: openingCashCents + efectivo.totalCents,
    efectivo,
    qr,
    anulados,
    shortfallCents,
  };
}

/** Diferencia del arqueo: positiva si sobra efectivo, negativa si falta. */
export function cashDifference(countedCashCents: number, expectedCashCents: number): number {
  return countedCashCents - expectedCashCents;
}
