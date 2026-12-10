import type { ReportRange } from '@tus-antojos/shared';
import { useSearchParams } from 'react-router';
import { PageHeader } from '@/components/page-header';
import { cn } from '@/lib/utils';
import { CashTab } from './CashTab';
import { ConsumptionTab } from './ConsumptionTab';
import { DateRangeFilter } from './DateRangeFilter';
import { InventoryTab } from './InventoryTab';
import { OrderDetailExport } from './OrderDetailExport';
import { rangeFromParams } from './range';
import { SalesTab } from './SalesTab';

const TABS = [
  { id: 'ventas', label: 'Ventas' },
  { id: 'caja', label: 'Caja' },
  { id: 'insumos', label: 'Insumos' },
  { id: 'inventario', label: 'Inventario' },
] as const;

type TabId = (typeof TABS)[number]['id'];

function isTab(value: string | null): value is TabId {
  return TABS.some((t) => t.id === value);
}

/** `/admin/reportes` (SPEC-reports): rango y pestaña viven en la URL. */
export function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const fromUrl = rangeFromParams(params);
  const { range } = fromUrl;
  const vista = params.get('vista');
  const tab: TabId = isTab(vista) ? vista : 'ventas';

  function setRange(next: ReportRange) {
    setParams((prev) => {
      const out = new URLSearchParams(prev);
      out.set('desde', next.from);
      out.set('hasta', next.to);
      return out;
    });
  }

  function setTab(next: TabId) {
    setParams((prev) => {
      const out = new URLSearchParams(prev);
      out.set('vista', next);
      return out;
    });
  }

  return (
    <section className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Panel"
        title="Reportes"
        description="Ventas, consumo de insumos e inventario del rango elegido (fechas de Bolivia)."
      />

      <DateRangeFilter range={range} onChange={setRange} />
      {!fromUrl.ok && (
        <p role="alert" className="text-sm text-destructive">
          {fromUrl.message}. Se muestra el día de hoy.
        </p>
      )}

      {/* Fuera de las pestañas: cambiar de pestaña no cancela la exportación (RW-07). */}
      <OrderDetailExport range={range} />

      <div
        role="tablist"
        aria-label="Reportes"
        className="relative flex gap-1 overflow-x-auto border-b [scrollbar-width:thin]"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-4 py-2 font-heading whitespace-nowrap text-xs tracking-wider uppercase transition-colors',
              tab === t.id
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'ventas' && <SalesTab range={range} />}
        {tab === 'caja' && <CashTab range={range} />}
        {tab === 'insumos' && <ConsumptionTab range={range} />}
        {tab === 'inventario' && <InventoryTab />}
      </div>
    </section>
  );
}
