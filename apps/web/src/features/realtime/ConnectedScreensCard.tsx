import { ChefHat, MonitorSmartphone } from 'lucide-react';
import { useId } from 'react';
import { useOrdersRealtime, type ConnectedScreen } from './realtime-state';

const SCREEN_LABELS = { caja: 'Caja', cocina: 'Cocina' } as const;
const timeFormatter = new Intl.DateTimeFormat('es-BO', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'America/La_Paz',
});

function summary(count: number): string {
  if (count === 0) return 'Ninguna pantalla conectada';
  return count === 1 ? '1 pantalla conectada' : `${count} pantallas conectadas`;
}

// Cocina primero; dentro de cada pantalla, la más antigua arriba.
function byScreenThenSince(a: ConnectedScreen, b: ConnectedScreen): number {
  if (a.screen !== b.screen) return a.screen === 'cocina' ? -1 : 1;
  return a.since.localeCompare(b.since) || a.key.localeCompare(b.key);
}

/** Pantallas de caja y cocina abiertas ahora mismo (SPEC-orders-realtime RT-D3, Q4). */
export function ConnectedScreensCard() {
  const { status, screens } = useOrdersRealtime();
  const titleId = useId();
  const sorted = [...screens].sort(byScreenThenSince);

  return (
    <section aria-labelledby={titleId} className="rounded-md border bg-card px-5 py-4">
      <h2 id={titleId} className="font-heading text-sm tracking-[0.16em] uppercase">
        Pantallas conectadas
      </h2>
      <p role="status" aria-live="polite" className="mt-1 text-sm text-muted-foreground">
        {status === 'connected' ? summary(sorted.length) : 'Esperando la conexión en tiempo real…'}
      </p>
      {sorted.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {sorted.map((s) => {
            const Icon = s.screen === 'cocina' ? ChefHat : MonitorSmartphone;
            return (
              <li key={s.key} className="flex items-center gap-3 text-sm">
                <Icon aria-hidden className="size-4 shrink-0 text-primary" />
                <span className="min-w-0 truncate font-medium">{s.name || 'Sin nombre'}</span>
                <span className="text-muted-foreground">{SCREEN_LABELS[s.screen]}</span>
                <span className="ml-auto text-muted-foreground tabular-nums">
                  desde {timeFormatter.format(new Date(s.since))}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
