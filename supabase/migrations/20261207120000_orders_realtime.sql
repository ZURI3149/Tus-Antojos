-- =============================================================================
-- orders_realtime: caja y cocina conectadas por el canal privado `pedidos`
-- (specs/SPEC-orders-realtime.md RT-D1, RT-D2).
-- - Cada pedido nuevo y cada cambio de estado se avisa por Broadcast desde la base,
--   con un payload mínimo: sin montos, pagos, cajero ni líneas (la cocina no debe
--   verlos). El mensaje sale al confirmarse la transacción.
-- - Reemplaza a `postgres_changes`; `orders` sale de la publicación en la migración
--   siguiente, cuando la web ya escucha este canal (R3).
-- - Solo los usuarios con rol de la app reciben y envían en `pedidos` (Broadcast y
--   Presence); `anon` y los desactivados no pueden unirse. Las señales entre pantallas
--   son efímeras: no tocan las tablas de la app.
-- =============================================================================

create function private.broadcast_order_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- `update of status` también dispara si se escribe el mismo estado: eso no es un cambio.
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then
    return null;
  end if;

  perform realtime.send(
    jsonb_build_object(
      'id', new.id,
      'orderNumber', new.order_number,
      'businessDate', to_char(new.business_date, 'YYYY-MM-DD'),
      'status', new.status,
      'previousStatus', case when tg_op = 'UPDATE' then old.status end
    ),
    'pedido',
    'pedidos',
    true
  );
  return null;
end;
$$;

revoke all on function private.broadcast_order_change() from public, anon, authenticated;

create trigger orders_broadcast_change
  after insert or update of status on public.orders
  for each row
  execute function private.broadcast_order_change();

-- Recibir (Broadcast y Presence) en `pedidos`: solo roles de la app.
create policy pedidos_receive
  on realtime.messages for select to authenticated
  using (
    realtime.topic() = 'pedidos'
    and realtime.messages.extension in ('broadcast', 'presence')
    and (select private.current_app_role()) is not null
  );

-- Enviar Broadcast y registrar Presence en `pedidos`: solo roles de la app.
create policy pedidos_send
  on realtime.messages for insert to authenticated
  with check (
    realtime.topic() = 'pedidos'
    and realtime.messages.extension in ('broadcast', 'presence')
    and (select private.current_app_role()) is not null
  );
