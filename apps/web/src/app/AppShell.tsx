import { useState } from 'react';
import { LogOut, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router';
import { NetworkBadge } from '@/components/network-badge';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { useAuth } from '@/features/auth/auth-context';
import { useProfile } from '@/features/auth/use-profile';
import { OrdersRealtimeProvider } from '@/features/realtime/OrdersRealtimeProvider';
import { CashierAlerts } from '@/features/realtime/CashierAlerts';
import { PresenceBadge } from '@/features/realtime/PresenceBadge';
import { SoundProvider } from '@/features/realtime/SoundProvider';
import { SoundToggle } from '@/features/realtime/SoundToggle';
import { RealtimeBadge } from '@/features/realtime/RealtimeBadge';
import { cn } from '@/lib/utils';
import { NAV_BY_ROLE } from './nav';
import { ROLE_LABELS } from './roles';
import { SidebarNav } from './SidebarNav';
import { useSidebarMode } from './use-sidebar-mode';
import { useSignOutAndLeave } from './use-sign-out';

/**
 * Estructura de la app: franja naranja (sesión y estado), cabecera con el logo y, debajo,
 * el menú lateral y el contenido.
 * - Celular (< 768 px): el menú se abre en un cajón desde el botón de la cabecera.
 * - Tablet y plegables (768–1279 px): riel de íconos, ampliable.
 * - Escritorio (≥ 1280 px): menú completo, contraíble.
 * En pantallas 2K/4K/8K todo escala con el tamaño de letra base (index.css).
 */
export function AppShell() {
  const { session } = useAuth();
  const { data: profile } = useProfile();
  const signOut = useSignOutAndLeave();
  const { pathname } = useLocation();
  // La cocina arranca en riel: la cola de pedidos necesita el ancho.
  const sidebar = useSidebarMode(profile?.role === 'cocina' ? 'collapsed' : 'auto');
  const [drawerOpen, setDrawerOpen] = useState(false);
  if (!profile) return null;
  // Caja y cocina muestran el estado del canal (RT-D7) y anuncian su presencia (RT-D3);
  // en /admin el canal se abre igual, pero el admin no cuenta como pantalla.
  const screen = /^\/(caja|cocina)(\/|$)/.exec(pathname)?.[1] as 'caja' | 'cocina' | undefined;
  const groups = NAV_BY_ROLE[profile.role];
  const displayName = profile.fullName || session?.user.email || '';

  return (
    <OrdersRealtimeProvider me={screen ? { screen, name: displayName, role: profile.role } : null}>
      <SoundProvider>
        {screen === 'caja' && <CashierAlerts />}
        <div className="flex min-h-svh flex-col bg-background pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
          {/* Franja superior: estado de la conexión, quién está conectado y salida. */}
          <div className="bg-brand text-brand-foreground">
            <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1 text-xs sm:px-6">
              <span className="hidden font-heading tracking-wide lg:inline">
                Punto de venta y gestión
              </span>
              <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1 sm:gap-x-3">
                <NetworkBadge />
                {screen && <RealtimeBadge />}
                {screen && <PresenceBadge screen={screen} />}
                {screen && <SoundToggle />}
                <span data-slot="user-name" className="hidden max-w-48 truncate sm:inline">
                  {displayName}
                </span>
                <span
                  data-slot="role-badge"
                  className="rounded-sm bg-gold px-2 py-0.5 font-heading text-[0.7rem] font-semibold tracking-wider text-gold-foreground uppercase"
                >
                  {ROLE_LABELS[profile.role]}
                </span>
                <button
                  type="button"
                  onClick={signOut}
                  className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-sm px-2 font-heading tracking-wider uppercase outline-none hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-brand-foreground/60 pointer-coarse:min-h-10 pointer-coarse:min-w-10"
                >
                  <LogOut aria-hidden className="size-3.5" />
                  <span className="sr-only sm:not-sr-only">Cerrar sesión</span>
                </button>
              </div>
            </div>
          </div>

          <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
            <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Abrir menú"
                aria-haspopup="dialog"
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-md border outline-none hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50 md:hidden"
              >
                <Menu aria-hidden className="size-5" />
              </button>
              <button
                type="button"
                onClick={sidebar.toggle}
                aria-label={sidebar.expanded ? 'Contraer menú lateral' : 'Expandir menú lateral'}
                aria-expanded={sidebar.expanded}
                aria-controls="menu-lateral"
                className="hidden size-9 shrink-0 items-center justify-center rounded-md border outline-none hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50 md:inline-flex"
              >
                {sidebar.expanded ? (
                  <PanelLeftClose aria-hidden className="size-4" />
                ) : (
                  <PanelLeftOpen aria-hidden className="size-4" />
                )}
              </button>
              <Link
                to="/"
                className="flex min-w-0 items-center gap-3 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <picture className="contents">
                  <source srcSet="/logo1.webp" type="image/webp" />
                  <img
                    src="/logo1.png"
                    alt="Logo Tus Antojos"
                    className="size-10 shrink-0 rounded-md object-contain"
                  />
                </picture>
                <span className="truncate font-heading text-base font-normal tracking-[0.12em] uppercase min-[360px]:tracking-[0.22em] sm:text-lg">
                  Tus <span className="text-brand">Antojos</span>
                </span>
              </Link>
            </div>
          </header>

          <div className="flex flex-1">
            <aside
              id="menu-lateral"
              className={cn(
                'sticky top-16 hidden h-[calc(100svh-4rem)] shrink-0 border-r bg-sidebar transition-[width] duration-200 md:block',
                sidebar.mode === 'auto' && 'w-[4.75rem] xl:w-64',
                sidebar.mode === 'expanded' && 'w-64',
                sidebar.mode === 'collapsed' && 'w-[4.75rem]',
              )}
            >
              <div className="h-full overflow-y-auto overscroll-contain px-3 py-6">
                <SidebarNav groups={groups} mode={sidebar.mode} />
              </div>
            </aside>

            <div className="flex min-w-0 flex-1 flex-col">
              <main className="mx-auto w-full max-w-[100rem] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
                <Outlet />
              </main>
              <footer className="border-t">
                <div className="mx-auto flex w-full max-w-[100rem] flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:px-6 lg:px-10">
                  <span className="font-heading tracking-[0.2em] uppercase">Tus Antojos</span>
                  <span>Un antojo a la vez</span>
                </div>
              </footer>
            </div>
          </div>

          {/* Celular: el mismo menú en un cajón modal (Esc o tocar fuera lo cierra). */}
          <ModalDialog
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            title="Menú"
            className="inset-y-0 left-0 m-0 h-svh max-h-none w-72 max-w-[85vw] overflow-y-auto rounded-none rounded-r-xl p-4 md:hidden"
          >
            <div className="flex items-center gap-3 rounded-md bg-secondary p-3">
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-soft font-heading text-sm font-semibold text-soft-foreground"
              >
                {displayName.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{displayName}</span>
                <span className="block text-xs text-muted-foreground">
                  {ROLE_LABELS[profile.role]}
                </span>
              </span>
            </div>
            <SidebarNav groups={groups} mode="full" onNavigate={() => setDrawerOpen(false)} />
          </ModalDialog>
        </div>
      </SoundProvider>
    </OrdersRealtimeProvider>
  );
}
