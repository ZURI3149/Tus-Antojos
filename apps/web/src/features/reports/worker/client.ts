import type { CsvMatrix, WorkerRequest, WorkerResponse } from './protocol';
import { handleRequest } from './tasks';

/**
 * Cliente del worker de reportes (SPEC-reports-worker RW-D3, RW-D4): un worker por tarea,
 * que se termina al acabar. Si no se puede usar un worker, hace lo mismo en el hilo principal.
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

function workerFactory(options: ClientOptions): WorkerFactory | undefined {
  if ((globalThis as Record<string, unknown>)[NO_WORKER_FLAG] === true) return undefined;
  if (options.createWorker) return options.createWorker;
  return typeof Worker === 'undefined' ? undefined : defaultFactory;
}

function runInWorker(createWorker: WorkerFactory, request: WorkerRequest): Promise<Blob> {
  let worker: Worker;
  try {
    worker = createWorker();
  } catch {
    return Promise.reject(new WorkerUnavailable());
  }
  return new Promise<Blob>((resolve, reject) => {
    worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      worker.terminate();
      if (response.type === 'done') resolve(response.blob);
      else reject(new Error(response.message));
    });
    worker.addEventListener('error', () => {
      worker.terminate();
      reject(new WorkerUnavailable());
    });
    worker.postMessage(request);
  });
}

async function run(request: WorkerRequest, options: ClientOptions): Promise<Blob> {
  const createWorker = workerFactory(options);
  if (createWorker) {
    try {
      return await runInWorker(createWorker, request);
    } catch (error) {
      if (!(error instanceof WorkerUnavailable)) throw error;
    }
  }
  return handleRequest(request);
}

/** CSV de una tabla ya calculada (las exportaciones de RE-D8), armado en el worker. */
export function exportCsv(matrix: CsvMatrix, options: ClientOptions = {}): Promise<Blob> {
  return run({ type: 'csv', matrix }, options);
}
