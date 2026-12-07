import { CALL_REASON_LABELS } from '@tus-antojos/shared';
import { useRef } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useSound } from './sound-state';
import { useOrderChangeListener, useSignalListener } from './use-signals';

/**
 * Avisos de la cocina en cualquier pantalla de la caja (SPEC-orders-realtime RT-D5): quedan
 * hasta cerrarlos y llevan a `/caja/pedidos`. El aviso de listo sale una sola vez por pedido.
 */
export function CashierAlerts() {
  const navigate = useNavigate();
  const announcedReady = useRef(new Set<string>());
  const { notify } = useSound();

  const alert = (id: string, message: string) => {
    notify();
    toast.info(message, {
      id,
      duration: Infinity,
      closeButton: true,
      // Arriba a la derecha: no tapan los indicadores de la franja ni el centro de la pantalla.
      position: 'top-right',
      action: { label: 'Ver pedidos', onClick: () => void navigate('/caja/pedidos') },
    });
  };

  useSignalListener((signal) => {
    if (signal.kind !== 'llamar') return;
    alert(
      `llamar-${signal.orderId}-${signal.reason}`,
      `Cocina: Pedido #${signal.orderNumber} — ${CALL_REASON_LABELS[signal.reason]}`,
    );
  });

  useOrderChangeListener((change) => {
    if (change.status !== 'listo' || announcedReady.current.has(change.id)) return;
    announcedReady.current.add(change.id);
    alert(`listo-${change.id}`, `Pedido #${change.orderNumber} listo para entregar`);
  });

  return null;
}
