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

function cell<T>(row: T, column: CsvColumn<T>): string {
  const value = column.value(row);
  if (value === null || value === undefined) return '';
  if (column.format === 'money') return formatMoneyInput(Number(value));
  if (typeof value === 'number') return String(value);
  return textCell(value);
}

export function toCsv<T>(rows: readonly T[], columns: readonly CsvColumn<T>[]): string {
  const lines = [
    columns.map((c) => textCell(c.header)),
    ...rows.map((row) => columns.map((c) => cell(row, c))),
  ];
  return CSV_BOM + lines.map((cells) => `${cells.join(';')}\r\n`).join('');
}
