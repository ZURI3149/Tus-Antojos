import { formatMoney, type ReportRange } from '@tus-antojos/shared';
import { Trophy } from 'lucide-react';
import { useSalesByProduct } from '@/features/reports/api';
import { Panel, PanelQuery } from './Panel';

/** Los 5 productos con más unidades vendidas hoy (sin anulados). */
export function TopProductsCard({ range }: { range: ReportRange }) {
  const products = useSalesByProduct(range);
  return (
    <Panel
      title="Lo más vendido hoy"
      icon={Trophy}
      link={{ to: '/admin/reportes', label: 'Reportes' }}
    >
      <PanelQuery query={products} what="los productos vendidos">
        {(rows) => {
          const top = [...rows].sort((a, b) => b.units - a.units).slice(0, 5);
          if (top.length === 0) {
            return <p className="text-sm text-muted-foreground">Todavía no hay ventas hoy.</p>;
          }
          const max = top[0]!.units;
          return (
            <ol className="flex flex-col gap-3">
              {top.map((p, i) => (
                <li key={p.productId} className="flex flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">
                      <span className="mr-1.5 font-heading text-xs text-muted-foreground">
                        {i + 1}.
                      </span>
                      {p.productName}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {p.units} u · {formatMoney(p.totalCents)}
                    </span>
                  </span>
                  <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${(p.units / max) * 100}%` }}
                    />
                  </span>
                </li>
              ))}
            </ol>
          );
        }}
      </PanelQuery>
    </Panel>
  );
}
