import type { Product } from '@tus-antojos/shared';
import { describe, expect, it } from 'vitest';
import type { StockRowData } from '../reader';
import {
  analyzeInventory,
  exportCsv,
  handleRequest,
  parseCountCsv,
  STOCK_CSV_HEADER,
} from './inventory-tasks';

const LECHE = '00000000-0000-4000-8000-000000000001';
const AZUCAR = '00000000-0000-4000-8000-000000000002';

function stockRow(overrides: Partial<StockRowData>): StockRowData {
  return {
    ingredientId: LECHE,
    ingredientName: 'Leche',
    unit: 'ml',
    isActive: true,
    quantity: 2000,
    avgUnitCost: '0.500000',
    minQuantity: 1000,
    updatedAt: '2026-11-30T12:00:00.000Z',
    status: 'normal',
    totalValueCents: 1000,
    ...overrides,
  };
}

const stock: StockRowData[] = [
  stockRow({}),
  stockRow({
    ingredientId: AZUCAR,
    ingredientName: 'Azúcar',
    unit: 'g',
    quantity: 30,
    avgUnitCost: '0.800000',
    status: 'bajo_minimo',
    totalValueCents: 24,
  }),
];

function product(overrides: Partial<Product>): Product {
  return {
    id: '00000000-0000-4000-8000-0000000000a1',
    categoryId: '00000000-0000-4000-8000-0000000000c1',
    name: 'Producto',
    description: '',
    priceCents: 1000,
    imagePath: null,
    isActive: true,
    recipe: [],
    createdAt: '2026-11-30T12:00:00.000Z',
    updatedAt: '2026-11-30T12:00:00.000Z',
    ...overrides,
  } as Product;
}

describe('analyzeInventory', () => {
  it('resume el stock y calcula porciones, insumo limitante, costo y margen', () => {
    const result = analyzeInventory({
      stock,
      products: [
        product({
          id: '00000000-0000-4000-8000-0000000000a1',
          name: 'Malteada',
          priceCents: 1500,
          recipe: [
            { ingredientId: LECHE, quantity: 200 },
            { ingredientId: AZUCAR, quantity: 10 },
          ],
        }),
        product({
          id: '00000000-0000-4000-8000-0000000000a2',
          name: 'Vaso de leche',
          recipe: [{ ingredientId: LECHE, quantity: 250 }],
        }),
        product({ id: '00000000-0000-4000-8000-0000000000a3', name: 'Agua' }),
        product({
          id: '00000000-0000-4000-8000-0000000000a4',
          name: 'Inactivo',
          isActive: false,
          recipe: [{ ingredientId: LECHE, quantity: 1 }],
        }),
      ],
    });

    expect(result).toMatchObject({
      totalItems: 2,
      alertCount: 1,
      negativeCount: 0,
      totalValueCents: 1024,
      soldOutCount: 0,
      lowCount: 1,
    });
    expect(result.products.map((p) => p.productName)).toEqual([
      'Malteada',
      'Vaso de leche',
      'Agua',
    ]);
    // Leche alcanza para 10, azúcar para 3: limita el azúcar.
    expect(result.products[0]).toMatchObject({
      portions: 3,
      limitingIngredient: 'Azúcar',
      costCents: 108, // 200 × 0,5 + 10 × 0,8
      marginCents: 1392,
      status: 'pocas',
    });
    expect(result.products[1]).toMatchObject({ portions: 8, status: 'ok' });
    expect(result.products[2]).toMatchObject({ portions: null, status: 'sin_receta' });
  });

  it('marca como agotado un producto cuyo insumo no tiene stock', () => {
    const result = analyzeInventory({
      stock: [stockRow({ quantity: -50, status: 'negativo', totalValueCents: 0 })],
      products: [product({ recipe: [{ ingredientId: LECHE, quantity: 100 }] })],
    });
    expect(result.negativeCount).toBe(1);
    expect(result.products[0]).toMatchObject({ portions: 0, status: 'agotado' });
  });
});

