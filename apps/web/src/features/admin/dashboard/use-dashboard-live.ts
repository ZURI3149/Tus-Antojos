import { useQueryClient } from '@tanstack/react-query';
import { reportsKeys } from '@/features/reports/api';
import { useOrderChangeListener } from '@/features/realtime/use-signals';

/** Prefijo de las listas de turnos de `/admin/turnos` (adminSessionsKeys.list). */
const SESSION_LISTS = ['cash-sessions', 'list'] as const;

/**
 * Con cada pedido creado, entregado o anulado (canal `pedidos`), el panel vuelve a pedir los
 * reportes y los turnos. Los pedidos ya los refresca OrdersRealtimeProvider.
 */
export function useDashboardLive() {
  const queryClient = useQueryClient();
  useOrderChangeListener(() => {
    void queryClient.invalidateQueries({ queryKey: reportsKeys.all });
    void queryClient.invalidateQueries({ queryKey: SESSION_LISTS });
  });
}
