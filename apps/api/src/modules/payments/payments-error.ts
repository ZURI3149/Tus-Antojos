import type { PostgrestError } from '@supabase/supabase-js';
import { paymentRuleMessage, type ApiErrorCode, type PaymentRule } from '@tus-antojos/shared';
import { AppException } from '../../common/app-exception.js';
import { mapRpcError } from '../../common/rpc-error.js';

/** Código HTTP de cada regla de pagos y turnos (SPEC-payments, tarea PA4). */
const STATUS: Record<PaymentRule, ApiErrorCode> = {
  NO_OPEN_SESSION: 'CONFLICT',
  SESSION_ALREADY_OPEN: 'CONFLICT',
  SESSION_ALREADY_CLOSED: 'CONFLICT',
  SESSION_NOT_FOUND: 'NOT_FOUND',
  SESSION_CLOSE_FORBIDDEN: 'FORBIDDEN',
  CASH_INSUFFICIENT: 'BUSINESS_RULE',
  QR_REFERENCE_REQUIRED: 'BUSINESS_RULE',
  INVALID_PAYMENT_DETAILS: 'BUSINESS_RULE',
  CLOSING_NOTE_REQUIRED: 'BUSINESS_RULE',
};

function isPaymentRule(code: string): code is PaymentRule {
  return code in STATUS;
}

/** El `detail` numérico del RPC: el total real o el esperado del turno. */
function amountDetail(error: PostgrestError): number | undefined {
  const value = Number(error.details);
  return error.details && Number.isSafeInteger(value) ? value : undefined;
}

/**
 * Traduce un error de regla de pagos (`P0001`). Siempre lleva `details.reason` para
 * que la web reaccione al caso (abrir turno, mostrar el total real…). Devuelve
 * `null` si el error no es de pagos.
 */
export function paymentRuleError(error: PostgrestError): AppException | null {
  if (error.code !== 'P0001' || !isPaymentRule(error.message)) return null;
  const reason = error.message;
  const amount = amountDetail(error);
  const details: Record<string, unknown> = { reason };
  if (reason === 'CASH_INSUFFICIENT' && amount !== undefined) details.totalCents = amount;
  if (reason === 'CLOSING_NOTE_REQUIRED' && amount !== undefined) {
    details.expectedCashCents = amount;
  }
  return new AppException(STATUS[reason], paymentRuleMessage(reason), details, { cause: error });
}

export function paymentsError(error: PostgrestError): AppException {
  return paymentRuleError(error) ?? mapRpcError(error);
}
