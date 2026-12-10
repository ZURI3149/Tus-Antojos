import { SegmentNav } from '@/components/segment-nav';
import { INVENTORY_SECTIONS } from './sections';

const LINKS = INVENTORY_SECTIONS.map((s) => ({
  to: s.path,
  label: s.label,
  end: s.path === '/admin/inventario',
}));

export function InventoryNav() {
  return <SegmentNav label="Inventario" links={LINKS} />;
}
