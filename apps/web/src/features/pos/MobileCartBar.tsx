import { ShoppingBag } from 'lucide-react';
import { formatMoney } from '@tus-antojos/shared';

/**
 * Solo en celular: el carrito queda debajo del catálogo, así que una barra fija abajo muestra
 * el total y lleva al carrito para revisar y cobrar.
 */
export function MobileCartBar({
  items,
  totalCents,
  targetId,
}: {
  items: number;
  totalCents: number;
  targetId: string;
}) {
  if (items === 0) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden">
      <a
        href={`#${targetId}`}
        onClick={(e) => {
          e.preventDefault();
          const target = document.getElementById(targetId);
          target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          target?.querySelector<HTMLElement>('[aria-label="Carrito de pedido actual"]')?.focus();
        }}
        className="flex min-h-12 items-center justify-between gap-3 rounded-md bg-soft px-4 font-heading text-sm font-semibold text-soft-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex items-center gap-2">
          <ShoppingBag aria-hidden className="size-5" />
          Ver pedido ({items} {items === 1 ? 'ítem' : 'ítems'})
        </span>
        <span className="tabular-nums">{formatMoney(totalCents)}</span>
      </a>
    </div>
  );
}
