
import { useState } from 'react';
import {
  LogOut,
  Menu,
  X,
  LayoutDashboard,
  ShoppingCart,
  ChefHat,
  ClipboardList,
  Printer,
  Package,
  Tags,
  Wheat,
  Boxes,
  Percent,
  Users,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router';
import { NetworkBadge } from '@/components/network-badge';
import { useAuth } from '@/features/auth/auth-context';
import { useProfile } from '@/features/auth/use-profile';
import { cn } from '@/lib/utils';
import { ROLE_LABELS } from './roles';
import { useSignOutAndLeave } from './use-sign-out';

type MenuItem = {
  path: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
};

type MenuGroup = {
  title: string;
  items: MenuItem[];
};

export function AppShell() {
  const { session } = useAuth();
  const { data: profile } = useProfile();
  const signOut = useSignOutAndLeave();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!profile) return null;

  const isAdmin = profile.role === 'admin';
  const isCashier = profile.role === 'cajero';
  const isKitchen = profile.role === 'cocina';

  const menuGroups: MenuGroup[] = isAdmin
    ? [
        {
          title: 'Principal',
          items: [
            {
              path: '/admin',
              label: 'Dashboard',
              icon: LayoutDashboard,
              end: true,
            },
          ],
        },
        {
          title: 'Operaciones',
          items: [
            { path: '/caja', label: 'Caja', icon: ShoppingCart },
            { path: '/cocina', label: 'Cocina', icon: ChefHat },
            { path: '/admin/pedidos', label: 'Pedidos', icon: ClipboardList },
          ],
        },
        {
          title: 'Gestión',
          items: [
            { path: '/admin/productos', label: 'Productos', icon: Package },
            { path: '/admin/categorias', label: 'Categorías', icon: Tags },
            { path: '/admin/insumos', label: 'Insumos', icon: Wheat },
            { path: '/admin/inventario', label: 'Inventario', icon: Boxes },
            { path: '/admin/compras', label: 'Compras', icon: ShoppingCart },
            { path: '/admin/promociones', label: 'Promociones', icon: Percent },
            { path: '/admin/usuarios', label: 'Usuarios', icon: Users },
          ],
        },
      ]
    : isCashier
      ? [
          {
            title: 'Operaciones',
            items: [
              { path: '/caja', label: 'Caja', icon: ShoppingCart, end: true },
              { path: '/caja/pedidos', label: 'Pedidos', icon: ClipboardList },
              { path: '/caja/impresora', label: 'Impresora', icon: Printer },
            ],
          },
        ]
      : isKitchen
        ? [
            {
              title: 'Operaciones',
              items: [
                { path: '/cocina', label: 'Cocina', icon: ChefHat, end: true },
              ],
            },
          ]
        : [];

  const displayName =
    profile.fullName || session?.user.email || 'Usuario';

  return (
    <div className="flex min-h-svh flex-col bg-background">
      {/* Barra superior: información de sesión */}
      <div className="bg-[#F28C28] text-white">
        <div className="mx-auto flex w-full items-center gap-3 px-4 py-1.5 text-xs">
          <span className="hidden font-heading font-light tracking-wide sm:inline">
            Punto de venta y gestión
          </span>

          <div className="ml-auto flex min-w-0 items-center gap-3">
            <NetworkBadge />

            <span className="truncate">{displayName}</span>

            <span
              data-slot="role-badge"
              className="rounded-sm bg-[#FFD166] px-2 py-0.5 font-heading text-[0.7rem] font-semibold tracking-wider text-[#292929] uppercase"
            >
              {ROLE_LABELS[profile.role]}
            </span>

            <button
              type="button"
              onClick={signOut}
              className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-sm px-2 font-heading tracking-wider uppercase outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <LogOut aria-hidden className="size-3.5" />
              <span className="sr-only sm:not-sr-only">Cerrar sesión</span>
            </button>
          </div>
        </div>
      </div>

      {/* Encabezado */}
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="flex min-h-16 items-center gap-4 px-4">
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label={mobileOpen ? 'Cerrar menú' : 'Abrir menú'}
            className="inline-flex size-10 items-center justify-center rounded-md border hover:bg-secondary md:hidden"
          >
            {mobileOpen ? (
              <X className="size-5" />
            ) : (
              <Menu className="size-5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expandir menú lateral' : 'Contraer menú lateral'}
            className="hidden size-9 items-center justify-center rounded-md border hover:bg-secondary md:inline-flex"
          >
            {collapsed ? (
              <ChevronRight className="size-4" />
            ) : (
              <ChevronLeft className="size-4" />
            )}
          </button>

          <Link
            to="/"
            className="flex items-center gap-3 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <picture className="contents">
              <source srcSet="/logo1.webp" type="image/webp" />
              <img
                src="/logo1.png"
                alt="Logo Tus Antojos"
                className="size-10 rounded-md object-contain"
              />
            </picture>

            <span className="font-heading text-lg font-normal tracking-[0.22em] uppercase">
              Tus <span className="text-primary">Antojos</span>
            </span>
          </Link>
        </div>
      </header>

      {/* Estructura principal: menú lateral + contenido */}
      <div className="relative flex flex-1">
        {/* Fondo para menú móvil */}
        {mobileOpen && (
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 z-30 bg-black/40 md:hidden"
          />
        )}

        {/* Menú lateral */}
        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-40 flex flex-col border-r bg-card pt-16 transition-all duration-200 md:sticky md:top-16 md:z-10 md:h-[calc(100svh-4rem)] md:pt-0',
            collapsed ? 'w-[76px]' : 'w-64',
            mobileOpen
              ? 'translate-x-0'
              : '-translate-x-full md:translate-x-0',
          )}
        >
          <div className="flex-1 space-y-6 overflow-y-auto px-3 py-6">
            {menuGroups.map((group) => (
              <section key={group.title}>
                {!collapsed && (
                  <h2 className="mb-3 px-3 font-heading text-[0.65rem] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
                    {group.title}
                  </h2>
                )}

                <nav className="space-y-1" aria-label={group.title}>
                  {group.items.map((item) => {
                    const Icon = item.icon;

                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        end={item.end}
                        title={collapsed ? item.label : undefined}
                        onClick={() => setMobileOpen(false)}
                        className={({ isActive }) =>
                          cn(
                            'flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                            collapsed && 'justify-center px-2',
                            isActive
                            
                           ? 'bg-[#EAEAEA] font-semibold text-[#292929]'
                          : 'text-foreground/75 hover:bg-secondary hover:text-foreground',
                          )
                        }
                      >
                        <Icon
                          aria-hidden
                          className="size-5 shrink-0"
                          strokeWidth={1.8}
                        />

                        {!collapsed && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </NavLink>
                    );
                  })}
                </nav>
              </section>
            ))}
          </div>

          {/* Usuario y salida */}
          <div className="border-t p-3">
            <div
              className={cn(
                'flex items-center gap-3 rounded-md bg-secondary p-3',
                collapsed && 'justify-center px-1',
              )}
              title={collapsed ? displayName : undefined}
            >
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-background font-heading text-sm font-semibold">
                {displayName.charAt(0).toUpperCase()}
              </div>

              {!collapsed && (
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{displayName}</p>
                  <p className="text-xs text-muted-foreground">
                    {ROLE_LABELS[profile.role]}
                  </p>
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* CONTENIDO CENTRAL: se conserva sin modificar */}
        <div className="flex min-w-0 flex-1 flex-col">
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
            <Outlet />
          </main>

          <footer className="border-t bg-secondary">
            <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground">
              <span className="font-heading tracking-[0.2em] uppercase">
                Tus Antojos
              </span>
              <span>Hecho con cariño, un antojo a la vez</span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
