import { exportOrderLines } from './order-lines';
import { postgrestOrderLines } from './postgrest';
import type { WorkerRequest, WorkerResponse } from './protocol';
import { buildCsv } from './tasks';

/**
 * Lo que hace el worker con cada mensaje (SPEC-reports-worker RW-D1). Separado de
 * `reports.worker.ts` para probarlo sin un worker real.
 */
export function createWorkerHandler(
  post: (message: WorkerResponse) => void,
  fetchImpl: typeof fetch = (input, init) => fetch(input, init),
): (request: WorkerRequest) => void {
  let pendingToken: ((token: string | null) => void) | undefined;

  const requestToken = () =>
    new Promise<string | null>((resolve) => {
      pendingToken = resolve;
      post({ type: 'need-token' });
    });

  const reply = (work: Promise<Blob>) =>
    work.then(
      (blob) => post({ type: 'done', blob }),
      (error: unknown) =>
        post({
          type: 'error',
          message: error instanceof Error ? error.message : 'No se pudo generar el archivo.',
        }),
    );

  return (request) => {
    switch (request.type) {
      case 'token':
        pendingToken?.(request.accessToken);
        pendingToken = undefined;
        return;
      case 'csv':
        void reply(Promise.resolve().then(() => buildCsv(request.matrix)));
        return;
      case 'order-lines': {
        const source = postgrestOrderLines(
          request.config,
          request.accessToken,
          requestToken,
          fetchImpl,
        );
        void reply(
          exportOrderLines(request.range, source, {
            onProgress: (done, total) => post({ type: 'progress', done, total }),
          }),
        );
        return;
      }
    }
  };
}
