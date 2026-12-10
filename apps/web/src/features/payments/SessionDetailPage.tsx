import { formatMoney, parseMoney } from '@tus-antojos/shared';
import { ArrowLeft, Loader2, Printer } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatOrderTime, toBoliviaDate } from '@/features/pos/format';
import { OrderStatusBadge } from '@/features/pos/OrderStatusBadge';
import { cn } from '@/lib/utils';
import { notifyPaymentError, useCloseCashSession, useSession, useSessionOrders } from './api';
import type { CashSessionLive } from './reader';
import { differenceClass } from './session-format';
import { Row } from './SummaryRow';
import { usePrintSessionSummary } from './use-print-summary';

/** `/admin/turnos/:id`: el turno, sus pedidos y el cierre forzado si sigue abierto. */
export function SessionDetailPage() {
  const { id = '' } = useParams();
  const session = useSession(id);

  return (
    <section className="flex flex-col gap-6">
      <Button asChild variant="ghost" size="sm" className="self-start">
        <Link to="/admin/turnos">
          <ArrowLeft aria-hidden className="size-4" />
          Turnos
        </Link>
      </Button>
      {session.isPending ? (
        <p className="text-sm text-muted-foreground">Cargando turno…</p>
      ) : session.isError ? (
        <p role="alert" className="text-sm text-destructive">
          No se pudo cargar el turno.
        </p>
      ) : !session.data ? (
        <p className="text-sm text-muted-foreground">El turno no existe.</p>
      ) : (
        <SessionDetail session={session.data} />
      )}
    </section>
  );
}

function SessionDetail({ session }: { session: CashSessionLive }) {
  const open = session.closedAt === null;
  const { totals } = session;
  const { printSummary } = usePrintSessionSummary();
  const closedByOther = session.closedBy !== null && session.closedBy !== session.cashierId;
  const difference = session.differenceCents ?? 0;

  return (
    <>
      <PageHeader
        eyebrow="Turno de caja"
        title={session.cashierName ?? 'Turno'}
        description={`Abierto el ${toBoliviaDate(session.openedAt)} a las ${formatOrderTime(session.openedAt)}${
          session.closedAt ? ` · cerrado a las ${formatOrderTime(session.closedAt)}` : ' · abierto'
        }`}
        actions={
          !open && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                void printSummary(session, closedByOther ? session.closedByName : null)
              }
            >
              <Printer aria-hidden className="size-4" />
              Imprimir resumen
            </Button>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{open ? 'Totales en vivo' : 'Cierre'}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl aria-label="Resumen del turno" className="divide-y">
              <Row label="Efectivo inicial" value={formatMoney(session.openingCashCents)} />
              <Row
                label={`Ventas en efectivo (${totals.cashCount})`}
                value={formatMoney(totals.cashTotalCents)}
              />
              <Row
                label={`Ventas QR (${totals.qrCount})`}
                value={formatMoney(totals.qrTotalCents)}
              />
              <Row
                label={`Anulados (${totals.cancelledCount})`}
                value={formatMoney(totals.cancelledTotalCents)}
              />
              {totals.shortfallCents > 0 && (
                <Row label="Faltantes offline" value={formatMoney(totals.shortfallCents)} />
              )}
              <Row
                label="Esperado"
                strong
                value={formatMoney(
                  open ? totals.expectedCashCents : (session.expectedCashCents ?? 0),
                )}
              />
              {!open && (
                <>
                  <Row label="Contado" value={formatMoney(session.countedCashCents ?? 0)} />
                  <Row
                    label="Diferencia"
                    strong
                    value={
                      <span className={differenceClass(difference)}>{formatMoney(difference)}</span>
                    }
                  />
                </>
              )}
              {totals.postCloseCount > 0 && (
                <Row
                  label={`Sincronizadas después del cierre (${totals.postCloseCount})`}
                  value={formatMoney(totals.postCloseTotalCents)}
                />
              )}
            </dl>
            {closedByOther && (
              <p className="mt-3 text-sm">Cerrado por {session.closedByName ?? 'otro usuario'}.</p>
            )}
            {session.closingNote && <p className="mt-2 text-sm">Nota: {session.closingNote}</p>}
          </CardContent>
        </Card>
        {open && <ForceCloseForm session={session} />}
      </div>
      <SessionOrders sessionId={session.id} />
    </>
  );
}

