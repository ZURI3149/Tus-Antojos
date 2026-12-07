import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { cancelOrdersByClientId } from './orders-cleanup';
import { cashierToken, createOrder, openAs, productId, warmUpOrdersRealtime } from './orders-api';

/**
 * SPEC-orders-realtime RT-04 a RT-07 y RT-09: caja y cocina en navegadores aparte, contra
 * Supabase local, cada criterio con su límite de tiempo. Los pedidos se crean por la API con
 * el token del cajero (como la caja); la cocina los mueve con sus botones.
 */
const SIGNAL_MS = 2_000; // RT-04 (aparecer), RT-05, RT-06, RT-07
const LEAVE_MS = 5_000; // RT-04 (irse): Presence tarda en dar por perdida una pantalla
const POLL_MS = 15_000; // sondeo de respaldo: al volver la red, la cola debe recargarse antes

const created: string[] = [];

async function newOrder(): Promise<number> {
  const clientOrderId = randomUUID();
  created.push(clientOrderId);
  const { orderNumber } = await createOrder(
    await cashierToken(),
    await productId('Cono simple'),
    clientOrderId,
    'E2E-RT',
  );
  return orderNumber;
}

const status = (page: Page, name: string | RegExp) => page.getByRole('status', { name });

// Canal caliente antes de medir (ver warmUpOrdersRealtime).
test.beforeAll(async () => {
  test.setTimeout(60_000);
  await cancelOrdersByClientId(await warmUpOrdersRealtime());
});

test.afterEach(async () => {
  await cancelOrdersByClientId(created.splice(0));
});

