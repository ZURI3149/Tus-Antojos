-- =============================================================================
-- payments: turnos de caja y pago de cada pedido (specs/SPEC-payments.md).
-- - `cash_sessions`: un turno abierto por cajero (PA-D2); al cerrar se guarda una
--   foto del esperado y del resumen por método (PA-D4).
-- - `payments`: una fila por pedido, append-only (PA-D5, PA-D10).
-- - Escrituras solo por RPC con service_role (la API); lecturas por RLS (PA-D9).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

create table public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  cashier_id uuid not null references public.profiles (id) on delete restrict,
  opened_at timestamptz not null default now(),
  opening_cash_cents bigint not null
    check (opening_cash_cents between 0 and 100000000),
  opening_note text not null default '' check (char_length(opening_note) <= 200),
  closed_at timestamptz,
  closed_by uuid references public.profiles (id) on delete restrict,
  counted_cash_cents bigint check (counted_cash_cents between 0 and 100000000),
  expected_cash_cents bigint,
  summary jsonb,
  closing_note text not null default '' check (char_length(closing_note) <= 500),

  -- Cerrado ⇔ contado, esperado, resumen y quién cerró.
  constraint cash_sessions_closed_consistency check (
    (closed_at is null) = (counted_cash_cents is null)
    and (closed_at is null) = (expected_cash_cents is null)
    and (closed_at is null) = (summary is null)
    and (closed_at is null) = (closed_by is null)
  ),
  constraint cash_sessions_closed_after_open check (closed_at is null or closed_at >= opened_at)
);

-- PA-D2: un solo turno abierto por cajero.
create unique index cash_sessions_one_open_per_cashier
  on public.cash_sessions (cashier_id)
  where closed_at is null;

create index cash_sessions_cashier_opened_idx on public.cash_sessions (cashier_id, opened_at desc);
create index cash_sessions_closed_at_idx on public.cash_sessions (closed_at desc)
  where closed_at is not null;

comment on table public.cash_sessions is
  'Turnos de caja por cajero: apertura con efectivo inicial y cierre con arqueo (foto en summary).';

create table public.payments (
  order_id uuid primary key references public.orders (id) on delete restrict,
  cash_session_id uuid references public.cash_sessions (id) on delete restrict,
  method public.payment_method not null,
  amount_cents bigint not null check (amount_cents >= 0),
  cash_received_cents bigint check (cash_received_cents between 0 and 100000000),
  change_cents bigint check (change_cents >= 0),
  shortfall_cents bigint not null default 0 check (shortfall_cents >= 0),
  qr_reference text check (char_length(qr_reference) between 4 and 40),
  -- Hora real del insert (no la de inicio de la transacción): junto con `closed_at`
  -- separa las ventas del turno de las sincronizadas después del cierre.
  created_at timestamptz not null default clock_timestamp(),

  constraint payments_method_check check (
    (method = 'efectivo'
      and cash_received_cents is not null
      and change_cents is not null
      and qr_reference is null)
    -- PA-D12: la referencia se exige en la venta en línea (lo valida create_order);
    -- un pedido QR anterior a este módulo o de una llamada sin pago no la tiene.
    or (method = 'qr'
      and cash_received_cents is null
      and change_cents is null
      and shortfall_cents = 0)
  )
);

create index payments_cash_session_idx on public.payments (cash_session_id)
  where cash_session_id is not null;

comment on table public.payments is
  'Pago de cada pedido (efectivo con recibido y cambio, o QR con referencia). Append-only.';

-- PA-D10: los pagos no se modifican ni se borran (salvo `postgres`, para limpiar pruebas).
create function private.payments_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user <> 'postgres' and session_user <> 'postgres' then
    raise exception 'PAYMENTS_IMMUTABLE' using errcode = 'P0001';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger payments_no_update_delete
  before update or delete on public.payments
  for each row execute function private.payments_immutable();

-- -----------------------------------------------------------------------------
-- 2. Totales en vivo por turno
-- -----------------------------------------------------------------------------

