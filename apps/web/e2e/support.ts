import { expect, type BrowserContext, type Page } from '@playwright/test';

export const SEED_PASSWORD = 'TusAntojos-local-2026';

export const SEED_USERS = {
  cajero: {
    email: 'cajero@tusantojos.test',
    name: 'Cajero de Prueba',
    home: '/caja',
    heading: 'Caja',
    label: 'Cajero',
  },
  cocina: {
    email: 'cocina@tusantojos.test',
    name: 'Cocina de Prueba',
    home: '/cocina',
    heading: 'Cocina',
    label: 'Cocina',
  },
  admin: {
    email: 'admin@tusantojos.test',
    name: 'Admin de Prueba',
    home: '/admin',
    heading: 'Administración',
    label: 'Administrador',
  },
} as const;

export async function login(page: Page, email: string, password = SEED_PASSWORD): Promise<void> {
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

export async function expectOnLogin(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
}

/** Inicia sesión con un usuario del seed y espera a que llegue a su pantalla. */
export async function loginAs(page: Page, role: keyof typeof SEED_USERS): Promise<void> {
  await page.goto('/login');
  await login(page, SEED_USERS[role].email);
  await expect(page).toHaveURL(new RegExp(`${SEED_USERS[role].home}$`));
}

export interface Violation {
  directive: string;
  blockedURI: string;
  page: string;
}

/**
 * Registra cada `securitypolicyviolation` del contexto y los mensajes de CSP de la consola.
 * Usa un binding para que la lista sobreviva a las navegaciones.
 */
export async function watchCsp(context: BrowserContext): Promise<Violation[]> {
  const violations: Violation[] = [];
  await context.exposeBinding('__reportCspViolation', (_source, violation: Violation) => {
    violations.push(violation);
  });
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      (window as unknown as { __reportCspViolation: (v: Violation) => void }).__reportCspViolation({
        directive: event.effectiveDirective,
        blockedURI: event.blockedURI,
        page: location.pathname,
      });
    });
  });
  context.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy/i.test(message.text())) {
      violations.push({ directive: 'console', blockedURI: message.text(), page: '' });
    }
  });
  return violations;
}

/**
 * Espera a que la pantalla escuche el canal `pedidos` de Realtime: el indicador de la franja
 * superior dice "Tiempo real: conectado" (SPEC-orders-realtime RT-D7). `networkidle` no mira
 * el WebSocket.
 */
export async function expectRealtimeConnected(page: Page): Promise<void> {
  await expect(page.getByRole('status', { name: 'Tiempo real: conectado' })).toBeVisible({
    timeout: 15_000,
  });
}

/** Enlace del menú lateral: por ahí se llega a cada sección (el panel ya no tiene tarjetas). */
export function navLink(page: Page, name: string) {
  return page
    .getByRole('navigation', { name: 'Principal' })
    .getByRole('link', { name, exact: true });
}
