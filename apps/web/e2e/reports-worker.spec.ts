import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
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
