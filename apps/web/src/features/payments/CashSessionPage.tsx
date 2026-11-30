import {
  cashDifference,
  formatMoney,
  formatMoneyInput,
  parseMoney,
  type CashSession,
} from '@tus-antojos/shared';
import { AlertTriangle, Loader2, Printer } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PosNav } from '@/features/pos/PosNav';
import { formatOrderTime } from '@/features/pos/format';
import { cn } from '@/lib/utils';
import { notifyPaymentError, useCloseCashSession, useOpenCashSession, useOpenSession } from './api';
import type { CashSessionLive } from './reader';
import { elapsedLabel, LONG_SESSION_HOURS, OPENING_SHORTCUTS_BS } from './session-format';
import { useNow } from './use-now';
import { usePrintSessionSummary } from './use-print-summary';

function differenceClass(cents: number): string {
  if (cents === 0) return 'text-emerald-700 dark:text-emerald-400';
  return cents > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-destructive';
}

function Row({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div
      className={cn('flex items-baseline justify-between gap-4 py-1.5', strong && 'font-semibold')}
    >
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-mono tabular-nums">{value}</dd>
    </div>
  );
}

/** `/caja/turno`: abrir el turno, verlo en curso y cerrarlo con el arqueo (CE-10). */
export function CashSessionPage() {
  const openSession = useOpenSession();
  const [closed, setClosed] = useState<CashSession | null>(null);

  return (
    <section className="flex flex-col gap-6">
      <PageHeader eyebrow="Caja" title="Turno de caja" />
      <PosNav />
      {closed ? (
        <ClosedSummary session={closed} onDone={() => setClosed(null)} />
      ) : openSession.isPending ? (
        <p className="text-sm text-muted-foreground">Cargando turno…</p>
      ) : openSession.isError ? (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          <span>No se pudo cargar el turno.</span>
          <Button size="sm" variant="outline" onClick={() => void openSession.refetch()}>
            Reintentar
          </Button>
        </div>
      ) : openSession.data ? (
        <OpenSession session={openSession.data} onClosed={setClosed} />
      ) : (
        <OpenForm />
      )}
    </section>
  );
}

function OpenForm() {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const open = useOpenCashSession();
  const cents = parseMoney(amount);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (cents === null) return;
    open.mutate(
      { openingCashCents: cents, note },
      {
        onSuccess: () => toast.success(`Turno abierto con ${formatMoney(cents)} en caja`),
        onError: notifyPaymentError,
      },
    );
  }

  return (
    <Card className="max-w-lg">
      <CardHeader>
        <CardTitle>Abrir turno</CardTitle>
        <p className="text-sm text-muted-foreground">
          Cuenta el efectivo que hay en la caja antes de empezar a vender.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="opening-cash">Efectivo inicial (Bs)</Label>
            <Input
              id="opening-cash"
              inputMode="decimal"
              placeholder="0,00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={amount !== '' && cents === null}
            />
            <div role="group" aria-label="Montos rápidos" className="flex flex-wrap gap-2">
              {OPENING_SHORTCUTS_BS.map((bs) => (
                <Button
                  key={bs}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setAmount(formatMoneyInput(bs * 100))}
                >
                  Bs {bs}
                </Button>
              ))}
            </div>
            {amount !== '' && cents === null && (
              <p className="text-sm text-destructive">Ingresa un monto válido, p. ej. 100,00</p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="opening-note">Nota (opcional)</Label>
            <Textarea
              id="opening-note"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={cents === null || open.isPending}>
            {open.isPending && <Loader2 aria-hidden className="size-4 animate-spin" />}
            Abrir turno
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function OpenSession({
  session,
  onClosed,
}: {
  session: CashSessionLive;
  onClosed: (session: CashSession) => void;
}) {
  const { totals } = session;
  const now = useNow();
  const hours = (now - Date.parse(session.openedAt)) / 3_600_000;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Turno en curso</CardTitle>
          <p className="text-sm text-muted-foreground">
            Abierto a las {formatOrderTime(session.openedAt)} · hace{' '}
            {elapsedLabel(session.openedAt, now)}
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {hours > LONG_SESSION_HOURS && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
            >
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              Este turno lleva abierto más de {LONG_SESSION_HOURS} horas. Ciérralo y abre uno nuevo.
            </p>
          )}
          <dl className="divide-y">
            <Row label="Efectivo inicial" value={formatMoney(session.openingCashCents)} />
            <Row
              label={`Ventas en efectivo (${totals.cashCount})`}
              value={formatMoney(totals.cashTotalCents)}
            />
            <Row label={`Ventas QR (${totals.qrCount})`} value={formatMoney(totals.qrTotalCents)} />
            <Row
              label={`Anulados (${totals.cancelledCount})`}
              value={formatMoney(totals.cancelledTotalCents)}
            />
            {totals.shortfallCents > 0 && (
              <Row label="Faltantes de ventas offline" value={formatMoney(totals.shortfallCents)} />
            )}
            <Row
              label="Efectivo esperado en caja"
              value={formatMoney(totals.expectedCashCents)}
              strong
            />
          </dl>
        </CardContent>
      </Card>
      <CloseForm session={session} onClosed={onClosed} />
    </div>
  );
}

