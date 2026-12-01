/**
 * Trabajos del Web Worker de inventario.
 *
 * Son funciones puras: reciben datos y devuelven datos, sin tocar la pantalla (el DOM).
 * Por eso pueden correr dentro del worker (`inventory.worker.ts`) y también en las pruebas.
 * Lee `README.md` en esta carpeta para ver cómo se conectan con la pantalla.
 */
import {
  countStockSchema,
  type IngredientUnit,
  type InventoryMovement,
  type Product,
} from '@tus-antojos/shared';
import type { PurchaseRowData, StockRowData } from '../reader';

// --- 1. Análisis del inventario ----------------------------------------------

/** Por debajo de este número de porciones el producto se marca como "pocas". */
export const LOW_PORTIONS = 5;

export type PortionStatus = 'agotado' | 'pocas' | 'ok' | 'sin_receta';

export interface ProductPortions {
  productId: string;
  productName: string;
  priceCents: number;
  /** `null` si el producto no tiene receta (no descuenta insumos). */
  portions: number | null;
  /** Insumo que se acaba primero y limita las porciones. */
  limitingIngredient: string | null;
  /** Costo de los insumos de una porción, al costo promedio actual. */
  costCents: number;
  marginCents: number;
  status: PortionStatus;
}

export interface InventoryAnalysis {
  totalItems: number;
  alertCount: number;
  negativeCount: number;
  totalValueCents: number;
  products: ProductPortions[];
  soldOutCount: number;
  lowCount: number;
}

export interface AnalyzeInput {
  stock: StockRowData[];
  products: Product[];
}

export function analyzeInventory({ stock, products }: AnalyzeInput): InventoryAnalysis {
  const byIngredient = new Map(stock.map((row) => [row.ingredientId, row]));

  let alertCount = 0;
  let negativeCount = 0;
  let totalValueCents = 0;
  for (const row of stock) {
    if (row.status !== 'normal') alertCount += 1;
    if (row.status === 'negativo') negativeCount += 1;
    totalValueCents += row.totalValueCents;
  }

  const portions = products
    .filter((p) => p.isActive)
    .map((product): ProductPortions => {
      let min: number | null = null;
      let limiting: string | null = null;
      let cost = 0;

      for (const item of product.recipe) {
        const row = byIngredient.get(item.ingredientId);
        const available = Math.max(0, row?.quantity ?? 0);
        const canMake = Math.floor(available / item.quantity);
        if (min === null || canMake < min) {
          min = canMake;
          limiting = row?.ingredientName ?? 'Insumo sin stock';
        }
        const unitCost = row ? Number.parseFloat(row.avgUnitCost) : 0;
        if (Number.isFinite(unitCost) && unitCost > 0) cost += item.quantity * unitCost;
      }

      const costCents = Math.round(cost);
      return {
        productId: product.id,
        productName: product.name,
        priceCents: product.priceCents,
        portions: min,
        limitingIngredient: limiting,
        costCents,
        marginCents: product.priceCents - costCents,
        status:
          min === null
            ? 'sin_receta'
            : min === 0
              ? 'agotado'
              : min <= LOW_PORTIONS
                ? 'pocas'
                : 'ok',
      };
    })
    // Primero lo que se acaba: agotados, luego menos porciones; sin receta al final.
    .sort((a, b) => {
      const pa = a.portions ?? Number.POSITIVE_INFINITY;
      const pb = b.portions ?? Number.POSITIVE_INFINITY;
      return pa - pb || a.productName.localeCompare(b.productName, 'es');
    });

  return {
    totalItems: stock.length,
    alertCount,
    negativeCount,
    totalValueCents,
    products: portions,
    soldOutCount: portions.filter((p) => p.status === 'agotado').length,
    lowCount: portions.filter((p) => p.status === 'pocas').length,
  };
}

// --- 2. Exportar CSV -------------------------------------------------------------

/** Excel en español espera `;` como separador y coma decimal. */
export const CSV_SEPARATOR = ';';

