import { reportRangeSchema, type ReportRange } from '@tus-antojos/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { presetRange, RANGE_PRESETS } from './range';

/** Atajos de rango y fechas desde/hasta. Solo avisa cambios con un rango válido. */
export function DateRangeFilter({
  range,
  onChange,
}: {
  range: ReportRange;
  onChange: (range: ReportRange) => void;
}) {
  // Borrador de los campos: un rango a medio escribir no se aplica hasta ser válido.
  const [draft, setDraft] = useState(range);
  const [applied, setApplied] = useState(range);
  if (applied.from !== range.from || applied.to !== range.to) {
    // El rango cambió desde fuera (atajo, URL, atrás del navegador).
    setApplied(range);
    setDraft(range);
  }

  const parsed = reportRangeSchema.safeParse(draft);
  const error = parsed.success ? null : (parsed.error.issues[0]?.message ?? 'Rango inválido');

  function update(next: ReportRange) {
    setDraft(next);
    if (reportRangeSchema.safeParse(next).success) onChange(next);
  }

  const isActive = (preset: (typeof RANGE_PRESETS)[number]['id']) => {
    const r = presetRange(preset);
    return r.from === range.from && r.to === range.to;
  };

  return (
    <div className="flex flex-col gap-2 rounded-md border bg-card p-4 shadow-xs">
      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Atajos de fecha" className="flex flex-wrap gap-2">
          {RANGE_PRESETS.map((p) => (
            <Button
              key={p.id}
              type="button"
              size="sm"
              variant={isActive(p.id) ? 'default' : 'outline'}
              aria-pressed={isActive(p.id)}
              onClick={() => update(presetRange(p.id))}
            >
              {p.label}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3 sm:ml-auto">
          <label className="flex flex-col gap-1.5 font-heading text-xs font-medium tracking-wide">
            Desde
            <Input
              type="date"
              value={draft.from}
              onChange={(e) => update({ ...draft, from: e.target.value })}
              aria-invalid={error !== null}
              className="h-9 w-40 text-xs"
            />
          </label>
          <label className="flex flex-col gap-1.5 font-heading text-xs font-medium tracking-wide">
            Hasta
            <Input
              type="date"
              value={draft.to}
              onChange={(e) => update({ ...draft, to: e.target.value })}
              aria-invalid={error !== null}
              className="h-9 w-40 text-xs"
            />
          </label>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