-- Por turno: ventas por método, anulados, faltantes y el esperado en efectivo.
-- Las ventas pagadas después del cierre (offline sincronizadas tarde, PA-D8) van
-- aparte en `post_close_*` y no cambian el esperado del cierre.
create view public.cash_session_totals
with (security_invoker = true)
as
select
  s.id as cash_session_id,
  s.cashier_id,
  s.opened_at,
  s.closed_at,
  s.opening_cash_cents,
  count(p.order_id) filter (where o.status <> 'anulado' and p.method = 'efectivo' and in_session)::integer
    as cash_count,
  coalesce(sum(p.amount_cents) filter (where o.status <> 'anulado' and p.method = 'efectivo' and in_session), 0)::bigint
    as cash_total_cents,
  count(p.order_id) filter (where o.status <> 'anulado' and p.method = 'qr' and in_session)::integer
    as qr_count,
  coalesce(sum(p.amount_cents) filter (where o.status <> 'anulado' and p.method = 'qr' and in_session), 0)::bigint
    as qr_total_cents,
  count(p.order_id) filter (where o.status = 'anulado' and in_session)::integer
    as cancelled_count,
  coalesce(sum(p.amount_cents) filter (where o.status = 'anulado' and in_session), 0)::bigint
    as cancelled_total_cents,
  coalesce(sum(p.shortfall_cents) filter (where o.status <> 'anulado' and in_session), 0)::bigint
    as shortfall_cents,
  (s.opening_cash_cents
    + coalesce(sum(p.amount_cents) filter (where o.status <> 'anulado' and p.method = 'efectivo' and in_session), 0)
  )::bigint as expected_cash_cents,
  count(p.order_id) filter (where o.status <> 'anulado' and not in_session)::integer
    as post_close_count,
  coalesce(sum(p.amount_cents) filter (where o.status <> 'anulado' and not in_session), 0)::bigint
    as post_close_total_cents
from public.cash_sessions s
left join lateral (
  select p.*, (s.closed_at is null or p.created_at <= s.closed_at) as in_session
  from public.payments p
  where p.cash_session_id = s.id
) p on true
left join public.orders o on o.id = p.order_id
group by s.id;

comment on view public.cash_session_totals is
  'Totales en vivo de cada turno (por método, anulados, faltantes, esperado y ventas después del cierre).';

-- -----------------------------------------------------------------------------
-- 3. JSON canónico de un turno (lo devuelven las RPC)
-- -----------------------------------------------------------------------------

create function private.cash_session_json(p_session_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'cashierId', s.cashier_id,
    'cashierName', pr.full_name,
    'openedAt', s.opened_at,
    'openingCashCents', s.opening_cash_cents,
    'openingNote', s.opening_note,
    'closedAt', s.closed_at,
    'closedBy', s.closed_by,
    'countedCashCents', s.counted_cash_cents,
    'expectedCashCents', s.expected_cash_cents,
    'differenceCents', s.counted_cash_cents - s.expected_cash_cents,
    'closingNote', s.closing_note,
    -- La foto del cierre, con las ventas posteriores al cierre en vivo (PA-D8).
    'summary', case when s.summary is null then null else
      s.summary || jsonb_build_object(
        'postClose', jsonb_build_object(
          'count', t.post_close_count,
          'totalCents', t.post_close_total_cents
        )
      )
    end
  )
  from public.cash_sessions s
  join public.cash_session_totals t on t.cash_session_id = s.id
  left join public.profiles pr on pr.id = s.cashier_id
  where s.id = p_session_id;
$$;

-- -----------------------------------------------------------------------------
-- 4. RPC (solo service_role: las llama la API)
-- -----------------------------------------------------------------------------

