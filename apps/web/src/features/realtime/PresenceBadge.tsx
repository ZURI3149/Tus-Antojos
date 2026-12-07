import type { Screen } from '@tus-antojos/shared';
import { ChefHat, MonitorCheck, MonitorX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useOrdersRealtime } from './realtime-state';

function cashiersLabel(count: number): string {
  return count === 1 ? '1 caja conectada' : `${count} cajas conectadas`;
}

/**
 * Qué hay del otro lado (SPEC-orders-realtime RT-D3): la caja ve si hay cocina; la cocina
 * cuenta las cajas. Solo con el canal conectado; si no, la presencia estaría desactualizada.
 */
export function PresenceBadge({ screen }: { screen: Screen }) {
  const { status, screens } = useOrdersRealtime();
  if (status !== 'connected') return null;

  const kitchen = screens.some((s) => s.screen === 'cocina');
  const cashiers = screens.filter((s) => s.screen === 'caja').length;
  const label =
    screen === 'caja'
      ? kitchen
        ? 'Cocina conectada'
        : 'Sin pantalla de cocina'
      : cashiersLabel(cashiers);
  const warn = screen === 'caja' ? !kitchen : cashiers === 0;
  const Icon = warn ? MonitorX : screen === 'caja' ? ChefHat : MonitorCheck;

  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={label}
      data-state={warn ? 'warning' : 'ok'}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 font-heading text-[0.7rem] font-medium tracking-wider whitespace-nowrap uppercase',
        warn ? 'bg-amber-400 text-amber-950' : 'text-primary-foreground/80',
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}
