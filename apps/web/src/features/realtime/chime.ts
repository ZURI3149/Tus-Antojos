import { createContext, useContext } from 'react';

/**
 * Tono corto de aviso (SPEC-orders-realtime RT-D6). `play` devuelve `false` solo si el
 * navegador tiene el audio bloqueado (sin una interacción previa); `unlock` se llama desde un
 * toque. Sin Web Audio no hay nada que desbloquear: se calla y devuelve `true`.
 */
export interface Chime {
  play(): boolean;
  unlock(): Promise<boolean>;
}

/** Dos notas breves generadas con Web Audio: sin archivos de audio. */
export function createWebAudioChime(): Chime {
  let ctx: AudioContext | undefined;
  const context = () => (ctx ??= new AudioContext());

  return {
    play() {
      if (typeof AudioContext === 'undefined') return true;
      const audio = context();
      if (audio.state !== 'running') {
        // Sin interacción previa queda suspendido; se reintenta por si ya la hubo.
        void audio.resume().catch(() => undefined);
        return false;
      }
      const start = audio.currentTime;
      for (const [i, freq] of [880, 1320].entries()) {
        const at = start + i * 0.16;
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.15);
        osc.connect(gain).connect(audio.destination);
        osc.start(at);
        osc.stop(at + 0.16);
      }
      return true;
    },
    async unlock() {
      if (typeof AudioContext === 'undefined') return true;
      const audio = context();
      await audio.resume().catch(() => undefined);
      return audio.state === 'running';
    },
  };
}

const silent: Chime = { play: () => true, unlock: async () => true };

export const ChimeContext = createContext<Chime>(silent);

export function useChime(): Chime {
  return useContext(ChimeContext);
}
