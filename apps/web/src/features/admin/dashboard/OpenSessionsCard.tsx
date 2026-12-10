import { formatMoney } from '@tus-antojos/shared';
import { LockKeyholeOpen } from 'lucide-react';
import { Link } from 'react-router';
import { useSessions } from '@/features/payments/api';
import { formatOrderTime } from '@/features/pos/format';
import { Panel, PanelQuery } from './Panel';

/** Turnos de caja abiertos ahora, con el efectivo que debería haber en cada caja. */
export function OpenSessionsCard({ today }: { today: string }) {
  const sessions = useSessions(today);
  return (
    <Panel
      title="Turnos abiertos"
      icon={LockKeyholeOpen}
      link={{ to: '/admin/turnos', label: 'Turnos' }}
    >
      <PanelQuery query={sessions} what="los turnos" skeleton={2}>
        {(rows) => {
          const open = rows.filter((s) => s.closedAt === null);
          if (open.length === 0) {
            return <p className="text-sm text-muted-foreground">No hay turnos abiertos.</p>;
          }
          return (
            <ul className="flex flex-col divide-y">
              {open.map((s) => (
                <li key={s.id} className="py-2 first:pt-0 last:pb-0">
                  <Link
                    to={`/admin/turnos/${s.id}`}
                    className="flex items-center justify-between gap-3 rounded-sm text-sm outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {s.cashierName ?? 'Sin nombre'}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        Desde las {formatOrderTime(s.openedAt)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-xs text-muted-foreground">Efectivo esperado</span>
                      <span className="font-heading font-semibold tabular-nums">
                        {formatMoney(s.expectedCashCents ?? s.openingCashCents)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          );
        }}
      </PanelQuery>
    </Panel>
  );
}
