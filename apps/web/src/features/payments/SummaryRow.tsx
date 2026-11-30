import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Fila etiqueta/monto de un resumen de turno (dentro de un `<dl>`). */
export function Row({
  label,
  value,
  strong,
}: {
  label: ReactNode;
  value: ReactNode;
  strong?: boolean;
}) {
  return (
    <div
      className={cn('flex items-baseline justify-between gap-4 py-1.5', strong && 'font-semibold')}
    >
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-mono tabular-nums">{value}</dd>
    </div>
  );
}
