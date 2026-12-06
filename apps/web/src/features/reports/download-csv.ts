import type { CsvColumn, ReportRange } from '@tus-antojos/shared';
import { exportCsv } from './worker/client';
import { toCsvMatrix } from './worker/protocol';

/** Nombre como `ventas-por-dia_2026-11-01_2026-11-30.csv`. */
export function csvFileName(name: string, range: ReportRange | null): string {
  return `${name}${range ? `_${range.from}_${range.to}` : ''}.csv`;
}

/** Ofrece `blob` como descarga con ese nombre. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Descarga `rows` como CSV (RE-D8). La página calcula las celdas; el archivo se arma en el
 * worker de reportes, o en el hilo principal si no hay (SPEC-reports-worker RW-D2, RW-D4).
 */
export async function downloadCsv<T>(
  name: string,
  range: ReportRange | null,
  rows: readonly T[],
  columns: readonly CsvColumn<T>[],
): Promise<void> {
  const blob = await exportCsv(toCsvMatrix(rows, columns));
  saveBlob(blob, csvFileName(name, range));
}
