import { ArrowRight, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Tarjeta del panel: título con ícono, enlace opcional a la sección y su contenido. */
export function Panel({
  title,
  icon: Icon,
  link,
  className,
  children,
}: {
  title: string;
  icon: LucideIcon;
  link?: { to: string; label: string };
  className?: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={cn('flex min-w-0 flex-col rounded-xl border bg-card shadow-xs', className)}
    >
      <header className="flex min-h-14 items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <h2
          id={titleId}
          className="flex items-center gap-2 font-heading text-sm font-semibold tracking-wide"
        >
          <Icon aria-hidden className="size-4 text-primary" />
          {title}
        </h2>
        {link && (
          <Link
            to={link.to}
            className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-sm font-heading text-xs font-medium tracking-wider text-primary uppercase outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {link.label}
            <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        )}
      </header>
      <div className="flex flex-1 flex-col p-4 sm:p-5">{children}</div>
    </section>
  );
}

/** Carga, error con reintento o contenido de una consulta del panel. */
export function PanelQuery<T>({
  query,
  what,
  skeleton = 3,
  children,
}: {
  query: { data: T | undefined; isPending: boolean; isError: boolean; refetch: () => unknown };
  what: string;
  skeleton?: number;
  children: (data: T) => ReactNode;
}) {
  if (query.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
        No se pudo cargar {what}.
        <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>
          Reintentar
        </Button>
      </div>
    );
  }
  if (query.isPending || query.data === undefined) {
    return (
      <div role="status" aria-label={`Cargando ${what}`} className="flex flex-col gap-2">
        {Array.from({ length: skeleton }, (_, i) => (
          <div key={i} className="h-6 animate-pulse rounded bg-muted" />
        ))}
      </div>
    );
  }
  return <>{children(query.data)}</>;
}