/** Cierre del admin de un turno ajeno (PA-D3): contado y nota obligatoria. */
function ForceCloseForm({ session }: { session: CashSessionLive }) {
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const close = useCloseCashSession();
  const cents = parseMoney(counted);
  const canSubmit = cents !== null && note.trim() !== '';

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (cents === null) return;
    close.mutate(
      { id: session.id, input: { countedCashCents: cents, note } },
      {
        onSuccess: () => toast.success(`Turno de ${session.cashierName ?? 'cajero'} cerrado`),
        onError: notifyPaymentError,
      },
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cerrar turno</CardTitle>
        <p className="text-sm text-muted-foreground">
          Cierra el turno de otro cajero (p. ej. si olvidó cerrarlo). Quedarás registrado como quien
          lo cerró.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="admin-counted">Efectivo contado (Bs)</Label>
            <Input
              id="admin-counted"
              inputMode="decimal"
              placeholder="0,00"
              value={counted}
              onChange={(e) => setCounted(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="admin-note">Motivo del cierre</Label>
            <Textarea
              id="admin-note"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-required
            />
          </div>
          <Button type="submit" disabled={!canSubmit || close.isPending}>
            {close.isPending && <Loader2 aria-hidden className="size-4 animate-spin" />}
            Cerrar turno
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function SessionOrders({ sessionId }: { sessionId: string }) {
  const orders = useSessionOrders(sessionId);
  const td = 'px-3.5 py-2.5';

  return (
    <section aria-label="Pedidos del turno" className="flex flex-col gap-3">
      <h2 className="font-heading text-base tracking-[0.12em] uppercase">Pedidos del turno</h2>
      {orders.isPending ? (
        <p className="text-sm text-muted-foreground">Cargando pedidos…</p>
      ) : orders.isError ? (
        <p role="alert" className="text-sm text-destructive">
          No se pudieron cargar los pedidos.
        </p>
      ) : orders.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Este turno no tiene ventas.</p>
      ) : (
        <div className="relative overflow-x-auto rounded-md border bg-card shadow-xs">
          <table className="w-full text-sm">
            <thead className="border-b bg-secondary text-left font-heading text-xs tracking-wider uppercase">
              <tr>
                <th className="px-3.5 py-3">Pedido</th>
                <th className="px-3.5 py-3">Hora</th>
                <th className="px-3.5 py-3">Estado</th>
                <th className="px-3.5 py-3">Pago</th>
                <th className="px-3.5 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {orders.data.map((o) => (
                <tr key={o.id}>
                  <td className={td}>
                    <Link
                      to={`/admin/pedidos/${o.id}`}
                      className="font-mono font-bold text-primary"
                    >
                      #{o.orderNumber}
                    </Link>
                  </td>
                  <td className={cn(td, 'font-mono text-xs')}>
                    {formatOrderTime(o.createdOfflineAt ?? o.createdAt)}
                  </td>
                  <td className={td}>
                    <OrderStatusBadge status={o.status} />
                  </td>
                  <td className={cn(td, 'text-xs')}>
                    {o.payment?.method === 'qr'
                      ? `QR · ${o.payment.qrReference ?? 'sin referencia'}`
                      : `Efectivo · recibido ${formatMoney(o.payment?.cashReceivedCents ?? o.totalCents)}`}
                    {(o.payment?.shortfallCents ?? 0) > 0 &&
                      ` · faltó ${formatMoney(o.payment!.shortfallCents)}`}
                  </td>
                  <td className={cn(td, 'text-right font-mono')}>{formatMoney(o.totalCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
