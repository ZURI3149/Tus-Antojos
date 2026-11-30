import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  paymentRuleMessage,
  type CashSession,
  type CloseCashSessionInput,
  type OpenCashSessionInput,
} from '@tus-antojos/shared';
import { useAuth } from '@/features/auth/auth-context';
import type { ApiError } from '@/lib/api-client';
import { useApi } from '@/lib/api-context';
import { notifyError } from '@/lib/notify-error';
import { useCashSessionsReader } from './reader';

export const paymentsKeys = {
  all: ['cash-sessions'] as const,
  open: (cashierId: string | undefined) => ['cash-sessions', 'open', cashierId] as const,
};

/** Mensaje en español de un error de turnos o pagos (con el detalle que traiga). */
export function describePaymentError(error: ApiError): string {
  return (error.reason && paymentRuleMessage(error.reason)) || error.message;
}

export const notifyPaymentError = (error: unknown) => notifyError(error, describePaymentError);

/** Turno abierto del usuario con sesión, con totales en vivo (se refrescan cada 30 s). */
export function useOpenSession() {
  const reader = useCashSessionsReader();
  const userId = useAuth().session?.user.id;
  return useQuery({
    queryKey: paymentsKeys.open(userId),
    queryFn: () => reader.openSession(userId as string),
    enabled: Boolean(userId),
    refetchInterval: 30_000,
  });
}

export function useOpenCashSession() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: OpenCashSessionInput) => api.post<CashSession>('/cash-sessions', input),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: paymentsKeys.all }),
  });
}

export function useCloseCashSession() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CloseCashSessionInput }) =>
      api.post<CashSession>(`/cash-sessions/${id}/close`, input),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: paymentsKeys.all }),
  });
}

export const adminSessionsKeys = {
  list: (closedOn: string) => ['cash-sessions', 'list', closedOn] as const,
  detail: (id: string) => ['cash-sessions', 'detail', id] as const,
  orders: (id: string) => ['cash-sessions', 'orders', id] as const,
  withoutSession: (day: string) => ['cash-sessions', 'without-session', day] as const,
};

/** Admin: turnos abiertos y los cerrados ese día. */
export function useSessions(closedOn: string) {
  const reader = useCashSessionsReader();
  return useQuery({
    queryKey: adminSessionsKeys.list(closedOn),
    queryFn: () => reader.sessions({ closedOn }),
  });
}

export function useSession(id: string) {
  const reader = useCashSessionsReader();
  return useQuery({ queryKey: adminSessionsKeys.detail(id), queryFn: () => reader.session(id) });
}

export function useSessionOrders(id: string) {
  const reader = useCashSessionsReader();
  return useQuery({
    queryKey: adminSessionsKeys.orders(id),
    queryFn: () => reader.sessionOrders(id),
  });
}

export function useOrdersWithoutSession(businessDate: string) {
  const reader = useCashSessionsReader();
  return useQuery({
    queryKey: adminSessionsKeys.withoutSession(businessDate),
    queryFn: () => reader.ordersWithoutSession(businessDate),
  });
}
