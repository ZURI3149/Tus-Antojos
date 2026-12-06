/**
 * Hosts que no salen de la máquina: con ellos se acepta http (E2E, `docker compose`, desarrollo).
 * `host.docker.internal` es el host visto desde un contenedor. `URL.hostname` da `[::1]` con
 * corchetes.
 */
export const LOCAL_HOSTS: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
  '[::1]',
  'host.docker.internal',
]);

/**
 * `true` si la URL es https, o http con un host local (SPEC-tls TL-D1). La usan la API (en
 * producción), la web y el build de Vite para rechazar una configuración que mande datos sin
 * cifrar. Lo que no es una URL válida, o usa otro esquema, es `false`.
 */
export function isSecureUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol === 'https:') return true;
  return url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
}
