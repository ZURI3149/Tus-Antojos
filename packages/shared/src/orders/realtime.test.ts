import { describe, expect, it } from 'vitest';
import {
  APURAR_COOLDOWN_MS,
  APURAR_HIGHLIGHT_MS,
  CALL_REASON_LABELS,
  CALL_REASONS,
  orderChangeSchema,
  orderSignalSchema,
  presenceSchema,
  REALTIME_EVENTS,
  REALTIME_TOPIC,
} from './realtime';

// SPEC-orders-realtime RT-D2, RT-D3, RT-D4, RT-10.
const ID = '6f1c2b0e-8a4d-4f5e-9b7a-1c2d3e4f5a6b';
const from = { name: 'Cajero de Prueba', screen: 'caja' as const };

describe('canal y eventos', () => {
  it('tema y nombres de eventos fijos (los usa el disparador de la base)', () => {
    expect(REALTIME_TOPIC).toBe('pedidos');
    expect(REALTIME_EVENTS).toEqual({ orderChange: 'pedido', signal: 'senal' });
    expect(APURAR_COOLDOWN_MS).toBe(60_000);
    expect(APURAR_HIGHLIGHT_MS).toBe(120_000);
  });
});

describe('orderChangeSchema (RT-D2)', () => {
  const change = {
    id: ID,
    orderNumber: 12,
    businessDate: '2026-12-07',
    status: 'pendiente',
    previousStatus: null,
  };

  it('acepta un pedido nuevo y un cambio de estado', () => {
    expect(orderChangeSchema.parse(change)).toEqual(change);
    expect(
      orderChangeSchema.safeParse({ ...change, status: 'listo', previousStatus: 'en_preparacion' })
        .success,
    ).toBe(true);
  });

  it.each([
    ['sin id', { ...change, id: undefined }],
    ['id que no es uuid', { ...change, id: 'x' }],
    ['estado desconocido', { ...change, status: 'cocinando' }],
    ['fecha mal escrita', { ...change, businessDate: '07/12/2026' }],
    ['número no entero', { ...change, orderNumber: 1.5 }],
    ['con montos (no deben viajar)', { ...change, totalCents: 4500 }],
  ])('rechaza: %s', (_label, value) => {
    expect(orderChangeSchema.safeParse(value).success).toBe(false);
  });
});

describe('orderSignalSchema (RT-D4)', () => {
  it('acepta Apurar y Llamar a caja con un motivo de la lista', () => {
    const apurar = { kind: 'apurar', orderId: ID, orderNumber: 12, from };
    const llamar = {
      kind: 'llamar',
      orderId: ID,
      orderNumber: 12,
      reason: 'falta_producto',
      from: { name: 'Cocina de Prueba', screen: 'cocina' },
    };
    expect(orderSignalSchema.parse(apurar)).toEqual(apurar);
    expect(orderSignalSchema.parse(llamar)).toEqual(llamar);
  });

  it.each([
    ['tipo desconocido', { kind: 'chat', orderId: ID, orderNumber: 1, from }],
    ['llamar sin motivo', { kind: 'llamar', orderId: ID, orderNumber: 1, from }],
    [
      'motivo fuera de la lista',
      { kind: 'llamar', orderId: ID, orderNumber: 1, reason: 'hola', from },
    ],
    ['texto libre de más', { kind: 'apurar', orderId: ID, orderNumber: 1, from, text: '¡ya!' }],
    ['sin remitente', { kind: 'apurar', orderId: ID, orderNumber: 1 }],
    [
      'pantalla desconocida',
      { kind: 'apurar', orderId: ID, orderNumber: 1, from: { name: 'x', screen: 'admin' } },
    ],
    [
      'nombre larguísimo',
      {
        kind: 'apurar',
        orderId: ID,
        orderNumber: 1,
        from: { name: 'x'.repeat(121), screen: 'caja' },
      },
    ],
  ])('rechaza: %s', (_label, value) => {
    expect(orderSignalSchema.safeParse(value).success).toBe(false);
  });

  it('los tres motivos aprobados, con su texto (Q2)', () => {
    expect(CALL_REASONS).toEqual(['falta_producto', 'consulta', 'listo_recoger']);
    expect(CALL_REASON_LABELS).toEqual({
      falta_producto: 'Falta un producto',
      consulta: 'Consulta sobre el pedido',
      listo_recoger: 'Pedido listo para recoger',
    });
  });
});

describe('presenceSchema (RT-D3)', () => {
  const presence = {
    screen: 'cocina',
    name: 'Cocina de Prueba',
    role: 'cocina',
    since: '2026-12-07T14:00:00.000Z',
  };

  it('acepta una pantalla y descarta lo que agrega Realtime (presence_ref)', () => {
    expect(presenceSchema.parse({ ...presence, presence_ref: 'abc' })).toEqual(presence);
  });

  it.each([
    ['pantalla desconocida', { ...presence, screen: 'admin' }],
    ['rol desconocido', { ...presence, role: 'cliente' }],
    ['fecha mal escrita', { ...presence, since: 'ayer' }],
  ])('rechaza: %s', (_label, value) => {
    expect(presenceSchema.safeParse(value).success).toBe(false);
  });
});
