import {
  screen,
  waitFor,
  within,
  type ByRoleMatcher,
  type ByRoleOptions,
  type Matcher,
  type SelectorMatcherOptions,
} from '@testing-library/react';

/**
 * Busca dentro del contenido de la página (`<main>`), no en el menú lateral, que repite
 * varios enlaces. Reintenta como `findBy*`: mientras la app carga, `<main>` se reemplaza.
 */
export const inMain = {
  findByRole: (role: ByRoleMatcher, options?: ByRoleOptions) =>
    waitFor(() => within(screen.getByRole('main')).getByRole(role, options)),
  findByText: (text: Matcher, options?: SelectorMatcherOptions) =>
    waitFor(() => within(screen.getByRole('main')).getByText(text, options)),
};

/** Enlace del menú lateral (`<nav aria-label="Principal">`), que es por donde se llega a cada sección. */
export async function findNavLink(name: string | RegExp) {
  const nav = await screen.findByRole('navigation', { name: 'Principal' });
  return within(nav).getByRole('link', { name });
}
