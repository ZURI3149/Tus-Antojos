import { promotionStatus } from '@tus-antojos/shared';
import { CalendarDays, PackagePlus, Percent, ShoppingBag, TicketPercent } from 'lucide-react';
import { Link } from 'react-router';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { InventoryAlerts } from '@/features/inventory/InventoryAlerts';
import { toBoliviaDate } from '@/features/pos/format';
import { usePromotions } from '@/features/promotions/api';
import { ConnectedScreensCard } from '@/features/realtime/ConnectedScreensCard';
import { useSalesByDay } from '@/features/reports/api';
import { addDays } from '@/features/reports/range';
import { lastDays } from './dashboard/dashboard-data';
import { KitchenNowCard } from './dashboard/KitchenNowCard';
import { KpiCards, KpiCardsSkeleton } from './dashboard/KpiCards';
import { OpenSessionsCard } from './dashboard/OpenSessionsCard';
import { Panel, PanelQuery } from './dashboard/Panel';
import { PaymentMethodsCard } from './dashboard/PaymentMethodsCard';
import { SalesWeekChart } from './dashboard/SalesWeekChart';
import { TopProductsCard } from './dashboard/TopProductsCard';
import { useDashboardLive } from './dashboard/use-dashboard-live';

const WEEK = 7;

/**
 * Panel del admin: cómo va el día (fecha de Bolivia). Las secciones están en el menú lateral;
 * aquí van los números del día, la cocina y la caja, al día con el canal `pedidos`.
 */
export function AdminPage() {
  useDashboardLive();
  const today = toBoliviaDate();
  const todayRange = { from: today, to: today };
  const week = useSalesByDay({ from: addDays(today, -(WEEK - 1)), to: today });
  const days = week.data ? lastDays(week.data, today, WEEK) : undefined;

  return (
    <section className="flex flex-col gap-6 sm:gap-8">
      <PageHeader
        eyebrow="Panel"
        title="Administración"
        description="Cómo va el día: ventas, cocina y caja, al día en tiempo real."
        actions={<QuickActions />}
      />
      {week.isError ? (
        <Panel title="Indicadores de hoy" icon={CalendarDays}>
          <PanelQuery query={week} what="las ventas de la semana">
            {() => null}
          </PanelQuery>
        </Panel>
      ) : days ? (
        <KpiCards today={days[WEEK - 1]!} yesterday={days[WEEK - 2]!} />
      ) : (
        <KpiCardsSkeleton />
      )}

      <InventoryAlerts />

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel
          title="Ventas de los últimos 7 días"
          icon={CalendarDays}
          link={{ to: '/admin/reportes', label: 'Reportes' }}
          className="lg:col-span-2"
        >
          <PanelQuery query={week} what="las ventas de la semana" skeleton={5}>
            {(rows) => <SalesWeekChart days={lastDays(rows, today, WEEK)} />}
          </PanelQuery>
        </Panel>
        <KitchenNowCard />
      </div>

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        <TopProductsCard range={todayRange} />
        <PaymentMethodsCard range={todayRange} />
        <OpenSessionsCard today={today} />
      </div>

      <ConnectedScreensCard />
    </section>
  );
}

/** Lo que más se hace desde el panel, más el atajo a las promociones vigentes. */
function QuickActions() {
  const promotions = usePromotions();
  const vigentes = promotions.data?.filter((p) => promotionStatus(p) === 'vigente').length;
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="outline" size="sm">
        <Link to="/admin/compras/nueva">
          <ShoppingBag aria-hidden />
          Nueva compra
        </Link>
      </Button>
      <Button asChild variant="outline" size="sm">
        <Link to="/admin/productos/nuevo">
          <PackagePlus aria-hidden />
          Nuevo producto
        </Link>
      </Button>
      <Button asChild variant="outline" size="sm">
        <Link to="/admin/promociones/nueva">
          <TicketPercent aria-hidden />
          Nueva promoción
        </Link>
      </Button>
      <Button asChild variant="ghost" size="sm">
        <Link to="/admin/promociones">
          <Percent aria-hidden />
          Promociones
          {vigentes !== undefined && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-accent-foreground normal-case">
              {vigentes} {vigentes === 1 ? 'vigente' : 'vigentes'}
            </span>
          )}
        </Link>
      </Button>
    </div>
  );
}
