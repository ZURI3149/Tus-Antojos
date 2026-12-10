import { SegmentNav } from '@/components/segment-nav';
import { CATALOG_SECTIONS } from './sections';

const LINKS = CATALOG_SECTIONS.map((s) => ({ to: s.path, label: s.label }));

export function CatalogNav() {
  return <SegmentNav label="Catálogo" links={LINKS} />;
}
