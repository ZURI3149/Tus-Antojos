import { formatMoney, type MethodTotal } from '@tus-antojos/shared';
import { centered, formatTicketDate, wrapText, type TicketConfig, type TicketOp } from './ticket';

/** Lo que lleva el resumen impreso del cierre de un turno (SPEC-payments §3.1, CE-10). */
export interface SessionSummaryData {
  cashierName: string | null;
  /** Quién cerró, si no fue el propio cajero (cierre del admin, PA-D3). */
  closedByName: string | null;
  openedAt: string;
  closedAt: string;
  openingCashCents: number;
  efectivo: MethodTotal;
  qr: MethodTotal;
  anulados: MethodTotal;
  shortfallCents: number;
  expectedCashCents: number;
  countedCashCents: number;
  differenceCents: number;
  closingNote: string;
}

/** Diseño del resumen de cierre, con el mismo encabezado que los tickets. */
export function layoutSessionSummary(data: SessionSummaryData, config: TicketConfig): TicketOp[] {
  const { columns, header } = config;
  const money = (cents: number) => formatMoney(cents);
  const text = (t: string): TicketOp[] =>
    wrapText(t, columns).map((line) => ({ kind: 'text', text: line }));

  const ops: TicketOp[] = [
    ...centered(header.businessName, columns, { bold: true, size: { width: 1, height: 2 } }),
    { kind: 'rule' },
    ...centered('CIERRE DE CAJA', columns, { bold: true, size: { width: 2, height: 2 } }),
  ];
  if (data.cashierName) ops.push(...text(`Cajero: ${data.cashierName}`));
  if (data.closedByName) ops.push(...text(`Cerrado por: ${data.closedByName}`));
  ops.push(
    { kind: 'line', left: 'Apertura', right: formatTicketDate(data.openedAt) },
    { kind: 'line', left: 'Cierre', right: formatTicketDate(data.closedAt) },
    { kind: 'rule' },
    { kind: 'line', left: 'Efectivo inicial', right: money(data.openingCashCents) },
    {
      kind: 'line',
      left: `Efectivo (${data.efectivo.count})`,
      right: money(data.efectivo.totalCents),
    },
    { kind: 'line', left: `QR (${data.qr.count})`, right: money(data.qr.totalCents) },
    {
      kind: 'line',
      left: `Anulados (${data.anulados.count})`,
      right: money(data.anulados.totalCents),
    },
  );
  if (data.shortfallCents > 0) {
    ops.push({ kind: 'line', left: 'Faltantes offline', right: money(data.shortfallCents) });
  }
  ops.push(
    { kind: 'rule' },
    { kind: 'line', left: 'Esperado en efectivo', right: money(data.expectedCashCents) },
    { kind: 'line', left: 'Contado', right: money(data.countedCashCents) },
    { kind: 'line', left: 'DIFERENCIA', right: money(data.differenceCents), bold: true },
  );
  if (data.closingNote.trim()) ops.push(...text(`Nota: ${data.closingNote.trim()}`));
  ops.push({ kind: 'rule' }, ...centered('Comprobante interno', columns));
  return ops;
}
