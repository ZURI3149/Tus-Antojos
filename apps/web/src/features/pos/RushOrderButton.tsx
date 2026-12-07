import type { Order } from '@tus-antojos/shared';
import { BellRing } from 'lucide-react';
import { useId } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useOrdersRealtime } from '@/features/realtime/realtime-state';
import type { useRushOrder } from '@/features/realtime/use-signals';

/**
 * "Apurar" (SPEC-orders-realtime RT-D4): pide prisa a la cocina. Desactivado, con el motivo
 * como descripción, si no hay canal, si no hay cocina conectada o durante la espera de 60 s.
 */
export function RushOrderButton({
  order,
  rush,
}: {
  order: Pick<Order, 'id' | 'orderNumber'>;
  rush: ReturnType<typeof useRushOrder>;
}) {
  const { status, screens } = useOrdersRealtime();
  const reasonId = useId();

  const reason =
    status !== 'connected'
      ? 'Sin conexión en tiempo real'
      : !screens.some((s) => s.screen === 'cocina')
        ? 'Sin pantalla de cocina'
        : rush.isCooling(order.id)
          ? 'Ya se avisó a la cocina; podrás volver a apurar en 60 s'
          : null;

  const onClick = async () => {
    if (await rush.send(order)) toast.success(`Se avisó a la cocina: pedido #${order.orderNumber}`);
    else toast.error('No se pudo avisar a la cocina. Revisa la conexión.');
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={`Apurar pedido #${order.orderNumber}`}
        aria-describedby={reason ? reasonId : undefined}
        title={reason ?? undefined}
        disabled={reason !== null}
        onClick={() => void onClick()}
        className="min-h-[44px] font-heading text-xs"
      >
        <BellRing aria-hidden className="mr-1 size-3.5" />
        Apurar
      </Button>
      {reason && (
        <span id={reasonId} className="sr-only">
          {reason}
        </span>
      )}
    </>
  );
}
