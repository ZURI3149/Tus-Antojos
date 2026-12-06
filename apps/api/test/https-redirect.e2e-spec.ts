import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createConfiguredApp } from './support/configured-app.js';

// SPEC-tls TL-04 (TL-D3): detrás del proxy de Railway, http → https con 308; /health exento.

const HOST = 'api.tusantojos.example';

describe('redirección a HTTPS en producción (TL-04)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createConfiguredApp('production');
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET por http detrás del proxy → 308 a la misma URL con https', async () => {
    const res = await http()
      .get('/orders?estado=listo')
      .set('Host', HOST)
      .set('X-Forwarded-Proto', 'http')
      .expect(308);
    expect(res.headers.location).toBe(`https://${HOST}/orders?estado=listo`);
  });

  it('POST también recibe 308 (conserva método y cuerpo)', async () => {
    const res = await http()
      .post('/products')
      .set('Host', HOST)
      .set('X-Forwarded-Proto', 'http')
      .send({ name: 'Cono' })
      .expect(308);
    expect(res.headers.location).toBe(`https://${HOST}/products`);
  });

  it('la redirección lleva las cabeceras de seguridad, HSTS incluido', async () => {
    const res = await http()
      .get('/orders')
      .set('Host', HOST)
      .set('X-Forwarded-Proto', 'http')
      .expect(308);
    expect(res.headers['strict-transport-security']).toBe('max-age=31536000');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('/health queda exento: el healthcheck interno de Railway va por http', async () => {
    await http().get('/health').set('Host', HOST).set('X-Forwarded-Proto', 'http').expect(200);
  });

  it('con X-Forwarded-Proto https no redirige', async () => {
    await http().post('/products').set('Host', HOST).set('X-Forwarded-Proto', 'https').expect(401);
  });

  it('sin X-Forwarded-Proto (conexión directa: E2E, docker) no redirige', async () => {
    await http().post('/products').expect(401);
  });

  it('toma el primer valor si el proxy encadena varios', async () => {
    await http()
      .get('/orders')
      .set('Host', HOST)
      .set('X-Forwarded-Proto', 'http, https')
      .expect(308);
  });
});

describe('fuera de producción (TL-04)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createConfiguredApp('test');
  });

  afterAll(async () => {
    await app.close();
  });

  it('no redirige aunque llegue X-Forwarded-Proto http', async () => {
    await request(app.getHttpServer())
      .post('/products')
      .set('X-Forwarded-Proto', 'http')
      .expect(401);
  });
});
