-- 016_gestao.sql: mini PDV e gestão de custos para quem vende.
-- Insumos com fator de conversão, entradas de estoque, fichas de custo/receita, gastos fixos,
-- vendas de balcão e modelos por tipo de negócio. Tudo é PRIVADO do dono da loja (RLS), exceto a
-- receita que o dono decide mostrar (função public_recipe, sem nenhum valor em dinheiro).
-- Só cria coisas novas: não muda nem apaga dados existentes. Pode rodar mais de uma vez.

-- 1) Tipo do negócio e forma de atender (informações públicas, sem custo nenhum)
alter table public.stores add column if not exists business_type text not null default 'produtos';
alter table public.stores drop constraint if exists stores_business_type_check;
alter table public.stores add constraint stores_business_type_check check (business_type in ('produtos', 'alimentos', 'servicos'));
-- anunciar = só mostra os valores; whatsapp = botão "marcar horário" que abre o WhatsApp da loja
alter table public.stores add column if not exists booking_mode text not null default 'anunciar';
alter table public.stores drop constraint if exists stores_booking_mode_check;
alter table public.stores add constraint stores_booking_mode_check check (booking_mode in ('anunciar', 'whatsapp'));

alter table public.products add column if not exists kind text not null default 'produto';
alter table public.products drop constraint if exists products_kind_check;
alter table public.products add constraint products_kind_check check (kind in ('produto', 'preparado', 'combo', 'servico'));
alter table public.products add column if not exists duration_min integer check (duration_min is null or duration_min between 1 and 1440);
alter table public.products add column if not exists price_from boolean not null default false; -- "a partir de R$ X"

-- 2) Configurações financeiras (privadas)
create table if not exists public.store_finance (
  store_id uuid primary key references public.stores(id) on delete cascade,
  expected_monthly_units integer not null default 0 check (expected_monthly_units >= 0), -- 0 = não ratear gastos fixos no preço
  hour_value numeric(10,2) not null default 0 check (hour_value >= 0),                 -- quanto vale a sua hora
  card_fee_pct numeric(5,2) not null default 0 check (card_fee_pct between 0 and 100),
  tax_pct numeric(5,2) not null default 0 check (tax_pct between 0 and 100),
  target_margin_pct numeric(5,2) not null default 30 check (target_margin_pct between 0 and 90),
  updated_at timestamptz not null default now()
);

-- 3) Insumos (tudo que se compra para fazer o produto ou prestar o serviço)
create table if not exists public.supplies (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  unit text not null default 'un',      -- unidade de USO nas receitas: g, ml, un, folha, dose...
  buy_unit text not null default 'un',  -- unidade de COMPRA: kg, caixa, cabeça, pacote...
  factor numeric(14,4) not null default 1 check (factor > 0), -- quantas unidades de uso vêm em 1 unidade de compra
  stock numeric(14,3) not null default 0,        -- na unidade de uso (pode ficar negativo se vender sem registrar entrada)
  avg_cost numeric(14,6) not null default 0 check (avg_cost >= 0), -- custo médio por unidade de uso
  min_stock numeric(14,3) check (min_stock is null or min_stock >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists supplies_store_idx on public.supplies(store_id, name);

create table if not exists public.supply_moves (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  supply_id uuid not null references public.supplies(id) on delete cascade,
  kind text not null check (kind in ('entrada', 'venda', 'perda', 'ajuste')),
  qty numeric(14,3) not null,           -- na unidade de uso; positivo entra, negativo sai
  buy_qty numeric(14,3),                -- entrada: quanto comprou na unidade de compra
  total_cost numeric(14,2),             -- entrada: quanto pagou no total
  supplier text,
  note text,
  sale_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists supply_moves_supply_idx on public.supply_moves(supply_id, created_at desc);
create index if not exists supply_moves_store_idx on public.supply_moves(store_id, created_at desc);

-- 4) Ficha de custo (1 por produto/serviço) e receita (linhas)
create table if not exists public.product_costs (
  product_id uuid primary key references public.products(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  buy_cost numeric(12,2) not null default 0 check (buy_cost >= 0),     -- custo de compra por unidade (revenda)
  freight_cost numeric(12,2) not null default 0 check (freight_cost >= 0), -- frete e embalagem de compra por unidade
  labor_cost numeric(12,2) not null default 0 check (labor_cost >= 0), -- mão de obra por unidade ou serviço
  other_cost numeric(12,2) not null default 0 check (other_cost >= 0), -- embalagem e outros
  pct_cost numeric(5,2) not null default 0 check (pct_cost between 0 and 100), -- % do preço para outra pessoa (comissão)
  recipe_yield numeric(10,3) not null default 1 check (recipe_yield > 0), -- a receita inteira rende quantas unidades
  show_recipe boolean not null default false,                            -- mostra "o que leva" para o cliente (sem custos)
  updated_at timestamptz not null default now()
);
create index if not exists product_costs_store_idx on public.product_costs(store_id);

create table if not exists public.recipe_lines (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  supply_id uuid references public.supplies(id) on delete restrict,   -- insumo usado...
  component_id uuid references public.products(id) on delete cascade, -- ...ou outro item (combos)
  qty numeric(14,4) not null check (qty > 0), -- da receita inteira (que rende recipe_yield unidades)
  public_visible boolean not null default true,
  position integer not null default 0,
  constraint recipe_line_one_target check ((supply_id is null) <> (component_id is null))
);
create index if not exists recipe_lines_product_idx on public.recipe_lines(product_id, position);
create index if not exists recipe_lines_supply_idx on public.recipe_lines(supply_id);

-- 5) Gastos fixos (aluguel, luz...) e porcentagens para outras pessoas
create table if not exists public.fixed_costs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  kind text not null default 'valor' check (kind in ('valor', 'percentual')),
  amount numeric(12,2) not null check (amount >= 0), -- R$ por mês, ou % do que vende
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists fixed_costs_store_idx on public.fixed_costs(store_id);

-- 6) Vendas de balcão (mini PDV). O custo fica gravado na hora da venda: mudar preço de insumo depois não reescreve o passado.
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  code serial,
  store_id uuid not null references public.stores(id) on delete cascade,
  seller_id uuid references public.sellers(id) on delete set null,
  seller_name text,
  customer_name text,
  payment text not null default 'dinheiro' check (payment in ('pix', 'dinheiro', 'cartao', 'fiado', 'outro')),
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0 check (discount >= 0),
  total numeric(12,2) not null default 0,
  cost_total numeric(12,2) not null default 0,
  status text not null default 'pago' check (status in ('pago', 'fiado', 'cancelada')),
  notes text,
  created_at timestamptz not null default now(),
  canceled_at timestamptz
);
create index if not exists sales_store_idx on public.sales(store_id, created_at desc);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  name text not null,
  variant_name text,
  qty integer not null check (qty > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  unit_cost numeric(12,4) not null default 0
);
create index if not exists sale_items_sale_idx on public.sale_items(sale_id);
create index if not exists sale_items_store_idx on public.sale_items(store_id);