describe('exportCsv', () => {
  it('arma el CSV de stock con ";" y coma decimal, y escapa celdas con separador', () => {
    const csv = exportCsv({
      report: 'stock',
      rows: [stockRow({ ingredientName: 'Leche; entera' })],
    });
    const [header, row] = csv.trimEnd().split('\r\n');
    expect(header).toBe(STOCK_CSV_HEADER.join(';'));
    expect(row).toBe(`${LECHE};"Leche; entera";ml;2000;1000;10,00;Normal;`);
  });

  it('arma una fila por cada insumo de cada compra', () => {
    const csv = exportCsv({
      report: 'purchases',
      rows: [
        {
          id: 'p1',
          purchasedOn: '2026-11-30',
          supplier: 'Pil',
          note: '',
          totalCents: 2500,
          createdBy: null,
          createdAt: '2026-11-30T12:00:00.000Z',
          items: [
            {
              ingredientId: LECHE,
              ingredientName: 'Leche',
              unit: 'ml',
              quantity: 2000,
              costCents: 1000,
            },
            {
              ingredientId: AZUCAR,
              ingredientName: 'Azúcar',
              unit: 'g',
              quantity: 1000,
              costCents: 1500,
            },
          ],
        },
      ],
    });
    expect(csv.trimEnd().split('\r\n')).toEqual([
      'fecha;proveedor;insumo;cantidad;unidad;costo_bs;total_compra_bs;nota',
      '2026-11-30;Pil;Leche;2000;ml;10,00;25,00;',
      '2026-11-30;Pil;Azúcar;1000;g;15,00;25,00;',
    ]);
  });
});

describe('parseCountCsv', () => {
  it('lee la plantilla exportada: ajustes, sin cambios, vacíos y errores', () => {
    const text =
      '﻿' +
      [
        STOCK_CSV_HEADER.join(';'),
        `${LECHE};Leche;ml;2000;1000;10,00;Normal;1800`,
        `${AZUCAR};Azúcar;g;30;1000;0,24;Bajo mínimo;30`,
        ';Chocolate;g;0;0;0,00;Normal;100',
        '',
      ].join('\r\n');

    const result = parseCountCsv({ text, stock });
    expect(result.changes).toEqual([
      {
        ingredientId: LECHE,
        ingredientName: 'Leche',
        unit: 'ml',
        current: 2000,
        counted: 1800,
        difference: -200,
      },
    ]);
    expect(result.unchanged).toBe(1);
    expect(result.errors).toEqual([{ line: 4, message: 'Insumo no encontrado en el inventario.' }]);
  });

  it('acepta un CSV simple por nombre con "," y valida la cantidad', () => {
    const text = 'Insumo,Conteo\nazucar,12.5\nLECHE,\nLeche,2100\nleche,3000\n';
    const result = parseCountCsv({ text, stock });
    expect(result.skipped).toBe(1);
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0]).toMatchObject({ ingredientName: 'Leche', difference: 100 });
    expect(result.errors.map((e) => e.line)).toEqual([2, 5]);
    expect(result.errors[1]?.message).toBe('Leche aparece más de una vez.');
  });

  it('avisa si faltan las columnas necesarias', () => {
    const result = parseCountCsv({ text: 'nombre;cantidad\nLeche;1', stock });
    expect(result.errors[0]?.line).toBe(1);
    expect(result.changes).toEqual([]);
  });
});

describe('handleRequest', () => {
  it('responde con el mismo id y el resultado, como lo haría el worker', () => {
    const response = handleRequest({ id: 7, task: 'analyze', input: { stock, products: [] } });
    expect(response).toMatchObject({ id: 7, ok: true, result: { totalItems: 2 } });
  });

  it('devuelve el error en lugar de romper el worker', () => {
    const response = handleRequest({
      id: 8,
      task: 'exportCsv',
      input: { report: 'purchases', rows: null as never },
    });
    expect(response).toMatchObject({ id: 8, ok: false });
  });
});
