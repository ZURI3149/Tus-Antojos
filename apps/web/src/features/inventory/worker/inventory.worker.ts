/// <reference lib="webworker" />
/**
 * Web Worker de inventario: corre en un hilo aparte del de la pantalla.
 *
 * 1. La pantalla llama `worker.postMessage({ id, task, input })`.
 * 2. Aquí llega como `event.data`, se hace el cálculo y se responde con `postMessage`.
 * 3. La pantalla lo recibe en `worker.onmessage` (ver `use-inventory-worker.ts`).
 */
import { handleRequest, type WorkerRequest } from './inventory-tasks';

declare const self: DedicatedWorkerGlobalScope;

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  self.postMessage(handleRequest(event.data));
};