const STATUS_LABELS: Record<StockRowData['status'], string> = {
  normal: 'Normal',
  bajo_minimo: 'Bajo mínimo',
  negativo: 'Negativo',
};

const PORTION_LABELS: Record<PortionStatus, string> = {
  agotado: 'Agotado',
  pocas: 'Pocas porciones',
  ok: 'Disponible',
  sin_receta: 'Sin receta',
};

function cell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[";\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Centavos → "12,50" (sin "Bs", para que Excel lo lea como número). */
function bs(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

function toCsv(header: string[], rows: (string | number | null)[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(CSV_SEPARATOR)).join('\r\n') + '\r\n';
}

export type ExportCsvInput =
  | { report: 'stock'; rows: StockRowData[] }
  | { report: 'purchases'; rows: PurchaseRowData[] }
  | { report: 'portions'; rows: ProductPortions[] }
  | { report: 'kardex'; rows: InventoryMovement[]; unit: IngredientUnit };

/** Columnas del CSV de stock. `conteo` va vacía: es la plantilla para importar un conteo. */
export const STOCK_CSV_HEADER = [
  'id_insumo',
  'insumo',
  'unidad',
  'stock_actual',
  'stock_minimo',
  'valor_total_bs',
  'estado',
  'conteo',
];

export function exportCsv(input: ExportCsvInput): string {
  switch (input.report) {
    case 'stock':
      return toCsv(
        STOCK_CSV_HEADER,
        input.rows.map((r) => [
          r.ingredientId,
          r.ingredientName,
          r.unit,
          r.quantity,
          r.minQuantity,
          bs(r.totalValueCents),
          STATUS_LABELS[r.status],
          '',
        ]),
      );
    case 'purchases':
      return toCsv(
        [
          'fecha',
          'proveedor',
          'insumo',
          'cantidad',
          'unidad',
          'costo_bs',
          'total_compra_bs',
          'nota',
        ],
        input.rows.flatMap((p) =>
          p.items.map((item) => [
            p.purchasedOn,
            p.supplier,
            item.ingredientName,
            item.quantity,
            item.unit,
            bs(item.costCents),
            bs(p.totalCents),
            p.note,
          ]),
        ),
      );
    case 'portions':
      return toCsv(
        [
          'producto',
          'porciones',
          'insumo_que_limita',
          'costo_porcion_bs',
          'precio_bs',
          'margen_bs',
          'estado',
        ],
        input.rows.map((p) => [
          p.productName,
          p.portions,
          p.limitingIngredient,
          bs(p.costCents),
          bs(p.priceCents),
          bs(p.marginCents),
          PORTION_LABELS[p.status],
        ]),
      );
    case 'kardex':
      return toCsv(
        ['fecha', 'tipo', 'cantidad', 'saldo', 'unidad', 'costo_bs', 'motivo'],
        input.rows.map((m) => [
          m.createdAt,
          m.type,
          m.quantity,
          m.balanceQuantity,
          input.unit,
          bs(m.costCents),
          m.reason,
        ]),
      );
  }
}

// --- 3. Importar un conteo físico desde CSV ---------------------------------------

export interface CountChange {
  ingredientId: string;
  ingredientName: string;
  unit: IngredientUnit;
  current: number;
  counted: number;
  difference: number;
}

export interface CountImportResult {
  changes: CountChange[];
  /** Filas cuyo conteo es igual al stock: no generan ajuste. */
  unchanged: number;
  /** Filas con `conteo` vacío: se ignoran. */
  skipped: number;
  errors: { line: number; message: string }[];
}

export interface ParseCountInput {
  text: string;
  stock: StockRowData[];
}

/** "Azúcar " → "azucar": para comparar nombres y encabezados sin tildes ni mayúsculas. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();
}

/** Separa una línea CSV respetando comillas ("a;b" es una sola celda). */
function splitLine(line: string, separator: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === separator) {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells.map((c) => c.trim());
}

export function parseCountCsv({ text, stock }: ParseCountInput): CountImportResult {
  const result: CountImportResult = { changes: [], unchanged: 0, skipped: 0, errors: [] };
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const headerLine = lines[0] ?? '';
  const separator = headerLine.includes(';') ? ';' : ',';
  const header = splitLine(headerLine, separator).map(normalize);

  const idCol = header.indexOf('id_insumo');
  const nameCol = header.indexOf('insumo');
  const countCol = header.findIndex((h) => h === 'conteo' || h === 'cantidad_contada');
  if (countCol === -1 || (idCol === -1 && nameCol === -1)) {
    result.errors.push({
      line: 1,
      message: 'El archivo debe tener las columnas "id_insumo" o "insumo", y "conteo".',
    });
    return result;
  }

  const byId = new Map(stock.map((r) => [r.ingredientId, r]));
  const byName = new Map(stock.map((r) => [normalize(r.ingredientName), r]));
  const seen = new Set<string>();

  lines.slice(1).forEach((line, index) => {
    const lineNumber = index + 2;
    if (!line.trim()) return;
    const cells = splitLine(line, separator);
    const rawCount = cells[countCol] ?? '';
    if (!rawCount) {
      result.skipped += 1;
      return;
    }

    const row =
      (idCol !== -1 ? byId.get(cells[idCol] ?? '') : undefined) ??
      (nameCol !== -1 ? byName.get(normalize(cells[nameCol] ?? '')) : undefined);
    if (!row) {
      result.errors.push({ line: lineNumber, message: 'Insumo no encontrado en el inventario.' });
      return;
    }
    if (seen.has(row.ingredientId)) {
      result.errors.push({
        line: lineNumber,
        message: `${row.ingredientName} aparece más de una vez.`,
      });
      return;
    }
    seen.add(row.ingredientId);

    const parsed = countStockSchema.shape.counted.safeParse(Number(rawCount.replace(',', '.')));
    if (!parsed.success) {
      result.errors.push({
        line: lineNumber,
        message: `${row.ingredientName}: ${parsed.error.issues[0]?.message ?? 'cantidad inválida'} (en ${row.unit}).`,
      });
      return;
    }

    const counted = parsed.data;
    if (counted === row.quantity) {
      result.unchanged += 1;
      return;
    }
    result.changes.push({
      ingredientId: row.ingredientId,
      ingredientName: row.ingredientName,
      unit: row.unit,
      current: row.quantity,
      counted,
      difference: counted - row.quantity,
    });
  });

  return result;
}

// --- Catálogo de trabajos ---------------------------------------------------------

/** Todo lo que el worker sabe hacer. La clave es el nombre que viaja en `postMessage`. */
export const inventoryTasks = {
  analyze: analyzeInventory,
  exportCsv,
  parseCountCsv,
};

export type InventoryTaskName = keyof typeof inventoryTasks;
export type TaskInput<T extends InventoryTaskName> = Parameters<(typeof inventoryTasks)[T]>[0];
export type TaskOutput<T extends InventoryTaskName> = ReturnType<(typeof inventoryTasks)[T]>;

/** Mensaje que la pantalla le manda al worker. */
export interface WorkerRequest<T extends InventoryTaskName = InventoryTaskName> {
  id: number;
  task: T;
  input: TaskInput<T>;
}

/** Mensaje que el worker le devuelve a la pantalla. */
export type WorkerResponse =
  | { id: number; ok: true; result: unknown; durationMs: number }
  | { id: number; ok: false; error: string };

export function runTask<T extends InventoryTaskName>(task: T, input: TaskInput<T>): TaskOutput<T> {
  const fn = inventoryTasks[task] as (input: TaskInput<T>) => TaskOutput<T>;
  return fn(input);
}

/** Atiende un mensaje: lo usa el worker y, sin soporte de workers, el hilo principal. */
export function handleRequest(request: WorkerRequest): WorkerResponse {
  const start = performance.now();
  try {
    const result = runTask(request.task, request.input);
    return { id: request.id, ok: true, result, durationMs: performance.now() - start };
  } catch (error) {
    return {
      id: request.id,
      ok: false,
      error: error instanceof Error ? error.message : 'Error en el worker de inventario',
    };
  }
}
