import { useCallback, useEffect, useRef } from 'react';
import {
  handleRequest,
  type InventoryTaskName,
  type TaskInput,
  type TaskOutput,
  type WorkerRequest,
  type WorkerResponse,
} from './inventory-tasks';

export interface InventoryWorkerClient {
  run<T extends InventoryTaskName>(task: T, input: TaskInput<T>): Promise<TaskOutput<T>>;
  terminate(): void;
}

/**
 * Crea el worker y convierte su ida y vuelta de mensajes en promesas: cada pedido lleva un
 * `id` y la respuesta con ese `id` resuelve su promesa.
 *
 * Si el navegador no tiene `Worker` (p. ej. las pruebas en jsdom), hace el mismo trabajo en el
 * hilo principal: la pantalla no nota la diferencia.
 */
export function createInventoryWorker(): InventoryWorkerClient {
  if (typeof Worker === 'undefined') {
    let nextId = 0;
    return {
      run: (task, input) => {
        const response = handleRequest({ id: nextId++, task, input } as WorkerRequest);
        return response.ok
          ? Promise.resolve(response.result as never)
          : Promise.reject(new Error(response.error));
      },
      terminate: () => {},
    };
  }

  const worker = new Worker(new URL('./inventory.worker.ts', import.meta.url), {
    type: 'module',
    name: 'inventario',
  });
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  let nextId = 0;

  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    const response = event.data;
    const waiting = pending.get(response.id);
    if (!waiting) return;
    pending.delete(response.id);
    if (response.ok) waiting.resolve(response.result);
    else waiting.reject(new Error(response.error));
  };
  worker.onerror = (event) => {
    for (const waiting of pending.values()) waiting.reject(new Error(event.message));
    pending.clear();
  };

  return {
    run: (task, input) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
        const request: WorkerRequest = { id, task, input } as WorkerRequest;
        worker.postMessage(request);
      }),
    terminate: () => {
      worker.terminate();
      for (const waiting of pending.values()) waiting.reject(new Error('Worker detenido'));
      pending.clear();
    },
  };
}

/**
 * Hook para usar el worker desde un componente. El worker vive mientras la pantalla esté
 * montada y se detiene al salir de ella.
 *
 *   const runInWorker = useInventoryWorker();
 *   const csv = await runInWorker('exportCsv', { report: 'stock', rows });
 */
export function useInventoryWorker() {
  const clientRef = useRef<InventoryWorkerClient | null>(null);

  useEffect(
    () => () => {
      clientRef.current?.terminate();
      clientRef.current = null;
    },
    [],
  );

  return useCallback(<T extends InventoryTaskName>(task: T, input: TaskInput<T>) => {
    clientRef.current ??= createInventoryWorker();
    return clientRef.current.run(task, input);
  }, []);
}
