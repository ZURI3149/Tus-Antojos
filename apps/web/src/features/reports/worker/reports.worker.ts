import type { WorkerRequest, WorkerResponse } from './protocol';
import { handleRequest } from './tasks';

/** Worker de módulo de los reportes (SPEC-reports-worker RW-D1). Devuelve un `Blob`, nunca filas. */
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
};

scope.onmessage = (event) => {
  handleRequest(event.data).then(
    (blob) => scope.postMessage({ type: 'done', blob }),
    (error: unknown) =>
      scope.postMessage({
        type: 'error',
        message: error instanceof Error ? error.message : 'No se pudo generar el archivo',
      }),
  );
};
