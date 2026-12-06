import { isSecureUrl } from '@tus-antojos/shared';

/** URLs públicas de la web que deben ir por https (SPEC-tls TL-D1). Sentry solo si hay DSN. */
const URL_VARIABLES = ['VITE_SUPABASE_URL', 'VITE_API_URL', 'VITE_SENTRY_DSN'] as const;

/**
 * Nombres de las variables con una URL que no es https ni http con un host local. La usan el
 * build (`vite/csp-plugin.ts`, falla el despliegue) y `parseWebEnv` en producción.
 */
export function insecureUrlVariables(source: Record<string, unknown>): string[] {
  return URL_VARIABLES.filter((name) => {
    const value = source[name];
    if (value === undefined || value === '') return false;
    return !isSecureUrl(String(value));
  });
}
