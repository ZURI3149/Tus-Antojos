import { describe, expect, it } from 'vitest';
import { PAYMENT_RULES, paymentRuleMessage } from './rules';

describe('paymentRuleMessage', () => {
  it('tiene un mensaje en español para cada regla', () => {
    for (const rule of PAYMENT_RULES) expect(paymentRuleMessage(rule)).toBeTruthy();
    expect(paymentRuleMessage('NO_OPEN_SESSION')).toBe('Abre un turno de caja antes de vender');
    expect(paymentRuleMessage('OTRA_COSA')).toBeUndefined();
  });
});
