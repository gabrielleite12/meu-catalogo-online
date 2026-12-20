-- 019: Salão e mesas (QR Code na mesa, pedido pelo celular, painel da cozinha, conta) + extras do Balcão (retirada, entrega, troco, Pix).
-- Requer 016 (gestão) e, para trancar o módulo por plano, 018 (planos.inclui_salao). Pode rodar de novo sem problema.
-- Os dados são privados: só o dono da loja lê e escreve. O cliente na mesa só conversa com as funções mesa_* abaixo, que
-- conferem o código secreto do QR, o plano da loja, os produtos e os PREÇOS NO BANCO (o preço nunca vem do celular).

-- 1) Configuração do salão e do Pix (na mesma linha das configurações de custo da loja)
alter table public.store_finance add column if not exists service_fee_pct numeric(5,2) not null default 10 check (service_fee_pct between 0 and 30);
alter table public.store_finance add column if not exists pix_key text;
alter table public.store_finance add column if not exists pix_name text;
alter table public.store_finance add column if not exists pix_city text;

-- 2) Vendas do Balcão: retirada, entrega, troco e venda de mesa
alter table public.sales add column if not exists fulfillment text not null default 'balcao';
alter table public.sales drop constraint if exists sales_fulfillment_check;
alter table public.sales add constraint sales_fulfillment_check check (fulfillment in ('balcao', 'retirada', 'entrega', 'mesa'));
alter table public.sales add column if not exists fulfillment_status text not null default 'entregue';
alter table public.sales drop constraint if exists sales_fulfillment_status_check;
alter table public.sales add constraint sales_fulfillment_status_check check (fulfillment_status in ('pendente', 'entregue'));
alter table public.sales add column if not exists pickup_code text;
alter table public.sales add column if not exists customer_phone text;
alter table public.sales add column if not exists delivery_address text;
alter table public.sales add column if not exists received_amount numeric(12,2);
alter table public.sales add column if not exists mesa_label text;
create index if not exists sales_pending_idx on public.sales(store_id, created_at desc) where fulfillment_status = 'pendente' and status <> 'cancelada';

-- 3) Mesas
create table if not exists public.mesas (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  numero integer not null check (numero > 0),
  nome text,
  lugares integer not null default 4 check (lugares between 1 and 50),
  token text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 24), -- segredo do QR (96 bits)
  ativa boolean not null default true,
  created_at timestamptz not null default now(),
  unique (store_id, numero)
);

create table if not exists public.mesa_contas (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  mesa_id uuid not null references public.mesas(id) on delete cascade,
  status text not null default 'aberta' check (status in ('aberta', 'paga', 'cancelada')),
  taxa_pct numeric(5,2) not null default 0 check (taxa_pct between 0 and 30),
  desconto numeric(12,2) not null default 0 check (desconto >= 0),
  pagamento text check (pagamento in ('pix', 'dinheiro', 'cartao', 'outro')),
  subtotal numeric(12,2),
  total numeric(12,2),           -- o que o cliente pagou (com a taxa de serviço)
  sale_code integer,             -- número da venda no Balcão/Resultados (sem a taxa: ela é da equipe)
  aberta_em timestamptz not null default now(),
  fechada_em timestamptz
);
create unique index if not exists mesa_contas_uma_aberta on public.mesa_contas(mesa_id) where status = 'aberta';
create index if not exists mesa_contas_store_idx on public.mesa_contas(store_id, aberta_em desc);

