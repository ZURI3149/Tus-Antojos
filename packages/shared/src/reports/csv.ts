import { formatMoneyInput } from '../money';

/**
 * CSV para Excel en español (SPEC-reports RE-D8): separador `;`, UTF-8 con BOM,
 * dinero con coma decimal y sin separador de miles, filas terminadas en CRLF.
 */
export const CSV_BOM = '﻿';

export type CsvColumn<T> = {
  header: string;
  value: (row: T) => string | number | null | undefined;
  /** `money`: el valor son centavos y se escribe como "12,50". */
  format?: 'money';
};

/** Textos que Excel interpreta como fórmula si empiezan con uno de estos caracteres. */
const FORMULA_START = /^[=+\-@\t\r]/;

function textCell(text: string): string {
  const safe = FORMULA_START.test(text) ? `'${text}` : text;
  return /[;"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Valor de una celda, ya calculado (lo que devuelve `CsvColumn.value`). */
export type CsvCell = string | number | null | undefined;

/** Formato de cada columna por posición; `money` escribe centavos como "12,50". */
export type CsvFormat = CsvColumn<unknown>['format'];

function cell(value: CsvCell, format: CsvFormat): string {
  if (value === null || value === undefined) return '';
  if (format === 'money') return formatMoneyInput(Number(value));
  if (typeof value === 'number') return String(value);
  return textCell(value);
}

const line = (cells: string[]) => `${cells.join(';')}\r\n`;

/** BOM y la fila de encabezados: el comienzo del archivo (SPEC-reports-worker RW-D7). */
export function csvHeader(headers: readonly string[]): string {
  return CSV_BOM + line(headers.map(textCell));
}

/**
 * Filas ya calculadas, con las reglas de RE-D8. Encabezado + páginas da el mismo texto que
 * `toCsv` de una vez, así el worker puede armar el archivo por partes.
 */
export function csvRows(
  rows: readonly (readonly CsvCell[])[],
  formats: readonly CsvFormat[],
): string {
  return rows.map((row) => line(row.map((value, i) => cell(value, formats[i])))).join('');
}

export function toCsv<T>(rows: readonly T[], columns: readonly CsvColumn<T>[]): string {
  return (
    csvHeader(columns.map((c) => c.header)) +
    csvRows(
      rows.map((row) => columns.map((c) => c.value(row))),
      columns.map((c) => c.format),
    )
  );
}
