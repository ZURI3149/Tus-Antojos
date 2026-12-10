import { formatMoney, type SalesByDayRow } from '@tus-antojos/shared';
import { cn } from '@/lib/utils';

const weekday = new Intl.DateTimeFormat('es-BO', { weekday: 'short', timeZone: 'UTC' });
const longDay = new Intl.DateTimeFormat('es-BO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

/**
 * Ventas de los últimos días en barras (sin librería de gráficos, como en Reportes).
 * Cada barra lleva su monto en texto para lectores de pantalla; hoy va resaltado.
 */
export function SalesWeekChart({ days }: { days: SalesByDayRow[] }) {
  const max = Math.max(...days.map((d) => d.totalCents), 0);
  const total = days.reduce((sum, d) => sum + d.totalCents, 0);
  return (
    <div className="flex flex-1 flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Total de la semana:{' '}
        <span className="font-semibold text-foreground tabular-nums">{formatMoney(total)}</span>
      </p>
      <ol className="grid flex-1 grid-cols-7 items-end gap-2 sm:gap-3">
        {days.map((d, i) => {
          const isToday = i === days.length - 1;
          const height =
            max > 0 ? Math.max((d.totalCents / max) * 100, d.totalCents > 0 ? 4 : 0) : 0;
          return (
            <li
              key={d.day}
              className="flex h-full min-h-40 flex-col items-center justify-end gap-2"
            >
              <span className="sr-only">
                {longDay.format(asDate(d.day))}
                {isToday && ' (hoy)'}: {formatMoney(d.totalCents)}, {d.ordersCount}{' '}
                {d.ordersCount === 1 ? 'pedido' : 'pedidos'}
              </span>
              <span
                aria-hidden
                className="hidden text-[0.65rem] text-muted-foreground tabular-nums md:block"
              >
                {d.totalCents > 0 ? formatMoney(d.totalCents).replace('Bs ', '') : ''}
              </span>
              <span aria-hidden className="flex w-full flex-1 items-end justify-center">
                <span
                  title={`${formatMoney(d.totalCents)} · ${d.ordersCount} pedidos`}
                  className={cn(
                    'block w-full max-w-12 rounded-t-md transition-[height]',
                    isToday ? 'bg-primary' : 'bg-soft',
                    height === 0 && 'h-px bg-border',
                  )}
                  style={height > 0 ? { height: `${height}%` } : undefined}
                />
              </span>
              <span
                aria-hidden
                className={cn(
                  'font-heading text-[0.7rem] tracking-wider uppercase',
                  isToday ? 'font-semibold text-primary' : 'text-muted-foreground',
                )}
              >
                {isToday ? 'Hoy' : weekday.format(asDate(d.day)).replace('.', '')}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
