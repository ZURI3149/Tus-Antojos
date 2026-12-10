import { expect, test, type Page } from '@playwright/test';
import { cancelOrdersByClientId, serviceClient } from './orders-cleanup';
import { login, SEED_PASSWORD } from './support';

/**
 * CE-10 / PA8: abrir turno → 2 ventas en efectivo y 1 QR → anular 1 → cerrar contando
 * el efectivo → esperado, contado y diferencia correctos → resumen impreso.
 *
 * Usa un cajero propio para no cerrar el turno del cajero del seed, del que dependen
 * las demás E2E. No es `e2e-…` ni se borra: sus turnos y pagos no se pueden borrar
 * (append-only), así que se crea una vez y la prueba deja sus turnos cerrados y sus
 * pedidos anulados.
 */
const CASHIER = { email: 'turnos-e2e@tusantojos.test', name: 'Cajero de Turnos E2E' };

async function ensureCashier(): Promise<string> {
  const admin = serviceClient();
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  const existing = data.users.find((u) => u.email === CASHIER.email);
  if (existing) return existing.id;
  const created = await admin.auth.admin.createUser({
    email: CASHIER.email,
    password: SEED_PASSWORD,
    email_confirm: true,
    app_metadata: { role: 'cajero' },
    user_metadata: { full_name: CASHIER.name },
  });
  if (created.error) throw created.error;
  return created.data.user.id;
}

/** Cierra un turno que haya quedado abierto (una corrida anterior que se cortó). */
async function closeLeftoverSession(cashierId: string): Promise<void> {
  const admin = serviceClient();
  const { data } = await admin
    .from('cash_sessions')
    .select('id')
    .eq('cashier_id', cashierId)
    .is('closed_at', null);
  for (const { id } of data ?? []) {
    const { data: totals } = await admin
      .from('cash_session_totals')
      .select('expected_cash_cents')
      .eq('cash_session_id', id)
      .single();
    await admin.rpc('close_cash_session', {
      p_session_id: id,
      p_counted_cash_cents: totals?.expected_cash_cents ?? 0,
      p_note: 'Limpieza de una E2E cortada',
      p_closed_by: cashierId,
    });
  }
}

async function cancelPendingOrders(cashierId: string): Promise<void> {
  const { data } = await serviceClient()
    .from('orders')
    .select('client_order_id')
    .eq('cashier_id', cashierId)
    .in('status', ['pendiente', 'en_preparacion']);
  await cancelOrdersByClientId((data ?? []).map((o) => o.client_order_id));
}

function printed(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    (
      (window as unknown as { __tusAntojosPrints?: { text: string[] }[] }).__tusAntojosPrints ?? []
    ).map((p) => p.text.join('\n')),
  );
}

/** "Bs 1.234,50" → 123450 */
function cents(text: string): number {
  const m = text.match(/(-?)Bs ([\d.]+),(\d{2})/);
  if (!m) throw new Error(`Sin monto en: ${text}`);
  return (m[1] ? -1 : 1) * Number(m[2]!.replaceAll('.', '') + m[3]);
}

const money = (c: number) =>
  `${c < 0 ? '-' : ''}Bs ${new Intl.NumberFormat('es-BO', { minimumFractionDigits: 2 })
    .format(Math.abs(c) / 100)
    .replace(/\s/g, '')}`;