-- 7) RLS: tudo é só do dono da loja
do $$
declare t text;
begin
  foreach t in array array['store_finance', 'supplies', 'supply_moves', 'product_costs', 'recipe_lines', 'fixed_costs', 'sales', 'sale_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%1$s: dono" on public.%1$I', t);
    execute format($p$create policy "%1$s: dono" on public.%1$I for all
      using (exists (select 1 from public.stores s where s.id = %1$I.store_id and s.owner_id = auth.uid()))
      with check (exists (select 1 from public.stores s where s.id = %1$I.store_id and s.owner_id = auth.uid()))$p$, t);
  end loop;
end $$;

-- Confere que produto, insumo e componente de cada linha da receita são da mesma loja (e só um nível de combo).
create or replace function public.recipe_line_check() returns trigger
language plpgsql as $$
declare ok boolean;
begin
  select exists (select 1 from public.products p where p.id = new.product_id and p.store_id = new.store_id) into ok;
  if not ok then raise exception 'recipe_product_store'; end if;
  if new.supply_id is not null then
    select exists (select 1 from public.supplies s where s.id = new.supply_id and s.store_id = new.store_id) into ok;
    if not ok then raise exception 'recipe_supply_store'; end if;
  end if;
  if new.component_id is not null then
    if new.component_id = new.product_id then raise exception 'recipe_self'; end if;
    select exists (select 1 from public.products p where p.id = new.component_id and p.store_id = new.store_id) into ok;
    if not ok then raise exception 'recipe_component_store'; end if;
    -- só um nível: um combo não leva outro combo/receita de itens
    if exists (select 1 from public.recipe_lines r where r.product_id = new.component_id and r.component_id is not null) then
      raise exception 'recipe_nested';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists recipe_lines_check on public.recipe_lines;
create trigger recipe_lines_check before insert or update on public.recipe_lines
  for each row execute function public.recipe_line_check();

-- 8) Funções (só o dono; atômicas)
create or replace function public.owns_store(p_store uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.stores s where s.id = p_store and s.owner_id = auth.uid());
$$;

