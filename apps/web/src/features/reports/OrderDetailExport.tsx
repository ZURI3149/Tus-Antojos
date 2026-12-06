import type { ReportRange } from '@tus-antojos/shared';
import { Download, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { csvFileName, saveBlob } from './download-csv';
import { useReportsReader } from './reader';

type State =
  | { kind: 'idle'; message?: string }
  | { kind: 'running'; done: number; total: number | undefined }
  | { kind: 'error'; message: string };

const count = new Intl.NumberFormat('es-BO');
const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

/**
 * Exportar detalle (CSV) (SPEC-reports-worker RW-D8, RW-06, RW-07): una fila por producto vendido,
 * leída por páginas en el worker. Muestra el avance y se puede cancelar; cambiar el rango o
 * salir de la página la cancela; cambiar de pestaña no. Una sola a la vez.
 */
export function OrderDetailExport({ range }: { range: ReportRange }) {
  const reader = useReportsReader();
  const [state, setState] = useState<State>({ kind: 'idle' });
  const controller = useRef<AbortController | null>(null);

  // Cambiar el rango o desmontar la página cancela la exportación en curso.
  useEffect(() => {
    return () => {
      controller.current?.abort();
      controller.current = null;
    };
  }, [range.from, range.to]);

  async function start() {
    const current = new AbortController();
    controller.current = current;
    setState({ kind: 'running', done: 0, total: undefined });
    try {
      const blob = await reader.exportOrderDetail(range, {
        signal: current.signal,
        onProgress: (done, total) => {
          if (!current.signal.aborted) setState({ kind: 'running', done, total });
        },
      });
      if (current.signal.aborted) return;
      saveBlob(blob, csvFileName('detalle-de-pedidos', range));
      setState({ kind: 'idle', message: 'Detalle exportado.' });
    } catch (error) {
      if (isAbort(error) || current.signal.aborted) {
        setState({ kind: 'idle', message: 'Exportación cancelada.' });
      } else {
        setState({
          kind: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'No se pudo exportar el detalle. Intenta de nuevo.',
        });
      }
    } finally {
      if (controller.current === current) controller.current = null;
    }
  }

  const running = state.kind === 'running';

  return (
    <section aria-labelledby="detalle-titulo" className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="detalle-titulo" className="font-heading text-base tracking-[0.12em] uppercase">
            Detalle de pedidos
          </h2>
          <p id="detalle-descripcion" className="text-sm text-muted-foreground">
            Una fila por producto vendido en el rango, con los pedidos anulados.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={running}
          aria-describedby="detalle-descripcion"
          onClick={() => void start()}
        >
          <Download aria-hidden className="size-3.5" />
          Exportar detalle (CSV)
        </Button>
      </div>

      {running && (
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="progressbar"
            aria-label="Avance de la exportación"
            aria-valuemin={0}
            aria-valuemax={state.total ?? undefined}
            aria-valuenow={state.total === undefined ? undefined : state.done}
            className="h-2 min-w-40 flex-1 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full bg-primary transition-[width]"
              style={{
                width: state.total ? `${Math.min(100, (state.done / state.total) * 100)}%` : '0%',
              }}
            />
          </div>
          <p className="text-sm tabular-nums">
            {state.total === undefined
              ? 'Preparando…'
              : `Exportando… ${count.format(state.done)} de ${count.format(state.total)} líneas`}
          </p>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Cancelar exportación"
            onClick={() => controller.current?.abort()}
          >
            <X aria-hidden className="size-3.5" />
            Cancelar
          </Button>
        </div>
      )}

      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {state.kind === 'idle' ? state.message : null}
      </p>
      {state.kind === 'error' && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
    </section>
  );
}
