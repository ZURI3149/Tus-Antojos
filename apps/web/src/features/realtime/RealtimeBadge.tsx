import { Radio, RefreshCw, Unplug } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useOrdersRealtime, type RealtimeStatus } from './realtime-state';

const LABELS: Record<RealtimeStatus, string> = {
  connecting: 'Tiempo real: conectando…',
  connected: 'Tiempo real: conectado',
  reconnecting: 'Reconectando…',
  offline: 'Tiempo real: sin conexión',
};

/** Estado del canal `pedidos` en caja y cocina (SPEC-orders-realtime RT-D7). */
export function RealtimeBadge() {
  const { status } = useOrdersRealtime();
  const Icon = status === 'connected' ? Radio : status === 'offline' ? Unplug : RefreshCw;
  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={`Tiempo real: ${LABELS[status].replace(/^Tiempo real: /, '')}`}
      data-state={status}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 font-heading text-[0.7rem] font-medium tracking-wider uppercase',
        status === 'connected' ? 'text-primary-foreground/80' : 'bg-amber-400 text-amber-950',
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          'size-3.5',
          (status === 'connecting' || status === 'reconnecting') && 'animate-spin',
        )}
      />
      {LABELS[status]}
    </span>
  );
}
