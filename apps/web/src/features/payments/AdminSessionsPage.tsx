import { formatMoney } from '@tus-antojos/shared';
import { Eye } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatOrderTime, toBoliviaDate } from '@/features/pos/format';
import { cn } from '@/lib/utils';
import { useOrdersWithoutSession, useSessions } from './api';
import { differenceClass } from './session-format';

const th = 'px-3.5 py-3 font-semibold';
const td = 'px-3.5 py-2.5';
const num = 'text-right font-mono tabular-nums';

/** `/admin/turnos`: turnos abiertos, cerrados del día y ventas sin turno (SPEC-payments PA7). */
export function AdminSessionsPage() {
  const [day, setDay] = useState(toBoliviaDate());
  const sessions = useSessions(day);
  const withoutSession = useOrdersWithoutSession(day);

  return (
    <section className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Panel"
        title="Turnos de caja"
        description="Turnos abiertos y cierres del día, con el esperado, lo contado y la diferencia."
      />

      <div className="flex flex-wrap items-end gap-3 rounded-md border bg-card p-4 shadow-xs">
        <label className="flex flex-col gap-1.5 font-heading text-xs font-medium tracking-wide">
          Día
          <Input
            type="date"
            value={day}
            onChange={(e) => e.target.value && setDay(e.target.value)}
            className="h-9 w-40 text-xs"
          />
        </label>
        <Button type="button" variant="outline" size="sm" onClick={() => setDay(toBoliviaDate())}>
          Hoy
        </Button>
        <p className="text-xs text-muted-foreground">
          Se muestran todos los turnos abiertos y los cerrados ese día.
        </p>
      </div>

      {sessions.isPending ? (
        <p className="text-sm text-muted-foreground">Cargando turnos…</p>
      ) : sessions.isError ? (
        <div role="alert" className="flex items-center gap-3 text-sm">
          No se pudieron cargar los turnos.
          <Button size="sm" variant="outline" onClick={() => void sessions.refetch()}>
            Reintentar
          </Button>
        </div>
      ) : sessions.data.length === 0 ? (
        <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          No hay turnos abiertos ni cerrados ese día.
        </p>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Turnos"
          className="relative overflow-x-auto rounded-md border bg-card shadow-xs"
        >
          <table className="w-full text-sm">
            <thead className="border-b bg-secondary text-left font-heading text-xs tracking-wider uppercase">
              <tr>
                <th className={th}>Cajero</th>
                <th className={th}>Apertura</th>
                <th className={th}>Estado</th>
                <th className={cn(th, 'text-right')}>Esperado</th>
                <th className={cn(th, 'text-right')}>Contado</th>
                <th className={cn(th, 'text-right')}>Diferencia</th>
                <th className={cn(th, 'text-right')}>Después del cierre</th>
                <th className={cn(th, 'text-right')}>Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {sessions.data.map((s) => {
                const open = s.closedAt === null;
                const name = s.cashierName ?? 'Sin nombre';
                return (
                  <tr key={s.id} className="hover:bg-muted/40">
                    <td className={td}>{name}</td>
                    <td className={cn(td, 'font-mono text-xs')}>
                      {toBoliviaDate(s.openedAt)} {formatOrderTime(s.openedAt)}
                    </td>
                    <td className={td}>
                      {open ? (
                        <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          Abierto
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Cerrado {formatOrderTime(s.closedAt!)}
                          {s.closedBy !== s.cashierId && s.closedByName
                            ? ` por ${s.closedByName}`
                            : ''}
                        </span>
                      )}
                    </td>
                    <td className={cn(td, num)}>
                      {formatMoney(open ? s.totals.expectedCashCents : (s.expectedCashCents ?? 0))}
                    </td>
                    <td className={cn(td, num)}>
                      {open ? '—' : formatMoney(s.countedCashCents ?? 0)}
                    </td>
                    <td className={cn(td, num, !open && differenceClass(s.differenceCents ?? 0))}>
                      {open ? '—' : formatMoney(s.differenceCents ?? 0)}
                    </td>
                    <td className={cn(td, num)}>
                      {s.totals.postCloseCount > 0
                        ? `${s.totals.postCloseCount} · ${formatMoney(s.totals.postCloseTotalCents)}`
                        : '—'}
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <Button asChild variant="ghost" size="sm">
                        <Link to={`/admin/turnos/${s.id}`} aria-label={`Ver turno de ${name}`}>
                          <Eye aria-hidden className="size-3.5" />
                          Ver
                        </Link>
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <section aria-label="Ventas sin turno" className="flex flex-col gap-3">
        <div>
          <h2 className="font-heading text-base tracking-[0.12em] uppercase">Ventas sin turno</h2>
          <p className="text-sm text-muted-foreground">
            Ventas offline hechas cuando el cajero no tenía un turno abierto (no están en ningún
            arqueo).
          </p>
        </div>
        {withoutSession.isPending ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : withoutSession.isError ? (
          <p role="alert" className="text-sm text-destructive">
            No se pudieron cargar las ventas sin turno.
          </p>
        ) : withoutSession.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hubo ventas sin turno ese día.</p>
        ) : (
          <ul className="divide-y rounded-md border bg-card text-sm">
            {withoutSession.data.map((o) => (
              <li
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <Link to={`/admin/pedidos/${o.id}`} className="font-mono font-bold text-primary">
                  #{o.orderNumber}
                </Link>
                <span className="text-muted-foreground">{o.cashierName ?? '—'}</span>
                <span>{o.paymentMethod === 'qr' ? 'QR' : 'Efectivo'}</span>
                <span className="font-mono">{formatMoney(o.totalCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
