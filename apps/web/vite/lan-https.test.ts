import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProxyOptions } from 'vite';
import { describe, expect, it } from 'vitest';
import { API_PREFIX, CERTS_DIR, SUPABASE_PREFIX, lanHttps } from './lan-https';

// SPEC-tls TL-D6: `pnpm dev:https` sirve la web por https y hace de proxy de la API y Supabase.
describe('lanHttps', () => {
  const config = lanHttps({
    apiTarget: 'http://localhost:3000',
    supabaseTarget: 'http://127.0.0.1:54321',
  });
  const proxy = config.server.proxy as Record<string, ProxyOptions>;

  it('escucha en la red local y usa mkcert', () => {
    expect(config.server.host).toBe(true);
    expect(config.preview.host).toBe(true);
    expect(config.plugins.map((p) => p.name)).toEqual(['vite:plugin:mkcert']);
  });

  it('guarda los certificados en certs/ en la raíz del repo (ignorado por git)', () => {
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
    expect(CERTS_DIR).toBe(resolve(repoRoot, 'certs'));
    expect(existsSync(resolve(repoRoot, 'pnpm-workspace.yaml'))).toBe(true);
  });

  it('/api va a la API sin el prefijo', () => {
    const api = proxy[`${API_PREFIX}/`]!;
    expect(api.target).toBe('http://localhost:3000');
    expect(api.rewrite!('/api/orders?estado=listo')).toBe('/orders?estado=listo');
  });

  it('/supabase va a Supabase sin el prefijo, con WebSocket para Realtime', () => {
    const supabase = proxy[`${SUPABASE_PREFIX}/`]!;
    expect(supabase.target).toBe('http://127.0.0.1:54321');
    expect(supabase.ws).toBe(true);
    expect(supabase.rewrite!('/supabase/realtime/v1/websocket')).toBe('/realtime/v1/websocket');
  });

  it('solo intercepta las rutas bajo el prefijo con barra (no /apix ni /supabase-algo)', () => {
    expect(Object.keys(proxy)).toEqual(['/api/', '/supabase/']);
  });

  it('vite preview usa el mismo proxy (para probar el service worker)', () => {
    expect(config.preview.proxy).toBe(config.server.proxy);
  });
});
