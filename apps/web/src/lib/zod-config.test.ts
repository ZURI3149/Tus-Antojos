import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import './zod-config';

describe('configuración de Zod para la CSP', () => {
  it('activa jitless: Zod no intenta usar Function() (eval)', () => {
    expect(z.config().jitless).toBe(true);
  });

  it('validar un objeto no llama al constructor Function', () => {
    const spy = vi.spyOn(globalThis, 'Function');
    z.object({ nombre: z.string(), precio: z.number() }).parse({ nombre: 'Cono', precio: 800 });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
