import { QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Toaster } from '@/components/ui/sonner';
import type { AuthServices } from '@/features/auth/auth-context';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ProductImageStorageContext, type ProductImageStorage } from '@/features/catalog/images';
import { CatalogReaderContext, type CatalogReader } from '@/features/catalog/reader';
import { InventoryReaderContext, type InventoryReader } from '@/features/inventory/reader';
import { CashSessionsReaderContext, type CashSessionsReader } from '@/features/payments/reader';
import { OrdersReaderContext, type OrdersReader } from '@/features/pos/reader';
import { PromotionsReaderContext, type PromotionsReader } from '@/features/promotions/reader';
import { ReportsReaderContext, type ReportsReader } from '@/features/reports/reader';
import type { ApiClient } from '@/lib/api-client';
import { ApiContext } from '@/lib/api-context';
import type { Outbox } from '@/lib/offline/outbox';
import type { SnapshotStore } from '@/lib/offline/snapshots';
import type { PrinterTransport } from '@/lib/escpos/transports/types';
import { createQueryClient } from '@/lib/query-client';
import { OutboxProvider } from './OutboxProvider';
import { ChimeContext, type Chime } from '@/features/realtime/chime';
import { OrdersRealtimeContext, type OrdersRealtime } from '@/features/realtime/orders-realtime';
import { PrintersContext } from './printers-context';
import { SnapshotsContext } from './snapshots-context';

/** Dependencias externas de la app (reales en main.tsx, falsas en pruebas). */
export interface AppServices extends AuthServices {
  api: ApiClient;
  /** Lecturas del catálogo (Supabase + RLS). */
  catalog: CatalogReader;
  /** Fotos de productos (Supabase Storage). */
  productImages: ProductImageStorage;
  /** Lecturas de inventario (Supabase + RLS). */
  inventory: InventoryReader;
  /** Lecturas de promociones (Supabase + RLS). */
  promotions: PromotionsReader;
  /** Lecturas de pedidos (Supabase + RLS). */
  orders: OrdersReader;
  /** Lecturas de turnos de caja (Supabase + RLS). */
  cashSessions: CashSessionsReader;
  /** Reportes del admin (funciones `report_*`, Supabase + RLS). */
  reports: ReportsReader;
  /** Canal `pedidos` de Realtime (SPEC-orders-realtime). */
  ordersRealtime: OrdersRealtime;
  chime: Chime;
  /** Cola de pedidos cobrados sin conexión (IndexedDB). */
  outbox: Outbox;
  /** Última lectura del catálogo para la caja sin red (IndexedDB). */
  snapshots: SnapshotStore;
  /** Formas de imprimir tickets disponibles en esta app (navegador, simulada…). */
  printers: PrinterTransport[];
}

export function AppProviders({
  services,
  children,
}: {
  services: AppServices;
  children: ReactNode;
}) {
  // Un QueryClient por árbol montado (evita compartir caché entre pruebas).
  const [queryClient] = useState(createQueryClient);

  return (
    <QueryClientProvider client={queryClient}>
      <ApiContext.Provider value={services.api}>
        <CatalogReaderContext.Provider value={services.catalog}>
          <ProductImageStorageContext.Provider value={services.productImages}>
            <InventoryReaderContext.Provider value={services.inventory}>
              <PromotionsReaderContext.Provider value={services.promotions}>
                <OrdersReaderContext.Provider value={services.orders}>
                  <CashSessionsReaderContext.Provider value={services.cashSessions}>
                    <ReportsReaderContext.Provider value={services.reports}>
                      <OrdersRealtimeContext.Provider value={services.ordersRealtime}>
                        <ChimeContext.Provider value={services.chime}>
                          <SnapshotsContext.Provider value={services.snapshots}>
                            <PrintersContext.Provider value={services.printers}>
                              <AuthProvider services={services}>
                                <OutboxProvider outbox={services.outbox}>{children}</OutboxProvider>
                              </AuthProvider>
                            </PrintersContext.Provider>
                          </SnapshotsContext.Provider>
                        </ChimeContext.Provider>
                      </OrdersRealtimeContext.Provider>
                    </ReportsReaderContext.Provider>
                  </CashSessionsReaderContext.Provider>
                </OrdersReaderContext.Provider>
              </PromotionsReaderContext.Provider>
            </InventoryReaderContext.Provider>
          </ProductImageStorageContext.Provider>
        </CatalogReaderContext.Provider>
      </ApiContext.Provider>
      <Toaster richColors position="top-center" />
    </QueryClientProvider>
  );
}
