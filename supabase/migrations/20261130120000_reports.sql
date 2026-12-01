-- =============================================================================
-- reports: funciones de solo lectura para /admin/reportes (specs/SPEC-reports.md).
-- - Ninguna escribe: son `stable` y `security invoker`, así que leen con la RLS
--   del usuario. Además exigen el rol `admin` (REPORT_FORBIDDEN) y un rango
--   válido de fechas de negocio de Bolivia (INVALID_DATE_RANGE, RE-D2).
-- - Montos en centavos y cantidades en la unidad base del insumo (RE-D9).
-- - Los reportes que leen `payments` y `cash_sessions` van en `reports_payments`.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Guardas comunes
-- -----------------------------------------------------------------------------

create function private.assert_report_access()
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if (select private.current_app_role()) is distinct from 'admin' then
    raise exception 'REPORT_FORBIDDEN' using errcode = 'P0001';
  end if;
end;
$$;

-- Rango inclusivo de hasta 366 días (un año bisiesto completo).
create function private.assert_report_range(p_from date, p_to date)
returns void
language plpgsql
immutable
security invoker
set search_path = ''
as $$
begin
  if p_from is null or p_to is null or p_from > p_to or (p_to - p_from) + 1 > 366 then
    raise exception 'INVALID_DATE_RANGE' using errcode = 'P0001';
  end if;
end;
$$;

-- Inicio de un día de negocio (medianoche en Bolivia) como timestamptz, para filtrar
-- columnas `created_at` por rango sin aplicar una función a cada fila.
create function private.business_day_start(p_day date)
returns timestamptz
language sql
immutable
security invoker
set search_path = ''
as $$
  select p_day::timestamp at time zone 'America/La_Paz';
$$;

-- -----------------------------------------------------------------------------
-- 2. Ventas (RE-D3: cuentan los pedidos no anulados; los anulados van aparte)
-- -----------------------------------------------------------------------------

