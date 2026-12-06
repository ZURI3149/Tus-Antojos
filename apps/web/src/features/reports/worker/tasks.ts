import { csvHeader, csvRows } from '@tus-antojos/shared';
import type { CsvMatrix, WorkerRequest } from './protocol';

/**
 * El trabajo del worker, sin nada propio del worker: lo usan `reports.worker.ts` y el
 * respaldo en el hilo principal (SPEC-reports-worker RW-D4), así se prueba sin un worker real.
 */

export const CSV_MIME = 'text/csv;charset=utf-8';

export function buildCsv(matrix: CsvMatrix): Blob {
  return new Blob([csvHeader(matrix.headers), csvRows(matrix.cells, matrix.formats)], {
    type: CSV_MIME,
  });
}

export async function handleRequest(request: WorkerRequest): Promise<Blob> {
  switch (request.type) {
    case 'csv':
      return buildCsv(request.matrix);
  }
}
