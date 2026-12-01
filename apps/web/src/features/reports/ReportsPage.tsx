import { formatMoney } from '@tus-antojos/shared';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Ban, Cpu, DollarSign, Download, PackageMinus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { useProducts } from '@/features/catalog/api';
import { usePurchases, useStock } from '@/features/inventory/api';
import { csvFilename, downloadCsv } from '@/features/inventory/worker/download';
import type {
  ExportCsvInput,
  PortionStatus,
  ProductPortions,
} from '@/features/inventory/worker/inventory-tasks';
import { useInventoryWorker } from '@/features/inventory/worker/use-inventory-worker';
import { notifyError } from '@/lib/notify-error';
import { cn } from '@/lib/utils';

/** Compras que entran al CSV (las más recientes). */
const PURCHASES_EXPORT_LIMIT = 200;

const TABS = [
  { id: 'inventario', label: 'Inventario', ready: true },
  { id: 'ventas', label: 'Ventas', ready: false },
  { id: 'cierres', label: 'Cierres de caja', ready: false },
] as const;

export function ReportsPage() {
  return (
    <section className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Reportes"
        title="Reportes"
        description="Resumen del negocio y descargas en CSV para abrir en Excel."
      />
      <nav aria-label="Reportes" className="flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <span
            key={tab.id}
            aria-current={tab.ready ? 'page' : undefined}
            className={cn(
              'rounded-full border px-4 py-1.5 font-heading text-xs tracking-[0.12em] uppercase',
              tab.ready
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-dashed text-muted-foreground',
            )}
          >
            {tab.label}
            {!tab.ready && ' · Próximamente'}
          </span>
        ))}
      </nav>
      <InventoryReport />
    </section>
  );
}

function SummaryCard({
  icon,
  label,
  value,
  tone = 'default',
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  tone?: 'default' | 'warning' | 'danger';
}) {
  return (
    <div className="flex items-center gap-4 rounded-lg border bg-card p-4">
      <span
        className={cn(
          'flex size-11 items-center justify-center rounded-full',
          tone === 'default' && 'bg-secondary text-primary',
          tone === 'warning' && 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
          tone === 'danger' && 'bg-destructive/10 text-destructive',
        )}
      >
        {icon}
      </span>
      <div>
        <p className="font-heading text-xs tracking-wider text-muted-foreground uppercase">
          {label}
        </p>
        <p className="font-heading text-2xl font-bold">{value}</p>
      </div>
    </div>
  );
}

const PORTION_BADGE: Record<PortionStatus, { label: string; className: string }> = {
  agotado: { label: 'Agotado', className: 'bg-destructive/10 text-destructive' },
  pocas: {
    label: 'Pocas',
    className: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  },
  ok: {
    label: 'Disponible',
    className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  },
  sin_receta: { label: 'Sin receta', className: 'bg-secondary text-muted-foreground' },
};

