-- 014_planos_assinaturas.sql: planos (catálogo com mais produtos, Gauss Bot avulso ou os dois juntos)
-- cobrados pelo Asaas. Quem grava assinaturas é só o servidor (service role); o lojista apenas LÊ.

-- Tabela de planos: o dono do sistema ajusta preço e limites aqui, sem republicar o site.
create table if not exists public.planos (
  codigo text primary key,
  nome text not null,
  preco numeric(12,2) not null check (preco >= 0),
  max_produtos int not null check (max_produtos > 0),
  bot_nivel smallint not null default 0 check (bot_nivel between 0 and 2),  -- 0 sem bot, 1 Essencial, 2 Profissional
  ativo boolean not null default true
);
alter table public.planos enable row level security;
drop policy if exists "planos: leitura publica" on public.planos;
create policy "planos: leitura publica" on public.planos for select using (ativo);
revoke insert, update, delete on public.planos from anon, authenticated;

insert into public.planos (codigo, nome, preco, max_produtos, bot_nivel) values
  ('gratis',                   'Grátis',                          0.00,   30, 0),
  ('catalogo_pro',             'Catálogo Pro',                   29.90,  500, 0),
  ('gauss_essencial',          'Gauss Essencial (avulso)',       39.90,   30, 1),
  ('gauss_pro',                'Gauss Profissional (avulso)',    69.90,   30, 2),
  ('catalogo_gauss_essencial', 'Catálogo Pro + Gauss Essencial', 59.90,  500, 1),
  ('catalogo_gauss_pro',       'Catálogo Pro + Gauss Profissional', 89.90, 500, 2)
on conflict (codigo) do nothing;

create table if not exists public.assinaturas (
  store_id uuid primary key references public.stores(id) on delete cascade,
  plano text not null references public.planos(codigo),
  asaas_customer_id text,
  asaas_subscription_id text unique,
  status text not null default 'pendente'
    check (status in ('pendente', 'ativo', 'inadimplente', 'cancelado')),
  valor numeric(12,2),
  fatura_url text,            -- link de pagamento da cobrança em aberto (Pix/boleto/cartão)
  ativo_ate timestamptz,      -- fim do período já pago
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.assinaturas enable row level security;
drop policy if exists "assinaturas: dono le" on public.assinaturas;
create policy "assinaturas: dono le" on public.assinaturas for select
  using (exists (select 1 from public.stores s where s.id = store_id and s.owner_id = auth.uid()));
revoke insert, update, delete on public.assinaturas from anon, authenticated;

-- Eventos do Asaas já processados: repetir o webhook não pode ligar/desligar duas vezes.
create table if not exists public.asaas_events (
  id text primary key,
  event text not null,
  received_at timestamptz not null default now()
);
alter table public.asaas_events enable row level security;  -- sem policies: só o servidor lê

-- Limite de produtos pelo plano. Só vale plano ATIVO; inadimplente/cancelado volta ao limite do grátis
-- (os produtos que já existem ficam, só não dá para cadastrar novos acima do limite).
create or replace function public.limite_produtos(p_store uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select pl.max_produtos from public.assinaturas a join public.planos pl on pl.codigo = a.plano
      where a.store_id = p_store and a.status = 'ativo'),
    (select max_produtos from public.planos where codigo = 'gratis'), 30);
$$;

create or replace function public.checar_limite_produtos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.products where store_id = new.store_id) >= public.limite_produtos(new.store_id) then
    raise exception 'limite_produtos' using errcode = 'P0001',
      hint = 'O plano da loja não permite mais produtos. Faça upgrade para cadastrar mais.';
  end if;
  return new;
end $$;

drop trigger if exists produtos_limite on public.products;
create trigger produtos_limite before insert on public.products
  for each row execute function public.checar_limite_produtos();