-- Entrada de estoque: converte a unidade de compra, soma ao estoque e recalcula o custo médio.
create or replace function public.supply_receive(p_supply uuid, p_buy_qty numeric, p_total_cost numeric, p_supplier text default null, p_note text default null)
returns public.supplies
language plpgsql security definer set search_path = public as $$
declare s public.supplies%rowtype; use_qty numeric; new_avg numeric;
begin
  select * into s from public.supplies where id = p_supply for update;
  if not found or not public.owns_store(s.store_id) then raise exception 'FORBIDDEN'; end if;
  if p_buy_qty is null or p_buy_qty <= 0 then raise exception 'QTY'; end if;
  if p_total_cost is null or p_total_cost < 0 then raise exception 'COST'; end if;
  use_qty := p_buy_qty * s.factor;
  if s.stock <= 0 then
    new_avg := p_total_cost / use_qty;
  else
    new_avg := (s.stock * s.avg_cost + p_total_cost) / (s.stock + use_qty);
  end if;
  update public.supplies set stock = stock + use_qty, avg_cost = new_avg where id = s.id returning * into s;
  insert into public.supply_moves (store_id, supply_id, kind, qty, buy_qty, total_cost, supplier, note)
    values (s.store_id, s.id, 'entrada', use_qty, p_buy_qty, p_total_cost, nullif(trim(p_supplier), ''), nullif(trim(p_note), ''));
  return s;
end $$;

-- Perda ou ajuste de contagem (delta na unidade de uso; negativo tira do estoque)
create or replace function public.supply_adjust(p_supply uuid, p_delta numeric, p_kind text default 'ajuste', p_note text default null)
returns public.supplies
language plpgsql security definer set search_path = public as $$
declare s public.supplies%rowtype;
begin
  select * into s from public.supplies where id = p_supply for update;
  if not found or not public.owns_store(s.store_id) then raise exception 'FORBIDDEN'; end if;
  if p_kind not in ('perda', 'ajuste') or p_delta is null or p_delta = 0 then raise exception 'QTY'; end if;
  update public.supplies set stock = stock + p_delta where id = s.id returning * into s;
  insert into public.supply_moves (store_id, supply_id, kind, qty, note)
    values (s.store_id, s.id, p_kind, p_delta, nullif(trim(p_note), ''));
  return s;
end $$;

