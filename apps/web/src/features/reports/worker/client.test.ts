import { toCsv, type CsvColumn } from '@tus-antojos/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportCsv, NO_WORKER_FLAG } from './client';
import { toCsvMatrix, type WorkerRequest, type WorkerResponse } from './protocol';
import { handleRequest } from './tasks';

type Row = { name: string; totalCents: number };
const columns: CsvColumn<Row>[] = [
  { header: 'Producto', value: (r) => r.name },
  { header: 'Total (Bs)', value: (r) => r.totalCents, format: 'money' },
];
const matrix = toCsvMatrix([{ name: 'Salteña', totalCents: 1250 }], columns);
const expected = toCsv([{ name: 'Salteña', totalCents: 1250 }], columns);

const text = async (blob: Blob) =>
  new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer());

/** Worker falso: responde con `handleRequest` (lo mismo que hace el worker real) o como se le diga. */
class FakeWorker extends EventTarget {
  static instances: FakeWorker[] = [];
  received: WorkerRequest[] = [];
  terminate = vi.fn();
  reply: ((request: WorkerRequest) => Promise<WorkerResponse | 'load-error'>) | undefined;

  constructor() {
    super();
    FakeWorker.instances.push(this);
  }

  postMessage(request: WorkerRequest) {
    this.received.push(request);
    const reply =
      this.reply ??
      (async (r: WorkerRequest): Promise<WorkerResponse> => ({
        type: 'done',
        blob: await handleRequest(r),
      }));
    void reply(request).then((response) => {
      if (response === 'load-error') this.dispatchEvent(new Event('error'));
      else this.dispatchEvent(new MessageEvent('message', { data: response }));
    });
  }
}

afterEach(() => {
  FakeWorker.instances = [];
  delete (globalThis as Record<string, unknown>)[NO_WORKER_FLAG];
});

describe('exportCsv', () => {
  it('manda la matriz al worker, devuelve su Blob y lo termina', async () => {
    const createWorker = vi.fn(() => new FakeWorker() as unknown as Worker);
    const blob = await exportCsv(matrix, { createWorker });

    expect(createWorker).toHaveBeenCalledOnce();
    const worker = FakeWorker.instances[0]!;
    expect(worker.received).toEqual([{ type: 'csv', matrix }]);
    expect(await text(blob)).toBe(expected);
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('un error del worker rechaza con su mensaje y lo termina', async () => {
    const createWorker = () => {
      const worker = new FakeWorker();
      worker.reply = async () => ({ type: 'error', message: 'falló' });
      return worker as unknown as Worker;
    };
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
      const createWorker = () => {
        const worker = new FakeWorker();
        worker.reply = async () => 'load-error';
        return worker as unknown as Worker;
      };
      expect(await text(await exportCsv(matrix, { createWorker }))).toBe(expected);
      expect(FakeWorker.instances[0]!.terminate).toHaveBeenCalledOnce();
    });

    it('con la marca de prueba de RW-07, sin crear el worker', async () => {
      (globalThis as Record<string, unknown>)[NO_WORKER_FLAG] = true;
      const createWorker = vi.fn(() => new FakeWorker() as unknown as Worker);
      expect(await text(await exportCsv(matrix, { createWorker }))).toBe(expected);
      expect(createWorker).not.toHaveBeenCalled();
    });
  });
});
