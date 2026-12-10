import { SegmentNav } from '@/components/segment-nav';

const POS_LINKS = [
  { to: '/caja', label: 'Nueva venta', end: true },
  { to: '/caja/pedidos', label: 'Pedidos del día' },
  { to: '/caja/turno', label: 'Turno' },
  { to: '/caja/impresora', label: 'Impresora' },
] as const;

export function PosNav() {
  return <SegmentNav label="Navegación de caja" links={POS_LINKS} />;
}
