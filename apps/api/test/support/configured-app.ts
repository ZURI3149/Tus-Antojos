import { Writable } from 'node:stream';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { APP_CONFIG, LOG_DESTINATION } from '../../src/config/config.module.js';
import { loadEnv } from '../../src/config/env.schema.js';
import { configureApp } from '../../src/security/configure-app.js';
import { SupabaseService } from '../../src/supabase/supabase.service.js';

export const WEB_ORIGIN = 'http://localhost:5173';

/**
 * La app completa con `configureApp`, como la arranca `main.ts` (SPEC-tls), sin Supabase real
 * y sin logs. `controllers` agrega rutas de prueba.
 */
export async function createConfiguredApp(
  nodeEnv: 'test' | 'production',
  controllers: Type[] = [],
): Promise<INestApplication> {
  const config = loadEnv({
    SUPABASE_URL: 'http://127.0.0.1:54321',
    SUPABASE_SERVICE_ROLE_KEY: 'test',
    NODE_ENV: nodeEnv,
    CORS_ORIGINS: WEB_ORIGIN,
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule], controllers })
    .overrideProvider(APP_CONFIG)
    .useValue(config)
    .overrideProvider(LOG_DESTINATION)
    .useValue(new Writable({ write: (_c, _e, cb) => cb() }))
    .overrideProvider(SupabaseService)
    .useValue({ isDatabaseReachable: async () => true })
    .compile();
  const app = moduleRef.createNestApplication();
  configureApp(app, config);
  await app.init();
  return app;
}
