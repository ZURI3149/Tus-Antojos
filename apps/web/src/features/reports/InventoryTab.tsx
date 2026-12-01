import {
  formatMoney,
  formatQuantity,
  formatUnitCost,
  type InventoryValueRow,
} from '@tus-antojos/shared';
import { toBoliviaDate } from '@/features/pos/format';
import { useInventoryValue } from './api';
import { sumOf } from './format';
import { ReportTable, type ReportColumn } from './ReportTable';

const columns: ReportColumn<InventoryValueRow>[] = [
  {
    header: 'Insumo',
    value: (r) => r.name,
    render: (r) => (
      <span className="flex flex-wrap items-center gap-2">
        {r.name}
        {r.belowMin && (
          <span className="rounded-full bg-destructive/10 px-2 py-0.5 font-heading text-[0.7rem] font-semibold tracking-wide text-destructive uppercase">
            Bajo mínimo
          </span>
        )}
      </span>
    ),
  },
  { header: 'Unidad', value: (r) => r.unit },
  {
    header: 'Stock',
    value: (r) => r.stock,
    align: 'right',
    render: (r) => formatQuantity(r.stock, r.unit),
  },
  {
    header: 'Mínimo',
    value: (r) => r.minQuantity,
    align: 'right',
    render: (r) => (r.minQuantity === 0 ? '—' : formatQuantity(r.minQuantity, r.unit)),
  },
  {
    header: 'Costo promedio',
    // En el CSV, el costo por unidad base con coma decimal ("0,800000").
    value: (r) => r.avgUnitCost.replace('.', ','),
    align: 'right',
    render: (r) => formatUnitCost(r.avgUnitCost, r.unit),
  },
  {
    header: 'Valor (Bs)',
    value: (r) => r.valueCents,
    format: 'money',
    align: 'right',
    total: (rows) => formatMoney(sumOf(rows, (r) => r.valueCents)),
  },
];

// En el CSV, "Bajo mínimo" va en su propia columna; en pantalla es la etiqueta junto al nombre.
const csvColumns: ReportColumn<InventoryValueRow>[] = [
  ...columns,
  { header: 'Bajo mínimo', value: (r) => (r.belowMin ? 'sí' : 'no') },
];

export function InventoryTab() {
  const inventory = useInventoryValue();
  const rows = inventory.data;
  const below = rows?.filter((r) => r.belowMin).length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      {rows && (
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-md border bg-card p-4 shadow-xs">
            <dt className="text-xs text-muted-foreground uppercase">Valor del inventario</dt>
            <dd className="font-heading text-2xl font-semibold">
              {formatMoney(sumOf(rows, (r) => r.valueCents))}
            </dd>
          </div>
          <div className="rounded-md border bg-card p-4 shadow-xs">
            <dt className="text-xs text-muted-foreground uppercase">Insumos bajo su mínimo</dt>
            <dd className="font-heading text-2xl font-semibold">{below}</dd>
          </div>
        </dl>
      )}
      <ReportTable
        title="Valor del inventario"
        description="Foto de ahora, no del rango elegido: stock × costo promedio (un stock negativo vale 0)."
        csvName={`inventario_${toBoliviaDate()}`}
        range={null}
        columns={columns}
        csvColumns={csvColumns}
        rows={rows}
        rowKey={(r) => r.ingredientId}
        isPending={inventory.isPending}
        isError={inventory.isError}
        onRetry={() => void inventory.refetch()}
        emptyMessage="No hay insumos registrados."
      />
    </div>
  );
}
