const dayFormatter = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'UTC',
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** '2026-11-30' → 'lun, 30/11/2026' (la fecha ya es de Bolivia; no se convierte la zona). */
export function formatReportDay(day: string): string {
  return dayFormatter.format(new Date(`${day}T00:00:00Z`));
}

/** Suma de una columna numérica. */
export function sumOf<T>(rows: readonly T[], pick: (row: T) => number): number {
  return rows.reduce((acc, row) => acc + pick(row), 0);
}
