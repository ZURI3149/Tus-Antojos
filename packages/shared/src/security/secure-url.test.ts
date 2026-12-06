import { describe, expect, it } from 'vitest';
import { LOCAL_HOSTS, isSecureUrl } from './secure-url';

// SPEC-tls TL-D1: en producción solo https, salvo los hosts locales (E2E y docker).
describe('isSecureUrl', () => {
  it.each([
    'https://abc.supabase.co',
    'https://api.up.railway.app/',
    'https://key@o1.ingest.sentry.io/2',
    'HTTPS://ABC.SUPABASE.CO',
  ])('acepta https: %s', (url) => {
    expect(isSecureUrl(url)).toBe(true);
  });

  it.each([
    'http://localhost:5173',
    'http://127.0.0.1:54321',
    'http://[::1]:3000',
    'http://host.docker.internal:54321/auth/v1',
  ])('acepta http con un host local: %s', (url) => {
    expect(isSecureUrl(url)).toBe(true);
  });

  it.each([
    'http://api.example.com',
    'http://abc.supabase.co',
    'http://192.168.1.20:3000',
    'http://localhost.example.com',
    'http://127.0.0.1.nip.io',
    'ws://abc.supabase.co',
    'ftp://localhost',
  ])('rechaza otro esquema o http con un host remoto: %s', (url) => {
    expect(isSecureUrl(url)).toBe(false);
  });

  it.each(['', 'no-es-url', 'localhost:3000'])('rechaza lo que no es una URL: %j', (url) => {
    expect(isSecureUrl(url)).toBe(false);
  });

  it('los hosts locales son exactamente los del spec', () => {
    expect([...LOCAL_HOSTS].sort()).toEqual(
      ['127.0.0.1', '[::1]', 'host.docker.internal', 'localhost'].sort(),
    );
  });
});
