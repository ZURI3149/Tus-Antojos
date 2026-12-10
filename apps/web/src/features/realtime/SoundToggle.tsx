import { Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSound } from './sound-state';

/** Interruptor "Sonido" y, si el navegador bloqueó el audio, el botón para activarlo (S6). */
export function SoundToggle() {
  const { enabled, setEnabled, blocked, unlock } = useSound();
  const Icon = enabled ? Volume2 : VolumeX;
  return (
    <>
      {blocked && (
        <button
          type="button"
          onClick={() => void unlock()}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-sm bg-brand-foreground px-2 font-heading text-[0.7rem] font-medium tracking-wider whitespace-nowrap text-gold uppercase outline-none focus-visible:ring-2 focus-visible:ring-brand-foreground/60"
        >
          <VolumeX aria-hidden className="size-3.5" />
          Activar sonido
          <span className="sr-only"> (el navegador lo bloqueó)</span>
        </button>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Sonido"
        title={enabled ? 'Sonido activado' : 'Sonido desactivado'}
        onClick={() => setEnabled(!enabled)}
        className={cn(
          'inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-sm px-2 font-heading tracking-wider uppercase outline-none hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-brand-foreground/60',
          !enabled && 'text-brand-foreground/75',
        )}
      >
        <Icon aria-hidden className="size-3.5" />
        <span className="sr-only sm:not-sr-only">Sonido</span>
      </button>
    </>
  );
}
