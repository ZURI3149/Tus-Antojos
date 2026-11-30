import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  closeCashSessionSchema,
  openCashSessionSchema,
  type CashSession,
} from '@tus-antojos/shared';
import { z } from 'zod';
import type { AuthUser } from '../../auth/auth-user.js';
import { CurrentUser } from '../../auth/current-user.decorator.js';
import { Roles } from '../../auth/roles.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CashSessionsService } from './cash-sessions.service.js';

@Controller('cash-sessions')
export class CashSessionsController {
  constructor(private readonly sessions: CashSessionsService) {}

  @Post()
  @Roles('cajero', 'admin')
  open(
    @Body(new ZodValidationPipe(openCashSessionSchema))
    body: z.output<typeof openCashSessionSchema>,
    @CurrentUser() user: AuthUser,
  ): Promise<CashSession> {
    return this.sessions.open(user, body);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @Roles('cajero', 'admin')
  close(
    @Param('id', new ZodValidationPipe(z.guid({ error: 'ID de turno inválido' }))) id: string,
    @Body(new ZodValidationPipe(closeCashSessionSchema))
    body: z.output<typeof closeCashSessionSchema>,
    @CurrentUser() user: AuthUser,
  ): Promise<CashSession> {
    return this.sessions.close(id, user, body);
  }
}