create function public.report_sales_by_day(p_from date, p_to date)
returns table (
  day date,
  orders_count integer,
  subtotal_cents bigint,
  discount_cents bigint,
  total_cents bigint,
  avg_ticket_cents bigint,
  cancelled_count integer,
  cancelled_total_cents bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.assert_report_access();
  perform private.assert_report_range(p_from, p_to);

  return query
  select
    o.business_date,
    (count(*) filter (where o.status <> 'anulado'))::integer,
    coalesce(sum(o.subtotal_cents) filter (where o.status <> 'anulado'), 0)::bigint,
    coalesce(sum(o.discount_cents) filter (where o.status <> 'anulado'), 0)::bigint,
    coalesce(sum(o.total_cents) filter (where o.status <> 'anulado'), 0)::bigint,
    coalesce(
      round(avg(o.total_cents) filter (where o.status <> 'anulado')),
      0
    )::bigint,
    (count(*) filter (where o.status = 'anulado'))::integer,
    coalesce(sum(o.total_cents) filter (where o.status = 'anulado'), 0)::bigint
  from public.orders o
  where o.business_date between p_from and p_to
  group by o.business_date
  order by o.business_date;
end;
$$;

create function public.report_sales_by_product(p_from date, p_to date)
returns table (
  product_id uuid,
  product_name text,
  units bigint,
  subtotal_cents bigint,
  discount_cents bigint,
  total_cents bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.assert_report_access();
  perform private.assert_report_range(p_from, p_to);

  return query
  select
    oi.product_id,
    -- El nombre con el que se vendió por última vez en el rango.
    (array_agg(oi.product_name order by o.created_at desc, oi.line_no))[1],
    sum(oi.quantity)::bigint,
    sum(oi.quantity::bigint * oi.unit_price_cents)::bigint,
    sum(oi.quantity::bigint * oi.unit_discount_cents)::bigint,
    sum(oi.line_total_cents)::bigint
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.business_date between p_from and p_to
    and o.status <> 'anulado'
  group by oi.product_id
  order by 6 desc, 2;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Consumo de insumos (RE-D4) e inventario (RE-D5)
-- -----------------------------------------------------------------------------

-- `venta` y `anulacion` se fechan por el día de negocio de su pedido: así un pedido
-- offline sincronizado otro día, o anulado otro día, cuadra con las ventas (RE-D10).
-- Las mermas se fechan por su `created_at` en hora de Bolivia.
create function public.report_ingredient_consumption(p_from date, p_to date)
returns table (
  ingredient_id uuid,
  name text,
  unit public.ingredient_unit,
  consumed_quantity bigint,
  consumed_cost_cents bigint,
  waste_quantity bigint,
  waste_cost_cents bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.assert_report_access();
  perform private.assert_report_range(p_from, p_to);

  return query
  with sold as (
    select m.ingredient_id, -sum(m.quantity) as quantity, -sum(m.cost_cents) as cost
    from public.inventory_movements m
    join public.orders o on o.id = m.order_id
    where m.type in ('venta', 'anulacion')
      and o.business_date between p_from and p_to
    group by m.ingredient_id
  ),
  wasted as (
    select m.ingredient_id, -sum(m.quantity) as quantity, -sum(m.cost_cents) as cost
    from public.inventory_movements m
    where m.type = 'merma'
      and m.created_at >= private.business_day_start(p_from)
      and m.created_at < private.business_day_start(p_to + 1)
    group by m.ingredient_id
  )
  select
    i.id,
    i.name,
    i.unit,
    coalesce(s.quantity, 0)::bigint,
    coalesce(s.cost, 0)::bigint,
    coalesce(w.quantity, 0)::bigint,
    coalesce(w.cost, 0)::bigint
  from sold s
  full join wasted w on w.ingredient_id = s.ingredient_id
  join public.ingredients i on i.id = coalesce(s.ingredient_id, w.ingredient_id)
  where coalesce(s.quantity, 0) <> 0
     or coalesce(s.cost, 0) <> 0
     or coalesce(w.quantity, 0) <> 0
  order by 5 desc, 2;
end;
$$;

-- Foto actual. El valor sigue la regla de la pantalla de stock
-- (`computeStockTotalValue`): un stock ≤ 0 vale 0.
create function public.report_inventory_value()
returns table (
  ingredient_id uuid,
  name text,
  unit public.ingredient_unit,
  stock bigint,
  avg_unit_cost text,
  value_cents bigint,
  min_quantity integer,
  below_min boolean
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.assert_report_access();

  return query
  select
    i.id,
    i.name,
    i.unit,
    s.quantity,
    s.avg_unit_cost::text,
    round(greatest(s.quantity, 0) * s.avg_unit_cost)::bigint,
    s.min_quantity,
    s.min_quantity > 0 and s.quantity < s.min_quantity
  from public.ingredients i
  join public.inventory_stock s on s.ingredient_id = i.id
  where i.is_active or s.quantity <> 0
  order by i.name;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Permisos: solo usuarios autenticados (la guarda exige además `admin`)
-- -----------------------------------------------------------------------------

revoke all on function private.assert_report_access() from public, anon;
grant execute on function private.assert_report_access() to authenticated, service_role;
revoke all on function private.assert_report_range(date, date) from public, anon;
grant execute on function private.assert_report_range(date, date) to authenticated, service_role;
revoke all on function private.business_day_start(date) from public, anon;
grant execute on function private.business_day_start(date) to authenticated, service_role;

revoke all on function public.report_sales_by_day(date, date) from public, anon;
grant execute on function public.report_sales_by_day(date, date) to authenticated;
revoke all on function public.report_sales_by_product(date, date) from public, anon;
grant execute on function public.report_sales_by_product(date, date) to authenticated;
revoke all on function public.report_ingredient_consumption(date, date) from public, anon;
grant execute on function public.report_ingredient_consumption(date, date) to authenticated;
revoke all on function public.report_inventory_value() from public, anon;
grant execute on function public.report_inventory_value() to authenticated;
