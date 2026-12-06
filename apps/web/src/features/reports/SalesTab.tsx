import {
  formatMoney,
  type ReportRange,
  type SalesByDayRow,
  type SalesByPaymentMethodRow,
  type SalesByProductRow,
} from '@tus-antojos/shared';
import { useSalesByDay, useSalesByPaymentMethod, useSalesByProduct } from './api';
import { formatReportDay, sumOf } from './format';
import { OrderDetailExport } from './OrderDetailExport';
import { ReportTable, type ReportColumn } from './ReportTable';

function dayColumns(maxTotal: number): ReportColumn<SalesByDayRow>[] {
  return [
    {
      header: 'Día',
      value: (r) => r.day,
      render: (r) => formatReportDay(r.day),
    },
    {
      header: 'Pedidos',
      value: (r) => r.ordersCount,
      align: 'right',
      total: (rows) => sumOf(rows, (r) => r.ordersCount),
    },
    {
      header: 'Subtotal (Bs)',
      value: (r) => r.subtotalCents,
      format: 'money',
      align: 'right',
      total: (rows) => formatMoney(sumOf(rows, (r) => r.subtotalCents)),
    },
    {
      header: 'Descuento (Bs)',
      value: (r) => r.discountCents,
      format: 'money',
      align: 'right',
      total: (rows) => formatMoney(sumOf(rows, (r) => r.discountCents)),
    },
    {
      header: 'Total (Bs)',
      value: (r) => r.totalCents,
      format: 'money',
      align: 'right',
      render: (r) => (
        <span className="flex items-center justify-end gap-2">
          {/* Barra proporcional al total del día (RE-D7: sin librería de gráficos). */}
          <span
            aria-hidden
            className="hidden h-2 w-24 overflow-hidden rounded-full bg-muted sm:block"
          >
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${maxTotal > 0 ? (r.totalCents / maxTotal) * 100 : 0}%` }}
            />
          </span>
          {formatMoney(r.totalCents)}
        </span>
      ),
      total: (rows) => formatMoney(sumOf(rows, (r) => r.totalCents)),
    },
    {
      header: 'Ticket promedio (Bs)',
      value: (r) => r.avgTicketCents,
      format: 'money',
      align: 'right',
      total: (rows) => {
        const count = sumOf(rows, (r) => r.ordersCount);
        return formatMoney(count > 0 ? Math.round(sumOf(rows, (r) => r.totalCents) / count) : 0);
      },
    },
    {
      header: 'Anulados',
      value: (r) => r.cancelledCount,
      align: 'right',
      total: (rows) => sumOf(rows, (r) => r.cancelledCount),
    },
    {
      header: 'Total anulado (Bs)',
      value: (r) => r.cancelledTotalCents,
      format: 'money',
      align: 'right',
      total: (rows) => formatMoney(sumOf(rows, (r) => r.cancelledTotalCents)),
    },
  ];
}

const productColumns: ReportColumn<SalesByProductRow>[] = [
  { header: 'Producto', value: (r) => r.productName },
  {
    header: 'Unidades',
    value: (r) => r.units,
    align: 'right',
    total: (rows) => sumOf(rows, (r) => r.units),
  },
  {
    header: 'Subtotal (Bs)',
    value: (r) => r.subtotalCents,
    format: 'money',
    align: 'right',
    total: (rows) => formatMoney(sumOf(rows, (r) => r.subtotalCents)),
  },
  {
    header: 'Descuento (Bs)',
    value: (r) => r.discountCents,
    format: 'money',
    align: 'right',
    total: (rows) => formatMoney(sumOf(rows, (r) => r.discountCents)),
  },
  {
    header: 'Total (Bs)',
    value: (r) => r.totalCents,
    format: 'money',
    align: 'right',
    total: (rows) => formatMoney(sumOf(rows, (r) => r.totalCents)),
  },
];

const METHOD_LABELS: Record<SalesByPaymentMethodRow['method'], string> = {
  efectivo: 'Efectivo',
  qr: 'QR',
};

const methodColumns: ReportColumn<SalesByPaymentMethodRow>[] = [
  { header: 'Método', value: (r) => METHOD_LABELS[r.method] },
  {
    header: 'Pedidos',
    value: (r) => r.ordersCount,
    align: 'right',
    total: (rows) => sumOf(rows, (r) => r.ordersCount),
  },
  {
    header: 'Total (Bs)',
    value: (r) => r.totalCents,
    format: 'money',
    align: 'right',
    total: (rows) => formatMoney(sumOf(rows, (r) => r.totalCents)),
  },
  {
    header: 'Anulados',
    value: (r) => r.cancelledCount,
    align: 'right',
    total: (rows) => sumOf(rows, (r) => r.cancelledCount),
  },
  {
    header: 'Total anulado (Bs)',
    value: (r) => r.cancelledTotalCents,
    format: 'money',
    align: 'right',
    total: (rows) => formatMoney(sumOf(rows, (r) => r.cancelledTotalCents)),
  },
  {
    header: 'Faltantes offline (Bs)',
    value: (r) => r.shortfallCents,
    format: 'money',
    align: 'right',
    total: (rows) => formatMoney(sumOf(rows, (r) => r.shortfallCents)),
  },
];

export function SalesTab({ range }: { range: ReportRange }) {
  const byDay = useSalesByDay(range);
  const byProduct = useSalesByProduct(range);
  const byMethod = useSalesByPaymentMethod(range);
  const maxTotal = Math.max(0, ...(byDay.data ?? []).map((r) => r.totalCents));

  return (
    <div className="flex flex-col gap-8">
      <OrderDetailExport range={range} />
      <ReportTable
        title="Ventas por día"
        description="Pedidos no anulados; los anulados se muestran aparte."
        csvName="ventas-por-dia"
        range={range}
        columns={dayColumns(maxTotal)}
        rows={byDay.data}
        rowKey={(r) => r.day}
        isPending={byDay.isPending}
        isError={byDay.isError}
        onRetry={() => void byDay.refetch()}
        emptyMessage="No hubo ventas en este rango."
      />
      <ReportTable
        title="Ventas por producto"
        description="Del más vendido al menos vendido, sin pedidos anulados."
        csvName="ventas-por-producto"
        range={range}
        columns={productColumns}
        rows={byProduct.data}
        rowKey={(r) => r.productId}
        isPending={byProduct.isPending}
        isError={byProduct.isError}
        onRetry={() => void byProduct.refetch()}
        emptyMessage="No hubo ventas en este rango."
      />
      <ReportTable
        title="Ventas por método de pago"
        description="Efectivo y QR sin anulados; los anulados y los faltantes de ventas offline van aparte."
        csvName="ventas-por-metodo"
        range={range}
        columns={methodColumns}
        rows={byMethod.data}
        rowKey={(r) => r.method}
        isPending={byMethod.isPending}
        isError={byMethod.isError}
        onRetry={() => void byMethod.refetch()}
        emptyMessage="No hubo ventas en este rango."
      />
    </div>
  );
}
