import { formatMoney, type CashSessionReportRow, type ReportRange } from '@tus-antojos/shared';
import { Link } from 'react-router';
import { differenceClass } from '@/features/payments/session-format';
import { formatOrderTime, toBoliviaDate } from '@/features/pos/format';
import { useCashSessionsReport, useUnassignedSales } from './api';
import { sumOf } from './format';
import { ReportTable, type ReportColumn } from './ReportTable';

const when = (iso: string) => `${toBoliviaDate(iso)} ${formatOrderTime(iso)}`;

const columns: ReportColumn<CashSessionReportRow>[] = [
  {
    header: 'Cajero',
    value: (r) => r.cashierName ?? '',
    render: (r) => (
      <Link to={`/admin/turnos/${r.cashSessionId}`} className="font-medium text-primary">
        {r.cashierName ?? 'Sin nombre'}
      </Link>
    ),
  },
  { header: 'Apertura', value: (r) => when(r.openedAt) },
  {
    header: 'Cierre',
    value: (r) => when(r.closedAt) + (r.closedByName ? ` (por ${r.closedByName})` : ''),
  },
  {
    header: 'Inicial (Bs)',
    value: (r) => r.openingCashCents,
    format: 'money',
    align: 'right',
  },
  {
    header: 'Esperado (Bs)',
    value: (r) => r.expectedCashCents,
    format: 'money',
    align: 'right',
    total: (rows) => formatMoney(sumOf(rows, (r) => r.expectedCashCents)),
  },
  {
    header: 'Contado (Bs)',
    value: (r) => r.countedCashCents,
    format: 'money',
    align: 'right',
    total: (rows) => formatMoney(sumOf(rows, (r) => r.countedCashCents)),
  },
  {
    header: 'Diferencia (Bs)',
    value: (r) => r.differenceCents,
    format: 'money',
    align: 'right',
    render: (r) => (
      <span className={differenceClass(r.differenceCents)}>{formatMoney(r.differenceCents)}</span>
    ),
    total: (rows) => {
      const total = sumOf(rows, (r) => r.differenceCents);
      return <span className={differenceClass(total)}>{formatMoney(total)}</span>;
    },
  },
  {
    header: 'Después del cierre (Bs)',
    value: (r) => r.postCloseTotalCents,
    format: 'money',
    align: 'right',
    render: (r) =>
      r.postCloseCount > 0 ? `${r.postCloseCount} · ${formatMoney(r.postCloseTotalCents)}` : '—',
  },
];

/** Pestaña *Caja*: cierres de turno del rango y las ventas sin turno (RE-D6, CE-10). */
export function CashTab({ range }: { range: ReportRange }) {
  const sessions = useCashSessionsReport(range);
  const unassigned = useUnassignedSales(range);

  return (
    <div className="flex flex-col gap-6">
      <ReportTable
        title="Cierres de caja"
        description="Turnos cerrados en el rango, con la foto del cierre. Los turnos abiertos están en Turnos de caja."
        csvName="cierres-de-caja"
        range={range}
        columns={columns}
        rows={sessions.data}
        rowKey={(r) => r.cashSessionId}
        isPending={sessions.isPending}
        isError={sessions.isError}
        onRetry={() => void sessions.refetch()}
        emptyMessage="No se cerró ningún turno en este rango."
      />
      <section aria-label="Ventas sin turno" className="rounded-md border bg-card p-4 shadow-xs">
        <h2 className="font-heading text-base tracking-[0.12em] uppercase">Ventas sin turno</h2>
        <p className="text-sm text-muted-foreground">
          Ventas offline hechas sin un turno abierto: no entran en ningún arqueo.
        </p>
        {unassigned.isPending ? (
          <p className="mt-2 text-sm text-muted-foreground">Cargando…</p>
        ) : unassigned.isError ? (
          <p role="alert" className="mt-2 text-sm text-destructive">
            No se pudieron cargar las ventas sin turno.
          </p>
        ) : (
          <dl className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted-foreground uppercase">Pedidos</dt>
              <dd className="font-heading text-xl font-semibold">{unassigned.data.ordersCount}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground uppercase">Total</dt>
              <dd className="font-heading text-xl font-semibold">
                {formatMoney(unassigned.data.totalCents)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground uppercase">En efectivo</dt>
              <dd className="font-heading text-xl font-semibold">
                {formatMoney(unassigned.data.cashTotalCents)}
              </dd>
            </div>
          </dl>
        )}
      </section>
    </div>
  );
}