function CloseForm({
  session,
  onClosed,
}: {
  session: CashSessionLive;
  onClosed: (session: CashSession) => void;
}) {
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const close = useCloseCashSession();
  const { printSummary, autoPrint } = usePrintSessionSummary();
  const countedCents = parseMoney(counted);
  const expected = session.totals.expectedCashCents;
  const difference = countedCents === null ? null : cashDifference(countedCents, expected);
  const noteRequired = difference !== null && difference !== 0;
  const canSubmit = countedCents !== null && (!noteRequired || note.trim() !== '');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (countedCents === null) return;
    close.mutate(
      { id: session.id, input: { countedCashCents: countedCents, note } },
      {
        onSuccess: (closed) => {
          onClosed(closed);
          if (autoPrint) void printSummary(closed);
        },
        onError: notifyPaymentError,
      },
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cerrar turno</CardTitle>
        <p className="text-sm text-muted-foreground">
          Cuenta el efectivo de la caja. El esperado se vuelve a calcular al cerrar.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="counted-cash">Efectivo contado (Bs)</Label>
            <Input
              id="counted-cash"
              inputMode="decimal"
              placeholder="0,00"
              value={counted}
              onChange={(e) => setCounted(e.target.value)}
              aria-invalid={counted !== '' && countedCents === null}
            />
          </div>
          <dl aria-label="Arqueo" className="divide-y rounded-md border px-3">
            <Row label="Esperado" value={formatMoney(expected)} />
            <Row label="Contado" value={countedCents === null ? '—' : formatMoney(countedCents)} />
            <Row
              label="Diferencia"
              strong
              value={
                difference === null ? (
                  '—'
                ) : (
                  <span className={differenceClass(difference)}>{formatMoney(difference)}</span>
                )
              }
            />
          </dl>
          <div className="flex flex-col gap-2">
            <Label htmlFor="closing-note">
              Nota {noteRequired ? '(obligatoria: explica la diferencia)' : '(opcional)'}
            </Label>
            <Textarea
              id="closing-note"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-required={noteRequired}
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

function ClosedSummary({ session, onDone }: { session: CashSession; onDone: () => void }) {
  const { printSummary, autoPrint } = usePrintSessionSummary();
  // Con impresión automática, el resumen ya salió al cerrar (CloseForm).
  const [printed, setPrinted] = useState(autoPrint);

  async function print() {
    if (await printSummary(session)) setPrinted(true);
  }

  const difference = session.differenceCents ?? 0;
  return (
    <Card className="max-w-lg">
      <CardHeader>
        <CardTitle>Turno cerrado</CardTitle>
        {session.closedAt && (
          <p className="text-sm text-muted-foreground">
            Cerrado a las {formatOrderTime(session.closedAt)}
          </p>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl aria-label="Resumen del cierre" className="divide-y">
          <Row label="Efectivo inicial" value={formatMoney(session.openingCashCents)} />
          {session.summary && (
            <>
              <Row
                label={`Ventas en efectivo (${session.summary.efectivo.count})`}
                value={formatMoney(session.summary.efectivo.totalCents)}
              />
              <Row
                label={`Ventas QR (${session.summary.qr.count})`}
                value={formatMoney(session.summary.qr.totalCents)}
              />
              <Row
                label={`Anulados (${session.summary.anulados.count})`}
                value={formatMoney(session.summary.anulados.totalCents)}
              />
            </>
          )}
          <Row label="Esperado" value={formatMoney(session.expectedCashCents ?? 0)} />
          <Row label="Contado" value={formatMoney(session.countedCashCents ?? 0)} />
          <Row
            label="Diferencia"
            strong
            value={<span className={differenceClass(difference)}>{formatMoney(difference)}</span>}
          />
        </dl>
        {session.closingNote && <p className="text-sm">Nota: {session.closingNote}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => void print()}>
            <Printer aria-hidden className="size-4" />
            {printed ? 'Imprimir de nuevo' : 'Imprimir resumen'}
          </Button>
          <Button type="button" onClick={onDone}>
            Abrir un turno nuevo
          </Button>
          <Button asChild variant="ghost">
            <Link to="/caja/pedidos">Ver pedidos del día</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
