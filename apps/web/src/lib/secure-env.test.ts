import { insecureUrlVariables } from './secure-env';

// SPEC-tls TL-02 (TL-D1): las URLs públicas de la web usan https, salvo hosts locales.
describe('insecureUrlVariables', () => {
  const prod = {
    VITE_SUPABASE_URL: 'https://abc.supabase.co',
    VITE_API_URL: 'https://api.up.railway.app',
    VITE_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/2',
  };

  it('no devuelve nada con todo en https', () => {
    expect(insecureUrlVariables(prod)).toEqual([]);
  });

  it('nombra cada variable en http remoto', () => {
    expect(
      insecureUrlVariables({
        VITE_SUPABASE_URL: 'http://abc.supabase.co',
        VITE_API_URL: 'http://api.example.com',
        VITE_SENTRY_DSN: 'http://key@o1.ingest.sentry.io/2',
      }),
    ).toEqual(['VITE_SUPABASE_URL', 'VITE_API_URL', 'VITE_SENTRY_DSN']);
  });

  it('acepta http con hosts locales (E2E)', () => {
    expect(
      insecureUrlVariables({
        VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
        VITE_API_URL: 'http://localhost:3100',
      }),
    ).toEqual([]);
  });

  it('ignora Sentry si no hay DSN', () => {
    expect(insecureUrlVariables({ ...prod, VITE_SENTRY_DSN: '' })).toEqual([]);
    expect(insecureUrlVariables({ ...prod, VITE_SENTRY_DSN: undefined })).toEqual([]);
  });
});
