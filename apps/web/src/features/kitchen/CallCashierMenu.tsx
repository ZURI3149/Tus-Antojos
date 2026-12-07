import { CALL_REASON_LABELS, CALL_REASONS, type CallReason, type Order } from '@tus-antojos/shared';
import { Megaphone } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useOrdersRealtime } from '@/features/realtime/realtime-state';

/**
 * "Llamar a caja" (SPEC-orders-realtime RT-D4): la cocina avisa a la caja con un motivo fijo.
 * Desactivado, con el motivo como descripción, sin canal o sin ninguna caja conectada.
 */
export function CallCashierMenu({ order }: { order: Pick<Order, 'id' | 'orderNumber'> }) {
  const { status, screens, sendSignal } = useOrdersRealtime();
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const reasonId = useId();
  const optionsId = useId();

  const reason =
    status !== 'connected'
      ? 'Sin conexión en tiempo real'
      : !screens.some((s) => s.screen === 'caja')
        ? 'Sin caja conectada'
        : null;

  const call = async (why: CallReason) => {
    setSending(true);
    const ok = await sendSignal({
      kind: 'llamar',
      orderId: order.id,
      orderNumber: order.orderNumber,
      reason: why,
    });
    setSending(false);
    if (ok) {
      setOpen(false);
      toast.success(`Se llamó a caja: pedido #${order.orderNumber}`);
    } else {
      toast.error('No se pudo llamar a caja. Revisa la conexión.');
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={open && !reason}
        aria-controls={optionsId}
        aria-describedby={reason ? reasonId : undefined}
        title={reason ?? undefined}
        disabled={reason !== null}
        onClick={() => setOpen((v) => !v)}
        className="min-h-[44px] w-full font-heading text-xs uppercase"
      >
        <Megaphone aria-hidden className="mr-1.5 size-3.5" />
        Llamar a caja
      </Button>
      {reason && (
        <span id={reasonId} className="sr-only">
          {reason}
        </span>
      )}
      {open && !reason && (
        <div
          id={optionsId}
          role="group"
          aria-label="Motivo para llamar a caja"
          className="flex flex-col gap-1.5"
        >
          {CALL_REASONS.map((why) => (
            <Button
              key={why}
              type="button"
              variant="secondary"
              size="sm"
              disabled={sending}
              onClick={() => void call(why)}
              className="min-h-[44px] justify-start text-xs"
            >
              {CALL_REASON_LABELS[why]}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