/** Vende un producto y devuelve el número del pedido y su total (del ticket impreso). */
async function sell(
  page: Page,
  product: string,
  pay: { cashBs: number } | { qrReference: string },
): Promise<{ number: number; totalCents: number }> {
  const before = (await printed(page)).length;
  await page.getByRole('button', { name: new RegExp(`Agregar ${product} al pedido`, 'i') }).click();
  await page
    .getByLabel('Carrito de pedido actual')
    .getByRole('button', { name: /Cobrar/i })
    .click();
  const dialog = page.getByRole('dialog');
  if ('cashBs' in pay) {
    await dialog.getByRole('button', { name: `Bs ${pay.cashBs}`, exact: true }).click();
    await dialog.getByRole('button', { name: 'Confirmar y Entregar' }).click();
  } else {
    await dialog.getByRole('radio', { name: /Pago QR/ }).click();
    await dialog.getByLabel('Referencia').fill(pay.qrReference);
    await dialog.getByRole('button', { name: 'Confirmar Pago QR' }).click();
  }
  await expect.poll(async () => (await printed(page)).length).toBe(before + 1);
  const ticket = (await printed(page))[before]!;
  return {
    number: Number(ticket.match(/PEDIDO #(\d+)/)![1]),
    totalCents: cents(ticket.match(/TOTAL\s+(Bs [\d.,]+)/)![1]!),
  };
}

test.describe('turno de caja (CE-10)', () => {
  let cashierId: string;

  test.beforeAll(async () => {
    cashierId = await ensureCashier();
    await closeLeftoverSession(cashierId);
  });

  test.afterAll(async () => {
    await cancelPendingOrders(cashierId);
    await closeLeftoverSession(cashierId);
  });

  test('abrir, vender en efectivo y QR, anular, cerrar con diferencia e imprimir', async ({
    page,
  }) => {
    // Sin turno, la caja lleva a abrirlo (PA-01).
    await page.goto('/login');
    await login(page, CASHIER.email);
    await expect(page).toHaveURL(/\/caja\/turno$/);

    // Impresora simulada en esta caja.
    await page.getByRole('main').getByRole('link', { name: 'Impresora' }).click();
    await page.getByRole('radio', { name: /Impresora simulada/ }).check();
    await page.getByRole('button', { name: 'Guardar configuración' }).click();

    // Abrir con Bs 100.
    await page.getByRole('main').getByRole('link', { name: 'Turno' }).click();
    await page.getByRole('button', { name: 'Bs 100', exact: true }).click();
    await page.getByRole('button', { name: 'Abrir turno' }).click();
    await expect(page.getByText('Turno en curso')).toBeVisible();

    // Ventas: dos en efectivo y una QR.
    await page.getByRole('main').getByRole('link', { name: 'Nueva venta' }).click();
    const cash1 = await sell(page, 'Cono simple', { cashBs: 50 });
    const cash2 = await sell(page, 'Cono de frutilla', { cashBs: 50 });
    const qr = await sell(page, 'Copa de chocolate', { qrReference: 'E2E-REF-0001' });
    expect((await printed(page)).at(-1)).toMatch(/Ref\. QR\s+E2E-REF-0001/);

    // Anular la segunda venta en efectivo.
    await page.getByRole('main').getByRole('link', { name: 'Pedidos del día' }).click();
    await page
      .getByRole('button', { name: `Reimprimir pedido #${cash2.number}` })
      .locator('xpath=..')
      .getByRole('button', { name: 'Anular pedido' })
      .click();
    await page.getByLabel(/Motivo de anulación/).fill('Prueba E2E del turno');
    await page.getByRole('button', { name: 'Confirmar anulación' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // Arqueo: esperado = 100 + efectivo no anulado. Se cuentan Bs 5 menos.
    const expected = 10_000 + cash1.totalCents;
    await page.getByRole('main').getByRole('link', { name: 'Turno' }).click();
    const live = page.locator('[data-slot="card"]', { hasText: 'Turno en curso' });
    await expect(live.getByText('Efectivo esperado en caja').locator('..')).toContainText(
      money(expected),
    );
    await expect(live.getByText('Ventas QR (1)').locator('..')).toContainText(money(qr.totalCents));
    await expect(live.getByText('Anulados (1)').locator('..')).toContainText(
      money(cash2.totalCents),
    );

    const counted = expected - 500;
    await page.getByLabel('Efectivo contado (Bs)').fill(money(counted).replace('Bs ', ''));
    const arqueo = page.getByLabel('Arqueo');
    await expect(arqueo.getByText('Diferencia').locator('..')).toContainText('-Bs 5,00');
    await page.getByLabel(/Nota \(obligatoria/).fill('Faltaron Bs 5 de cambio');
    const before = (await printed(page)).length;
    await page.getByRole('button', { name: 'Cerrar turno' }).click();

    const summary = page.getByLabel('Resumen del cierre');
    await expect(summary.getByText('Esperado').locator('..')).toContainText(money(expected));
    await expect(summary.getByText('Contado').locator('..')).toContainText(money(counted));
    await expect(summary.getByText('Diferencia').locator('..')).toContainText('-Bs 5,00');

    // Resumen impreso.
    await expect.poll(async () => (await printed(page)).length).toBe(before + 1);
    const closing = (await printed(page))[before]!;
    expect(closing).toContain('CIERRE DE CAJA');
    expect(closing).toMatch(new RegExp(`Esperado en efectivo\\s+${money(expected)}`));
    expect(closing).toMatch(/DIFERENCIA\s+-Bs 5,00/);
    expect(closing).toContain('Nota: Faltaron Bs 5 de cambio');
  });
});
