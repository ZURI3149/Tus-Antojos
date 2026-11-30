import type { CashSession } from '@tus-antojos/shared';
import { useCallback } from 'react';
import { toast } from 'sonner';
import { usePrinter } from '@/app/printers-context';
import { layoutSessionSummary } from '@/lib/escpos/session-summary';
import { summaryFromSession } from './session-format';

/** Imprime el resumen de cierre de un turno; si falla, avisa sin bloquear nada. */
export function usePrintSessionSummary() {
  const printer = usePrinter();
  const printSummary = useCallback(
    async (session: CashSession, closedByName: string | null = null): Promise<boolean> => {
      const data = summaryFromSession(session);
      if (!data) return false;
      try {
        await printer.printLayout((config) =>
          layoutSessionSummary({ ...data, closedByName }, config),
        );
        return true;
      } catch (err) {
        toast.error('No se pudo imprimir el resumen del cierre', {
          description: err instanceof Error ? err.message : undefined,
        });
        return false;
      }
    },
    [printer],
  );
  return { printSummary, autoPrint: printer.settings.autoPrint };
}
