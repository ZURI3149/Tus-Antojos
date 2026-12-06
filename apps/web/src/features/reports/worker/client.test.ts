import { toCsv, type CsvColumn, type OrderLineDbRow } from '@tus-antojos/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportCsv, exportOrderDetail, NO_WORKER_FLAG, type OrderDetailOptions } from './client';
import { fakeOrderLines, pageOf } from './order-lines.fixtures';
import { DETAIL_EXPORT_ERROR } from './postgrest';
import { toCsvMatrix, type WorkerRequest, type WorkerResponse } from './protocol';
import { createWorkerHandler } from './worker-handler';

type Row = { name: string; totalCents: number };
const columns: CsvColumn<Row>[] = [
  { header: 'Producto', value: (r) => r.name },
  { header: 'Total (Bs)', value: (r) => r.totalCents, format: 'money' },
];
const matrix = toCsvMatrix([{ name: 'Salteña', totalCents: 1250 }], columns);
const expected = toCsv([{ name: 'Salteña', totalCents: 1250 }], columns);

const RANGE = { from: '2026-12-01', to: '2026-12-31' };
const CONFIG = { supabaseUrl: 'https://abc.supabase.co', anonKey: 'sb_publishable_x' };

const text = async (blob: Blob) =>
  new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer());

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** `fetch` falso de PostgREST sobre `rows`; `before` puede responder antes (p. ej. un 401). */
function fakePostgrest(
  rows: OrderLineDbRow[],
  before?: (url: string, init: RequestInit) => Response | undefined,
) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const early = before?.(url, init!);
    if (early) return early;
    const body = JSON.parse(String(init!.body)) as Record<string, unknown>;
    if (url.endsWith('report_order_lines_count')) return json(rows.length);
    const after = body.p_after_order_id
      ? { orderId: String(body.p_after_order_id), lineNo: Number(body.p_after_line_no) }
      : null;
    return json(pageOf(rows, after, Number(body.p_limit)));
  });
}

/**
 * Worker falso: corre el mismo `createWorkerHandler` que el worker real, con un `fetch`
 * falso, y entrega los mensajes de forma asíncrona como un worker.
 */
class FakeWorker extends EventTarget {
  static instances: FakeWorker[] = [];
  received: WorkerRequest[] = [];
  sent: WorkerResponse[] = [];
  terminated = false;
  terminate = vi.fn(() => {
    this.terminated = true;
  });
  private handle: (request: WorkerRequest) => void;

  constructor(
    fetchImpl: typeof fetch = vi.fn(),
    override?: (r: WorkerRequest) => WorkerResponse | 'load-error',
  ) {
    super();
    FakeWorker.instances.push(this);
    const post = (message: WorkerResponse) => {
      this.sent.push(message);
      setTimeout(() => {
        if (!this.terminated) this.dispatchEvent(new MessageEvent('message', { data: message }));
      });
    };
    const real = createWorkerHandler(post, fetchImpl);
    this.handle = (request) => {
      const result = override?.(request);
      if (result === 'load-error') setTimeout(() => this.dispatchEvent(new Event('error')));
      else if (result) post(result);
      else real(request);
    };
  }

  postMessage(request: WorkerRequest) {
    this.received.push(request);
    setTimeout(() => this.handle(request));
  }
}

const factory =
  (...args: ConstructorParameters<typeof FakeWorker>) =>
  () =>
    new FakeWorker(...args) as unknown as Worker;

afterEach(() => {
  FakeWorker.instances = [];
  delete (globalThis as Record<string, unknown>)[NO_WORKER_FLAG];
});

