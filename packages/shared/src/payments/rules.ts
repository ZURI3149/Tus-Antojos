/** Errores de negocio de pagos y turnos (P0001 de la BD → 409/422/403/404 en la API). */
export const PAYMENT_RULES = [
  'NO_OPEN_SESSION',
  'SESSION_ALREADY_OPEN',
  'SESSION_NOT_FOUND',
  'SESSION_ALREADY_CLOSED',
  'SESSION_CLOSE_FORBIDDEN',
  'CLOSING_NOTE_REQUIRED',
  'CASH_INSUFFICIENT',
  'QR_REFERENCE_REQUIRED',
  'INVALID_PAYMENT_DETAILS',
] as const;

export type PaymentRule = (typeof PAYMENT_RULES)[number];

export const PAYMENT_RULE_MESSAGES: Record<PaymentRule, string> = {
  NO_OPEN_SESSION: 'Abre un turno de caja antes de vender',
  SESSION_ALREADY_OPEN: 'Ya tienes un turno de caja abierto',
  SESSION_NOT_FOUND: 'El turno de caja no existe',
  SESSION_ALREADY_CLOSED: 'El turno de caja ya está cerrado',
  SESSION_CLOSE_FORBIDDEN: 'Solo puedes cerrar tu propio turno',
  CLOSING_NOTE_REQUIRED: 'Explica la diferencia en la nota de cierre',
  CASH_INSUFFICIENT: 'El efectivo recibido no alcanza para el total',
  QR_REFERENCE_REQUIRED: 'Ingresa la referencia del pago QR',
  INVALID_PAYMENT_DETAILS: 'El monto recibido es solo para efectivo y la referencia solo para QR',
};

export function paymentRuleMessage(code: string): string | undefined {
  return (PAYMENT_RULE_MESSAGES as Record<string, string>)[code];
}
