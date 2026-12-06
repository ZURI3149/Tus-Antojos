import type { INestApplication } from '@nestjs/common';
import type { Express } from 'express';
import helmet from 'helmet';
import type { AppConfig } from '../config/env.schema.js';
import { httpsRedirect } from './https-redirect.js';

/** Un año: lo que el navegador recuerda usar solo HTTPS (SPEC-tls TL-D2). */
const HSTS_MAX_AGE_SECONDS = 31_536_000;

/**
 * Configuración HTTP de la app que comparten `main.ts` y las pruebas: cabeceras de seguridad
 * (SPEC-tls TL-D2), redirección a HTTPS detrás del proxy (TL-D3) y CORS. La API solo devuelve
 * JSON, así que su CSP no permite nada. HSTS solo en producción: en local se habla por
 * http://localhost.
 */
export function configureApp(app: INestApplication, config: AppConfig): void {
  const express = app.getHttpAdapter().getInstance() as Express;
  express.disable('x-powered-by');
  // Detrás del proxy de Railway (un salto): req.ip y req.protocol salen de X-Forwarded-*.
  express.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
      crossOriginResourcePolicy: { policy: 'same-site' },
      referrerPolicy: { policy: 'no-referrer' },
      strictTransportSecurity:
        config.nodeEnv === 'production'
          ? { maxAge: HSTS_MAX_AGE_SECONDS, includeSubDomains: false, preload: false }
          : false,
    }),
  );
  // Después de helmet, para que la redirección también lleve HSTS (SPEC-tls TL-D3).
  app.use(httpsRedirect(config));
  app.enableCors({ origin: config.corsOrigins, credentials: true });
}
