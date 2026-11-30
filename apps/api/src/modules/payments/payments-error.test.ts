import type { PostgrestError } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { paymentRuleError, paymentsError } from './payments-error.js';

const pgError = (code: string, message = '', details = ''): PostgrestError =>
  ({ code, message, details, hint: '', name: 'PostgrestError' }) as PostgrestError;

describe('paymentsError', () => {
  it.each([
    ['NO_OPEN_SESSION', 409, 'Abre un turno de caja antes de vender'],
    ['SESSION_ALREADY_OPEN', 409, 'Ya tienes un turno de caja abierto'],
    ['SESSION_ALREADY_CLOSED', 409, 'El turno de caja ya está cerrado'],
    ['SESSION_NOT_FOUND', 404, 'El turno de caja no existe'],
    ['SESSION_CLOSE_FORBIDDEN', 403, 'Solo puedes cerrar tu propio turno'],
    ['QR_REFERENCE_REQUIRED', 422, 'Ingresa la referencia del pago QR'],
    ['INVALID_PAYMENT_DETAILS', 422, expect.stringContaining('solo para efectivo')],
  ])('%s → %i con el motivo en details', (code, status, message) => {
    const err = paymentsError(pgError('P0001', code));
    expect(err.getStatus()).toBe(status);
    expect(err.message).toEqual(message);
    expect(err.details).toEqual({ reason: code });
  });

  it('CASH_INSUFFICIENT → 422 con el total real', () => {
    const err = paymentsError(pgError('P0001', 'CASH_INSUFFICIENT', '3750'));
    expect(err.getStatus()).toBe(422);
    expect(err.details).toEqual({ reason: 'CASH_INSUFFICIENT', totalCents: 3750 });
  });

  it('CLOSING_NOTE_REQUIRED → 422 con el esperado del turno', () => {
    const err = paymentsError(pgError('P0001', 'CLOSING_NOTE_REQUIRED', '16500'));
    expect(err.details).toEqual({ reason: 'CLOSING_NOTE_REQUIRED', expectedCashCents: 16500 });
  });

  it('un error que no es de pagos no se traduce aquí', () => {
    expect(paymentRuleError(pgError('P0001', 'PRODUCT_INACTIVE'))).toBeNull();
    expect(paymentRuleError(pgError('23505', 'NO_OPEN_SESSION'))).toBeNull();
    expect(paymentsError(pgError('XX000', 'boom')).getStatus()).toBe(500);
  });
});
