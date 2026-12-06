import type { Plugin } from 'vite';
import { insecureUrlVariables } from '../src/lib/secure-env.ts';

/** Orígenes externos con los que habla la web (SPEC-tls TL-D4). */
export interface CspOrigins {
  api: string;
  supabase: string;
  /** WebSocket de Supabase Realtime: `wss://` con https, `ws://` con http (local). */
  realtime: string;
  /** Origen de ingesta de Sentry (host del DSN), si hay DSN. */
  sentry: string | undefined;
}

type EnvSource = Record<string, string | undefined>;

/** Sin ellas no hay CSP posible (y la app no arranca). */
const REQUIRED_ORIGINS = ['VITE_API_URL', 'VITE_SUPABASE_URL'] as const;

function originOf(env: EnvSource, name: string): URL {
  const value = env[name];
  try {
    if (!value) throw new Error('vacía');
    return new URL(value);
  } catch {
    throw new Error(`CSP: ${name} falta o no es una URL válida`);
  }
}

export function cspOrigins(env: EnvSource): CspOrigins {
  const api = originOf(env, 'VITE_API_URL');
  const supabase = originOf(env, 'VITE_SUPABASE_URL');
  const realtimeScheme = supabase.protocol === 'https:' ? 'wss:' : 'ws:';
  return {
    api: api.origin,
    supabase: supabase.origin,
    realtime: `${realtimeScheme}//${supabase.host}`,
    sentry: env.VITE_SENTRY_DSN ? originOf(env, 'VITE_SENTRY_DSN').origin : undefined,
  };
}

/**
 * Política de TL-D4. `style-src 'unsafe-inline'` por los estilos en línea de Radix y sonner;
 * `blob:` en imágenes por la vista previa de `resize-image`. `frame-ancestors` no vale en una
 * meta: lo cubre `X-Frame-Options: DENY` en `vercel.json`.
 */
export function buildCsp(origins: CspOrigins): string {
  const connect = ["'self'", origins.api, origins.supabase, origins.realtime, origins.sentry];
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${origins.supabase}`,
    `connect-src ${[...new Set(connect.filter(Boolean))].join(' ')}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

const CHARSET_META = /<meta charset="[^"]*"\s*\/?>/i;

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

/**
 * Inserta la meta CSP justo después de `<meta charset>`: antes de cualquier script o estilo (la
 * CSP de una meta solo rige lo que viene después) y sin alejar el charset de los primeros 1024
 * bytes. Sin charset, al inicio de `<head>`.
 */
export function injectCsp(html: string, origins: CspOrigins): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${escapeAttr(buildCsp(origins))}" />`;
  if (CHARSET_META.test(html)) return html.replace(CHARSET_META, (m) => `${m}\n    ${meta}`);
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => `${m}\n    ${meta}`);
  throw new Error('CSP: index.html no tiene <head>');
}

/**
 * Valida que las URLs usen https (TL-D1) e inserta la CSP en `index.html` solo al compilar: `vercel.json` no puede leer variables de
 * entorno, y en `vite dev` rompería el HMR (scripts en línea y WebSocket de Vite).
 */
export function cspPlugin(): Plugin {
  let origins: CspOrigins | undefined;
  return {
    name: 'tus-antojos:csp',
    apply: 'build',
    configResolved(config) {
      const env = config.env as EnvSource;
      // URLs https obligatorias (SPEC-tls TL-D1): falla el build de Vercel, no la app publicada.
      const insecure = insecureUrlVariables(env);
      if (insecure.length > 0) {
        throw new Error(`Build sin cifrar: ${insecure.join(', ')} debe usar https`);
      }
      // Sin estas URLs el build no sirve para usar la app (parseWebEnv la detiene al arrancar);
      // pasa en el CI, que solo comprueba que compila. Se compila sin CSP y se avisa.
      const missing = REQUIRED_ORIGINS.filter((name) => !env[name]);
      if (missing.length > 0) {
        config.logger.warn(
          `[csp] Build sin CSP: faltan ${missing.join(', ')}. Sirve para comprobar que compila, no para desplegar.`,
        );
        origins = undefined;
        return;
      }
      origins = cspOrigins(env);
    },
    transformIndexHtml(html) {
      return origins ? injectCsp(html, origins) : html;
    },
  };
}
