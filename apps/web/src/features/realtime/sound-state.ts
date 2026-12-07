import { createContext, useContext } from 'react';

export const SOUND_STORAGE_KEY = 'tus-antojos:sonido';

export interface SoundState {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  /** El navegador no dejó sonar el último aviso: hay que ofrecer activarlo con un toque. */
  blocked: boolean;
  unlock: () => Promise<void>;
  /** Suena si el interruptor está encendido. */
  notify: () => void;
}

export const SoundContext = createContext<SoundState>({
  enabled: false,
  setEnabled: () => {},
  blocked: false,
  unlock: async () => {},
  notify: () => {},
});

export function useSound(): SoundState {
  return useContext(SoundContext);
}

/** Preferencia por dispositivo; activada si nunca se tocó o si no se puede leer. */
export function readSoundPreference(): boolean {
  try {
    return localStorage.getItem(SOUND_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function writeSoundPreference(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // Sin almacenamiento (modo privado estricto): vale solo para esta pestaña.
  }
}
