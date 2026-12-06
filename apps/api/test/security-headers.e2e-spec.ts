import { Writable } from 'node:stream';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { Public } from '../src/auth/public.decorator.js';
import { APP_CONFIG, LOG_DESTINATION } from '../src/config/config.module.js';
import { loadEnv } from '../src/config/env.schema.js';
import { configureApp } from '../src/security/configure-app.js';
import { SupabaseService } from '../src/supabase/supabase.service.js';

// SPEC-tls TL-03: cabeceras de seguridad en toda respuesta de la API, también en los errores.

@Public()
@Controller('fallas')
class CrashController {
  @Get('500')
  crash() {
    throw new Error('fallo interno');
  }
}

const WEB_ORIGIN = 'http://localhost:5173';

async function createApp(nodeEnv: 'test' | 'production'): Promise<INestApplication> {
  const config = loadEnv({
    SUPABASE_URL: 'http://127.0.0.1:54321',
    SUPABASE_SERVICE_ROLE_KEY: 'test',
    NODE_ENV: nodeEnv,
    CORS_ORIGINS: WEB_ORIGIN,
  });
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [CrashController],
  })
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

function expectSecurityHeaders(res: request.Response) {
  const csp = String(res.headers['content-security-policy']).split(/;\s*/);
  expect(csp).toEqual(["default-src 'none'", "frame-ancestors 'none'"]);
  expect(res.headers['x-content-type-options']).toBe('nosniff');
  expect(res.headers['referrer-policy']).toBe('no-referrer');
  expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
  expect(res.headers['x-powered-by']).toBeUndefined();
}

describe('cabeceras de seguridad de la API (TL-03)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createApp('test');
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    ['200', 'get', '/health', 200],
    ['401 sin token', 'post', '/products', 401],
    ['404 ruta inexistente', 'get', '/no-existe', 404],
    ['500 error no controlado', 'get', '/fallas/500', 500],
  ] as const)('%s lleva las cabeceras y no X-Powered-By', async (_name, method, path, status) => {
    const res = await http()[method](path).expect(status);
    expectSecurityHeaders(res);
  });

  it('fuera de producción no envía HSTS', async () => {
    const res = await http().get('/health').expect(200);
    expect(res.headers['strict-transport-security']).toBeUndefined();
  });

  it('CORS sigue respondiendo al preflight de un origen permitido', async () => {
    const res = await http()
      .options('/products')
      .set('Origin', WEB_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(res.status).toBeLessThan(300);
    expect(res.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('CORS no autoriza un origen ajeno', async () => {
    const res = await http().get('/health').set('Origin', 'https://otro-sitio.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('HSTS en producción (TL-03)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createApp('production');
  });

  afterAll(async () => {
    await app.close();
  });

  it('envía Strict-Transport-Security de un año, sin includeSubDomains ni preload', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.headers['strict-transport-security']).toBe('max-age=31536000');
    expectSecurityHeaders(res);
  });
});
