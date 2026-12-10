import { ChefHat, CircleCheck, Clock, Flame } from 'lucide-react';
import { useOrders } from '@/features/pos/api';
import { toBoliviaDate } from '@/features/pos/format';
import { kitchenCounts } from './dashboard-data';
import { Panel, PanelQuery } from './Panel';

const STATES = [
  {
    key: 'pendiente',
    label: 'Pendientes',
    icon: Clock,
    tone: 'bg-amber-500/10 text-amber-900 dark:text-amber-200',
  },
  {
    key: 'en_preparacion',
    label: 'En preparación',
    icon: Flame,
    tone: 'bg-blue-500/10 text-blue-900 dark:text-blue-200',
  },
  {
    key: 'listo',
    label: 'Listos sin entregar',
    icon: CircleCheck,
    tone: 'bg-emerald-500/10 text-emerald-900 dark:text-emerald-200',
  },
] as const;

/** Pedidos de hoy en cocina; se actualiza con el canal `pedidos` (y cada 15 s si se cae). */
export function KitchenNowCard() {
  const orders = useOrders({ businessDate: toBoliviaDate() }, { live: true });
  return (
    <Panel title="Cocina ahora" icon={ChefHat} link={{ to: '/admin/pedidos', label: 'Pedidos' }}>
      <PanelQuery query={orders} what="los pedidos de hoy">
        {(data) => {
          const counts = kitchenCounts(data);
          return (
            <ul className="grid flex-1 grid-cols-3 gap-2 lg:grid-cols-1 lg:gap-3">
              {STATES.map(({ key, label, icon: Icon, tone }) => (
                <li
                  key={key}
                  className={`flex flex-col items-start gap-1 rounded-lg p-3 lg:flex-row lg:items-center lg:justify-between ${tone}`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-medium">
                    <Icon aria-hidden className="size-4 shrink-0" />
                    {label}
                  </span>
                  <span className="font-heading text-2xl font-semibold tabular-nums">
                    {counts[key]}
                  </span>
                </li>
              ))}
            </ul>
          );
        }}
      </PanelQuery>
    </Panel>
  );
}
