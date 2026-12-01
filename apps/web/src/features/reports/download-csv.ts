import { toCsv, type CsvColumn, type ReportRange } from '@tus-antojos/shared';

/** Descarga `rows` como CSV (RE-D8) con un nombre como `ventas-por-dia_2026-11-01_2026-11-30.csv`. */
export function downloadCsv<T>(
  name: string,
  range: ReportRange | null,
  rows: readonly T[],
  columns: readonly CsvColumn<T>[],
): void {
  const suffix = range ? `_${range.from}_${range.to}` : '';
  const blob = new Blob([toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}${suffix}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
