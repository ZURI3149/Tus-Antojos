-- =============================================================================
-- reports_payments: reportes que leen `payments` y `cash_sessions`
-- (specs/SPEC-reports.md RE-D6, RE-01, RE-03). Van aparte de `reports` porque
-- dependen de la migración `payments`. Mismas reglas: solo lectura,
-- `security invoker`, guarda de rol `admin` y rango de fechas de Bolivia.
-- =============================================================================

-- Ventas por método de pago, por el día de negocio del pedido (RE-D3, RE-D10).
create function public.report_sales_by_payment_method(p_from date, p_to date)
returns table (
  method public.payment_method,
  orders_count integer,
  total_cents bigint,
  cancelled_count integer,
  cancelled_total_cents bigint,
  shortfall_cents bigint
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
    p.method,
    (count(*) filter (where o.status <> 'anulado'))::integer,
    coalesce(sum(p.amount_cents) filter (where o.status <> 'anulado'), 0)::bigint,
    (count(*) filter (where o.status = 'anulado'))::integer,
    coalesce(sum(p.amount_cents) filter (where o.status = 'anulado'), 0)::bigint,
    coalesce(sum(p.shortfall_cents) filter (where o.status <> 'anulado'), 0)::bigint
  from public.payments p
  join public.orders o on o.id = p.order_id
  where o.business_date between p_from and p_to
  group by p.method
  order by p.method;
end;
$$;

-- Turnos cerrados en el rango (por `closed_at` en hora de Bolivia), con la foto
-- del cierre y las ventas sincronizadas después del cierre (en vivo). Los turnos
-- abiertos no salen: se ven en /admin/turnos.
create function public.report_cash_sessions(p_from date, p_to date)
returns table (
  cash_session_id uuid,
  cashier_name text,
  closed_by_name text,
  opened_at timestamptz,
  closed_at timestamptz,
  opening_cash_cents bigint,
  expected_cash_cents bigint,
  counted_cash_cents bigint,
  difference_cents bigint,
  shortfall_cents bigint,
  post_close_count integer,
  post_close_total_cents bigint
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
    s.id,
    cashier.full_name,
    -- Solo si cerró otro (p. ej. el admin, PA-D3).
    case when s.closed_by <> s.cashier_id then closer.full_name end,
    s.opened_at,
    s.closed_at,
    s.opening_cash_cents,
    s.expected_cash_cents,
    s.counted_cash_cents,
    s.counted_cash_cents - s.expected_cash_cents,
    coalesce((s.summary ->> 'shortfallCents')::bigint, 0),
    coalesce(t.post_close_count, 0),
    coalesce(t.post_close_total_cents, 0)::bigint
  from public.cash_sessions s
  left join public.profiles cashier on cashier.id = s.cashier_id
  left join public.profiles closer on closer.id = s.closed_by
  left join public.cash_session_totals t on t.cash_session_id = s.id
  where s.closed_at >= private.business_day_start(p_from)
    and s.closed_at < private.business_day_start(p_to + 1)
  order by s.closed_at;
end;
$$;

-- Ventas sin turno del rango (PA-D8): pedidos no anulados cuyo pago no quedó en
-- ningún turno. Es la fila "Ventas sin turno" del reporte de cierres (RE-D6).
create function public.report_unassigned_sales(p_from date, p_to date)
returns table (
  orders_count integer,
  total_cents bigint,
  cash_total_cents bigint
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
    count(*)::integer,
    coalesce(sum(p.amount_cents), 0)::bigint,
    coalesce(sum(p.amount_cents) filter (where p.method = 'efectivo'), 0)::bigint
  from public.payments p
  join public.orders o on o.id = p.order_id
  where p.cash_session_id is null
    and o.status <> 'anulado'
    and o.business_date between p_from and p_to;
end;
$$;

revoke all on function public.report_sales_by_payment_method(date, date) from public, anon;
grant execute on function public.report_sales_by_payment_method(date, date) to authenticated;
revoke all on function public.report_cash_sessions(date, date) from public, anon;
grant execute on function public.report_cash_sessions(date, date) to authenticated;
revoke all on function public.report_unassigned_sales(date, date) from public, anon;
grant execute on function public.report_unassigned_sales(date, date) to authenticated;
