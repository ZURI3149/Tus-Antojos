import { useCallback, useState, useSyncExternalStore } from 'react';

/**
 * Cómo se ve el menú lateral en tablet y escritorio:
 * - auto: riel de íconos hasta 1280 px de ancho (tablets, plegables abiertos) y completo desde ahí.
 * - expanded / collapsed: lo que eligió el usuario con el botón de la cabecera.
 * Se recuerda por dispositivo; si el almacenamiento no está disponible, queda en auto.
 */
export type SidebarMode = 'auto' | 'expanded' | 'collapsed';

const KEY = 'tus-antojos:sidebar';
const WIDE = '(min-width: 80rem)';

function readSaved(): SidebarMode | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'expanded' || v === 'collapsed' ? v : null;
  } catch {
    return null;
  }
}

function subscribeWide(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {};
  const mql = window.matchMedia(WIDE);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}

function isWide(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(WIDE).matches;
}

/** `fallback`: el modo mientras el usuario no haya elegido uno en este dispositivo. */
export function useSidebarMode(fallback: SidebarMode = 'auto') {
  const [saved, setSaved] = useState<SidebarMode | null>(readSaved);
  const mode = saved ?? fallback;
  const wide = useSyncExternalStore(subscribeWide, isWide, () => true);
  const expanded = mode === 'auto' ? wide : mode === 'expanded';

  const toggle = useCallback(() => {
    const next: SidebarMode = expanded ? 'collapsed' : 'expanded';
    setSaved(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Sin almacenamiento: vale solo en esta visita.
    }
  }, [expanded]);

  return { mode, expanded, toggle };
}
