-- =============================================================================
-- reports_order_lines: detalle por línea de pedido para la exportación en segundo
-- plano (specs/SPEC-reports-worker.md RW-D5).
-- - Una fila por línea de pedido del rango, con los anulados (estado y motivo).
-- - Paginación por clave (order_id, line_no) sobre la clave primaria de
--   order_items: cada página continúa después de la última fila de la anterior.
-- - Mismas guardas que los demás reportes: solo admin y rango de hasta 366 días.
-- - Páginas de hasta 1000 filas: PostgREST corta toda respuesta en `max_rows`
--   (1000, supabase/config.toml y Supabase Cloud), y no se sube para todas las tablas.
-- =============================================================================

create function public.report_order_lines(
  p_from date,
  p_to date,
  p_after_order_id uuid,
  p_after_line_no smallint,
  p_limit integer
)
returns table (
  business_date date,
  order_id uuid,
  order_number integer,
  created_at timestamptz,
  status public.order_status,
  cancel_reason text,
  payment_method public.payment_method,
  cashier_name text,
  created_offline boolean,
  line_no smallint,
  product_name text,
  quantity integer,
  unit_price_cents integer,
  unit_discount_cents integer,
  promotion_name text,
  line_total_cents bigint,
  order_total_cents bigint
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
  if p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'INVALID_PAGE_SIZE' using errcode = 'P0001';
  end if;
  if (p_after_order_id is null) <> (p_after_line_no is null) then
    raise exception 'INVALID_PAGE_CURSOR' using errcode = 'P0001';
  end if;

  return query
  select
    o.business_date,
    o.id,
    o.order_number,
    -- La hora de la venta: la del dispositivo si se vendió offline.
    coalesce(o.created_offline_at, o.created_at),
    o.status,
    o.cancel_reason,
    o.payment_method,
    p.full_name,
    o.created_offline_at is not null,
    i.line_no,
    i.product_name,
    i.quantity,
    i.unit_price_cents,
    i.unit_discount_cents,
    i.promotion_name,
    i.line_total_cents,
    o.total_cents
  from public.order_items i
  join public.orders o on o.id = i.order_id
  left join public.profiles p on p.id = o.cashier_id
  where o.business_date between p_from and p_to
    and (p_after_order_id is null or (i.order_id, i.line_no) > (p_after_order_id, p_after_line_no))
  order by i.order_id, i.line_no
  limit p_limit;
end;
$$;

-- Total de líneas del rango, para mostrar el avance ("12 000 de 48 300").
create function public.report_order_lines_count(p_from date, p_to date)
returns bigint
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform private.assert_report_access();
  perform private.assert_report_range(p_from, p_to);

  return (
    select count(*)
    from public.order_items i
    join public.orders o on o.id = i.order_id
    where o.business_date between p_from and p_to
  );
end;
$$;

revoke all on function public.report_order_lines(date, date, uuid, smallint, integer) from public, anon;
grant execute on function public.report_order_lines(date, date, uuid, smallint, integer) to authenticated;
revoke all on function public.report_order_lines_count(date, date) from public, anon;
grant execute on function public.report_order_lines_count(date, date) to authenticated;
