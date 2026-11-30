import { z } from 'zod';
import type { PaymentMethod } from '../orders/orders.schema';

/**
 * Contratos de pagos y turnos de caja (SPEC-payments §4.1). Montos en centavos enteros.
 * Tope de 100 000 000 centavos (Bs 1 000 000), como los CHECK de la BD.
 */
export const MAX_CASH_CENTS = 100_000_000;

export const cashCentsSchema = (label: string) =>
  z
    .number({ error: `Ingresa ${label}` })
    .int({ error: 'El monto debe ser un número entero de centavos' })
    .min(0, { error: 'El monto no puede ser negativo' })
    .max(MAX_CASH_CENTS, { error: 'Monto demasiado grande' });

export const openCashSessionSchema = z.object({
  openingCashCents: cashCentsSchema('el efectivo inicial'),
  note: z.string().trim().max(200, { error: 'Máximo 200 caracteres' }).default(''),
});

export type OpenCashSessionInput = z.input<typeof openCashSessionSchema>;

/** La nota es obligatoria si hay diferencia: lo decide la BD (`CLOSING_NOTE_REQUIRED`). */
export const closeCashSessionSchema = z.object({
  countedCashCents: cashCentsSchema('el efectivo contado'),
  note: z.string().trim().max(500, { error: 'Máximo 500 caracteres' }).default(''),
});

export type CloseCashSessionInput = z.input<typeof closeCashSessionSchema>;

export interface MethodTotal {
  count: number;
  totalCents: number;
}

/** Foto del turno guardada al cerrar (`cash_sessions.summary`, PA-D4). */
export interface CashSessionSummary {
  efectivo: MethodTotal;
  qr: MethodTotal;
  anulados: MethodTotal;
  /** Ventas offline sincronizadas después del cierre (PA-D8): ajuste, no cambia el cierre. */
  postClose: MethodTotal;
  shortfallCents: number;
}

export interface CashSession {
  id: string;
  cashierId: string;
  cashierName: string | null;
  openedAt: string;
  openingCashCents: number;
  openingNote: string;
  closedAt: string | null;
  closedBy: string | null;
  countedCashCents: number | null;
  expectedCashCents: number | null;
  differenceCents: number | null;
  closingNote: string;
  summary: CashSessionSummary | null;
}

/** Pago de un pedido (`payments`), incluido en el JSON del pedido. */
export interface Payment {
  method: PaymentMethod;
  amountCents: number;
  cashReceivedCents: number | null;
  changeCents: number | null;
  shortfallCents: number;
  qrReference: string | null;
  cashSessionId: string | null;
}
