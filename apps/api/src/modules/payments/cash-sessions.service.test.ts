import type { PostgrestError } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../../auth/auth-user.js';
import type { SupabaseService } from '../../supabase/supabase.service.js';
import { CashSessionsService } from './cash-sessions.service.js';

const SESSION_ID = '44444444-4444-4000-a000-000000000004';
const cajero: AuthUser = {
  id: '00000000-0000-4000-a000-000000000001',
  email: 'c@x',
  role: 'cajero',
};
const admin: AuthUser = { id: '00000000-0000-4000-a000-000000000003', email: 'a@x', role: 'admin' };

function setup(error: PostgrestError | null = null) {
  const rpc = vi.fn(async () => ({
    data: error ? null : { id: SESSION_ID, differenceCents: 0 },
    error,
  }));
  const service = new CashSessionsService({ admin: { rpc } } as unknown as SupabaseService);
  return { rpc, service };
}

describe('CashSessionsService', () => {
  it('abre el turno del usuario', async () => {
    const { rpc, service } = setup();
    await service.open(cajero, { openingCashCents: 10_000, note: 'caja 1' });
    expect(rpc).toHaveBeenCalledWith('open_cash_session', {
      p_cashier_id: cajero.id,
      p_opening_cash_cents: 10_000,
      p_note: 'caja 1',
    });
  });

  it('el cajero cierra con p_only_cashier (solo su turno)', async () => {
    const { rpc, service } = setup();
    await service.close(SESSION_ID, cajero, { countedCashCents: 500, note: '' });
    expect(rpc).toHaveBeenCalledWith('close_cash_session', {
      p_session_id: SESSION_ID,
      p_counted_cash_cents: 500,
      p_note: '',
      p_closed_by: cajero.id,
      p_only_cashier: cajero.id,
    });
  });

  it('el admin cierra cualquier turno y queda como quien lo cerró', async () => {
    const { rpc, service } = setup();
    await service.close(SESSION_ID, admin, { countedCashCents: 0, note: 'Olvidó cerrar' });
    expect(rpc).toHaveBeenCalledWith('close_cash_session', {
      p_session_id: SESSION_ID,
      p_counted_cash_cents: 0,
      p_note: 'Olvidó cerrar',
      p_closed_by: admin.id,
    });
  });

  it('traduce los errores de la BD', async () => {
    const error = {
      code: 'P0001',
      message: 'SESSION_ALREADY_OPEN',
      details: '',
      hint: '',
      name: 'PostgrestError',
    } as PostgrestError;
    const { service } = setup(error);
    await expect(service.open(cajero, { openingCashCents: 0, note: '' })).rejects.toMatchObject({
      status: 409,
      details: { reason: 'SESSION_ALREADY_OPEN' },
    });
  });
});
