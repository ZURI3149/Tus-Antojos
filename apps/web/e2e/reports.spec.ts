import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { serviceClient } from './orders-cleanup';
import { loginAs } from './support';

/**
 * R9: el admin ve las ventas de hoy (las del seed y las que dejaron otras E2E), cambia
 * el rango, abre Caja e Inventario y descarga un CSV; el cajero no entra.
 * Lo esperado se calcula de la base en el momento, para no depender del orden de las E2E.
 */
const boliviaDate = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(d);

const money = (cents: number) =>
  `Bs ${new Intl.NumberFormat('es-BO', { minimumFractionDigits: 2 })
    .format(cents / 100)
    .replace(/\s/g, '')}`;

test('el admin consulta los reportes, cambia el rango y exporta CSV', async ({ page }) => {
  const today = boliviaDate(new Date());
  const yesterday = boliviaDate(new Date(Date.now() - 86_400_000));

  await loginAs(page, 'admin');
  await page
    .getByRole('main')
    .getByRole('link', { name: /^Reportes/ })
    .click();
  await expect(page).toHaveURL(/\/admin\/reportes$/);

  // Ventas de hoy: igual que los pedidos no anulados de hoy en la base.
  const { data: orders, error } = await serviceClient()
    .from('orders')
    .select('total_cents, status')
    .eq('business_date', today);
  expect(error).toBeNull();
  const sold = (orders ?? []).filter((o) => o.status !== 'anulado');
  const total = sold.reduce((acc, o) => acc + Number(o.total_cents), 0);
  expect(sold.length).toBeGreaterThan(0); // el seed vende hoy

  const byDay = page.getByRole('region', { name: 'Tabla: Ventas por día' });
  const todayRow = byDay.getByRole('row').nth(1);
  await expect(todayRow.getByRole('cell').nth(1)).toHaveText(String(sold.length));
  await expect(todayRow).toContainText(money(total));

  // CSV de las ventas de hoy.
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar CSV: Ventas por día' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`ventas-por-dia_${today}_${today}.csv`);
  const csv = await readFile((await file.path())!, 'utf8');
  expect(csv.startsWith('﻿Día;Pedidos;Subtotal (Bs);')).toBe(true);
  expect(csv).toContain(`${today};${sold.length};`);

  // Ayer, pestaña Caja: el turno cerrado ayer del seed, con su diferencia de -Bs 5,00.
  await page.getByRole('button', { name: 'Ayer' }).click();
  await expect(page).toHaveURL(new RegExp(`desde=${yesterday}&hasta=${yesterday}`));
  await page.getByRole('tab', { name: 'Caja' }).click();
  const closes = page.getByRole('region', { name: 'Tabla: Cierres de caja' });
  const seedClose = closes.getByRole('row').filter({ hasText: 'Cajero de Prueba' }).first();
  await expect(seedClose).toContainText('-Bs 5,00');
  await expect(page.getByRole('region', { name: 'Ventas sin turno' })).toBeVisible();

  // Inventario: foto actual con su valor total.
  await page.getByRole('tab', { name: 'Inventario' }).click();
  await expect(page).toHaveURL(/vista=inventario/);
  await expect(page.getByText('Valor del inventario', { exact: true }).first()).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Tabla: Valor del inventario' }).getByRole('row'),
  ).not.toHaveCount(0);
});

test('el cajero no entra a los reportes', async ({ page }) => {
  await loginAs(page, 'cajero');
  await page.goto('/admin/reportes');
  await expect(page).toHaveURL(/\/sin-acceso$/);
});
