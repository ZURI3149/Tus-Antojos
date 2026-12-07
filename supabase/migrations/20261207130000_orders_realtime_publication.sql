-- =============================================================================
-- orders_realtime_publication: la web ya escucha el canal privado `pedidos`
-- (specs/SPEC-orders-realtime.md RT-D2); `postgres_changes` de `orders` deja de usarse.
-- =============================================================================

do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime drop table public.orders;
  end if;
end
$$;
