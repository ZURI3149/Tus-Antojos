import { csvHeader, csvRows, toOrderLineReportRow } from '@tus-antojos/shared';
import { describe, expect, it, vi } from 'vitest';
import { fakeOrderLines, pageOf } from './order-lines.fixtures';
import {
  exportOrderLines,
  ORDER_LINE_COLUMNS,
  ORDER_LINES_PAGE_SIZE,
  type OrderLinesSource,
} from './order-lines';

const RANGE = { from: '2026-12-01', to: '2026-12-31' };
const text = async (blob: Blob) =>
  new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer());

function source(rows = fakeOrderLines(2_500)): OrderLinesSource & {
  fetchPage: ReturnType<typeof vi.fn>;
} {
  return {
    fetchCount: vi.fn(async () => rows.length),
    fetchPage: vi.fn(async (_range, after, limit: number) => pageOf(rows, after, limit)),
  };
}

/** El CSV de una vez, para comparar con el armado por páginas. */
function wholeCsv(rows = fakeOrderLines(2_500)): string {
  const lines = rows.map(toOrderLineReportRow);
  return (
    csvHeader(ORDER_LINE_COLUMNS.map((c) => c.header)) +
    csvRows(
      lines.map((l) => ORDER_LINE_COLUMNS.map((c) => c.value(l))),
      ORDER_LINE_COLUMNS.map((c) => c.format),
    )
  );
}

describe('exportOrderLines (RW-D5, RW-D7)', () => {
  it('recorre las páginas con el cursor y arma el mismo CSV que de una vez', async () => {
    const src = source();
    const blob = await exportOrderLines(RANGE, src);
    expect(await text(blob)).toBe(wholeCsv());
    expect(ORDER_LINES_PAGE_SIZE).toBe(1_000);
    // 1000 + 1000 + 500: la tercera página es incompleta y termina el recorrido.
    expect(src.fetchPage.mock.calls.map(([, after, limit]) => [after, limit])).toEqual([
      [null, 1_000],
      [{ orderId: expect.any(String), lineNo: 1 }, 1_000],
      [{ orderId: expect.any(String), lineNo: 2 }, 1_000],
    ]);
  });

  it('con un número exacto de páginas, pide una más que llega vacía', async () => {
    const rows = fakeOrderLines(2_000);
    const src = source(rows);
    expect(await text(await exportOrderLines(RANGE, src))).toBe(wholeCsv(rows));
    expect(src.fetchPage).toHaveBeenCalledTimes(3);
  });

  it('informa el avance de 0 a N de N', async () => {
    const onProgress = vi.fn();
    await exportOrderLines(RANGE, source(), { onProgress });
    expect(onProgress.mock.calls).toEqual([
      [0, 2_500],
      [1_000, 2_500],
      [2_000, 2_500],
      [2_500, 2_500],
    ]);
  });

  it('sin líneas deja solo el encabezado', async () => {
    const blob = await exportOrderLines(RANGE, source([]));
    expect(await text(blob)).toBe(wholeCsv([]));
  });

  it('cancelar a mitad no pide más páginas y rechaza con AbortError', async () => {
    const controller = new AbortController();
    const src = source();
    src.fetchPage.mockImplementationOnce(async (_r, after, limit) => {
      controller.abort();
      return pageOf(fakeOrderLines(2_500), after, limit);
    });
    await expect(exportOrderLines(RANGE, src, { signal: controller.signal })).rejects.toMatchObject(
      { name: 'AbortError' },
    );
    expect(src.fetchPage).toHaveBeenCalledOnce();
  });
});

describe('ORDER_LINE_COLUMNS (RW-D5, Q2)', () => {
  it('tiene las columnas aprobadas, en orden', () => {
    expect(ORDER_LINE_COLUMNS.map((c) => c.header)).toEqual([
      'Fecha',
      'Pedido',
      'Hora',
      'Estado',
      'Motivo de anulación',
      'Método de pago',
      'Cajero',
      'Venta offline',
      'Producto',
      'Cantidad',
      'Precio unitario (Bs)',
      'Descuento unitario (Bs)',
      'Promoción',
      'Total de la línea (Bs)',
      'Total del pedido (Bs)',
    ]);
  });

  it('escribe una línea anulada como la lee Excel en español', async () => {
    const [row] = fakeOrderLines(30).slice(27, 28); // pedido 9: anulado, qr
    const blob = await exportOrderLines(RANGE, source([row!]));
    const [, line] = (await text(blob)).split('\r\n');
    expect(line).toBe(
      '2026-12-01;10;10:05;Anulado;Cliente se fue;QR;"Cajero; de ""prueba""";No;Salteña 27;2;12,50;0,00;;25,00;75,00',
    );
  });
});
