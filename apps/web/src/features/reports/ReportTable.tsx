import { formatMoney, type CsvColumn, type ReportRange } from '@tus-antojos/shared';
import { Download } from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { downloadCsv } from './download-csv';

export type ReportColumn<T> = CsvColumn<T> & {
  /** Contenido de la celda; por defecto, el valor (dinero con `formatMoney`). */
  render?: (row: T) => ReactNode;
  align?: 'right';
  /** Celda de la fila de totales. */
  total?: (rows: readonly T[]) => ReactNode;
};

function defaultCell<T>(row: T, column: ReportColumn<T>): ReactNode {
  const value = column.value(row);
  if (value === null || value === undefined) return '—';
  if (column.format === 'money') return formatMoney(Number(value));
  return value;
}

/** Tabla de un reporte con su fila de totales, estados de carga/vacío/error y exportar CSV. */
export function ReportTable<T>({
  title,
  description,
  csvName,
  range,
  columns,
  csvColumns = columns,
  rows,
  rowKey,
  isPending,
  isError,
  onRetry,
  emptyMessage = 'No hay datos en este rango.',
}: {
  title: string;
  description?: ReactNode;
  csvName: string;
  range: ReportRange | null;
  columns: readonly ReportColumn<T>[];
  /** Columnas del CSV, si no son las mismas de la pantalla. */
  csvColumns?: readonly CsvColumn<T>[];
  rows: readonly T[] | undefined;
  rowKey: (row: T) => string;
  isPending: boolean;
  isError: boolean;
  onRetry: () => void;
  emptyMessage?: string;
}) {
  const hasTotals = columns.some((c) => c.total);
  const data = rows ?? [];

  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-heading text-base tracking-[0.12em] uppercase">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isPending || isError || data.length === 0}
          onClick={() => {
            downloadCsv(csvName, range, data, csvColumns).catch(() =>
              toast.error('No se pudo exportar el CSV. Intenta de nuevo.'),
            );
          }}
          aria-label={`Exportar CSV: ${title}`}
        >
          <Download aria-hidden className="size-3.5" />
          Exportar CSV
        </Button>
      </div>

      {isPending ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : isError ? (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          <span>No se pudo cargar el reporte.</span>
          <Button size="sm" variant="outline" onClick={onRetry}>
            Reintentar
          </Button>
        </div>
      ) : data.length === 0 ? (
        <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          {emptyMessage}
        </p>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label={`Tabla: ${title}`}
          className="relative overflow-x-auto rounded-md border bg-card shadow-xs"
        >
          <table className="w-full text-sm">
            <thead className="border-b bg-secondary text-left font-heading text-xs tracking-wider uppercase">
              <tr>
                {columns.map((c) => (
                  <th
                    key={c.header}
                    scope="col"
                    className={cn('px-3.5 py-3 font-semibold', c.align === 'right' && 'text-right')}
                  >
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((row) => (
                <tr key={rowKey(row)} className="hover:bg-muted/40">
                  {columns.map((c) => (
                    <td
                      key={c.header}
                      className={cn(
                        'px-3.5 py-2.5',
                        c.align === 'right' && 'text-right font-mono tabular-nums',
                      )}
                    >
                      {c.render ? c.render(row) : defaultCell(row, c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {hasTotals && (
              <tfoot className="border-t-2 bg-muted/40 font-semibold">
                <tr>
                  {columns.map((c, i) => (
                    <td
                      key={c.header}
                      className={cn(
                        'px-3.5 py-2.5',
                        c.align === 'right' && 'text-right font-mono tabular-nums',
                      )}
                    >
                      {c.total ? c.total(data) : i === 0 ? 'Total' : null}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </section>
  );
}
