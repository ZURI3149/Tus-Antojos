import { NavLink } from 'react-router';
import { cn } from '@/lib/utils';

const LINKS = [
  { to: '/caja', label: 'Nueva venta', end: true },
  { to: '/caja/pedidos', label: 'Pedidos del día', end: false },
  { to: '/caja/turno', label: 'Turno', end: false },
  { to: '/caja/impresora', label: 'Impresora', end: false },
];

export function PosNav() {
  return (
    <nav aria-label="Navegación de caja" className="flex flex-wrap gap-2">
      {LINKS.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          end={link.end}
          className={({ isActive }) =>
            cn(
              'rounded-full border px-4 py-1.5 font-heading text-xs tracking-[0.12em] uppercase transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              isActive
                ? 'border-primary bg-primary text-primary-foreground'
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