function InventoryReport() {
  const runInWorker = useInventoryWorker();
  const stockQuery = useStock();
  const productsQuery = useProducts();
  const purchasesQuery = usePurchases(PURCHASES_EXPORT_LIMIT);
  const [exporting, setExporting] = useState<string | null>(null);

  const stock = stockQuery.data;
  const products = productsQuery.data;

  // El análisis lo calcula el Web Worker; se repite cuando cambian el stock o los productos.
  const analysisQuery = useQuery({
    queryKey: [
      'reports',
      'inventory-analysis',
      stockQuery.dataUpdatedAt,
      productsQuery.dataUpdatedAt,
    ],
    queryFn: async () => {
      const start = performance.now();
      const result = await runInWorker('analyze', { stock: stock!, products: products! });
      return { result, ms: performance.now() - start };
    },
    enabled: Boolean(stock && products),
  });

  const analysis = analysisQuery.data?.result;

  async function exportReport(name: string, input: ExportCsvInput) {
    setExporting(name);
    try {
      const csv = await runInWorker('exportCsv', input);
      downloadCsv(csvFilename(name), csv);
    } catch (error) {
      notifyError(error);
    } finally {
      setExporting(null);
    }
  }

  const loadError = stockQuery.isError || productsQuery.isError || analysisQuery.isError;

  return (
    <div className="flex flex-col gap-6">
      {loadError && (
        <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          No se pudo preparar el reporte de inventario.
        </p>
      )}
      {!analysis && !loadError && (
        <p className="text-sm text-muted-foreground">Calculando reporte de inventario…</p>
      )}

      {analysis && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard
              icon={<DollarSign className="size-5" />}
              label="Valor del inventario"
              value={formatMoney(analysis.totalValueCents)}
            />
            <SummaryCard
              icon={<AlertTriangle className="size-5" />}
              label="Insumos en alerta"
              value={analysis.alertCount}
              tone={analysis.alertCount > 0 ? 'warning' : 'default'}
            />
            <SummaryCard
              icon={<Ban className="size-5" />}
              label="Productos agotados"
              value={analysis.soldOutCount}
              tone={analysis.soldOutCount > 0 ? 'danger' : 'default'}
            />
            <SummaryCard
              icon={<PackageMinus className="size-5" />}
              label="Con pocas porciones"
              value={analysis.lowCount}
              tone={analysis.lowCount > 0 ? 'warning' : 'default'}
            />
          </div>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Cpu aria-hidden className="size-3.5" />
            Calculado en segundo plano por el Web Worker en{' '}
            {(analysisQuery.data?.ms ?? 0).toFixed(1)} ms.
          </p>
        </>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={!stock || exporting !== null}
          onClick={() => stock && void exportReport('stock', { report: 'stock', rows: stock })}
        >
          <Download aria-hidden />
          Stock (CSV)
        </Button>
        <Button
          variant="outline"
          disabled={!purchasesQuery.data || exporting !== null}
          onClick={() =>
            purchasesQuery.data &&
            void exportReport('compras', { report: 'purchases', rows: purchasesQuery.data })
          }
        >
          <Download aria-hidden />
          Compras (CSV)
        </Button>
        <Button
          variant="outline"
          disabled={!analysis || exporting !== null}
          onClick={() =>
            analysis &&
            void exportReport('porciones', { report: 'portions', rows: analysis.products })
          }
        >
          <Download aria-hidden />
          Porciones (CSV)
        </Button>
      </div>

      {analysis && <PortionsTable rows={analysis.products} />}
    </div>
  );
}

function PortionsTable({ rows }: { rows: ProductPortions[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No hay productos activos.</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <h2 className="font-heading text-sm tracking-[0.12em] uppercase">Porciones disponibles</h2>
      <p className="text-sm text-muted-foreground">
        Cuántas porciones de cada producto alcanzan con el stock actual, según su receta.
      </p>
      <div
        tabIndex={0}
        role="region"
        aria-label="Porciones disponibles por producto"
        className="overflow-x-auto rounded-md border bg-card"
      >
        <table className="w-full text-sm">
          <thead className="border-b bg-secondary text-left">
            <tr>
              <th className="px-3 py-2 font-medium">Producto</th>
              <th className="px-3 py-2 font-medium">Porciones</th>
              <th className="px-3 py-2 font-medium">Insumo que limita</th>
              <th className="px-3 py-2 font-medium">Costo por porción</th>
              <th className="px-3 py-2 font-medium">Precio</th>
              <th className="px-3 py-2 font-medium">Margen</th>
              <th className="px-3 py-2 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.productId}>
                <td className="px-3 py-2 font-medium">{row.productName}</td>
                <td className="px-3 py-2 font-mono">{row.portions ?? '—'}</td>
                <td className="px-3 py-2">{row.limitingIngredient ?? '—'}</td>
                <td className="px-3 py-2 font-mono">{formatMoney(row.costCents)}</td>
                <td className="px-3 py-2 font-mono">{formatMoney(row.priceCents)}</td>
                <td className="px-3 py-2 font-mono">{formatMoney(row.marginCents)}</td>
                <td className="px-3 py-2">
                  <span
                    className={cn(
                      'inline-flex rounded-full px-2 py-0.5 font-heading text-xs tracking-wider uppercase',
                      PORTION_BADGE[row.status].className,
                    )}
                  >
                    {PORTION_BADGE[row.status].label}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
