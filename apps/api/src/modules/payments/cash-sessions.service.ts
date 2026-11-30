import { Injectable, Logger } from '@nestjs/common';
import type { CashSession } from '@tus-antojos/shared';
import type { AuthUser } from '../../auth/auth-user.js';
import { SupabaseService } from '../../supabase/supabase.service.js';
import { paymentsError } from './payments-error.js';

@Injectable()
export class CashSessionsService {
  private readonly logger = new Logger(CashSessionsService.name);

  constructor(private readonly supabase: SupabaseService) {}

  /** Abre el turno del usuario (PA-D2: uno abierto por cajero). */
  async open(
    user: AuthUser,
    input: { openingCashCents: number; note: string },
  ): Promise<CashSession> {
    const { data, error } = await this.supabase.admin.rpc('open_cash_session', {
      p_cashier_id: user.id,
      p_opening_cash_cents: input.openingCashCents,
      p_note: input.note,
    });
    if (error) throw paymentsError(error);
    const session = data as unknown as CashSession;
    this.logger.log({ msg: 'Turno abierto', sessionId: session.id, cashierId: user.id });
    return session;
  }

  /** Cierra un turno. El cajero solo el suyo; el admin cualquiera (PA-D3). */
  async close(
    sessionId: string,
    user: AuthUser,
    input: { countedCashCents: number; note: string },
  ): Promise<CashSession> {
    const { data, error } = await this.supabase.admin.rpc('close_cash_session', {
      p_session_id: sessionId,
      p_counted_cash_cents: input.countedCashCents,
      p_note: input.note,
      p_closed_by: user.id,
      ...(user.role === 'admin' ? {} : { p_only_cashier: user.id }),
    });
    if (error) throw paymentsError(error);
    const session = data as unknown as CashSession;
    this.logger.log({
      msg: 'Turno cerrado',
      sessionId,
      closedBy: user.id,
      differenceCents: session.differenceCents,
    });
    return session;
  }
}