create table if not exists public.mesa_pedidos (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  conta_id uuid not null references public.mesa_contas(id) on delete cascade,
  mesa_id uuid not null references public.mesas(id) on delete cascade,
  origem text not null default 'cliente' check (origem in ('cliente', 'garcom')),
  status text not null default 'recebido' check (status in ('recebido', 'em_preparo', 'pronto', 'entregue', 'cancelado')),
  obs text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mesa_pedidos_store_idx on public.mesa_pedidos(store_id, status, created_at);
create index if not exists mesa_pedidos_conta_idx on public.mesa_pedidos(conta_id);

create table if not exists public.mesa_itens (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  pedido_id uuid not null references public.mesa_pedidos(id) on delete cascade,
  conta_id uuid not null references public.mesa_contas(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  variant_id uuid references public.product_variants(id) on delete set null,
  nome text not null,
  variante text,
  qtd integer not null check (qtd between 1 and 99),
  preco numeric(12,2) not null check (preco >= 0),
  obs text,
  cancelado boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists mesa_itens_pedido_idx on public.mesa_itens(pedido_id);
create index if not exists mesa_itens_conta_idx on public.mesa_itens(conta_id);

create table if not exists public.mesa_chamados (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  mesa_id uuid not null references public.mesas(id) on delete cascade,
  tipo text not null check (tipo in ('garcom', 'conta')),
  atendido boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists mesa_chamados_um_aberto on public.mesa_chamados(mesa_id, tipo) where not atendido;

do $$
declare t text;
begin
  foreach t in array array['mesas', 'mesa_contas', 'mesa_pedidos', 'mesa_itens', 'mesa_chamados'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%1$s: dono" on public.%1$I', t);
    execute format('create policy "%1$s: dono" on public.%1$I for all using (public.owns_store(store_id)) with check (public.owns_store(store_id))', t);
    execute format('revoke all on table public.%I from anon', t);
  end loop;
end $$;

-- 4) O plano da loja inclui Salão? (mesma regra do site: assinatura ativa e, se for cortesia com prazo, dentro do prazo)
create or replace function public.salao_liberado(p_store uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare cod text; ok boolean;
begin
  select a.plano into cod from public.assinaturas a
   where a.store_id = p_store and a.status = 'ativo' and (a.origem <> 'promo' or a.ativo_ate is null or a.ativo_ate > now());
  select coalesce(p.inclui_salao, false) into ok from public.planos p where p.codigo = coalesce(cod, 'gratis');
  return coalesce(ok, false);
exception when undefined_column or undefined_table then
  return true; -- sem a migração 018 nada é trancado (igual ao site)
end $$;

-- 5) Funções do cliente na mesa (anônimas, mas só com o código secreto do QR)
create or replace function public.mesa_resolver(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('mesa_id', m.id, 'numero', m.numero, 'nome', m.nome, 'store_id', s.id, 'slug', s.slug, 'loja', s.name,
                            'liberado', public.salao_liberado(s.id))
    from public.mesas m join public.stores s on s.id = m.store_id
   where m.token = p_token and m.ativa and s.published;
$$;

create or replace function public.mesa_enviar_pedido(p_token text, p_itens jsonb, p_obs text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m public.mesas%rowtype; v_conta uuid; v_ped uuid; it jsonb; prod public.products%rowtype; var public.product_variants%rowtype;
  v_qtd int; v_preco numeric; v_total numeric := 0; v_has_var boolean;
begin
  select * into m from public.mesas where token = p_token and ativa;
  if not found or not exists (select 1 from public.stores s where s.id = m.store_id and s.published) then raise exception 'MESA'; end if;
  if not public.salao_liberado(m.store_id) then raise exception 'INDISPONIVEL'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) not between 1 and 30 then raise exception 'ITENS'; end if;
  if (select count(*) from public.mesa_pedidos where mesa_id = m.id and origem = 'cliente' and created_at > now() - interval '10 minutes') >= 6 then
    raise exception 'LIMITE';
  end if;

  insert into public.mesa_contas (store_id, mesa_id) values (m.store_id, m.id)
    on conflict (mesa_id) where status = 'aberta' do nothing returning id into v_conta;
  if v_conta is null then select id into v_conta from public.mesa_contas where mesa_id = m.id and status = 'aberta'; end if;
  insert into public.mesa_pedidos (store_id, conta_id, mesa_id, obs) values (m.store_id, v_conta, m.id, left(nullif(trim(coalesce(p_obs, '')), ''), 300))
    returning id into v_ped;

  for it in select * from jsonb_array_elements(p_itens) loop
    select * into prod from public.products where id = (it->>'product_id')::uuid and store_id = m.store_id and active;
    if not found then raise exception 'ITEM'; end if;
    v_qtd := least(20, greatest(1, coalesce((it->>'qtd')::int, 1)));
    select exists (select 1 from public.product_variants where product_id = prod.id and active) into v_has_var;
    var := null;
    if v_has_var then
      select * into var from public.product_variants where id = nullif(it->>'variant_id', '')::uuid and product_id = prod.id and active;
      if not found then raise exception 'VARIANTE|%', prod.name; end if;
    end if;
    v_preco := coalesce(var.price, prod.price);
    if v_preco is null or v_preco <= 0 then raise exception 'SEMPRECO|%', prod.name; end if;
    insert into public.mesa_itens (store_id, pedido_id, conta_id, product_id, variant_id, nome, variante, qtd, preco, obs)
      values (m.store_id, v_ped, v_conta, prod.id, var.id, prod.name, var.name, v_qtd, v_preco, left(nullif(trim(coalesce(it->>'obs', '')), ''), 120));
    v_total := v_total + v_qtd * v_preco;
  end loop;
  return jsonb_build_object('pedido_id', v_ped, 'conta_id', v_conta, 'total', v_total);
end $$;

create or replace function public.mesa_chamar(p_token text, p_tipo text) returns boolean
language plpgsql security definer set search_path = public as $$
declare m public.mesas%rowtype;
begin
  if p_tipo not in ('garcom', 'conta') then raise exception 'TIPO'; end if;
  select * into m from public.mesas where token = p_token and ativa;
  if not found or not exists (select 1 from public.stores s where s.id = m.store_id and s.published) then raise exception 'MESA'; end if;
  if not public.salao_liberado(m.store_id) then raise exception 'INDISPONIVEL'; end if;
  insert into public.mesa_chamados (store_id, mesa_id, tipo) values (m.store_id, m.id, p_tipo) on conflict (mesa_id, tipo) where not atendido do nothing;
  return true;
end $$;

-- O que a mesa já pediu (só a conta aberta). Quem tem o QR da mesa vê o consumo dela, como num cardápio de papel com comanda.
create or replace function public.mesa_status(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m public.mesas%rowtype; c public.mesa_contas%rowtype; v_ped jsonb; v_total numeric;
begin
  select * into m from public.mesas where token = p_token and ativa;
  if not found then return null; end if;
  select * into c from public.mesa_contas where mesa_id = m.id and status = 'aberta';
  if not found then
    return jsonb_build_object('numero', m.numero, 'aberta', false, 'pedidos', '[]'::jsonb, 'total', 0, 'chamados', '[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'status', p.status, 'em', p.created_at, 'itens', coalesce(
           (select jsonb_agg(jsonb_build_object('nome', i.nome, 'variante', i.variante, 'qtd', i.qtd, 'preco', i.preco, 'obs', i.obs) order by i.created_at)
              from public.mesa_itens i where i.pedido_id = p.id and not i.cancelado), '[]'::jsonb)) order by p.created_at), '[]'::jsonb)
    into v_ped from public.mesa_pedidos p where p.conta_id = c.id and p.status <> 'cancelado';
  select coalesce(sum(i.qtd * i.preco), 0) into v_total from public.mesa_itens i
    join public.mesa_pedidos p on p.id = i.pedido_id where i.conta_id = c.id and not i.cancelado and p.status <> 'cancelado';
  return jsonb_build_object('numero', m.numero, 'aberta', true, 'pedidos', v_ped, 'total', v_total, 'taxa_pct', c.taxa_pct,
    'chamados', coalesce((select jsonb_agg(tipo) from public.mesa_chamados where mesa_id = m.id and not atendido), '[]'::jsonb));
end $$;

revoke all on function public.salao_liberado(uuid), public.mesa_resolver(text), public.mesa_enviar_pedido(text, jsonb, text),
  public.mesa_chamar(text, text), public.mesa_status(text) from public;
grant execute on function public.salao_liberado(uuid), public.mesa_resolver(text), public.mesa_enviar_pedido(text, jsonb, text),
  public.mesa_chamar(text, text), public.mesa_status(text) to anon, authenticated;
