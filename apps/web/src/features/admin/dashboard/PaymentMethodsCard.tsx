import { formatMoney, type PaymentMethod, type ReportRange } from '@tus-antojos/shared';
import { Banknote, QrCode, Wallet } from 'lucide-react';
import { useSalesByPaymentMethod } from '@/features/reports/api';
import { Panel, PanelQuery } from './Panel';

const METHODS: { method: PaymentMethod; label: string; icon: typeof Banknote }[] = [
  { method: 'efectivo', label: 'Efectivo', icon: Banknote },
  { method: 'qr', label: 'QR', icon: QrCode },
];

/** Cuánto entró hoy por cada método, y los anulados aparte. */
export function PaymentMethodsCard({ range }: { range: ReportRange }) {
  const methods = useSalesByPaymentMethod(range);
  return (
    <Panel title="Cobros de hoy" icon={Wallet}>
      <PanelQuery query={methods} what="los cobros de hoy" skeleton={2}>
        {(rows) => {
          const cancelled = rows.reduce((n, r) => n + r.cancelledCount, 0);
          const cancelledCents = rows.reduce((n, r) => n + r.cancelledTotalCents, 0);
          return (
            <div className="flex flex-col gap-3">
              <ul className="grid grid-cols-2 gap-3">
                {METHODS.map(({ method, label, icon: Icon }) => {
                  const row = rows.find((r) => r.method === method);
                  const count = row?.ordersCount ?? 0;
                  return (
                    <li key={method} className="flex flex-col gap-1 rounded-lg bg-secondary p-3">
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Icon aria-hidden className="size-4" />
                        {label}
                      </span>
                      <span className="font-heading text-lg font-semibold tabular-nums">
                        {formatMoney(row?.totalCents ?? 0)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {count} {count === 1 ? 'pedido' : 'pedidos'}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-muted-foreground">
                {cancelled === 0
                  ? 'Sin pedidos anulados hoy.'
                  : `${cancelled} ${cancelled === 1 ? 'anulado' : 'anulados'} por ${formatMoney(cancelledCents)} (fuera de los totales).`}
              </p>
            </div>
          );
        }}
      </PanelQuery>
    </Panel>
  );
}
