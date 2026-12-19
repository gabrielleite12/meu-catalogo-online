-- 018_ofertas_promocao.sql: vender Catálogo + PDV, Gauss e chatbot sob medida separados ou juntos, e a promoção das 5 primeiras vagas.
-- Depende de 014 (planos/assinaturas). Só cria coisas novas e não muda preço de plano que já existe. Pode rodar mais de uma vez.

-- 1) Módulos por plano: "inclui_gestao" libera o PDV (Balcão, fichas de custo, insumos, resultados);
--    "inclui_salao" libera Salão e mesas (QR Code por mesa, cardápio na mesa, painel da cozinha, conta). O Gauss continua sendo bot_nivel.
alter table public.planos add column if not exists inclui_gestao boolean not null default false;
alter table public.planos add column if not exists inclui_salao boolean not null default false;

-- Três planos novos (PREÇOS DE PARTIDA: ajuste na tabela `planos` quando quiser, sem republicar o site).
insert into public.planos (codigo, nome, preco, max_produtos, bot_nivel, inclui_gestao, inclui_salao) values
  ('gestao',   'Catálogo + PDV',                                       49.90, 500, 0, true, false),
  ('salao',    'Catálogo + PDV + Salão e mesas',                       79.90, 500, 0, true, true),
  ('completo', 'Completo: PDV + Salão e mesas + Gauss Profissional',  129.90, 500, 2, true, true)
on conflict (codigo) do nothing;
update public.planos set inclui_gestao = true where codigo in ('gestao', 'salao', 'completo');
update public.planos set inclui_salao = true where codigo in ('salao', 'completo');

-- 2) De onde veio a assinatura: paga (Asaas) ou cortesia da promoção. O webhook do Asaas só mexe nas que têm id do Asaas.
alter table public.assinaturas add column if not exists origem text not null default 'pago';
alter table public.assinaturas drop constraint if exists assinaturas_origem_check;
alter table public.assinaturas add constraint assinaturas_origem_check check (origem in ('pago', 'promo'));

-- 3) Promoção com vagas contadas no servidor
create table if not exists public.promocoes (
  codigo text primary key,
  titulo text not null,
  vagas integer not null check (vagas >= 0),
  plano text not null references public.planos(codigo),
  meses_gratis integer check (meses_gratis is null or meses_gratis between 1 and 120), -- null = sem prazo definido
  ativa boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.promocao_resgates (
  promo text not null references public.promocoes(codigo) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (promo, store_id),
  unique (promo, user_id) -- uma vaga por pessoa, mesmo com várias lojas
);
alter table public.promocoes enable row level security;
alter table public.promocao_resgates enable row level security; -- sem policies: só as funções abaixo e o servidor (service role) mexem
revoke all on table public.promocoes, public.promocao_resgates from anon, authenticated;

insert into public.promocoes (codigo, titulo, vagas, plano, meses_gratis)
values ('primeiras5', 'Plano Completo com Gauss grátis para as 5 primeiras lojas', 5, 'completo', null)
on conflict (codigo) do nothing;

-- Quantas vagas restam (público: é o contador da página de apresentação). Devolve null se a promoção não existe.
create or replace function public.promo_vagas(p_codigo text default 'primeiras5') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p public.promocoes%rowtype; usadas int;
begin
  select * into p from public.promocoes where codigo = p_codigo;
  if not found then return null; end if;
  select count(*) into usadas from public.promocao_resgates where promo = p.codigo;
  return jsonb_build_object('ativa', p.ativa, 'vagas', p.vagas, 'usadas', usadas, 'restantes', greatest(p.vagas - usadas, 0),
                            'meses_gratis', p.meses_gratis, 'plano', p.plano, 'titulo', p.titulo);
end $$;

-- Garante uma vaga para uma loja do usuário logado. Atômico: a linha da promoção fica travada, então duas pessoas
-- disputando a última vaga nunca passam das 5. Cria a assinatura de cortesia (valor 0) no plano da promoção.
create or replace function public.promo_resgatar(p_store uuid, p_codigo text default 'primeiras5') returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.promocoes%rowtype; usadas int; sub public.assinaturas%rowtype; ate timestamptz;
begin
  if uid is null then raise exception 'AUTH'; end if;
  if not exists (select 1 from public.stores s where s.id = p_store and s.owner_id = uid) then raise exception 'FORBIDDEN'; end if;
  select * into p from public.promocoes where codigo = p_codigo for update;
  if not found or not p.ativa then raise exception 'PROMO_ENCERRADA'; end if;
  if exists (select 1 from public.promocao_resgates r where r.promo = p.codigo and r.user_id = uid) then raise exception 'JA_RESGATOU'; end if;
  select count(*) into usadas from public.promocao_resgates r where r.promo = p.codigo;
  if usadas >= p.vagas then raise exception 'SEM_VAGAS'; end if;
  select * into sub from public.assinaturas a where a.store_id = p_store;
  if found and sub.status <> 'cancelado' then raise exception 'JA_ASSINANTE'; end if;

  ate := case when p.meses_gratis is null then null else now() + make_interval(months => p.meses_gratis) end;
  insert into public.promocao_resgates (promo, store_id, user_id) values (p.codigo, p_store, uid);
  insert into public.assinaturas (store_id, plano, status, valor, origem, ativo_ate)
    values (p_store, p.plano, 'ativo', 0, 'promo', ate)
    on conflict (store_id) do update set plano = excluded.plano, status = 'ativo', valor = 0, origem = 'promo', ativo_ate = excluded.ativo_ate,
      asaas_customer_id = null, asaas_subscription_id = null, fatura_url = null, updated_at = now();
  return jsonb_build_object('restantes', p.vagas - usadas - 1, 'plano', p.plano, 'ate', ate);
end $$;

revoke all on function public.promo_vagas(text) from public;
revoke all on function public.promo_resgatar(uuid, text) from public, anon;
grant execute on function public.promo_vagas(text) to anon, authenticated;
grant execute on function public.promo_resgatar(uuid, text) to authenticated;

-- 4) Pedidos de chatbot sob medida (vindos da página de apresentação). Só o servidor grava e o administrador lê.
create table if not exists public.chatbot_pedidos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  contato text not null,                    -- WhatsApp ou e-mail
  segmento text,
  descricao text not null,
  orcamento text,                           -- faixa que a pessoa imagina (livre)
  store_id uuid references public.stores(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'novo' check (status in ('novo', 'em_contato', 'proposta', 'fechado', 'perdido')),
  anotacao text,
  created_at timestamptz not null default now()
);
create index if not exists chatbot_pedidos_status_idx on public.chatbot_pedidos(status, created_at desc);
alter table public.chatbot_pedidos enable row level security;
revoke all on table public.chatbot_pedidos from anon, authenticated;
