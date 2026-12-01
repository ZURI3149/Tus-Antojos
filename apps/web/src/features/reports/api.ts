import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ReportRange } from '@tus-antojos/shared';
import { useReportsReader } from './reader';

export const reportsKeys = {
  all: ['reports'] as const,
  salesByDay: (r: ReportRange) => ['reports', 'sales-by-day', r.from, r.to] as const,
  salesByProduct: (r: ReportRange) => ['reports', 'sales-by-product', r.from, r.to] as const,
  consumption: (r: ReportRange) => ['reports', 'consumption', r.from, r.to] as const,
  inventoryValue: ['reports', 'inventory-value'] as const,
  byMethod: (r: ReportRange) => ['reports', 'by-method', r.from, r.to] as const,
  cashSessions: (r: ReportRange) => ['reports', 'cash-sessions', r.from, r.to] as const,
  unassigned: (r: ReportRange) => ['reports', 'unassigned', r.from, r.to] as const,
};

// `keepPreviousData`: al cambiar el rango la tabla anterior sigue visible hasta que llega la nueva.

export function useSalesByDay(range: ReportRange) {
  const reader = useReportsReader();
  return useQuery({
    queryKey: reportsKeys.salesByDay(range),
    queryFn: () => reader.salesByDay(range),
    placeholderData: keepPreviousData,
  });
}

export function useSalesByProduct(range: ReportRange) {
  const reader = useReportsReader();
  return useQuery({
    queryKey: reportsKeys.salesByProduct(range),
    queryFn: () => reader.salesByProduct(range),
    placeholderData: keepPreviousData,
  });
}

export function useIngredientConsumption(range: ReportRange) {
  const reader = useReportsReader();
  return useQuery({
    queryKey: reportsKeys.consumption(range),
    queryFn: () => reader.ingredientConsumption(range),
    placeholderData: keepPreviousData,
  });
}

export function useInventoryValue() {
  const reader = useReportsReader();
  return useQuery({ queryKey: reportsKeys.inventoryValue, queryFn: () => reader.inventoryValue() });
}

export function useSalesByPaymentMethod(range: ReportRange) {
  const reader = useReportsReader();
  return useQuery({
    queryKey: reportsKeys.byMethod(range),
    queryFn: () => reader.salesByPaymentMethod(range),
    placeholderData: keepPreviousData,
  });
}

export function useCashSessionsReport(range: ReportRange) {
  const reader = useReportsReader();
  return useQuery({
    queryKey: reportsKeys.cashSessions(range),
    queryFn: () => reader.cashSessions(range),
    placeholderData: keepPreviousData,
  });
}

export function useUnassignedSales(range: ReportRange) {
  const reader = useReportsReader();
  return useQuery({
    queryKey: reportsKeys.unassigned(range),
    queryFn: () => reader.unassignedSales(range),
    placeholderData: keepPreviousData,
  });
}
