import { NavLink } from 'react-router';
import { cn } from '@/lib/utils';
import type { NavGroup } from './nav';
import type { SidebarMode } from './use-sidebar-mode';

/**
 * Menú agrupado (Principal, Operaciones, Gestión…). En modo riel los textos quedan solo para
 * lectores de pantalla y cada ícono muestra su nombre al pasar el puntero.
 * `mode` "full" es el del cajón del celular: siempre con textos.
 */
export function SidebarNav({
  groups,
  mode,
  onNavigate,
}: {
  groups: readonly NavGroup[];
  mode: SidebarMode | 'full';
  onNavigate?: () => void;
}) {
  // Clases que ocultan el texto en riel: siempre (collapsed) o hasta xl (auto).
  const railHidden =
    mode === 'collapsed' ? 'sr-only' : mode === 'auto' ? 'max-xl:sr-only' : undefined;

  return (
    <nav aria-label="Principal" className="flex flex-col gap-5">
      {groups.map((group) => {
        const titleId = `nav-${group.title.toLowerCase().replace(/\s+/g, '-')}`;
        return (
          <div key={group.title} className="flex flex-col gap-1">
            <p
              id={titleId}
              className={cn(
                'px-3 pb-1 font-heading text-[0.65rem] font-semibold tracking-[0.16em] text-muted-foreground uppercase',
                railHidden,
              )}
            >
              {group.title}
            </p>
            {railHidden && (
              <span
                aria-hidden
                className={cn(
                  'mx-auto mb-1 h-px w-6 bg-border',
                  mode === 'auto' ? 'xl:hidden' : undefined,
                )}
              />
            )}
            <ul aria-labelledby={titleId} className="flex flex-col gap-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.path}>
                    <NavLink
                      to={item.path}
                      end={item.end}
                      title={item.label}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cn(
                          'flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                          mode === 'collapsed' && 'justify-center px-0',
                          mode === 'auto' && 'max-xl:justify-center max-xl:px-0',
                          isActive
                            ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground'
                            : 'text-foreground/75 hover:bg-secondary hover:text-foreground',
                        )
                      }
                    >
                      <Icon aria-hidden className="size-5 shrink-0" strokeWidth={1.8} />
                      <span className={cn('truncate', railHidden)}>{item.label}</span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
