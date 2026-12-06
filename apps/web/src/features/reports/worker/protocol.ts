import type { CsvCell, CsvColumn, CsvFormat, ReportRange } from '@tus-antojos/shared';
import type { PostgrestConfig } from './postgrest';

/**
 * Mensajes entre la página y el worker de reportes (SPEC-reports-worker RW-D2).
 * Solo datos que se pueden clonar: nada de funciones. El token va solo de la página al
 * worker (`order-lines` y `token`), nunca de vuelta.
 */

/** Una tabla ya calculada: la página aplica `column.value`; el worker, las reglas del CSV. */
export type CsvMatrix = {
  headers: string[];
  formats: CsvFormat[];
  cells: CsvCell[][];
};

export type WorkerRequest =
  | { type: 'csv'; matrix: CsvMatrix }
  | { type: 'order-lines'; range: ReportRange; config: PostgrestConfig; accessToken: string }
  /** Respuesta a `need-token`: `null` si ya no hay sesión. */
  | { type: 'token'; accessToken: string | null };

export type WorkerResponse =
  | { type: 'done'; blob: Blob }
  | { type: 'error'; message: string }
  | { type: 'progress'; done: number; total: number }
  /** PostgREST respondió 401: el worker pide un token nuevo a la página. */
  | { type: 'need-token' };

export function toCsvMatrix<T>(rows: readonly T[], columns: readonly CsvColumn<T>[]): CsvMatrix {
  return {
    headers: columns.map((c) => c.header),
    formats: columns.map((c) => c.format),
    cells: rows.map((row) => columns.map((c) => c.value(row))),
  };
}
