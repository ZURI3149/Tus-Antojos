import type { ReportRange } from '@tus-antojos/shared';
import { exportOrderLines } from './order-lines';
import { DETAIL_EXPORT_ERROR, postgrestOrderLines, type PostgrestConfig } from './postgrest';
import type { CsvMatrix, WorkerRequest, WorkerResponse } from './protocol';
import { buildCsv } from './tasks';

/**
 * Cliente del worker de reportes (SPEC-reports-worker RW-D3, RW-D4): un worker por tarea,
 * que se termina al acabar o al cancelar. Si no se puede usar un worker, hace lo mismo en
 * el hilo principal.
 */

/** Solo para el E2E de RW-07: con `true`, todo va por el hilo principal. */
export const NO_WORKER_FLAG = '__TUS_ANTOJOS_NO_REPORTS_WORKER__';

export type WorkerFactory = () => Worker;

export type ClientOptions = { createWorker?: WorkerFactory };

const defaultFactory: WorkerFactory = () =>
  new Worker(new URL('./reports.worker.ts', import.meta.url), {
    type: 'module',
    name: 'reportes',
  });

/** El worker no cargó (archivo, red o CSP): se puede repetir en el hilo principal. */
class WorkerUnavailable extends Error {}

type Handlers = {
  onProgress?: (done: number, total: number) => void;
  refreshToken?: () => Promise<string | null>;
  signal?: AbortSignal;
};

function workerFactory(options: ClientOptions): WorkerFactory | undefined {
  if ((globalThis as Record<string, unknown>)[NO_WORKER_FLAG] === true) return undefined;
  if (options.createWorker) return options.createWorker;
  return typeof Worker === 'undefined' ? undefined : defaultFactory;
}

const abortError = (signal: AbortSignal): unknown =>
  signal.reason ?? new DOMException('Exportación cancelada', 'AbortError');

function runInWorker(
  createWorker: WorkerFactory,
  request: WorkerRequest,
  { onProgress, refreshToken, signal }: Handlers,
): Promise<Blob> {
  let worker: Worker;
  try {
    worker = createWorker();
  } catch {
    return Promise.reject(new WorkerUnavailable());
  }
  return new Promise<Blob>((resolve, reject) => {
    let started = false;
    const onAbort = () => {
      finish();
      reject(abortError(signal!));
    };
    const finish = () => {
      worker.terminate();
      signal?.removeEventListener('abort', onAbort);
    };

    worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      switch (response.type) {
        case 'progress':
          started = true;
          onProgress?.(response.done, response.total);
          return;
        case 'need-token':
          void (refreshToken?.() ?? Promise.resolve(null)).then(
            (accessToken) => worker.postMessage({ type: 'token', accessToken }),
            () => worker.postMessage({ type: 'token', accessToken: null }),
          );
          return;
        case 'done':
          finish();
          resolve(response.blob);
          return;
        case 'error':
          finish();
          reject(new Error(response.message));
      }
    });
    worker.addEventListener('error', () => {
      finish();
      // Si ya había empezado, repetir desde cero en la página no es lo que el usuario espera.
      reject(started ? new Error(DETAIL_EXPORT_ERROR) : new WorkerUnavailable());
    });

    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
    worker.postMessage(request);
  });
}

async function run(
  request: WorkerRequest,
  options: ClientOptions,
  handlers: Handlers,
  inMainThread: () => Promise<Blob>,
): Promise<Blob> {
  const createWorker = workerFactory(options);
  if (createWorker) {
    try {
      return await runInWorker(createWorker, request, handlers);
    } catch (error) {
      if (!(error instanceof WorkerUnavailable)) throw error;
    }
  }
  return inMainThread();
}

/** CSV de una tabla ya calculada (las exportaciones de RE-D8), armado en el worker. */
export function exportCsv(matrix: CsvMatrix, options: ClientOptions = {}): Promise<Blob> {
  return run({ type: 'csv', matrix }, options, {}, async () => buildCsv(matrix));
}

export type OrderDetailOptions = ClientOptions & {
  config: PostgrestConfig;
  /** Token de la sesión; con `refresh`, uno renovado. `null` si no hay sesión. */
  getAccessToken: (refresh: boolean) => Promise<string | null>;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
  /** Para las pruebas del respaldo. */
  fetchImpl?: typeof fetch;
};

/** CSV del detalle por línea de pedido del rango (RW-D5), leído por páginas en el worker. */
export async function exportOrderDetail(
  range: ReportRange,
  options: OrderDetailOptions,
): Promise<Blob> {
  const { config, getAccessToken, onProgress, signal, fetchImpl } = options;
  const accessToken = await getAccessToken(false);
  if (!accessToken) throw new Error(DETAIL_EXPORT_ERROR);
  const refreshToken = () => getAccessToken(true);

  return run(
    { type: 'order-lines', range, config, accessToken },
    options,
    { onProgress, refreshToken, signal },
    () =>
      exportOrderLines(
        range,
        postgrestOrderLines(config, accessToken, refreshToken, fetchImpl, signal),
        { onProgress, signal },
      ),
  );
}
