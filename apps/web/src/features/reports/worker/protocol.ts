import type { CsvCell, CsvColumn, CsvFormat } from '@tus-antojos/shared';

/**
 * Mensajes entre la página y el worker de reportes (SPEC-reports-worker RW-D2).
 * Solo datos que se pueden clonar: nada de funciones.
 */

/** Una tabla ya calculada: la página aplica `column.value`; el worker, las reglas del CSV. */
export type CsvMatrix = {
  headers: string[];
  formats: CsvFormat[];
  cells: CsvCell[][];
};

export type WorkerRequest = { type: 'csv'; matrix: CsvMatrix };

export type WorkerResponse = { type: 'done'; blob: Blob } | { type: 'error'; message: string };

export function toCsvMatrix<T>(rows: readonly T[], columns: readonly CsvColumn<T>[]): CsvMatrix {
  return {
    headers: columns.map((c) => c.header),
    formats: columns.map((c) => c.format),
    cells: rows.map((row) => columns.map((c) => c.value(row))),
  };
}
