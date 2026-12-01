/** Descarga un texto CSV como archivo. El BOM hace que Excel respete las tildes (UTF-8). */
export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** "stock" → "stock-2026-11-30.csv" */
export function csvFilename(name: string, date = new Date()): string {
  return `${name}-${date.toISOString().slice(0, 10)}.csv`;
}
