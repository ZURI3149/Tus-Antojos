import {
  formatMoney,
  formatQuantity,
  type IngredientConsumptionRow,
  type ReportRange,
} from '@tus-antojos/shared';
import { useIngredientConsumption } from './api';
import { sumOf } from './format';
import { ReportTable, type ReportColumn } from './ReportTable';

// En el CSV las cantidades van en la unidad base (número), con su unidad en otra columna.
const columns: ReportColumn<IngredientConsumptionRow>[] = [
  { header: 'Insumo', value: (r) => r.name },
  { header: 'Unidad', value: (r) => r.unit },
  {
    header: 'Consumo',
    value: (r) => r.consumedQuantity,
    align: 'right',
    render: (r) => formatQuantity(r.consumedQuantity, r.unit),
  },
  {
    header: 'Costo del consumo (Bs)',
    value: (r) => r.consumedCostCents,
    format: 'money',
    align: 'right',
    total: (rows) => formatMoney(sumOf(rows, (r) => r.consumedCostCents)),
  },
  {
    header: 'Merma',
    value: (r) => r.wasteQuantity,
    align: 'right',
    render: (r) => (r.wasteQuantity === 0 ? '—' : formatQuantity(r.wasteQuantity, r.unit)),
  },
  {
    header: 'Costo de la merma (Bs)',
    value: (r) => r.wasteCostCents,
    format: 'money',
    align: 'right',
    total: (rows) => formatMoney(sumOf(rows, (r) => r.wasteCostCents)),
  },
];

export function ConsumptionTab({ range }: { range: ReportRange }) {
  const consumption = useIngredientConsumption(range);
  return (
    <ReportTable
      title="Consumo de insumos"
      description="Lo que gastaron las ventas del rango (descontando anulaciones), al costo promedio. Las mermas van aparte."
      csvName="consumo-de-insumos"
      range={range}
      columns={columns}
      rows={consumption.data}
      rowKey={(r) => r.ingredientId}
      isPending={consumption.isPending}
      isError={consumption.isError}
      onRetry={() => void consumption.refetch()}
      emptyMessage="No hubo consumo ni mermas en este rango."
    />
  );
}