create function public.open_cash_session(
  p_cashier_id uuid,
  p_opening_cash_cents bigint,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.cash_sessions (cashier_id, opening_cash_cents, opening_note)
  values (p_cashier_id, p_opening_cash_cents, coalesce(btrim(p_note), ''))
  returning id into v_id;

  return private.cash_session_json(v_id);
exception
  when unique_violation then
    raise exception 'SESSION_ALREADY_OPEN' using errcode = 'P0001';
end;
$$;

create function public.close_cash_session(
  p_session_id uuid,
  p_counted_cash_cents bigint,
  p_note text,
  p_closed_by uuid,
  p_only_cashier uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.cash_sessions;
  v_totals public.cash_session_totals;
  v_note text := coalesce(btrim(p_note), '');
begin
  -- `for update`: espera a las ventas en curso, que toman el turno con `for share`.
  select * into v_session
  from public.cash_sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'SESSION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_only_cashier is not null and v_session.cashier_id <> p_only_cashier then
    raise exception 'SESSION_CLOSE_FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_session.closed_at is not null then
    raise exception 'SESSION_ALREADY_CLOSED' using errcode = 'P0001';
  end if;

  select * into v_totals
  from public.cash_session_totals
  where cash_session_id = p_session_id;

  if p_counted_cash_cents <> v_totals.expected_cash_cents and v_note = '' then
    raise exception 'CLOSING_NOTE_REQUIRED' using errcode = 'P0001',
      detail = v_totals.expected_cash_cents::text;
  end if;

  -- `clock_timestamp()`: hora tomada con el turno ya bloqueado, posterior a todo
  -- pago incluido en el cierre y anterior a cualquier venta que llegue después.
  update public.cash_sessions
  set closed_at = clock_timestamp(),
      closed_by = p_closed_by,
      counted_cash_cents = p_counted_cash_cents,
      expected_cash_cents = v_totals.expected_cash_cents,
      closing_note = v_note,
      summary = jsonb_build_object(
        'efectivo', jsonb_build_object('count', v_totals.cash_count, 'totalCents', v_totals.cash_total_cents),
        'qr', jsonb_build_object('count', v_totals.qr_count, 'totalCents', v_totals.qr_total_cents),
        'anulados', jsonb_build_object('count', v_totals.cancelled_count, 'totalCents', v_totals.cancelled_total_cents),
        'shortfallCents', v_totals.shortfall_cents
      )
  where id = p_session_id;

  return private.cash_session_json(p_session_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. RLS y permisos (PA-D9)
-- -----------------------------------------------------------------------------

alter table public.cash_sessions enable row level security;
alter table public.payments enable row level security;

create policy cash_sessions_select
  on public.cash_sessions for select to authenticated
  using (
    (select private.current_app_role()) = 'admin'
    or (
      (select private.current_app_role()) = 'cajero'
      and cashier_id = (select auth.uid())
    )
  );

-- El cajero ve los pagos de sus pedidos (también los que quedaron sin turno).
create policy payments_select
  on public.payments for select to authenticated
  using (
    (select private.current_app_role()) = 'admin'
    or (
      (select private.current_app_role()) = 'cajero'
      and exists (
        select 1 from public.orders o
        where o.id = payments.order_id
          and o.cashier_id = (select auth.uid())
      )
    )
  );

revoke all on public.cash_sessions, public.payments, public.cash_session_totals from anon;
grant select on public.cash_sessions, public.payments, public.cash_session_totals to authenticated;
revoke insert, update, delete on public.cash_sessions, public.payments from authenticated;

grant select, insert, update on public.cash_sessions to service_role;
grant select, insert on public.payments to service_role;
grant select on public.cash_session_totals to service_role;
revoke update, delete on public.payments from service_role;

revoke all on function private.payments_immutable() from public, anon, authenticated;
revoke all on function private.cash_session_json(uuid) from public, anon, authenticated;
grant execute on function private.cash_session_json(uuid) to service_role;

revoke execute on function public.open_cash_session(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.open_cash_session(uuid, bigint, text) to service_role;
revoke execute on function public.close_cash_session(uuid, bigint, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.close_cash_session(uuid, bigint, text, uuid, uuid) to service_role;

-- =============================================================================
-- 6. create_order con pago y turno (PA-D5, PA-D7, PA-D8, PA-D11, PA-D12)
-- - La función probada de `orders` pasa intacta a `private.create_order_core`
--   (precios, promociones, kardex, idempotencia por hash). La nueva
--   `public.create_order` la envuelve en la misma transacción: toma el turno,
--   llama al núcleo e inserta el pago. Si algo falla no queda nada (CE-05).
-- - Un solo `create_order` público: PostgREST no ve dos versiones.
-- =============================================================================

alter function public.create_order(uuid, jsonb, public.payment_method, uuid, timestamptz)
  rename to create_order_core;
alter function public.create_order_core(uuid, jsonb, public.payment_method, uuid, timestamptz)
  set schema private;
revoke all on function private.create_order_core(uuid, jsonb, public.payment_method, uuid, timestamptz)
  from public, anon, authenticated, service_role;

-- El JSON del pedido incluye su pago (null en pedidos sin pago).
create or replace function private.get_order_json(p_order_id uuid, p_replayed boolean default false)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id,
    'clientOrderId', o.client_order_id,
    'businessDate', o.business_date,
    'orderNumber', o.order_number,
    'status', o.status,
    'paymentMethod', o.payment_method,
    'subtotalCents', o.subtotal_cents,
    'discountCents', o.discount_cents,
    'totalCents', o.total_cents,
    'cashierId', o.cashier_id,
    'createdOfflineAt', o.created_offline_at,
    'cancelReason', o.cancel_reason,
    'createdAt', o.created_at,
    'updatedAt', o.updated_at,
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'lineNo', i.line_no,
            'productId', i.product_id,
            'productName', i.product_name,
            'quantity', i.quantity,
            'unitPriceCents', i.unit_price_cents,
            'promotionId', i.promotion_id,
            'promotionName', i.promotion_name,
            'unitDiscountCents', i.unit_discount_cents,
            'lineTotalCents', i.line_total_cents,
            'note', i.note
          ) order by i.line_no
        )
        from public.order_items i
        where i.order_id = o.id
      ),
      '[]'::jsonb
    ),
    'payment', (
      select jsonb_build_object(
        'method', p.method,
        'amountCents', p.amount_cents,
        'cashReceivedCents', p.cash_received_cents,
        'changeCents', p.change_cents,
        'shortfallCents', p.shortfall_cents,
        'qrReference', p.qr_reference,
        'cashSessionId', p.cash_session_id
      )
      from public.payments p
      where p.order_id = o.id
    ),
    'replayed', p_replayed
  )
  from public.orders o
  where o.id = p_order_id;
