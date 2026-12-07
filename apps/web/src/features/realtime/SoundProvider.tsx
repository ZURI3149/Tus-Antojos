import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useChime } from './chime';
import {
  readSoundPreference,
  SoundContext,
  writeSoundPreference,
  type SoundState,
} from './sound-state';

/** Sonido de los avisos con el interruptor "Sonido" (SPEC-orders-realtime RT-D6, S6). */
export function SoundProvider({ children }: { children: ReactNode }) {
  const chime = useChime();
  const [enabled, setEnabledState] = useState(readSoundPreference);
  const [blocked, setBlocked] = useState(false);
  const on = useRef(enabled);

  const setEnabled = useCallback((value: boolean) => {
    on.current = value;
    setEnabledState(value);
    writeSoundPreference(value);
  }, []);

  const notify = useCallback(() => {
    if (!on.current) return;
    if (!chime.play()) setBlocked(true);
  }, [chime]);

  const unlock = useCallback(async () => {
    if (await chime.unlock()) setBlocked(false);
  }, [chime]);

  const value = useMemo<SoundState>(
    () => ({ enabled, setEnabled, blocked: blocked && enabled, unlock, notify }),
    [enabled, setEnabled, blocked, unlock, notify],
  );
  return <SoundContext.Provider value={value}>{children}</SoundContext.Provider>;
}