test.describe('orders-realtime: caja y cocina conectadas', () => {
  test('RT-04: la caja ve aparecer y desaparecer la cocina; la cocina cuenta las cajas', async ({
    browser,
  }) => {
    const cashier = await openAs(browser, 'cajero', '/caja/pedidos');
    await expect(status(cashier, 'Sin pantalla de cocina')).toBeVisible();

    const kitchen = await openAs(browser, 'cocina', '/cocina');
    await expect(status(cashier, 'Cocina conectada')).toBeVisible({ timeout: SIGNAL_MS });
    await expect(status(kitchen, '1 caja conectada')).toBeVisible({ timeout: SIGNAL_MS });

    await kitchen.context().close();
    await expect(status(cashier, 'Sin pantalla de cocina')).toBeVisible({ timeout: LEAVE_MS });
    await cashier.context().close();
  });

  test('RT-05: "Apurar" resalta y anuncia el pedido en la cocina; luego espera 60 s', async ({
    browser,
  }) => {
    const [kitchen, cashier] = await Promise.all([
      openAs(browser, 'cocina', '/cocina'),
      openAs(browser, 'cajero', '/caja/pedidos'),
    ]);
    await expect(status(cashier, 'Cocina conectada')).toBeVisible({ timeout: SIGNAL_MS });
    const n = await newOrder();
    const cashierCard = cashier.getByTestId(`cashier-order-${n}`);
    const kitchenCard = kitchen.getByTestId(`kitchen-order-${n}`);
    await expect(kitchenCard).toBeVisible({ timeout: SIGNAL_MS });

    const rush = cashierCard.getByRole('button', { name: `Apurar pedido #${n}` });
    await rush.click();
    await expect(kitchenCard.getByText('¡Apurar!')).toBeVisible({ timeout: SIGNAL_MS });
    await expect(kitchen.getByRole('alert')).toHaveText(
      `¡Apurar! Pedido #${n}, lo pide Cajero de Prueba`,
    );
    await expect(rush).toBeDisabled();
    await expect(rush).toHaveAccessibleDescription(/podrás volver a apurar en 60 s/);

    // Ni en pedidos listos.
    await kitchenCard.getByRole('button', { name: 'Empezar preparación' }).click();
    await expect(kitchenCard.getByText('¡Apurar!')).toBeHidden();
    await kitchenCard.getByRole('button', { name: 'Listo para entrega' }).click();
    await expect(cashierCard.getByRole('button', { name: /Apurar/ })).toHaveCount(0, {
      timeout: SIGNAL_MS,
    });

    await Promise.all([kitchen.context().close(), cashier.context().close()]);
  });

  test('RT-06 y RT-07: "Llamar a caja" y "pedido listo" llegan a la caja mientras vende', async ({
    browser,
  }) => {
    const [kitchen, cashier] = await Promise.all([
      openAs(browser, 'cocina', '/cocina'),
      openAs(browser, 'cajero', '/caja'),
    ]);
    await expect(status(kitchen, '1 caja conectada')).toBeVisible({ timeout: SIGNAL_MS });
    const n = await newOrder();
    const kitchenCard = kitchen.getByTestId(`kitchen-order-${n}`);
    await expect(kitchenCard).toBeVisible({ timeout: SIGNAL_MS });

    await kitchenCard.getByRole('button', { name: 'Llamar a caja' }).click();
    await kitchenCard.getByRole('button', { name: 'Consulta sobre el pedido' }).click();
    const call = cashier.getByText(`Cocina: Pedido #${n} — Consulta sobre el pedido`);
    await expect(call).toBeVisible({ timeout: SIGNAL_MS });

    await kitchenCard.getByRole('button', { name: 'Empezar preparación' }).click();
    await kitchenCard.getByRole('button', { name: 'Listo para entrega' }).click();
    const ready = cashier.getByText(`Pedido #${n} listo para entregar`);
    await expect(ready).toBeVisible({ timeout: SIGNAL_MS });

    // Los avisos quedan hasta cerrarlos y llevan a la lista de pedidos.
    await cashier.waitForTimeout(6_000);
    await expect(call).toBeVisible();
    await expect(ready).toBeVisible();
    await cashier
      .locator('[data-sonner-toast]', { hasText: `Pedido #${n} listo para entregar` })
      .getByRole('button', { name: 'Ver pedidos' })
      .click();
    await expect(cashier).toHaveURL(/\/caja\/pedidos$/);
    await expect(cashier.getByTestId(`cashier-order-${n}`)).toBeVisible();

    await Promise.all([kitchen.context().close(), cashier.context().close()]);
  });

  test('RT-09: sin red lo indica y desactiva "Apurar"; al volver recarga la cola sola', async ({
    browser,
  }) => {
    const [kitchen, cashier] = await Promise.all([
      openAs(browser, 'cocina', '/cocina'),
      openAs(browser, 'cajero', '/caja/pedidos'),
    ]);
    const first = await newOrder();
    const rushFirst = cashier
      .getByTestId(`cashier-order-${first}`)
      .getByRole('button', { name: `Apurar pedido #${first}` });
    await expect(rushFirst).toBeEnabled({ timeout: SIGNAL_MS });

    await cashier.context().setOffline(true);
    await expect(status(cashier, 'Tiempo real: sin conexión')).toBeVisible();
    await expect(rushFirst).toBeDisabled();
    await expect(rushFirst).toHaveAccessibleDescription('Sin conexión en tiempo real');

    // Un pedido creado durante el corte aparece al volver, sin esperar el sondeo.
    const during = await newOrder();
    await expect(kitchen.getByTestId(`kitchen-order-${during}`)).toBeVisible({
      timeout: SIGNAL_MS,
    });
    await cashier.context().setOffline(false);
    const back = Date.now();
    await expect(status(cashier, 'Tiempo real: conectado')).toBeVisible({ timeout: POLL_MS });
    await expect(cashier.getByTestId(`cashier-order-${during}`)).toBeVisible({
      timeout: POLL_MS,
    });
    const elapsed = Date.now() - back;
    test.info().annotations.push({ type: 'RT-09', description: `recarga en ${elapsed} ms` });
    expect(elapsed).toBeLessThan(5_000);
    await expect(rushFirst).toBeEnabled();

    await Promise.all([kitchen.context().close(), cashier.context().close()]);
  });
});
