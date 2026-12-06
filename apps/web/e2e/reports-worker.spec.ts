import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { serviceClient } from './orders-cleanup';
import { loginAs, watchCsp } from './support';

/**
 * SPEC-reports-worker: en el build de producción (proyecto `offline`, con CSP y service
 * worker), las exportaciones se arman en el worker de reportes y no violan la CSP.
 */

test('Exportar CSV usa el worker de reportes sin violar la CSP (RW-04, RW-08)', async ({
  page,
  context,
}) => {
  const violations = await watchCsp(context);
  const workers: string[] = [];
  page.on('worker', (worker) => workers.push(worker.url()));

  await loginAs(page, 'admin');
  await page.goto('/admin/reportes');
  const button = page.getByRole('button', { name: 'Exportar CSV: Ventas por día' });
  await expect(button).toBeEnabled();

  const download = page.waitForEvent('download');
  await button.click();
  const file = await download;

  expect(workers.some((url) => /\/assets\/reports\.worker-[\w-]+\.js$/.test(url))).toBe(true);
  expect(file.suggestedFilename()).toMatch(
    /^ventas-por-dia_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/,
  );
  const bytes = await readFile((await file.path())!);
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(bytes.toString('utf8', 3)).toMatch(/^Día;Pedidos;/);
  expect(violations).toEqual([]);
});

test('Exportar detalle trae una fila por línea de pedido de hoy, leída en el worker (RW-08)', async ({
  page,
  context,
}) => {
  const violations = await watchCsp(context);
  const workers: string[] = [];
  page.on('worker', (worker) => workers.push(worker.url()));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date());

  await loginAs(page, 'admin');
  await page.goto('/admin/reportes');
  await expect(page.getByRole('button', { name: 'Exportar CSV: Ventas por día' })).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar detalle (CSV)' }).click();
  const file = await download;
  await expect(page.getByText('Detalle exportado.')).toBeVisible();

  // Lo esperado se lee de la base en el momento (otras E2E pueden haber vendido hoy).
  const { data, error } = await serviceClient()
    .from('order_items')
    .select('order_id, orders!inner(business_date)')
    .eq('orders.business_date', today);
  expect(error).toBeNull();

  expect(file.suggestedFilename()).toBe(`detalle-de-pedidos_${today}_${today}.csv`);
  const csv = (await readFile((await file.path())!)).toString('utf8', 3);
  const rows = csv.split('\r\n').filter(Boolean);
  expect(rows[0]).toBe(
    'Fecha;Pedido;Hora;Estado;Motivo de anulación;Método de pago;Cajero;Venta offline;Producto;' +
      'Cantidad;Precio unitario (Bs);Descuento unitario (Bs);Promoción;Total de la línea (Bs);' +
      'Total del pedido (Bs)',
  );
  expect(rows).toHaveLength(1 + data!.length);
  expect(data!.length).toBeGreaterThan(0);
  for (const row of rows.slice(1)) expect(row.startsWith(`${today};`)).toBe(true);
  expect(workers.some((url) => /\/assets\/reports\.worker-[\w-]+\.js$/.test(url))).toBe(true);
  expect(violations).toEqual([]);
});
