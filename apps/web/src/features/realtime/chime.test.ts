import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWebAudioChime } from './chime';

/** RT-D6, S6: el tono no suena con el audio suspendido y se activa con `unlock`. */
class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  state: 'suspended' | 'running' = 'suspended';
  currentTime = 0;
  destination = {};
  oscillators = 0;
  resume = vi.fn(async () => {
    if (FakeAudioContext.allowResume) this.state = 'running';
  });
  static allowResume = false;
  constructor() {
    FakeAudioContext.instances.push(this);
  }
  createOscillator() {
    this.oscillators++;
    return { type: '', frequency: { value: 0 }, connect: (n: unknown) => n, start() {}, stop() {} };
  }
  createGain() {
    const node = {
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect: (n: unknown) => n,
    };
    return node;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeAudioContext.instances = [];
  FakeAudioContext.allowResume = false;
});

describe('createWebAudioChime', () => {
  it('bloqueado: no suena e intenta reanudar', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const chime = createWebAudioChime();
    expect(chime.play()).toBe(false);
    const ctx = FakeAudioContext.instances[0]!;
    expect(ctx.resume).toHaveBeenCalled();
    expect(ctx.oscillators).toBe(0);
  });

  it('tras un toque (unlock) suena con dos notas, siempre con el mismo contexto', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const chime = createWebAudioChime();
    FakeAudioContext.allowResume = true;
    expect(await chime.unlock()).toBe(true);
    expect(chime.play()).toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(FakeAudioContext.instances[0]!.oscillators).toBe(2);
  });

  it('sin Web Audio no rompe ni pide desbloquear nada', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const chime = createWebAudioChime();
    expect(chime.play()).toBe(true);
    expect(await chime.unlock()).toBe(true);
  });
});
