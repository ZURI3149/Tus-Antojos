import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config/env.schema.js';

/** El healthcheck de Railway llega por la red interna y por http: nunca se redirige. */
const EXEMPT_PATH = /^\/health(\/|$)/;

/**
 * En producción, una petición que llegó al proxy por http recibe `308` a la misma URL con
 * https (SPEC-tls TL-D3). 308 conserva el método y el cuerpo. Solo mira `X-Forwarded-Proto`:
 * una conexión directa sin proxy (E2E, docker) no trae esa cabecera y no se redirige.
 */
export function httpsRedirect(config: AppConfig) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
    if (
      config.nodeEnv !== 'production' ||
      forwardedProto !== 'http' ||
      EXEMPT_PATH.test(req.path)
    ) {
      next();
      return;
    }
    res.redirect(308, `https://${req.get('host')}${req.originalUrl}`);
  };
}
