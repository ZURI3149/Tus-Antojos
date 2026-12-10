import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toBoliviaDate } from '@/features/pos/format';
import { createFakeApi } from '@/test/fake-api';
import { createFakeAuth, TEST_USERS } from '@/test/fake-auth';
import { createFakePayments } from '@/test/fake-payments';
import { renderApp } from '@/test/render-app';
import { inMain } from '@/test/in-main';

function setup() {
  const payments = createFakePayments();
  const api = createFakeApi(undefined, undefined, undefined, undefined, undefined, payments);
  // Un turno cerrado hoy por el admin con Bs 5 de faltante. Se cierra "ahora": restar horas
  // al cierre lo deja en el día anterior cuando la prueba corre poco después de medianoche.
  const closed = payments.openFor(
    TEST_USERS.cocina.id,
    5_000,
    '',
    new Date(Date.now() - 5 * 3_600_000).toISOString(),
  );
  Object.assign(closed, {
    cashierName: 'Cajera Tarde',
    closedAt: new Date().toISOString(),
    closedBy: TEST_USERS.admin.id,
    countedCashCents: 4_500,
    expectedCashCents: 5_000,
    differenceCents: -500,
    closingNote: 'Faltó cambio',
    summary: {
      efectivo: { count: 0, totalCents: 0 },
      qr: { count: 0, totalCents: 0 },
      anulados: { count: 0, totalCents: 0 },
      postClose: { count: 0, totalCents: 0 },
      shortfallCents: 0,
    },
  });
  // Una venta offline sin turno hoy.
  const seed = api.orders.data[0]!;
  api.orders.data.push({
    ...structuredClone(seed),
    id: crypto.randomUUID(),
    clientOrderId: crypto.randomUUID(),
    orderNumber: 99,
    businessDate: toBoliviaDate(),
    createdOfflineAt: new Date().toISOString(),
    payment: {
      method: 'efectivo',
      amountCents: seed.totalCents,
      cashReceivedCents: seed.totalCents,
      changeCents: 0,
      shortfallCents: 0,
      qrReference: null,
      cashSessionId: null,
    },
  });
  return { api, payments, closed };
}

function open(path = '/admin/turnos', s = setup()) {
  const result = renderApp(path, createFakeAuth({ session: 'admin' }), s.api);
  return { ...result, ...s, user: userEvent.setup() };
}

const rowOf = (name: string) =>
  within(screen.getByRole('region', { name: 'Turnos' }))
    .getByText(name)
    .closest('tr')!;

describe('AdminSessionsPage', () => {
  // 00:06 en Bolivia (UTC-4): el turno se abrió el día anterior y se cerró hoy.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-07T04:06:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('lista los turnos abiertos y los cerrados hoy, con la diferencia y quién cerró', async () => {
    open();
    await screen.findByRole('region', { name: 'Turnos' });

    const cajero = rowOf('Cajero de Prueba');
    expect(within(cajero).getByText('Abierto')).toBeVisible();
    expect(within(cajero).getByText('Bs 100,00')).toBeVisible(); // esperado en vivo

    const tarde = rowOf('Cajera Tarde');
    expect(within(tarde).getByText(/Cerrado .* por Admin de Prueba/)).toBeVisible();
    const diff = within(tarde).getByText('-Bs 5,00');
    expect(diff).toHaveClass('text-destructive');
  });

  it('lista aparte las ventas sin turno del día', async () => {
    open();
    const section = await screen.findByRole('region', { name: 'Ventas sin turno' });
    expect(await within(section).findByText('#99')).toBeVisible();
  });

  it('otro día solo muestra los turnos abiertos', async () => {
    open();
    await screen.findByText('Cajera Tarde');
    fireEvent.change(screen.getByLabelText('Día'), { target: { value: '2020-01-01' } });
    await waitFor(() => expect(rowOf('Cajero de Prueba')).toBeVisible());
    expect(screen.queryByText('Cajera Tarde')).not.toBeInTheDocument();
  });
});

describe('SessionDetailPage', () => {
  it('el admin cierra el turno abierto de un cajero y queda como quien lo cerró', async () => {
    const s = setup();
    const session = s.payments.openOf(TEST_USERS.cajero.id)!;
    s.payments.actAs(TEST_USERS.admin.id);
    const { user } = open(`/admin/turnos/${session.id}`, s);

    expect(await screen.findByText('Totales en vivo')).toBeVisible();
    const submit = screen.getByRole('button', { name: 'Cerrar turno' });
    await user.type(screen.getByLabelText('Efectivo contado (Bs)'), '100');
    expect(submit).toBeDisabled(); // el motivo es obligatorio
    await user.type(screen.getByLabelText('Motivo del cierre'), 'Olvidó cerrar');
    await user.click(submit);

    expect(await screen.findByText('Cerrado por Admin de Prueba.')).toBeVisible();
    expect(session.closedBy).toBe(TEST_USERS.admin.id);
    expect(screen.queryByRole('button', { name: 'Cerrar turno' })).not.toBeInTheDocument();
  });

  it('muestra los pedidos del turno con su pago', async () => {
    const s = setup();
    const session = s.payments.openOf(TEST_USERS.cajero.id)!;
    const seed = s.api.orders.data[1]!;
    s.api.orders.data.push({
      ...structuredClone(seed),
      id: crypto.randomUUID(),
      orderNumber: 77,
      payment: {
        method: 'qr',
        amountCents: seed.totalCents,
        cashReceivedCents: null,
        changeCents: null,
        shortfallCents: 0,
        qrReference: 'BNB-4242',
        cashSessionId: session.id,
      },
    });
    open(`/admin/turnos/${session.id}`, s);
    const orders = await screen.findByRole('region', { name: 'Pedidos del turno' });
    expect(await within(orders).findByText('#77')).toBeVisible();
    expect(within(orders).getByText(/QR · BNB-4242/)).toBeVisible();
  });

  it('el panel de admin enlaza a los turnos', async () => {
    renderApp('/admin', createFakeAuth({ session: 'admin' }));
    expect(await inMain.findByRole('link', { name: /Turnos de caja/ })).toHaveAttribute(
      'href',
      '/admin/turnos',
    );
  });
});
