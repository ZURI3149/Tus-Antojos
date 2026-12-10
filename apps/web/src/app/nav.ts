import type { AppRole } from '@tus-antojos/shared';
import {
  Boxes,
  ChartColumn,
  ChefHat,
  ClipboardList,
  LayoutDashboard,
  Package,
  Percent,
  Printer,
  ShoppingBag,
  ShoppingCart,
  Tags,
  Users,
  Wallet,
  Wheat,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Activo solo en la ruta exacta (la portada de una sección). */
  end?: boolean;
}

export interface NavGroup {
  title: string;
  items: readonly NavItem[];
}

/**
 * Menú lateral por rol. Cada ruta debe existir en router.tsx y estar permitida para el rol
 * (las secciones de roles.ts siguen decidiendo el acceso).
 */
export const NAV_BY_ROLE: Record<AppRole, readonly NavGroup[]> = {
  admin: [
    {
      title: 'Principal',
      items: [{ path: '/admin', label: 'Administración', icon: LayoutDashboard, end: true }],
    },
    {
      title: 'Operaciones',
      items: [
        { path: '/caja', label: 'Caja', icon: ShoppingCart },
        { path: '/cocina', label: 'Cocina', icon: ChefHat },
        { path: '/admin/pedidos', label: 'Pedidos', icon: ClipboardList },
        { path: '/admin/turnos', label: 'Turnos de caja', icon: Wallet },
      ],
    },
    {
      title: 'Gestión',
      items: [
        { path: '/admin/productos', label: 'Productos', icon: Package },
        { path: '/admin/categorias', label: 'Categorías', icon: Tags },
        { path: '/admin/insumos', label: 'Insumos', icon: Wheat },
        { path: '/admin/inventario', label: 'Inventario', icon: Boxes },
        { path: '/admin/compras', label: 'Compras', icon: ShoppingBag },
        { path: '/admin/promociones', label: 'Promociones', icon: Percent },
        { path: '/admin/reportes', label: 'Reportes', icon: ChartColumn },
        { path: '/admin/usuarios', label: 'Usuarios', icon: Users },
      ],
    },
  ],
  cajero: [
    {
      title: 'Caja',
      items: [
        { path: '/caja', label: 'Nueva venta', icon: ShoppingCart, end: true },
        { path: '/caja/pedidos', label: 'Pedidos del día', icon: ClipboardList },
        { path: '/caja/turno', label: 'Turno', icon: Wallet },
        { path: '/caja/impresora', label: 'Impresora', icon: Printer },
      ],
    },
  ],
  cocina: [
    {
      title: 'Cocina',
      items: [{ path: '/cocina', label: 'Pedidos en cocina', icon: ChefHat }],
    },
  ],
};
