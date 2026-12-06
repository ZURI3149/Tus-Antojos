import type { WorkerRequest, WorkerResponse } from './protocol';
import { createWorkerHandler } from './worker-handler';

/** Worker de módulo de los reportes (SPEC-reports-worker RW-D1). Devuelve un `Blob`, nunca filas. */
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
};

const handle = createWorkerHandler((message) => scope.postMessage(message));
scope.onmessage = (event) => handle(event.data);
