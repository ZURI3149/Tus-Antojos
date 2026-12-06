import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PluginOption, ProxyOptions } from 'vite';
import mkcert from 'vite-plugin-mkcert';

/** Rutas del proxy: la web, la API y Supabase quedan en el mismo origen https. */
export const API_PREFIX = '/api';
export const SUPABASE_PREFIX = '/supabase';

/**
 * Certificado, clave y CA de mkcert (incluida la clave privada de la CA). En la raíz del repo,
 * ignorado por git: nunca se versiona (SPEC-tls §7).
 */
export const CERTS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../certs');

function stripPrefix(prefix: string) {
  return (path: string) => path.slice(prefix.length) || '/';
}

/**
 * `pnpm dev:https` (modo `https`, SPEC-tls TL-D6): sirve la web por https en la red local para
 * probarla desde una tablet o un celular, y hace de proxy de la API y de Supabase (Realtime por
 * WebSocket incluido). Un solo certificado y sin contenido mixto; la API y Supabase siguen en
 * http local. `vite preview` usa lo mismo para probar el service worker.
 */
export function lanHttps(targets: { apiTarget: string; supabaseTarget: string }) {
  const proxy: Record<string, ProxyOptions> = {
    [`${API_PREFIX}/`]: {
      target: targets.apiTarget,
      changeOrigin: true,
      rewrite: stripPrefix(API_PREFIX),
    },
    [`${SUPABASE_PREFIX}/`]: {
      target: targets.supabaseTarget,
      changeOrigin: true,
      ws: true,
      rewrite: stripPrefix(SUPABASE_PREFIX),
    },
  };
  const plugins = [mkcert({ savePath: CERTS_DIR }) as PluginOption & { name: string }];
  return {
    plugins,
    server: { host: true, proxy },
    preview: { host: true, proxy },
  };
}
