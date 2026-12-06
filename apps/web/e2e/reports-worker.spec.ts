import { readFile } from 'node:fs/promises';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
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

/**
 * RW-07: con 150 000 líneas (Supabase simulado con rutas de Playwright, 151 páginas de 1000),
 * el hilo principal no tiene tareas largas de más de 100 ms y se puede cambiar de pestaña
 * mientras exporta. El control con el worker desactivado debe registrar tareas largas: si no,
 * la prueba no estaría midiendo nada.
 *
 * La CPU va 4 veces más lenta durante la exportación (una tablet de gama baja, como la de la
 * caja). En una PC rápida, sin limitarla, el control sin worker se queda en ~55 ms porque el
 * trabajo ya va por páginas; así no demostraba nada.
 */
test.describe('RW-07: la página no se congela con 150 000 líneas', () => {
  // El service worker no participa aquí y así las rutas ven todas las peticiones.
  test.use({ serviceWorkers: 'block' });
  test.describe.configure({ mode: 'serial' });

  const TOTAL = 150_000;
  const LONG_TASK_MS = 100;
  const CPU_SLOWDOWN = 4;

  /** Línea `i` de la simulación, como la devolvería `report_order_lines`. */
  function line(i: number) {
    const order = Math.floor(i / 3);
    return {
      business_date: '2026-12-01',
      order_id: `00000000-0000-4000-8000-${String(order).padStart(12, '0')}`,
      order_number: order + 1,
      created_at: '2026-12-01T14:05:00+00:00',
      status: order % 20 === 19 ? 'anulado' : 'entregado',
      cancel_reason: order % 20 === 19 ? 'Cliente se arrepintió' : null,
      payment_method: order % 3 === 0 ? 'qr' : 'efectivo',
      cashier_name: 'Cajero de prueba',
      created_offline: order % 7 === 0,
      line_no: (i % 3) + 1,
      product_name: `Producto ${i}`,
      quantity: 2,
      unit_price_cents: 1250,
      unit_discount_cents: 0,
      promotion_name: null,
      line_total_cents: 2500,
      order_total_cents: 7500,
    };
  }

  async function simulateSupabase(context: BrowserContext) {
    await context.route(/\/rest\/v1\/rpc\/report_order_lines_count$/, (route) =>
      route.fulfill({ json: TOTAL }),
    );
    await context.route(/\/rest\/v1\/rpc\/report_order_lines$/, (route) => {
      const body = route.request().postDataJSON() as {
        p_after_order_id: string | null;
        p_after_line_no: number | null;
        p_limit: number;
      };
      const start = body.p_after_order_id
        ? Number(body.p_after_order_id.slice(-12)) * 3 + body.p_after_line_no!
        : 0;
      const end = Math.min(TOTAL, start + body.p_limit);
      return route.fulfill({
        json: Array.from({ length: end - start }, (_, k) => line(start + k)),
      });
    });
  }

  /** Registra la duración de cada tarea larga desde que carga la página. */
  async function watchLongTasks(context: BrowserContext) {
    await context.addInitScript(() => {
      const w = window as unknown as { __longTasks: number[] };
      w.__longTasks = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) w.__longTasks.push(entry.duration);
      }).observe({ type: 'longtask', buffered: true });
    });
  }

  async function exportAndSwitchTabs(page: Page, context: BrowserContext) {
    await simulateSupabase(context);
    await watchLongTasks(context);
    await loginAs(page, 'admin');
    await page.goto('/admin/reportes');
    await expect(page.getByRole('button', { name: 'Exportar CSV: Ventas por día' })).toBeVisible();
    // Solo cuentan las tareas de la exportación, no las de cargar la página.
    await page.evaluate(() => {
      (window as unknown as { __longTasks: number[] }).__longTasks = [];
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });

    const download = page.waitForEvent('download', { timeout: 120_000 });
    await page.getByRole('button', { name: 'Exportar detalle (CSV)' }).click();
    const bar = page.getByRole('progressbar', { name: 'Avance de la exportación' });
    await expect(bar).toHaveAttribute('aria-valuemax', String(TOTAL));

    // Mientras exporta se puede cambiar de pestaña y volver.
    let switchedDuringExport = false;
    for (const tab of ['Caja', 'Insumos', 'Ventas']) {
      await page.getByRole('tab', { name: tab }).click();
      await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
      if (await bar.isVisible()) switchedDuringExport = true;
    }

    const file = await download;
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const longTasks = await page.evaluate(
      () => (window as unknown as { __longTasks: number[] }).__longTasks,
    );
    return { file, longTasks, switchedDuringExport };
  }

  test('con el worker: ninguna tarea larga de más de 100 ms', async ({ page, context }) => {
    test.setTimeout(180_000);
    const workers: string[] = [];
    page.on('worker', (worker) => workers.push(worker.url()));

    const { file, longTasks, switchedDuringExport } = await exportAndSwitchTabs(page, context);
    console.info(
      `RW-07 con worker: ${longTasks.length} tareas largas, máx. ${Math.max(0, ...longTasks).toFixed(0)} ms`,
    );

    expect(workers.some((url) => /\/assets\/reports\.worker-[\w-]+\.js$/.test(url))).toBe(true);
    expect(switchedDuringExport).toBe(true);
    expect(longTasks.filter((d) => d > LONG_TASK_MS)).toEqual([]);

    // El archivo está completo: encabezado, 150 000 líneas y la última es la esperada.
    const csv = (await readFile((await file.path())!)).toString('utf8', 3);
    const rows = csv.split('\r\n');
    expect(rows.at(-1)).toBe('');
    expect(rows).toHaveLength(1 + TOTAL + 1);
    expect(rows[1]).toMatch(
      /^2026-12-01;1;10:05;Entregado;;QR;Cajero de prueba;Sí;Producto 0;2;12,50;0,00;;25,00;75,00$/,
    );
    expect(rows.at(-2)).toContain(`;Producto ${TOTAL - 1};`);
  });

  test('control sin worker: sí hay tareas largas (la prueba mide algo)', async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    await context.addInitScript(() => {
      (window as unknown as Record<string, boolean>).__TUS_ANTOJOS_NO_REPORTS_WORKER__ = true;
    });
    const workers: string[] = [];
    page.on('worker', (worker) => workers.push(worker.url()));

    const { longTasks } = await exportAndSwitchTabs(page, context);
    console.info(
      `RW-07 sin worker: ${longTasks.length} tareas largas, máx. ${Math.max(0, ...longTasks).toFixed(0)} ms`,
    );

    expect(workers.filter((url) => url.includes('reports.worker'))).toEqual([]);
    expect(longTasks.some((d) => d > LONG_TASK_MS)).toBe(true);
  });
});
