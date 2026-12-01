import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth } from '@/test/fake-auth';
import { renderApp } from '@/test/render-app';

describe('Importar conteo (CSV)', () => {
  it('lee el archivo, muestra los ajustes y los registra', async () => {
    const api = createFakeApi();
    renderApp('/admin/inventario', createFakeAuth({ session: 'admin' }), api);
    const user = userEvent.setup();

    await screen.findByText('Leche', { selector: 'a' });
    await user.click(screen.getByRole('button', { name: /Importar conteo/ }));

    const file = new File(['insumo;conteo\nLeche;1500\nAzúcar;500\nQueso;3\n'], 'conteo.csv', {
      type: 'text/csv',
    });
    await user.upload(screen.getByLabelText('Archivo CSV'), file);

    expect(await screen.findByText(/Línea 4: Insumo no encontrado/)).toBeVisible();
    const table = screen.getByRole('table', { name: 'Ajustes a registrar' });
    expect(within(table).getByText('Leche')).toBeVisible();
    expect(within(table).queryByText('Azúcar')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Registrar 1 ajustes' }));

    await waitFor(() =>
      expect(
        within(screen.getByText('Leche', { selector: 'a' }).closest('tr')!).getByText('1,5 L'),
      ).toBeVisible(),
    );
  });
});
