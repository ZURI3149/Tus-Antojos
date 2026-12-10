import { useMemo, useState } from 'react';
import { CloudOff, History, LockKeyhole } from 'lucide-react';
import { Link, Navigate } from 'react-router';
import { toast } from 'sonner';
import { formatMoney } from '@tus-antojos/shared';
import { PageHeader } from '@/components/page-header';
import { useOpenSession } from '@/features/payments/api';
import { useNetworkStatus } from '@/lib/offline/use-network-status';
import { CartSidebar } from './CartSidebar';
import { CheckoutDialog, type CheckoutResult } from './CheckoutDialog';
import { MobileCartBar } from './MobileCartBar';
import { PosNav } from './PosNav';
import { ProductGrid } from './ProductGrid';
import { useCart } from './use-cart';
import { usePrintTicket } from './use-print-ticket';
import { formatSnapshotDate, usePosCatalog } from './use-pos-catalog';

export function PosPage() {
  const catalog = usePosCatalog();
  const { categories, products, promotions } = catalog;

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const { printTicket, autoPrint } = usePrintTicket();

  const cart = useCart(products, promotions);

  const cartQuantities = useMemo(() => {
    return new Map(cart.items.map((i) => [i.productId, i.quantity]));
  }, [cart.items]);

  const handleCheckoutSuccess = ({ label, changeCents, queued, ticket }: CheckoutResult) => {
    // La impresión nunca bloquea la venta: ya está registrada (o en la cola).
    if (autoPrint) void printTicket(ticket);
    const changeMsg = changeCents > 0 ? ` · Cambio: ${formatMoney(changeCents)}` : '';
    if (queued) {
      toast.info(`Pedido ${label} guardado sin conexión${changeMsg}`, {
        description: 'Pendiente de sincronizar: se enviará solo al volver la conexión.',
        duration: 6000,
      });
    } else {
      toast.success(`Pedido ${label} registrado con éxito${changeMsg}`, { duration: 5000 });
    }
    cart.clearCart();
    setCheckoutOpen(false);
  };

  const isLoading = catalog.source === 'loading';

  // PA-D1: con red se vende dentro de un turno abierto. Sin red se vende igual (PA-D8).
  const openSession = useOpenSession();
  const online = useNetworkStatus();
  const needsSession = online && openSession.isSuccess && openSession.data === null;
  // Con productos en el carrito no se redirige (se perderían): se avisa.
  if (needsSession && cart.items.length === 0) return <Navigate to="/caja/turno" replace />;

  return (
    <section className="flex flex-col gap-6 max-md:pb-20">
      <div className="flex flex-col gap-4">
        <PageHeader
          eyebrow="Punto de venta"
          title="Caja"
          description="Selecciona los productos y procesa el cobro en efectivo o QR."
        />
        <PosNav />
      </div>

      {needsSession && (
        <p
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm"
        >
          <LockKeyhole aria-hidden className="size-4 shrink-0" />
          No tienes un turno de caja abierto: ábrelo para poder cobrar.
          <Link to="/caja/turno" className="font-medium text-primary underline">
            Abrir turno
          </Link>
        </p>
      )}

      {catalog.source === 'snapshot' && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"
        >
          <History aria-hidden className="size-4 shrink-0" />
          Catálogo del {formatSnapshotDate(catalog.savedAt)}: sin conexión se usan los precios y
          promociones de la última lectura. Al sincronizar, el sistema confirma el total.
        </p>
      )}

      {/*
        Celular: catálogo y, debajo, el carrito (con la barra inferior para llegar a él).
        Desde tablet: catálogo a la izquierda y carrito fijo a la derecha.
      */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_19rem] lg:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0">
          {catalog.source === 'none' ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-12 text-center text-muted-foreground">
              <CloudOff aria-hidden className="size-8 opacity-50" />
              <p className="text-sm font-medium">
                Conéctate a internet una vez para cargar el catálogo
              </p>
              <p className="text-xs">
                Después la caja podrá vender sin conexión con la última lectura guardada.
              </p>
            </div>
          ) : (
            <ProductGrid
              products={products}
              categories={categories}
              promotions={promotions}
              cartQuantities={cartQuantities}
              onAddToCart={cart.addItem}
              isLoading={isLoading}
            />
          )}
        </div>

        <div id="pedido-actual" className="scroll-mt-20">
          <CartSidebar cart={cart} onCheckout={() => setCheckoutOpen(true)} />
        </div>
      </div>

      <MobileCartBar
        items={cart.totalItems}
        totalCents={cart.pricedCart.totalCents}
        targetId="pedido-actual"
      />

      {/* Diálogo nativo modal de cobro */}
      <CheckoutDialog
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        cart={cart}
        onSuccess={handleCheckoutSuccess}
      />
    </section>
  );
}
