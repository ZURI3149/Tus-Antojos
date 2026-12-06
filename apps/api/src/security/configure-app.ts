import type { INestApplication } from '@nestjs/common';
import type { Express } from 'express';
import helmet from 'helmet';
import type { AppConfig } from '../config/env.schema.js';

/** Un año: lo que el navegador recuerda usar solo HTTPS (SPEC-tls TL-D2). */
const HSTS_MAX_AGE_SECONDS = 31_536_000;

/**
 * Configuración HTTP de la app que comparten `main.ts` y las pruebas: CORS y cabeceras de
 * seguridad (SPEC-tls TL-D2). La API solo devuelve JSON, así que su CSP no permite nada.
 * HSTS solo en producción: en local se habla por http://localhost.
 */
export function configureApp(app: INestApplication, config: AppConfig): void {
  const express = app.getHttpAdapter().getInstance() as Express;
  express.disable('x-powered-by');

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
  app.enableCors({ origin: config.corsOrigins, credentials: true });
}
