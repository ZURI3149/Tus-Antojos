import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { createFakeAuth } from '@/test/fake-auth';
import { renderApp } from '@/test/render-app';

afterEach(() => localStorage.clear());

describe('menú lateral', () => {
  it('el admin ve los grupos Principal, Operaciones y Gestión con sus accesos', async () => {
    renderApp('/admin', createFakeAuth({ session: 'admin' }));
    const nav = await screen.findByRole('navigation', { name: 'Principal' });
    const groups = within(nav).getAllByRole('list');
    expect(groups.map((g) => g.getAttribute('aria-labelledby'))).toHaveLength(3);
    expect(within(nav).getByRole('list', { name: 'Gestión' })).toHaveTextContent('Reportes');
    expect(within(nav).getByRole('link', { name: 'Administración' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('el cajero solo ve las pantallas de caja', async () => {
    renderApp('/caja/pedidos', createFakeAuth({ session: 'cajero' }));
    const nav = await screen.findByRole('navigation', { name: 'Principal' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/caja',
      '/caja/pedidos',
      '/caja/turno',
      '/caja/impresora',
    ]);
    expect(within(nav).getByRole('link', { name: 'Pedidos del día' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('contraer el menú se recuerda en el dispositivo', async () => {
    const user = userEvent.setup();
    renderApp('/admin', createFakeAuth({ session: 'admin' }));
    const toggle = await screen.findByRole('button', { name: /menú lateral/ });
    const startedExpanded = toggle.getAttribute('aria-expanded') === 'true';
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', String(!startedExpanded));
    cleanup();

    renderApp('/admin', createFakeAuth({ session: 'admin' }));
    expect(await screen.findByRole('button', { name: /menú lateral/ })).toHaveAttribute(
      'aria-expanded',
      String(!startedExpanded),
    );
  });

  it('en celular el menú se abre en un cajón y se cierra al elegir una pantalla', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/admin', createFakeAuth({ session: 'admin' }));
    await user.click(await screen.findByRole('button', { name: 'Abrir menú' }));

    const drawer = screen.getByRole('dialog', { name: 'Menú' });
    expect(within(drawer).getByText('Admin de Prueba')).toBeVisible();
    await user.click(within(drawer).getByRole('link', { name: 'Inventario' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/inventario'));
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();
  });
});