describe('exportCsv', () => {
  it('manda la matriz al worker, devuelve su Blob y lo termina', async () => {
    const createWorker = vi.fn(factory());
    const blob = await exportCsv(matrix, { createWorker });

    expect(createWorker).toHaveBeenCalledOnce();
    const worker = FakeWorker.instances[0]!;
    expect(worker.received).toEqual([{ type: 'csv', matrix }]);
    expect(await text(blob)).toBe(expected);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('un error del worker rechaza con su mensaje y lo termina', async () => {
    const createWorker = factory(undefined, () => ({ type: 'error', message: 'falló' }));
    await expect(exportCsv(matrix, { createWorker })).rejects.toThrow('falló');
    expect(FakeWorker.instances[0]!.terminate).toHaveBeenCalledOnce();
  });

  // RW-05: si no hay worker, todo funciona igual en el hilo principal.
  describe('respaldo en el hilo principal (RW-D4)', () => {
    it('si el navegador no tiene Worker', async () => {
      expect(typeof Worker).toBe('undefined'); // jsdom
      expect(await text(await exportCsv(matrix))).toBe(expected);
    });

    it('si crear el worker lanza (p. ej. la CSP lo bloquea)', async () => {
      const createWorker = () => {
        throw new Error('SecurityError');
      };
      expect(await text(await exportCsv(matrix, { createWorker }))).toBe(expected);
    });

    it('si el archivo del worker no carga', async () => {
      const createWorker = factory(undefined, () => 'load-error');
      expect(await text(await exportCsv(matrix, { createWorker }))).toBe(expected);
      expect(FakeWorker.instances[0]!.terminate).toHaveBeenCalledOnce();
    });

    it('con la marca de prueba de RW-07, sin crear el worker', async () => {
      (globalThis as Record<string, unknown>)[NO_WORKER_FLAG] = true;
      const createWorker = vi.fn(factory());
      expect(await text(await exportCsv(matrix, { createWorker }))).toBe(expected);
      expect(createWorker).not.toHaveBeenCalled();
    });
  });
});

describe('exportOrderDetail (RW-D3, RW-D5, RW-D6)', () => {
  const rows = fakeOrderLines(2_500);

  function options(overrides: Partial<OrderDetailOptions> = {}): OrderDetailOptions {
    return {
      config: CONFIG,
      getAccessToken: vi.fn(async (refresh: boolean) => (refresh ? 'token-nuevo' : 'token-1')),
      ...overrides,
    };
  }

  it('en el worker: lee por páginas, informa el avance y devuelve el CSV', async () => {
    const fetch = fakePostgrest(rows);
    const onProgress = vi.fn();
    const blob = await exportOrderDetail(
      RANGE,
      options({ createWorker: factory(fetch), onProgress }),
    );

    const csv = await text(blob);
    expect(csv.split('\r\n')).toHaveLength(1 + 2_500 + 1); // encabezado, líneas y el CRLF final
    expect(onProgress.mock.calls).toEqual([
      [0, 2_500],
      [1_000, 2_500],
      [2_000, 2_500],
      [2_500, 2_500],
    ]);
    expect(fetch).toHaveBeenCalledTimes(1 + 3);
    expect(FakeWorker.instances[0]!.terminate).toHaveBeenCalledOnce();
  });

  it('el respaldo en el hilo principal da el mismo archivo', async () => {
    const viaWorker = await exportOrderDetail(
      RANGE,
      options({ createWorker: factory(fakePostgrest(rows)) }),
    );
    const inPage = await exportOrderDetail(RANGE, options({ fetchImpl: fakePostgrest(rows) }));
    expect(await text(inPage)).toBe(await text(viaWorker));
  });

  it('ante un 401 el worker pide un token nuevo a la página y sigue', async () => {
    let first = true;
    const fetch = fakePostgrest(rows, (_url, init) => {
      const auth = (init.headers as Record<string, string>).Authorization;
      if (first && auth === 'Bearer token-1') {
        first = false;
        return json({ message: 'JWT expired' }, 401);
      }
      return undefined;
    });
    const opts = options({ createWorker: factory(fetch) });
    await exportOrderDetail(RANGE, opts);

    expect(opts.getAccessToken).toHaveBeenCalledWith(true);
    const worker = FakeWorker.instances[0]!;
    expect(worker.sent).toContainEqual({ type: 'need-token' });
    expect(worker.received).toContainEqual({ type: 'token', accessToken: 'token-nuevo' });
  });

  it('el token nunca vuelve en los mensajes del worker', async () => {
    await exportOrderDetail(RANGE, options({ createWorker: factory(fakePostgrest(rows)) }));
    const sent = FakeWorker.instances[0]!.sent.filter((m) => m.type !== 'done');
    expect(JSON.stringify(sent)).not.toContain('token-1');
  });

  it('cancelar a mitad termina el worker y rechaza con AbortError', async () => {
    const controller = new AbortController();
    const onProgress = vi.fn((done: number) => {
      if (done === 1_000) controller.abort();
    });
    const opts = options({
      createWorker: factory(fakePostgrest(rows)),
      onProgress,
      signal: controller.signal,
    });
    await expect(exportOrderDetail(RANGE, opts)).rejects.toMatchObject({ name: 'AbortError' });
    expect(FakeWorker.instances[0]!.terminate).toHaveBeenCalledOnce();
    expect(onProgress).not.toHaveBeenCalledWith(2_500, 2_500);
  });

  it('cancelar en el respaldo también rechaza con AbortError', async () => {
    const controller = new AbortController();
    const onProgress = vi.fn((done: number) => {
      if (done === 1_000) controller.abort();
    });
    const fetch = fakePostgrest(rows);
    await expect(
      exportOrderDetail(
        RANGE,
        options({ fetchImpl: fetch, onProgress, signal: controller.signal }),
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledTimes(1 + 1);
  });

  it('un 500 rechaza con el error en español', async () => {
    const fetch = fakePostgrest(rows, () => json({ message: 'boom' }, 500));
    await expect(
      exportOrderDetail(RANGE, options({ createWorker: factory(fetch) })),
    ).rejects.toThrow(DETAIL_EXPORT_ERROR);
  });

  it('sin sesión no empieza', async () => {
    const createWorker = vi.fn(factory());
    await expect(
      exportOrderDetail(RANGE, options({ createWorker, getAccessToken: async () => null })),
    ).rejects.toThrow(DETAIL_EXPORT_ERROR);
    expect(createWorker).not.toHaveBeenCalled();
  });
});
