import { NavLink } from 'react-router';
import { cn } from '@/lib/utils';

export interface SegmentLink {
  to: string;
  label: string;
  /** Activa solo en la ruta exacta (por ejemplo, la portada de una sección). */
  end?: boolean;
}

/**
 * Subnavegación de una sección en pastillas: la activa en durazno, las demás con borde.
 * En pantallas angostas se desplaza en horizontal en vez de partirse en varias líneas.
 */
export function SegmentNav({ label, links }: { label: string; links: readonly SegmentLink[] }) {
  return (
    <nav
      aria-label={label}
      className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
    >
      {links.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          end={link.end}
          className={({ isActive }) =>
            cn(
              'inline-flex min-h-9 shrink-0 snap-start items-center rounded-full border px-4 font-heading text-xs tracking-[0.12em] whitespace-nowrap uppercase transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11',
              isActive
                ? 'border-soft bg-soft font-medium text-soft-foreground'
                : 'border-border bg-background text-foreground/80 hover:border-primary/50 hover:text-primary',
            )
          }
        >
          {link.label}
        </NavLink>
      ))}
    </nav>
  );
}
