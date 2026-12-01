import { formatQuantity } from '@tus-antojos/shared';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { notifyInventoryError, useImportCounts } from './api';
import type { StockRowData } from './reader';
import type { CountImportResult } from './worker/inventory-tasks';
import { useInventoryWorker } from './worker/use-inventory-worker';

const DEFAULT_REASON = 'Conteo físico importado desde CSV';

interface ImportCountDialogProps {
  open: boolean;
  onClose: () => void;
  stock: StockRowData[];
}

/**
 * Importa un conteo físico desde un CSV. El Web Worker lee y valida el archivo; aquí solo se
 * muestra el resultado y, al confirmar, se registran los ajustes.
 */
export function ImportCountDialog({ open, onClose, stock }: ImportCountDialogProps) {
  const runInWorker = useInventoryWorker();
  const importCounts = useImportCounts();
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<CountImportResult | null>(null);
  const [reading, setReading] = useState(false);
  const [reason, setReason] = useState(DEFAULT_REASON);

  const close = () => {
    setFileName('');
    setPreview(null);
    setReason(DEFAULT_REASON);
    onClose();
  };

  const onFile = async (file: File | undefined) => {
    setPreview(null);
    if (!file) return;
    setFileName(file.name);
    setReading(true);
    try {
      const text = await file.text();
      setPreview(await runInWorker('parseCountCsv', { text, stock }));
    } catch (error) {
      notifyInventoryError(error);
    } finally {
      setReading(false);
    }
  };

  const onConfirm = async () => {
    if (!preview) return;
    try {
      const result = await importCounts.mutateAsync(
        preview.changes.map((c) => ({
          ingredientId: c.ingredientId,
          ingredientName: c.ingredientName,
          counted: c.counted,
          reason: reason.trim(),
        })),
      );
      if (result.failed.length === 0) {
        toast.success(`Conteo importado: ${result.saved} ajustes registrados`);
      } else {
        toast.warning(
          `Se registraron ${result.saved} ajustes; fallaron ${result.failed.length}: ` +
            result.failed.map((f) => `${f.ingredientName} (${f.message})`).join(', '),
        );
      }
      close();
    } catch (error) {
      notifyInventoryError(error);
    }
  };

  const reasonValid = reason.trim().length >= 3 && reason.trim().length <= 200;

  return (
    <ModalDialog
      open={open}
      onClose={close}
      title="Importar conteo físico (CSV)"
      description="Descarga la plantilla con “Exportar CSV”, llena la columna “conteo” en la unidad base (g, ml o unidades) y súbela aquí."
    >
      <div className="flex flex-col gap-4">
        <Field>
          <FieldLabel htmlFor="count-csv">Archivo CSV</FieldLabel>
          <Input
            id="count-csv"
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="count-reason">Motivo del ajuste</FieldLabel>
          <Input id="count-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>

        {reading && <p className="text-sm text-muted-foreground">Leyendo {fileName}…</p>}

        {preview && (
          <div className="flex flex-col gap-3 text-sm" aria-live="polite">
            <p>
              <strong>{preview.changes.length}</strong> ajustes,{' '}
              <strong>{preview.unchanged}</strong> sin cambios, <strong>{preview.skipped}</strong>{' '}
              sin conteo y <strong>{preview.errors.length}</strong> con errores.
            </p>

            {preview.errors.length > 0 && (
              <ul className="flex flex-col gap-1 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs">
                {preview.errors.map((e) => (
                  <li key={e.line}>
                    Línea {e.line}: {e.message}
                  </li>
                ))}
              </ul>
            )}

            {preview.changes.length > 0 && (
              <div className="max-h-64 overflow-auto rounded-md border">
                <table className="w-full text-xs" aria-label="Ajustes a registrar">
                  <thead className="border-b bg-secondary text-left">
                    <tr>
                      <th className="px-2 py-1.5 font-medium">Insumo</th>
                      <th className="px-2 py-1.5 font-medium">Sistema</th>
                      <th className="px-2 py-1.5 font-medium">Contado</th>
                      <th className="px-2 py-1.5 font-medium">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {preview.changes.map((c) => (
                      <tr key={c.ingredientId}>
                        <td className="px-2 py-1.5">{c.ingredientName}</td>
                        <td className="px-2 py-1.5 font-mono">
                          {formatQuantity(c.current, c.unit)}
                        </td>
                        <td className="px-2 py-1.5 font-mono">
                          {formatQuantity(c.counted, c.unit)}
                        </td>
                        <td
                          className={
                            c.difference < 0
                              ? 'px-2 py-1.5 font-mono text-destructive'
                              : 'px-2 py-1.5 font-mono text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {c.difference > 0 ? '+' : ''}
                          {formatQuantity(c.difference, c.unit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={
              !preview || preview.changes.length === 0 || !reasonValid || importCounts.isPending
            }
            onClick={() => void onConfirm()}
          >
            {importCounts.isPending
              ? 'Registrando…'
              : `Registrar ${preview?.changes.length ?? 0} ajustes`}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
