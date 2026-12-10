import { formatMoney, type SalesByDayRow } from '@tus-antojos/shared';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { compareWith } from './dashboard-data';

interface Kpi {
  label: string;
  value: (r: SalesByDayRow) => number;
  format: (n: number) => string;
}

const KPIS: Kpi[] = [
  { label: 'Ventas de hoy', value: (r) => r.totalCents, format: formatMoney },
  { label: 'Pedidos', value: (r) => r.ordersCount, format: String },
  { label: 'Ticket promedio', value: (r) => r.avgTicketCents, format: formatMoney },
  { label: 'Descuentos', value: (r) => r.discountCents, format: formatMoney },
];

function ComparisonText({ today, yesterday }: { today: number; yesterday: number }) {
  const c = compareWith(today, yesterday);
  if (c.kind === 'new') return <span>Ayer: sin movimiento</span>;
  if (c.kind === 'same') {
    return (
      <span className="inline-flex items-center gap-1">
        <Minus aria-hidden className="size-3.5" />
        Igual que ayer
      </span>
    );
  }
  const Icon = c.kind === 'up' ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon aria-hidden className="size-3.5" />
      {c.kind === 'up' ? 'Sube' : 'Baja'} {c.percent} % frente a ayer
    </span>
  );
}

/** Indicadores del día con su comparación contra ayer (anulados fuera, como en Reportes). */
export function KpiCards({ today, yesterday }: { today: SalesByDayRow; yesterday: SalesByDayRow }) {
  return (
    <ul aria-label="Indicadores de hoy" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {KPIS.map((kpi) => (
        <li
          key={kpi.label}
          className="flex min-w-0 flex-col gap-1 rounded-xl border bg-card p-4 shadow-xs sm:p-5"
        >
          <span className="font-heading text-[0.7rem] font-medium tracking-[0.14em] text-muted-foreground uppercase">
            {kpi.label}
          </span>
          <span className="truncate font-heading text-xl font-semibold tabular-nums sm:text-2xl">
            {kpi.format(kpi.value(today))}
          </span>
          <span className="text-xs text-muted-foreground">
            <ComparisonText today={kpi.value(today)} yesterday={kpi.value(yesterday)} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function KpiCardsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Cargando indicadores"
      className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
    >
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="h-28 animate-pulse rounded-xl border bg-muted/50" />
      ))}
    </div>
  );
}