-- Venda de balcão. O servidor calcula o custo de cada item e a lista de insumos gastos por unidade:
-- aqui só se grava tudo junto, abate o estoque do produto e dos insumos e se confere o dono.
-- p_sale: {seller_id?, customer_name?, payment, discount, notes?, items:[{product_id, variant_id?, qty, unit_price, unit_cost, supplies:[{supply_id, qty}]}]}
create or replace function public.register_sale(p_store uuid, p_sale jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  it jsonb; sp jsonb; pr public.products%rowtype; vr public.product_variants%rowtype; sup public.supplies%rowtype;
  v_sale uuid; v_code int; v_seller uuid; v_seller_name text; v_qty int; v_price numeric; v_cost numeric;
  v_sub numeric := 0; v_cost_total numeric := 0; v_disc numeric; v_total numeric; v_pay text; v_status text; v_use numeric; v_vname text;
begin
  if not public.owns_store(p_store) then raise exception 'FORBIDDEN'; end if;
  if p_sale is null or jsonb_typeof(p_sale->'items') <> 'array' or jsonb_array_length(p_sale->'items') = 0 or jsonb_array_length(p_sale->'items') > 100 then
    raise exception 'EMPTY';
  end if;
  v_pay := coalesce(nullif(p_sale->>'payment', ''), 'dinheiro');
  if v_pay not in ('pix', 'dinheiro', 'cartao', 'fiado', 'outro') then raise exception 'PAYMENT'; end if;
  v_status := case when v_pay = 'fiado' then 'fiado' else 'pago' end;
  v_seller := nullif(p_sale->>'seller_id', '')::uuid;
  if v_seller is not null then
    select name into v_seller_name from public.sellers where id = v_seller and store_id = p_store;
    if not found then v_seller := null; end if;
  end if;

  insert into public.sales (store_id, seller_id, seller_name, customer_name, payment, status, notes)
    values (p_store, v_seller, v_seller_name, left(nullif(trim(coalesce(p_sale->>'customer_name', '')), ''), 80), v_pay, v_status,
            left(nullif(trim(coalesce(p_sale->>'notes', '')), ''), 300))
    returning id, code into v_sale, v_code;

  for it in select * from jsonb_array_elements(p_sale->'items') loop
    v_qty := least(greatest(coalesce((it->>'qty')::int, 1), 1), 999);
    select * into pr from public.products where id = (it->>'product_id')::uuid and store_id = p_store for update;
    if not found then raise exception 'ITEM'; end if;
    v_price := greatest(coalesce((it->>'unit_price')::numeric, pr.price, 0), 0);
    v_cost := greatest(coalesce((it->>'unit_cost')::numeric, 0), 0);
    v_vname := null;

    if nullif(it->>'variant_id', '') is not null then
      select * into vr from public.product_variants where id = (it->>'variant_id')::uuid and product_id = pr.id for update;
      if not found then raise exception 'VARIANT|%', pr.name; end if;
      v_vname := vr.name;
      if vr.stock is not null then
        update public.product_variants set stock = stock - v_qty where id = vr.id;
      end if;
    elsif pr.track_stock then
      update public.products set stock = coalesce(stock, 0) - v_qty where id = pr.id;
    end if;

    insert into public.sale_items (sale_id, store_id, product_id, variant_id, name, variant_name, qty, unit_price, unit_cost)
      values (v_sale, p_store, pr.id, nullif(it->>'variant_id', '')::uuid, pr.name, v_vname, v_qty, v_price, v_cost);
    v_sub := v_sub + v_price * v_qty;
    v_cost_total := v_cost_total + v_cost * v_qty;

    -- insumos gastos (por unidade vendida)
    if jsonb_typeof(it->'supplies') = 'array' then
      for sp in select * from jsonb_array_elements(it->'supplies') loop
        select * into sup from public.supplies where id = (sp->>'supply_id')::uuid and store_id = p_store for update;
        if found then
          v_use := coalesce((sp->>'qty')::numeric, 0) * v_qty;
          if v_use > 0 then
            update public.supplies set stock = stock - v_use where id = sup.id;
            insert into public.supply_moves (store_id, supply_id, kind, qty, sale_id) values (p_store, sup.id, 'venda', -v_use, v_sale);
          end if;
        end if;
      end loop;
    end if;
  end loop;

  v_disc := least(greatest(coalesce((p_sale->>'discount')::numeric, 0), 0), v_sub);
  v_total := v_sub - v_disc;
  update public.sales set subtotal = v_sub, discount = v_disc, total = v_total, cost_total = v_cost_total where id = v_sale;
  return jsonb_build_object('sale_id', v_sale, 'code', v_code, 'total', v_total, 'cost', v_cost_total);
end $$;

-- Cancelar venda: devolve o estoque do produto e dos insumos.
create or replace function public.cancel_sale(p_sale uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare s public.sales%rowtype; it record; mv record; pr public.products%rowtype;
begin
  select * into s from public.sales where id = p_sale for update;
  if not found or not public.owns_store(s.store_id) then raise exception 'FORBIDDEN'; end if;
  if s.status = 'cancelada' then return; end if;
  for it in select * from public.sale_items where sale_id = s.id loop
    if it.variant_id is not null then
      update public.product_variants set stock = stock + it.qty where id = it.variant_id and stock is not null;
    elsif it.product_id is not null then
      select * into pr from public.products where id = it.product_id for update;
      if found and pr.track_stock then update public.products set stock = coalesce(stock, 0) + it.qty where id = pr.id; end if;
    end if;
  end loop;
  for mv in select * from public.supply_moves where sale_id = s.id and kind = 'venda' loop
    update public.supplies set stock = stock - mv.qty where id = mv.supply_id; -- qty é negativo: subtrair devolve
    insert into public.supply_moves (store_id, supply_id, kind, qty, sale_id, note) values (s.store_id, mv.supply_id, 'ajuste', -mv.qty, s.id, 'Venda cancelada');
  end loop;
  update public.sales set status = 'cancelada', canceled_at = now() where id = s.id;
end $$;

-- Receita pública: só nomes e quantidades por unidade, nunca valores. Só se o dono ligou "mostrar receita".
create or replace function public.public_recipe(p_product uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'name', coalesce(s.name, c.name),
      'qty', round(rl.qty / pc.recipe_yield, 3),
      'unit', case when rl.component_id is not null then 'un' else s.unit end
    ) order by rl.position, rl.id), '[]'::jsonb)
  from public.recipe_lines rl
  join public.products p on p.id = rl.product_id and p.active
  join public.stores st on st.id = p.store_id and st.published
  join public.product_costs pc on pc.product_id = p.id and pc.show_recipe
  left join public.supplies s on s.id = rl.supply_id
  left join public.products c on c.id = rl.component_id
  where rl.product_id = p_product and rl.public_visible;
$$;

revoke all on function public.owns_store(uuid) from public, anon;
revoke all on function public.supply_receive(uuid, numeric, numeric, text, text) from public, anon;
revoke all on function public.supply_adjust(uuid, numeric, text, text) from public, anon;
revoke all on function public.register_sale(uuid, jsonb) from public, anon;
revoke all on function public.cancel_sale(uuid) from public, anon;
grant execute on function public.owns_store(uuid) to authenticated;
grant execute on function public.supply_receive(uuid, numeric, numeric, text, text) to authenticated;
grant execute on function public.supply_adjust(uuid, numeric, text, text) to authenticated;
grant execute on function public.register_sale(uuid, jsonb) to authenticated;
grant execute on function public.cancel_sale(uuid) to authenticated;
grant execute on function public.public_recipe(uuid) to anon, authenticated;
