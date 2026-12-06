import { csvHeader, csvRows } from '@tus-antojos/shared';
import type { CsvMatrix } from './protocol';

/**
 * El CSV de una tabla ya calculada, sin nada propio del worker: lo usan el worker y el
 * respaldo en el hilo principal (SPEC-reports-worker RW-D4).
 */

export const CSV_MIME = 'text/csv;charset=utf-8';

export function buildCsv(matrix: CsvMatrix): Blob {
  return new Blob([csvHeader(matrix.headers), csvRows(matrix.cells, matrix.formats)], {
    type: CSV_MIME,
  });
}
