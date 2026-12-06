import { describe, expect, it } from 'vitest';
import type { ResolvedConfig } from 'vite';
import { buildCsp, cspOrigins, cspPlugin, injectCsp } from './csp-plugin';

const prodEnv = {
  VITE_API_URL: 'https://api.up.railway.app/',
  VITE_SUPABASE_URL: 'https://abc.supabase.co',
  VITE_SENTRY_DSN: 'https://key@o123.ingest.us.sentry.io/456',
};

describe('cspOrigins', () => {
  it('toma el origen (sin ruta) de la API, Supabase, su WebSocket y Sentry', () => {
    expect(cspOrigins(prodEnv)).toEqual({
      api: 'https://api.up.railway.app',
      supabase: 'https://abc.supabase.co',
      realtime: 'wss://abc.supabase.co',
      sentry: 'https://o123.ingest.us.sentry.io',
    });
  });

  it('usa ws:// para un Supabase local en http y omite Sentry sin DSN', () => {
    expect(
      cspOrigins({
        VITE_API_URL: 'http://localhost:3100',
        VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
        VITE_SENTRY_DSN: '',
      }),
    ).toEqual({
      api: 'http://localhost:3100',
      supabase: 'http://127.0.0.1:54321',
      realtime: 'ws://127.0.0.1:54321',
      sentry: undefined,
    });
  });

  it('falla con un mensaje que nombra la variable si falta o no es una URL', () => {
    expect(() => cspOrigins({ ...prodEnv, VITE_API_URL: undefined })).toThrow(/VITE_API_URL/);
    expect(() => cspOrigins({ ...prodEnv, VITE_SUPABASE_URL: 'no-es-url' })).toThrow(
      /VITE_SUPABASE_URL/,
    );
  });
});

describe('buildCsp', () => {
  it('arma la política de TL-D4 con los orígenes reales', () => {
    expect(buildCsp(cspOrigins(prodEnv))).toBe(
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https://abc.supabase.co",
        "connect-src 'self' https://api.up.railway.app https://abc.supabase.co wss://abc.supabase.co https://o123.ingest.us.sentry.io",
        "worker-src 'self' blob:",
        "manifest-src 'self'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
      ].join('; '),
    );
  });

  it('nunca permite scripts en línea ni eval', () => {
    const csp = buildCsp(cspOrigins(prodEnv));
    const scriptSrc = csp.split('; ').find((d) => d.startsWith('script-src'));
    expect(scriptSrc).toBe("script-src 'self'");
    expect(csp).not.toContain('unsafe-eval');
  });

  it('no repite Sentry en connect-src cuando no hay DSN', () => {
    const csp = buildCsp(cspOrigins({ ...prodEnv, VITE_SENTRY_DSN: undefined }));
    expect(csp).not.toContain('sentry');
  });
});

describe('injectCsp', () => {
  const origins = cspOrigins(prodEnv);
  const html = [
    '<!doctype html>',
    '<html lang="es">',
    '  <head>',
    '    <meta charset="UTF-8" />',
    '    <title>Tus Antojos</title>',
    '    <script type="module" crossorigin src="/assets/index.js"></script>',
    '  </head>',
    '</html>',
  ].join('\n');

  it('pone la meta justo después del charset y antes de cualquier script', () => {
    const out = injectCsp(html, origins);
    const charset = out.indexOf('<meta charset');
    const csp = out.indexOf('<meta http-equiv="Content-Security-Policy"');
    expect(csp).toBeGreaterThan(charset);
    expect(csp).toBeLessThan(out.indexOf('<title>'));
    expect(csp).toBeLessThan(out.indexOf('<script'));
    expect(out).toContain(`content="${buildCsp(origins)}"`);
  });

  it('sin charset la pone al inicio del head', () => {
    const out = injectCsp('<html><head><title>x</title></head></html>', origins);
    expect(out.indexOf('Content-Security-Policy')).toBeLessThan(out.indexOf('<title>'));
  });

  it('falla si el HTML no tiene head', () => {
    expect(() => injectCsp('<p>hola</p>', origins)).toThrow(/head/);
  });
});

describe('cspPlugin: URLs seguras en el build (TL-02)', () => {
  const warnings: string[] = [];
  const logger = { warn: (message: string) => warnings.push(message) };

  function build(env: Record<string, string>) {
    const plugin = cspPlugin();
    const configResolved = plugin.configResolved as (config: ResolvedConfig) => void;
    const transform = plugin.transformIndexHtml as (html: string) => string;
    configResolved.call({} as never, { env, logger } as unknown as ResolvedConfig);
    return transform('<html><head><meta charset="UTF-8" /></head></html>');
  }

  function resolve(env: Record<string, string>) {
    return () => build(env);
  }

  it('falla el build con una URL http remota y nombra la variable', () => {
    expect(resolve({ ...prodEnv, VITE_API_URL: 'http://api.example.com' })).toThrow(
      /VITE_API_URL debe usar https/,
    );
  });

  it('nombra todas las variables inseguras', () => {
    expect(
      resolve({
        VITE_API_URL: 'http://api.example.com',
        VITE_SUPABASE_URL: 'http://abc.supabase.co',
        VITE_SENTRY_DSN: '',
      }),
    ).toThrow(/VITE_SUPABASE_URL, VITE_API_URL debe usar https/);
  });

  it('acepta https y http con hosts locales (build de los E2E)', () => {
    expect(resolve(prodEnv)).not.toThrow();
    expect(
      resolve({
        VITE_API_URL: 'http://localhost:3100',
        VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      }),
    ).not.toThrow();
  });

  // CI compila sin variables VITE_* (solo comprueba que compila): ese build no sirve para
  // usar la app (parseWebEnv la detiene al arrancar), así que no lleva CSP pero no falla.
  it('sin VITE_API_URL ni VITE_SUPABASE_URL compila sin CSP y avisa', () => {
    warnings.length = 0;
    const html = build({});
    expect(html).not.toContain('Content-Security-Policy');
    expect(warnings).toEqual([expect.stringMatching(/sin CSP.*VITE_API_URL, VITE_SUPABASE_URL/)]);
  });

  it('si falta solo una de las dos también compila sin CSP y la nombra', () => {
    warnings.length = 0;
    const html = build({ VITE_API_URL: 'https://api.up.railway.app' });
    expect(html).not.toContain('Content-Security-Policy');
    expect(warnings[0]).toMatch(/sin CSP.*VITE_SUPABASE_URL/);
    expect(warnings[0]).not.toMatch(/VITE_API_URL/);
  });

  it('una URL presente pero mal escrita sigue fallando', () => {
    expect(resolve({ ...prodEnv, VITE_SUPABASE_URL: 'no-es-url' })).toThrow(/VITE_SUPABASE_URL/);
  });

  it('con las dos URLs inserta la CSP', () => {
    expect(build(prodEnv)).toContain('Content-Security-Policy');
  });
});