$$;

create function public.create_order(
  p_client_order_id uuid,
  p_items jsonb,
  p_payment_method public.payment_method,
  p_cashier_id uuid default null,
  p_created_offline_at timestamptz default null,
  p_cash_received_cents bigint default null,
  p_qr_reference text default null,
  p_require_open_session boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qr_reference text := nullif(btrim(p_qr_reference), '');
  v_existing record;
  v_session_id uuid;
  v_order jsonb;
  v_order_id uuid;
  v_total bigint;
  v_received bigint;
begin
  -- Mismo bloqueo que el núcleo (es reentrante): serializa reintentos del mismo pedido.
  perform pg_advisory_xact_lock(hashtext(p_client_order_id::text));

  -- Reintento: el núcleo compara el hash del pedido; aquí, los datos del pago que
  -- vengan (una entrada v1 de la cola no los trae y se reenvía igual, PA-09).
  select o.id, p.cash_received_cents, p.qr_reference into v_existing
  from public.orders o
  left join public.payments p on p.order_id = o.id
  where o.client_order_id = p_client_order_id;

  if found then
    if (p_cash_received_cents is not null
        and v_existing.cash_received_cents is distinct from p_cash_received_cents)
       or (v_qr_reference is not null
        and v_existing.qr_reference is distinct from v_qr_reference) then
      raise exception 'IDEMPOTENCY_KEY_REUSED' using errcode = 'P0001';
    end if;
    return private.create_order_core(
      p_client_order_id, p_items, p_payment_method, p_cashier_id, p_created_offline_at
    );
  end if;

  -- Recibido solo en efectivo; referencia solo en QR (como `createOrderSchema`).
  if (p_payment_method = 'efectivo' and v_qr_reference is not null)
     or (p_payment_method = 'qr' and p_cash_received_cents is not null) then
    raise exception 'INVALID_PAYMENT_DETAILS' using errcode = 'P0001';
  end if;
  -- PA-D12: la referencia se exige en la venta en línea (la que confirma el cajero).
  if p_require_open_session and p_payment_method = 'qr' and v_qr_reference is null then
    raise exception 'QR_REFERENCE_REQUIRED' using errcode = 'P0001';
  end if;

  -- Turno (PA-D8). `for share`: un cierre en curso espera a esta venta, y una venta
  -- que llega mientras se cierra ve el turno ya cerrado.
  if p_cashier_id is not null then
    if p_created_offline_at is null then
      select s.id into v_session_id
      from public.cash_sessions s
      where s.cashier_id = p_cashier_id and s.closed_at is null
      for share;
    else
      -- El turno en el que se vendió, aunque ya esté cerrado ("después del cierre").
      select s.id into v_session_id
      from public.cash_sessions s
      where s.cashier_id = p_cashier_id
        and s.opened_at <= p_created_offline_at
        and (s.closed_at is null or p_created_offline_at < s.closed_at)
      order by s.opened_at desc
      limit 1
      for share;
    end if;
  end if;

  if v_session_id is null and p_require_open_session then
    raise exception 'NO_OPEN_SESSION' using errcode = 'P0001';
  end if;

  v_order := private.create_order_core(
    p_client_order_id, p_items, p_payment_method, p_cashier_id, p_created_offline_at
  );
  v_order_id := (v_order->>'id')::uuid;
  v_total := (v_order->>'totalCents')::bigint;

  if p_payment_method = 'efectivo' then
    -- PA-D11: sin monto recibido (cola v1, llamadas anteriores) se cobró el total.
    v_received := coalesce(p_cash_received_cents, v_total);
    -- PA-D7: en línea no se acepta un recibido menor al total real; offline se
    -- registra el faltante (S8: una venta offline nunca se rechaza).
    if v_received < v_total and p_created_offline_at is null then
      raise exception 'CASH_INSUFFICIENT' using errcode = 'P0001', detail = v_total::text;
    end if;
    insert into public.payments (
      order_id, cash_session_id, method, amount_cents,
      cash_received_cents, change_cents, shortfall_cents
    ) values (
      v_order_id, v_session_id, 'efectivo', v_total,
      v_received, greatest(v_received - v_total, 0), greatest(v_total - v_received, 0)
    );
  else
    insert into public.payments (order_id, cash_session_id, method, amount_cents, qr_reference)
    values (v_order_id, v_session_id, 'qr', v_total, v_qr_reference);
  end if;

  return private.get_order_json(v_order_id, false);
end;
$$;

revoke execute on function public.create_order(
  uuid, jsonb, public.payment_method, uuid, timestamptz, bigint, text, boolean
) from public, anon, authenticated;
grant execute on function public.create_order(
  uuid, jsonb, public.payment_method, uuid, timestamptz, bigint, text, boolean
) to service_role;

-- Pedidos anteriores a este módulo: su pago, sin turno (PA-D11, PA-D12).
insert into public.payments (
  order_id, method, amount_cents, cash_received_cents, change_cents, created_at
)
select
  o.id, o.payment_method, o.total_cents,
  case when o.payment_method = 'efectivo' then o.total_cents end,
  case when o.payment_method = 'efectivo' then 0 end,
  o.created_at
from public.orders o
where not exists (select 1 from public.payments p where p.order_id = o.id);
